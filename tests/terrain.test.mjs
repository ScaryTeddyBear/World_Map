import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_TERRAINS as D, enterHex, tooLow } from "../scripts/terrain-math.mjs";

const by = (id) => D.find((x) => x.id === id);
const pc = (speeds, actorType = "character") => ({ actorType, movement: { speeds } });

test("water blocks without a swim speed, uses it otherwise", () => {
  assert.ok(enterHex(by("water"), "walk", pc({ walk: 30 })).blocked);
  assert.equal(enterHex(by("water"), "walk", pc({ walk: 30, swim: 20 })).action, "swim");
});
test("flying ignores ground terrain", () => {
  for (const x of D) assert.deepEqual(enterHex(x, "fly", pc({ fly: 60 })), { action: "fly", mult: 1 });
});
test("impassable blocks walkers; groups are not speed-checked", () => {
  assert.ok(enterHex(by("impassable"), "walk", pc({ walk: 30 })).blocked);
  assert.equal(enterHex(by("water"), "walk", pc({}, "group")).blocked, undefined);
});
test("ship with a water travel speed can sail", () => {
  const ship = { actorType: "vehicle", travel: { speeds: { water: 5 } } };
  assert.equal(enterHex(by("water"), "walk", ship).action, "swim");
});
test("a party crosses water only if every member can swim", () => {
  const party = (...m) => ({ actorType: "group", members: m });
  assert.equal(enterHex(by("water"), "walk", party(pc({ swim: 15 }), pc({ walk: 30 }))).need, "swim");
  assert.equal(enterHex(by("water"), "walk", party(pc({ swim: 15 }), pc({ swim: 20 }))).action, "swim");
});
test("flyers must be at or above the terrain height", () => {
  assert.equal(tooLow({ height: 50 }, 10), true);
  assert.equal(tooLow({ height: 50 }, 50), false);
  assert.equal(tooLow({}, 0), false);
});
