import test from "node:test";
import assert from "node:assert/strict";
import { getRankAtThresholds, getEstimatedTopPercentile, equivalentTo10, timeToSeconds } from "./ranking.js";
import { powerRows } from "./data.js";

test("squat 160kg/80kg reaches Elder Guardian 3", () => {
  const result = getRankAtThresholds(2, powerRows["Back Squat"]);
  assert.deepEqual({ rank: result.rank, division: result.division }, { rank: "Elder Guardian", division: 3 });
});

test("threshold equality validates the level", () => {
  const result = getRankAtThresholds(1.5, powerRows["Deadlift"]);
  assert.equal(result.rank, "Blaze");
  assert.equal(result.division, 3);
});

test("ten-repetition equivalent uses the requested formula", () => {
  assert.ok(Math.abs(equivalentTo10(100, 10) - 100) < 1e-9);
  assert.ok(equivalentTo10(100, 15) > 100);
});

test("running threshold is reversed", () => {
  const result = getRankAtThresholds(1560, [[1800,1680,1560],[1500,1440,1380]], false);
  assert.equal(result.rank, "Zombie");
  assert.equal(result.division, 3);
});

test("time parser accepts clock formats", () => {
  assert.equal(timeToSeconds("18:00"), 1080);
  assert.equal(timeToSeconds("1:02:30"), 3750);
});

test("rank divisions map to indicative percentile estimates", () => {
  assert.equal(getEstimatedTopPercentile({ rank: "Warden", division: 2 }).value, 3);
  assert.deepEqual(getEstimatedTopPercentile({ rank: "Ender Dragon", division: 3 }), { value: 0.1, upperBound: true });
  assert.equal(getEstimatedTopPercentile(null), null);
});
