// art.mjs - import a PNG (100 px per mile), place it on a world square and show it as tiles.
// NOTE: written against the v14 docs, not yet run inside Foundry.
import { MODULE_ID } from "./const.mjs";
import { PX_PER_MILE } from "./world.mjs";
import { zoomToTier } from "./nav.mjs";
import { TILE, SQUARE_MILES, PX_PER_MILE_ART, ANCHORS, placeOnSquare, pngHeader, readPngRows, Pyramid } from "./art-math.mjs";

const SORT_LAYER = 100;                                   // under the grid lines, fog and tokens
// Pieces imported before 0.11.0 have no ppm and are 100 px per mile.
const scales = (p) => ({ x: PX_PER_MILE / (p.ppmX ?? PX_PER_MILE_ART), y: PX_PER_MILE / (p.ppmY ?? PX_PER_MILE_ART) });
const ppmText = ({ ppmX, ppmY }) => {
  const n = (v) => Math.round(v * 100) / 100;
  return n(ppmX) === n(ppmY) ? `${n(ppmX)} px per 1 mile square` : `${n(ppmX)} x ${n(ppmY)} px per 1 mile square`;
};
const pieces = () => canvas.scene?.getFlag(MODULE_ID, "art") ?? [];
const picker = () => foundry.applications.apps.FilePicker.implementation;
let busy = false;

/* ---------------------------------------------------------------- display */

export class ArtLayer {
  static current = null;

  static attach() {
    ArtLayer.teardown();
    if (!canvas.scene?.getFlag(MODULE_ID, "world")) return;
    ArtLayer.current = new ArtLayer();
    ArtLayer.current.update();
  }

  static teardown() {
    ArtLayer.current?.destroy();
    ArtLayer.current = null;
  }

  constructor() {
    this.root = new PIXI.Container();
    this.root.eventMode = "none";
    this.root.sortableChildren = true;
    this.root.elevation = 0;
    this.root.sortLayer = SORT_LAYER;
    this.root.sort = 0;
    canvas.primary.addChild(this.root);
    this.sprites = new Map(); // url -> sprite
  }

  /** Load the tiles in view at the level that suits the zoom; drop the rest. */
  update() {
    const d = canvas.dimensions, zoom = canvas.stage.scale.x;
    const [sw, sh] = canvas.screenDimensions;
    const c = canvas.stage.pivot;
    const view = { x0: c.x - sw / zoom / 2, x1: c.x + sw / zoom / 2, y0: c.y - sh / zoom / 2, y1: c.y + sh / zoom / 2 };
    const wanted = new Map();
    pieces().forEach((p, order) => {
      const k = scales(p);
      const best = Math.floor(Math.log2(1 / (zoom * Math.max(k.x, k.y))));
      const z = Math.max(0, Math.min(p.levels - 1, best));
      const left = d.sceneX + p.x * PX_PER_MILE, top = d.sceneY + p.y * PX_PER_MILE;
      const stepX = TILE * 2 ** z * k.x, stepY = TILE * 2 ** z * k.y;
      for (const key of p.tiles) {
        const [kz, tx, ty] = key.split("_").map(Number);
        if (kz !== z) continue;
        const x = left + tx * stepX, y = top + ty * stepY;
        if (x > view.x1 || y > view.y1 || x + stepX < view.x0 || y + stepY < view.y0) continue;
        wanted.set(`${p.dir}/${key}.webp`, { x, y, sx: 2 ** z * k.x, sy: 2 ** z * k.y, order });
      }
    });
    for (const [url, sprite] of this.sprites) {
      if (wanted.has(url)) continue;
      this.sprites.delete(url);
      sprite?.destroy();
      PIXI.Assets.unload(url).catch(() => {});
    }
    for (const [url, t] of wanted) {
      if (this.sprites.has(url)) continue;
      this.sprites.set(url, null);
      PIXI.Assets.load(url).then((texture) => {
        if (!texture || this.root.destroyed || !this.sprites.has(url) || this.sprites.get(url)) return;
        const s = new PIXI.Sprite(texture);
        s.position.set(t.x, t.y);
        s.scale.set(t.sx, t.sy);
        s.zIndex = t.order;
        this.root.addChild(s);
        this.sprites.set(url, s);
      }).catch((err) => console.error(`${MODULE_ID} | could not load ${url}`, err));
    }
  }

  destroy() {
    this.root.destroy({ children: true });
    for (const url of this.sprites.keys()) PIXI.Assets.unload(url).catch(() => {});
  }
}

/* ---------------------------------------------------------------- import */

export async function openArtDialog() {
  if (!game.user.isGM) return;
  if (!canvas.scene?.getFlag(MODULE_ID, "world")) return ui.notifications.warn("Open your world map scene first.");
  if (busy) return ui.notifications.warn("An import is already running.");
  const list = pieces().map((p) => `<option value="${p.id}">Square column ${p.i + 1}, row ${p.j + 1}, ${ANCHORS[p.anchor ?? "center"].label} (${ppmText({ ppmX: p.ppmX ?? PX_PER_MILE_ART, ppmY: p.ppmY ?? PX_PER_MILE_ART })})</option>`).join("");
  const content = `
    <p>Choose a PNG at ${PX_PER_MILE_ART} pixels per mile.</p>
    <p><input type="file" name="file" accept=".png,image/png"></p>
    <p><label>Position <select name="anchor">${Object.entries(ANCHORS).map(([k, a]) => `<option value="${k}">${a.label}</option>`).join("")}</select></label></p>
    <p><label><input type="checkbox" name="trim" checked> Trim anything past the slot (200 miles for Centre, 100 for a corner)</label></p>
    <p><label><input type="checkbox" name="stretch"> Stretch to fill the slot</label></p>
    <p class="wm-ppm"></p>
    ${list ? `<p>Imported pieces: <select name="piece">${list}</select></p>` : ""}`;
  const buttons = [{
    action: "place", label: "Place on map", default: true,
    callback: (e, button) => ({ file: button.form.elements.file.files[0], trim: button.form.elements.trim.checked, stretch: button.form.elements.stretch.checked, anchor: button.form.elements.anchor.value }),
  }];
  if (list) buttons.push({ action: "remove", label: "Remove selected", callback: (e, button) => ({ remove: button.form.elements.piece.value }) });
  const choice = await foundry.applications.api.DialogV2.wait({ window: { title: "Map art" }, content, buttons, rejectClose: false,
    render: (event, dialog) => {
      const form = dialog.element.querySelector("form"), out = form.querySelector(".wm-ppm");
      const show = async () => {
        const file = form.elements.file.files[0];
        if (!file) return (out.textContent = "");
        try {
          const h = await pngHeader(file);
          const spot = placeOnSquare(0, 0, h.width, h.height, form.elements.trim.checked, form.elements.stretch.checked, form.elements.anchor.value);
          out.textContent = `${h.width} x ${h.height} px: ${ppmText(spot)}.`;
        } catch (err) { out.textContent = err.message; }
      };
      form.addEventListener("change", show);
    },
  });
  if (choice?.remove) return canvas.scene.setFlag(MODULE_ID, "art", pieces().filter((p) => p.id !== choice.remove));
  if (!choice?.file) return;
  try {
    const head = await pngHeader(choice.file);
    await zoomToTier("world");
    startPlacing(choice.file, head, choice.trim, choice.stretch, choice.anchor);
  } catch (err) {
    ui.notifications.error(err.message);
  }
}

/** A frame follows the cursor, centred on a square. Click to import there, Esc to cancel. */
function startPlacing(file, head, trim, stretch, anchor) {
  busy = true;
  const scene = canvas.scene, d = canvas.dimensions, view = canvas.app.view;
  const frame = canvas.stage.addChild(new PIXI.Graphics());
  frame.eventMode = "none";
  const size = SQUARE_MILES * PX_PER_MILE;
  const squareAt = (e) => {
    const p = canvas.canvasCoordinatesFromClient({ x: e.clientX, y: e.clientY });
    return { i: Math.floor((p.x - d.sceneX) / size), j: Math.floor((p.y - d.sceneY) / size), p };
  };
  const inside = ({ p }) => p.x >= d.sceneX && p.y >= d.sceneY && p.x < d.sceneX + d.sceneWidth && p.y < d.sceneY + d.sceneHeight;
  const move = (e) => {
    const s = squareAt(e);
    frame.clear();
    if (!inside(s)) return;
    const spot = placeOnSquare(s.i, s.j, head.width, head.height, trim, stretch, anchor);
    frame.lineStyle(4 / canvas.stage.scale.x, 0xe8b478, 1).beginFill(0xe8b478, 0.3)
      .drawRect(d.sceneX + spot.x * PX_PER_MILE, d.sceneY + spot.y * PX_PER_MILE, spot.crop.w * PX_PER_MILE / spot.ppmX, spot.crop.h * PX_PER_MILE / spot.ppmY)
      .endFill();
  };
  const stop = () => {
    view.removeEventListener("pointermove", move);
    view.removeEventListener("pointerdown", down, true);
    window.removeEventListener("keydown", key, true);
    Hooks.off("canvasTearDown", cancel);
    if (!frame.destroyed) frame.destroy();
  };
  const cancel = () => { stop(); busy = false; };
  const key = (e) => { if (e.key !== "Escape") return; e.preventDefault(); e.stopPropagation(); cancel(); };
  const down = async (e) => {
    if (e.button !== 0) return;
    const s = squareAt(e);
    if (!inside(s)) return;
    e.preventDefault(); e.stopPropagation();
    stop();
    try { await importPiece(scene, file, head, s.i, s.j, trim, stretch, anchor); }
    catch (err) {
      console.error(`${MODULE_ID} | import failed`, err);
      ui.notifications.error(`Map import failed: ${err.message}`);
    } finally { busy = false; }
  };
  view.addEventListener("pointermove", move);
  view.addEventListener("pointerdown", down, true);
  window.addEventListener("keydown", key, true);
  Hooks.once("canvasTearDown", cancel);
  ui.notifications.info("Click a square to place the image. Press Esc to cancel.");
}

async function makeDir(path) {
  try { await picker().createDirectory("data", path); }
  catch (err) { if (!String(err.message ?? err).includes("EEXIST")) throw err; }
}

async function importPiece(scene, file, head, i, j, trim, stretch, anchor) {
  const { crop, x, y, ppmX, ppmY } = placeOnSquare(i, j, head.width, head.height, trim, stretch, anchor);
  const id = foundry.utils.randomID();
  let dir = "";
  for (const part of ["world-map-art", game.world.id, id]) {
    dir = dir ? `${dir}/${part}` : part;
    await makeDir(dir);
  }
  const tiles = [];
  const pyramid = new Pyramid(crop.w, crop.h, async (z, tx, ty, data, w, h) => {
    const canvas2d = new OffscreenCanvas(w, h);
    canvas2d.getContext("2d").putImageData(new ImageData(data, w, h), 0, 0);
    const blob = await canvas2d.convertToBlob({ type: "image/webp", quality: 0.9 });
    const name = `${z}_${tx}_${ty}`;
    const sent = await picker().upload("data", dir, new File([blob], `${name}.webp`, { type: "image/webp" }), {}, { notify: false });
    if (!sent?.path) throw new Error("A tile could not be uploaded.");
    tiles.push(name);
  });
  const note = ui.notifications.info("Importing map art. Keep this tab open.", { progress: true });
  let shown = 0;
  await readPngRows(file, async (row, sy) => {
    const ry = sy - crop.y;
    if (ry >= 0 && ry < crop.h) await pyramid.push(row.subarray(crop.x * 4, (crop.x + crop.w) * 4));
    const pct = (sy + 1) / head.height;
    if (pct - shown >= 0.01 || pct === 1) note.update({ pct: (shown = pct) });
  });
  const others = (scene.getFlag(MODULE_ID, "art") ?? []).filter((p) => p.i !== i || p.j !== j || (p.anchor ?? "center") !== anchor);
  await scene.setFlag(MODULE_ID, "art", [...others, { id, i, j, anchor, x, y, ppmX, ppmY, dir, levels: pyramid.levels.length, tiles }]);
  ui.notifications.info(`Map art imported at ${ppmText({ ppmX, ppmY })}.`);
}
