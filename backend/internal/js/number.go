package js

import (
	"math"
	"strconv"
	"strings"
)

// Number is Number(value) for a decoded JSON value (nil is null, so 0).
func Number(value any) float64 {
	switch v := value.(type) {
	case nil:
		return 0
	case float64:
		return v
	case bool:
		if v {
			return 1
		}
		return 0
	case string:
		return numberOf(v)
	case []any:
		switch len(v) {
		case 0:
			return 0
		case 1:
			switch v[0].(type) {
			case nil, float64, string, []any:
				return Number(v[0])
			}
		}
	}
	return math.NaN()
}

func numberOf(s string) float64 {
	s = strings.TrimSpace(s)
	switch s {
	case "":
		return 0
	case "Infinity", "+Infinity":
		return math.Inf(1)
	case "-Infinity":
		return math.Inf(-1)
	}
	if len(s) > 2 && s[0] == '0' && strings.ContainsRune("xXoObB", rune(s[1])) {
		n, err := strconv.ParseUint(s, 0, 64)
		if err != nil || strings.Contains(s, "_") {
			return math.NaN()
		}
		return float64(n)
	}
	if strings.Trim(s, "0123456789.eE+-") != "" {
		return math.NaN()
	}
	n, err := strconv.ParseFloat(s, 64)
	if err != nil && !math.IsInf(n, 0) {
		return math.NaN()
	}
	return n
}

// Object is value when it is a JSON object, else an empty one (the server's bodyObject).
func Object(value any) map[string]any {
	if m, ok := value.(map[string]any); ok && m != nil {
		return m
	}
	return map[string]any{}
}
