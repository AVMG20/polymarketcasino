"""What the client animates on top of the machines: the rocket, the money wheel's face, the roulette rotor, dice,
the plane in sixteen headings, the magic gloves, the dug-up gem. `PARTS[name] = (model, how it is framed)`."""
import hashlib
import bpy
import lib
from .kit import *
from . import heroes as H


def rocket():
    """A chubby rocket standing on its fins at the origin."""
    shell = mat('#fbf8ff', .2, coat=.9) if not S.gold else rich_gold()
    red = lacquer('#ff3b4e') if not S.gold else lacquer(S.accent)
    lathe(0, 0, 0, [(0, 5), (.11, 5), (.15, 8), (.205, 18), (.215, 26), (.195, 36), (.15, 45), (.145, 46)], shell)
    lathe(0, 0, 0, [(.148, 45.5), (.12, 50), (.075, 55), (.03, 58.4), (0, 59.4)], red)
    ball(0, 0, 60, .03, metal())
    torus(0, 0, 45.6, .148, .014, metal())
    torus(0, 0, 11, .17, .014, metal())
    lathe(0, 0, 0, [(.07, 5.5), (.075, 3), (.115, .6), (.1, .6), (0, 4)], dark_metal())
    for i in range(4):
        with made() as f:
            panel([(.14, 20), (.2, 18), (.33, 7), (.345, -.5), (.27, 2), (.15, 7.5)], .02, .04, red, .012)
        f.place(0, 0, 0, 1, rz=i * 90 + 8)
    with made() as w:
        H.facing(0, .205, 0, .098, .05, metal(), .012)
        noink(H.facing(0, .214, 0, .07, .05, mat('#58c9ff', .06, coat=1, emit=.35), .004))
        noink(ball(-.025, .24, 1.6, .016, mat('#ffffff', .4, emit=1.2)))
    w.place(0, 0, 31, 1, rz=42)
    noink(torus(0, 0, 18.5, .211, .013, lacquer('#38bdf8') if not S.gold else red))


WHEEL_R = .78
SEGMENTS = ['#ef3e4a', '#2f7bff', '#22c55e', '#ffb020', '#a855f7', '#2f7bff', '#ef3e4a', '#22c55e', '#2f7bff', '#ff7a2e', '#22c55e', '#a855f7', '#ef3e4a', '#ffd23f', '#2f7bff', '#22c55e']


def wheel():
    """The money wheel's face, in the plane gy = 0."""
    r, n = WHEEL_R, 16
    H.facing(0, 0, 0, r, .05, gold(), .015, 96)
    gild = ['#ffd35a', '#c98a1e']
    for i in range(n):
        a = [i / n * math.tau + k / 6 * math.tau / n for k in range(7)]
        c = SEGMENTS[i] if not S.gold else gild[i % 2] if i % 4 else S.accent
        m = mat(c, .3, coat=.6) if not S.gold or i % 4 == 0 else mat(c, .3, .8)
        noink(panel([(0, 0)] + [(math.cos(t) * (r - .055), math.sin(t) * (r - .055) / PX) for t in a], .012, .02, m, 0))
        noink(tube([(math.cos(a[0]) * .1, .02, math.sin(a[0]) * .1 / PX), (math.cos(a[0]) * (r - .05), .02, math.sin(a[0]) * (r - .05) / PX)], .008, mat('#fff3cf', .4)))
        noink(ball(math.cos(a[0]) * (r - .028), .03, math.sin(a[0]) * (r - .028) / PX, .026, mat('#fff3cf', .2, coat=1)))
        t = a[3]
        label = ('2', '5', '2', '10', '20', '5', '2', '2', '5', '10', '2', '20', '2', '50', '5', '2')[i]
        o = lettering(label, 6.4 if len(label) < 2 else 5.4, mat('#ffffff', .4, emit=.3) if c not in ('#ffd23f', '#ffd35a') else mat('#3a1a30', .4), .012, 0)
        o.matrix_world = Matrix.Translation(at(math.cos(t) * r * .73, .03, math.sin(t) * r * .73 / PX)) @ Matrix.Rotation(math.pi / 2 - t, 4, 'Y') @ Matrix.Rotation(math.radians(90), 4, 'X')
        noink(o)
    H.facing(0, .05, 0, .17, .06, gold() if not S.gold else lacquer(S.accent), .02)
    noink(panel(star(0, 0, .11, .5, 5, .11 / PX), .07, .03, mat('#fff3cf', .3, emit=.3), .003))


NUMBERS = 18


def rotor():
    """The roulette wheel from above, on the plane z = 0."""
    r = .4
    cyl(0, 0, -3, r, 3, wood('#7a3b1e'), .004, verts=96)
    for i in range(NUMBERS):
        a = [i / NUMBERS * math.tau + k / 4 * math.tau / NUMBERS for k in range(5)]
        c = '#1fae5e' if i == 0 else '#e02a3a' if i % 2 else '#1a1626'
        noink(slab([(math.cos(t) * r * .97, math.sin(t) * r * .97) for t in a] + [(math.cos(t) * r * .7, math.sin(t) * r * .7) for t in a[::-1]], 0, .6, mat(c, .35, coat=.5), 0))
        noink(tube([(math.cos(a[0]) * r * .55, math.sin(a[0]) * r * .55, .8), (math.cos(a[0]) * r * .97, math.sin(a[0]) * r * .97, .8)], .006, gold()))
    noink(torus(0, 0, .8, r * .98, .012, gold()), torus(0, 0, .8, r * .69, .009, gold()))
    lathe(0, 0, 0, [(r * .54, 0), (r * .5, 1.4), (r * .2, 5), (0, 6)], wood('#a85c30'))
    for i in range(4):
        a = i / 4 * math.tau
        capsule((0, 0, 7.5), (math.cos(a) * r * .4, math.sin(a) * r * .4, 6), .02, gold())
        noink(ball(math.cos(a) * r * .42, math.sin(a) * r * .42, 6, .034, gold()))
    ball(0, 0, 8.5, .065, gold())


def plane():
    """A stubby propeller plane at the origin, nose to +gx."""
    red = lacquer('#ff3b4e') if not S.gold else rich_gold()
    cream = mat('#fff6e6', .25, coat=.7) if not S.gold else lacquer(S.accent)
    with made() as f:
        lathe(0, 0, 0, [(0, -17), (.04, -16.4), (.075, -11), (.12, -3), (.14, 4), (.135, 9), (.11, 12.5), (0, 13)], red)
        lathe(0, 0, 0, [(.136, 8.8), (.137, 9.2), (.112, 12.6), (0, 13.2)], cream)
        noink(torus(0, 0, 2, .141, .01, cream))
    f.place(0, 0, 0, 1, ry=90)
    slab(rrect(-.07, -.52, .22, 1.04, .1), -3.2, 1.8, red, .012)
    noink(slab(rrect(-.07, -.52, .22, .16, .08), -1.5, .3, cream, .002), slab(rrect(-.07, .36, .22, .16, .08), -1.5, .3, cream, .002))
    slab(rrect(-.43, -.2, .12, .4, .05), 2.2, 1.4, red, .008)
    panel([(-.44, 2), (-.3, 2), (-.38, 12), (-.47, 12)], .015, .03, cream if not S.gold else red, .006)
    blob([(.06, 0, 6, .075), (-.03, 0, 6, .07)], mat('#8fdcff', .06, coat=1, emit=.25), .018)
    ball(.36, 0, 0, .035, metal())
    with made() as p:
        noink(H.facing(0, 0, 0, .15, .006, mat('#ffffff', .4, alpha=.28), 0))
        for a in (20, 200):
            capsule((0, 0, 0), (math.cos(math.radians(a)) * .14, 0, math.sin(math.radians(a)) * .14 / PX), .016, mat('#4a3b2c', .4))
    p.place(.37, 0, 0, 1, rz=90)
    for s in (-1, 1):
        capsule((.08, s * .1, -4), (.1, s * .12, -8), .012, dark_metal())
        noink(H.facing(.1, s * .12 + .02, -8.4, .036, .04, mat('#241a30', .6)))


HEADINGS = 16


def planes():
    """All headings on one sheet, 56 × 48 px a cell, eight to a row. Heading k points at k/16 turn from +gx to +gy, banked into the bend."""
    for k in range(HEADINGS):
        col, row = k % 8, k // 8
        u, v = col * 56 + 28, row * 48 + 26
        gx, gy = (u / 32 + v / 16) / 2, (v / 16 - u / 32) / 2
        with made() as p:
            plane()
        p.place(gx, gy, 0, .92, rz=-k / HEADINGS * 360, rx=-14)


def dice_sheet():
    """Six dice in a row, 20 px apart: face n up."""
    from .tables import big_die
    white = mat('#fffdf7', .15, coat=1)
    dots = mat('#1c1030', .3)
    faces = {1: (2, 3), 2: (3, 1), 3: (6, 2), 4: (2, 1), 5: (4, 1), 6: (3, 5)}
    for n in range(1, 7):
        u, v = (n - 1) * 20 + 10, 12
        gx, gy = (u / 32 + v / 16) / 2, (v / 16 - u / 32) / 2
        big_die(gx, gy, 0, .25, white, dots, 0, value=(n, *faces[n]))


def glove(flip=False):
    """A magician's glove, palm down, fingers towards +gy; `flip` for the other hand."""
    white = mat('#ffffff', .45, coat=.3) if not S.gold else rich_gold()
    s = -1 if flip else 1
    blob([(-.05, 0, 0, .1), (.05, 0, 0, .1), (0, .06, .5, .11), (0, -.06, 0, .095)], white, .018)
    for i, (x, l, d) in enumerate(((-.105, .15, 3.4), (-.036, .2, 2), (.036, .2, 2), (.105, .15, 3.6))):
        capsule((x, .1, 0), (x * 1.35, .13 + l, -d), .042, white, .036)
    capsule((s * .1, -.01, -1), (s * .24, .1, -3), .042, white, .036)
    for x in (-.045, 0, .045):
        noink(capsule((x, -.03, 4.4), (x * 1.1, .07, 4.2), .009, mat('#b9b2cc', .6)))
    with made() as c:
        lathe(0, 0, 0, [(0, 0), (.1, 0), (.125, 1), (.125, 4.6), (.1, 5.4), (0, 5.4)], white)
    c.place(0, -.12, .5, 1, rx=90)
    noink(ball(0, -.2, 5, .024, gold()))


def pointer():
    """The money wheel's clapper, hanging from the top."""
    panel([(-.085, 6), (.085, 6), (.05, 0), (0, -6), (-.05, 0)], .05, .08, lacquer('#ff3b4e') if not S.gold else lacquer(S.accent), .014)
    noink(H.facing(0, .065, 3, .036, .03, gold()))


def nugget():
    from .tables import gem
    gem(0, 0, 0, .13, '#22e6c8', 12)


def iso(fn, z=0, px=60):
    """Rendered like a machine: a 1 × 1 footprint with the part in the middle."""
    def go(name):
        with made() as m:
            fn()
        m.place(.5, .5, z, 1)
        lib.render('machines', name, 1, 1, px)
    return go


def sheet(fn, w, h):
    """A sheet of small pieces in the floor's projection, evenly lit."""
    def go(name):
        fn()
        _suns()
        _shoot(name, w, h, 0, 0, (math.radians(60), 0, math.radians(45)), 45.2548)
    return go


def flat(fn, r, above):
    """Straight on: a wheel that spins in its own plane. Axes in 32 px a tile."""
    def go(name):
        fn()
        _suns(.55)
        size = math.ceil(r * 64) + 4
        _shoot(name, size, size, size / 2, size / 2, (0, 0, 0) if above else (math.radians(90), 0, 0), 32)
    return go


def _suns(key=1.0):
    for rot, e, c in (((48, 0, -36), 3.1 * key, (1, .95, .87)), ((62, 0, 80), .8, (.78, .82, 1)), ((0, 0, 0), 1.6 * (1.4 - key * .4), (1, .97, .96))):
        l = bpy.data.lights.new('sun', 'SUN')
        l.energy, l.color, l.angle = e, c, .3
        o = bpy.data.objects.new('sun', l)
        bpy.context.scene.collection.objects.link(o)
        o.rotation_euler = [math.radians(a) for a in rot]


def _shoot(name, w, h, ox, oy, rot, unit):
    """A picture w × h px with the origin at (ox, oy), `unit` px per Blender unit."""
    sc = bpy.context.scene
    cam = bpy.data.cameras.new('cam')
    cam.type = 'ORTHO'
    cam.sensor_fit = 'HORIZONTAL'
    cam.ortho_scale = w / unit
    co = bpy.data.objects.new('cam', cam)
    sc.collection.objects.link(co)
    sc.camera = co
    co.rotation_euler = rot
    m = co.rotation_euler.to_matrix()
    right, up, back = m @ Vector((1, 0, 0)), m @ Vector((0, 1, 0)), m @ Vector((0, 0, 1))
    co.location = right * ((w / 2 - ox) / unit) + up * ((oy - h / 2) / unit) + back * 40
    cam.clip_end = 200
    sc.render.resolution_x, sc.render.resolution_y = round(w * 3), round(h * 3)
    lib.ink(2.2)
    lib.save('machines', name, w, h, ox, oy)


PARTS = {
    'rocket': iso(rocket, px=66),
    'wheel': flat(wheel, WHEEL_R, False),
    'rotor': flat(rotor, .42, True),
    'planes': sheet(planes, 448, 96),
    'dice': sheet(dice_sheet, 120, 24),
    'glove-left': iso(lambda: glove(False), 12, 34),
    'glove-right': iso(lambda: glove(True), 12, 34),
    'pointer': iso(pointer, 10, 34),
    'gem': iso(nugget, 0, 26)
}
#: Parts with a golden twin.
GOLDEN = ('rocket', 'wheel', 'planes', 'glove-left', 'glove-right', 'gem')
ACCENT = {'rocket': '#38bdf8', 'wheel': '#facc15', 'planes': '#0ea5e9', 'glove-left': '#c084fc', 'glove-right': '#c084fc', 'gem': '#10b981'}


def render_part(name):
    golden = name.endswith('-gold')
    base = name.removeprefix('part-').removesuffix('-gold')
    lib.reset()
    start(base, ACCENT.get(base, '#ffffff'), 5 if golden else 3, golden)
    PARTS[base](name)
