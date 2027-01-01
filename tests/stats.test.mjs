import assert from "node:assert/strict";
import { emptyStats, addTravel, recordRest, summarize, parseStats } from "../scripts/stats-math.mjs";

const H = 3600, D = 86400;
// brand new character
let s = emptyStats();
assert.deepEqual(summarize(s, 0).map((r) => r.value), ["Not Recorded", "0h", "0", "Not Recorded"]);
// travel adds up (hexes = 1 mile each)
s = addTravel(s, 10, 3 * H + 20 * 60);
s = addTravel(s, 14, 4 * H + 40 * 60);
assert.equal(s.miles, 24); assert.equal(s.seconds, 8 * H);
assert.deepEqual(summarize(s, 8 * H).map((r) => r.value), ["Not Recorded", "8h", "24", "Not Recorded"]);
// bad numbers are ignored
assert.deepEqual(addTravel(s, -5, -100), s);
// a long rest records when and resets the counters
s = recordRest(2 * D + 6 * H);
assert.deepEqual(s, { restAt: 2 * D + 6 * H, seconds: 0, miles: 0 });
assert.deepEqual(summarize(s, 2 * D + 6 * H).map((r) => r.value), ["0h", "0h", "0", "Day 3 - 6:00am"]);
// then more travel, and time since rest keeps counting
s = addTravel(s, 30, 10 * H);
assert.deepEqual(summarize(s, 3 * D + 8 * H).map((r) => r.value), ["1d 2h", "10h", "30", "Day 3 - 6:00am"]);
assert.equal(summarize(s, 1).find((r) => r.label === "Since Last Rest").value, "0h");   // clock behind the rest: never negative
// stored flags parse safely
assert.deepEqual(parseStats(JSON.stringify(s)), s);
for (const bad of [undefined, null, "", "{", "[]", 5]) assert.deepEqual(parseStats(bad), emptyStats(), String(bad));
assert.deepEqual(parseStats('{"restAt":null,"seconds":"x","miles":4}'), { restAt: null, seconds: 0, miles: 4 });
console.log("stats tests passed");
