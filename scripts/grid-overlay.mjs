// grid-overlay.mjs - draws the grid for the current zoom tier on flagged "world" scenes.
// NOTE: written against the v14 docs, not yet run inside Foundry.
import { MODULE_ID } from "./const.mjs";
import {
  TIERS, chooseTierByView, tierScale, hexCenter, hexCorners, pointToHex, visibleHexRange,
  squareLines, squareCell, columnLabel,
} from "./grid-math.mjs";

const STYLE = {
  world: { color: 0xffffff, alpha: 0.55, width: 2 },
  region: { color: 0xffffff, alpha: 0.4, width: 1.5 },
  local: { color: 0xffffff, alpha: 0.3, width: 1 },
};
const MAX_CELLS = 12000; // safety cap on hexes drawn per frame

/** Tiers with the native tier's size taken from the scene's own grid. */
const runtimeTiers = () => TIERS.map((t) => (t.native ? { ...t, miles: canvas.grid.distance } : t));

export class GridOverlay {
  /** @type {GridOverlay|null} */
  static current = null;

  static attach() {
    GridOverlay.teardown();
    if (!canvas.scene?.getFlag(MODULE_ID, "world")) return null;
    const o = new GridOverlay();
    GridOverlay.current = o;
    o.attach();
    return o;
  }

  static teardown() {
    GridOverlay.current?.destroy();
    GridOverlay.current = null;
  }

  constructor() {
    this.g = new PIXI.Graphics();
    this.g.eventMode = "none";
    this.tier = null;
    this.destroyed = false;
    this._raf = null;
  }

  attach() {
    const g = this.g;
    // Same pattern as the tiled-map layer: above the background, below tokens.
    g.elevation = 0;
    g.sortLayer = 200;   // above map art (100), below fog (650) and tokens (700)
    g.sort = 0;
    g.zIndex = 0;
    canvas.primary.addChild(g);
    this.update();
  }

  destroy() {
    this.destroyed = true;
    if (this._raf) cancelAnimationFrame(this._raf);
    this.g.destroy();
  }

  get pxPerMile() { return canvas.grid.size / canvas.grid.distance; }

  /** The tier for the current zoom (how many miles fit top to bottom). */
  currentTier() {
    const visibleMiles = canvas.screenDimensions[1] / canvas.stage.scale.x / this.pxPerMile;
    return chooseTierByView(runtimeTiers(), visibleMiles);
  }

  update() {
    if (this.destroyed || this._raf) return;
    this._raf = requestAnimationFrame(() => {
      this._raf = null;
      if (!this.destroyed) this._draw();
    });
  }

  _draw() {
    const d = canvas.dimensions;
    const zoom = canvas.stage.scale.x;
    const ppm = this.pxPerMile;
    const tier = this.currentTier();
    if (tier.id !== this.tier?.id) {
      this.tier = tier;
      Hooks.callAll(`${MODULE_ID}.tierChanged`, tier);
    }

    const [sw, sh] = canvas.screenDimensions;
    const cx = canvas.stage.pivot.x, cy = canvas.stage.pivot.y;
    const hw = sw / 2 / zoom, hh = sh / 2 / zoom;
    const rect = {
      x0: Math.max(cx - hw, d.sceneX), x1: Math.min(cx + hw, d.sceneX + d.sceneWidth),
      y0: Math.max(cy - hh, d.sceneY), y1: Math.min(cy + hh, d.sceneY + d.sceneHeight),
    };

    const g = this.g;
    g.clear();
    if (rect.x1 <= rect.x0 || rect.y1 <= rect.y0) return;
    const st = STYLE[tier.id] ?? STYLE.local;
    g.lineStyle({ width: st.width / zoom, color: st.color, alpha: st.alpha });

    if (tier.kind === "square") this._drawSquares(rect, tier.miles * ppm, d);
    else if (tier.native) this._drawNative(rect, tier.miles * ppm, d);
    else this._drawHexes(rect, tier.miles * ppm, d);
  }

  _drawSquares(rect, size, d) {
    const { xs, ys } = squareLines(rect, size, d.sceneX, d.sceneY);
    for (const x of xs) { this.g.moveTo(x, rect.y0); this.g.lineTo(x, rect.y1); }
    for (const y of ys) { this.g.moveTo(rect.x0, y); this.g.lineTo(rect.x1, y); }
  }

  /** Flat-top hexes from our own math (used for the 1-mile tier). */
  _drawHexes(rect, size, d) {
    const r = visibleHexRange(rect, size, d.sceneX, d.sceneY);
    if ((r.c1 - r.c0 + 1) * (r.r1 - r.r0 + 1) > MAX_CELLS) return;
    for (let col = r.c0; col <= r.c1; col++) {
      for (let row = r.r0; row <= r.r1; row++) {
        const c = hexCenter(col, row, size, d.sceneX, d.sceneY);
        this._poly(hexCorners(c.x, c.y, size));
      }
    }
  }

  /** The scene's own grid, so it matches exactly where tokens snap. */
  _drawNative(rect, size, d) {
    const grid = canvas.grid;
    if (typeof grid.getOffsetRange !== "function" || typeof grid.getVertices !== "function") {
      console.warn(`${MODULE_ID} | grid.getOffsetRange/getVertices missing; drawing region hexes from our own math.`);
      return this._drawHexes(rect, size, d);
    }
    const bounds = new PIXI.Rectangle(rect.x0, rect.y0, rect.x1 - rect.x0, rect.y1 - rect.y0);
    const [i0, j0, i1, j1] = grid.getOffsetRange(bounds);
    if ((i1 - i0 + 1) * (j1 - j0 + 1) > MAX_CELLS) return;
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) this._poly(grid.getVertices({ i, j }));
  }

  _poly(pts) {
    const g = this.g;
    g.moveTo(pts[0].x, pts[0].y);
    for (let k = 1; k < pts.length; k++) g.lineTo(pts[k].x, pts[k].y);
    g.lineTo(pts[0].x, pts[0].y);
  }

  /** Describe the grid cell under a canvas point, for the HUD. */
  describe(point) {
    const d = canvas.dimensions;
    const tier = this.currentTier();
    const ppm = this.pxPerMile;
    const size = tier.miles * ppm;
    let cell;
    if (tier.kind === "square") {
      const c = squareCell(point.x, point.y, size, d.sceneX, d.sceneY);
      cell = `Square ${columnLabel(c.col)}${c.row + 1}`;
    } else if (tier.native) {
      const o = canvas.grid.getOffset(point);
      cell = `Hex ${o.j}, ${o.i}`;
    } else {
      const c = pointToHex(point.x, point.y, size, d.sceneX, d.sceneY);
      cell = `Hex ${c.col}, ${c.row}`;
    }
    const east = Math.round((point.x - d.sceneX) / ppm), south = Math.round((point.y - d.sceneY) / ppm);
    return { tier, scale: tierScale(tier), text: `${cell} \u2022 ${east} mi E, ${south} mi S` };
  }
}
