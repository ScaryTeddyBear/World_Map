// world.mjs - create the master scene and the party token.
// NOTE: written against the v14 docs, not yet run inside Foundry.
import { MODULE_ID } from "./const.mjs";

const GRID_SIZE = 20;       // px per hex: Foundry's minimum (CONST.GRID_MIN_SIZE)
const MILES_PER_HEX = 1;    // the real grid is the local tier: 1 hex = 1 mile
export const PX_PER_MILE = GRID_SIZE / MILES_PER_HEX; // 20

/** A blank scene: flat-top 1 mile hexes, 20 px each, native grid lines hidden (the overlay draws every tier). */
export async function createMasterScene({ name = "World", widthMiles = 4000, heightMiles = 2600 } = {}) {
  const scene = await Scene.create({
    name,
    width: Math.round(widthMiles * PX_PER_MILE),
    height: Math.round(heightMiles * PX_PER_MILE),
    padding: 0,
    backgroundColor: "#1d2b36",
    tokenVision: false,
    grid: { type: CONST.GRID_TYPES.HEXODDQ, size: GRID_SIZE, distance: MILES_PER_HEX, units: "mi", alpha: 0 },
    flags: { [MODULE_ID]: { world: true } },
  });
  await scene.view();
  return scene;
}

/** Use the zoom grid on any existing scene (that scene's own grid is treated as the 1 mile local tier). */
export async function flagScene(scene = canvas.scene, on = true) {
  return scene.setFlag(MODULE_ID, "world", on);
}

/** Put a "Party" token (no actor, so it uses the world pace) at the middle of the scene, on a hex. */
export async function placeParty(scene = canvas.scene) {
  if (!scene) return ui.notifications.warn("Open a scene first.");
  const d = scene.dimensions;
  const center = { x: d.sceneX + d.sceneWidth / 2, y: d.sceneY + d.sceneHeight / 2 };
  let pos = { x: center.x - scene.grid.size / 2, y: center.y - scene.grid.size / 2 };
  try {
    const tl = scene.grid.getTopLeftPoint(scene.grid.getOffset(center));
    if (Number.isFinite(tl?.x) && Number.isFinite(tl?.y)) pos = tl;
  } catch { /* keep the unsnapped position */ }
  if (!scene.getFlag(MODULE_ID, "world")) await flagScene(scene, true);
  const [token] = await scene.createEmbeddedDocuments("Token", [{
    name: "Party",
    x: pos.x, y: pos.y, width: 1, height: 1,
    texture: { src: "icons/svg/mystery-man.svg" },
    disposition: CONST.TOKEN_DISPOSITIONS.FRIENDLY,
  }]);
  return token;
}

export async function openCreateDialog() {
  if (!game.user.isGM) return ui.notifications.warn("Only a GM can create the master scene.");
  const content = `
    <div class="form-group"><label>Scene name</label><input type="text" id="bw-name" value="World"></div>
    <div class="form-group"><label>Width (miles)</label><input type="number" id="bw-w" value="4000" min="100" step="100"></div>
    <div class="form-group"><label>Height (miles)</label><input type="number" id="bw-h" value="2600" min="100" step="100"></div>
    <p class="hint">20 px per 1 mile hex (the real grid). 4000 x 2600 miles is an 80,000 x 52,000 px scene with no image. Use a smaller size if Foundry refuses it.</p>`;
  const result = await foundry.applications.api.DialogV2.prompt({
    window: { title: "Create Master Scene" },
    content,
    rejectClose: false,
    ok: {
      label: "Create",
      callback: (event, button) => {
        const f = button.form;
        return {
          name: f.querySelector("#bw-name").value || "World",
          widthMiles: Number(f.querySelector("#bw-w").value),
          heightMiles: Number(f.querySelector("#bw-h").value),
        };
      },
    },
  });
  if (!result) return;
  try {
    return await createMasterScene(result);
  } catch (err) {
    console.error(`${MODULE_ID} |`, err);
    ui.notifications.error(`Could not create the scene: ${err.message}`);
  }
}
