// pace-math.mjs - 5e travel pace and terrain, as pure functions.
export const HOURS_PER_DAY = 8; // travel hours in a day

/** Speeds in miles per hour: 4 / 3 / 2 mph = 32 / 24 / 16 miles per 8 hour day. */
export const PACES = {
  slow:   { label: "Slow",   perHour: 2, note: "Can use stealth" },
  normal: { label: "Normal", perHour: 3, note: "No trade-off" },
  fast:   { label: "Fast",   perHour: 4, note: "-5 penalty to passive Perception" },
};
export const PACE_ORDER = ["slow", "normal", "fast"];

/** Miles per hour for a pace. */
export function paceMph(pace) {
  return (PACES[pace] ?? PACES.normal).perHour;
}

/** The pace actually used: never faster than the terrain's cap ("" = no cap). */
export function cappedPace(pace, cap) {
  if (!cap) return pace;
  return PACE_ORDER.indexOf(pace) <= PACE_ORDER.indexOf(cap) ? pace : cap;
}

/** Merge the terrain behaviors covering one hex: speeds multiply, the slowest pace cap wins. */
export function combineTerrain(list) {
  let speed = 1;
  let maxPace = "";
  for (const t of list) {
    speed *= t.speed;
    if (t.maxPace && (!maxPace || PACE_ORDER.indexOf(t.maxPace) < PACE_ORDER.indexOf(maxPace))) maxPace = t.maxPace;
  }
  return { speed, maxPace };
}

/**
 * Seconds to travel a list of steps. Each step is { miles, speed, maxPace } (terrain of the hex entered).
 * Summed as hours first, rounded once at the end.
 */
export function legSeconds(steps, pace) {
  let hours = 0;
  for (const s of steps) {
    const mph = paceMph(cappedPace(pace, s.maxPace)) * (s.speed ?? 1);
    if (!(s.miles > 0) || !(mph > 0)) continue;
    hours += s.miles / mph;
  }
  return Math.round(hours * 3600);
}

/** "24 mi/day" style summary for the HUD. */
export function paceSummary(pace) {
  const mph = paceMph(pace);
  return `${PACES[pace].label} \u2022 ${Math.round(mph * 100) / 100} mph (${Math.round(mph * HOURS_PER_DAY)} mi/day)`;
}

export const LEVEL_ORDER = ["world", "region", "local"]; // coarse to fine
const levelRank = (l) => Math.max(0, LEVEL_ORDER.indexOf(l)); // blank/unknown counts as world

/**
 * Terrain at one point from every behavior covering it. The most detailed level wins outright;
 * behaviors at that same level combine (speeds multiply, slowest pace cap wins).
 * entries: [{ level, speed, maxPace }]
 */
export function resolveTerrain(entries) {
  if (!entries.length) return { speed: 1, maxPace: "" };
  const best = Math.max(...entries.map((e) => levelRank(e.level)));
  return combineTerrain(entries.filter((e) => levelRank(e.level) === best));
}

/**
 * Cut a polyline into pieces of at most `stepMiles` and return each piece's midpoint and length.
 * If `segmentMiles` is given, every segment is that many miles long (a hex step is exactly one grid distance).
 */
export function samplePath(points, { pxPerMile, stepMiles = 1, segmentMiles = null }) {
  const out = [];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    const lenMi = segmentMiles ?? Math.hypot(b.x - a.x, b.y - a.y) / pxPerMile;
    if (!(lenMi > 0)) continue;
    const n = Math.max(1, Math.ceil(lenMi / stepMiles - 1e-9));
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n;
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, miles: lenMi / n });
    }
  }
  return out;
}
