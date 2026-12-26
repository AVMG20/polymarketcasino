"""The plain decorations: furniture every casino has."""
from decor_kit import *

LEAF, LEAF2, LEAF3 = '#5cc258', '#3da352', '#93dc66'


def pot(r, h, m, rim=None, foot=.78):
    """A round planter centred on the tile with soil just under its rim."""
    lathe(.5, .5, 0, [(0, 0), (r * foot, 0), (r * foot, 1), (r * .98, h * .8), (r, h * .82), (r, h), (r * .86, h), (r * .84, h - 2.5), (0, h - 2.5)], m)
    if rim:
        hoop(.5, .5, h - .4, r * .95, .016, rim)
    cyl(.5, .5, h - 3, r * .84, 1.4, speckled('#4a2f22', '#6b4630', 40), .002)


def plant():
    pot(.27, 15, mat('#e0764a', .7), mat('#f0946a', .6))
    stem = mat('#3d8a45', .5)
    leaves = [(20, .4, 24, .16), (75, .42, 20, .16), (130, .4, 25, .16), (185, .4, 23, .15), (240, .38, 26, .15), (300, .4, 22, .16),
              (45, .3, 35, .15), (110, .28, 38, .15), (170, .3, 36, .14), (230, .28, 38, .14), (290, .3, 36, .15), (350, .3, 34, .15),
              (45, .13, 47, .13), (165, .12, 48, .12), (280, .13, 47, .12)]
    with ink(.6):
        for i, (az, out, z, w) in enumerate(leaves):
            a = math.radians(az)
            b = (.5 + math.cos(a) * out * .45, .5 + math.sin(a) * out * .45, z)
            limb((.5 + math.cos(a) * .06, .5 + math.sin(a) * .06, 12), b, .013, stem)
            leaf(b, az, .3 if i < 12 else .24, 5, 11 if i < 6 else 7, w, mat((LEAF2, LEAF, LEAF3)[min(2, i // 6)], .4, coat=.35), fold=.2, tip=.8)


def flowers():
    white, blue = mat('#f6f8ff', .15, coat=1), mat('#3b6fe0', .2, coat=1)
    lathe(.5, .5, 0, [(0, 0), (.15, 0), (.15, 2), (.12, 3.5), (.24, 11), (.265, 16), (.22, 22), (.12, 27), (.115, 29), (.16, 32), (.14, 32), (.1, 28), (0, 28)], white)
    hoop(.5, .5, 16, .262, .016, blue)
    hoop(.5, .5, 12, .245, .009, blue)
    hoop(.5, .5, 20.3, .235, .009, blue)
    hoop(.5, .5, 1.2, .15, .014, gold())
    green = mat(LEAF2, .5)
    blooms = [(-.17, .1, 47, .115, '#ff5d9b'), (.17, .1, 46, .115, '#ffc531'), (0, .16, 53, .125, '#f43f5e'), (-.1, -.12, 56, .11, '#b57bff'), (.12, -.12, 57, .11, '#ff8a3d'), (0, 0, 62, .115, '#ff8fc0')]
    for r, f, z, s, c in blooms:
        tx, ty, _ = cam(r, f, z)
        with ink(.5):
            tube([(.5, .5, 27), (.5 + (tx - .5) * .4, .5 + (ty - .5) * .4, 27 + (z - 27) * .6), (tx, ty, z - 2)], .014, green)
        petal = mat(c, .55, sheen=.1)
        for ring, (n, rr, up, ps) in enumerate(((6, .62, -1, .55), (5, .36, 1.6, .5))):
            for i in range(n):
                a = i / n * math.tau + ring * .5
                ball(tx + math.cos(a) * s * rr, ty + math.sin(a) * s * rr, z + up, s * ps, petal if ring == 0 else mat(lighten(c, .22), .55), .8)
        ball(tx, ty, z + 3, s * .3, mat('#ffe58a', .5))
    with ink(.6):
        for az in (20, 110, 200, 290, 65):
            leaf((.5, .5, 30), az, .32, 13, 12, .085, green)


def stanchion(gx, gy, h=27):
    lathe(gx, gy, 0, [(0, 0), (.13, 0), (.13, 1.6), (.09, 3), (.035, 4.4), (.028, 6), (.028, h - 5), (.045, h - 4.4), (.045, h - 2), (.03, h - 1.4), (0, h - 1.4)], gold())
    ball(gx, gy, h + 1.2, .066, gold())


def rope():
    stanchion(.15, .5)
    stanchion(.85, .5)
    pts = [(.15 + .7 * t, .5, 23.5 - 13 * math.sin(math.pi * t) ** .8) for t in [i / 12 for i in range(13)]]
    tube(pts, .052, velvet('#d3203f'))
    for x in (.205, .795):
        ball(x, .5, 21, .062, gold())


def lamp():
    lathe(.5, .5, 0, [(0, 0), (.19, 0), (.19, 1.6), (.15, 2.8), (.04, 3.6), (.026, 6), (.026, 48), (0, 48)], gold())
    ball(.5, .5, 22, .05, gold(), .8)
    lathe(.5, .5, 45, [(.24, 0), (.13, 17), (.125, 17), (.225, .3), (.24, 0)], mat('#ffe9c4', .8, emit=.55))
    hoop(.5, .5, 45.4, .235, .014, gold())
    hoop(.5, .5, 62, .128, .014, gold())
    ball(.5, .5, 51, .075, glow('#fff0c2', 2))
    limb((.5, .5, 48), (.5, .5, 65), .012, gold())
    ball(.5, .5, 66, .03, gold())


def rug():
    z = .2
    slab(rounded(.12, .1, 1.76, 1.8, .06), 0, 1.4, velvet('#7c1a30'), .015)
    slab(rounded(.19, .17, 1.62, 1.66, .05), z, 1.45, velvet('#efb23e'), .004)
    slab(rounded(.24, .22, 1.52, 1.56, .05), z, 1.6, velvet('#c4253f'), .004)
    slab(rounded(.4, .38, 1.2, 1.24, .04), z, 1.75, velvet('#efb23e'), .004)
    slab(rounded(.435, .415, 1.13, 1.17, .04), z, 1.9, velvet('#1f3b73'), .004)
    slab(rounded(.52, .5, .96, 1, .04), z, 2.05, velvet('#efb23e'), .004)
    slab(rounded(.55, .53, .9, .94, .04), z, 2.2, velvet('#c4253f'), .004)
    for k, (ra, wob, c) in enumerate(((.4, .05, '#efb23e'), (.36, .05, '#1f3b73'), (.25, .06, '#ffe3a0'), (.13, .02, '#c4253f'))):
        flower = [(1 + math.cos(a / 64 * math.tau) * (ra + wob * math.cos(a / 64 * math.tau * 8)), 1 + math.sin(a / 64 * math.tau) * (ra + wob * math.cos(a / 64 * math.tau * 8))) for a in range(64)]
        slab(flower, z, 2.35 + k * .15, velvet(c), .004)
    for x, y in ((.62, .6), (1.38, .6), (.62, 1.4), (1.38, 1.4)):
        slab(disc(x, y, .05, 16), z, 2.4, velvet('#ffe3a0'), .004)
    for x, y in [(.32 + i * .17, v) for i in range(9) for v in (.3, 1.7)] + [(v, .47 + i * .177) for i in range(7) for v in (.32, 1.68)]:
        slab(disc(x, y, .028, 12), z, 1.8, velvet('#ffe3a0'), .002)
    cream = mat('#fff0d2', .9)
    with ink():
        for i in range(30):
            x = .15 + i * .0587
            tube([(x, .12, .9), (x, .015, .5)], .015, cream)
            tube([(x, 1.88, .9), (x, 1.985, .5)], .015, cream)


def palm():
    lathe(.5, .5, 0, [(0, 0), (.19, 0), (.21, 2), (.27, 13), (.28, 15), (.24, 15), (.23, 12), (0, 12)], mat('#f6f1ea', .2, coat=.8))
    hoop(.5, .5, 14.6, .265, .017, gold())
    hoop(.5, .5, 4.5, .222, .012, gold())
    cyl(.5, .5, 11, .232, 1.6, speckled('#4a2f22', '#6b4630', 40), .002)
    trunk = [(.5 + .09 * math.sin(t * 2.2), .5 - .03 * t, 12 + 38 * t) for t in [i / 8 for i in range(9)]]
    for i, (a, b) in enumerate(zip(trunk, trunk[1:])):
        limb(a, (b[0], b[1], b[2] + .8), .058 - i * .002, mat('#b07a45' if i % 2 else '#9a6636', .8), .072 - i * .002)
    top = (trunk[-1][0], trunk[-1][1], trunk[-1][2])
    for i in range(3):
        ball(top[0] + .05 * math.cos(i * 2.1 + .5), top[1] + .05 * math.sin(i * 2.1 + .5), top[2] - 1, .045, mat('#7a4a28', .5))
    with ink(.55):
        for i in range(9):
            leaf(top, i * 40 + 12, .54, 14 if i % 2 else 9, 20 if i % 2 else 21, .11, mat((LEAF, LEAF2, LEAF3)[i % 3], .5, coat=.2), fold=-.35, teeth=.25, steps=22, tip=.5)
        for i in range(4):
            leaf(top, i * 90 + 55, .32, 21, 9, .085, mat(LEAF3, .5, coat=.2), fold=-.3, teeth=.25, steps=18, tip=.5)


def neon():
    dark, frame = mat('#241a38', .35, coat=.4), mat('#4a3a6b', .3, .6)
    box(.1, .4, 0, .8, .26, 3.4, dark, .04)
    for x in (.2, .8):
        limb((x, .53, 3), (x, .53, 14), .026, frame)
    box(.02, .49, 12, .96, .09, 38, frame, .035)
    box(.055, .56, 13.4, .89, .035, 35.2, mat('#2c1648', .3, coat=.6, emit=.25), .02)
    pink, cyan = glow('#ff3fc8', 2.6), glow('#35e6ff', 2.2)
    heart = []
    for i in range(41):
        t = i / 40 * math.tau
        heart.append((.5 + .0165 * 16 * math.sin(t) ** 3 * .74, .625, 37.3 + 6.6 * (13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t)) / 13))
    with ink():
        tube(heart, .024, pink, cyclic=True)
        lettering('LUCKY', .5, .62, 20.6, 10, cyan, depth=.012, bevel=.006, font='fredoka', width=.8)
        tube([(.1, .62, 15), (.1, .62, 46.8), (.9, .62, 46.8), (.9, .62, 15), (.1, .62, 15)], .012, glow('#b46bff', 1.6), smooth=False)


def sofa():
    red, base, seat = velvet('#d42a47'), velvet('#8a1730'), velvet('#e8455f')
    box(.09, .12, 5, 1.82, .78, 8, base, .04)
    box(.06, .06, 6, 1.88, .3, 27, red, .1, 8)
    box(.04, .08, 6, .28, .84, 18, red, .11, 8)
    box(1.68, .08, 6, .28, .84, 18, red, .11, 8)
    for x in (.325, 1.005):
        box(x, .34, 12.5, .67, .56, 7, seat, .07, 6)
        box(x + .02, .3, 19, .63, .15, 11, seat, .07, 6)
    for x in (.16, 1.84):
        for y in (.2, .82):
            cyl(x, y, 0, .035, 6, gold(), top=.045)
    for x in (.42, 1.58):
        c = box(x - .15, .44, 19.5, .3, .1, 11, velvet('#f5b83d'), .05, 6)
        turn(c, x, .5, 20, rx=-14, ry=8 if x < 1 else -8)


def statue():
    stone, shade = veined('#f4f3f8', '#c9c5d8', 3, .05, .35, .2), mat('#e3e0ec', .5)
    white = mat('#f6f5fa', .45)
    box(.14, .14, 0, .72, .72, 4, shade, .02)
    box(.2, .2, 4, .6, .6, 18, stone, .015)
    box(.15, .15, 22, .7, .7, 3.6, shade, .03)
    box(.36, .755, 9, .28, .06, 7, gold(), .01)
    with turned(.5, .5, rz=45):
        lathe(.5, .5, 25.6, [(0, 0), (.15, 0), (.15, 1.2), (.08, 3), (.08, 5), (0, 5)], white)
        # Shoulders, chest and draped cloth.
        blob([(.5, .5, 37, .15), (.33, .5, 38, .115), (.67, .5, 38, .115), (.5, .53, 33, .13), (.4, .5, 34, .11), (.6, .5, 34, .11)], white)
        # A cloth over the shoulders, pinned with gold.
        torus(.5, .5, 40.5, .155, .05, shade, (math.radians(12), 0, 0))
        ball(.5, .66, 38, .034, gold())
        limb((.5, .49, 40), (.5, .49, 47), .068, white, .062)
        with moved(dz=-5):
            ball(.5, .49, 57, .142, white, 1.22)
            ball(.5, .53, 52.8, .1, white)
            # Face: brow, nose, closed eyes, mouth.
            limb((.5, .628, 59.5), (.5, .652, 55.4), .014, white, .024)
            for s in (-1, 1):
                tube([(.5 + s * .03, .626, 59.8), (.5 + s * .06, .622, 60.8), (.5 + s * .1, .595, 59.8)], .011, shade)
                tube([(.5 + s * .038, .624, 57.4), (.5 + s * .06, .622, 56.7), (.5 + s * .086, .607, 57.4)], .007, mat('#9c96b4', .6))
            tube([(.468, .622, 52.6), (.5, .632, 52.1), (.532, .622, 52.6)], .009, mat('#a9a3bf', .6))
            # Curls and a gold laurel.
            for ring, (n, r, z, s, off) in enumerate(((11, .128, 62.4, .05, .1), (8, .092, 66.2, .052, .4), (3, .035, 68.4, .055, .2))):
                for i in range(n):
                    a = i / n * math.tau + off
                    ball(.5 + math.cos(a) * r, .475 + math.sin(a) * r, z, s, white)
            for s in (-1, 1):
                for z, y, x in ((58.4, .41, .15), (54.6, .4, .145), (51, .42, .125)):
                    ball(.5 + s * x, y, z, .045, white)
            for s in (-1, 1):
                for i in range(5):
                    a = math.radians(90 - s * (14 + i * 22))
                    c = (.5 + math.cos(a) * .158, .48 + math.sin(a) * .158, 63.6)
                    o = ball(*c, .034, gold(), .55)
                    turn(o, *c, ry=s * 28)


def bar():
    dark, mid, top = grained('#5f3522'), grained('#8c5330'), marble('#f3ece2')
    # Back cabinet with a lit, mirrored niche.
    box(.06, .02, 0, 2.88, .27, 24, dark, .02)
    for i in range(6):
        box(.12 + i * .465, .27, 3, .43, .035, 18, mid, .02)
        ball(.5 + i * .465, .31, 13, .02, gold())
    box(.03, 0, 24, 2.94, .31, 2.4, top, .02)
    box(.06, .02, 26, 2.88, .05, 38, mat('#3b2030', .3), .01)
    box(.12, .06, 28, 2.76, .02, 34, mat('#c98a5a', .15, .2, emit=.35), .005)
    for x in (.05, 1.02, 1.93, 2.87):
        box(x, .02, 26, .08, .22, 40, dark, .015)
    for z in (43.4, ):
        box(.1, .04, z, 2.8, .2, 1.8, mid, .01)
    box(0, 0, 65, 3, .3, 4, dark, .025)
    box(0, .28, 66.3, 3, .035, 1.4, gold(), .008)
    colors = ['#2f8a45', '#c0392b', '#e8a33a', '#7c4a9e', '#58b6d8', '#a63a5e', '#d9d2c0']
    for row, z in enumerate((26.4, 45.2)):
        for i in range(17):
            x = .2 + i * .1625
            if min(abs(x - e) for e in (1.06, 1.97)) < .06:
                continue
            c = colors[(i * 3 + row * 2) % 7]
            bottle(x, .16, z, 13.5 + (i * 7 + row) % 4, mat(c, .12, coat=1, emit=.08), mat('#f5c65a', .3, .8) if i % 2 else mat('#f0eadd', .4), .044)
    # Counter: panelled front, marble top, brass foot rail, beer taps, glasses.
    box(.05, .5, 0, 2.9, .4, 27, dark, .02)
    box(.03, .48, 0, 2.94, .44, 2.6, mat('#3d2117', .5), .015)
    for i in range(6):
        box(.11 + i * .47, .885, 5.4, .43, .035, 18, mid, .025)
        box(.16 + i * .47, .905, 8, .33, .03, 12.8, dark, .015)
    box(2.93, .56, 5.4, .035, .28, 18, mid, .02)
    box(0, .42, 27, 3, .56, 3.2, top, .03)
    box(-.005, .965, 26.2, 3.01, .02, 1.3, gold(), .005)
    tube([(.1, .97, 5.6), (2.9, .97, 5.6)], .022, brass())
    for x in (.12, 1.02, 1.95, 2.88):
        limb((x, .9, 5.6), (x, .97, 5.6), .016, brass())
    limb((.75, .58, 30), (.75, .58, 40), .035, chrome())
    box(.52, .55, 40, .46, .08, 3.4, chrome(), .03)
    for i, c in enumerate(('#e8a33a', '#c0392b', '#2f8a45')):
        limb((.6 + i * .15, .6, 42.5), (.6 + i * .15, .62, 49), .02, mat(c, .3, coat=.5), .028)
        limb((.6 + i * .15, .64, 41), (.6 + i * .15, .66, 38), .012, chrome())
    for x, y in ((1.35, .72), (1.62, .62)):
        cyl(x, y, 30.2, .055, 8.5, mat('#f0a91e', .1, coat=1, emit=.2), .01, top=.066)
        cyl(x, y, 38.4, .068, 2.2, mat('#fffaf0', .8), .02)
    with ink(.5):
        for x, y in ((2.2, .7), (2.42, .62), (2.6, .75)):
            coupe(x, y, 30.2, 9)


def fountain():
    stone, rim = veined('#efe7da', '#cfc0ac', 2.4, .05, .5, .1), mat('#fbf5ea', .4, coat=.2)
    water = watery('#34b4ea', '#d2f7ff', 6)
    lathe(1, 1, 0, [(0, 0), (.96, 0), (.96, 2.4), (.88, 3.4), (.86, 11), (0, 11)], stone, 96)
    lathe(1, 1, 10, [(.78, 0), (.93, 0), (.95, 1.4), (.93, 3.6), (.8, 3.6), (.78, 2.6), (.78, 0)], rim, 96)
    cyl(1, 1, 10.6, .8, 1.2, water, 0)
    for i in range(10):
        a = i / 10 * math.tau
        ball(1 + math.cos(a) * .875, 1 + math.sin(a) * .875, 7.2, .045, gold(), .9)
    lathe(1, 1, 11, [(0, 0), (.2, 0), (.2, 2), (.12, 4), (.09, 11), (.13, 17), (.1, 20), (.3, 24), (.45, 27.6), (.47, 29.6), (.42, 29.6), (.38, 28), (0, 28)], stone, 96)
    hoop(1, 1, 40.2, .45, .02, rim)
    cyl(1, 1, 38.6, .41, 1, water, 0)
    lathe(1, 1, 39, [(0, 0), (.09, 0), (.06, 4), (.06, 8), (.1, 10), (0, 10)], stone)
    ball(1, 1, 53.4, .115, gold())
    jet = mat('#d9f8ff', .1, coat=1, alpha=.9, emit=.5)
    for i in range(8):
      with ink():
        a = (i + .5) / 8 * math.tau
        c, s = math.cos(a), math.sin(a)
        tube([(1 + c * .42, 1 + s * .42, 39.6), (1 + c * .52, 1 + s * .52, 38), (1 + c * .585, 1 + s * .585, 28), (1 + c * .61, 1 + s * .61, 11.6)], .016, jet)
        cyl(1 + c * .61, 1 + s * .61, 11.7, .06, .5, mat('#e8fcff', .3, emit=.3), 0, verts=20)


def grand_shape(x0, x1, y0, y1, n=14):
    """A grand piano's plan: keyboard along y1, the straight bass side at x0, the curved treble side coming in to the tail."""
    pts = [(x1, y1), (x1, y1 - .42)]
    for i in range(1, n + 1):
        t = i / n
        e = t * t * (3 - 2 * t)
        pts.append((x1 - (x1 - x0) * .46 * e, y1 - .42 - (y1 - y0 - .52) * t))
    cx = (x0 + pts[-1][0]) / 2
    rx = (pts[-1][0] - x0) / 2
    for i in range(1, 9):
        a = math.pi * i / 9
        pts.append((cx + rx * math.cos(a), y0 + .1 - .1 * math.sin(a)))
    pts.append((x0, y0 + .1))
    pts.append((x0, y1))
    return pts


def grand(body, inside, trim, z0=0, lid_tilt=52, k=1.0):
    """A grand piano on three legs, keys toward +gy, the lid propped open so the gold plate and strings show."""
    x0, x1, y0, y1 = .2, 1.72, .1, 1.5
    shape = grand_shape(x0, x1, y0, y1)
    zb = z0 + 19
    for x, y in ((x0 + .16, y1 - .16), (x1 - .16, y1 - .16), (x0 + .38, y0 + .24)):
        lathe(x, y, z0, [(0, 0), (.04, 0), (.05, 2), (.035, 3), (.05, 5), (.072, 14), (.08, 19.4), (0, 19.4)], body, 24)
        ball(x, y, z0 + 1.4, .042, gold())
    slab(shape, zb, 13, body, .02, 4)
    slab(shape, zb - 1.2, 2, trim or body, .012, 2)
    # The open case: a gold plate, strings, dampers.
    mid = (sum(p[0] for p in shape) / len(shape), sum(p[1] for p in shape) / len(shape))
    inner = [(mid[0] + (x - mid[0]) * .9, mid[1] + (y - mid[1]) * .9) for x, y in shape if y < y1 - .2]
    inner = [p for p in inner] + [(x0 + .08, y1 - .36)]
    inner.insert(0, (x1 - .08, y1 - .36))
    slab(inner, zb + 11, 2.5, mat('#d99a35', .35, .8), .01, 2)
    strings = chrome()
    for i in range(9):
        t = i / 8
        xa = x0 + .16 + t * 1.18
        top = y0 + .2 + max(0, t - .42) * 1.35
        with ink():
            tube([(xa, y1 - .42, zb + 14.1), (x0 + .14 + t * .95, top + .05, zb + 14.1)], .007, strings)
    box(x0 + .05, y1 - .42, zb + 12.6, x1 - x0 - .1, .05, 2.4, velvet('#c4253f'), .01)
    # Keyboard, cheeks and music stand.
    box(x0, y1 - .3, zb + 2, x1 - x0, .52, 5, body, .025)
    box(x0 - .012, y1 - .31, zb + 2, .11, .54, 9.6, body, .025)
    box(x1 - .098, y1 - .31, zb + 2, .11, .54, 9.6, body, .025)
    kw = (x1 - x0 - .22) / 14
    for i in range(14):
        box(x0 + .11 + i * kw + .003, y1 - .06, zb + 6.6, kw - .006, .26, 2, mat('#fffdf6', .2, coat=.6), .005)
        if i % 7 not in (2, 6):
            box(x0 + .11 + (i + .68) * kw, y1 - .06, zb + 8, kw * .62, .155, 2.3, mat('#17121f', .2, coat=.6), .005)
    stand = box(x0 + .42, y1 - .36, zb + 13, .7, .025, 10, body, .012)
    turn(stand, x0 + .7, y1 - .36, zb + 13, rx=14)
    sheet = box(x0 + .56, y1 - .33, zb + 14, .42, .012, 8.5, mat('#fff8e8', .8), .004)
    turn(sheet, x0 + .7, y1 - .36, zb + 13, rx=14)
    # The lid, hinged along the straight side, on its prop.
    with turned(x0, 0, zb + 13, ry=-lid_tilt):
        slab([(x, y) for x, y in shape if y <= y1 - .3] + [(x0, y1 - .42)], zb + 13, 1.8, body, .012, 3)
    a = math.radians(lid_tilt)
    reach = 1.12
    limb((x1 - .16, .92, zb + 13), (x0 + math.cos(a) * reach, .92, zb + 13 + math.sin(a) * reach / PX), .017, trim or gold())
    # Pedal lyre.
    limb((.92, y1 - .2, z0 + 3), (.92, y1 - .2, zb), .025, trim or gold())
    box(.8, y1 - .24, z0 + 1.4, .24, .08, 2, body, .015)
    for x in (.85, .92, .99):
        box(x - .02, y1 - .18, z0 + 1.6, .04, .1, 1, gold(), .01)


def bench(cx, cy, z, w, m, seat):
    for x in (-1, 1):
        for y in (-1, 1):
            limb((cx + x * (w / 2 - .05), cy + y * .06, z), (cx + x * (w / 2 - .05), cy + y * .06, z + 11), .022, m, .03)
    box(cx - w / 2, cy - .11, z + 10.4, w, .22, 2, m, .02)
    box(cx - w / 2 + .01, cy - .1, z + 12, w - .02, .2, 3.2, seat, .05, 6)


def piano():
    black = mat('#2b2440', .28, coat=.6)
    grand(black, None, None)
    bench(.96, 1.86, 0, .58, black, velvet('#c4253f'))


PLAIN = {
    'plant': (plant, 1, 1, 56),
    'flowers': (flowers, 1, 1, 70),
    'rope': (rope, 1, 1, 34),
    'lamp': (lamp, 1, 1, 70),
    'rug': (rug, 2, 2, 4),
    'palm': (palm, 1, 1, 74),
    'neon': (neon, 1, 1, 52),
    'sofa': (sofa, 2, 1, 40),
    'statue': (statue, 1, 1, 78),
    'bar': (bar, 3, 1, 72),
    'fountain': (fountain, 2, 2, 62),
    'piano': (piano, 2, 2, 82)
}
