package spinata

import (
	"testing"

	"polynuxcasino/internal/play/playtest"
)

func TestGolden(t *testing.T) { playtest.Run(t, "spinata", Play) }

func TestGoldenLoaded(t *testing.T) { playtest.RunLoaded(t, "spinata", Play) }
