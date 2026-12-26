<script setup lang="ts">
import {
    BONUS_PAY, PAYLINES, PAYTABLE, PINATA_POT_PRIZES, PINATA_POT_WEIGHTS, SCATTER_PAY, SPN_BONUS_TRIGGER, SPN_BUY_BONUS_COST, SPN_COLS, SPN_FREE_SPINS,
    SPN_LINES, SPN_MAX_WIN_MULT, SPN_ROWS, SPN_SCATTER_TRIGGER, SPN_TRACK_CAP, SPN_TRACK_START, SYMBOL_WEIGHTS, type SpinPaySymbol
} from '#shared/slots/spinata'
import SpArt from './SpArt.vue'
import SpPaper from './SpPaper.vue'

/** Pays, features, lines and the small print, all from the rules' own constants. */
const props = defineProps<{ bet: number, rtp: number }>()
const open = defineModel<boolean>('open', { required: true })

const TABS = [['pays', 'Pays'], ['fiesta', 'Features'], ['lines', 'Lines'], ['rules', 'Rules']] as const
const tab = ref<typeof TABS[number][0]>('pays')
const NAMES: Record<SpinPaySymbol | 'wild', string> = { ten: '10', jack: 'J', queen: 'Q', king: 'K', ace: 'A', maracas: 'Maracas', cactus: 'Cactus', sombrero: 'Sombrero', flower: 'Flower', wild: 'Wild' }
const ORDER = ['wild', 'flower', 'sombrero', 'cactus', 'maracas', 'ace', 'king', 'queen', 'jack', 'ten'] as const
const coins = (multiple: number) => formatNumber(multiple * props.bet)

// Chance of enough stars on one grid (binomial over the cells).
const odds = (() => {
    const total = Object.values(SYMBOL_WEIGHTS).reduce((a, b) => a + b, 0)
    const p = SYMBOL_WEIGHTS.scatter / total
    const cells = SPN_COLS * SPN_ROWS
    let below = 0
    let choose = 1
    for (let k = 0; k < SPN_SCATTER_TRIGGER; k++) {
        below += choose * p ** k * (1 - p) ** (cells - k)
        choose = choose * (cells - k) / (k + 1)
    }
    return Math.round(1 / (1 - below))
})()
const potWeight = PINATA_POT_WEIGHTS.reduce((a, b) => a + b, 0)
const path = (rows: readonly number[]) => rows.map((r, c) => `${c ? 'L' : 'M'}${c * 10 + 5},${r * 10 + 5}`).join(' ')
</script>

<template>
  <SpPaper v-model:open="open" title="Pays and rules" tall>
    <nav class="spi-tabs">
      <button v-for="[id, label] in TABS" :key="id" type="button" :aria-pressed="tab === id" @click="tab = id">{{ label }}</button>
    </nav>
    <div class="spi-body">
      <template v-if="tab === 'pays'">
        <p>Three or more of a symbol in a row from the left pay on {{ PAYLINES.length }} fixed lines. Amounts are for one line at your bet of {{ formatNumber(bet) }}.</p>
        <div class="spi-pays">
          <div v-for="symbol in ORDER" :key="symbol">
            <SpArt :name="symbol" :size="66" />
            <dl :aria-label="NAMES[symbol]">
              <template v-for="n in [5, 4, 3]" :key="n"><dt>{{ n }}</dt><dd>{{ coins(PAYTABLE[symbol][n - 3]! / SPN_LINES) }}</dd></template>
            </dl>
          </div>
        </div>
        <p>The <b>Wild</b> lantern stands for every symbol except the fiesta star and the piñata.</p>
      </template>

      <template v-else-if="tab === 'fiesta'">
        <div class="spi-row">
          <SpArt name="bonus" :size="84" />
          <div>
            <h3>Piñata</h3>
            <p>{{ SPN_BONUS_TRIGGER }} or more piñatas anywhere, and the burro gets the stick for an instant prize.</p>
            <p class="spi-prizes"><span v-for="n in [3, 4, 5]" :key="n">{{ n }} <b>{{ coins(BONUS_PAY[n]!) }}</b></span></p>
          </div>
        </div>
        <div class="spi-row">
          <SpArt name="scatter" :size="84" />
          <div>
            <h3>Fiesta</h3>
            <p>{{ SPN_SCATTER_TRIGGER }} or more stars anywhere bring the evening and {{ SPN_FREE_SPINS }} free spins, about once in {{ formatNumber(odds) }} spins. They also pay:</p>
            <p class="spi-prizes"><span v-for="n in [3, 4, 5]" :key="n">{{ n }} <b>{{ coins(SCATTER_PAY[n]!) }}</b></span></p>
          </div>
        </div>
        <div class="spi-row">
          <span class="spi-lamps"><SpArt v-for="c in ['pink-on', 'yellow-on', 'teal-on']" :key="c" :name="`lantern-${c}`" sheet="props" :size="46" /></span>
          <div>
            <h3>Lanterns</h3>
            <p>The multiplier starts the fiesta at ×{{ SPN_TRACK_START }}. Every wild lights one more lantern for +1, up to ×{{ SPN_TRACK_CAP }}, and they stay lit. Line wins are multiplied by all the lanterns that burn, that spin's included.</p>
          </div>
        </div>
        <div class="spi-row">
          <SpArt name="candy-lolly" sheet="props" :size="74" />
          <div>
            <h3>Candy</h3>
            <p>In the fiesta every piñata on the reels feeds the burro a prize. He gives it all back at the end, when you get the stick.</p>
            <p class="spi-prizes"><span v-for="(prize, i) in PINATA_POT_PRIZES" :key="prize"><b>{{ coins(prize) }}</b> {{ formatFixed(PINATA_POT_WEIGHTS[i]! / potWeight * 100, 0) }}%</span></p>
          </div>
        </div>
      </template>

      <template v-else-if="tab === 'lines'">
        <p>{{ PAYLINES.length }} fixed lines, always on. Each pays its best win, from the first reel.</p>
        <div class="spi-lines">
          <div v-for="(rows, i) in PAYLINES" :key="i">
            <svg viewBox="0 0 50 30" aria-hidden="true">
              <template v-for="c in SPN_COLS" :key="c"><rect v-for="r in SPN_ROWS" :key="r" :x="(c - 1) * 10 + 1" :y="(r - 1) * 10 + 1" width="8" height="8" rx="2" :class="{ on: rows[c - 1] === r - 1 }" /></template>
              <path :d="path(rows)" />
            </svg>
            <span>{{ i + 1 }}</span>
          </div>
        </div>
      </template>

      <template v-else>
        <ul>
          <li>Return to player {{ formatFixed(rtp * 100, 1) }}% for spins and for a bought fiesta, plus 1% of every bet back in your cage as coins.</li>
          <li>Your bet covers all {{ PAYLINES.length }} lines; the line bet is a {{ SPN_LINES }}th of it. Only the highest win on a line pays; wins on different lines, stars and piñatas add up.</li>
          <li>Buying the fiesta costs {{ SPN_BUY_BONUS_COST }}× the bet: three stars land for sure on that spin.</li>
          <li>Stars don't land during the free spins, so the fiesta can't start again. Piñatas feed the burro then, instead of paying at once.</li>
          <li>A round pays at most {{ formatNumber(SPN_MAX_WIN_MULT, false) }}× the bet.</li>
          <li>Wins pay chips. Bets take coins first, then chips.</li>
          <li>The server draws the whole round before the reels stop. The show, the dodging and the whacking only play it back.</li>
          <li>Space spins. Press it again to stop the reels, hurry the show along or swing the stick.</li>
        </ul>
      </template>
    </div>
  </SpPaper>
</template>

<style scoped>
.spi-tabs { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 4px; padding-bottom: 8px; }
.spi-tabs button { min-height: 44px; border-radius: 10px; font-size: 15px; font-weight: 800; }
.spi-tabs button[aria-pressed='true'] { color: #fffaf0; background: #f51f6d; box-shadow: 0 2px 3px rgb(90 40 10 / 0.4); }
.spi-tabs button:not([aria-pressed='true']):hover { background: rgb(90 40 10 / 0.12); }
.spi-tabs button:focus-visible { outline: 3px solid #43152f; outline-offset: -2px; }

.spi-body { flex: 1; overflow-y: auto; padding: 16px; border-radius: 10px; background: #fff3da; box-shadow: 0 2px 6px rgb(90 40 10 / 0.4); font-size: 15px; font-weight: 500; line-height: 1.45; scrollbar-width: thin; }
.spi-body h3 { margin-bottom: 2px; font-family: 'Lilita One', 'Arial Black', sans-serif; font-size: 20px; font-weight: 400; color: #d8145c; }
.spi-body b { font-weight: 800; color: #c40f52; }
.spi-body ul { display: grid; gap: 11px; padding-left: 18px; list-style: disc; }
.spi-body li::marker { color: #0b9488; }

.spi-pays { display: grid; grid-template-columns: repeat(auto-fill, minmax(122px, 1fr)); gap: 14px 10px; margin: 16px 0; }
.spi-pays > div { display: grid; grid-template-columns: 70px 1fr; align-items: center; justify-items: center; gap: 10px; }
.spi-pays dl { display: grid; width: 100%; grid-template-columns: auto 1fr; gap: 0 8px; font-variant-numeric: tabular-nums; line-height: 1.32; }
.spi-pays dt { color: #a06a52; }
.spi-pays dd { font-weight: 800; }

.spi-row { display: grid; grid-template-columns: 88px minmax(0, 1fr); align-items: center; gap: 14px; }
.spi-row > :first-child { justify-self: center; }
.spi-row + .spi-row { margin-top: 20px; }
.spi-lamps { display: flex; }
.spi-lamps > * { margin-inline: -8px; }
.spi-prizes { display: flex; flex-wrap: wrap; gap: 2px 16px; margin-top: 4px; font-variant-numeric: tabular-nums; }

.spi-lines { display: grid; grid-template-columns: repeat(auto-fill, minmax(76px, 1fr)); gap: 10px 8px; margin-top: 14px; }
.spi-lines > div { display: grid; grid-template-columns: 1fr 20px; align-items: center; gap: 4px; font-size: 12px; font-weight: 700; color: #a06a52; }
.spi-lines rect { fill: rgb(143 82 34 / 0.14); }
.spi-lines rect.on { fill: #ffc61a; }
.spi-lines path { fill: none; stroke: #f51f6d; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
@media (max-width: 480px) { .spi-row { grid-template-columns: 64px minmax(0, 1fr); gap: 12px; } .spi-row > :first-child { zoom: 0.76; } }
</style>
