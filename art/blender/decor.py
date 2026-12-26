"""Decorations and furniture: `render.sh decor [pieces…]`. The models live in decor_*.py; names match DecorType (shared/decor.ts)."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from decor_kit import *
import importlib

# name: (model, footprint w, footprint h, height px)
PIECES = {}
for part, table in (('decor_plain', 'PLAIN'), ('decor_roof', 'ROOF'), ('decor_trophies', 'TROPHIES'), ('decor_specials', 'SPECIALS')):
    if os.path.exists(os.path.join(os.path.dirname(os.path.abspath(__file__)), f'{part}.py')):
        PIECES.update(getattr(importlib.import_module(part), table))

if __name__ == '__main__':
    names = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    for name in names or PIECES:
        model, w, h, height, *rest = PIECES[name]
        reset()
        model()
        render('decor', name, w, h, height, *rest)
