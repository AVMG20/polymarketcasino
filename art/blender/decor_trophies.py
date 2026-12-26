"""One trophy per city finished on the World Tour, each on the same marble plinth."""
from decor_kit import *

TOP = 23


def key():
    plinth(TOP, veined('#4a2d6b', '#9a78c9', 3))
    g, dark = gold(), mat('#b9801f', .3, 1)
    with turned(.5, .5, rz=45):
        lathe(.5, .5, TOP, [(0, 0), (.17, 0), (.17, 2), (.1, 4), (.07, 5), (0, 5)], g)
        limb((.5, .5, TOP + 3), (.5, .5, 58), .05, g)
        for z in (TOP + 17, 51, 55):
            cyl(.5, .5, z, .075, 2.2, g, .015)
        # The bit: teeth to one side, near the foot.
        box(.53, .46, TOP + 7, .25, .08, 9, g, .02)
        box(.6, .455, TOP + 9.6, .08, .09, 3.6, dark, .01)
        box(.7, .455, TOP + 5.4, .08, .09, 3.6, g, .015)
        # The bow: a four-leaf clover round a purple gem.
        for i in range(4):
            a = i / 4 * math.tau + math.pi / 4
            torus(.5 + math.cos(a) * .15, .5, 69 + math.sin(a) * .15 / PX, .105, .04, g, (math.radians(90), 0, 0))
        limb((.5, .43, 69), (.5, .57, 69), .1, g)
        with ink(.6):
            ball(.5, .57, 69, .065, mat('#a35bff', .08, coat=1, emit=.5))
        ball(.5, .5, 78.6, .055, g)


def dragon():
    plinth(TOP, veined('#1d1a36', '#3f3a78', 3), chrome())
    cyan, pink, yellow = glow('#22e6ff', 2.1), glow('#ff37c0', 2.3), glow('#ffe14a', 2)
    frame = mat('#3a3560', .35, .7)
    with turned(.5, .5, rz=45):
        # A black sheet of glass on two feet holds the tubes.
        for x in (.28, .72):
            box(x - .05, .4, TOP, .1, .2, 2.4, frame, .02)
        slab_pts = [(.06, TOP + 2), (.94, TOP + 2), (.94, 80), (.86, 83), (.14, 83), (.06, 80)]
        panel(slab_pts, .52, .05, mat('#1a1433', .15, coat=1, emit=.25), .012)
        y = .56
        # Body: a rising S from the tail at the foot to the head at the top.
        body = []
        for i in range(29):
            t = i / 28
            body.append((.5 + .27 * math.sin(t * 7.6 + 2.7) * (1 - .15 * t), y, 30 + 38 * t))
        with ink():
            tube(body, .03, cyan)
            for i in range(3, 27, 2):
                a, b = body[i], body[i + 1]
                dx, dz = (b[0] - a[0]), (b[2] - a[2]) * PX
                ln = math.hypot(dx, dz) or 1
                nx, nz = -dz / ln, dx / ln
                s = 1 if nx * (a[0] - .5) + nz * .01 >= 0 else -1
                tube([(a[0] + nx * s * .035, y, a[2] + nz * s * .035 / PX), (a[0] + nx * s * .1, y, a[2] + nz * s * .1 / PX + 1.4)], .013, pink)
            hx, _, hz = body[-1]
            d = 1 if hx < .5 else -1
            head = [(hx, y, hz), (hx + d * .02, y, hz + 5), (hx + d * .1, y, hz + 8.4), (hx + d * .2, y, hz + 7), (hx + d * .32, y, hz + 5), (hx + d * .33, y, hz + 2.6), (hx + d * .2, y, hz + 2), (hx + d * .3, y, hz - .8), (hx + d * .14, y, hz - 1.4), (hx + d * .06, y, hz - 1)]
            tube(head, .021, cyan)
            tube([(hx + d * .05, y, hz + 7.6), (hx - d * .02, y, hz + 11), (hx - d * .1, y, hz + 12.4)], .015, yellow)
            tube([(hx + d * .11, y, hz + 8.4), (hx + d * .06, y, hz + 12.6), (hx, y, hz + 14)], .015, yellow)
            tube([(hx + d * .3, y, hz + 5), (hx + d * .4, y, hz + 8), (hx + d * .36, y, hz + 11)], .01, pink)
            ball(hx + d * .15, y, hz + 5.6, .02, yellow)
            for z, side in ((40, -1), (55, 1)):
                bx = min(body, key=lambda p: abs(p[2] - z))[0]
                for k in (-1, 0, 1):
                    tube([(bx, y, z), (bx + side * .1, y, z - 3), (bx + side * (.15 + .03 * k), y, z - 5 + k * 2.4)], .011, cyan)
            tube([(.13, y, TOP + 6), (.13, y, 78), (.87, y, 78), (.87, y, TOP + 6), (.13, y, TOP + 6)], .009, glow('#8a5bff', 1.6), smooth=False)


def sphinx():
    plinth(TOP, veined('#c98f4e', '#f0cf94', 3), gold(), .42)
    g, blue = mat('#f3b63a', .28, .9), mat('#1f56c0', .25, coat=.6)
    with turned(.5, .5, rz=14):
        # Lying body along gy, paws toward the viewer's left.
        blob([(.5, .3, 32, .14), (.5, .42, 32, .13), (.5, .56, 34, .13), (.5, .62, 39, .115), (.34, .27, 29, .105), (.66, .27, 29, .105)], g)
        box(.28, .14, TOP, .44, .58, 5, g, .08, 6)
        for x in (.33, .57):
            box(x, .6, TOP, .11, .34, 4.8, g, .05, 6)
            for k in range(3):
                ball(x + .025 + k * .03, .935, TOP + 1.4, .017, g)
        tube([(.7, .16, TOP + 4), (.8, .3, TOP + 2.4), (.78, .5, TOP + 2.4), (.74, .56, TOP + 3.4)], .026, g)
        # The nemes headdress: gold with blue bands, falling on the chest.
        head = (.5, .64)
        for i in range(7):
            z0 = 41 + i * 3
            w = .17 - .006 * abs(i - 1) - (0.03 if i > 5 else 0)
            lathe(head[0], head[1] - .05, z0, [(0, 0), (w, 0), (w - .008, 3), (0, 3)], blue if i % 2 else g, 40)
        ball(head[0], head[1] - .05, 61, .14, g, .55)
        for x in (.345, .655):
            for i in range(4):
                box(x - .05, head[1] - .02, 36 + i * 3, .1, .12, 3, blue if i % 2 else g, .015)
        ball(head[0], head[1] + .035, 52, .118, g, 1.14)
        with ink(.35):
          for s in (-1, 1):
            tube([(head[0] + s * .02, head[1] + .148, 54), (head[0] + s * .05, head[1] + .15, 55), (head[0] + s * .085, head[1] + .128, 54.2)], .011, mat('#2a1b30', .4))
            ball(head[0] + s * .05, head[1] + .142, 52.8, .016, mat('#1f56c0', .2, coat=1))
        limb((head[0], head[1] + .14, 53), (head[0], head[1] + .16, 50.6), .012, g, .022)
        with ink():
            tube([(head[0] - .035, head[1] + .143, 48.2), (head[0], head[1] + .15, 47.6), (head[0] + .035, head[1] + .143, 48.2)], .009, mat('#9a5c12', .4))
        limb((head[0], head[1] + .13, 46), (head[0], head[1] + .16, 38), .026, blue, .034)
        limb((head[0], head[1] + .1, 59), (head[0], head[1] + .15, 64), .024, blue, .034)


def tiki():
    plinth(TOP, veined('#1f7f73', '#7fd6c4', 3))
    wood, dark = grained('#a5642f', scale=(9, 9, 2)), mat('#5e3218', .7)
    cream, red, teal, yel = mat('#fff1d6', .5), mat('#f0533f', .5, coat=.3), mat('#1fb5a3', .5, coat=.3), mat('#ffc63d', .5, coat=.3)
    with turned(.5, .5, rz=45):
        lathe(.5, .5, TOP, [(0, 0), (.24, 0), (.25, 3), (.215, 5), (.235, 10), (.26, 24), (.25, 38), (.22, 42), (0, 42)], wood, 24)
        for z, c in ((TOP + 1.8, red), (TOP + 4.6, teal)):
            hoop(.5, .5, z, .245, .026, c)
        # Brow, eyes, long nose, a wide grin.
        z = TOP
        for s in (-1, 1):
            with turned(.5, .5, rz=s * 24):
                box(.36, .69, z + 29.5, .28, .12, 4.4, teal, .04, 5)
                ball(.5, .73, z + 24, .078, cream, 1.05)
                ball(.5, .79, z + 24, .036, mat('#231d33', .2, coat=1), 1.1)
        box(.44, .7, z + 15, .12, .16, 15, wood, .04, 5)
        box(.4, .72, z + 14, .2, .15, 4.4, red, .045, 5)
        slab_m = [(.28, z + 11.6), (.72, z + 11.6), (.68, z + 5.6), (.6, z + 4), (.4, z + 4), (.32, z + 5.6)]
        panel(slab_m, .765, .12, dark, .03, 3)
        for i in range(5):
            box(.325 + i * .072, .755, z + 7.6, .06, .03, 3.4, cream, .008)
        for s in (-1, 1):
            tube([(.5 + s * .255, .52, z + 27), (.5 + s * .34, .54, z + 24), (.5 + s * .33, .54, z + 17), (.5 + s * .26, .52, z + 14)], .03, yel)
        # War paint and a crown of leaves with a hibiscus.
        for s in (-1, 1):
            for k in range(2):
                tube([(.5 + s * .16, .745 - k * .01, z + 17.8 - k * 2.4), (.5 + s * .225, .665, z + 18.6 - k * 2.4)], .012, cream)
        hoop(.5, .5, z + 40, .235, .034, yel)
        with ink(.6):
            for i in range(9):
                leaf((.5, .5, z + 41), i * 40, .3, 14 + (i % 3) * 2, 8, .07, mat(('#3da352', '#5cc258', '#93dc66')[i % 3], .5))
            for i in range(5):
                a = i / 5 * math.tau
                ball(.62 + math.cos(a) * .05, .68, z + 42 + math.sin(a) * 2, .038, mat('#ff4f9a', .5))
            ball(.62, .72, z + 42, .024, yel)


def peak():
    plinth(TOP, veined('#24476f', '#7fb6e0', 3), chrome())
    import random
    rnd = random.Random(4)
    ice = [mat(c, .12, coat=1, emit=.18) for c in ('#5cb8f0', '#8fd4ff', '#3d95dd', '#b9e8ff')]
    snow = mat('#ffffff', .5, emit=.12)
    cyl(.5, .5, TOP, .33, 2, mat('#e8f6ff', .5), .02, verts=9)

    def crystal(x, y, r, h, seed, lean=0):
        rr = random.Random(seed)
        n = 6
        off = rr.random()
        ring = lambda k, z, j=.18: [(x + math.cos((i + off) / n * math.tau) * r * k * (1 + rr.uniform(-j, j)), y + math.sin((i + off) / n * math.tau) * r * k * (1 + rr.uniform(-j, j)), TOP + 1 + z + rr.uniform(-1, 1) * h * .03) for i in range(n)]
        base, mid, cap = ring(1, 0, .08), ring(.62, h * .46), ring(.3, h * .76)
        tip = (x + lean, y, TOP + 1 + h)
        verts = base + mid + cap + [tip]
        for i in range(n):
            j = (i + 1) % n
            mesh([base[i], base[j], mid[j], mid[i]], [(0, 1, 2, 3)], ice[(i * 2 + seed) % 4], smooth=False)
            mesh([mid[i], mid[j], cap[j], cap[i]], [(0, 1, 2, 3)], ice[(i + 1 + seed) % 4], smooth=False)
        grow = lambda p, k: (x + (p[0] - x) * k, y + (p[1] - y) * k, p[2] - .4)
        low = [grow((cap[i][0] * .72 + mid[i][0] * .28, cap[i][1] * .72 + mid[i][1] * .28, cap[i][2] - (2.4 if i % 2 else 6) * h / 50), 1.12) for i in range(n)]
        with ink():
            mesh(low + [(tip[0], tip[1], tip[2] + 1.2)], [(i, (i + 1) % n, n) for i in range(n)], snow, smooth=False)

    with ink(.55):
        crystal(.5, .47, .25, 54, 3)
        crystal(.3, .56, .16, 31, 5)
        crystal(.7, .42, .17, 34, 8)
        crystal(.6, .7, .13, 20, 2)
        crystal(.42, .74, .1, 13, 7)
        for x, y, s in ((.74, .7, 1), (.25, .74, .85), (.8, .6, .8)):
            limb((x, y, TOP + 1), (x, y, TOP + 4), .014, mat('#6b412a', .7))
            for k in range(3):
                cyl(x, y, TOP + (3 + k * 3) * s + 1, .062 * s * (1 - k * .24), 4.6 * s, mat('#2f8f63', .6), .003, top=.004, verts=10)


def planet():
    plinth(TOP, veined('#2a1c5c', '#8a6be0', 3))
    g = gold()
    # A gold arm carries the planet; its ring is a flat disc, tilted.
    lathe(.5, .5, TOP, [(0, 0), (.16, 0), (.16, 1.8), (.07, 4), (.035, 6), (0, 6)], g)
    limb((.5, .5, TOP + 4), (.5, .5, 48), .028, g)
    c = (.5, .5, 60)

    def bands(nt):
        import decor_kit as k
        co = k._coord(nt, (1, 1, 1))
        sep = nt.nodes.new('ShaderNodeSeparateXYZ')
        nt.links.new(co, sep.inputs[0])
        n = nt.nodes.new('ShaderNodeTexNoise')
        n.inputs['Scale'].default_value = 5
        nt.links.new(co, n.inputs['Vector'])
        add = nt.nodes.new('ShaderNodeMath')
        add.operation = 'MULTIPLY_ADD'
        add.inputs[1].default_value = .14
        nt.links.new(n.outputs['Fac'], add.inputs[0])
        mul = nt.nodes.new('ShaderNodeMath')
        mul.operation = 'MULTIPLY_ADD'
        mul.inputs[1].default_value = 1.7
        mul.inputs[2].default_value = .43
        nt.links.new(sep.outputs[2], mul.inputs[0])
        nt.links.new(mul.outputs[0], add.inputs[2])
        return k._ramp(nt, add.outputs[0], [(.05, '#6a35d6'), (.24, '#a14bf0'), (.36, '#ff6fb0'), (.46, '#ffb05c'), (.56, '#ff8a5c'), (.68, '#ff6fb0'), (.82, '#8a45ea'), (.95, '#5a2fc4')])
    from decor_kit import _nodes
    with turned(*c, rx=-16, ry=20):
        ball(*c, .29, _nodes(('planet',), bands, .3, .8, 0, .15))
        for i, (r0, r1, col) in enumerate(((.37, .43, '#ffe08a'), (.445, .52, '#ffb84d'), (.532, .57, '#ff8fc0'))):
            verts = [(c[0] + math.cos(a / 72 * math.tau) * r, c[1] + math.sin(a / 72 * math.tau) * r, c[2] + h) for r, h in ((r0, -.4), (r1, -.4), (r1, .4), (r0, .4)) for a in range(72)]
            faces = [(k * 72 + a, k * 72 + (a + 1) % 72, ((k + 1) % 4) * 72 + (a + 1) % 72, ((k + 1) % 4) * 72 + a) for k in range(4) for a in range(72)]
            with ink(1 if i == 2 else .4):
                mesh(verts, faces, mat(col, .3, coat=.4, emit=.25))
    # A little moon and stars on wires.
    for x, y, z, r, col in ((.86, .32, 78, .06, '#e9e4ff'), (.2, .84, 74, .035, '#ffe58a'), (.14, .3, 80, .03, '#ffe58a')):
        with ink(.5):
            tube([(.5, .5, 46), ((x + .5) / 2 + .06, (y + .5) / 2, 50), (x, y, z)], .008, g)
            if r > .05:
                ball(x, y, z, r, mat(col, .5, emit=.2))
            else:
                with turned(x, y, z, rz=45):
                    star(x, y, z, .06, mat(col, .4, emit=.6), .03)


TROPHIES = {
    'trophy-polynux': (key, 1, 1, 86),
    'trophy-neon': (dragon, 1, 1, 86),
    'trophy-dunes': (sphinx, 1, 1, 70),
    'trophy-isla': (tiki, 1, 1, 84),
    'trophy-alps': (peak, 1, 1, 82),
    'trophy-orbit': (planet, 1, 1, 86)
}
