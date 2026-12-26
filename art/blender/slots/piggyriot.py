"""
Piggy Riot's art: a pastel bank hall at golden hour, a brass and porcelain slot
cabinet, three porcelain pigs, the symbols, the lettering and the lobby cover.

    B=/Applications/Blender.app/Contents/MacOS/Blender
    $B -b --factory-startup -P art/blender/slots/piggyriot.py -- <group> [names…]

Groups: pigs, symbols, giants, piglets, shards, cabinet, letters, digits, logo, hall, fair, door, cover, pack. Raw PNGs land in
$PIGGY_OUT (default /tmp/piggyriot); `pack` trims, outlines and packs them into
public/slots/piggyriot and writes app/utils/slots/piggyriot-atlas.json. Fonts are the
@fontsource woff files, unpacked to ttf here. A full run takes about fifteen minutes.
"""
import bpy, math, os, random, struct, sys, zlib
from mathutils import Vector, Euler, Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
OUT = os.environ.get('PIGGY_OUT', '/tmp/piggyriot')
SAMPLES = int(os.environ.get('PIGGY_SAMPLES', '96'))
os.makedirs(OUT, exist_ok=True)

# --- palette -----------------------------------------------------------------------
RED, BLUE, GOLD = '#c90a28', '#1646cf', '#ffba1c'
BLUSH, CREAM, IVORY = '#f2a7a0', '#fbe9d2', '#fff6e6'
BRASS = '#e9a63c'
INK = '#2a1016'
SAGE = '#5f9d7c'


def linear(h):
    h = h.lstrip('#')
    out = []
    for i in (0, 2, 4):
        v = int(h[i:i + 2], 16) / 255
        out.append(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4)
    return (*out, 1)


# --- fonts --------------------------------------------------------------------------
def font(name):
    """An @fontsource woff as a ttf Blender can load."""
    path = os.path.join(OUT, f'{name}.ttf')
    if not os.path.exists(path):
        pkg = name.rsplit('-latin', 1)[0]
        data = open(os.path.join(ROOT, 'node_modules', '@fontsource', pkg, 'files', f'{name}.woff'), 'rb').read()
        flavor, _, count = struct.unpack('>4sIH', data[4:14])[0], 0, struct.unpack('>H', data[12:14])[0]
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


SLAB = 'alfa-slab-one-latin-400-normal'

# --- materials -----------------------------------------------------------------------
_mats = {}


def principled(m):
    return next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')


def mat(color, rough=0.3, metal=0.0, coat=0.0, emit=0.0, sss=0.0, alpha=1.0, trans=0.0, name=None):
    key = (color, rough, metal, coat, emit, sss, alpha, trans, name)
    if key in _mats:
        return _mats[key]
    m = bpy.data.materials.new(name or 'm')
    m.use_nodes = True
    b = principled(m)
    b.inputs['Base Color'].default_value = linear(color)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    b.inputs['Coat Weight'].default_value = coat
    b.inputs['Coat Roughness'].default_value = 0.03
    b.inputs['Alpha'].default_value = alpha
    b.inputs['Transmission Weight'].default_value = trans
    if sss:
        b.inputs['Subsurface Weight'].default_value = sss
        b.inputs['Subsurface Radius'].default_value = (0.3, 0.12, 0.08)
        b.inputs['Subsurface Scale'].default_value = 0.3
    if emit:
        b.inputs['Emission Color'].default_value = linear(color)
        b.inputs['Emission Strength'].default_value = emit
    _mats[key] = m
    return m


def porcelain(c): return mat(c, 0.16, coat=1.0, sss=0.08)
def gold(): return mat('#ffb63a', 0.17, 1.0)
def brass(): return mat('#e8a840', 0.24, 1.0)
def copper(): return mat('#d97a4a', 0.22, 1.0)
def silver(): return mat('#dfe3ee', 0.16, 1.0)
def ink(): return mat(INK, 0.35, coat=0.6)


# --- scene ---------------------------------------------------------------------------
def reset(samples=None, transparent=True, world=((1.0, 0.86, 0.8), 0.45), look='Standard'):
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
    sc.cycles.transparent_max_bounces = 16
    sc.render.film_transparent = transparent
    sc.render.use_persistent_data = True
    if look == 'Standard':
        sc.view_settings.view_transform = 'Standard'
        try:
            sc.view_settings.look = 'Medium High Contrast'
        except TypeError:
            pass
    else:
        sc.view_settings.view_transform = 'AgX'
        for name in (look, 'AgX - Punchy', 'None'):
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


def light(loc, aim, energy, size, color=(1, 1, 1), size_y=None, shadow=True):
    l = bpy.data.lights.new('l', 'AREA')
    l.energy = energy
    l.size = size
    if size_y:
        l.shape = 'RECTANGLE'
        l.size_y = size_y
    l.color = color
    l.use_shadow = shadow
    o = bpy.data.objects.new('l', l)
    bpy.context.scene.collection.objects.link(o)
    o.location = loc
    o.rotation_euler = (Vector(aim) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    return o


def studio(k=1.0, power=1.0):
    """The product-shot rig every sprite shares: a big soft key from the upper left, a warm rim, a blush bounce."""
    light((-3.6 * k, -3.4 * k, 5.2 * k), (0, 0, 0.2), 300 * k * k * power, 2.4 * k, (1, 0.95, 0.88))
    # A window: the crisp highlight on every glazed forehead.
    light((-1.9 * k, -4.6 * k, 4.2 * k), (0, 0, 0.6), 70 * k * k * power, 0.9 * k, (1, 0.98, 0.94), size_y=1.25 * k)
    light((4.6 * k, -2.0 * k, 2.6 * k), (0, 0, 0), 90 * k * k * power, 0.8 * k, (1, 0.8, 0.7), size_y=4 * k)
    light((2.4 * k, 4.6 * k, 4.4 * k), (0, 0, 0.3), 460 * k * k * power, 2.0 * k, (1, 0.83, 0.55))
    light((-4.4 * k, 3.2 * k, 1.6 * k), (0, 0, 0), 190 * k * k * power, 2.0 * k, (1, 0.62, 0.62))
    light((0, -4.5 * k, -3.0 * k), (0, 0, 0), 22 * k * k * power, 4.0 * k, (1, 0.6, 0.6))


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


def render(name):
    sc = bpy.context.scene
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA' if sc.render.film_transparent else 'RGB'
    sc.render.filepath = os.path.join(OUT, name + '.png')
    os.makedirs(os.path.dirname(sc.render.filepath), exist_ok=True)
    bpy.ops.render.render(write_still=True)
    print('[piggy]', name)


# --- modelling ----------------------------------------------------------------------
def finish(o, m, bevel=0.0, segments=4, smooth=True, subsurf=0):
    if bevel:
        b = o.modifiers.new('b', 'BEVEL')
        b.width = bevel
        b.segments = segments
        b.limit_method = 'ANGLE'
        b.angle_limit = math.radians(40)
    if subsurf:
        s = o.modifiers.new('s', 'SUBSURF')
        s.levels = s.render_levels = subsurf
    if smooth:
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
    """Centred box."""
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    o = bpy.context.object
    o.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return finish(o, m, min(bevel, min(size) / 2.02), segments)


def cyl(loc, r, h, m, bevel=0.03, rot=(0, 0, 0), top=None, verts=96, segments=4):
    if top is None:
        bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=h, vertices=verts, location=loc, rotation=rot)
    else:
        bpy.ops.mesh.primitive_cone_add(radius1=r, radius2=top, depth=h, vertices=verts, location=loc, rotation=rot)
    return finish(bpy.context.object, m, bevel, segments)


FRONT = (math.pi / 2, 0, 0)


def disc(x, y, z, r, depth, m, bevel=0.03, verts=128):
    """A coin-like disc facing the camera; y is its centre."""
    return cyl((x, y, z), r, depth, m, bevel, FRONT, verts=verts)


def ring(loc, r, tube, m, rot=FRONT, seg=128):
    bpy.ops.mesh.primitive_torus_add(major_radius=r, minor_radius=tube, major_segments=seg, minor_segments=24, location=loc, rotation=rot)
    return finish(bpy.context.object, m)


def tube(points, r, m, cyclic=False, smooth=True, taper=None):
    cu = bpy.data.curves.new('tube', 'CURVE')
    cu.dimensions = '3D'
    cu.bevel_depth = r
    cu.bevel_resolution = 8
    cu.use_fill_caps = True
    cu.resolution_u = 24
    s = cu.splines.new('NURBS' if smooth and len(points) > 2 else 'POLY')
    s.points.add(len(points) - 1)
    if smooth and len(points) > 2:
        s.order_u = 3
        s.use_endpoint_u = True
        s.resolution_u = 24
    for i, (p, q) in enumerate(zip(s.points, points)):
        p.co = (*q, 1)
        if taper:
            p.radius = taper[i]
    s.use_cyclic_u = cyclic
    o = bpy.data.objects.new('tube', cu)
    bpy.context.collection.objects.link(o)
    cu.materials.append(m)
    return o


def plate(points, y, depth, m, bevel=0.03, segments=4):
    """An extruded polygon facing the camera: points (x, z), front at y, `depth` deep."""
    n = len(points)
    area = sum(points[i][0] * points[(i + 1) % n][1] - points[(i + 1) % n][0] * points[i][1] for i in range(n))
    if area < 0:
        points = points[::-1]
    verts = [(x, y, z) for x, z in points] + [(x, y + depth, z) for x, z in points]
    faces = [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))]
    for i in range(n):
        j = (i + 1) % n
        faces.append((j, i, i + n, j + n))
    me = bpy.data.meshes.new('plate')
    me.from_pydata(verts, [], faces)
    me.validate()
    o = bpy.data.objects.new('plate', me)
    bpy.context.collection.objects.link(o)
    bpy.context.view_layer.objects.active = o
    return finish(o, m, bevel, segments)


def rounded(w, h, r, steps=10, cx=0, cz=0):
    pts = []
    for sx, sz, a0 in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)):
        for i in range(steps + 1):
            a = math.radians(a0 + 90 * i / steps)
            pts.append((cx + sx * (w / 2 - r) + r * math.cos(a), cz + sz * (h / 2 - r) + r * math.sin(a)))
    return pts


def lathe(loc, profile, m, steps=96, rot=(0, 0, 0)):
    """Spin (r, z) round an upright axis."""
    verts, faces = [], []
    n = len(profile)
    for i in range(steps):
        a = i / steps * math.tau
        for r, z in profile:
            verts.append((r * math.cos(a), r * math.sin(a), z))
    for i in range(steps):
        j = (i + 1) % steps
        for k in range(n - 1):
            faces.append((i * n + k, j * n + k, j * n + k + 1, i * n + k + 1))
    me = bpy.data.meshes.new('lathe')
    me.from_pydata(verts, [], faces)
    me.validate()
    o = bpy.data.objects.new('lathe', me)
    bpy.context.collection.objects.link(o)
    o.location = loc
    o.rotation_euler = rot
    bpy.context.view_layer.objects.active = o
    return finish(o, m)


def text(s, loc, size, m, extrude=0.1, bevel=0.02, name=SLAB, rot=FRONT, spacing=1.0, offset=0.0, align='CENTER', res=5):
    cu = bpy.data.curves.new('text', 'FONT')
    cu.body = s
    cu.font = font(name)
    cu.size = size
    cu.extrude = extrude
    cu.bevel_depth = bevel
    cu.bevel_resolution = res
    cu.offset = offset
    cu.space_character = spacing
    cu.align_x = align
    cu.align_y = 'CENTER'
    cu.resolution_u = 12
    o = bpy.data.objects.new('text', cu)
    bpy.context.collection.objects.link(o)
    o.location = loc
    o.rotation_euler = rot
    if m:
        cu.materials.append(m)
    return o


def join_all(objs, pivot, rot=(0, 0, 0), move=(0, 0, 0), scale=1.0):
    """Rotate, scale and move a group about a point (degrees)."""
    r = Euler([math.radians(a) for a in rot]).to_matrix().to_4x4()
    p = Vector(pivot)
    m = Matrix.Translation(p + Vector(move)) @ r @ Matrix.Scale(scale, 4) @ Matrix.Translation(-p)
    for o in objs:
        o.matrix_world = m @ o.matrix_basis
    return objs


class Group:
    """Collects everything modelled inside a `with`, so it can be moved as one."""
    def __enter__(self):
        self.before = set(bpy.data.objects)
        return self

    def __exit__(self, *_):
        self.objs = [o for o in bpy.data.objects if o not in self.before]

    def turn(self, pivot, rot=(0, 0, 0), move=(0, 0, 0), scale=1.0):
        join_all(self.objs, pivot, rot, move, scale)
        return self


# --- the pigs --------------------------------------------------------------------------
PIG_TINT = {'red': RED, 'blue': BLUE, 'gold': GOLD}
#: Sprite window in units: x −1.95..1.95, z −0.15..3.35 (feet at 0).
PIG_W, PIG_H, PIG_PX = 3.9, 3.5, 150


def cracked(color, level, kind='solid', metal=0.0, blush=None):
    """The glaze. `kind`: solid (with dark cracks), glow (only the cracks, lit from inside), seams (only gold kintsugi seams)."""
    m = bpy.data.materials.new('glaze')
    m.use_nodes = True
    nt = m.node_tree
    b = principled(m)
    out = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL')
    b.inputs['Base Color'].default_value = linear(color)
    b.inputs['Roughness'].default_value = 0.2 if metal else 0.14
    b.inputs['Metallic'].default_value = metal
    b.inputs['Coat Weight'].default_value = 1.0
    b.inputs['Coat Roughness'].default_value = 0.03
    if not metal:
        b.inputs['Subsurface Weight'].default_value = 0.1
        b.inputs['Subsurface Radius'].default_value = (0.3, 0.1, 0.1)
        b.inputs['Subsurface Scale'].default_value = 0.25
    new = nt.nodes.new
    link = nt.links.new
    co = new('ShaderNodeTexCoord')
    if blush and kind == 'solid':
        # Rosy cheeks painted under the glaze: |x| mirrors one soft spot on the unit sphere.
        flip = new('ShaderNodeVectorMath')
        flip.operation = 'ABSOLUTE'
        link(co.outputs['Object'], flip.inputs[0])
        far = new('ShaderNodeVectorMath')
        far.operation = 'DISTANCE'
        far.inputs[1].default_value = (0.7, 0.69, 0.16)
        link(flip.outputs[0], far.inputs[0])
        soft = new('ShaderNodeMapRange')
        soft.interpolation_type = 'SMOOTHERSTEP'
        soft.inputs['From Min'].default_value = 0.1
        soft.inputs['From Max'].default_value = 0.27
        soft.inputs['To Min'].default_value = 1
        soft.inputs['To Max'].default_value = 0
        link(far.outputs['Value'], soft.inputs['Value'])
        low = new('ShaderNodeSeparateXYZ')
        link(co.outputs['Object'], low.inputs[0])
        below = new('ShaderNodeMath')
        below.operation = 'LESS_THAN'
        below.inputs[1].default_value = 0.0
        link(low.outputs[2], below.inputs[0])
        both = new('ShaderNodeMath')
        both.operation = 'MULTIPLY'
        link(soft.outputs[0], both.inputs[0])
        link(below.outputs[0], both.inputs[1])
        paint = new('ShaderNodeMix')
        paint.data_type = 'RGBA'
        link(both.outputs[0], paint.inputs[0])
        paint.inputs[6].default_value = linear(color)
        paint.inputs[7].default_value = linear(blush)
        link(paint.outputs[2], b.inputs['Base Color'])
    if kind == 'solid' and level <= 0:
        return m
    warp = new('ShaderNodeTexNoise')
    warp.inputs['Scale'].default_value = 5
    warp.inputs['Detail'].default_value = 4
    mix = new('ShaderNodeVectorMath')
    mix.operation = 'MULTIPLY_ADD'
    mix.inputs[1].default_value = (0.09, 0.09, 0.09)
    link(co.outputs['Object'], warp.inputs['Vector'])
    link(warp.outputs['Color'], mix.inputs[0])
    shift = new('ShaderNodeVectorMath')
    shift.operation = 'ADD'
    shift.inputs[1].default_value = (0.31, 0.0, 0.17) if kind != 'seams' else (3.4, 1.2, 0.6)
    link(co.outputs['Object'], shift.inputs[0])
    link(shift.outputs[0], mix.inputs[2])
    vor = new('ShaderNodeTexVoronoi')
    vor.feature = 'DISTANCE_TO_EDGE'
    vor.inputs['Scale'].default_value = 1.75 if kind != 'seams' else 1.5
    link(mix.outputs[0], vor.inputs['Vector'])
    # Cracks spread from a few spots: a soft noise mask opens with the level.
    spot = new('ShaderNodeTexNoise')
    spot.inputs['Scale'].default_value = 1.15
    spot.inputs['Detail'].default_value = 1.0
    link(shift.outputs[0], spot.inputs['Vector'])
    opened = {1: 0.60, 2: 0.50, 3: 0.34}[max(1, level)]
    ramp = new('ShaderNodeMapRange')
    ramp.inputs['From Min'].default_value = opened
    ramp.inputs['From Max'].default_value = opened + 0.12
    link(spot.outputs['Fac'], ramp.inputs['Value'])
    width = new('ShaderNodeMath')
    width.operation = 'MULTIPLY'
    width.inputs[1].default_value = {'solid': 0.016, 'glow': 0.034, 'seams': 0.026}[kind] * (1 + 0.25 * (level - 1))
    link(ramp.outputs[0], width.inputs[0])
    line = new('ShaderNodeMath')
    line.operation = 'LESS_THAN'
    link(vor.outputs['Distance'], line.inputs[0])
    link(width.outputs[0], line.inputs[1])
    mixer = new('ShaderNodeMixShader')
    link(line.outputs[0], mixer.inputs[0])
    if kind == 'solid':
        dark = new('ShaderNodeBsdfPrincipled')
        dark.inputs['Base Color'].default_value = linear('#1c0507')
        dark.inputs['Roughness'].default_value = 0.7
        link(b.outputs[0], mixer.inputs[1])
        link(dark.outputs[0], mixer.inputs[2])
        bump = new('ShaderNodeBump')
        bump.inputs['Strength'].default_value = 0.55
        bump.inputs['Distance'].default_value = 0.05
        soft = new('ShaderNodeMapRange')
        soft.inputs['From Max'].default_value = 0.05
        link(vor.outputs['Distance'], soft.inputs['Value'])
        hollow = new('ShaderNodeMath')
        hollow.operation = 'MAXIMUM'
        inv = new('ShaderNodeMath')
        inv.operation = 'SUBTRACT'
        inv.inputs[0].default_value = 1
        link(ramp.outputs[0], inv.inputs[1])
        link(soft.outputs[0], hollow.inputs[0])
        link(inv.outputs[0], hollow.inputs[1])
        link(hollow.outputs[0], bump.inputs['Height'])
        link(bump.outputs[0], b.inputs['Normal'])
        link(bump.outputs[0], b.inputs['Coat Normal'])
    else:
        hold = new('ShaderNodeHoldout')
        link(hold.outputs[0], mixer.inputs[1])
        if kind == 'glow':
            em = new('ShaderNodeEmission')
            em.inputs[0].default_value = linear('#ffd36a')
            em.inputs[1].default_value = 3
            link(em.outputs[0], mixer.inputs[2])
        else:
            b.inputs['Base Color'].default_value = linear('#ffc04a')
            b.inputs['Metallic'].default_value = 1
            b.inputs['Roughness'].default_value = 0.18
            link(b.outputs[0], mixer.inputs[2])
    link(mixer.outputs[0], out.inputs['Surface'])
    return m


def holdout():
    if 'holdout' not in _mats:
        m = bpy.data.materials.new('holdout')
        m.use_nodes = True
        nt = m.node_tree
        out = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL')
        h = nt.nodes.new('ShaderNodeHoldout')
        nt.links.new(h.outputs[0], out.inputs['Surface'])
        _mats['holdout'] = m
    return _mats['holdout']


def pig(color, fat, face='calm', kind='solid', seams=1, gaze=None):
    """A porcelain pig facing the camera, feet at z = 0. `fat` 0 to 3 blows it up and cracks it."""
    k = fat / 3
    a, b, c = 1.0 + 0.42 * k, 0.95 + 0.4 * k, 0.86 + 0.4 * k   # the body's half sizes
    cz = 0.2 + c * 0.96
    level = fat if kind == 'solid' else seams if kind == 'seams' else max(1, fat)
    tint = PIG_TINT[color]
    metal = 0.62 if color == 'gold' else 0.0
    blush = {'red': '#ff7a6e', 'blue': '#6fa4ff', 'gold': '#ff8f3a'}[color]
    glaze = cracked(tint, level, kind, metal, blush)
    plain = holdout() if kind != 'solid' else cracked(tint, 0, 'solid', metal)
    trim = holdout() if kind != 'solid' else gold()
    dark = holdout() if kind != 'solid' else mat('#3b0a14', 0.3, coat=0.8)
    pink = holdout() if kind != 'solid' else mat({'red': '#ff8b86', 'blue': '#7fb2ff', 'gold': '#ffe08a'}[color], 0.16, metal * 0.5, coat=1.0)
    white = holdout() if kind != 'solid' else mat('#fffdf8', 0.08, coat=1.0, emit=0.1)

    def surface(x, z):
        """y of the body's front at (x, z)."""
        u = 1 - (x / a) ** 2 - ((z - cz) / c) ** 2
        return -b * math.sqrt(max(0.0, u))

    ball((0, 0, cz), 1, glaze, (a, b, c), seg=128)
    # Legs with gilded hooves.
    for x in (-1, 1):
        for y in (-0.4, 0.4):
            lx = x * (0.44 + 0.13 * k)
            with Group() as g:
                lathe((lx, y, 0), [(0, 0.06), (0.2, 0.06), (0.205, 0.12), (0.22, 0.28), (0.25, 0.46), (0.22, 0.6), (0, 0.66)], plain)
                lathe((lx, y, 0), [(0, 0), (0.17, 0), (0.212, 0.03), (0.222, 0.13), (0.2, 0.16), (0, 0.16)], trim)
            g.turn((lx, y, 0.4), (0, x * 7, 0))
    # Ears: leaves that fold forward at the tip.
    for s in (-1, 1):
        ex, ez = s * a * 0.56, cz + c * 0.72
        with Group() as g:
            for m, size, dy in ((plain, 1.0, 0), (pink, 0.68, -0.075)):
                o = ball((0, 0, 0), 1, m)
                for v in o.data.vertices:
                    t = (v.co.z + 1) / 2
                    w = (math.sin(min(1, t * 1.18 + 0.12) * math.pi) ** 0.8) if t < 0.98 else 0.0
                    v.co.x *= max(0.42, 0.12 + 0.95 * w)
                    v.co.y = v.co.y * (0.34 + 0.4 * (1 - t)) - 0.5 * t * t
                o.scale = (0.33 * size, 0.27 * size, 0.42 * size)
                o.location = (ex, -0.1 + dy, ez + 0.26)
        g.turn((ex, 0, ez), (6, s * 34, s * -12))
    # Coin slot, gilded, on the crown.
    top = cz + c
    box((0, -0.12, top - 0.015), (0.62, 0.2, 0.07), trim, 0.035)
    box((0, -0.12, top + 0.012), (0.46, 0.075, 0.06), dark, 0.01)
    # Snout.
    sz = cz - 0.06 * c
    sy = surface(0, sz)
    sr = 0.36 + 0.05 * k
    o = cyl((0, sy - 0.08, sz), sr, 0.34, pink, 0.09, FRONT, segments=8)
    o.scale = (1.18, 0.9, 1)
    if kind == 'solid':
        ring((0, sy - 0.23, sz), sr * 0.8, 0.018, trim).scale = (1.2, 0.9, 1)
    for s in (-1, 1):
        ball((s * 0.145, sy - 0.245, sz + 0.01), 0.072, dark, (0.8, 0.5, 1.25))
    # Face.
    ex, ez = 0.37 * a, cz + 0.33 * c
    ey = surface(ex, ez)
    er = 0.215 + 0.02 * k
    if face == 'worried':
        er *= 1.1
    if face == 'panic':
        er *= 1.3
    for s in (-1, 1):
        x = s * ex
        if face in ('calm', 'worried', 'panic'):
            ball((x, ey + 0.03, ez), er, white, (0.92, 0.62, 1.1))
        if gaze:
            # The client draws the pupils; the cover needs its own.
            k = 0.32 if face == 'panic' else 0.46
            ball((x + gaze[0] * er * 0.36, ey - er * 0.5, ez + gaze[1] * er * 0.4), er * k, mat('#17060b', 0.12, coat=1.0), (1, 0.5, 1.08), seg=48)
            ball((x + gaze[0] * er * 0.36 - er * k * 0.32, ey - er * 0.5 - er * k * 0.5, ez + gaze[1] * er * 0.4 + er * k * 0.36), er * k * 0.26, mat('#ffffff', 0.2, emit=1.2), seg=24)
        if face == 'calm':
            # Heavy upper lids: smug.
            with Group() as g:
                bpy.ops.mesh.primitive_uv_sphere_add(radius=er * 1.09, segments=48, ring_count=24, location=(x, ey + 0.03, ez))
                lid = bpy.context.object
                lid.scale = (0.94, 0.68, 1.12)
                import bmesh
                bm = bmesh.new()
                bm.from_mesh(lid.data)
                bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, er * 0.42), plane_no=(s * (0.26 if color == 'red' else -0.18 if color == 'blue' else 0.05), 0, -1), clear_outer=True)
                bm.to_mesh(lid.data)
                bm.free()
                finish(lid, plain)
                sol = lid.modifiers.new('t', 'SOLIDIFY')
                sol.thickness = 0.03
            assert g
        if face in ('blink', 'happy'):
            d = 1 if face == 'happy' else -1
            pts = [(x + t * er * 0.95, ey - 0.1, ez + d * (0.62 - t * t) * er * 0.62 - (0 if d > 0 else -0.05)) for t in (-1, -0.6, 0, 0.6, 1)]
            tube(pts, 0.042, dark, taper=[0.5, 0.95, 1.1, 0.95, 0.5])
        if face in ('worried', 'panic') or (face == 'calm' and color == 'red'):
            up = 0.12 if face == 'worried' else 0.16 if face == 'panic' else -0.1
            by = surface(ex, ez + er * 1.3) - 0.06
            tube([(x - s * 0.17, by, ez + er * 1.32 + up), (x, by - 0.02, ez + er * 1.45 + 0.05), (x + s * 0.2, by + 0.03, ez + er * 1.32 - up)], 0.05, dark, taper=[1, 1.1, 0.5])
    # Mouth.
    mz = sz - sr * 0.9 - 0.13
    my = surface(0, mz) - 0.02
    if face in ('calm', 'blink'):
        tilt = 0.05 if color == 'red' else 0
        tube([(-0.26, my + 0.03, mz + 0.07), (-0.1, my - 0.02, mz - 0.03), (0.1, my - 0.02, mz - 0.03 + tilt * 0.4), (0.3, my + 0.03, mz + 0.09 + tilt)], 0.028, dark, taper=[0.6, 1, 1, 0.6])
    elif face == 'happy':
        plate([(-0.3, mz + 0.09), (0.3, mz + 0.09), (0.24, mz - 0.1), (0.1, mz - 0.2), (-0.1, mz - 0.2), (-0.24, mz - 0.1)], my - 0.06, 0.2, dark, 0.05)
        ball((0, my - 0.03, mz - 0.13), 0.13, holdout() if kind != 'solid' else mat('#ff6f7d', 0.3, coat=0.7), (1.1, 0.5, 0.6))
    elif face == 'worried':
        tube([(-0.24, my, mz - 0.03), (-0.12, my - 0.03, mz + 0.05), (0, my - 0.03, mz - 0.04), (0.12, my - 0.03, mz + 0.05), (0.24, my, mz - 0.03)], 0.03, dark)
    elif face == 'panic':
        ball((0, my + 0.02, mz - 0.08), 0.25, dark, (1.15, 0.5, 0.86))
        box((0, my - 0.1, mz + 0.07), (0.36, 0.08, 0.1), white, 0.03)

    # Their one accessory.
    if color == 'red':
        fuse = holdout() if kind != 'solid' else mat('#e8cfa0', 0.8)
        tube([(0.02, 0.18, top - 0.05), (0.03, 0.18, top + 0.2), (0.16, 0.12, top + 0.34), (0.3, 0.1, top + 0.33)], 0.05, fuse)
        cyl((0.02, 0.18, top), 0.12, 0.14, trim, 0.03)
    elif color == 'blue':
        leaf = holdout() if kind != 'solid' else porcelain('#3fb26b')
        tube([(0, 0.2, top - 0.05), (0.01, 0.2, top + 0.14), (0, 0.2, top + 0.24)], 0.035, leaf)
        for s in (-1, 1):
            ball((s * 0.17, 0.2, top + 0.3), 0.19, leaf, (1.05, 0.3, 0.5), (0, math.radians(-s * 28), 0))
    else:
        hat = holdout() if kind != 'solid' else mat('#1d1220', 0.32, coat=0.7)
        band = holdout() if kind != 'solid' else mat(RED, 0.5)
        with Group() as g:
            cyl((0.0, 0.16, top + 0.03), 0.4, 0.05, hat, 0.02)
            cyl((0.0, 0.16, top + 0.27), 0.24, 0.46, hat, 0.03, top=0.27)
            cyl((0.0, 0.16, top + 0.11), 0.252, 0.1, band, 0.01)
        g.turn((0, 0.16, top), (4, 13, 0), (0.2, 0, -0.04))
        if face != 'happy':
            ring((ex, ey - 0.13, ez), er * 1.28, 0.028, trim)
            tube([(ex + er * 1.2, ey - 0.12, ez - 0.1), (ex + er * 1.5, ey - 0.05, ez - 0.4), (ex + er * 1.25, ey, ez - 0.8)], 0.012, trim)
    return {'eye': (ex, ez, er), 'top': top, 'snout': sz, 'ey': ey}


PIG_ELEV = 7


def shot_pig(color, fat, face, kind='solid', seams=1):
    reset(world=((1.0, 0.85, 0.8), 0.45))
    info = pig(color, fat, face, kind, seams)
    studio(1.1, 0.8)
    camera(PIG_W, PIG_H, PIG_PX, center=(0, PIG_H / 2 - 0.15), elev=PIG_ELEV)
    render({'solid': f'pigs/{color}-{fat}-{face}', 'glow': f'pigs/glow-{fat}', 'seams': f'pigs/seams-{fat}-{seams}'}[kind])
    return info


FACES = ('calm', 'blink', 'happy', 'worried', 'panic')


def shot_pigs(colors):
    """Every pose, and where the eyes sit (sprite px) for the pupils the client draws."""
    a = math.radians(PIG_ELEV)
    eyes = {}
    for color in colors:
        if color in ('glow', 'seams'):
            for fat in range(4):
                if color == 'glow' and fat:
                    shot_pig('red', fat, 'calm', 'glow')
                for level in (1, 2, 3) if color == 'seams' else ():
                    shot_pig('red', fat, 'calm', 'seams', level)
            continue
        for fat in range(4):
            for face in FACES:
                info = shot_pig(color, fat, face)
                x, z, r = info['eye']
                y = info['ey'] - r * 0.6
                up = y * math.sin(a) + (z - (PIG_H / 2 - 0.15)) * math.cos(a)
                eyes[f'{color}-{fat}-{face}'] = [round(x * PIG_PX), round((PIG_H / 2 - up) * PIG_PX), round(r * PIG_PX)]
    if eyes:
        import json
        with open(os.path.join(OUT, 'pigs', f'eyes-{colors[0]}.json'), 'w') as f:
            json.dump(eyes, f)


# --- the hall ----------------------------------------------------------------------------
#: The hall's camera; the client places its layers with the same frame (1920 × 1080).
HALL_CAM = dict(width=1920, height=1080, px=1, lens=29, loc=(0, -17.5, 3.5), aim=(0, 0, 3.5))
HALL_SHIFT = -0.055
VAULT = (0, 0.0, 5.1)
VAULT_R = 2.75


def arch(cx, z0, w, h, steps=24):
    """An arched opening's outline, from the sill at z0."""
    r = w / 2
    pts = [(cx - r, z0), (cx + r, z0)]
    for i in range(steps + 1):
        a = math.pi * i / steps
        pts.append((cx + r * math.cos(a), z0 + h - r + r * math.sin(a)))
    return pts


def wall_with_holes(x0, x1, z0, z1, holes, y, depth, m):
    """A wall as a filled 2D curve with holes cut in it."""
    cu = bpy.data.curves.new('wall', 'CURVE')
    cu.dimensions = '2D'
    cu.fill_mode = 'BOTH'
    cu.extrude = depth / 2
    for pts in [[(x0, z0), (x1, z0), (x1, z1), (x0, z1)], *holes]:
        s = cu.splines.new('POLY')
        s.points.add(len(pts) - 1)
        for p, q in zip(s.points, pts):
            p.co = (*q, 0, 1)
        s.use_cyclic_u = True
    o = bpy.data.objects.new('wall', cu)
    bpy.context.collection.objects.link(o)
    o.location = (0, y + depth / 2, 0)
    o.rotation_euler = FRONT
    cu.materials.append(m)
    return o


def circle(cx, cz, r, steps=96):
    return [(cx + r * math.cos(i / steps * math.tau), cz + r * math.sin(i / steps * math.tau)) for i in range(steps)]


def frame_line(pts, y, r, m):
    return tube([(x, y, z) for x, z in pts], r, m, cyclic=True, smooth=False)


def coins(cx, cy, cz, n, spread, seed=1, r=0.2, m=None):
    rng = random.Random(seed)
    for i in range(n):
        a, d = rng.random() * math.tau, spread * math.sqrt(rng.random())
        h = (1 - d / spread) * spread * 0.62
        cyl((cx + d * math.cos(a), cy + d * math.sin(a) * 0.7, cz + h + rng.random() * 0.05), r, 0.05, m or gold(), 0.012,
            (rng.uniform(-0.9, 0.9), rng.uniform(-0.9, 0.9), rng.random() * 3), verts=32, segments=2)


def coin_stack(x, y, z, n, seed, r=0.24):
    rng = random.Random(seed)
    for i in range(n):
        cyl((x + rng.uniform(-0.03, 0.03), y + rng.uniform(-0.03, 0.03), z + 0.04 + i * 0.075), r, 0.07, gold(), 0.018, verts=40, segments=2)


def palm(x, y, seed):
    rng = random.Random(seed)
    lathe((x, y, 0), [(0, 0), (0.42, 0), (0.5, 0.1), (0.62, 0.75), (0.7, 0.85), (0.66, 0.95), (0.55, 0.9), (0, 0.88)], porcelain(CREAM))
    ring((x, y, 0.72), 0.615, 0.035, brass(), (0, 0, 0))
    leaf = mat('#3f8f63', 0.35, coat=0.4)
    for i in range(15):
        a = i / 15 * math.tau + rng.random() * 0.3
        reach, high = rng.uniform(0.9, 1.5), rng.uniform(1.6, 2.9)
        o = tube([(x, y, 0.9), (x + math.cos(a) * reach * 0.35, y + math.sin(a) * reach * 0.35, 0.9 + high * 0.75), (x + math.cos(a) * reach, y + math.sin(a) * reach, 0.9 + high * 0.72), (x + math.cos(a) * reach * 1.35, y + math.sin(a) * reach * 1.35, 0.9 + high * 0.4)], 0.16, leaf, taper=[0.1, 0.8, 1.0, 0.05])
        o.scale = (1, 1, 1)


def balloon(x, y, z, r, c, knot):
    ball((x, y, z), r, mat(c, 0.12, coat=1.0, sss=0.15), (0.92, 0.92, 1.12))
    cyl((x, y, z - r * 1.16), 0.02, 0.1, mat(c, 0.2), 0, top=0.06)
    tube([(x, y, z - r * 1.2), (x + (knot[0] - x) * 0.3, y, (z + knot[2]) / 2 - 0.2), knot], 0.008, mat('#fff3e0', 0.5))


def bunting(a, b, sag, n, y):
    pts = []
    for i in range(41):
        t = i / 40
        pts.append((a[0] + (b[0] - a[0]) * t, y, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t)))
    tube(pts, 0.018, mat('#fff0dc', 0.7), smooth=False)
    colors = [RED, IVORY, '#ffb52e', IVORY]
    for i in range(n):
        t0, t1 = (i + 0.08) / n, (i + 0.92) / n
        p = lambda t: (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t))
        (x0, z0), (x1, z1) = p(t0), p(t1)
        plate([(x0, z0), (x1, z1), ((x0 + x1) / 2, (z0 + z1) / 2 - 0.62)], y - 0.02, 0.02, mat(colors[i % 4], 0.6), 0.004, 1)


def vault_ring():
    cx, _, cz = VAULT
    R = VAULT_R
    lathe((cx, 0.35, cz), [(R - 0.02, 0.6), (R - 0.02, -0.1), (R + 0.08, -0.22), (R + 0.3, -0.26), (R + 0.36, -0.16), (R + 0.5, -0.12), (R + 0.56, 0.02), (R + 0.56, 0.4)], brass(), 160, (math.pi / 2, 0, 0)).rotation_euler = (-math.pi / 2, 0, 0)
    for i in range(24):
        a = (i + 0.5) / 24 * math.tau
        ball((cx + math.cos(a) * (R + 0.19), 0.1, cz + math.sin(a) * (R + 0.19)), 0.075, gold(), (1, 0.7, 1), seg=24)


def vault_door():
    """The round door, closed, centred on VAULT; hinge at its left edge."""
    cx, _, cz = VAULT
    R = VAULT_R
    steel = mat('#ffdcc4', 0.2, 0.05, coat=0.9)
    disc(cx, 0.1, cz, R - 0.04, 0.6, steel, 0.12, 192)
    ring((cx, -0.19, cz), R - 0.42, 0.055, brass())
    ring((cx, -0.19, cz), R * 0.52, 0.09, brass())
    disc(cx, -0.2, cz, R * 0.5, 0.12, mat('#d98b82', 0.2, coat=1.0), 0.05, 128)
    for i in range(16):
        a = i / 16 * math.tau
        x, z = cx + math.cos(a) * (R - 0.7), cz + math.sin(a) * (R - 0.7)
        disc(x, -0.24, z, 0.13, 0.12, brass(), 0.04, 48)
    for i in range(8):
        a = (i + 0.5) / 8 * math.tau
        with Group() as g:
            cyl((cx, -0.23, cz + R * 0.71), 0.05, R * 0.3, silver(), 0.02)
        g.turn((cx, 0, cz), (0, math.degrees(a), 0))
    # The wheel.
    for i in range(5):
        a = i / 5 * math.tau + 0.3
        with Group() as g:
            cyl((cx, -0.62, cz + 0.48), 0.06, 0.96, gold(), 0.02)
            ball((cx, -0.62, cz + 1.06), 0.13, porcelain(RED), seg=32)
        g.turn((cx, 0, cz), (0, math.degrees(a), 0))
    ring((cx, -0.62, cz), 0.78, 0.07, gold())
    disc(cx, -0.5, cz, 0.3, 0.55, gold(), 0.08)
    # Its hub is a snout.
    o = disc(cx, -0.84, cz, 0.27, 0.16, porcelain('#ff9d96'), 0.06)
    o.scale = (1.15, 0.9, 1)
    for s in (-1, 1):
        ball((cx + s * 0.1, -0.925, cz), 0.05, ink(), (0.8, 0.5, 1.3))


def hall(night=False):
    """The bank hall without its vault door: windows are open (alpha), the vault glows."""
    wall = mat('#e58f86', 0.55, coat=0.1)
    panel = mat('#eda79c', 0.5, coat=0.15)
    cream = mat('#fbe6cf', 0.4, coat=0.3)
    cx, _, cz = VAULT
    wins = [(-9.4, 2.9), (9.4, 2.9), (-5.7, 2.3), (5.7, 2.3)]
    holes = [circle(cx, cz, VAULT_R + 0.2)]
    for x, w in wins:
        holes.append(arch(x, 2.7, w, 5.0 if w > 2.5 else 4.4))
    wall_with_holes(-20, 20, -0.1, 14, holes, 0, 0.5, wall)
    # Window frames and glazing bars.
    for x, w in wins:
        h = 5.0 if w > 2.5 else 4.4
        frame_line(arch(x, 2.7, w, h), -0.02, 0.13, cream)
        frame_line(arch(x, 2.7, w - 0.3, h - 0.15), 0.1, 0.035, brass())
        cyl((x, 0.2, 2.7 + h / 2), 0.045, h, cream, 0.0)
        for z in (3.9, 5.1):
            box((x, 0.2, z), (w, 0.07, 0.08), cream, 0.01)
        box((x, -0.12, 2.62), (w + 0.5, 0.5, 0.2), cream, 0.05)
    # Pilasters, dado and cornice.
    for x in (-3.85, 3.85, -7.55, 7.55, -11.4, 11.4):
        box((x, -0.16, 5.2), (0.62, 0.36, 8.2), cream, 0.05)
        for d in (-0.16, 0, 0.16):
            box((x + d, -0.35, 5.2), (0.05, 0.05, 6.9), mat('#efc9ac', 0.5), 0.02)
        box((x, -0.24, 9.25), (0.95, 0.55, 0.24), brass(), 0.06)
        box((x, -0.24, 1.5), (0.9, 0.52, 0.4), cream, 0.06)
    box((0, -0.2, 9.75), (40, 0.6, 0.45), cream, 0.1)
    box((0, -0.3, 10.1), (40, 0.9, 0.2), brass(), 0.05)
    box((0, -0.12, 1.9), (40, 0.3, 0.2), cream, 0.05)
    for x in (-13, -9.45, -5.7, 5.7, 9.45, 13):
        frame_line(rounded(2.7 if abs(x) > 6 else 2.2, 0.95, 0.12, 5, x, 1.1), -0.03, 0.045, panel)
    vault_ring()
    # Inside the vault: gold, heaped and lit.
    glowing = mat('#ffcf6b', 0.5, emit=1.2)
    disc(cx, 5.2, cz, 5, 0.2, mat('#c9742c', 0.5), 0.0)
    lathe((cx, 5.0, cz), [(VAULT_R + 0.1, 0), (VAULT_R + 0.1, 5)], mat('#d9964a', 0.35, 0.8), 96, (math.pi / 2, 0, 0))
    coins(cx - 0.2, 2.2, cz - 2.75, 420, 2.6, 3, 0.26)
    for i, (x, n) in enumerate(((-1.7, 14), (-1.15, 20), (1.2, 17), (1.75, 11))):
        coin_stack(x, 1.2, cz - 2.65, n, i, 0.27)
    light((cx, 1.2, cz + 2.2), (cx, 3, cz - 1.5), 420, 1.6, (1, 0.8, 0.45))
    light((cx, 4.8, cz + 0.6), (cx, 0, cz), 90, 2.0, (1, 0.7, 0.3))
    assert glowing
    # The floor: rose and cream marble, polished.
    m = mat('#ffffff', 0.09, coat=1.0, name='floor')
    nt = m.node_tree
    ch = nt.nodes.new('ShaderNodeTexChecker')
    ch.inputs['Color1'].default_value = linear('#f7dfc9')
    ch.inputs['Color2'].default_value = linear('#c65f5c')
    ch.inputs['Scale'].default_value = 1
    tc = nt.nodes.new('ShaderNodeTexCoord')
    mp = nt.nodes.new('ShaderNodeMapping')
    mp.inputs['Rotation'].default_value = (0, 0, math.radians(45))
    mp.inputs['Scale'].default_value = (0.62, 0.62, 0.62)
    nt.links.new(tc.outputs['Object'], mp.inputs[0])
    nt.links.new(mp.outputs[0], ch.inputs['Vector'])
    nt.links.new(ch.outputs[0], principled(m).inputs['Base Color'])
    bpy.ops.mesh.primitive_plane_add(size=60, location=(0, -20, 0))
    finish(bpy.context.object, m, smooth=False)
    # Teller counters with brass grilles, sacks of money and stacks of coins.
    for s in (-1, 1):
        x = s * 9.3
        box((x, -2.0, 1.0), (5.0, 1.0, 2.0), mat('#d9776f', 0.3, coat=0.8), 0.08)
        box((x, -2.0, 2.08), (5.3, 1.25, 0.18), cream, 0.06)
        box((x, -2.0, 0.12), (5.2, 1.15, 0.24), brass(), 0.04)
        for d in (-1.55, 0, 1.55):
            frame_line(rounded(1.25, 1.2, 0.15, 5, x + d, 1.1), -2.52, 0.035, brass())
        gx = x - s * 0.9
        frame_line(arch(gx, 2.2, 2.1, 2.3), -2.0, 0.07, brass())
        for d in range(-4, 5):
            h = 1.25 + math.sqrt(max(0, 1.05 ** 2 - (d * 0.21) ** 2))
            cyl((gx + d * 0.21, -2.0, 2.2 + h / 2), 0.022, h, brass(), 0, verts=16)
        for i, (d, n) in enumerate(((1.0, 5), (1.45, 9), (1.9, 4))):
            coin_stack(x + s * d, -2.2, 2.17, n, i + 5 + s)
        palm(s * 5.75, -1.5, 3 + s)
        # Balloons tied to the counter.
        knot = (s * 7.6, -2.6, 2.2)
        for i, (dx, dz, r, c) in enumerate(((0.0, 6.4, 0.62, RED), (0.95, 5.9, 0.56, '#ffb52e'), (-0.8, 5.5, 0.52, IVORY), (0.35, 5.15, 0.46, BLUE))):
            balloon(s * (8.0 + dx), -3.0 - 0.3 * (i % 2), dz + (0.35 if s > 0 else 0), r, c, knot)
    bunting((-12, 9.2), (-3.4, 8.9), 0.9, 13, -1.2)
    bunting((12, 9.2), (3.4, 8.9), 0.9, 13, -1.2)
    # A runner to the vault.
    box((0, -8, 0.012), (4.6, 16, 0.02), mat('#a3122a', 0.8), 0.005)
    for s in (-1, 1):
        box((s * 2.12, -8, 0.02), (0.12, 16, 0.025), gold(), 0.004)
    if not night:
        # Golden hour: a low sun throws the shapes of tall windows across the wall.
        sun = bpy.data.lights.new('sun', 'SUN')
        sun.energy = 7.5
        sun.angle = math.radians(0.9)
        sun.color = (1, 0.74, 0.44)
        o = bpy.data.objects.new('sun', sun)
        bpy.context.scene.collection.objects.link(o)
        aim = Vector((0.78, 1, -0.5))
        o.rotation_euler = aim.to_track_quat('-Z', 'Y').to_euler()
        back = 26
        holes = []
        for x in (-10.2, -6.9, 0.2, 3.5, 9.6, 12.9):
            for z in (0.4, 3.1, 5.8):
                holes.append([(x + q - aim.x * back, w - aim.z * back) for q, w in rounded(2.7, 2.35, 0.05, 2, 0, z + 1.2)])
        gobo = wall_with_holes(-90, 60, -20, 60, holes, -back, 0.05, mat('#000000', 1))
        for ray in ('camera', 'diffuse', 'glossy', 'transmission'):
            setattr(gobo, 'visible_' + ray, False)
        light((-4, -14, 11), (0, 0, 4), 560, 7, (0.86, 0.84, 1))
        light((11, -9, 8), (4, 0, 3), 300, 5, (1, 0.62, 0.62))
        light((0, -13, 0.5), (0, 0, 5), 160, 8, (1, 0.7, 0.6))
    else:
        light((0, -12, 12), (0, 0, 4), 420, 7, (0.35, 0.42, 1))
        for s in (-1, 1):
            light((s * 13, -5, 9), (s * 5, 0, 2), 620, 1.0, (1, 0.06, 0.12))
            light((s * 6.2, -1.2, 0.3), (s * 6.2, 0, 8), 60, 0.8, (1, 0.45, 0.2))
        light((0, 3.5, 5.2), (0, -14, 0.4), 1900, 2.4, (1, 0.66, 0.25))


def shot_hall(part):
    night = part == 'night'
    if part in ('day', 'night'):
        reset(world=((0.95, 0.8, 0.84), 0.5) if not night else ((0.16, 0.14, 0.42), 0.2), look='AgX - Punchy')
        hall(night)
    cam = camera(**HALL_CAM)
    cam.data.shift_y = HALL_SHIFT
    sc = bpy.context.scene
    sc.render.resolution_percentage = int(os.environ.get('PIGGY_PCT', '100'))
    render(f'hall/{part}')


# --- symbols -------------------------------------------------------------------------------
#: One reel cell in units (the client draws it 152 × 132), at 160 px a unit.
SYM_W, SYM_H, SYM_PX = 2.0, 1.76, 160


def coin_blank(rim, face, r=0.76, inner=0.6):
    disc(0, 0, 0, r, 0.22, rim, 0.09)
    ring((0, -0.1, 0), r - 0.075, 0.05, rim)
    ball((0, -0.05, 0), inner, face, (1, 0.2, 1), seg=96)
    # Milled edge.
    for i in range(40):
        a = i / 40 * math.tau
        disc(math.cos(a) * (r - 0.075), -0.142, math.sin(a) * (r - 0.075), 0.018, 0.03, rim, 0.006, 16)


def pig_relief(m, dark, y=-0.14, s=1.0):
    """A pig's head in low relief: ears, eyes, snout."""
    for d in (-1, 1):
        plate([(d * 0.2 * s, 0.2 * s), (d * 0.42 * s, 0.44 * s), (d * 0.47 * s, 0.12 * s)], y - 0.01, 0.06, m, 0.03)
        ball((d * 0.2 * s, y - 0.05, 0.1 * s), 0.052 * s, dark, (1, 0.6, 1.25), seg=24)
        ball((d * 0.085 * s, y - 0.145, -0.1 * s), 0.042 * s, dark, (0.8, 0.5, 1.3), seg=24)
    ball((0, y + 0.05, 0), 0.41 * s, m, (1.05, 0.28, 0.93))
    o = disc(0, y - 0.07, -0.1 * s, 0.2 * s, 0.14, m, 0.05)
    o.scale = (1.2, 0.9, 1)


def letter(ch, glaze):
    text(ch, (0, 0.05, 0), 2.02, gold(), 0.12, 0.07, offset=0.028)
    text(ch, (0, -0.13, 0), 2.02, porcelain(glaze), 0.05, 0.05, offset=-0.055)


def bomb_model(body, band, face=False):
    ball((0, 0, -0.1), 0.62, body, seg=96)
    cyl((0.0, 0, 0.55), 0.2, 0.2, band, 0.04)
    tube([(0, 0, 0.62), (0.02, 0, 0.78), (0.16, -0.02, 0.84), (0.3, -0.03, 0.76)], 0.045, mat('#e8cfa0', 0.8))
    if face:
        ring((0, 0, -0.1), 0.625, 0.045, band, (math.radians(62), 0, 0))


def piglet(angle=0, step=None, crown=False):
    """A pink piglet, feet at z = 0. `step` 0 to 3 is the phase of its run (side on)."""
    skin = porcelain('#ff9f9c')
    deep = porcelain('#f4706f')
    with Group() as g:
        ball((0, 0.12, 0.62), 0.5, skin, (0.92, 1.16, 0.9), seg=96)
        for x in (-1, 1):
            for y in (-1, 1):
                swing = 0 if step is None else math.sin((step / 4 + (0 if x * y > 0 else 0.5)) * math.tau) * 34
                with Group() as leg:
                    cyl((x * 0.23, 0.12 + y * 0.33, 0.2), 0.115, 0.34, skin, 0.03, top=0.14)
                    cyl((x * 0.23, 0.12 + y * 0.33, 0.045), 0.122, 0.09, gold(), 0.03)
                leg.turn((x * 0.23, 0.12 + y * 0.33, 0.42), (-swing, 0, 0))
        head = -0.36
        ball((0, head, 0.78), 0.39, skin, (1.02, 0.9, 0.95), seg=96)
        o = cyl((0, head - 0.36, 0.72), 0.16, 0.16, deep, 0.05, FRONT)
        o.scale = (1.2, 0.95, 1)
        for d in (-1, 1):
            ball((d * 0.062, head - 0.445, 0.725), 0.033, ink(), (0.8, 0.5, 1.3), seg=24)
            ball((d * 0.17, head - 0.29, 0.9), 0.068, ink(), (0.85, 0.55, 1.2), seg=32)
            ball((d * 0.152, head - 0.33, 0.93), 0.022, mat('#ffffff', 0.2, emit=1), seg=16)
            ball((d * 0.29, head - 0.22, 0.72), 0.08, deep, (1, 0.5, 0.7), seg=32)
            with Group() as ear:
                ball((d * 0.26, head + 0.02, 1.13), 0.15, deep, (0.8, 0.34, 1.2), seg=32)
            ear.turn((d * 0.26, head, 1.0), (20, d * 30, 0))
        tube([(0, 0.68, 0.72), (0.08, 0.78, 0.8), (0, 0.84, 0.88), (-0.07, 0.78, 0.82), (0.02, 0.84, 0.74)], 0.03, deep)
        if crown:
            lathe((0, head + 0.02, 1.13), [(0.2, 0), (0.22, 0.02), (0.22, 0.1), (0.2, 0.12)], gold())
            for i in range(7):
                a = i / 7 * math.tau
                cyl((math.cos(a) * 0.2, head + 0.02 + math.sin(a) * 0.2, 1.28), 0.055, 0.17, gold(), 0, top=0.012, verts=24)
                ball((math.cos(a) * 0.2, head + 0.02 + math.sin(a) * 0.2, 1.375), 0.028, porcelain(RED), seg=16)
    g.turn((0, 0, 0), (0, 0, angle))


def draw_symbol(name):
    red, blue, sun = porcelain(RED), porcelain(BLUE), mat('#ffbf2a', 0.16, 0.55, coat=1.0)
    if name == 'mallet':
        with Group() as g:
            lathe((0, 0, -1.02), [(0, 0), (0.09, 0.0), (0.12, 0.05), (0.1, 0.35), (0.075, 0.8), (0.085, 1.3), (0, 1.3)], mat('#b8713c', 0.3, coat=0.9))
            cyl((0, 0, -0.9), 0.125, 0.12, gold(), 0.03)
            cyl((0, 0, 0.42), 0.36, 1.16, red, 0.09, (0, math.pi / 2, 0), segments=8)
            for d in (-1, 1):
                cyl((d * 0.4, 0, 0.42), 0.385, 0.13, gold(), 0.03, (0, math.pi / 2, 0))
            ring((0, -0.355, 0.42), 0.13, 0.03, gold())
            for d in (-1, 1):
                cyl((d * 0.59, 0, 0.42), 0.26, 0.05, gold(), 0.02, (0, math.pi / 2, 0))
        g.turn((0, 0, 0), (0, 0, 24)).turn((0, 0, 0), (6, 26, 0), (-0.08, 0, 0.02), 0.94)
    elif name == 'vault':
        body = porcelain('#f7e2cd')
        plate(rounded(1.56, 1.5, 0.22), -0.02, 0.4, porcelain('#cf5f5d'), 0.06)
        frame_line(rounded(1.4, 1.34, 0.16), -0.05, 0.035, gold())
        disc(0, -0.1, 0, 0.6, 0.22, gold(), 0.06)
        disc(0, -0.2, 0, 0.5, 0.16, body, 0.05)
        for i in range(8):
            a = i / 8 * math.tau
            ball((math.cos(a) * 0.4, -0.28, math.sin(a) * 0.4), 0.045, gold(), seg=20)
        for i in range(3):
            with Group() as g:
                cyl((0, -0.42, 0), 0.036, 0.62, gold(), 0.01)
            g.turn((0, 0, 0), (0, 60 * i + 12, 0))
        ring((0, -0.42, 0), 0.3, 0.036, gold())
        o = disc(0, -0.45, 0, 0.13, 0.12, porcelain('#ff9d96'), 0.04)
        o.scale = (1.15, 0.9, 1)
        for d in (-1, 1):
            ball((d * 0.05, -0.515, 0), 0.026, ink(), (0.8, 0.5, 1.3), seg=16)
    elif name == 'sack':
        cloth = mat('#e7c9a0', 0.75)
        o = lathe((0, 0, -0.78), [(0, 0), (0.42, 0.0), (0.62, 0.1), (0.7, 0.36), (0.62, 0.7), (0.4, 0.98), (0.2, 1.1), (0.17, 1.16), (0.24, 1.27), (0.34, 1.4), (0.3, 1.41), (0.12, 1.2), (0, 1.16)], cloth)
        sub = o.modifiers.new('s', 'SUBSURF')
        sub.levels = sub.render_levels = 2
        for v in o.data.vertices:
            a = math.atan2(v.co.y, v.co.x)
            t = v.co.z / 1.4
            v.co.x *= 1 + 0.05 * math.sin(a * 7 + t * 3) * (0.4 + t)
            v.co.y *= 1 + 0.05 * math.cos(a * 6) * (0.4 + t)
        ring((0, 0, 0.35), 0.2, 0.045, red, (0, 0, 0))
        ball((0.02, -0.2, 0.33), 0.08, red, seg=24)
        disc(0, -0.72, -0.36, 0.29, 0.08, gold(), 0.03)
        with Group() as g:
            pig_relief(gold(), ink(), 0, 0.5)
        g.turn((0, 0, 0), (0, 0, 0), (0, -0.78, -0.36))
        for x, z, a in ((-0.68, -0.6, 20), (0.6, -0.62, -14), (0.74, -0.5, 52)):
            cyl((x, -0.4, z), 0.19, 0.05, gold(), 0.015, (math.radians(70), math.radians(a), 0), verts=48)
    elif name == 'apple':
        candy = mat('#d40f2c', 0.06, coat=1.0, sss=0.1)
        o = ball((0, 0, -0.12), 0.66, candy, (1.0, 1.0, 0.9), seg=320)
        for v in o.data.vertices:
            r = math.hypot(v.co.x, v.co.y) / 0.66
            if v.co.z > 0:
                v.co.z -= 0.24 * math.exp(-(r / 0.28) ** 2)
        cyl((0.04, 0, 0.55), 0.05, 0.56, mat('#e9c58f', 0.6), 0.02, (0, math.radians(9), 0))
        gilt = o.copy()
        gilt.data = o.data.copy()
        bpy.context.collection.objects.link(gilt)
        gilt.data.materials.clear()
        import bmesh
        bm = bmesh.new()
        bm.from_mesh(gilt.data)
        dead = [f for f in bm.faces if f.calc_center_median().z < 0.2 + 0.09 * math.sin(math.atan2(f.calc_center_median().y, f.calc_center_median().x) * 7) + 0.06 * math.sin(math.atan2(f.calc_center_median().y, f.calc_center_median().x) * 4 + 1)]
        bmesh.ops.delete(bm, geom=dead, context='FACES')
        bm.to_mesh(gilt.data)
        bm.free()
        gilt.data.materials.append(gold())
        sol = gilt.modifiers.new('t', 'SOLIDIFY')
        sol.thickness = 0.055
        sol.offset = 1
        b = gilt.modifiers.new('b', 'SUBSURF')
        b.levels = b.render_levels = 1
    elif name == 'ace':
        letter('A', '#ee7f74')
    elif name == 'king':
        letter('K', '#6f9fd8')
    elif name == 'queen':
        letter('Q', '#6fb08c')
    elif name == 'jack':
        letter('J', '#b58ac2')
    elif name == 'wild':
        for i in range(16):
            a = i / 16 * math.tau
            plate([(math.cos(a - 0.17) * 0.6, math.sin(a - 0.17) * 0.6 + 0.08), (math.cos(a) * 0.86, math.sin(a) * 0.86 + 0.08), (math.cos(a + 0.17) * 0.6, math.sin(a + 0.17) * 0.6 + 0.08)], 0.06, 0.08, gold(), 0.02)
        disc(0, 0, 0.08, 0.68, 0.18, gold(), 0.06)
        disc(0, -0.09, 0.08, 0.57, 0.08, porcelain('#ff8f8a'), 0.03)
        with Group() as g:
            pig_relief(porcelain('#ffb3ae'), ink(), -0.14, 1.05)
        g.turn((0, 0, 0), (0, 0, 0), (0, 0, 0.17))
        plate([(-0.95, -0.72), (0.95, -0.72), (0.86, -0.51), (0.95, -0.3), (-0.95, -0.3), (-0.86, -0.51)], -0.42, 0.12, red, 0.03)
        text('WILD', (0, -0.44, -0.515), 0.5, gold(), 0.03, 0.016, spacing=1.06)
    elif name in ('red', 'blue', 'gold'):
        face = {'red': red, 'blue': blue, 'gold': mat('#f7a90f', 0.18, 0.35, coat=1.0)}[name]
        coin_blank(gold(), face, 0.78, 0.63)
        pig_relief(mat('#ffd15c', 0.16, 0.9), mat({'red': '#6a0416', 'blue': '#081f66', 'gold': '#7a3d00'}[name], 0.4), -0.15, 1.12)
    elif name == 'money':
        coin_blank(gold(), mat('#ffcf57', 0.22, 0.8), 0.78, 0.61)
        ring((0, -0.13, 0), 0.55, 0.014, mat('#c97a10', 0.3, 0.9))
    elif name in ('mini', 'minor', 'major'):
        glaze, label = {'mini': ('#2f8f63', 'MINI'), 'minor': (BLUE, 'MINOR'), 'major': (RED, 'MAJOR')}[name]
        coin_blank(gold(), porcelain(glaze), 0.8, 0.66)
        text(label, (0, -0.2, 0.17), {'mini': 0.52, 'minor': 0.41, 'major': 0.41}[name], mat('#fff4e0', 0.2, coat=1.0), 0.03, 0.012)
        for i in range(3 if name == 'major' else 2 if name == 'minor' else 1):
            n = 3 if name == 'major' else 2 if name == 'minor' else 1
            star(((i - (n - 1) / 2) * 0.24, -0.2, 0.47), 0.1, gold())
    elif name == 'bomb':
        bomb_model(mat('#2b1118', 0.12, coat=1.0), gold())
    elif name == 'mega':
        bomb_model(red, gold(), True)
    elif name == 'piglet':
        with Group() as g:
            piglet(18, crown=True)
        g.turn((0, 0, 0), (0, 0, 0), (0, 0, -0.66), 0.98)
    elif name == 'cell':
        plate(rounded(1.96, 1.72, 0.12), 0.3, 0.1, mat('#24134a', 0.85))
        wall_with_holes(-1.0, 1.0, -0.88, 0.88, [rounded(1.78, 1.54, 0.16)], -0.1, 0.42, brass())
        frame_line(rounded(1.8, 1.56, 0.17), -0.11, 0.035, gold())
        for x in (-0.94, 0.94):
            for z in (-0.82, 0.82):
                ball((x, -0.11, z), 0.035, gold(), seg=16)


def star(at, r, m):
    x, y, z = at
    pts = [(x + math.sin(i * math.pi / 5) * (r if i % 2 == 0 else r * 0.45), z + math.cos(i * math.pi / 5) * (r if i % 2 == 0 else r * 0.45)) for i in range(10)]
    return plate(pts, y, 0.05, m, 0.012, 2)


SYMBOLS = ('mallet', 'vault', 'sack', 'apple', 'ace', 'king', 'queen', 'jack', 'wild', 'red', 'blue', 'gold', 'money', 'mini', 'minor', 'major', 'bomb', 'mega', 'piglet', 'cell')


def shot_symbol(name, folder='symbols', px=SYM_PX):
    reset(world=((1.0, 0.88, 0.8), 0.8))
    draw_symbol(name)
    if name in ('red', 'blue', 'gold', 'money', 'mini', 'minor', 'major', 'wild'):
        join_all([o for o in bpy.data.objects if o.type != 'LIGHT'], (0, 0, 0), (9, 0, -9))
    studio(0.62, 0.6)
    camera(SYM_W, SYM_H, px, elev=8 if name in ('mallet', 'sack', 'apple', 'piglet', 'bomb', 'mega') else 0)
    render(f'{folder}/{name}')


def shot_piglet(step):
    reset(world=((1.0, 0.86, 0.82), 0.45))
    piglet(72, step)
    studio(0.62, 0.72)
    camera(1.9, 1.5, 160, center=(0, 0.66), elev=8)
    render(f'props/run-{step}')


def shard(color, seed):
    """A piece of broken pig: a curved shell, glazed outside, raw clay inside."""
    rng = random.Random(seed * 7 + 1)
    n = rng.randint(4, 6)
    pts = []
    for i in range(n):
        a = (i + rng.uniform(-0.28, 0.28)) / n * math.tau
        r = rng.uniform(0.26, 0.5)
        pts.append((r * math.cos(a), r * math.sin(a) * rng.uniform(0.7, 1)))
    o = plate(pts, 0, 0.09, None, 0)
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=5, use_grid_fill=True)
    bm.to_mesh(o.data)
    bm.free()
    for v in o.data.vertices:
        v.co.y += 0.85 * (v.co.x ** 2 + v.co.z ** 2)
    outside = cracked(PIG_TINT[color], 0, 'solid', 0.62 if color == 'gold' else 0)
    o.data.materials.append(outside)
    o.data.materials.append(mat('#f3dcc4', 0.7))
    for p in o.data.polygons:
        p.use_smooth = False
        p.material_index = 0 if p.normal.y < -0.25 else 1
    o.rotation_euler = (rng.uniform(-0.7, 0.7), rng.uniform(-3, 3), rng.uniform(-0.8, 0.8) + (math.pi if seed == 4 else 0))


def shot_shard(color, seed):
    reset(world=((1.0, 0.86, 0.82), 0.45))
    shard(color, seed)
    studio(0.5, 0.6)
    camera(1.1, 1.1, 130)
    render(f'props/shard-{color}-{seed}')


# --- the cabinet -------------------------------------------------------------------------
#: Cabinet parts are drawn front on at 100 units-px a unit, 2 px a unit-px: the client's design pixels / 100.
CAB_PX = 200
ENAMEL = '#c4545a'


def bulbs(x0, x1, z, n, y=-0.2, r=0.045):
    for i in range(n):
        x = x0 + (x1 - x0) * i / (n - 1)
        disc(x, y + 0.05, z, r * 1.5, 0.05, gold(), 0.01, 32)
        ball((x, y, z), r, mat('#fff3c4', 0.2, emit=1.6), seg=24)


def cabinet(part):
    """One part; returns (width, height, elev) of its sprite in units."""
    cream, enamel = porcelain('#fbe8d2'), porcelain(ENAMEL)
    if part == 'header':
        # 9.40 × 1.30: a cornice the pigs stand on, over a band for the jackpots.
        box((0, 0.6, 0.5), (9.3, 1.9, 0.14), cream, 0.05)
        lathe_bar(9.3, [(0.52, 0.42), (0.5, 0.3), (0.42, 0.24), (0.4, 0.14)], brass())
        box((0, 0.2, -0.14), (9.1, 0.8, 0.94), enamel, 0.05)
        box((0, 0.2, -0.6), (9.26, 0.92, 0.09), brass(), 0.03)
        frame_line(rounded(8.94, 0.72, 0.08, 4, 0, -0.13), -0.2, 0.018, gold())
        return 9.4, 1.3, 9
    if part == 'post':
        # One period of the twisted column: tiles every 1.32.
        for i in range(-3, 4):
            for j, m in enumerate((porcelain('#fff0de'), brass(), porcelain(RED), brass())):
                pts = []
                for k in range(41):
                    t = k / 40
                    a = (t + j / 4) * math.tau
                    pts.append((math.cos(a) * 0.13, math.sin(a) * 0.13, (i + t) * 1.32))
                tube(pts, 0.105 if j % 2 == 0 else 0.055, m, smooth=False)
        return 0.6, 1.32, 0
    if part == 'plinth':
        # The bar under the reels.
        box((0, 0.2, 0), (9.3, 0.9, 0.34), cream, 0.07)
        box((0, 0.18, 0.15), (9.36, 0.95, 0.08), brass(), 0.03)
        box((0, 0.18, -0.16), (9.36, 0.95, 0.08), brass(), 0.03)
        return 9.4, 0.5, 6
    if part in ('cap', 'foot'):
        # Capital and base of a column.
        up = 1 if part == 'cap' else -1
        for z, r, h in ((0.0, 0.29, 0.13), (0.09 * up, 0.25, 0.12), (-0.09 * up, 0.27, 0.12)):
            cyl((0, 0, z), r, h, brass(), 0.03)
        return 0.7, 0.34, 0
    if part.startswith('plaque-'):
        kind = part.split('-')[1]
        c = {'mini': '#2f8f63', 'minor': BLUE, 'major': RED, 'grand': '#2b1118'}[kind]
        w = 2.5 if kind == 'grand' else 1.98
        plate(rounded(w, 0.64, 0.3, 14), -0.02, 0.14, gold(), 0.04, 5)
        plate(rounded(w - 0.12, 0.52, 0.25, 14), -0.06, 0.1, porcelain(c), 0.03, 4)
        frame_line(rounded(w - 0.2, 0.44, 0.215, 10), -0.065, 0.008, gold())
        return w + 0.1, 0.74, 0
    if part.startswith('cushion-'):
        c = {'red': '#8d0f26', 'blue': '#15308c', 'gold': '#b87408'}[part.split('-')[1]]
        velvet = mat(c, 0.75)
        principled(velvet).inputs['Sheen Weight'].default_value = 0.12
        bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 0))
        o = bpy.context.object
        o.scale = (2.3, 1.7, 0.42)
        bpy.ops.object.transform_apply(scale=True)
        finish(o, velvet, 0, subsurf=0)
        b = o.modifiers.new('s', 'SUBSURF')
        b.levels = b.render_levels = 4
        o.data.materials.clear()
        o.data.materials.append(velvet)
        for d in (-1, 1):
            ball((d * 0.88, -0.52, 0.0), 0.085, gold(), seg=32)
            cyl((d * 0.9, -0.54, -0.13), 0.035, 0.17, gold(), 0.01, top=0.06)
        return 2.3, 0.62, 12
    if part == 'reel':
        # One reel of ivory porcelain, a drum seen front on: tiles sideways.
        drum = cyl((0, 2.0, 0), 2.9, 1.6, mat('#fff4e2', 0.35, coat=0.7), 0, (0, math.pi / 2, 0), verts=256)
        drum.scale = (1, 1, 1)
        return 1.52, 3.96, 0
    if part == 'snout':
        o = cyl((0, 0.05, 0), 0.98, 0.34, brass(), 0.09, FRONT, verts=192, segments=8)
        o.scale = (1.08, 0.94, 1)
        o = cyl((0, -0.16, 0), 0.86, 0.5, porcelain('#ff8d88'), 0.2, FRONT, verts=192, segments=16)
        o.scale = (1.09, 0.93, 1)
        for d in (-1, 1):
            ball((d * 0.3, -0.37, 0.02), 0.165, mat('#7c1524', 0.35, coat=0.8), (0.78, 0.5, 1.3), seg=64)
        return 2.3, 2.0, 0
    if part == 'button':
        disc(0, 0.04, 0, 0.5, 0.16, brass(), 0.06)
        disc(0, -0.05, 0, 0.41, 0.16, porcelain('#fdeeda'), 0.07)
        return 1.1, 1.1, 0
    if part == 'deck':
        plate(rounded(5.4, 2.4, 0.42, 14), 0.0, 0.5, brass(), 0.1, 6)
        plate(rounded(5.2, 2.2, 0.36, 14), -0.06, 0.3, porcelain('#f3b1a6'), 0.07, 6)
        frame_line(rounded(4.96, 1.96, 0.28, 12), -0.075, 0.014, gold())
        return 5.6, 2.6, 0
    if part == 'well':
        # A sunken enamel readout.
        wall_with_holes(-1.1, 1.1, -0.45, 0.45, [rounded(1.9, 0.6, 0.18, 10)], -0.02, 0.2, holdout())
        plate(rounded(1.9, 0.6, 0.18, 10), 0.09, 0.05, mat('#5b1222', 0.75), 0.0)
        frame_line(rounded(1.92, 0.62, 0.19, 10), -0.02, 0.045, gold())
        return 2.1, 0.8, 0
    if part == 'pill':
        plate(rounded(2.3, 0.86, 0.425, 16), 0.0, 0.24, brass(), 0.07, 6)
        plate(rounded(2.14, 0.7, 0.345, 16), -0.05, 0.2, porcelain(RED), 0.09, 8)
        return 2.4, 0.96, 0


def lathe_bar(w, profile, m):
    """A moulding: the profile (depth, z) drawn along x."""
    n = len(profile)
    verts = [(x, -d, z) for x in (-w / 2, w / 2) for d, z in profile]
    me = bpy.data.meshes.new('bar')
    me.from_pydata(verts, [], [(i, i + 1, i + 1 + n, i + n) for i in range(n - 1)])
    me.validate()
    o = bpy.data.objects.new('bar', me)
    bpy.context.collection.objects.link(o)
    bpy.context.view_layer.objects.active = o
    return finish(o, m)


CABINET = ('header', 'post', 'plinth', 'cap', 'foot', 'plaque-mini', 'plaque-minor', 'plaque-major', 'plaque-grand', 'cushion-red', 'cushion-blue', 'cushion-gold', 'reel', 'snout', 'button', 'deck', 'well', 'pill')


def shot_cabinet(part):
    reset(world=((1.0, 0.88, 0.8), 0.7))
    w, h, elev = cabinet(part)
    k = 0.62 if max(w, h) < 3 else 1.3 if max(w, h) < 6 else 2.1
    studio(k, 0.62 if part != 'reel' else 0.5)
    camera(w, h, CAB_PX, elev=elev)
    render(f'cabinet/{part}')


# --- lettering -----------------------------------------------------------------------------
def sign(words, size, fill, y=0.0, arc=0.0, spacing=1.02):
    """Enamelled brass letters on one line. `arc` bends the baseline up in the middle (units)."""
    objs = []
    widths = []
    probe = text('H' + 'H', (0, 0, 0), size, None, 0, 0)
    bpy.data.objects.remove(probe)
    x = 0
    for ch in words:
        if ch == ' ':
            x += size * 0.32
            widths.append(None)
            continue
        o = text(ch, (0, 0, 0), size, None, 0, 0, align='LEFT')
        bpy.context.view_layer.update()
        w = o.bound_box[4][0] - o.bound_box[0][0]
        left = o.bound_box[0][0]
        bpy.data.objects.remove(o)
        widths.append((x, w, left))
        x += w + size * 0.055 * spacing
    total = x - size * 0.055 * spacing
    for ch, spot in zip(words, widths):
        if spot is None:
            continue
        cx = spot[0] + spot[1] / 2 - total / 2
        t = cx / (total / 2 + 1e-6)
        lift, tilt = arc * (1 - t * t), math.degrees(math.atan(2 * arc * t / (total / 2 + 1e-6))) if arc else 0
        with Group() as g:
            for m, yy, ext, bev, off in ((brass(), 0.06, size * 0.1, size * 0.045, size * 0.028), (porcelain(fill), -size * 0.075, size * 0.03, size * 0.03, -size * 0.022)):
                text(ch, (-spot[2] - spot[1] / 2, yy, 0), size, m, ext, bev, offset=off, align='LEFT')
        g.turn((0, 0, 0), (0, tilt, 0), (cx, 0, y + lift))
        objs += g.objs
    return total, objs


LETTERS = {
    # name: (text, fill, the outline `pack` draws)
    'boom': ('BOOM!', RED, '#4a0512'), 'grow': ('GROW!', BLUE, '#0a1c58'), 'greed': ('GREED!', '#ffc02e', '#5b2c00'),
    'red-blue': ('SKY HIGH!', '#8a3bd0', '#2a0d52'), 'red-gold': ('SMASH & GRAB!', '#f2622a', '#56160a'), 'blue-gold': ('HOG HEAVEN!', '#2f9f6b', '#0a3a26'),
    'riot': ('PIGGY RIOT!', '#ff6f86', '#5d0a24'),
    'big': ('BIG WIN', RED, '#4a0512'), 'mega': ('MEGA WIN', BLUE, '#0a1c58'), 'epic': ('HOG WILD', '#ff6f86', '#5d0a24'), 'max': ('WHOLE HOG', '#ffc02e', '#5b2c00'),
    'total': ('TOTAL WIN', '#ff8d88', '#5d0a24'),
    'cannonball': ('CANNONBALL!', RED, '#4a0512'), 'huff': ('HUFF & PUFF!', BLUE, '#0a1c58'), 'stampede': ('STAMPEDE!', '#ffc02e', '#5b2c00'),
    'panic': ('PANIC!', '#ff6f86', '#5d0a24'), 'encore': ('ENCORE!', '#f2622a', '#56160a'),
    'mini': ('MINI', '#2f9f6b', '#0a3a26'), 'minor': ('MINOR', BLUE, '#0a1c58'), 'major': ('MAJOR', RED, '#4a0512'), 'grand': ('GRAND', '#ffc02e', '#5b2c00')
}


def shot_letters(name):
    reset(world=((1.0, 0.88, 0.8), 0.75))
    words, fill, _ = LETTERS[name]
    total, objs = sign(words, 1.5, fill, 0, 0.14 if len(words) < 8 else 0.24)
    join_all(objs, (0, 0, 0), (-10, 0, 0))
    studio(1.4, 0.62)
    camera(total + 1.0, 2.3, 1000 / (total + 1.0) if total > 5 else 180, center=(0, 0.1), elev=0)
    render(f'letters/{name}')


def shot_digit(ch, name):
    reset(world=((1.0, 0.88, 0.8), 0.85))
    total, _ = sign(ch, 1.5, '#fff3dc')
    studio(0.9, 0.55)
    camera(total + 0.5, 2.0, 100, center=(0, 0), elev=0)
    render(f'digits/{name}')


DIGITS = {**{str(i): str(i) for i in range(10)}, 'dot': '.', 'comma': ',', 'k': 'K', 'm': 'm', 'b': 'B', 'x': '×', 'plus': '+'}


def logo():
    """PIGGY over RIOT, the O of RIOT a snout."""
    total, objs = sign('PIGGY', 1.9, '#ff8d92', 0.72, 0.22, 1.0)
    _, riot = sign('RI', 1.95, RED, 0, 0, 1.0)
    join_all(riot, (0, 0, 0), (0, 0, 0), (-1.42, -0.12, -0.8))
    _, tee = sign('T', 1.95, RED, 0, 0, 1.0)
    join_all(tee, (0, 0, 0), (0, 0, 0), (1.95, -0.12, -0.8))
    with Group() as g:
        o = cyl((0, -0.12, 0), 0.78, 0.42, brass(), 0.09, FRONT, verts=192, segments=8)
        o.scale = (1.06, 0.95, 1)
        o = cyl((0, -0.32, 0), 0.65, 0.4, porcelain('#ff9d9c'), 0.16, FRONT, verts=192, segments=12)
        o.scale = (1.08, 0.94, 1)
        for d in (-1, 1):
            ball((d * 0.22, -0.5, 0.0), 0.125, mat('#6a1020', 0.35, coat=0.8), (0.78, 0.5, 1.3), seg=48)
    g.turn((0, 0, 0), (0, -8, 0), (0.51, -0.12, -0.8))
    # Ears on the first word.
    for d in (-1, 1):
        with Group() as ear:
            for m, k, yy in ((porcelain('#ff8d92'), 1.0, 0.1), (porcelain('#ffc4c0'), 0.6, -0.02)):
                plate([(-0.34 * k, 0), (0.34 * k, 0), (0.26 * k, 0.42 * k), (0, 0.72 * k), (-0.26 * k, 0.42 * k)], yy, 0.16, m, 0.07, 6)
        ear.turn((0, 0, 0), (0, d * 24, 0), (d * total * 0.36, 0, 1.44))
    return total


def shot_logo():
    reset(world=((1.0, 0.88, 0.8), 0.7))
    total = logo()
    studio(1.6, 0.6)
    camera(max(total, 6) + 0.5, 4.7, 150, center=(0, 0.15), elev=0)
    render('letters/logo')


# --- outside the windows ---------------------------------------------------------------------
def fair():
    """The village fair at golden hour, seen through the hall's windows."""
    sky = bpy.data.materials.new('sky')
    sky.use_nodes = True
    nt = sky.node_tree
    out = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL')
    em = nt.nodes.new('ShaderNodeEmission')
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    grad = nt.nodes.new('ShaderNodeTexCoord')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(grad.outputs['Generated'], sep.inputs[0])
    nt.links.new(sep.outputs[1], ramp.inputs[0])
    e = ramp.color_ramp.elements
    e[0].color, e[1].color = linear('#ffd98f'), linear('#7fb7d8')
    mid = ramp.color_ramp.elements.new(0.45)
    mid.color = linear('#ffc2a3')
    nt.links.new(ramp.outputs[0], em.inputs[0])
    em.inputs[1].default_value = 1.0
    nt.links.new(em.outputs[0], out.inputs[0])
    bpy.ops.mesh.primitive_plane_add(size=1, location=(0, 14, 5), rotation=FRONT)
    bpy.context.object.scale = (40, 16, 1)
    bpy.context.object.data.materials.append(sky)
    for i, (x, r, c) in enumerate(((-9, 6, '#7fae7a'), (3, 8, '#6d9f78'), (13, 6, '#86b37d'), (-2, 7, '#92bb80'))):
        ball((x, 10 + i * 0.4, -r + 1.6), r, mat(c, 0.9), (1.4, 0.5, 1))
    for x, w, c in ((-11, 2.4, RED), (-7.6, 1.9, BLUE), (-3.6, 2.6, RED), (6.6, 2.4, '#2f9f6b'), (10.4, 2.1, RED)):
        n = 12
        for i in range(n):
            m = mat(c if i % 2 else '#fff3e2', 0.6)
            a0, a1 = i / n * math.tau, (i + 1) / n * math.tau
            me = bpy.data.meshes.new('t')
            me.from_pydata([(0, 0, w * 1.5), (math.cos(a0) * w * 0.8, math.sin(a0) * w * 0.8, w * 0.75), (math.cos(a1) * w * 0.8, math.sin(a1) * w * 0.8, w * 0.75), (math.cos(a0) * w * 0.7, math.sin(a0) * w * 0.7, 0), (math.cos(a1) * w * 0.7, math.sin(a1) * w * 0.7, 0)], [], [(0, 1, 2), (1, 3, 4, 2)])
            o = bpy.data.objects.new('t', me)
            bpy.context.collection.objects.link(o)
            o.location = (x, 5, 0)
            me.materials.append(m)
        ball((x, 5, w * 1.5), 0.12, gold())
        plate([(x, w * 1.5 + 0.1), (x + 0.6, w * 1.5 + 0.35), (x, w * 1.5 + 0.6)], 5, 0.02, mat(RED, 0.6), 0)
    for s in (-1, 1):
        light((s * 6, -6, 9), (0, 6, 1), 900, 5, (1, 0.86, 0.66))


def wheel(night=False):
    """The Ferris wheel's rim and spokes, so the client can turn it."""
    white, red = mat('#fff3e2', 0.4), mat(RED, 0.35, coat=0.5)
    for y in (-0.3, 0.3):
        ring((0, y, 0), 2.6, 0.06, white)
        ring((0, y, 0), 2.1, 0.03, red)
        for i in range(12):
            with Group() as g:
                cyl((0, y, 1.3), 0.03, 2.6, white, 0)
            g.turn((0, 0, 0), (0, i * 30, 0))
    cyl((0, 0, 0), 0.3, 0.9, gold(), 0.05, FRONT)
    for i in range(24):
        a = i / 24 * math.tau
        ball((math.cos(a) * 2.6, -0.4, math.sin(a) * 2.6), 0.075, mat('#fff0b8', 0.2, emit=2), seg=16)


def shot_fair(part):
    reset(world=((1.0, 0.86, 0.8), 0.7), transparent=part != 'fair')
    if part == 'fair':
        fair()
        camera(26, 9, 50, center=(0, 3.4))
    elif part == 'wheel':
        wheel()
        studio(2, 0.8)
        camera(5.6, 5.6, 60)
    else:
        for i in range(1):
            cyl((0, 0, -0.32), 0.36, 0.4, porcelain(RED), 0.06, top=0.42)
            cyl((0, 0, 0.32), 0.5, 0.24, porcelain('#fff3e2'), 0.03, top=0.02)
            for d in (-1, 1):
                cyl((d * 0.34, 0, 0.03), 0.025, 0.4, brass(), 0)
        studio(0.7, 0.7)
        camera(1.1, 1.2, 60)
    render(f'hall/{part}')


#: The door opens towards the viewer, hinged on the left. Crop of the hall's frame, px.
DOOR_CROP = (300, 0, 1260, 620)
DOOR_ANGLES = (0, 6, 14, 25, 38, 52, 66, 79, 90)


def shot_door(index):
    reset(world=((0.95, 0.8, 0.84), 0.62), look='AgX - Punchy')
    with Group() as g:
        vault_door()
    cx, _, cz = VAULT
    g.turn((cx - VAULT_R, -0.15, cz), (0, 0, -DOOR_ANGLES[index]))
    light((-4, -14, 11), (0, 0, 4), 2100, 6, (1, 0.92, 0.86))
    light((9, -9, 8), (0, 0, 5), 620, 4, (1, 0.7, 0.62))
    light((-9, -6, 6), (0, 0, 5), 380, 2, (1, 0.8, 0.55))
    if index:
        light((cx + 1, 2.5, cz), (cx - 2, -3, cz), 300, 3, (1, 0.7, 0.3))
    cam = camera(**HALL_CAM)
    cam.data.shift_y = HALL_SHIFT
    sc = bpy.context.scene
    x0, y0, x1, y1 = DOOR_CROP
    sc.render.use_border = True
    sc.render.use_crop_to_border = True
    sc.render.border_min_x, sc.render.border_max_x = x0 / 1920, x1 / 1920
    sc.render.border_min_y, sc.render.border_max_y = 1 - y1 / 1080, 1 - y0 / 1080
    render(f'door/{index}')


# --- the lobby cover ---------------------------------------------------------------------------
def cover():
    """Key art: the shelf a moment before the red one goes, the sign over it."""
    reset(world=((1.0, 0.86, 0.84), 0.5), transparent=False, look='AgX - Punchy', samples=160)
    hall()
    with Group() as g:
        vault_door()
    assert g
    # What the windows show.
    sky = mat('#ffd2a6', 1.0, emit=0.9)
    bpy.ops.mesh.primitive_plane_add(size=1, location=(0, 9, 6), rotation=FRONT)
    bpy.context.object.scale = (60, 24, 1)
    bpy.context.object.data.materials.append(sky)
    y = -10.6
    box((0, y + 0.2, 1.05), (9.6, 1.9, 0.3), porcelain('#fbe8d2'), 0.07)
    box((0, y + 0.2, 0.82), (9.4, 1.8, 0.2), brass(), 0.05)
    box((0, y + 0.3, -0.2), (9.1, 1.6, 1.9), porcelain(ENAMEL), 0.05)
    for color, fat, face, x, size, turn, gaze in (('blue', 1, 'worried', 2.5, 0.78, -16, (-0.9, 0.1)), ('gold', 1, 'happy', -2.5, 0.78, 16, None), ('red', 3, 'panic', 0, 0.76, 0, (0.0, 0.5))):
        with Group() as p:
            pig(color, fat, face, gaze=gaze)
        p.turn((0, 0, 0), (0, 0, turn), (x, y - 0.1, 1.2), size)
    with Group() as sign_:
        logo()
    sign_.turn((0, 0, 0), (-4, 0, 0), (0, y + 1.0, 4.42), 0.49)
    rng = random.Random(4)
    for i in range(46):
        a = rng.uniform(0, math.tau)
        d = rng.uniform(1.6, 5.2)
        x, z = math.cos(a) * d * 1.15, 2.6 + math.sin(a) * d * 0.62
        # Nothing in front of a face or the sign.
        if abs(x) < 2.2 and z > 3.2:
            continue
        cyl((x, y + (rng.uniform(0.9, 2.2) if z > 1.7 else rng.uniform(-1.4, -0.9)), z), 0.17, 0.045, gold(), 0.012, (rng.uniform(-3, 3), rng.uniform(-3, 3), 0), verts=48)
    for i, x in enumerate((-4.1, -3.75, 3.8, 4.15, 1.32, -1.3)):
        coin_stack(x, y - 0.42, 1.2, (7, 4, 5, 8, 2, 3)[i], i, 0.19)
    light((-3.6, y - 6, 6.4), (0, y, 2.2), 620, 2.4, (1, 0.94, 0.86))
    light((4.6, y - 3, 3.4), (0, y, 2), 220, 1.2, (1, 0.72, 0.6), size_y=4)
    light((0, y + 3.2, 5.6), (0, y, 2.4), 420, 2.4, (1, 0.8, 0.45))
    cam = camera(1920, 1080, 1, lens=30, loc=(0, -17.5, 2.9), aim=(0, 0, 2.9))
    cam.data.shift_y = 0.012
    bpy.context.scene.render.resolution_percentage = int(os.environ.get('PIGGY_PCT', '100'))
    render('cover')


# --- packing -------------------------------------------------------------------------------
PUBLIC = os.path.join(ROOT, 'public', 'slots', 'piggyriot')
ATLAS_JSON = os.path.join(ROOT, 'app', 'utils', 'slots', 'piggyriot-atlas.json')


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
    print(f'[piggy] {os.path.relpath(path, ROOT)} {w}x{h} {os.path.getsize(path) // 1024} KB')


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
    """A rounded enamel edge behind lettering, `drop` px deeper at the bottom."""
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
    import json
    import numpy as np
    data = json.load(open(ATLAS_JSON)) if os.path.exists(ATLAS_JSON) else {}
    want = lambda n: not only or n in only
    if want('symbols'):
        sprites = {n: load(f'symbols/{n}') for n in SYMBOLS}
        for n in range(4):
            sprites[f'run-{n}'] = shrink(load(f'props/run-{n}'), 0.9)
        for c in PIG_TINT:
            for n in range(6):
                sprites[f'shard-{c}-{n}'] = shrink(load(f'props/shard-{c}-{n}'), 0.8)
        data['symbols'] = atlas('symbols', sprites)
    if want('pigs'):
        eyes = {}
        for c in PIG_TINT:
            sprites = {}
            for fat in range(4):
                calm = load(f'pigs/{c}-{fat}-calm')
                sprites[f'{c}-{fat}'] = calm
                for face in FACES[1:]:
                    # The face alone: the rectangle that differs from the calm body, feathered.
                    a = load(f'pigs/{c}-{fat}-{face}')
                    diff = np.abs(a[..., :3] * a[..., 3:] - calm[..., :3] * calm[..., 3:]).max(axis=2) > 0.12
                    ys = np.where(diff.sum(axis=1) > 3)[0]
                    xs = np.where(diff.sum(axis=0) > 3)[0]
                    m = 14
                    y0, y1, x0, x1 = max(0, ys.min() - m), min(a.shape[0], ys.max() + m), max(0, xs.min() - m), min(a.shape[1], xs.max() + m)
                    mask = np.zeros(a.shape[:2], dtype=np.float32)
                    yy, xx = np.mgrid[y0:y1, x0:x1]
                    edge = np.minimum(np.minimum(yy - y0, y1 - 1 - yy), np.minimum(xx - x0, x1 - 1 - xx))
                    mask[y0:y1, x0:x1] = np.clip((edge + 1) / 10, 0, 1)
                    a[..., 3] *= mask
                    sprites[f'{c}-{fat}-{face}'] = a
            data[f'pig-{c}'] = atlas(f'pig-{c}', sprites, 88)
            eyes.update(json.load(open(os.path.join(OUT, 'pigs', f'eyes-{c}.json'))))
        data['eyes'] = eyes
    if want('pigs') or want('extras'):
        extras = {f'glow-{f}': load(f'pigs/glow-{f}') for f in (1, 2, 3)}
        extras.update({f'seams-{f}-{n}': load(f'pigs/seams-{f}-{n}') for f in range(4) for n in (1, 2, 3)})
        data['pig-extras'] = atlas('pig-extras', extras, 84)
    if want('letters'):
        sprites = {f't-{n}': outline(shrink(load(f'letters/{n}'), 0.86), LETTERS[n][2], 9, 9) for n in LETTERS}
        sprites['logo'] = outline(shrink(load('letters/logo'), 0.86), '#4a0a1e', 11, 11)
        for n in DIGITS:
            sprites[f'digit-{n}'] = outline(shrink(load(f'digits/{n}'), 0.8), '#5d0a24', 5, 5)
        data['letters'] = atlas('letters', sprites, 86)
    if want('cabinet'):
        dom = ('snout', 'button', 'deck', 'well', 'pill')
        sprites = {n: load(f'cabinet/{n}') for n in CABINET if n not in dom}
        for n in ('wheel', 'gondola'):
            sprites[n] = load(f'hall/{n}')
        data['cabinet'] = atlas('cabinet', sprites, 88)
        for n in dom:
            save(load(f'cabinet/{n}'), os.path.join(PUBLIC, f'{n}.webp'), 88)
    if want('giants'):
        data['giants'] = atlas('giants', {f'giant-{n}': load(f'giants/{n}') for n in SYMBOLS[:8]}, 82)
    if want('door'):
        data['door'] = atlas('door', {f'door-{n}': shrink(load(f'door/{n}'), 0.8) for n in range(len(DOOR_ANGLES))}, 84)
    if want('cover'):
        save(shrink(load('cover'), 0.5), os.path.join(ROOT, 'public', 'images', 'games', 'piggyriot.webp'), 88)
    if want('hall'):
        for n in ('day', 'night', 'fair'):
            save(load(f'hall/{n}'), os.path.join(PUBLIC, f'{n}.webp'), 86)
    import hashlib
    digest = hashlib.sha1()
    for n in sorted(os.listdir(PUBLIC)):
        digest.update(open(os.path.join(PUBLIC, n), 'rb').read())
    data['version'] = digest.hexdigest()[:8]
    with open(ATLAS_JSON, 'w') as f:
        f.write(json.dumps(data, separators=(',', ':')) + '\n')


# --- entry -------------------------------------------------------------------------------
def main():
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    group, names = args[0], args[1:]
    if group == 'pig':
        color, fat, face = names[0], int(names[1]), names[2]
        shot_pig(color, fat, face, *(names[3:4]))
    elif group == 'pigs':
        for name in names or ('red', 'blue', 'gold', 'glow', 'seams'):
            shot_pigs([name])
    elif group == 'hall':
        for part in names or ('day', 'night'):
            shot_hall(part)
    elif group == 'fair':
        for part in names or ('fair', 'wheel', 'gondola'):
            shot_fair(part)
    elif group == 'door':
        for i in map(int, names or range(len(DOOR_ANGLES))):
            shot_door(i)
    elif group == 'cabinet':
        for part in names or CABINET:
            shot_cabinet(part)
    elif group == 'letters':
        for name in names or LETTERS:
            shot_letters(name)
    elif group == 'digits':
        for name in names or DIGITS:
            shot_digit(DIGITS[name], name)
    elif group == 'cover':
        cover()
    elif group == 'logo':
        shot_logo()
    elif group == 'symbols':
        for name in names or SYMBOLS:
            shot_symbol(name)
    elif group == 'giants':
        # The cannonball's 3 × 3 symbols.
        for name in SYMBOLS[:8]:
            shot_symbol(name, 'giants', 300)
    elif group == 'piglets':
        for step in range(4):
            shot_piglet(step)
    elif group == 'pack':
        pack(names)
    elif group == 'shards':
        for color in PIG_TINT:
            for seed in range(6):
                shot_shard(color, seed)


main()
