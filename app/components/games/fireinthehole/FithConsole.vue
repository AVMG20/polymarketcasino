<script setup lang="ts">
// The deck under the shaft: brass-rimmed readouts, a bet, a big red button, all on the same timber as the mine.
import { InfoIcon, MinusIcon, PlusIcon, RepeatIcon, SquareIcon, Volume1Icon, Volume2Icon, VolumeXIcon, ZapIcon } from 'lucide-vue-next'
import { formatCoinsExact } from '#shared/money'
import SlotBalanceIcons from '~/components/slots/SlotBalanceIcons.vue'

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
const label = computed(() => ({ auto: `Stop autoplay, ${props.autoLeft} left`, stop: 'Drop the gems now', skip: 'Hurry up', spin: 'Spin' })[props.mode])

function outside(event: PointerEvent) {
    if (mixer.value && !(event.target as HTMLElement).closest('.fc-sound')) mixer.value = false
}
onMounted(() => window.addEventListener('pointerdown', outside, true))
onBeforeUnmount(() => window.removeEventListener('pointerdown', outside, true))

defineExpose({ closeMixer: () => (mixer.value = false) })
</script>

<template>
  <div class="fc">
    <div class="fc-deck">
      <div :key="`b${poor}`" class="fc-well fc-bal" :class="{ 'is-short': poor }">
        <span class="fc-label"><SlotBalanceIcons />Balance</span>
        <span class="fc-value" :title="formatCoinsExact(balance)">{{ formatNumber(balance) }}</span>
      </div>
      <div class="fc-bet">
        <button type="button" class="fc-knob" aria-label="Lower bet" :disabled="busy || bet <= minBet" @click="down"><MinusIcon /></button>
        <div class="fc-well">
          <span class="fc-label">Bet</span>
          <input v-if="editing" ref="input" v-model="draftText" class="fc-value" inputmode="decimal" autocomplete="off" aria-label="Bet" @blur="commit" @keydown.enter.prevent="($event.target as HTMLInputElement).blur()" @keydown.esc.prevent.stop="editing = false">
          <button v-else type="button" class="fc-value" :disabled="busy" title="Click to type a bet (10k, 2,5m)" :aria-label="`Bet ${formatNumber(bet, false)}, click to type`" @click="edit">{{ formatNumber(bet) }}</button>
        </div>
        <button type="button" class="fc-knob" aria-label="Raise bet" :disabled="busy || bet >= maxBet" @click="up"><PlusIcon /></button>
      </div>

      <button type="button" class="fc-spin" :class="`is-${mode}`" :disabled="loading" :aria-label="label" @click="emit('press')">
        <span>{{ mode === 'auto' ? autoLeft : mode }}</span>
      </button>

      <div class="fc-well fc-win" aria-live="off">
        <span class="fc-label">Win</span>
        <span :key="pop" class="fc-value" :class="{ 'is-hot': win > 0 }">{{ winText }}</span>
      </div>

      <div class="fc-tools">
        <button type="button" class="fc-knob" :class="{ 'is-on': mode === 'auto' }" :aria-label="mode === 'auto' ? 'Stop autoplay' : 'Autoplay'" title="Autoplay" @click="emit('auto')"><component :is="mode === 'auto' ? SquareIcon : RepeatIcon" /></button>
        <button type="button" class="fc-knob" :class="{ 'is-on': turbo }" :aria-pressed="turbo" aria-label="Turbo" title="Turbo" @click="emit('turbo')"><ZapIcon /></button>
        <button type="button" class="fc-knob" aria-label="Pays and rules" title="Pays and rules" @click="emit('info')"><InfoIcon /></button>
        <div class="fc-sound">
          <button type="button" class="fc-knob" aria-label="Sound" title="Sound" :aria-expanded="mixer" @click="emit('unlock'), mixer = !mixer"><component :is="speaker" /></button>
          <div v-if="mixer" class="fc-mixer" role="group" aria-label="Sound">
            <label><span>Sound</span><input v-model="soundOn" type="checkbox"></label>
            <label><span>Effects</span><input v-model.number="volume" type="range" min="0" max="100" :disabled="!soundOn"></label>
            <label><span>Music</span><input v-model.number="musicVolume" type="range" min="0" max="100" :disabled="!soundOn"></label>
          </div>
        </div>
      </div>

      <button type="button" class="fc-buy" :disabled="busy" @click="emit('buy')">Buy dynamite</button>
    </div>
  </div>
</template>

<style scoped>
.fc { position: absolute; inset: auto 0 0; container-type: inline-size; }
.fc-deck {
  position: relative;
  display: grid;
  grid-template-columns: minmax(120px, 1fr) minmax(220px, 1.25fr) 150px minmax(120px, 1.1fr) auto auto;
  grid-template-areas: 'bal bet spin win tools buy';
  align-items: center;
  column-gap: 12px;
  padding: 0 max(12px, calc((100cqi - 1260px) / 2));
  border: solid transparent;
  border-width: 14px 6px 12px;
  border-image: url('/slots/fireinthehole/deck.webp') 62 74 fill / 26px 31px stretch;
  box-shadow: 0 -14px 26px rgb(0 0 0 / 0.45);
}
.fc-bal { grid-area: bal; }
.fc-win { grid-area: win; }
.fc-bet { grid-area: bet; display: grid; grid-template-columns: 50px minmax(0, 1fr) 50px; align-items: center; gap: 6px; }
.fc-spin { grid-area: spin; }
.fc-tools { grid-area: tools; display: flex; gap: 4px; }
.fc-buy { grid-area: buy; }

.fc-well {
  display: grid;
  min-width: 0;
  height: 64px;
  align-content: center;
  justify-items: center;
  border: solid transparent;
  border-width: 7px 12px;
  border-image: url('/slots/fireinthehole/well.webp') 30 fill / 13px stretch;
  text-align: center;
}
.fc-label { display: flex; align-items: center; font-size: 12.5px; font-weight: 600; line-height: 1.2; color: #d9a97a; }
.fc-value { display: block; width: 100%; overflow: hidden; border: 0; background: none; font-family: var(--loud); font-size: 24px; font-variant-numeric: tabular-nums; line-height: 1.2; text-align: center; text-overflow: ellipsis; white-space: nowrap; color: #ffedcf; outline: none; }
input.fc-value { user-select: text; }
.fc-value.is-hot { color: #ffc83d; animation: fc-pop 0.3s ease-out; }
.fc-well.is-short { animation: fc-shake 0.4s; }

.fc-knob { display: grid; width: 50px; height: 50px; flex: none; place-items: center; background: url('/slots/fireinthehole/knob.webp') center / 100% no-repeat; color: #ffd796; transition: transform 0.12s, filter 0.15s; }
.fc-knob :deep(svg) { width: 20px; height: 20px; stroke-width: 2.8; }
.fc-knob:hover:not(:disabled) { filter: brightness(1.18); }
.fc-knob:active:not(:disabled) { transform: scale(0.92); }
.fc-knob:disabled { filter: brightness(0.62) saturate(0.7); }
.fc-knob.is-on { filter: brightness(1.35) saturate(1.3); color: #fff6df; }
.fc-knob.is-on :deep(svg) { filter: drop-shadow(0 0 5px #ff9a2a); }

.fc-spin { position: relative; width: 142px; height: 142px; margin: -44px 0 -10px; justify-self: center; background: url('/slots/fireinthehole/spin.webp') center / contain no-repeat; filter: drop-shadow(0 8px 8px rgb(0 0 0 / 0.5)); transition: filter 0.15s; }
.fc-spin span { display: block; font-family: var(--loud); font-size: 30px; line-height: 1; letter-spacing: 0.02em; text-transform: capitalize; color: #fff3dc; text-shadow: 0 2px 0 #6d0c08, 0 0 12px rgb(90 0 0 / 0.6); transition: transform 0.1s; }
.fc-spin:hover:not(:disabled) { filter: drop-shadow(0 8px 8px rgb(0 0 0 / 0.5)) brightness(1.1); }
.fc-spin:active:not(:disabled) { filter: drop-shadow(0 3px 3px rgb(0 0 0 / 0.5)) brightness(0.86); }
.fc-spin:active:not(:disabled) span { transform: scale(0.92); }
.fc-spin:disabled { filter: grayscale(0.7) brightness(0.7); }

.fc-buy {
  min-height: 56px;
  border: solid transparent;
  border-width: 8px 18px;
  border-image: url('/slots/fireinthehole/pill.webp') 44 fill / 20px stretch;
  font-family: var(--loud);
  font-size: 18px;
  line-height: 1.05;
  white-space: nowrap;
  color: #fff0d2;
  text-shadow: 0 1px 0 #6d0c08;
  transition: transform 0.12s, filter 0.15s;
}
.fc-buy:hover:not(:disabled) { filter: brightness(1.12); }
.fc-buy:active:not(:disabled) { transform: scale(0.96); }
.fc-buy:disabled { filter: brightness(0.6) saturate(0.6); }

.fc-knob:focus-visible, .fc-spin:focus-visible, .fc-buy:focus-visible, .fc-value:focus-visible { outline: 3px solid #ffd796; outline-offset: 1px; border-radius: 16px; }
.fc-spin:focus-visible, .fc-knob:focus-visible { border-radius: 50%; }

.fc-sound { position: relative; }
.fc-mixer { position: absolute; bottom: 58px; right: 0; z-index: 5; display: grid; width: 236px; gap: 4px; padding: 12px 14px; border-radius: 10px; background: #2b170d; box-shadow: 0 0 0 2px #b9803a, 0 14px 34px rgb(0 0 0 / 0.65); font-size: 14px; font-weight: 600; color: #ffe6c2; }
.fc-mixer label { display: grid; min-height: 42px; grid-template-columns: 64px 1fr; align-items: center; }
.fc-mixer input { accent-color: #ff8a2a; }
.fc-mixer input[type='checkbox'] { width: 22px; height: 22px; justify-self: end; }

@container (max-width: 1080px) {
  .fc-deck { grid-template-columns: minmax(96px, 1fr) minmax(200px, 1.3fr) 124px minmax(96px, 1fr) auto auto; column-gap: 7px; }
  .fc-spin { width: 128px; height: 128px; margin: -40px -2px -8px; }
  .fc-spin span { font-size: 26px; }
  .fc-tools { display: grid; grid-template-columns: 1fr 1fr; gap: 0; margin: -8px 0; }
  .fc-knob { width: 46px; height: 46px; }
  .fc-bet { grid-template-columns: 46px minmax(0, 1fr) 46px; gap: 2px; }
  .fc-buy { width: min-content; white-space: normal; font-size: 16px; }
  .fc-value { font-size: 21px; }
}

@container (max-width: 760px) {
  .fc-deck {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) 124px;
    grid-template-areas: 'bal win spin' 'bet bet spin' 'tools tools buy';
    gap: 6px 6px;
    max-width: 560px;
    margin: 0 auto;
    padding: 0 4px;
    border-width: 13px 6px 10px;
  }
  .fc-well { height: 54px; border-width: 5px 9px; }
  .fc-value { font-size: 20px; }
  .fc-label { font-size: 11.5px; }
  .fc-bet { gap: 4px; }
  .fc-spin { width: 132px; height: 132px; margin: -14px -4px -6px; align-self: center; }
  .fc-tools { display: flex; justify-content: space-between; margin: 0; }
  .fc-buy { width: auto; min-height: 48px; border-width: 5px 8px; font-size: 16px; white-space: normal; }
  .fc-mixer { right: 0; }
}
@container (max-width: 385px) {
  .fc-deck { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) 112px; }
  .fc-spin { width: 122px; height: 122px; }
  .fc-label :deep(.slot-bal) { display: none; }
  .fc-knob { width: 44px; height: 44px; }
  .fc-bet { grid-template-columns: 44px minmax(0, 1fr) 44px; }
  .fc-tools { gap: 0; }
}

/* A phone on its side: one thin row, the shaft gets the rest. */
@media (max-height: 480px) {
  .fc-deck { border-width: 8px 6px 4px; }
  .fc-well { height: 46px; border-width: 3px 8px; }
  .fc-label { font-size: 10px; }
  .fc-value { font-size: 17px; }
  .fc-spin { width: 96px; height: 96px; margin: -34px auto -6px; }
  .fc-spin span { font-size: 20px; }
  .fc-tools { display: flex; margin: 0; }
  .fc-knob { width: 44px; height: 44px; }
  .fc-buy { min-height: 46px; font-size: 14px; }
}

@keyframes fc-pop { 40% { transform: scale(1.16); } }
@keyframes fc-shake { 20%, 60% { transform: translateX(-6px); } 40%, 80% { transform: translateX(6px); } }
@media (prefers-reduced-motion: reduce) {
  .fc-value.is-hot, .fc-well.is-short { animation: none; }
}
</style>
