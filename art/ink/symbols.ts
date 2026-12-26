// What lies on the boards. Every symbol is drawn in 200 × 200, light from the top left.
import { box, CREAM, flat, flip, GOLD, hatch, INK, line, move, oval, poly, shape, star, sticker } from './kit'
import { flashlight, head, pawMark, RED, RED_SH } from './raccoon'

const glint = (x: number, y: number, r: number) => flat(star(x, y, r, 4, 0.22), '#fff')
const P = (sh: string, li?: string, s: [number, number] = [9, 9], w = 5) => ({ sh, li, s, w })

export const symbols: Record<string, () => string> = {
    // --- Sticky Paws --------------------------------------------------------------------------------------
    milk: () => sticker(move(
        shape('M-38 -30H34V74H-38Z', '#f7f3ea', P('#c3cbd6', '#fff', [0, 9], 5.5)) + shape('M34 -30L56 -42V58L34 74Z', '#c3cbd6', { w: 5 })
        + flat('M-36 12Q-18 0 0 12T32 12V72H-36Z', '#4fc0a8') + flat('M36 12L54 0V58L36 71Z', '#2f8f80') + line('M-36 12Q-18 0 0 12T34 12L56 0', 4)
        + shape('M-38 -30L-22 -62H42L34 -30Z', '#fff', P('#d6dce4', undefined, [6, 5], 5)) + shape('M34 -30L42 -62L56 -42Z', '#a5b0bf', { w: 5 })
        + shape(box(-25, -82, 70, 22, 4), '#4fc0a8', P('#2f8f80', '#a4ecd6', [4, 6], 5))
        + flat(oval(-14, -8, 9, 7), INK, 0.85) + flat(oval(12, -16, 12, 7), INK, 0.85) + word('MILK', -2, 44, 29, '#fff', INK, 7)
        + shape('M-38 74C-60 72 -66 86 -48 90H12C28 88 24 74 6 74Z', '#fff', P('#d6dce4', undefined, [4, 5], 4.5)) + line('M-38 -30H34V74H-38Z', 5.5)
    , 96, 98, -7, 0.98)),
    sneaker: () => sticker(move(
        shape('M-78 -46C-62 -54 -42 -54 -30 -44C-22 -28 -4 -18 20 -10C52 -2 80 4 86 30L84 44H-82C-90 14 -72 -14 -78 -46Z', '#e2453f', P('#9c2838', '#ff8f76', [8, 13], 5.5))
        + shape('M48 -4C70 2 86 12 87 40H46C38 24 40 8 48 -4Z', CREAM, P('#d1b792', '#fff', [6, 8], 5))
        + shape('M-86 38C-40 46 30 46 90 36C96 54 90 66 78 66H-74C-88 64 -90 52 -86 38Z', '#fff6e3', P('#cbb497', undefined, [4, 9], 5.5)) + line('M-84 54H88', 4, '#e2453f')
        + shape('M-80 -48C-64 -58 -44 -58 -28 -46C-34 -32 -62 -30 -76 -36Z', '#3a2b44', { w: 5 })
        + line('M-14 -32L-24 -10M4 -22L-6 0M24 -14L14 8', 12) + line('M-14 -32L-24 -10M4 -22L-6 0M24 -14L14 8', 6, '#fff')
        + shape(star(-44, 10, 19, 5, 0.46), '#ffd05a', { w: 4 }) + line('M-20 -36C-14 -58 8 -58 6 -42C2 -30 -14 -34 -16 -30C-34 -44 -48 -66 -28 -68C-16 -66 -18 -48 -20 -36', 9) + line('M-20 -36C-14 -58 8 -58 6 -42C2 -30 -14 -34 -16 -30C-34 -44 -48 -66 -28 -68C-16 -66 -18 -48 -20 -36', 4, '#fff')
    , 100, 100, -8, 0.98)),
    cheese: () => sticker(move(
        shape('M-84 12L46 -54C66 -46 82 -22 84 4Z', '#ffe07a', P('#e8a93a', '#fff6c4', [4, 5], 5.5))
        + shape('M-84 12L84 4L82 54L-82 62Z', '#ffc02e', P('#d9861a', '#ffe58a', [9, 11], 5.5))
        + [[-40, 38, 14, 12], [8, 30, 17, 14], [54, 44, 12, 10]].map(([x, y, rx, ry]) => shape(oval(x!, y!, rx!, ry!), '#d9861a', { sh: '#ffa928', s: [-4, -5], w: 4.5 })).join('')
        + shape(oval(20, -18, 14, 6), '#e8a93a', { w: 4 }) + shape(oval(-24, -6, 9, 4), '#e8a93a', { w: 4 }) + shape('M84 14C66 12 64 30 83 32Z', '#d9861a', { w: 4.5 })
        + shape('M-52 60C-54 74 -44 84 -38 74C-36 68 -38 62 -36 60Z', '#ffc02e', { sh: '#d9861a', s: [4, 4], w: 4.5 })
    , 100, 94, -8, 1.0)),
    popsicle: () => sticker(move(
        shape(box(-11, 40, 22, 52, 10), '#e6c48c', P('#a77c4d', '#fff0c8', [6, 5], 5))
        + shape('M-42 50V-40C-42 -72 -26 -86 0 -86C10 -86 18 -84 24 -80C18 -70 28 -62 38 -62C32 -52 36 -44 42 -42V50C42 58 36 60 28 60H-28C-36 60 -42 58 -42 50Z', '#ff7fae', P('#cf4a86', '#ffc6dc', [11, 8], 5.5))
        + flat('M-40 -8Q-20 -20 0 -8T40 -8V26Q20 14 0 26T-40 26Z', '#ffd257') + flat('M-40 26Q-20 38 0 26T40 26V57H-40Z', '#7fd9e8') + flat('M26 -20L42 -20V58H28C32 30 30 0 26 -20Z', INK, 0.16)
        + line('M-17 -58V32M12 -56V32', 9, '#00000026') + line('M-29 -50V10', 7, '#fff') + line('M-29 26V30', 7, '#fff')
        + shape('M-20 58C-22 76 -12 82 -8 70C-6 64 -8 60 -6 58Z', '#7fd9e8', { sh: '#48a7bd', s: [3, 4], w: 4.5 })
    , 100, 100, 16, 1.0)),
    sock: () => sticker(move(
        shape('M-30 -72L34 -74C36 -40 32 -14 38 6C46 24 64 34 66 54C64 76 36 78 14 68C-12 56 -32 34 -30 6C-28 -20 -30 -44 -30 -72Z', '#7b8fc4', P('#55649c', '#aebfe8', [10, 9]))
        + shape('M66 54C64 76 36 78 22 71C18 58 26 38 46 32C58 38 66 44 66 54Z', CREAM, P('#d1b792', undefined, [6, 7]))
        + shape('M-30 6C-32 -2 -30 -10 -30 -16C-12 -14 -2 0 -8 20C-12 32 -18 36 -20 34C-26 26 -30 16 -30 6Z', CREAM, P('#d1b792', undefined, [5, 6]))
        + line('M-28 -40H33M-28 -30H32', 5, '#ffd05a')
        + shape('M-36 -82C-10 -76 16 -78 40 -86C46 -74 46 -62 42 -54C18 -46 -10 -46 -34 -52C-40 -62 -40 -72 -36 -82Z', '#9fb1df', P('#6c7db4', '#d3defa', [8, 9])) + line('M-20 -76v22M-4 -75v23M12 -76v23M27 -79v23', 3.5, '#6c7db4')
        + shape('M44 -8C54 -12 62 -4 60 6C54 14 42 12 38 6Z', '#e7a798', P('#b06f73', undefined, [3, 4], 4.5))
    , 88, 102, 6)),
    burger: () => sticker(move(
        shape('M-72 34C-74 58 -58 68 0 68C58 68 74 58 72 34Z', '#e29a4e', P('#aa6236', '#ffd08a', [6, 12], 5.5))
        + shape('M-82 22C-84 40 -72 46 0 46C72 46 84 40 82 22C80 10 -80 10 -82 22Z', '#7a4231', P('#4f2829', '#a9634a', [6, 10]))
        + shape('M-84 10H84L62 24L44 42L24 24L-20 26L-38 38L-54 24Z', '#ffc531', P('#dc8c1f', '#fff0a0', [4, 6]))
        + shape('M-88 0C-88 16 -70 6 -60 14C-48 24 -38 6 -24 14C-10 22 0 6 14 14C28 22 36 6 50 14C62 22 88 14 88 0C80 -14 -80 -14 -88 0Z', '#93c84a', P('#5c9238', '#d0ee86', [4, 7]))
        + shape('M-78 -4C-84 -48 -44 -74 0 -74C44 -74 84 -48 78 -4C74 4 -74 4 -78 -4Z', '#eda853', P('#b8703a', '#ffdc9c', [14, 10], 5.5))
        + [[-40, -34, -30], [-14, -54, 10], [16, -36, -10], [38, -52, 30], [54, -26, 20], [-10, -24, 25]].map(([x, y, r]) => `<g transform="translate(${x} ${y}) rotate(${r})">${flat(oval(1, 2, 7, 4.4), '#b8703a')}${flat(oval(0, 0, 7, 4.2), CREAM)}</g>`).join('')
        + line('M-62 -24C-58 -44 -44 -54 -32 -58', 6, '#fff4da')
    , 100, 104, -6, 0.98)),
    watch: () => sticker(move(
        line('M6 -60C-10 -100 60 -96 70 -66C78 -40 60 -30 74 -12', 13) + line('M6 -60C-10 -100 60 -96 70 -66C78 -40 60 -30 74 -12', 6, '#ffd766') + `<path d="M6 -60C-10 -100 60 -96 70 -66C78 -40 60 -30 74 -12" fill="none" stroke="#a9611f" stroke-width="6" stroke-dasharray="3 9"/>`
        + shape(box(-11, -72, 22, 18, 5), GOLD, P('#c97f1c', '#fff0a0', [5, 5]))
        + shape(oval(0, 12, 62), GOLD, P('#c97f1c', '#fff3b0', [10, 11], 5.5))
        + shape(oval(0, 12, 46), '#fffaf0', { sh: '#d9c7b0', s: [-7, -8], w: 5 })
        + line('M0 -26v9M0 50v-9M-38 12h9M38 12h-9', 5.5) + line('M-27 -15l5 5M27 -15l-5 5M-27 39l5 -5M27 39l-5 -5', 3.5)
        + line('M0 12L0 -12M0 12L19 22', 6.5) + flat(oval(0, 12, 6), RED)
        + flat('M-34 -14C-26 -26 -14 -32 0 -32L-18 -4C-26 -2 -32 -6 -34 -14Z', '#fff', 0.75) + glint(-46, -28, 15)
    , 96, 102, -10)),
    pearls: () => {
        const pearl = (x: number, y: number, r: number) => shape(oval(x, y, r), '#fff4ec', { sh: '#d9aebb', s: [r * 0.3, r * 0.34], w: 4.5 }) + flat(oval(x - r * 0.34, y - r * 0.36, r * 0.24, r * 0.2), '#fff')
        const ring = Array.from({ length: 15 }, (_, i) => { const a = (i / 15) * Math.PI * 2 - Math.PI / 2; return [Math.cos(a) * 62, Math.sin(a) * 46 - 22, 10.5 + 3.5 * (Math.sin(a) + 1) / 2 * 1.6] as const }).sort((a, b) => a[1] - b[1])
        return sticker(move(ring.map(([x, y, r]) => pearl(x, y, r)).join('')
            + shape('M-24 34L-12 20H12L24 34L0 74Z', '#e9474f', P('#a02a45', '#ffa19a', [6, 6], 5)) + flat('M-24 34H-8L0 74Z', '#c93550') + flat('M-8 34H8L0 74Z', '#ff7470') + flat('M-24 34L-12 20L-8 34ZM8 34L12 20L24 34Z', '#ff9a8c', 0.9) + line('M-24 34H24M-12 20L-8 34L0 74L8 34L12 20', 3) + line('M-24 34L-12 20H12L24 34L0 74Z', 5)
            + shape('M-14 14C-8 6 8 6 14 14L12 24H-12Z', GOLD, P('#c97f1c', '#fff0a0', [4, 4]))
            + glint(-50, -46, 17) + glint(26, 26, 10), 100, 100, 0, 1.06))
    },
    wild: () => sticker(move(
        shape(star(0, 0, 86, 12, 0.84, -90), '#e8a63a', P('#a9611f', '#ffe08a', [8, 9], 5.5)) + shape(oval(0, 0, 64), TEALBG, { sh: '#123c48', s: [-7, -8], w: 5 })
        + move(head('sly', 'smirk', 'beanie'), 0, 8, 0, 0.5)
        + ribbon('WILD', '#d8443a', '#982b36')
    , 100, 92), GOLD),
    torch: () => sticker(flat('M112 92L196 22L200 120Z', '#fff2a8', 0.85) + move(flashlight(), 88, 108, -22, 1.02) + glint(166, 62, 20) + glint(178, 104, 10), '#ffe14d'),
    siren: () => sticker(move(
        line('M-66 -46l-14 -12M66 -46l14 -12M0 -76v-14M-38 -66l-8 -15M38 -66l8 -15', 8, '#ffe14d')
        + shape('M-48 30C-50 -20 -34 -56 0 -56C34 -56 50 -20 48 30Z', '#f0453f', P('#a3243b', '#ff9b86', [13, 7], 5.5))
        + shape('M-17 30C-20 -4 -12 -26 0 -26C12 -26 20 -4 17 30Z', '#ffe8a0', { sh: '#ffb340', s: [6, 5], w: 4 }) + flat('M-38 14C-38 -16 -30 -36 -16 -46C-24 -28 -28 -8 -28 14Z', '#fff', 0.7)
        + shape('M-62 28H62C70 28 72 36 70 50H-70C-72 36 -70 28 -62 28Z', '#4d5a86', P('#303a5e', '#8b9bcc', [6, 8], 5.5))
    , 100, 88) + move(ribbon('ALARM', '#ffc531', '#c97f1c', INK), 100, 78), '#ff6a5a'),

    // --- loot -----------------------------------------------------------------------------------------------
    'coin-1': () => coin('#e08b4f', '#a4552f', '#ffc394', '#c06b38', '#7c3b22'),
    'coin-2': () => coin('#c9d6e6', '#8492b0', '#ffffff', '#a3b2cb', '#5b688a'),
    'coin-3': () => coin('#ffc531', '#d08318', '#fff3a6', '#eda71f', '#a2590f'),
    honey: () => sticker(move(
        shape('M-52 -34C-74 -12 -76 36 -52 62C-36 76 36 76 52 62C76 36 74 -12 52 -34Z', '#c96a38', P('#8b4029', '#f5a368', [14, 10], 5.5))
        + shape('M-62 -46C-60 -62 60 -62 62 -46C66 -30 58 -26 54 -22C52 4 40 6 38 -12C36 -22 26 -22 24 -10C22 26 4 28 2 -4C0 -18 -12 -18 -14 -6C-18 14 -34 12 -36 -10C-38 -22 -48 -20 -54 -24C-62 -28 -66 -34 -62 -46Z', '#ffbe2b', P('#e08a17', '#fff0a0', [6, 8], 5))
        + shape(oval(0, -52, 42, 11), '#ffd95c', { sh: '#e08a17', s: [0, -6], w: 5 })
        + line('M30 -58L62 -96', 15) + line('M30 -58L62 -96', 7, '#d79a5f') + move(shape(box(-11, -16, 22, 32, 9), '#d79a5f', P('#9a5f37', '#f6cb94', [5, 5])) + line('M-11 -6H11M-11 5H11', 3.5), 69, -102, 40)
        + flat('M-50 -40C-40 -46 -26 -48 -14 -49', '#fff') + line('M-48 -42C-40 -47 -30 -49 -18 -50', 5, '#fffbe0')
    , 92, 112, 0, 0.96), '#ffe14d'),
    royal: () => sticker(move(
        shape('M-52 -26C-74 -4 -76 40 -52 66C-36 80 36 80 52 66C76 40 74 -4 52 -26Z', '#8f4fd0', P('#5a2d94', '#cf9bff', [14, 10], 5.5))
        + shape('M-62 -38C-60 -54 60 -54 62 -38C66 -22 58 -18 54 -14C52 12 40 14 38 -4C36 -14 26 -14 24 -2C22 34 4 36 2 4C0 -10 -12 -10 -14 2C-18 22 -34 20 -36 -2C-38 -14 -48 -12 -54 -16C-62 -20 -66 -26 -62 -38Z', '#ffdc4a', P('#f0a01c', '#fffbd0', [6, 8], 5))
        + shape('M-48 -48L-58 -98L-28 -76L0 -108L28 -76L58 -98L48 -48C30 -40 -30 -40 -48 -48Z', GOLD, P('#d07f16', '#fff3a6', [6, 8], 5.5)) + [[-58, -98], [0, -108], [58, -98]].map(([x, y]) => shape(oval(x!, y!, 8), RED, { li: '#ff9b86', w: 4.5 })).join('') + shape(oval(0, -62, 9, 11), '#59c8ff', { li: '#d0f2ff', w: 4.5 })
        + line('M-48 -32C-40 -38 -30 -40 -18 -41', 5, '#fffde8')
    , 100, 118, 0, 0.9), '#cf9bff'),
    sack: () => sticker(move(
        shape('M-24 -40C-70 -20 -84 26 -72 56C-62 78 62 78 72 56C84 26 70 -20 24 -40Z', '#c49a63', P('#8d6544', '#ecca92', [15, 11], 5.5)) + hatch(38, 56, 5, 7, -10, 14, -12, 4, '#6b472f', 0.8)
        + shape('M-30 -72C-22 -84 -10 -76 0 -82C10 -76 24 -84 32 -70L20 -42H-20Z', '#e6c48c', P('#a77c4d', '#fff0c8', [6, 5], 5))
        + shape('M-28 -48C-10 -40 10 -40 28 -48L30 -34C10 -26 -10 -26 -30 -34Z', RED, P(RED_SH, '#ff7a63', [6, 5])) + shape('M24 -40C38 -46 52 -36 50 -22C40 -20 30 -26 24 -34Z', RED, P(RED_SH, undefined, [4, 4]))
        + pawMark(0, 20, 1.7, '#6b472f')
    , 100, 104), GOLD),

    // --- Trash Panda Heist ------------------------------------------------------------------------------------
    fishbone: () => sticker(move(
        line('M-34 0H52', 13) + line('M-34 0H52', 6, '#eaf3ee')
        + [-14, 10, 33].map((x, i) => line(`M${x + 6} ${-34 + i * 6}Q${x - 8} 0 ${x + 6} ${34 - i * 6}`, 14)).join('')
        + [-14, 10, 33].map((x, i) => line(`M${x + 6} ${-34 + i * 6}Q${x - 8} 0 ${x + 6} ${34 - i * 6}`, 7, i % 2 ? '#d5e6e2' : '#eaf3ee')).join('')
        + shape('M44 0C58 -22 70 -32 84 -36C80 -20 78 -10 78 0C78 10 80 20 84 36C70 32 58 22 44 0Z', '#a9cfd2', P('#6f9fab', '#e0f3ee', [5, 7]))
        + shape('M-28 -34C-60 -40 -86 -16 -90 6C-80 10 -76 14 -84 22C-70 36 -46 40 -28 34C-18 14 -18 -14 -28 -34Z', '#dcebe5', P('#9dbdc1', '#ffffff', [9, 10]))
        + line('M-62 -14l15 15M-47 -14l-15 15', 6) + line('M-84 22C-72 24 -64 22 -56 18', 4.5)
    , 101, 103, -24)),
    apple: () => sticker(move(
        shape('M-44 -46C-30 -66 -12 -62 0 -54C14 -64 34 -64 46 -44C52 -28 26 -24 20 -6C16 12 24 24 38 34C48 52 28 74 10 72C2 70 -4 70 -12 72C-32 74 -48 54 -40 36C-26 24 -16 14 -18 -4C-22 -24 -50 -26 -44 -46Z', '#fff0c6', P('#dcbf87', '#fffdf0', [9, 8], 5))
        + shape('M-44 -46C-30 -66 -12 -62 0 -54C14 -64 34 -64 46 -44C50 -34 42 -28 34 -22C24 -34 14 -24 2 -32C-10 -24 -20 -34 -32 -22C-42 -28 -48 -34 -44 -46Z', '#d8443a', P('#982b36', '#ff8a70', [8, 7]))
        + shape('M-40 36C-34 30 -28 26 -24 22C-16 34 -8 26 0 34C10 26 18 34 24 24C28 28 32 30 38 34C48 52 28 74 10 72C2 70 -4 70 -12 72C-32 74 -48 54 -40 36Z', '#d8443a', P('#982b36', '#ff8a70', [8, 7]))
        + flat(oval(-6, 2, 4, 8), '#6b3f2c') + flat(oval(8, 6, 4, 8), '#6b3f2c')
        + line('M0 -52C-2 -66 4 -78 14 -86', 11) + line('M0 -52C-2 -66 4 -78 14 -86', 4.5, '#94603f')
        + shape('M10 -70C24 -92 50 -92 64 -80C54 -62 28 -56 10 -70Z', '#8fbf4d', P('#5a8a3b', '#c5e77a', [5, 6]))
    , 98, 106, 12)),
    can: () => sticker(move(
        shape('M-40 -52C-20 -44 20 -44 40 -52L42 -10L30 8L42 28L40 62C20 74 -20 74 -40 62L-42 24L-28 4L-42 -14Z', '#e4613f', P('#a23636', '#ff9d6e', [13, 6], 5.5))
        + `<g>${flat('M-41 -14C-14 -30 14 4 36 -2L30 8L36 18C12 24 -12 -8 -34 13L-28 4Z', CREAM)}</g>`
        + line('M-28 4L-12 8M30 8L16 4', 4.5)
        + shape('M-40 -52C-42 -66 -30 -70 0 -70C30 -70 42 -66 40 -52C20 -42 -20 -42 -40 -52Z', '#d5dde6', P('#93a0b5', '#fff', [5, 5]))
        + flat(oval(4, -58, 18, 6), INK) + shape(oval(-10, -62, 13, 5), '#eef3f7', { w: 4 })
        + shape('M-40 56C-20 68 20 68 40 56L40 66C20 78 -20 78 -40 66Z', '#d5dde6', P('#93a0b5', undefined, [6, 4]))
    , 100, 100, 12, 1.08)),
    donut: () => sticker(move(
        shape('M0 -66C50 -66 84 -36 84 4C84 46 48 72 0 72C-48 72 -84 46 -84 4C-84 -36 -50 -66 0 -66Z', '#dc9a55', P('#a5643a', '#f7c98a', [10, 12], 5.5))
        + shape('M0 -66C50 -66 82 -36 82 -2C82 16 74 26 64 22C54 18 50 34 40 42C28 50 22 34 10 40C0 46 -2 60 -14 58C-26 54 -24 40 -36 38C-46 36 -50 46 -60 40C-70 34 -66 22 -74 16C-82 10 -84 2 -82 -8C-78 -40 -46 -66 0 -66Z', '#ff86a8', P('#d5527f', '#ffc3d3', [9, 10]))
        + shape(oval(0, -10, 25, 17), '#a5643a', { w: 5 }) + flat('M-22 -12C-16 -28 16 -28 22 -12C12 -20 -12 -20 -22 -12Z', INK, 0.85)
        + [[-54, -20, 30, '#ffe27a'], [-40, 8, -30, '#fff'], [-28, -44, 70, '#7fe0d8'], [6, -50, 10, '#ffe27a'], [38, -40, -40, '#fff'], [58, -14, 80, '#7fe0d8'], [42, 12, 20, '#ffe27a'], [6, 22, -20, '#7fe0d8'], [-16, 24, 60, '#ffe27a']].map(([x, y, r, c]) => `<g transform="translate(${x} ${y}) rotate(${r})">${line('M-6 0H6', 9)}${line('M-6 0H6', 5, c as string)}</g>`).join('')
        + line('M-66 -26C-58 -44 -42 -54 -26 -58', 6, '#fff')
    , 100, 98, -8, 1.0)),
    banana: () => sticker(move(
        shape('M-8 -28C-10 -56 -4 -74 10 -86L24 -80C26 -60 22 -44 26 -24Z', '#fff0b0', P('#d9b96a', '#fffdf0', [7, 6]))
        + shape('M20 -28C40 -14 66 10 78 44C80 54 70 58 62 52C44 34 22 22 4 14Z', '#f0b733', P('#b97a1e', '#ffe58a', [6, 8]))
        + shape('M-10 -26C-30 -4 -62 14 -86 18C-94 22 -90 34 -80 36C-50 40 -20 30 2 10Z', '#ffcf45', P('#d3921f', '#fff0a0', [6, 9]))
        + shape('M-14 -28C-8 -40 24 -40 30 -26C34 4 30 42 12 74C4 82 -6 76 -4 66C2 36 -4 8 -14 -28Z', '#ffdc62', P('#dc9c26', '#fff6bf', [9, 7]))
        + line('M10 -14C12 14 10 36 4 54M-26 2C-40 14 -54 20 -66 24', 3.5, '#b97a1e') + shape('M8 -84L14 -96L26 -92L25 -78Z', '#7a5230', { w: 4.5 })
    , 102, 106, 0, 1.0)),
    pizza: () => sticker(move(
        shape('M-76 -44C-30 -66 30 -66 76 -44L6 82C2 88 -4 88 -8 82Z', '#ffd05a', P('#dd9326', '#fff0a0', [8, 8], 5.5))
        + shape('M-46 -20C-40 0 -38 30 -26 36C-18 34 -20 12 -14 10C-6 8 -8 44 4 44C12 42 6 14 18 10C28 8 24 22 32 18C42 12 50 -10 56 -24Z', '#ffe78e', { w: 0 })
        + shape('M-84 -40C-90 -58 -84 -70 -70 -74C-24 -90 24 -90 70 -74C84 -70 90 -58 84 -40C78 -32 70 -34 62 -38C22 -54 -22 -54 -62 -38C-70 -34 -78 -32 -84 -40Z', '#df9548', P('#a45f35', '#ffcf8e', [6, 9], 5.5))
        + [[-28, -18, 16], [24, -22, 15], [0, 24, 14]].map(([x, y, r]) => shape(oval(x!, y!, r!), '#d8443a', P('#982b36', '#ff8a70', [4, 5], 4.5)) + flat(oval(x! - 4, y! - 5, 3.5, 2.4), '#ffc0a8')).join('')
        + shape('M44 -8C52 -18 62 -14 62 -6C56 2 48 2 44 -8Z', '#7cb342', { w: 3.5 }) + shape('M-14 4C-10 -4 0 -4 0 2C-4 8 -10 8 -14 4Z', '#7cb342', { w: 3.5 })
    , 100, 102, -10)),
    cash: () => sticker(move(
        shape('M-86 14L-6 -34L86 6L4 60Z', '#3f8f63', P('#276349', undefined, [0, 0])) + shape('M-86 -6L4 40V62L-86 16ZM86 -14L4 40V62L86 8Z', '#e9e2c0', { w: 4.5, in: line('M-90 2L4 50L90 -6', 3, '#a8a07c') + line('M-90 9L4 56L90 1', 3, '#a8a07c') + flat('M4 38L90 -16V10L4 64Z', '#a8a07c', 0.55) })
        + shape('M-86 -6L-4 -54L86 -14L4 40Z', '#6fce88', P('#3f8f63', '#c5f5bd', [7, 8], 5.5)) + line('M-62 -6L-4 -40L62 -12L4 26Z', 3.5, '#2f7a54') + shape(oval(0, -8, 20, 12), '#3f8f63', { w: 3.5, ink: '#2f7a54' }) + move(line('M6 -6C2 -11 -7 -9 -6 -4C-5 1 6 -1 6 4C6 9 -4 10 -7 5M0 -11V10', 3, '#dcffd0'), 0, -8, -12)
        + shape('M-40 -33L-18 -46L70 -6L70 14L46 30L46 10Z', '#f2b46a', P('#b87439', '#ffe0ae', [5, 8], 4.5)) + line('M46 10L70 -6', 4)
        + glint(-60, -34, 14)
    , 100, 100, 0, 1.0)),
    bag: () => sticker(move(
        shape('M-34 -30L-20 -70L24 -76L44 -30Z', '#6fce88', P('#3f8f63', '#c5f5bd', [6, 6], 5)) + shape('M-8 -28L6 -82L50 -70L38 -28Z', '#8fe3a2', P('#3f8f63', '#d8ffd6', [6, 6], 5)) + line('M-14 -60L14 -63M14 -68L40 -60', 4, '#2f7a54')
        + shape('M-82 0C-86 -26 -60 -36 0 -36C60 -36 86 -26 82 0L84 48C78 66 -78 66 -84 48Z', '#4c4f72', P('#303154', '#8a8fbd', [12, 13], 5.5))
        + shape('M-62 -28C-40 -44 40 -44 62 -28C40 -14 -40 -14 -62 -28Z', '#2a2742', { w: 4.5 }) + line('M-56 -28Q0 -42 56 -28', 4, '#ffc531')
        + shape('M-52 -18H-34V60H-52ZM34 -18H52V60H34Z', '#c9703c', P('#8b4527', '#f0a870', [4, 0], 4.5)) + line('M-43 -20C-46 -70 -4 -58 -2 -10M43 -20C46 -58 4 -52 2 -10', 15) + line('M-43 -20C-46 -70 -4 -58 -2 -10M43 -20C46 -58 4 -52 2 -10', 7, '#c9703c')
        + shape(oval(0, 24, 25), GOLD, P('#c97f1c', '#fff0a0', [5, 6], 5)) + word('$', 0, 26, 38, '#8a4a0e', 'none', 0)
    , 100, 106, 0, 1.02), GOLD),
    gem: () => sticker(move(
        shape('M-46 -54H46L82 -14L0 76L-82 -14Z', '#54d3e6', P('#2689b5', '#c8fbff', [9, 9], 5.5))
        + flat('M-46 -54L-34 -14L-82 -14Z', '#a6f2f7') + flat('M46 -54L34 -14L82 -14Z', '#2f9cc6') + flat('M-46 -54H0L-34 -14Z', '#d9ffff') + flat('M0 -54H46L34 -14Z', '#6fdeec') + flat('M0 -54L34 -14H-34Z', '#8bebf4') + flat('M-34 -14H34L0 76Z', '#48c4e0') + flat('M34 -14H82L0 76Z', '#1f78a5') + flat('M-82 -14H-34L0 76Z', '#7ae4ef')
        + line('M-82 -14H82M-46 -54L-34 -14L0 76L34 -14L46 -54M-34 -14L0 -54L34 -14', 3.5) + line('M-46 -54H46L82 -14L0 76L-82 -14Z', 5.5) + glint(-34, -34, 16) + glint(58, 26, 14)
    , 100, 96)),
    boss: () => sticker(move(head('sly', 'smirk', 'fedora'), 100, 118, 0, 0.64), '#c08bff'),
    raccoon: () => sticker(move(head('sly', 'smirk', 'fedora'), 100, 118, 0, 0.64)),
    ...Object.fromEntries([0, 2, 3, 5, 10].map(mult => [`heist-wild${mult || ''}`, () => {
        const [c, sh] = ({ 0: [GOLD, '#c97f1c'], 2: ['#63d471', '#2f9150'], 3: ['#4bb8f5', '#2373b8'], 5: ['#d678f0', '#8a3bab'], 10: ['#ff5a5f', '#a82447'] } as Record<number, [string, string]>)[mult]!
        return sticker(move(
            shape(star(0, 0, 86, 12, 0.84, -90), mult ? c : '#e8a63a', P(mult ? sh : '#a9611f', '#fff3c0', [8, 9], 5.5)) + shape(oval(0, 0, 64), '#4a3a62', { sh: '#2e2342', s: [-7, -8], w: 5 })
            + move(mask(), 0, -8, 0, 1.0) + ribbon('WILD', '#d8443a', '#982b36')
            + (mult ? move(shape(oval(0, 0, 33), c, P(sh, '#fff', [5, 6], 5.5)) + word(`×${mult}`, 0, 1, mult === 10 ? 27 : 34, '#fff', INK, 7), 54, -54) : ''), 100, 94), mult ? c : GOLD)
    }])),
    safe: () => sticker(move(
        shape(box(-68, -74, 136, 124, 12), '#8f7fc0', P('#5c4d8d', '#cdbff2', [13, 11], 5.5)) + shape(box(-52, -58, 104, 92, 7), '#a898d8', { sh: '#7363a6', s: [-6, -6], w: 5 })
        + shape(oval(2, -12, 31), '#5c4d8d', P('#3d3267', undefined, [5, 6], 5)) + shape(oval(2, -12, 20), GOLD, P('#c97f1c', '#fff0a0', [5, 5], 5)) + Array.from({ length: 8 }, (_, i) => { const a = i * Math.PI / 4; return line(`M${2 + Math.cos(a) * 25} ${-12 + Math.sin(a) * 25}L${2 + Math.cos(a) * 29} ${-12 + Math.sin(a) * 29}`, 3.5, '#fff1d6') }).join('') + line('M2 -12L12 -22', 5)
        + shape(box(-75, -48, 15, 24, 4), '#cfd8e4', P('#8792a8')) + shape(box(-75, 4, 15, 24, 4), '#cfd8e4', P('#8792a8'))
    , 102, 90) + move(ribbon('HEIST', '#ffc531', '#c97f1c', INK), 100, 78), '#c08bff'),
    bin: () => sticker(move(dumpster(), 100, 88) + move(ribbon('DIVE', '#7ee29a', '#3a9a63', INK), 100, 78), '#7ef0ae'),
    'can-closed': () => sticker(move(trashcan(), 100, 104, 0, 1.02)),
    dog: () => sticker(move(
        both2(shape('M42 -44C62 -72 88 -66 90 -40C92 -10 82 14 66 22C56 6 48 -16 42 -44Z', '#7a4a38', P('#4f2c29', '#a66c4e', [7, 7])))
        + shape('M0 -66C44 -68 70 -40 68 -4C68 14 78 22 76 42C72 70 36 80 0 80C-36 80 -72 70 -76 42C-78 22 -68 14 -68 -4C-70 -40 -44 -68 0 -66Z', '#c28a5c', P('#8b5a42', '#eabb88', [12, 9], 5.5))
        + flat('M-13 -64H13L18 -6H-18Z', CREAM)
        + shape('M0 4C22 0 34 14 52 16C66 24 62 52 40 54C22 56 10 46 0 38C-10 46 -22 56 -40 54C-62 52 -66 24 -52 16C-34 14 -22 0 0 4Z', CREAM, P('#cfae8c', '#fff', [6, 8], 5))
        + shape('M-30 52C-12 40 12 40 30 52C28 70 14 74 0 74C-14 74 -28 70 -30 52Z', '#6d1f2c', { sh: '#451320', s: [-3, -6], w: 5 }) + shape('M-26 50L-16 46L-20 62ZM26 50L16 46L20 62Z', '#fff', { w: 3.5 })
        + shape('M-19 6C-12 -4 12 -4 19 6C20 18 8 24 0 26C-8 24 -20 18 -19 6Z', '#2b1f2c', { li: '#6b5568', l: [2, 4], w: 4.5 })
        + both2(shape('M14 -20C22 -30 40 -32 50 -22C48 -8 24 -4 14 -20Z', '#fffbe8', { sh: '#e4c998', s: [0, -5], w: 4.5 }) + flat(oval(30, -18, 5.5, 7), INK) + line('M10 -30L52 -40', 9))
        + shape('M-66 64C-30 86 30 86 66 64L66 80C30 100 -30 100 -66 80Z', RED, P(RED_SH, '#ff7a63', [6, 6])) + [-36, 0, 36].map(x => shape(poly([x - 8, 80 - Math.abs(x) * 0.1], [x + 8, 80 - Math.abs(x) * 0.1], [x, 97 - Math.abs(x) * 0.1]), '#e9eef5', { w: 3.5 })).join('')
    , 100, 92), '#ff6a5a'),
    key: () => sticker(move(
        shape('M20 -13H82C88 -13 88 13 82 13H74V36H56V13H48V30H32V13H20Z', GOLD, P('#c97f1c', '#fff3a6', [4, 7], 5.5))
        + shape('M-40 -44C-14 -44 6 -26 8 0C6 26 -14 44 -40 44C-66 44 -86 26 -86 0C-86 -26 -66 -44 -40 -44ZM-40 -21C-54 -21 -62 -12 -62 0C-62 12 -54 21 -40 21C-26 21 -18 12 -18 0C-18 -12 -26 -21 -40 -21Z', GOLD, { ...P('#c97f1c', '#fff3a6', [6, 7], 5.5) }).replaceAll('<path d="M-40 -44C', '<path fill-rule="evenodd" clip-rule="evenodd" d="M-40 -44C')
        + shape(box(6, -19, 16, 38, 5), '#ffe07a', P('#d99524')) + glint(-70, -34, 17) + glint(66, -26, 12)
    , 102, 100, -36, 0.98), '#ffe14d'),
    double: () => sticker(move(shape(star(0, 0, 88, 11, 0.76, -90), '#ff7a3c', P('#c1402c', '#ffcf8e', [7, 8], 5.5)) + shape(star(0, 0, 62, 11, 0.8, -80), '#ffd34d', { sh: '#f29a2a', s: [5, 6], w: 4.5 }) + word('×2', 0, 2, 62, '#fff', INK, 13), 100, 100), '#ffe14d'),
    coins: () => sticker(move(['3', '3', '2', '3'].map((n, i) => move(inner(n), [-38, 40, 4, -2][i]!, [34, 36, -4, 46][i]!, [-12, 10, 4, 0][i]!, 0.52)).join(''), 100, 92))
}

/** What flies about: puffs, stars, drops. All in 200 × 200. */
export const bits: Record<string, () => string> = {
    'puff-0': () => sticker(shape('M-52 30C-86 30 -88 -14 -58 -20C-60 -58 -14 -70 4 -44C30 -66 68 -44 58 -12C88 -4 84 34 52 34C40 56 8 58 -2 40C-18 56 -46 50 -52 30Z', '#fffaf0', P('#dcc9c0', undefined, [9, 11], 5)).replace(/^/, '<g transform="translate(100 100)">').concat('</g>')),
    'puff-1': () => sticker(move(shape('M-40 26C-68 22 -64 -18 -38 -18C-36 -48 8 -54 18 -30C46 -36 60 -4 40 10C46 34 14 46 0 32C-10 44 -34 42 -40 26Z', '#fffaf0', P('#dcc9c0', undefined, [8, 9], 5)), 100, 100)),
    spark: () => sticker(flat(star(100, 100, 66, 4, 0.3), '#fff6c0')),
    glint: () => flat(star(100, 100, 96, 4, 0.16), '#fff'),
    drop: () => sticker(move(shape('M0 -50C14 -22 34 -4 34 18C34 40 18 52 0 52C-18 52 -34 40 -34 18C-34 -4 -14 -22 0 -50Z', '#ffbe2b', P('#dc8a17', '#fff0a0', [8, 8])), 100, 100)),
    bolt: () => flat('M20 100Q100 84 180 100Q100 116 20 100Z', '#fff'),
    note: () => sticker(move(shape(box(-52, -28, 104, 56, 5), '#7ee29a', P('#3a9a63', '#d0ffd8', [6, 7])) + line(oval(0, 0, 17), 5, '#2b7a4e') + line('M-36 -12v24M36 -12v24', 5, '#2b7a4e'), 100, 100, -12))
}

const TEALBG = '#1f5f6b'
const both2 = (s: string) => s + flip(s)

const METALS = { 1: ['#e08b4f', '#a4552f', '#ffc394', '#c06b38', '#7c3b22'], 2: ['#c9d6e6', '#8492b0', '#ffffff', '#a3b2cb', '#5b688a'], 3: ['#ffc531', '#d08318', '#fff3a6', '#eda71f', '#a2590f'] } as const

function disc(fill: string, sh: string, li: string, dish: string, deep: string, paw = true): string {
    // A thick coin: its edge shows at the bottom right.
    return shape(oval(6, 8, 78), sh, { w: 5.5, in: line(Array.from({ length: 12 }, (_, i) => { const a = (i * 11 - 22) * Math.PI / 180; return `M${6 + Math.cos(a) * 66} ${8 + Math.sin(a) * 66}L${6 + Math.cos(a) * 82} ${8 + Math.sin(a) * 82}` }).join(''), 4, deep) })
        + shape(oval(-3, -4, 75), fill, { sh, li, s: [7, 8], l: [6, 6], w: 5.5 }) + shape(oval(-3, -4, 56), dish, { sh: deep, s: [-6, -7], w: 0, li: fill, l: [-5, -5] }) + line(oval(-3, -4, 56), 3.5, deep)
        + (paw ? pawMark(-3, -6, 1.9, deep) : '') + flat('M-60 -30C-52 -52 -36 -64 -16 -68C-32 -56 -44 -42 -50 -24Z', '#fff', 0.85)
}
const inner = (n: string) => { const [a, b, c, d, e] = METALS[Number(n) as 1 | 2 | 3]; return disc(a, b, c, d, e) }
/** Loot coins carry a number, so they have no paw. */
const coin = (a: string, b: string, c: string, d: string, e: string) => sticker(move(disc(a, b, c, d, e, false), 98, 98))

function mask(): string {
    return shape('M-56 -8C-46 -34 -18 -30 0 -18C18 -30 46 -34 56 -8C58 18 30 30 12 14C6 8 -6 8 -12 14C-30 30 -58 18 -56 -8Z', '#241a2c', { li: '#6b5a78', l: [3, 4], w: 5 })
        + both2(shape('M10 0C20 -14 36 -14 46 -6C40 10 20 14 10 0Z', '#fffbe8', { sh: '#e4c998', s: [0, -4], w: 4 }) + flat(oval(27, -2, 4.6, 6), INK))
}

function trashcan(): string {
    return shape('M-54 -34L-44 72C-20 84 20 84 44 72L54 -34Z', '#93a6b5', P('#5f7185', '#cfdde6', [15, 6], 5.5)) + line('M-32 -22L-26 66M-10 -20L-8 72M14 -20L12 72M36 -22L29 66', 5, '#5f7185')
        + shape('M-62 -44C-20 -30 20 -30 62 -44L62 -30C20 -14 -20 -14 -62 -30Z', '#7b8ea0', P('#4d5d72', undefined, [6, 6]))
        + shape('M-68 -46C-64 -72 -30 -82 0 -82C30 -82 64 -72 68 -46C30 -30 -30 -30 -68 -46Z', '#b5c5d0', P('#7689a0', '#eef6fa', [12, 9], 5.5)) + shape('M-16 -80C-16 -98 16 -98 16 -80L8 -78C6 -88 -6 -88 -8 -78Z', '#7b8ea0', { w: 4.5 })
        + move(word('?', 0, 0, 52, CREAM, INK, 10), 0, 22)
}

function dumpster(): string {
    return shape('M-70 -8H70L60 58H-60Z', '#3fae74', P('#237052', '#8be8a8', [12, 8], 5.5)) + line('M-38 4l3 40M0 4v40M38 4l-3 40', 5, '#237052')
        + move(head('wide', 'smirk', 'none'), 2, -34, 0, 0.44) + shape('M-78 -18H78C82 -10 82 -2 78 4H-78C-82 -2 -82 -10 -78 -18Z', '#5fd08e', P('#2f8a60', '#b7ffc8', [5, 7], 5))
        + both2(shape('M22 -22C22 -32 46 -32 46 -22L44 -10H24Z', '#8d8079', P('#5d5257', undefined, [3, 4], 4.5)))
        + move(shape('M-78 -8L78 -8L70 8H-70Z', '#5fd08e', P('#2f8a60', '#b7ffc8', [4, 6], 5)) + shape(box(-18, -17, 36, 10, 4), '#2f8a60', { w: 4 }), -4, -84, -9)
}

/** The band across the bottom of a feature symbol. */
function ribbon(text: string, fill: string, sh: string, color = '#fff'): string {
    const w = text.length > 4 ? 88 : 78
    return shape(`M${-w} 62L${-w + 20} 46V88L${-w} 100L${-w + 9} 80Z`, sh, { w: 5 }) + shape(`M${w} 62L${w - 20} 46V88L${w} 100L${w - 9} 80Z`, sh, { w: 5 })
        + shape(`M${-w + 10} 46Q0 62 ${w - 10} 46V88Q0 106 ${-w + 10} 88Z`, fill, { sh, li: '#ffffff88', s: [0, 8], l: [0, 4], w: 5.5 }) + word(text, 0, 75, 42, color, color === INK ? 'none' : INK, 8, 5)
}

/** Lettering, set by build.ts out of the font file. */
export let word: (text: string, x: number, y: number, size: number, fill: string, stroke: string, w: number, arch?: number) => string = (text, x, y, size, fill, stroke, w) => `<text x="${x}" y="${y}" font-family="Lilita One" font-size="${size}" text-anchor="middle" dominant-baseline="central" fill="${fill}" stroke="${stroke}" stroke-width="${stroke === 'none' ? 0 : w}" paint-order="stroke" stroke-linejoin="round">${text}</text>`
