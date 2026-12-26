"""
Room fixtures: `render.sh rooms [pieces…]`. The cashier cage per level, the
builder's desk, lamps, ropes, signs, scaffolding and the Rooftop's balustrade.

Things a figure stands inside come in two sprites (`cage-3-back`, `cage-3`):
the client draws the figure between them. Boards are blank, the client
letters them. Pieces the client tints are modelled in white;
the walls (rooms_walls.py) are shading it lays over its own colours.
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from decor_kit import *

BARREL = ('#8a5233', '#8f5636', '#7c2b40', '#7c2b40', '#1f6350', '#2a2036')
CHIPS = ('#3b82f6', '#e11d48', '#16a34a', '#f59e0b', '#8b5cf6')


def stack(x, y, z, n, c, r=.055):
    """A stack of casino chips."""
    for i in range(n):
        cyl(x, y, z + i * 1.5, r, 1.5, mat(c if i % 2 == 0 else lighten(c, .55), .35, coat=.4), .003, verts=24)


def ingot(x, y, z):
    m = mat('#ffc83d', .2, 1)
    v = [(x, y, z), (x + .17, y, z), (x + .17, y + .1, z), (x, y + .1, z), (x + .025, y + .02, z + 3.6), (x + .145, y + .02, z + 3.6), (x + .145, y + .08, z + 3.6), (x + .025, y + .08, z + 3.6)]
    mesh(v, [(0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], m, .008)


def cage_wall(lv):
    c = BARREL[lv]
    if lv < 2:
        return grained(c, scale=(12, 12, 1.4), rough=.55)
    return velvet(c) if lv < 5 else mat(c, .25, coat=.7)


def cage_trim(lv):
    return gold() if lv >= 3 else brass() if lv == 2 else grained('#c98a55', scale=(1.4, 9, 9))


def cage_back(lv):
    wall, trim = cage_wall(lv), cage_trim(lv)
    # A plinth floor, the back and side walls with a wainscot, a lit back.
    box(0, 0, 0, 2, 1.94, 1.6, grained('#6b3f28', scale=(1.4, 9, 9)) if lv < 3 else mat('#33264f', .3, coat=.6), .015)
    box(.03, .03, 1, 1.94, .15, 69, wall, .015)
    box(.03, .15, 1, .15, 1.2, 69, wall, .015)
    if lv >= 2:
        for i in range(7):
            box(.24 + i * .245, .17, 30, .2, .02, 34, mat(lighten(BARREL[lv], .1), .5), .008)
    box(.18, .16, 1, 1.79, .035, 22, trim if lv < 2 else mat(darken(BARREL[lv], .3), .4, coat=.4), .008)
    box(.18, .16, 22, 1.79, .05, 1.6, trim, .005)
    # Shelves of chips, then gold bars from level 3.
    rows = 2 if lv == 0 else 3
    for row in range(rows):
        z = 31 + (rows - 1 - row) * 12.4
        box(.26, .17, z, 1.6, .22, 1.8, trim if lv >= 3 else grained('#a8693f', scale=(1.4, 9, 9)), .008)
        if lv >= 3 and row >= rows - (1 if lv == 3 else 2):
            for i in range(7):
                ingot(.32 + i * .215, .24, z + 1.8)
            if lv >= 4:
                for i in range(6):
                    ingot(.425 + i * .215, .24, z + 5.4)
        else:
            for i in range(11):
                stack(.34 + i * .144, .28, z + 1.8, 3 + (i * 5 + row * 3) % 4, CHIPS[(i + row) % 5], .052)
    if lv >= 1:
        # A warm strip light over the shelves.
        with ink():
            box(.25, .18, 66.4, 1.6, .05, 1.2, glow('#ffe3a0', 1.2), .003)
    # A vault door on the side wall for the richer cages.
    if lv >= 3:
        limb((.18, .82, 40), (.24, .82, 40), .26, mat('#b9bfd0', .22, 1), verts=48)
        torus(.24, .82, 40, .25, .022, trim, (0, math.radians(90), 0))
        for i in range(3):
            a = i * math.pi / 3
            limb((.27, .82 - math.cos(a) * .14, 40 - math.sin(a) * .14 / PX), (.27, .82 + math.cos(a) * .14, 40 + math.sin(a) * .14 / PX), .014, trim)
        ball(.27, .82, 40, .045, trim)


def cage_bulbs(lv):
    """The same points as cageLights() in app/utils/floor/art/props.ts."""
    out = []
    if lv >= 2:
        n = 9 if lv >= 3 else 7
        out += [(.24 + i * 1.52 / (n - 1), 1.46, 96) for i in range(n)]
    if lv >= 4:
        out += [(x, 1.46, z) for x in (.22, 1.78) for z in (82, 89)]
        out += [(.1 + i * .225, 1.52, 73) for i in range(9)]
        out += [(2.01, 1.5 - i * .25, 73) for i in range(1, 6)]
    return out


def cage_front(lv):
    wall, trim = cage_wall(lv), cage_trim(lv)
    bars = gold() if lv >= 3 else brass()
    # The counter.
    front = [grained('#a5673d', scale=(1.4, 9, 9)), grained('#8c5330', scale=(1.4, 9, 9)), grained('#6e3a26', scale=(1.4, 9, 9)), veined('#f6efe4', '#c9b8a8', 2.6), veined('#1f5a48', '#8fd0b4', 2.6), mat('#2a2036', .2, coat=.9)][lv]
    box(.04, 1.32, 0, 1.92, .58, 27, front, .025)
    box(.02, 1.3, 0, 1.96, .62, 3, trim if lv >= 2 else grained('#6b3f28', scale=(1.4, 9, 9)), .012)
    if lv == 0:
        for i in range(1, 7):
            with ink(.4):
                box(.04 + i * .274, 1.897, 3, .012, .008, 23, mat('#5e3522', .8), .001)
    elif lv <= 2:
        for i in range(4):
            box(.1 + i * .455, 1.89, 6, .41, .03, 17, grained(lighten('#8c5330' if lv == 1 else '#6e3a26', .12), scale=(1.4, 9, 9)), .025)
            if lv == 2:
                ball(.305 + i * .455, 1.93, 14.5, .026, brass())
    else:
        for i in range(4):
            x = .09 + i * .463
            with ink(.6):
                for z in (6, 22.6):
                    box(x, 1.895, z, .43, .022, 1.2, trim, .004)
                for a in (x, x + .4):
                    box(a, 1.895, 6, .03, .022, 17.6, trim, .004)
                if lv == 5:
                    panel([(x + .215, 8.6), (x + .3, 14.8), (x + .215, 21), (x + .13, 14.8)], 1.925, .03, trim, .01)
                elif lv == 4:
                    ball(x + .215, 1.905, 14.6, .055, trim)
    box(-.01, 1.26, 27, 2.02, .7, 3, trim if lv >= 1 else grained('#c98a55', scale=(1.4, 9, 9)), .025)
    if lv >= 3:
        box(.05, 1.32, 29.4, 1.9, .56, .8, mat('#2a2036', .15, coat=1) if lv != 5 else mat('#5d2a86', .2, coat=1), .004)
    # A little brass tray under the window and the lamp.
    box(.8, 1.68, 30, .4, .18, 1, bars, .01)
    if lv >= 1:
        cyl(.2, 1.66, 30, .075, 1.6, bars, .01)
        limb((.2, 1.66, 31), (.2, 1.66, 38), .018, bars)
        o = lathe(.2, 1.66, 38, [(.15, 0), (.12, 3), (.03, 5), (0, 5), (0, 4.4), (.11, 2.4), (.14, 0), (.15, 0)], mat('#1f9a5c', .2, coat=1, emit=.15), 32)
        with ink():
            ball(.2, 1.66, 38.4, .06, glow('#ffe9a6', 1.6), .5)
    # The grille.
    for i in range(9):
        x = .08 + i * .23
        limb((x, 1.34, 30), (x, 1.34, 60), .02 if lv < 3 else .023, bars)
        if lv >= 1 and i < 8 and i not in (3, 4):
            with ink(.6):
                torus(x + .115, 1.34, 54.4, .062, .012, bars, (math.radians(90), 0, 0))
    box(.03, 1.29, 59, 1.94, .1, 2.6, bars, .01)
    for i in (3, 4):
        pass
    with ink(.7):
        arch = [(.72 + .46 * t, 1.35, 42 + 9 * math.sin(math.pi * t)) for t in [k / 12 for k in range(13)]]
        tube(arch, .018, bars)
    # Drapes tied back, at both ends of the window.
    if lv >= 3:
        cloth = velvet('#c4253f' if lv < 5 else '#7a3bb0')
        for s, x0 in ((1, .06), (-1, 1.94)):
            for k in range(4):
                x = x0 + s * (.03 + k * .06)
                tube([(x, 1.4, 60), (x - s * k * .025, 1.41, 50), (x0 + s * (.04 + k * .012), 1.42, 43), (x0 + s * (.03 + k * .03), 1.41, 31)], .036, cloth)
            ball(x0 + s * .055, 1.44, 43, .05, gold(), .7)
    # Corner post and roof.
    limb((1.93, 1.36, 30), (1.93, 1.36, 70), .035, bars if lv >= 2 else trim)
    limb((.07, 1.36, 30), (.07, 1.36, 70), .035, bars if lv >= 2 else trim)
    roof = mat(darken(BARREL[lv], .12), .5, coat=.3)
    if lv < 2:
        # A striped awning on a plank roof.
        box(0, 0, 69, 2, 1.5, 4, grained('#8a5233', scale=(1.4, 9, 9)), .02)
        cloth = [mat('#fff1dc', .8), mat('#d8405a' if lv else '#d98a3a', .8)]
        for i in range(8):
            x = i * .25
            o = mesh([(x, 1.42, 75), (x + .25, 1.42, 75), (x + .25, 1.72, 64.5), (x, 1.72, 64.5), (x, 1.72, 62.6), (x + .125, 1.72, 61), (x + .25, 1.72, 62.6)], [(0, 1, 2, 3), (3, 2, 6, 5, 4)], cloth[i % 2], smooth=False)
            sol = o.modifiers.new('solid', 'SOLIDIFY')
            sol.thickness = .015
    else:
        box(-.01, -.01, 69, 2.02, 1.53, 7, roof, .035)
        box(-.02, -.02, 69, 2.04, 1.55, 1.6, trim, .01)
        box(-.02, -.02, 74.6, 2.04, 1.55, 1.8, trim, .01)
        box(.12, .12, 76, 1.76, 1.05, 2, roof, .02)
    # The sign board.
    sign = [grained('#7c4a2d', scale=(1.4, 9, 9)), mat('#e11d48', .35, coat=.5), mat('#e11d48', .35, coat=.5), gold(), gold(), mat('#1a1228', .25, coat=.8)][lv]
    for x in (.4, 1.6):
        limb((x, 1.38, 74), (x, 1.38, 80), .03, trim)
    box(.16, 1.32, 77, 1.68, .13, 20.6, sign, .035)
    inner = [mat('#e3b586', .6), mat('#fff3dc', .5), mat('#fff3dc', .5), mat('#33203f', .35, coat=.5), mat('#174a3c', .3, coat=.6), mat('#120b1e', .2, coat=1)][lv]
    box(.225, 1.43, 79.6, 1.55, .035, 14.6, inner, .015)
    letters = [mat('#5a2f1c', .6), mat('#b3123a', .4), mat('#b3123a', .4), mat('#ffe08a', .3, .4, emit=.4), mat('#ffe08a', .3, .4, emit=.4), glow('#ff6fdc', 1.8)][lv]
    with ink(.4 if lv < 5 else 0):
        lettering('CASHIER', 1, 1.468, 87, 9 if lv < 5 else 9.4, letters, depth=.012, bevel=.004, width=1.42)
    if lv == 5:
        with ink():
            tube([(x, 1.475, z) for x, z in ((.27, 80.8), (.27, 93), (1.73, 93), (1.73, 80.8), (.27, 80.8))], .011, glow('#35e6ff', 1.8), smooth=False)
    with ink():
        for x, y, z in cage_bulbs(lv):
            ball(x, y, z, .034, glow('#fff0b4' if lv < 5 else '#ffe0f6', 1.6))
    # What crowns the corners.
    for x in (.14, 1.86):
        if lv in (2, 3):
            lathe(x, 1.36, 76.4, [(0, 0), (.07, 0), (.095, 5), (0, 5)], gold() if lv == 3 else mat('#e0764a', .7), 24)
            ball(x, 1.36, 85.6, .125, speckled('#3da352', '#6cc95c', 26, .5, .7))
        elif lv >= 4:
            from decor_specials import gem
            lathe(x, 1.36, 76.4, [(0, 0), (.09, 0), (.05, 2.4), (.03, 3.4), (.06, 5), (0, 5)], gold(), 24)
            gem(x, 1.36, 80, .1 if lv == 4 else .13, 9 if lv == 4 else 12, ['#ff3d62', '#ff8fa4', '#c4123a', '#ffd0d8'] if lv == 4 else ['#5eead4', '#c9fff4', '#2bb8c9', '#ffffff'], .5)
    if lv >= 4:
        for i in range(9):
            ball(.08 + i * .23, 1.34, 63.4, .026, gold())


def desk():
    wood, dark, steel = grained('#b9763f'), grained('#8a5233'), mat('#d9dee8', .3, .8)
    # A drafting table: two trestles, a cross bar, a drawer, a slightly tilted board.
    for x in (.18, 1.74):
        for a, b in (((x, .36), (x, .52)), ((x, .92), (x, .72))):
            limb((a[0], a[1], 0), (b[0], b[1], 22), .036, dark, .03)
        limb((x, .43, 7), (x, .85, 7), .022, dark)
    limb((.18, .62, 13), (1.74, .62, 13), .026, dark)
    box(1.2, .5, 15, .5, .36, 6.6, dark, .02)
    box(1.24, .855, 16, .42, .02, 4.4, wood, .01)
    ball(1.45, .88, 18, .022, gold())
    box(.04, .3, 21.6, 1.92, .66, 3.6, wood, .03)
    top = 25.2
    # The blueprint: a floor plan, held down by a ruler and a mug.
    slab(rounded(.14, .35, 1.12, .54, .02), top, .5, mat('#2769c4', .7), .003)
    line = mat('#eaf4ff', .7, emit=.25)
    with ink():
        z = top + .5
        def ln(x0, y0, x1, y1, w=.012):
            box(min(x0, x1) - w / 2, min(y0, y1) - w / 2, z, abs(x1 - x0) + w, abs(y1 - y0) + w, .3, line, .001)
        for a in ((.24, .42, 1.0, .42), (1.0, .42, 1.0, .8), (1.0, .8, .24, .8), (.24, .8, .24, .42), (.6, .42, .6, .58), (.6, .68, .6, .8), (.6, .6, 1.0, .6), (.24, .62, .42, .62)):
            ln(*a)
        for i in range(8):
            ln(.2 + i * .13, .855, .2 + i * .13, .87, .008)
        tube([(.8 + .07 * math.cos(t / 12 * math.tau), .7 + .06 * math.sin(t / 12 * math.tau), z + .2) for t in range(12)], .006, line, cyclic=True)
    turn(box(.62, .74, top + .6, .6, .06, .8, mat('#ffd34d', .5), .004), .9, .77, top, rz=14)
    cyl(1.42, .8, top, .06, 6.4, mat('#ff6f61', .3, coat=.6), .012)
    torus(1.49, .8, top + 3.2, .032, .011, mat('#ff6f61', .3, coat=.6), (math.radians(90), 0, 0))
    cyl(1.42, .8, top + 5.8, .05, .4, mat('#5a2f1c', .3), .002)
    # Rolled plans in a pot, a hard hat, an anglepoise lamp.
    limb((1.3, .44, top + 2.6), (1.72, .5, top + 2.6), .055, mat('#8fc4f2', .7))
    limb((1.32, .55, top + 2.4), (1.7, .6, top + 2.4), .05, mat('#fff8ea', .7))
    lathe(1.76, .8, top, [(.15, 0), (.15, .8), (.115, 1.2), (.105, 4), (.06, 6.4), (0, 7), ], mat('#ffc22e', .3, coat=.7), 40)
    box(1.745, .69, top + 5.4, .03, .22, 2, mat('#ffd766', .3, coat=.7), .01)
    o = mat('#ff8a3d', .3, coat=.6)
    cyl(1.8, .4, top, .085, 1.6, o, .01)
    limb((1.8, .4, top + 1), (1.62, .42, top + 14), .018, steel)
    limb((1.62, .42, top + 14), (1.36, .5, top + 21), .018, steel)
    ball(1.62, .42, top + 14, .03, o)
    limb((1.38, .49, top + 22), (1.29, .56, top + 17), .03, o, .085)
    with ink():
        limb((1.291, .559, top + 17.2), (1.283, .566, top + 16.6), .07, glow('#fff0c0', 1.6))


def lamppost():
    iron = mat('#372c52', .35, .5)
    lathe(.5, .5, 0, [(0, 0), (.19, 0), (.19, 2), (.13, 3.4), (.12, 7), (.07, 9.6), (.042, 12), (.036, 50), (.07, 51.4), (.03, 53), (.05, 55.4), (0, 55.4)], iron, 40)
    for z in (9.8, 26, 51):
        hoop(.5, .5, z, .052 if z != 26 else .044, .014, gold())
    # The lantern: six panes of warm glass in an iron cage.
    with ink(.5):
        lathe(.5, .5, 56, [(0, 0), (.1, 0), (.15, 13), (0, 13)], mat('#ffe0a0', .4, emit=1.1), 6, )
    for i in range(6):
        a = i / 6 * math.tau
        limb((.5 + math.cos(a) * .105, .5 + math.sin(a) * .105, 55.6), (.5 + math.cos(a) * .155, .5 + math.sin(a) * .155, 69.4), .011, iron)
    lathe(.5, .5, 69, [(.2, 0), (.2, 1), (.08, 6), (.03, 8), (0, 8), (0, 0), (.2, 0)], iron, 6)
    ball(.5, .5, 78, .03, gold())
    tube([(.5, .5, 48), (.5, .74, 47), (.5, .76, 51)], .012, iron)


def door_rope(axis):
    from decor_plain import stanchion
    a, b = ((.14, .5), (1.86, .5)) if axis == 'y' else ((.5, .14), (.5, 1.86))
    stanchion(*a, 24)
    stanchion(*b, 24)
    n = 16
    pts = [(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n, 20.6 - 12 * math.sin(math.pi * i / n) ** .8) for i in range(n + 1)]
    tube(pts, .046, velvet('#d3203f'))
    # A little "closed" tag hangs from the middle.
    m = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
    with turned(m[0], m[1], rz=45):
        limb((m[0], m[1] + .05, 9), (m[0], m[1] + .05, 5), .008, gold())
        box(m[0] - .13, m[1] + .03, .8, .26, .03, 5.4, gold(), .012)


#: Height of the scaffold frame (SCAFFOLD_H in app/utils/floor/art/props.ts).
SCAFFOLD = 66


def scaffold(w, d):
    steel, plank = mat('#c3c9da', .3, .8), grained('#d79a5c', scale=(1.4, 9, 9))
    xs = [.06 + i * (w - .12) / w for i in range(w + 1)]
    ys = [.06, d - .06]
    levels = (24, 46)
    for x in xs:
        for y in ys:
            limb((x, y, 0), (x, y, SCAFFOLD + 4), .024, steel)
            cyl(x, y, 0, .06, 1.6, mat('#4a4163', .5, .5), .006, verts=20)
            for z in levels:
                ball(x, y, z, .036, mat('#8d93a8', .4, .8))
    for z in levels:
        for y in ys:
            limb((xs[0], y, z), (xs[-1], y, z), .018, steel)
            limb((xs[0], y, z + 13), (xs[-1], y, z + 13), .013, steel)
        for x in (xs[0], xs[-1]):
            limb((x, ys[0], z), (x, ys[-1], z), .018, steel)
            limb((x, ys[0], z + 13), (x, ys[-1], z + 13), .013, steel)
        for k in range(2):
            box(-.02, .0 + k * .14, z + .6, w + .04, .125, 1.8, plank, .006)
            box(-.02, d - .27 + k * .14, z + .6, w + .04, .125, 1.8, plank, .006)
    for i in range(w):
        a, b = xs[i], xs[i + 1]
        limb((a, d - .06, 0 if i % 2 == 0 else 24), (b, d - .06, 24 if i % 2 == 0 else 0), .013, steel)
    # A ladder on the right, a bucket, hazard plates at the foot.
    for y in (d * .3, d * .3 + .24):
        limb((w + .12, y, 0), (w - .02, y, 50), .016, mat('#ffc22e', .4, coat=.4))
    for i in range(1, 9):
        t = i / 9
        limb((w + .12 - .14 * t, d * .3, 50 * t), (w + .12 - .14 * t, d * .3 + .24, 50 * t), .012, mat('#ffc22e', .4, coat=.4))
    lathe(w * .3, d - .14, 48.4, [(0, 0), (.055, 0), (.075, 6), (.065, 6), (0, 4)], mat('#e0573a', .4, coat=.4), 24)
    n = w * 5
    with ink(.7):
        box(-.02, d + .01, 1, w + .04, .03, 6, mat('#ffc22e', .5), .004)
    with ink():
        for i in range(n):
            x = -.02 + (w + .04) * i / n
            q = (w + .04) / n / 2
            lo, hi = x + q * .2, min(w + .02, x + q * 1.9)
            panel([(lo, 1.3), (lo + q, 1.3), (hi, 6.6), (hi - q, 6.6)], d + .046, .004, mat('#2a1b30', .6), 0)
    if w * d >= 4:
        # A little tower crane at the back corner; the client hangs a moving hook under its arm.
        y, h = mat('#ffc22e', .35, coat=.5), SCAFFOLD + 44
        for a in (.1, .24):
            for b in (.1, .24):
                limb((a, b, 0), (a, b, h), .015, y)
        for i in range(10):
            z = i * h / 10
            with ink(.5):
                limb((.1, .24, z), (.24, .24, z + h / 10), .009, y)
                limb((.24, .24, z), (.24, .1, z + h / 10), .009, y)
        box(.05, .05, h - 6, .26, .26, 8, mat('#ff8a3d', .35, coat=.5), .03)
        for z in (h, h + 6):
            limb((-.35, .17, h), (w * .98, .17, h), .018, y)
        limb((-.1, .17, h + 9), (w * .9, .17, h + 1.4), .012, y)
        limb((.17, .17, h), (.17, .17, h + 14), .018, y)
        limb((.17, .17, h + 14), (w * .7, .17, h + 1), .008, mat('#4a4163', .4, .6))
        limb((.17, .17, h + 14), (-.32, .17, h + 1), .008, mat('#4a4163', .4, .6))
        box(-.4, .07, h - 9, .22, .2, 9, mat('#6d678a', .7), .02)


def tarp(w, d):
    """The striped tarp on the front, in white: the client tints it with the game's colour."""
    white, gray = mat('#ffffff', .85), mat('#d2cede', .85)
    n = w * 4
    for i in range(n):
        a, b = .1 + (w - .2) * i / n, .1 + (w - .2) * (i + 1) / n
        verts, faces = [], []
        for r in range(9):
            z = 43 - 34 * r / 8
            for k in range(5):
                x = a + (b - a) * k / 4
                verts.append((x, d + .0 + .018 * math.sin(k / 4 * math.pi) + .01 * math.sin(r * 1.3 + i), z))
        for r in range(8):
            for k in range(4):
                p = r * 5 + k
                faces.append((p, p + 1, p + 6, p + 5))
        with ink(.6):
            mesh(verts, faces, white if i % 2 else gray, name='tarp')
    limb((.08, d, 43.6), (w - .08, d, 43.6), .02, white)


def porch():
    """The entrance: a landing flush with the floor (z = 16 here, the street is 0) and two steps down, under a red carpet."""
    stone, edge = paving_stone('#8f86ad'), gold()
    for i, (front, top) in enumerate(((1.0, 16), (1.34, 10.6), (1.68, 5.3))):
        box(.02, 0, 0, 1.96, front, top, stone, .02, 3)
        box(.01, front - .05, top - 1.5, 1.98, .06, 1.6, edge, .008)
    red = velvet('#c4253f')
    path = [(.0, 16.2), (1.03, 16.2), (1.04, 10.9), (1.37, 10.8), (1.38, 5.6), (1.71, 5.5), (1.72, .3), (1.98, .2)]
    for x0, x1, m, up in ((.34, 1.66, red, .0), (.38, .45, velvet('#efb23e'), .25), (1.55, 1.62, velvet('#efb23e'), .25)):
        verts = [(x, y + (.01 if up else 0), z + .5 + up) for x in (x0, x1) for y, z in path]
        n = len(path)
        o = mesh(verts, [(i, i + 1, n + i + 1, n + i) for i in range(n - 1)], m, smooth=False)
        sol = o.modifiers.new('solid', 'SOLIDIFY')
        sol.thickness = .012
        sol.offset = 0


def paving_stone(c):
    return veined(c, lighten(c, .22), 2.6, .06, .5, .2)


def street_car(color, turn_, taxi=False):
    """A car for the streets round the casino (the client drives it), its middle over (1.5, 1.5)."""
    from cities_kit import car
    with moved(1.5, 1.5, 0, 1.4), turned(0, 0, rz=turn_):
        car(color, taxi)


# ── signs: boards that look at the camera ──────────────────────────────────

def hammer(cx, cy, z, k=1.0, tilt=-34):
    with turned(cx, cy, z, ry=tilt):
        limb((cx, cy, z - 9 * k), (cx, cy, z + 5 * k), .036 * k, grained('#d79a5c', scale=(9, 9, 1.4)))
        limb((cx - .13 * k, cy, z + 6.4 * k), (cx + .1 * k, cy, z + 6.4 * k), .062 * k, chrome())
        limb((cx - .19 * k, cy, z + 6.4 * k), (cx - .11 * k, cy, z + 6.4 * k), .078 * k, chrome())
        limb((cx + .09 * k, cy, z + 6.4 * k), (cx + .22 * k, cy, z + 5.6 * k), .05 * k, chrome(), .016 * k)


def wood_post(x, y, h):
    limb((x, y, 0), (x, y, h), .05, grained('#8a5233', scale=(9, 9, 1.4)))
    cyl(x, y, 0, .085, 2, mat('#5e3522', .7), .01)


def sale(soon=False):
    with turned(.5, .5, rz=45):
        for x in (.5 - .53, .5 + .53):
            wood_post(x, .5, 74)
            ball(x, .5, 75.6, .062, gold())
        frame = grained('#a5673d', scale=(1.4, 9, 9))
        box(.5 - .87, .52, 26, 1.74, .1, 46, frame, .05, 5)
        box(.5 - .81, .6, 28.4, 1.62, .045, 41.4, mat('#ffcf3d' if soon else '#fff6e2', .55, coat=.2), .035, 4)
        if soon:
            with ink():
                for i in range(9):
                    x = .5 - .8 + i * .18
                    lo, hi = x, x + .14
                    a = [(max(-.3, lo), 59.6), (min(1.3, lo + .09), 59.6), (min(1.3, hi + .09), 69), (max(-.3, hi), 69)]
                    panel(a, .654, .006, mat('#2a1b30', .6), 0)
            hammer(1.16, .72, 33.6, .72)
        else:
            box(.5 - .75, .635, 49, 1.5, .03, 18.4, mat('#e0263f', .35, coat=.5), .035, 4)
        for x in (.5 - .74, .5 + .74):
            ball(x, .655, 31.6, .024, brass())


def build_board():
    """The build sign's plate, in white (tinted with the game's colour)."""
    with turned(.5, .5, rz=45):
        box(.5 - .4, .5, 23, .8, .1, 28, mat('#ffffff', .4, coat=.3), .07, 6)


def build_sign():
    with turned(.5, .5, rz=45):
        wood_post(.5, .46, 24)
        box(.5 - .33, .585, 25.4, .66, .03, 23.2, mat('#fff6e2', .6), .05, 5)
        hammer(.44, .67, 35.4, .85)
        with ink(.7):
            limb((.68, .62, 43.4), (.68, .67, 43.4), .115, mat('#33c26a', .3, coat=.6))
            box(.68 - .068, .66, 42.5, .136, .03, 1.9, mat('#ffffff', .4, emit=.2), .006)
            box(.68 - .022, .66, 40.8, .044, .03, 5.3, mat('#ffffff', .4, emit=.2), .006)


def lock_sign():
    with turned(.5, .5, rz=45):
        wood_post(.5, .48, 24)
        steel = mat('#b9bfd6', .25, .9)
        tube([(.36, .52, 33), (.36, .52, 42), (.42, .52, 47.4), (.58, .52, 47.4), (.64, .52, 42), (.64, .52, 33)], .042, steel)
        box(.28, .43, 20, .44, .18, 17, mat('#9f97c4', .3, coat=.6), .05, 5)
        limb((.5, .6, 29.6), (.5, .63, 29.6), .055, mat('#2a1b30', .4))
        box(.48, .605, 23.6, .04, .025, 6, mat('#2a1b30', .4), .005)


def badge():
    """The floating build badge: a gold coin with a hammer, its middle at z = 24 over (.5, .5)."""
    with turned(.5, .5, 24, rx=-24, rz=45):
        limb((.5, .45, 24), (.5, .55, 24), .33, mat('#ffc233', .35, coat=.5), verts=64, bevel=.03)
        limb((.5, .54, 24), (.5, .565, 24), .265, mat('#ffdc6b', .45, coat=.3), verts=64)
        torus(.5, .565, 24, .275, .02, mat('#ffe7a0', .3, .8), (math.radians(90), 0, 0))
        hammer(.49, .63, 23.6, .95)


# ── the Rooftop's balustrade ───────────────────────────────────────────────

def rail_height(run, t):
    """The string of lights: poles every four tiles, sagging between them."""
    k = (run + t) / 4
    return 82 - 21 * (1 - (2 * k - 1) ** 2)


def rail(axis, run, lights=True):
    """One tile of balustrade along gx (axis y) or gy (axis x), its outer side at -.16. `run` 0-3: its place under the string lights."""
    g = gold()
    glas = mat('#bfe9ff', .04, coat=1, alpha=.2, emit=.05)
    def pt(t, o, z):
        return (t, .5 + o, z) if axis == 'y' else (.5 + o, t, z)
    def bx(t0, t1, o0, o1, z, h, m, b=.01):
        if axis == 'y':
            box(t0, .5 + o0, z, t1 - t0, o1 - o0, h, m, b)
        else:
            box(.5 + o0, t0, z, o1 - o0, t1 - t0, h, m, b)
    bx(0, 1, -.16, .0, 0, 5, mat('#efe6d8', .5, coat=.2), .012)
    with ink(.35):
        bx(.03, .97, -.095, -.065, 5, 24, glas, .003)
        for t in (.3, .42):
            a, b = pt(t, -.055, 7), pt(t + .22, -.055, 27)
            limb(a, b, .008, mat('#ffffff', .3, alpha=.35, emit=.3))
    limb(pt(0, -.08, 31), pt(1, -.08, 31), .034, g)
    for t in (.0, 1.0):
        limb(pt(t, -.08, 4), pt(t, -.08, 31), .02, g)
    if not lights:
        return
    if run == 0:
        limb(pt(0, -.08, 0), pt(0, -.08, 84), .026, mat('#4a3f6b', .35, .5))
        ball(*pt(0, -.08, 85), .045, g)
    with ink(.4):
        tube([pt(i / 8, -.08, rail_height(run, i / 8)) for i in range(9)], .007, mat('#2a1b30', .7))
    with ink():
        for i in range(3):
            t = (i + .5) / 3
            z = rail_height(run, t) - 3.6
            ball(*pt(t, -.08, z), .045, glow('#ffe2a0', 1.7), 1.15)


def rail_post():
    """Where the balustrade ends or turns: a stone pier with a lamp on a pole, over the vertex (.5, .5)."""
    stone = mat('#efe6d8', .5, coat=.2)
    box(.31, .31, 0, .24, .24, 5, stone, .015)
    box(.33, .33, 5, .2, .2, 27, stone, .015)
    box(.3, .3, 32, .26, .26, 3.4, gold(), .02)
    limb((.43, .43, 34), (.43, .43, 80), .026, mat('#4a3f6b', .35, .5))
    hoop(.43, .43, 78, .05, .014, gold())
    with ink(.6):
        ball(.43, .43, 84, .11, glow('#ffe9bd', 1.3))
    cyl(.43, .43, 79, .06, 2, gold(), .006)


def planter(axis):
    """A long planter against the balustrade: white box, lavender and grasses."""
    def pt(t, o, z):
        return (t, .5 + o, z) if axis == 'y' else (.5 + o, t, z)
    a, b = pt(.08, .02, 0), pt(.92, .24, 0)
    box(a[0], a[1], 0, b[0] - a[0], b[1] - a[1], 11, mat('#ffffff', .5, coat=.3), .025)
    box(a[0] + .02, a[1] + .02, 9.4, b[0] - a[0] - .04, b[1] - a[1] - .04, 2, speckled('#4a2f22', '#6b4630', 40), .004)
    import random
    r = random.Random(9 if axis == 'y' else 4)
    with ink(.45):
        for i in range(15):
            t = .14 + i * .051
            leaf(pt(t, .1 + r.random() * .06, 11), r.uniform(0, 360), r.uniform(.12, .2), r.uniform(9, 16), r.uniform(3, 8), .034, mat(('#4db35a', '#74cf62', '#3a9a58')[i % 3], .55))
        for i in range(8):
            t = .16 + i * .096
            p = pt(t, .1 + r.random() * .08, 12)
            h = r.uniform(12, 18)
            limb(p, (p[0], p[1], p[2] + h * .55), .007, mat('#3a9a58', .6))
            for k in range(4):
                ball(p[0], p[1], p[2] + h * .5 + k * 2.3, .034 - k * .005, mat('#b98bff' if i % 3 else '#ff9ad0', .6), 1.1)


# name: (model, footprint w, footprint h, height px)
PIECES = {
    **{f'cage-{lv}-back': ((lambda n: lambda: cage_back(n))(lv), 2, 2, 74) for lv in range(6)},
    **{f'cage-{lv}': ((lambda n: lambda: cage_front(n))(lv), 2, 2, 100) for lv in range(6)},
    'desk': (desk, 2, 1, 54),
    'lamppost': (lamppost, 1, 1, 82),
    # Driving toward +gx, +gy, -gx and -gy.
    **{f'car-{i}-{d}': ((lambda c, a, t: lambda: street_car(c, a, t))(c, a, i == 0), 3, 3, 40) for i, c in enumerate(('#ffc22e', '#d8405a', '#4fa8e8', '#efe8ff')) for d, a in (('e', 0), ('s', -90), ('w', 180), ('n', 90))},
    'porch': (porch, 2, 2, 20),
    'door-rope-x': (lambda: door_rope('x'), 1, 2, 30),
    'door-rope-y': (lambda: door_rope('y'), 2, 1, 30),
    **{f'scaffold-{w}x{d}': ((lambda a, b: lambda: scaffold(a, b))(w, d), w, d, 128 if w * d >= 4 else 74) for w, d in ((2, 1), (3, 1), (2, 2), (3, 2))},
    **{f'tarp-{w}x{d}': ((lambda a, b: lambda: tarp(a, b))(w, d), w, d, 48) for w, d in ((2, 1), (3, 1), (2, 2), (3, 2))},
    'sign-sale': (sale, 1, 1, 80),
    'sign-soon': (lambda: sale(True), 1, 1, 80),
    'sign-build-board': (build_board, 1, 1, 56),
    'sign-build': (build_sign, 1, 1, 56),
    'sign-lock': (lock_sign, 1, 1, 52),
    'badge-build': (badge, 1, 1, 48),
    **{f'rail-{a}-{run}': ((lambda p, q: lambda: rail(p, q))(a, run), 1, 1, 90) for a in 'xy' for run in range(4)},
    'rail-low-x': (lambda: rail('x', 0, False), 1, 1, 36),
    'rail-low-y': (lambda: rail('y', 0, False), 1, 1, 36),
    'rail-post': (rail_post, 1, 1, 92),
    'planter-x': (lambda: planter('x'), 1, 1, 34),
    'planter-y': (lambda: planter('y'), 1, 1, 34)
}

from rooms_walls import HANGINGS, WALLS, shading
PIECES.update(HANGINGS)

if __name__ == '__main__':
    names = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    for name in names or [*WALLS, *PIECES]:
        if name in WALLS:
            model, *rest = WALLS[name]
            reset()
            model()
            shading(name, *rest)
            continue
        model, w, h, height, *rest = PIECES[name]
        reset()
        model()
        render('rooms', name, w, h, height, *rest)
