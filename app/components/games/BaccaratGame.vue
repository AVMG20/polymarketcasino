<script setup lang="ts">
import { formatCoins, sumCoins } from '#shared/money'
import {
    BAC_PAYS, BAC_SPOTS, bacHandTotal, bacSpotReturn, bacTotal,
    type BacAction, type BacBets, type BacGameEvent, type BacSeat, type BacShared, type BacSpot
} from '#shared/tables/baccarat'
import type { Card } from '#shared/tables/cards'
import type { TableResult } from '~/composables/useTableScene'
import { LAYOUT, spotOn, type ViewName } from '~/utils/live-table/camera'
import { fanHand } from '~/utils/live-table/hands'
import type { CardSpec, PileSpec } from '~/utils/live-table/stage'

const GAME = LAYOUT.games.baccarat
const SIDES = ['player', 'banker'] as const
type Side = typeof SIDES[number]

const sound = useTableSound()
const table = useLiveTable<BacSeat, BacShared, BacAction>('baccarat', payload => (payload as BacGameEvent).type === 'shuffle' && sound.play('shuffle'), seat => bacTotal(seat.staked))
const { state, mySeat, phase } = table
const scene = useTableScene('baccarat', table)
const { stage, view, seats, mine } = scene
/** What the player can stake: coins first, then chips. */
const purse = useBankroll().total
const chip = ref(100)

const me = computed(() => mySeat.value?.game ?? null)
const round = computed(() => state.value?.game.round ?? null)
const history = computed(() => state.value?.game.history ?? [])
const betting = computed(() => phase.value === 'betting' && !!me.value)

const bets = useQuickBets<BacSpot>(BAC_SPOTS, () => (me.value && phase.value === 'betting' ? me.value.bets : null), table.refused)
const available = computed(() => Math.max(0, purse.value - bets.total.value))
function place(spot: BacSpot) {
    if (!betting.value) return
    if (chip.value > available.value) return void sound.play('refuse')
    if (table.act({ t: 'bet', spot, amount: chip.value })) bets.add(spot, chip.value)
}
function tidy(action: BacAction) {
    sound.play('press')
    table.act(action)
}

// ─── the reveal ──────────────────────────────────────────────────────────────
// The whole hand comes in one snapshot. It is dealt face down and turned the way a dealer does it: the Player's two,
// the Banker's two, then the thirds, the cards that decide peeled slowly. The server settles 6.5 s after the deal.
/** Cards on the table so far, and the ones turned. */
const dealt = ref(99)
const turned = ref(new Set<string>())
const revealed = ref(true)
let run = 0
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

watch([() => round.value?.playerCards[0]?.id, stage], async ([id, to], [before]) => {
    const mineNow = ++run
    if (!id || !round.value) {
        revealed.value = false
        turned.value = new Set()
        dealt.value = 0
        return
    }
    const { playerCards, bankerCards } = round.value
    // Walked in on it, or no canvas to show it on: it is simply there.
    if (id === before || phase.value !== 'dealing' || !to) {
        dealt.value = 99
        turned.value = new Set([...playerCards, ...bankerCards].map(card => card.id))
        revealed.value = true
        return
    }
    const live = () => mineNow === run
    const turn = (...cards: (Card | undefined)[]) => {
        turned.value = new Set([...turned.value, ...cards.filter(card => !!card).map(card => card!.id)])
    }
    const thirds = playerCards.length + bankerCards.length - 4
    /** A slow peel, for the seat's own side when there is time for it. */
    const peel = async (card: Card, seconds: number) => {
        to.squeeze(card.id, seconds)
        await wait(seconds * 1_000 + 420)
        if (live()) turn(card)
    }
    revealed.value = false
    turned.value = new Set()
    dealt.value = 4
    await wait(1_050)
    if (!live()) return
    to.dealer.lookAt(-2)
    turn(playerCards[0])
    if (thirds) turn(playerCards[1])
    else await peel(playerCards[1]!, 0.9)
    await wait(thirds ? 700 : 150)
    if (!live()) return
    to.dealer.lookAt(2)
    turn(bankerCards[0])
    if (thirds) turn(bankerCards[1])
    else await peel(bankerCards[1]!, 1.1)
    await wait(650)
    for (const card of [playerCards[2], bankerCards[2]]) {
        if (!card) continue
        if (!live()) return
        dealt.value = card === playerCards[2] ? 5 : 6
        await wait(470)
        if (!live()) return
        await peel(card, thirds === 2 ? 0.75 : 1.3)
    }
    to.dealer.lookAt(0)
    if (live()) revealed.value = true
}, { immediate: true })
onBeforeUnmount(() => void run++)

/** The hand as far as it has been dealt. */
function onTable(side: Side): Card[] {
    if (!round.value) return []
    const cards = side === 'player' ? round.value.playerCards : round.value.bankerCards
    return cards.slice(0, dealt.value >= (side === 'player' ? 5 : 6) ? 3 : 2)
}
const total = (side: Side) => bacHandTotal(onTable(side).filter(scene.up))
const winner = computed(() => (revealed.value && scene.outcomeShown.value ? round.value?.winner ?? null : null))

// ─── the table: what lies where ──────────────────────────────────────────────
const handAt = (side: Side) => spotOn(view.value, GAME[side] as unknown as Record<ViewName, number[]>)
const cards = computed<CardSpec[]>(() => SIDES.flatMap((side, k) => fanHand(onTable(side), handAt(side), i => (i < 2 ? i * 10 + k : 40 + k), { step: 1.04, room: 2.16 })
    .map(spec => ({ ...spec, hold: !turned.value.has(spec.card.id), dim: !!winner.value && winner.value !== side && winner.value !== 'tie' }))))

const stakeOn = (seat: BacSeat, spot: BacSpot, own: boolean) => (phase.value === 'betting' ? (own ? bets.amounts.value[spot] : seat.bets[spot]) : seat.staked[spot])
const piles = computed<Record<string, PileSpec>>(() => {
    const out: Record<string, PileSpec> = {}
    seats.value.forEach((seat, index) => {
        if (!seat) return
        for (const spot of BAC_SPOTS) {
            const at = scene.place(index, GAME.spots[spot].x, GAME.spots[spot].y)
            out[`${seat.playerId}:${spot}`] = { x: at.x, y: at.y, s: at.s, amount: stakeOn(seat.game, spot, index === mine.value), from: scene.owner(index) }
        }
    })
    return out
})
watch([stage, cards, piles, () => state.value?.roundId], ([to, laid, chips, id], [, , , before]) => {
    if (!to) return
    if (id !== before) to.release()
    to.syncCards(laid, 0.17)
    to.syncPiles(chips)
}, { immediate: true, flush: 'post' })

watch([stage, view, () => table.clock.value, betting], () => {
    // Five boxes, one clock: it runs round the tie in the middle.
    stage.value?.setCountdown(betting.value ? scene.clockAt({ x: 0, y: GAME.spots.playerPair.y * (view.value === 'tall' ? GAME.narrow : 1) }, 0.34) : null)
}, { immediate: true, flush: 'post' })

// ─── the end of the hand ─────────────────────────────────────────────────────
const back = (staked: BacBets) => sumCoins(BAC_SPOTS.map(spot => bacSpotReturn(spot, staked[spot], round.value!)))
const net = (seat: { game: BacSeat }) => (round.value && bacTotal(seat.game.staked) ? sumCoins([back(seat.game.staked), -bacTotal(seat.game.staked)]) : null)
const result = ref<TableResult | null>(null)
scene.onOutcome(() => revealed.value && !!round.value && phase.value !== 'betting', () => {
    const to = stage.value!
    const hand = round.value!
    if (hand.winner !== 'tie') to.ring({ ...handAt(hand.winner) }, 1.1, 0xffd65a)
    sound.play('reveal')
    seats.value.forEach((seat, index) => {
        if (!seat) return
        BAC_SPOTS.forEach((spot, i) => seat.game.staked[spot] && to.settlePile(`${seat.playerId}:${spot}`, bacSpotReturn(spot, seat.game.staked[spot], hand), scene.owner(index), 0.2 + index * 0.06 + i * 0.06))
    })
    const staked = me.value ? bacTotal(me.value.staked) : 0
    if (!staked) return
    const payout = back(me.value!.staked)
    const won = sumCoins([payout, -staked])
    const kind = resultKind(payout, won, staked)
    result.value = { id: `${state.value!.roundId}`, title: hand.winner === 'tie' ? 'Tie' : `${hand.winner} wins`, kind, payout, net: won }
    if (won > 0) {
        sound.play(kind === 'win' ? 'win' : 'bigwin')
        to.celebrate({ x: 0, y: 0 }, kind === 'huge' ? 'huge' : kind === 'big' ? 'big' : 'win')
        if (kind === 'win') to.dealer.feel('happy', 2)
        else to.dealer.cheer()
    } else {
        sound.play(won === 0 ? 'push' : 'lose')
    }
})
watch(phase, (now, before) => {
    if (now !== 'betting') return
    result.value = null
    if (before && me.value) sound.play('open')
})
watch(phase, now => now === 'dealing' && sound.play('close'))

// ─── what to read ────────────────────────────────────────────────────────────
const say = computed(() => {
    if (!state.value) return ''
    if (winner.value && round.value) {
        const { playerTotal: p, bankerTotal: b, natural } = round.value
        return winner.value === 'tie' ? `${p} all. A tie!` : `${winner.value === 'player' ? 'Player' : 'Banker'} wins${natural ? ' with a natural' : ''}, ${Math.max(p, b)} to ${Math.min(p, b)}.`
    }
    if (phase.value === 'idle') return 'Take a seat!'
    if (phase.value === 'betting') return bets.total.value ? `Good luck, ${mySeat.value?.name.split(' ')[0]}!` : 'Player or Banker?'
    if (dealt.value > 4) return `${dealt.value === 5 ? 'Player' : 'Banker'} draws…`
    return turned.value.size > 2 ? `Player has ${total('player')}.` : 'No more bets.'
})
const prompt = computed(() => {
    if (result.value) return result.value.net > 0 ? `Paid out ${formatCoins(result.value.payout)}` : result.value.net < 0 ? 'On to the next' : 'Your bets come back'
    if (phase.value === 'betting') return bets.total.value ? (mySeat.value?.votedStart ? 'Waiting for the others' : 'Ready to deal?') : 'Which gets closer to 9?'
    if (!me.value || !bacTotal(me.value.staked)) return 'In from the next hand'
    return 'The cards decide'
})
const tone = computed(() => (result.value ? (result.value.net > 0 ? 'win' : result.value.net < 0 ? 'lose' : '') : ''))

const LABELS: Record<BacSpot, string> = { player: 'Player', banker: 'Banker', tie: 'Tie', playerPair: 'Player pair', bankerPair: 'Banker pair' }
const mySpots = computed(() => BAC_SPOTS.map((spot) => {
    const s = view.value === 'tall' ? GAME.narrow : 1
    const { x, y } = { x: GAME.spots[spot].x * s, y: GAME.spots[spot].y * s }
    const pair = spot.endsWith('Pair')
    const [w, h] = (pair ? [1.62, 0.86] : spot === 'tie' ? [1.38, 1.18] : [1.62, 1.18]).map(side => side * s) as [number, number]
    return {
        key: spot, x, y, w, h, label: LABELS[spot], box: true,
        amount: me.value && !scene.outcomeShown.value ? stakeOn(me.value, spot, true) : 0,
        open: betting.value,
        lit: !!winner.value && (winner.value === spot || (spot === 'playerPair' && round.value!.playerPair) || (spot === 'bankerPair' && round.value!.bankerPair)),
        tag: h / 2 - 0.12
    }
}))
</script>

<template>
  <LiveTableShell
    v-bind="scene.shell.value"
    :clock="phase === 'betting' ? table.clock.value : { ...table.clock.value, endsAt: null }"
    :say="say"
    :prompt="prompt"
    :tone="tone"
    :hurry="betting && !bets.total.value"
    :focus="phase === 'dealing' || phase === 'resolve' ? 'dealer' : 'table'"
    v-on="scene.shellOn"
  >
    <template #corner>
      <LiveTableRoads :history="history" />
    </template>

    <template #felt="{ at, span }">
      <LiveTableSeats
        :scene="scene" :at="at" :seats="seats" :sit-y="-0.6" :bubbles="table.bubbles.value" :connected="table.connected.value"
        :betting="phase === 'betting'" :quiet="!!result" :net="net" :turn="() => false"
        :stake="seat => bacTotal(phase === 'betting' ? seat.game.bets : seat.game.staked)"
      />
      <!-- What each box is and pays, printed large enough for a phone. -->
      <template v-if="mySeat">
        <span v-for="spot in mySpots" v-show="!spot.amount" :key="`${spot.key}-name`" class="lt-boxname lt-onfelt" :class="spot.key" :style="at(spot.x, spot.y)">{{ spot.key.endsWith('Pair') ? 'Pair' : spot.label }}<small>{{ String(BAC_PAYS[spot.key]).replace('.', ',') }}:1</small></span>
        <LiveTableSpots :spots="mySpots" :at="at" :span="span" :tags="betting" @place="place" />
      </template>

      <template v-for="side in SIDES" :key="side">
        <span v-if="onTable(side).some(scene.up)" class="lt-total big" :class="winner ? (winner === side ? 'gold' : winner === 'tie' ? 'push' : 'dim') : ''" :style="at(handAt(side).x, handAt(side).y - 1.02 * handAt(side).s)"><small>{{ side }}</small><b :key="total(side)">{{ total(side) }}</b></span>
      </template>
      <LiveTableResult v-if="result" :key="result.id" :result="result" :style="at(0, view === 'wide' ? 0.5 : 1.2)" />
    </template>

    <template #controls>
      <LiveTableBetDock
        v-if="betting"
        v-model="chip"
        :total="bets.total.value"
        :last="bacTotal(me!.lastBets)"
        :available="available"
        :open="betting"
        :can-undo="bets.total.value > 0"
        :can-deal="bets.total.value > 0"
        :voted="!!mySeat?.votedStart"
        :votes="scene.votes.value"
        @repeat="tidy({ t: 'repeat' })"
        @scale="factor => tidy({ t: 'scale', factor })"
        @undo="tidy({ t: 'undo' })"
        @clear="tidy({ t: 'clear' })"
        @deal="sound.play('press'); table.voteStart()"
      />
      <LiveTableStake v-else :amount="scene.outcomeShown.value ? 0 : table.inPlay.value" />
    </template>

    <template #rules>
      <p>Back the hand you think finishes closer to 9: Player or Banker, or a Tie. Cards count their pip value, tens and faces count zero, and only the last digit of the total counts (7 + 8 = 5).</p>
      <p>Both hands get two cards; a natural 8 or 9 stands. Otherwise the Player draws on 0-5 and the Banker draws by the fixed third-card table. Nobody makes a decision.</p>
      <p>Player pays 1:1, Banker 0.95:1 (a 5% commission), Tie 8:1, and Player and Banker bets come back on a tie. Player Pair and Banker Pair pay 11:1 when that hand's first two cards share a rank. Eight decks.</p>
      <p>Return to player: Banker 98.9%, Player 98.8%, Tie 85.6%, pairs 89.6%.</p>
    </template>
  </LiveTableShell>
</template>
