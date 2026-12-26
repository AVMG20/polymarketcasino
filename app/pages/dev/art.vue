<script setup lang="ts">
import { DECOR, type DecorType } from '#shared/decor'
import { ARCH_SIZE } from '#shared/floor/layout'
import { findGame } from '#shared/games/registry'
import { TYCOON_GAMES } from '#shared/tycoon'
import { VISITOR_TIERS } from '#shared/visitors'
import { decorCanvas, decorSprites, drawDecor } from '~/utils/floor/art/decor'
import { ARCHITECT_LOOK, CASHIER_LOOK, DEALER_LOOK, FIGURE_FOOT, FIGURE_H, FIGURE_W, WORKER_LOOK, avatarLook, drawFigure, type Look } from '~/utils/floor/art/characters'
import { drawMachine, machineHeight, machineSprites } from '~/utils/floor/art/machines'
import { loadSprites } from '~/utils/floor/art/sprites'
import { staffLooks } from '~/utils/floor/art/staff'
import { tierLooks } from '~/utils/floor/art/visitors'
import { Painter, footprintCanvas } from '~/utils/floor/iso'

/**
 * Dev only: every piece of the floor's art on one page, drawn on a tile grid
 * at 3×, so a leg that misses the floor or a cushion that floats shows at once.
 * `?set=decor|machines|figures`, `?only=<id>`, `?levels=1,3,5`, `?scale=3`, `?golden=1`.
 */
if (!import.meta.dev) throw createError({ statusCode: 404, statusMessage: 'Not found', fatal: true })

definePageMeta({ layout: false })
useHead({ title: 'Art (dev)' })

interface Item {
    key: string
    w: number
    h: number
    canvas: { width: number, height: number, ox: number, oy: number }
    sprites: string[]
    draw: (p: Painter) => void
}

const query = useRoute().query
const scale = Number(query.scale ?? 3)
const only = typeof query.only === 'string' ? query.only.split(',') : null
const levels = String(query.levels ?? '1,3,5').split(',').map(Number)

/** Every figure in every pose: the guests per tier, the staff, the fixed roles and one player look per hair and hat. */
function figures(): Item[] {
    const HAIR = ['short', 'long', 'bun', 'spiky', 'ponytail', 'afro', 'mohawk', 'bald']
    const HATS = ['none', 'cap', 'party', 'beanie', 'tophat', 'cowboy', 'fedora', 'crown', 'laurel']
    const looks: [string, Look][] = [
        ...VISITOR_TIERS.flatMap(tier => tierLooks(tier.id, tier.color).map((look, i): [string, Look] => [`${tier.id} ${i}`, look])),
        ...[1, 4, 8].flatMap(level => staffLooks(level).map((look, i): [string, Look] => [`staff ${level}.${i}`, look])),
        ['dealer', DEALER_LOOK], ['cashier', CASHIER_LOOK], ['worker', WORKER_LOOK], ['architect', ARCHITECT_LOOK],
        ...HAIR.map((hair, i): [string, Look] => [hair, avatarLook(`p${i}`, { hair } as never)]),
        ...HAIR.flatMap((hair, i) => [1, 5].map((k): [string, Look] => [`${hair} hat`, avatarLook(`q${i}`, { hair, hat: HATS[(i + k) % HATS.length] } as never)]))
    ]
    return looks.filter(([key]) => !only || only.includes(key)).map(([key, look]) => ({
        key,
        w: 0,
        h: 0,
        canvas: { width: FIGURE_W * 7, height: FIGURE_H, ox: 0, oy: 0 },
        sprites: [],
        draw: (p) => {
            const poses = [['front', 0], ['front', 1], ['front', 2], ['back', 0], ['back', 1], ['sit', 0]] as const
            poses.forEach(([pose, frame], i) => drawFigure(p.ctx, FIGURE_W * i + FIGURE_FOOT.x, FIGURE_FOOT.y, look, pose, frame))
            drawFigure(p.ctx, FIGURE_W * 6 + FIGURE_FOOT.x, FIGURE_FOOT.y, look, 'front', 0, 0)
        }
    }))
}

const items = computed<Item[]>(() => {
    if (query.set === 'figures') return figures()
    const out: Item[] = []
    if (query.set !== 'machines') {
        for (const def of DECOR) {
            if (only && !only.includes(def.type)) continue
            out.push({ key: def.type, w: def.w, h: def.h, canvas: decorCanvas(def.type), sprites: decorSprites(def.type), draw: p => drawDecor(p, def.type as DecorType) })
        }
    }
    if (query.set !== 'decor') {
        for (const game of TYCOON_GAMES) {
            if (only && !only.includes(game.slug)) continue
            const size = ARCH_SIZE[game.archetype]
            for (const level of levels) {
                out.push({
                    key: `${game.slug} L${level}`,
                    w: size.w,
                    h: size.h,
                    canvas: footprintCanvas(size.w, size.h, machineHeight(game.archetype, level) + 14, 14),
                    sprites: machineSprites(game.slug, level, query.golden === '1'),
                    draw: p => drawMachine(p, game.archetype, { slug: game.slug, accent: game.accent, level, golden: query.golden === '1', name: findGame(game.slug)?.name ?? game.slug, idle: true })
                })
            }
        }
    }
    return out
})

const root = ref<HTMLElement | null>(null)

onMounted(async () => {
    await document.fonts.load('16px "Lilita One"').catch(() => {})
    await loadSprites(items.value.flatMap(item => item.sprites))
    root.value?.querySelectorAll('canvas').forEach((canvas, i) => {
        const item = items.value[i]!
        canvas.width = item.canvas.width * scale
        canvas.height = item.canvas.height * scale
        const p = new Painter(canvas.getContext('2d')!, item.canvas.ox, item.canvas.oy, scale)
        for (let x = 0; x < item.w; x++) {
            for (let y = 0; y < item.h; y++) p.flat([[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1]], 0, (x + y) % 2 ? '#a97f5b' : '#b58a64', '#8a6546', 0.6)
        }
        p.reset()
        item.draw(p)
    })
})
</script>

<template>
  <div class="min-h-dvh bg-[#4a3550] p-4 text-white">
    <div ref="root" class="flex flex-wrap items-end gap-4">
      <figure v-for="item in items" :key="item.key">
        <canvas :style="{ width: `${item.canvas.width * scale / 2}px` }" />
        <figcaption class="text-center font-mono text-xs">
          {{ item.key }}
        </figcaption>
      </figure>
    </div>
  </div>
</template>
