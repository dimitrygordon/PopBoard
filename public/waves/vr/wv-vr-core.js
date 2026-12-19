// Pure state, bench mapping, Q16 longitudinal guardrail, and telemetry core for #33 Waves & Interference VR.
// Imports ../waves-physics.js read-only (never modifies or duplicates desktop physics).

import {
  SOUND_SPEED,
  RIPPLE_SPEED,
  STRING_MU,
  BEAT_F1,
  DOPPLER_F,
  SINGLE_SLIT_WIDTH,
  MODES,
  MODE_LABELS,
  SLIDERS,
  defaults,
  parseQuery,
  readouts,
  travelling,
  wavelength,
  period,
  pulseOnString,
  twoPulses,
  standing,
  stringSpeed,
  nodePositions,
  antinodePositions,
  pathDifference,
  interferenceKind,
  rippleHeight,
  maxOrder,
  slitIntensity,
  wavelengthRGB,
  beatSignal,
  fmtNum,
} from "../waves-physics.js";

export {
  SOUND_SPEED,
  RIPPLE_SPEED,
  STRING_MU,
  BEAT_F1,
  DOPPLER_F,
  SINGLE_SLIT_WIDTH,
  MODES,
  MODE_LABELS,
  SLIDERS,
  defaults,
  parseQuery,
  readouts,
  travelling,
  wavelength,
  period,
  pulseOnString,
  twoPulses,
  standing,
  stringSpeed,
  nodePositions,
  antinodePositions,
  pathDifference,
  interferenceKind,
  rippleHeight,
  maxOrder,
  slitIntensity,
  wavelengthRGB,
  beatSignal,
  fmtNum,
};

export const BENCH_BY_MODE = Object.freeze({
  basics: "A",
  reflect: "A",
  superpose: "A",
  standing: "A",
  sandbox: "A",
  ripple: "B",
  slit: "C",
  beats: "C",
  doppler: "C",
});

export const BENCH_LABELS = Object.freeze({
  A: "Bench A: Wave Bench",
  B: "Bench B: Two-Source Interference Table",
  C: "Bench C: Light & Sound Bench",
});

// Colorblind-safe Okabe-Ito wave encodings (never red/green)
export const WAVE_STYLES = Object.freeze({
  wave1: { hex: 0x56b4e9, css: "#56B4E9", style: "solid", label: "Wave 1 (Cyan solid)" },
  wave2: { hex: 0xe6b84c, css: "#E6B84C", style: "dashed", label: "Wave 2 (Gold dashed)" },
  sum: { hex: 0x7ce8e0, css: "#7CE8E0", style: "thick-solid", label: "Sum (Ice Cyan)" },
  node: { hex: 0xcc79a7, css: "#CC79A7", marker: "ring-N", label: "N" },
  antinode: { hex: 0xf0e442, css: "#F0E442", marker: "dot-A", label: "A" },
});

export const PROBE_MARKERS = Object.freeze({
  constructive: { shape: "filled-ring", icon: "(O)", label: "constructive" },
  destructive: { shape: "crossed-ring", icon: "(X)", label: "destructive" },
  "in between": { shape: "half-ring", icon: "(D)", label: "in between" },
});

// CRITICAL Q16 GUARDRAIL: longitudinal beads MUST NEVER cross neighboring columns.
export const LONGITUDINAL_COLS = 70;
export const LONGITUDINAL_ROWS = 5;
export const BENCH_LENGTH_M = 0.90;
export const COLUMN_SPACING_M = BENCH_LENGTH_M / LONGITUDINAL_COLS;
export const MAX_VISUAL_SWING_RATIO = 0.45;
export const MAX_VISUAL_SWING_M = MAX_VISUAL_SWING_RATIO * COLUMN_SPACING_M;
export const LONGITUDINAL_CLARITY_CAPTION = "Displacement scaled for clarity";

export const PROBE_BOUNDS = Object.freeze({
  xMin: 0.01,
  xMax: 0.41,
  yMin: -0.16,
  yMax: 0.16,
});

export const RIPPLE_MAX_HEIGHT_M = 0.004; // 4 mm max vertical displacement on Bench B
export const SEATED_CENTER_Y = 0.95;
export const STANDING_CENTER_Y = 1.25;
export const CENTER_Z = -0.88;

export const SELF_CHECK_LEVELS = Object.freeze(["Got It", "Getting There", "Got Stuck"]);

export const WV_VIEWPOINTS = Object.freeze([
  { id: "oblique", label: "Oblique Bench", position: [0, 0, 0], yawDeg: 0 },
  { id: "top", label: "Top Ripple View", position: [0, 0.34, -0.22], yawDeg: 0 },
  { id: "side", label: "Side Profile", position: [0, -0.05, 0.12], yawDeg: 0 },
]);

export function benchForMode(mode) {
  return BENCH_BY_MODE[mode] || "A";
}

/**
 * Compute longitudinal bead x-positions across 70 columns along the 0.90 m bench.
 * Enforces Q16 guardrail: |visualDx| <= 0.45 * COLUMN_SPACING_M at ALL amplitudes
 * (including max amp = 5 cm), guaranteeing strictly monotonic column ordering (zero crossing).
 */
export function computeLongitudinalBeadPositions(t, { amp = 2, freq = 1, speed = 1 } = {}) {
  const lam = wavelength(speed, freq);
  const maxAmpCm = SLIDERS.amp ? SLIDERS.amp.max : 5;
  // Scale physical displacement [0..maxAmpCm] smoothly into [0..MAX_VISUAL_SWING_M]
  const visualAmp = Math.min(MAX_VISUAL_SWING_M, (Math.max(0, amp) / maxAmpCm) * MAX_VISUAL_SWING_M);
  const viewWidthM = 4.0; // desktop basics view is 4 m wide
  const positions = new Float64Array(LONGITUDINAL_COLS);
  let maxObservedSwing = 0;

  for (let c = 0; c < LONGITUDINAL_COLS; c++) {
    const frac = (c + 0.5) / LONGITUDINAL_COLS;
    const xBase = -BENCH_LENGTH_M * 0.5 + frac * BENCH_LENGTH_M;
    const physX = frac * viewWidthM;
    const rawNorm = travelling(physX, t, { A: 1, lambda: lam, f: freq, dir: 1 });
    const dx = Math.max(-MAX_VISUAL_SWING_M, Math.min(MAX_VISUAL_SWING_M, rawNorm * visualAmp));
    if (Math.abs(dx) > maxObservedSwing) maxObservedSwing = Math.abs(dx);
    positions[c] = xBase + dx;
  }

  return {
    positions,
    columnSpacing: COLUMN_SPACING_M,
    maxVisualSwing: MAX_VISUAL_SWING_M,
    maxObservedSwing,
    caption: LONGITUDINAL_CLARITY_CAPTION,
  };
}

export function clampProbe(x, y) {
  return {
    x: Math.max(PROBE_BOUNDS.xMin, Math.min(PROBE_BOUNDS.xMax, x)),
    y: Math.max(PROBE_BOUNDS.yMin, Math.min(PROBE_BOUNDS.yMax, y)),
  };
}

export function createWavesVRState({ search = "" } = {}) {
  const q = parseQuery(search);
  const mode = q.mode && MODES.includes(q.mode) ? q.mode : "basics";
  const sim = defaults();
  return {
    mode,
    sim,
    time: 0,
    timeScale: 1.0,
    paused: false,
    standing: false,
    traceBead: false,
    selfCheck: "Got It",
  };
}

export function getWavesTelemetry(state) {
  const bench = benchForMode(state.mode);
  const r = readouts(state.mode, state.sim);
  const modeTitle = MODE_LABELS[state.mode] || state.mode;
  const lines = [
    BENCH_LABELS[bench] + "  |  Mode: " + modeTitle,
  ];

  if (state.mode === "basics") {
    lines.push(
      "Kind: " + state.sim.kind + "  |  A = " + fmtNum(r.A_cm) + " cm  |  f = " + fmtNum(r.f_Hz) + " Hz  |  v = " + fmtNum(r.v_ms) + " m/s"
    );
    lines.push("lambda = v / f = " + fmtNum(r.lambda_m) + " m  |  T = 1 / f = " + fmtNum(r.T_s) + " s");
    if (state.sim.kind === "longitudinal") {
      lines.push(LONGITUDINAL_CLARITY_CAPTION + " (compressions = crowded, rarefactions = spread)");
    } else {
      lines.push("Marked bead moves up and down in place (does not travel).");
    }
  } else if (state.mode === "reflect") {
    lines.push("End: " + state.sim.end + " (sign = " + r.sign + ")  |  v = " + fmtNum(r.v_ms) + " m/s  |  round trip = " + fmtNum(r.back_s) + " s");
    lines.push(state.sim.end === "fixed" ? "Fixed end returns inverted (-1)." : "Free end returns upright (+1) and reaches 2A.");
  } else if (state.mode === "superpose") {
    lines.push("Wave 1 (Cyan solid) A1 = " + fmtNum(r.A1_cm) + " cm  |  Wave 2 (Gold dashed) A2 = " + fmtNum(r.A2_cm) + " cm");
    lines.push("Overlap peak (Sum Ice Cyan) = " + fmtNum(r.peak_cm) + " cm  |  After passing, each pulse keeps its shape.");
  } else if (state.mode === "standing") {
    lines.push("n = " + state.sim.n + "  |  v = " + fmtNum(r.v_ms) + " m/s  |  f_n = " + fmtNum(r.f_Hz) + " Hz  |  lambda_n = " + fmtNum(r.lambda_m) + " m");
    lines.push("Nodes (N): " + r.nodes + "  |  Antinodes (A): " + r.antinodes + "  |  mu = " + (STRING_MU * 1000) + " g/m");
  } else if (state.mode === "ripple") {
    const marker = PROBE_MARKERS[r.kind] || PROBE_MARKERS["in between"];
    lines.push("lambda = " + fmtNum(r.lambda_cm) + " cm  |  r1 = " + fmtNum(r.r1_cm) + " cm  |  r2 = " + fmtNum(r.r2_cm) + " cm");
    lines.push("Delta r = " + fmtNum(r.delta_cm) + " cm (" + fmtNum(r.ratio) + " lambda)  |  " + marker.icon + " " + marker.label);
    lines.push("Shown 4x slower. Single-hue luminance water height (<= 4 mm).");
  } else if (state.mode === "slit") {
    lines.push("Slits: " + state.sim.slits + "  |  lambda = " + state.sim.lambdaNm + " nm  |  d = " + state.sim.slitD + " mm  |  L = " + state.sim.screenL + " m");
    if (state.sim.slits === 2) {
      lines.push("theta1 = " + fmtNum(r.theta1_deg) + " deg  |  fringe spacing = " + fmtNum(r.spacing_mm) + " mm  |  bright / dark bars");
    } else {
      lines.push("1st dark theta1 = " + fmtNum(r.theta1_deg) + " deg  |  central width = " + fmtNum(r.central_mm) + " mm  |  bright / dark bars");
    }
  } else if (state.mode === "beats") {
    lines.push("f1 = " + r.f1_Hz + " Hz  |  f2 = " + fmtNum(r.f2_Hz) + " Hz  |  f_beat = |f1 - f2| = " + fmtNum(r.beat_Hz) + " Hz");
    lines.push("Beat period = " + fmtNum(r.beatPeriod_s) + " s  |  Envelope 2|cos(pi (f1 - f2) t)|");
  } else if (state.mode === "doppler") {
    lines.push("v_s = " + fmtNum(r.vs_ms) + " m/s (Mach " + fmtNum(r.mach, 2) + ")  |  c_sound = " + SOUND_SPEED + " m/s");
    lines.push("Ahead: " + fmtNum(r.ahead_Hz) + " Hz  |  Behind: " + fmtNum(r.behind_Hz) + " Hz  |  Wave speed stays 343 m/s.");
  } else {
    lines.push("Wave 1 (Cyan solid): A1=" + fmtNum(r.a1_cm) + " cm, lam1=" + fmtNum(r.lambda1_m) + " m");
    lines.push("Wave 2 (Gold dashed): A2=" + fmtNum(r.a2_cm) + " cm, lam2=" + fmtNum(r.lambda2_m) + " m  |  Sum in Ice Cyan");
  }

  return {
    title: "Waves & Interference Telemetry",
    readouts: lines,
    bench,
    readoutValues: r,
  };
}
