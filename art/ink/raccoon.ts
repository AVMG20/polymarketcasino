// The raccoon both slots star, in parts: the game moves them. Origin between his feet, y up is negative, about 620 tall.
import { box, contour, CREAM, flat, flip, GOLD, hatch, INK, line, move, oval, poly, shape, star } from './kit'

export const FUR = '#94857f'
export const FUR_SH = '#665960'
export const FUR_LI = '#b9aaa0'
export const PALE = '#f3e4cf'
export const PALE_SH = '#cbb09d'
export const MASK = '#34293a'
export const TEAL = '#1f6f78'
export const TEAL_SH = '#154a56'
export const TEAL_LI = '#3b9a9d'
export const RED = '#d8443a'
export const RED_SH = '#982b36'

const fur = { sh: FUR_SH, li: FUR_LI, s: [14, 8] as [number, number], l: [5, 5] as [number, number], w: 6 }

/** Half of a face, mirrored: every d here is for his left (our right) side. */
const both = (part: string) => part + flip(part)

export type Eyes = 'sly' | 'wide' | 'shut' | 'joy' | 'coins'
export type Mouth = 'smirk' | 'grin' | 'open' | 'oh'
export type Hat = 'beanie' | 'fedora' | 'none'

const HEAD = 'M0 -92C40 -96 78 -78 98 -40C106 -24 110 -8 112 6L142 16L122 30L140 50L114 54L120 78L90 72C70 92 34 100 0 100C-34 100 -70 92 -90 72L-120 78L-114 54L-140 50L-122 30L-142 16L-112 6C-110 -8 -106 -24 -98 -40C-78 -78 -40 -96 0 -92Z'

export function head(eyes: Eyes, mouth: Mouth, hat: Hat): string {
    const ear = shape('M44 -74C52 -118 82 -142 112 -136C128 -108 120 -64 92 -38Z', FUR, fur) + shape('M66 -78C70 -104 88 -120 103 -118C111 -98 105 -72 88 -54Z', '#e7a798', { sh: '#b06f73', s: [8, 5], w: 4 })
    let out = both(ear)
    out += shape(HEAD, FUR, { ...fur, s: [16, 10], in:
        // Pale brows and cheeks round a dark mask, a dark blaze up the forehead.
        both(flat('M14 -34C40 -66 84 -58 108 -16L150 10L150 40L110 26Z', PALE))
        + both(flat('M20 70C60 44 92 40 150 34L150 90L60 110L0 110Z', PALE))
        + flat('M-11 -100H11L15 -40L6 0H-6L-15 -40Z', MASK, 0.85)
        + both(flat('M4 -14C30 -48 74 -44 96 -8C108 14 124 24 132 34C104 52 60 56 36 40C18 30 8 12 4 -14Z', MASK))
        + flat('M80 40C110 50 130 60 150 60L150 120L40 120C70 100 84 74 80 40Z', PALE_SH, 0.65)
    })
    // Whisker tufts on the cheeks.
    out += line('M92 56l20 4M90 64l15 8', 3.5) + line('M-92 56l-20 4M-90 64l-15 8', 3.5)

    // The muzzle stands off the face.
    out += shape('M0 6C26 4 46 22 56 42C66 64 44 88 0 90C-44 88 -66 64 -56 42C-46 22 -26 4 0 6Z', PALE, { sh: PALE_SH, li: '#fffaf0', s: [10, 9], l: [4, 5], w: 0 })

    const eye = (side: 1 | -1) => {
        const x = 47 * side
        const y = -4
        if (eyes === 'shut') return line(`M${x - 23} ${y + 4}Q${x} ${y + 16} ${x + 23} ${y + 2}`, 7, '#0e0912') + line(`M${x - 23} ${y + 2}Q${x} ${y + 13} ${x + 23} ${y}`, 3, FUR_LI)
        if (eyes === 'joy') return line(`M${x - 23} ${y + 12}Q${x} ${y - 26} ${x + 23} ${y + 12}`, 9, CREAM)
        const big = eyes !== 'sly'
        const d = big ? oval(x, y - 3, 25, 29) : `M${x - 27 * side} ${y + 8}C${x - 26 * side} ${y - 6} ${x - 16 * side} ${y - 6} ${x + 6 * side} ${y - 16}C${x + 20 * side} ${y - 20} ${x + 27 * side} ${y - 12} ${x + 26 * side} ${y + 4}C${x + 22 * side} ${y + 22} ${x - 20 * side} ${y + 26} ${x - 27 * side} ${y + 8}Z`
        let e = shape(d, '#fffbe8', { sh: '#e4c998', s: [0, -9], w: 5 })
        if (eyes === 'coins') return shape(oval(x, y - 3, 27, 29), GOLD, { sh: '#d98a1c', li: '#fff0a0', s: [6, 7], w: 5, in: '' }) + flat(oval(x - 1, y - 4, 17, 19), '#ffdf6b') + pawMark(x - 1, y - 2, 0.62, '#b86a12')
        const px = x - (big ? 4 : 5) * side + 4
        const py = big ? y : y + 4
        e += flat(oval(px, py, big ? 12 : 10, big ? 15 : 12), '#e39b22') + flat(oval(px, py, big ? 7 : 6.5, big ? 10 : 9.5), '#150c14') + flat(oval(px - 4, py - 5, 3.6), '#fff')
        return e
    }
    out += eye(1) + eye(-1)
    if (eyes === 'sly') {
        // Heavy brows that mean business.
        out += both(shape('M10 -18C28 -26 54 -36 82 -28C86 -36 82 -42 74 -44C48 -50 22 -38 8 -28Z', '#4a3b48', { w: 4.5, sh: '#2a1f2d', s: [3, 4] }))
    } else if (eyes !== 'shut') out += both(shape('M20 -48C36 -62 62 -62 76 -48C74 -54 66 -68 48 -68C32 -68 22 -58 20 -48Z', '#4a3b48', { w: 4 }))

    // Mouth under the nose.
    if (mouth === 'smirk') {
        out += shape('M-40 50C-16 64 22 64 52 42C54 60 34 78 4 78C-20 78 -36 66 -40 50Z', '#fffaf0', { sh: '#dcc7ae', s: [3, 7], w: 5, in: line('M-22 50V80M-4 54V84M14 54V84M32 48V78', 2.5) + flat('M15.5 50H31V80H15.5Z', GOLD) + flat('M18 55l8 -3 -5 14Z', '#fff3b8') })
        out += line('M44 36Q58 38 58 50', 5)
    } else if (mouth === 'grin') {
        out += shape('M-50 42C-24 56 24 56 50 42C54 70 34 88 0 88C-34 88 -54 70 -50 42Z', '#fffaf0', { sh: '#dcc7ae', s: [3, 8], w: 5, in: line('M-32 46V88M-16 50V88M0 50V90M16 50V88M32 46V86M-54 68Q0 78 54 68', 2.5) + flat('M17.5 50H31V71H17.5Z', GOLD) })
        out += line('M-58 38Q-50 38 -48 46M58 38Q50 38 48 46', 5)
    } else if (mouth === 'open') {
        out += shape('M-46 44C-20 54 20 54 46 44C50 80 32 104 0 104C-32 104 -50 80 -46 44Z', '#6d1f2c', { sh: '#451320', s: [-4, -10], w: 5.5, in: flat('M-30 92C-16 74 16 74 30 92L20 112H-20Z', '#ef7f78') + flat('M-48 42C-20 54 20 54 48 42L46 58C20 68 -20 68 -46 58Z', '#fffaf0') + line('M-16 50V66M0 50V66M16 50V66', 2.5) })
    } else out += shape(oval(0, 68, 15, 17), '#6d1f2c', { sh: '#451320', s: [-3, -6], w: 5.5, in: flat(oval(0, 82, 12, 9), '#ef7f78') })
    // The nose.
    out += shape('M-22 14C-14 4 14 4 22 14C24 26 10 38 0 40C-10 38 -24 26 -22 14Z', '#2b1f2c', { li: '#6b5568', l: [2, 5], w: 5 }) + flat(oval(-7, 14, 7, 4), '#fff', 0.85)

    if (hat === 'beanie') {
        out += shape('M-104 -52C-112 -124 -62 -172 4 -172C68 -170 112 -124 104 -52C60 -78 -60 -78 -104 -52Z', TEAL, { sh: TEAL_SH, li: TEAL_LI, s: [18, 8], l: [6, 7], w: 6, in: line('M-70 -60C-74 -110 -50 -150 -18 -168M-32 -66C-34 -116 -20 -150 0 -170M6 -68C10 -112 10 -150 6 -170M44 -66C50 -110 36 -150 14 -170M80 -58C84 -108 58 -152 26 -168', 4, TEAL_SH) })
        out += shape('M-114 -46C-116 -66 -110 -78 -98 -84C-44 -108 44 -108 98 -84C110 -78 116 -66 114 -46C112 -36 104 -34 94 -40C44 -64 -44 -64 -94 -40C-104 -34 -112 -36 -114 -46Z', '#2b8a8f', { sh: '#1b616b', li: '#5cbab5', s: [8, 9], l: [4, 5], w: 6, in: line(Array.from({ length: 13 }, (_, i) => { const x = -96 + i * 16; return `M${x} ${-92 + Math.abs(x) * 0.02}q${x * 0.04} 20 ${x * 0.02} 46` }).join(''), 3.2, '#1b616b') })
        // A darned patch.
        out += move(shape(box(-17, -15, 34, 30, 3), '#e8a63a', { sh: '#b8752a', s: [5, 5], w: 4 }) + line('M-20 -8h7M-20 6h7M13 -8h7M13 6h7M-8 -18v7M6 -18v7M-8 11v7M6 11v7', 3, CREAM), 46, -122, 14)
    } else if (hat === 'fedora') {
        out += shape('M-82 -66C-86 -120 -74 -168 -46 -174C-26 -178 -12 -164 0 -162C12 -164 26 -178 46 -174C74 -168 86 -120 82 -66C40 -84 -40 -84 -82 -66Z', '#3c4257', { sh: '#272a3d', li: '#5f6a86', s: [16, 6], l: [6, 7], w: 6, in: flat('M-22 -170C-10 -150 10 -150 22 -170L10 -120C4 -112 -4 -112 -10 -120Z', '#272a3d') })
        out += shape('M-85 -90C-40 -112 40 -112 85 -90L83 -62C40 -84 -40 -84 -83 -62Z', RED, { sh: RED_SH, li: '#ff7a63', s: [10, 6], l: [3, 4], w: 5 })
        out += shape('M-146 -58C-120 -56 -100 -72 -84 -74C-40 -92 40 -92 84 -74C100 -72 120 -56 146 -58C150 -48 128 -28 96 -34C40 -62 -40 -62 -96 -34C-128 -28 -150 -48 -146 -58Z', '#3c4257', { sh: '#272a3d', li: '#5f6a86', s: [8, 9], l: [4, 5], w: 6 })
    }
    return out
}

/** A paw print: pad and four toes, about 40 across. */
export function pawMark(x: number, y: number, k: number, fill: string): string {
    return move(flat('M0 -2C10 -2 20 8 18 18C16 26 8 24 0 24C-8 24 -16 26 -18 18C-20 8 -10 -2 0 -2Z', fill) + flat(oval(-18, -5, 6, 8), fill) + flat(oval(-7, -15, 6.4, 9), fill) + flat(oval(7, -15, 6.4, 9), fill) + flat(oval(18, -5, 6, 8), fill), x, y, 0, k)
}

/** A bushy tail along a curve, its rings bent round it. */
export function tail(): string {
    const at = (t: number): [number, number] => {
        const [a, b, c, d] = [[30, -84], [-300, 10], [-310, -250], [-150, -318]] as const
        const u = 1 - t
        const f = (i: 0 | 1) => u ** 3 * a[i] + 3 * u * u * t * b[i] + 3 * u * t * t * c[i] + t ** 3 * d[i]
        return [f(0), f(1)]
    }
    const wide = (t: number) => 34 + 30 * Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.62)
    const side = (t: number, k: number): [number, number] => {
        const [x, y] = at(t)
        const [x1, y1] = at(t + 0.01)
        const l = Math.hypot(x1 - x, y1 - y)
        return [+(x - (y1 - y) / l * wide(t) * k).toFixed(1), +(y + (x1 - x) / l * wide(t) * k).toFixed(1)]
    }
    const ts = Array.from({ length: 21 }, (_, i) => i / 20 * 0.97)
    const [tx, ty] = at(1.06)
    const d = `M${ts.map(t => side(t, 1).join(' ')).join('L')}Q${side(1.06, 1).join(' ')} ${tx.toFixed(1)} ${ty.toFixed(1)}Q${side(1.06, -1).join(' ')} ${side(0.97, -1).join(' ')}L${ts.toReversed().map(t => side(t, -1).join(' ')).join('L')}Z`
    const ring = (from: number, to: number) => {
        const edge = (t: number, bend: number) => [-1.1, -0.6, 0, 0.6, 1.1].map((k) => {
            const p = side(Math.min(1.08, t + bend * (1 - k * k)), k)
            return p.join(' ')
        })
        return flat(`M${edge(from, 0.035).join('L')}L${edge(to, 0.035).toReversed().join('L')}Z`, MASK)
    }
    return shape(d, FUR, { ...fur, s: [16, 14], in: ring(0.3, 0.42) + ring(0.53, 0.65) + ring(0.75, 0.86) + ring(0.95, 1.15) })
}

/** Belly, legs, scarf. */
export function body(outfit: 'stripes' | 'suit'): string {
    const foot = shape('M18 -26C40 -40 92 -36 104 -14C108 -2 100 4 84 4H22C10 4 8 -16 18 -26Z', MASK, { sh: '#1d1522', li: '#66546b', s: [6, 8], w: 6 }) + line('M70 2v-14M88 0v-12', 4)
    const leg = shape('M10 -92C50 -110 92 -92 92 -60C92 -36 76 -20 54 -18C28 -18 6 -40 10 -92Z', FUR, { ...fur, s: [12, 8] })
    let out = both(leg + foot)
    const torso = 'M0 -330C56 -330 88 -290 100 -230C116 -160 122 -100 88 -66C60 -40 -60 -40 -88 -66C-122 -100 -116 -160 -100 -230C-88 -290 -56 -330 0 -330Z'
    if (outfit === 'stripes') {
        const bars = [0, 1, 2, 3, 4].map(i => `<path d="M-140 ${-286 + i * 46}Q0 ${-258 + i * 46} 140 ${-286 + i * 46}" fill="none" stroke="#3a3350" stroke-width="22"/>`).join('')
        out += shape(torso, '#f0e2c8', { sh: '#bfa58f', s: [20, 12], li: '#fffaf0', l: [6, 6], w: 6, in: bars + flat('M60 -330C120 -250 116 -110 40 -40H140V-330Z', INK, 0.24) })
        // A belt with loot rings.
        out += shape('M-112 -106C-50 -82 50 -82 112 -106L108 -78C50 -54 -50 -54 -108 -78Z', '#6b3f2c', { sh: '#43241f', s: [6, 7], li: '#94603f', w: 5 }) + shape(box(-24, -92, 48, 32, 5), GOLD, { sh: '#c97f1c', li: '#fff0a0', s: [6, 6], w: 5 }) + flat(box(-12, -83, 24, 15, 3), '#6b3f2c')
    } else {
        out += shape(torso, '#3c4257', { sh: '#272a3d', li: '#5f6a86', s: [20, 12], l: [6, 6], w: 6, in: flat('M-44 -340H44L10 -150H-10Z', '#fffaf0') + flat('M14 -330L44 -340L10 -150Z', '#d6c3b4') })
        out += both(shape('M20 -330C44 -326 62 -312 68 -292L40 -262L56 -250L8 -140C6 -190 8 -280 20 -330Z', '#4d5570', { sh: '#333950', s: [6, 6], w: 5 }))
        out += shape('M-13 -306H13L9 -284L17 -190L0 -164L-17 -190L-9 -284Z', RED, { sh: RED_SH, li: '#ff7a63', s: [7, 4], w: 5 }) + flat(oval(24, -116, 6), INK) + flat(oval(24, -84, 6), INK)
    }
    return out
}

export function scarf(): string {
    let out = shape('M60 -330C96 -318 132 -292 150 -250C132 -244 118 -246 108 -240C98 -270 78 -292 48 -300Z', RED, { sh: RED_SH, s: [8, 8], w: 6, in: line('M84 -326L70 -290M112 -306L92 -274M138 -282L108 -254', 11, CREAM) })
    out += shape('M-84 -334C-40 -356 40 -356 84 -334C96 -318 92 -300 78 -290C36 -270 -36 -270 -78 -290C-92 -300 -96 -318 -84 -334Z', RED, { sh: RED_SH, li: '#ff7a63', s: [8, 12], l: [4, 5], w: 6, in: line('M-62 -350L-66 -276M-24 -356L-26 -268M14 -356L14 -268M52 -352L54 -272', 13, CREAM) + flat('M-90 -296C-36 -276 36 -276 90 -296V-260H-90Z', INK, 0.2) })
    return out
}

const glove = (d: string) => shape(d, '#fff8ea', { sh: '#d5bfae', s: [6, 7], w: 5.5 })

/** The arm on our left: over his shoulder it holds the sack. Pivot at the shoulder (0 0). */
export function sackArm(): string {
    const sack = shape('M-70 -70C-110 -60 -170 0 -176 70C-180 136 -130 166 -74 164C-14 162 24 130 20 66C16 6 -20 -58 -50 -70Z', '#c49a63', { sh: '#8d6544', li: '#e6c48c', s: [18, 14], l: [7, 7], w: 6.5, in: line('M-64 -62C-92 -20 -98 20 -96 50M-54 -60C-40 -20 -30 0 -28 24', 4, '#8d6544') + hatch(-16, 120, 5, -13, 7, 14, -22, 4, '#6b472f', 0.7) })
        + shape('M-84 -94C-70 -108 -40 -108 -34 -92L-40 -66C-54 -60 -68 -62 -78 -68Z', '#e6c48c', { sh: '#a77c4d', s: [6, 5], w: 5.5 }) + shape('M-82 -74C-66 -62 -48 -62 -36 -72L-38 -58C-52 -50 -66 -50 -80 -60Z', RED, { sh: RED_SH, w: 5 })
        + pawMark(-78, 66, 1.9, '#6b472f')
    const arm = shape('M30 14C0 30 -40 10 -62 -30C-72 -50 -76 -66 -74 -80L-42 -86C-38 -64 -24 -40 -2 -26C16 -20 36 -18 44 -6Z', '#f0e2c8', { sh: '#bfa58f', s: [8, 10], w: 6, in: line('M-6 34L10 -34M-40 14L-8 -40M-70 -20L-30 -54', 14, '#3a3350') })
    return sack + arm + glove('M-84 -78C-92 -92 -88 -110 -74 -114C-66 -124 -48 -124 -42 -114C-30 -112 -26 -96 -34 -84C-46 -74 -72 -70 -84 -78Z') + line('M-72 -112l4 14M-56 -118l3 15M-42 -112l-2 13', 4)
}

/** The arm on our right with the flashlight, reaching out. Pivot at the shoulder (0 0). */
export function lampArm(outfit: 'stripes' | 'suit' = 'stripes'): string {
    const d = 'M-22 -18C10 -30 44 -12 66 18C78 34 90 44 104 48L94 82C66 78 42 62 26 40C14 26 -6 26 -24 18Z'
    const arm = outfit === 'suit'
        ? shape(d, '#3c4257', { sh: '#272a3d', li: '#5f6a86', s: [6, 12], w: 6, in: flat('M84 20L120 40L100 96L72 84Z', '#fffaf0') })
        : shape(d, '#f0e2c8', { sh: '#bfa58f', s: [6, 12], w: 6, in: line('M4 -30L-6 40M44 -20L22 44M78 24L52 70', 14, '#3a3350') })
    const lamp = move(flashlight(), 142, 58, -14, 0.96)
    return arm + lamp + glove('M92 50C98 36 116 32 128 38C142 36 152 48 148 60C150 74 140 86 126 86C112 92 96 86 92 74Z') + line('M112 40l-2 18M126 42l0 18M140 48l-3 14', 4)
}

/** Pointing right, its middle at 0 0, about 170 long. */
export function flashlight(): string {
    return shape('M-78 -17H22V17H-78C-86 17 -86 -17 -78 -17Z', '#e8a63a', { sh: '#a9611f', li: '#ffe08a', s: [0, 10], l: [0, 6], w: 5.5, in: line('M-62 -20V20M-50 -20V20M-38 -20V20', 4, '#a9611f') })
        + shape('M20 -20L48 -36H62V36H48L20 20Z', '#3a3f55', { sh: '#232639', li: '#6a7490', s: [0, 14], l: [4, 6], w: 5.5 })
        + shape('M62 -40H76C82 -40 82 40 76 40H62Z', '#cfd8e4', { sh: '#8792a8', li: '#fff', s: [0, 18], l: [3, 6], w: 5.5 })
        + shape(box(-14, -25, 20, 11, 4), RED, { sh: RED_SH, w: 4.5 })
}

/** The whole man, standing. */
export function standing(eyes: Eyes, mouth: Mouth, hat: Hat, outfit: 'stripes' | 'suit'): string {
    return contour(tail() + (outfit === 'stripes' ? move(sackArm(), -84, -286) : '') + body(outfit) + (outfit === 'stripes' ? scarf() : '') + move(lampArm(outfit), 82, -278) + move(head(eyes, mouth, hat), 0, -412), [9, INK])
}

export { poly, star }
