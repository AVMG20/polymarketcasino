package store

import (
	"crypto/sha256"
	"embed"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"strings"
)

// The migrations, oldest first in journal.json. A new one is a file here plus
// an entry with a later `when` (ms); applied ones never change.
//
//go:embed migrations
var migrations embed.FS

// Migrate applies the migrations the file has not had yet, all in one
// transaction, and returns their names. The bookkeeping table is Drizzle's (it
// ran the first ones), so a database from the old server continues where it was.
func (s *Store) Migrate() ([]string, error) {
	raw, err := migrations.ReadFile("migrations/journal.json")
	if err != nil {
		return nil, err
	}
	var journal []struct {
		Tag  string
		When int64
	}
	if err := json.Unmarshal(raw, &journal); err != nil {
		return nil, err
	}
	var applied []string
	err = s.Write(func(q *Conn) error {
		if err := q.ExecOnce(`CREATE TABLE IF NOT EXISTS "__drizzle_migrations" (id SERIAL PRIMARY KEY, hash text NOT NULL, created_at numeric)`); err != nil {
			return err
		}
		var last int64
		if _, err := q.Get(`SELECT coalesce(max(created_at), 0) FROM "__drizzle_migrations"`, nil, &last); err != nil {
			return err
		}
		for _, m := range journal {
			if m.When <= last {
				continue
			}
			text, err := migrations.ReadFile("migrations/" + m.Tag + ".sql")
			if err != nil {
				return err
			}
			for statement := range strings.SplitSeq(string(text), "--> statement-breakpoint") {
				if err := q.ExecOnce(statement); err != nil {
					return fmt.Errorf("migration %s: %w", m.Tag, err)
				}
			}
			hash := sha256.Sum256(text)
			if err := q.ExecOnce(`INSERT INTO "__drizzle_migrations" (hash, created_at) VALUES (?, ?)`, hex.EncodeToString(hash[:]), m.When); err != nil {
				return err
			}
			applied = append(applied, m.Tag)
		}
		return nil
	})
	return applied, err
}
