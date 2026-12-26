"""
Spiñata's art: a paper fiesta. Everything is folded crepe, tissue fringe, papel
picado and cardboard: the burro (a jointed paper puppet with moods), the symbols,
the box the reels hang in, the plaza by day and by night, the lettering, the cover.

    B=/Applications/Blender.app/Contents/MacOS/Blender
    $B -b --factory-startup -P art/blender/slots/spinata.py -- <group> [names…]

Groups: burro, symbols, props, box, letters, digits, plaza, cover, pack. Raw PNGs land in
$SPINATA_OUT (default /tmp/spinata); `pack` trims, shades and packs them into
public/slots/spinata and writes app/utils/slots/spinata-atlas.json. The lettering font is
the @fontsource woff file, unpacked to ttf here. A full run takes about ten minutes.
"""
import bpy, bmesh, json, math, os, random, struct, sys, zlib
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Vector, Euler, Matrix
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
OUT = os.environ.get('SPINATA_OUT', '/tmp/spinata')
SAMPLES = int(os.environ.get('SPINATA_SAMPLES', '96'))
os.makedirs(OUT, exist_ok=True)

# --- palette -----------------------------------------------------------------------
PINK, ORANGE, YELLOW, TEAL, PURPLE, LIME = '#f51f6d', '#ff7a12', '#ffc61a', '#0fb5a6', '#8a35d8', '#57b81f'
KRAFT, KRAFT_DARK, CREAM, INK = '#c98f55', '#8f5c30', '#fff0d2', '#3a1430'


def linear(h):
    h = h.lstrip('#')
    out = []
    for i in (0, 2, 4):
        v = int(h[i:i + 2], 16) / 255
        out.append(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4)
    return (*out, 1)


def mix(a, b, t):
    a, b = a.lstrip('#'), b.lstrip('#')
    return '#' + ''.join(f'{round(int(a[i:i+2], 16) * (1 - t) + int(b[i:i+2], 16) * t):02x}' for i in (0, 2, 4))


# --- fonts --------------------------------------------------------------------------
def font(name='lilita-one-latin-400-normal'):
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
        pos = 12 + 16 * count
        directory, body = b'', b''
        for tag, chk, raw in tables:
            directory += struct.pack('>4sIII', tag, chk, pos + len(body), len(raw))
            body += raw + b'\0' * (-len(raw) % 4)
        open(path, 'wb').write(head + directory + body)
    return bpy.data.fonts.load(path, check_existing=True)


# --- materials: paper in three weights ---------------------------------------------------
_mats = {}


def _nodes(m):
    m.use_nodes = True
    t = m.node_tree
    return t, next(n for n in t.nodes if n.type == 'BSDF_PRINCIPLED'), next(n for n in t.nodes if n.type == 'OUTPUT_MATERIAL')


def _grain(t, b, scale, strength, stretch=(1, 1, 1)):
    """Fibre and crinkle as bump."""
    co = t.nodes.new('ShaderNodeTexCoord')
    mp = t.nodes.new('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = stretch
    n = t.nodes.new('ShaderNodeTexNoise')
    n.inputs['Scale'].default_value = scale
    n.inputs['Detail'].default_value = 5
    bump = t.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = strength
    bump.inputs['Distance'].default_value = 0.02
    t.links.new(co.outputs['Object'], mp.inputs['Vector'])
    t.links.new(mp.outputs['Vector'], n.inputs['Vector'])
    t.links.new(n.outputs['Fac'], bump.inputs['Height'])
    t.links.new(bump.outputs['Normal'], b.inputs['Normal'])


def card(color, grain=0.35, rough=0.78, emit=0.0):
    """Coloured card: matte, a little fibre."""
    key = ('card', color, grain, rough, emit)
    if key in _mats:
        return _mats[key]
    m = bpy.data.materials.new('card')
    t, b, _ = _nodes(m)
    b.inputs['Base Color'].default_value = linear(color)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Specular IOR Level'].default_value = 0.25
    if emit:
        b.inputs['Emission Color'].default_value = linear(color)
        b.inputs['Emission Strength'].default_value = emit
    if grain:
        _grain(t, b, 34, grain)
    _mats[key] = m
    return m


def tissue(through=0.38, emit=0.0):
    """Crepe and tissue: colour from the mesh's `Col`, light shines through."""
    key = ('tissue', through, emit)
    if key in _mats:
        return _mats[key]
    m = bpy.data.materials.new('tissue')
    t, b, out = _nodes(m)
    col = t.nodes.new('ShaderNodeAttribute')
    col.attribute_name = 'Col'
    b.inputs['Roughness'].default_value = 0.7
    b.inputs['Specular IOR Level'].default_value = 0.2
    b.inputs['Sheen Weight'].default_value = 0.15
    t.links.new(col.outputs['Color'], b.inputs['Base Color'])
    if emit:
        t.links.new(col.outputs['Color'], b.inputs['Emission Color'])
        b.inputs['Emission Strength'].default_value = emit
    tr = t.nodes.new('ShaderNodeBsdfTranslucent')
    t.links.new(col.outputs['Color'], tr.inputs['Color'])
    mx = t.nodes.new('ShaderNodeMixShader')
    mx.inputs[0].default_value = through
    t.links.new(b.outputs[0], mx.inputs[1])
    t.links.new(tr.outputs[0], mx.inputs[2])
    t.links.new(mx.outputs[0], out.inputs[0])
    _grain(t, b, 26, 0.3)
    _mats[key] = m
    return m


def kraft(color=KRAFT):
    """Corrugated board: brown card with a faint fluting showing through."""
    key = ('kraft', color)
    if key in _mats:
        return _mats[key]
    m = card(color, 0.5, 0.85).copy()
    _mats[key] = m
    return m


# --- scene ---------------------------------------------------------------------------
def reset(samples=None, transparent=True, world=((1.0, 0.93, 0.84), 0.55)):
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
    sc.render.film_transparent = transparent
    sc.render.use_persistent_data = True
    sc.view_settings.view_transform = 'Standard'
    sc.view_settings.exposure = 0.35
    try:
        sc.view_settings.look = 'Medium High Contrast'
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


def studio(k=1.0, power=1.0):
    """Low afternoon sun from the upper left, blue sky fill, a warm edge behind."""
    light((-3.4 * k, -4.0 * k, 4.6 * k), (0, 0, 0), 330 * k * k * power, 1.1 * k, (1, 0.93, 0.8))
    light((4.6 * k, -3.4 * k, 1.4 * k), (0, 0, 0), 80 * k * k * power, 3.0 * k, (0.72, 0.86, 1))
    light((3.0 * k, 4.2 * k, 3.6 * k), (0, 0, 0), 300 * k * k * power, 1.6 * k, (1, 0.8, 0.55))
    light((-4.2 * k, 3.0 * k, 0.4 * k), (0, 0, 0), 90 * k * k * power, 1.6 * k, (1, 0.6, 0.66))


def camera(width, height, px, center=(0, 0), elev=0.0, dist=30, lens=None, loc=None, aim=None):
    """Orthographic front camera: `width` × `height` units, `px` pixels a unit. Perspective with `lens`."""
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
        target = Vector((center[0], 0, center[1]))
        co.location = target + Vector((0, -math.cos(a), math.sin(a))) * dist
    cam.clip_end = 400
    return co


def spot(point):
    """Where a world point lands in the render, px from its top left."""
    sc = bpy.context.scene
    bpy.context.view_layer.update()
    v = world_to_camera_view(sc, sc.camera, Vector(point))
    return [round(v.x * sc.render.resolution_x, 1), round((1 - v.y) * sc.render.resolution_y, 1)]


def render(name):
    sc = bpy.context.scene
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA' if sc.render.film_transparent else 'RGB'
    sc.render.filepath = os.path.join(OUT, name + '.png')
    os.makedirs(os.path.dirname(sc.render.filepath), exist_ok=True)
    bpy.ops.render.render(write_still=True)
    print('[spinata]', name, flush=True)


# --- modelling ----------------------------------------------------------------------
FRONT = (math.pi / 2, 0, 0)


def finish(o, m, bevel=0.0, segments=3, smooth=True):
    if bevel:
        b = o.modifiers.new('b', 'BEVEL')
        b.width = bevel
        b.segments = segments
        b.limit_method = 'ANGLE'
        b.angle_limit = math.radians(40)
    if smooth:
        for p in o.data.polygons:
            p.use_smooth = True
    if m:
        o.data.materials.append(m)
    return o


def mesh(verts, faces, m, name='mesh', colors=None, bevel=0.0, smooth=False):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    if colors:
        a = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
        a.data.foreach_set('color', [c for rgba in colors for c in rgba])
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    bpy.context.view_layer.objects.active = o
    return finish(o, m, bevel, smooth=smooth)


def ball(loc, r, m, scale=(1, 1, 1), rot=(0, 0, 0), seg=48):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, segments=seg, ring_count=seg // 2, location=loc, rotation=rot)
    o = bpy.context.object
    o.scale = scale
    return finish(o, m)


def box(loc, size, m, bevel=0.02, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    o = bpy.context.object
    o.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return finish(o, m, min(bevel, min(size) / 2.02))


def cyl(loc, r, h, m, bevel=0.02, rot=(0, 0, 0), top=None, verts=72):
    if top is None:
        bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=h, vertices=verts, location=loc, rotation=rot)
    else:
        bpy.ops.mesh.primitive_cone_add(radius1=r, radius2=top, depth=h, vertices=verts, location=loc, rotation=rot)
    return finish(bpy.context.object, m, bevel)


def tube(points, r, m, cyclic=False, smooth=True, taper=None):
    cu = bpy.data.curves.new('tube', 'CURVE')
    cu.dimensions = '3D'
    cu.bevel_depth = r
    cu.bevel_resolution = 6
    cu.use_fill_caps = True
    s = cu.splines.new('NURBS' if smooth and len(points) > 2 else 'POLY')
    s.points.add(len(points) - 1)
    if smooth and len(points) > 2:
        s.order_u = 3
        s.use_endpoint_u = True
        s.resolution_u = 16
    for i, (p, q) in enumerate(zip(s.points, points)):
        p.co = (*q, 1)
        if taper:
            p.radius = taper[i]
    s.use_cyclic_u = cyclic
    o = bpy.data.objects.new('tube', cu)
    bpy.context.collection.objects.link(o)
    cu.materials.append(m)
    return o


def plate(points, y, depth, m, bevel=0.012):
    """Cut card facing the camera: points (x, z), its front at y, `depth` thick."""
    n = len(points)
    area = sum(points[i][0] * points[(i + 1) % n][1] - points[(i + 1) % n][0] * points[i][1] for i in range(n))
    if area < 0:
        points = points[::-1]
    verts = [(x, y, z) for x, z in points] + [(x, y + depth, z) for x, z in points]
    faces = [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))]
    for i in range(n):
        j = (i + 1) % n
        faces.append((j, i, i + n, j + n))
    o = mesh(verts, faces, m, 'plate', bevel=bevel)
    return o


def rounded(w, h, r, steps=8, cx=0, cz=0):
    pts = []
    for sx, sz, a0 in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)):
        for i in range(steps + 1):
            a = math.radians(a0 + 90 * i / steps)
            pts.append((cx + sx * (w / 2 - r) + r * math.cos(a), cz + sz * (h / 2 - r) + r * math.sin(a)))
    return pts


def circle(cx, cz, r, steps=72, rz=None):
    return [(cx + r * math.cos(i / steps * math.tau), cz + (rz or r) * math.sin(i / steps * math.tau)) for i in range(steps)]


class Group:
    """Collects everything modelled inside a `with`, so it can be moved as one."""
    def __enter__(self):
        self.before = set(bpy.data.objects)
        return self

    def __exit__(self, *_):
        self.objs = [o for o in bpy.data.objects if o not in self.before]

    def turn(self, pivot=(0, 0, 0), rot=(0, 0, 0), move=(0, 0, 0), scale=1.0):
        """Rotate (degrees) and scale about a point, then move."""
        bpy.context.view_layer.update()
        r = Euler([math.radians(a) for a in rot]).to_matrix().to_4x4()
        p = Vector(pivot)
        m = Matrix.Translation(p + Vector(move)) @ r @ Matrix.Scale(scale, 4) @ Matrix.Translation(-p)
        for o in self.objs:
            if o.parent is None:
                o.matrix_world = m @ o.matrix_world
        return self

    def hide(self, hidden=True):
        for o in self.objs:
            o.hide_render = hidden


# --- the crepe: fringe on anything ------------------------------------------------------------
class Tabs:
    """Thousands of little paper tabs in one mesh."""
    def __init__(self, seed=1):
        self.rng = random.Random(seed)
        self.verts, self.faces, self.cols = [], [], []

    def add(self, p, normal, down, w, length, color, lift=0.02, curl=0.35, steps=4, shade=0.1):
        rng = self.rng
        n, d = Vector(normal).normalized(), Vector(down).normalized()
        side = n.cross(d).normalized()
        n = d.cross(side) * -1 if d.cross(side).dot(n) < 0 else d.cross(side)
        length *= rng.uniform(0.9, 1.1)
        curl = curl * rng.uniform(0.45, 1.5)
        skew = rng.uniform(-0.1, 0.1)
        twist = rng.uniform(-0.35, 0.35)
        c = linear(color)
        k = 1 + rng.uniform(-shade, shade)
        base = len(self.verts)
        p = Vector(p) + n * lift
        for i in range(steps + 1):
            t = i / steps
            mid = p + d * (length * t * (1 - 0.18 * curl * t)) + n * (curl * length * t * t) + side * (skew * length * t)
            half = w * 0.5 * (1 - 0.1 * t)
            across = (side + n * twist * t).normalized()
            fade = k * (0.8 + 0.28 * t)
            for s in (-1, 1):
                self.verts.append(tuple(mid + across * half * s))
                self.cols.append((min(1, c[0] * fade), min(1, c[1] * fade), min(1, c[2] * fade), 1))
            if i:
                a = base + i * 2
                self.faces.append((a - 2, a - 1, a + 1, a))

    def build(self, through=0.38, emit=0.0):
        return mesh(self.verts, self.faces, tissue(through, emit), 'fringe', self.cols, smooth=True)


def solid(parts, voxel=0.06, smooth=6):
    """One smooth skin round some ellipsoids [(loc, (rx, ry, rz), rot°)…], as a mesh object."""
    objs = []
    for loc, r, *rot in parts:
        bpy.ops.mesh.primitive_uv_sphere_add(radius=1, segments=40, ring_count=24, location=loc, rotation=[math.radians(a) for a in (rot[0] if rot else (0, 0, 0))])
        o = bpy.context.object
        o.scale = r
        objs.append(o)
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    o = bpy.context.object
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    r = o.modifiers.new('r', 'REMESH')
    r.mode = 'VOXEL'
    r.voxel_size = voxel
    s = o.modifiers.new('s', 'SMOOTH')
    s.iterations = smooth
    bpy.ops.object.modifier_apply(modifier='r')
    bpy.ops.object.modifier_apply(modifier='s')
    return o


def fringed(o, color, row=0.13, w=0.085, length=0.24, curl=0.35, hang=0.45, seed=1, lift=0.015, top=None, bottom=None, step=720):
    """Cover a solid in rows of tabs, bottom to top. `color(row, z, point, normal)` picks each tab's paper."""
    bm = bmesh.new()
    bm.from_mesh(o.data)
    tree = BVHTree.FromBMesh(bm)
    zs = [v.co.z for v in bm.verts]
    lo, hi = min(zs) if bottom is None else bottom, max(zs) if top is None else top
    tabs = Tabs(seed)
    rng = tabs.rng
    rows = max(1, round((hi - lo) / row))
    for i in range(rows + 1):
        z = lo + (hi - lo) * i / rows - 0.004 if i else lo + 0.02
        near = [v.co for v in bm.verts if abs(v.co.z - z) < row]
        if len(near) < 3:
            continue
        cx = (min(v.x for v in near) + max(v.x for v in near)) / 2
        cy = (min(v.y for v in near) + max(v.y for v in near)) / 2
        ring = []
        for q in range(step):
            a = q / step * math.tau
            d = Vector((math.cos(a), math.sin(a), 0))
            hit = tree.ray_cast(Vector((cx, cy, z)) + d * 8, -d)
            if hit[0] is not None:
                ring.append((hit[0], hit[1]))
        if len(ring) < step * 0.5:
            continue
        run = rng.uniform(0, w)
        for q in range(len(ring)):
            p, n = ring[q]
            run += (ring[(q + 1) % len(ring)][0] - p).length
            if run < w * 0.86:
                continue
            run = 0
            if n.z > 0.995:
                n = Vector((n.x + 0.05, n.y, n.z)).normalized()
            slope = Vector((n.x * n.z, n.y * n.z, -(n.x ** 2 + n.y ** 2)))
            down = (slope.normalized() * (1 - hang) + Vector((0, 0, -1)) * hang) if slope.length > 1e-4 else Vector((0, 0, -1))
            if n.z < -0.2:
                down = Vector((n.x * 0.25, n.y * 0.25, -1))
                n = Vector((n.x, n.y, 0.0)) if Vector((n.x, n.y, 0)).length > 0.1 else Vector((p.x - cx, p.y - cy, 0.01))
            c = color(rows - i, z, p, n)
            if c:
                tabs.add(p, n, down, w * rng.uniform(0.92, 1.1), length, c, lift, curl)
    # The cap: a few turns of tabs over the crown.
    bm.free()
    return tabs.build()


def bands(*colors, each=2):
    """Horizontal stripes, `each` rows a colour, counted from the top."""
    return lambda i, z, p, n: colors[(i // each) % len(colors)]


def under(o, color):
    """The solid itself, a touch thinner and darker: what shows between the tabs."""
    s = o.modifiers.new('d', 'DISPLACE')
    s.strength = -0.03
    s.mid_level = 0
    o.data.materials.clear()
    o.data.materials.append(card(mix(color, '#5a1030', 0.35), 0))
    for p in o.data.polygons:
        p.use_smooth = True
    return o


def rosette(cx, cz, y, r, pleats, colors, m_depth=0.08, inner=0.0, scallop=False):
    """A pleated paper fan, opened all the way round, facing the camera."""
    verts, faces, cols = [], [], []
    n = pleats * 2
    for i in range(n):
        a = i / n * math.tau
        up = i % 2
        c = linear(colors[(i // 2) % len(colors)])
        k = 1.0 if up else 0.72
        rr = r * (1.0 if up or not scallop else 0.94)
        for q, rad in enumerate((max(inner, 0.02), rr)):
            verts.append((cx + math.cos(a) * rad, y - (m_depth if up else 0) * (0.35 + 0.65 * q), cz + math.sin(a) * rad))
            cols.append((c[0] * k, c[1] * k, c[2] * k, 1))
    for i in range(n):
        j = (i + 1) % n
        faces.append((i * 2, i * 2 + 1, j * 2 + 1, j * 2))
    return mesh(verts, faces, tissue(0.25), 'rosette', cols)


# --- the burro ---------------------------------------------------------------------------------
#: The puppet's window: x −2.7..2.3, z −1.95..3.85.
BURRO_W, BURRO_H, BURRO_PX = 5.0, 5.8, 150
FACES = ('calm', 'blink', 'happy', 'worried', 'panic', 'dizzy')
STRIPES = (PINK, ORANGE, YELLOW, TEAL)


def leg(x, y, seed, front):
    """One stubby leg with a card hoof, hanging from (x, y, −0.55)."""
    o = solid([((x, y, -0.75), (0.36, 0.36, 0.46)), ((x, y, -1.08), (0.33, 0.33, 0.36))], 0.05)
    under(o, ORANGE)
    fringed(o, bands(TEAL, YELLOW, ORANGE, PINK) if front else bands(TEAL, YELLOW, ORANGE, PINK), 0.125, 0.085, 0.22, 0.3, seed=seed, top=-0.42, bottom=-1.32)
    cyl((x, y, -1.48), 0.3, 0.26, card(PURPLE), 0.03)


def body():
    o = solid([((0.1, 0, 0.14), (1.2, 0.8, 0.86)), ((-0.6, 0, 0.28), (0.7, 0.72, 0.78)), ((0.72, 0, 0.16), (0.72, 0.76, 0.84))], 0.06, 8)
    under(o, PINK)
    fringed(o, bands(PINK, ORANGE, YELLOW, TEAL, PINK, ORANGE), 0.135, 0.092, 0.27, 0.32, seed=3)


def neck_and_head():
    # The neck leans forward out of the shoulders.
    n = solid([((-0.78, 0, 0.55), (0.52, 0.5, 0.62), (0, -26, 0)), ((-0.96, 0, 0.98), (0.48, 0.44, 0.56), (0, -26, 0))], 0.05)
    under(n, PINK)
    fringed(n, bands(PINK, ORANGE), 0.13, 0.088, 0.25, 0.3, seed=5, top=1.3, bottom=0.1)


def skull(face):
    """The head on its own: big, blunt and all eyes. Local: it looks down −y, chin at z 0."""
    o = solid([((0, 0.18, 0.92), (0.66, 0.66, 0.72)), ((0, -0.3, 0.42), (0.6, 0.62, 0.46)), ((0, -0.05, 0.62), (0.62, 0.62, 0.6))], 0.05, 8)
    under(o, PINK)
    # A cream card snout carries the mouth.
    ball((0, -0.42, 0.32), 0.5, card(mix(CREAM, YELLOW, 0.12)), (0.98, 1.08, 0.66))

    def paper(i, z, p, n):
        # Nothing hangs over the mouth.
        if p.y < -0.5 and abs(p.x) < 0.4 and z < 0.52:
            return None
        if z < 0.66 and p.y < -0.12:
            return CREAM if z > 0.52 else mix(CREAM, YELLOW, 0.25)
        return (PINK, PINK, ORANGE, ORANGE, PINK, PINK)[(i // 1) % 6] if z > 0.75 else (YELLOW if z > 0.45 else ORANGE)
    fringed(o, paper, 0.115, 0.08, 0.2, 0.26, seed=11, bottom=-0.02)
    # Nostrils: punched card.
    for d in (-1, 1):
        ball((d * 0.2, -0.99, 0.64), 0.095, card('#a02a5c'), (0.85, 0.5, 1.1), (0, math.radians(d * 14), 0))
    eyes(face)
    mouth(face)
    # The mane tumbles over its forehead.
    t = Tabs(21)
    for i in range(150):
        a = t.rng.uniform(-1.0, 1.0)
        yy = t.rng.uniform(-0.34, 0.75)
        c = t.rng.choice((TEAL, TEAL, mix(TEAL, '#0a6f78', 0.4), YELLOW))
        out = Vector((a * 0.8, -0.55 if yy < 0.1 else 0.4, 0.6))
        t.add((a * 0.2, yy, 1.62 - abs(yy) * 0.1), (0, 0, 1), out, 0.085, t.rng.uniform(0.34, 0.5), c, 0.05, 0.5 if yy > 0 else 0.28)
    t.build()


EYE = (0.27, -0.6, 1.08)


def eyes(face):
    white, ink = card('#fffaf0', 0.1), card(INK, 0.1)
    for d in (-1, 1):
        x, y, z = EYE[0] * d, EYE[1], EYE[2]
        r = {'panic': 0.31, 'worried': 0.28, 'blink': 0.27}.get(face, 0.27)
        # A rim of dark card, then the white.
        ball((x, y + 0.03, z), r + 0.045, card(PURPLE), (1, 0.42, 1.12))
        if face in ('blink', 'happy'):
            ball((x, y - 0.02, z), r, card(mix(PINK, '#ffffff', 0.18)), (1, 0.45, 1.1))
            curve = 0.13 if face == 'happy' else -0.09
            tube([(x + q * r * 0.72, y - 0.17 + abs(q) * 0.03, z - 0.02 + curve * (1 - q * q) - curve * 0.4) for q in (-1, -0.5, 0, 0.5, 1)], 0.03, ink)
            continue
        ball((x, y - 0.02, z), r, white, (1, 0.45, 1.1))
        if face == 'dizzy':
            pts = []
            for i in range(44):
                a = i / 43 * math.tau * 2.4
                rr = 0.02 + 0.2 * i / 43
                pts.append((x + math.cos(a * d) * rr, y - 0.165 + (rr / r) ** 2 * 0.09, z + math.sin(a * d) * rr * 1.08))
            tube(pts, 0.022, ink)
        # Lids: calm eyes are half shut with self-regard; worried ones slope.
        if face in ('calm', 'worried'):
            tilt = d * (-7 if face == 'calm' else 26)
            with Group() as g:
                bpy.ops.mesh.primitive_uv_sphere_add(radius=r + 0.03, segments=48, ring_count=32, location=(x, y - 0.025, z))
                lid = bpy.context.object
                lid.scale = (1, 0.46, 1.1)
                bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
                bm = bmesh.new()
                bm.from_mesh(lid.data)
                cut = 0.09 if face == 'calm' else 0.1
                nrm = Vector((math.sin(math.radians(tilt)), 0, math.cos(math.radians(tilt))))
                bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=nrm * cut, plane_no=nrm, clear_inner=True)
                bm.to_mesh(lid.data)
                bm.free()
                finish(lid, card(mix(PINK, '#8a1a5a', 0.15)))
    if face in ('worried', 'panic'):
        for d in (-1, 1):
            with Group() as g:
                box((d * 0.27, -0.66, 1.56), (0.36, 0.05, 0.075), card(PURPLE), 0.02)
            g.turn((d * 0.27, -0.66, 1.56), (0, d * 24, 0))


def mouth(face):
    dark, tooth, tongue = card('#6a1238', 0.1), card('#fffdf4', 0.1), card('#ff5c86', 0.2)
    y, z = -0.98, 0.3
    if face in ('happy', 'panic', 'dizzy'):
        w, h = (0.36, 0.25) if face == 'happy' else (0.26, 0.24) if face == 'panic' else (0.24, 0.2)
        pts = [(math.cos(a / 24 * math.tau) * w, z - 0.02 + math.sin(a / 24 * math.tau) * h * (0.75 if math.sin(a / 24 * math.tau) > 0 else 1)) for a in range(24)]
        plate(pts, y - 0.03, 0.12, dark, 0.02)
        plate(circle(0.05 if face != 'dizzy' else 0.12, z - h * 0.62, w * 0.55, 32, h * 0.36), y - 0.05, 0.04, tongue, 0.01)
        for d in (-1, 1):
            plate(rounded(0.16, 0.19, 0.03, cx=d * 0.087, cz=z + h * 0.52 - 0.07), y - 0.085, 0.05, tooth, 0.012)
    else:
        bend = 0.05 if face != 'worried' else -0.06
        tube([(q * 0.34, y - 0.01 + abs(q) * 0.08, z + 0.03 + bend * (q * q) * 1.6) for q in (-1, -0.6, -0.2, 0.2, 0.6, 1)], 0.026, dark)
        for d in (-1, 1):
            plate(rounded(0.15, 0.17, 0.03, cx=d * 0.082, cz=z - 0.045), y - 0.055, 0.05, tooth, 0.012)


def ear(d):
    """A long folded ear standing on (0, 0, 0)."""
    o = solid([((0, 0, 0.42), (0.17, 0.09, 0.5)), ((0, 0, 0.62), (0.2, 0.09, 0.46))], 0.035, 4)
    under(o, ORANGE)
    fringed(o, lambda i, z, p, n: YELLOW if n.y < -0.3 and abs(p.x) < 0.11 and 0.2 < z < 0.95 else PINK if i % 4 < 2 else ORANGE, 0.1, 0.07, 0.17, 0.25, seed=31 + d)


def tail():
    t = Tabs(41)
    tube([(0, 0, 0), (0.2, 0, 0.06), (0.36, 0, -0.1)], 0.045, card(ORANGE))
    for i in range(170):
        a = t.rng.uniform(0, math.tau)
        c = t.rng.choice((TEAL, YELLOW, PINK, TEAL, ORANGE))
        t.add((0.36 + math.cos(a) * 0.06, math.sin(a) * 0.06, -0.06 - t.rng.uniform(0, 0.14)), (math.cos(a), math.sin(a), 0), (math.cos(a) * 0.45, math.sin(a) * 0.4, -1), 0.085, t.rng.uniform(0.5, 0.85), c, 0.01, 0.16)
    t.build()


#: Where each part joins, in the puppet's own frame (before its three-quarter turn).
YAW = 24
JOINT = {'head': (-1.12, 0, 1.16), 'ear-l': (-0.33, 0.3, 1.5), 'ear-r': (0.33, 0.3, 1.5), 'tail': (1.34, 0, 0.5),
         'leg-fl': (-0.6, -0.34, -0.42), 'leg-fr': (-0.42, 0.46, -0.42), 'leg-bl': (0.72, -0.34, -0.42), 'leg-br': (0.86, 0.46, -0.42), 'knot': (0.2, 0, 0.98)}
HEAD_YAW, HEAD_SIZE = 38, 1.3


def burro_part(name):
    """Model one part where it belongs on the turned puppet."""
    face = name[5:] if name.startswith('head-') else 'calm'
    with Group() as g:
        if name == 'body':
            body()
            neck_and_head()
        elif name.startswith('leg'):
            x, y, _ = JOINT[name]
            leg(x, y, sum(map(ord, name)), name[4] == 'f')
        elif name == 'tail':
            with Group() as t:
                tail()
            t.turn((0, 0, 0), (0, 0, 0), JOINT['tail'])
        elif name.startswith('ear'):
            d = -1 if name[-1] == 'l' else 1
            with Group() as e:
                ear(d)
            x, y, z = JOINT[name]
            e.turn((0, 0, 0), (-6, d * 20, 0), (x, y, z - 0.62 + 0.0))
            head_place(e)
        else:
            with Group() as h:
                skull(face)
            h.turn((0, 0, 0), (0, 0, 0), (0, 0, -0.62))
            head_place(h)
    g.turn((0, 0, 0), (0, 0, YAW))
    return g


def head_place(g):
    # The head is modelled looking at the viewer: turn it to look past them to the left, a little down.
    g.turn((0, 0, 0), (4, 0, -HEAD_YAW - YAW + 14), JOINT['head'], HEAD_SIZE)


def turned(p, yaw=YAW):
    a = math.radians(yaw)
    return (p[0] * math.cos(a) - p[1] * math.sin(a), p[0] * math.sin(a) + p[1] * math.cos(a), p[2])


BURRO = ('body', 'tail', 'leg-fl', 'leg-fr', 'leg-bl', 'leg-br', 'ear-l', 'ear-r', *(f'head-{f}' for f in FACES))


def head_point(p):
    """A point on the skull (its local frame) in the world."""
    m = Euler([math.radians(a) for a in (4, 0, -HEAD_YAW - YAW + 14)]).to_matrix()
    q = Vector(JOINT['head']) + m @ (Vector((p[0], p[1], p[2] - 0.62)) * HEAD_SIZE)
    return turned(q)


def shot_burro(names):
    for name in names:
        reset(world=((1.0, 0.92, 0.86), 0.6))
        parts = BURRO[:9] if name == 'all' else (name,)
        for part in parts:
            burro_part(part)
        studio(1.5, 0.72)
        camera(BURRO_W, BURRO_H, BURRO_PX, center=(-0.2, 0.95), elev=4)
        render(f'burro/{name}')
        spots = {k: spot(turned(v)) for k, v in JOINT.items() if not k.startswith('ear')}
        for d, k in ((-1, 'l'), (1, 'r')):
            spots[f'ear-{k}'] = spot(head_point((JOINT[f'ear-{k}'][0], 0.3, 1.5)))
            spots[f'eye-{k}'] = spot(head_point((EYE[0] * d, EYE[1] - 0.14, EYE[2])))
        json.dump(spots, open(os.path.join(OUT, 'burro', 'spots.json'), 'w'))


# --- cut paper ----------------------------------------------------------------------------------
def cut(outer, holes, y, depth, m):
    """Card with punched holes: closed outlines of (x, z), its front at y."""
    cu = bpy.data.curves.new('cut', 'CURVE')
    cu.dimensions = '2D'
    cu.fill_mode = 'BOTH'
    cu.extrude = depth / 2
    for loop in (outer, *holes):
        sp = cu.splines.new('POLY')
        sp.points.add(len(loop) - 1)
        for p, (x, z) in zip(sp.points, loop):
            p.co = (x, z, 0, 1)
        sp.use_cyclic_u = True
    o = bpy.data.objects.new('cut', cu)
    bpy.context.collection.objects.link(o)
    o.rotation_euler = FRONT
    o.location = (0, y + depth / 2, 0)
    cu.materials.append(m)
    return o


def petal(cx, cz, a, r0, r1, w):
    """A drop-shaped hole pointing outwards at angle a."""
    pts = []
    for i in range(16):
        t = i / 16 * math.tau
        u = (r0 + r1) / 2 + math.cos(t) * (r1 - r0) / 2
        v = math.sin(t) * w * (0.65 + 0.35 * math.cos(t))
        pts.append((cx + math.cos(a) * u - math.sin(a) * v, cz + math.sin(a) * u + math.cos(a) * v))
    return pts


def glyphs(s, size, m=None, extrude=0.05, bevel=0.012, offset=0.0, loc=(0, 0, 0), align='CENTER'):
    cu = bpy.data.curves.new('text', 'FONT')
    cu.body = s
    cu.font = font()
    cu.size = size
    cu.extrude = extrude
    cu.bevel_depth = bevel
    cu.bevel_resolution = 2
    cu.offset = offset
    cu.align_x = align
    cu.align_y = 'CENTER'
    cu.resolution_u = 8
    o = bpy.data.objects.new('text', cu)
    bpy.context.collection.objects.link(o)
    o.location = loc
    o.rotation_euler = FRONT
    if m:
        cu.materials.append(m)
    return o


def layered(s, size, color, z=0.0, x=0.0, back=None, mid=None):
    """A letter of stacked card: brown board, a pale sheet, the colour on top."""
    glyphs(s, size, card(back or '#a9703c', 0.5), 0.09, 0.012, size * 0.05, (x, 0.2, z - size * 0.012))
    glyphs(s, size, card(mid or mix(color, '#ffffff', 0.72), 0.2), 0.035, 0.008, size * 0.032, (x, 0.05, z))
    return glyphs(s, size, card(color, 0.4), 0.06, 0.016, size * -0.004, (x, -0.08, z))


def width_of(s, size):
    o = glyphs(s, size, align='LEFT')
    bpy.context.view_layer.update()
    lo, hi = o.bound_box[0][0], o.bound_box[4][0]
    bpy.data.objects.remove(o)
    return lo, hi


def word(s, size, colors, arc=0.0, gap=0.06, draw=None):
    """Letters side by side, each its own colour, on a gentle arc. Returns the width."""
    spots, x = [], 0
    for ch in s:
        if ch == ' ':
            x += size * 0.24
            continue
        lo, hi = width_of(ch, size)
        spots.append((ch, x, hi - lo))
        x += hi - lo + size * gap
    total = x - size * gap
    rng = random.Random(len(s))
    for i, (ch, left, w) in enumerate(spots):
        with Group() as g:
            (draw or layered)(ch, size, colors[i % len(colors)])
        cx = left + w / 2 - total / 2
        t = cx / (total / 2)
        g.turn((0, 0, 0), (0, math.degrees(math.atan(2 * arc * t / (total / 2))) + rng.uniform(-3, 3), 0), (cx, -0.02 * (i % 2), arc * (1 - t * t) + rng.uniform(-0.02, 0.02) * size))
    return total


def banner(s, y, z, w, color, size=0.42, h=0.46):
    """A folded paper ribbon with a word on it."""
    dark = card(mix(color, '#2a0a30', 0.4))
    for d in (-1, 1):
        plate([(d * (w / 2 - 0.16), z - h / 2 - 0.1), (d * (w / 2 + 0.24), z - h / 2 - 0.1), (d * (w / 2 + 0.1), z - 0.1), (d * (w / 2 + 0.24), z + h / 2 - 0.1), (d * (w / 2 - 0.16), z + h / 2 - 0.1)], y + 0.1, 0.03, dark)
    plate(rounded(w, h, 0.05, cz=z), y, 0.05, card(color))
    glyphs(s, size, card('#fffaf0', 0.1), 0.02, 0.006, 0, (0, y - 0.03, z + 0.01))


# --- the symbols ---------------------------------------------------------------------------------
#: One cell is 164 × 148 design px, rendered at twice that.
SYM_W, SYM_H, SYM_PX = 3.0, 2.7, 109.33
LETTERS5 = {'ace': ('A', '#ee2a5b'), 'king': ('K', '#f07a12'), 'queen': ('Q', '#8a3fe0'), 'jack': ('J', '#1787dd'), 'ten': ('10', '#2ba457')}


def flower():
    """A tissue dahlia: rings of cupped petals."""
    t = Tabs(7)
    rings = ((1.12, 20, '#f0185f', 0.5), (0.98, 18, PINK, 0.5), (0.8, 16, '#ff4f86', 0.46), (0.62, 13, ORANGE, 0.4), (0.44, 11, '#ffa41c', 0.34), (0.27, 8, YELLOW, 0.26))
    for q, (r, n, color, w) in enumerate(rings):
        for i in range(n):
            a = (i + 0.5 * (q % 2)) / n * math.tau + t.rng.uniform(-0.04, 0.04)
            petal3(a, r * t.rng.uniform(0.95, 1.05), w, color, -q * 0.12, 0.2 + q * 0.13, t)
    t.build(0.3)
    for i in range(26):
        a, r = i * 2.4, 0.045 * math.sqrt(i)
        ball((math.cos(a) * r, -0.95, math.sin(a) * r), 0.05, card(YELLOW if i % 3 else '#fff3b0'), seg=12)
    for a in (205, 335, 270):
        a = math.radians(a)
        with Group() as g:
            plate([(0, 0), (0.24, 0.34), (0.2, 0.7), (0, 1.0), (-0.2, 0.7), (-0.24, 0.34)], 0.3, 0.03, card(LIME))
        g.turn((0, 0, 0), (0, 90 - math.degrees(a), 0), (math.cos(a) * 0.42, 0, math.sin(a) * 0.42))


def petal3(a, r, w, color, y, lift, t):
    """One cupped petal from the centre outwards; `lift` stands it up towards the viewer."""
    c = linear(color)
    k = 1 + t.rng.uniform(-0.09, 0.09)
    out, side = Vector((math.cos(a), 0, math.sin(a))), Vector((-math.sin(a), 0, math.cos(a)))
    base = len(t.verts)
    n, m = 8, 6
    for i in range(n + 1):
        u = i / n
        half = w / 2 * math.sin(math.pi * min(1, 0.12 + u * 0.8)) ** 0.7 if u < 1 else w * 0.1
        for j in range(m + 1):
            v = j / m * 2 - 1
            p = out * (r * u) + side * (half * v) + Vector((0, y - lift * u * 0.9 - (v * v) * 0.09 + u ** 3 * 0.22, 0))
            t.verts.append(tuple(p))
            shade = k * (0.62 + 0.5 * u) * (1 - 0.1 * abs(v) + 0.05 * math.cos(v * 14))
            t.cols.append((min(1, c[0] * shade), min(1, c[1] * shade), min(1, c[2] * shade), 1))
    for i in range(n):
        for j in range(m):
            q = base + i * (m + 1) + j
            t.faces.append((q, q + 1, q + m + 2, q + m + 1))


def lathe(profile, m, steps=96, ribs=0, depth=0.0, squash=1.0):
    """Spin (r, z) round the upright axis, fluted when `ribs`."""
    verts, faces, n = [], [], len(profile)
    for i in range(steps):
        a = i / steps * math.tau
        k = 1 - depth * (0.5 - 0.5 * math.cos(a * ribs)) if ribs else 1
        for r, z in profile:
            verts.append((r * k * math.cos(a), r * k * math.sin(a) * squash, z))
    for i in range(steps):
        j = (i + 1) % steps
        for k in range(n - 1):
            faces.append((i * n + k, j * n + k, j * n + k + 1, i * n + k + 1))
    return mesh(verts, faces, m, 'lathe', smooth=not ribs)


def dome(r, z0, z1, n=10):
    return [(r * math.cos(i / n * math.pi / 2), z0 + (z1 - z0) * math.sin(i / n * math.pi / 2)) for i in range(n + 1)]


def cactus():
    green = card('#4fb52a', 0.3)
    with Group() as g:
        lathe([(0.02, -0.2), (0.4, -0.2), (0.45, 0.2), *dome(0.45, 0.75, 1.32)], green, 160, 11, 0.22)
        for d, z, h in ((-1, 0.18, 0.72), (1, 0.42, 0.62)):
            with Group() as arm:
                lathe([(0.02, 0), (0.22, 0), (0.24, 0.2), *dome(0.24, h - 0.2, h + 0.06)], green, 96, 8, 0.24)
            arm.turn((0, 0, 0), (0, 0, 0), (d * 0.86, 0, z))
            with Group() as elbow:
                lathe([(0.21, 0), (0.21, 0.62)], green, 96, 8, 0.24)
                ball((0, 0, 0), 0.215, green, seg=24)
            elbow.turn((0, 0, 0), (0, d * 90 * -1, 0), (d * 0.86, 0, z + 0.03))
        rng = random.Random(4)
        for i in range(24):
            a, z = rng.uniform(-math.pi, 0), rng.uniform(0.0, 1.0)
            x, y = math.cos(a) * 0.46, math.sin(a) * 0.46
            for q in (-35, 35):
                box((x, y - 0.02, z), (0.012, 0.012, 0.13), card('#fffbe0', 0), 0, (0, math.radians(q), 0))
    with Group() as f:
        t = Tabs(3)
        for q, (r, n, c, w) in enumerate(((0.42, 9, PINK, 0.26), (0.3, 7, '#ff6fa0', 0.2))):
            for i in range(n):
                petal3(i / n * math.tau + q * 0.3, r, w, c, -q * 0.06, 0.18, t)
        t.build(0.3)
        ball((0, -0.2, 0), 0.09, card(YELLOW), seg=20)
    f.turn((0, 0, 0), (-38, 12, 0), (0.1, -0.12, 1.34))
    # Its pot: card, a fringe round the rim.
    lathe([(0.02, -1.12), (0.44, -1.12), (0.58, -0.36), (0.66, -0.36), (0.68, -0.14), (0.52, -0.14), (0.5, -0.2)], card(ORANGE, 0.4))
    t = Tabs(9)
    for q, c in enumerate((TEAL, YELLOW)):
        for i in range(48):
            a = i / 48 * math.tau
            t.add((math.cos(a) * (0.69 - q * 0.01), math.sin(a) * (0.69 - q * 0.01), -0.32 + q * 0.13), (math.cos(a), math.sin(a), 0), (0, 0, -1), 0.088, 0.24, c, 0.01, 0.25)
    t.build()


def sombrero():
    straw, dark = card('#ffc834', 0.6), card(PURPLE)
    with Group() as g:
        lathe([(0.02, 0.02), (0.6, 0.0), (0.95, -0.04), (1.22, 0.06), (1.36, 0.26), (1.33, 0.3), (1.18, 0.12), (0.92, 0.03), (0.62, 0.07), (0.6, 0.12), (0.56, 0.4), *[(r * 1.0, z) for r, z in dome(0.52, 0.55, 1.12)]], straw)
        lathe([(0.625, 0.08), (0.63, 0.1), (0.6, 0.34), (0.585, 0.35)], dark)
        for i in range(18):
            a = i / 18 * math.tau
            with Group() as z:
                plate([(-0.09, -0.08), (0.09, -0.08), (0, 0.09)], 0, 0.02, card(YELLOW if i % 2 else TEAL), 0)
            z.turn((0, 0, 0), (0, 0, math.degrees(a) + 90), (math.cos(a) * 0.63, math.sin(a) * 0.63, 0.21))
        t = Tabs(12)
        for q, (r, z, c) in enumerate(((1.36, 0.27, PINK), (1.3, 0.24, ORANGE))):
            for i in range(92):
                a = i / 92 * math.tau
                t.add((math.cos(a) * r, math.sin(a) * r, z), (math.cos(a), math.sin(a), 0.25), (math.cos(a) * 0.5, math.sin(a) * 0.5, -1), 0.092, 0.24, c, 0.012, 0.25)
        t.build()
        lathe([(0.02, 1.02), (0.2, 1.02), (0.12, 1.2), (0.02, 1.24)], dark)
    g.turn((0, 0, 0), (17, -7, 0), (0, 0, -0.42), 0.98)


def maracas():
    for d, c, stripe in ((1, TEAL, YELLOW), (-1, ORANGE, PINK)):
        with Group() as g:
            o = solid([((0, 0, 0.72), (0.5, 0.5, 0.6)), ((0, 0, 0.44), (0.36, 0.36, 0.5))], 0.05)
            under(o, c)
            fringed(o, lambda i, z, p, n, c=c, stripe=stripe: stripe if i % 5 in (2, 3) else c, 0.12, 0.085, 0.2, 0.24, seed=5 + d)
            cyl((0, 0, -0.55), 0.1, 1.15, kraft('#d99a58'), 0.03, top=0.085)
            cyl((0, 0, -1.12), 0.135, 0.12, card(PURPLE), 0.03)
            t = Tabs(8)
            for i in range(26):
                a = i / 26 * math.tau
                t.add((math.cos(a) * 0.12, math.sin(a) * 0.12, -0.04), (math.cos(a), math.sin(a), 0), (math.cos(a) * 0.4, math.sin(a) * 0.4, -1), 0.06, t.rng.uniform(0.28, 0.42), PURPLE if i % 2 else stripe, 0, 0.1)
            t.build()
        g.turn((0, 0, -0.1), (0, d * 33, 0), (d * 0.12, d * 0.3, -0.06), 1.06)


def paper_lantern(color, lit, r=0.95, z=0.0, pleats=17, squash=0.92):
    """A round lantern folded in rings, hung on its cap."""
    n = pleats * 6
    prof = []
    for i in range(n + 1):
        a = -math.pi / 2 * 0.8 + i / n * math.pi * 0.8
        prof.append((r * math.cos(a) * (1 + 0.035 * math.cos(i / 6 * math.tau)), z + r * squash * math.sin(a)))
    m = card(color, 0.12, 0.8, lit)
    lathe(prof, m, 72)
    rim = prof[-1]
    for s in (-1, 1):
        cyl((0, 0, z + s * (rim[1] - z + 0.03)), rim[0] * 1.05, 0.12, card(PURPLE), 0.025)


def star_pinata():
    """The seven-point star: a fringed ball, card cones, a tassel on every point."""
    colors = (PINK, YELLOW, TEAL, ORANGE, PURPLE, LIME, '#1787dd')
    for i in range(7):
        a = math.radians(90 + i * 360 / 7)
        with Group() as g:
            c = colors[i]
            lathe([(0.02, 1.4), (0.34, 0.3), (0.3, 0.24)], card(c, 0.4))
            t = Tabs(50 + i)
            for q in range(6):
                z = 0.4 + q * 0.15
                rr = 0.34 * (1.4 - z) / 1.1
                for j in range(max(6, round(rr * 72))):
                    b = j / max(6, round(rr * 72)) * math.tau
                    t.add((math.cos(b) * rr, math.sin(b) * rr, z), (math.cos(b), math.sin(b), 0.3), (math.cos(b) * 0.32, math.sin(b) * 0.32, -1), 0.082, 0.18, c if q % 2 else mix(c, '#ffffff', 0.45), 0.01, 0.2)
            for j in range(12):
                b = j / 12 * math.tau
                t.add((0, 0, 1.33), (math.cos(b), math.sin(b), 0.1), (math.cos(b) * 0.55, math.sin(b) * 0.55, 0.9 if math.sin(a) > -0.2 else 0.5), 0.055, 0.26, YELLOW if j % 2 else c, 0, 0.2)
            t.build()
        g.turn((0, 0, 0), (0, 90 - math.degrees(a), 0), (0, 0.05 * (i % 2), 0), 0.98)
    o = solid([((0, -0.1, 0), (0.46, 0.46, 0.46))], 0.05)
    under(o, PINK)
    fringed(o, bands(PINK, YELLOW, PINK, ORANGE, each=1), 0.12, 0.085, 0.19, 0.25, seed=60)


def shot_symbol(name):
    reset(world=((1.0, 0.94, 0.86), 0.6))
    elev, power = 8, 0.72
    if name in LETTERS5:
        ch, color = LETTERS5[name]
        elev = 0
        with Group() as g:
            if ch == '10':
                layered('1', 2.2, color, x=-0.62)
                layered('0', 2.2, color, x=0.42)
            else:
                layered(ch, 2.5, color)
        g.turn((0, 0, 0), (0, {'ace': -3, 'king': 3, 'queen': -2, 'jack': 4, 'ten': -2}[name], 0))
    elif name == 'flower':
        with Group() as g:
            flower()
        g.turn((0, 0, 0), (0, 0, 0), (0, 0, 0.09), 0.93)
        elev = 0
    elif name == 'cactus':
        with Group() as g:
            cactus()
        g.turn((0, 0, 0), (0, 0, 0), (0, 0, -0.2), 0.87)
    elif name == 'sombrero':
        with Group() as g:
            sombrero()
        g.turn((0, 0, 0), (0, 0, 0), (0, 0, 0.1), 0.94)
    elif name == 'maracas':
        maracas()
        elev = 0
    elif name == 'wild':
        with Group() as g:
            paper_lantern('#ff9f12', 0.22, 1.02, 0.12)
            t = Tabs(2)
            for i in range(40):
                a = i / 40 * math.tau
                t.add((math.cos(a) * 0.2, math.sin(a) * 0.2, -0.78), (math.cos(a), math.sin(a), 0), (0, 0, -1), 0.06, t.rng.uniform(0.4, 0.55), PINK if i % 2 else YELLOW, 0, 0.12)
            t.build()
            banner('WILD', -1.16, -0.02, 2.2, PINK, 0.62, 0.62)
        g.turn((0, 0, 0), (0, 0, 0), (0, 0, 0.1), 0.98)
        elev = 0
    elif name == 'scatter':
        with Group() as g:
            star_pinata()
        g.turn((0, 0, 0), (0, 0, 0), (0, 0, 0.02), 0.86)
        banner('FIESTA', -0.95, -0.92, 2.1, PURPLE, 0.5, 0.5)
        elev = 0
    elif name == 'bonus':
        rosette(0, 0.02, 0.9, 1.25, 26, (PURPLE, '#a558ec'))
        with Group() as g:
            skull('happy')
            for d in (-1, 1):
                with Group() as e:
                    ear(d)
                e.turn((0, 0, 0), (-6, d * 26, 0), (d * 0.36, 0.3, 1.36))
        g.turn((0, 0, 0.8), (6, 0, -20), (0, 0, -0.98), 0.93)
        elev = 0
    studio(1.1, power)
    camera(SYM_W, SYM_H, SYM_PX, elev=elev)
    render(f'symbols/{name}')


SYMBOLS = ('ten', 'jack', 'queen', 'king', 'ace', 'maracas', 'cactus', 'sombrero', 'flower', 'wild', 'scatter', 'bonus')


# --- small things --------------------------------------------------------------------------------
FLAGS = (PINK, ORANGE, YELLOW, TEAL, PURPLE, LIME)
LANTERNS = {'pink': '#ff3f82', 'orange': '#ff8a1c', 'yellow': '#ffc928', 'teal': '#1ec3b0', 'violet': '#a35bf0'}


def papel(i):
    """One sheet of papel picado, hanging from its top edge at z 0."""
    w, h, n = 1.0, 0.86, 5
    outer = [(-w / 2, 0), (-w / 2, -h + 0.12)]
    for q in range(n):
        cx = -w / 2 + (q + 0.5) * w / n
        outer += [(cx + math.cos(math.pi + t / 6 * math.pi) * w / n / 2, -h + 0.12 + math.sin(math.pi + t / 6 * math.pi) * 0.12) for t in range(7)]
    outer += [(w / 2, 0)]
    holes = []
    cz = -0.42
    if i % 3 == 0:
        holes += [petal(0, cz, a / 8 * math.tau, 0.08, 0.25, 0.05) for a in range(8)] + [circle(0, cz, 0.035, 12)]
    elif i % 3 == 1:
        holes += [petal(0, cz, math.pi / 4 + a / 4 * math.tau, 0.05, 0.27, 0.085) for a in range(4)] + [petal(0, cz, a / 4 * math.tau, 0.16, 0.28, 0.035) for a in range(4)]
    else:
        holes += [petal(0, cz, a / 12 * math.tau, 0.13, 0.27, 0.028) for a in range(12)] + [circle(0, cz, 0.075, 16)]
    for d in (-1, 1):
        holes += [petal(d * 0.36, cz + q, math.pi / 2, -0.055, 0.055, 0.03) for q in (-0.24, 0, 0.24)]
        holes += [petal(d * 0.36, -0.1, 0, -0.06, 0.06, 0.02), petal(d * 0.13, -0.1, 0, -0.06, 0.06, 0.02)]
    return outer, holes


def candy(name):
    if name in ('sweet-pink', 'sweet-teal', 'sweet-yellow'):
        c = {'pink': PINK, 'teal': TEAL, 'yellow': YELLOW}[name[6:]]
        ball((0, 0, 0), 0.3, card(c, 0.1, 0.3), (1.12, 0.9, 1))
        for q in (-0.13, 0.07):
            with Group() as g:
                bpy.ops.mesh.primitive_torus_add(major_radius=0.29, minor_radius=0.034, location=(q, 0, 0), rotation=(0, math.radians(68), 0))
                finish(bpy.context.object, card('#fffaf0', 0))
        for d in (-1, 1):
            t = Tabs(3)
            verts, faces, cols = [(d * 0.27, 0, 0)], [], [linear(mix(c, '#401030', 0.2))]
            for i in range(17):
                a = math.radians(-46 + 92 * i / 16)
                verts.append((d * (0.27 + math.cos(a) * 0.36), -0.05 if i % 2 else 0.05, math.sin(a) * 0.36))
                cols.append(linear(mix(c, '#ffffff', 0.35 if i % 2 else 0.05)))
            for i in range(1, 17):
                faces.append((0, i, i + 1) if d < 0 else (0, i + 1, i))
            mesh(verts, faces, tissue(0.3), 'twist', cols)
    elif name == 'lolly':
        cyl((0, 0.05, -0.42), 0.035, 0.7, card('#fffaf0', 0), 0)
        cyl((0, 0, 0.16), 0.36, 0.16, card('#fffaf0', 0, 0.3), 0.06, FRONT)
        pts = [(math.cos(i / 60 * math.tau * 2.6) * 0.33 * i / 60, -0.09, 0.16 + math.sin(i / 60 * math.tau * 2.6) * 0.33 * i / 60) for i in range(61)]
        tube(pts, 0.042, card(PINK, 0, 0.3))
    elif name == 'mint':
        cyl((0, 0, 0), 0.34, 0.2, card('#fffaf0', 0, 0.3), 0.08, FRONT)
        for i in range(6):
            a0 = i / 6 * math.tau
            plate([(0.05 * math.cos(a0), 0.05 * math.sin(a0))] + [(0.31 * math.cos(a0 + q * 0.09), 0.31 * math.sin(a0 + q * 0.09)) for q in range(7)], -0.112, 0.02, card(ORANGE if i % 2 else PINK, 0, 0.3))
    elif name == 'star':
        plate([((0.38 if i % 2 == 0 else 0.19) * math.sin(i / 10 * math.tau), (0.38 if i % 2 == 0 else 0.19) * math.cos(i / 10 * math.tau)) for i in range(10)], -0.09, 0.18, card(YELLOW, 0, 0.3), 0.06)
    elif name == 'gum':
        lathe([(0.02, -0.26), (0.28, -0.26), (0.31, -0.2), *dome(0.3, -0.05, 0.3)], card('#7ecb2c', 0, 0.3))


CANDY = ('sweet-pink', 'sweet-teal', 'sweet-yellow', 'lolly', 'mint', 'star', 'gum')


def shot_prop(name):
    kind, _, arg = name.partition(':')
    reset(world=((1.0, 0.94, 0.86), 0.65))
    if kind == 'flag':
        i = int(arg)
        outer, holes = papel(i)
        cut(outer, holes, 0, 0.012, card(FLAGS[i], 0.5))
        studio(0.5, 0.7)
        camera(1.06, 0.96, 160, center=(0, -0.43))
    elif kind == 'lantern':
        color, lit = arg.split('-')
        c = LANTERNS[color]
        paper_lantern(c if lit == 'on' else mix(c, '#7a5a8a', 0.28), 0.2 if lit == 'on' else 0, 0.5, 0, 11)
        t = Tabs(2)
        for i in range(20):
            a = i / 20 * math.tau
            t.add((math.cos(a) * 0.09, math.sin(a) * 0.09, -0.42), (math.cos(a), math.sin(a), 0), (0, 0, -1), 0.045, t.rng.uniform(0.2, 0.28), c, 0, 0.1)
        t.build(0.38, 0.5 if lit == 'on' else 0)
        studio(0.6, 0.62)
        camera(1.2, 1.4, 120, center=(0, -0.1))
    elif kind == 'candy':
        with Group() as g:
            candy(arg)
        g.turn((0, 0, 0), (0, {'lolly': 18}.get(arg, -12), 0))
        studio(0.5, 0.75)
        camera(1.5, 1.5, 88, center=(0, 0))
    elif kind == 'scrap':
        # A torn piece of hide, fringe and all.
        i = int(arg)
        o = solid([((0, 0, 0), (0.42, 0.14, 0.34)), ((0.2 * (i % 2 * 2 - 1), 0, 0.1), (0.3, 0.12, 0.3))], 0.035, 3)
        under(o, (PINK, ORANGE, YELLOW, TEAL)[i])
        c = (PINK, ORANGE, YELLOW, TEAL)
        fringed(o, bands(c[i], c[(i + 1) % 4], each=2), 0.12, 0.09, 0.22, 0.3, seed=i)
        studio(0.6, 0.72)
        camera(1.5, 1.4, 90, center=(0, -0.05))
    elif kind == 'stick':
        cyl((0, 0, 0), 0.115, 4.4, card(YELLOW), 0.04, top=0.095)
        for c, off in ((PINK, 0), (TEAL, math.pi)):
            pts = [(math.cos(off + i / 260 * math.tau * 8) * 0.112, math.sin(off + i / 260 * math.tau * 8) * 0.112, -2.15 + 4.3 * i / 260) for i in range(261)]
            tube(pts, 0.045, card(c), smooth=False)
        t = Tabs(6)
        for z in (-1.35, -1.95):
            for i in range(34):
                a = i / 34 * math.tau
                t.add((math.cos(a) * 0.13, math.sin(a) * 0.13, z), (math.cos(a), math.sin(a), 0), (math.cos(a) * 0.3, math.sin(a) * 0.3, -1), 0.06, t.rng.uniform(0.35, 0.5), (PINK, YELLOW, TEAL, ORANGE)[i % 4], 0, 0.12)
        t.build()
        studio(1.2, 0.7)
        camera(0.9, 5.2, 110, center=(0, -0.05))
    elif kind == 'sun':
        # Fans on fans: the sun (and by night the moon) is one big party rosette.
        a, b, c = ('#ff9d12', '#ffb925', '#ffd64a') if arg == 'day' else ('#8f86d8', '#b9b1f2', '#efe9ff')
        rosette(0, 0, 0.5, 2.5, 44, (a, mix(a, b, 0.5)), 0.16)
        rosette(0, 0, 0.15, 1.95, 36, (b, mix(b, c, 0.5)), 0.14)
        rosette(0, 0, -0.2, 1.36, 28, (c, mix(c, '#ffffff', 0.4)), 0.12)
        cyl((0, -0.4, 0), 0.5, 0.06, card(mix(c, '#ffffff', 0.45)), 0.02, FRONT)
        studio(2.2, 0.62)
        camera(5.3, 5.3, 100)
    elif kind == 'fan':
        # A white fan the client tints: fireworks and badges.
        rosette(0, 0, 0, 1, 20, ('#ffffff', '#e4e0ea'), 0.09)
        studio(0.9, 0.62)
        camera(2.1, 2.1, 80)
    elif kind == 'badge':
        rosette(0, 0, 0.2, 1.24, 28, (PURPLE, '#a558ec'), 0.1)
        rosette(0, 0, 0.0, 1.0, 24, (YELLOW, '#ffdc66'), 0.09)
        cyl((0, -0.14, 0), 0.8, 0.05, card('#fffaf0', 0.2), 0.015, FRONT)
        cyl((0, -0.2, 0), 0.74, 0.05, card('#4a1a78', 0.3), 0.015, FRONT)
        for d in (-1, 1):
            plate([(d * 0.08, -0.7), (d * 0.52, -0.6), (d * 0.68, -1.62), (d * 0.42, -1.42), (d * 0.2, -1.66)], 0.3, 0.03, card(PINK))
        studio(1.1, 0.66)
        camera(2.7, 3.0, 110, center=(0, -0.2))
    elif kind == 'cloud':
        i = int(arg)
        blobs = (((-0.95, 0, 0.42), (-0.35, 0.28, 0.56), (0.4, 0.18, 0.5), (1.0, -0.02, 0.36)), ((-0.6, 0, 0.36), (0, 0.2, 0.46), (0.62, 0, 0.34)))[i]
        for q, (color, dy, k) in enumerate((('#e9f3ee', 0.12, 1.12), ('#ffffff', 0, 1.0))):
            for n, (x, z, r) in enumerate(blobs):
                cyl((x, dy - n * 0.012, z * k), r * k, 0.06, card(color, 0.2), 0.02, FRONT)
            box(((blobs[0][0] + blobs[-1][0]) / 2, dy - 0.05, -0.2 * k), ((blobs[-1][0] - blobs[0][0]) + 0.3 * k, 0.06, 0.32 * k), card(color, 0.2), 0.02)
        studio(1.1, 0.66)
        camera(3.2, 1.7, 90, center=(0.02, 0.14))
    render('props/' + name.replace(':', '-'))


PROPS = (*(f'flag:{i}' for i in range(6)), *(f'lantern:{c}-{l}' for c in LANTERNS for l in ('on', 'off')), *(f'candy:{c}' for c in CANDY),
         *(f'scrap:{i}' for i in range(4)), 'stick', 'sun:day', 'sun:night', 'fan', 'badge', 'cloud:0', 'cloud:1')


# --- the box the reels hang in ------------------------------------------------------------------------
#: Design px: the window is 820 × 444 (five cells of 164 × 148), boards of 46 at its sides, 84 over it, 62 under it.
CELL_W, CELL_H = 164, 148
WIN_W, WIN_H = CELL_W * 5, CELL_H * 3
SIDE, HEAD, FOOT = 46, 84, 62
BOX_W, BOX_H = WIN_W + SIDE * 2 + 72, WIN_H + HEAD + FOOT + 50
PXU = 100


def flutes(x, z, w, h, y, m, vertical=False, pitch=0.105):
    """Bare corrugated board: a sheet of little waves."""
    verts, faces = [], []
    span = h if not vertical else w
    n = max(8, round(span / pitch * 8))
    for i in range(n + 1):
        t = i / n
        dy = -0.035 * (0.5 + 0.5 * math.cos(t * span / pitch * math.tau))
        for s_ in (0, 1):
            verts.append((x + (w * s_ if not vertical else w * t), y + dy, z + (h * t if not vertical else h * s_)))
        if i:
            a = i * 2
            faces.append((a - 2, a - 1, a + 1, a))
    return mesh(verts, faces, m, 'flutes', smooth=True)


def wobble(points, amount, seed):
    """Scissor work: never quite straight."""
    rng = random.Random(seed)
    return [(x + rng.uniform(-amount, amount), z + rng.uniform(-amount, amount)) for x, z in points]


def frame():
    """Kraft board, bare flutes down the sides, a tissue fringe along the top."""
    u = 1 / PXU
    w, h = WIN_W * u, WIN_H * u
    side, head, foot = SIDE * u, HEAD * u, FOOT * u
    board, deep = kraft('#c98e54'), kraft('#ab6f3a')
    x0, x1, z0, z1 = -w / 2, w / 2, 0, h
    # The box behind: its inner walls give the window depth.
    for d in (-1, 1):
        box((d * (w / 2 + 0.05), 0.35, h / 2), (0.1, 0.9, h + 0.2), deep, 0.01)
    box((0, 0.35, z1 + 0.05), (w + 0.2, 0.9, 0.1), deep, 0.01)
    box((0, 0.35, z0 - 0.05), (w + 0.2, 0.9, 0.1), deep, 0.01)
    for d in (-1, 1):
        cx = d * (w / 2 + side / 2)
        plate(wobble([(cx - side / 2 - 0.03, z0 - foot), (cx + side / 2 + 0.03, z0 - foot), (cx + side / 2 + 0.03, z1 + head * 0.8), (cx - side / 2 - 0.03, z1 + head * 0.8)], 0.012, 3 + d), 0.0, 0.08, board, 0.015)
        flutes(cx - side * 0.27, z0 - 0.02, side * 0.54, h + 0.1, -0.012, deep)
    # The foot: a wide board with a paper strip taped on for the words.
    plate(wobble([(x0 - side - 0.14, z0 - foot), (x1 + side + 0.14, z0 - foot), (x1 + side + 0.14, z0 - 0.0), (x0 - side - 0.14, z0 - 0.0)], 0.014, 8), -0.09, 0.09, board, 0.015)
    flutes(x0 - side - 0.12, z0 - foot - 0.075, w + side * 2 + 0.24, 0.085, -0.06, deep, True, 0.09)
    strip_w = w * 0.86
    plate(wobble(rounded(strip_w, 0.4, 0.03, 2, 0, z0 - foot / 2), 0.008, 5), -0.115, 0.02, card(CREAM, 0.6), 0.004)
    for d, c in ((-1, PINK), (1, TEAL)):
        with Group() as g:
            plate([(-0.32, -0.12), (0.32, -0.12), (0.32, 0.12), (-0.32, 0.12)], -0.14, 0.012, card(c, 0.2), 0)
            for q in range(5):
                plate([(-0.26 + q * 0.13 - 0.02, -0.12), (-0.26 + q * 0.13 + 0.03, -0.12), (-0.26 + q * 0.13 + 0.05, 0.12), (-0.26 + q * 0.13, 0.12)], -0.143, 0.004, card(mix(c, '#ffffff', 0.55), 0), 0)
        g.turn((0, 0, 0), (0, d * 62, 0), (d * strip_w / 2, 0, z0 - foot / 2))
    # The head: three rows of fringe on a board.
    plate([(x0 - side - 0.1, z1 + 0.02), (x1 + side + 0.1, z1 + 0.02), (x1 + side + 0.1, z1 + head), (x0 - side - 0.1, z1 + head)], -0.06, 0.1, board, 0.015)
    t = Tabs(5)
    span = w + side * 2 + 0.24
    for q, c in enumerate((TEAL, YELLOW, ORANGE, PINK)):
        n = round(span / 0.105)
        for i in range(n):
            t.add((-span / 2 + (i + 0.5) * span / n, -0.08 - q * 0.02, z1 + 0.25 + q * 0.185), (0, -1, 0), (0, 0, -1), 0.108, 0.29, c, 0.01, 0.3)
    t.build(0.25)
    plate([(-span / 2, z1 + head - 0.07), (span / 2, z1 + head - 0.07), (span / 2, z1 + head + 0.035), (-span / 2, z1 + head + 0.035)], -0.22, 0.1, kraft('#c78a4e'), 0.02)
    # A fan on each corner.
    for d in (-1, 1):
        cx, cz = d * (w / 2 + side * 0.62), z1 + head * 0.42
        rosette(cx, cz, -0.36, 0.52, 20, (YELLOW, '#ffdb66') if d < 0 else (PINK, '#ff5c95'), 0.08)
        rosette(cx, cz, -0.5, 0.33, 16, (PURPLE, '#a558ec') if d < 0 else (YELLOW, '#ffdb66'), 0.06)
        cyl((cx, -0.62, cz), 0.115, 0.04, card(CREAM), 0.01, FRONT)


def paper_back(night):
    """What the reels run on: crepe, one long sheet a reel, twine between them."""
    u = 1 / PXU
    c = '#fff1cf' if not night else '#3a2478'
    for i in range(5):
        x = (i - 2) * CELL_W * u
        verts, faces, cols = [], [], []
        n, rows = 40, 30
        rng = random.Random(i)
        phase = [rng.uniform(0, 6) for _ in range(4)]
        for q in range(n + 1):
            v = q / n * 2 - 1
            for j in range(rows + 1):
                z = j / rows * WIN_H * u
                y = 0.5 + 0.32 * (1 - v * v) + 0.012 * math.sin(q * 1.9 + phase[0] + math.sin(z * 3 + phase[1])) + 0.008 * math.sin(q * 3.1 + z * 1.4 + phase[2])
                verts.append((x + v * CELL_W * u / 2, y, z))
                cols.append(linear(c))
        for q in range(n):
            for j in range(rows):
                a = q * (rows + 1) + j
                faces.append((a, a + rows + 1, a + rows + 2, a + 1))
        mesh(verts, faces, tissue(0.05), 'back', cols, smooth=True)
        if night:
            for _ in range(26):
                ball((x + rng.uniform(-0.7, 0.7), 0.72, rng.uniform(0.1, WIN_H * u - 0.1)), rng.uniform(0.008, 0.02), card('#ffe9a8', 0, emit=3), seg=10)
    twine = card('#d8a35c' if not night else '#8a63c8')
    for i in range(1, 5):
        x = (i - 2.5) * CELL_W * u
        for off in (0, math.pi):
            tube([(x + math.cos(off + j * 0.8) * 0.022, 0.42 + math.sin(off + j * 0.8) * 0.022, j * 0.04 - 0.1) for j in range(120)], 0.02, twine, smooth=False)


def shot_box(name):
    u = 1 / PXU
    if name.startswith('back'):
        night = name == 'back-night'
        reset(world=((1.0, 0.95, 0.88), 0.62 if night else 0.42))
        paper_back(night)
        light((-2, -6, 9), (0, 0.6, 2), 480 if night else 370, 3, (1, 0.94, 0.84))
        camera(WIN_W * u, WIN_H * u, PXU * 1.25, center=(0, WIN_H * u / 2))
    elif name == 'frame':
        reset(world=((1.0, 0.94, 0.86), 0.5))
        frame()
        light((-7, -9, 11), (0, 0, 2), 1500, 2.4, (1, 0.93, 0.8))
        light((9, -7, 4), (0, 0, 2), 330, 6, (0.75, 0.86, 1))
        camera(BOX_W * u, BOX_H * u, PXU * 1.6, center=(0, (WIN_H + HEAD - FOOT) * u / 2))
    else:
        reset(world=((1.0, 0.94, 0.86), 0.62))
        ui(name)
    render(f'box/{name}')


def ui(name):
    """The pieces the page lays its own type on."""
    if name == 'board':
        # The table edge: kraft with bare flutes along its top.
        plate(rounded(4, 2, 0.12), 0, 0.1, kraft('#d8a066'), 0.03)
        w = 4 - 0.3
        flutes(-w / 2, 0.8, w, 0.085, -0.03, kraft('#b97b42'), True, 0.09)
        view = (4.08, 2.08, 100, (0, 0))
    elif name == 'table':
        flutes(-6, 0.0, 12, 0.13, -0.05, kraft('#b97b42'), True, 0.1)
        box((0, 0.1, 0.17), (12, 0.4, 0.1), kraft('#e0aa70'), 0.02)
        box((0, 0.1, -1.0), (12, 0.2, 2.0), kraft('#d8a066'), 0.0)
        view = (8, 1.6, 120, (0, -0.55))
    elif name == 'tag':
        plate(rounded(2.6, 1, 0.16), 0.05, 0.03, card('#b9824c', 0.3), 0.01)
        plate(rounded(2.5, 0.9, 0.13), -0.02, 0.03, card('#fff4dc', 0.6), 0.01)
        view = (2.72, 1.12, 100, (0, 0))
    elif name == 'ticket':
        w, h = 3.0, 1.0
        outer = []
        teeth = 6
        outer += [(-w / 2, -h / 2), (w / 2, -h / 2)]
        for i in range(teeth * 4 + 1):
            z = -h / 2 + i / (teeth * 4) * h
            outer.append((w / 2 - 0.05 * abs(math.sin(i / 4 * math.pi)), z))
        outer += [(w / 2, h / 2), (-w / 2, h / 2)]
        for i in range(teeth * 4 + 1):
            z = h / 2 - i / (teeth * 4) * h
            outer.append((-w / 2 + 0.05 * abs(math.sin(i / 4 * math.pi)), z))
        plate(outer, 0, 0.05, card(PINK, 0.5), 0.012)
        plate(rounded(w - 0.32, h - 0.2, 0.06), -0.014, 0.01, card('#ffffff', 0), 0)
        plate(rounded(w - 0.36, h - 0.24, 0.05), -0.022, 0.01, card(PINK, 0.4), 0)
        view = (3.1, 1.12, 100, (0, 0))
    elif name == 'button':
        cyl((0, 0.05, 0), 0.5, 0.06, card('#b9824c', 0.3), 0.012, FRONT)
        cyl((0, -0.03, 0), 0.46, 0.05, card('#fff4dc', 0.5), 0.012, FRONT)
        view = (1.08, 1.08, 110, (0, 0))
    elif name == 'spin-fan':
        rosette(0, 0, 0.2, 1.3, 30, (PINK, '#ff4a88'), 0.12)
        rosette(0, 0, -0.02, 0.98, 24, (YELLOW, '#ffdc66'), 0.1)
        view = (2.68, 2.68, 130, (0, 0))
    else:
        cyl((0, 0.02, 0), 0.68, 0.06, card('#ff9a1c', 0.3), 0.015, FRONT)
        cyl((0, -0.06, 0), 0.62, 0.06, card('#fff7e4', 0.5), 0.015, FRONT)
        view = (1.44, 1.44, 130, (0, 0))
    if name == 'table':
        # One even sun: the strip repeats across the page.
        sun = bpy.data.lights.new('sun', 'SUN')
        sun.energy, sun.color, sun.angle = 1.9, (1, 0.93, 0.8), 0.1
        o = bpy.data.objects.new('sun', sun)
        bpy.context.scene.collection.objects.link(o)
        o.rotation_euler = (math.radians(48), 0, math.radians(-14))
    else:
        studio(1.4 if name in ('board', 'tag', 'ticket') else 0.9, 0.55 if name in ('ticket', 'spin-fan', 'board') else 0.4)
    camera(*view[:3], center=view[3])


BOX = ('frame', 'back-day', 'back-night', 'board', 'table', 'tag', 'ticket', 'button', 'spin-fan', 'spin-cap')

# --- the plaza --------------------------------------------------------------------------------------------
LAND_W, LAND_H = 1920, 1080
CAM = dict(lens=36, loc=(0, -24, 3.2), aim=(0, 0, 3.2))


def at(px, py, y):
    """The world point `y` deep that shows at (px, py) of the picture."""
    k = (y + 24) / 36 * 36 / LAND_W
    return ((px - LAND_W / 2) * k, y, 3.2 - (py - LAND_H / 2) * k)


def ridge(points, y, color, seed, depth=0.18):
    """A range of card mountains: picture points, closed off below the frame."""
    rng = random.Random(seed)
    out = []
    for (x0, z0), (x1, z1) in zip(points, points[1:]):
        n = max(2, round(abs(x1 - x0) / 55))
        for i in range(n):
            t = i / n
            out.append((x0 + (x1 - x0) * t + rng.uniform(-9, 9), z0 + (z1 - z0) * t + rng.uniform(-7, 7)))
    out.append(points[-1])
    loop = [at(-160, 1250, y), *(at(px, py, y) for px, py in out), at(2080, 1250, y)]
    return plate([(p[0], p[2]) for p in loop], y, depth, card(color, 0.3), 0.02)


def arch(cx, z0, w, h, n=14):
    return [(cx - w / 2, z0), (cx + w / 2, z0)] + [(cx + math.cos(i / n * math.pi) * w / 2, z0 + h - w / 2 + math.sin(i / n * math.pi) * w / 2) for i in range(n + 1)]


def house(px, py, y, w, h, color, trim, night, roof='step', doors=1, glow='#ffc24a'):
    """A card house front standing at a picture point: a coloured wall, a roof line, arched openings."""
    k = (y + 24) / LAND_W
    x, _, z = at(px, py, y)
    w, h = w * k, h * k
    lit = card(glow, 0, emit=3.2) if night else card('#7a3b52', 0)
    if roof == 'step':
        top = [(x + w / 2, z + h * 0.86), (x + w * 0.3, z + h * 0.86), (x + w * 0.3, z + h * 0.95), (x + w * 0.14, z + h * 0.95), (x + w * 0.14, z + h * 1.04), (x - w * 0.14, z + h * 1.04), (x - w * 0.14, z + h * 0.95), (x - w * 0.3, z + h * 0.95), (x - w * 0.3, z + h * 0.86), (x - w / 2, z + h * 0.86)]
    elif roof == 'curl':
        top = [(x + math.cos(i / 16 * math.pi) * w / 2, z + h * 0.84 + math.sin(i / 16 * math.pi) * h * 0.22) for i in range(17)]
    else:
        top = [(x + w / 2, z + h), (x - w / 2, z + h)]
    plate([(x - w / 2, z - 2), (x + w / 2, z - 2), *top], y, 0.25, card(color, 0.3), 0.02)
    plate([(x - w / 2 - 0.05, z + h * 0.74), (x + w / 2 + 0.05, z + h * 0.74), (x + w / 2 + 0.05, z + h * 0.79), (x - w / 2 - 0.05, z + h * 0.79)], y - 0.08, 0.1, card(trim), 0.01)
    for i in range(doors):
        cx = x + (i - (doors - 1) / 2) * w / doors
        dw = min(w * 0.3, w / doors * 0.52)
        plate(arch(cx, z - 0.02, dw * 1.36, h * 0.5), y - 0.05, 0.06, card(trim), 0.01)
        plate(arch(cx, z - 0.02, dw, h * 0.44), y - 0.075, 0.04, lit, 0)
    for i in range(max(2, doors)):
        cx = x + (i - (max(2, doors) - 1) / 2) * w / max(2, doors)
        plate(arch(cx, z + h * 0.56, w * 0.11, h * 0.13), y - 0.06, 0.05, lit, 0)


def church(px, py, y, k, night):
    """The mission: two bell towers, a dome, a pleated rose window."""
    s_ = (y + 24) / LAND_W * k
    x, _, z = at(px, py, y)
    lit = card('#ffc24a', 0, emit=3.4) if night else card('#8a3f52', 0)
    wall, trim = card('#fff0d8', 0.3), card(PINK)
    cyl((x, y + 0.7, z + 205 * s_), 62 * s_, 60 * s_, card(TEAL), 0.02)
    o = ball((x, y + 0.7, z + 232 * s_), 64 * s_, card(TEAL))
    o.scale.z = 0.95
    for q in range(12):
        a = q / 12 * math.tau
        tube([(x + math.cos(a) * math.cos(b) * 65 * s_, y + 0.7 + math.sin(a) * math.cos(b) * 65 * s_, z + 232 * s_ + math.sin(b) * 62 * s_) for b in (0, 0.4, 0.8, 1.2, 1.55)], 2.4 * s_, card(YELLOW))
    for bar in ((0, 306, 5, 36), (0, 312, 20, 5)):
        box((x + bar[0] * s_, y + 0.7, z + bar[1] * s_), (bar[2] * s_, 0.06, bar[3] * s_), card(YELLOW), 0.01)
    plate([(x - 92 * s_, z - 2), (x + 92 * s_, z - 2), (x + 92 * s_, z + 150 * s_), (x + 56 * s_, z + 168 * s_), (x + 40 * s_, z + 196 * s_), (x, z + 212 * s_), (x - 40 * s_, z + 196 * s_), (x - 56 * s_, z + 168 * s_), (x - 92 * s_, z + 150 * s_)], y, 0.3, wall, 0.02)
    for d in (-1, 1):
        cx = x + d * 112 * s_
        plate([(cx - 30 * s_, z - 2), (cx + 30 * s_, z - 2), (cx + 30 * s_, z + 226 * s_), (cx - 30 * s_, z + 226 * s_)], y - 0.12, 0.42, wall, 0.02)
        for h in (150, 224):
            box((cx, y - 0.16, z + h * s_), (72 * s_, 0.5, 9 * s_), trim, 0.015)
        plate(arch(cx, z + 166 * s_, 28 * s_, 48 * s_), y - 0.15, 0.05, lit, 0)
        ball((cx, y - 0.2, z + 184 * s_), 8.5 * s_, card(YELLOW), (1, 1, 1.15))
        o = ball((cx, y - 0.02, z + 230 * s_), 30 * s_, card(ORANGE), (1, 0.8, 0.95))
        box((cx, y, z + 268 * s_), (4 * s_, 0.05, 26 * s_), card(YELLOW), 0.01)
    rosette(x, z + 128 * s_, y - 0.06, 30 * s_, 16, (PINK, ORANGE), 0.05)
    if night:
        cyl((x, y - 0.14, z + 128 * s_), 13 * s_, 0.03, lit, 0, FRONT)
    plate(arch(x, z - 0.02, 74 * s_, 92 * s_), y - 0.05, 0.05, trim, 0.01)
    plate(arch(x, z - 0.02, 54 * s_, 80 * s_), y - 0.08, 0.05, lit, 0)


def saguaro(px, py, y, k, color):
    s_ = (y + 24) / LAND_W * k
    x, _, z = at(px, py, y)
    m = card(color, 0.3)

    def stem(cx, z0, z1, r):
        lathe_at((cx, y, 0), [(r, z0), *[(a, b) for a, b in dome(r, z1 - r, z1)]], m, 9)
    stem(x, z - 1, z + 300 * s_, 36 * s_)
    for d, z0, h in ((-1, 90, 120), (1, 130, 100)):
        stem(x + d * 78 * s_, z + z0 * s_, z + (z0 + h) * s_, 22 * s_)
        tube([(x, y, z + (z0 + 4) * s_), (x + d * 58 * s_, y, z + (z0 - 6) * s_), (x + d * 78 * s_, y, z + (z0 + 16) * s_)], 20 * s_, m)
    t = Tabs(2)
    for q, (rr, n, c) in enumerate(((44, 9, PINK), (30, 7, '#ff7aa8'))):
        for i in range(n):
            petal3(i / n * math.tau + q * 0.3, rr * s_, 26 * s_, c, -q * 0.05, 0.1, t)
    with Group() as g:
        t.build(0.3)
        ball((0, -0.1, 0), 9 * s_, card(YELLOW))
    g.turn((0, 0, 0), (-25, 0, 0), (x, y - 40 * s_, z + 300 * s_))


def lathe_at(loc, profile, m, ribs):
    o = lathe(profile, m, ribs * 12, ribs, 0.2)
    o.location = loc
    return o


def agave(px, py, y, k, color, seed):
    """A fan of folded paper leaves."""
    rng = random.Random(seed)
    s_ = (y + 24) / LAND_W * k
    x, _, z = at(px, py, y)
    for row, n, size in ((1, 9, 1.0), (0, 7, 0.72)):
        for i in range(n):
            a = math.radians(12 + 156 * i / (n - 1) + rng.uniform(-4, 4))
            length, half = 170 * s_ * size * rng.uniform(0.85, 1.1), 20 * s_ * size
            c = linear(mix(color, '#ffffff', 0.12 if row == 0 else 0))
            dark = [v * 0.72 for v in c[:3]] + [1]
            out, side = Vector((math.cos(a), 0, math.sin(a))), Vector((-math.sin(a), 0, math.cos(a)))
            verts, cols = [], []
            for q in range(7):
                u = q / 6
                w = half * math.sin(math.pi * (0.25 + 0.75 * u)) ** 0.8 if u < 1 else 0
                mid = out * (length * u) + Vector((x, y - 0.12 * (1 - row) - u * 0.25, z - u * u * length * 0.12))
                for e, yy, cc in ((-1, 0, dark), (0, 0.1, c), (1, 0, c)):
                    verts.append(tuple(mid + side * (w * e) + Vector((0, yy, 0))))
                    cols.append(cc)
            faces = []
            for q in range(6):
                for e in (0, 1):
                    b = q * 3 + e
                    faces.append((b, b + 1, b + 4, b + 3))
            mesh(verts, faces, tissue(0.1), 'leaf', cols)


def plaza(night):
    ridge([(-160, 610), (120, 470), (330, 585), (560, 420), (820, 600), (1010, 500), (1180, 590), (1420, 440), (1650, 590), (1830, 480), (2080, 600)], 16, '#f58fb0', 1)
    ridge([(-160, 690), (200, 560), (480, 690), (760, 590), (1060, 700), (1260, 610), (1500, 700), (1760, 570), (2080, 690)], 12, '#ff7f6a', 2)
    ridge([(-160, 740), (260, 700), (700, 760), (1100, 690), (1500, 745), (1900, 680), (2080, 720)], 8, '#ffab3d', 3)
    # The town climbs the hill behind the piñata.
    house(1150, 800, 5.6, 120, 150, '#1fc0b0', '#fff0d8', night, 'step')
    house(1265, 806, 5.2, 130, 120, '#ffd23f', PINK, night, 'flat', 2)
    church(1545, 800, 4.6, 1.0, night)
    house(1335, 822, 3.6, 120, 165, '#ff5c95', '#fff0d8', night, 'curl')
    house(1735, 815, 3.8, 150, 140, '#ff8a2a', '#fff0d8', night, 'step', 2)
    house(1865, 822, 3.2, 140, 185, '#8f55e0', YELLOW, night, 'curl')
    house(60, 812, 4.4, 160, 150, '#ff8a2a', '#fff0d8', night, 'step', 2)
    house(200, 822, 3.6, 130, 190, '#1fc0b0', PINK, night, 'curl')
    house(420, 815, 4.0, 190, 130, '#ff5c95', YELLOW, night, 'flat', 3)
    house(700, 818, 4.0, 170, 160, '#ffd23f', TEAL, night, 'step', 2)
    house(930, 818, 4.2, 190, 140, '#8f55e0', '#fff0d8', night, 'curl', 2)
    ridge([(-160, 850), (300, 820), (900, 836), (1400, 812), (2080, 842)], 1.6, '#4fae45', 4)
    ridge([(-160, 900), (500, 868), (1100, 890), (1700, 858), (2080, 880)], -1.5, '#2f9a7a', 5)
    # Close by, at both edges.
    saguaro(1850, 940, -5, 1.15, '#3f9d38')
    saguaro(66, 950, -5, 1.0, '#3f9d38')
    agave(1660, 940, -6, 0.9, '#23a88f', 1)
    agave(1440, 935, -5.4, 0.62, '#7cc242', 2)
    agave(230, 950, -6, 0.9, '#23a88f', 3)
    agave(1160, 940, -6, 0.7, '#23a88f', 4)
    if night:
        light((-10, -10, 16), (2, 6, 2), 2600, 5, (0.42, 0.46, 1))
        light((14, -4, 10), (2, 6, 3), 900, 5, (0.9, 0.35, 0.9))
        light((6.5, -3, 2.4), (6.5, 5, 3.5), 420, 5, (1, 0.6, 0.25))
    else:
        light((-16, -13, 17), (2, 6, 2), 7200, 3.2, (1, 0.88, 0.68))
        light((16, -12, 8), (2, 6, 3), 1500, 9, (0.72, 0.85, 1))
        light((8, 24, 12), (6, 4, 4), 3600, 6, (1, 0.7, 0.45))


def shot_plaza(name):
    night = name == 'night'
    reset(world=((0.3, 0.26, 0.75), 0.4) if night else ((1.0, 0.9, 0.84), 0.55), samples=SAMPLES * 2)
    plaza(night)
    camera(LAND_W, LAND_H, 1, **CAM)
    render(f'plaza/{name}')


# --- lettering -------------------------------------------------------------------------------------------
RAINBOW = (PINK, ORANGE, '#ffb800', TEAL, PURPLE)
WORDS = {
    'fiesta': ('¡FIESTA!', RAINBOW), 'pinata': ('¡PIÑATA!', (PINK, ORANGE)), 'whack': ('WHACK IT!', (PINK, PURPLE)),
    'big': ('BIG WIN', (PINK, ORANGE)), 'mega': ('MEGA WIN', (TEAL, '#1787dd')), 'insane': ('INSANE WIN', (PURPLE, PINK)), 'max': ('MAX WIN', RAINBOW),
    'total': ('TOTAL WIN', (ORANGE, '#ffb800'))
}
DIGITS = {**{str(i): str(i) for i in range(10)}, 'dot': '.', 'comma': ',', 'k': 'K', 'm': 'm', 'b': 'B', 'x': '×', 'plus': '+'}


def hairy(s, size, color, z=0.0, x=0.0):
    """A letter wearing the burro's coat: rows of tissue on a card letter."""
    glyphs(s, size, card('#a9703c', 0.5), 0.1, 0.012, size * 0.06, (x, 0.26, z - size * 0.02))
    glyphs(s, size, card('#fff8ea', 0.2), 0.03, 0.008, size * 0.045, (x, 0.1, z))
    o = glyphs(s, size, card(mix(color, '#5a1030', 0.12), 0), 0.05, 0.0, 0, (x, -0.02, z))
    bpy.context.view_layer.update()
    ev = o.evaluated_get(bpy.context.evaluated_depsgraph_get())
    me = ev.to_mesh()
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.transform(o.matrix_world)
    tree = BVHTree.FromBMesh(bm)
    xs, zs = [v.co.x for v in bm.verts], [v.co.z for v in bm.verts]
    row, w = size * 0.05, size * 0.034
    t = Tabs(sum(map(ord, s)))
    rows = int((max(zs) - min(zs)) / row) + 1
    for i in range(rows):
        zz = min(zs) + size * 0.03 + i * row
        c = color if (i // 3) % 2 else mix(color, '#ffffff', 0.16)
        for j in range(int((max(xs) - min(xs)) / w) + 1):
            xx = min(xs) + (j + 0.5) * w
            hit = tree.ray_cast(Vector((xx, -3, zz)), Vector((0, 1, 0)))
            if hit[0] is None:
                continue
            t.add((xx, hit[0].y, zz), (0, -1, 0), (0, 0, -1), w * 1.05, size * 0.082, c, 0.008, 0.34)
    bm.free()
    t.build(0.2)


def shot_letters(name):
    reset(world=((1.0, 0.94, 0.86), 0.7))
    if name == 'logo':
        total = word('SPIÑATA', 2.0, (PINK, ORANGE, YELLOW, TEAL, PINK, ORANGE, PURPLE), 0.2, 0.055, hairy)
        studio(2.0, 0.62)
        camera(total + 0.9, 3.0, 1000 / (total + 0.9), center=(0, 0.2))
    else:
        s, colors = WORDS[name]
        total = word(s, 1.7, colors, 0.18, 0.07)
        studio(2.0, 0.62)
        camera(total + 0.8, 2.6, min(170, 960 / (total + 0.8)), center=(0, 0.1))
    render(f'letters/{name}')


def shot_digit(name):
    reset(world=((1.0, 0.94, 0.86), 0.75))
    ch = DIGITS[name]
    lo, hi = width_of(ch, 1.7)
    layered(ch, 1.7, '#ffd23c', back='#4a1a78', mid=PINK)
    studio(0.9, 0.6)
    camera(hi - lo + 0.5, 1.9, 100)
    render(f'digits/{name}')


# --- the lobby cover ---------------------------------------------------------------------------------------
def cover():
    """Key art: the moment before the stick lands."""
    reset(world=((0.55, 0.88, 0.9), 0.62), transparent=False, samples=SAMPLES * 2)
    bpy.context.scene.view_settings.exposure = -0.12
    plaza(False)
    # Sky and sun behind the hills.
    x, y, z = at(960, 300, 30)
    bpy.ops.mesh.primitive_plane_add(size=1, location=(x, y, z), rotation=FRONT)
    sky = bpy.context.object
    sky.scale = (80, 60, 1)
    sky.data.materials.append(card('#4fc6cc', 0, emit=0.35))
    x, y, z = at(1370, 470, 22)
    with Group() as sun:
        rosette(0, 0, 0.5, 2.5, 44, ('#ff9d12', '#ffab1c'), 0.16)
        rosette(0, 0, 0.15, 1.95, 36, ('#ffb925', '#ffc63a'), 0.14)
        rosette(0, 0, -0.2, 1.36, 28, ('#ffd64a', '#ffe27a'), 0.12)
    sun.turn((0, 0, 0), (0, 0, 0), (x, y, z), 5.0)
    # Him, very close.
    with Group() as hero:
        for part in ('body', 'tail', 'leg-fl', 'leg-fr', 'leg-bl', 'leg-br', 'ear-l', 'ear-r', 'head-panic'):
            burro_part(part)
        for d in (-1, 1):
            ball(head_point((EYE[0] * d - 0.03, EYE[1] - 0.17, EYE[2] + 0.02)), 0.12, card(INK, 0, 0.4), (1, 1, 1))
    x, y, z = at(1420, 700, -12)
    hero.turn((0, 0, 0), (0, 14, 0), (x, y, z - 0.35), 1.2)
    tube([(x + 0.6, y, z + 0.6), (x + 1.3, y + 0.3, z + 7)], 0.09, kraft('#d8a35c'), smooth=False)
    # The stick on its way.
    with Group() as stick:
        cyl((0, 0, 0), 0.115, 4.4, card(YELLOW), 0.04, top=0.095)
        for c, off in ((PINK, 0), (TEAL, math.pi)):
            tube([(math.cos(off + i / 260 * math.tau * 8) * 0.112, math.sin(off + i / 260 * math.tau * 8) * 0.112, -2.15 + 4.3 * i / 260) for i in range(261)], 0.045, card(c), smooth=False)
    x, y, z = at(470, 800, -13)
    stick.turn((0, 0, 0), (0, 58, 0), (x, y, z), 1.42)
    with Group() as sign:
        word('SPIÑATA', 2.0, (PINK, ORANGE, YELLOW, TEAL, PINK, ORANGE, PURPLE), 0.2, 0.055, hairy)
    x, y, z = at(560, 285, -13)
    sign.turn((0, 0, 0), (0, -5, 0), (x, y, z), 0.83)
    # Sweets and flags.
    rng = random.Random(11)
    for i in range(46):
        px, py = rng.uniform(60, 1860), rng.uniform(560, 1050)
        if 880 < px < 1840 and py < 1000 or abs(py - 800 + (px - 470) * 0.62) < 150:
            continue
        with Group() as g:
            candy(CANDY[i % len(CANDY)])
        g.turn((0, 0, 0), (rng.uniform(-30, 30), rng.uniform(0, 360), rng.uniform(-30, 30)), at(px, py, rng.uniform(-14.5, -9)), rng.uniform(0.5, 1.0))
    for i in range(17):
        outer, holes = papel(i % 6)
        t = (i + 0.5) / 17
        px, py = t * 1920, -6 + 46 * abs(math.sin(t * math.pi * 2))
        with Group() as g:
            cut(outer, holes, 0, 0.012, card(FLAGS[i % 6], 0.4))
        g.turn((0, 0, 0), (0, rng.uniform(-5, 5), 0), at(px, py, -8), 0.94)
    light((-7, -21, 9), (1.5, -12, 2.8), 1500, 2, (1, 0.93, 0.8))
    light((8, -20, 4), (2, -12, 2.8), 500, 4, (0.75, 0.88, 1))
    light((4, -6, 9), (2, -12, 3), 900, 3, (1, 0.8, 0.5))
    camera(LAND_W, LAND_H, 1, **CAM)
    render('cover')


# --- packing ----------------------------------------------------------------------------------------------
PUBLIC = os.path.join(ROOT, 'public', 'slots', 'spinata')
ATLAS_JSON = os.path.join(ROOT, 'app', 'utils', 'slots', 'spinata-atlas.json')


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
    print(f'[spinata] {os.path.relpath(path, ROOT)} {w}x{h} {os.path.getsize(path) // 1024} KB')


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


def over(back, front):
    import numpy as np
    fa, ba = front[..., 3:], back[..., 3:]
    out = np.zeros_like(front)
    alpha = fa + ba * (1 - fa)
    out[..., :3] = (front[..., :3] * fa + back[..., :3] * ba * (1 - fa)) / np.maximum(alpha, 1e-4)
    out[..., 3:] = alpha
    return out


def shadow(a, dx, dy, blur, strength, color=(0.32, 0.12, 0.1)):
    """The soft shadow a paper cut-out throws on the sheet behind it."""
    import numpy as np
    pad = 32
    a = np.pad(a, ((pad, pad), (pad, pad), (0, 0)))
    m = np.roll(a[..., 3], (dy, dx), (0, 1))
    for _ in range(3):
        for axis in (0, 1):
            m = sum(np.roll(m, q, axis) for q in range(-blur, blur + 1)) / (blur * 2 + 1)
    back = np.zeros_like(a)
    back[..., :3] = color
    back[..., 3] = m * strength
    return over(back, a)[pad:-pad, pad:-pad]


def atlas(name, sprites, quality=86, width=2048):
    """Trim and shelf-pack sprites {key: array}; returns {key: [x, y, w, h, trim x, trim y, full w, full h]}."""
    import numpy as np
    cut = []
    for key, a in sprites.items():
        ys, xs = np.where(a[..., 3] > 0.01)
        x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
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


def pack(only=()):
    data = json.load(open(ATLAS_JSON)) if os.path.exists(ATLAS_JSON) else {}
    want = lambda n: not only or n in only
    if want('symbols'):
        data['symbols'] = atlas('symbols', {n: shadow(load(f'symbols/{n}'), 5, 8, 4, 0.42) for n in SYMBOLS}, 84)
    if want('burro'):
        data['burro'] = atlas('burro', {n: load(f'burro/{n}') for n in BURRO}, 84)
        data['joints'] = json.load(open(os.path.join(OUT, 'burro', 'spots.json')))
    if want('props'):
        big = {'sun-day', 'sun-night'}
        names = [n.replace(':', '-') for n in PROPS]
        data['props'] = atlas('props', {n: shrink(load(f'props/{n}'), 0.8) if n in big else load(f'props/{n}') for n in names}, 82, 1536)
    if want('letters'):
        sprites = {f't-{n}': shadow(shrink(load(f'letters/{n}'), 0.8), 0, 9, 4, 0.5, (0.18, 0.05, 0.14)) for n in WORDS}
        sprites['logo'] = shadow(shrink(load('letters/logo'), 0.8), 0, 9, 4, 0.45, (0.18, 0.05, 0.14))
        for n in DIGITS:
            sprites[f'digit-{n}'] = load(f'digits/{n}')
        data['letters'] = atlas('letters', sprites, 82)
    if want('box'):
        for n in BOX:
            save(load(f'box/{n}'), os.path.join(PUBLIC, f'{n}.webp'), 82)
    if want('plaza'):
        import numpy as np
        for n in ('day', 'night'):
            a = load(f'plaza/{n}')
            top = int(np.where(a[..., 3].max(axis=1) > 0.02)[0].min())
            # Nothing but sky over the mountains: cut it, keep its height for the client.
            data['landTop'] = top
            save(a[top:], os.path.join(PUBLIC, f'land-{n}.webp'), 80)
    if want('cover') and os.path.exists(os.path.join(OUT, 'cover.png')):
        save(shrink(load('cover'), 0.5), os.path.join(ROOT, 'public', 'images', 'games', 'spinata.webp'), 88)
    import hashlib
    digest = hashlib.sha1()
    for n in sorted(os.listdir(PUBLIC)):
        if n.endswith('.webp'):
            digest.update(open(os.path.join(PUBLIC, n), 'rb').read())
    data['version'] = digest.hexdigest()[:8]
    with open(ATLAS_JSON, 'w') as f:
        f.write(json.dumps(data, separators=(',', ':')) + '\n')


def main():
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    group, names = args[0], args[1:]
    if group == 'burro':
        shot_burro(names or BURRO)
    elif group == 'symbols':
        for name in names or SYMBOLS:
            shot_symbol(name)
    elif group == 'props':
        for name in names or PROPS:
            shot_prop(name)
    elif group == 'box':
        for name in names or BOX:
            shot_box(name)
    elif group == 'plaza':
        for name in names or ('day', 'night'):
            shot_plaza(name)
    elif group == 'letters':
        for name in names or ('logo', *WORDS):
            shot_letters(name)
    elif group == 'digits':
        for name in names or DIGITS:
            shot_digit(name)
    elif group == 'cover':
        cover()
    elif group == 'pack':
        pack(names)


main()
