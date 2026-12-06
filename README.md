# Isometric City

A Three.js canvas for an isometric, SimCity-style world.

```bash
npm install
npm run dev
```

## Controls

- **Drag** (left/middle mouse) or **WASD / arrows**: pan
- **Wheel**: zoom toward the cursor
- **Q / E**: rotate the view 90°
- **Click**: place / remove a house

## Layout

- `src/core/IsoCamera.js`: orthographic camera at the isometric angle, with pan, zoom and rotation
- `src/world/World.js`: 64×64 tile grid. Tile `(x, z)` covers `[x, x+1] × [z, z+1]`. Use `world.place(x, z, object3d)` and `world.remove(x, z)` to add assets.
- `src/world/TileCursor.js`: hover highlight
- `src/assets/house.js`: `createHouse({ rng, facing, garage })`, a house lot (house, front yard, sidewalk, and optionally a garage with driveway) with random colors. `facing` is 0–3 quarter turns; `facing` and `garage` are random if omitted (60% get a garage)
- `src/main.js`: renderer, lights, picking and the render loop

`window.city` exposes `{ scene, world, iso, sun, renderer, createHouse }` in the browser console for debugging.
