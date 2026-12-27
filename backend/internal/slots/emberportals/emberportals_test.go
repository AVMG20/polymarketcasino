package emberportals_test

import (
	"testing"

	"polynuxcasino/internal/play/playtest"
	"polynuxcasino/internal/slots/emberportals"
)

func TestGolden(t *testing.T) { playtest.Run(t, "emberportals", emberportals.Play) }
