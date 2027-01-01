// Pure testable data, math, and layout model for Module #16: 3D H-R Diagram VR.
// Zero DOM or Three.js dependencies. Zero em dashes.

import { OKABE_ITO } from "../../shared/vr-kit/palette.js";

export const IAU_SOLAR = Object.freeze({
  T_SUN: 5772,
  R_SUN: 6.957e8,
  L_SUN: 3.828e26,
  SIGMA: 5.670374419e-8,
});

export const HR_DIORAMA = Object.freeze({
  originX: 0,
  originY: 1.28,
  originZ: -1.48,
  width: 0.48,
  height: 0.46,
  depth: 0.36,
  logTMin: Math.log10(2500),
  logTMax: Math.log10(40000),
  logLMin: -4.0,
  logLMax: 6.0,
  logRMin: -2.5,
  logRMax: 3.5,
});

export const HR_ISO_RADII = Object.freeze([0.01, 0.1, 1, 10, 100, 1000]);

export const HR_BUDGET = Object.freeze({
  maxDrawCalls: 80,
  maxTriangles: 50000,
  minFontPx: 56,
  minButtonPx: 112,
  snapTurnDeg: 30,
  backgroundStarCount: 250,
});

export const HR_PALETTE = Object.freeze({
  spaceVoid: "#060A14",
  hudBg: "#111827",
  hudCard: "#1D2432",
  textPrimary: "#F3EAD6",
  textSecondary: "#B8B2A6",
  accentWarm: "#E6B84C",
  alertAmber: "#E69F00",
  accentCool: "#56B4E9",
  iceCyan: "#7CE8E0",
  structuralCool: "#2B6CB0",
  neutralSlate: "#94A3B8",
  orchid: "#CC79A7",
});

export const HR_DISCLAIMERS = Object.freeze({
  banner: "RADIUS COMPRESSED LOGARITHMICALLY | PARAMETER SPACE (NOT 3D GALAXY)",
  logRadius: "SPHERE SIZE IS LOG-COMPRESSED: BETELGEUSE IS ~91,000x WIDER THAN SIRIUS B",
  mStarColorNote: "Colorblind-safe spectral ramp: M-stars appear orange-red to human eyes in space (shown here in Amber-Gold).",
});

export const HR_VIEWPOINTS = Object.freeze([
  { id: "front", label: "Front 2D-Classic", position: [0, 0, 0], yawDeg: 0 },
  { id: "iso45", label: "45-deg Isometric SB", position: [0.85, 0.12, -0.35], yawDeg: 38 },
  { id: "sideRL", label: "Side Radius-Luminosity", position: [1.35, 0.0, -1.05], yawDeg: 90 },
]);

export const HERO_STARS = Object.freeze([
  { id: "sun", name: "Sun", spectral: "G2 V", branch: "Main Sequence", T: 5772, R: 1.00, L: 1.00 },
  { id: "alpha-cen-a", name: "Alpha Centauri A", spectral: "G2 V", branch: "Main Sequence", T: 5790, R: 1.22, L: 1.51 },
  { id: "sirius-a", name: "Sirius A", spectral: "A1 V", branch: "Main Sequence", T: 9940, R: 1.71, L: 25.4 },
  { id: "vega", name: "Vega", spectral: "A0 V", branch: "Main Sequence", T: 9602, R: 2.36, L: 42.7 },
  { id: "spica-a", name: "Spica A", spectral: "B1 III-IV", branch: "Main Sequence", T: 25300, R: 7.47, L: 20600 },
  { id: "proxima", name: "Proxima Centauri", spectral: "M5.5 Ve", branch: "Main Sequence", T: 3042, R: 0.154, L: 0.00183 },
  { id: "barnard", name: "Barnard's Star", spectral: "M4 V", branch: "Main Sequence", T: 3134, R: 0.196, L: 0.00334 },
  { id: "aldebaran", name: "Aldebaran", spectral: "K5 III", branch: "Red Giant", T: 3910, R: 44.1, L: 410 },
  { id: "arcturus", name: "Arcturus", spectral: "K1.5 III", branch: "Red Giant", T: 4286, R: 25.4, L: 196 },
  { id: "rigel", name: "Rigel", spectral: "B8 Ia", branch: "Blue Supergiant", T: 12100, R: 78.9, L: 120000 },
  { id: "deneb", name: "Deneb", spectral: "A2 Ia", branch: "White Supergiant", T: 8525, R: 203, L: 196000 },
  { id: "betelgeuse", name: "Betelgeuse", spectral: "M1-2 Ia", branch: "Red Supergiant", T: 3600, R: 764, L: 88300 },
  { id: "sirius-b", name: "Sirius B", spectral: "DA2", branch: "White Dwarf", T: 25200, R: 0.0084, L: 0.0256 },
  { id: "procyon-b", name: "Procyon B", spectral: "DQZ", branch: "White Dwarf", T: 7740, R: 0.0123, L: 0.000490 },
]);

export const SPECTRAL_TICKS = Object.freeze([
  { label: "O", T: 35000 },
  { label: "B", T: 18000 },
  { label: "A", T: 9000 },
  { label: "F", T: 6800 },
  { label: "G", T: 5772 },
  { label: "K", T: 4400 },
  { label: "M", T: 3100 },
]);

export function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

export function computeSBLuminosity(T, R) {
  return Math.pow(R, 2) * Math.pow(T / IAU_SOLAR.T_SUN, 4);
}

export function computeSBResidual(star) {
  const lCalc = computeSBLuminosity(star.T, star.R);
  return Math.abs(star.L - lCalc) / lCalc;
}

export function visualRadiusMeters(R) {
  const logR = Math.log10(Math.max(1e-4, R));
  return 0.012 + 0.011 * clamp(logR + 2.2, 0.0, 5.2);
}

export function mapStarTo3D(T, L, R, flattenFactor = 0) {
  const d = HR_DIORAMA;
  const logT = Math.log10(clamp(T, 2500, 40000));
  const logL = clamp(Math.log10(Math.max(1e-5, L)), d.logLMin, d.logLMax);
  const logR = clamp(Math.log10(Math.max(1e-3, R)), d.logRMin, d.logRMax);

  const x = d.originX + (d.width / 2) * (1 - 2 * (logT - d.logTMin) / (d.logTMax - d.logTMin));
  const y = d.originY - (d.height / 2) + d.height * (logL - d.logLMin) / (d.logLMax - d.logLMin);
  const z3d = d.originZ - (d.depth / 2) + d.depth * (logR - d.logRMin) / (d.logRMax - d.logRMin);
  const f = clamp(flattenFactor, 0, 1);
  const z = z3d + (d.originZ - z3d) * f;
  return { x, y, z, logT, logL, logR };
}

export function branchGroup(branch) {
  if (branch === "Main Sequence") return "main";
  if (branch === "Red Giant") return "giants";
  if (branch.includes("Supergiant")) return "supergiants";
  if (branch === "White Dwarf") return "dwarfs";
  return "all";
}

export function starVisualEncoding(star) {
  // Okabe-Ito temperature ramp + shape redundancy (zero red-green reliance)
  let color = HR_PALETTE.textPrimary;
  if (star.T >= 10000) color = HR_PALETTE.iceCyan;
  else if (star.T >= 7500) color = HR_PALETTE.accentCool;
  else if (star.T >= 5200) color = HR_PALETTE.textPrimary;
  else if (star.T >= 3800) color = HR_PALETTE.accentWarm;
  else color = HR_PALETTE.alertAmber;

  const grp = branchGroup(star.branch);
  if (grp === "dwarfs") {
    return { color: HR_PALETTE.iceCyan, shape: "octahedron", badge: "WD", hasRing: false };
  }
  if (grp === "supergiants") {
    return { color, shape: "ringed-sphere", badge: "SG", hasRing: true };
  }
  if (grp === "giants") {
    return { color, shape: "ringed-sphere", badge: "G", hasRing: true };
  }
  return { color, shape: "sphere", badge: "MS", hasRing: false };
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateBackgroundStars(count = HR_BUDGET.backgroundStarCount, seed = 16016) {
  const rand = mulberry32(seed);
  const stars = [];
  for (let i = 0; i < count; i++) {
    const u = rand();
    let T, R, branch;
    if (u < 0.72) {
      // Main sequence locus
      const logT = 3.46 + rand() * 1.02;
      T = Math.pow(10, logT);
      const tNorm = (logT - 3.46) / 1.02;
      const logR = -0.82 + tNorm * 1.72 + (rand() - 0.5) * 0.16;
      R = Math.pow(10, logR);
      branch = "Main Sequence";
    } else if (u < 0.88) {
      // Red giants
      T = 3500 + rand() * 1500;
      R = Math.pow(10, 1.0 + rand() * 0.9);
      branch = "Red Giant";
    } else if (u < 0.94) {
      // Supergiants
      T = 3400 + rand() * 12000;
      R = Math.pow(10, 1.85 + rand() * 1.05);
      branch = "Red Supergiant";
    } else {
      // White dwarfs
      T = 7000 + rand() * 20000;
      R = Math.pow(10, -2.15 + rand() * 0.35);
      branch = "White Dwarf";
    }
    const L = clamp(computeSBLuminosity(T, R), 1e-4, 1e6);
    stars.push({ T, R, L, branch, color: starVisualEncoding({ T, branch }).color });
  }
  return stars;
}

export const HR_PANEL_FONT = 72;
export const HR_CONSOLE_W = 980;
export const HR_BOARD_W = 940;
export const HR_BOARD_H = 1920;
export const HR_BTN_H = 160;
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

function exitButton(width, y) {
  return {
    id: EXIT_VR_ID,
    label: EXIT_VR_LABEL,
    active: false,
    x: 16,
    y,
    width: width - 32,
    height: HR_BTN_H,
  };
}

export function layoutHRConsole(state = createHRVRState()) {
  const buttonsIn = getHRPanelButtons(state);
  const pad = 16;
  const gap = 16;
  const cols = 2;
  const btnH = HR_BTN_H;
  const top = 108;
  const btnW = Math.floor((HR_CONSOLE_W - pad * 2 - gap * (cols - 1)) / cols);
  const buttons = buttonsIn.map((item, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    return {
      id: item.id,
      label: item.label,
      active: !!item.active,
      x: pad + col * (btnW + gap),
      y: top + row * (btnH + gap),
      width: btnW,
      height: btnH,
    };
  });
  const last = buttons[buttons.length - 1];
  buttons.push(exitButton(HR_CONSOLE_W, last.y + last.height + gap));
  const exit = buttons[buttons.length - 1];
  return {
    width: HR_CONSOLE_W,
    height: exit.y + exit.height + pad,
    fontPx: HR_PANEL_FONT,
    buttons,
  };
}

export function layoutHRBoard() {
  return {
    width: HR_BOARD_W,
    height: HR_BOARD_H,
    fontPx: HR_PANEL_FONT,
    buttons: [exitButton(HR_BOARD_W, HR_BOARD_H - 16 - HR_BTN_H)],
  };
}

export function hitTestHRConsole(layout, x, y) {
  for (const b of layout.buttons) {
    if (x >= b.x && x <= b.x + b.width && y >= b.y && y <= b.y + b.height) return b;
  }
  return null;
}

export function hitTestHRBoard(layout, x, y) {
  return hitTestHRConsole(layout, x, y);
}

export function getHRPanelButtons(state) {
  return [
    { id: "filter-all", label: "All Stars", active: state.branchFilter === "all" },
    { id: "filter-main", label: "Main Seq", active: state.branchFilter === "main" },
    { id: "filter-giants", label: "Giants", active: state.branchFilter === "giants" },
    { id: "filter-supergiants", label: "Supergiants", active: state.branchFilter === "supergiants" },
    { id: "filter-dwarfs", label: "White Dwarfs", active: state.branchFilter === "dwarfs" },
    { id: "toggle-iso", label: state.showIsoPlanes ? "Iso-R: ON" : "Iso-R: OFF", active: state.showIsoPlanes },
    { id: "toggle-sb", label: state.showSBPlane ? "SB Plane: ON" : "SB Plane: OFF", active: state.showSBPlane },
    { id: "toggle-flat", label: state.flatten2D ? "2D Flat" : "3D Depth", active: state.flatten2D },
    { id: "cycle-view", label: "Viewpoint", active: false },
    { id: "compare-bs", label: "Betel vs SirB", active: state.comparePair === "betelgeuse-siriusb" },
    { id: "compare-sr", label: "Sun vs Rigel", active: state.comparePair === "sun-rigel" },
    { id: "recenter", label: state.seated ? "Seated" : "Standing", active: false },
  ];
}

export function createHRVRState() {
  return {
    selectedId: "sun",
    comparePair: null,
    branchFilter: "all",
    showIsoPlanes: true,
    showSBPlane: true,
    flatten2D: false,
    flattenProgress: 0,
    viewpointIndex: 0,
    seated: false,
    hudVisible: true,
  };
}

export function formatLum(val) {
  if (val >= 1000) return val.toExponential(2);
  if (val >= 1) return val.toFixed(2);
  if (val >= 0.01) return val.toFixed(4);
  return val.toExponential(2);
}

export { OKABE_ITO };
