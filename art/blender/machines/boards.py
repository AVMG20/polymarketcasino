"""Pegfall's board, the money wheel's stand, Limbo's launch pad and the Poly Masters diorama.
The numbers the client animates on (peg grid, wheel centre, pad, orbit) are repeated in
app/utils/floor/art/machines.ts: change both."""
from .kit import *
from . import heroes as H

# ── pegfall ────────────────────────────────────────────────────────────────

PLINKO_GY, PLINKO_Z = .5, 15
SLOT_COLORS = ['#ff3d8b', '#ff8a2e', '#ffd23f', '#4fd36b', '#3aa8ff']


def plinko():
    lv = S.level
    z0 = ground(2, 1, '#0b8aa3')
    h = 58 if lv < 3 else 72
    w = 56.0
    rows = 6 if lv < 3 else 7
    dx, top, gap = w / (rows + 3), 9, (h - 24) / rows
    c = body('#0fb5d6')
    # Counter with the prize tray.
    side([(.22, z0), (.86, z0), (.9, z0 + 2), (.9, 13), (.86, 15.5), (.22, 15.5)], .07, 1.86, c, .025, 4)
    b = Face(.07, .9, 14)
    b.plate(4, 1.4, 1.86 * 32 - 8, 7.4, .012, .03, trim('#ffd23f'), 3)
    b.plate(5.2, 2.6, 1.86 * 32 - 10.4, 5, .018, .03, mat('#ffe08a' if not S.gold else S.accent, .4, emit=.3), 2)
    for i in range(6):
        noink(b.shape(star(11 + i * 7.5, 5.1, 2.1, .45), .03, .02, mat('#ff3d8b' if not S.gold else '#ffe9a6', .4, emit=.2), .001))
    # The board: frame, night-blue field, glass pegs, prize bins.
    f = Face(.12, PLINKO_GY, PLINKO_Z + h)
    f.plate(-2.4, -3, w + 4.8, h + 4, -.02, .22, c, 6, .03)
    f.frame(0, 0, w, h, .0, .03, trim('#ffd23f'), 4)
    f.plate(.6, .6, w - 1.2, h - 1.2, -.005, .03, mat('#17337a' if not S.gold else '#2a1a52', .5, emit=.1), 4)
    noink(f.shape([(w / 2, 1), (w - 3, h - 10), (3, h - 10)], .0, .02, mat('#2455b8' if not S.gold else '#4a2f8a', .6, emit=.2), .001))
    peg = mat('#ffffff', .2, coat=1, emit=.25)
    for r in range(rows):
        for k in range(r + 3):
            noink(f.ball(w / 2 + (k - (r + 2) / 2) * dx, top + r * gap, 1.35, .02, peg))
    n = rows + 1
    y = top + rows * gap + 1
    for k in range(n):
        x = w / 2 + (k - rows / 2) * dx
        t = abs(k - rows / 2) / (rows / 2)
        col = SLOT_COLORS[round((1 - t) * 4)]
        noink(f.plate(x - dx / 2 + .5, y, dx - 1, 9.5, .05, .07, mat(col, .3, emit=.35, coat=.6) if not S.gold or t < .95 else rich_gold(), 1.2, .01))
    for k in range(n + 1):
        noink(f.plate(w / 2 + (k - (rows + 1) / 2) * dx - .35, y - 3.4, .7, 12.5, .07, .08, metal(), .3, .002))
    # Balls waiting in the tray.
    for i in range(3 if lv < 3 else 5):
        ball(.42 + i * .13, .74, 17.6, .055, mat(('#ffd23f', '#ff3d8b', '#4fd36b')[i % 3], .15, coat=1))
    zt = PLINKO_Z + h + 1
    if lv >= 2:
        # The funnel.
        lathe(1.0, .4, zt, [(0, 0), (.05, 0), (.05, 2), (.16, 7), (.17, 8.4), (.14, 8.4), (.05, 4), (0, 4)], metal())
        ball(1.0, .4, zt + 8.4, .085, mat('#ffd23f', .15, coat=1))
    if lv >= 3 and not S.icon:
        for x in (.42, 1.58):
            box(x - .05, .28, zt - 1, .1, .06, 14, metal(), .01)
        sign_board(.14, .32, zt + 11, 1.72, 16, body('#0a6f8a'), bulbs=8 if lv >= 4 else 0, depth=.14)
    if lv >= 4:
        f.bulbs((2, -1.4), (w - 2, -1.4), 9, 1.25, -.01)
        f.bulbs((-1, 10), (-1, h - 12), 5, 1.25, -.01)
        f.bulbs((w + 1, 10), (w + 1, h - 12), 5, 1.25, -.01)
    if lv >= 5:
        for gx in (.06, 1.94):
            cyl(gx, .3, z0, .075, 104 - z0, body('#0a6f8a'), .01)
            for i, z in enumerate((20, 36, 52, 68, 84)):
                noink(torus(gx, .3, z, .078, .022, mat(SLOT_COLORS[i], .4, emit=.9)))
            ball(gx, .3, 107, .1, mat('#ffd23f', .15, coat=1, emit=.15))
        for i, (x, z, r, col) in enumerate(((1, 0, .19, '#ffd23f'), (.68, 0, .13, '#ff3d8b'), (1.32, 0, .13, '#4fd36b'), (.44, 0, .09, '#3aa8ff'), (1.56, 0, .09, '#ff8a2e'))):
            ball(x, .29, zt + 27 + r / PX, r, mat(col, .12, coat=1) if not S.gold else rich_gold())


# ── money wheel ────────────────────────────────────────────────────────────

WHEEL_Z, WHEEL_GY = 52, .56


def wheel():
    lv = S.level
    z0 = ground(2, 1, '#c98a12')
    frame = body('#8b5cf6')
    # Podium: two steps, a star front.
    slab(rrect(.12, .14, 1.76, .76, .1), z0, 7, frame, .03)
    slab(rrect(.3, .22, 1.4, .54, .08), z0 + 6.8, 5, body('#6d3fe0'), .025)
    b = Face(.12, .9, z0 + 6.4)
    for i in range(7):
        noink(b.shape(star(6 + i * 7.4, 3, 2, .45), .015, .02, mat('#ffd23f' if not S.gold else S.accent, .4, emit=.4), .001))
    if lv >= 2:
        noink(tube([(.15, .905, z0 + 7), (1.85, .905, z0 + 7)], .012, gold()), tube([(1.885, .17, z0 + 7), (1.885, .87, z0 + 7)], .012, gold()))
    # A-frame legs up to the hub.
    leg = metal()
    for s in (-1, 1):
        capsule((1 + s * .52, .3, z0 + 11), (1, .36, WHEEL_Z), .055, leg)
        cyl(1 + s * .52, .3, z0 + 10, .1, 3, leg, .01)
    H.facing(1, .44, WHEEL_Z, .12, .2, leg)
    # The rim behind the spinning face.
    r = .78
    H.facing(1, WHEEL_GY - .04, WHEEL_Z, r + .1, .12, frame, .03, 96)
    ring = torus(1, WHEEL_GY - .03, WHEEL_Z, r + .055, .05, trim('#ffd23f'), (math.radians(90), 0, 0))
    n = 20
    for i in range(n):
        if lv < 2:
            break
        a = i / n * math.tau
        x, z = 1 + math.cos(a) * (r + .06), WHEEL_Z + math.sin(a) * (r + .06) / PX
        S.lights.append(scr(x, WHEEL_GY + .02, z))
        ball(x, WHEEL_GY + .01, z, .036, bulb_mat('#fff0b0' if lv >= 4 or S.gold else '#ffffff'))
    if S.icon:
        from . import parts
        with made() as m:
            parts.wheel()
        m.place(1, WHEEL_GY + .03, WHEEL_Z)
        with made() as m:
            parts.pointer()
        m.place(1, WHEEL_GY + .06, WHEEL_Z + 32)
    top = WHEEL_Z + (r + .1) / PX
    if lv >= 3 and not S.icon:
        sign_board(.3, .5, top + 9, 1.4, 16, body('#6d3fe0'), bulbs=7 if lv >= 4 else 0, depth=.14)
        for x in (.62, 1.38):
            box(x - .04, .38, WHEEL_Z + 24, .08, .08, top - WHEEL_Z - 12, metal(), .01)
    if lv >= 4:
        for gx in (.1, 1.9):
            cyl(gx, .34, z0, .095, 4, gold(), .01)
            cyl(gx, .34, z0 + 3, .068, 80, frame, .006)
            for i in range(6):
                noink(torus(gx, .34, z0 + 12 + i * 12, .07, .02, gold()))
            if lv >= 5:
                panel(star(gx, 96, .16, .45, 5, .16 / PX), .37, .06, rich_gold() if not S.gold else lacquer(S.accent), .012)
                capsule((gx, .34, 84), (gx, .34, 92), .02, gold())
            else:
                ball(gx, .34, z0 + 86, .09, gold())
    if lv >= 5:
        with made() as c:
            panel(star(0, 0, .26, .45, 5, .26 / PX), .0, .09, rich_gold(), .02)
            for s in (-1, 1):
                panel(star(s * .34, -3, .16, .45, 5, .16 / PX), .0, .07, rich_gold() if not S.gold else lacquer(S.accent), .014)
        c.place(1, .47, top + 33, .9, rz=0)


# ── limbo ──────────────────────────────────────────────────────────────────

#: The pad's top, clear of the tallest plinth.
PAD_Z = 12


def limbo():
    lv = S.level
    z0 = ground(2, 2, '#1f6f9c')
    steel, dark = mat('#8c95ab', .45, .7) if not S.gold else rich_gold(), mat('#474a63', .5)
    # The pad: stepped disc, hazard ring, flame trench.
    cyl(1, 1, z0, .92, 9.4 - z0, mat('#5b6482', .5) if not S.gold else rich_gold(), .03, verts=96)
    pad = made().__enter__()
    cyl(1, 1, 5, .84, 3.4, mat('#7a84a6', .45) if not S.gold else rich_gold(), .02, verts=96)
    n = 24
    for i in range(n):
        a0, a1 = i / n * math.tau, (i + 1) / n * math.tau
        noink(slab([(1 + math.cos(a) * r, 1 + math.sin(a) * r) for a, r in ((a0, .8), (a1, .8), (a1, .69), (a0, .69))], 8.2, .5, mat('#ffd23f' if i % 2 else '#231c36', .5), 0))
    cyl(1, 1, 8, .62, .9, body('#38bdf8'), .006, verts=96)
    cyl(1, 1, 8.4, .5, .9, mat('#26304f', .5), .004, verts=96)
    noink(torus(1, 1, 9.3, .4, .016, mat('#7dd3fc', .4, emit=1.2)))
    # The launch stand: a ring on four short arms.
    for i in range(4):
        a = i / 4 * math.tau + .78
        box(1 + math.cos(a) * .24 - .035, 1 + math.sin(a) * .24 - .035, 9, .07, .07, 4, steel, .008)
    noink(cyl(1, 1, 9, .17, .8, mat('#ff8a1e', .4, emit=.8), 0))
    pad.__exit__()
    pad.place(0, 0, PAD_Z - 8.8)
    if lv >= 2:
        # Mission control's board behind the pad.
        for x in (.62, 1.72):
            cyl(x, .12, z0, .075, 2.4, steel, .01)
            cyl(x, .12, z0, .036, 60, steel, 0)
        z = 46 if lv < 4 else 58
        sign_board(.44, .2, z, 1.44, 24, body('#1d5f94'), bulbs=7 if lv >= 4 else 0, depth=.14)
        if lv >= 4:
            for x in (.62, 1.72):
                cyl(x, .12, 58, .036, z - 56, steel, 0)
        if S.icon:
            f = Face(.44, .22, z + 24)
            f.text('100×', .72 * 32, 12, 11, .0, mat('#8fe0ff', .4, emit=.9), .02)
    if lv >= 3:
        # The gantry: a lattice tower with a service arm.
        red = lacquer('#ff5a3c') if not S.gold else rich_gold()
        x0, y0, s, h = .1, .52, .3, 74
        for x in (x0, x0 + s):
            for y in (y0, y0 + s):
                box(x - .025, y - .025, z0, .05, .05, h, red, .008)
        for k in range(5):
            za, zb = z0 + 4 + k * 14, z0 + 18 + k * 14
            for y in (y0, y0 + s):
                noink(tube([(x0, y, za if k % 2 else zb), (x0 + s, y, zb if k % 2 else za)], .014, red))
            for x in (x0, x0 + s):
                noink(tube([(x, y0, za if k % 2 else zb), (x, y0 + s, zb if k % 2 else za)], .014, red))
            box(x0 - .02, y0 - .02, zb - .8, s + .04, s + .04, 1.6, red, .006)
        box(x0 - .05, y0 - .05, z0 + h, s + .1, s + .1, 3, steel, .012)
        box(x0 + s, y0 + s * .5 - .05, 52, .36, .1, 4, red, .01)
        box(x0 + s + .32, y0 + s * .5 - .08, 50, .06, .16, 8, steel, .01)
        capsule((x0 + s / 2, y0 + s / 2, z0 + h + 2), (x0 + s / 2, y0 + s / 2, z0 + h + 13), .014, steel)
        ball(x0 + s / 2, y0 + s / 2, z0 + h + 14, .045, mat('#ff4d5e', .4, emit=1.8))
        S.lights.append(scr(x0 + s / 2, y0 + s / 2, z0 + h + 14))
        # A fuel line to the pad.
        tube([(.25, .84, 16), (.3, 1.05, 8), (.5, 1.16, 13), (.72, 1.08, 13)], .028, mat('#f2f4fa', .4))
    if lv >= 4:
        for i in range(16):
            a = i / 16 * math.tau
            if math.cos(a) + math.sin(a) > -.9:
                floor_bulb(1 + math.cos(a) * .885, 1 + math.sin(a) * .885, 10, 1.4, '#ffd873' if i % 2 else '#7dd3fc')
    if lv >= 5:
        # Fuel tanks and a floodlight.
        for x, y, c in ((1.78, .46, '#ffffff'), (1.78, .74, '#38bdf8')):
            lathe(x, y, z0, [(0, 0), (.11, 0), (.125, 3), (.125, 26), (.1, 31), (.05, 34), (0, 35)], body(c))
            noink(torus(x, y, z0 + 20, .127, .012, gold()), torus(x, y, z0 + 7, .127, .012, gold()))
        for x, r in ((.7, -14), (1.66, 14)):
            with made() as l:
                H.facing(0, 0, 0, .13, .1, dark_metal())
                noink(H.facing(0, .01, 0, .105, .1, mat('#fff3c4', .4, emit=1.4)))
            l.place(x, .16, 90, 1, rx=20, rz=r)
            capsule((x, .1, 82), (x, .1, 88), .02, steel)
            S.lights.append(scr(x, .2, 90))
    if S.icon:
        from . import parts
        with made() as m:
            parts.rocket()
        m.place(1, 1, 16)


# ── poly masters ───────────────────────────────────────────────────────────

BASIN_Z = 13


def polymasters():
    lv = S.level
    z0 = ground(2, 2, '#1f5f8a')
    rim = rrect(.08, .08, 1.84, 1.84, .4)
    slab(grow_(rim, .86), z0, 6, wood('#6b3a22') if not S.gold else rich_gold(), .03)
    slab(rim, 5, 9, wood('#a8622f') if not S.gold else rich_gold(), .04, 4)
    if lv >= 2:
        noink(tube([(x, y, 9.4) for x, y in grow_(rim, 1.004)], .016, metal(), cyclic=True, smooth=False))
    tube([(x, y, 14) for x, y in grow_(rim, .97)], .045, metal() if lv >= 3 or S.gold else wood('#c98545'), cyclic=True, smooth=False)
    # The sea, with foam round the island.
    slab(grow_(rim, .94), 11, 3.4, mat('#1f9be0', .08, coat=1, emit=.12), .004)
    with made() as isle:
        cx, cy = .98, .98
        def coast(r, wob=.07, n=40):
            return [(cx + math.cos(a) * r * (1 + wob * math.sin(a * 3 + .6) + wob * .6 * math.sin(a * 5)), cy + math.sin(a) * r * (1 + wob * math.sin(a * 3 + .6) + wob * .6 * math.sin(a * 5))) for a in [i / n * math.tau for i in range(n)]]
        noink(slab(coast(.64), 12.4, .4, mat('#8fe4ff', .3, emit=.2), 0), slab(coast(.59), 12.6, .4, mat('#ffffff', .5, emit=.1), 0))
        slab(coast(.55), 12, 3, mat('#ffe0a0', .9), .03)
        slab(coast(.44), 14, 3.4, mat('#5cc455', .9), .035)
        for x, y in ((1.62, .5), (.36, 1.5), (1.55, 1.62), (.42, .4), (1.75, 1.2)):
            noink(tube([(x - .08, y, 12.8), (x - .04, y + .03, 13), (x, y, 12.8), (x + .04, y + .03, 13), (x + .08, y, 12.8)], .009, mat('#d8f5ff', .4, emit=.3)))
        # The volcano, snow or fire on top.
        lathe(cx - .1, cy - .12, 16, [(.27, 0), (.2, 6), (.12, 14), (.085, 18), (.05, 17), (0, 16)], mat('#8a6a5a', .9), 24)
        noink(lathe(cx - .1, cy - .12, 16, [(.125, 13.6), (.088, 18.3), (.05, 17.3), (0, 16.3)], mat('#ff7a2e', .4, emit=1.2), 24))
        if lv >= 2:
            for x, y, s in ((1.3, .8, 1), (.72, 1.26, .8)):
                palm(x, y, 16, s)
        if lv >= 3:
            # The carrier the planes try to land on.
            side_ = [(1.02, 1.5), (1.62, 1.5), (1.78, 1.6), (1.62, 1.7), (1.02, 1.7)]
            slab(side_, 11.5, 4.6, mat('#7c8aa5', .5) if not S.gold else rich_gold(), .02)
            noink(slab(grow_(side_, .9), 16, .5, mat('#3a4258', .7), 0))
            for i in range(4):
                noink(box(1.1 + i * .14, 1.59, 16.4, .08, .02, .4, mat('#ffffff', .5, emit=.3), 0))
            box(1.2, 1.49, 16, .16, .07, 6, mat('#aab4cc', .5) if not S.gold else rich_gold(), .01)
            capsule((1.28, 1.52, 22), (1.28, 1.52, 27), .01, dark_metal())
            noink(panel([(1.28, 27), (1.38, 25.6), (1.28, 24.2)], 1.525, .01, mat('#ff3b4e', .5), 0))
        if lv >= 4:
            # A lighthouse, and buoys with lamps.
            lx, ly = .4, .62
            slab([(lx + math.cos(i / 9 * math.tau) * .14, ly + math.sin(i / 9 * math.tau) * .13) for i in range(9)], 12, 3, mat('#8d8794', .9), .02)
            for i in range(4):
                cyl(lx, ly, 15 + i * 5.4, .078 - i * .006, 5.5, mat('#ffffff', .4) if i % 2 == 0 else lacquer('#ff3b4e'), 0, top=.072 - i * .006)
            cyl(lx, ly, 36.6, .075, 1.4, dark_metal(), .004)
            noink(cyl(lx, ly, 38, .045, 5, mat('#fff3b0', .4, emit=2), 0))
            cyl(lx, ly, 43, .07, 4, lacquer('#ff3b4e'), .004, top=.01)
            S.lights.append(scr(lx, ly, 40.5))
            for x, y in ((1.7, .32), (.32, 1.68), (1.8, 1.05)):
                lathe(x, y, 12, [(0, 0), (.055, 0), (.055, 2), (.02, 8), (0, 8)], lacquer('#ff3b4e'))
                floor_bulb(x, y, 21, 1.4)
        if lv >= 5:
            # Clouds on brass rods, and the name on an arch behind.
            for x in (.14, 1.86):
                # The posts stand on the plinth, outside the basin's round corners (`isle` is lifted 2 px).
                cyl(x, .1, z0 - 2, .032, 81 - z0, gold(), 0)
                cyl(x, .1, z0 - 2, .062, 2.4, gold(), .008)
            sign_board(.1, .15, 70, 1.8, 17, body('#1376b8'), bulbs=8, depth=.14)
            cloud = mat('#ffffff', .8, emit=.12)
            for x, y, z, s in ((.3, .14, 92, 1.0), (1.66, .14, 91, 1.15)):
                blob([(x, y, z, .11 * s), (x - .12 * s, y, z - 2, .08 * s), (x + .13 * s, y, z - 2, .085 * s), (x + .04, y + .05, z + 2.4, .08 * s)], cloud, .022)
    isle.place(0, 0, 2)
    S.lights = [(x, y - 2) for x, y in S.lights]
    if S.sign:
        S.sign = (*S.sign[:2], S.sign[2] + 2, *S.sign[3:])
    if S.icon:
        from . import parts
        with made() as m:
            parts.plane()
        m.place(1.25, 1.2, 50, 1.9, rz=-30, rx=-14)


def grow_(pts, k, cx=1, cy=1):
    return [(cx + (x - cx) * k, cy + (y - cy) * k) for x, y in pts]


def palm(gx, gy, z, s=1.0):
    bark, leaf = mat('#a9713c', .8), mat('#2fae4a', .6)
    taper([(gx, gy, z), (gx + .03 * s, gy, z + 8 * s), (gx + .09 * s, gy - .02, z + 16 * s)], [.035 * s, .026 * s, .02 * s], bark)
    tx, ty, tz = gx + .09 * s, gy - .02, z + 16 * s
    for i in range(6):
        a = i / 6 * math.tau + .3
        dx, dy = math.cos(a) * .19 * s, math.sin(a) * .19 * s
        taper([(tx, ty, tz), (tx + dx * .5, ty + dy * .5, tz + 3.4 * s), (tx + dx, ty + dy, tz - 1.5 * s)], [.018 * s, .045 * s, .004], leaf)
    noink(ball(tx + .02, ty + .03, tz - .6, .026 * s, mat('#6b3f1d', .6)))
