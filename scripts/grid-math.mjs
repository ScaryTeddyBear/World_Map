// grid-math.mjs - pure geometry (no Foundry/PIXI). Flat-top hexes, "odd-q" offset layout.
export const SQRT3 = Math.sqrt(3);
const n0 = (v) => (v === 0 ? 0 : v); // avoid -0

/**
 * Zoom tiers, coarse to fine. `maxCells` is how many of that tier's cells fit on screen top to bottom
 * at its maximum zoom-in; zooming past that hands over to the next finer tier (the last tier is the
 * zoom limit). Tactical (5 ft squares) is a separate scene, so it is not a tier here.
 * The "native" tier is the scene's own grid (1 mile hexes), the one tokens snap to.
 */
/** The Local tier's widest view: this many 1 mile hexes fit top to bottom (also the token's smallest size on screen). */
export const LOCAL_WIDEST_CELLS = 20;

export const TIERS = [
  { id: "world", label: "World", kind: "square", miles: 200, maxCells: 1 },
  // the Region tier hands over to Local at 20 local hexes = 2 region hexes top to bottom
  { id: "region", label: "Region", kind: "hex", miles: 10, maxCells: LOCAL_WIDEST_CELLS / 10 },
  { id: "local", label: "Local", kind: "hex", miles: 1, maxCells: 3.5, native: true },
];

/** The tier for a view that is `visibleMiles` tall (screen height in miles). */
export function chooseTierByView(tiers, visibleMiles) {
  for (let i = 0; i < tiers.length - 1; i++) {
    if (visibleMiles >= tiers[i].miles * tiers[i].maxCells) return tiers[i];
  }
  return tiers[tiers.length - 1];
}

/**
 * Miles top to bottom to show when jumping to a tier: just inside its widest view (the coarser tier's
 * deepest zoom, shrunk 5% so the coarser tier has let go). null = the World tier (fit the whole scene).
 */
export function tierEntryMiles(tiers, id) {
  const i = tiers.findIndex((t) => t.id === id);
  if (i <= 0) return null;
  return tiers[i - 1].miles * tiers[i - 1].maxCells * 0.95;
}

/**
 * How much bigger than its real size to draw a token. The token is never drawn smaller on screen than one
 * hex at the Local tier's widest view (screen height / 20); zoomed out further it keeps that size.
 * Never below 1 (zoomed in past that, it is just its real size).
 */
export function tokenFactor(zoom, hexPx, screenHeightPx, cells = LOCAL_WIDEST_CELLS) {
  const minScreenPx = screenHeightPx / cells;
  return Math.max(1, minScreenPx / (zoom * hexPx));
}

/** Largest zoom: the last tier's `maxCells` cells fill the screen height. */
export function maxZoomFor(tiers, screenHeightPx, pxPerMile) {
  const last = tiers[tiers.length - 1];
  return screenHeightPx / (last.miles * last.maxCells * pxPerMile);
}

export const tierScale = (t) => `${t.miles} mi per ${t.kind === "hex" ? "hex" : "square"}`;

/** Center of hex (col,row). `size` = flat-to-flat width = distance between neighboring centers. */
export function hexCenter(col, row, size, ox = 0, oy = 0) {
  const R = size / SQRT3;
  return { x: ox + R + col * 1.5 * R, y: oy + size / 2 + row * size + (col & 1) * size / 2 };
}

export function hexCorners(cx, cy, size) {
  const R = size / SQRT3;
  return Array.from({ length: 6 }, (_, k) => {
    const a = (Math.PI / 3) * k;
    return { x: cx + R * Math.cos(a), y: cy + R * Math.sin(a) };
  });
}

/** Which hex contains point (x,y). */
export function pointToHex(x, y, size, ox = 0, oy = 0) {
  const R = size / SQRT3;
  const c0 = hexCenter(0, 0, size, ox, oy);
  const px = x - c0.x, py = y - c0.y;
  const q = (2 / 3 * px) / R;
  const r = (-1 / 3 * px + SQRT3 / 3 * py) / R;
  let rq = Math.round(q), rr = Math.round(r);
  const rs = Math.round(-q - r);
  const dq = Math.abs(rq - q), dr = Math.abs(rr - r), ds = Math.abs(rs - (-q - r));
  if (dq > dr && dq > ds) rq = -rr - rs;
  else if (dr > ds) rr = -rq - rs;
  return { col: n0(rq), row: n0(rr + (rq - (rq & 1)) / 2) };
}

/** Inclusive col/row range that covers every hex touching rect {x0,y0,x1,y1}. */
export function visibleHexRange(rect, size, ox = 0, oy = 0) {
  const R = size / SQRT3;
  return {
    c0: Math.floor((rect.x0 - ox - R) / (1.5 * R)) - 1,
    c1: Math.ceil((rect.x1 - ox - R) / (1.5 * R)) + 1,
    r0: Math.floor((rect.y0 - oy - size / 2) / size) - 1,
    r1: Math.ceil((rect.y1 - oy - size / 2) / size) + 1,
  };
}

/** x and y positions of square-grid lines inside rect. */
export function squareLines(rect, size, ox = 0, oy = 0) {
  const xs = [], ys = [];
  for (let k = Math.ceil((rect.x0 - ox) / size); ox + k * size <= rect.x1; k++) xs.push(ox + k * size);
  for (let k = Math.ceil((rect.y0 - oy) / size); oy + k * size <= rect.y1; k++) ys.push(oy + k * size);
  return { xs, ys };
}

export function squareCell(x, y, size, ox = 0, oy = 0) {
  return { col: n0(Math.floor((x - ox) / size)), row: n0(Math.floor((y - oy) / size)) };
}

/** 0 -> A, 25 -> Z, 26 -> AA ... */
export function columnLabel(n) {
  n = Math.floor(n);
  if (!(n >= 0)) return "?";
  let s = "";
  do { s = String.fromCharCode(65 + (n % 26)) + s; n = Math.floor(n / 26) - 1; } while (n >= 0);
  return s;
}
