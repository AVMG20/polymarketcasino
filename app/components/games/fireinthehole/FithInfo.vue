<script setup lang="ts">
// What pays, how the dig works, what the Glitterdeep does: every number straight from the rules.
import { XIcon } from 'lucide-vue-next'
import { findGame } from '#shared/games/registry'
import {
    FITH_BONUS_SPINS, FITH_BUY_COST, FITH_GEMS, FITH_LANTERN_SPINS, FITH_LANTERNS, FITH_MAX_WIN, FITH_MIN_CLUSTER, FITH_PAYS, FITH_SIZES
} from '#shared/slots/fireinthehole'
import FithArt from '~/components/games/fireinthehole/FithArt.vue'

const props = defineProps<{ bet: number }>()
const open = defineModel<boolean>('open', { default: false })

const TABS = [['pays', 'Pays'], ['dig', 'The dig'], ['deep', 'Glitterdeep'], ['rules', 'Rules']] as const
const tab = ref<typeof TABS[number][0]>('pays')
const NAMES = { quartz: 'Quartz', amethyst: 'Amethyst', sapphire: 'Sapphire', emerald: 'Emerald', ruby: 'Ruby' }
const gems = FITH_GEMS.toReversed()
const sizes = FITH_SIZES.map((size, i) => {
    const next = FITH_SIZES[i + 1]
    return next === undefined ? `${size}+` : next - size > 1 ? `${size}-${next - 1}` : String(size)
})
const rtp = `${formatNumber((findGame('fireinthehole')?.rtp ?? 0) * 100, false)}%`
const FINDS = [
    { art: 'sym-coin', name: 'Coin', text: 'Lands with a value and stays for the rest of the bonus.' },
    { art: 'sym-pickaxe', name: 'Pickaxe', text: 'Adds its value to every coin.' },
    { art: 'sym-double', name: 'Blasting crystal', text: 'Doubles every coin.' },
    { art: 'sym-dynamite', name: 'Dynamite', text: 'Opens a deeper row with coins in it, and gives one more spin.' },
    { art: 'sym-cart', name: 'Cart', text: 'Takes what all coins together are worth to the vault. The coins stay, so the next cart takes it all again.' }
]

const panel = ref<HTMLElement>()
let back: HTMLElement | null = null
watch(open, async (is) => {
    if (!is) return back?.focus()
    back = document.activeElement as HTMLElement | null
    await nextTick()
    panel.value?.focus()
})
function onTab(event: KeyboardEvent) {
    const all = [...panel.value?.querySelectorAll<HTMLElement>('button') ?? []]
    const [first, last] = [all[0], all.at(-1)]
    const edge = event.shiftKey ? first : last
    if (document.activeElement !== edge && !(event.shiftKey && document.activeElement === panel.value)) return
    event.preventDefault()
    ;(event.shiftKey ? last : first)?.focus()
}
</script>

<template>
  <Teleport to="body">
    <Transition name="fi">
      <div v-if="open" class="fi" @click.self="open = false" @keydown.esc="open = false" @keydown.tab="onTab">
        <section ref="panel" class="fi-panel" role="dialog" aria-modal="true" aria-label="Pays and rules" tabindex="-1">
          <button type="button" class="fi-close" aria-label="Close" @click="open = false"><XIcon class="size-5" /></button>
          <nav class="fi-tabs">
            <button v-for="[id, label] in TABS" :key="id" type="button" :class="{ 'is-on': tab === id }" @click="tab = id">{{ label }}</button>
          </nav>

          <div class="fi-body">
            <template v-if="tab === 'pays'">
              <p>{{ FITH_MIN_CLUSTER }} or more of the same gem, touching up, down, left or right. These are the wins at a bet of {{ formatNumber(props.bet) }}, times the multiplier on the sign.</p>
              <div class="fi-table">
                <table>
                  <thead><tr><th><span class="sr-only">Gem</span></th><th v-for="size in sizes" :key="size" scope="col">{{ size }}</th></tr></thead>
                  <tbody>
                    <tr v-for="gem in gems" :key="gem">
                      <th scope="row"><FithArt :name="`sym-${gem}`" :size="42" /><span class="sr-only">{{ NAMES[gem] }}</span></th>
                      <td v-for="(pay, i) in FITH_PAYS[gem]" :key="i">{{ formatNumber(pay * props.bet) }}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <div class="fi-row"><FithArt name="sym-dynamite" :size="62" /><p><b>Dynamite</b> counts as any gem, for every cluster it touches.</p></div>
              <div class="fi-row"><FithArt name="sym-coin" :size="58" /><p><b>Gold coins</b> sit in the closed rock. They pay what they say, as soon as their row opens.</p></div>
              <div class="fi-row"><FithArt name="sym-lantern" :size="62" /><p><b>Lanterns</b> survive every blast. {{ FITH_LANTERNS }} or more of them once the shaft is quiet lead to the Glitterdeep.</p></div>
            </template>

            <template v-else-if="tab === 'dig'">
              <ol>
                <li><b>Clusters pay.</b> Then every stick of dynamite in the shaft goes off, in a cluster or not. It clears the 8 spots around it and sets off other dynamite.</li>
                <li><b>Rock opens.</b> Each stick on the lowest open row blows the row below it open. Row four hides 1 or 2 coins, row five 2 or 3. Row six is six coins, and the best ones.</li>
                <li><b>Everything drops,</b> the multiplier goes up by one, and it starts again until nothing happens.</li>
              </ol>
              <div class="fi-row is-wide"><FithArt name="bird-cheer" sheet="cinder" :size="104" /><p><b>Cinder</b> was hired to smell gas. Now and then, on a spin that finds nothing, she shouts “Fire in the hole!” and throws in two or three sticks. At least two rows open.</p></div>
            </template>

            <template v-else-if="tab === 'deep'">
              <p>{{ FITH_LANTERNS }} lanterns give {{ FITH_BONUS_SPINS }} spins, every extra lantern {{ FITH_LANTERN_SPINS }} more. Every lantern turns into a coin, and the rows you dug open stay open.</p>
              <div v-for="find in FINDS" :key="find.name" class="fi-row"><FithArt :name="find.art" :size="54" /><p><b>{{ find.name }}.</b> {{ find.text }}</p></div>
              <p>After the last spin one more cart takes everything. The bonus pays what is in the vault.</p>
            </template>

            <template v-else>
              <ul>
                <li>RTP {{ rtp }} for spins and about the same for both buys, plus 1% of every bet back in your cage as coins. About two thirds of it comes from normal spins.</li>
                <li><b>Full dig</b>, {{ FITH_BUY_COST.dig }}× your bet: a spin with three sticks on the lowest row, so all six rows open. <b>The Glitterdeep</b>, {{ FITH_BUY_COST.bonus }}× your bet: the bonus with three lanterns, from three rows.</li>
                <li>A round pays at most {{ formatNumber(FITH_MAX_WIN, false) }}× your bet.</li>
                <li>Bets are paid from coins first, then chips. Wins pay chips.</li>
                <li>The server decides the whole round before the gems land. Turbo and skipping only change how fast you see it.</li>
                <li>Space spins, hurries and skips.</li>
              </ul>
            </template>
          </div>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.fi { position: fixed; inset: 0; z-index: 80; display: grid; place-items: center; padding: 12px; background: rgb(12 5 2 / 0.76); font-family: 'Bricolage Grotesque', system-ui, sans-serif; color: #ffeed4; }
.fi-panel {
  position: relative;
  display: flex;
  flex-direction: column;
  width: min(100%, 660px);
  height: min(700px, calc(100dvh - 24px));
  overflow: hidden;
  border-radius: 12px;
  background: linear-gradient(#3a2011, #24130a);
  box-shadow: 0 0 0 3px #a8733a, 0 0 0 7px #21120a, 0 30px 90px rgb(0 0 0 / 0.7);
  outline: none;
}
.fi-close { position: absolute; top: 6px; right: 6px; z-index: 1; display: grid; width: 44px; height: 44px; place-items: center; border-radius: 10px; color: #ffd796; }
.fi-close:hover { background: rgb(255 200 120 / 0.14); }
.fi-tabs { display: grid; grid-template-columns: repeat(4, auto); justify-content: start; gap: 2px; padding: 6px 54px 0 10px; border-bottom: 2px solid #6d4322; }
.fi-tabs button { min-height: 46px; margin-bottom: -2px; padding: 0 12px; border-bottom: 4px solid transparent; font: 17px 'Lilita One', system-ui, sans-serif; color: #c99a6b; }
.fi-tabs button.is-on { border-color: #ff8a2a; color: #ffe3b0; }
.fi button:focus-visible { outline: 2px solid #ffd796; outline-offset: -3px; }
.fi-body { display: grid; flex: 1; align-content: start; gap: 14px; overflow-y: auto; padding: 18px 20px 24px; font-size: 15px; line-height: 1.5; }
.fi-body p, .fi-body li { text-wrap: pretty; }
.fi-body b { color: #ffcf6b; }
.fi-row { display: grid; grid-template-columns: 76px minmax(0, 1fr); align-items: center; justify-items: start; gap: 12px; }
.fi-row.is-wide { grid-template-columns: 110px minmax(0, 1fr); }
.fi-row > :first-child { justify-self: center; }
.fi-table { overflow-x: auto; margin: 0 -6px; }
.fi table { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; }
.fi th, .fi td { padding: 5px 4px; text-align: right; white-space: nowrap; }
.fi thead th { font-weight: 600; font-size: 13.5px; color: #d9a97a; }
.fi tbody th { width: 52px; }
.fi td { font: 16px 'Lilita One', system-ui, sans-serif; }
.fi tbody tr { border-top: 1px solid rgb(255 200 130 / 0.14); }
.fi ol, .fi ul { display: grid; gap: 12px; padding-left: 20px; list-style: decimal; }
.fi ul { list-style: disc; }
.fi li::marker { color: #ff9a3c; font-weight: 700; }

.fi-enter-active, .fi-leave-active { transition: opacity 0.18s; }
.fi-enter-active .fi-panel { transition: transform 0.28s cubic-bezier(0.2, 1.2, 0.4, 1); }
.fi-enter-from, .fi-leave-to { opacity: 0; }
.fi-enter-from .fi-panel { transform: translateY(24px); }

@media (max-width: 480px) {
  .fi-tabs { padding: 4px 46px 0 4px; }
  .fi-tabs button { padding: 0 8px; font-size: 15px; }
  .fi-body { padding: 14px 14px 20px; }
  .fi th, .fi td { padding: 5px 2px; }
  .fi td { font-size: 13.5px; }
  .fi thead th { font-size: 12px; }
  .fi tbody th { width: 42px; }
}
@media (prefers-reduced-motion: reduce) {
  .fi-enter-active .fi-panel { transition: none; }
}
</style>
