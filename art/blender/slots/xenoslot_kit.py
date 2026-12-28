"""What every Xeno Slot model is built from: Cycles, the film lights, clay that melts together, and faces.

Front view: x is right, z is up, the camera looks along +y. Units are roughly a symbol: -1 to 1.
"""
import bpy, bmesh, math, os, random, struct, zlib
from mathutils import Vector, noise
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
OUT = os.environ.get('XENO_OUT', '/tmp/xenoslot')
SAMPLES = int(os.environ.get('XENO_SAMPLES', '80'))
os.makedirs(OUT, exist_ok=True)

FRONT = (math.pi / 2, 0, 0)
INK = '#160d22'
SKIN, SKIN_DARK = '#7be83c', '#34a82e'
SLIME = '#8dff3c'
CREAM = '#fff1d2'
BARN = '#c5281f'


def linear(h):
    h = h.lstrip('#')
    out = []
    for i in (0, 2, 4):
        v = int(h[i:i + 2], 16) / 255
        out.append(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4)
    return (*out, 1)


def lerp(a, b, t):
    return a + (b - a) * t


def smooth(t):
    t = max(0, min(1, t))
    return t * t * (3 - 2 * t)


# --- fonts --------------------------------------------------------------------------
def font(name):
    """An @fontsource woff as a ttf Blender can load."""
    path = os.path.join(OUT, f'{name}.ttf')
    if not os.path.exists(path):
        pkg = name.rsplit('-latin', 1)[0]
        data = open(os.path.join(ROOT, 'node_modules', '@fontsource', pkg, 'files', f'{name}.woff'), 'rb').read()
        flavor, count = struct.unpack('>4s', data[4:8])[0], struct.unpack('>H', data[12:14])[0]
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


BANGERS = 'bangers-latin-400-normal'

# --- materials -----------------------------------------------------------------------
_mats = {}


def node(m, kind):
    return next(n for n in m.node_tree.nodes if n.type == kind)


def mat(color, rough=0.35, metal=0.0, coat=0.0, emit=0.0, sss=0.0, trans=0.0, bump=0.0, grain=6.0, mottle=0.0, glow=None):
    """`bump` presses thumbprints of `grain` into it, `mottle` lets the colour wander."""
    key = (color, rough, metal, coat, emit, sss, trans, bump, grain, mottle, glow)
    if key in _mats:
        return _mats[key]
    m = bpy.data.materials.new('m')
    m.use_nodes = True
    b = node(m, 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = linear(color)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    b.inputs['Coat Weight'].default_value = coat
    b.inputs['Coat Roughness'].default_value = 0.05
    b.inputs['Transmission Weight'].default_value = trans
    if sss:
        b.inputs['Subsurface Weight'].default_value = sss
        c = linear(color)
        b.inputs['Subsurface Radius'].default_value = (0.2 + c[0], 0.2 + c[1], 0.2 + c[2])
        b.inputs['Subsurface Scale'].default_value = 0.12
    if emit:
        b.inputs['Emission Color'].default_value = linear(glow or color)
        b.inputs['Emission Strength'].default_value = emit
    nt = m.node_tree
    if bump or mottle:
        at = nt.nodes.new('ShaderNodeTexCoord')
        n = nt.nodes.new('ShaderNodeTexNoise')
        n.inputs['Scale'].default_value = grain
        n.inputs['Detail'].default_value = 3
        nt.links.new(at.outputs['Object'], n.inputs['Vector'])
        if bump:
            u = nt.nodes.new('ShaderNodeBump')
            u.inputs['Strength'].default_value = bump
            u.inputs['Distance'].default_value = 0.05
            nt.links.new(n.outputs['Fac'], u.inputs['Height'])
            nt.links.new(u.outputs['Normal'], b.inputs['Normal'])
        if mottle:
            mix = nt.nodes.new('ShaderNodeHueSaturation')
            mix.inputs['Color'].default_value = linear(color)
            ramp = nt.nodes.new('ShaderNodeMapRange')
            ramp.inputs['From Min'].default_value, ramp.inputs['From Max'].default_value = 0.3, 0.7
            ramp.inputs['To Min'].default_value, ramp.inputs['To Max'].default_value = 1 - mottle, 1 + mottle
            nt.links.new(n.outputs['Fac'], ramp.inputs['Value'])
            nt.links.new(ramp.outputs['Result'], mix.inputs['Value'])
            nt.links.new(mix.outputs['Color'], b.inputs['Base Color'])
    _mats[key] = m
    return m


def clay(c, **k): return mat(c, **{'rough': 0.42, 'coat': 0.35, 'sss': 0.25, 'bump': 0.18, 'grain': 3.2, **k})
def gloss(c, **k): return mat(c, **{'rough': 0.2, 'coat': 1.0, 'sss': 0.12, **k})
def chrome(c='#dbe4ef'): return mat(c, 0.16, 1.0)
def gold(c='#ffb733'): return mat(c, 0.2, 1.0)
def lamp(c, e=4.0): return mat(c, 0.4, emit=e)
def ooze(c=SLIME, e=0.35): return mat(c, 0.06, coat=1.0, sss=0.5, emit=e)
def wood(c, k=1.0): return mat(c, 0.62, bump=0.5 * k, grain=9.0, mottle=0.14)


def glass(tint='#d9fff0', shine=0.5):
    """A thin dome: see-through where you look straight at it, bright at the edges. Keeps the alpha of the film."""
    key = ('glass', tint, shine)
    if key in _mats:
        return _mats[key]
    m = bpy.data.materials.new('glass')
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out, mix = nt.nodes.new('ShaderNodeOutputMaterial'), nt.nodes.new('ShaderNodeMixShader')
    clear, shiny, rim, add = nt.nodes.new('ShaderNodeBsdfTransparent'), nt.nodes.new('ShaderNodeBsdfGlossy'), nt.nodes.new('ShaderNodeEmission'), nt.nodes.new('ShaderNodeAddShader')
    shiny.inputs['Roughness'].default_value = 0.05
    rim.inputs['Color'].default_value = linear(tint)
    rim.inputs['Strength'].default_value = shine
    face = nt.nodes.new('ShaderNodeLayerWeight')
    face.inputs['Blend'].default_value = 0.28
    ramp = nt.nodes.new('ShaderNodeMapRange')
    ramp.inputs['To Min'].default_value, ramp.inputs['To Max'].default_value = 0.05, 0.75
    nt.links.new(face.outputs['Facing'], ramp.inputs['Value'])
    nt.links.new(ramp.outputs['Result'], mix.inputs[0])
    nt.links.new(shiny.outputs[0], add.inputs[0])
    nt.links.new(rim.outputs[0], add.inputs[1])
    nt.links.new(clear.outputs[0], mix.inputs[1])
    nt.links.new(add.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs[0])
    _mats[key] = m
    return m


# --- scene ---------------------------------------------------------------------------
def reset(samples=None, transparent=True, world=('#6a5a9a', 0.55), exposure=0.0, look='Medium High Contrast', mirror=0.8):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    _mats.clear()
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    prefs.compute_device_type = 'METAL'
    prefs.get_devices()
    for d in prefs.devices:
        d.use = True
    sc.cycles.device = 'GPU'
    sc.cycles.samples = samples or SAMPLES
    sc.cycles.use_denoising = True
    sc.cycles.max_bounces = 8
    sc.cycles.transparent_max_bounces = 16
    sc.render.film_transparent = transparent
    sc.view_settings.view_transform = 'Standard'
    sc.view_settings.look = look
    sc.view_settings.exposure = exposure
    w = bpy.data.worlds.new('w')
    sc.world = w
    w.use_nodes = True
    nt = w.node_tree
    bg = next(n for n in nt.nodes if n.type == 'BACKGROUND')
    bg.inputs[0].default_value = linear(world[0])
    bg.inputs[1].default_value = world[1]
    if mirror:
        # What chrome and glaze look at: a bright studio with a dark floor and two soft boxes.
        see, up, ramp = nt.nodes.new('ShaderNodeTexCoord'), nt.nodes.new('ShaderNodeSeparateXYZ'), nt.nodes.new('ShaderNodeValToRGB')
        path, mix, there = nt.nodes.new('ShaderNodeLightPath'), nt.nodes.new('ShaderNodeMixShader'), nt.nodes.new('ShaderNodeBackground')
        fit = nt.nodes.new('ShaderNodeMapRange')
        fit.inputs['From Min'].default_value, fit.inputs['From Max'].default_value = -1, 1
        el = ramp.color_ramp.elements
        el[0].position, el[0].color = 0.0, linear('#2a1440')
        el[1].position, el[1].color = 1.0, linear('#fff4dd')
        for at, c in ((0.3, '#7a3a5a'), (0.47, '#ffb070'), (0.52, '#5a4a80'), (0.62, '#c9b8e0'), (0.72, '#ffffff'), (0.85, '#a89ac8')):
            el.new(at).color = linear(c)
        there.inputs[1].default_value = mirror
        nt.links.new(see.outputs['Generated'], up.inputs[0])
        nt.links.new(up.outputs['Z'], fit.inputs['Value'])
        nt.links.new(fit.outputs['Result'], ramp.inputs[0])
        nt.links.new(ramp.outputs[0], there.inputs[0])
        nt.links.new(path.outputs['Is Glossy Ray'], mix.inputs[0])
        nt.links.new(bg.outputs[0], mix.inputs[1])
        nt.links.new(there.outputs[0], mix.inputs[2])
        out = next(n for n in nt.nodes if n.type == 'OUTPUT_WORLD')
        nt.links.new(mix.outputs[0], out.inputs[0])
    return sc


def light(loc, aim, energy, size, color='#ffffff', size_y=None, shadow=True):
    l = bpy.data.lights.new('l', 'AREA')
    l.energy, l.size = energy, size
    if size_y:
        l.shape, l.size_y = 'RECTANGLE', size_y
    l.color = linear(color)[:3]
    l.use_shadow = shadow
    o = bpy.data.objects.new('l', l)
    bpy.context.scene.collection.objects.link(o)
    o.location = loc
    o.rotation_euler = (Vector(aim) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    return o


def film(k=1.0, power=1.0, rim='#8dff5a', key='#fff0d8'):
    """The poster's light: a warm lamp from the upper left, the ship's green on the right shoulder, dusk from below."""
    light((-3.4 * k, -4.2 * k, 4.8 * k), (0, 0, 0.1), 400 * k * k * power, 2.4 * k, key)
    # The window in every eye.
    light((-1.7 * k, -5 * k, 3.6 * k), (0, 0, 0.2), 60 * k * k * power, 0.8 * k, '#ffffff', size_y=1.1 * k)
    light((4.0 * k, 2.2 * k, 3.0 * k), (0, 0, 0), 620 * k * k * power, 1.8 * k, rim)
    light((-4.4 * k, 2.6 * k, 1.8 * k), (0, 0, 0), 230 * k * k * power, 1.8 * k, '#ff8a4a')
    light((1.5 * k, -4.6 * k, -3.0 * k), (0, 0, 0), 40 * k * k * power, 3.4 * k, '#b07aff')


def camera(width, height, px, center=(0, 0), elev=0.0, dist=30):
    """Orthographic front camera: `width` × `height` units, `px` pixels a unit."""
    sc = bpy.context.scene
    cam = bpy.data.cameras.new('cam')
    co = bpy.data.objects.new('cam', cam)
    sc.collection.objects.link(co)
    sc.camera = co
    sc.render.resolution_x, sc.render.resolution_y = round(width * px), round(height * px)
    cam.type = 'ORTHO'
    cam.ortho_scale = max(width, height)
    a = math.radians(elev)
    co.rotation_euler = (math.pi / 2 - a, 0, 0)
    co.location = Vector((center[0], 0, center[1])) + Vector((0, -math.cos(a), math.sin(a))) * dist
    cam.clip_end = 400
    return co


def lens(width, height, loc, aim, mm):
    sc = bpy.context.scene
    cam = bpy.data.cameras.new('cam')
    co = bpy.data.objects.new('cam', cam)
    sc.collection.objects.link(co)
    sc.camera = co
    sc.render.resolution_x, sc.render.resolution_y = width, height
    cam.lens = mm
    cam.sensor_fit = 'HORIZONTAL'
    cam.clip_end = 2000
    co.location = loc
    co.rotation_euler = (Vector(aim) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    return co


def render(name):
    sc = bpy.context.scene
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA' if sc.render.film_transparent else 'RGB'
    sc.render.filepath = os.path.join(OUT, name + '.png')
    os.makedirs(os.path.dirname(sc.render.filepath), exist_ok=True)
    bpy.ops.render.render(write_still=True)
    print('[xeno]', name)


# --- shapes --------------------------------------------------------------------------
def link(o):
    bpy.context.collection.objects.link(o)
    bpy.context.view_layer.objects.active = o
    return o


def finish(o, m, bevel=0.0, segments=4):
    if bevel:
        b = o.modifiers.new('b', 'BEVEL')
        b.width, b.segments, b.limit_method, b.angle_limit = bevel, segments, 'ANGLE', math.radians(40)
    for p in o.data.polygons:
        p.use_smooth = True
    if m:
        o.data.materials.append(m)
    return o


def mesh(verts, faces, m, bevel=0.0):
    me = bpy.data.meshes.new('mesh')
    me.from_pydata(verts, [], faces)
    me.validate()
    return finish(link(bpy.data.objects.new('mesh', me)), m, bevel)


def bake(o):
    """Modifiers, curves and the transform become plain points."""
    dg = bpy.context.evaluated_depsgraph_get()
    dg.update()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
    me.transform(o.matrix_world)
    mats = [s for s in o.data.materials]
    new = bpy.data.objects.new('baked', me)
    bpy.data.objects.remove(o)
    link(new)
    if not me.materials:
        for s in mats:
            me.materials.append(s)
    return new


def ball(loc, r, m, scale=(1, 1, 1), rot=(0, 0, 0), seg=64, shape=None):
    """`shape(t)` widens the ball at height t, -1 to 1."""
    bpy.ops.mesh.primitive_uv_sphere_add(radius=1, segments=seg, ring_count=seg // 2, location=loc, rotation=rot)
    o = bpy.context.object
    if shape:
        for v in o.data.vertices:
            k = shape(v.co.z)
            k = k if isinstance(k, tuple) else (k, k)
            v.co.x *= k[0]
            v.co.y *= k[1]
    o.scale = [r * s for s in scale]
    return finish(o, m)


def box(loc, size, m, bevel=0.04, rot=(0, 0, 0), segments=4):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    o = bpy.context.object
    o.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return finish(o, m, min(bevel, min(size) / 2.02), segments)


def cyl(loc, r, h, m, bevel=0.03, rot=(0, 0, 0), top=None, verts=72):
    bpy.ops.mesh.primitive_cone_add(radius1=r, radius2=r if top is None else top, depth=h, vertices=verts, location=loc, rotation=rot)
    return finish(bpy.context.object, m, bevel)


def ring(loc, r, tube_r, m, rot=FRONT, scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_torus_add(major_radius=r, minor_radius=tube_r, major_segments=96, minor_segments=20, location=loc, rotation=rot)
    o = bpy.context.object
    o.scale = scale
    return finish(o, m)


def tube(points, r, m, taper=None, cyclic=False, straight=False):
    cu = bpy.data.curves.new('tube', 'CURVE')
    cu.dimensions = '3D'
    cu.bevel_depth, cu.bevel_resolution, cu.use_fill_caps = r, 8, True
    s = cu.splines.new('POLY' if straight or len(points) < 3 else 'NURBS')
    s.points.add(len(points) - 1)
    if s.type == 'NURBS':
        s.order_u, s.use_endpoint_u, s.resolution_u = 3, True, 20
    for i, (p, q) in enumerate(zip(s.points, points)):
        p.co = (*q, 1)
        if taper:
            p.radius = taper[i]
    s.use_cyclic_u = cyclic
    o = link(bpy.data.objects.new('tube', cu))
    cu.materials.append(m)
    return o


def plate(points, y, depth, m, bevel=0.03):
    """An extruded polygon facing the camera: points (x, z), front at y, `depth` deep."""
    n = len(points)
    area = sum(points[i][0] * points[(i + 1) % n][1] - points[(i + 1) % n][0] * points[i][1] for i in range(n))
    if area < 0:
        points = points[::-1]
    verts = [(x, y, z) for x, z in points] + [(x, y + depth, z) for x, z in points]
    faces = [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))] + [((i + 1) % n, i, i + n, (i + 1) % n + n) for i in range(n)]
    return mesh(verts, faces, m, bevel)


def rounded(w, h, r, cx=0, cz=0, steps=10):
    pts = []
    for sx, sz, a0 in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)):
        for i in range(steps + 1):
            a = math.radians(a0 + 90 * i / steps)
            pts.append((cx + sx * (w / 2 - r) + r * math.cos(a), cz + sz * (h / 2 - r) + r * math.sin(a)))
    return pts


def star(n, r, inner, cx=0, cz=0, turn=0.0):
    return [(cx + math.sin((i + turn) / n * math.pi) * (r if i % 2 == 0 else inner), cz + math.cos((i + turn) / n * math.pi) * (r if i % 2 == 0 else inner)) for i in range(2 * n)]


def lathe(loc, profile, m, steps=120, rot=(0, 0, 0), wave=None):
    """Spin (r, z) round an upright axis. `wave(a, z)` scales the radius."""
    n = len(profile)
    verts = []
    for i in range(steps):
        a = i / steps * math.tau
        for r, z in profile:
            k = wave(a, z) if wave else 1
            verts.append((r * k * math.cos(a), r * k * math.sin(a), z))
    faces = [(i * n + k, (i + 1) % steps * n + k, (i + 1) % steps * n + k + 1, i * n + k + 1) for i in range(steps) for k in range(n - 1)]
    o = mesh(verts, faces, m)
    o.location, o.rotation_euler = loc, rot
    return o


def curve(points, steps=8):
    """A smooth line through the points of a profile (Catmull-Rom)."""
    p = [points[0], *points, points[-1]]
    out = []
    for i in range(1, len(p) - 2):
        for s in range(steps):
            t = s / steps
            out.append(tuple(0.5 * (2 * p[i][d] + (p[i + 1][d] - p[i - 1][d]) * t + (2 * p[i - 1][d] - 5 * p[i][d] + 4 * p[i + 1][d] - p[i + 2][d]) * t * t + (3 * p[i][d] - p[i - 1][d] - 3 * p[i + 1][d] + p[i + 2][d]) * t ** 3) for d in range(len(p[0]))))
    return [*out, tuple(points[-1])]


def text(s, loc, size, m, extrude=0.1, bevel=0.02, rot=FRONT, spacing=1.0, offset=0.0, shear=0.0):
    cu = bpy.data.curves.new('text', 'FONT')
    cu.body, cu.font, cu.size, cu.extrude, cu.bevel_depth, cu.bevel_resolution = s, font(BANGERS), size, extrude, bevel, 4
    cu.offset, cu.space_character, cu.align_x, cu.align_y, cu.resolution_u, cu.shear = offset, spacing, 'CENTER', 'CENTER', 10, shear
    o = link(bpy.data.objects.new('text', cu))
    o.location, o.rotation_euler = loc, rot
    if m:
        cu.materials.append(m)
    return o


def melt(objs, m, voxel=0.03, relax=8):
    """Several shapes become one lump of clay."""
    bm = bmesh.new()
    for o in [bake(o) for o in objs]:
        bm.from_mesh(o.data)
        bpy.data.objects.remove(o)
    me = bpy.data.meshes.new('melt')
    bm.to_mesh(me)
    bm.free()
    o = link(bpy.data.objects.new('melt', me))
    r = o.modifiers.new('r', 'REMESH')
    r.mode, r.voxel_size = 'VOXEL', voxel
    s = o.modifiers.new('s', 'SMOOTH')
    s.factor, s.iterations = 0.5, relax
    o = bake(o)
    o.data.materials.clear()
    return finish(o, m)


def grouped(make):
    """Everything `make` adds, under one empty."""
    before = set(bpy.data.objects)
    out = make()
    new = [o for o in bpy.data.objects if o not in before and o.parent is None]
    pivot = bpy.data.objects.new('pivot', None)
    bpy.context.collection.objects.link(pivot)
    for o in new:
        o.parent = pivot
    return pivot, out


# --- faces ----------------------------------------------------------------------------
class Skin:
    """The front of some shapes: finds the surface a feature sits on."""

    def __init__(self, *objs):
        dg = bpy.context.evaluated_depsgraph_get()
        dg.update()
        self.trees = [(BVHTree.FromObject(o, dg), o.matrix_world.copy(), o.matrix_world.inverted()) for o in objs]

    def y(self, x, z):
        best = None
        for tree, there, back in self.trees:
            a, b = back @ Vector((x, -20, z)), back @ Vector((x, 20, z))
            hit = tree.ray_cast(a, (b - a).normalized())[0]
            if hit is not None:
                y = (there @ hit).y
                best = y if best is None else min(best, y)
        return best

    def at(self, x, z, fallback=0.0):
        y = self.y(x, z)
        return fallback if y is None else y

    def patch(self, xs, lo, hi, m, lift=0.02, nu=48, nv=16, turn=0.0, about=(0, 0)):
        """A pad on the surface between two curves over x, its edge tucked in."""
        verts, last = [], 0
        c, s = math.cos(turn), math.sin(turn)
        for i in range(nu + 1):
            u = i / nu
            x = lerp(xs[0], xs[1], u)
            for j in range(nv + 1):
                v = j / nv
                z = lerp(lo(u), hi(u), v)
                px, pz = about[0] + x * c - z * s, about[1] + x * s + z * c
                y = self.y(px, pz)
                last = y = last if y is None else y
                edge = min(u, 1 - u, v, 1 - v)
                puff = 1 - (1 - min(1, edge * 4)) ** 2
                verts.append((px, y - lift * puff + (0.012 if edge == 0 else 0), pz))
        w = nv + 1
        return mesh(verts, [(i * w + j, (i + 1) * w + j, (i + 1) * w + j + 1, i * w + j + 1) for i in range(nu) for j in range(nv)], m)

    def oval(self, x, z, rx, rz, m, lift=0.02, turn=0.0):
        h = lambda u: math.sqrt(max(0, 1 - (2 * u - 1) ** 2)) * rz
        return self.patch((-rx, rx), lambda u: -h(u), h, m, lift, 28, 12, turn, (x, z))

    def line(self, points, r, m, lift=0.0, taper=None):
        """A rope over the surface."""
        return tube([(x, self.at(x, z) - lift, z) for x, z in points], r, m, taper)

    def mouth(self, x, z, w, up, down, dark='#3a0a1e', teeth='flat', tongue='#ff6a7c', lip=None, corners=0.0):
        """A mouth `w` half wide; `up` and `down` are how far its lips bow in the middle, `corners` how far its corners rise."""
        bow = lambda k: lambda u: k * (1 - (2 * u - 1) ** 2) ** 0.8 + corners * (2 * u - 1) ** 2
        lo, hi = bow(-down), bow(up)
        self.patch((-w, w), lo, hi, mat(dark, 0.3, coat=0.4), 0.012, about=(x, z))
        gap = up + down
        if tongue and gap > 0.14:
            self.patch((-w * 0.62, w * 0.62), lambda u: lo(0.19 + u * 0.62) + 0.012, lambda u: lerp(lo(0.19 + u * 0.62), hi(0.19 + u * 0.62), 0.42 * math.sin(math.pi * min(1, max(0, u))) ** 0.5), gloss(tongue), 0.05, about=(x, z))
        white = gloss('#fff6df', sss=0.2)
        if teeth == 'flat':
            self.patch((-w * 0.74, w * 0.74), lambda u: lerp(hi(0.13 + u * 0.74), lo(0.13 + u * 0.74), 0.34) if gap > 0.1 else lo(0.13 + u * 0.74), lambda u: hi(0.13 + u * 0.74) + 0.008, white, 0.045, about=(x, z))
        elif teeth:
            # Pegs: (where along the lip, half width, how far, from the top or the bottom).
            for at, half, far, top in teeth:
                a, b = (hi, lo) if top else (lo, hi)
                self.patch((lerp(-w, w, at) - half, lerp(-w, w, at) + half), lambda u, a=a, b=b, at=at: a(at), lambda u, a=a, b=b, at=at: lerp(a(at), b(at), far * (1 - 0.35 * (2 * u - 1) ** 2)), white, 0.05, 14, 8, about=(x, z))
        if lip:
            pts = [(x + lerp(-w, w, i / 16), z + hi(i / 16)) for i in range(17)] + [(x + lerp(w, -w, i / 16), z + lo(1 - i / 16)) for i in range(1, 16)]
            self.line(pts + pts[:1], 0.028, lip)


def shell(loc, r, a0, a1, m, thick=0.05, roll=0.0, squash=(1, 1, 1)):
    """An eyelid: the part of a ball between two angles round the x axis (0 looks at you, 90 is up)."""
    nu, nv = 40, 28
    verts = []
    for k in (1, 1 + thick):
        for i in range(nu + 1):
            f = i / nu * math.pi
            for j in range(nv + 1):
                a = math.radians(lerp(a0, a1, j / nv))
                verts.append((math.cos(f) * r * k * squash[0], -math.sin(f) * math.cos(a) * r * k * squash[1], math.sin(f) * math.sin(a) * r * k * squash[2]))
    w, n = nv + 1, (nu + 1) * (nv + 1)
    faces = []
    for i in range(nu):
        for j in range(nv):
            q = (i * w + j, (i + 1) * w + j, (i + 1) * w + j + 1, i * w + j + 1)
            faces += [q[::-1], tuple(v + n for v in q)]
        for j in (0, nv):
            faces.append((i * w + j, (i + 1) * w + j, (i + 1) * w + j + n, i * w + j + n))
    o = mesh(verts, faces, m, 0.012)
    o.location, o.rotation_euler = loc, (0, math.radians(roll), 0)
    return o


def eye(loc, r, lid, upper=48, lower=-52, roll=0.0, white='#fffaf0'):
    """An eyeball between lids; the iris is drawn by the game. `upper` < `lower` is shut."""
    ball(loc, r, mat(white, 0.08, coat=1.0, sss=0.1))
    if upper <= lower:
        mid = (upper + lower) / 2
        shell(loc, r * 1.04, mid - 1, 150, lid, 0.09, roll)
        shell(loc, r * 1.04, -150, mid + 1, lid, 0.07, roll)
    else:
        shell(loc, r * 1.04, upper, 150, lid, 0.09, roll)
        shell(loc, r * 1.04, -150, lower, lid, 0.07, roll)
