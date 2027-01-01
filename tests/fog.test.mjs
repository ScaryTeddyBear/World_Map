import assert from "node:assert/strict";
import { FogStore, cellsWithin, revealPath, CHUNK, bytesToBase64, base64ToBytes } from "../scripts/fog-math.mjs";

// storage
const s = new FogStore();
assert.equal(s.has(5, 7), false);
assert.equal(s.add(5, 7), true); assert.equal(s.add(5, 7), false);   // second time is not new
assert.equal(s.has(5, 7), true); assert.equal(s.has(5, 8), false);
assert.equal(s.count, 1);
// cells in several chunks, including negative coordinates and the chunk edges
const cells = [{ i: 0, j: 0 }, { i: 63, j: 63 }, { i: 64, j: 64 }, { i: 64, j: 0 }, { i: -1, j: -1 }, { i: -64, j: 130 }, { i: 2599, j: 3999 }];
const changed = s.addMany(cells);
assert.equal(s.count, 1 + cells.length);
for (const c of cells) assert.equal(s.has(c.i, c.j), true, JSON.stringify(c));
assert.ok(changed.has("0_0") && changed.has("1_1") && changed.has("-1_-1"));
assert.equal(s.addMany(cells).size, 0);                                   // nothing new, nothing to save
const back = [...s.cells()].map((c) => `${c.i},${c.j}`).sort();
assert.deepEqual(back, [...cells, { i: 5, j: 7 }].map((c) => `${c.i},${c.j}`).sort());

// save and load through base64 (what is stored in the user flags)
const flags = {};
for (const key of s.chunks.keys()) flags[key] = s.serializeChunk(key);
const loaded = FogStore.fromFlags(flags);
assert.equal(loaded.count, s.count);
for (const c of cells) assert.equal(loaded.has(c.i, c.j), true);
assert.equal(flags["0_0"].length, 684);                                   // 512 bytes -> 684 base64 characters
assert.deepEqual(base64ToBytes(bytesToBase64(new Uint8Array([0, 1, 255, 128]))), new Uint8Array([0, 1, 255, 128]));
// bad saved data is ignored, not fatal
const odd = FogStore.fromFlags({ "0_0": "!!!", "1_1": "AAAA", "x": flags["0_0"], "3_3": flags["0_0"] });
assert.equal(odd.chunks.has("3_3"), true); assert.equal(odd.chunks.size, 1);
assert.equal(FogStore.fromFlags(undefined).count, 0);
assert.equal(CHUNK, 64);

// reveal shapes (odd-q hex layout: odd columns shoved down; cell = { i: row, j: col })
const neighbors = ({ i: row, j: col }) => (col % 2 === 0
  ? [[-1, 0], [1, 0], [-1, 1], [0, 1], [-1, -1], [0, -1]]
  : [[-1, 0], [1, 0], [0, 1], [1, 1], [0, -1], [1, -1]]).map(([dr, dc]) => ({ i: row + dr, j: col + dc }));
const keyOf = (c) => `${c.i},${c.j}`;
assert.equal(cellsWithin({ i: 10, j: 10 }, 0, neighbors).length, 1);
assert.equal(cellsWithin({ i: 10, j: 10 }, 1, neighbors).length, 7);      // the hex and its 6 neighbors
assert.equal(cellsWithin({ i: 10, j: 11 }, 1, neighbors).length, 7);      // odd column too
assert.equal(cellsWithin({ i: 10, j: 10 }, 2, neighbors).length, 19);
assert.equal(cellsWithin({ i: 10, j: 10 }, 3, neighbors).length, 37);
assert.equal(revealPath([{ i: 10, j: 10 }], neighbors).length, 7);
const adj = neighbors({ i: 10, j: 10 })[0];
assert.equal(revealPath([{ i: 10, j: 10 }, adj], neighbors).length, 10);  // two touching hexes share 4 cells
// a 5 hex straight walk down a column: every step is revealed with its neighbors
const walk = [0, 1, 2, 3, 4].map((k) => ({ i: 10 + k, j: 10 }));
const seen = new Set(revealPath(walk, neighbors).map(keyOf));
for (const c of walk) assert.ok(seen.has(keyOf(c)));
for (const c of walk) for (const n of neighbors(c)) assert.ok(seen.has(keyOf(n)));
assert.equal(new Set(revealPath(walk, neighbors).map(keyOf)).size, revealPath(walk, neighbors).length);
console.log("fog tests passed");
