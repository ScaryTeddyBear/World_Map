// token-scale.mjs - tokens are one 1 mile hex in the data. Zoomed out past the Local tier's widest view
// (20 hexes top to bottom) they stop shrinking on screen and keep that size.
// Visual only, per person, scaled around the token's center. NOTE: not yet run inside Foundry.
import { GridOverlay } from "./grid-overlay.mjs";
import { tokenFactor } from "./grid-math.mjs";

const STATE = Symbol("blank-world-token-scale");

function factor() {
  if (!GridOverlay.current) return 1;
  return tokenFactor(canvas.stage.scale.x, canvas.grid.size, canvas.screenDimensions[1]);
}

/** Scale one token's picture. Safe to call on every refresh: it notices if Foundry reset the scale. */
export function applyTokenScale(token) {
  const mesh = token.mesh;
  if (!mesh?.scale) return;
  const st = token[STATE];
  const untouched = st && Math.abs(mesh.scale.x - st.ax) < 1e-9 && Math.abs(mesh.scale.y - st.ay) < 1e-9;
  const base = untouched ? st.base : { x: mesh.scale.x, y: mesh.scale.y };
  const f = factor();
  const ax = base.x * f, ay = base.y * f;
  mesh.scale.set(ax, ay);

  // Make the enlarged picture clickable: grow the click area around the token's center too.
  let hit = st?.hit ?? null, orig = st?.orig ?? null;
  try {
    if (f > 1.5) {
      if (token.hitArea !== hit) orig = token.hitArea;
      const w = token.w * f, h = token.h * f;
      hit = new PIXI.Rectangle(token.w / 2 - w / 2, token.h / 2 - h / 2, w, h);
      token.hitArea = hit;
    } else if (hit && token.hitArea === hit) {
      token.hitArea = orig ?? token.hitArea;
      hit = null;
    }
  } catch { /* hit area is optional polish */ }
  token[STATE] = { base, ax, ay, hit, orig };
}

export function rescaleAllTokens() {
  for (const t of canvas.tokens?.placeables ?? []) applyTokenScale(t);
}
