<script setup lang="ts">
// One rendered piece of Candy Madness cut from its sheet, `size` px on its longest side.
import { candyCut, type CandySheet } from '~/utils/slots/candymadness-art'

const props = defineProps<{ name: string, sheet?: CandySheet, size: number }>()
const style = computed(() => candyCut(props.sheet ?? 'sweets', props.name, props.size))
</script>

<template>
  <span class="cp" :style="style" aria-hidden="true" />
</template>

<style scoped>
.cp { display: inline-block; flex: none; background-repeat: no-repeat; }
</style>
