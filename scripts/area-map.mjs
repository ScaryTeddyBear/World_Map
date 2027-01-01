// area-map.mjs - links a world map hex to an area map scene. The links are a flag on the world scene.
import { MODULE_ID } from "./const.mjs";
import { hexKey } from "./terrain-math.mjs";

const SQUARE_PX = 100, WIDE = 40, HIGH = 30;

/** The scene linked to a hex, or null if there is none or it has been deleted. */
export function areaScene(scene, offset) {
  const id = scene.getFlag(MODULE_ID, "areaMaps")?.[hexKey(offset)];
  return (id && game.scenes.get(id)) || null;
}

const link = (world, offset, id) => world.setFlag(MODULE_ID, `areaMaps.${hexKey(offset)}`, id);
const defaultName = (offset) => `Hex ${offset.i}, ${offset.j}`;
const el = (tag, props = {}) => Object.assign(document.createElement(tag), props);

function field(label, control) {
  const wrap = el("div");
  const text = el("label", { textContent: label });
  text.append(control);
  wrap.append(text);
  return wrap.innerHTML;
}

/** "new", a scene id to link, or null if closed. */
function choose(offset, current) {
  const list = el("select", { name: "scene" });
  list.append(new Option("Choose a scene", ""));
  const scenes = game.scenes.filter((s) => !s.getFlag(MODULE_ID, "world")).sort((a, b) => a.name.localeCompare(b.name));
  for (const s of scenes) list.append(new Option(s.name, s.id, s.id === current?.id, s.id === current?.id));
  return foundry.applications.api.DialogV2.wait({
    window: { title: `Area map: ${defaultName(offset)}` },
    content: field("Or link an existing scene", list),
    buttons: [
      { action: "new", label: "New scene", icon: "fa-solid fa-plus" },
      {
        action: "link", label: "Link scene", icon: "fa-solid fa-link",
        callback: (event, button) => {
          const id = button.form.elements.scene.value;
          if (!id) ui.notifications.warn("Choose a scene to link.");
          return id || null;
        },
      },
    ],
    rejectClose: false,
  });
}

/** The chosen name, or null if cancelled. */
function askName(offset) {
  const input = el("input", { type: "text", name: "sceneName" });
  input.setAttribute("value", defaultName(offset));
  return foundry.applications.api.DialogV2.wait({
    window: { title: "New area map" },
    content: field("Scene name", input),
    buttons: [
      { action: "cancel", label: "Cancel", callback: () => null },
      {
        action: "create", label: "Create and open", default: true,
        callback: (event, button) => button.form.elements.sceneName.value.trim() || defaultName(offset),
      },
    ],
    rejectClose: false,
  });
}

let busy = false;

/**
 * Left-click opens the linked scene. With no link, or with `change` (right-click), ask what to do.
 * view() moves only this GM; players stay where they are.
 */
export async function useAreaMap(world, offset, { change = false } = {}) {
  if (!game.user.isGM || busy) return;
  const hex = { i: offset.i, j: offset.j };
  const current = areaScene(world, hex);
  if (current && !change) return current.view();
  busy = true;
  try {
    const choice = await choose(hex, current);
    if (!choice) return;
    if (choice !== "new") {
      await link(world, hex, choice);
      ui.notifications.info(`${defaultName(hex)} is linked to ${game.scenes.get(choice)?.name}.`);
      return;
    }
    const name = await askName(hex);
    if (!name) return;
    const made = await Scene.create({
      name,
      width: WIDE * SQUARE_PX,
      height: HIGH * SQUARE_PX,
      padding: 0,
      grid: { type: CONST.GRID_TYPES.SQUARE, size: SQUARE_PX, distance: 5, units: "ft" },
    });
    await link(world, hex, made.id);
    await made.view();
  } finally {
    busy = false;
  }
}
