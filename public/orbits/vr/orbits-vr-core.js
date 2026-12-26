// Pure logic, state, and telemetry formatting for #10 Orbital Mechanics & Gravity Playground VR.
// Imports existing flat physics modules read-only so VR numbers match desktop 1-to-1.

import {
  G,
  PRESETS,
  buildPreset,
  createSystem,
  step,
  totalEnergy,
  totalMomentum,
  totalAngularMomentum,
  orbitalElements,
  specificEnergy,
  escapeVelocity,
  circularVelocity,
  dominantBody,
  lagrangePoints,
  predict,
  detectResonance,
  createStabilityTracker,
  modeFromSearch,
  defaultRadius,
  makeBody,
} from "../../orbits-physics.js";

import {
  PLANETS as SOLAR_PLANETS,
  ORDER as SOLAR_ORDER,
  SPEEDS as SOLAR_SPEEDS,
  DEFAULT_SPEED as SOLAR_DEFAULT_SPEED,
  MAX_PLANETS as SOLAR_MAX_PLANETS,
  DIST_POWER as SOLAR_DIST_POWER,
  NOT_TO_SCALE as SOLAR_NOT_TO_SCALE,
  MODEL_NOTE as SOLAR_MODEL_NOTE,
  FUN as SOLAR_FUN,
  createSystem as createSolarSystem,
  realSystem,
  step as stepSolar,
  addPlanet,
  removePlanet,
  flingVelocity,
  predictPath,
  stableYears,
  elements as solarElements,
  squash as solarSquash,
} from "../solar/so-model.js";

export const ORBITS_WARPS = Object.freeze([1, 4, 16, 0.25]);
export const ORBITS_BASE_RATE = 1.0;

export const MASS_DIAL = Object.freeze({
  planet: Object.freeze({ S: 3e-6, M: 1e-4, L: 1e-3 }),
  star: Object.freeze({ S: 0.1, M: 0.5, L: 1.0 }),
});

export const PLAYGROUND_PRESET_IDS = Object.freeze(Object.keys(PRESETS));

export const ORBITS_VIEWPOINTS = Object.freeze([
  Object.freeze({ id: "tabletop", label: "Tabletop", position: [0, 0, 0.25], yawDeg: 0 }),
  Object.freeze({ id: "edge-on", label: "Edge-on", position: [0, -0.35, 0.15], yawDeg: 0 }),
  Object.freeze({ id: "top-down", label: "Top-down", position: [0, 0.55, -0.35], yawDeg: 0 }),
]);

export const SELF_CHECK_LEVELS = Object.freeze(["Got It", "Getting There", "Got Stuck"]);

export const ESCAPE_SPEED_LABEL = "escape speed from the whole system";
export const PLAYGROUND_SCALE_NOTE = "Body sizes enlarged for visibility.";
export const SOLAR_SCALE_DISCLAIMER = SOLAR_NOT_TO_SCALE;
export const SOLAR_MODEL_DISCLAIMER = SOLAR_MODEL_NOTE;

export const TABLE_RADIUS_M = 0.60;
export const PLAYGROUND_WORLD_RADIUS = 2.2;
export const SEATED_TABLE_Y = 0.95;
export const STANDING_TABLE_Y = 1.25;

export function fmtVal(x, digits = 3) {
  if (!Number.isFinite(x)) return "n/a";
  if (Math.abs(x) < 1e-9) return "0";
  if (Math.abs(x) >= 1e4 || Math.abs(x) < 1e-3) return x.toExponential(2);
  return Number(x.toPrecision(digits)).toString();
}

export function fmtPeriodYears(periodRad) {
  if (!Number.isFinite(periodRad) || periodRad <= 0) return "escape";
  return fmtVal(periodRad / (2 * Math.PI), 3) + " yr";
}

export function bodyCountLabel(n) {
  return n + (n === 1 ? " body" : " bodies");
}

export function speedStateLabel(body, sys) {
  if (!body || body.kind === "star") return "n/a";
  const speed = Math.hypot(body.vx, body.vy);
  const escape = escapeVelocity(sys, body.x, body.y);
  const tag = speed > escape ? "Escaping" : "Bound";
  return speed.toFixed(2) + " (" + tag + ")";
}

export function clampDisplayRadius(m, kind) {
  const raw = defaultRadius(m, kind) * 0.28;
  return Math.max(0.022, Math.min(0.090, raw));
}

export function worldToTablePos(x, y, solarMode = false, trueAuRuler = false) {
  if (solarMode) {
    const r = Math.hypot(x, y);
    if (r < 1e-9) return { x: 0, z: 0, outside: false };
    const maxAu = 30.07;
    const normR = trueAuRuler
      ? (r / maxAu) * 0.55
      : solarSquash(r, 0.55 / Math.pow(maxAu, SOLAR_DIST_POWER));
    const clampedR = Math.min(normR, TABLE_RADIUS_M);
    return {
      x: (x / r) * clampedR,
      z: -(y / r) * clampedR,
      outside: normR > TABLE_RADIUS_M,
    };
  }
  const scale = TABLE_RADIUS_M / PLAYGROUND_WORLD_RADIUS;
  const tx = x * scale;
  const tz = -y * scale;
  const dist = Math.hypot(tx, tz);
  if (dist > TABLE_RADIUS_M) {
    const k = TABLE_RADIUS_M / dist;
    return { x: tx * k, z: tz * k, outside: true };
  }
  return { x: tx, z: tz, outside: false };
}

export function tableToWorldPos(tx, tz, solarMode = false) {
  if (solarMode) {
    const rho = Math.hypot(tx, tz);
    if (rho < 1e-9) return { x: 0, y: 0 };
    const maxAu = 30.07;
    const k = 0.55 / Math.pow(maxAu, SOLAR_DIST_POWER);
    const r = Math.pow(rho / k, 1 / SOLAR_DIST_POWER);
    return { x: (tx / rho) * r, y: (-tz / rho) * r };
  }
  const inv = PLAYGROUND_WORLD_RADIUS / TABLE_RADIUS_M;
  return { x: tx * inv, y: -tz * inv };
}

/**
 * Verify symplectic leapfrog relative energy drift on an event-free Sun + Earth run.
 * Anchored to Sun + Earth per Tesla's science review Q1 (threshold |dE/E| < 1e-4).
 */
export function verifySunEarthEnergyDrift(periods = 10, stepsPerPeriod = 60) {
  const sys = buildPreset("sun-earth");
  const e0 = totalEnergy(sys);
  const dt = (2 * Math.PI) / stepsPerPeriod;
  const totalSteps = periods * stepsPerPeriod;
  let maxAbsDrift = 0;
  let maxRelDrift = 0;

  for (let i = 0; i < totalSteps; i++) {
    step(sys, dt);
    const e = totalEnergy(sys);
    const absDrift = Math.abs(e - e0);
    const relDrift = Math.abs(e0) > 0 ? absDrift / Math.abs(e0) : absDrift;
    if (absDrift > maxAbsDrift) maxAbsDrift = absDrift;
    if (relDrift > maxRelDrift) maxRelDrift = relDrift;
  }

  return {
    preset: "sun-earth",
    periods,
    initialEnergy: e0,
    finalEnergy: totalEnergy(sys),
    maxAbsDrift,
    maxRelDrift,
    passed: maxRelDrift < 1e-4,
    bodyCount: sys.bodies.length,
  };
}

export function createOrbitsVRState(search = "", { calm = false } = {}) {
  const params = new URLSearchParams(search);
  const rawMode = params.get("mode");
  const isSolar = rawMode === "solar-system" || rawMode === "solar";
  const presetId = isSolar ? "sun-earth" : (modeFromSearch(search) || "sun-earth");
  const preset = PRESETS[presetId] ? presetId : "sun-earth";

  const state = {
    solarMode: isSolar,
    presetId: preset,
    sys: buildPreset(preset),
    solarTab: "build",
    solarSys: realSystem(1),
    solarSpeedIdx: SOLAR_DEFAULT_SPEED,
    solarStarMass: 1.0,
    solarSelectedPlanetKey: "earth",
    trueAuRuler: false,
    tool: "planet",
    massSize: "M",
    warpIdx: 0,
    paused: Boolean(calm),
    showLagrange: preset === "trojans",
    showEscape: false,
    showVectors: true,
    selectedBodyId: null,
    standing: false,
    viewpointIdx: 0,
    selfCheck: null,
    stabilityTracker: null,
    challengeStatus: null,
    slingPreview: null,
    lastLaunchSpeed: null,
  };

  seedStarterOrbits(state);
  if (state.sys.bodies.length > 1) {
    state.selectedBodyId = state.sys.bodies[1].id;
  } else if (state.sys.bodies.length === 1) {
    state.selectedBodyId = state.sys.bodies[0].id;
  }

  if (preset === "challenge" && state.sys.bodies.length >= 2) {
    state.stabilityTracker = createStabilityTracker(state.sys, state.sys.bodies[1].id, state.sys.bodies[0].id);
  }

  return state;
}

export function seedStarterOrbits(state) {
  if (!state || state.solarMode || state.presetId !== "sandbox" || !state.sys || state.sys.bodies.length !== 1) return state;
  for (const radius of [0.85, 1.35]) {
    const vel = circularVelocity(state.sys, radius, 0);
    const planet = makeBody({
      id: "planet_starter_" + String(radius).replace(".", "_"),
      name: "Planet",
      kind: "planet",
      m: 1e-4,
      x: radius,
      y: 0,
      vx: vel.vx,
      vy: vel.vy,
    });
    state.sys.bodies.push(planet);
  }
  return state;
}

export function loadPlaygroundPreset(state, presetId) {
  const key = PRESETS[presetId] ? presetId : "sandbox";
  state.solarMode = false;
  state.presetId = key;
  state.sys = buildPreset(key);
  seedStarterOrbits(state);
  state.showLagrange = key === "trojans";
  state.selectedBodyId = state.sys.bodies.length > 1 ? state.sys.bodies[1].id : (state.sys.bodies[0] ? state.sys.bodies[0].id : null);
  state.stabilityTracker = key === "challenge" && state.sys.bodies.length >= 2
    ? createStabilityTracker(state.sys, state.sys.bodies[1].id, state.sys.bodies[0].id)
    : null;
  state.challengeStatus = null;
  return state;
}

export function enterSolarMode(state, tab = "build") {
  state.solarMode = true;
  state.solarTab = tab === "sandbox" ? "sandbox" : "build";
  if (!state.solarSys || state.solarSys.bodies.length === 0) {
    state.solarSys = realSystem(state.solarStarMass);
  }
  return state;
}

export function dropBodyInPlayground(state, worldX, worldY, vx = 0, vy = 0) {
  const kind = state.tool === "star" ? "star" : "planet";
  const m = MASS_DIAL[kind][state.massSize] || MASS_DIAL[kind].M;
  const id = kind + "_" + (state.sys.bodies.length + 1) + "_" + Math.round(state.sys.t * 100);
  const body = makeBody({
    id,
    name: kind === "star" ? "Star " + (state.sys.bodies.length + 1) : "Planet " + (state.sys.bodies.length + 1),
    kind,
    m,
    x: worldX,
    y: worldY,
    vx,
    vy,
  });
  state.sys.bodies.push(body);
  state.selectedBodyId = body.id;
  state.lastLaunchSpeed = Math.hypot(vx, vy);
  return body;
}

export function deleteSelectedBody(state) {
  if (state.solarMode) {
    if (state.solarSys.bodies.length > 0) {
      const target = state.solarSys.bodies[state.solarSys.bodies.length - 1];
      removePlanet(state.solarSys, target.id);
    }
    return;
  }
  if (!state.selectedBodyId) return;
  state.sys.bodies = state.sys.bodies.filter((b) => b.id !== state.selectedBodyId);
  state.selectedBodyId = state.sys.bodies.length ? state.sys.bodies[0].id : null;
}

export function stepOrbitsVR(state, dtRealSec) {
  if (state.paused || dtRealSec <= 0) return;
  const clamped = Math.min(dtRealSec, 0.05);
  if (state.solarMode) {
    const speedYrPerSec = SOLAR_SPEEDS[state.solarSpeedIdx] || SOLAR_SPEEDS[SOLAR_DEFAULT_SPEED];
    stepSolar(state.solarSys, clamped * speedYrPerSec);
    return;
  }
  const warp = ORBITS_WARPS[state.warpIdx] || 1;
  step(state.sys, clamped * 4 * ORBITS_BASE_RATE * warp);
  if (state.stabilityTracker) {
    state.challengeStatus = state.stabilityTracker.update(state.sys);
  }
}

export function getSolarMedal(sys) {
  const n = sys.bodies.length;
  const yr = stableYears(sys);
  if (n >= SOLAR_FUN.gold.n && yr >= SOLAR_FUN.gold.yr) return "Gold";
  if (n >= SOLAR_FUN.silver.n && yr >= SOLAR_FUN.silver.yr) return "Silver";
  if (n >= SOLAR_FUN.bronze.n && yr >= SOLAR_FUN.bronze.yr) return "Bronze";
  return "none";
}

export function getOrbitsTelemetry(state) {
  if (state.solarMode) {
    const sys = state.solarSys;
    const yr = stableYears(sys);
    const medal = getSolarMedal(sys);
    const speed = SOLAR_SPEEDS[state.solarSpeedIdx] || SOLAR_SPEEDS[SOLAR_DEFAULT_SPEED];
    return {
      mode: "solar-system",
      title: "Build a Solar System (" + (state.solarTab === "sandbox" ? "Sandbox" : "Build") + ")",
      disclaimer: SOLAR_SCALE_DISCLAIMER,
      modelNote: SOLAR_MODEL_DISCLAIMER,
      readouts: [
        { id: "time", label: "Simulated time", value: fmtVal(sys.t, 4) + " yr" },
        { id: "bodies", label: "Planets", value: String(sys.bodies.length) + " / " + SOLAR_MAX_PLANETS },
        { id: "stable", label: "Stable timer", value: fmtVal(yr, 3) + " yr (Medal: " + medal + ")" },
        { id: "speed", label: "Speed / Star", value: speed + " yr/s, " + state.solarStarMass.toFixed(1) + " Msun" },
        { id: "scale", label: "Display", value: state.trueAuRuler ? "True-AU ruler ON (Not to scale)" : SOLAR_SCALE_DISCLAIMER },
      ],
    };
  }

  const sys = state.sys;
  const sel = sys.bodies.find((b) => b.id === state.selectedBodyId) || sys.bodies[1] || sys.bodies[0] || null;
  const dom = sel ? dominantBody(sys, sel.x, sel.y, sel) : null;
  const el = sel && dom ? orbitalElements(sel, dom) : null;
  const vMag = sel ? Math.hypot(sel.vx, sel.vy) : 0;
  const vEsc = sel ? escapeVelocity(sys, sel.x, sel.y) : 0;
  const vCircVec = sel && dom ? circularVelocity(sys, sel.x, sel.y, dom) : null;
  const vCircMag = vCircVec ? Math.hypot(vCircVec.vx - (dom ? dom.vx : 0), vCircVec.vy - (dom ? dom.vy : 0)) : 0;
  const eps = sel ? specificEnergy(sys, sel) : 0;

  const planets = sys.bodies.filter((b) => b.kind !== "star");
  let resLabel = "none";
  if (planets.length >= 2 && dom) {
    const e1 = orbitalElements(planets[0], dom);
    const e2 = orbitalElements(planets[1], dom);
    if (e1 && e2 && Number.isFinite(e1.period) && Number.isFinite(e2.period)) {
      const r = detectResonance(e1.period, e2.period);
      if (r && r.label) resLabel = r.label;
    }
  }

  const readouts = [
    { id: "time", label: "Time / Bodies", value: (sys.t / (2 * Math.PI)).toFixed(1) + " yr, " + bodyCountLabel(sys.bodies.length) },
    { id: "sel", label: "Selected", value: sel ? sel.name : "none" },
    { id: "vel", label: "Speed v", value: speedStateLabel(sel, sys) },
    { id: "orb", label: "a / e / P", value: el && Number.isFinite(el.a) && Number.isFinite(el.e) ? (el.a.toFixed(2) + " / " + el.e.toFixed(2) + " / " + (Number.isFinite(el.period) ? (el.period / (2 * Math.PI)).toFixed(2) + " yr" : "n/a")) : "n/a" },
  ];

  if (state.showEscape) {
    readouts.push({
      id: "esc",
      label: ESCAPE_SPEED_LABEL,
      value: "v_esc=" + fmtVal(vEsc, 3) + ", v_circ=" + fmtVal(vCircMag, 3),
    });
  } else if (state.challengeStatus) {
    readouts.push({
      id: "challenge",
      label: "Challenge",
      value: fmtVal(state.challengeStatus.orbits || 0, 2) + " / 10 orbits (" + state.challengeStatus.status + ")",
    });
  } else {
    readouts.push({
      id: "res",
      label: "Resonance",
      value: resLabel,
    });
  }

  return {
    mode: state.presetId,
    title: "Telemetry",
    disclaimer: PLAYGROUND_SCALE_NOTE,
    selected: sel ? { name: sel.name, m: sel.m, v: vMag, vEsc, vCirc: vCircMag, bound: eps < 0, elements: el } : null,
    lagrange: state.showLagrange && sys.bodies.length >= 2 ? lagrangePoints(sys.bodies[0], sys.bodies[1]) : null,
    readouts,
  };
}

export {
  G,
  PRESETS,
  SOLAR_PLANETS,
  SOLAR_ORDER,
  SOLAR_SPEEDS,
  predict,
  predictPath,
  flingVelocity,
  addPlanet,
  totalEnergy,
  totalMomentum,
  totalAngularMomentum,
  orbitalElements,
  escapeVelocity,
  circularVelocity,
  lagrangePoints,
  solarElements,
};
