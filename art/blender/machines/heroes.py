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


@hero(34)
def raccoon():
    """The trash panda in its bin, the lid for a hat."""
    tin = mat('#c3ced9', .3, .8) if not S.gold else rich_gold()
    fur, light, dark = statue('#a3958f'), mat('#fbf4ea', .7), mat('#2d2430', .6)
    lathe(0, 0, 0, [(0, 0), (.215, 0), (.225, 1), (.25, 19), (.262, 19.4), (.262, 21), (.235, 21), (.235, 17), (0, 17)], tin)
    for z in (5, 13.5):
        torus(0, 0, z, .225 + z * .0014, .013, tin)
    for i in range(16):
        a = i / 16 * math.tau
        noink(capsule((math.cos(a) * .222, math.sin(a) * .222, 6.5), (math.cos(a) * .238, math.sin(a) * .238, 12), .012, tin))
    for s in (-1, 1):
        blob([(s * .13, .2, 21.5, .055), (s * .15, .24, 21, .045)], dark, .016)
    blob([(0, .02, 22, .16), (0, .03, 28, .13)], fur, .025)
    noink(ball(0, .11, 25, .09, light))
    # The head.
    blob([(0, .04, 36, .165), (-.1, .07, 34.5, .11), (.1, .07, 34.5, .11), (0, .13, 33.5, .085)], fur, .022)
    noink(ball(0, .2, 32.6, .062, light), ball(0, .265, 34, .024, dark))
    for s in (-1, 1):
        cone(s * .12, .03, 41, .06, 8, fur, ry=s * 18)
        noink(ball(s * .085, .165, 36.3, .058, dark, .8), ball(s * .078, .213, 37, .026, light), ball(s * .075, .235, 37, .014, dark))
        noink(ball(s * .165, .11, 33.8, .05, light, .8))
    # The lid, tipped back.
    with made() as lid:
        lathe(0, 0, 0, [(0, 4), (.12, 3.6), (.24, 1.2), (.262, .8), (.262, 0), (0, 0)], tin)
        tube([(-.05, 0, 3.6), (-.04, 0, 7), (.04, 0, 7), (.05, 0, 3.6)], .014, tin)
    lid.place(.02, -.02, 43, .92, rx=9, ry=9)
    # The tail over the rim.
    taper([(-.18, -.05, 20), (-.32, -.04, 27), (-.42, 0, 23), (-.44, .03, 14)], [.04, .062, .062, .03], fur)
    for x, y, z in ((-.29, -.045, 25), (-.385, -.015, 23.6), (-.435, .02, 17.5)):
        noink(ball(x, y, z, .062, dark, .5))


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


def wrapped(gx, gy, z, r, c, c2):
    """A candy in its twist wrapper."""
    ball(gx, gy, z, r, statue(c))
    for s in (-1, 1):
        cone(gx + s * r * .8, gy, z, .02, r * 1.05 / PX, statue(c2), ry=s * 90, top=r * .72)


@hero(26)
def lollipop(flanked=True):
    """A giant swirl lollipop between wrapped candies."""
    white, pink = mat('#fff6fb', .3, coat=.6), statue('#ff3f9a')
    ball(0, 0, 3, .15, statue('#ffd23f'), .6)
    capsule((0, 0, 3), (0, 0, 22), .03, white)
    with made() as d:
        cyl(0, 0, -2.6, .3, 5.2, pink, .045, verts=64)
        pts = []
        for i in range(60):
            t = i / 59
            a = t * math.tau * 2.4
            pts.append((math.cos(a) * .27 * (1 - t * .96), math.sin(a) * .27 * (1 - t * .96), 2.9))
        taper(pts[::3], [.034] * len(pts[::3]), white)
    d.place(0, .01, 33, 1, rx=90)
    # A bow on the stick.
    for s in (-1, 1):
        noink(ball(s * .075, .06, 18, .06, mat('#22c6c0', .4), .7))
    if flanked:
        wrapped(-.34, .02, 8, .11, '#22c6c0', '#aef3ee')
        wrapped(.33, .06, 7.5, .1, '#8b5cf6', '#d9c8ff')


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
    """A flying saucer with its pilot, holding still in its own beam."""
    hull = mat('#dfe8f2', .2, .85) if not S.gold else rich_gold()
    teal = lacquer('#14b8a6') if not S.gold else lacquer(S.accent)
    cyl(0, 0, 0, .17, 2, dark_metal(), .01)
    noink(cyl(0, 0, 2, .14, .6, mat('#7dffe0', .4, emit=2), 0))
    cyl(0, 0, 2, .035, 14, hull, 0)
    noink(cyl(0, 0, 2, .15, 15, mat('#6fffe0', .5, emit=1.0, alpha=.28), 0, top=.09))
    lathe(0, 0, 14, [(0, 0), (.12, .4), (.2, 3), (.43, 8), (.45, 9.4), (.43, 10.8), (.24, 14), (.2, 15), (0, 15)], hull)
    torus(0, 0, 23.4, .44, .025, teal)
    for i in range(12):
        a = i / 12 * math.tau
        noink(ball(math.cos(a) * .34, math.sin(a) * .34, 27, .03, mat('#fff08a' if i % 2 else '#7dffe0', .4, emit=2)))
    green = statue('#7ee04a')
    blob([(0, 0, 31, .1), (0, .0, 38, .125), (0, .02, 41, .11)], green, .022)
    for s in (-1, 1):
        noink(ball(s * .052, .115, 38.5, .042, mat('#160d2a', .1, coat=1), 1.25))
        noink(ball(s * .045, .15, 40, .01, mat('#ffffff', .4, emit=1)))
    torus(0, 0, 29, .205, .018, teal)
    lathe(0, 0, 29, [(.2, 0), (.2, 6), (.165, 13), (.09, 17.4), (0, 18.6)], glass('#c8fff4', .16))
    capsule((0, 0, 47), (0, 0, 52), .009, hull)
    noink(ball(0, 0, 53, .026, mat('#ff4d6d', .4, emit=2)))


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
def gate():
    """The gates of the gods: a little temple with golden doors, in the clouds."""
    stone, au = statue('#f6f1e6'), gold() if not S.gold else lacquer(S.accent)
    box(-.44, -.17, 0, .88, .36, 2.6, stone, .012)
    box(-.39, -.14, 2.4, .78, .3, 2.2, stone, .012)
    for x in (-.31, .31):
        column(x, .05, 4.4, 25, .06, stone, au)
    box(-.29, -.02, 4, .58, .06, 24, mat('#5cc8ff', .4, emit=.55), .004)
    for s in (-1, 1):
        for i in range(4):
            capsule((s * (.045 + i * .062), .08, 5), (s * (.045 + i * .062), .08, 23 - i * 1.6), .013, au)
        tube([(s * .03, .08, 24.5), (s * .13, .08, 22.5), (s * .24, .08, 19)], .015, au)
        noink(tube([(s * .03, .08, 13), (s * .24, .08, 13)], .012, au))
    box(-.42, -.13, 29, .84, .3, 3.6, stone, .012)
    panel([(-.45, 32.4), (.45, 32.4), (0, 43)], .16, .28, stone, .012)
    panel([(-.27, 33.8), (.27, 33.8), (0, 40.4)], .175, .03, au, .004)
    bolt(.02, .1, 48, .22, mat('#ffd93d', .3, emit=.6))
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
