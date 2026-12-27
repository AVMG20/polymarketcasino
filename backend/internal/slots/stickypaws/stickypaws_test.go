package stickypaws

import (
	"testing"

	"polynuxcasino/internal/play/playtest"
)

func TestGolden(t *testing.T) { playtest.Run(t, "stickypaws", Play) }

func TestGoldenLoaded(t *testing.T) { playtest.RunLoaded(t, "stickypaws", Play) }
