<script setup lang="ts">
// One sprite of the game's sheets as an element, scaled into a box of `size` px.
import atlas from '~/utils/slots/fireinthehole-atlas.json'
import { fithAsset } from '~/utils/slots/fireinthehole-art'

const props = defineProps<{ name: string, size: number, sheet?: 'symbols' | 'cinder' | 'letters' }>()
type Frame = [number, number, number, number, number, number, number, number]
const style = computed(() => {
    const sheet = props.sheet ?? 'symbols'
    const f = (atlas as unknown as Record<string, Record<string, Frame>>)[sheet]![props.name]!
    const k = props.size / Math.max(f[2], f[3])
    return {
        width: `${f[2]}px`,
        height: `${f[3]}px`,
        margin: `0 ${(f[2] * k - f[2]) / 2}px`,
        marginBlock: `${(f[3] * k - f[3]) / 2}px`,
        scale: k,
        background: `url(${fithAsset(sheet)}) -${f[0]}px -${f[1]}px no-repeat`
    }
})
</script>

<template>
  <span class="fa" :style="style" aria-hidden="true" />
</template>

<style scoped>
.fa { display: block; flex: none; }
</style>
