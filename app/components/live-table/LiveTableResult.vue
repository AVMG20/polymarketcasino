<script setup lang="ts">
import { formatCoins, formatCoinsExact } from '#shared/money'
import type { TableResult } from '~/composables/useTableScene'

/**
 * What the round did to you, over your own cards: the word, then what you won counting up (the profit, in chips),
 * or what you lost, quietly. The dock says what is paid out in all.
 */
const props = defineProps<{ result: TableResult }>()
const shown = ref(0)
let frame = 0
onMounted(() => {
    const to = props.result.net
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        shown.value = to
        return
    }
    const time = { win: 480, big: 900, huge: 1_300, push: 0, lose: 0 }[props.result.kind]
    const start = performance.now()
    const step = (now: number) => {
        const t = time ? Math.min(1, (now - start) / time) : 1
        // Rounded down on the way: never shows more than it pays.
        shown.value = t < 1 ? Math.floor(to * (1 - (1 - t) ** 3)) : to
        if (t < 1) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
})
onBeforeUnmount(() => cancelAnimationFrame(frame))
</script>

<template>
  <div class="lt-outcome" :class="result.kind">
    <span class="title">{{ result.title }}</span>
    <template v-if="result.net > 0">
      <span class="amount" :title="`${formatCoinsExact(result.net)} chips won, ${formatCoinsExact(result.payout)} paid out with your bet`">+{{ formatCoins(shown) }}<CasinoChipIcon class="ic" /></span>
    </template>
    <span v-else-if="result.net < 0" class="amount">−{{ formatCoins(-result.net) }}</span>
    <span v-else class="note">Your bet comes back</span>
  </div>
</template>
