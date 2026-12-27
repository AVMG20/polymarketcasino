package bookofshadows

import (
	"testing"

	"polynuxcasino/internal/play/playtest"
)

func TestGolden(t *testing.T) { playtest.Run(t, "bookofshadows", Play) }

func TestGoldenLoaded(t *testing.T) { playtest.RunLoaded(t, "bookofshadows", Play) }
