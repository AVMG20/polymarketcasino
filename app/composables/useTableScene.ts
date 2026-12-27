import type { Card } from '#shared/tables/cards'
import type { SeatView } from '#shared/tables/protocol'
import { HERO, inSlot, seatSlot, slotPlace, type TableSlug, type ViewName } from '~/utils/live-table/camera'
import type { TableStage } from '~/utils/live-table/stage'
import type { useLiveTable } from './useLiveTable'

/** What a round did to you, for LiveTableResult. `payout` is what came back, stake included. */
export interface TableResult { id: string, title: string, kind: 'win' | 'big' | 'huge' | 'push' | 'lose', payout: number, net: number }

export function resultKind(payout: number, net: number, staked: number): TableResult['kind'] {
    if (net < 0) return 'lose'
    if (net === 0) return 'push'
    return payout >= staked * 20 ? 'huge' : payout >= staked * 5 ? 'big' : 'win'
}

/**
 * The scene side of a live table: which seat stands where (yours in the middle), what the canvas has shown so far
 * (labels wait for the cards), the chips you place before the server has answered, and the end of a round, held back
 * until the last card lies still.
 */
export function useTableScene<TSeat, TShared, TAction>(slug: TableSlug, table: ReturnType<typeof useLiveTable<TSeat, TShared, TAction>>) {
    const stage = shallowRef<TableStage | null>(null)
    const view = ref<ViewName>('wide')
    /** Bumped by the canvas whenever a card lands or turns: reading it keeps a label in step. */
    const beat = ref(0)
    const seats = computed(() => table.state.value?.seats ?? [])
    const mine = computed(() => table.mySeat.value?.index ?? null)

    const slotOf = (seat: number) => seatSlot(seat, mine.value)
    const isHero = (seat: number) => slotOf(seat) === HERO
    const seatPlace = (seat: number) => slotPlace(view.value, slotOf(seat), slug)
    /** A point in a seat's own frame, on the felt. */
    const place = (seat: number, x: number, y: number) => inSlot(view.value, slotOf(seat), slug, x, y)
    /** Where a seat's chips come from and go to: its player. */
    const owner = (seat: number) => (view.value === 'tall' && !isHero(seat) ? place(seat, 0, -2) : place(seat, 0, -2.7))

    /** Whether the canvas shows this card's face (without a canvas yet: whatever the server sent). */
    function up(card: Card): boolean {
        void beat.value
        return !!card.rank && (!stage.value || stage.value.cardState(card.id) === 'up')
    }
    const allUp = (cards: readonly Card[]) => cards.every(up)

    const openSeat = computed(() => {
        const index = seats.value.findIndex(seat => !seat)
        return mine.value !== null || index === -1 ? null : index
    })
    /** Whether the table waits for this seat's bet (not for one who sat the last round out, or dropped). */
    const awaited = (seat: SeatView<TSeat>) => seat.connected && !seat.leaving && !seat.sittingOut
    const votes = computed(() => {
        const seated = seats.value.filter(seat => seat && (seat.votedStart || awaited(seat)))
        return seated.length > 1 ? `${seated.filter(seat => seat!.votedStart).length} of ${seated.length} ready` : ''
    })
    const alone = computed(() => !seats.value.some((seat, index) => seat && index !== mine.value && awaited(seat)))

    // ─── the end of a round ───────────────────────────────────────────────────

    /** The round whose outcome is on the table for everyone to see. */
    const shownRound = ref(-1)
    /**
     * Runs `show` once per round when `ready` turns true, after the last card has landed. A round that was already
     * over when we walked in is shown at once, without the show.
     */
    function onOutcome(ready: () => boolean, show: () => void) {
        let started = -1
        let walkedIn = true
        watch(() => [ready(), table.state.value?.roundId ?? -1, !!stage.value] as const, async ([over, round, drawn]) => {
            if (!over || !drawn || started === round) {
                if (!over) walkedIn = false
                return
            }
            started = round
            if (walkedIn) {
                walkedIn = false
                shownRound.value = round
                return
            }
            await nextTick()
            await stage.value?.settled()
            if (table.state.value?.roundId !== round || !stage.value) return
            shownRound.value = round
            show()
        }, { immediate: true })
    }
    const outcomeShown = computed(() => shownRound.value === (table.state.value?.roundId ?? -2))

    /**
     * How everyone's session goes, by player. The server settles while the last card is still in the air, so new
     * numbers wait until the outcome is on the table.
     */
    const standings = shallowRef<Record<string, { net: number, streak: number }>>({})
    watch(() => [table.state.value, outcomeShown.value] as const, ([state, shown]) => {
        if (!state) return
        const wait = state.phase === 'payout' && !shown
        standings.value = Object.fromEntries(state.seats.flatMap(seat => (seat
            ? [[seat.playerId, (wait && standings.value[seat.playerId]) || { net: seat.sessionNet, streak: seat.winStreak }]]
            : [])))
    }, { immediate: true })

    /** A clock on the felt, in this machine's time. */
    function clockAt(at: { x: number, y: number }, r: number) {
        const { endsAt, duration, skew } = table.clock.value
        return endsAt && duration ? { ...at, r, endsAt: endsAt - skew, duration } : null
    }

    /** What every table hands LiveTableShell. */
    const shell = computed(() => ({
        slug,
        connected: table.connected.value,
        clock: table.clock.value,
        watching: table.state.value?.watching ?? 0,
        seated: mine.value !== null,
        leaving: !!table.mySeat.value?.leaving,
        openSeat: openSeat.value,
        canSit: table.canSit.value,
        players: seats.value.filter(Boolean).length,
        feed: table.feed.value,
        scoreboard: table.state.value?.scoreboard ?? [],
        me: table.mySeat.value ? { name: table.mySeat.value.name, image: table.mySeat.value.image, net: 0, streak: 0, ...standings.value[table.mySeat.value.playerId] } : null,
        sendChat: table.chat
    }))
    const shellOn = {
        leave: () => void table.leave(),
        sit: table.sit,
        build: table.build,
        stage: (next: TableStage | null) => void (stage.value = next),
        change: () => void beat.value++,
        view: (next: ViewName) => void (view.value = next)
    }
    const sit = (seat: number) => (table.canSit.value ? table.sit(seat) : table.build())

    return {
        shell, shellOn, sit, canSit: table.canSit,
        stage, view, beat, seats, mine, slotOf, isHero, seatPlace, place, owner, up, allUp, openSeat, votes, alone, onOutcome, outcomeShown, standings, clockAt
    }
}
export type TableScene = Pick<ReturnType<typeof useTableScene>, 'view' | 'mine' | 'canSit' | 'sit' | 'place' | 'isHero' | 'outcomeShown' | 'standings'>

/**
 * Your own chips, down the moment you tap: a chip counts from the tap and is folded into the server's number when the
 * snapshot brings it. A refusal, or two seconds of silence, takes it back.
 */
export function useQuickBets<TSpot extends string>(spots: readonly TSpot[], server: () => Record<TSpot, number> | null, refused: Ref<number>) {
    const waiting = shallowRef<{ spot: TSpot, amount: number, at: number }[]>([])
    let timer: ReturnType<typeof setTimeout> | null = null
    const drop = () => void (waiting.value = [])
    const snapshot = computed(() => {
        const bets = server()
        return bets ? spots.map(spot => bets[spot]) : null
    })
    watch(snapshot, (now, before) => {
        if (!now || !before) return drop()
        spots.forEach((spot, i) => {
            let grown = now[i]! - before[i]!
            // A bet that shrank (undo, clear, halve) answers for everything still open.
            if (grown < 0) return drop()
            while (grown > 0) {
                const k = waiting.value.findIndex(chip => chip.spot === spot)
                if (k < 0) break
                grown -= waiting.value[k]!.amount
                waiting.value = waiting.value.filter((_, j) => j !== k)
            }
        })
    })
    watch(refused, drop)
    onBeforeUnmount(() => timer && clearTimeout(timer))

    const amounts = computed(() => {
        const bets = server()
        const out = {} as Record<TSpot, number>
        for (const spot of spots) out[spot] = bets?.[spot] ?? 0
        for (const chip of waiting.value) out[chip.spot] += chip.amount
        return out
    })
    function add(spot: TSpot, amount: number) {
        waiting.value = [...waiting.value, { spot, amount, at: Date.now() }]
        if (timer) clearTimeout(timer)
        timer = setTimeout(drop, 2_000)
    }
    return { amounts, add, drop, total: computed(() => spots.reduce((sum, spot) => sum + amounts.value[spot], 0)) }
}

/** Reads or keeps a switch in this browser. */
export function useTableSwitch(key: string) {
    const on = ref(false)
    onMounted(() => {
        try {
            on.value = localStorage.getItem(key) === '1'
        } catch {
            // Private mode: it starts off.
        }
    })
    function toggle() {
        on.value = !on.value
        try {
            localStorage.setItem(key, on.value ? '1' : '0')
        } catch {
            // It still works for this visit.
        }
    }
    return { on, toggle }
}

