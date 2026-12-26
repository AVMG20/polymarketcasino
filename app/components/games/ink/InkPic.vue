<script setup lang="ts">
// One drawing of the Trash Panda slots as an element, in a box of `size` (px, or a CSS length).
import { inkCss, type InkGame, type InkSheet } from '~/utils/slots/ink-art'

const props = defineProps<{ game: InkGame, name: string, size: number | string, sheet?: InkSheet }>()
const style = computed(() => inkCss(props.game, props.sheet ?? 'symbols', props.name, props.size))
</script>

<template>
  <span class="ip" :style="style" aria-hidden="true" />
</template>

<style scoped>
.ip { display: block; flex: none; }
</style>
