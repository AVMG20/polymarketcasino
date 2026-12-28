"""Who is in the picture: the crops with an eye, the props, the herd, and Xeno in his saucer."""
from xenoslot_kit import *

SYMBOLS = ('ten', 'jack', 'queen', 'king', 'ace', 'bell', 'seven', 'diamond', 'wild', 'bonus')
CROPS = ('ten', 'jack', 'queen', 'king', 'ace', 'diamond')
MOODS = ('rest', 'blink', 'wow')


def lids(mood, upper=46, lower=-56):
    return {'rest': (upper, lower), 'blink': (-14, -10), 'wow': (74, -78)}[mood]


def leaf(points, width, m, y=0.0, fold=0.05, thick=0.03):
    """A leaf along (x, z) points, creased down the middle."""
    line = curve([(x, z) for x, z in points], 6)
    verts, n = [], len(line)
    for i, (x, z) in enumerate(line):
        a, b = line[max(0, i - 1)], line[min(n - 1, i + 1)]
        d = Vector((b[0] - a[0], b[1] - a[1])).normalized()
        t = i / (n - 1)
        w = width * math.sin(math.pi * t ** 0.75) ** 0.8 + 0.008
        for s in (-1, -0.5, 0, 0.5, 1):
            verts.append((x - d.y * w * s, y + fold * abs(s) - 0.05 * math.sin(math.pi * t), z + d.x * w * s))
    o = mesh(verts, [(i * 5 + j, i * 5 + j + 1, i * 5 + j + 6, i * 5 + j + 5) for i in range(n - 1) for j in range(4)], m)
    s = o.modifiers.new('s', 'SOLIDIFY')
    s.thickness = thick
    finish(o, None, 0.01)
    return o


# --- the crops ---------------------------------------------------------------------------
def peas(mood):
    # A pod with three eyes that never agree.
    pod, pea = clay('#3f9e34'), clay('#93dc3f', rough=0.3, coat=0.8)
    prof = lambda k, w: [(x, 0.37 * k * math.cos(x / w * 1.45) ** 0.6) for x in [w * (i / 20 - 1) for i in range(41)]]
    pts = prof(1.15, 0.98)
    body = plate([(x, z * 1.0) for x, z in pts] + [(x, -z * 1.18) for x, z in reversed(pts)], 0.02, 0.3, pod, 0.13)
    spots = [(-0.55, 0.0, 0.29), (0.0, 0.015, 0.35), (0.55, 0.0, 0.29)]
    for x, z, r in spots:
        ball((x, -0.03, z), r * 1.13, pea)
    for i, (x, z, r) in enumerate(spots):
        u, l = lids(mood, (38, 58, 38)[i], -62)
        eye((x, -0.18, z), r * 0.92, clay('#6cc236', rough=0.3, coat=0.8), u, l, (-9, 0, 9)[i])
    # The open pod: a lip above and below.
    for s in (1, -1):
        lip = [(x, z * s * 1.0 + s * 0.02) for x, z in prof(1.0, 1.0)]
        tube([(x, -0.17 + abs(x) * 0.13, z) for x, z in lip], 0.075, clay('#4fb93c'), [0.35 + 0.65 * math.cos(x / 1.0 * 1.5) for x, _ in lip])
    tube([(0.96, 0.05, 0.0), (1.1, 0.02, 0.05), (1.17, 0.0, 0.17)], 0.055, clay('#2f7f2c'), [1.2, 0.9, 1.1])
    tube([(-0.96, 0.05, 0.0), (-1.06, 0.03, -0.03), (-1.13, 0.0, -0.1)], 0.04, clay('#4fb93c'), [1.1, 0.7, 0.2])
    for x, w, l in ((0.9, 0.12, 0.3), (0.86, 0.1, -0.3)):
        leaf([(1.0, 0.03), (x, l * 0.7), (x - 0.25, l * 1.25)], w, clay('#2f8a30'), -0.12)


def tomato(mood):
    red = gloss('#e3261b', rough=0.24)
    body = lathe((0, 0, 0), curve([(0.01, 0.5), (0.22, 0.6), (0.6, 0.55), (0.88, 0.2), (0.86, -0.25), (0.6, -0.62), (0.25, -0.74), (0.01, -0.72)]), red, 144, wave=lambda a, z: 1 + 0.045 * math.cos(a * 5 + 0.6) * (0.4 + 0.6 * abs(z)))
    skin = Skin(body)
    u, l = lids(mood, 40, -60)
    eye((0, -0.62, 0.1), 0.36, gloss('#c21a16', rough=0.24), u, l, -8)
    if mood == 'wow':
        skin.mouth(0, -0.46, 0.27, 0.1, 0.17, teeth=[(0.24, 0.05, 0.5, True), (0.42, 0.05, 0.4, True), (0.62, 0.05, 0.5, True), (0.78, 0.045, 0.4, True)])
    else:
        skin.mouth(0, -0.42, 0.25, -0.05, 0.075, tongue=None, teeth=[(0.72, 0.045, 1.4, True)], corners=0.08)
    green = clay('#3aa53a')
    for i, a in enumerate((-78, -40, 8, 48, 84)):
        k = math.radians(a)
        x, z = math.sin(k), math.cos(k)
        leaf([(0, 0.52), (x * 0.34, 0.56 + z * 0.14), (x * 0.74, 0.44 + z * 0.12 - abs(x) * 0.22)], 0.13, green, -0.42 + abs(x) * 0.3)
    tube([(0, -0.1, 0.5), (0.02, -0.12, 0.72), (0.12, -0.1, 0.86)], 0.08, green, [1.3, 0.8, 1.1])


def corn(mood):
    gold_ = gloss('#ffc21f', rough=0.28)
    core = lathe((0, 0, 0), curve([(0.01, 0.98), (0.2, 0.92), (0.36, 0.66), (0.44, 0.2), (0.45, -0.3), (0.38, -0.8), (0.01, -0.95)]), mat('#d98a14', 0.5))
    skin = Skin(core)
    rows = 15
    for j in range(rows):
        z = lerp(-0.72, 0.9, j / (rows - 1))
        for i in range(-6, 7):
            a = i * 0.262
            t = (z + 0.95) / 1.93
            r = 0.45 * math.sin(math.pi * min(0.985, 0.12 + t * 0.86)) ** 0.42
            x, y = math.sin(a) * r, -math.cos(a) * r
            if (x / 0.4) ** 2 + ((z - 0.28) / 0.36) ** 2 < 1:
                continue
            k = 0.5 + 0.5 * noise.noise(Vector((i * 1.7, j * 1.3, 4)))
            ball((x, y, z), 0.066, gloss(('#ffc21f', '#ffd447', '#f7ae12')[int(k * 2.99)], rough=0.28), (0.95, 0.75, 0.98), (0, 0, a), 16)
    u, l = lids(mood, 52, -46)
    eye((0, -0.42, 0.28), 0.33, clay('#e39a12', rough=0.3, coat=0.8), u, l, 6)
    lipped = Skin(*[o for o in bpy.data.objects if o.type == 'MESH' and o.name.startswith('Sphere')])
    if mood == 'wow':
        lipped.mouth(0, -0.36, 0.17, 0.09, 0.12, teeth=[(0.36, 0.045, 0.45, True), (0.64, 0.045, 0.45, True)])
    else:
        lipped.mouth(0, -0.33, 0.17, 0.0, 0.07, tongue=None, teeth=[(0.42, 0.04, 0.9, True)], corners=-0.03)
    husk, pale = clay('#5cb53a'), clay('#86d24b')
    for s in (-1, 1):
        leaf([(s * 0.1, -0.98), (s * 0.5, -0.55), (s * 0.56, 0.05), (s * 0.8, 0.5)], 0.25, husk, -0.2, 0.1)
        leaf([(s * 0.05, -1.0), (s * 0.34, -0.78), (s * 0.5, -0.4), (s * 0.5, -0.05)], 0.22, pale, -0.42, 0.09)
        leaf([(s * 0.1, -0.95), (s * 0.55, -0.72), (s * 0.86, -0.3), (s * 0.96, -0.02)], 0.17, husk, 0.0, 0.08)
    leaf([(0.0, -1.02), (0.02, -0.82), (-0.03, -0.55)], 0.2, husk, -0.52, 0.05)
    for i in range(7):
        a = -0.75 + i * 0.25
        tube([(a * 0.12, 0, 0.93), (a * 0.25, -0.03, 1.08), (a * 0.5, -0.05, 1.12 + 0.05 * (i % 2))], 0.022, clay('#c9713a'), [1, 0.9, 0.3])


def pumpkin(mood):
    skin_m = clay('#f5760f', rough=0.3, coat=0.7)
    body = lathe((0, 0, -0.08), curve([(0.02, 0.4), (0.25, 0.54), (0.62, 0.5), (0.92, 0.2), (0.97, -0.12), (0.82, -0.48), (0.45, -0.66), (0.02, -0.66)]), skin_m, 180, wave=lambda a, z: 1 - 0.1 * (1 - abs(math.sin(a * 4.5 + math.pi / 4))) ** 1.6)
    skin = Skin(body)
    u, l = lids(mood, 34, -50)
    eye((0, -0.7, 0.13), 0.35, clay('#d95c0a', rough=0.3, coat=0.7), u, l, -14)
    fire = mat('#ffb31f', 0.5, emit=1.7)
    if mood == 'wow':
        lo = lambda u: -0.2 * (1 - (2 * u - 1) ** 2) + 0.1
        hi = lambda u: 0.13 * (2 * u - 1) ** 2 + 0.1
    else:
        lo = lambda u: -0.13 * (1 - (2 * u - 1) ** 2) + 0.1 * (2 * u - 1) ** 2 - 0.02
        hi = lambda u: 0.1 * (2 * u - 1) ** 2 + 0.02
    saw = lambda f, amp, flip: (lambda u: f(u) + amp * (1 if int(u * 7.999) % 2 == flip else 0))
    skin.patch((-0.6, 0.6), lambda u: lo(u) - 0.03, lambda u: hi(u) + 0.03, mat('#5a1606', 0.5), 0.01, about=(0, -0.44), nu=80)
    skin.patch((-0.54, 0.54), saw(lo, 0.07, 1), saw(hi, -0.07, 0), fire, 0.018, about=(0, -0.44), nu=112)
    stem = clay('#5d8c2c')
    tube([(0, 0, 0.36), (0.02, -0.02, 0.62), (0.16, -0.03, 0.82), (0.3, -0.03, 0.84)], 0.12, stem, [1.4, 0.85, 0.75, 1.05])
    leaf([(0.02, 0.48), (-0.32, 0.72), (-0.72, 0.6)], 0.2, clay('#4fa538'), -0.3, 0.08)
    tube([(0.05, -0.2, 0.5), (0.4, -0.36, 0.6), (0.52, -0.4, 0.42), (0.68, -0.36, 0.5), (0.72, -0.34, 0.36)], 0.025, clay('#4fa538'), [1, 1, 0.9, 0.7, 0.4])


def eggplant(mood):
    purple = gloss('#5a1f9e', rough=0.16)
    body = lathe((0, 0, 0), curve([(0.02, 0.62), (0.3, 0.58), (0.42, 0.36), (0.55, 0.02), (0.72, -0.34), (0.66, -0.72), (0.36, -0.94), (0.01, -0.97)]), purple)
    b = body.modifiers.new('lean', 'SIMPLE_DEFORM')
    b.deform_method, b.angle, b.deform_axis = 'BEND', math.radians(-20), 'Y'
    body = bake(body)
    skin = Skin(body)
    u, l = lids(mood, 26, -58)
    eye((0.0, skin.at(0.0, -0.16) + 0.1, -0.14), 0.41, gloss('#47158a', rough=0.18), u, l, 15)
    if mood == 'wow':
        skin.mouth(0.02, -0.68, 0.2, 0.08, 0.11, teeth=[(0.3, 0.045, 0.5, True), (0.7, 0.045, 0.5, True)])
    else:
        skin.mouth(0.02, -0.66, 0.2, 0.06, -0.01, tongue=None, teeth=[(0.24, 0.035, 0.9, False), (0.76, 0.035, 0.9, False)], corners=-0.05)
    green = clay('#47a53c')
    top = [v.co for v in body.data.vertices if v.co.z > 0.5]
    cx = sum(v.x for v in top) / len(top) if top else 0
    cap = ball((cx, 0, 0.5), 0.33, green, (1, 1, 0.6))
    for a in (-1.15, -0.55, 0.05, 0.62, 1.15):
        leaf([(cx + a * 0.12, 0.6), (cx + a * 0.3, 0.4), (cx + a * 0.42, 0.1 + 0.12 * abs(a))], 0.12, green, -0.4 + abs(a) * 0.17)
    tube([(cx, 0, 0.6), (cx + 0.02, -0.02, 0.8), (cx - 0.12, -0.04, 0.97)], 0.09, green, [1.3, 0.85, 1.1])


# --- the props ----------------------------------------------------------------------------
def cowbell(mood):
    brass = gold('#f2a92c')
    def side(k, y):
        w0, w1, z0, z1 = 0.7 * k, 0.4 * k, -0.62, 0.46
        pts = curve([(-w0 * 1.07, z0), (-w0 * 0.98, z0 + 0.14), (-w1 * 1.12, z1 - 0.22), (-w1 * 0.8, z1), (w1 * 0.8, z1), (w1 * 1.12, z1 - 0.22), (w0 * 0.98, z0 + 0.14), (w0 * 1.07, z0)], 5)
        return pts
    b = melt([plate(side(0.97, 0), -0.3, 0.6, brass, 0.2)], brass, 0.03, 12)
    skin = Skin(b)
    plate([(-0.8, -0.68), (0.8, -0.68), (0.77, -0.52), (-0.77, -0.52)], -0.36, 0.72, gold('#ffcf62'), 0.05)
    plate(star(5, 0.27, 0.12, 0, -0.05), skin.at(0, 0) - 0.05, 0.1, gloss('#e3261b'), 0.03)
    ring((0, skin.at(0, 0) - 0.0, -0.05), 0.34, 0.03, gold('#ffdf8a'))
    for s in (-1, 1):
        ball((s * 0.33, skin.at(0.33, 0.3) - 0.01, 0.31), 0.045, gold('#fff0b8'))
    tube([(0, 0, -0.55), (0, 0, -0.76)], 0.05, chrome('#8a8f9d'))
    ball((0, -0.05, -0.8), 0.16, gold('#c98a24'))
    red = clay('#cf2a20', grain=8)
    tube([(-0.26, 0, 0.44), (-0.33, 0, 0.7), (-0.2, 0, 0.93), (0.2, 0, 0.93), (0.33, 0, 0.7), (0.26, 0, 0.44)], 0.1, red, straight=False)
    box((0, -0.1, 0.92), (0.22, 0.1, 0.26), gold('#ffdf8a'), 0.04)


def raygun(mood):
    # It points up and to the left: at the ship.
    red, cream, metal = gloss('#e2291c'), gloss(CREAM), chrome()
    def make():
        ball((0.1, 0, 0.12), 0.4, red, (1.32, 0.8, 0.82))
        for i, r in enumerate((0.36, 0.31, 0.26)):
            cyl((-0.42 - i * 0.15, 0, 0.12), r, 0.05, metal, 0.02, (0, math.pi / 2, 0))
        cyl((-0.6, 0, 0.12), 0.13, 0.7, ooze('#7dff3a', 1.6), 0.02, (0, math.pi / 2, 0))
        cyl((-0.98, 0, 0.12), 0.15, 0.14, metal, 0.04, (0, math.pi / 2, 0), top=0.09)
        ball((-1.1, 0, 0.12), 0.12, lamp('#c8ff6a', 3.2))
        # Fins, a sight, a tank.
        plate([(0.2, 0.38), (0.72, 0.72), (0.86, 0.68), (0.66, 0.24)], -0.05, 0.1, cream, 0.04)
        plate([(-0.12, 0.4), (0.02, 0.62), (0.14, 0.6), (0.2, 0.4)], -0.04, 0.08, metal, 0.03)
        cyl((0.62, 0, 0.12), 0.2, 0.2, metal, 0.05, (0, math.pi / 2, 0), top=0.12)
        ring((0.1, -0.31, 0.12), 0.2, 0.035, gold())
        ball((0.1, -0.3, 0.12), 0.18, ooze('#7dff3a', 0.9), (1, 0.6, 1))
        # Grip and trigger.
        plate([(0.2, -0.08), (0.56, -0.12), (0.8, -0.78), (0.72, -0.88), (0.46, -0.86), (0.38, -0.76)], -0.14, 0.28, cream, 0.09)
        for i in range(3):
            t = i / 2
            tube([(0.4 + t * 0.1, -0.17, -0.38 - t * 0.18), (0.6 + t * 0.08, -0.17, -0.32 - t * 0.18)], 0.03, red)
        tube([(0.24, 0, -0.16), (0.02, 0, -0.24), (0.04, 0, -0.46), (0.36, 0, -0.48)], 0.045, metal)
        tube([(0.2, 0, -0.18), (0.13, 0, -0.28), (0.17, 0, -0.4)], 0.04, gold())
    pivot, _ = grouped(make)
    pivot.rotation_euler = (math.radians(-8), math.radians(33), math.radians(-14))
    pivot.location = (0.06, 0, 0.02)
    pivot.scale = (0.98,) * 3


def brain(mood):
    pink = clay('#ff6fa4', rough=0.3, coat=0.8, bump=0)
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=7, radius=1, location=(0, 0, 0.18))
    o = bpy.context.object
    for v in o.data.vertices:
        p = v.co.copy()
        q = p * 1.7 + Vector((3.1, 0, 1.4))
        w = p * 1.6 + 0.62 * Vector((noise.noise(q), noise.noise(q + Vector((9, 2, 5))), noise.noise(q + Vector((4, 7, 1)))))
        fold = abs(math.sin(w.x * 5.4 + 2.2 * noise.noise(w * 1.9)) * 0.55 + math.sin(w.z * 5.6 + w.y * 2) * 0.45)
        groove = 1 - 0.13 * (1 - min(1, fold * 1.9)) ** 2
        split = 1 - 0.16 * math.exp(-(p.x / 0.06) ** 2) * max(0, p.z + 0.4)
        r = groove * split
        v.co = Vector((p.x * 0.6 * r * (1.02 + 0.1 * math.cos(p.z * 2)), p.y * 0.5 * r, p.z * 0.47 * r + 0.02))
    finish(o, pink)
    u, l = lids(mood, 38, -46)
    eye((0, -0.42, 0.1), 0.27, clay('#e94f8c', rough=0.3, coat=0.8), u, l, 7)
    tube([(0, 0, -0.24), (0.03, 0, -0.42), (-0.02, 0, -0.56)], 0.1, clay('#e25890'), [1.1, 0.9, 1.2])
    # The jar.
    dome = lathe((0, 0, 0), curve([(0.74, -0.58), (0.76, -0.1), (0.74, 0.3), (0.56, 0.72), (0.24, 0.9), (0.01, 0.93)]), glass('#d6a4ff', 0.7))
    lathe((0, 0, 0), [(0.01, -0.5), (0.71, -0.5), (0.71, -0.56)], ooze('#b45cff', 0.6))
    base = gold('#e8a233')
    lathe((0, 0, 0), curve([(0.76, -0.5), (0.84, -0.56), (0.84, -0.62), (0.8, -0.68), (0.88, -0.84), (0.9, -0.94), (0.86, -1.0), (0.01, -1.0)], 5), base)
    ring((0, 0, -0.58), 0.83, 0.05, gold('#ffd77a'), (0, 0, 0))
    for i, c in enumerate(('#ff4a3a', '#ffd24a', '#7dff3a', '#ffd24a', '#ff4a3a')):
        a = math.radians((i - 2) * 24)
        ball((math.sin(a) * 0.87, -math.cos(a) * 0.87, -0.81), 0.062, lamp(c, 1.6))
    cyl((0, 0, 0.94), 0.14, 0.09, base, 0.03)
    ball((0, 0, 1.03), 0.08, gold('#ffd77a'))


# --- the cow ----------------------------------------------------------------------------------
COATS = {
    'plain': ('#fff6ea', '#241a2c', '#ff9fa6', '#f0d9a6'),
    'brown': ('#b9622c', '#fff0d6', '#f7c6a0', '#fbe6b4'),
    'gold': ('#ffbe2e', '#e08a10', '#ffd98a', '#fff3c4'),
    'cosmic': ('#6a35d8', '#ff5ccf', '#8df0ff', '#b8ff5a'),
}


def cow_mats(coat):
    base, spot, muzzle, horn = COATS[coat]
    if coat == 'gold':
        return gold('#ffb52a'), gold('#c9780f'), gold('#ffdc8a'), gold('#fff0b8')
    if coat == 'cosmic':
        return gloss(base, emit=0.25), gloss(spot, emit=0.6), gloss(muzzle, emit=0.2), ooze(horn, 1.0)
    return clay(base), clay(spot), clay(muzzle, rough=0.32), clay(horn)


def cow_head(coat, mood, at=(0, 0, 0), k=1.0, tag=True, pupils=True):
    """Face to us, centred on the eyes. `wow`: moo."""
    base, spot, muzzle, horn = cow_mats(coat)
    X, Y, Z = at
    P = lambda x, y, z: (X + x * k, Y + y * k, Z + z * k)
    head = melt([
        ball(P(0, 0, 0.1), 0.5 * k, base, (1.0, 0.86, 1.02), shape=lambda t: 1.06 if t > 0 else 1.06 - 0.1 * t),
        ball(P(0, -0.06, -0.2), 0.42 * k, base, (0.96, 0.95, 0.9)),
    ], base, 0.025 * k, 8)
    skin = Skin(head)
    if coat != 'gold':
        skin.oval(X + 0.29 * k, Z + 0.14 * k, 0.21 * k, 0.27 * k, spot, 0.022 * k, 0.3)
        skin.oval(X - 0.08 * k, Z + 0.52 * k, 0.12 * k, 0.09 * k, spot, 0.02 * k)
    for s in (-1, 1):
        # Ears, with the pink inside, and horns.
        drop = {'rest': -0.02, 'blink': -0.05, 'wow': 0.1}[mood]
        ball(P(s * 0.66, 0.06, 0.24 + drop), 0.25 * k, base if s < 0 or coat == 'gold' else spot, (1.1, 0.42, 0.6), (0, math.radians(s * (14 - drop * 160)), math.radians(s * 14)))
        ball(P(s * 0.67, -0.03, 0.225 + drop), 0.17 * k, muzzle, (1.1, 0.35, 0.52), (0, math.radians(s * (14 - drop * 160)), math.radians(s * 14)))
        tube([P(s * 0.27, 0, 0.5), P(s * 0.4, -0.02, 0.66), P(s * 0.38, -0.05, 0.84)], 0.085 * k, horn, [1.15, 0.85, 0.3])
    for i, (x, h) in enumerate(((-0.1, 0.1), (0.02, 0.17), (0.13, 0.09))):
        tube([P(x * 0.5, -0.05, 0.56), P(x, -0.28, 0.66 + h * 0.4), P(x * 1.5, -0.38, 0.54 + h * 0.3)], 0.075 * k, base if coat != 'plain' else spot, [1, 1, 0.3])
    nose = ball(P(0, -0.36, -0.34), 0.44 * k, muzzle, (1.12, 0.74, 0.64))
    snout = Skin(nose)
    for s in (-1, 1):
        snout.oval(X + s * 0.2 * k, Z - 0.23 * k, 0.07 * k, 0.05 * k, mat('#7a2b3f' if coat != 'cosmic' else '#1f4a8a', 0.5), 0.004 * k, s * 0.4)
    if mood == 'wow':
        ball(P(0, -0.34, -0.68), 0.33 * k, muzzle, (0.86, 0.8, 0.56))
        ball(P(0, -0.44, -0.6), 0.24 * k, mat('#3a0a1e', 0.3, coat=0.5), (1.12, 0.85, 0.66))
        ball(P(0, -0.58, -0.66), 0.14 * k, gloss('#ff5a70'), (1.1, 0.6, 0.5))
    else:
        snout.line([(X + k * lerp(-0.24, 0.24, i / 10), Z + k * (-0.46 - 0.05 * math.sin(i / 10 * math.pi))) for i in range(11)], 0.016 * k, mat('#8a3246', 0.5), 0.004 * k)
    for s in (-1, 1):
        r = (0.2 if mood == 'wow' else 0.175) * k
        x, z = X + s * 0.215 * k, Z + 0.13 * k
        u, l = lids(mood, 50 if s < 0 else 58, -66)
        eye((x, skin.at(x, z) + 0.05 * k, z), r, base if s < 0 or coat == 'gold' else spot, u, l, s * -6)
        if pupils and mood != 'blink':
            # Not quite the same way.
            px, pz = x + s * 0.035 * k, z + (0.02 if s < 0 else -0.02) * k
            y = skin.at(x, z) + 0.05 * k - r
            ball((px, y + 0.03 * k, pz), (0.075 if mood == 'wow' else 0.1) * k, mat('#120a1c', 0.08, coat=1.0), (1, 0.5, 1.1))
            ball((px - 0.035 * k, y - 0.012 * k, pz + 0.045 * k), 0.026 * k, lamp('#ffffff', 1.5))
    if tag:
        plate([(X + (x * 0.115 + 0.7) * k, Z + (z * 0.15 + 0.13 + drop) * k) for x, z in rounded(2, 2, 0.5)], Y - 0.16 * k, 0.04 * k, gloss('#ffd02e'), 0.015 * k)


def cow(coat, pose, face=None):
    """All of her: `stand` on the grass or `lift` in the beam. About 2 high."""
    base, spot, muzzle, horn = cow_mats(coat)
    hoof = clay('#3a2433') if coat != 'gold' else gold('#c9780f')
    up = pose == 'lift'
    body = ball((0, 0.35, -0.28), 0.6, base, (1.0, 1.15, 0.84))
    skin = Skin(body)
    if coat != 'gold':
        skin.oval(-0.36, -0.2, 0.17, 0.22, spot, 0.02, 0.4)
        skin.oval(0.4, -0.42, 0.13, 0.16, spot, 0.02, -0.3)
    legs = [(-0.36, 0.0, -1), (0.36, 0.0, 1), (-0.4, 0.7, -1), (0.4, 0.7, 1)]
    for i, (x, y, s) in enumerate(legs):
        if up:
            back = y > 0.3
            foot = (x + s * (0.42 if back else 0.34), y - 0.2, -0.78 + (0.26 if back else 0.02))
            knee = (x + s * 0.2, y - 0.05, -0.56 + (0.12 if back else 0))
        else:
            foot, knee = (x, y, -0.98), (x, y, -0.8)
        ball((x, y, -0.46), 0.19, spot if i % 3 == 0 and coat != 'gold' else base)
        tube([(x, y, -0.5), knee, foot], 0.155, base if i % 3 else spot if coat != 'gold' else base, [1.05, 0.95, 0.9])
        d = (Vector(foot) - Vector(knee)).normalized()
        o = cyl(tuple(Vector(foot) + d * 0.04), 0.15, 0.14, hoof, 0.04, d.to_track_quat('-Z', 'Y').to_euler(), top=0.13)
    pink = clay('#ff9fa6') if coat == 'plain' or coat == 'brown' else muzzle
    if up:
        ball((0, 0.1, -0.76), 0.24, pink, (1.1, 0.9, 0.62))
        for s in (-1, 1):
            tube([(s * 0.1, -0.02, -0.84), (s * 0.13, -0.05, -1.0)], 0.045, pink)
    tail = [(0.5, 0.9, 0.0), (0.8, 0.95, 0.15), (0.95, 0.9, 0.5)] if up else [(0.5, 0.9, -0.05), (0.78, 0.95, -0.1), (0.86, 0.9, -0.5)]
    tube(tail, 0.05, base)
    ball(tail[-1], 0.12, spot, (0.8, 0.8, 1.4))
    cow_head(coat, face or ('wow' if up else 'rest'), (0, -0.25, 0.3), 0.95)


def beam_cone(z0, z1, r0, r1, strength=0.9):
    """Light you can see through."""
    m = bpy.data.materials.new('beam')
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out, mix, clear, glow = (nt.nodes.new(n) for n in ('ShaderNodeOutputMaterial', 'ShaderNodeMixShader', 'ShaderNodeBsdfTransparent', 'ShaderNodeEmission'))
    glow.inputs['Color'].default_value = linear('#9dff4a')
    glow.inputs['Strength'].default_value = 1.4
    mix.inputs[0].default_value = strength
    nt.links.new(clear.outputs[0], mix.inputs[1])
    nt.links.new(glow.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs[0])
    return lathe((0, 0.9, 0), [(r0, z0), (r1, z1)], m)


# --- Xeno -------------------------------------------------------------------------------------------
def xeno_head(mood, at=(0, 0, 0), k=1.0, reach=1.0):
    """Moods: rest, blink, wow, joy, rich."""
    skin_m = clay(SKIN, rough=0.3, coat=0.7, mottle=0.1, grain=4)
    dark = clay(SKIN_DARK, rough=0.35)
    X, Y, Z = at
    P = lambda x, y, z: (X + x * k, Y + y * k, Z + z * k)
    head = melt([
        ball(P(0, 0.05, 0.28), 0.78 * k, skin_m, (1.06, 0.84, 0.82)),
        ball(P(0, -0.05, -0.36), 0.44 * k, skin_m, (0.98, 0.86, 0.72)),
        ball(P(0, -0.08, -0.02), 0.55 * k, skin_m, (1.12, 0.9, 0.9)),
    ], skin_m, 0.035 * k, 14)
    skin = Skin(head)
    for x, z, r in ((-0.5, 0.78, 0.09), (-0.3, 0.9, 0.055), (0.52, 0.74, 0.07), (0.36, 0.88, 0.1), (0.64, 0.56, 0.045), (-0.68, 0.56, 0.05)):
        skin.oval(X + x * k, Z + z * k, r * k, r * 0.8 * k, dark, 0.012 * k)
    for s in (-1, 1):
        tip = P(s * 0.62, -0.05, 0.86 + reach * (0.56 if mood != 'wow' else 0.64))
        tube([P(s * 0.28, 0.02, 0.88), P(s * 0.36, 0, 0.88 + reach * 0.32), tip], 0.05 * k, skin_m, [1.4, 0.8, 0.8])
        ball(tip, 0.125 * k, ooze('#ffe14a', 0.9))
    black = mat('#0b0714', 0.05, coat=1.0)
    size = {'wow': 1.12}.get(mood, 1.0)
    for s in (-1, 1):
        x, z = X + s * 0.37 * k, Z + 0.17 * k
        y = skin.at(x, z)
        turn = math.radians(s * 24)
        if mood in ('blink', 'joy'):
            # Shut, or shut with pleasure.
            arc = -0.1 if mood == 'blink' else 0.2
            pts = []
            for i in range(13):
                u = i / 12 * 2 - 1
                a, b = u * 0.27, arc * (1 - u * u) - arc / 2
                pts.append((x + (a * math.cos(turn) + b * math.sin(turn) * 0) * k, z + (b + a * math.tan(turn) * 0.55) * k))
            skin.oval(x, z, 0.3 * k, 0.22 * k, clay('#4cc02f', rough=0.3, coat=0.7), 0.05 * k, turn)
            Skin(head, bpy.context.object).line(pts, 0.04 * k, black, 0.0, [0.4] + [1] * 11 + [0.4])
            continue
        o = ball((x, y + 0.06 * k, z), 0.31 * size * k, black, (1.08, 0.5, 0.82), (0, -turn, math.radians(s * 20)))
        ring((x, y + 0.05 * k, z), 0.31 * size * k, 0.05 * k, clay('#4cc02f', rough=0.3, coat=0.7), (math.pi / 2, -turn, math.radians(s * 20)), (1.08, 0.82, 1))
        for dx, dz, r in ((-0.1, 0.12, 0.062), (0.1, -0.09, 0.032)):
            ball((x + dx * k, y - 0.095 * k * size - (0.02 * k if dx < 0 else 0), z + dz * k), r * k, lamp('#ffffff', 1.4), (1, 0.4, 1.15))
        if mood == 'rich':
            # Half shut: he has a plan.
            shell((x, y + 0.06 * k, z), 0.34 * k, 8, 140, clay('#4cc02f', rough=0.3, coat=0.7), 0.1, -s * 14, (1.08, 0.62, 0.84))
    for s in (-1, 1):
        skin.oval(X + s * 0.06 * k, Z - 0.2 * k, 0.022 * k, 0.04 * k, mat('#1f5a1c', 0.5), 0.003 * k, s * 0.3)
    lip = clay('#43ab2a', rough=0.35)
    M = lambda **a: skin.mouth(X, Z - 0.42 * k, **{**a, **{n: a[n] * k for n in ('w', 'up', 'down', 'corners') if n in a}}, lip=lip)
    if mood == 'wow':
        M(w=0.17, up=0.13, down=0.16, teeth=None)
    elif mood == 'joy':
        M(w=0.33, up=-0.03, down=0.24, corners=0.1)
    elif mood == 'rich':
        M(w=0.33, up=-0.06, down=0.15, corners=0.09, tongue=None, teeth='flat')
    else:
        M(w=0.25, up=-0.045, down=0.075, corners=0.05, tongue=None, teeth=None)


def saucer(part):
    """Two parts, for him to sit between: `hull` in front of him, `dome` over him. 4.4 wide, the rim at z 0."""
    if part == 'dome':
        lathe((0, 0, 0.12), curve([(1.2, 0.0), (1.22, 0.4), (1.14, 0.95), (0.86, 1.52), (0.42, 1.84), (0.01, 1.92)]), glass('#cffff0', 0.55))
        # A window on the glass.
        g = lamp('#ffffff', 1.0)
        for a0, a1, r, w in ((118, 152, 1.03, 0.05), (108, 113, 1.03, 0.05)):
            pts = [(math.cos(math.radians(lerp(a0, a1, i / 10))) * r, -0.9, 0.5 + math.sin(math.radians(lerp(a0, a1, i / 10))) * r * 1.2) for i in range(11)]
            tube(pts, w, g, [0.3] + [1] * 9 + [0.3])
        return
    hull, trim = mat('#eef3fa', 0.24, 0.55, coat=0.5, mottle=0.04, grain=2), gloss('#e2291c')
    lathe((0, 0, 0), curve([(1.18, 0.16), (1.28, 0.2), (1.38, 0.14), (1.62, 0.04), (2.12, -0.12), (2.22, -0.2), (2.18, -0.29), (1.85, -0.42), (1.35, -0.58), (0.98, -0.66), (0.9, -0.66)], 6), hull, 160)
    lathe((0, 0, 0), curve([(1.44, 0.135), (1.6, 0.095), (1.86, 0.02), (1.9, -0.02)], 5), trim, 160)
    ring((0, 0, 0.17), 1.25, 0.075, gold(), (0, 0, 0))
    ring((0, 0, -0.2), 2.2, 0.06, gold('#ffcf62'), (0, 0, 0))
    for i in range(18):
        a = i / 18 * math.tau + 0.17
        ball((math.cos(a) * 2.04, math.sin(a) * 2.04, -0.335), 0.1, lamp('#ffd04a', 1.7))
    ring((0, 0, -0.66), 0.92, 0.09, trim, (0, 0, 0))
    lathe((0, 0, 0), curve([(0.86, -0.66), (0.7, -0.78), (0.4, -0.84), (0.01, -0.86)]), ooze('#a8ff4a', 2.2))
    for s in (-1, 1):
        # Landing legs, tucked in.
        tube([(s * 1.3, -0.5, -0.5), (s * 1.5, -0.62, -0.72)], 0.06, chrome())
        ball((s * 1.52, -0.64, -0.77), 0.12, hull, (1.2, 1, 0.5))


def xeno_hand():
    """Three fingers, waving; the arm runs down from it."""
    m = clay(SKIN, rough=0.3, coat=0.7, mottle=0.1, grain=4)
    melt([
        ball((0, 0, 0), 0.2, m, (1, 0.7, 1)),
        *[ball((math.sin(a) * 0.42, -0.03, math.cos(a) * 0.4), 0.115, m) for a in (-0.75, 0.0, 0.75)],
        *[tube([(0, 0, 0.05), (math.sin(a) * 0.24, 0, math.cos(a) * 0.24), (math.sin(a) * 0.42, -0.03, math.cos(a) * 0.4)], 0.085, m, [1, 0.8, 1.15]) for a in (-0.75, 0.0, 0.75)],
        tube([(0, 0, 0), (0.05, 0.02, -0.4), (-0.03, 0.05, -0.95)], 0.12, m, [0.9, 0.85, 1.1]),
    ], m, 0.022, 6)


# --- the bonus ----------------------------------------------------------------------------------------
GOO = {2: '#8dff3c', 5: '#38c8ff', 10: '#ff4fd0'}


def drum(times):
    """A barrel of something that should not be opened."""
    c = GOO[times]
    steel = mat('#4a3f66', 0.35, 0.6, mottle=0.12, grain=5)
    lathe((0, 0, 0), curve([(0.01, 0.62), (0.6, 0.62)], 2) + [(0.64, 0.6), (0.64, 0.24), (0.68, 0.2), (0.64, 0.16), (0.64, -0.24), (0.68, -0.28), (0.64, -0.32), (0.64, -0.72), (0.6, -0.76), (0.01, -0.76)], steel)
    ring((0, 0, 0.6), 0.62, 0.06, chrome('#a9a2c8'), (0, 0, 0))
    ring((0, 0, -0.74), 0.62, 0.05, chrome('#a9a2c8'), (0, 0, 0))
    lathe((0, 0, 0), [(0.65, 0.12), (0.655, 0.1), (0.655, -0.18), (0.65, -0.2)], gloss('#ffd02e'), 160)
    random.seed(times)
    goo = [ball((0, 0, 0.62), 0.56, ooze(c), (1, 1, 0.3))]
    for i in range(9):
        a = math.radians(-150 + i * 15 + random.uniform(-4, 4))
        far = random.uniform(0.15, 0.62) if i % 2 else random.uniform(0.1, 0.3)
        x, y = math.cos(a) * 0.68, math.sin(a) * 0.68
        goo.append(tube([(x * 0.7, y * 0.7, 0.66), (x, y, 0.6), (x * 1.02, y * 1.02, 0.6 - far)], 0.085, ooze(c), [0.9, 1, 1.15]))
        goo.append(ball((x * 1.02, y * 1.02, 0.6 - far), 0.11, ooze(c)))
    for x, z, r in ((-0.2, 0.78, 0.17), (0.16, 0.76, 0.22), (0.02, 0.86, 0.12)):
        goo.append(ball((x, -0.1, z), r, ooze(c)))
    melt(goo, ooze(c), 0.028, 5)


def draw(name, mood='rest'):
    """One reel symbol in its -1.1 to 1.1 box."""
    if name == 'wild':
        # His own movie star.
        plate(star(14, 1.1, 0.84, 0, 0.04), 0.55, 0.14, gloss('#ffb31f'), 0.03)
        cyl((0, 0.5, 0.04), 0.84, 0.16, gloss('#e2291c'), 0.05, FRONT)
        cyl((0, 0.42, 0.04), 0.72, 0.1, gloss('#7a1fb0'), 0.04, FRONT)
        xeno_head({'rest': 'rich', 'blink': 'blink', 'wow': 'joy'}[mood], (0, 0, 0.14), 0.74, 0.66)
        sign('WILD', -0.72, '#e2291c', 1.7)
        return
    if name == 'bonus':
        beam_cone(0.86, -0.98, 0.3, 0.98, 0.5)
        def ship():
            lathe((0, 0, 0), curve([(0.01, 0.3), (0.2, 0.26), (0.3, 0.1)]), ooze('#7dffe0', 0.5))
            lathe((0, 0, 0), curve([(0.28, 0.12), (0.4, 0.08), (0.82, -0.03), (0.84, -0.09), (0.5, -0.2), (0.01, -0.22)]), chrome('#c9d3e6'))
            ring((0, 0, -0.05), 0.83, 0.04, gloss('#e2291c'), (0, 0, 0))
            for i in range(12):
                a = i / 12 * math.tau + 0.26
                ball((math.cos(a) * 0.68, math.sin(a) * 0.68, -0.15), 0.06, lamp('#ffd04a', 1.8))
        pivot, _ = grouped(ship)
        pivot.location, pivot.rotation_euler = (0, 0.6, 0.94), (math.radians(-14), 0, 0)
        pivot2, _ = grouped(lambda: cow('plain', 'lift'))
        pivot2.location, pivot2.scale, pivot2.rotation_euler = (0, 0, 0.02), (0.76,) * 3, (0, math.radians(8 if mood == 'rest' else -8), 0)
        sign('BONUS', -0.78, '#2f9a2c', 1.9)
        return
    {'ten': peas, 'jack': tomato, 'queen': corn, 'king': pumpkin, 'ace': eggplant, 'bell': cowbell, 'seven': raygun, 'diamond': brain}[name](mood)


def sign(word, z, color, w):
    plate(rounded(w, 0.5, 0.12, 0, z), -1.02, 0.1, gold('#ffc94a'), 0.03)
    plate(rounded(w - 0.1, 0.4, 0.08, 0, z), -1.06, 0.1, gloss(color), 0.02)
    # Flat paint with a hard shadow: it has to read at 60 px.
    for d, y, m in ((0.03, -1.1, mat('#1f0b35', 0.6)), (0, -1.13, mat('#ffffff', 0.5, emit=0.6))):
        text(word, (d, y, z - 0.01 - d), 0.58, m, 0.012, 0.0, spacing=1.2)


# Where the crops' eyes are on the picture (x, z, radius), for the game's irises.
EYES = {
    'ten': [(-0.55, 0.0, 0.267), (0.0, 0.015, 0.322), (0.55, 0.0, 0.267)],
    'jack': [(0, 0.1, 0.36)],
    'queen': [(0, 0.28, 0.33)],
    'king': [(0, 0.13, 0.35)],
    'ace': [(0.0, -0.14, 0.41)],
    'diamond': [(0, 0.1, 0.27)],
}
SIZE = {'ten': 1.13, 'jack': 1.08, 'king': 1.06, 'ace': 1.04, 'diamond': 1.04, 'bonus': 0.95}
TILT = {'ten': 27, 'jack': 0, 'queen': -9, 'king': 0, 'ace': 0, 'bell': 9, 'seven': 0, 'diamond': 0, 'wild': 0, 'bonus': 0}
