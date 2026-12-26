// Gases and Thermodynamics VR: pure HUD layout and Quest 3S floors.

export const MODULE_ID = "gas-thermo";
export const SNAP_TURN_DEG = 30;
export const ALLOW_SMOOTH_YAW = false;
export const MIN_FONT_PX = 56;
export const MIN_HIT_PX = 112;
export const MIN_GUTTER_PX = 16;
export const CAPTION_FONT_PX = 56;
export const TITLE_FONT_PX = 72;
export const DRAW_CALL_BUDGET = 80;
export const TRIANGLE_BUDGET = 50000;
export const CON_W = 1024;
export const CON_H = 1600;
export const BOARD_W = 1024;
export const BOARD_H = 1280;
export const COLS = 2;
export const PAD = 24;
export const GAP = 16;
export const LABEL_PAD = 20;
export const PANEL_RADIUS = 1.20;
export const PANEL_AZIMUTH_DEG = 34;
export const PANEL_Y = 1.05;
export const EQ_DRAWER_DEFAULT_OPEN = false;

export const DISCLAIMER_IDEAL = "Ideal gas: wall collisions only";
export const DISCLAIMER_MACRO = "MACRO-PARTICLE SCALING: At 500 dots/mol, each visible 3D sphere stands for ~1.2 x 10^21 real molecules; sphere diameters are enlarged for visibility and motion is slowed down.";
export const DISCLAIMER_ASSUME = "IDEAL GAS ASSUMPTIONS: Point molecules with elastic wall collisions, no intermolecular attraction, and no liquefaction (real gases condense well above 0 K).";
export const DISCLAIMER_QUASI = "QUASI-STATIC PISTON & SAMPLE NOISE: Direct piston drag computes quasi-static equilibrium states; wall-collision pressure from 40 to 160 spheres fluctuates around nRT/V.";
export const QUASI_STATIC_CAPTION = "Quasi-static equilibrium";
export const DIATOMIC_CAPTION = "Diatomic (f = 5): 3 translational + 2 rotational DOF; <KE_trans> = (3/2) k_B T";
export const HE_VRMS_LABEL = "1367 m/s";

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
  { id: "bench", label: "Lab bench front", position: [0, 0, 0], yawDeg: 0 },
  { id: "chamber", label: "Chamber close-up", position: [0, 0, -0.45], yawDeg: 0 },
  { id: "board", label: "MB and PV board", position: [-0.48, 0, -0.30], yawDeg: 24 },
]);

function rect(id, x, y, w, h, extra = {}) {
  return { id, x, y, w, h, width: w, height: h, ...extra };
}

function gridButtons(items, y) {
  const inner = CON_W - 2 * PAD;
  const w = (inner - GAP * (COLS - 1)) / COLS;
  return items.map((it, i) => rect(
    it.id,
    PAD + (i % COLS) * (w + GAP),
    y + Math.floor(i / COLS) * (MIN_HIT_PX + GAP),
    w,
    MIN_HIT_PX,
    { label: it.label, fontPx: 56, kind: it.kind || "button" }
  ));
}

export function consoleLayout() {
  let y = 112;
  const groups = [
    [
      { id: "gas-he", label: "Helium" },
      { id: "gas-ne", label: "Neon" },
      { id: "gas-n2", label: "Nitrogen" },
      { id: "gas-o2", label: "Oxygen" },
      { id: "gas-ar", label: "Argon" }
    ],
    [
      { id: "mode-iso", label: "Isothermal" },
      { id: "mode-adia", label: "Adiabatic" },
      { id: "mode-lock", label: "Lock volume" },
      { id: "mode-free", label: "Free sandbox" }
    ],
    [
      { id: "bath-none", label: "Insulated" },
      { id: "bath-ice", label: "Ice 273 K" },
      { id: "bath-plate", label: "Plate 450 K" },
      { id: "bath-burner", label: "Burner 600 K" }
    ]
  ];
  const buttons = [];
  for (const group of groups) {
    buttons.push(...gridButtons(group, y));
    y += Math.ceil(group.length / COLS) * (MIN_HIT_PX + GAP);
  }
  const inner = CON_W - 2 * PAD;
  const colW = (inner - GAP) / COLS;
  buttons.push(rect("slider", PAD, y, colW, MIN_HIT_PX, { label: "Temperature slider", fontPx: 56, kind: "slider" }));
  buttons.push(rect("slider-toggle", PAD + colW + GAP, y, colW, MIN_HIT_PX, { label: "Amount slider", fontPx: 56, kind: "button" }));
  y += MIN_HIT_PX + GAP;
  const tools = [
    { id: "weight-add", label: "Add weight" },
    { id: "weight-remove", label: "Remove weight" },
    { id: "high-n", label: "High N" },
    { id: "viewpoint", label: "Next view" },
    { id: "equations", label: "Equations" }
  ];
  buttons.push(...gridButtons(tools, y));
  return {
    width: CON_W,
    height: CON_H,
    titleFontPx: TITLE_FONT_PX,
    bodyFontPx: MIN_FONT_PX,
    captionFontPx: CAPTION_FONT_PX,
    title: rect("title", PAD, 20, CON_W - 2 * PAD, 80, { fontPx: TITLE_FONT_PX, kind: "title" }),
    buttons,
    eqDrawerOpen: EQ_DRAWER_DEFAULT_OPEN,
    cols: COLS
  };
}

export function boardLayout() {
  const buttons = [
    rect("plot-mb", PAD, 1120, (BOARD_W - 2 * PAD - GAP) / 2, 112, { label: "Maxwell-Boltzmann", fontPx: 56, kind: "button" }),
    rect("plot-pv", PAD + (BOARD_W - 2 * PAD - GAP) / 2 + GAP, 1120, (BOARD_W - 2 * PAD - GAP) / 2, 112, { label: "PV diagram", fontPx: 56, kind: "button" }),
  ];
  return {
    width: BOARD_W,
    height: BOARD_H,
    titleFontPx: TITLE_FONT_PX,
    bodyFontPx: MIN_FONT_PX,
    captionFontPx: CAPTION_FONT_PX,
    title: rect("board-title", PAD, 16, BOARD_W - 2 * PAD, 80, { fontPx: TITLE_FONT_PX, kind: "title" }),
    buttons,
    captions: [
      rect("ideal", PAD, 900, BOARD_W - 2 * PAD, 64, { fontPx: CAPTION_FONT_PX, kind: "caption", text: DISCLAIMER_IDEAL }),
    ],
  };
}

export function hitTest(layout, x, y) {
  for (const b of layout.buttons) {
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return b;
  }
  return null;
}

export function rectsOverlap(a, b) {
  return !(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y);
}

export function layoutIssues(layout) {
  const issues = [];
  if (layout.titleFontPx < TITLE_FONT_PX) issues.push("title font");
  if (layout.bodyFontPx < MIN_FONT_PX) issues.push("body font");
  const hits = layout.buttons || [];
  for (const b of hits) {
    if (b.w < MIN_HIT_PX || b.h < MIN_HIT_PX) issues.push(b.id + " hit");
    if ((b.fontPx || MIN_FONT_PX) < MIN_FONT_PX) issues.push(b.id + " font");
    if (b.x < 0 || b.y < 0 || b.x + b.w > layout.width || b.y + b.h > layout.height) issues.push(b.id + " bounds");
  }
  for (let i = 0; i < hits.length; i++) {
    for (let j = i + 1; j < hits.length; j++) {
      if (rectsOverlap(hits[i], hits[j])) issues.push(hits[i].id + " overlaps " + hits[j].id);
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

export function originHeight(headY) {
  const y = (Number(headY) || 1.2) - 0.15;
  return Math.max(0.85, Math.min(1.45, y));
}
