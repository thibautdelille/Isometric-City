# Isometric City

An isometric world you can drive round: an island of towns, farmland, hills, lakes, rivers, a desert and a coast with a port, made up fresh for you. Take any car out of its driveway, your convertible from the station, a farm's tractor, a helicopter off a roof or a boat from the marina, and go anywhere.

It's the City from Rodin, on its own: the same graphics, the same driving, flying and sailing, the same cards and look, with no GitHub, Linear or server behind it. The towns are generated from a seed instead of from PRs.

## Run it

Needs Node 20 or later, and nothing else: there's no build step and no `npm install`.

```bash
npm start
```

Then open http://127.0.0.1:5180. It listens on this machine only.

It's also played online at https://city.tibo.dev, deployed from `main` ([Hosting](docs/architecture.md#hosting)).

To look like the Claude desktop app's Code tab, as Rodin does, extract its design tokens once (the page has fallbacks without them):

```bash
npm run tokens
```

## Play

- **Look round**: right or middle drag, Space + drag, WASD or the arrow keys to pan; the wheel to zoom; Q and E to turn the view. The **towns** menu (top left) glides to a town.
- **Click** a house, a building's floor, a garage, a car, a crane, a heliport or a boat for its card. Its buttons change the town: build a garage, frame and finish a house, add a floor, put up a crane, land a helicopter.
- **Drive** a car (its card's **Drive**): the arrow keys, Space to drift, C to see from behind, H for high beams, Esc to park. Through the fields you leave a trail.
- **Fly** a helicopter off its heliport: W and S up and down, A and D to turn, the arrows to lean.
- **Sail** a boat: the arrow keys, as a car.
- **Find** (⌘F) any house, shop, building, car or plate.
- **R** puts everything back: parks what you drive, stands up the fences, the horses, the corn and the wrecked cars.
- **Time of day** (the sun button): your clock's, a day of its own every twelve minutes, always noon or always night.
- **New world** (the globe button) makes other towns; it takes a second click, as it throws this one away.

The [player's guide](docs/city.md) has all of it. What you build is kept in this browser.

## Docs

- [Playing](docs/city.md): what's in the world and everything you can do in it.
- [Architecture](docs/architecture.md): how it's put together, and which files come from Rodin.
- [AGENTS.md](AGENTS.md): the rules for changing it.
