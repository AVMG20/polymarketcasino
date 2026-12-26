"""
Supernova 7s: the machine, its room and its symbols.

    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup \
        -P art/blender/slots/nova7s.py -- [--draft] [--out DIR] piece…

Pieces: symbols machine wheel tunnel lever jaw logo sign glass deck buttons coin cover (default: all).

One Blender unit is 100 world units of the client's stage (app/utils/slots/nova7s-geometry.ts):
x runs right, z up, the camera looks along +y at the reel window's centre (0, 0, 0). Lights that
the game switches (bulbs, neon) are rendered on their own and saved as what they add to the picture,
so the client puts them on top with additive blending and any brightness.
"""
import bpy, math, os, random, sys
import numpy as np
import OpenImageIO as oiio
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..'))
FONTS = os.path.join(ROOT, 'node_modules', '@fontsource')
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
DRAFT = '--draft' in ARGS
OUT = ARGS[ARGS.index('--out') + 1] if '--out' in ARGS else os.path.join(ROOT, 'public', 'slots', 'nova7s')
TMP = os.environ.get('TMPDIR', '/tmp')

RED = '#b80d1c'
OXBLOOD = '#4a0508'
IVORY = '#f7e6c2'
AMBER = '#ff9d2e'
INK = '#0d0709'


# ── scene ────────────────────────────────────────────────────────────────

def linear(h):
    h = h.lstrip('#')
    v = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in v)


def reset(samples=96):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    _mats.clear()
    _groups.clear()
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    try:
        prefs = bpy.context.preferences.addons['cycles'].preferences
        prefs.compute_device_type = 'METAL'
        prefs.get_devices()
        for d in prefs.devices:
            d.use = d.type != 'CPU'
        sc.cycles.device = 'GPU'
    except Exception:
        pass
    sc.cycles.samples = 24 if DRAFT else samples
    sc.cycles.use_denoising = True
    sc.cycles.max_bounces = 8
    sc.cycles.sample_clamp_indirect = 6
    sc.render.film_transparent = True
    sc.render.use_persistent_data = True
    w = bpy.data.worlds.new('w')
    sc.world = w
    w.use_nodes = True
    world(0.02, (1, 0.7, 0.5))


def sky(top=1.0, side=0.12, floor=0.2, warm=1.0):
    """What chrome wants to see: a warm bright ceiling, a dark red horizon, a dim amber floor."""
    nt = bpy.context.scene.world.node_tree
    bg = next(n for n in nt.nodes if n.type == 'BACKGROUND')
    coord, split, ramp = nt.nodes.new('ShaderNodeTexCoord'), nt.nodes.new('ShaderNodeSeparateXYZ'), nt.nodes.new('ShaderNodeValToRGB')
    half = nt.nodes.new('ShaderNodeMapRange')
    half.inputs['From Min'].default_value = -1
    nt.links.new(coord.outputs['Generated'], split.inputs[0])
    nt.links.new(split.outputs['Z'], half.inputs['Value'])
    nt.links.new(half.outputs[0], ramp.inputs[0])
    nt.links.new(ramp.outputs[0], bg.inputs[0])
    stops = [(0.0, (0.5 * floor, 0.26 * floor, 0.12 * floor)), (0.4, (floor, 0.4 * floor, 0.16 * floor)), (0.485, (side * 0.5, side * 0.05, side * 0.04)),
             (0.56, (side, side * 0.14, side * 0.1)), (0.66, (top * 0.45, top * 0.2, top * 0.12)), (0.76, (top, top * 0.82, top * 0.6)), (1.0, (top * 0.5, top * 0.4, top * 0.3))]
    if warm < 1:
        stops = [(at, tuple(v + (max(c) * (0.94 if i else 1) - v) * (1 - warm) for i, v in enumerate(c))) for at, c in stops]
    while len(ramp.color_ramp.elements) < len(stops):
        ramp.color_ramp.elements.new(0.5)
    for e, (at, c) in zip(ramp.color_ramp.elements, stops):
        e.position, e.color = at, (*c, 1)
    bg.inputs[1].default_value = 1


def world(strength, color=(1, 1, 1)):
    bg = next(n for n in bpy.context.scene.world.node_tree.nodes if n.type == 'BACKGROUND')
    bg.inputs[0].default_value = (*color, 1)
    bg.inputs[1].default_value = strength


_mats = {}
_groups = {}


def mat(color, rough=0.4, metal=0.0, coat=0.0, emit=0.0, alpha=1.0, trans=0.0, name=None, bump=0.0, scale=40, glow=None):
    key = (color, rough, metal, coat, emit, alpha, trans, name, bump, scale, glow)
    if key in _mats:
        return _mats[key]
    m = bpy.data.materials.new(name or 'm')
    m.use_nodes = True
    nt = m.node_tree
    b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = (*linear(color), 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    b.inputs['Coat Weight'].default_value = coat
    b.inputs['Coat Roughness'].default_value = 0.03
    b.inputs['Alpha'].default_value = alpha
    b.inputs['Transmission Weight'].default_value = trans
    if emit:
        b.inputs['Emission Color'].default_value = (*linear(glow or color), 1)
        b.inputs['Emission Strength'].default_value = emit
    if bump:
        noise = nt.nodes.new('ShaderNodeTexNoise')
        noise.inputs['Scale'].default_value = scale
        bp = nt.nodes.new('ShaderNodeBump')
        bp.inputs['Strength'].default_value = bump
        bp.inputs['Distance'].default_value = 0.02
        nt.links.new(noise.outputs[0], bp.inputs['Height'])
        nt.links.new(bp.outputs[0], b.inputs['Normal'])
    _mats[key] = m
    return m


def chrome(): return mat('#e9ecf2', 0.07, 1.0)
def satin(): return mat('#c9ccd4', 0.28, 1.0)
def gold(): return mat('#ffb63c', 0.13, 1.0)
def gilt(): return mat('#ffab24', 0.36, 0.45, 0.6)
def lacquer(c=RED): return mat(c, 0.28, 0.0, 1.0)
def black(): return mat(INK, 0.12, 0.0, 1.0)
def enamel(c): return mat(c, 0.32, 0.0, 0.8)


def group(o, name):
    """Give an object to a light group the client switches: it only glows in that group's own render."""
    _groups.setdefault(name, []).append(o)
    return o


def finish(o, m=None, smooth=True):
    if m:
        o.data.materials.clear()
        o.data.materials.append(m)
    if smooth and o.type == 'MESH':
        for p in o.data.polygons:
            p.use_smooth = True
    return o


def link(o):
    bpy.context.scene.collection.objects.link(o)
    return o


# ── shapes ───────────────────────────────────────────────────────────────

def rrect(w, h, r, cx=0, cz=0, n=14):
    """A rounded rectangle's outline, counter-clockwise."""
    r = min(r, w / 2, h / 2)
    pts = []
    for (sx, sz, a0) in ((1, -1, -90), (1, 1, 0), (-1, 1, 90), (-1, -1, 180)):
        for i in range(n + 1):
            a = math.radians(a0 + 90 * i / n)
            pts.append((cx + sx * (w / 2 - r) + r * math.cos(a), cz + sz * (h / 2 - r) + r * math.sin(a)))
    return pts


def superellipse(w, h, p=3.2, cx=0, cz=0, n=160):
    pts = []
    for i in range(n):
        a = i / n * math.tau
        c, s = math.cos(a), math.sin(a)
        pts.append((cx + math.copysign(abs(c) ** (2 / p), c) * w / 2, cz + math.copysign(abs(s) ** (2 / p), s) * h / 2))
    return pts


def circle(r, cx=0, cz=0, n=128):
    return [(cx + r * math.cos(i / n * math.tau), cz + r * math.sin(i / n * math.tau)) for i in range(n)]


def curve(loops, y, bezier=False):
    """A filled 2D curve standing upright at depth y; the first loop is the outline, the rest are holes."""
    cu = bpy.data.curves.new('c', 'CURVE')
    cu.dimensions = '2D'
    cu.fill_mode = 'BOTH'
    cu.resolution_u = 24
    for loop in loops:
        if bezier:
            s = cu.splines.new('BEZIER')
            s.bezier_points.add(len(loop) - 1)
            for p, (co, hl, hr) in zip(s.bezier_points, loop):
                p.handle_left_type = p.handle_right_type = 'FREE'
                p.co, p.handle_left, p.handle_right = (*co, 0), (*hl, 0), (*hr, 0)
        else:
            s = cu.splines.new('POLY')
            s.points.add(len(loop) - 1)
            for p, q in zip(s.points, loop):
                p.co = (*q, 0, 1)
        s.use_cyclic_u = True
    o = link(bpy.data.objects.new('c', cu))
    o.rotation_euler.x = math.radians(90)
    o.location.y = y
    return o


def plate(loops, front, depth, m, bevel=0.04, offset=0.0, bezier=False, res=5):
    """A bevelled plate whose face is at y = front (smaller is nearer the viewer), `depth` thick."""
    o = curve(loops, front + depth / 2, bezier)
    o.data.extrude = max(0.0005, depth / 2 - bevel)
    o.data.bevel_depth = bevel
    o.data.bevel_resolution = res
    o.data.offset = offset - bevel
    o.data.materials.append(m)
    return o


def tube(points, r, y, m, cyclic=True, res=10):
    """A round bar along (x, z) points at depth y (or (x, y, z) points)."""
    cu = bpy.data.curves.new('t', 'CURVE')
    cu.dimensions = '3D'
    cu.bevel_depth = r
    cu.bevel_resolution = res
    cu.use_fill_caps = True
    s = cu.splines.new('POLY')
    s.points.add(len(points) - 1)
    for p, q in zip(s.points, points):
        p.co = (*(q if len(q) == 3 else (q[0], y, q[1])), 1)
    s.use_cyclic_u = cyclic
    o = link(bpy.data.objects.new('t', cu))
    cu.materials.append(m)
    return o


def cyl(x, z, r, front, depth, m, bevel=0.03, verts=128):
    """A disc or drum facing the viewer."""
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=depth, vertices=verts, location=(x, front + depth / 2, z), rotation=(math.radians(90), 0, 0))
    o = bpy.context.object
    b = o.modifiers.new('b', 'BEVEL')
    b.width = bevel
    b.segments = 5
    b.limit_method = 'ANGLE'
    return finish(o, m)


def ball(x, y, z, r, m, squash=(1, 1, 1)):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, segments=64, ring_count=40, location=(x, y, z))
    o = bpy.context.object
    o.scale = squash
    return finish(o, m)


def lathe(profile, m, at=(0, 0, 0), axis='z', steps=128):
    """Spin (radius, height) round an axis: z upright, y facing the viewer (height runs away from them)."""
    verts, faces, n = [], [], len(profile)
    for i in range(steps):
        a = i / steps * math.tau
        for r, h in profile:
            x, z = r * math.cos(a), r * math.sin(a)
            verts.append((x, h, z) if axis == 'y' else (x, z, h))
    for i in range(steps):
        j = (i + 1) % steps
        for k in range(n - 1):
            f = (i * n + k, j * n + k, j * n + k + 1, i * n + k + 1)
            faces.append(f if axis != 'y' else f[::-1])
    me = bpy.data.meshes.new('l')
    me.from_pydata(verts, [], faces)
    me.validate()
    o = link(bpy.data.objects.new('l', me))
    o.location = at
    return finish(o, m)


def font(family, weight=400):
    return bpy.data.fonts.load(os.path.join(FONTS, family, 'files', f'{family}-latin-{weight}-normal.woff2'), check_existing=True)


def text(body, x, z, size, front, depth, m, family='alfa-slab-one', weight=400, bevel=0.012, offset=0.0, width=None, spacing=1.0, tilt=0.0, shear=0.0):
    cu = bpy.data.curves.new('x', 'FONT')
    cu.body = body
    cu.font = font(family, weight)
    cu.size = size
    cu.align_x = 'CENTER'
    cu.extrude = max(0.0005, depth / 2 - bevel)
    cu.bevel_depth = bevel
    cu.bevel_resolution = 4
    cu.offset = offset - bevel
    cu.space_character = spacing
    cu.shear = shear
    cu.resolution_u = 16
    cu.materials.append(m)
    o = link(bpy.data.objects.new('x', cu))
    bpy.context.view_layer.update()
    box = [Vector(c) for c in o.bound_box]
    x0, x1 = min(c.x for c in box), max(c.x for c in box)
    y0, y1 = min(c.y for c in box), max(c.y for c in box)
    k = 1 if width is None else width / (x1 - x0)
    o.scale = (k, 1 if width is None else min(1, k) if k < 1 else 1, 1)
    sy = o.scale.y
    o.rotation_euler = (math.radians(90), math.radians(-tilt), 0)
    ca, sa = math.cos(math.radians(tilt)), math.sin(math.radians(tilt))
    dx, dz = -(x0 + x1) / 2 * k, -(y0 + y1) / 2 * sy
    o.location = (x + dx * ca - dz * sa, front + depth / 2, z + dx * sa + dz * ca)
    return o


def seven(x, z, h, front, depth, m, bevel=0.03, offset=0.0):
    """The casino's own 7: a waving flag on a curved leg."""
    def b(co, l, r): return (co, (co[0] + l[0], co[1] + l[1]), (co[0] + r[0], co[1] + r[1]))
    loop = [
        b((-0.40, 0.50), (0, 0), (0.03, -0.03)),
        b((-0.27, 0.45), (-0.05, 0.0), (0.12, 0.0)),
        b((0.10, 0.40), (-0.10, 0.0), (0.08, 0.0)),
        b((0.33, 0.50), (-0.10, -0.02), (0, 0)),
        b((0.42, 0.50), (0, 0), (0, 0)),
        b((0.42, 0.34), (0, 0.04), (-0.03, -0.14)),
        b((0.16, -0.06), (0.10, 0.12), (-0.10, -0.12)),
        b((0.08, -0.50), (0.0, 0.18), (0, 0)),
        b((-0.27, -0.50), (0, 0), (0.0, 0.22)),
        b((0.14, 0.13), (-0.16, -0.14), (-0.05, 0.0)),
        b((-0.05, 0.14), (0.07, 0.0), (-0.10, 0.0)),
        b((-0.27, 0.12), (0.06, 0.02), (-0.03, -0.01)),
        b((-0.33, 0.03), (0.02, 0.04), (0, 0)),
        b((-0.42, 0.03), (0, 0), (0, 0))
    ]
    pts = []
    for (p0, _, h0), (p1, h1, _) in zip(loop, loop[1:] + loop[:1]):
        straight_run = h0 == p0 and h1 == p1
        for i in range(1 if straight_run else 16):
            t = i / 16
            q = tuple((1 - t) ** 3 * p0[k] + 3 * (1 - t) ** 2 * t * h0[k] + 3 * (1 - t) * t * t * h1[k] + t ** 3 * p1[k] for k in (0, 1))
            if not pts or math.dist(q, pts[-1]) > 0.012:
                pts.append(q)
    return plate([[(x + u * h, z + v * h) for u, v in pts][::-1]], front, depth, m, bevel, offset)


def star_points(n, r1, r2, cx=0, cz=0, turn=0.0):
    pts = []
    for i in range(n * 2):
        a = math.pi / 2 + turn + i / (n * 2) * math.tau
        r = (r1(i // 2) if callable(r1) else r1) if i % 2 == 0 else r2
        pts.append((cx + r * math.cos(a), cz + r * math.sin(a)))
    return pts


# ── light and film ───────────────────────────────────────────────────────

def softbox(loc, aim, size, energy, color=(1, 1, 1), spread=180):
    l = bpy.data.lights.new('l', 'AREA')
    l.shape = 'RECTANGLE'
    l.size, l.size_y = size
    l.energy = energy
    l.color = color
    l.spread = math.radians(spread)
    o = link(bpy.data.objects.new('l', l))
    o.location = loc
    o.rotation_euler = (Vector(aim) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    return o


def ortho(w, h, cx=0, cz=0, scale=2.0):
    """A flat front camera over w × h units; `scale` px per world unit."""
    cam = bpy.data.cameras.new('cam')
    cam.type = 'ORTHO'
    cam.ortho_scale = max(w, h)
    cam.clip_end = 200
    return _camera(cam, (cx, -40, cz), w, h, scale)


def lens(w, h, cx, cz, eye, distance, scale=2.0):
    """A perspective camera at (0, -distance, eye) that frames w × h units at y = 0 round (cx, cz)."""
    cam = bpy.data.cameras.new('cam')
    cam.sensor_fit = 'HORIZONTAL' if w >= h else 'VERTICAL'
    big = max(w, h)
    cam.sensor_width = cam.sensor_height = 36
    cam.lens = 36 * distance / big
    cam.shift_x = cx / big
    cam.shift_y = (cz - eye) / big
    cam.clip_end = 300
    return _camera(cam, (0, -distance, eye), w, h, scale)


def _camera(cam, loc, w, h, scale):
    sc = bpy.context.scene
    o = link(bpy.data.objects.new('cam', cam))
    o.location = loc
    o.rotation_euler = (math.radians(90), 0, 0)
    sc.camera = o
    k = 100 * scale * (0.5 if DRAFT else 1)
    sc.render.resolution_x = round(w * k)
    sc.render.resolution_y = round(h * k)
    return o


def shoot(path=None):
    """Render to linear RGBA (premultiplied), rows from the top."""
    sc = bpy.context.scene
    path = path or os.path.join(TMP, f'nova7s-{os.getpid()}.exr')
    sc.render.image_settings.file_format = 'OPEN_EXR'
    sc.render.image_settings.color_mode = 'RGBA'
    sc.render.image_settings.color_depth = '32'
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    image = oiio.ImageInput.open(path)
    px = image.read_image(oiio.FLOAT)
    image.close()
    os.remove(path)
    return np.nan_to_num(px[:, :, :4])


def only(name):
    """Switch one light group on (None = the house lights) and everything else off."""
    grouped = {o for objects in _groups.values() for o in objects}
    for o in bpy.data.objects:
        if o.type == 'LIGHT' and o not in grouped:
            o.hide_render = name is not None
    for g, objects in _groups.items():
        for o in objects:
            if o.type == 'LIGHT':
                o.hide_render = g != name
            else:
                for slot in o.material_slots:
                    b = next((n for n in slot.material.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
                    if b:
                        slot.material['power'] = slot.material.get('power', b.inputs['Emission Strength'].default_value)
                        b.inputs['Emission Strength'].default_value = slot.material['power'] if g == name else 0
    bg = next(n for n in bpy.context.scene.world.node_tree.nodes if n.type == 'BACKGROUND')
    w = bpy.context.scene.world
    w['power'] = w.get('power', bg.inputs[1].default_value)
    bg.inputs[1].default_value = w['power'] if name is None else 0


def film(rgb, exposure=1.0):
    """A filmic curve (the ACES fit), linear in, display out."""
    x = np.maximum(rgb, 0) * exposure * 0.8
    y = np.clip((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0, 1)
    return np.where(y <= 0.0031308, y * 12.92, 1.055 * np.power(np.maximum(y, 1e-9), 1 / 2.4) - 0.055)


def blur(a, sigma):
    """A Gaussian blur by FFT-free box passes, on height × width × channels."""
    out = a.astype(np.float32)
    r = max(1, int(round(sigma * 1.0)))
    for _ in range(3):
        for axis in (0, 1):
            pad = [(0, 0)] * out.ndim
            pad[axis] = (r + 1, r)
            c = np.cumsum(np.pad(out, pad, mode='constant'), axis=axis, dtype=np.float64)
            n = out.shape[axis]
            hi = np.take(c, np.arange(2 * r + 1, 2 * r + 1 + n), axis=axis)
            lo = np.take(c, np.arange(0, n), axis=axis)
            out = ((hi - lo) / (2 * r + 1)).astype(np.float32)
    return out


def bloom(rgb, amount=0.35, scale=1.0):
    """Lens glare: bright light bleeding out, tight and wide."""
    k = scale * (0.5 if DRAFT else 1)
    hot = np.maximum(rgb - 0.6, 0)
    return rgb + amount * (0.5 * blur(hot, 6 * k) + 0.32 * blur(hot, 22 * k) + 0.18 * blur(hot, 70 * k))


def shrink(a, by):
    h, w = a.shape[0] // by * by, a.shape[1] // by * by
    return a[:h, :w].reshape(h // by, by, w // by, by, -1).mean(axis=(1, 3))


def save(name, rgb, alpha=None, quality=86):
    """Write display RGB (straight alpha) as WebP."""
    px = np.clip(rgb, 0, 1)
    if alpha is not None:
        px = np.concatenate([px, np.clip(alpha, 0, 1)[..., None] if alpha.ndim == 2 else np.clip(alpha, 0, 1)], axis=2)
    px = (px * 255 + 0.5).astype(np.uint8)
    h, w, c = px.shape
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, f'{name}.webp')
    image = bpy.data.images.new('out', w, h, alpha=c == 4)
    flat = np.ones((h, w, 4), np.float32)
    flat[:, :, :c] = px[::-1].astype(np.float32) / 255
    image.alpha_mode = 'STRAIGHT'
    image.pixels.foreach_set(flat.ravel())
    image.file_format = 'WEBP'
    image.save(filepath=path, quality=quality)
    bpy.data.images.remove(image)
    print(f'[nova7s] {name}.webp {w}×{h} {os.path.getsize(path) // 1024} KB')


def straight(px, exposure=1.0):
    """Premultiplied linear → display RGB and alpha."""
    a = np.clip(px[:, :, 3:4], 0, 1)
    rgb = px[:, :, :3] / np.maximum(a, 1e-3)
    return film(rgb, exposure), a


# ── symbols ──────────────────────────────────────────────────────────────

SYMBOLS = ['cherry', 'bar1', 'bar2', 'bar3', 'bell', 'seven', 'blaze', 'nova2', 'nova3', 'nova5', 'nova10', 'bonus']
CELL = (2.2, 1.65)


def symbol_lights():
    """Lights stay off the camera's axis: a flat face mirrors that axis, and only its bevels should flare."""
    sky(0.7, 0.42, 0.3, 0.12)
    softbox((-3.6, -4.2, 4.6), (0, 0, 0), (2.4, 2.4), 420, (1, 0.95, 0.88))
    softbox((4.2, -2.6, 1.6), (0, 0, 0), (0.6, 5), 110, (1, 0.78, 0.55))
    softbox((0, -2.2, -4), (0, 0, 0), (5, 0.6), 55, (1, 0.55, 0.36))
    softbox((0, -3.4, 5), (0, 0, 0), (6, 0.5), 160)


def bar_plaque(z, w, h, face, ink):
    plate([rrect(w, h, h * 0.36, 0, z)], -0.16, 0.2, chrome(), 0.06)
    plate([rrect(w - 0.12, h - 0.12, h * 0.3, 0, z)], -0.2, 0.1, enamel(face), 0.025)
    text('BAR', 0, z, h * 0.86, -0.255, 0.1, ink, bevel=0.012, width=w * 0.7, spacing=1.06)


def symbol(name):
    if name == 'cherry':
        stem = mat('#4f6b1f', 0.45, coat=0.4)
        for x0, z0, bend in ((-0.42, -0.3, -0.1), (0.4, -0.42, 0.14)):
            pts = []
            for i in range(25):
                t = i / 24
                pts.append((x0 * (1 - t) ** 1.6 + 0.12 * t + bend * math.sin(t * math.pi), -0.1 - 0.1 * t, z0 + 0.3 + (0.66 - z0 - 0.3) * t))
            tube(pts, 0.032, 0, stem, cyclic=False)
        ball(-0.42, -0.2, -0.3, 0.4, mat('#c4060f', 0.12, coat=1))
        ball(0.4, -0.26, -0.4, 0.4, mat('#c4060f', 0.12, coat=1))
        for a, k in ((22, 1.0), (158, 0.72)):
            leaf = []
            for i in range(41):
                t = i / 40 * 2
                u = t if t <= 1 else 2 - t
                v = math.sin(u * math.pi) ** 0.8 * 0.17 * (1 if t <= 1 else -1)
                ca, sa = math.cos(math.radians(a)), math.sin(math.radians(a))
                leaf.append((0.12 + (u * 0.72 * ca - v * sa) * k, 0.62 + (u * 0.72 * sa + v * ca) * k * 0.55))
            plate([leaf[:-1]], -0.3, 0.1, mat('#5d8f24', 0.3, coat=0.8), 0.04)
    elif name == 'bar1':
        bar_plaque(0, 1.86, 0.66, INK, mat(IVORY, 0.3, coat=0.6))
    elif name == 'bar2':
        for z in (0.35, -0.35):
            bar_plaque(z, 1.8, 0.6, '#8f0a16', mat(IVORY, 0.3, coat=0.6))
    elif name == 'bar3':
        for z in (0.5, 0, -0.5):
            bar_plaque(z, 1.78, 0.47, '#f0930f', mat(INK, 0.3, coat=0.6))
    elif name == 'bell':
        g = gold()
        before = set(bpy.data.objects)
        lathe([(0.0, 0.66), (0.13, 0.65), (0.2, 0.58), (0.28, 0.5), (0.36, 0.3), (0.41, 0.05), (0.47, -0.2), (0.6, -0.4), (0.72, -0.5), (0.74, -0.56), (0.7, -0.6), (0.6, -0.58), (0.3, -0.5), (0, -0.5)], g, (0, -0.2, 0.02))
        lathe([(0.415, 0.0), (0.44, 0.0), (0.455, -0.05), (0.475, -0.12), (0.48, -0.16), (0.455, -0.17)], lacquer(RED), (0, -0.2, 0.08))
        ball(0, -0.3, -0.6, 0.15, g)
        tube([(0.13 * math.cos(a), -0.2, 0.74 + 0.1 * math.sin(a)) for a in [i / 40 * math.tau for i in range(40)]], 0.045, 0, g)
        for o in set(bpy.data.objects) - before:
            o.location *= 0.9
            o.scale *= 0.9
    elif name == 'seven':
        seven(0, 0, 1.3, -0.1, 0.2, gold(), 0.05, offset=0.07)
        seven(0, 0, 1.3, -0.2, 0.2, mat('#d00a18', 0.16, coat=1), 0.055)
    elif name == 'blaze':
        random.seed(4)
        def flames(k, y, m):
            pts = []
            tips = [(-0.82, 0.02), (-0.74, 0.44), (-0.5, 0.36), (-0.36, 0.74), (-0.12, 0.5), (0.1, 0.8), (0.3, 0.5), (0.55, 0.74), (0.62, 0.36), (0.86, 0.36), (0.78, -0.1), (0.9, -0.3), (0.62, -0.56), (0.2, -0.74), (-0.3, -0.74), (-0.66, -0.56), (-0.9, -0.28)]
            n = len(tips)
            loop = []
            for i, (x, z) in enumerate(tips):
                p, q = tips[i - 1], tips[(i + 1) % n]
                tx, tz = (q[0] - p[0]) * 0.17, (q[1] - p[1]) * 0.17
                loop.append(((x * k, z * k), ((x - tx) * k, (z - tz) * k), ((x + tx) * k, (z + tz) * k)))
            loop = [(a, c, b) for a, b, c in loop[::-1]]
            plate([loop], y, 0.1, m, 0.045, bezier=True)
        flames(1.0, 0.06, mat('#c4160c', 0.25, coat=1))
        flames(0.84, -0.02, mat('#ff7a12', 0.25, coat=1, emit=0.35, glow='#ff5a00'))
        flames(0.66, -0.1, mat('#ffc83a', 0.25, coat=1, emit=0.5, glow='#ff9d1e'))
        seven(0, 0.02, 1.26, -0.22, 0.2, chrome(), 0.05, offset=0.06)
        seven(0, 0.02, 1.26, -0.32, 0.2, mat('#d00a18', 0.14, coat=1), 0.055)
    elif name.startswith('nova'):
        n = name[4:]
        plate([star_points(8, lambda i: [0.8, 0.66, 1.04, 0.66][i % 4], 0.36)], 0.02, 0.16, gilt(), 0.05)
        plate([star_points(8, lambda i: [0.8, 0.96, 0.96, 0.8][i % 4], 0.3, turn=math.pi / 8)], 0.1, 0.1, chrome(), 0.04)
        lathe([(0.0, -0.2), (0.5, -0.2), (0.56, -0.17), (0.6, -0.1), (0.6, 0.05)], chrome(), axis='y')
        core = {'2': '#c40d1c', '3': '#c40d1c', '5': '#c40d1c', '10': '#120a0c'}[n]
        lathe([(0.0, -0.27), (0.3, -0.262), (0.44, -0.235), (0.5, -0.2)], mat(core, 0.15, coat=1), axis='y')
        text(f'×{n}', 0, 0, 0.62, -0.36, 0.13, mat('#fff3d6', 0.25, coat=1, emit=0.25), 'lilita-one', bevel=0.02, width=0.72 if n != '10' else 0.84)
    elif name == 'bonus':
        lathe([(0.55, 0.0), (0.58, -0.1), (0.66, -0.14), (0.74, -0.1), (0.76, 0.0)], chrome(), axis='y')
        for r1, r2, k, y in ((0.57, 0.36, 12, -0.06), (0.36, 0.17, 8, -0.1)):
            for i in range(k):
                a0, a1 = i / k * math.tau, (i + 1) / k * math.tau
                arc = [(r1 * math.cos(a0 + (a1 - a0) * t / 8), r1 * math.sin(a0 + (a1 - a0) * t / 8)) for t in range(9)]
                back = [(r2 * math.cos(a1 - (a1 - a0) * t / 8), r2 * math.sin(a1 - (a1 - a0) * t / 8)) for t in range(9)]
                plate([arc + back], y, 0.08, enamel([RED, IVORY, INK, IVORY][i % 4] if k == 12 else ['#f0930f', INK][i % 2]), 0.012)
        ball(0, -0.12, 0, 0.17, gold())
        plate([rrect(2.0, 0.46, 0.16, 0, -0.38)], -0.3, 0.16, chrome(), 0.05)
        plate([rrect(1.9, 0.36, 0.12, 0, -0.38)], -0.34, 0.1, lacquer(RED), 0.025)
        text('BONUS', 0, -0.38, 0.33, -0.4, 0.09, mat(IVORY, 0.3, coat=0.6), bevel=0.012, width=1.56, spacing=1.04)


def edge(h, w, soft=0.07):
    """1 inside, fading to 0 at the border, so a shadow never ends in a line."""
    x = np.clip(np.minimum(np.arange(w), np.arange(w)[::-1]) / (w * soft), 0, 1)
    y = np.clip(np.minimum(np.arange(h), np.arange(h)[::-1]) / (h * soft), 0, 1)
    return (y * y * (3 - 2 * y))[:, None] * (x * x * (3 - 2 * x))[None]


def symbols(names=SYMBOLS):
    cells = {}
    for name in names:
        reset(128)
        symbol(name)
        symbol_lights()
        ortho(*CELL, scale=2.1)
        # A soft contact shadow on the strip.
        bpy.ops.mesh.primitive_plane_add(size=6, location=(0, 0.13, 0), rotation=(math.radians(90), 0, 0))
        bpy.context.object.is_shadow_catcher = True
        rgb, a = straight(shoot())
        a = np.clip((a - 0.22) / 0.78, 0, 1) * edge(a.shape[0], a.shape[1])[..., None]
        cells[name] = np.concatenate([rgb, a], axis=2)
    h, w = next(iter(cells.values())).shape[:2]
    atlas = np.zeros((h * 3, w * 4, 4), np.float32)
    for i, name in enumerate(SYMBOLS):
        if name in cells:
            atlas[i // 4 * h:(i // 4 + 1) * h, i % 4 * w:(i % 4 + 1) * w] = cells[name]
    save('symbols', atlas[:, :, :3], atlas[:, :, 3], 90)
    # The two features' icons in the buy dialog.
    for icon, name in (('buy-wheel', 'bonus'), ('buy-nova', 'nova10')):
        if name in cells:
            cell = shrink(cells[name], 2)
            save(icon, cell[:, :, :3], cell[:, :, 3], 88)


# ── the machine ──────────────────────────────────────────────────────────

#: Shared with app/utils/slots/nova7s-geometry.ts.
REEL_X = (-2.14, 0.0, 2.14)
WINDOW = (2.0, 4.1)
WHEEL_Z = 8.7
WHEEL_R = 3.75
FRAME = (-6.6, 6.6, -3.3, 15.0)
EYE = 3.6
DISTANCE = 36
REEL_BULBS = 34
WHEEL_BULBS = 40


def along(points, count):
    """`count` points spread evenly along a closed outline."""
    p = np.array(points + points[:1])
    seg = np.hypot(*(p[1:] - p[:-1]).T)
    at = np.concatenate([[0], np.cumsum(seg)])
    want = np.arange(count) / count * at[-1]
    return list(zip(np.interp(want, at, p[:, 0]), np.interp(want, at, p[:, 1])))


def bulb(x, z, front, name, r=0.085):
    """A pygmy bulb in a chrome cup; it glows in its light group."""
    lathe([(r * 1.65, 0.05), (r * 1.6, -0.02), (r * 1.3, -0.035), (r * 1.1, 0.0), (r * 0.6, 0.02)], chrome(), (x, front, z), 'y', 28)
    glow = group(ball(x, front - r * 0.25, z, r, None, (1, 1.15, 1)), name)
    finish(glow, mat('#ffe3b0', 0.15, coat=1, emit=17, glow='#ff9a3c', name=f'bulb {name}'))


def neon(points, r, y, name='neon', power=5, color='#ff7418'):
    o = tube(points, r, y, mat('#fff0d8', 0.3, emit=power, glow=color, name=f'neon {name} {power}'))
    return group(o, name)


def room_lights():
    """The tunnel round the machine as its lacquer and chrome see it: loops of light behind the camera."""
    sky(1.0, 0.16, 0.3)
    m = mat('#ffffff', 1, emit=5, glow='#ffd9a8', name='loop')
    for y in (-6, -16):
        o = tube(rrect(30, 24, 8, 0, 4), 0.5, y, m, res=3)
        o.visible_camera = False
    softbox((-9, -11, 17), (0, 0, 3), (5, 5), 2300, (1, 0.93, 0.84))
    softbox((10, -7, 6), (0, 0, 3), (1.2, 16), 600, (1, 0.72, 0.5))
    softbox((-11, 3, 5), (0, 0, 4), (1, 18), 1100, (1, 0.35, 0.2))
    softbox((11, 4, 8), (0, 0, 6), (1, 18), 900, (1, 0.35, 0.2))
    softbox((0, -9, -7), (0, 0, 0), (12, 1.5), 260, (1, 0.6, 0.4))


def body():
    windows = [rrect(*WINDOW, 0.2, x) for x in REEL_X]
    cabinet = superellipse(8.9, 5.9, 3.6)
    plate([cabinet], 0.0, 2.6, lacquer(), 0.5, res=12)
    hole = plate([rrect(6.86, 4.42, 0.4)], -1, 6, black(), 0.01)
    shell = next(o for o in bpy.data.objects if o is not hole)
    for o in (shell, hole):
        bpy.ops.object.select_all(action='DESELECT')
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.convert(target='MESH')
    cut = shell.modifiers.new('cut', 'BOOLEAN')
    cut.object = hole
    hole.hide_render = True
    tube(superellipse(9.02, 6.02, 3.6), 0.085, 1.0, chrome())
    # The bezel: one fat chrome ring round black glass.
    plate([rrect(7.72, 5.12, 0.95), rrect(6.84, 4.4, 0.42)], -0.42, 0.7, chrome(), 0.2, res=10)
    plate([rrect(6.95, 4.5, 0.4), *windows], -0.06, 0.55, black(), 0.03)
    for x in REEL_X:
        tube(rrect(WINDOW[0] + 0.03, WINDOW[1] + 0.03, 0.21, x), 0.035, -0.07, chrome())
    neon(rrect(8.02, 5.38, 1.1), 0.05, -0.03)
    ring = along(rrect(7.28, 4.76, 0.7), REEL_BULBS)
    for i, (x, z) in enumerate(ring):
        bulb(x, z, -0.42, 'a' if i % 2 else 'b')
    # The payline's pointers.
    for side in (-1, 1):
        x = side * 3.42
        plate([[(x, 0.2), (x - side * 0.3, 0), (x, -0.2)][::side]], -0.5, 0.3, mat('#ff2a1a', 0.2, coat=1, emit=0.6), 0.04)
    for x in (-1.07, 1.07):
        plate([[(x - 0.055, 0), (x, 0.11), (x + 0.055, 0), (x, -0.11)][::-1]], -0.12, 0.08, mat('#ff2a1a', 0.2, coat=1, emit=0.6), 0.012)


def crown():
    """The top box: a red ring with bulbs round the wheel, and a sputnik's worth of chrome spikes behind it."""
    z = WHEEL_Z
    lathe([(WHEEL_R - 0.05, 0.9), (WHEEL_R, -0.25), (WHEEL_R + 0.07, -0.33), (WHEEL_R + 0.15, -0.28), (WHEEL_R + 0.17, -0.18)], chrome(), (0, 0, z), 'y')
    pts = [(WHEEL_R + 0.16 + 0.42 * (1 - math.cos(a)), -0.12 - 0.42 * math.sin(a)) for a in [i / 24 * math.pi for i in range(25)]]
    lathe(pts + [(WHEEL_R + 1.0, 1.2)], lacquer(), (0, 0, z), 'y')
    lathe([(WHEEL_R + 0.98, 0.1), (WHEEL_R + 1.0, -0.06), (WHEEL_R + 1.08, -0.1), (WHEEL_R + 1.14, 0.0), (WHEEL_R + 1.14, 1.0)], chrome(), (0, 0, z), 'y')
    group(lathe([(WHEEL_R + 0.13 + 0.035 * math.cos(a), -0.32 + 0.035 * math.sin(a)) for a in [i / 12 * math.tau for i in range(13)]],
                mat('#fff0d8', 0.3, emit=5, glow='#ff7418', name='neon neon 5'), (0, 0, z), 'y'), 'neon')
    for i in range(WHEEL_BULBS):
        a = (i + 0.5) / WHEEL_BULBS * math.tau
        bulb((WHEEL_R + 0.58) * math.cos(a), z + (WHEEL_R + 0.58) * math.sin(a), -0.54, 'a' if i % 2 else 'b', 0.1)
    long = [1.75, 0.95, 1.35, 0.8, 1.6, 1.0]
    for i in range(29):
        a = math.radians(-24 + 228 * i / 28)
        r1 = WHEEL_R + 1.0
        r2 = r1 + long[min(i, 28 - i) % 6]
        c, s = math.cos(a), math.sin(a)
        tube([(r1 * c, 0.7, z + r1 * s), (r2 * c, 0.7, z + r2 * s)], 0.035, 0, chrome(), cyclic=False)
        if min(i, 28 - i) % 2 == 0:
            ball(r2 * c, 0.7, z + r2 * s, 0.12, gold())


def cutout(points, y):
    """Nothing behind this plate shows: the game draws the drums and the wheel there."""
    m = bpy.data.materials.new('holdout')
    m.use_nodes = True
    nt = m.node_tree
    out = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL')
    nt.links.new(nt.nodes.new('ShaderNodeHoldout').outputs[0], out.inputs[0])
    o = curve([points], y)
    o.data.materials.append(m)
    o.visible_shadow = o.visible_diffuse = o.visible_glossy = False
    return o


def neck():
    """Between the reels and the wheel: a lacquer yoke with chrome speed lines, where the name hangs."""
    left = [(-3.1, 2.4), (-2.5, 3.4), (-2.6, 4.6), (-3.2, 5.8)]
    outline = left + [(-x, z) for x, z in left[::-1]]
    plate([outline[::-1]], 0.35, 1.4, lacquer('#6d0610'), 0.12)
    for i in range(9):
        x = -2.0 + i * 0.5
        tube([(x, 0.3, 2.6), (x, 0.3, 5.6)], 0.05, 0, chrome(), cyclic=False)


def rail():
    """The rack the lever's carriage climbs."""
    x = 5.02
    tube([(x, 0.5, -3.2), (x, 0.5, 12.2)], 0.17, 0, chrome(), cyclic=False)
    ball(x, 0.5, 12.25, 0.26, gold())
    for i in range(88):
        plate([rrect(0.22, 0.07, 0.02, x - 0.18, -3.1 + i * 0.172)], 0.36, 0.26, satin(), 0.012, res=2)
    for z in (-1.6, 1.6, 6.4, 11.0):
        tube([(x, 0.55, z), (x - 1.1, 0.9, z)], 0.08, 0, satin(), cyclic=False)


def machine():
    reset(96)
    body()
    neck()
    crown()
    rail()
    cutout(rrect(6.7, 4.4, 0.3), 0.55)
    cutout(circle(WHEEL_R + 0.02, 0, WHEEL_Z), 0.25)
    room_lights()
    x0, x1, z0, z1 = FRAME
    lens(x1 - x0, z1 - z0, (x0 + x1) / 2, (z0 + z1) / 2, EYE, DISTANCE, 1.7)
    only(None)
    base = shoot()
    rgb, a = straight(base)
    save('machine', rgb, a, 84)
    flat = base[:, :, :3]
    for name in ('a', 'b', 'neon'):
        only(name)
        lit = shoot()[:, :, :3]
        light = film(flat + bloom(lit, 0.42, 1.7)) - film(flat)
        save(f'light-{name}', shrink(light, 2), quality=80)


# ── the wheel ────────────────────────────────────────────────────────────

#: The rings' wedges clockwise from the pointer: NOVA_WHEEL in shared/slots/nova7s/index.ts.
RINGS = (
    (4, 8, 'arrow', 5, 6, 'x2', 4, 7, 'arrow', 5, 4, 'nova', 6, 'arrow', 7, 'plus'),
    (10, 25, 'arrow', 15, 40, 'x2', 12, 20, 'arrow', 15, 30, 'plus'),
    (1000, 30, 75, 'x2', 25, 100, 40, 50)
)
#: Where each ring starts, as a share of its own radius (each is drawn as large as it gets).
RING_INNER = (0.70, 0.60, 0.42)
R = 4.0


def sector(r1, r2, a0, a1, gap=0.0, n=24):
    """A wedge between two radii; angles run clockwise from 12 o'clock."""
    def arc(r, b0, b1):
        g = gap / r
        return [(r * math.sin(b0 + g + (b1 - b0 - 2 * g) * i / n), r * math.cos(b0 + g + (b1 - b0 - 2 * g) * i / n)) for i in range(n + 1)]
    return (arc(r2, a0, a1) + arc(r1, a0, a1)[::-1])[::-1]


def around(o, angle):
    """Turn an object clockwise about the wheel's axis."""
    from mathutils import Matrix
    bpy.context.view_layer.update()
    o.matrix_world = Matrix.Rotation(angle, 4, 'Y') @ o.matrix_world
    return o


def ring_lights():
    """The same light from every side: a ring turns, its highlights must not."""
    world(0.3, (1, 0.92, 0.84))
    for i in range(10):
        a = i / 10 * math.tau
        softbox((7 * math.cos(a), -7, 7 * math.sin(a)), (0, 0, 0), (3.4, 1.2), 210, (1, 0.94, 0.86))


def ring(index):
    wedges, inner = RINGS[index], RING_INNER[index] * R
    count = len(wedges)
    step = math.tau / count
    ivory, ink = mat(IVORY, 0.3, coat=0.6), mat(INK, 0.3, coat=0.6)
    lathe([(inner - 0.02, 0.4), (inner - 0.02, -0.02), (inner + 0.03, -0.07), (inner + 0.08, -0.02), (inner + 0.08, 0.4)], chrome(), axis='y')
    lathe([(R - 0.17, 0.4), (R - 0.17, -0.04), (R - 0.1, -0.1), (R - 0.03, -0.04), (R - 0.01, 0.4)], chrome(), axis='y')
    lo, hi = inner + 0.07, R - 0.16
    mid, tall = (lo + hi) / 2, hi - lo
    small = min(1.0, count and 16 / count)
    shade = 0
    for i, wedge in enumerate(wedges):
        a = i * step
        special = isinstance(wedge, str)
        if not special:
            shade += 1
        best = not special and wedge == max(w for w in wedges if not isinstance(w, str))
        face = {'arrow': gilt(), 'x2': enamel(IVORY), 'plus': enamel(IVORY), 'nova': enamel('#ff8a14')}.get(wedge) or (gilt() if best else enamel(RED if shade % 2 else INK))
        plate([sector(lo, hi, a - step / 2, a + step / 2, 0.022)], 0.0, 0.16, face, 0.03)
        chord = 2 * mid * math.sin(step / 2)
        def put(body, z, size, m, width=None, family='alfa-slab-one'):
            around(text(body, 0, z, size, -0.09, 0.12, m, family, bevel=0.014, width=width), a)
        if wedge == 'arrow':
            for k in range(3):
                z = mid + (k - 1) * tall * 0.2
                w, h = chord * 0.3, tall * 0.13
                around(plate([[(-w, z + h), (0, z - h * 0.4), (w, z + h), (w, z + h * 0.1), (0, z - h * 1.5), (-w, z + h * 0.1)][::-1]], -0.08, 0.12, lacquer(), 0.018), a)
        elif wedge == 'x2':
            put('×2', mid, tall * 0.62, lacquer(), chord * 0.7, 'lilita-one')
        elif wedge == 'plus':
            put('+1', mid + tall * 0.12, tall * 0.5, lacquer(), chord * 0.56, 'lilita-one')
            put('SPIN', mid - tall * 0.29, tall * 0.2, ink, chord * 0.5)
        elif wedge == 'nova':
            put('7', mid + tall * 0.19, tall * 0.46, lacquer())
            put('NOVA', mid - tall * 0.18, tall * 0.2, ink, chord * 0.66)
            put('SPINS', mid - tall * 0.36, tall * 0.16, ink, chord * 0.56)
        elif wedge == 1000:
            around(plate([star_points(12, lambda i: 0.3 * tall if i % 2 == 0 else 0.22 * tall, 0.13 * tall, 0, mid + tall * 0.27)], -0.06, 0.1, chrome(), 0.02), a)
            put('7', mid + tall * 0.27, tall * 0.2, lacquer())
            put('1000', mid - tall * 0.1, tall * 0.3, lacquer(), chord * 0.62)
            put('SUPERNOVA', mid - tall * 0.33, tall * 0.14, ink, chord * 0.5)
        else:
            body = str(wedge)
            put(body, mid, tall * (0.72 if count > 8 else 0.46), ink if best else ivory, min(chord * 0.76, tall * 0.8) if len(body) > 1 else None)
        # The peg the flapper rides over.
        b = a + step / 2
        ball((R - 0.09) * math.sin(b), -0.12, (R - 0.09) * math.cos(b), 0.075, satin())


def wheel():
    for index in range(3):
        reset(96)
        ring(index)
        ring_lights()
        ortho(8, 8, scale=1.6)
        rgb, a = straight(shoot())
        save(f'ring-{index}', rgb, a, 86)
    # The hub: a chrome star over a red glass dome.
    reset(96)
    lathe([(0.0, -0.5), (0.35, -0.48), (0.62, -0.36), (0.74, -0.2)], mat('#c40d1c', 0.08, coat=1), axis='y')
    lathe([(0.74, -0.24), (0.8, -0.34), (0.9, -0.34), (0.98, -0.2), (1.0, 0.1)], chrome(), axis='y')
    plate([star_points(12, lambda i: 1.32 if i % 2 == 0 else 1.14, 0.86)], -0.12, 0.16, gilt(), 0.05)
    seven(0, 0, 0.8, -0.72, 0.14, gold(), 0.04, offset=0.03)
    symbol_lights()
    ortho(3, 3, scale=2)
    rgb, a = straight(shoot())
    save('hub', rgb, a, 88)
    # The flapper: a chrome tongue on a red pivot, hanging from the top; it swings about (0, 0.55).
    reset(96)
    plate([[(-0.15, 0.55), (-0.06, -0.72), (0, -0.8), (0.06, -0.72), (0.15, 0.55)][::-1]], -0.05, 0.12, chrome(), 0.03)
    ball(0, -0.05, 0.55, 0.3, lacquer(), (1, 0.6, 1))
    lathe([(0.3, 0.0), (0.33, -0.1), (0.4, -0.1), (0.42, 0.05)], chrome(), (0, 0, 0.55), 'y')
    symbol_lights()
    ortho(1.2, 2.0, scale=2)
    rgb, a = straight(shoot())
    save('flapper', rgb, a, 88)


# ── the lever ────────────────────────────────────────────────────────────

def lever():
    """Three parts the client puts together: the carriage on its rack, the arm (stretched) and the knob."""
    reset(128)
    lathe([(0, -0.62), (0.2, -0.6), (0.34, -0.5), (0.4, -0.38), (0.4, 0.2)], lacquer(), axis='y')
    lathe([(0.4, -0.3), (0.46, -0.4), (0.62, -0.4), (0.7, -0.28), (0.72, 0.4)], chrome(), axis='y')
    plate([superellipse(1.5, 2.5, 4)], -0.12, 0.5, chrome(), 0.14)
    for z in (-0.95, 0.95):
        cyl(0, z, 0.13, -0.2, 0.2, satin(), 0.03)
        plate([rrect(0.17, 0.035, 0.01, 0, z)], -0.215, 0.05, black(), 0.004)
    room_lights()
    ortho(1.8, 2.8, scale=2)
    rgb, a = straight(shoot())
    save('lever-base', rgb, a, 88)
    reset(128)
    tube([(0, 0, -3), (0, 0, 3)], 0.13, 0, chrome(), cyclic=False)
    room_lights()
    ortho(0.4, 0.8, scale=2)
    rgb, a = straight(shoot())
    save('lever-arm', rgb, a, 90)
    reset(128)
    ball(0, 0, 0, 0.62, mat('#c2091a', 0.05, coat=1))
    lathe([(0.2, -0.75), (0.24, -0.7), (0.24, -0.6), (0.33, -0.53), (0.3, -0.45)], chrome())
    room_lights()
    ortho(1.5, 1.7, 0, -0.1, scale=2)
    rgb, a = straight(shoot())
    save('lever-knob', rgb, a, 90)


def jaw():
    """One steel jaw that shuts on a drum: chrome, two bolts and a red rubber lip (at the bottom)."""
    reset(128)
    plate([[(-1.04, 0.36), (-1.04, -0.12), (-0.86, -0.24), (0.86, -0.24), (1.04, -0.12), (1.04, 0.36)]], -0.1, 0.4, chrome(), 0.08)
    plate([rrect(1.62, 0.12, 0.06, 0, -0.27)], -0.2, 0.3, mat('#b30a18', 0.5, coat=0.4), 0.04)
    for x in (-0.78, 0.78):
        cyl(x, 0.08, 0.11, -0.2, 0.15, satin(), 0.03)
        plate([rrect(0.15, 0.03, 0.01, x, 0.08)], -0.215, 0.05, black(), 0.004)
    plate([rrect(1.06, 0.2, 0.1, 0, 0.08)], -0.14, 0.1, lacquer(), 0.03)
    for x in (-0.36, -0.12, 0.12, 0.36):
        ball(x, -0.15, 0.08, 0.055, mat('#ffd9a0', 0.2, coat=1, emit=3, glow='#ff9a3c'))
    room_lights()
    softbox((-3.6, -4.2, 4.6), (0, 0, 0), (2.4, 2.4), 260, (1, 0.95, 0.88))
    ortho(2.12, 0.76, 0, 0.01, scale=2)
    rgb, a = straight(shoot())
    save('jaw', rgb, a, 90)


# ── the room ─────────────────────────────────────────────────────────────

def tunnel():
    """One rib of the tunnel behind the machine. The client repeats it into the distance."""
    reset(96)
    w, h, r = 30, 21, 8.5
    deep = mat('#8f0a14', 0.3, coat=1)
    plate([rrect(48, 39, 15), rrect(w + 3.4, h + 3.4, r + 1.7)], 0.0, 6, deep, 0.7, res=8)
    plate([rrect(w + 4.0, h + 4.0, r + 2), rrect(w + 1.6, h + 1.6, r + 0.8)], -0.5, 6.5, lacquer('#b80d1c'), 0.35, res=8)
    tube(rrect(w + 1.7, h + 1.7, r + 0.85), 0.16, -0.75, chrome())
    plate([rrect(w + 2.4, h + 2.4, r + 1.2), rrect(w, h, r)], 0.9, 6, deep, 0.5, res=8)
    group(tube(rrect(w + 1.1, h + 1.1, r + 0.55), 0.2, 0.35, mat('#ffffff', 1, emit=8, glow='#ffc890', name='strip')), 'strip')
    sky(0.5, 0.1, 0.25)
    softbox((0, -30, 30), (0, 0, 0), (40, 6), 9000, (1, 0.86, 0.72))
    softbox((0, -30, -30), (0, 0, 0), (40, 4), 2500, (1, 0.5, 0.35))
    lens(44, 34, 0, 0, 0, 70, 0.4)
    only(None)
    base = shoot()
    rgb, a = straight(base, 0.8)
    save('rib', rgb, a, 82)
    only('strip')
    lit = shoot()[:, :, :3]
    save('rib-light', shrink(film(bloom(lit, 0.5, 2)), 2), quality=82)


# ── the name ─────────────────────────────────────────────────────────────

def badge():
    """The pill the name sits on; its back is the machine's sign."""
    tube(rrect(7.5, 1.22, 0.61), 0.13, 0.0, chrome())
    plate([rrect(7.7, 1.42, 0.71)], 0.12, 0.5, lacquer(), 0.1)
    plate([rrect(7.3, 1.02, 0.51)], -0.03, 0.3, black(), 0.04)
    group(tube(rrect(7.16, 0.88, 0.44), 0.022, -0.05, mat('#fff0d8', 0.3, emit=5, glow='#ff8a2a', name='logo line')), 'logo')


def sign():
    reset(128)
    badge()
    _save_lit('sign', 'logo', 8.2, 1.7, 0.05)


def logo():
    reset(128)
    badge_and_name()
    _save_lit('logo', 'logo', 8.2, 2.6, 0.05)


def badge_and_name():
    badge()
    letters = text('SUPERNOVA', -0.78, 0, 0.86, -0.4, 0.4, chrome(), 'audiowide', bevel=0.03, width=5.25, offset=0.05)
    face = text('SUPERNOVA', -0.78, 0, 0.86, -0.46, 0.1, mat('#fff1d8', 0.3, emit=5, glow='#ffab4a', name='face'), 'audiowide', bevel=0.006, width=5.13, offset=0.012)
    face.scale.y = letters.scale.y = 1.0
    group(face, 'logo')
    # The 7 breaks out of the badge, sunburst and all.
    plate([star_points(14, lambda i: 1.18 if i % 2 == 0 else 0.92, 0.6, 2.72, 0.02)], -0.22, 0.14, gilt(), 0.04)
    seven(2.7, 0.03, 1.72, -0.62, 0.34, chrome(), 0.06, offset=0.085)
    seven(2.7, 0.03, 1.72, -0.78, 0.3, mat('#d00a18', 0.12, coat=1, emit=0.25, glow='#ff1a10'), 0.06)
    text('s', 3.5, -0.42, 0.86, -0.6, 0.3, chrome(), 'alfa-slab-one', bevel=0.04, offset=0.07)
    text('s', 3.5, -0.42, 0.86, -0.72, 0.28, mat('#d00a18', 0.12, coat=1, emit=0.25, glow='#ff1a10'), 'alfa-slab-one', bevel=0.035)


def _save_lit(name, light, w, h, cx=0.0, scale=2.0):
    """A part with its own light: the picture, and what the light adds to it."""
    room_lights()
    softbox((-3.6, -4.2, 4.6), (0, 0, 0), (2.4, 2.4), 260, (1, 0.95, 0.88))
    ortho(w, h, cx, 0, scale=scale)
    only(None)
    base = shoot()
    rgb, a = straight(base)
    save(name, rgb, a, 90)
    only(light)
    lit = shoot()[:, :, :3]
    flat = base[:, :, :3]
    # The glare runs past the picture: fade it out, or its edge shows.
    light = film(flat + bloom(lit, 0.45, 2)) - film(flat)
    save(f'{name}-light', light * edge(*light.shape[:2], 0.14)[..., None], quality=86)


def glass():
    """The paytable's frame: a black glass plate on two chrome arms."""
    reset(128)
    plate([rrect(3.0, 5.2, 0.5)], 0.0, 0.35, black(), 0.05)
    tube(rrect(3.02, 5.22, 0.51), 0.1, 0.0, chrome())
    group(tube(rrect(2.74, 4.94, 0.4), 0.022, -0.03, mat('#fff0d8', 0.3, emit=5, glow='#ff8a2a', name='glass line')), 'glass')
    for z in (1.5, -1.5):
        tube([(1.4, 0.3, z), (2.3, 0.3, z)], 0.09, 0, satin(), cyclic=False)
        ball(1.62, 0.05, z, 0.14, gold())
    _save_lit('glass', 'glass', 4.2, 5.8, 0.3, 1.7)


# ── the console and the coins ────────────────────────────────────────────

def deck():
    """The console's cross-section: it runs the full width, so one thin slice stretches across."""
    reset(128)
    plate([rrect(60, 0.34, 0.17, 0, 1.6)], -0.5, 0.9, chrome(), 0.16)
    plate([rrect(60, 5.4, 0.2, 0, -1.3)], -0.2, 1.0, lacquer(), 0.18)
    tube([(-30, 1.27), (30, 1.27)], 0.03, -0.25, chrome(), cyclic=False)
    sky(1.0, 0.16, 0.3)
    softbox((0, -6, 9), (0, 0, 1), (40, 1.4), 2600, (1, 0.93, 0.84))
    softbox((0, -7, -5), (0, 0, 0), (40, 1), 260, (1, 0.5, 0.3))
    ortho(0.3, 3.5, 0, 0.05, scale=2)
    rgb, a = straight(shoot())
    save('deck', np.repeat(rgb.mean(axis=1, keepdims=True), 8, axis=1), quality=92)


def buttons():
    """Lit push buttons, dark and lit: the big round one and the square ones."""
    def round_cap(on):
        lathe([(1.02, -0.02), (1.06, -0.2), (1.18, -0.28), (1.32, -0.2), (1.38, 0.0), (1.38, 0.2)], chrome(), axis='y')
        lathe([(1.03, 0.1), (1.03, -0.1), (1.02, 0.1)], black(), axis='y')
        lathe([(0, -0.44), (0.5, -0.43), (0.78, -0.38), (0.93, -0.28), (0.99, -0.12), (0.99, 0.2)], mat('#d60b1b' if on else '#7d0610', 0.14, coat=1, emit=0.9 if on else 0.0, glow='#ff2410'), axis='y')
    def cap(color, glow, on):
        plate([rrect(1.62, 1.42, 0.34)], -0.1, 0.4, chrome(), 0.1)
        plate([rrect(1.4, 1.2, 0.26)], -0.12, 0.2, black(), 0.02)
        plate([rrect(1.36, 1.16, 0.25)], -0.34, 0.3, mat(color, 0.2, coat=1, emit=1.1 if on else 0.0, glow=glow), 0.12, res=8)
    for name, draw, size in (
        ('spin', lambda on: round_cap(on), (2.9, 2.9)),
        ('ivory', lambda on: cap('#f3ddb4' if on else '#b9a27a', '#ffb65a', on), (1.8, 1.6)),
        ('amber', lambda on: cap('#ff9a1c' if on else '#a85c0c', '#ff7a10', on), (1.8, 1.6)),
        ('red', lambda on: cap('#d60b1b' if on else '#7d0610', '#ff2410', on), (1.8, 1.6))
    ):
        for on in (False, True):
            reset(96)
            draw(on)
            symbol_lights()
            ortho(*size, scale=1.25)
            rgb, a = straight(shoot())
            save(f'btn-{name}{"-on" if on else ""}', rgb, a, 90)


def coin():
    """Sixteen steps of half a turn: a gold token with a 7 on it."""
    frames = []
    for i in range(16):
        reset(48)
        g = mat('#ffb226', 0.18, 1.0)
        parts = [
            lathe([(0, -0.045), (0.76, -0.045), (0.8, -0.09), (0.93, -0.09), (0.97, -0.06), (0.97, 0.06), (0.93, 0.09), (0.8, 0.09), (0.76, 0.045), (0, 0.045)], g, axis='y'),
            seven(0, 0, 1.0, -0.08, 0.16, mat('#ffcf5a', 0.15, 1.0), 0.02)
        ]
        turn = i / 16 * math.pi
        from mathutils import Matrix
        bpy.context.view_layer.update()
        for o in parts:
            o.matrix_world = Matrix.Rotation(turn, 4, Vector((1, 0, 0.35)).normalized()) @ o.matrix_world
        symbol_lights()
        ortho(2.1, 2.1, scale=0.5)
        rgb, a = straight(shoot())
        frames.append(np.concatenate([rgb, a], axis=2))
    sheet = np.concatenate([np.concatenate(frames[r * 8:r * 8 + 8], axis=1) for r in range(2)], axis=0)
    save('coin', sheet[:, :, :3], sheet[:, :, 3], 88)


# ── the cover ────────────────────────────────────────────────────────────

def moved(build, at=(0, 0, 0), k=1.0, turn=None):
    """Build a part and set it down somewhere else on the machine."""
    from mathutils import Matrix
    before = set(bpy.data.objects)
    build()
    m = Matrix.Translation(at) @ (turn or Matrix()) @ Matrix.Scale(k, 4)
    bpy.context.view_layer.update()
    for o in set(bpy.data.objects) - before:
        o.matrix_world = m @ o.matrix_world


def cover():
    """Key art for the lobby: the whole machine in its tunnel, on a line anyone would like to see."""
    from mathutils import Matrix, Euler
    reset(200)
    body()
    neck()
    crown()
    rail()
    for index, k in enumerate((0.945, 0.65, 0.395)):
        moved(lambda i=index: ring(i), (0, 0.16, WHEEL_Z), k, Matrix.Rotation(0.13 * (index + 1), 4, 'Y'))
    film_mat = mat('#f3dcae', 0.5, emit=0.7, glow='#ffcf94', name='film')
    plate([rrect(7.1, 4.7, 0.4), rrect(6.46, 4.16, 0.3)], 0.45, 1.5, black(), 0.02)
    for x, name in zip(REEL_X, ('seven', 'nova10', 'seven')):
        bpy.ops.mesh.primitive_cylinder_add(radius=2.92, depth=1.98, vertices=160, location=(x, 3.3, 0), rotation=(0, math.radians(90), 0))
        finish(bpy.context.object, film_mat)
        moved(lambda n=name: symbol(n), (x, 0.27, 0), 1.06)
    moved(badge_and_name, (0.05, -0.75, 3.74), 1.0)
    # The lever, halfway down: somebody is pulling it.
    def carriage():
        lathe([(0, -0.62), (0.2, -0.6), (0.34, -0.5), (0.4, -0.38), (0.4, 0.2)], lacquer(), axis='y')
        lathe([(0.4, -0.3), (0.46, -0.4), (0.62, -0.4), (0.7, -0.28), (0.72, 0.4)], chrome(), axis='y')
        plate([superellipse(1.5, 2.5, 4)], -0.12, 0.5, chrome(), 0.14)
    moved(carriage, (5.02, 0.1, -0.86))
    a = math.radians(38)
    tip = (5.02, -0.3 - 2.9 * math.sin(a), -0.86 + 2.9 * math.cos(a))
    tube([(5.02, -0.3, -0.86), tip], 0.14, 0, chrome(), cyclic=False)
    ball(*tip, 0.58, mat('#c2091a', 0.05, coat=1))
    # The tunnel runs off behind.
    for i in range(6):
        y = 7 + i * 9
        w, h = 34, 24
        x = y * 0.22 - 1
        plate([rrect(64, 46, 16, x, 3), rrect(w, h, 9, x, 3)], y, 5, lacquer('#860913'), 0.7)
        tube(rrect(w + 0.6, h + 0.6, 9.3, x, 3), 0.16, y - 0.2, mat('#ffffff', 1, emit=2.6, glow='#ff7a28', name='strip'))
    ball(9, 70, 6, 4, mat('#ffffff', 1, emit=9, glow='#ffb060', name='star'))
    room_lights()
    # Coins in the air.
    random.seed(12)
    for i in range(26):
        x, z = random.uniform(-9, 9.5), random.uniform(-3.4, 6)
        y = random.uniform(-7, -2.4)
        if abs(x) < 3.9 and z > -2.4:
            continue
        def token():
            g = mat('#ffb226', 0.18, 1.0)
            lathe([(0, -0.045), (0.76, -0.045), (0.8, -0.09), (0.93, -0.09), (0.97, -0.06), (0.97, 0.06), (0.93, 0.09), (0.8, 0.09), (0.76, 0.045), (0, 0.045)], g, axis='y')
            seven(0, 0, 1.0, -0.08, 0.16, mat('#ffcf5a', 0.15, 1.0), 0.02)
        moved(token, (x, y, z), 0.42, Euler([random.uniform(-1.1, 1.1) for _ in range(3)]).to_matrix().to_4x4())
    cam = bpy.data.cameras.new('cam')
    cam.lens = 51
    cam.clip_end = 400
    cam.dof.use_dof = True
    cam.dof.focus_distance = 23.5
    cam.dof.aperture_fstop = 0.9
    o = link(bpy.data.objects.new('cam', cam))
    o.location = (-5.2, -23.5, -1.2)
    o.rotation_euler = (Vector((0.75, 0, 1.55)) - o.location).to_track_quat('-Z', 'Y').to_euler()
    sc = bpy.context.scene
    sc.camera = o
    sc.render.film_transparent = False
    sc.render.resolution_x, sc.render.resolution_y = 1920, 1080
    if DRAFT:
        sc.render.resolution_percentage = 50
    px = shoot()[:, :, :3]
    px = film(bloom(px, 0.32, 2), 0.72)
    if not DRAFT:
        px = shrink(px, 2)
    global OUT
    keep, OUT = OUT, OUT if DRAFT or '--out' in ARGS else os.path.join(ROOT, 'public', 'images', 'games')
    save('cover' if keep == OUT else 'nova7s', px, quality=86)
    OUT = keep


PIECES = {}


def main():
    names = [a for a in ARGS if not a.startswith('-') and a != OUT]
    PIECES.update({k: v for k, v in globals().items() if k in ('symbols', 'machine', 'wheel', 'tunnel', 'lever', 'jaw', 'logo', 'sign', 'glass', 'deck', 'buttons', 'coin', 'cover')})
    for name in names or PIECES:
        PIECES[name]()


if __name__ == '__main__':
    main()
