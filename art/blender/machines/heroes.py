"""The heroes on top of the slot banks. Each is modelled round the origin (facing +gy, standing on z 0),
about .9 tiles wide and 34 px tall at scale 1, then placed: `hero(gx, gy, z, scale)`."""
from .kit import *

EYE = '#1c1030'


def hero(turned=32):
    """Wrap a model: turned towards the viewer."""
    def wrap(fn):
        def put(gx, gy, z, scale=1.0, rz=turned, **kw):
            with made() as m:
                fn(**kw)
            m.place(gx, gy, z, scale, rz=rz)
        return put
    return wrap


def facing(gx, gy, z, r, thick, m, bevel=.01, verts=48):
    """A disc standing upright, its face to +gy at gy."""
    with made() as d:
        cyl(0, 0, -thick / 2 / PX, r, thick / PX, m, bevel, verts=verts)
    d.place(gx, gy - thick / 2, z, 1, rx=90)
    return d.objs[0]


def cone(gx, gy, z, r, h, m, rx=0, ry=0, top=.004):
    with made() as d:
        cyl(0, 0, 0, r, h, m, 0, top=top, verts=32)
    d.place(gx, gy, z, 1, rx=rx, ry=ry)
    return d.objs[0]


@hero(20)
def donkey():
    """A piñata burro in rows of cut paper."""
    colors = ['#ff3d8b', '#ffd23f', '#22c6c0', '#ff7a2e', '#8b5cf6']
    paper = [statue(c) if i % 2 == 0 else mat(c, .75) for i, c in enumerate(colors)]
    n = 7
    for i in range(n):
        x = -.27 + i * .09
        r = .135 + .02 * math.sin(i / (n - 1) * math.pi)
        with made() as m:
            cyl(0, 0, -.052 / PX, r, .104 / PX, paper[i % 5], .02, verts=40)
        m.place(x, 0, 17, 1, ry=90)
    for x in (-.22, .22):
        for y in (-.075, .075):
            cyl(x, y, 0, .048, 7, paper[1], .01)
            cyl(x, y, 6, .056, 7, paper[0], .01)
    for i in range(3):
        cyl(.27 + i * .03, .01, 20 + i * 4.2, .1 - i * .008, 5, paper[(i + 2) % 5], .015)
    blob([(.36, .02, 34, .1), (.42, .1, 32.5, .085), (.47, .17, 31, .075)], paper[0], .02)
    noink(ball(.49, .2, 31, .062, mat('#ffe9c4', .7)))
    for s in (-1, 1):
        capsule((.33 + s * .05, .0 - s * .05, 38), (.31 + s * .09, -.04 - s * .09, 47), .034, paper[4 if s > 0 else 2], .014)
    noink(ball(.47, .06, 36, .022, mat(EYE, .3)), ball(.38, .13, 36, .022, mat(EYE, .3)))
    for i in range(4):
        noink(ball(.3 - i * .035, -.03, 39 - i * 4.5, .04, paper[(i + 3) % 5]))
    taper([(-.3, 0, 20), (-.4, 0, 19), (-.42, 0, 11)], [.03, .035, .05], paper[1])


@hero(28)
def sevens():
    """A supernova: a gold starburst behind a red seven."""
    z = 22
    cyl(0, -.05, 0, .17, 2.5, metal(), .01)
    cyl(0, -.06, 0, .05, 10, metal(), .01)
    panel(star(0, z, .56, .55, 12, .56 / PX), -.03, .05, rich_gold(), .008)
    panel(star(0, z, .43, .6, 12, .43 / PX, 15), .0, .05, mat('#ffe9b0', .3, emit=.35), .006)
    facing(0, .045, z, .25, .05, lacquer('#7a0c22') if not S.gold else rich_gold())
    o = lettering('7', 27, mat('#ff2036', .2, emit=.18, coat=.8), .1, .014)
    o.matrix_world = Matrix.Translation(at(0, .1, z)) @ Matrix.Rotation(math.radians(90), 4, 'X')


FUR, MUZZLE, MASK = '#8d8079', '#f1e6d6', '#2b2530'


def banded(path, radii, mats, n):
    """A thick tube in rings of colour: a raccoon's tail, a striped scarf. `path` is followed smoothly, `radii` along with it."""
    def on(values, t):
        k = min(len(values) - 2, int(t * (len(values) - 1)))
        u = t * (len(values) - 1) - k
        p0, p1, p2, p3 = (values[max(0, min(len(values) - 1, k + d))] for d in (-1, 0, 1, 2))
        return tuple(.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u ** 3) for a, b, c, d in zip(p0, p1, p2, p3))
    thick = [(r,) for r in radii]
    for i in range(n):
        ts = [(i + k / 4 * 1.02) / n for k in range(5)]
        ts = [min(1, t) for t in ts]
        noink(taper([on(path, t) for t in ts], [max(.003, on(thick, t)[0]) for t in ts], mats[i % len(mats)]))
    # One plain tube inside the rings carries the ink line.
    m = 24
    taper([on(path, i / m) for i in range(m + 1)], [max(.003, on(thick, i / m)[0] * .985) for i in range(m + 1)], mats[0])


def coon_head(z, ears=(.19, 5.2, 42, 1)):
    """The raccoon both Trash Panda games share: round cheeks, a bandit's mask, a sly look. Its middle at height z,
    `ears` = how far out, how high, their slant and size (they make room for a hat)."""
    fur, light, dark = statue(FUR), mat(MUZZLE, .7), mat(MASK, .6)
    blob([(0, 0, z, .185), (-.11, .03, z - 2, .125), (.11, .03, z - 2, .125), (0, .09, z - 2.4, .11)], fur, .02)
    for s in (-1, 1):
        # Cheek tufts, ears.
        cone(s * .17, .03, z - 2.4, .085, 4, light, ry=s * 118, top=.012)
        with made() as e:
            blob([(0, 0, 0, .078), (0, 0, 2.6, .05)], fur, .016)
            noink(ball(0, .05, .8, .05, mat('#e8a59a', .7), 1.2))
        e.place(s * ears[0], .0, z + ears[1], ears[3], ry=s * ears[2])
        # The mask, swept back over the cheeks.
        noink(blob([(s * .075, .15, z + .4, .068), (s * .125, .115, z - .4, .062), (s * .175, .06, z - 1.6, .05)], dark, .014))
        noink(ball(s * .08, .198, z + .8, .056, mat('#fffaf0', .3, coat=.6, emit=.15), 1.1))
        noink(ball(s * .07 + .012, .242, z + .7, .031, mat(EYE, .2, coat=1), 1.1), ball(s * .07, .268, z + 1.7, .011, mat('#ffffff', .4, emit=1)))
        # One eye half-closed: up to something.
        if s > 0:
            noink(ball(s * .08, .2, z + 2.4, .06, dark, .62))
    noink(blob([(0, .19, z - 3.4, .072), (-.045, .18, z - 4.2, .056), (.045, .18, z - 4.2, .056)], light, .014))
    noink(capsule((0, .2, z - .6), (0, .165, z + 3.6), .017, dark))
    ball(0, .262, z - 2.3, .034, mat(MASK, .2, coat=1), .8)
    noink(tube([(-.045, .236, z - 5), (.0, .25, z - 5.5), (.05, .236, z - 5), (.075, .215, z - 4)], .009, dark))


def print_on(gx, gy, z, r, m, thick=.03):
    """A paw print standing upright, `r` tiles across the pad."""
    for dx, dz, k in ((0, -.35, .82), (-1.12, .55, .4), (-.42, 1.15, .43), (.42, 1.15, .43), (1.12, .55, .4)):
        noink(facing(gx + dx * r, gy, z + dz * r / PX, r * k, thick, m, .004, 24))


def fedora(z):
    """The Heist's hat: dark felt, a red band, tipped over one eye."""
    felt, band = mat('#3d3650', .75), mat('#e02f3a', .5)
    with made() as h:
        lathe(0, 0, 0, [(0, .6), (.17, .4), (.24, -.2), (.29, .3), (.305, 1.2), (.295, 1.7), (.24, 1), (.18, 1.6), (0, 1.6)], felt)
        # The crown, a little narrower at the top, with its dent.
        with made() as c:
            lathe(0, 0, 0, [(.182, 1), (.174, 5), (.158, 8.6), (.136, 10.2), (.1, 10.8), (0, 10.4)], felt)
            noink(blob([(0, y, 10.5, r) for y, r in ((-.08, .03), (-.04, .036), (0, .036), (.04, .03), (.08, .022), (.11, .016))], mat('#241f31', .85), .01))
        for o in c.objs:
            o.matrix_world = Matrix.Diagonal((.92, 1.04, 1, 1)) @ o.matrix_basis
        noink(lathe(0, 0, 0, [(.18, 1.2), (.192, 1.4), (.187, 4.2), (.17, 4.4)], band))
    h.place(0, -.025, z, 1, rx=7, ry=-9)


def beanie(z):
    """Sticky Paws' hat: knitted, dark teal, the brim folded up."""
    knit, seam, fold = mat('#1b5a62', .85), mat('#154a52', .9), mat('#2f8d95', .85)
    with made() as h:
        lathe(0, 0, 0, [(.2, 1), (.205, 4), (.185, 7.4), (.14, 10), (.08, 11.4), (0, 12)], knit)
        for deg in (28, 52, 77, 103, 128, 152):
            a = math.radians(deg)
            noink(tube([(math.cos(a) * r, math.sin(a) * r, h) for r, h in ((.205, 4), (.187, 7.4), (.142, 10), (.09, 11.3))], .008, seam))
        lathe(0, 0, 0, [(.19, -.6), (.226, -.3), (.24, 1.2), (.242, 3.2), (.232, 4.8), (.205, 5)], fold)
        for i in range(12):
            a = math.radians(8 + i * 15)
            noink(tube([(math.cos(a) * .241, math.sin(a) * .241, .8), (math.cos(a) * .24, math.sin(a) * .24, 4.2)], .008, knit))
    h.place(0, -.03, z, 1, rx=6, ry=8)


def tail(path, radii, n=8):
    banded(path, radii, [mat(MUZZLE, .7) if not S.gold else rich_gold(), mat('#5a4138', .7)], n)


@hero(34)
def raccoon():
    """The trash panda in its bin, in the hat it does its heists in."""
    tin = mat('#c3ced9', .3, .8) if not S.gold else rich_gold()
    fur, light, dark = statue(FUR), mat(MUZZLE, .7), mat(MASK, .6)
    lathe(0, 0, 0, [(0, 0), (.215, 0), (.225, 1), (.25, 19), (.262, 19.4), (.262, 21), (.235, 21), (.235, 17), (0, 17)], tin)
    for z in (5, 13.5):
        torus(0, 0, z, .225 + z * .0014, .013, tin)
    for i in range(16):
        a = i / 16 * math.tau
        noink(capsule((math.cos(a) * .222, math.sin(a) * .222, 6.5), (math.cos(a) * .238, math.sin(a) * .238, 12), .012, tin))
    blob([(0, .0, 20, .16), (0, .02, 25, .13)], fur, .025)
    noink(ball(0, .1, 23.5, .085, light))
    for s in (-1, 1):
        taper([(s * .12, .06, 24.5), (s * .19, .13, 25), (s * .17, .215, 22.6)], [.05, .05, .045], fur)
        blob([(s * .15, .23, 21.4, .056), (s * .17, .262, 20, .042)], dark, .016)
    with made() as head:
        coon_head(0, ears=(.205, 6.6, 34, 1.16))
        fedora(5)
    head.place(0, .01, 33.5, 1.12)
    # The lid leans on the bin, a banknote sticks out from under it.
    with made() as lid:
        lathe(0, 0, 0, [(0, 4), (.12, 3.6), (.2, 1.6), (.23, .8), (.23, 0), (0, 0)], tin)
        tube([(-.05, 0, 3.6), (-.04, 0, 7), (.04, 0, 7), (.05, 0, 3.6)], .014, tin)
    lid.place(.3, .12, 8.2, .9, rx=62, rz=-34)
    tail([(-.1, -.1, 19), (-.24, -.1, 24.5), (-.37, -.03, 25), (-.44, .03, 18), (-.45, .06, 9), (-.4, .07, 4)], [.06, .075, .088, .092, .075, .02], 9)


def honey(gx, gy, r=.17, h=14):
    """A pot of honey, running over."""
    clay = mat('#c8603a', .35, coat=.4) if not S.gold else lacquer(S.accent)
    gooey = mat('#ffab12', .1, coat=1, emit=.16)
    lathe(gx, gy, 0, [(0, 0), (r * .68, 0), (r * .98, h * .28), (r * 1.02, h * .55), (r * .8, h * .84), (r * .78, h * .9), (r * .92, h * .95), (r * .92, h * 1.04), (r * .7, h * 1.04), (0, h * .98)], clay)
    lathe(gx, gy, h * .97, [(0, r * 21), (r * .45, r * 19), (r * .82, r * 13), (r * .98, r * 6), (r * .98, r * 1.6), (r * .8, 0)], gooey)
    for deg, drop in ((80, .6), (118, .3), (40, .38), (160, .42), (2, .5)):
        a = math.radians(deg)
        x, y = math.cos(a), math.sin(a)
        top = (gx + x * r * .93, gy + y * r * .93, h * .98)
        low = (gx + x * r * 1.03, gy + y * r * 1.03, h * (.98 - drop))
        noink(taper([top, ((top[0] + low[0]) / 2 - x * r * .06, (top[1] + low[1]) / 2 - y * r * .06, (top[2] + low[2]) / 2), low], [r * .23, r * .16, r * .2], gooey), ball(*low, r * .22, gooey, 1.25))


def swag(gx, gy, r=.2, m=None):
    """A sack of loot, tied up, with the house's mark on it."""
    cloth = mat('#e0b878', .8) if not S.gold else rich_gold()
    rope = gold() if not S.gold else lacquer(S.accent)
    blob([(gx, gy, r * 34, r), (gx - r * .4, gy, r * 25, r * .72), (gx + r * .4, gy, r * 25, r * .72), (gx, gy, r * 62, r * .56)], cloth, .024)
    lathe(gx, gy, r * 78, [(r * .3, 0), (r * .3, 2), (r * .62, 5.4), (r * .5, 5.8), (r * .2, 4), (0, 3.6)], cloth)
    torus(gx, gy, r * 82, r * .33, r * .13, rope)
    with made() as p:
        print_on(0, r * 1.06, 0, r * .36, m or mat('#1f4c55', .5), .1)
    p.place(gx, gy, r * 32, 1, rx=8)


@hero(40)
def burglar(pot=True, sack=True):
    """Sticky Paws: a paw in the honey, the other on the loot."""
    fur, light, dark = statue(FUR), mat(MUZZLE, .7), mat(MASK, .6)
    tail([(-.06, -.16, 5), (-.28, -.24, 4), (-.48, -.22, 12), (-.5, -.18, 25), (-.36, -.16, 34), (-.27, -.14, 30)], [.06, .085, .105, .11, .09, .02], 9)
    # Sitting: a round belly, two feet with their soles showing.
    blob([(0, -.02, 7.5, .2), (0, 0, 14, .165), (-.1, .04, 5.5, .12), (.1, .04, 5.5, .12)], fur, .022)
    noink(blob([(0, .11, 8.5, .125), (0, .1, 13, .1)], light, .02))
    for s in (-1, 1):
        with made() as foot:
            ball(0, 0, 0, .078, dark, 1.25)
            print_on(0, .078, -.3, .028, mat('#e8a59a', .7), .03)
        foot.place(s * .14, .2, 3.4, 1, rz=-s * 12)
    # The striped scarf, one end flying.
    red, cream = mat('#d9303c', .75), mat('#fff0dc', .75)
    banded([(math.cos(a) * .15, .025 + math.sin(a) * .14, 19 - math.sin(a) * .8) for a in [math.radians(60 + i * 30) for i in range(13)]], [.052] * 13, [red, cream], 12)
    banded([(.07, .15, 19), (.11, .21, 16), (.125, .225, 12), (.14, .215, 8.5)], [.036, .045, .05, .054], [red, cream], 5)
    with made() as head:
        coon_head(0)
        beanie(4)
    head.place(0, .01, 28, 1.14)
    if pot:
        honey(-.31, .15)
        taper([(-.13, .03, 17), (-.23, .08, 21.5), (-.3, .13, 21), (-.31, .15, 13)], [.055, .055, .055, .05], fur)
        noink(ball(-.308, .145, 16.6, .064, mat('#ffab12', .1, coat=1, emit=.16), .7))
    else:
        taper([(-.13, .04, 17), (-.21, .12, 13), (-.12, .2, 10.5)], [.055, .055, .05], fur)
        ball(-.09, .215, 10.5, .058, dark)
    if sack:
        swag(.36, -.02)
        taper([(.13, .03, 17), (.22, .1, 18.5), (.3, .13, 14)], [.055, .055, .05], fur)
        blob([(.31, .16, 13, .05), (.33, .175, 11.4, .036)], dark, .015)
    else:
        taper([(.13, .04, 17), (.21, .12, 13), (.12, .2, 10.5)], [.055, .055, .05], fur)
        ball(.09, .215, 10.5, .058, dark)


@hero(30)
def honeypot():
    """The pot on its own with its dipper, for the smaller machines."""
    honey(0, 0, .29, 22)
    stick = wood('#a5642f')
    with made() as d:
        capsule((0, 0, 0), (0, 0, 21), .024, stick)
        for i in range(4):
            cyl(0, 0, -5 + i * 2.4, (.062, .08, .08, .062)[i], 1.7, stick, .01)
        ball(0, 0, 21.5, .04, stick)
    d.place(.03, .0, 30, 1, ry=26)


@hero(30)
def loot():
    """The sack on its own, a few coins that fell out."""
    swag(0, -.02, .3)
    for i, (x, y) in enumerate(((-.27, .16), (.02, .3), (.29, .14))):
        for k in range(1 + i % 2):
            cyl(x, y, k * 2, .085, 1.9, mat('#ffc42e', .25, 1.0), .008)


@hero(14)
def minecart():
    """A mine cart: gold, and a bundle of dynamite already lit."""
    iron = mat('#6b6f80', .4, .8) if not S.gold else rich_gold()
    dark = dark_metal()
    plank = wood('#a5642f') if not S.gold else lacquer(S.accent)
    for y in (-.17, .17):
        box(-.42, y - .02, 0, .84, .04, 2.4, dark, .008)
    for x in (-.3, -.02, .26):
        box(x, -.24, -.2, .08, .48, 1.4, wood('#6d3f20'), .008)
    for x in (-.2, .2):
        for y in (-.17, .19):
            facing(x, y + .02, 6.2, .1, .05, dark)
            noink(facing(x, y + .035, 6.2, .035, .03, gold()))
    side([(-.19, 7), (.19, 7), (.26, 23), (-.26, 23)], -.36, .72, plank, .012)
    for x in (-.37, -.03, .3):
        side([(-.2, 6), (.2, 6), (.275, 23.4), (-.275, 23.4)], x, .07, iron, .008)
    box(-.39, .235, 21.5, .78, .06, 3.6, iron, .01)
    box(-.39, -.295, 21.5, .78, .06, 3.6, iron, .01)
    for x in (-.39, .33):
        box(x, -.27, 21.5, .06, .54, 3.6, iron, .01)
    rock = mat('#ffc42e', .28, .75, emit=.08)
    for i, (x, y, r) in enumerate([(-.26, .1, .1), (-.12, .14, .11), (.04, .15, .1), (-.2, -.08, .13), (.2, .13, .1), (-.02, -.05, .13), (.26, -.05, .1)]):
        bpy.ops.mesh.primitive_ico_sphere_add(radius=r, subdivisions=1, location=at(x, y, 25 + i % 3), rotation=(i, i * 2, 0))
        bpy.context.object.data.materials.append(rock)
    red, band = mat('#e5252f', .4, coat=.4), mat('#ffd9a0', .7)
    for i, (dx, dy) in enumerate([(-.052, .03), (.052, .03), (0, -.05)]):
        with made() as d:
            cyl(0, 0, 0, .05, 20, red, .008, verts=32)
            noink(cyl(0, 0, 8, .052, 4, band, .002, verts=32))
        d.place(.13 + dx, .02 + dy, 26, 1, ry=14)
    tube([(.26, 0, 45), (.3, 0, 50), (.25, 0, 53), (.31, 0, 56)], .011, mat('#f4e8d2', .7))
    ball(.31, 0, 57, .05, mat('#ffd23f', .4, emit=3))
    noink(panel(star(.31, 57, .13, .3, 8, .13 / PX), .0, .012, mat('#ff8a1e', .4, emit=1.6), 0))


@hero(24)
def gob():
    """Gob, the gummy monster of Candy Madness: a mouth full of sweets, sweet corn for horns and a lollipop in his fist."""
    skin = statue('#ff1f8c')
    white, dark = mat('#fffaf0', .25, coat=.8), mat('#4a0a3c', .5)
    box(-.31, -.2, 0, .62, .38, 27, skin, .12, 8)
    # His mouth: dark, with teeth and three rows of sweets.
    panel([(-.2, 3), (.2, 3), (.235, 5), (.235, 19), (.2, 21), (-.2, 21), (-.235, 19), (-.235, 5)], .19, .05, dark, .01)
    sweets = ['#ffc814', '#2fd11a', '#1583f5', '#8a2be8', '#ff7414', '#e3061f']
    for row in range(3):
        for col in range(3):
            noink(ball((col - 1) * .135, .2, 6.2 + row * 5.2, .056, mat(sweets[(row * 2 + col) % 6], .25, coat=.9)))
    for i in range(4):
        noink(box(-.17 + i * .087, .175, 18.4, .078, .05, 2.8, white, .01))
    for s in (-1, 1):
        ball(s * .13, .02, 28.5, .125, skin)
        ball(s * .13, .075, 29, .108, white)
        noink(facing(s * .13, .186, 29, .055, .03, mat('#ff2f86', .3)), facing(s * .13, .195, 29, .026, .03, mat(EYE, .3)))
        with made() as horn:
            cone(0, 0, 0, .082, 5, mat('#ffc21a', .3, coat=.6), top=.062)
            cone(0, 0, 4.8, .062, 4.4, mat('#ff6a0c', .3, coat=.6), top=.036)
            cone(0, 0, 9, .036, 3.6, mat('#fff6e2', .3, coat=.6))
        horn.place(s * .245, -.03, 25, 1, ry=s * 24)
    # Whipped cream and a cherry.
    ball(0, -.06, 29, .07, white)
    ball(0, -.06, 33.4, .04, statue('#e3061f'))
    taper([(.28, .02, 14), (.4, .08, 9), (.45, .14, 14)], [.075, .07, .062], skin)
    ball(.45, .15, 16, .075, skin)
    taper([(-.28, .02, 14), (-.4, .07, 10), (-.36, .16, 7)], [.075, .07, .062], skin)
    with made() as stick:
        lollipop_disc(0, 0, 0)
    stick.place(.46, .13, 14, .62)


def lollipop_disc(gx, gy, z):
    """A swirl on a stick."""
    white, pink = mat('#fff6fb', .3, coat=.6), statue('#8a2be8')
    capsule((gx, gy, z), (gx, gy, z + 22), .034, white)
    with made() as d:
        cyl(0, 0, -2.6, .3, 5.2, pink, .045, verts=64)
        pts = [(math.cos(t * math.tau * 2.4) * .27 * (1 - t * .96), math.sin(t * math.tau * 2.4) * .27 * (1 - t * .96), 2.9) for t in (i / 59 for i in range(60))]
        taper(pts[::3], [.034] * len(pts[::3]), white)
    d.place(gx, gy + .01, z + 32, 1, rx=90)


@hero(20)
def spellbook():
    """The Book of Shadows, open on its stand, its pages alight."""
    cover, page = statue('#6d28d9'), mat('#fff2d0', .6, emit=.28)
    cyl(0, 0, 0, .2, 2.4, gold(), .012)
    cyl(0, 0, 2, .05, 11, gold(), .01, top=.035)
    ball(0, 0, 9, .06, statue('#a855f7'))
    with made() as b:
        for s in (-1, 1):
            box(min(0, s * .43), -.3, 0, .43, .6, 1.8, cover, .012)
            prof = [(0, 1.8), (0, 4), (s * .06, 6.4), (s * .16, 7), (s * .3, 5.6), (s * .4, 4), (s * .4, 1.8)]
            panel(prof, .26, .52, page, .006)
            for y in (-.27, .27):
                box(s * .4 - .045, y - .045, 1, .09, .09, 1.6, gold(), .008)
        ink = mat('#7c3aed', .5, emit=.5)
        for s in (-1, 1):
            for r in range(5):
                y = -.18 + r * .08
                noink(box(s * .22 - .1, y, 6.1 if r % 2 else 6.05, .2 if r % 3 else .14, .022, .6, ink, 0))
        noink(tube([(0, .24, 4.5), (0, .32, 4), (.01, .36, -4)], .02, mat('#e11d48', .5)))
    b.place(0, .02, 17, 1, rx=38)
    # The magic coming off the page.
    ball(0, .02, 38, .085, mat('#d8b4fe', .3, emit=2.2))
    noink(panel(star(0, 38, .2, .32, 4, .2 / PX), .04, .012, mat('#c084fc', .4, emit=1.6), 0))
    for x, z, r in ((-.24, 34, .026), (.25, 36, .03), (-.13, 45, .022), (.14, 47, .02)):
        noink(ball(x, .02, z, r, mat('#e9d5ff', .4, emit=2)))


@hero(30)
def ufo():
    """A flying saucer with its pilot, helping itself to a cow."""
    hull = mat('#e6ecf6', .24, .6) if not S.gold else rich_gold()
    trim = lacquer('#e2291c') if not S.gold else lacquer(S.accent)
    cyl(0, 0, 0, .19, 2, dark_metal(), .01)
    noink(cyl(0, 0, 2, .16, .6, mat('#8dff3c', .4, emit=2), 0))
    noink(cyl(0, 0, 2, .2, 17, mat('#7dff3a', .5, emit=1.0, alpha=.26), 0, top=.1))
    # She did not see it coming.
    white, black = statue('#fff6ea'), statue('#2c2036')
    blob([(0, 0, 9.4, .085), (0, .03, 11.4, .08)], white, .018)
    ball(0, .06, 15.2, .075, white)
    noink(ball(0, .125, 13.6, .048, statue('#ff9fa6'), .8), ball(.045, .075, 10.4, .034, black), ball(-.05, .06, 8.6, .03, black))
    for s in (-1, 1):
        capsule((s * .05, .02, 8.4), (s * .13, .05, 5.6), .022, black if s < 0 else white)
        capsule((s * .05, .05, 16.4), (s * .11, .05, 17.4), .02, black if s > 0 else white)
        noink(ball(s * .03, .125, 16.2, .018, mat('#160d2a', .1, coat=1)))
    lathe(0, 0, 18, [(0, 0), (.13, .2), (.2, 1.4), (.43, 5.6), (.46, 7), (.43, 8.4), (.24, 11), (.2, 12), (0, 12)], hull)
    torus(0, 0, 25, .455, .025, trim)
    for i in range(12):
        a = i / 12 * math.tau
        noink(ball(math.cos(a) * .35, math.sin(a) * .35, 27.6, .03, mat('#ffd04a' if i % 2 else '#fff1b0', .4, emit=2)))
    green = statue('#7ee04a')
    blob([(0, 0, 32, .09), (0, .0, 38.4, .135), (0, .02, 41.4, .115)], green, .022)
    for s in (-1, 1):
        noink(ball(s * .058, .122, 38.8, .048, mat('#160d2a', .1, coat=1), 1.2))
        noink(ball(s * .05, .165, 40.4, .011, mat('#ffffff', .4, emit=1)))
        capsule((s * .05, 0, 44), (s * .1, 0, 48.6), .011, green)
        noink(ball(s * .105, 0, 49.6, .026, mat('#ffe14a', .4, emit=1.6)))
    torus(0, 0, 29.6, .205, .02, gold() if not S.gold else trim)
    lathe(0, 0, 29.6, [(.2, 0), (.205, 7), (.18, 15), (.1, 20.6), (0, 22)], glass('#c8fff4', .16))


@hero(18)
def portal():
    """A ring of rune stones round a burning gate."""
    stone = [statue('#6a5474'), statue('#584362')]
    z = 25
    box(-.34, -.15, 0, .68, .3, 4, stone[1], .02)
    box(-.24, -.12, 3, .48, .24, 3.5, stone[0], .02)
    n = 11
    for i in range(n):
        a = i / n * math.tau + .28
        with made() as b:
            box(-.095, -.09, -.055 / PX, .19, .18, .13 / PX, stone[i % 2], .022)
            if i % 2 == 0:
                noink(box(-.03, .08, -.02 / PX, .06, .02, .06 / PX, mat('#ffb347', .4, emit=2.4), .004))
        b.place(math.cos(a) * .335, 0, z + math.sin(a) * .335 / PX, 1, ry=90 - math.degrees(a))
    facing(0, .0, z, .29, .04, mat('#ff6a1a', .4, emit=.9))
    noink(facing(0, .008, z, .2, .04, mat('#ffa030', .4, emit=1.1)), facing(0, .016, z, .1, .04, mat('#ffe08a', .4, emit=1.5)))
    for k in range(3):
        pts = [(math.cos(k * 2.09 + t * .34) * (.26 - t * .026), .035, z + math.sin(k * 2.09 + t * .34) * (.26 - t * .026) / PX) for t in range(9)]
        noink(taper(pts, [.006, .016, .02, .02, .018, .016, .013, .01, .005], mat('#8b2be2', .4, emit=.9)))
    for x, h, r in ((-.3, 15, .05), (-.42, 9, .035), (.3, 13, .045), (.42, 8, .03)):
        taper([(x, .1, 0), (x + .03, .1, h * .4), (x - .02, .1, h * .75), (x + .02, .1, h)], [r, r * 1.1, r * .55, .003], mat('#ff8a1e', .4, emit=1.3))
        noink(taper([(x, .13, 0), (x + .01, .13, h * .3), (x, .13, h * .6)], [r * .6, r * .55, .003], mat('#ffe066', .4, emit=1.6)))


def column(gx, gy, z, h, r, m, cap=None):
    """A fluted column with a square capital."""
    cap = cap or m
    pts = []
    n = 14
    for i in range(n * 2):
        a = i / (n * 2) * math.tau
        k = r * (1 if i % 2 else .87)
        pts.append((gx + math.cos(a) * k, gy + math.sin(a) * k))
    slab(pts, z + 2.4, h - 5.4, m, 0)
    box(gx - r * 1.3, gy - r * 1.3, z, r * 2.6, r * 2.6, 1.6, cap, .006)
    cyl(gx, gy, z + 1.4, r * 1.2, 1.4, cap, .006)
    cyl(gx, gy, z + h - 3.6, r * 1.2, 1.6, cap, .006)
    box(gx - r * 1.35, gy - r * 1.35, z + h - 2.2, r * 2.7, r * 2.7, 2.2, cap, .006)


def bolt(gx, gy, z, s, m, depth=.06):
    pts = [(-.02, 1), (.32, 1), (.1, .28), (.34, .28), (-.2, -1), (-.04, -.1), (-.3, -.1)]
    return panel([(gx + x * s, z + y * s / PX) for x, y in pts], gy, depth, m, .008)


@hero(16)
def gatekeeper():
    """The gate of Aether Gates, and the owl of marble and gold that keeps it."""
    stone, au = statue('#f6f1e6'), gold() if not S.gold else lacquer(S.accent)
    box(-.44, -.17, 0, .88, .36, 2.6, stone, .012)
    box(-.39, -.14, 2.4, .78, .3, 2.2, stone, .012)
    for x in (-.31, .31):
        column(x, .05, 4.4, 21, .06, stone, au)
    box(-.29, -.02, 4, .58, .06, 20, mat('#2636b8', .4, emit=.45), .004)
    bolt(.0, .06, 14, .2, mat('#9fe0ff', .3, emit=1.0))
    box(-.42, -.13, 25, .84, .3, 3, stone, .012)
    box(-.45, -.15, 27.6, .9, .34, 1.2, au, .008)
    # Wings, three rows of feathers a side, open over the gate.
    for s in (-1, 1):
        for i in range(5):
            taper([(s * .16, -.06, 36 - i * 1.4), (s * (.36 + .05 * (2 - abs(i - 1.4))), -.08, 41 - i * 4.6), (s * (.56 - .035 * i), -.07, 41 - i * 6.4)], [.06, .062, .03], stone)
        tube([(s * .14, -.02, 38), (s * .34, -.03, 43.4), (s * .57, -.05, 41.4)], .028, au)
    # The head: two great eyes, a frown and a beak of gold.
    blob([(0, .02, 37, .2), (-.09, .06, 38, .17), (.09, .06, 38, .17), (0, .02, 42, .15)], stone, .022)
    for s in (-1, 1):
        facing(s * .092, .225, 38.4, .082, .082, au, .03)
        facing(s * .092, .25, 38.4, .062, .062, mat('#4fc3ff', .2, emit=.9), .012)
        noink(ball(s * .088, .262, 38.4, .026, mat('#0a1040', .2)))
        noink(ball(s * .088 - .018, .284, 39.8, .009, mat('#ffffff', .4, emit=1)))
        taper([(s * .015, .27, 40.6), (s * .12, .24, 43.6), (s * .23, .14, 48)], [.022, .03, .006], au)
    taper([(0, .24, 38.6), (0, .3, 36.4), (0, .27, 33.6)], [.03, .034, .005], au)
    cloud = mat('#ffffff', .8, emit=.1)
    blob([(-.42, .16, 3, .085), (-.33, .22, 2.4, .075), (-.25, .24, 2, .055), (-.48, .1, 6, .06)], cloud, .022)
    blob([(.42, .16, 3, .085), (.32, .22, 2.4, .07), (.48, .08, 5.5, .06)], cloud, .022)


def pig(c, blush, flower, coin=True):
    """A porcelain piggy bank."""
    skin = mat(c, .12, coat=1.0) if not S.gold else rich_gold()
    spot = mat(blush, .3, coat=.6) if not S.gold else lacquer(S.accent)
    blob([(0, -.04, 13, .2), (0, .06, 13.5, .19), (0, -.12, 13, .17)], skin, .022)
    blob([(0, .19, 17, .145), (0, .15, 18, .13)], skin, .022)
    facing(0, .345, 15.8, .062, .08, spot, .014)
    for s in (-1, 1):
        noink(ball(s * .024, .35, 16, .012, mat('#6d1030', .4)))
        noink(ball(s * .078, .295, 20, .02, mat(EYE, .2)), ball(s * .073, .312, 20.8, .007, mat('#ffffff', .4, emit=1)))
        with made() as e:
            blob([(0, 0, 0, .042), (0, .015, 2.2, .034), (0, .03, 3.6, .02)], skin, .014)
        e.place(s * .1, .17, 24, 1, ry=s * 24)
        for y in (-.14, .11):
            cyl(s * .1, y, 0, .052, 7, skin, .015)
    taper([(0, -.27, 16), (.04, -.34, 18), (-.03, -.36, 21), (.03, -.36, 23)], [.018, .016, .013, .008], skin)
    # Painted flowers on the flank.
    if flower:
        petal = mat(flower, .2, coat=.8)
        for cx, cz in ((.175, 15), (.165, 9.5)):
            for i in range(5):
                a = i / 5 * math.tau
                noink(ball(cx + .012, -.06 + (.1 if cz < 12 else 0) + math.cos(a) * .035, cz + math.sin(a) * .035 / PX, .021, petal, 1))
            noink(ball(cx + .026, -.06 + (.1 if cz < 12 else 0), cz, .018, mat('#ffd23f', .4)))
    noink(box(-.018, -.13, 20.4, .036, .16, 1.6, mat('#5b0f2c', .5), .004))
    if coin:
        facing(0, -.03, 24.5, .085, .03, mat('#ffc42e', .22, 1.0) if not S.gold else lacquer(S.accent), .008)


@hero(38)
def piggy(c='#ff8fa8', blush='#ff5c83', flower='#ffffff'):
    pig(c, blush, flower)


@hero(34)
def pigs():
    """The three little banks of Piggy Riot."""
    with made() as a:
        pig('#59b8ff', '#2d7fe0', '#ffffff')
    a.place(-.4, .03, 0, .86, rz=-6)
    with made() as c:
        pig('#ffd166', '#f59e0b', '#ff5c83')
    c.place(.4, .03, 0, .86, rz=6)
    cyl(0, -.12, 0, .26, 7, gold() if not S.gold else lacquer(S.accent), .02)
    with made() as b:
        pig('#ff8fa8', '#ff4d78', '#ffffff')
    b.place(0, -.1, 7, 1.12)


@hero(34)
def helmet(arms=4):
    """A brass diving helmet, something inside it reaching out."""
    b = mat('#e0a24a', .26, 1.0) if not S.gold else rich_gold()
    skin, cup = statue('#ff5d4d') if not S.gold else lacquer(S.accent), mat('#ffd0bd', .5)
    lathe(0, 0, 0, [(0, 0), (.27, 0), (.3, 2), (.29, 5), (.21, 7.5), (.19, 9), (0, 9)], b)
    for i in range(8):
        a = i / 8 * math.tau + .2
        noink(ball(math.cos(a) * .285, math.sin(a) * .285, 5, .024, b))
    ball(0, 0, 21, .245, b)
    torus(0, 0, 9.5, .2, .02, b)
    # The front window and the one on the side.
    for ang in (0, 75):
        with made() as w:
            facing(0, .255, 0, .135, .1, b, .015)
            noink(facing(0, .262, 0, .1, .06, mat('#0c3947', .1, coat=1, emit=.25)))
            for x in (-.045, 0, .045):
                noink(capsule((x, .285, -3.2), (x, .285, 3.2), .009, b))
            for i in range(8):
                a = i / 8 * math.tau
                noink(ball(math.cos(a) * .118, .26, math.sin(a) * .118 / PX, .012, b))
        w.place(0, 0, 21, 1, rz=ang)
    noink(ball(-.03, .235, 22, .03, mat('#fff27a', .4, emit=2.5)), ball(.04, .235, 22, .03, mat('#fff27a', .4, emit=2.5)))
    cyl(0, 0, 29.5, .05, 5, b, .01)
    torus(0, 0, 35, .05, .016, b)
    paths = [
        [(.2, .1, 2), (.42, .16, 0), (.56, .16, 6), (.52, .14, 15), (.4, .14, 17), (.38, .14, 12)],
        [(-.18, .14, 2), (-.42, .2, 0), (-.58, .16, 5), (-.6, .1, 17), (-.48, .08, 25), (-.38, .08, 21)],
        [(0, .25, 2), (.1, .4, -1), (.26, .42, 0), (.34, .38, 5), (.28, .38, 8)],
        [(-.14, -.16, 4), (-.38, -.2, 10), (-.44, -.18, 27), (-.3, -.16, 37), (-.18, -.14, 34)]
    ]
    for p in paths[:arms]:
        taper(p, [.07, .062, .052, .042, .03, .012][-len(p):], skin)
    for p in paths[:min(arms, 2)]:
        for i in range(1, len(p) - 1):
            x, y, z = p[i]
            noink(ball(x * .97, y + .035, z + 1.2, .024, cup, .7))
