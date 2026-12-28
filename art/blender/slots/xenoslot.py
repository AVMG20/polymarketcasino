"""
Xeno Slot's art: a 1950s creature feature on a farm.

    B=/Applications/Blender.app/Contents/MacOS/Blender
    $B -b --factory-startup -P art/blender/slots/xenoslot.py -- <group> [names…]

Groups: symbols (`king.wow` for one face), ship, cows, drums, land, board, mother, letters, desk, pack. Raw PNGs land in
$XENO_OUT (default /tmp/xenoslot), $XENO_SAMPLES sets the quality (72 shipped). `pack [sheet…]` trims them into
public/slots/xenoslot, writes app/utils/slots/xenoslot-atlas.json and lays the lobby cover together. The models are in
xenoslot_cast.py (who) and xenoslot_set.py (where), on the helpers of xenoslot_kit.py. Everything takes about ten minutes.
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from xenoslot_kit import *
from xenoslot_cast import *
from xenoslot_set import *
from xenoslot_pack import pack

SYM_PX = 160


def shot_symbol(name, mood):
    reset()
    film(1.0)
    pivot, _ = grouped(lambda: draw(name, mood))
    pivot.rotation_euler = (0, math.radians(-TILT[name]), 0)
    pivot.scale = (SIZE.get(name, 1),) * 3
    camera(2.4, 2.4, SYM_PX, elev=5)
    render(f'symbols/{name}-{mood}')


# Xeno and his ship share one picture frame, so the game can lay them over each other.
SHIP = (5.0, 4.4, 130, (0, 0.6))


def shot_ship(part):
    reset()
    film(1.7)
    if part in ('hull', 'dome'):
        saucer(part)
        light((0, -5, -6), (0, 0, -0.4), 420, 5, '#d8c8ff')
    elif part == 'hand':
        xeno_hand()
    else:
        xeno_head(part, (0, 0, 1.08), 1.02, 0.75)
        # A collar worth conquering a farm in.
        lathe((0, 0.05, 0.16), curve([(0.3, 0.1), (0.6, 0.26), (0.68, 0.22), (0.54, 0.0), (0.74, -0.14), (0.8, -0.4)]), gloss('#7a1fb0'))
        ball((0, -0.52, 0.06), 0.12, ooze('#ffe14a', 0.9))
    if part == 'hand':
        camera(1.4, 1.8, 150, (0, -0.2))
    else:
        camera(*SHIP[:3], SHIP[3], elev=-9)
    render(f'ship/{part}')


def shot_cow(coat, pose):
    reset()
    film(1.15)
    body, _, face = pose.partition('-')
    cow(coat, body, {'moo': 'wow'}.get(face, face) or None)
    camera(2.7, 2.7, 130, (0, 0.05), elev=12 if pose.startswith('stand') else -4)
    render(f'cows/{coat}-{pose}')


def shot_drum(times):
    reset()
    film(1.0)
    drum(times)
    camera(2.1, 2.1, 140, (0, 0.05), elev=16)
    render(f'cows/drum-{times}')


def main():
    args = sys.argv[sys.argv.index('--') + 1:]
    group, names = args[0], args[1:]
    if group == 'symbols':
        for n in names or SYMBOLS:
            n, _, mood = n.partition('.')
            for m in [mood] if mood else MOODS if n in CROPS or n == 'wild' else ('rest', 'wow') if n == 'bonus' else MOODS[:1]:
                shot_symbol(n, m)
    elif group == 'ship':
        for n in names or ('hull', 'dome', 'hand', 'rest', 'blink', 'wow', 'joy', 'rich'):
            shot_ship(n)
    elif group == 'cows':
        for n in names or [f'{c}.{p}' for c in COATS for p in ('stand', 'lift')] + ['plain.stand-moo', 'plain.stand-blink']:
            shot_cow(*n.split('.'))
    elif group == 'land':
        for n in names or [f'{t}-{c}' for t in ('dusk', 'night') for c in ('wide', 'tall')] + ['blades', 'corn']:
            shot_land(n)
    elif group == 'board':
        for n in names or ('barn-wide', 'barn-tall', 'field-wide', 'field-tall', 'door-wide', 'door-tall'):
            shot_board(n)
    elif group == 'mother':
        shot_mother()
    elif group == 'letters':
        for n in names or ('logo', *TITLES):
            shot_letters(n)
    elif group == 'desk':
        for n in names or ('spin', 'knob', 'tag', 'iris', 'coin', 'goo', 'straw', 'plank'):
            shot_desk(n)
    elif group == 'pack':
        pack(names)
    elif group == 'drums':
        for n in GOO:
            shot_drum(n)


main()
