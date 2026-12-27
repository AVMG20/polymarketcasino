package polymasters_test

import (
	"testing"

	"polynuxcasino/internal/play/playtest"
	"polynuxcasino/internal/slots/polymasters"
)

func TestGolden(t *testing.T) { playtest.Run(t, "polymasters", polymasters.Play) }
