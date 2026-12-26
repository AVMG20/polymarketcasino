<script setup lang="ts">
// Two crates of dynamite: one digs the shaft to the bottom, one opens the way to the Glitterdeep.
import { costFor } from '#shared/money'
import { FITH_BONUS_SPINS, FITH_BUY_COST, type FireBuy } from '#shared/slots/fireinthehole'
import FithArt from '~/components/games/fireinthehole/FithArt.vue'
import SlotDialog from '~/components/slots/SlotDialog.vue'
import { FIRE_BAR_THEME } from '~/utils/slots/slot-themes'

const props = defineProps<{ bet: number, balance: number }>()
const emit = defineEmits<{ buy: [buy: FireBuy] }>()
const open = defineModel<boolean>('open', { default: false })

const CRATES: { id: FireBuy, art: string, name: string, text: string }[] = [
    { id: 'dig', art: 'sym-dynamite', name: 'Full dig', text: 'Three sticks on the lowest row. All six rows open, down to the gold.' },
    { id: 'bonus', art: 'sym-cart', name: 'The Glitterdeep', text: `Three lanterns: straight to the bonus, ${FITH_BONUS_SPINS} spins with coins that stay.` }
]
const price = (buy: FireBuy) => costFor(props.bet, FITH_BUY_COST[buy])
function take(buy: FireBuy) {
    if (props.balance < price(buy)) return
    open.value = false
    emit('buy', buy)
}
</script>

<template>
  <SlotDialog v-model:open="open" :theme="FIRE_BAR_THEME" title="Buy dynamite">
    <div class="fb">
      <button v-for="crate in CRATES" :key="crate.id" type="button" :disabled="balance < price(crate.id)" @click="take(crate.id)">
        <FithArt :name="crate.art" :size="84" />
        <span>
          <b>{{ crate.name }}</b>
          <small>{{ crate.text }}</small>
          <strong>{{ formatNumber(price(crate.id)) }}<i>{{ balance < price(crate.id) ? 'More than you have' : `${FITH_BUY_COST[crate.id]}× your bet` }}</i></strong>
        </span>
      </button>
    </div>
  </SlotDialog>
</template>

<style scoped>
.fb { display: grid; gap: 12px; }
.fb button {
  display: grid;
  grid-template-columns: 96px minmax(0, 1fr);
  align-items: center;
  justify-items: center;
  gap: 12px;
  padding: 14px 16px 14px 10px;
  border-radius: 10px;
  background: linear-gradient(#7a4726, #54301a);
  box-shadow: inset 0 0 0 2px #2a160b, inset 0 0 0 4px #b07a3c;
  text-align: left;
  color: #ffeed4;
  transition: filter 0.15s, transform 0.12s;
}
.fb button:hover:not(:disabled) { filter: brightness(1.14); }
.fb button:active:not(:disabled) { transform: scale(0.98); }
.fb button:disabled { filter: saturate(0.4) brightness(0.7); }
.fb button:focus-visible { outline: 3px solid #ffd796; outline-offset: 2px; }
.fb b { display: block; font: 21px/1.1 'Lilita One', system-ui, sans-serif; }
.fb small { display: block; margin: 4px 0 8px; font-size: 13.5px; line-height: 1.4; color: #f0d1ab; text-wrap: pretty; }
.fb strong { display: flex; align-items: baseline; gap: 8px; font: 22px/1 'Lilita One', system-ui, sans-serif; color: #ffcf4d; }
.fb i { font: 500 13px 'Bricolage Grotesque', system-ui, sans-serif; color: #e6bf93; }
</style>
