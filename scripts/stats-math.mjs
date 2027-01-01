// stats-math.mjs - per-character travel stats, as pure functions.
// Stats: { restAt: worldTimeSeconds|null, seconds: travelSecondsSinceRest, miles: milesSinceRest }
import { formatDuration, formatClock } from "./time-math.mjs";

export const emptyStats = () => ({ restAt: null, seconds: 0, miles: 0 });

export function addTravel(stats, miles, seconds) {
  return {
    restAt: stats.restAt ?? null,
    seconds: stats.seconds + (seconds > 0 ? seconds : 0),
    miles: stats.miles + (miles > 0 ? miles : 0),
  };
}

/** A long rest: remember when, and start the counters again. */
export const recordRest = (now) => ({ restAt: now, seconds: 0, miles: 0 });

const hours = (s) => (s < 60 ? "0h" : formatDuration(s));

/** The four rows for the panel. */
export function summarize(stats, now) {
  const rested = stats.restAt !== null && stats.restAt !== undefined;
  return [
    { label: "Since Last Rest", value: rested ? hours(Math.max(0, now - stats.restAt)) : "Not Recorded" },
    { label: "Time Traveled", value: hours(stats.seconds) },
    { label: "Hexes Crossed", value: String(Math.round(stats.miles)) },
    { label: "Rested At", value: rested ? formatClock(stats.restAt) : "Not Recorded" },
  ];
}

export function parseStats(raw) {
  try {
    const s = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!s || typeof s !== "object") return emptyStats();
    return {
      restAt: Number.isFinite(s.restAt) ? s.restAt : null,
      seconds: Number.isFinite(s.seconds) ? s.seconds : 0,
      miles: Number.isFinite(s.miles) ? s.miles : 0,
    };
  } catch { return emptyStats(); }
}
