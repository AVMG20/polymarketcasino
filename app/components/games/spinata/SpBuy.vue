<script setup lang="ts">
import { SPN_BUY_BONUS_COST, SPN_FREE_SPINS, SPN_TRACK_CAP } from '#shared/slots/spinata'
import SpArt from './SpArt.vue'
import SpPaper from './SpPaper.vue'

/** Buying the fiesta: what you get, what it costs. */
const props = defineProps<{ cost: number, balance: number }>()
const emit = defineEmits<{ buy: [] }>()
const open = defineModel<boolean>('open', { required: true })
const short = computed(() => props.balance < props.cost)

function buy() {
    if (short.value) return
    open.value = false
    emit('buy')
}
</script>

<template>
  <SpPaper v-model:open="open" title="Buy the fiesta" :width="420">
    <div class="spb">
      <div class="spb-stars"><SpArt v-for="i in 3" :key="i" name="scatter" :size="i === 2 ? 118 : 92" /></div>
      <p>Your next spin lands three fiesta stars: {{ SPN_FREE_SPINS }} free spins, with a multiplier that climbs to ×{{ SPN_TRACK_CAP }}.</p>
      <button type="button" class="spb-go" :disabled="short" @click="buy">Buy for <b :title="formatNumber(cost, false)">{{ formatNumber(cost) }}</b></button>
      <small>{{ short ? `You are ${formatNumber(cost - balance)} short` : `${SPN_BUY_BONUS_COST}× your bet` }}</small>
    </div>
  </SpPaper>
</template>

<style scoped>
.spb { display: grid; justify-items: center; gap: 12px; padding: 16px 16px 12px; border-radius: 10px; background: #fff3da; box-shadow: 0 2px 6px rgb(90 40 10 / 0.4); text-align: center; }
.spb-stars { display: flex; align-items: end; justify-content: center; margin-inline: -8px; }
.spb-stars > :nth-child(2) { z-index: 1; margin-inline: -18px; }
.spb p { max-width: 32ch; font-size: 16px; font-weight: 600; line-height: 1.4; }
.spb-go { width: 100%; min-height: 58px; border: 12px solid transparent; border-image: url('/slots/spinata/ticket.webp') 36 40 fill / 18px 20px stretch; font-size: 18px; font-weight: 800; color: #fffaf0; transition: transform 0.12s, filter 0.15s; }
.spb-go b { margin-left: 4px; font-family: 'Lilita One', 'Arial Black', sans-serif; font-size: 22px; font-weight: 400; color: #ffe27a; }
.spb-go:hover:not(:disabled) { filter: brightness(1.07); }
.spb-go:active:not(:disabled) { transform: scale(0.97); }
.spb-go:disabled { filter: saturate(0.35) brightness(0.95); }
.spb-go:focus-visible { outline: 3px solid #43152f; outline-offset: -6px; }
.spb small { font-size: 14px; font-weight: 600; color: #8a5a4a; }
</style>
