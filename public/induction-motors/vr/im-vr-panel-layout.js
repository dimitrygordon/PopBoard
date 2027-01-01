// Induction and Motors VR HUD layout. Pure, node-testable.

export const CON_W = 1600;
export const CON_H = 1568;
export const STANDARD_PANEL_PX = 1024;
export const STANDARD_PANEL_M = 0.80;
export const PREVIEW_FOV = 70;
export const PREVIEW_CAMERA_Z = 1.20;
export const BOARD_W = 1600;
export const BOARD_H = 1088;
export const MIN_TEXT = 92;
export const MIN_HIT = 112;
export const SLIDER_H = 156;
export const TITLE_H = 104;
export const TITLE_PX = 92;
export const READOUT_PX = 92;
export const DISCLAIMER_PX = 92;
export const PANEL_WORLD_W = CON_W * STANDARD_PANEL_M / STANDARD_PANEL_PX;
export const PAD = 28;
export const GAP = 16;
export const COLS = 2;
export const LABEL_PAD = 20;
export const LABEL_GAP = 24;
export const EYE_Y = 1.22;
export const PANEL_RADIUS = 1.20;
export const PANEL_AZIMUTH_DEG = 34;
export const PANEL_Y = EYE_Y - 0.15;
export const BENCH_POS = Object.freeze([0, 0.70, -1.50]);
export const SUBJECT_BOX = Object.freeze({
  minX: -0.38, maxX: 0.38, minY: 0.48, maxY: 0.98, minZ: -1.68, maxZ: -1.32
});
export const DRAW_CALL_BUDGET = 80;
export const TRIANGLE_BUDGET = 50000;
export const ALLOW_SMOOTH_YAW = false;
export const SNAP_TURN_DEG = 30;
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

const R = (x, y, w, h) => ({ x, y, w, h });

function row(items, y, h = MIN_HIT, cols = COLS) {
  const inner = CON_W - 2 * PAD;
  const w = (inner - GAP * (cols - 1)) / cols;
  return items.map((it, i) => ({
    ...it,
    rect: R(PAD + (i % cols) * (w + GAP), y + Math.floor(i / cols) * (h + GAP), w, h)
  }));
}

function rowCount(n, cols = COLS) {
  return Math.ceil(n / cols);
}

function pushSlider(items, spec, y) {
  items.push({
    ...spec,
    kind: "slider",
    rect: R(PAD, y, CON_W - 2 * PAD, SLIDER_H)
  });
  return y + SLIDER_H + GAP;
}

export function inductionConsoleLayout(state) {
  const items = [];
  let y = PAD;
  items.push({ id: "title", kind: "title", label: "Induction Console", rect: R(PAD, y, CON_W - 2 * PAD, TITLE_H), fontPx: TITLE_PX });
  y += TITLE_H + GAP;
  const modes = [
    { id: "mode:faraday", kind: "button", label: "Faraday", on: state.mode === "faraday" },
    { id: "mode:motor", kind: "button", label: "DC Motor", on: state.mode === "motor" },
    { id: "mode:generator", kind: "button", label: "Generator", on: state.mode === "generator" },
    { id: "reset", kind: "button", label: "Reset", on: false, danger: true }
  ];
  items.push(...row(modes, y));
  y += rowCount(modes.length) * (MIN_HIT + GAP);

  if (state.mode === "faraday") {
    const turns = [
      { id: "turns:5", kind: "button", label: "N=5", on: state.turns === 5 },
      { id: "turns:10", kind: "button", label: "N=10", on: state.turns === 10 },
      { id: "turns:20", kind: "button", label: "N=20", on: state.turns === 20 },
      { id: "flip", kind: "button", label: "Flip poles", on: state.pole === "S" }
    ];
    items.push(...row(turns, y));
    y += rowCount(turns.length) * (MIN_HIT + GAP);
    const tools = [
      { id: "auto", kind: "button", label: state.autoPass ? "Auto pass" : "Hand drag", on: !!state.autoPass },
      { id: "fields", kind: "button", label: "Field lines", on: !!state.fieldLines }
    ];
    items.push(...row(tools, y));
    y += rowCount(tools.length) * (MIN_HIT + GAP);
    y = pushSlider(items, { id: "slider:magM", label: "m", min: 0.2, max: 5, value: state.magM }, y);
    y = pushSlider(items, { id: "slider:speed", label: "v", min: 0.2, max: 2, value: state.speed }, y);
  } else if (state.mode === "motor") {
    const tools = [
      { id: "commutator", kind: "button", label: "Commutator", on: !!state.commutator },
      { id: "vectors", kind: "button", label: "Force vectors", on: !!state.showVectors },
      { id: "play", kind: "button", label: state.playing ? "Pause" : "Play", on: !!state.playing },
      { id: "step", kind: "button", label: "Step 45", on: false }
    ];
    items.push(...row(tools, y));
    y += rowCount(tools.length) * (MIN_HIT + GAP);
    y = pushSlider(items, { id: "slider:motorI", label: "I", min: 0.1, max: 5, value: state.motorI }, y);
    y = pushSlider(items, { id: "slider:motorB", label: "B", min: 0.05, max: 1, value: state.motorB }, y);
  } else {
    const turns = [
      { id: "genN:50", kind: "button", label: "N=50", on: state.genN === 50 },
      { id: "genN:100", kind: "button", label: "N=100", on: state.genN === 100 },
      { id: "genN:200", kind: "button", label: "N=200", on: state.genN === 200 },
      { id: "spin", kind: "button", label: state.autoSpin ? "Auto spin" : "Hand crank", on: !!state.autoSpin }
    ];
    items.push(...row(turns, y));
    y += rowCount(turns.length) * (MIN_HIT + GAP);
    const tools = [
      { id: "flux", kind: "button", label: "Show flux", on: !!state.showFlux },
      { id: "play", kind: "button", label: state.playing ? "Pause" : "Play", on: !!state.playing }
    ];
    items.push(...row(tools, y));
    y += rowCount(tools.length) * (MIN_HIT + GAP);
    y = pushSlider(items, { id: "slider:genF", label: "f", min: 1, max: 60, value: state.genF }, y);
    y = pushSlider(items, { id: "slider:genB", label: "B", min: 0.05, max: 1, value: state.genB }, y);
  }
  const views = [
    { id: "view:0", kind: "button", label: "1 Bench", on: state.viewpoint === 0 },
    { id: "view:1", kind: "button", label: "2 Close", on: state.viewpoint === 1 },
    { id: "view:2", kind: "button", label: "3 End-On", on: state.viewpoint === 2 },
    { id: "recenter", kind: "button", label: "Recenter", on: false }
  ];
  items.push(...row(views, y));
  y += rowCount(views.length) * (MIN_HIT + GAP);
  items.push({ id: "exit", kind: "button", label: "Exit VR", on: false, exit: true, rect: R(PAD, y, CON_W - 2 * PAD, MIN_HIT) });
  y += MIN_HIT + GAP;
  const h = y - GAP + PAD;
  return { w: CON_W, h, items, minText: MIN_TEXT, minHit: MIN_HIT, cols: COLS, labelPx: MIN_TEXT };
}

export function inductionBoardLayout(state) {
  const items = [];
  let y = PAD;
  items.push({ id: "title", kind: "title", label: "Induction Telemetry", rect: R(PAD, y, BOARD_W - 2 * PAD, TITLE_H), fontPx: TITLE_PX });
  y += TITLE_H + GAP;
  items.push({ id: "readout", kind: "readout", label: "Live", rect: R(PAD, y, BOARD_W - 2 * PAD, 400), fontPx: READOUT_PX });
  y += 400 + GAP;
  items.push({
    id: "eqToggle",
    kind: "button",
    label: state.equationsOpen ? "Hide equations" : "Equations",
    on: !!state.equationsOpen,
    rect: R(PAD, y, BOARD_W - 2 * PAD, MIN_HIT)
  });
  y += MIN_HIT + GAP;
  if (state.equationsOpen) {
    items.push({ id: "equations", kind: "note", label: "Equations", rect: R(PAD, y, BOARD_W - 2 * PAD, 220), fontPx: MIN_TEXT });
    y += 220 + GAP;
  }
  items.push({
    id: "disclaimer",
    kind: "note",
    label: "Point-dipole magnet model",
    rect: R(PAD, y, BOARD_W - 2 * PAD, 112),
    fontPx: DISCLAIMER_PX
  });
  y += 112 + PAD;
  return { w: BOARD_W, h: y, items, minText: MIN_TEXT, minHit: MIN_HIT, cols: 1, labelPx: MIN_TEXT };
}

export function measureLabelWidth(text, px = MIN_TEXT) {
  let units = 0;
  for (const ch of String(text || "")) {
    units += INTER_BOLD_ADV[ch] ?? Math.round(INTER_BOLD_UNITS * 0.72);
  }
  return (units * px) / INTER_BOLD_UNITS;
}

export function wrapLabelWords(text, maxW, px = MIN_TEXT) {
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

export function buttonTextWidth(rect) {
  return Math.max(0, rect.w - 2 * LABEL_PAD);
}

export function panelLabelPx(layout) {
  const buttons = layout.items.filter((it) => it.kind === "button" || it.kind === "slider");
  if (!buttons.length) return MIN_TEXT;
  for (const px of [MIN_TEXT]) {
    const ok = buttons.every((it) => {
      const label = it.kind === "slider" ? String(it.label) + " 0.00" : String(it.label || "");
      const wrapped = wrapLabelWords(label, buttonTextWidth(it.rect), px);
      const maxLines = Math.max(1, Math.floor((it.rect.h - 16) / (px + 6)));
      return wrapped.ok && wrapped.lines.length <= maxLines;
    });
    if (ok) return px;
  }
  return MIN_TEXT;
}

export function equalColumnWidths(layout) {
  const buttons = layout.items.filter((it) => it.kind === "button" && it.rect.w < (layout.w - 2 * PAD) - 1);
  if (buttons.length < 2) return true;
  const widths = buttons.map((it) => Math.round(it.rect.w * 1000) / 1000);
  return widths.every((w) => Math.abs(w - widths[0]) < 0.01);
}

export function telemetryRowFit(label, value, rowW, px = READOUT_PX) {
  const size = Math.max(MIN_TEXT, px);
  const valueMax = rowW * 0.48;
  const labelMax = rowW - valueMax - LABEL_GAP;
  const labelWrap = wrapLabelWords(label, labelMax, size);
  const valueWrap = wrapLabelWords(String(value), valueMax, size);
  return { px: size, labelPx: size, valuePx: size, labelWrap, valueWrap, fits: labelWrap.ok && valueWrap.ok };
}

export function unfitButtonLabels(layout, px = panelLabelPx(layout)) {
  const bad = [];
  for (const it of layout.items) {
    if (it.kind !== "button" && it.kind !== "slider") continue;
    const label = it.kind === "slider" ? String(it.label) + " 0.00" : String(it.label || "");
    const maxW = buttonTextWidth(it.rect);
    const wrapped = wrapLabelWords(label, maxW, px);
    if (!wrapped.ok || wrapped.lines.join(" ") !== label.trim().replace(/\s+/g, " ")) {
      bad.push({ id: it.id, label, lines: wrapped.lines });
    }
  }
  return bad;
}

export function standardHitPx(buttonCanvasPx, worldWidthM, canvasWidthPx) {
  return buttonCanvasPx * worldWidthM / canvasWidthPx * (STANDARD_PANEL_PX / STANDARD_PANEL_M);
}

export function panelPose(azimuthDeg, radius = PANEL_RADIUS, eyeY = EYE_Y) {
  const az = azimuthDeg * Math.PI / 180;
  return {
    x: Math.sin(az) * radius,
    y: PANEL_Y,
    z: -Math.cos(az) * radius
  };
}

export function hitItem(layout, px, py) {
  for (const it of layout.items) {
    if (it.kind !== "button" && it.kind !== "slider") continue;
    const r = it.rect;
    if (px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h) return it;
  }
  return null;
}

export function sliderValueAt(item, px) {
  const u = Math.max(0, Math.min(1, (px - item.rect.x) / item.rect.w));
  return item.min + (item.max - item.min) * u;
}

export function overlappingHits(layout) {
  const hits = layout.items.filter((it) => it.kind === "button" || it.kind === "slider");
  const bad = [];
  for (let i = 0; i < hits.length; i++) {
    for (let j = i + 1; j < hits.length; j++) {
      const a = hits[i].rect, b = hits[j].rect;
      if (a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y) bad.push([hits[i].id, hits[j].id]);
    }
  }
  return bad;
}

export function undersizedHits(layout) {
  return layout.items.filter((it) => (it.kind === "button" || it.kind === "slider") && (it.rect.w < MIN_HIT || it.rect.h < MIN_HIT));
}
