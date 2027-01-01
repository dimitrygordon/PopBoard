// Optics VR HUD layout. Pure, node-testable. 1024 px canvases, 56 px text, 112 px hits.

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
export const DRAW_CALL_BUDGET = 80;
export const TRIANGLE_BUDGET = 50000;
export const ALLOW_SMOOTH_YAW = false;
export const SNAP_TURN_DEG = 30;
export const EYE_Y = 1.22;
export const PANEL_RADIUS = 1.20;
export const PANEL_AZIMUTH_DEG = 34;
export const PANEL_Y = EYE_Y - 0.15;
export const BENCH_POS = Object.freeze([0, 0.42, -1.50]);
export const SUBJECT_BOX = Object.freeze({
  minX: -0.44, maxX: 0.44, minY: 0.20, maxY: 0.70, minZ: -1.65, maxZ: -1.35
});
export const BENCH_LEN = 0.88;

const R = (x, y, w, h) => ({ x, y, w, h });

function row(items, y, h = MIN_HIT, cols = items.length) {
  const inner = CON_W - 2 * PAD;
  const n = cols;
  const w = (inner - GAP * (n - 1)) / n;
  return items.map((it, i) => ({
    ...it,
    rect: R(PAD + (i % n) * (w + GAP), y + Math.floor(i / n) * (h + GAP), w, h)
  }));
}

function pushSlider(items, spec, y) {
  items.push({
    ...spec,
    kind: "slider",
    rect: R(PAD, y, CON_W - 2 * PAD, SLIDER_H)
  });
  return y + SLIDER_H + GAP;
}

export function opticsConsoleLayout(state) {
  const items = [];
  let y = PAD;
  items.push({ id: "title", kind: "title", label: "Optics Console", rect: R(PAD, y, CON_W - 2 * PAD, TITLE_H), fontPx: TITLE_PX });
  y += TITLE_H + GAP;
  const modes = [
    { id: "mode:lenses", kind: "button", label: "Convex Lens", on: state.mode === "lenses" },
    { id: "mode:mirrors", kind: "button", label: "Curved Mirror", on: state.mode === "mirrors" },
    { id: "mode:refraction", kind: "button", label: "Refraction", on: state.mode === "refraction" },
    { id: "mode:tir", kind: "button", label: "TIR", on: state.mode === "tir" },
    { id: "mode:dispersion", kind: "button", label: "Prism", on: state.mode === "dispersion" },
    { id: "mode:reflection", kind: "button", label: "Reflection", on: state.mode === "reflection" }
  ];
  items.push(...row(modes, y, MIN_HIT, 2));
  y += Math.ceil(modes.length / 2) * (MIN_HIT + GAP);

  if (state.mode === "lenses") {
    const kinds = [
      { id: "kind:converging", kind: "button", label: "Converging", on: state.kind === "converging" },
      { id: "kind:diverging", kind: "button", label: "Diverging", on: state.kind === "diverging" },
      { id: "half", kind: "button", label: "Half Lens", on: !!state.halfBlocked },
      { id: "fan", kind: "button", label: "7 Rays", on: !!state.rayFan }
    ];
    items.push(...row(kinds, y, MIN_HIT, 2));
    y += Math.ceil(kinds.length / 2) * (MIN_HIT + GAP);
  } else if (state.mode === "mirrors") {
    const kinds = [
      { id: "kind:concave", kind: "button", label: "Concave", on: state.kind === "concave" },
      { id: "kind:convex", kind: "button", label: "Convex", on: state.kind === "convex" },
      { id: "showC", kind: "button", label: "Show C", on: !!state.showC },
      { id: "fan", kind: "button", label: "7-Ray Fan", on: !!state.rayFan }
    ];
    items.push(...row(kinds, y, MIN_HIT, 2));
    y += Math.ceil(kinds.length / 2) * (MIN_HIT + GAP);
  } else {
    const mats = state.mode === "dispersion"
      ? [["glass", "Crown"], ["flint", "Flint"], ["diamond", "Diamond"], ["water", "Water"]]
      : state.mode === "tir"
        ? [["water", "Water"], ["glass", "Crown"], ["flint", "Flint"], ["diamond", "Diamond"]]
        : [["air", "Air"], ["water", "Water"], ["glass", "Crown"], ["diamond", "Diamond"]];
    const matButtons = mats.map(([id, label]) => ({
      id: "mat:" + id, kind: "button", label, on: state.mat === id || state.bottom === id
    }));
    items.push(...row(matButtons, y, MIN_HIT, 2));
    y += Math.ceil(matButtons.length / 2) * (MIN_HIT + GAP);
  }

  if (state.mode === "lenses" || state.mode === "mirrors") {
    y = pushSlider(items, { id: "slider:dObj", label: "d_o", min: 5, max: 80, value: state.dObj }, y);
    y = pushSlider(items, { id: "slider:f", label: "|f|", min: 5, max: 40, value: state.f }, y);
  } else {
    const min = state.mode === "dispersion" ? 20 : 5;
    y = pushSlider(items, { id: "slider:angle", label: "Angle", min, max: 85, value: state.angle }, y);
    items.push({ id: "eqToggle", kind: "button", label: state.equationsOpen ? "Hide equations" : "Equations", on: !!state.equationsOpen, rect: R(PAD, y, CON_W - 2 * PAD, MIN_HIT) });
    y += MIN_HIT + GAP;
  }
  const views = [
    { id: "view:0", kind: "button", label: "1 Bench", on: state.viewpoint === 0 },
    { id: "view:1", kind: "button", label: "2 Eye", on: state.viewpoint === 1 },
    { id: "view:2", kind: "button", label: "3 Top", on: state.viewpoint === 2 },
    { id: "reset", kind: "button", label: "Reset", on: false }
  ];
  items.push(...row(views, y, MIN_HIT, COLS));
  y += Math.ceil(views.length / 2) * (MIN_HIT + GAP);
  items.push({ id: "exit", kind: "button", label: "Exit VR", on: false, exit: true, rect: R(PAD, y, CON_W - 2 * PAD, MIN_HIT) });
  y += MIN_HIT + GAP;
  const h = y - GAP + PAD;
  return { w: CON_W, h, items, minText: MIN_TEXT, minHit: MIN_HIT, cols: COLS, labelPx: MIN_TEXT };
}

export function opticsBoardLayout(state) {
  const items = [];
  let y = PAD;
  items.push({ id: "title", kind: "title", label: "Optics Telemetry", rect: R(PAD, y, BOARD_W - 2 * PAD, TITLE_H), fontPx: TITLE_PX });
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
    label: "Paraxial Thin-Element Model",
    rect: R(PAD, y, BOARD_W - 2 * PAD, 112),
    fontPx: DISCLAIMER_PX
  });
  y += 112 + PAD;
  return { w: BOARD_W, h: y, items, minText: MIN_TEXT, minHit: MIN_HIT, cols: 1, labelPx: MIN_TEXT };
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
      const overlap = a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
      if (overlap) bad.push([hits[i].id, hits[j].id]);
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
      return { ok: false, lines: cur ? [...lines, cur, word] : [...lines, word], partial: true };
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
  const fits = lines.length > 0 && lines.every((line) => measureLabelWidth(line, px) <= maxW);
  return { ok: fits && joined === original, lines, partial: joined !== original };
}

export function buttonTextWidth(rect) {
  return Math.max(0, rect.w - 2 * LABEL_PAD);
}

export function panelLabelPx(layout) {
  const buttons = layout.items.filter((it) => it.kind === "button" || it.kind === "slider");
  if (!buttons.length) return MIN_TEXT;
  for (const px of [MIN_TEXT]) {
    const ok = buttons.every((it) => {
      const label = it.kind === "slider" ? String(it.label) + " 00.0" : String(it.label || "");
      const wrapped = wrapLabelWords(label, buttonTextWidth(it.rect), px);
      const maxLines = Math.max(1, Math.floor((it.rect.h - 16) / (px + 6)));
      return wrapped.ok && wrapped.lines.length <= maxLines;
    });
    if (ok) return px;
  }
  return MIN_TEXT;
}

export function equalColumnWidths(layout) {
  const buttons = layout.items.filter((it) => it.kind === "button");
  if (buttons.length < 2) return true;
  const grid = buttons.filter((it) => it.rect.w < (layout.w - 2 * PAD) - 1);
  if (!grid.length) return true;
  const widths = grid.map((it) => Math.round(it.rect.w * 1000) / 1000);
  return widths.every((w) => Math.abs(w - widths[0]) < 0.01);
}

export function telemetryRowFit(label, value, rowW, px = READOUT_PX) {
  const size = Math.max(MIN_TEXT, px);
  const valueMax = rowW * 0.48;
  const labelMax = rowW - valueMax - LABEL_GAP;
  const labelWrap = wrapLabelWords(label, labelMax, size);
  const valueWrap = wrapLabelWords(String(value), valueMax, size);
  return {
    px: size,
    labelPx: size,
    valuePx: size,
    labelWrap,
    valueWrap,
    fits: labelWrap.ok && valueWrap.ok,
    lines: Math.max(labelWrap.lines.length, valueWrap.lines.length)
  };
}

export function unfitButtonLabels(layout, px = panelLabelPx(layout)) {
  const bad = [];
  for (const it of layout.items) {
    if (it.kind !== "button" && it.kind !== "slider") continue;
    const label = it.kind === "slider" ? String(it.label) + " 00.0" : String(it.label || "");
    const maxW = buttonTextWidth(it.rect);
    const wrapped = wrapLabelWords(label, maxW, px);
    const maxLines = Math.max(1, Math.floor((it.rect.h - 16) / (px + 6)));
    const words = label.trim().split(/\s+/).filter(Boolean);
    const drawn = wrapped.lines.join(" ").split(/\s+/).filter(Boolean);
    if (!wrapped.ok || wrapped.lines.length > maxLines || drawn.join(" ") !== words.join(" ")) {
      bad.push({ id: it.id, label, maxW, px, lines: wrapped.lines });
    }
  }
  return bad;
}

export function fittedPanelLines(layout, extras = {}) {
  const lines = [];
  const panelPad = PAD;
  const innerRight = layout.w - panelPad;
  for (const it of layout.items) {
    const r = it.rect;
    const leftOk = r.x >= panelPad;
    const rightOk = r.x + r.w <= innerRight + 0.01;
    if (it.kind === "title") {
      const wrapped = wrapLabelWords(it.label, r.w, it.fontPx || TITLE_PX);
      wrapped.lines.forEach((text) => lines.push({
        id: it.id, text, px: it.fontPx || TITLE_PX, maxW: r.w,
        width: measureLabelWidth(text, it.fontPx || TITLE_PX),
        fits: leftOk && rightOk && measureLabelWidth(text, it.fontPx || TITLE_PX) <= r.w
      }));
    } else if (it.kind === "button") {
      const px = panelLabelPx(layout);
      const wrapped = wrapLabelWords(it.label, buttonTextWidth(r), px);
      wrapped.lines.forEach((text) => lines.push({
        id: it.id, text, px, maxW: buttonTextWidth(r),
        width: measureLabelWidth(text, px),
        fits: leftOk && rightOk && measureLabelWidth(text, px) <= buttonTextWidth(r)
      }));
    } else if (it.kind === "slider") {
      const px = panelLabelPx(layout);
      const text = String(it.label) + " " + Number(it.value).toFixed(1);
      const wrapped = wrapLabelWords(text, r.w - 2 * LABEL_PAD, px);
      wrapped.lines.forEach((line) => lines.push({
        id: it.id, text: line, px, maxW: r.w - 2 * LABEL_PAD,
        width: measureLabelWidth(line, px),
        fits: leftOk && rightOk && measureLabelWidth(line, px) <= r.w - 2 * LABEL_PAD
      }));
    } else if (it.kind === "readout") {
      const px = Math.max(MIN_TEXT, it.fontPx || READOUT_PX);
      for (const row of extras.rows || []) {
        const fit = telemetryRowFit(row.label, row.value, r.w, px);
        for (const text of fit.labelWrap.lines) {
          lines.push({
            id: "readout-label", text, px, maxW: r.w,
            width: measureLabelWidth(text, px),
            fits: leftOk && rightOk && fit.labelPx === fit.valuePx && px >= MIN_TEXT && measureLabelWidth(text, px) <= r.w
          });
        }
        for (const text of fit.valueWrap.lines) {
          lines.push({
            id: "readout-value", text, px, maxW: r.w * 0.48,
            width: measureLabelWidth(text, px),
            fits: leftOk && rightOk && fit.labelPx === fit.valuePx && px >= MIN_TEXT && measureLabelWidth(text, px) <= r.w * 0.48
          });
        }
      }
    } else if (it.kind === "note") {
      const px = Math.max(MIN_TEXT, it.fontPx || DISCLAIMER_PX);
      const raw = extras[it.id] || [it.label];
      for (const line of raw) {
        const wrapped = wrapLabelWords(line, r.w, px);
        wrapped.lines.forEach((text) => lines.push({
          id: it.id, text, px, maxW: r.w,
          width: measureLabelWidth(text, px),
          fits: leftOk && rightOk && wrapped.ok && measureLabelWidth(text, px) <= r.w
        }));
      }
    }
  }
  return lines;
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
