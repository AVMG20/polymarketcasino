/**
 * Playing cards as SVG markup strings (Card Climb deals them). The live tables draw their own on a canvas
 * (card-canvas.ts).
 */
import type { Rank, Suit } from '#shared/tables/cards'

const CARD_W = 112
const CARD_H = 156

const SUIT_COLOR: Record<Suit, string> = {
    hearts: '#c02434',
    diamonds: '#c02434',
    clubs: '#14181f',
    spades: '#14181f'
}
const CARD_FACE = '#fbfaf6'
const CARD_EDGE = '#c8c3b4'
const SERIF = 'Georgia, "Times New Roman", "DejaVu Serif", serif'

/** Column/row positions of the centre pips, in card-body fractions. */
const PIP_LAYOUTS: Record<string, [number, number][]> = {
    '2': [[0.5, 0.14], [0.5, 0.86]],
    '3': [[0.5, 0.14], [0.5, 0.5], [0.5, 0.86]],
    '4': [[0.28, 0.14], [0.72, 0.14], [0.28, 0.86], [0.72, 0.86]],
    '5': [[0.28, 0.14], [0.72, 0.14], [0.5, 0.5], [0.28, 0.86], [0.72, 0.86]],
    '6': [[0.28, 0.14], [0.72, 0.14], [0.28, 0.5], [0.72, 0.5], [0.28, 0.86], [0.72, 0.86]],
    '7': [[0.28, 0.14], [0.72, 0.14], [0.5, 0.32], [0.28, 0.5], [0.72, 0.5], [0.28, 0.86], [0.72, 0.86]],
    '8': [[0.28, 0.14], [0.72, 0.14], [0.5, 0.32], [0.28, 0.5], [0.72, 0.5], [0.5, 0.68], [0.28, 0.86], [0.72, 0.86]],
    '9': [[0.28, 0.14], [0.72, 0.14], [0.28, 0.38], [0.72, 0.38], [0.5, 0.5], [0.28, 0.62], [0.72, 0.62], [0.28, 0.86], [0.72, 0.86]],
    '10': [[0.28, 0.14], [0.72, 0.14], [0.5, 0.26], [0.28, 0.38], [0.72, 0.38], [0.28, 0.62], [0.72, 0.62], [0.5, 0.74], [0.28, 0.86], [0.72, 0.86]]
}

const n = (v: number) => Math.round(v * 1000) / 1000

/** The Pixi art's drawSuit() as SVG path data. */
function suitPath(suit: Suit, x: number, y: number, s: number): string {
    switch (suit) {
        case 'hearts':
            return `M ${n(x)},${n(y + 0.75 * s)} C ${n(x - 1.1 * s)},${n(y + 0.05 * s)} ${n(x - 0.6 * s)},${n(y - 0.85 * s)} ${n(x)},${n(y - 0.25 * s)} C ${n(x + 0.6 * s)},${n(y - 0.85 * s)} ${n(x + 1.1 * s)},${n(y + 0.05 * s)} ${n(x)},${n(y + 0.75 * s)} Z`
        case 'diamonds':
            return `M ${n(x)},${n(y - 0.9 * s)} L ${n(x + 0.66 * s)},${n(y)} L ${n(x)},${n(y + 0.9 * s)} L ${n(x - 0.66 * s)},${n(y)} Z`
        case 'spades':
            return `M ${n(x)},${n(y - 0.85 * s)} C ${n(x + 0.55 * s)},${n(y - 0.2 * s)} ${n(x + 1.05 * s)},${n(y + 0.15 * s)} ${n(x + 0.42 * s)},${n(y + 0.5 * s)} C ${n(x + 0.18 * s)},${n(y + 0.62 * s)} ${n(x + 0.06 * s)},${n(y + 0.5 * s)} ${n(x + 0.1 * s)},${n(y + 0.34 * s)} L ${n(x + 0.34 * s)},${n(y + 0.86 * s)} L ${n(x - 0.34 * s)},${n(y + 0.86 * s)} L ${n(x - 0.1 * s)},${n(y + 0.34 * s)} C ${n(x - 0.06 * s)},${n(y + 0.5 * s)} ${n(x - 0.18 * s)},${n(y + 0.62 * s)} ${n(x - 0.42 * s)},${n(y + 0.5 * s)} C ${n(x - 1.05 * s)},${n(y + 0.15 * s)} ${n(x - 0.55 * s)},${n(y - 0.2 * s)} ${n(x)},${n(y - 0.85 * s)} Z`
        case 'clubs':
            return `M ${n(x - 0.3 * s)},${n(y + 0.88 * s)} C ${n(x - 0.08 * s)},${n(y + 0.5 * s)} ${n(x - 0.06 * s)},${n(y + 0.3 * s)} ${n(x - 0.07 * s)},${n(y + 0.18 * s)} L ${n(x + 0.07 * s)},${n(y + 0.18 * s)} C ${n(x + 0.06 * s)},${n(y + 0.3 * s)} ${n(x + 0.08 * s)},${n(y + 0.5 * s)} ${n(x + 0.3 * s)},${n(y + 0.88 * s)} Z`
    }
}

/** Clubs needs three circles alongside its stem path. */
function suitShape(suit: Suit, x: number, y: number, s: number, color: string): string {
    if (suit === 'clubs') {
        return `<circle cx="${n(x)}" cy="${n(y - 0.4 * s)}" r="${n(0.37 * s)}" fill="${color}"/>`
            + `<circle cx="${n(x - 0.44 * s)}" cy="${n(y + 0.2 * s)}" r="${n(0.37 * s)}" fill="${color}"/>`
            + `<circle cx="${n(x + 0.44 * s)}" cy="${n(y + 0.2 * s)}" r="${n(0.37 * s)}" fill="${color}"/>`
            + `<path d="${suitPath(suit, x, y, s)}" fill="${color}"/>`
    }
    return `<path d="${suitPath(suit, x, y, s)}" fill="${color}"/>`
}

function cornerIndex(rank: Rank, suit: Suit, color: string, x: number, y: number, rotated: boolean): string {
    const size = rank === '10' ? 24 : 27
    // SVG text has no live bounding box at string-build time, so the pip offset
    // approximates PIXI.Text's measured height (label.height + 11 in the Pixi art).
    const pipY = size * 1.16 + 11
    const t = rotated ? ` transform="rotate(180 ${n(x)} ${n(y)})"` : ''
    return `<g${t}>`
        + `<text x="${n(x)}" y="${n(y + size * 0.92)}" font-family='${SERIF}' font-size="${size}" font-weight="700" fill="${color}" text-anchor="middle">${rank}</text>`
        + suitShape(suit, x, y + pipY, 8.5, color)
        + '</g>'
}

function courtPanel(rank: Rank, suit: Suit, color: string): string {
    const bodyW = CARD_W - 34
    const bodyH = CARD_H - 44
    const cx = CARD_W / 2
    const cy = CARD_H / 2
    let s = '<g>'
    s += `<rect x="${n(cx - bodyW / 2)}" y="${n(cy - bodyH / 2)}" width="${bodyW}" height="${bodyH}" rx="5" fill="#fdfcf8" stroke="${color}" stroke-opacity="0.55" stroke-width="1.6"/>`
    s += `<line x1="${n(cx - bodyW / 2)}" y1="${n(cy + bodyH / 2)}" x2="${n(cx + bodyW / 2)}" y2="${n(cy - bodyH / 2)}" stroke="${color}" stroke-opacity="0.22" stroke-width="1"/>`
    s += `<text x="${n(cx)}" y="${n(cy + 16)}" font-family='${SERIF}' font-size="46" font-weight="700" fill="${color}" text-anchor="middle">${rank}</text>`
    s += suitShape(suit, cx, cy - bodyH / 2 + 17, 11, color)
    s += `<g transform="rotate(180 ${n(cx)} ${n(cy + bodyH / 2 - 17)})">${suitShape(suit, cx, cy + bodyH / 2 - 17, 11, color)}</g>`
    s += '</g>'
    return s
}

const faces = new Map<string, string>()

/** A card face at native 112x156. Scale it with CSS width/height: it is vector, so it stays crisp at any size. */
export function cardFace(rank: Rank, suit: Suit): string {
    const key = `${rank}${suit}`
    const cached = faces.get(key)
    if (cached) return cached
    const color = SUIT_COLOR[suit]
    let body = ''

    if (rank === 'A') {
        body += suitShape(suit, CARD_W / 2, CARD_H / 2, 34, color)
    } else if (rank === 'J' || rank === 'Q' || rank === 'K') {
        body += courtPanel(rank, suit, color)
    } else {
        const layout = PIP_LAYOUTS[rank] ?? []
        const left = 20
        const top = 26
        const w = CARD_W - left * 2
        const h = CARD_H - top * 2
        for (const [fx, fy] of layout) {
            const px = left + fx * w
            const py = top + fy * h
            // Pips on the lower half sit upside down, exactly as on a real card.
            if (fy > 0.55) {
                body += `<g transform="rotate(180 ${n(px)} ${n(py)})">${suitShape(suit, px, py, 11.5, color)}</g>`
            } else {
                body += suitShape(suit, px, py, 11.5, color)
            }
        }
    }

    body += cornerIndex(rank, suit, color, 15, 8, false)
    body += cornerIndex(rank, suit, color, CARD_W - 15, CARD_H - 8, true)

    // Rect is inset by half the stroke width so the stroke's outer edge lands
    // exactly at the viewBox bounds instead of bleeding past it.
    const svg = `<svg class="lt-card" viewBox="0 0 ${CARD_W} ${CARD_H}" width="${CARD_W}" height="${CARD_H}" xmlns="http://www.w3.org/2000/svg">`
        + `<rect x="0.7" y="0.7" width="${CARD_W - 1.4}" height="${CARD_H - 1.4}" rx="9" fill="${CARD_FACE}" stroke="${CARD_EDGE}" stroke-width="1.4"/>`
        + body + '</svg>'
    faces.set(key, svg)
    return svg
}

let backSeq = 0

export function cardBack(): string {
    const step = 13
    let lattice = ''
    for (let y = 12; y < CARD_H - 12; y += step) {
        for (let x = 12; x < CARD_W - 12; x += step) {
            const off = (Math.floor(y / step)) % 2 ? step / 2 : 0
            const px = x + off
            if (px > CARD_W - 14) continue
            lattice += `M ${n(px)},${n(y - 4)} L ${n(px + 4)},${n(y)} L ${n(px)},${n(y + 4)} L ${n(px - 4)},${n(y)} Z `
        }
    }
    const id = `ltbk${++backSeq}`
    return `<svg class="lt-card" viewBox="0 0 ${CARD_W} ${CARD_H}" width="${CARD_W}" height="${CARD_H}" xmlns="http://www.w3.org/2000/svg">`
        + `<defs><clipPath id="${id}"><rect x="10" y="10" width="${CARD_W - 20}" height="${CARD_H - 20}" rx="4"/></clipPath></defs>`
        + `<rect width="${CARD_W}" height="${CARD_H}" rx="9" fill="#fbfaf6"/>`
        + `<rect x="4" y="4" width="${CARD_W - 8}" height="${CARD_H - 8}" rx="6" fill="#8f1230"/>`
        + `<rect x="9.7" y="9.7" width="${CARD_W - 19.4}" height="${CARD_H - 19.4}" rx="4" fill="none" stroke="#f0c674" stroke-opacity="0.85" stroke-width="1.4"/>`
        + `<path d="${lattice}" fill="#f0c674" fill-opacity="0.2" clip-path="url(#${id})"/>`
        + `<circle cx="${CARD_W / 2}" cy="${CARD_H / 2}" r="24" fill="#6d0c24" stroke="#f0c674" stroke-opacity="0.9" stroke-width="2"/>`
        + suitShape('spades', CARD_W / 2, CARD_H / 2, 14, '#f0c674')
        + '</svg>'
}
