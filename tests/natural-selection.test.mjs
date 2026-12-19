import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import * as E from "../public/natural-selection/ns-engine.js";

const pub = new URL("../public/", import.meta.url);
const read = (n) => readFileSync(new URL(n, pub), "utf8");

test("energy cost is size^3 * speed^2 + sense", () => {
  assert.equal(E.energyCost(1, 1, 1), 2);
  assert.equal(E.energyCost(2, 1, 0), 8);
  assert.equal(E.energyCost(1, 2, 0.5), 4.5);
  const s = 1.36, v = 1.62, r = 1.21;
  assert.ok(Math.abs(E.energyCost(s, v, r) - (s ** 3 * v ** 2 + r)) < 1e-12);
});

test("predation requires predator size at least 1.2 times prey size", () => {
  assert.equal(E.canEat(1.2, 1), true);
  assert.equal(E.canEat(1.19, 1), false);
  assert.equal(E.canEat(1, 1), false);
  assert.equal(E.PREDATION_RATIO, 1.2);
});

test("smaller blobs flee directly away from a detected predator", () => {
  const world = E.createWorld({ seed: 4, initialPopulation: 2, foodPerDay: 0 });
  E.startDay(world);
  const prey = world.blobs[0];
  const pred = world.blobs[1];
  prey.x = 0.5; prey.y = 0.5; prey.size = 0.8; prey.sense = 2; prey.leftHome = true; prey.home = false; prey.food = 0;
  pred.x = 0.56; pred.y = 0.5; pred.size = 1.1; pred.sense = 2; pred.leftHome = true; pred.home = false;
  const before = prey.x;
  E.stepWorld(world);
  assert.equal(prey.state, "fleeing");
  assert.ok(prey.x < before, "prey should move away from the predator on the right");
});

test("end-of-day survival and replication rules", () => {
  assert.deepEqual(E.resolveEndOfDay(0, true, 10), { survive: false, replicate: false });
  assert.deepEqual(E.resolveEndOfDay(1, false, 10), { survive: false, replicate: false });
  assert.deepEqual(E.resolveEndOfDay(1, true, -1), { survive: false, replicate: false });
  assert.deepEqual(E.resolveEndOfDay(1, true, 10), { survive: true, replicate: false });
  assert.deepEqual(E.resolveEndOfDay(2, true, 10), { survive: true, replicate: true });
});

test("a blob with 1 food that reaches home survives, 2 food adds an offspring", () => {
  const world = E.createWorld({ seed: 2, initialPopulation: 2, foodPerDay: 0, mutateSpeed: false, mutateSize: false, mutateSense: false });
  world.day = 1;
  world.phase = "forage";
  world.foodSpawned = 0;
  world.blobs[0].food = 1;
  world.blobs[0].home = true;
  world.blobs[0].leftHome = true;
  world.blobs[0].alive = true;
  world.blobs[0].energy = 20;
  world.blobs[1].food = 2;
  world.blobs[1].home = true;
  world.blobs[1].leftHome = true;
  world.blobs[1].alive = true;
  world.blobs[1].energy = 20;
  E.endDay(world);
  assert.equal(world.blobs.length, 3);
  assert.equal(world.history[0].population, 3);
});

test("mutation toggles keep disabled traits unchanged", () => {
  const off = E.createWorld({
    seed: 9,
    initialPopulation: 8,
    foodPerDay: 120,
    mutationRate: 1,
    mutateSpeed: false,
    mutateSize: false,
    mutateSense: false
  });
  E.runDays(off, 12);
  for (const b of off.blobs) {
    assert.equal(b.speed, 1);
    assert.equal(b.size, 1);
    assert.equal(b.sense, 1);
  }

  const speedOnly = E.createWorld({
    seed: 9,
    initialPopulation: 8,
    foodPerDay: 120,
    mutationRate: 1,
    mutateSpeed: true,
    mutateSize: false,
    mutateSense: false
  });
  E.runDays(speedOnly, 12);
  assert.ok(speedOnly.blobs.some((b) => b.speed !== 1), "speed should mutate when enabled");
  for (const b of speedOnly.blobs) {
    assert.equal(b.size, 1);
    assert.equal(b.sense, 1);
  }
});

test("gradual food decline drops by the configured amount every 2 days", () => {
  const world = E.createWorld({
    seed: 5,
    presetId: 5,
    foodPerDay: 100,
    gradualFoodChange: -1
  });
  E.runDays(world, 7);
  assert.equal(world.history[0].food, 100);
  assert.equal(world.history[1].food, 100);
  assert.equal(world.history[2].food, 99);
  assert.equal(world.history[3].food, 99);
  assert.equal(world.history[4].food, 98);
  assert.equal(world.history[6].food, 97);
});

test("gradual food decline stops at 10", () => {
  const world = E.createWorld({ seed: 5, foodPerDay: 12, gradualFoodChange: -1, initialPopulation: 20 });
  E.runDays(world, 12);
  assert.equal(world.history[world.history.length - 1].food, 10);
});

test("baseline carrying capacity converges near 90 to 100 blobs", () => {
  const world = E.createWorld({ seed: 7, presetId: 1 });
  E.runDays(world, 40);
  const last = world.history.slice(-10);
  const avg = last.reduce((s, h) => s + h.population, 0) / last.length;
  assert.ok(avg >= 85 && avg <= 110, `baseline average ${avg}`);
  assert.ok(world.blobs.every((b) => b.speed === 1 && b.size === 1 && b.sense === 1));
});

test("page, gallery card, and module files follow the study pattern", () => {
  const html = read("study-natural-selection.html");
  assert.match(html, /data-study-back/);
  assert.match(html, /natural-selection\/ns-ui\.js/);
  assert.match(html, /shared\/layout\/layout\.css/);
  assert.doesNotMatch(html, /firebase|getAuth|signIn/);
  const ui = read("natural-selection/ns-ui.js");
  assert.match(ui, /forwardStudyQuery/);
  assert.match(ui, /study\.html"\s*\+\s*location\.search/);
  const gallery = read("study.html");
  assert.match(gallery, /id: "natural-selection"/);
  assert.match(gallery, /file: "study-natural-selection\.html"/);
  const files = [
    "study-natural-selection.html",
    ...readdirSync(new URL("natural-selection/", pub)).filter((n) => /\.(js|css)$/.test(n)).map((n) => "natural-selection/" + n),
    "natural-selection/assets/tokens.css"
  ];
  for (const f of files) assert.doesNotMatch(read(f), /\u2014/, f);
  assert.doesNotMatch(readFileSync(new URL("./natural-selection.test.mjs", import.meta.url), "utf8"), /\u2014/);
});
