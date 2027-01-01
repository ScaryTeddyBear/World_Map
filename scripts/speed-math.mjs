// speed-math.mjs - turn a D&D 5e sheet speed into travel speed. Pure functions.
import { paceMph, cappedPace } from "./pace-math.mjs";

/** Feet per unit. Metric uses the table convention 9 m = 30 ft. */
export const FEET_PER_UNIT = { ft: 1, m: 10 / 3, mi: 5280, km: 3280.84 };
export const toFeet = (value, units = "ft") => value * (FEET_PER_UNIT[units] ?? 1);

/**
 * Combat speed in feet for a movement action, from dnd5e movement data
 * ({ speeds: { walk, fly, ... }, units } or the older flat { walk, fly, ... }).
 * Swimming and climbing without their own speed use half the walking speed (5e rule).
 */
export function creatureSpeedFeet(movement, action = "walk") {
  const speeds = movement?.speeds ?? movement ?? {};
  const num = (k) => { const n = Number(speeds[k]); return Number.isFinite(n) && n > 0 ? n : 0; };
  let v;
  switch (action) {
    case "fly": v = num("fly") || num("walk"); break;
    case "burrow": v = num("burrow") || num("walk"); break;
    case "swim": v = num("swim") || num("walk") / 2; break;
    case "climb": v = num("climb") || num("walk") / 2; break;
    case "crawl": v = num("walk") / 2; break;
    default: v = num("walk"); // walk, jump, and anything else
  }
  return toFeet(v, movement?.units ?? "ft");
}

/** A vehicle's travel speed in mph for the action (land, water, or air), or 0 if the sheet has none. */
export function vehicleMph(travel, action, movement) {
  const type = action === "swim" ? "water" : action === "fly" ? "air" : "land";
  const raw = Number(travel?.speeds?.[type]);
  if (Number.isFinite(raw) && raw > 0) return travel?.units === "kph" ? raw * 0.621371 : raw;
  const ft = creatureSpeedFeet(movement, action);
  return ft > 0 ? ft / 10 : 0; // feet per round / 10 = miles per hour
}

/**
 * How a token travels.
 *  kind "pace":  baseMph is its Normal pace speed; Fast and Slow scale it like everyone else.
 *  kind "fixed": a vehicle; baseMph is used as-is, no pace multiplier.
 * Groups, tokens with no actor, and anything with no usable speed use the world pace.
 */
export function buildProfile({ actorType, movement, travel, action = "walk" }) {
  const normal = paceMph("normal");
  const world = { kind: "pace", baseMph: normal, label: "world pace" };
  if (!actorType || actorType === "group") return world;
  if (actorType === "vehicle") {
    const mph = vehicleMph(travel, action, movement);
    return mph > 0 ? { kind: "fixed", baseMph: mph, label: "vehicle speed" } : world;
  }
  const ft = creatureSpeedFeet(movement, action);
  return ft > 0 ? { kind: "pace", baseMph: ft / 10, label: `${Math.round(ft)} ft ${action}` } : world;
}

/** Seconds to cover `steps` ({miles, speed, maxPace}) with a profile at the current pace. */
export function legSecondsWith(steps, profile, pace) {
  const normal = paceMph("normal");
  let hours = 0;
  for (const s of steps) {
    let mph = profile.kind === "fixed"
      ? profile.baseMph
      : profile.baseMph * (paceMph(cappedPace(pace, s.maxPace)) / normal);
    mph *= s.speed ?? 1;
    if (!(s.miles > 0) || !(mph > 0)) continue;
    hours += s.miles / mph;
  }
  return Math.round(hours * 3600);
}
