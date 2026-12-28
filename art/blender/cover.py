"""
The casino's banner on the hub: Lucky, a golden cat who is also a slot machine, next to the name.

    B=/Applications/Blender.app/Contents/MacOS/Blender
    $B -b --factory-startup -P art/blender/cover.py [-- <percent> <samples>]

Renders $XENO_OUT/cover.png (default /tmp/xenoslot) and, at 100 percent, writes public/images/casino-cover.webp with `cwebp`.
Bump the `?v=` in backend/internal/app/manifest.go with the picture. It is shown from 160 px wide (phones, the hub's lists)
up to about 1200, so everything that matters is big and there is little of it. Models are built with xenoslot_kit.py:
x right, z up, the camera looks along +y. The badge "New" sits in the lower left corner: nothing to read there.
"""
import os, subprocess, sys
from mathutils import Matrix
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'slots'))
from xenoslot_kit import *

LILITA = 'lilita-one-latin-400-normal'
PLUM, RED, TEAL = '#25063f', '#e8203f', '#2fd6b5'
WIDE, MM = 11.2, 62


def coat_of_gold(): return mat('#ffc021', 0.2, 0.3, coat=1.0, sss=0.05, emit=0.06)
def black(): return mat('#0d0714', 0.12, coat=1.0)


# --- the name -------------------------------------------------------------------------
def fade(z0, z1, low, high):
    """Letters that change colour with their height."""
    m = bpy.data.materials.new('fade')
    m.use_nodes = True
    nt, b = m.node_tree, node(m, 'BSDF_PRINCIPLED')
    at, split, fit, ramp = (nt.nodes.new(k) for k in ('ShaderNodeNewGeometry', 'ShaderNodeSeparateXYZ', 'ShaderNodeMapRange', 'ShaderNodeValToRGB'))
    fit.inputs['From Min'].default_value, fit.inputs['From Max'].default_value = z0, z1
    ramp.color_ramp.elements[0].color, ramp.color_ramp.elements[1].color = linear(low), linear(high)
    nt.links.new(at.outputs['Position'], split.inputs[0])
    nt.links.new(split.outputs['Z'], fit.inputs['Value'])
    nt.links.new(fit.outputs['Result'], ramp.inputs[0])
    nt.links.new(ramp.outputs[0], b.inputs['Base Color'])
    nt.links.new(ramp.outputs[0], b.inputs['Emission Color'])
    b.inputs['Emission Strength'].default_value = 0.22
    b.inputs['Roughness'].default_value = 0.22
    b.inputs['Coat Weight'].default_value = 1.0
    return m


def glyphs(s, size, m, deep, bevel, spacing):
    """The word as points round the origin, front at y = -deep."""
    cu = bpy.data.curves.new('word', 'FONT')
    cu.body, cu.font, cu.size, cu.extrude, cu.bevel_depth, cu.bevel_resolution = s, font(LILITA), size, deep, bevel, 6
    cu.space_character, cu.align_x, cu.align_y, cu.resolution_u = spacing, 'CENTER', 'CENTER', 10
    cu.materials.append(m)
    o = link(bpy.data.objects.new('word', cu))
    o.rotation_euler = FRONT
    return bake(o)


def rim(s, size, m, fat, deep, spacing):
    """The word, `fat` wider all round with round corners: a rod along every edge, melted together."""
    flat = glyphs(s, size, m, 0.0, 0.0, spacing)
    bm = bmesh.new()
    bm.from_mesh(flat.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    edges = [[(v.co.x, v.co.z) for v in e.verts] for e in bm.edges if len(e.link_faces) == 1]
    bm.free()
    bpy.data.objects.remove(flat)
    verts, faces = [], []
    for (ax, az), (bx, bz) in edges:
        a = math.atan2(bz - az, bx - ax)
        pts = [(x + math.cos(a + t) * fat, z + math.sin(a + t) * fat) for (x, z), t0 in (((bx, bz), -math.pi / 2), ((ax, az), math.pi / 2)) for t in (t0 + k * math.pi / 10 for k in range(11))]
        n, k = len(pts), len(verts)
        verts += [(x, y, z) for y in (-deep, deep) for x, z in pts]
        faces += [tuple(k + i for i in range(n)), tuple(k + n + i for i in reversed(range(n)))] + [(k + (i + 1) % n, k + i, k + n + i, k + n + (i + 1) % n) for i in range(n)]
    return melt([glyphs(s, size, m, deep, 0.0, spacing), mesh(verts, faces, m)], m, 0.018, 5)


def letters(s, x, y, z, size, face, arc=0.0, spacing=1.04):
    """A word in three layers: the face, a dark rim that keeps it readable on anything, a bright line round that."""
    layers = (
        (glyphs(s, size, face, 0.1, 0.03, spacing), 0.0),
        (rim(s, size, gloss(PLUM), 0.155, 0.1, spacing), 0.16),
        (rim(s, size, mat('#ff4fa8', 0.3, coat=1.0, emit=0.8), 0.205, 0.06, spacing), 0.3)
    )
    half = max(abs(v.co.x) for v in layers[0][0].data.vertices)
    for o, back in layers:
        for v in o.data.vertices:
            u = v.co.x / half
            v.co.z += arc * (1 - u * u)
        o.location = (x, y + back, z)


# --- small things ----------------------------------------------------------------------
def gem(loc, k, tilt=0.0):
    """The Polynux gem, face on."""
    x0, y0, z0 = loc
    top, girdle, low = [(-0.52, 0.42), (0.0, 0.42), (0.52, 0.42)], [(-1.0, 0.0), (-0.42, 0.0), (0.42, 0.0), (1.0, 0.0)], (0.0, -0.92)
    v = [(x, -0.12, z) for x, z in top] + [(x, -0.34 if abs(x) < 0.9 else 0.0, z) for x, z in girdle] + [(low[0], 0.0, low[1])]
    f = [(0, 3, 4), (0, 4, 1), (1, 4, 5), (1, 5, 2), (2, 5, 6), (3, 7, 4), (4, 7, 5), (5, 7, 6)]
    shades = ('#5ff0d4', '#b6fff0', '#7df7df', '#d2fff6', '#43dcbd', '#22b596', '#4be3c6', '#189679')
    for face, c in zip(f, shades):
        o = mesh([(x * k, y * k, z * k) for x, y, z in (v[i] for i in face)], [(0, 1, 2)], mat(c, 0.12, coat=1.0, emit=0.35))
        o.location = (x0, y0, z0)


def chip(r, main, spots='#fff6e2', hub=None):
    """A poker chip facing the camera, at the origin."""
    cyl((0, 0, 0), r, r * 0.3, main, r * 0.05, FRONT, verts=128)
    for i in range(8):
        a = i / 8 * math.tau
        pts = [(math.sin(a + t) * r * q, math.cos(a + t) * r * q) for q, ts in ((1.015, (-0.17, -0.085, 0, 0.085, 0.17)), (0.76, (0.17, 0.0, -0.17))) for t in ts]
        plate(pts, -r * 0.165, r * 0.33, gloss(spots), 0.004)
    ring((0, -r * 0.15, 0), r * 0.7, r * 0.035, gold('#ffe08a'))
    if hub:
        cyl((0, -r * 0.12, 0), r * 0.66, r * 0.1, hub, 0.01, FRONT, verts=128)


def flat_chip(x, y, z, r, c, turn):
    pivot, _ = grouped(lambda: chip(r, gloss(c)))
    pivot.location, pivot.rotation_euler = (x, y, z + r * 0.15), (-math.pi / 2, 0, 0)
    pivot.rotation_euler.rotate_axis('Y', turn)


def coin(loc, rot, r=0.27):
    """Gold, with a star stamped on it."""
    def make():
        cyl((0, 0, 0), r, r * 0.3, coat_of_gold(), r * 0.07, FRONT, verts=64)
        for s in (-1, 1):
            ring((0, s * r * 0.15, 0), r * 0.82, r * 0.06, mat('#ffd650', 0.2, 0.3, coat=1.0, emit=0.12))
        plate(star(5, r * 0.56, r * 0.26), -r * 0.24, r * 0.48, mat('#ffe88a', 0.2, 0.2, coat=1.0, emit=0.2), r * 0.03)
    pivot, _ = grouped(make)
    pivot.location, pivot.rotation_euler = loc, [math.radians(a) for a in rot]


def die(loc, k, rot):
    def make():
        box((0, 0, 0), (1, 1, 1), gloss('#fff8ee'), 0.16, segments=8)
        dot = gloss(RED)
        for x, z in ((-0.24, -0.24), (0.24, 0.24), (0, 0), (-0.24, 0.24), (0.24, -0.24)):
            ball((x, -0.49, z), 0.105, dot, (1, 0.3, 1), seg=32)
        for x, y in ((-0.24, -0.24), (0.24, 0.24), (0, 0)):
            ball((x, y, 0.49), 0.105, dot, (1, 1, 0.3), seg=32)
        for s in (-1, 1):
            for y, z in ((-0.22, -0.22), (0.22, 0.22)):
                ball((s * 0.49, y, z), 0.105, dot, (0.3, 1, 1), seg=32)
    pivot, _ = grouped(make)
    pivot.location, pivot.scale, pivot.rotation_euler = loc, (k, k, k), [math.radians(a) for a in rot]


# --- Lucky -----------------------------------------------------------------------------
def machine():
    """The slot in his belly: three sevens in a red frame with bulbs."""
    z, y = 1.08, -1.38
    w, h = 1.86, 1.02
    plate(rounded(w + 0.1, h + 0.1, 0.24, 0, z), y + 0.06, 0.7, gloss('#a80f2e'), 0.03)
    plate(rounded(w - 0.12, h - 0.12, 0.14, 0, z), y + 0.03, 0.1, mat('#2a0618', 0.5), 0.01)
    for i in (-1, 0, 1):
        cyl((i * 0.565, y + 0.42, z), 0.5, 0.535, mat('#fffaf0', 0.25, coat=0.8, emit=0.22), 0.03, (0, math.pi / 2, 0), verts=128)
        cu = bpy.data.curves.new('seven', 'FONT')
        cu.body, cu.font, cu.size, cu.extrude, cu.bevel_depth, cu.offset = '7', font(LILITA), 0.86, 0.02, 0.012, 0.012
        cu.align_x, cu.align_y = 'CENTER', 'CENTER'
        cu.materials.append(mat('#f01c3a', 0.2, coat=1.0, emit=0.2))
        o = link(bpy.data.objects.new('seven', cu))
        o.location, o.rotation_euler = (i * 0.565, y - 0.1, z), FRONT
    edge = [(x, y, q) for x, q in rounded(w, h, 0.2, 0, z)]
    tube(edge, 0.105, gloss(RED), cyclic=True, straight=True)
    # Bulbs, evenly along the frame.
    loop = edge + edge[:1]
    total = sum((Vector(b) - Vector(a)).length for a, b in zip(loop, loop[1:]))
    n, walked, due = 22, 0.0, 0.0
    for a, b in zip(loop, loop[1:]):
        step = (Vector(b) - Vector(a)).length
        while due <= walked + step and due < total - 1e-4:
            p = Vector(a).lerp(Vector(b), (due - walked) / step if step else 0)
            ball((p.x, p.y - 0.09, p.z), 0.052, lamp('#ffe9a8', 2.6), seg=24)
            due += total / n
        walked += step


def paw(at, r, m, toes=True):
    x, y, z = at
    return [ball(at, r, m, (1.05, 0.95, 1))] + ([ball((x + d * r * 0.62, y - r * 0.5, z + r * (0.5 if d else 0.62)), r * 0.42, m) for d in (-1, 0, 1)] if toes else [])


def lucky():
    """A lucky cat, feet at z 0, 4.9 tall with his hat on."""
    fur, blush = coat_of_gold(), gloss('#ff6b57')
    lathe((0, 0, 0), curve([(0.02, 0.0), (0.85, 0.02), (1.14, 0.3), (1.24, 0.85), (1.18, 1.4), (0.95, 1.85), (0.6, 2.2), (0.02, 2.3)]), fur)
    for s in (-1, 1):
        foot = Skin(ball((s * 0.68, -1.0, 0.22), 0.38, fur, (1.05, 1.25, 0.64)))
        for d in (-0.12, 0.12):
            foot.line([(s * 0.68 + d, q) for q in (0.32, 0.26, 0.2, 0.14)], 0.02, gloss('#a85a08'), 0.0, [0.5, 1, 1, 0.5])
    machine()
    # One paw up with the chip, one patting the jackpot.
    melt([tube([(0.85, 0.0, 1.75), (1.62, -0.15, 1.85), (1.85, -0.35, 2.75)], 0.33, fur, [1.1, 1.05, 0.95]), *paw((1.86, -0.42, 2.98), 0.4, fur)], fur, 0.03, 10)
    melt([tube([(-0.8, 0.0, 1.8), (-1.6, -0.3, 1.5), (-1.3, -1.12, 0.92)], 0.3, fur, [1.1, 1.05, 0.95]), ball((-1.16, -1.34, 0.94), 0.33, fur, (1.05, 0.95, 0.95)), *[ball((-0.92, -1.5, 0.94 + d * 0.2), 0.14, fur) for d in (-1, 0, 1)]], fur, 0.03, 10)

    def token():
        chip(0.74, gold('#ffb62a'), hub=gloss('#5a1c9c'))
        gem((0, -0.2, 0.06), 0.36)
    pivot, _ = grouped(token)
    pivot.location, pivot.rotation_euler = (1.95, -0.62, 3.83), (math.radians(6), math.radians(14), math.radians(-14))

    # The head, tipped towards the name.
    def face():
        head = melt([
            ball((0, 0, 2.98), 1, fur, (1.34, 1.02, 1.04), seg=96),
            ball((0, -0.2, 2.62), 1, fur, (1.1, 0.88, 0.62), seg=96),
            *[cyl((s * 0.98, 0.0, 3.92), 0.52, 0.95, fur, 0, (0, math.radians(s * 24), 0), top=0.07) for s in (-1, 1)],
        ], fur, 0.035, 14)
        skin = Skin(head)
        for s in (-1, 1):
            skin.patch((-0.2, 0.2), lambda u: 0.0, lambda u: 0.5 * (1 - abs(2 * u - 1)) ** 0.9, gloss('#ff5a6e'), 0.03, turn=-s * 0.42, about=(s * 0.97, 3.82))
            # Big white eyes under heavy lids: he knows the odds.
            x, z = s * 0.47, 3.08
            y = skin.at(x, z)
            eye((x, y + 0.13, z), 0.385, fur, 30, -58, s * 9)
            for r, back, c in ((0.215, 0.0, mat('#12a88a', 0.1, coat=1.0, emit=0.15)), (0.135, 0.045, black())):
                ball((x - 0.045, y - 0.215 - back, z - 0.035), r, c, (1, 0.35, 1.08))
            ball((x - 0.115, y - 0.33, z + 0.05), 0.055, lamp('#ffffff', 1.6), (1, 0.4, 1), seg=24)
            skin.oval(s * 0.95, 2.62, 0.2, 0.13, blush, 0.02)
            for i in (-1, 0, 1):
                a = (s * 0.98, skin.at(s * 0.98, 2.72 + i * 0.13), 2.74 + i * 0.12)
                tube([a, (s * 1.35, a[1] - 0.22, a[2] + i * 0.05 + 0.02), (s * 1.68, a[1] - 0.2, a[2] + i * 0.15 - 0.02)], 0.024, black(), [1, 0.9, 0.35])
        ball((0, skin.at(0, 2.78) - 0.02, 2.78), 0.115, gloss('#ff5a6e'), (1.25, 0.7, 0.85))
        skin.mouth(0, 2.44, 0.56, -0.02, 0.3, corners=0.17, lip=black())
        gem((0.24, skin.at(0.24, 2.4) - 0.075, 2.4), 0.12)
    pivot, _ = grouped(face)
    about(pivot, (0, 0, 2.2), 5)

    # Bow tie, over the chin's shadow.
    tie = gloss(RED)
    for s in (-1, 1):
        o = ball((s * 0.36, -1.12, 1.86), 0.34, tie, (1.1, 0.4, 0.72), (0, math.radians(s * -8), 0), shape=lambda t: (1, 1))
        for v in o.data.vertices:
            v.co.z *= 0.5 + 0.55 * (0.5 + 0.5 * v.co.x * s)
    ball((0, -1.2, 1.86), 0.13, gold('#ffd36a'), (0.9, 0.8, 1.15))

    def hat():
        silk = mat('#1c1030', 0.22, coat=0.8)
        lathe((0, 0, 0), curve([(0.02, 0.0), (0.66, 0.0), (0.8, 0.05), (0.82, 0.1), (0.68, 0.07), (0.5, 0.07)]) + [(0.46, 0.12), (0.45, 0.4), (0.51, 0.74), (0.48, 0.79), (0.02, 0.8)], silk)
        lathe((0, 0, 0), [(0.475, 0.1), (0.485, 0.12), (0.475, 0.3), (0.465, 0.32)], gloss(RED))
    pivot, _ = grouped(hat)
    pivot.location, pivot.rotation_euler = (0.06, -0.12, 3.93), (math.radians(8), math.radians(-11), 0)


def about(pivot, at, degrees):
    """Tip a group sideways about a point."""
    pivot.matrix_world = Matrix.Translation(at) @ Matrix.Rotation(math.radians(-degrees), 4, 'Y') @ Matrix.Translation([-c for c in at])


# --- the stage ----------------------------------------------------------------------------
def backdrop(cx, cz):
    """Soft rays from behind the cat, dark at the corners."""
    m = bpy.data.materials.new('rays')
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    N, L = nt.nodes.new, nt.links.new

    def maths(op, a, b=0.0):
        n = N('ShaderNodeMath')
        n.operation = op
        for i, v in enumerate((a, b)):
            if isinstance(v, (int, float)):
                n.inputs[i].default_value = v
            else:
                L(v, n.inputs[i])
        return n.outputs[0]
    at, split = N('ShaderNodeNewGeometry'), N('ShaderNodeSeparateXYZ')
    L(at.outputs['Position'], split.inputs[0])
    x, z = maths('SUBTRACT', split.outputs['X'], cx), maths('SUBTRACT', split.outputs['Z'], cz)
    ray = maths('SINE', maths('MULTIPLY', maths('ARCTAN2', z, x), 14))
    ray = maths('ADD', maths('MULTIPLY', ray, 6), 0.5)
    ray = maths('MINIMUM', maths('MAXIMUM', ray, 0.0), 1.0)
    far = maths('SQRT', maths('ADD', maths('MULTIPLY', x, x), maths('MULTIPLY', z, z)))
    colours = []
    for stops in (((0.0, '#e23fa6'), (0.3, '#9a1f9c'), (0.62, '#4f1492'), (1.0, '#280a5a')), ((0.0, '#ee4fac'), (0.3, '#a928a2'), (0.62, '#58199c'), (1.0, '#2c0c61'))):
        fit, ramp = N('ShaderNodeMapRange'), N('ShaderNodeValToRGB')
        fit.inputs['From Max'].default_value = 13.5
        el = ramp.color_ramp.elements
        el[0].color, el[1].color = linear(stops[0][1]), linear(stops[-1][1])
        for p, c in stops[1:-1]:
            el.new(p).color = linear(c)
        L(far, fit.inputs['Value'])
        L(fit.outputs['Result'], ramp.inputs[0])
        colours.append(ramp.outputs[0])
    mix, glow, out = N('ShaderNodeMix'), N('ShaderNodeEmission'), N('ShaderNodeOutputMaterial')
    mix.data_type = 'RGBA'
    L(ray, mix.inputs['Factor'])
    a, b = (next(i for i in mix.inputs if i.identifier == k) for k in ('A_Color', 'B_Color'))
    L(colours[0], a)
    L(colours[1], b)
    L(next(o for o in mix.outputs if o.identifier == 'Result_Color'), glow.inputs['Color'])
    L(glow.outputs[0], out.inputs[0])
    mesh([(-30, 7, -12), (30, 7, -12), (30, 7, 24), (-30, 7, 24)], [(0, 1, 2, 3)], m)


def cover(percent, samples):
    reset(samples, transparent=False, world=('#7a4ab0', 0.55), mirror=0.85)
    cat_x = 2.28
    backdrop(cat_x * 1.4, 3.6)
    # A lacquered stage with a gold edge.
    cyl((cat_x, 0.3, -0.2), 3.6, 0.4, mat('#4a1590', 0.12, coat=1.0), 0.06, verts=200)
    ring((cat_x, 0.3, -0.03), 3.58, 0.05, gold('#ffc94a'), (0, 0, 0))
    pivot, _ = grouped(lucky)
    pivot.location, pivot.scale, pivot.rotation_euler = (cat_x, 0, 0), (1.1,) * 3, (0, 0, math.radians(-7))

    letters('POLYNUX', -2.64, -0.6, 3.62, 1.0, fade(3.3, 4.2, '#e6d4ff', '#ffffff'), 0.16, 1.08)
    letters('CASINO', -2.64, -0.9, 2.42, 1.5, fade(1.9, 3.0, '#ff9a12', '#ffe866'), 0.2)

    for i, (x, y, n, c) in enumerate(((-0.35, -1.2, 3, TEAL), (4.75, -1.3, 4, '#7a35e8'))):
        for k in range(n):
            flat_chip(x + math.sin(k * 2.1 + i) * 0.04, y, 0.02 + k * 0.17, 0.5, c if k % 2 == 0 else RED, k * 0.7)
    die((0.62, -2.1, 0.32), 0.56, (0, 0, 24))
    for loc, rot in (((1.55, -2.0, 0.05), (90, 0, 0)), ((3.35, -2.05, 0.05), (90, 0, 30)), ((3.72, -1.95, 0.13), (78, 8, 0)), ((4.1, -2.35, 0.05), (90, 0, 0))):
        coin(loc, rot)
    for loc, rot, r in (((-0.1, -1.6, 4.75), (12, 20, 34), 0.27), ((-4.7, -1.5, 4.85), (-14, 0, -38), 0.24), ((-2.1, -1.2, 0.85), (-10, 30, -30), 0.25)):
        coin(loc, rot, r)

    light((-4.5, -8.5, 8.0), (1.2, 0, 2.4), 1150, 3.2, '#fff0d8')
    light((2.2, -9, 4.4), (cat_x, 0, 2.4), 210, 1.4, '#ffffff', size_y=1.8)
    light((6.8, 3.0, 5.5), (cat_x, 0, 2.6), 900, 2.4, '#ff5ab8')
    light((-1.2, 3.6, 5.5), (cat_x, 0, 2.6), 520, 2.4, '#8a7bff')
    far = WIDE * MM / 36
    lens(1920, 1080, (0, -far, 3.3), (0, 0, 2.72), MM)
    bpy.context.scene.render.resolution_percentage = percent
    render('cover')


def main():
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    percent = int(args[0]) if args else 100
    cover(percent, int(args[1]) if len(args) > 1 else 256)
    if percent == 100:
        subprocess.run(['cwebp', '-quiet', '-q', '88', '-m', '6', '-sharp_yuv', os.path.join(OUT, 'cover.png'), '-o', os.path.join(ROOT, 'public', 'images', 'casino-cover.webp')], check=True)


main()
