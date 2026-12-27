package app

import "time"

// isoTime is a Unix ms timestamp the way JavaScript's Date prints in JSON.
func isoTime(ms int64) string { return time.UnixMilli(ms).UTC().Format("2006-01-02T15:04:05.000Z") }
