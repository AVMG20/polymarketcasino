<script setup lang="ts">
import { formatCoins } from '#shared/money'

/** Between decisions: what you have riding on the hand. */
defineProps<{ amount: number }>()
</script>

<template>
  <div class="lt-stake">
    <template v-if="amount > 0"><span class="lbl">In play</span><span class="amt">{{ formatCoins(amount) }}</span></template>
    <slot v-else><span class="lbl">Betting opens with the next hand</span></slot>
  </div>
</template>
