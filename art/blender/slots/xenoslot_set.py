"""Where it happens: the farm at dusk and under the mothership, the barn, the pasture, the lettering and the desk."""
import json
from xenoslot_kit import *

ROWS_H = {'wide': 5.4, 'tall': 6.9}
"""Height of the three rows; the five reels are 10 wide. A unit is 100 of the game's."""


def place(o, loc, scale=1.0, turn=0.0, lean=(0, 0)):
    """The same mesh once more: thousands of plants cost one."""
    c = bpy.data.objects.new('copy', o.data)
    bpy.context.collection.objects.link(c)
    c.location, c.rotation_euler = loc, (lean[0], lean[1], turn)
    c.scale = (scale,) * 3 if not isinstance(scale, tuple) else scale
    return c


def fade(stops, rough=0.4, emit=0.0, coat=0.4):
    """Colours up the z axis: [(z, colour)…]."""
    m = bpy.data.materials.new('fade')
    m.use_nodes = True
    nt, b = m.node_tree, node(m, 'BSDF_PRINCIPLED')
    at, sep, fit, ramp = (nt.nodes.new(n) for n in ('ShaderNodeNewGeometry', 'ShaderNodeSeparateXYZ', 'ShaderNodeMapRange', 'ShaderNodeValToRGB'))
    lo, hi = stops[0][0], stops[-1][0]
    fit.inputs['From Min'].default_value, fit.inputs['From Max'].default_value = lo, hi
    el = ramp.color_ramp.elements
    # The ends first: a new stop sorts itself in between them.
    el[0].color, el[1].color = linear(stops[0][1]), linear(stops[-1][1])
    for z, c in stops[1:-1]:
        el.new((z - lo) / (hi - lo)).color = linear(c)
    nt.links.new(at.outputs['Position'], sep.inputs[0])
    nt.links.new(sep.outputs['Z'], fit.inputs['Value'])
    nt.links.new(fit.outputs['Result'], ramp.inputs[0])
    if emit >= 1:
        # Paint, not a surface: the sky.
        glow = nt.nodes.new('ShaderNodeEmission')
        nt.links.new(ramp.outputs[0], glow.inputs[0])
        glow.inputs[1].default_value = emit
        nt.links.new(glow.outputs[0], next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL').inputs[0])
        return m
    nt.links.new(ramp.outputs[0], b.inputs['Base Color'])
    if emit:
        nt.links.new(ramp.outputs[0], b.inputs['Emission Color'])
        b.inputs['Emission Strength'].default_value = emit
    b.inputs['Roughness'].default_value = rough
    b.inputs['Coat Weight'].default_value = coat
    return m


# --- the land ------------------------------------------------------------------------------
def corn_plant(seed, leaf_m, stalk_m, ear_m):
    """A whole plant as one mesh, about 2.4 high."""
    random.seed(seed)
    parts = [tube([(0, 0, 0), (0.03, 0, 1.2), (random.uniform(-0.1, 0.1), 0, 2.3)], 0.045, stalk_m, [1.2, 1, 0.5])]
    for i in range(8):
        a = i * 2.4 + random.uniform(-0.4, 0.4)
        z = 0.35 + i * 0.23
        far = random.uniform(0.55, 0.8) * (1.1 - i * 0.05)
        verts, n = [], 9
        for k in range(n):
            t = k / (n - 1)
            r, h = far * t, z + 0.55 * math.sin(t * 2.4) - 0.28 * t * t
            w = 0.1 * math.sin(math.pi * min(1, t * 0.9 + 0.1)) ** 0.7 + 0.004
            for s in (-1, 0, 1):
                verts.append((math.cos(a) * r - math.sin(a) * w * s, math.sin(a) * r + math.cos(a) * w * s, h + abs(s) * 0.03))
        parts.append(mesh(verts, [(k * 3 + j, k * 3 + j + 1, k * 3 + j + 4, k * 3 + j + 3) for k in range(n - 1) for j in range(2)], leaf_m))
    for s in (-1, 1):
        parts.append(ball((s * 0.12, -0.08, 1.15 + 0.2 * s), 0.13, ear_m, (0.75, 0.75, 1.9), (0, s * 0.3, 0), 16))
    for i in range(5):
        a = i * 1.26
        parts.append(tube([(0, 0, 2.2), (math.cos(a) * 0.1, math.sin(a) * 0.1, 2.5), (math.cos(a) * 0.24, math.sin(a) * 0.24, 2.6)], 0.02, ear_m))
    baked = [bake(p) for p in parts]
    bpy.ops.object.select_all(action='DESELECT')
    for p in baked:
        p.select_set(True)
    bpy.context.view_layer.objects.active = baked[0]
    bpy.ops.object.join()
    o = bpy.context.object
    o.location = (0, 0, -500)
    return o


def hill(x, y, rx, ry, h, m):
    ball((x, y, 0), 1, m, (rx, ry, h), seg=96)


def cloud(x, y, z, k, m, seed):
    random.seed(seed)
    puffs = []
    for i in range(8):
        t = i / 7 * 2 - 1
        r = (4.4 - 2.6 * abs(t) ** 1.5 + random.uniform(-0.5, 0.9)) * k
        puffs.append(ball((x + t * 10 * k, y + random.uniform(-1, 1), z + r * 0.42), r, m, (1.05, 0.6, 0.86)))
    puffs.append(ball((x, y, z + 0.6 * k), 1, m, (12.5 * k, 2 * k, 1.5 * k)))
    melt(puffs, m, 0.35 * k, 3)


def windmill(at, k, blades=True):
    """A lattice tower with a tail; returns the hub."""
    steel, red = mat('#b9a7c9', 0.5, 0.2), clay(BARN)
    X, Y, Z = at
    H = 13 * k
    for sx in (-1, 1):
        for sy in (-1, 1):
            tube([(X + sx * 1.9 * k, Y + sy * 1.9 * k, Z), (X + sx * 0.3 * k, Y + sy * 0.3 * k, Z + H)], 0.13 * k, steel, straight=True)
    for i in range(5):
        a, b = i / 5, (i + 1) / 5
        r0, r1 = lerp(1.9, 0.3, a) * k, lerp(1.9, 0.3, b) * k
        for sy in (-1,):
            tube([(X - r0, Y + sy * r0, Z + H * a), (X + r1, Y + sy * r1, Z + H * b)], 0.07 * k, steel, straight=True)
            tube([(X + r0, Y + sy * r0, Z + H * a), (X - r1, Y + sy * r1, Z + H * b)], 0.07 * k, steel, straight=True)
            tube([(X - r0, Y + sy * r0, Z + H * a), (X + r0, Y + sy * r0, Z + H * a)], 0.07 * k, steel, straight=True)
    box((X, Y, Z + H), (1.1 * k, 1.6 * k, 0.8 * k), red, 0.15 * k)
    plate([(X + x * k, Z + H + z * k) for x, z in ((0.4, 0.15), (3, 1.0), (3.5, 0.9), (3.5, -0.9), (3, -1.0), (0.4, -0.15))], Y + 0.6 * k, 0.12 * k, red, 0.05)
    hub = (X, Y - 1.2 * k, Z + H)
    if blades:
        wheel(hub, k)
    return hub


def wheel(hub, k):
    cream, red = clay('#f6e2c0'), clay(BARN)
    x, y, z = hub
    for i in range(12):
        a = i / 12 * math.tau
        c, s = math.cos(a), math.sin(a)
        pts = [(0.7, -0.14), (3.4, -0.5), (3.5, 0.45), (0.7, 0.14)]
        plate([(x + (r * c - w * s) * k, z + (r * s + w * c) * k) for r, w in pts], y, 0.1 * k, red if i % 3 == 0 else cream, 0.05 * k)
    ring((x, y + 0.05 * k, z), 2.5 * k, 0.07 * k, mat('#b9a7c9', 0.5, 0.2))
    ball((x, y - 0.1 * k, z), 0.55 * k, clay('#ffc531'))


def silo(at, k):
    x, y, z = at
    body, roof = clay('#c9b2c9', mottle=0.06), clay(BARN)
    cyl((x, y, z + 5.5 * k), 2.2 * k, 11 * k, body, 0.1)
    for i in range(7):
        ring((x, y, z + (1.2 + i * 1.5) * k), 2.22 * k, 0.1 * k, clay('#8a6f96'), (0, 0, 0))
    ball((x, y, z + 11 * k), 2.3 * k, roof, (1, 1, 0.85))
    ball((x, y, z + 13.1 * k), 0.35 * k, clay('#ffc531'))
    tube([(x - 1.4 * k, y - 1.8 * k, z), (x - 1.4 * k, y - 1.8 * k, z + 11 * k)], 0.09 * k, clay('#5d4470'), straight=True)
    tube([(x - 0.8 * k, y - 2.1 * k, z), (x - 0.8 * k, y - 2.1 * k, z + 11 * k)], 0.09 * k, clay('#5d4470'), straight=True)
    for i in range(16):
        tube([(x - 1.4 * k, y - 1.8 * k, z + (0.6 + i * 0.65) * k), (x - 0.8 * k, y - 2.1 * k, z + (0.6 + i * 0.65) * k)], 0.06 * k, clay('#5d4470'), straight=True)


def farmhouse(at, k, lit):
    x, y, z = at
    wall, roof, trim = clay('#e9cfae'), clay('#4a2a5c'), clay(CREAM)
    box((x, y, z + 2 * k), (5 * k, 4 * k, 4 * k), wall, 0.08)
    plate([(x - 3 * k, z + 3.8 * k), (x, z + 6.6 * k), (x + 3 * k, z + 3.8 * k)], y - 2.3 * k, 4.6 * k, roof, 0.12)
    box((x + 1.5 * k, y, z + 6.2 * k), (0.8 * k, 0.8 * k, 1.8 * k), clay(BARN), 0.05)
    for dx in (-1.3, 1.3):
        box((x + dx * k, y - 2.02 * k, z + 2.3 * k), (1.35 * k, 0.12 * k, 1.6 * k), trim, 0.03)
        box((x + dx * k, y - 2.1 * k, z + 2.3 * k), (1.0 * k, 0.12 * k, 1.25 * k), lamp('#ffcf5a', lit), 0.02)
        box((x + dx * k, y - 2.18 * k, z + 2.3 * k), (0.1 * k, 0.1 * k, 1.3 * k), trim, 0.01)


SKIES = {
    'dusk': [(-10, '#ffd67a'), (6, '#ffb54a'), (16, '#ff7a3c'), (30, '#e23c5c'), (48, '#96268a'), (76, '#4a1a86'), (120, '#1d0f52'), (180, '#120a3a')],
    'night': [(-10, '#3fae4a'), (6, '#1f8a55'), (18, '#0d6260'), (36, '#0a3f5a'), (60, '#0c2a52'), (105, '#0a1036'), (180, '#070a26')],
}


def land(time, cut):
    """The farm. The camera stands in the yard; the board covers the middle of the view."""
    night = time == 'night'
    tall = cut == 'tall'
    sky = mesh([(-260, 170, -20), (260, 170, -20), (260, 170, 260), (-260, 170, 260)], [(0, 1, 2, 3)], fade(SKIES[time], emit=1.0))
    sky.visible_shadow = sky.visible_diffuse = False
    random.seed(5)
    star_m = lamp('#fff6d8', 1.6)
    for i in range(150):
        x, z = random.uniform(-150, 150), random.uniform(40, 170 if tall else 120)
        r = random.choice((0.16, 0.2, 0.3)) * (1.5 if tall else 1)
        ball((x, 160, z), r, star_m, seg=8)
    # The sun goes down behind the hills; at night there is a moon.
    if night:
        m = mat('#f3ffe0', 0.7, emit=0.9, bump=0.6, grain=0.25)
        ball((66 if not tall else 26, 150, 84 if not tall else 92), 8, m)
    else:
        disc = ball((-88 if not tall else -14, 150, 15), 24, fade([(-10, '#ff5a3a'), (14, '#ffa03a'), (34, '#ffe98a')], emit=1.35), seg=96)
        disc.visible_shadow = False
    # Puffs with a lit belly.
    c = fade([(20, '#ffb06a'), (40, '#e86a86'), (70, '#8a3ea8')] if not night else [(20, '#4fc77a'), (45, '#1c7f7c'), (80, '#1a3f72')], rough=0.8, emit=0.42, coat=0)
    spots = ((-70, 38, 1.3), (62, 47, 1.5), (-34, 66, 1.0), (98, 30, 1.1), (18, 84, 1.2), (-100, 74, 1.4)) if not tall else ((-26, 44, 1.0), (30, 62, 1.1), (-22, 88, 1.0), (24, 112, 0.9))
    for i, (x, z, k) in enumerate(spots):
        cloud(x, 140, z, k, c, i)
    H = (lambda a, b: b if night else a)
    hill(-70, 130, 90, 30, 17, mat(H('#a03a8a', '#14506a'), 0.8, sss=0.1))
    hill(70, 125, 100, 30, 14, mat(H('#8a2f86', '#124862'), 0.8))
    hill(10, 110, 80, 26, 8.5, mat(H('#6d2a80', '#0f5a5c'), 0.8))
    hill(-60, 88, 60, 24, 9, mat(H('#7a3f6a', '#176a55'), 0.8, bump=0.3, grain=0.3))
    hill(58, 84, 60, 24, 8, mat(H('#5f6a3a', '#1f7a4a'), 0.8, bump=0.3, grain=0.3))
    ground = mesh([(-200, -40, 0), (200, -40, 0), (200, 112, 0), (-200, 112, 0)], [(0, 1, 2, 3)], mat(H('#6f7a35', '#2c7a3c'), 0.9, bump=1.0, grain=0.5, mottle=0.25))
    # A dirt track up to the barn, and rows of corn either side of the yard.
    track, last = [], None
    for i in range(31):
        t = i / 30
        y = lerp(-34, 100, t ** 1.6)
        x = 7 * math.sin(t * 5) * t
        w = lerp(8, 3.4, t)
        track += [(x - w, y, 0.03), (x + w, y, 0.03)]
    mesh(track, [(i * 2, i * 2 + 1, i * 2 + 3, i * 2 + 2) for i in range(30)], mat(H('#c07a48', '#4f8a5a'), 0.95, bump=1.0, grain=0.8, mottle=0.2))
    kinds = [corn_plant(i, clay(H('#6fa83a', '#4fb552'), sss=0.3), clay(H('#8aa548', '#6fc25c')), clay(H('#ffc23a', '#d8f06a'))) for i in range(4)]
    for row in range(16):
        y = 10 + row * 4.4
        near = 14 if not tall else 6
        for i in range(120):
            x = i * 1.25 - 75 + random.uniform(-0.25, 0.25)
            edge = near + row * 0.9 + 7 * math.sin(y / 40)
            if abs(x) < edge or abs(x) > 28 + y * 0.72:
                continue
            place(kinds[i % 4], (x, y + random.uniform(-0.4, 0.4), 0), random.uniform(1.25, 1.6), random.uniform(0, 6.28), (random.uniform(-0.08, 0.08), random.uniform(-0.08, 0.08)))
    # What stands around.
    hub = windmill((-31, 48, 0) if not tall else (-15, 52, 0), 1.35 if not tall else 1.35, False)
    silo((33, 50, 0) if not tall else (17, 56, 0), 1.35)
    farmhouse((44, 60, 0) if not tall else (25, 70, 0), 1.35, 3.2 if not night else 5)
    # A fence along the yard.
    f = clay(H('#f3dfc4', '#bfe8c4'))
    for s in (-1, 1):
        x0 = 12 if not tall else 8
        n = 12
        for i in range(n):
            x = s * (x0 + i * 2.6)
            y = 6 + 0.6 * math.sin(i)
            box((x, y, 1.0), (0.42, 0.24, 2.2), f, 0.08, (0, random.uniform(-0.05, 0.05), 0))
        for z in (0.8, 1.55):
            box((s * (x0 + (n - 1) * 1.3), 5.9, z), ((n - 1) * 2.6 + 1, 0.16, 0.26), f, 0.06, (0, random.uniform(-0.006, 0.006), 0))
    if night:
        light((0, 40, 75), (0, 30, 0), 95_000, 60, '#8dff6a')
        light((-60, -30, 60), (0, 40, 0), 45_000, 40, '#6f9fff')
        light((70, 100, 70), (0, 40, 0), 50_000, 30, '#c8ffe0')
    else:
        light((-60, 120, 34), (0, 20, 0), 300_000, 40, '#ff8a3a')
        light((-40, -50, 60), (0, 40, 4), 130_000, 50, '#ffc9a0')
        light((60, -20, 50), (10, 40, 0), 60_000, 40, '#b06aff')
    return hub


def shot_land(name):
    if name in ('blades', 'corn'):
        reset()
        if name == 'blades':
            film(3.4)
            wheel((0, 0, 0), 1)
            camera(7.6, 7.6, 56)
        else:
            # A clump at the very front of the picture.
            film(2.2)
            random.seed(3)
            kinds = [corn_plant(i, clay('#5fae3a'), clay('#86b04a'), clay('#ffc23a')) for i in range(4)]
            for i in range(9):
                place(kinds[i % 4], (-1.7 + i * 0.42, (i * 7 % 5) * 0.4 - 0.8, -1.9 + (i * 5 % 4) * 0.12), 1.35 + 0.12 * (i % 3), i * 1.7, (0, (i - 4) * 0.035))
            camera(5.4, 6.0, 110, (0, 0.6), elev=6)
        return render(f'land/{name}')
    time, cut = name.split('-')
    reset(world=('#4a2a6a' if time == 'dusk' else '#1c4a6a', 0.7 if time == 'dusk' else 0.45), transparent=False, mirror=0)
    hub = land(time, cut)
    w, h = (2200, 1100) if cut == 'wide' else (1000, 1800)
    co = lens(w, h, (0, -34, 6.4), (0, 60, 21 if cut == 'wide' else 25), 30 if cut == 'wide' else 25)
    if cut == 'tall':
        co.data.sensor_fit = 'VERTICAL'
        co.data.lens = 24
    from bpy_extras.object_utils import world_to_camera_view as project
    bpy.context.view_layer.update()
    a, b = project(bpy.context.scene, co, Vector(hub)), project(bpy.context.scene, co, Vector(hub) + Vector((0, 0, 3.5 * 1.35)))
    json.dump({'x': a.x, 'y': 1 - a.y, 'r': (b.y - a.y) * h / w}, open(os.path.join(OUT, f'hub-{cut}.json'), 'w'))
    render(f'land/{name}')


# --- the board ----------------------------------------------------------------------------------
def planks(x0, x1, z0, z1, y, n, colors, gap=0.03, depth=0.16, seed=1, across=False, bevel=0.035):
    """Boards side by side: upright, or `across`."""
    random.seed(seed)
    for i in range(n):
        a, b = lerp(x0, x1, i / n) if not across else lerp(z0, z1, i / n), lerp(x0, x1, (i + 1) / n) if not across else lerp(z0, z1, (i + 1) / n)
        m = wood(colors[i % len(colors)] if len(colors) < 9 else random.choice(colors))
        dy = random.uniform(-0.02, 0.02)
        if across:
            box(((x0 + x1) / 2, y + dy + depth / 2, (a + b) / 2), (x1 - x0, depth, b - a - gap), m, bevel)
        else:
            box(((a + b) / 2, y + dy + depth / 2, (z0 + z1) / 2), (b - a - gap, depth, z1 - z0), m, bevel)


REDS = ['#c72c20', '#b92419', '#d0342a', '#bd2a1e']


def nails(points, y, r=0.035):
    for x, z in points:
        ball((x, y, z), r, chrome('#a89ab8'), (1, 0.5, 1), seg=16)


def lantern(x, z, y=-0.75):
    iron = mat('#2a1d36', 0.4, 0.7)
    tube([(x, 0, z + 0.62), (x, y, z + 0.62)], 0.05, iron, straight=True)
    ring((x, y, z + 0.5), 0.1, 0.022, iron)
    cyl((x, y, z + 0.34), 0.2, 0.14, iron, 0.03, top=0.08)
    cyl((x, y, z + 0.06), 0.15, 0.42, lamp('#ffbf4a', 5), 0.05)
    cyl((x, y, z - 0.2), 0.2, 0.1, iron, 0.03)
    for s in (-1, 1):
        tube([(x + s * 0.17, y, z + 0.28), (x + s * 0.17, y, z - 0.18)], 0.02, iron, straight=True)


def barn(cut):
    """Front of the barn, x -5…5 and z 0 (the sill) to the rows' height, open in the middle."""
    H = ROWS_H[cut]
    cream = wood('#ffe9c4', 0.6)
    # Inside: dark boards, a glow from the floor, a post between the reels.
    planks(-5.1, 5.1, -0.1, H + 0.1, 0.9, 25, ['#573468', '#4d2f5c', '#5f3a70', '#51305f'], 0.02, seed=4)
    for i in range(1, 5):
        box((-5 + i * 2, 0.62, H / 2), (0.13, 0.2, H + 0.2), wood('#6d3f56', 0.7), 0.04)
    # The front.
    planks(-5.62, -5.1, -0.62, H + 0.4, -0.2, 2, REDS, seed=2)
    planks(5.1, 5.62, -0.62, H + 0.4, -0.2, 2, REDS, seed=3)
    peak = 1.6
    roof = lambda x: H + 0.35 + (peak if abs(x) < 0.01 else peak - (abs(x) / 3.4) * 0.65 if abs(x) < 3.4 else (peak - 0.65) * (1 - (abs(x) - 3.4) / 2.75) - 0.12)
    n = 28
    random.seed(8)
    for i in range(n):
        a, b = lerp(-5.62, 5.62, i / n), lerp(-5.62, 5.62, (i + 1) / n)
        plate([(a + 0.015, H + 0.1), (b - 0.015, H + 0.1), (b - 0.015, roof(b)), (a + 0.015, roof(a))], -0.2 + random.uniform(-0.02, 0.02), 0.2, wood(REDS[i % 4]), 0.03)
    # Trim round the opening, corners tied with iron.
    box((0, -0.3, H + 0.17), (10.9, 0.24, 0.34), cream, 0.06)
    for s in (-1, 1):
        box((s * 5.16, -0.3, H / 2), (0.3, 0.24, H + 0.1), cream, 0.06)
        box((s * 5.58, -0.34, H / 2 - 0.1), (0.22, 0.3, H + 1.0), cream, 0.05)
        nails([(s * 5.16, 0.4), (s * 5.16, H - 0.3), (s * 5.16, H / 2)], -0.44, 0.05)
    # The roof's edge: two slopes of cream over dark shingle.
    for y, d, drop, m in ((-0.62, 0.9, 0.0, clay('#4a2a66', mottle=0.08)), (-0.74, 0.2, -0.24, cream)):
        for s in (-1, 1):
            line = [(0, H + 0.35 + peak), (s * 3.42, H + 0.35 + peak - 0.65), (s * 6.12, H + 0.13)]
            t = 0.17 if drop == 0 else 0.13
            for p, q in zip(line, line[1:]):
                l = math.dist(p, q)
                a = math.atan2(q[1] - p[1], q[0] - p[0])
                box(((p[0] + q[0]) / 2, y + d / 2, (p[1] + q[1]) / 2 + drop), (l + 0.16, d, t * 2), m, 0.05, (0, -a, 0))
    for x, z in ((0, peak), (-3.42, peak - 0.65), (3.42, peak - 0.65)):
        cyl((x, -0.78, H + 0.33 + z - 0.13), 0.2, 0.12, gold('#ffc94a'), 0.05, FRONT)
        ball((x, -0.84, H + 0.33 + z - 0.13), 0.09, gloss(BARN))
    # The hayloft, lit.
    box((0, -0.26, H + 0.92), (1.5, 0.2, 1.0), cream, 0.05)
    box((0, -0.3, H + 0.92), (1.2, 0.2, 0.72), lamp('#ff9a2e', 0.9), 0.02)
    # The sill: a trough board with the words on it, straw spilling over.
    box((0, -0.34, -0.36), (11.4, 0.5, 0.56), wood('#8a4a2c'), 0.08)
    box((0, -0.6, -0.36), (7.4, 0.14, 0.42), wood('#2c1a36', 0.5), 0.05)
    nails([(-3.5, -0.36), (3.5, -0.36)], -0.68, 0.05)
    straw = [clay('#ffcf4a', rough=0.6), clay('#e8a52e', rough=0.6), clay('#ffe08a', rough=0.6)]
    random.seed(12)
    for s in (-1, 1):
        for i in range(130):
            x = s * (4.15 + random.betavariate(1.6, 1.2) * 1.75)
            pile = 0.34 * math.sin((abs(x) - 4.15) / 1.75 * math.pi) ** 0.8
            z = -0.62 + random.uniform(0, 1) * pile * 1.6
            a = random.uniform(-0.6, 0.6)
            l = random.uniform(0.22, 0.42)
            tube([(x - math.cos(a) * l, -0.7 - random.uniform(0, 0.25), z - math.sin(a) * l), (x, -0.8, z + 0.05), (x + math.cos(a) * l, -0.7, z + math.sin(a) * l - 0.03)], 0.026, random.choice(straw))
    for s in (-1, 1):
        lantern(s * 5.42, H - 0.55 if cut == 'wide' else H - 0.9)


def field(cut):
    """The same opening as a pasture seen from the ship, inside its fence."""
    H = ROWS_H[cut]
    dark, pale, soil = mat('#2f8f34', 0.8, bump=0.6, grain=2, mottle=0.12), mat('#54b83c', 0.8, bump=0.6, grain=2, mottle=0.12), mat('#7a5a32', 0.9, bump=1.0, grain=4, mottle=0.2)
    box((0, 0.6, H / 2), (11.0, 0.3, H + 0.9), soil, 0.05)
    h = H / 3
    blade = []
    for m in (mat('#3aa53c', 0.6, sss=0.3), mat('#74d248', 0.6, sss=0.3)):
        b = mesh([(-0.028, 0, 0), (0.028, 0, 0), (0.02, -0.1, 0.12), (-0.02, -0.1, 0.12), (0, -0.13, 0.27)], [(0, 1, 2, 3), (3, 2, 4)], m)
        b.location = (0, 0, -500)
        blade.append(b)
    random.seed(7)
    for col in range(5):
        for row in range(3):
            cx, cz = -4 + col * 2, H - (row + 0.5) * h
            odd = (col + row) % 2
            tile = plate(rounded(1.93, h - 0.07, 0.24, cx, cz), 0.32, 0.3, pale if odd else dark, 0.1)
            for i in range(520):
                x, z = random.uniform(-0.94, 0.94), random.uniform(-h / 2 + 0.05, h / 2 - 0.05)
                if max(abs(x) - 0.7, 0) ** 2 + max(abs(z) - h / 2 + 0.26, 0) ** 2 > 0.05:
                    continue
                edge = abs(x) > 0.8 or abs(z) > h / 2 - 0.14
                if not edge and random.random() < 0.55:
                    continue
                place(blade[odd if random.random() < 0.8 else 1 - odd], (cx + x, 0.33, cz + z), random.uniform(0.5, 1.0) * (1.05 if edge else 0.7), 0, (random.uniform(-0.2, 0.3), random.uniform(-0.6, 0.6)))
            for i in range(3):
                if random.random() < 0.6:
                    x, z = random.uniform(-0.75, 0.75), random.choice((-1, 1)) * (h / 2 - 0.25)
                    c = random.choice(('#ffffff', '#ffe14a', '#ff8ac0'))
                    for k in range(5):
                        ball((cx + x + math.cos(k * 1.257) * 0.055, 0.17, cz + z + math.sin(k * 1.257) * 0.055), 0.04, clay(c), seg=10)
                    ball((cx + x, 0.14, cz + z), 0.035, clay('#ffb31f'), seg=10)
    # The fence, whitewashed, a bulb on every post.
    f = wood('#e9efe0', 0.7)
    for z in (-0.3, H + 0.3):
        for dz in (-0.13, 0.13):
            box((0, -0.15, z + dz), (11.3, 0.16, 0.17), f, 0.05)
    for s in (-1, 1):
        for dx in (-0.13, 0.13):
            box((s * 5.35 + dx, -0.12, H / 2), (0.17, 0.16, H + 0.9), f, 0.05)
    posts = [(-5.35 + i * 2.14, z) for i in range(6) for z in (-0.3, H + 0.3)] + [(s * 5.35, H * t) for s in (-1, 1) for t in (0.27, 0.73)]
    for x, z in posts:
        if z < 0 and abs(x) < 3.4:
            continue
        box((x, -0.26, z), (0.36, 0.3, 0.62), f, 0.08)
        ball((x, -0.46, z), 0.12, lamp('#ffe14a' if (round(x * 10) + round(z)) % 2 else '#8dff3c', 2.6))
    box((0, -0.42, -0.32), (6.4, 0.14, 0.5), wood('#17324a', 0.5), 0.06)


def door(cut):
    """The left half; the game mirrors it."""
    H = ROWS_H[cut]
    planks(-5.0, 0, 0, H, 0, 11, REDS, seed=9)
    cream = wood('#ffe9c4', 0.6)
    for z in (0.22, H - 0.22, H / 2):
        box((-2.5, -0.12, z), (5.0, 0.18, 0.4), cream, 0.05)
    for x in (-4.8, -0.2):
        box((x, -0.14, H / 2), (0.36, 0.2, H), cream, 0.05)
    for lo in (0.22, H / 2):
        a = math.atan2(H / 2 - 0.22, 4.6)
        box((-2.5, -0.1, lo + (H / 2 - 0.22) / 2), (math.hypot(4.6, H / 2 - 0.22), 0.14, 0.34), cream, 0.05, (0, -a if lo < 1 else a, 0))
    iron = mat('#2a1d36', 0.4, 0.7)
    ring((-0.55, -0.4, H / 2), 0.26, 0.05, iron)
    ball((-0.55, -0.32, H / 2 + 0.26), 0.09, iron)


def shot_board(name):
    kind, cut = name.split('-')
    H = ROWS_H[cut]
    reset(world=('#5a4a8a', 0.6))
    if kind == 'field':
        light((-7, -10, H + 7), (0, 0, H / 2), 1500, 5, '#eaffd8')
        light((0, -3, H + 7), (0, 0, H / 2), 900, 6, '#8dff5a')
        light((8, -7, 0), (0, 0, H / 2), 260, 5, '#6fb0ff')
        field(cut)
    else:
        light((-8, -9, H + 6), (0, 0, H / 2), 1700, 4, '#ffdcb0')
        light((8, -5, H + 4), (3, 0, H / 2), 700, 4, '#c06aff')
        light((0, -9, -5), (0, 0, 1), 200, 6, '#ff8a4a')
        (barn if kind == 'barn' else door)(cut)
    px = 145
    if kind == 'door':
        camera(5.0, H, px, (-2.5, H / 2))
    else:
        camera(12.6, H + 3.9, px, (0, H / 2 + 0.95))
    render(f'board/{name}')


# --- the mothership -----------------------------------------------------------------------------------
def shot_mother():
    """Seen from the yard, far too big, from below."""
    reset(world=('#3a4a7a', 0.5))
    hull = mat('#8fa0bd', 0.35, 0.6, mottle=0.1, grain=0.8)
    lathe((0, 0, 0), curve([(0.1, 2.6), (3.0, 2.2), (4.0, 1.4), (7.4, 0.5), (9.4, -0.1), (9.6, -0.4), (9.2, -0.75), (6.0, -1.3), (3.2, -1.7), (2.9, -1.7)], 6), hull, 200)
    ring((0, 0, -0.4), 9.55, 0.14, gold('#ffcf62'), (0, 0, 0))
    ring((0, 0, -1.05), 7.6, 0.12, gloss('#e2291c'), (0, 0, 0))
    for r, z, n, c, k in ((8.7, -0.95, 34, '#ffd04a', 0.2), (6.0, -1.42, 20, '#ff5a3a', 0.2), (4.5, -1.62, 14, '#8df0ff', 0.17)):
        for i in range(n):
            a = i / n * math.tau
            ball((math.cos(a) * r, math.sin(a) * r, z), k, lamp(c, 2.2), seg=20)
    # Plates and pipes, or it would be a hubcap.
    random.seed(3)
    for i in range(26):
        a, r = random.uniform(0, math.tau), random.uniform(6.6, 8.2)
        z = lerp(-1.22, -0.92, (r - 6.4) / 2)
        o = box((math.cos(a) * r, math.sin(a) * r, z), (random.uniform(0.3, 0.9), random.uniform(0.2, 0.5), 0.16), mat(random.choice(('#6a7a9c', '#a9b6d0', '#566488')), 0.4, 0.5), 0.04, (0, 0, a))
    ring((0, 0, -1.72), 3.0, 0.3, hull, (0, 0, 0))
    lathe((0, 0, 0), curve([(2.8, -1.7), (2.2, -2.05), (1.2, -2.2), (0.01, -2.25)]), ooze('#a8ff4a', 2.6))
    light((-10, -14, 6), (0, 0, 0), 2600, 8, '#9fc0ff')
    light((0, -8, -12), (0, 0, 0), 2600, 9, '#8dff6a')
    light((12, 6, 6), (0, 0, 0), 2400, 6, '#c06aff')
    camera(20, 8.2, 84, (0, -0.4), elev=-20)
    render('mother')


# --- lettering ------------------------------------------------------------------------------------------
HOT = [(-1.0, '#ff3d1f'), (-0.2, '#ff7a1a'), (0.5, '#ffc21f'), (1.0, '#fff08a')]
ACID = [(-1.0, '#1f9a2c'), (0.0, '#5fd63a'), (0.9, '#d8ff6a')]
MILK = [(-0.8, '#e8c8ff'), (0.0, '#fff1e0'), (0.8, '#ffffff')]
TITLES = {
    'cow': [('Holy cow!', 1.5, HOT, 0)],
    'udder': [('Udder', 1.25, HOT, 0.72), ('madness!', 1.4, HOT, -0.62)],
    'world': [('Out of this', 0.95, MILK, 0.86), ('world!', 1.75, HOT, -0.42)],
    'max': [('They took', 1.05, MILK, 0.86), ('everything!', 1.5, ACID, -0.48)],
    'bonus': [('The', 0.7, MILK, 1.1), ('Abduction', 1.6, HOT, -0.1)],
}


def word(s, size, stops, z, goo=False, bulge=0.24, seed=1):
    """A poster word: taller at the ends, on a slant, with slime over its shoulders."""
    scaled = [(z + a * size * 0.44, c) for a, c in stops]
    t = text(s.upper(), (0, 0, 0), size * 1.42, None, 0.13 * size, 0.035 * size, spacing=1.14)
    o = bake(t)
    half = max(abs(v.co.x) for v in o.data.vertices)
    mid = (max(v.co.z for v in o.data.vertices) + min(v.co.z for v in o.data.vertices)) / 2
    for v in o.data.vertices:
        u = v.co.x / half
        v.co.z = (v.co.z - mid) * (0.86 + bulge * u * u) + z
    o.data.materials.clear()
    o.data.materials.append(fade(scaled, 0.25, 0.12, 1.0))
    if goo:
        dg = bpy.context.evaluated_depsgraph_get()
        dg.update()
        tree = BVHTree.FromObject(o, dg)
        random.seed(seed)
        lumps, drip, x, front = [], 2, -half + 0.06, -0.13 * size
        while x < half - 0.05:
            hit = tree.ray_cast(Vector((x, front + 0.03, z + 5)), Vector((0, 0, -1)))[0]
            if hit is not None and hit.z > z + size * 0.22:
                r = size * random.uniform(0.045, 0.07)
                lumps.append(ball((x, front + 0.02, hit.z), r, None, (1.3, 1, 0.9), seg=16))
                lumps.append(ball((x, front + 0.12 * size, hit.z + 0.01), r, None, (1.3, 1.6, 0.8), seg=16))
                if drip <= 0:
                    drip = random.randint(3, 6)
                    far = size * random.uniform(0.12, 0.34)
                    thin = size * random.uniform(0.028, 0.04)
                    lumps.append(tube([(x, front - 0.02, hit.z), (x, front - 0.05, hit.z - far * 0.5), (x, front - 0.05, hit.z - far)], thin, None or ooze(), [1.3, 0.8, 1]))
                    lumps.append(ball((x, front - 0.05, hit.z - far), thin * 1.45, None, (1, 0.9, 1.2), seg=16))
                drip -= 1
            x += size * 0.06
        if lumps:
            melt(lumps, ooze('#8dff3c', 0.3), 0.017 * size, 3)
    return half


def shot_letters(name):
    reset(world=('#8a7ab0', 0.7))
    film(1.9, 0.9)
    if name == 'logo':
        word('Xeno', 2.7, HOT, 0.5, True, 0.3, 4)
        # The other half hangs under it on a board.
        plate(rounded(2.1, 0.86, 0.14, 0.95, -1.1), -0.2, 0.2, wood('#5b2a7a', 0.6), 0.05)
        plate(rounded(2.3, 1.06, 0.2, 0.95, -1.1), -0.1, 0.2, gold('#ffc94a'), 0.05)
        t = text('SLOT', (0.95, -0.26, -1.11), 1.12, fade([(-1.45, '#ffc79a'), (-0.95, '#fff6df')], 0.3, 0.2), 0.06, 0.02, spacing=1.12)
        camera(6.6, 4.4, 130, (0, 0.05), elev=0)
    else:
        for i, (s, size, stops, z) in enumerate(TITLES[name]):
            word(s, size, stops, z, stops is not MILK, 0.2, i + 7)
        camera(8.0, 3.9, 115, (0, 0.1), elev=0)
    render(f'letters/{name}')


# --- the desk -------------------------------------------------------------------------------------------
def shot_desk(name):
    """Buttons, seen from the front. The game writes on them."""
    reset(world=('#8a7ab0', 0.8))
    film(1.2)
    if name == 'spin':
        # Xeno's other saucer, from above.
        cyl((0, 0.2, 0), 1.0, 0.3, mat('#dfe6f2', 0.22, 0.75), 0.12, FRONT)
        ring((0, 0.0, 0), 0.94, 0.05, gold('#ffcf62'))
        for i in range(16):
            a = (i + 0.5) / 16 * math.tau
            ball((math.cos(a) * 0.82, 0.02, math.sin(a) * 0.82), 0.055, lamp('#ffd04a', 1.8))
        ring((0, 0.0, 0), 0.7, 0.06, gloss('#e2291c'))
        ball((0, 0.1, 0), 0.66, mat('#4fd62c', 0.12, coat=1.0, sss=0.3, emit=0.25), (1, 0.42, 1))
    elif name == 'knob':
        cyl((0, 0.2, 0), 0.98, 0.3, mat('#dfe6f2', 0.22, 0.75), 0.14, FRONT)
        ball((0, 0.08, 0), 0.78, gloss('#7a2fc0'), (1, 0.3, 1))
    elif name == 'iris':
        # What every crop looks at you with.
        ball((0, 0, 0), 1.0, mat('#0d3a1c', 0.15, coat=1.0), (1, 0.4, 1))
        ball((0, -0.06, 0), 0.9, mat('#59e01f', 0.2, coat=1.0, emit=0.35), (1, 0.4, 1))
        for i in range(26):
            a = i / 26 * math.tau
            tube([(math.cos(a) * 0.45, -0.36, math.sin(a) * 0.45), (math.cos(a) * 0.82, -0.2, math.sin(a) * 0.82)], 0.022, mat('#c8ff5a' if i % 2 else '#1f8a2a', 0.4, emit=0.3))
        ball((0, -0.12, 0), 0.52, mat('#0a0512', 0.06, coat=1.0), (1, 0.62, 1))
        ball((-0.32, -0.42, 0.36), 0.2, lamp('#ffffff', 1.4), (1, 0.3, 1))
        ball((0.3, -0.42, -0.3), 0.1, lamp('#ffffff', 1.1), (1, 0.3, 1))
    elif name == 'coin':
        cyl((0, 0.1, 0), 1.0, 0.24, gold('#ffb92e'), 0.08, FRONT)
        ring((0, -0.02, 0), 0.82, 0.05, gold('#ffe08a'))
        face = gold('#ffdf7a')
        ball((0, 0, 0.12), 0.44, face, (1, 0.3, 0.92))
        ball((0, 0, -0.22), 0.27, face, (1, 0.4, 1))
        for s in (-1, 1):
            ball((s * 0.19, -0.13, 0.08), 0.15, mat('#5a2a08', 0.3, 0.6), (1.05, 0.3, 0.7), (0, 0, 0))
    elif name == 'goo':
        ball((0, 0, 0), 0.9, ooze('#8dff3c', 0.3), (1, 1, 0.94))
    elif name == 'straw':
        tube([(-0.9, 0, -0.1), (0, 0, 0.12), (0.9, 0, -0.05)], 0.09, clay('#ffcf4a', rough=0.6))
    elif name == 'plank':
        box((0, 0, 0), (1.8, 0.2, 0.46), wood(BARN), 0.05)
    else:
        plate(rounded(3.6, 1.5, 0.3), 0, 0.2, mat('#dfe6f2', 0.22, 0.75), 0.12)
        plate(rounded(3.3, 1.2, 0.22), -0.08, 0.2, gloss('#e2291c'), 0.08)
        nails([(s * 1.68, t * 0.63) for s in (-1, 1) for t in (-1, 1)], -0.01, 0.05)
    camera(*((3.8, 1.7) if name == 'tag' else (2.1, 2.1)), 130 if name in ('spin', 'knob', 'tag') else 60)
    render(f'desk/{name}')
