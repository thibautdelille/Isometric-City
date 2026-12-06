// Random town names: a first part and an ending, e.g. "Maplebrook", "Stonebury".

const STARTS = ['Maple', 'Oak', 'Cedar', 'Willow', 'River', 'Stone', 'Clear', 'Fair', 'Green', 'Silver', 'Pine', 'Elm', 'Ash', 'Brook', 'Red', 'Wolf'];
const ENDS = ['ton', 'field', 'wood', 'brook', 'ville', 'ford', 'dale', 'bury', 'port', 'haven', 'ridge', 'mouth', 'stead', 'water'];

export function randomTownName(rng = Math.random) {
  const start = STARTS[Math.floor(rng() * STARTS.length)];
  let end = ENDS[Math.floor(rng() * ENDS.length)];
  // Avoid doubled sounds like "Brookbrook".
  if (start.toLowerCase().endsWith(end) || end.startsWith(start.toLowerCase())) end = 'ton';
  return start + end;
}
