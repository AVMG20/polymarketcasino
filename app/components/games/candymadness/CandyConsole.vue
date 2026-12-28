<script setup lang="ts">
// The sweet-shop counter under Gob: chocolate with vanilla icing over its edge, a giant peppermint to spin. On a phone on its
// side it splits into a panel left and one right of him.
import { InfoIcon, MinusIcon, PlusIcon, RepeatIcon, SquareIcon, Volume1Icon, Volume2Icon, VolumeXIcon, ZapIcon } from 'lucide-vue-next'
import { formatCoinsExact } from '#shared/money'
import CandyPic from '~/components/games/candymadness/CandyPic.vue'
import SlotBalanceIcons from '~/components/slots/SlotBalanceIcons.vue'
import { candyAsset } from '~/utils/slots/candymadness-art'
import type { CandyInset } from '~/utils/slots/candymadness-stage'

const props = defineProps<{
    bet: number
    minBet: number
    maxBet: number
    /** The dearest step of the ladder the balance covers. */
    balance: number
    /** What a spin costs now: more than the bet while hunting. */
    cost: number
    win: number
    /** Bumped when the win grows. */
    pop: number
    /** Bumped when the balance falls short. */
    poor: number
    busy: boolean
    loading: boolean
    mode: 'spin' | 'stop' | 'skip' | 'auto'
    autoLeft: number
    turbo: boolean
    hunting: boolean
    rushing: boolean
}>()
const emit = defineEmits<{ press: [], auto: [], turbo: [], info: [], buy: [], bet: [value: number], unlock: [] }>()
const soundOn = defineModel<boolean>('soundOn', { required: true })
const volume = defineModel<number>('volume', { required: true })
const musicVolume = defineModel<number>('musicVolume', { required: true })

const LADDER = [1, 10, 100, 1000, 10_000, 100_000, 1_000_000].flatMap(e => [e, 2 * e, 5 * e]).filter(v => v >= props.minBet && v <= props.maxBet)
const up = () => emit('bet', LADDER.find(v => v > props.bet) ?? props.maxBet)
const down = () => emit('bet', LADDER.findLast(v => v < props.bet) ?? props.minBet)
const most = computed(() => LADDER.findLast(v => v * props.cost / props.bet <= props.balance) ?? props.minBet)

const editing = ref(false)
const draft = ref(props.bet)
const draftText = useAmountInput(draft, { integer: true, shorthand: true })
const input = ref<HTMLInputElement>()
function edit() {
    if (props.busy) return
    draft.value = props.bet
    draftText.value = String(props.bet)
    editing.value = true
    void nextTick(() => {
        input.value?.focus()
        input.value?.select()
    })
}
function commit() {
    if (!editing.value) return
    editing.value = false
    if (draft.value > 0) emit('bet', draft.value)
}
watch(() => props.busy, busy => busy && (editing.value = false))

const mixer = ref(false)
const speaker = computed(() => (!soundOn.value || volume.value <= 0 ? VolumeXIcon : volume.value < 40 ? Volume1Icon : Volume2Icon))
const winText = computed(() => formatNumber(props.win < 1000 ? props.win : Math.floor(props.win)))
const label = computed(() => ({ auto: `Stop autoplay, ${props.autoLeft} left`, stop: 'Hurry up', skip: 'Hurry up', spin: 'Spin' })[props.mode])
const art = {
    '--drip': `url(${candyAsset('drip')})`,
    '--knob': `url(${candyAsset('knob')})`,
    '--knob-on': `url(${candyAsset('knob-on')})`,
    '--mint': `url(${candyAsset('mint')})`,
    '--cap': `url(${candyAsset('mint-cap')})`,
    '--pill': `url(${candyAsset('pill')})`,
    '--pill-green': `url(${candyAsset('pill-green')})`
}

const deck = ref<HTMLElement>()
/** What the counter covers of the scene. */
function inset(): CandyInset {
    const el = deck.value
    if (!el) return { top: 0, right: 0, bottom: 120, left: 0 }
    const side = Number.parseFloat(getComputedStyle(el).getPropertyValue('--side')) || 0
    return side ? { top: 0, right: side, bottom: 0, left: side } : { top: 0, right: 0, bottom: el.offsetHeight - 14, left: 0 }
}

function outside(event: PointerEvent) {
    if (mixer.value && !(event.target as HTMLElement).closest('.cc-sound')) mixer.value = false
}
onMounted(() => window.addEventListener('pointerdown', outside, true))
onBeforeUnmount(() => window.removeEventListener('pointerdown', outside, true))

defineExpose({ closeMixer: () => (mixer.value = false), inset, deck })
</script>

<template>
  <div class="cc" :style="art">
    <div ref="deck" class="cc-deck">
      <div class="cc-half">
        <div class="cc-tools">
          <button type="button" class="cc-knob" aria-label="Pays and rules" title="Pays and rules" @click="emit('info')"><InfoIcon /></button>
          <div class="cc-sound">
            <button type="button" class="cc-knob" aria-label="Sound" title="Sound" :aria-expanded="mixer" @click="emit('unlock'), mixer = !mixer"><component :is="speaker" /></button>
            <div v-if="mixer" class="cc-mixer" role="group" aria-label="Sound">
              <label><span>Sound</span><input v-model="soundOn" type="checkbox"></label>
              <label><span>Effects</span><input v-model.number="volume" type="range" min="0" max="100" :disabled="!soundOn"></label>
              <label><span>Music</span><input v-model.number="musicVolume" type="range" min="0" max="100" :disabled="!soundOn"></label>
            </div>
          </div>
        </div>

        <div :key="`b${poor}`" class="cc-well cc-bal" :class="{ 'is-short': poor }">
          <span class="cc-label"><SlotBalanceIcons />Balance</span>
          <span class="cc-value" :title="formatCoinsExact(balance)">{{ formatNumber(balance) }}</span>
        </div>

        <div class="cc-bet">
          <button type="button" class="cc-knob" aria-label="Lower bet" :disabled="busy || bet <= minBet" @click="down"><MinusIcon /></button>
          <div class="cc-well">
            <span class="cc-label">{{ hunting ? `Spin costs ${formatNumber(cost)}` : 'Bet' }}</span>
            <input v-if="editing" ref="input" v-model="draftText" class="cc-value" inputmode="decimal" autocomplete="off" aria-label="Bet" @blur="commit" @keydown.enter.prevent="($event.target as HTMLInputElement).blur()" @keydown.esc.prevent.stop="editing = false">
            <button v-else type="button" class="cc-value" :disabled="busy" title="Click to type a bet (10k, 2,5m)" :aria-label="`Bet ${formatNumber(bet, false)}, click to type`" @click="edit">{{ formatNumber(bet) }}</button>
          </div>
          <button type="button" class="cc-knob" aria-label="Raise bet" :disabled="busy || bet >= maxBet" @click="up"><PlusIcon /></button>
          <button type="button" class="cc-knob cc-max" aria-label="Highest bet you can pay" :disabled="busy || bet === most" @click="emit('bet', most)">Max</button>
        </div>
      </div>

      <button type="button" class="cc-spin" :class="`is-${mode}`" :disabled="loading" :aria-label="label" @click="emit('press')">
        <i class="cc-mint" />
        <span>{{ mode === 'auto' ? autoLeft : mode === 'stop' ? 'skip' : mode }}</span>
      </button>

      <div class="cc-half is-right">
        <div class="cc-mods">
          <button type="button" class="cc-knob" :class="{ 'is-on': mode === 'auto' }" :aria-label="mode === 'auto' ? 'Stop autoplay' : 'Autoplay'" title="Autoplay" @click="emit('auto')"><component :is="mode === 'auto' ? SquareIcon : RepeatIcon" /></button>
          <button type="button" class="cc-knob" :class="{ 'is-on': turbo }" :aria-pressed="turbo" aria-label="Turbo" title="Turbo" @click="emit('turbo')"><ZapIcon /></button>
        </div>

        <div class="cc-well cc-win" aria-live="off">
          <span class="cc-label">{{ rushing ? 'Rush win' : 'Win' }}</span>
          <span :key="pop" class="cc-value" :class="{ 'is-hot': win > 0 }">{{ winText }}</span>
        </div>

        <button type="button" class="cc-buy" :class="{ 'is-on': hunting }" :disabled="busy" @click="emit('buy')">
          <CandyPic name="scatter" :size="50" />
          <span>{{ hunting ? 'Hunting' : 'Sweet shop' }}<small>{{ hunting ? 'Lollipop every spin' : 'Buy the rush' }}</small></span>
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.cc { --side: 0; position: absolute; inset: auto 0 0; container-type: inline-size; pointer-events: none; }
.cc-deck {
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1fr) 124px minmax(0, 1fr);
  align-items: center;
  column-gap: 14px;
  padding: 36px max(16px, calc((100cqi - 1300px) / 2)) 12px;
  background: linear-gradient(transparent 14px, #7a3a27 14px, #5d291b 44px, #43190f);
  pointer-events: auto;
}
.cc-deck::before { content: ''; position: absolute; inset: 0 0 auto; height: 74px; background: var(--drip) 0 0 / 262px 74px repeat-x; filter: drop-shadow(0 4px 2px rgb(40 8 0 / 0.45)); pointer-events: none; }
.cc-deck > * { position: relative; }
.cc-half { display: grid; min-width: 0; grid-template-columns: auto minmax(0, 1fr) minmax(0, 1.9fr); align-items: center; gap: 12px; }
.cc-half.is-right { grid-template-columns: auto minmax(0, 1fr) auto; }
.cc-half > * { position: relative; }
.cc-bet { display: grid; grid-template-columns: 48px minmax(0, 1fr) 48px 48px; align-items: center; gap: 5px; }
.cc-tools, .cc-mods { display: flex; gap: 6px; }

.cc-well { position: relative; display: grid; min-width: 0; height: 58px; align-content: center; justify-items: center; padding: 0 10px; border-radius: 20px; background: #2c0d08; box-shadow: inset 0 5px 9px rgb(0 0 0 / 0.65), 0 2px 0 #8a4a33; text-align: center; }
.cc-label { display: flex; max-width: 100%; align-items: center; overflow: hidden; font-size: 12.5px; font-weight: 500; line-height: 1.2; white-space: nowrap; color: #f0bf97; }
.cc-value { display: block; width: 100%; overflow: hidden; border: 0; background: none; font: 23px/1.15 var(--fat); font-variant-numeric: tabular-nums; text-align: center; text-overflow: ellipsis; white-space: nowrap; color: #fff4e0; outline: none; }
input.cc-value { user-select: text; }
/* The whole well takes the tap. */
button.cc-value::after { content: ''; position: absolute; inset: 0; }
.cc-value.is-hot { color: #ffd84a; animation: cc-pop 0.32s ease-out; }
.cc-well.is-short { animation: cc-shake 0.4s; }

.cc-knob { display: grid; width: 48px; height: 48px; flex: none; place-items: center; background: var(--knob) center / 100% no-repeat; color: #fff; filter: drop-shadow(0 3px 2px rgb(30 5 0 / 0.5)); transition: transform 0.12s cubic-bezier(0.3, 1.8, 0.5, 1), filter 0.15s; }
.cc-knob :deep(svg) { width: 21px; height: 21px; stroke-width: 3.2; filter: drop-shadow(0 2px 0 rgb(5 70 100 / 0.75)); }
.cc-knob.is-on { background-image: var(--knob-on); }
.cc-knob.is-on :deep(svg) { filter: drop-shadow(0 2px 0 rgb(120 0 60 / 0.75)); }
.cc-knob:hover:not(:disabled) { transform: scale(1.08); }
.cc-knob:active:not(:disabled) { transform: scale(0.9, 0.84); }
.cc-knob:disabled { filter: grayscale(0.5) brightness(0.62); }
.cc-max { background-image: var(--knob-on); font: 15px/1 var(--fat); text-shadow: 0 2px 0 rgb(120 0 60 / 0.75); }

.cc-spin { width: 124px; height: 124px; margin: -30px 0 -6px; justify-self: center; border-radius: 50%; filter: drop-shadow(0 7px 5px rgb(30 5 0 / 0.55)); transition: transform 0.16s cubic-bezier(0.3, 1.8, 0.5, 1); }
.cc-mint { position: absolute; inset: 0; background: var(--mint) center / 100% no-repeat; animation: cc-turn 14s linear infinite; }
.cc-spin:is(.is-stop, .is-auto, .is-skip) .cc-mint { animation-duration: 1.1s; }
.cc-spin span { position: absolute; inset: 50% auto auto 50%; display: grid; width: 74px; height: 74px; place-items: center; translate: -50% -50%; background: var(--cap) center / 100% no-repeat; font: 21px/1 var(--fat); text-transform: capitalize; color: #d3126b; }
.cc-spin:hover:not(:disabled) { transform: scale(1.04); }
.cc-spin:active:not(:disabled) { transform: scale(0.96, 0.9) translateY(4px); }
.cc-spin:disabled { filter: grayscale(0.7); }

.cc-buy { display: flex; min-height: 62px; align-items: center; gap: 4px; border: 18px solid transparent; border-width: 3px 16px 3px 10px; border-image: var(--pill) 48 60 fill / 26px 30px stretch; font: 18px/1.05 var(--fat); text-align: left; white-space: nowrap; color: #fff; text-shadow: 0 2px 0 rgb(110 0 50 / 0.65); filter: drop-shadow(0 3px 2px rgb(30 5 0 / 0.5)); transition: transform 0.12s, filter 0.15s; }
.cc-buy small { display: block; margin-top: 3px; font: 500 12.5px/1 'Fredoka', system-ui, sans-serif; text-shadow: none; }
.cc-buy.is-on { border-image-source: var(--pill-green); text-shadow: 0 2px 0 rgb(10 80 0 / 0.7); }
.cc-buy:hover:not(:disabled) { filter: drop-shadow(0 3px 2px rgb(30 5 0 / 0.5)) brightness(1.08); }
.cc-buy:active:not(:disabled) { transform: scale(0.96); }
.cc-buy:disabled { filter: grayscale(0.4) brightness(0.62); }
.cc :is(button, input):focus-visible { outline: 3px solid #fff; outline-offset: 2px; border-radius: 20px; }

.cc-sound { position: relative; }
.cc-mixer { position: absolute; bottom: 60px; left: 0; z-index: 5; display: grid; width: 240px; gap: 2px; padding: 12px 16px; border: 5px solid #4f2015; border-radius: 24px; background: #fff4e0; box-shadow: 0 10px 26px rgb(40 5 20 / 0.5); font-size: 15px; font-weight: 500; color: #5b2a1c; }
.cc-mixer label { display: grid; min-height: 44px; grid-template-columns: 66px 1fr; align-items: center; }
.cc-mixer input { accent-color: #ff2f86; }
.cc-mixer input[type='checkbox'] { width: 24px; height: 24px; justify-self: end; }

@container (max-width: 1160px) {
  .cc-deck { column-gap: 7px; padding-inline: 10px; }
  .cc-half { grid-template-columns: auto minmax(0, 1fr) minmax(0, 2.4fr); gap: 7px; }
  .cc-half.is-right { gap: 7px; }
  .cc-max { display: none; }
  .cc-bet { grid-template-columns: 48px minmax(0, 1fr) 48px; }
  .cc-spin { width: 118px; height: 118px; }
  .cc-buy small { display: none; }
  .cc-buy { font-size: 16px; white-space: normal; }
  .cc-buy span { width: min-content; }
}
@container (max-width: 860px) {
  .cc-deck {
    grid-template-columns: minmax(0, 1.36fr) 108px minmax(0, 1fr);
    grid-template-areas: 'bal spin win' 'bet spin mods' 'tools buy buy';
    gap: 6px 6px;
    padding: 28px max(8px, calc((100cqi - 560px) / 2)) 8px;
  }
  .cc-half { display: contents; }
  .cc-tools { grid-area: tools; }
  .cc-bal { grid-area: bal; }
  .cc-win { grid-area: win; }
  .cc-bet { grid-area: bet; }
  .cc-spin { grid-area: spin; }
  .cc-mods { grid-area: mods; }
  .cc-buy { grid-area: buy; }
  .cc-deck::before { height: 54px; background-size: 191px 54px; }
  .cc-well { height: 46px; padding: 0 6px; border-radius: 16px; }
  .cc-label { font-size: 11.5px; }
  .cc-value { font-size: 18px; }
  .cc-bet { grid-template-columns: 44px minmax(0, 1fr) 44px; gap: 1px; }
  .cc-bet .cc-well { padding: 0 2px; }
  .cc-knob { width: 44px; height: 44px; }
  .cc-max { display: none; }
  .cc-mods { justify-content: center; }
  .cc-spin { width: 112px; height: 112px; margin: -10px -2px 0; }
  .cc-spin span { width: 62px; height: 62px; font-size: 18px; }
  .cc-buy { min-height: 46px; justify-content: center; gap: 6px; border-width: 0 14px; font-size: 18px; white-space: nowrap; }
  .cc-buy span { display: flex; width: auto; align-items: baseline; gap: 8px; }
  .cc-buy small { display: inline; }
  .cc-buy :deep(.cp) { scale: 0.76; margin: -8px; }
}
@container (max-width: 385px) {
  .cc-label :deep(.slot-bal) { display: none; }
  .cc-knob { width: 44px; }
  .cc-buy small { display: none; }
}

/* A phone on its side: a panel on each side, and he has the middle. */
@media (max-height: 480px) and (min-aspect-ratio: 14/10) {
  .cc { inset: 0; }
  .cc-deck {
    --side: 148;
    height: 100%;
    grid-template-columns: 136px minmax(0, 1fr) 136px;
    grid-template-rows: 48px 48px 48px 1fr 48px;
    grid-template-areas: 'bal . win' 'bet . spin' 'max . spin' '. . .' 'tools . mods';
    gap: 6px 0;
    padding: 34px 6px 8px;
    background: linear-gradient(90deg, #5d291b 0 146px, #35120a 146px 148px, transparent 148px calc(100% - 148px), #35120a calc(100% - 148px) calc(100% - 146px), #5d291b calc(100% - 146px));
    pointer-events: none;
  }
  .cc-half { display: contents; }
  .cc-tools { grid-area: tools; }
  .cc-bal { grid-area: bal; }
  .cc-win { grid-area: win; }
  .cc-bet { grid-area: bet; }
  .cc-spin { grid-area: spin; }
  .cc-mods { grid-area: mods; }
  .cc-buy { grid-area: max; }
  .cc-deck :is(button, input, .cc-well) { pointer-events: auto; }
  .cc-deck::before { height: 46px; background-size: 148px 42px; mask: linear-gradient(90deg, #000 148px, transparent 148px calc(100% - 148px), #000 calc(100% - 148px)); }
  .cc-well { height: 46px; padding: 0 4px; border-radius: 16px; }
  .cc-label { font-size: 11px; }
  .cc-label :deep(.slot-bal) { display: none; }
  .cc-value { font-size: 17px; }
  .cc-bet { grid-template-columns: 44px minmax(0, 1fr) 44px; gap: 0; }
  .cc-bet .cc-well { padding: 0; }
  .cc-knob { width: 44px; height: 44px; }
  .cc-max { display: none; }
  .cc-spin { width: 104px; height: 104px; margin: 0; }
  .cc-spin span { width: 58px; height: 58px; font-size: 17px; }
  .cc-tools, .cc-mods { grid-row: 5; justify-content: space-evenly; }
  .cc-buy { min-height: 48px; justify-content: center; border-width: 0 8px; font-size: 14px; white-space: normal; }
  .cc-buy span { display: block; width: min-content; }
  .cc-buy small { display: none; }
  .cc-buy :deep(.cp) { scale: 0.76; margin: -8px; }
}

@keyframes cc-turn { to { rotate: 360deg; } }
@keyframes cc-pop { 40% { transform: scale(1.16); } }
@keyframes cc-shake { 20%, 60% { transform: translateX(-6px); } 40%, 80% { transform: translateX(6px); } }
@media (prefers-reduced-motion: reduce) {
  .cc-mint, .cc-value.is-hot, .cc-well.is-short { animation: none; }
}
</style>
