<script setup lang="ts">
// Straight to the free spins, or better odds on every spin.
import { costFor } from '#shared/money'
import { AG_BONUS_CHANCE_COST, AG_BUY_FREESPINS_COST, AG_BUY_SUPERBONUS_COST, AG_FREE_SPINS, AG_FREE_SPINS_SUPER } from '#shared/slots/aethergates'
import AgDialog from '~/components/games/aethergates/AgDialog.vue'
import { agSymbolCss } from '~/utils/slots/aethergates-art'

const props = defineProps<{ bet: number, balance: number, ante: boolean }>()
const emit = defineEmits<{ buy: [id: 'buyFreeSpins' | 'superBonus'], ante: [] }>()
const open = defineModel<boolean>('open', { default: false })

const offers = computed(() => ([
    { id: 'buyFreeSpins', gates: 3, name: 'Free spins', text: `${AG_FREE_SPINS} spins in the storm. The multiplier never resets.`, times: AG_BUY_FREESPINS_COST },
    { id: 'superBonus', gates: 4, name: 'Super spins', text: `${AG_FREE_SPINS_SUPER} spins, with two more to feed the storm.`, times: AG_BUY_SUPERBONUS_COST }
] as const).map(offer => ({ ...offer, price: costFor(props.bet, offer.times) })))

function take(offer: { id: 'buyFreeSpins' | 'superBonus', price: number }) {
    if (props.balance < offer.price) return
    open.value = false
    emit('buy', offer.id)
}
</script>

<template>
  <AgDialog v-model:open="open" label="Open the gates">
    <div class="ab">
      <button v-for="offer in offers" :key="offer.id" type="button" class="ab-card" :disabled="balance < offer.price" @click="take(offer)">
        <span class="ab-gates"><i v-for="n in offer.gates" :key="n" :style="agSymbolCss('scatter', offer.gates > 3 ? 62 : 72)" /></span>
        <strong>{{ offer.name }}</strong>
        <small>{{ offer.text }}</small>
        <em>{{ formatNumber(offer.price) }}</em>
        <span class="ab-times">{{ balance < offer.price ? 'More than you have' : `${formatNumber(offer.times, false)}× your bet` }}</span>
      </button>
    </div>
    <button type="button" role="switch" class="ab-ante" :aria-checked="ante" @click="emit('ante')">
      <span><b>Bonus chance</b>Gates land about twice as often. A spin costs {{ formatNumber(costFor(bet, AG_BONUS_CHANCE_COST)) }} instead of {{ formatNumber(bet) }}, wins still count from your bet.</span>
      <i :class="{ 'is-on': ante }" />
    </button>
  </AgDialog>
</template>

<style scoped>
.ab { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }
.ab-card { display: grid; justify-items: center; align-content: start; padding: 6px 4px 8px; border: 14px solid transparent; border-image: var(--well) 40 fill / 24px / 5px stretch; text-align: center; color: #fff6e2; transition: transform 0.12s, filter 0.15s; }
.ab-card:hover:not(:disabled) { filter: brightness(1.18); }
.ab-card:active:not(:disabled) { transform: scale(0.98); }
.ab-card:disabled { filter: saturate(0.35) brightness(0.85); }
.ab-gates { display: flex; justify-content: center; }
.ab-gates i { display: block; flex: none; margin: 0 -9px; }
.ab-gates i:nth-child(odd) { translate: 0 5px; }
.ab strong { margin-top: 8px; font: 24px/1.2 'Marko One', Georgia, serif; }
.ab small { margin: 4px 0 10px; font-size: 14px; line-height: 1.4; color: #cfd6ff; text-wrap: balance; }
.ab em { font: 27px/1.1 'Marko One', Georgia, serif; color: #ffd766; }
.ab-times { font-size: 13px; color: #cfd6ff; }
.ab-ante { display: flex; min-height: 60px; align-items: center; justify-content: space-between; gap: 16px; padding: 10px 14px; border-radius: 14px; background: rgb(255 255 255 / 0.6); font-size: 14px; line-height: 1.4; text-align: left; }
.ab-ante b { display: block; font: 18px/1.3 'Marko One', Georgia, serif; }
.ab-ante i { position: relative; width: 58px; height: 32px; flex: none; border: 3px solid #d08a2a; border-radius: 99px; background: #1a2370; transition: background-color 0.18s; }
.ab-ante i::after { content: ''; position: absolute; inset: 2px auto 2px 2px; width: 22px; border-radius: 50%; background: #fff2d0; transition: transform 0.18s; }
.ab-ante i.is-on { background: #e052c4; }
.ab-ante i.is-on::after { transform: translateX(26px); }
@media (max-width: 520px) {
  .ab { grid-template-columns: 1fr; }
  .ab-card { padding-block: 0 2px; }
}
</style>
