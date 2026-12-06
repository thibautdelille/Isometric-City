# Isometric City

A Three.js canvas for an isometric, SimCity-style world.

```bash
npm install
npm run dev
```

## Controls

- **1 / 2 / 3 / 4** or the toolbar: Select, Road, House, Bulldoze
- **Select**: click a house, a garage or a car to open its card; click empty ground or press Esc to close it. On a house without a garage, hovering the empty spot beside it shows a see-through garage; click it and choose **Build garage** to add one, built in its own stages while the house stays as it is
- **Road**: left-drag to lay a road (L-shaped, previewed until you release)
- **House**: click an empty tile next to a road; the house faces that road and is built in stages (foundation, framing, complete) over about 10 seconds. A house whose road is bulldozed turns to another adjacent road, or to the next road built beside it
- **Bulldoze**: click or drag to clear tiles
- **Right / middle drag**, **Space + left drag** or **WASD / arrows**: pan
- **Wheel**: zoom toward the cursor
- **Q / E**: rotate the view 90°
- **Esc**: cancel a road drag, then close the card, then go back to Select

## Layout

- `src/core/IsoCamera.js`: orthographic camera at the isometric angle, with pan, zoom and rotation
- `src/core/Sun.js`: directional light whose shadow area follows the camera
- `src/world/World.js`: 64×64 tile grid. Tile `(x, z)` covers `[x, x+1] × [z, z+1]` and has a `type` (`grass`, `road`, `house`). `world.place(x, z, object3d, type)` and `world.remove(x, z)` set its contents.
- `src/world/TileCursor.js`: hover highlight (white = OK, red = not allowed, orange = bulldoze)
- `src/game/City.js`: building rules: roads connect to neighbors, houses need an adjacent road and face it (and turn to a new road if theirs is removed), houses are built stage by stage (`city.constructionSpeed`, 0 pauses), `city.buildGarage(x, z)` adds a garage to a house without one, bulldozing reconnects roads
- `src/game/Tools.js`: toolbar, mouse handling and the road preview
- `src/game/cards.js`: **what the building cards show**: fields (static or live) and action buttons for `house`, `garage`, `garage-slot` (the empty garage spot) and `car`. Edit this to add content and actions
- `src/game/Selection.js`: picks the house, garage, empty garage spot or car under the mouse (skipping hidden street cars), shows the ghost garage on a hovered spot, draws the hover/selection outlines, keeps the card pinned to the building
- `src/ui/Card.js`: the card's DOM (title, fields, actions) and positioning
- `src/assets/road.js`: `createRoad(mask)`, a road tile drawn from which neighbors are roads (straight, bend, T, crossing, dead end). Sidewalks belong to road tiles: every side that does not continue into another road gets one, and corners wrap around blocks
- `src/assets/car.js`: `createCar({ type, color })`, a low-poly `suv`, `pickup` or `van`; `pickCar(rng)` picks a random type and color. Every lot has one: parked nose-in on a finished driveway, otherwise at the curb of the street in front (hidden if there's no road there)
- `src/assets/house.js`: `createHouse({ stage, garageStage, plan, rng, facing, garage })`, a house lot (house, front yard, and optionally a garage with driveway) with random colors. `stage` is `foundation` (slab on dirt, lumber pile), `framing` (timber frame) or `complete`; `garageStage` lets a garage added later be at its own stage; `plan` keeps a lot's colors and garage across stages. `facing` is 0–3 quarter turns; `facing` and `garage` are random if omitted (60% get a garage)
- `src/main.js`: renderer, lights and the render loop

`window.game` exposes `{ scene, world, city, tools, selection, iso, sun, renderer }` in the browser console for debugging.
