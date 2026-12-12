// Ripple Tank VR console and readout board layout (pure, node-testable). Airy cockpit HUD: 1024 px canvases,
// 56 px minimum text, 112 to 128 px hit targets, 24 px gaps, short labels, measured wrapping that never
// splits a number from its unit or drops a closing bracket. Painting is in rv-panel.js.
import { F_MIN, F_MAX, SLIT_A, SLIT_D, NODAL_NOTE, GOALS, analyze } from "../rt-model.js";
import { readoutLines, f1 } from "../rt-sim.js?v=20261212b";
import * as C from "./rv-core.js?v=20261212b";

export const CON_W = 1024, CON_H = 1024, BOARD_W = 1024, BOARD_H = 640;
export const PAD = 56, GAP = 24, MIN_HIT = 112, HIT = 128, MIN_TEXT = 56, RADIUS = 28;
export const FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
export const PAGES = [["scenes", "Scenes"], ["tools", "Tools"], ["dials", "Dials"], ["view", "View"]];

/** Rough width for node tests (bold sans is about 0.58 em a character); the browser passes ctx.measureText. */
export const approxMeasure = (t, px) => [...t].length * px * 0.58;
/**
 * Glue a number to its unit or lambda and keep a bracketed group whole, so wrapping never splits
 * "2.0 \u03bb", "6.0 cm", "8 Hz" or "[ ... ]".
 */
export function glue(text) {
  return String(text)
    .replace(/(\d)\s+(cm|Hz|mm|\u03bb|cm\/s)(?=$|[\s:,.)])/g, "$1\u00a0$2")
    .replace(/(\d)\s+(dark|bright|still)\s+(lines?)\b/g, "$1\u00a0$2\u00a0$3")
    .replace(/\s*=\s*/g, "\u00a0=\u00a0")
    .replace(/\[([^\]]*)\]/g, (m) => m.replace(/ /g, "\u00a0"));
}
/** Word wrap by measured width; words (and glued groups) are never cut. A single word wider than maxW gets its own line. */
export function wrap(text, maxW, px, measure = approxMeasure) {
  const words = glue(text).split(" ").filter(Boolean), lines = [];
  let cur = "";
  for (const w of words) {
    const t = cur ? cur + " " + w : w;
    if (!cur || measure(t, px) <= maxW) cur = t; else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  return lines.length ? lines : [""];
}

const R = (x, y, w, h) => ({ x, y, w, h });
/** Value text for a dial. */
export const DIALS = {
  f: { label: "Frequency", min: F_MIN, max: F_MAX, step: 0.5, fmt: (v) => f1(v) + "\u00a0Hz" },
  a: { label: "Slit width", min: SLIT_A.min, max: SLIT_A.max, step: 0.5, fmt: (v) => f1(v) + "\u00a0cm" },
  d: { label: "Slit spacing", min: SLIT_D.min, max: SLIT_D.max, step: 0.5, fmt: (v) => f1(v) + "\u00a0cm" }
};
/** The dials shown for a config: frequency always; slit width with any wall; spacing with two slits (as the desktop). */
export const dialKeys = (st) => ["f", ...(st.barrier !== "none" ? ["a"] : []), ...(st.barrier === "two" ? ["d"] : [])];

/**
 * Console layout. ui = { mode, sceneId, tool, guess } from the desktop page, view = headset view flags.
 * Returns { w, h, items }; item = { id, kind, rect, label, on, disabled, ... }.
 */
export function consoleLayout(st, ui, view, opts = {}) {
  const items = [], W = CON_W, inner = W - 2 * PAD, measure = opts.measure || approxMeasure;
  const it = (o) => { items.push(o); return o; };
  let y = 24;
  it({ id: "grip", kind: "grip", rect: R(PAD, y, 128, MIN_HIT), label: "" });
  it({ id: "title", kind: "title", rect: R(PAD + 152, y, inner - 152 - 296, MIN_HIT), label: "Ripple Tank" });
  it({ id: "exit", kind: "button", rect: R(W - PAD - 272, y, 272, MIN_HIT), label: "Exit VR" });
  y += MIN_HIT + 16;
  // tab widths follow the measured labels, with the spare width shared out, so "Scenes" gets room to breathe
  const tws = PAGES.map(([, label]) => measure(label, MIN_TEXT) + 48), spare = Math.max(0, inner - 3 * 16 - tws.reduce((a, b) => a + b, 0)) / 4;
  let tx = PAD;
  PAGES.forEach(([id, label], i) => { const w = tws[i] + spare; it({ id: "page:" + id, kind: "tab", rect: R(tx, y, w, MIN_HIT), label, on: view.page === id }); tx += w + 16; });
  y += MIN_HIT + GAP;
  const top = y, row = (n) => top + n * (MIN_HIT + GAP);
  const cols = (n, r, list) => { const cw = (inner - (n - 1) * GAP) / n; list.forEach((o, i) => it({ ...o, rect: R(PAD + i * (cw + GAP), row(r), cw, MIN_HIT) })); };
  const a = analyze(st);
  if (view.page === "scenes") {
    cols(2, 0, [{ id: "mode:guided", kind: "chip", label: "Guided", on: ui.mode === "guided" }, { id: "mode:sandbox", kind: "chip", label: "Sandbox", on: ui.mode === "sandbox" }]);
    cols(3, 1, [["two", "Dippers"], ["one", "1 slit"], ["double", "2 slits"]].map(([id, label]) => ({ id: "scene:" + id, kind: "chip", label, on: ui.mode === "guided" && ui.sceneId === id })));
    if (a.kind === "two-source") {
      it({ id: "predictLabel", kind: "note", rect: R(PAD, row(2), 220, MIN_HIT), label: "Guess", align: "left" });
      const cw = (inner - 220 - 3 * 16) / 3;
      [["more", "More"], ["fewer", "Fewer"], ["same", "Same"]].forEach(([id, label], i) => it({ id: "predict:" + id, kind: "chip", rect: R(PAD + 220 + 16 + i * (cw + 16), row(2), cw, MIN_HIT), label, on: ui.guess === id }));
      it({ id: "takeaway", kind: "note", rect: R(PAD, row(3), inner, MIN_HIT), label: "Then change one thing" });
    } else it({ id: "takeaway", kind: "note", rect: R(PAD, row(2), inner, 2 * MIN_HIT + GAP), label: C.TAKEAWAY[a.kind] }); // last row: room to wrap
  } else if (view.page === "tools") {
    const sb = ui.mode === "sandbox";
    cols(3, 0, [["source", "Dipper"], ["splash", "Splash"], ["block", "Block"]].map(([id, label]) => ({ id: "tool:" + id, kind: "chip", label, on: sb ? ui.tool === id : id === "splash" })));
    cols(2, 1, [{ id: "line", kind: "chip", label: "Straight bar", on: st.line }, { id: "clear", kind: "button", label: "Clear tank" }]);
    cols(3, 2, [["none", "No wall"], ["one", "1 slit"], ["two", "2 slits"]].map(([id, label]) => ({ id: "barrier:" + id, kind: "chip", label, on: st.barrier === id })));
    it({ id: "toolNote", kind: "note", rect: R(PAD, row(3), inner, MIN_HIT), label: sb ? "Trigger the water to use it" : "Guided: trigger splashes" });
  } else if (view.page === "dials") {
    const ROW = 64 + 8 + MIN_HIT + 16;
    dialKeys(st).forEach((k, i) => {
      const D = DIALS[k], y0 = top + i * ROW;
      it({ id: "label:" + k, kind: "label", rect: R(PAD, y0, inner, 64), label: D.label, value: D.fmt(st[k]) });
      it({ id: "minus:" + k, kind: "step", rect: R(PAD, y0 + 72, MIN_HIT, MIN_HIT), label: "\u2212", key: k, dir: -1, disabled: st[k] <= D.min });
      it({ id: "slider:" + k, kind: "slider", rect: R(PAD + MIN_HIT + 16, y0 + 72, inner - 2 * (MIN_HIT + 16), MIN_HIT), key: k, frac: (st[k] - D.min) / (D.max - D.min), label: "" });
      it({ id: "plus:" + k, kind: "step", rect: R(W - PAD - MIN_HIT, y0 + 72, MIN_HIT, MIN_HIT), label: "+", key: k, dir: 1, disabled: st[k] >= D.max });
    });
    // the space under the dials: the live wavelength, and a hint for the slit dials when there is no wall
    const keys = dialKeys(st), y1 = top + keys.length * ROW + 8, fy0 = CON_H - 24 - MIN_HIT - GAP;
    if (fy0 - y1 >= MIN_HIT) it({ id: "lambda", kind: "info", rect: R(PAD, y1, inner, MIN_HIT), label: "\u03bb = " + f1(a.lambda) + " cm", sub: "v = 24 cm/s" });
    if (keys.length === 1 && fy0 - (y1 + MIN_HIT + GAP) >= MIN_HIT) it({ id: "dialHint", kind: "note", rect: R(PAD, y1 + MIN_HIT + GAP, inner, MIN_HIT), label: "Add a wall for slit dials" });
  } else if (view.page === "view") {
    // toggles: an "on" toggle is dark with a thick brass border and a check, so the coral and gold dots stay readable
    const list = [
      { id: "ov:nodal", label: "Nodal", on: st.nodal, swatch: C.CORAL },
      { id: "ov:anti", label: "Antinodal", on: !!view.anti, swatch: C.GOLD },
      { id: "ov:math", label: "Show math", on: !!view.math },
      { id: "sharpen", label: "Sharpen " + (view.sharpen === 0 ? "off" : view.sharpen === 1 ? "1" : "0.5"), on: view.sharpen > 0 },
      { id: "slow", label: "Slow", on: st.slow },
      { id: "gentle", label: "Gentle", on: !!view.gentle }
    ];
    for (let r = 0; r < 3; r++) cols(2, r, list.slice(r * 2, r * 2 + 2).map((o) => ({ ...o, kind: "chip", toggle: true })));
    const cw = (inner - GAP) / 2, sw = (cw - 8) / 2, y3 = row(3);
    it({ id: "cork", kind: "chip", toggle: true, rect: R(PAD, y3, cw, MIN_HIT), label: "Cork", on: !!view.cork });
    // tank size: one segmented control, two halves
    it({ id: "tank:1.5", kind: "chip", seg: "first", rect: R(PAD + cw + GAP, y3, sw, MIN_HIT), label: "1.5x", on: !view.tankTrue });
    it({ id: "tank:1.0", kind: "chip", seg: "last", rect: R(PAD + cw + GAP + sw + 8, y3, sw, MIN_HIT), label: "1.0x", on: !!view.tankTrue });
  }
  const fy = CON_H - 24 - MIN_HIT;
  it({ id: "play", kind: "button", rect: R(PAD, fy, 240, MIN_HIT), label: view.paused ? "Start" : "Pause", on: !view.paused });
  it({ id: "about", kind: "button", rect: R(PAD + 256, fy, 224, MIN_HIT), label: "About" });
  it({ id: "tlabel", kind: "note", rect: R(PAD + 496, fy, inner - 496 - 2 * MIN_HIT - 32, MIN_HIT), label: "Table" });
  it({ id: "tdown", kind: "button", rect: R(W - PAD - 2 * MIN_HIT - 16, fy, MIN_HIT, MIN_HIT), label: "\u25BC", disabled: view.tableOffset <= -C.TABLE_MAX + 1e-9 });
  it({ id: "tup", kind: "button", rect: R(W - PAD - MIN_HIT, fy, MIN_HIT, MIN_HIT), label: "\u25B2", disabled: view.tableOffset >= C.TABLE_MAX - 1e-9 });
  // every label is measured once here so the painter never has to shrink or cut it
  for (const o of items) if (o.label && o.kind !== "title") o.lines = wrap(o.label, o.rect.w - 32, MIN_TEXT, measure);
  return { w: W, h: CON_H, items };
}
export const PRESSABLE = (it) => !(it.kind === "label" || it.kind === "title" || it.kind === "note" || it.disabled);
/** Topmost pressable item under a canvas pixel. */
export function consoleHit(layout, px, py) {
  for (let i = layout.items.length - 1; i >= 0; i--) {
    const it = layout.items[i], r = it.rect;
    if (!PRESSABLE(it)) continue;
    if (px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h) return it;
  }
  return null;
}
/** Slider value for a pixel x inside a slider rect, snapped to the desktop 0.5 step. */
export function sliderValueAt(it, px) {
  const D = DIALS[it.key], f = Math.min(1, Math.max(0, (px - it.rect.x - MIN_HIT / 2) / (it.rect.w - MIN_HIT)));
  return C.snapHalf(D.min + f * (D.max - D.min), D.min, D.max);
}

// ---------- readout board ----------
export const BOARD_LINES = 7;
export const BOARD_TITLE_Y = 16, BOARD_TOP = BOARD_TITLE_Y + MIN_HIT + 20, BOARD_BOTTOM = BOARD_H - 16;
export const rowHeight = (r) => (r.size >= 90 ? 112 : 62);
/**
 * Board pages: [{ title, rows: [{ text, size, tone }] }]. Page 0 is the live readout (big lambda, the desktop
 * readout lines, takeaway, medals), then Overlays, Model and Comfort pages. Lines are pre-wrapped by width.
 */
export function boardPages(st, ui, view, opts = {}) {
  const measure = opts.measure || approxMeasure, inner = BOARD_W - 2 * PAD, pages = [];
  const rd = readoutLines(st), a = rd.analysis;
  const lines = (text, size = MIN_TEXT, tone = "text") => wrap(text, inner, size, measure).map((t) => ({ text: t, size, tone }));
  const main = [{ text: glue(rd.lambda), size: 96, tone: "big" }];
  for (const l of rd.lines) main.push(...lines(l, MIN_TEXT, "value"));
  if (opts.toast) main.push(...lines(opts.toast, MIN_TEXT, "alert"));
  else if (view.paused) main.push(...lines("Paused. Press Start on the console.", MIN_TEXT, "alert"));
  else main.push(...lines(C.TAKEAWAY[a.kind], MIN_TEXT, "dim"));
  main.push({ text: "Challenges", size: MIN_TEXT, tone: "medals" });
  pushPaged(pages, "Readout", main);
  const ov = [];
  if (st.nodal) ov.push(...lines(NODAL_NOTE, MIN_TEXT, "coral"));
  if (view.anti) ov.push(...lines(C.antinodalGate(st) ? C.ANTI_NOTE : "Gold needs two dippers or two slits.", MIN_TEXT, "gold"));
  if (view.math) {
    const F = C.theoryFoci(st, opts.H || 28);
    ov.push(...lines(F ? C.MATH_NOTE : a.kind === "two-slit" ? "Math lines need slits no wider than 1\u00a0\u03bb." : "Math lines need two dippers or two slits.", MIN_TEXT, "text"));
  }
  if (!ov.length) ov.push(...lines("Overlays are off. Turn them on in View.", MIN_TEXT, "dim"));
  pushPaged(pages, "Overlays", ov);
  pushPaged(pages, "Model", [...lines(C.CORK_PLACARD), ...lines(C.HEIGHT_NOTE, MIN_TEXT, "dim")]);
  pushPaged(pages, "Comfort", [...lines(C.SHEET_NOTE), ...lines(C.SAFETY_NOTE, MIN_TEXT, "dim")]);
  return pages;
}
/** Split rows into pages by height (the 96 px wavelength row is taller); a title gets "1/2" only when it spills. */
function pushPaged(pages, title, rows) {
  const chunks = [[]]; let h = 0;
  for (const r of rows) { if (h + rowHeight(r) > BOARD_BOTTOM - BOARD_TOP && chunks[chunks.length - 1].length) { chunks.push([]); h = 0; } chunks[chunks.length - 1].push(r); h += rowHeight(r); }
  chunks.forEach((c, i) => pages.push({ title: chunks.length > 1 ? title + " " + (i + 1) + "/" + chunks.length : title, rows: c }));
}
export const boardMoreRect = () => R(BOARD_W - PAD - 220, BOARD_TITLE_Y, 220, MIN_HIT);
export const medalTiers = () => GOALS.map((g) => g.tier);
