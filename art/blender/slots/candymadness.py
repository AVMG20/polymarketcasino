"""
Candy Madness' art: Gob the gummy monster who frames the board, the sweets he eats, the soft
skies by day and on a sugar rush, the lettering, the counter's parts and the lobby cover.

    B=/Applications/Blender.app/Contents/MacOS/Blender
    $B -b --factory-startup -P art/blender/slots/candymadness.py -- <group> [names…]

Groups: symbols, bits, gob, props, letters, digits, ui, world, pack. Raw PNGs land in
$CANDY_OUT (default /tmp/candymadness); `pack` trims and packs them into public/slots/candymadness
and writes app/utils/slots/candymadness-atlas.json; `pack cover` puts the lobby cover together from the
same renders. Fonts are the @fontsource woff files, unpacked to ttf here. A full run takes about ten
minutes.

One unit is the height of a cell of the board (100 stage units), x 0 its middle, z 0 its bottom edge.
"""
import bpy, bmesh, json, math, os, random, struct, sys, zlib
from mathutils import Euler, Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
OUT = os.environ.get('CANDY_OUT', '/tmp/candymadness')
SAMPLES = int(os.environ.get('CANDY_SAMPLES', '96'))
os.makedirs(OUT, exist_ok=True)

FRONT = (math.pi / 2, 0, 0)
#: The six sweets and the lollipop, as the rules name them.
SYMBOLS = ('grape', 'blue', 'banana', 'green', 'orange', 'red', 'scatter')


def linear(h):
    h = h.lstrip('#')
    out = []
    for i in (0, 2, 4):
        v = int(h[i:i + 2], 16) / 255
        out.append(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4)
    return (*out, 1)


# --- fonts --------------------------------------------------------------------------
FAT = 'bagel-fat-one-latin-400-normal'


def font(name=FAT):
    """An @fontsource woff as a ttf Blender can load."""
    path = os.path.join(OUT, f'{name}.ttf')
    if not os.path.exists(path):
        pkg = name.rsplit('-latin', 1)[0]
        data = open(os.path.join(ROOT, 'node_modules', '@fontsource', pkg, 'files', f'{name}.woff'), 'rb').read()
        flavor, count = data[4:8], struct.unpack('>H', data[12:14])[0]
        tables = []
        for i in range(count):
            tag, off, comp, orig, chk = struct.unpack('>4sIIII', data[44 + i * 20:64 + i * 20])
            raw = data[off:off + comp]
            tables.append((tag, chk, zlib.decompress(raw) if comp < orig else raw))
        e = int(math.log2(count))
        head = flavor + struct.pack('>HHHH', count, 16 * 2 ** e, e, count * 16 - 16 * 2 ** e)
        pos, directory, body = 12 + 16 * count, b'', b''
        for tag, chk, raw in tables:
            directory += struct.pack('>4sIII', tag, chk, pos + len(body), len(raw))
            body += raw + b'\0' * (-len(raw) % 4)
        open(path, 'wb').write(head + directory + body)
    return bpy.data.fonts.load(path, check_existing=True)


# --- materials -----------------------------------------------------------------------
_mats = {}


def principled(m):
    return next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')


def mat(color, rough=0.3, metal=0.0, coat=0.0, emit=0.0, sss=0.0, trans=0.0, name=None, sheen=0.0):
    key = (color, rough, metal, coat, emit, sss, trans, name, sheen)
    if key in _mats:
        return _mats[key]
    m = bpy.data.materials.new(name or 'm')
    m.use_nodes = True
    b = principled(m)
    b.inputs['Base Color'].default_value = linear(color)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    b.inputs['Coat Weight'].default_value = coat
    b.inputs['Coat Roughness'].default_value = 0.04
    b.inputs['Transmission Weight'].default_value = trans
    b.inputs['Sheen Weight'].default_value = sheen
    if sss:
        c = linear(color)
        b.inputs['Subsurface Weight'].default_value = sss
        b.inputs['Subsurface Radius'].default_value = tuple(0.15 + 0.85 * v for v in c[:3])
        b.inputs['Subsurface Scale'].default_value = 0.35
    if emit:
        b.inputs['Emission Color'].default_value = linear(color)
        b.inputs['Emission Strength'].default_value = emit
    _mats[key] = m
    return m


def hard(c): return mat(c, 0.14, coat=1.0, sss=0.25, emit=0.1)
def gummy(c): return mat(c, 0.2, coat=1.0, sss=0.3, trans=0.5, emit=0.16)
def cream(): return mat('#fff4df', 0.42, coat=0.25, sss=0.4)
def white(): return mat('#ffffff', 0.12, coat=1.0, sss=0.2)


def swirl(colors, arms=6, twist=2.2, plane='xz', rough=0.12):
    """Hard candy with spiralling stripes round the object's own middle (`plane`: the disc's plane)."""
    m = mat('#ffffff', rough, coat=1.0, sss=0.12, name=f'swirl-{colors}-{arms}-{twist}-{plane}')
    nt = m.node_tree
    if any(n.type == 'VALTORGB' for n in nt.nodes):
        return m
    new, link = nt.nodes.new, nt.links.new
    co = new('ShaderNodeTexCoord')
    sep = new('ShaderNodeSeparateXYZ')
    link(co.outputs['Object'], sep.inputs[0])
    a, b = sep.outputs['XYZ'.index(plane[0].upper())], sep.outputs['XYZ'.index(plane[1].upper())]

    def op(kind, *ins):
        n = new('ShaderNodeMath')
        n.operation = kind
        for i, v in enumerate(ins):
            if isinstance(v, (int, float)):
                n.inputs[i].default_value = v
            else:
                link(v, n.inputs[i])
        return n.outputs[0]
    angle = op('ARCTAN2', b, a)
    far = op('SQRT', op('ADD', op('MULTIPLY', a, a), op('MULTIPLY', b, b)))
    turn = op('ADD', op('DIVIDE', angle, math.tau / arms), op('MULTIPLY', far, twist))
    part = op('FRACT', op('ADD', turn, 100.0))
    ramp = new('ShaderNodeValToRGB')
    ramp.color_ramp.interpolation = 'CONSTANT'
    e = ramp.color_ramp.elements
    n = len(colors)
    e[0].position, e[0].color = 0, linear(colors[0])
    e[1].position, e[1].color = 1 / n, linear(colors[1])
    for i in range(2, n):
        e.new(i / n).color = linear(colors[i])
    link(part, ramp.inputs[0])
    link(ramp.outputs[0], principled(m).inputs['Base Color'])
    return m


# --- scene ---------------------------------------------------------------------------
def reset(samples=None, transparent=True, world=((1.0, 0.9, 0.92), 0.35), look='Standard'):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    _mats.clear()
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    try:
        prefs = bpy.context.preferences.addons['cycles'].preferences
        prefs.compute_device_type = 'METAL'
        prefs.get_devices()
        for d in prefs.devices:
            d.use = True
        sc.cycles.device = 'GPU'
    except Exception:
        pass
    sc.cycles.samples = samples or SAMPLES
    sc.cycles.use_denoising = True
    sc.cycles.max_bounces = 8
    sc.cycles.transparent_max_bounces = 12
    sc.render.film_transparent = transparent
    sc.view_settings.view_transform = 'Standard' if look == 'Standard' else 'AgX'
    for name in (('Medium High Contrast',) if look == 'Standard' else (look, 'AgX - Punchy')):
        try:
            sc.view_settings.look = name
            break
        except TypeError:
            pass
    w = bpy.data.worlds.new('w')
    sc.world = w
    w.use_nodes = True
    bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND')
    bg.inputs[0].default_value = (*world[0], 1)
    bg.inputs[1].default_value = world[1]
    return sc


def light(loc, aim, energy, size, color=(1, 1, 1), size_y=None):
    l = bpy.data.lights.new('l', 'AREA')
    l.energy = energy
    l.size = size
    if size_y:
        l.shape = 'RECTANGLE'
        l.size_y = size_y
    l.color = color
    o = bpy.data.objects.new('l', l)
    bpy.context.scene.collection.objects.link(o)
    o.location = loc
    o.rotation_euler = (Vector(aim) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    return o


def studio(k=1.0, power=1.0, at=(0, 0, 0), night=False):
    """The rig every sprite shares: a soft key and a crisp window from the upper left, a rim that shines through the gummy."""
    x, y, z = at
    key, rim, side = ((1, 0.96, 0.9), (1, 0.9, 0.62), (1, 0.75, 0.85)) if not night else ((0.95, 0.9, 1), (1, 0.45, 0.95), (0.4, 0.85, 1))

    def lit(p, energy, size, color, size_y=None):
        light((x + p[0] * k, y + p[1] * k, z + p[2] * k), (x, y, z), energy * k * k * power, size * k, color, size_y and size_y * k)
    lit((-3.0, -3.2, 4.8), 235, 2.2, key)
    lit((-1.9, -4.6, 3.8), 40, 0.7, (1, 1, 1), 1.1)
    lit((4.6, -1.0, 1.8), 60, 0.7, side, 3.4)
    lit((1.8, 4.6, 3.8), 420, 2.2, rim)
    lit((-4.4, 2.8, 1.0), 200, 1.8, side)
    lit((0, -3.6, -3.6), 44, 4.0, side)


def camera(width, height, px, center=(0, 0), elev=0.0, dist=40, lens=None, loc=None, aim=None):
    """Orthographic front camera: `width` × `height` units at `px` pixels a unit. Perspective with `lens`."""
    sc = bpy.context.scene
    cam = bpy.data.cameras.new('cam')
    co = bpy.data.objects.new('cam', cam)
    sc.collection.objects.link(co)
    sc.camera = co
    sc.render.resolution_x = round(width * px)
    sc.render.resolution_y = round(height * px)
    if lens:
        cam.lens = lens
        co.location = loc
        co.rotation_euler = (Vector(aim) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    else:
        cam.type = 'ORTHO'
        cam.ortho_scale = max(width, height)
        a = math.radians(elev)
        co.rotation_euler = (math.pi / 2 - a, 0, 0)
        co.location = Vector((center[0], 0, center[1])) + Vector((0, -math.cos(a), math.sin(a))) * dist
    cam.clip_end = 400
    return co


def render(name):
    sc = bpy.context.scene
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA' if sc.render.film_transparent else 'RGB'
    sc.render.filepath = os.path.join(OUT, name + '.png')
    os.makedirs(os.path.dirname(sc.render.filepath), exist_ok=True)
    bpy.ops.render.render(write_still=True)
    print('[candy]', name)


# --- modelling ----------------------------------------------------------------------
def finish(o, m, bevel=0.0, segments=4, subsurf=0):
    if bevel:
        b = o.modifiers.new('b', 'BEVEL')
        b.width = bevel
        b.segments = segments
        b.limit_method = 'ANGLE'
        b.angle_limit = math.radians(40)
    if subsurf:
        s = o.modifiers.new('s', 'SUBSURF')
        s.levels = s.render_levels = subsurf
    for p in o.data.polygons:
        p.use_smooth = True
    if m:
        o.data.materials.append(m)
    return o


def ball(loc, r, m, scale=(1, 1, 1), rot=(0, 0, 0), seg=64):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, segments=seg, ring_count=seg // 2, location=loc, rotation=rot)
    o = bpy.context.object
    o.scale = scale
    return finish(o, m)


def box(loc, size, m, bevel=0.04, segments=5, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    o = bpy.context.object
    o.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return finish(o, m, min(bevel, min(size) / 2.02), segments)


def cyl(loc, r, h, m, bevel=0.03, rot=(0, 0, 0), top=None, verts=96, segments=5):
    if top is None:
        bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=h, vertices=verts, location=loc, rotation=rot)
    else:
        bpy.ops.mesh.primitive_cone_add(radius1=r, radius2=top, depth=h, vertices=verts, location=loc, rotation=rot)
    return finish(bpy.context.object, m, bevel, segments)


def ring(loc, r, tube_r, m, rot=FRONT, seg=128):
    bpy.ops.mesh.primitive_torus_add(major_radius=r, minor_radius=tube_r, major_segments=seg, minor_segments=32, location=loc, rotation=rot)
    return finish(bpy.context.object, m)


def tube(points, r, m, cyclic=False, smooth=True, taper=None):
    cu = bpy.data.curves.new('tube', 'CURVE')
    cu.dimensions = '3D'
    cu.bevel_depth = r
    cu.bevel_resolution = 8
    cu.use_fill_caps = True
    s = cu.splines.new('NURBS' if smooth and len(points) > 2 else 'POLY')
    s.points.add(len(points) - 1)
    if smooth and len(points) > 2:
        s.order_u = 3
        s.use_endpoint_u = not cyclic
        s.resolution_u = 24
    for i, (p, q) in enumerate(zip(s.points, points)):
        p.co = (*q, 1)
        if taper:
            p.radius = taper[i]
    s.use_cyclic_u = cyclic
    o = bpy.data.objects.new('tube', cu)
    bpy.context.collection.objects.link(o)
    if m:
        cu.materials.append(m)
    return o


def plate(points, y, depth, m, bevel=0.03, segments=6):
    """An extruded polygon facing the camera: points (x, z), front at y."""
    n = len(points)
    if sum(points[i][0] * points[(i + 1) % n][1] - points[(i + 1) % n][0] * points[i][1] for i in range(n)) < 0:
        points = points[::-1]
    verts = [(x, y, z) for x, z in points] + [(x, y + depth, z) for x, z in points]
    faces = [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))] + [((i + 1) % n, i, i + n, (i + 1) % n + n) for i in range(n)]
    return finish(mesh(verts, faces), m, bevel, segments)


def mesh(verts, faces):
    me = bpy.data.meshes.new('mesh')
    me.from_pydata(verts, [], faces)
    me.validate()
    o = bpy.data.objects.new('mesh', me)
    bpy.context.collection.objects.link(o)
    bpy.context.view_layer.objects.active = o
    return o


def rounded(w, h, r, steps=10, cx=0, cz=0):
    pts = []
    for sx, sz, a0 in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)):
        for i in range(steps + 1):
            a = math.radians(a0 + 90 * i / steps)
            pts.append((cx + sx * (w / 2 - r) + r * math.cos(a), cz + sz * (h / 2 - r) + r * math.sin(a)))
    return pts


def lathe(loc, profile, m, steps=96, rot=(0, 0, 0), wave=None):
    """Spin (r, z) round an upright axis; `wave(angle, z)` scales the radius."""
    n = len(profile)
    verts = [((r * (w := wave(i / steps * math.tau, z) if wave else 1)) * math.cos(i / steps * math.tau), r * w * math.sin(i / steps * math.tau), z) for i in range(steps) for r, z in profile]
    faces = [(i * n + k, (i + 1) % steps * n + k, (i + 1) % steps * n + k + 1, i * n + k + 1) for i in range(steps) for k in range(n - 1)]
    o = mesh(verts, faces)
    o.location = loc
    o.rotation_euler = rot
    return finish(o, m)


def blob(objs, m, voxel=0.03, smooth=8, factor=0.5):
    """Melt meshes and curves into one soft body."""
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
    bpy.ops.object.convert(target='MESH')
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    o = bpy.context.object
    o.data.materials.clear()
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    r = o.modifiers.new('r', 'REMESH')
    r.mode = 'VOXEL'
    r.voxel_size = voxel
    r.use_smooth_shade = True
    s = o.modifiers.new('s', 'SMOOTH')
    s.factor = factor
    s.iterations = smooth
    o.data.materials.append(m)
    bpy.ops.object.convert(target='MESH')
    for p in o.data.polygons:
        p.use_smooth = True
    return o


def pillow(pts, high, m, smooth=10, rings=40):
    """A closed outline (x, z) blown up like a balloon, `high` deep at its fattest: the height is a soap film's, so it has no creases."""
    import numpy as np
    n, size = 150, 1.3
    axis = (np.arange(n) / (n - 1) - 0.5) * size
    gx, gz = np.meshgrid(axis, axis)
    inside = np.zeros((n, n), bool)
    for (x0, z0), (x1, z1) in zip(pts, pts[1:] + pts[:1]):
        if z0 != z1:
            inside ^= ((z0 > gz) != (z1 > gz)) & (gx < (x1 - x0) * (gz - z0) / (z1 - z0) + x0)
    film = np.zeros((n, n))
    for _ in range(9000):
        film[1:-1, 1:-1] = (film[:-2, 1:-1] + film[2:, 1:-1] + film[1:-1, :-2] + film[1:-1, 2:] + 1) / 4
        film *= inside
    film = np.sqrt(film / film.max())

    def height(x, z):
        u, v = ((c / size + 0.5) * (n - 1) for c in (x, z))
        a, b = min(n - 2, max(0, int(u))), min(n - 2, max(0, int(v)))
        u, v = u - a, v - b
        return (film[b, a] * (1 - u) + film[b, a + 1] * u) * (1 - v) + (film[b + 1, a] * (1 - u) + film[b + 1, a + 1] * u) * v
    cx, cz = sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts)
    count = len(pts)
    verts, faces = [], []
    for side in (-1, 1):
        for r in range(rings):
            t = 1 - (r / rings) ** 1.7
            for x, z in pts:
                px, pz = cx + (x - cx) * t, cz + (z - cz) * t
                verts.append((px, side * high * (height(px, pz) if r else 0), pz))
        verts.append((cx, side * high * height(cx, cz), cz))
    half = rings * count + 1
    for s in (0, 1):
        o = s * half
        for r in range(rings):
            for i in range(count):
                k = (i + 1) % count
                f = (o + r * count + i, o + r * count + k, o + (r + 1) * count + k, o + (r + 1) * count + i) if r < rings - 1 else (o + r * count + i, o + r * count + k, o + half - 1)
                faces.append(f[::-1] if s else f)
    o = mesh(verts, faces)
    w = o.modifiers.new('w', 'WELD')
    w.merge_threshold = 0.0005
    return blob([o], m, 0.009, smooth)


def text(s, loc, size, m, extrude=0.1, bevel=0.02, rot=FRONT, spacing=1.0, offset=0.0, res=6):
    cu = bpy.data.curves.new('text', 'FONT')
    cu.body = s
    cu.font = font()
    cu.size = size
    cu.extrude = extrude
    cu.bevel_depth = bevel
    cu.bevel_resolution = res
    cu.offset = offset
    cu.space_character = spacing
    cu.align_x = 'CENTER'
    cu.align_y = 'CENTER'
    cu.resolution_u = 12
    o = bpy.data.objects.new('text', cu)
    bpy.context.collection.objects.link(o)
    o.location = loc
    o.rotation_euler = rot
    if m:
        cu.materials.append(m)
    return o


class Group:
    """Collects everything modelled inside a `with`, so it can be moved as one."""
    def __enter__(self):
        self.before = set(bpy.data.objects)
        return self

    def __exit__(self, *_):
        self.objs = [o for o in bpy.data.objects if o not in self.before]

    def turn(self, pivot, rot=(0, 0, 0), move=(0, 0, 0), scale=1.0):
        r = Euler([math.radians(a) for a in rot]).to_matrix().to_4x4()
        p = Vector(pivot)
        m = Matrix.Translation(p + Vector(move)) @ r @ Matrix.Scale(scale, 4) @ Matrix.Translation(-p)
        for o in self.objs:
            o.matrix_world = m @ o.matrix_basis
        return self


# --- the sweets ------------------------------------------------------------------------
#: Render px a cell: twice what a big screen on a sharp display draws.
SWEET_PX = 256


def candy(c, deep):
    """One flavour of clear hard sweet: full colour where it faces you, deeper where it curves away and towards its foot."""
    m = mat(c, 0.2, coat=1.0, sss=0.12, emit=0.1, name=f'candy-{c}')
    nt = m.node_tree
    if any(n.type == 'LAYER_WEIGHT' for n in nt.nodes):
        return m
    new, link = nt.nodes.new, nt.links.new
    edge, foot, normal, both, mix = new('ShaderNodeLayerWeight'), new('ShaderNodeMapRange'), new('ShaderNodeSeparateXYZ'), new('ShaderNodeMath'), new('ShaderNodeMix')
    edge.inputs[0].default_value = 0.5
    link(new('ShaderNodeNewGeometry').outputs['Normal'], normal.inputs[0])
    foot.inputs['From Min'].default_value, foot.inputs['From Max'].default_value = 0.35, -0.9
    link(normal.outputs[2], foot.inputs[0])
    both.operation = 'ADD'
    both.use_clamp = True
    link(edge.outputs['Facing'], both.inputs[0])
    link(foot.outputs[0], both.inputs[1])
    mix.data_type = 'RGBA'
    mix.inputs[6].default_value, mix.inputs[7].default_value = linear(c), linear(deep)
    link(both.outputs[0], mix.inputs[0])
    link(mix.outputs[2], principled(m).inputs['Base Color'])
    return m


FLAVOUR = {'grape': ('#a23dfa', '#6414d2'), 'blue': ('#239fff', '#0c5ce6'), 'banana': ('#ffd01c', '#f59300'), 'green': ('#3ad13c', '#0d9a38'), 'orange': ('#ff9120', '#ea5500'), 'red': ('#ff2a48', '#c9082f'), 'scatter': ('#ff5aa8', '#dc1f80')}


def polar(r, n=120, squash=(1, 1), at=(0, 0)):
    """An outline from r(angle), angle 0 pointing up."""
    return [(at[0] + r(a) * math.sin(a) * squash[0], at[1] + r(a) * math.cos(a) * squash[1]) for a in (i / n * math.tau for i in range(n))]


def grape():
    """Three round berries grown into one."""
    m = candy(*FLAVOUR['grape'])
    return blob([ball((-0.19, 0, 0.15), 0.235, None, (1, 0.85, 1)), ball((0.19, 0, 0.15), 0.235, None, (1, 0.85, 1)), ball((0, -0.03, -0.17), 0.245, None, (1, 0.85, 1))], m, 0.009, 60)


def ring_sweet():
    o = ring((0, 0, 0), 0.258, 0.152, candy(*FLAVOUR['blue']))
    o.scale = (1, 1, 1.0)
    return o


def star():
    """A fat star with soft points."""
    pts = polar(lambda a: 0.375 + 0.085 * math.cos(5 * a) + 0.012 * math.cos(10 * a), 160)
    return pillow([(x, z - 0.015) for x, z in pts], 0.27, candy(*FLAVOUR['banana']))


def jelly():
    """A square jelly with a thumb print."""
    o = box((0, 0, 0), (0.72, 0.42, 0.72), None, 0.2, 10)
    dent = ball((0, -0.62, 0), 0.46, None)
    c = o.modifiers.new('d', 'BOOLEAN')
    c.object, c.operation = dent, 'DIFFERENCE'
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    bpy.ops.object.convert(target='MESH')
    bpy.data.objects.remove(dent)
    return blob([o], candy(*FLAVOUR['green']), 0.01, 16)


def slice_():
    """Half an orange, as jelly."""
    r, pts = 0.13, []
    arc = [(0.33 * math.cos(math.pi * i / 40), 0.42 * math.sin(math.pi * i / 40) - 0.17) for i in range(41)]
    for i, (x, z) in enumerate(arc):
        a = math.atan2(0.33 * math.sin(math.pi * i / 40), 0.42 * math.cos(math.pi * i / 40))
        pts.append((x + r * math.cos(a), z + r * math.sin(a)))
    for cx, a0 in ((-0.33, 180), (0.33, 270)):
        pts += [(cx + r * math.cos(math.radians(a0 + 90 * i / 10)), -0.17 + r * math.sin(math.radians(a0 + 90 * i / 10))) for i in range(1, 11)]
    return pillow(pts, 0.27, candy(*FLAVOUR['orange']))


def heart():
    pts = []
    for i in range(120):
        t = i / 120 * math.tau
        pts.append((16 * math.sin(t) ** 3 / 36.5, (13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t)) / 35 + 0.065))
    return pillow(pts, 0.3, candy(*FLAVOUR['red']))


def lolly():
    """The scatter: a pink and white swirl on a short fat stick."""
    m = swirl(('#ff3f97', '#fff7f4'), 5, 1.15)
    ball((0, 0, 0.09), 0.385, m, (1, 0.5, 1), seg=128)
    ring((0, 0, 0.09), 0.365, 0.055, candy(*FLAVOUR['scatter']))
    cyl((0, 0.05, -0.36), 0.052, 0.3, mat('#fffaf2', 0.25, coat=0.8), 0.045, verts=48)


#: Each with its tilt.
SWEETS = {'grape': (grape, 0), 'blue': (ring_sweet, 0), 'banana': (star, 6), 'green': (jelly, -7), 'orange': (slice_, -12), 'red': (heart, 0), 'scatter': (lolly, 10)}


def shot_symbol(name):
    reset(world=((1.0, 0.97, 1.0), 0.5))
    build, tilt = SWEETS[name]
    with Group() as g:
        build()
    g.turn((0, 0, 0), (0, tilt, 0))
    # One soft round window up on the left, a cool bounce along the lower right.
    light((-2.1, -3.0, 3.7), (0, 0, 0), 175, 1.5, (1, 0.98, 0.95), 1.05).data.shape = 'ELLIPSE'
    light((2.6, -1.4, -2.4), (0, 0, 0), 14, 2.6, (0.9, 0.95, 1), 1.2).data.shape = 'ELLIPSE'
    camera(1.12, 1.12, SWEET_PX)
    render(f'symbols/{name}')


# --- Gob --------------------------------------------------------------------------------
#: His two flavours: strawberry, and blue raspberry on a sugar rush.
SKIN = {'day': '#ff4fa0', 'rush': '#1fb2f5'}
#: The board he frames: a cell is this wide for 1 high. The opening round it: centre x, centre z, width, height, corner.
CELL_W = 1.18
MOUTH = (0, 3.5, 7 * CELL_W + 0.16, 7.16, 0.55)
EYE = (0.96, 7.66, 0.74)
#: The body's window: x −5.4..5.4, z −0.9..8.9.
GOB_W, GOB_H, GOB_CZ, GOB_PX = 10.8, 9.8, 4.0, 170


def skin(mood):
    return mat(SKIN[mood], 0.2, coat=1.0, sss=0.55, trans=0.12, emit=0.1, name='skin')


def gob(mood):
    """A slim rim of gummy round the board with two bumps for his eyes, and nothing else on it."""
    w, h, r = MOUTH[2:]
    parts = [plate(rounded(w + 0.98, h + 0.98, 0.98, 14, MOUTH[0], MOUTH[1]), -0.3, 1.0, None, 0.32, 8)]
    parts += [ball((d * EYE[0], 0.3, EYE[1] - 0.04), 0.87, None, (1.02, 0.72, 1.0)) for d in (-1, 1)]
    o = blob(parts, None, 0.05, 22)
    hole = plate(rounded(w, h, r, 12, MOUTH[0], MOUTH[1]), -4, 8, None, 0)
    cut = o.modifiers.new('c', 'BOOLEAN')
    cut.operation = 'DIFFERENCE'
    cut.object = hole
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    bpy.ops.object.modifier_apply(modifier='c')
    bpy.data.objects.remove(hole)
    lip = tube([(x, -0.36, z) for x, z in rounded(w + 0.36, h + 0.36, r + 0.16, 14, MOUTH[0], MOUTH[1])], 0.23, None, cyclic=True, smooth=False)
    blob([o, lip], skin(mood), 0.04, 16)


def gob_light(mood):
    night = mood == 'rush'
    sc = bpy.context.scene
    bg = next(n for n in sc.world.node_tree.nodes if n.type == 'BACKGROUND')
    if night:
        bg.inputs[0].default_value = (0.62, 0.5, 1, 1)
    key, rim = ((1, 0.97, 0.9), (1, 0.86, 0.5)) if not night else ((0.92, 0.9, 1), (1, 0.3, 0.9))
    light((-7, -12, 15), (0, 0, 4.5), 2300, 6, key)
    light((-4, -13, 11), (0, 0, 7), 260, 1.6, (1, 1, 1), 2.4)
    light((12, -5, 6), (0, 0, 4), 900, 3, (1, 0.72, 0.8) if not night else (0.4, 1, 0.9), 9)
    light((5, 11, 13), (0, 0, 5), 5200, 6, rim)
    light((-12, 6, 5), (0, 0, 4), 2400, 5, rim)
    light((0, -9, -8), (0, 0, 3), 420, 9, (1, 0.6, 0.8) if not night else (0.7, 0.4, 1))


def lid(mood, level):
    """An eyelid: the ball's upper part, down to `level` (−1 closed, 1 open); 'happy' comes from below."""
    x, r = 0, EYE[2]
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r * 1.07, segments=96, ring_count=64)
    o = bpy.context.object
    o.scale = (1, 0.72, 1)
    bm = bmesh.new()
    bm.from_mesh(o.data)
    up = 1
    if level == 'happy':
        up, level = -1, -0.12
    for co, no in (((0, 0, r * level), (0, -0.3 if level > -0.9 else 0, -up)), ((0, 0.02, 0), (0, 1, 0))):
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=co, plane_no=no, clear_outer=True)
    bm.to_mesh(o.data)
    bm.free()
    finish(o, skin(mood))
    t = o.modifiers.new('t', 'SOLIDIFY')
    t.thickness = 0.1
    t.offset = 1
    b = o.modifiers.new('b', 'BEVEL')
    b.width = 0.05
    b.segments = 4
    b.limit_method = 'ANGLE'


LIDS = {'open': 0.62, 'calm': 0.3, 'half': -0.02, 'closed': -0.96, 'happy': 'happy'}


def eyeball():
    ball((0, 0, 0), EYE[2], mat('#fffdf6', 0.08, coat=1.0, sss=0.15, emit=0.12), (1, 0.7, 1), seg=96)


def iris(kind):
    if kind == 'day':
        disc = [(0.43, '#16314f'), (0.39, '#17a7c9'), (0.25, '#0d1626')]
        for i, (r, c) in enumerate(disc):
            cyl((0, -0.01 * i, 0), r, 0.02, mat(c, 0.25, coat=1), 0.005, FRONT)
        ball((-0.13, -0.05, 0.16), 0.1, mat('#ffffff', 0.2, emit=1), (1, 0.3, 1))
        ball((0.14, -0.05, -0.15), 0.05, mat('#ffffff', 0.2, emit=1), (1, 0.3, 1))
    elif kind == 'heart':
        with Group() as g:
            heart()
        g.turn((0, 0, 0), (0, 0, 0), (0, 0, 0), 1.05)
    else:
        m = swirl(('#ff1585', '#fff6ea'), 2, 2.1, rough=0.2)
        ball((0, 0, 0), 0.62, m, (1, 0.3, 1))


ARM_W, ARM_H = 4.2, 4.4


def arm(mood, side):
    """One arm from the shoulder at the origin. `left` holds a stick upright in its fist, `right` offers an open palm."""
    if side == 'left':
        path = [(0.5, 0.2, 0.2), (-0.5, 0.0, -0.25), (-1.25, -0.25, -0.75), (-1.55, -0.45, -0.05), (-1.6, -0.55, 0.45)]
        parts = [tube(path, 0.4, None, taper=[1.15, 1.0, 0.9, 0.82, 0.8])]
        parts.append(ball((-1.6, -0.55, 0.62), 0.5, None, (1.05, 0.95, 0.9)))
        for i in range(3):
            parts.append(ball((-1.62, -1.0, 0.36 + i * 0.27), 0.2, None, (1.7, 0.9, 0.72)))
        parts.append(ball((-1.25, -0.95, 0.9), 0.19, None, (0.9, 0.9, 1.3)))
    else:
        path = [(-0.5, 0.2, 0.2), (0.4, 0.0, -0.2), (1.0, -0.25, -0.75), (1.55, -0.4, -0.85), (1.9, -0.5, -0.72)]
        parts = [tube(path, 0.4, None, taper=[1.15, 1.0, 0.92, 0.88, 0.9])]
        parts.append(ball((1.95, -0.5, -0.66), 0.55, None, (1.25, 1.0, 0.6)))
        for i, x in enumerate((1.45, 1.85, 2.25)):
            parts.append(ball((x, -1.05, -0.5), 0.2, None, (0.9, 0.8, 1.2)))
        parts.append(ball((2.6, -0.5, -0.38), 0.2, None, (0.8, 0.9, 1.35), (0, 0.4, 0)))
    blob(parts, skin(mood), 0.045, 14)


def tooth(kind):
    w, h = {'a': (0.8, 0.46), 'b': (0.66, 0.38), 'c': (0.52, 0.3)}[kind]
    box((0, 0, 0), (w, 0.4, h + 0.2), mat('#fffaf0', 0.3, coat=0.5, sss=0.3), 0.16, 8)


GOB = {
    **{f'body-{m}': (lambda m=m: (gob(m), gob_light(m)), (GOB_W, GOB_H, GOB_CZ, GOB_PX)) for m in SKIN},
    **{f'arm-{side}-{m}': (lambda m=m, side=side: (arm(m, side), studio(1.7, 1.25, night=m == 'rush')), (ARM_W, ARM_H, 0, GOB_PX, -1.0 if side == 'left' else 1.0)) for m in SKIN for side in ('left', 'right')},
    **{f'lid-{level}-{m}': (lambda m=m, level=level: (lid(m, LIDS[level]), studio(1.1, 0.9, night=m == 'rush')), (1.8, 1.8, 0, 200)) for m in SKIN for level in LIDS},
    'eyeball': (lambda: (eyeball(), studio(1.1, 0.7)), (1.8, 1.8, 0, 200)),
    **{f'iris-{k}': (lambda k=k: (iris(k), studio(0.8, 0.6)), (1.4, 1.4, 0, 200)) for k in ('day', 'heart', 'spiral')},
    **{f'tooth-{k}': (lambda k=k: (tooth(k), studio(0.8, 0.75)), (1, 0.8, 0, 150)) for k in 'abc'}
}


def shot_gob(name):
    build, (w, h, cz, px, *cx) = GOB[name]
    reset(world=((1.0, 0.9, 0.93), 0.5))
    build()
    camera(w, h, px, center=(cx[0] if cx else 0, cz))
    render(f'gob/{name}')


# --- what a pop leaves behind ----------------------------------------------------------------------
def bit(symbol, seed):
    rng = random.Random(f'{symbol}{seed}')
    bm = bmesh.new()
    for _ in range(9):
        bm.verts.new((rng.uniform(-0.16, 0.16), rng.uniform(-0.12, 0.12), rng.uniform(-0.16, 0.16)))
    bmesh.ops.convex_hull(bm, input=bm.verts)
    me = bpy.data.meshes.new('bit')
    bm.to_mesh(me)
    o = bpy.data.objects.new('bit', me)
    bpy.context.collection.objects.link(o)
    bpy.context.view_layer.objects.active = o
    blob([o], candy(*FLAVOUR[symbol]), 0.012, 5)


# --- props -----------------------------------------------------------------------------------------
JAR = (1.12, 2.5)


def jar_shape(r, h, t=0.0):
    pts = [(0, t), (r * 0.7 - t, t)]
    pts += [(r * 0.7 - t + r * 0.3 * math.sin(a * math.pi / 16), t + r * 0.3 * (1 - math.cos(a * math.pi / 16))) for a in range(1, 9)]
    pts += [(r * (0.87 + 0.13 * math.cos(a * math.pi / 10)) - t, h * (0.66 + 0.024 * a)) for a in range(11)]
    return [*pts, (r * 0.74 - t, h)]


def glass():
    m = bpy.data.materials.new('glass')
    m.use_nodes = True
    nt = m.node_tree
    out = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL')
    new, link = nt.nodes.new, nt.links.new
    clear, gloss, film, fres, a, b = new('ShaderNodeBsdfTransparent'), new('ShaderNodeBsdfGlossy'), new('ShaderNodeEmission'), new('ShaderNodeLayerWeight'), new('ShaderNodeMixShader'), new('ShaderNodeMixShader')
    gloss.inputs['Roughness'].default_value = 0.05
    film.inputs[0].default_value = linear('#dff6ff')
    fres.inputs[0].default_value = 0.32
    ramp = new('ShaderNodeMapRange')
    ramp.inputs['To Min'].default_value, ramp.inputs['To Max'].default_value = 0.05, 0.85
    link(fres.outputs['Facing'], ramp.inputs[0])
    link(ramp.outputs[0], a.inputs[0])
    link(clear.outputs[0], a.inputs[1])
    link(film.outputs[0], a.inputs[2])
    b.inputs[0].default_value = 0.07
    link(a.outputs[0], b.inputs[1])
    link(gloss.outputs[0], b.inputs[2])
    link(b.outputs[0], out.inputs['Surface'])
    return m


def jar():
    r, h = JAR
    lathe((0, 0, 0), jar_shape(r, h), glass(), 128)
    ring((0, 0, h - 0.02), r * 0.76, 0.06, glass(), (0, 0, 0))


def jar_lid():
    r, h = JAR
    pink = hard('#ff2f86')
    lathe((0, 0, h - 0.02), [(0, 0), (r * 0.84, 0), (r * 0.88, 0.06), (r * 0.88, 0.2), (r * 0.8, 0.27), (r * 0.5, 0.4), (0.12, 0.45), (0, 0.45)], pink, 128)
    ring((0, 0, h + 0.09), r * 0.88, 0.05, white(), (0, 0, 0))
    ball((0, 0, h + 0.6), 0.23, swirl(('#ff2f86', '#fff6ea'), 4, 1.5), seg=64)


def jar_fill():
    """The gold in the jar: a tall heap of honey drops the client lifts behind the glass."""
    rng = random.Random(5)
    honey = [candy('#ffbf2e', '#e87a00'), candy('#ffd564', '#f09a10'), candy('#ffab1f', '#d96400')]
    for layer in range(11):
        for i in range(8):
            x = (i - 3.5) * 0.33 + (0.16 if layer % 2 else 0) + rng.uniform(-0.03, 0.03)
            ball((x, rng.uniform(-0.08, 0.08), layer * 0.25 + rng.uniform(-0.03, 0.03)), 0.185, honey[rng.randrange(3)], seg=48)


def label():
    """The jar's label: a biscuit with icing the number sits on."""
    biscuit = mat('#d98a3d', 0.6, sss=0.2)
    pts = rounded(2.3, 0.86, 0.3, 10)
    plate([(x + 0.025 * math.sin(i * 1.7), z + 0.025 * math.cos(i * 1.7)) for i, (x, z) in enumerate(pts)], 0, 0.2, biscuit, 0.08)
    plate(rounded(2.08, 0.66, 0.26, 10), -0.05, 0.12, mat('#4a1206', 0.2, coat=1), 0.06)


def bow(y=-0.3, z=-1.14, k=1.0):
    ribbon = candy('#ffd01c', '#f59300')
    for d in (-1, 1):
        ball((d * 0.27 * k, y, z), 0.25 * k, ribbon, (1.1, 0.5, 0.78), (0, d * -0.4, 0))
        ball((d * 0.17 * k, y + 0.03, z - 0.26 * k), 0.16 * k, ribbon, (0.62, 0.45, 1.25), (0, d * 0.45, 0))
    ball((0, y - 0.07, z), 0.12 * k, ribbon, (1, 0.8, 1.1))


def cookie():
    """The free-spin sign: a swirl lollipop with a dark sweet in its middle for the number, and a bow."""
    ball((0, 0.05, 0), 1.0, swirl(('#ff3f97', '#fff7f4', '#ffb3d6', '#fff7f4'), 6, 0.9), (1, 0.3, 1), seg=128)
    ring((0, 0.03, 0), 0.99, 0.085, candy(*FLAVOUR['scatter']))
    ball((0, -0.17, 0), 0.6, candy('#7a2fc4', '#43108a'), (1, 0.3, 1), seg=96)
    ring((0, -0.2, 0), 0.6, 0.05, mat('#fff7f4', 0.2, coat=1.0, sss=0.2))
    cyl((0, 0.13, -1.5), 0.085, 1.2, white(), 0.03)
    bow()


def big_lolly():
    with Group() as g:
        lolly()
    g.turn((0, 0, 0), (0, 0, 0), (0, 0, -0.17), 1.9)
    cyl((0, 0.12, -1.5), 0.085, 1.2, white(), 0.03)
    bow()


PROPS = {'label': (label, (2.5, 1.1, 0), 1.2), 'cookie': (cookie, (2.3, 3.5, -0.55), 1.3), 'lolly': (big_lolly, (2.3, 3.5, -0.55), 1.3), 'jar': (jar, (2.6, 2.9, 1.3), 1.4), 'jar-lid': (jar_lid, (2.6, 1.2, 2.95), 1.4), 'jar-fill': (jar_fill, (2.5, 3.0, 1.3), 1.4)}


def shot_prop(name):
    build, (w, h, cz), k = PROPS[name]
    reset(world=((1.0, 0.92, 0.95), 0.6))
    build()
    studio(k, 0.8, at=(0, 0, cz))
    camera(w, h, 170, center=(0, cz))
    render(f'props/{name}')


# --- lettering -------------------------------------------------------------------------------------
HOT = ('#ff2f86', '#ff7414', '#ffcf1a', '#2fd11a', '#1fa8ff', '#9a3dff')
#: Text lines, colours, edge.
LETTERS = {
    'yum': (('Yum!',), HOT[2:3], '#7a2a00'), 'tasty': (('Tasty!',), HOT[1:2], '#7a1400'), 'juicy': (('Juicy!',), HOT[3:4], '#0a4a18'),
    'sweet': (('Sweet!',), HOT[4:5], '#0a2a7a'), 'madness': (('Madness!',), HOT, '#4a0a5a'),
    'big': (('BIG', 'WIN'), HOT[2:3], '#8a2a00'), 'mega': (('MEGA', 'WIN'), HOT[0:1], '#5a0a4a'), 'epic': (('EPIC', 'WIN'), HOT[5:6], '#2a0a6a'),
    'legend': (('LEGENDARY',), HOT, '#4a0a5a'), 'max': (('MAX WIN',), HOT, '#4a0a5a'), 'total': (('TOTAL WIN',), HOT[2:3], '#8a2a00'), 'rush': (('SUGAR', 'RUSH'), HOT, '#4a0a5a')
}


def word(lines, colors, size=1.0, wonky=5, gap=0.86):
    rng = random.Random(''.join(lines))
    n = 0
    for row, line in enumerate(lines):
        at = 0
        objs = []
        for ch in line:
            if ch == ' ':
                at += size * 0.36
                continue
            m = hard(colors[n % len(colors)])
            n += 1
            o = text(ch, (0, 0, 0), size, m, 0.1 * size, 0.055 * size, offset=-0.042 * size)
            bpy.context.view_layer.update()
            w = o.dimensions.x
            objs.append((o, at + w / 2))
            at += w - 0.02 * size
        for i, (o, x) in enumerate(objs):
            o.location = (x - at / 2, -0.02 * i, ((len(lines) - 1) / 2 - row) * size * gap + (0.035 * size * (-1) ** i if wonky else 0))
            o.rotation_euler = (math.pi / 2, math.radians(rng.uniform(-wonky, wonky)), 0)


def letters_size(lines, size=1.0):
    return max(len(l) for l in lines) * size * 0.74 + 0.6, len(lines) * size * 0.9 + 0.5


def shot_letters(name):
    lines, colors, _ = LETTERS[name]
    reset(world=((1.0, 0.92, 0.95), 0.6))
    word(lines, colors)
    w, h = letters_size(lines)
    studio(1.6, 0.62)
    camera(w, h, 170)
    render(f'letters/{name}')


def logo():
    word(('CANDY',), (HOT[0], HOT[2], HOT[4], HOT[3], HOT[1]), 1.0, 7)
    with Group() as g:
        word(('MADNESS',), (HOT[5], HOT[0], HOT[1], HOT[2], HOT[3], HOT[4], HOT[0]), 0.86, 9)
    g.turn((0, 0, 0), (0, -2, 0), (0.05, -0.1, -0.86))


def shot_logo():
    reset(world=((1.0, 0.92, 0.95), 0.6))
    logo()
    studio(1.7, 0.6, at=(0, 0, -0.4))
    camera(5.2, 2.6, 190, center=(0, -0.42))
    render('letters/logo')


DIGITS = {**{str(i): str(i) for i in range(10)}, 'dot': '.', 'comma': ',', 'k': 'K', 'm': 'm', 'b': 'B', 'x': '×', 'plus': '+'}


def shot_digit(name):
    reset(world=((1.0, 0.92, 0.95), 0.6))
    m = mat('#ffffff', 0.14, coat=1.0, sss=0.2, emit=0.06, name='digit')
    nt = m.node_tree
    co, sep, rng, ramp = (nt.nodes.new(f'ShaderNode{k}') for k in ('TexCoord', 'SeparateXYZ', 'MapRange', 'ValToRGB'))
    nt.links.new(co.outputs['Object'], sep.inputs[0])
    rng.inputs['From Min'].default_value, rng.inputs['From Max'].default_value = -0.4, 0.4
    nt.links.new(sep.outputs[1], rng.inputs[0])
    nt.links.new(rng.outputs[0], ramp.inputs[0])
    e = ramp.color_ramp.elements
    e[0].color, e[1].color = linear('#ff9d00'), linear('#fff3a8')
    e.new(0.5).color = linear('#ffd21f')
    nt.links.new(ramp.outputs[0], principled(m).inputs['Base Color'])
    text(DIGITS[name], (0, 0, 0), 1.0, m, 0.09, 0.05, offset=-0.04)
    studio(1.0, 0.62)
    camera(1.3, 1.3, 150)
    render(f'digits/{name}')


# --- the counter's parts ----------------------------------------------------------------------------
def drip():
    """Vanilla icing over the counter's edge, 6 units that repeat."""
    w = 6.0
    ice = mat('#fff3dc', 0.22, coat=0.9, sss=0.4)
    drops = [(0.2, 0.55), (0.95, 0.24), (1.6, 0.72), (2.3, 0.35), (3.05, 0.6), (3.7, 0.2), (4.35, 0.8), (5.1, 0.42), (5.65, 0.26)]
    parts = [box((0, 0, 0.35), (w * 3, 0.55, 0.5), None, 0.2)]
    for copy in (-1, 0, 1):
        for x, d in drops:
            parts.append(tube([(copy * w + x - w / 2, -0.12, 0.3), (copy * w + x - w / 2, -0.16, 0.1 - d * 0.5), (copy * w + x - w / 2, -0.12, 0.05 - d)], 0.17, None, taper=[1.5, 0.95, 1.12], smooth=False))
            parts.append(ball((copy * w + x - w / 2, -0.12, 0.05 - d), 0.2, None))
    blob(parts, ice, 0.035, 16)
    rng = random.Random(7)
    for i in range(46):
        x, z = rng.uniform(-w / 2, w / 2), rng.uniform(0.14, 0.52)
        q = (0, rng.uniform(0, 3.14), 0)
        for copy in (-1, 0, 1):
            cyl((x + copy * w, -0.3, z), 0.026, 0.13, mat(HOT[i % 6], 0.25, coat=1), 0.025, q, verts=16)


def knob(c, face):
    cyl((0, 0.06, 0), 0.5, 0.2, hard(face), 0.09, FRONT)
    ring((0, -0.03, 0), 0.43, 0.055, hard(c))
    ball((0, 0.02, 0), 0.4, hard(c), (1, 0.32, 1))


def mint():
    """The spin button: a giant peppermint."""
    m = swirl(('#ff1f6e', '#fff8ee'), 7, 0.62)
    ball((0, 0, 0), 1.0, m, (1, 0.34, 1), seg=128)


def mint_cap():
    cyl((0, 0, 0), 0.52, 0.2, mat('#fff8ee', 0.14, coat=1, sss=0.2), 0.09, FRONT)
    ring((0, -0.08, 0), 0.45, 0.035, hard('#ff1f6e'))


def pill(c):
    plate(rounded(2.4, 0.9, 0.44, 14), 0, 0.8, hard(c), 0.36, 12)


UI = {
    'drip': (drip, (6, 1.7, -0.1), 100), 'knob': (lambda: knob('#19c3e6', '#0a86b8'), (1.1, 1.1, 0), 110), 'knob-on': (lambda: knob('#ff2f86', '#b80a5a'), (1.1, 1.1, 0), 110),
    'mint': (mint, (2.1, 2.1, 0), 130), 'mint-cap': (mint_cap, (1.2, 1.2, 0), 130), 'pill': (lambda: pill('#ff2f86'), (2.5, 1.0, 0), 100), 'pill-green': (lambda: pill('#2cc51c'), (2.5, 1.0, 0), 100), 'pill-pale': (lambda: pill('#ffe9c4'), (2.5, 1.0, 0), 100)
}


def shot_ui(name):
    build, (w, h, cz), px = UI[name]
    reset(world=((1.0, 0.94, 0.96), 0.7))
    build()
    if name == 'drip':
        light((-6, -7, 14), (0, 0, 0), 1050, 5, (1, 0.97, 0.92), 3)
        light((0, -8, -8), (0, 0, 0), 60, 12, (1, 0.7, 0.75), 3)
    else:
        studio(1.0 if w > 2 else 0.7, 0.62)
    camera(w, h, px, center=(0, cz))
    render(f'ui/{name}')


# --- the sky ---------------------------------------------------------------------------------------------
#: By day and at dusk: the sky from top to horizon, the haze over the land, and its hills from far to near.
SKIES = {
    'day': (['#79c4f4', '#b5dff9', '#e4f1fb', '#ffeaf2'], '#e9f1fb', ['#bfe3f2', '#ffd3e4', '#c9efdc', '#ffdce9']),
    'rush': (['#5b54b8', '#8d72d0', '#d695cf', '#ffc0b4'], '#cf9ad0', ['#8f7fd0', '#c48bd0', '#9a86d6', '#d99acb'])
}


def shot_land(name):
    """Soft ice-cream hills and clouds; the pack blurs them and lays the haze over them."""
    night = name == 'rush'
    reset(world=((1, 1, 1), 0.8), samples=48)
    far, mid, green, near = [mat(c, 0.8) for c in SKIES[name][2]]
    puff = mat('#ffffff' if not night else '#ffd9e6', 0.95)
    for m, hills in ((far, ((-8.2, -2.3, 2.6), (-3.8, -2.9, 2.2), (4.4, -3.0, 2.3), (8.6, -2.4, 2.8))), (mid, ((-6.4, -4.6, 3.3), (7.0, -4.8, 3.4), (0.6, -5.3, 3.2))), (green, ((-9.4, -6.0, 3.4), (3.0, -7.0, 3.6), (10, -6.2, 3.4))), (near, ((-3.4, -8.4, 4.0), (8.0, -8.7, 4.1)))):
        for x, z, r in hills:
            ball((x, {far: 6, mid: 4, green: 2, near: 0}[m], z), r, m, (1.35, 0.7, 1))
    for x, z, k in ((-7.4, 2.9, 1.0), (7.9, 3.5, 1.1), (-9.6, 0.7, 0.7), (9.9, 0.9, 0.75), (1.2, 4.6, 0.8)):
        rng = random.Random(round(x * 10))
        for i in range(7):
            t = i / 3 - 1
            ball((x + t * 1.5 * k, 9, z + rng.uniform(0, 0.2) * k), (0.72 - 0.42 * t * t) * k * rng.uniform(0.9, 1.1), puff)
    light((-9, -14, 16), (0, 0, 0), 2600, 9, (1, 0.97, 0.92) if not night else (1, 0.8, 0.85))
    camera(19.2, 10.8, 100)
    render(f'world/{name}')


def blur(a, r):
    """Three box blurs: as good as a Gaussian. `a` is premultiplied."""
    import numpy as np
    for axis in (0, 1) * 3:
        pad = [(0, 0)] * 3
        pad[axis] = (r + 1, r)
        c = np.cumsum(np.pad(a, pad, mode='edge'), axis=axis, dtype=np.float64)
        n = a.shape[axis]
        a = (np.take(c, range(2 * r + 1, 2 * r + 1 + n), axis=axis) - np.take(c, range(0, n), axis=axis)) / (2 * r + 1)
    return a.astype(np.float32)


def sky(name):
    """A background that keeps its mouth shut: low in contrast, soft, no edges."""
    import numpy as np
    stops, haze, _ = SKIES[name]
    a = load(f'world/{name}')
    h, w = a.shape[:2]
    at = np.linspace(0, 1, h) ** 0.85
    back = np.stack([np.interp(at, np.linspace(0, 1, len(stops)), [linear_to_srgb(c)[i] for c in stops]) for i in range(3)], axis=1)[:, None, :]
    alpha = a[..., 3:]
    out = back * (1 - alpha) + (a[..., :3] * 0.55 + np.array(linear_to_srgb(haze)) * 0.45) * alpha
    return np.concatenate([blur(out.astype(np.float32), 9), np.ones((h, w, 1), np.float32)], axis=2)


def grounded(a, pad=22, r=7, drop=(7, 11), dark=0.42):
    """A sweet with its soft shadow down and to the right."""
    import numpy as np
    a = np.pad(a, ((pad, pad), (pad, pad), (0, 0)))
    shade = np.roll(blur(a[..., 3:], r), (drop[1], drop[0]), (0, 1))
    back = np.zeros_like(a)
    back[..., :3] = linear_to_srgb('#4b3a8c')
    back[..., 3:] = shade * dark
    return over(back, a)


# --- packing -------------------------------------------------------------------------------
PUBLIC = os.path.join(ROOT, 'public', 'slots', 'candymadness')
ATLAS_JSON = os.path.join(ROOT, 'app', 'utils', 'slots', 'candymadness-atlas.json')


def load(name):
    """A raw render as a top-down float RGBA array."""
    import numpy as np
    img = bpy.data.images.load(os.path.join(OUT, name + '.png'))
    w, h = img.size
    a = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(a)
    bpy.data.images.remove(img)
    return a.reshape(h, w, 4)[::-1].copy()


def save(a, path, quality=86):
    import numpy as np
    h, w = a.shape[:2]
    img = bpy.data.images.new('out', w, h, alpha=True)
    img.pixels.foreach_set(np.ascontiguousarray(a[::-1]).astype(np.float32).ravel())
    img.file_format = 'WEBP'
    os.makedirs(os.path.dirname(path), exist_ok=True)
    img.filepath_raw = path
    img.save(quality=quality)
    bpy.data.images.remove(img)
    print(f'[candy] {os.path.relpath(path, ROOT)} {w}x{h} {os.path.getsize(path) // 1024} KB')


def shrink(a, k):
    """Scale down by k < 1 (premultiplied bilinear over a box blur)."""
    import numpy as np
    h, w = a.shape[:2]
    p = a.copy()
    p[..., :3] *= p[..., 3:]
    nh, nw = max(1, round(h * k)), max(1, round(w * k))
    n = 4
    ys = np.clip(((np.arange(nh * n) + 0.5) / n / k - 0.5), 0, h - 1)
    xs = np.clip(((np.arange(nw * n) + 0.5) / n / k - 0.5), 0, w - 1)
    y0, x0 = np.floor(ys).astype(int), np.floor(xs).astype(int)
    y1, x1 = np.minimum(y0 + 1, h - 1), np.minimum(x0 + 1, w - 1)
    fy, fx = (ys - y0)[:, None, None].astype(np.float32), (xs - x0)[None, :, None].astype(np.float32)
    big = (p[y0][:, x0] * (1 - fy) + p[y1][:, x0] * fy) * (1 - fx) + (p[y0][:, x1] * (1 - fy) + p[y1][:, x1] * fy) * fx
    out = big.reshape(nh, n, nw, n, 4).mean(axis=(1, 3))
    out[..., :3] /= np.maximum(out[..., 3:], 1e-4)
    return out


def outline(a, color, r, drop):
    """A rounded edge behind lettering, `drop` px deeper at the bottom."""
    import numpy as np
    pad = r + drop + 4
    a = np.pad(a, ((pad, pad), (pad, pad), (0, 0)))
    alpha = a[..., 3]
    grown = alpha.copy()
    for q in range(40):
        t = q / 40 * math.tau
        dx, dy = round(math.cos(t) * r), round(math.sin(t) * r)
        grown = np.maximum(grown, np.roll(alpha, (dy, dx), (0, 1)))
    deep = grown.copy()
    for d in range(1, drop + 1):
        deep = np.maximum(deep, np.roll(grown, d, 0))
    base = np.array(linear_to_srgb(color), dtype=np.float32)
    back = np.zeros_like(a)
    back[..., :3] = base * (0.62 + 0.38 * grown[..., None])
    back[..., 3] = deep
    return over(back, a)


def linear_to_srgb(c):
    c = c.lstrip('#')
    return [int(c[i:i + 2], 16) / 255 for i in (0, 2, 4)]


def over(back, front):
    import numpy as np
    fa, ba = front[..., 3:], back[..., 3:]
    out = np.zeros_like(front)
    alpha = fa + ba * (1 - fa)
    out[..., :3] = (front[..., :3] * fa + back[..., :3] * ba * (1 - fa)) / np.maximum(alpha, 1e-4)
    out[..., 3:] = alpha
    return out


def atlas(name, sprites, quality=86, width=2048, whole=()):
    """Trim (but for `whole` ones: the client bends those) and shelf-pack sprites {key: array}; returns {key: [x, y, w, h, trim x, trim y, full w, full h]}."""
    import numpy as np
    cut = []
    for key, a in sprites.items():
        ys, xs = np.where(a[..., 3] > 0.01)
        x0, x1, y0, y1 = (0, a.shape[1], 0, a.shape[0]) if key in whole else (xs.min(), xs.max() + 1, ys.min(), ys.max() + 1)
        cut.append((key, a[y0:y1, x0:x1], x0, y0, a.shape[1], a.shape[0]))
    cut.sort(key=lambda c: -c[1].shape[0])
    x = y = shelf = 0
    spots = {}
    for key, a, *_ in cut:
        h, w = a.shape[:2]
        if x + w + 4 > width:
            x, y, shelf = 0, y + shelf + 4, 0
        spots[key] = (x + 2, y + 2)
        x += w + 4
        shelf = max(shelf, h)
    sheet = np.zeros((y + shelf + 4, width, 4), dtype=np.float32)
    frames = {}
    for key, a, tx, ty, fw, fh in cut:
        px, py = spots[key]
        h, w = a.shape[:2]
        sheet[py:py + h, px:px + w] = a
        frames[key] = [int(v) for v in (px, py, w, h, tx, ty, fw, fh)]
    save(sheet, os.path.join(PUBLIC, name + '.webp'), quality)
    return frames


def cover():
    """The lobby's picture, 1920 × 1080, put together from the renders: Gob with his mouth full, and one sweet awake."""
    import numpy as np
    w, h, u = 1920, 1080, 205
    out = sky('day')

    def paste(a, x, y, k=1.0):
        a = shrink(a, k)
        ah, aw = a.shape[:2]
        x0, y0 = round(x - aw / 2), round(y - ah / 2)
        cx0, cy0, cx1, cy1 = max(0, x0), max(0, y0), min(w, x0 + aw), min(h, y0 + ah)
        if cx1 > cx0 and cy1 > cy0:
            out[cy0:cy1, cx0:cx1] = over(out[cy0:cy1, cx0:cx1], a[cy0 - y0:cy1 - y0, cx0 - x0:cx1 - x0])

    def at(x, z):
        """From his units: his right side and his chin run out of the picture."""
        return 1425 + x * u, 330 + (7 - z) * u

    def eye(x, y, size, look):
        paste(load('gob/eyeball'), x, y, size)
        paste(load('gob/iris-day'), x + look[0] * size * 200, y + look[1] * size * 200, size)
    x0, y0 = (round(v) for v in at(-3.5 * CELL_W, 7))
    x1 = round(at(3.5 * CELL_W, 7)[0])
    pane = np.ones((h - y0, min(w, x1) - x0, 4), np.float32)
    pane[..., :3] = linear_to_srgb('#eef6fe')
    out[y0:, x0:x1] = out[y0:, x0:x1] * 0.1 + pane * 0.9
    rows = ('orange blue red banana green grape orange', 'grape banana green scatter grape red blue', 'red orange blue grape banana green red', 'banana green red orange blue banana grape', 'blue grape banana green red blue green', 'green red orange blue grape orange banana')
    for r, row in enumerate(rows):
        for c, name in enumerate(row.split()):
            x, y = at((c - 3) * CELL_W, 6.5 - r)
            paste(grounded(load(f'symbols/{name}')), x, y, u / 256 * 0.9)
            if name == 'scatter':
                for d in (-1, 1):
                    eye(x + d * u * 0.13, y - u * 0.09, u / 200 * 0.18, (0, -0.16))
    paste(load('gob/body-day'), *at(0, GOB_CZ), u / GOB_PX)
    for d in (-1, 1):
        x, y = at(d * EYE[0], EYE[1])
        eye(x, y, u / 200, (0, 0.22))
        paste(load('gob/lid-open-day'), x, y, u / 200)
    paste(outline(outline(load('letters/logo'), '#ffffff', 9, 0), '#7a0a5a', 13, 16), 316, 560, 0.72)
    return out


def pack(only=()):
    import hashlib
    import numpy as np
    os.makedirs(PUBLIC, exist_ok=True)
    data = json.load(open(ATLAS_JSON)) if os.path.exists(ATLAS_JSON) else {}

    def want(n):
        return not only or n in only
    if want('sweets'):
        sprites = {n: grounded(load(f'symbols/{n}')) for n in SYMBOLS}
        sprites.update({f'bit-{n}-{i}': load(f'bits/{n}-{i}') for n in SYMBOLS for i in range(3)})
        data['sweets'] = atlas('sweets', sprites, 92)
    for mood in SKIN:
        if want(f'gob-{mood}'):
            sprites = {n: load(f'gob/{n}-{mood}') for n in ('body', 'arm-left', 'arm-right', *(f'lid-{k}' for k in LIDS))}
            data[f'gob-{mood}'] = {f'{k}-{mood}': v for k, v in atlas(f'gob-{mood}', sprites, 88, whole=('body',)).items()}
    if want('props'):
        sprites = {n: load(f'props/{n}') for n in PROPS}
        sprites.update({n: load(f'gob/{n}') for n in ('eyeball', 'iris-day', 'iris-heart', 'iris-spiral', 'tooth-a', 'tooth-b', 'tooth-c')})
        data['props'] = atlas('props', sprites, 90)
    if want('letters'):
        sprites = {f't-{n}': outline(outline(shrink(load(f'letters/{n}'), 0.72), '#ffffff', 5, 0), LETTERS[n][2], 7, 8) for n in LETTERS}
        sprites['logo'] = outline(outline(shrink(load('letters/logo'), 0.8), '#ffffff', 6, 0), '#7a0a5a', 8, 10)
        for n in DIGITS:
            sprites[f'digit-{n}'] = outline(shrink(load(f'digits/{n}'), 0.72), '#7a1a3a', 6, 4)
        data['letters'] = atlas('letters', sprites, 84)
    if want('ui'):
        for n in UI:
            save(load(f'ui/{n}'), os.path.join(PUBLIC, f'{n}.webp'), 86)
    if want('world'):
        for n in ('day', 'rush'):
            save(sky(n), os.path.join(PUBLIC, f'sky-{n}.webp'), 90)
    if want('cover'):
        save(shrink(cover(), 0.5), os.path.join(ROOT, 'public', 'images', 'games', 'candymadness.webp'), 90)
    digest = hashlib.sha1()
    for n in sorted(os.listdir(PUBLIC)):
        digest.update(open(os.path.join(PUBLIC, n), 'rb').read())
    data['version'] = digest.hexdigest()[:8]
    with open(ATLAS_JSON, 'w') as f:
        f.write(json.dumps(data, separators=(',', ':')) + '\n')


def main():
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    group, names = args[0], args[1:]
    if group == 'symbols':
        for name in names or SYMBOLS:
            shot_symbol(name)
    elif group == 'gob':
        for name in names or GOB:
            shot_gob(name)
    elif group == 'bits':
        for name in names or SYMBOLS:
            for seed in range(3):
                reset(world=((1.0, 0.97, 1.0), 0.6))
                bit(name, seed)
                studio(0.4, 0.5)
                camera(0.42, 0.42, 220)
                render(f'bits/{name}-{seed}')
    elif group == 'props':
        for name in names or PROPS:
            shot_prop(name)
    elif group == 'letters':
        for name in names or (*LETTERS, 'logo'):
            shot_logo() if name == 'logo' else shot_letters(name)
    elif group == 'digits':
        for name in names or DIGITS:
            shot_digit(name)
    elif group == 'ui':
        for name in names or UI:
            shot_ui(name)
    elif group == 'world':
        for name in names or ('day', 'rush'):
            shot_land(name)
    elif group == 'pack':
        pack(names)


main()
