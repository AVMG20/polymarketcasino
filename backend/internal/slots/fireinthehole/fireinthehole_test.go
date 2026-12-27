package fireinthehole

import (
	"testing"

	"polynuxcasino/internal/play/playtest"
)

func TestGolden(t *testing.T) { playtest.Run(t, "fireinthehole", Play) }

func TestGoldenLoaded(t *testing.T) { playtest.RunLoaded(t, "fireinthehole", Play) }
