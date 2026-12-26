"""What every machine model shares: the piece being modelled (level, golden skin), tilted faces to
mount screens and bulbs on, slot cabinets, signs, stools, and the anchors the client's overlays read."""
import bpy, math, os
from mathutils import Matrix, Vector
from lib import *


class S:
    """The piece being modelled."""
    slug = ''
    level = 1
    gold = False
    accent = '#ffffff'
    #: The small picture for the menus: moving parts are modelled in, signs stay off.
    icon = False
    lights = []
    screens = []
    sign = None


def start(slug, accent, level, golden, icon=False):
    S.slug, S.accent, S.level, S.gold, S.icon = slug, accent, level, golden, icon
    S.lights, S.screens, S.sign = [], [], None


def scr(gx, gy, z):
    """A floor point in the client's px, local to the footprint's back corner."""
    return (gx - gy) * 32, (gx + gy) * 16 - z


def anchors():
    """The manifest extras: bulbs `x,y …`, reel windows `x,y,cx,cy,w,h …` (cx, cy = one px down the glass), sign `gx,gy,z,w,h`."""
    out = {}
    if S.lights:
        out['lights'] = ' '.join(f'{x:.1f},{y:.1f}' for x, y in S.lights)
    if S.screens:
        out['screens'] = ' '.join(','.join(f'{v:.3g}' if abs(v) < 2 else f'{v:.1f}' for v in s) for s in S.screens)
    if S.sign:
        out['sign'] = ','.join(f'{v:.3g}' for v in S.sign)
    return out


# ── materials ──────────────────────────────────────────────────────────────

def rich_gold(): return mat('#ffb62e', 0.3, 0.86, emit=0.05)
def body(c, rough=None):
    """A machine's main colour: gold in the golden skin."""
    return rich_gold() if S.gold else lacquer(c) if rough is None else mat(c, rough, coat=0.2)
def trim(c=None):
    """Edges and frames: gold from level 4, the accent as enamel on a golden machine."""
    if S.gold:
        return lacquer(S.accent)
    if S.level >= 4:
        return gold()
    return plastic(c) if c else chrome()
def metal():
    return gold() if S.gold or S.level >= 4 else chrome()
def statue(c):
    """A hero's main colour: cast in gold in the golden skin."""
    return rich_gold() if S.gold else plastic(c)
def bulb_mat(c='#ffd873'): return mat(c, 0.4, emit=1.1)


# ── shapes ─────────────────────────────────────────────────────────────────

def noink(*objs):
    """Too small for an ink line."""
    c = bpy.data.collections.get('noink')
    if not c:
        c = bpy.data.collections.new('noink')
        bpy.context.scene.collection.children.link(c)
    for o in objs:
        for item in (o if isinstance(o, (list, tuple)) else [o]):
            if item.name not in c.objects:
                c.objects.link(item)
    return objs[0] if len(objs) == 1 else objs


def side(points, gx, w, m, bevel=0.02, segments=3):
    """A profile seen from the side [(gy, z px), …], `w` tiles wide from gx: curved cabinets, lecterns, ramps."""
    n = len(points)
    verts = [(gx, -y, z * PX) for y, z in points] + [(gx + w, -y, z * PX) for y, z in points]
    area = sum(points[i][0] * points[(i + 1) % n][1] - points[(i + 1) % n][0] * points[i][1] for i in range(n))
    ring = list(range(n)) if area > 0 else list(range(n))[::-1]
    faces = [ring, [i + n for i in ring[::-1]]]
    for k in range(n):
        a, b = ring[k], ring[(k + 1) % n]
        faces.append((b, a, a + n, b + n))
    me = bpy.data.meshes.new('side')
    me.from_pydata(verts, [], faces)
    me.validate()
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new('side', me)
    bpy.context.collection.objects.link(o)
    bpy.context.view_layer.objects.active = o
    if bevel:
        b = o.modifiers.new('bevel', 'BEVEL')
        b.width = bevel
        b.segments = segments
        b.limit_method = 'ANGLE'
        b.angle_limit = math.radians(40)
    for p in me.polygons:
        p.use_smooth = True
    me.materials.append(m)
    return o


def arc(cx, cy, rx, ry, a0, a1, steps=14):
    """Points on an ellipse (degrees), for profiles and slabs."""
    return [(cx + rx * math.cos(math.radians(a0 + (a1 - a0) * i / steps)), cy + ry * math.sin(math.radians(a0 + (a1 - a0) * i / steps))) for i in range(steps + 1)]


def rrect(x, y, w, h, r, ry=None, steps=6):
    """A rounded rectangle [(x, y), …]; ry for axes in different units."""
    ry = r if ry is None else ry
    r, ry = min(r, w / 2.001), min(ry, h / 2.001)
    return arc(x + w - r, y + ry, r, ry, -90, 0, steps) + arc(x + w - r, y + h - ry, r, ry, 0, 90, steps) + arc(x + r, y + h - ry, r, ry, 90, 180, steps) + arc(x + r, y + ry, r, ry, 180, 270, steps)


def star(cx, cy, r, inner=0.45, points=5, ry=None, spin=0):
    ry = r if ry is None else ry
    out = []
    for i in range(points * 2):
        k = inner if i % 2 else 1
        a = math.pi / 2 + i * math.pi / points + math.radians(spin)
        out.append((cx + math.cos(a) * r * k, cy + math.sin(a) * ry * k))
    return out


_font = {}


def lettering(text, size, m, depth=0.03, bevel=0.006):
    """Raised letters standing at the origin, facing +gy; `size` in px. Move them with `place`."""
    path = os.path.join(ROOT, 'node_modules/@fontsource/lilita-one/files/lilita-one-latin-400-normal.woff')
    cu = bpy.data.curves.new('text', 'FONT')
    cu.font = bpy.data.fonts.load(path, check_existing=True)
    cu.body = text
    cu.size = size * PX * 1.35
    cu.align_x = 'CENTER'
    cu.align_y = 'CENTER'
    cu.extrude = depth / 2
    cu.bevel_depth = bevel
    cu.materials.append(m)
    o = bpy.data.objects.new('text', cu)
    bpy.context.collection.objects.link(o)
    o.matrix_world = Matrix.Rotation(math.radians(90), 4, 'X')
    return o


class made:
    """Collects the objects modelled inside the `with` block."""
    def __enter__(self):
        self.before = set(bpy.data.objects)
        self.objs = []
        return self

    def __exit__(self, *_):
        bpy.context.view_layer.update()
        self.objs = [o for o in bpy.data.objects if o not in self.before]

    def place(self, gx, gy, z, scale=1.0, rz=0, rx=0, ry=0):
        """Move what was modelled round the origin to a floor point: scaled, then turned (degrees)."""
        m = Matrix.Translation(at(gx, gy, z)) @ Matrix.Rotation(math.radians(rz), 4, 'Z') @ Matrix.Rotation(math.radians(ry), 4, 'Y') @ Matrix.Rotation(math.radians(rx), 4, 'X') @ Matrix.Scale(scale, 4)
        for o in self.objs:
            o.matrix_world = m @ o.matrix_basis
        return self


def capsule(a, b, r, m, r2=None):
    """A rounded limb between floor points a and b (gx, gy, z px)."""
    p, q = at(*a), at(*b)
    r2 = r if r2 is None else r2
    d = q - p
    n = max(2, int(d.length / 0.02))
    cu = bpy.data.curves.new('limb', 'CURVE')
    cu.dimensions = '3D'
    cu.bevel_depth = 1
    cu.bevel_resolution = 8
    s = cu.splines.new('POLY')
    steps = 8
    pts = []
    for i in range(steps + 1):
        t = i / steps * math.pi / 2
        pts.append((p - d.normalized() * r * math.cos(t), r * math.sin(t)))
    for i in range(1, steps + 1):
        t = i / steps * math.pi / 2
        pts.append((q + d.normalized() * r2 * math.sin(t), r2 * math.cos(t)))
    s.points.add(len(pts) - 1)
    for sp, (co, rad) in zip(s.points, pts):
        sp.co = (*co, 1)
        sp.radius = max(rad, 0.0004)
    o = bpy.data.objects.new('limb', cu)
    bpy.context.collection.objects.link(o)
    cu.materials.append(m)
    s.use_smooth = True
    return o


def taper(points, radii, m):
    """A smooth tube whose thickness changes along the way: tentacles, tails, horns."""
    cu = bpy.data.curves.new('taper', 'CURVE')
    cu.dimensions = '3D'
    cu.bevel_depth = 1
    cu.bevel_resolution = 7
    cu.use_fill_caps = True
    s = cu.splines.new('NURBS')
    s.points.add(len(points) - 1)
    s.order_u = min(4, len(points))
    s.use_endpoint_u = True
    s.resolution_u = 14
    for sp, p, r in zip(s.points, points, radii):
        sp.co = (*at(*p), 1)
        sp.radius = r
    o = bpy.data.objects.new('taper', cu)
    bpy.context.collection.objects.link(o)
    cu.materials.append(m)
    return o


class Face:
    """An upright plane facing the viewer's left, its top-left at (gx, gy, z), leaning back `tilt` degrees.
    Things on it are placed in px: u right, v down, `out` tiles off the plane."""

    def __init__(self, gx, gy, z, tilt=0):
        self.gx, self.gy, self.z, self.tilt = gx, gy, z, tilt
        self.s, self.c = math.sin(math.radians(tilt)), math.cos(math.radians(tilt))

    def pt(self, u, v, out=0.0):
        return (self.gx + u / 32, self.gy + v * PX * self.s + out * self.c, self.z - v * self.c + out / PX * self.s)

    def _lean(self, o):
        return turn(o, self.gx, self.gy, self.z, rx=-self.tilt) if self.tilt else o

    def shape(self, points, out, thick, m, bevel=0.008, segments=2):
        """A plate [(u, v), …] whose front lies `out` in front of the plane."""
        return self._lean(panel([(self.gx + u / 32, self.z - v) for u, v in points], self.gy + out, thick, m, bevel, segments))

    def plate(self, u, v, w, h, out, thick, m, r=3, bevel=0.008):
        return self.shape(rrect(u, v, w, h, r), out, thick, m, bevel)

    def frame(self, u, v, w, h, out, tube_r, m, r=3):
        """A rounded rim round a rectangle."""
        return tube([self.pt(a, b, out) for a, b in rrect(u, v, w, h, r, steps=4)], tube_r, m, cyclic=True, smooth=False)

    def disc(self, u, v, r, out, thick, m, bevel=0.01):
        return self.shape(arc(u, v, r, r, 0, 360, 40)[:-1], out, thick, m, bevel)

    def ball(self, u, v, r, out, m):
        x, y, z = self.pt(u, v, out)
        return ball(x, y, z, r / 45.25, m)

    def bulb(self, u, v, r=1.5, out=0.02, c='#ffd873'):
        x, y, z = self.pt(u, v, out)
        S.lights.append(scr(x, y, z))
        return ball(x, y, z, r / 45.25 * 1.15, bulb_mat(c))

    def bulbs(self, a, b, n, r=1.5, out=0.02, colors=('#ffd873',)):
        """n bulbs from (u, v) a to b."""
        for i in range(n):
            t = i / max(1, n - 1)
            self.bulb(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, r, out, colors[i % len(colors)])

    def text(self, text, u, v, size, out, m, depth=0.03):
        o = lettering(text, size, m, depth)
        x, y, z = self.pt(u, v, out)
        o.matrix_world = Matrix.Translation(at(x, y, z)) @ Matrix.Rotation(math.radians(90 - self.tilt), 4, 'X')
        return o


def floor_bulb(gx, gy, z, r=1.5, c='#ffd873'):
    S.lights.append(scr(gx, gy, z))
    return ball(gx, gy, z, r / 45.25 * 1.15, bulb_mat(c))


# ── what a machine stands on ───────────────────────────────────────────────

#: In the menus' picture a table fills the frame itself, without the mat it stands on.
NO_MAT = ('roulette', 'dice', 'blackjack', 'three-card-poker', 'baccarat', 'casino-holdem', 'magichands', 'mines', 'hilo')


def ground(w, d, c=None):
    """The mat of a modest machine, the lit plinth of a showpiece. Returns the height to build from."""
    c = c or S.accent
    if S.icon and S.slug in NO_MAT:
        return .4
    if S.level >= 4 or S.gold and S.level >= 3:
        h = 5 if S.level >= 5 else 3.5
        slab(rrect(.02, .02, w - .04, d - .04, .12), 0, h, lacquer(darken(c, .62) if not S.gold else darken(c, .3)), .02)
        slab(rrect(.055, .055, w - .11, d - .11, .1), h - .2, .8, mat(darken(c, .4), .6), .006)
        tube([(x, y, h - .4) for x, y in rrect(.03, .03, w - .06, d - .06, .12, steps=5)], .014, gold(), cyclic=True, smooth=False)
        if S.level >= 5:
            # A light strip along the front edges.
            n = int(w * 5)
            for i in range(n):
                floor_bulb(.14 + (w - .28) * i / (n - 1), d - .015, h * .48, 1.05)
            for i in range(int(d * 5) - 1):
                floor_bulb(w - .015, d - .14 - (d - .28) * i / max(1, int(d * 5) - 2), h * .48, 1.05)
        return h + .6
    slab(rrect(.03, .03, w - .06, d - .06, .12), 0, 1.0, mat(darken(c, .5), .75), .008)
    slab(rrect(.07, .07, w - .14, d - .14, .09), .8, .5, mat(darken(c, .34), .8), .004)
    if S.level >= 2:
        noink(tube([(x, y, 1.2) for x, y in rrect(.085, .085, w - .17, d - .17, .08, steps=5)], .009, gold() if S.level >= 3 else mat(lighten(c, .25), .5), cyclic=True, smooth=False))
    return 1.4


def stool(gx, gy, z0, top, seat, leg=None, r=.13):
    leg = leg or metal()
    cyl(gx, gy, z0, r * .82, 1.2, leg, .008)
    cyl(gx, gy, z0 + 1, .028, top - z0 - 3, leg, 0)
    noink(torus(gx, gy, z0 + (top - z0) * .4, r * .55, .012, leg))
    cyl(gx, gy, top - 3.2, r, 3.2, seat, .03)


def chips(gx, gy, z, n, c, r=.07):
    """A stack of n chips."""
    for i in range(n):
        noink(cyl(gx + (.008 if i % 2 else 0), gy, z + i * 1.15, r, 1.05, plastic(c if i % 2 == 0 else lighten(c, .35)), .006, verts=28))


def sign_board(gx, gy, z, w, h, frame, face=None, bulbs=0, depth=.12, r=5):
    """A name sign; the client letters it (`S.sign`). `w` tiles, `h` px."""
    f = Face(gx, gy, z + h)
    f.plate(0, 0, w * 32, h, 0, depth, frame, r)
    f.plate(2.4, 2.4, w * 32 - 4.8, h - 4.8, .014, .03, face or mat('#1c1030', .3, coat=.4), r - 2)
    if not S.icon:
        S.sign = (gx, gy, z, w, h)
    if bulbs:
        f.bulbs((3, 0), (w * 32 - 3, 0), bulbs, 1.5, -.01)
        f.bulbs((3, h), (w * 32 - 3, h), bulbs, 1.5, .0)
    return f
