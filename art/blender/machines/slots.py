"""The slot banks: one cabinet kit, twelve games that each dress it their own way."""
from .kit import *
from . import heroes as H

BANK_W = 3
CAB_W = .9
#: The glass: top-left of the reel plane, how far it leans back.
GLASS_GY, GLASS_Z, GLASS_TILT = .645, 50, 6.1


def bank(n):
    step = .975
    first = (BANK_W - (n - 1) * step - CAB_W) / 2
    return [first + i * step for i in range(n)]


class Skin:
    """How a game dresses its cabinets."""
    def __init__(self, body, dark, reel='#fff4dc', belly=None, header=None, trims=None, buttons=('#ff5a5f', '#ffd23f', '#4ade80'), reel_glow=.3, front=None, crown=None, rough=None):
        self.body, self.dark, self.reel, self.belly, self.header, self.trims = body, dark, reel, belly or lighten(body, .3), header or belly or lighten(body, .3), trims
        self.buttons, self.reel_glow, self.front, self.crown, self.rough = buttons, reel_glow, front, crown, rough


#: How the menus' cabinet is stretched (gx, gy, z).
ICON_SHAPE = (1.4, 1.2, .84)
#: What the reels stopped on in the menus' picture: a gem, a star, a heart.
ICON_REELS = [
    ([(-1, .3), (-.5, .9), (.5, .9), (1, .3), (0, -1)], '#22b8e0'),
    (star(0, 0, 1.15, .48), '#ffb020'),
    ([(1.0 * math.sin(t) ** 3, .82 * math.cos(t) - .32 * math.cos(2 * t) - .13 * math.cos(3 * t)) for t in [i / 24 * math.tau for i in range(24)]], '#ef2f4a')
]


def cabinet(x, z0, k, header=True, lever=False):
    """One machine, back at gy .2, screen towards the viewer. Returns (x, top z)."""
    w = CAB_W
    main = body(k.body, k.rough)
    dark = lacquer(darken(k.dark, .25)) if not S.gold else lacquer(darken(S.accent, .35))
    edge = trim(k.trims)
    box(x + .03, .24, z0, w - .06, .5, 5, mat('#2a2030', .5), .015)
    front = [(.76, 3), (.76, 21), (.705, 28), (GLASS_GY, GLASS_Z)]
    if header:
        front += [(.66, 53), (.735, 65), (.72, 68)]
        top = 68
        shape = [(.2, 3), *front, (.62, 69.5), (.3, 69.5), (.2, 66)]
    else:
        front += [(.6, 54.5), (.52, 57)]
        top = 57
        shape = [(.2, 3), *front, (.3, 57.5), (.2, 54)]
    side([(y, z0 + z) for y, z in shape], x, w, main, .03, 4)
    # Edge moulding down both sides of the front.
    for gx in (x + .012, x + w - .012):
        tube([(gx, y + .008, z0 + z) for y, z in front], .021, edge, smooth=False)
    # The reels behind glass.
    f = Face(x, GLASS_GY, z0 + GLASS_Z, GLASS_TILT)
    fw = w * 32
    f.plate(2, .4, fw - 4, 21, .018, .05, edge, 3)
    f.plate(3.1, 1.6, fw - 6.2, 18.6, .024, .03, mat('#150d22', .25, coat=.5), 2)
    rw = (fw - 7.6) / 3
    for i in range(3):
        noink(f.plate(3.8 + i * rw + .28, 2.6, rw - .56, 16.6, .03, .02, mat(k.reel, .4, emit=k.reel_glow), 1.1, .003))
    if S.icon:
        for i, (points, c) in enumerate(ICON_REELS):
            noink(f.shape([(3.8 + (i + .5) * rw + u * rw * .42, 10.9 - v * rw * .5) for u, v in points], .036, .02, mat(c, .4, emit=.15), .001))
    ox, oy = scr(*f.pt(3.8, 2.6, .032))
    ax, ay = scr(*f.pt(3.8, 3.6, .032))
    S.screens.append((ox, oy, ax - ox, ay - oy, rw * 3, 16.6))
    # Button deck.
    side([(.69, z0 + 20.5), (.9, z0 + 19), (.925, z0 + 21), (.905, z0 + 23.2), (.70, z0 + 28.5)], x + .015, w - .03, dark, .014)
    tube([(x + .03, .918, z0 + 21.4), (x + w - .03, .918, z0 + 21.4)], .016, edge)
    for i, c in enumerate(k.buttons):
        noink(ball(x + .2 + i * .15, .81, z0 + 26.2, .042, mat(c, .3, emit=.7), .6))
    ball(x + w - .19, .805, z0 + 26.6, .075, mat(S.accent if not S.gold else '#ff4d5e', .25, emit=.45, coat=.5), .55)
    # Belly glass.
    b = Face(x, .76, z0 + 19.5)
    b.plate(3, 1.2, fw - 6, 13.6, .012, .04, edge, 3)
    b.plate(4.1, 2.3, fw - 8.2, 11.4, .018, .03, mat(k.belly if not S.gold else S.accent, .35, emit=.28, coat=.5), 2.2)
    if k.front:
        k.front(b, fw)
    if header:
        h = Face(x, .735, z0 + 65.3, -12)
        h.plate(2.2, .3, fw - 4.4, 11.6, .012, .04, edge, 3)
        h.plate(3.3, 1.4, fw - 6.6, 9.4, .018, .03, mat(k.header if not S.gold else lighten(S.accent, .1), .35, emit=.4, coat=.5), 2.2)
        if k.crown:
            k.crown(h, fw)
        if S.level >= 4:
            h.bulbs((3, .2), (fw - 3, .2), 5, 1.25, .02)
    if lever:
        # The bandit's arm on the viewer's right.
        gx = x + w
        cyl(gx + .03, .56, z0 + 22, .055, 6, metal(), .01)
        capsule((gx + .05, .56, z0 + 25), (gx + .06, .66, z0 + 46), .02, metal())
        ball(gx + .06, .67, z0 + 48, .062, lacquer('#e11d48'))
    return x + w / 2, z0 + top


# ── the games ──────────────────────────────────────────────────────────────

def bank_of(k, hero, small=.72, big=1.25, lever=False, back=None, minis=None, dress=None):
    """The way a bank grows: two machines with a little topper, a third with a big hero, trim, then the showpiece.
    `minis` are the toppers of the smaller machines, `dress(x, z0, i, n)` adds to every cabinet."""
    lv = S.level
    if S.icon:
        # The menus' picture: one machine, broad and short so its reels read at 60 px, its hero in full.
        with made() as m:
            cx, z = cabinet(.05, 0, k, lever=lever)
            if dress:
                dress(.05, 0, 0, 1)
        sx, sy, sz = ICON_SHAPE
        for o in m.objs:
            o.matrix_world = Matrix.Diagonal((sx, sy, sz, 1)) @ o.matrix_basis
        hero(cx * sx, .42 * sy, z * sz + 1, big * 1.2)
        return
    z0 = ground(3, 1)
    n = 2 if lv <= 2 else 3
    minis = minis or [hero] * 3
    tops = []
    for i, x in enumerate(bank(n)):
        tops.append(cabinet(x, z0, k, header=lv >= 2, lever=lever))
        if dress:
            dress(x, z0, i, n)
    if lv == 1:
        minis[0](tops[1][0], .42, tops[1][1], small)
    elif lv == 2:
        for i, (cx, z) in enumerate(tops):
            minis[i](cx, .42, z + 1, small)
    elif lv == 3:
        hero(tops[1][0], .42, tops[1][1] + 1, big)
    elif lv == 4:
        for i, (cx, z) in enumerate(tops):
            (hero if i == 1 else minis[i])(cx, .42, z + 1, big if i == 1 else small)
    else:
        (back or backdrop)(z0, k)
        hero(1.5, .34, 92.5, big * 1.04)


def backdrop(z0, k, wall=None, board=None, z=77, h=16, face=None, posts=True):
    """The showpiece's marquee: a lit sign box riding on the cabinets, held up from behind."""
    slab([(.12, .04), (BANK_W - .12, .04), (BANK_W - .12, .16), (.12, .16)], z0, z - z0 + 4, body(wall or k.body), .02)
    if posts:
        for gx in (.08, BANK_W - .18):
            box(gx, .05, z0, .1, .13, z - z0 + 2, metal(), .02)
    return sign_board(.06, .6, z, BANK_W - .12, h, body(board or darken(k.body, .3)), face, bulbs=13, depth=.5)


def side_art(x, z0, m, emblem=None, m2=None, header=None):
    """A panel on the bank's right flank, following the cabinet's curve."""
    header = S.level >= 2 if header is None else header
    pts = [(.27, 9), (.68, 9), (.68, 21), (.63, 28), (.575, 49)] + ([(.6, 54), (.66, 63), (.6, 64.5)] if header else [(.54, 51.5)]) + [(.27, 63 if header else 51.5)]
    noink(side([(y, z0 + z) for y, z in pts], x + CAB_W - .012, .02, m, .004))
    if emblem:
        noink(side([(.46 + dy, z0 + 36 + dz) for dy, dz in emblem], x + CAB_W, .02, m2 or metal(), .003))


def spiky(r=.12, points=5, inner=.45):
    return [(x, y / PX) for x, y in star(0, 0, r, inner, points)]


def fringe(f, fw, rows, y0=0, dy=3.0, out=.02, n=6):
    """Cut-paper fringe, a colour a row."""
    for r, c in enumerate(rows):
        m = mat(c, .7, emit=.1)
        for i in range(n):
            u = (i + .5) * fw / n
            s = fw / n * .5
            noink(f.shape([(u - s, y0 + r * dy), (u + s, y0 + r * dy), (u + s * .75, y0 + r * dy + dy * 1.25), (u, y0 + r * dy + dy * .95), (u - s * .75, y0 + r * dy + dy * 1.25)], out + .012 * (len(rows) - r), .012, m, .002))


def last(i, n):
    return i == n - 1


def spinata():
    def front(f, fw):
        noink(f.shape(star(fw / 2, 8, 5, .5, 8), .04, .03, mat('#ffd23f', .35, emit=.25), .004))
    def crown(f, fw):
        fringe(Face(f.gx + 3.7 / 32, f.gy, f.z, f.tilt), fw - 7.4, ('#ffd23f', '#22c6c0', '#7c3aed'), 1.6, 2.9, .03)
    k = Skin('#f0356b', '#7a1f8f', belly='#7c2fd0', header='#ff7ab8', trims='#ffc83d', front=front, crown=crown)
    def dress(x, z0, i, n):
        if last(i, n):
            side_art(x, z0, body('#b51f66') if not S.gold else lacquer(S.accent), spiky(.13, 8, .5), mat('#ffd23f', .4))
    def back(z0, k):
        backdrop(z0, k, '#7c2fd0', '#6d22b8')
        # Bunting along the marquee.
        for i in range(13):
            c = ('#ffd23f', '#22c6c0', '#ff7a2e', '#ff5ca8')[i % 4]
            u = .1 + i * .216
            noink(panel([(u, 78), (u + .19, 78), (u + .095, 70.5)], .755, .015, mat(c, .6, emit=.15), .002))
    bank_of(k, H.donkey, back=back, dress=dress)


def paw(f, u, v, m, s=1.0, out=.035, spin=0):
    """A paw print on a face, about 9 px across."""
    c, d = math.cos(math.radians(spin)), math.sin(math.radians(spin))
    for dx, dy, rx, ry in ((0, 1.6, 3.2, 2.6), (-3.7, -1.6, 1.25, 1.6), (-1.35, -3.6, 1.35, 1.75), (1.35, -3.6, 1.35, 1.75), (3.7, -1.6, 1.25, 1.6)):
        x, y = u + (dx * c - dy * d) * s, v + (dx * d + dy * c) * s
        noink(f.shape(arc(x, y, rx * s, ry * s, 0, 360, 20)[:-1], out, .03, m, .003))


def trashpanda():
    def front(f, fw):
        paw(f, fw / 2, 8, mat('#1f2b12', .5))
    def crown(f, fw):
        # Hazard tape.
        for i in range(5):
            u = 4 + i * 4.6
            noink(f.shape([(u, 10.4), (u + 2.3, 10.4), (u + 4.6, 1.8), (u + 2.3, 1.8)], .03, .02, mat('#1d1a22', .5), .001))
    k = Skin('#7fbf1c', '#3a4a2a', reel='#eef8d2', belly='#c8f05a', header='#ffd02e', trims='#3c4636', front=front, crown=crown)
    def dress(x, z0, i, n):
        if last(i, n):
            side_art(x, z0, body('#4f7d14') if not S.gold else lacquer(S.accent))
            for j in range(4):
                noink(box(x + CAB_W, .33, z0 + 12 + j * 3.6, .012, .3, 1.7, mat('#24301a', .5), .003))
            # The poster of the one they are looking for.
            f = Flank(x + CAB_W, .3, z0 + 49)
            noink(f.shape([(0, 0), (8.8, .5), (9.2, 17), (.4, 17.6)], .014, mat('#ffe9b8', .7)))
            noink(f.disc(4.6, 9.4, 3, .02, mat(H.FUR, .7)), f.shape([(1.7, 8), (7.5, 8), (7.2, 10.4), (2, 10.4)], .026, mat(H.MASK, .6)))
            for s in (-1, 1):
                noink(f.disc(4.6 + s * 1.4, 9.2, .62, .032, mat('#ffffff', .5, emit=.4)))
            noink(f.shape([(.9, 6.6), (8.3, 6.6), (6.6, 5.6), (6.4, 3), (2.8, 3), (2.6, 5.6)], .03, mat('#3a3346', .7)), f.shape([(2.6, 5.7), (6.6, 5.7), (6.55, 4.7), (2.65, 4.7)], .036, mat('#e02f3a', .5)))
            noink(f.shape([(1.4, 14), (7.8, 14), (7.8, 15.6), (1.4, 15.6)], .02, mat('#e02f3a', .5)))
    def back(z0, k):
        wall = mat('#8c4a3a', .8) if not S.gold else rich_gold()
        backdrop(z0, k, board='#2f3a22', posts=False)
        for r in range(8):
            for i in range(2):
                noink(box(-.0 + (.02 if i == 0 else 2.86), .03, z0 + r * 8.2, .12, .16, 7.4, wall, .012))
    bank_of(k, H.raccoon, back=back, dress=dress, big=1.12, small=.68)


class Flank:
    """The right side of a cabinet, seen by the viewer: px u to the right (towards the back), v down."""
    def __init__(self, gx, gy, z):
        self.gx, self.gy, self.z = gx, gy, z

    def shape(self, points, out, m):
        return side([(self.gy + .3 - u / 32, self.z - v) for u, v in points], self.gx - .01, out + .01, m, .001)

    def disc(self, u, v, r, out, m):
        return self.shape(arc(u, v, r, r, 0, 360, 24)[:-1], out, m)


#: How a print grows up.
TIERS = (('#c9763a', .3, .75), ('#dfe6ee', .2, .8), ('#ffc62e', .22, .8))


def tier(i):
    c, rough, metal_ = TIERS[i]
    return mat(c, rough, metal_, emit=.22)


def streetlamp(gx, gy, z, h, lean=0, beam=0):
    """An old alley lamp: a crook of iron and a warm light under its hood; `beam` px of light hang under it."""
    iron = mat('#1d3d46', .4, .5) if not S.gold else rich_gold()
    cyl(gx, gy, z, .075, 4, iron, .01)
    cyl(gx, gy, z + 3, .05, 3, iron, .008)
    top = z + h
    tube([(gx, gy, z + 4), (gx, gy, top - 5), (gx + lean * .15, gy, top + 1), (gx + lean * .75, gy, top + 1), (gx + lean, gy, top - 4)], .026, iron)
    lathe(gx + lean, gy, top - 9, [(.15, 0), (.14, 1.4), (.06, 4.6), (.03, 6), (0, 6)], iron)
    noink(ball(gx + lean, gy, top - 10, .115, mat('#ffe2a0', .4, emit=2.6), .85))
    if beam:
        noink(cyl(gx + lean, gy, top - 9 - beam, .3, beam, mat('#ff9c3a', .6, emit=.35, alpha=.4), 0, top=.1))
    S.lights.append(scr(gx + lean, gy, top - 9))


def stickypaws():
    brick, dusk = '#b5503a', '#17414b'
    if S.gold:
        # Gold on gold says nothing: teal enamel on the golden one.
        S.accent = '#1c7c88'
    count = [0]
    def front(f, fw):
        # Bronze, silver, gold: a print a machine.
        n = 1 if S.icon else 2 if S.level <= 2 else 3
        i = 2 if n - count[0] == 1 else count[0]
        count[0] += 1
        paw(f, fw / 2, 8.1, tier(i), 1.12, .045)
    def crown(f, fw):
        # A flashlight finds what the dark hides.
        noink(f.shape([(9, 4.9), (fw - 4.4, 1.9), (fw - 3.8, 6), (fw - 4.4, 10.2), (9, 7.5)], .026, .02, mat('#ffe08a', .5, emit=1.0), .001))
        body_ = mat('#e6483c', .35, coat=.5)
        noink(f.shape([(3.8, 4.7), (7, 4.7), (9.6, 2.8), (9.6, 9.4), (7, 7.6), (3.8, 7.6)], .045, .03, body_, .003))
        paw(f, fw - 9.2, 6.3, mat('#a85410', .4), .82, .036, 14)
    k = Skin(brick, '#1f5059', reel='#ffeccb', belly=dusk, header=dusk, trims='#ffb43a', front=front, crown=crown, buttons=('#e08a4a', '#e8eef4', '#ffd23f'), rough=.55)
    def dress(x, z0, i, n):
        if not last(i, n):
            return
        # Brickwork up the flank.
        header = S.level >= 2 or S.icon
        def reach(z):
            for (z1, y1), (z2, y2) in zip(edge, edge[1:]):
                if z <= z2:
                    return y1 + (y2 - y1) * (z - z1) / (z2 - z1)
            return edge[-1][1]
        edge = [(4, .725), (21, .725), (28, .665), (50, .605), (53, .62), (65, .695), (69, .6)] if header else [(4, .725), (21, .725), (28, .665), (50, .605), (55, .53)]
        noink(side([(.225, z0 + 5)] + [(y + .005, z0 + z) for z, y in [(max(5, z), y) for z, y in edge[:-1]]] + [(.225, z0 + (65 if header else 51))], x + CAB_W - .012, .016, mat('#6d2c2b', .8) if not S.gold else lacquer(darken(S.accent, .3)), .001))
        tones = ('#c25a40', '#ab4836', '#d06c49', '#b5503a')
        for r in range(12 if header else 9):
            z = 5.6 + r * 5
            y1 = min(reach(z), reach(z + 4.2)) - .012
            y, j = .235 - (.1 if r % 2 else 0), 0
            while y < y1 - .03:
                a, b = max(.235, y), min(y1, y + .18)
                if b - a > .03:
                    noink(box(x + CAB_W - .005, a, z0 + z, .025, b - a, 4.2, mat(tones[(r * 5 + j * 3) % 4], .7) if not S.gold else rich_gold(), .006, 2))
                y, j = y + .2, j + 1
        # The prints walk up the wall.
        f = Flank(x + CAB_W + .02, .3, z0 + (60 if header else 49))
        for t, (u, v, spin) in ((0, (6.8, 44, 14)), (1, (4.6, 28, -16)), (2, (7, 12, 12))) if header else ((0, (6.8, 34, 12)), (2, (4.8, 14, -10))):
            c, d = math.cos(math.radians(spin)), math.sin(math.radians(spin))
            for dx, dy, r in ((0, 1.6, 2.9), (-3.6, -1.6, 1.4), (-1.3, -3.6, 1.55), (1.3, -3.6, 1.55), (3.6, -1.6, 1.4)):
                noink(f.disc(u + (dx * c - dy * d) * .78, v + (dx * d + dy * c) * .92, r * .8, .018, tier(t)))
    def back(z0, k):
        slate = mat('#25606a', .6) if not S.gold else lacquer(S.accent)
        backdrop(z0, k, '#1b4a54', dusk, posts=False)
        # The alley's wall rises behind it all.
        for r in range(9):
            for gx in (-.0, 2.85):
                noink(box(gx + (.012 if r % 2 else 0), .03, z0 + r * 8.2, .15, .17, 7.4, mat(('#c25a40', '#ab4836')[r % 2], .7) if not S.gold else rich_gold(), .014))
        # A chimney, a stash behind it.
        for r in range(4):
            box(2.52 + (.01 if r % 2 else 0), .16, 93 + r * 4.4, .3, .24, 4.3, mat(('#c25a40', '#ab4836')[r % 2], .7) if not S.gold else rich_gold(), .014)
        box(2.485, .13, 110.6, .37, .3, 2.6, slate, .012)
        for gx in (2.59, 2.75):
            cyl(gx, .28, 113, .05, 5, mat('#8a3b30', .6) if not S.gold else metal(), .008)
        coins(2.33, .47, 93, 4, .085)
        coins(2.15, .53, 93, 2, .085)
        streetlamp(.66, .24, 93, 42, -.36, 24)
    minis = [lambda *a: H.burglar(*a, pot=False, sack=False), H.honeypot, H.loot] if S.level <= 2 else [H.honeypot, H.burglar, H.loot]
    bank_of(k, H.burglar, back=back, dress=dress, big=1.12, small=.78, minis=minis)


def fireinthehole():
    iron = lambda: mat('#5d5563', .42, .8) if not S.gold else lacquer(darken(S.accent, .2))
    def front(f, fw):
        f.text('TNT', fw / 2, 8.2, 7.6, .035, mat('#fff1d0', .5, emit=.3), .02)
    def crown(f, fw):
        # Glowing embers behind an iron grate.
        for i in range(4):
            noink(f.plate(5.4 + i * 5, 1.6, 1.3, 9, .035, .02, iron(), .4, .002))
    k = Skin('#b06a34', '#4a3438', reel='#ffe9c2', belly='#d3262f', header='#ff8a1e', trims='#6a5f6e', front=front, crown=crown, rough=.6)
    def dress(x, z0, i, n):
        if last(i, n):
            top = 66 if S.level >= 2 else 53
            for y in (.34, .47, .6):
                noink(box(x + CAB_W - .004, y - .008, z0 + 6, .012, .016, (top if y < .55 else 46) - 8, mat('#5e3318', .8) if not S.gold else gold(), .002))
        for z in (12, 45):
            side([(.19, z0 + z), (.19, z0 + z + 4), (.6 if z > 40 else .73, z0 + z + 4), (.6 if z > 40 else .73, z0 + z)], x - .012, CAB_W + .024, iron(), .006)
            if last(i, n):
                for y in (.27, .4, .53):
                    noink(ball(x + CAB_W + .012, y, z0 + z + 2, .022, metal()))
    def back(z0, k):
        beam = wood('#8a5128') if not S.gold else rich_gold()
        f = backdrop(z0, k, '#5b3a2c', '#7a4622', posts=False)
        for gx in (.0, 2.84):
            box(gx, .02, z0, .17, .24, 74, beam, .02)
            box(gx - .01, .01, 70, .19, .26, 4, iron(), .01)
        for gx in (.12, 2.88):
            lantern(gx, .4, 93)
    bank_of(k, H.minecart, back=back, dress=dress, big=1.1, small=.66)


def lantern(gx, gy, z):
    m = metal()
    cyl(gx, gy, z, .06, 2, m, .004)
    noink(cyl(gx, gy, z + 2, .045, 7, mat('#ffb02e', .4, emit=2.2), .004))
    cyl(gx, gy, z + 9, .06, 2.4, m, .004, top=.03)
    S.lights.append(scr(gx, gy, z + 5))


def candymadness():
    def front(f, fw):
        f.disc(fw / 2, 8.2, 4.3, .04, .04, mat('#ff4fa3', .3, coat=.6))
        for s in (-1, 1):
            noink(f.shape([(fw / 2 + s * 3.6, 8.2), (fw / 2 + s * 8, 5), (fw / 2 + s * 8, 11.4)], .035, .03, mat('#ff9fd0', .4), .003))
        noink(f.shape([(fw / 2 - 2.6, 5.2), (fw / 2 - .6, 4.2), (fw / 2 + 2.4, 11), (fw / 2 + .4, 12)], .048, .02, mat('#ffffff', .4), .002))
    k = Skin('#ff86c6', '#a83bd6', reel='#fff4fb', belly='#aef3ee', header='#fff3a8', trims='#ffffff', front=front, buttons=('#22c6c0', '#ffd23f', '#a855f7'))
    def dress(x, z0, i, n):
        # Frosting running down over the top edge.
        icing = mat('#fff6fb', .25, coat=.7) if not S.gold else lacquer(lighten(S.accent, .2))
        top = 69.5 if S.level >= 2 else 57.5
        gy = .7 if S.level >= 2 else .55
        slab(rrect(x + .0, .2, CAB_W, gy - .2 + .05, .1), z0 + top - 1.6, 3.4, icing, .03, 4)
        for j, d in enumerate((5, 9, 6, 11, 7)):
            capsule((x + .1 + j * .175, gy + .035, z0 + top), (x + .1 + j * .175, gy + .045, z0 + top - d * .62), .062, icing, .05)
        if last(i, n):
            for j, d in enumerate((6, 10, 5)):
                capsule((x + CAB_W - .02, .28 + j * .14, z0 + top), (x + CAB_W - .012, .28 + j * .14, z0 + top - d), .058, icing, .046)
            for y, z, c in ((.36, 20, '#ffd23f'), (.55, 30, '#22c6c0'), (.38, 42, '#a855f7'), (.6, 14, '#ffffff')):
                noink(side([(y + math.cos(a / 10 * math.tau) * .055, z0 + z + math.sin(a / 10 * math.tau) * .055 / PX) for a in range(10)], x + CAB_W - .005, .02, mat(c, .4), .003))
        sprinkle = ('#ff4fa3', '#22c6c0', '#ffd23f', '#a855f7')
        for j in range(8):
            noink(box(x + .1 + (j * .37) % .7, .27 + (j * .23) % .32, z0 + top + 1.4, .05, .022, 1, mat(sprinkle[j % 4], .4), .004))
    def back(z0, k):
        for gx in (.09, 2.91):
            for j in range(11):
                cyl(gx, .1, z0 + j * 6.6, .085, 6.8, mat('#ffffff', .3, coat=.5) if j % 2 else lacquer('#ff3f9a') if not S.gold else rich_gold(), 0)
        backdrop(z0, k, '#c06cf0', '#ff4fa3', posts=False)
    bank_of(k, H.lollipop, back=back, dress=dress, minis=[lambda *a: H.lollipop(*a, flanked=False)] * 3)


def bookofshadows():
    def front(f, fw):
        # The all-seeing eye.
        cx, cy = fw / 2, 8
        noink(f.shape([(cx - 7, cy), *[(cx + a, cy - 3.8 * math.cos(a / 7 * math.pi / 2)) for a in range(-5, 6, 2)], (cx + 7, cy), *[(cx + a, cy + 3.8 * math.cos(a / 7 * math.pi / 2)) for a in range(5, -6, -2)]], .035, .03, mat('#ffe7a8', .4, emit=.6), .002))
        noink(f.disc(cx, cy, 2.7, .045, .03, mat('#7c1fe0', .3)), f.disc(cx, cy, 1.1, .055, .03, mat('#120626', .3)))
    def crown(f, fw):
        # A pointed gothic crest over the glass.
        cx = fw / 2
        f.shape([(1, 2), (cx - 6, .5), (cx, -9), (cx + 6, .5), (fw - 1, 2), (fw - 1, 4), (1, 4)], .012, .07, gold() if not S.gold else rich_gold(), .008)
        noink(f.disc(cx, -1.4, 2.6, .03, .04, mat('#c084fc', .2, emit=1.4)))
        for i in range(3):
            noink(f.shape(star(6 + i * 8.4, 7.4, 2.4, .4, 4), .035, .02, mat('#ffe7a8', .4, emit=.8), .001))
    k = Skin('#6a35c8', '#2c1650', reel='#f6e6c0', belly='#3b1478', header='#4b1f9e', trims='#e8b54a', front=front, crown=crown, buttons=('#c084fc', '#ffd23f', '#f472b6'))
    def dress(x, z0, i, n):
        if last(i, n):
            side_art(x, z0, body('#46208f') if not S.gold else lacquer(S.accent), [(0, 8), (.1, 0), (0, -8), (-.1, 0)], gold() if not S.gold else rich_gold())
        top = z0 + (69 if S.level >= 2 else 57)
        if S.level in (3, 4) and i != 1:
            for dx, h in ((.24, 9), (.42, 13), (.6, 7)):
                candle(x + dx, .4, top, h)
    def back(z0, k):
        backdrop(z0, k, '#3a1a78', '#4b1f9e')
        for gx in (.1, 2.9):
            cone_top = 92
            H.cone(gx, .3, cone_top, .1, 16, gold())
            ball(gx, .3, cone_top + 17, .035, mat('#c084fc', .3, emit=1.6))
    bank_of(k, H.spellbook, back=back, dress=dress, big=1.2, small=.66)


def candle(gx, gy, z, h):
    cyl(gx, gy, z, .05, h, mat('#fff0d6', .5, emit=.12), .01)
    noink(taper([(gx, gy, z + h - .5), (gx + .008, gy, z + h + 2.4), (gx, gy, z + h + 6)], [.014, .03, .002], mat('#ffb52e', .4, emit=2.6)))
    S.lights.append(scr(gx, gy, z + h + 3))


def xenoslot():
    cream, violet = '#ffe9c4', '#4a2a66'
    def front(f, fw):
        # An alien face.
        cx, cy = fw / 2, 7.8
        noink(f.shape([(cx + math.cos(a) * (4.6 + math.sin(-a) * .8), cy + math.sin(a) * (4.4 if math.sin(a) < 0 else 5.6)) for a in [i / 24 * math.tau for i in range(24)]], .035, .03, mat('#8df05a', .3, emit=.45), .003))
        for s in (-1, 1):
            noink(f.shape([(cx + s * (2 + math.cos(a) * 1.9), cy - .4 + math.sin(a) * 1.2 - s * math.cos(a) * .8) for a in [i / 12 * math.tau for i in range(12)]], .048, .03, mat('#0f1426', .2), .001))
    def crown(f, fw):
        # Slime over the edge of the sign.
        n = 8
        for i in range(n):
            w = (fw - 5) / n
            h = (3.4, 6.2, 4.2, 7.6, 3.2, 5.4, 4, 6.6)[i]
            noink(f.plate(2.6 + i * w, 1.6, w * .98, h, .03, .02, mat('#8dff3c', .15, coat=1, emit=.7), .9, .001))
    k = Skin('#c5281f', '#2b1a3d', reel=cream, belly='#3a1f55', header='#3a1f55', trims='#ffd9a0', front=front, crown=crown, buttons=('#8df05a', '#ffd23f', '#ff5ca8'), rough=.5)
    def dress(x, z0, i, n):
        # A barn roof on every cabinet.
        top = z0 + (68.5 if S.level >= 2 or S.icon else 56.5)
        roof = lacquer(violet) if not S.gold else lacquer(S.accent)
        slab(rrect(x + .02, .2, CAB_W - .04, .42 if S.level >= 2 else .34, .06), top, 2.4, roof, .02, 5)
        slab(rrect(x + .1, .26, CAB_W - .2, .3 if S.level >= 2 else .22, .06), top + 2.4, 2.2, roof, .03, 5)
        if last(i, n):
            side_art(x, z0, lacquer('#8f1a16') if not S.gold else lacquer(S.accent))
            # Barn boards, crossed.
            board = mat(cream, .5)
            for a, b in (((.31, 12), (.62, 26)), ((.62, 12), (.31, 26)), ((.3, 30), (.56, 46)), ((.56, 30), (.3, 46))):
                capsule((x + CAB_W + .008, a[0], z0 + a[1]), (x + CAB_W + .008, b[0], z0 + b[1]), .024, board)
        if S.level in (3, 4) and i != 1:
            # Corn beside the ship.
            gx = x + CAB_W / 2
            leaf_, ear = statue('#4fa538'), statue('#ffc531')
            capsule((gx, .4, top + 4), (gx, .4, top + 17), .016, leaf_)
            ball(gx, .42, top + 13, .05, ear, 1.9)
            for s in (-1, 1):
                capsule((gx, .4, top + 7 + s), (gx + s * .11, .42, top + 14 + s), .018, leaf_)
    def back(z0, k):
        backdrop(z0, k, '#8f1a16', '#3a1f55', posts=False)
        for gx in (.07, 2.93):
            # Silos.
            lathe(gx, .12, z0, [(0, 0), (.1, 0), (.1, 74), (.09, 79), (.05, 83), (0, 84)], mat('#cdb6d6', .5) if not S.gold else rich_gold())
            for z in (12, 28, 44, 60):
                noink(torus(gx, .12, z, .102, .012, lacquer('#c5281f') if not S.gold else rich_gold()))
    bank_of(k, H.ufo, back=back, dress=dress, big=1.2, small=.62, minis=[H.ufo] * 3)


def emberportals():
    hot = lambda: mat('#ff8a1e', .4, emit=1.7)
    def front(f, fw):
        # A burning rune.
        cx, cy = fw / 2, 8
        noink(f.frame(cx - 4.2, cy - 4.2, 8.4, 8.4, .035, .014, hot(), 4.2))
        noink(f.shape([(cx, cy - 4), (cx + 2.6, cy + 1), (cx + 1.4, cy + 3.6), (cx - 1.4, cy + 3.6), (cx - 2.6, cy + 1), (cx - .8, cy - .6)], .04, .02, mat('#ffd05a', .4, emit=1.4), .001))
    def crown(f, fw):
        for i in range(5):
            h = (5, 7.6, 4.8, 8, 5.4)[i]
            u = 4 + i * 4.3
            noink(f.shape([(u, 10.6), (u + 4.2, 10.6), (u + 3.4, 10.6 - h * .5), (u + 2.4, 10.6 - h), (u + 1.6, 10.6 - h * .45)], .03, .02, mat('#ffb52e' if i % 2 else '#ff6a1a', .4, emit=1.2), .001))
    k = Skin('#5f4768', '#3a2440', reel='#ffe6c4', belly='#2a1230', header='#7a1f3a', trims='#ff9a3c', front=front, crown=crown, buttons=('#ff6a1a', '#ffd23f', '#a855f7'), rough=.62)
    def dress(x, z0, i, n):
        # Lava seams on the flank, rough stones on top.
        stone = mat('#4d3856', .7) if not S.gold else rich_gold()
        top = z0 + (69 if S.level >= 2 else 57)
        if last(i, n):
            for p in ([(.3, 8), (.4, 18), (.34, 27), (.48, 37), (.4, 48)], [(.4, 18), (.56, 22), (.66, 16)], [(.48, 37), (.58, 42), (.52, 50)]):
                noink(tube([(x + CAB_W, y, z0 + z) for y, z in p], .016, hot(), smooth=False))
        if S.level >= 2 and not (S.level == 3 and i == 1):
            for j, (dx, dy, r) in enumerate([(.12, .34, .09), (.77, .36, .1), (.72, .56, .07), (.18, .56, .06)]):
                bpy.ops.mesh.primitive_ico_sphere_add(radius=r, subdivisions=1, location=at(x + dx, dy, top + .6), rotation=(j, i + j * 2, 0))
                bpy.context.object.data.materials.append(stone)
    def back(z0, k):
        backdrop(z0, k, '#3a2440', '#3a1a30', posts=False)
        stone = [mat('#6a5474', .65), mat('#584362', .65)] if not S.gold else [rich_gold()] * 2
        for gx in (.1, 2.9):
            for j in range(8):
                box(gx - .1 + (j % 2) * .012, .02, z0 + j * 9.4, .19, .22, 9.6, stone[j % 2], .025)
            lathe(gx, .13, z0 + 75, [(0, 0), (.06, 0), (.12, 5), (.13, 7), (.1, 7), (0, 5)], gold())
            taper([(gx, .13, z0 + 80), (gx + .03, .13, z0 + 87), (gx - .02, .13, z0 + 93), (gx + .01, .13, z0 + 99)], [.07, .085, .045, .003], mat('#ff8a1e', .4, emit=1.5))
            noink(taper([(gx, .2, z0 + 81), (gx + .01, .2, z0 + 86), (gx, .2, z0 + 91)], [.045, .045, .003], mat('#ffe066', .4, emit=1.8)))
            S.lights.append(scr(gx, .13, z0 + 88))
    bank_of(k, H.portal, back=back, dress=dress, big=1.15, small=.64)


def aethergates():
    au = lambda: gold() if not S.gold else lacquer(S.accent)
    marb = lambda: marble('#f7f2e8') if not S.gold else rich_gold()
    def front(f, fw):
        noink(f.shape([(fw / 2 + x * 5.4, 8 - y * 5.4) for x, y in [(-.02, 1), (.4, 1), (.14, .24), (.44, .24), (-.2, -1), (-.04, -.12), (-.36, -.12)]], .04, .03, mat('#ffd93d', .3, emit=.7), .002))
    def crown(f, fw):
        # Every machine is a little temple.
        cx = fw / 2
        f.shape([(-1, 1.6), (cx, -8), (fw + 1, 1.6)], .04, .3, marb(), .01)
        noink(f.shape([(5, .2), (cx, -5.8), (fw - 5, .2)], .05, .02, au(), .003))
        for i in range(4):
            noink(f.shape(star(5.4 + i * 6, 6, 1.9, .42, 5), .035, .02, mat('#fff6c9', .4, emit=1), .001))
    k = Skin('#f4eee2', '#c9971f', reel='#fffaf0', belly='#3f9ff0', header='#57b6ff', trims='#e8b52e', front=front, crown=crown, buttons=('#57b6ff', '#ffffff', '#ffd23f'), rough=.3)
    def dress(x, z0, i, n):
        if last(i, n):
            H.column(x + CAB_W + .0, .66, z0, 26, .05, marb(), au())
            side_art(x, z0, lacquer('#57b6ff') if not S.gold else lacquer(S.accent), [(-.02, 9), (.07, 9), (.02, 2), (.08, 2), (-.05, -9), (-.01, -1), (-.07, -1)], mat('#ffd93d', .3, emit=.5))
    def back(z0, k):
        backdrop(z0, k, '#57b6ff', '#1d5fae', posts=False)
        for gx in (.1, 2.9):
            H.column(gx, .13, z0, 90 - z0, .085, marb(), au())
            blob([(gx, .4, 95, .1), (gx - .07, .45, 94, .075), (gx + .07, .45, 94, .075)], mat('#ffffff', .8, emit=.12), .022)
    bank_of(k, H.gatekeeper, back=back, dress=dress, big=1.12, small=.6)


def piggyriot():
    def front(f, fw):
        noink(f.disc(fw / 2, 8, 4.8, .04, .04, mat('#ffc42e', .25, .7, emit=.12)))
        noink(f.frame(fw / 2 - 3.4, 4.6, 6.8, 6.8, .045, .012, mat('#fff0b8', .4), 3.4))
        noink(f.plate(fw / 2 - .7, 5.4, 1.4, 5.2, .05, .03, mat('#a8661a', .4), .5, .001))
    def crown(f, fw):
        # A scalloped porcelain edge.
        for i in range(6):
            noink(f.disc(4.6 + i * 3.9, 1.8, 2.1, .04, .04, mat('#ffffff', .12, coat=1) if not S.gold else rich_gold()))
        for i, c in enumerate(('#59b8ff', '#ff5c83', '#ffd166')):
            noink(f.disc(7 + i * 7.4, 7, 2.1, .035, .03, mat(c, .2, emit=.35, coat=1)))
    k = Skin('#ff9fb4', '#e0507a', reel='#fffaf4', belly='#fff3ea', header='#fff3ea', trims='#ffffff', front=front, crown=crown, buttons=('#59b8ff', '#ffd166', '#7ee0a1'))
    def dress(x, z0, i, n):
        if last(i, n):
            side_art(x, z0, mat('#fff6f2', .15, coat=1) if not S.gold else lacquer(S.accent))
            m = mat('#ff5c83', .3, coat=.6) if not S.gold else rich_gold()
            for cy, cz in ((.42, 24), (.5, 44), (.55, 14)):
                for a in range(5):
                    t = a / 5 * math.tau
                    noink(ball(x + CAB_W + .008, cy + math.cos(t) * .05, z0 + cz + math.sin(t) * .05 / PX, .032, m))
                noink(ball(x + CAB_W + .02, cy, z0 + cz, .03, mat('#ffd166', .4)))
    def back(z0, k):
        backdrop(z0, k, '#ffd9df', '#e0507a')
        for gx in (.12, 2.88):
            coins(gx, .35, 93, 6, .09)
    bank_of(k, H.pigs, back=back, dress=dress, big=.92, small=.86, minis=[H.piggy, lambda *a: H.piggy(*a, c='#59b8ff', blush='#2d7fe0'), lambda *a: H.piggy(*a, c='#ffd166', blush='#f59e0b', flower='#ff5c83')])


def coins(gx, gy, z, n, r=.08):
    for i in range(n):
        cyl(gx + (.01 if i % 2 else -.006), gy, z + i * 2, r, 1.9, mat('#ffc42e', .25, 1.0), .008)


def nova7s():
    def front(f, fw):
        f.text('777', fw / 2, 8.2, 8.6, .035, mat('#ff2036', .3, emit=.5, coat=.6), .03)
    def crown(f, fw):
        # A deco sunrise rising over the glass.
        cx = fw / 2
        f.shape([(1.5, 2)] + [(cx - math.cos(math.radians(a)) * (cx - 1.5), 2 - math.sin(math.radians(a)) * 9.5) for a in range(0, 181, 12)] + [(fw - 1.5, 2)], .012, .12, metal(), .012)
        for i in range(7):
            a = math.radians(12 + i * 26)
            noink(f.shape([(cx - math.cos(a) * 3, 1.4 - math.sin(a) * 2.4), (cx - math.cos(a - .09) * 10, 1.4 - math.sin(a - .09) * 7.8), (cx - math.cos(a + .09) * 10, 1.4 - math.sin(a + .09) * 7.8)], .025, .03, mat('#ff2f45' if i % 2 == 0 else '#ffd23f', .3, emit=.5), .001))
        f.text('7', cx, 6.4, 8, .035, mat('#fff3cf', .3, emit=1.0), .02)
    k = Skin('#d9dfea', '#a3122f', reel='#fff6e4', belly='#fff1d6', header='#c5102f', trims='#e8132f', front=front, crown=crown, buttons=('#ff5a5f', '#ffd23f', '#ffffff'))
    def dress(x, z0, i, n):
        if last(i, n):
            side_art(x, z0, lacquer('#e8132f'), spiky(.14, 8, .4), chrome() if not S.gold else gold())
    bank_of(k, H.sevens, lever=True, back=lambda z0, k: backdrop(z0, k, '#c5102f', '#8f0f28'), dress=dress, big=1.05, small=.6)


def krakenways():
    b = lambda: mat('#e0a24a', .26, 1.0) if not S.gold else rich_gold()
    def front(f, fw):
        # A porthole on deep water.
        f.disc(fw / 2, 8, 5.8, .05, .05, b())
        noink(f.disc(fw / 2, 8, 4.3, .06, .03, mat('#0fd0e8', .15, emit=.7, coat=1)))
        noink(f.shape([(fw / 2 - 3, 6.2), (fw / 2 - 1.4, 4.6), (fw / 2 - .8, 5.2), (fw / 2 - 2.5, 7)], .07, .02, mat('#e8ffff', .3, emit=1), .001))
        for i in range(8):
            a = i / 8 * math.tau
            noink(f.ball(fw / 2 + math.cos(a) * 5.1, 8 + math.sin(a) * 5.1, .7, .055, b()))
    def crown(f, fw):
        for i, c in enumerate(('#7df9ff', '#ffd23f', '#7df9ff')):
            f.disc(6.2 + i * 8.2, 6, 3.3, .04, .04, b())
            noink(f.disc(6.2 + i * 8.2, 6, 2.3, .05, .03, mat(c, .3, emit=.9)))
    k = Skin('#0a8fae', '#7a4a1e', reel='#e2fbff', belly='#075066', header='#075066', trims='#d9973c', front=front, crown=crown, buttons=('#ff6b5e', '#ffd23f', '#7df9ff'))
    def dress(x, z0, i, n):
        # Brass straps with rivets.
        for z in (33, 63) if S.level >= 2 else (33,):
            if last(i, n):
                box(x + CAB_W - .01, .2, z0 + z, .025, .4, 3.6, b(), .004)
                for y in (.26, .4, .54):
                    noink(ball(x + CAB_W + .018, y, z0 + z + 1.8, .022, b()))
        if last(i, n):
            for z in (19, 48):
                with made() as p:
                    H.facing(0, 0, 0, .11, .04, b())
                    noink(H.facing(0, .008, 0, .075, .04, mat('#0fd0e8', .15, emit=.6, coat=1)))
                p.place(x + CAB_W + .025, .4, z0 + z, 1, rz=90)
    def arms(z0, k):
        backdrop(z0, k, '#075066', '#0a5b73', posts=False)
        skin, cup = statue('#ff5d4d') if not S.gold else lacquer(S.accent), mat('#ffd0bd', .5)
        for gx in (.1, 2.9):
            cyl(gx, .12, z0, .075, 84 - z0, b(), .01)
            for z in (18, 40, 62):
                cyl(gx, .12, z0 + z, .1, 4, b(), .008)
        for p, r in (([(.02, .3, 40), (-.02, .34, 60), (.05, .34, 80), (.2, .32, 94), (.42, .3, 98), (.5, .3, 90), (.4, .3, 86)], .085), ([(2.98, .3, 34), (3.03, .34, 54), (2.98, .34, 78), (2.82, .32, 95), (2.6, .3, 99), (2.5, .3, 91), (2.6, .3, 87)], .085)):
            taper(p, [r, r * .95, r * .85, r * .7, r * .5, r * .32, .012], skin)
            for x, y, z in p[1:5]:
                noink(ball(x, y + .055, z - 2, .03, cup, .8))
    bank_of(k, H.helmet, back=arms, dress=dress, big=1.12, small=.66, minis=[lambda *a: H.helmet(*a, arms=2)] * 3)


SLOTS = {fn.__name__: fn for fn in (spinata, trashpanda, fireinthehole, candymadness, bookofshadows, xenoslot, emberportals, aethergates, piggyriot, nova7s, krakenways, stickypaws)}
