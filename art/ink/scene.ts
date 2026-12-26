// The alley both slots play in, in one-point perspective, painted in the light of a palette. A wide cut and a tall one.
import { box, flat, line, move, oval, poly, shape, star } from './kit'

export interface Light {
    sky: [string, string, string]
    disc: string
    cloud: string
    far: [string, string]
    /** Left wall (in the light) and right wall (out of it): lit, base, shade. */
    left: [string, string, string]
    right: [string, string, string]
    ground: [string, string, string]
    window: string
    glow: string
    ink: string
    night: boolean
}

export const LIGHTS: Record<'dusk' | 'night' | 'gold' | 'heist', Light> = {
    dusk: { sky: ['#ffe3ae', '#ffc27d', '#f4915f'], disc: '#fff6d6', cloud: '#ffd9a6', far: ['#d47f5e', '#a65b4f'], left: ['#d99a6c', '#94614f', '#5f4046'], right: ['#7c5650', '#5d424a', '#3f2f3c'], ground: ['#c98a66', '#80594f', '#4f3a42'], window: '#ffdc8a', glow: '#ffcf7a', ink: '#2c1c26', night: false },
    night: { sky: ['#4a63a8', '#30437f', '#1f2b5b'], disc: '#fff6d6', cloud: '#5b76b8', far: ['#26356b', '#1b264f'], left: ['#56609c', '#383f72', '#242850'], right: ['#3c4274', '#2b2f59', '#1c1e3f'], ground: ['#4c5792', '#30366a', '#1e2148'], window: '#ffd45e', glow: '#ffcf5a', ink: '#10122b', night: true },
    gold: { sky: ['#d2608c', '#8d3a78', '#4b2260'], disc: '#ffe9a0', cloud: '#e07c9a', far: ['#6a2a68', '#451d50'], left: ['#a8527c', '#6b3264', '#40204a'], right: ['#6e3568', '#4c2553', '#30183b'], ground: ['#a4567a', '#5f2f5c', '#381d42'], window: '#ffe07a', glow: '#ffd25a', ink: '#1e0c26', night: true },
    heist: { sky: ['#2f8a94', '#1f6277', '#173f5a'], disc: '#eafbe0', cloud: '#3f9ca3', far: ['#1b5068', '#143a50'], left: ['#467f88', '#2c5866', '#1c3a4a'], right: ['#33606c', '#234552', '#162c3a'], ground: ['#4c8288', '#28505d', '#183542'], window: '#ffd45e', glow: '#ffd98a', ink: '#0c1b26', night: true }
}

type Pt = [number, number]
type Side = -1 | 1

export function alley(cut: 'wide' | 'tall', name: keyof typeof LIGHTS, theme: 'paws' | 'heist'): { w: number, h: number, svg: string } {
    const c = LIGHTS[name]
    const w = cut === 'wide' ? 2400 : 1100
    const h = cut === 'wide' ? 1200 : 1900
    const vx = w / 2
    const vy = cut === 'wide' ? 560 : 640
    /** Half the street's width at depth 1, and the eye's height. */
    const half = cut === 'wide' ? 1230 : 640
    const eye = cut === 'wide' ? 520 : 900
    const end = cut === 'wide' ? 2.7 : 2.9
    const pen = (width: number, d = 1) => Math.max(1.6, width / d)
    /** On a wall: how far down the street, how high above the ground. */
    const on = (side: Side, d: number, up: number): Pt => [+(vx + side * half / d).toFixed(1), +(vy + (eye - up) / d).toFixed(1)]
    /** On the ground: across (-1 to 1), and how far. */
    const floor = (x: number, d: number): Pt => [+(vx + x * half / d).toFixed(1), +(vy + eye / d).toFixed(1)]
    const quad = (side: Side, d1: number, d2: number, u1: number, u2: number) => poly(on(side, d1, u1), on(side, d2, u1), on(side, d2, u2), on(side, d1, u2))
    const wallLine = (side: Side, pts: Pt[], width: number, color = c.ink) => line(`M${pts.map(([d, u]) => on(side, d, u).join(' ')).join('L')}`, pen(width, pts[0]![0]), color)

    // --- sky and what stands far off -------------------------------------------------------------------------
    let out = `<rect width="${w}" height="${h}" fill="${c.sky[2]}"/>`
    const sunX = vx + (c.night ? 170 : -120) * (cut === 'wide' ? 1.6 : 0.8)
    const sunY = vy - (c.night ? 330 : 150)
    out += flat(oval(sunX, sunY, 760, 640), c.sky[1]) + flat(oval(sunX, sunY, 420, 350), c.sky[0]) + flat(oval(sunX, sunY, c.night ? 82 : 104), c.disc)
    if (c.night) {
        out += flat(oval(sunX - 26, sunY - 18, 16), c.cloud, 0.35) + flat(oval(sunX + 28, sunY + 26, 22), c.cloud, 0.35) + flat(oval(sunX + 20, sunY - 38, 9), c.cloud, 0.35)
        for (let i = 0; i < 34; i++) {
            const x = (i * 379.3) % w
            const y = (i * 197.7) % (vy * 0.8)
            out += flat(star(x, y, 4 + i % 4 * 2, 4, 0.25), '#fff6d6', 0.8)
        }
    }
    const cloud = (x: number, y: number, k: number) => move(flat('M-150 20C-170 -10 -130 -34 -100 -22C-90 -60 -30 -66 -10 -36C20 -58 70 -44 70 -14C110 -26 150 -4 140 20Z', c.cloud, 0.85) + flat('M-150 20H140V28H-150Z', c.cloud, 0.85), x, y, 0, k)
    out += cloud(vx - 330, vy - 400, 1.1) + cloud(vx + 380, vy - 250, 0.8) + cloud(vx + 40, vy - 520, 0.7)
    const skyline = (base: number, color: string, seed: number, lit: boolean) => {
        let d = `M${vx - 700} ${base + 300}`
        let x = vx - 700
        let windows = ''
        for (let i = 0; x < vx + 700; i++) {
            const bw = 50 + (i * 47 + seed * 31) % 60
            const top = base - 30 - (i * 83 + seed * 57) % 150
            const kind = (i + seed) % 4
            if (kind === 0) d += `L${x} ${top + 30}L${x + bw / 2} ${top}L${x + bw} ${top + 30}`
            else if (kind === 1) d += `L${x} ${top}H${x + bw * 0.6}V${top - 26}H${x + bw * 0.75}V${top}H${x + bw}`
            else if (kind === 2) d += `L${x} ${top + 14}Q${x + bw / 2} ${top - 30} ${x + bw} ${top + 14}`
            else d += `L${x} ${top}H${x + bw}`
            if (lit) for (let k = 0; k < 6; k++) if ((i * 7 + k * 5 + seed) % 3 === 0) windows += box(x + 10 + (k % 2) * 20, top + 44 + Math.floor(k / 2) * 26, 9, 13)
            x += bw
        }
        return flat(`${d}L${vx + 700} ${base + 300}Z`, color) + flat(windows || 'M0 0', c.window, c.night ? 0.9 : 0.55)
    }
    out += skyline(vy + 20, c.far[0], 2, false) + skyline(vy + 110, c.far[1], 5, true)

    // --- the street ---------------------------------------------------------------------------------------------
    const near = 0.42
    out += flat(poly(floor(-1, end), floor(1, end), floor(1, near), floor(-1, near)), c.ground[1])
    out += flat(poly(floor(-0.35, end), floor(0.3, end), floor(0.55, near), floor(-0.95, near)), c.ground[0], c.night ? 0.45 : 0.75)
    let stones = ''
    for (let r = 0; r < 26; r++) {
        const d = end / (1 + r * 0.145)
        const d2 = end / (1 + (r + 1) * 0.145)
        if (d < near) break
        stones += `M${floor(-1, d).join(' ')}L${floor(1, d).join(' ')}`
        for (let i = -9; i <= 9; i++) {
            const x = (i + (r % 2) / 2) / 9
            if (Math.abs(x) < 1 && (i * 5 + r * 3) % 7 < 5) stones += `M${floor(x, d).join(' ')}L${floor(x, d2).join(' ')}`
        }
    }
    out += line(stones, 3, c.ground[2])
    // A puddle and a manhole.
    const [px, py] = floor(-0.42, 1.02)
    out += flat(oval(px, py, 190, 34), c.ground[2], 0.8) + flat(oval(px + 6, py - 4, 176, 27), c.sky[0], 0.55) + line(`M${px - 90} ${py - 6}h70M${px + 20} ${py + 6}h60`, 4, '#fff')
    const [mx, my] = floor(0.42, 1.2)
    out += shape(oval(mx, my, 105, 25), c.ground[2], { ink: c.ink, w: 4 }) + line(`M${mx - 70} ${my - 7}h140M${mx - 80} ${my + 3}h160M${mx - 60} ${my + 12}h120`, 3, c.ground[1])

    // --- the houses ------------------------------------------------------------------------------------------------
    const tall = cut === 'wide' ? 2300 : 2700
    const wall = (side: Side) => {
        const [lit, base, dark] = side < 0 ? c.left : c.right
        let o = flat(quad(side, near, end, 0, tall), base)
        const shadeId = side < 0 ? 'wl' : 'wr'
        o += `<clipPath id="${shadeId}"><path d="${quad(side, near, end, 0, tall)}"/></clipPath><g clip-path="url(#${shadeId})">`
        // Where the last light falls.
        o += flat(poly(on(side, end, 60), on(side, end, tall), on(side, 1.9, tall), on(side, 1.25, 900), on(side, 1.5, 200)), lit, side < 0 ? 1 : 0.5)
        o += flat(poly(on(side, 1.06, tall), on(side, 0.86, tall), on(side, 0.62, 760), on(side, 0.8, 640)), lit, side < 0 ? 0.6 : 0.25)
        // Loose bricks.
        for (let i = 0; i < 70; i++) {
            const d = 0.5 + (i * 0.6180339) % 1 * (end - 0.6)
            const u = 40 + (i * 271) % 1500
            const l = 0.05 * d
            o += line(`${poly(on(side, d, u), on(side, d + l, u), on(side, d + l, u + 30), on(side, d, u + 30))}`, pen(3.2, d), dark)
            if (i % 3 === 0) o += flat(poly(on(side, d, u), on(side, d + l, u), on(side, d + l, u + 30), on(side, d, u + 30)), i % 2 ? lit : dark, 0.5)
        }
        o += '</g>'
        // Plinth and a ledge between the floors.
        o += flat(quad(side, near, end, 0, 74), dark) + wallLine(side, [[near, 74], [end, 74]], 5)
        for (const u of [620, 1190, 1760]) o += shape(quad(side, near, end, u, u + 34), lit, { w: 3.5, ink: c.ink }) + flat(quad(side, near, end, u - 26, u), dark, 0.75)
        return o
    }
    const win = (side: Side, d: number, u: number, on_: boolean, shutters = true) => {
        const [lit, , dark] = side < 0 ? c.left : c.right
        const l = 0.2 * d
        const ht = 290
        let o = shape(quad(side, d - 0.015 * d, d + l + 0.015 * d, u - 18, u + ht + 22), lit, { w: pen(4, d), ink: c.ink })
        o += shape(quad(side, d, d + l, u, u + ht), on_ ? c.window : dark, { w: pen(4, d), ink: c.ink })
        if (on_) o += flat(poly(on(side, d, u), on(side, d + l * 0.35, u), on(side, d + l * 0.2, u + ht * 0.55), on(side, d, u + ht * 0.7)), '#fff', 0.4)
        else o += flat(poly(on(side, d + l * 0.15, u + ht), on(side, d + l * 0.45, u + ht), on(side, d + l * 0.2, u + ht * 0.4), on(side, d, u + ht * 0.4)), lit, 0.6)
        o += wallLine(side, [[d + l / 2, u], [d + l / 2, u + ht]], 5) + wallLine(side, [[d, u + ht * 0.55], [d + l, u + ht * 0.55]], 5)
        o += shape(quad(side, d - 0.03 * d, d + l + 0.03 * d, u - 40, u - 14), lit, { w: pen(4, d), ink: c.ink })
        if (shutters) for (const at of [d - l * 0.5, d + l + 0.012 * d]) {
            o += shape(quad(side, at, at + l * 0.44, u - 4, u + ht), side < 0 ? (c.night ? '#2f6d7c' : '#4f8a80') : (c.night ? '#2a4a68' : '#4a6466'), { w: pen(4, d), ink: c.ink })
            for (let k = 1; k < 8; k++) o += wallLine(side, [[at + l * 0.08, u + k * ht / 8], [at + l * 0.36, u + k * ht / 8]], 3)
        }
        return o
    }
    const arch = (side: Side, d: number, wide: number, ht: number, fill: string, inner = '') => {
        const pts: Pt[] = [on(side, d, 0), on(side, d, ht - 120)]
        for (let i = 0; i <= 12; i++) {
            const a = Math.PI * (1 - i / 12)
            pts.push(on(side, d + wide / 2 + Math.cos(a) * wide / 2, ht - 120 + Math.sin(a) * 120))
        }
        pts.push(on(side, d + wide, 0))
        const [lit] = side < 0 ? c.left : c.right
        return `${line(poly(...pts), pen(52, d), c.ink)}${line(poly(...pts), pen(42, d), lit)}${shape(poly(...pts), fill, { w: pen(5, d), ink: c.ink })}${inner}`
    }

    out += wall(-1) + wall(1)
    // Left: a door, windows with their shutters, a drainpipe.
    const door = cut === 'wide' ? 1.0 : 1.35
    out += arch(-1, door, 0.3 * door, 520, c.night ? '#7a3b3f' : '#a34a3c', wallLine(-1, [[door + 0.15 * door, 0], [door + 0.15 * door, 515]], 5) + [90, 230].map(u => shape(quad(-1, door + 0.03 * door, door + 0.12 * door, u, u + 110), c.night ? '#5c2c36' : '#7f3636', { w: pen(4, door), ink: c.ink }) + shape(quad(-1, door + 0.18 * door, door + 0.27 * door, u, u + 110), c.night ? '#5c2c36' : '#7f3636', { w: pen(4, door), ink: c.ink })).join('') + flat(oval(...on(-1, door + 0.17 * door, 210), 6), '#ffd45e'))
    for (const [d, u, lit] of [[0.72, 760, true], [1.12, 760, false], [1.7, 760, true], [0.72, 1330, false], [1.12, 1330, true], [1.7, 1330, true], [2.1, 250, true]] as [number, number, boolean][]) out += win(-1, d, u, lit)
    out += line(`M${on(-1, 1.52, 0).join(' ')}L${on(-1, 1.52, tall).join(' ')}`, 20, c.ink) + line(`M${on(-1, 1.52, 0).join(' ')}L${on(-1, 1.52, tall).join(' ')}`, 12, c.left[0])

    // Right: a shop with an awning, or the back door of a bank.
    if (theme === 'paws') {
        const [a, b] = cut === 'wide' ? [0.86, 1.42] : [1.25, 1.95]
        out += shape(quad(1, a, b, 110, 470), c.window, { w: 5, ink: c.ink }) + flat(poly(on(1, a, 110), on(1, a + 0.2, 110), on(1, a + 0.12, 470), on(1, a, 470)), '#fff', 0.35)
        // Loaves, jars and pies in the window.
        for (let i = 0; i < 5; i++) {
            const d = a + 0.06 + i * (b - a) / 5.2
            const [x, y] = on(1, d + 0.02, 150)
            const k = 1 / d
            out += i % 2 ? move(shape('M-34 0C-40 -46 40 -46 34 0Z', '#c4763c', { w: 4, ink: c.ink, sh: '#8f4c30' }), x, y, 0, k) : move(shape(box(-20, -58, 40, 58, 8), '#ffb52e', { w: 4, ink: c.ink, sh: '#d27d1e' }) + shape(box(-24, -70, 48, 15, 4), '#d8443a', { w: 4, ink: c.ink }), x, y, 0, k)
        }
        out += wallLine(1, [[(a + b) / 2, 110], [(a + b) / 2, 470]], 7) + shape(quad(1, a - 0.03, b + 0.03, 80, 116), c.right[0], { w: 4, ink: c.ink })
        const n = 8
        for (let i = 0; i < n; i++) {
            const d1 = a - 0.05 + i * (b - a + 0.1) / n
            const d2 = d1 + (b - a + 0.1) / n
            const [x1, y1] = on(1, d1, 560)
            const [x2, y2] = on(1, d2, 560)
            const [x3, y3] = on(1, d2, 430)
            const [x4, y4] = on(1, d1, 430)
            const out1 = 120 / d1
            const out2 = 120 / d2
            const fill = i % 2 ? '#fff1d6' : '#d8443a'
            out += shape(`M${x1} ${y1}L${x2} ${y2}L${x3 - out2} ${y3}L${x4 - out1} ${y4}Z`, c.night ? (i % 2 ? '#b9b6d8' : '#a83a58') : fill, { w: 4, ink: c.ink })
            out += shape(`M${x4 - out1} ${y4}L${x3 - out2} ${y3}q${(x4 - out1 - x3 + out2) / 2 + 2} ${40 / d1} ${x4 - out1 - x3 + out2} ${y4 - y3}Z`, c.night ? (i % 2 ? '#9b97c4' : '#8a2f4e') : (i % 2 ? '#e4cfae' : '#b03436'), { w: 4, ink: c.ink })
        }
    } else {
        const [a, b] = cut === 'wide' ? [0.92, 1.36] : [1.3, 1.9]
        out += shape(quad(1, a - 0.05, b + 0.05, 0, 580), c.right[0], { w: 5, ink: c.ink }) + shape(quad(1, a, b, 0, 530), '#6f86a0', { w: 6, ink: c.ink })
        const m = (a + b) / 2 - 0.03
        const [x, y] = on(1, m, 270)
        const k = 1 / m
        out += `<g transform="translate(${x} ${y}) scale(${0.42 * k} ${k})">` + shape(oval(0, 0, 190), '#93aac2', { sh: '#5a6f8c', li: '#d5e4f2', w: 6, ink: c.ink, s: [18, 18] }) + shape(oval(0, 0, 140), '#7d94ae', { w: 5, ink: c.ink }) + Array.from({ length: 12 }, (_, i) => { const r = i * Math.PI / 6; return shape(oval(Math.cos(r) * 165, Math.sin(r) * 165, 11), '#d5e4f2', { w: 4, ink: c.ink }) }).join('') + line('M-90 0H90M0 -90V90M-64 -64L64 64M64 -64L-64 64', 22, c.ink) + line('M-90 0H90M0 -90V90M-64 -64L64 64M64 -64L-64 64', 13, '#ffc531') + shape(oval(0, 0, 34), '#ffc531', { sh: '#c97f1c', w: 6, ink: c.ink }) + '</g>'
        out += shape(quad(1, a - 0.02, b + 0.02, 600, 700), '#2b2536', { w: 5, ink: c.ink })
        const [sx, sy] = on(1, m, 650)
        out += `<g transform="translate(${sx} ${sy}) skewY(${cut === 'wide' ? 17 : 22}) scale(${0.62 * k} ${k})"><text text-anchor="middle" dominant-baseline="central" font-family="Lilita One" font-size="78" fill="#ffd45e">BANK</text></g>`
    }
    for (const [d, u, lit] of [[0.7, 780, false], [1.12, 780, true], [1.75, 780, false], [0.7, 1350, true], [1.12, 1350, false], [1.75, 1350, true], [2.12, 260, true]] as [number, number, boolean][]) out += win(1, d, u, lit, theme === 'paws')
    // A fire escape.
    const fd = 1.62
    for (const u of [700, 1270]) {
        const [x1, y1] = on(1, fd, u)
        const [x2, y2] = on(1, fd + 0.42, u)
        const s = 96 / fd
        out += shape(poly([x1, y1], [x2, y2], [x2 - s * 0.8, y2 + 6], [x1 - s, y1 + 8]), c.right[2], { w: 4, ink: c.ink })
        out += line(`M${x1 - s} ${y1 + 8}V${y1 - 70}L${x2 - s * 0.8} ${y2 - 56}V${y2 + 6}M${x1 - s} ${y1 - 70}H${x1}` + [0.25, 0.5, 0.75].map(k => `M${x1 - s + (x2 + s * 0.2 - x1) * k} ${y1 + 8 + (y2 - 2 - y1) * k}v-72`).join(''), 5, c.ink)
    }
    // Washing on a line, high over the street.
    const [ax, ay] = on(-1, 1.6, cut === 'wide' ? 960 : 1180)
    const [bx, by] = on(1, 1.6, cut === 'wide' ? 960 : 1180)
    const sag = 60
    const rope = (t: number): Pt => [ax + (bx - ax) * t, ay + (by - ay) * t + sag * 4 * t * (1 - t)]
    out += line(`M${ax} ${ay}Q${(ax + bx) / 2} ${(ay + by) / 2 + sag * 2} ${bx} ${by}`, 4, c.ink)
    ;[[0.14, '#d8443a', 0], [0.26, '#fff1d6', 1], [0.4, '#4f9a94', 2], [0.62, '#ffc531', 1], [0.74, '#fff1d6', 0], [0.86, '#7b8fc4', 2]].forEach(([t, color, kind]) => {
        const [x, y] = rope(t as number)
        const d = kind === 0 ? 'M-34 0H34L30 62H-30Z' : kind === 1 ? 'M-40 0L-16 -2C-10 10 10 10 16 -2L40 0L52 28L36 36L30 24V74H-30V24L-36 36L-52 28Z' : 'M-22 0H-2V40L14 52L4 64L-22 48ZM10 0H28V40L44 52L34 64L10 48Z'
        out += move(shape(d, color as string, { sh: '#00000033', s: [6, 4], w: 3.5, ink: c.ink }), x, y, 0, 0.9)
    })
    // The far ends of both walls catch the light.
    for (const side of [-1, 1] as const) out += wallLine(side, [[end, 0], [end, tall]], 8)

    // --- in front ----------------------------------------------------------------------------------------------------
    const lamp = (x: number, y: number, k: number) => move(
        (c.night ? `<radialGradient id="lg"><stop offset="0" stop-color="${c.glow}" stop-opacity=".75"/><stop offset="1" stop-color="${c.glow}" stop-opacity="0"/></radialGradient>${`<circle cx="0" cy="-560" r="230" fill="url(#lg)"/>`}${flat('M-34 -520L-190 0H190L34 -520Z', c.glow, 0.16)}` : '')
        + shape('M-9 -500H9L13 0H-13Z', '#38424f', { sh: '#222936', w: 5, ink: c.ink }) + shape('M-30 0C-30 -30 -18 -50 -14 -70H14C18 -50 30 -30 30 0Z', '#38424f', { sh: '#222936', li: '#66788a', w: 5, ink: c.ink }) + shape(box(-20, -240, 40, 16, 5), '#66788a', { w: 4, ink: c.ink })
        + line('M-46 -486Q0 -510 46 -486', 8, c.ink)
        + shape('M-26 -504L-40 -596H40L26 -504Z', c.night ? '#fff0b0' : '#ffe9b8', { sh: c.night ? '#ffc94f' : '#e8b978', s: [12, 4], w: 5, ink: c.ink }) + line('M0 -504V-596', 4, c.ink) + shape('M-52 -594C-40 -632 40 -632 52 -594Z', '#38424f', { sh: '#222936', li: '#66788a', w: 5, ink: c.ink }) + shape(oval(0, -632, 9), '#66788a', { w: 4, ink: c.ink }), x, y, 0, k)
    const crate = (x: number, y: number, k: number, r = 0) => move(shape(box(-70, -120, 140, 120, 4), '#a8703f', { sh: '#774a32', li: '#d79a5f', s: [14, 10], w: 5.5, ink: c.ink }) + shape(box(-54, -104, 108, 88, 2), '#7f5236', { w: 4, ink: c.ink }) + line('M-54 -74H54M-54 -45H54', 4, c.ink) + shape(poly([-54, -104], [-36, -104], [54, -16], [36, -16]), '#a8703f', { w: 4, ink: c.ink }), x, y, r, k)
    const bag = (x: number, y: number, k: number) => move(shape('M-10 -110C-60 -96 -84 -40 -76 -6C-50 6 50 6 78 -6C86 -44 58 -98 12 -110Z', '#3b3346', { sh: '#251f30', li: '#6a5f7c', s: [14, 10], w: 5.5, ink: c.ink }) + shape('M-14 -108C-30 -130 -12 -142 0 -128C14 -144 32 -128 14 -106Z', '#3b3346', { w: 5, ink: c.ink }) + line('M-30 -80C-44 -60 -50 -40 -50 -24M16 -88C30 -70 38 -52 40 -30', 4, '#6a5f7c'), x, y, 0, k)
    const can = (x: number, y: number, k: number, r = 0) => move(shape('M-54 -112L-44 -4C-20 8 20 8 44 -4L54 -112Z', c.night ? '#7088a4' : '#94a3a8', { sh: c.night ? '#445576' : '#66707d', li: '#d3e0e6', s: [16, 6], w: 5.5, ink: c.ink }) + line('M-32 -100L-26 -10M-10 -98L-8 -6M14 -98L12 -6M36 -100L29 -10', 5, c.night ? '#445576' : '#66707d') + shape('M-66 -118C-62 -142 -30 -152 0 -152C30 -152 62 -142 66 -118C30 -104 -30 -104 -66 -118Z', c.night ? '#8fa7c2' : '#b6c4c8', { sh: c.night ? '#5a6f90' : '#7f8c96', li: '#eef6fa', w: 5.5, ink: c.ink }) + shape('M-16 -150C-16 -168 16 -168 16 -150L8 -148C6 -158 -6 -158 -8 -148Z', '#7b8ea0', { w: 4.5, ink: c.ink }), x, y, r, k)
    if (cut === 'wide') {
        out += lamp(476, 985, 0.98) + can(312, 1090, 1.25) + bag(190, 1118, 1.35) + bag(420, 1122, 1.0) + crate(74, 1096, 1.35)
        out += crate(2330, 1120, 1.4) + crate(2300, 960, 1.1, -3) + bag(2150, 1128, 1.1)
        out += lamp(1888, 905, 0.72)
    } else {
        out += lamp(236, 1330, 0.95) + can(120, 1500, 1.2) + bag(250, 1520, 1.0) + crate(1010, 1500, 1.25) + bag(870, 1520, 1.05)
    }
    // Everything in one light.
    out += `<linearGradient id="fall" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${c.ink}" stop-opacity=".22"/><stop offset=".35" stop-color="${c.ink}" stop-opacity="0"/><stop offset=".7" stop-color="${c.ink}" stop-opacity="0"/><stop offset="1" stop-color="${c.ink}" stop-opacity=".5"/></linearGradient><rect width="${w}" height="${h}" fill="url(#fall)"/>`
    return { w, h, svg: out }
}
