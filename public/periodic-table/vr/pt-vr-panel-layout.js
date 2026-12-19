// Periodic Table Studio VR: pure HUD layout, wall poses, trend extrusion, and Quest 3S floors.
// No Three.js and no DOM so Node unit tests can import this file directly.

export const MODULE_ID = "periodic-table-studio";
export const SNAP_TURN_DEG = 30;
export const ALLOW_SMOOTH_YAW = false;
export const MIN_FONT_PX = 56;
export const MIN_HIT_PX = 112;
export const MIN_GUTTER_PX = 16;
export const CAPTION_FONT_PX = 44;
export const TITLE_FONT_PX = 72;
export const DRAW_CALL_BUDGET = 80;
export const TRIANGLE_BUDGET = 50000;
export const CON_W = 1024;
export const CON_H = 768;
export const BOARD_W = 1024;
export const BOARD_H = 640;
export const R_WALL = 2.15;
export const WALL_SPAN_DEG = 115;
export const WALL_CENTER_Z = 0.25;
export const TILE_PITCH_X = 0.215;
export const TILE_PITCH_Y = 0.175;
export const TILE_W = 0.195;
export const TILE_H = 0.158;
export const TILE_D = 0.024;
export const TREND_FLUSH_M = 0.005;
export const TREND_MAX_M = 0.42;
export const FBLOCK_DROP_M = 0.14;
export const EQ_DRAWER_DEFAULT_OPEN = false;

export const DISCLAIMER_QM = "Angular shape only (radial nodes omitted)";
export const DISCLAIMER_QM_LONG = "QM ORBITALS: Simplified hydrogen-like angular probability clouds colored by wavefunction phase (+ Gold / - Cyan); radial nodes are not drawn.";
export const DISCLAIMER_BOHR = "BOHR 3D: Shell-counting schematic only. Real electrons do not follow circular tracks, and the nucleus is enlarged ~100,000x for visibility.";
export const DISCLAIMER_PHASE = "PHASES AT 1 ATM: Bulk phases for Z >= 100 are marked Unknown (never synthesized in bulk). Missing data is left blank, never estimated.";
export const DISCLAIMER_ZEFF = "Z_eff = Z - S (qualitative): across a period the same valence shell is pulled tighter, so radius shrinks and ionization energy rises.";

export const PALETTE = Object.freeze({
  void: "#060A14",
  hud: "#111827",
  raised: "#1D2432",
  text: "#F3EAD6",
  muted: "#B8B2A6",
  gold: "#E6B84C",
  cyan: "#56B4E9",
  deep: "#2B6CB0",
  amber: "#E69F00",
  ice: "#7CE8E0",
  slate: "#94A3B8",
  orchid: "#CC79A7",
});

export const VIEWPOINTS = Object.freeze([
  { id: "overview", label: "Wall overview", position: [0, 0, 0], yawDeg: 0 },
  { id: "orbital", label: "Orbital close-up", position: [0, 0, -0.52], yawDeg: 0 },
  { id: "skyline", label: "Trend skyline", position: [-1.35, 0, -0.85], yawDeg: 35 },
]);

function rect(id, x, y, w, h, extra = {}) {
  return { id, x, y, w, h, width: w, height: h, ...extra };
}

export function consoleLayout() {
  const buttons = [
    rect("mode-category", 24, 112, 232, 112, { label: "Category", fontPx: 56, kind: "button" }),
    rect("mode-trends", 272, 112, 232, 112, { label: "3D Trends", fontPx: 56, kind: "button" }),
    rect("mode-phase", 520, 112, 232, 112, { label: "Phase (T)", fontPx: 56, kind: "button" }),
    rect("mode-decay", 768, 112, 232, 112, { label: "Decay", fontPx: 56, kind: "button" }),
    rect("slider", 24, 240, 728, 112, { label: "Slider", fontPx: 56, kind: "slider" }),
    rect("trend-prev", 768, 240, 112, 112, { label: "Prev", fontPx: 56, kind: "button" }),
    rect("trend-next", 896, 240, 112, 112, { label: "Next", fontPx: 56, kind: "button" }),
    rect("preset-0", 24, 368, 148, 112, { label: "0 K", fontPx: 56, kind: "button" }),
    rect("preset-273", 188, 368, 148, 112, { label: "273 K", fontPx: 56, kind: "button" }),
    rect("preset-293", 352, 368, 148, 112, { label: "293 K", fontPx: 56, kind: "button" }),
    rect("preset-373", 516, 368, 148, 112, { label: "373 K", fontPx: 56, kind: "button" }),
    rect("preset-1811", 680, 368, 148, 112, { label: "1811 K", fontPx: 56, kind: "button" }),
    rect("preset-5778", 844, 368, 156, 112, { label: "5778 K", fontPx: 56, kind: "button" }),
    rect("insp-qm", 24, 496, 232, 112, { label: "QM Orbital", fontPx: 56, kind: "button" }),
    rect("insp-bohr", 272, 496, 232, 112, { label: "Bohr 3D", fontPx: 56, kind: "button" }),
    rect("sub-prev", 520, 496, 232, 112, { label: "Prev Subshell", fontPx: 56, kind: "button" }),
    rect("sub-next", 768, 496, 232, 112, { label: "Next Subshell", fontPx: 56, kind: "button" }),
    rect("viewpoint", 24, 624, 232, 112, { label: "View (1-3)", fontPx: 56, kind: "button" }),
    rect("equations", 272, 624, 232, 112, { label: "Equations", fontPx: 56, kind: "button" }),
    rect("recenter", 520, 624, 232, 112, { label: "Recenter", fontPx: 56, kind: "button" }),
  ];
  return {
    width: CON_W,
    height: CON_H,
    titleFontPx: TITLE_FONT_PX,
    bodyFontPx: MIN_FONT_PX,
    captionFontPx: CAPTION_FONT_PX,
    title: rect("title", 24, 20, 976, 80, { fontPx: TITLE_FONT_PX, kind: "title" }),
    buttons,
    eqDrawerOpen: EQ_DRAWER_DEFAULT_OPEN,
  };
}

export function boardLayout() {
  return {
    width: BOARD_W,
    height: BOARD_H,
    titleFontPx: 76,
    bodyFontPx: MIN_FONT_PX,
    captionFontPx: CAPTION_FONT_PX,
    title: rect("board-title", 24, 16, 976, 84, { fontPx: 76, kind: "title" }),
    buttons: [],
    readouts: [
      rect("mass", 24, 112, 976, 64, { fontPx: 56, kind: "readout" }),
      rect("config", 24, 180, 976, 64, { fontPx: 56, kind: "readout" }),
      rect("phase", 24, 248, 976, 64, { fontPx: 56, kind: "readout" }),
      rect("trend", 24, 316, 976, 64, { fontPx: 56, kind: "readout" }),
      rect("orbital", 24, 384, 976, 64, { fontPx: 56, kind: "readout" }),
    ],
    captions: [
      rect("qm-cap", 24, 460, 976, 52, { fontPx: CAPTION_FONT_PX, kind: "caption", text: DISCLAIMER_QM }),
      rect("zeff-cap", 24, 516, 976, 52, { fontPx: CAPTION_FONT_PX, kind: "caption", text: DISCLAIMER_ZEFF }),
      rect("model-cap", 24, 572, 976, 52, { fontPx: CAPTION_FONT_PX, kind: "caption", text: DISCLAIMER_PHASE }),
    ],
  };
}

export function hitTest(layout, x, y) {
  for (const b of layout.buttons) {
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return b;
  }
  return null;
}

export function rectsOverlap(a, b, gutter = 0) {
  return !(a.x + a.w + gutter <= b.x || b.x + b.w + gutter <= a.x || a.y + a.h + gutter <= b.y || b.y + b.h + gutter <= a.y);
}

export function layoutIssues(layout) {
  const issues = [];
  if (layout.titleFontPx < TITLE_FONT_PX) issues.push("title font");
  if (layout.bodyFontPx < MIN_FONT_PX) issues.push("body font");
  if (layout.captionFontPx < 40) issues.push("caption font");
  const hits = layout.buttons || [];
  for (const b of hits) {
    if (b.w < MIN_HIT_PX || b.h < MIN_HIT_PX) issues.push(b.id + " hit");
    if ((b.fontPx || MIN_FONT_PX) < MIN_FONT_PX) issues.push(b.id + " font");
    if (b.x < 0 || b.y < 0 || b.x + b.w > layout.width || b.y + b.h > layout.height) issues.push(b.id + " bounds");
  }
  for (let i = 0; i < hits.length; i++) {
    for (let j = i + 1; j < hits.length; j++) {
      if (rectsOverlap(hits[i], hits[j], 0)) issues.push(hits[i].id + " overlaps " + hits[j].id);
      const sameRow = Math.abs(hits[i].y - hits[j].y) < 8;
      const sameCol = Math.abs(hits[i].x - hits[j].x) < 8;
      if (sameRow) {
        const left = hits[i].x < hits[j].x ? hits[i] : hits[j];
        const right = left === hits[i] ? hits[j] : hits[i];
        const gap = right.x - (left.x + left.w);
        if (gap >= 0 && gap < MIN_GUTTER_PX) issues.push(left.id + " gutter " + right.id);
      }
      if (sameCol) {
        const top = hits[i].y < hits[j].y ? hits[i] : hits[j];
        const bot = top === hits[i] ? hits[j] : hits[i];
        const gap = bot.y - (top.y + top.h);
        if (gap >= 0 && gap < MIN_GUTTER_PX) issues.push(top.id + " gutter " + bot.id);
      }
    }
  }
  return issues;
}

export function wallAngleRad(col) {
  const t = (col - 0.5) / 18;
  const deg = -WALL_SPAN_DEG / 2 + t * WALL_SPAN_DEG;
  return (deg * Math.PI) / 180;
}

export function tilePose(el, Oy = 1.05) {
  const ang = wallAngleRad(el.x);
  const x = R_WALL * Math.sin(ang);
  const z = WALL_CENTER_Z - R_WALL * Math.cos(ang);
  let y;
  if (el.y <= 7) y = Oy + 0.18 + (4 - el.y) * TILE_PITCH_Y;
  else y = Oy + 0.18 + (4 - 7) * TILE_PITCH_Y - FBLOCK_DROP_M - (el.y - 9) * TILE_PITCH_Y;
  return { x, y, z, yaw: ang, col: el.x, row: el.y };
}

export function trendExtrusion(value, range) {
  if (value == null || !range || range[1] === range[0]) return TREND_FLUSH_M;
  const u = Math.max(0, Math.min(1, (value - range[0]) / (range[1] - range[0])));
  return 0.02 + u * (TREND_MAX_M - 0.02);
}

export function originHeight(headY) {
  const y = (Number(headY) || 1.2) - 0.15;
  return Math.max(0.85, Math.min(1.45, y));
}
