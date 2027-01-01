import { MODULE_ID } from "./const.mjs";
import { registerSettings } from "./settings.mjs";
import { GridOverlay } from "./grid-overlay.mjs";
import { BlankWorldHUD } from "./hud.mjs";
import { registerTravel } from "./travel.mjs";
import { registerRoundSocket, skipWaiting } from "./round.mjs";
import { registerBehaviors } from "./behaviors.mjs";
import { applyZoomLimit } from "./zoom-limit.mjs";
import { registerRestHook } from "./stats.mjs";
import { FogLayer, registerFog, revealAround, clearFog } from "./fog.mjs";
import { applyTokenScale, rescaleAllTokens } from "./token-scale.mjs";
import { createMasterScene, openCreateDialog, placeParty, flagScene } from "./world.mjs";

import { registerTerrain } from "./terrain.mjs";
import { ArtLayer } from "./art.mjs";
import { registerSky, setMoonProvider, refreshSky } from "./sky.mjs";

let pointerAttached = null;
function onPointerMove(event) {
  const overlay = GridOverlay.current;
  if (!overlay || !BlankWorldHUD.instance) return;
  const p = event.getLocalPosition(canvas.stage);
  BlankWorldHUD.instance.setCell(overlay.describe(p).text);
}

function detachPointer() {
  pointerAttached?.off("pointermove", onPointerMove);
  pointerAttached = null;
}

Hooks.once("init", () => {
  registerSky();
  registerSettings();
  registerBehaviors();
  registerTerrain();
  // High ceiling so the first draw allows deep zoom; the exact limit is set per world scene (zoom-limit.mjs).
  CONFIG.Canvas.maxZoom = Math.max(CONFIG.Canvas.maxZoom ?? 0, 64);

  const { ApplicationV2 } = foundry.applications.api;
  const launcher = (fn) => class extends ApplicationV2 { async render() { fn(); return this; } };
  game.settings.registerMenu(MODULE_ID, "createWorld", {
    name: "Create Master Scene",
    label: "Create Scene",
    hint: "Make a blank world scene with flat-top 10 mile hexes and the zoom-switching grid.",
    icon: "fa-solid fa-earth-americas",
    type: launcher(openCreateDialog),
    restricted: true,
  });
  game.settings.registerMenu(MODULE_ID, "placeParty", {
    name: "Place Party Token",
    label: "Place Party",
    hint: "Add a party token to the scene you are viewing. Moving it makes game time pass.",
    icon: "fa-solid fa-person-walking",
    type: launcher(() => placeParty()),
    restricted: true,
  });
});

const attempt = (label, fn) => {
  try { return fn(); } catch (err) { console.error(`${MODULE_ID} | ${label} failed`, err); }
};

async function drawHUD() {
  try {
    const hud = BlankWorldHUD.instance ?? new BlankWorldHUD();
    await hud.render({ force: true });
  } catch (err) {
    console.error(`${MODULE_ID} | the top bar failed to draw`, err);
    ui.notifications?.error("World Map: the top bar failed to draw. Press F12 and look for 'blank-world' in the console.");
  }
}

Hooks.once("ready", async () => {
  console.log(`${MODULE_ID} | ready`);
  attempt("api", () => {
    game.modules.get(MODULE_ID).api = {
      sky: { setMoonProvider, refresh: refreshSky },
      createMasterScene, placeParty, flagScene, skipWaiting,
      fog: { revealAround, clearFog },
      advance: (seconds) => game.time.advance(seconds),
      drawHUD,
      get overlay() { return GridOverlay.current; },
      get hud() { return BlankWorldHUD.instance; },
    };
  });
  await drawHUD();
  attempt("travel", registerTravel);
  attempt("round socket", registerRoundSocket);
  attempt("rest hook", registerRestHook);
  attempt("fog", registerFog);
});

const setup = () => {
  if (!document.getElementById("blank-world-hud")) drawHUD();
  applyZoomLimit();
  detachPointer();
  ArtLayer.attach();
  GridOverlay.attach();
  FogLayer.attach();
  if (GridOverlay.current) {
    canvas.stage.on("pointermove", onPointerMove);
    pointerAttached = canvas.stage;
  }
  BlankWorldHUD.instance?.refresh();
};

Hooks.on("canvasReady", setup);
Hooks.on("canvasPan", () => { ArtLayer.current?.update(); GridOverlay.current?.update(); if (GridOverlay.current) rescaleAllTokens(); });
Hooks.on("canvasTearDown", () => { detachPointer(); GridOverlay.teardown(); ArtLayer.teardown(); FogLayer.teardown(); });
Hooks.on("updateWorldTime", () => BlankWorldHUD.instance?.refresh());
Hooks.on(`${MODULE_ID}.tierChanged`, () => { rescaleAllTokens(); BlankWorldHUD.instance?.refresh(); });
Hooks.on("refreshToken", (token) => applyTokenScale(token));
let resizeTimer = null;
window.addEventListener("resize", () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(applyZoomLimit, 250); });
Hooks.on("updateScene", (scene, changes) => {
  if (scene.id !== canvas.scene?.id) return;
  const mine = changes.flags?.[MODULE_ID];
  if (!mine) return;
  if ("art" in mine) ArtLayer.current?.update();
  if ("world" in mine) setup();                 // the scene was flagged or unflagged
  else BlankWorldHUD.instance?.refresh();       // the travel round changed
});

// A Travel Terrain behavior remembers the zoom level it was added at (you can change it in the behavior).

// Keep the travel-stats panel current.
Hooks.on("controlToken", () => BlankWorldHUD.instance?.refresh());
Hooks.on("updateActor", (actor, changes) => {
  if (foundry.utils.hasProperty(changes, `flags.${MODULE_ID}`)) BlankWorldHUD.instance?.refresh();
});
