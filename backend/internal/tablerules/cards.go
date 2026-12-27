// Package tablerules holds the pure rules of the live tables: cards and the shoe,
// chips and limits, the socket protocol, and one file per game with its hand maths,
// settlement and the state it shows a player. It ports shared/tables/*.ts, minus
// what only the client and the RTP scripts use (chip faces and racks, baccarat's
// roads, playing strategies).
package tablerules

import (
	"math"
	"strconv"

	"polynuxcasino/internal/js"
	"polynuxcasino/internal/rng"
)

type (
	Suit string
	Rank string
)

const (
	Hearts   Suit = "hearts"
	Diamonds Suit = "diamonds"
	Clubs    Suit = "clubs"
	Spades   Suit = "spades"
)

const Ace Rank = "A"

// The order a new deck is built in: a shuffle's outcome depends on it.
var (
	suits = [...]Suit{Hearts, Diamonds, Clubs, Spades}
	ranks = [...]Rank{"2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", Ace}
)

// rankIndex is the rank's place in ranks: 0 for a two, 12 for an ace.
func rankIndex(r Rank) int {
	for i := range ranks {
		if ranks[i] == r {
			return i
		}
	}
	return -1
}

// highValue is the rank with the ace high: 2 to 14.
func highValue(r Rank) int { return rankIndex(r) + 2 }

func (s Suit) red() bool { return s == Hearts || s == Diamonds }

// Face is what a card shows.
type Face struct {
	Rank Rank `json:"rank"`
	Suit Suit `json:"suit"`
}

// Card is a dealt card. ID is stable, so the client can tell two snapshots apart:
// an id it has not seen is a new card to slide in, an id that gains a rank and a
// suit is a face-down card turning over in place. Redacted, a face-down card
// travels without rank and suit.
type Card struct {
	ID     string `json:"id"`
	Rank   Rank   `json:"rank,omitempty"`
	Suit   Suit   `json:"suit,omitempty"`
	Hidden bool   `json:"hidden,omitempty"`
}

// Face is what the card shows once turned.
func (c Card) Face() Face { return Face{c.Rank, c.Suit} }

// Code is the card in short for a round's record: "10h".
func (c Card) Code() string { return string(c.Rank) + string(c.Suit[:1]) }

// Redact strips the face-down cards to their id, so a snapshot can't leak them.
func Redact(cards []Card) []Card {
	out := make([]Card, len(cards))
	for i, c := range cards {
		if c.Hidden {
			c = Card{ID: c.ID, Hidden: true}
		}
		out[i] = c
	}
	return out
}

// FaceDown is the cards as someone who may not see them does.
func FaceDown(cards []Card) []Card {
	out := make([]Card, len(cards))
	for i, c := range cards {
		out[i] = Card{ID: c.ID, Hidden: true}
	}
	return out
}

// Faces is what the cards show.
func Faces(cards ...[]Card) []Face {
	var out []Face
	for _, group := range cards {
		for _, c := range group {
			out = append(out, c.Face())
		}
	}
	return out
}

// ShoeInfo is the shoe as the table shows it.
type ShoeInfo struct {
	Decks int `json:"decks"`
	Total int `json:"total"`
	Dealt int `json:"dealt"`
	// UntilShuffle is the cards left before the cut card.
	UntilShuffle int `json:"untilShuffle"`
}

// Shoe deals cards off the top and is only reshuffled between rounds, once the cut
// card is reached (NeedsShuffle). A game that wants a fresh deck every hand uses one
// deck and a penetration of 0. Not safe for concurrent use: its table's lock guards it.
type Shoe struct {
	rng         rng.Rng
	decks       int
	penetration float64
	cards       []Face
	dealt       int
	seq         int
}

// NewShoe is a shuffled shoe.
func NewShoe(r rng.Rng, decks int, penetration float64) *Shoe {
	s := &Shoe{rng: r, decks: decks, penetration: penetration, cards: make([]Face, 0, decks*52)}
	s.Shuffle()
	return s
}

func (s *Shoe) untilShuffle() int {
	cut := int(js.Round(float64(s.decks*52) * (1 - s.penetration)))
	return max(0, len(s.cards)-cut)
}

// NeedsShuffle is whether the cut card is out.
func (s *Shoe) NeedsShuffle() bool { return s.untilShuffle() <= 0 }

// Info is the shoe as the table shows it.
func (s *Shoe) Info() ShoeInfo {
	return ShoeInfo{Decks: s.decks, Total: s.decks * 52, Dealt: s.dealt, UntilShuffle: s.untilShuffle()}
}

// Shuffle puts every card back and shuffles (Fisher-Yates).
func (s *Shoe) Shuffle() {
	s.cards = s.cards[:0]
	for range s.decks {
		for _, suit := range suits {
			for _, rank := range ranks {
				s.cards = append(s.cards, Face{rank, suit})
			}
		}
	}
	for i := len(s.cards) - 1; i > 0; i-- {
		j := int(math.Floor(s.rng.Next() * float64(i+1)))
		s.cards[i], s.cards[j] = s.cards[j], s.cards[i]
	}
	s.dealt = 0
}

// Draw takes one card off the top. A shoe that runs dry mid-round reshuffles rather than stall the table.
func (s *Shoe) Draw() Card {
	if len(s.cards) == 0 {
		s.Shuffle()
	}
	face := s.cards[len(s.cards)-1]
	s.cards = s.cards[:len(s.cards)-1]
	s.dealt++
	s.seq++
	return Card{ID: "c" + strconv.Itoa(s.seq), Rank: face.Rank, Suit: face.Suit}
}

// DrawHidden is Draw, face down.
func (s *Shoe) DrawHidden() Card {
	c := s.Draw()
	c.Hidden = true
	return c
}
