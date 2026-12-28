<script setup lang="ts">
// How it plays and what it pays. Every number comes from the rules, so this can't drift from them.
import { candyMadnessStake, CM_BONUS_HUNT_COST, CM_BUY_FREESPINS_COST, CM_COLS, CM_FREE_SPINS, CM_MAX_WIN_MULT, CM_MIN_CLUSTER, CM_MULT_CAP, CM_MULT_START, CM_ROWS, CM_SCATTER_TRIGGER, type CandySymbol } from '#shared/games/candymadness'
import { findGame } from '#shared/games/registry'
import CandyDialog from '~/components/games/candymadness/CandyDialog.vue'
import CandyPic from '~/components/games/candymadness/CandyPic.vue'
import { CANDY_BONUS_ODDS, CANDY_HUNT_BONUS_ODDS, CANDY_PAY_SIZES, candyPaytable, formatPayMult } from '~/utils/slots/candymadness-ui'

const props = defineProps<{ bet: number }>()
const open = defineModel<boolean>('open', { default: false })

const TABS = [['play', 'How it plays'], ['pays', 'What it pays']] as const
const tab = ref<typeof TABS[number][0]>('play')
const NAMES: Record<Exclude<CandySymbol, 'scatter'>, string> = { grape: 'Grape', blue: 'Blueberry ring', banana: 'Lemon star', green: 'Apple jelly', orange: 'Orange slice', red: 'Heart' }
const rows = candyPaytable()
const rtp = `${formatNumber((findGame('candymadness')?.rtp ?? 0) * 100, false)}%`
</script>

<template>
  <CandyDialog v-model:open="open" v-model:tab="tab" label="Candy Madness" :tabs="TABS" wide>
    <template v-if="tab === 'play'">
      <section class="cr">
        <span class="cr-art"><CandyPic v-for="n in 4" :key="n" name="grape" :size="40" /></span>
        <div><h3>Feed Gob</h3><p>His mouth holds {{ CM_COLS }}×{{ CM_ROWS }} sweets. <b>{{ CM_MIN_CLUSTER }} or more</b> of the same, touching up, down, left or right, pop and pay. What was above falls down, new sweets drop in, and that goes on until nothing matches.</p></div>
      </section>
      <section class="cr">
        <span class="cr-art is-pile"><i v-for="(color, i) in ['#c9d0ea', '#8f9bd2', '#4f59a5']" :key="color" :style="{ background: color }">×{{ [2, 16, 256][i] }}</i></span>
        <div><h3>Spots that double</h3><p>Every square a sweet pops on becomes a <b>×{{ CM_MULT_START }}</b> spot. Win on it again and it <b>multiplies that win</b>, then doubles, up to <b>×{{ formatNumber(CM_MULT_CAP, false) }}</b>. A win on several spots gets them <b>added up</b>.</p></div>
      </section>
      <section class="cr">
        <span class="cr-art is-jar"><CandyPic sheet="props" name="jar" :size="92" /></span>
        <div><h3>The jar</h3><p>It shows what all spots on the board <b>add up</b> to now. Only the spots under a win count for that win.</p></div>
      </section>
      <section class="cr is-rush">
        <span class="cr-art"><CandyPic name="scatter" :size="96" /></span>
        <div><h3>Sugar Rush</h3><p><b>{{ CM_SCATTER_TRIGGER }} lollipops</b> on the first drop, anywhere, give <b>{{ CM_FREE_SPINS }} free spins</b> (about 1 in {{ formatNumber(CANDY_BONUS_ODDS, false) }} spins). The spots of the spin that won them <b>come along</b>, stay from spin to spin and keep doubling, so the last spins can pay far more than the first.</p></div>
      </section>
      <section class="cr is-plain">
        <h3>The sweet shop</h3>
        <p><b>Sugar Rush</b> costs {{ formatNumber(CM_BUY_FREESPINS_COST, false) }}× your bet ({{ formatNumber(candyMadnessStake(props.bet, 'buyFreeSpins')) }} now) and starts the free spins at once.</p>
        <p><b>Bonus Hunter</b> makes a spin cost {{ formatNumber(CM_BONUS_HUNT_COST, false) }}× your bet ({{ formatNumber(candyMadnessStake(props.bet, 'bonusHunt')) }} now). It always drops at least one lollipop, and the rush comes about 1 in {{ formatNumber(CANDY_HUNT_BONUS_ODDS, false) }} spins.</p>
      </section>
      <dl class="cr-facts">
        <div><dt>Returns</dt><dd>{{ rtp }}</dd></div>
        <div><dt>Most a round pays</dt><dd>{{ formatNumber(CM_MAX_WIN_MULT, false) }}× bet</dd></div>
        <div><dt>Space</dt><dd>spins and skips</dd></div>
      </dl>
    </template>
    <template v-else>
      <p>What one cluster pays, in × your bet, by its size, before the spots under it.</p>
      <div class="cr-table">
        <table>
          <thead><tr><th><span class="sr-only">Sweet</span></th><th v-for="(n, i) in CANDY_PAY_SIZES" :key="n" scope="col">{{ n }}{{ i === CANDY_PAY_SIZES.length - 1 ? '+' : '' }}</th></tr></thead>
          <tbody>
            <tr v-for="row in rows" :key="row.sym">
              <th scope="row"><CandyPic :name="row.sym" :size="42" /><span class="sr-only">{{ NAMES[row.sym] }}</span></th>
              <td v-for="(pay, i) in row.pays" :key="i">{{ formatPayMult(pay) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p>A cluster of 7, 9, 11, 13 or 14 pays at least what the size before it does. At a bet of {{ formatNumber(props.bet) }}, 15 hearts pay {{ formatNumber(props.bet * rows[0]!.pays.at(-1)!) }}, and spots of ×100 under them make that {{ formatNumber(props.bet * rows[0]!.pays.at(-1)! * 100) }}.</p>
    </template>
  </CandyDialog>
</template>

<style scoped>
.cr { display: grid; grid-template-columns: 104px minmax(0, 1fr); align-items: center; gap: 14px; }
.cr h3 { font: 21px/1.2 var(--fat); color: #d3126b; }
.cr.is-rush { padding: 12px 16px 12px 8px; border-radius: 24px; background: linear-gradient(135deg, #7a1fd0, #d81c9a); color: #ffe9fb; }
.cr.is-rush :is(h3, b) { color: #fff; }
.cr.is-plain { grid-template-columns: minmax(0, 1fr); gap: 8px; padding: 14px 18px; border-radius: 24px; background: #ffe2bb; }
.cr-art { display: grid; grid-template-columns: auto auto; place-content: center; place-items: center; gap: 2px 6px; }
.cr-art.is-pile { grid-template-columns: repeat(2, 44px); gap: 6px; }
.cr-art.is-pile i { display: grid; width: 44px; height: 38px; place-items: center; border-radius: 10px; font: 15px/1 var(--fat); color: #fff; }
.cr-art.is-pile i:first-child { color: #4a5296; }
.cr-art.is-pile i:last-child { grid-column: 1 / -1; }
.cr-art.is-jar { filter: drop-shadow(0 0 1.5px #8a5a3a); }
.cr-facts { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; text-align: center; }
.cr-facts dt { font-size: 13px; }
.cr-facts dd { font: 18px/1.2 var(--fat); color: #d3126b; }
.cr-table { overflow-x: auto; border-radius: 20px; background: #ffe2bb; }
.cr-table table { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; }
.cr-table thead th { padding: 10px 8px 6px; font: 17px/1 var(--fat); color: #d3126b; text-align: right; }
.cr-table tbody th { width: 58px; padding: 5px 4px 5px 12px; }
.cr-table tbody tr:nth-child(odd) { background: rgb(255 255 255 / 0.5); }
.cr-table td { padding: 5px 10px 5px 4px; font-size: 14.5px; font-weight: 500; text-align: right; white-space: nowrap; }
@media (max-width: 480px) { .cr { grid-template-columns: 78px minmax(0, 1fr); gap: 10px; } .cr-art { scale: 0.8; } .cr-table td, .cr-table thead th { padding: 5px 5px 5px 0; font-size: 12px; } .cr-table thead th { font-size: 15px; } .cr-table tbody th { width: 40px; padding: 4px 0 4px 5px; } .cr-table :deep(.cp) { scale: 0.86; margin: -3px; } .cr-facts dd { font-size: 15px; } }
</style>
