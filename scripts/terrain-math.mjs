// terrain-math.mjs - per-hex terrain rules, as pure functions (no Foundry).
export const SPEED_TYPES = { token: "Token's choice", walk: "Walk", burrow: "Burrow", climb: "Climb", fly: "Fly", swim: "Swim" };

const t = (id, name, color, speed, mult) => ({ id, name, color, speed, mult });
export const DEFAULT_TERRAINS = [
  t("normal", "Normal", "#878787", "token", 1),
  t("road", "Road", "#ba7517", "token", 1.5),
  t("difficult", "Difficult", "#639922", "token", 0.5),
  t("extreme", "Extreme", "#993c1d", "token", 0.25),
  t("water", "Water", "#378add", "swim", 1),
  t("impassable", "Impassable", "#2c2c2c", "token", 0),
];

/** Is a flyer below this terrain's height? Both are in feet; no height (or 0) never blocks. */
export const tooLow = (terrain, elevation) => terrain.height > 0 && (elevation ?? 0) < terrain.height;

export const hexKey = ({ i, j }) => `${i}_${j}`;

const positive = (v) => Number(v) > 0;

/** Does the sheet list this speed? Vehicles may list it as a water or air travel speed. */
function has(sheet, type) {
  // A party (group) token has a speed only if every member does.
  if (sheet.members) return sheet.members.every((m) => has(m, type));
  const speeds = sheet.movement?.speeds ?? sheet.movement ?? {};
  if (positive(speeds[type])) return true;
  const travelType = { swim: "water", fly: "air" }[type];
  return sheet.actorType === "vehicle" && positive(sheet.travel?.speeds?.[travelType]);
}

/**
 * What entering one hex does to one token: { action, mult } or { blocked: reason }.
 * Flying ignores ground terrain completely. Climb without a climb speed is left to the
 * 5e half-walk rule in speed-math.
 */
export function enterHex(terrain, action, sheet) {
  if (action === "fly") return { action, mult: 1 };
  if (!(terrain.mult > 0)) return { blocked: `${terrain.name} can't be entered` };
  const need = terrain.speed === "token" ? action : terrain.speed;
  const checked = sheet.actorType && (sheet.actorType !== "group" || sheet.members?.length > 0);
  const required = need === "swim" || (sheet.actorType !== "vehicle" && (need === "fly" || need === "burrow"));
  if (terrain.speed !== "token" && checked && required && !has(sheet, need)) {
    return { blocked: `${terrain.name} needs a ${need} speed`, need };
  }
  return { action: need, mult: terrain.mult };
}
