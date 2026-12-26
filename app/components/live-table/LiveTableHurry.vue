<script setup lang="ts">
import type { TableClock } from '~/composables/useLiveTable'

/** The last five seconds of a decision that is yours: a heartbeat, and a red breath round the screen. It ticks on its own. */
const props = defineProps<{ clock: TableClock, active: boolean }>()
const sound = useTableSound()
const { seconds } = useCountdown(() => props.clock.endsAt, () => props.clock.skew)
const left = computed(() => (props.active && seconds.value !== null && seconds.value > 0 && seconds.value <= 5 ? seconds.value : null))
watch(left, value => value !== null && sound.play('hurry', (5 - value) / 5))
</script>

<template>
  <div v-if="left !== null" :key="left" class="lt-hurry" :style="{ '--heat': (6 - left) / 5 }" />
</template>
