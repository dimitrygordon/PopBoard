// Pure VR state, preset rules, reference telemetry, and comfort layout for Orbit Lab VR.
// Imports Tesla-verified physics from ../ol-model.js without modifying it.

import {
  constants,
  gAt,
  periodAt,
  vCirc,
  vEsc,
  flight,
  samplePath,
  resolvePreset,
  clamp,
} from "../ol-model.js";
import { OKABE_ITO } from "../../shared/vr-kit/palette.js";

export const ORBIT_LAB_DIORAMA = Object.freeze({
  seatedCenter: Object.freeze([0, 0.95, -1.05]),
  standingCenter: Object.freeze([0, 1.25, -1.05]),
  maxBubbleRadiusM: 1.4,
  cannonEarthRadiusM: 0.32,
  scaleNearEarthRadiusM: 0.30,
  scaleFarEarthRadiusM: 0.090,
  teachingCannonHeightM: 8000,
  fadeBlinkMs: 150,
  snapVignetteMs: 120,
  snapTurnDeg: 30,
  smoothFlyThrough: false,
  maxDrawCallsPerEye: 60,
});

export const ORBIT_LAB_DISCLAIMERS = Object.freeze({
  mountain: "The mountain is not to scale.",
  scale: "Orbits are to true scale; the stations are enlarged.",
  moon: "Moon distance compressed; true distance 384,400 km (60.3 Earth radii).",
  escape: "Escape path shown schematically.",
  gps: "typical GPS altitude (~20,180 km), not a unit constant",
});

export const ORBIT_LAB_VIEWPOINTS = Object.freeze([
  Object.freeze({
    id: "cannon-side",
    label: "Cannon Side View",
    position: [0, 0, 0],
    yawDeg: 0,
    dioramaTiltRad: 0,
    mode: "cannon",
  }),
  Object.freeze({
    id: "top-down",
    label: "Top-Down Orbit",
    position: [0, 0, 0],
    yawDeg: 0,
    dioramaTiltRad: -Math.PI * 0.42,
    mode: "cannon",
  }),
  Object.freeze({
    id: "scale-near",
    label: "Scale Walk Near",
    position: [0, 0, 0],
    yawDeg: 0,
    dioramaTiltRad: 0,
    mode: "scale-near",
  }),
  Object.freeze({
    id: "scale-far",
    label: "Scale Walk Far",
    position: [0, 0, 0],
    yawDeg: 0,
    dioramaTiltRad: 0,
    mode: "scale-far",
  }),
]);

export const ORBIT_LAB_COLORS = Object.freeze({
  closedOrbit: OKABE_ITO.skyBlue,
  escapeOrbit: OKABE_ITO.orange,
  suborbitalLob: "#F8FAFC",
  gravityVector: OKABE_ITO.orange,
  velocityVector: OKABE_ITO.skyBlue,
  altitudeRing: "#E6B84C",
  atmosphereRim: OKABE_ITO.skyBlue,
  spaceBg: "#060A14",
});

/** Compute Tesla-verified reference table from orbits.json constants (GM_E, R_E). */
export function computeReferenceTable(orbits) {
  const { GM, R } = constants(orbits);
  const hCannon = ORBIT_LAB_DIORAMA.teachingCannonHeightM;
  const rows = [
    { id: "Surface", label: "Surface", altKm: 0, rM: R, note: "" },
    { id: "Cannon", label: "Cannon (8 km)", altKm: 8, rM: R + hCannon, note: ORBIT_LAB_DISCLAIMERS.mountain },
    { id: "ISS", label: "ISS", altKm: 400, rM: R + 400e3, note: "About 89% of surface gravity" },
    { id: "Hubble", label: "Hubble", altKm: 480, rM: R + 480e3, note: "Teaching value" },
    { id: "GPS", label: "GPS (typical)", altKm: 20180, rM: R + 20180e3, note: ORBIT_LAB_DISCLAIMERS.gps },
    { id: "GEO", label: "GEO", altKm: 35765, rM: R + 35765e3, note: "Sidereal day (23.93 h)" },
    { id: "Moon", label: "Moon (mean)", altKm: 378020, rM: 384400e3, note: ORBIT_LAB_DISCLAIMERS.moon },
  ];
  return rows.map((row) => {
    const rKm = row.rM / 1000;
    const vc = vCirc(row.rM, GM);
    const vesc = vEsc(row.rM, GM);
    const g = gAt(row.rM, GM);
    const periodS = periodAt(row.rM, GM);
    return {
      ...row,
      rKm,
      vCircMs: vc,
      vEscMs: vesc,
      gNkg: g,
      periodS,
      periodMin: periodS / 60,
      periodHours: periodS / 3600,
      periodDays: periodS / 86400,
    };
  });
}

/** Map lesson-presets.json preset IDs to Orbit Lab VR configuration and lock rules. */
export function resolveOrbitLabVRConfig(orbits, lessons, presetId) {
  const { GM, R } = constants(orbits);
  const h = ORBIT_LAB_DIORAMA.teachingCannonHeightM;
  const r0 = R + h;
  const vc = vCirc(r0, GM);
  const vesc = vEsc(r0, GM);
  const resolved = resolvePreset(lessons, presetId);
  const id = resolved ? resolved.id : "l5-s8";

  const isL1 = id === "l1-s8";
  const isL4 = id === "l4-s6";
  const isL5Cannon = id === "l5-s8";
  const isL5Scale = id === "l5-s12";

  const mode = (isL4 || isL5Scale) ? "scale" : "cannon";
  const maxSpeedMs = isL1 ? 600 : Math.ceil(vesc * 1.15);
  const speedStepMs = isL1 ? 10 : 1;
  const initialSpeedMs = isL1 ? 300 : Math.round(vc * 0.5);

  const shots = isL1
    ? [
        { id: "shot-slow", label: "Slow (300 m/s)", speedMs: 300 },
        { id: "shot-fast", label: "Faster (600 m/s)", speedMs: 600 },
      ]
    : [
        { id: "shot-1", label: "Shot 1 (25%)", speedMs: Math.round(vc * 0.25) },
        { id: "shot-2", label: "Shot 2 (50%)", speedMs: Math.round(vc * 0.50) },
        { id: "shot-3", label: "Shot 3 (75%)", speedMs: Math.round(vc * 0.75) },
        { id: "shot-4", label: "Shot 4 (90%)", speedMs: Math.round(vc * 0.90) },
        { id: "shot-5", label: "Shot 5 (100%)", speedMs: vc },
      ];

  return {
    presetId: id,
    mode,
    lockOrbitAndEscape: isL1,
    hideCircularSpeedLabel: isL5Cannon,
    hideSatellites: isL1,
    readoutsVisibleByDefault: !isL1 && !isL4,
    maxSpeedMs,
    speedStepMs,
    initialSpeedMs,
    vc,
    vesc,
    h,
    GM,
    R,
    shots,
    availableBodies: isL5Scale ? ["ISS", "GPS", "GEO"] : ["ISS", "Hubble", "GPS", "GEO", "Moon"],
  };
}

/** Result badge descriptor using shape + text + colorblind-safe Okabe-Ito color. */
export function buildResultBadge(fly) {
  if (!fly || fly.kind === "invalid") {
    return { kind: "none", icon: "circle-dash", label: "Ready to fire", color: "#F8FAFC" };
  }
  if (fly.kind === "drop") {
    return {
      kind: "drop",
      icon: "down-arrow",
      label: "Straight drop (" + fly.t.toFixed(1) + " s)",
      color: "#F8FAFC",
    };
  }
  if (fly.kind === "lob") {
    return {
      kind: "lob",
      icon: "arc-impact",
      label: "Suborbital lob: Impact (" + (fly.range / 1000).toFixed(1) + " km)",
      color: "#F8FAFC",
    };
  }
  if (fly.kind === "circular") {
    return {
      kind: "circular",
      icon: "closed-ring",
      label: "Closed circular orbit",
      color: OKABE_ITO.skyBlue,
    };
  }
  if (fly.kind === "orbit") {
    return {
      kind: "orbit",
      icon: "closed-ring",
      label: "Closed elliptical orbit",
      color: OKABE_ITO.skyBlue,
    };
  }
  return {
    kind: "escape",
    icon: "dashed-outward",
    label: "This shot does not come back.",
    color: OKABE_ITO.orange,
  };
}

/** Stateful Orbit Lab VR controller (pure JS, runnable in Node or browser). */
export function createOrbitLabVRState(orbits, lessons, presetId = "l5-s8") {
  const cfg = resolveOrbitLabVRConfig(orbits, lessons, presetId);
  const refTable = computeReferenceTable(orbits);

  const state = {
    presetId: cfg.presetId,
    mode: cfg.mode,
    seated: true,
    viewpointId: cfg.mode === "scale" ? "scale-near" : "cannon-side",
    launchSpeedMs: cfg.initialSpeedMs,
    selectedBody: "ISS",
    showReadouts: cfg.readoutsVisibleByDefault,
    paused: false,
    progress: 0,
    lastFlight: null,
    resultBadge: buildResultBadge(null),
    selfCheck: null,
  };

  function setSpeed(v) {
    const num = Number(v);
    if (!Number.isFinite(num)) return state.launchSpeedMs;
    state.launchSpeedMs = clamp(num, 0, cfg.maxSpeedMs);
    return state.launchSpeedMs;
  }

  function stepSpeed(direction) {
    const dir = direction >= 0 ? 1 : -1;
    // Fine 1 m/s steps near circular speed when unlocked so exact v_c is reachable.
    const nearCirc = !cfg.lockOrbitAndEscape && Math.abs(state.launchSpeedMs - cfg.vc) < 50;
    const step = cfg.lockOrbitAndEscape ? 10 : (nearCirc ? 1 : 50);
    return setSpeed(state.launchSpeedMs + dir * step);
  }

  function fire(speedOverride = null) {
    if (speedOverride !== null) setSpeed(speedOverride);
    const v = state.launchSpeedMs;
    const path = samplePath(v, cfg.h, cfg.GM, cfg.R, 192);
    state.lastFlight = path;
    state.resultBadge = buildResultBadge(path);
    state.progress = 0;
    state.paused = false;
    return path;
  }

  function selectBody(name) {
    if (cfg.hideSatellites) return state.selectedBody;
    const found = refTable.find((r) => r.id === name);
    if (found) state.selectedBody = found.id;
    return state.selectedBody;
  }

  function toggleReadouts() {
    if (cfg.lockOrbitAndEscape) return false;
    state.showReadouts = !state.showReadouts;
    return state.showReadouts;
  }

  function toggleSeated() {
    state.seated = !state.seated;
    return state.seated;
  }

  function getDioramaCenter() {
    return state.seated ? ORBIT_LAB_DIORAMA.seatedCenter : ORBIT_LAB_DIORAMA.standingCenter;
  }

  function setViewpoint(id) {
    const vp = ORBIT_LAB_VIEWPOINTS.find((v) => v.id === id);
    if (!vp) return null;
    state.viewpointId = vp.id;
    if (vp.mode === "cannon") state.mode = "cannon";
    else state.mode = "scale";
    return vp;
  }

  function cycleViewpoint() {
    const idx = ORBIT_LAB_VIEWPOINTS.findIndex((v) => v.id === state.viewpointId);
    const next = ORBIT_LAB_VIEWPOINTS[(idx + 1) % ORBIT_LAB_VIEWPOINTS.length];
    return setViewpoint(next.id);
  }

  function getSelectedBodyRow() {
    return refTable.find((r) => r.id === state.selectedBody) || refTable[2];
  }

  function setSelfCheck(choice) {
    if (choice === "got-it" || choice === "getting-there" || choice === "got-stuck") {
      state.selfCheck = choice;
    }
    return state.selfCheck;
  }

  function snapshot() {
    return {
      ...state,
      config: cfg,
      dioramaCenter: getDioramaCenter(),
      bodyTelemetry: getSelectedBodyRow(),
      disclaimers: ORBIT_LAB_DISCLAIMERS,
    };
  }

  return {
    config: cfg,
    refTable,
    state,
    setSpeed,
    stepSpeed,
    fire,
    selectBody,
    toggleReadouts,
    toggleSeated,
    getDioramaCenter,
    setViewpoint,
    cycleViewpoint,
    getSelectedBodyRow,
    setSelfCheck,
    snapshot,
  };
}
