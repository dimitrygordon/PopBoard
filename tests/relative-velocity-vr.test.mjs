import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  SCENES,
  FRAMES,
  CONFIG,
  MAX_ARROW_M,
  STRINGS,
  PLACEHOLDER,
  readout,
  boatGround,
  travelTime,
  fallTime,
  parseDeepLink,
  displayX,
  computeVectorStack,
  canAdvanceRiverLab,
  recordRiverTrial,
  undoLastRiverTrial,
  clearRiverData,
  computeRiverSummary,
  createRelativeVelocityVRState,
  currentFrame,
  setScene,
  setFrame,
  toggleRiverValve,
  startBoatRun,
  stepScenePhysics,
  stepCalmOnce,
  getRelvConsoleButtons,
} from "../public/relative-velocity/vr/relv-model.js";

test("#38 Q11 & Deep Links: 4 code scenes, 3 stationary frames each, invalid fallback", () => {
  assert.deepEqual(SCENES, ["river", "truck", "walkway", "kart"]);
  for (const s of SCENES) {
    assert.equal(FRAMES[s].length, 3);
  }
  assert.deepEqual(parseDeepLink("?scene=truck&frame=truck"), { scene: "truck", frame: "truck" });
  assert.deepEqual(parseDeepLink("?scene=kart&frame=rival"), { scene: "kart", frame: "rival" });
  assert.deepEqual(parseDeepLink("?scene=bogus&frame=nope"), { scene: "river", frame: "shore" });
  assert.deepEqual(parseDeepLink("?scene=walkway&frame=bogus"), { scene: "walkway", frame: "floor" });
});

test("#38 Galilean identity parity grid (> 1,000 states): objViewer = objMedium + mediumViewer and viewer = 0", () => {
  let checked = 0;

  // River: 5 flows x 2 headings x 3 frames = 30
  for (const flow of [0, 0.1, 0.2, 0.3, 0.4]) {
    for (const heading of [-1, 1]) {
      for (const frame of FRAMES.river) {
        const r = readout("river", { boatSpeed: 0.5, flow, heading }, frame);
        assert.ok(Math.abs(r.objViewer - (r.objMedium + r.mediumViewer)) < 1e-12);
        assert.ok(Math.abs(r.viewers[frame]) < 1e-12);
        checked++;
      }
    }
  }

  // Truck: 11 x 11 x 3 x 3 = 1,089 states
  for (let ts = 0; ts <= 40; ts += 4) {
    for (let th = 0; th <= 40; th += 4) {
      for (const dir of [-1, 0, 1]) {
        for (const frame of FRAMES.truck) {
          const r = readout("truck", { truckSpeedMph: ts, throwSpeedMph: th, throwDir: dir, released: true }, frame);
          assert.ok(Math.abs(r.objViewer - (r.objMedium + r.mediumViewer)) < 1e-12);
          assert.ok(Math.abs(r.viewers[frame]) < 1e-12);
          checked++;
        }
      }
    }
  }

  // Walkway: 5 x 5 x 3 x 3 = 225 states
  for (let bs = 0; bs <= 2.0; bs += 0.5) {
    for (let ws = 0; ws <= 2.0; ws += 0.5) {
      for (const dir of [-1, 0, 1]) {
        for (const frame of FRAMES.walkway) {
          const r = readout("walkway", { beltSpeed: bs, walkSpeed: ws, walkDir: dir }, frame);
          assert.ok(Math.abs(r.objViewer - (r.objMedium + r.mediumViewer)) < 1e-12);
          assert.ok(Math.abs(r.viewers[frame]) < 1e-12);
          checked++;
        }
      }
    }
  }

  // Kart: 5 x 3 x 3 x 2 x 3 = 270 states
  for (let ks = 0; ks <= 80; ks += 20) {
    for (let bs = 0; bs <= 40; bs += 20) {
      for (let rs = 0; rs <= 80; rs += 40) {
        for (const boostOn of [false, true]) {
          for (const frame of FRAMES.kart) {
            const r = readout("kart", { kartSpeedMph: ks, boostSpeedMph: bs, rivalSpeedMph: rs, boostOn }, frame);
            assert.ok(Math.abs(r.objViewer - (r.objMedium + r.mediumViewer)) < 1e-12);
            assert.ok(Math.abs(r.viewers[frame]) < 1e-12);
            checked++;
          }
        }
      }
    }
  }

  assert.ok(checked >= 1500, "Checked " + checked + " states");
});

test("#38 Q16: exact Tesla benchmarks for River, Truck, Walkway, and Kart", () => {
  // River
  assert.ok(Math.abs(boatGround(1, 0.5, 0) - 0.5) < 1e-12);
  assert.ok(Math.abs(travelTime(2.0, 0.5, 1) - 4.0) < 1e-12);
  assert.ok(Math.abs(boatGround(1, 0.5, 0.2) - 0.7) < 1e-12);
  assert.ok(Math.abs(travelTime(2.0, 0.7, 1) - 20 / 7) < 1e-12);
  assert.ok(Math.abs(boatGround(-1, 0.5, 0.2) - -0.3) < 1e-12);
  assert.ok(Math.abs(travelTime(2.0, -0.3, -1) - 20 / 3) < 1e-12);

  // Leaf frame: 0.50 m/s either way
  const leafDown = readout("river", { boatSpeed: 0.5, flow: 0.2, heading: 1 }, "leaf");
  const leafUp = readout("river", { boatSpeed: 0.5, flow: 0.2, heading: -1 }, "leaf");
  assert.ok(Math.abs(leafDown.objViewer - 0.5) < 1e-12);
  assert.ok(Math.abs(leafUp.objViewer - -0.5) < 1e-12);

  // Truck: 25 mph truck, 25 mph backward throw -> exact 0 ground velocity, fall time 0.553 s
  const truckGround = readout("truck", { truckSpeedMph: 25, throwSpeedMph: 25, throwDir: -1, released: true }, "ground");
  assert.ok(Math.abs(truckGround.objViewer) < 1e-12);
  assert.ok(Math.abs(fallTime(1.5) - 0.5531) < 0.001);

  // Walkway against belt: -1.40 + 0.65 = -0.75 m/s
  const walkFloor = readout("walkway", { beltSpeed: 0.65, walkSpeed: 1.4, walkDir: -1 }, "floor");
  assert.ok(Math.abs(walkFloor.objViewer - -0.75) < 1e-12);

  // Kart boost on: 60 mph to track, 10 mph to rival (50 mph)
  const kartTrack = readout("kart", { kartSpeedMph: 40, boostSpeedMph: 20, rivalSpeedMph: 50, boostOn: true }, "track");
  const kartRival = readout("kart", { kartSpeedMph: 40, boostSpeedMph: 20, rivalSpeedMph: 50, boostOn: true }, "rival");
  assert.ok(Math.abs(kartTrack.objViewer / 0.44704 - 60) < 1e-9);
  assert.ok(Math.abs(kartRival.objViewer / 0.44704 - 10) < 1e-9);
});

test("#38 Q13, Q15 & Advisory Note 1: stationary-table transform & 1D vector stack clamped <= 0.40 m", () => {
  // Viewer stays at anchor 0
  assert.equal(displayX(3.5, 3.5, 0), 0);
  assert.equal(displayX(5.0, 3.5, 0), 1.5);

  // Zero arrow draws a dot labeled "0"
  const zeroStack = computeVectorStack(
    "truck",
    { truckSpeedMph: 25, throwSpeedMph: 25, throwDir: -1, released: true },
    "ground"
  );
  assert.equal(zeroStack.sum.isZero, true);
  assert.equal(zeroStack.sum.valueText, "0");

  // Slider extremes (kart 80 + 80 = 160 mph) still clamp largest arrow to <= MAX_ARROW_M (0.40 m)
  const maxStack = computeVectorStack(
    "kart",
    { kartSpeedMph: 80, boostSpeedMph: 80, rivalSpeedMph: 0, boostOn: true },
    "track"
  );
  assert.ok(Math.abs(maxStack.sum.lengthM) <= MAX_ARROW_M + 1e-9);
  assert.equal(maxStack.object.style.color, "#56B4E9");
  assert.equal(maxStack.medium.style.color, "#E69F00");
  assert.equal(maxStack.medium.style.dashed, true);
  assert.equal(maxStack.sum.style.color, "#F3EAD6");
});

test("#38 Q18 & Q19: River Lab gates, valve lock, gate-crossing timing, calm mode, verbatim strings", () => {
  assert.equal(PLACEHOLDER, true);
  assert.ok(STRINGS.lab.leafQuestion.includes("Leaf view"));

  const state = createRelativeVelocityVRState({ search: "" });
  assert.equal(canAdvanceRiverLab(state.lab, 2), false);
  assert.equal(toggleRiverValve(state), false, "Valve locked before Step 3");

  // Run still boat through centered 2.0 m gates using small dt steps -> ~4.00 s
  startBoatRun(state);
  for (let i = 0; i < 600 && state.world.river.running; i++) {
    stepScenePhysics(state, 1 / 60);
  }
  assert.equal(state.lab.trials.still.length, 1);
  assert.ok(Math.abs(state.lab.trials.still[0] - 4.0) < 0.02);
  assert.equal(state.lab.lengthLocked, true);
  assert.equal(canAdvanceRiverLab(state.lab, 2), true);

  // Step 2 -> Step 3 requires predictions locked
  state.lab.step = 2;
  assert.equal(canAdvanceRiverLab(state.lab, 3), false);
  state.lab.predictionsLocked = true;
  assert.equal(canAdvanceRiverLab(state.lab, 3), true);

  // Step 3: valve unlocks and sets exact 0.20 m/s
  state.lab.step = 3;
  assert.equal(toggleRiverValve(state), true);
  assert.equal(state.params.river.flow, CONFIG.river.flowRate);

  // Trial <= 0.1 s rejected
  assert.equal(recordRiverTrial(state, 0.05), false);
  assert.equal(recordRiverTrial(state, 2.86), true); // downstream
  state.params.river.heading = -1;
  assert.equal(recordRiverTrial(state, 6.67), true); // upstream
  assert.equal(canAdvanceRiverLab(state.lab, 4), true);

  const summary = computeRiverSummary(state);
  assert.ok(Math.abs(summary.still.measured - 0.50) < 0.01);
  assert.ok(Math.abs(summary.down.measured - 0.70) < 0.01);
  assert.ok(Math.abs(summary.up.measured - 0.30) < 0.01);

  assert.equal(undoLastRiverTrial(state), true);
  clearRiverData(state);
  assert.equal(state.lab.lengthLocked, false);

  // Calm mode starts paused and steps 0.1 s
  const calm = createRelativeVelocityVRState({ calm: true });
  assert.equal(calm.paused, true);
  stepCalmOnce(calm);
  assert.ok(Math.abs(calm.simTime - 0.1) < 1e-9);

  // Frame/scene switch sets lane dim
  assert.equal(setFrame(state, "leaf"), true);
  assert.equal(currentFrame(state), "leaf");
  assert.equal(setScene(state, "truck"), true);
  assert.equal(state.scene, "truck");
});

test("#38 Q22: relv- prefix, HUD buttons >= 112 px, zero overlap, zero em dashes", () => {
  const state = createRelativeVelocityVRState({});
  for (const s of SCENES) {
    state.scene = s;
    const btns = getRelvConsoleButtons(state);
    for (const b of btns) {
      assert.ok(b.w >= 112 && b.h >= 112, "Button too small: " + b.id);
    }
    for (let i = 0; i < btns.length; i++) {
      for (let j = i + 1; j < btns.length; j++) {
        const a = btns[i], b = btns[j];
        const overlap = a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
        assert.equal(overlap, false, "Overlap in scene " + s + ": " + a.id + " vs " + b.id);
      }
    }
  }

  const root = path.resolve(import.meta.dirname, "..");
  for (const rel of [
    "public/relative-velocity/vr/relv-model.js",
    "public/relative-velocity/vr/relv-vr.js",
    "public/study-relative-velocity.html",
  ]) {
    const txt = fs.readFileSync(path.join(root, rel), "utf8");
    assert.equal(txt.includes(String.fromCharCode(0x2014)), false, "Em dash found in " + rel);
  }
});
