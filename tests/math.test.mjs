import assert from "node:assert/strict";
import { TIERS, hexCenter, hexCorners, pointToHex, visibleHexRange, squareLines, squareCell, columnLabel, SQRT3 } from "../scripts/grid-math.mjs";
import { clockParts, formatClock, travelSeconds, formatDuration, isDaytime } from "../scripts/time-math.mjs";

// --- tiers are chosen by how many miles fit on screen top to bottom
import { chooseTierByView, maxZoomFor } from "../scripts/grid-math.mjs";
const view = (v) => chooseTierByView(TIERS, v).id;
assert.equal(view(2600), "world"); assert.equal(view(201), "world");
assert.equal(view(200), "world");    // one 200 mile square fills the screen: still the World tier's deepest zoom
assert.equal(view(199.9), "region"); // zoom in any further and the 10 mile hexes take over
assert.equal(view(36), "region");
assert.equal(view(20), "region");    // 2 region hexes = 20 local hexes: the widest view of the Local tier
assert.equal(view(19.9), "local");
assert.equal(view(3.5), "local"); assert.equal(view(1), "local");
// deepest zoom: 3.5 local hexes fill the screen, for any screen height (scene = 20 px per mile)
const ppm = 20;
for (const H of [800, 1000, 1440]) {
  const z = maxZoomFor(TIERS, H, ppm);
  assert.ok(Math.abs(H / z / ppm - 3.5) < 1e-9, `H=${H}`);
}
assert.ok(Math.abs(maxZoomFor(TIERS, 1000, 20) - 1000 / 70) < 1e-9);
// zoom where the tiers hand over (screen 1000 px): world->region 0.25, region->local 2.5
assert.ok(Math.abs(1000 / 200 / ppm - 0.25) < 1e-12);
assert.ok(Math.abs(1000 / 20 / ppm - 2.5) < 1e-12);

// --- jumping to a tier lands inside it
import { tierEntryMiles } from "../scripts/grid-math.mjs";
assert.equal(tierEntryMiles(TIERS, "world"), null);                       // World = fit the whole scene
assert.equal(tierEntryMiles(TIERS, "region"), 190);
assert.equal(tierEntryMiles(TIERS, "local"), 19);
assert.equal(chooseTierByView(TIERS, tierEntryMiles(TIERS, "region")).id, "region");
assert.equal(chooseTierByView(TIERS, tierEntryMiles(TIERS, "local")).id, "local");

// --- token size: never smaller on screen than 1/20 of the screen height
import { tokenFactor } from "../scripts/grid-math.mjs";
const hexPx = 20, scr = 1000, widest = scr / (20 * ppm); // 2.5
assert.ok(Math.abs(tokenFactor(widest, hexPx, scr) - 1) < 1e-12);   // at the Local widest view: real size
assert.equal(tokenFactor(5, hexPx, scr), 1);                         // zoomed in: real size
assert.equal(tokenFactor(14.28, hexPx, scr), 1);
for (const z of [1.25, 0.25, 0.019, 0.005]) {                        // zoomed out: constant 50 px on screen
  assert.ok(Math.abs(tokenFactor(z, hexPx, scr) * z * hexPx - scr / 20) < 1e-9, `zoom ${z}`);
}
assert.ok(Math.abs(tokenFactor(1.25, hexPx, scr) - 2) < 1e-12);

// --- hex geometry
for (const size of [10, 100, 37.5]) {
  for (const [ox, oy] of [[0, 0], [123.4, -56.7]]) {
    for (let col = -6; col <= 6; col++) for (let row = -6; row <= 6; row++) {
      const c = hexCenter(col, row, size, ox, oy);
      assert.deepEqual(pointToHex(c.x, c.y, size, ox, oy), { col, row }, `center ${col},${row} @${size}`);
      // points slightly toward each corner stay inside the hex
      for (const k of hexCorners(c.x, c.y, size)) {
        const p = { x: c.x + (k.x - c.x) * 0.9, y: c.y + (k.y - c.y) * 0.9 };
        assert.deepEqual(pointToHex(p.x, p.y, size, ox, oy), { col, row }, `corner ${col},${row}`);
      }
    }
  }
}
// neighbor spacing equals size; corner radius = size/sqrt3
const a = hexCenter(0, 0, 10), b = hexCenter(0, 1, 10), c = hexCenter(1, 0, 10);
assert.ok(Math.abs(Math.hypot(b.x - a.x, b.y - a.y) - 10) < 1e-9);
assert.ok(Math.abs(Math.hypot(c.x - a.x, c.y - a.y) - 10) < 1e-9);
assert.ok(Math.abs(Math.hypot(hexCorners(0, 0, 10)[0].x, hexCorners(0, 0, 10)[0].y) - 10 / SQRT3) < 1e-9);

// visible range covers every hex whose area touches the rect (brute force)
const rect = { x0: 41, y0: -33, x1: 190, y1: 77 }, size = 13, ox = 5, oy = 9;
const rg = visibleHexRange(rect, size, ox, oy);
for (let col = -40; col <= 80; col++) for (let row = -40; row <= 80; row++) {
  const ctr = hexCenter(col, row, size, ox, oy);
  const touches = hexCorners(ctr.x, ctr.y, size).some((p) => p.x >= rect.x0 && p.x <= rect.x1 && p.y >= rect.y0 && p.y <= rect.y1)
    || (ctr.x >= rect.x0 && ctr.x <= rect.x1 && ctr.y >= rect.y0 && ctr.y <= rect.y1);
  if (touches) assert.ok(col >= rg.c0 && col <= rg.c1 && row >= rg.r0 && row <= rg.r1, `hex ${col},${row} outside range`);
}

// --- squares
const sl = squareLines({ x0: 0, y0: 0, x1: 450, y1: 210 }, 100, 0, 0);
assert.deepEqual(sl.xs, [0, 100, 200, 300, 400]); assert.deepEqual(sl.ys, [0, 100, 200]);
assert.deepEqual(squareCell(250, 199, 100), { col: 2, row: 1 });
assert.deepEqual(squareCell(-1, 0, 100), { col: -1, row: 0 });
assert.deepEqual([0, 25, 26, 27, 51, 52].map(columnLabel), ["A", "Z", "AA", "AB", "AZ", "BA"]);

// --- time
assert.equal(formatClock(0), "Day 1 - 12:00am");
assert.equal(formatClock(6 * 86400 + 12 * 3600), "Day 7 - 12:00pm");
assert.equal(formatClock(13 * 3600 + 5 * 60), "Day 1 - 1:05pm");
assert.equal(formatClock(-3600), "Day 0 - 11:00pm");
assert.deepEqual(clockParts(86400 + 3661), { day: 2, hour: 1, minute: 1 });
assert.equal(travelSeconds(10, 3), 12000);
assert.equal(travelSeconds(0, 3), 0); assert.equal(travelSeconds(10, 0), 0); assert.equal(travelSeconds(-5, 3), 0);
assert.equal(formatDuration(12000), "3h 20m"); assert.equal(formatDuration(0), "0m");
assert.equal(formatDuration(86400 + 6 * 3600 + 1200), "1d 6h 20m");
assert.ok(isDaytime(6) && isDaytime(17) && !isDaytime(18) && !isDaytime(5));
console.log("all math tests passed");

// --- pace + terrain (tests/pace section)
import { PACES, paceMph, cappedPace, combineTerrain, legSeconds, paceSummary } from "../scripts/pace-math.mjs";
assert.equal(paceMph("fast"), 4); assert.equal(paceMph("normal"), 3); assert.equal(paceMph("slow"), 2);
// 8 hour days: 32 / 24 / 16 miles
assert.equal(paceMph("fast") * 8, 32); assert.equal(paceMph("normal") * 8, 24); assert.equal(paceMph("slow") * 8, 16);
assert.equal(legSeconds([{ miles: 32 }], "fast"), 8 * 3600); assert.equal(legSeconds([{ miles: 16 }], "slow"), 8 * 3600);
assert.equal(paceMph("bogus"), 3);
// 24 miles at normal pace = one 8 hour day
assert.equal(legSeconds([{ miles: 24 }], "normal"), 8 * 3600);
// the book's example: 30 miles of difficult terrain (x0.5) at normal pace = 20 hours
assert.equal(legSeconds([{ miles: 30, speed: 0.5 }], "normal"), 20 * 3600);
// three 10 mile hexes: plains, mountains (x0.5), plains = 3h20 + 6h40 + 3h20 = 13h20
assert.equal(legSeconds([{ miles: 10 }, { miles: 10, speed: 0.5 }, { miles: 10 }], "normal"), (13 * 60 + 20) * 60);
// fast pace is quicker, slow pace slower
assert.equal(legSeconds([{ miles: 12 }], "fast"), 3 * 3600);
assert.equal(legSeconds([{ miles: 12 }], "slow"), 6 * 3600);
// pace cap: fast is held to normal in terrain capped at normal; slow stays slow
assert.equal(cappedPace("fast", "normal"), "normal"); assert.equal(cappedPace("slow", "normal"), "slow");
assert.equal(cappedPace("fast", ""), "fast"); assert.equal(cappedPace("fast", "slow"), "slow");
assert.equal(legSeconds([{ miles: 12, maxPace: "normal" }], "fast"), 4 * 3600);
// combining overlapping terrain
assert.deepEqual(combineTerrain([]), { speed: 1, maxPace: "" });
assert.deepEqual(combineTerrain([{ speed: 0.5, maxPace: "" }, { speed: 0.5, maxPace: "normal" }, { speed: 1, maxPace: "slow" }]), { speed: 0.25, maxPace: "slow" });
// zero / negative / empty steps cost nothing
assert.equal(legSeconds([], "normal"), 0); assert.equal(legSeconds([{ miles: 0 }, { miles: -3 }], "normal"), 0);
assert.equal(paceSummary("normal"), "Normal \u2022 3 mph (24 mi/day)");
assert.equal(paceSummary("fast"), "Fast \u2022 4 mph (32 mi/day)");
assert.equal(paceSummary("slow"), "Slow \u2022 2 mph (16 mi/day)");
console.log("pace tests passed");

// --- detail levels and per-mile sampling
import { resolveTerrain, samplePath } from "../scripts/pace-math.mjs";
// a local road (x1) overrides coarse mountains (x0.5) underneath it
assert.deepEqual(resolveTerrain([{ level: "world", speed: 0.5, maxPace: "" }, { level: "local", speed: 1, maxPace: "" }]), { speed: 1, maxPace: "" });
// same level combines; finer level beats coarser regardless of order
assert.deepEqual(resolveTerrain([{ level: "region", speed: 0.5 }, { level: "region", speed: 0.5 }, { level: "world", speed: 0.1 }]), { speed: 0.25, maxPace: "" });
assert.deepEqual(resolveTerrain([{ level: "local", speed: 0.5, maxPace: "slow" }, { level: "world", speed: 1 }]), { speed: 0.5, maxPace: "slow" });
assert.deepEqual(resolveTerrain([{ speed: 0.5 }, { level: "world", speed: 0.5 }]), { speed: 0.25, maxPace: "" }); // blank level = world
assert.deepEqual(resolveTerrain([]), { speed: 1, maxPace: "" });

// two hex hops of 10 miles (100 px per 10 mi): 20 one-mile samples, midpoints along the line
const hops = samplePath([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 200, y: 0 }], { pxPerMile: 10, segmentMiles: 10 });
assert.equal(hops.length, 20);
assert.ok(hops.every((p) => Math.abs(p.miles - 1) < 1e-9));
assert.ok(Math.abs(hops[0].x - 5) < 1e-9 && Math.abs(hops[19].x - 195) < 1e-9);
assert.equal(hops.reduce((n, p) => n + p.miles, 0), 20);
// straight line of 2.5 miles splits into 3 equal pieces
const part = samplePath([{ x: 0, y: 0 }, { x: 25, y: 0 }], { pxPerMile: 10 });
assert.equal(part.length, 3); assert.ok(Math.abs(part[0].miles - 2.5 / 3) < 1e-9);
assert.deepEqual(samplePath([{ x: 3, y: 3 }], { pxPerMile: 10 }), []);
// terrain changes mid-hex: 4 miles at x0.5 then 6 normal, normal pace -> 4/1.5 + 6/3 = 4h40m
const mixed = [...Array(4).fill({ miles: 1, speed: 0.5 }), ...Array(6).fill({ miles: 1, speed: 1 })];
assert.equal(legSeconds(mixed, "normal"), (4 * 60 + 40) * 60);
console.log("level + sampling tests passed");
