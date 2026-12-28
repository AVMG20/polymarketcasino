"""
Aether Gates: the Gatekeeper (a colossal owl of marble and gold), its gate, the symbols, the storm eggs and the sky, modelled in code.

    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P art/blender/slots/aethergates.py -- <job…>

Jobs: `sym[:lyre,scatter…]`, `eggs`, `chick`, `feathers`, `owl[:head,brow]`, `eye`, `arm`, `medallion`, `frame[:wide,slim,lit]`,
`clouds`, `glyphs`, `titles[:big…]`, `logo` (pieces: run `pack` after them), `parts`, `bg[:day-wide,storm-tall…]`, `cover`, or `all`.
PNG frames go to $AG_TMP (default /tmp/aethergates), finished files to public/slots/aethergates (WebP through cwebp) and the cover to
public/images/games/aethergates.jpg. Add `quick` for a fast, noisy preview that is not published.

Front view: x right, z up, the camera looks along +y. One unit is one cell of the board (100 stage units); a symbol fills
about ±1 around the origin.
"""
import bpy, bmesh, json, math, os, random, struct, subprocess, sys, zlib
import numpy as np
from mathutils import Euler, Matrix, Vector, noise

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
OUT = os.path.join(ROOT, 'public', 'slots', 'aethergates')
TMP = os.environ.get('AG_TMP', '/tmp/aethergates')
os.makedirs(OUT, exist_ok=True)
os.makedirs(TMP, exist_ok=True)
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
QUICK = 'quick' in ARGS
FACE = 'marko-one-latin-400-normal'
#: Turns a lathe's axis (z) towards the viewer (-y).
FRONT = (math.pi / 2, 0, 0)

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


def node(nt, kind, **inputs):
    n = nt.nodes.new(kind)
    for k, v in inputs.items():
        n.inputs[k.replace('_', ' ')].default_value = v
    return n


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


def camera(width, height=None, dist=9.0, center=(0, 0), ortho=False, tilt=0.0):
    """Frames `width` × `height` units in the plane y = 0."""
    height = height or width
    cam = bpy.data.cameras.new('cam')
    cam.clip_end = 500
    cam.sensor_fit = 'HORIZONTAL' if width >= height else 'VERTICAL'
    big = max(width, height)
    if ortho:
        cam.type = 'ORTHO'
        cam.ortho_scale = big
    else:
        cam.sensor_width = cam.sensor_height = 36
        cam.lens = 36 * dist / big
    o = bpy.data.objects.new('cam', cam)
    bpy.context.scene.collection.objects.link(o)
    o.location = (center[0], -dist * math.cos(tilt), center[1] + dist * math.sin(tilt))
    o.rotation_euler = (math.pi / 2 - tilt, 0, 0)
    bpy.context.scene.camera = o
    return o


def shoot(name, w, h):
    sc = bpy.context.scene
    k = 0.5 if QUICK and max(w, h) > 700 else 1
    sc.render.resolution_x = round(w * k)
    sc.render.resolution_y = round(h * k)
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'
    path = os.path.join(TMP, name + '.png')
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    return path


def publish(png, name, quality=86, alpha_q=90):
    if QUICK:
        print(f'[ag] preview {png}')
        return
    target = os.path.join(OUT, name + '.webp')
    subprocess.run(['cwebp', '-quiet', '-q', str(quality), '-alpha_q', str(alpha_q), '-m', '6', '-sharp_yuv', png, '-o', target], check=True)
    print(f'[ag] {name}.webp {os.path.getsize(target) // 1024} KB')


def pixels(path):
    img = bpy.data.images.load(path, check_existing=False)
    w, h = img.size
    a = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(a)
    bpy.data.images.remove(img)
    return a.reshape(h, w, 4)[::-1]


def write_png(a, path):
    h, w = a.shape[:2]
    rows = (np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)
    raw = b''.join(b'\0' + rows[y].tobytes() for y in range(h))
    chunk = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d))
    open(path, 'wb').write(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 6, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(raw, 6)) + chunk(b'IEND', b''))


def link(o, m=None, smooth=True, parent=None):
    if o.name not in bpy.context.scene.collection.objects:
        bpy.context.scene.collection.objects.link(o)
    if m:
        o.data.materials.clear()
        o.data.materials.append(m)
    if smooth and o.type == 'MESH':
        o.data.polygons.foreach_set('use_smooth', [True] * len(o.data.polygons))
    if parent:
        o.parent = parent
    return o


def empty(loc=(0, 0, 0), parent=None):
    o = bpy.data.objects.new('e', None)
    bpy.context.scene.collection.objects.link(o)
    o.location = loc
    if parent:
        o.parent = parent
    return o


def mesh(verts, faces, m, smooth=True, parent=None, loc=(0, 0, 0)):
    me = bpy.data.meshes.new('mesh')
    me.from_pydata([tuple(v) for v in verts], [], faces)
    me.validate()
    o = bpy.data.objects.new('mesh', me)
    o.location = loc
    link(o, m, smooth, parent)
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    if smooth:
        me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    return o


def bevel(o, width, segments=3, angle=35):
    b = o.modifiers.new('b', 'BEVEL')
    b.width = width
    b.segments = segments
    b.limit_method = 'ANGLE'
    b.angle_limit = math.radians(angle)
    b.harden_normals = False
    return o


def ball(loc, r, m, parent=None, squash=(1, 1, 1), seg=48):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=seg // 2, radius=1)
    me = bpy.data.meshes.new('ball')
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new('ball', me)
    o.location = loc
    o.scale = (r * squash[0], r * squash[1], r * squash[2])
    return link(o, m, True, parent)


def box(loc, size, m, parent=None, bev=0.03, rot=(0, 0, 0)):
    x, y, z = (s / 2 for s in size)
    o = mesh([(sx * x, sy * y, sz * z) for sx in (-1, 1) for sy in (-1, 1) for sz in (-1, 1)],
             [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)], m, False, parent, loc)
    o.rotation_euler = rot
    if bev:
        bevel(o, min(bev, x * .95, y * .95, z * .95), 3)
        o.data.polygons.foreach_set('use_smooth', [True] * 6)
    return o


def lathe(profile, m, parent=None, loc=(0, 0, 0), rot=(0, 0, 0), steps=96):
    """Spin [(radius, height), …] round z. rot=FRONT turns the axis to the camera."""
    n = len(profile)
    verts, faces = [], []
    for i in range(steps):
        a = i / steps * math.tau
        verts += [(r * math.cos(a), r * math.sin(a), h) for r, h in profile]
    for i in range(steps):
        j = (i + 1) % steps
        faces += [(i * n + k, j * n + k, j * n + k + 1, i * n + k + 1) for k in range(n - 1)]
    o = mesh(verts, faces, m, True, parent, loc)
    o.rotation_euler = rot
    es = o.modifiers.new('es', 'EDGE_SPLIT')
    es.split_angle = math.radians(38)
    return o


def torus(loc, r, t, m, parent=None, rot=FRONT, seg=96, arc=1.0):
    verts, faces, ring = [], [], 16
    n = round(seg * arc)
    closed = arc >= 1
    count = n if closed else n + 1
    for i in range(count):
        a = i / seg * math.tau
        for k in range(ring):
            b = k / ring * math.tau
            verts.append(((r + t * math.cos(b)) * math.cos(a), (r + t * math.cos(b)) * math.sin(a), t * math.sin(b)))
    for i in range(n):
        j = (i + 1) % count
        faces += [(i * ring + k, j * ring + k, j * ring + (k + 1) % ring, i * ring + (k + 1) % ring) for k in range(ring)]
    o = mesh(verts, faces, m, True, parent, loc)
    o.rotation_euler = rot
    return o


def pipe(points, r, m, parent=None, cyclic=False, smooth=True):
    cu = bpy.data.curves.new('pipe', 'CURVE')
    cu.dimensions = '3D'
    cu.bevel_depth = r
    cu.bevel_resolution = 6
    cu.use_fill_caps = True
    if smooth and len(points) > 2:
        s = cu.splines.new('NURBS')
    else:
        s = cu.splines.new('POLY')
    s.points.add(len(points) - 1)
    if s.type == 'NURBS':
        s.order_u = 4 if len(points) > 3 else 3
        s.use_endpoint_u = not cyclic
        s.resolution_u = 14
    for p, q in zip(s.points, points):
        p.co = (*q, 1)
    s.use_cyclic_u = cyclic
    o = bpy.data.objects.new('pipe', cu)
    cu.materials.append(m)
    bpy.context.scene.collection.objects.link(o)
    if parent:
        o.parent = parent
    return o


def text(body, size, m, depth=0.1, bev=0.02, offset=0.0, name=FACE, parent=None, loc=(0, 0, 0), spacing=1.0, segments=4):
    """Raised lettering facing the viewer, centred on `loc`."""
    cu = bpy.data.curves.new('text', 'FONT')
    cu.body = body
    cu.font = font(name)
    cu.size = size
    cu.align_x = 'CENTER'
    cu.align_y = 'CENTER'
    cu.extrude = depth
    cu.bevel_depth = bev
    cu.bevel_resolution = segments
    cu.offset = offset
    cu.space_character = spacing
    cu.resolution_u = 12
    cu.materials.append(m)
    o = bpy.data.objects.new('text', cu)
    bpy.context.scene.collection.objects.link(o)
    o.rotation_euler = FRONT
    o.location = loc
    if parent:
        o.parent = parent
    return o


def spline(points, n):
    """n points along a Catmull-Rom curve through `points`."""
    pts = [Vector(p) for p in points]
    pts = [pts[0] * 2 - pts[1], *pts, pts[-1] * 2 - pts[-2]]
    out = []
    for i in range(n):
        t = i / (n - 1) * (len(pts) - 3)
        k = min(int(t), len(pts) - 4)
        f = t - k
        a, b, c, d = pts[k:k + 4]
        out.append(0.5 * ((2 * b) + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (3 * b - a - 3 * c + d) * f ** 3))
    return out



_mats = {}


def cached(key, make):
    if key not in _mats:
        _mats[key] = make()
    return _mats[key]


def principled(name='m'):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    return m, nt, next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')


def mat(color, rough=0.4, metal=0.0, emit=0.0, coat=0.0, alpha=1.0, sss=0.0, bump=0.0, scale=8.0, emit_color=None):
    """A plain principled material; `bump` is noise relief."""
    def make():
        m, nt, b = principled()
        b.inputs['Base Color'].default_value = lin(color)
        b.inputs['Roughness'].default_value = rough
        b.inputs['Metallic'].default_value = metal
        b.inputs['Coat Weight'].default_value = coat
        b.inputs['Coat Roughness'].default_value = 0.06
        b.inputs['Alpha'].default_value = alpha
        if sss:
            b.inputs['Subsurface Weight'].default_value = sss
            b.inputs['Subsurface Radius'].default_value = (0.4, 0.3, 0.25)
            b.inputs['Subsurface Scale'].default_value = 0.2
        if emit:
            b.inputs['Emission Color'].default_value = lin(emit_color or color)
            b.inputs['Emission Strength'].default_value = emit
        if bump:
            co = nt.nodes.new('ShaderNodeTexCoord')
            n = node(nt, 'ShaderNodeTexNoise', Scale=scale, Detail=5.0)
            nt.links.new(co.outputs['Object'], n.inputs['Vector'])
            p = node(nt, 'ShaderNodeBump', Strength=min(1.0, bump), Distance=0.05)
            nt.links.new(n.outputs[0], p.inputs['Height'])
            nt.links.new(p.outputs[0], b.inputs['Normal'])
        return m
    return cached(('mat', color, rough, metal, emit, coat, alpha, sss, bump, scale, emit_color), make)


def ramp(nt, source, stops, interpolation='LINEAR'):
    r = nt.nodes.new('ShaderNodeValToRGB')
    r.color_ramp.interpolation = interpolation
    e = r.color_ramp.elements
    while len(e) < len(stops):
        e.new(0.5)
    for el, (at, color) in zip(e, stops):
        el.position = at
        el.color = lin(color) if isinstance(color, str) else (color, color, color, 1)
    nt.links.new(source, r.inputs[0])
    return r.outputs[0]


def mix(nt, fac, a, b):
    m = nt.nodes.new('ShaderNodeMix')
    m.data_type = 'RGBA'
    for i, v in ((0, fac), (6, a), (7, b)):
        if isinstance(v, str):
            m.inputs[i].default_value = lin(v)
        elif isinstance(v, (int, float)):
            m.inputs[i].default_value = v
        else:
            nt.links.new(v, m.inputs[i])
    return m.outputs[2]


def marble(base='#fbf3e6', vein='#a99a9c', gilt=True, scale=1.0, rough=0.26):
    """Cream stone with soft grey veins, the deepest of them filled with gold."""
    def make():
        m, nt, b = principled('marble')
        co = nt.nodes.new('ShaderNodeTexCoord')
        n = node(nt, 'ShaderNodeTexNoise', Scale=0.9 * scale, Detail=9.0, Roughness=0.62, Distortion=1.1)
        nt.links.new(co.outputs['Object'], n.inputs['Vector'])
        soft = ramp(nt, n.outputs[0], [(0.40, 0.0), (0.5, 0.55), (0.60, 0.0)])
        col = mix(nt, soft, base, vein)
        big = node(nt, 'ShaderNodeTexNoise', Scale=0.5 * scale, Detail=3.0)
        nt.links.new(co.outputs['Object'], big.inputs['Vector'])
        col = mix(nt, ramp(nt, big.outputs[0], [(0.4, 0.0), (0.75, 0.5)]), col, '#dcd6e8')
        if gilt:
            g = node(nt, 'ShaderNodeTexNoise', Scale=0.62 * scale, Detail=7.0, Roughness=0.55, Distortion=1.6)
            nt.links.new(co.outputs['Object'], g.inputs['Vector'])
            line = ramp(nt, g.outputs[0], [(0.492, 0.0), (0.498, 1.0), (0.502, 1.0), (0.508, 0.0)])
            col = mix(nt, line, col, '#ffb83a')
            nt.links.new(line, b.inputs['Metallic'])
        nt.links.new(col, b.inputs['Base Color'])
        b.inputs['Roughness'].default_value = rough
        b.inputs['Coat Weight'].default_value = 0.35
        b.inputs['Coat Roughness'].default_value = 0.1
        b.inputs['Subsurface Weight'].default_value = 0.12
        b.inputs['Subsurface Radius'].default_value = (0.5, 0.35, 0.28)
        b.inputs['Subsurface Scale'].default_value = 0.15
        return m
    return cached(('marble', base, vein, gilt, scale, rough), make)


def gold(rough=0.2): return mat('#ffb63e', rough, 1.0, bump=0.04, scale=4)
def old_gold(): return mat('#d98a2a', 0.34, 1.0, bump=0.12, scale=7)
def silver(): return mat('#dfe8f5', 0.2, 1.0, bump=0.04, scale=4)
def night(): return mat('#0d1238', 0.22, 0.0, coat=0.6)
def glow(color='#59c8ff', strength=4.0): return mat(color, 0.4, emit=strength)


def enamel(color, deep, rough=0.16):
    """Coloured glass over gold: bright where it faces you, deep at the edges."""
    def make():
        m, nt, b = principled('enamel')
        lw = nt.nodes.new('ShaderNodeLayerWeight')
        lw.inputs['Blend'].default_value = 0.38
        col = mix(nt, lw.outputs['Facing'], color, deep)
        nt.links.new(col, b.inputs['Base Color'])
        nt.links.new(col, b.inputs['Emission Color'])
        b.inputs['Emission Strength'].default_value = 0.16
        b.inputs['Roughness'].default_value = rough
        b.inputs['Coat Weight'].default_value = 1
        b.inputs['Coat Roughness'].default_value = 0.03
        return m
    return cached(('enamel', color, deep, rough), make)


def gem(color, deep, light='#ffffff', strength=0.5):
    """A cut stone: every facet catches its own share of the light inside it."""
    def make():
        m, nt, b = principled('gem')
        geo = nt.nodes.new('ShaderNodeNewGeometry')
        dot = nt.nodes.new('ShaderNodeVectorMath')
        dot.operation = 'DOT_PRODUCT'
        dot.inputs[1].default_value = Vector((-0.55, -0.35, 0.76)).normalized()
        nt.links.new(geo.outputs['True Normal'], dot.inputs[0])
        turn = nt.nodes.new('ShaderNodeMath')
        turn.operation = 'MULTIPLY_ADD'
        turn.inputs[1].default_value = 0.5
        turn.inputs[2].default_value = 0.5
        nt.links.new(dot.outputs['Value'], turn.inputs[0])
        col = ramp(nt, turn.outputs[0], [(0.2, deep), (0.5, color), (0.66, color), (0.86, light)])
        nt.links.new(mix(nt, 0.35, col, '#000000'), b.inputs['Base Color'])
        nt.links.new(col, b.inputs['Emission Color'])
        b.inputs['Emission Strength'].default_value = strength
        b.inputs['Roughness'].default_value = 0.05
        b.inputs['Coat Weight'].default_value = 1
        b.inputs['Coat Roughness'].default_value = 0.02
        return m
    return cached(('gem', color, deep, light, strength), make)


def world(stops, strength=1.0):
    """A sky for the metals to reflect: [(height −1…1, colour), …]."""
    w = bpy.data.worlds.new('w')
    bpy.context.scene.world = w
    w.use_nodes = True
    nt = w.node_tree
    bg = next(n for n in nt.nodes if n.type == 'BACKGROUND')
    co = nt.nodes.new('ShaderNodeTexCoord')
    z = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(co.outputs['Generated'], z.inputs[0])
    half = nt.nodes.new('ShaderNodeMath')
    half.operation = 'MULTIPLY_ADD'
    half.inputs[1].default_value = 0.5
    half.inputs[2].default_value = 0.5
    nt.links.new(z.outputs['Z'], half.inputs[0])
    nt.links.new(ramp(nt, half.outputs[0], [(a / 2 + 0.5, c) for a, c in stops]), bg.inputs[0])
    bg.inputs[1].default_value = strength


DAY = [(-1, '#8a6a78'), (-0.25, '#d9a58e'), (0.02, '#ffe9cc'), (0.3, '#a9ccff'), (1, '#4b86e8')]
STORM = [(-1, '#0a0a24'), (-0.1, '#2b2560'), (0.1, '#6a62c8'), (0.5, '#1c2260'), (1, '#0a0e34')]


def reset(samples=72, sky=DAY, strength=0.7):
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
    sc.cycles.samples = 20 if QUICK else samples
    sc.cycles.use_denoising = True
    sc.cycles.max_bounces = 6
    sc.cycles.transparent_max_bounces = 16
    sc.cycles.caustics_reflective = False
    sc.cycles.caustics_refractive = False
    sc.render.film_transparent = True
    sc.render.use_persistent_data = True
    sc.view_settings.view_transform = 'Khronos PBR Neutral'
    world(sky, strength)
    return sc


def sunlight(k=1.0, s=1.0):
    """Late sun from the upper left, blue sky from the right, a warm rim from behind: gold above the clouds. `s` scales the distances."""
    v = lambda *p: tuple(c * s for c in p)
    e = k * s * s
    light(v(-3.4, -4.4, 4.8), (0, 0, 0), 460 * e, 1.8 * s, (1, 0.93, 0.8))
    light(v(4.6, -2.6, 0.8), (0, 0, 0), 170 * e, 1.4 * s, (0.5, 0.74, 1), 5 * s)
    light(v(0.8, 3.8, 3.4), (0, 0, 0.2), 420 * e, 2.4 * s, (1, 0.86, 0.62))
    light(v(-0.4, -3.4, -3.8), (0, 0, 0), 60 * e, 3 * s, (0.62, 0.66, 1))
    light(v(0.8, -7, 1.6), (0, 0, 0), 240 * e, 6 * s, (1, 0.95, 0.88))


def sheet(paths, cols, name, quality=84):
    cells = [pixels(p) for p in paths]
    h, w = cells[0].shape[:2]
    rows = math.ceil(len(cells) / cols)
    a = np.zeros((rows * h, cols * w, 4), dtype=np.float32)
    for i, c in enumerate(cells):
        a[i // cols * h:(i // cols + 1) * h, i % cols * w:(i % cols + 1) * w] = c
    path = os.path.join(TMP, name + '-sheet.png')
    write_png(a, path)
    publish(path, name, quality)
    return path


# ---------------------------------------------------------------- the owl


def petal(length, width, m, thick=0.04, tip=1.0, curl=0.12, cup=0.25, rows=14, cols=7, root=0.35):
    """A feather or leaf from the origin down −z: `tip` how pointed, `curl` bends its end towards you, `cup` its cross-section."""
    verts, faces = [], []
    for i in range(rows + 1):
        u = i / rows
        half = width / 2 * min(1, root + (1 - root) * (u / 0.3) ** 0.7 if u < 0.3 else 1) * max(0.0, 1 - max(0, (u - 0.45) / 0.55) ** (1.6 + tip)) ** (0.5 + 0.2 * tip)
        for j in range(cols + 1):
            v = j / cols * 2 - 1
            verts.append((half * v, -curl * u * u * length + cup * half * v * v, -length * u - 0.06 * length * (1 - v * v) * u))
    n = cols + 1
    faces = [(i * n + j, i * n + j + 1, (i + 1) * n + j + 1, (i + 1) * n + j) for i in range(rows) for j in range(cols)]
    o = mesh(verts, faces, m)
    s = o.modifiers.new('s', 'SOLIDIFY')
    s.thickness = thick
    s.offset = 1
    b = o.modifiers.new('sub', 'SUBSURF')
    b.levels = b.render_levels = 1
    return o


def plume(gild=0.12, root='#9aa0cc', body='#fff6e8', barbs=26.0):
    """Marble worked as thin as a feather: barbs cut into it, blue-grey at the root, its rim gilded (attribute `rim`)."""
    def make():
        m, nt, b = principled('plume')
        uv = nt.nodes.new('ShaderNodeAttribute')
        uv.attribute_name = 'vane'
        s = nt.nodes.new('ShaderNodeSeparateXYZ')
        nt.links.new(uv.outputs['Vector'], s.inputs[0])
        low = ramp(nt, s.outputs['Y'], [(0.3, 0.0), (0.62, 1.0)])
        rim = mix(nt, low, '#000000', ramp(nt, s.outputs['Z'], [(1 - gild * 1.4, 0.0), (1 - gild, 1.0)]))
        col = ramp(nt, s.outputs['Y'], [(0.0, root), (0.3, '#d3d6ea'), (0.62, body), (1.0, body)])
        co = nt.nodes.new('ShaderNodeTexCoord')
        n = node(nt, 'ShaderNodeTexNoise', Scale=1.4, Detail=8.0, Roughness=0.6, Distortion=1.0)
        nt.links.new(co.outputs['Object'], n.inputs['Vector'])
        col = mix(nt, ramp(nt, n.outputs[0], [(0.42, 0.0), (0.5, 0.35), (0.58, 0.0)]), col, '#9a94ac')
        # Barbs run from the quill up and out.
        a = nt.nodes.new('ShaderNodeMath')
        a.operation = 'ABSOLUTE'
        nt.links.new(s.outputs['X'], a.inputs[0])
        q = nt.nodes.new('ShaderNodeMath')
        q.operation = 'MULTIPLY_ADD'
        q.inputs[1].default_value = -0.16
        nt.links.new(a.outputs[0], q.inputs[0])
        nt.links.new(s.outputs['Y'], q.inputs[2])
        w = nt.nodes.new('ShaderNodeMath')
        w.operation = 'MULTIPLY'
        w.inputs[1].default_value = barbs * math.tau
        nt.links.new(q.outputs[0], w.inputs[0])
        sine = nt.nodes.new('ShaderNodeMath')
        sine.operation = 'SINE'
        nt.links.new(w.outputs[0], sine.inputs[0])
        p = node(nt, 'ShaderNodeBump', Strength=0.34, Distance=0.03)
        nt.links.new(sine.outputs[0], p.inputs['Height'])
        nt.links.new(p.outputs[0], b.inputs['Normal'])
        nt.links.new(mix(nt, rim, col, '#ffb63e'), b.inputs['Base Color'])
        nt.links.new(rim, b.inputs['Metallic'])
        b.inputs['Roughness'].default_value = 0.3
        b.inputs['Coat Weight'].default_value = 0.2
        b.inputs['Subsurface Weight'].default_value = 0.1
        b.inputs['Subsurface Radius'].default_value = (0.5, 0.35, 0.28)
        b.inputs['Subsurface Scale'].default_value = 0.1
        return m
    return cached(('plume', gild, root, body, barbs), make)


def feather(length, width, m=None, tip=0.6, curl=0.08, cup=0.35, quill=True, thick=0.05, parent=None, lean=0.0, splits=(), seed=1):
    """One feather of the owl, hanging from the origin down −z. Vertex attribute `vane` holds (across −1…1, along 0…1, closeness to the
    rim). `lean` moves the quill off centre, `splits` are the heights where the vane has come apart: +left, −right."""
    rows, cols = 64, 18
    reach = width / 2

    def half(u):
        a = 0.34 + 0.66 * math.sin(min(1, u / 0.42) * math.pi / 2) ** 0.8
        return reach * a * math.sqrt(max(0, 1 - max(0, (u - 0.6) / 0.4) ** (2 + tip)))

    us = [1 - (1 - i / rows) ** 1.7 for i in range(rows + 1)]
    outline = [(s * half(u), -length * u) for u in us for s in (-1, 1)]
    verts, vane = [], []
    for u in us:
        h = half(u)
        for j in range(cols + 1):
            v = j / cols * 2 - 1
            x, z = h * v, -length * u
            cut = 0.0
            for at in splits:
                if at * v < 0:
                    # The barbs above the split sag away from the ones below it.
                    d = u - abs(at) - 0.05 * abs(v) * (1 if length > 2 else 2)
                    if -0.05 < d < 0:
                        cut = max(cut, (1 + d / 0.05) * max(0, abs(v) - 0.35))
            verts.append((x + lean * reach * (1 - v * v) - 0.2 * reach * cut * math.copysign(1, v), -curl * u * u * length + cup * h * v * v + 0.1 * cut, z - 0.12 * cut * width))
            near = min(math.hypot(x - ox, z - oz) for ox, oz in outline)
            vane.append((v, u, 1 - min(1, near / reach)))
    n = cols + 1
    faces = [(i * n + j, i * n + j + 1, (i + 1) * n + j + 1, (i + 1) * n + j) for i in range(rows) for j in range(cols)]
    me = bpy.data.meshes.new('feather')
    me.from_pydata(verts, [], faces)
    at = me.attributes.new('vane', 'FLOAT_VECTOR', 'POINT')
    at.data.foreach_set('vector', [c for v in vane for c in v])
    o = bpy.data.objects.new('feather', me)
    link(o, m or plume(), True, parent)
    s = o.modifiers.new('s', 'SOLIDIFY')
    s.thickness = thick
    s.offset = -1
    if quill:
        k = [i / 10 * 0.93 for i in range(11)]
        q = pipe([(lean * reach, -curl * u * u * length - 0.04, -length * u) for u in k], width * 0.036, gold(), o)
        for i, point in enumerate(q.data.splines[0].points):
            point.radius = 1.15 - k[i] * 0.85
    return o


def plate_on(o, loc, down, out):
    """Lay a feather on a surface: it hangs along `down`, its face looks along `out`."""
    z = -Vector(down).normalized()
    y = -Vector(out).normalized()
    x = y.cross(z).normalized()
    y = z.cross(x).normalized()
    o.matrix_local = Matrix.Translation(loc) @ Matrix((x, y, z)).transposed().to_4x4()
    return o


EYE = (0.9, -1.3, 0.0)
SKULL = (1.95, 1.25, 1.42)


def dressed(o, m):
    o.data.materials.clear()
    o.data.materials.append(m)
    return o


def owl_face():
    """The Gatekeeper's head without what moves: no brows, no irises, no lids."""
    stone = marble()
    ball((0, 0, 0.2), 1, stone, None, (SKULL[0], SKULL[1], 1.2), 96)
    rnd = random.Random(4)
    small = plume(0.13, root='#7a80b0', barbs=8)
    base = feather(0.86, 0.66, small, -0.6, cup=0.5, thick=0.04, quill=False)
    kids = list(base.children)

    def copy(src):
        q = src.copy()
        bpy.context.scene.collection.objects.link(q)
        for k in src.children:
            c = k.copy()
            c.parent = q
            bpy.context.scene.collection.objects.link(c)
        return q

    # Scale feathers over the whole skull, laid like tiles away from the beak.
    for ring in range(6, 0, -1):
        a = 0.35 + ring / 6 * 1.2
        count = round(4 + 20 * math.sin(min(a, math.pi / 2)))
        for i in range(count):
            t = (i + 0.5 * (ring % 2)) / count * math.tau
            d = Vector((math.sin(a) * math.cos(t), -math.cos(a), math.sin(a) * math.sin(t)))
            if abs(math.hypot(abs(d.x * SKULL[0]) - EYE[0], d.z * SKULL[2] - EYE[2])) < 0.8:
                continue
            at = Vector((d.x * SKULL[0], d.y * SKULL[1], d.z * SKULL[2]))
            if at.z < -0.35 and abs(at.x) < 1.7:
                continue
            out = Vector((d.x / SKULL[0], d.y / SKULL[1], d.z / SKULL[2])).normalized()
            away = Vector((math.cos(t), 0.12, math.sin(t)))
            away = away - out * away.dot(out)
            q = plate_on(copy(base), at + out * 0.03, away + out * 0.16, out)
            q.scale = (rnd.uniform(0.92, 1.12),) * 3
    base.location = (0, 60, 0)

    for side in (-1, 1):
        ex, ey, ez = EYE[0] * side, EYE[1], EYE[2]
        # The facial disc: three rings of feathers round a gold socket.
        for r, n, length, width, gild, lift in ((1.0, 26, 0.42, 0.34, 0.3, 0.0), (0.86, 24, 0.36, 0.3, 0.0, -0.1), (0.7, 22, 0.34, 0.26, 0.0, -0.17)):
            leaf = feather(length, width, plume(gild, root='#6f7ab8', body='#fff4e2', barbs=6) if gild else plume(0.02, root='#8b8fc4', body='#ffe7c2', barbs=6), -0.5, cup=0.5, thick=0.03, quill=gild > 0.3)
            for i in range(n):
                t = (i + 0.5) / n * math.tau
                d = Vector((math.cos(t), 0, math.sin(t)))
                out = Vector((d.x * 0.5 + side * 0.12, -1, d.z * 0.5))
                plate_on(copy(leaf), (ex + d.x * r * 1.0, ey + lift + 0.12 * (r - 0.5) * 1.6, ez + d.z * r), d + Vector((0, 0.55, 0)), out)
            leaf.location = (0, 60, 0)
        lathe([(0.77, -0.1), (0.79, 0.05), (0.74, 0.13), (0.68, 0.1), (0.655, 0.0), (0.655, -0.3)], gold(), None, (ex, ey - 0.16, ez), FRONT)
        lathe([(0.66, 0.0), (0.4, -0.02), (0.0, -0.03)], mat('#070b2a', 0.4), None, (ex, ey - 0.1, ez), FRONT)
        for i in range(24):
            t = i / 24 * math.tau
            ball((ex + math.cos(t) * 0.73, ey - 0.285, ez + math.sin(t) * 0.73), 0.028, gold(0.12), None, (1, 1, 1), 12)

    # The beak: a hooked blade of gold.
    verts, faces, n = [], [], 28
    for i in range(24):
        u = i / 23
        w = 0.3 * (1 - u) ** 0.62 * (0.9 + 0.2 * math.sin(u * 3))
        d = 0.36 * (1 - u) ** 0.5
        cy = -1.38 - 0.42 * math.sin(u * 2.1) + 0.16 * u * u
        cz = 0.12 - 1.02 * u
        for j in range(n):
            t = j / n * math.tau
            ridge = 1 + 0.18 * max(0, -math.sin(t)) ** 6
            verts.append((math.cos(t) * w, cy + math.sin(t) * d * ridge, cz + 0.05 * math.sin(t)))
    faces = [(i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j) for i in range(23) for j in range(n)]
    mesh(verts, faces, gold(0.16))
    for side in (-1, 1):
        ball((0.13 * side, -1.75, -0.12), 0.032, mat('#5a2a08', 0.6), None, (0.7, 1, 1.5), 16)
    # Down round the beak hides where the discs meet.
    down = feather(0.34, 0.2, plume(0.0, root='#c6c4de', body='#fff6e6', barbs=5), -0.4, cup=0.5, thick=0.03, quill=False)
    for side in (-1, 1):
        for i in range(7):
            t = i / 6
            plate_on(copy(down), (side * (0.14 + 0.06 * math.sin(t * 3)), -1.5 - 0.1 * math.sin(t * 3), 0.42 - t * 0.95), (side * 0.75, 0.1, -0.5 - t * 0.4), (side * 0.3, -1, 0.1))
    down.location = (0, 60, 0)

    # A diadem with a drop of storm in it.
    e = empty((0, -1.52, 0.72))
    lathe([(0.0, -0.04), (0.27, -0.04), (0.28, 0.03), (0.23, 0.07), (0.2, 0.05)], gold(), e, (0, 0, 0), FRONT).scale = (1, 1.35, 1)
    ball((0, -0.06, 0), 0.19, enamel('#4db4ff', '#0b2f9c'), e, (1, 0.6, 1.4))
    for k in range(3):
        for side in (-1, 1):
            q = petal(0.5 - k * 0.09, 0.17, gold(), 0.03, 1.4, curl=-0.1)
            q.parent = e
            q.location = (side * 0.05, 0.04 + 0.03 * k, 0.24)
            q.rotation_euler = (0, math.pi - side * (0.35 + k * 0.5), 0)
    # A short ruff under the chin: the rest of the owl is behind the gate.
    ruff = feather(0.62, 0.56, plume(0.14, barbs=7), -0.5, cup=0.5, thick=0.04)
    for i in range(7):
        t = i / 3 - 1
        plate_on(copy(ruff), (t * 1.2, -0.85 - 0.35 * (1 - t * t), -0.72 + 0.14 * t * t), (t * 0.6, -0.06, -1), (t * 0.4, -1, 0.15))
    ruff.location = (0, 60, 0)


def owl_brow():
    """The right brow (viewer's right): a sweep of plumes from the beak up into a horn."""
    e = empty()
    for k in range(7):
        u = k / 6
        length = 1.5 - 0.13 * k
        q = feather(length, 0.46 - 0.03 * k, plume(0.3 if k % 2 else 0.2, root='#8f94c0', barbs=9), 0.6, curl=-0.1, cup=0.6, thick=0.05)
        q.parent = e
        a = 0.62 + 0.13 * k
        plate_on(q, (0.16 + 0.17 * k, -1.72 + 0.02 * k, 0.40 + 0.035 * k), (math.cos(a) * 0.98, 0.12, math.sin(a)), (0.1, -1, 0.35))
    # The gilded ridge along its lower edge.
    pts = spline([(0.06, -1.78, 0.3), (0.5, -1.95, 0.5), (1.1, -1.88, 0.72), (1.62, -1.6, 1.0)], 30)
    q = pipe([tuple(p) for p in pts], 0.085, gold(), e)
    for i, point in enumerate(q.data.splines[0].points):
        point.radius = 0.55 + 0.75 * math.sin(math.pi * min(1, i / 29 * 1.15) ** 0.7)
    return e


def crop(png, name, k, center, sheet_name):
    """Cut a render to what is in it and remember where the owl's own origin is."""
    a = pixels(png)
    ys, xs = np.where(a[:, :, 3] > 0.01)
    x0, x1, y0, y1 = max(0, xs.min() - 2), xs.max() + 3, max(0, ys.min() - 2), ys.max() + 3
    h, w = a.shape[:2]
    out = os.path.join(TMP, f'piece-{sheet_name}-{name}.png')
    write_png(a[y0:y1, x0:x1], out)
    # The origin of the scene, in px from the crop's corner.
    ox, oy = w / 2 - center[0] * k - x0, h / 2 + center[1] * k - y0
    with open(out[:-4] + '.json', 'w') as f:
        json.dump([round(float(ox), 1), round(float(oy), 1), k], f)


def shot(name, w, h, k, sheet_name, center=(0, 0), dist=26):
    """Render `w` × `h` units at `k` px a unit into a piece of a sheet."""
    camera(w, h, dist=dist, center=center)
    crop(shoot(f'{sheet_name}-{name}', round(w * k), round(h * k)), name, k, center, sheet_name)


def job_owl(names):
    K = 150
    if not names or 'head' in names:
        reset(130)
        sunlight(0.8, 2.2)
        owl_face()
        shot('head', 5.4, 5.0, K, 'owl', (0, -0.2))
    if not names or 'brow' in names:
        reset(130)
        sunlight(0.8, 2.2)
        owl_brow()
        shot('brow', 5.4, 5.0, K, 'owl', (0, 0.4))


def iris_mat(tint=None):
    """Fibres of light round the pupil, in grey: the stage gives it the colour of the storm."""
    m, nt, b = principled('iris')
    co = nt.nodes.new('ShaderNodeTexCoord')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(co.outputs['Object'], sep.inputs[0])
    an = nt.nodes.new('ShaderNodeMath')
    an.operation = 'ARCTAN2'
    nt.links.new(sep.outputs['Y'], an.inputs[0])
    nt.links.new(sep.outputs['X'], an.inputs[1])
    ln = nt.nodes.new('ShaderNodeVectorMath')
    ln.operation = 'LENGTH'
    flat = nt.nodes.new('ShaderNodeCombineXYZ')
    nt.links.new(sep.outputs['X'], flat.inputs[0])
    nt.links.new(sep.outputs['Y'], flat.inputs[1])
    nt.links.new(flat.outputs[0], ln.inputs[0])
    at = nt.nodes.new('ShaderNodeCombineXYZ')
    sin, cos = nt.nodes.new('ShaderNodeMath'), nt.nodes.new('ShaderNodeMath')
    sin.operation, cos.operation = 'SINE', 'COSINE'
    nt.links.new(an.outputs[0], sin.inputs[0])
    nt.links.new(an.outputs[0], cos.inputs[0])
    nt.links.new(sin.outputs[0], at.inputs[0])
    nt.links.new(cos.outputs[0], at.inputs[1])
    r3 = nt.nodes.new('ShaderNodeMath')
    r3.operation = 'MULTIPLY'
    r3.inputs[1].default_value = 0.5
    nt.links.new(ln.outputs['Value'], r3.inputs[0])
    nt.links.new(r3.outputs[0], at.inputs[2])
    n = node(nt, 'ShaderNodeTexNoise', Scale=9.0, Detail=5.0, Roughness=0.7)
    nt.links.new(at.outputs[0], n.inputs['Vector'])
    fibre = ramp(nt, n.outputs[0], [(0.36, 0.12), (0.52, 0.55), (0.66, 1.0)])
    ring = ramp(nt, ln.outputs['Value'], [(0.0, 1.0), (0.3, 1.0), (0.42, 0.5), (0.52, 0.72), (0.585, 0.16), (0.62, 0.04)])
    col = nt.nodes.new('ShaderNodeMix')
    col.data_type = 'RGBA'
    col.blend_type = 'MULTIPLY'
    col.inputs[0].default_value = 1
    nt.links.new(fibre, col.inputs[6])
    nt.links.new(ring, col.inputs[7])
    b.inputs['Base Color'].default_value = (0, 0, 0, 1)
    b.inputs['Specular IOR Level'].default_value = 0
    out = col.outputs[2]
    if tint:
        out = ramp(nt, out, [(0.0, '#0a2c9c'), (0.3, tint), (0.8, '#dff7ff')])
    nt.links.new(out, b.inputs['Emission Color'])
    b.inputs['Emission Strength'].default_value = 1.7
    return m


def job_eye(_):
    K = 150
    reset(90)
    lathe([(0.64, 0), (0.3, -0.12), (0.0, -0.14)], iris_mat(), None, (0, 0, 0), FRONT)
    shot('iris', 1.5, 1.5, K, 'owl', dist=16)
    # The lid is a whole dome of small feathers with a gold hem; the stage lets it down behind the socket's edge.
    reset(110)
    sunlight(0.75, 1.6)
    ball((0, 0.12, 0), 0.72, marble(), None, (1, 0.32, 1))
    leaf = feather(0.46, 0.36, plume(0.0, root='#777db0', body='#fff0dc', barbs=5), -0.5, cup=0.5, thick=0.03, quill=False)
    for row in range(8):
        z = 0.72 - row * 0.17
        half = math.sqrt(max(0.02, 0.7 ** 2 - (z - 0.1) ** 2))
        for i in range(-4, 5):
            x = (i + 0.5 * (row % 2)) * 0.22
            if abs(x) > half + 0.06 or z - 0.42 < -0.68 + 0.5 * (x / 0.74) ** 2:
                continue
            q = leaf.copy()
            bpy.context.scene.collection.objects.link(q)
            plate_on(q, (x, -0.13 - 0.12 * (1 - (x / 0.72) ** 2) - row * 0.008, z), (x * 0.25, 0, -1), (x * 0.5, -1, 0.25))
    leaf.location = (0, 60, 0)
    pts = spline([(-0.74, -0.2, -0.36), (-0.4, -0.32, -0.62), (0, -0.36, -0.7), (0.4, -0.32, -0.62), (0.74, -0.2, -0.36)], 24)
    pipe([tuple(p) for p in pts], 0.055, gold())
    shot('lid', 1.9, 1.9, K, 'owl', dist=16)


def job_medallion(_):
    """The seal on the gate that counts the storm: twelve sockets for lamps round a well of night."""
    K = 170
    reset(130)
    sunlight(0.85, 1.6)
    lathe([(0.0, -0.04), (0.7, -0.02), (0.72, 0.02)], mat('#0a1040', 0.7, emit=0.25, emit_color='#1a2a8c'), None, (0, 0, 0), FRONT)
    lathe([(0.70, -0.05), (0.72, 0.14), (0.76, 0.17), (0.8, 0.12), (0.82, 0.04)], gold(), None, (0, 0, 0), FRONT)
    lathe([(0.81, 0.05), (0.9, 0.075), (0.99, 0.05)], enamel('#2a45d8', '#0b1660'), None, (0, 0, 0), FRONT)
    lathe([(0.98, 0.04), (1.0, 0.13), (1.06, 0.15), (1.1, 0.08), (1.1, -0.2)], gold(), None, (0, 0, 0), FRONT)
    for i in range(12):
        a = (i + 0.5) / 12 * math.tau
        x, z = math.sin(a) * 0.9, math.cos(a) * 0.9
        lathe([(0.0, 0.0), (0.055, 0.01), (0.065, 0.04), (0.09, 0.03), (0.1, 0.0)], gold(0.14), None, (x, -0.07, z), FRONT)
        ball((x, -0.08, z), 0.058, mat('#10204a', 0.1, coat=1), None, (1, 0.6, 1), 20)
    # Laurel round the rim, open at the top where the chain takes it.
    leaf = petal(0.36, 0.17, gold(0.24), 0.03, 0.9, curl=0.12)
    for i in range(22):
        side = 1 if i % 2 else -1
        a = math.pi + side * (0.12 + (i // 2) * 0.24)
        q = leaf.copy()
        bpy.context.scene.collection.objects.link(q)
        d = Vector((math.sin(a), 0, math.cos(a)))
        along_rim = Vector((math.cos(a) * -side, 0, math.sin(a) * side))
        plate_on(q, d * 1.09 + Vector((0, 0.02, 0)), along_rim * -1 * -1 + d * 0.55, Vector((d.x * 0.3, -1, d.z * 0.3)))
    leaf.location = (0, 60, 0)
    shot('medallion', 3.0, 3.0, K, 'owl', dist=20)


def arm_curve():
    return spline([(0.0, 0, 0.0), (0.8, 0, 0.72), (1.75, 0, 1.12), (2.7, 0, 0.98), (3.35, 0, 0.42)], 40)


def job_arm(_):
    """The leading edge of the right wing, from the shoulder to the wrist: plates of gold over marble. The feathers hang from it."""
    K = 140
    reset(120)
    sunlight(0.8, 2.0)
    pts = arm_curve()
    q = pipe([tuple(p) for p in pts], 0.27, marble())
    for i, point in enumerate(q.data.splines[0].points):
        point.radius = 1.0 - 0.45 * (i / 39)
    n = 13
    for i in range(n):
        u = i / (n - 1)
        k = min(38, round(u * 38))
        at, on = pts[k], (pts[k + 1] - pts[k]).normalized()
        across = Vector((-on.z, 0, on.x))
        size = 0.62 - 0.2 * u
        for v in (0.55, 0.0, -0.55):
            leaf = petal(size, size * 0.72, gold(0.2) if v > 0 else marble(gilt=False), 0.04, -0.2, curl=0.1, cup=0.5)
            plate_on(leaf, at + across * v * size * 0.5 + Vector((0, -0.24 + 0.1 * abs(v) - 0.004 * (n - i), 0)), -on * -1 + across * v * 0.7, Vector((across.x * v * 0.8, -1, across.z * v * 0.8)))
    rail = pipe([(p.x, p.y - 0.2, p.z + 0.2 - 0.06 * (i / 39)) for i, p in enumerate(pts)], 0.075, gold())
    lathe([(0.0, 0.05), (0.24, 0.04), (0.27, 0.1), (0.34, 0.12), (0.38, 0.05), (0.4, -0.2)], gold(), None, tuple(pts[-1] + Vector((0, -0.2, 0))), FRONT)
    ball(tuple(pts[-1] + Vector((0, -0.24, 0))), 0.23, enamel('#4db4ff', '#0b2f9c'), None, (1, 0.6, 1))
    shot('arm', 5.2, 3.2, K, 'owl', (1.7, 0.5), dist=24)


RUNES = [
    [[(-1, 1), (0, -1), (1, 1)], [(-0.5, 0), (0.5, 0)]],
    [[(0, 1), (0, -1)], [(-1, 0.4), (0, 1), (1, 0.4)]],
    [[(-1, -1), (-1, 1), (1, 0), (-1, 0)]],
    [[(-1, 1), (1, 1), (-1, -1), (1, -1)]],
    [[(0, 1), (1, 0), (0, -1), (-1, 0), (0, 1)], [(0, 0.3), (0, -0.3)]]
]
#: The gate, in cells round the middle of the board: the hole and where the pillars stand.
HOLE = (3.06, 2.56)
PILLAR = 3.44


def slab(x0, x1, z0, z1, y0, y1, m, bev=0.04):
    return box(((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), (x1 - x0, y1 - y0, z1 - z0), m, None, bev)


def gate(rune, slim=False):
    """Two fluted pillars, a lintel and a step round a hole of 6 × 5 cells. `slim` is the one for a phone: thin pillars, no wide step."""
    stone, gilt = marble(scale=0.8), gold()
    w, h = HOLE
    q = 0.56 if slim else 1
    X = lambda v: math.copysign(3.06 + (abs(v) - 3.06) * q, v)
    for side in (-1, 1):
        x = X(PILLAR) * side
        # Fluted shaft.
        verts, faces, n, rows = [], [], 96, 24
        for r in range(rows + 1):
            u = r / rows
            rad = 0.335 + 0.02 * math.sin(math.pi * u)
            for i in range(n):
                t = i / n * math.tau
                d = rad - 0.035 * abs(math.sin(t * 8)) ** 0.6
                verts.append((math.cos(t) * d * q, math.sin(t) * d, -h - 0.02 + u * (2 * h + 0.04)))
        faces = [(r * n + i, r * n + (i + 1) % n, (r + 1) * n + (i + 1) % n, (r + 1) * n + i) for r in range(rows) for i in range(n)]
        mesh(verts, faces, stone, True, None, (x, 0, 0))
        for z, flip in ((-h, 1), (h, -1)):
            lathe([(0.0, 0.0), (0.46, 0.0), (0.47, 0.07 * flip), (0.4, 0.11 * flip), (0.42, 0.17 * flip), (0.36, 0.22 * flip), (0.355, 0.3 * flip)], gilt, None, (x, 0, z)).scale = (q, 1, 1)
        # Leaves round the capital.
        for k in range(9):
            t = math.pi + (k + 0.5) / 9 * math.pi
            leaf = petal(0.42, 0.24 * q, gilt, 0.03, 0.4, curl=-0.35)
            plate_on(leaf, (x + math.cos(t) * 0.36 * q, math.sin(t) * 0.36, h - 0.5), (math.cos(t) * 0.1, math.sin(t) * 0.1, 1), (math.cos(t), math.sin(t), 0.1))
        # The tablets with the runes, let into the shaft.
        for k in range(5):
            z = -h + 0.62 + k * 0.9
            slab(x - 0.21 * q, x + 0.21 * q, z - 0.29, z + 0.29, -0.44, -0.2, gilt, 0.05)
            slab(x - 0.17 * q, x + 0.17 * q, z - 0.25, z + 0.25, -0.46, -0.3, night(), 0.03)
            for line in RUNES[(k + (side > 0) * 2) % 5]:
                pipe([(x + px * 0.09 * (0.7 if slim else 1), -0.47, z + pz * 0.15) for px, pz in line], 0.018, rune, None, False, False)
    # The lintel, with a bed in its middle for the medallion.
    slab(-X(3.98), X(3.98), h, h + 0.13, -0.5, 0.4, gilt, 0.04)
    slab(-X(3.9), X(3.9), h + 0.13, h + 0.5, -0.42, 0.4, stone, 0.04)
    for i in range(38):
        x = -3.7 + i * 0.2
        if abs(x) > 1.2:
            slab(x - 0.06, x + 0.06, h + 0.36, h + 0.5, -0.5, -0.3, gilt, 0.02)
    slab(-X(4.06), X(4.06), h + 0.5, h + 0.62, -0.56, 0.4, gilt, 0.04)
    for side in (-1, 1):
        for k in range(3):
            x = side * (1.75 + k * 0.72)
            pipe([(x - 0.24, -0.44, h + 0.25), (x + 0.24, -0.44, h + 0.25)], 0.018, rune, None, False, False)
            ball((x, -0.44, h + 0.25), 0.055, rune, None, (1, 0.5, 1), 16)
    # The step.
    slab(-X(3.98), X(3.98), -h - 0.13, -h, -0.52, 0.4, gilt, 0.04)
    slab(-X(4.12), X(4.12), -h - 0.42, -h - 0.13, -0.6, 0.4, stone, 0.05)
    slab(-X(4.3), X(4.3), -h - 0.7, -h - 0.42, -0.72, 0.4, stone, 0.05)
    slab(-X(4.12), X(4.12), -h - 0.2, -h - 0.15, -0.63, 0.0, gilt, 0.02)
    # A beaded gold line round the hole.
    for i in range(61):
        for z in (-h, h):
            ball((-3 + i * 0.1, -0.5, z), 0.034, gilt, None, (1, 1, 1), 12)
    for i in range(51):
        for x in (-w, w):
            ball((x, -0.34, -2.5 + i * 0.1), 0.03, gilt, None, (1, 1, 1), 12)


def job_frame(names):
    K, W, H, center = 150, 9.0, 7.3, (0, -0.05)
    if not names or 'day' in names:
        reset(140)
        sunlight(0.5, 3.4)
        light((0, -9, 1), (0, 0, 0), 500, 9, (1, 0.96, 0.9))
        gate(glow('#0f2f66', 0.2))
        shot('wide', W, H, K, 'frame', center, dist=34)
    if not names or 'slim' in names:
        reset(140)
        sunlight(0.5, 3.4)
        light((0, -9, 1), (0, 0, 0), 500, 9, (1, 0.96, 0.9))
        gate(glow('#0f2f66', 0.2), True)
        shot('slim', W, H, K, 'frame', center, dist=34)
    for slim in (False, True):
        if names and 'lit' not in names:
            break
        # Only what the runes throw on the stone, on black: laid over the gate as light.
        reset(180, [(-1, '#000000'), (1, '#000000')], 0)
        gate(glow('#ffffff', 26), slim)
        stone = mat('#8f8f95', 0.4)
        for o in bpy.data.objects:
            if o.type in ('MESH', 'CURVE') and not any(m and m.name.startswith('m') and m.node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value > 5 for m in o.data.materials):
                dressed(o, stone)
        bpy.context.scene.render.film_transparent = False
        camera(W, H, dist=34, center=center)
        crop(shoot('frame-lit', round(W * K * 0.5), round(H * K * 0.5)), 'slim-lit' if slim else 'wide-lit', K * 0.5, center, 'frame')


# ---------------------------------------------------------------- the symbols


def spin_y(e, amount=0.5, lift=0.0, tilt=0.0):
    """A turn left and right with a small bow: where it starts is where it ends."""
    def pose(t):
        a = math.sin(t * math.tau)
        e.rotation_euler = (tilt + 0.1 * math.sin(t * math.tau * 2), 0, a * amount)
        e.location = (0, 0, lift * math.sin(t * math.pi) ** 2)
    return pose


def inlay(points, r, m, parent, closed=False):
    return pipe([tuple(p) for p in points], r, m, parent, closed, False)


def sym_coin():
    """A copper drachma with the owl's face on it."""
    e = empty()
    red, edge = mat('#ff7a38', 0.22, 1.0, bump=0.05, scale=5), mat('#ffa45c', 0.18, 1.0)
    lathe([(0.0, 0.06), (0.62, 0.05), (0.68, 0.12), (0.76, 0.17), (0.86, 0.17), (0.92, 0.12), (0.93, 0.0), (0.92, -0.12), (0.86, -0.17), (0.0, -0.17)], red, e, (0, 0, 0), FRONT)
    for i in range(32):
        a = i / 32 * math.tau
        ball((math.cos(a) * 0.81, -0.175, math.sin(a) * 0.81), 0.034, edge, e, (1, 0.7, 1), 14)
    ball((0, -0.03, -0.02), 1, red, e, (0.52, 0.16, 0.5), 48)
    for side in (-1, 1):
        x = 0.22 * side
        lathe([(0.21, 0.0), (0.215, 0.09), (0.18, 0.11), (0.14, 0.05)], edge, e, (x, -0.13, 0.05), FRONT)
        ball((x, -0.17, 0.05), 0.12, mat('#3a0e04', 0.2, coat=1), e, (1, 0.6, 1), 24)
        ball((x - 0.04, -0.25, 0.1), 0.032, glow('#fff2d8', 2), e, (1, 0.5, 1), 12)
        q = petal(0.46, 0.2, edge, 0.05, 0.9, curl=0.1)
        q.parent = e
        plate_on(q, (0.05 * side, -0.24, 0.17), (side, 0.1, 0.62), (0, -1, 0.25))
    q = petal(0.27, 0.17, edge, 0.06, 1.4, curl=-0.15)
    q.parent = e
    q.location = (0, -0.26, 0.06)
    # Three rows of chest feathers, as chevrons: small, they must not read as teeth.
    for row in range(3):
        z, half = -0.22 - 0.11 * row, 0.24 - 0.06 * row
        inlay([(-half, -0.19, z + 0.05), (-half / 2, -0.21, z - 0.03), (0, -0.21, z + 0.03), (half / 2, -0.21, z - 0.03), (half, -0.19, z + 0.05)], 0.02, edge, e)
    return spin_y(e, 0.62), 2.1


def brilliant(r, m, parent, loc=(0, 0, 0), sides=8, crown=0.32, table=0.56, squash=(1, 1)):
    """A cut stone seen from above, facing the viewer."""
    verts, faces = [], []
    n = sides
    def ring(rad, y, off):
        k = len(verts)
        verts.extend((math.cos((i + off) / n * math.tau) * rad * squash[0], y, math.sin((i + off) / n * math.tau) * rad * squash[1]) for i in range(n))
        return k
    a, b, c, d = ring(r * table, -crown * r, 0), ring(r * 0.8, -crown * r * 0.62, 0.5), ring(r, 0, 0), ring(r, 0.08, 0)
    faces.append(tuple(range(a, a + n)))
    for i in range(n):
        j = (i + 1) % n
        faces += [(a + i, a + j, b + i), (b + i, a + j, b + j), (b + i, b + j, c + j), (b + (i - 1) % n, b + i, c + i, ), (b + i, c + j, c + i), (c + i, c + j, d + j, d + i)]
    o = mesh(verts, faces, m, False, parent, loc)
    return o


def sym_ring():
    e = empty()
    torus((0, 0.02, -0.34), 0.54, 0.1, gold(), e)
    torus((0, 0.02, -0.34), 0.54, 0.055, old_gold(), e, arc=1.0).scale = (1.08, 1, 1.08)
    lathe([(0.5, 0.0), (0.62, 0.02), (0.64, 0.12), (0.58, 0.16), (0.52, 0.12)], gold(), e, (0, -0.12, 0.3), FRONT)
    brilliant(0.55, gem('#ff2f74', '#8a0634', '#ffd3e2', 0.62), e, (0, -0.24, 0.3), 9, 0.34, 0.54)
    for i in range(9):
        a = (i + 0.5) / 9 * math.tau
        ball((math.cos(a) * 0.585, -0.27, 0.3 + math.sin(a) * 0.585), 0.066, gold(), e, (1, 1, 1), 16)
    for side in (-1, 1):
        brilliant(0.13, gem('#ffd3e2', '#ff6f9f', '#ffffff', 0.7), e, (side * 0.5, -0.1, -0.12), 6, 0.4, 0.5)
    return spin_y(e, 0.55), 2.1


def sym_chalice():
    e = empty()
    glass = enamel('#1fe0dc', '#046a86')
    lathe([(0.0, -0.05), (0.13, -0.02), (0.36, 0.1), (0.54, 0.36), (0.58, 0.72), (0.56, 0.78), (0.5, 0.72), (0.0, 0.6)], glass, e)
    lathe([(0.555, 0.68), (0.62, 0.7), (0.635, 0.77), (0.62, 0.84), (0.55, 0.84), (0.5, 0.78)], gold(), e)
    lathe([(0.35, 0.02), (0.41, 0.06), (0.5, 0.2), (0.47, 0.22), (0.36, 0.12)], gold(), e)
    lathe([(0.0, -0.94), (0.46, -0.94), (0.5, -0.88), (0.44, -0.8), (0.2, -0.7), (0.1, -0.52), (0.09, -0.4), (0.17, -0.34), (0.17, -0.27), (0.09, -0.2), (0.1, -0.1), (0.2, -0.02), (0.2, 0.02)], gold(), e)
    lathe([(0.42, -0.86), (0.34, -0.76), (0.27, -0.72)], glass, e)
    for i in range(10):
        a = i / 10 * math.tau
        ball((math.cos(a) * 0.61, math.sin(a) * 0.61, 0.77), 0.036, gold(), e, (1, 1, 1), 12)
    for i in range(6):
        a = -math.pi / 2 + i / 6 * math.tau
        ball((math.cos(a) * 0.55, math.sin(a) * 0.55, 0.44), 0.095, gem('#ffe27a', '#e08a10', '#ffffff', 0.7), e, (1, 1, 1.3), 24)
    for side in (-1, 1):
        inlay(spline([(side * 0.55, 0, 0.62), (side * 0.86, 0, 0.66), (side * 0.93, 0, 0.36), (side * 0.7, 0, 0.12), (side * 0.42, 0, 0.1)], 24), 0.05, gold(), e)
        ball((side * 0.9, 0, 0.62), 0.075, gold(), e, (1, 1, 1), 16)
    ball((0, 0, 0.72), 0.5, mat('#d8fffb', 0.05, coat=1, emit=0.6), e, (1, 1, 0.24))
    e.rotation_euler = (0.12, 0, 0)
    return spin_y(e, 0.6, tilt=0.14), 2.1


def sym_laurel():
    e = empty()
    greens = [enamel('#37e26a', '#046a35'), enamel('#1fc455', '#034f2b')]
    for side in (-1, 1):
        pts = [Vector((math.sin(a) * 0.7 * side, 0, math.cos(a) * 0.72)) for a in [math.pi - k / 30 * 2.62 for k in range(31)]]
        inlay(pts, 0.035, old_gold(), e)
        for k in range(9):
            i = 2 + round(k / 8 * 27)
            at = pts[i]
            on = (pts[min(30, i + 1)] - pts[max(0, i - 1)]).normalized()
            out = Vector((at.x, 0, at.z)).normalized()
            for v, w in ((1, 0.62), (-1, 0.62)):
                size = 0.5 - 0.013 * k
                q = petal(size, size * 0.5, greens[(k + (v > 0)) % 2], 0.045, 0.7, curl=0.12, cup=0.6)
                q.parent = e
                plate_on(q, at + Vector((0, -0.03 * v - 0.05, 0)), on * 1.0 + out * v * w, (out.x * v * 0.3, -1, out.z * v * 0.3))
        for k in range(4):
            at = pts[5 + k * 7]
            ball((at.x * 1.02, -0.17, at.z * 1.02), 0.066, mat('#ffcf5a', 0.15, 1.0), e, (1, 1, 1), 18)
    # The bow.
    for side in (-1, 1):
        inlay(spline([(0, -0.18, -0.74), (side * 0.22, -0.24, -0.56), (side * 0.36, -0.2, -0.72), (side * 0.16, -0.2, -0.84), (0, -0.18, -0.74)], 24), 0.045, gold(), e)
        q = petal(0.36, 0.15, gold(), 0.03, 0.2)
        q.parent = e
        plate_on(q, (side * 0.03, -0.16, -0.74), (side * 0.6, 0, -1), (0, -1, 0.1))
    ball((0, -0.22, -0.74), 0.1, gold(), e)
    return spin_y(e, 0.6), 2.14


def sym_lyre():
    e = empty()
    body = enamel('#b45cff', '#4a0d9c')
    for side in (-1, 1):
        pts = spline([(side * 0.1, 0, -0.66), (side * 0.56, 0, -0.5), (side * 0.7, 0, -0.02), (side * 0.46, 0, 0.36), (side * 0.52, 0, 0.7), (side * 0.78, 0, 0.8), (side * 0.8, 0, 0.6)], 40)
        for m, r, y in ((gold(), 0.155, 0.05), (body, 0.125, -0.07)):
            q = pipe([(p.x, y, p.z) for p in pts], r, m, e)
            for i, point in enumerate(q.data.splines[0].points):
                point.radius = 1.12 - 0.62 * (i / 39) ** 1.5
        ball((side * 0.79, -0.03, 0.6), 0.1, gold(), e, (1, 1, 1), 24)
    o = lathe([(0.0, -0.17), (0.2, -0.16), (0.38, -0.08), (0.42, 0.0), (0.38, 0.08), (0.2, 0.18), (0.0, 0.19)], body, e, (0, 0, -0.62), FRONT)
    o.scale = (1.15, 0.8, 1)
    torus((0, 0, -0.62), 0.42, 0.05, gold(), e).scale = (1.15, 0.8, 1)
    ball((0, -0.17, -0.6), 0.14, gem('#ffe27a', '#e08a10', '#ffffff', 0.8), e, (1, 0.6, 1), 30)
    pipe([(-0.62, -0.02, 0.44), (0.62, -0.02, 0.44)], 0.065, gold(), e, False, False)
    for side in (-1, 1):
        ball((side * 0.64, -0.02, 0.44), 0.1, gold(), e, (1, 1, 1), 20)
    for i in range(5):
        x = (i - 2) * 0.115
        pipe([(x, -0.06, 0.44), (x * 0.8, -0.12, -0.4)], 0.018, mat('#fff0c0', 0.2, 1.0, emit=0.35), e, False, False)
    return spin_y(e, 0.6), 2.1


def sym_helm():
    e = empty()
    steel, crest = silver(), enamel('#2f6bff', '#0a1c94')
    # The dome and cheeks, cut open for the face.
    seg, rows = 72, 40
    verts, faces = [], []
    def gone(t, z):
        x = math.sin(t)
        if math.cos(t) < 0.2:
            return False
        eye = ((abs(x) - 0.4) / 0.3) ** 2 + ((z - 0.0) / 0.17) ** 2 < 1
        slit = abs(x) < 0.13 + max(0, -z - 0.3) * 0.18 and z < -0.12
        return eye or slit
    for r in range(rows + 1):
        u = r / rows
        z = 0.72 - 1.5 * u
        rad = 0.62 * math.sqrt(max(0.0, 1 - max(0, (z - 0.05) / 0.68) ** 2)) if z > 0.05 else 0.62 + 0.05 * math.sin((0.05 - z) * 3) - 0.1 * max(0, -z - 0.45)
        for i in range(seg):
            t = i / seg * math.tau
            verts.append((math.sin(t) * rad * 0.98, -math.cos(t) * rad * 1.1, z - 0.12 * max(0, math.cos(t)) * u))
    for r in range(rows):
        for i in range(seg):
            t = (i + 0.5) / seg * math.tau
            if not gone(t, 0.72 - 1.5 * (r + 0.5) / rows):
                faces.append((r * seg + i, r * seg + (i + 1) % seg, (r + 1) * seg + (i + 1) % seg, (r + 1) * seg + i))
    o = mesh(verts, faces, steel, True, e)
    sm = o.modifiers.new('sm', 'SMOOTH')
    sm.factor, sm.iterations = 0.6, 6
    so = o.modifiers.new('so', 'SOLIDIFY')
    so.thickness = 0.06
    ball((0, 0.04, -0.12), 0.56, mat('#070b24', 0.5), e, (1, 1, 1.15))
    for side in (-1, 1):
        inlay(spline([(side * 0.12, -0.7, -0.1), (side * 0.36, -0.66, 0.2), (side * 0.6, -0.36, 0.1), (side * 0.52, -0.5, -0.13), (side * 0.2, -0.68, -0.2)], 26), 0.034, gold(), e)
        ball((side * 0.25, -0.56, -0.02), 0.055, glow('#8ad8ff', 5), e, (1.3, 0.5, 0.8), 16)
    q = petal(0.62, 0.2, gold(), 0.06, 0.6, curl=-0.05)
    q.parent = e
    q.location = (0, -0.68, 0.42)
    # The crest: a fan of blue plumes on a gold comb.
    inlay([(0, -math.cos(a) * 0.66, 0.06 + math.sin(a) * 0.74) for a in [0.75 + k / 20 * 2.3 for k in range(21)]], 0.06, gold(), e)
    for k in range(17):
        a = 0.62 + k / 16 * 2.5
        for side in (-1, 1):
            q = petal(0.52, 0.24, crest, 0.05, -0.2, curl=0.05 * side, cup=0.4)
            q.parent = e
            d = Vector((side * 0.1, -math.cos(a), math.sin(a)))
            plate_on(q, (0.03 * side, -math.cos(a) * 0.68, 0.06 + math.sin(a) * 0.76), d, (side, -0.2, 0))
    e2 = empty()
    e.parent = e2
    e.rotation_euler = (0, 0, 0.5)
    e.scale = (0.94,) * 3
    e.location = (-0.02, 0, -0.2)
    return spin_y(e2, 0.5), 2.2


def point(e, a, start, long, wide, high, y, m, base=0.0):
    """One ray of a star: two facets meeting in a ridge, from `start` to `long` along the angle `a`."""
    d, p = Vector((math.sin(a), 0, math.cos(a))), Vector((math.cos(a), 0, -math.sin(a)))
    at = lambda u, v, h: d * u + p * v + Vector((0, y - h, 0))
    waist = start + (long - start) * 0.18
    verts = [at(start, 0, high), at(long, 0, 0.02), at(waist, wide / 2, 0), at(waist, -wide / 2, 0), at(start, 0, -0.1), at(start, wide * 0.3, 0), at(start, -wide * 0.3, 0)]
    return mesh(verts, [(0, 1, 2), (0, 3, 1), (4, 2, 1), (4, 1, 3), (0, 2, 5), (0, 6, 3)], m, False, e)


def sym_sun():
    e = empty()
    hot = mat('#ffc21f', 0.18, 0.75, emit=0.3, emit_color='#ff9a00', coat=0.6)
    for i in range(12):
        point(e, i / 12 * math.tau, 0.45, 1.0, 0.36, 0.16, 0.0, mat('#ffc629', 0.2, 0.8, emit=0.28, emit_color='#ffa000', coat=0.5))
        point(e, (i + 0.5) / 12 * math.tau, 0.45, 0.86, 0.3, 0.12, 0.08, mat('#ff7a14', 0.24, 0.7, emit=0.3, emit_color='#ff5000', coat=0.5))
    lathe([(0.5, -0.1), (0.62, 0.02), (0.6, 0.12), (0.52, 0.14), (0.48, 0.08)], gold(), e, (0, -0.02, 0), FRONT)
    ball((0, -0.02, 0), 0.52, hot, e, (1, 0.42, 1), 64)
    dark = mat('#7a2a00', 0.4)
    for side in (-1, 1):
        # Sleepy lids, brows and cheeks.
        inlay(spline([(side * 0.09, -0.245, 0.07), (side * 0.18, -0.235, 0.025), (side * 0.28, -0.2, 0.07)], 14), 0.021, dark, e)
        inlay(spline([(side * 0.05, -0.25, 0.17), (side * 0.18, -0.235, 0.24), (side * 0.33, -0.175, 0.18)], 14), 0.026, hot, e)
        ball((side * 0.26, -0.18, -0.1), 0.085, mat('#ff7a2a', 0.3, emit=0.4), e, (1, 0.4, 1), 20)
    inlay(spline([(0, -0.27, 0.16), (0.0, -0.31, -0.02), (0.045, -0.29, -0.05)], 12), 0.032, hot, e)
    inlay(spline([(-0.16, -0.225, -0.16), (0, -0.235, -0.235), (0.16, -0.225, -0.16)], 14), 0.024, dark, e)
    def pose(t):
        a = math.sin(t * math.tau)
        e.rotation_euler = (0.08 * math.sin(t * math.tau * 2), t * math.tau / 12, a * 0.5)
    return pose, 2.1


def sym_star():
    e = empty()
    for i in range(4):
        point(e, (i + 0.5) / 4 * math.tau, 0.1, 0.8, 0.44, 0.24, 0.08, mat('#ffc23a', 0.16, 1.0, emit=0.12, emit_color='#ff9a00'))
        ball((math.sin((i + 0.5) / 4 * math.tau) * 0.84, 0.05, math.cos((i + 0.5) / 4 * math.tau) * 0.84), 0.07, gold(), e, (1, 1, 1), 16)
    for i in range(4):
        point(e, i / 4 * math.tau, 0.1, 1.02, 0.52, 0.3, -0.02, gem('#a9d2ff', '#4a64e8', '#ffffff', 0.6))
    lathe([(0.3, -0.05), (0.42, 0.0), (0.42, 0.1), (0.37, 0.13), (0.32, 0.08)], gold(), e, (0, -0.24, 0), FRONT)
    brilliant(0.34, gem('#6fc3ff', '#1c3fd0', '#ffffff', 0.7), e, (0, -0.3, 0), 8, 0.34, 0.5)
    return spin_y(e, 0.6), 2.1


def sym_scatter():
    """The gate itself: doors open on the storm, wings on either side."""
    e = empty()
    stone, gilt = marble(gilt=False), gold()
    slab_ = lambda *a: setattr(slab(*a), 'parent', e)
    for side in (-1, 1):
        slab_(side * 0.5 - 0.1, side * 0.5 + 0.1, -0.62, 0.2, -0.16, 0.12, stone, 0.03)
        slab_(side * 0.5 - 0.14, side * 0.5 + 0.14, -0.72, -0.6, -0.2, 0.14, gilt, 0.02)
        slab_(side * 0.5 - 0.14, side * 0.5 + 0.14, 0.18, 0.28, -0.2, 0.14, gilt, 0.02)
        for k in range(5):
            q = petal(0.74 - 0.09 * k, 0.24, gilt if k == 0 else mat('#fff3dc', 0.3, coat=0.4), 0.04, 0.0, curl=0.04, cup=0.5)
            q.parent = e
            a = 0.95 - k * 0.4
            plate_on(q, (side * 0.52, 0.1 - 0.03 * k, 0.16 - k * 0.1), (side * math.cos(a), 0, math.sin(a)), (0, -1, 0.1))
        # A leaf of the door, swung open.
        d = box((side * 0.36, -0.2, -0.17), (0.05, 0.34, 0.78), gilt, e, 0.02)
    inlay([(math.cos(a) * 0.5, -0.04, 0.26 + math.sin(a) * 0.5) for a in [k / 24 * math.pi for k in range(25)]], 0.12, stone, e)
    inlay([(math.cos(a) * 0.38, -0.12, 0.26 + math.sin(a) * 0.38) for a in [k / 24 * math.pi for k in range(25)]], 0.035, gilt, e)
    inlay([(math.cos(a) * 0.63, -0.08, 0.26 + math.sin(a) * 0.63) for a in [k / 24 * math.pi for k in range(25)]], 0.04, gilt, e)
    # The storm in the opening.
    m, nt, b = principled('storm')
    co = nt.nodes.new('ShaderNodeTexCoord')
    n = node(nt, 'ShaderNodeTexNoise', Scale=2.6, Detail=6.0, Distortion=2.4)
    nt.links.new(co.outputs['Object'], n.inputs['Vector'])
    col = ramp(nt, n.outputs[0], [(0.3, '#5a18d8'), (0.46, '#b13cff'), (0.54, '#ff8af0'), (0.62, '#ffffff')])
    b.inputs['Base Color'].default_value = (0, 0, 0, 1)
    nt.links.new(col, b.inputs['Emission Color'])
    b.inputs['Emission Strength'].default_value = 1.5
    pts = [(-0.42, 0.06, -0.66)] + [(math.cos(a) * 0.42, 0.06, 0.26 + math.sin(a) * 0.42) for a in [math.pi - k / 20 * math.pi for k in range(21)]] + [(0.42, 0.06, -0.66)]
    mesh(pts, [tuple(range(len(pts)))], m, False, e)
    inlay([(0.1, -0.1, 0.52), (-0.14, -0.14, 0.12), (0.06, -0.14, 0.1), (-0.1, -0.1, -0.34)], 0.045, glow('#ffffff', 5), e)
    # The keystone looks at you.
    ball((0, -0.18, 0.76), 0.17, gilt, e, (1, 0.6, 1.1), 32)
    ball((0, -0.29, 0.77), 0.09, glow('#6fe0ff', 3), e, (1, 0.5, 1), 24)
    # Its name.
    slab_(-0.74, 0.74, -0.96, -0.58, -0.36, -0.16, gilt, 0.05)
    slab_(-0.69, 0.69, -0.91, -0.63, -0.4, -0.2, mat('#5a16c8', 0.25, coat=1, emit=0.2), 0.03)
    text('BONUS', 0.3, mat('#fff0c0', 0.25, 0.3, emit=0.5), 0.03, 0.01, 0.004, FACE, e, (0, -0.43, -0.77), 1.04)
    return spin_y(e, 0.42), 2.24


SYMBOLS = {'coin': sym_coin, 'ring': sym_ring, 'chalice': sym_chalice, 'laurel': sym_laurel, 'lyre': sym_lyre, 'helm': sym_helm, 'sun': sym_sun, 'star': sym_star, 'scatter': sym_scatter}
FRAMES = 12


def job_sym(names):
    """Twelve frames of a turn per symbol, 4 × 3 on a sheet; the first one is the symbol at rest."""
    for name in names or SYMBOLS:
        reset(96)
        sunlight(0.8)
        pose, size = SYMBOLS[name]()
        camera(size)
        paths = []
        for i in range(1 if QUICK else FRAMES):
            pose(i / FRAMES)
            bpy.context.view_layer.update()
            paths.append(shoot(f'sym-{name}-{i:02d}', 224, 224))
        if not QUICK:
            sheet(paths, 4, f'sym-{name}', 82)


#: The storm in an egg, by what it multiplies with: ×2, ×5, ×10, ×25, ×100 and up.
EGGS = [('#5cc8ff', '#0a49c8', '#d8f4ff'), ('#b27bff', '#4a14c8', '#efdcff'), ('#ffc23a', '#c8600a', '#fff2c0'), ('#ff5a4a', '#a80a2a', '#ffd8c0'), ('#ffffff', '#ff7ad8', '#ffffff')]


def egg_point(u, t, size=0.8):
    """On the shell: `u` 0 at the top to 1 at the bottom, `t` round it."""
    a = u * math.pi
    z = math.cos(a)
    r = math.sin(a) * (0.79 - 0.13 * z)
    return Vector((math.cos(t) * r * size, math.sin(t) * r * size, z * 1.02 * size))


def egg_shell(m, parent, keep=None, seg=64, rows=48):
    verts = [egg_point(r / rows, i / seg * math.tau) for r in range(rows + 1) for i in range(seg)]
    faces = [(r * seg + i, r * seg + (i + 1) % seg, (r + 1) * seg + (i + 1) % seg, (r + 1) * seg + i) for r in range(rows) for i in range(seg)
             if keep is None or keep(r / rows, i / seg)]
    return mesh(verts, faces, m, True, parent)


def storm_glass(color, deep, light_, seed):
    m, nt, b = principled('stormglass')
    co = nt.nodes.new('ShaderNodeTexCoord')
    at = nt.nodes.new('ShaderNodeVectorMath')
    at.operation = 'ADD'
    at.inputs[1].default_value = (seed * 3.7, seed * 1.9, 0)
    nt.links.new(co.outputs['Object'], at.inputs[0])
    n = node(nt, 'ShaderNodeTexNoise', Scale=1.7, Detail=7.0, Roughness=0.6, Distortion=2.2)
    nt.links.new(at.outputs[0], n.inputs['Vector'])
    col = ramp(nt, n.outputs[0], [(0.3, deep), (0.5, color), (0.62, color), (0.72, light_)])
    lw = nt.nodes.new('ShaderNodeLayerWeight')
    lw.inputs['Blend'].default_value = 0.35
    col = mix(nt, ramp(nt, lw.outputs['Facing'], [(0.35, 0.0), (1.0, 0.9)]), col, deep)
    b.inputs['Base Color'].default_value = (0.01, 0.01, 0.03, 1)
    nt.links.new(col, b.inputs['Emission Color'])
    b.inputs['Emission Strength'].default_value = 1.0
    b.inputs['Roughness'].default_value = 0.08
    b.inputs['Coat Weight'].default_value = 1
    b.inputs['Coat Roughness'].default_value = 0.02
    return m


def nest(e):
    """Four gold claws hold the egg from below, on a ring."""
    torus((0, 0, -0.77), 0.3, 0.06, gold(), e, (0, 0, 0))
    for k in range(6):
        t = -math.pi / 2 + (k + 0.5) / 6 * math.tau
        pts = [egg_point(1 - u * 0.36, t) * 1.05 + Vector((0, 0, -0.02)) for u in [i / 12 for i in range(3, 13)]]
        q = pipe([tuple(p) for p in pts], 0.075, gold(), e)
        for i, pt in enumerate(q.data.splines[0].points):
            pt.radius = 1.15 - 0.85 * i / 9


def job_eggs(_):
    """The five storm eggs, and the two halves of a white shell the stage tints when one hatches."""
    K = 124
    for i, (color, deep, light_) in enumerate(EGGS):
        reset(110)
        sunlight(0.62)
        e = empty((0, 0, 0.04))
        egg_shell(storm_glass(color, deep, light_, i + 1), e)
        rnd = random.Random(i * 7 + 3)
        def bolt(u, t, steps, down, r):
            pts = []
            for k in range(steps):
                pts.append(egg_point(u, t) * 1.004)
                if k and r > 0.009 and rnd.random() < 0.6:
                    bolt(u, t, 3, down * 0.8, r * 0.6)
                u += down * rnd.uniform(0.4, 1.3)
                t += rnd.uniform(0.12, 0.42) * (1 if k % 2 else -1)
            inlay(pts, r, glow('#ffffff', 4), e)
        for side in (-1, 1):
            bolt(0.2, -math.pi / 2 + side * 0.62, 7, 0.075, 0.013)
        nest(e)
        e.rotation_euler = (0.1, 0.0, 0.0)
        shot(f'egg-{i}', 2.2, 2.2, K, 'symbols', dist=14)
    zig = lambda v: 0.5 + 0.17 * (abs((v * 9) % 1 - 0.5) - 0.25) * (1.4 + math.sin(v * 21)) + 0.03 * math.sin(v * 13)
    for name, keep in (('shell-top', lambda u, v: u < zig(v)), ('shell-bottom', lambda u, v: u > zig(v))):
        reset(110)
        sunlight(0.8)
        e = empty((0, 0, 0.04))
        o = egg_shell(mat('#f4f2ff', 0.12, coat=1, emit=0.25), e, keep, 220, 130)
        so = o.modifiers.new('so', 'SOLIDIFY')
        so.thickness = 0.05
        if name == 'shell-bottom':
            nest(e)
        e.rotation_euler = (0.16, 0, 0)
        shot(name, 2.2, 2.2, K, 'symbols', dist=14)


def job_chick(_):
    """What hatches: an owlet of light, four beats of its wings. White, so that the stage can give it its egg's colour."""
    K = 120
    for f, lift in enumerate((0.95, 0.35, -0.45, 0.2)):
        reset(90, [(-1, '#5a6ad0'), (1, '#ffffff')], 0.9)
        sunlight(0.5)
        e = empty()
        body = mat('#f4f7ff', 0.5, emit=0.55, emit_color='#dbe6ff')
        ball((0, 0, -0.1), 0.42, body, e, (1, 0.9, 1.08), 40)
        ball((0, -0.06, 0.32), 0.38, body, e, (1.12, 0.92, 0.92), 40)
        for side in (-1, 1):
            q = petal(0.3, 0.2, body, 0.05, 1.2)
            q.parent = e
            plate_on(q, (side * 0.2, -0.05, 0.55), (side * 0.6, 0, 1), (0, -1, 0.2))
            ball((side * 0.165, -0.37, 0.34), 0.135, mat('#ffffff', 0.3, emit=0.9), e, (1, 0.5, 1), 28)
            ball((side * 0.15, -0.43, 0.335), 0.082, mat('#101a4c', 0.1, coat=1), e, (1, 0.5, 1), 24)
            ball((side * 0.15 - 0.03, -0.475, 0.37), 0.024, glow('#ffffff', 4), e, (1, 0.5, 1), 12)
            for k in range(5):
                a = lift - k * 0.27
                q = petal(0.78 - 0.08 * k, 0.24, body, 0.04, 0.0, curl=0.06, cup=0.4)
                q.parent = e
                plate_on(q, (side * 0.3, 0.02 + 0.02 * k, 0.05 - 0.05 * k), (side * math.cos(a), 0, math.sin(a)), (0, -1, 0.2))
        q = petal(0.17, 0.12, mat('#ffc24a', 0.25, 0.4, emit=0.5), 0.06, 1.4, curl=-0.2)
        q.parent = e
        q.location = (0, -0.44, 0.28)
        for k in range(3):
            q = petal(0.34, 0.15, body, 0.03, 0.2)
            q.parent = e
            plate_on(q, (0, 0.05, -0.42), ((k - 1) * 0.5, 0, -1), (0, -1, 0))
        shot(f'chick-{f}', 2.5, 2.4, K, 'symbols', dist=14)


# ---------------------------------------------------------------- letters


def fat(body, size, m, depth, grow, parent, loc, spacing):
    """Lettering made `grow` heavier all round: copies on a small circle. A curve's own offset throws spikes in tight corners."""
    n = 40 if size > 1.1 else 24
    for i in range(n):
        a = i / n * math.tau
        text(body, size, m, depth, 0.012, 0.0, FACE, parent, (loc[0] + math.cos(a) * grow, loc[1], loc[2] + math.sin(a) * grow), spacing, 2)


def lettering(body, size, face, parent=None, loc=(0, 0, 0), spacing=1.0, grow=0.035, depth=0.16):
    """Night blue at the back, a gold edge, the face in front."""
    fat(body, size, mat('#0c1250', 0.35, coat=0.6), depth + 0.12, grow + 0.06, parent, (loc[0], 0.22 + loc[1], loc[2]), spacing)
    fat(body, size, gold(0.16), depth, grow * 0.5 + 0.022, parent, (loc[0], 0.06 + loc[1], loc[2]), spacing)
    return text(body, size, face, depth, 0.045, -0.032, FACE, parent, (loc[0], -0.04 + loc[1], loc[2]), spacing, 6)


def face_gold(): return mat('#ffd05a', 0.24, 0.55, coat=0.8, emit=0.2, emit_color='#ff9a1a')
def face_ivory(): return mat('#fff6e2', 0.22, coat=1, emit=0.16)


def lettering_light():
    sunlight(0.75, 1.1)
    light((0, -6, 5), (0, 0, 0), 240, 4, (1, 0.95, 0.86))


def extent():
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    xs = [(q.matrix_world @ Vector(v)).x for q in bpy.data.objects if q.type == 'FONT' for v in q.evaluated_get(dg).bound_box]
    return min(xs), max(xs)


GLYPHS = '0123456789.,×KmBT+/'


def job_glyphs(_):
    """Every character the game counts with, in two metals: `g` gold for money, `i` ivory for multipliers. Origin on the baseline, middle."""
    K = 104
    for key, face in (('g', face_gold), ('i', face_ivory)):
        for i, ch in enumerate(GLYPHS):
            reset(80)
            lettering_light()
            lettering(ch, 1.0, face(), grow=0.026)
            for q in bpy.data.objects:
                if q.type == 'FONT':
                    q.data.align_y = 'BOTTOM_BASELINE'
                    q.location.z -= 0.36
            shot(f'{key}{i:02d}', 1.4, 1.4, K, 'letters', dist=12)


TITLES = {
    'big': ('Big Win', '#ffd05a'), 'mighty': ('Mighty Win', '#7fd8ff'), 'divine': ('Divine Win', '#d39bff'), 'aether': ('Aether Win', '#ff8a6a'), 'max': ('Max Win', '#ffffff'),
    'free': ('Free Spins', '#ffd05a'), 'super': ('Super Spins', '#ff9ad8'), 'more': ('+8 Spins', '#9dffb0'), 'total': ('Storm Over', '#ffd05a')
}


def job_titles(names):
    for key, (body, color) in TITLES.items():
        if names and key not in names:
            continue
        reset(90)
        lettering_light()
        lettering(body, 1.3, mat(color, 0.22, 0.25, coat=1, emit=0.22), grow=0.03)
        a, b = extent()
        shot(f'title-{key}', b - a + 0.5, 2.0, 124, 'letters', ((a + b) / 2 * 0, 0), dist=20)


def logo(parent=None):
    e = empty(parent=parent)
    lettering('Aether', 1.72, face_ivory(), e, (0, 0, 0.62), 1.0, 0.045, 0.2)
    lettering('Gates', 1.72, face_gold(), e, (0, -0.05, -0.72), 1.02, 0.045, 0.2)
    for side in (-1, 1):
        for k in range(6):
            q = feather(1.5 - 0.17 * k, 0.4, plume(0.26, root='#a9aed6', barbs=9), 0.2, cup=0.5)
            q.parent = e
            a = 0.62 - k * 0.27
            plate_on(q, (side * (2.05 - 0.02 * k), 0.26 + 0.03 * k, -0.45 - 0.11 * k), (side * math.cos(a), 0, math.sin(a)), (0, -1, 0.15))
    return e


def job_logo(_):
    reset(130)
    lettering_light()
    light((0, 5, 4), (0, 0, 0), 500, 4, (1, 0.86, 0.62))
    logo()
    shot('logo', 8.0, 4.0, 110, 'letters', dist=22)


def job_feathers(_):
    """The four feathers the wings, the chest and the curtain are laid with: root at the top, tip down."""
    for name, length, width, tip in (('primary', 4.6, 0.98, 0.2), ('secondary', 3.0, 1.0, 0.0), ('covert', 1.7, 0.95, -0.4), ('scale', 1.0, 0.86, -0.7)):
        reset(120)
        sunlight(0.85, 1.0 if length < 2 else 1.7)
        feather(length, width, plume(0.17 if length > 2 else 0.2, barbs=length * 8), tip, lean=0.16 if length > 2 else 0, cup=0.62,
                splits=(0.52, -0.7, 0.83) if length > 4 else (-0.6, 0.76) if length > 2 else ())
        shot(f'feather-{name}', 1.4, length + 0.3, 150, 'owl', (0, -length / 2), dist=20)


# ---------------------------------------------------------------- the sky


def vapour(density=9.0, glow_=0.0, color='#ffffff', glow_color='#9fb4ff', height=2.0):
    """What a cloud is made of. Its own noise eats the edge, so no two puffs look rounded off."""
    def make():
        m = bpy.data.materials.new('vapour')
        m.use_nodes = True
        nt = m.node_tree
        nt.nodes.clear()
        out = nt.nodes.new('ShaderNodeOutputMaterial')
        v = nt.nodes.new('ShaderNodeVolumePrincipled')
        nt.links.new(v.outputs[0], out.inputs['Volume'])
        v.inputs['Color'].default_value = lin(color)
        v.inputs['Anisotropy'].default_value = 0.25
        if glow_:
            v.inputs['Emission Color'].default_value = lin(glow_color)
            v.inputs['Emission Strength'].default_value = glow_
        info = nt.nodes.new('ShaderNodeVolumeInfo')
        co = nt.nodes.new('ShaderNodeTexCoord')
        n = node(nt, 'ShaderNodeTexNoise', Scale=3.6 / height, Detail=10.0, Roughness=0.58)
        nt.links.new(co.outputs['Object'], n.inputs['Vector'])
        # Dense inside, eaten away towards the surface.
        eat = nt.nodes.new('ShaderNodeMath')
        eat.operation = 'MULTIPLY_ADD'
        eat.inputs[1].default_value = 1.9
        eat.inputs[2].default_value = -0.82
        nt.links.new(info.outputs['Density'], eat.inputs[0])
        add = nt.nodes.new('ShaderNodeMath')
        nt.links.new(eat.outputs[0], add.inputs[0])
        nt.links.new(n.outputs[0], add.inputs[1])
        edge = nt.nodes.new('ShaderNodeMapRange')
        edge.inputs['From Min'].default_value = 0.12
        edge.inputs['From Max'].default_value = 0.5
        edge.inputs['To Max'].default_value = density / height * 2
        nt.links.new(add.outputs[0], edge.inputs['Value'])
        nt.links.new(edge.outputs[0], v.inputs['Density'])
        return m
    return cached(('vapour', density, glow_, color, glow_color, height), make)


def cloud(loc, width, height, m=None, seed=0, depth=None, puffs=26, voxels=180):
    """A heap of cumulus: balls melted into one volume, soft towards the outside."""
    rnd = random.Random(seed)
    depth = depth or width * 0.4
    bm = bmesh.new()
    for i in range(puffs):
        u = rnd.uniform(-1, 1)
        top = (1 - abs(u) ** 1.7)
        r = rnd.uniform(0.17, 0.34) * height * (0.55 + 0.75 * top)
        at = Vector((u * width / 2, rnd.uniform(-0.5, 0.5) * depth * (0.4 + 0.6 * top), rnd.uniform(0, 1) ** 1.2 * height * 0.72 * top + r * 0.3))
        bmesh.ops.create_icosphere(bm, subdivisions=3, radius=r, matrix=Matrix.Translation(at) @ Matrix.Diagonal((1.25, 1.1, 1, 1)))
    me = bpy.data.meshes.new('cloud')
    bm.to_mesh(me)
    bm.free()
    src = bpy.data.objects.new('cloud-shape', me)
    bpy.context.scene.collection.objects.link(src)
    src.hide_render = True
    vol = bpy.data.volumes.new('cloud')
    o = bpy.data.objects.new('cloud', vol)
    bpy.context.scene.collection.objects.link(o)
    o.location = loc
    src.location = loc
    mv = o.modifiers.new('mv', 'MESH_TO_VOLUME')
    mv.object = src
    mv.resolution_mode = 'VOXEL_AMOUNT'
    mv.voxel_amount = voxels if not QUICK else 90
    mv.interior_band_width = height * 0.22
    mv.density = 1
    vol.materials.append(m or vapour(height=height))
    return o


def job_clouds(names):
    """Loose clouds the stage lets drift by, from a wisp to a bank."""
    K = 120
    for i, (w, h, seed, puffs) in enumerate(((5.2, 1.7, 3, 26), (3.6, 1.5, 8, 18), (7.6, 2.0, 21, 44))):
        if names and str(i) not in names:
            continue
        sc = reset(140)
        sc.cycles.volume_bounces = 6
        sc.cycles.volume_step_rate = 1
        light((-7, -4, 9), (0, 0, 0), 9000, 1.5, (1, 0.93, 0.82))
        light((8, -5, 0), (0, 0, 0), 900, 8, (0.55, 0.72, 1))
        cloud((0, 0, -h * 0.35), w, h, None, seed, puffs=puffs)
        shot(f'cloud-{i}', w + 1.6, h + 1.2, K, 'clouds', dist=24)


def far(m, tint, amount):
    """The same material, further off: the air in between tints it."""
    def make():
        q = m.copy()
        nt = q.node_tree
        out = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL')
        src = out.inputs['Surface'].links[0].from_socket
        em = nt.nodes.new('ShaderNodeEmission')
        em.inputs[0].default_value = lin(tint)
        mx = nt.nodes.new('ShaderNodeMixShader')
        mx.inputs[0].default_value = amount
        nt.links.new(src, mx.inputs[1])
        nt.links.new(em.outputs[0], mx.inputs[2])
        nt.links.new(mx.outputs[0], out.inputs['Surface'])
        return q
    return cached(('far', m.name, tint, amount), make)


def island(loc, r, m, green, seed):
    """A floating rock, flat on top, and what grows over its edge."""
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=6, radius=1)
    for v in bm.verts:
        c = v.co
        flat = math.hypot(c.x, c.y)
        if c.z > 0:
            c.z = 0.05 * (1 - flat)
        else:
            c.z = c.z * 1.35 * (1 - 0.25 * flat)
            c.x *= 1 + 0.35 * c.z * 0.4
            c.y *= 1 + 0.35 * c.z * 0.4
        d = Vector((c.x * 1.7 + seed, c.y * 1.7, c.z * 1.1))
        n1 = noise.ridged_multi_fractal(d * 1.6, 1.0, 2.1, 6, 1.0, 2.0) - 1.2
        k = 0.13 if c.z < -0.02 else 0.02
        c += c.normalized() * n1 * k
    me = bpy.data.meshes.new('rock')
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new('rock', me)
    o.location = loc
    o.scale = (r, r, r * 0.9)
    link(o, m)
    rnd = random.Random(seed)
    for i in range(46):
        a = rnd.uniform(0, math.tau)
        d = rnd.uniform(0.72, 1.0)
        q = ball((loc[0] + math.cos(a) * r * d, loc[1] + math.sin(a) * r * d, loc[2] + 0.02 * r), r * rnd.uniform(0.05, 0.13), green, None, (1, 1, 0.8), 12)
    return o


def column(x, y, z, h, r, stone, gilt, seg=48):
    verts, faces, rows = [], [], 10
    for k in range(rows + 1):
        u = k / rows
        rad = r * (1 - 0.14 * u ** 1.6)
        for i in range(seg):
            t = i / seg * math.tau
            d = rad * (1 - 0.09 * abs(math.sin(t * 8)) ** 0.6)
            verts.append((math.cos(t) * d, math.sin(t) * d, h * u))
    faces = [(k * seg + i, k * seg + (i + 1) % seg, (k + 1) * seg + (i + 1) % seg, (k + 1) * seg + i) for k in range(rows) for i in range(seg)]
    mesh(verts, faces, stone, True, None, (x, y, z))
    lathe([(0, 0), (r * 1.35, 0), (r * 1.35, r * 0.25), (r * 1.1, r * 0.5), (r, r * 0.55)], gilt, None, (x, y, z), steps=40)
    lathe([(r * 0.86, -r * 0.7), (r * 1.0, -r * 0.55), (r * 1.3, -r * 0.1), (r * 1.4, 0), (0, 0)], gilt, None, (x, y, z + h), steps=40)


def rotunda(x, y, z, k, stone, gilt, glass=None):
    for i, rr in enumerate((1.5, 1.38, 1.26)):
        lathe([(0, 0.14 * k), (rr * k, 0.14 * k), (rr * k, 0)], stone, None, (x, y, z + i * 0.14 * k))
    base = z + 0.42 * k
    for i in range(10):
        a = (i + 0.5) / 10 * math.tau
        column(x + math.cos(a) * 1.05 * k, y + math.sin(a) * 1.05 * k, base, 1.7 * k, 0.11 * k, stone, gilt, 24)
    if glass:
        ball((x, y, base + 0.8 * k), 0.42 * k, glass, None, (1, 1, 1.2), 32)
    top = base + 1.7 * k
    lathe([(0, 0), (1.22 * k, 0), (1.25 * k, 0.1 * k), (1.2 * k, 0.26 * k), (0, 0.26 * k)], stone, None, (x, y, top))
    torus((x, y, top + 0.27 * k), 1.2 * k, 0.045 * k, gilt, None, (0, 0, 0))
    lathe([(1.08 * k * math.cos(a), 0.27 * k + 0.95 * k * math.sin(a)) for a in [j / 16 * math.pi / 2 for j in range(17)]], gilt, None, (x, y, top))
    lathe([(0, 0.62 * k), (0.03 * k, 0.4 * k), (0.12 * k, 0.24 * k), (0.05 * k, 0.12 * k), (0.12 * k, 0)], gilt, None, (x, y, top + 1.2 * k))


def temple(x, y, z, k, stone, gilt, turn=0.0, n=6, glass=None):
    e = empty((x, y, z))
    before = set(bpy.data.objects)
    w = n * 0.5 * k
    for i in range(3):
        slab(-w / 2 - (0.4 - 0.1 * i) * k, w / 2 + (0.4 - 0.1 * i) * k, i * 0.13 * k, (i + 1) * 0.13 * k, -1.5 * k + 0.1 * i, 1.5 * k, stone, 0.01 * k)
    for i in range(n):
        for row in (-1.1, 0.9):
            column(-w / 2 + (i + 0.5) * w / n, row * k, 0.39 * k, 1.6 * k, 0.125 * k, stone, gilt, 24)
    if glass:
        slab(-w * 0.42, w * 0.42, 0.4 * k, 1.9 * k, -0.2 * k, 0, glass, 0)
    slab(-w / 2 - 0.1 * k, w / 2 + 0.1 * k, 1.99 * k, 2.3 * k, -1.35 * k, 1.35 * k, stone, 0.02 * k)
    slab(-w / 2 - 0.2 * k, w / 2 + 0.2 * k, 2.3 * k, 2.38 * k, -1.45 * k, 1.45 * k, gilt, 0.01 * k)
    a, b, h = w / 2 + 0.2 * k, 1.42 * k, 0.72 * k
    mesh([(-a, -b, 2.38 * k), (a, -b, 2.38 * k), (0, -b, 2.38 * k + h), (-a, b, 2.38 * k), (a, b, 2.38 * k), (0, b, 2.38 * k + h)], [(0, 1, 2), (3, 5, 4), (0, 2, 5, 3), (1, 4, 5, 2)], stone, False)
    pipe([(-a, -b - 0.02 * k, 2.4 * k), (0, -b - 0.02 * k, 2.4 * k + h), (a, -b - 0.02 * k, 2.4 * k)], 0.05 * k, gilt, None, False, False)
    ball((0, -b - 0.05 * k, 2.6 * k), 0.17 * k, gilt, None, (1, 0.4, 1), 24)
    for o in set(bpy.data.objects) - before:
        o.parent = e
    e.rotation_euler = (0, 0, turn)


def sky_plate(storm, tall):
    """The world the gate stands in. By day a gilded city on a sea of cloud; in the storm the same city under the eye of the storm."""
    air = '#1a1650' if storm else '#cfe0fb'
    stone = marble(scale=0.6)
    if storm:
        stone = marble('#b9bbe8', '#6a68a8', scale=0.6)
    gilt, rock = gold(), mat('#6b6a9a' if storm else '#cdbfc6', 0.8, bump=0.6, scale=3)
    green = mat('#1c4a56' if storm else '#7fb56a', 0.8)
    window = glow('#ffb347', 5.0) if storm else None
    near = lambda m, k: far(m, air, k)
    spread = 0.52 if tall else 1

    def set_piece(kind, x, y, z, k, haze, seed, **more):
        st, gi, ro, gr = near(stone, haze), near(gilt, haze * 0.8), near(rock, haze), near(green, haze)
        island((x, y, z), 2.0 * k, ro, gr, seed)
        if kind == 'round':
            rotunda(x, y, z, k, st, gi, window)
        else:
            temple(x, y, z, k * 0.86, st, gi, glass=window, **more)

    set_piece('round', -13.6 * spread, 6, -3.4, 1.75, 0.1, 3)
    set_piece('long', 14.0 * spread, 9, -3.2, 1.8, 0.14, 11, turn=-0.42)
    set_piece('long', -24 * spread, 34, 3.4, 2.0, 0.4, 7, turn=0.3, n=4)
    set_piece('round', 27 * spread, 40, 4.6, 2.2, 0.45, 5)
    set_piece('round', 11 * spread, 60, 12, 2.4, 0.62, 9)
    set_piece('long', -13 * spread, 66, 13, 2.4, 0.62, 13, turn=0.5)
    # The sea of cloud, thicker towards the eye.
    body = '#8f8fe0' if storm else '#ffffff'
    rnd = random.Random(5)
    rows = ((-6, -8.0, 5, 10, 2.8), (2, -7.8, 6, 12, 3.4), (12, -7.2, 7, 14, 4.0), (24, -6.6, 7, 18, 5.0), (42, -5.6, 7, 26, 6.4), (66, -4.0, 7, 36, 8.0), (96, -1.6, 7, 52, 10))
    for depth_, z, count, width, height in rows:
        room = (44 + depth_) * (0.62 if tall else 1.15)
        for i in range(count):
            x = ((i + 0.5) / count - 0.5) * 2 * room * 0.6 + rnd.uniform(-1.5, 1.5)
            cloud((x, depth_ + rnd.uniform(-2, 2), z + rnd.uniform(-0.5, 0.5)), width * rnd.uniform(0.85, 1.25), height * rnd.uniform(0.8, 1.2), vapour(height=height, color=body), rnd.randrange(9999), puffs=30, voxels=110)
    if storm:
        # The eye: heaps of cloud in a ring round a light, over the middle of the picture.
        for ring, (r, n, w, h) in enumerate(((15, 11, 13, 5.5), (24, 13, 18, 7.5), (35, 14, 24, 9))):
            for i in range(n):
                a = (i + 0.37 * ring) / n * math.tau
                q = cloud((math.cos(a) * r, 64 - ring * 9, 15 + math.sin(a) * r * 0.82), w, h, vapour(height=h, color='#8c86e8'), 100 + ring * 20 + i, puffs=24, voxels=90)
                src = q.modifiers['mv'].object
                src.rotation_euler = q.rotation_euler = (0, -a + math.pi / 2 + 0.5, 0)
        light((0, 74, 15), (0, 0, 13), 260000, 9, (0.62, 0.5, 1))
        light((0, 50, 15), (0, 100, 15), 60000, 14, (0.8, 0.7, 1))
        light((-26, -10, 16), (0, 20, 0), 26000, 8, (0.4, 0.55, 1))
        light((24, -6, 8), (0, 20, 0), 16000, 8, (0.9, 0.42, 0.9))
        light((0, -30, 6), (0, 20, 0), 9000, 16, (0.5, 0.55, 1))
    else:
        sun = bpy.data.lights.new('sun', 'SUN')
        sun.energy, sun.angle, sun.color = 7.5, 0.06, (1, 0.88, 0.7)
        o = bpy.data.objects.new('sun', sun)
        bpy.context.scene.collection.objects.link(o)
        o.rotation_euler = (math.radians(58), 0, math.radians(-50))
        for x in (-1, 1):
            cloud((x * 20 * spread, 66, 17 + 4 * x), 26, 7, vapour(5, height=7), 40 + x, puffs=34, voxels=110)
        cloud((-3, 90, 27), 30, 6, vapour(4, height=6), 77, puffs=30, voxels=110)


def job_bg(names):
    """`day-wide`, `day-tall`, `storm-wide`, `storm-tall`: the picture behind everything."""
    for storm in (False, True):
        for tall in (False, True):
            name = ('storm' if storm else 'day') + ('-tall' if tall else '-wide')
            if names and name not in names:
                continue
            sky = [(-1, '#141238'), (-0.05, '#4a3f9c'), (0.06, '#5b4cc0'), (0.22, '#2a2370'), (0.6, '#0f0d38'), (1, '#0a0828')] if storm else [(-1, '#c9d6f2'), (-0.05, '#f6e4ea'), (0.02, '#ffdfba'), (0.06, '#ffeed8'), (0.16, '#bfdcff'), (0.42, '#6aa8f5'), (1, '#3b78dd')]
            sc = reset(36 if storm else 110, sky, 0.9)
            sc.render.film_transparent = False
            sc.cycles.volume_bounces = 2 if storm else 5
            sc.cycles.volume_step_rate = 3 if storm else 2
            sky_plate(storm, tall)
            w, h = (1100, 1900) if tall else (2400, 1200)
            cam = camera(20 if tall else 36, 34.5 if tall else 18, dist=36, center=(0, 2.4 if tall else 1.6))
            cam.rotation_euler = (math.pi / 2 + 0.07, 0, 0)
            publish(shoot(name, w, h), name, 80)


# ---------------------------------------------------------------- the console


def job_parts(_):
    """The altar the controls are set in. `lip` repeats sideways, `well` and `plate` are cut in nine by CSS."""
    def one(name, w, h, px, build, quality=86, k=0.8, ortho=True):
        reset(110)
        sunlight(k, 1.5)
        build()
        camera(w, h, dist=20, ortho=ortho)
        publish(shoot(name, px, round(px * h / w)), name, quality)

    def stone():
        slab(-9, 9, -5, 5, 0, 1, marble('#e9e4ee', '#8d86a6', scale=0.42), 0)
        light((0, -12, 3), (0, 0, 0), 900, 12, (1, 0.97, 0.94))

    def lip():
        slab(-3, 3, -0.18, 0.1, -0.1, 0.3, gold(), 0.05)
        slab(-3, 3, 0.12, 0.2, -0.16, 0.3, gold(), 0.03)
        for i in range(-12, 13):
            ball((i * 0.2, -0.16, -0.04), 0.075, gold(), None, (1, 1, 1), 24)

    def frame(paint, r=0.34):
        def build():
            def rounded(half, rad, y0, y1, material, bev):
                cu = bpy.data.curves.new('plate', 'CURVE')
                cu.dimensions, cu.fill_mode = '2D', 'BOTH'
                cu.extrude, cu.bevel_depth, cu.bevel_resolution = (y1 - y0) / 2, bev, 5
                sp = cu.splines.new('POLY')
                pts = [(sx * (half - rad) + math.cos(a) * rad, sz * (half - rad) + math.sin(a) * rad) for sx, sz, q in ((1, 1, 0), (-1, 1, 1), (-1, -1, 2), (1, -1, 3)) for a in [(q + j / 10) * math.pi / 2 for j in range(11)]]
                sp.points.add(len(pts) - 1)
                for q, (x, z) in zip(sp.points, pts):
                    q.co = (x, z, 0, 1)
                sp.use_cyclic_u = True
                cu.materials.append(material)
                o = bpy.data.objects.new('plate', cu)
                bpy.context.scene.collection.objects.link(o)
                o.rotation_euler = FRONT
                o.location = (0, (y0 + y1) / 2, 0)
            rounded(0.92, r + 0.06, 0.0, 0.2, gold(), 0.05)
            rounded(0.80, r, -0.08, 0.1, paint(), 0.02)
            corner = [(sx * (0.85 - r) + math.cos(a) * r, -0.1, sz * (0.85 - r) + math.sin(a) * r) for sx, sz, q in ((1, 1, 0), (-1, 1, 1), (-1, -1, 2), (1, -1, 3)) for a in [(q + j / 12) * math.pi / 2 for j in range(13)]]
            pipe(corner, 0.07, gold(), None, True, False)
        return build

    def button(on):
        def build():
            lathe([(0.0, 0.0), (0.74, 0.0), (0.78, 0.08), (0.86, 0.13), (0.94, 0.09), (0.97, 0.0), (0.97, -0.2)], gold(), None, (0, 0, 0), FRONT)
            lathe([(0.0, 0.13), (0.4, 0.12), (0.62, 0.08), (0.74, -0.02)], enamel('#58c4ff', '#0b3bc0') if on else mat('#f6efe4', 0.18, coat=1), None, (0, 0, 0), FRONT)
        return build

    def spin():
        lathe([(0.0, -0.1), (0.7, -0.08), (0.73, 0.02)], mat('#070b2a', 0.4), None, (0, 0, 0), FRONT)
        lathe([(0.70, -0.06), (0.72, 0.12), (0.76, 0.15), (0.8, 0.05)], gold(), None, (0, 0, 0), FRONT)
        lathe([(0.79, 0.05), (0.865, 0.07), (0.94, 0.05)], enamel('#2a45d8', '#0b1660'), None, (0, 0, 0), FRONT)
        lathe([(0.93, 0.04), (0.97, 0.13), (1.02, 0.1), (1.05, 0.0), (1.05, -0.2)], gold(), None, (0, 0, 0), FRONT)
        for i in range(24):
            a = i / 24 * math.tau
            ball((math.sin(a) * 0.865, -0.1, math.cos(a) * 0.865), 0.05 if i % 2 else 0.03, enamel('#8fdcff', '#1b52d8') if i % 2 else gold(0.12), None, (1, 0.7, 1), 16)
        leaf = petal(0.3, 0.15, gold(0.24), 0.03, 0.9, curl=0.12)
        for i in range(36):
            a = i / 36 * math.tau
            q = leaf.copy()
            bpy.context.scene.collection.objects.link(q)
            plate_on(q, (math.sin(a) * 1.02, 0.05, math.cos(a) * 1.02), (math.sin(a) + math.cos(a) * 0.9, 0, math.cos(a) - math.sin(a) * 0.9), (0, -1, 0))
        leaf.location = (0, 60, 0)

    one('stone', 12, 5, 1500, stone, 70, 0.5)
    one('lip', 2, 0.4, 400, lip, 84)
    one('well', 2, 2, 144, frame(lambda: mat('#0d1550', 0.5, emit=0.12, emit_color='#16258c')), 88)
    one('plate', 2, 2, 144, frame(lambda: mat('#1d3fd0', 0.3, coat=0.5, emit=0.1)), 88, 0.6)
    one('button', 2, 2, 160, button(False), 88)
    one('button-on', 2, 2, 160, button(True), 88)
    one('spin', 2.7, 2.7, 420, spin, 86)


def job_pack(_):
    """Lay the pieces on their sheets and write down where: [x, y, w, h, px a unit, where the piece's own 0 0 is, in px]."""
    book = {}
    for name, quality in (('owl', 84), ('frame', 84), ('symbols', 86), ('letters', 84), ('clouds', 78)):
        files = sorted(f for f in os.listdir(TMP) if f.startswith(f'piece-{name}-') and f.endswith('.png'))
        cells = sorted(((f[len(f'piece-{name}-'):-4], pixels(os.path.join(TMP, f)), json.load(open(os.path.join(TMP, f[:-4] + '.json')))) for f in files), key=lambda c: -c[1].shape[0])
        wide = 2040
        x = y = row = 0
        at = {}
        for key, a, _meta in cells:
            h, w = a.shape[:2]
            if x + w > wide:
                x, y, row = 0, y + row + 4, 0
            at[key] = (x, y)
            x, row = x + w + 4, max(row, h)
        right = max(at[key][0] + a.shape[1] for key, a, _meta in cells)
        out = np.zeros((y + row, right, 4), dtype=np.float32)
        book[name] = {}
        for key, a, (ox, oy, k) in cells:
            h, w = a.shape[:2]
            px, py = at[key]
            out[py:py + h, px:px + w] = a
            book[name][key] = [px, py, w, h, k, ox, oy]
        path = os.path.join(TMP, f'{name}-sheet.png')
        write_png(out, path)
        publish(path, name, quality)
        print(f'[ag] {name} {out.shape[1]}x{out.shape[0]}')
    if not QUICK:
        with open(os.path.join(ROOT, 'app', 'utils', 'slots', 'aethergates-atlas.json'), 'w') as f:
            f.write('{\n' + ',\n'.join(f'    "{name}": {{\n' + ',\n'.join(f'        "{k}": {json.dumps(v)}' for k, v in sorted(pieces.items())) + '\n    }' for name, pieces in book.items()) + '\n}\n')


def wing(side):
    """A spread wing in the round, for the cover: the same rows the stage lays with sprites."""
    pts = [p * 1.0 for p in arm_curve()]
    e = empty()
    for name, count, length, width, lo, hi, a0, a1, y in (('primary', 10, 4.4, 0.95, 0.6, 1.0, 0.25, 1.45, 0.3), ('secondary', 9, 3.0, 0.95, 0.08, 0.85, 0.0, 0.7, 0.16), ('covert', 11, 1.7, 0.85, 0.02, 1.0, 0.0, 1.0, 0.04), ('scale', 13, 1.0, 0.75, 0.0, 0.98, 0.0, 0.95, -0.08)):
        leaf = feather(length, width, plume(0.17 if length > 2 else 0.2, barbs=length * 8), 0.0, cup=0.5)
        for i in range(count):
            k = i / (count - 1)
            u = lo + (hi - lo) * k
            at = pts[min(39, round(u * 39))]
            a = a0 + (a1 - a0) * k
            q = leaf.copy()
            bpy.context.scene.collection.objects.link(q)
            for c in leaf.children:
                c2 = c.copy()
                c2.parent = q
                bpy.context.scene.collection.objects.link(c2)
            q.parent = e
            plate_on(q, (at.x, y + 0.012 * i, at.z), (math.sin(a), 0, -math.cos(a)), (0, -1, 0.1))
        leaf.location = (0, 90, 0)
    rail = pipe([(p.x, p.y - 0.25, p.z + 0.1) for p in pts], 0.13, gold(), e)
    lathe([(0.0, 0.05), (0.24, 0.04), (0.27, 0.1), (0.34, 0.12), (0.38, 0.05), (0.4, -0.2)], gold(), e, tuple(pts[-1] + Vector((0, -0.25, 0))), FRONT)
    ball(tuple(pts[-1] + Vector((0, -0.3, 0))), 0.23, enamel('#4db4ff', '#0b2f9c'), e, (1, 0.6, 1))
    e.scale = (side, 1, 1)
    return e


def job_cover(_):
    """Key art for the lobby, 960 × 540: the Gatekeeper over the storm it keeps."""
    sc = reset(56, [(-1, '#141238'), (-0.05, '#4a3f9c'), (0.05, '#7a63e0'), (0.2, '#2a2370'), (1, '#0a0828')], 0.7)
    sc.render.film_transparent = False
    sc.cycles.volume_bounces = 2
    sc.cycles.volume_step_rate = 3
    sunlight(0.8, 2.6)
    light((0, 9, 3), (0, 0, 1), 9000, 5, (0.72, 0.6, 1))
    owl_face()
    owl_brow()
    owl_brow().scale = (-1, 1, 1)
    for side in (-1, 1):
        lathe([(0.66, 0), (0.3, -0.12), (0.0, -0.14)], iris_mat('#2f9dff'), None, (EYE[0] * side, EYE[1] - 0.27, 0), FRONT)
        ball((EYE[0] * side * 0.97, EYE[1] - 0.24, 0.0), 0.25, mat('#050a26', 0.6), None, (1, 0.25, 1), 40)
        ball((EYE[0] * side * 0.97 - 0.17, EYE[1] - 0.42, 0.2), 0.09, glow('#ffffff', 4), None, (1.3, 0.3, 0.9), 20)
        w = wing(side)
        w.location = (side * 1.3, 1.2, 0.15)
        w.rotation_euler = (0, -side * 0.12, 0)
    # Clouds take the rest of it.
    rnd = random.Random(12)
    for i in range(9):
        cloud(((i - 4) * 1.75 + rnd.uniform(-0.4, 0.4), 0.6 + rnd.uniform(-0.6, 0.4), -3.5 + rnd.uniform(-0.3, 0.2)), 4.2, 1.9, vapour(height=1.9, color='#b9b2ff'), 30 + i, puffs=24, voxels=100)
    for i in range(12):
        a = (i + 0.3) / 12 * math.tau
        q = cloud((math.cos(a) * 10, 22, 2 + math.sin(a) * 7), 8, 3.4, vapour(height=3.4, color='#8c86e8'), 60 + i, puffs=22, voxels=80)
        q.modifiers['mv'].object.rotation_euler = q.rotation_euler = (0, -a + math.pi / 2 + 0.5, 0)
    light((0, 26, 2), (0, 0, 2), 30000, 5, (0.62, 0.5, 1))
    for x, z, k, turn in ((-3.7, -1.9, 0, 0.2), (3.65, -1.95, 2, -0.2), (4.85, -2.15, 1, 0.12)):
        color, deep, light_ = EGGS[k]
        e = empty((x, -2.2, z))
        egg_shell(storm_glass(color, deep, light_, k + 1), e)
        nest(e)
        e.scale = (0.78,) * 3
        e.rotation_euler = (0.1, turn, 0)
    e = empty((0, -3.6, -2.05))
    e.scale = (0.62,) * 3
    lettering('Aether Gates', 1.9, face_ivory(), e, (0, 0, 0), 1.0, 0.05, 0.2)
    light((0, -11, 1), (0, -3, -2), 260, 4, (1, 0.94, 0.84))
    camera(12.2, 12.2 * 540 / 960, dist=26, center=(0, -0.42))
    png = shoot('cover', 960, 540)
    if not QUICK:
        subprocess.run(['sips', '-s', 'format', 'jpeg', '-s', 'formatOptions', '82', png, '--out', os.path.join(ROOT, 'public', 'images', 'games', 'aethergates.jpg')], check=True, stdout=subprocess.DEVNULL)


JOBS = {'feathers': job_feathers, 'owl': job_owl, 'eye': job_eye, 'medallion': job_medallion, 'arm': job_arm, 'frame': job_frame, 'sym': job_sym, 'eggs': job_eggs, 'chick': job_chick,
        'glyphs': job_glyphs, 'titles': job_titles, 'logo': job_logo, 'clouds': job_clouds, 'bg': job_bg, 'parts': job_parts, 'pack': job_pack, 'cover': job_cover}

if __name__ == '__main__':
    wanted = [a for a in ARGS if a != 'quick'] or ['all']
    for a in wanted:
        job, _, rest = a.partition(':')
        names = [n for n in rest.split(',') if n]
        for key in (JOBS if job == 'all' else [job]):
            JOBS[key](names)
