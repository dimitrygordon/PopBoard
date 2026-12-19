// Pure state and presentation core for #21 Newton's Cannonball Fire VR (/study-newtons-cannonball-fire).
// Imports ncf-physics.js directly for 100% speed, path, classification, and practice answer parity.

import {
  GM_E,
  R_E,
  H_DEFAULT,
  H_MIN,
  H_MAX,
  H_STEP,
  V_MAX,
  V_STEP,
  PRESETS,
  VISUAL,
  MOTION,
} from "../ncf-config.js";

import {
  classify,
  outcomeLabel,
  samplePath,
  presetSpeed,
  presetsAt,
  vOrbit,
  vEscape,
  launchRadius,
  clamp,
  formatKmS,
  formatMin,
  practiceAnswers,
  applySandbox,
} from "../ncf-physics.js";

import { STRINGS } from "../ncf-strings.js";

export {
  GM_E,
  R_E,
  H_DEFAULT,
  H_MIN,
  H_MAX,
  H_STEP,
  V_MAX,
  V_STEP,
  PRESETS,
  VISUAL,
  MOTION,
  classify,
  outcomeLabel,
  samplePath,
  presetSpeed,
  presetsAt,
  vOrbit,
  vEscape,
  launchRadius,
  practiceAnswers,
  applySandbox,
  STRINGS,
};

export const EARTH_VIS_RADIUS_M = 0.26;
export const SEATED_CENTER_Y = 1.05;
export const STANDING_CENTER_Y = 1.35;
export const CENTER_Z = -1.05;
export const SELF_CHECK_LEVELS = Object.freeze(["Got It", "Getting There", "Got Stuck"]);
export const HEIGHT_PRESETS_M = Object.freeze([8000, 150000, 400000, 1000000]);

export const ESCAPE_CAPTION = "Escape path shown schematically.";

// Numbered shape badges + dash patterns for colorblind-safe preset redundancy.
// Never hardcode "Falls" on any preset button: live classify() determines outcome.
export const PRESET_STYLES = Object.freeze({
  blue:   { num: 1, buttonLabel: "1 [O] Blue",   shape: "circle",   badge: "1 [O]",  dash: "solid",     dashSize: 0,     gapSize: 0,     hex: 0x56b4e9 },
  green:  { num: 2, buttonLabel: "2 [<>] Green", shape: "diamond",  badge: "2 [<>]", dash: "dashed",    dashSize: 0.018, gapSize: 0.010, hex: 0x009e73 },
  red:    { num: 3, buttonLabel: "3 [] Red",     shape: "square",   badge: "3 []",   dash: "solid",     dashSize: 0,     gapSize: 0,     hex: 0xd55e00 },
  yellow: { num: 4, buttonLabel: "4 [^] Yellow", shape: "triangle", badge: "4 [^]",  dash: "dot-dash",  dashSize: 0.012, gapSize: 0.008, hex: 0xf0e442 },
  escape: { num: 5, buttonLabel: "5 [>] Escape", shape: "chevron",  badge: "5 [>]",  dash: "long-dash", dashSize: 0.028, gapSize: 0.014, hex: 0xf3ead6 },
});

export const NCF_VIEWPOINTS = Object.freeze([
  { id: "front", label: "Front Plane", position: [0, 0, 0], yawDeg: 0 },
  { id: "oblique", label: "Oblique", position: [0.32, 0.16, -0.18], yawDeg: -16 },
]);

export function parseDeepLinks(search = "") {
  const params = new URLSearchParams(search);
  const rawH = params.get("h");
  const rawV = params.get("v");
  const h = rawH !== null && Number.isFinite(Number(rawH))
    ? clamp(Number(rawH), H_MIN, H_MAX)
    : H_DEFAULT;
  const v = rawV !== null && Number.isFinite(Number(rawV))
    ? clamp(Number(rawV), 0, V_MAX)
    : Math.round(presetSpeed(PRESETS[2], h)); // default Red (circular) so preview shows an orbit
  return { h, v, hasV: rawV !== null };
}

export function createNCFVRState({ search = "", calm = false } = {}) {
  const dl = parseDeepLinks(search);
  const state = {
    h: dl.h,
    v: dl.v,
    calm: Boolean(calm),
    standing: false,
    consoleMode: "sandbox", // sandbox | derive | practice
    deriveIdx: 0,
    practiceIdx: 0,
    practiceStepRevealed: 1,
    activePresetId: dl.hasV ? null : "red",
    shots: [],
    activeShot: null,
    animProgress: 1,
    selfCheck: "Got It",
    statusNote: "",
  };
  return state;
}

export function pickManualStyleKey(flight) {
  if (flight.kind === "circular") return "red";
  if (flight.kind === "ellipse" || flight.kind === "ellipseApo") return "yellow";
  if (flight.kind === "escape") return "escape";
  if (flight.kind === "falls" && Number.isFinite(flight.angle) && flight.angle > Math.PI / 3) return "green";
  return "blue";
}

export function fireShot(state, presetId = null) {
  let v = state.v;
  let styleKey = null;
  if (presetId) {
    const preset = PRESETS.find((p) => p.id === presetId);
    if (preset) {
      v = Math.round(presetSpeed(preset, state.h) / V_STEP) * V_STEP;
      state.v = clamp(v, 0, V_MAX);
      state.activePresetId = preset.id;
      styleKey = preset.id;
    }
  }
  const sampled = samplePath(state.v, state.h, GM_E, R_E, 360);
  if (!styleKey) styleKey = pickManualStyleKey(sampled);
  const style = PRESET_STYLES[styleKey] || PRESET_STYLES.blue;
  const shot = {
    id: state.shots.length + 1,
    v: state.v,
    h: state.h,
    presetId: presetId || null,
    styleKey,
    style,
    flight: sampled,
    outcome: outcomeLabel(sampled.kind),
    points: sampled.points || [],
  };
  state.shots.push(shot);
  if (state.shots.length > 10) state.shots.shift();
  state.activeShot = shot;
  state.animProgress = state.calm ? 1 : 0;
  return shot;
}

export function setMountainHeight(state, newH) {
  const clamped = clamp(Math.round(newH / H_STEP) * H_STEP, H_MIN, H_MAX);
  if (clamped !== state.h) {
    state.h = clamped;
    // Height change clears stored trails (flat parity).
    state.shots = [];
    state.activeShot = null;
    state.animProgress = 1;
  }
}

export function clearShots(state) {
  state.shots = [];
  state.activeShot = null;
  state.animProgress = 1;
}

export function applyPracticeProblem(state, problemId) {
  const res = applySandbox(problemId);
  if (!res) {
    state.statusNote = problemId === "moon" ? STRINGS.applyMoon : STRINGS.applyPlanet;
    return null;
  }
  setMountainHeight(state, res.h);
  state.v = clamp(Math.round(res.v / V_STEP) * V_STEP, 0, V_MAX);
  state.statusNote = res.note === "surface" ? STRINGS.peakNote : "";
  return fireShot(state, null);
}

export function getNCFTelemetry(state) {
  const r0 = launchRadius(state.h);
  const vc = vOrbit(r0);
  const vesc = vEscape(r0);
  const live = classify(state.v, state.h);
  const outcome = outcomeLabel(live.kind);
  const readouts = [];

  if (state.consoleMode === "derive") {
    const step = STRINGS.derive.steps[state.deriveIdx] || STRINGS.derive.steps[0];
    readouts.push({ label: "Derive " + (state.deriveIdx + 1) + "/8", value: step.title });
    readouts.push({ label: "Equation", value: step.eq });
    readouts.push({ label: "Idea", value: step.body.slice(0, 72) });
    readouts.push({ label: "v_orbit / v_esc", value: formatKmS(vc) + " | " + formatKmS(vesc) });
    return { title: "Derive It: Orbital Speed", readouts };
  }

  if (state.consoleMode === "practice") {
    const prob = STRINGS.problems[state.practiceIdx] || STRINGS.problems[0];
    const ans = practiceAnswers()[prob.id];
    readouts.push({ label: "Practice " + (state.practiceIdx + 1) + "/6", value: prob.title });
    if (ans) {
      readouts.push({
        label: "Computed Answer",
        value: "v_orbit=" + formatKmS(ans.vOrbit) + (ans.period ? " | T=" + formatMin(ans.period) : ""),
      });
    }
    const stepObj = prob.steps[Math.min(state.practiceStepRevealed - 1, prob.steps.length - 1)];
    readouts.push({ label: "Step " + state.practiceStepRevealed + "/" + prob.steps.length, value: stepObj.title });
    if (state.statusNote) readouts.push({ label: "Note", value: state.statusNote.slice(0, 68) });
    return { title: "Practice Problems (M7 L2)", readouts };
  }

  readouts.push({
    label: "Launch v / Height",
    value: formatKmS(state.v) + " | h = " + (state.h / 1000).toFixed(0) + " km",
  });
  readouts.push({
    label: "v_orbit / v_esc",
    value: formatKmS(vc) + " | " + formatKmS(vesc),
  });
  readouts.push({
    label: "Live Outcome",
    value: outcome + (live.bound ? " (T=" + formatMin(live.period) + ")" : ""),
  });
  const noteText = live.kind === "escape"
    ? ESCAPE_CAPTION
    : state.h <= H_MIN + 1
      ? STRINGS.peakNote
      : "Stored shots: " + state.shots.length + "/10 | No air resistance";
  readouts.push({ label: "Note", value: noteText });

  return {
    title: "Newton's Cannonball Telemetry",
    readouts,
  };
}
