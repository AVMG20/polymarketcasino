// The pen the Trash Panda slots are drawn with: flat colour, one hard shadow, a thin inner line and a fat outer contour.
// Everything returns SVG text; build.ts puts the pieces on sheets.

export const INK = '#1c1420'
export const CREAM = '#fff1d6'
export const GOLD = '#ffc531'

export interface Paint {
    /** Shadow colour, on the side away from the light (top left). */
    sh?: string
    /** Lit rim. */
    li?: string
    /** How far shadow and light come in. */
    s?: [number, number]
    l?: [number, number]
    /** Inner line; 0 is none. */
    w?: number
    ink?: string
    /** Drawn inside the shape only. */
    in?: string
}

let ids = 0
export const uid = (name = 'i') => `${name}${ids++}`

/** A closed shape: colour, shadow, light, what is painted on it, and its line. */
export function shape(d: string, fill: string, p: Paint = {}): string {
    const clip = uid('c')
    const [sx, sy] = p.s ?? [9, 9]
    const [lx, ly] = p.l ?? [4, 4]
    let out = `<clipPath id="${clip}"><path d="${d}"/></clipPath><g clip-path="url(#${clip})"><path d="${d}" fill="${fill}"/>`
    if (p.sh) {
        const mask = uid('m')
        out += `<mask id="${mask}" maskUnits="userSpaceOnUse" x="-3000" y="-3000" width="6000" height="6000"><rect x="-3000" y="-3000" width="6000" height="6000" fill="#fff"/><path d="${d}" fill="#000" transform="translate(${-sx} ${-sy})"/></mask><path d="${d}" fill="${p.sh}" mask="url(#${mask})"/>`
    }
    if (p.li) {
        const mask = uid('m')
        out += `<mask id="${mask}" maskUnits="userSpaceOnUse" x="-3000" y="-3000" width="6000" height="6000"><rect x="-3000" y="-3000" width="6000" height="6000" fill="#fff"/><path d="${d}" fill="#000" transform="translate(${lx} ${ly})"/></mask><path d="${d}" fill="${p.li}" mask="url(#${mask})"/>`
    }
    out += `${p.in ?? ''}</g>`
    const w = p.w ?? 4.5
    return w ? `${out}<path d="${d}" fill="none" stroke="${p.ink ?? INK}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"/>` : out
}

/** Colour only. */
export const flat = (d: string, fill: string, opacity = 1) => `<path d="${d}" fill="${fill}"${opacity < 1 ? ` opacity="${opacity}"` : ''}/>`
/** A pen line. */
export const line = (d: string, w = 4, color = INK) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`

export const oval = (x: number, y: number, rx: number, ry = rx) => `M${x - rx} ${y}a${rx} ${ry} 0 1 1 ${2 * rx} 0a${rx} ${ry} 0 1 1 ${-2 * rx} 0Z`
export const box = (x: number, y: number, w: number, h: number, r = 0) => `M${x + r} ${y}h${w - 2 * r}q${r} 0 ${r} ${r}v${h - 2 * r}q0 ${r} ${-r} ${r}h${-(w - 2 * r)}q${-r} 0 ${-r} ${-r}v${-(h - 2 * r)}q0 ${-r} ${r} ${-r}Z`
export const poly = (...pts: [number, number][]) => `M${pts.map(p => p.join(' ')).join('L')}Z`

export function star(x: number, y: number, r: number, points = 4, inner = 0.36, turn = -90): string {
    return poly(...Array.from({ length: points * 2 }, (_, i): [number, number] => {
        const a = (turn + i * 180 / points) * Math.PI / 180
        const k = i % 2 ? r * inner : r
        return [+(x + Math.cos(a) * k).toFixed(2), +(y + Math.sin(a) * k).toFixed(2)]
    }))
}

export const move = (body: string, x: number, y: number, rot = 0, scale = 1, sy = scale) => `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${scale} ${sy})">${body}</g>`
/** Mirrored left to right. */
export const flip = (body: string, x = 0) => `<g transform="translate(${2 * x} 0) scale(-1 1)">${body}</g>`

/** A fat contour round everything in `body`, and more of them outside it: [width, colour] from the inside out. */
export function contour(body: string, ...rings: [number, string][]): string {
    const id = uid('f')
    let filter = `<filter id="${id}" x="-20%" y="-20%" width="140%" height="140%" color-interpolation-filters="sRGB">`
    // A blurred silhouette cut off low is the silhouette grown with round corners.
    rings.forEach(([w, color], i) => {
        filter += `<feGaussianBlur in="SourceAlpha" stdDeviation="${w * 0.5}" result="b${i}"/><feComponentTransfer in="b${i}" result="t${i}"><feFuncA type="linear" slope="${w * 5}" intercept="${-w * 0.35}"/></feComponentTransfer><feFlood flood-color="${color}"/><feComposite in2="t${i}" operator="in" result="r${i}"/>`
    })
    filter += `<feMerge>${rings.map((_, i) => `<feMergeNode in="r${rings.length - 1 - i}"/>`).join('')}<feMergeNode in="SourceGraphic"/></feMerge></filter>`
    return `${filter}<g filter="url(#${id})">${body}</g>`
}

/** What lies on the board: a contour, and for the special ones a gold rim outside it. */
export const sticker = (body: string, rim?: string) => (rim ? contour(body, [7, INK], [16, rim], [20, INK]) : contour(body, [7, INK]))

/** Short strokes that follow a surface: hatching in the shadow. */
export function hatch(x: number, y: number, n: number, dx: number, dy: number, lx: number, ly: number, w = 3, color = INK, opacity = 0.5): string {
    let d = ''
    for (let i = 0; i < n; i++) {
        const k = 1 - Math.abs(i - (n - 1) / 2) / n
        d += `M${(x + i * dx).toFixed(1)} ${(y + i * dy).toFixed(1)}l${(lx * k).toFixed(1)} ${(ly * k).toFixed(1)}`
    }
    return `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" opacity="${opacity}"/>`
}
