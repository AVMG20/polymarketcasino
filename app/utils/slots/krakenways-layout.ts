// Where everything sits on the bathysphere, in design px. The frame renders
// (art/blender/slots/krakenways.py: WIDE and TALL) are cut to these numbers.

export interface KwRect { x: number, y: number, w: number, h: number }
export interface KwDial { x: number, y: number, r: number }

export interface KwDesign {
    kind: 'wide' | 'tall'
    w: number
    h: number
    reels: KwRect
    top: KwRect
    multiplier: KwDial
    ways: KwDial
    strip: KwRect
    logo: KwRect
    /** The window's rails may stretch between these two heights. */
    band: [number, number]
    /** Console, y included. */
    spin: KwDial
    balance: KwRect
    betValue: KwRect
    betDown: KwDial
    betUp: KwDial
    win: KwRect
    auto: KwRect
    turbo: KwRect
    buy: KwRect
    info: KwRect
    sound: KwRect
}

const rect = (x: number, y: number, w: number, h: number): KwRect => ({ x, y, w, h })
const dial = (x: number, y: number, r: number): KwDial => ({ x, y, r })

const WIDE: KwDesign = {
    kind: 'wide', w: 1040, h: 880,
    reels: rect(160, 216, 720, 470), top: rect(280, 122, 480, 76),
    multiplier: dial(214, 151, 48), ways: dial(826, 151, 48),
    strip: rect(170, 698, 700, 32), logo: rect(270, -10, 500, 118), band: [420, 480],
    spin: dial(520, 806, 62),
    balance: rect(60, 760, 190, 44), betValue: rect(300, 760, 96, 44), betDown: dial(274, 782, 20), betUp: dial(422, 782, 20),
    win: rect(604, 758, 280, 104),
    buy: rect(60, 814, 190, 46), auto: rect(262, 814, 84, 46), turbo: rect(356, 814, 84, 46), info: rect(900, 758, 80, 48), sound: rect(900, 814, 80, 48)
}

const TALL: KwDesign = {
    kind: 'tall', w: 390, h: 790,
    reels: rect(9, 138, 372, 404), top: rect(71, 74, 248, 54),
    multiplier: dial(37, 101, 27), ways: dial(353, 101, 27),
    strip: rect(12, 549, 366, 26), logo: rect(55, 0, 280, 66), band: [210, 470],
    spin: dial(324, 684, 46),
    balance: rect(12, 588, 176, 44), win: rect(202, 588, 176, 44), betValue: rect(66, 662, 112, 46), betDown: dial(38, 685, 22), betUp: dial(206, 685, 22),
    auto: rect(12, 738, 58, 44), turbo: rect(78, 738, 58, 44), buy: rect(144, 738, 118, 44), info: rect(270, 738, 50, 44), sound: rect(328, 738, 50, 44)
}

/** Shortest and tallest the phone version gets by stretching its window. */
const TALL_MIN = 650
const TALL_MAX = 860

export interface KwPlacement {
    design: KwDesign
    /** How much the window's band stretched, design px. */
    stretch: number
    scale: number
    /** The design's top left corner on the stage, CSS px. */
    x: number
    y: number
}

const shiftRect = (r: KwRect, dy: number): KwRect => ({ ...r, y: r.y + dy })
const shiftDial = (d: KwDial, dy: number): KwDial => ({ ...d, y: d.y + dy })

export function kwPlacement(width: number, height: number): KwPlacement {
    if (width / height > 0.86) {
        const scale = Math.min(width / (WIDE.w + 24), height / (WIDE.h + 26))
        return { design: WIDE, stretch: 0, scale, x: (width - WIDE.w * scale) / 2, y: height - WIDE.h * scale }
    }
    const scale = Math.min(width / TALL.w, height / TALL_MIN)
    const h = Math.min(TALL_MAX, height / scale)
    const d = h - TALL.h
    const design: KwDesign = {
        ...TALL,
        h,
        reels: { ...TALL.reels, h: TALL.reels.h + d },
        strip: shiftRect(TALL.strip, d),
        spin: shiftDial(TALL.spin, d),
        balance: shiftRect(TALL.balance, d),
        win: shiftRect(TALL.win, d),
        betValue: shiftRect(TALL.betValue, d),
        betDown: shiftDial(TALL.betDown, d),
        betUp: shiftDial(TALL.betUp, d),
        auto: shiftRect(TALL.auto, d),
        turbo: shiftRect(TALL.turbo, d),
        buy: shiftRect(TALL.buy, d),
        info: shiftRect(TALL.info, d),
        sound: shiftRect(TALL.sound, d)
    }
    return { design, stretch: d, scale, x: (width - TALL.w * scale) / 2, y: height - h * scale }
}

/** Phone page height floor: below this the page scrolls instead of squeezing the reels. */
export function kwMinHeight(width: number): number {
    return width < 700 ? Math.round(TALL_MIN * Math.min(1, width / TALL.w)) : 460
}
