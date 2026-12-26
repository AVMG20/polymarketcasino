"""The casino floor's machines: `render.sh machines [slug | slug-<level> | slug-<level>-gold | slug-icon | L<level>[-gold] | icons | parts | part-<name>]`.

The models live in art/blender/machines/: `kit` (shared parts), `slots` + `heroes`, `tables`, `boards`,
`parts` (what the client animates: the rocket, wheels, dice…). Sprites: `<slug>-<level>[-gold]`,
`<slug>-icon` (the menus' picture, moving parts in place) and `part-<name>`. A plain slug renders all of its sprites.
"""
import os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lib
from machines import kit, parts
from machines.registry import GAMES

#: The menu picture's size in px.
ICON = 320

if __name__ == '__main__':
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    quick = '--quick' in args
    names = [a for a in args if not a.startswith('--')] or [*GAMES, 'parts']
    todo = []
    for name in names:
        if name in GAMES:
            todo += [f'{name}-{i}{g}' for i in range(1, 6) for g in ('', '-gold')] + [f'{name}-icon']
        elif re.fullmatch(r'L\d(-gold)?', name):
            todo += [f'{slug}-{name[1:]}' for slug in GAMES]
        elif name == 'icons':
            todo += [f'{slug}-icon' for slug in GAMES]
        elif name == 'parts':
            todo += [f'part-{part}' for part in parts.PARTS] + [f'part-{part}-gold' for part in parts.GOLDEN]
        else:
            todo.append(name)
    for name in todo:
        lib.RES = 3
        if name.startswith('part-'):
            parts.render_part(name)
            continue
        m = re.fullmatch(r'(.+?)-(?:(\d)(-gold)?|(icon))', name)
        slug, level, golden, icon = m[1], int(m[2] or 3), bool(m[3]), bool(m[4])
        model, w, h, height, accent = GAMES[slug]
        if icon and w == 3 and h == 1:
            w = 1
        lib.reset()
        if quick:
            lib.bpy.context.scene.cycles.samples = 24
        kit.start(slug, accent, level, golden, icon)
        model()
        if icon:
            # A bolder line than on the floor: these are looked at from 40 to 150 px.
            lib.render('machines', name, w, h, height(level), 2.6, square=ICON)
        else:
            lib.render('machines', name, w, h, height(level), extra=None if golden else kit.anchors())
