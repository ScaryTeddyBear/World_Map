// travel.mjs - turns a token move on a world scene into travel time (speed, pace, terrain).
// NOTE: written against the v14 docs, not yet run inside Foundry.
import { MODULE_ID } from "./const.mjs";
import { formatDuration } from "./time-math.mjs";
import { PACES } from "./pace-math.mjs";
import { buildProfile, legSecondsWith } from "./speed-math.mjs";
import { enterHex, tooLow } from "./terrain-math.mjs";
import { terrainAt } from "./terrain.mjs";
import { registerMove } from "./round.mjs";
import { recordTravel } from "./stats.mjs";
import { revealForMove } from "./fog.mjs";

/** The hex-to-hex route of a move through every waypoint: a list of grid offsets (empty if unavailable). */
function routeFor(scene, doc, movement, includePending = false) {
  const grid = scene.grid;
  const w = (doc.width ?? 1) * (grid.sizeX ?? grid.size) / 2;
  const h = (doc.height ?? 1) * (grid.sizeY ?? grid.size) / 2;
  const waypoints = [...(movement.passed?.waypoints ?? []), ...(includePending ? movement.pending?.waypoints ?? [] : [])];
  if (!waypoints.length) waypoints.push(movement.destination);
  const points = [movement.origin, ...waypoints].map((p) => ({ x: p.x + w, y: p.y + h }));
  try {
    return grid.getDirectPath(points) ?? [];
  } catch (err) {
    console.warn(`${MODULE_ID} | getDirectPath failed`, err);
    return [];
  }
}

/** One entry per hex entered: what that hex's terrain does to this token. */
function buildSteps(scene, offsets, action, sheet) {
  return offsets.slice(1).map((offset) => ({ miles: scene.grid.distance, ...enterHex(terrainAt(scene, offset), action, sheet) }));
}

/** The movement action used for this move (walk, fly, swim, ...). */
function actionFor(doc, movement) {
  return movement.passed?.waypoints?.at(-1)?.action ?? movement.destination?.action ?? doc.movementAction ?? "walk";
}

/** The first terrain a flying token would be too low for, or null. Each leg uses the elevation it ends at. */
function flightBlock(scene, doc, movement) {
  const waypoints = [...(movement.passed?.waypoints ?? []), ...(movement.pending?.waypoints ?? [])];
  if (!waypoints.length) waypoints.push(movement.destination);
  let from = movement.origin;
  for (const to of waypoints) {
    if ((to.action ?? doc.movementAction) === "fly") {
      const route = routeFor(scene, doc, { origin: from, destination: to });
      // Changing elevation without leaving the hex: only going down can put you too low.
      const entered = route.length > 1 ? route.slice(1) : (to.elevation < from.elevation ? route : []);
      const hit = entered.map((o) => terrainAt(scene, o)).find((t) => tooLow(t, to.elevation));
      if (hit) return hit;
    }
    from = to;
  }
  return null;
}

/** The speed data on the token's D&D 5e sheet. */
function sheetFor(doc) {
  return sheetOf(doc.actor);
}

function sheetOf(actor) {
  const attrs = actor?.system?.attributes;
  const sheet = { actorType: actor?.type, movement: attrs?.movement, travel: attrs?.travel };
  if (actor?.type === "group") sheet.members = membersOf(actor).map(sheetOf);
  return sheet;
}

const membersOf = (actor) => Array.from(actor?.system?.members ?? [], (m) => m.actor).filter(Boolean);

/** Whisper to the players who own these actors (to yourself if none of them has a player). */
function whisper(actors, content) {
  const ids = game.users.filter((u) => !u.isGM && actors.some((a) => a.testUserPermission(u, "OWNER"))).map((u) => u.id);
  ChatMessage.create({ content, whisper: ids.length ? ids : [game.user.id] });
}

/** A token this module put on Swim counts as walking again once it's out of the water. */
function baseAction(doc, movement) {
  const action = actionFor(doc, movement);
  return action === "swim" && doc.getFlag(MODULE_ID, "autoSwim") ? "walk" : action;
}

/** Swim while standing in water, Walk again after leaving it. */
async function syncSwim(doc, movementEnd) {
  const scene = doc.parent;
  const offset = scene.grid.getOffset({
    x: movementEnd.x + (doc.width * scene.grid.sizeX) / 2,
    y: movementEnd.y + (doc.height * scene.grid.sizeY) / 2,
  });
  const auto = doc.getFlag(MODULE_ID, "autoSwim");
  const inWater = terrainAt(scene, offset).speed === "swim";
  const action = doc.movementAction ?? "walk";
  if (inWater && !auto && action === "walk") {
    await doc.object?.movementAnimationPromise;
    await doc.update({ movementAction: "swim", [`flags.${MODULE_ID}.autoSwim`]: true });
    const actors = doc.actor?.type === "group" ? membersOf(doc.actor) : [doc.actor].filter(Boolean);
    whisper(actors, `<strong>${doc.name}</strong>: your movement type was switched to swim.`);
  } else if (!inWater && auto) {
    await doc.object?.movementAnimationPromise;
    await doc.update({ movementAction: "walk", [`flags.${MODULE_ID}.autoSwim`]: false });
  }
}

export function registerTravel() {
  // Stops a move into a hex this token can't enter. Runs on the client making the move.
  Hooks.on("preMoveToken", (doc, movement) => {
    const scene = doc.parent;
    if (!scene?.getFlag(MODULE_ID, "world") || movement.method === "undo") return;
    const high = flightBlock(scene, doc, movement);
    if (high) {
      const actors = doc.actor?.type === "group" ? membersOf(doc.actor) : [doc.actor].filter(Boolean);
      whisper(actors, `<strong>${doc.name}</strong>: ${high.name} is ${high.height} ft high. Climb to at least ${high.height} ft, or go around.`);
      return false;
    }
    const offsets = routeFor(scene, doc, movement, true);
    const stop = buildSteps(scene, offsets, baseAction(doc, movement), sheetFor(doc)).find((s) => s.blocked);
    if (!stop) return;
    const actor = doc.actor;
    if (stop.need !== "swim") ui.notifications.warn(`${doc.name}: ${stop.blocked}.`);
    else if (actor?.type === "group") whisper(membersOf(actor), "One of you can not swim.");
    else if (actor?.type === "vehicle") whisper([actor], "This vehicle can't travel on water.");
    else whisper([actor].filter(Boolean), "You can't swim.");
    return false;
  });

  // Token elevation on the world map is in feet, though the grid itself is in miles.
  Hooks.on("refreshToken", (token) => {
    const elevation = token.document.elevation;
    if (!elevation || !token.tooltip || !token.document.parent?.getFlag(MODULE_ID, "world")) return;
    token.tooltip.text = `${elevation > 0 ? "+" : ""}${elevation} ft`;
  });

  // The client that made the move owns the token, so it switches the movement type.
  Hooks.on("moveToken", (doc, movement, operation, user) => {
    if (user.id !== game.user.id || !doc.parent?.getFlag(MODULE_ID, "world")) return;
    syncSwim(doc, movement.passed?.waypoints?.at(-1) ?? movement.destination);
  });

  // Fires on every client after a move is saved; only the active GM's client acts on it.
  Hooks.on("moveToken", (doc, movement) => {
    if (!game.users.activeGM?.isSelf) return;
    const scene = doc.parent;
    if (!scene?.getFlag(MODULE_ID, "world")) return;

    const pace = game.settings.get(MODULE_ID, "pace");
    const action = baseAction(doc, movement);
    const sheet = sheetFor(doc);
    const profile = buildProfile({ ...sheet, action });
    const offsets = routeFor(scene, doc, movement);
    if (offsets.length) revealForMove(doc, offsets); // fog of war: each hex walked, and the hexes next to it
    const steps = buildSteps(scene, offsets, action, sheet).filter((s) => !s.blocked);
    const seconds = steps.reduce((n, s) => n + legSecondsWith(
      [{ miles: s.miles, speed: s.mult }], buildProfile({ ...sheet, action: s.action }), pace), 0);
    const miles = steps.reduce((n, s) => n + s.miles, 0);
    console.log(`${MODULE_ID} | ${doc.name}: ${miles} mi, ${action}, ${profile.label} -> ${seconds}s`);
    if (!seconds) return;
    recordTravel(doc, miles, seconds); // per-character stats (character, group members, vehicle crew and passengers)

    const how = profile.kind === "fixed" ? `at ${profile.label}` : `at a ${PACES[pace].label.toLowerCase()} pace`;
    const rough = steps.some((s) => s.mult < 1) ? " Terrain slowed the way." : "";
    registerMove(doc, seconds,
      `<strong>${doc.name}</strong> travels <strong>${Math.round(miles * 10) / 10} mi</strong> ${how} (${formatDuration(seconds)}).${rough}`);
  });
}
