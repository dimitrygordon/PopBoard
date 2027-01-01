// Gases and Thermodynamics VR: pure HUD layout and Quest 3S floors.

export const MODULE_ID = "gas-thermo";
export const SNAP_TURN_DEG = 30;
export const ALLOW_SMOOTH_YAW = false;
export const MIN_FONT_PX = 100;
export const MIN_HIT_PX = 112;
export const MIN_GUTTER_PX = 16;
export const CAPTION_FONT_PX = 100;
export const TITLE_FONT_PX = 100;
export const DRAW_CALL_BUDGET = 80;
export const TRIANGLE_BUDGET = 50000;
export const CON_W = 2200;
export const CON_H = 1700;
export const BOARD_W = 2200;
export const BOARD_H = 1528;
export const STANDARD_PANEL_PX = 1024;
export const STANDARD_PANEL_M = 0.80;
export const PREVIEW_FOV = 70;
export const PREVIEW_CAMERA_Z = 1.60;
export const COLS = 2;
export const PAD = 28;
export const GAP = 16;
export const LABEL_PAD = 20;
export const LABEL_GAP = 24;
export const PANEL_RADIUS = 1.70;
export const PANEL_AZIMUTH_DEG = 34;
export const PANEL_Y = 1.05;
export const PANEL_WORLD_W = CON_W * STANDARD_PANEL_M / STANDARD_PANEL_PX;
export const PANEL_WORLD_H = CON_H * STANDARD_PANEL_M / STANDARD_PANEL_PX;
export const BOARD_WORLD_W = BOARD_W * STANDARD_PANEL_M / STANDARD_PANEL_PX;
export const BOARD_WORLD_H = BOARD_H * STANDARD_PANEL_M / STANDARD_PANEL_PX;
export const EYE_Y = 1.20;
export const CHAMBER_SCALE = 1.12;
export const SUBJECT_POS = Object.freeze([0, 0.46, -2.20]);
export const SUBJECT_BOX = Object.freeze({
  minX: -0.42, maxX: 0.42, minY: 0.12, maxY: 0.90, minZ: -2.62, maxZ: -1.78
});
export const EQ_DRAWER_DEFAULT_OPEN = false;
export const CONSOLE_TITLE = "Gas Lab";
export const BOARD_TITLE = "Live telemetry";
export const HISTOGRAM_LABEL = "Speed histogram";

export const DISCLAIMER_IDEAL = "Ideal gas: wall collisions only";
export const DISCLAIMER_MACRO = "MACRO-PARTICLE SCALING: At 500 dots/mol, each visible 3D sphere stands for ~1.2 x 10^21 real molecules; sphere diameters are enlarged for visibility and motion is slowed down.";
export const DISCLAIMER_ASSUME = "IDEAL GAS ASSUMPTIONS: Point molecules with elastic wall collisions, no intermolecular attraction, and no liquefaction (real gases condense well above 0 K).";
export const DISCLAIMER_QUASI = "QUASI-STATIC PISTON & SAMPLE NOISE: Direct piston drag computes quasi-static equilibrium states; wall-collision pressure from 40 to 160 spheres fluctuates around nRT/V.";
export const QUASI_STATIC_CAPTION = "Quasi-static equilibrium";
export const DIATOMIC_CAPTION = "Diatomic (f = 5): 3 translational + 2 rotational DOF; <KE_trans> = (3/2) k_B T";
export const HE_VRMS_LABEL = "1367 m/s";

export const PALETTE = Object.freeze({
  void: "#060A14",
  hud: "#131B26",
  raised: "#1C2736",
  text: "#F4EFE6",
  muted: "#B9C4D4",
  gold: "#E6A82E",
  cyan: "#56B4E9",
  deep: "#2B6CB0",
  amber: "#E69F00",
  ice: "#7CE8E0",
  slate: "#94A3B8",
  orchid: "#CC79A7",
  danger: "#D55E00",
});

export const VIEWPOINTS = Object.freeze([
  { id: "bench", label: "Lab bench front", position: [0, 0, 0], yawDeg: 0 },
  { id: "chamber", label: "Chamber close-up", position: [0, 0, -0.45], yawDeg: 0 },
  { id: "board", label: "MB and PV board", position: [-0.48, 0, -0.30], yawDeg: 24 },
]);

export const INTER_BOLD_UNITS = 2048;
export const INTER_BOLD_ADV = Object.freeze({
  " ": 485, "!": 620, "%": 2080, "'": 694, "(": 772, ")": 772, "+": 1390, ",": 684, "-": 958,
  ".": 684, "/": 795, "0": 1381, "1": 883, "2": 1290, "3": 1322, "4": 1385, "5": 1274,
  "6": 1330, "7": 1191, "8": 1333, "9": 1330, ":": 684, "=": 1390, "?": 1146,
  A: 1529, B: 1355, C: 1515, D: 1479, E: 1244, F: 1202, G: 1537, H: 1530, I: 575,
  J: 1197, K: 1473, L: 1158, M: 1908, N: 1561, O: 1578, P: 1327, Q: 1591, R: 1345,
  S: 1341, T: 1367, U: 1499, V: 1529, W: 2125, X: 1512, Y: 1497, Z: 1360,
  a: 1189, b: 1291, c: 1205, d: 1291, e: 1220, f: 815, g: 1294, h: 1275, i: 555,
  j: 555, k: 1188, l: 555, m: 1869, n: 1275, o: 1256, p: 1291, q: 1291, r: 834,
  s: 1147, t: 750, u: 1275, v: 1228, w: 1741, x: 1188, y: 1233, z: 1173,
  "|": 761, _: 975
});

function rect(id, x, y, w, h, extra = {}) {
  return { id, x, y, w, h, width: w, height: h, ...extra };
}

export function measureLabelWidth(text, px = MIN_FONT_PX) {
  let units = 0;
  for (const ch of String(text || "")) {
    units += INTER_BOLD_ADV[ch] ?? Math.round(INTER_BOLD_UNITS * 0.72);
  }
  return (units * px) / INTER_BOLD_UNITS;
}

export function wrapLabelWords(text, maxW, px = MIN_FONT_PX) {
  const words = String(text || "").trim().split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = "";
  for (const word of words) {
    if (measureLabelWidth(word, px) > maxW) {
      return { ok: false, lines: cur ? [...lines, cur, word] : [...lines, word] };
    }
    const next = cur ? cur + " " + word : word;
    if (!cur || measureLabelWidth(next, px) <= maxW) cur = next;
    else {
      lines.push(cur);
      cur = word;
    }
  }
  if (cur) lines.push(cur);
  const joined = lines.join(" ");
  const original = words.join(" ");
  return { ok: lines.length > 0 && joined === original && lines.every((line) => measureLabelWidth(line, px) <= maxW), lines };
}

export function buttonTextWidth(btn) {
  return Math.max(0, btn.w - 2 * LABEL_PAD);
}

export function panelLabelPx(layout) {
  const buttons = layout.buttons || [];
  if (!buttons.length) return MIN_FONT_PX;
  for (const px of [MIN_FONT_PX]) {
    const ok = buttons.every((btn) => {
      const wrapped = wrapLabelWords(btn.label, buttonTextWidth(btn), px);
      const maxLines = Math.max(1, Math.floor((btn.h - 16) / (px + 6)));
      return wrapped.ok && wrapped.lines.length <= maxLines;
    });
    if (ok) return px;
  }
  return MIN_FONT_PX;
}

export function telemetryRowFit(label, value, rowW, px = MIN_FONT_PX) {
  const size = Math.max(MIN_FONT_PX, px);
  const valueMax = rowW * 0.48;
  const labelMax = rowW - valueMax - LABEL_GAP;
  const labelWrap = wrapLabelWords(label, labelMax, size);
  const valueWrap = wrapLabelWords(String(value), valueMax, size);
  return { px: size, labelPx: size, valuePx: size, labelWrap, valueWrap, fits: labelWrap.ok && valueWrap.ok };
}

function consoleButtons() {
  return [
    { id: "gas-he", label: "Helium" },
    { id: "gas-ne", label: "Neon" },
    { id: "gas-n2", label: "Nitrogen" },
    { id: "gas-o2", label: "Oxygen" },
    { id: "gas-ar", label: "Argon" },
    { id: "mode-iso", label: "Isothermal" },
    { id: "mode-adia", label: "Adiabatic" },
    { id: "mode-lock", label: "Lock volume" },
    { id: "mode-free", label: "Free sandbox" },
    { id: "bath-none", label: "Insulated" },
    { id: "bath-ice", label: "Ice 273 K" },
    { id: "bath-plate", label: "Plate 450 K" },
    { id: "bath-burner", label: "Burner 600 K" },
    { id: "slider", label: "Temperature slider", kind: "slider" },
    { id: "slider-toggle", label: "Amount slider" },
    { id: "weight-add", label: "Add weight" },
    { id: "weight-remove", label: "Remove weight" },
    { id: "high-n", label: "High N" },
    { id: "viewpoint", label: "Next view" },
    { id: "equations", label: "Equations" },
    { id: "reset", label: "Reset", kind: "button", danger: true },
    { id: "recenter", label: "Recenter" }
  ];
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
    { label: it.label, fontPx: MIN_FONT_PX, kind: it.kind || "button", danger: !!it.danger }
  ));
}

export function consoleLayout() {
  const items = consoleButtons();
  const buttons = gridButtons(items, 152);
  const exitY = 152 + Math.ceil(items.length / COLS) * (MIN_HIT_PX + GAP);
  buttons.push(rect("exit", PAD, exitY, CON_W - 2 * PAD, MIN_HIT_PX, {
    label: "Exit VR", fontPx: MIN_FONT_PX, kind: "button", exit: true
  }));
  return {
    width: CON_W,
    height: CON_H,
    titleFontPx: TITLE_FONT_PX,
    bodyFontPx: MIN_FONT_PX,
    captionFontPx: CAPTION_FONT_PX,
    title: rect("title", PAD, 16, CON_W - 2 * PAD, 92, { fontPx: TITLE_FONT_PX, kind: "title", label: CONSOLE_TITLE }),
    buttons,
    eqDrawerOpen: EQ_DRAWER_DEFAULT_OPEN,
    cols: COLS
  };
}

export function boardLayout() {
  const buttons = [
    rect("plot-mb", PAD, 1388, (BOARD_W - 2 * PAD - GAP) / 2, 112, { label: HISTOGRAM_LABEL, fontPx: MIN_FONT_PX, kind: "button" }),
    rect("plot-pv", PAD + (BOARD_W - 2 * PAD - GAP) / 2 + GAP, 1388, (BOARD_W - 2 * PAD - GAP) / 2, 112, { label: "PV diagram", fontPx: MIN_FONT_PX, kind: "button" }),
  ];
  return {
    width: BOARD_W,
    height: BOARD_H,
    titleFontPx: TITLE_FONT_PX,
    bodyFontPx: MIN_FONT_PX,
    captionFontPx: CAPTION_FONT_PX,
    title: rect("board-title", PAD, 16, BOARD_W - 2 * PAD, 92, { fontPx: TITLE_FONT_PX, kind: "title", label: BOARD_TITLE }),
    buttons,
    captions: [
      rect("ideal", PAD, 1028, BOARD_W - 2 * PAD, 108, { fontPx: CAPTION_FONT_PX, kind: "caption", text: DISCLAIMER_IDEAL }),
    ],
    histogram: rect("histogram", 140, 1244, BOARD_W - 520, 140, { kind: "plot" }),
    rowsTop: 200,
    rowH: 108,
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
  if (layout.cols === COLS && hits.length) {
    const rows = new Map();
    for (const b of hits) {
      const key = Math.round(b.y);
      if (!rows.has(key)) rows.set(key, []);
      rows.get(key).push(b);
    }
    for (const row of rows.values()) {
      if (row.length !== COLS && !(row.length === 1 && row[0].exit)) issues.push("row count " + row.length);
      const ys = new Set(row.map((b) => Math.round(b.y)));
      const hs = new Set(row.map((b) => Math.round(b.h)));
      if (ys.size !== 1 || hs.size !== 1) issues.push("row baseline");
    }
  }
  return issues;
}

export function unfitButtonLabels(layout, px = panelLabelPx(layout)) {
  return (layout.buttons || []).filter((btn) => {
    const wrapped = wrapLabelWords(btn.label, buttonTextWidth(btn), px);
    return !wrapped.ok || wrapped.lines.join(" ") !== String(btn.label).trim().replace(/\s+/g, " ");
  });
}

export function standardHitPx(buttonCanvasPx, worldWidthM, canvasWidthPx) {
  return buttonCanvasPx * worldWidthM / canvasWidthPx * (STANDARD_PANEL_PX / STANDARD_PANEL_M);
}

export function panelPose(azimuthDeg, radius = PANEL_RADIUS, eyeY = EYE_Y) {
  const az = azimuthDeg * Math.PI / 180;
  return {
    x: Math.sin(az) * radius,
    y: eyeY - 0.15,
    z: -Math.cos(az) * radius
  };
}

export function originHeight(headY) {
  const y = (Number(headY) || 1.2) - 0.15;
  return Math.max(0.85, Math.min(1.45, y));
}
