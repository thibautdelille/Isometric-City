// Lays out Rodin's Focus as towns on the World grid, one per person shown
// (you, and the colleagues you pick). A town has a train station, whose
// parking lot holds the Linear tickets with no PR or worktree (and, while a
// production release waits on your approval, its train on a siding), and three
// neighborhoods (open PRs, PRs waiting on a review, work in progress), each
// of city blocks with a house lot per PR card and a park bearing its name.
// The hills and water come first (terrain.js), then the towns, each on flat dry ground as
// near as there is to its place in a grid (3 make a triangle, 4 a square),
// moved a little so they don't line up. The railway joins each town's track
// to its nearest town's, winding round the hills (route.js), the links
// making lines; one train (trains.js) runs each line, back and forth,
// stopping at every station. Roads join the towns, over the hills where
// that's shorter, and over the track at level crossings (crossing.js), whose
// barriers come down as a train nears. Where the streets meet a town's main
// road, traffic lights take turns; where one ends at another, a stop sign;
// each junction has its streets' names, and the roads their speed limits
// and, leaving a town, a sign to the towns ahead (traffic.js). Both cross water on bridges
// (bridge.js). Forests and meadows (nature.js) cover the open country
// round them. Farms (farm.js) dot the country too, their windmills turning,
// each with a dirt lane (lane.js) to the nearest road, tractors and pickups
// driving along them (commuters.js); beside those nearest the towns, a big
// field of corn, wheat, cabbages or ploughed soil (corn.js) with a lane round
// it, which the car you drive leaves its trail in. A quarter of the island
// is desert (terrain.js's planDesert): cacti and Joshua trees instead of
// woods, and ranches (ranch.js) instead of farms, with no fields.
//
// The model (from cityModel() in app.js):
//   { cities: [{ id, neighborhoods: [{ id, name, lots: [{ id, stage, garage, car }] }],
//     station: { name, sections: [{ id, team, cycle, cars: [ticket] }], release: { id, title } | null } }] }
// (or one town's { neighborhoods, station }). Lot ids are unique across towns.
// - asker: on a review's lot, who asked for the review (the PR's author): a
//   sign with their face and login stands along the house's ridge, or on
//   the building's roof (badge.js)
// - release: a production release PR waiting on the town's owner's approval:
//   a train parked on a siding beside the station's track (siding.js), its
//   title along the roof; picking it picks that PR (its id, like a lot's)
// - stage: 'complete' (an open PR), 'framing' (a draft PR) or 'foundation'
//   (a worktree with no PR yet)
// - floors: for a stack, how many PRs it has: it's a building instead, one
//   floor per PR from the bottom of the stack ('floor-1') up, with the car at
//   the curb
// - heliport: for a stack, whether one of its PRs has a worktree on this Mac:
//   a heliport on the building's roof ('heliport')
// - helicopter: whether one of those worktrees' dev servers runs: a
//   helicopter on the heliport, its rotor turning
// - reviewers: how many reviewers the PR has, each a person standing in the
//   front yard; for a stack, how many each floor's PR has (bottom first),
//   standing on that floor's balcony (in the forecourt for the lobby, which
//   has none)
// - approved: whether the PR is approved: a flag (of the country you're in)
//   by the front door; for a stack, the floors whose PR is approved, a flag
//   on the floor's balcony (beside the entrance for the lobby)
// - approved, and topApproved for a stack: whether the PR (the stack's top
//   PR) is approved: a green "Approved" sign along the ridge, or the
//   building's roof (badge.js), above the asker's when there's one
// - label: what the lot's work is about, in a few words: on a board at the
//   back of a house being built (billboard.js), with its ticket; else on a
//   sign along the ridge, or the building's roof, under the others (badge.js)
// - asking: whether a Claude session in one of its worktrees waits on your
//   answer: a "?" speech bubble floats over it, bobbing (badge.js)
// - preview: the PR's preview environment (its stack's top PR's, for a
//   building), as its state: 'ready', 'deploying', 'starting', 'failed' or
//   'asleep': a tower crane at the back corner of the lot, or on the
//   building's roof ('crane', crane.js), its beacon showing the state
// - previewable: whether you can ask for one (your PR, with none yet): the
//   spot where its crane would go ('crane-slot'), see-through while hovered
// - garage: whether the PR has a worktree on this Mac
// - open: whether that worktree's dev server runs (the garage door is up)
// - car: the Linear ticket parked at the lot (its id), or null
// - sections: the station's parking lot, a section per team and cycle with
//   their names painted on it, and its tickets' cars in the stalls
//
// A neighborhood is a grid of blocks with roads all round each: a block is 4
// by 3, 3 by 4 or 4 by 4 lots, its lots round its edge each facing the road
// beside it, back gardens in the middle, and one block gives a 2×2 corner to
// the park. A town fits its neighborhoods (those with lots) together one of
// a few ways (in a row, one beside two stacked, two over one, ...), picked
// from the most compact, so no two towns look alike; neighborhoods that
// touch share the road between them. Tiles left over with roads all round
// become gardens.
//
// The station district is above the neighborhoods: the track (running
// SPUR tiles past the town either side, where a link to another town joins it), the
// station facing south, the lot's rows of sections, and a road, which is the
// top road of the neighborhoods below it, and whose ends the roads to other
// towns start from.
//
//        x0  x0+1 ...
//        ═══════════════════      track (a line's)
//            [ station  ]
//            ▤▤ ▤ ▤▤▤             parking lot, its sections in rows
//        ╔════╦════╗              road
//        ║⌂⌂⌂⌂║🌳🌳⌂⌂║              a row of blocks, 4 by 3 here,
//        ║⌂··⌂║🌳🌳·⌂║              lots round the edge, gardens (·)
//        ║⌂⌂⌂⌂║⌂⌂⌂⌂║              in the middle
//        ╠════╬════╝
//        ║⌂⌂⌂⌂║  ...
import * as THREE from "three";
import { createHouse, partOf } from "./house.js";
import { buildingHeight, createBuilding } from "./building.js";
import { createHeliport, createHeliportSlot } from "./heliport.js";
import { createCrane, createCraneSlot, beaconMaterial, BEACON } from "./crane.js";
import { createCar, pickCar } from "./car.js";
import { createRoad, DIRECTIONS } from "./road.js";
import { bendOf, createRoadBend } from "./bend.js";
import { createRail } from "./rail.js";
import { createStation, STATION_LENGTH } from "./station.js";
import { createConvertible } from "./convertible.js";
import { createSiding, createTurnout, openSiding } from "./siding.js";
import { createApprovedSign, createAskBubble, createLabelSign, createNameSign } from "./badge.js";
import { createSiteSign } from "./billboard.js";
import { Trains } from "./trains.js";
import { createCrossing } from "./crossing.js";
import { createGarden, createPark } from "./park.js";
import { createTerrain, disposeTerrain, flatten, groundCorners, planDesert, planHills, planWater } from "./terrain.js";
import { createBridge, deckHeights } from "./bridge.js";
import { createFarm } from "./farm.js";
import { createRanch } from "./ranch.js";
import { createLane, drapeLane } from "./lane.js";
import { drape } from "./drape.js";
import { createNature, disposeNature, planNature } from "./nature.js";
import { createCorn, CROPS } from "./corn.js";
import { route } from "./route.js";
import { coveAnchorages, createMarina, createPort, placeOnSite, planCoast } from "./coast.js";
import { createParkingSection, sectionWidth } from "./parking.js";
import { createPerson } from "./person.js";
import { createFlag } from "./flag.js";
import { Layout } from "./layout.js";
import { CORNER, createGuideSign, createMarkings, createSpeedSign, createStopSign, createStreetSign, createTrafficLight, place as placeTraffic, roadside, setTrafficTime } from "./traffic.js";

const BLOCKS = [[4, 3], [3, 4], [4, 4]]; // a block's sizes, lots wide by deep
const PARK = 2; // a park is PARK × PARK tiles, in a block's corner
const PARK_EDGE = 3; // of which this many are on the block's edge, where lots go
const TOWN_GAP = 12; // tiles between two towns' places in the grid, besides their own size
const TOWN_SPACE = 8; // tiles of open country, at least, between two towns
const JITTER = 4; // tiles a town's place in the grid is moved, at most, either way
const SEARCH = 30; // tiles from its place, at most, a town looks for flat ground
const SITE_MARGIN = 3; // tiles of flat ground round a town's site
const SPUR = 2; // tiles of a town's track past it either side
const EDGE = 3; // tiles kept clear along the world's edges
const HILL_COST = 40; // for the railway, a hill tile (per level, and once more)
const CLIMB = 1.4; // for a road, a tile up or down a slope (a level one is 1)
const BRIDGE = 7; // tiles of water a bridge spans, at most
const FARMS = 20; // farms out in the country, at most
const FARM = { depth: 3, widths: [3, 4], apart: 15 }; // tiles; tiles between two farms' middles
const COUNTRY_CLEAR = 2; // tiles between a farm and anything else built, or water
// Fields (corn.js: corn, wheat, cabbages, ploughed) beside the farms nearest
// the towns: how many at most, their sides (tiles, inside the dirt lane round
// each), and how many sizes and sides of its farm to try for each.
const CORN = { most: 16, long: [7, 12], short: [5, 8], tries: 16 };
const BRIDGE_COST = { rail: 4, road: 3 }; // a tile of bridge
const CROSSING_REACH = 2.2; // a crossing closes while a train's car is this near (tiles)
const BARRIER_SPEED = 1.6; // of a barrier's travel, a second
const FLASH_SECONDS = 0.5; // each lamp's turn
// Where a building's car parks: at the curb of the street in front, in the
// lot's coordinates (front toward +Z), as house.js parks a house's.
const BUILDING_CAR = { x: 0.02, y: 0.012, z: 0.67 };
// The middle of a building's roof (its CENTER_Z in building.js).
const ROOF_Z = -0.05;
// A PR's preview's crane (crane.js): at the back corner of a house's lot,
// clear of the garage, its jib out over the house; or on a building's roof,
// in the corner clear of the heliport and the water tank. `yaw` turns the jib
// toward the house (or across the roof).
const CRANE = {
  house: { x: 0.4, z: -0.4, height: 0.74, reach: 0.52, foot: true, yaw: Math.atan2(-0.53, 0.28) },
  roof: { x: 0.29, z: -0.33, height: 0.42, reach: 0.4, foot: false, yaw: Math.atan2(-0.29, 0.28) },
};
const CRANE_SWING = { speed: 0.35, angle: 0.9 }; // while it deploys: radians a second, either way
const BLINK = 1.4; // the deploying beacons' blinks a second
// Where reviewers stand, first spot first, in a lot's coordinates: on a
// house's lawn between the front path and the driveway; on a building's
// balcony either side of its door, in the floor's coordinates (BALCONY and
// FRONT_Z in building.js); in a building's forecourt either side of its
// entrance. More reviewers than spots: the spots fill up.
const YARD_SPOTS = { y: 0.01, at: [[-0.03, 0.3], [0.05, 0.25], [-0.1, 0.24], [0.04, 0.37], [-0.1, 0.37], [-0.03, 0.18]] };
const BALCONY_SPOTS = { y: 0.016, at: [[0.16, 0.35], [-0.16, 0.35], [0.25, 0.35], [-0.25, 0.35], [0.09, 0.36], [-0.09, 0.36]] };
// Where an approved PR's flag hangs, in the same coordinates: on the wall
// beside a house's front door (DOOR_X, FRONT_Z and FOUNDATION in house.js),
// from a balcony's front corner (on its railing), and on a building's front
// wall beside its entrance, clear of the canopy.
const DOOR_FLAG = { x: -0.142, y: 0.19, z: 0.064 };
const BALCONY_FLAG = { x: 0.29, y: 0.086, z: 0.4 };
const ENTRANCE_FLAG = { x: 0.22, y: 0.19, z: 0.304 };
// Where a review's name sign stands, in the same coordinates: on a house's
// ridge (HOUSE and FOUNDATION in house.js: the ridge runs along X over the
// house's middle), and along the front of a building's roof, inside its
// parapet and clear of the heliport (WIDTH, DEPTH and CENTER_Z in
// building.js; its y is the roof's, buildingHeight).
const RIDGE_SIGN = { x: -0.13, y: 0.47, z: -0.12, width: 0.56 };
const ROOF_SIGN = { x: 0, z: 0.245, width: 0.64 };
// Where a building site's board stands: across the lot's edge that's away
// from the camera's first view (IsoCamera's azimuth, from +X+Z), so it stands
// behind the house: its back edge (HOUSE in house.js: the back wall is at z
// -0.3) when the lot faces the camera (facing 0 or 1), else its front, by
// the sidewalk.
const SITE_SIGN = { x: 0, back: -0.43, front: 0.44 };
// How high a "?" floats over a house being built (its framing's ridge, about).
const FOUNDATION_TOP = 0.5;
const BOB = { height: 0.025, speed: 2.4 };
// Your convertible's stall at your station, in the station's coordinates
// (station.js: the middle stall right of the building; on its asphalt).
const CONVERTIBLE_STALL = { x: 1.375, y: 0.016, z: 0.04 }; // a "?" bobbing: how far, radians a second
const FORECOURT_SPOTS = { y: 0.012, at: [[0.22, 0.42], [-0.22, 0.42], [0.3, 0.39], [-0.3, 0.39], [0.26, 0.47], [-0.26, 0.47]] };
const ROTOR_SPEED = 5; // radians a second
const SAIL_SPEED = 0.9; // a windmill's sails, radians a second
// Where the wind blows from, so where every windmill faces: a turn about Y
// from +Z, toward the camera's first view (IsoCamera's azimuth), a little aside.
const WIND = Math.PI / 4 - 0.4;

/** Whether a part (a heliport) has a helicopter on it. */
function hasHelicopter(group) {
  let found = false;
  group?.traverse((o) => { if (o.userData.helicopter) found = true; });
  return found;
}

/** A random function seeded by a string, so a PR's house keeps its look. */
function seeded(text) {
  let h = 1779033703 ^ text.length;
  for (let i = 0; i < text.length; i++) {
    h = Math.imul(h ^ text.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}

const carFor = (ticket) => pickCar(seeded(`ticket:${ticket}`));

/**
 * Lays out the parking lot's sections in rows: { width (tiles), rows: [[{
 * section, x, width }]] }. At least as wide as the station, and about three
 * times wider than deep.
 */
function parkingPlan(sections, size) {
  const items = sections.map((section) => ({ section, width: sectionWidth(section.cars.length) }));
  const total = items.reduce((n, i) => n + i.width, 0);
  const width = Math.min(size - 2, Math.max(STATION_LENGTH, Math.ceil(Math.sqrt(total * 3)), ...items.map((i) => i.width)));
  const rows = [];
  let used = width;
  for (const item of items) {
    const w = Math.min(item.width, width);
    if (used + w > width) {
      rows.push([]);
      used = 0;
    }
    rows[rows.length - 1].push({ section: item.section, x: used, width: w });
    used += w;
  }
  return { width, rows };
}

/**
 * A neighborhood's plan, in its own tiles (0, 0 the corner of its roads):
 * { id, name, width, height, roads: [[x, z]], slots: [{ key, x, z, facing,
 * lot }] (every lot, lot null where it's empty), lots (the slots with a
 * lot), park: { x, z } (its top-left tile), kept }. `kept` is what layout.js
 * keeps of it, changed to fit: `saved`, or a new one. Its blocks are one of
 * BLOCKS (4 by 3, 3 by 4 or 4 by 4), whichever leaves the fewest lots over
 * (`rng` breaks ties), in a grid about as square as it can be, the last row
 * short if it comes out that way. A block's lots go round its edge, each
 * facing its road (see edgeLots); the tiles in the middle are back gardens
 * (see planTown). One block gives a PARK × PARK corner to the park; it's
 * filled last, so the lots left over are beside the park (gardens too).
 *
 * Kept, each house stays on its lot; a new one takes the first lot free,
 * and a closed PR's lot stays empty (a garden) till another one takes it.
 * Out of lots, it gets another block, beside the others where that keeps it
 * squarest; a block emptied at the end goes again.
 */
function planNeighborhood(hood, rng, saved) {
  let kept = saved && BLOCKS.some(([w, d]) => w === saved.bw && d === saved.bd) && saved.blocks?.length && saved.park ? structuredClone(saved) : null;
  if (!kept) {
    let best = null;
    for (const [w, d] of BLOCKS) {
      const room = edgeLots(w, d).length;
      const n = Math.max(1, Math.ceil((hood.lots.length + PARK_EDGE) / room));
      const waste = n * room - PARK_EDGE - hood.lots.length + rng() * 0.9;
      if (!best || waste < best.waste) best = { bw: w, bd: d, blocks: n, waste };
    }
    const { bw, bd, blocks } = best;
    const cols = Math.min(blocks, Math.max(1, Math.round(Math.sqrt(blocks)) + (rng() < 0.4 ? 1 : 0)));
    const block = Math.floor(rng() * blocks);
    kept = {
      bw,
      bd,
      blocks: Array.from({ length: blocks }, (_, b) => [b % cols, Math.floor(b / cols)]),
      park: { block, x: rng() < 0.5 ? 0 : bw - PARK, z: rng() < 0.5 ? 0 : bd - PARK },
      slots: {},
    };
  }
  kept.slots ||= {};
  const { bw, bd, park } = kept;
  const edges = edgeLots(bw, bd);
  const inPark = (b, { x, z }) => b === park.block && x >= park.x && x < park.x + PARK && z >= park.z && z < park.z + PARK;
  // Every lot's key, in the order they fill: the park's block last.
  const order = () => {
    const keys = [];
    const blocks = [...kept.blocks.keys()].filter((b) => b !== park.block).concat(park.block);
    for (const b of blocks) edges.forEach((e, i) => !inPark(b, e) && keys.push(`${b}.${i}`));
    return keys;
  };
  // The houses that went (their lots empty now), and any lot that's no more.
  const here = new Set(hood.lots.map((l) => l.id));
  const valid = new Set(order());
  const taken = new Set();
  for (const [id, key] of Object.entries(kept.slots)) {
    if (!here.has(id) || !valid.has(key) || taken.has(key)) delete kept.slots[id];
    else taken.add(key);
  }
  // The new ones, on the first lots free, in another block if need be.
  for (const lot of hood.lots) {
    if (kept.slots[lot.id]) continue;
    let free = order().find((k) => !taken.has(k));
    while (!free) {
      kept.blocks.push(nextBlock(kept.blocks, bw, bd));
      free = order().find((k) => !taken.has(k));
    }
    kept.slots[lot.id] = free;
    taken.add(free);
  }
  // A block emptied at the end goes (not the park's).
  for (let last = kept.blocks.length - 1; last > 0 && last !== park.block && ![...taken].some((k) => k.startsWith(`${last}.`)); last--) kept.blocks.pop();

  const roads = [];
  for (const [gx, gz] of kept.blocks) {
    const bx = gx * (bw + 1), bz = gz * (bd + 1);
    // The roads round it (shared with the blocks beside it).
    for (let x = bx; x <= bx + bw + 1; x++) roads.push([x, bz], [x, bz + bd + 1]);
    for (let z = bz + 1; z <= bz + bd; z++) roads.push([bx, z], [bx + bw + 1, z]);
  }
  const lotOf = new Map(hood.lots.map((l) => [l.id, l]));
  const at = new Map(Object.entries(kept.slots).map(([id, key]) => [key, lotOf.get(id)]));
  const slots = order().map((key) => {
    const [b, i] = key.split(".").map(Number);
    const [gx, gz] = kept.blocks[b];
    const { x, z, facing } = edges[i];
    return { key, x: gx * (bw + 1) + 1 + x, z: gz * (bd + 1) + 1 + z, facing, lot: at.get(key) || null };
  });
  const [pgx, pgz] = kept.blocks[park.block];
  return {
    id: hood.id,
    name: hood.name,
    width: (Math.max(...kept.blocks.map((b) => b[0])) + 1) * (bw + 1) + 1,
    height: (Math.max(...kept.blocks.map((b) => b[1])) + 1) * (bd + 1) + 1,
    roads,
    slots,
    lots: slots.filter((s) => s.lot),
    park: { x: pgx * (bw + 1) + 1 + park.x, z: pgz * (bd + 1) + 1 + park.z },
    kept,
  };
}

/**
 * Where a neighborhood's next block goes in its grid: beside one of its
 * `blocks` ([col, row]), wherever leaves it squarest (blocks `bw` × `bd`
 * lots), then smallest, then highest and leftmost.
 */
function nextBlock(blocks, bw, bd) {
  const has = new Set(blocks.map(([x, z]) => `${x},${z}`));
  let best = null;
  for (const [x, z] of blocks) {
    for (const [dx, dz] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
      const c = [x + dx, z + dz];
      if (c[0] < 0 || c[1] < 0 || has.has(`${c[0]},${c[1]}`)) continue;
      const w = (Math.max(c[0], ...blocks.map((b) => b[0])) + 1) * (bw + 1);
      const h = (Math.max(c[1], ...blocks.map((b) => b[1])) + 1) * (bd + 1);
      const score = [Math.max(w, h), w * h, c[1], c[0]];
      if (!best || before(score, best.score)) best = { c, score };
    }
  }
  return best.c;
}

/** Whether list `a` comes before `b`, compared item by item. */
function before(a, b) {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i];
  return false;
}

/**
 * A `w` × `d` block's lots, in the order they fill: the front row (facing
 * the road above, 2), the back row (facing the road below, 0), then the
 * rest of the ends, the left facing west (3) and the right east (1).
 */
function edgeLots(w, d) {
  const lots = [];
  for (let x = 0; x < w; x++) lots.push({ x, z: 0, facing: 2 });
  for (let x = 0; x < w; x++) lots.push({ x, z: d - 1, facing: 0 });
  for (let z = 1; z < d - 1; z++) lots.push({ x: 0, z, facing: 3 }, { x: w - 1, z, facing: 1 });
  return lots;
}

// Ways to fit a town's three neighborhoods (a, b, c) together: each gives
// their top-left corners. Neighborhoods side by side or one under another
// overlap by a tile, the road they share.
const TOWN_LAYOUTS = [
  (a, b) => [[0, 0], [a.width - 1, 0], [a.width + b.width - 2, 0]], // in a row
  (a, b) => [[0, 0], [a.width - 1, 0], [a.width - 1, b.height - 1]], // one, and two stacked beside it
  (a, b, c) => [[Math.max(b.width, c.width) - 1, 0], [0, 0], [0, b.height - 1]], // two stacked, and one beside them
  (a, b) => [[0, 0], [a.width - 1, 0], [0, Math.max(a.height, b.height) - 1]], // two over one
  (a, b) => [[0, 0], [0, a.height - 1], [b.width - 1, a.height - 1]], // one over two
  (a, b) => [[0, 0], [a.width - 1, 0], [a.width + b.width - 2, Math.floor(b.height / 2)]], // in a row, the last stepped down
];

/** Every order of `list`. */
const orders = (list) => (list.length <= 1 ? [list] : list.flatMap((x, i) => orders([...list.slice(0, i), ...list.slice(i + 1)]).map((rest) => [x, ...rest])));

/**
 * A town's neighborhoods (those with lots), fitted together by one of
 * TOWN_LAYOUTS in some order, picked with `rng` from the most compact ones
 * (the least ground left over, and not too long): { width, height, hoods:
 * [plan with its x, z], gardens: [[x, z]] }, in tiles from the corner of its
 * top road. Gardens are the tiles inside the town with nothing on them and
 * roads all round: the lots a block has spare, and any ground the
 * neighborhoods close in between them. `kept` is what layout.js kept of its
 * neighborhoods, by id: each plan's `kept` is what to keep now. Where they
 * were, they stay, as long as they still fit together that way; else as
 * few as can be move.
 */
function planTown(neighborhoods, rng, kept = {}) {
  const plans = neighborhoods.filter((n) => n.lots.length).map((n) => planNeighborhood(n, rng, kept[n.id]));
  if (!plans.length) return { hoods: [], gardens: [], width: 0, height: 1 };
  const options = [];
  for (const order of orders(plans)) {
    const layouts = order.length === 3 ? TOWN_LAYOUTS.map((layout) => layout(...order)) : [order.map((p, i) => [order.slice(0, i).reduce((w, q) => w + q.width - 1, 0), 0])];
    for (const at of layouts) {
      const hoods = order.map((p, i) => ({ ...p, x: at[i][0], z: at[i][1] }));
      const width = Math.max(...hoods.map((h) => h.x + h.width));
      const height = Math.max(...hoods.map((h) => h.z + h.height));
      if (!fits(hoods, width, height)) continue;
      const covered = new Set();
      for (const h of hoods) for (let z = 0; z < h.height; z++) for (let x = 0; x < h.width; x++) covered.add((h.z + z) * width + h.x + x);
      const score = (width * height - covered.size) * 2 + width * height * 0.25 + Math.max(0, width - 2 * height) * height * 2;
      const moved = hoods.filter((h) => h.kept.at && (h.kept.at[0] !== h.x || h.kept.at[1] !== h.z)).length;
      options.push({ hoods, width, height, score, moved });
    }
  }
  let town;
  if (plans.some((p) => p.kept.at)) {
    town = options.reduce((a, o) => (o.moved < a.moved || (o.moved === a.moved && o.score < a.score) ? o : a));
  } else {
    // A new town: one of the most compact ways, so no two look alike.
    const least = Math.min(...options.map((o) => o.score));
    const good = options.filter((o) => o.score <= least * 1.2 + 4);
    town = good[Math.floor(rng() * good.length)];
  }
  for (const h of town.hoods) h.kept.at = [h.x, h.z];
  return { ...town, gardens: enclosed(town) };
}

/** How far the neighborhoods along a town's top road reach. */
const alongTop = (hoods) => Math.max(0, ...hoods.filter((h) => h.z === 0).map((h) => h.x + h.width));

/**
 * Whether neighborhoods laid out like this fit together: no lot or park on
 * another one or on a road, and no roads side by side (two neighborhoods a
 * tile short of sharing one), which show as a square of road 2×2.
 */
function fits(hoods, width, height) {
  const ROAD = 1, LOT = 2;
  const grid = new Uint8Array(width * height);
  for (let x = 0; x < alongTop(hoods); x++) grid[x] = ROAD; // the district's road along the top
  for (const h of hoods) {
    for (const [x, z] of h.roads) {
      const i = (h.z + z) * width + h.x + x;
      if (grid[i] === LOT) return false;
      grid[i] = ROAD;
    }
    const lots = h.slots.map(({ x, z }) => [x, z]); // the empty ones too
    for (let dz = 0; dz < PARK; dz++) for (let dx = 0; dx < PARK; dx++) lots.push([h.park.x + dx, h.park.z + dz]);
    for (const [x, z] of lots) {
      const i = (h.z + z) * width + h.x + x;
      if (grid[i]) return false;
      grid[i] = LOT;
    }
  }
  for (let z = 0; z < height - 1; z++) {
    for (let x = 0; x < width - 1; x++) {
      const i = z * width + x;
      if (grid[i] === ROAD && grid[i + 1] === ROAD && grid[i + width] === ROAD && grid[i + width + 1] === ROAD) return false;
    }
  }
  return true;
}

/** The empty tiles of a town that can't reach its edge without crossing a road or a lot. */
function enclosed({ hoods, width, height }) {
  const W = width + 2, H = height + 2; // with a ring of open ground round it
  const used = new Uint8Array(W * H);
  const mark = (x, z) => (used[(z + 1) * W + x + 1] = 1);
  for (let x = 0; x < alongTop(hoods); x++) mark(x, 0); // the district's road along the top
  for (const h of hoods) {
    for (const [x, z] of h.roads) mark(h.x + x, h.z + z);
    for (const { x, z } of h.lots) mark(h.x + x, h.z + z);
    for (let dz = 0; dz < PARK; dz++) for (let dx = 0; dx < PARK; dx++) mark(h.x + h.park.x + dx, h.z + h.park.z + dz);
  }
  const open = new Uint8Array(W * H);
  const stack = [0];
  while (stack.length) {
    const i = stack.pop();
    if (open[i] || used[i]) continue;
    open[i] = 1;
    const x = i % W, z = (i - x) / W;
    if (x > 0) stack.push(i - 1);
    if (x < W - 1) stack.push(i + 1);
    if (z > 0) stack.push(i - W);
    if (z < H - 1) stack.push(i + W);
  }
  const gardens = [];
  for (let z = 1; z <= height; z++) for (let x = 1; x <= width; x++) if (!used[z * W + x] && !open[z * W + x]) gardens.push([x - 1, z - 1]);
  return gardens;
}

/**
 * Finds each town a site (in `cities`, each with its size: w, h, tiles):
 * flat ground (no hill in `levels` within SITE_MARGIN tiles), TOWN_SPACE
 * tiles from any other town, as near as there is to its place in a grid as
 * square as it can be (the first row holding what's left over, centered: 3
 * towns make a triangle, 4 a square), moved a little either way so the
 * towns don't line up. Sets each one's rect ({ x, z, w, h }, its track's
 * row on top), x0 (where its neighborhoods start) and top (its track's row).
 * With no flat ground near enough, it goes on its place anyway, and the
 * hills there are leveled. A town with a site kept (`kept`, layout.js's: x0
 * and z0, its district road's west end) keeps it, if it still can.
 */
function siteTowns(cities, levels, water, n) {
  const N = n + 1;
  const sat = new Int32Array(N * N); // raised tiles, summed over the area above and left
  for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) sat[(z + 1) * N + x + 1] = (levels[z * n + x] > 0 || water[z * n + x] > 0) + sat[z * N + x + 1] + sat[(z + 1) * N + x] - sat[z * N + x];
  const raised = (x, z, w, h) => sat[(z + h) * N + x + w] - sat[z * N + x + w] - sat[(z + h) * N + x] + sat[z * N + x];
  const offsets = [];
  for (let dz = -SEARCH; dz <= SEARCH; dz++) for (let dx = -SEARCH; dx <= SEARCH; dx++) offsets.push([dx, dz]);
  offsets.sort((a, b) => a[0] ** 2 + a[1] ** 2 - b[0] ** 2 - b[1] ** 2);

  const count = cities.length;
  const cols = Math.ceil(Math.sqrt(count));
  const rows = Math.ceil(count / cols);
  const firstRow = count - cols * (rows - 1);
  const cellW = Math.max(...cities.map((c) => c.w)) + TOWN_GAP;
  const cellH = Math.max(...cities.map((c) => c.h)) + TOWN_GAP;
  const left = (n - cols * cellW) / 2;
  const top = (n - rows * cellH) / 2;
  const placed = [];
  const apart = (r) => placed.every((p) => r.x + r.w + TOWN_SPACE <= p.x || p.x + p.w + TOWN_SPACE <= r.x || r.z + r.h + TOWN_SPACE <= p.z || p.z + p.h + TOWN_SPACE <= r.z);
  const m = SITE_MARGIN;
  const fits = (r) => r.x - m >= EDGE + 2 && r.z - m >= EDGE + 2 && r.x + r.w + m <= n - EDGE - 2 && r.z + r.h + m <= n - EDGE - 2;
  const site = (c, rect) => {
    placed.push(rect);
    Object.assign(c, { rect, x0: rect.x + SPUR, top: rect.z });
  };
  // Where each one would go: where it was (its district's road, which
  // stays put as its parking lot grows and its neighborhoods do), or its
  // place in the grid.
  let i = 0;
  for (let row = 0; row < rows; row++) {
    const inRow = row === 0 ? firstRow : cols;
    for (let k = 0; k < inRow; k++, i++) {
      const c = cities[i];
      if (Number.isInteger(c.kept?.x0) && Number.isInteger(c.kept?.z0)) {
        c.target = { x: c.kept.x0 - SPUR, z: c.kept.z0 - c.districtHeight + 1, kept: true };
        continue;
      }
      const rng = seeded(`site:${c.id}`);
      const cx = left + ((cols - inRow) * cellW) / 2 + (k + 0.5) * cellW + (rng() * 2 - 1) * JITTER;
      const cz = top + (row + 0.5) * cellH + (rng() * 2 - 1) * JITTER;
      c.target = { x: Math.round(cx - c.w / 2), z: Math.round(cz - c.h / 2) };
    }
  }
  // Those that were somewhere stay there, hills and all (they're leveled),
  // unless that's off the map or too near a town before them.
  const others = [];
  for (const c of cities) {
    const r = { x: c.target.x, z: c.target.z, w: c.w, h: c.h };
    if (c.target.kept && fits(r) && apart(r)) site(c, r);
    else others.push(c);
  }
  // The rest, on flat ground as near their place as there is.
  for (const c of others) {
    const { x: tx, z: tz } = c.target;
    let rect = null;
    for (const [dx, dz] of offsets) {
      const r = { x: tx + dx, z: tz + dz, w: c.w, h: c.h };
      if (fits(r) && !raised(r.x - m, r.z - m, c.w + 2 * m, c.h + 2 * m) && apart(r)) {
        rect = r;
        break;
      }
    }
    if (!rect) {
      const clamp = (v, size) => Math.max(EDGE + 2 + m, Math.min(n - EDGE - 2 - m - size, v));
      rect = { x: clamp(tx, c.w), z: clamp(tz, c.h), w: c.w, h: c.h };
    }
    site(c, rect);
  }
}

/** Frees a removed object's geometries. Roads share theirs (cached), so they're kept. */
/**
 * Puts a road's, the track's or a lane's tile on a bridge's deck, along Z
 * if `alongZ`: tilted (and stretched to reach) from `ends`, its deck's
 * height at the tile's lower x or z, to the other's.
 */
function onDeck(object, alongZ, [a, b]) {
  object.position.y = (a + b) / 2;
  if (a === b) return;
  if (alongZ) {
    object.rotation.x = -Math.atan(b - a);
    object.scale.z = Math.hypot(1, b - a);
  } else {
    object.rotation.z = Math.atan(b - a);
    object.scale.x = Math.hypot(1, b - a);
  }
}

/**
 * The height of a bridge's deck at the ends of tile (x, z), along Z if
 * `alongZ` (lower x or z first): its place in the run of water tiles `has`
 * the same way (bridge.js's deckHeights). Level with the banks when it
 * doesn't reach the bank at both ends (a level crossing on the water).
 */
function deckEnds(water, n, has, x, z, alongZ) {
  const dx = alongZ ? 0 : 1, dz = alongZ ? 1 : 0;
  const wet = (k) => {
    const tx = x + dx * k, tz = z + dz * k;
    return tx >= 0 && tz >= 0 && tx < n && tz < n && !!water[tz * n + tx];
  };
  const on = (k) => wet(k) && has(x + dx * k, z + dz * k);
  let back = 0, ahead = 0;
  while (on(-back - 1)) back++;
  while (on(ahead + 1)) ahead++;
  if (wet(-back - 1) || wet(ahead + 1)) return [0, 0];
  const h = deckHeights(back + ahead + 1);
  return [h[back], h[back + 1]];
}

/** A road tile for the neighbors in `mask`: a curve if it turns a corner (bend.js). */
const roadTile = (mask) => (bendOf(mask) ? createRoadBend(mask) : createRoad(mask));

/**
 * Puts a road's or lane's tile at (x, z) on the ground (`heights`, the
 * corners' from groundCorners on an `n` grid): up on a hill, and tilted (and
 * stretched to reach) on a slope.
 */
function onGround(object, heights, n, x, z) {
  const at = (cx, cz) => heights[cz * (n + 1) + cx];
  const a = at(x, z), b = at(x + 1, z), d = at(x, z + 1);
  object.position.y = (a + at(x + 1, z + 1)) / 2;
  if (d !== a) {
    object.rotation.x = -Math.atan(d - a);
    object.scale.z = Math.hypot(1, d - a);
  } else if (b !== a) {
    object.rotation.z = Math.atan(b - a);
    object.scale.x = Math.hypot(1, b - a);
  }
}

/**
 * The box around what's shown of `object`: a hidden see-through garage or
 * heliport (a slot's) doesn't count until it's shown.
 */
export function shownBox(object, box) {
  box.makeEmpty();
  object.updateWorldMatrix(true, true);
  const part = new THREE.Box3();
  object.traverseVisible((o) => {
    if (!o.isMesh && !o.isSprite) return;
    if (o.isInstancedMesh || o.isSprite) part.setFromObject(o);
    else {
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      part.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld);
    }
    box.union(part);
  });
  return box;
}

/** Whether the ground's level all over tile (x, z), at `surfaceAt` (terrain.js's). */
function level(surfaceAt, x, z) {
  const h = surfaceAt(x + 0.5, z + 0.5);
  for (let j = 0; j <= 4; j++) for (let i = 0; i <= 4; i++) if (Math.abs(surfaceAt(x + i / 4, z + j / 4) - h) > 0.001) return false;
  return true;
}

function dispose(object) {
  object.traverse((child) => child.userData.sharedGeometry || child.geometry?.dispose());
}

export class Town {
  /** The towns on `world`, laid out where `layout` (layout.js) keeps them. */
  constructor(world, { layout = new Layout() } = {}) {
    this.world = world;
    this.layout = layout;
    this.trains = new THREE.Group(); // the trains' cars, off the grid
    this.trains.name = "trains";
    world.group.add(this.trains);
    this.bridges = new THREE.Group(); // the bridges under the roads and track over water
    this.bridges.name = "bridges";
    this.decks = new Map(); // tile → the bridge over it: { alongZ, ends } (bridge.js)
    world.group.add(this.bridges);
    // The intersections' traffic lights and stop signs: with the tiles'
    // objects, so the car you drive can knock them over (physics.js).
    this.traffic = new THREE.Group();
    this.traffic.name = "traffic";
    world.objects.add(this.traffic);
    this.mainRoads = new Set(); // "x,z" of each town's district road, past the station
    this.streetNames = new Map(); // "x,z" → a town road's name: its neighborhood's street, or Station Rd
    this.exits = new Map(); // "x,z" → where a road leaves a town: { x, z, out, places: [the towns it leads to] }
    this.junctions = new Map(); // "x,z" → a junction's { lights: phase } or { stop: the arm {dx, dz} with the stop sign } (commuters.js stops at them)
    // The trains on the lines, run as in the isometric-city project.
    // A level crossing is rail too, as far as the trains go.
    const tileIs = (x, z, type) => {
      const t = world.getTile(x, z)?.type;
      return t === type || (type === "rail" && t === "crossing");
    };
    this.railway = new Trains({
      world,
      scene: this.trains,
      city: {
        isRail: (x, z) => tileIs(x, z, "rail"),
        roadMask: (x, z, type = "road") => DIRECTIONS.reduce((mask, { bit, dx, dz }) => (tileIs(x + dx, z + dz, type) ? mask | bit : mask), 0),
        // One train for each line.
        runsTrain: (station) => this.trained.has(station.key),
      },
    });
    // What changes when: `signature` whenever anything's rebuilt (a house,
    // or the lot), `shape` only when the towns, roads and track are laid out
    // again (not when a house changes, or moves to another lot).
    this.signature = 0;
    this.shape = null;
    this.model = null;
    this.modelText = null;
    this.slotAt = new Map(); // "x,z" → the lot there: { kept (its neighborhood's, layout.js), key }
    this.lotSlot = new Map(); // a lot's id → its lot, as slotAt has it
    this.slotTiles = new Map(); // "x,z" → what should be on a lot: { x, z, lot, facing, garden, want }
    this.placed = new Map(); // "x,z" → what is on it (a slot tile's `want`)
    this.terrain = null; // the hills' group, rebuilt with the town
    this.surfaceAt = null; // its ground's height, as its mesh has it (terrain.js)
    this.nature = null; // the forests' and meadows' group, rebuilt with the town
    this.corn = null; // the cornfields (corn.js), rebuilt with it, keeping their trails
    this.desert = null; // how much of a desert each tile is, 0 to 1 (terrain.js's planDesert)
    this.center = null;
    this.bounds = null; // the tiles it covers: { minX, maxX, minZ, maxZ }
    this.lots = new Map(); // a lot's id → its house
    this.parked = new Map(); // `${town id}:${ticket}` parked in a station's lot → its car
    this.convertible = null; // your convertible, at your station (convertible.js)
    this.farmVehicles = new Map(); // the farms' tractors and pickups, which you can drive (tractor.js): key → object
    this.harbor = null; // the boats on the sea (harbor.js), which city-canvas.js moors
    // The coast's towns, port, marinas and cove (coast.js), rebuilt with the
    // towns: { sites, berths, slips, anchorages, solids }, for harbor.js; and
    // what's built on their water.
    this.coast = null;
    this.harbors = null;
    this.rotors = []; // helicopters' main rotors, turning
    this.cranes = []; // the preview's cranes: { slew, yaw, state, phase }
    this.bubbles = []; // "?" bubbles over lots waiting on you, bobbing
    this.sails = []; // farms' windmills' sails, turning
    this.crossings = []; // level crossings: { x, z, crossing, closed (0 up … 1 down) }
    this.trained = new Set(); // the stations (their keys) whose train runs their line
    this.clock = 0;
    this.ground = null; // the ground's corners' heights: { heights, n } (groundCorners)
  }

  /**
   * The height of the road under (x, z), below its asphalt: the ground's,
   * which the roads between the towns are laid along (drape.js); a bridge's
   * over the water.
   */
  roadAt(x, z) {
    const deck = this.deckAt(x, z);
    if (deck !== null) return deck;
    const tile = this.world.getTile(Math.floor(x), Math.floor(z));
    return this.surfaceAt && tile && !tile.water ? this.surfaceAt(x, z) : this.groundAt(x, z);
  }

  /** The top of a bridge's deck at (x, z), or null off the bridges. */
  deckAt(x, z) {
    const tx = Math.floor(x), tz = Math.floor(z);
    const deck = this.decks.get(tz * this.world.size + tx);
    if (!deck) return null;
    const [a, b] = deck.ends;
    return a + (b - a) * (deck.alongZ ? z - tz : x - tx);
  }

  /** The ground's height at a point (x, z), between its tile's corners. */
  groundAt(x, z) {
    if (!this.ground) return 0;
    const { heights, n } = this.ground;
    const cx = Math.max(0, Math.min(n - 1e-6, x)), cz = Math.max(0, Math.min(n - 1e-6, z));
    const ix = Math.floor(cx), iz = Math.floor(cz), fx = cx - ix, fz = cz - iz;
    const at = (a, b) => heights[b * (n + 1) + a];
    return (at(ix, iz) * (1 - fx) + at(ix + 1, iz) * fx) * (1 - fz) + (at(ix, iz + 1) * (1 - fx) + at(ix + 1, iz + 1) * fx) * fz;
  }

  /** The height of the floor at (x, z): the ground, or the bed under the water (every 1/k of a tile). */
  floorAt(x, z) {
    if (!this.floor) return this.groundAt(x, z);
    const { heights, n, k } = this.floor;
    const m = n * k;
    const cx = Math.max(0, Math.min(m - 1e-6, x * k)), cz = Math.max(0, Math.min(m - 1e-6, z * k));
    const ix = Math.floor(cx), iz = Math.floor(cz), fx = cx - ix, fz = cz - iz;
    const at = (a, b) => heights[b * (m + 1) + a];
    return (at(ix, iz) * (1 - fx) + at(ix + 1, iz) * fx) * (1 - fz) + (at(ix, iz + 1) * (1 - fx) + at(ix + 1, iz + 1) * fx) * fz;
  }

  /** Whether tile (x, z) is in a town (not the country round it). */
  inTown(x, z) {
    const n = this.world.size;
    return !!this.townMask && x >= 0 && z >= 0 && x < n && z < n && this.townMask[z * n + x] === 1;
  }

  /**
   * Lifts the trains' cars (trains.js keeps them at y = 0) onto a humped
   * bridge's deck, tilted up or down it.
   */
  #overBridges() {
    if (!this.decks.size) return;
    const e = 0.25; // from the middle to a bogie, about
    for (const train of this.railway.trains) {
      for (const car of train.cars) {
        const { x, z } = car.position;
        const fx = Math.sin(car.rotation.y) * e, fz = Math.cos(car.rotation.y) * e;
        const front = this.deckAt(x + fx, z + fz) ?? 0, back = this.deckAt(x - fx, z - fz) ?? 0;
        car.rotation.order = "YXZ"; // pitched about its own width, after it's turned
        car.position.y = (front + back) / 2;
        car.rotation.x = -Math.atan((front - back) / (2 * e));
      }
    }
  }

  /** Moves what moves: the helicopters' rotors, the windmills' sails, the trains, the crossings' barriers and the traffic lights. */
  animate(dt) {
    for (const rotor of this.rotors) rotor.rotation.y += dt * ROTOR_SPEED;
    for (const sails of this.sails) sails.rotation.z += dt * SAIL_SPEED;
    this.railway.update(dt);
    this.#overBridges();
    this.clock += dt;
    for (const b of this.bubbles) b.position.y = b.userData.base + Math.sin(this.clock * BOB.speed) * BOB.height;
    // A preview deploying: its crane's jib swings to and fro, its beacon blinks.
    for (const c of this.cranes) if (c.state === "deploying" || c.state === "starting") c.slew.rotation.y = c.yaw + Math.sin(this.clock * CRANE_SWING.speed + c.phase) * CRANE_SWING.angle;
    for (const state of ["deploying", "starting"]) beaconMaterial(state).emissiveIntensity = Math.sin(this.clock * BLINK * 2 * Math.PI) > 0 ? BEACON[state].glow : 0.15;
    const cars = this.railway.trains.flatMap((t) => t.cars.map((c) => c.position));
    setTrafficTime(this.clock);
    const flash = Math.floor(this.clock / FLASH_SECONDS) % 2;
    for (const c of this.crossings) {
      const near = cars.some((p) => Math.hypot(p.x - c.x - 0.5, p.z - c.z - 0.5) < CROSSING_REACH);
      const step = dt * BARRIER_SPEED;
      c.closed = near ? Math.min(1, c.closed + step) : Math.max(0, c.closed - step);
      c.crossing.setClosed(c.closed, near || c.closed > 0 ? flash : null);
    }
  }

  /**
   * What a mesh is part of: { id, part, ticket }. On a lot, id is the lot's
   * and part is 'house' (anywhere on it but the garage and car), 'garage',
   * 'garage-slot' (where a house with no garage would have one) or 'car',
   * whose ticket is the lot's car; a car in a station's lot is { id: null,
   * part: 'car', ticket, city (its town's id) }; your convertible is
   * { id: null, part: 'convertible', city }; a farm's tractor or pickup is
   * { id: null, part: 'tractor' or 'pickup', farm (its key) }; a boat on the
   * sea is { id: null, part: 'boat', boat (its number, harbor.js's), kind }.
   * Null for anything else.
   */
  pickOf(object) {
    for (let o = object; o; o = o.parent) {
      if (o.userData.part === "boat") return { id: null, part: "boat", ticket: null, boat: o.userData.boat, kind: o.userData.kind };
      if (o.userData.part === "convertible") return { id: null, part: "convertible", ticket: null, city: o.userData.city };
      if (o.userData.farmVehicle) return { id: null, part: o.userData.part, ticket: null, farm: o.userData.farmVehicle };
      if (o.userData.ticket && !o.userData.rodin) return { id: null, part: "car", ticket: o.userData.ticket, city: o.userData.city };
      const lot = o.userData.rodin;
      if (lot) {
        const name = partOf(object)?.name;
        // A building: 'building' (roof and forecourt), 'floor-<n>', 'heliport',
        // 'heliport-slot' (where a building with no heliport would have one) or 'car'.
        const part = lot.floors ? name || "building" : ["garage", "garage-slot", "car", "crane", "crane-slot"].includes(name) ? name : "house";
        // A heliport with a helicopter on it: you can fly it (fly.js).
        const flies = part === "heliport" && hasHelicopter(partOf(object)?.group);
        return { id: lot.id, part, ticket: part === "car" ? lot.car : null, ...(flies ? { helicopter: true } : {}) };
      }
    }
    return null;
  }

  /** The object a pick is: the lot's part, or the parked car; null if it's gone. */
  partObject(pick) {
    if (!pick) return null;
    if (pick.part === "convertible") return this.convertible || null;
    if (pick.farm) return this.farmVehicles.get(pick.farm) || null;
    if (pick.part === "boat") return this.harbor?.boatOf(pick) || null;
    if (!pick.id) return this.parked.get(`${pick.city}:${pick.ticket}`) || null;
    const lot = this.lots.get(pick.id);
    let target = null;
    lot?.traverse((o) => { if (o.userData.part === pick.part) target = o; });
    return target || lot || null;
  }

  /** The point a card for this pick points at: the top of that part, or null if it's gone. */
  anchorOf(pick, out = new THREE.Vector3()) {
    const target = this.partObject(pick);
    if (!target) return null;
    const box = shownBox(target, new THREE.Box3());
    return box.isEmpty() ? target.getWorldPosition(out) : box.getCenter(out).setY(box.max.y);
  }

  /**
   * Builds the towns from the model, unless nothing changed. Returns whether
   * anything changed. Where only what's on the lots did (a PR's state, a
   * new PR or a closed one, a house moved), only those lots are built again:
   * the towns, roads and track stay as they are, and the trains run on.
   */
  update(model) {
    const text = JSON.stringify(model);
    if (text === this.modelText) return false;
    this.modelText = text;
    this.model = model;

    const world = this.world;
    const cities = (model.cities || [{ id: "", ...model }])
      .map((c) => {
        const id = c.id || "";
        const kept = this.layout.town(id);
        // Its neighborhoods, fitted together in a way of its own (the same
        // each time for the same person), or as they were.
        const plan = planTown(c.neighborhoods || [], seeded(`town:${id}`), kept.hoods);
        const parking = parkingPlan(c.station?.sections || [], world.size);
        // Below the district's road, which is the neighborhoods' top road.
        // Its district's road reaches as far as the station's lot or the
        // neighborhoods along it, whichever is longer.
        const roadWidth = Math.max(parking.width + 1, alongTop(plan.hoods));
        return { id, kept, name: c.station?.name || "Station", release: c.station?.release || null, plan, townHeight: Math.max(0, plan.height - 1), parking, roadWidth, width: Math.max(plan.width, parking.width + 1) };
      });
    this.signature++;
    if (!cities.length) {
      this.#clear();
      this.shape = "";
      this.slotAt.clear();
      this.lotSlot.clear();
      this.slotTiles.clear();
      this.placed.clear();
      this.center = this.bounds = this.townMask = null;
      const levels = planHills(world.size);
      this.#hills(levels, planWater(levels, world.size));
      return true;
    }

    // The hills come first, over the whole country; then each town goes on
    // flat ground near its place in the grid (see siteTowns).
    const n = world.size;
    const levels = planHills(n);
    const water = planWater(levels, n); // the sea, lakes and rivers, the ground under them leveled
    for (const c of cities) {
      c.districtHeight = c.parking.rows.length + 3; // track, station, the lot's rows, the road
      c.w = c.width + 2 * SPUR;
      c.h = c.districtHeight + c.townHeight;
    }
    siteTowns(cities, levels, water, n);
    // Kept, so it's all where it was next time (layout.js).
    for (const c of cities) {
      c.z0 = c.top + c.districtHeight - 1;
      Object.assign(c.kept, { x0: c.x0, z0: c.z0 });
      for (const h of c.plan.hoods) c.kept.hoods[h.id] = h.kept;
    }
    this.layout.save();
    this.#lotsOf(cities);
    // Only the lots changed: build those again, and that's all.
    const shape = JSON.stringify({
      n,
      cities: cities.map((c) => ({
        id: c.id,
        name: c.name,
        release: c.release,
        parking: c.parking,
        rect: c.rect,
        hoods: c.plan.hoods.map((h) => ({ id: h.id, name: h.name, x: h.x, z: h.z, bw: h.kept.bw, bd: h.kept.bd, blocks: h.kept.blocks, park: h.kept.park })),
      })),
    });
    if (shape === this.shape) {
      this.#refit();
      return true;
    }
    this.shape = shape;
    this.#clear();
    // A town with no dry flat ground near its place goes there anyway: the water there is filled in.
    for (const { rect } of cities) for (let z = rect.z - 1; z <= rect.z + rect.h; z++) for (let x = rect.x - 1; x <= rect.x + rect.w; x++) if (x >= 0 && z >= 0 && x < n && z < n) water[z * n + x] = 0;

    // Each town: its station district above (track, station, the lot's
    // rows, a road), its neighborhoods below, the district's road their top road.
    const roads = [];
    for (const c of cities) {
      const z0 = c.z0;
      for (const hood of c.plan.hoods) this.#neighborhood(hood, c.x0 + hood.x, z0 + hood.z, roads);
      for (const [x, z] of c.plan.gardens) this.world.place(c.x0 + x, z0 + z, createGarden({ rng: seeded(`garden:${c.id}:${x},${z}`) }), "garden");
      for (let x = c.x0; x < c.x0 + c.roadWidth; x++) {
        roads.push([x, z0]);
        this.mainRoads.add(`${x},${z0}`);
        this.streetNames.set(`${x},${z0}`, "Station Rd");
      }
      c.stationKey = this.#station(c, c.x0, c.top);
    }

    // Where nothing else may go: the towns (1) and a tile round each (2).
    const town = new Uint8Array(n * n);
    this.townMask = town; // for the street lamps (lights.js) and the fog (fog.js)
    for (const { rect } of cities) {
      for (let z = rect.z - 1; z <= rect.z + rect.h; z++) {
        for (let x = rect.x - 1; x <= rect.x + rect.w; x++) {
          if (x < 0 || z < 0 || x >= n || z >= n) continue;
          const inside = x >= rect.x && x < rect.x + rect.w && z >= rect.z && z < rect.z + rect.h;
          town[z * n + x] = Math.max(town[z * n + x], inside ? 1 : 2);
        }
      }
    }
    // The coast's towns and harbors (coast.js), clear of the towns; their
    // streets kept apart (coastRoads), so framing the towns leaves them out.
    const coastRoads = [];
    const coast = this.#coast(levels, water, n, town, cities, coastRoads);

    // For the track, going over a hill costs a lot (it means a cutting), and its foot a little.
    // Water a bridge can cross: heading `dir` over tile i, no more than
    // BRIDGE tiles of it that way (a river, a narrow bit of a lake or the sea).
    const spans = [new Uint16Array(n * n), new Uint16Array(n * n)]; // along x, along z
    for (let z = 0; z < n; z++) {
      for (let x = 0; x < n; x++) {
        const i = z * n + x;
        if (!water[i]) continue;
        if (!spans[0][i]) {
          let e = x;
          while (e < n && water[z * n + e]) e++;
          for (let k = x; k < e; k++) spans[0][z * n + k] = e - x;
        }
        if (!spans[1][i]) {
          let e = z;
          while (e < n && water[e * n + x]) e++;
          for (let k = z; k < e; k++) spans[1][k * n + x] = e - z;
        }
      }
    }
    const bridgeable = (i, dir) => spans[dir % 2 ? 0 : 1][i] <= BRIDGE;
    const ground = (i) => {
      if (levels[i]) return HILL_COST + HILL_COST * levels[i];
      const x = i % n;
      return (x > 0 && levels[i - 1]) || (x < n - 1 && levels[i + 1]) || levels[i - n] || levels[i + n] ? 2.5 : 1;
    };
    const inside = (x, z) => x >= EDGE && z >= EDGE && x < n - EDGE && z < n - EDGE;

    // The railway: lines, not a loop. Each town's track runs along its
    // station, across the town and SPUR tiles past it; each town's is joined
    // to its nearest town's that it can be, at most one link off each end of
    // a track and never closing a ring, so the links make lines (a town
    // between two on one). A link winds round the hills (route.js), never
    // beside other track. Each line has one train, so trains never meet.
    const rails = [];
    const railAt = new Uint8Array(n * n);
    const lay = ([x, z], list, at) => {
      if (at[z * n + x]) return;
      at[z * n + x] = 1;
      list.push([x, z]);
    };
    for (const c of cities) for (let x = c.rect.x; x < c.rect.x + c.rect.w; x++) lay([x, c.top], rails, railAt);
    const endsOf = (c) => [{ x: c.rect.x - 1, z: c.top, out: 3 }, { x: c.rect.x + c.rect.w, z: c.top, out: 1 }];
    const centerOf = (c) => ({ x: c.rect.x + c.rect.w / 2, z: c.rect.z + c.rect.h / 2 });
    const far = (a, b) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2;
    // In front of each town's road ends, room for the road to leave before it meets the track.
    const driveway = new Uint8Array(n * n);
    for (const c of cities) {
      const z0 = c.top + c.districtHeight - 1;
      for (let k = 1; k <= 3; k++) for (const x of [c.rect.x - k, c.rect.x + c.rect.w - 1 + k]) if (x >= 0 && x < n) driveway[z0 * n + x] = 1;
    }
    const near2 = (x, z) => {
      for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) if (railAt[(z + dz) * n + x + dx]) return true;
      return false;
    };
    const railNear = (x, z) => railAt[z * n + x - 1] || railAt[z * n + x + 1] || railAt[(z - 1) * n + x] || railAt[(z + 1) * n + x];
    const link = (a, b) => route({
      size: n,
      from: { x: a.x, z: a.z, dir: a.out },
      to: b,
      turnCost: 3,
      enter: (x, z, dir) => {
        if (x === b.x && z === b.z) return dir === (b.out + 2) % 4 ? 1 : Infinity; // into the track, straight
        const i = z * n + x;
        if (!inside(x, z) || town[i] || driveway[i] || railAt[i] || railNear(x, z)) return Infinity;
        if (water[i]) return bridgeable(i, dir) ? BRIDGE_COST.rail : Infinity;
        return ground(i) + (near2(x, z) ? 3 : 0); // and keep a little away from other track
      },
      turns: (x, z, dir) => (water[z * n + x] ? [dir] : null), // straight across a bridge
    });
    const lineOf = new Map(cities.map((c) => [c, c])); // union-find: a town → one on its line
    const find = (c) => (lineOf.get(c) === c ? c : find(lineOf.get(c)));
    const linked = new Map(cities.map((c) => [c, []])); // a town → the ends of its track with a link
    const pairs = [];
    cities.forEach((a, i) => cities.slice(i + 1).forEach((b) => pairs.push({ a, b, d: far(centerOf(a), centerOf(b)) })));
    pairs.sort((p, q) => p.d - q.d);
    for (const { a, b } of pairs) {
      const [la, lb] = [linked.get(a), linked.get(b)];
      // Only to give a town its first link, at a free end of each, between two lines.
      if ((la.length && lb.length) || la.length > 1 || lb.length > 1 || find(a) === find(b)) continue;
      const ends = [];
      for (const ea of endsOf(a)) for (const eb of endsOf(b)) {
        if (!la.some((e) => e.out === ea.out) && !lb.some((e) => e.out === eb.out)) ends.push({ ea, eb, d: far(ea, eb) });
      }
      ends.sort((p, q) => p.d - q.d);
      for (const { ea, eb } of ends) {
        const path = link(ea, eb);
        if (!path) continue;
        for (const t of path) lay(t, rails, railAt);
        la.push(ea);
        lb.push(eb);
        lineOf.set(find(a), find(b));
        break;
      }
    }
    if (cities.some((c) => cities.length > 1 && !linked.get(c).length)) console.warn("city: no way for the railway to a town");
    // A train for each line, from a town at one end of it.
    this.trained = new Set();
    const lines = new Set();
    for (const c of cities) {
      if (linked.get(c).length > 1 || lines.has(find(c))) continue;
      lines.add(find(c));
      this.trained.add(c.stationKey);
    }

    // The ground under the towns and the track, and a tile round them, is
    // flat: where the track had to go through a hill, a cutting.
    const flat = new Set();
    const level = (x, z) => x >= 0 && z >= 0 && x < n && z < n && flat.add(z * n + x);
    for (const { rect } of cities) for (let z = rect.z - 1; z <= rect.z + rect.h; z++) for (let x = rect.x - 1; x <= rect.x + rect.w; x++) level(x, z);
    for (const [x, z] of rails) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) level(x + dx, z + dz);
    for (const i of coast?.flat || []) flat.add(i);
    flatten(levels, n, flat);

    // How each tile lies, from the height of the ground at its corners
    // (terrain.js): 'flat', 'x' or 'z' for a ramp up or down along that
    // axis, or null (where a hill's slopes meet, the ground twists).
    const heights = groundCorners(levels, n);
    this.ground = { heights, n };
    const heightAt = (x, z) => heights[z * (n + 1) + x];
    const lie = (x, z) => {
      const a = heightAt(x, z), b = heightAt(x + 1, z), c = heightAt(x + 1, z + 1), d = heightAt(x, z + 1);
      if (a === b && b === c && c === d) return "flat";
      if (a === b && d === c) return "z";
      if (a === d && b === c) return "x";
      return null;
    };

    // Roads join the towns, nearest first (a tree): from the end of one
    // town's district road to the end of another's, over the hills where
    // that's shorter (straight up or down a slope, turning only on the
    // level), over the track only straight across a straight stretch of it
    // (a level crossing), never alongside other road or track, and joining
    // roads already laid where that's shorter.
    const roadAt = new Uint8Array(n * n); // the roads between towns
    const roadEnds = (c) => ({
      w: { x: c.x0 - SPUR - 1, z: c.z0, out: 3, stub: [c.x0 - 1, c.x0 - SPUR] },
      e: { x: c.rect.x + c.rect.w, z: c.z0, out: 1, stub: Array.from({ length: c.rect.x + c.rect.w - c.x0 - c.roadWidth }, (_, i) => c.x0 + c.roadWidth + i) },
    });
    const opposite = (d) => (d + 2) % 4;
    const isRail = (x, z) => x >= 0 && z >= 0 && x < n && z < n && railAt[z * n + x];
    const isRoad = (x, z) => x >= 0 && z >= 0 && x < n && z < n && roadAt[z * n + x];
    const joined = [cities[0]];
    const waiting = cities.slice(1);
    while (waiting.length) {
      let best = null;
      for (const a of joined) for (const b of waiting) {
        const d = far(centerOf(a), centerOf(b));
        if (!best || d < best.d) best = { a, b, d };
      }
      const { a: ta, b: tb } = best;
      joined.push(tb);
      waiting.splice(waiting.indexOf(tb), 1);
      // The pairs of ends, nearest first, until one can be joined.
      const pairs = [];
      for (const a of Object.values(roadEnds(ta))) for (const b of Object.values(roadEnds(tb))) pairs.push({ a, b, d: far(a, b) });
      pairs.sort((p, q) => p.d - q.d);
      let a, b, path = null;
      for (const pair of pairs) {
        ({ a, b } = pair);
        path = roadBetween(a, b);
        if (path) break;
      }
      if (!path) {
        console.warn("city: no way for a road between two towns");
        continue;
      }
      for (const end of [a, b]) for (const x of end.stub) roads.push([x, end.z]);
      // Leaving each town there, a sign to the other.
      for (const [end, to] of [[a, tb], [b, ta]]) {
        const key = `${end.x},${end.z}`;
        if (!this.exits.has(key)) this.exits.set(key, { x: end.x, z: end.z, out: end.out, places: [] });
        const places = this.exits.get(key).places;
        if (!places.includes(to.name)) places.push(to.name);
      }
      for (const t of path) {
        lay(t, [], roadAt);
        roads.push(t);
      }
    }

    // Each coast town's road out: to the nearest of the towns' road ends it
    // can reach, with a sign each way.
    for (const exit of coast?.exits || []) {
      const ends = cities.flatMap((c) => Object.values(roadEnds(c)).map((e) => ({ e, c, d: far(e, exit) }))).sort((p, q) => p.d - q.d);
      const found = ends.find(({ e, c }) => {
        const path = roadBetween(exit, e);
        if (!path) return false;
        for (const x of e.stub) roads.push([x, e.z]);
        for (const t of path) {
          lay(t, [], roadAt);
          coastRoads.push(t);
        }
        for (const [end, to] of [[exit, c.name], [e, exit.name]]) {
          const key = `${end.x},${end.z}`;
          if (!this.exits.has(key)) this.exits.set(key, { x: end.x, z: end.z, out: end.out, places: [] });
          const places = this.exits.get(key).places;
          if (!places.includes(to)) places.push(to);
        }
        return true;
      });
      if (!found) console.warn("city: no way for a road to a coast town");
    }

    // Whether a road onto (x, z) from (px, pz) would make a square of road 2×2.
    function square(x, z, px, pz) {
      const road = (rx, rz) => isRoad(rx, rz) || (rx === px && rz === pz);
      return [[0, 0], [-1, 0], [0, -1], [-1, -1]].some(([ox, oz]) =>
        [[0, 0], [1, 0], [0, 1], [1, 1]].every(([dx, dz]) => (x === x + ox + dx && z === z + oz + dz) || road(x + ox + dx, z + oz + dz)),
      );
    }

    function roadBetween(a, b) {
      return route({
        size: n,
        from: { x: a.x, z: a.z, dir: a.out },
        to: b,
        turnCost: 2,
        enter: (x, z, dir, px, pz) => {
          if (x === b.x && z === b.z) return dir === opposite(b.out) ? 1 : Infinity;
          const i = z * n + x;
          if (!inside(x, z) || town[i]) return Infinity;
          const { dx, dz } = DIRECTIONS[dir];
          const slope = lie(x, z);
          if (!slope || (slope !== "flat" && slope !== (dz ? "z" : "x"))) return Infinity; // up a slope only straight
          const side = [[dz, -dx], [-dz, dx]]; // left and right of the way it's heading
          if (water[i]) {
            // A bridge: straight across, on its own (not over the track, nor beside or joining another road).
            if (railAt[i] || roadAt[i] || !bridgeable(i, dir) || side.some(([sx, sz]) => isRoad(x + sx, z + sz))) return Infinity;
            return BRIDGE_COST.road;
          }
          if (roadAt[i] && !railAt[i]) return 0.3; // along a road already there
          if (square(x, z, px, pz)) return Infinity;
          if (railAt[i]) {
            // Across a straight stretch of track, at right angles, off a road tile that isn't track.
            const across = side.every(([sx, sz]) => isRail(x + sx, z + sz)) && !isRail(x + dx, z + dz) && !isRail(x - dx, z - dz);
            return across && !isRail(px, pz) ? 4 : Infinity;
          }
          if (side.some(([sx, sz]) => isRoad(x + sx, z + sz))) return Infinity;
          return (slope === "flat" ? 1 : CLIMB) + (side.some(([sx, sz]) => isRail(x + sx, z + sz)) ? 2 : 0);
        },
        // Straight over a crossing and up a slope, and straight on into track or a road just ahead.
        turns: (x, z, dir) => {
          const i = z * n + x;
          const { dx, dz } = DIRECTIONS[dir];
          if (railAt[i] || water[i] || lie(x, z) !== "flat" || (!roadAt[i] && (isRail(x + dx, z + dz) || isRoad(x + dx, z + dz)))) return [dir];
          return null;
        },
      });
    }

    const covered = [...rails, ...roads, ...cities.flatMap(({ rect }) => [[rect.x, rect.z], [rect.x + rect.w - 1, rect.z + rect.h - 1]])];
    const extent = {
      minX: Math.min(...covered.map((t) => t[0])),
      maxX: Math.max(...covered.map((t) => t[0])),
      minZ: Math.min(...covered.map((t) => t[1])),
      maxZ: Math.max(...covered.map((t) => t[1])),
    };
    roads.push(...coastRoads);

    // Tracks and roads last, each drawn from which neighbors are the same;
    // where a road meets the track, a level crossing.
    const key = (x, z) => `${x},${z}`;
    const railSet = new Set(rails.map(([x, z]) => key(x, z)));
    const roadSet = new Set(roads.map(([x, z]) => key(x, z)));
    const maskOf = (has, x, z) => DIRECTIONS.reduce((mask, { bit, dx, dz }) => (has.has(key(x + dx, z + dz)) ? mask | bit : mask), 0);
    // Over water, on a bridge: humped over a wide river, the tile on it
    // tilted to its deck.
    const onlyRail = (x, z) => railSet.has(key(x, z)) && !roadSet.has(key(x, z));
    const onlyRoad = (x, z) => roadSet.has(key(x, z)) && !railSet.has(key(x, z));
    const bridge = (x, z, kind, mask, tile) => {
      if (!water[z * n + x]) return;
      const alongZ = !!(mask & (DIRECTIONS[0].bit | DIRECTIONS[2].bit));
      const ends = deckEnds(water, n, kind === "rail" ? onlyRail : onlyRoad, x, z, alongZ);
      const b = createBridge({ kind, alongZ, ends });
      b.position.set(x + 0.5, 0, z + 0.5);
      this.bridges.add(b);
      this.decks.set(z * n + x, { alongZ, ends });
      onDeck(tile, alongZ, ends);
    };
    for (const [x, z] of new Map(rails.map((t) => [key(...t), t])).values()) {
      if (roadSet.has(key(x, z))) continue;
      const mask = maskOf(railSet, x, z);
      const rail = createRail(mask);
      world.place(x, z, rail, "rail");
      bridge(x, z, "rail", mask, rail);
    }
    for (const [x, z] of new Map(roads.map((r) => [key(...r), r])).values()) {
      const roadMask = maskOf(roadSet, x, z);
      if (!railSet.has(key(x, z))) {
        const road = roadTile(roadMask);
        world.place(x, z, road, "road");
        if (water[z * n + x]) bridge(x, z, "road", roadMask, road);
        else onGround(road, heights, n, x, z);
        continue;
      }
      const crossing = createCrossing({ roadMask, trackAlongZ: !!(maskOf(railSet, x, z) & (DIRECTIONS[0].bit | DIRECTIONS[2].bit)) });
      world.place(x, z, crossing.group, "crossing");
      this.crossings.push({ x, z, crossing, closed: 0 });
    }
    this.railway.syncTimer = 0; // a train for each station, now

    this.center = { x: (extent.minX + extent.maxX + 1) / 2, z: (extent.minZ + extent.maxZ + 1) / 2 };
    this.bounds = { minX: extent.minX, maxX: extent.maxX + 1, minZ: extent.minZ, maxZ: extent.maxZ + 1 };
    this.#hills(levels, water);
    this.#turnouts();
    this.#traffic();
    this.placed = new Map([...this.slotTiles].map(([key, s]) => [key, s.want]));
    return true;
  }

  /** Whether the house on lot `id` can move to tile (x, z): another lot of its neighborhood. */
  canMove(id, x, z) {
    const from = this.lotSlot.get(id), to = this.slotAt.get(`${x},${z}`);
    return !!from && !!to && from.kept === to.kept && from.key !== to.key;
  }

  /**
   * Moves the house on lot `id` to tile (x, z), another lot of its
   * neighborhood, swapping it with the house there if there's one. Kept
   * (layout.js), so it stays there. Returns whether it moved.
   */
  move(id, x, z) {
    if (!this.canMove(id, x, z) || !this.model) return false;
    const from = this.lotSlot.get(id), to = this.slotAt.get(`${x},${z}`);
    const slots = from.kept.slots;
    const other = Object.keys(slots).find((k) => slots[k] === to.key);
    slots[id] = to.key;
    if (other) slots[other] = from.key;
    this.layout.save();
    this.modelText = null;
    return this.update(this.model);
  }

  /** Where each lot is, and what should be on it: a house, or a garden (see slotTiles). */
  #lotsOf(cities) {
    this.slotAt.clear();
    this.lotSlot.clear();
    this.slotTiles.clear();
    for (const c of cities) {
      for (const h of c.plan.hoods) {
        for (const s of h.slots) {
          // In the town's tiles (as its gardens are seeded), and the world's.
          const tx = h.x + s.x, tz = h.z + s.z;
          const x = c.x0 + tx, z = c.z0 + tz;
          const at = { kept: h.kept, key: s.key };
          this.slotAt.set(`${x},${z}`, at);
          if (s.lot) this.lotSlot.set(s.lot.id, at);
          const garden = `garden:${c.id}:${tx},${tz}`;
          this.slotTiles.set(`${x},${z}`, { x, z, lot: s.lot, facing: s.facing, garden, want: s.lot ? JSON.stringify([s.lot, s.facing]) : garden });
        }
      }
    }
  }

  /** Builds again the lots whose house changed, came or went (a garden where it went). */
  #refit() {
    for (const [key, s] of this.slotTiles) {
      if (this.placed.get(key) === s.want) continue;
      const old = this.world.remove(s.x, s.z);
      if (old) {
        this.#forget(old);
        dispose(old);
      }
      if (s.lot) this.world.place(s.x, s.z, this.#lot(s.lot, s.facing), "house");
      else this.world.place(s.x, s.z, createGarden({ rng: seeded(s.garden) }), "garden");
      this.placed.set(key, s.want);
    }
  }

  /** Forgets a house taken off its lot: what turns or bobs on it, and the lot's id if it's still its. */
  #forget(object) {
    const lot = object.userData.rodin;
    if (lot && this.lots.get(lot.id) === object) this.lots.delete(lot.id);
    const on = (o) => {
      for (; o; o = o.parent) if (o === object) return true;
      return false;
    };
    this.rotors = this.rotors.filter((r) => !on(r));
    this.cranes = this.cranes.filter((c) => !on(c.slew));
    this.bubbles = this.bubbles.filter((b) => !on(b));
  }

  /**
   * Joins each release siding to the station's track beside it: at each end,
   * where the two tiles past it are free and level and the track there runs
   * straight, a turnout curves over to it (siding.js). Last, once the lanes
   * are down, so nothing's laid over it after; an end with no room keeps its
   * buffer stop.
   */
  #turnouts() {
    const world = this.world;
    const tile = (x, z) => (world.inBounds(x, z) ? world.getTile(x, z) : null);
    const isRail = (x, z) => tile(x, z)?.type === "rail";
    const sidings = new Map();
    for (const t of world.tiles) if (t.type === "siding") sidings.set(t.object, [...(sidings.get(t.object) || []), t]);
    for (const [siding, tiles] of sidings) {
      const z = tiles[0].z;
      const x0 = Math.min(...tiles.map((t) => t.x));
      const x1 = Math.max(...tiles.map((t) => t.x));
      for (const side of [-1, 1]) {
        const end = side < 0 ? x0 : x1;
        const free = [1, 2].map((i) => ({ x: end + side * i, z }));
        const room = free.every(({ x }) => tile(x, z)?.type === "grass" && !tile(x, z).object && Math.abs(this.groundAt(x + 0.5, z + 0.5)) < 0.005);
        // The track a tile over, straight along X where the turnout meets it
        // (track there with none beside it can only run along X).
        const straight = [0, 1, 2, 3].every((i) => {
          const x = end + side * i;
          return isRail(x, z + 1) && !isRail(x, z) && !isRail(x, z + 2);
        });
        if (!room || !straight) continue;
        openSiding(siding, side);
        world.placeArea(free, createTurnout(side), "turnout");
      }
    }
  }

  /**
   * The roads' signs and markings (traffic.js):
   * - traffic lights where the neighborhoods' streets meet a town's main
   *   road (the district's, past the station), and at a crossroads: one on a
   *   corner for each road coming in, with a crosswalk and a stop line
   *   across it; where a street ends at another inside a neighborhood, a stop
   *   sign, crosswalk and stop line for the street that ends;
   * - at each junction, a street name sign on a corner that's free;
   * - 25 on a street turning off the main road, and where a road leaves a
   *   town, 45 going out (with a guide sign to the towns it leads to) and 25
   *   coming in.
   */
  #traffic() {
    const world = this.world;
    const typeAt = (x, z) => world.getTile(x, z)?.type;
    const isRoad = (x, z) => ["road", "crossing"].includes(typeAt(x, z));
    const add = (o) => this.traffic.add(o);
    const name = (x, z) => this.streetNames.get(`${x},${z}`) || null;
    for (const tile of world.tiles) {
      if (tile.type !== "road" || tile.water) continue;
      const arms = DIRECTIONS.filter(({ dx, dz }) => isRoad(tile.x + dx, tile.z + dz));
      if (arms.length < 3) continue;
      const cx = tile.x + 0.5, cz = tile.z + 0.5;
      const ground = tile.object?.position.y ?? 0;
      const y = ground + 0.02; // on the sidewalk
      const used = new Set(); // the corners taken, "sx,sz"
      const corner = ({ dx, dz }) => `${dx + dz},${dz - dx}`; // where place() puts the sign for an arm
      const lights = arms.length === 4 || this.mainRoads.has(`${tile.x},${tile.z}`);
      const stem = arms.find(({ dx, dz }) => !arms.some((a) => a.dx === -dx && a.dz === -dz));
      if (lights) {
        const phase = (tile.x * 7 + tile.z * 13) % 4;
        this.junctions.set(`${tile.x},${tile.z}`, { lights: phase });
        for (const arm of arms) {
          add(placeTraffic(createTrafficLight(arm.dx ? "x" : "z", phase), cx, y, cz, arm.dx, arm.dz));
          add(createMarkings(cx, ground, cz, arm.dx, arm.dz));
          used.add(corner(arm));
        }
        // Slow down, turning into a street.
        if (stem && typeAt(tile.x + stem.dx, tile.z + stem.dz) === "road") {
          const sx = tile.x + stem.dx + 0.5, sz = tile.z + stem.dz + 0.5;
          add(roadside(createSpeedSign(25), sx, this.groundAt(sx, sz) + 0.02, sz, stem.dx, stem.dz, { along: 0.1 }));
        }
      } else {
        this.junctions.set(`${tile.x},${tile.z}`, { stop: { dx: stem.dx, dz: stem.dz } });
        add(placeTraffic(createStopSign(), cx, y, cz, stem.dx, stem.dz));
        add(createMarkings(cx, ground, cz, stem.dx, stem.dz));
        used.add(corner(stem));
      }
      // The streets' names: the road along X's and the road along Z's (once, if they're the same street).
      const along = (axis) => {
        const arm = arms.find(({ dx }) => (axis === "x" ? dx : !dx));
        return arm ? name(tile.x + arm.dx, tile.z + arm.dz) || name(tile.x, tile.z) : null;
      };
      let nx = along("x"), nz = along("z");
      if (nx && nx === nz) {
        if (stem?.dx) nx = null; // the through road's
        else nz = null;
      }
      if (nx || nz) {
        // A free corner, best on the side with no road (its sidewalk runs the whole way).
        const missing = DIRECTIONS.find(({ dx, dz }) => !arms.some((a) => a.dx === dx && a.dz === dz));
        const away = ([sx, sz]) => (missing && (sx === missing.dx || sz === missing.dz) ? 0 : 1);
        const free = [[-1, -1], [1, -1], [1, 1], [-1, 1]].sort((p, q) => away(p) - away(q)).find(([sx, sz]) => !used.has(`${sx},${sz}`));
        if (free) {
          const [sx, sz] = free;
          const sign = createStreetSign({ x: nx, z: nz, sx, sz });
          sign.position.set(cx + sx * CORNER, y, cz + sz * CORNER);
          add(sign);
        }
      }
    }
    // Where a road leaves a town: 45 and a sign to the towns ahead going out, 25 coming in.
    for (const exit of this.exits.values()) {
      const { dx, dz } = DIRECTIONS[exit.out];
      // The end of the town's road, or the tile before it if the road out starts further on.
      const at = [[exit.x, exit.z], [exit.x - dx, exit.z - dz]].find(([x, z]) => typeAt(x, z) === "road");
      if (!at) continue;
      const cx = at[0] + 0.5, cz = at[1] + 0.5;
      const y = this.groundAt(cx, cz) + 0.02;
      add(roadside(createGuideSign(exit.places), cx, y - 0.02, cz, dx, dz, { out: 0.52, along: 0.15 }));
      add(roadside(createSpeedSign(45), cx, y, cz, dx, dz, { along: -0.3 }));
      add(roadside(createSpeedSign(25), cx, y, cz, -dx, -dz, { along: 0.2 }));
    }
  }

  /**
   * The coast (coast.js): its sites planned (`water` and `levels` reshaped,
   * `taken` marked), the port town's and the marina town's streets (added
   * to `roads`) and houses, what's built on their water, and where their
   * boats go (this.coast). Returns { flat (tiles to level), exits (each
   * coast town's road out: { x, z, out, name }) }, or null.
   */
  #coast(levels, water, n, taken, cities, roads) {
    const plan = cities.length ? planCoast({ levels, water, n, taken, towns: cities.map((c) => c.rect) }) : null;
    if (!plan) return null;
    this.coast = { sites: plan.sites, berths: [], slips: [], anchorages: [], solids: [] };
    this.harbors = new THREE.Group();
    this.harbors.name = "harbors";
    this.world.objects.add(this.harbors);
    const exits = [];
    for (const site of plan.sites) {
      const rng = seeded(`coast:${site.kind}`);
      if (site.kind === "cove") {
        this.coast.anchorages.push(...coveAnchorages(site));
        continue;
      }
      exits.push(this.#coastTown(site, roads, rng));
      const built = site.kind === "port" ? createPort(site, rng) : createMarina(site, 0.5, site.length - 0.5);
      this.harbors.add(placeOnSite(site, built.group));
      this.coast.solids.push(...built.solids);
      this.coast.berths.push(...(built.berths || []));
      this.coast.slips.push(...built.slips);
    }
    return { flat: plan.flat, exits };
  }

  /**
   * A coast town on `site`: a street along the waterfront and one behind
   * (added to `roads`), joined at each end, and between them two rows of
   * houses (and, in the port town, more buildings), facing them. Returns its
   * road out: inland from the middle of its back street.
   */
  #coastTown(site, roads, rng) {
    const { length: L, depth: D } = site;
    const street = (u, v, name) => {
      const [x, z] = site.tile(u, v);
      roads.push([x, z]);
      if (name) this.streetNames.set(`${x},${z}`, name);
    };
    for (let u = 0; u < L; u++) {
      street(u, 0, site.front);
      street(u, D - 1, site.back);
    }
    for (let v = 1; v < D - 1; v++) {
      street(0, v);
      street(L - 1, v);
    }
    const toward = (d) => (d.z > 0 ? 0 : d.x > 0 ? 1 : d.z < 0 ? 2 : 3); // house.js's facing
    const port = site.kind === "port";
    for (let v = 1; v < D - 1; v++) {
      for (let u = 1; u < L - 1; u++) {
        const [x, z] = site.tile(u, v);
        const facing = toward(v === 1 ? site.sea : site.inland);
        const r = rng();
        if (r < (port ? 0.4 : 0.12)) this.world.place(x, z, createBuilding({ floors: 2 + Math.floor(rng() * (port ? 4 : 2)), facing, rng }), "house");
        else if (r < 0.9) this.world.place(x, z, createHouse({ rng, stage: "complete", facing }), "house");
        else this.world.place(x, z, createGarden({ rng }), "garden");
      }
    }
    const [x, z] = site.tile(Math.floor(L / 2), D);
    return { x, z, out: DIRECTIONS.findIndex((d) => d.dx === site.inland.x && d.dz === site.inland.z), name: site.name };
  }

  /**
   * A town's station district, below the track along row `top`: the station
   * centered over the lot (its platform along the track, where the trains
   * stop), and the lot's sections, down to the district's road. Returns the
   * station's key, as trains.js knows it.
   */
  #station({ id, name, parking, release }, x0, top) {
    const world = this.world;
    const lotX = x0 + 1;
    const stationZ = top + 1;

    // The station: 4 tiles facing south (toward the lot), the track behind it.
    const sx = lotX + Math.floor((parking.width - STATION_LENGTH) / 2);
    const tiles = Array.from({ length: STATION_LENGTH }, (_, i) => ({ x: sx + i, z: stationZ }));
    const station = createStation({ name, facing: 0 });
    // Your convertible, backed into a stall of the station's own car park
    // (the one right of the station, which station.js leaves empty), its nose
    // to the big lot. Only at your station, not at a colleague's.
    if (!id) {
      const car = createConvertible();
      car.position.set(CONVERTIBLE_STALL.x, CONVERTIBLE_STALL.y, CONVERTIBLE_STALL.z);
      car.userData.part = "convertible";
      car.userData.knock = "car"; // shoved like any parked car (physics.js)
      car.userData.city = id;
      station.add(car);
      this.convertible = car;
    }
    world.placeArea(tiles, station, "station");

    // A production release to approve: its train parked on a siding along
    // the far side of the track (the ring round the town, which nothing else
    // routes through).
    if (release && top > 0) {
      const siding = createSiding({ title: release.title, length: STATION_LENGTH });
      siding.userData.rodin = { id: release.id };
      siding.userData.solid = true; // a car stops at it (physics.js)
      world.placeArea(tiles.map(({ x }) => ({ x, z: top - 1 })), siding, "siding");
      this.lots.set(release.id, siding);
    }

    // The lot: a section per team and cycle, in rows below the station.
    parking.rows.forEach((row, r) => {
      for (const { section, x, width } of row) {
        const { group, cars } = createParkingSection({
          width,
          team: section.team,
          cycle: section.cycle,
          cars: section.cars.map((ticket) => ({ ticket, spec: carFor(ticket) })),
        });
        cars.forEach((car) => {
          car.userData.city = id;
          this.parked.set(`${id}:${car.userData.ticket}`, car);
        });
        const area = Array.from({ length: width }, (_, i) => ({ x: lotX + x + i, z: stationZ + 1 + r }));
        world.placeArea(area, group, "parking");
      }
    });
    return `${sx},${stationZ}`;
  }

  /**
   * The ground (terrain.js): the hills at `levels` and the `water`, and the
   * forests, meadows (nature.js) and cornfields (corn.js) wherever nothing's built. It stands in
   * for the world's own flat ground and grid lines, which it hides. Each tile
   * gets its `level`, its `water` (0 for dry land, else its kind) and
   * `nature` ('forest', 'meadow', 'corn', 'desert' or null).
   */
  #hills(levels, water) {
    const world = this.world;
    const n = world.size;
    // The desert's the same quarter every time (planDesert).
    if (this.desert?.length !== n * n) this.desert = planDesert(n);
    const desert = this.desert;
    if (this.terrain) {
      world.group.remove(this.terrain);
      disposeTerrain(this.terrain);
    }
    if (this.nature) {
      world.group.remove(this.nature);
      disposeNature(this.nature);
    }
    this.#countryside(levels, water);
    const plan = planNature(water, n, (x, z) => {
      const type = world.getTile(x, z)?.type;
      return type === "grass" || (type === "lane" ? 1 : false);
    }, { desert });
    for (const tile of world.tiles) {
      const i = tile.z * n + tile.x;
      tile.level = levels[i];
      tile.water = water[i];
      tile.nature = plan.forest[i] ? "forest" : plan.meadow[i] ? "meadow" : tile.type === "cornfield" ? "corn" : plan.sand[i] ? "desert" : null;
    }
    // The water's edge never reaches into a tile that's built on.
    const built = Uint8Array.from(world.tiles, (tile) => !water[tile.z * n + tile.x] && tile.type !== "grass");
    // The ground's smoothed over the hills but kept as it is under what's
    // built, except the lanes and the roads between the towns, which are
    // laid along it after (so they roll over the hills with it, rather than
    // climbing them as steep flat ramps with a kink at each end).
    const countryRoad = (tile) => tile.type === "road" && !this.inTown(tile.x, tile.z);
    const keep = Uint8Array.from(world.tiles, (tile, i) => built[i] && tile.type !== "lane" && !countryRoad(tile));
    const field = Uint8Array.from(world.tiles, (tile) => tile.type === "cornfield");
    this.terrain = createTerrain(levels, n, water, plan.meadow, built, { keep, field, desert });
    const { heightAt, surfaceAt } = this.terrain.userData;
    this.surfaceAt = surfaceAt;
    for (const tile of world.tiles) {
      if (tile.water || !tile.object) continue;
      if (tile.type === "lane" && tile.object.userData.mask !== undefined) drapeLane(tile.object, heightAt, tile.x + 0.5, tile.z + 0.5);
      else if (countryRoad(tile)) {
        if (!level(surfaceAt, tile.x, tile.z)) drape(tile.object, surfaceAt, tile.x + 0.5, tile.z + 0.5);
        else {
          tile.object.rotation.set(0, 0, 0);
          tile.object.scale.set(1, 1, 1);
          tile.object.position.y = surfaceAt(tile.x + 0.5, tile.z + 0.5);
        }
      }
    }
    // The ground with the water's beds sunk in: what the car you drive drives on (physics.js).
    this.floor = this.terrain.userData.bed;
    world.group.add(this.terrain);
    this.nature = createNature(plan, levels, n, { ground: heightAt });
    world.group.add(this.nature);
    const corn = createCorn(this.fields || [], heightAt, { before: this.corn });
    if (this.corn) {
      world.group.remove(this.corn.group);
      this.corn.dispose();
    }
    this.corn = corn;
    world.group.add(corn.group);
    world.ground.visible = false;
    world.gridLines.visible = false;
  }

  /**
   * Farms out in the country, each 3 by 3 or 4 tiles (farm.js), turned its
   * own way: on level ground (a hill's top or a terrace too), dry and clear
   * of the towns, track and roads, the nearest the towns with a cornfield
   * beside them (#cornfields). Each has a dirt lane from its gate to the
   * nearest road (#lanes), and each field a lane round it. They're not
   * lots: picking one picks only its tractor or pickup, to drive. The same
   * every time for the same towns.
   */
  #countryside(levels, water) {
    const world = this.world;
    const n = world.size;
    const rng = seeded("countryside");
    const heights = groundCorners(levels, n);
    const N = n + 1;
    // Whether the w × d tiles from (x0, z0) are level, and they and the tiles round them open and dry.
    const clear = (x0, z0, w, d) => {
      if (x0 < EDGE || z0 < EDGE || x0 + w > n - EDGE || z0 + d > n - EDGE) return false;
      const h = heights[z0 * N + x0];
      for (let z = z0; z <= z0 + d; z++) for (let x = x0; x <= x0 + w; x++) if (heights[z * N + x] !== h) return false;
      for (let z = z0 - COUNTRY_CLEAR; z < z0 + d + COUNTRY_CLEAR; z++) {
        for (let x = x0 - COUNTRY_CLEAR; x < x0 + w + COUNTRY_CLEAR; x++) {
          const t = world.getTile(x, z);
          if (t && (t.type !== "grass" || water[z * n + x])) return false;
        }
      }
      return true;
    };
    this.farmVehicles.clear();
    const farms = [];
    for (let tries = 0; farms.length < FARMS && tries < FARMS * 60; tries++) {
      const width = FARM.widths[Math.floor(rng() * FARM.widths.length)], depth = FARM.depth;
      const turn = Math.floor(rng() * 4);
      const [w, d] = turn % 2 ? [depth, width] : [width, depth]; // its tiles along X and Z
      const x0 = Math.floor(rng() * (n - w)), z0 = Math.floor(rng() * (n - d));
      const cx = x0 + w / 2, cz = z0 + d / 2;
      if (farms.some((f) => Math.hypot(f.x - cx, f.z - cz) < FARM.apart) || !clear(x0, z0, w, d)) continue;
      // In the desert, a ranch (ranch.js).
      const ranch = (this.desert?.[Math.floor(cz) * n + Math.floor(cx)] || 0) > 0.5;
      farms.push({ x: cx, z: cz, rect: { x: x0, z: z0, w, d }, ranch });
      const tiles = [];
      for (let z = z0; z < z0 + d; z++) for (let x = x0; x < x0 + w; x++) tiles.push({ x, z });
      const { group, sails, gate } = (ranch ? createRanch : createFarm)({ rng: seeded(`farm:${x0},${z0}`), width, depth, wind: WIND - (turn * Math.PI) / 2 });
      const angle = (turn * Math.PI) / 2;
      group.rotation.y = angle;
      world.placeArea(tiles, group, "farm");
      group.position.y = heights[z0 * N + x0];
      if (sails) this.sails.push(sails);
      // Its tractor and pickup, which you can pick and drive.
      group.traverse((o) => {
        if (o.userData.part !== "tractor" && o.userData.part !== "pickup") return;
        o.userData.farmVehicle = `${x0},${z0}:${o.userData.part}`;
        this.farmVehicles.set(o.userData.farmVehicle, o);
      });
      // The tile just outside its gate, and the way out (its -Z, turned as the farm is).
      const turned = (lx, lz) => [lx * Math.cos(angle) + lz * Math.sin(angle), -lx * Math.sin(angle) + lz * Math.cos(angle)];
      const [ox, oz] = turned(gate.x, gate.z - 0.5);
      const [ux, uz] = turned(0, -1).map(Math.round);
      farms.at(-1).gate = { x: Math.round(cx + ox - 0.5), z: Math.round(cz + oz - 0.5), out: DIRECTIONS.findIndex((d) => d.dx === ux && d.dz === uz) };
    }
    this.fields = this.#cornfields(farms, heights, water);
    this.#lanes(farms.map((f) => f.gate), heights, water, this.fields);
  }

  /**
   * A field (corn.js) beside each of the farms nearest the towns, up to
   * CORN.most, of corn, wheat, cabbages or ploughed soil: on the farm's level ground, on a side but its gate's, with a
   * dirt lane right round it (laid by #lanes, which joins it to the farm's
   * lane or the road). Its tiles are "cornfield" tiles, so nothing else is
   * built or grows there. Returns [{ x, z, w, d, along, crop, ring, gate }]: the
   * field's tiles, the way its rows run ('x' or 'z'), its crop, its lane's tiles
   * ([[x, z]] round it) and where a lane leaves it ({ x, z, out }).
   */
  #cornfields(farms, heights, water) {
    const world = this.world;
    const n = world.size, N = n + 1;
    const rng = seeded("cornfields");
    const pick = ([lo, hi]) => lo + Math.floor(rng() * (hi - lo + 1));
    const middle = this.center || { x: n / 2, z: n / 2 };
    const taken = new Set(); // the lanes round the fields so far
    // The lane's rectangle (rx, rz, rw, rd): level at h, dry open grass, and
    // the tiles round it too but for its farm.
    const fits = (rx, rz, rw, rd, h) => {
      if (rx < EDGE || rz < EDGE || rx + rw > n - EDGE || rz + rd > n - EDGE) return false;
      for (let z = rz; z <= rz + rd; z++) for (let x = rx; x <= rx + rw; x++) if (heights[z * N + x] !== h) return false;
      for (let z = rz - 1; z <= rz + rd; z++) {
        for (let x = rx - 1; x <= rx + rw; x++) {
          const t = world.getTile(x, z);
          if (!t || taken.has(z * n + x)) return false;
          const inside = x >= rx && x < rx + rw && z >= rz && z < rz + rd;
          if (t.type === "grass" && !water[z * n + x]) continue;
          if (!inside && t.type === "farm") continue;
          return false;
        }
      }
      return true;
    };
    const fields = [];
    const nearest = [...farms].sort((a, b) => Math.hypot(a.x - middle.x, a.z - middle.z) - Math.hypot(b.x - middle.x, b.z - middle.z));
    for (const farm of nearest) {
      if (fields.length >= CORN.most) break;
      if (!farm.gate || farm.ranch) continue; // no corn in the desert
      const { x: x0, z: z0, w, d } = farm.rect;
      const h = heights[z0 * N + x0];
      const sides = [0, 1, 2, 3].filter((s) => s !== farm.gate.out).sort(() => rng() - 0.5);
      let field = null;
      for (let k = 0; k < CORN.tries && !field; k++) {
        const { dx, dz } = DIRECTIONS[sides[k % sides.length]];
        const alongX = rng() < 0.5;
        const [fw, fd] = alongX ? [pick(CORN.long), pick(CORN.short)] : [pick(CORN.short), pick(CORN.long)];
        const rw = fw + 2, rd = fd + 2;
        const shift = Math.floor(rng() * 5) - 2; // along the farm's side
        const rx = dx > 0 ? x0 + w : dx < 0 ? x0 - rw : x0 + Math.floor((w - rw) / 2) + shift;
        const rz = dz > 0 ? z0 + d : dz < 0 ? z0 - rd : z0 + Math.floor((d - rd) / 2) + shift;
        if (fits(rx, rz, rw, rd, h)) field = { x: rx + 1, z: rz + 1, w: fw, d: fd, along: alongX ? "x" : "z" };
      }
      if (!field) continue;
      // Its crop, from its own seed (the others' layout stays the same).
      const crops = seeded(`crop:${field.x},${field.z}`);
      field.crop = CROPS[Math.floor(crops() * CROPS.length)];
      const { x, z, w: fw, d: fd } = field;
      // The lane round it, and where it leaves: the ring's tile nearest the farm's gate, heading out.
      field.ring = [];
      for (let tz = z - 1; tz <= z + fd; tz++) for (let tx = x - 1; tx <= x + fw; tx++) if (tx < x || tx >= x + fw || tz < z || tz >= z + fd) field.ring.push([tx, tz]);
      let best = Infinity;
      for (const [tx, tz] of field.ring) {
        const far = Math.abs(tx - farm.gate.x) + Math.abs(tz - farm.gate.z);
        if (far >= best) continue;
        best = far;
        const out = tx < x ? 3 : tx >= x + fw ? 1 : tz < z ? 0 : 2;
        field.gate = { x: tx, z: tz, out };
      }
      for (const [tx, tz] of field.ring) taken.add(tz * n + tx);
      const tiles = [];
      for (let tz = z; tz < z + fd; tz++) for (let tx = x; tx < x + fw; tx++) tiles.push({ x: tx, z: tz });
      world.placeArea(tiles, new THREE.Group(), "cornfield");
      fields.push(field);
    }
    return fields;
  }

  /**
   * A dirt lane from each of `gates` ({ x, z, out }: the tile outside a
   * farm's gate and the way out of it) to the nearest road: over level
   * ground, and straight up or down a slope (as the roads), over water
   * straight across on a wooden bridge (BRIDGE tiles at most), not over the
   * track, and along another farm's lane where that's shorter. Where it meets
   * the road, the road's tile gets a branch toward it. A lane runs round each
   * of `fields` (#cornfields), and from it to the nearest lane or road,
   * unless a farm's lane already runs into it.
   */
  #lanes(gates, heights, water, fields = []) {
    const world = this.world;
    const n = world.size;
    const at = (x, z) => heights[z * (n + 1) + x];
    const lie = (x, z) => {
      const a = at(x, z), b = at(x + 1, z), c = at(x + 1, z + 1), d = at(x, z + 1);
      if (a === b && b === c && c === d) return "flat";
      if (a === b && d === c) return "z";
      if (a === d && b === c) return "x";
      return null;
    };
    const typeAt = (x, z) => world.getTile(x, z)?.type;
    // How far the water runs from a tile along X (and along Z), to bridge it.
    const span = (i, dir) => {
      const { dx, dz } = DIRECTIONS[dir];
      const x = i % n, z = (i - x) / n;
      let k = 1;
      const wet = (tx, tz) => tx >= 0 && tz >= 0 && tx < n && tz < n && water[tz * n + tx];
      for (const s of [1, -1]) for (let j = 1; wet(x + s * j * dx, z + s * j * dz); j++) k++;
      return k;
    };
    const along = (x, z, dir) => {
      const slope = lie(x, z);
      return slope === "flat" || (slope && slope === (DIRECTIONS[dir].dz ? "z" : "x"));
    };
    const lanes = new Map(); // a lane tile's index → the neighbors it joins (a mask)
    const roads = new Map(); // a road tile's index → the lanes' branches it gets
    const join = (map, i, dir) => map.set(i, (map.get(i) || 0) | DIRECTIONS[dir].bit);
    // From a farm's gate (or a field's lane, `own` its tiles) to the nearest
    // road, or for a field the nearest other lane.
    const lay = (gate, own = null) => {
      const i0 = gate.z * n + gate.x;
      if (typeAt(gate.x, gate.z) !== "grass" || water[i0] || !along(gate.x, gate.z, gate.out)) return;
      const path = route({
        size: n,
        from: { x: gate.x, z: gate.z, dir: gate.out },
        goal: (x, z) => typeAt(x, z) === "road" || (!!own && lanes.has(z * n + x) && !own.has(z * n + x)),
        turnCost: 1,
        enter: (x, z, dir) => {
          const i = z * n + x;
          const type = typeAt(x, z);
          const { dx, dz } = DIRECTIONS[dir];
          const beside = [[dz, -dx], [-dz, dx]].some(([sx, sz]) => lanes.has((z + sz) * n + x + sx)); // a lane alongside
          if (water[i]) {
            // Over a lane's bridge only the way it goes; a new one not beside another.
            if (lanes.has(i)) return lanes.get(i) & (DIRECTIONS[dir].bit | DIRECTIONS[(dir + 2) % 4].bit) ? 0.3 : Infinity;
            return type === "grass" && !beside && span(i, dir) <= BRIDGE ? BRIDGE_COST.road : Infinity;
          }
          if (type === "road") return lie(x, z) === "flat" ? 1 : Infinity;
          if (!along(x, z, dir)) return Infinity;
          if (lanes.has(i)) return 0.3;
          if (type !== "grass" || beside) return Infinity;
          return lie(x, z) === "flat" ? 1 : CLIMB;
        },
        // Straight on up a slope or across water.
        turns: (x, z, dir) => (lie(x, z) === "flat" && !water[z * n + x] ? null : [dir]),
      });
      if (!path) return;
      if (!own) join(lanes, i0, (gate.out + 2) % 4); // into the farm
      for (let k = 1; k < path.length; k++) {
        const [px, pz] = path[k - 1], [x, z] = path[k];
        const dir = DIRECTIONS.findIndex((d) => d.dx === x - px && d.dz === z - pz);
        join(lanes, pz * n + px, dir);
        join(k === path.length - 1 && typeAt(x, z) === "road" ? roads : lanes, z * n + x, (dir + 2) % 4);
      }
    };
    // The lanes round the fields first, so the farms' lanes can join them
    // rather than run beside them; then from each field not joined yet.
    const rings = fields.map((field) => {
      const own = new Set(field.ring.map(([x, z]) => z * n + x));
      for (const [x, z] of field.ring) {
        for (const [dir, { dx, dz }] of DIRECTIONS.entries()) if (own.has((z + dz) * n + x + dx)) join(lanes, z * n + x, dir);
      }
      return own;
    });
    for (const gate of gates) lay(gate);
    fields.forEach((field, k) => {
      const own = rings[k];
      const out = field.ring.some(([x, z]) => DIRECTIONS.some(({ bit, dx, dz }) => lanes.get(z * n + x) & bit && !own.has((z + dz) * n + x + dx)));
      if (!out) lay(field.gate, own);
    });
    for (const [i, mask] of lanes) {
      const x = i % n, z = (i - x) / n;
      if (water[i]) {
        const alongZ = !!(mask & (DIRECTIONS[0].bit | DIRECTIONS[2].bit));
        const ends = deckEnds(water, n, (lx, lz) => lanes.has(lz * n + lx), x, z, alongZ);
        world.place(x, z, createBridge({ kind: "lane", alongZ, ends }), "lane");
        this.decks.set(i, { alongZ, ends });
        continue;
      }
      const lane = createLane(mask);
      world.place(x, z, lane, "lane");
      onGround(lane, heights, n, x, z);
    }
    // The roads the lanes meet, again, with their branches.
    for (const [i, branches] of roads) {
      const x = i % n, z = (i - x) / n;
      const mask = DIRECTIONS.reduce((m, { bit, dx, dz }) => (["road", "crossing"].includes(typeAt(x + dx, z + dz)) ? m | bit : m), branches);
      world.remove(x, z); // its geometries are shared
      const road = roadTile(mask);
      world.place(x, z, road, "road");
      onGround(road, heights, n, x, z);
    }
  }

  /** A neighborhood at (x0, z0): its roads (added to `roads`), its lots and its park. */
  #neighborhood(hood, x0, z0, roads) {
    for (const [x, z] of hood.roads) {
      roads.push([x0 + x, z0 + z]);
      if (hood.name) this.streetNames.set(`${x0 + x},${z0 + z}`, `${hood.name} St`);
    }
    for (const { lot, x, z, facing } of hood.lots) this.world.place(x0 + x, z0 + z, this.#lot(lot, facing), "house");
    const tiles = [];
    for (let dz = 0; dz < PARK; dz++) for (let dx = 0; dx < PARK; dx++) tiles.push({ x: x0 + hood.park.x + dx, z: z0 + hood.park.z + dz });
    this.world.placeArea(tiles, createPark({ name: hood.name, rng: seeded(`park:${hood.name}:${x0},${z0}`) }), "park");
  }

  /** A lot's house (or a stack's building), facing its road. */
  #lot(lot, facing) {
    const house = lot.floors
      ? this.#building(lot, facing)
      : createHouse({
          rng: seeded(`lot:${lot.id}`),
          stage: lot.stage,
          garage: lot.garage,
          garageStage: lot.garage ? "complete" : undefined,
          car: lot.car ? carFor(lot.car) : null,
          garageOpen: !!lot.open,
          facing,
        });
    if (!lot.floors) {
      this.#people(house, YARD_SPOTS, lot.reviewers || 0, `yard:${lot.id}`);
      // The front yard's tree (house.js's: a trunk and a round crown) falls when a car hits it (physics.js).
      for (const child of house.children) if (!child.userData.part && child.children.length === 2 && child.children[1].geometry?.type === "IcosahedronGeometry") child.userData.knock = "tree";
    }
    if (!lot.floors && lot.approved && lot.stage === "complete") this.#flag(house, DOOR_FLAG);
    if (!lot.floors) this.#crane(house, lot, CRANE.house, 0);
    // A house being built has its site's board behind it, saying what the
    // work is.
    const building = !lot.floors && lot.stage !== "complete";
    if (building && lot.label) {
      const board = createSiteSign({ text: lot.label, band: lot.car || "Work in progress" });
      board.position.set(SITE_SIGN.x, 0, facing === 0 || facing === 1 ? SITE_SIGN.back : SITE_SIGN.front);
      house.add(board);
    }
    // Signs along the ridge, or along the roof's front: what the PR is about,
    // who asked for the review, and "Approved" (on top, when there are both).
    const signs = [];
    const at = lot.floors ? { ...ROOF_SIGN, y: buildingHeight(lot.floors) } : RIDGE_SIGN;
    if (!building && lot.label) signs.push(createLabelSign(lot.label, { maxWidth: at.width }));
    if (lot.asker) signs.push(createNameSign(lot.asker, { maxWidth: at.width }));
    if (lot.floors ? lot.topApproved : lot.approved && lot.stage === "complete") signs.push(createApprovedSign({ maxWidth: at.width }));
    let y = at.y;
    for (const sign of signs) {
      sign.position.set(at.x, y, at.z);
      house.add(sign);
      y += sign.userData.height;
    }
    // A Claude session in its worktree waiting on you: a "?" over it all. A
    // click on it is a click on the worktree (the garage, or a building's heliport).
    if (lot.asking) {
      const bubble = createAskBubble();
      bubble.userData.part = lot.floors ? "heliport" : "garage";
      const base = (building ? FOUNDATION_TOP : y) + 0.05;
      bubble.position.set(lot.floors || !building ? at.x : 0, base, lot.floors || !building ? at.z : 0);
      bubble.userData.base = base;
      house.add(bubble);
      this.bubbles.push(bubble);
    }
    house.userData.rodin = lot;
    this.lots.set(lot.id, house);
    return house;
  }

  /** A stack's building: a floor per PR, its ticket's car at the curb, maybe a heliport. */
  #building(lot, facing) {
    const reviewers = lot.reviewers || [];
    const approved = lot.approved || [];
    // A balcony for each floor above the lobby with reviewers or a flag.
    const balconies = Array.from({ length: lot.floors }, (_, i) => i + 1).filter((n) => n > 1 && (reviewers[n - 1] || approved.includes(n)));
    const building = createBuilding({ floors: lot.floors, facing, rng: seeded(`lot:${lot.id}`), balconies });
    // Reviewers: on their floor's balcony, or in the forecourt for the lobby.
    reviewers.forEach((count, i) => {
      if (!count) return;
      let floor = null;
      building.traverse((o) => { if (o.userData.part === `floor-${i + 1}`) floor = o; });
      if (floor) this.#people(floor, i > 0 ? BALCONY_SPOTS : FORECOURT_SPOTS, count, `floor:${lot.id}:${i + 1}`);
    });
    // Approved floors' flags: on the balcony, or beside the entrance for the lobby.
    for (const n of approved) {
      let floor = null;
      building.traverse((o) => { if (o.userData.part === `floor-${n}`) floor = o; });
      if (floor) this.#flag(floor, n > 1 ? BALCONY_FLAG : ENTRANCE_FLAG);
    }
    if (lot.heliport) {
      const { group, rotor } = createHeliport({ helicopter: !!lot.helicopter, rng: seeded(`heli:${lot.id}`) });
      group.position.set(0, buildingHeight(lot.floors), ROOF_Z);
      building.add(group);
      if (rotor) this.rotors.push(rotor);
    } else {
      // Where one would go, see-through while hovered, as a house's garage spot.
      const slot = createHeliportSlot();
      slot.position.set(0, buildingHeight(lot.floors), ROOF_Z);
      building.add(slot);
    }
    this.#crane(building, lot, CRANE.roof, buildingHeight(lot.floors));
    if (lot.car) {
      const car = createCar(carFor(lot.car));
      car.userData.part = "car";
      car.rotation.y = -Math.PI / 2; // nose toward -X, as a house's street car
      car.position.set(BUILDING_CAR.x, BUILDING_CAR.y, BUILDING_CAR.z);
      building.add(car);
    }
    return building;
  }

  /**
   * The lot's preview's crane in `parent` at `at` (CRANE's), `y` up; or the
   * spot for one, when you can ask for a preview; or nothing.
   */
  #crane(parent, lot, at, y) {
    const { x, z, yaw, ...size } = at;
    if (lot.preview) {
      const { group, slew } = createCrane({ ...size, state: lot.preview });
      group.position.set(x, y, z);
      slew.rotation.y = yaw;
      // Its mast stops the car you drive (physics.js), not its jib.
      if (size.foot) group.userData.solids = [{ x: 0, z: 0, w: 0.1, d: 0.1 }];
      parent.add(group);
      this.cranes.push({ slew, yaw, state: lot.preview, phase: (this.cranes.length * 1.7) % (2 * Math.PI) });
    } else if (lot.previewable) {
      const slot = createCraneSlot({ ...size, yaw });
      slot.position.set(x, y, z);
      parent.add(slot);
    }
  }

  /**
   * `count` people standing in `parent` at the first of `spots`, roughly
   * facing the street, their looks seeded by `key`.
   */
  #people(parent, spots, count, key) {
    const rng = seeded(key);
    spots.at.slice(0, count).forEach(([x, z]) => {
      const person = createPerson(rng);
      person.userData.knock = "push"; // a car shoves them aside (physics.js)
      person.position.set(x, spots.y, z);
      person.rotation.y = (rng() - 0.5) * 0.8;
      parent.add(person);
    });
  }

  /** An approved PR's flag, at `at` in `parent`, out toward the street. */
  #flag(parent, at) {
    const flag = createFlag();
    flag.userData.knock = "sign"; // a car knocks it over (physics.js)
    flag.position.set(at.x, at.y, at.z);
    parent.add(flag);
  }

  #clear() {
    this.lots.clear();
    this.rotors = [];
    this.cranes = [];
    this.bubbles = [];
    this.sails = [];
    this.crossings = [];
    this.parked.clear();
    this.convertible = null;
    this.coast = null;
    if (this.harbors) {
      this.world.objects.remove(this.harbors);
      dispose(this.harbors);
      this.harbors = null;
    }
    const world = this.world;
    for (const tile of world.tiles) {
      if (!tile.object) continue;
      const type = tile.type;
      const object = world.remove(tile.x, tile.z);
      if (object && (type !== "road" || object.userData.draped)) dispose(object);
    }
    // The trains start again from their stations once the town is rebuilt.
    for (const car of [...this.trains.children]) {
      this.trains.remove(car);
      dispose(car);
    }
    this.railway.trains = [];
    this.traffic.clear(); // their geometries and materials are shared
    this.mainRoads.clear();
    this.streetNames.clear();
    this.exits.clear();
    this.junctions.clear();
    for (const b of [...this.bridges.children]) {
      this.bridges.remove(b);
      dispose(b);
    }
    this.decks.clear();
  }
}
