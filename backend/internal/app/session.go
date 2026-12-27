package app

import (
	"bytes"
	"crypto/aes"
	"crypto/cipher"
	"crypto/hmac"
	"crypto/pbkdf2"
	"crypto/rand"
	"crypto/sha1"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"polynuxcasino/internal/apierr"
	"polynuxcasino/internal/js"
	"polynuxcasino/internal/store"
)

// The session is a sealed cookie: the player's id, encrypted and signed with the
// session password, nothing on the server. The format is the one the TypeScript
// server used (h3's sessions, iron "Fe26.2" seals), byte for byte, so players stay
// signed in across the switch, and back.

// SessionCookie is the cookie's name.
const SessionCookie = "pnx_casino"

const (
	// Sessions last 30 days from the last visit (sliding).
	sessionMaxAge = 30 * 24 * 60 * 60_000
	// A session older than this is re-issued on the next request, restarting its 30 days.
	sessionRefresh = 24 * 60 * 60_000
	// How far past its expiry a seal still opens (iron's clock skew).
	sealSkew = 60_000
)

var errUnauthorized = apierr.New(http.StatusUnauthorized, "Unauthorized")

type session struct {
	ID string `json:"id"`
	// CreatedAt is Unix ms; the 30 days count from here.
	CreatedAt int64       `json:"createdAt"`
	Data      sessionData `json:"data"`
}

type sessionData struct {
	PlayerID string `json:"playerId,omitempty"`
}

// IsHTTPS is whether the request reached us over https (directly or via a proxy's X-Forwarded-Proto).
func IsHTTPS(r *http.Request) bool {
	return r.TLS != nil || r.Header.Get("X-Forwarded-Proto") == "https"
}

// CheckSessionPassword refuses a password that is too short to seal with, and in
// production the public placeholder of .env.example. The server checks it at start;
// nothing is ever sealed or opened with a password that fails.
func (a *App) CheckSessionPassword() error {
	password := a.Config.SessionPassword
	if js.Len(password) < 32 || (a.Config.Production && strings.HasPrefix(password, "change-me")) {
		return apierr.New(http.StatusInternalServerError, "NUXT_SESSION_PASSWORD must be a secret of at least 32 characters")
	}
	return nil
}

func (a *App) sessionCookie(r *http.Request, value string) *http.Cookie {
	c := &http.Cookie{Name: SessionCookie, Value: value, Path: "/", HttpOnly: true, SameSite: http.SameSiteLaxMode}
	if a.Config.SameSite == "none" {
		// SameSite=None needs Secure, and Partitioned (CHIPS) to survive third-party
		// cookie blocking in a foreign-domain iframe.
		c.SameSite, c.Partitioned = http.SameSiteNoneMode, true
	}
	c.Secure = c.Partitioned || a.Config.Production || IsHTTPS(r)
	return c
}

// SetSession signs playerID in: a new session, so its 30 days count from now.
func (a *App) SetSession(w http.ResponseWriter, r *http.Request, playerID string) error {
	if err := a.CheckSessionPassword(); err != nil {
		return err
	}
	now := a.Now()
	sealed, err := seal(session{ID: store.NewID(), CreatedAt: now, Data: sessionData{playerID}}, a.Config.SessionPassword, now+sessionMaxAge)
	if err != nil {
		return err
	}
	c := a.sessionCookie(r, sealed)
	c.Expires = time.UnixMilli(now + sessionMaxAge)
	http.SetCookie(w, c)
	return nil
}

// ClearSession signs out: the browser drops the cookie.
func (a *App) ClearSession(w http.ResponseWriter, r *http.Request) error {
	c := a.sessionCookie(r, "")
	c.MaxAge = -1
	http.SetCookie(w, c)
	return nil
}

// RequirePlayer is the signed-in player's id; a 401 without a session, or when it
// points at a player that no longer exists. Every protected endpoint starts here.
// A day-old session is re-issued, so 30 days count from the last visit.
func (a *App) RequirePlayer(w http.ResponseWriter, r *http.Request) (string, error) {
	s, p, err := a.openSession(r)
	if err != nil {
		return "", err
	}
	if p == nil {
		return "", errUnauthorized
	}
	if a.Now()-s.CreatedAt > sessionRefresh {
		if err := a.SetSession(w, r, p.ID); err != nil {
			return "", err
		}
	}
	return p.ID, nil
}

// PlayerFromCookie is the signed-in player, or nil: for a request that can't answer
// with a fresh cookie (a socket upgrade).
func (a *App) PlayerFromCookie(r *http.Request) (*Player, error) {
	_, p, err := a.openSession(r)
	return p, err
}

// openSession is the request's live session and its player; nil when there is none:
// no cookie, a forged or expired one, one sealed with another password, or a player
// that no longer exists.
func (a *App) openSession(r *http.Request) (*session, *Player, error) {
	sealed := sealedCookie(r)
	if sealed == "" {
		return nil, nil, nil
	}
	if err := a.CheckSessionPassword(); err != nil {
		return nil, nil, err
	}
	s, err := unseal(sealed, a.Config.SessionPassword, a.Now())
	if err != nil || s.Data.PlayerID == "" || a.Now()-s.CreatedAt > sessionMaxAge {
		return nil, nil, nil
	}
	p, err := a.Player(s.Data.PlayerID)
	if err != nil || p == nil {
		return nil, nil, err
	}
	return s, p, nil
}

// sealedCookie is the session cookie's decoded value, or "". Not r.Cookie: a proxy
// or browser extension may add cookies net/http would stumble over.
func sealedCookie(r *http.Request) string {
	for _, header := range r.Header.Values("Cookie") {
		for part := range strings.SplitSeq(header, ";") {
			name, value, ok := strings.Cut(part, "=")
			if !ok || strings.TrimSpace(name) != SessionCookie {
				continue
			}
			value = strings.Trim(strings.TrimSpace(value), `"`)
			if decoded, err := url.PathUnescape(value); err == nil {
				return decoded
			}
			return value
		}
	}
	return ""
}

// An iron seal is eight parts joined by "*": the version, a password id (unused),
// the encryption key's salt, the IV, the AES-256-CBC ciphertext, the expiry (Unix
// ms), the signing key's salt and the HMAC-SHA256 of everything before it. Both
// keys are PBKDF2-SHA1 (one iteration: the password is long and random).

const sealVersion = "Fe26.2"

var (
	errSeal = errors.New("bad seal")
	b64     = base64.RawURLEncoding
)

func sealKey(password, salt string) ([]byte, error) {
	return pbkdf2.Key(sha1.New, password, []byte(salt), 1, 32)
}

func seal(s session, password string, expiresAt int64) (string, error) {
	var random [80]byte // two 256-bit salts and the IV
	rand.Read(random[:])
	return sealWith(s, password, expiresAt, hex.EncodeToString(random[:32]), hex.EncodeToString(random[32:64]), random[64:])
}

func sealWith(s session, password string, expiresAt int64, keySalt, macSalt string, iv []byte) (string, error) {
	var plain bytes.Buffer
	enc := json.NewEncoder(&plain)
	enc.SetEscapeHTML(false)
	if err := enc.Encode(s); err != nil {
		return "", err
	}
	plain.Truncate(plain.Len() - 1) // the encoder's newline
	pad := aes.BlockSize - plain.Len()%aes.BlockSize
	plain.Write(bytes.Repeat([]byte{byte(pad)}, pad))

	key, err := sealKey(password, keySalt)
	if err != nil {
		return "", err
	}
	block, err := aes.NewCipher(key)
	if err != nil {
		return "", err
	}
	data := plain.Bytes()
	cipher.NewCBCEncrypter(block, iv).CryptBlocks(data, data)

	signed := strings.Join([]string{sealVersion, "", keySalt, b64.EncodeToString(iv), b64.EncodeToString(data), strconv.FormatInt(expiresAt, 10)}, "*")
	mac, err := sealMAC(password, macSalt, signed)
	if err != nil {
		return "", err
	}
	return signed + "*" + macSalt + "*" + mac, nil
}

func sealMAC(password, salt, signed string) (string, error) {
	key, err := sealKey(password, salt)
	if err != nil {
		return "", err
	}
	mac := hmac.New(sha256.New, key)
	mac.Write([]byte(signed))
	return b64.EncodeToString(mac.Sum(nil)), nil
}

func unseal(sealed, password string, now int64) (*session, error) {
	parts := strings.Split(sealed, "*")
	if len(parts) != 8 || parts[0] != sealVersion {
		return nil, errSeal
	}
	keySalt, iv64, data64, expires, macSalt, mac := parts[2], parts[3], parts[4], parts[5], parts[6], parts[7]
	if expires != "" {
		at, err := strconv.ParseInt(expires, 10, 64)
		if err != nil || at <= now-sealSkew {
			return nil, errSeal
		}
	}
	want, err := sealMAC(password, macSalt, strings.Join(parts[:6], "*"))
	if err != nil || !hmac.Equal([]byte(want), []byte(mac)) {
		return nil, errSeal
	}

	// Signed by us from here on; the checks only guard against a panic.
	iv, err := b64.DecodeString(iv64)
	if err != nil || len(iv) != aes.BlockSize {
		return nil, errSeal
	}
	data, err := b64.DecodeString(data64)
	if err != nil || len(data) == 0 || len(data)%aes.BlockSize != 0 {
		return nil, errSeal
	}
	key, err := sealKey(password, keySalt)
	if err != nil {
		return nil, err
	}
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	cipher.NewCBCDecrypter(block, iv).CryptBlocks(data, data)
	pad := int(data[len(data)-1])
	if pad == 0 || pad > aes.BlockSize {
		return nil, errSeal
	}
	s := &session{}
	if err := json.Unmarshal(data[:len(data)-pad], s); err != nil {
		return nil, errSeal
	}
	return s, nil
}
