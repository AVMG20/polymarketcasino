<script setup lang="ts">
import atlas from '~/utils/slots/piggyriot-atlas.json'
import { pigAsset } from '~/utils/slots/piggyriot-art'

/** One rendered piece of Piggy Riot (a symbol, a pig) cut from its atlas, `size` px on its longest side. */
const props = defineProps<{ name: string, sheet?: string, size: number }>()

const sheets = atlas as unknown as Record<string, Record<string, number[]>>
const style = computed(() => {
    const sheet = props.sheet ?? 'symbols'
    const frames = sheets[sheet]!
    const [x, y, w, h] = frames[props.name]!
    const k = props.size / Math.max(w!, h!)
    // The atlas's own size, from the frames that reach furthest.
    const width = 2048
    const height = Math.max(...Object.values(frames).map(f => f[1]! + f[3]!)) + 2
    return {
        width: `${w! * k}px`,
        height: `${h! * k}px`,
        backgroundImage: `url(${pigAsset(sheet)})`,
        backgroundSize: `${width * k}px ${height * k}px`,
        backgroundPosition: `${-x! * k}px ${-y! * k}px`
    }
})
</script>

<template>
  <span class="pr-art" :style="style" aria-hidden="true" />
</template>

<style scoped>
.pr-art { display: inline-block; flex: none; background-repeat: no-repeat; }
</style>
