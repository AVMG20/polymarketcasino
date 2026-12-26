"""
Kraken Ways: every symbol, the Kraken, the bathysphere and the sea, modelled in code.

    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P art/blender/slots/krakenways.py -- <job…>

Jobs: `sym[:helmet,wild…]`, `tentacle`, `kraken`, `frame`, `gauge`, `parts`, `glyphs`, `titles`, `logo`,
`bg[:wreck,midnight,abyss,trench]`, `cover`, or `all`. PNG frames go to $KW_TMP (default /tmp/krakenways), finished
sheets to public/slots/krakenways (WebP through cwebp). Add `quick` for a fast, noisy preview that is not published.

Front view: x right, z up, the camera looks along +y. A symbol fills about ±1 around the origin.
"""
import bpy, bmesh, json, math, os, random, struct, subprocess, sys, zlib
import numpy as np
from mathutils import Euler, Matrix, Vector, noise

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
OUT = os.path.join(ROOT, 'public', 'slots', 'krakenways')
TMP = os.environ.get('KW_TMP', '/tmp/krakenways')
os.makedirs(OUT, exist_ok=True)
os.makedirs(TMP, exist_ok=True)
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
QUICK = 'quick' in ARGS
FRAMES = 16
CELL = 232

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
FOG = None  # (colour hex near the bottom, colour hex near the top, density) for the sea scenes


def node(nt, kind, **inputs):
    n = nt.nodes.new(kind)
    for k, v in inputs.items():
        n.inputs[k.replace('_', ' ')].default_value = v
    return n


def mat(color, rough=0.4, metal=0.0, emit=0.0, coat=0.0, alpha=1.0, trans=0.0, sheen=0.0, sss=0.0,
        bump=0.0, scale=8.0, tint=None, tint_scale=3.0, worn=0.0, emit_color=None):
    """A principled material: `bump` noise relief, `tint` a second colour mixed in by noise, `worn` dirt in the noise's dark parts."""
    key = (color, rough, metal, emit, coat, alpha, trans, sheen, sss, bump, scale, tint, tint_scale, worn, emit_color, FOG)
    if key in _mats:
        return _mats[key]
    m = bpy.data.materials.new('m')
    m.use_nodes = True
    nt = m.node_tree
    b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = lin(color)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    b.inputs['Coat Weight'].default_value = coat
    b.inputs['Coat Roughness'].default_value = 0.08
    b.inputs['Alpha'].default_value = alpha
    b.inputs['Transmission Weight'].default_value = trans
    b.inputs['Sheen Weight'].default_value = sheen
    if sss:
        b.inputs['Subsurface Weight'].default_value = sss
        b.inputs['Subsurface Radius'].default_value = (0.3, 0.12, 0.08)
        b.inputs['Subsurface Scale'].default_value = 0.25
    if emit:
        b.inputs['Emission Color'].default_value = lin(emit_color or color)
        b.inputs['Emission Strength'].default_value = emit
    co = nt.nodes.new('ShaderNodeTexCoord')
    if tint:
        n = node(nt, 'ShaderNodeTexNoise', Scale=tint_scale, Detail=6.0, Roughness=0.62)
        nt.links.new(co.outputs['Object'], n.inputs['Vector'])
        r = nt.nodes.new('ShaderNodeValToRGB')
        r.color_ramp.elements[0].position = 0.4
        r.color_ramp.elements[1].position = 0.62
        r.color_ramp.elements[0].color = lin(tint)
        r.color_ramp.elements[1].color = lin(color)
        nt.links.new(n.outputs[0], r.inputs[0])
        nt.links.new(r.outputs[0], b.inputs['Base Color'])
        if worn:
            q = node(nt, 'ShaderNodeMapRange')
            q.inputs['To Min'].default_value = min(1, rough + worn)
            q.inputs['To Max'].default_value = rough
            q.inputs['From Min'].default_value = 0.4
            q.inputs['From Max'].default_value = 0.62
            nt.links.new(n.outputs[0], q.inputs['Value'])
            nt.links.new(q.outputs[0], b.inputs['Roughness'])
    if bump:
        n = node(nt, 'ShaderNodeTexNoise', Scale=scale, Detail=5.0)
        nt.links.new(co.outputs['Object'], n.inputs['Vector'])
        p = node(nt, 'ShaderNodeBump', Strength=min(1.0, bump), Distance=0.4 if FOG else 0.05)
        nt.links.new(n.outputs[0], p.inputs['Height'])
        nt.links.new(p.outputs[0], b.inputs['Normal'])
    fogged(nt)
    _mats[key] = m
    return m


def fogged(nt):
    """Sink a material into the scene's water: distance fades it to the fog colour of its height."""
    if not FOG:
        return
    low, high, density, near = FOG
    out = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL')
    surface = out.inputs['Surface'].links[0].from_socket
    cam = nt.nodes.new('ShaderNodeCameraData')
    geo = nt.nodes.new('ShaderNodeNewGeometry')
    z = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(geo.outputs['Position'], z.inputs[0])
    ramp = node(nt, 'ShaderNodeMapRange')
    ramp.inputs['From Min'].default_value = -2
    ramp.inputs['From Max'].default_value = 14
    nt.links.new(z.outputs['Z'], ramp.inputs['Value'])
    mixc = nt.nodes.new('ShaderNodeMix')
    mixc.data_type = 'RGBA'
    mixc.inputs[6].default_value = lin(low)
    mixc.inputs[7].default_value = lin(high)
    nt.links.new(ramp.outputs[0], mixc.inputs[0])
    em = nt.nodes.new('ShaderNodeEmission')
    nt.links.new(mixc.outputs[2], em.inputs[0])
    sub = nt.nodes.new('ShaderNodeMath')
    sub.operation = 'SUBTRACT'
    sub.inputs[1].default_value = near
    nt.links.new(cam.outputs['View Distance'], sub.inputs[0])
    mul = nt.nodes.new('ShaderNodeMath')
    mul.operation = 'MULTIPLY'
    mul.inputs[1].default_value = -density
    nt.links.new(sub.outputs[0], mul.inputs[0])
    ex = nt.nodes.new('ShaderNodeMath')
    ex.operation = 'EXPONENT'
    nt.links.new(mul.outputs[0], ex.inputs[0])
    inv = nt.nodes.new('ShaderNodeMath')
    inv.operation = 'SUBTRACT'
    inv.inputs[0].default_value = 1
    inv.use_clamp = True
    nt.links.new(ex.outputs[0], inv.inputs[1])
    mx = nt.nodes.new('ShaderNodeMixShader')
    nt.links.new(inv.outputs[0], mx.inputs[0])
    nt.links.new(surface, mx.inputs[1])
    nt.links.new(em.outputs[0], mx.inputs[2])
    nt.links.new(mx.outputs[0], out.inputs['Surface'])


def brass(): return mat('#e09a4c', 0.25, 1.0, tint='#a85c28', tint_scale=2.2, worn=0.16, bump=0.05, scale=5)
def old_brass(): return mat('#b5743c', 0.36, 1.0, tint='#4a6a5c', tint_scale=3.4, worn=0.3, bump=0.16, scale=9)
def copper(): return mat('#e08048', 0.22, 1.0, tint='#a04a22', tint_scale=2.4, worn=0.16, bump=0.05, scale=5)
def gold(): return mat('#ffb244', 0.2, 1.0)
def gilt(): return mat('#ffbe3c', 0.32, 0.35, coat=0.8, emit=0.12, emit_color='#ff9a1a')
def steel(): return mat('#9fb0bd', 0.28, 1.0, tint='#5d6d78', worn=0.2)
def dark(): return mat('#131a24', 0.35, 0.6)


def reset(samples=72):
    global FOG
    FOG = None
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
    sc.cycles.max_bounces = 8
    sc.cycles.transparent_max_bounces = 16
    sc.cycles.caustics_reflective = False
    sc.cycles.caustics_refractive = False
    sc.render.film_transparent = True
    sc.render.use_persistent_data = True
    # Keeps bright lamps and brass in colour instead of clipping them to white.
    sc.view_settings.view_transform = 'Khronos PBR Neutral'
    world((0.42, 0.62, 0.78), 0.5)
    return sc


def world(color, strength):
    w = bpy.data.worlds.new('w')
    bpy.context.scene.world = w
    w.use_nodes = True
    bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND')
    bg.inputs[0].default_value = (*color, 1)
    bg.inputs[1].default_value = strength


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


def studio(k=1.0):
    """Warm key from the upper left, a tall cool strip on the right, a rim from behind and a low teal bounce: wet brass under a lamp."""
    light((-3.2, -4.2, 4.4), (0, 0, 0), 420 * k, 2.4, (1, 0.94, 0.84))
    light((4.4, -2.4, 0.6), (0, 0, 0), 190 * k, 0.9, (0.55, 0.86, 1), 5)
    light((-4.2, -0.6, -0.4), (0, 0, 0), 60 * k, 0.6, (1, 0.8, 0.6), 4)
    light((0.6, 3.6, 3.2), (0, 0, 0.2), 330 * k, 2.2, (0.6, 0.9, 1))
    light((0, -3.2, -3.6), (0, 0, 0), 80 * k, 3, (0.2, 0.8, 0.85))
    # A broad warm wall behind the camera, mostly for the metals to reflect.
    light((0.8, -7, 1.2), (0, 0, 0), 420 * k, 7, (1, 0.86, 0.68))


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
        print(f'[kw] preview {png}')
        return
    target = os.path.join(OUT, name + '.webp')
    subprocess.run(['cwebp', '-quiet', '-q', str(quality), '-alpha_q', str(alpha_q), '-m', '6', '-sharp_yuv', png, '-o', target], check=True)
    print(f'[kw] {name}.webp {os.path.getsize(target) // 1024} KB')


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


# ---------------------------------------------------------------- modelling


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


#: Turns a lathe's axis (z) towards the viewer (-y).
FRONT = (math.pi / 2, 0, 0)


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


def text(body, size, m, depth=0.1, bev=0.02, offset=0.0, name='cinzel-latin-900-normal', parent=None, loc=(0, 0, 0), spacing=1.0, segments=4):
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


def rivets(points, r, m, parent=None, axis='y'):
    """Domed bolts at these points, facing the viewer."""
    for p in points:
        ball(p, r, m, parent, (1, 0.62, 1), 20)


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


SKIN = ('#8a1f50', '#35103e', '#e79a8c')


def skin(colors=SKIN, scale=1.0, spots=True, wet=0.32):
    """The Kraken's hide: mottled plum on top, pale underneath (vertex attribute `under`), pebbled and wet."""
    key = ('skin', colors, scale, spots, wet, FOG)
    if key in _mats:
        return _mats[key]
    top, deep, pale = colors
    m = bpy.data.materials.new('skin')
    m.use_nodes = True
    nt = m.node_tree
    b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    co = nt.nodes.new('ShaderNodeTexCoord')
    big = node(nt, 'ShaderNodeTexNoise', Scale=2.6 * scale, Detail=7.0, Roughness=0.65)
    nt.links.new(co.outputs['Object'], big.inputs['Vector'])
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position = 0.36
    ramp.color_ramp.elements[0].color = lin(deep)
    ramp.color_ramp.elements[1].position = 0.66
    ramp.color_ramp.elements[1].color = lin(top)
    nt.links.new(big.outputs[0], ramp.inputs[0])
    col = ramp.outputs[0]
    if spots:
        vo = node(nt, 'ShaderNodeTexVoronoi', Scale=5.5 * scale)
        nt.links.new(co.outputs['Object'], vo.inputs['Vector'])
        r2 = nt.nodes.new('ShaderNodeValToRGB')
        r2.color_ramp.elements[0].position = 0.12
        r2.color_ramp.elements[0].color = (1, 1, 1, 1)
        r2.color_ramp.elements[1].position = 0.24
        r2.color_ramp.elements[1].color = (0, 0, 0, 1)
        nt.links.new(vo.outputs['Distance'], r2.inputs[0])
        mx = nt.nodes.new('ShaderNodeMix')
        mx.data_type = 'RGBA'
        nt.links.new(r2.outputs[0], mx.inputs[0])
        nt.links.new(col, mx.inputs[6])
        mx.inputs[7].default_value = lin('#ff7a5c')
        half = nt.nodes.new('ShaderNodeMix')
        half.data_type = 'RGBA'
        half.inputs[0].default_value = 0.55
        nt.links.new(col, half.inputs[6])
        nt.links.new(mx.outputs[2], half.inputs[7])
        col = half.outputs[2]
    at = nt.nodes.new('ShaderNodeAttribute')
    at.attribute_name = 'under'
    under = nt.nodes.new('ShaderNodeMix')
    under.data_type = 'RGBA'
    nt.links.new(at.outputs['Fac'], under.inputs[0])
    nt.links.new(col, under.inputs[6])
    under.inputs[7].default_value = lin(pale)
    nt.links.new(under.outputs[2], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = 0.42
    b.inputs['Coat Weight'].default_value = wet
    b.inputs['Coat Roughness'].default_value = 0.12
    b.inputs['Subsurface Weight'].default_value = 0.18
    b.inputs['Subsurface Radius'].default_value = (0.4, 0.12, 0.1)
    b.inputs['Subsurface Scale'].default_value = 0.2
    fine = node(nt, 'ShaderNodeTexVoronoi', Scale=17.0 * scale)
    nt.links.new(co.outputs['Object'], fine.inputs['Vector'])
    p = node(nt, 'ShaderNodeBump', Strength=0.45, Distance=0.035 / scale)
    p.invert = True
    nt.links.new(fine.outputs['Distance'], p.inputs['Height'])
    nt.links.new(p.outputs[0], b.inputs['Normal'])
    fogged(nt)
    _mats[key] = m
    return m


def tentacle(points, r0, r1, colors=SKIN, side=(0, -1, -0.6), parent=None, rings=140, scale=1.0, suckers=True, power=0.85, gap=1.05, sucker=0.36, cap=False):
    """An arm swept along a smooth path, `r0` thick at the base and `r1` at the tip; suckers sit on the `side` direction."""
    path = spline(points, rings)
    seg = 28
    verts, faces, under = [], [], []
    side = Vector(side)
    frames = []
    length = 0.0
    dist = [0.0]
    for i in range(1, rings):
        length += (path[i] - path[i - 1]).length
        dist.append(length)
    prev = None
    for i, p in enumerate(path):
        tan = (path[min(i + 1, rings - 1)] - path[max(i - 1, 0)]).normalized()
        n = (side if prev is None else prev) - tan * (side if prev is None else prev).dot(tan)
        if n.length < 1e-4:
            n = tan.orthogonal()
        n.normalize()
        # Drift back towards the wanted side so the suckers don't wander off on long curls.
        want = side - tan * side.dot(tan)
        if want.length > 0.2:
            n = (n * 0.8 + want.normalized() * 0.2).normalized()
        prev = n
        bn = tan.cross(n).normalized()
        t = dist[i] / length
        r = r0 + (r1 - r0) * t ** power
        frames.append((p, n, bn, tan, r))
        for k in range(seg):
            a = k / seg * math.tau
            c, s = math.cos(a), math.sin(a)
            flat = 0.84 if c > 0 else 1.0
            verts.append(p + (n * c * flat + bn * s) * r)
            under.append(max(0.0, min(1.0, (c - 0.35) / 0.3)))
    for i in range(rings - 1):
        faces += [(i * seg + k, i * seg + (k + 1) % seg, (i + 1) * seg + (k + 1) % seg, (i + 1) * seg + k) for k in range(seg)]
    faces.append(tuple(range(seg))[::-1])
    faces.append(tuple((rings - 1) * seg + k for k in range(seg)))
    o = mesh(verts, faces, skin(colors, scale), True, parent)
    at = o.data.attributes.new('under', 'FLOAT', 'POINT')
    at.data.foreach_set('value', under)
    if suckers:
        rim, cup = mat('#ffd2bd', 0.35, coat=0.5, sss=0.2), mat('#a33a55', 0.45, coat=0.3)
        ring_me = bpy.data.meshes.new('sucker')
        bm = bmesh.new()
        prof = [(0.0, 0.05), (0.42, 0.06), (0.6, 0.2), (0.78, 0.34), (0.95, 0.24), (1.02, 0.0), (1.0, -0.4)]
        steps = 20
        vs = [[bm.verts.new((r * math.cos(j / steps * math.tau), r * math.sin(j / steps * math.tau), h)) for r, h in prof[1:]] for j in range(steps)]
        mid = bm.verts.new((0, 0, 0.05))
        for j in range(steps):
            q = (j + 1) % steps
            f = bm.faces.new((mid, vs[j][0], vs[q][0]))
            f.material_index = 1
            for k in range(len(prof) - 2):
                f = bm.faces.new((vs[j][k], vs[j][k + 1], vs[q][k + 1], vs[q][k]))
                f.material_index = 1 if k == 0 else 0
        for f in bm.faces:
            f.smooth = True
        bm.to_mesh(ring_me)
        bm.free()
        ring_me.materials.append(rim)
        ring_me.materials.append(cup)
        d = r0 * 0.6
        row = 0
        while d < length * 0.985:
            i = min(range(rings), key=lambda q: abs(dist[q] - d))
            p, n, bn, tan, r = frames[i]
            size = r * sucker
            for sgn in (-1, 1):
                a = sgn * 0.44
                out = n * math.cos(a) + bn * math.sin(a)
                where = p + out * r * 0.84 + tan * (sgn * size * 0.5)
                s = bpy.data.objects.new('s', ring_me)
                bpy.context.scene.collection.objects.link(s)
                rot = out.to_track_quat('Z', 'Y').to_matrix().to_4x4()
                s.matrix_world = Matrix.Translation(where) @ rot @ Matrix.Diagonal((size, size, size, 1))
                if parent:
                    s.parent = parent
            d += max(size * 2 * gap, length / 400)
            row += 1
    return o


# ---------------------------------------------------------------- symbols
# Each returns `pose(t)`, t in [0, 1): the symbol's own win animation, looping.


def wave(t, amp, phase=0.0):
    return amp * math.sin((t + phase) * math.tau)


def sym_helmet():
    root = empty()
    c, b = copper(), brass()
    # Dome, neck ring and the breastplate that flares over the shoulders.
    ball((0, 0, 0.28), 0.6, c, root, (1, 1, 1.04), 64)
    lathe([(0.5, -0.12), (0.62, -0.12), (0.66, -0.17), (0.66, -0.26), (0.62, -0.31), (0.5, -0.31)], b, root)
    plate = lathe([(0.52, -0.26), (0.6, -0.32), (0.74, -0.42), (0.88, -0.58), (0.94, -0.78), (0.9, -0.84), (0.8, -0.84)], c, root)
    plate.scale = (1, 0.72, 1)
    torus((0, 0, -0.8), 0.92, 0.055, b, root, (0, 0, 0)).scale = (1, 0.72, 1)
    for i in range(10):
        a = math.pi + (i + 0.5) / 10 * math.pi
        rivets([(0.8 * math.cos(a), 0.6 * math.sin(a) * 0.95, -0.56)], 0.052, b, root)
    glass = mat('#0c3a44', 0.05, coat=1, emit=0.45, emit_color='#18d8c4')
    lamp = mat('#aefcf0', 0.3, emit=1.2)
    # Front window with its cross bars, two side windows, the top vent.
    for loc, r, yaw, tilt in (((0, -0.6, 0.32), 0.3, 0, 0), ((-0.52, -0.3, 0.32), 0.2, -62, 0), ((0.52, -0.3, 0.32), 0.2, 62, 0), ((0, -0.36, 0.82), 0.16, 0, -52)):
        w = empty(loc, root)
        w.rotation_euler = (math.radians(tilt), 0, math.radians(yaw))
        lathe([(r * 0.72, 0.08), (r * 0.8, 0.13), (r * 1.04, 0.13), (r * 1.14, 0.06), (r * 1.14, -0.14)], b, w, rot=FRONT)
        ball((0, 0.02, 0), r * 0.86, glass, w, (1, 0.34, 1))
        if r > 0.25:
            for k in (-1, 0, 1):
                pipe([(k * r * 0.42, -0.11, -r * 0.92), (k * r * 0.42, -0.15, 0), (k * r * 0.42, -0.11, r * 0.92)], 0.022, b, w)
            pipe([(-r * 0.92, -0.11, 0), (0, -0.16, 0), (r * 0.92, -0.11, 0)], 0.022, b, w)
        rivets([(r * 1.09 * math.cos(q * math.tau / 8 + 0.4), -0.08, r * 1.09 * math.sin(q * math.tau / 8 + 0.4)) for q in range(8)], r * 0.1, b, w)
    ball((0.05, -0.62, 0.36), 0.05, lamp, root)
    pipe([(0.46, 0.2, 0.62), (0.72, 0.1, 0.8), (0.9, 0, 0.6), (0.86, -0.1, 0.2)], 0.06, b, root)
    lathe([(0, 0.12), (0.08, 0.12), (0.1, 0.06), (0.1, 0)], b, root, (0, 0.1, 0.88))
    l = bpy.data.lights.new('p', 'POINT')
    l.color = (0.3, 1, 0.9)
    l.energy = 3
    lo = bpy.data.objects.new('p', l)
    bpy.context.scene.collection.objects.link(lo)
    lo.location = (0, -0.75, 0.32)
    lo.parent = root

    def pose(t):
        root.rotation_euler = (math.radians(4 + wave(t, 5, 0.25)), 0, math.radians(-14 + wave(t, 24)))
        l.energy = 3 + 6 * max(0, math.sin(t * math.tau))
    return pose, (2.24, 0)


def fin(points, m, parent, thick=0.03, loc=(0, 0, 0)):
    """A webbed fin: a flat polygon in the xz plane."""
    n = len(points)
    v = [(x, -thick / 2, z) for x, z in points] + [(x, thick / 2, z) for x, z in points]
    f = [tuple(range(n)), tuple(range(n, 2 * n))[::-1]] + [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)]
    o = mesh(v, f, m, False, parent, loc)
    return bevel(o, thick * 0.4, 2)


def sym_angler():
    root = empty()
    hide = mat('#5b46d6', 0.34, coat=0.6, tint='#27196e', tint_scale=2.6, bump=0.3, scale=7, sss=0.1)
    belly = mat('#2fc2c4', 0.4, coat=0.4, tint='#5b46d6', tint_scale=2)
    finm = mat('#3fe0d0', 0.4, coat=0.4, sss=0.3, emit=0.15)
    tooth = mat('#fff6dc', 0.25, coat=0.6)
    gum = mat('#c2255c', 0.4, coat=0.7)
    maw = mat('#3a0620', 0.6)
    body = empty((-0.02, 0, 0.0), root)

    def shell(cut, flip, m, thick, parent, loc):
        """Half of the head: a squashed ball without the wedge the mouth takes."""
        bm = bmesh.new()
        bmesh.ops.create_uvsphere(bm, u_segments=64, v_segments=40, radius=1)
        for v in bm.verts:
            # Pointed towards the tail, fat at the jaw.
            k = max(0, v.co.x)
            v.co.z *= 1 - 0.55 * k ** 1.6
            v.co.y *= 1 - 0.6 * k ** 1.5
        n = Vector((cut[0], 0, cut[1])).normalized()
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0.28, 0, 0), plane_no=n if flip else -n, clear_outer=True)
        me = bpy.data.meshes.new('shell')
        bm.to_mesh(me)
        bm.free()
        o = bpy.data.objects.new('shell', me)
        o.location = loc
        o.scale = (0.78, 0.6, 0.66)
        link(o, m, True, parent)
        s = o.modifiers.new('s', 'SOLIDIFY')
        s.thickness = thick
        s.offset = -1
        return o

    shell((0.36, 1), False, hide, 0.09, body, (0, 0, 0))
    jaw = empty((0.24, 0, -0.02), body)
    shell((-0.12, 1), True, belly, 0.09, jaw, (-0.24, 0, 0.0))
    ball((0.12, 0, -0.02), 0.5, maw, body, (0.95, 0.8, 0.78))
    # Teeth along both rims: long, crooked, a few very long.
    rnd = random.Random(4)
    for upper in (True, False):
        for i in range(13):
            a = math.radians(-78 + i * 13)
            x, y = -math.cos(a), math.sin(a)
            rim_x, rim_y = x * 0.72, y * 0.54
            big = 0.2 + 0.13 * rnd.random() + (0.1 if i in (4, 8) else 0)
            lean = 0.36 * (rim_x - 0.2) if upper else -0.12 * (rim_x - 0.2)
            z = (0.02 - lean) if upper else (0.02 - lean) * 0.7 - 0.04
            o = lathe([(0.052, 0), (0.045, big * 0.35), (0.026, big * 0.75), (0, big)], tooth, body if upper else jaw, (rim_x if upper else rim_x - 0.24, rim_y, z), (math.pi + 0.12 if upper else -0.1, rnd.uniform(-0.2, 0.2), 0), 12)
    for s in (-1, 1):
        eye = empty((-0.3, s * 0.42, 0.36), body)
        ball((0, 0, 0), 0.17, hide, eye)
        ball((-0.02, s * 0.07, 0.01), 0.135, mat('#fff3b0', 0.1, coat=1, emit=0.5), eye)
        ball((-0.05, s * 0.17, 0.0), 0.062, mat('#140a18', 0.05, coat=1), eye)
    fin([(-0.1, 0.0), (0.0, 0.3), (0.12, 0.2), (0.24, 0.36), (0.34, 0.2), (0.5, 0.24), (0.5, 0)], finm, body, 0.05, (0.02, 0, 0.5))
    tail = empty((0.74, 0, 0), body)
    fin([(-0.1, 0.12), (0.12, 0.2), (0.4, 0.44), (0.34, 0.16), (0.46, 0), (0.34, -0.16), (0.4, -0.4), (0.12, -0.18), (-0.1, -0.12)], finm, tail, 0.05)
    side = empty((0.3, -0.42, -0.1), body)
    fin([(0, 0.1), (0.3, 0.2), (0.26, 0.04), (0.36, -0.06), (0.24, -0.12), (0.26, -0.26), (0, -0.12)], finm, side, 0.05)
    stalk = empty((-0.18, 0, 0.58), body)
    bulb = mat('#fff27a', 0.2, emit=2.2, emit_color='#ffd23c')
    pipe([(0, 0, 0), (-0.05, -0.04, 0.3), (-0.34, -0.1, 0.44), (-0.6, -0.16, 0.26)], 0.032, hide, stalk)
    ball((-0.62, -0.17, 0.16), 0.125, bulb, stalk)
    l = bpy.data.lights.new('p', 'POINT')
    l.color = (1, 0.86, 0.35)
    l.energy = 14
    l.shadow_soft_size = 0.12
    lo = bpy.data.objects.new('p', l)
    bpy.context.scene.collection.objects.link(lo)
    lo.location = (-0.72, -0.42, 0.14)
    lo.parent = stalk

    def pose(t):
        bite = max(0, math.sin(t * math.tau * 2)) if t < 0.5 else 0
        root.rotation_euler = (0.05, 0, math.radians(24 + wave(t, 9)))
        jaw.rotation_euler = (0, -math.radians(20 - 17 * bite + wave(t, 3)), 0)
        stalk.rotation_euler = (0, math.radians(wave(t, 9, 0.1)), math.radians(wave(t, 8)))
        tail.rotation_euler = (0, 0, math.radians(wave(t, 26, 0.3)))
        side.rotation_euler = (math.radians(20), 0, math.radians(-38 + wave(t, 20, 0.6)))
        l.energy = 14 + 12 * bite
    return pose, (2.42, 0.06)


def sym_compass():
    root = empty()
    b = brass()
    lathe([(0, -0.16), (0.7, -0.16), (0.82, -0.12), (0.9, 0.0), (0.92, 0.12), (0.9, 0.2), (0.83, 0.24), (0.78, 0.21), (0.75, 0.1), (0.75, 0.0)], b, root, rot=FRONT)
    face = mat('#123f5c', 0.4, coat=0.3, tint='#0c2b44', tint_scale=2)
    lathe([(0, 0.0), (0.77, 0.0)], face, root, (0, -0.03, 0), FRONT)
    cream = mat('#ffe9bd', 0.35, coat=0.3)
    torus((0, -0.05, 0), 0.63, 0.014, gold(), root)
    # The rose: eight bevelled points, light and dark halves.
    for i in range(8):
        long = i % 2 == 0
        a = i / 8 * math.tau
        r, w = (0.6, 0.13) if long else (0.4, 0.1)
        tip, left, right = (math.sin(a) * r, math.cos(a) * r), (math.sin(a - 0.785) * w, math.cos(a - 0.785) * w), (math.sin(a + 0.785) * w, math.cos(a + 0.785) * w)
        y0, top = -0.05, -0.12
        for q, m in ((left, cream if long else gold()), (right, mat('#e0762f', 0.35, coat=0.4) if long else mat('#a8651f', 0.3, 1))):
            mesh([(0, top, 0), (tip[0], y0 - 0.01, tip[1]), (q[0], y0, q[1]), (0, y0, 0)], [(0, 1, 2), (0, 2, 3), (0, 3, 1), (1, 3, 2)], m, False, root)
    for i in range(24):
        a = i / 24 * math.tau
        box((0.7 * math.sin(a), -0.05, 0.7 * math.cos(a)), (0.02, 0.02, 0.07 if i % 6 else 0.1), gold(), root, 0, (0, a, 0))
    needle = empty((0, -0.16, 0), root)
    for sgn, m in ((1, mat('#ff3b30', 0.25, coat=0.8, emit=0.25)), (-1, mat('#eef6ff', 0.25, coat=0.8))):
        mesh([(-0.085, 0, 0), (0.085, 0, 0), (0, 0, 0.62 * sgn), (0, -0.05, 0.0)], [(0, 3, 2), (3, 1, 2), (0, 2, 1), (0, 1, 3)], m, False, needle)
    lathe([(0, 0.07), (0.05, 0.06), (0.08, 0)], gold(), needle, rot=FRONT)
    rivets([(0.85 * math.cos(q / 16 * math.tau + 0.13), -0.225, 0.85 * math.sin(q / 16 * math.tau + 0.13)) for q in range(16)], 0.036, gold(), root)
    ring = empty((0, 0, 0.92), root)
    lathe([(0.1, 0), (0.12, 0.04), (0.12, 0.1), (0, 0.12)], b, ring)
    torus((0, 0, 0.16), 0.11, 0.032, b, ring)

    def pose(t):
        root.location = (0, 0, -0.08)
        root.rotation_euler = (math.radians(-10 + wave(t, 6)), 0, math.radians(16 + wave(t, 16, 0.2)))
        needle.rotation_euler = (0, math.radians(38) + t * math.tau * 2, 0)
    return pose, (2.3, 0.05)


def emblem(parent, m, y):
    """A little kraken in relief: head, eyes, eight curling arms."""
    s = -1 if y < 0 else 1
    ball((0, y, 0.17), 0.21, m, parent, (0.92, 0.4, 1.16))
    ball((-0.075, y + s * 0.09, 0.1), 0.045, mat('#8a4a08', 0.4, 1), parent)
    ball((0.075, y + s * 0.09, 0.1), 0.045, mat('#8a4a08', 0.4, 1), parent)
    for side in (-1, 1):
        for a in ((0.1, 0.36, 0.06, 0.46, 0.2), (0.09, 0.3, -0.16, 0.48, -0.08), (0.07, 0.2, -0.3, 0.36, -0.36), (0.03, 0.05, -0.32, 0.16, -0.48)):
            pipe([(side * a[0], y, 0.02), (side * a[1], y, a[2]), (side * a[3], y, a[4]), (side * (a[3] + 0.03), y, a[4] + 0.12), (side * (a[3] - 0.06), y, a[4] + 0.12)], 0.038, m, parent)


def coin_model(root, r=0.88):
    g = gold()
    lathe([(0, 0.07), (r * 0.8, 0.07), (r * 0.84, 0.13), (r * 0.95, 0.13), (r, 0.08), (r, -0.08), (r * 0.95, -0.13), (r * 0.84, -0.13), (r * 0.8, -0.07), (0, -0.07)], g, root, rot=FRONT, steps=120)
    for y in (-0.1, 0.1):
        rivets([(r * 0.73 * math.cos(q / 26 * math.tau), y * 0.75, r * 0.73 * math.sin(q / 26 * math.tau)) for q in range(26)], 0.032, g, root)
        emblem(root, g, y)
    for q in range(48):
        a = q / 48 * math.tau
        box((r * math.cos(a), 0, r * math.sin(a)), (0.02, 0.15, 0.03), g, root, 0, (0, -a, 0))


def sym_doubloon():
    root = empty()
    coin_model(root)

    def pose(t):
        root.rotation_euler = (math.radians(-8), math.radians(wave(t, 5)), math.radians(18) + t * math.tau)
    return pose, (2.0, 0)


def valve(m, inner, parent, up):
    """One scallop shell half: fourteen ribs fanning out from the hinge."""
    nu, nv = 96, 28
    verts, faces = [], []
    for j in range(nv):
        r = j / (nv - 1)
        for i in range(nu + 1):
            u = i / nu * 2 - 1
            a = u * math.radians(76)
            rib = math.cos(u * 14 * math.pi)
            rr = r * (0.98 + 0.045 * rib * r)
            x = math.sin(a) * rr * 0.98
            y = -math.cos(a) * rr * 0.98
            z = (math.sin(min(1, r * 1.04) * math.pi) ** 0.75 * 0.3 + 0.028 * rib * r) * math.cos(u * 1.2) ** 0.6
            verts.append((x, y, z if up else -z))
    for j in range(nv - 1):
        faces += [(j * (nu + 1) + i, j * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i) for i in range(nu)]
    o = mesh(verts, faces, m, True, parent)
    o.data.materials.append(inner)
    s = o.modifiers.new('s', 'SOLIDIFY')
    s.thickness = 0.05
    s.offset = 0
    s.material_offset = 1
    s.use_rim = True
    return o


def sym_pearl():
    root = empty((0, 0.45, -0.34))
    outer = mat('#ff6f91', 0.32, coat=0.6, tint='#ff9f7a', tint_scale=1.5)
    inner = mat('#ffe3ec', 0.18, coat=1, tint='#c8e6ff', tint_scale=1.1, sss=0.2)
    low = empty((0, 0, 0), root)
    valve(outer, outer, low, False)
    lip = empty((0, 0, 0.012), root)
    valve(inner, inner, lip, False).scale = (0.93, 0.93, 0.8)
    lid = empty((0, 0, 0.02), root)
    valve(inner, outer, lid, True)
    ball((0, -0.5, 0.06), 0.3, mat('#fdf6ff', 0.08, coat=1, tint='#e2cfff', tint_scale=1.2, sss=0.3, emit=0.0), root)
    pipe([(-0.24, 0.02, 0), (0, 0.06, 0.02), (0.24, 0.02, 0)], 0.08, outer, root)
    l = bpy.data.lights.new('p', 'POINT')
    l.color = (1, 0.85, 0.95)
    l.energy = 3
    lo = bpy.data.objects.new('p', l)
    bpy.context.scene.collection.objects.link(lo)
    lo.location = (0, -0.6, 0.7)
    lo.parent = root

    def pose(t):
        root.rotation_euler = (math.radians(24), 0, math.radians(wave(t, 14)))
        lid.rotation_euler = (math.radians(-60 - wave(t, 16, 0.25)), 0, 0)
        l.energy = 3 + wave(t, 2.5)
    return pose, (2.12, 0.02)


def iris(r, parent, loc=(0, 0, 0), hot='#ffd54a', edge='#e2520c', slit=True, strength=1.6):
    """A big wet eye looking at the viewer: glowing iris with radial fibres and a level octopus pupil."""
    m = bpy.data.materials.new('iris')
    m.use_nodes = True
    nt = m.node_tree
    b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    co = nt.nodes.new('ShaderNodeTexCoord')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(co.outputs['Object'], sep.inputs[0])
    ang = nt.nodes.new('ShaderNodeMath')
    ang.operation = 'ARCTAN2'
    nt.links.new(sep.outputs['X'], ang.inputs[0])
    nt.links.new(sep.outputs['Z'], ang.inputs[1])
    comb = nt.nodes.new('ShaderNodeCombineXYZ')
    k = nt.nodes.new('ShaderNodeMath')
    k.operation = 'MULTIPLY'
    k.inputs[1].default_value = 5
    nt.links.new(ang.outputs[0], k.inputs[0])
    nt.links.new(k.outputs[0], comb.inputs[0])
    rad = nt.nodes.new('ShaderNodeVectorMath')
    rad.operation = 'LENGTH'
    flat = nt.nodes.new('ShaderNodeCombineXYZ')
    nt.links.new(sep.outputs['X'], flat.inputs[0])
    nt.links.new(sep.outputs['Z'], flat.inputs[2])
    nt.links.new(flat.outputs[0], rad.inputs[0])
    n = node(nt, 'ShaderNodeTexNoise', Scale=3.0, Detail=4.0)
    nt.links.new(comb.outputs[0], n.inputs['Vector'])
    add = nt.nodes.new('ShaderNodeMath')
    add.operation = 'MULTIPLY_ADD'
    add.inputs[1].default_value = 0.34
    nt.links.new(n.outputs[0], add.inputs[0])
    nt.links.new(rad.outputs['Value'], add.inputs[2])
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    e = ramp.color_ramp.elements
    e[0].position = 0.3
    e[0].color = lin('#fff3a8')
    e[1].position = 1.0
    e[1].color = lin('#3a0a08')
    for p, c in ((0.5, hot), (0.78, edge), (0.93, '#7a1a08')):
        q = e.new(p)
        q.color = lin(c)
    nt.links.new(add.outputs[0], ramp.inputs[0])
    nt.links.new(ramp.outputs[0], b.inputs['Base Color'])
    nt.links.new(ramp.outputs[0], b.inputs['Emission Color'])
    b.inputs['Emission Strength'].default_value = strength
    b.inputs['Roughness'].default_value = 0.06
    b.inputs['Coat Weight'].default_value = 1
    fogged(nt)
    eye = empty(loc, parent)
    ball((0, 0, 0), r, m, eye, (1, 1, 1), 64)
    if slit:
        pupil = ball((0, -r * 0.86, 0), r, mat('#07030a', 0.03, coat=1), eye, (0.52, 0.16, 0.2), 40)
        pupil.name = 'pupil'
    return eye


def sym_wild():
    root = empty((0, 0, 0.14))
    lathe([(0.55, 0.0), (0.58, 0.14), (0.68, 0.17), (0.78, 0.12), (0.8, 0.0), (0.78, -0.1)], brass(), root, rot=FRONT)
    ball((0, 0.12, 0), 0.6, mat('#1a0716', 0.5), root, (1, 0.4, 1))
    eye = iris(0.5, root, (0, 0.06, 0), strength=1.3)
    lids = []
    for up in (1, -1):
        bm = bmesh.new()
        bmesh.ops.create_uvsphere(bm, u_segments=56, v_segments=32, radius=0.565)
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, 0), plane_no=(0, 0, -up), clear_outer=True)
        me = bpy.data.meshes.new('lid')
        bm.to_mesh(me)
        bm.free()
        lid = bpy.data.objects.new('lid', me)
        lid.location = (0, 0.06, 0)
        link(lid, skin(scale=1.4, spots=False), True, root)
        s = lid.modifiers.new('s', 'SOLIDIFY')
        s.thickness = 0.05
        lids.append((lid, up))
    # Arms come out from behind the ring, wrap over its edge and curl at the tips.
    for a0, turn, lift in ((2.5, -1.5, 1), (0.64, 1.5, 1), (3.5, 1.25, 1), (-0.36, -1.25, 1)):
        pts = []
        for i in range(12):
            f = i / 11
            a = a0 + turn * (f - 0.12) * 0.9
            r = 0.66 + 0.2 * math.sin(min(1, f * 1.5) * math.pi) + (0.12 * math.sin(f * 9) if f > 0.6 else 0)
            y = 0.3 - 0.62 * math.sin(min(1, f * 1.7) * math.pi / 2)
            pts.append((math.cos(a) * r, y, math.sin(a) * r * 0.96))
        tentacle(pts, 0.17, 0.02, parent=root, side=(math.cos(a0 + turn * 0.4) * -1, 0.1, math.sin(a0 + turn * 0.4) * -1), rings=80, scale=1.6, sucker=0.4)
    sign = empty((0, -0.52, -0.6), root)
    box((0, 0.06, 0), (1.66, 0.1, 0.46), mat('#5a1636', 0.35, coat=0.6), sign, 0.05)
    text('WILD', 0.56, gilt(), 0.04, 0.016, -0.004, 'alfa-slab-one-latin-400-normal', sign, (0, -0.02, -0.005), 1.04)
    for x in (-0.78, 0.78):
        rivets([(x, 0, 0.17), (x, 0, -0.17)], 0.034, gold(), sign)

    def pose(t):
        blink = max(0, 1 - abs(t - 0.5) / 0.12)
        eye.rotation_euler = (math.radians(wave(t, 5, 0.3)), 0, math.radians(wave(t, 24)))
        for lid, up in lids:
            lid.rotation_euler = (up * math.radians(-(50 if up > 0 else 42) * (1 - blink)), 0, 0)
        root.rotation_euler = (0, math.radians(wave(t, 4)), math.radians(wave(t, 9, 0.2)))
        sign.rotation_euler = (math.radians(-6), 0, 0)
    return pose, (2.12, 0)


def chain_links(top, bottom, m, parent, size=0.12):
    z, i = top, 0
    while z > bottom:
        torus((0, 0, z), size, size * 0.3, m, parent, FRONT if i % 2 else (math.pi / 2, 0, math.pi / 2), 28).scale = (0.72, 1, 1)
        z -= size * 1.45
        i += 1


def bathysphere(root, red='#e5261c'):
    paint = mat(red, 0.24, coat=0.8, tint='#b0130f', tint_scale=2, bump=0.05)
    b = brass()
    ball((0, 0, 0), 0.7, paint, root, (1, 1, 1), 72)
    for z, r in ((0.36, 0.615), (-0.38, 0.605)):
        torus((0, 0, z), r, 0.05, b, root, (0, 0, 0))
        rivets([((r + 0.03) * math.cos(q / 20 * math.tau), (r + 0.03) * math.sin(q / 20 * math.tau), z) for q in range(20)], 0.034, gold(), root)
    hot = mat('#fff0a0', 0.2, coat=1, emit=1.7, emit_color='#ffb52a')
    w = empty((0, -0.62, 0.0), root)
    lathe([(0.28, 0.06), (0.31, 0.17), (0.42, 0.17), (0.48, 0.08), (0.48, -0.16)], b, w, rot=FRONT)
    ball((0, 0.02, 0), 0.34, hot, w, (1, 0.3, 1))
    rivets([(0.415 * math.cos(q / 8 * math.tau + 0.39), -0.15, 0.415 * math.sin(q / 8 * math.tau + 0.39)) for q in range(8)], 0.042, gold(), w)
    for s in (-1, 1):
        lathe([(0, 0.24), (0.12, 0.24), (0.15, 0.2), (0.12, 0), (0.09, -0.1)], b, root, (s * 0.72, -0.12, 0.04), (math.radians(90), 0, s * math.radians(38)))
        ball((s * 0.86, -0.32, 0.04), 0.1, hot, root)
        pipe([(s * 0.3, -0.1, -0.6), (s * 0.52, -0.16, -0.84), (s * 0.74, -0.16, -0.86)], 0.055, b, root)
    pipe([(-0.7, -0.28, -0.87), (0.7, -0.28, -0.87)], 0.05, b, root, smooth=False)
    lathe([(0.3, 0), (0.3, 0.08), (0.2, 0.12), (0.14, 0.2), (0, 0.2)], b, root, (0, 0, 0.62))
    l = bpy.data.lights.new('p', 'POINT')
    l.color = (1, 0.75, 0.25)
    l.energy = 9
    lo = bpy.data.objects.new('p', l)
    bpy.context.scene.collection.objects.link(lo)
    lo.location = (0, -1.15, 0.05)
    lo.parent = root
    return l


def sym_scatter():
    root = empty((0, 0, -0.06))
    ship = empty((0, 0, 1.4), root)
    hull = empty((0, 0, -1.32), ship)
    lamp = bathysphere(hull)
    chain_links(0.02, -0.56, steel(), ship, 0.1)
    sign = empty((0, -0.86, -0.62), hull)
    box((0, 0.05, 0), (1.3, 0.1, 0.42), mat('#0d2c3f', 0.35, coat=0.6), sign, 0.05)
    text('DIVE', 0.5, gilt(), 0.04, 0.016, -0.004, 'alfa-slab-one-latin-400-normal', sign, (0, -0.02, -0.005), 1.06)

    def pose(t):
        ship.rotation_euler = (math.radians(4), math.radians(wave(t, 7)), math.radians(wave(t, 14, 0.2)))
        lamp.energy = 9 + 7 * math.sin(t * math.tau * 2) ** 2
    return pose, (2.12, 0)


LETTERS = {
    'ten': ('10', '#1fae7c', '#0a5c4a', 1.95), 'jack': ('J', '#17a6c4', '#0a4f74', 2.5), 'queen': ('Q', '#2f7df0', '#152c94', 2.3),
    'king': ('K', '#6a55f0', '#2c1a94', 2.4), 'ace': ('A', '#a845e8', '#4a1488', 2.4)
}


def glass_mat(color, deep):
    """Sea glass: lit from inside at the top, deep at the foot, frosted by the sand."""
    m = mat(color, 0.16, coat=1, sss=0.2, tint=deep, tint_scale=0.7)
    nt = m.node_tree
    b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    geo = nt.nodes.new('ShaderNodeNewGeometry')
    z = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(geo.outputs['Position'], z.inputs[0])
    q = nt.nodes.new('ShaderNodeMapRange')
    q.inputs['From Min'].default_value = -0.75
    q.inputs['From Max'].default_value = 0.8
    nt.links.new(z.outputs['Z'], q.inputs['Value'])
    r = nt.nodes.new('ShaderNodeValToRGB')
    r.color_ramp.elements[0].color = lin(deep)
    r.color_ramp.elements[1].color = lin(color)
    nt.links.new(q.outputs[0], r.inputs[0])
    nt.links.new(r.outputs[0], b.inputs['Base Color'])
    nt.links.new(r.outputs[0], b.inputs['Emission Color'])
    b.inputs['Emission Strength'].default_value = 0.3
    return m


def starfish(parent, loc, r, m, turn=0.0):
    e = empty(loc, parent)
    e.rotation_euler = (0, turn, 0)
    ball((0, 0, 0), r * 0.42, m, e, (1, 0.6, 1), 24)
    for i in range(5):
        a = i / 5 * math.tau + math.pi / 2
        pts = [(math.cos(a) * r * f, -0.05 * r * math.sin(f * 3), math.sin(a) * r * f) for f in (0.05, 0.4, 0.75, 1.0)]
        o = pipe(pts, r * 0.2, m, e)
        for p, k in zip(o.data.splines[0].points, (1.35, 1.1, 0.7, 0.3)):
            p.radius = k


def coral(parent, loc, m, seed, size=0.4):
    rnd = random.Random(seed)

    def grow(p, a, length, r, depth):
        q = (p[0] + math.cos(a) * length, p[1] - 0.02, p[2] + math.sin(a) * length)
        pipe([p, ((p[0] + q[0]) / 2 + rnd.uniform(-0.02, 0.02), p[1], (p[2] + q[2]) / 2), q], r, m, parent)
        ball(q, r * 1.12, m, parent, seg=16)
        if depth:
            for s in (-1, 1):
                grow(q, a + s * rnd.uniform(0.3, 0.6), length * 0.74, r * 0.8, depth - 1)
    grow(loc, math.pi / 2 + rnd.uniform(-0.2, 0.2), size * 0.42, 0.042, 2)


def barnacles(parent, where, y, seed, n=7):
    rnd = random.Random(seed)
    shell = mat('#d8c7a6', 0.55, bump=0.4, scale=14)
    for i in range(n):
        r = rnd.uniform(0.05, 0.1)
        o = lathe([(r * 0.28, r * 0.5), (r * 0.42, r * 1.1), (r, 0), (r, -0.08)], shell, parent, (where[0] + rnd.uniform(-0.13, 0.13), y - rnd.random() * 0.05, where[1] + rnd.uniform(-0.1, 0.1)), FRONT, 18)
        o.rotation_euler = (math.pi / 2 + rnd.uniform(-0.4, 0.4), 0, rnd.uniform(-0.4, 0.4))


def sym_letter(key):
    body, color, deep, size = LETTERS[key]
    root = empty()
    f = 'alfa-slab-one-latin-400-normal'
    sp = 0.9 if len(body) > 1 else 1.0
    # A deep brass bed, sea glass poured into it, a thin bright rail between the two.
    text(body, size, old_brass(), 0.14, 0.05, 0.05, f, root, (0, 0.14, 0), sp)
    text(body, size, gold(), 0.05, 0.02, 0.012, f, root, (0, -0.02, 0), sp)
    text(body, size, glass_mat(color, deep), 0.1, 0.1, -0.075, f, root, (0, -0.04, 0), sp, 7)
    pink, sand = mat('#ff7a59', 0.5, bump=0.5, scale=18, coat=0.2), mat('#ffb08a', 0.5, bump=0.4, scale=16)
    if key == 'ten':
        barnacles(root, (-0.62, -0.6), -0.2, 2)
    elif key == 'jack':
        starfish(root, (-0.36, -0.28, -0.34), 0.3, pink, 0.3)
    elif key == 'queen':
        barnacles(root, (0.42, -0.62), -0.2, 5, 9)
    elif key == 'king':
        coral(root, (-0.66, -0.2, -0.72), pink, 3, 0.62)
        coral(root, (-0.5, -0.24, -0.74), sand, 7, 0.4)
    else:
        starfish(root, (0.56, -0.26, -0.58), 0.27, pink, -0.2)
        barnacles(root, (-0.68, -0.64), -0.18, 11, 5)

    def pose(t):
        root.rotation_euler = (math.radians(wave(t, 7, 0.25)), 0, math.radians(wave(t, 26)))
    return pose, (1.92, -0.03)


def sym_ink():
    root = empty()
    ink = mat('#0a0713', 0.06, coat=1, tint='#1a1038', tint_scale=1.6)
    mb = bpy.data.metaballs.new('ink')
    mb.resolution = mb.render_resolution = 0.03
    mb.threshold = 0.5
    o = bpy.data.objects.new('ink', mb)
    bpy.context.scene.collection.objects.link(o)
    o.parent = root
    mb.materials.append(ink)
    rnd = random.Random(8)
    for x, z, r in [(0, 0, 0.98)] + [(math.cos(a) * 0.62, math.sin(a) * 0.62, rnd.uniform(0.34, 0.52)) for a in [i / 9 * math.tau for i in range(9)]] + [(0.86, 0.5, 0.2), (-0.8, 0.64, 0.17), (0.5, -0.86, 0.18), (-0.74, -0.68, 0.2)]:
        e = mb.elements.new()
        e.co = (x, 0, z)
        e.radius = r
        e.type = 'BALL'
    text('?', 1.25, mat('#c9a2ff', 0.3, emit=1.5, emit_color='#8a4cff'), 0.03, 0.03, 0.0, 'alfa-slab-one-latin-400-normal', root, (0, -0.78, 0))

    def pose(t):
        root.rotation_euler = (0, math.radians(wave(t, 6)), math.radians(wave(t, 16)))
        root.scale = (1 + wave(t, 0.03), 1, 1 - wave(t, 0.03))
    return pose, (2.2, 0)


SYMBOLS = {'helmet': sym_helmet, 'angler': sym_angler, 'compass': sym_compass, 'doubloon': sym_doubloon, 'pearl': sym_pearl,
           'wild': sym_wild, 'scatter': sym_scatter, 'ink': sym_ink, **{k: (lambda k=k: sym_letter(k)) for k in LETTERS}}


def job_sym(names):
    for name in names or SYMBOLS:
        reset(96)
        studio()
        pose, (size, up) = SYMBOLS[name]()
        camera(size, center=(0, up))
        paths = []
        for i in range(4 if QUICK else FRAMES):
            pose(i / (4 if QUICK else FRAMES))
            bpy.context.view_layer.update()
            paths.append(shoot(f'sym-{name}-{i:02d}', CELL, CELL))
        sheet(paths, 4, f'sym-{name}')


# ---------------------------------------------------------------- the bathysphere
# Layouts in design px, x right, y down: app/utils/slots/krakenways-layout.ts has the same numbers.

WIDE = {
    'w': 1040, 'h': 880, 'reels': (160, 216, 720, 470), 'top': (280, 122, 480, 76), 'dials': ((214, 151, 48), (826, 151, 48)),
    'strip': (170, 698, 700, 32), 'spin': (520, 806, 62),
    'screens': [(60, 760, 190, 44), (300, 760, 96, 44), (604, 758, 280, 104)],
    'rounds': [(274, 782, 20), (422, 782, 20)], 'sq': [(60, 814, 190, 46), (262, 814, 84, 46), (356, 814, 84, 46), (900, 758, 80, 48), (900, 814, 80, 48)]
}
TALL = {
    'w': 390, 'h': 790, 'reels': (9, 138, 372, 404), 'top': (71, 74, 248, 54), 'dials': ((37, 101, 27), (353, 101, 27)),
    'strip': (12, 549, 366, 26), 'spin': (324, 684, 46),
    'screens': [(12, 588, 176, 44), (202, 588, 176, 44), (66, 662, 112, 46)],
    'rounds': [(38, 685, 22), (206, 685, 22)], 'sq': [(12, 738, 58, 44), (78, 738, 58, 44), (144, 738, 118, 44), (270, 738, 50, 44), (328, 738, 50, 44)]
}


def rrect(x, y, w, h, r, n=8):
    out = []
    for cx, cy, a0 in ((x + w - r, y + r, -90), (x + w - r, y + h - r, 0), (x + r, y + h - r, 90), (x + r, y + r, 180)):
        for i in range(n + 1):
            a = math.radians(a0 + 90 * i / n)
            out.append((cx + math.cos(a) * r, cy + math.sin(a) * r))
    return out


def circle(cx, cy, r, n=64):
    return [(cx + math.cos(i / n * math.tau) * r, cy + math.sin(i / n * math.tau) * r) for i in range(n)]


class Plate:
    """Design px → the plane y = depth of the scene (1 unit = 100 px)."""

    def __init__(self, L):
        self.w, self.h = L['w'], L['h']

    def at(self, x, y, depth=0.0):
        return ((x - self.w / 2) / 100, depth, (self.h / 2 - y) / 100)

    def cut(self, outline, holes, m, front=0.0, thick=0.12, bev=0.03, segments=4):
        """A plate cut to `outline` with `holes`; its face sits at y = front."""
        cu = bpy.data.curves.new('plate', 'CURVE')
        cu.dimensions = '2D'
        cu.fill_mode = 'BOTH'
        cu.extrude = max(0.001, thick / 2 - bev)
        cu.bevel_depth = bev
        cu.bevel_resolution = segments
        for pts in [outline, *holes]:
            sp = cu.splines.new('POLY')
            sp.points.add(len(pts) - 1)
            for q, (x, y) in zip(sp.points, pts):
                q.co = ((x - self.w / 2) / 100, (self.h / 2 - y) / 100, 0, 1)
            sp.use_cyclic_u = True
        cu.materials.append(m)
        o = bpy.data.objects.new('plate', cu)
        bpy.context.scene.collection.objects.link(o)
        o.rotation_euler = FRONT
        o.location = (0, front + thick / 2, 0)
        return o

    def rail(self, pts, r, m, depth=0.0):
        return pipe([self.at(x, y, depth) for x, y in pts], r, m, None, True, False)

    def bolts(self, pts, r, m, depth=0.0):
        me = None
        for x, y in pts:
            if me is None:
                o = ball(self.at(x, y, depth), r, m, None, (1, 0.6, 1), 18)
                me = o
            else:
                q = me.copy()
                q.location = self.at(x, y, depth)
                bpy.context.scene.collection.objects.link(q)


def along(pts, gap, inset=0):
    """Points every `gap` px along a closed outline."""
    out, carry = [], 0.0
    for i in range(len(pts)):
        a, b = Vector(pts[i]), Vector(pts[(i + 1) % len(pts)])
        d = (b - a).length
        t = carry
        while t < d:
            out.append(tuple(a + (b - a) * (t / d)))
            t += gap
        carry = t - d
    return out


def hull_paint(): return mat('#12586a', 0.4, 0.3, coat=0.3, tint='#072a35', tint_scale=1.1, worn=0.3, bump=0.3, scale=4.2)


def silhouette(wide):
    if wide:
        cx, cy, rx, ry = 520, 232, 432, 204
        left = [(cx - rx * math.cos(a), cy - ry * math.sin(a)) for a in [i / 40 * math.pi / 2 for i in range(41)]]
        side = [(40, 858), (40, 768), (46, 752), (88, 712), (84, 640), (80, 460), (84, 300)]
        bottom = [(62, 874), (520, 880)]
        half = side + left
        return [(cx, 880), (62, 876), *half, *[(1040 - x, y) for x, y in half[::-1][1:]], (978, 876)]
    top = [(195 + 330 * math.cos(a), 300 - 296 * math.sin(a)) for a in [math.radians(d) for d in range(40, 141, 4)]]
    return [(410, 800), (410, 120), *top, (-20, 120), (-20, 800)]


def build_bell(L, wide):
    P = Plate(L)
    b, g, ob = brass(), gold(), old_brass()
    k = 1.0 if wide else 0.62
    out = silhouette(wide)
    rx, ry, rw, rh = L['reels']
    tx, ty, tw, th = L['top']
    px, py, pad = (12, 9, 7) if wide else (6, 5, 4)
    window = rrect(rx - px, ry - py, rw + 2 * px, rh + 2 * py, 20 * k)
    upper = rrect(tx - pad, ty - pad, tw + 2 * pad, th + 2 * pad, 14 * k)
    dials = [circle(*d) for d in L['dials']]
    strip = rrect(*L['strip'], L['strip'][3] / 2)
    screens = [rrect(*q, 9) for q in L['screens']]
    spin = circle(L['spin'][0], L['spin'][1], L['spin'][2] + 5)
    holes = [window, upper, *dials, strip, *screens, spin]
    P.cut(out, holes, hull_paint(), 0, 0.5, 0.05)
    # Seams and rows of bolts give the skin its scale.
    if wide:
        for x in (330, 710):
            P.cut([(x - 2, 60), (x + 2, 60), (x + 2, 116), (x - 2, 116)], [], dark(), -0.01, 0.04, 0.004)
        for s in (0, 1):
            fx = (lambda x: 1040 - x) if s else (lambda x: x)
            for y in (330, 470, 610):
                pipe([P.at(fx(86), y, 0.0), P.at(fx(128), y, 0.0)], 0.016, dark(), smooth=False)
                P.bolts([(fx(93), y - 9), (fx(93), y + 9)], 0.026, ob, 0.0)
    # Brass: the outline's strap, and a rim round every opening.
    if wide:
        P.rail(out, 0.075, b, -0.02)
        inner = [((x - 520) * 0.957 + 520, (y - 460) * 0.952 + 462) for x, y in out]
        P.bolts([q for q in along(inner, 34) if q[1] < 712 or q[1] > 990], 0.052, b, -0.01)
    for pts, r, y in ((window, 0.1 * k, -0.06), (upper, 0.075 * k, -0.05), (strip, 0.05 * k, -0.02), *[(q, 0.045 * (k + 0.2), -0.02) for q in screens]):
        P.rail(pts, r, b, y)
    grown = lambda q, d: rrect(q[0] - d, q[1] - d, q[2] + 2 * d, q[3] + 2 * d, 20 * k + d)
    if wide:
        # The bolted flange leaves the top reel free.
        P.cut(rrect(rx - 36, ry - 10, rw + 72, rh + 26, 30), [rrect(rx - 14, ry - 8, rw + 28, rh + 18, 24)], ob, -0.05, 0.12, 0.03)
        P.bolts([q for q in along(rrect(rx - 26, ry - 14, rw + 52, rh + 38, 34), 45) if 222 < q[1] < 684], 0.055, g, -0.06)
        # Copper pipes and a valve run down both rails.
        for s in (0, 1):
            fx = lambda x: 1040 - x if s else x
            pipe([P.at(fx(108), 250, -0.1), P.at(fx(108), 330, -0.14), P.at(fx(112), 400, -0.14), P.at(fx(108), 520, -0.14), P.at(fx(108), 600, -0.12), P.at(fx(116), 690, -0.08)], 0.09, copper())
            for y in (268, 410, 560, 662):
                lathe([(0.12, -0.09), (0.14, -0.07), (0.14, 0.07), (0.12, 0.09)], b, None, P.at(fx(108.5), y, -0.12))
            hub = P.at(fx(108), 486, -0.3)
            torus(hub, 0.24, 0.036, mat('#c02a1c', 0.3, coat=0.7))
            lathe([(0, 0.08), (0.06, 0.07), (0.07, -0.2)], b, None, hub, FRONT)
            for q in range(5):
                a = q / 5 * math.tau
                pipe([hub, (hub[0] + math.cos(a) * 0.24, hub[1], hub[2] + math.sin(a) * 0.24)], 0.024, b, smooth=False)
            # A searchlight on each shoulder.
            lx = fx(66)
            e = empty(P.at(lx, 236, -0.25))
            e.rotation_euler = (math.radians(20), 0, math.radians(38 if s else -38))
            lathe([(0, 0.36), (0.16, 0.34), (0.27, 0.16), (0.33, -0.12), (0.36, -0.14), (0.36, -0.2), (0.3, -0.2), (0.28, -0.12)], b, e, rot=FRONT).scale = (1, 1, -1)
            ball((0, -0.12, 0), 0.27, mat('#fff0c0', 0.2, coat=1, emit=0.9, emit_color='#ffd27a'), e, (1, 0.3, 1))
            pipe([P.at(fx(96), 250, -0.02), P.at(fx(76), 262, -0.1), P.at(lx, 262, -0.2)], 0.05, b)
        # Lug and shackle for the chain.
        lathe([(0.34, -0.1), (0.32, 0.06), (0.2, 0.14), (0.16, 0.2), (0, 0.2)], b, None, P.at(520, 32, 0.2))
        torus(P.at(520, 8, 0.15), 0.15, 0.05, b)
        # The skirt's own strap and bolts.
        for y in (742,):
            pipe([P.at(54, y + 8, -0.05), P.at(430, y, -0.05)], 0.035, b, smooth=False)
            pipe([P.at(986, y + 8, -0.05), P.at(610, y, -0.05)], 0.035, b, smooth=False)
    else:
        P.bolts([(x, L['strip'][1] + L['strip'][3] + 5) for x in range(8, 390, 34) if not 280 < x < 366], 0.026, b, -0.01)
        P.bolts([q for q in along([(x, y) for x, y in out if y < 130 and -10 < x < 400], 9999)][:0], 0.03, b)
        P.rail(out, 0.05, b, -0.02)
    for (x, y, r) in L['dials']:
        torus(P.at(x, y, -0.05), r / 100 + 0.03 * k, 0.085 * k, b)
        torus(P.at(x, y, -0.02), r / 100 + 0.14 * k, 0.035 * k, ob)
        n = 12 if wide else 8
        P.bolts([(x + math.cos(i / n * math.tau) * (r + 4 * k), y + math.sin(i / n * math.tau) * (r + 4 * k)) for i in range(n)], 0.03 * (k + 0.1), g, -0.14 * k)
        lathe([(0, 0), (r / 100, 0)], mat('#06141c', 0.4, coat=0.6), None, P.at(x, y, 0.2), FRONT)
    # Dark glass at the back of every readout; the reels stay open.
    dark_glass = mat('#041019', 0.3, coat=0.3)
    for q in [strip, *screens]:
        P.cut(q, [], dark_glass, 0.12, 0.05, 0.004)
    sx, sy, sr = L['spin']
    lathe([(0, -0.1), (sr / 100, -0.1)], dark(), None, P.at(sx, sy, 0.1), FRONT)
    torus(P.at(sx, sy, -0.05), sr / 100 + 0.07, 0.075 * (k + 0.2), b)
    torus(P.at(sx, sy, 0.0), sr / 100 + 0.17 * (k + 0.1), 0.03, ob)
    for (x, y, r) in L['rounds']:
        torus(P.at(x, y, -0.02), r / 100 + 0.02, 0.03, b)
        lathe([(0, 0), (r / 100 + 0.02, 0)], dark(), None, P.at(x, y, -0.005), FRONT)
    for q in L['sq']:
        P.rail(rrect(*q, 11), 0.026, b, -0.01)
        P.cut(rrect(*q, 11), [], dark(), -0.004, 0.02, 0.002)
    # What the sea has done to it.
    pink, sand = mat('#ff7a59', 0.5, bump=0.5, scale=18, coat=0.2), mat('#ffb08a', 0.5, bump=0.4, scale=16)
    if wide:
        for (x, y, n, sd) in ((66, 872, 11, 1), (120, 712, 6, 2), (986, 868, 12, 3), (918, 716, 6, 4), (905, 250, 5, 6), (596, 48, 5, 9), (452, 40, 4, 12)):
            barnacles(None, P.at(x, y)[::2], -0.1, sd, n)
        coral(None, P.at(1002, 866, -0.12), pink, 3, 0.9)
        coral(None, P.at(966, 876, -0.2), sand, 8, 0.5)
        coral(None, P.at(38, 870, -0.12), sand, 5, 0.7)
        starfish(None, P.at(946, 700, -0.14), 0.24, pink, 0.4)
        starfish(None, P.at(92, 752, -0.1), 0.17, sand, 0.2)
    else:
        barnacles(None, P.at(12, 72)[::2], -0.06, 1, 6)
        barnacles(None, P.at(380, 66)[::2], -0.06, 4, 7)
        starfish(None, P.at(330, 64, -0.08), 0.12, pink, 0.4)
    return P


def job_frame(names):
    for name in names or ['wide', 'tall']:
        wide = name == 'wide'
        L = WIDE if wide else TALL
        for light_pass in (False, True):
            reset(110)
            build_bell(L, wide)
            w, h = L['w'] / 100, L['h'] / 100
            if not light_pass:
                # The sea's own light: down through the water, cool, with a cold rim; a little lamp warmth from the front left.
                world((0.08, 0.3, 0.38), 0.4)
                light((-w * 0.3, -5, h * 0.95), (0, 0, h * 0.1), 1300 * (w / 10.4) ** 1.2, 4, (0.8, 0.97, 1))
                light((w * 0.2, 2.5, h * 0.9), (0, 0, h * 0.2), 700, 5, (0.6, 0.9, 1))
                light((-w * 0.9, -3.4, 0.5), (0, 0, 0), 620, 2.6, (1, 0.74, 0.46))
                light((0, -9, 1), (0, 0, 0), 300, 6, (1, 0.88, 0.74))
                light((w * 0.95, -3.2, -1.5), (0, 0, 0), 260, 2.4, (0.2, 0.75, 0.85))
            else:
                # Lamp light only, white: it is tinted and faded in over the first pass.
                world((0, 0, 0), 0)
                P = Plate(L)
                rx, ry, rw, rh = L['reels']
                c = P.at(rx + rw / 2, ry + rh / 2)
                light((c[0], 0.5, c[2]), (c[0], -3, c[2]), 260 * (w / 10.4), rw / 100 * 0.92, size_y=rh / 100 * 0.92)
                tx, ty, tw, th = L['top']
                c = P.at(tx + tw / 2, ty + th / 2)
                light((c[0], 0.4, c[2]), (c[0], -3, c[2]), 60 * (w / 10.4), tw / 100 * 0.92, size_y=th / 100 * 0.8)
                light((0, -4.5, -0.3), (0, 0, 0), 240, 2.0)
                for m in bpy.data.materials:
                    if m.use_nodes:
                        for n in m.node_tree.nodes:
                            if n.type == 'BSDF_PRINCIPLED' and n.inputs['Emission Strength'].default_value > 0.5:
                                n.inputs['Emission Strength'].default_value = 3
            camera(w, h, dist=16)
            res = 2 if wide else 2.6
            png = shoot(f'frame-{name}{"-glow" if light_pass else ""}', L['w'] * res, L['h'] * res)
            publish(png, f'frame-{name}{"-glow" if light_pass else ""}', 80, 84)


# ---------------------------------------------------------------- the Kraken


def job_tentacle(_):
    """One arm, laid out straight: the client bends it as a rope mesh. Suckers along the lower edge."""
    reset(110)
    world((0.2, 0.4, 0.5), 0.5)
    light((-6, -7, 8), (0, 0, 0), 2600, 9, (1, 0.93, 0.86))
    light((6, -7, 8), (0, 0, 0), 2200, 9, (0.95, 0.93, 1))
    light((0, 3, 7), (0, 0, 0), 2200, 14, (0.45, 0.9, 1))
    light((0, -6, -7), (0, 0, 0), 1100, 14, (0.35, 0.7, 0.9))
    tentacle([(-11, 0, 0.12), (-6, 0, 0.12), (0, 0, 0.08), (6, 0, 0.02), (10.15, 0, 0)], 1.22, 0.05, side=(0, -0.5, -0.87), rings=420, scale=0.8, power=0.95, sucker=0.33, gap=1.08)
    camera(20.48, 2.88, dist=30, ortho=True)
    publish(shoot('tentacle', 2048, 288), 'tentacle', 86)


def kraken_head(lid_open=1.0, holdout=True, arms=True):
    root = empty()
    mb = bpy.data.metaballs.new('head')
    mb.resolution = mb.render_resolution = 0.07
    mb.threshold = 0.6
    o = bpy.data.objects.new('head', mb)
    bpy.context.scene.collection.objects.link(o)

    def lump(x, y, z, rad, sx=1.0, sy=1.0, sz=1.0, neg=False):
        e = mb.elements.new(type='ELLIPSOID')
        e.co = (x, y, z)
        e.radius = rad * 1.35
        e.size_x, e.size_y, e.size_z = sx, sy, sz
        e.use_negative = neg
    # Mantle: tall, leaning back, two lobes and a crease between.
    lump(0, 1.6, 3.5, 2.3, 1.0, 1.0, 1.22)
    lump(-0.9, 1.0, 2.7, 1.6)
    lump(0.9, 1.0, 2.7, 1.6)
    lump(0, 0.4, 1.0, 1.7, 1.2, 1, 0.9)
    for sx in (-1, 1):
        lump(sx * 1.55, -0.35, 1.42, 0.86, 1.25, 1, 0.62)
        lump(sx * 0.78, -0.85, 1.12, 0.5, 1.1, 1, 0.7)
        lump(sx * 2.05, 0.1, 0.55, 0.95, 1, 1, 0.9)
        lump(sx * 1.45, -0.35, -0.28, 0.78, 1.2, 1, 0.65)
        lump(sx * 0.7, -0.4, -0.95, 0.8, 1, 1, 1.1)
        lump(sx * 1.6, 0.2, -1.3, 0.8)
    lump(0, -0.5, 0.0, 0.75, 0.7, 1, 1.2)
    mb.materials.append(skin(scale=0.8))
    bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(o)
    head = bpy.data.objects.new('head', me)
    link(head, skin(scale=0.8), True, root)
    for kind, size, depth, strength in (('CLOUDS', 0.8, 2, 0.16), ('VORONOI', 0.34, 0, 0.1), ('CLOUDS', 0.18, 1, 0.045)):
        t = bpy.data.textures.new('t', kind)
        t.noise_scale = size
        d = head.modifiers.new('d', 'DISPLACE')
        d.texture = t
        d.strength = strength
        d.mid_level = 0.5
        d.texture_coords = 'OBJECT'
        d.texture_coords_object = root
    hold = bpy.data.materials.new('hold')
    hold.use_nodes = True
    nt = hold.node_tree
    out = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL')
    nt.links.new(nt.nodes.new('ShaderNodeHoldout').outputs[0], out.inputs['Surface'])
    for sx in (-1, 1):
        c = Vector((sx * 1.5, -0.98, 0.62))
        socket = empty(c, root)
        socket.rotation_euler = (math.radians(4), 0, math.radians(sx * 13))
        if holdout:
            ball((0, 0, 0), 0.62, hold, socket, seg=64)
        else:
            iris(0.62, socket, strength=1.5)
        # A thick, wrinkled rim, heavier on the brow side.
        for q, (rr, tt) in enumerate(((0.67, 0.13), (0.86, 0.1))):
            ring = torus((0, -0.05 + q * 0.12, 0), rr, tt, skin(scale=1.5, spots=False), socket)
            ring.scale = (1.05, 0.92, 1)
        brow = [(-0.95, 0.12, 0.45), (-0.5, -0.32, 0.74), (0, -0.42, 0.76 - 0.06), (0.5, -0.32, 0.62), (0.95, 0.12, 0.3)]
        if sx < 0:
            brow = [(-x, y, z) for x, y, z in brow]
        w = pipe([(-x, y, z) for x, y, z in brow], 0.2, skin(scale=1.2), socket)
        for p, k in zip(w.data.splines[0].points, (0.5, 1.0, 1.2, 1.0, 0.5)):
            p.radius = k
        for up in (1, -1):
            bm = bmesh.new()
            bmesh.ops.create_uvsphere(bm, u_segments=56, v_segments=36, radius=0.665)
            bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, 0), plane_no=(0, 0, -up), clear_outer=True)
            me = bpy.data.meshes.new('lid')
            bm.to_mesh(me)
            bm.free()
            lid = bpy.data.objects.new('lid', me)
            link(lid, skin(scale=1.3, spots=False), True, socket)
            sol = lid.modifiers.new('s', 'SOLIDIFY')
            sol.thickness = 0.05
            lid.rotation_euler = (-up * math.radians((44 if up > 0 else 38) * lid_open), math.radians(sx * up * 5), 0)
    # Eight arms: the front four curl in under the face, the others reach wide.
    if arms:
        for sx in (-1, 1):
            f = lambda pts: [(sx * x, y, z) for x, y, z in pts]
            tentacle(f([(0.45, -0.2, -1.1), (0.7, -1.0, -2.2), (0.35, -1.7, -3.2), (0.9, -2.1, -3.95), (1.75, -2.0, -3.6), (1.7, -2.1, -2.9), (1.2, -2.2, -3.0)]), 0.72, 0.05, side=(-sx * 0.9, -0.45, 0.4), parent=root, scale=0.9)
            tentacle(f([(1.2, 0, -1.2), (2.0, -0.7, -2.0), (3.0, -1.2, -2.7), (4.1, -1.4, -2.5), (4.7, -1.4, -1.6), (4.2, -1.5, -0.9), (3.6, -1.6, -1.2)]), 0.74, 0.05, side=(0, -0.12, 1), parent=root, scale=0.9)
            tentacle(f([(1.7, 0.6, -0.9), (3.0, 0.4, -1.3), (4.5, 0.2, -0.6), (5.5, 0, 0.7), (5.4, -0.3, 2.1), (4.4, -0.6, 2.6), (3.9, -0.8, 1.9), (4.3, -0.9, 1.4)]), 0.7, 0.05, side=(-sx * 1, -0.18, 0.4), parent=root, scale=0.9)
            tentacle(f([(1.0, 0.8, -1.6), (1.8, 0.6, -3.0), (3.4, 0.4, -4.1), (5.3, 0.2, -4.0), (6.6, 0, -3.0), (6.9, -0.2, -1.8), (6.3, -0.3, -1.3)]), 0.7, 0.05, side=(0, -0.2, 1), parent=root, scale=0.9)
    return root


HEAD, HEAD_UP = (14.4, 11.4), 1.15


def kraken_light():
    world((0.1, 0.3, 0.42), 0.5)
    light((-5, -7, 8), (0, 0, 1), 1900, 5, (0.85, 0.95, 1))
    light((6, 3, 7), (0, 0, 1), 3000, 5, (0.35, 0.9, 1))
    light((-7, 2, 1), (0, 0, 0), 1500, 4, (0.3, 0.75, 1))
    light((0, -8, -6), (0, 0, 0), 1100, 6, (1, 0.6, 0.34))


def job_kraken(_):
    sc = reset(110)
    kraken_light()
    kraken_head(1.0)
    camera(*HEAD, dist=26, center=(0, HEAD_UP))
    publish(shoot('kraken', 1440, 1140), 'kraken', 82)
    # The lids, shut to open, as a strip over both eyes (closed first).
    x0, x1, z0, z1 = -2.75, 2.75, -0.5, 1.75
    box_px = [round((x0 + HEAD[0] / 2) * 100), round((HEAD[1] / 2 - (z1 - HEAD_UP)) * 100), round((x1 - x0) * 100), round((z1 - z0) * 100)]
    paths = []
    for i in range(3 if QUICK else 6):
        sc = reset(90)
        kraken_light()
        kraken_head(i / (3 if QUICK else 6), arms=False)
        camera(*HEAD, dist=26, center=(0, HEAD_UP))
        sc.render.use_border = sc.render.use_crop_to_border = True
        sc.render.border_min_x, sc.render.border_max_x = box_px[0] / 1440, (box_px[0] + box_px[2]) / 1440
        sc.render.border_max_y, sc.render.border_min_y = 1 - box_px[1] / 1140, 1 - (box_px[1] + box_px[3]) / 1140
        paths.append(shoot(f'lids-{i}', 1440, 1140))
    print('[kw] lids box', box_px)
    sheet(paths, 2, 'kraken-lids', 82)
    job_eye(_)


def job_buys(_):
    """Pictures for the buy dialog."""
    for name, sym in (('buy-deep', 'scatter'), ('buy-midnight', 'wild')):
        reset(110)
        studio()
        pose, (size, up) = SYMBOLS[sym]()
        camera(size, center=(0, up))
        pose(0)
        bpy.context.view_layer.update()
        publish(shoot(name, 144, 144), name)


def job_eye(_):
    reset(120)
    kraken_light()
    iris(1.0, None, strength=1.35, slit=False)
    camera(2.06, dist=26)
    publish(shoot('kraken-eye', 640, 640), 'kraken-eye', 80)


# ---------------------------------------------------------------- the sea


def water(low, high, sun=None):
    """The world behind everything: the fog's own colours, brighter where the light comes down."""
    w = bpy.data.worlds.new('w')
    bpy.context.scene.world = w
    w.use_nodes = True
    nt = w.node_tree
    bg = next(n for n in nt.nodes if n.type == 'BACKGROUND')
    co = nt.nodes.new('ShaderNodeTexCoord')
    z = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(co.outputs['Generated'], z.inputs[0])
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    e = ramp.color_ramp.elements
    e[0].position, e[0].color = 0.42, lin(low)
    e[1].position, e[1].color = 0.78, lin(high)
    if sun:
        q = e.new(0.98)
        q.color = lin(sun)
    m = node(nt, 'ShaderNodeMapRange')
    m.inputs['From Min'].default_value = -1
    m.inputs['From Max'].default_value = 1
    nt.links.new(z.outputs['Z'], m.inputs['Value'])
    nt.links.new(m.outputs[0], ramp.inputs[0])
    nt.links.new(ramp.outputs[0], bg.inputs[0])
    bg.inputs[1].default_value = 1


def ground(m, seed=0, height=1.0, size=60, back=60):
    bm = bmesh.new()
    n = 160
    grid = {}
    for i in range(n + 1):
        for j in range(n + 1):
            x, y = (i / n - 0.5) * size, j / n * back - 14
            p = Vector((x * 0.16 + seed, y * 0.16, seed))
            h = noise.fractal(p, 1.0, 2.0, 5) * 0.9 * height + 0.07 * math.sin(y * 3.2 + 2 * noise.noise(p * 3)) + max(0, abs(x) - 7) ** 1.35 * 0.09
            grid[i, j] = bm.verts.new((x, y, h))
    for i in range(n):
        for j in range(n):
            bm.faces.new((grid[i, j], grid[i + 1, j], grid[i + 1, j + 1], grid[i, j + 1]))
    me = bpy.data.meshes.new('ground')
    bm.to_mesh(me)
    bm.free()
    return link(bpy.data.objects.new('ground', me), m)


def rock(loc, r, m, seed, squash=(1, 1, 1), jag=0.55):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=6, radius=1)
    for v in bm.verts:
        p = v.co * 1.1 + Vector((seed * 7.3, seed, 0))
        v.co *= 1 + jag * noise.fractal(p, 0.9, 2.1, 6) + 0.2 * abs(noise.noise(p * 3.4)) + 0.05 * noise.noise(p * 14)
    me = bpy.data.meshes.new('rock')
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new('rock', me)
    o.location = loc
    o.scale = (r * squash[0], r * squash[1], r * squash[2])
    o.rotation_euler = (0, 0, seed)
    return link(o, m)


def kelp(x, y, z, h, m, seed):
    rnd = random.Random(seed)
    pts = [(x + 0.35 * math.sin(i * 0.7 + seed) * (i / 8), y, z + h * i / 8) for i in range(9)]
    pipe(pts, 0.035, m)
    for i in range(int(h * 5)):
        f = rnd.random() ** 0.8
        k = f * 8
        a, b = pts[int(min(k, 7))], pts[int(min(k, 7)) + 1]
        q = k - int(min(k, 7))
        c = [a[n] + (b[n] - a[n]) * q for n in range(3)]
        s = 1 if i % 2 else -1
        w, l = 0.07, rnd.uniform(0.35, 0.6)
        mesh([(c[0], c[1], c[2]), (c[0] + s * l * 0.5, c[1] - w, c[2] + l * 0.35), (c[0] + s * l, c[1], c[2] + l * 0.75), (c[0] + s * l * 0.5, c[1] + w, c[2] + l * 0.2)], [(0, 1, 2, 3)], m, True)


def wreck(loc, rot, m, dark_m, scale=1.0):
    """A wooden ship broken open: ribs, planks with gaps, decks, two masts and a bowsprit."""
    root = empty(loc)
    root.rotation_euler = rot
    root.scale = (scale,) * 3
    rnd = random.Random(12)
    L = 9.0

    def section(u):
        """Half width, keel height and gunwale height at u, 0 the stern and 1 the bow."""
        wd = 1.75 * (1 - max(0, (u - 0.45) / 0.55) ** 2.2) * (0.72 + 0.28 * min(1, u / 0.25))
        return max(0.03, wd), 0.0 + 1.5 * max(0, (u - 0.72) / 0.28) ** 2, 2.5 + 1.0 * (2 * u - 0.9) ** 2

    def hull(u, v):
        w, lo, hi = section(u)
        a = v * math.pi / 2
        return Vector(((u - 0.5) * L + 0.9 * max(0, u - 0.8) * v * 3, w * math.sin(a) ** 0.62, lo + (hi - lo) * (1 - math.cos(a)) ** 0.9))
    for side in (-1, 1):
        flip = lambda p: (p.x, side * p.y, p.z)
        for i in range(17):
            u = 0.03 + i * 0.058
            pts = [flip(hull(u, q / 9) * 0.985) for q in range(10)]
            pipe(pts, 0.075, dark_m, root)
        for j in range(13):
            v0, v1 = j / 13 + 0.006, (j + 1) / 13 - 0.008
            u = 0.0
            while u < 0.99:
                n = min(0.995, u + rnd.uniform(0.1, 0.24))
                hole = side < 0 and 0.36 < (u + n) / 2 < 0.62 and 2 < j < 10
                if not hole and rnd.random() > 0.13:
                    s = 8
                    verts, off = [], rnd.uniform(0, 0.05)
                    for q in range(s + 1):
                        uu = u + (n - u - 0.004) * q / s
                        a, b = hull(uu, v0), hull(uu, v1)
                        for p in (a, b):
                            p.y += off
                            verts.append(flip(p))
                    o = mesh(verts, [(2 * q, 2 * q + 1, 2 * q + 3, 2 * q + 2) for q in range(s)], m, True, root)
                    k = o.modifiers.new('s', 'SOLIDIFY')
                    k.thickness = 0.07
                u = n
        rail = [flip(hull(q / 20 * 0.98, 1) + Vector((0, 0.04, 0.03))) for q in range(21)]
        pipe(rail, 0.08, dark_m, root)
    for i in range(12):
        u = 0.1 + i * 0.066
        if rnd.random() < 0.75:
            w, lo, hi = section(u)
            box(((u - 0.5) * L, 0, hi * 0.78), (0.42, w * 1.8, 0.07), m, root, 0.01, (rnd.uniform(-0.06, 0.06), 0, 0))
    for x, h, lean in ((-1.6, 5.4, 0.1), (1.5, 4.2, -0.16)):
        pipe([(x, 0, 0.6), (x + lean * h * 0.5, 0, h * 0.5), (x + lean * h, 0.1, h)], 0.13, dark_m, root)
        z = h * 0.72
        cx = x + lean * z
        pipe([(cx - 0.1, -1.7, z + 0.35), (cx, 0, z), (cx - 0.05, 1.8, z - 0.3)], 0.07, dark_m, root)
        rag = mat('#7d8a80', 0.9, tint='#3e4c48', tint_scale=2)
        verts = []
        for i in range(9):
            for j in range(7):
                y = -1.5 + i * 0.36
                fall = j / 6 * (1.7 + 0.7 * math.sin(i * 1.7))
                verts.append((cx + 0.18 * math.sin(j * 0.9 + i), y, z + 0.2 - y * 0.19 - fall))
        mesh(verts, [(i * 7 + j, i * 7 + j + 1, (i + 1) * 7 + j + 1, (i + 1) * 7 + j) for i in range(8) for j in range(6) if (i * 5 + j * 3) % 11 != 0], rag, True, root)
        for s in (-1, 1):
            for q in range(3):
                pipe([(cx + lean, 0, h * 0.94), (x - 0.7 + q * 0.6, s * 1.55, 2.7)], 0.018, dark_m, root, smooth=False)
    pipe([(L * 0.5 + 0.2, 0, 3.0), (L * 0.5 + 2.4, 0, 4.0)], 0.12, dark_m, root, smooth=False)
    return root


def jelly(loc, r, color, seed):
    """A glowing medusa: a frilled bell you can see into, long arms, and the light it throws."""
    skin_m = mat(color, 0.2, emit=0.9, alpha=0.32, coat=0.6)
    line = mat(color, 0.3, emit=2.6)
    core = mat('#ffffff', 0.4, emit=2.4, emit_color=color)
    prof = [(math.sin(a) * r, math.cos(a) * r * 0.86) for a in [i / 18 * 1.85 for i in range(19)]]
    lathe(prof, skin_m, None, loc, (0.16, 0.14, 0), 48)
    lathe([(x * 0.7, z * 0.62) for x, z in prof], skin_m, None, loc, (0.16, 0.14, 0), 40)
    for i in range(16):
        a = i / 16 * math.tau
        pipe([(loc[0] + math.cos(a) * x * 1.01, loc[1] + math.sin(a) * x * 1.01, loc[2] + z) for x, z in prof[2::4]], r * 0.012, line)
    torus((loc[0], loc[1], loc[2] - 0.22 * r), r * 0.97, r * 0.035, line, None, (0.16, 0.14, 0))
    ball((loc[0], loc[1], loc[2] + r * 0.15), r * 0.24, core)
    rnd = random.Random(seed)
    for i in range(18):
        a = i / 18 * math.tau
        x, y = loc[0] + math.cos(a) * r * 0.9, loc[1] + math.sin(a) * r * 0.9
        ph, ln = rnd.random() * 6, rnd.uniform(1.6, 4.2) * r
        pipe([(x + 0.1 * r * math.sin(q * 0.9 + ph), y, loc[2] - 0.2 * r - ln * q / 9) for q in range(10)], r * 0.011, line)
    for i in range(5):
        ph = rnd.random() * 6
        pipe([(loc[0] + 0.16 * r * math.sin(q * 1.3 + ph), loc[1] + (i - 2) * r * 0.1, loc[2] - 2.6 * r * q / 9) for q in range(10)], r * 0.06, skin_m)
    c = lin(color)[:3]
    light((loc[0], loc[1] - r, loc[2]), (loc[0], loc[1] + 4, loc[2] - 1), 260 * r, r, c)


def job_bg(names):
    global FOG
    for name in names or ['wreck', 'drop', 'midnight', 'abyss', 'trench']:
        for lit in (False, True):
            reset(96)
            sc = bpy.context.scene
            sc.render.film_transparent = False
            low, high, sun, density = {
                'wreck': ('#031a24', '#0b5563', '#6fd8cf', 0.047), 'drop': ('#021522', '#0a4a68', '#3f9fc0', 0.05), 'midnight': ('#020c1a', '#06335a', '#0d5c8c', 0.058),
                'abyss': ('#05060f', '#141c46', '#2b2f78', 0.052), 'trench': ('#0d0306', '#2b0a14', '#50141c', 0.05)
            }[name]
            if lit:
                low = high = sun = '#000000'
            FOG = (low, high, density, 7.0)
            water(low, high, sun)
            sand = mat('#5f6a5e', 0.9, tint='#2c3f40', tint_scale=0.7, bump=0.6, scale=5)
            stone = mat('#3f5a5c', 0.85, tint='#1f3438', tint_scale=1.2, bump=0.7, scale=5)
            wood = mat('#6f543c', 0.8, tint='#33423c', tint_scale=1.6, bump=0.6, scale=7)
            beam = mat('#3d3228', 0.8, tint='#26312e', bump=0.5, scale=8)
            weed = mat('#2f7a4a', 0.6, sss=0.2, tint='#1a4a38')
            if name == 'wreck':
                ground(sand, 3.1)
                wreck((-10.2, 11.5, -1.0), (0.2, -0.2, -1.12), wood, beam, 2.0)
                for x, y, r, sd, q in ((11, 8, 3.4, 1, (1, 1, 1.5)), (14, 13, 5.2, 2, (1, 1, 1.6)), (7.6, 3.4, 1.0, 3, (1.3, 1, 0.7)), (-5.4, 2.2, 0.9, 4, (1.4, 1, 0.6)), (-15, 16, 5, 5, (1, 1, 1.3)), (3.5, 22, 4, 8, (1.4, 1, 0.8))):
                    rock((x, y, -0.2), r, stone, sd, q, 0.7)
                for i in range(30):
                    kelp((7.2 + (i * 1.7) % 6.6) if i % 4 else (-9.5 + i * 0.3), 0.5 + (i * 2.3) % 6, 0, 3.6 + (i * 1.3) % 4.4, weed, i)
                pink, orange = mat('#ff6f7a', 0.6, bump=0.4, scale=14), mat('#ff9a4a', 0.6, bump=0.4, scale=14)
                for i, (x, y) in enumerate(((7.2, 2.0), (8.4, 1.4), (-6.9, 1.2), (-8.3, 0.8), (9.6, 2.6), (6.2, 1.2))):
                    coral(None, (x, y, 0.1), pink if i % 2 else orange, i, 1.9)
                # What spilled out: a chest and coins.
                ch = empty((-5.0, 1.4, 0.35))
                ch.rotation_euler = (0.05, 0.12, 0.5)
                box((0, 0, 0.2), (1.2, 0.8, 0.6), wood, ch, 0.04)
                for x in (-0.45, 0.45):
                    box((x, 0, 0.2), (0.12, 0.84, 0.64), old_brass(), ch, 0.02)
                lid = box((0, 0.5, 0.75), (1.2, 0.12, 0.7), wood, ch, 0.04, (-0.35, 0, 0))
                rnd = random.Random(5)
                for i in range(70):
                    lathe([(0, 0.02), (0.1, 0.02), (0.1, -0.02), (0, -0.02)], gold(), ch, (rnd.gauss(0, 0.6), rnd.gauss(-0.25, 0.4), 0.5 if i < 34 else rnd.uniform(-0.16, 0)), (rnd.uniform(-0.5, 0.5), rnd.uniform(-0.5, 0.5), 0), 18)
            elif name == 'drop':
                # The edge of the shelf: walls falling away on both sides, a drowned anchor, a shoal turning in the light.
                face = mat('#3c6470', 0.85, tint='#16323e', tint_scale=0.9, bump=0.8, scale=3.4)
                for x, y, z, r, sd, q in ((-13, 5, 2, 5.4, 1, (0.9, 1, 2.3)), (-11, 13, 0, 6.5, 2, (1, 1, 1.9)), (13.6, 6, 3, 5.4, 3, (0.9, 1, 2.4)), (11.5, 15, -1, 6.5, 4, (1, 1, 1.6)), (-2, 32, -6, 9, 5, (2.4, 1, 0.9)), (-8.6, 1.2, -1.6, 2.3, 6, (1.4, 1, 0.8)), (9.4, 1.4, -1.8, 2.4, 7, (1.4, 1, 0.8))):
                    rock((x, y, z), r, face, sd, q, 0.72)
                for i in range(26):
                    s = 1 if i % 2 else -1
                    kelp(s * (7.6 + (i * 1.37) % 4.4), 0.6 + (i * 1.9) % 4, -0.6 + (i % 5) * 0.4, 2 + (i * 1.3) % 3, weed, i + 40)
                for i in range(12):
                    s = 1 if i % 2 else -1
                    coral(None, (s * (7.4 + (i * 0.71) % 3), 0.2 + (i % 4) * 0.4, -0.3 + (i % 3) * 0.3), mat(('#ff6f7a', '#ff9a4a', '#d46bff')[i % 3], 0.6, bump=0.4, scale=14), i + 60, 1.7)
                iron = mat('#5a4a44', 0.7, 0.5, tint='#2e4a4c', tint_scale=1.6, bump=0.6, scale=6)
                an = empty((8.7, 3.4, 5.4))
                an.rotation_euler = (0, 0.24, 0.5)
                pipe([(0, 0, 2.2), (0, 0, -2.4)], 0.24, iron, an, smooth=False)
                pipe([(-1.9, 0, -0.9), (-1.6, 0, -1.9), (0, 0, -2.6), (1.6, 0, -1.9), (1.9, 0, -0.9)], 0.24, iron, an)
                pipe([(-1.1, 0, 1.6), (1.1, 0, 1.6)], 0.17, iron, an, smooth=False)
                for s in (-1, 1):
                    lathe([(0.4, 0), (0.02, 0.9)], iron, an, (s * 1.95, 0, -1.2), (0, s * -0.35, 0), 4)
                torus((0, 0, 2.6), 0.42, 0.12, iron, an)
                chain_links(9.5, 2.9, iron, an, 0.42)
                scale_m = mat('#bfe6ea', 0.25, 0.7)
                rnd = random.Random(21)
                for i in range(230):
                    a = rnd.random() * math.tau
                    r = 1.2 + rnd.random() * 2.4
                    f = empty((-8.2 + math.cos(a) * r * 1.3, 5 + math.sin(a) * r, 6.6 + rnd.gauss(0, 0.75)))
                    f.rotation_euler = (rnd.uniform(-0.2, 0.2), rnd.uniform(-0.15, 0.15), a + math.pi / 2)
                    ball((0, 0, 0), 0.15, scale_m, f, (1.35, 0.26, 0.55), 10)
                    mesh([(-0.17, 0, 0), (-0.32, 0, 0.09), (-0.32, 0, -0.09)], [(0, 1, 2)], scale_m, False, f)
            elif name == 'midnight':
                ground(mat('#23404e', 0.9, tint='#13242e', bump=0.6, scale=6), 8.4, 1.4)
                cliff = mat('#2a4a5c', 0.8, tint='#10222e', bump=0.8, scale=3)
                for x, y, r, sd in ((-12, 7, 5, 1), (-15, 12, 7, 2), (12.5, 8, 5.4, 3), (17, 14, 8, 4), (-8.6, 3, 1.8, 5), (9, 3.2, 1.7, 6), (0, 30, 8, 7)):
                    rock((x, y, 1), r, cliff, sd, (1, 1, 2.2 if r > 3 else 1), 0.75)
                for i, (x, y, z, rr, c) in enumerate(((-7.4, 4, 6.3, 0.85, '#3fd8ff'), (7.8, 5, 4.7, 1.0, '#6f8cff'), (-9.4, 8, 3.6, 0.7, '#4affd0'), (10.2, 9, 8.4, 0.9, '#3fd8ff'), (4.5, 16, 9.5, 0.9, '#8a7bff'), (-4.5, 18, 8.6, 1.0, '#4affd0'))):
                    jelly((x, y, z), rr, c, i)
                bio = [mat(c, 0.4, emit=2.4) for c in ('#2ff0d8', '#4aa8ff', '#9a7bff')]
                rnd = random.Random(3)
                for i in range(130):
                    s = 1 if i % 2 else -1
                    ball((s * rnd.uniform(5.2, 12), rnd.uniform(0, 6), rnd.uniform(0.1, 1.1) if i % 5 else rnd.uniform(1, 5)), rnd.uniform(0.02, 0.07), bio[i % 3], seg=10)
            elif name == 'abyss':
                # Whale fall: a rib cage over a drowned temple, black smokers glowing.
                ground(mat('#2c2c46', 0.9, tint='#15162a', bump=0.6, scale=6), 5.7, 1.1)
                bone = mat('#b9b49e', 0.6, tint='#6d6f6c', tint_scale=2.4, bump=0.4, scale=7)
                spine = [(-13 + i * 1.5, 7 + 0.06 * i * i, 6.4 + 1.3 * math.sin(i * 0.33)) for i in range(18)]
                pipe(spine, 0.36, bone)
                for i, p in enumerate(spine[1:]):
                    ball(p, 0.62, bone, squash=(0.6, 1, 1), seg=24)
                    for s in (-1, 1):
                        w = 2.8 * math.sin(min(1, (i + 2) / 9) * math.pi / 2)
                        pipe([p, (p[0] + 0.1, p[1] + s * w, p[2] - 0.9), (p[0] + 0.35, p[1] + s * w * 1.12, p[2] - 3.4), (p[0] + 0.6, p[1] + s * w * 0.6, p[2] - 6.2)], 0.17, bone)
                hot = mat('#ff7a2a', 0.4, emit=5)
                vent = mat('#1d1a22', 0.9, tint='#3a2a26', bump=0.9, scale=5)
                for x, y, h in ((9.6, 4.5, 4.6), (11.4, 6.5, 6.6), (8.2, 6.8, 3.1), (-9.8, 3.6, 3.3), (13.2, 5, 3.4)):
                    lathe([(1.2, -0.3), (0.8, h * 0.3), (0.66, h * 0.7), (0.4, h), (0.26, h * 1.0), (0.24, h * 0.93)], vent, None, (x, y, 0))
                    ball((x, y, h * 0.96), 0.26, hot)
                    for q in range(5):
                        a = q * 1.7 + x
                        pipe([(x + math.cos(a) * 0.72, y + math.sin(a) * 0.72, h * 0.62), (x + math.cos(a) * 0.95, y + math.sin(a) * 0.95, h * 0.22)], 0.035, hot)
                    if not lit:
                        light((x, y - 1.6, h + 0.5), (x, y, 0), 260, 1.2, (1, 0.42, 0.14))
                for x, y, h in ((-7.4, 3, 3.4), (-11.6, 6, 5.2), (6.4, 9, 4.4), (-5.6, 12, 5)):
                    lathe([(0.62, 0), (0.62, 0.3), (0.48, 0.4), (0.42, h), (0.6, h + 0.14), (0.6, h + 0.4), (0, h + 0.4)], stone, None, (x, y, -0.1), (0.04 * x / 7, 0.05, 0), 14)
            else:
                # The Trench: two walls closing in, cracks of fire below.
                magma = mat('#ff4a14', 0.5, emit=4.5, emit_color='#ff4a10', tint='#4a0c04', tint_scale=0.35)
                wall = mat('#4a2e34', 0.85, tint='#1c0f16', tint_scale=0.9, bump=0.9, scale=2.6)
                for s in (-1, 1):
                    for i in range(7):
                        rock((s * (9.2 + i * 0.7), 1 + i * 3.4, 2 + (i * 2.3) % 4), 4.6, wall, i + (9 if s > 0 else 0), (0.8, 1, 2.6), 0.85)
                for i in range(26):
                    rock((-11 + (i * 1.7) % 22, 0.5 + (i * 3.7) % 17, -1.9), 2.1, wall, 30 + i, (1.25, 1, 0.62), 0.7)
                rock((0, 30, -2), 11, wall, 77, (2.4, 1, 0.8), 0.7)
                bpy.ops.mesh.primitive_plane_add(size=80, location=(0, 10, -2.2))
                bpy.context.object.data.materials.append(magma)
                if not lit:
                    for x, y in ((-6, 3), (6, 3), (0, 9), (-9, 9), (9, 9)):
                        light((x, y, 0.2), (x * 0.8, y + 1, 8), 2600, 3, (1, 0.34, 0.1))
            if lit:
                # The bell's searchlights sweeping both sides, white: tinted in the client.
                for s in (-1, 1):
                    light((s * 3.2, -9, 6.4), (s * 9.5, 6, 2.2), 9000, 0.8)
                light((0, -9, 5), (0, 8, 1), 1600, 2)
            else:
                k = {'wreck': 1.0, 'drop': 0.8, 'midnight': 0.42, 'abyss': 0.32, 'trench': 0.4}[name]
                c = {'wreck': (0.62, 1, 0.94), 'drop': (0.5, 0.88, 1), 'midnight': (0.35, 0.72, 1), 'abyss': (0.5, 0.55, 1), 'trench': (1, 0.4, 0.4)}[name]
                light((-5, 4, 22), (0, 8, 0), 15000 * k, 9, c)
                light((9, 16, 16), (4, 6, 0), 7000 * k, 7, c)
            cam = bpy.data.cameras.new('cam')
            cam.lens = 25
            o = bpy.data.objects.new('cam', cam)
            sc.collection.objects.link(o)
            o.location = (0, -9.5, 3.9)
            o.rotation_euler = (math.radians(92.5), 0, 0)
            sc.camera = o
            tag = f'bg-{name}{"-lit" if lit else ""}'
            publish(shoot(tag, 1760, 1100), tag, 78 if not lit else 70)


# ---------------------------------------------------------------- lettering, buttons, small things

DECO = 'cinzel-decorative-latin-900-normal'
SLAB = 'alfa-slab-one-latin-400-normal'


def job_parts(names):
    def one(name, w, h, size, build, lights=studio, q=86):
        if names and name not in names:
            return
        reset(110)
        lights()
        build()
        camera(size, size * h / w)
        publish(shoot(name, w, h), name, q)

    def warm():
        world((0.3, 0.2, 0.12), 0.35)
        light((-3.2, -4.6, 4.8), (0, 0, 0), 330, 2.2, (1, 0.9, 0.76))
        light((3.6, -3.4, -2.6), (0, 0, 0), 90, 2.2, (1, 0.62, 0.32))
        light((0.4, 2.6, 3.4), (0, 0, 0), 160, 2.0, (0.9, 0.95, 1))

    def spin_base():
        """The big dial: amber glass over a dark well, lit from behind."""
        lathe([(0, -0.1), (0.8, -0.1), (0.92, 0.02), (0.98, 0.0), (0.98, -0.2)], mat('#c94f06', 0.2, coat=0.7, emit=0.3, emit_color='#ff5a00', tint='#7a2303', tint_scale=0.9), None, rot=FRONT)
        for i in range(24):
            a = i / 24 * math.tau
            box((0.86 * math.sin(a), -0.03, 0.86 * math.cos(a)), (0.03, 0.04, 0.1 if i % 6 else 0.16), mat('#5a2305', 0.4), None, 0.004, (0, a, 0))

    def propeller():
        g = mat('#ffb65a', 0.27, 1.0, tint='#d8873a', tint_scale=1.6)
        for i in range(3):
            e = empty()
            e.rotation_euler = (0, i / 3 * math.tau, 0)
            nu, nv = 26, 12
            verts = []
            for a in range(nu + 1):
                f = a / nu
                rr = 0.08 + 0.72 * f
                wide = 0.36 * math.sin(min(1, f * 1.02) * math.pi) ** 0.62 * (0.7 + 0.5 * f) + 0.03
                for b in range(nv + 1):
                    k = b / nv - 0.5
                    sweep = 0.24 * f * f
                    verts.append((k * wide * 2 * 0.86 + sweep, -0.16 - k * 0.42 * (1 - 0.45 * f) - 0.1 * math.cos(k * math.pi), rr))
            o = mesh(verts, [(a * (nv + 1) + b, a * (nv + 1) + b + 1, (a + 1) * (nv + 1) + b + 1, (a + 1) * (nv + 1) + b) for a in range(nu) for b in range(nv)], g, True, e)
            sol = o.modifiers.new('s', 'SOLIDIFY')
            sol.thickness = 0.05
            bevel(o, 0.014, 3)
        lathe([(0, 0.62), (0.07, 0.6), (0.16, 0.48), (0.2, 0.3), (0.21, 0.0)], brass(), None, rot=FRONT).scale = (1, 1, 1)
        torus((0, -0.12, 0), 0.215, 0.035, gold())

    def round_button():
        lathe([(0, 0.1), (0.62, 0.12), (0.76, 0.08), (0.8, 0.0)], hull_paint(), None, rot=FRONT)
        torus((0, -0.03, 0), 0.86, 0.1, brass())

    def plate_button(paint=None):
        P = Plate({'w': 300, 'h': 150})
        P.cut(rrect(8, 8, 284, 134, 30), [], paint or hull_paint(), -0.02, 0.2, 0.07, 6)
        P.rail(rrect(11, 11, 278, 128, 28), 0.08, brass(), 0.0)

    def chain():
        steel_m = mat('#8a6a48', 0.4, 1, tint='#3f5a52', tint_scale=4, worn=0.3, bump=0.2)
        for i in range(-2, 4):
            torus((0, 0, i * 0.5), 0.29, 0.1, steel_m, None, FRONT if i % 2 else (math.pi / 2, 0, math.pi / 2), 48).scale = (0.8, 1.22, 1)

    def bubble():
        m = bpy.data.materials.new('bubble')
        m.use_nodes = True
        nt = m.node_tree
        out = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL')
        lw = node(nt, 'ShaderNodeLayerWeight', Blend=0.32)
        ramp = nt.nodes.new('ShaderNodeValToRGB')
        ramp.color_ramp.elements[0].color = (0.05, 0.05, 0.05, 1)
        ramp.color_ramp.elements[0].position = 0.2
        ramp.color_ramp.elements[1].color = (1, 1, 1, 1)
        nt.links.new(lw.outputs['Facing'], ramp.inputs[0])
        mx = nt.nodes.new('ShaderNodeMixShader')
        tr = nt.nodes.new('ShaderNodeBsdfTransparent')
        gl = node(nt, 'ShaderNodeBsdfGlossy', Roughness=0.03)
        em = node(nt, 'ShaderNodeEmission', Strength=0.55)
        em.inputs[0].default_value = lin('#a8f4ff')
        ad = nt.nodes.new('ShaderNodeAddShader')
        nt.links.new(gl.outputs[0], ad.inputs[0])
        nt.links.new(em.outputs[0], ad.inputs[1])
        nt.links.new(ramp.outputs[0], mx.inputs[0])
        nt.links.new(tr.outputs[0], mx.inputs[1])
        nt.links.new(ad.outputs[0], mx.inputs[2])
        nt.links.new(mx.outputs[0], out.inputs['Surface'])
        ball((0, 0, 0), 0.94, m, seg=96)
        ball((-0.36, -0.7, 0.42), 0.13, mat('#ffffff', 0.3, emit=2.5), squash=(1.3, 0.5, 0.8))
        ball((0.4, -0.7, -0.4), 0.06, mat('#d8ffff', 0.3, emit=1.6), squash=(1.3, 0.5, 0.8))
    one('spin-base', 264, 264, 2.04, spin_base, warm)
    one('spin-prop', 264, 264, 2.0, propeller, warm)
    one('btn-round', 128, 128, 2.02, round_button)
    one('btn-plate', 300, 150, 3.0, plate_button)
    one('btn-plate-red', 300, 150, 3.0, lambda: plate_button(mat('#a5140d', 0.34, coat=0.5, tint='#5c0805', tint_scale=1.1, worn=0.2, bump=0.1)), warm)
    one('chain', 64, 96, 1.0 * 64 / 96 * 1.5, chain)
    one('bubble', 128, 128, 2.02, bubble)


def lettering_light():
    studio(0.9)
    light((0, -6, 5), (0, 0, 0), 300, 4, (1, 0.95, 0.86))


def fat(body, size, m, depth, grow, f, parent, loc, spacing):
    """Lettering made `grow` heavier all round: copies on a small circle. A curve's own offset throws spikes in tight corners."""
    n = 40 if size > 1.1 else 24
    for i in range(n):
        a = i / n * math.tau
        text(body, size, m, depth, 0.012, 0.0, f, parent, (loc[0] + math.cos(a) * grow, loc[1], loc[2] + math.sin(a) * grow), spacing, 2)


def two_tone(body, size, f, y=0.0, parent=None, loc=(0, 0, 0), spacing=1.0, face=None, bed=None, grow=0.035, depth=0.16):
    """Heavy lettering: a dark plum block behind, a brass edge, a warm face."""
    fat(body, size, bed or mat('#2a0820', 0.5), depth + 0.1, grow + 0.055, f, parent, (loc[0], y + 0.2 + loc[1], loc[2]), spacing)
    fat(body, size, brass(), depth, grow * 0.5 + 0.02, f, parent, (loc[0], y + 0.06 + loc[1], loc[2]), spacing)
    return text(body, size, face or gilt(), depth, 0.045, -0.03, f, parent, (loc[0], y - 0.04 + loc[1], loc[2]), spacing, 6)


GLYPHS = '0123456789.,×KmBT/'


def job_glyphs(_):
    """Every character the reels count with, in gilt, on one strip; the metrics go to app/utils/slots/krakenways-glyphs.json."""
    H = 128
    paths, meta, x = [], {}, 0
    for i, ch in enumerate(GLYPHS):
        reset(80)
        lettering_light()
        o = two_tone(ch, 1.0, SLAB, grow=0.02)
        o.data.align_x = 'LEFT'
        bpy.context.view_layer.update()
        ev = o.evaluated_get(bpy.context.evaluated_depsgraph_get())
        xs = [v[0] for v in ev.bound_box]
        w0, w1 = min(xs), max(xs)
        for q in bpy.data.objects:
            if q.type == 'FONT':
                q.data.align_x = 'LEFT'
                q.data.align_y = 'BOTTOM_BASELINE'
                q.location.x -= (w0 + w1) / 2
                q.location.z -= 0.36
        px = math.ceil((w1 - w0) / 1.06 * H) + 26
        camera(px / H * 1.06, 1.06)
        paths.append(shoot(f'glyph-{i:02d}', px, H))
        meta[ch] = {'x': x, 'w': px, 'adv': round((w1 - w0) / 1.06 * H + 5)}
        x += px
    cells = [pixels(p) for p in paths]
    path = os.path.join(TMP, 'glyphs-sheet.png')
    write_png(np.concatenate(cells, axis=1), path)
    publish(path, 'glyphs', 88)
    if not QUICK:
        with open(os.path.join(ROOT, 'app', 'utils', 'slots', 'krakenways-glyphs.json'), 'w') as f:
            f.write(json.dumps({'height': H, 'pad': 13, 'glyphs': meta}, indent=4, ensure_ascii=False) + '\n')


TITLES = {
    'big': 'Big win', 'mega': 'Mega win', 'titanic': 'Titanic win', 'kraken': 'Kraken win', 'max': 'Max win',
    'deep': 'The Deep', 'twilight': 'Twilight', 'midnight': 'Midnight', 'abyss': 'The Abyss', 'trench': 'The Trench',
    'slam': 'Slam', 'ink': 'Ink', 'grab': 'Grab'
}


def job_titles(names):
    for key, body in TITLES.items():
        if names and key not in names:
            continue
        reset(90)
        lettering_light()
        o = two_tone(body, 1.25, DECO, spacing=1.0, grow=0.03)
        bpy.context.view_layer.update()
        ev = o.evaluated_get(bpy.context.evaluated_depsgraph_get())
        w = max(v[0] for v in ev.bound_box) - min(v[0] for v in ev.bound_box) + 0.36
        camera(w, 1.5)
        publish(shoot(f'title-{key}', round(w * 132), 198), f'title-{key}', 82)


def logo(parent=None):
    """KRAKEN WAYS in heavy brass, two arms woven through it."""
    e = empty(parent=parent)
    two_tone('Kraken Ways', 1.62, DECO, parent=e, grow=0.04, depth=0.2)
    return e


def job_logo(_):
    reset(120)
    lettering_light()
    e = logo()
    bpy.context.view_layer.update()
    w = max((q.matrix_world @ Vector(v)).x for q in bpy.data.objects if q.type == 'FONT' for v in q.evaluated_get(bpy.context.evaluated_depsgraph_get()).bound_box)
    tentacle([(-w - 0.6, 0.9, -1.0), (-w - 0.35, 0.5, -0.2), (-w + 0.1, -0.35, 0.2), (-w + 0.75, -0.5, -0.38), (-w + 1.5, 0.3, -0.72), (-w + 2.3, 0.55, -0.1), (-w + 2.7, -0.3, 0.62), (-w + 3.3, -0.42, 0.8), (-w + 3.5, -0.42, 0.56)], 0.24, 0.03, side=(0.2, -0.45, -1), scale=1.7)
    tentacle([(w + 0.6, 0.9, 0.9), (w + 0.3, 0.45, 0.3), (w - 0.15, -0.4, 0.0), (w - 0.8, -0.5, 0.45), (w - 1.6, 0.3, 0.7), (w - 2.3, 0.4, 0.0), (w - 2.75, -0.35, -0.68), (w - 3.35, -0.45, -0.74), (w - 3.45, -0.45, -0.5)], 0.22, 0.03, side=(-0.2, -0.45, -1), scale=1.7)
    W = 2 * w + 1.1
    camera(W, 2.3)
    print('[kw] logo aspect', W / 2.3)
    publish(shoot('logo', 1240, round(1240 * 2.3 / W)), 'logo', 86)


def job_cover(_):
    """Key art for the lobby, 960 × 540: the bell in front of what found it."""
    reset(160)
    sc = bpy.context.scene
    sc.render.film_transparent = False
    water('#010d14', '#0b5a68', '#59cfc8')
    light((-6, -7, 9), (0, 0, 1), 1500, 5, (0.8, 1, 0.98))
    light((7, 3, 8), (0, 0, 1), 4200, 5, (0.35, 0.95, 1))
    light((-8, 2, 1), (0, 0, 0), 2400, 4, (0.3, 0.8, 1))
    light((0, -7, -5), (0, 0, 0), 700, 5, (1, 0.58, 0.3))
    head = kraken_head(0.86, holdout=False)
    head.location = (0, 1.5, 0.75)
    head.scale = (0.98,) * 3
    hull = empty((-2.75, -4.4, 1.05))
    hull.scale = (0.66,) * 3
    hull.rotation_euler = (0.05, 0.12, 0.42)
    l = bathysphere(hull)
    l.energy = 60
    chain_links(4.4, 0.9, steel(), hull, 0.13)
    e = empty((0.1, -5.4, -0.92))
    e.scale = (0.56,) * 3
    e.rotation_euler = (-0.06, 0, 0)
    lg = logo(e)
    lg.rotation_euler = (0, -0.03, 0)
    light((0, -11, 2), (0, -5, -1.1), 260, 3, (1, 0.93, 0.8))
    rnd = random.Random(9)
    drop = mat('#d8ffff', 0.05, coat=1, emit=0.25, alpha=0.5)
    for i in range(70):
        ball((rnd.uniform(-7, 7), rnd.uniform(-6, 2), rnd.uniform(-3.6, 5)), rnd.uniform(0.012, 0.05), drop, seg=16)
    cam = camera(11.6, 11.6 * 540 / 960, dist=15, center=(0, 0.75))
    png = shoot('cover', 960, 540)
    if not QUICK:
        subprocess.run(['cwebp', '-quiet', '-q', '86', '-m', '6', '-sharp_yuv', png, '-o', os.path.join(ROOT, 'public', 'images', 'games', 'krakenways.webp')], check=True)


JOBS = {'cover': job_cover, 'sym': job_sym, 'frame': job_frame, 'tentacle': job_tentacle, 'kraken': job_kraken, 'eye': job_eye, 'buys': job_buys, 'bg': job_bg,
        'parts': job_parts, 'glyphs': job_glyphs, 'titles': job_titles, 'logo': job_logo}

if __name__ == '__main__':
    wanted = [a for a in ARGS if a != 'quick'] or ['all']
    for a in wanted:
        job, _, rest = a.partition(':')
        names = [n for n in rest.split(',') if n]
        for key in (JOBS if job == 'all' else [job]):
            JOBS[key](names)
