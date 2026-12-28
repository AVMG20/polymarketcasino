<script setup lang="ts">
// The altar under Aether Gates: a slab of the same marble with the bet, an eye of the storm to press, and what you won.
import { InfoIcon, MinusIcon, PlusIcon, RepeatIcon, RotateCwIcon, SquareIcon, Volume1Icon, Volume2Icon, VolumeXIcon, ZapIcon } from 'lucide-vue-next'
import { formatCoinsExact } from '#shared/money'
import SlotBalanceIcons from '~/components/slots/SlotBalanceIcons.vue'
import { agAsset, agCss } from '~/utils/slots/aethergates-art'

const props = defineProps<{
    bet: number
    minBet: number
    maxBet: number
    /** What a spin costs: the bet, or more with bonus chance on. */
    cost: number
    balance: number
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
    ante: boolean
    /** The free spins are on: the altar stands in the dark too. */
    storm: boolean
}>()
const emit = defineEmits<{ press: [], auto: [], turbo: [], info: [], buy: [], ante: [], bet: [value: number], unlock: [] }>()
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

const art = Object.fromEntries(['stone', 'lip', 'well', 'plate', 'button', 'button-on', 'spin'].map(name => [`--${name}`, `url(${agAsset(name)})`]))
const iris = agCss('owl', 'iris', 100)

function outside(event: PointerEvent) {
    if (mixer.value && !(event.target as HTMLElement).closest('.ag-sound')) mixer.value = false
}
onMounted(() => window.addEventListener('pointerdown', outside, true))
onBeforeUnmount(() => window.removeEventListener('pointerdown', outside, true))

defineExpose({ closeMixer: () => (mixer.value = false) })
</script>

<template>
  <div class="ag" :class="{ 'is-storm': storm }" :style="art">
    <div class="ag-deck">
      <div class="ag-extras">
        <button type="button" class="ag-plate" :disabled="busy" @click="emit('buy')">Buy bonus</button>
        <button type="button" role="switch" class="ag-ante" :class="{ 'is-on': ante }" :aria-checked="ante" :disabled="busy" title="Gates land about twice as often" @click="emit('ante')">
          <i /><span>Bonus chance</span>
        </button>
      </div>
      <div :key="`b${poor}`" class="ag-well ag-bal" :class="{ 'is-short': poor }">
        <span class="ag-label"><SlotBalanceIcons />Balance</span>
        <span class="ag-value" :title="formatCoinsExact(balance)">{{ formatNumber(balance) }}</span>
      </div>
      <div class="ag-bet">
        <button type="button" class="ag-knob" aria-label="Lower bet" :disabled="busy || bet <= minBet" @click="down"><MinusIcon /></button>
        <div class="ag-well">
          <span class="ag-label" :class="{ 'is-ante': ante }"><template v-if="ante"><u>Bet,&nbsp;</u>spin {{ formatNumber(cost) }}</template><template v-else>Bet</template></span>
          <input v-if="editing" ref="input" v-model="draftText" class="ag-value" inputmode="decimal" autocomplete="off" aria-label="Bet" @blur="commit" @keydown.enter.prevent="($event.target as HTMLInputElement).blur()" @keydown.esc.prevent.stop="editing = false">
          <button v-else type="button" class="ag-value" :disabled="busy" title="Click to type a bet (10k, 2,5m)" :aria-label="`Bet ${formatNumber(bet, false)}, click to type`" @click="edit">{{ formatNumber(bet) }}</button>
        </div>
        <button type="button" class="ag-knob" aria-label="Raise bet" :disabled="busy || bet >= maxBet" @click="up"><PlusIcon /></button>
      </div>

      <button type="button" class="ag-spin" :class="[`is-${mode}`, { 'is-ante': ante }]" :disabled="loading" :aria-label="label" @click="emit('press')">
        <span class="ag-eye"><i :style="iris" /></span>
        <span class="ag-pupil"><RotateCwIcon v-if="mode === 'spin'" /><b v-else>{{ mode === 'auto' ? autoLeft : mode }}</b></span>
      </button>

      <div class="ag-well ag-win" aria-live="off">
        <span class="ag-label">Win</span>
        <span :key="pop" class="ag-value" :class="{ 'is-hot': win > 0 }">{{ winText }}</span>
      </div>

      <div class="ag-tools">
        <button type="button" class="ag-knob" :class="{ 'is-on': mode === 'auto' }" :aria-label="mode === 'auto' ? 'Stop autoplay' : 'Autoplay'" title="Autoplay" @click="emit('auto')"><component :is="mode === 'auto' ? SquareIcon : RepeatIcon" /></button>
        <button type="button" class="ag-knob" :class="{ 'is-on': turbo }" :aria-pressed="turbo" aria-label="Turbo" title="Turbo" @click="emit('turbo')"><ZapIcon /></button>
        <button type="button" class="ag-knob" aria-label="Pays and rules" title="Pays and rules" @click="emit('info')"><InfoIcon /></button>
        <div class="ag-sound">
          <button type="button" class="ag-knob" aria-label="Sound" title="Sound" :aria-expanded="mixer" @click="emit('unlock'), mixer = !mixer"><component :is="speaker" /></button>
          <div v-if="mixer" class="ag-mixer" role="group" aria-label="Sound">
            <label><span>Sound</span><input v-model="soundOn" type="checkbox"></label>
            <label><span>Effects</span><input v-model.number="volume" type="range" min="0" max="100" :disabled="!soundOn"></label>
            <label><span>Music</span><input v-model.number="musicVolume" type="range" min="0" max="100" :disabled="!soundOn"></label>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.ag { --ink: #1b1650; position: absolute; inset: auto 0 0; container-type: inline-size; color: #fff6e2; }
.ag-deck {
  position: relative;
  display: grid;
  grid-template-columns: 170px minmax(0, 0.8fr) minmax(0, 1.5fr) 132px minmax(0, 2fr) 216px;
  grid-template-areas: 'extras bal bet spin win tools';
  align-items: center;
  column-gap: 14px;
  padding: 30px max(14px, calc((100cqi - 1260px) / 2)) 12px;
  background: linear-gradient(rgb(40 30 90 / 0.42), rgb(40 30 90 / 0) 40px), var(--stone) center top / max(100%, 900px) auto;
}
/* The same slab at night. */
.ag.is-storm .ag-deck { background-color: #7d78d4; background-blend-mode: multiply; }
.ag.is-storm .ag-ante { color: #fff6e2; }
.ag-deck::before { content: ''; position: absolute; inset: 0 0 auto; height: 20px; background: var(--lip) center / auto 100% repeat-x; box-shadow: 0 3px 8px rgb(30 20 70 / 0.5); }
.ag-extras { grid-area: extras; display: grid; gap: 4px; }
.ag-bal { grid-area: bal; }
.ag-win { grid-area: win; }
.ag-bet { grid-area: bet; display: grid; grid-template-columns: 50px minmax(0, 1fr) 50px; align-items: center; gap: 6px; }
.ag-tools { grid-area: tools; display: flex; gap: 5px; }

.ag-well { display: grid; min-width: 0; height: 64px; align-content: center; justify-items: center; border: 10px solid transparent; border-image: var(--well) 40 fill / 20px / 6px stretch; text-align: center; }
.ag-label { display: flex; align-items: center; font-size: 12.5px; font-weight: 600; line-height: 1.2; white-space: nowrap; color: #bfcaff; }
.ag-label.is-ante { color: #ffa6ec; }
.ag-label u { text-decoration: none; }
.ag-value { display: block; width: 100%; overflow: hidden; border: 0; background: none; font-family: 'Marko One', Georgia, serif; font-size: 23px; line-height: 1.25; text-align: center; text-overflow: ellipsis; white-space: nowrap; color: #fff6e2; outline: none; }
input.ag-value { user-select: text; }
/* The whole well is the button. */
.ag-bet button.ag-value { min-height: 48px; margin: -19px 0 -4px; padding: 17px 0 2px; }
.ag-value.is-hot { color: #ffd766; animation: ag-pop 0.3s ease-out; }
.ag-well.is-short { animation: ag-shake 0.4s; }

.ag-knob { display: grid; width: 50px; height: 50px; flex: none; place-items: center; border: 0; background: var(--button) center / 108% no-repeat; color: var(--ink); filter: drop-shadow(0 3px 3px rgb(40 25 80 / 0.45)); transition: transform 0.12s, filter 0.15s; }
.ag-knob :deep(svg) { width: 20px; height: 20px; stroke-width: 2.8; }
.ag-knob.is-on { background-image: var(--button-on); color: #fff; }
.ag-knob:hover:not(:disabled), .ag-plate:hover:not(:disabled) { filter: drop-shadow(0 3px 3px rgb(40 25 80 / 0.45)) brightness(1.08); }
.ag-knob:active:not(:disabled) { transform: scale(0.91); }
.ag-knob:disabled { filter: brightness(0.72) saturate(0.6); }

.ag-plate { min-height: 44px; padding: 0 8px; border: 12px solid transparent; border-block-width: 4px; border-image: var(--plate) 40 fill / 18px / 5px stretch; font: 18px/1 'Marko One', Georgia, serif; white-space: nowrap; color: #fff6e2; text-shadow: 0 2px 0 rgb(12 18 80 / 0.7); transition: transform 0.12s, filter 0.15s; }
.ag-plate:active:not(:disabled) { transform: scale(0.96); }
.ag-plate:disabled, .ag-ante:disabled { filter: brightness(0.75) saturate(0.55); }
.ag-ante { display: flex; min-height: 44px; align-items: center; justify-content: center; gap: 8px; padding: 0 8px; border-radius: 12px; font-size: 14px; font-weight: 700; white-space: nowrap; color: var(--ink); }
.ag-ante i { position: relative; width: 38px; height: 22px; flex: none; border: 3px solid #d08a2a; border-radius: 99px; background: #1a2370; transition: background-color 0.18s; }
.ag-ante i::after { content: ''; position: absolute; inset: 1px auto 1px 1px; width: 14px; border-radius: 50%; background: #fff2d0; transition: transform 0.18s; }
.ag-ante.is-on i { background: #e052c4; }
.ag-ante.is-on i::after { transform: translateX(16px); }

.ag-spin { --size: 144px; position: relative; grid-area: spin; display: grid; width: var(--size); height: var(--size); margin: -54px 0 -14px; place-items: center; justify-self: center; border: 0; border-radius: 50%; background: var(--spin) center / 100% no-repeat; filter: drop-shadow(0 6px 7px rgb(30 18 70 / 0.55)); transition: transform 0.12s, filter 0.15s; }
.ag-eye { position: absolute; inset: 23.5%; overflow: hidden; border-radius: 50%; isolation: isolate; background: #060a2a; }
.ag-eye i { position: absolute; top: 50%; left: 50%; translate: -50% -50%; scale: calc(var(--size) / 176px); }
.ag-eye::after { content: ''; position: absolute; inset: 0; background: radial-gradient(circle, #d4f3ff 20%, #5cbcff 60%, #2f74ee); mix-blend-mode: multiply; transition: background 0.2s; }
.ag-spin.is-ante .ag-eye::after { background: radial-gradient(circle, #ffd8f8 20%, #ff7ce4 60%, #a42cc4); }
.ag-spin.is-auto .ag-eye::after { background: radial-gradient(circle, #fff0bd 20%, #ffc02e 60%, #d6720a); }
.ag-pupil { position: relative; display: grid; width: 34%; height: 34%; place-items: center; border-radius: 50%; background: radial-gradient(circle at 36% 30%, #3a4a94, #0a1040 46%); box-shadow: 0 0 6px 2px rgb(6 10 50 / 0.5); color: #fff6e2; }
.ag-pupil :deep(svg) { width: 58%; height: 58%; stroke-width: 3; transition: rotate 0.5s cubic-bezier(0.2, 1.3, 0.4, 1); }
.ag-pupil b { font: 400 calc(var(--size) * 0.128)/1 'Marko One', Georgia, serif; text-transform: capitalize; }
.ag-spin:hover:not(:disabled) { filter: drop-shadow(0 6px 7px rgb(30 18 70 / 0.55)) brightness(1.08); }
.ag-spin:hover:not(:disabled) :deep(svg) { rotate: 90deg; }
.ag-spin:active:not(:disabled) { transform: scale(0.95); }
.ag-spin:disabled { filter: grayscale(0.7) brightness(0.8); }
.ag-spin.is-stop .ag-eye i { animation: ag-turn 1.1s linear infinite; }

.ag button:focus-visible { outline: 3px solid #1f56ff; outline-offset: 1px; border-radius: 14px; }
.ag .ag-spin:focus-visible, .ag .ag-knob:focus-visible { border-radius: 50%; }

.ag-sound { position: relative; }
.ag-mixer { position: absolute; bottom: 62px; right: 0; z-index: 5; display: grid; width: 244px; gap: 2px; padding: 4px 8px; border: 14px solid transparent; border-image: var(--well) 40 fill / 22px / 6px stretch; font-size: 14px; font-weight: 600; }
.ag-mixer label { display: grid; min-height: 44px; grid-template-columns: 64px 1fr; align-items: center; }
.ag-mixer input { accent-color: #ffc53d; }
.ag-mixer input[type='checkbox'] { width: 22px; height: 22px; justify-self: end; }

@container (max-width: 1180px) {
  .ag-deck { grid-template-columns: 138px minmax(0, 0.8fr) minmax(0, 1.5fr) 112px minmax(0, 2.6fr) 96px; column-gap: 9px; }
  .ag-spin { --size: 132px; }
  .ag-tools { display: grid; grid-template-columns: 1fr 1fr; gap: 0 4px; margin: -8px 0; }
  .ag-knob { width: 46px; height: 46px; }
  .ag-bet { grid-template-columns: 46px minmax(0, 1fr) 46px; gap: 3px; }
  .ag-value { font-size: 20px; }
  .ag-plate { font-size: 16px; }
  .ag-ante { font-size: 13px; padding: 0 2px; }
}
@container (max-width: 860px) {
  .ag-deck { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) 116px; grid-template-areas: 'bal win spin' 'bet bet spin' 'foot foot foot'; gap: 7px 9px; padding: 26px max(10px, calc((100cqi - 540px) / 2)) 7px; background-size: 900px auto; }
  .ag-deck::before { height: 16px; }
  .ag-well { height: 54px; }
  .ag-value { font-size: 19px; }
  .ag-label { font-size: 11.5px; }
  .ag-spin { --size: 124px; margin: 0 -4px; align-self: center; }
  .ag-sound { position: static; }
  .ag-mixer { right: auto; bottom: 62px; left: 10px; }
  .ag-tools { grid-area: foot; display: flex; justify-self: start; gap: 2px; margin: 0; }
  .ag-extras { grid-area: foot; display: flex; justify-self: end; align-items: center; gap: 4px; }
  .ag-ante { width: 62px; flex-direction: column; gap: 1px; padding: 0; font-size: 11px; line-height: 1; white-space: normal; }
  .ag-plate { padding: 0; border-inline-width: 9px; font-size: 14.5px; }
}
@container (max-width: 385px) {
  .ag-deck { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) 100px; padding-inline: 7px; gap: 6px; }
  .ag-spin { --size: 108px; }
  .ag-label :deep(.slot-bal) { display: none; }
  .ag-knob { width: 44px; height: 44px; }
  .ag-bet { grid-template-columns: 44px minmax(0, 1fr) 44px; }
  .ag-tools { gap: 0; }
  .ag-plate { font-size: 13.5px; border-inline-width: 7px; }
  .ag-ante { width: 54px; font-size: 10.5px; }
}
/* A phone on its side: one thin row, the board gets the rest. */
@media (max-height: 480px) and (min-width: 640px) {
  .ag-deck { grid-template-columns: auto minmax(64px, 1fr) minmax(152px, 1.2fr) 84px minmax(64px, 1fr) auto; grid-template-areas: 'extras bal bet spin win tools'; column-gap: 6px; padding: 16px 8px 4px; }
  .ag-deck::before { height: 11px; }
  .ag-well { height: 46px; }
  .ag-label { font-size: 9.5px; }
  .ag-label u { display: none; }
  .ag-label :deep(.slot-bal) { display: none; }
  .ag-value { font-size: 15px; }
  .ag-spin { --size: 96px; margin: -34px -6px 0; }
  .ag-tools { grid-area: tools; display: flex; gap: 0; }
  .ag-knob { width: 44px; height: 44px; }
  .ag-bet { grid-template-columns: 44px minmax(0, 1fr) 44px; gap: 1px; }
  .ag-extras { grid-area: extras; display: flex; gap: 2px; }
  .ag-plate { width: min-content; padding: 0; border-inline-width: 8px; font-size: 12px; white-space: normal; }
  .ag-ante { width: 56px; padding: 0; font-size: 9.5px; line-height: 1; white-space: normal; }
  .ag-mixer { right: 8px; bottom: 56px; left: auto; }
}
@keyframes ag-pop { 40% { transform: scale(1.16); } }
@keyframes ag-shake { 20%, 60% { transform: translateX(-6px); } 40%, 80% { transform: translateX(6px); } }
@keyframes ag-turn { to { rotate: 360deg; } }
@media (prefers-reduced-motion: reduce) {
  .ag-value.is-hot, .ag-well.is-short, .ag-spin.is-stop .ag-eye i { animation: none; }
}
</style>
