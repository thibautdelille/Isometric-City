// The game's page: the City (city/city-canvas.js, as in Rodin) over a world
// made up from a seed (world.js), and what's round it: the card of what you
// click, with what you can do there (drive a car, fly a helicopter, take a
// boat's helm, build a garage, add a floor...), Find (⌘F), the towns menu,
// the time of day and a new world. Plain DOM, no framework, like Rodin's.
import { applyEdits, carName, generateWorld, loadSaved, save, worldSummary } from "./world.js";
import { batchCity } from "./batch.js";
import { keepSmooth } from "./quality.js";

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const store = {
  get(key, fallback) {
    try {
      return localStorage.getItem(`isocity.${key}`) ?? fallback;
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(`isocity.${key}`, value);
    } catch {
      // Not kept; it still works for now.
    }
  },
};

// A message at the bottom for a few seconds.
let toastTimer = null;
function toast(text, error = false) {
  const el = $("#toast");
  el.textContent = text;
  el.classList.toggle("error", error);
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 3200);
}

// ---------------------------------------------------------------- the world

const saved = loadSaved();
const world = generateWorld(saved.seed);
const model = () => applyEdits(world.model, saved.edits);
const lotOf = (id) => {
  for (const c of model().cities) for (const n of c.neighborhoods) for (const l of n.lots) if (l.id === id) return l;
  return null;
};

/** Changes a lot (`set`: its fields, null to take one away) and builds the town again. */
function editLot(id, set) {
  saved.edits[id] = { ...saved.edits[id], ...set };
  save(saved);
  rebuild();
}

let city = null; // the City, once it's loaded
function rebuild() {
  const m = model();
  $("#summary").textContent = worldSummary(m);
  findState.targets = null; // what Find looks through may have changed
  city?.update(m);
  renderCard();
}

// ---------------------------------------------------------------- loading

// While the City first builds: Rodin's crane building houses on a little
// street (city/loading.js), until the towns are drawn.
const loading = import("./city/loading.js").then((m) => new m.CityLoading($("#city-loading .city-loading-scene"))).catch(() => null);
loading.then((l) => l?.run(true));
function loaded() {
  const el = $("#city-loading");
  el.classList.add("is-done"); // fades out (styles.css)
  setTimeout(() => {
    el.hidden = true;
    loading.then((l) => l?.stop());
  }, 450);
}

import("./city/city-canvas.js")
  .then((m) => {
    // A frame for the loading scene to show before the towns are built.
    requestAnimationFrame(() =>
      setTimeout(() => {
        city = m.mountCityCanvas($("#city-canvas"), { onPick: pickThing });
        // Its still parts drawn in batches, as they're too many to draw one by one (batch.js).
        city.batches = batchCity(city);
        // And drawn at a lower resolution while frames come slow (quality.js).
        city.quality = keepSmooth(city);
        city.sky.configure(cityTime());
        city.start();
        rebuild();
        renderTowns();
        requestAnimationFrame(() => requestAnimationFrame(loaded));
      }, 50),
    );
  })
  .catch((e) => {
    loaded();
    toast(`Couldn't load the City: ${e.message}`, true);
  });

// ---------------------------------------------------------------- cards

// Clicking something in the City opens its card beside it: a house, a
// building's floor, a garage, a car, a crane, a heliport, a boat. Over a car's
// card: Drive it; a helicopter's: Fly it; a boat's: take its helm. Empty
// ground or Esc closes it.
let picked = null; // { id: the lot's, part, ticket (a car's plate), city, ... } as town.pickOf() says

function pickThing(pick) {
  picked = pick;
  if (openMenu) {
    openMenu = null;
    renderMenus();
  }
  renderCard();
}

const BOAT_CARDS = {
  container: ["Container ship", "Stacked high with boxes for somewhere else. Slow to get going, and slower to turn."],
  ferry: ["Ferry", "Takes people and their cars round the island. Its bow thrusters turn it on the spot."],
  sailboat: ["Sailboat", "Goes with the wind: fastest across it, slow heading into it."],
  motorboat: ["Motorboat", "The fastest thing on the water. It slides round its turns."],
};
// A farm's tractor or pickup (city/tractor.js) drives like a car.
const FARM_CARDS = {
  tractor: ["Tractor", "Slow, but no slower off the road than on it. Plough a trail through the fields."],
  pickup: ["Farm pickup", "Handles the dirt lanes and the fields better than the town's cars."],
};
const CRANES = {
  ready: ["Done", "ci-passing", "The work's finished: its beacon's green. Take it down when you like."],
  deploying: ["At work", "ci-pending", "Lifting the next load into place."],
  starting: ["Setting up", "ci-pending", "The crew's only just put it up."],
  failed: ["Stuck", "ci-failing", "Something's gone wrong up there: its beacon's red."],
  asleep: ["Idle", "", "Nobody's worked it for a while."],
};
const DRIVE_BAR = `<div class="city-drive"><button class="btn btn-primary btn-xs" data-city-drive>Drive</button><span class="muted">round the town, with the arrow keys</span></div>`;
const SAIL_BAR = `<div class="city-drive"><button class="btn btn-primary btn-xs" data-city-sail>Drive</button><span class="muted">out to sea, with the arrow keys</span></div>`;
const FLY_BAR = `<div class="city-drive"><button class="btn btn-primary btn-xs" data-city-fly>Fly</button><span class="muted">W and S up and down, A and D to turn, the arrows to lean</span></div>`;

const card = (markup, tone = "") => `<div class="unit-card ${tone}">${markup}</div>`;
const actions = (...btns) => (btns.some(Boolean) ? `<div class="unit-actions">${btns.join("")}</div>` : "");
const chips = (...list) => (list.some(Boolean) ? `<div class="unit-chips">${list.filter(Boolean).join("")}</div>` : "");
const chip = (text, tone = "") => `<span class="chip ${tone}">${esc(text)}</span>`;
// A button that changes the lot: `set` is what changes.
const edit = (id, set, label, primary = false) => `<button class="btn ${primary ? "btn-primary" : "btn-secondary"} btn-xs" data-edit="${esc(JSON.stringify({ id, set }))}">${esc(label)}</button>`;
const address = (i) => `${i.number} ${i.street} St, ${i.town}`;

/** A car's card: what it is, its plate, and where it's parked. */
function carCard(plate) {
  const c = world.info.cars[plate];
  return card(
    [
      `<div class="unit-title">${esc(carName(plate))}</div>`,
      chips(`<span class="chip mono">${esc(plate)}</span>`),
      `<div class="muted">${c?.owner ? `${esc(c.owner)}'s, parked ${esc(c.where)}.` : c ? `Parked ${esc(c.where)}.` : ""}</div>`,
    ].join(""),
  );
}

/** The card for a pick, or "" for none. */
function cardHtml(pick) {
  if (!pick) return "";
  if (pick.part === "convertible") return card(`<div class="unit-title">Your convertible</div><div class="muted">The fastest car in town, top down. Take it for a spin.</div>`);
  if (pick.farm) {
    const [title, text] = FARM_CARDS[pick.part] || ["A farm truck", ""];
    return card(`<div class="unit-title">${title}</div><div class="muted">${text}</div>`);
  }
  if (pick.part === "boat") {
    const [title, text] = BOAT_CARDS[pick.kind] || ["A boat", ""];
    return card(`<div class="unit-title">${title}</div><div class="muted">${text}</div>`);
  }
  if (pick.part === "car") return carCard(pick.ticket || lotOf(pick.id)?.car);
  const lot = lotOf(pick.id);
  const i = world.info.lots[pick.id];
  // The express on its siding, at your town's station.
  if (!lot) {
    const release = model().cities.map((c) => c.station.release).find((r) => r?.id === pick.id);
    return release ? card(`<div class="unit-title">${esc(release.title)}</div><div class="muted">Waiting on the siding beside the station. The other trains run between the towns.</div>`) : "";
  }
  const id = lot.id;
  if (pick.part === "garage") {
    return card(
      [`<div class="unit-title">Garage</div>`, `<div class="muted">${esc(i.name)}, ${esc(address(i))}. ${lot.open ? "The door's up and the light's on." : "Its door is down."}</div>`, actions(edit(id, { open: lot.open ? null : true }, lot.open ? "Close the door" : "Open the door", true))].join(""),
    );
  }
  if (pick.part === "garage-slot") return card([`<div class="unit-title">Room for a garage</div>`, `<div class="muted">Beside ${esc(i.name)}.</div>`, actions(edit(id, { garage: true }, "Build a garage", true))].join(""));
  if (pick.part === "crane") {
    const [word, tone, text] = CRANES[lot.preview] || CRANES.deploying;
    const next = { starting: "deploying", deploying: "ready", failed: "deploying", asleep: "deploying" }[lot.preview];
    return card(
      [
        `<div class="uc-top"><span class="chip ${tone}">Crane · ${word}</span></div>`,
        `<div class="unit-title">Tower crane</div>`,
        `<div class="muted">${esc(text)}</div>`,
        actions(next ? edit(id, { preview: next }, next === "ready" ? "Finish the work" : "Get it working", true) : "", edit(id, { preview: null, ...(lot.floors ? {} : { previewable: true }) }, "Take it down")),
      ].join(""),
    );
  }
  if (pick.part === "crane-slot") return card([`<div class="unit-title">Room for a crane</div>`, `<div class="muted">At the back of ${esc(i.name)}'s lot.</div>`, actions(edit(id, { preview: "starting", previewable: null }, "Put up a crane", true))].join(""));
  if (pick.part === "heliport") {
    return card(
      [
        `<div class="unit-title">Heliport</div>`,
        `<div class="muted">On the roof of ${esc(i.name)}. ${pick.helicopter ? "Its helicopter's ready to go." : "Nothing on it."}</div>`,
        actions(pick.helicopter ? "" : edit(id, { helicopter: true }, "Land a helicopter", true)),
      ].join(""),
    );
  }
  if (pick.part === "heliport-slot") return card([`<div class="unit-title">Room for a heliport</div>`, `<div class="muted">On the roof of ${esc(i.name)}.</div>`, actions(edit(id, { heliport: true }, "Build a heliport", true))].join(""));

  const floor = /^floor-(\d+)$/.exec(pick.part);
  if (lot.floors) {
    const n = floor ? Number(floor[1]) : null;
    const more = edit(id, { floors: lot.floors + 1 }, "Add a floor");
    const fewer = lot.floors > 2 ? edit(id, { floors: lot.floors - 1, reviewers: lot.reviewers?.slice(0, lot.floors - 1) || null, approved: lot.approved?.filter((f) => f < lot.floors) || null }, "Remove the top floor") : "";
    if (n) {
      const tenant = i.tenants?.[n - 1] || "Empty";
      return card(
        [
          `<div class="uc-top"><span class="muted">${n === 1 ? "Lobby" : `Floor ${n} of ${lot.floors}`}</span></div>`,
          `<div class="unit-title">${esc(n === 1 ? i.name : tenant)}</div>`,
          `<div class="muted">${esc(address(i))}${lot.reviewers?.[n - 1] ? ` · ${lot.reviewers[n - 1] === 1 ? "someone's" : `${lot.reviewers[n - 1]} people are`} out on the balcony` : ""}</div>`,
          actions(more, fewer),
        ].join(""),
      );
    }
    return card(
      [
        `<div class="unit-title">${esc(i.name)}</div>`,
        `<div class="muted">${esc(address(i))} · ${lot.floors} floors${lot.helicopter ? " · a helicopter on the roof" : ""}</div>`,
        actions(more, fewer),
      ].join(""),
    );
  }
  // A house: being built, or finished.
  const stage = { foundation: ["Foundation", "ci-pending"], framing: ["Being framed", "ci-pending"] }[lot.stage];
  return card(
    [
      stage ? `<div class="uc-top">${chip(stage[0], stage[1])}</div>` : "",
      `<div class="unit-title">${esc(i.name)}</div>`,
      `<div class="muted">${esc(address(i))}</div>`,
      chips(lot.garage ? chip(lot.open ? "Garage door up" : "Garage") : "", lot.reviewers ? chip(lot.reviewers === 1 ? "Someone in the yard" : `${lot.reviewers} people in the yard`) : "", lot.car ? `<span class="chip mono">${esc(lot.car)}</span>` : ""),
      stage ? `<div class="muted">${esc(lot.label || "")}</div>` : `<div class="muted">Drag it to another lot in its neighborhood to move it.</div>`,
      actions(
        lot.stage === "foundation" ? edit(id, { stage: "framing" }, "Frame it", true) : "",
        lot.stage === "framing" ? edit(id, { stage: "complete", label: i.kind === "shop" ? i.name : null, preview: null, previewable: true }, "Finish it", true) : "",
        lot.stage === "complete" && !lot.garage ? edit(id, { garage: true }, "Build a garage") : "",
      ),
    ].join(""),
  );
}

function renderCard() {
  const el = $("#city-card");
  const pick = picked;
  const bar = !pick ? "" : pick.part === "car" || pick.part === "convertible" || pick.farm ? DRIVE_BAR : pick.part === "boat" ? SAIL_BAR : pick.helicopter ? FLY_BAR : "";
  const markup = pick ? cardHtml(pick) : "";
  if (!markup) {
    picked = null;
    el.hidden = true;
    el.innerHTML = "";
    city?.pin(null);
    return;
  }
  el.innerHTML = bar + markup;
  el.hidden = false;
  city?.pin(pick, el);
}

document.addEventListener("click", (e) => {
  const go = (verb, missing) => {
    const pick = picked;
    pickThing(null);
    if (city && !city[verb](pick)) toast(missing, true);
  };
  if (e.target.closest("[data-city-drive]")) return go("drive", "That car isn't there any more");
  if (e.target.closest("[data-city-fly]")) return go("fly", "That helicopter isn't there any more");
  if (e.target.closest("[data-city-sail]")) return go("sail", "That boat isn't there any more");
  const ed = e.target.closest("[data-edit]");
  if (ed) {
    const { id, set } = JSON.parse(ed.dataset.edit);
    editLot(id, set);
    return;
  }
  const town = e.target.closest("[data-town]");
  if (town) {
    openMenu = null;
    renderMenus();
    const t = world.info.towns.find((x) => x.id === town.dataset.town);
    if (t) city?.show({ id: t.first, part: "house", ticket: null });
    return;
  }
  const menu = e.target.closest("[data-menu-toggle]");
  if (menu) {
    openMenu = openMenu === menu.dataset.menuToggle ? null : menu.dataset.menuToggle;
    armed = false;
    return renderMenus();
  }
  const time = e.target.closest("[data-time]");
  if (time) {
    store.set("time", time.dataset.time);
    city?.sky.configure(cityTime());
    return renderMenus();
  }
  if (e.target.closest("[data-new-world]")) return newWorld();
  if (e.target.closest("[data-find-open]")) return openFind();
  if (e.target.closest("[data-tidy]")) return tidy();
  // A click anywhere else closes an open menu.
  if (openMenu && !e.target.closest(".menu")) {
    openMenu = null;
    renderMenus();
  }
});

// ---------------------------------------------------------------- menus

// The top bar's: Find, the time of day, the world (a new one), and Put back
// (R). The towns menu is over the City, top left.
let openMenu = null;
let armed = false; // New world's first click: the second makes it

// The time of day, as Rodin's Settings → City has it: your clock's, a day
// of its own going round in a few minutes, or stopped at noon or night.
const TIMES = [
  { value: "clock", label: "Your clock", hint: "It's day in the City when it's day here" },
  { value: "cycle", label: "Its own day", hint: "Day and night go round every 12 minutes" },
  { value: "noon", label: "Always noon", hint: "The sun stays high" },
  { value: "night", label: "Always night", hint: "Street lamps, lit windows and headlights" },
];
function cityTime() {
  const mode = store.get("time", "clock");
  if (mode === "noon") return { mode: "fixed", minutes: 12, hour: 12 };
  if (mode === "night") return { mode: "fixed", minutes: 12, hour: 22 };
  return { mode: mode === "cycle" ? "cycle" : "clock", minutes: 12, hour: 12 };
}

const ICON = {
  caret: `<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  check: `<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="m3.5 8.5 3 3 6-7" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  find: `<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="m10.5 10.5 3 3" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>`,
  sun: `<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><circle cx="8" cy="8" r="3" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M8 1.5v1.5M8 13v1.5M1.5 8H3M13 8h1.5M3.4 3.4l1 1M11.6 11.6l1 1M3.4 12.6l1-1M11.6 4.4l1-1" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>`,
  globe: `<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M2 8h12M8 2c2 2 2 10 0 12M8 2c-2 2-2 10 0 12" fill="none" stroke="currentColor" stroke-width="1.3"/></svg>`,
  tidy: `<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9M13.5 2.5v3h-3" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
};

// Both menus redraw together, as either can close the other.
function renderMenus() {
  renderBar();
  renderTowns();
}
function renderBar() {
  const mode = store.get("time", "clock");
  const item = (attr, label, hint, checked) =>
    `<button class="menu-item" role="menuitemradio" aria-checked="${checked}" ${attr}><span class="menu-check">${checked ? ICON.check : ""}</span><span class="menu-text">${esc(label)}${hint ? `<span class="menu-hint">${esc(hint)}</span>` : ""}</span></button>`;
  $("#menus").innerHTML = [
    `<button class="btn btn-ghost btn-icon" data-find-open title="Find (⌘F)" aria-label="Find">${ICON.find}</button>`,
    `<div class="menu-wrap">
      <button class="btn btn-ghost btn-icon" data-menu-toggle="time" title="Time of day" aria-label="Time of day" aria-haspopup="menu" aria-expanded="${openMenu === "time"}">${ICON.sun}</button>
      ${openMenu === "time" ? `<div class="menu menu-right" role="menu"><div class="menu-label">Time of day</div>${TIMES.map((t) => item(`data-time="${t.value}"`, t.label, t.hint, t.value === mode)).join("")}</div>` : ""}
    </div>`,
    `<div class="menu-wrap">
      <button class="btn btn-ghost btn-icon" data-menu-toggle="world" title="World" aria-label="World" aria-haspopup="menu" aria-expanded="${openMenu === "world"}">${ICON.globe}</button>
      ${
        openMenu === "world"
          ? `<div class="menu menu-right" role="menu"><div class="menu-label">World ${esc(saved.seed)}</div>
              <button class="menu-item" role="menuitem" data-new-world><span class="menu-check"></span><span class="menu-text">${armed ? "Click again to make a new world" : "New world"}<span class="menu-hint">${armed ? "This one, and what you built in it, goes" : "Other towns, other people, other cars"}</span></span></button></div>`
          : ""
      }
    </div>`,
    `<button class="btn btn-ghost btn-icon" data-tidy title="Put everything back (R)" aria-label="Put everything back">${ICON.tidy}</button>`,
  ].join("");
}

// The towns menu: each town, to glide the camera to it.
function renderTowns() {
  const el = $("#city-towns");
  const open = openMenu === "towns";
  el.innerHTML = `<div class="menu-wrap">
      <button class="btn btn-secondary btn-xs city-towns-btn" data-menu-toggle="towns" aria-haspopup="menu" aria-expanded="${open}" title="Go to a town">${world.info.towns.length} towns${ICON.caret}</button>
      ${open ? `<div class="menu" role="menu"><div class="menu-label">Go to</div>${world.info.towns.map((t, i) => `<button class="menu-item" role="menuitem" data-town="${esc(t.id)}"><span class="menu-check"></span><span class="menu-text">${esc(t.name)}${i === 0 ? `<span class="menu-hint">yours, with your convertible at the station</span>` : ""}</span></button>`).join("")}</div>` : ""}
    </div>`;
}

// A new world: a second click makes it (it throws away this one and what
// you built in it). Where the towns' houses sit (city/layout.js's) goes too.
function newWorld() {
  if (!armed) {
    armed = true;
    renderMenus();
    setTimeout(() => {
      if (!armed) return;
      armed = false;
      renderMenus();
    }, 4000);
    return;
  }
  try {
    localStorage.removeItem("isocity.world");
    localStorage.removeItem("rodin.cityLayout");
  } catch {
    // Nothing kept anyway.
  }
  location.reload();
}

// Parks what you drive, and puts back all it knocked about (fences, horses,
// corn, wrecked cars).
function tidy() {
  city?.tidy();
  toast("Everything's back where it was");
}

// ---------------------------------------------------------------- find

// Find (⌘F): a bar at the top. It looks through what every card says (the
// houses, shops and buildings, their floors, the cars and their plates) in
// every town; stepping to a match opens its card and glides there.
const findState = { targets: null, matches: [], i: 0 };
const plainText = (markup) => {
  const tpl = document.createElement("template");
  tpl.innerHTML = markup;
  return tpl.content.textContent.replace(/\s+/g, " ").toLowerCase();
};
function findTargets() {
  if (findState.targets) return findState.targets;
  const out = [];
  const add = (pick, extra = "") => out.push({ pick, text: `${plainText(cardHtml(pick))} ${extra.toLowerCase()}` });
  for (const c of model().cities) {
    const town = world.info.towns.find((t) => t.id === c.id)?.name || "";
    for (const n of c.neighborhoods)
      for (const l of n.lots) {
        add({ id: l.id, part: l.floors ? "building" : "house", ticket: null }, town);
        for (let f = 2; f <= (l.floors || 0); f++) add({ id: l.id, part: `floor-${f}`, ticket: null }, town);
        if (l.car) add({ id: l.id, part: "car", ticket: l.car }, town);
      }
    for (const s of c.station.sections) for (const t of s.cars) add({ id: null, part: "car", ticket: t, city: c.id }, town);
  }
  return (findState.targets = out);
}
function openFind() {
  const bar = $("#city-find");
  bar.hidden = false;
  const input = bar.querySelector("[data-city-find]");
  input.focus();
  input.select();
  if (input.value.trim()) runFind(input.value, false);
}
function runFind(q, go = true) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  findState.matches = words.length ? findTargets().filter((t) => words.every((w) => t.text.includes(w))) : [];
  findState.i = 0;
  if (go && findState.matches.length) stepFind(0);
  else renderFindCount();
}
function stepFind(d) {
  const n = findState.matches.length;
  if (!n) return;
  findState.i = (((findState.i + d) % n) + n) % n;
  const { pick } = findState.matches[findState.i];
  pickThing({ ...pick });
  city?.show(pick);
  renderFindCount();
}
function renderFindCount() {
  const bar = $("#city-find");
  const q = bar.querySelector("[data-city-find]").value.trim();
  const n = findState.matches.length;
  bar.querySelector("[data-city-find-count]").textContent = !q ? "" : n ? `${findState.i + 1} of ${n}` : "No matches";
  for (const b of bar.querySelectorAll("[data-city-find-step]")) b.disabled = !n;
}
$("#city-find").addEventListener("input", (e) => runFind(e.target.value));
$("#city-find").addEventListener("keydown", (e) => {
  if (e.key === "Enter" || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "g")) {
    e.preventDefault();
    stepFind(e.shiftKey ? -1 : 1);
  } else if (e.key === "Escape") {
    // Closes the bar; the card stays, for Esc again to close.
    e.preventDefault();
    e.stopPropagation();
    $("#city-find").hidden = true;
  }
});
$("#city-find").addEventListener("click", (e) => {
  const step = e.target.closest("[data-city-find-step]");
  if (step) stepFind(Number(step.dataset.cityFindStep));
  else if (e.target.closest("[data-city-find-close]")) $("#city-find").hidden = true;
});

// ---------------------------------------------------------------- keys

document.addEventListener("keydown", (e) => {
  if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "f") return e.preventDefault(), openFind();
  if (e.key === "Escape" && openMenu) {
    openMenu = null;
    return renderMenus();
  }
  if (e.key === "Escape" && picked) return pickThing(null);
  if (e.target.closest?.("input,textarea") || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === "r") tidy();
});

renderMenus();
$("#summary").textContent = worldSummary(model());
