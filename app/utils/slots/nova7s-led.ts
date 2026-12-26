// Seven-segment displays, drawn on a canvas: the console's meters and the big win use the same tubes.

/** Segments a-g per character: top, top right, bottom right, bottom, bottom left, top left, middle. */
const SEGMENTS: Record<string, string> = {
    '0': 'abcdef', '1': 'bc', '2': 'abged', '3': 'abgcd', '4': 'fgbc', '5': 'afgcd', '6': 'afgedc', '7': 'abc', '8': 'abcdefg', '9': 'abfgcd',
    '-': 'g', ' ': '',
    'A': 'abcefg', 'b': 'cdefg', 'C': 'adef', 'd': 'bcdeg', 'E': 'adefg', 'F': 'aefg', 'G': 'acdef', 'H': 'bcefg', 'L': 'def',
    'n': 'ceg', 'o': 'cdeg', 'P': 'abefg', 'r': 'eg', 'S': 'afgcd', 't': 'defg', 'U': 'bcdef', 'u': 'cde', 'Y': 'bcdfg', 'i': 'c', 'O': 'abcdef', 'I': 'bc'
}

export interface LedStyle {
    /** Lit segments. */
    color: string
    /** The hot core drawn over them. */
    core: string
    /** Unlit segments. */
    off: string
}

export const LED_RED: LedStyle = { color: '#ff2413', core: '#ffb09a', off: 'rgba(120, 16, 10, 0.20)' }
export const LED_AMBER: LedStyle = { color: '#ff8d1c', core: '#ffe3b0', off: 'rgba(130, 64, 10, 0.18)' }

interface LedGlyph {
    char: string
    dot: boolean
    comma: boolean
}

/** Splits a text into digits, with every point or comma hanging on the digit before it. */
export function ledGlyphs(text: string): LedGlyph[] {
    const glyphs: LedGlyph[] = []
    for (const char of text) {
        const last = glyphs[glyphs.length - 1]
        if ((char === '.' || char === ',') && last) {
            if (char === '.') last.dot = true
            else last.comma = true
        } else glyphs.push({ char, dot: false, comma: false })
    }
    return glyphs
}

/** Width over height of one digit's cell. */
const ASPECT = 0.62
const SLANT = 0.1

export function ledWidth(text: string, height: number, cells = 0): number {
    return Math.max(ledGlyphs(text).length, cells) * height * ASPECT + height * SLANT
}

/** Draws `text` right-aligned (or centred) in the box; unlit tubes fill up to `cells` digits. */
export function drawLed(ctx: CanvasRenderingContext2D, text: string, box: { x: number, y: number, w: number, h: number }, style: LedStyle, options: { cells?: number, align?: 'right' | 'center', glow?: number } = {}) {
    const glyphs = ledGlyphs(text)
    const cells = Math.max(options.cells ?? 0, glyphs.length, 1)
    // Shrink rather than overflow.
    const h = Math.min(box.h, box.w / (cells * ASPECT + SLANT))
    const cell = h * ASPECT
    const width = cells * cell + h * SLANT
    const left = options.align === 'center' ? box.x + (box.w - width) / 2 : box.x + box.w - width
    const top = box.y + (box.h - h) / 2
    const blanks: LedGlyph[] = Array.from({ length: cells - glyphs.length }, () => ({ char: ' ', dot: false, comma: false }))
    const all = options.align === 'center' ? glyphs.concat(blanks) : blanks.concat(glyphs)
    const t = h * 0.115
    const w = cell * 0.72
    const gap = t * 0.16

    const segment = (key: string, ox: number) => {
        const half = h / 2
        const horizontal = key === 'a' || key === 'g' || key === 'd'
        const cy = key === 'a' ? t / 2 : key === 'g' ? half : key === 'd' ? h - t / 2 : key === 'b' || key === 'f' ? h * 0.25 + t * 0.12 : h * 0.75 - t * 0.12
        const cx = horizontal ? w / 2 : key === 'b' || key === 'c' ? w - t / 2 : t / 2
        const len = horizontal ? w - t - gap * 2 : half - t - gap * 2
        const pts: [number, number][] = horizontal
            ? [[-len / 2 - t / 2 + gap, 0], [-len / 2, -t / 2], [len / 2, -t / 2], [len / 2 + t / 2 - gap, 0], [len / 2, t / 2], [-len / 2, t / 2]]
            : [[0, -len / 2 - t / 2 + gap], [t / 2, -len / 2], [t / 2, len / 2], [0, len / 2 + t / 2 - gap], [-t / 2, len / 2], [-t / 2, -len / 2]]
        pts.forEach(([px, py], i) => {
            const y = cy + py
            const x = ox + cx + px + (h - y) * SLANT
            if (i) ctx.lineTo(x, top + y)
            else ctx.moveTo(x, top + y)
        })
        ctx.closePath()
    }
    const mark = (ox: number, comma: boolean) => {
        const r = t * 0.52
        const x = ox + w + t * 0.55
        const y = top + h - r
        ctx.moveTo(x + r, y)
        ctx.arc(x, y, r, 0, Math.PI * 2)
        if (comma) {
            ctx.moveTo(x + r * 0.9, y)
            ctx.lineTo(x - r * 0.9, y + r * 2.6)
            ctx.lineTo(x - r * 0.4, y)
            ctx.closePath()
        }
    }

    ctx.save()
    ctx.fillStyle = style.off
    ctx.beginPath()
    all.forEach((_, i) => [...'abcdefg'].forEach(key => segment(key, left + i * cell)))
    ctx.fill()

    ctx.beginPath()
    all.forEach((glyph, i) => {
        const ox = left + i * cell
        for (const key of SEGMENTS[glyph.char] ?? '') segment(key, ox)
        if (glyph.dot || glyph.comma) mark(ox, glyph.comma)
    })
    ctx.fillStyle = style.color
    ctx.shadowColor = style.color
    ctx.shadowBlur = h * 0.3 * (options.glow ?? 1)
    ctx.fill()
    ctx.shadowBlur = h * 0.08
    ctx.fill()
    ctx.shadowBlur = 0
    // The filament: a thinner, hotter line inside every lit tube.
    ctx.globalAlpha = 0.55
    ctx.lineWidth = Math.max(0.6, t * 0.2)
    ctx.strokeStyle = style.core
    ctx.clip()
    ctx.stroke()
    ctx.restore()
}
