<script setup lang="ts">
import { InfoIcon, LoaderCircleIcon, MinusIcon, PlusIcon, RepeatIcon, SquareIcon, Volume1Icon, Volume2Icon, VolumeXIcon, ZapIcon } from 'lucide-vue-next'
import type { SlotAutoSettings, SlotBuyOption, SlotSpinMode } from '~/utils/slots/slot-controls'
import type { KwDesign, KwDial, KwRect } from '~/utils/slots/krakenways-layout'
import SlotAutoSpinDialog from '~/components/slots/SlotAutoSpinDialog.vue'
import SlotBalanceIcons from '~/components/slots/SlotBalanceIcons.vue'
import SlotBuyDialog from '~/components/slots/SlotBuyDialog.vue'
import SlotCurrencyIcon from '~/components/slots/SlotCurrencyIcon.vue'
import SlotDialog from '~/components/slots/SlotDialog.vue'
import { KRAKEN_BAR_THEME } from '~/utils/slots/slot-themes'
import { kwArt } from '~/utils/slots/krakenways-assets'

/**
 * The bathysphere's own console: live controls laid over the buttons and
 * readouts of the rendered hull, in its design px (the parent scales it).
 */
const props = defineProps<{
    design: KwDesign
    balance: number
    bet: number
    ladder: number[]
    betLocked: boolean
    win: number
    winPulse: number
    spinMode: SlotSpinMode
    spinDisabled: boolean
    autoLeft: number
    turbo: boolean
    buys: SlotBuyOption[]
    busy: boolean
    /** A dialog of the game is open: leave Space alone. */
    blocked: boolean
    /** Returns true when the game used the key itself. */
    interceptSpace: () => boolean
}>()

const emit = defineEmits<{
    'spin': []
    'bet': [value: number]
    'auto-start': [settings: SlotAutoSettings]
    'auto-stop': []
    'toggle-turbo': []
    'buy': [id: string]
    'info': []
    'click': []
}>()

const soundOn = defineModel<boolean>('soundOn', { required: true })
const volume = defineModel<number>('volume', { required: true })
const musicVolume = defineModel<number>('musicVolume', { required: true })

const showAuto = ref(false)
const showBuy = ref(false)
const showBet = ref(false)
const showSound = ref(false)
const autoOn = computed(() => props.autoLeft > 0)
const betMin = computed(() => props.ladder[0]!)
const betMax = computed(() => props.ladder[props.ladder.length - 1]!)

const box = (r: KwRect) => ({ left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` })
const round = (d: KwDial) => ({ left: `${d.x - d.r}px`, top: `${d.y - d.r}px`, width: `${d.r * 2}px`, height: `${d.r * 2}px` })

const spinLabel = computed(() => {
    if (autoOn.value) return `Stop autoplay, ${props.autoLeft} spins left`
    return { spin: 'Spin', stop: 'Hurry the reels', skip: 'Skip', wait: 'Playing' }[props.spinMode]
})
const spinBlocked = computed(() => !autoOn.value && (props.spinMode === 'wait' || (props.spinMode === 'spin' && props.spinDisabled)))
const soundIcon = computed(() => (!soundOn.value || volume.value <= 0 ? VolumeXIcon : volume.value < 40 ? Volume1Icon : Volume2Icon))
const buyFrom = computed(() => Math.min(...props.buys.map(b => b.cost)))

function pressSpin() {
    if (autoOn.value) emit('auto-stop')
    else if (!spinBlocked.value) emit('spin')
}

function pressAuto() {
    emit('click')
    if (autoOn.value) emit('auto-stop')
    else showAuto.value = true
}

function open(target: 'buy' | 'bet' | 'sound') {
    emit('click')
    if (target === 'buy') showBuy.value = true
    if (target === 'bet') {
        draft.value = props.bet
        showBet.value = true
    }
    if (target === 'sound') showSound.value = !showSound.value
}

function step(by: 1 | -1) {
    const next = by > 0 ? props.ladder.find(v => v > props.bet) : props.ladder.findLast(v => v < props.bet)
    emit('bet', next ?? (by > 0 ? betMax.value : betMin.value))
}

// --- typing a bet ------------------------------------------------------------
const draft = ref(props.bet)
const draftText = useAmountInput(draft, { integer: true, shorthand: true })
function setBet(value: number) {
    showBet.value = false
    emit('bet', Math.max(betMin.value, Math.min(betMax.value, value)))
}

// Close what can't be used once a round starts from elsewhere.
watch(() => props.busy, (busy) => {
    if (busy) showBuy.value = showBet.value = false
})

// --- Space -------------------------------------------------------------------
function ignored(e: KeyboardEvent) {
    const typing = e.target instanceof HTMLElement && !!e.target.closest('input, textarea, select, [contenteditable="true"]')
    return e.code !== 'Space' || typing || props.blocked || showAuto.value || showBuy.value || showBet.value
}

function onKeydown(e: KeyboardEvent) {
    if (e.key === 'Escape') showSound.value = false
    if (ignored(e)) return
    e.preventDefault()
    if (e.repeat) return
    // A focused button would click again on keyup.
    if (document.activeElement instanceof HTMLButtonElement) document.activeElement.blur()
    if (!props.interceptSpace()) pressSpin()
}

function onKeyup(e: KeyboardEvent) {
    if (!ignored(e)) e.preventDefault()
}

const soundWrap = ref<HTMLElement>()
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
  <div class="kwc" :class="`is-${design.kind}`" :style="{ width: `${design.w}px`, height: `${design.h}px` }">
    <div class="kwc-read" :style="box(design.balance)">
      <span class="kwc-label"><SlotBalanceIcons />Balance</span>
      <span class="kwc-value">{{ formatNumber(balance) }}</span>
    </div>

    <button type="button" class="kwc-round" :style="round(design.betDown)" aria-label="Lower bet" :disabled="betLocked || bet <= betMin" @click="step(-1)">
      <MinusIcon class="size-5" />
    </button>
    <button type="button" class="kwc-read kwc-read--button" :style="box(design.betValue)" :disabled="betLocked" :aria-label="`Bet ${formatNumber(bet, false)}, choose a bet`" @click="open('bet')">
      <span class="kwc-label">Bet</span>
      <span class="kwc-value">{{ formatNumber(bet) }}</span>
    </button>
    <button type="button" class="kwc-round" :style="round(design.betUp)" aria-label="Raise bet" :disabled="betLocked || bet >= betMax" @click="step(1)">
      <PlusIcon class="size-5" />
    </button>

    <div class="kwc-read kwc-read--win" :class="{ 'is-lit': win > 0 }" :style="box(design.win)" aria-live="polite">
      <span class="kwc-label">Win</span>
      <span :key="winPulse" class="kwc-value" :class="{ 'is-pop': winPulse > 0 && win > 0 }">
        <SlotCurrencyIcon v-if="win > 0" currency="chips" class="kwc-chip" />{{ formatNumber(win) }}
      </span>
    </div>

    <button
      type="button" class="kwc-spin" :class="`is-${autoOn ? 'auto' : spinMode}`" :style="round(design.spin)" :disabled="spinBlocked" :aria-label="spinLabel"
      @click="pressSpin"
    >
      <img :src="kwArt('spin-base')" alt="" class="kwc-spin__dial" draggable="false">
      <img :src="kwArt('spin-prop')" alt="" class="kwc-spin__screw" draggable="false">
      <span v-if="autoOn" class="kwc-spin__count">{{ autoLeft }}</span>
      <span v-else-if="spinMode === 'stop' || spinMode === 'skip'" class="kwc-spin__word">{{ spinMode }}</span>
      <LoaderCircleIcon v-else-if="spinMode === 'wait'" class="kwc-spin__wait animate-spin" />
    </button>

    <button type="button" class="kwc-key" :class="{ 'is-on': autoOn }" :style="box(design.auto)" :disabled="!autoOn && busy" @click="pressAuto">
      <component :is="autoOn ? SquareIcon : RepeatIcon" class="kwc-icon" /><span>{{ autoOn ? 'Stop' : 'Auto' }}</span>
    </button>
    <button type="button" class="kwc-key" :class="{ 'is-on': turbo }" :style="box(design.turbo)" :aria-pressed="turbo" @click="emit('toggle-turbo')">
      <ZapIcon class="kwc-icon" /><span>Turbo</span>
    </button>
    <button type="button" class="kwc-key kwc-key--buy" :style="box(design.buy)" :disabled="busy || autoOn" @click="open('buy')">
      <span class="kwc-buy"><b>Buy the dive</b><i>from {{ formatNumber(buyFrom) }}</i></span>
    </button>
    <button type="button" class="kwc-key" :style="box(design.info)" aria-label="Paytable and rules" title="Paytable and rules" @click="emit('info')">
      <InfoIcon class="kwc-icon" />
    </button>
    <div ref="soundWrap" class="kwc-sound" :style="box(design.sound)">
      <button type="button" class="kwc-key kwc-key--fill" aria-label="Sound settings" title="Sound" :aria-expanded="showSound" @click="open('sound')">
        <component :is="soundIcon" class="kwc-icon" />
      </button>
      <Transition name="kwc-pop">
        <div v-if="showSound" class="kwc-panel" role="group" aria-label="Sound settings">
          <button type="button" role="switch" class="kwc-panel__row" :aria-checked="soundOn" @click="soundOn = !soundOn">
            <span>Sound</span><span class="kwc-switch" :class="{ 'is-on': soundOn }" />
          </button>
          <label class="kwc-panel__row"><span>Effects</span><input v-model.number="volume" type="range" min="0" max="100" :disabled="!soundOn"></label>
          <label class="kwc-panel__row"><span>Music</span><input v-model.number="musicVolume" type="range" min="0" max="100" :disabled="!soundOn"></label>
        </div>
      </Transition>
    </div>

    <SlotAutoSpinDialog v-model:open="showAuto" :theme="KRAKEN_BAR_THEME" :balance="balance" :spin-cost="bet" @start="emit('auto-start', $event)" />
    <SlotBuyDialog v-model:open="showBuy" :theme="KRAKEN_BAR_THEME" :options="buys" :balance="balance" @buy="emit('buy', $event)" />
    <SlotDialog v-model:open="showBet" :theme="KRAKEN_BAR_THEME" title="Bet per spin">
      <div class="kwb-grid">
        <button v-for="v in ladder" :key="v" type="button" class="kwb-chip" :class="{ 'is-on': v === bet }" :disabled="v > balance" @click="setBet(v)">
          {{ formatNumber(v) }}
        </button>
      </div>
      <form class="kwb-own" @submit.prevent="setBet(draft)">
        <input v-model="draftText" inputmode="decimal" autocomplete="off" aria-label="Your own bet" class="kwb-input">
        <button type="submit" class="kwb-set">Set bet</button>
      </form>
    </SlotDialog>
  </div>
</template>

<style scoped>
.kwc {
  position: absolute;
  inset: 0 auto auto 0;
  pointer-events: none;
  font-family: 'Cinzel', Georgia, serif;
  color: #ffdfae;
  user-select: none;
}

.kwc > * { position: absolute; pointer-events: auto; }

.kwc-read {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 1px;
  min-width: 0;
  padding: 0 8px;
  overflow: hidden;
  border-radius: 9px;
}

.kwc-read--button { cursor: pointer; }
.kwc-read--button:hover:not(:disabled) { background: rgb(255 170 80 / 0.12); }
.kwc-read--button:disabled { cursor: default; }

.kwc-label {
  display: flex;
  align-items: center;
  font-size: 9px;
  font-weight: 900;
  line-height: 1;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: #c79a68;
}

/* The figures glow like filaments behind dark glass. */
.kwc-value {
  display: flex;
  align-items: center;
  gap: 0.22em;
  font-family: 'Alfa Slab One', Georgia, serif;
  font-size: 19px;
  line-height: 1.15;
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.02em;
  color: #ffd9a0;
  text-shadow: 0 0 6px rgb(255 140 40 / 0.85), 0 0 18px rgb(255 110 20 / 0.5);
}

.kwc-read--win .kwc-value { color: #a98a66; text-shadow: none; }
.kwc-read--win.is-lit .kwc-value { color: #ffe9c2; text-shadow: 0 0 8px rgb(255 150 50 / 0.95), 0 0 26px rgb(255 110 20 / 0.7); }
.kwc-chip { font-size: 0.72em; }
.is-wide .kwc-read--win .kwc-value { font-size: 44px; }
.is-wide .kwc-read--win .kwc-label { font-size: 11px; }
.kwc-value.is-pop { animation: kwc-pop 0.38s cubic-bezier(0.2, 1.8, 0.4, 1); }

.kwc-round {
  display: grid;
  place-items: center;
  border-radius: 999px;
  color: #ffd9a0;
  background: url('/slots/krakenways/btn-round.webp') center / 100% 100%;
  transition: transform 0.1s, filter 0.15s;
}

/* A thumb-sized target round the smaller brass knobs. */
.kwc-round::before { content: ''; position: absolute; inset: -6px; border-radius: 999px; }

.kwc-key {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  border: 0 solid transparent;
  border-image: url('/slots/krakenways/btn-plate.webp') 44 fill / 15px;
  font-size: 9.5px;
  font-weight: 900;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: #ffdfae;
  text-shadow: 0 1px 2px rgb(0 0 0 / 0.8);
  transition: transform 0.1s, filter 0.15s;
}

.kwc-icon { width: 17px; height: 17px; filter: drop-shadow(0 1px 1px rgb(0 0 0 / 0.7)); }
.is-wide .kwc-icon { width: 20px; height: 20px; }
.kwc-round:hover:not(:disabled), .kwc-key:hover:not(:disabled) { filter: brightness(1.22); }
.kwc-round:active:not(:disabled), .kwc-key:active:not(:disabled) { transform: translateY(1px) scale(0.96); }
.kwc-round:disabled, .kwc-key:disabled { filter: brightness(0.55) saturate(0.6); cursor: not-allowed; }
.kwc-key.is-on { color: #fff3da; filter: brightness(1.3) drop-shadow(0 0 7px rgb(255 150 50 / 0.85)); }

.kwc-key--buy { border-image-source: url('/slots/krakenways/btn-plate-red.webp'); }
.kwc-buy { display: flex; flex-direction: column; align-items: center; gap: 2px; }
.kwc-buy b { font-size: 12px; letter-spacing: 0.08em; line-height: 1; white-space: nowrap; }
.kwc-buy i { font: 13px/1 'Alfa Slab One', Georgia, serif; letter-spacing: 0.02em; text-transform: none; }
.is-tall .kwc-buy b { font-size: 10px; }
.is-tall .kwc-buy i { font-size: 11px; }

.kwc-spin { display: grid; place-items: center; border-radius: 999px; cursor: pointer; transition: transform 0.12s, filter 0.2s; }
.kwc-spin > * { grid-area: 1 / 1; }
.kwc-spin__dial { width: 100%; height: 100%; filter: brightness(1.1) saturate(1.1); }
.kwc-spin__screw { width: 88%; height: 88%; filter: drop-shadow(0 3px 5px rgb(60 14 0 / 0.75)); }
.kwc-spin::after { content: ''; position: absolute; inset: -6px; border-radius: 999px; box-shadow: 0 0 30px 5px rgb(255 130 30 / 0.5); opacity: 0.55; pointer-events: none; }
.kwc-spin.is-spin:not(:disabled)::after { animation: kwc-breathe 2.4s ease-in-out infinite; }
.kwc-spin.is-spin:hover:not(:disabled) .kwc-spin__screw { transform: rotate(120deg); transition: transform 0.7s cubic-bezier(0.3, 1.4, 0.5, 1); }
.kwc-spin:active:not(:disabled) { transform: scale(0.95); }
.kwc-spin.is-stop .kwc-spin__screw, .kwc-spin.is-skip .kwc-spin__screw, .kwc-spin.is-wait .kwc-spin__screw, .kwc-spin.is-auto .kwc-spin__screw { animation: kwc-turn 0.62s linear infinite; opacity: 0.5; }
.kwc-spin:disabled { cursor: default; filter: brightness(0.7); }
.kwc-spin:disabled::after { opacity: 0.1; }

.kwc-spin__word, .kwc-spin__count {
  font-family: 'Alfa Slab One', Georgia, serif;
  text-transform: uppercase;
  color: #fff4dc;
  text-shadow: 0 2px 0 #6d2405, 0 0 12px rgb(60 14 0 / 0.9);
}

.kwc-spin__word { font-size: 21px; }
.kwc-spin__count { font-size: 30px; }
.is-tall .kwc-spin__word { font-size: 17px; }
.is-tall .kwc-spin__count { font-size: 23px; }
.kwc-spin__wait { width: 34px; height: 34px; color: #fff4dc; }
.kwc :is(button):focus-visible { outline: 2px solid #ffd9a0; outline-offset: 2px; }

.kwc-key--fill { width: 100%; height: 100%; }

.kwc-panel {
  position: absolute;
  right: 0;
  bottom: calc(100% + 12px);
  z-index: 5;
  width: 232px;
  padding: 8px 14px;
  border-radius: 14px;
  background: linear-gradient(180deg, #0c3a48, #04161f);
  box-shadow: 0 0 0 2px #a9713a, 0 16px 40px rgb(0 0 0 / 0.6);
}

.kwc-panel__row { display: flex; align-items: center; justify-content: space-between; gap: 14px; width: 100%; min-height: 44px; font-size: 13px; font-weight: 700; }
.kwc-panel__row input { width: 128px; accent-color: #ffb45e; }
.kwc-switch { position: relative; width: 44px; height: 24px; border-radius: 999px; background: rgb(255 255 255 / 0.16); transition: background-color 0.15s; }
.kwc-switch::after { content: ''; position: absolute; top: 3px; left: 3px; width: 18px; height: 18px; border-radius: 999px; background: #fff1dc; transition: transform 0.15s; }
.kwc-switch.is-on { background: #e07a20; }
.kwc-switch.is-on::after { transform: translateX(20px); }
.kwc-pop-enter-active, .kwc-pop-leave-active { transition: opacity 0.15s, transform 0.15s; }
.kwc-pop-enter-from, .kwc-pop-leave-to { opacity: 0; transform: translateY(6px); }

.kwb-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
.kwb-chip, .kwb-set {
  min-height: 46px;
  border-radius: 12px;
  font: 15px 'Alfa Slab One', Georgia, serif;
  color: #ffdfae;
  background: rgb(116 206 214 / 0.1);
  transition: background-color 0.15s;
}
.kwb-chip:hover:not(:disabled) { background: rgb(116 206 214 / 0.2); }
.kwb-chip.is-on, .kwb-set { color: #241003; background: linear-gradient(180deg, #ffc67a, #d06a18); }
.kwb-chip:disabled { opacity: 0.35; cursor: not-allowed; }
.kwb-own { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px; margin-top: 14px; }
.kwb-input { min-width: 0; height: 46px; padding: 0 14px; border-radius: 12px; font: 16px 'Alfa Slab One', Georgia, serif; color: #ffdfae; background: rgb(0 0 0 / 0.35); box-shadow: inset 0 0 0 1px rgb(224 162 90 / 0.4); outline: none; }
.kwb-input:focus { box-shadow: inset 0 0 0 2px #ffb45e; }
.kwb-set { padding: 0 20px; }

@keyframes kwc-pop { 0% { transform: scale(1); } 40% { transform: scale(1.22); } 100% { transform: scale(1); } }
@keyframes kwc-turn { to { transform: rotate(360deg); } }
@keyframes kwc-breathe { 50% { opacity: 1; } }

@media (prefers-reduced-motion: reduce) {
  .kwc-spin__screw, .kwc-spin::after, .kwc-value { animation: none !important; }
}
</style>
