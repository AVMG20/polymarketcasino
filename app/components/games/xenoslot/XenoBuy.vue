<script setup lang="ts">
// Straight to the pasture: what it is and what it costs.
import { XS_BONUS_SPINS, XS_BONUS_TRIGGER } from '#shared/slots/xenoslot'
import XenoDialog from '~/components/games/xenoslot/XenoDialog.vue'
import XenoPic from '~/components/games/xenoslot/XenoPic.vue'
import { xenoAsset } from '~/utils/slots/xenoslot-art'

const props = defineProps<{ price: number, bet: number, balance: number }>()
const emit = defineEmits<{ buy: [] }>()
const open = defineModel<boolean>('open', { default: false })
const short = computed(() => props.balance < props.price)
const tag = { backgroundImage: `url(${xenoAsset('tag')})` }

function take() {
    if (short.value) return
    open.value = false
    emit('buy')
}
</script>

<template>
  <XenoDialog v-model:open="open" label="Buy the raid">
    <div class="xb-herd" :style="{ backgroundImage: `url(${xenoAsset('night-wide')})` }">
      <XenoPic from="cast" name="brown-stand" :size="104" />
      <XenoPic from="cast" name="cosmic-lift" :size="138" />
      <XenoPic from="cast" name="gold-stand" :size="104" />
    </div>
    <p>They take the barn and leave you the pasture: {{ XS_BONUS_SPINS }} spins with {{ XS_BONUS_TRIGGER }} cows on the field from the start. You win every cow the ship takes.</p>
    <button type="button" class="xb-go" :style="tag" :disabled="short" @click="take">
      {{ formatNumber(price) }}
      <small>{{ short ? 'More than you have' : `${formatNumber(price / bet, false)}× your bet` }}</small>
    </button>
  </XenoDialog>
</template>

<style scoped>
.xb-herd { display: flex; height: 190px; align-items: flex-end; justify-content: center; gap: 4%; padding-bottom: 14px; border-radius: 16px; background-position: 50% 92%; background-size: 220% auto; box-shadow: inset 0 0 0 3px var(--ink), inset 0 0 40px rgb(125 255 58 / 0.35); }
.xb-herd > :nth-child(2) { margin-bottom: 26px; animation: xb-up 2.6s ease-in-out infinite alternate; }
.xb-go { display: grid; width: min(100%, 300px); height: 96px; align-content: center; justify-self: center; justify-items: center; background-position: center; background-size: 100% 100%; font: 34px/1 var(--loud); letter-spacing: 0.03em; color: var(--cream); text-shadow: 0 3px 0 rgb(0 0 0 / 0.35); transition: transform 0.12s, filter 0.15s; }
.xb-go small { margin-top: 3px; font: 600 14px/1.2 'Bricolage Grotesque', system-ui, sans-serif; letter-spacing: 0; text-shadow: none; }
.xb-go:hover:not(:disabled) { filter: brightness(1.14); }
.xb-go:active:not(:disabled) { transform: scale(0.96); }
.xb-go:disabled { filter: saturate(0.4) brightness(0.7); }
@keyframes xb-up { to { transform: translateY(-14px) rotate(6deg); } }
@media (max-width: 480px) {
  .xb-herd { height: 160px; gap: 0; }
  .xb-herd > * { scale: 0.82; }
}
@media (prefers-reduced-motion: reduce) {
  .xb-herd > :nth-child(2) { animation: none; }
}
</style>
