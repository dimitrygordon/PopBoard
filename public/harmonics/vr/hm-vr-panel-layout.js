// Harmonics VR HUD layout. Pure, node-testable.

export const CON_W = 1560;
export const CON_H = 1664;
export const BOARD_W = 1100;
export const BOARD_H = 1280;
export const STANDARD_PANEL_PX = 1024;
export const STANDARD_PANEL_M = 0.80;
export const PREVIEW_FOV = 70;
export const PREVIEW_CAMERA_Z = 1.20;
export const MIN_TEXT = 103;
export const MIN_HIT = 112;
export const TITLE_PX = 103;
export const READOUT_PX = 86;
export const DISCLAIMER_PX = 86;
export const BOARD_TEXT = 86;
export const BOARD_TITLE_PX = 86;
export const PAD = 28;
export const GAP = 16;
export const COLS = 2;
export const DRAW_CALL_BUDGET = 80;
export const TRIANGLE_BUDGET = 50000;
export const ALLOW_SMOOTH_YAW = false;
export const SNAP_TURN_DEG = 30;
export const EYE_Y = 1.22;
export const PANEL_RADIUS = 1.20;
export const PANEL_AZIMUTH_DEG = 34;
export const PANEL_Y = EYE_Y - 0.15;
export const BENCH_POS = Object.freeze([0, 1.02, -1.30]);
export const SUBJECT_BOX = Object.freeze({
  minX: -0.37, maxX: 0.37, minY: 0.82, maxY: 1.30, minZ: -1.41, maxZ: -1.19
});
export const BENCH_SIZE = Object.freeze([0.74, 0.05, 0.22]);
export const PANEL_WORLD_W = CON_W * STANDARD_PANEL_M / STANDARD_PANEL_PX;
export const PANEL_WORLD_H = CON_H * STANDARD_PANEL_M / STANDARD_PANEL_PX;
export const BOARD_WORLD_W = BOARD_W * STANDARD_PANEL_M / STANDARD_PANEL_PX;
export const BOARD_WORLD_H = BOARD_H * STANDARD_PANEL_M / STANDARD_PANEL_PX;
export const LABEL_PAD = 20;
export const LABEL_GAP = 24;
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

function grid(items, y, cols = COLS, h = MIN_HIT) {
  const inner = CON_W - 2 * PAD;
  const w = (inner - GAP * (cols - 1)) / cols;
  return items.map((it, i) => ({
    ...it,
    rect: R(PAD + (i % cols) * (w + GAP), y + Math.floor(i / cols) * (h + GAP), w, h)
  }));
}

function gridRows(count, cols = COLS) {
  return Math.ceil(count / cols);
}

function consoleButtons(state) {
  const buttons = [
    { id: "audio", kind: "button", label: state.audioMuted ? "MUTED" : "AUDIO ON", on: !state.audioMuted },
    { id: "mode:string", kind: "button", label: "String Lab", on: state.mode === "string" },
    { id: "mode:air", kind: "button", label: "Air Column", on: state.mode === "air" },
    { id: "mode:timbre", kind: "button", label: "Fourier", on: state.mode === "timbre" },
    { id: "play", kind: "button", label: state.playing ? "Pause" : "Play", on: !!state.playing },
    { id: "pluck", kind: "button", label: "Pluck", on: false },
    { id: "eqToggle", kind: "button", label: "Equations", on: !!state.equationsOpen }
  ];
  if (state.mode === "string") {
    buttons.push(...[1, 2, 3, 4, 5, 6].map((n) => ({ id: "n:" + n, kind: "button", label: "n=" + n, on: state.n === n })));
    buttons.push(
      { id: "travel", kind: "button", label: "Traveling", on: !!state.showTraveling },
      { id: "snap", kind: "button", label: "Snap f_n", on: false },
      { id: "nodes", kind: "button", label: "Node Rings", on: !!state.showNodes }
    );
  } else if (state.mode === "air") {
    const closed = state.airType === "openclosed";
    buttons.push(...(closed ? [1, 3, 5, 7] : [1, 2, 3, 4, 5, 6]).map((h) => ({
      id: "airn:" + h,
      kind: "button",
      label: "n=" + h,
      on: (closed ? 2 * state.airMode - 1 : state.airMode) === h
    })));
    buttons.push(
      { id: "airType", kind: "button", label: closed ? "Open-Closed" : "Open-Open", on: closed },
      { id: "airView", kind: "button", label: state.airView === "disp" ? "Displacement" : state.airView === "press" ? "Pressure" : "Both views", on: true }
    );
  } else {
    buttons.push(
      { id: "preset:pure", kind: "button", label: "Pure", on: false },
      { id: "preset:string", kind: "button", label: "String", on: false },
      { id: "preset:clarinet", kind: "button", label: "Clarinet", on: false },
      { id: "preset:bright", kind: "button", label: "Bright", on: false }
    );
    buttons.push(...[1, 2, 3, 4, 5, 6].map((k) => ({
      id: "A:" + k, kind: "slider", label: "A" + k, min: 0, max: 1, value: state.harmonics[k - 1]
    })));
  }
  buttons.push(
    { id: "view:0", kind: "button", label: "1 Bench", on: state.viewpoint === 0 },
    { id: "view:1", kind: "button", label: "2 Close", on: state.viewpoint === 1 },
    { id: "view:2", kind: "button", label: "3 End-On", on: state.viewpoint === 2 },
    { id: "reset", kind: "button", label: "Reset", on: false, danger: true }
  );
  if (buttons.length % 2 === 1) {
    buttons.push({ id: "recenter", kind: "button", label: "Recenter", on: false });
  }
  return buttons;
}

export function harmonicsConsoleLayout(state) {
  const items = [];
  items.push({ id: "title", kind: "title", label: "Harmonics", rect: R(PAD, 36, CON_W - 2 * PAD, 108), fontPx: TITLE_PX });
  const buttons = consoleButtons(state);
  items.push(...grid(buttons, 156));
  const exitY = 156 + Math.ceil(buttons.length / COLS) * (MIN_HIT + GAP);
  items.push({ id: "exit", kind: "button", label: "Exit VR", on: false, exit: true, rect: R(PAD, exitY, CON_W - 2 * PAD, MIN_HIT) });
  const h = exitY + MIN_HIT + PAD;
  return { w: CON_W, h, items, minText: MIN_TEXT, minHit: MIN_HIT, cols: COLS };
}

export function harmonicsBoardLayout(state) {
  const items = [];
  items.push({ id: "title", kind: "title", label: "Harmonics Telemetry", rect: R(PAD, 32, BOARD_W - 2 * PAD, 96), fontPx: BOARD_TITLE_PX });
  items.push({ id: "readout", kind: "readout", label: "Live", rect: R(PAD, 132, BOARD_W - 2 * PAD, 360), fontPx: READOUT_PX });
  items.push({
    id: "eqToggle",
    kind: "button",
    label: "Equations",
    on: !!state.equationsOpen,
    rect: R(PAD, 516, BOARD_W - 2 * PAD, MIN_HIT)
  });
  let y = 516 + MIN_HIT + GAP;
  if (state.equationsOpen) {
    items.push({ id: "equations", kind: "note", label: "Equations", rect: R(PAD, y, BOARD_W - 2 * PAD, 280), fontPx: BOARD_TEXT });
    y += 280 + GAP;
  }
  items.push({
    id: "disclaimer",
    kind: "note",
    label: "Slow-motion visual: motion slowed to 0.9 Hz",
    rect: R(PAD, y, BOARD_W - 2 * PAD, 300),
    fontPx: DISCLAIMER_PX
  });
  const h = y + 300 + PAD;
  return { w: BOARD_W, h, items, minText: BOARD_TEXT, minHit: MIN_HIT };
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
  const floor = layout.minText || MIN_TEXT;
  if (!buttons.length) return floor;
  for (const px of [floor]) {
    const ok = buttons.every((it) => {
      const wrapped = wrapLabelWords(it.label, buttonTextWidth(it.rect), px);
      const maxLines = Math.max(1, Math.floor((it.rect.h - 16) / (px + 6)));
      return wrapped.ok && wrapped.lines.length <= maxLines;
    });
    if (ok) return px;
  }
  return floor;
}

export function equalColumnWidths(layout) {
  const buttons = layout.items.filter((it) => (it.kind === "button" || it.kind === "slider") && !it.exit);
  if (buttons.length < 2) return true;
  const widths = buttons.map((it) => Math.round(it.rect.w * 1000) / 1000);
  return widths.every((w) => Math.abs(w - widths[0]) < 0.01);
}

export function telemetryRowFit(label, value, rowW, px = READOUT_PX) {
  const size = Math.max(BOARD_TEXT, px);
  const valueMax = rowW * 0.48;
  const labelMax = rowW - valueMax - LABEL_GAP;
  const labelWrap = wrapLabelWords(label, labelMax, size);
  const valueWrap = wrapLabelWords(String(value), valueMax, size);
  return { px: size, labelPx: size, valuePx: size, labelWrap, valueWrap, fits: labelWrap.ok && valueWrap.ok };
}

export function unfitButtonLabels(layout, px = panelLabelPx(layout)) {
  return layout.items.filter((it) => {
    if (it.kind !== "button" && it.kind !== "slider") return false;
    const wrapped = wrapLabelWords(it.label, buttonTextWidth(it.rect), px);
    return !wrapped.ok || wrapped.lines.join(" ") !== String(it.label).trim().replace(/\s+/g, " ");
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
