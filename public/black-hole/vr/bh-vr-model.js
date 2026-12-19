// Black Hole Explorer VR pure state & geometry model (Node-testable, no DOM/WebGL).
// Imports bh-physics.js read-only to preserve 100% desktop/VR physics parity.

import {
  MASS_PRESETS,
  MODES,
  SLIDERS,
  SPIN_MAX,
  B_CRIT,
  meterPerM,
  horizonRadius,
  ergosphereEquator,
  photonOrbitRadius,
  iscoRadius,
  shadowEdges,
  diskEfficiency,
  orbitStatus,
  orbitalPeriodSeconds,
  hoverClockRate,
  orbitClockRate,
  bendingAngle,
  tidalStretch,
  tidalAtHorizon,
  disruptionRadius,
  hillsMass,
  readouts,
  rayPath,
  paramsFromSearch,
  modeFromSearch,
} from "../bh-physics.js";

import { OKABE_ITO, VR_HUD_PALETTE } from "../../shared/vr-kit/palette.js";

export {
  MASS_PRESETS,
  MODES,
  SLIDERS,
  SPIN_MAX,
  B_CRIT,
  meterPerM,
  horizonRadius,
  ergosphereEquator,
  photonOrbitRadius,
  iscoRadius,
  shadowEdges,
  diskEfficiency,
  orbitStatus,
  orbitalPeriodSeconds,
  hoverClockRate,
  orbitClockRate,
  bendingAngle,
  tidalStretch,
  tidalAtHorizon,
  disruptionRadius,
  hillsMass,
  readouts,
  rayPath,
  paramsFromSearch,
  modeFromSearch,
};

export const METERS_PER_M = 0.022; // 1 M = 0.022 m -> r_s = 2 M = 0.044 m, ISCO = 6 M = 0.132 m
export const PROBE_VISUAL_MAX_M = 40; // Visual clamp at 40 M = 0.88 m; true r shown numerically
export const PROBE_VISUAL_MAX_METERS = PROBE_VISUAL_MAX_M * METERS_PER_M;

export const SEATED_CENTER_Y = 1.05;
export const STANDING_CENTER_Y = 1.30;
export const DIORAMA_Z = -1.10;

export const HOVER_CLOCK_LABEL =
  "Gravitational time dilation: a clock hovering at r runs slow by sqrt(1 - r_s / r) compared with a far-away clock.";
export const LENSING_DISCLAIMER =
  "Lensed arc is an illustration; bent light paths are traced for a non-spinning hole.";
export const DISK_DISCLAIMER =
  "Disk art is not to scale; the ISCO ring is to scale.";
export const SCALE_DISCLAIMER =
  "The picture has the same shape for every mass; only the km scale changes.";
export const LAB_PROMPT_TEXT =
  "Move the probe from far away toward the hole. Where do circular orbits stop being stable? What happens to the probe clock compared with a far-away clock?";

export const BH_VIEWPOINTS = Object.freeze([
  { id: "oblique", label: "Oblique (20 deg)", tiltDeg: 20, position: [0, 0, 0], yawDeg: 0 },
  { id: "edge-on", label: "Edge-On", tiltDeg: 0, position: [0, 0, 0], yawDeg: 0 },
  { id: "face-on", label: "Face-On", tiltDeg: 85, position: [0, 0, 0], yawDeg: 0 },
]);

export const BH_PALETTE = Object.freeze({
  voidHex: 0x060a14,
  horizonHex: 0x000000,
  horizonRing: "#F3EAD6",
  photonRing: OKABE_ITO.skyBlue,
  iscoRing: "#E6B84C",
  shadowRing: OKABE_ITO.reddishPurple,
  diskInner: "#FFF3D6",
  diskMid: "#E6B84C",
  diskOuter: OKABE_ITO.orange,
  probe: "#F3EAD6",
  stableBadge: OKABE_ITO.skyBlue,
  unstableBadge: OKABE_ITO.orange,
  insideBadge: "#F3EAD6",
  hudBg: VR_HUD_PALETTE.bg,
  hudText: VR_HUD_PALETTE.text,
});

export const BH_BUDGET = Object.freeze({
  targetHz: 72,
  frameBudgetMs: 13.9,
  maxDrawCalls: 60,
  ceilingDrawCalls: 85,
  maxTriangles: 120000,
  ceilingTriangles: 180000,
});

export function geometricToMeters(rInM) {
  return rInM * METERS_PER_M;
}

export function clampProbeVisualM(rInM) {
  return Math.max(0, Math.min(PROBE_VISUAL_MAX_M, rInM));
}

export function isProbeVisuallyClamped(rInM) {
  return rInM > PROBE_VISUAL_MAX_M;
}

export function canHoverStationary(rInM, a = 0) {
  const rp = horizonRadius(a);
  if (rInM <= rp) return false;
  // In the equatorial plane, the static limit (ergosphere) is always 2M.
  // For Schwarzschild (a = 0), rp = 2M; for Kerr (a > 0), stationary hovering requires r > 2M.
  return rInM > ergosphereEquator();
}

export function hoverClockSummary(rInM, a = 0) {
  const rp = horizonRadius(a);
  if (rInM <= rp) {
    return {
      canHover: false,
      status: "Inside horizon",
      rate: 0,
      label: "Inside horizon",
    };
  }
  if (rInM <= ergosphereEquator()) {
    return {
      canHover: false,
      status: "Inside ergosphere",
      rate: 0,
      label: "Inside 2M ergosphere: frame dragging prevents stationary hovering.",
    };
  }
  const rate = hoverClockRate(rInM);
  return {
    canHover: true,
    status: "Outside 2M",
    rate,
    label: HOVER_CLOCK_LABEL,
  };
}

export function orbitBadge(rInM, a = 0) {
  const status = orbitStatus(rInM, a, 1);
  if (status === "inside") {
    return { status: "inside", label: "Inside horizon", shape: "filled-disk", color: BH_PALETTE.insideBadge };
  }
  if (status === "stable") {
    return { status: "stable", label: "Stable", shape: "solid-ring", color: BH_PALETTE.stableBadge };
  }
  if (status === "unstable") {
    return { status: "unstable", label: "Unstable", shape: "dashed-ring", color: BH_PALETTE.unstableBadge };
  }
  return { status: "none", label: "No circular orbit", shape: "dashed-ring", color: BH_PALETTE.unstableBadge };
}

export function createBhVRState({ search = "", calm = false } = {}) {
  const initial = paramsFromSearch(search);
  const mode = modeFromSearch(search) || "horizon";

  const state = {
    mode,
    massSun: initial.massSun || 10,
    a: initial.a || 0,
    r: initial.r || 12,
    probePhase: 0,
    playing: !calm,
    calm: Boolean(calm),
    comparingClocks: false,
    farClockSec: 0,
    probeClockSec: 0,
    activeSlider: "r", // "mass" | "spin" | "r"
    overlays: {
      horizon: true,
      photon: true,
      isco: true,
      shadow: true,
    },
    consoleVisible: true,
    standing: false,
    viewpointIndex: 0,
    selfCheck: null,
  };

  function setMode(nextMode) {
    if (MODES.some((m) => m.id === nextMode)) {
      state.mode = nextMode;
    }
  }

  function setMassPreset(index) {
    const p = MASS_PRESETS[index];
    if (p) state.massSun = p.massSun;
  }

  function setMassSun(massSun) {
    const logM = Math.max(SLIDERS.mass.min, Math.min(SLIDERS.mass.max, Math.log10(Math.max(1, massSun))));
    state.massSun = Math.pow(10, logM);
  }

  function setSpin(a) {
    state.a = Math.max(0, Math.min(SPIN_MAX, a));
  }

  function setProbeDistance(r) {
    state.r = Math.max(1.0, Math.min(200, r));
  }

  function stepActiveSlider(dir) {
    if (state.activeSlider === "mass") {
      const logM = Math.log10(state.massSun) + dir * 0.25;
      setMassSun(Math.pow(10, Math.max(SLIDERS.mass.min, Math.min(SLIDERS.mass.max, logM))));
    } else if (state.activeSlider === "spin") {
      setSpin(Math.round((state.a + dir * 0.05) * 1000) / 1000);
    } else {
      const step = state.r < 10 ? 0.5 : state.r < 30 ? 2 : 5;
      setProbeDistance(state.r + dir * step);
    }
  }

  function toggleOverlay(key) {
    if (Object.prototype.hasOwnProperty.call(state.overlays, key)) {
      state.overlays[key] = !state.overlays[key];
    }
  }

  function cycleViewpoint() {
    state.viewpointIndex = (state.viewpointIndex + 1) % BH_VIEWPOINTS.length;
    return BH_VIEWPOINTS[state.viewpointIndex];
  }

  function toggleHeight() {
    state.standing = !state.standing;
    return state.standing ? STANDING_CENTER_Y : SEATED_CENTER_Y;
  }

  function getDioramaCenterY() {
    return state.standing ? STANDING_CENTER_Y : SEATED_CENTER_Y;
  }

  function advance(dtSec) {
    const dt = Math.min(0.05, Math.max(0, dtSec));
    if (state.playing) {
      const ro = readouts({ massSun: state.massSun, a: state.a, r: state.r });
      if (ro.status === "stable" || ro.status === "unstable") {
        const omega = 1.2 / Math.pow(Math.max(2, state.r) / 6, 1.5);
        state.probePhase = (state.probePhase + omega * dt) % (Math.PI * 2);
      }
    }
    if (state.comparingClocks) {
      state.farClockSec += dt;
      const hc = hoverClockSummary(state.r, state.a);
      if (hc.canHover) {
        state.probeClockSec += dt * hc.rate;
      }
    }
  }

  function getSnapshot() {
    const ro = readouts({ massSun: state.massSun, a: state.a, r: state.r });
    const badge = orbitBadge(state.r, state.a);
    const hoverInfo = hoverClockSummary(state.r, state.a);
    const mKm = meterPerM(state.massSun) / 1000;
    return {
      mode: state.mode,
      massSun: state.massSun,
      a: state.a,
      r: state.r,
      probeVisualM: clampProbeVisualM(state.r),
      probeVisualMeters: geometricToMeters(clampProbeVisualM(state.r)),
      probeClamped: isProbeVisuallyClamped(state.r),
      scaleBarKmPerM: mKm,
      readouts: ro,
      orbitBadge: badge,
      hoverClock: hoverInfo,
      hoverClockLabel: HOVER_CLOCK_LABEL,
      lensingDisclaimer: LENSING_DISCLAIMER,
      diskDisclaimer: DISK_DISCLAIMER,
      scaleDisclaimer: SCALE_DISCLAIMER,
      overlays: { ...state.overlays },
      comparingClocks: state.comparingClocks,
      farClockSec: state.farClockSec,
      probeClockSec: state.probeClockSec,
      playing: state.playing,
      standing: state.standing,
      dioramaCenterY: getDioramaCenterY(),
      viewpoint: BH_VIEWPOINTS[state.viewpointIndex].id,
      selfCheck: state.selfCheck || "none",
    };
  }

  return {
    state,
    setMode,
    setMassPreset,
    setMassSun,
    setSpin,
    setProbeDistance,
    stepActiveSlider,
    toggleOverlay,
    cycleViewpoint,
    toggleHeight,
    getDioramaCenterY,
    advance,
    getSnapshot,
  };
}
