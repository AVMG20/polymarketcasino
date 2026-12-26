import type { Card } from '#shared/tables/cards'
import type { Placement } from './camera'
import type { CardSpec } from './stage'

/** One hand, fanned round its middle so every corner index shows: `step` apart, tighter once it would outgrow `room` (in cards). */
export function fanHand(cards: readonly Card[], at: Placement, order: (i: number) => number, { step = 0.5, room = 2.5, ...extra }: { step?: number, room?: number } & Partial<CardSpec> = {}): CardSpec[] {
    const n = cards.length
    const gap = Math.min(step, (room - 1) / Math.max(1, n - 1)) * at.s
    const yaw = -at.yaw * Math.PI / 180
    return cards.map((card, i) => {
        const d = (i - (n - 1) / 2) * gap
        return { card, x: at.x + d * Math.cos(yaw), y: at.y + d * Math.sin(yaw) - (step < 1 ? i * 0.012 : 0), s: at.s, yaw: at.yaw, order: order(i), ...extra }
    })
}
