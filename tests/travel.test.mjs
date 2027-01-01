import assert from "node:assert/strict";
import { creatureSpeedFeet, vehicleMph, buildProfile, legSecondsWith, toFeet } from "../scripts/speed-math.mjs";
import { emptyRound, recordMove, recordStay, pendingPlayers, stepRound } from "../scripts/round-math.mjs";

const H = 3600, D = 86400;
const tenMiles = (n, extra = {}) => Array.from({ length: n * 10 }, () => ({ miles: 1, speed: 1, ...extra }));

// --- speeds from the sheet (30 ft walk = Normal = 3 mph)
const human = { speeds: { walk: 30, fly: 0, swim: 0 }, units: "ft" };
assert.equal(creatureSpeedFeet(human, "walk"), 30);
assert.equal(creatureSpeedFeet(human, "swim"), 15);   // half walk, no swim speed
assert.equal(creatureSpeedFeet(human, "climb"), 15);
assert.equal(creatureSpeedFeet(human, "crawl"), 15);
assert.equal(creatureSpeedFeet(human, "fly"), 30);    // no fly speed: falls back to walk
assert.equal(creatureSpeedFeet({ speeds: { walk: 30, fly: 60 } }, "fly"), 60);
assert.equal(creatureSpeedFeet({ walk: 40 }, "walk"), 40);                    // older flat layout
assert.ok(Math.abs(creatureSpeedFeet({ speeds: { walk: 9 }, units: "m" }, "walk") - 30) < 1e-9); // 9 m = 30 ft
assert.equal(toFeet(1, "mi"), 5280);

// individual token: 30 ft is exactly the world's Normal pace
const pcProfile = buildProfile({ actorType: "character", movement: human, action: "walk" });
assert.deepEqual([pcProfile.kind, pcProfile.baseMph], ["pace", 3]);
assert.equal(legSecondsWith(tenMiles(2.4), pcProfile, "normal"), 8 * H);          // 24 miles = 8 h
// a 60 ft horse is twice as fast at every pace
const horse = buildProfile({ actorType: "npc", movement: { speeds: { walk: 60 } }, action: "walk" });
assert.equal(horse.baseMph, 6);
assert.equal(legSecondsWith(tenMiles(2.4), horse, "normal"), 4 * H);
assert.equal(legSecondsWith(tenMiles(2.4), horse, "fast"), 3 * H);                 // x4/3
assert.equal(legSecondsWith(tenMiles(2.4), horse, "slow"), 6 * H);                 // x2/3
// terrain: x0.5 doubles the time; a pace cap holds Fast to Normal
assert.equal(legSecondsWith([{ miles: 30, speed: 0.5 }], pcProfile, "normal"), 20 * H);
assert.equal(legSecondsWith([{ miles: 12, speed: 1, maxPace: "normal" }], pcProfile, "fast"), 4 * H);
// group / no actor use the world pace
for (const t of [undefined, "group"]) {
  const g = buildProfile({ actorType: t });
  assert.equal(legSecondsWith(tenMiles(3.2), g, "fast"), 8 * H);                   // 32 miles at Fast
  assert.equal(legSecondsWith(tenMiles(1.6), g, "slow"), 8 * H);                   // 16 miles at Slow
}
// vehicles: sheet mph, NO pace multiplier, but terrain still applies
const ship = buildProfile({ actorType: "vehicle", travel: { speeds: { land: 0, water: 5 }, units: "mph" }, movement: {}, action: "swim" });
assert.deepEqual([ship.kind, ship.baseMph], ["fixed", 5]);
for (const pace of ["slow", "normal", "fast"]) assert.equal(legSecondsWith(tenMiles(1), ship, pace), 2 * H);
assert.equal(legSecondsWith([{ miles: 10, speed: 0.5 }], ship, "fast"), 4 * H);
assert.ok(Math.abs(vehicleMph({ speeds: { land: 10 }, units: "kph" }, "walk", {}) - 6.21371) < 1e-6);
assert.equal(vehicleMph({ speeds: {} }, "walk", { speeds: { walk: 40 } }), 4);      // falls back to sheet speed / 10
assert.deepEqual(buildProfile({ actorType: "vehicle", travel: {}, movement: {} }), { kind: "pace", baseMph: 3, label: "world pace" });
assert.equal(buildProfile({ actorType: "character", movement: { speeds: { walk: 0 } } }).label, "world pace");

// --- the "everyone moves or stays" round
const owners = { A: ["alice"], B: ["bob"], N: [] };
const players = ["alice", "bob"];
let s = emptyRound();
// Alice moves two days, Bob moves one day (from t=0)
s = recordMove(s, { tokenId: "A", until: 2 * D, owners: owners.A });
assert.deepEqual(pendingPlayers(s, players), ["bob"]);            // Bob must still move or stay
s = recordMove(s, { tokenId: "B", until: 1 * D, owners: owners.B });
assert.deepEqual(pendingPlayers(s, players), []);                 // now time can advance
let st = stepRound(s, 0, owners);
assert.equal(st.delta, D); assert.deepEqual(st.finished, ["B"]); assert.equal(st.ended, false);
assert.deepEqual(pendingPlayers(st.state, players), ["bob"]);     // paused at day 1: Bob chooses again
// Bob moves again for one more day -> both end at day 2
let s2 = recordMove(st.state, { tokenId: "B", until: 2 * D, owners: owners.B });
let st2 = stepRound(s2, D, owners);
assert.equal(st2.delta, D); assert.deepEqual(st2.finished.sort(), ["A", "B"]); assert.equal(st2.ended, true);
assert.deepEqual(st2.state, emptyRound());
// ... or Bob stays: time still runs to day 2 for Alice
let s3 = recordStay(st.state, "bob");
assert.deepEqual(pendingPlayers(s3, players), []);
let st3 = stepRound(s3, D, owners);
assert.equal(st3.delta, D); assert.deepEqual(st3.finished, ["A"]); assert.equal(st3.ended, true);
// everyone stays: nothing moving, no time (the engine ends the round)
assert.deepEqual(Object.keys(recordStay(recordStay(emptyRound(), "alice"), "bob").busy), []);
assert.equal(stepRound(emptyRound(), 500, owners).delta, 0);
// a GM-controlled token (no player owner) never blocks, and an owner with another token still moving is not re-asked
let g = recordMove(emptyRound(), { tokenId: "N", until: 3 * H, owners: [] });
assert.deepEqual(pendingPlayers(g, []), []);
const multi = { A1: ["alice"], A2: ["alice"] };
let m = recordMove(recordMove(emptyRound(), { tokenId: "A1", until: H, owners: multi.A1 }), { tokenId: "A2", until: 5 * H, owners: multi.A2 });
const ms = stepRound(m, 0, multi);
assert.deepEqual(pendingPlayers(ms.state, ["alice"]), []);        // A2 is still moving, so Alice is not prompted
// a token that moves again before time advances extends its trip (engine passes the extended time)
assert.equal(recordMove(emptyRound(), { tokenId: "A", until: 5 * H, owners: [] }).busy.A, 5 * H);
// clock already past a move's end: delta never negative
assert.equal(stepRound(recordMove(emptyRound(), { tokenId: "A", until: 10, owners: [] }), 100, owners).delta, 0);
console.log("travel + round tests passed");
