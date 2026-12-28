<script setup lang="ts">
// A piece of the game's sheets as a picture; crops get their eyes.
import { XENO_EYES, xenoCss, xenoSpot } from '~/utils/slots/xenoslot-art'

const props = defineProps<{ name: string, size: number, from?: 'symbols' | 'cast' }>()
const eyes = computed(() => (props.from === 'cast' ? [] : XENO_EYES[props.name] ?? []))
const style = computed(() => xenoCss(props.from ?? 'symbols', props.name, props.size))
/** px a unit, and where the drawing's middle lies in the box. */
const spot = computed(() => xenoSpot(props.from ?? 'symbols', props.name, props.size))
</script>

<template>
  <span class="xp" :style="style" aria-hidden="true">
    <i v-for="([x, y, r], i) in eyes" :key="i" :style="{ ...xenoCss('cast', 'iris', r * spot.k * 1.1), left: `${spot.x + x * spot.k}px`, top: `${spot.y + y * spot.k}px` }" />
  </span>
</template>

<style scoped>
.xp { position: relative; display: block; flex: none; background-repeat: no-repeat; }
.xp i { position: absolute; translate: -50% -50%; background-repeat: no-repeat; }
</style>
