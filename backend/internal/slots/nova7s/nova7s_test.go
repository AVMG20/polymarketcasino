package nova7s_test

import (
	"testing"

	"polynuxcasino/internal/play/playtest"
	"polynuxcasino/internal/slots/nova7s"
)

func TestGolden(t *testing.T) { playtest.Run(t, "nova7s", nova7s.Play) }
