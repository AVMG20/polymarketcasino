"""
Aether Gates: the Gatekeeper (a colossal owl of marble and gold), its gate, the symbols, the storm eggs and the clouds, modelled in code.

    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P art/blender/slots/aethergates.py -- <job…>

Jobs: `sym[:crown,scatter…]`, `eggs`, `chick`, `feathers`, `owl[:head,brow]`, `eye`, `arm`, `medallion`, `frame`,
`shells`, `clouds`, `glyphs`, `titles[:big…]`, `logo` (pieces: run `pack` after them), `parts`, `cover`, or `all`.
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


def owl_face():
    """The Gatekeeper's head without what moves: no brows, no irises, no lids."""
    stone = marble()
    ball((0, 0, 0.2), 1, stone, None, (SKULL[0], SKULL[1], 1.2), 96)
    rnd = random.Random(4)
    small = plume(0.0, root='#a9b0d4', barbs=8)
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
        for r, n, length, width, _gild, lift in ((1.0, 26, 0.42, 0.34, 0.0, 0.0), (0.86, 24, 0.36, 0.3, 0.0, -0.1), (0.7, 22, 0.34, 0.26, 0.0, -0.17)):
            leaf = feather(length, width, plume(0.0, root='#a4aad6', body='#fff2dc', barbs=6), -0.5, cup=0.5, thick=0.03, quill=False)
            for i in range(n):
                t = (i + 0.5) / n * math.tau
                d = Vector((math.cos(t), 0, math.sin(t)))
                out = Vector((d.x * 0.5 + side * 0.12, -1, d.z * 0.5))
                plate_on(copy(leaf), (ex + d.x * r * 1.0, ey + lift + 0.12 * (r - 0.5) * 1.6, ez + d.z * r), d + Vector((0, 0.55, 0)), out)
            leaf.location = (0, 60, 0)
        lathe([(0.77, -0.1), (0.79, 0.05), (0.74, 0.13), (0.68, 0.1), (0.655, 0.0), (0.655, -0.3)], gold(), None, (ex, ey - 0.16, ez), FRONT)
        lathe([(0.66, 0.0), (0.4, -0.02), (0.0, -0.03)], mat('#070b2a', 0.4), None, (ex, ey - 0.1, ez), FRONT)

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
    ruff = feather(0.62, 0.56, plume(0.0, barbs=7), -0.5, cup=0.5, thick=0.04, quill=False)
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
        q = feather(length, 0.46 - 0.03 * k, plume(0.0, root='#a4aad6', barbs=9), 0.6, curl=-0.1, cup=0.6, thick=0.05, quill=False)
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
    """The seal that counts the storm: a gold ring with a groove for its light, round a well of night."""
    K = 170
    reset(130)
    sunlight(0.85, 1.6)
    lathe([(0.0, -0.04), (0.8, -0.02), (0.82, 0.02)], mat('#0a1040', 0.7, emit=0.2, emit_color='#1a2a8c'), None, (0, 0, 0), FRONT, 160)
    lathe([(0.80, -0.05), (0.82, 0.10), (0.85, 0.12), (0.88, 0.06), (0.885, 0.0), (0.955, 0.0), (0.96, 0.06), (1.0, 0.13), (1.06, 0.13), (1.1, 0.06), (1.1, -0.2)], gold(), None, (0, 0, 0), FRONT, 160)
    lathe([(0.88, 0.0), (0.96, 0.0)], mat('#0a1040', 0.6), None, (0, -0.012, 0), FRONT, 160)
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
            leaf = petal(size, size * 0.72, marble(gilt=False), 0.04, -0.2, curl=0.1, cup=0.5)
            plate_on(leaf, at + across * v * size * 0.5 + Vector((0, -0.24 + 0.1 * abs(v) - 0.004 * (n - i), 0)), -on * -1 + across * v * 0.7, Vector((across.x * v * 0.8, -1, across.z * v * 0.8)))
    shot('arm', 5.2, 3.2, K, 'owl', (1.7, 0.5), dist=24)


def slab(x0, x1, z0, z1, y0, y1, m, bev=0.04):
    return box(((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), (x1 - x0, y1 - y0, z1 - z0), m, None, bev)


#: How wide a cell is, in heights: roomy on a wide screen, square on a phone (`AG_CELL_W` in aethergates-stage.ts).
CELL_W = {'wide': 1.18, 'slim': 1.0}


def job_frame(_):
    for name, cell in CELL_W.items():
        gate(name, 3 * cell + 0.04, 2.54)


def gate(name, w, h):
    """Two plain posts, a lintel and a step round a hole of 6 × 5 cells. A groove in each post is where the light of the storm climbs."""
    reset(140)
    sunlight(0.5, 3.0)
    light((0, -9, 1), (0, 0, 0), 420, 9, (1, 0.97, 0.94))
    stone, gilt = marble('#fbf5ec', '#cfc6d2', False, 0.5), gold()
    pillar = w + 0.19
    for side in (-1, 1):
        x = pillar * side
        slab(x - 0.17, x + 0.17, -h, h, -0.22, 0.2, stone, 0.07)
        slab(x - 0.055, x + 0.055, -h + 0.32, h - 0.32, -0.236, -0.1, mat('#c9c0d2', 0.6), 0.02)
        for z in (-h + 0.09, h - 0.09):
            slab(x - 0.21, x + 0.21, z - 0.07, z + 0.07, -0.29, 0.2, gilt, 0.045)
    r = pillar + 0.27
    slab(-r, r, h, h + 0.28, -0.32, 0.3, stone, 0.09)
    slab(-r - 0.04, r + 0.04, h + 0.25, h + 0.34, -0.36, 0.3, gilt, 0.04)
    slab(-r, r, -h - 0.34, -h, -0.34, 0.3, stone, 0.09)
    slab(-r + 0.04, r - 0.04, -h - 0.02, -h + 0.03, -0.31, 0.0, gilt, 0.02)
    shot(name, 2 * r + 0.4, 6.3, 220, 'frame', dist=34)


# ---------------------------------------------------------------- the symbols
# Four cut gems, each its own shape and colour, and four regal objects that each own a colour next to the gold. Few, big shapes: they
# are read at 50 px on a phone. A symbol fills about ±0.84 of its cell.


def inlay(points, r, m, parent, closed=False):
    return pipe([tuple(p) for p in points], r, m, parent, closed, False)


def toned(stops):
    """What a facet or a shape shines with: its own tone (attribute `tone`) on a ramp of one colour, under a hard polish."""
    def make():
        m, nt, b = principled('toned')
        at = nt.nodes.new('ShaderNodeAttribute')
        at.attribute_name = 'tone'
        col = ramp(nt, at.outputs['Fac'], stops)
        b.inputs['Base Color'].default_value = (0.0, 0.0, 0.0, 1)
        nt.links.new(col, b.inputs['Emission Color'])
        b.inputs['Emission Strength'].default_value = 1
        b.inputs['Roughness'].default_value = 0.12
        b.inputs['Specular IOR Level'].default_value = 0.12
        return m
    return cached(('toned', *stops), make)


#: From the deepest facet to the edge that catches the light.
GEMS = {
    'blue': [(0.0, '#02148a'), (0.28, '#0838dc'), (0.55, '#0f78ff'), (0.80, '#46b8ff'), (1.0, '#e6f8ff')],
    'green': [(0.0, '#014a1e'), (0.28, '#058a30'), (0.55, '#12c843'), (0.80, '#5cf070'), (1.0, '#eaffe8')],
    'purple': [(0.0, '#38008c'), (0.28, '#6a0cd8'), (0.55, '#9a30ff'), (0.80, '#cc84ff'), (1.0, '#f8ecff')],
    'red': [(0.0, '#7c0016'), (0.28, '#c80020'), (0.55, '#ff1c30'), (0.80, '#ff7a70'), (1.0, '#ffece8')]
}


#: Drawing the moment it pays: the light has moved to the other side, so every facet changes.
LIT = False


def cut_stone(outline, stops, parent, table=0.56, girdle=0.9, high=0.34, step=False, lift=0.0, y=0.0):
    """A stone seen from above: a bright bevelled edge, crown facets, and the pavilion glowing through the table.
    `outline` is its shape as [(x, z), …] round the origin; `step` cuts it in terraces, like an emerald."""
    n = len(outline)
    P = [Vector((x, 0, z)) for x, z in outline]
    ring = lambda k, h: [Vector((p.x * k, y - h, p.z * k)) for p in P]
    mids = lambda k, h: [Vector(((P[i].x + P[(i + 1) % n].x) / 2 * k, y - h, (P[i].z + P[(i + 1) % n].z) / 2 * k)) for i in range(n)]
    sun = Vector((0.7 if LIT else -0.55, 0, 0.83))
    if LIT:
        lift += 0.12
    faces, tones = [], []

    def add(points, base, spread=0.0):
        """`spread`: how much lighter the end towards the sun is."""
        faces.append(points)
        c = sum(points, Vector()) / len(points)
        tones.append([min(1, max(0, base + lift + spread * (p - c).dot(sun))) for p in points])

    def facing(points):
        c = sum(points, Vector()) / len(points)
        c.y = 0
        return c.normalized().dot(sun) if c.length > 1e-4 else 0

    a, b = ring(1, 0.02), ring(girdle, 0.12)
    for i in range(n):
        j = (i + 1) % n
        q = [a[i], a[j], b[j], b[i]]
        add(q, 0.70 + 0.24 * facing(q), 0.15)
    if step:
        m, t = ring((girdle + table) / 2, high * 0.62), ring(table, high)
        for i in range(n):
            j = (i + 1) % n
            q = [b[i], b[j], m[j], m[i]]
            add(q, 0.42 + 0.3 * facing(q) + (0.32 if facing(q) > 0.95 else 0), 0.2)
            q = [m[i], m[j], t[j], t[i]]
            add(q, 0.52 + 0.34 * facing(q), 0.2)
    else:
        t = mids(table, high)
        for i in range(n):
            j = (i + 1) % n
            q = [b[i], b[j], t[i]]
            add(q, 0.44 + 0.36 * facing(q) + (0.05 if i % 2 else -0.05), 0.3)
            q = [b[j], t[j], t[i]]
            # The one facet that looks straight into the sun is white.
            add(q, 0.56 + 0.32 * facing(q) + (0.3 if facing(q) > 0.95 else 0), 0.3)
    # Through the table: light that came in at the top left leaves at the bottom right.
    # A few big wedges, light beside dark: more than that is noise at the size it is played at.
    k = len(t)
    heart = Vector((0, y - high, 0))
    for i in range(k):
        q = [t[i], t[(i + 1) % k], heart]
        add(q, 0.50 - 0.26 * facing(q) + (0.13 if i % 2 else -0.13), 0.22)
    verts = [p for f in faces for p in f]
    index, at = [], 0
    for f in faces:
        index.append(tuple(range(at, at + len(f))))
        at += len(f)
    me = bpy.data.meshes.new('stone')
    me.from_pydata([tuple(v) for v in verts], [], index)
    layer = me.attributes.new('tone', 'FLOAT', 'POINT')
    layer.data.foreach_set('value', [v for f in tones for v in f])
    o = bpy.data.objects.new('stone', me)
    link(o, toned(stops), False, parent)
    # Face the viewer, whatever way round a facet was listed.
    for p in me.polygons:
        if p.normal.y > 0:
            p.flip()
    edge = toned([(0.0, stops[3][1]), (1.0, '#ffffff')])
    lines = [(t[i], t[(i + 1) % k]) for i in range(k)] + [(b[i], b[(i + 1) % n]) for i in range(n)]
    for p, q in lines:
        c = pipe([tuple(p + Vector((0, -0.004, 0))), tuple(q + Vector((0, -0.004, 0)))], 0.009, mat(stops[3][1], 0.4, emit=1.15), parent, False, False)
    return o


def sym_drop():
    e = empty((0, 0, 0))
    c = empty((0, 0, -0.18), e)
    half = [(0.30, 0.50), (0.56, 0.14), (0.68, -0.24), (0.56, -0.60), (0.28, -0.80)]
    cut_stone([(x, z + 0.18) for x, z in [(0, 0.90), *half, (0, -0.86), *[(-x, z) for x, z in half[::-1]]]], GEMS['blue'], c, 0.54, 0.89)
    return e


def sym_emerald():
    e = empty()
    w, h, c = 0.66, 0.82, 0.27
    cut_stone([(-w + c, h), (w - c, h), (w, h - c), (w, -h + c), (w - c, -h), (-w + c, -h), (-w, -h + c), (-w, h - c)], GEMS['green'], e, 0.5, 0.88, 0.34, True)
    return e


def sym_trillion():
    e = empty((0, 0, 0.06))
    n = 12
    outline = []
    for i in range(n):
        a = math.pi + i / n * math.tau
        r = 0.83 * (1 + 0.115 * math.cos(3 * (a - math.pi)))
        outline.append((math.sin(a) * r, math.cos(a) * r))
    cut_stone(outline, GEMS['purple'], e, 0.55, 0.89)
    return e


def sym_round():
    e = empty()
    n = 12
    cut_stone([(math.sin((i + 0.5) / n * math.tau) * 0.80, math.cos((i + 0.5) / n * math.tau) * 0.80) for i in range(n)], GEMS['red'], e, 0.56, 0.9)
    return e


def rich(): return mat('#ffc23e', 0.2, 1.0, emit=0.10, emit_color='#ff9a10')


def lacquer(color, deep, light_='#ffffff'):
    """Polished colour with a body: light on the side of the sun, deep at the turn of the edge."""
    def make():
        m, nt, b = principled('lacquer')
        geo = nt.nodes.new('ShaderNodeNewGeometry')
        dot = nt.nodes.new('ShaderNodeVectorMath')
        dot.operation = 'DOT_PRODUCT'
        dot.inputs[1].default_value = Vector((-0.45, -0.55, 0.6)).normalized()
        nt.links.new(geo.outputs['Normal'], dot.inputs[0])
        half = nt.nodes.new('ShaderNodeMath')
        half.operation = 'MULTIPLY_ADD'
        half.inputs[1].default_value = half.inputs[2].default_value = 0.5
        nt.links.new(dot.outputs['Value'], half.inputs[0])
        col = ramp(nt, half.outputs[0], [(0.3, deep), (0.72, color), (0.93, color), (1.0, light_)])
        nt.links.new(mix(nt, 0.55, col, '#000000'), b.inputs['Base Color'])
        nt.links.new(col, b.inputs['Emission Color'])
        b.inputs['Emission Strength'].default_value = 0.62
        b.inputs['Roughness'].default_value = 0.22
        b.inputs['Specular IOR Level'].default_value = 0.2
        b.inputs['Coat Weight'].default_value = 0.7
        b.inputs['Coat Roughness'].default_value = 0.04
        return m
    return cached(('lacquer', color, deep, light_), make)


def smooth(profile, n=80):
    return [(max(0, p.x), p.y) for p in spline([(r, h, 0) for r, h in profile], n)]


def sym_hourglass():
    e = empty()
    teal = lacquer('#0fe0d2', '#02708a', '#e4fffc')
    for s in (-1, 1):
        lathe([(0.0, 0.10), (0.62, 0.10), (0.68, 0.06), (0.69, 0.0), (0.68, -0.06), (0.62, -0.10), (0.0, -0.10)], rich(), e, (0, 0, 0.76 * s), steps=128)
        lathe(smooth([(0.10, 0.0), (0.22, 0.09), (0.44, 0.24), (0.55, 0.42), (0.52, 0.60), (0.46, 0.70)], 60)[::s], teal, e, (0, 0, 0), (0 if s > 0 else math.pi, 0, 0), steps=128)
        pipe([(0.61 * s, 0.1, -0.68), (0.61 * s, 0.1, 0.68)], 0.07, rich(), e, False, False)
    torus((0, 0, 0), 0.13, 0.07, rich(), e, (0, 0, 0))
    e.rotation_euler = (0.14, 0, 0)
    return e


def sym_chalice():
    e = empty()
    rose = lacquer('#ff3f9e', '#a00a58', '#ffe3f1')
    lathe(smooth([(0.02, -0.12), (0.22, -0.08), (0.48, 0.08), (0.62, 0.32), (0.66, 0.62)]), rose, e, steps=160)
    lathe([(0.64, 0.54), (0.72, 0.57), (0.75, 0.66), (0.72, 0.75), (0.64, 0.77), (0.58, 0.7), (0.58, 0.6)], rich(), e, steps=128)
    ball((0, 0, 0.6), 0.6, mat('#6a0838', 0.4), e, (1, 1, 0.1))
    lathe([(0.0, -0.84), (0.50, -0.84)] + smooth([(0.50, -0.84), (0.56, -0.78), (0.50, -0.69), (0.28, -0.60), (0.14, -0.45), (0.13, -0.37), (0.21, -0.32), (0.235, -0.26), (0.20, -0.20), (0.14, -0.15), (0.20, -0.08), (0.34, 0.0)], 90), rich(), e, steps=160)
    e.rotation_euler = (0.17, 0, 0)
    e.scale = (1.0,) * 3
    return e


def sym_helm():
    e = empty()
    steel, dark = mat('#f2f6ff', 0.28, 0.7, emit=0.16), mat('#0a1030', 0.6)
    seg, rows = 360, 220
    verts, faces = [], []

    def radius(z):
        return 0.54 * math.sqrt(max(0.0, 1 - max(0, (z - 0.05) / 0.72) ** 2.2)) if z > 0.05 else 0.54 - 0.07 * max(0, -z - 0.2)

    def gone(t, z):
        if math.cos(t) < 0.1:
            return False
        x = abs(math.sin(t)) * radius(z)
        eye = x < 0.38 and abs(z + 0.04 - 0.16 * x) < 0.085 * (1 - (x / 0.39) ** 4)
        slit = x < 0.07 + max(0, -z - 0.35) * 0.1 and z < -0.02
        return eye or slit
    top, low = 0.77, -0.74
    for r in range(rows + 1):
        z = top + (low - top) * r / rows
        for i in range(seg):
            t = i / seg * math.tau
            verts.append((math.sin(t) * radius(z), -math.cos(t) * radius(z) * 1.1, z - 0.06 * max(0, math.cos(t)) * max(0, -z)))
    for r in range(rows):
        for i in range(seg):
            if not gone((i + 0.5) / seg * math.tau, top + (low - top) * (r + 0.5) / rows):
                faces.append((r * seg + i, r * seg + (i + 1) % seg, (r + 1) * seg + (i + 1) % seg, (r + 1) * seg + i))
    o = mesh(verts, faces, steel, True, e)
    sm = o.modifiers.new('sm', 'SMOOTH')
    sm.factor, sm.iterations = 0.5, 12
    so = o.modifiers.new('so', 'SOLIDIFY')
    so.thickness = 0.07
    ball((0, 0.06, -0.1), 0.46, dark, e, (1, 1, 1.3))
    # One gold band over the brow and one over the crown.
    ring = [(math.sin(t) * (radius(0.24) + 0.02), -math.cos(t) * (radius(0.24) + 0.02) * 1.1, 0.24) for t in [k / 64 * math.tau for k in range(64)]]
    pipe(ring, 0.085, rich(), e, True, False)
    inlay([(0, -math.cos(a) * (0.54 * 1.1 + 0.02), 0.05 + math.sin(a) * 0.745) for a in [0.28 + k / 40 * 2.5 for k in range(41)]], 0.085, rich(), e)
    for side in (-1, 1):
        # Three plain blades a side, the longest at the back.
        for k, (length, wide, a) in enumerate(((1.06, 0.40, 1.12), (0.84, 0.36, 0.74), (0.60, 0.32, 0.36))):
            d, x = Vector((side * math.cos(a), math.sin(a))), Vector((-side * math.sin(a), math.cos(a)))
            blade = []
            for i in range(48):
                t = i / 48 * math.tau
                u = 0.5 - 0.5 * math.cos(t)
                blade.append(d * (length * u) + x * (math.copysign(1, math.sin(t)) * wide / 2 * abs(math.sin(t)) ** 0.7 * (0.72 + 0.28 * u)))
            at = Vector((side * 0.44, 0.10 - 0.07 * k))
            cast([tuple(at + q) for q in blade], [], lacquer(('#cfdcff', '#e4ecff', '#ffffff')[k], ('#5a74c8', '#7088d0', '#8a9edc')[k]), -0.06 - 0.09 * k, 0.16, 0.075, e)
        ball((side * 0.56, -0.26, 0.10), 0.15, rich(), e, (1, 0.7, 1), 40)
    e.location = (0, 0, -0.1)
    o = empty()
    e.parent = o
    o.rotation_euler = (0.08, 0, 0)
    o.scale = (0.86,) * 3
    return o


def sym_crown():
    e = empty()
    seg, rows, peaks = 400, 30, 5
    verts, faces = [], []

    def height(t):
        """Five points; one of them faces you."""
        u = abs(((t / math.tau * peaks) + 0.5) % 1 - 0.5) * 2
        return 0.10 + 0.72 * (1 - u) ** 1.35
    for r in range(rows + 1):
        u = r / rows
        for i in range(seg):
            t = i / seg * math.tau
            z = -0.36 + (height(t) + 0.10) * u
            rad = 0.64 + 0.16 * max(0, (z + 0.36)) ** 1.1
            verts.append((math.sin(t) * rad, -math.cos(t) * rad, z))
    faces = [(r * seg + i, r * seg + (i + 1) % seg, (r + 1) * seg + (i + 1) % seg, (r + 1) * seg + i) for r in range(rows) for i in range(seg)]
    o = mesh(verts, faces, rich(), True, e)
    so = o.modifiers.new('so', 'SOLIDIFY')
    so.thickness, so.offset = 0.08, 0
    lathe([(0.60, -0.70), (0.70, -0.70), (0.74, -0.64), (0.74, -0.42), (0.70, -0.36), (0.60, -0.36)], rich(), e, steps=160)
    ball((0, 0, -0.36), 0.60, mat('#b0082a', 0.8, emit=0.35), e, (1, 1, 0.75))
    for i in range(peaks):
        t = i / peaks * math.tau
        rad = 0.64 + 0.16 * 0.82 ** 1.1
        ball((math.sin(t) * rad, -math.cos(t) * rad, 0.52), 0.115, rich(), e, (1, 1, 1), 40)
    # One great stone in the middle.
    for t, r in ((0, 0.18),):
        s = empty((math.sin(t) * 0.76, -math.cos(t) * 0.76, -0.49), e)
        s.rotation_euler = (0, 0, t)
        cut_stone([(math.sin((i + 0.5) / 8 * math.tau) * r, math.cos((i + 0.5) / 8 * math.tau) * r) for i in range(8)], GEMS['red'], s, 0.55, 0.84, 0.05)
    o = empty()
    e.parent = o
    e.location = (0, 0, 0.12)
    e.scale = (1.06,) * 3
    o.rotation_euler = (0.24, 0, 0)
    return o


def arch(w, foot, spring, steps=40):
    """The outline of a doorway: [(x, z), …] from the left foot over the top to the right one."""
    return [(-w, foot)] + [(math.cos(a) * w, spring + math.sin(a) * w) for a in [math.pi - k / steps * math.pi for k in range(steps + 1)]] + [(w, foot)]


def cast(outline, holes, m, front, thick, bev, parent):
    """A plate cut to an outline of (x, z), facing the viewer, its face at y = front."""
    cu = bpy.data.curves.new('plate', 'CURVE')
    cu.dimensions, cu.fill_mode = '2D', 'BOTH'
    cu.extrude, cu.bevel_depth, cu.bevel_resolution = max(0.001, thick / 2 - bev), bev, 6
    for pts in (outline, *holes):
        sp = cu.splines.new('POLY')
        sp.points.add(len(pts) - 1)
        for q, (x, z) in zip(sp.points, pts):
            q.co = (x, z, 0, 1)
        sp.use_cyclic_u = True
    cu.materials.append(m)
    o = bpy.data.objects.new('plate', cu)
    bpy.context.scene.collection.objects.link(o)
    o.rotation_euler = FRONT
    o.location = (0, front + thick / 2, 0)
    o.parent = parent
    return o


def sym_scatter():
    """The gate itself: a heavy gold arch, and all the light of the storm behind it."""
    e = empty()
    way = arch(0.66, -0.66, 0.14)
    inlay([(x, -0.1, z) for x, z in way], 0.145, rich(), e)
    inlay([(x * 0.79, -0.18, z if z < 0 else 0.14 + (z - 0.14) * 0.79) for x, z in way], 0.03, glow('#ffe9ff', 2.2), e)
    slab(-0.84, 0.84, -0.88, -0.66, -0.34, 0.12, rich(), 0.06).parent = e
    m, nt, b = principled('portal')
    co = nt.nodes.new('ShaderNodeTexCoord')
    ln = nt.nodes.new('ShaderNodeVectorMath')
    ln.operation = 'LENGTH'
    nt.links.new(co.outputs['Object'], ln.inputs[0])
    b.inputs['Base Color'].default_value = (0, 0, 0, 1)
    nt.links.new(ramp(nt, ln.outputs['Value'], [(0.05, '#fff4ff'), (0.24, '#ff9df6'), (0.48, '#c23cff'), (0.78, '#5a10d8')]), b.inputs['Emission Color'])
    b.inputs['Emission Strength'].default_value = 1.1
    pts = [(x, 0, z) for x, z in arch(0.62, -0.70, 0.14)]
    mesh(pts, [tuple(range(len(pts)))], m, False, e, (0, 0.02, 0))
    bolt = [(0.13, 0.50), (-0.27, -0.06), (-0.05, -0.06), (-0.17, -0.52), (0.27, 0.10), (0.05, 0.10)]
    bolt = [(x * 1.35, z * 1.12 + 0.03) for x, z in bolt]
    cast(bolt, [], glow('#ffffff', 1.6), -0.2, 0.08, 0.02, e)
    return e


SYMBOLS = {'drop': sym_drop, 'emerald': sym_emerald, 'trillion': sym_trillion, 'round': sym_round, 'hourglass': sym_hourglass, 'chalice': sym_chalice, 'helm': sym_helm, 'crown': sym_crown, 'scatter': sym_scatter}
#: The storm in an egg, by what it multiplies with: ×2, ×5, ×10, ×25, ×100 and up.
EGGS = [('#2fa4ff', '#0a2fa8', '#e2f6ff'), ('#a24dff', '#3c0a9c', '#f2e4ff'), ('#ffb01c', '#b84a00', '#fff3cc'), ('#ff3b30', '#8c0418', '#ffe0d4'), ('#ffc4f2', '#d23cb4', '#ffffff')]


def egg_point(u, t, size=0.8):
    """On the shell: `u` 0 at the top to 1 at the bottom, `t` round it."""
    a = u * math.pi
    z = math.cos(a)
    r = math.sin(a) * (0.80 - 0.10 * z)
    return Vector((math.cos(t) * r * size, math.sin(t) * r * size, z * size))


def egg_shell(m, parent, keep=None, seg=64, rows=48):
    verts = [egg_point(r / rows, i / seg * math.tau, 0.9) for r in range(rows + 1) for i in range(seg)]
    faces = [(r * seg + i, r * seg + (i + 1) % seg, (r + 1) * seg + (i + 1) % seg, (r + 1) * seg + i) for r in range(rows) for i in range(seg)
             if keep is None or keep(r / rows, i / seg)]
    return mesh(verts, faces, m, True, parent)


def storm_egg(tier, parent=None):
    """Polished stone in a gold cup. The stage writes the number on it."""
    e = empty(parent=parent)
    egg_shell(lacquer(*EGGS[tier]), e, seg=128, rows=96)
    lathe([(0.0, -0.93)] + smooth([(0.34, -0.93), (0.42, -0.90), (0.42, -0.83), (0.47, -0.72), (0.60, -0.55), (0.65, -0.47), (0.61, -0.43), (0.55, -0.46)], 60), rich(), e, steps=128)
    return e


def jewel_light():
    """One big window from the upper left, a cool strip on the right, a rim from behind."""
    light((-2.8, -4.6, 4.6), (0, 0, 0), 330, 2.6, (1, 0.97, 0.92))
    light((4.4, -2.2, 0.4), (0, 0, 0), 120, 0.9, (0.72, 0.84, 1), 5)
    light((0.6, 3.4, 3.4), (0, 0, 0.2), 260, 2.4, (1, 0.94, 0.84))
    light((0.4, -6, -3.4), (0, 0, 0), 60, 3, (0.7, 0.74, 1)).visible_glossy = False


def soft(a, r):
    """A blur, for shadows."""
    x = np.arange(-int(r * 3), int(r * 3) + 1)
    g = np.exp(-(x / r) ** 2 / 2)
    g /= g.sum()
    for axis in (0, 1):
        a = np.apply_along_axis(lambda v: np.convolve(v, g, 'same'), axis, a)
    return a


def ground(path, k):
    """Set it off from the board: a thin dark line round it and a soft shadow under it."""
    a = pixels(path)
    alpha = a[:, :, 3]
    line = np.clip(soft(alpha, 0.014 * k) * 3.2, 0, 1) * 0.85
    drop = np.roll(soft(alpha, 0.05 * k), (round(0.07 * k), round(0.03 * k)), (0, 1)) * 0.55
    under = 1 - (1 - line) * (1 - drop)
    out = alpha + under * (1 - alpha)
    dark = np.array([0.015, 0.02, 0.10], dtype=np.float32)
    rgb = (a[:, :, :3] * alpha[..., None] + dark * (under * (1 - alpha))[..., None]) / np.maximum(out, 1e-4)[..., None]
    write_png(np.dstack([rgb, out]).astype(np.float32), path)


#: What the gold and the polish reflect: light in front, a dark band above and below it.
JEWEL_SKY = [(-1, '#7a5a50'), (-0.78, '#3a2430'), (-0.5, '#ffd9a0'), (-0.2, '#ffe6c0'), (0.2, '#fff2dc'), (0.5, '#c79a6a'), (0.64, '#4a4668'), (0.8, '#dfe8ff'), (1, '#ffffff')]


def jewel(name, build, lit=False, k=200, size=2.2):
    global LIT
    LIT = lit
    reset(96, JEWEL_SKY, 0.8)
    jewel_light()
    build()
    LIT = False
    camera(size, size, dist=16)
    key = name + ('-lit' if lit else '')
    path = shoot(f'symbols-{key}', round(size * k), round(size * k))
    ground(path, k)
    crop(path, key, k, (0, 0), 'symbols')


def job_sym(names):
    """Every symbol at rest, and the stones once more in the light of a win."""
    for name in names or SYMBOLS:
        for lit in (False, True) if name in ('drop', 'emerald', 'trillion', 'round') else (False,):
            jewel(name, SYMBOLS[name], lit)


def job_eggs(_):
    """The five storm eggs."""
    for i in range(len(EGGS)):
        jewel(f'egg-{i}', lambda: storm_egg(i))


def job_shells(_):
    """The two halves of a white shell, which the stage tints when an egg hatches."""
    zig = lambda v: 0.5 + 0.17 * (abs((v * 9) % 1 - 0.5) - 0.25) * (1.4 + math.sin(v * 21)) + 0.03 * math.sin(v * 13)
    for name, keep in (('shell-top', lambda u, v: u < zig(v)), ('shell-bottom', lambda u, v: u > zig(v))):
        reset(90, JEWEL_SKY, 0.8)
        jewel_light()
        o = egg_shell(mat('#f4f2ff', 0.2, coat=0.6, emit=0.3), None, keep, 220, 130)
        so = o.modifiers.new('so', 'SOLIDIFY')
        so.thickness = 0.05
        shot(name, 2.2, 2.2, 200, 'symbols', dist=16)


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
    K = 180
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
        shot(f'title-{key}', b - a + 0.5, 2.0, 180, 'letters', ((a + b) / 2 * 0, 0), dist=20)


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
    shot('logo', 8.0, 4.0, 150, 'letters', dist=22)


def job_feathers(_):
    """The four feathers the wings, the chest and the curtain are laid with: root at the top, tip down."""
    for name, length, width, tip in (('primary', 4.6, 0.98, 0.2), ('secondary', 3.0, 1.0, 0.0), ('covert', 1.7, 0.95, -0.4), ('scale', 1.0, 0.86, -0.7)):
        reset(120)
        sunlight(0.85, 1.0 if length < 2 else 1.7)
        feather(length, width, plume(0.0, root='#e4e9f6', body='#ffffff', barbs=length * 5), tip, cup=0.62, quill=False)
        shot(f'feather-{name}', 1.4, length + 0.3, 150, 'owl', (0, -length / 2), dist=20)


# ---------------------------------------------------------------- the clouds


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
    for name, quality in (('owl', 84), ('frame', 82), ('symbols', 86), ('letters', 84), ('clouds', 78)):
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
    for count, length, width, lo, hi, a0, a1, y in ((10, 4.4, 0.95, 0.6, 1.0, 0.25, 1.45, 0.3), (9, 3.0, 0.95, 0.08, 0.85, 0.0, 0.7, 0.16), (11, 1.7, 0.85, 0.02, 1.0, 0.0, 1.0, 0.04), (13, 1.0, 0.75, 0.0, 0.98, 0.0, 0.95, -0.08)):
        leaf = feather(length, width, plume(0.0, root='#a9b8e0', body='#ffffff', barbs=length * 2), 0.0, cup=0.5, quill=False)
        for i in range(count):
            k = i / (count - 1)
            at = pts[min(39, round((lo + (hi - lo) * k) * 39))]
            a = a0 + (a1 - a0) * k
            q = leaf.copy()
            bpy.context.scene.collection.objects.link(q)
            q.parent = e
            plate_on(q, (at.x, y + 0.012 * i, at.z), (math.sin(a), 0, -math.cos(a)), (0, -1, 0.1))
        leaf.location = (0, 90, 0)
    e.scale = (side, 1, 1)
    return e


def job_cover(_):
    """Key art for the lobby, 960 × 540: the Gatekeeper, its name, and what lies in its gate."""
    sc = reset(90, [(-1, '#0a0e34'), (-0.12, '#141f66'), (0.04, '#3b62c4'), (0.2, '#20398c'), (1, '#0d1650')], 0.9)
    sc.render.film_transparent = False
    sunlight(0.8, 2.6)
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
    for x, z, size, turn, build in ((-4.72, -1.78, 0.70, 0.12, sym_round), (-3.68, -2.36, 0.62, -0.1, sym_drop), (3.70, -2.34, 0.62, 0.1, sym_emerald), (4.66, -1.70, 0.78, -0.1, sym_crown)):
        e = empty((x, -3.0, z))
        build().parent = e
        e.scale = (size,) * 3
        e.rotation_euler = (0, turn, 0)
    e = empty((0, -3.6, -2.05))
    e.scale = (0.62,) * 3
    lettering('Aether Gates', 1.9, face_ivory(), e, (0, 0, 0), 1.0, 0.05, 0.2)
    light((0, -11, 1), (0, -3, -2), 260, 4, (1, 0.94, 0.84))
    camera(12.2, 12.2 * 540 / 960, dist=26, center=(0, -0.42))
    png = shoot('cover', 960, 540)
    if not QUICK:
        subprocess.run(['sips', '-s', 'format', 'jpeg', '-s', 'formatOptions', '82', png, '--out', os.path.join(ROOT, 'public', 'images', 'games', 'aethergates.jpg')], check=True, stdout=subprocess.DEVNULL)


JOBS = {'feathers': job_feathers, 'owl': job_owl, 'eye': job_eye, 'medallion': job_medallion, 'arm': job_arm, 'frame': job_frame, 'sym': job_sym, 'eggs': job_eggs, 'shells': job_shells, 'chick': job_chick,
        'glyphs': job_glyphs, 'titles': job_titles, 'logo': job_logo, 'clouds': job_clouds, 'parts': job_parts, 'pack': job_pack, 'cover': job_cover}

if __name__ == '__main__':
    wanted = [a for a in ARGS if a != 'quick'] or ['all']
    for a in wanted:
        job, _, rest = a.partition(':')
        names = [n for n in rest.split(',') if n]
        for key in (JOBS if job == 'all' else [job]):
            JOBS[key](names)
