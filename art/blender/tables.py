"""
The live tables' 3D art: one toy-box casino table per game, seen from the player's seat.

    art/blender/render.sh tables                      # everything
    art/blender/render.sh tables blackjack.wide       # one plate (<game>.<wide|tall>)
    art/blender/render.sh tables dealer.blackjack     # one dealer's sprites
    art/blender/render.sh tables chips                # the chip atlas

Unlike the floor's sprites this set has its own cameras. Coordinates are the felt's: one unit is a
card's width, x runs right, y away from the player, z up from the cloth; the cameras, the seats and the
bet spots come from app/utils/live-table/layout.json, which the client projects cards and chips with
(app/utils/live-table/camera.ts), so everything it draws lands on the render.
Output: public/tables/<game>/*.webp and public/tables/*.webp.
"""
import bpy, json, math, os, random, sys
from mathutils import Vector, Matrix

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import linear, mix, ROOT  # noqa: E402

LAYOUT = json.load(open(os.path.join(ROOT, 'app', 'utils', 'live-table', 'layout.json')))
OUT = os.path.join(ROOT, 'public', 'tables')
#: Single frames before they are packed; never shipped.
CACHE = os.environ.get('TABLES_CACHE', os.path.join(ROOT, 'art', 'blender', '.cache'))
SAMPLES = int(os.environ.get('SAMPLES', '160'))
SCALE = float(os.environ.get('SCALE', '1.2'))
#: The game's own face, so the table reads like the rest of the casino.
FONT = os.path.join(ROOT, 'node_modules', '@fontsource', 'lilita-one', 'files', 'lilita-one-latin-400-normal.woff')

#: Each table's own colours: one family, four moods.
STYLES = {
    'blackjack': dict(
        felt='#0f9a55', felt_lo='#0a6e3f', ink='#ffe39a', leather='#5b2a8c', metal='#ffc23d',
        key=(1.0, 0.95, 0.84), rim=(1.0, 0.72, 0.35), wall='#1d6b57', wall2='#0c1f2b'),
    'baccarat': dict(
        felt='#b01a38', felt_lo='#7d0e28', ink='#ffe2a0', leather='#35184f', metal='#ffc23d',
        key=(1.0, 0.94, 0.84), rim=(1.0, 0.55, 0.4), wall='#8a2440', wall2='#250b22'),
    'casino-holdem': dict(
        felt='#1a52b4', felt_lo='#113a86', ink='#ffe39a', leather='#a34a16', metal='#ffc23d',
        key=(1.0, 0.95, 0.88), rim=(0.5, 0.72, 1.0), wall='#3156a8', wall2='#0d1436'),
    'three-card-poker': dict(
        felt='#0a807c', felt_lo='#075a58', ink='#fff0c2', leather='#b02a78', metal='#ffc23d',
        key=(1.0, 0.94, 0.88), rim=(1.0, 0.5, 0.82), wall='#7a3a9a', wall2='#1a0c33')
}

_mats = {}


# ─── materials ───────────────────────────────────────────────────────────────

def node(tree, kind, **inputs):
    n = tree.nodes.new(kind)
    for key, value in inputs.items():
        n.inputs[key.replace('_', ' ')].default_value = value
    return n


def principled(m):
    return next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')


def mat(name, color, rough=0.5, metal=0.0, coat=0.0, sheen=0.0, emit=0.0, alpha=1.0, trans=0.0, sub=0.0):
    key = (name, color, rough, metal, coat, sheen, emit, alpha, trans, sub)
    if key in _mats:
        return _mats[key]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = principled(m)
    b.inputs['Base Color'].default_value = linear(color)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    b.inputs['Coat Weight'].default_value = coat
    b.inputs['Coat Roughness'].default_value = 0.12
    b.inputs['Sheen Weight'].default_value = sheen
    b.inputs['Alpha'].default_value = alpha
    b.inputs['Transmission Weight'].default_value = trans
    b.inputs['Subsurface Weight'].default_value = sub
    if sub:
        b.inputs['Subsurface Radius'].default_value = (0.16, 0.07, 0.05)
    if emit:
        b.inputs['Emission Color'].default_value = linear(color)
        b.inputs['Emission Strength'].default_value = emit
    _mats[key] = m
    return m


def felt_mat(style):
    """Bright cloth with a soft diamond quilt woven in, darker towards the rail."""
    m = mat('felt', style['felt'], 0.9)
    t = m.node_tree
    b = principled(m)
    co = node(t, 'ShaderNodeTexCoord')
    mp = node(t, 'ShaderNodeMapping')
    mp.inputs['Rotation'].default_value[2] = math.radians(45)
    t.links.new(co.outputs['Object'], mp.inputs['Vector'])
    ck = node(t, 'ShaderNodeTexChecker', Scale=1.9)
    ck.inputs['Color1'].default_value = linear(style['felt'])
    ck.inputs['Color2'].default_value = linear(mix(style['felt'], style['felt_lo'], 0.2))
    t.links.new(mp.outputs[0], ck.inputs['Vector'])
    # Distance from the middle of the cloth.
    grad = node(t, 'ShaderNodeVectorMath')
    grad.operation = 'LENGTH'
    sc = node(t, 'ShaderNodeMapping')
    sc.inputs['Location'].default_value = (0, -0.22, 0)
    sc.inputs['Scale'].default_value = (0.115, 0.17, 0)
    t.links.new(co.outputs['Object'], sc.inputs['Vector'])
    t.links.new(sc.outputs[0], grad.inputs[0])
    rng = node(t, 'ShaderNodeMapRange')
    rng.interpolation_type = 'SMOOTHSTEP'
    rng.inputs['From Min'].default_value, rng.inputs['From Max'].default_value = 0.25, 1.1
    t.links.new(grad.outputs['Value'], rng.inputs['Value'])
    mx = node(t, 'ShaderNodeMix')
    mx.data_type = 'RGBA'
    a, c = [i for i in mx.inputs if i.type == 'RGBA'][:2]
    c.default_value = linear(style['felt_lo'])
    t.links.new(ck.outputs[0], a)
    t.links.new(rng.outputs[0], mx.inputs['Factor'])
    t.links.new(mx.outputs[2], b.inputs['Base Color'])
    fine = node(t, 'ShaderNodeTexNoise', Scale=60.0, Detail=2.0)
    t.links.new(co.outputs['Object'], fine.inputs['Vector'])
    bump = node(t, 'ShaderNodeBump', Strength=0.18, Distance=0.02)
    t.links.new(fine.outputs[0], bump.inputs['Height'])
    t.links.new(bump.outputs[0], b.inputs['Normal'])
    return m


def leather_mat(color):
    """Glossy vinyl padding."""
    return mat('leather', color, 0.32, coat=0.6)


# ─── modelling, in card units ────────────────────────────────────────────────

def link(name, data):
    o = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(o)
    return o


def mesh(verts, faces, m, smooth=True, bevel=0.0, segments=3):
    me = bpy.data.meshes.new('m')
    me.from_pydata([tuple(v) for v in verts], [], faces)
    me.validate()
    o = link('o', me)
    if m:
        me.materials.append(m)
    if smooth:
        for p in me.polygons:
            p.use_smooth = True
    if bevel:
        b = o.modifiers.new('b', 'BEVEL')
        b.width = bevel
        b.segments = segments
        b.limit_method = 'ANGLE'
        b.angle_limit = math.radians(40)
    return o


def box(x, y, z, w, d, h, m, bevel=0.04, segments=4):
    """A rounded box: centred on (x, y), standing on z."""
    X, Y, Z = w / 2, d / 2, h
    v = [(-X, -Y, 0), (X, -Y, 0), (X, Y, 0), (-X, Y, 0), (-X, -Y, Z), (X, -Y, Z), (X, Y, Z), (-X, Y, Z)]
    f = [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    o = mesh(v, f, m, bevel=min(bevel, w / 2.05, d / 2.05, h / 2.05), segments=segments)
    o.location = (x, y, z)
    return o


def cyl(x, y, z, r, h, m, bevel=0.01, verts=64, top=None):
    top = r if top is None else top
    v, f = [], []
    for i in range(verts):
        a = i / verts * math.tau
        v += [(r * math.cos(a), r * math.sin(a), 0), (top * math.cos(a), top * math.sin(a), h)]
    for i in range(verts):
        j = (i + 1) % verts
        f.append((2 * i, 2 * j, 2 * j + 1, 2 * i + 1))
    f += [tuple(2 * i for i in range(verts))[::-1], tuple(2 * i + 1 for i in range(verts))]
    o = mesh(v, f, m, bevel=min(bevel, h / 2.05))
    o.location = (x, y, z)
    return o


def ball(x, y, z, r, m, scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, segments=96 if r > 0.5 else 40, ring_count=64 if r > 0.5 else 24, location=(x, y, z))
    o = bpy.context.object
    o.scale = scale
    for p in o.data.polygons:
        p.use_smooth = True
    o.data.materials.append(m)
    return o


def tube(points, r, m, cyclic=False, smooth=True, radii=None):
    cu = bpy.data.curves.new('t', 'CURVE')
    cu.dimensions = '3D'
    cu.bevel_depth = r
    cu.bevel_resolution = 8
    cu.use_fill_caps = True
    s = cu.splines.new('NURBS' if smooth and len(points) > 2 else 'POLY')
    s.points.add(len(points) - 1)
    for i, (p, q) in enumerate(zip(s.points, points)):
        p.co = (*q, 1)
        p.radius = radii[i] if radii else 1
    if s.type == 'NURBS':
        s.use_endpoint_u = not cyclic
        s.order_u = 3
        s.resolution_u = 8
    s.use_cyclic_u = cyclic
    cu.materials.append(m)
    return link('t', cu)


def sweep(path, profile, m, closed=False):
    """A profile [(out, z), …] carried along a path [(x, y), …]; `out` points away from the table's middle."""
    n, k = len(path), len(profile)
    verts, faces = [], []
    for i, (x, y) in enumerate(path):
        a = path[(i - 1) % n] if closed or i else path[0]
        b = path[(i + 1) % n] if closed or i < n - 1 else path[-1]
        dx, dy = b[0] - a[0], b[1] - a[1]
        length = math.hypot(dx, dy) or 1
        # The path runs clockwise seen from above (left corner, near edge, right corner): outside is on its right.
        nx, ny = dy / length, -dx / length
        verts += [(x + nx * o, y + ny * o, z) for o, z in profile]
    for i in range(n if closed else n - 1):
        j = (i + 1) % n
        for q in range(k):
            r = (q + 1) % k
            faces.append((i * k + q, i * k + r, j * k + r, j * k + q))
    if not closed:
        faces += [tuple(range(k)), tuple((n - 1) * k + q for q in range(k))[::-1]]
    o = mesh(verts, faces, m)
    return o


def text(body, x, y, size, m, font=FONT, z=0.004, spacing=1.06, arc=None, yaw=0, align='CENTER', index=None):
    """Ink on the cloth. `arc` = (centre x, centre y, radius) bends the line round a point behind the dealer."""
    cu = bpy.data.curves.new('txt', 'FONT')
    cu.body = body
    cu.font = bpy.data.fonts.load(font, check_existing=True)
    cu.size = size
    cu.align_x = align
    cu.align_y = 'CENTER'
    cu.space_character = spacing
    cu.materials.append(m)
    if arc:
        # Letter by letter along the arc, so the line is centred whatever the font's metrics say.
        cx, cy, r = arc
        bpy.data.curves.remove(cu)
        total = text_width(body, size, font, spacing)
        for i, ch in enumerate(body):
            if ch == ' ':
                continue
            start = text_width(body[:i] + ch, size, font, spacing) - text_width(ch, size, font, spacing) / 2 - total / 2
            a = -math.pi / 2 + start / r
            text(ch, cx + r * math.cos(a), cy + r * math.sin(a), size, m, font, z, yaw=math.degrees(a) + 90)
        return None
    o = link('txt', cu)
    o.location = (x, y, z)
    o.rotation_euler.z = math.radians(yaw)
    return o


_widths = {}


def text_width(body, size, font, spacing):
    key = (body, size, font, spacing)
    if key in _widths:
        return _widths[key]
    cu = bpy.data.curves.new('w', 'FONT')
    cu.body, cu.size, cu.space_character = body, size, spacing
    cu.font = bpy.data.fonts.load(font, check_existing=True)
    o = link('w', cu)
    bpy.context.view_layer.update()
    width = o.dimensions.x
    bpy.data.objects.remove(o)
    _widths[key] = width
    return width


def line(points, width, m, z=0.004, closed=False):
    """A printed line on the cloth."""
    prof = [(-width / 2, z), (width / 2, z)]
    n = len(points)
    verts, faces = [], []
    for i, (x, y) in enumerate(points):
        a = points[(i - 1) % n] if closed or i else points[0]
        b = points[(i + 1) % n] if closed or i < n - 1 else points[-1]
        dx, dy = b[0] - a[0], b[1] - a[1]
        length = math.hypot(dx, dy) or 1
        verts += [(x + dy / length * o, y - dx / length * o, h) for o, h in prof]
    for i in range(n if closed else n - 1):
        j = (i + 1) % n
        faces.append((2 * i, 2 * i + 1, 2 * j + 1, 2 * j))
    return mesh(verts, faces, m, smooth=False)


def circle(x, y, r, n=72):
    return [(x + r * math.cos(i / n * math.tau), y + r * math.sin(i / n * math.tau)) for i in range(n)]


def disc(x, y, r, m, z=0.003):
    pts = circle(x, y, r)
    return mesh([(*p, z) for p in pts], [tuple(range(len(pts)))], m, smooth=False)


def arc(cx, cy, r, a0, a1, n=72):
    return [(cx + r * math.cos(math.radians(a0 + (a1 - a0) * i / n)), cy + r * math.sin(math.radians(a0 + (a1 - a0) * i / n))) for i in range(n + 1)]


def suit(kind, x, y, s, m, z=0.004, yaw=0):
    """A pip printed on the cloth."""
    def bez(p0, p1, p2, p3, k=14):
        return [tuple((1 - t) ** 3 * a + 3 * (1 - t) ** 2 * t * b + 3 * (1 - t) * t * t * c + t ** 3 * d for a, b, c, d in zip(p0, p1, p2, p3)) for t in [i / k for i in range(k)]]
    if kind == 'heart':
        half = bez((0, -.75), (-1.1, -.05), (-.6, .85), (0, .25))
    elif kind == 'diamond':
        half = [(0, -.9), (-.33, -.45), (-.66, 0), (-.33, .45)]
    elif kind == 'spade':
        half = [(0, -.86), (-.34, -.86)] + bez((-.1, -.34), (-.06, -.5), (-.18, -.62), (-.42, -.5)) + bez((-.42, -.5), (-1.05, -.15), (-.55, .2), (0, .85))
    else:
        half = [(0, -.88), (-.3, -.88), (-.1, -.3)] + [(-.44 + .37 * math.cos(a), -.2 + .37 * math.sin(a)) for a in [math.radians(-60 - i * 15) for i in range(16)]] + [(.37 * math.cos(a), .4 + .37 * math.sin(a)) for a in [math.radians(215 - i * 12) for i in range(11)]]
    pts = half + [(-px, py) for px, py in reversed(half) if abs(px) > 1e-6]
    if kind in ('heart',):
        pts = half + [(0, .25)] + [(-px, py) for px, py in reversed(half[1:])]
    if kind == 'diamond':
        pts = half + [(0, .9)] + [(-px, py) for px, py in reversed(half[1:])]
    if kind == 'spade':
        pts = half + [(0, .85)] + [(-px, py) for px, py in reversed(half[1:])]
    ca, sa = math.cos(math.radians(yaw)), math.sin(math.radians(yaw))
    verts = [(x + s * (px * ca - py * sa), y + s * (px * sa + py * ca), z) for px, py in pts]
    return mesh(verts, [tuple(range(len(verts)))], m, smooth=False)


# ─── scene, camera, light ────────────────────────────────────────────────────

def reset(samples=SAMPLES, transparent=False):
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
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    sc.cycles.max_bounces = 7
    sc.cycles.transparent_max_bounces = 12
    sc.cycles.caustics_reflective = False
    sc.cycles.caustics_refractive = False
    sc.render.film_transparent = transparent
    sc.view_settings.view_transform = 'Standard'
    try:
        sc.view_settings.look = 'Medium High Contrast'
    except TypeError:
        pass
    w = bpy.data.worlds.new('w')
    sc.world = w
    w.use_nodes = True
    bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND')
    bg.inputs[0].default_value = (0.62, 0.5, 0.8, 1)
    bg.inputs[1].default_value = 0.3
    return sc


def area(loc, aim, energy, size, color, shape='DISK', spread=None, size_y=None):
    l = bpy.data.lights.new('l', 'AREA')
    l.energy, l.size, l.color, l.shape = energy, size, color, shape
    if size_y:
        l.size_y = size_y
    if spread:
        l.spread = math.radians(spread)
    o = link('l', l)
    o.location = loc
    o.rotation_euler = (Vector(aim) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    return o


def camera(view, box=None, scale=SCALE, pitch=None):
    """The client's camera (layout.json), framing `box` = [x, y, w, h] in its design pixels."""
    sc = bpy.context.scene
    c = LAYOUT['cams'][view]
    x, y, w, h = box or c['plate']
    cam = bpy.data.cameras.new('cam')
    cam.sensor_fit = 'HORIZONTAL'
    cam.sensor_width = 36
    cam.lens = c['f'] / w * 36
    cam.shift_x = (x + w / 2 - c['cx']) / w
    cam.shift_y = -(y + h / 2 - c['cy']) / w
    cam.clip_end = 300
    o = link('cam', cam)
    o.location = c['pos']
    o.rotation_euler = (math.radians(90 - (pitch or c['pitch'])), 0, 0)
    sc.camera = o
    sc.render.resolution_x = round(w * scale)
    sc.render.resolution_y = round(h * scale)
    return o


def project(view, x, y, z=0.0):
    c = LAYOUT['cams'][view]
    p = math.radians(c['pitch'])
    dx, dy, dz = x - c['pos'][0], y - c['pos'][1], z - c['pos'][2]
    depth = dy * math.cos(p) - dz * math.sin(p)
    up = dy * math.sin(p) + dz * math.cos(p)
    return c['cx'] + c['f'] * dx / depth, c['cy'] - c['f'] * up / depth, depth


def save(path, quality=80, alpha=False):
    sc = bpy.context.scene
    os.makedirs(os.path.dirname(path), exist_ok=True)
    sc.render.image_settings.file_format = 'WEBP'
    sc.render.image_settings.color_mode = 'RGBA' if alpha else 'RGB'
    sc.render.image_settings.quality = quality
    sc.render.use_file_extension = False
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    print(f'[art] {os.path.relpath(path, ROOT)} {os.path.getsize(path) // 1024} KB')


# ─── the table ───────────────────────────────────────────────────────────────

def outline(view, grow=0.0, steps=120):
    """The cloth's edge from the far left corner round the players to the far right corner."""
    far = LAYOUT['edge'][view]
    if view == 'wide':
        a, b, e, corner = 8.9, 7.02, 2.45, 1.0
    else:
        a, b, e, corner = 3.66, 7.3, 5, 0.7
    a, b = a + grow, b + grow
    pts = []
    for i in range(steps + 1):
        t = math.pi - i / steps * math.pi
        c, s = math.cos(t), math.sin(t)
        pts.append((math.copysign(abs(c) ** (2 / e), c) * a, far - corner - (abs(s) ** (2 / e)) * (b - corner)))
    # The far corners turn in towards the dealer.
    k = 10
    left = [(-a + corner * (1 - math.cos(q)), far - corner + corner * math.sin(q)) for q in [math.pi / 2 * (1 - i / k) for i in range(k)]]
    right = [(-x, y) for x, y in reversed(left)]
    return left + pts + right


def chip_colors():
    """The house's chips, as in shared/tables/chips.ts."""
    return [('#f1f5f9', '#64748b'), ('#dc2626', '#fee2e2'), ('#16a34a', '#dcfce7'), ('#1e293b', '#e2e8f0'), ('#7c3aed', '#ede9fe'), ('#ca8a04', '#fef9c3'), ('#0284c7', '#e0f2fe'), ('#881337', '#ffe4e6')]


def chip_mat(face, spot, spots=6):
    """A chunky chip: spots round the edge from the angle about its own axis."""
    m = mat(f'chip{face}{spots}', face, 0.5, coat=0.15)
    t = m.node_tree
    if t.nodes.get('ang'):
        return m
    co = node(t, 'ShaderNodeTexCoord')
    sep = node(t, 'ShaderNodeSeparateXYZ')
    t.links.new(co.outputs['Object'], sep.inputs[0])
    ang = node(t, 'ShaderNodeMath')
    ang.name = 'ang'
    ang.operation = 'ARCTAN2'
    t.links.new(sep.outputs[1], ang.inputs[0])
    t.links.new(sep.outputs[0], ang.inputs[1])
    mul = node(t, 'ShaderNodeMath')
    mul.operation = 'MULTIPLY'
    mul.inputs[1].default_value = spots
    cos = node(t, 'ShaderNodeMath')
    cos.operation = 'COSINE'
    gt = node(t, 'ShaderNodeMath')
    gt.operation = 'GREATER_THAN'
    gt.inputs[1].default_value = 0.42
    t.links.new(ang.outputs[0], mul.inputs[0])
    t.links.new(mul.outputs[0], cos.inputs[0])
    t.links.new(cos.outputs[0], gt.inputs[0])
    mx = node(t, 'ShaderNodeMix')
    mx.data_type = 'RGBA'
    a, c = [i for i in mx.inputs if i.type == 'RGBA'][:2]
    a.default_value, c.default_value = linear(face), linear(spot)
    t.links.new(gt.outputs[0], mx.inputs['Factor'])
    t.links.new(mx.outputs[2], principled(m).inputs['Base Color'])
    return m


def tray(view, style):
    p = LAYOUT['tray'][view]
    tubes = 5
    pitch, r, t = 0.82, 0.38, 0.128
    w, d = tubes * pitch + 0.2, 1.06
    metal, dark = mat('brass', style['metal'], 0.24, 1.0), mat('trayin', '#2a1330', 0.6)
    y = p['y']
    # The frame, and a dark floor the columns lie in.
    box(p['x'], y, -0.02, w, d, 0.07, dark, 0.01)
    for sx in (-1, 1):
        box(p['x'] + sx * (w / 2 + 0.03), y, 0, 0.09, d + 0.14, 0.3, metal, 0.03)
    for sy in (-1, 1):
        box(p['x'], y + sy * (d / 2 + 0.03), 0, w + 0.14, 0.09, 0.2, metal, 0.03)
    rnd = random.Random(7)
    order = [1, 4, 5, 6, 2]
    n = int((d - 0.06) / t)
    for i in range(tubes):
        cx = p['x'] + (i - (tubes - 1) / 2) * pitch
        if i:
            box(cx - pitch / 2, y, 0.02, 0.03, d, 0.2, metal, 0.01)
        face, spot = chip_colors()[order[i % len(order)]]
        full = n - rnd.choice([0, 0, 1])
        for k in range(full):
            c = cyl(0, 0, -t * 0.47, r, t * 0.94, chip_mat(face, spot), 0.014, 40)
            c.rotation_mode = 'ZYX'
            c.matrix_world = Matrix.Translation((cx, y - d / 2 + 0.06 + (k + 0.5) * t, r + 0.03)) @ Matrix.Rotation(math.radians(90), 4, 'X') @ Matrix.Rotation(rnd.random() * 6, 4, 'Z')


def card_stack(n, m_edge, m_back, w=1.0, l=1.4):
    """`n` cards as one block with a back on top, lying at the origin."""
    h = n * 0.012
    b = box(0, 0, 0, w, l, h, m_edge, 0.01, 2)
    return b, h


def shoe(view, style):
    """A black lacquer shoe on brass feet, its mouth towards the dealer's cards."""
    p = LAYOUT['shoe'][view]
    root = link('shoe', None)
    black = mat('lacquer', '#0d0b0e', 0.12, coat=1.0)
    metal = mat('brass', style['metal'], 0.22, 1.0)
    paper = mat('paper', '#efe7d6', 0.8)
    back = mat('back', '#8f1230', 0.35, coat=0.6)
    gold = mat('gilt', '#f0c674', 0.35, 0.8)
    parts = []
    length, width, high = 2.05, 1.26, 0.86
    # Side cheeks, sloping down to the mouth (mouth at -y).
    for s in (-1, 1):
        x = s * width / 2
        prof = [(-length / 2, 0), (length / 2, 0), (length / 2, high), (length / 2 - 0.5, high), (-length / 2 + 0.12, 0.3), (-length / 2, 0.24)]
        v = [(x - 0.05, a, b) for a, b in prof] + [(x + 0.05, a, b) for a, b in prof]
        k = len(prof)
        f = [tuple(range(k)), tuple(range(k, 2 * k))[::-1]] + [(i, i + k, (i + 1) % k + k, (i + 1) % k) for i in range(k)]
        parts.append(mesh(v, f, black, bevel=0.03))
    parts.append(box(0, length / 2 - 0.06, 0, width, 0.12, high - 0.04, black, 0.04))
    parts.append(box(0, 0, 0, width, length, 0.06, black, 0.02))
    # The lid, a glossy slope, and the cards showing under it at the mouth.
    lid = box(0, 0, 0, width + 0.02, 1.32, 0.06, black, 0.03)
    lid.rotation_euler.x = math.radians(20.5)
    lid.location = (0, 0.02, 0.55)
    parts.append(lid)
    trim = box(0, 0, 0, width + 0.06, 0.06, 0.08, metal, 0.02)
    trim.rotation_euler.x = math.radians(20.5)
    trim.location = (0, -0.62, 0.325)
    parts.append(trim)
    for i in range(9):
        c = box(0, 0, 0, 1.0, 1.4, 0.016, back if i == 8 else paper, 0.004, 1)
        c.rotation_euler.x = math.radians(12)
        c.location = (0, -0.18 - i * 0.012, 0.1 + i * 0.019)
        parts.append(c)
    # The badge on the lid.
    s = suit('spade', 0, 0.06, 0.2, gold, 0)
    s.matrix_world = Matrix.Translation((0, 0.02, 0.55)) @ Matrix.Rotation(math.radians(20.5), 4, 'X') @ Matrix.Translation((0, 0, 0.064))
    parts.append(s)
    root.location = (p['x'], p['y'], 0)
    root.rotation_euler.z = math.radians(-p['yaw'])
    for o in parts:
        o.parent = root
    # Its mouth sits at the layout's point: the box itself stands behind it.
    root.location += Matrix.Rotation(math.radians(-p['yaw']), 3, 'Z') @ Vector((0, length / 2 + 0.1, 0))


def discard(view, style, game):
    """A smoked acrylic holder with the hands already played."""
    p = LAYOUT['games'][game].get('discard', {}).get(view) or LAYOUT['discard'][view]
    root = link('discard', None)
    glass = mat('smoke', '#c9a27a', 0.05, trans=1.0)
    paper = mat('paper', '#efe7d6', 0.8)
    back = mat('back', '#8f1230', 0.35, coat=0.6)
    metal = mat('brass', style['metal'], 0.22, 1.0)
    parts = [box(0, 0, 0, 1.24, 1.64, 0.05, metal, 0.02)]
    for i in range(26):
        rnd = random.Random(i)
        c = box(rnd.uniform(-0.02, 0.02), rnd.uniform(-0.02, 0.02), 0.05 + i * 0.013, 1.0, 1.4, 0.0125, back if i == 25 else paper, 0.003, 1)
        c.rotation_euler.z = math.radians(rnd.uniform(-1.5, 1.5))
        parts.append(c)
    for s in (-1, 1):
        parts.append(box(s * 0.6, 0, 0.03, 0.05, 1.6, 0.62, glass, 0.02))
    parts.append(box(0, 0.8, 0.03, 1.24, 0.05, 0.62, glass, 0.02))
    for o in parts:
        o.parent = root
    root.location = (p['x'], p['y'], 0)
    root.rotation_euler.z = math.radians(-p['yaw'])


def seat_frame(view, slot, game):
    s = dict(LAYOUT['slots'][view][slot])
    beside = LAYOUT['games'][game].get('beside')
    if beside and slot != 2:
        s['s'] = beside
        s['x'] *= 1.06
    if view == 'tall' and slot == 2:
        s['s'] = LAYOUT['games'][game].get('narrow', 1)
    a = math.radians(-s['yaw'])

    def at(x, y):
        x, y = x * s['s'], y * s['s']
        return s['x'] + x * math.cos(a) - y * math.sin(a), s['y'] + x * math.sin(a) + y * math.cos(a)
    return at, s['s'], -s['yaw']


def prints(game, view, style):
    """The layout printed on the cloth."""
    ink = mat('ink', style['ink'], 0.7, 0.15)
    soft = mat('inksoft', mix(style['ink'], style['felt'], 0.35), 0.8, 0.1)
    faint = mat('inkfaint', mix(style['ink'], style['felt'], 0.72), 0.9)
    shade = mat('shade', mix(style['felt_lo'], '#000000', 0.18), 0.95)
    spots = LAYOUT['games'][game]['spots']
    wide = view == 'wide'
    # A double line inside the rail.
    edge = outline(view, -0.16)
    line(edge, 0.035, soft)
    line(outline(view, -0.25), 0.012, faint)

    def frame(x, y, w, h, r, yaw, lw, m, fill=None):
        a = math.radians(yaw)
        pts = []
        for cx, cy, q in ((w / 2 - r, h / 2 - r, 0), (-w / 2 + r, h / 2 - r, 90), (-w / 2 + r, -h / 2 + r, 180), (w / 2 - r, -h / 2 + r, 270)):
            pts += [(cx + r * math.cos(math.radians(q + i * 9)), cy + r * math.sin(math.radians(q + i * 9))) for i in range(11)]
        pts = [(x + px * math.cos(a) - py * math.sin(a), y + px * math.sin(a) + py * math.cos(a)) for px, py in pts]
        if fill:
            mesh([(*p, 0.002) for p in pts], [tuple(range(len(pts)))], fill, smooth=False)
        line(pts, lw, m, closed=True)

    for slot in range(5):
        at, s, yaw = seat_frame(view, slot, game)
        hero = slot == 2
        if not wide and not hero:
            continue
        for key, spot in spots.items():
            x, y = at(spot['x'], spot['y'])
            r = spot['r'] * s
            if game == 'baccarat':
                continue
            disc(x, y, r, shade, 0.002)
            line(circle(x, y, r), 0.045 * s, ink if hero else soft, closed=True)
            line(circle(x, y, r * 0.84), 0.014 * s, faint, closed=True)
        if game == 'baccarat':
            tints = {'player': '#7fb2ff', 'banker': '#ff9a8c', 'tie': '#a8e6a0', 'playerPair': '#7fb2ff', 'bankerPair': '#ff9a8c'}
            for key, spot in spots.items():
                x, y = at(spot['x'], spot['y'])
                big = key in ('player', 'banker')
                w, h = (1.62, 1.18) if big else (1.38, 1.18) if key == 'tie' else (1.62, 0.86)
                m = mat('bac' + key, mix(style['ink'], tints[key], 0.35), 0.7)
                frame(x, y, w * s, h * s, 0.12 * s, yaw, 0.04 * s, m if hero else soft, shade)
        else:
            words = {'blackjack': (('perfectPairs', 'PAIRS'), ('twentyOnePlusThree', '21+3')),
                     'casino-holdem': (('aa', 'AA'), ('ante', 'ANTE'), ('call', 'CALL')),
                     'three-card-poker': (('pairPlus', 'PAIR+'), ('ante', 'ANTE'), ('play', 'PLAY'))}[game]
            for key, label in words:
                spot = spots[key]
                x, y = at(spot['x'], spot['y'])
                text(label, x, y, 0.2 * s, soft, yaw=yaw, z=0.005)

    # The lettering between the dealer and the players.
    if game == 'blackjack':
        if wide:
            c = (0, 9.6)
            text('BLACKJACK PAYS 3 TO 2', 0, 0, 0.5, ink, arc=(*c, 8.02), spacing=1.18)
            text('DEALER STANDS ON ALL 17s   ·   INSURANCE PAYS 2 TO 1', 0, 0, 0.21, soft, arc=(*c, 8.55), spacing=1.25)
            line(arc(*c, 7.45, -128, -52), 0.022, soft)
            line(arc(*c, 8.82, -124, -56), 0.022, soft)
        else:
            c = (0, 9.4)
            text('BLACKJACK PAYS 3 TO 2', 0, 0, 0.32, ink, arc=(*c, 6.72), spacing=1.1)
    elif game == 'baccarat':
        for key, label, tint in (('player', 'PLAYER', '#9cc6ff'), ('banker', 'BANKER', '#ffab9e')):
            x, y, s = LAYOUT['games'][game][key][view]
            m = mat('hand' + key, mix(style['ink'], tint, 0.45), 0.7)
            frame(x, y, 2.35 * s if wide else 2.5, 1.72 * s, 0.14, 0, 0.035, m, shade)
            text(label, x, y, 0.4 if wide else 0.42, m, spacing=1.1)
    elif game == 'casino-holdem':
        x, y, s = LAYOUT['games'][game]['board'][view]
        for i in range(5):
            frame(x + (i - 2) * 1.1 * s, y, 1.04 * s, 1.45 * s, 0.09, 0, 0.022, soft, shade)
        text('DEALER QUALIFIES WITH A PAIR OF FOURS OR BETTER', x, y - 0.93 * s, 0.19 if wide else 0.15, soft, spacing=1.1)
    else:
        if wide:
            c = (0, 9.6)
            text('THREE CARD POKER', 0, 0, 0.46, ink, arc=(*c, 8.05), spacing=1.2)
            text('DEALER PLAYS WITH QUEEN HIGH OR BETTER', 0, 0, 0.2, soft, arc=(*c, 8.56), spacing=1.28)
            line(arc(*c, 7.5, -124, -56), 0.022, soft)
        else:
            c = (0, 9.4)
            text('DEALER PLAYS WITH QUEEN HIGH', 0, 0, 0.25, ink, arc=(*c, 6.72), spacing=1.1)


def table(game, view):
    style = STYLES[game]
    prints(game, view, style)
    far = LAYOUT['edge'][view]
    padding, metal = leather_mat(style['leather']), mat('brass', style['metal'], 0.24, 1.0)
    path = outline(view)
    mesh([(*p, 0) for p in path], [tuple(range(len(path)))], felt_mat(style), smooth=False)
    # A gold bead and a slim padded rail, closed all the way round.
    x0, x1 = path[0][0], path[-1][0]
    loop = path + [(x1 + (x0 - x1) * i / 24, far) for i in range(1, 24)]
    pad = [(0.03 + 0.2 * (1 - math.cos(a)), 0.02 + 0.26 * math.sin(a) ** 0.8) for a in [math.pi * i / 14 for i in range(15)]]
    sweep(loop, pad + [(0.42, 0.0), (0.03, 0.0)], padding, closed=True)
    skirt = mat('skirt', mix(style['leather'], '#0a0416', 0.62), 0.5, coat=0.2)
    sweep(loop, [(0.05, 0.02), (0.41, 0.04), (0.3, -0.75), (0.05, -0.75)], skirt, closed=True)
    tube([(x, y, 0.05) for x, y in loop], 0.04, metal, cyclic=True, smooth=False)
    tray(view, style)
    if game in ('blackjack', 'baccarat'):
        discard(view, style, game)
    shoe(view, style)


def light_table(game, view):
    s = STYLES[game]
    far = LAYOUT['edge'][view]
    # One big soft lamp over the cloth, a coloured kick from both sides, a little fill from the player.
    area((-1.5, -1.0, 11), (0, 1.6, 0), 1500 if view == 'wide' else 1250, 4.5, s['key'])
    for sx in (-1, 1):
        area((sx * 13, far + 4, 5), (sx * 5, 0, 0), 520, 4, s['rim'])
    area((0, -9, 6), (0, 0, 0), 160, 7, (0.85, 0.85, 1.0))


def backdrop(game, view):
    """Nothing but a wall in the table's colour, with a soft light on it where the dealer stands."""
    c, style = LAYOUT['cams'][view], STYLES[game]
    x, y, w, h = c['plate']
    m = bpy.data.materials.new('wall')
    m.use_nodes = True
    t = m.node_tree
    t.nodes.clear()
    co = t.nodes.new('ShaderNodeTexCoord')
    pool = t.nodes.new('ShaderNodeMapping')
    pool.vector_type = 'TEXTURE'
    reach = 620 if view == 'wide' else 520
    pool.inputs['Location'].default_value = (0.5, 1 - (90 - y) / h, 0)
    pool.inputs['Scale'].default_value = (reach * 1.75 / w, reach / h, 1)
    size = t.nodes.new('ShaderNodeVectorMath')
    size.operation = 'LENGTH'
    ramp = t.nodes.new('ShaderNodeMapRange')
    ramp.interpolation_type = 'SMOOTHERSTEP'
    mx = t.nodes.new('ShaderNodeMix')
    mx.data_type = 'RGBA'
    a, b = [i for i in mx.inputs if i.type == 'RGBA'][:2]
    a.default_value, b.default_value = linear(style['wall']), linear(style['wall2'])
    em, out = t.nodes.new('ShaderNodeEmission'), t.nodes.new('ShaderNodeOutputMaterial')
    t.links.new(co.outputs['UV'], pool.inputs['Vector'])
    t.links.new(pool.outputs[0], size.inputs[0])
    t.links.new(size.outputs['Value'], ramp.inputs['Value'])
    t.links.new(ramp.outputs[0], mx.inputs['Factor'])
    t.links.new(mx.outputs[2], em.inputs[0])
    t.links.new(em.outputs[0], out.inputs[0])
    p = math.radians(c['pitch'])
    fwd, up = Vector((0, math.cos(p), -math.sin(p))), Vector((0, math.sin(p), math.cos(p)))
    d = 40.0
    pos = Vector(c['pos'])

    def at(px, py):
        return pos + fwd * d + Vector((1, 0, 0)) * ((px - c['cx']) * d / c['f']) + up * ((c['cy'] - py) * d / c['f'])
    o = mesh([at(x, y + h), at(x + w, y + h), at(x + w, y), at(x, y)], [(0, 1, 2, 3)], m, smooth=False)
    uv = o.data.uv_layers.new()
    for i, q in enumerate([(0, 0), (1, 0), (1, 1), (0, 1)]):
        uv.data[i].uv = q
    o.visible_diffuse = o.visible_glossy = o.visible_shadow = False


def plate(game, view):
    reset()
    table(game, view)
    light_table(game, view)
    backdrop(game, view)
    camera(view)
    save(os.path.join(OUT, game, f'{view}.webp'), 84)


# ─── the dealers ─────────────────────────────────────────────────────────────

#: Toy dealers, cousins of the people on the casino floor.
DEALERS = {
    'blackjack': dict(skin='#e8a97e', hair='#3a2018', vest='#a51d3c', shirt='#cfd6ea', tie='#ffc23d', look='visor'),
    'baccarat': dict(skin='#f3c19c', hair='#1d1526', vest='#b0162f', shirt='#7d0f24', tie='#ffc23d', look='bun'),
    'casino-holdem': dict(skin='#d98f63', hair='#c9682a', vest='#7a4322', shirt='#d9cdb4', tie='#23304f', look='cowboy'),
    'three-card-poker': dict(skin='#8d5636', hair='#ff5fae', vest='#5b2a9c', shirt='#dccfe6', tie='#25d3c8', look='bob')
}
#: What the dealer is cut out of, in the wide camera's design pixels.
DEALER_BOX = [420, -110, 760, 560]
#: Where a hand goes, on the felt: the left arm on screen sweeps and pays, the right one deals from the shoe.
ARMS = {
    'l': {'rest': (-2.55, 4.2, 0.2), 'fwd1': (-2.0, 3.5, 0.6), 'fwd2': (-1.35, 2.75, 0.5), 'fwd3': (-0.75, 2.05, 0.3),
          'side1': (-2.9, 3.4, 0.6), 'side2': (-3.1, 2.5, 0.35), 'up1': (-2.75, 4.4, 1.6), 'up2': (-2.6, 5.0, 3.1)},
    'r': {'rest': (2.55, 4.2, 0.2), 'shoe': (3.25, 3.35, 0.75), 'pull1': (2.4, 3.05, 0.75), 'pull2': (1.6, 2.75, 0.6),
          'lay': (0.85, 2.35, 0.35), 'card1': (1.6, 3.6, 0.6), 'card2': (0.85, 3.3, 0.35), 'up1': (2.75, 4.4, 1.6), 'up2': (2.6, 5.0, 3.1)}
}
FACES = ('calm', 'blink', 'happy', 'oh')
LEAN = 20
SIZE = 0.63
SINK = 0.62


def dealer(game):
    """The dealer as layers (body, faces, arms) packed in one atlas: the client poses them (app/utils/live-table/dealer.ts)."""
    d = DEALERS[game]
    style = STYLES[game]
    sc = reset(int(os.environ.get('SAMPLES', '64')), transparent=True)
    skin, hair = mat('skin', d['skin'], 0.45, coat=0.25, sub=0.12), mat('hair', d['hair'], 0.38, coat=0.4)
    vest, shirt = mat('vest', d['vest'], 0.55, coat=0.15), mat('shirt', d['shirt'], 0.6)
    metal, tie = mat('brass', style['metal'], 0.24, 1.0), mat('tie', d['tie'], 0.4, coat=0.4)
    ink, white = mat('ink', '#1d1020', 0.15, coat=1.0), mat('white', '#ffffff', 0.3, coat=0.5, emit=0.35)
    glove = mat('glove', '#e6e2ea', 0.6)
    layers = {}
    foot = Vector((0, LAYOUT['edge']['wide'] + 1.1, 0))
    lean = Matrix.Translation(foot - Vector((0, 0, SINK))) @ Matrix.Rotation(math.radians(-LEAN), 4, 'X') @ Matrix.Scale(SIZE, 4) @ Matrix.Translation(-foot)

    def layer(name, objects, tilt=True):
        for o in objects:
            if tilt:
                bpy.context.view_layer.update()
                o.matrix_world = lean @ o.matrix_world
        layers[name] = objects
    x, y, z = 0, foot.y, 3.05
    R = 1.22

    def on_face(u, v, out=0.0):
        """A point on the head: u right, v up, in radians from the nose."""
        r = R + out
        return (x + r * 1.06 * math.sin(u) * math.cos(v), y - r * 0.98 * math.cos(u) * math.cos(v), z + r * math.sin(v))
    # The body: a bean in a shirt and a waistcoat.
    body = [
        ball(x, y + 0.1, 0.3, 1.0, shirt, (1.3, 0.92, 1.75)),
        ball(x, y + 0.08, 0.2, 1.0, vest, (1.34, 0.97, 1.72)),
        cyl(x, y + 0.05, 1.62, 0.52, 0.42, skin, 0.05)
    ]
    # The shirt front: a V in the waistcoat.
    v, f = [], []
    for i in range(13):
        q = i / 12
        half = 0.46 * (1 - q) + 0.02
        zz = 1.78 - q * 1.55
        for sx in (-1, 0, 1):
            xx = sx * half
            k = 1 - (xx / 1.36) ** 2 - ((zz - 0.2) / 1.76) ** 2
            v.append((xx, y + 0.08 - 0.99 * math.sqrt(max(k, 0.02)) - 0.02, zz))
    for i in range(12):
        for k in range(2):
            f.append((i * 3 + k, i * 3 + k + 1, i * 3 + k + 4, i * 3 + k + 3))
    if d['look'] != 'bun':
        body.append(mesh(v, f, shirt))
        for k in range(3):
            body.append(ball(0, y - 0.84 + k * -0.02, 0.35 - k * 0.42, 0.07, metal))
    if d['look'] in ('visor', 'bob'):
        # A fat bow tie.
        for sx in (-1, 1):
            b = ball(sx * 0.34, y - 0.62, 1.52, 0.3, tie, (1.15, 0.55, 0.85))
            body.append(b)
        body.append(ball(0, y - 0.7, 1.52, 0.15, tie))
    elif d['look'] == 'cowboy':
        body += [tube([(-0.4, y - 0.42, 1.78), (-0.12, y - 0.78, 1.3), (0, y - 0.86, 1.12), (0.12, y - 0.78, 1.3), (0.4, y - 0.42, 1.78)], 0.04, tie),
                 ball(0, y - 0.9, 1.1, 0.17, metal, (1, 0.5, 1.2)), ball(0, y - 0.98, 1.1, 0.09, mat('turq', '#25c3c8', 0.2, coat=1), (1, 0.5, 1.2))]
    else:
        # A mandarin collar and a gold frog.
        body += [cyl(x, y + 0.02, 1.52, 0.62, 0.3, vest, 0.08), tube([(-0.6, y - 0.12, 1.84), (0, y - 0.62, 1.82), (0.6, y - 0.12, 1.84)], 0.045, metal)]
        for k in range(3):
            body += [ball(0, y - 0.8 - k * 0.06, 1.25 - k * 0.4, 0.1, metal), tube([(-0.32, y - 0.74 - k * 0.07, 1.25 - k * 0.4), (0.32, y - 0.74 - k * 0.07, 1.25 - k * 0.4)], 0.04, metal)]
    layer('body', body)
    # The head: shared by every face.
    head = [ball(x, y, z, R, skin, (1.06, 0.98, 1.0))]
    for sx in (-1, 1):
        head.append(ball(sx * 1.27, y + 0.05, z - 0.08, 0.27, skin, (0.7, 0.6, 1)))
        head.append(ball(*on_face(sx * 0.62, -0.32, -0.03), 0.2, mat('blush', mix(d['skin'], '#ff4f6a', 0.42), 0.6), (1, 0.35, 0.72)))
    head.append(ball(*on_face(0, -0.15, 0.05), 0.14, mat('nose', mix(d['skin'], '#e0553f', 0.22), 0.4, coat=0.3), (1.1, 0.9, 0.9)))
    if d['look'] == 'visor':
        cap = ball(x, y + 0.08, z + 0.1, R * 1.04, hair, (1.07, 1.0, 1.0))
        cut(cap, lambda p: p.z > z + 0.42 or p.y > y + 0.25)
        head.append(cap)
        green = mat('visor', '#12c46b', 0.12, coat=1.0, emit=0.12)
        v, f = [], []
        for i in range(33):
            a = math.radians(-62 + 124 * i / 32)
            for q in range(7):
                r = 1.22 + q * 0.105 * math.cos(a * 0.9)
                v.append((x + r * 1.03 * math.sin(a), y - r * math.cos(a) * (0.98 + 0.03 * q), z + 0.74 + 0.055 * q - 0.24 * (1 - math.cos(a))))
        for i in range(32):
            for q in range(6):
                f.append((i * 7 + q, i * 7 + q + 1, i * 7 + q + 8, i * 7 + q + 7))
        brim = mesh(v, f, green)
        so = brim.modifiers.new('s', 'SOLIDIFY')
        so.thickness = 0.07
        head += [brim, tube([(x + 1.31 * math.cos(a), y + 0.04 + 1.22 * math.sin(a), z + 0.7 - 0.16 * math.sin(a)) for a in [k / 48 * math.tau for k in range(48)]], 0.12, mat('band', '#0a7f47', 0.5), cyclic=True)]
        # A proud moustache.
        for sx in (-1, 1):
            pts = [on_face(sx * q, -0.27 - 0.28 * abs(q) ** 1.6 + (0.16 if q > 0.5 else 0), 0.05) for q in (0.02, 0.18, 0.36, 0.55)]
            head.append(tube(pts, 0.13, hair, radii=[1, 1.1, 0.75, 0.2]))
    elif d['look'] == 'bun':
        cap = ball(x, y + 0.06, z + 0.08, R * 1.05, hair, (1.08, 1.0, 1.02))
        cut(cap, lambda p: p.y > y - 0.25 + 0.5 * abs(p.x - x) * 0 or p.z > z + 0.72 + 0.25 * abs(p.x - x))
        head += [cap, ball(x, y + 0.35, z + 1.42, 0.55, hair)]
        for sx in (-1, 1):
            head += [ball(sx * 1.36, y - 0.02, z - 0.46, 0.13, metal), tube([on_face(sx * 0.95, 0.75, 0.05), on_face(sx * 1.18, 0.1, 0.09), on_face(sx * 1.12, -0.42, 0.06)], 0.13, hair, radii=[1.3, 1.1, 0.2])]
        for k in range(5):
            a = k / 5 * math.tau
            head.append(ball(x + 0.78 + 0.17 * math.cos(a), y - 0.32, z + 1.16 + 0.17 * math.sin(a), 0.15, mat('petal', '#ff4d6d', 0.5), (1, 0.6, 1)))
        head += [ball(x + 0.78, y - 0.42, z + 1.16, 0.1, metal)]
        for sx in (-1, 1):
            head.append(tube([(x + sx * 0.1, y + 0.3, z + 1.55), (x + sx * 0.75, y + 0.2, z + 2.02)], 0.05, metal, smooth=False))
    elif d['look'] == 'cowboy':
        cap = ball(x, y + 0.08, z + 0.04, R * 1.04, hair, (1.08, 1.0, 1.0))
        cut(cap, lambda p: (p.z > z + 0.4 or p.y > y + 0.2))
        head.append(cap)
        hat = mat('hat', '#f1ddb4', 0.6)
        v, f = [], []
        for i in range(64):
            a = i / 64 * math.tau
            for q in range(7):
                r = 1.05 + q * 0.17
                v.append((x + r * 1.18 * math.cos(a), y + r * 0.92 * math.sin(a), z + 0.8 + 0.2 * (q / 6) ** 2 * math.cos(2 * a) * 1.7))
        for i in range(64):
            for q in range(6):
                j = (i + 1) % 64
                f.append((i * 7 + q, i * 7 + q + 1, j * 7 + q + 1, j * 7 + q))
        brim = mesh(v, f, hat)
        so = brim.modifiers.new('s', 'SOLIDIFY')
        so.thickness = 0.1
        crown = ball(x, y + 0.05, z + 1.1, 1.0, hat, (1.14, 0.92, 0.66))
        head += [brim, crown, tube([(x + 1.13 * math.cos(a), y + 0.05 + 0.92 * math.sin(a), z + 0.98) for a in [k / 48 * math.tau for k in range(48)]], 0.1, mat('hatband', '#8a2f1c', 0.5), cyclic=True),
                 ball(x, y - 0.95, z + 1.0, 0.17, metal, (1, 0.5, 1))]
        # A ginger beard round the smile.
        for q in range(-7, 8):
            u = q / 7 * 1.12
            low = -0.62 - 0.3 * math.cos(u * 1.2)
            head.append(ball(*on_face(u, low + 0.12 * abs(u) ** 2, -0.02), 0.3, hair))
        for sx in (-1, 1):
            head.append(tube([on_face(sx * q, -0.27 - 0.1 * q, 0.05) for q in (0.02, 0.2, 0.42)], 0.12, hair, radii=[1, 1, 0.4]))
    else:
        cap = ball(x, y + 0.07, z + 0.06, R * 1.09, hair, (1.12, 1.03, 1.04))
        cut(cap, lambda p: p.y > y - 0.12 or p.z > z + 0.5)
        head.append(cap)
        for sx in (-1, 1):
            head.append(tube([on_face(sx * 0.5, 0.95, 0.08), on_face(sx * 1.05, 0.4, 0.14), on_face(sx * 1.2, -0.2, 0.16), on_face(sx * 1.02, -0.62, 0.14)], 0.26, hair, radii=[1, 1.15, 1.2, 0.55]))
            head.append(ball(sx * 1.42, y - 0.12, z - 0.75, 0.13, metal))
        for q in range(-4, 5):
            head.append(ball(*on_face(q * 0.17, 0.62 - 0.02 * q * q * 0.4, 0.06), 0.2, hair, (1, 0.7, 1.2)))
        # Star shades pushed up in the hair.
        for sx in (-1, 1):
            star = [(x + sx * 0.46 + (0.4 if k % 2 == 0 else 0.2) * math.sin(k / 10 * math.tau), z + 1.02 + (0.4 if k % 2 == 0 else 0.2) * math.cos(k / 10 * math.tau)) for k in range(10)]
            o = mesh([(px, y - 0.98 + (pz - z - 1.0) * 0.35, pz) for px, pz in star], [tuple(range(10))[::-1]], mat('shade', '#ffd23d', 0.15, coat=1, emit=0.1), smooth=False)
            so = o.modifiers.new('s', 'SOLIDIFY')
            so.thickness = 0.1
            head.append(o)
    # Four faces on it.
    brow = mat('brow', mix(d['hair'], '#1d1020', 0.35), 0.5)
    faces = {n: [] for n in FACES}
    for sx in (-1, 1):
        u = sx * 0.36
        for name in FACES:
            lift = {'calm': 0, 'blink': -0.03, 'happy': 0.1, 'oh': 0.16}[name]
            faces[name].append(tube([on_face(sx * 0.22, 0.30 + lift, 0.03), on_face(sx * 0.36, 0.37 + lift, 0.03), on_face(sx * 0.52, 0.28 + lift, 0.03)], 0.055, brow))
        for name, k in (('calm', 1), ('oh', 1.18)):
            faces[name] += [ball(*on_face(u, 0.02, -0.04), 0.17 * k, ink, (0.86, 0.6, 1.15)), ball(*on_face(u - 0.045, 0.10, 0.05), 0.055 * k, white), ball(*on_face(u + 0.04, -0.05, 0.055), 0.026 * k, white)]
        faces['blink'].append(tube([on_face(u - 0.13, 0.01, 0.03), on_face(u, -0.04, 0.04), on_face(u + 0.13, 0.01, 0.03)], 0.045, ink))
        faces['happy'].append(tube([on_face(u - 0.15, -0.04, 0.03), on_face(u, 0.14, 0.04), on_face(u + 0.15, -0.04, 0.03)], 0.055, ink))
        if d['look'] in ('bun', 'bob'):
            for name in ('calm', 'oh'):
                faces[name].append(tube([on_face(u + sx * 0.1, 0.14, 0.02), on_face(u + sx * 0.22, 0.22, 0.05)], 0.035, ink))
    low = -0.5 if d['look'] in ('visor', 'cowboy') else -0.36
    lip = ink if d['look'] in ('visor', 'cowboy') else mat('lip', '#c21f3f', 0.35, coat=0.4)
    for name in ('calm', 'blink'):
        faces[name].append(tube([on_face(-0.2, low + 0.06, 0.03), on_face(0, low - 0.05, 0.04), on_face(0.2, low + 0.06, 0.03)], 0.05, lip))
    mouth = mat('mouth', '#6b1226', 0.5)
    v = [on_face(0.27 * math.cos(a), low + 0.05 + (0.24 if math.sin(a) < 0 else 0.03) * math.sin(a), 0.045) for a in [k / 32 * math.tau for k in range(32)]]
    faces['happy'] += [mesh(v, [tuple(range(32))], mouth, smooth=False), tube([on_face(-0.21, low + 0.05, 0.06), on_face(0, low + 0.035, 0.07), on_face(0.21, low + 0.05, 0.06)], 0.045, white),
                       ball(*on_face(0, low - 0.1, 0.0), 0.12, mat('tongue', '#ff6f7f', 0.5), (1.1, 0.5, 0.6))]
    faces['oh'].append(ball(*on_face(0, low - 0.02, -0.02), 0.14, mouth, (0.9, 0.55, 1.15)))
    layer('head', head)
    for name in FACES:
        layer(name, faces[name])
    # The arms: a sleeve, a cuff and a white glove, posed by two-bone reach.
    sleeve = shirt if d['look'] != 'bun' else vest
    for side, sx in (('l', -1), ('r', 1)):
        for pose, hand in ARMS[side].items():
            shoulder = lean @ Vector((sx * 1.12, y - 0.1, 1.15))
            target = Vector(hand)
            reach = target - shoulder
            up, fore = max(reach.length * 0.54, 0.9), max(reach.length * 0.58, 1.0)
            dist = min(reach.length, up + fore - 0.02)
            wrist = shoulder + reach.normalized() * dist
            along = (up * up - fore * fore + dist * dist) / (2 * dist)
            bend = math.sqrt(max(up * up - along * along, 0.01))
            pole = Vector((sx * 0.8, 0.5, 0.35 if hand[2] < 2 else -0.9))
            axis = reach.normalized()
            pole = (pole - axis * pole.dot(axis)).normalized()
            elbow = shoulder + axis * along + pole * bend
            aim = (wrist - elbow).normalized()
            parts = [tube([shoulder, shoulder.lerp(elbow, 0.55), elbow, elbow.lerp(wrist, 0.45), wrist], 0.235, sleeve, radii=[1.2, 1.05, 0.98, 0.85, 0.74]), ball(*shoulder, 0.285, sleeve)]
            a, b = wrist - aim * 0.12, wrist + aim * 0.05
            parts.append(tube([a, b], 0.225, metal if d['look'] == 'bun' else shirt, smooth=False))
            # The glove: a mitt with four fat fingers and a thumb.
            right = aim.cross(Vector((0, 0, 1))).normalized() if abs(aim.z) < 0.95 else Vector((1, 0, 0))
            palm = wrist + aim * 0.26
            parts.append(ball(*palm, 0.29, glove, (1, 1, 0.82)))
            droop = Vector((0, 0, -0.13 if hand[2] < 2 else 0.1))
            for k in range(4):
                o = right * ((k - 1.5) * 0.155)
                parts.append(tube([palm + o * 0.8 + aim * 0.08, palm + o + aim * 0.34 + droop * 0.5, palm + o * 1.08 + aim * (0.5 - 0.04 * abs(k - 1.4)) + droop], 0.108, glove))
                parts.append(ball(*(palm + o * 1.08 + aim * (0.5 - 0.04 * abs(k - 1.4)) + droop), 0.108, glove))
            t = right * (sx * 0.29)
            parts.append(tube([palm + t * 0.5, palm + t + aim * 0.1, palm + t * 1.25 + aim * 0.29], 0.1, glove))
            parts.append(ball(*(palm + t * 1.25 + aim * 0.29), 0.1, glove))
            layer(f'{side}-{pose}', parts, tilt=False)
    # The table hides what hangs below its edge, but takes no part in the picture.
    hold = mesh([(-9, LAYOUT['edge']['wide'] + 0.4, 0.2), (9, LAYOUT['edge']['wide'] + 0.4, 0.2), (9, -4, 0.2), (-9, -4, 0.2)], [(0, 3, 2, 1)], shirt, smooth=False)
    hold.is_holdout = True
    area((-4, -3, 9), (0, y, 1.4), 560, 3.0, style['key'])
    area((6, 2, 5), (0, y, 1.4), 110, 3, style['rim'])
    area((-6, 9, 6), (0, y, 2), 520, 3, style['rim'])
    area((6, 9, 6), (0, y, 2), 380, 3, (0.8, 0.8, 1))
    camera('wide', DEALER_BOX, 1.5)
    shots = {}
    only = os.environ.get('LAYERS', '').split(',') if os.environ.get('LAYERS') else None
    for name, objects in layers.items():
        if only and name not in only:
            continue
        for n, others in layers.items():
            for o in others:
                o.hide_render = n != name
        # Only the body stands behind the table: hands and faces are never cut by it.
        hold.hide_render = name != 'body'
        shots[name] = shoot(f'{game}-{name}')
    if only:
        return
    pack(os.path.join(OUT, game, 'dealer.webp'), f'dealer.{game}', shots, DEALER_BOX[:2], 1.5, 84)


def chips():
    """One sprite per chip of the ladder, seen as it lies on your bet spot; two turns of each, so a pile doesn't look stamped."""
    rows = json.load(open(os.path.join(ROOT, 'app', 'utils', 'live-table', 'chips.json')))
    sc = reset(int(os.environ.get('SAMPLES', '64')), transparent=True)
    x, y = 0, -1.18
    r, t = LAYOUT['chip']['r'], LAYOUT['chip']['t']
    area((-3, -2, 9), (0, y, 0), 620, 3.2, (1, 0.96, 0.9))
    area((5, 5, 5), (0, y, 0), 220, 3, (1, 0.9, 0.8))
    area((0, -8, 4), (0, y, 0), 90, 4, (0.85, 0.88, 1))
    px, py, depth = project('wide', x, y)
    unit = LAYOUT['cams']['wide']['f'] / depth
    scale, half = 2.4, r * unit + 8
    camera('wide', [px - half, py - half, half * 2, half * 2], scale)
    layers = {}
    for row in rows:
        face, spot, inlay, ink = (row[k] for k in ('face', 'spot', 'inlay', 'ink'))
        for turn, angle in enumerate((4, 26)):
            m = chip_mat(face, spot, 6)
            body = cyl(x, y, 0, r, t, m, 0.022, 96)
            body.rotation_euler.z = math.radians(angle)
            parts = [body, cyl(x, y, t - 0.004, r * 0.69, 0.016, mat('ring', spot, 0.4, coat=0.3), 0.004, 96), cyl(x, y, t, r * 0.62, 0.02, mat('inlay', inlay, 0.4, coat=0.4), 0.004, 96)]
            size = min(r * 0.86, r * 1.02 / text_width(row['label'], 1, FONT, 1.0))
            label = text(row['label'], x, y - 0.004, size, mat('num', ink, 0.45, coat=0.2), z=t + 0.0205, spacing=1.0, yaw=(-3, 3)[turn])
            parts.append(label)
            layers[f"{row['value']}-{turn}"] = parts
    shots = {}
    for name, objects in layers.items():
        for n, others in layers.items():
            for o in others:
                o.hide_render = n != name
        shots[name] = shoot(f'chip-{name}')
    anchor = (half, half)
    pack(os.path.join(OUT, 'chips.webp'), 'chips', shots, (0, 0), scale, 88, {n: anchor for n in shots})


def cut(o, keep):
    """Keep only the faces of a shape whose middle passes `keep` (world coordinates)."""
    import bmesh
    bpy.context.view_layer.update()
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if not keep(o.matrix_world @ f.calc_center_median())], context='FACES')
    bm.to_mesh(o.data)
    bm.free()
    so = o.modifiers.new('s', 'SOLIDIFY')
    so.thickness = 0.12


def shoot(name):
    """Render the visible objects and return (pixels, left, top) cropped to what shows."""
    import numpy as np
    sc = bpy.context.scene
    path = os.path.join(CACHE, f'{name}.png')
    os.makedirs(CACHE, exist_ok=True)
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    img = bpy.data.images.load(path, check_existing=False)
    w, h = img.size
    px = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(px)
    bpy.data.images.remove(img)
    px = px.reshape(h, w, 4)[::-1]
    ys, xs = np.where(px[:, :, 3] > 0.02)
    if not len(ys):
        raise SystemExit(f'{name} is empty')
    y0, y1, x0, x1 = max(ys.min() - 2, 0), min(ys.max() + 3, h), max(xs.min() - 2, 0), min(xs.max() + 3, w)
    return px[y0:y1, x0:x1].copy(), int(x0), int(y0)


def pack(path, key, shots, origin, scale, quality, anchors=None):
    """Shelf-pack the shots into one WebP; the manifest gives each frame's place in the atlas and in design pixels."""
    import numpy as np
    order = sorted(shots, key=lambda n: -shots[n][0].shape[0])
    width = max(1024, max(s[0].shape[1] for s in shots.values()) + 4)
    x = y = shelf = 0
    frames = {}
    for n in order:
        h, w = shots[n][0].shape[:2]
        if x + w + 2 > width:
            x, y, shelf = 0, y + shelf + 2, 0
        frames[n] = (x, y, w, h)
        x, shelf = x + w + 2, max(shelf, h)
    height = y + shelf
    sheet = np.zeros((height, width, 4), dtype=np.float32)
    for n, (fx, fy, w, h) in frames.items():
        sheet[fy:fy + h, fx:fx + w] = shots[n][0]
    img = bpy.data.images.new('atlas', width, height, alpha=True)
    img.pixels.foreach_set(sheet[::-1].ravel())
    img.filepath_raw = path
    img.file_format = 'WEBP'
    os.makedirs(os.path.dirname(path), exist_ok=True)
    img.save(filepath=path, quality=quality)
    out = {}
    for n in shots:
        fx, fy, w, h = frames[n]
        if anchors:
            ax, ay = anchors[n]
            out[n] = [fx, fy, w, h, round(shots[n][1] / scale - ax, 2), round(shots[n][2] / scale - ay, 2)]
        else:
            out[n] = [fx, fy, w, h, round(origin[0] + shots[n][1] / scale, 2), round(origin[1] + shots[n][2] / scale, 2)]
    manifest('atlas', key, {'scale': scale, 'frames': out})
    print(f'[art] {os.path.relpath(path, ROOT)} {width}x{height} {os.path.getsize(path) // 1024} KB')


def manifest(name, key, value):
    """app/utils/live-table/<name>.json, one entry at a time."""
    import fcntl
    with open(os.path.join(ROOT, 'app', 'utils', 'live-table', f'{name}.json'), 'a+') as f:
        fcntl.flock(f, fcntl.LOCK_EX)
        f.seek(0)
        body = f.read()
        data = json.loads(body) if body.strip() else {}
        data[key] = value
        f.seek(0)
        f.truncate()
        f.write(json.dumps(dict(sorted(data.items())), separators=(',', ':')) + '\n')


def main():
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    games, views = list(STYLES), ('wide', 'tall')
    if not args:
        args = ['chips'] + [f'dealer.{g}' for g in games] + [f'{g}.{v}' for g in games for v in views]
    for arg in args:
        a, _, b = arg.partition('.')
        if a == 'chips':
            chips()
        elif a == 'dealer':
            dealer(b)
        elif a in STYLES:
            plate(a, b)
        else:
            raise SystemExit(f'unknown piece {arg}')


if __name__ == '__main__':
    main()
