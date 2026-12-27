package trashpanda

import (
	"testing"

	"polynuxcasino/internal/play/playtest"
)

func TestGolden(t *testing.T) { playtest.Run(t, "trashpanda", Play) }

func TestGoldenLoaded(t *testing.T) { playtest.RunLoaded(t, "trashpanda", Play) }
