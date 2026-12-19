// Module #37: Powers of Ten VR - Pure state, discrete fade-blink state machine, and parity model.
// Imports desktop math read-only from ../p10-logic.js. Zero DOM, zero em dashes.

import {
  MODULE_ID,
  Z_MIN,
  Z_MAX,
  POWERS,
  FILL,
  PLATES,
  clampZ,
  plateWeights,
  dominantPlate,
  crossed,
  sup,
  formatPower,
  plainSize,
  powersBetween,
  byId,
  huntFound,
  nextHunt,
  PREDICTIONS,
  choicesFor,
  judgePrediction,
  FUN,
  GOALS,
  STAMP_KEY,
  loadStamps,
  addStamps,
  SHARE_SCHEMA,
} from "../p10-logic.js";

export {
  MODULE_ID,
  Z_MIN,
  Z_MAX,
  POWERS,
  FILL,
  PLATES,
  clampZ,
  plateWeights,
  dominantPlate,
  crossed,
  sup,
  formatPower,
  plainSize,
  powersBetween,
  byId,
  huntFound,
  nextHunt,
  PREDICTIONS,
  choicesFor,
  judgePrediction,
  FUN,
  GOALS,
  STAMP_KEY,
  loadStamps,
  addStamps,
  SHARE_SCHEMA,
};

export const PLATE_SIDE_M = 0.40;
export const NESTED_SIDE_M = 0.04; // Exactly PLATE_SIDE_M / 10
export const PLATE_TEX_SIZE = 512; // Downscaled from 1024 px to keep VRAM <= 24 MB
export const BLINK_DIM_MS = 120;
export const BLINK_RESTORE_MS = 120;
export const BLINK_TOTAL_MS = BLINK_DIM_MS + BLINK_RESTORE_MS;
export const BLINK_COOLDOWN_MS = 500; // At most 2 blinks/s (< 3 Hz photosensitivity limit)
export const BLINK_MAX_ALPHA = 0.85;
export const ASTRONOMICAL_FIRST_PLATE_INDEX = 9; // Earth (10^7 m) and beyond show starfield

export const DIORAMA_HEIGHTS = Object.freeze({
  seated: 0.95,
  standing: 1.25,
});

export const P10_VIEWPOINTS = Object.freeze([
  { id: "oblique", label: "Oblique", pos: [0.06, 1.58, 0.76], lookAt: [0.08, 1.22, -0.85] },
  { id: "top", label: "Top View", pos: [0.0, 1.88, -0.58], lookAt: [0.0, 0.95, -0.70] },
  { id: "rail", label: "Rail View", pos: [0.0, 1.26, 0.14], lookAt: [0.0, 0.96, -0.45] },
]);

export const SCALE_NOTE =
  "Pictures are resized between stops so they stay visible. The ruler and the size readout are exact.";

export const SELF_CHECK_OPTIONS = Object.freeze([
  { id: "got-it", label: "Got It" },
  { id: "getting-there", label: "Getting There" },
  { id: "got-stuck", label: "Got Stuck" },
]);

export const CONFUSING_PROMPT = "What does one step on the rail do to the size of the view?";

export const MODES = Object.freeze(["zoom", "hunt", "predict", "sandbox"]);

/** Clamp any value to an integer whole-power stop in [Z_MIN, Z_MAX]. */
export function clampPower(n) {
  return Math.max(Z_MIN, Math.min(Z_MAX, Math.round(n)));
}

/** Exact nearest whole-power stop for a plate's focus. */
export function plateStopFor(plate) {
  return clampPower(Math.round(plate.focus));
}

/** Dominant plate object for a whole power n (matches desktop dominantPlate(n)). */
export function plateForPower(n) {
  const idx = dominantPlate(clampPower(n));
  return { index: idx, plate: PLATES[idx] };
}

/** Label for the nested 1/10th frame at whole power n: always 10^(n-1) m (10^-17 m at n = -16). */
export function nestedFrameLabel(n) {
  return formatPower(clampPower(n) - 1);
}

/** Whether the starfield should be visible at whole power n (Earth and beyond). */
export function isAstronomicalPower(n) {
  return dominantPlate(clampPower(n)) >= ASTRONOMICAL_FIRST_PLATE_INDEX;
}

/**
 * Mandatory Fix M1 (Tesla Review):
 * Size Hunt prompt must read verbatim: "Step until it fills the view. Found: N"
 */
export function formatSizeHuntPrompt(foundCount) {
  return "Step until it fills the view. Found: " + String(foundCount);
}

/**
 * Mandatory Fix M1 (Tesla Review, Q4):
 * Score "found" ONLY when n === Math.round(target.focus) (one stop per plate, matching desktop huntFound).
 * Never score at other dominant-plate stops.
 */
export function isSizeHuntFound(target, wholePower) {
  if (!target || !Number.isInteger(wholePower)) return false;
  return wholePower === Math.round(target.focus);
}

/**
 * Find the next or previous plate stop from the current whole power.
 * dir = +1 for "Bigger object", -1 for "Smaller object".
 */
export function neighborPlateStop(currentPower, dir) {
  const n = clampPower(currentPower);
  const stops = PLATES.map((p) => plateStopFor(p));
  if (dir > 0) {
    for (const s of stops) {
      if (s > n) return s;
    }
    return stops[stops.length - 1];
  }
  for (let i = stops.length - 1; i >= 0; i--) {
    if (stops[i] < n) return stops[i];
  }
  return stops[0];
}

/**
 * Desktop-parity Sandbox comparison sentence for all 256 plate pairs.
 */
export function formatSandboxComparison(plateA, plateB) {
  const k = powersBetween(plateA, plateB);
  if (k === 0) {
    return plateB.name + " and " + plateA.name + " are within a power of ten.";
  }
  if (k > 0) {
    return plateB.name + " is about 10" + sup(k) + " times bigger than " + plateA.name + ".";
  }
  return plateA.name + " is about 10" + sup(-k) + " times bigger than " + plateB.name + ".";
}

/**
 * Parse URL hash share state per SHARE_SCHEMA (Q7).
 * Rounds fractional z to nearest whole power clamped to [Z_MIN, Z_MAX].
 */
export function parseShareHash(hashStr) {
  if (!hashStr || typeof hashStr !== "string") return null;
  const cleaned = hashStr.replace(/^#/, "").trim();
  if (!cleaned) return null;
  const params = new URLSearchParams(cleaned);
  let hasAny = false;
  const out = {};

  if (params.has("z")) {
    const num = Number(params.get("z"));
    if (Number.isFinite(num)) {
      out.z = clampPower(num);
      hasAny = true;
    }
  }
  const validIds = new Set(SHARE_SCHEMA.a.values);
  if (params.has("a") && validIds.has(params.get("a"))) {
    out.a = params.get("a");
    hasAny = true;
  }
  if (params.has("b") && validIds.has(params.get("b"))) {
    out.b = params.get("b");
    hasAny = true;
  }
  if (params.has("ruler")) {
    const raw = params.get("ruler");
    out.ruler = raw === "1" || raw === "true";
    hasAny = true;
  }
  return hasAny ? out : null;
}

/**
 * All whole powers stamped when jumping from startPower to endPower (Q5).
 * Matches desktop crossed() and always includes endPower.
 */
export function powersToStamp(fromPower, toPower) {
  const from = clampPower(fromPower);
  const to = clampPower(toPower);
  const list = crossed(from, to);
  if (!list.includes(to)) list.push(to);
  return list.sort((a, b) => a - b);
}

/**
 * Create the discrete fade-blink transition state (zero continuous zoom).
 */
export function createTransitionState() {
  return {
    phase: "idle", // "idle" | "dimming" | "restoring"
    elapsedMs: 0,
    overlayAlpha: 0,
    targetPower: null,
    pendingPower: null,
    swapped: false,
    lastBlinkStartMs: -1e9,
    blinkCount: 0,
    jumpNote: "",
  };
}

/**
 * Request a discrete step to targetPower at timestamp nowMs.
 * Enforces >= 500 ms between blink starts (<= 2 blinks/s) and queues at most 1 pending target.
 * In calm mode, swaps immediately with zero dim.
 */
export function requestPowerTransition(state, targetPower, nowMs, storage) {
  const nextN = clampPower(targetPower);
  if (nextN === state.power && state.transition.phase === "idle" && state.transition.pendingPower === null) {
    return false;
  }

  if (state.calm) {
    applyPowerSwap(state, nextN, storage);
    state.transition.phase = "idle";
    state.transition.overlayAlpha = 0;
    state.transition.targetPower = null;
    state.transition.pendingPower = null;
    state.transition.swapped = false;
    state.transition.lastBlinkStartMs = nowMs;
    state.transition.blinkCount += 1;
    return true;
  }

  const tr = state.transition;
  const sinceLast = nowMs - tr.lastBlinkStartMs;

  if (tr.phase === "idle" && sinceLast >= BLINK_COOLDOWN_MS) {
    tr.phase = "dimming";
    tr.elapsedMs = 0;
    tr.overlayAlpha = 0;
    tr.targetPower = nextN;
    tr.pendingPower = null;
    tr.swapped = false;
    tr.lastBlinkStartMs = nowMs;
    tr.blinkCount += 1;
    return true;
  }

  // Rate-limited or mid-blink: queue at most one pending target.
  tr.pendingPower = nextN;
  return false;
}

/** Apply the actual swap at full dim (or instantly in calm mode). */
export function applyPowerSwap(state, nextPower, storage) {
  const prevPower = state.power;
  const nextN = clampPower(nextPower);
  const delta = Math.abs(nextN - prevPower);

  state.power = nextN;
  state.plateIndex = dominantPlate(nextN);
  state.transition.jumpNote = delta > 1 ? "Jumped " + delta + " powers" : "";

  const toStamp = powersToStamp(prevPower, nextN);
  const res = addStamps(toStamp, storage);
  state.stamps = loadStamps(storage);
  if (state.stamps.length === 0 && !storage) {
    // Fallback in-memory tracking if storage is unavailable
    const memSet = new Set(state._memStamps || []);
    for (const p of toStamp) memSet.add(p);
    state._memStamps = [...memSet].sort((a, b) => a - b);
    state.stamps = state._memStamps;
  }
  state.stampCount = state.stamps.length;
  if (state.stampCount >= FUN.goldPowers) {
    state.goals.gold = true;
  }

  // Check Size Hunt (Mandatory Fix M1: ONLY n === Math.round(target.focus))
  if (state.mode === "hunt" && state.hunt.target && !state.hunt.foundThisCard) {
    if (isSizeHuntFound(state.hunt.target, nextN)) {
      state.hunt.foundThisCard = true;
      state.hunt.finds += 1;
      if (state.hunt.finds >= FUN.bronzeHuntFinds) {
        state.goals.bronze = true;
      }
    }
  }

  return res;
}

/** Advance fade-blink transition and Predict auto-stepping by dtMs at timestamp nowMs. */
export function tickPowersOfTenVR(state, dtMs, nowMs, storage) {
  const dt = Math.max(0, Math.min(dtMs, 100));
  const tr = state.transition;

  if (tr.phase === "dimming") {
    tr.elapsedMs += dt;
    const t = Math.min(1, tr.elapsedMs / BLINK_DIM_MS);
    tr.overlayAlpha = t * BLINK_MAX_ALPHA;
    if (tr.elapsedMs >= BLINK_DIM_MS) {
      if (!tr.swapped && tr.targetPower !== null) {
        applyPowerSwap(state, tr.targetPower, storage);
        tr.swapped = true;
      }
      tr.phase = "restoring";
      tr.elapsedMs = 0;
    }
  } else if (tr.phase === "restoring") {
    tr.elapsedMs += dt;
    const t = Math.min(1, tr.elapsedMs / BLINK_RESTORE_MS);
    tr.overlayAlpha = (1 - t) * BLINK_MAX_ALPHA;
    if (tr.elapsedMs >= BLINK_RESTORE_MS) {
      tr.phase = "idle";
      tr.elapsedMs = 0;
      tr.overlayAlpha = 0;
      tr.targetPower = null;
      tr.swapped = false;
    }
  }

  // Start queued pending step once cooldown elapses
  if (tr.phase === "idle" && tr.pendingPower !== null && nowMs - tr.lastBlinkStartMs >= BLINK_COOLDOWN_MS) {
    const queued = tr.pendingPower;
    tr.pendingPower = null;
    requestPowerTransition(state, queued, nowMs, storage);
  }

  // Predict auto-run: step 1 power per blink at 2/s (500 ms) from stop A to stop B
  if (state.mode === "predict" && state.predict.running) {
    const pred = PREDICTIONS[state.predict.index];
    const stopB = plateStopFor(byId(pred.b));
    if (state.power === stopB && tr.phase === "idle") {
      state.predict.running = false;
    } else if (tr.phase === "idle" && nowMs - tr.lastBlinkStartMs >= BLINK_COOLDOWN_MS) {
      const dir = stopB > state.power ? 1 : -1;
      const nextStep = state.power + dir;
      if (requestPowerTransition(state, nextStep, nowMs, storage)) {
        state.predict.powersSoFar += 1;
      }
    }
  }
}

/** Create complete initial state for Powers of Ten VR. */
export function createPowersOfTenVRState({
  calm = false,
  hash = "",
  storage = null,
  rand = Math.random,
} = {}) {
  const share = parseShareHash(hash);
  const startPower = share && typeof share.z === "number" ? share.z : 0;

  // Stamp opening stop so visiting all 44 stops reaches Gold cleanly
  addStamps([startPower], storage);
  let stamps = loadStamps(storage);
  let memStamps = null;
  if (stamps.length === 0 && !storage) {
    memStamps = [startPower];
    stamps = memStamps;
  }

  const firstHunt = nextHunt("person", rand);
  const sandboxA = (share && share.a) || "atom";
  const sandboxB = (share && share.b) || "cell";

  return {
    mode: share ? "sandbox" : "zoom",
    power: startPower,
    plateIndex: dominantPlate(startPower),
    calm: Boolean(calm),
    showNestedFrame: share && typeof share.ruler === "boolean" ? share.ruler : true,
    stamps,
    _memStamps: memStamps,
    stampCount: stamps.length,
    goals: {
      bronze: false,
      silver: false,
      gold: stamps.length >= FUN.goldPowers,
    },
    hunt: {
      target: firstHunt,
      finds: 0,
      foundThisCard: false,
    },
    predict: {
      index: 0,
      guess: null,
      correct: null,
      streak: 0,
      running: false,
      powersSoFar: 0,
    },
    sandbox: {
      aId: sandboxA,
      bId: sandboxB,
      pageA: 0,
      pageB: 1,
    },
    heightMode: "seated", // "seated" | "standing"
    viewpointIndex: 0,
    consoleVisible: true,
    selfCheck: null,
    transition: createTransitionState(),
  };
}

/** Submit a prediction choice in Predict mode. */
export function submitPredictionGuess(state, guess, nowMs, storage) {
  const pred = PREDICTIONS[state.predict.index];
  const ok = judgePrediction(guess, pred.answer);
  state.predict.guess = guess;
  state.predict.correct = ok;
  state.predict.streak = ok ? state.predict.streak + 1 : 0;
  if (state.predict.streak >= FUN.silverStreak) {
    state.goals.silver = true;
  }

  const stopA = plateStopFor(byId(pred.a));
  const stopB = plateStopFor(byId(pred.b));

  if (state.calm) {
    applyPowerSwap(state, stopB, storage);
    state.predict.powersSoFar = Math.abs(stopB - stopA);
    state.predict.running = false;
  } else {
    // Jump immediately to start stop A, then blink one step at a time to B
    state.power = stopA;
    state.plateIndex = dominantPlate(stopA);
    state.predict.powersSoFar = 0;
    state.predict.running = true;
    state.transition.phase = "idle";
    state.transition.lastBlinkStartMs = nowMs - BLINK_COOLDOWN_MS;
  }
  return { correct: ok, answer: pred.answer };
}

/** Advance to the next prediction question. */
export function nextPredictionQuestion(state) {
  state.predict.index = (state.predict.index + 1) % PREDICTIONS.length;
  state.predict.guess = null;
  state.predict.correct = null;
  state.predict.running = false;
  state.predict.powersSoFar = 0;
}

/** Pick a new Size Hunt card different from the previous target. */
export function pickNewHuntCard(state, rand = Math.random) {
  const prevId = state.hunt.target ? state.hunt.target.id : null;
  state.hunt.target = nextHunt(prevId, rand);
  state.hunt.foundThisCard = false;
}

/**
 * Console HUD button definitions (1024 x 768 canvas, all hit targets >= 112 px).
 * Labels kept concise so zero text overflows or collides.
 */
export function getP10ConsoleButtons(state) {
  const buttons = [
    // Row 1: Mode tabs (4 x 226 x 112)
    { id: "mode:zoom", label: "Zoom", x: 32, y: 28, w: 226, h: 112, active: state.mode === "zoom" },
    { id: "mode:hunt", label: "Size Hunt", x: 274, y: 28, w: 226, h: 112, active: state.mode === "hunt" },
    { id: "mode:predict", label: "Predict", x: 516, y: 28, w: 226, h: 112, active: state.mode === "predict" },
    { id: "mode:sandbox", label: "Sandbox", x: 758, y: 28, w: 234, h: 112, active: state.mode === "sandbox" },

    // Row 2: Smaller (-) | [10^n m readout] | Bigger (+)
    { id: "step:down", label: "Smaller -", x: 32, y: 158, w: 290, h: 114, active: false },
    { id: "step:up", label: "Bigger +", x: 702, y: 158, w: 290, h: 114, active: false },

    // Row 3: Smaller object | Bigger object
    { id: "obj:down", label: "Smaller Obj", x: 32, y: 288, w: 472, h: 112, active: false },
    { id: "obj:up", label: "Bigger Obj", x: 520, y: 288, w: 472, h: 112, active: false },
  ];

  // Row 4: Mode-specific controls (y = 418..624)
  if (state.mode === "zoom") {
    buttons.push(
      { id: "toggle:nested", label: state.showNestedFrame ? "Frame: On" : "Frame: Off", x: 32, y: 498, w: 310, h: 112, active: state.showNestedFrame },
      { id: "view:next", label: "View: " + P10_VIEWPOINTS[state.viewpointIndex].label, x: 358, y: 498, w: 310, h: 112, active: false },
      { id: "height:toggle", label: state.heightMode === "seated" ? "Seated" : "Standing", x: 684, y: 498, w: 308, h: 112, active: false }
    );
  } else if (state.mode === "hunt") {
    buttons.push(
      { id: "hunt:new", label: "New Card", x: 676, y: 498, w: 316, h: 112, active: false }
    );
  } else if (state.mode === "predict") {
    const pred = PREDICTIONS[state.predict.index];
    const choices = choicesFor(pred);
    choices.forEach((val, idx) => {
      buttons.push({
        id: "predict:choice:" + val,
        label: String(val),
        x: 32 + idx * 176,
        y: 498,
        w: 160,
        h: 112,
        active: state.predict.guess === val,
      });
    });
    buttons.push({
      id: "predict:next",
      label: "Next Q",
      x: 740,
      y: 498,
      w: 252,
      h: 112,
      active: false,
    });
  } else if (state.mode === "sandbox") {
    buttons.push(
      { id: "sandbox:prevA", label: "A Prev", x: 32, y: 422, w: 226, h: 112, active: false },
      { id: "sandbox:nextA", label: "A Next", x: 274, y: 422, w: 226, h: 112, active: false },
      { id: "sandbox:prevB", label: "B Prev", x: 520, y: 422, w: 226, h: 112, active: false },
      { id: "sandbox:nextB", label: "B Next", x: 762, y: 422, w: 230, h: 112, active: false },
      { id: "sandbox:goA", label: "Go First", x: 32, y: 546, w: 310, h: 112, active: false },
      { id: "sandbox:goB", label: "Go Second", x: 358, y: 546, w: 310, h: 112, active: false },
      { id: "toggle:nested", label: state.showNestedFrame ? "Frame: On" : "Frame: Off", x: 684, y: 546, w: 308, h: 112, active: state.showNestedFrame }
    );
  }

  // Row 5 (y = 670..750) is drawn as status/stamps bar on Console,
  // while Got It / Getting There / Got Stuck sit cleanly on the Telemetry Board bottom row.
  return buttons;
}
