<script setup lang="ts">
import { rackChips } from '#shared/tables/chips'
import { formatCoins } from '#shared/money'
import { chip } from '~/utils/live-table/art'

/**
 * The chip rack: pick the chip the next click on a bet spot places. The chips
 * follow the player's bankroll (the top one a step out of reach); chips the
 * bets still open can't cover are off.
 */
const props = defineProps<{ available: number, muted?: boolean, ladder?: readonly number[] }>()
const model = defineModel<number>({ required: true })
const bankroll = useBankroll().total
// The bankroll, not `available`: placing chips must not slide the rack.
const values = computed(() => props.ladder ?? rackChips(bankroll.value))

watch([values, () => props.available], ([list, available]) => {
    if (list.includes(model.value) && model.value <= available) return
    // The biggest chip in the rack at or under both the old pick and what's left.
    const cap = Math.min(model.value, available)
    model.value = [...list].reverse().find(v => v <= cap) ?? list[0]!
}, { immediate: true })
</script>

<template>
  <div class="lt-rack" :class="{ muted }">
    <button
      v-for="value in values"
      :key="value"
      type="button"
      :class="{ sel: model === value }"
      :disabled="value > available"
      :aria-pressed="model === value"
      :title="`${formatCoins(value, false)} coins`"
      @click="model = value"
      v-html="chip(value)"
    />
  </div>
</template>
