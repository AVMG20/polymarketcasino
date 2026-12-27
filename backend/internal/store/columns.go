package store

import (
	"crypto/rand"
	"database/sql/driver"
	"encoding/json"
	"fmt"

	"polynuxcasino/internal/money"
)

// Coins is a coin (or chip) amount as a column: coins in Go, whole units of
// 1/10,000 in the database. Scan into (*Coins)(&amount), bind Coins(amount).
// NULL scans as 0.
type Coins float64

func (c Coins) Value() (driver.Value, error) { return money.ToUnits(float64(c)), nil }

func (c *Coins) Scan(src any) error {
	switch v := src.(type) {
	case nil:
		*c = 0
	case int64:
		*c = Coins(money.FromUnits(v))
	case float64: // an aggregate that went through a float
		*c = Coins(money.FromUnits(int64(v)))
	default:
		return fmt.Errorf("coins column holds %T", src)
	}
	return nil
}

// JSON binds and scans v as a JSON text column. A NULL leaves V as it is.
type JSON[T any] struct{ V T }

func (j JSON[T]) Value() (driver.Value, error) {
	raw, err := json.Marshal(j.V)
	return string(raw), err
}

func (j *JSON[T]) Scan(src any) error {
	switch v := src.(type) {
	case nil:
		return nil
	case string:
		return json.Unmarshal([]byte(v), &j.V)
	case []byte:
		return json.Unmarshal(v, &j.V)
	default:
		return fmt.Errorf("JSON column holds %T", src)
	}
}

// NewID is a random UUID (v4), the text primary key of most tables.
func NewID() string {
	var b [16]byte
	rand.Read(b[:])
	b[6] = b[6]&0x0f | 0x40
	b[8] = b[8]&0x3f | 0x80
	return fmt.Sprintf("%x-%x-%x-%x-%x", b[:4], b[4:6], b[6:8], b[8:10], b[10:])
}
