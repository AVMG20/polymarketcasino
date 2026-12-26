<script setup lang="ts" generic="T extends string">
// What the raccoons sell: a drawing, what you get and what it costs.
import InkDialog from '~/components/games/ink/InkDialog.vue'
import InkPic from '~/components/games/ink/InkPic.vue'
import type { InkGame } from '~/utils/slots/ink-art'

const props = defineProps<{ game: InkGame, title: string, balance: number, bet: number, tone?: 'plum' | 'teal', offers: readonly { id: T, art: string, name: string, text: string, price: number }[] }>()
const emit = defineEmits<{ buy: [id: T] }>()
const open = defineModel<boolean>('open', { default: false })

function take(offer: { id: T, price: number }) {
    if (props.balance < offer.price) return
    open.value = false
    emit('buy', offer.id)
}
</script>

<template>
  <InkDialog v-model:open="open" :label="title" :tone="tone">
    <button v-for="offer in offers" :key="offer.id" type="button" class="ib" :disabled="balance < offer.price" @click="take(offer)">
      <InkPic :game="game" :name="offer.art" :size="96" />
      <span>
        <strong>{{ offer.name }}</strong>
        <small>{{ offer.text }}</small>
        <em>{{ formatNumber(offer.price) }}<i>{{ balance < offer.price ? 'More than you have' : `${formatNumber(offer.price / bet, false)}× your bet` }}</i></em>
      </span>
    </button>
  </InkDialog>
</template>

<style scoped>
.ib { display: grid; grid-template-columns: 100px minmax(0, 1fr); align-items: center; gap: 14px; padding: 10px 16px 12px 10px; border: 4px solid var(--ink); border-radius: 16px; background: var(--deep); box-shadow: inset 4px 4px 0 rgb(255 255 255 / 0.09), inset -5px -6px 0 rgb(0 0 0 / 0.22); text-align: left; transition: transform 0.12s, filter 0.15s; }
.ib:hover:not(:disabled) { filter: brightness(1.22); }
.ib:active:not(:disabled) { transform: scale(0.98); }
.ib:disabled { filter: saturate(0.35) brightness(0.75); }
.ib strong { display: block; font: 22px/1.15 'Lilita One', system-ui, sans-serif; color: #fff1d6; }
.ib small { display: block; margin: 3px 0 7px; font-size: 14px; line-height: 1.4; color: #dcc8c2; text-wrap: pretty; }
.ib em { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 9px; font: 23px/1 'Lilita One', system-ui, sans-serif; color: #ffd257; }
.ib i { font: 500 13px 'Bricolage Grotesque', system-ui, sans-serif; color: #dcc8c2; }
@media (max-width: 480px) {
  .ib { grid-template-columns: 78px minmax(0, 1fr); gap: 10px; padding-inline: 6px 10px; }
  .ib > :first-child { scale: 0.8; margin: -10px; }
}
</style>
