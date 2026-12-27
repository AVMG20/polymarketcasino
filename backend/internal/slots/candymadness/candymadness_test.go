package candymadness_test

import (
	"testing"

	"polynuxcasino/internal/play/playtest"
	"polynuxcasino/internal/slots/candymadness"
)

func TestGolden(t *testing.T) { playtest.Run(t, "candymadness", candymadness.Play) }
