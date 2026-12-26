<script setup lang="ts">
// The big win over the whole scene: inked lettering and the amount counting up. The darkness, the coins and the boss losing his
// mind are on the canvas behind it. `tier` 0 to 4 picks the colour of the rays.
import InkPic from '~/components/games/ink/InkPic.vue'

defineProps<{ title: string, tier: number, amount: number, multiple: number }>()
defineEmits<{ skip: [] }>()

const RAYS = ['#ffc531', '#63d47f', '#5aa2ee', '#f0609c', '#ff8d3a']
</script>

<template>
  <button type="button" class="bw" :style="{ '--ray': RAYS[tier] }" aria-label="Skip the count" @click="$emit('skip')">
    <span class="bw-rays" aria-hidden="true" />
    <Transition name="bw-title" mode="out-in"><InkPic :key="title" game="trashpanda" sheet="letters" :name="`title-${title}`" :size="`min(94cqw, ${700 + tier * 60}px, 140cqh)`" /></Transition>
    <span class="bw-sum">{{ formatNumber(amount) }}</span>
    <span class="bw-times">{{ formatNumber(multiple, false) }}× your bet</span>
  </button>
</template>

<style scoped>
.bw { position: absolute; inset: 0 0 118px; display: grid; align-content: center; justify-items: center; overflow: hidden; cursor: pointer; }
.bw > * { position: relative; }
.bw .bw-rays { position: absolute; top: 50%; left: 50%; width: 220cqmax; aspect-ratio: 1; translate: -50% -50%; background: repeating-conic-gradient(color-mix(in srgb, var(--ray) 24%, transparent) 0 15deg, transparent 15deg 30deg); animation: bw-spin 60s linear infinite; }
.bw-sum { font: clamp(58px, 17cqmin, 150px)/1.05 var(--loud); font-variant-numeric: tabular-nums; color: #ffe27a; paint-order: stroke; -webkit-text-stroke: clamp(12px, 2.8cqmin, 24px) var(--ink); }
.bw-times { font: clamp(18px, 3cqmin, 28px) var(--loud); color: #ffefcf; paint-order: stroke; -webkit-text-stroke: 6px var(--ink); }
.bw:focus-visible { outline: none; }
.bw-title-enter-active { transition: transform 0.45s cubic-bezier(0.2, 1.8, 0.4, 1), opacity 0.15s; }
.bw-title-leave-active { transition: opacity 0.08s; }
.bw-title-enter-from { opacity: 0; transform: scale(1.8) rotate(-6deg); }
.bw-title-leave-to { opacity: 0; }
@keyframes bw-spin { to { rotate: 360deg; } }
@media (max-height: 480px) {
  .bw { inset-block-end: 64px; }
}
@media (prefers-reduced-motion: reduce) {
  .bw-rays { animation: none; }
}
</style>
