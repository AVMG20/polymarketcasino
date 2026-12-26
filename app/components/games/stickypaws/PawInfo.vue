<script setup lang="ts">
// What pays, what the prints and the flashlight do, both features: every number straight from the rules.
import { findGame } from '#shared/games/registry'
import { SP_BUY_COST, SP_EXTRA, SP_MAX_WIN, SP_MIN_CLUSTER, SP_PAY_SYMBOLS, SP_PAYS, SP_SIRENS, SP_SIZES, SP_SPINS } from '#shared/slots/stickypaws'
import InkDialog from '~/components/games/ink/InkDialog.vue'
import InkPic from '~/components/games/ink/InkPic.vue'

const props = defineProps<{ bet: number }>()
const open = defineModel<boolean>('open', { default: false })

const TABS = [['pays', 'Pays'], ['light', 'Paw prints'], ['spins', 'Free spins'], ['rules', 'Rules']] as const
const tab = ref<typeof TABS[number][0]>('pays')
const NAMES = { milk: 'Milk', sneaker: 'Sneaker', sock: 'Lonely sock', cheese: 'Cheese', popsicle: 'Popsicle', burger: 'Burger', watch: 'Gold watch', pearls: 'Pearls' }
const symbols = SP_PAY_SYMBOLS.toReversed()
const sizes = SP_SIZES.map((size, i) => {
    const next = SP_SIZES[i + 1]
    return next === undefined ? `${size}+` : next - size > 1 ? `${size}-${next - 1}` : String(size)
})
const rtp = `${formatNumber((findGame('stickypaws')?.rtp ?? 0) * 100, false)}%`
</script>

<template>
  <InkDialog v-model:open="open" v-model:tab="tab" label="Pays and rules" :tabs="TABS">
    <template v-if="tab === 'pays'">
      <p>{{ SP_MIN_CLUSTER }} or more of the same loot, touching up, down, left or right. These are the wins at a bet of {{ formatNumber(props.bet) }}.</p>
      <div class="pi-table">
        <table>
          <thead><tr><th><span class="sr-only">Loot</span></th><th v-for="size in sizes" :key="size" scope="col">{{ size }}</th></tr></thead>
          <tbody>
            <tr v-for="symbol in symbols" :key="symbol">
              <th scope="row"><InkPic game="stickypaws" :name="symbol" :size="50" /><span class="sr-only">{{ NAMES[symbol] }}</span></th>
              <td v-for="(pay, i) in SP_PAYS[symbol]" :key="i">{{ formatNumber(pay * props.bet) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div class="pi-row"><InkPic game="stickypaws" name="wild" :size="84" /><p><b>Wild</b> counts as any loot, for every cluster it touches.</p></div>
    </template>

    <template v-else-if="tab === 'light'">
      <p>Every spot he steals from gets a sticky paw print. Win on the same spot again and it turns from bronze to silver, and then to gold.</p>
      <div class="pi-prints"><InkPic v-for="tier in 3" :key="tier" game="stickypaws" :name="`print-${tier}`" :size="72" /></div>
      <div class="pi-row"><InkPic game="stickypaws" name="torch" :size="84" /><p><b>Flashlight.</b> With one on the board when nothing wins any more, every print lights up and shows what is under it.</p></div>
      <div class="pi-row"><InkPic game="stickypaws" name="coin-3" :size="76" /><p><b>Coins</b> pay what they say. Silver prints hide better ones than bronze, gold prints the best.</p></div>
      <div class="pi-row"><InkPic game="stickypaws" name="honey" :size="84" /><p><b>Honey</b> runs over the 8 spots around it and multiplies what lies there by ×2 to ×10.</p></div>
      <div class="pi-row"><InkPic game="stickypaws" name="royal" :size="84" /><p><b>Royal honey.</b> Rare. Multiplies all loot on the board by ×2 to ×10.</p></div>
      <div class="pi-row"><InkPic game="stickypaws" name="sack" :size="84" /><p><b>Swag sack.</b> Takes every coin on the board, and then the prints those coins lay on open once more.</p></div>
    </template>

    <template v-else-if="tab === 'spins'">
      <div class="pi-row"><InkPic game="stickypaws" name="siren" :size="84" /><p>Sirens stay on the board while loot is stolen around them. {{ SP_SIRENS }} or more on a quiet board start the free spins.</p></div>
      <p><b>Night Shift</b>, {{ SP_SIRENS }} sirens, {{ SP_SPINS.night }} spins: paw prints stay on the board from spin to spin, until a flashlight finds them.</p>
      <p><b>The Big Score</b>, {{ SP_SIRENS + 1 }} sirens or more, {{ SP_SPINS.score }} spins: paw prints stay all night, also after the light has been on them.</p>
      <p>The last spin always brings a flashlight, so no print goes to waste. 2 sirens in a free spin give {{ SP_EXTRA[0] }} more spins, 3 or more give {{ SP_EXTRA[1] }}.</p>
    </template>

    <ul v-else class="pi-list">
      <li>RTP {{ rtp }} for spins and about the same for all three buys, plus 1% of every bet back in your cage as coins.</li>
      <li><b>Lights on</b>, {{ SP_BUY_COST.light }}× your bet: a spin that wins, with a flashlight on the board. <b>Night Shift</b>, {{ SP_BUY_COST.night }}×, and <b>the Big Score</b>, {{ SP_BUY_COST.score }}×: straight to the free spins.</li>
      <li>A round pays at most {{ formatNumber(SP_MAX_WIN, false) }}× your bet.</li>
      <li>Bets are paid from coins first, then chips. Wins pay chips.</li>
      <li>The server decides the whole round before the loot lands. Turbo and skipping only change how fast you see it.</li>
      <li>Space spins, hurries and skips.</li>
    </ul>
  </InkDialog>
</template>

<style scoped>
.pi-row { display: grid; grid-template-columns: 88px minmax(0, 1fr); align-items: center; justify-items: center; gap: 12px; }
.pi-row p { justify-self: start; }
.pi-prints { display: flex; gap: 12px; }
.pi-table { overflow-x: auto; margin: 0 -6px; }
.pi-table table { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; }
.pi-table th, .pi-table td { padding: 2px 4px; text-align: right; white-space: nowrap; }
.pi-table thead th { font-weight: 600; font-size: 13.5px; color: #cdb6b4; }
.pi-table tbody th { width: 58px; }
.pi-table td { font: 16px 'Lilita One', system-ui, sans-serif; }
.pi-table tbody tr { border-top: 2px solid rgb(28 20 32 / 0.6); }
.pi-list { display: grid; gap: 12px; padding-left: 20px; list-style: disc; }
.pi-list li::marker { color: #ffc531; }
@media (max-width: 480px) {
  .pi-table th, .pi-table td { padding: 2px; }
  .pi-table td { font-size: 13px; }
  .pi-table thead th { font-size: 11.5px; }
  .pi-table tbody th { width: 44px; }
  .pi-table tbody th > :first-child { scale: 0.8; margin: -5px; }
}
</style>
