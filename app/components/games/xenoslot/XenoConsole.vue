<script setup lang="ts">
// The desk under the farm: Xeno's spare control panel, in purple enamel and steel, with a button that is a saucer.
import { InfoIcon, MinusIcon, PlusIcon, RepeatIcon, RotateCwIcon, SquareIcon, Volume1Icon, Volume2Icon, VolumeXIcon, ZapIcon } from 'lucide-vue-next'
import { formatCoinsExact } from '#shared/money'
import SlotBalanceIcons from '~/components/slots/SlotBalanceIcons.vue'
import { xenoAsset } from '~/utils/slots/xenoslot-art'

type Mode = 'spin' | 'stop' | 'skip' | 'auto'

const props = defineProps<{
    bet: number
    minBet: number
    maxBet: number
    balance: number
    win: number
    /** Bumped when the win grows. */
    pop: number
    /** Bumped when the balance falls short. */
    poor: number
    busy: boolean
    loading: boolean
    mode: Mode
    autoLeft: number
    turbo: boolean
    buyPrice: number
}>()
const emit = defineEmits<{ press: [], auto: [], turbo: [], info: [], buy: [], bet: [value: number], unlock: [] }>()
const soundOn = defineModel<boolean>('soundOn', { required: true })
const volume = defineModel<number>('volume', { required: true })
const musicVolume = defineModel<number>('musicVolume', { required: true })

const LADDER = [1, 10, 100, 1000, 10_000, 100_000, 1_000_000].flatMap(e => [e, 2 * e, 5 * e]).filter(v => v >= props.minBet && v <= props.maxBet)
const up = () => emit('bet', LADDER.find(v => v > props.bet) ?? props.maxBet)
const down = () => emit('bet', LADDER.findLast(v => v < props.bet) ?? props.minBet)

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
const label = computed(() => ({ auto: `Stop autoplay, ${props.autoLeft} left`, stop: 'Stop now', skip: 'Hurry up', spin: 'Spin' })[props.mode])
const art = { '--knob': `url(${xenoAsset('knob')})`, '--spin': `url(${xenoAsset('spin')})`, '--tag': `url(${xenoAsset('tag')})` }

function outside(event: PointerEvent) {
    if (mixer.value && !(event.target as HTMLElement).closest('.xc-sound')) mixer.value = false
}
onMounted(() => window.addEventListener('pointerdown', outside, true))
onBeforeUnmount(() => window.removeEventListener('pointerdown', outside, true))

defineExpose({ closeMixer: () => (mixer.value = false) })
</script>

<template>
  <div class="xc" :style="art">
    <div class="xc-desk">
      <div class="xc-tools">
        <button type="button" class="xc-knob" aria-label="Pays and rules" title="Pays and rules" @click="emit('info')"><InfoIcon /></button>
        <div class="xc-sound">
          <button type="button" class="xc-knob" aria-label="Sound" title="Sound" :aria-expanded="mixer" @click="emit('unlock'), mixer = !mixer"><component :is="speaker" /></button>
          <div v-if="mixer" class="xc-mixer" role="group" aria-label="Sound">
            <label><span>Sound</span><input v-model="soundOn" type="checkbox"></label>
            <label><span>Effects</span><input v-model.number="volume" type="range" min="0" max="100" :disabled="!soundOn"></label>
            <label><span>Music</span><input v-model.number="musicVolume" type="range" min="0" max="100" :disabled="!soundOn"></label>
          </div>
        </div>
      </div>
      <div :key="`b${poor}`" class="xc-dial xc-bal" :class="{ 'is-short': poor }">
        <span class="xc-label"><SlotBalanceIcons />Balance</span>
        <span class="xc-value" :title="formatCoinsExact(balance)">{{ formatNumber(balance) }}</span>
      </div>
      <div class="xc-bet">
        <button type="button" class="xc-knob" aria-label="Lower bet" :disabled="busy || bet <= minBet" @click="down"><MinusIcon /></button>
        <div class="xc-dial">
          <span class="xc-label">Bet</span>
          <input v-if="editing" ref="input" v-model="draftText" class="xc-value" inputmode="decimal" autocomplete="off" aria-label="Bet" @blur="commit" @keydown.enter.prevent="($event.target as HTMLInputElement).blur()" @keydown.esc.prevent.stop="editing = false">
          <button v-else type="button" class="xc-value" :disabled="busy" title="Click to type a bet (10k, 2,5m)" :aria-label="`Bet ${formatNumber(bet, false)}, click to type`" @click="edit">{{ formatNumber(bet) }}</button>
        </div>
        <button type="button" class="xc-knob" aria-label="Raise bet" :disabled="busy || bet >= maxBet" @click="up"><PlusIcon /></button>
      </div>

      <button type="button" class="xc-spin" :class="`is-${mode}`" :disabled="loading" :aria-label="label" @click="emit('press')">
        <RotateCwIcon v-if="mode === 'spin'" class="xc-round" />
        <span v-else>{{ mode === 'auto' ? autoLeft : mode }}</span>
      </button>

      <div class="xc-dial xc-win" :class="{ 'is-hot': win > 0 }" aria-live="off">
        <span class="xc-label">Win</span>
        <span :key="pop" class="xc-value">{{ winText }}</span>
      </div>
      <div class="xc-pace">
        <button type="button" class="xc-knob" :class="{ 'is-on': mode === 'auto' }" :aria-label="mode === 'auto' ? 'Stop autoplay' : 'Autoplay'" title="Autoplay" @click="emit('auto')"><component :is="mode === 'auto' ? SquareIcon : RepeatIcon" /></button>
        <button type="button" class="xc-knob" :class="{ 'is-on': turbo }" :aria-pressed="turbo" aria-label="Turbo" title="Turbo" @click="emit('turbo')"><ZapIcon /></button>
      </div>
      <button type="button" class="xc-buy" :disabled="busy" @click="emit('buy')"><span>Buy the raid</span><small>{{ formatNumber(buyPrice) }}</small></button>
    </div>
  </div>
</template>

<style scoped>
.xc { --ink: #1f0b35; --cream: #fff1d2; --loud: 'Bangers', 'Arial Black', sans-serif; position: absolute; inset: auto 0 0; container-type: inline-size; color: var(--cream); }
.xc-desk {
  position: relative;
  display: grid;
  grid-template-columns: auto minmax(120px, 1fr) minmax(230px, 1.3fr) 138px minmax(120px, 1.15fr) auto auto;
  grid-template-areas: 'tools bal bet spin win pace buy';
  align-items: center;
  column-gap: 12px;
  padding: 21px max(14px, calc((100cqi - 1280px) / 2)) 11px;
  background:
    linear-gradient(#f4f6fb, #b4bdd2 5px, #7d86a3 9px, var(--ink) 10px 12px, #e2291c 12px 14px, transparent 14px),
    radial-gradient(120% 130% at 50% 0, #6a35a8 0, #42206f 46%, #2a1149 100%);
}
/* Rivets in the steel. */
.xc-desk::before { content: ''; position: absolute; inset: 2px 0 auto; height: 6px; background: radial-gradient(circle at 50% 40%, #fff 0 1px, #6b7391 1.6px 2.6px, transparent 3px) 0 0 / 46px 6px; opacity: 0.8; pointer-events: none; }
.xc-tools { grid-area: tools; display: flex; gap: 6px; }
.xc-bal { grid-area: bal; }
.xc-bet { grid-area: bet; display: grid; grid-template-columns: 48px minmax(0, 1fr) 48px; align-items: center; gap: 7px; }
.xc-spin { grid-area: spin; }
.xc-win { grid-area: win; }
.xc-pace { grid-area: pace; display: flex; gap: 6px; }
.xc-buy { grid-area: buy; }

.xc-dial { display: grid; min-width: 0; height: 60px; align-content: center; justify-items: center; padding: 0 12px; border-radius: 16px; background: linear-gradient(#0f0422, #210b3c); box-shadow: 0 0 0 3px #aab3ca, 0 0 0 5px var(--ink), inset 0 6px 10px rgb(0 0 0 / 0.65), 0 6px 0 3px rgb(0 0 0 / 0.22); text-align: center; }
.xc-label { display: flex; align-items: center; font-size: 12.5px; font-weight: 600; line-height: 1.2; color: #c9b3e0; }
.xc-value { display: block; width: 100%; overflow: hidden; border: 0; background: none; font-family: var(--loud); font-size: 26px; letter-spacing: 0.04em; line-height: 1.15; text-align: center; text-overflow: ellipsis; white-space: nowrap; color: var(--cream); outline: none; }
input.xc-value { user-select: text; }
.xc-win.is-hot { background: linear-gradient(#123d0c, #1f5a14); }
.xc-win.is-hot .xc-value { color: #ffe45a; animation: xc-pop 0.3s ease-out; }
.xc-win.is-hot .xc-label { color: #c8ffa0; }
.xc-dial.is-short { animation: xc-shake 0.4s; }

.xc-knob { display: grid; width: 48px; height: 48px; flex: none; place-items: center; background: var(--knob) center / 100% 100%; color: var(--cream); transition: transform 0.12s, filter 0.15s; }
.xc-knob :deep(svg) { width: 20px; height: 20px; stroke-width: 3; filter: drop-shadow(0 2px 0 rgb(0 0 0 / 0.45)); }
.xc-knob.is-on { background-image: radial-gradient(circle at 38% 30%, #f2ffc0 0, #8dff3c 26%, #3fbf1c 48%, transparent 53%), var(--knob); color: var(--ink); }
.xc-knob.is-on :deep(svg) { filter: none; }
.xc-knob:hover:not(:disabled), .xc-spin:hover:not(:disabled), .xc-buy:hover:not(:disabled) { filter: brightness(1.13); }
.xc-knob:active:not(:disabled), .xc-buy:active:not(:disabled) { transform: scale(0.93); }
.xc-knob:disabled, .xc-buy:disabled { filter: saturate(0.45) brightness(0.62); }

.xc-spin { position: relative; display: grid; width: 136px; height: 136px; margin: -46px 0 -4px; place-items: center; justify-self: center; background: var(--spin) center / 100% 100%; color: var(--ink); filter: drop-shadow(0 7px 5px rgb(0 0 0 / 0.45)); transition: transform 0.14s cubic-bezier(0.2, 1.6, 0.4, 1), filter 0.15s; }
.xc-spin span { font: 29px/1 var(--loud); letter-spacing: 0.04em; text-transform: capitalize; color: var(--cream); paint-order: stroke; -webkit-text-stroke: 7px var(--ink); }
.xc-round { width: 54px; height: 54px; stroke-width: 3.4; transition: rotate 0.5s cubic-bezier(0.2, 1.3, 0.4, 1); }
.xc-spin:hover:not(:disabled) .xc-round { rotate: 90deg; }
.xc-spin:active:not(:disabled) { transform: scale(0.93) translateY(3px); }
.xc-spin:disabled { filter: grayscale(0.7) brightness(0.7); }

.xc-buy { display: grid; min-width: 138px; height: 62px; align-content: center; justify-items: center; padding: 0 18px; background: var(--tag) center / 100% 100%; font-family: var(--loud); letter-spacing: 0.03em; line-height: 1.02; white-space: nowrap; color: var(--cream); text-shadow: 0 2px 0 rgb(0 0 0 / 0.35); transition: transform 0.12s, filter 0.15s; }
.xc-buy span { font-size: 19px; }
.xc-buy small { font-size: 16px; color: #ffe45a; }

.xc-knob:focus-visible, .xc-spin:focus-visible { outline: 3px solid #ffe45a; outline-offset: -1px; border-radius: 50%; }
.xc-buy:focus-visible, .xc-value:focus-visible { outline: 3px solid #ffe45a; outline-offset: 1px; border-radius: 8px; }

.xc-sound { position: relative; }
.xc-mixer { position: absolute; bottom: 62px; left: -54px; z-index: 5; display: grid; width: 240px; gap: 4px; padding: 12px 16px; border-radius: 16px; background: #34175a; box-shadow: 0 0 0 3px #aab3ca, 0 0 0 6px var(--ink), 0 14px 30px rgb(0 0 0 / 0.5); font-size: 14px; font-weight: 600; }
.xc-mixer label { display: grid; min-height: 42px; grid-template-columns: 64px 1fr; align-items: center; }
.xc-mixer input { accent-color: #7dff3a; }
.xc-mixer input[type='checkbox'] { width: 22px; height: 22px; justify-self: end; }

@container (max-width: 1080px) {
  .xc-desk { grid-template-columns: auto minmax(92px, 1fr) minmax(196px, 1.3fr) 118px minmax(92px, 1fr) auto auto; column-gap: 8px; }
  .xc-tools, .xc-pace { display: grid; gap: 2px; margin: -10px 0; }
  .xc-tools .xc-knob, .xc-pace .xc-knob { width: 44px; height: 44px; }
  .xc-mixer { left: 0; }
  .xc-spin { width: 118px; height: 118px; margin-top: -42px; }
  .xc-bet { grid-template-columns: 44px minmax(0, 1fr) 44px; gap: 6px; }
  .xc-bet .xc-knob { width: 44px; height: 44px; }
  .xc-buy { min-width: 104px; padding: 0 10px; }
  .xc-buy span { font-size: 16px; }
  .xc-value { font-size: 22px; }
}
@container (max-width: 760px) {
  .xc-desk { grid-template-columns: auto minmax(0, 1fr) minmax(0, 1fr) auto; grid-template-areas: 'bal bal win win' 'tools bet bet pace' 'tools buy spin pace'; gap: 12px 13px; padding: 25px max(12px, calc((100cqi - 540px) / 2)) 9px; }
  .xc-dial { height: 48px; padding: 0 8px; border-radius: 13px; }
  .xc-value { font-size: 21px; }
  .xc-label { font-size: 11.5px; }
  .xc-tools, .xc-pace { gap: 9px; margin: 0; align-self: center; }
  .xc-tools .xc-knob, .xc-pace .xc-knob { width: 48px; height: 48px; }
  .xc-spin { width: 92px; height: 92px; margin: -14px 0 -4px; }
  .xc-round { width: 38px; height: 38px; }
  .xc-spin span { font-size: 22px; }
  .xc-buy { width: 100%; min-width: 0; height: 58px; }
}
/* A phone on its side: one thin row, the board gets the rest. */
@media (max-height: 480px) {
  .xc-desk { padding-block: 17px 5px; }
  .xc-tools, .xc-pace { display: flex; margin: 0; gap: 2px; }
  .xc-dial { height: 42px; border-radius: 11px; }
  .xc-label { font-size: 10px; }
  .xc-value { font-size: 17px; }
  .xc-spin { width: 86px; height: 86px; margin-top: -30px; }
  .xc-round { width: 36px; height: 36px; }
  .xc-spin span { font-size: 20px; }
  .xc-buy { height: 46px; min-width: 92px; }
  .xc-buy span { font-size: 14px; }
  .xc-buy small { font-size: 13px; }
}
@media (max-height: 480px) and (max-width: 940px) {
  .xc-desk { grid-template-columns: auto minmax(70px, 1fr) minmax(170px, 1.4fr) 88px minmax(70px, 1fr) auto auto; column-gap: 6px; padding-inline: 8px; }
  .xc-dial { padding: 0 4px; }
}
@keyframes xc-pop { 40% { transform: scale(1.18); } }
@keyframes xc-shake { 20%, 60% { transform: translateX(-6px); } 40%, 80% { transform: translateX(6px); } }
@media (prefers-reduced-motion: reduce) {
  .xc-win.is-hot .xc-value, .xc-dial.is-short { animation: none; }
}
</style>
