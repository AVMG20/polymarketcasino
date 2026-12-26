"""The specials: one of a kind per casino, so each gets the richest model."""
from decor_kit import *
from decor_plain import grand, bench, stanchion


def cat():
    plinth(20, veined('#8e1f3c', '#e06c86', 3), gold(), .42)
    g, g2, red = mat('#f7bd3c', .26, .9), mat('#ffd873', .3, .7), mat('#e0263f', .35, coat=.5)
    ink_ = mat('#2a1b30', .3)
    with turned(.5, .5, rz=45):
        blob([(.5, .5, 30, .2), (.5, .5, 37, .17), (.5, .55, 27, .19), (.5, .5, 25, .21)], g)
        ball(.5, .5, 54, .225, g, .88)
        ball(.5, .62, 33, .155, g2, 1.05)
        for s in (-1, 1):
            o = cyl(.5 + s * .13, .47, 58.5, .085, 10, g, .015, top=.012, verts=24)
            turn(o, .5 + s * .13, .47, 58.5, ry=s * 16)
            o = cyl(.5 + s * .13, .51, 59.5, .05, 6.4, red, .01, top=.008, verts=24)
            turn(o, .5 + s * .13, .47, 58.5, ry=s * 16)
            ball(.5 + s * .1, .7, 21.8, .085, g, .62)
        limb((.3, .56, 40), (.27, .66, 30), .058, g, .064)
        ball(.27, .68, 29, .07, g)
        limb((.68, .52, 42), (.77, .56, 58), .06, g, .066)
        ball(.775, .58, 62, .083, g2, 1.1)
        hoop(.5, .5, 44.4, .165, .03, red)
        ball(.5, .675, 42.6, .042, mat('#ffe9a6', .2, 1))
        with ink(.5):
            for s in (-1, 1):
                tube([(.5 + s * .045, .716, 55.4), (.5 + s * .085, .706, 57.2), (.5 + s * .13, .686, 55.4)], .012, ink_)
                for k in (-1, 0, 1):
                    tube([(.5 + s * .13, .69, 51.8 + k * .9), (.5 + s * .235, .64, 52.4 + k * 2)], .006, ink_)
            ball(.5, .728, 53, .02, red, .8)
            tube([(.455, .72, 50.6), (.48, .724, 49.8), (.5, .727, 51), (.52, .724, 49.8), (.545, .72, 50.6)], .009, ink_)
        # The lucky coin.
        limb((.5, .72, 32), (.5, .77, 32), .125, g2)
        torus(.5, .77, 32, .115, .014, g, (math.radians(90), 0, 0))
        lettering('P', .5, .775, 32, 7.4, red, depth=.008)


def jackpot():
    g, red, deep = gold(), mat('#d81f3c', .3, coat=.6), mat('#8a1030', .4, coat=.4)
    for x in (.24, 1.76):
        box(x - .16, .28, 0, .32, .5, 4, mat('#33264d', .35, coat=.5), .03)
        limb((x, .5, 4), (x, .5, 40), .055, g)
        cyl(x, .5, 4, .09, 3, g, .015)
    limb((.24, .5, 13), (1.76, .5, 13), .03, g)
    box(.0, .4, 37, 2, .13, 60, deep, .05, 5)
    box(.02, .44, 38, 1.96, .1, 58, g, .04, 5)
    box(.16, .47, 42.6, 1.68, .085, 48.6, red, .03, 4)
    with ink():
        n_w, n_h = 7, 6
        bulbs = set()
        u = 3
        while u <= 1.9 * 32 - 3:
            bulbs |= {(u, 3), (u, 55)}
            u += 9
        v = 12
        while v < 55:
            bulbs |= {(3, v), (1.9 * 32 - 3, v)}
            v += 9
        for u, v in bulbs:
            ball(.05 + u / 32, .56, 96 - v, .042, glow('#fff0b4', 1.6))
    with ink(.55):
        lettering('JACKPOT', 1, .565, 78.5, 11, mat('#ffe9a6', .3, .3, emit=.35), depth=.03, bevel=.008, width=1.5)
        lettering('777', 1, .565, 57.5, 19, mat('#ffffff', .35, coat=.5, emit=.35), depth=.035, bevel=.01, width=1.3)
    star(1, .5, 103.5, .26, g, .12)
    ball(1, .58, 103, .045, glow('#fff3c4', 1.2))


def fish(cx, cy, z, k, c, c2, d=1):
    ball(cx, cy, z, .1 * k, mat(c, .4, emit=.25), .75)
    pts = [(cx - d * .08 * k, z), (cx - d * .2 * k, z + 4 * k), (cx - d * .17 * k, z), (cx - d * .2 * k, z - 4 * k)]
    panel(pts, cy + .01, .025, mat(c2, .4, emit=.25), .004)
    ball(cx + d * .05 * k, cy + .07 * k, z + .8 * k, .018 * k, mat('#231d33', .3))


def aquarium():
    base, g = mat('#33264f', .3, coat=.6), gold()
    box(.03, .07, 0, 1.94, .86, 3, mat('#241a38', .4), .02)
    box(.05, .09, 3, 1.9, .82, 18, base, .025)
    for i in range(3):
        box(.13 + i * .6, .9, 6, .54, .035, 12, mat('#43336a', .3, coat=.6), .02)
        ball(.4 + i * .6, .945, 12, .026, g)
    box(1.935, .2, 6, .035, .6, 12, mat('#43336a', .3, coat=.6), .02)
    box(0, .04, 21, 2, .92, 2.8, g, .025)
    # The tank: a lit blue back, sand, rocks, coral, weed; glass on the two faces we see.
    box(.06, .1, 23.6, 1.88, .02, 41, mat('#1f9bea', .6, emit=.6), .002)
    box(.06, .1, 23.6, .02, .8, 41, mat('#1676c4', .6, emit=.5), .002)
    slab([(.07, .11), (1.93, .11), (1.93, .89), (.07, .89)], 23.6, 3.4, speckled('#f2d9a0', '#e0bd7c', 40), 0)
    with ink(.5):
        for x, y, r, c in ((.32, .4, .15, '#7a6f98'), (.5, .28, .12, '#8f84ad'), (1.62, .34, .17, '#7a6f98')):
            ball(x, y, 27, r, mat(c, .8), .8)
        for x, y, h, c in ((.36, .3, 15, '#ff6f8e'), (1.66, .4, 13, '#ff8a4a'), (1.0, .26, 9, '#c77dff')):
            for i in range(5):
                a = i * 1.26 + x * 5
                tube([(x, y, 26), (x + math.cos(a) * .05, y + math.sin(a) * .04, 26 + h * .5), (x + math.cos(a) * .12, y + math.sin(a) * .08, 26 + h * (.8 + .07 * i))], .024, mat(c, .6, emit=.2))
        for x, y, h in ((.18, .7, 27), (.26, .62, 21), (1.76, .66, 29), (1.84, .52, 22), (1.2, .22, 18)):
            tube([(x + .035 * math.sin(k * 1.4), y, 26 + h * k / 6) for k in range(7)], .022, mat('#38c172', .5, emit=.2))
        # The shark, cruising along the tank.
        gray, belly = mat('#3f5688', .35, coat=.4, emit=.1), mat('#ffffff', .4, emit=.3)
        with ink(.8), moved(-.13, .02, -14, 1.14):
            rings = []
            for x, w, h, dz in ((.52, .012, 1, 0), (.62, .035, 2.4, 0), (.8, .075, 4.6, 0), (1.0, .1, 5.6, 0), (1.2, .095, 5.2, .2), (1.36, .06, 3.4, .6), (1.45, .015, 1, .8)):
                rings.append([(x, .52 + math.cos(k / 10 * math.tau) * w, 49 + dz + math.sin(k / 10 * math.tau) * h) for k in range(10)])
            loft(rings, gray)
            ball(1.12, .55, 46.4, .085, belly, .55)
            panel([(.94, 53), (1.1, 53), (.93, 62)], .535, .03, gray, .006)
            panel([(.55, 49), (.36, 58), (.44, 49.4), (.4, 42)], .535, .03, gray, .006)
            turn(panel([(1.0, 48), (1.14, 48), (.95, 41)], .63, .03, gray, .006), 1.05, .6, 48, rx=-30)
            ball(1.33, .578, 50.6, .016, mat('#1c1530', .3))
            tube([(1.4, .57, 47.6), (1.33, .586, 47), (1.27, .59, 47.4)], .006, mat('#1c1530', .3))
        fish(.5, .78, 33, .9, '#ffb52e', '#ff7a1f')
        fish(1.3, .8, 32, .8, '#ff6fb8', '#ffd23f', -1)
    glas = mat('#bdf0ff', .02, coat=1, alpha=.06)
    with ink():
        box(.05, .885, 24, 1.9, .015, 41, glas, .002)
        box(1.935, .09, 24, .015, .8, 41, glas, .002)
        for x, w in ((.3, .16), (.52, .06)):
            panel([(x, 27), (x + w, 27), (x + w + .32, 62), (x + .32, 62)], .905, .004, mat('#ffffff', .3, alpha=.2, emit=.4), 0)
    for x, y in ((.05, .9), (1.95, .9), (1.95, .1)):
        limb((x, y, 23), (x, y, 65), .02, g)
    box(0, .04, 64, 2, .92, 6, base, .035)
    box(-.005, .035, 64, 2.01, .93, 1.6, g, .01)
    box(.2, .2, 69.6, 1.6, .6, 1.4, mat('#43336a', .3, coat=.6), .02)


def round_stage(z, m, rim, r=.98):
    lathe(1, 1, 0, [(0, 0), (r, 0), (r, z - 2), (r - .02, z), (0, z)], m, 96)
    hoop(1, 1, z - .8, r - .005, .025, rim)
    hoop(1, 1, 1, r, .018, rim)


def grand_piano():
    ivory, g = mat('#fffaf0', .14, coat=1), gold()
    round_stage(7, mat('#5d2a86', .35, coat=.5), g)
    cyl(1, 1, 7, .86, .4, velvet('#7a3bb0'), 0)
    with ink():
        for i in range(24):
            a = i / 24 * math.tau
            ball(1 + math.cos(a) * .985, 1 + math.sin(a) * .985, 4, .026, glow('#ffe9a6', 1.4))
    with moved(.14, .15, 0, .9):
        grand(ivory, None, g, 7.4)
    bench(1.0, 1.77, 7.2, .5, g, velvet('#c4253f'))
    # A candelabra and roses on the lid side.
    with turned(1.5, 1.52, rz=0):
        lathe(1.6, 1.42, 7, [(0, 0), (.09, 0), (.08, 2), (.05, 3), (.075, 10), (.1, 12), (.085, 12), (0, 10)], mat('#ffffff', .2, coat=1), 32)
        with ink(.6):
            for i in range(7):
                a = i * 2.4
                rr = 0 if i == 0 else .075
                ball(1.6 + math.cos(a) * rr, 1.42 + math.sin(a) * rr, 21 - (0 if i == 0 else 2), .055, mat('#e8264f' if i % 2 else '#ff5d7f', .6))
            for i in range(4):
                leaf((1.6, 1.42, 13), i * 90 + 20, .16, 8, 4, .05, mat('#3da352', .5))


def grand_fountain():
    stone, g = veined('#fbf6ee', '#d9c9b0', 2.4, .05, .3, .4), gold()
    water = watery('#22aef0', '#d8f9ff', 6)
    lathe(1, 1, 0, [(0, 0), (.99, 0), (.99, 3), (.92, 4), (.9, 13), (0, 13)], stone, 96)
    lathe(1, 1, 12.6, [(.8, 0), (.95, 0), (.98, 1.6), (.95, 4), (.82, 4), (.8, 3), (.8, 0)], g, 96)
    cyl(1, 1, 13, .82, 1.4, water, 0)
    for i in range(12):
        a = i / 12 * math.tau
        o = box(-.05, -.02, 5, .1, .04, 6.6, g, .015)
        turn(o, 0, 0, 0, rz=-math.degrees(a) + 90)
        o.matrix_world.translation += at(1 + math.cos(a) * .912, 1 + math.sin(a) * .912)
    lathe(1, 1, 13, [(0, 0), (.24, 0), (.24, 2), (.14, 4), (.11, 13), (.16, 20), (.13, 22), (.34, 27), (.5, 30.4), (.52, 32.6), (.46, 32.6), (.42, 31), (0, 31)], stone, 96)
    hoop(1, 1, 45.4, .505, .028, g)
    cyl(1, 1, 43.6, .45, 1.2, water, 0)
    lathe(1, 1, 44, [(0, 0), (.13, 0), (.08, 3), (.065, 11), (.09, 15), (.2, 18), (.3, 20.6), (.31, 22.2), (.26, 22.2), (.23, 21), (0, 21)], stone, 96)
    hoop(1, 1, 66, .298, .022, g)
    cyl(1, 1, 64.6, .25, .9, water, 0)
    lathe(1, 1, 65, [(0, 0), (.07, 0), (.045, 3), (.045, 8), (.08, 10), (.05, 11.6), (0, 11.6)], g)
    with turned(1, 1, rz=45):
        star(1, 1, 82.5, .19, g, .09)
    jet = mat('#e4fbff', .1, coat=1, alpha=.92, emit=.55)
    foam = mat('#f2fdff', .3, emit=.4)
    with ink():
        for i in range(10):
            a = (i + .5) / 10 * math.tau
            c, s = math.cos(a), math.sin(a)
            tube([(1 + c * .47, 1 + s * .47, 46), (1 + c * .57, 1 + s * .57, 44.4), (1 + c * .645, 1 + s * .645, 34), (1 + c * .67, 1 + s * .67, 15)], .018, jet)
            cyl(1 + c * .67, 1 + s * .67, 14.5, .07, .6, foam, 0, verts=20)
        for i in range(6):
            a = (i + .25) / 6 * math.tau
            c, s = math.cos(a), math.sin(a)
            tube([(1 + c * .28, 1 + s * .28, 66.6), (1 + c * .33, 1 + s * .33, 65), (1 + c * .365, 1 + s * .365, 57), (1 + c * .38, 1 + s * .38, 45)], .014, jet)
            cyl(1 + c * .38, 1 + s * .38, 44.9, .045, .5, foam, 0, verts=20)


def champagne_bar():
    black, g, white = mat('#2a2140', .25, coat=.7), gold(), veined('#fffaf2', '#d8c6ad', 2.6)
    mirror = mat('#ffdf9a', .3, emit=.55)
    # Back cabinet: a glowing wall of champagne in a gold frame.
    box(.04, 0, 0, 2.92, .3, 24, black, .02)
    for i in range(5):
        box(.12 + i * .56, .285, 3, .52, .03, 18, mat('#3b3059', .25, coat=.7), .015)
        ball(.38 + i * .56, .325, 12, .022, g)
    box(.02, 0, 24, 2.96, .32, 2.2, g, .02)
    box(.06, .02, 26, 2.88, .04, 42, mirror, .005)
    for x in (.04, 1.46, 2.88):
        box(x, .01, 26, .08, .24, 42, g, .015)
    for z in (45.6,):
        box(.08, .03, z, 2.84, .2, 1.6, g, .01)
    green, foil = mat('#1f7a45', .12, coat=1, emit=.06), mat('#ffd05a', .25, .9)
    for z in (26.2, 47.2):
        for i in range(15):
            x = .2 + i * .186
            if abs(x - 1.5) < .08:
                continue
            bottle(x, .15, z, 16.5, green if i % 3 else mat('#2b2140', .15, coat=1), foil, .054)
            with ink():
                box(x - .035, .196, z + 3, .07, .012, 4.4, mat('#fff3cf', .6), .004)
    box(0, 0, 68, 3, .32, 4, g, .025)
    # The sign on top.
    box(.62, .08, 72, 1.76, .1, 15, black, .03)
    box(.6, .07, 71.4, 1.8, .09, 16.2, g, .035)
    with ink(.4):
        lettering('CHAMPAGNE', 1.5, .185, 79.6, 8, glow('#ffe9a6', 1.1), depth=.012, width=1.6)
    # Counter: white marble, gold frames, dark top.
    box(.04, .48, 0, 2.92, .44, 27, white, .025)
    box(.02, .46, 0, 2.96, .48, 2.6, g, .012)
    for i in range(5):
        x = .1 + i * .565
        with ink(.6):
            for a, b, w, h in ((x, 6, .5, 1.2), (x, 22, .5, 1.2)):
                box(a, .915, b, w, .022, h, g, .004)
            for a in (x, x + .47):
                box(a, .915, 6, .03, .022, 17, g, .004)
            panel([(x + .25, 9), (x + .33, 14.5), (x + .25, 20), (x + .17, 14.5)], .94, .03, g, .01)
    box(0, .42, 27, 3, .56, 3.4, black, .03)
    box(-.005, .965, 27, 3.01, .024, 1.4, g, .006)
    # A tower of coupes and two ice buckets.
    with ink(.45):
        for row, (n, z) in enumerate(((5, 30.4), (3, 38.4), (1, 46.4))):
            for i in range(n):
                for j in range(2 if n == 5 else 1):
                    coupe(1.5 + (i - (n - 1) / 2) * .1, .7 + (j - .5) * .1 if n == 5 else .7, z, 8.6)
    for x, t in ((.5, -14), (2.5, 14)):
        lathe(x, .7, 30.4, [(0, 0), (.09, 0), (.13, 9), (.14, 9), (.12, 9.4), (.11, 7), (0, 7)], chrome(), 40)
        hoop(x, .7, 38, .135, .012, g)
        with turned(x, .7, 34, ry=t):
            bottle(x, .7, 33, 17, green, foil, .05)
        with ink(.4):
            for i in range(6):
                a = i * 1.1
                turn(box(x + math.cos(a) * .07 - .025, .7 + math.sin(a) * .07 - .025, 38, .05, .05, 2, mat('#dff6ff', .1, coat=1, emit=.2), .01), x, .7, 38, rz=i * 25)
    for x in (.95, 2.05):
        coupe(x, .74, 30.4, 9)


def red_carpet():
    red, g = velvet('#d11f38'), velvet('#f4bc3c')
    slab(rounded(.02, .1, 1.96, .8, .03), 0, 1.6, velvet('#8a1228'), .012)
    slab(rounded(.05, .13, 1.9, .74, .02), .2, 1.6, g, .004)
    slab(rounded(.05, .19, 1.9, .62, .02), .2, 1.75, red, .004)
    slab(rounded(.05, .235, 1.9, .02, .008), .2, 1.9, g, .002)
    slab(rounded(.05, .745, 1.9, .02, .008), .2, 1.9, g, .002)
    with ink(.4):
        lettering('VIP', 1, .5, 2.2, 13, g, face='up', depth=.004, bevel=.003)
        for x in (.36, 1.64):
            pts = []
            for i in range(10):
                a = i * math.pi / 5
                r = .12 if i % 2 == 0 else .052
                pts.append((x + math.sin(a) * r, .5 - math.cos(a) * r))
            slab(pts, 1.6, .7, g, .004)
    with ink():
        for y in [.15 + i * .05 for i in range(15)]:
            for x, d in ((.03, -.05), (1.97, .05)):
                tube([(x, y, 1.2), (x + d * .5, y, .6)], .014, mat('#ffe3a0', .8))


def vip_booth():
    wine, deep, g = velvet('#c02345'), velvet('#7c1433'), gold()
    # A curved, channel-tufted back round a seat, on a gold plinth.
    outline = [(.06, .94), (.06, .3)] + [(.3 - .24 * math.cos(a), .3 - .24 * math.sin(a)) for a in [i / 8 * math.pi / 2 for i in range(9)]]
    outline += [(1.7 + .24 * math.sin(a), .3 - .24 * math.cos(a)) for a in [i / 8 * math.pi / 2 for i in range(9)]] + [(1.94, .94)]
    slab(outline, 0, 4, g, .02)
    slab([(1 + (x - 1) * .97, .5 + (y - .5) * .96) for x, y in outline], 4, 11, deep, .03)
    slab([(1 + (x - 1) * .8, .56 + (y - .56) * .84 + .05) for x, y in outline], 13, 6, velvet('#dd3a5c'), .055, 6)
    path = [(.13, .88), (.13, .72), (.13, .56), (.135, .4), (.18, .26), (.29, .17), (.44, .14), (.6, .135), (.76, .135), (.92, .135), (1.08, .135), (1.24, .135), (1.4, .135), (1.56, .14), (1.71, .17), (1.82, .26), (1.865, .4), (1.87, .56), (1.87, .72), (1.87, .88)]
    for i, (x, y) in enumerate(path):
        h = 31 if 4 <= i <= 15 else 31 - 2.6 * (4 - i if i < 4 else i - 15)
        o = cyl(x, y, 9, .092, h, wine, .05, verts=32)
    tube([(x, y, 41 if 4 <= i <= 15 else 41 - 2.6 * (4 - i if i < 4 else i - 15)) for i, (x, y) in enumerate(path)], .04, g)
    for x, y in ((.13, .9), (1.87, .9)):
        ball(x, y, 31, .062, g)
    # Cushions, and a round table with a bucket and candle.
    for x, t in ((.46, 12), (1.54, -12)):
        turn(box(x - .14, .28, 19.5, .28, .1, 10, velvet('#f5b83d'), .05, 6), x, .33, 20, rx=-12, ry=t)
    lathe(1, .72, 0, [(0, 0), (.17, 0), (.16, 1.6), (.04, 3), (.035, 19), (.1, 21), (0, 21)], g)
    cyl(1, .72, 20.6, .27, 2.2, mat('#2a2140', .15, coat=1), .015)
    hoop(1, .72, 21.6, .27, .014, g)
    lathe(.9, .7, 22.8, [(0, 0), (.065, 0), (.09, 7), (.08, 7), (0, 5)], chrome(), 32)
    with turned(.9, .7, 25, ry=-12):
        bottle(.9, .7, 24.6, 14, mat('#1f7a45', .12, coat=1), mat('#ffd05a', .25, .9), .042)
    cyl(1.12, .76, 22.8, .036, 5, mat('#fff1d6', .6, emit=.3), .008)
    with ink():
        lathe(1.12, .76, 27.8, [(0, 0), (.02, 1), (.014, 3), (0, 5)], glow('#ffcf5a', 2.4), 16)
    with ink(.5):
        coupe(1.02, .9, 22.8, 7)


def gem(gx, gy, z, r, h, colors, emit=.35):
    """A brilliant-cut stone, point down at z."""
    n = 8
    ring = lambda k, zz, off=0: [(gx + math.cos((i + off) / n * math.tau) * r * k, gy + math.sin((i + off) / n * math.tau) * r * k, z + zz) for i in range(n)]
    girdle, table, star_ = ring(1, h * .64), ring(.56, h, 0), ring(.84, h * .84, .5)
    with ink(.45):
        for i in range(n):
            j = (i + 1) % n
            c = lambda k: mat(colors[(i * 3 + k) % len(colors)], .06, coat=1, emit=emit)
            mesh([(gx, gy, z), girdle[i], girdle[j]], [(0, 1, 2)], c(0), smooth=False)
            mesh([girdle[i], girdle[j], star_[i]], [(0, 1, 2)], c(1), smooth=False)
            mesh([girdle[j], star_[j], table[j], star_[i]], [(0, 1, 2, 3)], c(2), smooth=False)
            mesh([table[i], table[j], star_[i]], [(0, 1, 2)], c(4), smooth=False)
        mesh(table, [tuple(range(n))], mat(lighten(colors[0], .5), .05, coat=1, emit=emit), smooth=False)


def diamond():
    plinth(26, veined('#2d2150', '#8a76c9', 3), gold(), .42)
    g = gold()
    slab(rounded(.24, .24, .52, .52, .1), 26, 5, velvet('#6b2fc0'), .06, 6)
    for x, y in ((.24, .24), (.76, .24), (.24, .76), (.76, .76)):
        ball(x, y, 27.6, .03, g)
    gem(.5, .5, 31, .235, 21, ['#8fe3ff', '#d6f7ff', '#59c4ff', '#ffffff', '#a9d6ff', '#c9b8ff', '#e9fbff'], .45)
    # The case: gold edges, faint glass, a gold cap.
    with ink():
        glas = mat('#d5f4ff', .02, coat=1, alpha=.1)
        box(.13, .855, 26, .74, .012, 36, glas, .001)
        box(.855, .13, 26, .012, .74, 36, glas, .001)
        panel([(.2, 30), (.3, 30), (.46, 58), (.36, 58)], .872, .003, mat('#ffffff', .3, alpha=.25, emit=.4), 0)
    for x, y in ((.13, .13), (.87, .13), (.13, .87), (.87, .87)):
        limb((x, y, 26), (x, y, 62), .02, g)
    box(.09, .09, 61, .82, .82, 4, g, .03)
    box(.2, .2, 65, .6, .6, 2.6, g, .03)
    ball(.5, .5, 70, .06, g)


def gold_slot():
    plinth(12, veined('#8e1f3c', '#e06c86', 3), gold(), .44)
    g, g2, dark = mat('#f7bd3c', .22, 1), mat('#ffd873', .25, .85), mat('#2a1b3d', .3, coat=.6)
    side = [(.16, 12), (.9, 12), (.9, 32), (.8, 36), (.74, 62), (.62, 68), (.16, 68)]
    # The cabinet is a side profile (gy, z) pushed along gx.
    verts = [(x, y, z) for x in (.14, .86) for y, z in side]
    n = len(side)
    faces = [tuple(range(n)), tuple(range(n, 2 * n))] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    mesh(verts, faces, g, .035, 4, smooth=True)
    with turned(.5, .77, 36, rx=0):
        box(.2, .72, 38.5, .6, .085, 19, g2, .02)
        box(.235, .775, 40.5, .53, .05, 15, dark, .012)
        for i in range(3):
            box(.265 + i * .162, .81, 42, .145, .025, 12, mat('#fffaf0', .3, coat=.4, emit=.3), .01)
            with ink(.35):
                lettering('7', .3375 + i * .162, .84, 48, 8, mat('#e0263f', .3, coat=.5, emit=.2), depth=.008)
    box(.2, .86, 29, .6, .1, 3.4, g2, .02)
    with ink(.6):
        for i, c in enumerate(('#e0263f', '#ffffff', '#3b82f6')):
            cyl(.32 + i * .18, .91, 32, .042, 2, mat(c, .3, coat=.6, emit=.25), .008)
    box(.26, .885, 15.4, .48, .05, 10, dark, .02)
    for x, y, z in ((.38, .93, 16.6), (.5, .95, 16.6), (.62, .93, 16.6), (.45, .94, 18.6), (.56, .94, 18.8)):
        limb((x, y - .01, z), (x, y + .02, z), .055, g2)
    # Lever, crown, star.
    limb((.86, .5, 40), (.95, .5, 40), .05, g2)
    limb((.94, .5, 40), (.94, .56, 58), .024, chrome())
    ball(.94, .565, 60, .058, mat('#e0263f', .2, coat=1))
    box(.12, .14, 67, .76, .56, 4, g2, .03)
    with turned(.5, .42, rz=0):
        star(.5, .42, 77.5, .16, g2, .09)


def wheel(cx, cy, z, r, w):
    """A car wheel standing on z, its axle along gy."""
    c = z + r / PX
    limb((cx, cy - w / 2, c), (cx, cy + w / 2, c), r, mat('#241d33', .7), verts=48, bevel=.02)
    for s in (-1, 1):
        limb((cx, cy + s * (w / 2 - .012), c), (cx, cy + s * (w / 2 + .008), c), r * .68, mat('#4a4163', .3, .6), verts=40)
        for i in range(5):
            a = i / 5 * math.tau
            limb((cx, cy + s * (w / 2 + .01), c), (cx + math.cos(a) * r * .6, cy + s * (w / 2 + .01), c + math.sin(a) * r * .6 / PX), r * .1, gold())
        torus(cx, cy + s * (w / 2 + .006), c, r * .66, r * .07, gold(), (math.radians(90), 0, 0))
        limb((cx, cy + s * w / 2, c), (cx, cy + s * (w / 2 + .025), c), r * .17, gold())


def showcase_car():
    round_stage(7, mat('#33264f', .22, coat=.8), gold())
    cyl(1, 1, 7, .82, .5, mat('#55427f', .15, coat=1), 0)
    hoop(1, 1, 7.4, .82, .012, gold())
    with ink():
        for i in range(14):
            a = (i / 14) * math.tau
            ball(1 + math.cos(a) * .985, 1 + math.sin(a) * .985, 4, .03, glow('#ffe9a6', 1.6))
    red, dark, glas = mat('#ee1c3a', .16, coat=1), mat('#241d33', .4), mat('#23355f', .06, coat=1)
    with turned(1, 1, rz=-14):
        with moved(1, 1, 7.5):
            def ring(x, w, b, s, t, k=.55):
                # Cross-section from the sill up to the bonnet: sill, flank, shoulder, top.
                return [(x, -w * .86, b), (x, -w, b + (s - b) * .35), (x, -w * .97, s - 1), (x, -w * k, t), (x, w * k, t), (x, w * .97, s - 1), (x, w, b + (s - b) * .35), (x, w * .86, b)]
            body = [ring(-.84, .3, 7, 13, 14.5), ring(-.8, .36, 4, 15.5, 17), ring(-.55, .405, 3, 17.5, 18.6), ring(-.2, .37, 2.6, 15, 17.6), ring(.12, .37, 2.6, 14, 16.4), ring(.46, .4, 3, 14.2, 14.6), ring(.74, .36, 3.4, 10, 11), ring(.86, .26, 4.4, 7.4, 8.2)]
            shell = loft(body, red, 3)
            for x, side in ((-.52, -1), (-.52, 1), (.5, -1), (.5, 1)):
                bpy.ops.mesh.primitive_cylinder_add(radius=.2, depth=.24, vertices=48, location=at(x, side * .4, .168 / PX), rotation=(math.radians(90), 0, 0))
                cut = bpy.context.object
                cut.data.materials.append(dark)
                cut.hide_render = True
                b = shell.modifiers.new('arch', 'BOOLEAN')
                b.object = cut
                b.operation = 'DIFFERENCE'
                b.solver = 'EXACT'
            # Greenhouse: dark glass with a red roof panel.
            cabin = [ring(-.5, .3, 14, 18, 18.4, .7), ring(-.36, .3, 14, 24, 25.6, .66), ring(-.08, .29, 14, 25.4, 27, .66), ring(.12, .29, 13, 21, 22.6, .7), ring(.33, .29, 12.6, 14.6, 15, .8)]
            loft(cabin, glas, 2)
            roof = [ring(-.44, .26, 22.6, 23.4, 24.4, .74), ring(-.34, .268, 24.4, 25.6, 26.9, .7), ring(-.1, .262, 25.6, 26.7, 28.1, .7), ring(.03, .25, 24.2, 25.2, 26, .74)]
            loft(roof, red, 2)
            for s in (-1, 1):
                for x in (-.52, .5):
                    wheel(x, s * .345, 0, .168, .14)
                with ink(.6):
                    # Headlights, tail lights, intakes, mirrors.
                    turn(box(.6, s * .24 - .07, 11.2, .16, .13, 2, glow('#fff3c8', 1.4), .02), .68, s * .24, 12, ry=9, rz=-s * 16)
                    box(-.86, s * .2 - .09, 12.6, .05, .18, 2, glow('#ff4a3a', 1.6), .012)
                    limb((.18, s * .3, 18.6), (.16, s * .37, 19.6), .014, dark)
                    ball(.155, s * .4, 20, .04, red, .7)
                    box(-.3, s * .372 - .012, 7.4, .22, .024, 5, dark, .01)
            box(.8, -.16, 4.6, .07, .32, 2.2, dark, .015)
            box(-.86, -.3, 3.6, .05, .6, 3, dark, .015)
            for y in (-.09, .09):
                limb((-.86, y, 6), (-.9, y, 6), .03, chrome())
            # Rear wing on two struts that stand on the deck.
            for y in (-.24, .24):
                limb((-.72, y, 17), (-.74, y, 23.4), .016, dark)
            box(-.84, -.37, 23, .18, .74, 1.5, red, .015)
            for s in (-1, 1):
                box(-.85, s * .37 - .01, 21.4, .2, .02, 4, dark, .006)
            # A white racing stripe down the bonnet.


def swan():
    ice = [mat(c, .08, coat=1, emit=.3) for c in ('#9fe0ff', '#c9f1ff')]
    clear = mat('#d9f6ff', .05, coat=1, emit=.35)
    lathe(.5, .5, 0, [(0, 0), (.33, 0), (.33, 2.4), (.24, 4.4), (.13, 7), (.1, 12), (.14, 16), (.3, 18.6), (0, 18.6)], veined('#f4f7ff', '#b8c6e6', 3), 64)
    hoop(.5, .5, 1.4, .33, .016, chrome())
    lathe(.5, .5, 18, [(0, 0), (.36, 0), (.38, 1.2), (.38, 3), (.34, 3), (.33, 2), (0, 2)], chrome(), 64)
    with ink(.5):
        import random
        r = random.Random(3)
        for i in range(17):
            a = i / 17 * math.tau
            rr = .27 if i % 2 else .18
            c = (.5 + math.cos(a) * rr, .5 + math.sin(a) * rr)
            o = box(c[0] - .05, c[1] - .05, 20, .1, .1, 3.6, ice[i % 2], .02)
            turn(o, c[0], c[1], 21, rx=r.uniform(-20, 20), ry=r.uniform(-20, 20), rz=r.uniform(0, 90))
    with ink(.75):
        with turned(.5, .5, rz=18):
            # Body, a swept S neck, folded wings that stand up behind.
            rings = []
            for x, w, zc, h in ((.12, .02, 33, 1.4), (.22, .1, 31, 4.6), (.38, .165, 29.6, 6.6), (.56, .17, 29.4, 6.6), (.7, .12, 30.4, 5.4), (.79, .04, 31.6, 3)):
                rings.append([(x, .5 + math.cos(k / 12 * math.tau) * w, zc + math.sin(k / 12 * math.tau) * h) for k in range(12)])
            loft(rings, ice[1])
            neck = [(.7, .5, 31), (.86, .5, 35), (.86, .5, 42), (.74, .5, 47), (.68, .5, 53), (.74, .5, 59), (.83, .5, 59)]
            tube(neck, .05, ice[1])
            ball(.8, .5, 59.4, .064, clear)
            limb((.83, .5, 59), (.95, .5, 56.8), .034, mat('#ffb347', .3, coat=.6, emit=.2), .012)
            for s in (-1, 1):
                ball(.825, .5 + s * .054, 60.4, .012, mat('#231d33', .2))
                # Three rows of feathers a side, swept back over the tail.
                for row, (n, up, ln, w) in enumerate(((4, 25, .5, .085), (4, 16, .42, .08), (3, 8, .33, .075))):
                    for i in range(n):
                        leaf((.66 - i * .07, .5 + s * (.1 + row * .035), 32.5 - row * 1.6), 180 - s * (8 + row * 5 - i * 3), ln - i * .045, up - i * 2, 4, w, ice[(i + row) % 2], fold=-.12, tip=.85)
            for i in range(3):
                leaf((.2, .5, 32), 180 + (i - 1) * 22, .16, 7, 0, .06, ice[i % 2], fold=.1)


def dj_booth():
    black, g = mat('#282040', .3, coat=.6), gold()
    pink, cyan, viol = glow('#ff3fc8', 1.9), glow('#33e4ff', 1.8), glow('#8a5bff', 1.7)
    # Speaker stacks on both sides.
    for x in (.02, 1.62):
        box(x, .16, 0, .36, .5, 60, black, .035, 5)
        for z, r in ((14, .125), (34, .125), (50, .07)):
            limb((x + .18, .65, z), (x + .18, .69, z), r, mat('#4a3d70', .4))
            limb((x + .18, .675, z), (x + .18, .7, z), r * .78, mat('#17111f', .6))
            ball(x + .18, .69, z, r * .34, g)
            with ink():
                torus(x + .18, .7, z, r * .95, .013, pink if z == 34 else cyan, (math.radians(90), 0, 0))
    # The desk with its LED front (the client animates bars over it).
    box(.4, .3, 0, 1.2, .56, 30, black, .035, 5)
    box(.45, .855, 4, 1.1, .02, 22, mat('#120c22', .2, coat=1), .015)
    with ink():
        for i in range(11):
            h = (12, 17, 20, 20, 17, 20, 20, 20, 17, 15, 12)[i]
            for k in range(int(h / 2.4)):
                box(.49 + i * .094, .872, 5.6 + k * 2.4, .072, .008, 1.7, (viol, pink, cyan)[min(2, k // 3)], .002)
        tube([(.42, .87, 2), (1.58, .87, 2)], .014, pink)
        tube([(.4, .87, 29.4), (1.6, .87, 29.4)], .014, cyan)
    box(.36, .26, 30, 1.28, .64, 2.6, mat('#3a3059', .25, coat=.8), .03)
    # Two decks, a mixer, a laptop, headphones.
    for x in (.63, 1.37):
        box(x - .22, .37, 32.6, .44, .44, 2, mat('#4d4177', .3, coat=.5), .02)
        cyl(x, .59, 34.6, .185, 1.1, mat('#17111f', .15, coat=1), .006)
        with ink():
            for r in (.15, .115):
                hoop(x, .59, 35.8, r, .003, mat('#7a6fa3', .4))
            hoop(x, .59, 34.9, .196, .009, cyan if x < 1 else pink)
        cyl(x, .59, 35.7, .062, .3, mat('#ff6f3d' if x < 1 else '#ffd23f', .4), .002)
        cyl(x, .59, 35.8, .012, 1.4, chrome(), .002)
        tube([(x + .17, .42, 37), (x + .165, .56, 37), (x + .1, .66, 36.4)], .011, chrome(), smooth=False)
        cyl(x + .17, .42, 34.6, .03, 2.6, chrome(), .005)
    box(.87, .38, 32.6, .26, .42, 3, mat('#5b4d8a', .3, coat=.5), .02)
    with ink(.4):
        for i in range(3):
            for j in range(3):
                cyl(.925 + i * .075, .45 + j * .07, 35.6, .017, 1.4, (glow('#ffe14a', .9), pink, cyan)[(i + j) % 3], .003, verts=16)
            box(.91 + i * .075, .66, 35.6, .03, .1, .6, mat('#17111f', .4), .003)
            box(.905 + i * .075, .68 + i * .02, 36, .04, .025, 1.4, chrome(), .004)
    lid = box(.84, .3, 34, .32, .02, 11, mat('#b9b4cf', .3, .7), .01)
    turn(lid, 1, .3, 34, rx=14)
    limb((1.0, .32, 33), (1.0, .32, 36), .03, mat('#b9b4cf', .3, .7))
    # Light bar overhead on two poles, with four spots.
    for x in (.2, 1.8):
        limb((x, .3, 60), (x, .3, 84), .024, chrome())
    limb((.12, .3, 83), (1.88, .3, 83), .03, chrome())
    for i, c in enumerate(('#ff3fc8', '#33e4ff', '#ffe14a', '#8a5bff')):
        x = .42 + i * .387
        limb((x, .3, 82), (x, .4, 76), .055, black, .075)
        with ink():
            limb((x, .398, 76.2), (x, .41, 75.6), .062, glow(c, 1.8))


#: The wheel's centre height and radius (also in app/utils/floor/decor-view.ts).
WHEEL_Z, WHEEL_R = 66, 1.24
CABINS = ('#ff4f6d', '#ffc531', '#2fb8ff', '#8a5bff')


def ferris_base():
    deck = mat('#5d2a86', .35, coat=.5)
    slab(rounded(.03, .03, 1.94, 1.94, .24, 8), 0, 4, mat('#33264f', .3, coat=.6), .02)
    slab(rounded(.08, .08, 1.84, 1.84, .2, 8), 4, 1.6, deck, .015)
    tube([(x, y, 4.4) for x, y in rounded(.05, .05, 1.9, 1.9, .22, 6)], .02, gold(), cyclic=True)
    with ink():
        for x, y in rounded(.03, .03, 1.94, 1.94, .24, 1):
            ball(x, y, 2.4, .03, glow('#ffe9a6', 1.5))
        for i in range(1, 9):
            ball(.2 + i * .18, 1.975, 2.4, .026, glow('#ffe9a6', 1.5))
            ball(1.975, .2 + i * .18, 2.4, .026, glow('#ffe9a6', 1.5))
    # Steps up at the front, with a ticket box beside them.
    box(.8, 1.86, 0, .4, .12, 2.6, gold(), .015)


def ferris_frame(y):
    white = mat('#fff6ea', .3, coat=.6)
    for x in (.3, 1.7):
        limb((x, y + (y - 1) * .35, 5), (1, y, WHEEL_Z), .05, white, .034)
        cyl(x, y + (y - 1) * .35, 5, .085, 3, gold(), .015)
    limb((.6, y + (y - 1) * .2, 5 + (WHEEL_Z - 5) * .428), (1.4, y + (y - 1) * .2, 5 + (WHEEL_Z - 5) * .428), .026, white)
    limb((.44, y + (y - 1) * .28, 5 + (WHEEL_Z - 5) * .2), (1.56, y + (y - 1) * .28, 5 + (WHEEL_Z - 5) * .2), .026, white)
    limb((1, y - .05, WHEEL_Z), (1, y + .07, WHEEL_Z), .1, gold())


def gondola(gx, gy, z, c):
    """A cabin hanging from its pivot at (gx, gy, z)."""
    body, trim = mat(c, .25, coat=.8), mat('#fff6ea', .35, coat=.5)
    limb((gx, gy - .19, z), (gx, gy + .19, z), .022, gold())
    limb((gx, gy, z), (gx, gy, z - 4), .018, gold())
    lathe(gx, gy, z - 8, [(.2, 0), (.19, 1.4), (.1, 3.8), (0, 4.6)], body, 32)
    for a in range(4):
        t = a * math.pi / 2 + math.pi / 4
        limb((gx + math.cos(t) * .155, gy + math.sin(t) * .155, z - 16), (gx + math.cos(t) * .155, gy + math.sin(t) * .155, z - 7.6), .014, trim)
    lathe(gx, gy, z - 20.6, [(0, 0), (.12, 0), (.17, 1.6), (.185, 6), (.17, 6), (.15, 4), (0, 4)], body, 32)
    hoop(gx, gy, z - 14.8, .18, .014, trim)


def ferris_wheel():
    ferris_base()
    ferris_frame(.6)
    g = gold()
    for y in (.82, 1.18):
        for r, t in ((WHEEL_R, .034), (WHEEL_R * .82, .018)):
            torus(1, y, WHEEL_Z, r, t, g, (math.radians(90), 0, 0))
        for i in range(8):
            a = i / 8 * math.tau
            limb((1, y, WHEEL_Z), (1 + math.cos(a) * WHEEL_R, y, WHEEL_Z + math.sin(a) * WHEEL_R / PX), .014, mat('#fff6ea', .3, coat=.6))
        if y > 1:
            with ink():
                for i in range(24):
                    a = i / 24 * math.tau
                    ball(1 + math.cos(a) * WHEEL_R, y + .035, WHEEL_Z + math.sin(a) * WHEEL_R / PX, .03, glow('#fff0b4', 1.6))
    for i in range(8):
        a = i / 8 * math.tau
        gondola(1 + math.cos(a) * WHEEL_R, 1, WHEEL_Z + math.sin(a) * WHEEL_R / PX, CABINS[i % 4])
    ferris_frame(1.4)


def ferris_back():
    ferris_base()
    ferris_frame(.6)


def ferris_front():
    ferris_frame(1.4)


SPECIALS = {
    'golden-statue': (cat, 1, 1, 78),
    'jackpot-sign': (jackpot, 2, 1, 112),
    'aquarium': (aquarium, 2, 1, 74),
    'grand-piano': (grand_piano, 2, 2, 84),
    'grand-fountain': (grand_fountain, 2, 2, 92),
    'champagne-bar': (champagne_bar, 3, 1, 88),
    'red-carpet': (red_carpet, 2, 1, 4),
    'vip-booth': (vip_booth, 2, 1, 44),
    'diamond-display': (diamond, 1, 1, 74),
    'gold-slot': (gold_slot, 1, 1, 86),
    'showcase-car': (showcase_car, 2, 2, 42),
    'ice-sculpture': (swan, 1, 1, 66),
    'dj-booth': (dj_booth, 2, 1, 88),
    'ferris-wheel': (ferris_wheel, 2, 2, 122),
    # The moving wheel's parts: what stands behind it and in front of it, and its cabins (pivot at .5, .5, 24).
    'ferris-back': (ferris_back, 2, 2, 72),
    'ferris-front': (ferris_front, 2, 2, 72),
    **{f'ferris-cabin-{i}': ((lambda c: lambda: gondola(.5, .5, 24, c))(c), 1, 1, 28) for i, c in enumerate(CABINS)}
}
