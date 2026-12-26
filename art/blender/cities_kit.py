"""
The casino's surroundings, one large quiet picture per city (`render.sh cities [names…]`).

Same camera and coordinates as the floor: the casino stands on tiles
0..22 × 0..22 with its foundation's foot at z = -16 (GROUND), its porch at
gy = 22. Everything here lies outside that square; what stands in front of it
(larger gx or gy) stays low, so nothing ever covers the building: at gy (or
gx) it may stand 32 px high per tile past 22, or the floor's slab slices it.
RES_CITY pixels a world px, the edges fade out into the client's backdrop.
"""
import random, shutil, subprocess
import lib
from decor_kit import *
from decor_kit import _nodes, _ramp
from lib import _mats

GROUND = -16
#: As sharp as one 4096 px texture allows (phones scale it down, see city.ts).
RES_CITY = 1.65
#: The outline, in world px: the casino's own is 1.1.
INK_CITY = .9
#: The picture's world box: x0, y0, x1, y1 (px, grid (0, 0) at (0, 0)).
BOX = (-1240, -640, 1240, 1180)


def scene(sky, sky_power, sun=None, fill=None, samples=40):
    """Ambient light and one or two parallel lights: ((direction gx, gy, down), colour, power, softness°)."""
    reset()
    sc = bpy.context.scene
    sc.cycles.samples = samples
    sc.cycles.max_bounces = 4
    bg = next(n for n in sc.world.node_tree.nodes if n.type == 'BACKGROUND')
    bg.inputs[0].default_value = linear(sky)
    bg.inputs[1].default_value = sky_power
    for light in (sun, fill):
        if not light:
            continue
        (dx, dy, dz), color, power, soft = light
        l = bpy.data.lights.new('sun', 'SUN')
        l.energy = power
        l.angle = math.radians(soft)
        l.color = linear(color)[:3]
        o = bpy.data.objects.new('sun', l)
        sc.collection.objects.link(o)
        o.rotation_euler = Vector((dx, -dy, -dz)).to_track_quat('-Z', 'Y').to_euler()


def lamp_light(gx, gy, z, color, power, r=.15):
    l = bpy.data.lights.new('p', 'POINT')
    l.energy = power
    l.color = linear(color)[:3]
    l.shadow_soft_size = r
    o = bpy.data.objects.new('p', l)
    bpy.context.scene.collection.objects.link(o)
    o.location = at(gx, gy, z)
    return o


def shoot(name, fade=None, quality=78, inner=.62, dim=1.0):
    """Render BOX to public/floor/cities/<name>.webp and fade its edges (an ellipse from `inner` to 1)."""
    import numpy as np
    sc = bpy.context.scene
    x0, y0, x1, y1 = BOX
    w, h = x1 - x0, y1 - y0
    cam_ = bpy.data.cameras.new('cam')
    cam_.type = 'ORTHO'
    cam_.sensor_fit = 'HORIZONTAL'
    cam_.ortho_scale = w / 45.2548
    cam_.clip_end = 600
    co = bpy.data.objects.new('cam', cam_)
    sc.collection.objects.link(co)
    sc.camera = co
    co.rotation_euler = (math.radians(60), 0, math.radians(45))
    rot = co.rotation_euler.to_matrix()
    right, up, back = rot @ Vector((1, 0, 0)), rot @ Vector((0, 1, 0)), rot @ Vector((0, 0, 1))
    co.location = right * ((x0 + x1) / 2 / 45.2548) + up * (-(y0 + y1) / 2 / 45.2548) + back * 200
    sc.render.resolution_x = round(w * RES_CITY)
    sc.render.resolution_y = round(h * RES_CITY)
    folder = os.path.join(ROOT, 'public', 'floor', 'cities')
    os.makedirs(folder, exist_ok=True)
    raw = os.path.join(bpy.app.tempdir, f'{name}.png')
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'
    sc.render.filepath = raw
    lib.ink(INK_CITY * RES_CITY * 2 / lib.RES)
    bpy.ops.render.render(write_still=True)
    img = bpy.data.images.load(raw, check_existing=False)
    iw, ih = img.size
    px = np.empty(iw * ih * 4, dtype=np.float32)
    img.pixels.foreach_get(px)
    px = px.reshape(ih, iw, 4)
    yy, xx = np.mgrid[0:ih, 0:iw]
    # The fade follows the picture's own ellipse, centred on the building.
    cx, cy = -x0 / w * iw, (1 - (352 - y0) / h) * ih
    dx = np.where(xx < cx, (cx - xx) / cx, (xx - cx) / (iw - cx))
    dy = np.where(yy < cy, (cy - yy) / cy, (yy - cy) / (ih - cy))
    d = (np.abs(dx) ** 2.6 + np.abs(dy) ** 2.6) ** (1 / 2.6)
    k = np.clip((1 - d) / (1 - inner), 0, 1)
    k = k * k * (3 - 2 * k)
    px[:, :, 3] *= k
    px[:, :, :3] *= dim
    # What the casino stands on is never seen: empty it, and the file shrinks.
    gx = ((xx / iw * w + x0) / 32 + ((1 - yy / ih) * h + y0) / 16) / 2
    gy = (((1 - yy / ih) * h + y0) / 16 - (xx / iw * w + x0) / 32) / 2
    px[(gx > 1.2) & (gy > 1.2) & (gx < 21.6) & (gy < 21.6)] = 0
    img.pixels.foreach_set(px.ravel())
    path = os.path.join(folder, f'{name}.webp')
    if shutil.which('cwebp'):
        # The same quality, but coloured edges (lamps, signs, road lines) keep their full sharpness.
        img.file_format = 'PNG'
        img.save(filepath=raw)
        subprocess.run(['cwebp', '-quiet', '-q', str(quality), '-m', '6', '-sharp_yuv', '-alpha_q', '60', raw, '-o', path], check=True)
    else:
        img.file_format = 'WEBP'
        img.save(filepath=path, quality=quality)
    lib._manifest('cities', name, {'w': w, 'h': h, 'ox': -x0, 'oy': -y0, 'v': hashlib.sha1(open(path, 'rb').read()).hexdigest()[:8]})
    print(f'[art] cities/{name} {os.path.getsize(path) // 1024} KB')


# ── building blocks ────────────────────────────────────────────────────────

def plain(gx, gy, z, w, d, h, m):
    """A box without bevels or smoothing: hundreds of them stay cheap."""
    x, y = gx, gy
    v = [(x, y, z), (x + w, y, z), (x + w, y + d, z), (x, y + d, z), (x, y, z + h), (x + w, y, z + h), (x + w, y + d, z + h), (x, y + d, z + h)]
    return mesh(v, [(0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], m, smooth=False)


def flush(o):
    """What gets no outline: paint on the ground (a road, its lines, the sea), lit letters."""
    c = bpy.data.collections.get('noink')
    if not c:
        c = bpy.data.collections.new('noink')
        bpy.context.scene.collection.children.link(c)
    c.objects.link(o)
    return o


def ground(m, x0=-60, y0=-60, x1=70, y1=70, z=GROUND):
    return flush(mesh([(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)], [(0, 1, 2, 3)], m, smooth=False))


def flat(points, z, m):
    return flush(mesh([(x, y, z) for x, y in points], [tuple(range(len(points)))], m, smooth=False))


def plate(points, z, h, m):
    """A large flat slab with hard edges (a bevel's smoothed normals would catch the sun across all of it)."""
    o = slab(points, z, h, m, 0)
    for p in o.data.polygons:
        p.use_smooth = False
    return o


def patch(gx, gy, w, d, z, m):
    return flat([(gx, gy), (gx + w, gy), (gx + w, gy + d), (gx, gy + d)], z, m)


def clone(objects, gx, gy, z=0, rz=0, scale=1):
    """Copies that share their mesh (a car, a tree, a lamp made once at the origin)."""
    from mathutils import Matrix
    m = Matrix.Translation(at(gx, gy, z)) @ Matrix.Rotation(math.radians(rz), 4, 'Z') @ Matrix.Scale(scale, 4)
    for o in objects:
        c = o.copy()
        bpy.context.scene.collection.objects.link(c)
        c.matrix_world = m @ o.matrix_basis


@contextmanager
def proto(store):
    """Model something at the origin to clone later; the original itself is hidden."""
    before = set(bpy.data.objects)
    yield
    for o in set(bpy.data.objects) - before:
        store.append(o)
    # Bake each part's place into its transform, then keep the original out of the picture.
    bpy.context.view_layer.update()
    for o in store:
        o.hide_render = True


def place(objects, spots, z=0):
    """clone() for a list of (gx, gy, turn°, scale), `z` px above the ground; the clones render, the originals don't."""
    for gx, gy, rz, k in spots:
        before = set(bpy.data.objects)
        clone(objects, gx, gy, GROUND + z, rz, k)
        for o in set(bpy.data.objects) - before:
            o.hide_render = False


def facade(wall, lit='#ffd58a', lit2='#ffb867', wu=.7, wz=15, share=.45, power=1.3, seed=0, dark=None):
    """A wall of windows: some lit, the rest dark glass. wu tiles and wz px per window."""
    dark = dark or darken(wall, .55)
    key = ('facade', wall, lit, lit2, wu, wz, share, power, seed)
    if key in _mats:
        return _mats[key]
    m = bpy.data.materials.new('f')
    m.use_nodes = True
    nt = m.node_tree
    b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Roughness'].default_value = .6
    geo = nt.nodes.new('ShaderNodeNewGeometry')
    pos, nor = nt.nodes.new('ShaderNodeSeparateXYZ'), nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(geo.outputs['Position'], pos.inputs[0])
    nt.links.new(geo.outputs['True Normal'], nor.inputs[0])

    def calc(op, a, c=None):
        n = nt.nodes.new('ShaderNodeMath')
        n.operation = op
        for i, v in enumerate((a, c)):
            if v is None:
                continue
            if isinstance(v, (int, float)):
                n.inputs[i].default_value = v
            else:
                nt.links.new(v, n.inputs[i])
        return n.outputs[0]
    side = calc('GREATER_THAN', calc('ABSOLUTE', nor.outputs[0]), .5)
    wall_ = calc('LESS_THAN', calc('ABSOLUTE', nor.outputs[2]), .5)
    u = calc('ADD', calc('MULTIPLY', pos.outputs[0], calc('SUBTRACT', 1, side)), calc('MULTIPLY', pos.outputs[1], side))
    cu, cz = calc('DIVIDE', calc('ADD', u, 200), wu), calc('DIVIDE', calc('ADD', pos.outputs[2], 40), wz * PX)
    fu, fz = calc('FRACT', cu), calc('FRACT', cz)
    inside = calc('MULTIPLY', calc('MULTIPLY', calc('GREATER_THAN', fu, .24), calc('LESS_THAN', fu, .76)), calc('MULTIPLY', calc('GREATER_THAN', fz, .28), calc('LESS_THAN', fz, .74)))
    inside = calc('MULTIPLY', inside, wall_)
    comb = nt.nodes.new('ShaderNodeCombineXYZ')
    nt.links.new(calc('FLOOR', cu), comb.inputs[0])
    nt.links.new(calc('FLOOR', cz), comb.inputs[1])
    nt.links.new(calc('ADD', calc('MULTIPLY', side, 7), seed), comb.inputs[2])
    rnd = nt.nodes.new('ShaderNodeTexWhiteNoise')
    nt.links.new(comb.outputs[0], rnd.inputs['Vector'])
    on = calc('MULTIPLY', inside, calc('LESS_THAN', rnd.outputs['Value'], share))
    def blend(f, a, c):
        n = nt.nodes.new('ShaderNodeMix')
        n.data_type = 'RGBA'
        nt.links.new(f, n.inputs[0])
        for i, v in ((6, a), (7, c)):
            if isinstance(v, str):
                n.inputs[i].default_value = linear(v)
            else:
                nt.links.new(v, n.inputs[i])
        return n.outputs[2]
    glowing = blend(calc('LESS_THAN', rnd.outputs['Value'], share * .45), lit, lit2)
    base = blend(inside, wall, dark)
    nt.links.new(base, b.inputs['Base Color'])
    nt.links.new(glowing, b.inputs['Emission Color'])
    nt.links.new(calc('MULTIPLY', on, power), b.inputs['Emission Strength'])
    _mats[key] = m
    return m


def tower(gx, gy, w, d, h, wall, roof=None, seed=0, share=.45, lit='#ffd58a', lit2='#ffb867', crown=True, wu=.7, wz=15, power=1.3):
    """A neighbour: windows, a cornice, a flat roof with a hut or a tank."""
    f = facade(wall, lit, lit2, wu, wz, share, power, seed)
    top = mat(roof or lighten(wall, .1), .8)
    plain(gx, gy, GROUND, w, d, h, f)
    plain(gx - .1, gy - .1, GROUND + h, w + .2, d + .2, 5, top)
    plain(gx + .1, gy + .1, GROUND + h + 5, w - .2, d - .2, .5, mat(darken(roof or wall, .35), .9))
    if not crown:
        return
    r = random.Random(seed * 7 + int(h))
    z = GROUND + h + 5
    hut = r.uniform(.28, .42)
    plain(gx + w * .14, gy + d * .14, z, w * hut, d * hut, r.uniform(12, 22), f if r.random() < .5 else top)
    gray, pale = mat(lighten(darken(wall, .2), .16), .7), mat(lighten(wall, .32), .7)
    for i in range(r.randint(2, 4)):
        # Air conditioning.
        x, y = gx + w * r.uniform(.5, .82), gy + d * (.16 + .2 * i)
        plain(x, y, z, .55, .45, 7, pale)
        patch(x + .1, y + .08, .35, .29, z + 7.1, gray)
    if r.random() < .45:
        # A water tank on legs.
        x, y = gx + w * .3, gy + d * .74
        for i in range(4):
            limb((x + math.cos(i * 1.57 + .78) * .42, y + math.sin(i * 1.57 + .78) * .42, z), (x, y, z + 16), .04, gray, verts=6)
        lathe(x, y, z + 8, [(0, 0), (.5, 0), (.5, 17), (.56, 17), (0, 25)], grained('#7a5a58', scale=(9, 9, 1.4)), 20)
    elif r.random() < .6:
        limb((gx + w * .5, gy + d * .5, z), (gx + w * .5, gy + d * .5, z + 44), .035, gray, verts=6)
        ball(gx + w * .5, gy + d * .5, z + 45, .1, glow('#ff4a4a', 4))


def sign(text, gx, gy, z, size, color, face='y', back='#1a1230', power=2.6, w=None):
    """A neon sign on a frame: standing on a roof (or hung on a wall) at (gx, gy, z)."""
    w = w or len(text) * size * .021
    b = mat(back, .6)
    # Small letters are flat and keep their outline, or they run together.
    plain_ink = flush if size > 12 else lambda o: o
    depth, power = (.02, power) if size > 12 else (.006, power * .5)
    if face == 'y':
        plain(gx - w / 2 - .2, gy - .12, z, w + .4, .12, size * 1.7, b)
        plain_ink(lettering(text, gx, gy + .03, z + size * .85, size, glow(color, power), 'y', depth, .004, width=w))
        for x in (gx - w / 2 - .2, gx + w / 2 + .14):
            plain(x, gy, z, .06, .04, size * 1.7, glow(color, power))
    else:
        plain(gx - .12, gy - w / 2 - .2, z, .12, w + .4, size * 1.7, b)
        plain_ink(lettering(text, gx + .03, gy, z + size * .85, size, glow(color, power), 'x', depth, .004, width=w))
        for y in (gy - w / 2 - .2, gy + w / 2 + .14):
            plain(gx, y, z, .04, .06, size * 1.7, glow(color, power))


def car(color, taxi=False):
    """A little car at the origin, nose toward +gx, standing on z = 0."""
    body, dark, glas = mat(color, .3, coat=.6), mat('#1b1626', .6), mat('#26355a', .1, coat=1)
    box(-.92, -.36, 3.4, 1.84, .72, 9, body, .09, 4)
    box(-.55, -.31, 11, 1.05, .62, 8.6, glas, .09, 4)
    box(-.47, -.29, 18.6, .86, .58, 1.8, body, .03, 3)
    for x in (-.55, .56):
        for y in (-.36, .36):
            limb((x, y - .05, 5.4), (x, y + .05, 5.4), .15, dark, verts=16)
    for y in (-.22, .22):
        box(.88, y - .08, 7, .06, .16, 3, glow('#fff1c0', 3), .01)
        box(-.94, y - .08, 7.4, .05, .16, 2.4, glow('#ff3b30', 2.4), .01)
    if taxi:
        box(-.12, -.16, 20.4, .24, .32, 3.6, glow('#ffe08a', 1.6), .02)


def tree(leaf_='#2f7a4a', light_='#4c9a58', k=1):
    """A round street tree at the origin."""
    limb((0, 0, 0), (0, 0, 26 * k), .07, mat('#5a3d2c', .8), .045)
    for x, y, z, r, c in ((0, 0, 42, .52, leaf_), (.28, .12, 34, .36, leaf_), (-.28, .1, 36, .36, light_), (.05, -.28, 38, .34, leaf_), (.02, .22, 48, .36, light_), (0, 0, 54, .3, light_)):
        ball(x * k, y * k, z * k, r * k, speckled(c, lighten(c, .12), 9, .5, .9))


def sea(c, light, scale=1.1, glint=.4):
    """Open water: broad patches of two blues under a fine, broken web of light."""
    def build(nt):
        geo = nt.nodes.new('ShaderNodeNewGeometry')
        big = nt.nodes.new('ShaderNodeTexNoise')
        big.inputs['Scale'].default_value = .16
        big.inputs['Detail'].default_value = 3
        nt.links.new(geo.outputs['Position'], big.inputs['Vector'])
        warp = nt.nodes.new('ShaderNodeTexNoise')
        warp.inputs['Scale'].default_value = scale * .8
        warp.inputs['Detail'].default_value = 2
        nt.links.new(geo.outputs['Position'], warp.inputs['Vector'])
        add = nt.nodes.new('ShaderNodeVectorMath')
        add.operation = 'MULTIPLY_ADD'
        add.inputs[1].default_value = (1.5, 1.5, 1.5)
        nt.links.new(warp.outputs['Color'], add.inputs[0])
        nt.links.new(geo.outputs['Position'], add.inputs[2])
        v = nt.nodes.new('ShaderNodeTexVoronoi')
        v.feature = 'DISTANCE_TO_EDGE'
        v.inputs['Scale'].default_value = scale
        nt.links.new(add.outputs[0], v.inputs['Vector'])
        base = _ramp(nt, big.outputs['Fac'], [(.36, darken(c, .16)), (.5, c), (.66, lighten(c, .1))])
        web = _ramp(nt, v.outputs['Distance'], [(0, '#ffffff'), (.035, '#5a5a5a'), (.09, '#000000')])
        m = nt.nodes.new('ShaderNodeMix')
        m.data_type = 'RGBA'
        k = nt.nodes.new('ShaderNodeMath')
        k.operation = 'MULTIPLY'
        nt.links.new(web, k.inputs[0])
        mod = nt.nodes.new('ShaderNodeMath')
        mod.operation = 'MULTIPLY'
        mod.inputs[1].default_value = glint * 1.8
        nt.links.new(big.outputs['Fac'], mod.inputs[0])
        nt.links.new(mod.outputs[0], k.inputs[1])
        nt.links.new(k.outputs[0], m.inputs[0])
        nt.links.new(base, m.inputs[6])
        m.inputs[7].default_value = linear(light)
        return m.outputs[2]
    return _nodes(('sea', c, light, scale, glint), build, .22, .5, 0, .22)


def boulder(a, b):
    m = speckled(a, b, 5, .5, .95)
    for x, y, z, r in ((0, 0, 4, .5), (.42, .2, 2, .36), (-.34, .3, 2, .34), (.1, -.36, 1, .3)):
        ball(x, y, z, r, m, .8)


def street_lamp(color='#ffd890', h=58):
    iron = mat('#2c2440', .5, .4)
    limb((0, 0, 0), (0, 0, h), .035, iron, verts=12)
    limb((0, 0, h - 1), (.3, .3, h + 3), .025, iron, verts=12)
    ball(.3, .3, h + 1, .11, glow(color, 5))


def hedge(gx, gy, w, d, c='#2c6b45', h=12):
    box(gx, gy, GROUND, w, d, h, speckled(c, lighten(c, .15), 14, .5, .95), .1, 3)


def zebra(gx, gy, w, d, n, axis, m):
    """Crossing stripes in a rectangle, running along `axis`."""
    for i in range(n):
        if axis == 'x':
            patch(gx, gy + (i + .22) * d / n, w, d / n * .56, GROUND + .6, m)
        else:
            patch(gx + (i + .22) * w / n, gy, w / n * .56, d, GROUND + .6, m)


def road(axis, a, b, lo, hi, asphalt, line, walk, dash=1.6):
    """A road between a and b (its width) running from lo to hi, a dashed line down its middle."""
    m = (a + b) / 2
    if axis == 'x':
        patch(lo, a, hi - lo, b - a, GROUND + .3, asphalt)
    else:
        patch(a, lo, b - a, hi - lo, GROUND + .3, asphalt)
    t = lo
    while t < hi:
        if axis == 'x':
            patch(t, m - .06, dash * .55, .12, GROUND + .5, line)
        else:
            patch(m - .06, t, .12, dash * .55, GROUND + .5, line)
        t += dash


def paving(c, d=None, size=.5):
    """Square paving stones with dark joints."""
    d = d or darken(c, .3)

    def build(nt):
        b = nt.nodes.new('ShaderNodeTexBrick')
        b.offset = 0
        b.inputs['Color1'].default_value = linear(c)
        b.inputs['Color2'].default_value = linear(mix(c, d, .25))
        b.inputs['Mortar'].default_value = linear(d)
        b.inputs['Scale'].default_value = 1
        b.inputs['Mortar Size'].default_value = .02
        b.inputs['Brick Width'].default_value = size
        b.inputs['Row Height'].default_value = size
        g = nt.nodes.new('ShaderNodeNewGeometry')
        nt.links.new(g.outputs['Position'], b.inputs['Vector'])
        return b.outputs['Color']
    return _nodes(('pave', c, d, size), build, .8, 0)
