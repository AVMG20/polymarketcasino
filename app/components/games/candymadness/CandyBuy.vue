<script setup lang="ts">
// The sweet shop: the free spins straight away, or a lollipop on every spin.
import { candyMadnessStake, CM_BONUS_HUNT_COST, CM_BUY_FREESPINS_COST, CM_FREE_SPINS } from '#shared/games/candymadness'
import CandyDialog from '~/components/games/candymadness/CandyDialog.vue'
import CandyPic from '~/components/games/candymadness/CandyPic.vue'
import { CANDY_BONUS_ODDS, CANDY_HUNT_BONUS_ODDS } from '~/utils/slots/candymadness-ui'

const props = defineProps<{ bet: number, balance: number }>()
const emit = defineEmits<{ buy: [] }>()
const open = defineModel<boolean>('open', { default: false })
const hunting = defineModel<boolean>('hunting', { required: true })

const rush = computed(() => candyMadnessStake(props.bet, 'buyFreeSpins'))
const hunt = computed(() => candyMadnessStake(props.bet, 'bonusHunt'))
function buy() {
    if (props.balance < rush.value) return
    open.value = false
    emit('buy')
}
</script>

<template>
  <CandyDialog v-model:open="open" label="Sweet shop">
    <section class="cb is-rush">
      <div class="cb-art"><CandyPic name="scatter" :size="86" /><CandyPic name="scatter" :size="86" /><CandyPic name="scatter" :size="104" /></div>
      <div>
        <h3>Sugar Rush</h3>
        <p>Three lollipops at once: {{ CM_FREE_SPINS }} free spins, and every multiplier spot stays.</p>
      </div>
      <button type="button" class="cd-pill" :disabled="balance < rush" @click="buy">{{ balance < rush ? 'Too little for' : 'Buy for' }} {{ formatNumber(rush) }}</button>
      <small>{{ formatNumber(CM_BUY_FREESPINS_COST, false) }}× your bet</small>
    </section>
    <section class="cb is-hunt" :class="{ 'is-on': hunting }">
      <div class="cb-art"><CandyPic name="scatter" :size="100" /></div>
      <div>
        <h3>Bonus Hunter</h3>
        <p>At least one lollipop on every spin. The rush comes about 1 in {{ formatNumber(CANDY_HUNT_BONUS_ODDS, false) }} spins, not 1 in {{ formatNumber(CANDY_BONUS_ODDS, false) }}.</p>
      </div>
      <button type="button" role="switch" class="cd-pill is-green" :aria-checked="hunting" @click="hunting = !hunting">{{ hunting ? 'On: stop hunting' : 'Turn it on' }}</button>
      <small>{{ formatNumber(hunt) }} a spin, {{ formatNumber(CM_BONUS_HUNT_COST, false) }}× your bet</small>
    </section>
  </CandyDialog>
</template>

<style scoped>
.cb { display: grid; grid-template-columns: 104px minmax(0, 1fr); align-items: center; gap: 4px 14px; padding: 14px 16px; border-radius: 24px; }
.cb.is-rush { background: linear-gradient(135deg, #7a1fd0, #d81c9a); color: #ffe9fb; }
.cb.is-hunt { background: #ffe2bb; box-shadow: inset 0 0 0 3px #f4c98e; }
.cb.is-hunt.is-on { background: #d6f5a8; box-shadow: inset 0 0 0 4px #43b81f; }
.cb-art { position: relative; display: grid; height: 108px; place-items: center; }
.cb-art > * { position: absolute; }
.is-rush .cb-art > :nth-child(1) { translate: -26px 4px; rotate: -20deg; }
.is-rush .cb-art > :nth-child(2) { translate: 26px 4px; rotate: 16deg; }
.cb h3 { font: 24px/1.1 var(--fat); }
.is-rush h3 { color: #fff; }
.cb p { margin-top: 4px; font-size: 14.5px; line-height: 1.42; }
.cb .cd-pill { grid-column: 1 / -1; margin-top: 8px; }
.cb small { grid-column: 1 / -1; font-size: 13.5px; text-align: center; }
@media (max-width: 420px) { .cb { grid-template-columns: 84px minmax(0, 1fr); padding: 12px; } .cb-art { height: 92px; scale: 0.86; } }
</style>
