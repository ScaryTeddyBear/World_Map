// stats.mjs - who gets credit for a token's travel, and the long-rest reset.
// Credit goes to: the character itself; every character in a Group when the Group token moves;
// every crew member and passenger when a Vehicle token moves.
// NOTE: written against the v14 docs and the dnd5e source, not yet run inside Foundry.
import { MODULE_ID } from "./const.mjs";
import { addTravel, recordRest, parseStats, summarize } from "./stats-math.mjs";

const baseActor = (a) => (a?.isToken ? game.actors.get(a.id) ?? a : a);
const isCharacter = (a) => a?.type === "character";

/** Characters who traveled with this token (deduplicated). */
export function creditedCharacters(actor) {
  if (!actor) return [];
  let list = [];
  if (actor.type === "character") list = [actor];
  else if (actor.type === "group") list = (actor.system?.members ?? []).map((m) => m.actor);
  else if (actor.type === "vehicle") {
    const uuids = [...(actor.system?.crew?.value ?? []), ...(actor.system?.passengers?.value ?? [])];
    list = uuids.map((u) => fromUuidSync(u));
  }
  const seen = new Map();
  for (const a of list.map(baseActor).filter(isCharacter)) seen.set(a.id, a);
  return [...seen.values()];
}

export const readStats = (actor) => parseStats(actor?.getFlag(MODULE_ID, "travel"));
const writeStats = (actor, stats) => actor.setFlag(MODULE_ID, "travel", JSON.stringify(stats));

let queue = Promise.resolve();
const enqueue = (fn) => (queue = queue.then(fn).catch((err) => console.error(`${MODULE_ID} |`, err)));

/** GM client: add a move's miles and travel time to everyone who was along for it. */
export function recordTravel(tokenDoc, miles, seconds) {
  if (!game.users.activeGM?.isSelf) return;
  const actors = creditedCharacters(tokenDoc.actor);
  if (!actors.length) return;
  return enqueue(async () => {
    for (const a of actors) await writeStats(a, addTravel(readStats(a), miles, seconds));
  });
}

/** Rows for the panel, for one actor (null if it is not a character). */
export function statsRows(actor) {
  return isCharacter(actor) ? summarize(readStats(actor), game.time.worldTime) : null;
}

/** A long rest on the sheet records when, and resets the counters. Runs on the client that rested. */
export function registerRestHook() {
  Hooks.on("dnd5e.restCompleted", (actor, result, config) => {
    if (config?.type !== "long") return;
    const targets = actor.type === "group" ? creditedCharacters(actor) : [baseActor(actor)].filter(isCharacter);
    for (const a of targets) {
      if (a.isOwner) writeStats(a, recordRest(game.time.worldTime)).catch((e) => console.error(`${MODULE_ID} |`, e));
    }
  });
}
