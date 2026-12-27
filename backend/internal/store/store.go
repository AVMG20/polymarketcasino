// Package store is the casino's SQLite file: one connection that writes, a few
// that read (WAL), hand-written SQL.
package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"sync"

	_ "modernc.org/sqlite"
)

// readers is how many reads run at once; each open connection costs its own page cache.
const readers = 4

// Store owns the connections. Writes run one at a time: Write takes a lock and
// then BEGIN IMMEDIATE, so a unit of work sees no other writer, in this process
// or another. Reads see the last committed state.
type Store struct {
	db      *sql.DB
	writing sync.Mutex
	writer  *Conn
	readers chan *Conn
}

// Open opens (or creates) the file at path. It does not migrate: see Migrate.
func Open(path string) (*Store, error) {
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return nil, err
	}
	pragmas := url.Values{"_pragma": {
		// Another process holding the write lock makes us wait this long before SQLITE_BUSY.
		"busy_timeout(5000)",
		"journal_mode(WAL)",
		"foreign_keys(ON)",
		"synchronous(NORMAL)",
		"cache_size(-2000)",
	}}
	db, err := sql.Open("sqlite", "file:"+(&url.URL{Path: path}).EscapedPath()+"?"+pragmas.Encode())
	if err != nil {
		return nil, err
	}
	s := &Store{db: db, readers: make(chan *Conn, readers)}
	if s.writer, err = newConn(db); err != nil {
		return nil, errors.Join(fmt.Errorf("open %s: %w", path, err), db.Close())
	}
	for range readers {
		c, err := newConn(db)
		if err != nil {
			return nil, errors.Join(err, db.Close())
		}
		s.readers <- c
	}
	return s, nil
}

// Close closes every connection. Units still running finish first.
func (s *Store) Close() error {
	s.writing.Lock()
	defer s.writing.Unlock()
	err := s.writer.conn.Close()
	for range cap(s.readers) {
		// Back in line closed: a read after this fails instead of waiting forever.
		c := <-s.readers
		err = errors.Join(err, c.conn.Close())
		defer func() { s.readers <- c }()
	}
	return errors.Join(err, s.db.Close())
}

// Write runs a value-changing unit of work as BEGIN IMMEDIATE … COMMIT; an
// error (or a panic) rolls all of it back. Use only q inside: Read would not
// see the unit's own changes, and a nested Write deadlocks. Keep network calls out.
func (s *Store) Write(work func(q *Conn) error) (err error) {
	s.writing.Lock()
	defer s.writing.Unlock()
	if _, err := s.writer.Exec("BEGIN IMMEDIATE"); err != nil {
		return err
	}
	done := false
	defer func() {
		if !done {
			if _, rollback := s.writer.Exec("ROLLBACK"); rollback != nil {
				err = errors.Join(err, rollback)
			}
		}
	}()
	if err := work(s.writer); err != nil {
		return err
	}
	if _, err := s.writer.Exec("COMMIT"); err != nil {
		return err
	}
	done = true
	return nil
}

// Read runs work against the last committed state. Don't nest reads: a unit
// holding one connection while it waits for another can starve the pool.
func (s *Store) Read(work func(q *Conn) error) error {
	c := <-s.readers
	defer func() { s.readers <- c }()
	return work(c)
}

// Conn is one connection with its prepared statements. Inside Write it is the open transaction.
type Conn struct {
	conn  *sql.Conn
	stmts map[string]*sql.Stmt
}

func newConn(db *sql.DB) (*Conn, error) {
	c, err := db.Conn(context.Background())
	if err != nil {
		return nil, err
	}
	return &Conn{conn: c, stmts: map[string]*sql.Stmt{}}, nil
}

// prepared keeps every statement for good: queries are constants. A query whose
// text depends on its input (an IN list) belongs in ExecOnce or a json_each(?) list.
func (c *Conn) prepared(query string) (*sql.Stmt, error) {
	if stmt, ok := c.stmts[query]; ok {
		return stmt, nil
	}
	stmt, err := c.conn.PrepareContext(context.Background(), query)
	if err != nil {
		return nil, fmt.Errorf("%w in %q", err, query)
	}
	c.stmts[query] = stmt
	return stmt, nil
}

// Exec runs a statement and returns how many rows it changed.
func (c *Conn) Exec(query string, args ...any) (int64, error) {
	stmt, err := c.prepared(query)
	if err != nil {
		return 0, err
	}
	res, err := stmt.Exec(args...)
	if err != nil {
		return 0, err
	}
	return res.RowsAffected()
}

// ExecOnce runs a statement without keeping it prepared.
func (c *Conn) ExecOnce(query string, args ...any) error {
	_, err := c.conn.ExecContext(context.Background(), query, args...)
	return err
}

// Get scans the first row into dest; false when there is none.
func (c *Conn) Get(query string, args []any, dest ...any) (bool, error) {
	stmt, err := c.prepared(query)
	if err != nil {
		return false, err
	}
	// Query, not QueryRow: a RETURNING statement must run to its end to take effect.
	rows, err := stmt.Query(args...)
	if err != nil {
		return false, err
	}
	defer rows.Close()
	found := false
	for rows.Next() {
		if found {
			continue
		}
		if err := rows.Scan(dest...); err != nil {
			return false, err
		}
		found = true
	}
	return found, rows.Err()
}

// All collects every row of a query. scan reads one row.
func All[T any](c *Conn, scan func(row *sql.Rows) (T, error), query string, args ...any) ([]T, error) {
	stmt, err := c.prepared(query)
	if err != nil {
		return nil, err
	}
	rows, err := stmt.Query(args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []T
	for rows.Next() {
		item, err := scan(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, item)
	}
	return out, rows.Err()
}

// Strings collects a single text column.
func Strings(c *Conn, query string, args ...any) ([]string, error) {
	return All(c, func(row *sql.Rows) (string, error) {
		var s string
		return s, row.Scan(&s)
	}, query, args...)
}
