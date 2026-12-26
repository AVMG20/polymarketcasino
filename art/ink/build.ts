// `bun art/ink/build.ts [sheet…]`: draws every sheet and scene of the Trash Panda slots with Chrome's headless shell (CHROME=path
// to use another one) and writes them as WebP with cwebp, plus app/utils/slots/ink-atlas.json: where every piece is.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { contour, INK, move } from './kit'
import { FACE, frame, HEIST_TITLES, logoHeist, logoPaws, plate, print, TITLES } from './lettering'
import { body, head, lampArm, pawMark, sackArm, scarf, standing, tail, type Eyes, type Hat, type Mouth } from './raccoon'
import { alley, type LIGHTS } from './scene'
import { bits, symbols } from './symbols'

const root = join(import.meta.dir, '../..')
const chrome = process.env.CHROME ?? (() => {
    // Playwright's headless shell: a full Chrome sometimes never takes the picture.
    const [shell] = [...new Bun.Glob('chromium_headless_shell-*/*/*headless*shell*').scanSync(join(homedir(), 'Library/Caches/ms-playwright'))].sort().reverse()
    if (!shell) throw new Error('No headless Chrome found: set CHROME to chrome-headless-shell')
    return join(homedir(), 'Library/Caches/ms-playwright', shell)
})()
const atlasFile = join(root, 'app/utils/slots/ink-atlas.json')

/** A piece: its box in units (x, y is where the box starts in the drawing) and px per unit. */
interface Piece { name: string, x: number, y: number, w: number, h: number, k: number, svg: string }
type Sheet = Record<string, number[]>

const symbol = (name: string, as = name): Piece => ({ name: as, x: -10, y: -10, w: 220, h: 220, k: 1.15, svg: symbols[name]!() })
const bit = (name: string): Piece => ({ name, x: 0, y: 0, w: 200, h: 200, k: 0.6, svg: bits[name]!() })
const part = (name: string, x: number, y: number, w: number, h: number, svg: string, ink = 8): Piece => ({ name, x, y, w, h, k: 1.45, svg: contour(svg, [ink, INK]) })
const FACES: [string, Eyes, Mouth][] = [['sly', 'sly', 'smirk'], ['blink', 'shut', 'smirk'], ['joy', 'joy', 'open'], ['rich', 'coins', 'grin'], ['oh', 'wide', 'oh']]
const rig = (hat: Hat, outfit: 'stripes' | 'suit'): Piece[] => [
    part('tail', -330, -390, 390, 400, tail()),
    part('body', -140, -350, 280, 375, body(outfit)),
    part('lamp', -45, -50, 300, 160, lampArm(outfit)),
    ...(outfit === 'stripes' ? [part('swag', -200, -140, 265, 325, sackArm()), part('scarf', -110, -370, 280, 145, scarf())] : []),
    ...FACES.map(([name, eyes, mouth]) => part(`head-${name}`, -165, -195, 330, 320, head(eyes, mouth, hat)))
]
const whole = (name: string, w: number, h: number, k: number, svg: string): Piece => ({ name, x: 0, y: 0, w, h, k, svg })
const framed = (cols: number, rows: number, w: number, h: number, kind: 'wood' | 'steel') => {
    const f = frame(cols, rows, w, h, kind)
    return whole('frame', f.w, f.h, 1.7, f.svg)
}

const HEIST = ['fishbone:fish', 'banana', 'can', 'apple', 'pizza', 'donut', 'cash', 'bag', 'gem', 'boss', 'heist-wild:wild', 'heist-wild2:wild2', 'heist-wild3:wild3', 'heist-wild5:wild5', 'heist-wild10:wild10', 'safe', 'bin', 'can-closed', 'dog', 'key', 'double', 'coins', 'raccoon']
const PAWS = ['milk', 'sneaker', 'sock', 'cheese', 'popsicle', 'burger', 'watch', 'pearls', 'wild', 'torch', 'siren', 'coin-1', 'coin-2', 'coin-3', 'honey', 'royal', 'sack']
const SHEETS: Record<string, () => Piece[]> = {
    'stickypaws/symbols': () => [...PAWS.map(name => symbol(name)), ...([1, 2, 3] as const).map(tier => whole(`print-${tier}`, 100, 100, 2, print(tier))), ...Object.keys(bits).map(bit)],
    'stickypaws/raccoon': () => rig('beanie', 'stripes'),
    'stickypaws/letters': () => [whole('logo', 900, 440, 1.15, logoPaws()), whole('plate', 260, 150, 1.8, plate()), ...Object.entries(TITLES).map(([name, svg]) => whole(`title-${name}`, 1000, 260, 1.1, svg()))],
    'stickypaws/frame': () => [framed(6, 5, 100, 100, 'wood')],
    'trashpanda/symbols': () => HEIST.map((name) => { const [from, as] = name.split(':'); return symbol(from!, as) }).concat(Object.keys(bits).map(bit)),
    'trashpanda/raccoon': () => rig('fedora', 'suit'),
    'trashpanda/letters': () => [whole('logo', 900, 440, 1.15, logoHeist()), ...Object.entries(HEIST_TITLES).map(([name, svg]) => whole(`title-${name}`, 1000, 260, 1.1, svg()))],
    'trashpanda/frame': () => [framed(5, 4, 128, 128, 'steel')]
}
const SCENES: [string, 'wide' | 'tall', keyof typeof LIGHTS, 'paws' | 'heist'][] = (['wide', 'tall'] as const).flatMap((cut): typeof SCENES => [
    [`stickypaws/dusk-${cut}`, cut, 'dusk', 'paws'], [`stickypaws/night-${cut}`, cut, 'night', 'paws'], [`stickypaws/score-${cut}`, cut, 'gold', 'paws'],
    [`trashpanda/street-${cut}`, cut, 'heist', 'heist'], [`trashpanda/night-${cut}`, cut, 'gold', 'heist']
])

const thing = (name: string, x: number, y: number, turn: number, k: number) => move(symbols[name]!() + (name.startsWith('coin-') ? pawMark(95, 92, 1.9, name === 'coin-2' ? '#5b688a' : '#a2590f') : ''), x, y, turn, k)
/** Key art for the games list, in 1920 × 1080. */
const COVERS: Record<string, () => string> = {
    stickypaws: () => move(alley('wide', 'dusk', 'paws').svg, -180, -40, 0, 0.95)
        + move(standing('coins', 'grin', 'beanie', 'stripes'), 1380, 1290, 0, 1.62)
        + move(logoPaws(), 70, 60, -4, 1.02)
        + ([['coin-3', 60, 600, -14, 1.35], ['honey', 300, 640, 8, 1.7], ['sack', 610, 590, -4, 2.1], ['coin-2', 520, 860, 12, 1.1], ['coin-3', 950, 850, 20, 1.25], ['coin-3', 170, 880, 6, 1.0]] as const).map(([name, x, y, turn, k]) => thing(name, x, y, turn, k)).join(''),
    trashpanda: () => move(alley('wide', 'heist', 'heist').svg, -300, -40, 0, 0.95)
        + `<g transform="translate(560 1290) scale(-1.62 1.62)">${standing('sly', 'smirk', 'fedora', 'suit')}</g>`
        + move(logoHeist(), 900, 50, 3, 1.08)
        + ([['safe', 960, 560, -6, 1.9], ['heist-wild10', 1590, 540, 9, 1.6], ['bag', 1270, 590, 3, 2.1], ['coin-3', 1190, 890, -12, 1.0], ['coin-3', 1690, 860, 16, 1.1], ['cash', 890, 850, 10, 1.15]] as const).map(([name, x, y, turn, k]) => thing(name, x, y, turn, k)).join('')
}

const font = readFileSync(join(root, 'node_modules/@fontsource/lilita-one/files/lilita-one-latin-400-normal.woff2')).toString('base64')

function paint(name: string, w: number, h: number, svg: string, quality: number, to = `slots/${name}`, width = w) {
    const tmp = mkdtempSync(join(tmpdir(), 'ink-'))
    const page = join(tmp, 'page.html')
    const png = join(tmp, 'page.png')
    writeFileSync(page, `<style>@font-face{font-family:"${FACE}";src:url(data:font/woff2;base64,${font})}body{margin:0}svg{display:block}</style><svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${svg}</svg>`)
    Bun.spawnSync([chrome, '--headless', '--hide-scrollbars', '--default-background-color=00000000', `--window-size=${w},${h}`, `--screenshot=${png}`, `file://${page}`], { stderr: 'ignore' })
    const out = join(root, 'public', `${to}.webp`)
    mkdirSync(join(out, '..'), { recursive: true })
    const done = Bun.spawnSync(['cwebp', '-quiet', '-q', String(quality), '-alpha_q', '95', '-m', '6', '-sharp_yuv', '-resize', String(width), '0', png, '-o', out])
    if (done.exitCode) throw new Error(`${name}: ${done.stderr.toString()}`)
    rmSync(tmp, { recursive: true, force: true })
    console.log(`${name}  ${w} × ${h}  ${Math.round(Bun.file(out).size / 1024)} KB`)
}

const only = process.argv.slice(2)
const wanted = (name: string) => !only.length || only.some(o => name.includes(o))
const atlas: Record<string, Sheet> = await Bun.file(atlasFile).exists() ? await Bun.file(atlasFile).json() : {}

for (const [name, pieces] of Object.entries(SHEETS)) {
    if (!wanted(name)) continue
    // Shelves, the tallest first.
    const all = pieces().sort((a, b) => b.h * b.k - a.h * a.k)
    const width = Math.max(1000, Math.ceil(Math.max(...all.map(p => p.w * p.k)) + 4), Math.ceil(Math.sqrt(all.reduce((sum, p) => sum + p.w * p.k * p.h * p.k, 0)) * 1.18))
    let [x, y, shelf] = [2, 2, 0]
    const sheet: Sheet = {}
    let svg = ''
    let right = 0
    for (const p of all) {
        const [w, h] = [Math.ceil(p.w * p.k), Math.ceil(p.h * p.k)]
        if (x + w > width) [x, y, shelf] = [2, y + shelf + 2, 0]
        svg += `<svg x="${x}" y="${y}" width="${w}" height="${h}" viewBox="0 0 ${w / p.k} ${h / p.k}">${move(p.svg, -p.x, -p.y)}</svg>`
        // Place on the sheet, px per unit, and where the drawing's 0 0 is from the piece's corner.
        sheet[p.name] = [x, y, w, h, p.k, -p.x, -p.y]
        shelf = Math.max(shelf, h)
        x += w + 2
        right = Math.max(right, x)
    }
    atlas[name] = Object.fromEntries(Object.entries(sheet).sort(([a], [b]) => a.localeCompare(b)))
    paint(name, right, y + shelf + 2, svg, 88)
}
for (const [name, cut, light, theme] of SCENES) {
    if (!wanted(name)) continue
    const { w, h, svg } = alley(cut, light, theme)
    paint(name, w, h, svg, 80)
}
for (const [name, draw] of Object.entries(COVERS)) if (wanted(`cover/${name}`)) paint(`cover/${name}`, 1920, 1080, draw(), 86, `images/games/${name}`, 960)
writeFileSync(atlasFile, `${JSON.stringify(Object.fromEntries(Object.entries(atlas).sort(([a], [b]) => a.localeCompare(b))))}\n`)
