"""
Walls. One segment is one tile of wall on the line gy = .5 (axis y) or
gx = .5 (axis x), its body .16 behind that line. Rooms wear any skin, so the
wall itself is a **shading sprite**: grey clay lit by parallel light, evened
out so a flat face is exactly 50% grey. The client paints the colours and
paper, then lays this over them (`hard-light`): mouldings, panels and soft
shadows in any colour. What hangs on the walls is rendered in full colour.
"""
import lib
from decor_kit import *

TALL, LOW, THICK = 82, 18, .16
CLAY = '#a8a8a8'


def _sun(loc, aim, energy, size, color):
    """Parallel light from where the studio's area lights stand: every tile of wall gets the same."""
    l = bpy.data.lights.new('sun', 'SUN')
    l.energy = energy / 90
    l.angle = math.radians(38)
    o = bpy.data.objects.new('sun', l)
    bpy.context.scene.collection.objects.link(o)
    o.rotation_euler = (Vector(aim) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()


def shading(name, w, d, height, probe, level=.5):
    """Render the clay without ink, then scale it so `probe` (a flat spot, floor point) reads `level` grey."""
    import numpy as np
    keep, lib._light = lib._light, _sun
    try:
        render('rooms', name, w, d, height, 0)
    finally:
        lib._light = keep
    path = os.path.join(ROOT, 'public', 'floor', 'rooms', f'{name}.webp')
    img = bpy.data.images.load(path, check_existing=False)
    img.colorspace_settings.name = 'Non-Color'
    iw, ih = img.size
    px = np.empty(iw * ih * 4, dtype=np.float32)
    img.pixels.foreach_get(px)
    px = px.reshape(ih, iw, 4)
    ox, oy = d * 32 + MARGIN, height + MARGIN
    x = round((ox + (probe[0] - probe[1]) * 32) * RES)
    y = ih - round((oy + (probe[0] + probe[1]) * 16 - probe[2]) * RES)
    ref = px[y - 4:y + 5, x - 4:x + 5, :3].mean()
    gray = np.clip(px[:, :, :3].mean(axis=2) / ref * level, 0, 1)
    for c in range(3):
        px[:, :, c] = gray
    img.pixels.foreach_set(px.ravel())
    img.filepath_raw = path
    img.file_format = 'WEBP'
    img.save(filepath=path, quality=88)
    lib._manifest('rooms', name, {
        'w': (w + d) * 32 + MARGIN * 2, 'h': (w + d) * 16 + height + MARGIN * 2, 'ox': ox, 'oy': oy,
        'v': hashlib.sha1(open(path, 'rb').read()).hexdigest()[:8]
    })


def for_axis(axis, model):
    if axis == 'y':
        model()
        return
    with turned(.5, .5, rz=90):
        model()


def moulding(z, h, out, m, x0=-1, x1=2, bevel=.012):
    box(x0, .5 - THICK, z, x1 - x0, THICK + out, h, m, bevel, 3)


def tall_wall(panels):
    m = mat(CLAY, .85)
    box(-1, .5 - THICK, 0, 3, THICK, TALL, m, 0)
    # The floor in front bounces and holds a contact shadow, but isn't part of the picture.
    moulding(0, 6.4, .045, m)
    moulding(6.4, 1.4, .03, m)
    if panels:
        moulding(30.6, 2.6, .05, m)
        moulding(29.4, 1.2, .025, m)
        for i in (-1, 0, 1):
            # A raised-and-fielded panel per tile.
            for x, z, w, h in ((i + .1, 11, .8, 1.4), (i + .1, 25.6, .8, 1.4)):
                box(x, .49, z, w, .035, h, m, .008)
            for x in (i + .1, i + .865):
                box(x, .49, 11, .035, .035, 16, m, .008)
            box(i + .175, .49, 14.2, .65, .024, 9.6, m, .016, 3)
        moulding(68.6, 1.6, .03, m)
    moulding(74.4, 3, .035, m)
    moulding(77.4, 2.4, .06, m)
    moulding(79.8, 2.4, .085, m)
    box(-1, .5 - THICK - .03, TALL, 3, THICK + .13, 4, m, .02, 3)


def low_wall():
    m = mat(CLAY, .85)
    box(-1, .5 - THICK, 0, 3, THICK, LOW, m, 0)
    moulding(0, 3.6, .035, m)
    for i in (-1, 0, 1):
        for z in (5.6, 14):
            box(i + .1, .49, z, .8, .03, 1.1, m, .006)
        for x in (i + .1, i + .87):
            box(x, .49, 5.6, .03, .03, 9.5, m, .006)
    moulding(LOW - 1.4, 1.4, .03, m)
    box(-1, .5 - THICK - .04, LOW, 3, THICK + .09, 4, m, .035, 4)


def pillar(h):
    m = mat(CLAY, .85)
    a = .34
    box(a - .03, a - .03, 0, .24, .24, 8, m, .02)
    box(a, a, 8, .18, .18, h - 8, m, .025, 4)
    box(a - .02, a - .02, h - 5, .22, .22, 2, m, .015)
    box(a - .045, a - .045, h, .27, .27, 4, m, .025, 3)
    if h > 40:
        for x, y, w, d in ((a + .05, a + .175, .08, .02), (a + .175, a + .05, .02, .08)):
            box(x, y, 14, w, d, h - 26, m, .008)


# ── what hangs on them (full colour) ───────────────────────────────────────

FRONT = .5


def frame(x0, z0, x1, z1, t, out, m, depth=.05):
    """A picture frame: four mitred bars round x0..x1, z0..z1, t tiles wide."""
    h = t / PX
    for a in ((x0, z0, x1 - x0, h), (x0, z1 - h, x1 - x0, h)):
        box(a[0], FRONT, a[1], a[2], out + depth, a[3], m, .012, 3)
    for x in (x0, x1 - t):
        box(x, FRONT, z0, t, out + depth, z1 - z0, m, .012, 3)


def window(view=0):
    """A tall arched window: deep reveal, the city by night behind it, muntins, a sill with velvet drapes tied back."""
    cream, g = mat('#fff3dc', .45, coat=.3), gold()
    x0, x1, z0, spring = .17, .83, 37, 60
    r = (x1 - x0) / 2
    cx = .5
    arch = lambda k, n=20: [(cx + math.cos(math.pi * i / n) * r * k, spring + math.sin(math.pi * i / n) * r * k * .62 / PX) for i in range(n + 1)]
    shape = [(cx - r, z0), (cx + r, z0)] + arch(1)
    panel(shape, FRONT + .012, .02, mat('#141f55', .3, emit=.9), 0)
    with ink():
        lower = [(cx - r, z0), (cx + r, z0), (cx + r, 50), (cx - r, 50)]
        panel(lower, FRONT + .016, .004, mat('#4a3aa0', .5, emit=.8), 0)
        panel([(cx - r, z0), (cx + r, z0), (cx + r, 43), (cx - r, 43)], FRONT + .02, .004, mat('#a357b0', .5, emit=.8), 0)
        import random
        rnd = random.Random(5)
        x = cx - r + .01
        while x < cx + r - .05:
            w = rnd.uniform(.06, .12)
            h = rnd.uniform(5, 13)
            w = min(w, cx + r - x)
            box(x, FRONT + .02, z0, w, .006, h, mat('#1c1440', .7, emit=.5), 0)
            for k in range(int(h / 2.6)):
                for j in range(2):
                    if rnd.random() < .55:
                        box(x + w * (.18 + .4 * j), FRONT + .026, z0 + 1.6 + k * 2.4, w * .24, .004, 1.2, glow('#ffd77a', 1.4), 0)
            x += w + .008
        limb((cx + .14, FRONT + .02, 64), (cx + .14, FRONT + .028, 64), .06, glow('#fff3cf', 1.4))
        for sx, sz in ((-.2, 57), (-.08, 66), (.0, 56), (-.17, 63), (.22, 56)):
            ball(cx + sx, FRONT + .024, sz, .011, glow('#ffffff', 1.6))
    # Muntins and the frame.
    for x in (cx,):
        box(x - .014, FRONT + .02, z0, .028, .025, spring - z0 + r * .62 / PX, cream, .004)
    for z in (48.5, spring):
        box(cx - r, FRONT + .02, z - .55, 2 * r, .025, 1.1, cream, .004)
    tube([(x, FRONT + .035, z) for x, z in [(cx - r, z0)] + arch(1)[::-1] + [(cx + r, z0)]], .036, cream)
    tube([(x, FRONT + .065, z) for x, z in [(cx - r * 1.06, z0)] + arch(1.07)[::-1] + [(cx + r * 1.06, z0)]], .014, g)
    ball(cx, FRONT + .07, spring + r * .66 / PX, .038, g)
    box(x0 - .07, FRONT, z0 - 2.6, x1 - x0 + .14, .11, 2.8, cream, .015)


def sconce():
    g = gold()
    limb((.5, FRONT, 47), (.5, FRONT + .035, 47), .062, g)
    lathe(.5, FRONT + .03, 41, [(0, 0), (.03, 1.4), (.045, 6), (.03, 11), (0, 12)], g, 24)
    for s in (-1, 1):
        tube([(.5, FRONT + .04, 46), (.5 + s * .08, FRONT + .09, 43.6), (.5 + s * .15, FRONT + .1, 45.6), (.5 + s * .15, FRONT + .1, 48.6)], .015, g)
        cyl(.5 + s * .15, FRONT + .1, 48.4, .038, 1, g, .004, verts=20)
        cyl(.5 + s * .15, FRONT + .1, 49.4, .02, 4, mat('#fff6e2', .5, emit=.3), .003, verts=16)
        with ink(.6):
            lathe(.5 + s * .15, FRONT + .1, 51.6, [(.075, 0), (.045, 8.4), (.04, 8.4), (.07, .2), (.075, 0)], mat('#ffe9bd', .8, emit=.95), 32)
        with ink():
            ball(.5 + s * .15, FRONT + .1, 55, .032, glow('#fff6d8', 2))
    ball(.5, FRONT + .035, 54.4, .024, g)


def picture(n):
    g = gold()
    x0, x1, z0, z1 = (.14, .86, 41, 65) if n not in (3, 5) else (.22, .78, 38.5, 67)
    frame(x0, z0, x1, z1, .055, .02, g)
    y = FRONT + .012
    sky = ('#1f8f8b', '#ffe3b3', '#ff9a5c', '#fff4de', '#27418f', '#b3243f')[n]
    box(x0 + .03, FRONT, z0 + 1, x1 - x0 - .06, .012, z1 - z0 - 2, mat(sky, .7, emit=.12), 0)
    cx, cz = (x0 + x1) / 2, (z0 + z1) / 2
    def flat(pts, c, lift=.004):
        panel(pts, y + lift, .004, mat(c, .7, emit=.12), 0)
    def dot(x, z, r, c, lift=.004, squash=1):
        flat([(x + math.cos(i / 20 * math.tau) * r, z + math.sin(i / 20 * math.tau) * r / PX * squash) for i in range(20)], c, lift)
    with ink():
        if n == 0:
            for dx, dz, a, pips in ((-.12, -1.5, .25, ((0, 0), (-1, -1), (1, 1))), (.13, 1.6, -.3, ((-1, -1), (1, 1), (-1, 1), (1, -1), (0, 0)))):
                r = .115
                rot = lambda u, v: (cx + dx + u * math.cos(a) - v * math.sin(a), cz + dz + (u * math.sin(a) + v * math.cos(a)) / PX)
                flat([rot(-r, -r), rot(r, -r), rot(r, r), rot(-r, r)], '#fff6e6', .006)
                for u, v in pips:
                    p = rot(u * r * .55, v * r * .55)
                    dot(p[0], p[1], .019, '#e0263f', .012)
        elif n == 1:
            for s in (-1, 1):
                dot(cx + s * .1, cz - 4, .082, '#d81f3c', .006)
                dot(cx + s * .1 - .025, cz - 3, .02, '#ff8fa4', .012)
                flat([(cx + s * .1 - .008, cz - 1.6), (cx + s * .1 + .008, cz - 1.6), (cx + .05, cz + 8), (cx + .035, cz + 8)], '#3a7d3e', .008)
            flat([(cx + .04, cz + 8), (cx + .13, cz + 9.4), (cx + .21, cz + 6), (cx + .11, cz + 5)], '#5cc258', .01)
        elif n == 2:
            dot(cx + .08, cz + 1, .11, '#ffe9a6', .006)
            flat([(x0 + .05, z0 + 2), (x1 - .05, z0 + 2), (x1 - .05, cz - 1), (cx + .1, cz - 4), (cx - .1, cz + 1), (x0 + .05, cz - 3)], '#c2503f', .008)
            flat([(x0 + .05, z0 + 2), (x1 - .05, z0 + 2), (x1 - .05, cz - 7), (cx, cz - 4), (x0 + .05, cz - 7)], '#7c2f4a', .012)
            flat([(cx - .2, cz - 6), (cx - .06, cz + 3), (cx + .08, cz - 6)], '#ffb84d', .01)
        elif n == 3:
            flat([(cx, cz - 8), (cx + .16, cz + 1.4), (cx + .15, cz + 5), (cx + .08, cz + 6.6), (cx, cz + 3.4), (cx - .08, cz + 6.6), (cx - .15, cz + 5), (cx - .16, cz + 1.4)], '#d81f3c', .006)
            for s in (-1, 1):
                dot(cx + s * .17, cz + s * 9.4, .024, '#2a1b30', .006)
        elif n == 4:
            dot(cx + .16, cz + 6, .055, '#fff3cf', .006)
            flat([(x0 + .05, z0 + 2), (x1 - .05, z0 + 2), (x1 - .05, cz - 5), (cx + .1, cz - 4), (cx - .1, cz - 6), (x0 + .05, cz - 5)], '#17296b', .012)
            flat([(cx - .17, cz - 3.4), (cx + .13, cz - 3.4), (cx + .08, cz - 7), (cx - .12, cz - 7)], '#8a4a2a', .01)
            flat([(cx - .03, cz - 3), (cx - .03, cz + 8), (cx + .12, cz - 2)], '#fff6e6', .01)
            flat([(cx - .05, cz - 2.4), (cx - .05, cz + 6), (cx - .15, cz - 2.4)], '#ff8a5c', .01)
        else:
            dot(cx, cz - 9, .15, '#f7bd3c', .006, .9)
            dot(cx, cz + 1, .12, '#f7bd3c', .008)
            for s in (-1, 1):
                flat([(cx + s * .115, cz + 2), (cx + s * .1, cz + 8.4), (cx + s * .02, cz + 5)], '#f7bd3c', .008)
                dot(cx + s * .045, cz + 1.8, .017, '#2a1b30', .014)
            flat([(cx - .02, cz - .8), (cx + .02, cz - .8), (cx, cz - 2)], '#d81f3c', .014)
            flat([(cx - .07, cz + 6), (cx + .07, cz + 6), (cx + .085, cz + 11), (cx + .03, cz + 8.6), (cx, cz + 11.6), (cx - .03, cz + 8.6), (cx - .085, cz + 11)], '#fff3cf', .012)
    # A brass picture light over it.
    limb((cx, FRONT, z1 + 2), (cx, FRONT + .1, z1 + 3.4), .011, g)
    limb((cx - .14, FRONT + .1, z1 + 3.4), (cx + .14, FRONT + .1, z1 + 3.4), .024, g)


PICTURES = 6
WALLS = {}
for ax in 'yx':
    # name: (model, w, h, height px, probe point, grey of the probe)
    WALLS[f'wall-{ax}-panels'] = ((lambda a: lambda: for_axis(a, lambda: tall_wall(True)))(ax), 1, 1, 90, (.5, .5, 50), .5 if ax == 'y' else .4)
    WALLS[f'wall-{ax}-plain'] = ((lambda a: lambda: for_axis(a, lambda: tall_wall(False)))(ax), 1, 1, 90, (.5, .5, 50), .5 if ax == 'y' else .4)
    WALLS[f'low-{ax}'] = ((lambda a: lambda: for_axis(a, low_wall))(ax), 1, 1, 28, (.5, .5, 10), .5 if ax == 'y' else .4)
WALLS['pillar-tall'] = (lambda: pillar(TALL + 6), 1, 1, 100, (.43, .54, 40), .5)
WALLS['pillar-low'] = (lambda: pillar(LOW + 6), 1, 1, 40, (.43, .52, 15), .5)

HANGINGS = {}
for ax in 'yx':
    HANGINGS[f'window-{ax}'] = ((lambda a: lambda: for_axis(a, window))(ax), 1, 1, 86)
    HANGINGS[f'sconce-{ax}'] = ((lambda a: lambda: for_axis(a, sconce))(ax), 1, 1, 86)
    for n in range(PICTURES):
        HANGINGS[f'art-{ax}-{n}'] = ((lambda a, k: lambda: for_axis(a, lambda: picture(k)))(ax, n), 1, 1, 86)
