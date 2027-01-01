// Module #38: Relative Velocity Exploration VR - Pure 1D Galilean kinematics & lab state model.
// Imports desktop math & strings read-only from ../rv-physics.js, ../rv-config.js, ../rv-strings.js.
// Zero DOM, zero em dashes, relv- prefix avoids Ripple Tank VR rv- collision.

import {
  CONFIG,
  FRAMES,
  MPH_TO_MS,
  G,
  toMs,
  toMph,
  add,
  relative,
  boatGround,
  travelTime,
  average,
  measuredSpeed,
  percentDiff,
  fallTime,
  ballAfterRelease,
  sceneVelocities,
  inFrame,
  readout,
  frameShift,
  fmt,
} from "../rv-physics.js";
import { STRINGS, PLACEHOLDER } from "../rv-strings.js";

export {
  CONFIG,
  FRAMES,
  MPH_TO_MS,
  G,
  toMs,
  toMph,
  add,
  relative,
  boatGround,
  travelTime,
  average,
  measuredSpeed,
  percentDiff,
  fallTime,
  ballAfterRelease,
  sceneVelocities,
  inFrame,
  readout,
  frameShift,
  fmt,
  STRINGS,
  PLACEHOLDER,
};

export const SCENES = Object.freeze(["river", "truck", "walkway", "kart"]);

export const SCENE_LABELS = Object.freeze({
  river: "River Lab",
  truck: "Truck",
  walkway: "Walkway",
  kart: "Kart Road",
});

export const FRAME_LABELS = Object.freeze({
  shore: "Shore",
  leaf: "Leaf",
  boat: "Boat",
  ground: "Ground",
  truck: "Truck",
  ball: "Ball",
  floor: "Floor",
  belt: "Belt",
  walker: "Walker",
  track: "Track",
  rival: "Rival",
  kart: "Kart",
});

export const SCENE_WORLD_SPAN = Object.freeze({
  river: 5.0, // 1.00 m table lane = 5 m channel
  truck: 16.0, // 1.00 m table lane = 16 m road
  walkway: 8.0, // 1.00 m table lane = 8 m walkway
  kart: 40.0, // 1.00 m table lane = 40 m boost road
});

export const LANE_WIDTH_M = 1.0;
export const MAX_ARROW_M = 0.40;
export const FRAME_DIM_MS = 100;
export const SCENE_DIM_MS = 200;
export const CALM_STEP_S = 0.1;

export const DIORAMA_HEIGHTS = Object.freeze({
  seated: 0.95,
  standing: 1.25,
});

export const RELV_VIEWPOINTS = Object.freeze([
  { id: "oblique", label: "Oblique", pos: [0.06, 1.58, 0.80], lookAt: [0.08, 1.24, -0.85] },
  { id: "top", label: "Top View", pos: [0.0, 1.92, -0.62], lookAt: [0.0, 0.95, -0.75] },
  { id: "side", label: "Side View", pos: [0.0, 1.12, 0.12], lookAt: [0.0, 1.05, -0.75] },
]);

export const VECTOR_STYLES = Object.freeze({
  object: { color: "#56B4E9", dashed: false, thickness: 0.011, headWidth: 0.032 },
  medium: { color: "#E69F00", dashed: true, thickness: 0.011, headWidth: 0.038 },
  sum: { color: "#F3EAD6", dashed: false, thickness: 0.016, headWidth: 0.046 },
});

export const GALILEAN_CAPTION =
  "At everyday speeds, velocities add by simple addition. Only speeds close to the speed of light need a different rule.";

export const CALM_CAPTION = "Calm: arrows show the chosen frame";
export const CONFUSING_PROMPT = "Why does the boat's speed change when you change who is watching?";

export const SELF_CHECK_OPTIONS = Object.freeze([
  { id: "got-it", label: "Got It" },
  { id: "getting-there", label: "Getting There" },
  { id: "got-stuck", label: "Got Stuck" },
]);

/** Ground frame name for each scene (always FRAMES[scene][0]). */
export function groundFrameFor(scene) {
  return FRAMES[scene][0];
}

/**
 * Parse ?scene=river|truck|walkway|kart&frame=<viewer> deep link.
 * Invalid scene falls back to "river"; invalid frame falls back to the scene's ground frame.
 */
export function parseDeepLink(searchStr) {
  const params = new URLSearchParams(String(searchStr || ""));
  const rawScene = params.get("scene");
  const scene = SCENES.includes(rawScene) ? rawScene : "river";
  const rawFrame = params.get("frame");
  const frame = FRAMES[scene].includes(rawFrame) ? rawFrame : groundFrameFor(scene);
  return { scene, frame };
}

/**
 * Stationary-tabletop frame transform (Q13):
 * Camera and table never move; objects shift so the chosen viewer stays pinned at anchorX.
 */
export function displayX(xGround, xViewerGround, anchorX = 0) {
  return xGround - frameShift(xViewerGround, anchorX);
}

/** Wrap world coordinate smoothly into [-span/2, +span/2]. */
export function wrapWorldX(x, span) {
  const half = span / 2;
  let r = ((x + half) % span + span) % span - half;
  return r;
}

/** Format a velocity in scene units matching desktop val(). */
export function formatVelocityValue(vMs, unit) {
  if (unit === "mph") {
    const mph = toMph(vMs);
    return fmt(mph, 1) + " mph (" + fmt(vMs, 2) + " m/s)";
  }
  return fmt(vMs, 2) + " m/s";
}

/** Short tabular velocity string for HUD arrows and compact tables. */
export function formatVelocityShort(vMs, unit) {
  if (unit === "mph") {
    return fmt(toMph(vMs), 1) + " mph";
  }
  return fmt(vMs, 2) + " m/s";
}

/**
 * Compute 1D collinear tail-to-tip vector stack for the current scene, params, and frame.
 * Scales smoothly so the largest arrow never exceeds MAX_ARROW_M (0.40 m), even at slider extremes.
 */
export function computeVectorStack(scene, params, frame) {
  const r = readout(scene, params, frame);
  const baseScale =
    scene === "river"
      ? 0.40
      : scene === "walkway"
        ? 0.15
        : 0.008 / MPH_TO_MS; // 0.008 m per mph converted to m per (m/s)

  const maxMag = Math.max(
    Math.abs(r.objMedium),
    Math.abs(r.mediumViewer),
    Math.abs(r.objViewer),
    1e-6
  );
  const effScale = maxMag * baseScale > MAX_ARROW_M ? MAX_ARROW_M / maxMag : baseScale;

  const eps = 1e-9;
  const makeEntry = (key, v, label) => ({
    key,
    velocityMs: v,
    lengthM: Math.abs(v) < eps ? 0 : v * effScale,
    isZero: Math.abs(v) < eps,
    label,
    valueText: Math.abs(v) < eps ? "0" : formatVelocityShort(v, r.unit),
    style: VECTOR_STYLES[key],
  });

  const viewerName = frame;
  return {
    readout: r,
    scale: effScale,
    object: makeEntry("object", r.objMedium, r.names.obj + " to " + r.names.medium),
    medium: makeEntry("medium", r.mediumViewer, r.names.medium + " to " + viewerName),
    sum: makeEntry("sum", r.objViewer, r.names.obj + " to " + viewerName),
  };
}

/**
 * River Channel Lab step advancement rules (desktop parity, Q19).
 * Step 2 needs >= 1 still trial.
 * Step 3 needs both predictions locked in [0, 5].
 * Step 4 needs >= 1 downstream AND >= 1 upstream trial.
 */
export function canAdvanceRiverLab(lab, targetStep) {
  if (targetStep <= 1) return true;
  if (targetStep === 2) return lab.trials.still.length >= 1;
  if (targetStep === 3) {
    return (
      lab.trials.still.length >= 1 &&
      lab.predictionsLocked &&
      Number.isFinite(lab.predDown) &&
      Number.isFinite(lab.predUp) &&
      lab.predDown >= 0 &&
      lab.predDown <= 5 &&
      lab.predUp >= 0 &&
      lab.predUp <= 5
    );
  }
  if (targetStep === 4) {
    return (
      canAdvanceRiverLab(lab, 3) &&
      lab.trials.down.length >= 1 &&
      lab.trials.up.length >= 1
    );
  }
  return false;
}

/** Classify current river condition for recording trials. Returns "still" | "down" | "up" | null. */
export function riverTrialCondition(riverParams) {
  if (Math.abs(riverParams.flow) < 1e-9) return "still";
  if (Math.abs(riverParams.flow - CONFIG.river.flowRate) < 1e-6) {
    return riverParams.heading > 0 ? "down" : "up";
  }
  return null;
}

/** Record a timed river trial if valid (condition is still/down/up at 0.20 m/s and T > 0.1 s). */
export function recordRiverTrial(state, elapsedS) {
  if (!Number.isFinite(elapsedS) || elapsedS <= 0.1) return false;
  const cond = riverTrialCondition(state.params.river);
  if (!cond) return false;
  state.lab.trials[cond].push(elapsedS);
  state.lab.history.push(cond);
  state.lab.lengthLocked = true;
  // Auto-advance Step 1 -> 2 only if student presses Next, or unlock readiness
  return true;
}

/** Undo the most recently recorded river trial. */
export function undoLastRiverTrial(state) {
  const last = state.lab.history.pop();
  if (!last) return false;
  state.lab.trials[last].pop();
  const total =
    state.lab.trials.still.length +
    state.lab.trials.down.length +
    state.lab.trials.up.length;
  if (total === 0) state.lab.lengthLocked = false;
  return true;
}

/** Clear all river trials and unlock channel length. */
export function clearRiverData(state) {
  state.lab.trials.still = [];
  state.lab.trials.down = [];
  state.lab.trials.up = [];
  state.lab.history = [];
  state.lab.lengthLocked = false;
  state.lab.step = 1;
  state.lab.predictionsLocked = false;
  state.lab.freeRunUnlocked = false;
  state.params.river.flow = 0;
  state.params.river.valveOn = false;
}

/** Compute River Clipboard and Results summary table. */
export function computeRiverSummary(state) {
  const L = state.params.river.length;
  const cols = ["still", "down", "up"];
  const exact = { still: 0.50, down: 0.70, up: 0.30 };
  const out = {};
  for (const c of cols) {
    const list = state.lab.trials[c];
    const avgT = average(list);
    const speed = measuredSpeed(L, avgT);
    const pred = c === "down" ? state.lab.predDown : c === "up" ? state.lab.predUp : NaN;
    out[c] = {
      latestThree: list.slice(-3),
      count: list.length,
      avgTime: avgT,
      measured: speed,
      exact: exact[c],
      predicted: pred,
      offByPct: Number.isFinite(pred) && Number.isFinite(speed) ? percentDiff(pred, speed) : NaN,
    };
  }
  return out;
}

/** Create complete initial state for Relative Velocity VR. */
export function createRelativeVelocityVRState({
  search = "",
  calm = false,
} = {}) {
  const deep = parseDeepLink(search);
  return {
    scene: deep.scene,
    frames: {
      river: deep.scene === "river" ? deep.frame : groundFrameFor("river"),
      truck: deep.scene === "truck" ? deep.frame : groundFrameFor("truck"),
      walkway: deep.scene === "walkway" ? deep.frame : groundFrameFor("walkway"),
      kart: deep.scene === "kart" ? deep.frame : groundFrameFor("kart"),
    },
    calm: Boolean(calm),
    paused: Boolean(calm),
    timeScaleOverride: 1, // 1 | 0.5 | 0.25 (never faster than desktop scene timeScale)
    simTime: 0,
    laneDimMs: 0,
    laneDimDurationMs: FRAME_DIM_MS,
    heightMode: "seated",
    viewpointIndex: 0,
    consoleVisible: true,
    selfCheck: null,

    params: {
      river: {
        boatSpeed: CONFIG.river.boatSpeed,
        flow: 0,
        valveOn: false,
        heading: 1, // +1 downstream, -1 upstream
        length: CONFIG.river.lengthDefault,
      },
      truck: {
        truckSpeedMph: CONFIG.truck.truckSpeedMph,
        throwSpeedMph: CONFIG.truck.throwSpeedMph,
        throwDir: CONFIG.truck.throwDir,
        releaseHeight: CONFIG.truck.releaseHeight,
        released: false,
      },
      walkway: {
        beltSpeed: CONFIG.walkway.beltSpeed,
        walkSpeed: CONFIG.walkway.walkSpeed,
        walkDir: CONFIG.walkway.walkDir,
      },
      kart: {
        kartSpeedMph: CONFIG.kart.kartSpeedMph,
        boostSpeedMph: CONFIG.kart.boostSpeedMph,
        rivalSpeedMph: CONFIG.kart.rivalSpeedMph,
        boostOn: CONFIG.kart.boostOn,
      },
    },

    // World ground positions (in meters)
    world: {
      river: {
        boatX: -1.6,
        beadsX: [-2.0, -0.7, 0.5, 1.7], // index 1 is the ringed yellow "leaf"
        running: false,
        stopwatchRunning: false,
        stopwatchS: 0,
        crossedStart: false,
        finishedRun: false,
      },
      truck: {
        truckX: -3.5,
        ballX: -3.5,
        ballY: CONFIG.truck.releaseHeight,
        flagX: -1.0,
        releaseTime: 0,
        releaseX: -1.0,
        releaseVx: 0,
        trail: [],
      },
      walkway: {
        beltX: 0,
        walkerX: -2.0,
      },
      kart: {
        kartX: -8.0,
        rivalX: -8.0,
        boostX: 0,
      },
    },

    lab: {
      step: 1, // 1..4
      predDown: 0.70,
      predUp: 0.30,
      predictionsLocked: false,
      freeRunUnlocked: false,
      lengthLocked: false,
      trials: { still: [], down: [], up: [] },
      history: [],
    },
  };
}

/** Get the active frame name for the current scene. */
export function currentFrame(state) {
  return state.frames[state.scene];
}

/** Switch scene cleanly with a 200 ms lane dim (camera never moves). */
export function setScene(state, nextScene) {
  if (!SCENES.includes(nextScene) || state.scene === nextScene) return false;
  state.scene = nextScene;
  state.laneDimDurationMs = SCENE_DIM_MS;
  state.laneDimMs = state.calm ? 0 : SCENE_DIM_MS;
  return true;
}

/** Switch viewer frame cleanly with a 100 ms lane dim (camera never moves). */
export function setFrame(state, nextFrame) {
  const valid = FRAMES[state.scene];
  if (!valid.includes(nextFrame) || state.frames[state.scene] === nextFrame) return false;
  state.frames[state.scene] = nextFrame;
  state.laneDimDurationMs = FRAME_DIM_MS;
  state.laneDimMs = state.calm ? 0 : FRAME_DIM_MS;
  return true;
}

/** Toggle River valve according to Lab gating rules. */
export function toggleRiverValve(state) {
  if (state.lab.step < 3 && !state.lab.freeRunUnlocked) return false;
  const r = state.params.river;
  r.valveOn = !r.valveOn;
  r.flow = r.valveOn ? CONFIG.river.flowRate : 0;
  return true;
}

/** Adjust river free-run flow rate (only after Step 4 is unlocked). */
export function adjustRiverFlow(state, delta) {
  if (!state.lab.freeRunUnlocked) return false;
  const r = state.params.river;
  const next = Math.round((r.flow + delta) * 100) / 100;
  r.flow = Math.max(0, Math.min(CONFIG.river.flowRateMax, next));
  r.valveOn = r.flow > 0;
  return true;
}

/** Start a timed boat run across the centered gates of length L. */
export function startBoatRun(state) {
  const r = state.params.river;
  const w = state.world.river;
  const halfL = r.length / 2;
  // Start bow behind start gate on the approach side
  w.boatX = r.heading > 0 ? -halfL - 0.55 : halfL + 0.55;
  w.running = true;
  w.stopwatchRunning = false;
  w.stopwatchS = 0;
  w.crossedStart = false;
  w.finishedRun = false;
  state.paused = false;
}

/** Release / throw basketball from the truck. */
export function resetTruckThrow(state) {
  const p = state.params.truck;
  const w = state.world.truck;
  p.released = false;
  w.truckX = -3.5;
  w.ballX = -3.5;
  w.ballY = p.releaseHeight;
  w.flagX = -1.0;
  w.releaseTime = 0;
  w.releaseX = -1.0;
  w.releaseVx = 0;
  w.trail = [];
  state.paused = false;
}

/** Effective simulation time scale for the current scene (never faster than desktop default). */
export function effectiveTimeScale(state) {
  const desktopScale = CONFIG[state.scene].timeScale;
  return Math.min(desktopScale, state.timeScaleOverride);
}

/** Advance simulation physics by dtWallS wall-clock seconds. */
export function stepRelativeVelocityVR(state, dtWallS) {
  if (state.laneDimMs > 0) {
    state.laneDimMs = Math.max(0, state.laneDimMs - dtWallS * 1000);
  }
  if (state.paused) return;

  const dt = Math.min(Math.max(dtWallS, 0), 0.05) * effectiveTimeScale(state);
  stepScenePhysics(state, dt);
}

/** Advance calm mode by exactly 0.1 s of scene time. */
export function stepCalmOnce(state) {
  stepScenePhysics(state, CALM_STEP_S);
}

/** Core deterministic physics step (scene seconds dt). */
export function stepScenePhysics(state, dt) {
  state.simTime += dt;
  const scene = state.scene;

  if (scene === "river") {
    const p = state.params.river;
    const w = state.world.river;
    const span = SCENE_WORLD_SPAN.river;

    // Beads move at water flow velocity
    for (let i = 0; i < w.beadsX.length; i++) {
      w.beadsX[i] = wrapWorldX(w.beadsX[i] + p.flow * dt, span);
    }

    if (w.running) {
      const vBoat = boatGround(p.heading, p.boatSpeed, p.flow);
      const prevX = w.boatX;
      const nextX = prevX + vBoat * dt;
      const halfL = p.length / 2;
      const startGate = p.heading > 0 ? -halfL : halfL;
      const finishGate = p.heading > 0 ? halfL : -halfL;

      if (!w.crossedStart) {
        const crossed =
          (p.heading > 0 && prevX < startGate && nextX >= startGate) ||
          (p.heading < 0 && prevX > startGate && nextX <= startGate);
        if (crossed) {
          const frac = Math.abs(vBoat) > 1e-9 ? (startGate - prevX) / (nextX - prevX) : 0;
          w.crossedStart = true;
          w.stopwatchRunning = true;
          w.stopwatchS = (1 - frac) * dt;
        }
      } else if (w.stopwatchRunning) {
        const crossedFin =
          (p.heading > 0 && prevX < finishGate && nextX >= finishGate) ||
          (p.heading < 0 && prevX > finishGate && nextX <= finishGate);
        if (crossedFin) {
          const frac = Math.abs(vBoat) > 1e-9 ? (finishGate - prevX) / (nextX - prevX) : 0;
          w.stopwatchS += frac * dt;
          w.stopwatchRunning = false;
          w.finishedRun = true;
          w.running = false;
          recordRiverTrial(state, w.stopwatchS);
        } else {
          w.stopwatchS += dt;
        }
      }

      w.boatX = nextX;
      if (Math.abs(w.boatX) > span / 2 + 0.4) {
        w.running = false;
        w.stopwatchRunning = false;
      }
    }
  } else if (scene === "truck") {
    const p = state.params.truck;
    const w = state.world.truck;
    const span = SCENE_WORLD_SPAN.truck;
    const vTruck = toMs(p.truckSpeedMph);
    w.truckX += vTruck * dt;

    if (!p.released) {
      w.ballX = w.truckX;
      w.ballY = p.releaseHeight;
      if (w.truckX >= w.flagX) {
        p.released = true;
        w.releaseTime = 0;
        w.releaseX = w.truckX;
        w.releaseVx = add(p.throwDir * toMs(p.throwSpeedMph), vTruck);
        w.trail = [{ x: w.releaseX, y: p.releaseHeight }];
      }
    } else {
      w.releaseTime += dt;
      const res = ballAfterRelease(w.releaseTime, w.releaseX, w.releaseVx, p.releaseHeight, G);
      w.ballX = res.x;
      w.ballY = res.y;
      if (w.trail.length < 24) {
        const last = w.trail[w.trail.length - 1];
        if (!last || Math.hypot(res.x - last.x, res.y - last.y) > 0.12) {
          w.trail.push({ x: res.x, y: res.y });
        }
      }
      if (res.landed && w.releaseTime > fallTime(p.releaseHeight, G) + 0.65) {
        resetTruckThrow(state);
      }
    }
    if (w.truckX > span / 2 + 2) {
      resetTruckThrow(state);
    }
  } else if (scene === "walkway") {
    const p = state.params.walkway;
    const w = state.world.walkway;
    const span = SCENE_WORLD_SPAN.walkway;
    const vWalker = add(p.walkDir * p.walkSpeed, p.beltSpeed);
    w.beltX = wrapWorldX(w.beltX + p.beltSpeed * dt, span);
    w.walkerX = wrapWorldX(w.walkerX + vWalker * dt, span);
  } else if (scene === "kart") {
    const p = state.params.kart;
    const w = state.world.kart;
    const span = SCENE_WORLD_SPAN.kart;
    const vBoost = p.boostOn ? toMs(p.boostSpeedMph) : 0;
    const vKart = add(toMs(p.kartSpeedMph), vBoost);
    const vRival = toMs(p.rivalSpeedMph);
    w.boostX = wrapWorldX(w.boostX + vBoost * dt, span);
    w.kartX = wrapWorldX(w.kartX + vKart * dt, span);
    w.rivalX = wrapWorldX(w.rivalX + vRival * dt, span);
  }
}

/**
 * Console HUD button definitions (1024 x 768 canvas, all hit targets >= 112 px).
 * Concise labels so zero text overflows or overlaps.
 */
export const RELV_CONSOLE_WIDTH = 1280;
export const RELV_CONSOLE_HEIGHT = 1560;
export const RELV_BOARD_WIDTH = 1280;
export const RELV_BOARD_HEIGHT = 1020;

const CONSOLE_COLS = 2;
const CONSOLE_MARGIN = 32;
const CONSOLE_GAP = 20;
const CONSOLE_TOP = 128;
const CONSOLE_BTN_W = Math.floor((RELV_CONSOLE_WIDTH - CONSOLE_MARGIN * 2 - CONSOLE_GAP * (CONSOLE_COLS - 1)) / CONSOLE_COLS);
const CONSOLE_BTN_H = 128;
const CONSOLE_ROW_PITCH = 140;

function placeConsoleButton(buttons, spec) {
  const index = buttons.length;
  const col = index % CONSOLE_COLS;
  const row = Math.floor(index / CONSOLE_COLS);
  buttons.push({
    id: spec.id,
    label: spec.label,
    x: CONSOLE_MARGIN + col * (CONSOLE_BTN_W + CONSOLE_GAP),
    y: CONSOLE_TOP + row * CONSOLE_ROW_PITCH,
    w: CONSOLE_BTN_W,
    h: CONSOLE_BTN_H,
    active: !!spec.active,
    disabled: !!spec.disabled,
  });
}

export function getRelvConsoleButtons(state) {
  const buttons = [];
  placeConsoleButton(buttons, { id: "scene:river", label: "River Lab", active: state.scene === "river" });
  placeConsoleButton(buttons, { id: "scene:truck", label: "Truck", active: state.scene === "truck" });
  placeConsoleButton(buttons, { id: "scene:walkway", label: "Walkway", active: state.scene === "walkway" });
  placeConsoleButton(buttons, { id: "scene:kart", label: "Kart", active: state.scene === "kart" });

  const sceneFrames = FRAMES[state.scene];
  const activeF = currentFrame(state);
  sceneFrames.forEach((f) => {
    placeConsoleButton(buttons, { id: "frame:" + f, label: FRAME_LABELS[f], active: activeF === f });
  });

  const actionLabel =
    state.scene === "river"
      ? "Run Boat"
      : state.scene === "truck"
        ? "Throw"
        : state.calm
          ? "Step 0.1s"
          : "Reset";
  const actionId =
    state.scene === "river"
      ? "action:runBoat"
      : state.scene === "truck"
        ? "action:throwAgain"
        : state.calm
          ? "action:calmStep"
          : "action:reset";

  placeConsoleButton(buttons, { id: "action:playPause", label: state.paused ? "Play" : "Pause", active: !state.paused });
  placeConsoleButton(buttons, { id: actionId, label: actionLabel });
  placeConsoleButton(buttons, { id: "view:next", label: RELV_VIEWPOINTS[state.viewpointIndex].label });

  if (state.scene === "river") {
    const r = state.params.river;
    placeConsoleButton(buttons, { id: "river:headingDown", label: "Down", active: r.heading > 0 });
    placeConsoleButton(buttons, { id: "river:headingUp", label: "Up", active: r.heading < 0 });
    placeConsoleButton(buttons, {
      id: "river:valve",
      label: (state.lab.step < 3 && !state.lab.freeRunUnlocked) ? "Locked" : (r.valveOn ? "Valve on" : "Valve off"),
      active: r.valveOn,
      disabled: state.lab.step < 3 && !state.lab.freeRunUnlocked,
    });
    placeConsoleButton(buttons, { id: "river:nextStep", label: "Step " + state.lab.step + "/4" });
    placeConsoleButton(buttons, { id: "river:undo", label: "Undo" });
    placeConsoleButton(buttons, { id: "river:clear", label: "Clear" });
  } else if (state.scene === "truck") {
    const t = state.params.truck;
    placeConsoleButton(buttons, { id: "truck:dirBack", label: "Backward", active: t.throwDir === -1 });
    placeConsoleButton(buttons, { id: "truck:dirDrop", label: "Let Go", active: t.throwDir === 0 });
    placeConsoleButton(buttons, { id: "truck:dirFwd", label: "Forward", active: t.throwDir === 1 });
    placeConsoleButton(buttons, { id: "truck:speedDown", label: "Truck -5" });
    placeConsoleButton(buttons, { id: "truck:speedUp", label: "Truck +5" });
    placeConsoleButton(buttons, { id: "truck:throwDown", label: "Throw -5" });
    placeConsoleButton(buttons, { id: "truck:throwUp", label: "Throw +5" });
  } else if (state.scene === "walkway") {
    const w = state.params.walkway;
    placeConsoleButton(buttons, { id: "walk:with", label: "With Belt", active: w.walkDir === 1 });
    placeConsoleButton(buttons, { id: "walk:still", label: "Stand Still", active: w.walkDir === 0 });
    placeConsoleButton(buttons, { id: "walk:against", label: "Against", active: w.walkDir === -1 });
    placeConsoleButton(buttons, { id: "walk:beltDown", label: "Belt -" });
    placeConsoleButton(buttons, { id: "walk:beltUp", label: "Belt +" });
    placeConsoleButton(buttons, { id: "walk:speedDown", label: "Walk -" });
    placeConsoleButton(buttons, { id: "walk:speedUp", label: "Walk +" });
  } else if (state.scene === "kart") {
    const k = state.params.kart;
    placeConsoleButton(buttons, { id: "kart:boostToggle", label: k.boostOn ? "Boost: On" : "Boost: Off", active: k.boostOn });
    placeConsoleButton(buttons, { id: "kart:kartDown", label: "Kart -5" });
    placeConsoleButton(buttons, { id: "kart:kartUp", label: "Kart +5" });
    placeConsoleButton(buttons, { id: "kart:boostDown", label: "Boost -5" });
    placeConsoleButton(buttons, { id: "kart:boostUp", label: "Boost +5" });
    placeConsoleButton(buttons, { id: "kart:rivalDown", label: "Rival -5" });
    placeConsoleButton(buttons, { id: "kart:rivalUp", label: "Rival +5" });
  }

  if (buttons.length % CONSOLE_COLS !== 0) {
    placeConsoleButton(buttons, {
      id: "view:height",
      label: state.heightMode === "standing" ? "Seat" : "Stand",
      active: state.heightMode === "standing",
    });
  }

  const last = buttons[buttons.length - 1];
  buttons.push({
    id: "exit",
    label: "Exit VR",
    x: CONSOLE_MARGIN,
    y: last.y + last.h + 20,
    w: RELV_CONSOLE_WIDTH - CONSOLE_MARGIN * 2,
    h: CONSOLE_BTN_H,
    active: false,
    disabled: false,
    exit: true,
  });

  return buttons;
}
