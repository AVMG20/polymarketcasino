<script setup lang="ts">
import { formatCoins, payFor, sumCoins } from '#shared/money'
import { faceOf } from '#shared/tables/cards'
import { bestHand, CH_AA_TABLE, CH_ANTE_TABLE, CH_CALL_MULTIPLIER, type ChAction, type ChSeat, type ChShared, type ChSpot } from '#shared/tables/casino-holdem'
import type { TableResult } from '~/composables/useTableScene'
import { LAYOUT, spotOn, type ViewName } from '~/utils/live-table/camera'
import { fanHand } from '~/utils/live-table/hands'
import type { CardSpec, PileSpec } from '~/utils/live-table/stage'

const GAME = LAYOUT.games['casino-holdem']
const BETS: readonly ChSpot[] = ['ante', 'aa']
const LEGS = ['aa', 'ante', 'call'] as const
type Leg = typeof LEGS[number]

const sound = useTableSound()
const table = useLiveTable<ChSeat, ChShared, ChAction>('casino-holdem', undefined, seat => sumCoins([seat.ante, seat.aa, seat.call]))
const { state, mySeat, phase } = table
const scene = useTableScene('casino-holdem', table)
const { stage, view, seats, mine } = scene
/** What the player can stake: coins first, then chips. */
const purse = useBankroll().total
const chip = ref(100)

const me = computed(() => mySeat.value?.game ?? null)
const shared = computed(() => state.value?.game ?? null)
const betting = computed(() => phase.value === 'betting' && !!me.value)
const deciding = computed(() => phase.value === 'decision' && !!me.value?.cards.length && !me.value.decision)
const showdown = computed(() => phase.value === 'reveal' || phase.value === 'payout')

const bets = useQuickBets<ChSpot>(BETS, () => (me.value && phase.value === 'betting' ? { ante: me.value.pendingAnte, aa: me.value.pendingAa } : null), table.refused)
const lastTotal = computed(() => (me.value ? sumCoins([me.value.lastAnte, me.value.lastAa]) : 0))
/** The call costs twice the ante, so the layout keeps room for it. */
const available = computed(() => Math.max(0, purse.value - bets.total.value - bets.amounts.value.ante * CH_CALL_MULTIPLIER))

function place(spot: ChSpot) {
    if (!betting.value) return
    if (spot === 'aa' && bets.amounts.value.aa + chip.value > bets.amounts.value.ante) return void sound.play('refuse')
    if (table.act({ t: 'bet', spot, amount: chip.value })) bets.add(spot, chip.value)
}
function tidy(action: ChAction) {
    sound.play('press')
    table.act(action)
}

// One decision per snapshot: a double tap would be refused by the server.
const lock = useActionLock(() => `${phase.value}|${JSON.stringify(me.value)}|${table.refused.value}`)
const callCost = computed(() => (me.value ? me.value.ante * CH_CALL_MULTIPLIER : 0))
function decide(call: boolean) {
    if (lock.run(() => table.act({ t: 'decide', call }))) sound.play('press')
}

// ─── the table: what lies where ──────────────────────────────────────────────
const dealerAt = computed(() => spotOn(view.value, GAME.dealer as unknown as Record<ViewName, number[]>))
const boardAt = computed(() => spotOn(view.value, GAME.board as unknown as Record<ViewName, number[]>))
/** The river waits face down until it is peeled. */
const riverUp = ref(true)

const cards = computed<CardSpec[]>(() => {
    const out: CardSpec[] = []
    if (!shared.value) return out
    const dealt = seats.value.filter(seat => seat?.game.cards.length)
    seats.value.forEach((seat, index) => {
        if (!seat) return
        const g = seat.game
        const lost = scene.outcomeShown.value && (g.outcome === 'lose' || g.outcome === 'folded')
        out.push(...fanHand(g.cards, scene.place(index, 0, 0), i => i * 20 + dealt.indexOf(seat), { step: scene.isHero(index) ? 0.78 : 0.5, dim: g.decision === 'fold' || lost, lift: index === mine.value && deciding.value ? 0.12 : 0 }))
    })
    out.push(...fanHand(shared.value.dealer.cards, dealerAt.value, i => i * 20 + 19, { step: 1.08, room: 3 }))
    out.push(...fanHand(shared.value.board, { ...boardAt.value, x: boardAt.value.x - (5 - shared.value.board.length) * 0.55 * boardAt.value.s }, i => 100 + i, { step: 1.1, room: 7 })
        .map((spec, i) => ({ ...spec, hold: i === 4 && !riverUp.value })))
    return out
})

/** What a seat has on a leg: the chips it is placing, then its stake. */
function staked(seat: ChSeat, leg: Leg, own: boolean): number {
    if (leg === 'call') return seat.call
    const now = phase.value === 'betting'
    if (own && now) return bets.amounts.value[leg]
    return leg === 'aa' ? (now ? seat.pendingAa : seat.aa) : (now ? seat.pendingAnte : seat.ante)
}
const piles = computed<Record<string, PileSpec>>(() => {
    const out: Record<string, PileSpec> = {}
    seats.value.forEach((seat, index) => {
        if (!seat) return
        for (const leg of LEGS) {
            const at = scene.place(index, GAME.spots[leg].x, GAME.spots[leg].y)
            out[`${seat.playerId}:${leg}`] = { x: at.x, y: at.y, s: at.s * 0.92, amount: staked(seat.game, leg, index === mine.value), from: scene.owner(index) }
        }
    })
    return out
})

watch([stage, cards, piles, () => state.value?.roundId], ([to, dealt, laid, round], [, , , before]) => {
    if (!to) return
    if (round !== before) to.release()
    to.syncCards(dealt, phase.value === 'deal' ? Math.min(0.26, 1.75 / Math.max(1, dealt.length)) : phase.value === 'board' ? 0.85 : 0.2)
    to.syncPiles(laid)
}, { immediate: true, flush: 'post' })

watch(phase, async (now, before) => {
    if (now !== 'board') {
        riverUp.value = true
        return
    }
    if (before !== 'decision') return
    riverUp.value = false
    await nextTick()
    const river = shared.value?.board[4]
    await stage.value?.settled()
    if (river && phase.value === 'board') stage.value?.squeeze(river.id, 0.95)
    riverUp.value = true
}, { flush: 'sync' })

watch([stage, view, () => table.clock.value, deciding, betting, mine], () => {
    const to = stage.value
    if (!to) return
    const call = GAME.spots.call
    const ante = GAME.spots.ante
    to.setSpots(deciding.value ? [{ x: call.x, y: call.y, r: 0.56, color: 0xffe28a }] : [])
    to.setCountdown(deciding.value ? scene.clockAt(call, 0.58) : betting.value ? scene.clockAt(ante, 0.58) : null)
}, { immediate: true, flush: 'post' })

// ─── the showdown ────────────────────────────────────────────────────────────
/** What each leg brings back, stake included. The ante takes whatever the other two don't explain. */
function returns(g: ChSeat): Record<Leg, number> {
    const total = sumCoins([g.net ?? 0, g.ante, g.aa, g.call])
    const aa = g.aaMultiplier ? payFor(g.aa, 1 + g.aaMultiplier) : 0
    const call = g.outcome === 'win' ? (shared.value?.dealer.qualified ? g.call * 2 : g.call) : g.outcome === 'push' ? g.call : 0
    return { aa, call, ante: Math.max(0, sumCoins([total, -aa, -call])) }
}
const result = ref<TableResult | null>(null)
scene.onOutcome(() => showdown.value && !!shared.value?.dealer.label, () => {
    const to = stage.value!
    seats.value.forEach((seat, index) => {
        if (!seat?.game.outcome) return
        const back = returns(seat.game)
        LEGS.forEach((leg, i) => to.settlePile(`${seat.playerId}:${leg}`, back[leg], scene.owner(index), 0.15 + index * 0.07 + i * 0.1))
    })
    const g = me.value
    if (!g?.outcome || g.net === null) return
    const bet = table.inPlay.value
    const payout = sumCoins([g.net, bet])
    const kind = resultKind(payout, g.net, bet)
    const title = g.outcome === 'folded' ? (g.net > 0 ? 'Bonus pays' : 'Folded') : g.net > 0 ? (shared.value!.dealer.qualified ? 'You win' : 'Dealer is out') : g.net === 0 ? 'Push' : 'Dealer wins'
    result.value = { id: `${state.value!.roundId}`, title, kind, payout, net: g.net }
    if (g.net > 0) {
        sound.play(kind === 'win' ? 'win' : 'bigwin')
        to.celebrate({ x: 0, y: 0 }, kind === 'huge' ? 'huge' : kind === 'big' ? 'big' : 'win')
        if (kind === 'win') to.dealer.feel('happy', 2)
        else to.dealer.cheer()
    } else {
        sound.play(g.net === 0 ? 'push' : 'lose')
    }
})
watch(phase, now => !['reveal', 'payout'].includes(now) && (result.value = null))
watch(deciding, now => now && sound.play('turn'))
watch(phase, (now, before) => {
    if (now === 'betting' && before && me.value) sound.play('open')
    if (now === 'deal') sound.play('close')
})

// ─── what to read ────────────────────────────────────────────────────────────
const dealerSeen = computed(() => !!shared.value?.dealer.label && scene.allUp(shared.value.dealer.cards))
/** Your hand as far as the board shows it: the best of your two cards with the flop, then with all five. */
const myHand = computed(() => {
    const own = me.value?.cards.filter(scene.up) ?? []
    const board = shared.value?.board.filter(scene.up) ?? []
    if (own.length < 2 || board.length < 3) return null
    return bestHand([...own, ...(board.length === 5 ? board : board.slice(0, 3))].map(faceOf)).label
})
interface HandName { key: number, x: number, y: number, text: string, tone: string, hero: boolean, beside: boolean }
const names = computed<HandName[]>(() => seats.value.flatMap((seat, index) => {
    const g = seat?.game
    if (!g?.cards.length) return []
    const hero = scene.isHero(index)
    // Beside your cards; over their foot on a phone, where there is no room beside them.
    const beside = hero && view.value === 'wide'
    const at = scene.place(index, 0, 0)
    const shown = scene.outcomeShown.value && !!g.outcome
    const tone = shown ? (g.outcome === 'win' ? 'win' : g.outcome === 'push' ? 'push' : 'dim') : g.decision === 'fold' ? 'dim' : hero && deciding.value ? 'live' : ''
    const text = g.decision === 'fold' && !shown ? 'Folded' : hero && myHand.value && index === mine.value ? myHand.value : shown && g.handLabel && scene.allUp(g.cards) ? g.handLabel : g.decision === 'call' ? 'Called' : ''
    return text ? [{ key: index, x: beside ? at.x - 1.0 : at.x, y: at.y + (hero ? (beside ? 0.1 : -0.5) : 0.98) * at.s, text, tone, hero, beside }] : []
}))

const first = (name = '') => name.split(' ')[0]
const say = computed(() => {
    if (!state.value) return ''
    if (scene.outcomeShown.value && showdown.value) return shared.value?.dealer.qualified ? `${shared.value.dealer.label}.` : 'I don\'t qualify. Antes are paid.'
    switch (phase.value) {
        case 'idle': return 'Take a seat!'
        case 'betting': return bets.amounts.value.ante ? `Good luck, ${first(mySeat.value?.name)}!` : 'Antes, please!'
        case 'deal': return 'Two each, and a flop.'
        case 'decision': return deciding.value ? 'Call or fold?' : 'Waiting for the table.'
        case 'board': return 'Turn… and river.'
        case 'reveal': return 'Let\'s see.'
        default: return ''
    }
})
const prompt = computed(() => {
    if (result.value) return result.value.net > 0 ? `Paid out ${formatCoins(result.value.payout)}` : result.value.net < 0 ? 'On to the next' : 'Your bets come back'
    if (phase.value === 'betting') return bets.amounts.value.ante ? (mySeat.value?.votedStart ? 'Waiting for the others' : 'Ready to deal?') : 'Tap ANTE to bet'
    if (phase.value === 'deal') return 'Cards are coming'
    if (deciding.value) return myHand.value ? `You have ${handInWords(myHand.value)}` : 'Call or fold?'
    if (!me.value?.cards.length) return 'In from the next hand'
    if (phase.value === 'decision') return me.value.decision === 'call' ? 'You called' : 'You folded'
    return phase.value === 'board' ? 'Two more cards' : 'Showdown'
})
const tone = computed(() => (result.value ? (result.value.net > 0 ? 'win' : result.value.net < 0 ? 'lose' : '') : deciding.value ? 'turn' : ''))

const LABELS: Record<Leg, string> = { aa: 'the AA bonus', ante: 'the ante', call: 'the call' }
const mySpots = computed(() => LEGS.map((leg) => {
    const { x, y, r } = GAME.spots[leg]
    const amount = me.value && !scene.outcomeShown.value ? staked(me.value, leg, true) : 0
    return {
        key: leg, x, y, w: r * 2, h: r * 2, label: LABELS[leg], amount,
        open: betting.value && leg !== 'call' && (leg === 'ante' || bets.amounts.value.ante > 0),
        call: leg === 'ante' && betting.value && !bets.total.value,
        odds: leg === 'call' ? undefined : `to ${leg === 'aa' ? CH_AA_TABLE[0].pays : CH_ANTE_TABLE[0].pays}:1`
    }
}))
const paytables = {
    aa: { title: 'AA bonus', note: 'Your two cards and the flop: a pair of aces or better, even if you fold', rows: CH_AA_TABLE.map(row => ({ label: row.label, pays: `${row.pays}:1` })) },
    ante: { title: 'Ante', note: 'Pays by your hand when you win. The call pays 1:1', rows: CH_ANTE_TABLE.map(row => ({ label: row.label, pays: `${row.pays}:1` })) }
}
const info = ref<ChSpot | null>(null)
</script>

<template>
  <LiveTableShell
    v-bind="scene.shell.value"
    :say="say"
    :prompt="prompt"
    :tone="tone"
    :hurry="deciding || (betting && !bets.total.value)"
    :focus="deciding ? 'hero' : phase === 'reveal' ? 'dealer' : 'table'"
    v-on="scene.shellOn"
  >
    <template #felt="{ at, span }">
      <LiveTableSeats
        :scene="scene" :at="at" :seats="seats" :sit-y="GAME.spots.ante.y" :bubbles="table.bubbles.value" :connected="table.connected.value"
        :betting="phase === 'betting'" :quiet="!!result" :net="seat => seat.game.net"
        :stake="seat => seat.game.ante ? sumCoins([seat.game.ante, seat.game.aa, seat.game.call]) : seat.game.pendingAnte"
        :turn="seat => phase === 'decision' && !!seat.game.cards.length && !seat.game.decision"
      />
      <template v-if="mySeat">
        <LiveTableSpots :spots="mySpots" :at="at" :span="span" :tags="betting" @place="leg => leg !== 'call' && place(leg)" @info="leg => (info = leg === 'call' || info === leg ? null : leg)" />
        <LiveTableNote v-if="info" class="lt-note" :style="at(0, 1.0)" v-bind="paytables[info]" @close="info = null" />
      </template>

      <span v-if="dealerSeen" class="lt-total name right" :class="scene.outcomeShown.value && shared?.dealer.qualified === false ? 'dim' : ''" :style="at(dealerAt.x + 1.15 * dealerAt.s, dealerAt.y - 0.3)">{{ shared!.dealer.label }}<template v-if="shared!.dealer.qualified === false"> · out</template></span>
      <span v-for="name in names" :key="name.key" class="lt-total name" :class="[name.tone, { 'hero': name.hero, 'side': name.beside, 'lt-quiet': result && !name.hero }]" :style="at(name.x, name.y)"><b :key="name.text">{{ name.text }}</b></span>
      <LiveTableResult v-if="result" :key="result.id" :result="result" :class="{ backed: view === 'wide' }" :style="at(0, view === 'wide' ? -1.2 : 1.08)" />
    </template>

    <template #controls>
      <LiveTableBetDock
        v-if="betting"
        v-model="chip"
        :total="bets.total.value"
        :last="lastTotal"
        :available="available"
        :open="betting"
        :can-undo="bets.total.value > 0"
        :can-deal="bets.amounts.value.ante > 0"
        :voted="!!mySeat?.votedStart"
        :votes="scene.votes.value"
        @repeat="tidy({ t: 'repeat' })"
        @scale="factor => tidy({ t: 'scale', factor })"
        @undo="tidy({ t: 'undo' })"
        @clear="tidy({ t: 'clear' })"
        @deal="sound.play('press'); table.voteStart()"
      />
      <div v-else-if="deciding" class="lt-actions">
        <button type="button" class="lb-tile lb-tile-red" :disabled="lock.locked.value" @click="decide(false)">FOLD<small>lose the ante</small></button>
        <button type="button" class="lb-tile lb-tile-green" :disabled="lock.locked.value || callCost > purse" @click="decide(true)">CALL<small>+{{ formatCoins(callCost) }}</small></button>
      </div>
      <LiveTableStake v-else :amount="scene.outcomeShown.value ? 0 : table.inPlay.value" />
    </template>

    <template #rules>
      <p>Put down an ante (and the AA bonus if you like, up to your ante). You get two cards and the flop comes out. Then call (twice your ante) or fold your ante. The turn and river follow and you make your best five cards against the dealer's.</p>
      <p>The dealer needs a pair of fours or better to qualify. If not, the ante pays by the paytable and the call comes back. If so and you win, the ante pays by the paytable and the call 1:1; a tie pushes both.</p>
      <div class="grid grid-cols-2 gap-3">
        <div>
          <p class="font-semibold">Ante</p>
          <p v-for="row in CH_ANTE_TABLE" :key="row.label" class="flex justify-between gap-2 text-muted-foreground"><span>{{ row.label }}</span><span class="font-mono">{{ row.pays }}:1</span></p>
        </div>
        <div>
          <p class="font-semibold">AA bonus</p>
          <p v-for="row in CH_AA_TABLE" :key="row.label" class="flex justify-between gap-2 text-muted-foreground"><span>{{ row.label }}</span><span class="font-mono">{{ row.pays }}:1</span></p>
        </div>
      </div>
      <p>The AA bonus reads your two cards and the flop, and pays even if you fold. Return to player about 97.8% of the ante with good play (fold about one hand in five), AA bonus 93.7%.</p>
    </template>
  </LiveTableShell>
</template>
