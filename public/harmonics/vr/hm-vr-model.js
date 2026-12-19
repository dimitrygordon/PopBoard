// Harmonics VR model. Pure ES module mirroring window.HarmonicsSandbox, plus
// Tesla Correction 1: pressure is 90 deg shifted in SPACE and in phase in TIME.

export const VISUAL_HZ = 0.9;
export const CLARINET_PRESET = Object.freeze([1, 0, 0.55, 0, 0.3, 0]);
export const PRESETS = Object.freeze({
  pure: Object.freeze([1, 0, 0, 0, 0, 0]),
  string: Object.freeze([1, 0.5, 0.33, 0.25, 0.2, 0.17]),
  clarinet: CLARINET_PRESET,
  bright: Object.freeze([1, 0.8, 0.65, 0.5, 0.4, 0.3])
});

export const DISCLAIMERS = Object.freeze([
  "SLOW-MOTION VISUALIZATION: Audible waves vibrate 50 to 1,500+ times per second; 3D string and air-parcel motion is slowed to a visual ~0.9 Hz base cycle so nodes and antinodes are clearly visible.",
  "IDEALIZED BOUNDARY MODEL: Zero string stiffness (exact integer harmonics; no inharmonicity) and zero pipe open-end correction (real pipes add ~0.3 diameter per open end).",
  "DISPLACEMENT AMPLITUDE: Air-parcel excursion is exaggerated ~100x inside the tube for 3D visibility; longitudinal wave direction (along X) is true to physics."
]);

export function stringSpeed(T, mu) {
  return Math.sqrt(T / mu);
}
export function stringFundamental(L, T, mu) {
  return stringSpeed(T, mu) / (2 * L);
}
export function stringHarmonic(n, L, T, mu) {
  return n * stringFundamental(L, T, mu);
}
export function stringWavelength(n, L) {
  return (2 * L) / n;
}
export function resonanceResponse(f, f1, Q) {
  let best = 0;
  for (let n = 1; n <= 8; n++) {
    const fn = n * f1;
    const d = (f - fn) / (fn / (2 * Q));
    const r = 1 / Math.sqrt(1 + d * d);
    if (r > best) best = r;
  }
  return best;
}
export function soundSpeed(tempC) {
  return 331 + 0.6 * tempC;
}
export function airFrequency(type, mode, L, tempC) {
  const v = soundSpeed(tempC);
  if (type === "openclosed") return ((2 * mode - 1) * v) / (4 * L);
  return (mode * v) / (2 * L);
}
export function airHarmonicNumber(type, mode) {
  return type === "openclosed" ? 2 * mode - 1 : mode;
}
export function beatFrequency(f1, f2) {
  return Math.abs(f1 - f2);
}
export function sumSample(comps, t) {
  let s = 0;
  for (let i = 0; i < comps.length; i++) {
    const c = comps[i];
    s += c.a * Math.sin(2 * Math.PI * c.f * t + (c.phase || 0));
  }
  return s;
}
export function fourierSum(harmonics, f1, t) {
  let s = 0;
  for (let k = 0; k < harmonics.length; k++) {
    s += harmonics[k] * Math.sin(2 * Math.PI * (k + 1) * f1 * t);
  }
  return s;
}

/** Spatial displacement shape. xf = x / L in [0, 1]. */
export function displacementShape(type, harm, xf) {
  if (type === "openclosed") return Math.sin((harm * Math.PI * xf) / 2);
  return Math.cos(harm * Math.PI * xf);
}

/**
 * Spatial pressure shape from Delta P ~ -d(xi)/dx.
 * Open-open: xi ~ cos, so -d xi/dx ~ sin.
 * Open-closed (closed at x=0): xi ~ sin, so -d xi/dx ~ -cos. We store the
 * signed shape; nodes and antinodes are what the visualization uses.
 */
export function pressureShape(type, harm, xf) {
  if (type === "openclosed") return -Math.cos((harm * Math.PI * xf) / 2);
  return Math.sin(harm * Math.PI * xf);
}

/** Instantaneous displacement. Temporal factor is cos(omega t). */
export function displacementAt(type, harm, xf, t, visualHz = VISUAL_HZ) {
  return displacementShape(type, harm, xf) * Math.cos(2 * Math.PI * visualHz * t);
}

/**
 * Instantaneous pressure. SAME temporal factor as displacement (0 deg in time).
 * Never multiply by sin(omega t).
 */
export function pressureAt(type, harm, xf, t, visualHz = VISUAL_HZ) {
  return pressureShape(type, harm, xf) * Math.cos(2 * Math.PI * visualHz * t);
}

export function temporalPeakTimes(visualHz = VISUAL_HZ, cycles = 2, samples = 720) {
  const T = cycles / visualHz;
  let tXi = 0, tP = 0, maxXi = -Infinity, maxP = -Infinity;
  for (let i = 0; i <= samples; i++) {
    const t = (T * i) / samples;
    const xi = Math.abs(displacementAt("openopen", 1, 0, t, visualHz));
    const p = Math.abs(pressureAt("openopen", 1, 0.5, t, visualHz));
    if (xi > maxXi) { maxXi = xi; tXi = t; }
    if (p > maxP) { maxP = p; tP = t; }
  }
  return { tXi, tP, maxXi, maxP };
}

export function defaultHarmonicsState() {
  return {
    mode: "string",
    n: 1,
    L: 1,
    T: 100,
    mu: 0.01,
    driveF: 50,
    driveA: 0.7,
    Q: 18,
    airType: "openopen",
    airMode: 1,
    airL: 0.85,
    airTemp: 20,
    airView: "both",
    timF: 220,
    harmonics: PRESETS.string.slice(),
    audioMuted: true,
    playing: true,
    showTraveling: false,
    showNodes: true,
    equationsOpen: false,
    viewpoint: 0,
    phase: 0
  };
}

export function applyPreset(name) {
  const src = PRESETS[name] || PRESETS.pure;
  return src.slice();
}
