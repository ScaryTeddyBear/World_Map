// fog.mjs - per-player fog of war on world scenes. Players see dark fog everywhere except the hexes
// their tokens have walked through (and the hexes next to them). GMs see no fog.
// The active GM's client records reveals in each player's user flags; each player's client draws its own fog.
// NOTE: written against the v14 docs, not yet run inside Foundry.
import { MODULE_ID } from "./const.mjs";
import { FogStore, cellsWithin, revealPath } from "./fog-math.mjs";
import { creditedCharacters } from "./stats.mjs";

const FOG_COLOR = 0x06090d;
const FOG_SORT_LAYER = 650;     // above tiles and drawings (600), below tokens (700)
const BIG_FOG = 30000;          // warn above this many revealed hexes

const isActiveGM = () => game.users.activeGM?.isSelf;
const enabled = () => game.settings.get(MODULE_ID, "fogEnabled");
const isWorld = (scene) => !!scene?.getFlag(MODULE_ID, "world");

/* ------------------------------------------------------------------ GM side: recording reveals */

const caches = new Map(); // "userId:sceneId" -> FogStore
let queue = Promise.resolve();
const enqueue = (fn) => (queue = queue.then(fn).catch((err) => console.error(`${MODULE_ID} |`, err)));

function storeFor(user, sceneId) {
  const key = `${user.id}:${sceneId}`;
  if (!caches.has(key)) caches.set(key, FogStore.fromFlags(user.getFlag(MODULE_ID, `fog.${sceneId}`)));
  return caches.get(key);
}

/** Players who see what this token sees: its owners, the owners of everyone traveling with it, else all players. */
export function fogUsersFor(tokenDoc) {
  const players = game.users.filter((u) => !u.isGM);
  const ids = new Set(players.filter((u) => tokenDoc.testUserPermission(u, "OWNER")).map((u) => u.id));
  for (const actor of creditedCharacters(tokenDoc.actor)) {
    for (const u of players) if (actor.testUserPermission(u, "OWNER")) ids.add(u.id);
  }
  return ids.size ? [...ids] : players.map((u) => u.id);
}

/** Reveal grid cells ({i,j} offsets) in the fog of the given users. */
export function revealCells(scene, userIds, cells) {
  if (!isActiveGM() || !enabled() || !isWorld(scene) || !cells.length) return;
  return enqueue(async () => {
    for (const uid of userIds) {
      const user = game.users.get(uid);
      if (!user || user.isGM) continue;
      const store = storeFor(user, scene.id);
      const changed = store.addMany(cells);
      if (!changed.size) continue;
      const update = {};
      for (const key of changed) update[`flags.${MODULE_ID}.fog.${scene.id}.${key}`] = store.serializeChunk(key);
      await user.update(update, { blankWorldFog: true });
    }
  });
}

const neighborsOf = (grid) => (c) => grid.getAdjacentOffsets({ i: c.i, j: c.j }).map((o) => ({ i: o.i, j: o.j }));

/** A token moved along a route (grid offsets): reveal each hex on it and the hexes next to them. */
export function revealForMove(tokenDoc, offsets) {
  const scene = tokenDoc.parent;
  const cells = revealPath(offsets.map((o) => ({ i: o.i, j: o.j })), neighborsOf(scene.grid));
  return revealCells(scene, fogUsersFor(tokenDoc), cells);
}

/** GM tool: reveal a radius of hexes around a token or a canvas point, for some players (default: the token's). */
export function revealAround({ token = canvas.tokens?.controlled[0], point = null, radius = 1, userIds = null } = {}) {
  if (!game.user.isGM) return ui.notifications.warn("Only a GM can reveal fog.");
  const scene = canvas.scene;
  const where = point ?? token?.center;
  if (!where) return ui.notifications.warn("Select a token (or pass a point) first.");
  const center = scene.grid.getOffset(where);
  const cells = cellsWithin({ i: center.i, j: center.j }, radius, neighborsOf(scene.grid));
  const users = userIds ?? (token ? fogUsersFor(token.document) : game.users.filter((u) => !u.isGM).map((u) => u.id));
  // The active GM's client does the writing; this one may be it.
  return revealCells(scene, users, cells);
}

/** GM tool: forget what these players (default: everyone) have explored on this scene. */
export async function clearFog(userIds = null, scene = canvas.scene) {
  if (!game.user.isGM) return;
  for (const u of game.users.filter((u) => !u.isGM && (!userIds || userIds.includes(u.id)))) {
    caches.delete(`${u.id}:${scene.id}`);
    await u.update({ [`flags.${MODULE_ID}.fog.-=${scene.id}`]: null }, { blankWorldFog: true });
  }
}

/* ------------------------------------------------------------------ player side: drawing the fog */

export class FogLayer {
  /** @type {FogLayer|null} */
  static current = null;

  static attach() {
    FogLayer.teardown();
    const scene = canvas.scene;
    if (!isWorld(scene) || game.user.isGM || !enabled()) return null;
    const layer = new FogLayer();
    FogLayer.current = layer;
    layer.attach();
    return layer;
  }

  static teardown() {
    FogLayer.current?.destroy();
    FogLayer.current = null;
  }

  constructor() {
    this.g = new PIXI.Graphics();
    this.g.eventMode = "none";
    this.store = new FogStore();
    this.destroyed = false;
    this._raf = null;
  }

  attach() {
    const g = this.g;
    g.elevation = 0;
    g.sortLayer = FOG_SORT_LAYER;
    g.sort = 0;
    g.zIndex = 0;
    canvas.primary.addChild(g);
    this.reload();
  }

  destroy() {
    this.destroyed = true;
    if (this._raf) cancelAnimationFrame(this._raf);
    this.g.destroy();
  }

  /** Read this player's saved fog and redraw. */
  reload() {
    this.store = FogStore.fromFlags(game.user.getFlag(MODULE_ID, `fog.${canvas.scene.id}`));
    this.redraw();
  }

  redraw() {
    if (this.destroyed || this._raf) return;
    this._raf = requestAnimationFrame(() => {
      this._raf = null;
      if (!this.destroyed) this.#draw();
    });
  }

  #draw() {
    const d = canvas.dimensions;
    const grid = canvas.grid;
    const g = this.g;
    g.clear();
    g.beginFill(FOG_COLOR, 1);
    g.drawRect(d.sceneX, d.sceneY, d.sceneWidth, d.sceneHeight);
    let n = 0;
    for (const { i, j } of this.store.cells()) {
      const pts = grid.getVertices({ i, j });
      g.beginHole();
      g.drawPolygon(pts.flatMap((p) => [p.x, p.y]));
      g.endHole();
      n++;
    }
    g.endFill();
    if (n > BIG_FOG) console.warn(`${MODULE_ID} | ${n} revealed hexes: drawing the fog may be slow`);
  }
}

/* ------------------------------------------------------------------ hooks */

export function registerFog() {
  // The player's own fog changed: redraw. A GM's cache of someone's fog is dropped if someone else changed it.
  Hooks.on("updateUser", (user, changes, options) => {
    if (!foundry.utils.hasProperty(changes, `flags.${MODULE_ID}`)) return;
    if (user.id === game.user.id) FogLayer.current?.reload();
    if (isActiveGM() && !options?.blankWorldFog) for (const k of [...caches.keys()]) if (k.startsWith(`${user.id}:`)) caches.delete(k);
  });

  // A token placed on a world scene sees where it stands.
  Hooks.on("createToken", (doc) => {
    if (!isActiveGM() || !isWorld(doc.parent)) return;
    const grid = doc.parent.grid;
    const center = { x: doc.x + ((doc.width ?? 1) * (grid.sizeX ?? grid.size)) / 2, y: doc.y + ((doc.height ?? 1) * (grid.sizeY ?? grid.size)) / 2 };
    const o = grid.getOffset(center);
    revealCells(doc.parent, fogUsersFor(doc), cellsWithin({ i: o.i, j: o.j }, 1, neighborsOf(grid)));
  });
}
