"""Extra modelling helpers shared by the decor, rooms and cities sets (lib.py has the basics)."""
import os
from contextlib import contextmanager
from lib import *
from lib import _add, _mats

S2 = math.sqrt(0.5)
FONTS = os.path.join(ROOT, 'node_modules', '@fontsource')


# ── placing ────────────────────────────────────────────────────────────────

def cam(r, f, z, cx=.5, cy=.5):
    """A floor point given as r tiles to the right on screen and f tiles toward the viewer of (cx, cy)."""
    return cx + (r + f) * S2, cy + (f - r) * S2, z


@contextmanager
def turned(cx, cy, z=0, rx=0, ry=0, rz=0):
    """Everything modelled inside is turned about a floor point (rz=45 makes a +gy face look at the camera)."""
    before = set(bpy.data.objects)
    yield
    for o in set(bpy.data.objects) - before:
        turn(o, cx, cy, z, rx, ry, rz)


@contextmanager
def moved(dx=0, dy=0, dz=0, scale=1):
    """Everything modelled inside is scaled about the origin, then shifted (tiles, tiles, px)."""
    from mathutils import Matrix
    before = set(bpy.data.objects)
    yield
    m = Matrix.Translation(at(dx, dy, dz)) @ Matrix.Scale(scale, 4)
    for o in set(bpy.data.objects) - before:
        o.matrix_world = m @ o.matrix_basis


# ── materials ──────────────────────────────────────────────────────────────

def _nodes(key, build, rough=.4, coat=.2, metal=0, emit=0, bump=None):
    key = ('kit', *key, rough, coat, metal, emit)
    if key in _mats:
        return _mats[key]
    m = bpy.data.materials.new('k')
    m.use_nodes = True
    nt = m.node_tree
    b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Roughness'].default_value = rough
    b.inputs['Coat Weight'].default_value = coat
    b.inputs['Metallic'].default_value = metal
    color = build(nt)
    nt.links.new(color, b.inputs['Base Color'])
    if emit:
        nt.links.new(color, b.inputs['Emission Color'])
        b.inputs['Emission Strength'].default_value = emit
    _mats[key] = m
    return m


def _coord(nt, scale=(1, 1, 1), world=False):
    tc = nt.nodes.new('ShaderNodeNewGeometry' if world else 'ShaderNodeTexCoord')
    mp = nt.nodes.new('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = scale
    nt.links.new(tc.outputs['Position' if world else 'Object'], mp.inputs['Vector'])
    return mp.outputs['Vector']


def _ramp(nt, fac, stops):
    r = nt.nodes.new('ShaderNodeValToRGB')
    els = r.color_ramp.elements
    while len(els) < len(stops):
        els.new(0.5)
    for e, (pos, col) in zip(els, stops):
        e.position = pos
        e.color = linear(col)
    nt.links.new(fac, r.inputs['Fac'])
    return r.outputs['Color']


def veined(c='#f2ece4', vein='#b9adb4', scale=2.2, amount=.06, rough=.22, coat=.5):
    """Marble: a stone colour with thin veins."""
    def build(nt):
        n = nt.nodes.new('ShaderNodeTexNoise')
        n.inputs['Scale'].default_value = scale
        n.inputs['Detail'].default_value = 5
        n.inputs['Distortion'].default_value = 1.6
        nt.links.new(_coord(nt, world=True), n.inputs['Vector'])
        return _ramp(nt, n.outputs['Fac'], [(0, c), (.5 - amount, c), (.5, vein), (.5 + amount, c), (1, lighten(c, .15))])
    return _nodes(('vein', c, vein, scale, amount), build, rough, coat)


def grained(c='#8a5233', dark=None, scale=(1, 14, 14), rough=.45, coat=.25):
    """Wood with a grain along gx (scale (14, 1, 14): along gy, (14, 14, 1): upright)."""
    dark = dark or darken(c, .28)
    def build(nt):
        n = nt.nodes.new('ShaderNodeTexNoise')
        n.inputs['Scale'].default_value = 2.2
        n.inputs['Detail'].default_value = 4
        nt.links.new(_coord(nt, scale, world=True), n.inputs['Vector'])
        return _ramp(nt, n.outputs['Fac'], [(.3, dark), (.5, c), (.75, lighten(c, .12))])
    return _nodes(('grain', c, dark, scale), build, rough, coat)


def striped(a, b, period=.2, axis=0, rough=.75, coat=0, offset=0):
    """Cloth stripes across an axis (0 = gx, 1 = gy, 2 = height), `period` tiles a pair."""
    def build(nt):
        sep = nt.nodes.new('ShaderNodeSeparateXYZ')
        nt.links.new(_coord(nt, world=True), sep.inputs[0])
        add = nt.nodes.new('ShaderNodeMath')
        add.operation = 'ADD'
        add.inputs[1].default_value = 100 * period + offset
        nt.links.new(sep.outputs[axis], add.inputs[0])
        f = nt.nodes.new('ShaderNodeMath')
        f.operation = 'MODULO'
        f.inputs[1].default_value = period
        nt.links.new(add.outputs[0], f.inputs[0])
        g = nt.nodes.new('ShaderNodeMath')
        g.operation = 'GREATER_THAN'
        g.inputs[1].default_value = period / 2
        nt.links.new(f.outputs[0], g.inputs[0])
        r = _ramp(nt, g.outputs[0], [(0, a), (1, b)])
        return r
    return _nodes(('stripe', a, b, period, axis, offset), build, rough, coat)


def watery(c='#2fb8e8', light='#bdf3ff', scale=5, emit=.25, line=.05):
    """Water with bright caustic lines, glossy."""
    def build(nt):
        warp = nt.nodes.new('ShaderNodeTexNoise')
        warp.inputs['Scale'].default_value = scale * .6
        co = _coord(nt, world=True)
        nt.links.new(co, warp.inputs['Vector'])
        mixv = nt.nodes.new('ShaderNodeVectorMath')
        mixv.operation = 'MULTIPLY_ADD'
        mixv.inputs[1].default_value = (.35, .35, .35)
        nt.links.new(warp.outputs['Color'], mixv.inputs[0])
        nt.links.new(co, mixv.inputs[2])
        v = nt.nodes.new('ShaderNodeTexVoronoi')
        v.feature = 'DISTANCE_TO_EDGE'
        v.inputs['Scale'].default_value = scale
        nt.links.new(mixv.outputs[0], v.inputs['Vector'])
        return _ramp(nt, v.outputs['Distance'], [(0, light), (line, mix(c, light, .45)), (line * 3, c), (1, darken(c, .08))])
    return _nodes(('water', c, light, scale, line), build, .08, 1, 0, emit)


def speckled(c, d, scale=30, amount=.5, rough=.8):
    """Two tones in a fine noise: soil, sand, stone, felt, snow."""
    def build(nt):
        n = nt.nodes.new('ShaderNodeTexNoise')
        n.inputs['Scale'].default_value = scale
        n.inputs['Detail'].default_value = 3
        nt.links.new(_coord(nt, world=True), n.inputs['Vector'])
        return _ramp(nt, n.outputs['Fac'], [(amount - .15, c), (amount + .15, d)])
    return _nodes(('speck', c, d, scale, amount), build, rough, 0)


# ── shapes ─────────────────────────────────────────────────────────────────

def mesh(verts, faces, m, bevel=0, segments=2, sub=0, smooth=True, name='mesh'):
    """A mesh from floor points [(gx, gy, z px)] and faces; normals are made to point outward."""
    me = bpy.data.meshes.new(name)
    me.from_pydata([at(*v) for v in verts], [], faces)
    me.validate()
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    bpy.context.view_layer.objects.active = o
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    if sub:
        s = o.modifiers.new('sub', 'SUBSURF')
        s.levels = sub
        s.render_levels = sub
    return _add(m, bevel, segments, smooth)


def limb(a, b, r1, m, r2=None, verts=32, bevel=.008):
    """A round bar (or cone with r2) between two floor points (gx, gy, z)."""
    va, vb = at(*a), at(*b)
    d = vb - va
    bpy.ops.mesh.primitive_cone_add(radius1=r1, radius2=r1 if r2 is None else r2, depth=d.length, vertices=verts, location=(va + vb) / 2, rotation=d.to_track_quat('Z', 'Y').to_euler())
    return _add(m, min(bevel, d.length / 3), 2)


def leaf(base, az, length, rise, droop, width, m, fold=.3, teeth=0, steps=16, tip=.55):
    """One leaf from a floor point: `az` degrees (0 = +gx, 90 = +gy), arching up `rise` px and drooping `droop` px at the tip."""
    gx, gy, z = base
    dx, dy = math.cos(math.radians(az)), math.sin(math.radians(az))
    verts, faces = [], []
    for i in range(steps + 1):
        t = i / steps
        w = width * math.sin(math.pi * min(1, t ** tip)) if 0 < t < 1 else .002
        if teeth and i % 2:
            w *= 1 - teeth
        d = length * t
        h = z + rise * math.sin(t * math.pi / 2) - droop * t * t
        for s in (-1, 0, 1):
            verts.append((gx + dx * d - dy * w * s, gy + dy * d + dx * w * s, h + (abs(s) * w * fold / PX)))
    for i in range(steps):
        for k in (0, 1):
            a = i * 3 + k
            faces.append((a, a + 1, a + 4, a + 3))
    o = mesh(verts, faces, m, smooth=not teeth, name='leaf')
    s = o.modifiers.new('solid', 'SOLIDIFY')
    s.thickness = .012
    return o


def loft(rings, m, sub=2, caps=True):
    """A smooth body through rings of floor points (each ring the same number of points): cars, animals, boats."""
    n = len(rings[0])
    verts = [p for ring in rings for p in ring]
    faces = []
    for i in range(len(rings) - 1):
        for k in range(n):
            a, b = i * n + k, i * n + (k + 1) % n
            faces.append((a, b, b + n, a + n))
    if caps:
        faces.append(tuple(range(n)))
        faces.append(tuple(range((len(rings) - 1) * n, len(rings) * n)))
    return mesh(verts, faces, m, sub=sub, name='loft')


def lettering(body, gx, gy, z, size, m, face='y', depth=.015, bevel=.004, font='lilita-one', width=None):
    """3D text centred on a floor point, capitals about `size` px tall. face: 'y' (viewer's left), 'x' (right), 'up' (on the floor)."""
    folder = os.path.join(FONTS, font, 'files')
    f = next(n for n in sorted(os.listdir(folder)) if 'latin-' in n and 'ext' not in n and n.endswith('.woff'))
    cu = bpy.data.curves.new('text', 'FONT')
    cu.font = bpy.data.fonts.load(os.path.join(folder, f), check_existing=True)
    cu.body = body
    cu.size = size * PX / .7
    cu.extrude = depth
    cu.bevel_depth = bevel
    cu.align_x = 'CENTER'
    cu.align_y = 'CENTER'
    o = bpy.data.objects.new('text', cu)
    bpy.context.collection.objects.link(o)
    cu.materials.append(m)
    o.location = at(gx, gy, z)
    if face == 'y':
        o.rotation_euler = (math.radians(90), 0, 0)
    elif face == 'x':
        o.rotation_euler = (math.radians(90), 0, math.radians(90))
    bpy.context.view_layer.update()
    if width and o.dimensions.x > width:
        o.scale.x = width / o.dimensions.x
    return o


def star(gx, gy, z, r, m, depth=.05, inner=.45, points=5):
    """A five-point star plate facing +gy, centred at z, r in tiles."""
    pts = []
    for i in range(points * 2):
        a = math.pi / 2 + i * math.pi / points
        rr = r * (inner if i % 2 else 1)
        pts.append((gx + math.cos(a) * rr, z + math.sin(a) * rr / PX))
    return panel(pts, gy + depth / 2, depth, m, .012, 2)


def ring_points(cx, cy, r, z, n=48, ry=None):
    return [(cx + math.cos(i / n * math.tau) * r, cy + math.sin(i / n * math.tau) * (ry or r), z) for i in range(n)]


def hoop(cx, cy, z, r, t, m, ry=None):
    """A flat ring lying at height z (a rail, a rim)."""
    return tube(ring_points(cx, cy, r, z, 40, ry), t, m, cyclic=True)


def rounded(x, y, w, d, r, steps=6):
    """A rounded rectangle polygon for slab()."""
    out = []
    for cx, cy, s in ((x + w - r, y + r, -90), (x + w - r, y + d - r, 0), (x + r, y + d - r, 90), (x + r, y + r, 180)):
        for i in range(steps + 1):
            a = math.radians(s + 90 * i / steps)
            out.append((cx + math.cos(a) * r, cy + math.sin(a) * r))
    return out


def disc(cx, cy, r, n=48):
    return [(cx + math.cos(i / n * math.tau) * r, cy + math.sin(i / n * math.tau) * r) for i in range(n)]


def bottle(gx, gy, z, h, m, cap=None, r=None):
    """A wine or spirits bottle standing at (gx, gy, z), h px tall."""
    r = r or h * .0035
    lathe(gx, gy, z, [(0, 0), (r, 0), (r, h * .55), (r * .85, h * .64), (r * .34, h * .74), (r * .34, h * .98), (0, h * .98)], m, 24)
    cyl(gx, gy, z + h * .84, r * .42, h * .18, cap or gold(), .004, verts=20)


def coupe(gx, gy, z, h, m=None, wine=None):
    """A champagne coupe, filled."""
    m = m or mat('#e6f4fb', .05, coat=1)
    lathe(gx, gy, z, [(0, 0), (.036, 0), (.03, h * .06), (.006, h * .12), (.006, h * .55), (.036, h * .74), (.05, h), (.044, h), (0, h * .8)], m, 24)
    cyl(gx, gy, z + h * .84, .042, h * .08, wine or glow('#ffd76a', .6), .002, verts=24)


def cushion(x, y, z, w, d, h, m, puff=.06):
    return box(x, y, z, w, d, h, m, puff, 7)


def plinth(top=22, stone=None, trim=None, half=.38):
    """A square display plinth on tile (0, 0): base step, block with a gold plate, gold rim; its top is at `top` px."""
    stone = stone or veined('#3a2b52', '#7d68a6', 3)
    trim = trim or gold()
    a = .5 - half
    w = half * 2
    box(a, a, 0, w, w, 4, stone, .02)
    box(a + .02, a + .02, 4, w - .04, w - .04, 1.4, trim, .01)
    box(a + .06, a + .06, 5.4, w - .12, w - .12, top - 8.4, stone, .015)
    box(a + .02, a + .02, top - 3, w - .04, w - .04, 3, trim, .02)
    box(.5 - .15, a + w - .075, 5.4 + (top - 8.4) * .28, .3, .03, (top - 8.4) * .44, trim, .008)


# ── ink ────────────────────────────────────────────────────────────────────

def _ink_set(name, share):
    """The outline of a collection apart: `share` of the normal line (0 = none). lib.render() finds the main set first."""
    vl = bpy.context.view_layer
    vl.use_freestyle = True
    fs = vl.freestyle_settings
    fs.crease_angle = math.radians(120)
    col = bpy.data.collections.get(name)
    if not col:
        col = bpy.data.collections.new(name)
        bpy.context.scene.collection.children.link(col)
    if 'fine' not in bpy.data.collections:
        rest = bpy.data.collections.new('fine')
        bpy.context.scene.collection.children.link(rest)
        main = fs.linesets[0] if len(fs.linesets) else fs.linesets.new('ink')
        main.select_by_collection = True
        main.collection = rest
        main.collection_negation = 'EXCLUSIVE'
    if share and name not in fs.linesets:
        ls = fs.linesets.new(name)
        ls.select_silhouette = ls.select_border = ls.select_external_contour = True
        ls.select_crease = False
        ls.select_by_collection = True
        ls.collection = col
        ls.linestyle = bpy.data.linestyles.new(name)
        ls.linestyle.color = linear(INK)[:3]
        ls.linestyle.thickness = 2.2 * RES / 2 * share
    return col


@contextmanager
def ink(share=0):
    """Thinner outlines (or none) for what is modelled inside: leaves, wires, glass, water, light."""
    name = f'ink{round(share * 100)}'
    col = _ink_set(name, share)
    fine = bpy.data.collections['fine']
    before = set(bpy.data.objects)
    yield
    for o in set(bpy.data.objects) - before - set(fine.objects):
        fine.objects.link(o)
        col.objects.link(o)
