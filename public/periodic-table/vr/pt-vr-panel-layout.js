// Periodic Table Studio VR: pure HUD layout, wall poses, trend extrusion, and Quest 3S floors.
// No Three.js and no DOM so Node unit tests can import this file directly.

export const MODULE_ID = "periodic-table-studio";
export const SNAP_TURN_DEG = 30;
export const ALLOW_SMOOTH_YAW = false;
export const MIN_FONT_PX = 56;
export const MIN_HIT_PX = 112;
export const MIN_GUTTER_PX = 16;
export const CAPTION_FONT_PX = 56;
export const TITLE_FONT_PX = 56;
export const DRAW_CALL_BUDGET = 80;
export const TRIANGLE_BUDGET = 50000;
export const CON_W = 1152;
export const CON_H = 1312;
export const BOARD_W = 1024;
export const BOARD_H = 1166;
export const CON_WORLD_W = 0.99;
export const PANEL_WORLD_H = CON_WORLD_W * CON_H / CON_W;
export const BOARD_WORLD_W = PANEL_WORLD_H * BOARD_W / BOARD_H;
export const ORBITAL_MAX_R = 0.36;
export const INSPECTOR_Z = -0.95;
export const PANEL_RADIUS = 1.20;
export const PANEL_AZ_DEG = 34;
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
  const pad = 36;
  const gap = 20;
  const bw = (CON_W - pad * 2 - gap) / 2;
  const bh = 128;
  const col = (i) => pad + i * (bw + gap);
  const row = (i) => 108 + i * (bh + gap);
  const buttons = [
    rect("mode-category", col(0), row(0), bw, bh, { label: "Category", fontPx: 56, kind: "button" }),
    rect("mode-trends", col(1), row(0), bw, bh, { label: "3D Trends", fontPx: 56, kind: "button" }),
    rect("mode-phase", col(0), row(1), bw, bh, { label: "Phase (T)", fontPx: 56, kind: "button" }),
    rect("mode-decay", col(1), row(1), bw, bh, { label: "Decay", fontPx: 56, kind: "button" }),
    rect("elem-prev", col(0), row(2), bw, bh, { label: "Prev Element", fontPx: 56, kind: "button" }),
    rect("elem-next", col(1), row(2), bw, bh, { label: "Next Element", fontPx: 56, kind: "button" }),
    rect("insp-qm", col(0), row(3), bw, bh, { label: "QM Orbital", fontPx: 56, kind: "button" }),
    rect("insp-bohr", col(1), row(3), bw, bh, { label: "Bohr 3D", fontPx: 56, kind: "button" }),
    rect("sub-prev", col(0), row(4), bw, bh, { label: "Prev Subshell", fontPx: 56, kind: "button" }),
    rect("sub-next", col(1), row(4), bw, bh, { label: "Next Subshell", fontPx: 56, kind: "button" }),
    rect("viewpoint", col(0), row(5), bw, bh, { label: "View (1-3)", fontPx: 56, kind: "button" }),
    rect("equations", col(1), row(5), bw, bh, { label: "Equations", fontPx: 56, kind: "button" }),
    rect("recenter", col(0), row(6), bw, bh, { label: "Recenter", fontPx: 56, kind: "button" }),
    rect("reset", col(1), row(6), bw, bh, { label: "Reset", fontPx: 56, kind: "button" }),
    rect("exit-vr", pad, row(7), CON_W - pad * 2, bh, { label: "Exit VR", fontPx: 56, kind: "button" }),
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
    titleFontPx: 56,
    bodyFontPx: MIN_FONT_PX,
    captionFontPx: CAPTION_FONT_PX,
    title: rect("board-title", 24, 16, 976, 84, { fontPx: 56, kind: "title" }),
    buttons: [],
    readouts: [
      rect("mass", 24, 112, 976, 64, { fontPx: 56, kind: "readout" }),
      rect("config", 24, 180, 976, 64, { fontPx: 56, kind: "readout" }),
      rect("phase", 24, 248, 976, 64, { fontPx: 56, kind: "readout" }),
      rect("trend", 24, 316, 976, 64, { fontPx: 56, kind: "readout" }),
      rect("orbital", 24, 384, 976, 64, { fontPx: 56, kind: "readout" }),
    ],
    captions: [
      rect("qm-cap", 36, 500, 952, 120, { fontPx: CAPTION_FONT_PX, kind: "caption", text: DISCLAIMER_QM }),
      rect("zeff-cap", 36, 628, 952, 120, { fontPx: CAPTION_FONT_PX, kind: "caption", text: DISCLAIMER_ZEFF }),
      rect("model-cap", 36, 756, 952, 120, { fontPx: CAPTION_FONT_PX, kind: "caption", text: DISCLAIMER_PHASE }),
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
  if (layout.captionFontPx < 56) issues.push("caption font");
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

export const BUTTON_PAD_X = 20;
export const LABEL_FONT_PX = 56;

const LABEL_CHAR_W = {
  "0": 33, "1": 33, "2": 33, "3": 33, "4": 33, "5": 33, "6": 33, "7": 33, "8": 33, "9": 33,
  A: 39, B: 38, C: 36, D: 42, E: 32, F: 31, G: 41, H: 43, I: 22, J: 19, K: 38, L: 32, M: 53,
  N: 46, O: 45, P: 36, Q: 45, R: 37, S: 31, T: 33, U: 43, V: 37, W: 55, X: 38, Y: 35, Z: 33,
  a: 34, b: 36, c: 29, d: 36, e: 34, f: 22, g: 36, h: 37, i: 18, j: 18, k: 35, l: 18, m: 55,
  n: 37, o: 35, p: 36, q: 36, r: 26, s: 28, t: 25, u: 37, v: 32, w: 48, x: 33, y: 32, z: 28,
  " ": 15, "-": 19, "+": 33, "?": 27, "(": 19, ")": 19, ".": 16,
};

export function measureLabel(text, fontPx = LABEL_FONT_PX) {
  const scale = fontPx / 56;
  let width = 0;
  for (const ch of String(text)) width += (LABEL_CHAR_W[ch] || 40) * scale;
  return width;
}

export function fitTextLines(text, maxW, baseFontPx, measure, { allowWrap = true, maxLines = 2 } = {}) {
  const str = String(text || "");
  const px = Math.max(MIN_FONT_PX, baseFontPx || MIN_FONT_PX);
  const widthAt = (size, value) => measure(value, size);
  if (!(maxW > 0) || !str) return { lines: [str], fontPx: px, clipped: false };
  if (widthAt(px, str) <= maxW) return { lines: [str], fontPx: px, clipped: false };
  if (allowWrap) {
    const words = str.split(/\s+/).filter(Boolean);
    if (words.length > 1) {
      const lines = [];
      let cur = "";
      for (const word of words) {
        const trial = cur ? cur + " " + word : word;
        if (!cur || widthAt(px, trial) <= maxW) cur = trial;
        else {
          lines.push(cur);
          cur = word;
        }
      }
      if (cur) lines.push(cur);
      if (lines.length <= maxLines && lines.every((line) => widthAt(px, line) <= maxW)) {
        return { lines, fontPx: px, clipped: false };
      }
    }
  }
  return { lines: [str], fontPx: px, clipped: true };
}

export function buttonLabelFits(button, measure = measureLabel, fontPx = LABEL_FONT_PX) {
  const maxW = button.w - BUTTON_PAD_X * 2;
  const allowWrap = button.h >= fontPx * 2.2;
  const fit = fitTextLines(button.label, maxW, fontPx, measure, { allowWrap, maxLines: 2 });
  return !fit.clipped && fit.fontPx >= MIN_FONT_PX && fit.lines.every((line) => measure(line, fit.fontPx) <= maxW);
}
