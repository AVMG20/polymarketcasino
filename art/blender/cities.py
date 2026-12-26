"""The six cities round the casino: `render.sh cities [names…]` (helpers in cities_kit.py)."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from cities_kit import *
from decor_kit import _nodes, _ramp
from lib import _add


def polynux():
    """The home town: a boulevard at dusk."""
    scene('#6a5a9a', .5, ((.6, .35, .9), '#ff9d72', 1.5, 12), ((-.5, .6, 1.2), '#7f8cff', .7, 40))
    r = random.Random(3)
    ground(paving('#51466f', '#3d3459', 1))
    asphalt, line, white = speckled('#2f2943', '#373050', 20, .5, .85), mat('#e8b75a', .8), mat('#c9bfe0', .8)
    walk = paving('#75679a', '#584c7a', .5)
    # The casino's own block: a pale pavement with a curb, a forecourt before the porch.
    plate(rounded(-2.4, -2.4, 26.8, 26.8, 1), GROUND, 1.6, walk)
    slab(rounded(16.4, 23, 5.2, 1.5, .2), GROUND + 1.6, .5, velvet('#a32542'), .02)
    for gx in (16.6, 21.2):
        hedge(gx - .2, 23.1, .5, 1.1)
    # Two streets in front, crossing at the corner; two narrow ones behind.
    road('x', 25.6, 30.8, -50, 60, asphalt, line, walk)
    road('y', 25.6, 30.8, -50, 60, asphalt, line, walk)
    patch(25.6, 25.6, 5.2, 5.2, GROUND + .4, asphalt)
    road('x', -7.4, -3.6, -50, 60, asphalt, line, walk)
    road('y', -7.4, -3.6, -50, 60, asphalt, line, walk)
    for x, y, w, d, ax in ((22.8, 25.9, 1.8, 4.6, 'x'), (31.6, 25.9, 1.8, 4.6, 'x'), (25.9, 22.8, 4.6, 1.8, 'y'), (25.9, 31.6, 4.6, 1.8, 'y')):
        zebra(x, y, w, d, 6, ax, white)
    # Neighbours behind, taller the further back.
    colors = ['#5a4a86', '#6b4b7c', '#46508c', '#7a4f73', '#3f4478', '#5d5798']
    k = 0
    for row, (off, lo, hi) in enumerate(((-13.4, 78, 130), (-20, 120, 210), (-27, 160, 260))):
        t = -29
        while t < 27:
            w = r.uniform(3.8, 6.2)
            for side in (0, 1):
                if side and t < -8:
                    continue
                h = r.uniform(lo, hi) * (1 if t < 15 else .8)
                gx, gy = (t, off) if side == 0 else (off, t)
                a, b = (w, 5.2) if side == 0 else (5.2, w)
                tower(gx, gy, a, b, h, colors[k % 6], seed=k, share=r.uniform(.3, .55))
                k += 1
            t += w + r.uniform(.5, 1.2)
    # A few low blocks across the streets in front: shops with awnings, seen from above.
    for gx, gy, w, d, h, c in ((33, -2, 6, 5, 46, '#5a4a86'), (33, 5, 6, 6, 60, '#7a4f73'), (33, 13.5, 6, 5, 44, '#46508c'), (-2, 33, 5, 6, 46, '#6b4b7c'), (5, 33, 6, 6, 58, '#46508c'), (13.5, 33, 5, 6, 44, '#5d5798'), (41, 6, 6, 9, 80, '#3f4478'), (6, 41, 9, 6, 84, '#5a4a86')):
        tower(gx, gy, w, d, h, c, seed=int(gx * 3 + gy), share=.5)
    sign('HOTEL', -11, 4, GROUND + 150, 20, '#ff5d8f', 'x')
    sign('CINEMA', 6, -8.1, GROUND + 60, 15, '#ffd23f')
    sign('DINER', 35.8, 10.9, GROUND + 62, 13, '#4fe3ff')
    sign('MOTEL', 9, 38.6, GROUND + 66, 14, '#ff9a4d')
    # A park on the front corner.
    slab(rounded(32.4, 32.4, 12, 12, 1), GROUND, 1.4, speckled('#2f5c4a', '#3a6d52', 5, .5, .95), .02)
    patch(37.4, 32.4, 1.8, 12, GROUND + 1.6, walk)
    lathe(38.3, 38.3, GROUND + 1.4, [(0, 0), (1.5, 0), (1.5, 5), (1.3, 6), (1.3, 4), (0, 4)], mat('#a79ac9', .6), 40)
    cyl(38.3, 38.3, GROUND + 5, 1.3, .6, watery('#3a86c8', '#a9dcff', 3, .3), 0)
    tr, lamp_, cars = [], [], []
    with proto(tr):
        tree('#3c8c56', '#69b264')
    with proto(lamp_):
        street_lamp()
    # At the kerb between the lamps, low enough to stay clear of the floor's edge.
    kerb = [i * 5.6 - 6 + k for i in range(6) for k in (1.8, 3.8) if -2 < i * 5.6 - 6 + k < 24]
    trees = [(t, 24.9, 0, r.uniform(.92, 1.04)) for t in kerb if not 15.4 < t < 22.6]
    trees += [(24.9, t, 90, r.uniform(.92, 1.04)) for t in kerb]
    trees += [(-1.7, 1 + i * 3.4, 0, 1.15) for i in range(7)] + [(1 + i * 3.4, -1.7, 0, 1.15) for i in range(7)]
    trees += [(33.6 + r.uniform(0, 10), 33.6 + r.uniform(0, 10), r.uniform(0, 360), r.uniform(1.3, 1.9)) for _ in range(12)]
    trees += [(31.8, t, 0, 1.3) for t in (1, 9, 17)] + [(t, 31.8, 0, 1.3) for t in (1, 9, 17)]
    place(tr, trees)
    lamps = [(i * 5.6 - 6, 25.1) for i in range(7)] + [(25.1, i * 5.6 - 6) for i in range(7)] + [(i * 5.6 - 4, 31.4) for i in range(9)] + [(31.4, i * 5.6 - 4) for i in range(9)] + [(-3, i * 6) for i in range(5)] + [(i * 6, -3) for i in range(5)]
    place(lamp_, [(x, y, 0, 1) for x, y in lamps])
    for x, y in lamps:
        lamp_light(x + .3, y + .3, GROUND + 52, '#ffc377', 60)
    for i, (c, taxi) in enumerate((('#ffc22e', True), ('#d8405a', False), ('#4fa8e8', False), ('#efe8ff', False))):
        p = []
        with proto(p):
            car(c, taxi)
        cars.append(p)
    # Parked cars only on the streets behind: the client drives its own along the front ones.
    spots = [(-5, 9, 90), (-6.2, 18, -90), (8, -6.2, 0), (17, -4.8, 180)]
    for i, (x, y, a) in enumerate(spots):
        place(cars[i % 4], [(x, y, a, 1.4)])
    shoot('polynux')


def neon():
    """Neon Harbour: wet quays under towers of signs."""
    scene('#3d448f', .7, ((.5, .4, 1), '#8f7dff', .7, 30), ((-.6, .5, 1), '#36d6ff', .4, 40))
    r = random.Random(11)
    # Wet concrete: dark, and shiny enough to hold the signs.
    def wet(nt):
        g = nt.nodes.new('ShaderNodeNewGeometry')
        n = nt.nodes.new('ShaderNodeTexNoise')
        n.inputs['Scale'].default_value = .35
        nt.links.new(g.outputs['Position'], n.inputs['Vector'])
        return _ramp(nt, n.outputs['Fac'], [(.35, '#2a2852'), (.6, '#39366a')])
    quay = _nodes(('wet',), wet, .16, .9)
    block = paving('#514c8a', '#332f63', 1.2)
    # The harbour basin lies in front on the left; land everywhere else.
    ground(sea('#1d2c74', '#6f93f0', .9, .36), z=GROUND - 16)
    plate([(-60, -60), (70, -60), (70, 70), (25.6, 70), (25.6, 25.6), (-60, 25.6)], GROUND - 26, 26, quay)
    for i in range(-8, 9):
        plain(i * 3, 25.3, GROUND, .5, .4, 5, mat('#ffc22e' if i % 2 else '#2a2140', .6))
    plate(rounded(-1.6, -1.6, 25.2, 25.2, .6), GROUND, 1.4, block)
    slab(rounded(16.4, 22.6, 5.2, 1.6, .2), GROUND + 1.4, .5, velvet('#a32542'), .02)
    # A pier from the porch, with bollards, and a street on the right.
    plank = [grained(c, scale=(1.2, 9, 9)) for c in ('#6d5a86', '#7a6694', '#625079')]
    for i in range(21):
        plain(17, 25.05 + i * .62, GROUND - 2, 4, .57, 3, plank[(i * 7) % 3])
    for x in (17.02, 20.98):
        tube([(x, 25, GROUND - 3), (x, 38, GROUND - 3)], .05, glow('#36e4ff', 2.2), smooth=False)
    for y in range(26, 38, 2):
        for x in (17.15, 20.85):
            cyl(x, y, GROUND - 16, .13, 24, mat('#3a2f5a', .5), 0, verts=12)
            ball(x, y, GROUND + 9, .1, glow('#36e4ff', 3))
    night_market()
    lamp_light(19, 24.4, GROUND + 40, '#ffb070', 70)
    road('y', 26.2, 30.6, -50, 70, mat('#17162e', .14, coat=1), glow('#ffcf5a', .9), None)
    # Towers with signs, close and tall behind.
    walls = ['#37376f', '#4a3074', '#2c4474', '#552f70', '#293867', '#413d80']
    words = [('RAMEN', '#ff4f6d'), ('ARCADE', '#36e4ff'), ('777', '#ffe14a'), ('KARAOKE', '#ff4fd8'), ('HOTEL', '#8a5bff'), ('BAR', '#ff9a4d'), ('LUCKY', '#4dffb8'), ('SUSHI', '#ff4f6d'), ('NOODLE', '#ffe14a'), ('24/7', '#36e4ff')]
    k = 0
    for off, lo, hi in ((-8.6, 90, 170), (-15, 150, 250), (-22, 200, 330)):
        t = -28
        while t < 26:
            w = r.uniform(3.2, 5.4)
            for side in (0, 1):
                if side and t < off + 6:
                    continue
                h = r.uniform(lo, hi) * (1 if t < 14 else .75)
                gx, gy = (t, off) if side == 0 else (off, t)
                a, b = (w, 5) if side == 0 else (5, w)
                tower(gx, gy, a, b, h, walls[k % 6], seed=k, share=(.3, .16, .24)[k % 3], lit='#8fe0ff', lit2='#ffb0dc', wu=.62, wz=15, power=.75)
                if off > -16 and k % 2 == 0:
                    word, col = words[(k // 2) % 10]
                    if side == 0:
                        sign(word, gx + w / 2, gy + 5.14, GROUND + h * r.uniform(.4, .62), 22, col, w=min(w - .9, len(word) * .5))
                    else:
                        sign(word, gx + 5.14, gy + w / 2, GROUND + h * r.uniform(.4, .62), 22, col, 'x', w=min(w - .9, len(word) * .5))
                if k % 3 == 1:
                    # A strip of light up the corner.
                    c = glow(('#36e4ff', '#ff4fd8', '#8a5bff')[k % 3], 2)
                    plain(gx + a - .04, gy + b - .04, GROUND, .1, .1, h, c)
                k += 1
            t += w + r.uniform(.3, .9)
    # Containers and a crane across the street on the right.
    boxes = ['#b83a5c', '#2f7fb0', '#d08a2e', '#3f8f78', '#6a4fb0']
    for i in range(26):
        col, row = i % 9, i // 9
        x, y = 33 + row * 3.4, -4 + col * 3.1 + (row % 2) * .8
        for z in range(r.randint(1, 3)):
            box(x, y, GROUND + z * 20, 2.6 if row % 2 else 2.8, 2.6, 19.4, mat(boxes[(i * 3 + z) % 5], .5, coat=.3), .03, 2)
    # Boats in the basin, their lamps on the water.
    def boat(cx, cy, k, hull, rz):
        with turned(cx, cy, rz=rz):
            rings = [[(cx + x * k, cy - w * k, GROUND - 16 + 13 * k), (cx + x * k, cy + w * k, GROUND - 16 + 13 * k), (cx + x * k, cy + w * .7 * k, GROUND - 18), (cx + x * k, cy - w * .7 * k, GROUND - 18)] for x, w in ((-1.6, .5), (-.8, .68), (.6, .66), (1.4, .4), (1.95, .06))]
            loft(rings, mat(hull, .4, coat=.5), 0)
            box(cx - 1.1 * k, cy - .38 * k, GROUND - 16 + 12 * k, 1.3 * k, .76 * k, 14 * k, mat('#d9d2f0', .5), .05, 2)
            box(cx - .5 * k, cy - .4 * k, GROUND - 16 + 18 * k, .74 * k, .8 * k, 5 * k, glow('#ffd58a', 1.6), .02, 2)
            limb((cx - .9 * k, cy, GROUND), (cx - .9 * k, cy, GROUND + 38 * k), .04, mat('#d9d2f0', .5), verts=8)
            ball(cx - .9 * k, cy, GROUND + 38 * k, .1, glow('#ff4f6d', 5))
    boat(3.4, 28.4, 1.35, '#c8456a', 2)
    boat(12.6, 28.2, 1.1, '#2f9ab0', -4)
    boat(-4, 35, 1.9, '#2f7fb0', 14)
    boat(12, 39, 1.3, '#d08a2e', -20)
    boat(23.2, 29.2, .95, '#3f9f88', 90)
    lam = []
    with proto(lam):
        street_lamp('#9ff0ff')
    spots = [(-1.2 + i * 4.7, 25) for i in range(6) if not 15 < -1.2 + i * 4.7 < 22] + [(25.4, i * 5 - 2) for i in range(6)] + [(31.2, i * 6 - 6) for i in range(9)] + [(-2.4, i * 5) for i in range(5)] + [(i * 5, -2.4) for i in range(5)]
    place(lam, [(x, y, 0, 1) for x, y in spots])
    for i, (x, y) in enumerate(spots):
        lamp_light(x + .3, y + .3, GROUND + 50, ('#59d8ff', '#ff6fd8')[i % 2], 46)
    shoot('neon')


def night_market():
    """Neon's front quay: food stalls under their signs, paper lanterns on a line, vending machines on the street side."""
    dark, pale = mat('#2a2348', .5), mat('#d9d2f0', .5)

    def stall(x, word, c, awning, k):
        # Counter, lit back wall, striped awning, the sign on top: 40 px in all, clear of the floor's edge.
        y = 23.75
        box(x, y, GROUND + 1.4, 2.3, .85, 11, mat(awning, .5, coat=.3), .03, 2)
        plain(x + .08, y + .06, GROUND + 12, 2.14, .1, 14, glow('#ffd9a0', 1.1))
        plain(x - .05, y + .7, GROUND + 12.4, 2.4, .28, 1.4, pale)
        for i in range(4):
            ball(x + .4 + i * .5, y + .84, GROUND + 15, .09, mat(('#ff7a5c', '#fff1d0', '#7fe0a0', '#ffd23f')[(i + k) % 4], .5), .7)
        for px_ in (x + .04, x + 2.26):
            limb((px_, y + .8, GROUND + 12), (px_, y + .8, GROUND + 28), .03, dark, verts=8)
        for i in range(6):
            w = 2.5 / 6
            mesh([(x - .1 + i * w, y - .02, GROUND + 32), (x - .1 + (i + 1) * w, y - .02, GROUND + 32), (x - .1 + (i + 1) * w, y + 1.05, GROUND + 26), (x - .1 + i * w, y + 1.05, GROUND + 26)], [(0, 1, 2, 3)], mat(awning if i % 2 else '#f4eeff', .6, emit=.06), smooth=False)
        sign(word, x + 1.15, y + .22, GROUND + 31, 10, c, w=1.95)
        lamp_light(x + 1.15, y + .9, GROUND + 22, '#ffc27a', 26)
        lamp_light(x + 1.15, y + 1.5, GROUND + 34, c, 22)
    for x, word, c, awning in ((1.2, 'NOODLES', '#36e4ff', '#d8405a'), (5.4, 'SUSHI', '#ff4fd8', '#2f8fc0'), (9.8, 'DUMPLINGS', '#ffe14a', '#7a4fd0')):
        stall(x, word, c, awning, int(x))
    # Stools, and a line of paper lanterns between posts at the water's edge.
    for x in (1.7, 2.6, 6, 6.8, 10.4, 11.3):
        cyl(x, 24.95, GROUND, .035, 7, dark, 0, verts=8)
        cyl(x, 24.95, GROUND + 7, .15, 1.8, mat('#ff6a5c', .5), .01, verts=20)
    posts = [-1.8, 3.9, 8.6, 13.6]
    for a, b in zip(posts, posts[1:]):
        pts = [(a + (b - a) * t, 25.25, GROUND + 40 - 11 * (1 - (2 * t - 1) ** 2)) for t in [i / 10 for i in range(11)]]
        tube(pts, .014, dark)
        for i in (2, 4, 6, 8):
            x, y, z = pts[i]
            ball(x, y, z - 5, .15, glow(('#ff7a4a', '#ffc04a')[i // 2 % 2], 1.5), 1.15)
    for x in posts:
        limb((x, 25.25, GROUND), (x, 25.25, GROUND + 41), .045, dark, verts=10)
    # The street side: vending machines humming against the pavement.
    for i, (y, c) in enumerate(((5, '#36e4ff'), (6.15, '#ff4fd8'), (15.4, '#ffe14a'), (16.55, '#4dffb8'))):
        box(23.6, y, GROUND + 1.4, .7, .95, 33, mat(('#3a6ad0', '#c03a8a', '#d06a2e', '#2f9a78')[i], .4, coat=.4), .04, 2)
        plain(24.3, y + .1, GROUND + 14, .03, .62, 17, glow(c, 1.3))
        for k in range(3):
            plain(24.33, y + .14, GROUND + 18.4 + k * 4.6, .02, .54, .8, dark)
        plain(24.3, y + .1, GROUND + 5, .03, .6, 4, dark)
        lamp_light(25.1, y + .5, GROUND + 20, c, 18)
    zebra(26.2, 10, 4.4, 2.2, 6, 'y', mat('#8f8ad0', .3, coat=.6, emit=.12))


def palm_tree(k=1.0, seed=0):
    """A street palm at the origin."""
    r = random.Random(seed)
    lean = r.uniform(-.25, .25)
    h = 74 * k
    pts = [(lean * (t * t), lean * .6 * t * t, h * t) for t in [i / 6 for i in range(7)]]
    for i, (a, b) in enumerate(zip(pts, pts[1:])):
        limb(a, b, .1 * k * (1 - i * .07), mat('#8a6038' if i % 2 else '#7a5230', .9), .085 * k * (1 - i * .07), verts=10)
    top = pts[-1]
    for i in range(9):
        leaf(top, i * 40 + r.uniform(-8, 8), .95 * k, 14 * k, r.uniform(26, 38) * k, .15 * k, mat(('#4d9a4a', '#3b8344', '#69b455')[i % 3], .7), fold=-.3, teeth=.25, steps=12, tip=.5)
    for i in range(3):
        ball(top[0] + .09 * math.cos(i * 2.1), top[1] + .09 * math.sin(i * 2.1), top[2] - 2, .075 * k, mat('#6b432c', .7))


def dunes():
    """Las Dunas: a strip in the desert at sunset."""
    scene('#7f74b0', .5, ((.75, -.1, .62), '#ffbe8a', 1.75, 6), ((-.5, .6, 1), '#a88fe0', .5, 40))
    r = random.Random(7)

    def dune(nt):
        g = nt.nodes.new('ShaderNodeNewGeometry')
        m = nt.nodes.new('ShaderNodeMapping')
        m.inputs['Rotation'].default_value = (0, 0, .5)
        nt.links.new(g.outputs['Position'], m.inputs['Vector'])
        w = nt.nodes.new('ShaderNodeTexWave')
        w.inputs['Scale'].default_value = .55
        w.inputs['Distortion'].default_value = 5
        w.inputs['Detail'].default_value = 2
        nt.links.new(m.outputs['Vector'], w.inputs['Vector'])
        return _ramp(nt, w.outputs['Fac'], [(0, '#a98768'), (.5, '#b99672'), (1, '#c6a47d')])
    sand = _nodes(('dune',), dune, .95, 0)
    ground(sand)
    walk = paving('#b8a090', '#94807a', .5)
    plate(rounded(-1.8, -1.8, 25.6, 25.6, .8), GROUND, 1.6, walk)
    slab(rounded(16.4, 23, 5.2, 1.6, .2), GROUND + 1.6, .5, velvet('#a32542'), .02)
    asphalt, line = speckled('#4a3a52', '#54425a', 20, .5, .9), mat('#ffc75a', .8)
    road('x', 26, 30.6, -50, 70, asphalt, line, None)
    road('y', 26, 30.6, -50, 70, asphalt, line, None)
    patch(26, 26, 4.6, 4.6, GROUND + .4, asphalt)
    # Pyramids on the horizon, stepped courses catching the low sun.
    def pyramid(cx, cy, half, h, n=13):
        c = ('#d8b480', '#c9a472')
        for i in range(n):
            k = half * (1 - i / n)
            plain(cx - k, cy - k, GROUND + h * i / n, 2 * k, 2 * k, h / n + .4, mat(c[i % 2], .9))
        mesh([(cx - half / n * .9, cy - half / n * .9, GROUND + h), (cx + half / n * .9, cy - half / n * .9, GROUND + h), (cx + half / n * .9, cy + half / n * .9, GROUND + h), (cx - half / n * .9, cy + half / n * .9, GROUND + h), (cx, cy, GROUND + h + h / n)], [(0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4)], glow('#ffd36a', 1.4), smooth=False)
    pyramid(-13, -11, 8.5, 260, 16)
    pyramid(4.5, -17, 5.4, 170)
    pyramid(-18, 6, 5, 150)
    # The golden sphinx on its plinth, low motels with signs across the road.
    from decor_trophies import sphinx
    with moved(-9.6, 12.6, GROUND, 3):
        sphinx()
    def motel(gx, gy, w, d, h, c, word, col, face):
        tower(gx, gy, w, d, h, c, seed=int(gx + gy), share=.6, lit='#ffd58a', lit2='#ffb867', crown=False, wz=18)
        sign(word, gx + w / 2 if face == 'y' else gx + w, gy + d if face == 'y' else gy + d / 2, GROUND + h + 6, 15, col, face)
    motel(32.6, -3, 5, 9, 30, '#c97a62', 'OASIS', '#4fffc8', 'x')
    motel(32.6, 9, 5, 8, 34, '#b8688a', 'STARDUST', '#ff5da8', 'x')
    motel(-3, 32.6, 9, 5, 30, '#b8688a', 'MIRAGE', '#ffd23f', 'y')
    motel(8.6, 32.6, 8, 5, 34, '#c97a62', 'CAMELOT', '#5ad8ff', 'y')
    # An oasis on the front corner.
    slab(disc(37, 37, 4.6), GROUND, .6, speckled('#6f8a4a', '#829c55', 6, .5, .95), .02)
    slab(disc(37, 37, 3.1), GROUND, 1, watery('#2f9aa8', '#c6fff0', 2, .15), .01)
    palms = []
    for i in range(3):
        p = []
        with proto(p):
            palm_tree(1, i)
        palms.append(p)
    front = [(-1.2 + i * 3.1, 25) for i in range(9) if not 15.6 < -1.2 + i * 3.1 < 22.4] + [(25, -1.2 + i * 3.1) for i in range(9)]
    spots = [(31.6, i * 5.4 - 5) for i in range(7)] + [(i * 5.4 - 5, 31.6) for i in range(7)] + [(-2.8, 1.5 + i * 6) for i in range(4)] + [(1.5 + i * 6, -2.8) for i in range(4)]
    spots += [(37 + math.cos(a) * 3.9, 37 + math.sin(a) * 3.9) for a in (0.2, 1.1, 2.2, 3.1, 4, 5.2)]
    for i, (x, y) in enumerate(spots):
        place(palms[i % 3], [(x, y, i * 47, r.uniform(.85, 1.15))])
    # The row under the floor's edge is younger: their crowns stay clear of it.
    for i, (x, y) in enumerate(front):
        place(palms[i % 3], [(x, y, i * 47, r.uniform(.7, .78))])
    cactus = []
    with proto(cactus):
        g = speckled('#4a7a4c', '#5d8f58', 12, .5, .9)
        limb((0, 0, 0), (0, 0, 40), .16, g, .14, verts=14)
        ball(0, 0, 40, .14, g)
        for d, z in ((1, 14), (-1, 20)):
            limb((0, 0, z), (d * .36, 0, z), .09, g, verts=12)
            ball(d * .36, 0, z, .09, g)
            limb((d * .36, 0, z), (d * .36, 0, z + 15), .09, g, verts=12)
            ball(d * .36, 0, z + 15, .09, g)
    place(cactus, [(r.uniform(-12, -5), r.uniform(-4, 28), r.uniform(0, 360), r.uniform(.8, 1.3)) for _ in range(9)] + [(r.uniform(-4, 24), r.uniform(-9, -5), r.uniform(0, 360), r.uniform(.8, 1.3)) for _ in range(9)] + [(r.uniform(39, 46), r.uniform(0, 30), 30, 1) for _ in range(5)] + [(r.uniform(0, 28), r.uniform(39, 46), 80, 1) for _ in range(5)])
    rock = []
    with proto(rock):
        boulder('#8f7466', '#a68a76')
    place(rock, [(r.uniform(-16, -4), r.uniform(-14, 30), r.uniform(0, 360), r.uniform(.6, 1.6)) for _ in range(14)] + [(r.uniform(0, 26), r.uniform(-16, -4), r.uniform(0, 360), r.uniform(.6, 1.6)) for _ in range(10)])
    lam = []
    with proto(lam):
        street_lamp('#ffd890', 48)
    row = [i * 6.2 + .35 for i in range(4)]
    pts = [(25.4, t) for t in row] + [(t, 25.4) for t in row[:3]] + [(-2.6, 4 + i * 6) for i in range(4)] + [(4 + i * 6, -2.6) for i in range(4)]
    place(lam, [(x, y, 0, 1) for x, y in pts])
    for x, y in pts:
        lamp_light(x + .3, y + .3, GROUND + 42, '#ffc377', 34)
    for x, y, a, c in ((36.2, 7.4, 180, '#5ac8c0'), (7.2, 36.2, -90, '#e0483a')):
        p = []
        with proto(p):
            car(c)
        place(p, [(x, y, a, 1.4)])
    shoot('dunes')


def coast(cx, cy, r, wobble, seed, n=120):
    """A wobbly island outline."""
    q = random.Random(seed)
    ph = [q.uniform(0, 6.28) for _ in range(5)]
    out = []
    for i in range(n):
        a = i / n * math.tau
        k = 1 + wobble * sum(math.sin(a * (j + 2) + ph[j]) / (j + 1.4) for j in range(5))
        # Square-ish, to follow the casino's block.
        s = 1 / max(abs(math.cos(a)), abs(math.sin(a))) ** .72
        out.append((cx + math.cos(a) * r * k * s, cy + math.sin(a) * r * k * s))
    return out


def isla():
    """Isla Fortuna: a small island at nightfall, the lagoon still glowing."""
    scene('#7fa6c8', .62, ((.6, .2, .9), '#ffd9b8', 2.0, 14), ((-.5, .6, 1.2), '#8fd0ff', .7, 40))
    r = random.Random(5)
    c = 11
    ground(sea('#0f6f90', '#7fd8e0', .8, .24), z=GROUND - 14)
    shallow = lambda k, col, l, z, s: flat(coast(c, c, k, .05, 2), GROUND + z, sea(col, l, s, .42))
    shallow(23.5, '#178aa2', '#a0ece8', -13.6, .95)
    shallow(20.5, '#22a4ae', '#c0f8f0', -13.2, 1.1)
    shallow(18.2, '#3cbcb8', '#e8fff6', -12.8, 1.3)
    foam = mat('#eafffb', .7, emit=.12)
    flat(coast(c, c, 16.95, .05, 2), GROUND - 12.4, foam)
    sand = speckled('#f4d9a4', '#e8c78e', 3, .5, .95)
    slab(coast(c, c, 16.6, .05, 2), GROUND - 16, 9, speckled('#e0bd86', '#d2ac76', 3, .5, .95), .25, 4)
    slab(coast(c, c, 16.1, .05, 2), GROUND - 10, 10, sand, .4, 5)
    # Grass inland, in patches.
    grass = speckled('#4a9a54', '#5cb060', 4, .5, .95)
    slab(coast(c, c, 14.1, .045, 6), GROUND - 2, 3, grass, .12, 3)
    walk = paving('#d9b98f', '#b8946e', .5)
    plate(rounded(-1.3, -1.3, 24.6, 24.6, .8), GROUND, 1.8, walk)
    slab(rounded(16.6, 23, 4.8, 3.2, .2), GROUND, 1.6, walk, .02)
    # A pier from the porch into the lagoon, a sailing boat and a rowing boat at its end.
    deck = grained('#a5764a', scale=(9, 1.2, 9))
    for i in range(22):
        box(17.2, 25.6 + i * .56, GROUND - 1, 3.6, .5, 2, deck, .02, 2)
    for y in range(27, 38, 3):
        for x in (17.2, 20.8):
            cyl(x, y, GROUND - 16, .16, 26, mat('#7a5230', .8), .02, verts=14)
            ball(x, y, GROUND + 12, .12, glow('#ffd58a', 4))
    for y in (28, 33):
        lamp_light(19, y, GROUND + 18, '#ffc377', 30)

    def boat(cx, cy, k, hull, rz, sail=None):
        z = GROUND - 15
        with turned(cx, cy, rz=rz):
            rings = [[(cx + x * k, cy - w * k, z + 9 * k), (cx + x * k, cy + w * k, z + 9 * k), (cx + x * k, cy + w * .6 * k, z - 1), (cx + x * k, cy - w * .6 * k, z - 1)] for x, w in ((-1.3, .34), (-.7, .52), (.4, .5), (1.1, .3), (1.55, .03))]
            loft(rings, mat(hull, .4, coat=.5), 0)
            if sail:
                limb((cx, cy, z), (cx, cy, z + 82 * k), .05, mat('#f2e2c4', .6), verts=10)
                mesh([(cx - .06, cy, z + 14 * k), (cx - 1.2 * k, cy + .1, z + 16 * k), (cx - .06, cy, z + 78 * k)], [(0, 1, 2)], mat(sail, .8), smooth=False)
                mesh([(cx + .06, cy, z + 16 * k), (cx + 1.3 * k, cy + .08, z + 15 * k), (cx + .06, cy, z + 68 * k)], [(0, 1, 2)], mat('#ffffff', .8), smooth=False)
    boat(24.5, 36, 1.5, '#ffffff', 40, '#ff7a5c')
    boat(15.6, 35, 1, '#e0483a', 80)
    boat(-13, 30, 1.7, '#2f7fb0', 20, '#ffd23f')
    boat(39, 6, 1.6, '#ffffff', -50, '#8fd8ff')
    # Huts on stilts out over the water, and a little hill with a waterfall behind.
    def hut(cx, cy, rz, k=1.0):
        with turned(cx, cy, rz=rz), moved(cx, cy, 0, k):
            z = GROUND / k
            for x in (-1, 1):
                for y in (-1, 1):
                    limb((x, y, z - 15), (x, y, z + 4), .09, mat('#7a5230', .8), verts=10)
            box(-1.5, -1.5, z + 3, 3, 3, 2.4, deck, .03, 2)
            box(-1.05, -1.05, z + 5, 2.1, 2.1, 26, grained('#c08a55', scale=(1.2, 1.2, 9)), .04, 2)
            box(-.3, 1.0, z + 6, .6, .1, 18, glow('#ffd58a', 1.5), .02, 2)
            box(1.0, -.4, z + 14, .1, .8, 9, glow('#ffd58a', 1.5), .02, 2)
            for i in range(4):
                # Four layers of thatch, each a little cone over the next.
                cyl(0, 0, z + 27 + i * 10, 2.05 - i * .47, 17, mat(('#b98f4c', '#c79c56', '#d3aa62', '#ddb870')[i], .95), 0, top=1.15 - i * .36 if i < 3 else .02, verts=10)
            ball(0, 0, z + 74, .16, mat('#7a5230', .8))
    hut(-13, 2, 90)
    hut(-13.6, 9.6, 90, .9)
    hut(1, -12.6, 0)
    hut(8.8, -13.4, 0, .9)
    hut(37, 17, -40, .95)
    # Palms, ferns, rocks and torches.
    palms = []
    for i in range(3):
        p = []
        with proto(p):
            palm_tree(1, i + 4)
        palms.append(p)
    spots = [(-2.4 - r.uniform(0, 2.2), 1 + i * 2.5) for i in range(9)] + [(1 + i * 2.5, -2.4 - r.uniform(0, 2.2)) for i in range(9)]
    spots += [(24.6 + r.uniform(0, 1.2), 1 + i * 3.4) for i in range(7)] + [(-.6 + i * 3.4, 24.6 + r.uniform(0, 1.2)) for i in range(5)] + [(24.4, 24.4), (-3, -3), (-4.6, -1.8), (-1.8, -4.6), (25.8, -2.6), (-3, 25)]
    for i, (x, y) in enumerate(spots):
        front = x > 23 or y > 23
        place(palms[i % 3], [(x, y, i * 61, r.uniform(.62, .78) if front else r.uniform(1.0, 1.5))])
    fern = []
    with proto(fern):
        for i in range(8):
            leaf((0, 0, 0), i * 45, .5, 12, 10, .1, mat(('#3f8f4a', '#5cb060')[i % 2], .8), steps=8)
    place(fern, [(-1.9 - r.uniform(0, 3), r.uniform(-2, 24), r.uniform(0, 360), r.uniform(.8, 1.4)) for _ in range(20)] + [(r.uniform(-2, 24), -1.9 - r.uniform(0, 3), r.uniform(0, 360), r.uniform(.8, 1.4)) for _ in range(20)] + [(24.2 + r.uniform(0, 1.6), r.uniform(0, 24), 0, 1) for _ in range(12)] + [(r.uniform(0, 15), 24.2 + r.uniform(0, 1.6), 0, 1) for _ in range(10)])
    rock = []
    with proto(rock):
        boulder('#7d7488', '#94899c')
    place(rock, [(c + math.cos(a) * d, c + math.sin(a) * d, r.uniform(0, 360), r.uniform(.8, 1.9)) for a, d in ((.4, 20), (2.2, 22), (3.3, 19), (3.7, 21), (4.4, 20), (5.1, 21), (5.8, 19), (2.7, 20))])
    torch = []
    with proto(torch):
        limb((0, 0, 0), (0, 0, 24), .06, mat('#7a5230', .8), verts=10)
        lathe(0, 0, 24, [(0, 0), (.12, 0), (.15, 4), (0, 4)], mat('#4a3040', .7), 12)
        lathe(0, 0, 27, [(0, 0), (.1, 3), (.06, 8), (0, 12)], glow('#ffb03a', 4), 12)
    pts = [(23.9, i * 4.6 + 1) for i in range(5)] + [(i * 4.6 + 1, 23.9) for i in range(4)] + [(-1.6, i * 5 + 1) for i in range(5)] + [(i * 5 + 1, -1.6) for i in range(5)]
    place(torch, [(x, y, 0, 1) for x, y in pts])
    for x, y in pts:
        lamp_light(x, y, GROUND + 34, '#ffa94d', 34)
    shoot('isla', quality=62)


def pine(k=1.0, seed=0):
    """A snowy fir at the origin."""
    r = random.Random(seed)
    limb((0, 0, 0), (0, 0, 14 * k), .09 * k, mat('#4a3540', .9), verts=8)
    n = 4
    for i in range(n):
        z = (8 + i * 17) * k
        rad = (.72 - i * .15) * k
        cyl(0, 0, z, rad, 26 * k, speckled('#2b5f6b', '#356f78', 9, .5, .95), 0, top=.03, verts=9)
        cyl(0, 0, z + 9 * k, rad * .7, 18 * k, mat('#e4eeff', .8), 0, top=.02, verts=9)


def alps():
    """Frostpeak: a village in the snow, late at night."""
    scene('#4a5fa8', .5, ((.55, .3, .9), '#a9c4ff', 1.0, 20), ((-.5, .6, 1.2), '#63e6c8', .3, 40))
    r = random.Random(9)
    snow = speckled('#9fb4e0', '#aebfe8', 1.2, .5, .9)
    soft = mat('#b8c8ee', .9)
    ground(snow)
    # Drifts, a cleared square round the casino, a road with ploughed banks.
    for x, y, a, b, h, rz in ((-9, 12, 5, 3, 14, 20), (10, -9, 5, 3, 14, 70), (39, 20, 6, 3, 14, 60), (18, 40, 6, 3, 14, 0), (-8, 30, 5, 3, 12, 10), (36, -5, 5, 3, 12, 80), (42, 36, 7, 4, 18, 40)):
        bpy.ops.mesh.primitive_uv_sphere_add(radius=1, segments=40, ring_count=20, location=at(x, y, GROUND - 2), rotation=(0, 0, math.radians(rz)))
        o = bpy.context.object
        o.scale = (a, b, h * PX)
        _add(soft, 0, 0)
    walk = paving('#7a83b8', '#5f689c', .5)
    plate(rounded(-1.6, -1.6, 25.2, 25.2, .8), GROUND, 1.8, walk)
    slab(rounded(16.4, 23, 5.2, 1.6, .2), GROUND + 1.8, .5, velvet('#a32542'), .02)
    lane = speckled('#6a74a6', '#7a84b4', 4, .5, .95)
    road('x', 26, 29.6, -50, 70, lane, mat('#8a94c0', .9), None, 900)
    road('y', 26, 29.6, -50, 70, lane, mat('#8a94c0', .9), None, 900)
    for a in (25.6, 29.7):
        for seg in ((-20, 24.6), (31, 46)):
            limb((seg[0], a, GROUND), (seg[1], a, GROUND), .22, soft, verts=12)
            limb((a, seg[0], GROUND), (a, seg[1], GROUND), .22, soft, verts=12)
    # Mountains behind: faceted, snow on their shoulders.
    def mountain(cx, cy, rad, h, seed):
        q = random.Random(seed)
        n = 10
        turn_ = q.uniform(0, 1)
        ridge = [q.uniform(.82, 1.16) for _ in range(n)]
        ring = lambda k, z: [(cx + math.cos((i + turn_) / n * math.tau) * rad * k * (1 + (ridge[i] - 1) * (1.2 - k * .4)), cy + math.sin((i + turn_) / n * math.tau) * rad * k * (1 + (ridge[i] - 1) * (1.2 - k * .4)), GROUND - 4 + z * (1 + (ridge[i] - 1) * .35)) for i in range(n)]
        rings = [ring(1, 0), ring(.7, h * .26), ring(.44, h * .56), ring(.2, h * .84)]
        rock_ = [mat(c, .95) for c in ('#5c6aa8', '#6371b0', '#56639f')]
        white = [mat(c, .85) for c in ('#b9c9f0', '#adbee8', '#c6d4f6')]
        for a in range(3):
            for i in range(n):
                j = (i + 1) % n
                bare = a == 0 or (a == 1 and i % 2)
                mesh([rings[a][i], rings[a][j], rings[a + 1][j], rings[a + 1][i]], [(0, 1, 2), (0, 2, 3)], (rock_ if bare else white)[(i + a) % 3], smooth=False)
        mesh(rings[3] + [(cx, cy, GROUND + h)], [(i, (i + 1) % n, n) for i in range(n)], white[2], smooth=False)
    for x, y, a, h, s in ((-15.5, -15.5, 6.4, 190, 1), (-7, -19, 5.4, 150, 2), (3.6, -19.6, 5, 130, 3), (-19, -7, 5.4, 150, 4), (14, -18.4, 4.6, 110, 5), (-19.6, 3.6, 5, 130, 6), (-18.4, 14, 4.6, 110, 7)):
        mountain(x, y, a, h, s)
    # Chalets: timber, thick snow on the roof, warm windows.
    timber = ['#7a4a38', '#8a5540', '#6b3f34']

    def chalet(gx, gy, rz, k=1.0, c=0):
        with turned(gx, gy, rz=rz), moved(gx, gy, 0, k):
            z = GROUND / k
            w = facade(timber[c % 3], '#ffd58a', '#ffbf66', 1.0, 20, .8, 1.6, c)
            box(-1.7, -1.4, z, 3.4, 2.8, 5, mat('#6d7296', .9), .04, 2)
            plain(-1.6, -1.3, z + 5, 3.2, 2.6, 34, w)
            verts = [(-1.6, -1.3, z + 39), (1.6, -1.3, z + 39), (1.6, 1.3, z + 39), (-1.6, 1.3, z + 39), (-1.6, 0, z + 66), (1.6, 0, z + 66)]
            mesh(verts, [(0, 3, 4), (1, 2, 5), (0, 1, 2, 3), (0, 1, 5, 4), (3, 2, 5, 4)], mat(timber[c % 3], .8), smooth=False)
            for s in (-1, 1):
                o = mesh([(-2.05, s * 1.85, z + 32), (2.05, s * 1.85, z + 32), (2.05, 0, z + 71), (-2.05, 0, z + 71)], [(0, 1, 2, 3)], soft, smooth=False)
                sol = o.modifiers.new('solid', 'SOLIDIFY')
                sol.thickness = .22
                sol.offset = 1 if s < 0 else -1
                bv = o.modifiers.new('bevel', 'BEVEL')
                bv.width = .08
                bv.segments = 3
            box(.6, -.8, z + 50, .5, .5, 28, mat('#7a6f86', .9), .02, 2)
            box(.55, -.85, z + 77, .6, .6, 4, soft, .05, 3)
            box(-1.8, 1.3, z + 20, 3.6, .55, 1.6, mat(timber[(c + 1) % 3], .8), .02, 2)
    homes = [(-6.6, 3, 90, 1.25), (-7, 10.6, 90, 1.35), (-6.8, 18.4, 90, 1.2), (3, -6.6, 0, 1.25), (10.6, -7, 0, 1.35), (18.4, -6.8, 0, 1.2), (-9, -8.6, 45, 1.4), (33.6, 2, -90, 1), (34, 9, -90, 1.05), (33.6, 16.4, -90, 1), (2, 33.6, 180, 1), (9, 34, 180, 1.05), (16.4, 33.6, 180, 1), (-13.4, 7, 80, 1.2), (7, -13.4, 10, 1.2)]
    for i, (x, y, a, k) in enumerate(homes):
        chalet(x, y, a if x > -3 or y < -3 else a, k, i)
        lamp_light(x + (1.9 if x < 0 else -2.4 if x > 23 else 0), y + (1.9 if y < 0 else -2.4 if y > 23 else 0), GROUND + 24, '#ffb867', 60)
    # A frozen pond with a little fir in lights at the front corner.
    slab(disc(36.6, 36.6, 4), GROUND, .5, mat('#7fb8e8', .12, coat=1), .01)
    firs = []
    for i in range(3):
        p = []
        with proto(p):
            pine(1, i)
        firs.append(p)
    spots = [(-2.8 - r.uniform(0, 1), i * 4.2 + 1) for i in range(6)] + [(i * 4.2 + 1, -2.8 - r.uniform(0, 1)) for i in range(6)]
    spots += [(24.6, i * 4.3 + 1.4) for i in range(6)] + [(i * 4.3 + 1.4, 24.6) for i in range(4)]
    spots += [(r.uniform(-20, -10), r.uniform(-6, 30)) for _ in range(26)] + [(r.uniform(-6, 26), r.uniform(-20, -10)) for _ in range(26)] + [(r.uniform(31, 46), r.uniform(-6, 30)) for _ in range(16)] + [(r.uniform(-6, 30), r.uniform(31, 46)) for _ in range(16)] + [(36.6 + math.cos(a) * 5, 36.6 + math.sin(a) * 5) for a in (0, .9, 1.7, 2.8, 3.9, 5)]
    near = lambda x, y: any(abs(x - h[0]) < 3 and abs(y - h[1]) < 3 for h in homes)
    for i, (x, y) in enumerate(spots):
        if near(x, y):
            continue
        front = (x > 23 and x < 26) or (y > 23 and y < 26)
        place(firs[i % 3], [(x, y, i * 33, r.uniform(.6, .75) if front else r.uniform(.9, 1.6))])
    lam = []
    with proto(lam):
        street_lamp('#ffd890', 46)
    pts = [(25, i * 5.4) for i in range(5)] + [(i * 5.4, 25) for i in range(5)] + [(-2.2, i * 5.4 + 2) for i in range(4)] + [(i * 5.4 + 2, -2.2) for i in range(4)] + [(30.4, i * 7 - 4) for i in range(7)] + [(i * 7 - 4, 30.4) for i in range(7)]
    place(lam, [(x, y, 0, 1) for x, y in pts])
    for x, y in pts:
        lamp_light(x + .3, y + .3, GROUND + 40, '#ffc377', 46)
    man = []
    with proto(man):
        for z, rad in ((7, .32), (19, .23), (28, .16)):
            ball(0, 0, z, rad, mat('#e8f0ff', .8))
        limb((0, .14, 28), (0, .4, 27), .04, mat('#ff8a3d', .6), .005)
        cyl(0, 0, 33, .2, 1.4, mat('#231d33', .6), 0, verts=16)
        cyl(0, 0, 34, .13, 8, mat('#231d33', .6), 0, verts=16)
    place(man, [(23.6, 24.4, 40, 1.3), (32, 32.4, 0, 1.2), (-4, 24, 30, 1.2)])
    shoot('alps')


def orbit():
    """Orbit One: the casino on a station's deck, space all round it."""
    scene('#3a3f8a', .5, ((.5, .5, .8), '#cfe0ff', 1.3, 8), ((-.7, .3, .8), '#b56bff', .8, 40))
    r = random.Random(2)
    c = 11

    def octagon(k, cut=.42):
        a, b = k, k * (1 - cut)
        return [(c + x, c + y) for x, y in ((-b, -a), (b, -a), (a, -b), (a, b), (b, a), (-b, a), (-a, b), (-a, -b))]

    def panels(nt):
        b = nt.nodes.new('ShaderNodeTexBrick')
        b.offset = .5
        b.inputs['Color1'].default_value = linear('#4a4f86')
        b.inputs['Color2'].default_value = linear('#565c98')
        b.inputs['Mortar'].default_value = linear('#2a2c58')
        b.inputs['Scale'].default_value = 1
        b.inputs['Mortar Size'].default_value = .035
        b.inputs['Brick Width'].default_value = 2.4
        b.inputs['Row Height'].default_value = 1.6
        g = nt.nodes.new('ShaderNodeNewGeometry')
        nt.links.new(g.outputs['Position'], b.inputs['Vector'])
        return b.outputs['Color']
    deck = _nodes(('deck',), panels, .4, .4, .3)
    hull, dark, white = mat('#7a80b8', .35, .5), mat('#2a2c58', .5, .4), mat('#d6dcf8', .4, coat=.4)
    cyan, violet, amber = glow('#4fe6ff', 2.6), glow('#b56bff', 2.2), glow('#ffcf5a', 2.2)
    # The deck is an octagon with a thick hull under it.
    plate(octagon(20.5), GROUND - 8, 8, deck)
    plate(octagon(20.9), GROUND - 14, 7, hull)
    plate(octagon(20.2), GROUND - 34, 20, dark)
    plate(octagon(18.6), GROUND - 50, 17, mat('#1f2148', .6, .4))
    pts = octagon(20.62)
    tube([(x, y, GROUND - 7) for x, y in pts], .1, cyan, cyclic=True, smooth=False)
    # Windows and thrusters along the hull's visible sides.
    ring = octagon(20.24)
    for i in range(8):
        (x0, y0), (x1, y1) = ring[i], ring[(i + 1) % 8]
        n = 14
        for k in range(1, n):
            t = k / n
            if k % 5:
                ball(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, GROUND - 24, .17, glow('#ffd58a', 1.8) if (k * 7 + i) % 3 else dark, .8)
    # The casino's pad, marked off, and a lit runway to its porch.
    plate(rounded(-1.5, -1.5, 25, 25, .8), GROUND, 1.8, mat('#5a5f9c', .5, .3))
    tube([(x, y, GROUND + 2) for x, y in rounded(-1.2, -1.2, 24.4, 24.4, .7)], .05, violet, cyclic=True)
    plate(rounded(16.6, 23.4, 4.8, 4.6, .2), GROUND, .8, mat('#3a3d74', .5, .3))
    for i in range(5):
        for x in (16.9, 21.1):
            ball(x, 24 + i * .85, GROUND + 1.6, .12, amber, .6)
    # A landing pad on the front corner with a shuttle.
    px_, py = 25.4, 25.4
    cyl(px_, py, GROUND, 3.1, 3, hull, .06)
    cyl(px_, py, GROUND + 3, 2.8, .5, mat('#3a3d74', .4, .3), 0)
    hoop(px_, py, GROUND + 3.6, 2.5, .07, amber)
    lettering('H', px_, py, GROUND + 4, 70, amber, 'up', .004, .002)
    # Domes with gardens behind, tanks, dishes and antennas.
    def dome(x, y, k, trees_=()):
        cyl(x, y, GROUND, 1.9 * k, 10, hull, .06)
        hoop(x, y, GROUND + 10, 1.84 * k, .07, cyan)
        z = 10
        cyl(x, y, GROUND + z, 1.68 * k, 2.4, speckled('#5fae52', '#7cc864', 5, .5, .95), .04)
        if trees_:
            # A small park under its own sun: round trees, ferns, flowers.
            for i, (dx, dy, s) in enumerate(((-.62, -.5, .78), (.55, -.62, .62), (-.35, .62, .6))):
                place(trees_[i % len(trees_)], [(x + dx * k, y + dy * k, i * 70, s * k)], z + 2)
            ferns = [(.62, .42), (.2, -.05), (-1.1, .3), (.9, -.15), (.1, 1.12), (-.1, -1.2)]
        else:
            # The kitchen garden: rows of crops.
            ferns = [(dx * .55, dy * .62) for dx in range(-2, 3) for dy in range(-2, 3) if (dx * .55) ** 2 + (dy * .62) ** 2 < 1.7]
        for dx, dy in ferns:
            for j in range(6):
                leaf((x + dx * k, y + dy * k, GROUND + z + 2), j * 60 + dx * 90, .4 * k, 11 * k, 7 * k, .1 * k, mat(('#5fd07a', '#8ee07a', '#4fb878')[j % 3], .7, emit=.12), steps=8)
        for i in range(14):
            a, d = i * 2.4, 1.42 * k * (.55 + .45 * ((i * 37) % 10) / 10)
            ball(x + math.cos(a) * d, y + math.sin(a) * d, GROUND + z + 4, .07 * k, mat(('#ff8fc0', '#ffe07a', '#ffffff')[i % 3], .5, emit=.35))
        # Its light, not its mirror image in the shiny deck.
        lamp_light(x + .5, y + .7, GROUND + 66 * k, '#fff0d0', 95 * k, .5).visible_glossy = False
        bpy.ops.mesh.primitive_uv_sphere_add(radius=1.75 * k, segments=48, ring_count=24, location=at(x, y, GROUND + 9))
        _add(mat('#a9dcff', .05, coat=1, alpha=.1), 0, 0)
        for a in (0, 60, 120):
            # Ribs of the glass.
            with turned(x, y, rz=a + 15):
                tube([(x + math.cos(t) * 1.76 * k, y, GROUND + 9 + math.sin(t) * 1.76 * k / PX) for t in [i / 16 * math.pi for i in range(17)]], .022, white)
    park = []
    for c1, c2 in (('#3fae62', '#7fdc7a'), ('#58b84e', '#a4e070')):
        p = []
        with proto(p):
            tree(c1, c2)
        park.append(p)
    dome(-5.4, 4, 1.25, park)
    dome(-5.6, 10.4, 1.0, park[::-1])
    dome(4, -5.4, 1.25, park[::-1])
    dome(10.4, -5.6, 1.0)

    def solar(x, y, rz):
        with turned(x, y, rz=rz):
            limb((x, y, GROUND), (x, y, GROUND + 56), .12, white, verts=14)
            for s in (-1, 1):
                for k in range(3):
                    o = plain(x + s * (.5 + k * 1.3) - (0 if s > 0 else 1.2), y - .9, GROUND + 56, 1.2, 1.8, 1.6, mat('#2846a8', .15, .4, coat=1))
                    turn(o, x, y, GROUND + 56, rx=28)
            limb((x - 4.4, y, GROUND + 56), (x + 4.4, y, GROUND + 56), .06, white, verts=10)
    solar(-4.8, 17.4, 90)
    solar(17.4, -4.8, 0)

    def dish(x, y, k):
        limb((x, y, GROUND), (x, y, GROUND + 34 * k), .14, white, verts=12)
        with turned(x, y, GROUND + 36 * k, rx=38, rz=45):
            lathe(x, y, GROUND + 34 * k, [(0, 0), (.6 * k, 3 * k), (1.2 * k, 11 * k), (1.26 * k, 11 * k), (.62 * k, 1.6 * k), (0, -1.4 * k)], white, 36)
            limb((x, y, GROUND + 34 * k), (x, y, GROUND + 58 * k), .05, hull, verts=8)
            ball(x, y, GROUND + 58 * k, .1, glow('#ff5d8f', 4))
    dish(-4.6, -4.6, 1.8)
    dish(26.6, 3, .8)
    dish(3, 26.6, .8)
    tank = mat('#c9cff2', .3, .3)
    for i in range(3):
        for a in ((26.4, 8.6 + i * 2.2), (8.6 + i * 2.2, 26.4)):
            cyl(a[0], a[1], GROUND, .8, 22, tank, .2)
            hoop(a[0], a[1], GROUND + 15, .81, .05, cyan if i % 2 else violet)
    for x, y in ((24.8, -1.6), (-1.6, 24.8), (24.8, 13.8), (-3.4, 21.6), (21.6, -3.4), (24.8, 18.4), (13.8, 24.8), (7, 24.8)):
        limb((x, y, GROUND), (x, y, GROUND + 26), .07, white, verts=10)
        ball(x, y, GROUND + 28, .17, glow('#9ff0ff', 4))
        lamp_light(x, y, GROUND + 34, '#7fdcff', 50)
    # Arms out to two small modules, so the deck isn't alone.
    for ax, ay, bx, by in ((-9.4, 11, -16.5, 11), (11, -9.4, 11, -16.5)):
        limb((ax, ay, GROUND - 20), (bx, by, GROUND - 20), .7, hull, verts=24)
        for i in range(5):
            t = i / 4
            torus(ax + (bx - ax) * t, ay + (by - ay) * t, GROUND - 20, .74, .09, white, (0, math.radians(90), 0) if ay == by else (math.radians(90), 0, 0))
        cyl(bx + (-1.6 if ay == by else 0), by + (0 if ay == by else -1.6), GROUND - 46, 2.6, 52, hull, .3)
        hoop(bx + (-1.6 if ay == by else 0), by + (0 if ay == by else -1.6), GROUND - 14, 2.62, .1, cyan)
    # The shuttle.
    with turned(px_, py, rz=28):
        z = GROUND + 4
        rings = []
        for x, w, zc, h in ((-1.5, .5, 13, 7), (-.9, .62, 14, 9), (.2, .6, 14, 9), (1.1, .42, 12, 7), (1.75, .06, 9, 1.4)):
            rings.append([(px_ + x, py + math.cos(k / 12 * math.tau) * w, z + zc + math.sin(k / 12 * math.tau) * h) for k in range(12)])
        loft(rings, white, 2)
        ball(px_ + .75, py, z + 18, .36, mat('#26355a', .05, coat=1), .7)
        for s in (-1, 1):
            mesh([(px_ - 1.3, py + s * .5, z + 11), (px_ + .4, py + s * .5, z + 11), (px_ - .9, py + s * 1.7, z + 9), (px_ - 1.5, py + s * 1.7, z + 9)], [(0, 1, 2, 3)], mat('#e0483a', .4, coat=.5), smooth=False)
            limb((px_ - 1.75, py + s * .28, z + 13), (px_ - 1.4, py + s * .28, z + 13), .2, dark, verts=16)
            ball(px_ - 1.76, py + s * .28, z + 13, .16, glow('#4fe6ff', 4))
            limb((px_ - .8, py + s * .5, z), (px_ - .8, py + s * .4, z + 10), .05, dark, verts=8)
        limb((px_ + .9, py, z), (px_ + .9, py, z + 8), .05, dark, verts=8)
    shoot('orbit', inner=.86)


CITIES = {f.__name__: f for f in (polynux, neon, dunes, isla, alps, orbit)}

if __name__ == '__main__':
    names = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    for name in names or CITIES:
        CITIES[name]()
