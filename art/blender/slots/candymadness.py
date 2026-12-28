"""
Candy Madness' art: Gob the gummy monster whose mouth is the board, the sweets he eats, his sherbet
valley by day and on a sugar rush, the lettering, the counter's parts and the lobby cover.

    B=/Applications/Blender.app/Contents/MacOS/Blender
    $B -b --factory-startup -P art/blender/slots/candymadness.py -- <group> [names…]

Groups: symbols, tiles, bits, gob, props, letters, digits, ui, world, pack. Raw PNGs land in
$CANDY_OUT (default /tmp/candymadness); `pack` trims and packs them into public/slots/candymadness
and writes app/utils/slots/candymadness-atlas.json; `pack cover` puts the lobby cover together from the
same renders. Fonts are the @fontsource woff files, unpacked to ttf here. A full run takes about ten
minutes.

One unit is one cell of the board (100 stage units), x 0 its middle, z 0 its bottom edge.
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
TINT = {'grape': '#8a22f0', 'blue': '#1277f2', 'banana': '#ffc400', 'green': '#2fd11a', 'orange': '#ff6a0c', 'red': '#e3061f', 'scatter': '#ff4fa8'}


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
def foil(c): return mat(c, 0.22, 0.75, coat=0.4)
def cream(): return mat('#fff4df', 0.42, coat=0.25, sss=0.4)
def choc(): return mat('#5a2618', 0.24, coat=0.6)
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


def pillow(pts, high, m, power=0.5, rings=26, smooth=34):
    """A closed outline (x, z) blown up like a cushion, `high` deep at its middle."""
    cx, cz = sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts)
    n = len(pts)
    edges = [(Vector(pts[i]), Vector(pts[(i + 1) % n])) for i in range(n)]

    def depth(x, z):
        p = Vector((x, z))
        best = 9
        for a, b in edges:
            t = max(0, min(1, (p - a).dot(b - a) / max(1e-9, (b - a).length_squared)))
            best = min(best, (p - a.lerp(b, t)).length)
        return best
    far = max(depth(cx + (x - cx) * k, cz + (z - cz) * k) for x, z in pts[::4] for k in (0, 0.2, 0.4, 0.6))
    verts, faces = [], []
    for side in (-1, 1):
        for k in range(rings):
            t = 1 - (k / rings) ** 1.6 if k else 1
            for x, z in pts:
                px, pz = cx + (x - cx) * t, cz + (z - cz) * t
                d = min(1, depth(px, pz) / far) if k else 0
                verts.append((px, side * high * (1 - (1 - d) ** 2) ** power, pz))
        verts.append((cx, side * high, cz))
    half = rings * n + 1
    for s in (0, 1):
        o = s * half
        for k in range(rings - 1):
            for i in range(n):
                f = (o + k * n + i, o + k * n + (i + 1) % n, o + (k + 1) * n + (i + 1) % n, o + (k + 1) * n + i)
                faces.append(f if not s else f[::-1])
        for i in range(n):
            f = (o + (rings - 1) * n + i, o + (rings - 1) * n + (i + 1) % n, o + half - 1)
            faces.append(f if not s else f[::-1])
    o = mesh(verts, faces)
    w = o.modifiers.new('w', 'WELD')
    w.merge_threshold = 0.0005
    return blob([o], m, 0.012, smooth)


def sugar(o, count, size=0.022, seed=1, m=None, keep=lambda p, n: n.y < 0.35):
    """Sprinkle sugar grains over what faces the camera."""
    rng = random.Random(seed)
    dg = bpy.context.evaluated_depsgraph_get()
    e = o.evaluated_get(dg)
    me = e.to_mesh()
    me.calc_loop_triangles()
    tris = [t for t in me.loop_triangles]
    weights = [t.area for t in tris]
    mw = e.matrix_world
    nm = mw.to_3x3().inverted().transposed()
    verts, faces = [], []
    cube = [Vector(v) for v in ((-1, -1, -1), (1, -1, -1), (1, 1, -1), (-1, 1, -1), (-1, -1, 1), (1, -1, 1), (1, 1, 1), (-1, 1, 1))]
    sides = ((0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7))
    for t in rng.choices(tris, weights, k=count):
        a, b = rng.random(), rng.random()
        if a + b > 1:
            a, b = 1 - a, 1 - b
        v = [me.vertices[i].co for i in t.vertices]
        p = mw @ (v[0] + (v[1] - v[0]) * a + (v[2] - v[0]) * b)
        n = (nm @ t.normal).normalized()
        if not keep(p, n):
            continue
        s = size * rng.uniform(0.5, 1.25)
        r = Euler([rng.uniform(0, 6.3) for _ in range(3)]).to_matrix()
        base = len(verts)
        verts += [tuple(p + n * s * 0.3 + r @ (c * s)) for c in cube]
        faces += [tuple(base + i for i in f) for f in sides]
    e.to_mesh_clear()
    g = mesh(verts, faces)
    g.data.materials.append(m or mat('#ffffff', 0.12, coat=0.5, emit=0.12, name='sugar'))
    return g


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
def bear():
    """A grape gummy bear, arms up."""
    s = []
    s.append(ball((0, 0, -0.16), 0.31, None, (1.0, 0.72, 1.08)))
    s.append(ball((0, -0.02, 0.24), 0.265, None, (1.06, 0.85, 0.96)))
    for d in (-1, 1):
        s.append(ball((d * 0.2, 0.02, 0.44), 0.105, None, (1, 0.7, 1)))
        s.append(ball((d * 0.3, -0.1, 0.0), 0.115, None, (0.92, 0.95, 1.4), (0, d * 0.75, 0)))
        s.append(ball((d * 0.2, -0.14, -0.38), 0.145, None, (1.05, 1.15, 1.0)))
    s.append(ball((0, -0.21, 0.18), 0.105, None, (1.2, 0.8, 0.85)))
    o = blob(s, gummy(TINT['grape']), 0.016, 6)
    for d in (-1, 1):
        ball((d * 0.095, -0.232, 0.3), 0.03, mat('#2c0654', 0.2, coat=1), seg=24)
    ball((0, -0.3, 0.215), 0.032, mat('#2c0654', 0.2, coat=1), (1.3, 0.7, 0.9), seg=24)
    return o


def bonbon():
    """Blue foil, twisted at both ends."""
    body = swirl(('#1277f2', '#1277f2', '#e9f6ff', '#1277f2', '#0f63d8', '#e9f6ff'), 3, 0.0, 'yz')
    o = ball((0, 0, 0), 0.3, body, (1.08, 0.95, 1.0))
    for d in (-1, 1):
        def wave(a, z, d=d):
            return 1 + 0.2 * math.sin(a * 9) * min(1, z / 0.16)
        lathe((d * 0.27, 0, 0), [(0.07, 0), (0.055, 0.05), (0.12, 0.13), (0.235, 0.245), (0.225, 0.25), (0.1, 0.14), (0.0, 0.08)], foil('#58b4ff'), 144, (0, d * math.pi / 2, 0), wave)
        ring((d * 0.305, 0, 0), 0.075, 0.03, foil('#e9f6ff'), (0, math.pi / 2, 0))
    return o


def banana():
    pts, rad = [], []
    for i in range(9):
        a = math.radians(-162 + 144 * i / 8)
        pts.append((0.44 * math.cos(a) + 0.0, 0, 0.44 * math.sin(a) + 0.3))
        rad.append([0.42, 0.72, 0.95, 1.05, 1.1, 1.05, 0.95, 0.72, 0.4][i])
    o = blob([tube(pts, 0.185, None, taper=rad)], gummy(TINT['banana']), 0.014, 3)
    tip = mat('#7a4312', 0.4, coat=0.5)
    for p, q in ((pts[0], pts[1]), (pts[-1], pts[-2])):
        d = (Vector(p) - Vector(q)).normalized()
        c = Vector(p) + d * 0.05
        cyl(c, 0.075, 0.1, tip, 0.025, d.to_track_quat('Z', 'Y').to_euler(), top=0.05, verts=32)
    # The ridge down its belly.
    tube([(x * 1.0, -0.17 * r, z - 0.0) for (x, _, z), r in zip(pts, rad)][1:-1], 0.014, mat('#ffe27a', 0.3, coat=1))
    return o


def sour():
    """A sour apple ring, sugared."""
    o = ring((0, 0, 0), 0.285, 0.165, gummy(TINT['green']))
    o.scale = (1, 1, 0.9)
    sugar(o, 1500, 0.0095, 3)
    return o


def corn():
    """Candy corn, a fat one."""
    m = mat('#ffffff', 0.2, coat=0.9, sss=0.3, name='corn')
    nt = m.node_tree
    co, sep, ramp = nt.nodes.new('ShaderNodeTexCoord'), nt.nodes.new('ShaderNodeSeparateXYZ'), nt.nodes.new('ShaderNodeValToRGB')
    nt.links.new(co.outputs['Object'], sep.inputs[0])
    rng = nt.nodes.new('ShaderNodeMapRange')
    rng.inputs['From Min'].default_value, rng.inputs['From Max'].default_value = -0.5, 0.5
    nt.links.new(sep.outputs[2], rng.inputs[0])
    nt.links.new(rng.outputs[0], ramp.inputs[0])
    e = ramp.color_ramp.elements
    e[0].position, e[0].color = 0.27, linear('#ffc21a')
    e[1].position, e[1].color = 0.33, linear('#ff6a0c')
    e.new(0.68).color = linear('#ff6a0c')
    e.new(0.73).color = linear('#fff6e2')
    nt.links.new(ramp.outputs[0], principled(m).inputs['Base Color'])
    # A triangle with a round belly: three corners of a smooth curve.
    pts = []
    for i in range(96):
        a = i / 96 * math.tau + math.pi / 2
        r = 0.415 + 0.075 * math.cos(3 * (a - math.pi / 2)) + 0.012 * math.cos(6 * (a - math.pi / 2))
        pts.append((r * math.cos(a) * 0.98, r * math.sin(a) * 1.06 - 0.03))
    return pillow(pts, 0.25, m, 0.62)


def heart():
    """The top sweet: a fat glossy heart in a gold rim."""
    pts = []
    for i in range(80):
        t = i / 80 * math.tau
        pts.append((16 * math.sin(t) ** 3 / 36, (13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t)) / 36 + 0.06))
    s = pillow(pts, 0.29, hard(TINT['red']), smooth=110)
    gold = mat('#ffc23a', 0.16, 1.0)
    tube([(x * 1.03, 0.0, (z - 0.02) * 1.03) for x, z in pts], 0.045, gold, cyclic=True)
    return s


def lolly(stick=True):
    """The scatter: a rainbow swirl on a stick, with a bow."""
    m = swirl(('#ff2f86', '#fff6ea', '#ffc814', '#fff6ea', '#25c1f0', '#fff6ea', '#8a35ee', '#fff6ea'), 2, 1.1)
    o = ball((0, 0, 0), 0.5, m, (1, 0.42, 1), seg=96)
    ring((0, 0.0, 0), 0.485, 0.05, mat('#ff2f86', 0.12, coat=1))
    if stick:
        cyl((0, 0.06, -0.66), 0.042, 0.52, white(), 0.02)
        bow()
    return o


def bow():
    ribbon = mat('#ffce2e', 0.3, coat=0.8)
    for d in (-1, 1):
        ball((d * 0.15, -0.08, -0.52), 0.13, ribbon, (1.15, 0.45, 0.72), (0, d * -0.35, 0))
    ball((0, -0.12, -0.52), 0.06, ribbon, (1, 0.8, 1.1))


SWEETS = {'grape': (bear, 1.0, 0), 'blue': (bonbon, 1.0, -24), 'banana': (banana, 1.0, 12), 'green': (sour, 1.0, 0), 'orange': (corn, 1.0, 10), 'red': (heart, 0.96, 0), 'scatter': (lolly, 1.0, 12)}


def shot_symbol(name, folder='symbols', px=176, night=False):
    reset(world=((1.0, 0.92, 0.95), 0.6))
    build, scale, tilt = SWEETS[name]
    with Group() as g:
        build()
    g.turn((0, 0, 0), (0, tilt, 0), (0, 0, 0.17 if name == 'scatter' else 0), scale)
    studio(0.62, 0.62, night=night)
    size = 1.5 if name == 'scatter' else 1.24
    camera(size, size, px, elev=0)
    render(f'{folder}/{name}')


# --- Gob --------------------------------------------------------------------------------
#: His two flavours: strawberry, and blue raspberry on a sugar rush.
FLAVOUR = {'day': '#ff1585', 'rush': '#05b4ff'}
#: The mouth's opening, units: centre x, centre z, width, height, corner.
MOUTH = (0, 3.6, 7.5, 7.5, 0.8)
EYE = (1.12, 8.02, 0.8)
SHOULDER_X = 4.62
#: The body's window: x −5.6..5.6, z −1.2..9.6.
GOB_W, GOB_H, GOB_CZ, GOB_PX = 11.2, 10.8, 4.2, 132


def skin(mood):
    return mat(FLAVOUR[mood], 0.2, coat=1.0, sss=0.55, trans=0.12, emit=0.1, name='skin')


def gob_body(mood):
    out = []
    n = 160
    for i in range(n):
        a = i / n * math.tau
        c, s_ = math.cos(a), math.sin(a)
        k = 4.6
        x, z = math.copysign(abs(c) ** (2 / k), c), math.copysign(abs(s_) ** (2 / k), s_)
        z = 3.55 + z * 4.5
        out.append((x * (4.72 + 0.55 * max(0, 1 - ((z - 0.8) / 5) ** 2)), z))
    body = plate(out, -0.55, 1.9, None, 0.5, 8)
    parts = [body]
    for d in (-1, 1):
        parts.append(ball((d * EYE[0], 0.35, EYE[1] - 0.05), 0.95, None, (1.02, 0.8, 1.0)))
    o = blob(parts, None, 0.06, 16)
    hole = plate(rounded(MOUTH[2], MOUTH[3], MOUTH[4], 12, MOUTH[0], MOUTH[1]), -4, 8, None, 0)
    cut = o.modifiers.new('c', 'BOOLEAN')
    cut.operation = 'DIFFERENCE'
    cut.object = hole
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    bpy.ops.object.modifier_apply(modifier='c')
    bpy.data.objects.remove(hole)
    lip = tube([(x, -0.62, z) for x, z in rounded(MOUTH[2] + 0.52, MOUTH[3] + 0.52, MOUTH[4] + 0.22, 12, MOUTH[0], MOUTH[1])], 0.33, None, cyclic=True, smooth=False)
    o = blob([o, lip], skin(mood), 0.05, 14)
    return o


def gob(mood):
    body = gob_body(mood)
    # Horns: candy corn.
    for d in (-1, 1):
        with Group() as g:
            corn()
        g.turn((0, 0, 0), (0, d * 26, 0), (d * 3.3, 0.3, 8.55), 2.0)
    # Whipped cream and a cherry between his eyes.
    with Group() as g:
        def wave(a, z):
            return 1 + 0.12 * math.cos(a * 7 + z * 9)
        lathe((0, 0, 0), [(0, -0.1), (0.5, -0.05), (0.56, 0.1), (0.47, 0.24), (0.4, 0.27), (0.43, 0.38), (0.33, 0.52), (0.26, 0.55), (0.27, 0.64), (0.16, 0.78), (0.05, 0.9), (0, 0.93)], cream(), 160, wave=wave)
        ball((0.0, -0.05, 0.98), 0.2, hard('#d4061e'))
        tube([(0, -0.05, 1.15), (0.05, -0.03, 1.32), (0.16, 0, 1.44)], 0.016, mat('#5c8f2a', 0.4))
    g.turn((0, 0, 0), (0, 0, 0), (0, 0.75, 8.12), 1.15)
    # Sweets stuck to his skin.
    rng = random.Random(11)
    colors = ['#ffc814', '#2fd11a', '#1583f5', '#ffffff', '#8a2be8', '#ff7414']
    dg = bpy.context.evaluated_depsgraph_get()
    put = []
    for _ in range(4000):
        x, z = rng.uniform(-5, 5), rng.uniform(0, 8.0)
        if abs(x) < 4.35 and z < 7.75 or abs(x) < 2.4:
            continue
        if any((x - a) ** 2 + (z - b) ** 2 < 0.3 for a, b in put):
            continue
        hit, loc, nor, _, ob, _ = bpy.context.scene.ray_cast(dg, (x, -9, z), (0, 1, 0))
        if not hit or ob != body or nor.y > -0.45:
            continue
        put.append((x, z))
        q = nor.to_track_quat('Z', 'Y').to_euler()
        ball(loc, rng.uniform(0.1, 0.17), hard(colors[len(put) % 6]), (1, 1, 0.5), q, 32)
        if len(put) > 26:
            break
    sugar(body, 2600, 0.017, 5, keep=lambda p, n: n.y < 0.2 and n.z > 0.15 and p.z > 1)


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
    o = blob(parts, skin(mood), 0.045, 12)
    sugar(o, 420, 0.016, 9, keep=lambda p, n: n.y < 0.2 and n.z > 0.35)


def mouth(mood):
    """What is behind the sweets: a dark throat with a hollow for each of them, and his tongue."""
    deep, wall = ('#4a0a3c', '#6a1250') if mood == 'day' else ('#150b4e', '#25147a')
    m = mat(wall, 0.3, coat=0.7, sss=0.3)
    base = plate([(-4.4, -0.8), (4.4, -0.8), (4.4, 8), (-4.4, 8)], 0.3, 0.6, m, 0)
    cells = []
    for c in range(7):
        for r in range(7):
            cells.append(plate(rounded(0.9, 0.9, 0.24, 6, c - 3, r + 0.5), -1, 1.42, None, 0))
    bpy.ops.object.select_all(action='DESELECT')
    for c in cells:
        c.select_set(True)
    bpy.context.view_layer.objects.active = cells[0]
    bpy.ops.object.join()
    cut = bpy.context.object
    b = base.modifiers.new('c', 'BOOLEAN')
    b.object = cut
    b.solver = 'EXACT'
    bpy.context.view_layer.objects.active = base
    base.select_set(True)
    bpy.ops.object.modifier_apply(modifier='c')
    bpy.data.objects.remove(cut)
    base.data.materials.clear()
    base.data.materials.append(m)
    v = base.modifiers.new('b', 'BEVEL')
    v.width, v.segments, v.limit_method = 0.045, 4, 'ANGLE'
    base.data.materials.append(mat(deep, 0.35, coat=0.5))
    for f in base.data.polygons:
        f.material_index = int(f.normal.y < -0.9 and f.center.y > 0.35)


def tooth(kind):
    w, h = {'a': (0.8, 0.46), 'b': (0.66, 0.38), 'c': (0.52, 0.3)}[kind]
    box((0, 0, 0), (w, 0.4, h + 0.2), mat('#fffaf0', 0.3, coat=0.5, sss=0.3), 0.16, 8)


GOB = {
    **{f'body-{m}': (lambda m=m: (gob(m), gob_light(m)), (GOB_W, GOB_H, GOB_CZ, GOB_PX)) for m in FLAVOUR},
    **{f'mouth-{m}': (lambda m=m: (mouth(m), light((-4, -9, 11), (0, 0, 3.6), 1000, 5, (1, 0.9, 0.95)), light((0, -12, 14), (0, 0, 3.6), 900, 9, (1, 0.6, 0.9) if m == 'day' else (0.5, 0.6, 1))), (7.7, 7.7, 3.6, 120)) for m in FLAVOUR},
    **{f'arm-{side}-{m}': (lambda m=m, side=side: (arm(m, side), studio(1.7, 0.95, night=m == 'rush')), (ARM_W, ARM_H, 0, GOB_PX, -1.0 if side == 'left' else 1.0)) for m in FLAVOUR for side in ('left', 'right')},
    **{f'lid-{level}-{m}': (lambda m=m, level=level: (lid(m, LIDS[level]), studio(1.1, 0.9, night=m == 'rush')), (2, 2, 0, GOB_PX)) for m in FLAVOUR for level in LIDS},
    'eyeball': (lambda: (eyeball(), studio(1.1, 0.7)), (2, 2, 0, GOB_PX)),
    **{f'iris-{k}': (lambda k=k: (iris(k), studio(0.8, 0.6)), (1.4, 1.4, 0, GOB_PX)) for k in ('day', 'heart', 'spiral')},
    **{f'tooth-{k}': (lambda k=k: (tooth(k), studio(0.8, 0.75)), (1, 0.8, 0, GOB_PX)) for k in 'abc'}
}


def shot_gob(name):
    build, (w, h, cz, px, *cx) = GOB[name]
    reset(world=((1.0, 0.9, 0.93), 0.5))
    build()
    camera(w, h, px, center=(cx[0] if cx else 0, cz))
    render(f'gob/{name}')


# --- multiplier spots -------------------------------------------------------------------------
#: What a square turns into each time a sweet pops on it again.
SPOTS = {2: '#16d6b4', 4: '#1fa8ff', 8: '#4a5dff', 16: '#9a3dff', 32: '#f23bd2', 64: '#ff2450', 128: '#ff5a12', 256: '#ffa200', 512: '#ffd21f', 1024: '#e8f4ff', 2048: 'rainbow'}


def tile(value):
    c = SPOTS[value]
    if c == 'rainbow':
        m = swirl(('#ff2f86', '#ff7414', '#ffd21f', '#2fd11a', '#1fa8ff', '#9a3dff'), 1, 0.35)
    else:
        m = mat(c, 0.16, 0.7 if value in (512, 1024) else 0, coat=1.0, sss=0.3, emit=0.28)
    plate(rounded(0.95, 0.95, 0.25, 8), 0, 0.2, m, 0.09)
    plate(rounded(0.95, 0.95, 0.25, 8), 0.02, 0.2, m, 0.02)
    inner = mat(c if c != 'rainbow' else '#ff4fa8', 0.85, emit=0.04)
    inner.node_tree.nodes[principled(inner).name].inputs['Base Color'].default_value = tuple(v * 0.09 for v in linear(c if c != 'rainbow' else '#b0208a')[:3]) + (1,)
    plate(rounded(0.76, 0.76, 0.18, 8), -0.012, 0.1, inner, 0.02)


def tag(value):
    text(f'×{value}', (0, 0, 0), 0.42 if value < 1000 else 0.36, mat('#fff8ea', 0.2, coat=1, emit=0.25), 0.05, 0.012, spacing=1.04, offset=-0.014)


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
    c = {'orange': ('#ff6a0c', '#ffc21a', '#fff6e2'), 'blue': ('#1277f2', '#e9f6ff', '#58b4ff'), 'red': ('#e3061f', '#e3061f', '#ffc23a'), 'scatter': ('#ff2f86', '#25c1f0', '#ffc814')}.get(symbol, (TINT[symbol],) * 3)[seed]
    blob([o], gummy(c), 0.014, 3)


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
    b.inputs[0].default_value = 0.16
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
    """The sweets in the jar: a tall heap the client lifts behind the glass."""
    rng = random.Random(5)
    r, h = JAR
    colors = list(TINT.values())
    for layer in range(13):
        for i in range(11):
            x = (i - 5) * 0.24 + rng.uniform(-0.07, 0.07)
            z = layer * 0.21 + rng.uniform(-0.05, 0.05)
            m = hard(rng.choice(colors))
            q = [rng.uniform(0, 6.3) for _ in range(3)]
            y = rng.uniform(-0.12, 0.12)
            kind = rng.random()
            if kind < 0.55:
                ball((x, y, z), 0.155, m, seg=32)
            elif kind < 0.75:
                ball((x, y, z), 0.17, m, (1, 1, 0.55), q, 32)
            elif kind < 0.9:
                ball((x, y, z), 0.16, swirl(('#ffffff', rng.choice(colors)), 3, 1.0), seg=32)
            else:
                ring((x, y, z), 0.11, 0.06, m, q, 32)


def label():
    """The jar's label: a biscuit with icing the number sits on."""
    biscuit = mat('#d98a3d', 0.6, sss=0.2)
    pts = rounded(2.3, 0.86, 0.3, 10)
    plate([(x + 0.025 * math.sin(i * 1.7), z + 0.025 * math.cos(i * 1.7)) for i, (x, z) in enumerate(pts)], 0, 0.2, biscuit, 0.08)
    plate(rounded(2.08, 0.66, 0.26, 10), -0.05, 0.12, mat('#4a1206', 0.2, coat=1), 0.06)


def cookie():
    """The free-spin counter: a big iced biscuit on a stick."""
    biscuit = mat('#dc8f42', 0.6, sss=0.2)
    n = 18
    pts = [((1.0 + 0.055 * math.cos(i / 144 * math.tau * n)) * math.cos(i / 144 * math.tau), (1.0 + 0.055 * math.cos(i / 144 * math.tau * n)) * math.sin(i / 144 * math.tau)) for i in range(144)]
    plate(pts, 0, 0.26, biscuit, 0.1)
    ice = [((0.82 + 0.045 * math.sin(i / 144 * math.tau * 7) + 0.02 * math.sin(i / 144 * math.tau * 13)) * math.cos(i / 144 * math.tau), (0.82 + 0.045 * math.sin(i / 144 * math.tau * 7)) * math.sin(i / 144 * math.tau)) for i in range(144)]
    plate(ice, -0.09, 0.14, mat('#5a12a8', 0.2, coat=1.0, sss=0.2), 0.07)
    rng = random.Random(2)
    for i in range(34):
        a, d = i / 34 * math.tau, rng.uniform(0.66, 0.76)
        cyl((d * math.cos(a), -0.11, d * math.sin(a)), 0.022, 0.1, mat(['#ff2f86', '#ffd21f', '#2fd11a', '#1fa8ff', '#ffffff'][i % 5], 0.3, coat=1), 0.02, (0, rng.uniform(0, 3.1), 0), verts=16)
    cyl((0, 0.13, -1.55), 0.07, 1.3, white(), 0.03)


def big_lolly():
    with Group() as g:
        lolly(False)
        bow()
    g.turn((0, 0, 0), scale=1.9)
    cyl((0, 0.12, -1.6), 0.08, 1.5, white(), 0.03)


def cloud(seed, tint):
    rng = random.Random(seed)
    parts = []
    for i in range(9):
        t = i / 8 * 2 - 1
        r = 0.62 * (1 - 0.55 * t * t) * rng.uniform(0.85, 1.2)
        parts.append(ball((t * 1.7, rng.uniform(-0.2, 0.2), r * 0.55), r, None))
    parts.append(ball((0, 0, 0.05), 1.0, None, (1.7, 0.5, 0.42)))
    o = blob(parts, mat(tint, 0.9, sss=0.4, sheen=0.4), 0.05, 4)
    t = bpy.data.textures.new('fluff', 'CLOUDS')
    t.noise_scale = 0.22
    d = o.modifiers.new('d', 'DISPLACE')
    d.texture = t
    d.strength = 0.16


PROPS = {
    'jar': (jar, (2.6, 2.9, 1.3), 1.4), 'jar-lid': (jar_lid, (2.6, 1.2, 2.95), 1.4), 'jar-fill': (jar_fill, (2.5, 3.0, 1.3), 1.4),
    'label': (label, (2.5, 1.1, 0), 1.2), 'cookie': (cookie, (2.3, 3.5, -0.55), 1.3), 'lolly': (big_lolly, (2.3, 3.5, -0.55), 1.3),
    'cloud-0': (lambda: cloud(3, '#fff4fb'), (4.8, 2.4, 0.4), 2.2), 'cloud-1': (lambda: cloud(8, '#ffc6e4'), (4.8, 2.4, 0.4), 2.2)
}


def shot_prop(name):
    build, (w, h, cz), k = PROPS[name]
    reset(world=((1.0, 0.92, 0.95), 0.6))
    build()
    studio(k, 0.42 if name.startswith('cloud') else 0.8, at=(0, 0, cz))
    camera(w, h, 116, center=(0, cz))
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


# --- the sherbet valley ------------------------------------------------------------------------------
def scoop(x, y, z, r, c, sauce=None, cherry=False, seed=1):
    """A mountain of ice cream, with sauce running down it."""
    o = ball((x, y, z), r, mat(c, 0.55, coat=0.2, sss=0.3), (1, 0.8, 1.0), seg=128)
    t = bpy.data.textures.new('ice', 'CLOUDS')
    t.noise_scale = r * 0.16
    d = o.modifiers.new('d', 'DISPLACE')
    d.texture = t
    d.strength = r * 0.05
    if sauce:
        rng = random.Random(seed)
        phase = [rng.uniform(0, 6.3) for _ in range(3)]
        verts, faces, n, rows = [], [], 160, 26
        for i in range(n):
            a = i / n * math.tau
            low = 1.0 + 0.2 * math.sin(a * 7 + phase[0]) + 0.16 * math.sin(a * 11 + phase[1]) + 0.07 * math.sin(a * 3 + phase[2])
            for k in range(rows):
                t_ = k / (rows - 1)
                b = t_ * low
                fat = r * (1.02 + 0.05 * math.sin(min(1, (1 - t_) * 7) * math.pi / 2))
                verts.append((x + fat * math.sin(b) * math.cos(a), y + 0.8 * fat * math.sin(b) * math.sin(a), z + fat * math.cos(b)))
        for i in range(n):
            for k in range(rows - 1):
                faces.append((i * rows + k, i * rows + k + 1, (i + 1) % n * rows + k + 1, (i + 1) % n * rows + k))
        finish(mesh(verts, faces), mat(sauce, 0.14, coat=1.0, sss=0.1))
        for i in range(60):
            a, b = rng.uniform(math.pi, math.tau), rng.uniform(0.1, 0.75)
            n_ = Vector((math.sin(b) * math.cos(a), math.sin(b) * math.sin(a), math.cos(b)))
            cyl((x + r * 1.08 * n_.x, y + 0.8 * r * 1.08 * n_.y, z + r * 1.08 * n_.z), r * 0.018, r * 0.1, mat(HOT[i % 6], 0.3, coat=1), r * 0.012, (rng.uniform(0, 3), rng.uniform(0, 3), 0), verts=12)
    if cherry:
        ball((x, y, z + r * 1.2), r * 0.24, hard('#d4061e'))
        tube([(x, y, z + r * 1.4), (x + r * 0.06, y, z + r * 1.65), (x + r * 0.22, y, z + r * 1.85)], r * 0.02, mat('#4e8a24', 0.4))


def pop_tree(x, y, z, r, colors, lean=0, high=None):
    high = high or r * 2.6
    with Group() as g:
        cyl((x, y + 0.05, z + high / 2), r * 0.085, high, white(), 0.02)
        for i in range(6):
            cyl((x, y + 0.05, z + high * (i + 0.5) / 6), r * 0.09, high / 14, mat(colors[0], 0.2, coat=1), 0.01, (0.25, 0, 0))
        with Group() as disc:
            ball((0, 0, 0), 1, swirl(colors, 3, 0.75), (1, 0.4, 1), seg=96)
            ring((0, 0, 0), 0.98, 0.1, hard(colors[0]))
        disc.turn((0, 0, 0), (0, 0, 0), (x, y, z + high + r * 0.8), r)
    g.turn((x, y, z), (0, lean, 0))


def gumdrop(x, y, z, r, c, grains=1100):
    o = lathe((x, y, z), [(0, 0), (r * 0.98, 0), (r, r * 0.12), (r * 0.93, r * 0.6), (r * 0.72, r * 1.05), (r * 0.4, r * 1.28), (0, r * 1.34)], gummy(c), 64)
    sugar(o, grains, r * 0.022, int(x * 10 + 50), keep=lambda p, n: n.y < 0.4)


def cane(x, y, z, h, r, flip=1, c='#ff1f4e'):
    pts = [(0, 0, 0), (0, 0, h * 0.7)] + [(flip * h * 0.18 * (1 - math.cos(a)), 0, h * 0.7 + h * 0.2 * math.sin(a)) for a in (0.4, 0.8, 1.2, 1.6, 2.0, 2.4, 2.8, 3.3)]
    o = tube(pts, r, None, smooth=False)
    m = mat('#ffffff', 0.14, coat=1.0, name=f'cane-{c}')
    nt = m.node_tree
    co, sep = nt.nodes.new('ShaderNodeTexCoord'), nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(co.outputs['Object'], sep.inputs[0])

    def op(kind, *ins):
        n = nt.nodes.new('ShaderNodeMath')
        n.operation = kind
        for i, v in enumerate(ins):
            if isinstance(v, (int, float)):
                n.inputs[i].default_value = v
            else:
                nt.links.new(v, n.inputs[i])
        return n.outputs[0]
    band = op('GREATER_THAN', op('FRACT', op('ADD', op('MULTIPLY', op('ADD', sep.outputs[2], op('MULTIPLY', sep.outputs[0], 0.9)), 1.6 / (r * 7)), 50)), 0.5)
    mix = nt.nodes.new('ShaderNodeMix')
    mix.data_type = 'RGBA'
    nt.links.new(band, mix.inputs[0])
    mix.inputs[6].default_value, mix.inputs[7].default_value = linear('#fffaf2'), linear(c)
    nt.links.new(mix.outputs[2], principled(m).inputs['Base Color'])
    o.data.materials.append(m)
    o.location = (x, y, z)


def cone_tree(x, y, z, r, c):
    """An upturned waffle cone with a scoop: a tree."""
    waffle = mat('#e2a04e', 0.55, sss=0.2)
    cyl((x, y, z + r * 1.1), r * 0.12, r * 2.2, waffle, 0.02, top=r * 0.75)
    scoop(x, y, z + r * 2.5, r, c, '#6a2412', True, int(x * 7))


VALLEY = dict(width=1920, height=1080, px=1, lens=32, loc=(0, -26, 5.2), aim=(0, 0, 5.2))
VALLEY_SHIFT = 0.02
#: Nothing but sky above this row of the picture.
VALLEY_TOP = 340


def valley():
    icing, mint_, lemon = mat('#ff8fc8', 0.45, coat=0.3, sss=0.3), mat('#3fdf9f', 0.45, coat=0.3, sss=0.3), mat('#ffcf3d', 0.45, coat=0.3, sss=0.3)
    # Far: a range of scoops.
    for i, (x, z, r, c, sauce, cherry) in enumerate((
            (-19, -0.5, 5.6, '#ff9ccb', '#6a2412', True), (-11.4, 0.0, 3.9, '#fff3dc', '#ff2f86', False), (18.6, -0.4, 6.0, '#8fe8d0', '#6a2412', True), (11.2, 0.2, 4.1, '#ffb3d6', '#fff3dc', False),
            (-5.0, -1.4, 3.6, '#b99cff', '#ffd21f', False), (5.2, -1.2, 3.6, '#ffe27a', '#ff2f86', False), (0, -1.6, 3.4, '#ff9ccb', '#fff3dc', False))):
        scoop(x, 13 + (i % 3), z, r, c, sauce, cherry, i)
    # Rolling icing hills.
    for x, y, z, r, m, sx in ((-15, 8, -6.2, 8, mint_, 1.5), (14, 8, -6.4, 8.2, icing, 1.5), (-6, 6, -7.6, 8, lemon, 1.6), (6.5, 5.5, -7.9, 8, mint_, 1.6), (-14, 1, -7.2, 7.4, icing, 1.7), (14.5, 1, -7.4, 7.6, mint_, 1.7), (0, 0, -9.6, 9.4, icing, 2.6)):
        ball((x, y, z), r, m, (sx, 0.7, 1), seg=128)
    # A chocolate river down the middle.
    pts = [(2.2, 9, 0.35), (-1.6, 6, 0.1), (2.6, 2.5, -0.1), (-2, -1.5, -0.35), (3, -5.5, -0.8), (-1, -10, -1.6)]
    o = tube(pts, 1.1, choc(), taper=[0.35, 0.6, 0.85, 1.15, 1.6, 2.2])
    o.scale = (1, 1, 0.25)
    # Trees and bushes; the middle is his.
    pop_tree(-12.8, 4, 0.6, 1.5, ('#ff2f86', '#fff6ea'), -5, 3.6)
    pop_tree(-9.0, 5.5, 0.0, 1.05, ('#1fa8ff', '#fff6ea', '#ffd21f', '#fff6ea'), 4, 2.8)
    pop_tree(12.4, 4, 0.4, 1.55, ('#ff7414', '#fff6ea', '#ffd21f', '#fff6ea'), 5, 3.9)
    pop_tree(9.0, 6, 0.0, 1.0, ('#2fd11a', '#fff6ea'), -5, 2.4)
    pop_tree(16.2, 6, 0.2, 1.2, ('#9a3dff', '#fff6ea'), 3, 4.4)
    pop_tree(-16.6, 6, 0.2, 1.15, ('#ffcf1a', '#fff6ea', '#ff7414', '#fff6ea'), 3, 4.6)
    cone_tree(-7.2, 7, 0.2, 0.95, '#ff9ccb')
    cone_tree(7.2, 7.5, 0.2, 1.0, '#b99cff')
    for x, y, z, h, f in ((-10.9, 1.5, -0.4, 3.0, 1), (10.6, 1.4, -0.5, 3.2, -1), (-14.9, 1, -0.4, 3.6, -1), (15.0, 1, -0.5, 3.4, 1)):
        cane(x, y, z, h, 0.17, f)
    for x, y, z, r, c in ((-13.4, -1, -0.6, 0.95, '#2fd11a'), (-11.8, -2, -0.7, 0.7, '#ffc400'), (-9.6, -1, -0.5, 0.62, '#ff2f86'), (-7.7, 1.5, -0.3, 0.6, '#8a22f0'), (13.2, -1, -0.7, 1.0, '#ff2f86'), (11.4, -2, -0.8, 0.72, '#1fa8ff'), (9.4, -1, -0.6, 0.66, '#ff6a0c'), (7.6, 1.5, -0.4, 0.55, '#2fd11a'), (-16, -1, -0.8, 0.8, '#ff6a0c'), (16.2, -2, -0.9, 0.85, '#ffc400')):
        gumdrop(x, y, z, r, c, 700)


def shot_world(name):
    night = name == 'rush'
    reset(world=((1.0, 0.95, 0.9), 0.5) if not night else ((0.3, 0.16, 0.9), 0.4), samples=128)
    valley()
    if night:
        light((0, 24, 16), (0, 4, 1), 7500, 22, (1, 0.12, 0.75), 8)
        light((-24, 2, 14), (0, 6, 1), 2900, 9, (0.1, 0.6, 1))
        light((24, 2, 14), (0, 6, 1), 2900, 9, (0.7, 0.2, 1))
        light((0, -22, 14), (0, 4, 2), 800, 12, (0.6, 0.5, 1))
    else:
        light((-18, -16, 24), (0, 5, 1), 6200, 7, (1, 0.95, 0.82))
        light((14, 24, 16), (0, 4, 1), 2600, 14, (1, 0.8, 0.6))
        light((20, -12, 8), (0, 5, 1), 900, 10, (1, 0.7, 0.85))
    cam = camera(**VALLEY)
    cam.data.shift_y = VALLEY_SHIFT
    render(f'world/{name}')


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
    """The lobby's picture, 1920 × 1080: Gob with his mouth full, put together from the renders."""
    import numpy as np
    w, h, u = 1920, 1080, 150
    t = np.linspace(0, 1, h, dtype=np.float32)[:, None]
    stops = [(0, '#ffab1a'), (0.35, '#ffd23f'), (0.8, '#fff0b0'), (1, '#fff6d2')]
    sky = np.stack([np.interp(t[:, 0], [a for a, _ in stops], [linear_to_srgb(c)[i] for _, c in stops]) for i in range(3)], axis=1)
    out = np.ones((h, w, 4), dtype=np.float32)
    out[..., :3] = sky[:, None, :]
    yy, xx = np.mgrid[0:h, 0:w]
    ray = np.sin(np.arctan2(yy - 420, xx - 1230) * 16 + 0.6) > 0
    out[..., :3] += ray[..., None] * 0.13 * (1 - out[..., :3])

    def paste(a, x, y, k=1.0, turn=0.0):
        if turn:
            n = int(math.hypot(*a.shape[:2])) + 2
            big = np.zeros((n, n, 4), dtype=np.float32)
            oy, ox = (n - a.shape[0]) // 2, (n - a.shape[1]) // 2
            big[oy:oy + a.shape[0], ox:ox + a.shape[1]] = a
            gy, gx = np.mgrid[0:n, 0:n] - n / 2
            c, s = math.cos(turn), math.sin(turn)
            a = big[np.clip((gy * c - gx * s + n / 2).round().astype(int), 0, n - 1), np.clip((gx * c + gy * s + n / 2).round().astype(int), 0, n - 1)]
        a = shrink(a, k)
        ah, aw = a.shape[:2]
        x0, y0 = round(x - aw / 2), round(y - ah / 2)
        cx0, cy0, cx1, cy1 = max(0, x0), max(0, y0), min(w, x0 + aw), min(h, y0 + ah)
        if cx1 > cx0 and cy1 > cy0:
            out[cy0:cy1, cx0:cx1] = over(out[cy0:cy1, cx0:cx1], a[cy0 - y0:cy1 - y0, cx0 - x0:cx1 - x0])
    paste(load('props/cloud-1'), 260, 200, 1.5)
    paste(load('props/cloud-0'), 760, 120, 1.0)
    paste(load('props/cloud-0'), 1790, 260, 1.2)
    paste(load('world/day'), 960, 560, 1.12)
    gx, top = 1255, 14

    def at(x, z):
        return gx + x * u, top + (9.35 - z) * u
    paste(load('gob/arm-left-day'), *at(-SHOULDER_X - 1.0, 3.7), u / GOB_PX)
    paste(load('gob/mouth-day'), *at(0, 3.6), u / 120)
    rng = random.Random(12)
    for row in range(7):
        for col in range(7):
            name = 'scatter' if (row, col) in ((1, 1), (2, 3), (1, 5)) else rng.choice(SYMBOLS[:6])
            paste(load(f'symbols/{name}'), *at(col - 3, 6.5 - row), u / 176)
    for i, k in enumerate('baacbabca'):
        paste(load(f'gob/tooth-{k}'), *at(-2.75 + i * 0.69, 7.28), u / GOB_PX)
    paste(load('gob/body-day'), *at(0, GOB_CZ), u / GOB_PX)
    for d in (-1, 1):
        x, y = at(d * EYE[0], EYE[1])
        paste(load('gob/eyeball'), x, y, u / GOB_PX)
        paste(load('gob/iris-spiral'), x, y + 4, u / GOB_PX, d * 0.5)
        paste(load('gob/lid-calm-day'), x, y, u / GOB_PX, d * 0.22)
    word_ = outline(outline(load('letters/logo'), '#ffffff', 9, 0), '#7a0a5a', 13, 16)
    paste(word_, 470, 640, 0.98)
    for name, x, y, k, turn in (('red', 150, 420, 1.3, -0.3), ('grape', 700, 1000, 1.1, 0.25), ('blue', 420, 330, 0.9, 0.2), ('orange', 130, 900, 1.2, -0.4), ('green', 480, 960, 1.1, 0.0), ('scatter', 1830, 800, 1.5, 0.3)):
        paste(load(f'symbols/{name}'), x, y, k, turn)
    return out


def pack(only=()):
    import hashlib
    import numpy as np
    os.makedirs(PUBLIC, exist_ok=True)
    data = json.load(open(ATLAS_JSON)) if os.path.exists(ATLAS_JSON) else {}

    def want(n):
        return not only or n in only
    if want('sweets'):
        sprites = {n: load(f'symbols/{n}') for n in SYMBOLS}
        sprites.update({f'bit-{n}-{i}': load(f'bits/{n}-{i}') for n in SYMBOLS for i in range(3)})
        for v in SPOTS:
            sprites[f'tile-{v}'] = load(f'tiles/tile-{v}')
            sprites[f'tag-{v}'] = outline(load(f'tiles/tag-{v}'), '#2b0530', 5, 2)
        data['sweets'] = atlas('sweets', sprites, 88)
    for mood in FLAVOUR:
        if want(f'gob-{mood}'):
            sprites = {n: load(f'gob/{n}-{mood}') for n in ('body', 'mouth', 'arm-left', 'arm-right', *(f'lid-{k}' for k in LIDS))}
            data[f'gob-{mood}'] = {f'{k}-{mood}': v for k, v in atlas(f'gob-{mood}', sprites, 86, whole=('body',)).items()}
    if want('props'):
        sprites = {n: load(f'props/{n}') for n in PROPS}
        sprites.update({n: load(f'gob/{n}') for n in ('eyeball', 'iris-day', 'iris-heart', 'iris-spiral', 'tooth-a', 'tooth-b', 'tooth-c')})
        data['props'] = atlas('props', sprites, 86)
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
            a = load(f'world/{n}')
            save(a[VALLEY_TOP:], os.path.join(PUBLIC, f'valley-{n}.webp'), 82)
    if want('cover'):
        save(shrink(cover(), 0.5), os.path.join(ROOT, 'public', 'images', 'games', 'candymadness.webp'), 88)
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
    elif group == 'tiles':
        for value in SPOTS:
            for kind, build in (('tile', tile), ('tag', tag)):
                reset(world=((1.0, 0.95, 1.0), 0.6))
                build(value)
                studio(0.62, 0.55)
                camera(1.5 if kind == 'tag' else 1.05, 1.05 if kind == 'tile' else 0.6, 150)
                render(f'tiles/{kind}-{value}')
    elif group == 'bits':
        for name in names or SYMBOLS:
            for seed in range(3):
                reset(world=((1.0, 0.92, 0.95), 0.6))
                bit(name, seed)
                studio(0.4, 0.62)
                camera(0.42, 0.42, 150)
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
            shot_world(name)
    elif group == 'pack':
        pack(names)


main()
