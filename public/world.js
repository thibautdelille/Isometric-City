// The world the game shows: towns made up from a seed, in the shape
// city/town.js lays out (the model described at its top). There's no data
// behind it: each town's neighborhoods, houses, buildings, cars and station
// are picked by a seeded random, so the same seed makes the same world every
// time. What you change in the game (a garage built, a floor added, a house
// finished) is kept as edits over it, by lot, in localStorage.
//
// Each lot and car also gets the names its card shows (who lives there, the
// shop, its address, a car's plate), kept beside the model in `info`.
import { seeded } from "./city/terrain.js";
import { CAR_COLOR_NAMES, CAR_LABELS, pickCar } from "./city/car.js";

const STORE = "isocity.world";

const TOWN_NAMES = ["Ashford", "Millbrook", "Kingsbridge", "Fairhaven", "Elmstead", "Thornbury", "Westcliff", "Oakvale", "Redwater", "Larkspur", "Brightwater", "Stonehill"];
const STREET_NAMES = ["Maple", "Oak", "Elm", "Cedar", "Birch", "Willow", "Chestnut", "Juniper", "Laurel", "Hazel", "Aspen", "Poplar", "Rowan", "Linden", "Magnolia", "Hawthorn", "Sycamore", "Alder", "Holly", "Larch", "Spruce", "Walnut", "Beech", "Ivy"];
const FAMILIES = ["Okafor", "Lindqvist", "Moreau", "Tanaka", "Silva", "Novak", "Haddad", "Kowalski", "Brennan", "Ito", "Mensah", "Delgado", "Fischer", "Rossi", "Nakamura", "Patel", "Murphy", "Laurent", "Svensson", "Abara", "Costa", "Weber", "Kim", "Duarte", "Hughes", "Rahman", "Varga", "Quinn", "Sato", "Bianchi", "Osei", "Berg", "Ferreira", "Walsh", "Mori", "Ahmed"];
const SHOPS = ["Bakery", "Post Office", "Bookshop", "Corner Cafe", "Flower Shop", "Library", "Clinic", "Hardware", "Bike Shop", "Barber", "Deli", "Pharmacy", "Toy Shop", "Tailor", "Ice Cream", "Pizzeria", "Fishmonger", "Record Shop"];
const TOWERS = ["{street} Tower", "{town} Bank", "{street} House", "The {street}", "{town} Hotel", "{street} Court", "Town Hall", "{town} Gazette", "{street} Offices"];
const TENANTS = ["Architects", "Dentist", "Insurance", "Law firm", "Studio", "Accountants", "Travel agent", "Design shop", "Software", "Radio station", "Yoga", "Apartments", "Apartments", "Apartments"];
const LOT_SECTIONS = [["Short stay", "Level 1"], ["Long stay", "Level 1"], ["Commuters", "Bay A"], ["Visitors", "Bay B"], ["Staff", "Reserved"]];

// How many towns, and lots in each neighborhood.
const TOWNS = 4;
const HOODS = 3;
const LOTS = [9, 16];
const HOME_LOTS = [13, 18]; // the first town is the biggest: yours, with your convertible

const pick = (rng, list) => list[Math.floor(rng() * list.length)];
const between = (rng, [lo, hi]) => lo + Math.floor(rng() * (hi - lo + 1));
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const possessive = (family) => `The ${family}${family.endsWith("s") ? "es" : "s"}`;

/** A car's plate: two letters and three digits, the same for the same `rng`. */
function plate(rng) {
  const letters = "ABCDEFGHJKLMNPRSTUVWXYZ";
  return `${letters[Math.floor(rng() * letters.length)]}${letters[Math.floor(rng() * letters.length)]}-${100 + Math.floor(rng() * 900)}`;
}

/** What a car (by its plate) looks like, as town.js draws it: "Red SUV". */
export function carName(id) {
  const spec = pickCar(seeded(`ticket:${id}`));
  return `${CAR_COLOR_NAMES[spec.color] || ""} ${CAR_LABELS[spec.type] || "car"}`.trim();
}

/**
 * The world for `seed`: { model, info }. `model` is what City.update takes;
 * `info` the names behind it: info.lots (by lot id: { town, street, number,
 * kind: 'home' | 'shop' | 'tower', family, name, tenants }), info.cars (by
 * plate: { owner, where }), info.towns ([{ id, name, first: a lot id }]).
 */
export function generateWorld(seed) {
  const rng = seeded(`world:${seed}`);
  const plates = new Set();
  const newPlate = () => {
    let p;
    do p = plate(rng);
    while (plates.has(p));
    plates.add(p);
    return p;
  };
  const townNames = [...TOWN_NAMES].sort(() => rng() - 0.5).slice(0, TOWNS);
  const streets = [...STREET_NAMES].sort(() => rng() - 0.5);
  const info = { lots: {}, cars: {}, towns: [] };
  const cities = townNames.map((town, t) => {
    // The first town's id is "": town.js puts your convertible at its station.
    const id = t === 0 ? "" : `${seed}-${t}`;
    const prefix = `${seed}-${t}:`;
    const neighborhoods = Array.from({ length: HOODS }, (_, h) => {
      const street = streets[(t * HOODS + h) % streets.length];
      const count = between(rng, t === 0 ? HOME_LOTS : LOTS);
      const lots = Array.from({ length: count }, (_, i) => {
        const lotId = `${prefix}${h}-${i}`;
        const at = { town, street, number: 2 * i + 1 + (h % 2) };
        const roll = rng();
        // A building: offices and flats over a lobby, a floor each.
        if (roll < 0.14) {
          const floors = between(rng, [3, 9]);
          const name = pick(rng, TOWERS).replace("{street}", street).replace("{town}", town);
          const heliport = rng() < 0.55;
          const reviewers = Array.from({ length: floors }, () => (rng() < 0.3 ? between(rng, [1, 2]) : 0));
          const approved = Array.from({ length: floors }, (_, f) => (rng() < 0.15 ? f + 1 : 0)).filter(Boolean);
          const car = rng() < 0.7 ? newPlate() : null;
          info.lots[lotId] = { ...at, kind: "tower", name, tenants: Array.from({ length: floors }, (_, f) => (f === 0 ? "Lobby" : pick(rng, TENANTS))) };
          if (car) info.cars[car] = { owner: name, where: `at the curb outside ${name}` };
          return {
            id: lotId,
            stage: "complete",
            garage: false,
            car,
            floors,
            label: name,
            ...(heliport ? { heliport: true } : {}),
            ...(heliport && rng() < 0.7 ? { helicopter: true } : {}),
            ...(reviewers.some(Boolean) ? { reviewers } : {}),
            ...(approved.length ? { approved } : {}),
            ...(rng() < 0.12 ? { preview: pick(rng, ["deploying", "ready", "starting"]) } : {}),
          };
        }
        // A house being built: its frame, or just its foundation, with a
        // board saying what it'll be.
        if (roll < 0.27) {
          const stage = roll < 0.22 ? "framing" : "foundation";
          const shop = rng() < 0.4;
          const family = pick(rng, FAMILIES);
          const name = shop ? pick(rng, SHOPS) : `${possessive(family)}' house`;
          info.lots[lotId] = { ...at, kind: shop ? "shop" : "home", family, name };
          return { id: lotId, stage, garage: false, car: null, label: shop ? `New ${name}` : `${possessive(family)}' new home`, ...(rng() < 0.5 ? { preview: "deploying" } : {}) };
        }
        // A finished house: a family's, or a shop with its sign on the ridge.
        const shop = rng() < 0.16;
        const family = pick(rng, FAMILIES);
        const name = shop ? pick(rng, SHOPS) : `${possessive(family)}' house`;
        const garage = rng() < 0.7;
        const car = rng() < 0.75 ? newPlate() : null;
        info.lots[lotId] = { ...at, kind: shop ? "shop" : "home", family, name };
        if (car) info.cars[car] = { owner: shop ? `the ${name}` : possessive(family), where: `at ${at.number} ${street} St` };
        return {
          id: lotId,
          stage: "complete",
          garage,
          car,
          ...(shop ? { label: name } : {}),
          ...(garage && rng() < 0.2 ? { open: true } : {}),
          ...(rng() < 0.3 ? { reviewers: between(rng, [1, 3]) } : {}),
          ...(rng() < 0.06 ? { preview: pick(rng, ["ready", "deploying", "starting", "failed", "asleep"]) } : { previewable: true }),
        };
      });
      return { id: `${prefix}${street.toLowerCase()}`, name: street, lots };
    });
    // The station's car park: a few sections, their cars by plate.
    const sections = [...LOT_SECTIONS]
      .sort(() => rng() - 0.5)
      .slice(0, between(rng, [2, 4]))
      .map(([team, cycle], s) => {
        const cars = Array.from({ length: between(rng, [3, 8]) }, newPlate);
        for (const c of cars) info.cars[c] = { owner: null, where: `in ${town} station's car park, ${team}` };
        return { id: `${prefix}lot-${s}`, team, cycle, cars };
      });
    // Your town's station has the express waiting on its siding.
    const release = t === 0 ? { id: `${prefix}express`, title: `Express to ${townNames[1]}` } : null;
    info.towns.push({ id, name: town, first: neighborhoods[0].lots[0].id });
    return { id, neighborhoods, station: { name: town, sections, release } };
  });
  return { model: { cities }, info };
}

/**
 * The saved world: its seed, and your edits by lot id. A new seed the first
 * time, so each player gets a world of their own.
 */
export function loadSaved() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) || "null");
    if (saved && typeof saved.seed === "string" && saved.edits && typeof saved.edits === "object") return saved;
  } catch {
    // Unreadable: start again.
  }
  const saved = { seed: Math.random().toString(36).slice(2, 8), edits: {} };
  save(saved);
  return saved;
}

export function save(saved) {
  try {
    localStorage.setItem(STORE, JSON.stringify(saved));
  } catch {
    // Private browsing, or full: the world still works, it just isn't kept.
  }
}

/** The model with `edits` over it: each lot's own fields replaced by its edit's. */
export function applyEdits(model, edits) {
  return {
    cities: model.cities.map((c) => ({
      ...c,
      neighborhoods: c.neighborhoods.map((n) => ({
        ...n,
        lots: n.lots.map((l) => {
          const e = edits[l.id];
          if (!e) return l;
          const lot = { ...l, ...e };
          for (const k of Object.keys(lot)) if (lot[k] === null && k !== "car") delete lot[k];
          return lot;
        }),
      })),
    })),
  };
}

/** A few words on the whole world, for the top bar: "4 towns · 120 houses · 95 cars". */
export function worldSummary(model) {
  let houses = 0, buildings = 0, cars = 0;
  for (const c of model.cities) {
    for (const n of c.neighborhoods)
      for (const l of n.lots) {
        if (l.floors) buildings++;
        else houses++;
        if (l.car) cars++;
      }
    for (const s of c.station.sections) cars += s.cars.length;
  }
  return [plural(model.cities.length, "town", "towns"), plural(houses, "house", "houses"), plural(buildings, "building", "buildings"), plural(cars, "car", "cars")].join(" · ");
}
