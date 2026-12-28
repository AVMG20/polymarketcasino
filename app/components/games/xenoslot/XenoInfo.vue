<script setup lang="ts">
// What pays, how the raid goes, and the small print: every number straight from the rules.
import { findGame } from '#shared/games/registry'
import { XS_BONUS_SPINS, XS_BONUS_TRIGGER, XS_BUY_COST, XS_COLS, XS_GLOVER_MULTS, XS_LINES, XS_MAX_WIN, XS_PAYLINES, XS_PAYTABLE, XS_ROWS, type XsPaySymbol } from '#shared/slots/xenoslot'
import XenoDialog from '~/components/games/xenoslot/XenoDialog.vue'
import XenoPic from '~/components/games/xenoslot/XenoPic.vue'

const props = defineProps<{ bet: number }>()
const open = defineModel<boolean>('open', { default: false })

const TABS = [['pays', 'Pays'], ['raid', 'The raid'], ['rules', 'Rules']] as const
const tab = ref<typeof TABS[number][0]>('pays')
const NAMES: Record<XsPaySymbol, string> = { wild: 'Xeno, wild', diamond: 'Brain in a jar', seven: 'Ray gun', bell: 'Cowbell', ace: 'Eggplant', king: 'Pumpkin', queen: 'Corn', jack: 'Tomato', ten: 'Peas' }
const symbols = Object.keys(NAMES) as XsPaySymbol[]
const pay = (symbol: XsPaySymbol, i: number) => formatNumber(XS_PAYTABLE[symbol][i]! / XS_LINES * props.bet)
const rtp = `${formatNumber((findGame('xenoslot')?.rtp ?? 0) * 100, false)}%`
</script>

<template>
  <XenoDialog v-model:open="open" v-model:tab="tab" label="Pays and rules" :tabs="TABS">
    <template v-if="tab === 'pays'">
      <p>3 or more of the same on a line, from the first reel. These are the wins at a bet of {{ formatNumber(bet) }}.</p>
      <ul class="xi-pays">
        <li v-for="symbol in symbols" :key="symbol">
          <span class="xi-pic"><XenoPic :name="symbol" :size="74" /></span>
          <dl>
            <span class="sr-only">{{ NAMES[symbol] }}</span>
            <div v-for="i in [2, 1, 0]" :key="i"><dt>{{ i + 3 }}×</dt><dd>{{ pay(symbol, i) }}</dd></div>
          </dl>
        </li>
      </ul>
      <p><b>Xeno</b> is wild: he counts as anything except a bonus, and a line pays whichever reading is worth more.</p>
      <h3>{{ XS_LINES }} lines, always on</h3>
      <div class="xi-lines">
        <svg v-for="(rows, i) in XS_PAYLINES" :key="i" :viewBox="`0 0 ${XS_COLS * 12} ${XS_ROWS * 12}`" role="img" :aria-label="`Line ${i + 1}`">
          <template v-for="col in XS_COLS" :key="col">
            <rect v-for="row in XS_ROWS" :key="row" :x="(col - 1) * 12 + 1" :y="(row - 1) * 12 + 1" width="10" height="10" rx="3" :class="{ 'is-lit': rows[col - 1] === row - 1 }" />
          </template>
          <polyline :points="rows.map((row, col) => `${col * 12 + 6},${row * 12 + 6}`).join(' ')" />
        </svg>
      </div>
    </template>

    <template v-else-if="tab === 'raid'">
      <div class="xi-row"><XenoPic name="bonus" :size="96" /><p><b>{{ XS_BONUS_TRIGGER }} bonus cows</b> anywhere start the raid: {{ XS_BONUS_SPINS }} spins on the pasture. Every bonus cow is on the field from the start.</p></div>
      <div class="xi-row"><XenoPic from="cast" name="gold-stand" :size="88" /><p><b>Cows</b> drop on free grass and stay. The tag says what a cow is worth, from 0,2× to 50× your bet.</p></div>
      <div class="xi-row"><XenoPic from="cast" name="drum-5" :size="84" /><p><b>Goo barrels</b> burst over the 8 spots around them. Every cow they hit is worth ×{{ XS_GLOVER_MULTS.join(', ×') }}, then the barrel is gone.</p></div>
      <div class="xi-row"><XenoPic from="cast" name="hull" :size="104" /><p><b>A crop circle</b> calls the ship. It takes every cow on the field and you win what they are worth. Two circles in one spin: it copies the herd and takes it twice.</p></div>
      <p><b>Only cows the ship takes pay.</b> What still stands on the field after the last spin got away.</p>
    </template>

    <ul v-else class="xi-list">
      <li>RTP {{ rtp }} for spins and about the same for the buy, plus 1% of every bet back in your cage as coins.</li>
      <li><b>Buy the raid</b>, {{ formatNumber(XS_BUY_COST, false) }}× your bet: straight to the pasture with {{ XS_BONUS_TRIGGER }} cows.</li>
      <li>A round pays at most {{ formatNumber(XS_MAX_WIN, false) }}× your bet.</li>
      <li>Bets are paid from coins first, then chips. Wins pay chips.</li>
      <li>The server decides the whole round before the reels stop. Turbo and skipping only change how fast you see it.</li>
      <li>Space spins, hurries and skips.</li>
    </ul>
  </XenoDialog>
</template>

<style scoped>
.xi-pays { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
.xi-pays li { display: grid; grid-template-columns: 78px minmax(0, 1fr); align-items: center; gap: 8px; padding: 8px 12px 8px 8px; border-radius: 16px; background: rgb(31 11 53 / 0.6); box-shadow: inset 0 0 0 2px rgb(170 179 202 / 0.28); }
.xi-pic { display: grid; width: 78px; height: 78px; place-items: center; }
.xi-pays dl > div { display: flex; justify-content: space-between; gap: 6px; font: 20px/1.3 'Bangers', sans-serif; letter-spacing: 0.02em; }
.xi-pays dt { color: #8dff3c; }
h3 { margin-top: 2px; font: 24px/1 'Bangers', sans-serif; letter-spacing: 0.03em; color: #ffe45a; }
.xi-lines { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 12px; }
.xi-lines rect { fill: rgb(31 11 53 / 0.75); }
.xi-lines rect.is-lit { fill: #3f8f2c; }
.xi-lines polyline { fill: none; stroke: #c8ff6a; stroke-width: 2.4; stroke-linecap: round; stroke-linejoin: round; }
.xi-row { display: grid; grid-template-columns: 108px minmax(0, 1fr); align-items: center; justify-items: center; gap: 14px; }
.xi-row p { justify-self: start; }
.xi-list { display: grid; gap: 13px; padding-left: 20px; list-style: disc; }
.xi-list li::marker { color: #8dff3c; }
@media (max-width: 620px) {
  .xi-pays { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
  .xi-pays li { grid-template-columns: 60px minmax(0, 1fr); padding: 6px 8px 6px 4px; gap: 4px; }
  .xi-pic { width: 60px; }
  .xi-pic > * { flex: none; scale: 0.72; margin: -10px; }
  .xi-pays dl > div { font-size: 17px; }
  .xi-row { grid-template-columns: 88px minmax(0, 1fr); gap: 10px; }
  .xi-row > :first-child { scale: 0.85; }
}
</style>
