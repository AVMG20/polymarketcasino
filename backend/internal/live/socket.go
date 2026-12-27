package live

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net"
	"net/http"
	"sync"
	"time"

	"github.com/coder/websocket"

	"polynuxcasino/internal/js"
)

const (
	// A socket that has this much waiting can't keep up: it is dropped, and the client reconnects to a fresh snapshot.
	maxQueued      = 256
	maxQueuedBytes = 1 << 20
	writeTimeout   = 10 * time.Second
	// A dead connection shows as a ping without an answer.
	pingEvery   = 30 * time.Second
	pingTimeout = 20 * time.Second
	// maxFrame is the most a client may send at once; anything over a socket's own
	// message limit is read and ignored up to here.
	maxFrame = 16 << 20
	// Buffers a connection holds while idle (net/http's own would be 4 KB each).
	readBuffer  = 512
	writeBuffer = 1024
)

// peer is what a table or a floor needs from a socket. Neither call blocks; a
// socket that is gone ignores both.
type peer interface {
	send(payload []byte)
	close(code int, reason string)
}

// socket is one WebSocket. Idle, it costs its connection and one goroutine: the
// writer only runs while something is queued.
type socket struct {
	conn *websocket.Conn
	log  *slog.Logger

	mu      sync.Mutex
	queue   [][]byte
	queued  int // bytes in queue
	writing bool
	dead    bool
	// bye is sent once the queue is written.
	bye    *websocket.CloseError
	pinger *time.Timer
}

// slimWriter hands the WebSocket library small buffers instead of net/http's.
type slimWriter struct{ http.ResponseWriter }

func (w slimWriter) Hijack() (net.Conn, *bufio.ReadWriter, error) {
	conn, rw, err := http.NewResponseController(w.ResponseWriter).Hijack()
	if err != nil {
		return nil, nil, err
	}
	// What the client sent right behind its handshake is already read: it goes first.
	early, _ := rw.Reader.Peek(rw.Reader.Buffered())
	size := max(readBuffer, len(early))
	reader := bufio.NewReaderSize(io.MultiReader(bytes.NewReader(bytes.Clone(early)), conn), size)
	if _, err := reader.Peek(len(early)); err != nil {
		conn.Close()
		return nil, nil, err
	}
	return conn, bufio.NewReadWriter(reader, bufio.NewWriterSize(conn, writeBuffer)), nil
}

// accept upgrades a request that authorize let through. It answers a bad handshake itself.
func accept(w http.ResponseWriter, r *http.Request, log *slog.Logger) (*socket, error) {
	conn, err := websocket.Accept(slimWriter{w}, r, &websocket.AcceptOptions{
		InsecureSkipVerify: true, // authorize checked the Origin
		CompressionMode:    websocket.CompressionDisabled,
	})
	if err != nil {
		return nil, err
	}
	conn.SetReadLimit(maxFrame)
	return &socket{conn: conn, log: log}, nil
}

func (k *socket) send(payload []byte) {
	k.mu.Lock()
	defer k.mu.Unlock()
	if k.dead || k.bye != nil {
		return
	}
	if len(k.queue) >= maxQueued || k.queued+len(payload) > maxQueuedBytes {
		k.dead = true
		k.queue = nil
		k.log.Warn("dropped a socket that can't keep up")
		go k.conn.CloseNow()
		return
	}
	k.queue = append(k.queue, payload)
	k.queued += len(payload)
	k.startWriting()
}

func (k *socket) close(code int, reason string) {
	k.mu.Lock()
	defer k.mu.Unlock()
	if k.dead || k.bye != nil {
		return
	}
	k.bye = &websocket.CloseError{Code: websocket.StatusCode(code), Reason: reason}
	k.startWriting()
}

func (k *socket) startWriting() {
	if !k.writing {
		k.writing = true
		go k.write()
	}
}

// write sends what is queued, in order, and ends when nothing is.
func (k *socket) write() {
	for {
		k.mu.Lock()
		batch, bye := k.queue, k.bye
		k.queue, k.queued = nil, 0
		if len(batch) == 0 {
			k.writing = false
			k.mu.Unlock()
			if bye != nil {
				k.conn.Close(bye.Code, bye.Reason)
			}
			return
		}
		k.mu.Unlock()
		for _, payload := range batch {
			ctx, cancel := context.WithTimeout(context.Background(), writeTimeout)
			err := k.conn.Write(ctx, websocket.MessageText, payload)
			cancel()
			if err != nil {
				k.hangUp()
				return
			}
		}
	}
}

// keepAlive pings the connection now and then until it closes.
func (k *socket) keepAlive() {
	k.mu.Lock()
	defer k.mu.Unlock()
	if k.dead {
		return
	}
	k.pinger = time.AfterFunc(pingEvery, func() {
		ctx, cancel := context.WithTimeout(context.Background(), pingTimeout)
		defer cancel()
		if err := k.conn.Ping(ctx); err != nil {
			k.conn.CloseNow()
			return
		}
		k.keepAlive()
	})
}

// hangUp ends the connection for good.
func (k *socket) hangUp() {
	k.mu.Lock()
	k.dead, k.queue = true, nil
	if k.pinger != nil {
		k.pinger.Stop()
	}
	k.mu.Unlock()
	k.conn.CloseNow()
}

// frames are the buffers a message is read into. A UTF-16 code unit takes at most
// three bytes of UTF-8, so more than this is over any message limit.
var frames = sync.Pool{New: func() any { return new([3*tableMessageMax + 1]byte) }}

// read hands handle every message of at most limit characters (UTF-16 code units, as
// the client counts) until the connection closes. Longer ones are dropped. The text
// is only valid during the call.
func (k *socket) read(ctx context.Context, limit int, handle func(text []byte)) {
	k.keepAlive()
	defer k.hangUp()
	for {
		_, r, err := k.conn.Reader(ctx)
		if err != nil {
			return
		}
		frame := frames.Get().(*[3*tableMessageMax + 1]byte)
		n, err := io.ReadFull(r, frame[:3*limit+1])
		switch err {
		case nil:
			_, err = io.Copy(io.Discard, r)
		case io.EOF, io.ErrUnexpectedEOF:
			err = nil
			if text := frame[:n]; n <= limit || js.Len(string(text)) <= limit {
				handle(text)
			}
		}
		frames.Put(frame)
		if err != nil {
			return
		}
	}
}

// bucket is a per-socket message budget: a burst, refilled at a rate per second.
// Only its socket's read loop uses it.
type bucket struct {
	tokens     float64
	refilledAt int64
}

func newBucket(burst float64) *bucket { return &bucket{burst, nowMs()} }

// take spends one token if there is one.
func (b *bucket) take(burst, rate float64) bool {
	now := nowMs()
	b.tokens = min(burst, b.tokens+float64(float64(now-b.refilledAt)/1000*rate))
	b.refilledAt = now
	if b.tokens < 1 {
		return false
	}
	b.tokens--
	return true
}

var encoders = sync.Pool{New: func() any { return new(bytes.Buffer) }}

// encode is v as a message: JSON without HTML escaping.
func encode(v any) []byte {
	buf := encoders.Get().(*bytes.Buffer)
	defer encoders.Put(buf)
	buf.Reset()
	enc := json.NewEncoder(buf)
	enc.SetEscapeHTML(false)
	if err := enc.Encode(v); err != nil {
		panic(err) // our own types always marshal
	}
	return bytes.Clone(bytes.TrimSuffix(buf.Bytes(), []byte("\n")))
}
