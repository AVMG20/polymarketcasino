package aethergates

import (
	"testing"

	"polynuxcasino/internal/play/playtest"
)

func TestGolden(t *testing.T) { playtest.Run(t, "aethergates", Play) }

func TestGoldenLoaded(t *testing.T) { playtest.RunLoaded(t, "aethergates", Play) }
