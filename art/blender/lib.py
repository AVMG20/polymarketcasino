"""
The floor's 3D art pipeline: every machine and piece of furniture is modelled in
code, rendered with Blender from the floor's own camera and saved as a WebP
sprite plus a manifest line the client reads (app/utils/floor/art/sprites.ts).

    art/blender/render.sh decor sofa piano      # some pieces of a set
    art/blender/render.sh machines              # the whole set

Coordinates are the floor's (app/utils/floor/iso.ts): `gx` runs right-down on
screen, `gy` left-down (machines face +gy, the viewer's left), both in tiles;
`z` is height in **world px**, the same numbers the overlays use, so a screen
drawn at `project(gx, gy, z)` in TypeScript lands on the pixel it has here.
Origin = the footprint's back corner.
"""
import bpy, hashlib, json, math, os
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
#: Blender units per world px of height (45.2548 px a unit across, foreshortened by the 30° camera).
PX = 1 / (45.2548 * math.cos(math.radians(30)))
#: Sprite pixels per world px.
RES = 3
MARGIN = 14
INK = '#2a1b30'

_mats = {}


def linear(hexcolor):
    h = hexcolor.lstrip('#')
    out = []
    for i in (0, 2, 4):
        v = int(h[i:i + 2], 16) / 255
        out.append(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4)
    return (*out, 1)


def mix(a, b, t):
    a, b = a.lstrip('#'), b.lstrip('#')
    return '#' + ''.join(f'{round(int(a[i:i+2], 16) * (1 - t) + int(b[i:i+2], 16) * t):02x}' for i in (0, 2, 4))


def lighten(c, t):
    return mix(c, '#ffffff', t)


def darken(c, t):
    return mix(c, '#24172e', t)


def mat(color, rough=0.5, metal=0.0, emit=0.0, coat=0.0, alpha=1.0, transmission=0.0, sheen=0.0):
    """A principled material (cached). `emit` > 0 glows in its own colour."""
    key = (color, rough, metal, emit, coat, alpha, transmission, sheen)
    if key in _mats:
        return _mats[key]
    m = bpy.data.materials.new('m')
    m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = linear(color)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    b.inputs['Coat Weight'].default_value = coat
    b.inputs['Alpha'].default_value = alpha
    b.inputs['Transmission Weight'].default_value = transmission
    b.inputs['Sheen Weight'].default_value = sheen
    if emit:
        b.inputs['Emission Color'].default_value = linear(color)
        b.inputs['Emission Strength'].default_value = emit
    _mats[key] = m
    return m


# The house materials: use these before inventing new ones, so the floor stays one family.
def gold(): return mat('#f5b83d', 0.24, 1.0)
def brass(): return mat('#cfa261', 0.3, 1.0)
def chrome(): return mat('#d9dee8', 0.14, 1.0)
def dark_metal(): return mat('#3b3547', 0.35, 0.9)
def velvet(c='#b3243f'): return mat(c, 0.7, sheen=0.08)
def lacquer(c): return mat(c, 0.22, coat=0.7)
def plastic(c): return mat(c, 0.35, coat=0.3)
def wood(c='#8a5233'): return mat(c, 0.5, coat=0.15)
def marble(c='#f2ece4'): return mat(c, 0.25, coat=0.4)
def glow(c, power=2.5): return mat(c, 0.4, emit=power)
def glass(c='#bfe9ff', alpha=0.22): return mat(c, 0.05, coat=1.0, alpha=alpha)


def _add(m, bevel, segments, smooth=True, limit=True):
    o = bpy.context.object
    if bevel > 0:
        b = o.modifiers.new('bevel', 'BEVEL')
        b.width = bevel
        b.segments = segments
        if limit:
            b.limit_method = 'ANGLE'
            b.angle_limit = math.radians(40)
    if smooth:
        for p in o.data.polygons:
            p.use_smooth = True
    if m:
        o.data.materials.append(m)
    return o


def at(gx, gy, z=0):
    return Vector((gx, -gy, z * PX))


def box(gx, gy, z, w, d, h, m, bevel=0.04, segments=4):
    """A rounded box: back corner (gx, gy), size w × d tiles, from z up h px."""
    bpy.ops.mesh.primitive_cube_add(size=1, location=at(gx + w / 2, gy + d / 2, z + h / 2))
    o = bpy.context.object
    o.scale = (w, d, h * PX)
    bpy.ops.object.transform_apply(scale=True)
    return _add(m, min(bevel, w / 2.02, d / 2.02, h * PX / 2.02), segments)


def cyl(gx, gy, z, r, h, m, bevel=0.02, top=None, verts=64):
    """An upright cylinder (or cone with `top` radius) centred on (gx, gy)."""
    if top is None:
        bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=h * PX, vertices=verts, location=at(gx, gy, z + h / 2))
    else:
        bpy.ops.mesh.primitive_cone_add(radius1=r, radius2=top, depth=h * PX, vertices=verts, location=at(gx, gy, z + h / 2))
    return _add(m, min(bevel, h * PX / 2.02), 3)


def ball(gx, gy, z, r, m, squash=1.0):
    """A sphere centred at (gx, gy, z), r in tiles."""
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, segments=40, ring_count=24, location=at(gx, gy, z))
    o = bpy.context.object
    o.scale.z = squash
    return _add(m, 0, 0)


def torus(gx, gy, z, r, tube, m, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_torus_add(major_radius=r, minor_radius=tube, major_segments=72, minor_segments=16, location=at(gx, gy, z), rotation=rot)
    return _add(m, 0, 0)


def lathe(gx, gy, z, profile, m, steps=64):
    """Spin a profile [(radius in tiles, height in px), …] round an upright axis: vases, legs, fountains, busts."""
    verts, faces = [], []
    n = len(profile)
    for i in range(steps):
        a = i / steps * math.tau
        for r, h in profile:
            verts.append((r * math.cos(a), r * math.sin(a), h * PX))
    for i in range(steps):
        j = (i + 1) % steps
        for k in range(n - 1):
            faces.append((i * n + k, j * n + k, j * n + k + 1, i * n + k + 1))
    me = bpy.data.meshes.new('lathe')
    me.from_pydata(verts, [], faces)
    me.validate()
    o = bpy.data.objects.new('lathe', me)
    bpy.context.collection.objects.link(o)
    o.location = at(gx, gy, z)
    bpy.context.view_layer.objects.active = o
    return _add(m, 0, 0)


def tube(points, r, m, cyclic=False, smooth=True):
    """A round pipe through floor points [(gx, gy, z px), …]: ropes, rails, neon, cables, stems."""
    cu = bpy.data.curves.new('tube', 'CURVE')
    cu.dimensions = '3D'
    cu.bevel_depth = r
    cu.bevel_resolution = 6
    cu.use_fill_caps = True
    if smooth and len(points) > 2:
        s = cu.splines.new('NURBS')
        s.use_endpoint_u = True
    else:
        s = cu.splines.new('POLY')
    s.points.add(len(points) - 1)
    # The order is capped by the number of points, so it comes after them.
    s.order_u = 3
    for p, q in zip(s.points, points):
        p.co = (*at(*q), 1)
    s.use_cyclic_u = cyclic
    o = bpy.data.objects.new('tube', cu)
    bpy.context.collection.objects.link(o)
    cu.materials.append(m)
    return o


def slab(points, z, h, m, bevel=0.02, segments=3):
    """An extruded floor polygon [(gx, gy), …] from z up h px: table tops, kidney felts, islands."""
    me = bpy.data.meshes.new('slab')
    n = len(points)
    verts = [(x, -y, 0) for x, y in points] + [(x, -y, h * PX) for x, y in points]
    area = sum(points[i][0] * -points[(i + 1) % n][1] - points[(i + 1) % n][0] * -points[i][1] for i in range(n))
    ring = list(range(n)) if area > 0 else list(range(n))[::-1]
    faces = [ring[::-1], [i + n for i in ring]]
    for k in range(n):
        a, b = ring[k], ring[(k + 1) % n]
        faces.append((a, b, b + n, a + n))
    me.from_pydata(verts, [], faces)
    me.validate()
    o = bpy.data.objects.new('slab', me)
    bpy.context.collection.objects.link(o)
    o.location.z = z * PX
    bpy.context.view_layer.objects.active = o
    return _add(m, bevel, segments)


def panel(points, gy, depth, m, bevel=0.01, segments=2):
    """An upright plate facing the viewer's left (+gy): polygon [(gx, z px), …] whose front lies at gy, `depth` tiles thick."""
    n = len(points)
    verts = [(x, -gy, z * PX) for x, z in points] + [(x, -(gy - depth), z * PX) for x, z in points]
    area = sum(points[i][0] * points[(i + 1) % n][1] - points[(i + 1) % n][0] * points[i][1] for i in range(n))
    ring = list(range(n)) if area > 0 else list(range(n))[::-1]
    faces = [ring, [i + n for i in ring[::-1]]]
    for k in range(n):
        a, b = ring[k], ring[(k + 1) % n]
        faces.append((b, a, a + n, b + n))
    me = bpy.data.meshes.new('panel')
    me.from_pydata(verts, [], faces)
    me.validate()
    o = bpy.data.objects.new('panel', me)
    bpy.context.collection.objects.link(o)
    bpy.context.view_layer.objects.active = o
    return _add(m, bevel, segments)


def blob(parts, m, resolution=0.035):
    """Soft organic shapes from metaballs [(gx, gy, z px, r tiles), …]: animals, clouds, foliage."""
    mb = bpy.data.metaballs.new('blob')
    mb.resolution = resolution
    mb.render_resolution = resolution
    mb.threshold = 0.35
    o = bpy.data.objects.new(f'blob{len(bpy.data.objects)}_', mb)
    bpy.context.collection.objects.link(o)
    for x, y, z, r in parts:
        e = mb.elements.new()
        e.co = at(x, y, z)
        e.radius = r * 1.45
    mb.materials.append(m)
    return o


def turn(o, gx, gy, z, rx=0, ry=0, rz=0):
    """Rotate an object (degrees) about a floor point: tilt a deck, lean a sign, open a lid."""
    from mathutils import Matrix, Euler
    p = at(gx, gy, z)
    r = Euler((math.radians(rx), math.radians(ry), math.radians(rz))).to_matrix().to_4x4()
    o.matrix_world = Matrix.Translation(p) @ r @ Matrix.Translation(-p) @ o.matrix_basis
    return o


def _light(loc, aim, energy, size, color):
    l = bpy.data.lights.new('l', 'AREA')
    l.energy = energy
    l.size = size
    l.color = color
    o = bpy.data.objects.new('l', l)
    bpy.context.scene.collection.objects.link(o)
    o.location = loc
    o.rotation_euler = (Vector(aim) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()


def reset():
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
    sc.cycles.samples = 64
    sc.cycles.use_denoising = True
    sc.cycles.max_bounces = 6
    sc.cycles.transparent_max_bounces = 16
    sc.render.film_transparent = True
    sc.render.use_persistent_data = True
    sc.view_settings.view_transform = 'Standard'
    # A touch more punch than a neutral render: the floor is a toy world.
    try:
        sc.view_settings.look = 'Medium High Contrast'
    except TypeError:
        pass
    w = bpy.data.worlds.new('w')
    sc.world = w
    w.use_nodes = True
    bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND')
    bg.inputs[0].default_value = (0.86, 0.78, 0.9, 1)
    bg.inputs[1].default_value = 0.42


def bounds(margin=0):
    """The box round everything modelled, in the floor's px (x0, y0, x1, y1), as the camera sees it."""
    deps = bpy.context.evaluated_depsgraph_get()
    x0 = y0 = 1e9
    x1 = y1 = -1e9
    for o in bpy.context.scene.objects:
        if o.type not in ('MESH', 'CURVE', 'FONT', 'META') or o.hide_render:
            continue
        ev = o.evaluated_get(deps)
        try:
            me = ev.to_mesh()
        except RuntimeError:
            continue
        for v in me.vertices if me else ():
            p = ev.matrix_world @ v.co
            x, y = (p.x + p.y) * 32, (p.x - p.y) * 16 - p.z / PX
            x0, y0, x1, y1 = min(x0, x), min(y0, y), max(x1, x), max(y1, y)
        ev.to_mesh_clear()
    return x0 - margin, y0 - margin, x1 + margin, y1 + margin


def render(set_name, name, w, d, height, outline=2.2, extra=None, square=0):
    """Render everything modelled since reset() as public/floor/<set>/<name>.webp, footprint w × d tiles, `height` px tall.
    `extra` goes into the manifest line; objects in a collection called `noink` get no outline.
    `square` px: a picture that size, the model filling it (the menus' icons)."""
    sc = bpy.context.scene
    mid = (w / 2, -d / 2, height * PX * 0.35)
    k = max(w, d, 1.5)
    _light((mid[0] - 1.9 * k, mid[1] - 2.6 * k, 3.4 * k), mid, 105 * k * k, 1.9 * k, (1, 0.94, 0.85))
    _light((mid[0] + 3.4 * k, mid[1] - 0.6 * k, 1.8 * k), mid, 26 * k * k, 2.2 * k, (0.75, 0.8, 1))
    _light((mid[0], mid[1] + 3 * k, 3 * k), mid, 34 * k * k, 2 * k, (1, 0.85, 0.95))
    width = (w + d) * 32 + MARGIN * 2
    tall = (w + d) * 16 + height + MARGIN * 2
    ox, oy = d * 32 + MARGIN, height + MARGIN
    if square:
        x0, y0, x1, y1 = bounds(1.2)
        width = tall = max(x1 - x0, y1 - y0)
        ox, oy = width / 2 - (x0 + x1) / 2, tall / 2 - (y0 + y1) / 2
    cam = bpy.data.cameras.new('cam')
    cam.type = 'ORTHO'
    cam.sensor_fit = 'HORIZONTAL'
    cam.ortho_scale = width / 45.2548
    co = bpy.data.objects.new('cam', cam)
    sc.collection.objects.link(co)
    sc.camera = co
    co.rotation_euler = (math.radians(60), 0, math.radians(45))
    rot = co.rotation_euler.to_matrix()
    right, up, back = rot @ Vector((1, 0, 0)), rot @ Vector((0, 1, 0)), rot @ Vector((0, 0, 1))
    co.location = right * ((width / 2 - ox) / 45.2548) + up * ((oy - tall / 2) / 45.2548) + back * 40
    cam.clip_end = 200
    sc.render.resolution_x = square or round(width * RES)
    sc.render.resolution_y = square or round(tall * RES)
    if outline:
        ink(outline * square / width / RES if square else outline)
    if square:
        width, tall, ox, oy = (round(v, 1) for v in (width, tall, ox, oy))
    save(set_name, name, width, tall, ox, oy, extra)


def ink(outline):
    """The plum outline round every silhouette (freestyle); objects in a collection called `noink` go without."""
    sc = bpy.context.scene
    sc.render.use_freestyle = True
    sc.render.line_thickness_mode = 'ABSOLUTE'
    vl = bpy.context.view_layer
    vl.use_freestyle = True
    fs = vl.freestyle_settings
    fs.crease_angle = math.radians(120)
    ls = fs.linesets[0] if len(fs.linesets) else fs.linesets.new('ink')
    ls.select_silhouette = True
    ls.select_border = True
    ls.select_crease = False
    ls.select_external_contour = True
    plain = bpy.data.collections.get('noink')
    if plain:
        ls.select_by_collection = True
        ls.collection = plain
        ls.collection_negation = 'EXCLUSIVE'
    if not ls.linestyle:
        ls.linestyle = bpy.data.linestyles.new('ink')
    ls.linestyle.color = linear(INK)[:3]
    ls.linestyle.thickness = outline * RES / 2


def save(set_name, name, width, tall, ox, oy, extra=None):
    """Render what the camera sees to public/floor/<set>/<name>.webp and note it in the manifest."""
    sc = bpy.context.scene
    folder = os.path.join(ROOT, 'public', 'floor', set_name)
    os.makedirs(folder, exist_ok=True)
    path = os.path.join(folder, f'{name}.webp')
    sc.render.image_settings.file_format = 'WEBP'
    sc.render.image_settings.color_mode = 'RGBA'
    sc.render.image_settings.quality = 88
    sc.render.use_file_extension = False
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    _manifest(set_name, name, {
        'w': width, 'h': tall, 'ox': ox, 'oy': oy,
        'v': hashlib.sha1(open(path, 'rb').read()).hexdigest()[:8],
        **(extra or {})
    })
    print(f'[art] {set_name}/{name} {os.path.getsize(path) // 1024} KB')


def _manifest(set_name, name, entry):
    path = os.path.join(ROOT, 'app', 'utils', 'floor', 'art', 'sprites', f'{set_name}.json')
    os.makedirs(os.path.dirname(path), exist_ok=True)
    import fcntl
    with open(path, 'a+') as f:
        fcntl.flock(f, fcntl.LOCK_EX)
        f.seek(0)
        text = f.read()
        data = json.loads(text) if text.strip() else {}
        data[name] = entry
        f.seek(0)
        f.truncate()
        f.write(json.dumps(dict(sorted(data.items())), indent=4) + '\n')
