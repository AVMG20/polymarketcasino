// Supernova 7s: where everything on the machine sits, in stage units (100 to a
// Blender unit in art/blender/slots/nova7s.py, y down, origin at the middle of
// the reel window). Change a number here and in the Blender script together.

export const NOVA_ART = '/slots/nova7s'

/** What machine.webp shows: left, top, width, height. */
export const MACHINE = { x: -660, y: -1500, w: 1320, h: 1830 }
export const BODY_BOTTOM = 296

export const REEL_XS = [-214, 0, 214] as const
export const WINDOW_W = 200
export const WINDOW_H = 410
/** The drums' radius and the distance between two stops along the strip. */
export const DRUM_R = 292
export const PITCH = 172
/** One printed symbol. */
export const PRINT = { w: 214, h: 160.5 }

export const WHEEL_Y = -870
/** Radius of the turning wheel behind the ring. */
export const WHEEL_R = 380
export const HUB_ART = 300
/** Each ring runs from here to the rim in its own texture (a share of the radius). */
export const RING_ART_INNER = [0.70, 0.60, 0.42] as const
/** Where the rings sit while ring 0, 1 or 2 turns; the hub fills what is left. */
export const RING_LAYOUT = [
    [[0.70, 1], [0.44, 0.69], [0.22, 0.43]],
    [[0.985, 1.12], [0.60, 1], [0.27, 0.59]],
    [[0.985, 1.12], [0.985, 1.12], [0.42, 1]]
] as const
export const HUB_LAYOUT = [0.235, 0.285, 0.43] as const

export const LOGO = { x: 5, y: -372, w: 820, h: 260 }

/** The lever: the carriage climbs the rack, the arm turns towards the player. */
export const LEVER_X = 502
export const LEVER_REST_Y = 86
export const LEVER_WHEEL_Y = -640
export const LEVER_ARM = 262

/** The glass paytable beside the reels, on screens wide enough for it. */
export const GLASS = { x: -640, y: 18, w: 300, h: 520 }

export const FLAPPER = { y: -1348, art: { w: 120, h: 200, px: 60, py: 45 } }

export interface NovaView {
    x: number
    y: number
    zoom: number
}

/** The stage above the console, in CSS px. `compact` is a phone held upright. */
export interface NovaScreen {
    width: number
    height: number
    /** Height the console covers at the bottom. */
    deck: number
}

export function isCompact(screen: NovaScreen): boolean {
    return screen.width < 760
}

/** The camera on the reels: the machine stands on the console, the lever stays in the picture. */
export function reelView(screen: NovaScreen): NovaView {
    const height = screen.height - screen.deck
    if (isCompact(screen)) {
        const zoom = Math.min(screen.width / 926, height / 800)
        return { x: 102, y: BODY_BOTTOM + 16 - height / 2 / zoom, zoom }
    }
    const zoom = Math.min(1.12, Math.max(0.5, height / 858), screen.width / 1240)
    return { x: 0, y: BODY_BOTTOM + 14 - height / 2 / zoom, zoom }
}

/** The camera on the wheel. */
export function wheelView(screen: NovaScreen): NovaView {
    const height = screen.height - screen.deck
    if (isCompact(screen)) {
        const zoom = Math.min(screen.width / 1050, height / 1040)
        return { x: 70, y: WHEEL_Y - 10, zoom }
    }
    return { x: 0, y: WHEEL_Y + 14, zoom: Math.min(1, height / 1130, screen.width / 1300) }
}
