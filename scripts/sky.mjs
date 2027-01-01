// sky.mjs - the world map's light follows world time. Nothing is saved to the scene.
// NOTE: written against the Foundry API docs, not yet run inside Foundry.
import { MODULE_ID } from "./const.mjs";
import { drawDial } from "./dial.mjs";
import { darknessAt } from "./sky-math.mjs";

const NIGHT_COLOR = 0x05070d;
let moonProvider = null;
let shownTime = null;
let frame = null;

const onWorldMap = () => !!canvas?.scene?.getFlag(MODULE_ID, "world");
const enabled = () => onWorldMap() && game.settings.get(MODULE_ID, "dayNight");

/** For a calendar module: fn(worldTime) returns the lit fraction (0-1) of one moon, or an array of them. */
export function setMoonProvider(fn) {
  moonProvider = typeof fn === "function" ? fn : null;
  refreshSky();
}

function moonAt(time) {
  try { return moonProvider?.(time) ?? 0; }
  catch (err) { console.error(`${MODULE_ID} | moon provider failed`, err); return 0; }
}

/** The hour and moons being shown right now (part way through a sweep while animating). */
function skyNow() {
  const time = shownTime ?? game.time.worldTime;
  const calendar = game.time.calendar;
  const c = calendar.timeToComponents(time);
  const { hoursPerDay, minutesPerHour } = calendar.days;
  const hour = ((c.hour + c.minute / minutesPerHour) / hoursPerDay) * 24;
  // A moon is a lit fraction (0-1), or { lit, waxing } so the dial can draw it the right way round.
  const moons = moonProvider ? [moonAt(time)].flat().map((m) => (typeof m === "number" ? { lit: m } : m)) : [];
  return { hour, moons };
}

function darkness() {
  const { hour, moons } = skyNow();
  return darknessAt(hour, moons.map((m) => m.lit), game.settings.get(MODULE_ID, "fullMoonLight"));
}

export function updateDial() {
  const { hour, moons } = skyNow();
  const moon = [...moons].sort((a, b) => b.lit - a.lit)[0];
  let phase = null;
  if (moon) {
    const half = Math.acos(1 - 2 * Math.min(1, Math.max(0, moon.lit))) / (2 * Math.PI);
    phase = moon.waxing === false ? 1 - half : half;
  }
  drawDial(hour, phase);
}

export function refreshSky() {
  updateDial();
  if (canvas?.ready) canvas.environment.initialize();
}

/** Sweep the light from the old time to the new one (at most one day of it). */
function animateTo(target, from) {
  cancelAnimationFrame(frame);
  const day = game.time.calendar.days;
  const perDay = day.hoursPerDay * day.minutesPerHour * day.secondsPerMinute;
  const start = Math.max(target - perDay, Math.min(target + perDay, from));
  const duration = 600 + 1400 * Math.min(1, Math.abs(target - start) / perDay);
  shownTime = start;
  const t0 = performance.now();
  let last = 0;
  const step = (now) => {
    const k = Math.min(1, (now - t0) / duration);
    shownTime = k < 1 ? start + (target - start) * k : null;
    if (k === 1 || now - last > 80) { last = now; if (enabled()) refreshSky(); else updateDial(); }
    if (k < 1) frame = requestAnimationFrame(step);
  };
  frame = requestAnimationFrame(step);
}

export function registerSky() {
  game.settings.register(MODULE_ID, "dayNight", {
    name: "Day and night", hint: "The world map's light follows the game clock.",
    scope: "world", config: true, type: Boolean, default: true, onChange: refreshSky,
  });
  game.settings.register(MODULE_ID, "fullMoonLight", {
    name: "Full moon brightness", hint: "How much a full moon lifts the night. 0 is black. Needs moon phases from a calendar module.",
    scope: "world", config: true, type: Number, default: 0.35,
    range: { min: 0, max: 1, step: 0.05 }, onChange: refreshSky,
  });

  Hooks.on("configureCanvasEnvironment", (config) => {
    if (!enabled() || canvas.scene.environment.darknessLevelLock) return;
    config.environment = foundry.utils.mergeObject(config.environment ?? {}, { darknessLevel: darkness() }, { inplace: false });
    config.darknessColor = NIGHT_COLOR;
  });

  let prior = null;
  Hooks.once("ready", () => { prior = game.time.worldTime; });
  Hooks.on("canvasReady", () => { cancelAnimationFrame(frame); shownTime = null; if (enabled()) refreshSky(); });
  Hooks.on("updateWorldTime", (worldTime) => {
    const from = shownTime ?? prior ?? worldTime;
    prior = worldTime;
    animateTo(worldTime, from);
  });
}
