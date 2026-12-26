<script setup lang="ts">
import atlas from '~/utils/live-table/atlas.json'

/** One rendered chip, cut from the tables' chip sheet; it fills its box. */
const props = defineProps<{ value: number }>()
const sheet = atlas.chips as unknown as { frames: Record<string, number[]> }
const width = Math.max(1024, ...Object.values(sheet.frames).map(f => f[0]! + f[2]!))
const height = Math.max(...Object.values(sheet.frames).map(f => f[1]! + f[3]!))
const style = computed(() => {
    const [x, y, w, h] = (sheet.frames[`${props.value}-0`] ?? sheet.frames['100-0']) as [number, number, number, number]
    return {
        aspectRatio: `${w} / ${h}`,
        backgroundSize: `${width / w * 100}% ${height / h * 100}%`,
        backgroundPosition: `${x / (width - w) * 100}% ${y / (height - h) * 100}%`
    }
})
</script>

<template>
  <span class="lt-chip" :style="style" aria-hidden="true" />
</template>
