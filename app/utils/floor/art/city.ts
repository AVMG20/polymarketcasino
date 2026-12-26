import type { CityId } from '#shared/cities'
import { artRng, rgba } from '../iso'

/**
 * The sky behind each city: a gradient the surroundings' faded edges melt
 * into, with what hangs in it (stars, an aurora, a planet). Baked square and
 * laid over the screen `cover`-wise, so the interesting parts sit near the
 * middle of the top half, where a phone shows them too.
 */

interface Sky {
    /** Top, middle, bottom. */
    stops: [string, string, string]
    /** Soft lights: x, y, radius (shares of the size), colour, alpha. */
    glows: [number, number, number, string, number][]
    stars: number
}

const SKIES: Record<CityId, Sky> = {
    polynux: { stops: ['#4d3068', '#33224f', '#1d1533'], glows: [[0.5, 0.3, 0.6, '#ff9a5c', 0.26], [0.2, 0.7, 0.45, '#e0569e', 0.12], [0.85, 0.65, 0.4, '#5c7cf0', 0.12]], stars: 40 },
    neon: { stops: ['#241a55', '#191440', '#0d0b22'], glows: [[0.25, 0.25, 0.5, '#ff3fc8', 0.22], [0.78, 0.3, 0.5, '#2fd8ff', 0.18], [0.5, 0.85, 0.5, '#6a3cf0', 0.16]], stars: 0 },
    dunes: { stops: ['#a3546a', '#7d4664', '#432849'], glows: [[0.62, 0.14, 0.55, '#ffc06a', 0.5], [0.3, 0.55, 0.6, '#ff7a5c', 0.16]], stars: 12 },
    isla: { stops: ['#3a86b0', '#16648f', '#0c4068'], glows: [[0.6, 0.1, 0.55, '#ffd9b0', 0.34], [0.4, 0.7, 0.6, '#2fc0d0', 0.2]], stars: 0 },
    alps: { stops: ['#1a2760', '#26397a', '#1a2550'], glows: [[0.5, 0.9, 0.6, '#5f7fd0', 0.22]], stars: 130 },
    orbit: { stops: ['#0f0c2c', '#130f36', '#0a0820'], glows: [[0.26, 0.3, 0.5, '#7a3cf0', 0.34], [0.75, 0.62, 0.5, '#2f6fe0', 0.24], [0.5, 0.12, 0.32, '#e0569e', 0.16]], stars: 320 }
}

/** Where the backdrop's brightest stars are (shares of its size), for the few that twinkle. */
export function skyTwinkles(city: CityId): { x: number, y: number }[] {
    const n = { polynux: 5, neon: 0, dunes: 0, isla: 0, alps: 12, orbit: 26 }[city]
    const rng = artRng(91)
    return Array.from({ length: n }, () => ({ x: rng(), y: rng() * (city === 'orbit' ? 1 : 0.4) }))
}

export function drawSky(ctx: CanvasRenderingContext2D, size: number, city: CityId) {
    const sky = SKIES[city]
    const g = ctx.createLinearGradient(0, 0, 0, size)
    sky.stops.forEach((color, i) => g.addColorStop(i / 2, color))
    ctx.fillStyle = g
    ctx.fillRect(0, 0, size, size)
    for (const [x, y, r, color, alpha] of sky.glows) {
        const l = ctx.createRadialGradient(x * size, y * size, 0, x * size, y * size, r * size)
        l.addColorStop(0, rgba(color, alpha))
        l.addColorStop(0.5, rgba(color, alpha * 0.35))
        l.addColorStop(1, rgba(color, 0))
        ctx.fillStyle = l
        ctx.fillRect(0, 0, size, size)
    }
    const rng = artRng(7)
    for (let i = 0; i < sky.stars; i++) {
        const y = rng() * (city === 'orbit' ? 1 : 0.5)
        ctx.fillStyle = `rgba(255, 255, 255, ${(0.25 + rng() * 0.6) * (city === 'orbit' ? 1 : 1 - y * 1.6)})`
        ctx.beginPath()
        ctx.arc(rng() * size, y * size, 0.35 + rng() * rng() * 0.9, 0, Math.PI * 2)
        ctx.fill()
    }
    if (city === 'alps') aurora(ctx, size)
    if (city === 'dunes') clouds(ctx, size)
    if (city === 'orbit') planet(ctx, size * 0.72, size * 0.17, size * 0.105)
}

/** Curtains of green and violet light. */
function aurora(ctx: CanvasRenderingContext2D, size: number) {
    ctx.save()
    ctx.globalCompositeOperation = 'screen'
    for (const [y0, amp, tall, color, alpha, phase] of [[0.2, 0.05, 0.2, '#3dffb0', 0.34, 0], [0.27, 0.04, 0.17, '#43d8ff', 0.22, 1.7], [0.16, 0.05, 0.16, '#b56bff', 0.24, 3.1]] as const) {
        // Whole columns, so neighbours neither overlap nor leave a seam.
        for (let x = 0; x < size; x += 2) {
            const t = (x / size) * Math.PI * 3 + phase
            const y = (y0 + Math.sin(t) * amp + Math.sin(t * 2.3) * amp * 0.4) * size
            const h = tall * size * (0.65 + 0.35 * Math.sin(t * 3.1 + phase))
            const a = alpha * (0.45 + 0.55 * Math.sin(t * 0.9 + phase) ** 2)
            const g = ctx.createLinearGradient(0, y - h, 0, y + 6)
            g.addColorStop(0, rgba(color, 0))
            g.addColorStop(0.8, rgba(color, a))
            g.addColorStop(1, rgba(color, 0))
            ctx.fillStyle = g
            ctx.fillRect(x, y - h, 2, h + 6)
        }
    }
    ctx.restore()
}

/** Long thin clouds, lit from below. */
function clouds(ctx: CanvasRenderingContext2D, size: number) {
    const rng = artRng(21)
    for (let i = 0; i < 16; i++) {
        const x = rng() * size
        const y = (0.05 + rng() * 0.32) * size
        const w = (0.08 + rng() * 0.16) * size
        const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
        g.addColorStop(0, `rgba(255, 206, 160, ${0.1 + rng() * 0.12})`)
        g.addColorStop(1, 'rgba(255, 206, 160, 0)')
        ctx.save()
        ctx.translate(x, y)
        ctx.scale(w, w * 0.1)
        ctx.fillStyle = g
        ctx.fillRect(-1, -1, 2, 2)
        ctx.restore()
    }
}

/** A banded gas giant with its ring and a small moon. */
function planet(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
    const ring = (front: boolean) => {
        ctx.save()
        ctx.translate(x, y)
        ctx.rotate(-0.32)
        for (const [k, w, color] of [[1.75, 0.2, 'rgba(255, 214, 160, 0.55)'], [2.1, 0.12, 'rgba(255, 160, 200, 0.4)'], [1.48, 0.07, 'rgba(255, 240, 210, 0.4)']] as const) {
            ctx.strokeStyle = color
            ctx.lineWidth = r * w
            ctx.beginPath()
            ctx.ellipse(0, 0, r * k, r * k * 0.24, 0, front ? 0 : Math.PI, front ? Math.PI : Math.PI * 2)
            ctx.stroke()
        }
        ctx.restore()
    }
    const halo = ctx.createRadialGradient(x, y, r * 0.9, x, y, r * 1.6)
    halo.addColorStop(0, 'rgba(255, 150, 110, 0.3)')
    halo.addColorStop(1, 'rgba(255, 150, 110, 0)')
    ctx.fillStyle = halo
    ctx.fillRect(x - r * 2, y - r * 2, r * 4, r * 4)
    ring(false)
    ctx.save()
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.clip()
    ctx.translate(x, y)
    ctx.rotate(-0.32)
    const bands = ['#ffce8a', '#ff9f6b', '#f2766f', '#ffb27a', '#d65f86', '#ff9f6b', '#a94a8c', '#8a3f8f']
    bands.forEach((color, i) => {
        const h = (r * 2.2) / bands.length
        ctx.fillStyle = color
        ctx.fillRect(-r * 1.2, -r * 1.1 + i * h, r * 2.4, h + 1)
    })
    ctx.restore()
    const shade = ctx.createRadialGradient(x - r * 0.45, y - r * 0.5, r * 0.2, x - r * 0.1, y - r * 0.1, r * 1.25)
    shade.addColorStop(0, 'rgba(255, 245, 220, 0.4)')
    shade.addColorStop(0.45, 'rgba(255, 245, 220, 0)')
    shade.addColorStop(1, 'rgba(14, 8, 40, 0.86)')
    ctx.fillStyle = shade
    ctx.beginPath()
    ctx.arc(x, y, r + 0.6, 0, Math.PI * 2)
    ctx.fill()
    ring(true)
    const mx = x - r * 2.5
    const my = y + r * 1.1
    const moon = ctx.createRadialGradient(mx - r * 0.07, my - r * 0.08, 0, mx, my, r * 0.2)
    moon.addColorStop(0, '#f3eeff')
    moon.addColorStop(1, '#6f679c')
    ctx.fillStyle = moon
    ctx.beginPath()
    ctx.arc(mx, my, r * 0.18, 0, Math.PI * 2)
    ctx.fill()
}
