"""
Fire in the Hole: the mine, the gems, the dynamite and Cinder the canary, modelled in code.

    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P art/blender/slots/fireinthehole.py -- <job…>

Jobs: `scene[:mine-wide,mine-tall,deep-wide,deep-tall]`, `sym[:ruby,…]`, `bird[:idle,…]`, `rocks`, `ui`, `letters[:logo,…]`,
`cover`, and `pack` (atlas and WebP; run it last). PNGs go to $FITH_TMP (default /tmp/fireinthehole), finished art to
public/slots/fireinthehole and app/utils/slots/fireinthehole-atlas.json. Add `quick` for a fast, noisy preview.

Front view: x right, z up, the camera looks along +y. In the scenes a cell of the shaft is 1 × 0.92 units, x = 0 is the
middle of the shaft and z = 0 its top edge.
"""
import bpy, bmesh, json, math, os, random, struct, subprocess, sys, zlib
import numpy as np
from mathutils import Euler, Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
OUT = os.path.join(ROOT, 'public', 'slots', 'fireinthehole')
TMP = os.environ.get('FITH_TMP', '/tmp/fireinthehole')
os.makedirs(OUT, exist_ok=True)
os.makedirs(TMP, exist_ok=True)
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
QUICK = 'quick' in ARGS
CW, CH = 1.0, 0.92
SHAFT_W, SHAFT_H = 6 * CW, 6 * CH

# ---------------------------------------------------------------- basics


def lin(h, a=1.0):
    h = h.lstrip('#')
    out = []
    for i in (0, 2, 4):
        v = int(h[i:i + 2], 16) / 255
        out.append(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4)
    return (*out, a)


def font(name):
    """A TTF for Blender from the project's own @fontsource packages (woff 1 is zlib-packed sfnt)."""
    target = os.path.join(TMP, name + '.ttf')
    if not os.path.exists(target):
        family = name.rsplit('-latin-', 1)[0]
        raw = open(os.path.join(ROOT, 'node_modules', '@fontsource', family, 'files', name + '.woff'), 'rb').read()
        flavor, _, count = struct.unpack('>4sIH', raw[4:8] + raw[8:12] + raw[12:14])
        tables = []
        for i in range(count):
            tag, off, comp, orig, check = struct.unpack('>4sIIII', raw[44 + i * 20:64 + i * 20])
            data = raw[off:off + comp]
            tables.append((tag, check, zlib.decompress(data) if comp != orig else data))
        k = int(math.log2(count))
        head = struct.pack('>4sHHHH', flavor, count, 16 * 2 ** k, k, count * 16 - 16 * 2 ** k)
        at, body = 12 + 16 * count, b''
        for tag, check, data in tables:
            head += struct.pack('>4sIII', tag, check, at + len(body), len(data))
            body += data + b'\0' * (-len(data) % 4)
        open(target, 'wb').write(head + body)
    return bpy.data.fonts.load(target, check_existing=True)


_mats = {}


def principled(m):
    return next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')


def mat(color, rough=0.4, metal=0.0, emit=0.0, coat=0.0, trans=0.0, ior=1.45, sheen=0.0, sss=0.0, bump=0.0, scale=8.0, tint=None, tint_scale=3.0, glow=None, attr=None, stretch=None):
    """A principled material: `bump` noise relief, `tint` a second colour mixed in by noise, `attr` a colour attribute to multiply with."""
    key = (color, rough, metal, emit, coat, trans, ior, sheen, sss, bump, scale, tint, tint_scale, glow, attr, stretch)
    if key in _mats:
        return _mats[key]
    m = bpy.data.materials.new('m')
    m.use_nodes = True
    nt = m.node_tree
    b = principled(m)
    b.inputs['Base Color'].default_value = lin(color)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    b.inputs['Coat Weight'].default_value = coat
    b.inputs['Coat Roughness'].default_value = 0.08
    b.inputs['Transmission Weight'].default_value = trans
    b.inputs['IOR'].default_value = ior
    b.inputs['Sheen Weight'].default_value = sheen
    if sss:
        b.inputs['Subsurface Weight'].default_value = sss
        b.inputs['Subsurface Radius'].default_value = (0.4, 0.2, 0.08)
        b.inputs['Subsurface Scale'].default_value = 0.2
    if emit:
        b.inputs['Emission Color'].default_value = lin(glow or color)
        b.inputs['Emission Strength'].default_value = emit
    co = nt.nodes.new('ShaderNodeTexCoord').outputs['Object']
    if stretch:
        mp = nt.nodes.new('ShaderNodeMapping')
        mp.inputs['Scale'].default_value = stretch
        nt.links.new(co, mp.inputs['Vector'])
        co = mp.outputs[0]
    out = None
    if tint:
        n = nt.nodes.new('ShaderNodeTexNoise')
        n.inputs['Scale'].default_value = tint_scale
        n.inputs['Detail'].default_value = 6
        nt.links.new(co, n.inputs['Vector'])
        r = nt.nodes.new('ShaderNodeValToRGB')
        r.color_ramp.elements[0].position = 0.4
        r.color_ramp.elements[1].position = 0.62
        r.color_ramp.elements[0].color = lin(tint)
        r.color_ramp.elements[1].color = lin(color)
        nt.links.new(n.outputs[0], r.inputs[0])
        out = r.outputs[0]
    if attr:
        a = nt.nodes.new('ShaderNodeAttribute')
        a.attribute_name = attr
        if out:
            x = nt.nodes.new('ShaderNodeMix')
            x.data_type = 'RGBA'
            x.blend_type = 'MULTIPLY'
            x.inputs[0].default_value = 1
            nt.links.new(out, x.inputs[6])
            nt.links.new(a.outputs['Color'], x.inputs[7])
            out = x.outputs[2]
        else:
            out = a.outputs['Color']
    if out:
        nt.links.new(out, b.inputs['Base Color'])
    if bump:
        n = nt.nodes.new('ShaderNodeTexNoise')
        n.inputs['Scale'].default_value = scale
        n.inputs['Detail'].default_value = 6
        nt.links.new(co, n.inputs['Vector'])
        p = nt.nodes.new('ShaderNodeBump')
        p.inputs['Strength'].default_value = min(1, bump)
        p.inputs['Distance'].default_value = 0.06
        nt.links.new(n.outputs[0], p.inputs['Height'])
        nt.links.new(p.outputs[0], b.inputs['Normal'])
    _mats[key] = m
    return m


def gold(): return mat('#ffb52e', 0.22, 1.0, tint='#e08a1c', tint_scale=2.0)
def nugget(): return mat('#ffb52e', 0.3, 1.0, bump=0.5, scale=5, emit=0.05, glow='#ff9a1a')
def iron(): return mat('#6b625c', 0.45, 0.85, tint='#3a3230', tint_scale=5, bump=0.18, scale=16)
def brass(): return mat('#e8a94a', 0.26, 1.0, tint='#a86a24', tint_scale=3, bump=0.05)
def wood(tone='#8a5228', dark='#4d2a13'): return mat(tone, 0.62, tint=dark, tint_scale=2.4, bump=0.6, scale=5, stretch=(1, 1, 0.12))
def plank(tone='#8a5228', dark='#4d2a13'): return mat(tone, 0.62, tint=dark, tint_scale=2.4, bump=0.6, scale=5, stretch=(0.12, 1, 1))


def reset(samples=96):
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
    sc.cycles.samples = 24 if QUICK else samples
    sc.cycles.use_denoising = True
    sc.cycles.max_bounces = 10
    sc.cycles.transmission_bounces = 10
    sc.cycles.caustics_reflective = False
    sc.cycles.caustics_refractive = False
    sc.cycles.sample_clamp_indirect = 6
    sc.render.film_transparent = True
    # Keeps lamps and gold in colour instead of clipping them to white.
    sc.view_settings.view_transform = 'Khronos PBR Neutral'
    world((0.3, 0.35, 0.5), 0.3)
    return sc


def world(color, strength):
    w = bpy.data.worlds.new('w')
    bpy.context.scene.world = w
    w.use_nodes = True
    bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND')
    bg.inputs[0].default_value = (*color, 1)
    bg.inputs[1].default_value = strength
    return w


def light(loc, aim, energy, size, color=(1, 1, 1), size_y=None):
    l = bpy.data.lights.new('l', 'AREA')
    l.energy, l.size, l.color = energy, size, color
    if size_y:
        l.shape, l.size_y = 'RECTANGLE', size_y
    o = bpy.data.objects.new('l', l)
    bpy.context.scene.collection.objects.link(o)
    o.location = loc
    o.rotation_euler = (Vector(aim) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    return o


def lamp(loc, energy, color=(1, 0.62, 0.28), radius=0.12):
    l = bpy.data.lights.new('p', 'POINT')
    l.energy, l.color, l.shadow_soft_size = energy, color, radius
    o = bpy.data.objects.new('p', l)
    bpy.context.scene.collection.objects.link(o)
    o.location = loc
    return o


def studio(k=1.0):
    """A lantern from the upper left, a cool strip on the right, a hot rim from behind: how things look in this mine."""
    light((-3.2, -4.4, 4.2), (0, 0, 0), 430 * k, 2.4, (1, 0.9, 0.76))
    light((4.6, -2.2, 0.4), (0, 0, 0), 170 * k, 0.9, (0.6, 0.78, 1), 5)
    light((0.8, 3.6, 3.4), (0, 0, 0.2), 420 * k, 2.2, (1, 0.68, 0.36))
    light((0, -3.4, -3.8), (0, 0, 0), 70 * k, 3, (1, 0.5, 0.22))
    light((0.8, -7, 1.2), (0, 0, 0), 330 * k, 7, (1, 0.88, 0.74))


def camera(width, height=None, dist=9.0, center=(0, 0), tilt=0.0):
    """Frames `width` × `height` units in the plane y = 0."""
    height = height or width
    cam = bpy.data.cameras.new('cam')
    cam.clip_end = 500
    cam.sensor_fit = 'HORIZONTAL' if width >= height else 'VERTICAL'
    cam.sensor_width = cam.sensor_height = 36
    cam.lens = 36 * dist / max(width, height)
    o = bpy.data.objects.new('cam', cam)
    bpy.context.scene.collection.objects.link(o)
    o.location = (center[0], -dist * math.cos(tilt), center[1] + dist * math.sin(tilt))
    o.rotation_euler = (math.pi / 2 - tilt, 0, 0)
    bpy.context.scene.camera = o
    return o


def shoot(name, w, h):
    sc = bpy.context.scene
    k = 0.5 if QUICK and max(w, h) > 700 else 1
    sc.render.resolution_x, sc.render.resolution_y = round(w * k), round(h * k)
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'
    path = os.path.join(TMP, name + '.png')
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    print(f'[fith] {path}')
    return path


# ---------------------------------------------------------------- modelling


def link(o, m=None, smooth=True, at=(0, 0, 0), rot=(0, 0, 0), size=None):
    if o.name not in bpy.context.scene.collection.objects:
        bpy.context.scene.collection.objects.link(o)
    if m:
        o.data.materials.clear()
        o.data.materials.append(m)
    if smooth and o.type == 'MESH':
        o.data.polygons.foreach_set('use_smooth', [True] * len(o.data.polygons))
    o.location = at
    o.rotation_euler = rot
    if size is not None:
        o.scale = (size,) * 3 if isinstance(size, (int, float)) else size
    return o


def mesh(verts, faces, m=None, smooth=False, bevel=0.0, segments=2, **place):
    me = bpy.data.meshes.new('mesh')
    me.from_pydata([tuple(v) for v in verts], [], [tuple(f) for f in faces])
    me.validate()
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    o = link(bpy.data.objects.new('mesh', me), m, smooth, **place)
    if bevel:
        soften(o, bevel, segments)
    return o


def soften(o, width, segments=2, angle=30):
    b = o.modifiers.new('b', 'BEVEL')
    b.width, b.segments, b.limit_method, b.angle_limit = width, segments, 'ANGLE', math.radians(angle)
    n = o.modifiers.new('n', 'WEIGHTED_NORMAL')
    n.keep_sharp = True
    o.data.polygons.foreach_set('use_smooth', [True] * len(o.data.polygons))
    return o


def box(size, m, bevel=0.04, **place):
    x, y, z = (s / 2 for s in size)
    v = [(sx * x, sy * y, sz * z) for sx in (-1, 1) for sy in (-1, 1) for sz in (-1, 1)]
    f = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    return mesh(v, f, m, bevel=bevel, segments=3, **place)


def ball(r, m, seg=48, **place):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=seg // 2, radius=r)
    me = bpy.data.meshes.new('ball')
    bm.to_mesh(me)
    bm.free()
    return link(bpy.data.objects.new('ball', me), m, **place)


def lathe(profile, m, seg=64, bevel=0.0, **place):
    """Spin (radius, z) pairs around z."""
    verts, faces = [], []
    n = len(profile)
    for i in range(seg):
        a = 2 * math.pi * i / seg
        verts += [(r * math.cos(a), r * math.sin(a), z) for r, z in profile]
    for i in range(seg):
        j = (i + 1) % seg
        for k in range(n - 1):
            faces.append((i * n + k, j * n + k, j * n + k + 1, i * n + k + 1))
    o = mesh(verts, faces, m, smooth=True, **place)
    weld = o.modifiers.new('w', 'WELD')
    weld.merge_threshold = 0.0004
    soften(o, bevel or 0.012, 2, 35)
    return o


def curve(points, k=5):
    """The profile through these points, rounded (Catmull-Rom)."""
    p = [points[0], *points, points[-1]]
    out = []
    for a, b, c, d in zip(p, p[1:], p[2:], p[3:]):
        for i in range(k):
            t = i / k
            out.append(tuple(0.5 * (2 * b[n] + (c[n] - a[n]) * t + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * t * t + (3 * b[n] - a[n] - 3 * c[n] + d[n]) * t ** 3) for n in (0, 1)))
    return [(max(0, x), z) for x, z in out] + [points[-1]]


def cylinder(r, h, m, bevel=0.03, seg=48, **place):
    return lathe([(0, -h / 2), (r, -h / 2), (r, h / 2), (0, h / 2)], m, seg, bevel, **place)


def tube(points, r, m, taper=None, res=10):
    c = bpy.data.curves.new('c', 'CURVE')
    c.dimensions = '3D'
    c.bevel_depth = r
    c.bevel_resolution = 6
    c.resolution_u = res
    c.use_fill_caps = True
    s = c.splines.new('NURBS')
    s.points.add(len(points) - 1)
    for i, p in enumerate(points):
        s.points[i].co = (*p, 1)
        s.points[i].radius = taper[i] if taper else 1
    s.use_endpoint_u = True
    s.order_u = min(4, len(points))
    o = bpy.data.objects.new('c', c)
    bpy.context.scene.collection.objects.link(o)
    c.materials.append(m)
    return o


def text(body, m, face='lilita-one-latin-400-normal', size=1.0, depth=0.1, bevel=0.03, at=(0, 0, 0), rot=(0, 0, 0), offset=0.0, space=1.0):
    c = bpy.data.curves.new('t', 'FONT')
    c.body = body
    c.font = font(face)
    c.size, c.extrude, c.bevel_depth, c.bevel_resolution, c.offset, c.space_character = size, depth, bevel, 4, offset, space
    c.align_x, c.align_y = 'CENTER', 'CENTER'
    o = bpy.data.objects.new('t', c)
    bpy.context.scene.collection.objects.link(o)
    c.materials.append(m)
    o.location = at
    o.rotation_euler = (math.pi / 2 + rot[0], rot[1], rot[2])
    return o


def group(objects, at=(0, 0, 0), rot=(0, 0, 0), size=1.0):
    e = bpy.data.objects.new('e', None)
    bpy.context.scene.collection.objects.link(e)
    for o in objects:
        if o.parent is None:
            o.parent = e
    e.location, e.rotation_euler, e.scale = at, rot, (size,) * 3
    return e


def rivet(x, y, z, r=0.05, m=None):
    return ball(r, m or iron(), 16, at=(x, y, z), size=(1, 0.6, 1))


# ---------------------------------------------------------------- rock


def cells(px, pz, step, seed, squash=1.0):
    """Chiselled chunks: for every point the two nearest of a jittered grid of seeds, the nearest one's id and the offset to it."""
    rng = np.random.default_rng(seed)
    gx, gz = px / step, pz / step / squash
    ix, iz = np.floor(gx).astype(int), np.floor(gz).astype(int)
    jitter = rng.random((64, 64, 2))
    f1 = np.full(px.shape, 9.0)
    f2 = np.full(px.shape, 9.0)
    who = np.zeros(px.shape, int)
    dx, dz = np.zeros(px.shape), np.zeros(px.shape)
    for ox in (-2, -1, 0, 1, 2):
        for oz in (-1, 0, 1):
            cx, cz = ix + ox, iz + oz
            j = jitter[cx % 64, cz % 64]
            # Rows of blocks are laid like masonry gone wild.
            x, z = cx + 0.5 * (cz % 2) + 0.12 + 0.76 * j[..., 0] - gx, cz + 0.12 + 0.76 * j[..., 1] - gz
            d = np.sqrt(x * x + z * z)
            near = d < f1
            f2 = np.where(near, f1, np.minimum(f2, d))
            who = np.where(near, (cx % 64) * 64 + cz % 64, who)
            dx, dz = np.where(near, x, dx), np.where(near, z, dz)
            f1 = np.where(near, d, f1)
    return f1, f2, who, dx, dz


def smooth_noise(px, pz, step, seed):
    rng = np.random.default_rng(seed)
    g = rng.random((128, 128))
    x, z = px / step, pz / step
    ix, iz = np.floor(x).astype(int), np.floor(z).astype(int)
    fx, fz = x - ix, z - iz
    fx, fz = fx * fx * (3 - 2 * fx), fz * fz * (3 - 2 * fz)
    at = lambda a, b: g[a % 128, b % 128]
    return (at(ix, iz) * (1 - fx) + at(ix + 1, iz) * fx) * (1 - fz) + (at(ix, iz + 1) * (1 - fx) + at(ix + 1, iz + 1) * fx) * fz


def smoothstep(a, b, v):
    t = np.clip((v - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def chiselled(px, pz, seed, step=0.95, relief=0.3, squash=0.62):
    """Height towards the camera and a tone 0…1 per point."""
    rng = np.random.default_rng(seed + 99)
    warp = 0.1 * step
    wx = px + warp * (smooth_noise(px, pz, 0.5, seed + 1) - 0.5) * 2
    wz = pz + warp * (smooth_noise(px, pz, 0.5, seed + 2) - 0.5) * 2
    out = np.zeros(px.shape)
    tone = np.zeros(px.shape)
    for k, (s, amp) in enumerate(((step, relief), (step * 0.4, relief * 0.3), (step * 0.15, relief * 0.085))):
        f1, f2, who, dx, dz = cells(wx, wz, s, seed + k * 7, squash)
        up = rng.random(4096)[who]
        sx, sz = (rng.random((4096, 2)) - 0.5)[who].transpose(2, 0, 1)
        crack = 1 - smoothstep(0, 0.075 if k == 0 else 0.1, f2 - f1)
        out += amp * (up * 0.75 + (sx * dx + sz * dz) * 2.1 - crack * (0.42 if k == 0 else 0.3))
        tone += (up * 0.6 + 0.4 - crack * 0.6) * (0.55, 0.3, 0.15)[k]
    # Chunks meet in a worn edge, not in a saw.
    for _ in range(2):
        out[1:-1, 1:-1] = (out[1:-1, 1:-1] * 4 + out[:-2, 1:-1] + out[2:, 1:-1] + out[1:-1, :-2] + out[1:-1, 2:]) / 8
    out += (smooth_noise(px, pz, 2.6, seed + 5) - 0.5) * relief * 1.4
    return out, np.clip(tone, 0, 1)


def surface(x0, x1, z0, z1, step, shape, colors, y=0.0, rough=0.8, bump=0.28):
    """A wall as a height field. `shape(px, pz)` gives (depth towards the camera, tone); `colors` run from dark to light."""
    nx, nz = max(2, int((x1 - x0) / step)), max(2, int((z1 - z0) / step))
    px, pz = np.meshgrid(np.linspace(x0, x1, nx), np.linspace(z0, z1, nz), indexing='ij')
    depth, tone, *gone = shape(px, pz)
    verts = np.stack([px, y - depth, pz], -1).reshape(-1, 3)
    i, j = np.meshgrid(np.arange(nx - 1), np.arange(nz - 1), indexing='ij')
    a = (i * nz + j).ravel()
    faces = np.stack([a, a + nz, a + nz + 1, a + 1], -1)
    if gone:
        faces = faces[~gone[0].ravel()[faces].all(-1)]
    me = bpy.data.meshes.new('rock')
    me.vertices.add(len(verts))
    me.vertices.foreach_set('co', verts.ravel().astype(np.float32))
    me.loops.add(len(faces) * 4)
    me.loops.foreach_set('vertex_index', faces.ravel().astype(np.int32))
    me.polygons.add(len(faces))
    me.polygons.foreach_set('loop_start', np.arange(0, len(faces) * 4, 4, dtype=np.int32))
    me.update()
    stops = np.array([lin(c)[:3] for c in colors])
    t = np.clip(tone.ravel(), 0, 1) * (len(stops) - 1)
    k = np.clip(t.astype(int), 0, len(stops) - 2)
    f = (t - k)[:, None]
    rgb = stops[k] * (1 - f) + stops[k + 1] * f
    c = me.color_attributes.new('tone', 'FLOAT_COLOR', 'POINT')
    c.data.foreach_set('color', np.concatenate([rgb, np.ones((len(rgb), 1))], -1).ravel().astype(np.float32))
    return link(bpy.data.objects.new('rock', me), mat('#ffffff', rough, bump=bump, scale=22, attr='tone'), smooth=False)


def hole(px, pz, x0, x1, z0, z1, wobble, seed, arch=0.0):
    """Signed distance into a rough opening (positive inside); `arch` rounds its top."""
    w = (smooth_noise(px, pz, 0.45, seed) - 0.5) * wobble * 2 + (smooth_noise(px, pz, 0.16, seed + 3) - 0.5) * wobble
    side = np.minimum(px - x0, x1 - px)
    top = z1 - pz
    if arch:
        mid, half = (x0 + x1) / 2, (x1 - x0) / 2
        top = z1 - arch * np.clip(np.abs(px - mid) / half, 0, 1.4) ** 2 - pz
    return np.minimum(np.minimum(side, top), pz - z0) + w


def chunk(r, m, seed, **place):
    """A loose boulder with flat broken faces."""
    rng = random.Random(seed)
    bm = bmesh.new()
    pts = []
    for i in range(18):
        z = 1 - 2 * (i + 0.5) / 18
        a = i * 2.39996 + rng.random()
        k = r * rng.uniform(0.78, 1.12)
        s = math.sqrt(1 - z * z)
        pts.append(bm.verts.new((s * math.cos(a) * k * 1.15, s * math.sin(a) * k, z * k * 0.85)))
    bmesh.ops.convex_hull(bm, input=pts)
    me = bpy.data.meshes.new('chunk')
    bm.to_mesh(me)
    bm.free()
    o = link(bpy.data.objects.new('chunk', me), m, False, **place)
    soften(o, r * 0.05, 2, 12)
    return o


# ---------------------------------------------------------------- the mine


MOODS = {
    'mine': dict(rock=('#24120d', '#6b3d27', '#a86a43', '#dba36d'), back=('#170e0a', '#33211a', '#523828', '#6d4c33'),
                 lamp=(1, 0.56, 0.22), sky=(0.16, 0.2, 0.42), fill=(0.42, 0.52, 1.0), wood='#94592c', dark='#4c2913'),
    'deep': dict(rock=('#100e1c', '#2f2b4c', '#514a7c', '#8a80b4'), back=('#0b0a16', '#191a31', '#2a2b4c', '#3e4068'),
                 lamp=(1, 0.6, 0.27), sky=(0.1, 0.22, 0.42), fill=(0.3, 0.75, 1.0), wood='#7a4c30', dark='#3c2317')
}


def crystal(length, r, m, at, lean, seed):
    """A six-sided crystal pointing along `lean` (dx, dy, dz)."""
    rng = random.Random(seed)
    n = 6
    ring = [(math.cos(i / n * 2 * math.pi) * r * rng.uniform(0.85, 1.1), math.sin(i / n * 2 * math.pi) * r * rng.uniform(0.85, 1.1)) for i in range(n)]
    v = [(x * 0.82, y * 0.82, 0) for x, y in ring] + [(x, y, length * rng.uniform(0.68, 0.8)) for x, y in ring] + [(rng.uniform(-.2, .2) * r, rng.uniform(-.2, .2) * r, length)]
    f = [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)] + [(n + i, n + (i + 1) % n, 2 * n) for i in range(n)] + [tuple(range(n))[::-1]]
    o = mesh(v, f, m, bevel=r * 0.05, segments=1)
    o.location = at
    o.rotation_euler = Vector(lean).to_track_quat('Z', 'Y').to_euler()
    return o


def cluster(at, size, m, seed, up=(0, -0.5, 1), count=7):
    rng = random.Random(seed)
    for i in range(count):
        a = Vector(up) + Vector((rng.uniform(-1, 1), rng.uniform(-0.5, 0.3), rng.uniform(-0.4, 0.4))) * 0.85
        crystal(size * rng.uniform(0.45, 1) * (1.25 if i == 0 else 1), size * rng.uniform(0.12, 0.2), m, (at[0] + rng.uniform(-.25, .25) * size, at[1], at[2] + rng.uniform(-.1, .1) * size), a, seed * 31 + i)


def lantern(at, size=1.0, color=(1, 0.56, 0.22), hot='#ffb347', energy=26, glass=5.0):
    """A miner's lantern; its light shines in front of the rock."""
    x, y, z = at
    s = size
    parts = [
        lathe([(0, -.5), (.34, -.5), (.36, -.42), (.3, -.36), (0, -.36)], brass()), lathe([(0, .3), (.31, .3), (.36, .36), (.2, .5), (.1, .52), (.1, .62), (0, .62)], brass()),
        lathe([(0, -.36), (.25, -.36), (.29, -.05), (.25, .3), (0, .3)], mat('#ffb95e', 0.2, emit=glass, glow=hot))
    ]
    for a in range(6):
        t = a * math.pi / 3 + 0.3
        parts.append(tube([(math.cos(t) * .31, math.sin(t) * .31, -.4), (math.cos(t) * .35, math.sin(t) * .35, -.05), (math.cos(t) * .31, math.sin(t) * .31, .34)], .022, iron()))
    parts.append(tube([(-.3, 0, .36), (-.34, 0, .8), (0, 0, 1.02), (.34, 0, .8), (.3, 0, .36)], .025, iron()))
    g = group(parts, at, size=s)
    if energy:
        lamp((x, y - 0.75 * s, z), energy, color, 0.18)
    return g


def beam(size, tone, dark, seed=0, **place):
    """A hewn timber: a box with knocked corners and grain along its long side."""
    rng = random.Random(seed)
    long_x = size[0] > size[2]
    o = box(size, (plank if long_x else wood)(tone, dark), 0.05, **place)
    o.rotation_euler = (0, rng.uniform(-0.008, 0.008), 0)
    return o


def strap(x, z, w, h, y):
    box((w, 0.05, h), iron(), 0.015, at=(x, y, z))
    along = w > h
    for k in (-0.34, 0.34):
        rivet(x + (k * w if along else 0), y - 0.03, z + (0 if along else k * h), 0.045)


def rails(x0, x1, z, y0=0.2, y1=0.75):
    for y in (y0, y1):
        tube([(x0, y, z + 0.12), (x1, y, z + 0.12)], 0.035, iron())
    n = int((x1 - x0) / 0.42)
    for i in range(n + 1):
        box((0.16, y1 - y0 + 0.5, 0.08), wood('#6b4122', '#38200f'), 0.02, at=(x0 + (x1 - x0) * i / n, (y0 + y1) / 2, z + 0.04))


def gallery(x0, x1, z0, z1, mood, seed, end=9.0):
    """Timbered tunnel behind an opening: sets of posts marching into the dark, a light at the end."""
    mid = (x0 + x1) / 2
    for i, y in enumerate((0.5, 1.9, 3.3, 4.9)):
        k = 1 - i * 0.06
        half = (x1 - x0) / 2 * k - 0.1
        top = z0 + (z1 - z0) * k - 0.25
        for side in (-1, 1):
            beam((0.26, 0.26, top - z0 + 0.1), mood['wood'], mood['dark'], seed + i, at=(mid + side * half, y, (z0 + top) / 2))
        beam((half * 2 + 0.5, 0.3, 0.28), mood['wood'], mood['dark'], seed + i + 9, at=(mid, y, top + 0.1))
    # Walls, roof and floor of the tunnel.
    for (cx, cz, rot, w) in ((mid - (x1 - x0) / 2 - 0.1, (z0 + z1) / 2, math.pi / 2, z1 - z0), (mid + (x1 - x0) / 2 + 0.1, (z0 + z1) / 2, -math.pi / 2, z1 - z0)):
        o = surface(-3, 3, z0 - 0.4, z1 + 0.4, 0.05, lambda a, b: chiselled(a, b, seed + 3, 0.7, 0.26), mood['back'])
        o.location = (cx, 3.2, 0)
        o.rotation_euler = (0, 0, rot)
    o = surface(x0 - 0.5, x1 + 0.5, -3, 3, 0.06, lambda a, b: chiselled(a, b, seed + 5, 0.6, 0.14), mood['back'])
    o.rotation_euler = (-math.pi / 2, 0, 0)
    o.location = (0, 3.1, z0 - 0.02)
    o = surface(x0 - 0.5, x1 + 0.5, -3, 3, 0.06, lambda a, b: chiselled(a, b, seed + 6, 0.6, 0.3), mood['back'])
    o.rotation_euler = (math.pi / 2, 0, 0)
    o.location = (0, 3.1, z1 + 0.1)
    surface(x0 - 0.6, x1 + 0.6, z0 - 0.5, z1 + 0.5, 0.06, lambda a, b: chiselled(a, b, seed + 7, 0.7, 0.4), mood['back'], 6.2)
    lamp((mid + 0.4, 4.4, z0 + (z1 - z0) * 0.6), 130, mood['lamp'], 0.3)
    lamp((mid - 0.3, 0.6, z1 - 0.7), 46, mood['lamp'], 0.2)


def mine(kind, tall, plug):
    """The cut through the mountain with the shaft in the middle. `plug` leaves rows four to six closed."""
    mood = MOODS[kind]
    deep = kind == 'deep'
    reset(48 if QUICK else 128)
    world(mood['sky'], 0.22)
    step = 0.05 if QUICK else 0.022
    if tall:
        X0, X1, Z0, Z1 = -4.6, 4.6, -10.2, 4.4
        openings = [(-4.9, 4.9, 0.62, 3.3, 0.9, 41)]
    else:
        X0, X1, Z0, Z1 = -9.4, 9.4, -8.0, 2.6
        openings = [(-7.9, -4.35, -3.55, 0.0, 1.1, 41), (4.35, 7.9, -3.55, 0.0, 1.1, 47)]

    def front(px, pz):
        h, t = chiselled(px, pz, 11 if not deep else 23, 1.15, 0.42)
        cut = hole(px, pz, -SHAFT_W / 2 - 0.02, SHAFT_W / 2 + 0.02, -SHAFT_H - 0.03, 0.05, 0.05, 31)
        for x0, x1, z0, z1, arch, seed in openings:
            cut = np.maximum(cut, hole(px, pz, x0, x1, z0, z1, 0.16, seed, arch))
        # Lips of the openings catch the light.
        t = np.clip(t + 0.25 * np.exp(-((cut + 0.12) / 0.16) ** 2), 0, 1)
        return h * (1 - smoothstep(-0.25, 0, cut)) + 0.12 * (1 - smoothstep(0, 0.05, cut)) - 1.1 * smoothstep(0, 0.16, cut), t, cut > 0.14

    surface(X0, X1, Z0, Z1, step, front, mood['rock'], 0.12, 0.82)

    # Inside the shaft: a darker wall for the gems to stand out against.
    def back(px, pz):
        h, t = chiselled(px, pz, 57, 0.62, 0.16)
        return h, t * 0.9
    surface(-SHAFT_W / 2 - 0.4, SHAFT_W / 2 + 0.4, -SHAFT_H - 0.4, 0.4, step * 1.3, back, mood['back'], 1.05, 0.9)
    for side in (-1, 1):
        box((0.12, 1.4, SHAFT_H + 0.8), mat(mood['back'][1], 0.9), 0, at=(side * (SHAFT_W / 2 + 0.13), 0.75, -SHAFT_H / 2))
    box((SHAFT_W + 0.4, 1.4, 0.12), mat(mood['back'][1], 0.9), 0, at=(0, 0.75, -SHAFT_H - 0.1))

    if plug:
        def closed(px, pz):
            h, t = chiselled(px, pz, 77 if not deep else 83, 0.86, 0.3)
            row = (-pz / CH) - 3
            # A seam between the rows: the rock wants to break there.
            seam = np.abs(row - np.round(row)) * CH + (smooth_noise(px, pz, 0.3, 91) - 0.5) * 0.14
            line = np.exp(-(seam / 0.035) ** 2) * (row > 0.4) * (row < 2.6)
            edge = smoothstep(0, 0.3, row * CH + (smooth_noise(px, pz, 0.35, 93) - 0.5) * 0.2)
            return h * 0.8 - line * 0.16 - (1 - edge) * 0.24, np.clip(t * 0.88 - line * 0.5, 0, 1), row * CH + (smooth_noise(px, pz, 0.35, 93) - 0.5) * 0.24 < 0
        surface(-SHAFT_W / 2 - 0.1, SHAFT_W / 2 + 0.1, -SHAFT_H - 0.1, -3 * CH + 0.14, step * 0.9, closed, mood['rock'], 0.42, 0.8)
        # Gold shows through the deeper you look.
        rng = random.Random(5)
        for row, count in ((3, 5), (4, 11), (5, 30)):
            for _ in range(count):
                x, z = rng.uniform(-2.8, 2.8), -(row + rng.uniform(0.2, 0.86)) * CH
                chunk(rng.uniform(0.045, 0.095) * (1.25 if row == 5 else 1), nugget(), rng.randrange(9999), at=(x, 0.16 + rng.uniform(-0.06, 0.05), z), rot=(rng.random() * 3, rng.random() * 3, 0))

    tone, dark = mood['wood'], mood['dark']
    # The timber set that holds the shaft.
    for side in (-1, 1):
        x = side * (SHAFT_W / 2 + 0.2)
        beam((0.36, 0.5, SHAFT_H + 0.5), tone, dark, 3 + side, at=(x, -0.26, -SHAFT_H / 2 - 0.05))
        for z in (-0.5, -SHAFT_H / 2, -SHAFT_H + 0.35):
            strap(x, z, 0.42, 0.14, -0.54)
    beam((SHAFT_W + 1.5, 0.6, 0.42), tone, dark, 8, at=(0, -0.42, 0.27))
    for x in (-SHAFT_W / 2 - 0.2, SHAFT_W / 2 + 0.2):
        strap(x, 0.27, 0.16, 0.46, -0.75)
    beam((SHAFT_W + 1.1, 0.6, 0.34), tone, dark, 12, at=(0, -0.42, -SHAFT_H - 0.24))

    hang = SHAFT_W / 2 + (0.2 if tall else 0.62)
    for side in (-1, 1):
        x = side * hang
        if tall:
            lantern((x, -0.9, -1.15), 0.5, mood['lamp'], '#ffb347', 70)
        else:
            box((0.7, 0.1, 0.1), iron(), 0.02, at=(side * (SHAFT_W / 2 + 0.5), -0.72, -0.32))
            lantern((x + side * 0.12, -0.8, -1.02), 0.62, mood['lamp'], '#ffb347', 95)

    gem = mat('#22b8ee', 0.1, trans=0.5, ior=1.5, emit=0.28, glow='#0a8fe0')
    gem2 = mat('#a04bf0', 0.1, trans=0.5, ior=1.5, emit=0.25, glow='#6a1ce8')
    if tall:
        for x0, x1, z0, z1, arch, seed in openings:
            surface(-5, 5, -0.5, 5, 0.06, lambda a, b: chiselled(a, b, seed + 7, 0.8, 0.5), mood['back'], 3.6)
            o = surface(-5, 5, -2.2, 2.2, 0.06, lambda a, b: chiselled(a, b, seed + 5, 0.6, 0.12), mood['rock'])
            o.rotation_euler = (-math.pi / 2, 0, 0)
            o.location = (0, 1.8, z0 - 0.1)
            for x in (-3.6, 3.6):
                beam((0.3, 0.3, 3), tone, dark, 5, at=(x, 1.2, 1.9))
            beam((9, 0.34, 0.3), tone, dark, 6, at=(0, 1.2, 3.0))
            for x, y in ((-2.2, 2.6), (2.2, 2.6)):
                beam((0.24, 0.24, 3), tone, dark, 7, at=(x, y, 1.9))
            lamp((-1.6, 2.2, 2.4), 46, mood['lamp'], 0.3)
            lamp((2.4, 1.2, 2.6), 26, mood['lamp'], 0.3)
            if deep:
                vault((-2.45, 1.5, 1.72), 0.98)
                cluster((3.3, 1.6, 0.6), 1.1, gem, 5)
                cluster((-4.0, 1.2, 0.6), 1.2, gem2, 6)
                cluster((0.8, 3.1, 0.6), 1.0, gem, 8)
    else:
        for i, (x0, x1, z0, z1, arch, seed) in enumerate(openings):
            gallery(x0, x1, z0, z1, mood, seed)
        rails(-8.4, -4.0, -3.55, 0.7, 1.35)
        if deep:
            vault((-6.12, 0.85, -1.9), 1.5)
            for x, y, z, s, m, seed, up in ((-7.7, 0.2, -3.5, 0.9, gem2, 3, (0.4, -0.4, 1)), (7.7, 1.0, -3.5, 1.3, gem, 4, (-0.4, -0.4, 1)), (4.5, 1.4, -3.5, 0.9, gem2, 5, (0.4, -0.5, 1)),
                                            (-8.5, -0.35, 0.8, 1.5, gem, 9, (0.7, -0.5, 0.5)), (8.7, -0.35, 1.0, 1.6, gem2, 10, (-0.7, -0.5, 0.4)),
                                            (-4.6, -0.3, 1.25, 0.7, gem2, 11, (-0.3, -0.5, 0.8)), (5.4, -0.3, 1.2, 0.8, gem, 12, (0.4, -0.5, 0.8)),
                                            (-8.7, -0.35, -5.6, 1.8, gem2, 13, (0.6, -0.5, 1)), (8.8, -0.35, -5.7, 1.8, gem, 14, (-0.6, -0.5, 1)), (-4.7, -0.35, -6.3, 1.2, gem, 15, (-0.3, -0.5, 1)), (5.3, -0.35, -6.4, 1.2, gem2, 16, (0.3, -0.5, 1))):
                cluster((x, y, z), s, m, seed, up)
                lamp((x, y - 0.9, z + 0.4), 22 * s, (0.2, 0.7, 1) if m is gem else (0.6, 0.3, 1), 0.2)
        else:
            # A cart of finds on the left, kegs and rope on the right: somebody works here.
            minecart((-7.2, 1.0, -3.3), 0.8)
            for x, y, s in ((7.45, 1.5, 0.95), (6.75, 2.2, 0.8), (7.2, 0.75, 0.6)):
                keg((x, y, -3.52), s)
            rng = random.Random(4)
            for _ in range(46):
                x = rng.choice((rng.uniform(-9, -4.4), rng.uniform(4.4, 9)))
                chunk(rng.uniform(0.05, 0.2), mat('#6b4129', 0.85, bump=0.4), rng.randrange(9999), at=(x, rng.uniform(0.1, 0.9), -3.5 + 0.05), rot=(rng.random() * 3, rng.random() * 3, 0))

    # Cool light from far above keeps the shadows out of brown.
    light((-7, -9, 9), (0, 0, -2), 560, 6, mood['fill'])
    light((8, -8, 4), (0, 0, -3), 330, 6, mood['fill'] if not deep else (0.2, 0.7, 1))
    light((0, -7, 1), (0, 0.5, -3), 420, 5, (1, 0.8, 0.6) if not deep else (0.5, 0.8, 1))
    if tall:
        w, h, cz = 8.4, 13.2, -3.0
        camera(w, h, 24, (0, cz))
        return shoot(f'{kind}-tall{"-closed" if plug else ""}', round(w * 120), round(h * 120))
    w, h, cz = 17.2, 8.9, -2.75
    camera(w, h, 24, (0, cz))
    return shoot(f'{kind}-wide{"-closed" if plug else ""}', round(w * 134), round(h * 134))


def vault(at, r):
    """A round steel door with a brass wheel, let into the rock."""
    steel = mat('#8d93a6', 0.3, 1.0, tint='#555a70', tint_scale=3, bump=0.06)
    face = (math.pi / 2, 0, 0)
    p = [lathe([(0, 0), (1.08, 0), (1.08, .22), (.93, .3), (.9, .2), (0, .2)], iron(), 96, rot=face), lathe([(0, 0), (.86, 0), (.86, .3), (.8, .36), (.62, .36), (.58, .3), (0, .3)], steel, 96, rot=face),
         lathe([(.6, .3), (.64, .37), (.68, .3)], brass(), 96, rot=face), lathe([(0, .3), (.16, .3), (.16, .48), (.1, .54), (0, .54)], brass(), rot=face)]
    for i in range(12):
        a = i * math.pi / 6
        p.append(ball(.045, brass(), 16, at=(math.cos(a) * .99, -.28, math.sin(a) * .99)))
    for i in range(5):
        a = i * 2 * math.pi / 5 + .3
        p.append(tube([(0, -.46, 0), (math.cos(a) * .42, -.46, math.sin(a) * .42)], .04, brass()))
        p.append(ball(.075, brass(), 20, at=(math.cos(a) * .44, -.46, math.sin(a) * .44)))
    for i in range(8):
        a = i * math.pi / 4 + .2
        p.append(box((.13, .1, .2), steel, .03, at=(math.cos(a) * .74, -.36, math.sin(a) * .74), rot=(0, math.pi / 2 - a, 0)))
    lamp((at[0] + r * 0.5, at[1] - r * 1.1, at[2] + r * 0.9), 34 * r, (1, 0.72, 0.36), 0.2)
    return group(p, at, size=r)


def keg(at, s=1.0):
    p = [lathe([(0, 0), (.34, 0), (.42, .3), (.44, .5), (.42, .7), (.34, 1), (0, 1)], wood('#b0452a', '#6b2415'))]
    for z, r in ((.1, .385), (.32, .435), (.68, .435), (.9, .385)):
        p.append(lathe([(r - .02, z - .04), (r + .012, z - .04), (r + .012, z + .04), (r - .02, z + .04)], iron()))
    return group(p, at, size=s)


def minecart(at, s=1.0, load=True, turn=0.0):
    m = mat('#7d5a44', 0.5, 0.8, tint='#3d3a42', tint_scale=3, bump=0.2)
    v = [(-.8, -.45, .1), (.8, -.45, .1), (.8, .45, .1), (-.8, .45, .1), (-1.05, -.62, 1), (1.05, -.62, 1), (1.05, .62, 1), (-1.05, .62, 1)]
    p = [mesh(v, [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (3, 2, 1, 0)], m, bevel=0.05)]
    sol = p[0].modifiers.new('s', 'SOLIDIFY')
    sol.thickness = 0.06
    for y in (-.64, .64):
        p.append(box((2.24, .09, .13), iron(), 0.03, at=(0, y, 1)))
        for x in (-.72, -.24, .24, .72):
            p.append(box((.1, .05, .95), iron(), 0.02, at=(x * 1.08, y * 0.86 - 0.02 * (1 if y < 0 else -1), .55), rot=(0.18 if y < 0 else -0.18, 0, 0)))
            p.append(rivet(x * 1.15, y - 0.06, 1, 0.045, brass()))
    for x in (-1.08, 1.08):
        p.append(box((.09, 1.3, .13), iron(), 0.03, at=(x, 0, 1)))
    for x in (-.5, .5):
        for y in (-.5, .5):
            p.append(lathe([(0, -.07), (.1, -.07), (.12, -.03), (.24, -.03), (.26, -.07), (.31, -.07), (.31, .05), (0, .05)], iron(), at=(x, y, .02), rot=(math.pi / 2, 0, 0)))
    if load:
        rng = random.Random(2)
        for i in range(40):
            p.append(chunk(rng.uniform(.13, .24), nugget() if rng.random() < 0.85 else mat('#e0304e', 0.1, trans=0.6, emit=0.2), i, at=(rng.uniform(-.8, .8), rng.uniform(-.42, .42), 0.96 + rng.uniform(0, .26)), rot=(rng.random() * 3, rng.random() * 3, 0)))
    return group(p, at, (0, 0, turn), s)


def scene(which):
    for kind in ('mine', 'deep'):
        for size in ('wide', 'tall'):
            name = f'{kind}-{size}'
            if which and name not in which:
                continue
            mine(kind, size == 'tall', False)
            mine(kind, size == 'tall', True)


# ---------------------------------------------------------------- gems and finds


def bands(k=1.0):
    """The world a gem sees: soft boxes and dark gaps, so that every facet has something to break."""
    w = world((0, 0, 0), 1)
    nt = w.node_tree
    bg = next(n for n in nt.nodes if n.type == 'BACKGROUND')
    co = nt.nodes.new('ShaderNodeTexCoord')
    wave = nt.nodes.new('ShaderNodeTexNoise')
    wave.inputs['Scale'].default_value = 1.7
    wave.inputs['Detail'].default_value = 0
    nt.links.new(co.outputs['Generated'], wave.inputs['Vector'])
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.interpolation = 'EASE'
    e = ramp.color_ramp.elements
    e[0].position, e[0].color = 0.43, (0.02, 0.02, 0.05, 1)
    e[1].position, e[1].color = 0.57, (2.6, 2.5, 2.4, 1)
    nt.links.new(wave.outputs[0], ramp.inputs[0])
    nt.links.new(ramp.outputs[0], bg.inputs[0])
    bg.inputs[1].default_value = k


def jewel(color, deep, ior=1.62, emit=0.1):
    return mat(color, 0.015, trans=0.94, ior=ior, coat=0.6, emit=emit, glow=deep)


def cut(outline, m, table=0.56, crown=0.36, back=0.75, steps=0):
    """A faceted stone seen from the front: table, crown (or steps), girdle and a pavilion that ends in a point behind."""
    n = len(outline)
    mids = [((outline[i][0] + outline[(i + 1) % n][0]) / 2, (outline[i][1] + outline[(i + 1) % n][1]) / 2) for i in range(n)]
    v, f = [], []
    ring = lambda pts, k, y: [v.append((x * k, y, z * k)) or len(v) - 1 for x, z in pts]
    if steps:
        rings = [ring(outline, table + (1 - table) * i / steps, -crown * (1 - (i / steps) ** 1.6)) for i in range(steps + 1)]
        f.append(rings[0])
        for a, b in zip(rings, rings[1:]):
            f += [(a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]) for i in range(n)]
        g = rings[-1]
        low = ring(outline, 0.5, back * 0.62)
        f += [(g[i], g[(i + 1) % n], low[(i + 1) % n], low[i]) for i in range(n)]
        v.append((0, back, 0))
        f += [(low[i], low[(i + 1) % n], len(v) - 1) for i in range(n)]
    else:
        t = ring(mids, table, -crown)
        c = ring(outline, (1 + table) * 0.51, -crown * 0.56)
        g = ring(outline, 1, 0)
        gm = ring(mids, 1.02, 0)
        f.append(t)
        for i in range(n):
            j = (i + 1) % n
            f += [(t[i - 1], t[i], c[i]), (c[i], t[i], c[j]) if False else (t[i], c[j], gm[i]), (t[i], gm[i], c[i]), (c[i], gm[i], g[i]), (c[j], g[j], gm[i])]
        pm = ring(outline, 0.45, back * 0.6)
        v.append((0, back, 0))
        for i in range(n):
            j = (i + 1) % n
            f += [(g[i], gm[i], pm[i]), (gm[i], g[j], pm[j]), (gm[i], pm[j], pm[i]), (pm[i], pm[j], len(v) - 1)]
    return mesh(v, f, m)


def ngon(n, r=1.0, turn=0.0, sx=1.0, sz=1.0):
    return [(r * math.sin(turn + 2 * math.pi * i / n) * sx, r * math.cos(turn + 2 * math.pi * i / n) * sz) for i in range(n)]


def sym_quartz():
    bands(1.0)
    studio(0.5)
    m = jewel('#d9f1ff', '#8fd0ff', 1.5, 0.14)
    crystal(2.05, 0.46, m, (0.02, 0, -1.02), (0.06, 0, 1), 3)
    crystal(1.3, 0.3, m, (-0.4, -0.12, -0.98), (-0.42, -0.1, 1), 4)
    crystal(1.05, 0.27, m, (0.44, -0.16, -0.98), (0.48, -0.1, 1), 6)


def sym_amethyst():
    bands()
    studio(0.6)
    o = cut([(0, 1.02), (0.36, 0.56), (0.7, 0.0), (1.0, -0.62), (0.5, -0.8), (-0.5, -0.8), (-1.0, -0.62), (-0.7, 0.0), (-0.36, 0.56)], jewel('#a94dff', '#6a10e0', emit=0.12), 0.52, 0.4)
    o.location = (0, 0, -0.06)


def sym_sapphire():
    bands()
    studio(0.6)
    cut(ngon(8, 0.98, math.pi / 8), jewel('#1f62ff', '#0428d8', emit=0.12), 0.54, 0.38, 0.8)


def sym_emerald():
    bands()
    studio(0.6)
    a, b, c = 0.74, 1.0, 0.3
    cut([(-a + c, b), (a - c, b), (a, b - c), (a, -b + c), (a - c, -b), (-a + c, -b), (-a, -b + c), (-a, b - c)], jewel('#1fdc70', '#009040', emit=0.08), 0.5, 0.42, 0.7, 3)


def sym_ruby():
    bands()
    studio(0.62)
    n = 10
    m = jewel('#ff1f46', '#e00830', emit=0.14)
    r = lambda k, z, off: [(k * math.cos(2 * math.pi * (i + off) / n), k * math.sin(2 * math.pi * (i + off) / n), z) for i in range(n)]
    v = r(0.62, 0.52, 0) + r(0.9, 0.34, 0.5) + r(1.06, 0.12, 0) + r(0.62, -0.36, 0.5) + [(0, 0, -0.98)]
    f = [tuple(range(n))]
    for i in range(n):
        j = (i + 1) % n
        f += [(i, j, n + i), (n + i, j, n + j), (n + i, n + j, 2 * n + j), (2 * n + i, n + i, 2 * n + j), (2 * n + i, 2 * n + j, 3 * n + i), (3 * n + i, 2 * n + j, 3 * n + j), (3 * n + i, 3 * n + j, 4 * n)]
    o = mesh(v, f, m)
    o.rotation_euler = (0.34, 0.06, 0.16)
    o.location = (0, 0, 0.14)


FUSE = [(0.06, -0.05, 0.7), (0.1, -0.1, 0.95), (0.3, -0.1, 1.1), (0.56, -0.08, 1.02), (0.7, -0.05, 0.86)]


def stick(x, y, m, top=0.62):
    p = [lathe([(0, -.95), (.255, -.95), (.29, -.9), (.29, top - .05), (.255, top), (0, top)], m, 48, 0.02, at=(x, y, 0))]
    p.append(lathe([(0, top - .02), (.2, top - .02), (.18, top + .035), (0, top + .02)], mat('#f0cf9a', 0.7, bump=0.3), at=(x, y, 0)))
    for z in (-.6, .36):
        p.append(lathe([(.285, z - .03), (.3, z - .02), (.3, z + .02), (.285, z + .03)], mat('#7d0f14', 0.5), at=(x, y, 0)))
    return p


def dynamite():
    m = mat('#ee2a22', 0.36, coat=0.35, tint='#c9150f', tint_scale=1.4, bump=0.08, scale=20)
    p = stick(-0.5, 0.05, m, 0.52) + stick(0.5, 0.05, m, 0.52) + stick(0, -0.22, m)
    for z in (-0.12,):
        p.append(box((1.66, 0.86, 0.34), mat('#2c1a14', 0.55, bump=0.4, scale=20), 0.12, at=(0, -0.02, z)))
        p.append(box((0.5, 0.1, 0.46), brass(), 0.06, at=(0, -0.5, z)))
        p.append(box((0.24, 0.1, 0.2), mat('#2c1a14', 0.5), 0.03, at=(0, -0.535, z)))
    p.append(tube(FUSE, 0.045, mat('#d9b98a', 0.9, bump=0.6, scale=30)))
    return p


def sym_dynamite():
    studio()
    group(dynamite(), (-0.06, 0, -0.08), (0, 0.16, 0.1), 0.98)


def sym_lantern():
    studio(0.9)
    lantern((0, 0, -0.36), 1.42, energy=0, glass=0.9)
    ball(.17, mat('#fff0b8', 0.5, emit=6, glow='#ffd873'), at=(0, -.46, -.42), size=(.72, .3, 1.5))
    lamp((0, -1.4, -0.2), 26, (1, 0.6, 0.25), 0.3)


def sym_coin():
    studio()
    g = mat('#ffb21e', 0.26, 1.0, tint='#f09a18', tint_scale=1.6)
    face = (math.pi / 2, 0, 0)
    p = [lathe([(0, -.12), (.94, -.12), (1.0, -.06), (1.0, .06), (.94, .13), (.83, .13), (.79, .06)], g, 96, 0.02, rot=face),
         lathe([(0, .02), (.8, .02), (.8, .065), (0, .065)], mat('#b8660c', 0.34, 1.0, tint='#93500a', tint_scale=1.6), 96, 0.01, rot=face)]
    for i in range(28):
        a = i * 2 * math.pi / 28
        p.append(ball(0.032, g, 12, at=(math.cos(a) * 0.885, -0.13, math.sin(a) * 0.885)))
    group(p, rot=(0.1, 0, -0.1))


def sym_pickaxe():
    studio()
    p = [tube([(0, 0, -1.05), (0.02, 0, -0.4), (0, 0, 0.3), (0, 0, 0.86)], 0.1, wood('#b8733a', '#7a441d'), [1.15, 0.95, 0.95, 1.1])]
    head = tube([(-1.0, 0, 0.12), (-0.6, 0, 0.5), (0, 0, 0.66), (0.6, 0, 0.5), (1.0, 0, 0.12)], 0.17, mat('#c3cad8', 0.22, 1.0, tint='#8b93a6', bump=0.05), [0.05, 0.8, 1.15, 0.8, 0.05])
    p += [head, box((0.34, 0.42, 0.42), gold(), 0.07, at=(0, 0, 0.62))]
    group(p, (0.02, 0, 0.02), (0, 0.6, 0.2), 0.98)


def sym_double():
    bands(0.8)
    studio(0.7)
    cut(ngon(6, 1.02, 0), jewel('#35d8ff', '#0098e8', emit=0.3), 0.72, 0.3, 0.5)
    ring = [(1.0, -.06), (1.09, -.02), (1.09, .08), (1.0, .12)]
    o = lathe(ring, gold(), 6, 0.03, rot=(math.pi / 2, 0, 0))
    o.rotation_euler = (math.pi / 2, math.pi / 6, 0)
    text('×2', mat('#fff6dc', 0.3, emit=0.35, glow='#ffe9b0'), size=1.02, depth=0.08, bevel=0.02, at=(0, -0.48, -0.02))
    text('×2', mat('#0b3c66', 0.5), size=1.02, depth=0.05, bevel=0.02, at=(0, -0.4, -0.02), offset=0.05)


def sym_cart():
    studio()
    minecart((0, 0, -0.66), 0.92, True, 0.32)


def rocks(_):
    """Debris, neutral enough to be tinted; and slivers of gem."""
    for i in range(6):
        reset(64)
        studio(1.1)
        chunk(0.95, mat('#b97a4e', 0.85, tint='#8a5234', bump=0.7, scale=5), 50 + i * 3, rot=(i, i * 1.7, i * 0.6))
        camera(2.4)
        shoot(f'rock-{i}', 112, 112)
    for i in range(3):
        reset(64)
        bands()
        studio(0.7)
        crystal(1.7, 0.42, jewel('#ffffff', '#ffffff', emit=0.12), (0, 0, -0.85), (0, 0, 1), 60 + i)
        camera(2.4)
        shoot(f'shard-{i}', 72, 72)


SYMBOLS = ('quartz', 'amethyst', 'sapphire', 'emerald', 'ruby', 'dynamite', 'lantern', 'coin', 'pickaxe', 'double', 'cart')


def sym(which):
    for name in SYMBOLS:
        if which and name not in which:
            continue
        reset(160)
        globals()[f'sym_{name}']()
        camera(2.44)
        shoot(f'sym-{name}', 244, 244)


# ---------------------------------------------------------------- Cinder, the canary


POSES = {
    'idle': {}, 'blink': dict(lid=1), 'glee': dict(beak=.55, wing=.5, brow=.25, wide=1.08), 'brace': dict(lid=1, brow=-.35, crouch=.2, helmet=-.2, wing=.95, cover=1),
    'jump': dict(beak=.8, wing=1.25, brow=.3, wide=1.12, crouch=-.08), 'slam': dict(crouch=.16, brow=-.3, wing=.15, lid=.25), 'cheer': dict(happy=1, beak=.9, wing=1.35, brow=.3),
    'flap': dict(happy=1, beak=.9, wing=.75, brow=.3), 'soot': dict(soot=1, wide=1.12, helmet=.07, askew=.22), 'look': dict(up=1, brow=.2)
}


def bird(which):
    for name, pose in POSES.items():
        if which and name not in which:
            continue
        reset(110)
        studio(1.0)
        cinder(**pose)
        camera(3.3, 3.3, 11, (0, 0.12), 0.06)
        shoot(f'bird-{name}', 430, 430)


def cinder(lid=0.12, happy=0, beak=0.0, wing=0.0, cover=0, brow=0.0, wide=1.0, crouch=0.0, helmet=0.0, askew=-0.06, soot=0, up=0):
    """A plump canary who was hired to smell gas and found the dynamite. Feet at z = -1.1, looking left."""
    fluff = mat('#3a302c', 0.9, tint='#17120f', tint_scale=2) if soot else mat('#ffc916', 0.75, sheen=0.6, sss=0.12, tint='#ffb400', tint_scale=1.3, bump=0.12, scale=9)
    pale = mat('#5a4a42', 0.9) if soot else mat('#ffe680', 0.75, sheen=0.5, bump=0.1, scale=9)
    horn = mat('#ff7a1c', 0.35, coat=0.4)
    p = []
    body = lathe(curve([(0, -.86), (.34, -.84), (.62, -.68), (.78, -.4), (.8, -.1), (.72, .2), (.62, .45), (.56, .66), (.42, .84), (.2, .93), (0, .95)]), fluff, 96)
    p.append(body)
    p.append(ball(.6, pale, at=(-.06, -.3, -.3), size=(.96, .92, 1.0)))
    # Tail and wings.
    for i, a in enumerate((-.16, 0, .16)):
        p.append(ball(.36, fluff if i != 1 else mat('#e79a00' if not soot else '#241c18', 0.7), 32, at=(.74, .5, -.42 + a * .4), rot=(.2, .5 + a, .5), size=(1.25, .34, .16)))
    for side in (-1, 1):
        feathers = [ball(.33, fluff, 32, at=(0, 0, -.3), size=(.66, .3, 1.18))]
        for k, z in enumerate((-.62, -.52, -.4)):
            feathers.append(ball(.17, mat('#f2a500', 0.7) if not soot else mat('#1d1613', 0.9), 24, at=(.1 * (k - 1) * -side * 1.2, .02, z - .02 * k), size=(.7, .4, 1.35)))
        w = group(feathers, (side * .72, -.12, .2))
        if cover:
            w.rotation_euler = (-.9, side * 2.72, 0)
            w.location = (side * .8, -.34, .16)
        else:
            w.rotation_euler = (0, -side * (.2 + wing * 1.55), 0)
        p.append(w)
    # Face.
    for side in (-1, 1):
        x, y, z = side * .27 - .05, -.5, .38
        eye = .215 * wide
        white = mat('#fffaf0', 0.12, coat=1, emit=0.05)
        if happy:
            p.append(tube([(x - .17, y - .1, z - .04), (x - .1, y - .14, z + .1), (x + .1, y - .14, z + .1), (x + .17, y - .1, z - .04)], .042, mat('#241009', 0.4)))
        else:
            p.append(ball(eye, white, 40, at=(x, y, z), size=(1, .7, 1.12)))
            gaze = (-.055, .075 if up else -.01)
            p.append(ball(eye * .58, mat('#1c0b08', 0.08, coat=1), 32, at=(x + gaze[0], y - .1, z + gaze[1]), size=(1, .6, 1.12)))
            p.append(ball(eye * .19, mat('#ffffff', 0.2, emit=1.2), 16, at=(x + gaze[0] - .05, y - .19, z + gaze[1] + .08)))
            if lid:
                shut = lathe([(eye * 1.12 * math.cos(t), eye * 1.12 * math.sin(t)) for t in np.linspace(math.pi / 2 - lid * math.pi * .98, math.pi / 2, 14)][::-1], fluff, 40, 0.004, at=(x, y, z), size=(1, .8, 1.12))
                p.append(shut)
        p.append(tube([(x - .17, y - .15, z + .3 + side * brow * .22 - (0 if brow > 0 else .02)), (x, y - .18, z + .345 + abs(brow) * .06), (x + .17, y - .15, z + .3 - side * brow * .22)], .042, mat('#8a4a00' if not soot else '#0d0908', 0.8), [.7, 1.1, .7]))
    for k in (1, -1):
        jaw = lathe(curve([(0, 0), (.24, .0), (.2, .16), (.1, .36), (0, .52)]), horn, 48, 0.02, size=(1.1, .66 if k > 0 else .44, 1 if k > 0 else .84))
        jaw.rotation_euler = (math.pi / 2 + k * (.09 - beak * (.34 if k > 0 else .62)), 0, 0)
        jaw.location = (-.09, -.6, .19 + k * .045)
        p.append(jaw)
    if beak:
        p.append(ball(.13, mat('#8e1420', 0.4), 24, at=(-.09, -.62, .16), size=(1, .8, .7 + beak * .4)))
    # Neckerchief.
    p.append(lathe([(.6, -.1), (.68, -.06), (.69, .02), (.6, .08)], mat('#1f7fb8' if not soot else '#23303a', 0.8, bump=0.3), 64, at=(0, 0, .02), size=(1.08, 1.08, 1)))
    p.append(ball(.13, mat('#1f7fb8' if not soot else '#23303a', 0.8), 24, at=(-.16, -.76, -.04)))
    for a in (-.35, .3):
        p.append(ball(.2, mat('#1f7fb8' if not soot else '#23303a', 0.8), 24, at=(-.16 + a * .4, -.78, -.22), rot=(0, a, 0), size=(.5, .2, 1)))
    # The helmet, a size too big.
    red = mat('#c9402a', 0.3, 0.1, coat=0.7, tint='#a42e1c', tint_scale=2)
    hat = [lathe([*curve([(0, .64), (.2, .62), (.42, .54), (.6, .34), (.67, .12)]), (.7, .1), (.78, .03), (.72, 0)], red, 96), lathe([(.7, .02), (.81, 0), (.83, .05), (.71, .1)], brass(), 96)]
    hat.append(box((.13, .68, .1), red, .04, at=(0, 0, .6)))
    hat += [cylinder(.2, .16, brass(), rot=(math.pi / 2, 0, 0), at=(-.06, -.7, .28)), ball(.155, mat('#fff1c2', 0.2, emit=2.4, glow='#ffd27a'), 32, at=(-.06, -.78, .28), size=(1, .5, 1))]
    p.append(group(hat, (0, -.02, .68 + helmet), (.06, askew, 0)))
    for a in (-.25, .05, .3):
        p.append(ball(.09, fluff, 20, at=(.52 + a * .1, -.2, .66 + a * .3), rot=(0, 1.1 - a, 0), size=(.5, .4, 1.9)))
    whole = group(p, (0, 0, -.06 - crouch * .8), (0, 0, -.52), 1)
    whole.scale = (1 + crouch * .35, 1 + crouch * .35, 1 - crouch * .75)
    for x in (-.28, .22):
        for a in (-.4, 0, .4):
            tube([(x, 0, -.86), (x, -.06, -1.02), (x + a * .3 - .04, -.3, -1.08), (x + a * .5 - .06, -.42, -1.09)], .045, horn, [.9, 1, 1, .7])


def detonator(which):
    """Her other half: the box, and the plunger as a sprite of its own."""
    reset(110)
    studio()
    red = mat('#b8371f', 0.5, tint='#7d2413', bump=0.3, scale=8)
    box((1.5, 1.0, 1.0), red, 0.05, at=(0, 0, -.5))
    for z in (-.02, -.94):
        box((1.62, 1.1, .16), wood('#9a5c2c', '#5c3114'), 0.04, at=(0, 0, z))
    for x in (-.68, .68):
        box((.14, 1.08, .84), iron(), .02, at=(x, 0, -.48))
        for z in (-.2, -.76):
            rivet(x, -.55, z, .05, brass())
    text('BOOM', mat('#ffd98a', 0.5), size=.42, depth=.01, bevel=.006, at=(0, -.51, -.5))
    cylinder(.2, .14, brass(), at=(0, 0, .1))
    for x in (-.5, .5):
        cylinder(.06, .22, brass(), at=(x, -.2, .14))
    camera(1.9, 1.4, 11, (0, -.36), .1)
    shoot('box', 285, 210)
    reset(110)
    studio()
    cylinder(.075, 1.5, mat('#b9bfcc', 0.25, 1.0), at=(0, 0, 0))
    tube([(-.62, 0, .74), (-.3, 0, .76), (.3, 0, .76), (.62, 0, .74)], .115, wood('#b8733a', '#7a441d'), [1.05, .95, .95, 1.05])
    cylinder(.13, .2, brass(), at=(0, 0, .74))
    camera(1.6, 1.9, 11, (0, 0), .1)
    shoot('plunger', 240, 285)


# ---------------------------------------------------------------- lettering and the console


def face_mats(style):
    if style == 'fire':
        return mat('#ffc23a', 0.3, 0.15, coat=0.7, emit=0.16, glow='#ff8a1a', tint='#ff8420', tint_scale=0.9), mat('#a8260f', 0.45, coat=0.3), mat('#2a0f0a', 0.6)
    if style == 'deep':
        return mat('#9af4ff', 0.22, 0.1, coat=0.8, emit=0.2, glow='#22b4ff', tint='#4cc6ff', tint_scale=0.9), mat('#4a28a8', 0.4, coat=0.3), mat('#0c0a24', 0.6)
    return mat('#fff1cf', 0.35, coat=0.6, emit=0.12, glow='#ffe0a0'), mat('#c4381c', 0.45, coat=0.3), mat('#2a0f0a', 0.6)


def letters_line(body, at=(0, 0, 0), size=1.0, style='fire', space=1.02, rot=0.0):
    """Block letters: a lit face, a thick coloured side, a dark outline behind."""
    front, side, dark = face_mats(style)
    out = [text(body, front, size=size, depth=.05 * size, bevel=.028 * size, at=(at[0], at[1] - .2 * size, at[2]), rot=(0, rot, 0), space=space),
           text(body, side, size=size, depth=.12 * size, bevel=.02 * size, at=(at[0], at[1] - .02 * size, at[2] - .015 * size), rot=(0, rot, 0), space=space, offset=.03 * size),
           text(body, dark, size=size, depth=.04 * size, bevel=.02 * size, at=(at[0], at[1] + .14 * size, at[2] - .04 * size), rot=(0, rot, 0), space=space, offset=.075 * size)]
    bpy.context.view_layer.update()
    return out


def letter_light(k=1.0):
    light((-2, -6, 5), (0, 0, 0), 500 * k, 3, (1, .94, .84))
    light((4, -5, -2), (0, 0, 0), 180 * k, 3, (1, .6, .4))
    light((0, -9, 1), (0, 0, 0), 420 * k, 8, (1, .92, .84))


TITLES = {'fire': ('FIRE IN THE HOLE!', 'fire', 8.6), 'dig': ('FULL DIG!', 'fire', 5.2), 'deep': ('THE GLITTERDEEP', 'deep', 8.4), 'nice': ('NICE HAUL', 'fire', 5.4), 'huge': ('HUGE HAUL', 'fire', 5.7), 'lode': ('MOTHER LODE', 'fire', 6.9), 'max': ('MAX WIN', 'deep', 4.6)}


def logo():
    # FIRE, with a stick of dynamite for its I.
    letters_line('F', (-1.42, 0, .86), 1.62, 'fire', rot=-.05)
    letters_line('RE', (.98, 0, .87), 1.62, 'fire', rot=.03)
    group(stick(0, 0, mat('#ee2a22', 0.36, coat=0.35, tint='#c9150f', tint_scale=1.4)) + [tube([(0, 0, .55), (.02, -.05, .8), (.16, -.06, .98), (.4, -.06, .95)], .05, mat('#e8cb9c', .9, bump=.6, scale=30))], (-.52, -.1, .9), (0, .1, 0), .72)
    beam((3.3, .3, .5), '#9a5c2c', '#5c3114', 3, at=(0, -.02, -.06), rot=(0, 0, 0))
    text('IN THE', mat('#ffe9bd', .6, emit=.1), size=.46, depth=.02, bevel=.01, at=(0, -.24, -.07), space=1.25)
    for x in (-1.45, 1.45):
        rivet(x, -.2, -.06, .07, brass())
    letters_line('H', (-1.5, 0, -1.03), 1.62, 'fire', rot=.03)
    letters_line('LE', (1.17, 0, -1.03), 1.62, 'fire', rot=-.04)
    # The O is the hole. Somebody is in it.
    hole_at = (-.36, 0, -1.03)
    for i in range(17):
        a = i * 2 * math.pi / 17
        chunk(.2, mat('#a8693f', .85, tint='#6b3d22', bump=.6, scale=6), 200 + i, at=(hole_at[0] + math.cos(a) * .62, -.16, hole_at[2] + math.sin(a) * .66), rot=(i, i * 2, 0))
    cylinder(.62, .1, mat('#120806', 1), at=(hole_at[0], .02, hole_at[2]), rot=(math.pi / 2, 0, 0))
    for side in (-1, 1):
        x = hole_at[0] + side * .17
        ball(.155, mat('#fffaf0', .12, coat=1, emit=.35), at=(x, -.12, hole_at[2] + .02), size=(1, .6, 1.15))
        ball(.09, mat('#1c0b08', .08, coat=1), at=(x + .03, -.2, hole_at[2]), size=(1, .5, 1.1))
        ball(.03, mat('#ffffff', .2, emit=2), at=(x + .0, -.26, hole_at[2] + .06))


def letters(which):
    if not which or 'logo' in which:
        reset(140)
        letter_light()
        logo()
        camera(4.9, 3.9, 14, (0, -.05))
        shoot('logo', 588, 468)
    for name, (body, style, width) in TITLES.items():
        if which and name not in which:
            continue
        reset(110)
        letter_light(1.2)
        letters_line(body, size=1.05, style=style)
        camera(width, 1.36, 16, (0, -.02))
        shoot(f'title-{name}', round(width * 118), round(1.36 * 118))


GLYPHS = '0123456789.,×+KmMB'


def glyphs(_):
    """Numbers for wins, multipliers and coins: one picture per character on the same line, with how far each one moves on."""
    advance = {}
    for ch in GLYPHS:
        reset(80)
        light((-2, -6, 5), (0, 0, 0), 520, 3, (1, .94, .84))
        light((0, -9, 1), (0, 0, 0), 520, 8, (1, .95, .88))
        front = mat('#ffe27a', 0.3, 0.1, coat=0.7, emit=0.2, glow='#ffb01a', tint='#ffc23a', tint_scale=1.2)
        o = text(ch, front, size=1, depth=.05, bevel=.03, at=(0, -.16, 0))
        o.data.align_y = 'TOP_BASELINE'
        q = text(ch, mat('#5a1a0a', 0.5), size=1, depth=.07, bevel=.02, at=(0, 0, -.03), offset=.055)
        q.data.align_y = 'TOP_BASELINE'
        bpy.context.view_layer.update()
        advance[ch] = round(o.dimensions.x + .055, 3)
        camera(1.1, 1.1, 14, (0, .34))
        shoot(f'glyph-{GLYPHS.index(ch)}', 154, 154)
    json.dump(advance, open(os.path.join(TMP, 'glyphs.json'), 'w'))


def flat(width, height, tilt=0.0):
    """The console is lit from above, like everything on the floor of the mine."""
    light((-2, -6, 7), (0, 0, 0), 620, 4, (1, .9, .76))
    light((3, -7, -3), (0, 0, 0), 120, 4, (1, .55, .3))
    light((0, -9, 0), (0, 0, 0), 260, 9, (1, .9, .8))
    camera(width, height, 16, (0, 0), tilt)


def ui(which):
    def job(name):
        ok = not which or name in which
        if ok:
            reset(110)
        return ok
    if job('deck'):
        for i, z in enumerate((-.66, 0, .66)):
            beam((4, .3, .63), '#84502a', '#4a2712', i, at=(0, .1, z))
        for z in (-.98, .98):
            box((4.04, .42, .14), iron(), .03, at=(0, 0, z))
        for x in (-1.98, 1.98):
            box((.14, .42, 2.08), iron(), .03, at=(x, 0, 0))
        for x in (-1.78, 1.78):
            for z in (-.78, .78):
                box((.5, .1, .5), iron(), .05, at=(x, -.1, z))
                rivet(x, -.2, z, .1, brass())
        flat(4.12, 2.12)
        shoot('ui-deck', 494, 254)
    if job('well'):
        out = [(-1.5, -.75), (1.5, -.75), (1.5, .75), (-1.5, .75)]
        for (w, h, x, z) in ((3.0, .13, 0, .7), (3.0, .13, 0, -.7), (.13, 1.5, -1.44, 0), (.13, 1.5, 1.44, 0)):
            box((w, .34, h), brass(), .05, at=(x, 0, z))
        box((2.9, .1, 1.4), mat('#1a0f0b', .5, coat=.3), 0, at=(0, .16, 0))
        for x in (-1.42, 1.42):
            for z in (-.68, .68):
                rivet(x, -.17, z, .06, iron())
        flat(3.06, 1.56)
        shoot('ui-well', 306, 156)
    if job('knob'):
        lathe([(0, 0), (.95, 0), (1.0, .08), (.95, .2), (.8, .24), (.77, .17), (0, .22)], brass(), 80, .02, rot=(math.pi / 2, 0, 0))
        lathe([(0, .16), (.74, .16), (.72, .26), (.5, .34), (0, .37)], mat('#4a2a18', .45, coat=.4, tint='#341a0d', bump=.2), 80, .02, rot=(math.pi / 2, 0, 0))
        flat(2.08, 2.08)
        shoot('ui-knob', 156, 156)
    if job('spin'):
        lathe([(0, 0), (1.12, 0), (1.18, .1), (1.12, .26), (.98, .32), (.94, .22), (0, .22)], iron(), 96, .02, rot=(math.pi / 2, 0, 0))
        lathe([(.86, .2), (.96, .3), (.9, .38), (.84, .32)], brass(), 96, .01, rot=(math.pi / 2, 0, 0))
        for i in range(10):
            a = i * math.pi / 5 + .16
            rivet(math.cos(a) * 1.06, -.32, math.sin(a) * 1.06, .055, brass())
        lathe(curve([(.84, .2), (.83, .4), (.74, .56), (.45, .66), (0, .7)]), mat('#e02a1c', .22, coat=.9, tint='#c01a10', tint_scale=1.2), 96, .01, rot=(math.pi / 2, 0, 0))
        flat(2.44, 2.44)
        shoot('ui-spin', 342, 342)
    if job('pill'):
        box((3, .5, 1.2), brass(), .22, at=(0, .06, 0))
        box((2.78, .5, .98), mat('#c4301a', .32, coat=.7, tint='#a3210f', tint_scale=1.3), .2, at=(0, -.1, 0))
        flat(3.08, 1.28)
        shoot('ui-pill', 308, 128)
    if job('sign'):
        beam((2.3, .22, 1.24), '#a5642f', '#633715', 4, at=(0, 0, 0))
        for x in (-.86, .86):
            box((.14, .28, 1.3), iron(), .03, at=(x, 0, 0))
            for z in (-.45, .45):
                rivet(x, -.15, z, .055, brass())
            for i in range(5):
                lathe([(.05, -.02), (.09, -.02), (.09, .02), (.05, .02)], iron(), 20, .004, at=(x, 0, .74 + i * .13), rot=(math.pi / 2 if i % 2 else 0, .2, math.pi / 2 if i % 2 else 0), size=(1, 1, 1))
        flat(2.4, 2.0)
        bpy.context.scene.camera.location.z += .32
        shoot('sign', 288, 240)


# ---------------------------------------------------------------- the cover


def staged(build, at, rot=(0, 0, 0), size=1.0):
    """Build something with a function that thinks it is alone, drop the lamps it brought and put the rest where it belongs."""
    before = set(bpy.data.objects)
    build()
    mine = [o for o in bpy.data.objects if o not in before]
    keep = [o for o in mine if o.type != 'LIGHT']
    for o in [o for o in mine if o.type == 'LIGHT']:
        bpy.data.objects.remove(o)
    return group(keep, at, rot, size)


def cover(_):
    """Key art, 960 × 540: she has pressed it, and here it all comes."""
    reset(160)
    rng = random.Random(8)
    mood = MOODS['mine']
    surface(-7, 7, -4.5, 4.5, .03, lambda a, b: chiselled(a, b, 11, 1.15, 0.42), mood['rock'], 3.4, 0.85)
    # The blast: white heart, yellow and orange billows, soot at its edge.
    shells = ((34, 1.5, .62, '#ffe9a0', 1.5), (60, 2.3, .66, '#ffb014', 1.0), (70, 3.0, .7, '#ff6a08', .8), (60, 3.7, .74, '#b8260a', .5), (34, 4.4, .72, '#3a1a10', 0))
    for k, (count, reach, size, tone, glow) in enumerate(shells):
        m = mat(tone, .9, emit=glow, bump=.8, scale=3, tint='#5c1206' if k in (2, 3) else None, tint_scale=1.6)
        for _ in range(count):
            a, d = rng.random() * 2 * math.pi, reach * rng.uniform(.72, 1)
            ball(size * rng.uniform(.6, 1.15), m, 24, at=(1.75 + math.cos(a) * d * 1.05, 1.5 + k * .28 + rng.uniform(-.1, .2), -.1 + math.sin(a) * d * .82))
    staged(lambda: cinder(**POSES['jump']), (1.85, -.6, -.28), (0, -.08, 0), 1.62)
    staged(logo, (-2.5, -1.1, .04), (0, 0, .1), .98)
    finds = ((sym_ruby, (4.15, -1.0, -1.75), .8, (.2, .3, .1)), (sym_emerald, (4.2, -.4, 1.75), .62, (0, -.4, .2)), (sym_sapphire, (.12, -1.2, -2.15), .52, (0, .3, 0)), (sym_quartz, (-4.35, -.2, 2.15), .45, (0, -.5, 0)),
             (sym_dynamite, (.55, -.5, 2.0), .6, (0, -.5, 0)), (sym_coin, (3.15, -2.2, -2.25), .42, (.4, .2, .5)), (sym_coin, (-.35, -.7, 1.15), .3, (.2, 0, -.7)), (sym_coin, (-4.45, -.8, -2.2), .5, (.3, .2, .6)))
    for build, at, size, rot in finds:
        staged(build, at, rot, size)
    for i in range(38):
        a, d = rng.uniform(-1.9, 1.9), rng.uniform(2.6, 5.0)
        chunk(rng.uniform(.08, .3), mat('#b97a4e', .85, tint='#8a5234', bump=.7, scale=5), 300 + i, at=(1.6 + math.cos(a) * d * 1.1, rng.uniform(-1.6, .8), math.sin(a) * d * .72), rot=(i, i * 2, i * .7))
    world((.4, .24, .16), .5)
    lamp((1.8, .9, .2), 420, (1, .6, .24), .8)
    light((-4, -8, 5), (-1, 0, 0), 700, 3.5, (1, .93, .84))
    light((6, -7, -1), (1.5, 0, 0), 420, 3, (1, .72, .5))
    light((-6, -4, -3), (-2, 0, 0), 160, 3, (.5, .6, 1))
    camera(10.4, 5.85, 16, (.0, .0))
    path = shoot('cover', 1920, 1080)
    small = os.path.join(TMP, 'cover-960.png')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', path, '-vf', 'scale=960:540:flags=lanczos,format=rgb24', small], check=True)
    if not QUICK:
        subprocess.run(['cwebp', '-quiet', '-q', '84', '-m', '6', '-sharp_yuv', small, '-o', os.path.join(ROOT, 'public', 'images', 'games', 'fireinthehole.webp')], check=True)


# ---------------------------------------------------------------- packing


def pixels(name):
    img = bpy.data.images.load(os.path.join(TMP, name + '.png'), check_existing=False)
    w, h = img.size
    a = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(a)
    bpy.data.images.remove(img)
    return a.reshape(h, w, 4)[::-1]


def write_png(a, path):
    h, w = a.shape[:2]
    rows = (np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)
    raw = b''.join(b'\0' + rows[y].tobytes() for y in range(h))
    part = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d))
    open(path, 'wb').write(b'\x89PNG\r\n\x1a\n' + part(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 6, 0, 0, 0)) + part(b'IDAT', zlib.compress(raw, 6)) + part(b'IEND', b''))


def publish(a, name, quality, alpha_q=88):
    path = os.path.join(TMP, f'out-{name}.png')
    write_png(a, path)
    target = os.path.join(OUT, name + '.webp')
    subprocess.run(['cwebp', '-quiet', '-q', str(quality), '-alpha_q', str(alpha_q), '-m', '6', '-sharp_yuv', path, '-o', target], check=True)
    print(f'[fith] {name}.webp {a.shape[1]}×{a.shape[0]} {os.path.getsize(target) // 1024} KB')


SHEETS = {
    'symbols': [f'sym-{n}' for n in SYMBOLS] + [f'rock-{i}' for i in range(6)] + [f'shard-{i}' for i in range(3)] + ['box', 'plunger', 'sign'] + [f'glyph-{i}' for i in range(len(GLYPHS))],
    'cinder': [f'bird-{n}' for n in POSES],
    'letters': ['logo'] + [f'title-{n}' for n in TITLES]
}


def pack(_):
    """Trim, pack on shelves, write WebP and the atlas the client reads."""
    atlas = {'glyphs': json.load(open(os.path.join(TMP, 'glyphs.json')))}
    for name, items in SHEETS.items():
        cut_out = []
        for item in items:
            a = pixels(item)
            ys, xs = np.where(a[..., 3] > 0.012)
            x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
            cut_out.append((item, a[y0:y1, x0:x1], int(x0), int(y0), a.shape[1], a.shape[0]))
        cut_out.sort(key=lambda c: -c[1].shape[0])
        width = max(1024 if name != 'letters' else 1040, max(c[1].shape[1] for c in cut_out) + 4)
        x = y = shelf = 2
        frames = {}
        for item, a, tx, ty, fw, fh in cut_out:
            h, w = a.shape[:2]
            if x + w + 2 > width:
                x, y, shelf = 2, y + shelf + 3, 0
            frames[item] = [x, y, w, h, tx, ty, fw, fh]
            shelf = max(shelf, h)
            x += w + 3
        sheet = np.zeros((y + shelf + 2, width, 4), dtype=np.float32)
        for item, a, *_ in cut_out:
            fx, fy, w, h = frames[item][:4]
            sheet[fy:fy + h, fx:fx + w] = a
        publish(sheet, name, 90)
        atlas[name] = frames
    for kind in MOODS:
        for size, (sw, sh, cz, ppu) in {'wide': (17.2, 8.9, -2.75, 134), 'tall': (8.4, 13.2, -3.0, 120)}.items():
            opened, closed = pixels(f'{kind}-{size}'), pixels(f'{kind}-{size}-closed')
            opened[..., 3] = closed[..., 3] = 1
            publish(opened, f'{kind}-{size}', 84)
            h, w = opened.shape[:2]
            px = lambda u: round(w / 2 + u * ppu)
            pz = lambda u: round(h / 2 - (u - cz) * ppu)
            x0, x1, y0, y1 = px(-3.06), px(3.06), pz(-3 * CH + .2), pz(-SHAFT_H - .06)
            part = closed[y0:y1, x0:x1].copy()
            differs = np.abs(part - opened[y0:y1, x0:x1]).sum(-1)
            solid = np.clip(np.maximum.accumulate((differs - 0.09) / 0.12, axis=0), 0, 1)
            solid[round(.4 * ppu):] = 1
            part[..., 3] = solid
            publish(part, f'{kind}-{size}-rock', 86)
            atlas.setdefault('rock', {})[f'{kind}-{size}'] = [x0, y0, x1 - x0, y1 - y0]
    for name, q in (('deck', 84), ('well', 84), ('knob', 86), ('spin', 88), ('pill', 86)):
        publish(pixels(f'ui-{name}'), name, q)
    json.dump(atlas, open(os.path.join(ROOT, 'app', 'utils', 'slots', 'fireinthehole-atlas.json'), 'w'), separators=(',', ':'), ensure_ascii=False)

JOBS = {'scene': scene, 'sym': sym, 'rocks': rocks, 'bird': bird, 'detonator': detonator, 'letters': letters, 'glyphs': glyphs, 'ui': ui, 'cover': cover, 'pack': pack}

if __name__ == '__main__':
    for arg in ARGS:
        job, _, which = arg.partition(':')
        if job in JOBS:
            JOBS[job](which.split(',') if which else None)
