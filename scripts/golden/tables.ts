// Golden vectors of the live tables' rules (shared/tables). Both sides deal the
// same hands from seeded shoes; the file keeps a hash per block and a few whole
// samples to look at when one differs. bun scripts/golden/tables.ts
import { randomInt, randomPick, seededRng } from '../../shared/rng'
import { bacTotal, BAC_SPOTS, bacSpotReturn, dealBaccarat, resolveBacBets, type BacBets } from '../../shared/tables/baccarat'
import { canDouble, canSplit, canSurrender, dealerHasBlackjack, dealerShouldHit, handScore, handStake, insuranceCost, isBlackjack, settleHand, settleSideBets, type BjHand, type BjHandStatus } from '../../shared/tables/blackjack'
import { faceOf, redact, Shoe, type Card } from '../../shared/tables/cards'
import { isChip, scaleAmount } from '../../shared/tables/chips'
import { bestHand, chDealerQualifies, compareCh, evaluateFive, resolveCh } from '../../shared/tables/casino-holdem'
import { compareTcp, evaluateTcp, resolveTcp, tcpDealerQualifies } from '../../shared/tables/three-card-poker'
import { hash, write } from './lib'

const BETS = [100, 250, 350, 101, 151, 0.0003, 1_000_000, 137.4242]
/** Card ids count up over the whole process here, per shoe in Go: leave them out. */
const codes = (cards: readonly Card[]) => cards.map(card => `${card.rank ?? ''}${card.suit?.[0] ?? ''}${card.hidden ? '?' : ''}`)

const shoes = [[6, 0.75], [8, 0.85], [1, 0], [2, 0.5]].map(([decks, penetration], s) => {
    const shoe = new Shoe(seededRng(100 + s), decks, penetration)
    const first = codes(Array.from({ length: 8 }, () => shoe.draw()))
    const lines: unknown[] = []
    for (let i = 0; i < 1_000; i++) {
        if (shoe.needsShuffle && i % 3 === 0) shoe.shuffle()
        lines.push([codes([shoe.draw(i % 7 === 0)]), shoe.info(), shoe.needsShuffle])
    }
    return { decks, penetration, first, hash: hash(lines) }
})

function blackjack(i: number) {
    const rng = seededRng(i)
    const shoe = new Shoe(rng, 6, 0.75)
    const cards = Array.from({ length: randomInt(rng, 2, 4) }, () => shoe.draw())
    const dealer = [shoe.draw(), shoe.draw(true)]
    const statuses: BjHandStatus[] = ['playing', 'stood', 'busted', 'surrendered', 'blackjack']
    const hand: BjHand = { id: 'h', cards, bet: randomPick(rng, BETS), status: randomPick(rng, statuses), doubled: rng.next() < 0.3, fromSplit: rng.next() < 0.3, score: 0, soft: false }
    const hands = Array.from({ length: randomInt(rng, 1, 4) }, () => hand)
    const flags = [canDouble(hand), canSplit(hand, hands), canSurrender(hand, hands), isBlackjack(hand), dealerHasBlackjack(dealer), dealerShouldHit(dealer)]
    const seen = [handScore(cards), handScore(dealer), codes(dealer.map(redact))]
    const upcard = dealer[0]!
    while (dealerShouldHit(dealer.map(card => ({ ...card, hidden: false })))) dealer.push(shoe.draw())
    const sides = settleSideBets({ perfectPairs: hand.bet, twentyOnePlusThree: randomPick(rng, [0, 100, 0.0003]) }, cards, upcard)
    return { cards: codes(cards), dealer: codes(dealer), bet: hand.bet, flags, seen, stake: handStake(hand), insurance: insuranceCost(hand.bet), settled: settleHand(hand, dealer), sides }
}

const bacShoe = new Shoe(seededRng(77), 8, 0.85)
const bacRng = seededRng(78)
function baccarat() {
    if (bacShoe.needsShuffle) bacShoe.shuffle()
    const { playerCards, bankerCards, ...round } = dealBaccarat(bacShoe)
    const bets = Object.fromEntries(BAC_SPOTS.map(spot => [spot, randomPick(bacRng, [0, ...BETS])])) as BacBets
    return { player: codes(playerCards), banker: codes(bankerCards), round, bets, total: bacTotal(bets), returns: BAC_SPOTS.map(spot => bacSpotReturn(spot, bets[spot], round)), payout: resolveBacBets(bets, round).payout }
}

function holdem(i: number) {
    const rng = seededRng(i)
    const shoe = new Shoe(rng, 1, 0)
    const cards = Array.from({ length: 9 }, () => shoe.draw())
    const faces = cards.map(faceOf)
    // Every few hands from a stacked board, so quads and straight flushes come up too.
    if (i % 4 === 0) {
        const suit = faces[0]!.suit
        const low = randomInt(rng, 0, 8)
        for (let c = 4; c < 8; c++) faces[c] = { suit, rank: (['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'] as const)[(low + c - 4) % 13]! }
        faces[0] = { suit, rank: (['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'] as const)[(low + 12) % 13]! }
    }
    const [hole, dealerHole, board] = [faces.slice(0, 2), faces.slice(2, 4), faces.slice(4)]
    const player = bestHand([...hole, ...board])
    const dealer = bestHand([...dealerHole, ...board])
    const aa = evaluateFive([...hole, ...board.slice(0, 3)])
    const ante = randomPick(rng, BETS)
    const bets = { ante, call: ante * 2, aa: randomPick(rng, [0, 100, 0.0003]) }
    const folded = rng.next() < 0.2
    const show = (hand: typeof player) => [hand.rank, hand.label, chDealerQualifies(hand)]
    const { outcome, aaMultiplier, staked, payout, net } = resolveCh(bets, { folded, player: folded ? null : player, dealer, aa: bets.aa > 0 ? aa : null })
    return { faces: faces.map(f => f.rank + f.suit[0]), player: show(player), dealer: show(dealer), aa: show(aa), verdict: Math.sign(compareCh(player, dealer)), bets, result: { outcome, aaMultiplier, staked, payout, net } }
}

function threeCard(i: number) {
    const rng = seededRng(i)
    const shoe = new Shoe(rng, 1, 0)
    const cards = Array.from({ length: 6 }, () => shoe.draw())
    const [player, dealer] = [evaluateTcp(cards.slice(0, 3).map(faceOf)), evaluateTcp(cards.slice(3).map(faceOf))]
    const bets = { ante: randomPick(rng, BETS), pairPlus: randomPick(rng, [0, 100, 0.0003]), played: rng.next() < 0.7 }
    const show = (hand: typeof player) => [hand.category, hand.label, tcpDealerQualifies(hand)]
    return { cards: codes(cards), player: show(player), dealer: show(dealer), verdict: Math.sign(compareTcp(player, dealer)), bets, result: resolveTcp(bets, player, dealer) }
}

function rounds(count: number, play: (i: number) => unknown) {
    const all = Array.from({ length: count }, (_, i) => play(i))
    return { samples: all.slice(0, 5), blocks: Array.from({ length: count / 500 }, (_, b) => hash(all.slice(b * 500, (b + 1) * 500))) }
}

const amounts = [0, 1, 50, 100, 123, 250, 500, 1_000, 2_500, 3_000, 25_000, 500_000, 1_000_000, 2_500_000, 2_137.75]
write('tables.json', {
    shoes,
    chips: amounts.map(v => [v, isChip(v), scaleAmount(v, 0.5), scaleAmount(v, 2)]),
    blackjack: rounds(20_000, blackjack),
    baccarat: rounds(10_000, baccarat),
    holdem: rounds(20_000, holdem),
    threeCard: rounds(20_000, threeCard)
})
