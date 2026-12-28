<script setup lang="ts">
// Autoplay with its stop rules. The last choice is remembered with the other slots' one.
import CandyDialog from '~/components/games/candymadness/CandyDialog.vue'
import { SLOT_AUTO_COUNTS, SLOT_AUTO_LOSS_STOPS, SLOT_AUTO_WIN_STOPS, type SlotAutoSettings } from '~/utils/slots/slot-controls'

const props = defineProps<{ spinCost: number, balance: number }>()
const emit = defineEmits<{ start: [settings: SlotAutoSettings] }>()
const open = defineModel<boolean>('open', { default: false })

const STORE = 'slot-autoplay'
const settings = reactive<SlotAutoSettings>({ count: 50, stopOnBonus: false, stopOnWinX: 0, stopOnLossPct: 0 })
onMounted(() => {
    try {
        const saved = JSON.parse(localStorage.getItem(STORE) ?? '{}') as Partial<SlotAutoSettings>
        settings.count = SLOT_AUTO_COUNTS.find(n => n === saved.count) ?? settings.count
        settings.stopOnWinX = SLOT_AUTO_WIN_STOPS.find(n => n === saved.stopOnWinX) ?? 0
        settings.stopOnLossPct = SLOT_AUTO_LOSS_STOPS.find(n => n === saved.stopOnLossPct) ?? 0
        settings.stopOnBonus = saved.stopOnBonus === true
    } catch { /* nothing usable saved */ }
})
const covers = computed(() => Math.floor(props.balance / Math.max(props.spinCost, 1e-9)))

function start() {
    try {
        localStorage.setItem(STORE, JSON.stringify(settings))
    } catch { /* storage blocked */ }
    open.value = false
    emit('start', { ...settings })
}
</script>

<template>
  <CandyDialog v-model:open="open" label="Autoplay">
    <fieldset class="ca">
      <legend>How many spins?</legend>
      <div class="ca-row is-3">
        <button v-for="n in SLOT_AUTO_COUNTS" :key="n" type="button" :aria-pressed="settings.count === n" @click="settings.count = n">{{ n }}</button>
      </div>
    </fieldset>
    <fieldset class="ca">
      <legend>Stop after a win of</legend>
      <div class="ca-row">
        <button v-for="x in SLOT_AUTO_WIN_STOPS" :key="x" type="button" :aria-pressed="settings.stopOnWinX === x" @click="settings.stopOnWinX = x">{{ x ? `${x}×` : 'Off' }}</button>
      </div>
    </fieldset>
    <fieldset class="ca">
      <legend>Stop when the balance drops by</legend>
      <div class="ca-row">
        <button v-for="p in SLOT_AUTO_LOSS_STOPS" :key="p" type="button" :aria-pressed="settings.stopOnLossPct === p" @click="settings.stopOnLossPct = p">{{ p ? `${p}%` : 'Off' }}</button>
      </div>
    </fieldset>
    <button type="button" role="switch" class="ca-switch" :aria-checked="settings.stopOnBonus" @click="settings.stopOnBonus = !settings.stopOnBonus"><span>Stop when a Sugar Rush starts</span><i /></button>
    <button type="button" class="cd-pill" :disabled="covers < 1" @click="start">Start {{ settings.count }} spins</button>
    <p class="ca-note">Up to {{ formatNumber(spinCost * settings.count) }} at {{ formatNumber(spinCost) }} a spin<template v-if="covers < settings.count">. Your balance covers {{ formatNumber(covers) }}</template>.</p>
  </CandyDialog>
</template>

<style scoped>
.ca legend { margin-bottom: 7px; font-weight: 600; }
.ca-row { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 6px; }
.ca-row.is-3 { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.ca-row button { min-height: 44px; border-radius: 16px; background: #ffe2bb; box-shadow: inset 0 -3px 0 #f1c388; font: 18px/1 var(--fat); color: #8a4427; transition: transform 0.1s; }
.ca-row button:active { transform: scale(0.95); }
.ca-row button[aria-pressed='true'] { background: #19b8e0; box-shadow: inset 0 3px 0 rgb(255 255 255 / 0.5), inset 0 -4px 0 #0a7fae; color: #fff; text-shadow: 0 2px 0 #0a6f98; }
.ca-switch { display: flex; min-height: 44px; align-items: center; justify-content: space-between; gap: 12px; font-weight: 600; text-align: left; }
.ca-switch i { position: relative; width: 58px; height: 34px; flex: none; border-radius: 17px; background: #e6bd8a; transition: background-color 0.18s; }
.ca-switch i::after { content: ''; position: absolute; inset: 4px auto 4px 4px; width: 26px; border-radius: 50%; background: radial-gradient(circle at 35% 30%, #fff, #ffe9d0 60%, #f0c49a); transition: transform 0.2s cubic-bezier(0.3, 1.6, 0.5, 1); }
.ca-switch[aria-checked='true'] i { background: #43c11f; }
.ca-switch[aria-checked='true'] i::after { transform: translateX(24px); }
.ca-note { margin-top: -6px; font-size: 13.5px; text-align: center; }
</style>
