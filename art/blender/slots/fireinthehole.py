"""
Fire in the Hole: the mine, the gems, the dynamite and Cinder the canary, modelled in code.

    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P art/blender/slots/fireinthehole.py -- <job…>

Jobs: `sym[:ruby,…]`, `rock[:a,…]`, `bits`, `act[:body,…]`, `frame`, `cave[:mine-wide,…]`, `letters[:logo,…]`, `glyphs`, `people`,
`ui` (the console's parts), `cover` (the lobby's, straight to public/images/games) and `pack` (sheets, atlas and WebP; run it last). PNGs go to $FITH_TMP (default
/tmp/fireinthehole), finished art to public/slots/fireinthehole and app/utils/slots/fireinthehole-atlas.json. Add `quick`
for a fast, noisy preview.

One style: stones are faceted and painted by where they look, living things are smooth, the light always comes from the upper
left. Eyes, fuses and explosions are drawn by the client.

Front view: x right, z up, the camera looks along +y. A cell of the shaft is 1 × 0.92 units, x = 0 is the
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

# ---------------------------------------------------------------- one style: stones are faceted, living things are round


#: Where the light comes from in every picture: the upper left, in front.
SUN = Vector((-0.5, -0.62, 0.62)).normalized()


def studio(k=1.0, at=(0, 0, 0)):
    """The rig every sprite shares: a soft window from the upper left, a quiet fill, a cool rim that lifts it off the cave."""
    x, y, z = at
    aim = (x, y, z)
    light((x - 3.0, y - 4.6, z + 4.2), aim, 330 * k, 2.6, (1, .97, .92))
    light((x - 1.6, y - 5.4, z + 3.4), aim, 40 * k, .6)
    light((x + 1, y - 8, z + .4), aim, 200 * k, 8, (1, .96, .95))
    light((x + 4.4, y + .6, z + 1.0), aim, 60 * k, 1.4, (.8, .88, 1), 4)
    light((x, y - 3.2, z - 4.2), aim, 60 * k, 4, (.86, .8, 1))


def shade(color, k):
    """`color` with more light on it (k > 0, towards white) or less (k < 0, deeper and a little richer)."""
    r, g, b = (int(color[i:i + 2], 16) / 255 for i in (1, 3, 5))
    if k >= 0:
        r, g, b = (v + (1 - v) * k for v in (r, g, b))
    else:
        r, g, b = (v * (1 + k) ** p for v, p in zip((r, g, b), sorted_powers(r, g, b)))
    return '#' + ''.join(f'{round(max(0, min(1, v)) * 255):02x}' for v in (r, g, b))


def sorted_powers(*rgb):
    top = max(rgb)
    return [0.85 if v == top else 1.12 for v in rgb]


def facets(verts, faces, color, make, bevel=0.05, light_up=0.34, light_down=0.42, segments=4, **place):
    """A cut stone: every face painted by where it looks, so the planes read at any size; `make` turns a colour into a material."""
    o = mesh(verts, faces, None)
    me = o.data
    slots = {}
    for p in me.polygons:
        d = p.normal.dot(SUN)
        k = (d - .62) * 1.5
        k = max(-1, min(1, k))
        tone = shade(color, k * light_up if k > 0 else k * light_down)
        if tone not in slots:
            slots[tone] = len(me.materials)
            me.materials.append(make(tone))
        p.material_index = slots[tone]
    b = o.modifiers.new('b', 'BEVEL')
    b.width, b.segments, b.limit_method, b.angle_limit = bevel, segments, 'ANGLE', math.radians(12)
    n = o.modifiers.new('n', 'WEIGHTED_NORMAL')
    n.keep_sharp = True
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    for key, value in place.items():
        setattr(o, {'at': 'location', 'rot': 'rotation_euler'}[key], value)
    return o


def stone(outline, inner, front, back=.34, waist=.82):
    """Outline and table (same number of corners) → the vertices and faces of a stone seen from the front."""
    n = len(outline)
    cx, cz = sum(p[0] for p in outline) / n, sum(p[1] for p in outline) / n
    v = [(x, -front, z) for x, z in inner] + [(x, 0, z) for x, z in outline] + [(cx + (x - cx) * waist, back, cz + (z - cz) * waist) for x, z in outline]
    f = [tuple(range(n)), tuple(range(3 * n - 1, 2 * n - 1, -1))]
    for a in (0, n):
        f += [(a + i, a + (i + 1) % n, a + n + (i + 1) % n, a + n + i) for i in range(n)]
    return v, f


def toy(c): return mat(c, .3, coat=.8, emit=.16)
def slate(c): return mat(c, .62, emit=.05)
def skin(c): return mat(c, .42, coat=.35, sheen=.25, emit=.05)
def shiny(c): return mat(c, .24, coat=.9, emit=.04)
def coin_gold(c='#ffd02e'): return mat(c, .3, .15, coat=.9, emit=.14, glow='#ffa812')
def cord(): return mat('#f3dcae', .8, emit=.05)


def ramp_mat(stops, z0, z1, rough=.28, coat=.8, emit=.12, axis=2):
    """A clean gradient along the object's own height."""
    key = ('ramp', tuple(stops), z0, z1, rough, coat, emit, axis)
    if key in _mats:
        return _mats[key]
    m = bpy.data.materials.new('ramp')
    m.use_nodes = True
    nt = m.node_tree
    b = principled(m)
    b.inputs['Roughness'].default_value, b.inputs['Coat Weight'].default_value = rough, coat
    b.inputs['Coat Roughness'].default_value = .08
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(nt.nodes.new('ShaderNodeTexCoord').outputs['Object'], sep.inputs[0])
    rng = nt.nodes.new('ShaderNodeMapRange')
    rng.inputs['From Min'].default_value, rng.inputs['From Max'].default_value = z0, z1
    nt.links.new(sep.outputs[axis], rng.inputs['Value'])
    r = nt.nodes.new('ShaderNodeValToRGB')
    e = r.color_ramp.elements
    e[0].position, e[0].color = stops[0][0], lin(stops[0][1])
    e[1].position, e[1].color = stops[-1][0], lin(stops[-1][1])
    for at, c in stops[1:-1]:
        e.new(at).color = lin(c)
    nt.links.new(rng.outputs[0], r.inputs[0])
    nt.links.new(r.outputs[0], b.inputs['Base Color'])
    nt.links.new(r.outputs[0], b.inputs['Emission Color'])
    b.inputs['Emission Strength'].default_value = emit
    _mats[key] = m
    return m


# ---------------------------------------------------------------- the gems and everything else that lands

GEMS = {'quartz': '#35cfe6', 'amethyst': '#a045f0', 'sapphire': '#2c6bff', 'emerald': '#16c25c', 'ruby': '#f0207a'}
#: Units a sprite's square is wide, and its px.
SYM_W, SYM_PX = 2.44, 340

#: The stroke of light on every table, from its lower left to its upper right end.
GLINT = {'quartz': ((-.115, .1), (-.115, .42)), 'amethyst': ((-.3, -.18), (-.1, .2)), 'sapphire': ((-.4, .1), (-.22, .4)), 'emerald': ((-.31, .02), (-.31, .4)), 'ruby': ((-.46, .16), (-.3, .39))}


def gem(name):
    c = GEMS[name]
    if name == 'ruby':
        out = [(-.6, .74), (.6, .74), (1.04, .22), (0, -.96), (-1.04, .22)]
        inn = [(-.4, .5), (.4, .5), (.62, .16), (0, -.52), (-.62, .16)]
    elif name == 'emerald':
        a, b, k = .76, .94, .3
        out = [(-a + k, b), (a - k, b), (a, b - k), (a, -b + k), (a - k, -b), (-a + k, -b), (-a, -b + k), (-a, b - k)]
        inn = [(x * .56, z * .62) for x, z in out]
    elif name == 'sapphire':
        out = [(.98 * math.sin(i * math.pi / 3 + math.pi / 6), .98 * math.cos(i * math.pi / 3 + math.pi / 6)) for i in range(6)]
        out = [(x, z * 1.02) for x, z in out]
        inn = [(x * .55, z * .55) for x, z in out]
    elif name == 'amethyst':
        out = [(-.2, .9), (.2, .9), (1.0, -.52), (.8, -.84), (-.8, -.84), (-1.0, -.52)]
        inn = [(-.09, .4), (.09, .4), (.5, -.36), (.42, -.48), (-.42, -.48), (-.5, -.36)]
    else:
        out = [(0, 1.06), (.52, .54), (.52, -.54), (0, -1.06), (-.52, -.54), (-.52, .54)]
        inn = [(0, .74), (.2, .42), (.2, -.42), (0, -.74), (-.2, -.42), (-.2, .42)]
    o = facets(*stone(out, inn, .34), c, toy, .055, .3, .46)
    # Its glint: one long and one short stroke along the upper left edge of the table.
    glint = mat('#ffffff', .3, emit=.5)
    (x0, z0), (x1, z1) = GLINT[name]
    d = Vector((x1 - x0, z1 - z0))
    at = lambda t: (x0 + d.x * t, -.352, z0 + d.y * t)
    strokes = [tube([at(0), at(.62)], .042, glint), tube([at(.86), at(.94)], .042, glint)]
    for s in strokes:
        s.scale = (1, .2, 1)
        s.location.y = -.352 * .8
    return group([o, *strokes], rot=(0, .34 if name == 'quartz' else 0, 0))


FUSE_AT = (.0, .8)


def sym_dynamite():
    """Three sticks and a strap that says so: nothing else here is red, has corners like this or carries a word. Room for a
    face over the strap; the fuse is drawn live."""
    red, wrap = shiny('#f0201c'), shiny('#c01018')
    for x, y, top in ((-.68, .1, .72), (.68, .1, .72), (0, -.12, .86)):
        lathe([(0, -1.02), (.3, -1.02), (.37, -.95), (.37, top - .07), (.3, top), (0, top)], red, 96, .03, at=(x, y, 0))
        lathe([(0, top - .02), (.22, top - .02), (.2, top + .05), (0, top + .05)], cord(), 64, .02, at=(x, y, 0))
    box((2.2, .98, .62), mat('#2a1a4e', .4, coat=.5), .1, at=(0, 0, -.55))
    text('TNT', mat('#ffd42e', .35, coat=.4, emit=.35, glow='#ffc21e'), size=.66, depth=.02, bevel=.014, at=(0, -.52, -.56), space=1.12)


def sym_lantern():
    """Glass, two caps and a flame: it lives through every blast."""
    metal = shiny('#8a5a2c')
    for z, r in ((-.78, .66), (.5, .56)):
        lathe([(0, z - .11), (r, z - .11), (r + .05, z), (r - .04, z + .11), (0, z + .11)], metal, 96, .03)
    lathe([(0, .56), (.32, .56), (.26, .76), (0, .8)], metal, 96, .03)
    lathe(curve([(.46, -.72), (.6, -.45), (.62, -.12), (.52, .28), (.42, .44)]), mat('#ffcf52', .12, coat=1, emit=.95, glow='#ffb21e'), 96, .01)
    lathe(curve([(0, -.34), (.24, -.3), (.36, -.1), (.3, .12), (.12, .38), (0, .56)], 8), mat('#fff6d0', .5, emit=1.0, glow='#fff0b4'), 64, .01, at=(0, -.5, -.26), size=(1, .25, 1))
    # The one who has seen it all: two shut eyes and a small smile.
    for x, z, r in ((-.2, -.02, .11), (.2, -.02, .11), (0, -.2, .11)):
        tube([(x + r * math.cos(a), -.66, z + r * .8 * math.sin(a)) for a in np.linspace(math.pi * 1.1, math.pi * 1.9, 9)], .032, mat('#7a3c12', .7))
    tube([(-.5, 0, .52), (-.52, 0, .98), (0, 0, 1.12), (.52, 0, .98), (.5, 0, .52)], .055, metal)


def sym_coin():
    face = (math.pi / 2, 0, 0)
    lathe([(0, -.16), (.92, -.16), (1.0, -.08), (1.0, .08), (.94, .17), (.84, .17), (.78, .08), (0, .08)], coin_gold(), 128, .03, rot=face)
    lathe([(0, .0), (.77, .0), (.77, .1), (0, .1)], coin_gold('#f59a14'), 128, .005, rot=face)


def sym_pickaxe():
    p = [tube([(0, 0, -1.08), (0, 0, -.3), (0, 0, .4), (0, 0, .92)], .125, mat('#c98042', .5, coat=.4), [1.15, .95, .95, 1.05])]
    head = tube([(-1.04, 0, .02), (-.62, 0, .46), (0, 0, .62), (.62, 0, .46), (1.04, 0, .02)], .2, mat('#b9c6e6', .3, .25, coat=.8), [.08, .85, 1.15, .85, .08])
    p += [head, box((.42, .5, .42), shiny('#ee2b2b'), .09, at=(0, 0, .6))]
    group(p, (.02, 0, .04), (0, .6, 0), .98)


def sym_double():
    """A blasting cap: a gold star round a ×2."""
    pts = [((1.08 if i % 2 == 0 else .78) * math.sin(i * math.pi / 8), (1.08 if i % 2 == 0 else .78) * math.cos(i * math.pi / 8)) for i in range(16)]
    facets(*stone(pts, [(x * .72, z * .72) for x, z in pts], .2, .2), '#35cfe6', toy, .03)
    text('×2', mat('#fff6dc', .3, emit=.35, glow='#fff0c8'), size=1.05, depth=.08, bevel=.02, at=(0, -.4, -.02))
    text('×2', mat('#123a6b', .5), size=1.05, depth=.05, bevel=.02, at=(0, -.31, -.02), offset=.06)


def sym_cart():
    """A tub on two wheels with a heap of gold; its side is empty for a number."""
    tub = [(-1.02, .3), (1.02, .3), (.78, -.62), (-.78, -.62)]
    o = facets(*stone(tub, [(x * .88, z * .84 - .02) for x, z in tub], .3, .5, .96), '#7d6fd0', lambda c: mat(c, .4, coat=.5, emit=.05), .06)
    box((2.2, .9, .16), shiny('#ffb52e'), .06, at=(0, .06, .33))
    for x in (-.48, .48):
        cylinder(.27, .2, mat('#3c3566', .4, coat=.5), .05, rot=(math.pi / 2, 0, 0), at=(x, -.3, -.78))
        cylinder(.1, .24, shiny('#ffb52e'), .03, rot=(math.pi / 2, 0, 0), at=(x, -.34, -.78))
    rng = random.Random(4)
    for i in range(24):
        x = -.82 + 1.64 * (i % 8) / 7
        h = .42 + .34 * math.cos(x * 1.6) * (i // 8) / 2
        cylinder(.24, .08, coin_gold(), .02, rot=(rng.uniform(.7, 1.5), rng.uniform(-.6, .6), 0), at=(x, .1 + .12 * (i // 8), h))


SYMBOLS = (*GEMS, 'dynamite', 'lantern', 'coin', 'pickaxe', 'double', 'cart')


def sym(which):
    for name in SYMBOLS:
        if which and name not in which:
            continue
        reset(110)
        studio()
        gem(name) if name in GEMS else globals()[f'sym_{name}']()
        camera(SYM_W, dist=16)
        shoot(f'sym-{name}', SYM_PX, SYM_PX)


# ---------------------------------------------------------------- the closed rows: boulders that fill whole cells

#: The boulders of the mine, and the cool ones of the Glitterdeep.
ROCK = {'rock': '#7f78c2', 'cool': '#4a8ba3'}
ROCK_PX = 230
#: Name → cells wide, a seed for its shape, what is on it.
BOULDERS = {'a': (1, 3, None), 'b': (1, 8, None), 'c': (1, 12, 'crack'), 'gold': (1, 21, 'coin'), 'gold2': (1, 26, 'coin'), 'wide': (2, 5, None), 'crack': (2, 9, 'crack'), 'hole': (2, 14, 'hole'), 'vein': (2, 17, 'vein'), 'vein2': (2, 33, 'vein')}


def hull(points):
    bm = bmesh.new()
    for p in points:
        bm.verts.new(p)
    bmesh.ops.convex_hull(bm, input=bm.verts)
    bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(9), verts=bm.verts, edges=bm.edges)
    bm.verts.index_update()
    v, f = [tuple(q.co) for q in bm.verts], [tuple(q.index for q in face.verts) for face in bm.faces]
    bm.free()
    return v, f


def lump(w, seed, front=.32):
    """A boulder that fills `w` cells: a knocked-about outline, a few big planes in front."""
    rng = random.Random(seed)
    hx, hz = w / 2 - .018, CH / 2 - .018
    n = 9 if w == 1 else 12
    pts = []
    for i in range(n):
        a = 2 * math.pi * (i + rng.uniform(-.24, .24)) / n + .2
        c, t = math.cos(a), math.sin(a)
        k = 5.0
        r = (abs(c) ** k + abs(t) ** k) ** (-1 / k)
        x, z = c * r * hx * rng.uniform(.95, 1.02), t * r * hz * rng.uniform(.95, 1.02)
        pts.append((max(-hx, min(hx, x)), max(-hz, min(hz, z))))
    v = [(x, 0, z) for x, z in pts] + [(x * .94, .3, z * .94) for x, z in pts]
    m = 5 if w == 1 else 7
    for i in range(m):
        a = 2 * math.pi * (i + rng.uniform(-.2, .2)) / m + .7
        v.append((math.cos(a) * hx * (.5 if w == 1 else .68) - .03, -front * rng.uniform(.9, 1.02), math.sin(a) * hz * .52 + .06))
    return hull(v)


def split(points, width, m, y, taper=True):
    """A crack: a jagged band that thins out at its ends."""
    n = len(points)
    left, right = [], []
    for i, (x, z) in enumerate(points):
        a, b = points[max(0, i - 1)], points[min(n - 1, i + 1)]
        dx, dz = b[0] - a[0], b[1] - a[1]
        d = math.hypot(dx, dz)
        w = width * (math.sin(math.pi * (i + .15) / (n - .7)) if taper else 1)
        left.append((x - dz / d * w, z + dx / d * w))
        right.append((x + dz / d * w, z - dx / d * w))
    ring_ = left + right[::-1]
    return mesh([(x, y, z) for x, z in ring_], [(i, i + 1, 2 * n - 2 - i, 2 * n - 1 - i) for i in range(n - 1)], m)


def nugget(x, z, r, y, seed=0):
    rng = random.Random(seed)
    out = [(r * math.sin(i * math.tau / 6 + .3) * rng.uniform(.85, 1.1), r * math.cos(i * math.tau / 6 + .3) * rng.uniform(.85, 1.1)) for i in range(6)]
    return facets(*stone(out, [(a * .5 - r * .08, b * .5 + r * .1) for a, b in out], r * .5, .02), '#ffc424', coin_gold, r * .1, .4, .4, at=(x, y, z))


def boulder(name, tone):
    w, seed, extra = BOULDERS[name]
    facets(*lump(w, seed), tone, slate, .05, .34, .36)
    dark = mat('#2b2459', .9)
    y = -.36
    if extra == 'crack':
        x = .1 if w == 1 else .36
        split([(x + a, b) for a, b in ((-.06, .4), (.05, .24), (-.05, .1), (.06, -.04), (0, -.2), (.05, -.32))], .032, dark, y)
        split([(x + a, b) for a, b in ((-.03, .09), (-.16, .04), (-.24, -.08), (-.34, -.1))], .022, dark, y)
        if w == 2:
            split([(-.62, .3), (-.56, .16), (-.66, .06), (-.6, -.06)], .024, dark, y)
    elif extra == 'coin':
        split([(-.3, .3), (-.16, .16), (-.06, .06), (.08, -.02), (.16, -.16), (.3, -.24)], .075, dark, y)
        disc = lathe([(0, -.05), (.2, -.05), (.235, -.02), (.235, .03), (.21, .06), (.18, .06), (.16, .03), (0, .03)], coin_gold(), 96, .012, rot=(math.pi / 2, 0, 0))
        core = cylinder(.155, .03, coin_gold('#ffa91a'), .004, rot=(math.pi / 2, 0, 0), at=(0, -.025, 0))
        group([disc, core], (0, y - .06, .02), (.12, 0, -.3))
    elif extra == 'vein':
        line, gold = (([(-.72, .26), (-.5, .08), (-.3, .14), (-.08, -.02), (.16, .08), (.4, -.1), (.7, -.04)], ((-.5, .1, .1), (-.27, .1, .075), (-.05, .01, .125), (.2, .03, .085), (.42, -.07, .11))) if name == 'vein'
                      else ([(-.66, -.2), (-.42, -.02), (-.2, -.1), (.04, .12), (.3, .02), (.5, .2), (.7, .22)], ((-.42, -.05, .12), (-.17, -.05, .08), (.06, .08, .1), (.29, .05, .13), (.5, .17, .08))))
        split(line, .085, dark, y)
        for i, (x, z, r) in enumerate(gold):
            nugget(x, z, r, y - .01, i)
    elif extra == 'hole':
        # A burrow: a dark oval with a lit lower lip. Somebody lives here; the eyes are drawn live.
        cylinder(1, .012, mat(shade(tone, .35), .6, emit=.05), .002, 96, rot=(math.pi / 2, 0, 0), at=(0, y, .005), size=(.44, .31, 1))
        cylinder(1, .016, mat('#1b1443', 1), .002, 96, rot=(math.pi / 2, 0, 0), at=(0, y - .004, .025), size=(.415, .285, 1))


def rock(which):
    for name, (w, *_rest) in BOULDERS.items():
        if which and name not in which:
            continue
        for place, tone in ROCK.items():
            reset(90)
            studio()
            boulder(name, tone)
            camera(w, CH, 40)
            shoot(f'{place}-{name}', round(w * ROCK_PX), round(CH * ROCK_PX))


def bits(_):
    """What flies when something goes: chips of stone and slivers of gem, pale enough to be tinted."""
    shapes = ([(-.5, .7), (.6, .5), (.9, -.3), (.1, -.8), (-.8, -.4)], [(-.7, .3), (.1, .8), (.8, .2), (.5, -.7), (-.5, -.6)], [(-.3, .9), (.7, .2), (.4, -.8), (-.7, -.3)])
    for i, s in enumerate(shapes):
        reset(64)
        studio()
        facets(*stone(s, [(x * .5 - .06, z * .5 + .08) for x, z in s], .4), '#d9d4f2', slate, .06, .5, .42)
        camera(2.2)
        shoot(f'bit-{i}', 120, 120)
    slivers = ([(0, .95), (.3, -.1), (0, -.95), (-.3, .1)], [(-.1, .8), (.4, .1), (.1, -.7), (-.4, -.2)], [(-.5, .4), (.5, .5), (.1, -.6)])
    for i, s in enumerate(slivers):
        reset(64)
        studio()
        facets(*stone(s, [(x * .45, z * .45 + .04) for x, z in s], .3), '#dcdcdc', toy, .05, .8, .4)
        camera(2.2)
        shoot(f'shard-{i}', 100, 100)


# ---------------------------------------------------------------- Cinder, the canary: a puppet in parts

#: Px a unit of everything that belongs to her act.
ACT_PX = 220
YELLOW, BELLY, BEAK = '#ffc51e', '#ffeb9c', '#ff7a1c'


def fluff(soot): return skin('#40384f' if soot else YELLOW)


def cinder_body(soot=False):
    """An egg with a bib, a tail and a tuft; a blast blows her feathers out."""
    lathe(curve([(0, -.98), (.42, -.95), (.8, -.74), (.98, -.36), (.96, .05), (.84, .42), (.66, .74), (.4, .94), (.15, 1.0), (0, 1.0)], 8), fluff(soot), 128)
    ball(.8, skin('#6a5f7d' if soot else BELLY), 96, at=(-.1, -.32, -.36), size=(.92, .88, .82))
    for i, a in enumerate((-.3, .02, .34)):
        ball(.32, skin('#332c40' if soot else ('#f2a90e' if i == 1 else YELLOW)), 32, at=(1.0 + (.06 if i == 1 else 0), .4, -.42 + a * .7), rot=(0, -a - .15, 0), size=(1.2, .4, .42))
    if soot:
        # Every feather on end.
        for i in range(17):
            a = math.radians(-32 + 244 * i / 16)
            x, z = math.cos(a), math.sin(a)
            o = lathe([(.17, -.1), (.12, .1), (0, .42 if i % 2 else .3)], fluff(True), 32, .01, at=(x * (.93 if z < .3 else .93 - .26 * (z - .3)), .1, z * .92 - .04))
            o.rotation_euler = (0, math.pi / 2 - a, 0)


def part(name, w, h, build, center=(0, 0), px=ACT_PX):
    reset(110)
    studio()
    build()
    camera(w, h, 22, center)
    shoot(name, round(w * px), round(h * px))


def wing(soot=False):
    """Her left wing hangs from the origin; the other one is its mirror image."""
    c = '#40384f' if soot else YELLOW
    ball(.36, skin(c), 64, at=(-.05, 0, -.36), size=(.74, .42, 1.25))
    for k, (x, z) in enumerate(((-.19, -.64), (-.04, -.74), (.11, -.66))):
        ball(.15, skin('#332c40' if soot else '#f2a90e'), 32, at=(x, -.03, z), size=(.62, .5, 1.1))


def beak(gape):
    """It points at the board, on the left."""
    horn = shiny(BEAK)
    parts = []
    for k in (1, -1):
        jaw = lathe(curve([(0, 0), (.3, .0), (.29, .14), (.19, .38), (.06, .6), (0, .63)], 7), horn, 64, .02, size=(1, .62 if k > 0 else .4, 1 if k > 0 else .84))
        jaw.rotation_euler = (math.pi / 2 + k * (.04 - gape * (.42 if k > 0 else .75)), 0, 0)
        jaw.location = (0, 0, k * (.07 + gape * .1))
        parts.append(jaw)
    if gape:
        parts.append(ball(.24, mat('#8e1430', .4), 32, at=(0, -.1, -.03), size=(.95, .9, .35 + gape * .7)))
    group(parts, (.2, 0, 0), (0, 0, -.95))


def helmet():
    """A size too big. The origin is the middle of its brim."""
    red = shiny('#ee2b2b')
    lathe(curve([(0, .82), (.3, .8), (.62, .66), (.84, .36), (.9, .06)], 8), red, 128)
    lathe([(.86, .1), (1.12, .03), (1.16, -.03), (1.1, -.07), (.8, -.03)], shiny('#c71a28'), 128, .03, size=(1, 1, 1))
    box((.2, 1.2, .16), red, .07, at=(0, -.1, .78), rot=(0, 0, 0))
    cylinder(.27, .2, shiny('#ffb52e'), .05, 64, rot=(math.pi / 2 + .1, 0, 0), at=(-.12, -.92, .34))
    ball(.2, mat('#fffbe0', .2, coat=1, emit=1.0, glow='#fff0b0'), 48, at=(-.12, -1.02, .35), size=(1, .4, 1))


def feet():
    horn = shiny(BEAK)
    for x in (-.36, .3):
        tube([(x, 0, .3), (x, 0, .12), (x, -.04, .02)], .07, horn)
        for a in (-.15, 0, .15):
            # Round the front of the handle: she holds on.
            ball(.1, horn, 32, at=(x + a, -.2, -.02 + abs(a) * .2), size=(.82, 1, 1.45), rot=(0, -a * 1.6, 0))


def timber(tone='#c0783a', dark='#9c5a28'): return mat(tone, .5, tint=dark, tint_scale=1.6, coat=.25, stretch=(.1, 1, 1))
def staves(tone='#c0783a', dark='#a15e2a'): return mat(tone, .5, tint=dark, tint_scale=1.6, coat=.25, stretch=(1, 1, .1))
def band_iron(): return mat('#4a4468', .38, .3, coat=.5)


def detonator():
    """The box under it all; its lid is where the plunger goes in."""
    box((2.1, 1.1, 1.12), shiny('#d9232c'), .12, at=(0, 0, -.62))
    for z in (-.08, -1.16):
        box((2.26, 1.24, .22), timber(), .08, at=(0, 0, z))
    text('BOOM', mat('#fff0cf', .4, emit=.12), size=.62, depth=.02, bevel=.012, at=(0, -.57, -.63), space=1.04)
    cylinder(.26, .14, shiny('#ffb52e'), .04, at=(0, -.1, .07))


def plunger():
    cylinder(.085, 1.7, mat('#b9c6e6', .28, .4, coat=.6), .03, at=(0, 0, -.85))
    lathe(curve([(0, -.86), (.12, -.84), (.16, -.72), (.14, -.3), (.14, .3), (.16, .72), (.12, .84), (0, .86)], 6), staves(), 64, rot=(0, math.pi / 2, 0))


def keg():
    """The powder keg: the multiplier is painted on its plate."""
    n = 14
    m = staves()
    prof = curve([(.86, -1.05), (1.02, -.6), (1.08, 0), (1.02, .6), (.86, 1.05)], 8)
    for i in range(n):
        a0, a1 = (2 * math.pi * (i + k) / n for k in (.02, .98))
        v, f = [], []
        steps = 5
        for r, z in prof:
            for j in range(steps + 1):
                a = a0 + (a1 - a0) * j / steps
                bulge = r + .03 * math.sin(math.pi * j / steps)
                v.append((bulge * math.cos(a), bulge * math.sin(a), z))
        w = steps + 1
        for k in range(len(prof) - 1):
            f += [(k * w + j, k * w + j + 1, (k + 1) * w + j + 1, (k + 1) * w + j) for j in range(steps)]
        mesh(v, f, m, smooth=True)
    lathe([(0, 1.0), (.84, 1.0), (.88, 1.06), (.8, 1.1), (0, 1.02)], mat('#8f5024', .55), 96, .02)
    lathe([(0, -1.04), (.84, -1.04), (.84, 1.0), (0, 1.0)], mat('#6d3a1a', .8), 64, .01)
    for z, r in ((-.72, 1.025), (.72, 1.025)):
        lathe([(r - .03, z - .13), (r + .045, z - .12), (r + .045, z + .12), (r - .03, z + .13)], band_iron(), 128, .02)
    cylinder(.2, .16, cord(), .05, at=(0, -.2, 1.12))


def chest():
    """The vault: a fat chest that can't close any more."""
    wood_ = timber('#b56c33', '#955325')
    back = [(-1.42, 0)] + [(1.42 * math.cos(a), .45 + .8 * math.sin(a)) for a in np.linspace(math.pi, 0, 24)] + [(1.42, 0)]
    v = [(x, y, z) for y in (.5, 1.0) for x, z in back]
    k = len(back)
    mesh(v, [tuple(range(k)), tuple(range(2 * k - 1, k - 1, -1))] + [(i, (i + 1) % k, (i + 1) % k + k, i + k) for i in range(k)], mat('#7c4420', .6), bevel=.05, at=(0, 0, .0))
    tube([(x, .5, z) for x, z in back], .11, coin_gold('#ffb52e'))
    rng = random.Random(11)
    for i in range(60):
        x = rng.uniform(-1.15, 1.15)
        top = .5 * math.cos(x * 1.1)
        y = rng.uniform(-.35, .4)
        lathe([(0, -.05), (.25, -.05), (.28, 0), (.25, .05), (0, .05)], coin_gold(), 40, .015, at=(x, y, top * (.6 + .4 * (y + .4)) + .02), rot=(rng.uniform(.5, 1.7), rng.uniform(-.7, .7), 0))
    ball(1, coin_gold('#f39a14'), 48, at=(0, 0, .0), size=(1.25, .45, .42))
    box((2.9, 1.1, 1.3), wood_, .1, at=(0, 0, -.65))
    for x in (-1.3, 1.3):
        box((.3, 1.16, 1.1), coin_gold('#ffb52e'), .06, at=(x, 0, -.65))
    for z in (-.08, -1.24):
        box((2.98, 1.2, .18), coin_gold('#ffb52e'), .06, at=(0, 0, z))


ACT = {
    'body': (3.0, 2.6, lambda: cinder_body(), (0, 0)), 'body-soot': (3.0, 2.6, lambda: cinder_body(True), (0, 0)),
    'wing': (1.0, 1.4, lambda: wing(), (0, -.4)), 'wing-soot': (1.0, 1.4, lambda: wing(True), (0, -.4)),
    'beak': (.9, .9, lambda: beak(0), (0, 0)), 'beak-talk': (.9, 1.2, lambda: beak(.45), (0, 0)), 'beak-wide': (.9, 1.4, lambda: beak(1), (0, 0)),
    'helmet': (2.6, 1.3, helmet, (0, .4)), 'feet': (1.4, .8, feet, (0, .1)),
    'box': (2.5, 1.6, detonator, (0, -.5)), 'plunger': (2.0, 2.1, plunger, (0, -.75)),
    'keg': (2.5, 2.5, keg, (0, 0)), 'chest': (3.3, 2.8, chest, (0, -.05))
}


def act(which):
    for name, (w, h, build, center) in ACT.items():
        if not which or name in which:
            part(name, w, h, build, center)


# ---------------------------------------------------------------- the frame and the caves

#: The frame's window, units: the shaft and what stands round it. The scene code draws it at the same spot.
FRAME = dict(w=7.2, h=7.9, cx=0, cz=-3.05, px=190)
POST = .5


def frame(_):
    """Two posts, a lintel and a sill that carries the message: one clean joint in every corner."""
    reset(110)
    light((-9, -14, 9), (0, 0, -2.8), 3000, 6, (1, .97, .92))
    light((0, -20, -2), (0, 0, -2.8), 1300, 14, (1, .97, .95))
    up, side = timber(), staves()
    half = SHAFT_W / 2
    x = half + POST / 2
    for s in (-1, 1):
        box((POST, .6, SHAFT_H + 1.45), side, .11, at=(s * x, .05, -SHAFT_H / 2 - .5))
    box((SHAFT_W + 2 * POST + .24, .8, POST), up, .12, at=(0, 0, POST / 2))
    box((SHAFT_W + 2 * POST + .24, .8, POST + .06), up, .12, at=(0, 0, -SHAFT_H - POST / 2 - .03))
    for s in (-1, 1):
        for z in (POST / 2, -SHAFT_H - POST / 2 - .03):
            cylinder(.13, .1, shiny('#ffb52e'), .04, 48, rot=(math.pi / 2, 0, 0), at=(s * x, -.43, z))
    camera(FRAME['w'], FRAME['h'], 60, (FRAME['cx'], FRAME['cz']))
    shoot('frame', round(FRAME['w'] * FRAME['px']), round(FRAME['h'] * FRAME['px']))


CAVES = {
    'mine': dict(far=('#72c4c2', '#56a6b0'), walls=('#478ea0', '#43729a', '#45588f'), gold=False),
    'deep': dict(far=('#2f8f96', '#1c5a74'), walls=('#1f5c70', '#1f4a62', '#213a55'), gold=True)
}
#: As in the client: px per 100 design px, the middle's height and the size of the picture.
CUTS = {'wide': (18.0, 9.4, -2.8, 160), 'tall': (9.0, 14.0, -3.0, 160)}


def cave(which):
    """A tunnel in four calm layers: every wall one colour, one soft edge, a little further into the light."""
    for place, look in CAVES.items():
        for size, (w, h, cz, px) in CUTS.items():
            if which and f'{place}-{size}' not in which:
                continue
            reset(64)
            world((.86, .92, 1), .85)
            light((-9, -24, 9), (0, 6, -2), 4600, 26, (1, .98, .96))
            back = ramp_mat([(0, look['far'][1]), (1, look['far'][0])], -8, 6, .9, 0, .55)
            mesh([(-30, 12, -20), (30, 12, -20), (30, 12, 20), (-30, 12, 20)], [(0, 1, 2, 3)], back)
            tall = size == 'tall'
            for i, tone in enumerate(look['walls']):
                rx = (4.9 + i * 1.75) if not tall else (2.7 + i * .8)
                rz = (3.6 + i * .75) if not tall else (4.0 + i * 1.3)
                mid = -2.75 if not tall else -2.2
                rng = random.Random(31 + i * 5 + tall)
                n = 9
                pts = []
                for k in range(n):
                    a = 2 * math.pi * (k + (i % 2) * .5 + rng.uniform(-.17, .17)) / n + .1
                    c, t = math.cos(a), math.sin(a)
                    r = (abs(c) ** 3 + abs(t) ** 3) ** (-1 / 3) * rng.uniform(.95, 1.05)
                    pts.append((c * rx * r, mid + t * rz * r))
                soft = []
                for k in range(n):
                    a, b, c = (Vector(pts[(k + d) % n]) for d in (-1, 0, 1))
                    p0, p1 = b + (a - b).normalized() * .6, b + (c - b).normalized() * .6
                    soft += [tuple((1 - t) ** 2 * p0 + 2 * t * (1 - t) * b + t * t * p1) for t in (0, .2, .4, .6, .8, 1)]
                cu = bpy.data.curves.new('wall', 'CURVE')
                cu.dimensions, cu.fill_mode = '2D', 'BOTH'
                cu.extrude, cu.bevel_depth, cu.bevel_resolution, cu.resolution_u = .2, .2, 4, 12
                for ring_ in ([(-30, -24), (30, -24), (30, 24), (-30, 24)], soft):
                    s = cu.splines.new('POLY')
                    s.points.add(len(ring_) - 1)
                    for p, (px_, pz_) in zip(s.points, ring_):
                        p.co = (px_, pz_, 0, 1)
                    s.use_cyclic_u = True
                o = bpy.data.objects.new('wall', cu)
                bpy.context.scene.collection.objects.link(o)
                cu.materials.append(mat(tone, .95, emit=.3))
                o.rotation_euler = (math.pi / 2, 0, 0)
                o.location = (0, 9 - i * 1.5, 0)
            if look['gold']:
                # Treasure where the floor should be: big, dim and quiet.
                spots = ((-7.6, -7.2, 2.3), (-5.2, -7.5, 1.5), (7.7, -7.3, 2.4), (5.3, -7.6, 1.5)) if not tall else ((-3.4, -9.2, 1.9), (3.5, -9.4, 2.0))
                for i, (x, z, r) in enumerate(spots):
                    rng = random.Random(i)
                    out = [(r * 1.2 * math.cos(math.tau * (k + rng.uniform(-.2, .2)) / 8), r * math.sin(math.tau * (k + rng.uniform(-.2, .2)) / 8)) for k in range(8)]
                    facets(*stone(out, [(a * .5 - .1, b * .5 + .2) for a, b in out], r * .4, .1), '#b98a35', lambda c: mat(c, .7, emit=.12), .12, .25, .4, at=(x, 2 + i * .1, z))
            cam = camera(w, h, 60, (0, cz))
            shoot(f'{place}-{size}', round(w * px), round(h * px))


# ---------------------------------------------------------------- lettering and the console


def face_mats(style):
    if style == 'fire':
        return ramp_mat([(0, '#ff7a1a'), (.5, '#ffb323'), (1, '#ffe25a')], -.36, .36, .3, .8, .16, 1), mat('#c2202c', .4, coat=.4, emit=.05)
    return ramp_mat([(0, '#ffa51e'), (.5, '#ffd64a'), (1, '#fff3a6')], -.36, .36, .3, .8, .16, 1), mat('#167a8c', .4, coat=.4, emit=.05)


def rim(name, color, radius, drop=0):
    """One even dark line round a finished picture, `radius` px wide, and `drop` px lower: no corner ever spikes."""
    a = pixels(name)
    alpha = a[..., 3]
    wide = np.zeros_like(alpha)
    for r in (radius, radius * .6, radius * .25):
        for i in range(56):
            dx, dy = round(math.cos(i * math.tau / 56) * r), round(math.sin(i * math.tau / 56) * r) + drop
            wide = np.maximum(wide, np.roll(alpha, (dy, dx), (0, 1)))
    tone = np.array([int(color[i:i + 2], 16) / 255 for i in (1, 3, 5)], dtype=np.float32)
    total = alpha + wide * (1 - alpha)
    out = a.copy()
    out[..., :3] = (a[..., :3] * alpha[..., None] + tone * (wide * (1 - alpha))[..., None]) / np.maximum(total, 1e-5)[..., None]
    out[..., 3] = total
    write_png(out, os.path.join(TMP, name + '.png'))


INK = '#2a1a4e'


def letters_line(body, at=(0, 0, 0), size=1.0, style='fire', space=1.04, rot=0.0):
    """Block letters: a lit face and a thick coloured side. `rim` puts the dark line round them."""
    front, side = face_mats(style)
    out = [text(body, front, size=size, depth=.05, bevel=.03, at=(at[0], at[1] - .26 * size, at[2]), rot=(0, rot, 0), space=space),
           text(body, side, size=size, depth=.1, bevel=.045, at=(at[0], at[1] - .04 * size, at[2] - .045 * size), rot=(0, rot, 0), space=space)]
    bpy.context.view_layer.update()
    return out


def letter_light(k=1.0):
    light((-3, -7, 6), (0, 0, 0), 420 * k, 3, (1, .97, .92))
    light((0, -10, 0), (0, 0, 0), 330 * k, 9, (1, .97, .95))


#: What is said, in which colours, and how wide it is (units).
TITLES = {'fire': ('FIRE IN THE HOLE!', 'fire', 9.0), 'boom': ('BOOM!', 'fire', 3.7), 'dig': ('FULL DIG!', 'fire', 5.4), 'deep': ('THE GLITTERDEEP', 'deep', 8.9), 'nice': ('NICE HAUL', 'fire', 5.7), 'huge': ('HUGE HAUL', 'fire', 6.0), 'lode': ('MOTHER LODE', 'fire', 7.3), 'max': ('MAX WIN', 'deep', 4.9)}
#: The logo's window, units; the spark on the fuse and the eyes in the O are drawn live.
LOGO = dict(w=5.3, h=4.3, px=190, hole=(-.42, -1.0))


def logo():
    s = 1.86
    letters_line('F', (-1.68, 0, 1.0), s)
    letters_line('RE', (1.1, 0, 1.0), s)
    # The I is a stick with its fuse up; the client lights it.
    red = shiny('#f0201c')
    stick = [lathe([(0, -.7), (.3, -.7), (.36, -.64), (.36, .58), (.3, .64), (0, .64)], red, 96, .03),
             lathe([(.36, -.22), (.385, -.2), (.385, .2), (.36, .22)], mat('#fff0cf', .5, coat=.3), 96, .01),
             lathe([(0, .6), (.2, .6), (.18, .7), (0, .7)], cord(), 64, .02),
             tube([(0, 0, .66), (0, 0, .84), (.12, 0, .98), (.3, 0, .94), (.36, 0, .82)], .055, cord())]
    group(stick, (-.66, -.12, .98), (0, .05, 0), 1)
    letters_line('H', (-1.72, 0, -1.0), s)
    letters_line('LE', (1.33, 0, -1.0), s)
    # The O is the hole, and somebody is in it.
    at = (-.42, 0, -1.0)
    face, side = face_mats('fire')
    turn = (math.pi / 2, 0, 0)
    size = (1, 1.04, 1)
    lathe([(.5, -.1), (.74, -.1), (.77, -.04), (.77, .1), (.73, .15), (.58, .15), (.54, .1)], ramp_mat([(0, '#ffe25a'), (.5, '#ffb323'), (1, '#ff7a1a')], -.72, .72, .3, .8, .16, 1), 128, .02, at=(at[0], -.36, at[2]), rot=turn, size=size)
    lathe([(.0, -.1), (.8, -.1), (.8, .1), (0, .1)], side, 128, .03, at=(at[0], -.1, at[2] - .08), rot=turn, size=size)
    cylinder(.57, .04, mat('#1b1443', 1), .002, 96, at=(at[0], -.3, at[2]), rot=turn)
    text('IN THE', mat('#fff0cf', .4, emit=.2), size=.5, depth=.03, bevel=.015, at=(.02, -.42, .02), space=1.2)


def letters(which):
    if not which or 'logo' in which:
        reset(140)
        letter_light()
        logo()
        camera(LOGO['w'], LOGO['h'], 30, (0, .1))
        shoot('logo', round(LOGO['w'] * LOGO['px']), round(LOGO['h'] * LOGO['px']))
        rim('logo', INK, 13, 4)
    for name, (body, style, width) in TITLES.items():
        if which and name not in which:
            continue
        reset(90)
        letter_light(1.1)
        letters_line(body, size=1.05, style=style)
        camera(width, 1.4, 30, (0, -.03))
        shoot(f'title-{name}', round(width * 200), round(1.4 * 200))
        rim(f'title-{name}', INK if style == 'fire' else '#0f2a44', 15, 5)


GLYPHS = '0123456789.,×+KmMB'
GLYPH_PX = 250


def glyphs(_):
    """Numbers for wins, multipliers and coins: one picture per character on the same line, with how far each one moves on."""
    advance = {}
    for ch in GLYPHS:
        reset(80)
        letter_light(1.05)
        front = ramp_mat([(0, '#ffc62e'), (.45, '#ffe98a'), (1, '#fffdf0')], 0, .72, .3, .8, .3, 1)
        o = text(ch, front, size=1, depth=.05, bevel=.03, at=(0, -.16, 0))
        o.data.align_y = 'TOP_BASELINE'
        bpy.context.view_layer.update()
        advance[ch] = round(o.dimensions.x + .055, 3)
        camera(1.1, 1.1, 14, (0, .34))
        shoot(f'glyph-{GLYPHS.index(ch)}', round(1.1 * GLYPH_PX), round(1.1 * GLYPH_PX))
        rim(f'glyph-{GLYPHS.index(ch)}', '#46204a', 15, 5)
    json.dump(advance, open(os.path.join(TMP, 'glyphs.json'), 'w'))


def beam(size, tone, dark, seed=0, **place):
    """A hewn timber: a box with knocked corners and grain along its long side."""
    rng = random.Random(seed)
    long_x = size[0] > size[2]
    o = box(size, (plank if long_x else wood)(tone, dark), 0.05, **place)
    o.rotation_euler = (0, rng.uniform(-0.008, 0.008), 0)
    return o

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


def googly(x, z, r, gap, y, look=(0, 0), pupil=.5):
    """A pair of the eyes the client draws, for pictures that need them in 3D."""
    for s in (-1, 1):
        ball(r, mat('#ffffff', .2, coat=.8, emit=.18), 64, at=(x + s * gap / 2, y, z), size=(1, .5, 1))
        px, pz = x + s * gap / 2 + look[0] * r * .42, z + look[1] * r * .42
        ball(r * pupil, mat('#1b1236', .2, coat=1), 48, at=(px, y - r * .36, pz), size=(1, .5, 1))
        ball(r * pupil * .32, mat('#ffffff', .4, emit=1), 24, at=(px - r * pupil * .34, y - r * .66, pz + r * pupil * .38), size=(1, .5, 1))


def scared(name, look):
    gem(name)
    dz = {'amethyst': -.22, 'ruby': .16}.get(name, .06)
    googly(0, dz, .25, .48, -.42, look, .46)


def tnt():
    """The bundle with its face on: too late to think again."""
    sym_dynamite()
    tube([(0, -.1, .85), (.05, -.12, 1.25), (.45, -.12, 1.35), (.7, -.12, 1.0)], .06, cord())
    googly(0, .5, .34, .64, -.52, (.5, .8), .4)
    ball(.17, mat('#4d0a1c', .5), 48, at=(0, -.5, -.02), size=(1, .4, 1.2))


def leap():
    """Cinder in the air, delighted, her helmet a moment behind."""
    cinder_body()
    for s in (-1, 1):
        def one():
            wing()
        staged(one, (s * .86, -.2, .3), (0, -s * 2.25, 0))
    googly(-.16, .5, .36, .66, -.78, (-.55, .35), .54)
    staged(lambda: beak(1), (-.3, -1.05, -.04))
    staged(helmet, (.08, -.02, 1.06), (.05, .16, 0))
    staged(feet, (0, -.1, -1.24))


def people(_):
    """Who the rules talk about, faces on: the client draws those live, a page can't."""
    for name, build, size, center in (('tnt', tnt, 2.7, (.02, .12)), ('cinder', leap, 3.9, (0, .3))):
        reset(110)
        studio()
        build()
        camera(size, dist=22, center=center)
        shoot(name, SYM_PX, SYM_PX)


def cover(_):
    """Key art, 960 × 540: she has pressed it, everybody leaves, and she loves it."""
    reset(140)
    back = ramp_mat([(0, '#2f7f95'), (1, '#4fa9b4')], -4, 4, .9, 0, .5)
    mesh([(-9, 6, -6), (9, 6, -6), (9, 6, 6), (-9, 6, 6)], [(0, 1, 2, 3)], back)
    for i, (r, tone) in enumerate(((4.9, '#3f7fa0'), (6.4, '#45588f'))):
        rng = random.Random(3 + i)
        out = [((1.9 + math.cos(math.tau * (k + rng.uniform(-.16, .16)) / 9) * r), math.sin(math.tau * (k + rng.uniform(-.16, .16)) / 9) * r * .62) for k in range(9)]
        cu = bpy.data.curves.new('wall', 'CURVE')
        cu.dimensions, cu.fill_mode = '2D', 'BOTH'
        cu.extrude, cu.bevel_depth, cu.bevel_resolution = .12, .12, 3
        for ring_ in ([(-12, -8), (12, -8), (12, 8), (-12, 8)], out):
            s = cu.splines.new('POLY')
            s.points.add(len(ring_) - 1)
            for p, (x, z) in zip(s.points, ring_):
                p.co = (x, z, 0, 1)
            s.use_cyclic_u = True
        o = bpy.data.objects.new('wall', cu)
        bpy.context.scene.collection.objects.link(o)
        cu.materials.append(mat(tone, .95, emit=.3))
        o.rotation_euler, o.location = (math.pi / 2, 0, 0), (0, 5.4 - i * .7, 0)
    # The bang: a star, and round balls of fire in front of it.
    cx, cz = 2.15, -.1
    for k, (r, tone) in enumerate(((1, '#ff7f1a'), (.84, '#ffc42e'), (.66, '#fff1b8'))):
        pts = [((3.75 if i % 2 == 0 else 2.75) * r * math.cos(math.tau * i / 28 + .1), (2.95 if i % 2 == 0 else 2.15) * r * math.sin(math.tau * i / 28 + .1)) for i in range(28)]
        mesh([(cx + x, 3.6 - k * .15, cz + z) for x, z in pts], [tuple(range(28))[::-1]], mat('#000000', 1, emit=1, glow=tone))
    rng = random.Random(5)
    for i in range(16):
        a = math.tau * i / 16
        d = rng.uniform(1.75, 2.15)
        ball(rng.uniform(.5, .82), mat(('#ff7410', '#ffa012', '#ffc01a')[i % 3], .6, emit=.12), 64, at=(cx + math.cos(a) * d * 1.2, 2.3 + rng.uniform(-.2, .3), cz + math.sin(a) * d * .9))
    staged(leap, (2.2, -.4, -.18), (0, -.06, 0), 1.24)
    flying = ((lambda: scared('ruby', (-.8, .4)), (4.45, -.6, 1.62), .56, .35), (lambda: scared('emerald', (.8, .3)), (-.02, -.5, 1.98), .5, -.3), (lambda: scared('sapphire', (-.7, .6)), (4.6, -.9, -.75), .54, .2),
              (lambda: scared('amethyst', (.8, .5)), (.2, -1.0, -1.98), .56, -.2), (tnt, (3.75, -1.6, -2.02), .6, .14), (lambda: gem('quartz'), (-4.75, -.4, 2.2), .4, -.5), (sym_coin, (1.7, -1.2, -2.35), .34, 0), (sym_coin, (3.55, -.4, 2.4), .3, 0), (sym_coin, (-4.7, -.4, -2.2), .36, 0))
    for i, (build, at, size, turn) in enumerate(flying):
        staged(build, at, (.25 if build is sym_coin else 0, turn, (.5 if i % 2 else -.5) if build is sym_coin else 0), size)
    light((-5, -10, 8), (1, 0, 0), 1500, 5, (1, .97, .92))
    light((1, -16, 0), (1, 0, 0), 1100, 12, (1, .97, .95))
    light((9, -3, 3), (2, 0, 0), 420, 3, (.8, .88, 1), 6)
    camera(10.4, 5.85, 30, (0, 0))
    shoot('cover-back', 1920, 1080)
    # The title with somebody home, laid over it so that its dark line stays even.
    reset(140)
    letter_light()
    logo()
    googly(LOGO['hole'][0], LOGO['hole'][1], .2, .38, -.5, (.75, .25), .54)
    for k, (r, tone) in enumerate(((.27, '#ff8a1a'), (.18, '#fff3c0'))):
        pts = [(r * (1 if i % 2 == 0 else .55) * math.cos(math.tau * i / 12), r * (1 if i % 2 == 0 else .55) * math.sin(math.tau * i / 12)) for i in range(12)]
        mesh([(-.29 + x, -.5 - k * .05, 1.8 + z) for x, z in pts], [tuple(range(12))[::-1]], mat('#000000', 1, emit=1, glow=tone))
    camera(LOGO['w'], LOGO['h'], 30, (0, .1))
    shoot('logo-cover', 976, 792)
    rim('logo-cover', INK, 13, 4)
    a, b = pixels('cover-back'), pixels('logo-cover')
    x, y = 26, 128
    spot = a[y:y + b.shape[0], x:x + b.shape[1]]
    alpha = b[..., 3:]
    spot[..., :3] = spot[..., :3] * (1 - alpha) + b[..., :3] * alpha
    a[..., 3] = 1
    path = os.path.join(TMP, 'cover.png')
    write_png(a, path)
    small = os.path.join(TMP, 'cover-960.png')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', path, '-vf', 'scale=960:540:flags=lanczos,format=rgb24', small], check=True)
    if not QUICK:
        subprocess.run(['cwebp', '-quiet', '-q', '88', '-m', '6', '-sharp_yuv', small, '-o', os.path.join(ROOT, 'public', 'images', 'games', 'fireinthehole.webp')], check=True)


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
    'symbols': [f'sym-{n}' for n in SYMBOLS] + ['tnt', 'cinder'] + [f'bit-{i}' for i in range(3)] + [f'shard-{i}' for i in range(3)] + [f'glyph-{i}' for i in range(len(GLYPHS))],
    'rocks': [f'{place}-{n}' for place in ROCK for n in BOULDERS],
    'act': list(ACT),
    'letters': ['logo'] + [f'title-{n}' for n in TITLES]
}
#: Pictures that are a file of their own, and their quality.
WHOLE = {'frame': 88, 'mine-wide': 86, 'mine-tall': 86, 'deep-wide': 86, 'deep-tall': 86}


def pack(which):
    """Trim, pack on shelves, write WebP and the atlas the client reads. The console's parts only with `pack:ui`."""
    if which:
        for name, q in (('deck', 84), ('well', 84), ('knob', 86), ('spin', 88), ('pill', 86)):
            publish(pixels(f'ui-{name}'), name, q)
        return
    atlas = {'glyphs': json.load(open(os.path.join(TMP, 'glyphs.json')))}
    for name, items in SHEETS.items():
        cut_out = []
        for item in items:
            a = pixels(item)
            ys, xs = np.where(a[..., 3] > 0.012)
            x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
            cut_out.append((item, a[y0:y1, x0:x1], int(x0), int(y0), a.shape[1], a.shape[0]))
        cut_out.sort(key=lambda c: -c[1].shape[0])
        width = max({'letters': 1900, 'act': 1500}.get(name, 1440), max(c[1].shape[1] for c in cut_out) + 6)
        x = y = shelf = 3
        frames = {}
        for item, a, tx, ty, fw, fh in cut_out:
            h, w = a.shape[:2]
            if x + w + 3 > width:
                x, y, shelf = 3, y + shelf + 4, 0
            frames[item] = [x, y, w, h, tx, ty, fw, fh]
            shelf = max(shelf, h)
            x += w + 4
        sheet = np.zeros((y + shelf + 3, width, 4), dtype=np.float32)
        for item, a, *_ in cut_out:
            fx, fy, w, h = frames[item][:4]
            sheet[fy:fy + h, fx:fx + w] = a
        publish(sheet, name, 90)
        atlas[name] = frames
    for name, q in WHOLE.items():
        a = pixels(name)
        if name != 'frame':
            a[..., 3] = 1
        publish(a, name, q)
    json.dump(atlas, open(os.path.join(ROOT, 'app', 'utils', 'slots', 'fireinthehole-atlas.json'), 'w'), separators=(',', ':'), ensure_ascii=False)


JOBS = {'sym': sym, 'rock': rock, 'bits': bits, 'act': act, 'frame': frame, 'cave': cave, 'letters': letters, 'glyphs': glyphs, 'ui': ui, 'people': people, 'cover': cover, 'pack': pack}

if __name__ == '__main__':
    for arg in ARGS:
        job, _, which = arg.partition(':')
        if job in JOBS:
            JOBS[job](which.split(',') if which else None)
