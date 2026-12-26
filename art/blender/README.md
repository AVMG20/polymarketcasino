# The floor's 3D art

Every machine, piece of furniture and room fixture on the casino floor is a 3D model written in
Python, rendered with Blender from the floor's own camera (2:1 isometric) and drawn as a sprite.

- `lib.py`: the camera, the lights, the ink outline, the house materials and the modelling helpers.
  Coordinates are the floor's: `gx`, `gy` in tiles, `z` in world px, origin at the footprint's back
  corner, so an overlay at `project(gx, gy, z)` in TypeScript sits exactly on the model.
- `<set>.py`: the models of a set (`decor`, `machines`, `rooms`, `cities`), one function per piece.
  `decor` is split over `decor_*.py`; `decor_kit.py` has the extra helpers (`turned`, `moved`, `leaf`,
  `loft`, 3D `lettering`, marble / wood / water materials, `ink(share)` for thinner or no outlines).
- `rooms.py`: cage, desk, signs, scaffolding, balustrade, cars. `rooms_walls.py`: walls as neutral grey
  *shading* the client lays over its own colours (so every skin gets the mouldings), plus what hangs on them.
  `rooms_illo.py`: the menu pictures (`render.sh rooms_illo`, drawn by `components/tycoon/Illo.vue`).
- `cities.py` + `cities_kit.py`: the surroundings per city, one large faded picture under the building
  (`app/utils/floor/city.ts` adds the sky and what moves). 4092 × 3003 px with a thinner outline than the floor's
  (a minute a city, most of it the outline); `cwebp` writes the file when it is installed. What stands in front of the
  building must stay under the floor's edge (32 px per tile past 22), and nothing parks where the client's cars drive.
- `<slug>-icon`: the menus' picture (`components/tycoon/GameArt.vue`), 320 px square, filled by the machine with its
  moving parts in place. Slots show one broad cabinet and its hero. Changed a model? Render its icon too.
- `render.sh <set> [pieces…]`: renders to `public/floor/<set>/<piece>.webp` and writes the manifest
  `app/utils/floor/art/sprites/<set>.json` (size, origin, content hash).

Blender 5 is needed only to change art; the build uses the committed sprites. `/dev/art` shows every
piece on a tile grid (`?set=decor|machines&only=<id>&levels=1,3,5&scale=6&golden=1`), `/dev/floor` the
whole floor.

## The live tables

`tables.py` is the odd one out: it has its own cameras and writes `public/tables/` (a wide and a tall plate and a
dealer per table, one chip sheet). `app/utils/live-table/layout.json` holds the cameras, the seats and the bet
spots for both sides: Blender prints the layout from it, and the client projects cards and chips with it
(`app/utils/live-table/camera.ts`). Change a spot there and re-render that table's plates
(`render.sh tables blackjack.wide blackjack.tall`). `render.sh tables dealer.<table>` packs a dealer's body, faces
and arm poses into one sheet; `render.sh tables chips` draws the ladder from `chips.json`. Frames of both sheets
are in `app/utils/live-table/atlas.json`.
