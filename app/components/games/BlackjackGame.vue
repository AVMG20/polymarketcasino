<script setup lang="ts">
import { Lightbulb, LightbulbOff } from 'lucide-vue-next'
import { formatCoins, sumCoins } from '#shared/money'
import {
    basicStrategy, BJ_SIDE_BETS, canDouble, handScore, handStake, canSplit, canSurrender, insuranceCost,
    PERFECT_PAIRS_LABELS, PERFECT_PAIRS_PAYS, TWENTY_ONE_PLUS_THREE_LABELS, TWENTY_ONE_PLUS_THREE_PAYS,
    type BjAction, type BjHand, type BjSideBet, type BjSpot, type PerfectPairsTier, type TwentyOnePlusThreeTier
} from '#shared/tables/blackjack'
import type { BjGameEvent, BjSeat, BjShared, BjTableAction } from '#shared/tables/blackjack-wire'
import type { SeatView } from '#shared/tables/protocol'
import type { TableResult } from '~/composables/useTableScene'
import { LAYOUT, spotOn } from '~/utils/live-table/camera'
import { fanHand } from '~/utils/live-table/hands'
import type { CardSpec, PileSpec } from '~/utils/live-table/stage'

const GAME = LAYOUT.games.blackjack
const SPOTS: readonly BjSpot[] = ['main', ...BJ_SIDE_BETS]

const sound = useTableSound()
const said = ref('')
const table = useLiveTable<BjSeat, BjShared, BjTableAction>('blackjack', (payload) => {
    const event = payload as BjGameEvent
    if (event.type === 'shuffle') {
        sound.play('shuffle')
        said.value = 'Fresh shuffle!'
    } else if (event.type === 'action') {
        said.value = { hit: 'Card!', stand: 'Standing.', double: 'Doubling down!', split: 'Splitting them!', surrender: 'Half back, no hard feelings.' }[event.action] ?? ''
        if (event.action === 'double' || event.action === 'split') scene.stage.value?.dealer.feel('happy', 1.2)
    }
}, seat => seat.hands.reduce((sum, hand) => sum + handStake(hand), 0) + seat.insurance
    + (seat.hands.length ? (seat.sideResults ? seat.sideResults.reduce((sum, side) => sum + side.stake, 0) : BJ_SIDE_BETS.reduce((sum, key) => sum + seat.pendingSide[key], 0)) : 0))
const { state, mySeat, phase, connected } = table
const scene = useTableScene('blackjack', table)
const { stage, view, seats, mine } = scene
/** What the player can stake: coins first, then chips. */
const purse = useBankroll().total
const chip = ref(100)

const game = computed(() => state.value?.game ?? null)
const me = computed(() => mySeat.value?.game ?? null)
const betting = computed(() => phase.value === 'betting' && !!me.value)
/** Alone at the table, the next bet cuts the pause after a hand short. */
const canBet = computed(() => !!me.value && (betting.value || (phase.value === 'payout' && scene.alone.value && scene.outcomeShown.value)))
const showBets = computed(() => !!me.value && (phase.value === 'betting' || phase.value === 'payout'))

const bets = useQuickBets<BjSpot>(SPOTS, () => (me.value && phase.value === 'betting' ? { main: me.value.pendingBet, ...me.value.pendingSide } : null), table.refused)
const lastTotal = computed(() => (me.value ? sumCoins([me.value.lastBet, ...BJ_SIDE_BETS.map(key => me.value!.lastSide[key])]) : 0))
const available = computed(() => Math.max(0, purse.value - bets.total.value))

function place(spot: BjSpot) {
    if (!canBet.value) return
    if (spot !== 'main' && !bets.amounts.value.main) return void sound.play('refuse')
    if (chip.value > available.value) return void sound.play('refuse')
    if (table.act({ t: 'bet', spot, amount: chip.value }) && betting.value) bets.add(spot, chip.value)
}
function tidy(action: BjTableAction) {
    sound.play('press')
    table.act(action)
}

// ─── turns ───────────────────────────────────────────────────────────────────
const myTurn = computed(() => phase.value === 'playing' && game.value?.activeSeat === mine.value && mine.value !== null && game.value?.activeHand !== null)
const activeHand = computed<BjHand | null>(() => (myTurn.value && me.value ? me.value.hands[game.value!.activeHand!] ?? null : null))
const offerInsurance = computed(() => phase.value === 'insurance' && !!me.value?.hands.length && !me.value.insuranceDecided)
const { on: hints, toggle: toggleHints } = useTableSwitch('casino:bj-hints')
const hint = computed<BjAction | null>(() => {
    const upcard = game.value?.dealer.cards[0]?.rank
    if (!hints.value || !activeHand.value || !upcard || !me.value) return null
    return basicStrategy(activeHand.value, upcard, me.value.hands)
})

// One decision per snapshot: a double tap must not hit twice or re-split.
const lock = useActionLock(() => `${phase.value}|${game.value?.activeSeat}|${game.value?.activeHand}|${JSON.stringify(me.value?.hands)}|${me.value?.insuranceDecided}|${table.refused.value}`)
function play(action: BjAction) {
    if (!lock.run(() => table.act({ t: 'play', action }))) return
    sound.play('press')
    // The dealer reaches for the shoe at once; the card itself comes with the answer.
    if ((action === 'hit' || action === 'double') && mine.value !== null) stage.value?.anticipate(handPlace(mine.value, game.value!.activeHand!, me.value!.hands.length))
}
function insure(take: boolean) {
    if (lock.run(() => table.act({ t: 'insurance', take }))) sound.play('press')
}

const ACTIONS = computed(() => {
    const hand = activeHand.value
    if (!hand || !me.value) return []
    const poor = hand.bet > purse.value
    return [
        { key: 'hit' as const, label: 'HIT', tone: 'green', off: false, note: '' },
        { key: 'stand' as const, label: 'STAND', tone: 'red', off: false, note: '' },
        { key: 'double' as const, label: 'DOUBLE', tone: 'yellow', off: !canDouble(hand) || poor, note: `+${formatCoins(hand.bet)}` },
        { key: 'split' as const, label: 'SPLIT', tone: 'violet', off: !canSplit(hand, me.value.hands) || poor, note: `+${formatCoins(hand.bet)}` },
        { key: 'surrender' as const, label: 'GIVE UP', tone: 'slate', off: !canSurrender(hand, me.value.hands), note: 'half back' }
    ]
})

// ─── the table: what lies where ──────────────────────────────────────────────
const dealerAt = computed(() => spotOn(view.value, GAME.dealer as unknown as Record<'wide' | 'tall', number[]>))

/** The middle of a seat's hand: one in front of the bet, split ones side by side. */
function handPlace(seat: number, index: number, count: number) {
    const hero = scene.isHero(seat)
    const wide = view.value === 'wide'
    const steps = hero ? (wide ? [0, 2.45, 1.75, 1.42] : [0, 2.3, 1.66, 1.24]) : [0, 1.5, 1.1, 0.84]
    const sizes = hero ? (wide ? [1, 0.92, 0.72, 0.6] : [1, 0.82, 0.62, 0.5]) : [1, 0.72, 0.54, 0.44]
    const x = (index - (count - 1) / 2) * steps[count - 1]!
    const at = scene.place(seat, x, 0)
    return { ...at, s: at.s * sizes[count - 1]!, dx: x }
}

/** Upcard and hole card side by side; the draws fan out from there. */
const dealerStep = (n: number) => (n <= 2 ? 1.08 : Math.min(0.92, 3.4 / (n - 1)))
const dealerHalf = computed(() => {
    const n = game.value?.dealer.cards.length ?? 0
    return 0.5 + dealerStep(n) * (n - 1) / 2
})

const cards = computed<CardSpec[]>(() => {
    const out: CardSpec[] = []
    const g = game.value
    if (!g) return out
    const dealt = seats.value.filter(seat => seat?.game.hands.length)
    seats.value.forEach((seat, index) => {
        if (!seat) return
        const turn = dealt.indexOf(seat)
        seat.game.hands.forEach((hand, h) => {
            const at = handPlace(index, h, seat.game.hands.length)
            const active = phase.value === 'playing' && g.activeSeat === index && g.activeHand === h
            const lost = scene.outcomeShown.value && (hand.status === 'lost' || hand.status === 'surrendered')
            const busted = hand.status === 'busted' && scene.allUp(hand.cards)
            const room = seat.game.hands.length > 1 ? 2.1 : 2.6
            out.push(...fanHand(hand.cards, at, i => i * 20 + turn + h * 0.2, { room, dim: busted || lost || hand.status === 'surrendered', lift: active ? 0.14 : 0 }))
        })
    })
    const n = g.dealer.cards.length
    const at = dealerAt.value
    const step = dealerStep(n)
    g.dealer.cards.forEach((card, i) => out.push({ card, x: at.x + (i - (n - 1) / 2) * step, y: at.y, s: at.s, order: i * 20 + 19 }))
    return out
})

const piles = computed<Record<string, PileSpec>>(() => {
    const out: Record<string, PileSpec> = {}
    seats.value.forEach((seat, index) => {
        if (!seat) return
        const g = seat.game
        const from = scene.owner(index)
        const own = index === mine.value && phase.value === 'betting'
        const add = (key: string, x: number, y: number, amount: number, size = 1) => {
            const at = scene.place(index, x, y)
            out[`${seat.playerId}:${key}`] = { x: at.x, y: at.y, s: at.s * size, amount, from }
        }
        if (g.hands.length) {
            const count = g.hands.length
            const x = (h: number) => handPlace(index, h, count).dx
            g.hands.forEach((hand, h) => {
                add(count > 1 && h > 0 ? `main:${h}` : 'main', x(h), GAME.spots.main.y, hand.bet, count > 2 ? 0.8 : 1)
                if (hand.doubled) add(`double:${h}`, x(h) + (count > 2 ? 0.5 : 0.62), GAME.spots.main.y - 0.12, hand.bet, count > 2 ? 0.8 : 1)
            })
            if (g.insurance) add('insurance', 0.7, -1.5, g.insurance, 0.72)
        } else {
            add('main', 0, GAME.spots.main.y, own ? bets.amounts.value.main : g.pendingBet)
        }
        for (const key of BJ_SIDE_BETS) add(key, GAME.spots[key].x, GAME.spots[key].y, g.hands.length ? g.pendingSide[key] : own ? bets.amounts.value[key] : g.pendingSide[key], 0.86)
    })
    return out
})

watch([stage, cards, piles, () => state.value?.roundId], ([to, dealt, laid, round], [, , , before]) => {
    if (!to) return
    if (round !== before) to.release()
    // Everyone's first two cards inside the deal's two seconds, however full the table.
    const n = dealt.filter(spec => spec.order < 40).length
    to.syncCards(dealt, phase.value === 'dealing' ? Math.min(0.3, 1.5 / Math.max(1, n)) : 0.22)
    to.syncPiles(laid)
}, { immediate: true, flush: 'post' })

// Lights: the seat to act, and its clock.
watch([stage, view, () => table.clock.value, () => game.value?.activeSeat, () => game.value?.activeHand, offerInsurance, mine], () => {
    const to = stage.value
    if (!to) return
    const active = phase.value === 'playing' && game.value?.activeSeat !== null ? game.value!.activeSeat! : null
    const spot = (seat: number, x = 0) => scene.place(seat, x, GAME.spots.main.y)
    if (active !== null) {
        const hand = handPlace(active, game.value!.activeHand ?? 0, seats.value[active]?.game.hands.length ?? 1)
        const at = spot(active, hand.dx)
        to.setSpots([{ x: at.x, y: at.y, r: 0.62 * at.s, color: 0xffe28a }])
        to.setCountdown(scene.clockAt(at, 0.62 * at.s))
        to.dealer.lookAt(at.x)
    } else {
        to.setSpots([])
        const at = mine.value !== null && (phase.value === 'betting' || offerInsurance.value) ? spot(mine.value) : null
        to.setCountdown(at ? scene.clockAt(at, 0.62) : null)
        to.dealer.lookAt(0)
    }
}, { immediate: true, flush: 'post' })

// ─── side bets settle as soon as the opening cards are read ───────────────────
const sideShown = ref<number>(-1)
const sideDone = new Set<string>()
watch([stage, () => state.value?.roundId, () => seats.value.map(seat => !!seat?.game.sideResults).join()], async ([to, round]) => {
    if (!to) return
    await to.settled()
    if (state.value?.roundId !== round) return
    sideShown.value = round ?? -1
    seats.value.forEach((seat, index) => {
        for (const side of seat?.game.sideResults ?? []) {
            const key = `${seat!.playerId}:${side.key}`
            if (!side.stake || sideDone.has(`${round}:${key}`)) continue
            sideDone.add(`${round}:${key}`)
            to.settlePile(key, side.payout, scene.owner(index), index * 0.06)
            if (index !== mine.value || !side.payout) continue
            sound.play(side.multiplier >= 10 ? 'bigwin' : 'win')
            to.celebrate(scene.place(index, GAME.spots[side.key].x, GAME.spots[side.key].y), side.multiplier >= 10 ? 'big' : 'win')
            to.dealer.feel('happy', 2)
        }
    })
}, { flush: 'post' })
const mySides = computed(() => (sideShown.value === state.value?.roundId ? me.value?.sideResults ?? [] : []).filter(side => side.payout > 0))

// ─── the end of the hand ─────────────────────────────────────────────────────
const result = ref<TableResult | null>(null)
scene.onOutcome(() => phase.value === 'payout', () => {
    const to = stage.value!
    const dealer = game.value!.dealer
    if (dealer.busted) to.dealer.feel('oh', 2.2)
    seats.value.forEach((seat, index) => {
        if (!seat) return
        const g = seat.game
        g.hands.forEach((hand, h) => {
            const back = hand.payout ?? 0
            const key = `${seat.playerId}:${h ? `main:${h}` : 'main'}`
            const wait = 0.1 + index * 0.08 + h * 0.12
            // A doubled hand's two piles go the same way.
            to.settlePile(key, hand.doubled ? back / 2 : back, scene.owner(index), wait)
            if (hand.doubled) to.settlePile(`${seat.playerId}:double:${h}`, back / 2, scene.owner(index), wait)
        })
        if (g.insurance) to.settlePile(`${seat.playerId}:insurance`, dealer.blackjack ? g.insurance * 3 : 0, scene.owner(index), 0.1)
    })
    const seat = mySeat.value
    if (!seat || !seat.game.hands.length || seat.lastNet === null) return
    const net = seat.lastNet
    const staked = table.inPlay.value
    const natural = seat.game.hands.some(hand => hand.status === 'blackjack')
    const bust = seat.game.hands.every(hand => hand.status === 'busted')
    const payout = seat.lastPayout ?? sumCoins([staked, net])
    const kind = resultKind(payout, net, staked)
    const title = natural && net > 0 ? 'Blackjack!' : net > 0 ? 'You win' : net === 0 ? 'Push' : bust ? 'Bust' : dealer.blackjack ? 'Dealer has it' : seat.game.hands[0]!.status === 'surrendered' ? 'Gave up' : 'Dealer wins'
    result.value = { id: `${state.value!.roundId}`, title, kind: natural && kind === 'win' ? 'big' : kind, payout, net }
    if (net > 0) {
        sound.play(natural ? 'blackjack' : kind === 'win' ? 'win' : 'bigwin')
        to.celebrate({ x: 0, y: 0 }, natural || kind === 'big' ? 'big' : kind === 'huge' ? 'huge' : 'win')
        if (natural || kind !== 'win') to.dealer.cheer()
        else to.dealer.feel('happy', 2)
    } else {
        sound.play(net === 0 ? 'push' : 'lose')
    }
})
watch(phase, now => now !== 'payout' && (result.value = null))

// Your hand going over is felt when the card turns, not when the round is settled.
const thud = ref(0)
const bustedHands = computed(() => (me.value?.hands ?? []).filter(hand => hand.status === 'busted' && scene.allUp(hand.cards)).length)
watch(bustedHands, (now, before) => {
    if (now <= before || !stage.value) return
    thud.value++
    sound.play('bust')
    stage.value.dealer.feel('oh', 1.8)
})
const naturalSeen = computed(() => !!me.value?.hands.some(hand => hand.status === 'blackjack' && scene.allUp(hand.cards)) && phase.value !== 'payout')
watch(naturalSeen, (now) => {
    if (!now || !stage.value) return
    stage.value.ring({ x: 0, y: 0 }, 1.1, 0xffe08a)
    sound.play('reveal')
})
watch(myTurn, turn => turn && sound.play('turn'))
watch(phase, (now, before) => {
    if (now === 'betting' && before && me.value) sound.play('open')
    if (now === 'dealing') sound.play('close')
})
// The hole card is the dealer's to turn.
watch(() => game.value?.dealer.cards.filter(card => card.hidden).length ?? 0, (now, before) => now < before && phase.value === 'dealer' && stage.value?.dealer.flip())

// ─── what to read ────────────────────────────────────────────────────────────
const dealerRead = computed(() => {
    const dealer = game.value?.dealer
    const seen = dealer?.cards.filter(scene.up) ?? []
    if (!seen.length) return null
    const { total, soft } = handScore(seen)
    const all = seen.length === dealer!.cards.length
    return { text: all && dealer!.blackjack ? 'BLACKJACK' : seen.length === 1 && total === 11 ? 'A' : total > 21 ? `BUST ${total}` : soft && total < 17 ? `${total - 10}/${total}` : `${total}`, tone: total > 21 ? 'bust' : all && dealer!.blackjack ? 'gold' : '' }
})

interface HandRead { key: string, x: number, y: number, text: string, tone: string, hero: boolean, side: boolean }
function readHand(seat: SeatView<BjSeat>, hand: BjHand, index: number, h: number): HandRead | null {
    const seen = hand.cards.filter(scene.up)
    if (!seen.length) return null
    const at = handPlace(index, h, seat.game.hands.length)
    const { total, soft } = handScore(seen)
    const all = seen.length === hand.cards.length
    let text = soft && total < 21 && hand.status === 'playing' ? `${total - 10}/${total}` : `${total}`
    let tone = ''
    if (all && hand.status === 'busted') [text, tone] = [`BUST ${total}`, 'bust']
    else if (all && (hand.status === 'blackjack' || (hand.status === 'push' && total === 21 && hand.cards.length === 2 && !hand.fromSplit))) [text, tone] = ['BLACKJACK', 'gold']
    else if (hand.status === 'surrendered') tone = 'dim'
    else if (total === 21) tone = 'gold'
    if (scene.outcomeShown.value) {
        if (hand.status === 'won') tone = 'win'
        else if (hand.status === 'lost') tone = 'dim'
        else if (hand.status === 'push') [text, tone] = [`${total} PUSH`, 'push']
    }
    if (phase.value === 'playing' && game.value?.activeSeat === index && game.value.activeHand === h && !tone) tone = 'live'
    // Yours stands left of the hand, clear of the indices; the others' over their cards.
    const hero = scene.isHero(index)
    const n = hand.cards.length
    const half = (1 + Math.min(0.5, 1.6 / Math.max(1, n - 1)) * (n - 1)) / 2
    const split = seat.game.hands.length > 1
    return { key: hand.id, x: hero && !split ? at.x - (half + 0.08) * at.s : at.x, y: at.y + (hero && !split ? 0.1 : 1.0) * at.s, text, tone, hero, side: hero && !split }
}
const reads = computed(() => seats.value.flatMap((seat, index) => (seat ? seat.game.hands.map((hand, h) => readHand(seat, hand, index, h)) : [])).filter(read => !!read))

/** What a seat has on its main bet, for the tag under the chips. */
const stakes = computed(() => seats.value.flatMap((seat, index) => {
    // On a phone the others' bets stand on their plates.
    if (!seat || scene.outcomeShown.value || (view.value === 'tall' && !scene.isHero(index))) return []
    const g = seat.game
    const list = g.hands.length
        ? g.hands.map((hand, h) => ({ key: `${index}:${h}`, dx: handPlace(index, h, g.hands.length).dx, amount: handStake(hand) }))
        : [{ key: `${index}:0`, dx: 0, amount: index === mine.value ? bets.amounts.value.main : g.pendingBet }]
    return list.filter(item => item.amount > 0).map(item => ({ ...item, at: scene.place(index, item.dx, GAME.spots.main.y - 0.56), hero: scene.isHero(index), tight: view.value === 'tall' && list.length > 2 }))
}))

const staked = (seat: SeatView<BjSeat>) => (seat.game.hands.length ? seat.game.hands.reduce((sum, hand) => sum + handStake(hand), 0) : seat.game.pendingBet)

const mySpots = computed(() => SPOTS.map((spot) => {
    const main = spot === 'main'
    const { x, y, r } = GAME.spots[spot]
    return {
        key: spot, x, y, w: r * 2, h: r * 2,
        label: main ? 'your hand' : spot === 'perfectPairs' ? 'Perfect Pairs' : '21+3',
        // The main bet's own tag stays through the hand (`stakes`).
        amount: main || phase.value !== 'betting' ? 0 : bets.amounts.value[spot],
        open: canBet.value && (main || bets.amounts.value.main > 0),
        call: main && canBet.value && !bets.total.value,
        odds: main ? undefined : `to ${spot === 'perfectPairs' ? PERFECT_PAIRS_PAYS.perfect : TWENTY_ONE_PLUS_THREE_PAYS.suitedTrips}:1`
    }
}))

const say = computed(() => {
    const g = game.value
    const s = state.value
    if (!s || !g) return ''
    const name = mySeat.value?.name.split(' ')[0]
    if (scene.outcomeShown.value && phase.value === 'payout') {
        if (g.dealer.blackjack) return 'Blackjack for the house.'
        if (g.dealer.busted) return `${g.dealer.score}! Too many for me.`
        // Nobody left to beat: the dealer never drew.
        return g.dealer.score < 17 ? 'Better luck on the next one.' : `${g.dealer.score} for me.`
    }
    switch (phase.value) {
        case 'idle': return 'Take a seat!'
        case 'betting': return me.value && bets.amounts.value.main ? `Good luck, ${name}!` : 'Place your bets!'
        case 'dealing': return 'No more bets.'
        case 'insurance': return 'Insurance, anyone?'
        case 'playing': {
            const seat = seats.value[g.activeSeat ?? -1]
            const hand = seat?.game.hands[g.activeHand ?? -1]
            if (!seat || !hand) return ''
            return myTurn.value ? (hand.cards.length > 2 ? `${hand.score}. Another?` : `${hand.score}. Your move, ${name}.`) : `${seat.name.split(' ')[0]} is thinking.`
        }
        case 'beat': return said.value
        case 'dealer': return dealerRead.value ? `I have ${dealerRead.value.text.replace('BUST ', '')}.` : 'My turn.'
        default: return ''
    }
})

const upcard = computed(() => (dealerRead.value && game.value?.dealer.cards[0] ? handScore([game.value.dealer.cards[0]]).total : null))
const prompt = computed(() => {
    if (result.value && phase.value === 'payout') return result.value.net > 0 ? `Paid out ${formatCoins(result.value.payout)}` : result.value.net < 0 ? 'On to the next' : 'Your bet comes back'
    if (phase.value === 'betting') return bets.amounts.value.main ? (mySeat.value?.votedStart ? 'Waiting for the others' : 'Ready to deal?') : 'Tap the circle to bet'
    if (phase.value === 'dealing') return 'Cards are coming'
    if (offerInsurance.value) return `Insure for ${formatCoins(insuranceCost(me.value!.hands[0]!.bet))}?`
    if (myTurn.value && activeHand.value) return `Your ${activeHand.value.soft ? 'soft ' : ''}${activeHand.value.score} against ${upcard.value === 11 ? 'an ace' : upcard.value}`
    if (phase.value === 'playing') return `${seats.value[game.value?.activeSeat ?? -1]?.name ?? 'The table'} is playing`
    if (!me.value?.hands.length) return 'In from the next hand'
    return 'The dealer plays'
})
const tone = computed(() => (result.value ? (result.value.net > 0 ? 'win' : result.value.net < 0 ? 'lose' : '') : myTurn.value || offerInsurance.value ? 'turn' : ''))
const focus = computed(() => (myTurn.value ? 'hero' : phase.value === 'dealer' ? 'dealer' : 'table'))

// ─── what the side bets pay, where you place them ────────────────────────────
const PAIRS_EXAMPLES: Record<PerfectPairsTier, string> = { perfect: 'Qh Qh', coloured: 'Qh Qd', mixed: 'Qh Qs' }
const POKER_EXAMPLES: Record<TwentyOnePlusThreeTier, string> = { suitedTrips: '7h 7h 7h', straightFlush: '9s 10s Js', trips: '7h 7d 7s', straight: '9s 10h Jd', flush: '2c 7c Kc' }
const paytables = {
    perfectPairs: { title: 'Perfect Pairs', note: 'Your first two cards are a pair', rows: (Object.keys(PAIRS_EXAMPLES) as PerfectPairsTier[]).map(tier => ({ label: PERFECT_PAIRS_LABELS[tier], example: PAIRS_EXAMPLES[tier], pays: `${PERFECT_PAIRS_PAYS[tier]}:1` })) },
    twentyOnePlusThree: { title: '21+3', note: 'Your two cards and the dealer\'s first make a poker hand', rows: (Object.keys(POKER_EXAMPLES) as TwentyOnePlusThreeTier[]).map(tier => ({ label: TWENTY_ONE_PLUS_THREE_LABELS[tier], example: POKER_EXAMPLES[tier], pays: `${TWENTY_ONE_PLUS_THREE_PAYS[tier]}:1` })) }
} as const
const info = ref<BjSideBet | null>(null)
</script>

<template>
  <LiveTableShell
    v-bind="scene.shell.value"
    :say="say"
    :prompt="prompt"
    :tone="tone"
    :hurry="myTurn || offerInsurance || (betting && !bets.total.value)"
    :focus="focus"
    :thud="thud"
    v-on="scene.shellOn"
  >
    <template #felt="{ at, span }">
      <LiveTableSeats
        :scene="scene" :at="at" :seats="seats" :sit-y="GAME.spots.main.y" :bubbles="table.bubbles.value" :connected="connected"
        :betting="phase === 'betting'" :quiet="!!result" :stake="staked" :net="seat => seat.lastNet"
        :turn="(seat, i) => (phase === 'playing' && game?.activeSeat === i) || (phase === 'insurance' && !!seat.game.hands.length && !seat.game.insuranceDecided)"
      />

      <!-- Your spots: tap to place the chip in hand. -->
      <template v-if="mySeat">
        <LiveTableSpots :spots="mySpots" :at="at" :span="span" :tags="showBets && !result" @place="place" @info="key => (info = key === 'main' || info === key ? null : key)" />
        <LiveTableNote v-if="info" class="lt-note" :style="at(0, 1.0)" :title="paytables[info].title" :note="paytables[info].note" :rows="[...paytables[info].rows]" @close="info = null" />
      </template>

      <!-- Bets and hands, read out. -->
      <span v-for="stake in stakes" :key="stake.key" class="lt-amt" :class="{ hero: stake.hero, tight: stake.tight }" :style="at(stake.at.x, stake.at.y)">{{ formatCoins(stake.amount, stake.tight) }}</span>
      <span v-if="dealerRead" class="lt-total" :class="[dealerRead.tone, 'right']" :style="at(dealerAt.x + dealerHalf + 0.12, dealerAt.y)">{{ dealerRead.text }}</span>
      <span v-for="read in reads" :key="read!.key" class="lt-total" :class="[read!.tone, { 'hero': read!.hero, 'side': read!.side, 'tight': view === 'tall' && read!.hero && !read!.side, 'lt-quiet': result && !read!.hero }]" :style="at(read!.x, read!.y)"><b :key="read!.text">{{ read!.text }}</b></span>
      <span v-for="side in mySides" v-show="!result" :key="side.key" class="lt-sidewin" :style="at(GAME.spots[side.key].x * 1.05, GAME.spots[side.key].y + 0.7)">{{ side.label }}<b>+{{ formatCoins(side.payout) }}</b></span>
      <LiveTableResult v-if="result" :key="result.id" :result="result" :style="at(0, 1.42)" />
    </template>

    <template #tools>
      <button type="button" class="lt-pill" :class="{ on: hints }" :aria-pressed="hints" title="Show the best move" @click="toggleHints">
        <Lightbulb v-if="hints" class="size-4" :stroke-width="2.75" /><LightbulbOff v-else class="size-4" :stroke-width="2.75" /><span class="max-sm:hidden">Hints</span>
      </button>
    </template>

    <template #controls>
      <LiveTableBetDock
        v-if="showBets"
        v-model="chip"
        :total="bets.total.value"
        :last="lastTotal"
        :available="available"
        :open="canBet"
        :can-undo="bets.total.value > 0"
        :can-deal="betting && bets.amounts.value.main > 0"
        :voted="!!mySeat?.votedStart"
        :votes="scene.votes.value"
        @repeat="tidy({ t: 'repeat' })"
        @scale="factor => tidy({ t: 'scale', factor })"
        @undo="tidy({ t: 'undo' })"
        @clear="tidy({ t: 'clear' })"
        @deal="sound.play('press'); table.voteStart()"
      />
      <div v-else-if="offerInsurance" class="lt-actions">
        <button type="button" class="lb-tile lb-tile-slate" :disabled="lock.locked.value" @click="insure(false)">NO THANKS</button>
        <button type="button" class="lb-tile lb-tile-yellow" :disabled="lock.locked.value || insuranceCost(me!.hands[0]!.bet) > purse" @click="insure(true)">INSURE<small>pays 2:1 if I have blackjack</small></button>
      </div>
      <div v-else-if="myTurn && activeHand" class="lt-actions five">
        <button v-for="action in ACTIONS" :key="action.key" type="button" class="lb-tile" :class="[`lb-tile-${action.tone}`, { 'lb-hint': hint === action.key }]" :disabled="lock.locked.value || action.off" @click="play(action.key)">
          <span v-if="hint === action.key" class="lb-best">BEST</span>{{ action.label }}<small v-if="action.note && !action.off">{{ action.note }}</small>
        </button>
      </div>
      <LiveTableStake v-else :amount="scene.outcomeShown.value ? 0 : table.inPlay.value" />
    </template>

    <template #rules>
      <p>Get closer to 21 than the dealer without going over. Six decks, the dealer stands on every 17. Blackjack pays 3 to 2, a win 1 to 1.</p>
      <p>Double on any first two cards (also after a split), split pairs up to four hands (split aces get one card each), surrender your first two cards for half your bet back. With an ace showing, insurance costs half your bet and pays 2 to 1.</p>
      <p>Side bets read your first two cards: Perfect Pairs pays 25:1 (same suit), 12:1 (same colour), 6:1 (mixed). 21+3 adds the dealer's upcard: suited trips 100:1, straight flush 40:1, three of a kind 30:1, straight 10:1, flush 5:1.</p>
      <p>Return to player about 99.6% with basic strategy; Perfect Pairs 93.9%, 21+3 95.4%.</p>
    </template>
  </LiveTableShell>
</template>
