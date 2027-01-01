// Build a Star VR pure state & geometry model (Node-testable, no DOM/WebGL).
// Imports stars-physics.js read-only to preserve 100% desktop/VR physics parity.

import {
  G,
  M_SUN,
  R_SUN,
  T_SUN,
  TC_SUN,
  PC_SUN,
  T_MS_SUN,
  Z_SUN,
  Y_SUN,
  MASS_MIN,
  MASS_MAX,
  Z_MIN,
  Z_MAX,
  Y_MIN,
  Y_MAX,
  FULLY_CONVECTIVE_MAX,
  CONVECTIVE_CORE_MIN,
  LOW_MASS_GIANT_MIN,
  SUPERNOVA_MIN,
  BLACK_HOLE_MIN,
  DIRECT_COLLAPSE_MIN,
  DIRECT_COLLAPSE_Z,
  CHANDRASEKHAR,
  clamp,
  mainSequence,
  transport,
  fate,
  whiteDwarfMass,
  lifeStages,
  stageAt,
  stageState,
  perturbedForces,
  perturbationRadius,
  dynamicalTimeMinutes,
  tintForTemperature,
  massToSlider,
  sliderToMass,
  zToSlider,
  sliderToZ,
  formatYears,
  formatSci,
  lifetimeLabel,
  paramsFromSearch,
  modeFromSearch,
} from "../stars-physics.js";

import { OKABE_ITO, VR_HUD_PALETTE } from "../../shared/vr-kit/palette.js";

export {
  G,
  M_SUN,
  R_SUN,
  T_SUN,
  TC_SUN,
  PC_SUN,
  T_MS_SUN,
  Z_SUN,
  Y_SUN,
  MASS_MIN,
  MASS_MAX,
  Z_MIN,
  Z_MAX,
  Y_MIN,
  Y_MAX,
  FULLY_CONVECTIVE_MAX,
  CONVECTIVE_CORE_MIN,
  LOW_MASS_GIANT_MIN,
  SUPERNOVA_MIN,
  BLACK_HOLE_MIN,
  DIRECT_COLLAPSE_MIN,
  DIRECT_COLLAPSE_Z,
  CHANDRASEKHAR,
  clamp,
  mainSequence,
  transport,
  fate,
  whiteDwarfMass,
  lifeStages,
  stageAt,
  stageState,
  perturbedForces,
  perturbationRadius,
  dynamicalTimeMinutes,
  tintForTemperature,
  massToSlider,
  sliderToMass,
  zToSlider,
  sliderToZ,
  formatYears,
  formatSci,
  lifetimeLabel,
  paramsFromSearch,
  modeFromSearch,
};

export const SUN_VIS_RADIUS_M = 0.30;
export const MS_RADIUS_MIN_M = 0.12;
export const MS_RADIUS_MAX_M = 0.42;
export const GIANT_RADIUS_MAX_M = 0.55;
export const MAX_SHELL_EXPLODE_M = 0.15;

export const SEATED_CENTER_Y = 1.10;
export const STANDING_CENTER_Y = 1.30;
export const DIORAMA_Z = -1.90;

export const SIZE_CLAMPED_LABEL = "Size clamped for display";
export const GIANT_COMPRESSED_LABEL = "Giant sizes compressed";
export const MODEL_DISCLAIMER =
  "Main-sequence values are solar-calibrated model fits, not measurements of a specific star.";
export const SCRUBBER_DISCLAIMER =
  "Life-stage scrubber gives the main sequence half the track so later, shorter stages can be seen.";
export const LAB_PROMPT_TEXT =
  "Build a 1 solar-mass star and a 10 solar-mass star. Which lives longer, and why? What does each leave behind?";

export const STARS_MODES = Object.freeze([
  "build",
  "equilibrium",
  "fusion",
  "transport",
  "lifetime",
  "fate",
  "sandbox",
]);

export const STARS_VIEWPOINTS = Object.freeze([
  { id: "cutaway", label: "Cutaway Facing", cutaway: true, yawDeg: 0, position: [0, 0, 0] },
  { id: "three-quarter", label: "Three-Quarter Depth", cutaway: true, yawDeg: 35, position: [0, 0, 0] },
  { id: "whole-star", label: "Whole Star", cutaway: false, yawDeg: 0, position: [0, 0, 0] },
]);

export const STARS_PALETTE = Object.freeze({
  voidHex: 0x060a14,
  coreGlow: "#FFF3D6",
  coreHot: "#7CE8E0",
  radiativeZone: "#E6B84C",
  convectiveZone: OKABE_ITO.orange,
  gravityArrow: OKABE_ITO.orange,
  pressureArrow: OKABE_ITO.skyBlue,
  hrCrosshair: "#7CE8E0",
  hrBand: "#2B6CB0",
  hudBg: VR_HUD_PALETTE.bg,
  hudText: VR_HUD_PALETTE.text,
});

export const STARS_BUDGET = Object.freeze({
  targetHz: 72,
  frameBudgetMs: 13.9,
  maxDrawCalls: 60,
  ceilingDrawCalls: 85,
  maxTriangles: 120000,
  ceilingTriangles: 180000,
});

const GIANT_STAGES = new Set([
  "red-giant",
  "helium-burning",
  "agb",
  "red-supergiant",
  "blue-supergiant",
]);

/**
 * Compute visual 3D display radius (meters) with Tesla-verified clamping:
 * - Main sequence: 0.30 * (R / R_sun) clamped to [0.12, 0.42] m, labeled when clamped.
 * - Giant/supergiant stages: grows up to 0.55 m with "Giant sizes compressed".
 */
export function displayRadiusMeters(rSolar, stageId = "main-sequence") {
  if (GIANT_STAGES.has(stageId)) {
    const raw = SUN_VIS_RADIUS_M * Math.max(1.2, Math.pow(Math.max(1, rSolar), 0.25));
    const radiusM = clamp(raw, SUN_VIS_RADIUS_M * 1.15, GIANT_RADIUS_MAX_M);
    return {
      radiusM,
      clamped: true,
      label: GIANT_COMPRESSED_LABEL,
    };
  }
  const raw = SUN_VIS_RADIUS_M * rSolar;
  const clamped = raw < MS_RADIUS_MIN_M || raw > MS_RADIUS_MAX_M;
  const radiusM = clamp(raw, MS_RADIUS_MIN_M, MS_RADIUS_MAX_M);
  return {
    radiusM,
    clamped,
    label: clamped ? SIZE_CLAMPED_LABEL : "none",
  };
}

/**
 * Tesla-verified cutaway shell boundaries (in fractions of stellar radius R):
 * - M < 0.35 (fully convective): fusion core 0..0.25 R inside fully convective 0..1.00 R
 * - 0.35 <= M <= 1.3 (Sun-like): fusion core 0..0.25 R, radiative 0.25..0.71 R, convective 0.71..1.00 R
 * - M > 1.3 (massive): convective fusion core 0..[0.25..0.30] R, radiative envelope [0.25..0.30]..1.00 R
 */
export function cutawayShells(massSun) {
  const m = clamp(massSun, MASS_MIN, MASS_MAX);
  if (m < FULLY_CONVECTIVE_MAX) {
    return {
      kind: "fully-convective",
      shells: [
        { id: "core", label: "Fusion core", inner: 0, outer: 0.25, color: STARS_PALETTE.coreGlow },
        { id: "convective", label: "Convective interior", inner: 0.25, outer: 1.0, color: STARS_PALETTE.convectiveZone },
      ],
    };
  }
  if (m <= CONVECTIVE_CORE_MIN) {
    return {
      kind: "radiative-core",
      shells: [
        { id: "core", label: "Fusion core", inner: 0, outer: 0.25, color: STARS_PALETTE.coreGlow },
        { id: "radiative", label: "Radiative zone", inner: 0.25, outer: 0.71, color: STARS_PALETTE.radiativeZone },
        { id: "convective", label: "Convective zone", inner: 0.71, outer: 1.0, color: STARS_PALETTE.convectiveZone },
      ],
    };
  }
  const coreOuter = Number((0.25 + 0.05 * clamp((m - CONVECTIVE_CORE_MIN) / (40 - CONVECTIVE_CORE_MIN), 0, 1)).toFixed(4));
  return {
    kind: "convective-core",
    shells: [
      { id: "core", label: "Convective fusion core", inner: 0, outer: coreOuter, color: STARS_PALETTE.coreHot },
      { id: "radiative", label: "Radiative envelope", inner: coreOuter, outer: 1.0, color: STARS_PALETTE.radiativeZone },
    ],
  };
}

/**
 * Normalized H-R diagram plot coordinates:
 * x in [0, 1] with T_eff increasing to the LEFT (logT from 4.7 left to 3.3 right)
 * y in [0, 1] with L increasing UPWARD (logL from -4 bottom to 6 top)
 */
export function hrPlotCoords(L, teff) {
  const logT = Math.log10(Math.max(2000, teff));
  const logL = Math.log10(Math.max(1e-5, L));
  const x = clamp((4.7 - logT) / (4.7 - 3.3), 0, 1);
  const y = clamp((logL - -4) / (6 - -4), 0, 1);
  return { x, y, logT, logL };
}

export const STARS_PANEL_FONT = 64;
export const STARS_PANEL_W = 1024;
export const STARS_BTN_H = 156;
export const EXIT_VR_ID = "exit-vr";
export const EXIT_VR_LABEL = "Exit VR";
export const EXIT_VR_FILL = "#2A1B18";
export const EXIT_VR_BORDER = "#D55E00";
export const EXIT_VR_TEXT = "#F4EFE6";
export const STANDARD_CANVAS_PX = 1024;
export const STANDARD_WORLD_M = 0.80;

export function hitPxAtStandardScale(buttonCanvasPx, canvasPx, worldM) {
  return buttonCanvasPx * (worldM / canvasPx) * (STANDARD_CANVAS_PX / STANDARD_WORLD_M);
}

export function layoutStarsPanel(buttons, readoutCount = 0, withExit = true) {
  const pad = 16;
  const gap = 16;
  const cols = 2;
  const btnH = STARS_BTN_H;
  const rowPitch = STARS_PANEL_FONT + 24;
  const top = readoutCount > 0
    ? 156 + (readoutCount - 1) * rowPitch + Math.ceil(STARS_PANEL_FONT / 2) + 24
    : 148;
  const btnW = Math.floor((STARS_PANEL_W - pad * 2 - gap * (cols - 1)) / cols);
  const placed = buttons.map((item, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    return {
      id: item.id,
      label: item.label,
      x: pad + col * (btnW + gap),
      y: top + row * (btnH + gap),
      width: btnW,
      height: btnH,
    };
  });
  const last = placed[placed.length - 1];
  if (withExit) {
    placed.push({
      id: EXIT_VR_ID,
      label: EXIT_VR_LABEL,
      x: pad,
      y: last.y + last.height + gap,
      width: STARS_PANEL_W - pad * 2,
      height: btnH,
    });
  }
  const tail = placed[placed.length - 1];
  return {
    width: STARS_PANEL_W,
    height: tail.y + tail.height + pad,
    fontPx: STARS_PANEL_FONT,
    buttons: placed,
  };
}

export function hitTestStarsPanel(layout, x, y) {
  for (const b of layout.buttons) {
    if (x >= b.x && x <= b.x + b.width && y >= b.y && y <= b.y + b.height) return b;
  }
  return null;
}

export function createStarsVRState({ search = "", calm = false } = {}) {
  const parsed = paramsFromSearch(search);
  const mode = modeFromSearch(search) || "build";

  const state = {
    mode: STARS_MODES.includes(mode) ? mode : "build",
    mass: parsed.mass || 1.0,
    z: parsed.z || Z_SUN,
    y: parsed.y || Y_SUN,
    ageU: 0,
    playingLife: false,
    cutaway: true,
    explodedOffsetM: 0,
    squeezing: false,
    squeezeTime: 0,
    calm: Boolean(calm),
    consoleVisible: true,
    standing: false,
    viewpointIndex: 0,
    selfCheck: null,
  };

  function setMode(nextMode) {
    if (STARS_MODES.includes(nextMode)) state.mode = nextMode;
  }

  function setMass(m) {
    state.mass = clamp(m, MASS_MIN, MASS_MAX);
  }

  function stepMass(deltaSteps) {
    const u = clamp(massToSlider(state.mass) + deltaSteps * 0.04, 0, 1);
    state.mass = sliderToMass(u);
  }

  function setZ(z) {
    state.z = clamp(z, Z_MIN, Z_MAX);
  }

  function setY(y) {
    state.y = clamp(y, Y_MIN, Y_MAX);
  }

  function setAgeU(u) {
    state.ageU = clamp(u, 0, 1);
  }

  function triggerSqueeze() {
    state.squeezing = true;
    state.squeezeTime = 0;
  }

  function stepSqueeze(dtSec) {
    if (!state.squeezing) return;
    state.squeezeTime += dtSec;
    if (state.squeezeTime >= 4.0) {
      state.squeezing = false;
      state.squeezeTime = 0;
    }
  }

  function toggleCutaway() {
    state.cutaway = !state.cutaway;
  }

  function toggleExplode() {
    state.explodedOffsetM = state.explodedOffsetM > 0 ? 0 : MAX_SHELL_EXPLODE_M;
  }

  function cycleViewpoint() {
    state.viewpointIndex = (state.viewpointIndex + 1) % STARS_VIEWPOINTS.length;
    state.cutaway = STARS_VIEWPOINTS[state.viewpointIndex].cutaway;
    return STARS_VIEWPOINTS[state.viewpointIndex];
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
    if (state.playingLife && !state.calm) {
      state.ageU = (state.ageU + dt * 0.08) % 1;
    }
    if (state.squeezing && !state.calm) {
      stepSqueeze(dt);
    }
  }

  function getSnapshot() {
    const ms = mainSequence(state.mass, state.z, state.y);
    const stages = lifeStages(state.mass, state.z, state.y);
    const st = stageAt(stages, state.ageU);
    const stInfo = stageState(state.mass, state.z, state.y, st.stage.id, st.frac);
    const f = fate(state.mass, state.z);
    const shells = cutawayShells(state.mass);
    const disp = displayRadiusMeters(ms.R, st.stage.id);
    const xPerturb = state.squeezing ? perturbationRadius(state.squeezeTime) : 0;
    const forces = perturbedForces(xPerturb);
    const tint = tintForTemperature(stInfo.teff || ms.teff);
    const hr = hrPlotCoords(stInfo.L || ms.L, stInfo.teff || ms.teff);

    return {
      mode: state.mode,
      mass: ms.mass,
      z: state.z,
      y: state.y,
      mainSequence: ms,
      stageId: st.stage.id,
      stageFrac: st.frac,
      stageState: stInfo,
      fate: f,
      wdMass: f.remnant === "white-dwarf" ? whiteDwarfMass(ms.mass) : null,
      lifetimeText: lifetimeLabel(ms),
      dynamicalTimeMin: dynamicalTimeMinutes(ms.mass, ms.R),
      cutaway: state.cutaway,
      shells,
      explodedOffsetM: state.explodedOffsetM,
      displayRadiusM: disp.radiusM,
      sizeClamped: disp.clamped,
      sizeClampLabel: disp.label,
      xPerturb,
      forces,
      tint,
      hr,
      ageU: state.ageU,
      playingLife: state.playingLife,
      standing: state.standing,
      dioramaCenterY: getDioramaCenterY(),
      viewpoint: STARS_VIEWPOINTS[state.viewpointIndex].id,
      selfCheck: state.selfCheck || "none",
      modelDisclaimer: MODEL_DISCLAIMER,
      scrubberDisclaimer: SCRUBBER_DISCLAIMER,
    };
  }

  return {
    state,
    setMode,
    setMass,
    stepMass,
    setZ,
    setY,
    setAgeU,
    triggerSqueeze,
    stepSqueeze,
    toggleCutaway,
    toggleExplode,
    cycleViewpoint,
    toggleHeight,
    getDioramaCenterY,
    advance,
    getSnapshot,
  };
}
