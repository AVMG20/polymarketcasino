<script setup lang="ts">
import { Lightbulb, LightbulbOff } from 'lucide-vue-next'
import { formatCoins, sumCoins } from '#shared/money'
import { faceOf } from '#shared/tables/cards'
import {
    ANTE_BONUS_PAYS, PAIR_PLUS_PAYS, TCP_CATEGORY_LABELS, tcpShouldPlay,
    type TcpAction, type TcpCategory, type TcpSeat, type TcpShared, type TcpSpot
} from '#shared/tables/three-card-poker'
import type { TableResult } from '~/composables/useTableScene'
import { LAYOUT, spotOn, type ViewName } from '~/utils/live-table/camera'
import { fanHand } from '~/utils/live-table/hands'
import type { CardSpec, PileSpec } from '~/utils/live-table/stage'

const GAME = LAYOUT.games['three-card-poker']
const BETS: readonly TcpSpot[] = ['ante', 'pairPlus']
const LEGS = ['pairPlus', 'ante', 'play'] as const
type Leg = typeof LEGS[number]

const sound = useTableSound()
const table = useLiveTable<TcpSeat, TcpShared, TcpAction>('three-card-poker', undefined, seat => sumCoins([seat.ante, seat.pairPlus, seat.play]))
const { state, mySeat, phase } = table
const scene = useTableScene('three-card-poker', table)
const { stage, view, seats, mine } = scene
/** What the player can stake: coins first, then chips. */
const purse = useBankroll().total
const chip = ref(100)

const me = computed(() => mySeat.value?.game ?? null)
const dealer = computed(() => state.value?.game.dealer ?? null)
const betting = computed(() => phase.value === 'betting' && !!me.value)
const deciding = computed(() => phase.value === 'decision' && !!me.value?.ante && !me.value.decision)
const showdown = computed(() => phase.value === 'reveal' || phase.value === 'payout')

const bets = useQuickBets<TcpSpot>(BETS, () => (me.value && phase.value === 'betting' ? { ante: me.value.pendingAnte, pairPlus: me.value.pendingPairPlus } : null), table.refused)
const lastTotal = computed(() => (me.value ? sumCoins([me.value.lastAnte, me.value.lastPairPlus]) : 0))
/** Playing costs a second ante, so the layout keeps room for it. */
const available = computed(() => Math.max(0, purse.value - bets.total.value - bets.amounts.value.ante))

function place(spot: TcpSpot) {
    if (betting.value && table.act({ t: 'bet', spot, amount: chip.value })) bets.add(spot, chip.value)
}
function tidy(action: TcpAction) {
    sound.play('press')
    table.act(action)
}

// One decision per snapshot: a double tap would be refused by the server.
const lock = useActionLock(() => `${phase.value}|${JSON.stringify(me.value)}|${table.refused.value}`)
function decide(play: boolean) {
    if (lock.run(() => table.act({ t: 'decide', play }))) sound.play('press')
}

// Basic strategy is one threshold (Q-6-4), shown only when asked for.
const { on: hints, toggle: toggleHints } = useTableSwitch('casino:tcp-hints')
const hint = computed(() => {
    const cards = me.value?.cards ?? []
    if (!hints.value || !deciding.value || cards.length !== 3 || cards.some(card => !card.rank)) return null
    return tcpShouldPlay(cards.map(faceOf))
})

// ─── the table: what lies where ──────────────────────────────────────────────
const dealerAt = computed(() => spotOn(view.value, GAME.dealer as unknown as Record<ViewName, number[]>))
const cards = computed<CardSpec[]>(() => {
    const out: CardSpec[] = []
    if (!dealer.value) return out
    const dealt = seats.value.filter(seat => seat?.game.cards.length)
    seats.value.forEach((seat, index) => {
        if (!seat) return
        const g = seat.game
        const lost = scene.outcomeShown.value && !!g.result && g.result.net < 0
        out.push(...fanHand(g.cards, scene.place(index, 0, 0), i => i * 20 + dealt.indexOf(seat), { step: scene.isHero(index) ? 0.72 : 0.46, dim: g.decision === 'fold' || lost, lift: index === mine.value && deciding.value ? 0.12 : 0 }))
    })
    out.push(...fanHand(dealer.value.cards, dealerAt.value, i => i * 20 + 19, { step: 1.06, room: 4 }))
    return out
})

/** What a seat has on a leg: the chips it is placing, then its stake. */
function staked(seat: TcpSeat, leg: Leg, own: boolean): number {
    if (leg === 'play') return seat.play
    const now = phase.value === 'betting'
    if (own && now) return bets.amounts.value[leg]
    return leg === 'pairPlus' ? (now ? seat.pendingPairPlus : seat.pairPlus) : (now ? seat.pendingAnte : seat.ante)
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
    to.syncCards(dealt, phase.value === 'dealing' ? Math.min(0.2, 1.25 / Math.max(1, dealt.length)) : 0.2)
    to.syncPiles(laid)
}, { immediate: true, flush: 'post' })

watch([stage, view, () => table.clock.value, deciding, betting, mine], () => {
    const to = stage.value
    if (!to) return
    const { play, ante } = GAME.spots
    to.setSpots(deciding.value ? [{ x: play.x, y: play.y, r: 0.56, color: 0xffe28a }] : [])
    to.setCountdown(deciding.value ? scene.clockAt(play, 0.58) : betting.value ? scene.clockAt(ante, 0.58) : null)
}, { immediate: true, flush: 'post' })

// ─── the showdown ────────────────────────────────────────────────────────────
/** What each leg brings back, stake included (the ante with its bonus). */
function returns(g: TcpSeat): Record<Leg, number> {
    const r = g.result!
    const leg = (won: string, stake: number) => (won === 'win' ? stake * 2 : won === 'push' ? stake : 0)
    return { pairPlus: r.pairPlus, ante: sumCoins([leg(r.ante, g.ante), r.anteBonus]), play: leg(r.play, g.play) }
}
const result = ref<TableResult | null>(null)
scene.onOutcome(() => showdown.value && !!dealer.value?.hand, () => {
    const to = stage.value!
    seats.value.forEach((seat, index) => {
        if (!seat?.game.result) return
        const back = returns(seat.game)
        LEGS.forEach((leg, i) => to.settlePile(`${seat.playerId}:${leg}`, back[leg], scene.owner(index), 0.15 + index * 0.07 + i * 0.1))
    })
    const r = me.value?.result
    if (!r) return
    const bet = table.inPlay.value
    const payout = sumCoins([r.net, bet])
    const kind = resultKind(payout, r.net, bet)
    const title = r.ante === 'fold' ? (r.net > 0 ? 'Pair Plus pays' : 'Folded') : r.net > 0 ? (r.dealerQualified ? 'You win' : 'Dealer is out') : r.net === 0 ? 'Push' : 'Dealer wins'
    result.value = { id: `${state.value!.roundId}`, title, kind, payout, net: r.net }
    if (r.net > 0) {
        sound.play(kind === 'win' ? 'win' : 'bigwin')
        to.celebrate({ x: 0, y: 0 }, kind === 'huge' ? 'huge' : kind === 'big' ? 'big' : 'win')
        if (kind === 'win') to.dealer.feel('happy', 2)
        else to.dealer.cheer()
    } else {
        sound.play(r.net === 0 ? 'push' : 'lose')
    }
})
watch(phase, now => !['reveal', 'payout'].includes(now) && (result.value = null))
watch(deciding, now => now && sound.play('turn'))
watch(phase, (now, before) => {
    if (now === 'betting' && before && me.value) sound.play('open')
    if (now === 'dealing') sound.play('close')
})

// ─── what to read ────────────────────────────────────────────────────────────
const dealerSeen = computed(() => !!dealer.value?.hand && scene.allUp(dealer.value.cards))
interface HandName { key: number, x: number, y: number, text: string, tone: string, hero: boolean, beside: boolean }
const names = computed<HandName[]>(() => seats.value.flatMap((seat, index) => {
    const g = seat?.game
    if (!g?.cards.length) return []
    const hero = scene.isHero(index)
    // Beside your cards; over their foot on a phone, where there is no room beside them.
    const beside = hero && view.value === 'wide'
    const at = scene.place(index, 0, 0)
    const shown = scene.outcomeShown.value && !!g.result
    const tone = shown ? (g.result!.net > 0 ? 'win' : g.result!.net === 0 ? 'push' : 'dim') : g.decision === 'fold' ? 'dim' : hero && deciding.value ? 'live' : ''
    const text = g.decision === 'fold' && !shown ? 'Folded' : g.hand && scene.allUp(g.cards) ? g.hand.label : g.decision === 'play' ? 'Playing' : ''
    return text ? [{ key: index, x: beside ? at.x - 1.34 : at.x, y: at.y + (hero ? (beside ? 0.1 : -0.5) : 0.98) * at.s, text, tone, hero, beside }] : []
}))

const first = (name = '') => name.split(' ')[0]
const say = computed(() => {
    if (!state.value) return ''
    if (scene.outcomeShown.value && showdown.value) return dealer.value?.qualified ? `${dealer.value.hand!.label}.` : 'No queen? I\'m out. Antes are paid.'
    switch (phase.value) {
        case 'idle': return 'Take a seat!'
        case 'betting': return bets.amounts.value.ante ? `Good luck, ${first(mySeat.value?.name)}!` : 'Antes, please!'
        case 'dealing': return 'Three for everyone.'
        case 'decision': return deciding.value ? 'Play or fold?' : 'Waiting for the table.'
        case 'reveal': return 'My three…'
        default: return ''
    }
})
const prompt = computed(() => {
    if (result.value) return result.value.net > 0 ? `Paid out ${formatCoins(result.value.payout)}` : result.value.net < 0 ? 'On to the next' : 'Your bets come back'
    if (phase.value === 'betting') return bets.amounts.value.ante ? (mySeat.value?.votedStart ? 'Waiting for the others' : 'Ready to deal?') : 'Tap ANTE to bet'
    if (phase.value === 'dealing') return 'Cards are coming'
    if (deciding.value) return me.value!.hand ? `You have ${handInWords(me.value!.hand.label)}` : 'Play or fold?'
    if (!me.value?.ante) return 'In from the next hand'
    if (phase.value === 'decision') return me.value.decision === 'play' ? 'You play' : 'You folded'
    return 'Showdown'
})
const tone = computed(() => (result.value ? (result.value.net > 0 ? 'win' : result.value.net < 0 ? 'lose' : '') : deciding.value ? 'turn' : ''))

const LABELS: Record<Leg, string> = { pairPlus: 'Pair Plus', ante: 'the ante', play: 'the play bet' }
const mySpots = computed(() => LEGS.map((leg) => {
    const { x, y, r } = GAME.spots[leg]
    const amount = me.value && !scene.outcomeShown.value ? staked(me.value, leg, true) : 0
    return {
        key: leg, x, y, w: r * 2, h: r * 2, label: LABELS[leg], amount,
        open: betting.value && leg !== 'play',
        call: leg === 'ante' && betting.value && !bets.total.value,
        odds: leg === 'play' ? undefined : leg === 'pairPlus' ? `to ${PAIR_PLUS_PAYS.straightFlush}:1` : '1:1 + bonus'
    }
}))
const EXAMPLES: Partial<Record<TcpCategory, string>> = { straightFlush: 'As Ks Qs', trips: 'Kc Kh Kd', straight: 'Kc Qh Jd', flush: 'Qh Jh 3h', pair: 'As Ah 4c' }
const rows = (pays: Partial<Record<TcpCategory, number>>) => (Object.entries(pays) as [TcpCategory, number][]).map(([category, times]) => ({ label: TCP_CATEGORY_LABELS[category], example: EXAMPLES[category], pays: `${times}:1` }))
const pairPlusRows = rows(PAIR_PLUS_PAYS)
const anteBonusRows = rows(ANTE_BONUS_PAYS)
const paytables = {
    pairPlus: { title: 'Pair Plus', note: 'Pays on your own three cards, whatever the dealer has', rows: pairPlusRows },
    ante: { title: 'Ante bonus', note: 'On top of 1:1 when you play, win or lose', rows: anteBonusRows }
}
const info = ref<TcpSpot | null>(null)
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
        :betting="phase === 'betting'" :quiet="!!result" :net="seat => seat.game.result?.net ?? null"
        :stake="seat => seat.game.ante ? sumCoins([seat.game.ante, seat.game.pairPlus, seat.game.play]) : seat.game.pendingAnte"
        :turn="seat => phase === 'decision' && !!seat.game.ante && !seat.game.decision"
      />
      <template v-if="mySeat">
        <LiveTableSpots :spots="mySpots" :at="at" :span="span" :tags="betting" @place="leg => leg !== 'play' && place(leg)" @info="leg => (info = leg === 'play' || info === leg ? null : leg)" />
        <LiveTableNote v-if="info" class="lt-note" :style="at(0, 1.0)" v-bind="paytables[info]" @close="info = null" />
      </template>

      <span v-if="dealerSeen" class="lt-total name" :class="scene.outcomeShown.value && dealer?.qualified === false ? 'dim' : ''" :style="at(dealerAt.x, dealerAt.y - (view === 'wide' ? 0.86 : 1.16))">{{ dealer!.hand!.label }}<template v-if="dealer!.qualified === false"> · doesn't qualify</template></span>
      <span v-for="name in names" :key="name.key" class="lt-total name" :class="[name.tone, { 'hero': name.hero, 'side': name.beside, 'lt-quiet': result && !name.hero }]" :style="at(name.x, name.y)"><b :key="name.text">{{ name.text }}</b></span>
      <LiveTableResult v-if="result" :key="result.id" :result="result" :style="at(0, 1.42)" />
    </template>

    <template #tools>
      <button type="button" class="lt-pill" :class="{ on: hints }" :aria-pressed="hints" title="Show the best move" @click="toggleHints">
        <Lightbulb v-if="hints" class="size-4" :stroke-width="2.75" /><LightbulbOff v-else class="size-4" :stroke-width="2.75" /><span class="max-sm:hidden">Hints</span>
      </button>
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
        <button type="button" class="lb-tile lb-tile-red" :class="{ 'lb-hint': hint === false }" :disabled="lock.locked.value" @click="decide(false)"><span v-if="hint === false" class="lb-best">BEST</span>FOLD<small>lose the ante</small></button>
        <button type="button" class="lb-tile lb-tile-green" :class="{ 'lb-hint': hint === true }" :disabled="lock.locked.value || me!.ante > purse" @click="decide(true)"><span v-if="hint === true" class="lb-best">BEST</span>PLAY<small>+{{ formatCoins(me!.ante) }}</small></button>
      </div>
      <LiveTableStake v-else :amount="scene.outcomeShown.value ? 0 : table.inPlay.value" />
    </template>

    <template #rules>
      <p>Put down an ante (and Pair Plus if you like). Everyone gets three cards against the dealer's three. Then play (a second bet the size of your ante) or fold your ante.</p>
      <p>The dealer needs queen high to qualify. If not, your ante pays 1:1 and the play bet comes back. If so, the better hand wins both bets 1:1; a tie pushes. Hands rank, high to low: straight flush, three of a kind, straight, flush, pair, high card.</p>
      <div class="grid grid-cols-2 gap-3">
        <div>
          <p class="font-semibold">Pair Plus</p>
          <p v-for="row in pairPlusRows" :key="row.label" class="flex justify-between text-muted-foreground"><span>{{ row.label }}</span><span class="font-mono">{{ row.pays }}</span></p>
        </div>
        <div>
          <p class="font-semibold">Ante bonus</p>
          <p v-for="row in anteBonusRows" :key="row.label" class="flex justify-between text-muted-foreground"><span>{{ row.label }}</span><span class="font-mono">{{ row.pays }}</span></p>
        </div>
      </div>
      <p>Pair Plus pays on your own hand whatever the dealer has, even if you fold. The ante bonus pays when you play, win or lose. Play every hand of queen-six-four or better: return to player about 96.6% of the ante, Pair Plus 97.7%.</p>
    </template>
  </LiveTableShell>
</template>
