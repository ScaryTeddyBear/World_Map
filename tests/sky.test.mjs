import assert from "node:assert";
import { sunDarkness, darknessAt } from "../scripts/sky-math.mjs";
assert.deepStrictEqual([0, 5, 7, 12, 19, 21].map(sunDarkness), [1, 1, 0.5, 0, 0.5, 1]);
assert.strictEqual(darknessAt(0, 0, 0.35), 1);
assert.strictEqual(darknessAt(0, 1, 0.35), 0.65);
assert.strictEqual(darknessAt(0, [0.5, 1], 0.35), 0.65);
assert.strictEqual(darknessAt(12, 1, 0.35), 0);
console.log("sky tests passed");

const { dialAngle, litPath } = await import("../scripts/dial.mjs");
assert.deepStrictEqual([6, 12, 18].map(dialAngle), [90, 0, -90]);
assert.strictEqual(litPath(1, 39), "");
console.log("dial tests passed");
