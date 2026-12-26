"""The World Tour's city dioramas (app/components/tycoon/WorldTour.vue): a 4 × 4 tile island per city with its landmark."""
import math, os, random, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *

SIDE = 4


def base(top, side, rim=None, water=None):
    """The island: a thick rounded block with a coloured top."""
    slab(rounded(0.05, 0.05, 3.9, 3.9, .5), 0, 16, plastic(side), .06, 5)
    slab(rounded(0.05, 0.05, 3.9, 3.9, .5), 14, 6, mat(top, .7), .05, 5)
    if rim:
        slab(rounded(0.0, 0.0, 4, 4, .52), 9, 4, gold() if rim == 'gold' else glow(rim, 1.6), .04, 4)


def rounded(x, y, w, d, r, steps=8):
    out = []
    for cx, cy, a0 in ((x + w - r, y + r, -90), (x + w - r, y + d - r, 0), (x + r, y + d - r, 90), (x + r, y + r, 180)):
        for i in range(steps + 1):
            a = math.radians(a0 + 90 * i / steps)
            out.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return out


Z = 20


def windows(x, y, z, w, d, h, color, cols, rows, rng, power=2.2, share=.7):
    """Lit windows on the two faces the viewer sees."""
    g = glow(color, power)
    dark = mat('#1a1730', .3)
    for c in range(cols):
        for r in range(rows):
            zz = z + h * (r + .5) / rows - h / rows * .28
            hh = h / rows * .56
            ww = w / cols * .56
            box(x + w * (c + .5) / cols - ww / 2, y + d - .01, zz, ww, .025, hh, g if rng.random() < share else dark, .008, 2)
            dd = d / cols * .56
            box(x + w - .015, y + d * (c + .5) / cols - dd / 2, zz, .025, dd, hh, g if rng.random() < share else dark, .008, 2)


def tower(x, y, w, d, h, color, win, cols, rows, rng, cap=None, share=.7):
    box(x, y, Z, w, d, h, lacquer(color), .04)
    windows(x, y, Z + 6, w, d, h - 12, win, cols, rows, rng, share=share)
    box(x - .03, y - .03, Z + h - 2, w + .06, d + .06, 5, cap or lacquer(lighten(color, .15)), .03)


def tree(x, y, s=1.0, leaf='#3fae5a'):
    cyl(x, y, Z, .05 * s, 14 * s, wood('#7a4a2f'))
    blob([(x, y, Z + 26 * s, .2 * s), (x + .1 * s, y + .06 * s, Z + 20 * s, .16 * s), (x - .1 * s, y + .04 * s, Z + 20 * s, .16 * s), (x, y, Z + 34 * s, .13 * s)], mat(leaf, .7))


def palm(x, y, s=1.0, lean=.12):
    pts = [(x + lean * t * t * s, y, Z + 52 * s * t) for t in (0, .3, .6, .85, 1)]
    tube(pts, .045 * s, wood('#a5713f'))
    tx, tz = x + lean * s, Z + 52 * s
    for i in range(8):
        a = i / 8 * math.tau + .2
        dx, dy = math.cos(a), math.sin(a)
        leaf = [(tx, y, tz), (tx + dx * .18 * s, y + dy * .18 * s, tz + 9 * s), (tx + dx * .36 * s, y + dy * .36 * s, tz + 4 * s), (tx + dx * .48 * s, y + dy * .48 * s, tz - 9 * s)]
        tube(leaf, .045 * s, mat('#3fb562' if i % 2 else '#2f9a50', .55))
    for a in (0, 2.1, 4.2):
        ball(tx + .06 * math.cos(a), y + .06 * math.sin(a), tz - 4 * s, .05 * s, wood('#6b4226'))


def lamp(x, y, color='#ffd98a', h=26):
    cyl(x, y, Z, .05, 3, dark_metal())
    cyl(x, y, Z, .022, h, dark_metal())
    ball(x, y, Z + h + 3, .07, glow(color, 4))


def polynux():
    rng = random.Random(4)
    base('#5c4a7d', '#3d2f5c', 'gold')
    # The boulevard, its stripes and the first casino.
    box(0.2, 2.75, Z - 1.5, 3.6, .75, 2.4, mat('#3a3350', .8), .03)
    for i in range(6):
        box(.4 + i * .58, 3.1, Z + .4, .3, .05, 1, glow('#ffe39a', 1), .01)
    tower(.3, .3, .8, .8, 78, '#6d4fc2', '#ffd98a', 3, 7, rng, gold())
    tower(2.75, .3, .85, .85, 60, '#8a4fb0', '#ffc86b', 3, 5, rng)
    tower(1.35, .15, .55, .55, 104, '#4f46a8', '#ffe6b0', 2, 10, rng, gold())
    cyl(1.62, .42, Z + 106, .03, 22, gold())
    ball(1.62, .42, Z + 130, .06, glow('#ff5fa2', 5))
    # The casino: a rounded hall with a marquee and a giant key.
    slab(rounded(.95, 1.2, 1.75, 1.15, .3), Z, 30, lacquer('#a23bd0'), .05, 5)
    slab(rounded(.85, 1.1, 1.95, 1.35, .35), Z + 28, 7, gold(), .04, 5)
    box(1.25, 2.3, Z, 1.15, .14, 22, mat('#2a1540', .3), .03)
    for i in range(4):
        box(1.33 + i * .26, 2.42, Z + 2, .18, .03, 16, glow('#ffd98a', 2.6), .01)
    box(1.05, 2.3, Z + 24, 1.55, .3, 7, lacquer('#ff3d8b'), .04)
    for i in range(12):
        ball(1.1 + i * .132, 2.62, Z + 27, .03, glow('#fff2c4', 5))
    # Sign: a star on a tower.
    cyl(1.82, 1.75, Z + 34, .1, 26, gold())
    pts = [(1.82 + (.36 if i % 2 == 0 else .16) * math.sin(i * math.pi / 5), Z + 82 + (.36 if i % 2 == 0 else .16) / PX * math.cos(i * math.pi / 5)) for i in range(10)]
    panel(pts, 1.8, .1, glow('#ffc93a', 1.5), .02)
    for x, y in ((.35, 2.4), (3.6, 2.4), (.5, 1.6), (3.45, 1.55)):
        tree(x, y, .8)
    for x in (.7, 2.0, 3.2):
        lamp(x, 3.68)
    # A cab.
    box(2.3, 2.92, Z + 3, .62, .34, 8, lacquer('#ffc93a'), .05)
    box(2.42, 2.95, Z + 10, .36, .28, 7, mat('#20304a', .1, coat=1), .05)
    for x in (2.42, 2.8):
        o = cyl(x, 3.27, Z, .07, 3, dark_metal())
        turn(o, x, 3.27, Z + 3, rx=90)


def neon():
    rng = random.Random(9)
    base('#1f2a4d', '#141a38', '#22d3ee')
    # Harbour water in front, a pier with a lantern boat.
    slab(rounded(.12, 2.55, 3.76, 1.32, .42), Z - 2, 3, mat('#0d5c86', .08, coat=1), .02)
    for i in range(7):
        box(.4 + i * .5, 2.7 + (i % 3) * .3, Z + .8, .3, .03, .6, glow('#4be3ff' if i % 2 else '#ff4fd8', 1.6), .005)
    tower(.25, .25, .75, .8, 96, '#1f2f66', '#4be3ff', 3, 9, rng, share=.8)
    tower(1.15, .2, .6, .6, 128, '#2a1f5c', '#ff6be0', 2, 12, rng, share=.75)
    tower(1.95, .3, .8, .7, 82, '#173a5c', '#7df5ff', 3, 7, rng, share=.8)
    tower(2.95, .25, .75, .85, 110, '#33225c', '#ffb03a', 3, 10, rng, share=.7)
    # Signs hung off the fronts.
    for x, y, z, h, c in ((.38, 1.08, 40, 44, '#ff4fd8'), (2.2, 1.02, 34, 40, '#ffe14f'), (3.2, 1.12, 52, 48, '#4be3ff')):
        box(x, y, Z + z, .2, .1, h, mat('#15102a', .3), .03)
        for k in range(4):
            box(x + .04, y + .09, Z + z + 4 + k * (h - 8) / 4, .12, .03, (h - 8) / 4 - 3, glow(c, 3.4), .01)
    # Pagoda gate.
    for x in (1.35, 2.45):
        cyl(x, 1.75, Z, .08, 44, lacquer('#d6214a'))
    for z, w in ((44, .75), (58, .55)):
        pts = [(1.9 - w - .15, z + 6), (1.9 - w, z), (1.9 + w, z), (1.9 + w + .15, z + 6), (1.9 + w * .75, z + 5), (1.9 - w * .75, z + 5)]
        panel([(a, Z + b) for a, b in pts], 1.92, .34, lacquer('#d6214a'), .02)
        box(1.9 - w * .8, 1.62, Z + z - 5, w * 1.6, .26, 4, gold(), .02)
    ball(1.9, 1.75, Z + 36, .15, glow('#ff7a3a', 3))
    # The dragon: a neon tube winding over the gate.
    pts = [(.5 + i * .1, 2.0, Z + 82 + 15 * math.sin(i * .72)) for i in range(28)]
    tube(pts, .075, glow('#39ffd0', 1.5))
    for i in range(2, 26, 3):
        x, _, z = pts[i]
        cyl(x, 2.0, z + 3, .05, 9, glow('#ff4fd8', 2), .005, top=.008)
    hx, hz = pts[-1][0] + .1, pts[-1][2] + 4
    box(hx - .14, 1.86, hz - 6, .42, .28, 15, glow('#39ffd0', 1.5), .08, 6)
    for dy in (1.9, 2.1):
        tube([(hx - .05, dy, hz + 8), (hx - .2, dy, hz + 17), (hx - .24, dy, hz + 25)], .03, glow('#ffd23f', 2.4))
        ball(hx + .1, dy + .03, hz + 7, .05, mat('#0d1230', .2))
    tube([(hx + .26, 2.1, hz), (hx + .4, 2.16, hz + 6), (hx + .5, 2.18, hz)], .02, glow('#ffd23f', 2.4))
    # A junk with a lit sail.
    slab([(1.0, 3.05), (2.1, 3.0), (2.4, 3.2), (2.1, 3.42), (1.0, 3.38)], Z + 1, 9, wood('#7a3b2a'), .04, 4)
    cyl(1.65, 3.2, Z + 9, .025, 46, wood())
    panel([(1.2, Z + 16), (2.1, Z + 16), (1.98, Z + 50), (1.4, Z + 54)], 3.24, .03, glow('#ff8a3a', 1.1), .01)
    for x in (.55, 3.35):
        lamp(x, 2.4, '#ff4fd8', 22)


def dunes():
    rng = random.Random(3)
    base('#e8b765', '#b9793b', 'gold')
    for x, y, r in ((.75, 3.25, .55), (3.35, 3.35, .4), (.45, 2.75, .35)):
        ball(x, y, Z, r, mat('#f0c67c', .9), .3)
    # Pyramids.
    for x, y, r, h, c in ((1.15, 1.2, 1.15, 92, '#f1bf62'), (2.75, .85, .85, 66, '#e2a548')):
        cyl(x, y, Z, r, h, mat(c, .75), .01, top=.02, verts=4)
        o = bpy.context.object
        o.rotation_euler.z = math.radians(45)
        cyl(x, y, Z + h * .8, r * .2, h * .2 + 2, gold(), .005, top=.015, verts=4)
        bpy.context.object.rotation_euler.z = math.radians(45)
    # The sphinx lying in front.
    s = mat('#eab04e', .55)
    before = set(bpy.data.objects)
    box(1.75, 2.35, Z, 1.5, .62, 17, s, .13, 8)
    box(1.65, 2.32, Z, .5, .2, 9, s, .07, 6)
    box(1.65, 2.8, Z, .5, .2, 9, s, .07, 6)
    box(1.95, 2.42, Z + 12, .5, .5, 26, s, .14, 8)
    box(1.85, 2.34, Z + 24, .64, .66, 22, lacquer('#1f6fb5'), .14, 8)
    for i in range(4):
        box(1.84, 2.33, Z + 26 + i * 4.6, .66, .68, 2, gold(), .02)
    box(1.93, 2.62, Z + 24, .42, .4, 19, mat('#f6c879', .5), .12, 8)
    for x in (2.03, 2.21):
        ball(x, 3.02, Z + 35, .035, mat('#2a1b30', .3))
    box(2.09, 3.0, Z + 18, .1, .06, 10, gold(), .02)
    for o in set(bpy.data.objects) - before:
        o.location += Vector((-.45, -.35, 0))
    # Strip hotels and a sign.
    tower(3.3, 1.45, .5, .5, 58, '#c2503a', '#ffe1a0', 2, 5, rng, gold())
    cyl(.55, 2.35, Z, .05, 60, gold())
    box(.2, 2.28, Z + 40, .75, .14, 30, lacquer('#d6214a'), .06)
    for i in range(3):
        ball(.36 + i * .21, 2.44, Z + 62, .06, glow('#ffe39a', 4))
        ball(.36 + i * .21, 2.44, Z + 48, .06, glow('#ffe39a', 4))
    palm(3.55, 2.55, .95)
    palm(.5, 1.85, .8, -.1)
    palm(.55, 3.45, .7)


def isla():
    base('#2bb7c9', '#1a7f9c', None)
    slab(rounded(.12, .12, 3.76, 3.76, .5), Z - 2, 3, mat('#35cfe0', .06, coat=1), .02)
    blob([(1.6, 1.7, Z - 8, 1.25), (2.5, 1.5, Z - 9, 1.0), (1.2, 2.5, Z - 10, .9), (2.4, 2.4, Z - 10, .85)], mat('#f6dc9c', .9))
    # The volcano and its glow.
    lathe(1.45, 1.2, Z + 2, [(1.0, 0), (.75, 22), (.5, 50), (.33, 74), (.26, 78), (.2, 74), (.02, 70)], mat('#6d8f4a', .85))
    lathe(1.45, 1.2, Z + 48, [(.56, 0), (.42, 14), (.34, 28), (.265, 33), (.2, 29), (.02, 25)], mat('#7a5a4a', .9))
    cyl(1.45, 1.2, Z + 72, .2, 5, glow('#ff7a2e', 5))
    blob([(1.45, 1.2, Z + 98, .22), (1.6, 1.15, Z + 110, .25), (1.42, 1.25, Z + 120, .2)], mat('#fff2ea', .9))
    # The tiki casino.
    for x, y in ((2.2, 1.75), (3.1, 1.75), (2.2, 2.45), (3.1, 2.45)):
        cyl(x, y, Z + 2, .05, 26, wood('#9a6236'))
    box(2.2, 1.75, Z + 4, .9, .7, 14, wood('#b9784a'), .04)
    cyl(2.65, 2.1, Z + 26, .85, 32, mat('#d9a441', .9), .02, top=.06, verts=20)
    cyl(2.65, 2.1, Z + 22, .9, 7, mat('#b9812f', .9), .02, top=.82, verts=20)
    # The tiki in front.
    box(1.35, 2.55, Z + 5, .42, .36, 42, wood('#8a4f2a'), .1, 6)
    for x in (1.42, 1.58):
        box(x, 2.88, Z + 26, .12, .06, 8, glow('#ffd23f', 2.5), .02)
    box(1.42, 2.88, Z + 8, .28, .06, 11, mat('#3a1f12', .6), .03)
    for i in range(4):
        box(1.44 + i * .065, 2.91, Z + 13, .045, .04, 5, mat('#fff4dc', .5), .01)
    for i, c in enumerate(('#ff5470', '#ffc93a', '#3fd25a')):
        cyl(1.42 + i * .14, 2.72, Z + 40, .05, 14 - abs(i - 1) * 4, mat(c, .5), .01, top=.02)
    palm(.7, 2.35, 1.1, .16)
    palm(3.35, 1.25, .95, .12)
    palm(1.05, 3.0, .8, -.14)
    # A flamingo float and a speedboat.
    torus(2.75, 3.4, Z + 5, .2, .07, plastic('#ff7ab8'))
    tube([(2.92, 3.4, Z + 6), (2.98, 3.4, Z + 18), (3.06, 3.4, Z + 20), (3.1, 3.4, Z + 15)], .035, plastic('#ff7ab8'))
    slab([(.35, 3.45), (1.05, 3.35), (1.25, 3.5), (1.05, 3.66), (.35, 3.62)], Z + 1, 8, lacquer('#fff7ea'), .04, 4)
    box(.5, 3.42, Z + 8, .3, .18, 5, lacquer('#ff5470'), .03)


def alps():
    rng = random.Random(8)
    base('#eaf4ff', '#7fa2cc', '#93c5fd')
    rock, snow = mat('#6b7fa6', .85), mat('#ffffff', .6)
    for x, y, r, h in ((1.15, .95, 1.1, 122), (2.6, .85, 1.0, 96), (1.95, .6, .8, 146)):
        cyl(x, y, Z, r, h, rock, .01, top=.03, verts=7)
        cyl(x, y, Z + h * .52, r * .5, h * .49, snow, .01, top=.02, verts=7)
    # The lodge: timber, lit windows, a heavy snow roof.
    box(1.35, 1.9, Z, 1.5, .85, 28, wood('#9a5a34'), .03)
    windows(1.35, 1.9, Z + 5, 1.5, .85, 20, '#ffcf7a', 4, 2, rng, 3, 1)
    panel([(1.2, Z + 26), (3.0, Z + 26), (2.1, Z + 62)], 2.72, .82, wood('#7a4326'), .02)
    for sx, x0, x1 in ((-1, 1.08, 2.1), (1, 3.12, 2.1)):
        panel([(x0, Z + 25), (x1, Z + 65), (x1, Z + 72), (x0, Z + 32)], 2.85, 1.05, snow, .03)
    box(2.45, 2.05, Z + 44, .16, .16, 26, mat('#8a5b4a', .8), .02)
    box(1.95, 2.72, Z + 34, .3, .05, 12, glow('#ffcf7a', 3), .02)
    # Cable car.
    for x, h in ((.35, 86), (3.7, 58)):
        cyl(x, 2.95, Z, .045, h, dark_metal())
        box(x - .16, 2.9, Z + h - 2, .32, .1, 4, dark_metal(), .01)
    tube([(.35, 2.95, Z + 84), (2.0, 2.95, Z + 64), (3.7, 2.95, Z + 56)], .012, dark_metal())
    box(1.35, 2.75, Z + 42, .5, .38, 20, lacquer('#e8294b'), .07, 6)
    box(1.4, 3.1, Z + 50, .4, .05, 8, glow('#fff0c0', 1.6), .02)
    cyl(1.6, 2.95, Z + 61, .02, 12, dark_metal())
    for x, y, s in ((.55, 2.05, 1.1), (.4, 3.4, .8), (3.45, 2.2, 1.15), (3.2, 3.4, .85), (.95, 2.45, .75), (2.5, 3.5, .65)):
        cyl(x, y, Z, .05 * s, 8 * s, wood('#6b4226'))
        for k in range(3):
            cyl(x, y, Z + (7 + k * 11) * s, (.3 - k * .075) * s, 17 * s, mat('#2f7d62', .8), .01, top=.02, verts=10)
            cyl(x, y, Z + (16 + k * 11) * s, (.17 - k * .045) * s, 8.6 * s, snow, .01, top=.015, verts=10)
    # A snowman.
    ball(1.85, 3.45, Z + 5, .16, snow)
    ball(1.85, 3.45, Z + 15, .11, snow)
    cyl(1.85, 3.45, Z + 19, .08, 6, mat('#2a2438', .4))


def orbit():
    base('#4b4a78', '#26254a', '#c084fc')
    # The ringed planet over the deck.
    ball(1.7, 1.3, Z + 92, .82, mat('#8b5cf6', .45, coat=.3))
    for z in (104, 88, 76):
        r = math.sqrt(.82 ** 2 - ((z - 92) * PX) ** 2)
        torus(1.7, 1.3, Z + z, r - .02, .035, mat('#b79bff' if z != 88 else '#ff9ad0', .5))
    ring = torus(0, 0, 0, 1.25, .07, gold())
    ring.scale.z = .25
    ring.location = at(1.7, 1.3, Z + 92)
    ring.rotation_euler = (math.radians(20), math.radians(-14), 0)
    ring2 = torus(0, 0, 0, 1.05, .035, glow('#ffe0a0', 1.6))
    ring2.scale.z = .3
    ring2.location = at(1.7, 1.3, Z + 92)
    ring2.rotation_euler = (math.radians(20), math.radians(-14), 0)
    # The station: domes, a dish, a landing pad.
    cyl(1.7, 1.4, Z, .5, 12, chrome(), top=.38)
    cyl(1.7, 1.4, Z + 12, .16, 26, glow('#c9a8ff', 2.4), top=.1)
    for x, y, r, c in ((2.95, 1.35, .6, '#7df5ff'), (.75, 2.35, .5, '#ffb0e4')):
        cyl(x, y, Z, r + .08, 9, chrome())
        ball(x, y, Z + 9, r, mat(c, .05, coat=1, alpha=.45))
        for k in range(3):
            box(x - .28 + k * .2, y - .1 + (k % 2) * .16, Z + 9, .13, .13, 10 + k * 4, glow(('#ffd23f', '#ff5fa2', '#4be3ff')[k], 2.4), .02)
    cyl(2.55, 2.95, Z, .72, 5, dark_metal())
    torus(2.55, 2.95, Z + 5.5, .58, .025, glow('#ffd23f', 4))
    # The rocket on the pad.
    lathe(2.55, 2.95, Z + 12, [(.02, 0), (.15, 0), (.2, 12), (.21, 28), (.17, 44), (.09, 56), (.0, 64)], lacquer('#fff7ea'))
    lathe(2.55, 2.95, Z + 12, [(.0, 63), (.095, 55), (.172, 43.4), (.176, 42), (.1, 42)], lacquer('#ff3d6e'))
    ball(2.55, 3.13, Z + 40, .07, glow('#7df5ff', 2.4))
    for a in (0.5, 2.6, 4.7):
        x, y = 2.55 + .2 * math.cos(a), 2.95 + .2 * math.sin(a)
        slab([(x, y - .03), (x + .16 * math.cos(a), y + .16 * math.sin(a) - .02), (x + .16 * math.cos(a), y + .16 * math.sin(a) + .02), (x, y + .03)], Z + 5, 18, lacquer('#ff3d6e'), .01)
    cyl(1.05, 3.4, Z, .05, 20, chrome())
    dish = cyl(1.05, 3.4, Z + 20, .06, 9, chrome(), top=.3)
    turn(dish, 1.05, 3.4, Z + 20, rx=35, ry=20)
    for i in range(14):
        a = i / 14 * math.tau
        ball(2 + 1.86 * math.cos(a) * (1 if abs(math.cos(a)) < .95 else .98), 2 + 1.86 * math.sin(a), Z + 2, .035, glow('#7df5ff' if i % 2 else '#ff9ad0', 5))


PIECES = {name: globals()[name] for name in ('polynux', 'neon', 'dunes', 'isla', 'alps', 'orbit')}

if __name__ == '__main__':
    names = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    for name in names or PIECES:
        reset()
        PIECES[name]()
        render('posters', name, SIDE, SIDE, 178)
