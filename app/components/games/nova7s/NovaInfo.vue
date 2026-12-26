<script setup lang="ts">
// Paytable and rules, with the drums themselves: every stop is as likely as the next.
import SlotDialog from '~/components/slots/SlotDialog.vue'
import {
    NOVA_JACKPOT,
    NOVA_MAX_WIN,
    NOVA_MELTDOWN,
    NOVA_NUDGE_CHANCE,
    NOVA_PAYS,
    NOVA_SPINS,
    NOVA_SPINS_COST,
    NOVA_STRIPS,
    NOVA_WHEEL_COST,
    type NovaPayKind,
    type NovaSymbol
} from '#shared/slots/nova7s'
import { formatCoins, payFor } from '#shared/money'
import type { SlotTheme } from '~/utils/slots/slot-controls'

const props = defineProps<{ theme: SlotTheme, rtp: number, bet: number }>()
const open = defineModel<boolean>('open', { default: false })

/** symbols.webp, four to a row. */
const SHEET: readonly NovaSymbol[] = ['cherry', 'bar1', 'bar2', 'bar3', 'bell', 'seven', 'blaze', 'nova2', 'nova3', 'nova5', 'nova10', 'bonus']
const art = (symbol: NovaSymbol) => {
    const i = SHEET.indexOf(symbol)
    return { backgroundPosition: `${(i % 4) / 3 * 100}% ${Math.floor(i / 4) / 2 * 100}%` }
}

const ROWS: { kind: NovaPayKind, symbols: NovaSymbol[], note?: string }[] = [
    { kind: 'blaze3', symbols: ['blaze', 'blaze', 'blaze'] },
    { kind: 'seven3', symbols: ['seven', 'seven', 'seven'] },
    { kind: 'bell3', symbols: ['bell', 'bell', 'bell'] },
    { kind: 'sevens', symbols: ['seven', 'blaze', 'seven'], note: 'Any sevens' },
    { kind: 'bar33', symbols: ['bar3', 'bar3', 'bar3'] },
    { kind: 'cherry3', symbols: ['cherry', 'cherry', 'cherry'] },
    { kind: 'bar23', symbols: ['bar2', 'bar2', 'bar2'] },
    { kind: 'bar13', symbols: ['bar1', 'bar1', 'bar1'] },
    { kind: 'bars', symbols: ['bar1', 'bar3', 'bar2'], note: 'Any bars' },
    { kind: 'cherry2', symbols: ['cherry', 'cherry'], note: 'Any two' },
    { kind: 'cherry1', symbols: ['cherry'], note: 'Any one' }
]
const NOVAS: NovaSymbol[] = ['nova2', 'nova3', 'nova5', 'nova10']
const showStrips = ref(false)
const rtpText = computed(() => `${formatNumber(Math.round(props.rtp * 1000) / 10, false)}%`)
</script>

<template>
  <SlotDialog v-model:open="open" :theme="theme" title="Paytable">
    <p class="ni-lead">One payline. Pays are × your bet of {{ formatCoins(bet) }}.</p>
    <ul class="ni-pays">
      <li v-for="row in ROWS" :key="row.kind">
        <span class="ni-line"><i v-for="(symbol, i) in row.symbols" :key="i" class="ni-sym" :style="art(symbol)" /></span>
        <span class="ni-note">{{ row.note }}</span>
        <b :title="formatCoins(payFor(bet, NOVA_PAYS[row.kind]))">{{ formatNumber(NOVA_PAYS[row.kind], false) }}×</b>
      </li>
    </ul>

    <section>
      <h3>Novas</h3>
      <span class="ni-line ni-line--big"><i v-for="symbol in NOVAS" :key="symbol" class="ni-sym" :style="art(symbol)" /></span>
      <p>A Nova stands in for every symbol but the bonus and multiplies the line. Two Novas multiply each other: ×5 and ×10 make ×50. A Nova alone still pays as a cherry.</p>
    </section>
    <section>
      <h3>Nudge</h3>
      <p>A Nova that stops one away from the payline has a {{ Math.round(NOVA_NUDGE_CHANCE * 100) }}% chance to step onto it.</p>
    </section>
    <section>
      <h3>Aftershock</h3>
      <p>Two cherries, or a Nova with a partner, lock in place. The third reel spins once more, and the line can only get better.</p>
    </section>
    <section>
      <h3>Supernova wheel</h3>
      <span class="ni-line ni-line--big"><i class="ni-sym" :style="art('bonus')" /></span>
      <p>The bonus on reel 3 takes you up to the wheel. Numbers pay × your bet. ×2 doubles every prize after it, Nova Spins included. +1 gives another spin. Arrows move you a ring inwards, where the prizes grow; the inner ring holds the Supernova, {{ formatNumber(NOVA_JACKPOT, false) }}×.</p>
    </section>
    <section>
      <h3>Nova Spins</h3>
      <p>{{ NOVA_SPINS }} free pulls on drums loaded with Novas, and every Nova next to the line steps in. {{ NOVA_MELTDOWN }} Novas on the line melt the core: one extra pull with a ×10 welded to the middle reel.</p>
    </section>
    <section>
      <h3>What you see is the maths</h3>
      <p>Every stop on a reel is equally likely, and so is every wedge on a ring. There are no hidden odds. Here are the drums.</p>
      <button type="button" class="ni-toggle" :aria-expanded="showStrips" @click="showStrips = !showStrips">{{ showStrips ? 'Hide the drums' : 'Show the drums' }}</button>
      <div v-if="showStrips" class="ni-strips">
        <ol v-for="(strip, reel) in NOVA_STRIPS" :key="reel" :aria-label="`Reel ${reel + 1}`">
          <li v-for="(symbol, stop) in strip" :key="stop"><i v-if="symbol !== 'blank'" class="ni-sym" :style="art(symbol)" /></li>
        </ol>
      </div>
    </section>
    <section>
      <h3>Buy a feature</h3>
      <p>The wheel costs {{ NOVA_WHEEL_COST }}× your bet, {{ NOVA_SPINS }} Nova Spins cost {{ NOVA_SPINS_COST }}×.</p>
    </section>
    <p class="ni-foot">RTP {{ rtpText }} for pulls and for both features, plus 1% of every bet back in your cage as coins. A round pays at most {{ formatNumber(NOVA_MAX_WIN, false) }}× your bet. Pull the lever, press the button or hit Space.</p>
  </SlotDialog>
</template>

<style scoped>
.ni-lead { margin: 0 0 10px; font-size: 13px; color: var(--sc-muted); }
.ni-pays { display: grid; gap: 4px; margin: 0 0 18px; padding: 0; list-style: none; }
.ni-pays li {
  display: grid;
  grid-template-columns: 152px minmax(0, 1fr) auto;
  align-items: center;
  padding: 3px 12px 3px 4px;
  border-radius: 9px;
  background: linear-gradient(90deg, #f3e2bf 0 156px, rgb(255 214 170 / 0.08) 156px);
}
.ni-pays b { font-family: var(--sc-number-font); font-size: 18px; font-weight: 400; color: var(--sc-win); }
.ni-line { display: flex; }
.ni-sym { width: 48px; height: 36px; background: url('/slots/nova7s/symbols.webp') 0 0 / 400% 300%; }
.ni-line--big .ni-sym { width: 80px; height: 60px; }
.ni-note { padding-left: 16px; font-size: 12px; color: var(--sc-muted); }
section { margin-bottom: 16px; }
h3 { margin: 0 0 4px; font-family: var(--sc-number-font); font-size: 15px; font-weight: 400; color: var(--sc-accent); }
section p { margin: 0; font-size: 14px; line-height: 1.5; }
.ni-toggle { height: 44px; margin-top: 8px; padding: 0 16px; border-radius: 10px; font-size: 14px; font-weight: 700; background: var(--sc-control); }
.ni-toggle:focus-visible { outline: 2px solid var(--sc-accent); outline-offset: 2px; }
.ni-strips { display: grid; max-height: 300px; margin-top: 8px; grid-template-columns: repeat(3, 1fr); gap: 6px; overflow-y: auto; }
.ni-strips ol { margin: 0; padding: 4px 0; border-radius: 6px; list-style: none; background: #f3e2bf; }
.ni-strips li { display: grid; height: 38px; place-items: center; }
.ni-foot { margin: 0; font-size: 12px; line-height: 1.5; color: var(--sc-muted); }
</style>
