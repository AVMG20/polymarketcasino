<script setup lang="ts" generic="TKey extends string">
import { formatCoins } from '#shared/money'

/**
 * Your bet spots: the rings are printed on the cloth, these are their targets. Tap to place the chip in hand; the tag
 * under a spot shows what lies there, or what it pays, and opens its paytable.
 */
export interface TableSpot<K> {
    key: K
    x: number
    y: number
    /** Size on the felt, in card widths. */
    w: number
    h: number
    label: string
    amount: number
    open: boolean
    /** The spot to start with: it breathes until something lies on it. */
    call?: boolean
    odds?: string
    box?: boolean
    lit?: boolean
    /** Where its tag stands, towards you from the spot's middle. */
    tag?: number
}
const props = defineProps<{
    spots: TableSpot<TKey>[]
    at: (x: number, y: number, z?: number) => { left: string, top: string }
    span: (x: number, y: number, units: number) => [number, number]
    /** Show the tags. */
    tags: boolean
}>()
defineEmits<{ place: [key: TKey], info: [key: TKey] }>()
function size(spot: TableSpot<TKey>) {
    return { ...props.at(spot.x, spot.y), width: `${props.span(spot.x, spot.y, spot.w)[0]}px`, height: `${props.span(spot.x, spot.y, spot.h)[1]}px` }
}
</script>

<template>
  <button
    v-for="spot in spots"
    :key="spot.key"
    type="button"
    class="lt-spot lt-onfelt"
    :class="{ open: spot.open, call: spot.call, box: spot.box, lit: spot.lit }"
    :style="size(spot)"
    :disabled="!spot.open"
    :aria-label="`Bet on ${spot.label}${spot.amount ? `, ${formatCoins(spot.amount)} placed` : ''}`"
    @click="$emit('place', spot.key)"
  />
  <template v-for="spot in spots" :key="`${spot.key}-tag`">
    <component
      :is="spot.odds && tags ? 'button' : 'span'"
      v-if="(tags && spot.odds) || spot.amount"
      :type="spot.odds && tags ? 'button' : undefined"
      class="lt-odds lt-onfelt"
      :class="{ on: spot.amount > 0 }"
      :style="at(spot.x, spot.y - (spot.tag ?? spot.h / 2 + 0.16))"
      :aria-label="spot.odds ? `What ${spot.label} pays` : undefined"
      @click="spot.odds && tags && $emit('info', spot.key)"
    >
      {{ spot.amount ? formatCoins(spot.amount) : spot.odds }}<i v-if="spot.odds && tags">?</i>
    </component>
  </template>
</template>
