<script setup lang="ts">
// A row of seven-segment tubes behind black glass.
import { drawLed, LED_AMBER, LED_RED } from '~/utils/slots/nova7s-led'

const props = withDefaults(defineProps<{
    /** Digits, points and commas. */
    text: string
    /** Tubes that are always there, lit or not. */
    cells?: number
    tone?: 'red' | 'amber'
    align?: 'right' | 'center'
    glow?: number
}>(), { cells: 0, tone: 'red', align: 'right', glow: 1 })

const el = ref<HTMLCanvasElement>()
let observer: ResizeObserver | null = null

function draw() {
    const canvas = el.value
    if (!canvas) return
    const k = Math.min(3, window.devicePixelRatio || 1)
    const w = Math.round(canvas.clientWidth * k)
    const h = Math.round(canvas.clientHeight * k)
    if (!w || !h) return
    if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w
        canvas.height = h
    }
    const ctx = canvas.getContext('2d')!
    ctx.clearRect(0, 0, w, h)
    const pad = h * 0.12
    drawLed(ctx, props.text, { x: pad, y: pad, w: w - pad * 2, h: h - pad * 2 }, props.tone === 'red' ? LED_RED : LED_AMBER, { cells: props.cells, align: props.align, glow: props.glow })
}

watch(() => [props.text, props.cells, props.tone], draw)
onMounted(() => {
    observer = new ResizeObserver(draw)
    observer.observe(el.value!)
    draw()
})
onBeforeUnmount(() => observer?.disconnect())
</script>

<template>
  <canvas ref="el" class="led" aria-hidden="true" />
</template>

<style scoped>
.led { display: block; width: 100%; height: 100%; }
</style>
