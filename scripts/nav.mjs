// nav.mjs - the top bar's map buttons, and the Simple Quest button.
// NOTE: written against the v14 docs, not yet run inside Foundry.
import { TIERS, tierEntryMiles } from "./grid-math.mjs";

/** Where to look: the selected token, else one you own, else wherever you are looking now. */
function focusPoint() {
  const token = canvas.tokens?.controlled[0] ?? canvas.tokens?.placeables.find((t) => t.isOwner);
  if (token) return token.center;
  return { x: canvas.stage.pivot.x, y: canvas.stage.pivot.y };
}

/** Zoom to a tier's widest view (World = the whole scene). */
export async function zoomToTier(id) {
  if (!canvas?.ready) return;
  const [sw, sh] = canvas.screenDimensions;
  const d = canvas.dimensions;
  const ppm = canvas.grid.size / canvas.grid.distance;
  const miles = tierEntryMiles(TIERS, id);
  let scale, center;
  if (miles === null) {
    scale = Math.min(sw / d.sceneWidth, sh / d.sceneHeight);
    center = { x: d.sceneX + d.sceneWidth / 2, y: d.sceneY + d.sceneHeight / 2 };
  } else {
    scale = sh / (miles * ppm);
    center = focusPoint();
  }
  const lo = d.scale?.min ?? 0, hi = d.scale?.max ?? Infinity;
  scale = Math.min(Math.max(scale, lo), hi);
  await canvas.animatePan({ x: center.x, y: center.y, scale, duration: 600 });
}

/* ---------- Simple Quest ---------- */
export const findSimpleQuest = () =>
  [...game.modules.values()].find((m) => m.active && (m.id === "simple-quest" || /simple[\s-]*quest/i.test(m.title ?? ""))) ?? null;

/** The key Simple Quest is bound to (its first binding, preferring J). */
function questBinding(moduleId) {
  const bindings = [];
  for (const id of game.keybindings.actions.keys()) {
    if (!id.startsWith(`${moduleId}.`)) continue;
    const [namespace, ...rest] = id.split(".");
    bindings.push(...game.keybindings.get(namespace, rest.join(".")));
  }
  return bindings.find((b) => b.key === "KeyJ") ?? bindings[0] ?? null;
}

export function questKeyLabel() {
  try {
    const mod = findSimpleQuest();
    if (!mod) return null;
    const key = (questBinding(mod.id) ?? { key: "KeyJ" }).key;
    return key.replace(/^Key/, "");
  } catch (err) {
    console.warn("blank-world | could not look up Simple Quest", err);
    return null;
  }
}

/** Open Simple Quest by pressing its own key, so it works with whatever the module and your settings do. */
export function openSimpleQuest() {
  const mod = findSimpleQuest();
  if (!mod) return ui.notifications.warn("Simple Quest is not installed or not enabled.");
  const b = questBinding(mod.id) ?? { key: "KeyJ", modifiers: [] };
  const mods = b.modifiers ?? [];
  const init = {
    code: b.key, key: b.key.replace(/^Key/, "").toLowerCase(), bubbles: true, cancelable: true,
    shiftKey: mods.includes("Shift"), ctrlKey: mods.includes("Control"), altKey: mods.includes("Alt"), metaKey: mods.includes("Meta"),
  };
  document.body.dispatchEvent(new KeyboardEvent("keydown", init));
  document.body.dispatchEvent(new KeyboardEvent("keyup", init));
}
