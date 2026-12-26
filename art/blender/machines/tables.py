"""The tables: live card tables, roulette, craps, hi-lo, the gem dig and the magic hands stage.
Dealers are drawn by the client behind the table (before the sprite), so nothing modelled behind a dealer may
cross them on screen: signs hang at z 66 or higher."""
from .kit import *
from . import heroes as H

RED, INKY = '#e11d48', '#231a35'


def kidney(inset=0.0, rx=1.38, ry=1.02, cx=1.5, gy=.42, steps=28):
    """The half-moon of a card table, straight side to the dealer."""
    pts = arc(cx, gy + inset * .6, rx - inset, ry - inset, 0, 180, steps)
    return [(x, y) for x, y in pts]


def card(gx, gy, z, rank_red=False, rz=0, w=.17, h=.24, back=None, pip=True):
    """A playing card lying on the felt."""
    with made() as c:
        slab(rrect(-w / 2, -h / 2, w, h, .025, steps=3), 0, .7, mat(back or '#fffaf0', .45), .002, 1)
        if back:
            noink(slab(rrect(-w / 2 + .025, -h / 2 + .025, w - .05, h - .05, .015, steps=2), .6, .3, mat(lighten(back, .3), .5), 0))
        elif pip:
            m = mat(RED if rank_red else INKY, .5)
            noink(slab([(0, -.075), (.055, -.005), (0, .065), (-.055, -.005)] if rank_red else star(0, 0, .065, .6, 4), .6, .3, m, 0))
    c.place(gx, gy, z, 1, rz=rz)
    return c


def chip_tray(gx, gy, z, w=.62, d=.2):
    box(gx - w / 2, gy, z, w, d, 1.8, mat('#1f1830', .4), .01)
    colors = ['#ef4444', '#3b82f6', '#22c55e', '#f59e0b', '#f8f4ff', '#a855f7']
    for i, c in enumerate(colors):
        x = gx - w / 2 + (i + .5) * w / 6
        noink(capsule((x, gy + .045, z + 2), (x, gy + d - .045, z + 2), .038, plastic(c)))


def shoe(gx, gy, z, c='#2b2140', rz=0):
    with made() as m:
        side([(-.13, 0), (.13, 0), (.13, 2.5), (-.08, 8), (-.13, 8)], -.09, .18, lacquer(c), .012)
        noink(slab([(-.065, .1), (.065, .1), (.065, .19), (-.065, .19)], .6, .8, mat('#fffaf0', .5), .001))
        noink(tube([(-.09, -.13, 8), (.09, -.13, 8)], .012, metal()))
    m.place(gx, gy, z, 1, rz=rz)


def felt_ring(gx, gy, z, r, m, t=.012):
    return noink(torus(gx, gy, z, r, t, m))


def table_top(outline, inner, top, felt_c, wood_c, base=None, z0=1.4, rail_c='#4a2622', rail=.058):
    """A table: pedestal, apron, padded rail and felt. `outline` / `inner` are floor polygons, `top` the felt's height."""
    if base:
        for pts in base:
            slab(pts, z0, top - 6 - z0, wood(darken(wood_c, .2)) if not S.gold else rich_gold(), .03)
            slab([(p[0], p[1]) for p in grow(pts, 1.12)], z0, 2.4, metal(), .01)
    slab(outline, top - 7, 7, wood(wood_c) if not S.gold else rich_gold(), .03, 4)
    if S.level >= 3 or S.gold:
        noink(tube([(x, y, top - 4.4) for x, y in grow(outline, 1.004)], .014, gold() if not S.gold else lacquer(S.accent), cyclic=True, smooth=False))
    slab(inner, top - .6, .8, mat(felt_c, .9, sheen=.15), 0)
    tube([(x, y, top + .6) for x, y in mid(outline, inner)], rail, mat(rail_c, .42, coat=.35) if not S.gold else lacquer(darken(S.accent, .15)), cyclic=True, smooth=False)


def grow(pts, k):
    cx = sum(p[0] for p in pts) / len(pts)
    cy = sum(p[1] for p in pts) / len(pts)
    return [(cx + (x - cx) * k, cy + (y - cy) * k) for x, y in pts]


def mid(a, b):
    return [((p[0] + q[0]) / 2, (p[1] + q[1]) / 2) for p, q in zip(a, b)]


def pendant(gx, gy0, gy, z, shade, bar):
    """A shaded lamp hanging off a crossbar over the table."""
    tube([(gx, gy0, bar), (gx, gy - .06, bar + 3), (gx, gy, bar - 1), (gx, gy, z + 9)], .016, metal())
    lathe(gx, gy, z, [(.21, 0), (.2, 1.4), (.1, 7), (.045, 9.5), (0, 9.6)], lacquer(shade) if not S.gold else rich_gold())
    noink(torus(gx, gy, z + .3, .2, .014, metal()))
    noink(cyl(gx, gy, z - .4, .17, 1, mat('#ffe6a0', .4, emit=1.8), 0))
    S.lights.append(scr(gx, gy, z - 1))


def gantry(z0, x0, x1, top, c, lamps=(), lamp_gy=.62, lamp_z=62, gy=.09):
    """Two posts and a crossbar behind the dealer, lamps on arms."""
    post = metal() if S.level >= 4 or S.gold else brass()
    for x in (x0, x1):
        cyl(x, gy, z0, .075, 2.4, post, .008)
        cyl(x, gy, z0, .034, top - z0, post, 0)
        ball(x, gy, top + 1.5, .058, post)
    tube([(x0, gy, top - 3), (x1, gy, top - 3)], .028, post)
    for x in lamps:
        pendant(x, gy, lamp_gy, lamp_z, c, top - 3)


def name_sign(gx, w, z, h, c, bulbs=9, gy=.17):
    return sign_board(gx, gy, z, w, h, body(c), bulbs=bulbs if S.level >= 4 else 0, depth=.14)


def seat_at(i, n=5):
    a = .3 + i / (n - 1) * (math.pi - .6)
    return 1.5 + math.cos(a) * 1.42, .42 + math.sin(a) * 1.22, a


def card_table(felt, rail, wood_c, outline, inner, base, sign_c, lay, crest):
    """A live table: five stools, a dealer's side, `lay(top)` puts the game on the felt, `crest()` tops the sign."""
    lv = S.level
    z0 = ground(3, 2, felt)
    top = 18
    seat = velvet(darken(S.accent, .05)) if not S.gold else lacquer(S.accent)
    for i in range(5):
        x, y, _ = seat_at(i)
        stool(x, y, z0, 13, seat)
    if S.icon:
        with made() as big:
            crest(0, 0, 0)
        big.place(1.5, .56, top - 1, 2.2, rz=12)
    elif lv >= 3:
        # Either side of the dealer's face, never in front of it.
        gantry(z0, .3, 2.7, 82 if lv == 3 else 86, sign_c, (.72, 2.66), .52, 60)
    if lv >= 4:
        name_sign(.42, 2.16, 72, 17, sign_c, 10)
        if lv >= 5:
            crest(1.5, .12, 89)
    table_top(outline, inner, top, felt, wood_c, base, z0, rail)
    if lv >= 5:
        pts = outline
        for i in range(2, len(pts) - 2, 3):
            x, y = pts[i]
            floor_bulb(1.5 + (x - 1.5) * 1.008, .42 + (y - .42) * 1.012, top - 4.4, 1.25)
    lay(top + .3)


def betting(top, n_cards=2, ring='#ffe08a', lines=None):
    """A betting circle a seat, cards and chips once the table is worth it."""
    lv = S.level
    colors = ['#ef4444', '#3b82f6', '#22c55e', '#f59e0b', '#a855f7']
    for i in range(5):
        x, y, a = seat_at(i)
        px, py = 1.5 + (x - 1.5) * .7, .42 + (y - .42) * .66
        felt_ring(px, py, top, .085, mat(ring, .5, emit=.25))
        turned = 90 - math.degrees(a)
        if lv >= 2:
            cx, cy = 1.5 + (x - 1.5) * .47, .42 + (y - .42) * .44
            for k in range(n_cards):
                o = (k - (n_cards - 1) / 2)
                card(cx + o * .1 * math.sin(a), cy - o * .06 * math.cos(a), top + k * .5, (i + k) % 2 == 0, turned - o * 14, .15, .21)
        if lv >= 2 and (lv >= 4 or i % 2 == 0):
            chips(px, py, top, 2 + (i * 2 + lv) % 4, colors[i], .062)


def blackjack():
    def lay(z):
        line = mat('#ffe08a', .5, emit=.3)
        noink(tube([(1.5 + math.cos(a) * .74, .46 + math.sin(a) * .34, z) for a in [i / 20 * math.pi for i in range(21)]], .013, line))
        chip_tray(1.5, .5, z)
        betting(z)
        if S.level >= 2:
            shoe(2.2, .62, z, '#b91c1c')
        card(.95, .6, z, True, 8)
        card(1.08, .62, z + .5, False, -8)
    def crest(x, y, z):
        dx = .27 if S.icon else .17
        big_card(x - dx, y, z, 'A', False, 14)
        big_card(x + dx, y + .03, z, 'K', True, -14)
    card_table('#0c8f60', '#4a2622', '#8a4b2c', kidney(), kidney(.13), [rrect(.95, .6, 1.1, .5, .2)], '#0d6e4c', lay, crest)


def big_card(gx, gy, z, rank, red, lean, h=26, back=None):
    """A giant card standing on a sign."""
    with made() as c:
        w = h * .7
        f = Face(-w / 64, 0, h)
        f.plate(0, 0, w, h, 0, .05, mat(back or '#fffaf0', .3, coat=.5) if not S.gold else rich_gold(), 3)
        ink = mat(RED if red else INKY, .4, coat=.4) if not S.gold else lacquer(S.accent)
        if rank:
            f.text(rank, w / 2, h * .36, h * .5, .012, ink, .02)
            suit(f, w / 2, h * .75, h * .13, red, ink)
        else:
            f.frame(w * .14, h * .1, w * .72, h * .8, .01, .012, gold(), 2)
    c.place(gx, gy, z - 1, 1, ry=lean)


def suit(f, u, v, r, heart, m):
    if heart:
        pts = [(u + 1.15 * r * math.sin(t) ** 3, v - r * (.82 * math.cos(t) - .32 * math.cos(2 * t) - .13 * math.cos(3 * t))) for t in [i / 24 * math.tau for i in range(24)]]
        noink(f.shape(pts, .016, .02, m, .001))
    else:
        pts = [(u + 1.1 * r * math.sin(t) ** 3, v + r * (.8 * math.cos(t) - .3 * math.cos(2 * t) - .12 * math.cos(3 * t)) - r * .2) for t in [i / 24 * math.tau for i in range(24)]]
        noink(f.shape(pts, .016, .02, m, .001))
        noink(f.shape([(u, v), (u + r * .45, v + r * 1.1), (u - r * .45, v + r * 1.1)], .016, .02, m, .001))


def three_card_poker():
    def shape(k):
        c = [(2.88 - k, .42 + k * .6), (2.86 - k, .84), (2.26 - k * .5, 1.42 - k * .85), (.74 + k * .5, 1.42 - k * .85), (.14 + k, .84), (.12 + k, .42 + k * .6)]
        return c
    def lay(z):
        chip_tray(1.5, .5, z)
        for i, (r, a) in enumerate([(False, 16), (True, 0), (False, -16)]):
            card(1.36 + i * .14, .88 + abs(i - 1) * .02, z + i * .4, r, a, .2, .28)
        betting(z, 3, '#f0abfc')
        if S.level >= 2:
            shoe(2.3, .62, z, '#7c3aed')
    def crest(x, y, z):
        for dx, r, red, lean in ((-.27, 'Q', False, 20), (.27, 'A', False, -20), (0, 'K', True, 0)):
            big_card(x + dx, y + (.05 if lean == 0 else 0), z - abs(lean) * .1, r, red, lean, 24)
    card_table('#5a4fd8', '#2a1d5c', '#5d3b82', shape(0), shape(.13), [rrect(.9, .6, 1.2, .5, .1)], '#4338ca', lay, crest)


def baccarat():
    def shape(k):
        # A long table with rounded ends and a dip where the dealer works.
        rx, ry = 1.4 - k, .56 - k * .9
        right = arc(2.28, .95, .6 - k, .53 - k, -90, 90, 12)
        left = arc(.72, .95, .6 - k, .53 - k, 90, 270, 12)
        notch = [(1.05 + (.02 if k else 0), .42 + k * .65), (1.2, .5 + k * .65), (1.8, .5 + k * .65), (1.95 - (.02 if k else 0), .42 + k * .65)]
        return right + left + notch
    def lay(z):
        blue, red, green = mat('#2f6df6', .8), mat('#ff5a5f', .8), mat('#22b573', .8)
        for x, m in ((.86, blue), (1.66, red)):
            noink(slab(rrect(x, .72, .48, .3, .05), z - .1, .35, m, 0))
            felt_frame(x, .72, .48, .3, z + .1)
        noink(slab(rrect(1.4, .78, .2, .18, .04), z - .1, .35, green, 0))
        for i, (x, r) in enumerate(((1.0, True), (1.2, False), (1.8, False), (2.0, True))):
            card(x, .87, z + .3 + (i % 2) * .4, r, 6 - (i % 2) * 12, .18, .25)
        betting(z, 0, '#ffd27a')
        chip_tray(1.5, .56, z, .5, .14)
        if S.level >= 2:
            shoe(2.42, .68, z, '#111827')
    def crest(x, y, z):
        crown(x, y, z)
    card_table('#a3182f', '#2b1512', '#5a2a1c', shape(0), shape(.12), [rrect(.5, .74, .5, .4, .15), rrect(2.0, .74, .5, .4, .15)], '#7f1020', lay, crest)


def felt_frame(x, y, w, h, z, c='#fff3cf'):
    return noink(tube([(a, b, z) for a, b in rrect(x, y, w, h, .05, steps=3)], .008, mat(c, .6, emit=.2), cyclic=True, smooth=False))


def crown(gx, gy, z, s=1.0):
    m = rich_gold()
    with made() as c:
        n = 7
        lathe(0, 0, 0, [(0, 0), (.24, 0), (.25, 3), (.23, 6), (0, 6)], m)
        for i in range(n):
            a = i / n * math.tau + .22
            x, y = math.cos(a) * .22, math.sin(a) * .22
            H.cone(x, y, 5, .085, 13, m, rx=-math.sin(a) * -12, ry=math.cos(a) * 12)
            noink(ball(x * 1.25, y * 1.25, 18.5, .036, mat('#ff4d6d' if i % 2 else '#7dd3fc', .15, coat=1, emit=.3)))
            noink(ball(math.cos(a + .4) * .248, math.sin(a + .4) * .248, 3, .024, mat('#ef4444', .2, coat=1)))
        ball(0, 0, 7, .19, velvet('#b3243f') if not S.gold else lacquer(S.accent), .8)
    c.place(gx, gy, z, s)


def casino_holdem():
    def shape(k):
        return arc(2.3, .93, .58 - k, .51 - k, -90, 90, 14) + arc(.7, .93, .58 - k, .51 - k, 90, 270, 14)
    def lay(z):
        # The board: five community cards.
        felt_frame(.93, .74, 1.14, .33, z)
        for i in range(5):
            card(1.05 + i * .225, .9, z + .1, i % 2 == 0, 0, .19, .27, back='#1e40af' if i > 2 and S.level < 3 else None)
        chip_tray(1.5, .5, z, .5, .14)
        betting(z, 0, '#93c5fd')
        if S.level >= 2:
            for i in (0, 2, 4):
                x, y, a = seat_at(i)
                cx, cy = 1.5 + (x - 1.5) * .56, .42 + (y - .42) * .84
                if i != 2:
                    card(cx, .98, z, False, 80, .14, .2, back='#ef4444')
            chips(2.3, .72, z, 4, '#f8f4ff')
            # The dealer button.
            noink(cyl(1.5, 1.14, z, .055, 1.2, mat('#fffaf0', .3), .006))
    def crest(x, y, z):
        for dx, r, red, lean in ((-.18, 'A', True, 12), (.18, 'A', False, -12)):
            big_card(x + dx, y + (.04 if dx > 0 else 0), z, r, red, lean, 26)
        if not S.icon:
            chips(x - .62, y, z, 7, '#ef4444', .1)
            chips(x + .62, y, z, 5, '#22c55e', .1)
    card_table('#1d5bd8', '#16181f', '#3c2a26', shape(0), shape(.12), [rrect(.62, .72, .5, .42, .18), rrect(1.88, .72, .5, .42, .18)], '#1e3a8a', lay, crest)


# ── roulette ───────────────────────────────────────────────────────────────

def roulette():
    lv = S.level
    z0 = ground(3, 2, '#c0262f')
    top = 18
    if S.icon:
        return roulette_icon(z0, top)
    if lv >= 3:
        gantry(z0, .3, 2.7, 82 if lv == 3 else 86, '#c0262f', (.5, 2.4), .66, 60)
    if lv >= 4:
        name_sign(.5, 2.0, 72, 17, '#a3182f', 10)
        if lv >= 5:
            # A wheel of fortune's crest: a little gold wheel on the sign.
            with made() as w:
                H.facing(0, 0, 0, .3, .07, rich_gold())
                for i in range(12):
                    a0, a1 = i / 12 * math.tau, (i + 1) / 12 * math.tau
                    noink(panel([(0, 0), (math.cos(a0) * .25, math.sin(a0) * .25 / PX), (math.cos(a1) * .25, math.sin(a1) * .25 / PX)], .015, .02, mat('#1a1424' if i % 2 else '#e11d48', .4, coat=.4), 0))
                noink(H.facing(0, .03, 0, .1, .03, rich_gold()))
            w.place(1.5, .14, 100, 1, rz=24)
    out, inn = rrect(.08, .5, 2.84, 1.36, .34), rrect(.2, .62, 2.6, 1.12, .24)
    table_top(out, inn, top, '#128a50', '#8a4b2c' if lv < 4 else '#6b2f22', [rrect(.4, .85, .6, .62, .15), rrect(2.0, .85, .6, .62, .15)], z0, '#4a2622')
    # The bowl the wheel turns in.
    gx, gy = .74, 1.16
    lathe(gx, gy, top - 1, [(0, 0), (.5, 0), (.54, 2), (.54, 6.4), (.52, 7.8), (.47, 7.8), (.43, 5.6), (.4, 4), (0, 3.6)], wood('#7a3b1e') if not S.gold else rich_gold())
    noink(torus(gx, gy, top + 6.8, .497, .018, gold()))
    # The layout: zero and 36 numbers.
    z = top + .2
    x0, y0, cw, ch = 1.52, .8, .1, .235
    noink(slab(rrect(x0 - .17, y0 - .02, .17 + cw * 12 + .03, ch * 3 + .04, .03), z - .1, .3, mat('#f4f1ea', .7), 0))
    noink(slab([(x0 - .15, y0), (x0 - .012, y0), (x0 - .012, y0 + ch * 3), (x0 - .15, y0 + ch * 3)], z, .5, mat('#1fae5e', .7), 0))
    for i in range(12):
        for j in range(3):
            red = (i + j) % 2 == 0
            noink(slab([(x0 + i * cw + .008, y0 + j * ch + .01), (x0 + (i + 1) * cw - .008, y0 + j * ch + .01), (x0 + (i + 1) * cw - .008, y0 + (j + 1) * ch - .01), (x0 + i * cw + .008, y0 + (j + 1) * ch - .01)], z, .5, mat('#e02a3a' if red else '#1a1626', .7), 0))
    if lv >= 2:
        for x, y, n, c in ((1.72, .92, 3, '#3b82f6'), (2.12, 1.16, 5, '#f59e0b'), (2.42, .92, 4, '#22c55e'), (1.92, 1.4, 2, '#f8f4ff')):
            chips(x, y, z + .5, n + (lv >= 4), c, .06)
    if lv >= 5:
        for i in range(0, len(out), 2):
            x, y = out[i]
            if x + y > 2.4:
                floor_bulb(1.5 + (x - 1.5) * 1.006, 1.18 + (y - 1.18) * 1.012, top - 4.4, 1.25)


def roulette_icon(z0, top):
    """The menus' picture: the wheel, big, on the end of a table."""
    from . import parts
    table_top(rrect(.3, .02, 2.5, 1.96, .5), rrect(.42, .14, 2.26, 1.72, .4), top, '#128a50', '#8a4b2c', [rrect(.7, .4, 1.7, 1.2, .3)], z0, '#4a2622')
    with made() as m:
        lathe(0, 0, 0, [(0, 0), (.5, 0), (.54, 2), (.54, 6.4), (.52, 7.8), (.47, 7.8), (.43, 5.6), (.4, 4), (0, 3.6)], wood('#7a3b1e'))
        noink(torus(0, 0, 7.8, .497, .018, gold()))
        with made() as wheel:
            parts.rotor()
        wheel.place(0, 0, 6, 1, rz=12)
        ball(.2, .28, 10, .035, mat('#ffffff', .15, coat=1, emit=.2))
    m.place(1.22, 1.0, top - 1, 1.66)
    z = top + .2
    for i in range(3):
        for j in range(5):
            noink(slab([(2.2 + i * .15, .32 + j * .27), (2.33 + i * .15, .32 + j * .27), (2.33 + i * .15, .57 + j * .27), (2.2 + i * .15, .57 + j * .27)], z, .5, mat('#e02a3a' if (i + j) % 2 else '#1a1626', .7), 0))
    for x, y, n, c in ((2.42, .62, 5, '#3b82f6'), (2.4, 1.32, 8, '#f59e0b'), (2.24, 1.66, 4, '#f8f4ff')):
        chips(x, y, z + .5, n, c, .13)


# ── craps ──────────────────────────────────────────────────────────────────

def big_die(gx, gy, z, s, c, pips, rz=20, rx=0, ry=0, value=(5, 3, 6)):
    """A die standing at (gx, gy, z): `value` = top, +gy, +gx faces."""
    spots = {1: [(0, 0)], 2: [(-1, -1), (1, 1)], 3: [(-1, -1), (0, 0), (1, 1)], 4: [(-1, -1), (1, -1), (-1, 1), (1, 1)], 5: [(-1, -1), (1, -1), (0, 0), (-1, 1), (1, 1)], 6: [(-1, -1), (-1, 0), (-1, 1), (1, -1), (1, 0), (1, 1)]}
    with made() as d:
        h = s / PX
        box(-s / 2, -s / 2, -h / 2, s, s, h, c, s * .2, 6)
        k = s * .25
        for face, n in enumerate(value):
            for a, b in spots[n]:
                r = s * .1
                if face == 0:
                    o = ball(a * k, b * k, h / 2, r, pips, .25)
                elif face == 1:
                    o = ball(a * k, s / 2, b * k / PX, r, pips)
                    o.scale.y = .25
                else:
                    o = ball(s / 2, a * k, b * k / PX, r, pips)
                    o.scale.x = .25
                noink(o)
    d.place(gx, gy, z, 1, rz=rz, rx=rx, ry=ry)


def dice():
    lv = S.level
    z0 = ground(2, 2, '#1f8f4c')
    top = 17
    white, red = (mat('#fffdf7', .15, coat=1), mat('#e11d48', .15, coat=1)) if not S.gold else (rich_gold(), lacquer(S.accent))
    dots, wdots = mat('#1c1030', .3) if not S.gold else lacquer(darken(S.accent, .3)), mat('#ffffff', .3) if not S.gold else rich_gold()
    if S.icon:
        big_die(.66, 1.24, 37, .74, white, dots, 24, value=(5, 3, 6))
        big_die(1.52, 1.04, 35, .64, red, wdots, -16, value=(6, 4, 2))
    elif lv >= 3:
        gantry(z0, .22, 1.78, 80, '#1f8f4c')
        if lv >= 4:
            sign_board(.3, .17, 66, 1.4, 17, body('#157a3e'), bulbs=7, depth=.14)
        else:
            tube([(.3, .09, 77), (1.7, .09, 77)], .01, gold())
        big_die(1.0 if lv < 5 else .72, .1, 88 if lv < 4 else 91, .42, white, dots, 24, value=(5, 3, 6))
        if lv >= 5:
            big_die(1.3, .1, 91, .42, red, wdots, -14, value=(6, 4, 2))
    out, inn = rrect(.08, .52, 1.84, 1.4, .42), rrect(.21, .65, 1.58, 1.14, .3)
    for x in (.42, 1.58):
        for y in (.86, 1.56):
            lathe(x, y, z0, [(0, 0), (.09, 0), (.1, 2), (.055, 5), (.085, 9), (.085, 11), (0, 11)], wood('#6b3620') if not S.gold else rich_gold())
    slab(out, 9, 7.5, wood('#9a5630') if not S.gold else rich_gold(), .035, 4)
    slab(inn, top - 1, .9, mat('#17a05a', .9, sheen=.15), 0)
    # The high padded wall round the tub.
    ring = mid(out, inn)
    for h, r, m in ((17, .06, wood('#9a5630') if not S.gold else rich_gold()), (20.6, .068, mat('#5a2622', .42, coat=.35) if not S.gold else lacquer(darken(S.accent, .15)))):
        tube([(x, y, h) for x, y in ring], r, m, cyclic=True, smooth=False)
    if lv >= 3 or S.gold:
        noink(tube([(x, y, 12.5) for x, y in grow(out, 1.004)], .014, gold(), cyclic=True, smooth=False))
    z = top
    # Pass line, field and the point boxes.
    noink(tube([(x, y, z) for x, y in rrect(.36, .8, 1.28, .84, .2, steps=5)], .011, mat('#ffffff', .6, emit=.2), cyclic=True, smooth=False))
    for i, c in enumerate(('#ffd23f', '#ff6b6b', '#ffd23f', '#ff6b6b')):
        noink(slab(rrect(.5 + i * .26, .88, .22, .17, .03, steps=3), z - .2, .4, mat(c, .8), 0))
    noink(slab(rrect(.52, 1.38, .96, .14, .06, steps=4), z - .2, .4, mat('#ffffff', .8), 0), slab(rrect(.545, 1.4, .91, .1, .045, steps=4), z - .1, .45, mat('#e11d48', .8), 0))
    if lv >= 2:
        for x, y, n, c in ((.46, 1.2, 5, '#3b82f6'), (.6, 1.24, 3, '#ef4444'), (1.52, 1.0, 6, '#f59e0b'), (1.55, 1.22, 3, '#a855f7')):
            chips(x, y, z, n, c, .066)
        # The stickman's stick on the rail.
        noink(tube([(1.3, .62, 24), (1.62, 1.1, 24)], .013, wood('#e6b877')))
    if lv >= 4:
        for i in range(0, len(out), 2):
            x, y = out[i]
            if x + y > 1.9:
                floor_bulb(1 + (x - 1) * 1.008, 1.22 + (y - 1.22) * 1.012, 12.5, 1.25)


# ── hi-lo ──────────────────────────────────────────────────────────────────

def hilo():
    lv = S.level
    z0 = ground(2, 2, '#6d3fd1')
    top = 18
    violet = '#5b21b6'
    # The big card's frame, on its post: the card itself is the client's.
    tall = 0
    post = metal() if lv >= 3 or S.gold else brass()
    cyl(.6, .2, z0, .12, 2.4, post, .01)
    cyl(.6, .2, z0, .04, 42, post, 0)
    f = Face(.22, .3, 80)
    before = set(bpy.data.objects)
    f.plate(0, 0, 25, 37, 0, .12, body('#7c3aed'), 4)
    f.plate(2, 2, 21, 33, .012, .04, metal() if lv >= 3 else brass(), 3)
    f.plate(3, 3, 19, 31, .02, .04, mat('#1c1030', .3, coat=.4), 2.4)
    if S.icon:
        f.plate(4.2, 5, 16.6, 25, .05, .03, mat('#fffaf0', .4), 2.6)
        f.text('A', 12.5, 13, 13, .06, mat(RED, .4), .02)
        suit(f, 12.5, 23, 3.4, True, mat(RED, .4))
    # Higher, lower.
    up, down = mat('#33d65f', .3, emit=.5, coat=.4), mat('#ff9a2e', .3, emit=.5, coat=.4)
    if lv >= 2:
        for v, m, d in ((9, up, 1), (27, down, -1)):
            f.disc(31.5, v, 6, .01, .06, body('#2e1065'))
            noink(f.shape([(31.5, v - 4 * d), (35.2, v + .4 * d), (32.8, v + .4 * d), (32.8, v + 3.6 * d), (30.2, v + 3.6 * d), (30.2, v + .4 * d), (27.8, v + .4 * d)], .03, .03, m, .002))
        tube([f.pt(24, 9, -.04), f.pt(28, 9, -.04)], .02, post)
        tube([f.pt(24, 27, -.04), f.pt(28, 27, -.04)], .02, post)
    if S.icon:
        # The menus' picture: the card half as big again, right over the table.
        bpy.context.view_layer.update()
        for o in set(bpy.data.objects) - before:
            o.matrix_world = Matrix.Translation(at(.5, .3, 27)) @ Matrix.Scale(1.6, 4) @ Matrix.Translation(-at(.6, .3, 43)) @ o.matrix_basis
    if lv >= 4:
        for x in (.12, 1.88):
            cyl(x, .1, z0, .07, 2.4, metal(), .01)
            cyl(x, .1, z0, .036, 84 - z0, metal(), 0)
        sign_board(.1, .16, 83, 1.8, 16, body('#4c1d95'), bulbs=8, depth=.14)
    if lv >= 4:
        f.bulbs((1, 1), (24, 1), 5, 1.25, .01)
        f.bulbs((1, 36), (24, 36), 5, 1.25, .01)
    if lv >= 5:
        for i, (r, red) in enumerate((('9', False), ('J', True), ('A', True))):
            big_card(.52 + i * .46, .12, 98.5 + i * 3.4, r, red, 9 - i * 9, 20)
        for i in range(3):
            box(.34 + i * .46, .02, 98, .36, .2, .8 + i * 3.4, gold(), .008)
    # The half-moon table.
    out, inn = kidney(0, .9, 1.06, 1, .62), kidney(.12, .9, 1.06, 1, .62)
    for x, y in ((.45, .98), (1, 1.42), (1.55, .98)):
        x2, y2 = 1 + (x - 1) * 1.32, .8 + (y - .8) * 1.12
        pass
    for i in range(3):
        a = .62 + i / 2 * (math.pi - 1.24)
        stool(1 + math.cos(a) * .9, .62 + math.sin(a) * 1.16, z0, 13, velvet('#7c3aed') if not S.gold else lacquer(S.accent), r=.12)
    table_top(out, inn, top, '#7440e0', '#4a2468', [rrect(.68, .82, .64, .42, .16)], z0, '#2a1650')
    z = top + .3
    # A climb of cards across the felt.
    n = 3 if lv < 3 else 5
    for i in range(n):
        t = i / (n - 1)
        card(.52 + t * .96, 1.18 - math.sin(t * math.pi) * -.12, z, i % 2 == 0, 24 - 48 * t, .17, .24)
    noink(slab([(.62, .82), (.72, .92), (.66, .92), (.66, 1.0), (.58, 1.0), (.58, .92), (.52, .92)], z - .1, .5, up, 0))
    noink(slab([(1.38, 1.0), (1.48, .9), (1.42, .9), (1.42, .82), (1.34, .82), (1.34, .9), (1.28, .9)], z - .1, .5, down, 0))
    shoe(1.62, .8, z, '#2e1065')
    if lv >= 2:
        chips(1.0, .86, z, 4, '#ef4444', .06)
        chips(1.13, .84, z, 6, '#f59e0b', .06)
    if lv >= 5:
        for i in range(2, len(out) - 1, 3):
            x, y = out[i]
            floor_bulb(1 + (x - 1) * 1.008, .62 + (y - .62) * 1.012, top - 4.4, 1.25)


# ── the gem dig ────────────────────────────────────────────────────────────

def gem(gx, gy, z, r, c, rz=0, rx=0):
    """A brilliant-cut stone standing on its point."""
    with made() as g:
        for z0_, r1, r2, h in ((0, .02, r, r * .95 / PX), (r * .95 / PX, r, r * .62, r * .42 / PX)):
            bpy.ops.mesh.primitive_cone_add(radius1=r1, radius2=r2, depth=h * PX, vertices=8, location=at(0, 0, z0_ + h / 2))
            bpy.context.object.data.materials.append(mat(c, .08, coat=1, emit=.32) if not S.gold else mat('#ffd35a', .12, .7, emit=.15))
    g.place(gx, gy, z, 1, rz=rz, rx=rx)
    return g


DUG = {1: [6, 12, 18], 2: [6, 12, 18], 3: [1, 7, 13, 17, 23], 4: [1, 7, 13, 17, 23], 5: [1, 4, 7, 13, 17, 20, 23]}


def mines():
    lv = S.level
    z0 = ground(2, 2, '#7a5230')
    top = 18
    oak = wood('#a8672f') if not S.gold else rich_gold()
    dark = wood('#7a4622') if not S.gold else rich_gold()
    if S.icon:
        gem(.98, 1.1, 18, .52, '#22e6c8', 12)
    elif lv >= 3:
        # Pit props: two timbers, a crossbeam and the lanterns.
        for x in (.12, 1.72):
            box(x, .04, z0, .16, .16, 80 - z0, dark, .02)
            noink(box(x - .015, .025, 66, .19, .19, 3, dark_metal(), .008))
        box(.0, .02, 78, 2.0, .2, 9, oak, .025)
        for x in (.32, 1.68):
            tube([(x, .24, 80), (x, .34, 80), (x, .34, 73)], .014, dark_metal())
            lantern_at(x, .34, 61)
    if lv >= 4:
        sign_board(.22, .26, 81, 1.56, 17, body('#0f8f62'), bulbs=7, depth=.1)
    if lv >= 5:
        gem(1.0, .14, 97, .26, '#22e6c8')
        for s in (-1, 1):
            gem(1 + s * .42, .14, 97, .15, '#ff4d7d' if s < 0 else '#ffd23f')
    # The dig: a planked crate of earth.
    out = rrect(.14, .44, 1.72, 1.42, .1)
    for x in (.24, 1.62):
        for y in (.56, 1.62):
            box(x, y, z0, .14, .14, 8, dark, .015)
    slab(out, 6, 11, oak, .03)
    for x in (.42, .72, 1.0, 1.28, 1.56):
        noink(tube([(x, 1.862, 7.4), (x, 1.862, 15.6)], .007, mat('#4e2a12', .8)))
    for y in (.72, 1.0, 1.28, 1.58):
        noink(tube([(1.862, y, 7.4), (1.862, y, 15.6)], .007, mat('#4e2a12', .8)))
    iron = metal() if lv >= 4 or S.gold else mat('#6b6473', .4, .8)
    for x, y in ((.13, 1.72), (1.72, 1.72), (1.72, .43), (.13, .43)):
        box(x, y, 5.6, .15, .15, 12.6, iron, .012)
    box(.26, .54, 15.5, 1.48, 1.22, 1.6, mat('#3a2016', .9), 0)
    # Five by five blocks of dirt; the dug ones show what was under them.
    gx0, gy0, cw, ch = .32, .6, .272, .22
    stones = ('#22e6c8', '#ff4d7d', '#22e6c8', '#ffd23f', '#22e6c8', '#a78bfa', '#22e6c8')
    k = 0
    for j in range(5):
        for i in range(5):
            x, y = gx0 + i * cw, gy0 + j * ch
            if j * 5 + i in DUG[lv]:
                gem(x + cw / 2, y + ch / 2, 16.6, .088, stones[k % 7], rz=k * 20)
                k += 1
            else:
                noink(box(x + .012, y + .012, 16, cw - .024, ch - .024, 3.6, mat('#c98a52' if (i + j) % 2 else '#b87843', .85), .03, 3))
    if lv >= 2:
        # A pickaxe against the crate.
        with made() as p:
            capsule((0, 0, 0), (0, 0, 30), .025, wood('#c98f52'))
            taper([(-.26, 0, 23), (-.13, 0, 28.6), (0, 0, 30), (.13, 0, 28.6), (.26, 0, 23)], [.006, .034, .046, .034, .006], iron)
        p.place(1.93, 1.24, z0 + .5, 1, rz=80, ry=-9)
        chips(.26, 1.8, 17.4, 0, '#ef4444')
    if lv >= 4:
        for i in range(6):
            floor_bulb(.32 + i * .272, 1.875, 11.5, 1.2)
            floor_bulb(1.875, .62 + i * .2, 11.5, 1.2)


def lantern_at(gx, gy, z):
    m = metal() if S.level >= 4 or S.gold else brass()
    cyl(gx, gy, z, .07, 2, m, .006)
    noink(cyl(gx, gy, z + 2, .055, 8, mat('#ffb02e', .4, emit=1.6), .004))
    cyl(gx, gy, z + 10, .07, 3, m, .004, top=.025)
    S.lights.append(scr(gx, gy, z + 6))


# ── magic hands ────────────────────────────────────────────────────────────

def hands():
    lv = S.level
    z0 = ground(2, 2, '#7b4fd0')
    top = 18
    velour = velvet('#8e2bd0') if not S.gold else lacquer(S.accent)
    if lv >= 3:
        # A little stage: draped curtain, rod, and from level 5 a lettered proscenium.
        pole = gold()
        for x in (.07, 1.93):
            cyl(x, .12, z0, .075, 2.4, pole, .008)
            cyl(x, .12, z0, .036, 80 - z0, pole, 0)
            ball(x, .12, 81.5, .06, pole)
        tube([(.07, .12, 78), (1.93, .12, 78)], .03, pole)
        for s in (0, 1):
            for i in range(5):
                x = .16 + i * .15 if s == 0 else 1.84 - i * .15
                z = 6 + i * 7.5
                pull = (.1 + i * .045) if s == 0 else 1.9 - i * .045
                taper([(x, .12, 77), (x, .12, 60), (pull, .13, 40), (pull, .13, 38), (.1 + i * .06 if s == 0 else 1.9 - i * .06, .13, z0 + 2)], [.075, .078, .05, .05, .075], velour)
            tube([(.02 if s == 0 else 1.62, .2, 40), (.2 if s == 0 else 1.8, .22, 38.5), (.38 if s == 0 else 1.98, .2, 40)], .022, gold())
        # The starry backcloth between them.
        box(.2, .03, z0, 1.6, .04, 74, mat('#2a1458', .8), .004)
        for x, z, r in ((.62, 64, .05), (.86, 52, .035), (1.06, 67, .06), (1.24, 50, .04), (1.42, 62, .045), (.98, 40, .035), (.72, 42, .03)):
            noink(panel(star(x, z, r, .4, 4, r / PX), .08, .01, mat('#ffe9a6', .4, emit=1.4), 0))
        for i in range(4):
            x = .2 + i * .4
            taper([(x, .2, 77), (x + .1, .22, 70), (x + .2, .22, 68), (x + .3, .22, 70), (x + .4, .2, 77)], [.03, .055, .065, .055, .03], velour)
    if lv >= 4:
        sign_board(.12, .3, 78, 1.76, 17, body('#6d28d9'), bulbs=8, depth=.2)
    if lv >= 5:
        top_hat(1.0, .18, 95, 1.05)
    c = '#5b2ca0'
    out, inn = rrect(.12, .34, 1.76, 1.5, .24), rrect(.24, .44, 1.52, 1.3, .16)
    slab(grow(rrect(.4, .62, 1.2, .96, .16), 1), z0, 10, lacquer(darken(c, .25)) if not S.gold else rich_gold(), .03)
    slab(out, 10, 7.4, lacquer(c) if not S.gold else rich_gold(), .035, 4)
    noink(tube([(x, y, 14) for x, y in grow(out, 1.004)], .015, metal() if lv >= 2 else brass(), cyclic=True, smooth=False))
    slab(inn, 16.8, .9, mat('#1b1038', .4, coat=.4), .01)
    tube([(x, y, 17.6) for x, y in mid(out, inn)], .034, metal() if lv >= 4 or S.gold else brass(), cyclic=True, smooth=False)
    # The grid: glass tiles, some of them lit.
    cell = .35
    lit = {(0, 1): '#7dd3fc', (1, 2): '#f0abfc', (3, 0): '#ffd23f', (2, 3): '#7dd3fc', (3, 2): '#f0abfc', (1, 0): '#a78bfa', (0, 3): '#ffd23f', (2, 1): '#a78bfa'}
    for i in range(4):
        for j in range(4):
            on = lit.get((i, j)) if (i * 3 + j) % 4 < lv else None
            m = mat(on, .2, emit=.5, coat=1) if on else mat('#4b3490' if (i + j) % 2 else '#3a2778', .2, coat=1)
            noink(slab(rrect(.3 + i * cell + .02, .5 + j * .3 + .018, cell - .04, .3 - .036, .04, steps=3), 17.4, 1.2, m, .008, 2))
    if lv >= 2:
        # The magician's things: a crystal ball, a wand.
        cyl(1.74, .52, 17.8, .075, 3, gold(), .01)
        ball(1.74, .52, 26, .13, mat('#d8b4fe', .04, coat=1, emit=.35))
        noink(ball(1.7, .56, 29, .03, mat('#ffffff', .3, emit=1.5)))
        capsule((.18, 1.2, 20.5), (.22, 1.66, 20.5), .018, mat('#1c1030', .3))
        noink(capsule((.216, 1.6, 20.5), (.22, 1.68, 20.5), .02, mat('#ffffff', .3)), capsule((.18, 1.18, 20.5), (.184, 1.25, 20.5), .02, mat('#ffffff', .3)))
    if S.icon:
        from .parts import glove
        with made() as g:
            glove(False)
        g.place(.5, 1.0, 40, 1.8, rz=40)
        with made() as g:
            glove(True)
        g.place(1.4, 1.3, 38, 1.8, rz=40)


def top_hat(gx, gy, z, s=1.0):
    """The hat, a rabbit's ears coming out."""
    with made() as h:
        black = mat('#2a1b45', .35, coat=.6) if not S.gold else rich_gold()
        lathe(0, 0, 0, [(0, 0), (.3, 0), (.31, 1.2), (.29, 2), (.17, 2), (.165, 8), (.2, 21), (.205, 22), (.17, 22), (.16, 14), (0, 14)], black)
        noink(cyl(0, 0, 3, .178, 4.4, mat('#e11d8f', .4) if not S.gold else lacquer(S.accent), .002, top=.183))
        fur = mat('#fffaf5', .8)
        blob([(0, 0, 21, .13), (0, .04, 26, .105)], fur, .022)
        for t in (-1, 1):
            capsule((t * .045, 0, 29), (t * .1, -.02, 41), .038, fur, .028)
            noink(capsule((t * .05, .025, 31), (t * .1, .004, 39.5), .018, mat('#ff9ec0', .6)))
            noink(ball(t * .045, .125, 27.5, .017, mat('#1c1030', .2)))
        noink(ball(0, .145, 25, .016, mat('#ff7aa8', .4)))
    h.place(gx, gy, z, s, rz=34)
