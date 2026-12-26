<script setup lang="ts">
import { InfoIcon, MinusIcon, PlusIcon, RepeatIcon, SquareIcon, Volume2Icon, VolumeXIcon, ZapIcon } from 'lucide-vue-next'
// The console in front of the machine: lacquer, chrome, three LED meters and
// push buttons that light up when they can be pressed. Same jobs as the shared
// slot control bar (Space spins, stops or skips), built as part of the cabinet.
import SlotAutoSpinDialog from '~/components/slots/SlotAutoSpinDialog.vue'
import SlotBalanceIcons from '~/components/slots/SlotBalanceIcons.vue'
import SlotBuyDialog from '~/components/slots/SlotBuyDialog.vue'
import NovaLed from '~/components/games/nova7s/NovaLed.vue'
import { formatCoins, formatCoinsExact } from '#shared/money'
import { slotThemeVars, type SlotAutoSettings, type SlotBuyOption, type SlotSpinMode, type SlotTheme } from '~/utils/slots/slot-controls'

const props = defineProps<{
    theme: SlotTheme
    balance: number
    bet: number
    betMin: number
    betMax: number
    betLocked: boolean
    win: number
    spinMode: SlotSpinMode
    spinDisabled: boolean
    autoLeft: number
    autoDisabled: boolean
    turbo: boolean
    buys: SlotBuyOption[]
    buyDisabled: boolean
    spaceBlocked: boolean
    /** Bump to flash the balance: not enough for this bet. */
    shortfall: number
    interceptSpace?: () => boolean
}>()

const emit = defineEmits<{
    'spin': []
    'bet-down': []
    'bet-up': []
    'bet-max': []
    'bet-set': [value: number]
    'auto-start': [settings: SlotAutoSettings]
    'auto-stop': []
    'toggle-turbo': []
    'buy': [id: string]
    'info': []
    'ui-click': []
}>()

const soundOn = defineModel<boolean>('soundOn', { required: true })
const volume = defineModel<number>('volume', { required: true })
const musicVolume = defineModel<number>('musicVolume', { required: true })

const autoOn = computed(() => props.autoLeft > 0)
const showAuto = ref(false)
const showBuy = ref(false)
const showSound = ref(false)
const soundWrap = ref<HTMLElement>()

// --- bet -------------------------------------------------------------------
const editing = ref(false)
const draft = ref(props.bet)
const draftText = useAmountInput(draft, { integer: true, shorthand: true })
const betInput = ref<HTMLInputElement>()

function editBet() {
    if (props.betLocked) return
    draft.value = props.bet
    draftText.value = String(props.bet)
    editing.value = true
    nextTick(() => {
        betInput.value?.focus()
        betInput.value?.select()
    })
}

function commitBet() {
    if (!editing.value) return
    editing.value = false
    if (draft.value > 0 && draft.value !== props.bet) emit('bet-set', draft.value)
}

watch(() => props.betLocked, (locked) => {
    if (locked) editing.value = false
})
watch(() => props.buyDisabled, (disabled) => {
    if (disabled) showBuy.value = false
})

// --- buttons ---------------------------------------------------------------
const spinBlocked = computed(() => !autoOn.value && (props.spinMode === 'wait' || (props.spinMode === 'spin' && props.spinDisabled)))
const spinLabel = computed(() => {
    if (autoOn.value) return `Stop autoplay, ${props.autoLeft} spins left`
    return { spin: 'Spin', stop: 'Stop the reels', skip: 'Skip', wait: 'Playing' }[props.spinMode]
})
const spinText = computed(() => (autoOn.value ? 'Stop' : { spin: 'Spin', stop: 'Stop', skip: 'Skip', wait: '…' }[props.spinMode]))

function pressSpin() {
    if (autoOn.value) emit('auto-stop')
    else if (!spinBlocked.value) emit('spin')
}

function pressAuto() {
    if (autoOn.value) emit('auto-stop')
    else if (!props.autoDisabled) {
        emit('ui-click')
        showAuto.value = true
    }
}

function pressBuy() {
    if (props.buyDisabled) return
    emit('ui-click')
    showBuy.value = true
}

const buyFrom = computed(() => formatNumber(Math.min(...props.buys.map(buy => buy.cost))))

// --- keyboard and outside taps ----------------------------------------------
function typing(target: EventTarget | null) {
    return target instanceof HTMLElement && !!target.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]')
}

function ignored(e: KeyboardEvent) {
    return e.code !== 'Space' || typing(e.target) || props.spaceBlocked || showAuto.value || showBuy.value
}

function onKeydown(e: KeyboardEvent) {
    if (e.key === 'Escape') showSound.value = false
    if (ignored(e)) return
    e.preventDefault()
    if (e.repeat) return
    // A focused button would click again on keyup.
    if (document.activeElement instanceof HTMLButtonElement) document.activeElement.blur()
    if (props.interceptSpace?.()) return
    pressSpin()
}

function onKeyup(e: KeyboardEvent) {
    if (!ignored(e)) e.preventDefault()
}

function onPointerDown(e: PointerEvent) {
    if (showSound.value && !soundWrap.value?.contains(e.target as Node)) showSound.value = false
}

onMounted(() => {
    window.addEventListener('keydown', onKeydown)
    window.addEventListener('keyup', onKeyup)
    window.addEventListener('pointerdown', onPointerDown, { capture: true })
})
onBeforeUnmount(() => {
    window.removeEventListener('keydown', onKeydown)
    window.removeEventListener('keyup', onKeyup)
    window.removeEventListener('pointerdown', onPointerDown, { capture: true })
})
</script>

<template>
  <div class="nd" :style="slotThemeVars(theme)">
    <div class="nd-row">
      <div class="nd-meter nd-a-bal" :class="{ 'is-short': shortfall > 0 }" :key="`short${shortfall}`">
        <span class="nd-label"><SlotBalanceIcons />Balance</span>
        <span class="nd-glass" :title="formatCoinsExact(balance)">
          <NovaLed :text="formatCoins(balance)" :cells="8" />
          <span class="sr-only">{{ formatCoins(balance) }}</span>
        </span>
      </div>

      <div class="nd-bet nd-a-bet">
        <button type="button" class="nd-key nd-key--ivory" aria-label="Lower bet" :disabled="betLocked || bet <= betMin" @click="emit('bet-down')">
          <MinusIcon class="nd-icon" />
        </button>
        <div class="nd-meter">
          <span class="nd-label">Bet</span>
          <input
            v-if="editing"
            ref="betInput"
            v-model="draftText"
            class="nd-glass nd-input"
            inputmode="decimal"
            autocomplete="off"
            aria-label="Bet amount"
            @blur="commitBet"
            @keydown.enter.prevent="($event.target as HTMLInputElement).blur()"
            @keydown.esc.prevent="editing = false"
          >
          <button v-else type="button" class="nd-glass nd-glass--bet" :disabled="betLocked" :aria-label="`Bet ${formatCoins(bet)}, click to type a bet`" title="Click to type a bet (10k, 2,5m)" @click="editBet">
            <NovaLed :text="formatCoins(bet)" :cells="6" tone="amber" />
          </button>
        </div>
        <button type="button" class="nd-key nd-key--ivory" aria-label="Raise bet" :disabled="betLocked || bet >= betMax" @click="emit('bet-up')">
          <PlusIcon class="nd-icon" />
        </button>
      </div>

      <button type="button" class="nd-key nd-key--ivory nd-a-max" aria-label="Max bet" :disabled="betLocked" @click="emit('bet-max')">
        <span class="nd-cap">Max</span>
      </button>

      <button type="button" class="nd-spin nd-a-spin" :class="{ 'is-lit': !spinBlocked, 'is-idle': !autoOn && spinMode === 'spin' && !spinBlocked }" :disabled="spinBlocked" :aria-label="spinLabel" @click="pressSpin">
        <span v-if="autoOn" class="nd-spin__count">{{ autoLeft }}</span>
        <span class="nd-spin__text">{{ spinText }}</span>
      </button>

      <button type="button" class="nd-key nd-key--ivory nd-a-auto" :class="{ 'is-on': autoOn }" :disabled="!autoOn && autoDisabled" :aria-label="autoOn ? 'Stop autoplay' : 'Autoplay'" @click="pressAuto">
        <component :is="autoOn ? SquareIcon : RepeatIcon" class="nd-icon nd-icon--sm" /><span class="nd-cap">Auto</span>
      </button>
      <button type="button" class="nd-key nd-key--ivory nd-a-turbo" :class="{ 'is-on': turbo }" :aria-pressed="turbo" aria-label="Turbo" @click="emit('toggle-turbo')">
        <ZapIcon class="nd-icon nd-icon--sm" /><span class="nd-cap">Turbo</span>
      </button>

      <div class="nd-meter nd-a-win">
        <span class="nd-label">Win paid</span>
        <span class="nd-glass" aria-live="polite" :title="formatCoinsExact(win)">
          <NovaLed :text="formatCoins(win)" :cells="8" :glow="win > 0 ? 1.4 : 0.7" />
          <span class="sr-only">{{ win > 0 ? formatCoins(win) : '' }}</span>
        </span>
      </div>

      <button type="button" class="nd-key nd-key--amber nd-a-buy is-on" :disabled="buyDisabled" :aria-label="`Buy a feature, from ${buyFrom}`" @click="pressBuy">
        <span class="nd-cap nd-cap--buy">Buy feature</span><span class="nd-buy">{{ buyFrom }}</span>
      </button>

      <button type="button" class="nd-key nd-key--dark nd-a-info" aria-label="Paytable and rules" title="Paytable and rules" @click="emit('info')">
        <InfoIcon class="nd-icon" />
      </button>
      <div ref="soundWrap" class="nd-sound nd-a-sound">
        <button type="button" class="nd-key nd-key--dark" :aria-expanded="showSound" aria-haspopup="true" aria-label="Sound settings" title="Sound" @click="showSound = !showSound; emit('ui-click')">
          <component :is="soundOn ? Volume2Icon : VolumeXIcon" class="nd-icon" />
        </button>
        <Transition name="nd-pop">
          <div v-if="showSound" class="nd-panel" role="group" aria-label="Sound settings">
            <button type="button" role="switch" class="nd-panel__row" :aria-checked="soundOn" @click="soundOn = !soundOn">
              <span>Sound</span><span class="nd-switch" :class="{ 'is-on': soundOn }" />
            </button>
            <label class="nd-panel__row"><span>Machine</span><input v-model.number="volume" type="range" min="0" max="100" :disabled="!soundOn" aria-label="Effects volume" :style="{ '--fill': `${volume}%` }"></label>
            <label class="nd-panel__row"><span>Music</span><input v-model.number="musicVolume" type="range" min="0" max="100" :disabled="!soundOn" aria-label="Music volume" :style="{ '--fill': `${musicVolume}%` }"></label>
          </div>
        </Transition>
      </div>
    </div>

    <SlotAutoSpinDialog v-model:open="showAuto" :theme="theme" :spin-cost="bet" :balance="balance" @start="emit('auto-start', $event)" />
    <SlotBuyDialog v-model:open="showBuy" :theme="theme" :options="buys" :balance="balance" @buy="emit('buy', $event)" />
  </div>
</template>

<style scoped>
.nd {
  container: nd / inline-size;
  position: relative;
  color: #ffe9c8;
  font-family: Audiowide, system-ui, sans-serif;
  /* One slice of the rendered console, stretched along its length, and the light from above. */
  background:
    radial-gradient(46% 120% at 50% 0%, rgb(255 150 70 / 0.2), transparent 70%),
    linear-gradient(90deg, rgb(12 0 2 / 0.88), rgb(24 0 3 / 0.38) 38% 62%, rgb(12 0 2 / 0.88)),
    url('/slots/nova7s/deck.webp') 0 0 / 100% 100%;
  filter: drop-shadow(0 -10px 22px rgb(0 0 0 / 0.55));
}

.nd-row {
  display: grid;
  width: min(100%, 1320px);
  margin: 0 auto;
  grid-template-columns: 58px 58px minmax(120px, 1fr) auto auto 124px auto auto minmax(120px, 1fr) minmax(126px, auto);
  grid-template-areas: 'info sound bal bet max spin loop turbo win buy';
  align-items: center;
  gap: 10px;
  padding: 26px 20px 16px;
}

.nd-a-bal { grid-area: bal; }
.nd-a-bet { grid-area: bet; }
.nd-a-max { grid-area: max; }
.nd-a-spin { grid-area: spin; }
.nd-a-auto { grid-area: loop; }
.nd-a-turbo { grid-area: turbo; }
.nd-a-win { grid-area: win; }
.nd-a-buy { grid-area: buy; }
.nd-a-info { grid-area: info; }
.nd-a-sound { grid-area: sound; }

/* ── meters ── */
.nd-meter { display: flex; min-width: 0; flex-direction: column; gap: 4px; }
.nd-label {
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 10px;
  letter-spacing: 0.16em;
  line-height: 14px;
  text-transform: uppercase;
  color: #ffdcae;
  text-shadow: 0 1px 0 #3a0207;
}
.nd-glass {
  display: block;
  width: 100%;
  height: 50px;
  overflow: hidden;
  border-radius: 10px;
  background: linear-gradient(180deg, #050102 0%, #170405 100%);
  box-shadow: inset 0 3px 9px #000, inset 0 -1px 0 rgb(255 190 140 / 0.12), 0 0 0 2px #1a0204, 0 0 0 3.5px #b9a49a, 0 2px 0 3px rgb(255 255 255 / 0.25);
}
.nd-glass--bet, .nd-input { width: 128px; }
.nd-glass--bet { cursor: text; }
.nd-glass--bet:disabled { cursor: default; }
.nd-input { padding: 0 10px; font: 400 20px Audiowide, sans-serif; text-align: right; color: #ffb765; outline: none; }
.nd-bet { display: flex; align-items: flex-end; gap: 8px; }
.is-short .nd-glass { animation: nd-short 0.5s; }

/* ── keys: rendered caps, dark until they can be pressed ── */
.nd-key {
  position: relative;
  display: flex;
  width: 58px;
  height: 52px;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 1px;
  color: #2a0a08;
  background: var(--cap) center / 100% 100% no-repeat;
  transition: transform 0.08s, filter 0.15s;
}
.nd-key--ivory { --cap: url('/slots/nova7s/btn-ivory.webp'); --lit: url('/slots/nova7s/btn-ivory-on.webp'); }
.nd-key--amber { --cap: url('/slots/nova7s/btn-amber.webp'); --lit: url('/slots/nova7s/btn-amber-on.webp'); }
.nd-key--dark { --cap: url('/slots/nova7s/btn-red.webp'); --lit: url('/slots/nova7s/btn-red-on.webp'); color: #ffe9c8; }
.nd-key::before {
  position: absolute;
  inset: 0;
  background: var(--lit) center / 100% 100% no-repeat;
  content: '';
  opacity: 0;
  transition: opacity 0.12s;
}
.nd-key > * { position: relative; }
.nd-key.is-on::before, .nd-key:hover:not(:disabled)::before { opacity: 1; }
.nd-key.is-on { filter: drop-shadow(0 0 9px rgb(255 150 60 / 0.75)); }
.nd-key:active:not(:disabled) { transform: translateY(2px) scale(0.96); }
.nd-key:disabled { filter: brightness(0.55) saturate(0.6); cursor: not-allowed; }
.nd-icon { width: 20px; height: 20px; stroke-width: 2.6; }
.nd-icon--sm { width: 16px; height: 16px; }
.nd-cap { font-size: 10px; letter-spacing: 0.04em; line-height: 1; text-transform: uppercase; }

.nd-a-buy { width: 100%; min-width: 126px; height: 58px; gap: 4px; background: none; }
.nd-a-buy, .nd-a-buy::before {
  border-radius: 14px;
  background: linear-gradient(180deg, #ffbe5c, #ff8a14 48%, #b9500a);
  box-shadow: inset 0 2px 1px rgb(255 255 255 / 0.65), inset 0 -4px 7px rgb(120 30 0 / 0.55), 0 0 0 2px #200406, 0 0 0 4px #cfc4c0, 0 0 0 5px #5a4a48;
}
.nd-cap--buy { font-size: 11px; }
.nd-buy { font-size: 17px; line-height: 1; }

.nd-spin {
  position: relative;
  display: flex;
  width: 124px;
  height: 124px;
  margin: -34px 0 -14px;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  color: #fff1d8;
  background: url('/slots/nova7s/btn-spin.webp') center / 100% 100% no-repeat;
  text-shadow: 0 2px 3px rgb(80 0 0 / 0.8);
  transition: transform 0.08s;
}
.nd-spin::before {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  background: url('/slots/nova7s/btn-spin-on.webp') center / 100% 100% no-repeat;
  content: '';
  opacity: 0;
  transition: opacity 0.12s;
}
.nd-spin.is-lit::before { opacity: 1; }
.nd-spin.is-idle::before { animation: nd-breathe 2.4s ease-in-out infinite; }
.nd-spin.is-lit { filter: drop-shadow(0 0 16px rgb(255 60 30 / 0.6)); }
.nd-spin > * { position: relative; }
.nd-spin:active:not(:disabled) { transform: translateY(3px) scale(0.96); }
.nd-spin:disabled { cursor: default; }
.nd-spin__text { font-size: 21px; letter-spacing: 0.06em; text-transform: uppercase; }
.nd-spin__count { font-size: 26px; line-height: 1; }
.nd-spin__count + .nd-spin__text { font-size: 13px; }

.nd :is(button, input):focus-visible { outline: 2px solid #ffd9a0; outline-offset: 3px; border-radius: 12px; }

/* ── sound ── */
.nd-sound { position: relative; }
.nd-panel {
  position: absolute;
  bottom: calc(100% + 18px);
  left: 0;
  z-index: 30;
  display: grid;
  width: 232px;
  gap: 12px;
  padding: 14px 16px;
  border-radius: 14px;
  font-family: Inter, system-ui, sans-serif;
  background: #1c0508;
  box-shadow: 0 0 0 2px #b9a49a, 0 20px 50px rgb(0 0 0 / 0.7);
}
.nd-panel__row { display: flex; align-items: center; justify-content: space-between; gap: 12px; font-size: 14px; font-weight: 600; }
.nd-panel input { width: 116px; height: 4px; border-radius: 4px; appearance: none; background: linear-gradient(90deg, #ff9d2e var(--fill), rgb(255 233 200 / 0.18) var(--fill)); }
.nd-panel input:disabled { opacity: 0.4; }
.nd-panel input::-webkit-slider-thumb { width: 18px; height: 18px; border-radius: 50%; appearance: none; background: #ffe9c8; }
.nd-panel input::-moz-range-thumb { width: 18px; height: 18px; border: 0; border-radius: 50%; background: #ffe9c8; }
.nd-switch { position: relative; width: 40px; height: 22px; border-radius: 22px; background: rgb(255 233 200 / 0.18); transition: background-color 0.15s; }
.nd-switch::after { position: absolute; top: 2px; left: 2px; width: 18px; height: 18px; border-radius: 50%; background: #ffe9c8; content: ''; transition: transform 0.15s; }
.nd-switch.is-on { background: #ff9d2e; }
.nd-switch.is-on::after { transform: translateX(18px); }
.nd-pop-enter-active, .nd-pop-leave-active { transition: opacity 0.14s, transform 0.16s; }
.nd-pop-enter-from, .nd-pop-leave-to { opacity: 0; transform: translateY(8px); }

@keyframes nd-breathe { 0%, 100% { opacity: 0.25; } 50% { opacity: 1; } }
@keyframes nd-short { 0%, 60% { box-shadow: inset 0 0 0 3px #ff2413; } 30%, 100% { box-shadow: none; } }

/* ── narrower desks ── */
@container nd (max-width: 1120px) {
  .nd-row { grid-template-columns: 50px 50px minmax(100px, 1fr) auto auto 108px auto auto minmax(100px, 1fr) minmax(104px, auto); gap: 7px; padding: 24px 12px 14px; }
  .nd-key { width: 50px; }
  .nd-a-buy { width: 100%; min-width: 104px; }
  .nd-spin { width: 108px; height: 108px; }
  .nd-glass--bet, .nd-input { width: 104px; }
  .nd-label { font-size: 9px; letter-spacing: 0.1em; }
}

/* ── phones and small frames: three rows, every key thumb-sized ── */
@container nd (max-width: 880px) {
  .nd-row {
    width: min(100%, 520px);
    grid-template-columns: repeat(12, minmax(0, 1fr));
    grid-template-areas:
      'bal bal bal bal bal bal win win win win win win'
      'bet bet bet bet bet bet spin spin spin spin loop loop'
      'bet bet bet bet bet bet spin spin spin spin turbo turbo'
      'info info sound sound max max buy buy buy buy buy buy';
    gap: 8px;
    padding: 19px 12px max(12px, env(safe-area-inset-bottom));
  }
  .nd-label { font-size: 9px; line-height: 12px; }
  .nd-meter { gap: 3px; }
  .nd-glass { height: 38px; }
  .nd-bet { align-self: center; gap: 5px; }
  .nd-bet .nd-meter { flex: 1; }
  .nd-glass--bet, .nd-input { width: 100%; }
  .nd-key { width: 100%; height: 46px; background-size: 100% 100%; }
  .nd-cap { letter-spacing: 0; }
  .nd-bet .nd-key { width: 46px; flex-shrink: 0; }
  .nd-sound .nd-key { width: 100%; }
  .nd-spin { width: 106px; height: 106px; margin: -4px auto; }
  .nd-a-buy { height: 44px; flex-direction: row; gap: 10px; }
  .nd-panel { bottom: calc(100% + 12px); left: -60px; }
}

@media (prefers-reduced-motion: reduce) {
  .nd-spin.is-idle::before { animation: none; opacity: 1; }
}
</style>
