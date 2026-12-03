<script lang="ts">
import { chipLadder } from '#shared/tables/chips'
import { MAX_BET, MIN_BET } from '#shared/games/registry'

/** Chip denominations a table offers, smallest first: 10 to the bet maximum in 1-2,5-5 steps. */
export const CHIP_LADDER: readonly number[] = chipLadder(MIN_BET, MAX_BET)

/** One look per ladder step, smallest first. Neighbours up to a rack apart never share a colour. */
const FACES: readonly { face: string, edge: string, ink: string }[] = [
    { face: '#eef2f7', edge: '#8a96a8', ink: '#334155' }, // 10
    { face: '#f97316', edge: '#9a3412', ink: '#fff' }, // 25
    { face: '#ef4444', edge: '#9b1c1c', ink: '#fff' }, // 50
    { face: '#3b82f6', edge: '#1e40af', ink: '#fff' }, // 100
    { face: '#ec4899', edge: '#9d174d', ink: '#fff' }, // 250
    { face: '#a855f7', edge: '#6b21a8', ink: '#fff' }, // 500
    { face: '#f59e0b', edge: '#a85d06', ink: '#fff' }, // 1K
    { face: '#14b8a6', edge: '#0f766e', ink: '#fff' }, // 2,5K
    { face: '#475569', edge: '#1e293b', ink: '#fff' }, // 5K
    { face: '#22c55e', edge: '#15803d', ink: '#fff' }, // 10K
    { face: '#be123c', edge: '#881337', ink: '#fff' }, // 25K
    { face: '#0ea5e9', edge: '#0369a1', ink: '#fff' }, // 50K
    { face: '#2b2333', edge: '#0d0a12', ink: '#ffd84a' }, // 100K
    { face: '#c2410c', edge: '#7c2d12', ink: '#fff' }, // 250K
    { face: '#6d28d9', edge: '#4c1d95', ink: '#fff' }, // 500K
    { face: '#eab308', edge: '#a16207', ink: '#1c1917' } // 1M
]
const CHIP_COLORS = new Map(CHIP_LADDER.map((value, i) => [value, FACES[i % FACES.length]!]))

/** The colours of the largest ladder chip at or under `value`. */
export function chipColors(value: number) {
    const step = [...CHIP_LADDER].reverse().find(v => v <= value) ?? CHIP_LADDER[0]!
    return CHIP_COLORS.get(step)!
}

/** The chips that make up `amount`, largest first (greedy on the ladder; at least one). */
export function chipsFor(amount: number, max = 6): number[] {
    const out: number[] = []
    let left = amount
    for (const value of [...CHIP_LADDER].reverse()) {
        while (left >= value && out.length < max) {
            out.push(value)
            left -= value
        }
    }
    return out.length ? out : [CHIP_LADDER[0]!]
}
</script>

<script setup lang="ts">
import { formatCoins } from '#shared/money'

/**
 * A casino chip: coloured face by value, striped edge, inset ring and the
 * value on top. Sized by its box (give it a width; it stays round). `label`
 * overrides the printed value (a pile shows its total).
 */
const props = defineProps<{ value: number, label?: string | null }>()
const colors = computed(() => chipColors(props.value))
const text = computed(() => (props.label === null ? '' : props.label ?? formatCoins(props.value, true)))
</script>

<template>
  <span
    class="game-chip relative inline-grid aspect-square shrink-0 place-items-center rounded-full"
    :style="{ '--face': colors.face, '--edge': colors.edge, '--ink': colors.ink, '--len': text.length }"
  >
    <span v-if="text" class="game-chip-label">{{ text }}</span>
  </span>
</template>

<style scoped>
.game-chip {
    container-type: inline-size;
    background:
        radial-gradient(circle, var(--face) 0 47%, transparent 48%),
        radial-gradient(circle, rgb(255 255 255 / 0.55) 0 50%, transparent 51%),
        repeating-conic-gradient(from 11deg, #fff 0 14deg, var(--face) 14deg 45deg);
    box-shadow: 0 2px 0 var(--edge), inset 0 0 0 1.5px var(--edge), inset 0 -2px 3px rgb(0 0 0 / 0.25);
}
.game-chip::after {
    content: '';
    position: absolute;
    inset: 22%;
    border-radius: 50%;
    border: 1.5px dashed rgb(255 255 255 / 0.55);
}
.game-chip-label {
    position: relative;
    z-index: 1;
    font-family: var(--font-game);
    color: var(--ink);
    line-height: 1;
    font-size: clamp(7px, calc(78cqw / max(2.2, var(--len) * 0.62)), 22px);
    text-shadow: 0 1px 0 rgb(0 0 0 / 0.35);
}
</style>
