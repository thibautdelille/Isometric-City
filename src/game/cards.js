// Content and actions for the card that opens when you click a building with
// the Select tool. Add a field or an action below and it shows up on the card.
// There is one card per clickable part of a lot: 'house', 'garage',
// 'garage-slot' (the empty spot next to a house that has no garage) and 'car';
// one for a building, 'building' (its plan is { floors, wallColor, trimColor,
// balconies: [floor numbers] }),
// and one shared by each of its floors, 'floor';
// and one for a train station, 'station' (its lot is the station, with
// userData { name, facing }, and it has no plan).
//
// Each card function receives a context:
//   x, z          tile coordinates of the lot
//   lot           the lot's THREE.Group; lot.userData holds { plan, stage, garageStage, facing }
//   plan          { wallColor, roofColor, hasGarage, garageWithHouse, car: { type, color } }
//   stage         the house's stage: 'foundation' | 'framing' | 'complete'
//   garageStage   the garage's stage, or null without a garage
//   part          which part was clicked: 'house' | 'garage' | 'garage-slot' | 'car' | 'station' |
//                 'parked-car-<n>' (a car in a station's parking lot, shown with the 'parked-car' card) |
//                 'building' | 'floor-<n>' (a building's floor, 1 is the lobby, shown with the 'floor' card)
//   group         the clicked part's THREE.Group (a parked car's has userData.car = { type, color },
//                 a floor's has userData.floor = its number)
//   city          the City: bulldoze(x, z), buildGarage(x, z), constructionProgress(x, z, part), ...
//   select(part)  switch the card to another part of the same lot
//   drive(spec)   drive the clicked car ({ type, color }) around the map (see Driving)
//   refresh()     re-render the card (after an action changes what it shows)
//   close()       close the card
//
// and returns:
//   title, subtitle  strings
//   fields   [{ label, value }]  value is a string, or a function returning one
//                                 (functions are re-read every frame, for live values)
//   actions  [{ label, onClick(ctx), variant }]  variant: 'primary' | 'danger' (optional)
//
// The card is rebuilt whenever the lot changes (a construction stage ends, a
// garage is added), so ctx always describes the lot as it is now.

import { CAR_COLOR_NAMES, CAR_LABELS } from '../assets/car.js';
import { hasBalcony } from '../assets/building.js';

const STAGE_LABELS = { foundation: 'Foundation', framing: 'Framing', complete: 'Complete' };
const STREET_SIDES = ['South', 'East', 'North', 'West']; // by facing: +Z, +X, -Z, -X

/** Live status of the house or garage: "Complete", or "Framing · 62%" while being built. */
function status(ctx, part) {
  return () => {
    const stage = part === 'garage' ? ctx.lot.userData.garageStage : ctx.lot.userData.stage;
    if (stage === 'complete') return STAGE_LABELS.complete;
    const percent = Math.round(ctx.city.constructionProgress(ctx.x, ctx.z, part) * 100);
    return `${STAGE_LABELS[stage]} · ${percent}%`;
  };
}

/** Adds a garage and switches the card to it, so you can watch it being built. */
function buildGarage(ctx) {
  if (ctx.city.buildGarage(ctx.x, ctx.z)) ctx.select('garage');
}

export const CARDS = {
  house: (ctx) => ({
    title: 'House',
    subtitle: `Lot ${ctx.x}, ${ctx.z}`,
    fields: [
      { label: 'Status', value: status(ctx, 'house') },
      { label: 'Faces', value: () => STREET_SIDES[ctx.lot.userData.facing] },
      { label: 'Garage', value: ctx.plan.hasGarage ? 'Yes' : 'No' },
      ctx.plan.car && { label: 'Car', value: CAR_LABELS[ctx.plan.car.type] },
    ],
    actions: [
      ctx.plan.hasGarage
        ? { label: 'View garage', onClick: () => ctx.select('garage') }
        : { label: 'Build garage', variant: 'primary', onClick: () => buildGarage(ctx) },
      { label: 'Bulldoze', variant: 'danger', onClick: () => ctx.city.bulldoze(ctx.x, ctx.z) },
    ],
  }),

  garage: (ctx) => ({
    title: 'Garage',
    subtitle: `Lot ${ctx.x}, ${ctx.z}`,
    fields: [
      { label: 'Status', value: status(ctx, 'garage') },
      ctx.plan.car && { label: 'Car', value: CAR_LABELS[ctx.plan.car.type] },
    ],
    actions: [
      { label: 'View house', onClick: () => ctx.select('house') },
    ],
  }),

  car: (ctx) => ({
    title: CAR_LABELS[ctx.plan.car.type],
    subtitle: `Lot ${ctx.x}, ${ctx.z}`,
    fields: [
      { label: 'Color', value: CAR_COLOR_NAMES[ctx.plan.car.color] ?? 'Custom' },
      // The street car is the one kept in userData.streetCar; see house.js.
      { label: 'Parked', value: ctx.lot.userData.streetCar ? 'On the street' : 'In the driveway' },
    ],
    actions: [
      { label: 'Drive', variant: 'primary', onClick: () => ctx.drive(ctx.plan.car) },
      { label: 'View house', onClick: () => ctx.select('house') },
      ctx.plan.hasGarage && { label: 'View garage', onClick: () => ctx.select('garage') },
    ],
  }),

  building: (ctx) => ({
    title: `${ctx.plan.floors}-floor building`,
    subtitle: `Lot ${ctx.x}, ${ctx.z}`,
    fields: [
      { label: 'Floors', value: String(ctx.plan.floors) },
      { label: 'Balconies', value: String(ctx.plan.balconies?.length ?? 0) },
      { label: 'Faces', value: () => STREET_SIDES[ctx.lot.userData.facing] },
    ],
    actions: [
      { label: 'Add floor', variant: 'primary', onClick: () => ctx.city.setBuildingFloors(ctx.x, ctx.z, ctx.plan.floors + 1) },
      ctx.plan.floors > 1 && { label: 'Remove floor', onClick: () => ctx.city.setBuildingFloors(ctx.x, ctx.z, ctx.plan.floors - 1) },
      {
        label: 'Set floors…',
        onClick: () => {
          const answer = window.prompt('Number of floors', String(ctx.plan.floors));
          if (answer) ctx.city.setBuildingFloors(ctx.x, ctx.z, Number(answer));
        },
      },
      { label: 'Bulldoze', variant: 'danger', onClick: () => ctx.city.bulldoze(ctx.x, ctx.z) },
    ],
  }),

  floor: (ctx) => {
    const n = ctx.group.userData.floor;
    const { floors } = ctx.plan;
    const balcony = hasBalcony(ctx.plan, n);
    // After a change, keep a floor selected: `select` is the floor's new number.
    const change = (done, select) => { if (done) ctx.select(`floor-${select}`); };
    return {
      title: n === 1 ? 'Lobby' : `Floor ${n}`,
      subtitle: `${floors}-floor building · Lot ${ctx.x}, ${ctx.z}`,
      fields: [
        { label: 'Floor', value: `${n} of ${floors}` },
        { label: 'Level', value: n === 1 ? 'Ground floor' : n === floors ? 'Top floor' : 'Upper floor' },
        n > 1 && { label: 'Balcony', value: balcony ? 'Yes' : 'No' },
      ],
      actions: [
        n > 1 && {
          label: balcony ? 'Remove balcony' : 'Add balcony',
          variant: balcony ? undefined : 'primary',
          onClick: () => change(ctx.city.setBalcony(ctx.x, ctx.z, n, !balcony), n),
        },
        { label: 'Add floor above', onClick: () => change(ctx.city.insertBuildingFloor(ctx.x, ctx.z, n + 1), n + 1) },
        // The floors above move down one: the one now at this number stays
        // selected (the one below, for the top floor).
        n > 1 && {
          label: 'Remove this floor',
          onClick: () => change(ctx.city.removeBuildingFloor(ctx.x, ctx.z, n), Math.min(n, floors - 1)),
        },
        { label: 'View building', onClick: () => ctx.select('building') },
      ],
    };
  },

  station: (ctx) => ({
    title: `${ctx.lot.userData.name} Station`,
    subtitle: 'Train station',
    fields: [
      { label: 'Town', value: ctx.lot.userData.name },
      { label: 'Platforms', value: '1' },
    ],
    actions: [
      {
        label: 'Rename town',
        variant: 'primary',
        onClick: () => {
          const name = window.prompt('Town name', ctx.city.townName);
          if (name) ctx.city.renameTown(name);
        },
      },
      { label: 'Bulldoze', variant: 'danger', onClick: () => ctx.city.bulldoze(ctx.x, ctx.z) },
    ],
  }),

  'parked-car': (ctx) => ({
    title: CAR_LABELS[ctx.group.userData.car.type],
    subtitle: `${ctx.lot.userData.name} Station`,
    fields: [
      { label: 'Color', value: CAR_COLOR_NAMES[ctx.group.userData.car.color] ?? 'Custom' },
      { label: 'Parked', value: 'Station parking lot' },
    ],
    actions: [
      { label: 'Drive', variant: 'primary', onClick: () => ctx.drive(ctx.group.userData.car) },
      { label: 'View station', onClick: () => ctx.select('station') },
    ],
  }),

  'garage-slot': (ctx) => ({
    title: 'Garage spot',
    subtitle: `Lot ${ctx.x}, ${ctx.z}`,
    fields: [
      { label: 'Garage', value: 'Not built' },
    ],
    actions: [
      { label: 'Build garage', variant: 'primary', onClick: () => buildGarage(ctx) },
      { label: 'View house', onClick: () => ctx.select('house') },
    ],
  }),
};
