package piggyriot_test

import (
	"testing"

	"polynuxcasino/internal/play/playtest"
	"polynuxcasino/internal/slots/piggyriot"
)

func TestGolden(t *testing.T) { playtest.Run(t, "piggyriot", piggyriot.Play) }
