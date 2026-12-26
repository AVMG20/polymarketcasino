<script setup lang="ts">
// The deck under both Trash Panda slots, inked like the rest: a bet, a big red button and what you won.
import { InfoIcon, MinusIcon, PlusIcon, RepeatIcon, RotateCwIcon, SquareIcon, Volume1Icon, Volume2Icon, VolumeXIcon, ZapIcon } from 'lucide-vue-next'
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
    buyLabel: string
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

function outside(event: PointerEvent) {
    if (mixer.value && !(event.target as HTMLElement).closest('.ic-sound')) mixer.value = false
}
onMounted(() => window.addEventListener('pointerdown', outside, true))
onBeforeUnmount(() => window.removeEventListener('pointerdown', outside, true))

defineExpose({ closeMixer: () => (mixer.value = false) })
</script>

<template>
  <div class="ic">
    <div class="ic-deck">
      <div :key="`b${poor}`" class="ic-well ic-bal" :class="{ 'is-short': poor }">
        <span class="ic-label"><SlotBalanceIcons />Balance</span>
        <span class="ic-value" :title="formatCoinsExact(balance)">{{ formatNumber(balance) }}</span>
      </div>
      <div class="ic-bet">
        <button type="button" class="ic-knob" aria-label="Lower bet" :disabled="busy || bet <= minBet" @click="down"><MinusIcon /></button>
        <div class="ic-well">
          <span class="ic-label">Bet</span>
          <input v-if="editing" ref="input" v-model="draftText" class="ic-value" inputmode="decimal" autocomplete="off" aria-label="Bet" @blur="commit" @keydown.enter.prevent="($event.target as HTMLInputElement).blur()" @keydown.esc.prevent.stop="editing = false">
          <button v-else type="button" class="ic-value" :disabled="busy" title="Click to type a bet (10k, 2,5m)" :aria-label="`Bet ${formatNumber(bet, false)}, click to type`" @click="edit">{{ formatNumber(bet) }}</button>
        </div>
        <button type="button" class="ic-knob" aria-label="Raise bet" :disabled="busy || bet >= maxBet" @click="up"><PlusIcon /></button>
      </div>

      <button type="button" class="ic-spin" :class="`is-${mode}`" :disabled="loading" :aria-label="label" @click="emit('press')">
        <RotateCwIcon v-if="mode === 'spin'" class="ic-round" />
        <span v-else>{{ mode === 'auto' ? autoLeft : mode }}</span>
      </button>

      <div class="ic-well ic-win" aria-live="off">
        <span class="ic-label">Win</span>
        <span :key="pop" class="ic-value" :class="{ 'is-hot': win > 0 }">{{ winText }}</span>
      </div>

      <div class="ic-tools">
        <button type="button" class="ic-knob" :class="{ 'is-on': mode === 'auto' }" :aria-label="mode === 'auto' ? 'Stop autoplay' : 'Autoplay'" title="Autoplay" @click="emit('auto')"><component :is="mode === 'auto' ? SquareIcon : RepeatIcon" /></button>
        <button type="button" class="ic-knob" :class="{ 'is-on': turbo }" :aria-pressed="turbo" aria-label="Turbo" title="Turbo" @click="emit('turbo')"><ZapIcon /></button>
        <button type="button" class="ic-knob" aria-label="Pays and rules" title="Pays and rules" @click="emit('info')"><InfoIcon /></button>
        <div class="ic-sound">
          <button type="button" class="ic-knob" aria-label="Sound" title="Sound" :aria-expanded="mixer" @click="emit('unlock'), mixer = !mixer"><component :is="speaker" /></button>
          <div v-if="mixer" class="ic-mixer" role="group" aria-label="Sound">
            <label><span>Sound</span><input v-model="soundOn" type="checkbox"></label>
            <label><span>Effects</span><input v-model.number="volume" type="range" min="0" max="100" :disabled="!soundOn"></label>
            <label><span>Music</span><input v-model.number="musicVolume" type="range" min="0" max="100" :disabled="!soundOn"></label>
          </div>
        </div>
      </div>

      <button type="button" class="ic-buy" :disabled="busy" @click="emit('buy')">{{ buyLabel }}</button>
    </div>
  </div>
</template>

<style scoped>
.ic { --ink: #1c1420; position: absolute; inset: auto 0 0; container-type: inline-size; }
.ic-deck {
  position: relative;
  display: grid;
  grid-template-columns: minmax(120px, 1fr) minmax(220px, 1.25fr) 132px minmax(120px, 1.1fr) auto auto;
  grid-template-areas: 'bal bet spin win tools buy';
  align-items: center;
  column-gap: 12px;
  padding: 12px max(14px, calc((100cqi - 1240px) / 2));
  border-top: 5px solid var(--ink);
  background: linear-gradient(var(--deck-lip) 0 7px, var(--ink) 7px 10px, var(--deck) 10px);
}
.ic-bal { grid-area: bal; }
.ic-win { grid-area: win; }
.ic-bet { grid-area: bet; display: grid; grid-template-columns: 48px minmax(0, 1fr) 48px; align-items: center; gap: 8px; }
.ic-spin { grid-area: spin; }
.ic-tools { grid-area: tools; display: flex; gap: 7px; }
.ic-buy { grid-area: buy; }

.ic-well { display: grid; min-width: 0; height: 60px; align-content: center; justify-items: center; padding: 0 10px; border: 3px solid var(--ink); border-radius: 13px; background: var(--well); box-shadow: inset 4px 5px 0 rgb(0 0 0 / 0.3); text-align: center; }
.ic-label { display: flex; align-items: center; font-size: 12.5px; font-weight: 600; line-height: 1.2; color: var(--soft); }
.ic-value { display: block; width: 100%; overflow: hidden; border: 0; background: none; font-family: var(--loud); font-size: 23px; font-variant-numeric: tabular-nums; line-height: 1.2; text-align: center; text-overflow: ellipsis; white-space: nowrap; color: #fff6e3; outline: none; }
input.ic-value { user-select: text; }
.ic-value.is-hot { color: #ffd257; animation: ic-pop 0.3s ease-out; }
.ic-well.is-short { animation: ic-shake 0.4s; }

.ic-knob, .ic-spin, .ic-buy { border: 3.5px solid var(--ink); transition: transform 0.12s, filter 0.15s; }
.ic-knob { display: grid; width: 48px; height: 48px; flex: none; place-items: center; border-radius: 50%; background: #ffc531; box-shadow: inset -4px -5px 0 #d98a1c, inset 3px 3px 0 #ffe88f; color: var(--ink); }
.ic-tools .ic-knob { background: var(--tool); box-shadow: inset -4px -5px 0 rgb(0 0 0 / 0.26), inset 3px 3px 0 rgb(255 255 255 / 0.3); color: #fff6e3; }
.ic-knob :deep(svg) { width: 20px; height: 20px; stroke-width: 3; }
.ic-knob:hover:not(:disabled), .ic-buy:hover:not(:disabled), .ic-spin:hover:not(:disabled) { filter: brightness(1.1); }
.ic-knob:active:not(:disabled) { transform: scale(0.9); }
.ic-knob:disabled { filter: brightness(0.6) saturate(0.6); }
.ic-tools .ic-knob.is-on { background: #ffc531; box-shadow: inset -4px -5px 0 #d98a1c, inset 3px 3px 0 #ffe88f; color: var(--ink); }

.ic-spin { position: relative; display: grid; width: 126px; height: 126px; margin: -34px 0 -4px; place-items: center; justify-self: center; border-width: 6px; border-radius: 50%; background: radial-gradient(circle at 50% 50%, transparent 0 56%, rgb(28 20 32 / 0.9) 56.5% 58.5%, transparent 59%), #e8413a; box-shadow: inset -9px -11px 0 #a8263b, inset 7px 8px 0 #ff9378, 0 0 0 4px #ffc531, 0 0 0 8px var(--ink); color: #fff6e3; }
.ic-spin span { font-family: var(--loud); font-size: 25px; line-height: 1; text-transform: capitalize; paint-order: stroke; -webkit-text-stroke: 6px var(--ink); }
.ic-round { width: 58px; height: 58px; stroke-width: 3.2; filter: drop-shadow(0 0 0 var(--ink)) drop-shadow(3px 0 0 var(--ink)) drop-shadow(-3px 0 0 var(--ink)) drop-shadow(0 3px 0 var(--ink)) drop-shadow(0 -3px 0 var(--ink)); transition: rotate 0.5s cubic-bezier(0.2, 1.3, 0.4, 1); }
.ic-spin:hover:not(:disabled) .ic-round { rotate: 90deg; }
.ic-spin:active:not(:disabled) { transform: scale(0.94); }
.ic-spin:disabled { filter: grayscale(0.7) brightness(0.7); }

.ic-buy { min-height: 58px; padding: 0 18px; border-radius: 14px; background: #63d47f; box-shadow: inset -4px -6px 0 #2f9958, inset 3px 4px 0 #c0ffc4; font-family: var(--loud); font-size: 18px; line-height: 1.05; white-space: nowrap; color: var(--ink); }
.ic-buy:active:not(:disabled) { transform: scale(0.96); }
.ic-buy:disabled { filter: brightness(0.6) saturate(0.6); }

.ic-knob:focus-visible, .ic-spin:focus-visible, .ic-buy:focus-visible, .ic-value:focus-visible { outline: 3px solid #fff6e3; outline-offset: 2px; }

.ic-sound { position: relative; }
.ic-mixer { position: absolute; bottom: 60px; right: 0; z-index: 5; display: grid; width: 236px; gap: 4px; padding: 12px 14px; border: 4px solid var(--ink); border-radius: 14px; background: var(--deck); box-shadow: 0 0 0 3px var(--deck-lip); font-size: 14px; font-weight: 600; color: #fff6e3; }
.ic-mixer label { display: grid; min-height: 42px; grid-template-columns: 64px 1fr; align-items: center; }
.ic-mixer input { accent-color: #ffc531; }
.ic-mixer input[type='checkbox'] { width: 22px; height: 22px; justify-self: end; }

@container (max-width: 1080px) {
  .ic-deck { grid-template-columns: minmax(96px, 1fr) minmax(200px, 1.3fr) 116px minmax(96px, 1fr) auto auto; column-gap: 8px; }
  .ic-spin { width: 112px; height: 112px; margin: -40px 0 -2px; }
  .ic-tools { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; margin: -8px 0; }
  .ic-tools .ic-knob { width: 44px; height: 44px; }
  .ic-bet { grid-template-columns: 46px minmax(0, 1fr) 46px; gap: 5px; }
  .ic-buy { width: min-content; padding: 0 12px; white-space: normal; font-size: 16px; }
  .ic-value { font-size: 20px; }
}
@container (max-width: 760px) {
  .ic-deck { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) 118px; grid-template-areas: 'bal win spin' 'bet bet spin' 'tools tools buy'; gap: 7px; padding: 17px max(8px, calc((100cqi - 540px) / 2)) 8px; }
  .ic-well { height: 52px; padding: 0 6px; }
  .ic-value { font-size: 19px; }
  .ic-label { font-size: 11.5px; }
  .ic-spin { width: 108px; height: 108px; margin: 0 0 4px; align-self: center; }
  .ic-round { width: 50px; height: 50px; }
  .ic-tools { display: flex; justify-content: space-between; margin: 0; }
  .ic-tools .ic-knob { width: 46px; height: 46px; }
  .ic-buy { width: auto; min-height: 48px; padding: 0 8px; font-size: 16px; }
}
@container (max-width: 385px) {
  .ic-deck { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) 106px; padding-inline: 6px; }
  .ic-spin { width: 100px; height: 100px; }
  .ic-label :deep(.slot-bal) { display: none; }
  .ic-tools .ic-knob, .ic-knob { width: 44px; height: 44px; }
  .ic-bet { grid-template-columns: 44px minmax(0, 1fr) 44px; }
}
/* A phone on its side: one thin row, the board gets the rest. */
@media (max-height: 480px) {
  .ic-deck { padding-block: 14px 5px; }
  .ic-well { height: 44px; }
  .ic-label { font-size: 10px; }
  .ic-value { font-size: 16px; }
  .ic-spin { width: 88px; height: 88px; margin: -30px auto 0; border-width: 4px; }
  .ic-round { width: 40px; height: 40px; }
  .ic-tools { display: flex; margin: 0; }
  .ic-knob, .ic-tools .ic-knob { width: 44px; height: 44px; }
  .ic-buy { min-height: 44px; font-size: 14px; }
}
@keyframes ic-pop { 40% { transform: scale(1.16); } }
@keyframes ic-shake { 20%, 60% { transform: translateX(-6px); } 40%, 80% { transform: translateX(6px); } }
@media (prefers-reduced-motion: reduce) {
  .ic-value.is-hot, .ic-well.is-short { animation: none; }
}
</style>
