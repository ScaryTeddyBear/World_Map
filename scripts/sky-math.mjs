// sky-math.mjs - pure code: how dark it is at a given hour, and how much the moon lifts it.
const smooth = (t) => t * t * (3 - 2 * t);

/** 0 = full daylight, 1 = full night. Dawn 5-9, dusk 17-21 (24 hour clock). */
export function sunDarkness(hour) {
  const h = ((hour % 24) + 24) % 24;
  if (h < 5 || h >= 21) return 1;
  if (h < 9) return 1 - smooth((h - 5) / 4);
  if (h < 17) return 0;
  return smooth((h - 17) / 4);
}

/**
 * @param {number|number[]} phases  Lit fraction of each moon: 0 = new, 1 = full.
 * @param {number} fullMoon         How much a full moon lifts the night (0 to 1).
 */
export function darknessAt(hour, phases, fullMoon) {
  const lit = [phases].flat().map(Number).filter(Number.isFinite);
  const moon = Math.min(1, Math.max(0, ...lit, 0));
  return sunDarkness(hour) * (1 - moon * fullMoon);
}
