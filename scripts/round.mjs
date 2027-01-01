// round.mjs - makes game time wait for players. Runs on the active GM's client.
// One token on the map: time passes right away. More than one: every player must move or stay;
// then time runs to the end of the shortest move, pauses, and that player chooses again.
// NOTE: written against the v14 docs, not yet run inside Foundry.
import { MODULE_ID } from "./const.mjs";
import { emptyRound, recordMove, recordStay, pendingPlayers, stepRound } from "./round-math.mjs";
import { formatClock, formatDuration } from "./time-math.mjs";

export const SOCKET = `module.${MODULE_ID}`;
const prompted = new Set(); // players already shown the popup in this phase
let queue = Promise.resolve();
const enqueue = (fn) => (queue = queue.then(fn).catch((err) => console.error(`${MODULE_ID} |`, err)));
const isActiveGM = () => game.users.activeGM?.isSelf;

/* ---------- who is on the map ---------- */
const visibleTokens = (scene) => scene.tokens.filter((t) => !t.hidden);
const playerOwners = (tokenDoc) => game.users.filter((u) => !u.isGM && tokenDoc.testUserPermission(u, "OWNER")).map((u) => u.id);

/** Connected players who own at least one visible token here. */
function activePlayerIds(scene) {
  const tokens = visibleTokens(scene);
  return game.users
    .filter((u) => u.active && !u.isGM && tokens.some((t) => t.testUserPermission(u, "OWNER")))
    .map((u) => u.id);
}

function tokenOwnersMap(scene) {
  return Object.fromEntries(visibleTokens(scene).map((t) => [t.id, playerOwners(t)]));
}

/* ---------- state lives in a scene flag (as JSON, so removed keys really disappear) ---------- */
export function roundState(scene) {
  try {
    const raw = scene.getFlag(MODULE_ID, "round");
    const s = raw ? JSON.parse(raw) : null;
    return s ? { busy: s.busy ?? {}, decided: s.decided ?? [] } : emptyRound();
  } catch { return emptyRound(); }
}

async function saveState(scene, state) {
  const empty = !Object.keys(state.busy).length && !state.decided.length;
  if (empty) {
    if (scene.getFlag(MODULE_ID, "round") !== undefined) await scene.unsetFlag(MODULE_ID, "round");
  } else {
    await scene.setFlag(MODULE_ID, "round", JSON.stringify(state));
  }
}

/** Names of the players the clock is waiting on (empty if no round is running). For the HUD. */
export function waitingNames(scene) {
  if (!scene) return "";
  const st = roundState(scene);
  if (!Object.keys(st.busy).length) return "";
  return pendingPlayers(st, activePlayerIds(scene)).map((id) => game.users.get(id)?.name).filter(Boolean).join(", ");
}

/* ---------- chat ---------- */
const announce = (html) => (game.settings.get(MODULE_ID, "announceTravel") ? ChatMessage.create({ content: html }) : null);

/* ---------- the engine ---------- */
/** Called by the GM's client when a token has moved. `summary` is the sentence for the chat. */
export function registerMove(doc, seconds, summary) {
  if (!isActiveGM()) return;
  return enqueue(() => onMove(doc, seconds, summary));
}

async function onMove(doc, seconds, summary) {
  const scene = doc.parent;
  if (visibleTokens(scene).length <= 1) {
    await game.time.advance(seconds);
    await announce(`<p>${summary} It is now ${formatClock(game.time.worldTime)}.</p>`);
    return;
  }
  const now = game.time.worldTime;
  let state = roundState(scene);
  const start = Math.max(state.busy[doc.id] ?? now, now); // moving again extends the trip
  state = recordMove(state, { tokenId: doc.id, until: start + seconds, owners: playerOwners(doc) });
  await saveState(scene, state);
  await announce(`<p>${summary} Time passes once everyone has moved or chosen to stay.</p>`);
  await resolve(scene);
}

async function resolve(scene) {
  for (let guard = 0; guard < 100; guard++) {
    const state = roundState(scene);
    const pending = pendingPlayers(state, activePlayerIds(scene));
    if (pending.length) return promptPlayers(scene, pending);

    if (!Object.keys(state.busy).length) { // everyone stayed: no time passes
      prompted.clear();
      return saveState(scene, emptyRound());
    }
    const step = stepRound(state, game.time.worldTime, tokenOwnersMap(scene));
    if (step.delta > 0) await game.time.advance(step.delta);

    const names = step.finished.map((id) => scene.tokens.get(id)?.name).filter(Boolean).join(", ");
    await announce(`<p>${formatDuration(step.delta)} passes. It is now <strong>${formatClock(game.time.worldTime)}</strong>.`
      + `${names ? ` ${names} finished traveling.` : ""}${step.ended ? "" : " Time is paused until they move again or stay."}</p>`);

    for (const uid of state.decided) if (!step.state.decided.includes(uid)) prompted.delete(uid);
    await saveState(scene, step.state);
    if (step.ended) { prompted.clear(); return; }
  }
}

function promptPlayers(scene, pendingIds) {
  const fresh = pendingIds.filter((id) => !prompted.has(id));
  if (!fresh.length) return;
  fresh.forEach((id) => prompted.add(id));
  game.socket.emit(SOCKET, { op: "prompt", userIds: fresh, sceneId: scene.id });
}

/** A player chose to stay. */
export function stay(userId, sceneId) {
  return enqueue(async () => {
    const scene = game.scenes.get(sceneId);
    if (!scene) return;
    await saveState(scene, recordStay(roundState(scene), userId));
    await resolve(scene);
  });
}

/** GM override: treat everyone still pending as staying. */
export function skipWaiting(scene = canvas.scene) {
  if (!scene || !game.user.isGM) return;
  return enqueue(async () => {
    let state = roundState(scene);
    for (const id of pendingPlayers(state, activePlayerIds(scene))) state = recordStay(state, id);
    await saveState(scene, state);
    await resolve(scene);
  });
}

/* ---------- sockets and the player's popup ---------- */
async function showPrompt(data) {
  const choice = await foundry.applications.api.DialogV2.wait({
    window: { title: "Travel" },
    content: "<p>Time is waiting on you. Will your token <strong>stay in place</strong>, or are you about to move it?</p>",
    buttons: [
      { action: "stay", label: "Stay in place", icon: "fa-solid fa-campground" },
      { action: "move", label: "I'll move", icon: "fa-solid fa-person-walking", default: true },
    ],
    rejectClose: false,
  });
  if (choice === "stay") game.socket.emit(SOCKET, { op: "stay", userId: game.user.id, sceneId: data.sceneId });
}

export function registerRoundSocket() {
  game.socket.on(SOCKET, (data) => {
    if (data.op === "prompt" && data.userIds?.includes(game.user.id)) showPrompt(data);
    else if (data.op === "stay" && isActiveGM()) stay(data.userId, data.sceneId);
  });
}
