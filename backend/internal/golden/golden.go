// Package golden compares Go results with the ones the TypeScript rules gave
// (backend/testdata/golden, written by scripts/golden/*.ts). Values compare in a
// canonical JSON form: keys sorted, numbers as JavaScript prints them, -0 as 0.
package golden

import (
	"bytes"
	"compress/gzip"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"io"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
)

// Canon is v's canonical JSON. nil slices are null, like Go marshals them: a
// result that is [] in TypeScript must be a non-nil slice here.
func Canon(v any) string {
	raw := marshal(v)
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.UseNumber()
	var tree any
	if err := dec.Decode(&tree); err != nil {
		panic(err)
	}
	return string(marshal(noNegativeZero(tree)))
}

// Hash is the sha256 of the canonical JSON values, each followed by a newline.
func Hash(values ...any) string {
	h := sha256.New()
	for _, v := range values {
		io.WriteString(h, Canon(v))
		io.WriteString(h, "\n")
	}
	return hex.EncodeToString(h.Sum(nil))
}

func marshal(v any) []byte {
	var buf bytes.Buffer
	enc := json.NewEncoder(&buf)
	enc.SetEscapeHTML(false)
	if err := enc.Encode(v); err != nil {
		panic(err)
	}
	return bytes.TrimRight(buf.Bytes(), "\n")
}

func noNegativeZero(v any) any {
	switch v := v.(type) {
	case json.Number:
		if v == "-0" {
			return json.Number("0")
		}
	case []any:
		for i := range v {
			v[i] = noNegativeZero(v[i])
		}
	case map[string]any:
		for k := range v {
			v[k] = noNegativeZero(v[k])
		}
	}
	return v
}

// Dir is backend/testdata/golden.
func Dir() string {
	_, file, _, _ := runtime.Caller(0)
	return filepath.Join(filepath.Dir(file), "..", "..", "testdata", "golden")
}

// Load reads testdata/golden/<name> (.json, or .json.gz) into v.
func Load(t testing.TB, name string, v any) {
	t.Helper()
	raw, err := os.ReadFile(filepath.Join(Dir(), name))
	if err != nil {
		t.Fatal(err)
	}
	if strings.HasSuffix(name, ".gz") {
		zr, err := gzip.NewReader(bytes.NewReader(raw))
		if err != nil {
			t.Fatal(err)
		}
		if raw, err = io.ReadAll(zr); err != nil {
			t.Fatal(err)
		}
	}
	if err := json.Unmarshal(raw, v); err != nil {
		t.Fatalf("%s: %v", name, err)
	}
}

// Save writes v to testdata/golden/<name> (.json.gz), for tests with an -update flag.
func Save(t testing.TB, name string, v any) {
	t.Helper()
	var buf bytes.Buffer
	zw, _ := gzip.NewWriterLevel(&buf, gzip.BestCompression)
	if _, err := zw.Write(marshal(v)); err != nil {
		t.Fatal(err)
	}
	if err := zw.Close(); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(Dir(), name), buf.Bytes(), 0o644); err != nil {
		t.Fatal(err)
	}
}

// Equal fails the test when got and want differ canonically, pointing at the first difference.
func Equal(t testing.TB, what string, got, want any) {
	t.Helper()
	g, w := Canon(got), Canon(want)
	if g == w {
		return
	}
	i := 0
	for i < len(g) && i < len(w) && g[i] == w[i] {
		i++
	}
	t.Fatalf("%s differs at %d\n got: …%s\nwant: …%s", what, i, clip(g, i), clip(w, i))
}

func clip(s string, at int) string {
	from := max(0, at-120)
	return s[from:min(len(s), at+160)]
}
