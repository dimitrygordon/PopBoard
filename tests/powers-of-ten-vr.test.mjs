import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  PLATES,
  POWERS,
  Z_MIN,
  Z_MAX,
  PLATE_SIDE_M,
  NESTED_SIDE_M,
  PLATE_TEX_SIZE,
  BLINK_DIM_MS,
  BLINK_RESTORE_MS,
  BLINK_COOLDOWN_MS,
  BLINK_MAX_ALPHA,
  PREDICTIONS,
  FUN,
  STAMP_KEY,
  dominantPlate,
  formatPower,
  byId,
  choicesFor,
  plateStopFor,
  plateForPower,
  nestedFrameLabel,
  isAstronomicalPower,
  formatSizeHuntPrompt,
  isSizeHuntFound,
  neighborPlateStop,
  formatSandboxComparison,
  parseShareHash,
  powersToStamp,
  createPowersOfTenVRState,
  requestPowerTransition,
  tickPowersOfTenVR,
  submitPredictionGuess,
  getP10ConsoleButtons,
} from "../public/powers-of-ten/vr/p10v-model.js";

function makeMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    _map: map,
  };
}

test("#37 Q1 & Q2: full 44-stop range (-16..27) and dominantPlate parity at every whole power", () => {
  assert.equal(Z_MIN, -16);
  assert.equal(Z_MAX, 27);
  assert.equal(POWERS.length, 44);
  for (const n of POWERS) {
    assert.equal(plateForPower(n).index, dominantPlate(n));
  }
  assert.equal(plateForPower(-12).plate.id, "atom");
  assert.equal(plateForPower(-9).plate.id, "dna");
  assert.equal(plateForPower(-1).plate.id, "person");
  assert.equal(plateForPower(6).plate.id, "earth");
  assert.equal(plateForPower(11).plate.id, "earth-moon");
  assert.equal(plateForPower(15).plate.id, "solar-system");
  assert.equal(plateForPower(19).plate.id, "nearby-stars");
  assert.equal(plateForPower(25).plate.id, "cosmic-web");
});

test("#37 MANDATORY FIX M1 (Tesla Review): Size Hunt exact prompt and strict round(focus) scoring", () => {
  // 1. Exact prompt wording
  assert.equal(formatSizeHuntPrompt(0), "Step until it fills the view. Found: 0");
  assert.equal(formatSizeHuntPrompt(1), "Step until it fills the view. Found: 1");
  assert.equal(formatSizeHuntPrompt(3), "Step until it fills the view. Found: 3");
  assert.equal(formatSizeHuntPrompt(16), "Step until it fills the view. Found: 16");

  // 2. For all 16 plates, found ONLY at n === Math.round(target.focus), NEVER at other dominant stops
  for (const plate of PLATES) {
    const exactStop = Math.round(plate.focus);
    let foundStops = [];
    for (const n of POWERS) {
      if (isSizeHuntFound(plate, n)) foundStops.push(n);
    }
    assert.deepEqual(
      foundStops,
      [exactStop],
      "Plate " + plate.id + " must score found ONLY at " + exactStop
    );
  }

  // 3. Explicit Tesla examples: Earth (dominant at 6, 7, 8 -> found ONLY at 7)
  const earth = byId("earth");
  assert.equal(plateForPower(6).plate.id, "earth");
  assert.equal(plateForPower(7).plate.id, "earth");
  assert.equal(plateForPower(8).plate.id, "earth");
  assert.equal(isSizeHuntFound(earth, 6), false);
  assert.equal(isSizeHuntFound(earth, 7), true);
  assert.equal(isSizeHuntFound(earth, 8), false);

  // Explicit Tesla example: Proton (dominant at -16..-13 -> found ONLY at -15)
  const proton = byId("proton");
  assert.equal(isSizeHuntFound(proton, -16), false);
  assert.equal(isSizeHuntFound(proton, -15), true);
  assert.equal(isSizeHuntFound(proton, -14), false);
  assert.equal(isSizeHuntFound(proton, -13), false);

  // 4. End-to-end state machine check in hunt mode
  const store = makeMemoryStorage();
  const state = createPowersOfTenVRState({ calm: true, storage: store });
  state.mode = "hunt";
  state.hunt.target = earth;
  state.hunt.finds = 0;
  state.hunt.foundThisCard = false;

  requestPowerTransition(state, 6, 1000, store);
  assert.equal(state.hunt.finds, 0, "Earth at 10^6 must NOT score found");
  requestPowerTransition(state, 8, 2000, store);
  assert.equal(state.hunt.finds, 0, "Earth at 10^8 must NOT score found");
  requestPowerTransition(state, 7, 3000, store);
  assert.equal(state.hunt.finds, 1, "Earth at 10^7 MUST score found");
});

test("#37 Q3: nested 10x frame geometry and 10^(n-1) m label including 10^-17 m at n = -16", () => {
  assert.ok(Math.abs(NESTED_SIDE_M - PLATE_SIDE_M / 10) < 1e-9);
  for (const n of POWERS) {
    assert.equal(nestedFrameLabel(n), formatPower(n - 1));
  }
  assert.equal(nestedFrameLabel(-16), formatPower(-17));
  assert.equal(isAstronomicalPower(6), true); // Earth dominant at 6
  assert.equal(isAstronomicalPower(0), false); // Person at 0
});

test("#37 discrete fade-blink state machine: 120ms dim, swap at full dim, 120ms restore, 500ms cooldown, calm instant", () => {
  const store = makeMemoryStorage();
  const state = createPowersOfTenVRState({ calm: false, storage: store });
  assert.equal(state.power, 0);

  // Start blink at t = 1000 ms
  assert.equal(requestPowerTransition(state, 1, 1000, store), true);
  assert.equal(state.transition.phase, "dimming");

  // Halfway through dim (60 ms): still power 0, alpha ~ 0.425
  tickPowersOfTenVR(state, 60, 1060, store);
  assert.equal(state.power, 0);
  assert.ok(Math.abs(state.transition.overlayAlpha - BLINK_MAX_ALPHA / 2) < 1e-6);

  // At 120 ms: swap happens at full dim, enters restoring
  tickPowersOfTenVR(state, 60, 1120, store);
  assert.equal(state.power, 1);
  assert.equal(state.transition.phase, "restoring");

  // At 240 ms: fully restored, idle (two 60 ms ticks)
  tickPowersOfTenVR(state, 60, 1180, store);
  tickPowersOfTenVR(state, 60, 1240, store);
  assert.equal(state.transition.phase, "idle");
  assert.equal(state.transition.overlayAlpha, 0);

  // Rapid request within 500 ms cooldown queues instead of blinking immediately
  assert.equal(requestPowerTransition(state, 2, 1300, store), false);
  assert.equal(state.transition.pendingPower, 2);
  // Second rapid request replaces pending (queue max 1)
  assert.equal(requestPowerTransition(state, 3, 1350, store), false);
  assert.equal(state.transition.pendingPower, 3);

  // Once 500 ms cooldown passes (t = 1500 ms), queued step starts
  tickPowersOfTenVR(state, 16, 1500, store);
  assert.equal(state.transition.phase, "dimming");
  assert.equal(state.transition.targetPower, 3);

  // Calm mode swaps instantly with zero dim
  const calmState = createPowersOfTenVRState({ calm: true, storage: makeMemoryStorage() });
  requestPowerTransition(calmState, 7, 1000, null);
  assert.equal(calmState.power, 7);
  assert.equal(calmState.transition.overlayAlpha, 0);
  assert.equal(calmState.transition.phase, "idle");
  assert.equal(BLINK_DIM_MS, 120);
  assert.equal(BLINK_RESTORE_MS, 120);
  assert.equal(BLINK_COOLDOWN_MS, 500);
});

test("#37 Q5 & Q6: direct jumps stamp all crossed powers and share STAMP_KEY; gold at 44", () => {
  const store = makeMemoryStorage();
  assert.deepEqual(powersToStamp(0, 7), [1, 2, 3, 4, 5, 6, 7]);
  const state = createPowersOfTenVRState({ calm: true, storage: store });
  requestPowerTransition(state, Z_MIN, 1000, store);
  requestPowerTransition(state, Z_MAX, 2000, store);
  assert.equal(state.stampCount, FUN.goldPowers);
  assert.equal(state.goals.gold, true);
  assert.ok(store.getItem(STAMP_KEY));
});

test("#37 Q7, Q8 & Sandbox: hash opens Sandbox at rounded z, predictions blink exact answer, 256 pairs", () => {
  const parsed = parseShareHash("#z=6.7&a=atom&b=cell&ruler=0");
  assert.deepEqual(parsed, { z: 7, a: "atom", b: "cell", ruler: false });

  const state = createPowersOfTenVRState({ calm: true, hash: "#z=6.7&a=atom&b=cell" });
  assert.equal(state.mode, "sandbox");
  assert.equal(state.power, 7);

  // Predictions: all 6 questions have stop diff == answer
  for (let i = 0; i < PREDICTIONS.length; i++) {
    const p = PREDICTIONS[i];
    const diff = Math.abs(plateStopFor(byId(p.b)) - plateStopFor(byId(p.a)));
    assert.equal(diff, p.answer);
    assert.ok(choicesFor(p).includes(p.answer));
  }

  // Silver at 3 correct in a row
  const pState = createPowersOfTenVRState({ calm: true, storage: makeMemoryStorage() });
  pState.mode = "predict";
  for (let i = 0; i < 3; i++) {
    pState.predict.index = i;
    const res = submitPredictionGuess(pState, PREDICTIONS[i].answer, 1000 * (i + 1), null);
    assert.equal(res.correct, true);
  }
  assert.equal(pState.goals.silver, true);

  // Sandbox 256 pairs: exactly 16 same-object pairs say "within a power of ten"
  let withinCount = 0;
  for (const a of PLATES) {
    for (const b of PLATES) {
      const s = formatSandboxComparison(a, b);
      if (s.includes("within a power of ten")) withinCount++;
    }
  }
  assert.equal(withinCount, 16);
  assert.equal(neighborPlateStop(0, 1), 2); // building
  assert.equal(neighborPlateStop(0, -1), -3); // ant
});

test("#37 Q21, HUD hit targets >= 112 px, zero overlap, zero em dashes", () => {
  assert.equal(PLATE_TEX_SIZE, 512);
  const state = createPowersOfTenVRState({ calm: true });
  for (const mode of ["zoom", "hunt", "predict", "sandbox"]) {
    state.mode = mode;
    const btns = getP10ConsoleButtons(state);
    for (const b of btns) {
      assert.ok(b.w >= 112 && b.h >= 112, "Button too small: " + b.id);
    }
    for (let i = 0; i < btns.length; i++) {
      for (let j = i + 1; j < btns.length; j++) {
        const a = btns[i], b = btns[j];
        const overlap = a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
        assert.equal(overlap, false, "Overlap in mode " + mode + ": " + a.id + " vs " + b.id);
      }
    }
  }

  const root = path.resolve(import.meta.dirname, "..");
  for (const rel of [
    "public/powers-of-ten/vr/p10v-model.js",
    "public/powers-of-ten/vr/p10v-vr.js",
    "public/study-powers-of-ten.html",
  ]) {
    const txt = fs.readFileSync(path.join(root, rel), "utf8");
    assert.equal(txt.includes(String.fromCharCode(0x2014)), false, "Em dash found in " + rel);
  }
});
