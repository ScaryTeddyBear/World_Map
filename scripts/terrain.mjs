// terrain.mjs - terrain presets applied through Regions, the GM's hex HUD, and the terrain list editor.
import { MODULE_ID } from "./const.mjs";
import { TERRAIN } from "./behaviors.mjs";
import { DEFAULT_TERRAINS, SPEED_TYPES, hexKey } from "./terrain-math.mjs";
import { areaScene, useAreaMap } from "./area-map.mjs";

const terrains = () => {
  const list = game.settings.get(MODULE_ID, "terrains");
  return list?.length ? list : DEFAULT_TERRAINS;
};

const byId = (id) => {
  const list = terrains();
  return list.find((t) => t.id === id) ?? list.find((t) => t.id === "normal") ?? DEFAULT_TERRAINS[0];
};

/** The preset a Region applies, or "" if it applies none. */
const presetOf = (region) => region.behaviors.find((b) => b.type === TERRAIN && !b.disabled && b.system.preset)?.system.preset ?? "";
const managed = (region) => Boolean(region.getFlag(MODULE_ID, "hexRegion"));

/** The grid offset of a single-hex shape made by the HUD. */
function shapeOffset(grid, shape) {
  if (shape.type !== "polygon" || shape.points.length !== 12) return null;
  const mean = (odd) => shape.points.filter((_, n) => n % 2 === odd).reduce((a, v) => a + v, 0) / 6;
  return grid.getOffset({ x: mean(0), y: mean(1) });
}
const isHex = (grid, shape, offset) => {
  const o = shapeOffset(grid, shape);
  return Boolean(o) && hexKey(o) === hexKey(offset);
};

/** A hex set from the HUD wins. Otherwise the slowest hand-drawn Region covering its centre. Null if neither. */
function findTerrain(scene, offset) {
  const regions = scene.regions.filter(presetOf);
  const own = regions.find((r) => managed(r) && r.shapes.some((s) => isHex(scene.grid, s, offset)));
  if (own) return byId(presetOf(own));
  const center = scene.grid.getCenterPoint(offset);
  const drawn = regions.filter((r) => !managed(r) && r.polygonTree.testPoint(center)).map((r) => byId(presetOf(r)));
  return drawn.sort((a, b) => a.mult - b.mult)[0] ?? null;
}

export const terrainAt = (scene, offset) => findTerrain(scene, offset) ?? byId("normal");

const hexShape = (grid, offset) => ({ type: "polygon", hole: false, points: grid.getVertices(offset).flatMap((p) => [p.x, p.y]) });

/** Put hexes in the Region for a preset (making it if needed) and take them out of the other HUD Regions. */
async function assign(scene, offsets, id) {
  const grid = scene.grid;
  const keys = new Set(offsets.map(hexKey));
  let target = scene.regions.find((r) => managed(r) && presetOf(r) === id);
  for (const region of scene.regions.filter((r) => managed(r) && r !== target)) {
    const shapes = region.shapes.map((s) => s.toObject());
    const kept = shapes.filter((s) => !keys.has(hexKey(shapeOffset(grid, s) ?? { i: "x", j: "x" })));
    if (kept.length !== shapes.length) await region.update({ shapes: kept });
  }
  if (!id) return;
  const added = offsets.map((o) => hexShape(grid, o));
  if (target) {
    const have = new Set(target.shapes.map((s) => shapeOffset(grid, s)).filter(Boolean).map(hexKey));
    const fresh = added.filter((_, n) => !have.has(hexKey(offsets[n])));
    if (fresh.length) await target.update({ shapes: [...target.shapes.map((s) => s.toObject()), ...fresh] });
    return;
  }
  const preset = byId(id);
  await scene.createEmbeddedDocuments("Region", [{
    name: preset.name, color: preset.color, shapes: added,
    behaviors: [{ type: TERRAIN, name: preset.name, system: { preset: id } }],
    flags: { [MODULE_ID]: { hexRegion: true } },
  }]);
}

// One change at a time, so quick clicks can't make two Regions for one preset.
let queue = Promise.resolve();
const enqueue = (fn) => (queue = queue.then(fn).catch((err) => console.error(`${MODULE_ID} | terrain`, err)));

/** An empty id puts the hex back to "Not set". */
function setTerrain(offset, id) {
  const scene = canvas.scene;
  return enqueue(() => assign(scene, [offset], id));
}

/** Keep Region colors (and HUD Region names) matching their presets. */
async function syncRegions() {
  if (!game.users.activeGM?.isSelf) return;
  for (const scene of game.scenes) {
    for (const region of scene.regions.filter(presetOf)) {
      const preset = byId(presetOf(region));
      const change = {};
      if (region.color?.css?.toLowerCase() !== preset.color.toLowerCase()) change.color = preset.color;
      if (managed(region) && region.name !== preset.name) change.name = preset.name;
      if (Object.keys(change).length) await region.update(change);
    }
  }
}

/** Move hexes painted by 0.16 (a scene flag) into Regions. */
async function migrate() {
  const scene = canvas.scene;
  const old = scene?.getFlag(MODULE_ID, "hexTerrain");
  if (!old || !game.users.activeGM?.isSelf) return;
  const groups = {};
  for (const [key, id] of Object.entries(old)) {
    const [i, j] = key.split("_").map(Number);
    (groups[byId(id).id] ??= []).push({ i, j });
  }
  for (const [id, offsets] of Object.entries(groups)) await assign(scene, offsets, id);
  await scene.unsetFlag(MODULE_ID, "hexTerrain");
}

const el = (tag, props = {}) => Object.assign(document.createElement(tag), props);

/* ---------- Hex HUD ---------- */
let active = false, selected = null, panel = null, outline = null, painted = null, stage = null, terrainOpen = false;
const onWorld = () => game.user.isGM && canvas.scene?.getFlag(MODULE_ID, "world");

function clear() {
  selected = null;
  panel?.remove();
  panel = null;
  if (outline && !outline.destroyed) outline.destroy();
  outline = null;
}

function erase() {
  if (painted && !painted.destroyed) painted.destroy();
  painted = null;
}

/** While the HUD is on, color every hex that has had a terrain set. */
function paint() {
  if (!active || !onWorld()) return erase();
  if (!painted || painted.destroyed) {
    painted = canvas.interface.addChild(new PIXI.Graphics());
    painted.eventMode = "none";
  }
  painted.clear();
  for (const region of canvas.scene.regions.filter((r) => managed(r) && presetOf(r))) {
    const color = Number(foundry.utils.Color.from(byId(presetOf(region)).color));
    for (const shape of region.shapes) {
      if (shape.type !== "polygon") continue;
      painted.lineStyle(1, color, 0.9).beginFill(color, 0.35).drawPolygon([...shape.points]).endFill();
    }
  }
}

/** Lay the pieces out around the selected hex, in screen pixels. */
function position() {
  if (!panel || !selected) return;
  const c = canvas.grid.getCenterPoint(selected);
  const mid = canvas.clientCoordinatesFromCanvas(c);
  const edge = canvas.clientCoordinatesFromCanvas({ x: c.x + canvas.grid.sizeX / 2, y: c.y + canvas.grid.sizeY / 2 });
  panel.style.left = `${mid.x}px`;
  panel.style.top = `${mid.y}px`;
  // Zoomed far out, the hex is tiny; keep the buttons from piling on top of each other.
  panel.style.setProperty("--hw", `${Math.max(edge.x - mid.x, 30)}px`);
  panel.style.setProperty("--hh", `${Math.max(edge.y - mid.y, 62)}px`);
}

const iconButton = (icon, label, disabled = false) => {
  const button = el("button", { type: "button", title: label, ariaLabel: label, disabled, className: "bw-hex-icon" });
  button.append(el("i", { className: `fa-solid ${icon}` }));
  return button;
};

/** A thin red edge with a green line just inside it, the same thickness on screen at any zoom. */
function highlight() {
  if (!selected || !outline || outline.destroyed) return;
  const center = canvas.grid.getCenterPoint(selected);
  const corners = canvas.grid.getVertices(selected);
  const ring = (size) => corners.flatMap((p) => [center.x + (p.x - center.x) * size, center.y + (p.y - center.y) * size]);
  const px = 1 / canvas.stage.scale.x;
  outline.clear().lineStyle(1.5 * px, 0xd9363e).drawPolygon(ring(1))
    .lineStyle(2.5 * px, 0x7ee81c).drawPolygon(ring(0.93));
}

function draw() {
  if (!selected) return;
  const found = findTerrain(canvas.scene, selected);
  if (!outline || outline.destroyed) outline = canvas.interface.addChild(new PIXI.Graphics());
  highlight();

  panel ??= document.body.appendChild(el("div", { id: "bw-hex-hud" }));
  const name = el("div", { className: "bw-hex-tag bw-hex-name", textContent: found?.name ?? "Not set" });

  // Vista, events and biome hold their places until they're built.
  const left = el("div", { className: "bw-hex-col bw-hex-left" });
  const world = canvas.scene, hex = selected;
  const linked = areaScene(world, hex);
  const mapButton = iconButton("fa-map", linked ? `Area map: ${linked.name} (right-click to change)` : "Area map");
  const openMap = (change) => useAreaMap(world, hex, { change })
    .then(() => draw())
    .catch((err) => { console.error(`${MODULE_ID} | area map`, err); ui.notifications.error("The area map didn't open. See the console (F12)."); });
  mapButton.addEventListener("click", () => openMap(false));
  mapButton.addEventListener("contextmenu", (event) => { event.preventDefault(); openMap(true); });
  left.append(iconButton("fa-binoculars", "Vista (later)", true), iconButton("fa-calendar-star", "Events (later)", true), mapButton);
  const terrainButton = iconButton("fa-mountain", "Terrain options");
  terrainButton.ariaExpanded = String(terrainOpen);
  terrainButton.addEventListener("click", () => { terrainOpen = !terrainOpen; draw(); });
  const right = el("div", { className: "bw-hex-col bw-hex-right" });
  right.append(iconButton("fa-seedling", "Biome (later)", true), terrainButton);

  const bottom = el("div", { className: "bw-hex-bottom" });
  bottom.append(el("div", { className: "bw-hex-tag", textContent: `${selected.i}, ${selected.j}` }));
  if (terrainOpen) bottom.append(terrainMenu(found));
  panel.replaceChildren(name, left, right, bottom);
  position();
}

function terrainMenu(found) {
  const menu = el("div", { className: "bw-hex-menu" });
  const list = el("select", { ariaLabel: "Terrain" });
  list.append(new Option("Not set", ""));
  for (const t of terrains()) list.append(new Option(t.name, t.id));
  list.value = found?.id ?? "";
  list.addEventListener("change", () => setTerrain(selected, list.value));

  const edit = el("button", { type: "button", textContent: "Edit list" });
  edit.addEventListener("click", () => openEditor());
  const region = canvas.scene.regions.find((r) => managed(r) && r.shapes.some((s) => isHex(canvas.grid, s, selected)));
  const settings = el("button", { type: "button", textContent: "Region settings", disabled: !region });
  settings.addEventListener("click", () => region.sheet.render({ force: true }));
  const buttons = el("div", { className: "bw-hex-actions" });
  buttons.append(edit, settings);
  menu.append(list, buttons);
  return menu;
}

function onPointerDown(event) {
  if (!active || event.button !== 0 || !onWorld()) return;
  const offset = canvas.grid.getOffset(event.getLocalPosition(canvas.stage));
  if (selected && hexKey(selected) === hexKey(offset)) return clear();
  selected = offset;
  draw();
}

/* ---------- Terrain list editor ---------- */
function openEditor() {
  const { ApplicationV2 } = foundry.applications.api;
  class TerrainEditor extends ApplicationV2 {
    static DEFAULT_OPTIONS = { id: "bw-terrain-editor", window: { title: "Terrain list" }, position: { width: 600 } };

    async _renderHTML() {
      const root = el("div");
      const list = el("div");
      const addRow = (t) => {
        const row = el("div", { className: "bw-terrain-row" });
        row.dataset.id = t.id;
        const color = el("input", { type: "color", value: t.color, ariaLabel: "Color" });
        const name = el("input", { type: "text", value: t.name, ariaLabel: "Terrain name" });
        const speed = el("select", { ariaLabel: "Sheet speed" });
        for (const [value, label] of Object.entries(SPEED_TYPES)) speed.append(new Option(label, value));
        speed.value = t.speed;
        const mult = el("input", { type: "number", min: 0, step: 0.05, value: t.mult, ariaLabel: "Speed multiplier" });
        const del = el("button", { type: "button", textContent: "✕", ariaLabel: "Delete terrain", disabled: t.id === "normal" });
        del.addEventListener("click", () => row.remove());
        const height = el("input", { type: "number", min: 0, step: 5, value: t.height ?? 0, ariaLabel: "Height in feet" });
        row.append(color, name, speed, mult, height, del);
        list.append(row);
      };
      terrains().forEach(addRow);
      const add = el("button", { type: "button", textContent: "Add terrain" });
      add.addEventListener("click", () => addRow({ id: foundry.utils.randomID(), name: "New terrain", color: "#7f77dd", speed: "token", mult: 1 }));
      const save = el("button", { type: "button", textContent: "Save" });
      save.addEventListener("click", async () => {
        const next = [...list.children].map((row) => {
          const [color, name, speed, mult, height] = row.children;
          return { id: row.dataset.id, color: color.value, name: name.value.trim() || "Unnamed", speed: speed.value, mult: Math.max(0, Number(mult.value) || 0), height: Math.max(0, Number(height.value) || 0) };
        });
        await game.settings.set(MODULE_ID, "terrains", next);
        this.close();
      });
      root.append(el("p", { textContent: "Color · name · sheet speed · multiplier (0 = blocked) · height in feet for flyers (0 = none)" }), list, add, save);
      return root;
    }

    _replaceHTML(result, content) { content.replaceChildren(result); }
  }
  new TerrainEditor().render({ force: true });
}

function refresh() {
  paint();
  draw();
}

export function registerTerrain() {
  game.settings.register(MODULE_ID, "terrains", {
    scope: "world", config: false, type: Array, default: DEFAULT_TERRAINS, onChange: () => { syncRegions(); refresh(); },
  });

  Hooks.on("getSceneControlButtons", (controls) => {
    if (!game.user.isGM || !controls.tokens) return;
    controls.tokens.tools.bwHexHud = {
      name: "bwHexHud", title: "Toggle Hex HUD", icon: "fa-solid fa-mountain", order: 90,
      toggle: true, active, visible: true,
      onChange: (event, on) => { active = on; if (!on) clear(); paint(); },
    };
  });
  Hooks.on("canvasReady", () => {
    stage?.off("pointerdown", onPointerDown);
    stage = canvas.stage;
    stage.on("pointerdown", onPointerDown);
    paint();
    enqueue(migrate);
  });
  Hooks.on("canvasTearDown", () => { clear(); erase(); });
  Hooks.on("canvasPan", () => { position(); highlight(); });
  for (const hook of ["createRegion", "updateRegion", "deleteRegion", "createRegionBehavior", "updateRegionBehavior", "deleteRegionBehavior"]) {
    Hooks.on(hook, () => refresh());
  }
  Hooks.on("createRegionBehavior", (b) => { if (b.type === TERRAIN) enqueue(syncRegions); });
  Hooks.on("updateRegionBehavior", (b) => { if (b.type === TERRAIN) enqueue(syncRegions); });
}
