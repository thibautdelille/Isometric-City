# Isometric City

A Three.js canvas for an isometric, SimCity-style world.

```bash
npm install
npm run dev
```

The map (96×96) starts empty. Open it with `?city` (http://localhost:5180/?city) to start from a whole generated city instead: in the middle, a 64×64 city with a railway loop round it, a station and its train, a grid of roads, towers downtown giving way to mid-rise buildings and then houses toward the edge; round it, countryside: a country road with a road out to each side, farmhouses, meadows and large cornfields. `game.generateCity()` in the console does the same on the current map (it leaves taken tiles alone).

## Controls

- **1–7** or the toolbar: Select, Road, Rail, House, Building, Station, Bulldoze
- **Select**: click a house, a garage, a car, a building or a station to open its card; click empty ground or press Esc to close it. On a house without a garage, hovering the empty spot beside it shows a see-through garage; click it and choose **Build garage** to add one, built in its own stages while the house stays as it is
- **Road**: left-drag to lay a road (L-shaped, previewed until you release)
- **Rail**: the same for railway track; rails connect to neighboring rails with straights, curves and junctions
- **House**: click an empty tile next to a road; the house faces that road and is built in stages (foundation, framing, complete) over about 10 seconds. A house whose road is bulldozed turns to another adjacent road, or to the next road built beside it
- **Building**: click an empty tile next to a road to put up a city building of 3 to 6 floors, facing the road. Its card changes the number of floors: **Add floor**, **Remove floor** or **Set floors…** (any number, at least 1). Each floor can be clicked on its own (it is tinted when hovered or selected): its card shows which floor it is, with **Add balcony** / **Remove balcony** (any floor but the lobby; balconies face the street), **Add floor above**, **Remove this floor** (not the lobby; the floors above move down with their balconies) and **View building**. Some new buildings have a balcony on every upper floor, and floors added on top or above a floor with a balcony get one too; clicking the roof or forecourt opens the building's card. Like houses, it turns to another road if its own is bulldozed
- **Station**: click to place a train station on 4 empty tiles in a row (the tile under the pointer is the second); **R** turns it a quarter turn. Its platform runs along the back edge: lay rails along that side so trains stop at it. Its platform boards show the town's name (random at start; **Rename town** on the station's card changes it)
- **Trains**: a station with rails along its whole platform gets a train, starting there. Trains follow the track (straight on at junctions, around curves), stop at every station they pass with their middle at the station's middle, wait 4 seconds, and turn around at the end of a line. Bulldozing track under a train removes it; its station gets a new one once the track is back
- **Bulldoze**: click or drag to clear tiles (any tile of a station removes all 4)
- **Drive**: on a car's card (a house's car or one in a station parking lot). **W / ↑** accelerates, **S / ↓** brakes then reverses, **A / ←** and **D / →** steer, **Esc** gets out (the car goes back to its spot). The camera follows. The car goes anywhere but into buildings; driving through a cornfield knocks the corn down toward where you're going, and the trail stays
- **Right / middle drag**, **Space + left drag** or **WASD / arrows**: pan
- **Wheel**: zoom toward the cursor
- **Q / E**: rotate the view 90°
- **Esc**: cancel a road drag, then close the card, then go back to Select

## Layout

- `src/core/IsoCamera.js`: orthographic camera at the isometric angle, with pan, zoom and rotation
- `src/core/Sun.js`: directional light whose shadow area follows the camera
- `src/world/World.js`: square tile grid (96×96 in main.js). Tile `(x, z)` covers `[x, x+1] × [z, z+1]` and has a `type` (`grass`, `road`, `rail`, `house`, `building`, `station`, `field`). `world.place(x, z, object3d, type)` and `world.remove(x, z)` set its contents; `world.placeArea(tiles, object3d, type)` puts one object over several tiles. Placed objects are kept out of the scene (clicks raycast them in `world.objects`) and drawn by the batcher: `world.update()` once per frame, `world.refresh(x, z)` after changing a placed object in place. `world.listeners` get `(x, z)` whenever a tile's contents change
- `src/world/Batcher.js`: draws placed objects in few draw calls, merging the meshes of each 8×8-tile chunk into one per material (a full city goes from about 50,000 draw calls to a few thousand). A chunk is rebuilt when one of its tiles changes; parts marked `userData.noBake` (the ghost garage) are drawn by live copies that follow their visibility
- `src/world/TileCursor.js`: hover highlight (white = OK, red = not allowed, orange = bulldoze)
- `src/game/City.js`: building rules: roads connect to neighbors, houses and buildings need an adjacent road and face it (and turn to a new road if theirs is removed), houses are built stage by stage (`city.constructionSpeed`, 0 pauses), `city.buildGarage(x, z)` adds a garage to a house without one, `city.placeBuilding(x, z, { floors })`, `city.setBuildingFloors(x, z, floors)`, `city.insertBuildingFloor(x, z, n)`, `city.removeBuildingFloor(x, z, n)` and `city.setBalcony(x, z, n, on)`, `city.placeRail(x, z)`, `city.placeStation(x, z, facing)` and `city.renameTown(name)` (`city.townName`), bulldozing reconnects roads
- `src/game/Tools.js`: toolbar, mouse handling, the road preview and the see-through station preview
- `src/game/Cornfields.js`: the corn on `field` tiles, one InstancedMesh of stalks per 8×8-tile chunk; `flatten(back, front, radius, heading)` knocks over the stalks a car drives through, and they stay down (`count()` says how many)
- `src/game/Driving.js`: driving a car: keys, speed and steering, bumping into buildings, the following camera, flattening corn
- `src/game/Trains.js`: trains: spawning at stations, following the track, braking for stations and line ends, reversing. `game.trains.paused = true` freezes them
- `src/game/townName.js`: random town names
- `src/game/cards.js`: **what the building cards show**: fields (static or live) and action buttons for `house`, `garage`, `garage-slot` (the empty garage spot), `car`, `building`, `floor` (one floor of a building), `station` and `parked-car` (a car in a station parking lot). Edit this to add content and actions
- `src/game/Selection.js`: picks the house, garage, empty garage spot, car, building floor or station under the mouse (skipping hidden street cars), shows the ghost garage on a hovered spot, draws the hover/selection outlines (tinted for parts with `userData.fill`, such as floors), keeps the card pinned to the building
- `src/ui/Card.js`: the card's DOM (title, fields, actions) and positioning
- `src/assets/road.js`: `createRoad(mask)`, a road tile drawn from which neighbors are roads (straight, bend, T, crossing, dead end). Sidewalks belong to road tiles: every side that does not continue into another road gets one, and corners wrap around blocks
- `src/assets/kit.js`: shared building blocks (cached materials, boxes, gabled buildings, windows)
- `src/assets/rail.js`: `createRail(mask)`, a rail tile (ballast, sleepers, rails) drawn from which neighbors are rails: straight, quarter-circle curve, junction or crossing
- `src/assets/station.js`: `createStation({ name, facing })`, a 4×1 station without track: platform with canopy and benches along the back edge, station building with a clock, a forecourt with lamps on the street side, a parking lot with a few parked cars at each end, and name boards on the platform; `stationFootprint(x, z, facing)` gives its tiles
- `src/assets/building.js`: `createBuilding({ plan, floors, facing, rng })`, a one-tile building with any number of floors: a lobby with a glass storefront, identical upper floors (sharing one geometry, so tall towers stay cheap), each its own clickable part `floor-<n>` and optionally with a balcony on the street side; `plan` is `{ floors, wallColor, trimColor, balconies }`, and `withFloors`, `insertFloor`, `removeFloor` and `withBalcony` return changed plans and a flat roof with a parapet and rooftop equipment; `plan` keeps its colors when floors change. `buildingHeight(floors)` gives its height
- `src/assets/train.js`: `createTrainCar({ cab })`, a commuter train car (a cab with a sloped nose, or a middle car with a pantograph)
- `src/assets/car.js`: `createCar({ type, color })`, a low-poly `suv`, `pickup` or `van`; `pickCar(rng)` picks a random type and color. Every lot has one: parked nose-in on a finished driveway, otherwise at the curb of the street in front (hidden if there's no road there)
- `src/assets/house.js`: `createHouse({ stage, garageStage, plan, rng, facing, garage })`, a house lot (house, front yard, and optionally a garage with driveway) with random colors. `stage` is `foundation` (slab on dirt, lumber pile), `framing` (timber frame) or `complete`; `garageStage` lets a garage added later be at its own stage; `plan` keeps a lot's colors and garage across stages. `facing` is 0–3 quarter turns; `facing` and `garage` are random if omitted (60% get a garage)
- `src/game/generateCity.js`: `generateCity({ world, city })`, the generated city (zoning by distance from the center) and the countryside round it
- `src/assets/corn.js`: a corn stalk (one geometry with vertex colors, merged from stem, arching leaves, cob and tassel), where a tile's stalks stand (`stalkLayout`, the same every time) and the soil tile with furrows (`createFieldTile`); `city.placeField(x, z)` plants one
- `src/main.js`: renderer, lights and the render loop; `?city` and `game.generateCity()`

`window.game` exposes `{ scene, world, city, tools, selection, trains, iso, sun, renderer }` in the browser console for debugging.
