# Architecture

The game is a static page and a tiny server. There's no build step and no framework: the page loads its ES modules as they are, with three.js and cannon-es vendored in `public/vendor/` and mapped by an import map in `index.html`.

| What | File |
|---|---|
| Serves `public/` on 127.0.0.1:5180 (GET and HEAD only, checking the Host header); with `PUBLIC_HOSTS` set, on every interface for those names only (see Hosting) | `server.js` |
| The page: the top bar, the City, the card, Find, the loading scene's box, the toast | `public/index.html` |
| The game round the City: cards and their buttons, Find (⌘F), the towns menu, the time of day, New world, Put back (R) | `public/app.js` |
| The world: towns, neighborhoods, houses, buildings, cars and stations made up from a seed; your edits over it, by lot; the names the cards show | `public/world.js` |
| The look: Rodin's styles for the City, its cards, menus and controls, over the Claude desktop design tokens | `public/styles.css`, `public/tokens.css` (generated, not in git) |
| Drawing the City's still parts in batches: tens of thousands of meshes merged into about a thousand draw calls (see Speed) | `public/batch.js` |
| Lowering the canvas's resolution while frames come slow, and raising it back (see Speed) | `public/quality.js` |
| The City itself | `public/city/` |

## The City (`public/city/`)

**Copied from Rodin, unchanged.** Every file in `public/city/` is Rodin's (`public/city/` in the Rodin repo), as it was at Rodin's commit `ebe0b0f` ("City: grow bigger fields, and drive the farms' tractors and pickups"). Keep them unchanged, so they can be copied over again when Rodin's City moves on: wrap them or pass options from `app.js` or `world.js` instead. Their comments talk about PRs, tickets and worktrees because that's what Rodin draws with them; here the same fields mean houses, cars and construction (see below). Rodin's `docs/architecture.md` describes each file.

`city-canvas.js`'s `mountCityCanvas(container, { onPick })` sets up the renderer, the camera, the sky, the physics and everything that moves, and returns the City:

- `city.update(model)` builds the towns from a model (`town.js` describes its shape at the top);
- `onPick(pick)` is called with what you clicked (`town.pickOf`), or null;
- `city.pin(pick, el)` keeps the card beside it, `city.show(pick)` glides there;
- `city.drive(pick)`, `city.fly(pick)`, `city.sail(pick)` hand you the car, helicopter or boat;
- `city.tidy()` puts everything back;
- `city.sky.configure({ mode, minutes, hour })` sets the time of day.

`window.city` is the City, for poking at it from the devtools console.

## Speed

The towns are made of tens of thousands of small meshes, and three.js makes a draw call for each, twice with the sun's shadows: about 24,000 a frame for a whole island, more than most machines can send 60 times a second. Two wrappers from `app.js`, outside the City's copied files, bring that down:

- **`batch.js`** merges the meshes that don't move into one per material and shadow settings, per 64-unit square of the map; the parts of the cars, boats, farm vehicles and horses that share a group are merged in that group's frame and ride with it. That takes a whole island to about 2,500–3,700 draw calls, and a town close up from about 4,700 to about 900, drawn the same to the pixel. The original meshes stay in the scene on layer 1, which the camera doesn't draw but the City's raycasters (picking, the chase view, the helicopter) are set to see, so clicking, outlines and cards work as before; the merged meshes can't be hit. After each frame it checks whether a batched mesh moved, hid, changed material or left the scene: the moving things' parts and the map near what you steer every frame, the rest of the map an eighth at a time, and all of it after `city.drive`, `fly`, `sail` or `tidy`. One that did is drawn on its own from then on, and its batch merged again without it. After `city.update` it takes in the new meshes, and every second the cars, boats and horses that came. `city.batches.stats()` says how many meshes are batched, into how many batches, and how long the check takes.
- **`quality.js`** watches the frames: after two 2-second spells slower than 45 a second it lowers the renderer's pixel ratio by a quarter (not below 1), and after three quicker than 57 it raises it back, never to a ratio that was too slow. `city.quality.stats()` says where it is.

## The model

`world.js` makes the model `city.update` takes, in Rodin's shape, from a seeded random:

| Rodin's field | Means here |
|---|---|
| A **town** (`cities[]`), its station's `name` | A town, named from a list. The first one's id is `""`, which is what gives it your convertible. |
| A **neighborhood**, its `name` | A street (Maple, Oak...), which `town.js` names the streets and the park after. |
| A **lot**'s `stage`: `complete`, `framing`, `foundation` | A finished house, one in its frame, a foundation. |
| `floors` | A building of that many floors. |
| `label` | A shop's or building's sign, or a site board's text. |
| `garage`, `open` | A garage, its door up. |
| `car` | The car in the driveway, by its plate. `town.js` picks its kind and color from the plate, and so does `carName()`. |
| `reviewers` | People in the front yard, or on each floor's balcony. |
| `approved` (a building's floors) | Flags on the balconies. A house's `approved` and a building's `topApproved` would put an "Approved" sign on the roof, so the game doesn't set them. |
| `preview`, `previewable` | A crane and its beacon's state; the spot for one. |
| `heliport`, `helicopter` | A heliport on the roof, a helicopter on it. |
| A station's `sections` | The car park's sections, their cars by plate. |
| A station's `release` | The express on the siding. |

`asker` and `asking` aren't used: Rodin draws a GitHub avatar (from its own server) and a Claude session's question for them.

What you change on a card is kept in localStorage (`isocity.world`: the seed, and your edits by lot id) and laid over the generated world. Where the City put the towns, neighborhoods and houses (and where you dragged houses) is `layout.js`'s, under its own key (`rodin.cityLayout`). New world clears both.

## Vendored libraries

| Library | Files | Rebuild with | License |
|---|---|---|---|
| three.js and its `BufferGeometryUtils.js` addon | `public/vendor/three.module.js`, `BufferGeometryUtils.js` | `npm run vendor:three` (version pinned in `scripts/vendor-three.mjs`) | `public/vendor/THREE-LICENSE.txt` |
| cannon-es (physics, for driving) | `public/vendor/cannon-es.js` | `npm run vendor:cannon` (version pinned in `scripts/vendor-cannon.mjs`) | `public/vendor/CANNON-LICENSE.txt` |

`public/tokens.css` is the Claude desktop app's design tokens, extracted from your own Claude.app by `npm run tokens` (`scripts/extract-tokens.mjs`). It's derived from Claude's stylesheet, so like Rodin's it isn't in git; `styles.css` falls back to its own values without it.

## Hosting

It's played at https://city.tibo.dev, from Railway: a service built from this repository's `main` branch, which runs `npm start` on every push. Railway gives the server its `PORT`, and the service sets `PUBLIC_HOSTS` to the names it answers to (`city.tibo.dev` and its Railway domain). With `PUBLIC_HOSTS` set the server listens on every interface, as Railway's proxy needs, and still turns away any other Host. The name is a CNAME at tibo.dev's DNS (GoDaddy) pointing at Railway.
