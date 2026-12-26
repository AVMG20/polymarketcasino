<script setup lang="ts">
import atlas from '~/utils/slots/spinata-atlas.json'
import { spinataAsset } from '~/utils/slots/spinata-art'

/** One rendered piece of Spiñata (a symbol, a lantern) cut from its atlas, `size` px on its longest side. */
const props = defineProps<{ name: string, sheet?: 'symbols' | 'props', size: number }>()

const SHEET_WIDTH = { symbols: 2048, props: 1536 }
const sheets = atlas as unknown as Record<string, Record<string, number[]>>
const style = computed(() => {
    const sheet = props.sheet ?? 'symbols'
    const frames = sheets[sheet]!
    const [x, y, w, h] = frames[props.name]!
    const k = props.size / Math.max(w!, h!)
    // The atlas's own height, from the frames that reach furthest.
    const height = Math.max(...Object.values(frames).map(f => f[1]! + f[3]!)) + 2
    return {
        width: `${w! * k}px`,
        height: `${h! * k}px`,
        backgroundImage: `url(${spinataAsset(sheet)})`,
        backgroundSize: `${SHEET_WIDTH[sheet] * k}px ${height * k}px`,
        backgroundPosition: `${-x! * k}px ${-y! * k}px`
    }
})
</script>

<template>
  <span class="sp-art" :style="style" aria-hidden="true" />
</template>

<style scoped>
.sp-art { display: inline-block; flex: none; background-repeat: no-repeat; }
</style>
