"""Raw renders to what the game loads: trimmed sheets in public/slots/xenoslot and app/utils/slots/xenoslot-atlas.json."""
import hashlib, json
import numpy as np
from xenoslot_kit import *
from xenoslot_cast import CROPS, EYES, SIZE, SYMBOLS, TILT, COATS, GOO
from xenoslot_set import TITLES

PUBLIC = os.path.join(ROOT, 'public', 'slots', 'xenoslot')
ATLAS = os.path.join(ROOT, 'app', 'utils', 'slots', 'xenoslot-atlas.json')
UNIT = 100
"""The game's units in one of ours."""


def load(name):
    """A raw render as a top-down float RGBA array."""
    img = bpy.data.images.load(os.path.join(OUT, name + '.png'))
    w, h = img.size
    a = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(a)
    bpy.data.images.remove(img)
    return a.reshape(h, w, 4)[::-1].copy()


def save(a, path, quality=84):
    h, w = a.shape[:2]
    img = bpy.data.images.new('out', w, h, alpha=bool((a[..., 3] < 1).any()))
    img.pixels.foreach_set(np.ascontiguousarray(a[::-1]).astype(np.float32).ravel())
    img.file_format = 'JPEG' if path.endswith('.jpg') else 'WEBP'
    os.makedirs(os.path.dirname(path), exist_ok=True)
    img.filepath_raw = path
    img.save(quality=quality)
    bpy.data.images.remove(img)
    print(f'[xeno] {os.path.relpath(path, ROOT)} {w}x{h} {os.path.getsize(path) // 1024} KB')


def shrink(a, kx, ky=None):
    """Scale down (premultiplied, averaged over 4 × 4 samples)."""
    ky = ky or kx
    h, w = a.shape[:2]
    p = a.copy()
    p[..., :3] *= p[..., 3:]
    nh, nw, n = max(1, round(h * ky)), max(1, round(w * kx)), 4
    ys = np.clip((np.arange(nh * n) + 0.5) / n / ky - 0.5, 0, h - 1)
    xs = np.clip((np.arange(nw * n) + 0.5) / n / kx - 0.5, 0, w - 1)
    y0, x0 = np.floor(ys).astype(int), np.floor(xs).astype(int)
    y1, x1 = np.minimum(y0 + 1, h - 1), np.minimum(x0 + 1, w - 1)
    fy, fx = (ys - y0)[:, None, None].astype(np.float32), (xs - x0)[None, :, None].astype(np.float32)
    big = (p[y0][:, x0] * (1 - fy) + p[y1][:, x0] * fy) * (1 - fx) + (p[y0][:, x1] * (1 - fy) + p[y1][:, x1] * fy) * fx
    out = big.reshape(nh, n, nw, n, 4).mean(axis=(1, 3))
    out[..., :3] /= np.maximum(out[..., 3:], 1e-4)
    return out


def over(back, front):
    fa, ba = front[..., 3:], back[..., 3:]
    alpha = fa + ba * (1 - fa)
    out = np.zeros_like(front)
    out[..., :3] = (front[..., :3] * fa + back[..., :3] * ba * (1 - fa)) / np.maximum(alpha, 1e-4)
    out[..., 3:] = alpha
    return out


def outline(a, color, r, drop):
    """A dark edge behind lettering, `drop` px deeper at the bottom."""
    pad = r + drop + 4
    a = np.pad(a, ((pad, pad), (pad, pad), (0, 0)))
    alpha = grown = a[..., 3]
    for q in range(48):
        t = q / 48 * math.tau
        grown = np.maximum(grown, np.roll(alpha, (round(math.sin(t) * r), round(math.cos(t) * r)), (0, 1)))
    deep = grown
    for d in range(1, drop + 1):
        deep = np.maximum(deep, np.roll(grown, d, 0))
    back = np.zeros_like(a)
    back[..., :3] = np.array([int(color[i:i + 2], 16) / 255 for i in (1, 3, 5)], dtype=np.float32) * (0.55 + 0.45 * grown[..., None])
    back[..., 3] = deep
    return over(back, a)


def smear(a, far):
    """Falling fast: the picture dragged along the reel."""
    pad = np.pad(a, ((far, far), (0, 0), (0, 0)))
    pad[..., :3] *= pad[..., 3:]
    c = np.cumsum(np.concatenate([np.zeros((1, *pad.shape[1:]), pad.dtype), pad]), axis=0)
    n = 2 * far + 1
    idx = np.arange(pad.shape[0])
    lo, hi = np.maximum(idx - far, 0), np.minimum(idx + far + 1, pad.shape[0])
    out = (c[hi] - c[lo]) / n
    out[..., :3] /= np.maximum(out[..., 3:], 1e-4)
    out[..., 3] = np.minimum(1, out[..., 3] * 1.25)
    return out.astype(np.float32)


def change(base, face, m=12):
    """Only the part of `face` that differs from `base`, feathered."""
    diff = np.abs(face[..., :3] * face[..., 3:] - base[..., :3] * base[..., 3:]).max(axis=2) > 0.1
    ys, xs = np.where(diff.sum(axis=1) > 3)[0], np.where(diff.sum(axis=0) > 3)[0]
    y0, y1, x0, x1 = max(0, ys.min() - m), min(face.shape[0], ys.max() + m), max(0, xs.min() - m), min(face.shape[1], xs.max() + m)
    mask = np.zeros(face.shape[:2], dtype=np.float32)
    yy, xx = np.mgrid[y0:y1, x0:x1]
    mask[y0:y1, x0:x1] = np.clip((np.minimum(np.minimum(yy - y0, y1 - 1 - yy), np.minimum(xx - x0, x1 - 1 - xx)) + 1) / 9, 0, 1)
    out = face.copy()
    out[..., 3] *= mask
    return out


def sheet(name, sprites, quality=84, width=2048):
    """Trim and shelf-pack {key: (picture, its px per unit)}: [x, y, w, h, px from its corner to the drawing's middle, units a px]."""
    cut = []
    for key, (a, px) in sprites.items():
        ys, xs = np.where(a[..., 3] > 0.012)
        x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
        cut.append((key, a[y0:y1, x0:x1], a.shape[1] / 2 - x0, a.shape[0] / 2 - y0, UNIT / px))
    cut.sort(key=lambda c: -c[1].shape[0])
    x = y = shelf = 0
    spots = {}
    for key, a, *_ in cut:
        h, w = a.shape[:2]
        if x + w + 4 > width:
            x, y, shelf = 0, y + shelf + 4, 0
        spots[key] = (x + 2, y + 2)
        x += w + 4
        shelf = max(shelf, h)
    page = np.zeros((y + shelf + 4, width, 4), dtype=np.float32)
    frames = {}
    for key, a, ox, oy, k in cut:
        px, py = spots[key]
        h, w = a.shape[:2]
        page[py:py + h, px:px + w] = a
        frames[key] = [int(px), int(py), w, h, round(float(ox), 1), round(float(oy), 1), round(k, 4)]
    save(page, os.path.join(PUBLIC, name + '.webp'), quality)
    return frames


def cover():
    """The lobby's picture, 960 × 540, laid together from what is already rendered."""
    W, H = 1920, 1080
    art = load('land/dusk-wide')
    k = W / 1500
    page = shrink(art[-round(H / k) - 6:, 330:330 + 1500], k)[:H, :W]
    page = np.pad(page, ((0, H - page.shape[0]), (0, W - page.shape[1]), (0, 0)), mode='edge')

    def lay(a, x, y, k=1.0, turn=0.0, flip=False):
        """`a` with its middle on (x, y), leaning by `turn`."""
        a = shrink(a, k) if k != 1 else a
        if flip:
            a = a[:, ::-1]
        h, w = a.shape[:2]
        if turn:
            c, s_ = math.cos(turn), math.sin(turn)
            yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
            dx, dy = xx - w / 2, yy - h / 2
            sx, sy = dx * c + dy * s_ + w / 2, -dx * s_ + dy * c + h / 2
            inside = (sx >= 0) & (sx < w - 1) & (sy >= 0) & (sy < h - 1)
            x0, y0 = np.clip(sx.astype(int), 0, w - 2), np.clip(sy.astype(int), 0, h - 2)
            fx, fy = (sx - x0)[..., None], (sy - y0)[..., None]
            p = a.copy()
            p[..., :3] *= p[..., 3:]
            a = ((p[y0, x0] * (1 - fx) + p[y0, x0 + 1] * fx) * (1 - fy) + (p[y0 + 1, x0] * (1 - fx) + p[y0 + 1, x0 + 1] * fx) * fy) * inside[..., None]
            a[..., :3] /= np.maximum(a[..., 3:], 1e-4)
        x0, y0 = round(x - w / 2), round(y - h / 2)
        ax, ay, bx, by = max(0, -x0), max(0, -y0), min(w, W - x0), min(h, H - y0)
        page[y0 + ay:y0 + by, x0 + ax:x0 + bx] = over(page[y0 + ay:y0 + by, x0 + ax:x0 + bx], a[ay:by, ax:bx])

    def beam(x, y0, y1, r0, r1, power):
        yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
        t = np.clip((yy - y0) / (y1 - y0), 0, 1)
        u = np.abs(xx - x) / (r0 + (r1 - r0) * t)
        a = np.where((u < 1) & (yy > y0) & (yy < y1), (1 - u ** 3) * (1 - 0.6 * t) * np.clip((y1 - yy) / 60, 0, 1), 0) * power
        page[..., :3] = 1 - (1 - page[..., :3]) * (1 - a[..., None] * np.array([0.3, 1.0, 0.1], dtype=np.float32))

    beam(1330, 480, 1060, 190, 420, 1.0)
    corn = load('land/corn')
    lay(corn, 60, 900, 1.36)
    lay(corn, 1880, 930, 1.3, flip=True)
    for n, x, y, k, turn in (('brown-lift', 1130, 800, 0.72, -0.35), ('gold-lift', 1545, 835, 0.66, 0.3), ('plain-lift', 1335, 735, 1.12, 0.12)):
        lay(load(f'cows/{n}'), x, y, k, turn)
    for part in ('rich', 'dome', 'hull'):
        lay(load(f'ship/{part}'), 1330, 300, 1.32, 0.05)
    lay(outline(load('letters/logo'), '#1f0b35', 11, 11), 480, 400, 1.06, -0.05)
    save(shrink(page, 0.5), os.path.join(ROOT, 'public', 'images', 'games', 'xenoslot.jpg'), 86)


def pack(only=()):
    data = json.load(open(ATLAS)) if os.path.exists(ATLAS) else {}
    want = lambda n: not only or n in only
    if want('symbols'):
        k, sprites, fast = 0.86, {}, {}
        for n in SYMBOLS:
            rest = load(f'symbols/{n}-rest')
            sprites[n] = (shrink(rest, k), 160 * k)
            for mood in ('blink', 'wow') if n in CROPS or n == 'wild' else ('wow',) if n == 'bonus' else ():
                face = load(f'symbols/{n}-{mood}')
                sprites[f'{n}-{mood}'] = (shrink(face if n == 'bonus' else change(rest, face), k), 160 * k)
            fast[f'{n}-fast'] = (shrink(smear(rest, 40), 0.36), 160 * 0.36)
        data['symbols'] = sheet('symbols', sprites, 82)
        data['fast'] = sheet('fast', fast, 62, 1024)
        # The irises, where the camera put the eyes.
        eyes = {}
        for n, spots in EYES.items():
            a, c = math.radians(TILT[n]), SIZE.get(n, 1) * UNIT
            eyes[n] = [[round((x * math.cos(a) - z * math.sin(a)) * c, 1), round(-(x * math.sin(a) + z * math.cos(a) + 0.03) * c, 1), round(r * c, 1)] for x, z, r in spots]
        data['eyes'] = eyes
    if want('cast'):
        sprites = {'hull': (load('ship/hull'), 130), 'dome': (load('ship/dome'), 130)}
        for n in ('rest', 'blink', 'wow', 'joy', 'rich'):
            sprites[f'xeno-{n}'] = (load(f'ship/{n}'), 130)
        sprites['hand'] = (shrink(load('ship/hand'), 0.8), 120)
        for n in ('iris', 'coin', 'goo', 'straw', 'plank'):
            sprites[n] = (load(f'desk/{n}'), 60)
        sprites['tag'] = (shrink(load('desk/tag'), 0.6), 78)
        for c in COATS:
            for pose in ('stand', 'lift'):
                sprites[f'{c}-{pose}'] = (shrink(load(f'cows/{c}-{pose}'), 0.8), 104)
        sprites['plain-moo'] = (shrink(load('cows/plain-stand-moo'), 0.8), 104)
        sprites['plain-blink'] = (shrink(load('cows/plain-stand-blink'), 0.8), 104)
        for n in GOO:
            sprites[f'drum-{n}'] = (shrink(load(f'cows/drum-{n}'), 0.75), 105)
        sprites['corn'] = (load('land/corn'), 110)
        sprites['blades'] = (shrink(load('land/blades'), 0.8), 44.8)
        data['cast'] = sheet('cast', sprites, 82)
    if want('letters'):
        sprites = {'logo': (outline(load('letters/logo'), '#1f0b35', 9, 9), 130)}
        for n in TITLES:
            sprites[f'title-{n}'] = (outline(shrink(load(f'letters/{n}'), 0.9), '#1f0b35', 8, 8), 103.5)
        data['letters'] = sheet('letters', sprites, 82)
    if want('board'):
        data['board'] = {}
        for cut in ('wide', 'tall'):
            for kind in ('barn', 'field', 'door'):
                k = 0.9 if cut == 'wide' else 0.8
                data['board'].update(sheet(f'{kind}-{cut}', {f'{kind}-{cut}': (shrink(load(f'board/{kind}-{cut}'), k), 145 * k)}, 78 if kind != 'field' else 72, round(12.6 * 145 * k) + 8 if kind != 'door' else round(5 * 145 * k) + 8))
    if want('mother'):
        data['mother'] = sheet('mother', {'mother': (load('mother'), 84)}, 80, 1700)
    if want('land'):
        for time in ('dusk', 'night'):
            for cut in ('wide', 'tall'):
                save(load(f'land/{time}-{cut}'), os.path.join(PUBLIC, f'{time}-{cut}.webp'), 80)
        data['hub'] = {cut: {k: round(v, 4) for k, v in json.load(open(os.path.join(OUT, f'hub-{cut}.json'))).items()} for cut in ('wide', 'tall')}
    if want('desk'):
        for n in ('spin', 'knob', 'tag'):
            save(shrink(load(f'desk/{n}'), 1 if n == 'spin' else 0.5), os.path.join(PUBLIC, f'{n}.webp'), 84)
    if want('cover'):
        cover()
    digest = hashlib.sha1()
    for n in sorted(os.listdir(PUBLIC)):
        digest.update(open(os.path.join(PUBLIC, n), 'rb').read())
    data['version'] = digest.hexdigest()[:8]
    with open(ATLAS, 'w') as f:
        f.write(json.dumps(data, separators=(',', ':')) + '\n')
