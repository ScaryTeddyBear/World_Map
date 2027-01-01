// time-math.mjs - pure clock helpers (seconds of world time).
export const DAY = 86400;

export function clockParts(seconds) {
  const s = Math.floor(seconds);
  const day = Math.floor(s / DAY) + 1;
  const rem = ((s % DAY) + DAY) % DAY;
  return { day, hour: Math.floor(rem / 3600), minute: Math.floor((rem % 3600) / 60) };
}

/** "Day 7 - 12:00pm" */
export function formatClock(seconds) {
  const { day, hour, minute } = clockParts(seconds);
  return `Day ${day} - ${hour % 12 || 12}:${String(minute).padStart(2, "0")}${hour < 12 ? "am" : "pm"}`;
}

export const isDaytime = (hour) => hour >= 6 && hour < 18;

/** Seconds needed to travel `miles` at `mph`. */
export function travelSeconds(miles, mph) {
  if (!(miles > 0) || !(mph > 0)) return 0;
  return Math.round((miles / mph) * 3600);
}

/** "1d 6h 20m" (omits zero parts; "0m" if nothing). */
export function formatDuration(seconds) {
  let s = Math.round(Math.abs(seconds));
  const d = Math.floor(s / DAY); s -= d * DAY;
  const h = Math.floor(s / 3600); s -= h * 3600;
  const m = Math.round(s / 60);
  const parts = [];
  if (d) parts.push(`${d}d`);
  if (h) parts.push(`${h}h`);
  if (m || !parts.length) parts.push(`${m}m`);
  return parts.join(" ");
}
