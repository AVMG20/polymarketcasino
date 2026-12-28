// Presentation constants for Candy Madness: win tiers and the paytable/odds
// figures the rules panel shows. Everything here is derived from
// the real game constants in shared/games/candymadness.ts.
import {
    CANDY_KEYS,
    CANDY_WEIGHTS,
    clusterPayMult,
    CM_CELLS,
    CM_SCATTER_TRIGGER,
    SCATTER_WEIGHT
} from '#shared/games/candymadness'

/** Celebration tiers, in × bet, by their lettering. The first one opens the big win. */
export const CANDY_WIN_TIERS = [
    { key: 'big', at: 20 },
    { key: 'mega', at: 50 },
    { key: 'epic', at: 150 },
    { key: 'legend', at: 500 }
] as const

export const isBigWin = (multiple: number) => multiple >= CANDY_WIN_TIERS[0].at

/** Cluster sizes shown as paytable columns. */
export const CANDY_PAY_SIZES = [4, 5, 6, 8, 10, 12, 15] as const

export function candyPaytable() {
    return [...CANDY_KEYS].reverse().map(sym => ({
        sym,
        pays: CANDY_PAY_SIZES.map(n => clusterPayMult(sym, n))
    }))
}

/** A × bet figure in two digits that count, Dutch. */
export function formatPayMult(x: number): string {
    return x.toLocaleString('nl-NL', { maximumSignificantDigits: 2 })
}

function choose(n: number, k: number) {
    let r = 1
    for (let i = 0; i < k; i++) r = r * (n - i) / (i + 1)
    return r
}

/** P(at least `need` scatters among `cells` independent cells). */
function pAtLeast(cells: number, need: number) {
    const total = CANDY_KEYS.reduce((a, k) => a + CANDY_WEIGHTS[k], 0) + SCATTER_WEIGHT
    const p = SCATTER_WEIGHT / total
    let less = 0
    for (let k = 0; k < need; k++) less += choose(cells, k) * p ** k * (1 - p) ** (cells - k)
    return 1 - less
}

/** Average spins per bonus on a normal spin ("1 in N"). */
export const CANDY_BONUS_ODDS = Math.round(1 / pAtLeast(CM_CELLS, CM_SCATTER_TRIGGER))

/** Same with Bonus Hunter on: one scatter is guaranteed, the other 48 cells roll as usual. */
export const CANDY_HUNT_BONUS_ODDS = Math.round(1 / pAtLeast(CM_CELLS - 1, CM_SCATTER_TRIGGER - 1))
