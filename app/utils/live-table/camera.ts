import layout from './layout.json'

/**
 * The tables' camera. The plates in public/tables are rendered by Blender from the cameras in layout.json
 * (art/blender/tables.py); this is the same projection, so a card or a chip drawn at a felt position lands on
 * the pixel the render has there.
 *
 * Felt units: one is a card's width, x runs right, y away from you, z up. `wide` frames a landscape screen,
 * `tall` a phone. Your own seat is always the middle one (`seatSlot`): the others keep their order round you.
 */
export type ViewName = 'wide' | 'tall'
export type TableSlug = keyof typeof layout.games
export interface Point { x: number, y: number }
export interface Placement { x: number, y: number, yaw: number, s: number }

interface Cam { w: number, h: number, top: number, f: number, cx: number, cy: number, pitch: number, pos: number[], plate: number[] }

export const LAYOUT = layout
export const CARD_L = 1.4
export const SLOTS = 5
export const HERO = 2

const cams = layout.cams as Record<ViewName, Cam>
const trig = Object.fromEntries(Object.entries(cams).map(([name, cam]) => {
    const pitch = cam.pitch * Math.PI / 180
    return [name, { sin: Math.sin(pitch), cos: Math.cos(pitch) }]
})) as Record<ViewName, { sin: number, cos: number }>

export const cam = (view: ViewName) => cams[view]

/** A felt position in the camera's design pixels, with the size (px) of one unit there and how flat it is seen (1 = from straight above). */
export function project(view: ViewName, x: number, y: number, z = 0): { x: number, y: number, unit: number, flat: number } {
    const c = cams[view]
    const { sin, cos } = trig[view]
    const dx = x - c.pos[0]!
    const dy = y - c.pos[1]!
    const dz = z - c.pos[2]!
    const depth = dy * cos - dz * sin
    const up = dy * sin + dz * cos
    return { x: c.cx + c.f * dx / depth, y: c.cy - c.f * up / depth, unit: c.f / depth, flat: -dz / Math.hypot(dy, dz) }
}

/** Where a seat is drawn: yours in the middle, the others in table order round it. Watching, the chairs stand as numbered. */
export function seatSlot(seat: number, mine: number | null): number {
    return (seat - (mine ?? HERO) + HERO + SLOTS) % SLOTS
}

/** On a phone the other seats stand in a row whose height the game picks. */
export function slotPlace(view: ViewName, slot: number, slug: TableSlug): Placement {
    const place = layout.slots[view][slot]!
    const game = layout.games[slug]
    // Your own bets, drawn in where five boxes would run off a phone.
    if (slot === HERO) return view === 'tall' && 'narrow' in game ? { ...place, s: game.narrow } : place
    if (view === 'tall') return { ...place, ...game.others }
    // A game with many bets gives the seats beside yours a smaller set of them.
    return 'beside' in game ? { ...place, x: place.x * 1.06, s: game.beside } : place
}

/** A point given in a seat's own frame (x to its right, y towards the dealer), on the felt. */
export function inSlot(view: ViewName, slot: number, slug: TableSlug, x: number, y: number): Placement {
    const s = slotPlace(view, slot, slug)
    const a = -s.yaw * Math.PI / 180
    return {
        x: s.x + (x * Math.cos(a) - y * Math.sin(a)) * s.s,
        y: s.y + (x * Math.sin(a) + y * Math.cos(a)) * s.s,
        yaw: s.yaw,
        s: s.s
    }
}

/** A fixed place on the layout ([x, y, scale] per view), like the dealer's hand. */
export function spotOn(view: ViewName, spot: Record<ViewName, number[]>): Placement {
    const [x, y, s] = spot[view]
    return { x: x!, y: y!, yaw: 0, s: s! }
}
