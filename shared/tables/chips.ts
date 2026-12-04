/**
 * The chip ladder every live table uses, and the table limits. Bets are made
 * of chips, so they are whole coins; fractional pays (baccarat's banker 0.95,
 * blackjack's 3:2, a half-bet surrender or insurance) round down to 0.0001
 * coin.
 */
export interface Chip {
    value: number
    /** Face colour, rim colour and text colour. */
    face: string
    rim: string
    text: string
}

/** The ladder's steps within a decade: 1, 2.5 and 5 times a power of ten. */
const STEPS = [1, 2.5, 5]
/** The smallest chip, and the largest bet on any one spot (an ante, a main bet, a side bet). */
const LADDER_MIN = 100
const LADDER_MAX = 1_000_000

/** One look per ladder step, smallest first. Neighbours up to a rack apart never share a colour. */
const FACES: readonly Omit<Chip, 'value'>[] = [
    { face: '#f1f5f9', rim: '#64748b', text: '#0f172a' }, // 100
    { face: '#ea580c', rim: '#ffedd5', text: '#ffffff' }, // 250
    { face: '#dc2626', rim: '#fee2e2', text: '#ffffff' }, // 500
    { face: '#16a34a', rim: '#dcfce7', text: '#ffffff' }, // 1K
    { face: '#0284c7', rim: '#e0f2fe', text: '#ffffff' }, // 2,5K
    { face: '#1e293b', rim: '#e2e8f0', text: '#ffffff' }, // 5K
    { face: '#92400e', rim: '#fef3c7', text: '#ffffff' }, // 10K
    { face: '#7c3aed', rim: '#ede9fe', text: '#ffffff' }, // 25K
    { face: '#881337', rim: '#ffe4e6', text: '#ffffff' }, // 50K
    { face: '#ca8a04', rim: '#fef9c3', text: '#1c1917' }, // 100K
    { face: '#db2777', rim: '#fce7f3', text: '#ffffff' }, // 250K
    { face: '#1e3a8a', rim: '#dbeafe', text: '#ffffff' }, // 500K
    { face: '#0d9488', rim: '#ccfbf1', text: '#ffffff' } // 1M
]

/** Chip values from `min` to `max` in 1-2,5-5 steps (`min` a power of ten). */
export function chipLadder(min: number, max: number): number[] {
    const values: number[] = []
    for (let decade = min; decade <= max; decade *= 10) {
        for (const step of STEPS) if (decade * step <= max) values.push(decade * step)
    }
    return values
}

/** Every chip on the tables: 100, 250, 500, 1K, ... 1M. */
export const CHIPS: readonly Chip[] = chipLadder(LADDER_MIN, LADDER_MAX).map((value, i) => ({ value, ...FACES[i % FACES.length]! }))

export const CHIP_VALUES: ReadonlySet<number> = new Set(CHIPS.map(chip => chip.value))

/** The smallest bet on any spot. */
export const TABLE_MIN_BET = CHIPS[0]!.value
/** The largest bet on any one spot (an ante, a main bet, a side bet). */
export const TABLE_MAX_BET = LADDER_MAX

/** The most chips a table's rack offers at once. */
export const RACK_SIZE = 10

/**
 * The chips a rack offers a player with `balance` (`values` smallest first;
 * the table ladder by default): every chip up to the first one they can't
 * cover, so the top one is a step out of reach (until the ladder ends). Past
 * `size` chips the middle of the ladder drops out: the small ones in `keep`
 * (1× and 5× the smallest chip, for side bets) stay, then the biggest.
 */
export function rackChips(
    balance: number,
    size = RACK_SIZE,
    values: readonly number[] = CHIPS.map(chip => chip.value),
    keep: readonly number[] = [values[0]!, values[0]! * 5]
): number[] {
    const over = values.findIndex(value => value > balance)
    const reach = values.slice(0, over === -1 ? values.length : over + 1)
    if (reach.length <= size) return reach
    const low = reach.filter(value => keep.includes(value)).slice(0, size - 1)
    return [...low, ...reach.slice(reach.length - (size - low.length))]
}

export function isChip(value: unknown): value is number {
    return typeof value === 'number' && CHIP_VALUES.has(value)
}

/** Break an amount into chips, largest first, for drawing a stack. */
export function chipStack(amount: number, max = 8): Chip[] {
    const stack: Chip[] = []
    let left = amount
    for (let i = CHIPS.length - 1; i >= 0 && stack.length < max; i--) {
        const chip = CHIPS[i]!
        while (left >= chip.value && stack.length < max) {
            stack.push(chip)
            left -= chip.value
        }
    }
    // A scaled bet can leave less than the smallest chip: show it as one.
    if (!stack.length && amount > 0) stack.push(CHIPS[0]!)
    return stack
}

/** A bet scaled by ½ or 2, rounded down to the coin. */
export function scaleAmount(amount: number, factor: 0.5 | 2): number {
    return Math.floor(amount * factor)
}
