"""
Menu pictures: `render.sh rooms_illo [names…]`. Little dioramas of the rooms
and the things that aren't games, drawn by app/components/tycoon/Illo.vue.
Each fills a 2 × 2 tile footprint, 64 px tall: a square picture.
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from decor_kit import *
from decor_plain import grand, plant, sofa
from decor_roof import lounger, pool
from decor_specials import fish, gem, wheel as car_wheel  # noqa: F401
from rooms import cage_back, cage_front, stack


def room(wall, floor_, trim=None, h=40, walls=True):
    """A corner of a room: a floor on a plinth, two walls with a wainscot and a gold rail."""
    g = trim or gold()
    slab(rounded(.04, .04, 1.92, 1.92, .06), 0, 6, mat('#3d2b49', .5, coat=.3), .02)
    slab(rounded(.0, .0, 2, 2, .06), 5, 1.4, g, .01)
    slab(rounded(.08, .08, 1.86, 1.86, .04), 6, 1.2, floor_, .008)
    if not walls:
        return
    w, dark = mat(wall, .7), mat(darken(wall, .25), .6)
    for a in ((.06, .06, 1.9, .1), (.06, .06, .1, 1.9)):
        box(a[0], a[1], 6, a[2], a[3], h, w, .012)
        box(a[0] - .015, a[1] - .015, 6 + h, a[2] + .03, a[3] + .03, 3, g, .012)
    box(.15, .15, 7, 1.8, .03, 11, dark, .006)
    box(.15, .15, 7, .03, 1.8, 11, dark, .006)
    box(.15, .15, 18, 1.8, .045, 1.4, g, .004)
    box(.15, .15, 18, .045, 1.8, 1.4, g, .004)


def mini_slot(x, y, z, c, k=1.0):
    """A chunky slot machine facing +gy, its back corner at (x, y)."""
    body, dark = mat(c, .3, coat=.6), mat('#2a1b3d', .3, coat=.6)
    side = [(0, 0), (.5, 0), (.5, 13), (.42, 16), (.36, 30), (.28, 34), (0, 34)]
    verts = [(x + a, y + b * k, z + h * k) for a in (0, .46 * k) for b, h in side]
    n = len(side)
    mesh(verts, [tuple(range(n)), tuple(range(n, 2 * n))] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)], body, .025, 3)
    box(x + .05 * k, y + .36 * k, z + 17.4 * k, .36 * k, .07 * k, 10 * k, gold(), .01)
    box(x + .075 * k, y + .39 * k, z + 18.6 * k, .31 * k, .055 * k, 7.6 * k, mat('#fffaf0', .3, emit=.35), .008)
    with ink(.4):
        for i in range(3):
            lettering('7', x + (.128 + i * .1) * k, y + .455 * k, z + 22.4 * k, 3.9 * k, mat('#e0263f', .3, emit=.3), depth=.006, bevel=.002)
        for i, b in enumerate(('#e0263f', '#ffd23f', '#3b82f6')):
            cyl(x + (.13 + i * .1) * k, y + .46 * k, z + 13.8 * k, .026 * k, 1.4, mat(b, .3, coat=.6, emit=.3), .003, verts=16)
    box(x + .08 * k, y + .47 * k, z + 2.4 * k, .3 * k, .05 * k, 7 * k, dark, .012)
    ball(x + .23 * k, y + .14 * k, z + 36 * k, .07 * k, glow('#ffe08a', 1.6))
    limb((x + .46 * k, y + .2 * k, z + 16 * k), (x + .53 * k, y + .24 * k, z + 24 * k), .014 * k, chrome())
    ball(x + .535 * k, y + .245 * k, z + 25 * k, .035 * k, mat('#e0263f', .2, coat=1))


def card(x, y, z, rank, red, tilt=0, k=1.0, face_cam=False):
    """A playing card lying (or leaning by tilt°) with its middle at (x, y, z)."""
    w, h = .24 * k, .34 * k
    o = slab(rounded(x - w / 2, y - h / 2, w, h, .03 * k), z, .5, mat('#fffaf0', .4, coat=.4), .004, 2)
    t = lettering(rank, x, y, z + .7, 8 * k, mat('#d81f3c' if red else '#2a1b30', .5), 'up', .003, .001)
    return o, t


def felt_table(c, cards=True, z0=7):
    """A half-round table with an arm rest, two cards and chips."""
    top = z0 + 15
    pts = [(1 + math.cos(a) * .66, .78 + math.sin(a) * .8) for a in [i / 24 * math.pi for i in range(25)]]
    out = [(1 + math.cos(a) * .74, .76 + math.sin(a) * .9) for a in [i / 24 * math.pi for i in range(25)]]
    lathe(1, 1.1, z0, [(0, 0), (.3, 0), (.26, 2), (.1, 4), (.1, 14), (0, 14)], grained('#5f3522', scale=(9, 9, 1.4)), 32)
    slab(out, top - 1, 4.4, mat('#4a2536', .4, coat=.6), .04, 5)
    slab(pts, top + 2.6, 1.4, speckled(c, lighten(c, .06), 40, .5, .9), .008)
    with ink():
        arc = [(1 + math.cos(a) * .5, .78 + math.sin(a) * .6, top + 4.2) for a in [(.12 + .76 * i / 16) * math.pi for i in range(17)]]
        tube(arc, .012, mat('#ffe08a', .6))
    if cards:
        with ink(.6):
            for x, y, r, red, a in ((.88, 1.12, 'A', False, 14), (1.08, 1.16, 'K', True, -10)):
                with turned(x, y, rz=a):
                    card(x, y, top + 4.2, r, red, k=.95)
    for i, (x, y, n, c2) in enumerate(((.6, .98, 5, '#e11d48'), (.72, 1.12, 3, '#3b82f6'), (1.4, 1.02, 7, '#f59e0b'))):
        stack(x, y, top + 4, n, c2, .062)
    return top


def backroom():
    room('#c7765a', grained('#d79d66', scale=(1.2, 9, 9)))
    # A peg board, a crate of bottles, a bare bulb.
    blue = mat('#1f7fae', .3, coat=.6)
    box(.42, .3, 7, 1.0, .16, 4, blue, .02)
    box(.46, .28, 10, .92, .14, 42, blue, .05, 5)
    box(.53, .4, 17, .78, .04, 32, mat('#14264f', .25, coat=.8), .02)
    with ink():
        for r in range(6):
            for i in range(r + 2):
                ball(.92 + (i - (r + 1) / 2) * .1, .455, 45 - r * 4, .017, glow('#ffffff', 1.1))
        ball(.97, .47, 37, .04, glow('#ffd23f', 1.4))
        for i, c in enumerate(('#ff4f6d', '#ffc531', '#4dd17a', '#38b6ff', '#4dd17a', '#ffc531', '#ff4f6d')):
            box(.545 + i * .107, .42, 18, .09, .05, 4, mat(c, .4, emit=.3), .008)
    box(1.42, .4, 7, .44, .44, 13, grained('#a5673d', scale=(9, 1.2, 9)), .02)
    for i in range(4):
        bottle(1.53 + (i % 2) * .2, .52 + (i // 2) * .2, 19, 13, mat(('#2f8a45', '#c0392b', '#e8a33a', '#58b6d8')[i], .12, coat=1), None, .05)
    with moved(.5, 1.2, 7, .55):
        plant()
    limb((1.3, 1.3, 62), (1.3, 1.3, 50), .01, mat('#2a1b30', .5))
    ball(1.3, 1.3, 47, .07, glow('#ffe9b0', 2))


def main():
    room('#a73a4c', velvet('#b4404f'))
    mini_slot(.36, .28, 7, '#ff9a2e', 1.15)
    mini_slot(.98, .28, 7, '#2fb8d8', 1.15)
    # A small roulette wheel in front.
    lathe(1.25, 1.32, 7, [(0, 0), (.24, 0), (.2, 2), (.12, 4), (.12, 10), (0, 10)], grained('#5f3522', scale=(9, 9, 1.4)), 32)
    lathe(1.25, 1.32, 16, [(0, 0), (.42, 0), (.46, 3), (.42, 5.4), (.36, 4), (.12, 3), (0, 3)], grained('#8c5330', scale=(4, 4, 4)), 48)
    with ink():
        for i in range(18):
            a, b = i / 18 * math.tau, (i + .96) / 18 * math.tau
            mesh([(1.25 + math.cos(a) * .36, 1.32 + math.sin(a) * .36, 20.6), (1.25 + math.cos(b) * .36, 1.32 + math.sin(b) * .36, 20.6), (1.25 + math.cos(b) * .18, 1.32 + math.sin(b) * .18, 19.6), (1.25 + math.cos(a) * .18, 1.32 + math.sin(a) * .18, 19.6)], [(0, 1, 2, 3)], mat('#2fa860' if i == 0 else '#d81f3c' if i % 2 else '#231d33', .4, coat=.4), smooth=False)
    lathe(1.25, 1.32, 19, [(0, 0), (.08, 0), (.03, 3), (.05, 6), (0, 8)], gold(), 24)
    ball(1.46, 1.44, 22.4, .035, mat('#ffffff', .1, coat=1))


def pit():
    room('#2f7d5c', velvet('#2f8a64'))
    felt_table('#1f9a5f')
    with moved(.18, .24, 7, .42):
        plant()


def lounge():
    room('#6a4ab0', velvet('#7553c2'))
    for i, c in enumerate(('#ff5da8', '#ffc22e', '#36c98f')):
        mini_slot(.24 + i * .55, .3, 7, c, 1.08)
    with moved(.62, 1.24, 7, .42):
        sofa()


def highlimit():
    room('#2c4a8e', velvet('#30509c'))
    felt_table('#a8243c', False)
    for x, y, n, c in ((.86, 1.1, 9, '#231d33'), (1.0, 1.2, 12, '#f4c14f'), (1.14, 1.08, 7, '#8b5cf6')):
        stack(x, y, 26, n, c, .075)
    from decor_plain import stanchion
    with moved(.26, 1.56, 7, .66):
        stanchion(0, 0)
        stanchion(1.0, .3)
        tube([(0 + t, .3 * t, 23.5 - 11 * math.sin(math.pi * t)) for t in [i / 10 for i in range(11)]], .05, velvet('#d3203f'))


def penthouse():
    room('#e6d8c2', veined('#f8f1e6', '#d8c3a0', 2.4))
    # A tall window on the city, a grand piano before it.
    box(.62, .16, 13, 1.1, .03, 30, gold(), .01)
    box(.67, .18, 14.5, 1.0, .025, 27, mat('#26357f', .3, emit=.7), .004)
    with ink():
        r = __import__('random').Random(4)
        x = .68
        while x < 1.6:
            w, h = r.uniform(.09, .15), r.uniform(6, 18)
            box(x, .2, 14.5, min(w, 1.66 - x), .008, h, mat('#1a1545', .7, emit=.3), 0)
            for k in range(int(h / 2.6)):
                for j in (.2, .58):
                    if r.random() < .6:
                        box(x + w * j, .206, 15.8 + k * 2.4, w * .24, .006, 1.2, glow('#ffd77a', 1.6), 0)
            x += w + .01
        limb((1.52, .2, 37), (1.52, .212, 37), .05, glow('#fff3cf', 1.6))
    for a in (.99, 1.33):
        box(a, .19, 14.5, .025, .03, 27, gold(), .004)
    with moved(.52, .62, 7, .66):
        grand(mat('#2b2440', .28, coat=.6), None, None)


def rooftop():
    room('#3a5a78', grained('#b98a5e', scale=(1.2, 9, 9)), walls=False)
    # The balustrade, string lights, a pool and a lounger under the moon.
    g, glas = gold(), mat('#bfe9ff', .04, coat=1, alpha=.3, emit=.1)
    for a, b in (((.1, .1), (1.9, .1)), ((.1, .1), (.1, 1.9))):
        limb((*a, 25), (*b, 25), .03, g)
        for i in range(4):
            t = i / 3
            limb((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 7), (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 25), .02, g)
    with ink(.4):
        box(.1, .085, 9, 1.8, .02, 14, glas, .002)
        box(.085, .1, 9, .02, 1.8, 14, glas, .002)
    for x, y in ((.1, .1), (1.9, .1), (.1, 1.9)):
        limb((x, y, 7), (x, y, 58), .022, mat('#4a3f6b', .35, .5))
    with ink():
        for a, b in (((.1, .1), (1.9, .1)), ((.1, .1), (.1, 1.9))):
            pts = [(a[0] + (b[0] - a[0]) * i / 14, a[1] + (b[1] - a[1]) * i / 14, 57 - 15 * math.sin(math.pi * i / 14)) for i in range(15)]
            tube(pts, .007, mat('#2a1b30', .7))
            for p in pts[1:-1:2]:
                ball(p[0], p[1], p[2] - 2, .042, glow('#ffe2a0', 2))
    with moved(.32, .34, 7, .5):
        pool()
    with moved(.86, 1.42, 7, .5):
        lounger()


def cage():
    with moved(.16, .16, 0, .84):
        cage_back(3)
        cage_front(3)


def marketing():
    red, white = mat('#ff4d5e', .3, coat=.6), mat('#fff6e6', .35, coat=.5)
    with turned(1, 1, rz=45), turned(1, 1, 34, ry=-16):
        # A megaphone pointing up to the right.
        n = 48
        lathe_ = lathe(1, 1, 0, [(.13, 0), (.2, 8), (.34, 24), (.66, 44), (.7, 46), (.64, 46), (.3, 26), (0, 20)], red, n)
        turn(lathe_, 1, 1, 0, ry=90)
        lathe_.matrix_world.translation += Vector((-.78, 0, 34 * PX))
        for x, r in ((-.78, .16), (.3, .69)):
            torus(1 + x + (.09 if x > 0 else 0), 1, 34, r, .04, gold(), (0, math.radians(90), 0))
        limb((.02, 1, 34), (.26, 1, 34), .19, white)
        tube([(.42, 1.12, 26), (.4, 1.14, 12), (.56, 1.14, 9), (.66, 1.1, 24)], .06, mat('#3b3059', .4, coat=.4))
        ball(1.42, 1, 34, .2, mat('#7c1433', .5))
    with ink(.7):
        for r, f, z, s, c in ((.74, .1, 58, .12, '#ffd23f'), (.98, 0, 36, .09, '#4fe3ff'), (.5, .1, 66, .07, '#ff8fd0'), (.96, .1, 52, .06, '#8dffb0')):
            p = cam(r, f, z, 1, 1)
            with turned(*p, rz=45):
                star(*p, s, mat(c, .3, coat=.5, emit=.4), .05)


def hospitality():
    silver = mat('#dfe5f2', .16, 1)
    # A tray under a lifted cloche, two coupes and a folded napkin.
    lathe(1, 1, 4, [(0, 0), (.9, 0), (.98, 2), (.98, 3.4), (.88, 2.4), (0, 2.4)], silver, 72)
    hoop(1, 1, 7, .965, .02, gold())
    with turned(.2, .2, 8, rx=0):
        o = lathe(.82, .78, 7, [(.6, 0), (.6, 1.6), (.54, 14), (.36, 24), (.1, 28), (0, 28.4)], silver, 72)
    hoop(.82, .78, 8, .6, .024, gold())
    ball(.82, .78, 38.4, .075, gold())
    for r, f, h in ((.62, .42, 26), (.34, .66, 22)):
        x, y, _ = cam(r, f, 0, 1, 1)
        with moved(x, y, 7, 2.3):
            with ink(.7):
                coupe(0, 0, 0, h / 2.3, wine=glow('#ff8fb0' if h > 24 else '#ffd76a', .7))
    x, y, _ = cam(-.2, .72, 0, 1, 1)
    with turned(x, y, rz=20):
        box(x - .2, y - .13, 7, .4, .26, 3, velvet('#c4253f'), .03)
        box(x - .2, y - .02, 8, .4, .03, 3.2, gold(), .006)


def helmet(x, y, z, k, c='#ffc22e'):
    m, hi = mat(c, .28, coat=.8), mat(lighten(c, .25), .28, coat=.8)
    with moved(x, y, z, k):
        lathe(0, 0, 0, [(.5, 0), (.5, 2), (.4, 3), (.38, 8), (.31, 16), (.18, 21.4), (0, 23)], m, 56)
        o = box(-.36, .2, 0, .72, .44, 2, m, .09, 5)
        for dx in (-.11, 0, .11):
            tube([(dx, -.4, 5), (dx, -.3, 17), (dx, 0, 23.6), (dx, .3, 17), (dx, .4, 5)], .034 if dx else .045, hi)
        torus(0, .37, 9, .085, .02, gold(), (math.radians(90), 0, 0))


def crew():
    with turned(1, 1, rz=45):
        # Hammer and wrench crossed behind a hard hat on a plank.
        for s, head in ((-1, True), (1, False)):
            with turned(1, .86, 26, ry=s * 38):
                if head:
                    limb((1, .82, 0), (1, .82, 50), .055, grained('#d79a5c', scale=(9, 9, 1.4)))
                    limb((.72, .82, 53), (1.22, .82, 53), .12, chrome())
                    limb((1.2, .82, 53), (1.4, .82, 51), .09, chrome(), .03)
                else:
                    limb((1, .9, 0), (1, .9, 46), .065, chrome())
                    torus(1, .9, 55, .15, .06, chrome(), (math.radians(90), 0, 0))
                    box(.93, .8, 58, .14, .2, 8, mat('#33264d', .6), .01)
        helmet(1, 1.12, 8, 1.35)


def builder():
    with turned(1, 1, rz=45):
        helmet(1, .98, 12, 1.5)
    p = cam(.56, .72, 0, 1, 1)
    gem(p[0], p[1], 2, .26, 24, ['#5eead4', '#c9fff4', '#2bb8c9', '#ffffff', '#8ff5e0'], .45)
    p = cam(-.62, .66, 12, 1, 1)
    with turned(*p, rz=45):
        limb((p[0], p[1] - .05, p[2]), (p[0], p[1] + .05, p[2]), .24, mat('#33c26a', .3, coat=.7))
        box(p[0] - .14, p[1] + .04, p[2] - 1.7, .28, .04, 3.4, mat('#ffffff', .4, emit=.3), .01)
        box(p[0] - .043, p[1] + .04, p[2] - 5.6, .087, .04, 11.2, mat('#ffffff', .4, emit=.3), .01)


def rush():
    with turned(1, 1, rz=45):
        # An alarm clock with a lightning bolt across it.
        limb((1, .86, 28), (1, 1.12, 28), .62, mat('#ff4d5e', .28, coat=.8), verts=72, bevel=.06)
        limb((1, 1.1, 28), (1, 1.15, 28), .5, mat('#fffaf0', .4, coat=.4), verts=72)
        torus(1, 1.13, 28, .54, .045, gold(), (math.radians(90), 0, 0))
        with ink():
            for i in range(12):
                a = i / 12 * math.tau
                ball(1 + math.cos(a) * .4, 1.155, 28 + math.sin(a) * .4 / PX, .03 if i % 3 else .045, mat('#33264d', .5))
        for s in (-1, 1):
            with turned(1, 1, 28, ry=s * 34):
                lathe(1, 1, 53, [(.2, 0), (.19, 4), (.1, 7.6), (0, 8.4)], gold(), 32)
                limb((1, 1, 60), (1, 1, 63), .03, gold())
            limb((1 + s * .34, 1, 10), (1 + s * .5, 1.02, 1), .06, gold(), .045)
        bolt = [(1.12, 50), (.72, 26), (.96, 26), (.84, 4), (1.34, 32), (1.08, 32), (1.3, 50)]
        panel(bolt, 1.3, .12, mat('#ffd52e', .25, coat=.8, emit=.35), .03, 3)


def golden():
    from decor_specials import gold_slot
    with moved(.42, .42, 0, 1.14):
        gold_slot()
    with ink(.6):
        for r, f, z, s in ((-.66, .3, 52, .13), (.72, .3, 30, .1), (.62, .1, 66, .08), (-.7, .4, 20, .07)):
            p = cam(r, f, z, 1, 1)
            with turned(*p, rz=45):
                star(*p, s, mat('#ffe58a', .3, coat=.5, emit=.6), .04, .3, 4)


def wardrobe():
    black, red = mat('#2b2440', .3, coat=.6), mat('#e0263f', .35, coat=.5)
    p = cam(-.05, -.1, 0, 1, 1)
    # A top hat, a bow tie and round sunglasses.
    lathe(p[0], p[1], 14, [(0, 0), (.44, 0), (.78, 1.2), (.8, 2.6), (.74, 3), (.45, 3), (.42, 12), (.46, 34), (.49, 38), (.44, 39.6), (0, 39)], black, 72)
    lathe(p[0], p[1], 17, [(.455, 0), (.455, 7), (.43, 7), (.43, 0), (.455, 0)], red, 72)
    q = cam(.02, .62, 9, 1, 1)
    with turned(*q, rz=45):
        for s in (-1, 1):
            verts = [(q[0], q[1] + .07, 6), (q[0], q[1] + .07, 12), (q[0] + s * .44, q[1] + .1, 17), (q[0] + s * .44, q[1] + .1, 1), (q[0], q[1] - .07, 6), (q[0], q[1] - .07, 12), (q[0] + s * .44, q[1] - .1, 17), (q[0] + s * .44, q[1] - .1, 1)]
            mesh(verts, [(0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], red, .06, 4)
        box(q[0] - .09, q[1] - .1, 4, .18, .22, 10, mat('#ff6a7c', .35, coat=.5), .05, 5)


def die(x, y, z, k, c, pips, rz=0, faces=((5, 'y'), (3, 'x'), (1, 'up'))):
    m, dot = mat(c, .25, coat=.8), mat(pips, .4)
    with turned(x, y, rz=rz):
        s = .56 * k
        h = s / PX
        box(x - s / 2, y - s / 2, z, s, s, h, m, .1 * k, 7)
        spots = {1: ((0, 0),), 2: ((-1, -1), (1, 1)), 3: ((-1, -1), (0, 0), (1, 1)), 5: ((-1, -1), (1, 1), (-1, 1), (1, -1), (0, 0)), 6: ((-1, -1), (-1, 0), (-1, 1), (1, -1), (1, 0), (1, 1))}
        with ink():
            for n, f in faces:
                for u, v in spots[n]:
                    a, b = u * s * .25, v * s * .25
                    if f == 'y':
                        limb((x + a, y + s / 2 - .02, z + h / 2 + b / PX), (x + a, y + s / 2 + .006, z + h / 2 + b / PX), .06 * k, dot, verts=20)
                    elif f == 'x':
                        limb((x + s / 2 - .02, y + a, z + h / 2 + b / PX), (x + s / 2 + .006, y + a, z + h / 2 + b / PX), .06 * k, dot, verts=20)
                    else:
                        cyl(x + a, y + b, z + h - .8, .06 * k, 1.1, dot, .002, verts=20)


def dice():
    die(.72, 1.02, 0, 1.4, '#e8304a', '#ffffff', 12)
    die(1.46, .72, 0, 1.15, '#fff6e6', '#e8304a', -16, ((6, 'y'), (2, 'x'), (5, 'up')))


def cherry():
    red = mat('#e01f3d', .12, coat=1)
    a, b = cam(-.42, .2, 18, 1, 1), cam(.44, .3, 14, 1, 1)
    ball(*a, .46, red, .96)
    ball(*b, .42, red, .96)
    top = cam(.12, -.1, 66, 1, 1)
    green = mat('#4a8a3c', .5)
    tube([(a[0], a[1], 34), (a[0] + .04, a[1], 48), top], .04, green)
    tube([(b[0], b[1], 29), (b[0], b[1], 48), top], .04, green)
    leaf(top, -28, .86, 6, 14, .24, mat('#5cc258', .4, coat=.4), fold=.15, tip=.8)
    ball(*top, .06, green)


def bigwin():
    g = gold()
    with turned(1, 1, rz=45):
        # A cup on a plinth with 777 on it, coins at its foot.
        lathe(1, 1, 0, [(0, 0), (.44, 0), (.44, 8), (.34, 9.4), (0, 9.4)], mat('#4a2d6b', .3, coat=.7), 64)
        lathe(1, 1, 9, [(0, 0), (.3, 0), (.26, 2), (.07, 6), (.07, 13), (.24, 17), (.46, 28), (.54, 47), (.57, 48.4), (.5, 48.4), (.4, 30), (0, 22)], g, 72)
        for s in (-1, 1):
            tube([(1 + s * .48, 1, 50), (1 + s * .82, 1, 50), (1 + s * .8, 1, 36), (1 + s * .42, 1, 31)], .05, g)
        with ink(.6):
            star(1, 1.5, 42, .2, mat('#fff3b0', .3, coat=.6, emit=.3), .06)
    for r, f, z in ((-.6, .7, 0), (-.34, .84, 0), (.44, .8, 0), (.72, .62, 0), (.6, .72, 3)):
        p = cam(r, f, z, 1, 1)
        cyl(*p, .17, 3, mat('#ffd23f', .3, .7), .02)


def cards():
    with turned(1, 1, rz=45):
        for i, (rank, red, a) in enumerate((('A', False, -26), ('K', True, 0), ('Q', True, 26))):
            with turned(1, 1, -8, ry=a):
                y = .92 + i * .07
                panel([(1 + x, 6 + z) for x, z in ((-.36, 0), (.36, 0), (.36, 50), (-.36, 50))], y, .035, mat('#fffaf0', .35, coat=.5), .012)
                m = mat('#d81f3c' if red else '#2a1b30', .5)
                with ink():
                    lettering(rank, 1 - .2, y + .01, 47, 11, m, depth=.004, bevel=.001)
                    if red:
                        pts = [(0, -9), (.17, 2), (.15, 6), (.08, 7.6), (0, 4), (-.08, 7.6), (-.15, 6), (-.17, 2)]
                    else:
                        pts = [(0, 10), (.17, -1), (.14, -5), (.06, -5), (.04, -2.6), (.08, -9), (-.08, -9), (-.04, -2.6), (-.06, -5), (-.14, -5), (-.17, -1)]
                    panel([(1 + .03 + x * 1.1, 27 + z * 1.1) for x, z in pts], y + .012, .012, m, 0)


def coins():
    m = lambda k: mat('#ffcb35' if k % 2 else '#f5b526', .28, .75)
    for r, f, n in ((-.52, -.2, 9), (.5, -.3, 13), (0, .1, 6), (-.56, .52, 4), (.56, .5, 7), (.02, .82, 2)):
        x, y, _ = cam(r, f, 0, 1, 1)
        for i in range(n):
            cyl(x + (i % 3 - 1) * .012, y, i * 4, .3, 4, m(i), .03)
        with ink(.5):
            with turned(x, y, rz=45):
                lettering('P', x, y, n * 4 + .3, 13, mat('#c07f12', .35, .6), 'up', .006, .002)


def visit():
    # A little casino front with an open door, a welcome mat and a heart.
    slab(rounded(.2, .16, 1.66, 1.7, .08), 0, 3, mat('#75679a', .6), .02)
    box(.36, .3, 3, 1.3, .8, 40, mat('#7c3fc4', .4, coat=.4), .03)
    box(.3, .24, 42, 1.42, .92, 5, gold(), .03)
    box(.5, .3, 46, 1.0, .5, 14, mat('#33203f', .35, coat=.5), .03)
    with ink(.4):
        lettering('OPEN', 1, .82, 53, 8, glow('#ff8fdc', 1.8), depth=.012, width=.86)
    box(.78, 1.06, 3, .46, .06, 27, mat('#ffe3a0', .5, emit=1.0), .01)
    with turned(.78, 1.1, rz=-58):
        box(.78, 1.08, 3, .46, .05, 27, grained('#a5673d', scale=(9, 9, 1.4)), .015)
        ball(1.16, 1.15, 16, .03, gold())
    for x in (.5, 1.44):
        box(x - .1, 1.08, 17, .24, .05, 13, glow('#ffd58a', 1.1), .01)
    slab(rounded(.76, 1.24, .5, .5, .04), 3, .8, velvet('#d3203f'), .005)
    cloth = [mat('#fff1dc', .8), mat('#e0263f', .8)]
    for i in range(6):
        x = .4 + i * .2
        o = mesh([(x, 1.08, 38), (x + .2, 1.08, 38), (x + .2, 1.36, 31), (x, 1.36, 31)], [(0, 1, 2, 3)], cloth[i % 2], smooth=False)
        sol = o.modifiers.new('solid', 'SOLIDIFY')
        sol.thickness = .02
    for x in (.42, 1.6):
        with moved(x - .16, 1.28, 3, .34):
            plant()


def chest():
    wood, g = grained('#9a5c33', scale=(1.4, 9, 9)), gold()
    box(.3, .5, 0, 1.4, .92, 24, wood, .03)
    box(.36, .56, 20, 1.28, .8, 5, mat('#3b2030', .8), .01)
    # A heap of coins and gems in it, the lid open.
    import random
    r = random.Random(6)
    for i in range(46):
        x, y = r.uniform(.44, 1.56), r.uniform(.64, 1.28)
        d = 1 - ((x - 1) / .75) ** 2
        o = cyl(x, y, 22 + 9 * d + r.uniform(-1, 2), .13, 2.4, mat('#ffcb35' if i % 3 else '#ffe07a', .28, .75), .012, verts=28)
        turn(o, x, y, 24, rx=r.uniform(-26, 26), ry=r.uniform(-26, 26))
    gem(.78, 1.1, 27, .13, 11, ['#ff3d62', '#ff8fa4', '#c4123a', '#ffd0d8'], .4)
    gem(1.3, .96, 30, .15, 13, ['#5eead4', '#c9fff4', '#2bb8c9', '#ffffff'], .4)
    with turned(1, .5, 24, rx=-66):
        pts = [(.5 + .46 + math.cos(a) * .46, 24 + math.sin(a) * .36 / PX) for a in [i / 14 * math.pi for i in range(15)]]
        verts = [(x, y, z) for x in (.3, 1.7) for y, z in pts]
        n = len(pts)
        mesh(verts, [tuple(range(n)), tuple(range(n, 2 * n))] + [(i, i + 1, n + i + 1, n + i) for i in range(n - 1)], wood, .02)
        for x in (.4, 1.5):
            tube([(x + .05, y, z + .4) for y, z in pts], .04, g)
    for x in (.36, 1.52):
        box(x, .48, -.2, .12, .96, 24.6, g, .015)
    box(.28, 1.4, 19, 1.44, .04, 4, g, .01)
    box(.88, 1.42, 10, .24, .06, 13, g, .03)
    limb((1, 1.47, 17), (1, 1.49, 17), .04, mat('#33203f', .4))
    box(.985, 1.475, 12.6, .03, .015, 4, mat('#33203f', .4), .002)


ILLOS = {f.__name__: f for f in (backroom, main, pit, lounge, highlimit, penthouse, rooftop, cage, marketing, hospitality, crew, rush, builder, golden, wardrobe, dice, cherry, bigwin, cards, coins, visit, chest)}

SIZE = 320


def finish(name):
    """Crop the render to a square round the drawing with a little air, SIZE px."""
    import lib
    import numpy as np
    path = os.path.join(ROOT, 'public', 'floor', 'illo', f'{name}.webp')
    img = bpy.data.images.load(path, check_existing=False)
    w, h = img.size
    px = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(px)
    px = px.reshape(h, w, 4)
    ys, xs = np.where(px[:, :, 3] > .1)
    side = int(max(xs.max() - xs.min(), ys.max() - ys.min()) * 1.06)
    x0, y0 = (xs.max() + xs.min() - side) // 2, (ys.max() + ys.min() - side) // 2
    out = np.zeros((side, side, 4), dtype=np.float32)
    sx, sy = max(0, x0), max(0, y0)
    ex, ey = min(w, x0 + side), min(h, y0 + side)
    out[sy - y0:ey - y0, sx - x0:ex - x0] = px[sy:ey, sx:ex]
    # Colour under clear pixels would bleed in when scaled.
    crop = bpy.data.images.new('crop', side, side, alpha=True)
    crop.pixels.foreach_set(out.ravel())
    crop.scale(SIZE, SIZE)
    crop.file_format = 'WEBP'
    crop.save(filepath=path, quality=88)
    lib._manifest('illo', name, {'v': hashlib.sha1(open(path, 'rb').read()).hexdigest()[:8]})


if __name__ == '__main__':
    names = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    for name in names or ILLOS:
        reset()
        ILLOS[name]()
        render('illo', name, 2, 2, {'cage': 88, 'golden': 100}.get(name, 64))
        finish(name)
