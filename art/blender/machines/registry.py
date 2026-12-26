"""Every game: its model, footprint (ARCH_SIZE), canvas height per level and accent (TYCOON_GAMES)."""
from . import boards, slots, tables

ACCENTS = {
    'spinata': '#f43f5e', 'trashpanda': '#84cc16', 'fireinthehole': '#f97316', 'candymadness': '#ec4899', 'bookofshadows': '#a855f7', 'xenoslot': '#14b8a6',
    'emberportals': '#fb923c', 'aethergates': '#eab308', 'piggyriot': '#fb7185', 'nova7s': '#e11d48', 'krakenways': '#0891b2', 'stickypaws': '#f2b632'
}


def heights(*h):
    return lambda level: h[level - 1]


CARDS = heights(40, 40, 92, 100, 126)

GAMES = {slug: (model, 3, 1, heights(94, 110, 126, 126, 150), ACCENTS[slug]) for slug, model in slots.SLOTS.items()}
GAMES |= {
    'plinko': (boards.plinko, 2, 1, heights(84, 98, 118, 118, 134), '#06b6d4'),
    'limbo': (boards.limbo, 2, 2, heights(40, 80, 100, 104, 108), '#38bdf8'),
    'wheel': (boards.wheel, 2, 1, heights(94, 94, 116, 116, 136), '#facc15'),
    'polymasters': (boards.polymasters, 2, 2, heights(50, 50, 50, 58, 106), '#0ea5e9'),
    'roulette': (tables.roulette, 3, 2, heights(40, 40, 92, 100, 118), '#ef4444'),
    'dice': (tables.dice, 2, 2, heights(40, 40, 104, 112, 112), '#22c55e'),
    'blackjack': (tables.blackjack, 3, 2, CARDS, '#10b981'),
    'three-card-poker': (tables.three_card_poker, 3, 2, CARDS, '#6366f1'),
    'baccarat': (tables.baccarat, 3, 2, CARDS, '#b91c1c'),
    'casino-holdem': (tables.casino_holdem, 3, 2, CARDS, '#1d4ed8'),
    'magichands': (tables.hands, 2, 2, heights(44, 44, 92, 104, 146), '#c084fc'),
    'mines': (tables.mines, 2, 2, heights(50, 50, 96, 106, 124), '#10b981'),
    'hilo': (tables.hilo, 2, 2, heights(88, 88, 88, 108, 134), '#8b5cf6')
}
