"""The Rooftop's own decorations."""
from decor_kit import *


def lounger():
    teak, cloth = grained('#b9763f', scale=(1, 12, 12)), striped('#fff6e6', '#18a6a0', .16, 0)
    # Teak frame: two rails, four legs, slats.
    for y in (.14, .78):
        box(.08, y, 8, 1.8, .08, 3.2, teak, .02)
        for x in (.18, 1.7):
            box(x, y + .005, 0, .09, .07, 9, teak, .015)
    for i in range(9):
        box(.7 + i * .125, .2, 9.4, .09, .6, 1.4, teak, .01)
    box(.68, .17, 11, 1.16, .66, 4.6, cloth, .07, 6)
    # Raised back on its strut.
    with turned(.74, 0, 11, ry=48):
        box(.02, .17, 11, .74, .66, 4.6, cloth, .07, 6)
        box(-.0, .14, 9.2, .78, .08, 2.4, teak, .015)
        box(-.0, .78, 9.2, .78, .08, 2.4, teak, .015)
        box(.06, .28, 14.6, .24, .44, 4.4, velvet('#ff7a59'), .08, 7)
    for y in (.2, .8):
        limb((.36, y, 9), (.34, y, 27), .02, teak)
    # A rolled towel, sunglasses.
    limb((1.62, .3, 18), (1.62, .72, 18), .062, mat('#ffcf4d', .9))
    for y in (.4, .6):
        hoop_ = torus(1.62, y, 18, .06, .014, mat('#ffffff', .8), (math.radians(90), 0, 0))
    black = mat('#231d33', .15, coat=1)
    for y in (.42, .56):
        ball(1.2, y, 16.8, .05, black, .5)
    tube([(1.2, .42, 17.4), (1.2, .56, 17.4)], .01, black)


def cocktail_cart():
    g, glas = gold(), mat('#c8f1f2', .08, coat=1, alpha=.55)
    # Four casters, gold frame, two shelves with a rail.
    for x in (.16, .84):
        for y in (.24, .8):
            limb((x, y - .02, 2.6), (x, y + .02, 2.6), .06, mat('#2b2440', .4))
            limb((x, y, 4.6), (x, y, 32), .022, g)
            ball(x, y, 33, .034, g)
    slab(rounded(.12, .2, .76, .64, .06), 8, 1.8, mat('#fff3e0', .2, coat=.6), .015)
    slab(rounded(.12, .2, .76, .64, .06), 26, 1.8, mat('#fff3e0', .2, coat=.6), .015)
    for z in (13, 31):
        tube([(.16, .24, z), (.84, .24, z), (.84, .8, z), (.16, .8, z), (.16, .24, z)], .014, g, smooth=False)
    tube([(.84, .3, 30), (.97, .34, 34), (.97, .7, 34), (.84, .74, 30)], .022, mat('#ff6f61', .4, coat=.4))
    # Below: bottles and a bowl of oranges.
    for i, (x, c) in enumerate(((.26, '#e8a33a'), (.38, '#2f8a45'), (.5, '#c0392b'))):
        bottle(x, .56, 9.8, 13, mat(c, .12, coat=1, emit=.08), mat('#fff2d0', .4), .046)
    for x, y, z in ((.68, .66, 12), (.77, .58, 12), (.72, .54, 12), (.72, .6, 15)):
        ball(x, y, z, .052, mat('#ff9a2e', .55))
    # On top: shaker, a tiki glass, a coconut and a blue lagoon, all with umbrellas.
    lathe(.27, .4, 27.8, [(0, 0), (.055, 0), (.07, 7), (.05, 9), (.03, 11), (.03, 13), (0, 13)], chrome(), 32)
    cyl(.32, .68, 27.8, .05, 8, mat('#ff5d8f', .1, coat=1, emit=.25), .01, top=.062)
    cyl(.56, .7, 27.8, .05, 8, mat('#2ab6ff', .1, coat=1, emit=.25), .01, top=.062)
    ball(.74, .62, 30.6, .075, mat('#6b432c', .8))
    cyl(.74, .62, 32, .062, 1.4, mat('#fffaf0', .5), .005)
    with ink(.6):
        for x, y, z, c, tilt in ((.32, .68, 35, '#ffd23f', 14), (.56, .7, 35, '#ff6f61', -12), (.74, .62, 33, '#45d6b5', 18)):
            with turned(x, y, z, ry=tilt):
                limb((x, y, z - 1), (x, y, z + 5.4), .007, mat('#f3e4c8', .6))
                lathe(x, y, z + 2.6, [(.085, 0), (.045, 2.1), (0, 3), (0, 2.6), (.085, 0)], mat(c, .7), 10)
    # The big parasol.
    limb((.5, .3, 9), (.5, .3, 62), .02, mat('#fff3e0', .5))
    n = 8
    for i in range(n):
        a0, a1 = i / n * math.tau, (i + 1) / n * math.tau
        verts, faces = [], []
        rows = [(0, 66), (.17, 62.5), (.33, 57), (.45, 50.5), (.46, 47.8)]
        for r, z in rows:
            for k in range(5):
                a = a0 + (a1 - a0) * k / 4
                verts.append((.5 + math.cos(a) * r, .3 + math.sin(a) * r + .06, z - (.8 if r > .45 else 0) * (1 - abs(k - 2) / 2)))
        for j in range(len(rows) - 1):
            for k in range(4):
                p = j * 5 + k
                faces.append((p, p + 1, p + 6, p + 5))
        o = mesh(verts, faces, mat('#ff6f61' if i % 2 else '#fff6e6', .75), name='sail')
        s = o.modifiers.new('solid', 'SOLIDIFY')
        s.thickness = .012
    ball(.5, .36, 67, .03, gold())


def flame(gx, gy, z, r, h, m, lean=0):
    pts = [(0, 0)] + [(r * 1.55 * math.sin(math.pi * t ** .55) ** .9 * (1 - t) ** .35, h * t) for t in [i / 18 for i in range(1, 18)]] + [(0, h)]
    o = lathe(gx, gy, z, pts, m, 32)
    turn(o, gx, gy, z, ry=lean)
    return o


def firepit():
    stones = [mat(c, .8) for c in ('#9a93a8', '#857d96', '#aca5b8', '#776f8a')]
    cyl(.5, .5, 0, .46, 2, mat('#5d566e', .9), .03)
    for row in range(2):
        n = 13
        for i in range(n):
            a = (i + row * .5) / n * math.tau
            o = box(-.095, -.06, 0, .19, .13, 6.4, stones[(i * 3 + row) % 4], .035, 4)
            turn(o, 0, 0, 0, rz=-math.degrees(a) + 90)
            o.matrix_world.translation += at(.5 + math.cos(a) * .37, .5 + math.sin(a) * .37, 1.6 + row * 6.2)
    cyl(.5, .5, 1, .33, 7, speckled('#2b1d28', '#ff5a1f', 14, .62, .9), 0)
    bark = grained('#6b412a', scale=(8, 8, 8))
    for a, lean in ((20, 13), (110, 14), (200, 15), (290, 14), (65, 16)):
        c, s = math.cos(math.radians(a)), math.sin(math.radians(a))
        limb((.5 + c * .27, .5 + s * .27, 9), (.5 - c * .04, .5 - s * .04, 9 + lean), .05, bark, .042)
    with ink(.45):
        for x, y, r, h, le, c in ((.5, .5, .17, 38, 3, '#ff6a1a'), (.38, .56, .11, 24, -8, '#ff7d1f'), (.62, .52, .11, 26, 9, '#ff7d1f'), (.52, .64, .1, 20, 4, '#ff8d24')):
            flame(x, y, 11, r, h, mat(c, .5, emit=1.1), le)
    with ink():
        for x, y, r, h in ((.53, .6, .1, 25), (.42, .66, .065, 15), (.66, .6, .065, 16), (.56, .73, .055, 12)):
            flame(x, y, 11.5, r, h, mat('#ffc233', .5, emit=1.3))
        flame(.56, .7, 12, .055, 15, mat('#fff3b0', .5, emit=1.6))


def telescope():
    wood, br, navy = grained('#9a5c33', scale=(10, 10, 1)), gold(), mat('#25407e', .25, coat=.8)
    apex = (.52, .52, 34)
    for a in (75, 195, 315):
        c, s = math.cos(math.radians(a)), math.sin(math.radians(a))
        foot = (.52 + c * .4, .52 + s * .4, 1)
        limb(foot, (.52 + c * .05, .52 + s * .05, 34), .034, wood, .028)
        limb((foot[0], foot[1], 0), (foot[0] - c * .03, foot[1] - s * .03, 3.2), .042, br, .038)
        mid = (.52 + c * .225, .52 + s * .225, 18)
        limb(mid, (.52, .52, 16), .012, br)
    cyl(.52, .52, 14.6, .07, 2.4, br, .02)
    cyl(.52, .52, 33, .085, 4, br, .02)
    ball(.52, .52, 39.4, .07, br)
    # The tube, looking up over the skyline behind.
    a, b = (.80, .86, 34), (.16, .06, 60)
    p = lambda t: tuple(a[i] + (b[i] - a[i]) * t for i in range(3))
    limb(p(.12), p(.52), .078, navy)
    limb(p(.5), p(.95), .105, navy, .118)
    limb(p(.92), p(1.02), .135, br)
    limb(p(1.0), p(1.025), .112, mat('#8fd8ff', .05, coat=1, emit=.3))
    limb(p(.47), p(.53), .112, br)
    limb(p(.1), p(.15), .09, br)
    limb(p(.0), p(.12), .045, br)
    limb(p(-.05), p(.01), .06, mat('#231d33', .4))
    # Finder scope and focus wheel.
    up = 5.4
    q = lambda t: (p(t)[0], p(t)[1], p(t)[2] + up)
    limb(q(.2), q(.44), .03, br)
    limb((p(.25)[0], p(.25)[1], p(.25)[2] + 2), q(.25), .014, br)
    limb((p(.4)[0], p(.4)[1], p(.4)[2] + 2), q(.4), .014, br)
    limb((.6, .5, 40), (.7, .4, 40), .04, br)


def flamingo(cx, cy, z, k=1.0):
    pink, deep = mat('#ff7eb6', .3, coat=.8), mat('#ff4f9a', .3, coat=.8)
    torus(cx, cy, z + 3, .25 * k, .105 * k, pink)
    with turned(cx, cy, rz=20):
        neck = [(cx + .25 * k, cy, z + 3), (cx + .36 * k, cy, z + 11 * k), (cx + .3 * k, cy, z + 18 * k), (cx + .24 * k, cy, z + 24 * k), (cx + .3 * k, cy, z + 29 * k)]
        tube(neck, .058 * k, pink)
        ball(cx + .33 * k, cy, z + 29 * k, .088 * k, pink)
        limb((cx + .38 * k, cy, z + 28.5 * k), (cx + .49 * k, cy, z + 25.5 * k), .04 * k, mat('#fff6e6', .4), .03 * k)
        limb((cx + .48 * k, cy, z + 25.9 * k), (cx + .515 * k, cy, z + 22.8 * k), .032 * k, mat('#231d33', .4), .008)
        for s in (-1, 1):
            ball(cx + .37 * k, cy + s * .076 * k, z + 30 * k, .016 * k, mat('#231d33', .2))
        for i in range(3):
            leaf((cx - .24 * k, cy, z + 5), 180 + (i - 1) * 34, .2 * k, 9, 2, .07 * k, deep)
        for s in (-1, 1):
            leaf((cx + .06, cy + s * .25 * k, z + 6), 180 - s * 14, .3 * k, 5, 3, .09 * k, deep)


def pool(float_=True):
    deck, tile, trim = mat('#f7efe2', .5, coat=.2), mat('#1f8fd0', .25, coat=.7), mat('#ffffff', .35, coat=.4)
    # A raised pool: tiled sides, a cream coping, the water a little below it.
    slab(rounded(.04, .04, 2.92, 1.92, .2, 8), 0, 9, tile, .02)
    n = 22
    white = mat('#bfeaff', .3, coat=.6)
    for i in range(15):
        box(.3 + i * .165, 1.955, 3.2, .08, .012, 3, white, .004)
    for i in range(9):
        box(2.955, .3 + i * .165, 3.2, .012, .08, 3, white, .004)
    outer, inner = rounded(0, 0, 3, 2, .24, 10), rounded(.24, .24, 2.52, 1.52, .16, 10)
    m = len(outer)
    verts = [(x, y, z) for z in (8.4, 11.6) for ring in (outer, inner) for x, y in ring]
    faces = []
    for i in range(m):
        j = (i + 1) % m
        o0, o1, i0, i1 = i, j, m + i, m + j
        faces += [(2 * m + o0, 2 * m + o1, 2 * m + i1, 2 * m + i0), (o0, o1, 2 * m + o1, 2 * m + o0), (i0, i1, 2 * m + i1, 2 * m + i0), (o0, o1, i1, i0)]
    mesh(verts, faces, deck, .02, 3, smooth=False)
    slab(inner, 8.7, .6, watery('#19b7e6', '#c9f8ff', 4.6, .35, .045), 0)
    with ink(.6):
        for i in range(1, 9):
            for y in (.12, 1.88):
                tube([(.2 + i * .29, y - .11, 11.65), (.2 + i * .29, y + .11, 11.65)], .004, mat('#d8c8b0', .8))
    # Steps and rails at the front corner, a flamingo, a beach ball.
    for y in (1.3, 1.62):
        tube([(2.9, y, 11), (2.9, y, 22), (2.72, y, 25), (2.56, y, 20), (2.56, y, 9)], .024, chrome())
    for z in (12.4, 9.8):
        tube([(2.56, 1.3, z), (2.56, 1.62, z)], .018, chrome())
    if float_:
        flamingo(1.0, .86, 8.2, 1.05)
    ball(1.95, .62, 12, .16, mat('#fffdf6', .4, coat=.5))
    for i, c in enumerate(('#ff5d5d', '#ffc531', '#2fa8ff')):
        a0 = i * math.tau / 3
        verts, faces = [], []
        for u in range(9):
            for v in range(5):
                th, ph = math.pi * (u / 8 * .9 + .05), a0 + v / 4 * math.pi / 3
                verts.append((1.95 + .168 * math.sin(th) * math.cos(ph), .62 + .168 * math.sin(th) * math.sin(ph), 12 + .168 * math.cos(th) / PX))
        for u in range(8):
            for v in range(4):
                k = u * 5 + v
                faces.append((k, k + 1, k + 6, k + 5))
        with ink():
            mesh(verts, faces, mat(c, .4, coat=.5))
    box(.3, .02, 11.6, .5, .2, 2, velvet('#ffcf4d'), .03)


ROOF = {
    'lounger': (lounger, 2, 1, 38),
    'cocktail-cart': (cocktail_cart, 1, 1, 70),
    'firepit': (firepit, 1, 1, 52),
    'telescope': (telescope, 1, 1, 66),
    'pool': (pool, 3, 2, 42),
    # On the floor the flamingo drifts: the pool without it, and the float itself (pivot at .5, .5, 0).
    'pool-water': (lambda: pool(False), 3, 2, 42),
    'pool-float': (lambda: flamingo(.5, .5, 0, 1.05), 1, 1, 36)
}
