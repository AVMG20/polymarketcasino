<script setup lang="ts">
// Trash Panda Heist rules and paytable, built from the live game constants so
// the numbers can't drift from shared/slots/trashpanda. The measured figures
// come from scripts/trashpanda-rtp.ts.
import type { TphPaySymbol } from '#shared/slots/trashpanda'
import {
    DIVE_BINS,
    DIVE_CASH,
    DIVE_DOGS,
    DIVE_KEY_SPINS,
    FS_AWARD,
    FS_MAX_SPINS,
    FS_RETRIGGER_SPINS,
    FS_TRIGGER,
    FS_WILD_MULTS,
    PAYTABLE,
    TPH_BUY_DIVE_COST,
    TPH_BUY_FREE_SPINS_COST,
    TPH_MAX_WIN_MULT,
    TPH_WAYS
} from '#shared/slots/trashpanda'
import InkDialog from '~/components/games/ink/InkDialog.vue'
import InkPic from '~/components/games/ink/InkPic.vue'
import { TPH_SYMBOLS } from '~/utils/slots/trashpanda-art'
import { TPH_STATS } from '~/utils/slots/trashpanda-stats'

defineProps<{ bet: number }>()

const open = defineModel<boolean>('open', { default: false })
const TABS = [['pays', 'Pays'], ['night', 'Night Heist'], ['dive', 'Dive'], ['rules', 'Rules']] as const
const tab = ref<typeof TABS[number][0]>('pays')
const SYMBOLS: TphPaySymbol[] = ['boss', 'gem', 'bag', 'cash', 'donut', 'pizza', 'apple', 'can', 'banana', 'fish']

const multOdds = computed(() => {
    const total = FS_WILD_MULTS.reduce((a, m) => a + m.weight, 0)
    return FS_WILD_MULTS.map(m => ({ mult: m.mult, pct: Math.round(m.weight / total * 100) }))
})

const cashRange = computed(() => {
    const values = DIVE_CASH.map(c => c.value)
    return { min: Math.min(...values), max: Math.max(...values) }
})

const pct = (v: number) => `${formatNumber(Math.round(v * 1000) / 10, false)}%`
</script>

<template>
  <InkDialog v-model:open="open" v-model:tab="tab" label="Pays and rules" tone="teal" :tabs="TABS">
    <template v-if="tab === 'pays'">
      <p>{{ formatNumber(TPH_WAYS, false) }} ways: the same loot on 3 or more reels in a row, from the left, in any row. Two of it on one reel doubles the ways. These are the wins per way at a bet of {{ formatNumber(bet) }}.</p>
      <table class="tp-table">
        <thead><tr><th><span class="sr-only">Loot</span></th><th v-for="n in 3" :key="n" scope="col">{{ n + 2 }} reels</th></tr></thead>
        <tbody>
          <tr v-for="symbol in SYMBOLS" :key="symbol">
            <th scope="row"><InkPic game="trashpanda" :name="symbol" :size="50" />{{ TPH_SYMBOLS[symbol].name }}</th>
            <td v-for="(pay, i) in PAYTABLE[symbol]" :key="i">{{ formatNumber(pay * bet) }}</td>
          </tr>
        </tbody>
      </table>
      <div class="tp-row"><InkPic game="trashpanda" name="wild" :size="84" /><p><b>Mask Wild</b> lands on reels 2 to 5 and counts as any loot that pays.</p></div>
    </template>

    <template v-else-if="tab === 'night'">
      <div class="tp-row"><InkPic game="trashpanda" name="safe" :size="84" /><p>{{ FS_TRIGGER }}, 4 or 5 <b>Safes</b> anywhere start the Night Heist with {{ FS_AWARD[3] }}, {{ FS_AWARD[4] }} or {{ FS_AWARD[5] }} free spins. That is about 1 in {{ TPH_STATS.freeSpinsOdds }} spins.</p></div>
      <p>Every Wild that lands gets a multiplier and <b>sticks</b> until the heist is over.</p>
      <ul class="tp-wilds"><li v-for="m in multOdds" :key="m.mult"><InkPic game="trashpanda" :name="`wild${m.mult}`" :size="66" />{{ m.pct }}%</li></ul>
      <p>The multipliers on a way are <b>added up</b>: through a ×2 and a ×3 Wild it pays ×5. A way without a Wild pays ×1.</p>
      <p>{{ FS_TRIGGER }} or more Safes during the heist give {{ FS_RETRIGGER_SPINS }} more spins, up to {{ FS_MAX_SPINS }} in total.</p>
    </template>

    <template v-else-if="tab === 'dive'">
      <div class="tp-row"><InkPic game="trashpanda" name="bin" :size="84" /><p>3 or more <b>Dumpsters</b> anywhere open {{ DIVE_BINS }} trash cans, about 1 in {{ TPH_STATS.diveOdds }} spins. Keep picking until a guard dog gets you, or only dogs are left.</p></div>
      <div class="tp-row"><InkPic game="trashpanda" name="coins" :size="70" /><p><b>Cash.</b> {{ cashRange.min }}× to {{ cashRange.max }}× your bet.</p></div>
      <div class="tp-row"><InkPic game="trashpanda" name="double" :size="70" /><p><b>Double.</b> Doubles the haul so far.</p></div>
      <div class="tp-row"><InkPic game="trashpanda" name="donut" :size="70" /><p><b>Donut.</b> The next dog eats it and you keep digging.</p></div>
      <div class="tp-row"><InkPic game="trashpanda" name="key" :size="70" /><p><b>Golden key.</b> {{ DIVE_KEY_SPINS }} Night Heist free spins after the dive.</p></div>
      <div class="tp-row"><InkPic game="trashpanda" name="dog" :size="70" /><p><b>Guard dog.</b> There are {{ DIVE_DOGS }}. One ends the dive, and you keep the haul.</p></div>
      <p>What comes out is decided before the reels stop: which can you pick makes no difference.</p>
    </template>

    <ul v-else class="tp-list">
      <li>RTP {{ pct(TPH_STATS.rtp) }}, plus 1% of every bet back in your cage as coins. {{ pct(TPH_STATS.baseRtp) }} comes from the reels, {{ pct(TPH_STATS.freeSpinsRtp) }} from the Night Heist and {{ pct(TPH_STATS.diveRtp) }} from the dive.</li>
      <li>Something wins in {{ pct(TPH_STATS.hitRate) }} of the spins. The game is volatile: {{ TPH_STATS.volatility }} out of 5.</li>
      <li><b>Buy the Night Heist</b> for {{ TPH_BUY_FREE_SPINS_COST }}× your bet (RTP {{ pct(TPH_STATS.buyFreeSpinsRtp) }}), or the <b>Dumpster Dive</b> for {{ formatNumber(TPH_BUY_DIVE_COST, false) }}× (RTP {{ pct(TPH_STATS.buyDiveRtp) }}).</li>
      <li>Reels, dive and free spins add up. A round pays at most {{ formatNumber(TPH_MAX_WIN_MULT, false) }}× your bet.</li>
      <li>Bets are paid from coins first, then chips. Wins pay chips.</li>
      <li>The server decides the whole round before the reels stop. Turbo and skipping only change how fast you see it.</li>
      <li>Space spins, stops the reels and skips. In the dive it picks cans for you.</li>
    </ul>
  </InkDialog>
</template>

<style scoped>
.tp-row { display: grid; grid-template-columns: 88px minmax(0, 1fr); align-items: center; justify-items: center; gap: 12px; }
.tp-row p { justify-self: start; }
.tp-table { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; }
.tp-table th, .tp-table td { padding: 2px 4px; text-align: right; white-space: nowrap; }
.tp-table thead th { font-size: 13.5px; font-weight: 600; color: #a9c9cc; }
.tp-table tbody th { display: flex; align-items: center; gap: 10px; font-weight: 600; text-align: left; }
.tp-table td { font: 17px 'Lilita One', system-ui, sans-serif; }
.tp-table tbody tr { border-top: 2px solid rgb(28 20 32 / 0.5); }
.tp-wilds { display: flex; flex-wrap: wrap; gap: 6px 14px; }
.tp-wilds li { display: grid; justify-items: center; font: 16px 'Lilita One', system-ui, sans-serif; }
.tp-list { display: grid; gap: 12px; padding-left: 20px; list-style: disc; }
.tp-list li::marker { color: #ffc531; }
@media (max-width: 480px) {
  .tp-table tbody th { gap: 6px; font-size: 13.5px; }
  .tp-table tbody th > :first-child { scale: 0.8; margin: -5px; }
  .tp-table td { font-size: 14.5px; }
}
</style>
