<script setup lang="ts">
import { XIcon } from 'lucide-vue-next'
import {
    PIG_BOMB_MULTS, PIG_BUY_COST, PIG_COIN_VALUES, PIG_JACKPOTS, PIG_MAX_WIN, PIG_MEGA_MULT, PIG_PAY_SYMBOLS, PIG_PAYS, PIG_ROW_COINS, PIG_WAYS,
    type PigPaySymbol
} from '#shared/slots/piggyriot'
import PrArt from './PrArt.vue'

/** The bank's own ledger: pays, pigs, tantrums and the small print. */
const props = defineProps<{ bet: number, rtp: number }>()
const open = defineModel<boolean>('open', { required: true })

const TABS = [['pays', 'Pays'], ['pigs', 'The pigs'], ['hold', 'Hold & spin'], ['rules', 'Rules']] as const
const tab = ref<typeof TABS[number][0]>('pays')
const NAMES: Record<PigPaySymbol, string> = { mallet: 'Mallet', vault: 'Vault', sack: 'Money bag', apple: 'Candy apple', ace: 'A', king: 'K', queen: 'Q', jack: 'J' }
const coins = (multiple: number) => formatNumber(multiple * props.bet)
const POWERS = [
    { pig: 'red', name: 'Boom', text: `Bombs multiply the coins around them by ${PIG_BOMB_MULTS.map(([m]) => `×${m}`).join(', ')}. A mega bomb multiplies the whole board ×${PIG_MEGA_MULT}.` },
    { pig: 'blue', name: 'Grow', text: `A fourth row opens at once, a fifth at ${PIG_ROW_COINS[5]} coins, a sixth at ${PIG_ROW_COINS[6]}. Every new row drops a gift coin, often a jackpot.` },
    { pig: 'gold', name: 'Greed', text: 'Piglets add up every coin on the board and stay (never each other), and coins get gilded a step up, all the way to MAJOR.' }
] as const
const PAIRS = [
    { pigs: ['red', 'blue'], name: 'Sky High', text: 'Every new row drops a bomb.' },
    { pigs: ['red', 'gold'], name: 'Smash & Grab', text: 'Piglets carry a fuse: they double their neighbours, then collect.' },
    { pigs: ['blue', 'gold'], name: 'Hog Heaven', text: 'Every new row drops a piglet.' },
    { pigs: ['red', 'blue', 'gold'], name: 'Piggy Riot', text: 'All of it at once.' }
] as const
const TANTRUMS = [
    { pig: 'red', name: 'Cannonball', text: 'jumps on the first three, four or five reels and flattens them into one giant symbol.' },
    { pig: 'blue', name: 'Huff & Puff', text: 'blows every letter off the reels; premium symbols drop in.' },
    { pig: 'gold', name: 'Stampede', text: 'sends piglets down a row. They leave wilds behind.' }
] as const

const panel = ref<HTMLElement>()
let back: HTMLElement | null = null
watch(open, async (value) => {
    if (value) {
        back = document.activeElement as HTMLElement | null
        await nextTick()
        panel.value?.focus()
    } else back?.focus?.()
})
</script>

<template>
  <Teleport to="body">
    <Transition name="pri">
      <div v-if="open" class="pri-scrim sd-scrim" @click.self="open = false" @keydown.esc.stop.prevent="open = false">
        <section ref="panel" class="pri" role="dialog" data-state="open" aria-modal="true" aria-label="Pays and rules" tabindex="-1">
          <header class="pri-head">
            <h2>Pays and rules</h2>
            <button type="button" aria-label="Close" @click="open = false"><XIcon class="size-5" /></button>
          </header>
          <nav class="pri-tabs">
            <button v-for="[id, label] in TABS" :key="id" type="button" :aria-pressed="tab === id" @click="tab = id">{{ label }}</button>
          </nav>

          <div class="pri-body">
            <template v-if="tab === 'pays'">
              <p>{{ PIG_WAYS }} ways: three or more of a symbol on touching reels from the left pay in every way they connect. Amounts are for one way at your bet of {{ formatNumber(bet) }}.</p>
              <div class="pri-pays">
                <div v-for="symbol in PIG_PAY_SYMBOLS" :key="symbol">
                  <PrArt :name="symbol" :size="58" />
                  <dl :aria-label="NAMES[symbol]">
                    <template v-for="(pay, i) in PIG_PAYS[symbol].toReversed()" :key="i"><dt>{{ 5 - i }}</dt><dd>{{ coins(pay) }}</dd></template>
                  </dl>
                </div>
              </div>
              <div class="pri-row"><PrArt name="wild" :size="64" /><p><b>Wild</b> stands for every paying symbol. It lands on the three middle reels.</p></div>
              <div class="pri-row"><PrArt name="red" :size="44" /><PrArt name="blue" :size="44" /><PrArt name="gold" :size="44" /><p><b>Coins</b> pay nothing on the reels. They fly into the pig of their colour.</p></div>
            </template>

            <template v-else-if="tab === 'pigs'">
              <p>Every coin has the same small chance to burst its pig, on every spin. How fat, cracked or nervous a pig looks is only decoration and changes nothing. When one bursts, each pig still whole has a 1 in 10 chance to panic and burst with it.</p>
              <div v-for="power in POWERS" :key="power.pig" class="pri-row"><PrArt :name="`${power.pig}-0`" :sheet="`pig-${power.pig}`" :size="74" /><p><b>{{ power.name }}.</b> {{ power.text }}</p></div>
              <h3>Together</h3>
              <div v-for="pair in PAIRS" :key="pair.name" class="pri-row"><span class="pri-pigs"><PrArt v-for="pig in pair.pigs" :key="pig" :name="pig" :size="34" /></span><p><b>{{ pair.name }}.</b> {{ pair.text }}</p></div>
              <h3>Tantrums</h3>
              <p>A spin with no win and no coin leaves the pigs hungry. Now and then one of them throws a tantrum, and a tantrum always ends in a win.</p>
              <div v-for="t in TANTRUMS" :key="t.pig" class="pri-row"><PrArt :name="`${t.pig}-0`" :sheet="`pig-${t.pig}`" :size="54" /><p><b>{{ t.name }}.</b> The {{ t.pig }} pig {{ t.text }}</p></div>
              <h3>Gold in the cracks</h3>
              <p>A smashed pig is glued back together with gold. The more often you smash it, the more gold it wears. Your browser remembers.</p>
            </template>

            <template v-else-if="tab === 'hold'">
              <p>The coins that burst the pig lock in place and the pig spills more. You get three respins; every coin that lands locks too and brings them back to three. When they run out, everything on the board pays.</p>
              <div class="pri-row"><PrArt name="money" :size="58" /><p><b>Money coins</b> hold {{ coins(PIG_COIN_VALUES[0]![0]) }} to {{ coins(PIG_COIN_VALUES.at(-1)![0]) }}.</p></div>
              <div class="pri-jackpots">
                <div v-for="kind in (['mini', 'minor', 'major'] as const)" :key="kind"><PrArt :name="kind" :size="66" /><b>{{ coins(PIG_JACKPOTS[kind]) }}</b></div>
                <div><span class="pri-grand">GRAND</span><b>{{ coins(PIG_JACKPOTS.grand) }}</b></div>
              </div>
              <p>Fill the whole board, every open row of it, for the <b>GRAND</b>. Bombs multiply jackpot coins and piglets too.</p>
              <div class="pri-row"><PrArt name="bomb" :size="54" /><PrArt name="mega" :size="54" /><PrArt name="piglet" :size="54" /><p>Bombs, mega bombs and piglets only land while their pig is in the round.</p></div>
              <h3>Encore</h3>
              <p>When the respins run out, a pig that is still whole can jump off the shelf to save the round: it bursts, spills coins, adds its power and brings three fresh respins.</p>
            </template>

            <template v-else>
              <ul>
                <li>Return to player {{ formatFixed(rtp * 100, 1) }}% for spins, and between 97% and 98,5% for every bought smash, plus 1% of every bet back in your cage as coins.</li>
                <li>A bought smash bursts the pig you pick for sure: {{ PIG_BUY_COST.red }}× the bet for red, {{ PIG_BUY_COST.blue }}× for blue, {{ PIG_BUY_COST.gold }}× for gold, {{ PIG_BUY_COST.riot }}× for all three. The others can still panic.</li>
                <li>A round pays at most {{ formatNumber(PIG_MAX_WIN, false) }}× the bet.</li>
                <li>Wins pay chips. Bets take coins first, then chips.</li>
                <li>The server draws the whole round before the reels stop. The show only plays it back.</li>
                <li>Space spins. Press it again to stop the reels or hurry the show along.</li>
              </ul>
            </template>
          </div>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.pri-scrim {
  position: fixed;
  inset: 0;
  z-index: 80;
  display: grid;
  place-items: center;
  padding: 12px;
  background: rgb(38 6 18 / 0.66);
}

.pri {
  display: flex;
  width: min(100%, 620px);
  height: min(760px, calc(100dvh - 24px));
  flex-direction: column;
  overflow: hidden;
  border: 26px solid transparent;
  border-image: url('/slots/piggyriot/deck.webp') 100 fill / 26px stretch;
  color: #4a0f1c;
  font-family: 'Bricolage Grotesque', system-ui, sans-serif;
  outline: none;
}

.pri-head { display: flex; align-items: center; justify-content: space-between; padding: 0 2px 8px; }
.pri-head h2 { font-family: 'Alfa Slab One', Georgia, serif; font-size: 23px; }
.pri-head button { display: grid; width: 44px; height: 44px; margin: -8px -8px -8px 0; place-items: center; border-radius: 50%; }
.pri-head button:hover { background: rgb(74 15 28 / 0.1); }

.pri-tabs { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 4px; padding-bottom: 10px; }
.pri-tabs button { min-height: 44px; border-radius: 12px; font-size: 14px; font-weight: 800; line-height: 1.05; }
.pri-tabs button[aria-pressed='true'] { color: #fff6e6; background: #c01a35; }
.pri-tabs button:not([aria-pressed='true']):hover { background: rgb(74 15 28 / 0.1); }
.pri button:focus-visible { outline: 3px solid #c01a35; outline-offset: 2px; }

.pri-body { flex: 1; overflow-y: auto; padding: 14px; border-radius: 14px; background: #fff3e0; box-shadow: inset 0 2px 8px rgb(120 40 30 / 0.28); font-size: 15px; font-weight: 500; line-height: 1.45; scrollbar-width: thin; }
.pri-body h3 { margin: 18px 0 6px; font-family: 'Alfa Slab One', Georgia, serif; font-size: 18px; font-weight: 400; color: #b0102c; }
.pri-body b { font-weight: 800; color: #b0102c; }
.pri-body ul { display: grid; gap: 10px; padding-left: 18px; list-style: disc; }

.pri-pays { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 12px 10px; margin: 14px 0; }
.pri-pays > div { display: flex; align-items: center; gap: 10px; }
.pri-pays dl { display: grid; grid-template-columns: auto 1fr; gap: 0 8px; font-variant-numeric: tabular-nums; line-height: 1.3; }
.pri-pays dt { color: #a8685c; }
.pri-pays dd { font-weight: 800; }

.pri-row { display: flex; align-items: center; gap: 12px; margin-top: 12px; }
.pri-pigs { display: flex; width: 108px; flex: none; gap: 2px; }
.pri-jackpots { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; margin: 16px 0; text-align: center; }
.pri-jackpots > div { display: grid; justify-items: center; align-content: end; gap: 4px; }
.pri-grand { display: grid; width: 100%; height: 40px; place-items: center; border-radius: 20px; font-family: 'Alfa Slab One', Georgia, serif; font-size: 14px; color: #ffd873; background: #2b1118; box-shadow: 0 0 0 3px #e2a13a; }

.pri-enter-active, .pri-leave-active { transition: opacity 0.18s; }
.pri-enter-active .pri { transition: transform 0.3s cubic-bezier(0.2, 1.3, 0.4, 1); }
.pri-enter-from, .pri-leave-to { opacity: 0; }
.pri-enter-from .pri { transform: translateY(24px) scale(0.96); }
</style>
