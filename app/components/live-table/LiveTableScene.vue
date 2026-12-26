<script setup lang="ts">
import { cam, project, type TableSlug, type ViewName } from '~/utils/live-table/camera'
import { fitStage, TableStage, type TableSoundHook } from '~/utils/live-table/stage'
import { safeDestroy } from '~/utils/slot-pixi'

/**
 * The table itself: the rendered plate, the canvas with everything that moves, and over it the game's labels and tap
 * targets, placed with `at(x, y)` in felt units. The scene fills its box; `covered` is the height the controls take
 * off its foot. `focus` leans the camera in a little.
 */
const props = withDefaults(defineProps<{ slug: TableSlug, covered: number, focus?: 'table' | 'hero' | 'dealer' }>(), { focus: 'table' })
const emit = defineEmits<{ stage: [stage: TableStage | null], change: [], view: [view: ViewName] }>()

const wrap = ref<HTMLElement | null>(null)
const host = ref<HTMLElement | null>(null)
const size = ref({ w: 0, h: 0 })
const fit = computed(() => fitStage(size.value.w || 1, size.value.h || 1, props.covered))
const sound = useTableSound()
let stage: TableStage | null = null
let app: import('pixi.js').Application | null = null
let gone = false
let observer: ResizeObserver | null = null

/** Left and top (CSS px) of a felt position. */
function at(x: number, y: number, z = 0) {
    const p = project(fit.value.view, x, y, z)
    return { left: `${(p.x * fit.value.scale + fit.value.x).toFixed(1)}px`, top: `${(p.y * fit.value.scale + fit.value.y).toFixed(1)}px` }
}
/** The size in CSS px of `units` lying at a felt position: [across, deep]. */
function span(x: number, y: number, units: number): [number, number] {
    const p = project(fit.value.view, x, y)
    const across = p.unit * fit.value.scale * units
    return [across, across * p.flat]
}

const plate = computed(() => {
    const [x, y, w, h] = cam(fit.value.view).plate as [number, number, number, number]
    const { scale } = fit.value
    return { left: `${x * scale + fit.value.x}px`, top: `${y * scale + fit.value.y}px`, width: `${w * scale}px`, height: `${h * scale}px` }
})
const lean = computed(() => {
    const { x, y } = project(fit.value.view, 0, props.focus === 'hero' ? -0.4 : 3.2)
    const k = { table: 1, hero: 1.035, dealer: 1.03 }[props.focus]
    return { transform: `scale(${k})`, transformOrigin: `${x * fit.value.scale + fit.value.x}px ${y * fit.value.scale + fit.value.y}px` }
})

function layout() {
    if (!stage || !app || !size.value.w) return
    app.renderer.resize(size.value.w, size.value.h)
    const { view, scale, x, y } = fit.value
    if (stage.resize(view, scale, x, y)) stage.redraw()
    app.render()
}
watch(fit, layout)
watch(() => fit.value.view, view => emit('view', view), { immediate: true })

const play: TableSoundHook = (effect, strength) => sound.play(effect, strength)

onMounted(async () => {
    const box = wrap.value!
    const measure = () => {
        const w = box.clientWidth
        const h = box.clientHeight
        if (w && h && (w !== size.value.w || h !== size.value.h)) size.value = { w, h }
    }
    measure()
    observer = new ResizeObserver(measure)
    observer.observe(box)
    const PIXI = await import('pixi.js')
    const instance = new PIXI.Application()
    const [chips, dealer] = await Promise.all([
        PIXI.Assets.load<import('pixi.js').Texture>('/tables/chips.webp'),
        PIXI.Assets.load<import('pixi.js').Texture>(`/tables/${props.slug}/dealer.webp`),
        instance.init({
            width: size.value.w || 800,
            height: size.value.h || 600,
            backgroundAlpha: 0,
            antialias: true,
            autoDensity: true,
            preference: 'webgl',
            resolution: Math.min(Math.max(window.devicePixelRatio || 1, 1), 2)
        }),
        // The cards are lettered in the casino's own face.
        document.fonts.load('100px "Lilita One"')
    ])
    if (gone) {
        safeDestroy(() => instance.destroy({ removeView: true }))
        return
    }
    for (const texture of [chips, dealer]) {
        texture.source.autoGenerateMipmaps = true
        texture.source.updateMipmaps()
    }
    app = instance
    Object.assign(app.canvas.style, { display: 'block', width: '100%', height: '100%' })
    host.value?.appendChild(app.canvas)
    stage = new TableStage(PIXI, app, props.slug, { chips, dealer }, { sound: play, onChange: () => emit('change') })
    stage.calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    layout()
    emit('stage', stage)
})
onBeforeUnmount(() => {
    gone = true
    observer?.disconnect()
    emit('stage', null)
    const instance = app
    const table = stage
    app = null
    stage = null
    if (table) safeDestroy(() => table.destroy())
    // removeView, not `true`: `true` also releases Pixi's global pools under any other live canvas.
    if (instance) safeDestroy(() => instance.destroy({ removeView: true }, { children: true }))
})
defineExpose({ at, span })
</script>

<template>
  <div ref="wrap" class="lt-scene" :class="`lt-${fit.view}`">
    <div class="lt-lens" :style="lean">
      <img class="lt-plate-img" :src="`/tables/${slug}/${fit.view}.webp`" :style="plate" alt="" draggable="false">
      <div ref="host" class="lt-canvas" />
      <div v-if="size.w" class="lt-over">
        <slot :at="at" :span="span" :view="fit.view" :scale="fit.scale" />
      </div>
    </div>
  </div>
</template>
