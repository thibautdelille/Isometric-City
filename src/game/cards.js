// Content and actions for the card that opens when you click a building with
// the Select tool. Add a field or an action below and it shows up on the card.
//
// Each card function receives a context:
//   x, z          tile coordinates of the lot
//   lot           the lot's THREE.Group; lot.userData holds { plan, stage, facing }
//   plan          { wallColor, roofColor, hasGarage }
//   stage         'foundation' | 'framing' | 'complete'
//   city          the City: bulldoze(x, z), constructionProgress(x, z), ...
//   select(part)  switch the card to another part of the same lot: 'house' or 'garage'
//   refresh()     re-render the card (after an action changes what it shows)
//   close()       close the card
//
// and returns:
//   title, subtitle  strings
//   fields   [{ label, value }]  value is a string, or a function returning one
//                                 (functions are re-read every frame, for live values)
//   actions  [{ label, onClick(ctx), variant }]  variant: 'primary' | 'danger' (optional)

const STAGE_LABELS = { foundation: 'Foundation', framing: 'Framing', complete: 'Complete' };
const STREET_SIDES = ['South', 'East', 'North', 'West']; // by facing: +Z, +X, -Z, -X

/** "Complete", or "Framing · 62%" while under construction. */
function status(ctx) {
  return () => {
    const stage = ctx.lot.userData.stage;
    if (stage === 'complete') return STAGE_LABELS.complete;
    const percent = Math.round(ctx.city.constructionProgress(ctx.x, ctx.z) * 100);
    return `${STAGE_LABELS[stage]} · ${percent}%`;
  };
}

export const CARDS = {
  house: (ctx) => ({
    title: 'House',
    subtitle: `Lot ${ctx.x}, ${ctx.z}`,
    fields: [
      { label: 'Status', value: status(ctx) },
      { label: 'Faces', value: () => STREET_SIDES[ctx.lot.userData.facing] },
      { label: 'Garage', value: ctx.plan.hasGarage ? 'Yes' : 'No' },
    ],
    actions: [
      ctx.plan.hasGarage && { label: 'View garage', onClick: () => ctx.select('garage') },
      { label: 'Bulldoze', variant: 'danger', onClick: () => ctx.city.bulldoze(ctx.x, ctx.z) },
    ],
  }),

  garage: (ctx) => ({
    title: 'Garage',
    subtitle: `Lot ${ctx.x}, ${ctx.z}`,
    fields: [
      { label: 'Status', value: status(ctx) },
    ],
    actions: [
      { label: 'View house', onClick: () => ctx.select('house') },
    ],
  }),
};
