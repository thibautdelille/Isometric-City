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
- **Click**: place / remove a placeholder block (temporary, in `src/main.js`)

## Layout

- `src/core/IsoCamera.js`: orthographic camera at the isometric angle, with pan, zoom and rotation
- `src/world/World.js`: 64×64 tile grid. Tile `(x, z)` covers `[x, x+1] × [z, z+1]`. Use `world.place(x, z, object3d)` and `world.remove(x, z)` to add assets.
- `src/world/TileCursor.js`: hover highlight
- `src/main.js`: renderer, lights, picking and the render loop

`window.city` exposes `{ scene, world, iso, renderer }` in the browser console for debugging.
