<script setup lang="ts">
import type { TableClock } from '~/composables/useLiveTable'

/** The clock in the dock: a ring that drains round the seconds, red for the last five; the count to the next round between hands. It ticks on its own. */
const props = defineProps<{ clock: TableClock }>()
const R = 20
const circumference = 2 * Math.PI * R
const phase = useCountdown(() => props.clock.endsAt, () => props.clock.skew)
const next = useCountdown(() => props.clock.nextAt, () => props.clock.skew)
const between = computed(() => props.clock.nextAt !== null)
const seconds = computed(() => (between.value ? next.seconds.value : phase.seconds.value))
const progress = computed(() => (phase.msLeft.value === null || !props.clock.duration ? 0 : Math.min(1, phase.msLeft.value / props.clock.duration)))
const urgent = computed(() => !between.value && seconds.value !== null && seconds.value <= 5)
/** Phases of a second or two are a beat, not a clock. */
const shown = computed(() => seconds.value !== null && (between.value || (props.clock.duration ?? 0) > 2_700))
</script>

<template>
  <span class="lt-ring" :class="{ urgent, off: !shown }" :title="between ? 'Next hand' : undefined">
    <svg viewBox="0 0 48 48" aria-hidden="true">
      <circle cx="24" cy="24" :r="R" fill="rgb(0 0 0 / 0.35)" stroke="rgb(255 255 255 / 0.14)" stroke-width="5" />
      <circle
        v-if="shown"
        cx="24" cy="24" :r="R" fill="none" stroke-width="5" stroke-linecap="round"
        :stroke="between ? '#8fd3ff' : urgent ? '#ff4866' : '#ffc93a'"
        :stroke-dasharray="circumference"
        :stroke-dashoffset="circumference * (1 - progress)"
        style="transition: stroke-dashoffset 0.2s linear"
      />
    </svg>
    <span v-if="shown" class="count">{{ seconds }}</span>
  </span>
</template>
