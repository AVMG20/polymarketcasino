package krakenways_test

import (
	"testing"

	"polynuxcasino/internal/play/playtest"
	"polynuxcasino/internal/slots/krakenways"
)

func TestGolden(t *testing.T) { playtest.Run(t, "krakenways", krakenways.Play) }
