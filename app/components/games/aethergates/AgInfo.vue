<script setup lang="ts">
// What pays, what the storm eggs do, the free spins: every number straight from the rules.
import { findGame } from '#shared/games/registry'
import {
    AETHER_MULT_VALUES_BASE, AETHER_MULT_VALUES_BONUS, AETHER_MULTIPLIER_WEIGHT, AETHER_PAY_SYMBOLS, AETHER_SCATTER_WEIGHT, AETHER_SYMBOL_WEIGHTS, aetherPayMult,
    AG_BONUS_CHANCE_COST, AG_BUY_FREESPINS_COST, AG_BUY_SUPERBONUS_COST, AG_CELLS, AG_COUNT_BRACKETS, AG_FREE_SPINS, AG_FREE_SPINS_SUPER, AG_MAX_WIN_MULT, AG_MIN_MATCH, AG_RETRIGGER_SPINS, AG_SCATTER_TRIGGER, AG_SCATTER_TRIGGER_SUPER
} from '#shared/slots/aethergates'
import AgDialog from '~/components/games/aethergates/AgDialog.vue'
import { AG_NAMES, AG_STORM, agCss, agSymbolCss } from '~/utils/slots/aethergates-art'

const props = defineProps<{ bet: number }>()
const open = defineModel<boolean>('open', { default: false })

const TABS = [['pays', 'Pays'], ['eggs', 'Storm eggs'], ['spins', 'Free spins'], ['rules', 'Rules']] as const
const tab = ref<typeof TABS[number][0]>('pays')
const symbols = AETHER_PAY_SYMBOLS.toReversed()
const inBets = ref(false)
const sizes = AG_COUNT_BRACKETS.map((size, i) => {
    const next = AG_COUNT_BRACKETS[i + 1]
    return next === undefined ? String(size) : `${size}-${next - 1}`
})
const pay = (multiple: number) => (inBets.value ? `${formatNumber(multiple, false)}×` : formatNumber(multiple * props.bet))

const eggs = AG_STORM.map((storm, i) => {
    const next = AG_STORM[i + 1]?.from ?? Infinity
    const own = AETHER_MULT_VALUES_BONUS.filter(v => v >= storm.from && v < next)
    return { i, range: `×${own[0]} to ×${own.at(-1)}`, base: AETHER_MULT_VALUES_BASE.some(v => v >= storm.from && v < next) }
})

// How often a paid spin lands three gates or more: binomial over the cells.
const odds = computed(() => {
    const total = Object.values(AETHER_SYMBOL_WEIGHTS).reduce((a, b) => a + b, 0) + AETHER_SCATTER_WEIGHT + AETHER_MULTIPLIER_WEIGHT
    const p = AETHER_SCATTER_WEIGHT / total
    let below = 0
    let ways = 1
    for (let k = 0; k < AG_SCATTER_TRIGGER; k++) {
        below += ways * p ** k * (1 - p) ** (AG_CELLS - k)
        ways = ways * (AG_CELLS - k) / (k + 1)
    }
    return Math.round(1 / (1 - below))
})
const rtp = `${formatNumber((findGame('aethergates')?.rtp ?? 0) * 100, false)}%`
</script>

<template>
  <AgDialog v-model:open="open" v-model:tab="tab" label="Pays and rules" :tabs="TABS">
    <template v-if="tab === 'pays'">
      <p>{{ AG_MIN_MATCH }} or more of the same symbol pay wherever they are. They leave, the rest falls down and new ones drop in, until nothing pays.</p>
      <div class="ai-switch">
        <button type="button" :class="{ 'is-on': !inBets }" @click="inBets = false">At a bet of {{ formatNumber(props.bet) }}</button>
        <button type="button" :class="{ 'is-on': inBets }" @click="inBets = true">× bet</button>
      </div>
      <div class="ai-table">
        <table>
          <thead><tr><th><span class="sr-only">Symbol</span></th><th v-for="size in sizes" :key="size" scope="col">{{ size }}</th></tr></thead>
          <tbody>
            <tr v-for="symbol in symbols" :key="symbol">
              <th scope="row"><span class="ai-tile"><i :style="agSymbolCss(symbol, 42)" /></span><span class="sr-only">{{ AG_NAMES[symbol][0] }}</span></th>
              <td v-for="count in AG_COUNT_BRACKETS" :key="count">{{ pay(aetherPayMult(symbol, count)) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>

    <template v-else-if="tab === 'eggs'">
      <p>Storm eggs land with a multiplier on them. When anything pays, every egg on the board hatches, and what comes out flies to the owl's seal.</p>
      <ul class="ai-eggs">
        <li v-for="egg in eggs" :key="egg.i"><i :style="agCss('symbols', `egg-${egg.i}`, 74)" /><strong>{{ egg.range }}</strong><small>{{ egg.base ? 'Any spin' : 'Free spins only' }}</small></li>
      </ul>
      <p>The seal adds them all up. When the tumbles are over, everything the spin won is multiplied by it. An egg that lands without a win pays nothing.</p>
      <p>In normal spins the seal starts again at ×1 every time. In the free spins it never does.</p>
    </template>

    <template v-else-if="tab === 'spins'">
      <div class="ai-row"><i :style="agSymbolCss('scatter', 104)" /><p>Gates count anywhere on the board, when it first lands. {{ AG_SCATTER_TRIGGER }} gates open <b>{{ AG_FREE_SPINS }} free spins</b>, {{ AG_SCATTER_TRIGGER_SUPER }} or more open <b>{{ AG_FREE_SPINS_SUPER }} super spins</b>. About once in {{ odds }} spins.</p></div>
      <p>The storm keeps every multiplier it takes: the seal only goes up, and each win is multiplied by all of it. Eggs land far more often and can hold up to ×{{ AETHER_MULT_VALUES_BONUS.at(-1) }}. What the seal held on the spin that opened the gates comes along.</p>
      <p>{{ AG_SCATTER_TRIGGER }} gates during the free spins give {{ AG_RETRIGGER_SPINS }} more, once.</p>
    </template>

    <ul v-else class="ai-list">
      <li>RTP {{ rtp }} for spins and about the same for bonus chance and both buys, plus 1% of every bet back in your cage as coins.</li>
      <li><b>Free spins</b> cost {{ formatNumber(AG_BUY_FREESPINS_COST, false) }}× your bet, <b>super spins</b> {{ formatNumber(AG_BUY_SUPERBONUS_COST, false) }}×.</li>
      <li><b>Bonus chance</b> makes a spin cost {{ formatNumber(AG_BONUS_CHANCE_COST, false) }}× your bet; gates land about twice as often and wins still count from your bet.</li>
      <li>A round pays at most {{ formatNumber(AG_MAX_WIN_MULT, false) }}× your bet.</li>
      <li>Bets are paid from coins first, then chips. Wins pay chips.</li>
      <li>The server decides the whole round before anything lands. Turbo and skipping only change how fast you see it.</li>
      <li>Space spins, hurries and skips.</li>
    </ul>
  </AgDialog>
</template>

<style scoped>
i { display: block; flex: none; }
.ai-row { display: grid; grid-template-columns: 104px minmax(0, 1fr); align-items: center; gap: 14px; }
.ai-switch { display: inline-flex; justify-self: start; padding: 3px; border-radius: 12px; background: #1a2370; }
.ai-switch button { min-height: 44px; padding: 0 14px; border-radius: 9px; font-size: 14px; font-weight: 700; color: #cfd6ff; }
.ai-switch button.is-on { background: #ffca5e; color: #2a2258; }
.ai-table { overflow-x: auto; margin: 0 -6px; }
.ai-table table { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; }
.ai-table th, .ai-table td { padding: 2px 5px; text-align: right; white-space: nowrap; }
.ai-table thead th { font-weight: 700; font-size: 13.5px; color: #6e6594; }
.ai-table tbody th { width: 58px; }
.ai-tile { display: grid; grid-template: 100% / 100%; width: 54px; height: 48px; margin: 2px 0; place-items: center; border-radius: 10px; background: #1b2562; }
.ai-table td { font: 16px 'Marko One', Georgia, serif; }
.ai-table tbody tr { border-top: 1px solid rgb(120 90 160 / 0.25); }
.ai-eggs { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 6px; }
.ai-eggs li { display: grid; justify-items: center; text-align: center; }
.ai-eggs strong { margin-top: 6px; font: 14.5px/1.3 'Marko One', Georgia, serif; }
.ai-eggs small { font-size: 12.5px; line-height: 1.3; color: #6e6594; }
.ai-list { display: grid; gap: 12px; padding-left: 20px; list-style: disc; }
.ai-list li::marker { color: #d08a2a; }
@media (max-width: 480px) {
  .ai-table th, .ai-table td { padding: 2px 1px; }
  .ai-table td { font-size: 10.6px; }
  .ai-table thead th { font-size: 10.5px; }
  .ai-table tbody th { width: 32px; }
  .ai-tile { width: 32px; height: 34px; border-radius: 8px; }
  .ai-tile i { scale: 0.68; }
  .ai-eggs { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px 6px; }
}
</style>
