// Logos, big titles and the frames round the boards.
import { box, contour, CREAM, flat, INK, line, move, oval, shape, star, uid } from './kit'
import { head, pawMark } from './raccoon'

export const FACE = 'Lilita One'

interface Look { top: string, low: string, side: string, sh?: string }
export const LOOKS = {
    cream: { top: '#fffaf0', low: '#f3cd97', side: '#b0683c' },
    gold: { top: '#fff0a0', low: '#ffb92e', side: '#b8570f' },
    red: { top: '#ff8d72', low: '#e23b3a', side: '#8c1c38' },
    blue: { top: '#c4e4ff', low: '#5aa2ee', side: '#274a9c' },
    pink: { top: '#ffd0e2', low: '#f0609c', side: '#86256b' },
    mint: { top: '#d9ffe4', low: '#5fd08e', side: '#1f6d56' }
} satisfies Record<string, Look>

/** Lettering with a cut-out look: every letter its own tilt and height. `x`,`y` is the middle of the baseline. */
export function letters(text: string, x: number, y: number, size: number, look: Look, o: { depth?: number, wild?: number, pen?: number, over?: (clip: string) => string } = {}): string {
    const wild = o.wild ?? 1
    const turn = [...text].map((_, i) => ((i * 5 + text.length * 3) % 7 - 3) * 1.6 * wild)
    let was = 0
    const dy = [...text].map((_, i) => {
        const at = ((i * 3 + 1) % 4 - 1.5) * size * 0.035 * wild
        const step = at - was
        was = at
        return step.toFixed(1)
    })
    const attr = `font-family="${FACE}" font-size="${size}" text-anchor="middle" letter-spacing="${size * 0.02}" rotate="${turn.map(t => t.toFixed(1)).join(' ')}" dy="${dy.join(' ')}"`
    const put = (tx: number, ty: number, paint: string) => `<text x="${x + tx}" y="${y + ty}" ${attr} ${paint}>${text}</text>`
    const depth = o.depth ?? size * 0.085
    const pen = o.pen ?? size * 0.15
    const id = uid('g')
    const clip = uid('t')
    let out = `<linearGradient id="${id}" x1="0" x2="0" y1="0" y2="1"><stop offset=".56" stop-color="${look.top}"/><stop offset=".56" stop-color="${look.low}"/></linearGradient><clipPath id="${clip}"><text x="${x}" y="${y}" ${attr}>${text}</text></clipPath>`
    for (let i = 4; i >= 0; i--) out += put(0, depth * i / 4, `fill="${INK}" stroke="${INK}" stroke-width="${pen}" stroke-linejoin="round"`)
    for (let i = 4; i > 0; i--) out += put(0, depth * i / 4, `fill="${look.side}" stroke="${look.side}" stroke-width="${size * 0.012}"`)
    out += put(0, depth * 0.35, `fill="none" stroke="${INK}" stroke-width="${size * 0.02}" opacity=".35"`)
    out += put(0, 0, `fill="url(#${id})" stroke="${INK}" stroke-width="${size * 0.02}"`)
    return out + (o.over?.(clip) ?? '')
}

const shine = (x: number, y: number, r: number) => flat(star(x, y, r, 4, 0.2), '#fff')

/** Honey over the top of some lettering, running down in drops. */
function honey(clip: string, x: number, y: number, w: number, top: number, drops: [number, number][]): string {
    let wave = `M${x - w / 2} ${y - top - 80}H${x + w / 2}V${y - top * 0.62}`
    const n = 9
    for (let i = n; i > 0; i--) {
        const at = x - w / 2 + (i - 0.5) * w / n
        wave += `Q${at} ${y - top * (0.62 - (i % 3) * 0.13)} ${x - w / 2 + (i - 1) * w / n} ${y - top * 0.62}`
    }
    return `<g clip-path="url(#${clip})">${flat(`${wave}Z`, '#ffb52a')}${line(wave.slice(wave.indexOf('V') + 1).replace(/^[^Q]*/, `M${x + w / 2} ${y - top * 0.62}`), 6, '#c96f12')}</g>`
        + drops.map(([dx, len]) => shape(`M${x + dx - 13} ${y - top * 0.56}C${x + dx - 9} ${y - top * 0.4} ${x + dx - 9} ${y + len - 24} ${x + dx - 11} ${y + len - 12}C${x + dx - 19} ${y + len + 16} ${x + dx + 19} ${y + len + 16} ${x + dx + 11} ${y + len - 12}C${x + dx + 9} ${y + len - 24} ${x + dx + 9} ${y - top * 0.4} ${x + dx + 13} ${y - top * 0.56}Z`, '#ffb52a', { sh: '#d97f16', li: '#fff0a0', s: [4, 4], l: [3, 3], w: 4, ink: '#a2590f' })).join('')
}

/** 900 × 430. */
export const logoPaws = () => letters('STICKY', 372, 168, 176, LOOKS.cream, { over: clip => honey(clip, 372, 168, 620, 130, [[-148, 30], [-79, -26], [110, 8], [246, -14]]) })
    + letters('PAWS', 480, 374, 232, LOOKS.red, { wild: 0.8 })
    + move(shape(oval(0, 0, 84), '#ffc531', { sh: '#d08318', li: '#fff3a6', s: [8, 9], w: 8 }) + shape(oval(0, 0, 63), '#eda71f', { sh: '#c97a12', s: [-6, -7], w: 4, ink: '#a2590f' }) + pawMark(0, -1, 2.1, '#8a4a0e'), 138, 312, -14, 1.04)
    + shine(716, 92, 30) + shine(812, 232, 22)

/** 900 × 430. */
export const logoHeist = () => letters('TRASH PANDA', 450, 206, 132, LOOKS.cream, {})
    + contour(move(head('sly', 'smirk', 'fedora'), 186, 322, -8, 0.7), [9, INK])
    + letters('HEIST', 556, 386, 188, LOOKS.gold, { wild: 0.8 }) + shine(842, 118, 26) + shine(330, 286, 18)

/** Titles over the whole scene: [text, look, size]; every one is 1000 × 260. */
export const TITLES: Record<string, () => string> = {
    night: () => letters('NIGHT SHIFT', 500, 178, 168, LOOKS.blue),
    score: () => letters('THE BIG SCORE', 500, 172, 146, LOOKS.gold),
    light: () => letters('LIGHTS ON!', 500, 178, 176, LOOKS.cream),
    nice: () => letters('NICE HAUL!', 500, 178, 178, LOOKS.mint),
    huge: () => letters('HUGE HAUL!', 500, 178, 178, LOOKS.blue),
    grand: () => letters('GRAND THEFT!', 500, 174, 152, LOOKS.pink),
    max: () => letters('CLEANED OUT!', 500, 174, 152, LOOKS.gold),
    spins: () => letters('MORE SPINS!', 500, 178, 160, LOOKS.mint)
}

export const HEIST_TITLES: Record<string, () => string> = {
    night: () => letters('NIGHT HEIST', 500, 176, 158, LOOKS.blue),
    dive: () => letters('DUMPSTER DIVE', 500, 172, 124, LOOKS.mint),
    spins: () => letters('MORE SPINS!', 500, 178, 160, LOOKS.mint),
    done: () => letters('HEIST COMPLETE', 500, 168, 113, LOOKS.gold),
    max: () => letters('MAX WIN!', 500, 178, 190, LOOKS.red),
    big: () => letters('BIG WIN', 500, 178, 200, LOOKS.cream),
    mega: () => letters('MEGA WIN', 500, 178, 184, LOOKS.mint),
    epic: () => letters('EPIC WIN', 500, 178, 190, LOOKS.blue),
    master: () => letters('MASTER HEIST', 500, 172, 137, LOOKS.pink),
    legend: () => letters('LEGENDARY!', 500, 174, 166, LOOKS.gold)
}

// --- frames --------------------------------------------------------------------------------------------------------

export const FRAME = 46

/** Boards round `cols` × `rows` cells of `cell` px; x 0, y 0 is the frame's own corner. */
export function frame(cols: number, rows: number, cellW: number, cellH: number, kind: 'wood' | 'steel'): { w: number, h: number, svg: string } {
    const iw = cols * cellW
    const ih = rows * cellH
    const t = FRAME
    const w = iw + 2 * t
    const h = ih + 2 * t
    const wood = kind === 'wood'
    const [base, sh, li, grain] = wood ? ['#b0713f', '#7b4a32', '#e2a566', '#8a5636'] : ['#6d88a0', '#435a74', '#b6cedd', '#54708a']
    const plank = (x: number, y: number, pw: number, ph: number, seed: number) => {
        const flatwise = pw > ph
        let g = ''
        const n = Math.round((flatwise ? pw : ph) / 70)
        for (let i = 0; i < n; i++) {
            const at = ((i * 73 + seed * 41) % 100) / 100
            const along = (i + 0.3) * 70
            if (wood) g += flatwise ? line(`M${x + along} ${y + 8 + at * (ph - 16)}q20 ${at > 0.5 ? 4 : -4} ${34 + at * 26} 0`, 3, grain) : line(`M${x + 8 + at * (pw - 16)} ${y + along}q${at > 0.5 ? 4 : -4} 20 0 ${34 + at * 26}`, 3, grain)
            else g += flat(flatwise ? oval(x + along + 16, y + ph / 2, 5) : oval(x + pw / 2, y + along + 16, 5), sh) + flat(flatwise ? oval(x + along + 14.5, y + ph / 2 - 1.5, 2.4) : oval(x + pw / 2 - 1.5, y + along + 14.5, 2.4), '#e8f3fa')
        }
        return shape(box(x, y, pw, ph, 7), base, { sh, li, s: [6, 7], l: [4, 4], w: 6, in: g })
    }
    let out = shape(box(t - 10, t - 10, iw + 20, ih + 20, 6), wood ? '#2c2130' : '#17303b', { w: 0 })
    for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) out += flat(box(t + c * cellW + 3, t + r * cellH + 3, cellW - 6, cellH - 6, 12), (c + r) % 2 ? (wood ? '#3a2c3d' : '#1f3e4a') : (wood ? '#423246' : '#244855'))
    // The frame throws a shadow on the board.
    out += flat(`M${t - 10} ${t - 10}H${t + iw + 10}V${t + 12}H${t + 12}V${t + ih + 10}H${t - 10}Z`, INK, 0.45)
    out += plank(8, 26, t - 12, h - 52, 1) + plank(w - t + 4, 26, t - 12, h - 52, 2) + plank(16, 6, w - 32, t - 10, 3) + plank(16, h - t + 4, w - 32, t - 10, 4)
    const corner = (x: number, y: number, r: number) => move(shape('M-34 -34H40C46 -34 46 -10 40 -8H-4C-8 -8 -8 -8 -8 -4V40C-10 46 -34 46 -34 40Z', '#ffc531', { sh: '#c97f1c', li: '#fff0a0', s: [6, 6], l: [4, 4], w: 5.5 }) + [[-21, -21], [24, -21], [-21, 24]].map(([a, b]) => flat(oval(a!, b!, 5), '#8a4a0e')).join(''), x, y, r)
    out += corner(36, 36, 0) + corner(w - 36, 36, 90) + corner(w - 36, h - 36, 180) + corner(36, h - 36, 270)
    return { w, h, svg: out }
}

/** A plate that hangs on the frame: a number goes on it. 260 × 150. */
export const plate = () => line('M52 0V34M208 0V34', 12) + line('M52 0V34M208 0V34', 5, '#e8a63a') + shape(box(8, 30, 244, 112, 14), '#3a2c3d', { sh: '#271c2b', li: '#6a5470', s: [8, 8], w: 7 }) + line(box(20, 42, 220, 88, 8), 4, '#e8a63a') + [[24, 46], [236, 46], [24, 126], [236, 126]].map(([x, y]) => flat(oval(x!, y!, 5), CREAM)).join('')

/** The paw print a winner leaves, by metal. 100 × 100. */
export const print = (tier: 1 | 2 | 3) => {
    const [fill, sh, glow] = ([['#d98a52', '#8a4a2e', '#f0a870'], ['#c7d5e6', '#6f7fa0', '#ffffff'], ['#ffc531', '#b8690f', '#fff0a0']] as const)[tier - 1]!
    return flat(box(4, 4, 92, 92, 13), fill, 0.2) + line(box(5, 5, 90, 90, 12), 5, fill) + line(box(5, 5, 90, 90, 12), 1.6, glow) + pawMark(52, 54, 1.72, sh) + pawMark(50, 51, 1.72, fill) + (tier === 3 ? flat(star(80, 22, 13, 4, 0.22), '#fff') : '')
}
