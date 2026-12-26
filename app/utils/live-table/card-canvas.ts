import type { Rank, Suit } from '#shared/tables/cards'

/**
 * The live tables' cards, drawn on a canvas for the scene's textures: a jumbo index you can read on a phone,
 * one fat pip, and toy kings, queens and jacks from the same family as the people on the floor.
 */
export const FACE_W = 280
export const FACE_H = 392
const RADIUS = 30
const RED = '#e3213c'
const BLACK = '#241a35'
const GOLD = '#ffc531'
const GOLD_LO = '#d98a08'
const INK = '#2a1a33'
const FONT = '"Lilita One", "Fredoka", system-ui, sans-serif'

const colorOf = (suit: Suit) => (suit === 'hearts' || suit === 'diamonds' ? RED : BLACK)

function rounded(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
    ctx.beginPath()
    ctx.roundRect(x, y, w, h, r)
}

/** A fat, round-shouldered pip centred on (x, y), about 2s across. */
export function drawPip(ctx: CanvasRenderingContext2D, suit: Suit, x: number, y: number, s: number, color: string | CanvasGradient) {
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(s, s)
    ctx.fillStyle = color
    ctx.beginPath()
    if (suit === 'hearts') {
        ctx.moveTo(0, 0.92)
        ctx.bezierCurveTo(-0.5, 0.52, -1, 0.14, -1, -0.32)
        ctx.bezierCurveTo(-1, -0.98, -0.22, -1.06, 0, -0.44)
        ctx.bezierCurveTo(0.22, -1.06, 1, -0.98, 1, -0.32)
        ctx.bezierCurveTo(1, 0.14, 0.5, 0.52, 0, 0.92)
    } else if (suit === 'diamonds') {
        ctx.moveTo(0, -1.02)
        ctx.quadraticCurveTo(0.34, -0.42, 0.8, 0)
        ctx.quadraticCurveTo(0.34, 0.42, 0, 1.02)
        ctx.quadraticCurveTo(-0.34, 0.42, -0.8, 0)
        ctx.quadraticCurveTo(-0.34, -0.42, 0, -1.02)
    } else if (suit === 'spades') {
        ctx.moveTo(0, -0.98)
        ctx.bezierCurveTo(0.42, -0.5, 1, -0.2, 1, 0.24)
        ctx.bezierCurveTo(1, 0.76, 0.36, 0.86, 0.13, 0.42)
        ctx.quadraticCurveTo(0.16, 0.78, 0.4, 0.98)
        ctx.lineTo(-0.4, 0.98)
        ctx.quadraticCurveTo(-0.16, 0.78, -0.13, 0.42)
        ctx.bezierCurveTo(-0.36, 0.86, -1, 0.76, -1, 0.24)
        ctx.bezierCurveTo(-1, -0.2, -0.42, -0.5, 0, -0.98)
    } else {
        ctx.arc(0, -0.5, 0.46, 0, Math.PI * 2)
        ctx.closePath()
        ctx.moveTo(0, 0.2)
        ctx.arc(-0.52, 0.2, 0.46, 0, Math.PI * 2)
        ctx.closePath()
        ctx.moveTo(0.98, 0.2)
        ctx.arc(0.52, 0.2, 0.46, 0, Math.PI * 2)
        ctx.closePath()
        ctx.rect(-0.16, -0.3, 0.32, 0.7)
        ctx.moveTo(-0.12, 0.2)
        ctx.quadraticCurveTo(-0.14, 0.76, -0.4, 0.98)
        ctx.lineTo(0.4, 0.98)
        ctx.quadraticCurveTo(0.14, 0.76, 0.12, 0.2)
    }
    ctx.fill()
    ctx.restore()
}

function blob(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, fill: string, turn = 0) {
    ctx.beginPath()
    ctx.ellipse(x, y, rx, ry, turn, 0, Math.PI * 2)
    ctx.fillStyle = fill
    ctx.fill()
}

function stroke(ctx: CanvasRenderingContext2D, width: number, color: string, draw: () => void) {
    ctx.beginPath()
    draw()
    ctx.lineWidth = width
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.strokeStyle = color
    ctx.stroke()
}

function poly(ctx: CanvasRenderingContext2D, points: [number, number][], fill: string) {
    ctx.beginPath()
    points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
    ctx.closePath()
    ctx.fillStyle = fill
    ctx.fill()
}

/** A toy court figure in the lower right of the card, its shoulders cut by the card's edge. */
function drawCourt(ctx: CanvasRenderingContext2D, rank: 'J' | 'Q' | 'K', suit: Suit) {
    const red = colorOf(suit) === RED
    const robe = red ? '#d61f3a' : '#3d2f80'
    const robeLo = red ? '#a10f2b' : '#291d5e'
    const hair = { K: red ? '#c9682a' : '#4a2a1c', Q: red ? '#f0a92e' : '#2a1730', J: red ? '#7a3b1c' : '#e5a94a' }[rank]
    const skin = rank === 'Q' ? '#ffd2ae' : '#f6bd92'
    const cx = 158
    const cy = 236
    ctx.save()
    rounded(ctx, 14, 14, FACE_W - 28, FACE_H - 28, RADIUS - 10)
    ctx.clip()
    // A soft burst behind the head.
    ctx.save()
    ctx.translate(cx, cy)
    for (let i = 0; i < 18; i++) {
        ctx.rotate(Math.PI / 9)
        poly(ctx, [[0, 0], [-26, -230], [26, -230]], red ? 'rgb(227 33 60 / 0.07)' : 'rgb(61 47 128 / 0.07)')
    }
    ctx.restore()
    // Shoulders.
    ctx.beginPath()
    ctx.moveTo(cx - 128, FACE_H)
    ctx.bezierCurveTo(cx - 124, cy + 84, cx - 60, cy + 66, cx, cy + 66)
    ctx.bezierCurveTo(cx + 60, cy + 66, cx + 124, cy + 84, cx + 128, FACE_H)
    ctx.closePath()
    ctx.fillStyle = robe
    ctx.fill()
    if (rank === 'K') {
        // Ermine.
        stroke(ctx, 40, '#fff8ea', () => {
            ctx.moveTo(cx - 74, cy + 96)
            ctx.quadraticCurveTo(cx, cy + 128, cx + 74, cy + 96)
        })
        for (const [dx, dy] of [[-58, 102], [-26, 114], [8, 117], [40, 110], [66, 98]] as const) blob(ctx, cx + dx, cy + dy, 4, 7, INK)
    } else if (rank === 'Q') {
        poly(ctx, [[cx - 44, cy + 64], [cx, cy + 132], [cx + 44, cy + 64]], skin)
        stroke(ctx, 9, GOLD, () => {
            ctx.moveTo(cx - 48, cy + 68)
            ctx.quadraticCurveTo(cx, cy + 108, cx + 48, cy + 68)
        })
        drawPip(ctx, suit, cx, cy + 100, 14, robeLo)
    } else {
        for (let i = -3; i <= 3; i++) blob(ctx, cx + i * 25, cy + 82 - Math.abs(i) * 3, 19, 17, i % 2 ? '#fff8ea' : '#ffe7c2')
        poly(ctx, [[cx - 8, cy + 100], [cx + 8, cy + 100], [cx + 14, FACE_H], [cx - 14, FACE_H]], GOLD)
    }
    // Hair behind the head.
    if (rank === 'Q') {
        blob(ctx, cx, cy + 6, 92, 88, hair)
        blob(ctx, cx - 74, cy + 50, 28, 40, hair, 0.2)
        blob(ctx, cx + 74, cy + 50, 28, 40, hair, -0.2)
    } else if (rank === 'J') {
        blob(ctx, cx, cy + 12, 84, 76, hair)
    }
    // Head and ears.
    if (rank !== 'Q') {
        blob(ctx, cx - 72, cy + 6, 14, 18, skin)
        blob(ctx, cx + 72, cy + 6, 14, 18, skin)
    }
    blob(ctx, cx, cy, 74, 70, skin)
    if (rank === 'K') {
        // A great beard.
        ctx.beginPath()
        ctx.moveTo(cx - 74, cy - 4)
        ctx.bezierCurveTo(cx - 88, cy + 70, cx - 48, cy + 106, cx, cy + 108)
        ctx.bezierCurveTo(cx + 48, cy + 106, cx + 88, cy + 70, cx + 74, cy - 4)
        ctx.bezierCurveTo(cx + 52, cy + 26, cx + 30, cy + 20, cx, cy + 22)
        ctx.bezierCurveTo(cx - 30, cy + 20, cx - 52, cy + 26, cx - 74, cy - 4)
        ctx.fillStyle = hair
        ctx.fill()
        blob(ctx, cx - 20, cy + 26, 24, 11, hair, -0.18)
        blob(ctx, cx + 20, cy + 26, 24, 11, hair, 0.18)
        stroke(ctx, 5, INK, () => ctx.arc(cx, cy + 38, 11, 0.25, Math.PI - 0.25))
    } else {
        blob(ctx, cx - 44, cy + 20, 14, 9, 'rgb(255 80 100 / 0.4)')
        blob(ctx, cx + 44, cy + 20, 14, 9, 'rgb(255 80 100 / 0.4)')
        if (rank === 'Q') {
            blob(ctx, cx - 7, cy + 35, 9, 6, '#d11d42', 0.25)
            blob(ctx, cx + 7, cy + 35, 9, 6, '#d11d42', -0.25)
            blob(ctx, cx, cy + 39, 11, 6, '#d11d42')
        } else {
            stroke(ctx, 6, INK, () => ctx.arc(cx, cy + 26, 17, 0.35, Math.PI - 0.35))
        }
    }
    blob(ctx, cx, cy + 12, 9, 7, rank === 'Q' ? '#f7ac86' : '#e8946b')
    for (const side of [-1, 1]) {
        blob(ctx, cx + side * 27, cy - 5, 8.5, 11.5, INK)
        blob(ctx, cx + side * 27 - 3, cy - 10, 3.2, 3.8, '#fff')
        stroke(ctx, 6, rank === 'Q' ? '#7a3a1c' : hair, () => {
            ctx.moveTo(cx + side * 16, cy - 27)
            ctx.quadraticCurveTo(cx + side * 28, cy - 35, cx + side * 41, cy - 27)
        })
        if (rank === 'Q') {
            stroke(ctx, 4, INK, () => {
                ctx.moveTo(cx + side * 34, cy - 12)
                ctx.lineTo(cx + side * 43, cy - 18)
            })
        }
    }
    // What they wear.
    if (rank === 'J') {
        ctx.beginPath()
        ctx.moveTo(cx - 90, cy - 32)
        ctx.bezierCurveTo(cx - 104, cy - 104, cx + 40, cy - 124, cx + 96, cy - 74)
        ctx.bezierCurveTo(cx + 108, cy - 56, cx + 96, cy - 36, cx + 82, cy - 32)
        ctx.closePath()
        ctx.fillStyle = robe
        ctx.fill()
        rounded(ctx, cx - 92, cy - 50, 180, 24, 12)
        ctx.fillStyle = robeLo
        ctx.fill()
        // A feather.
        ctx.beginPath()
        ctx.moveTo(cx + 56, cy - 44)
        ctx.bezierCurveTo(cx + 74, cy - 118, cx + 34, cy - 142, cx - 8, cy - 146)
        ctx.bezierCurveTo(cx + 8, cy - 116, cx + 22, cy - 78, cx + 56, cy - 44)
        ctx.fillStyle = '#fff8ea'
        ctx.fill()
        stroke(ctx, 4, '#e6cf9f', () => {
            ctx.moveTo(cx + 54, cy - 48)
            ctx.quadraticCurveTo(cx + 40, cy - 104, cx + 4, cy - 138)
        })
        blob(ctx, cx + 56, cy - 40, 13, 13, GOLD)
        blob(ctx, cx + 56, cy - 40, 6, 6, red ? '#fff' : RED)
    } else {
        if (rank === 'Q') {
            ctx.beginPath()
            ctx.moveTo(cx - 78, cy - 8)
            ctx.bezierCurveTo(cx - 80, cy - 78, cx - 30, cy - 86, cx, cy - 84)
            ctx.bezierCurveTo(cx + 30, cy - 86, cx + 80, cy - 78, cx + 78, cy - 8)
            ctx.bezierCurveTo(cx + 62, cy - 48, cx + 30, cy - 52, cx + 4, cy - 58)
            ctx.bezierCurveTo(cx - 22, cy - 48, cx - 58, cy - 46, cx - 78, cy - 8)
            ctx.fillStyle = hair
            ctx.fill()
        }
        const w = rank === 'K' ? 70 : 52
        const base = cy - (rank === 'K' ? 44 : 66)
        const high = rank === 'K' ? 74 : 54
        const crown = ctx.createLinearGradient(0, base - high, 0, base)
        crown.addColorStop(0, '#ffe58a')
        crown.addColorStop(0.55, GOLD)
        crown.addColorStop(1, GOLD_LO)
        ctx.beginPath()
        ctx.moveTo(cx - w, base)
        ctx.lineTo(cx - w - 8, base - high * 0.78)
        ctx.lineTo(cx - w * 0.5, base - high * 0.4)
        ctx.lineTo(cx, base - high)
        ctx.lineTo(cx + w * 0.5, base - high * 0.4)
        ctx.lineTo(cx + w + 8, base - high * 0.78)
        ctx.lineTo(cx + w, base)
        ctx.quadraticCurveTo(cx, base + 14, cx - w, base)
        ctx.closePath()
        ctx.lineJoin = 'round'
        ctx.lineWidth = 9
        ctx.strokeStyle = crown
        ctx.stroke()
        ctx.fillStyle = crown
        ctx.fill()
        for (const [dx, dy] of [[-w - 8, -high * 0.78], [0, -high], [w + 8, -high * 0.78]] as const) blob(ctx, cx + dx, base + dy - 5, 9, 9, red ? '#ff5470' : '#7c6bff')
        drawPip(ctx, suit, cx, base - high * 0.24, 12, colorOf(suit))
    }
    ctx.restore()
}

export function drawFace(canvas: HTMLCanvasElement, rank: Rank, suit: Suit) {
    const ctx = canvas.getContext('2d')!
    const color = colorOf(suit)
    ctx.clearRect(0, 0, FACE_W, FACE_H)
    rounded(ctx, 2, 2, FACE_W - 4, FACE_H - 4, RADIUS)
    const paper = ctx.createLinearGradient(0, 0, FACE_W * 0.4, FACE_H)
    paper.addColorStop(0, '#ffffff')
    paper.addColorStop(1, '#f6eee2')
    ctx.fillStyle = paper
    ctx.fill()
    ctx.lineWidth = 4
    ctx.strokeStyle = '#d8c9bb'
    ctx.stroke()
    if (rank === 'J' || rank === 'Q' || rank === 'K') {
        drawCourt(ctx, rank, suit)
    } else {
        drawPip(ctx, suit, 172, 262, rank === 'A' ? 96 : 84, color)
        // A glint, so the pip reads as enamel.
        ctx.save()
        ctx.globalAlpha = 0.16
        ctx.globalCompositeOperation = 'source-atop'
        blob(ctx, 128, 226, 34, 22, '#fff', -0.7)
        ctx.restore()
    }
    // The index, over everything: rank and suit in the corner that stays visible in a fan.
    ctx.fillStyle = color
    ctx.textBaseline = 'alphabetic'
    ctx.textAlign = 'center'
    ctx.font = `${rank === '10' ? 104 : 122}px ${FONT}`
    if (rank === 'J' || rank === 'Q' || rank === 'K') {
        ctx.lineWidth = 14
        ctx.lineJoin = 'round'
        ctx.strokeStyle = '#fffdf9'
        ctx.strokeText(rank, 60, 112)
    }
    ctx.save()
    if (rank === '10') {
        ctx.translate(66, 0)
        ctx.scale(0.88, 1)
        ctx.fillText(rank, 0, 106)
    } else {
        ctx.fillText(rank, 60, 112)
    }
    ctx.restore()
    drawPip(ctx, suit, 58, 156, 27, color)
}

export function drawBack(canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d')!
    ctx.clearRect(0, 0, FACE_W, FACE_H)
    rounded(ctx, 2, 2, FACE_W - 4, FACE_H - 4, RADIUS)
    ctx.fillStyle = '#fffaf2'
    ctx.fill()
    ctx.lineWidth = 4
    ctx.strokeStyle = '#d8c9bb'
    ctx.stroke()
    const panel = ctx.createLinearGradient(0, 0, FACE_W, FACE_H)
    panel.addColorStop(0, '#e8304f')
    panel.addColorStop(1, '#a51238')
    rounded(ctx, 18, 18, FACE_W - 36, FACE_H - 36, RADIUS - 12)
    ctx.fillStyle = panel
    ctx.fill()
    ctx.save()
    ctx.clip()
    ctx.fillStyle = 'rgb(255 255 255 / 0.1)'
    for (let y = -20; y < FACE_H + 40; y += 44) {
        for (let x = -20; x < FACE_W + 40; x += 44) {
            for (const [ox, oy] of [[0, 0], [22, 22]] as const) {
                ctx.beginPath()
                ctx.moveTo(x + ox, y + oy - 14)
                ctx.lineTo(x + ox + 14, y + oy)
                ctx.lineTo(x + ox, y + oy + 14)
                ctx.lineTo(x + ox - 14, y + oy)
                ctx.fill()
            }
        }
    }
    ctx.restore()
    rounded(ctx, 30, 30, FACE_W - 60, FACE_H - 60, RADIUS - 16)
    ctx.lineWidth = 5
    ctx.strokeStyle = GOLD
    ctx.stroke()
    const x = FACE_W / 2
    const y = FACE_H / 2
    blob(ctx, x, y, 66, 66, GOLD)
    blob(ctx, x, y, 56, 56, '#8d0f30')
    drawPip(ctx, 'spades', x, y - 2, 32, GOLD)
}

export function newCard(): HTMLCanvasElement {
    const canvas = document.createElement('canvas')
    canvas.width = FACE_W
    canvas.height = FACE_H
    return canvas
}
