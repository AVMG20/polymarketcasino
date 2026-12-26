<script setup lang="ts">
import { formatCoins, formatCoinsExact } from '#shared/money'

withDefaults(defineProps<{ amount: number, compact?: boolean, fit?: boolean }>(), { compact: false, fit: false })
</script>

<template>
  <span class="inline-flex items-center gap-1.5 rounded-full bg-blue-500/15 px-2.5 py-1 font-game text-[0.95rem] tracking-wide tabular-nums" :title="`${formatCoinsExact(amount)} chips`">
    <CasinoChipIcon class="size-4" />
    <!-- `fit`: seven digits go compact on a phone. -->
    <template v-if="fit && amount >= 1_000_000">
      <span class="sm:hidden">{{ formatCoins(amount, true) }}</span>
      <span class="max-sm:hidden">{{ formatCoins(amount) }}</span>
    </template>
    <template v-else>{{ formatCoins(amount, compact) }}</template>
  </span>
</template>
