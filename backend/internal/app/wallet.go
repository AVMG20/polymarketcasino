package app

import (
	"cmp"
	"context"
	"database/sql"
	"errors"
	"fmt"

	"polynuxcasino/internal/apierr"
	"polynuxcasino/internal/hub"
	"polynuxcasino/internal/js"
	"polynuxcasino/internal/money"
	"polynuxcasino/internal/rules"
	"polynuxcasino/internal/store"
)

// staleConversionMS: a pending conversion this old is taken as abandoned and retried with its key.
const staleConversionMS = 60_000

// ConvertResult is a settled gem conversion.
type ConvertResult struct {
	ConversionID string  `json:"conversionId"`
	Gems         int     `json:"gems"`
	Coins        float64 `json:"coins"`
	Balance      float64 `json:"balance"`
	// GemsLeft is the player's gems after the spend, as the hub reported it.
	GemsLeft float64 `json:"gemsLeft"`
	// Stars is the star level change this conversion caused, if the hub confirmed one.
	Stars *StarChange `json:"stars"`
}

// WalletState is everything the wallet UI shows.
type WalletState struct {
	Coins     float64 `json:"coins"`
	PeakCoins float64 `json:"peakCoins"`
	Chips     float64 `json:"chips"`
	// Gems at the hub, or null when it could not be reached or the player has no hub account.
	Gems *float64 `json:"gems"`
	// HubAccount is false for dev-login players: no gems, no convert, no star reports.
	HubAccount  bool          `json:"hubAccount"`
	CoinsPerGem int           `json:"coinsPerGem"`
	Convert     ConvertBounds `json:"convert"`
	// Stars is the star level: the casino goals, each done or with its progress.
	Stars rules.StarSummary `json:"stars"`
	// StarChange is a star rise the player has not been shown yet, else null.
	StarChange *StarChange `json:"starChange"`
}

// ConvertBounds is how many gems one conversion takes.
type ConvertBounds struct {
	Min int `json:"min"`
	Max int `json:"max"`
}

// spendNeverLanded is whether a hub refusal proves that no attempt with this
// idempotency key spent gems, so the row can be marked failed.
//
//   - 400 (can't afford, over the unverified cap) is decided after the hub's
//     idempotency lookup: an earlier attempt that landed would have replayed.
//   - Any other 4xx (bad key, not connected, spend in progress, rate limited) is
//     decided before that lookup, so it proves nothing on a retry: the first attempt
//     may have timed out after the hub committed the spend.
func spendNeverLanded(err *hub.Error, firstAttempt bool) bool {
	return err.Status == 400 || (firstAttempt && err.Rejected())
}

// SpendTable is a table of pending gem spends.
type SpendTable string

const (
	SpendConversions SpendTable = "gem_conversions"
	SpendPurchases   SpendTable = "gem_purchases"
)

// GemSpend is one pending row's spend at the hub.
type GemSpend struct {
	Table SpendTable
	ID    string
	Spend hub.SpendInput
	// RetryMessage is what the player reads when the hub did not answer.
	RetryMessage string
}

// SpendForRow spends gems at the hub for one pending row, with no transaction open:
// it counts the attempt, calls the hub with the row's idempotency key, and on a
// refusal that proves nothing was spent flips the row `pending → failed` (a 400).
// Anything else (hub down, 5xx, a refusal on a retry) leaves it pending for a retry
// (a 503 with RetryMessage). The caller settles the row in its own guarded unit.
func (a *App) SpendForRow(ctx context.Context, in GemSpend) (hub.Spend, error) {
	attempts := 0
	err := a.Store.Write(func(q *store.Conn) error {
		_, err := q.Get(`UPDATE `+string(in.Table)+` SET attempts = attempts + 1 WHERE id = ? RETURNING attempts`, []any{in.ID}, &attempts)
		return err
	})
	if err != nil {
		return hub.Spend{}, err
	}
	spend, err := a.Hub.SpendGems(ctx, in.Spend)
	if err == nil {
		return spend, nil
	}
	if refusal, ok := errors.AsType[*hub.Error](err); ok && spendNeverLanded(refusal, attempts == 1) {
		err := a.Store.Write(func(q *store.Conn) error {
			_, err := q.Exec(`UPDATE `+string(in.Table)+` SET status = 'failed', error = ?, settled_at = ? WHERE id = ? AND status = 'pending'`, refusal.Message, a.Now(), in.ID)
			return err
		})
		if err != nil {
			return hub.Spend{}, err
		}
		return hub.Spend{}, apierr.New(400, cmp.Or(refusal.Message, "Not enough gems"))
	}
	return hub.Spend{}, apierr.New(503, in.RetryMessage)
}

// conversion is a pending gem_conversions row.
type conversion struct {
	id, playerID   string
	gems           int
	coins          float64
	idempotencyKey string
}

// settleConversion settles one pending conversion in steps, none of which holds a
// lock across the network call: spend at the hub (idempotent on the row's key), then
// in one unit flip the row `pending → done` and credit the coins. The flip is the
// guard: settling the same row twice at once credits once, the loser gets a 409.
func (a *App) settleConversion(ctx context.Context, row conversion) (*ConvertResult, []StarChange, error) {
	spend, err := a.SpendForRow(ctx, GemSpend{
		Table: SpendConversions,
		ID:    row.id,
		Spend: hub.SpendInput{
			PlayerID:       row.playerID,
			Amount:         float64(row.gems),
			Game:           rules.CasinoGameSlug,
			Reason:         fmt.Sprintf("Convert %d gems to %s coins", row.gems, money.Format(row.coins)),
			IdempotencyKey: row.idempotencyKey,
		},
		RetryMessage: "The hub did not answer; your conversion finishes on its own once it is back",
	})
	if err != nil {
		return nil, nil, err
	}
	res := &ConvertResult{ConversionID: row.id, Gems: row.gems, Coins: row.coins, GemsLeft: spend.Gems}
	stars, err := a.Transact(ctx, row.playerID, func(u *Unit) error {
		claimed, err := u.Q.Exec(`UPDATE gem_conversions SET status = 'done', spend_id = ?, error = NULL, settled_at = ? WHERE id = ? AND status = 'pending'`,
			spend.SpendID, a.Now(), row.id)
		if err != nil {
			return err
		}
		if claimed == 0 {
			return apierr.New(409, "Conversion already settled")
		}
		balance, err := u.Credit(CoinChange{PlayerID: row.playerID, Amount: row.coins, Category: "convert"})
		res.Balance = balance.Coins
		return err
	})
	if err != nil {
		return nil, nil, err
	}
	return res, stars, nil
}

// RetryStaleConversions retries abandoned pending conversions, for one player or
// ("" at boot and in the sweep) all. Failures stay pending for the next try; a star
// rise waits for the player's next read. Returns how many settled.
func (a *App) RetryStaleConversions(ctx context.Context, playerID string) (int, error) {
	limit := 200
	if playerID != "" {
		limit = 5
	}
	var stale []conversion
	err := a.Store.Read(func(q *store.Conn) (err error) {
		stale, err = store.All(q, func(row *sql.Rows) (conversion, error) {
			var c conversion
			return c, row.Scan(&c.id, &c.playerID, &c.gems, (*store.Coins)(&c.coins), &c.idempotencyKey)
		}, `SELECT id, player_id, gems, coins, idempotency_key FROM gem_conversions
			WHERE status = 'pending' AND created_at < ?1 AND (?2 = '' OR player_id = ?2) ORDER BY created_at LIMIT ?3`,
			a.Now()-staleConversionMS, playerID, limit)
		return err
	})
	if err != nil {
		return 0, err
	}
	settled := 0
	for _, row := range stale {
		_, _, err := a.settleConversion(ctx, row)
		if err == nil {
			settled++
		} else if apierr.StatusOf(err) == 0 {
			// Not the hub being down, refusing, or a parallel retry that won.
			a.Log.Error("settling a gem conversion failed", "conversion", row.id, "error", err)
		}
	}
	return settled, nil
}

// ParseGemAmount reads POST /api/wallet/convert's body: `{ gems }`.
func ParseGemAmount(body map[string]any) (int, error) {
	gems, ok := body["gems"].(float64)
	if !ok || !js.IsInteger(gems) || gems < rules.ConvertMinGems || gems > rules.ConvertMaxGems {
		return 0, apierr.Newf(400, "Convert between %d and %d gems", rules.ConvertMinGems, rules.ConvertMaxGems)
	}
	return int(gems), nil
}

// ConvertGems turns gems (spent and burned at the hub) into coins. One-way.
func (a *App) ConvertGems(ctx context.Context, playerID string, gems int) (*ConvertResult, error) {
	p, err := a.Player(playerID)
	if err != nil {
		return nil, err
	}
	if p == nil || p.Origin != "hub" {
		return nil, apierr.New(400, "Converting gems needs a hub account")
	}
	if _, err := a.RetryStaleConversions(ctx, playerID); err != nil {
		return nil, err
	}
	row := conversion{id: store.NewID(), playerID: playerID, gems: gems, coins: float64(gems) * rules.CoinsPerGem, idempotencyKey: store.NewID()}
	err = a.Store.Write(func(q *store.Conn) error {
		_, err := q.Exec(`INSERT INTO gem_conversions (id, player_id, gems, coins, idempotency_key, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
			row.id, row.playerID, row.gems, store.Coins(row.coins), row.idempotencyKey, a.Now())
		return err
	})
	if err != nil {
		return nil, err
	}
	res, stars, err := a.settleConversion(ctx, row)
	if err != nil {
		return nil, err
	}
	res.Stars = a.ownStarChange(playerID, stars)
	return res, nil
}

// syncHubProfile keeps the cached hub name, avatar and title fresh while a session lives on.
func (a *App) syncHubProfile(playerID string, at hub.Player) error {
	p, err := a.Player(playerID)
	if err != nil || p == nil {
		return err
	}
	name, image, title := cmp.Or(profileName(at.Name), p.Name), filled(at.Image), filled(at.Title)
	if name == p.Name && sameText(image, p.Image) && sameText(title, p.Title) {
		return nil
	}
	return a.Store.Write(func(q *store.Conn) error {
		_, err := q.Exec(`UPDATE players SET name = ?, image = ?, title = ?, updated_at = ? WHERE id = ?`, name, image, title, a.Now(), playerID)
		return err
	})
}

func sameText(a, b *string) bool {
	return a == b || (a != nil && b != nil && *a == *b)
}

// Wallet is what the wallet UI shows. It also retries stale conversions and star reports.
func (a *App) Wallet(ctx context.Context, playerID string) (*WalletState, error) {
	if _, err := a.RetryStaleConversions(ctx, playerID); err != nil {
		return nil, err
	}
	var reported []StarChange
	if change := a.SyncStars(ctx, playerID); change != nil {
		reported = append(reported, *change)
	}
	w := &WalletState{
		CoinsPerGem: rules.CoinsPerGem,
		Convert:     ConvertBounds{rules.ConvertMinGems, rules.ConvertMaxGems},
		StarChange:  a.ownStarChange(playerID, reported),
	}
	var p *Player
	err := a.Store.Read(func(q *store.Conn) (err error) {
		if p, err = getPlayer(q, playerID); err != nil || p == nil {
			return err
		}
		w.Coins, w.PeakCoins, w.HubAccount = p.Coins, p.PeakCoins, p.Origin == "hub"
		if w.Chips, err = chipBalance(q, playerID); err != nil {
			return err
		}
		var reported int
		if _, err := q.Get(`SELECT stars_reported FROM players WHERE id = ?`, []any{playerID}, &reported); err != nil {
			return err
		}
		view, err := a.starView(q, playerID, a.Now())
		if err != nil {
			return err
		}
		w.Stars = rules.GoalSummary(view, reported)
		return nil
	})
	if err != nil {
		return nil, err
	}
	if p == nil {
		return nil, errUnauthorized
	}
	if w.HubAccount {
		if at, err := a.Hub.GetPlayer(ctx, playerID); err == nil {
			w.Gems = &at.Gems
			if err := a.syncHubProfile(playerID, at); err != nil {
				a.Log.Error("could not refresh a player's profile", "player", playerID, "error", err)
			}
		}
	}
	return w, nil
}
