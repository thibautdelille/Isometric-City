// (Rodin) Remembers where the City put things, so they stay put: each
// town's site, where its neighborhoods sit in it, each neighborhood's blocks
// and park, and the lot each PR's house is on (town.js plans them, keeping
// what's here). Without it, a new PR or a closed one would lay every town out
// again, and the houses would move round. Houses you move by dragging them
// (city-canvas.js) are kept here too. In this browser's localStorage: the
// demo's and the real Rodin's are apart, being on different ports.
//
// { towns: { [town id]: { x0, z0, hoods: { [neighborhood id]: {
//     bw, bd: a block's size, in lots,
//     blocks: [[col, row]], each block's place in the neighborhood's grid,
//     park: { block, x, z }, the park's block and corner in it,
//     slots: { [lot id]: "block.lot" }, each house's lot (edgeLots' order),
//     at: [x, z], where the neighborhood is in its town } } } } }

const STORE = "rodin.cityLayout";

export class Layout {
  constructor(storage = globalThis.localStorage) {
    this.storage = storage;
    this.saved = null;
    try {
      this.saved = storage?.getItem(STORE) || null;
    } catch {}
    let data = null;
    try {
      data = JSON.parse(this.saved || "null");
    } catch {}
    this.data = data && typeof data.towns === "object" && data.towns ? data : { towns: {} };
  }

  /** What's kept for the town `id` (its own, to change), made if it's new. */
  town(id) {
    const town = (this.data.towns[id] ||= {});
    town.hoods ||= {};
    return town;
  }

  /** Writes it down, if it changed. */
  save() {
    const text = JSON.stringify(this.data);
    if (text === this.saved) return;
    this.saved = text;
    try {
      this.storage?.setItem(STORE, text);
    } catch {}
  }

  /** Forgets it all: the next plan starts afresh. */
  clear() {
    this.data = { towns: {} };
    this.save();
  }
}
