// zoom-limit.mjs - the deepest zoom shows 3.5 local (1 mile) hexes top to bottom, whatever the screen height.
// NOTE: written against the v14 docs, not yet run inside Foundry.
import { MODULE_ID } from "./const.mjs";
import { TIERS, maxZoomFor } from "./grid-math.mjs";

export function applyZoomLimit() {
  if (!canvas?.ready || !canvas.scene?.getFlag(MODULE_ID, "world")) return;
  const ppm = canvas.grid.size / canvas.grid.distance;
  const max = maxZoomFor(TIERS, canvas.screenDimensions[1], ppm);
  if (!(max > 0)) return;
  CONFIG.Canvas.maxZoom = max;
  try { canvas.dimensions.scale.max = max; } catch { /* read-only on some versions */ }
  console.log(`${MODULE_ID} | max zoom ${max.toFixed(2)} (3.5 local hexes top to bottom)`);
}
