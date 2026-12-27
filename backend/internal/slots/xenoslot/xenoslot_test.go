package xenoslot_test

import (
	"testing"

	"polynuxcasino/internal/play/playtest"
	"polynuxcasino/internal/slots/xenoslot"
)

func TestGolden(t *testing.T) { playtest.Run(t, "xenoslot", xenoslot.Play) }
