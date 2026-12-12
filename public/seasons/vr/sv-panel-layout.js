// Seasons & Eclipses VR: pure console and board layout. Rectangles in canvas pixels, hit testing, text wrapping.
// No DOM: text width comes from a measure(text, px, weight) function (ctx.measureText in the browser).
import * as P from "../../seasons-physics.js";
import { CONTROLS, chips, FMT } from "./sv-core.js?v=20261212d";
/** Console value text: the desktop format, minus the "solar time" suffix the slider label already says. */
export const VALUE = { ...FMT, hour: (v) => P.fmtClock(v) };

export const MIN_TEXT = 56, MIN_HIT = 112, PAD = 32, GAP = 20, RADIUS = 22;
export const CON_W = 1024, CON_H = 1152, BOARD_W = 768, BOARD_H = 576;
/** Console grid: content starts under the title and page tabs; the footer row (Play, Eye level, Table) starts at FOOT_Y. */
export const CONTENT_TOP = 24 + MIN_HIT + GAP + MIN_HIT + 24, FOOT_Y = CON_H - 24 - MIN_HIT, CONTENT_BOTTOM = FOOT_Y - 24;
export const DIAG_W = CON_W - 2 * PAD, DIAG_H = CONTENT_BOTTOM - CONTENT_TOP;
/** Board grid (768 x 576): header row, one takeaway line, then readout rows. */
export const BOARD_HEAD = 16, BOARD_TAKE_Y = BOARD_HEAD + MIN_HIT + 12, BOARD_ROWS_Y = BOARD_TAKE_Y + 64 + 24, BOARD_ROWS_H = BOARD_H - BOARD_ROWS_Y - 16;
export const FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
export const PAGES = [["modes", "Modes"], ["sliders", "Sliders"], ["presets", "Presets"], ["graph", "Graph"]];
export const SLIDERS_PER_PAGE = 3, BOARD_ROWS = 3, SLIDER_ROW = 64 + MIN_HIT + 16;
/** Short cockpit takeaways (one line each, 7 words or fewer). */
export const TAKEAWAY = {
  seasons: "Seasons come from tilt.", sunlight: "Low Sun spreads light.", daylight: "Latitude sets day length.",
  eclipses: "Eclipses need a lineup.", nodes: "Tilt makes eclipses rare.", precession: "The axis circles slowly.",
  sky: "Pole height = latitude.", sandbox: "One model, every view."
}

/** Approximate bold system-ui width, for tests and as a fallback when no canvas is around. */
export function approxMeasure(text, px) { let w = 0; for (const ch of String(text)) w += /[mwMW@]/.test(ch) ? 0.86 : /[A-Z0-9]/.test(ch) ? 0.66 : /[il.,:;'| ]/.test(ch) ? 0.3 : 0.53; return w * px; }

/** Greedy word wrap by measured width. Never splits inside a word; a single word wider than maxW gets its own line. */
export function wrap(text, maxW, px, measure = approxMeasure) {
  const words = String(text).split(/\s+/).filter(Boolean), lines = [];
  let cur = "";
  for (const w of words) {
    const t = cur ? cur + " " + w : w;
    if (!cur || measure(t, px) <= maxW) cur = t; else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  return lines.length ? lines : [""];
}

const R = (x, y, w, h) => ({ x, y, w, h });
/** Console layout for a view state { mode, page, sliderPage }. Returns { h, items }, items = { id, kind, rect, label, ... }. */
export function consoleLayout(st, view, opts = {}) {
  const items = [], W = CON_W, inner = W - 2 * PAD;
  const it = (o) => { items.push(o); return o; };
  let y = 24;
  it({ id: "grip", kind: "grip", rect: R(PAD, y, 128, MIN_HIT), label: "" });
  it({ id: "title", kind: "title", rect: R(PAD + 148, y, inner - 148 - 260, MIN_HIT), label: P.MODE_LABELS[st.mode] });
  it({ id: "exit", kind: "button", rect: R(W - PAD - 240, y, 240, MIN_HIT), label: "Exit VR" });
  y += MIN_HIT + GAP;
  const PW = [210, 245, 255, 214]; let px = PAD; // widths follow the label lengths so every word fits at 56 px
  PAGES.forEach(([id, label], i) => { it({ id: "page:" + id, kind: "tab", rect: R(px, y, PW[i], MIN_HIT), label, on: view.page === id }); px += PW[i] + 12; });
  y += MIN_HIT + 24;
  const top = y, bottom = CONTENT_BOTTOM;
  if (view.page === "modes") {
    const cw = (inner - GAP) / 2;
    P.MODES.forEach((m, i) => it({ id: "mode:" + m, kind: "chip", rect: R(PAD + (i % 2) * (cw + GAP), top + Math.floor(i / 2) * (MIN_HIT + GAP), cw, MIN_HIT), label: P.MODE_LABELS[m], on: st.mode === m }));
  } else if (view.page === "sliders") {
    const keys = CONTROLS[st.mode], pages = Math.ceil(keys.length / SLIDERS_PER_PAGE), sp = Math.min(view.sliderPage || 0, pages - 1);
    keys.slice(sp * SLIDERS_PER_PAGE, sp * SLIDERS_PER_PAGE + SLIDERS_PER_PAGE).forEach((k, i) => {
      const y0 = top + i * SLIDER_ROW, s = P.SLIDERS[k];
      it({ id: "label:" + k, kind: "label", rect: R(PAD, y0, inner, 64), label: s.label, value: VALUE[k](st[k]) });
      it({ id: "minus:" + k, kind: "step", rect: R(PAD, y0 + 64, MIN_HIT, MIN_HIT), label: "\u2212", key: k, dir: -1 });
      it({ id: "slider:" + k, kind: "slider", rect: R(PAD + MIN_HIT + 16, y0 + 64, inner - 2 * (MIN_HIT + 16), MIN_HIT), key: k, frac: (st[k] - s.min) / (s.max - s.min), label: "" });
      it({ id: "plus:" + k, kind: "step", rect: R(W - PAD - MIN_HIT, y0 + 64, MIN_HIT, MIN_HIT), label: "+", key: k, dir: 1 });
    });
    if (pages > 1) {
      const y0 = bottom - MIN_HIT;
      it({ id: "sprev", kind: "button", rect: R(PAD, y0, 200, MIN_HIT), label: "\u25C0", disabled: sp === 0 });
      it({ id: "spage", kind: "note", rect: R(PAD + 216, y0, inner - 432, MIN_HIT), label: (sp + 1) + " of " + pages });
      it({ id: "snext", kind: "button", rect: R(W - PAD - 200, y0, 200, MIN_HIT), label: "\u25B6", disabled: sp === pages - 1 });
    }
  } else if (view.page === "presets") {
    const list = chips(st.mode, st);
    if (st.mode === "nodes") list.push({ label: opts.nodes3x === false ? "Tilt drawn 1x" : "Tilt drawn 3x", act: { exag: true }, pressed: undefined, vr: true });
    // Desktop order kept. Two chips share a row when both fit half a row at 56 px; a chip alone on its row spans it.
    const rows = presetRows(list, opts.measure || approxMeasure), cw = (inner - GAP) / 2;
    const cap = Math.floor((bottom - top + GAP) / (MIN_HIT + GAP)), paged = rows.length > cap, per = paged ? cap - 1 : cap;
    const pages = Math.ceil(rows.length / per), pp = Math.min(view.presetPage || 0, pages - 1);
    rows.slice(pp * per, pp * per + per).forEach((row, r) => row.forEach((ci, k) => {
      const c = list[ci], x = row.length === 1 ? PAD : PAD + k * (cw + GAP), w = row.length === 1 ? inner : cw;
      it({ id: "chip:" + ci, kind: "chip", rect: R(x, top + r * (MIN_HIT + GAP), w, MIN_HIT), label: c.label, on: !!c.pressed, chip: c });
    }));
    if (paged) {
      const y0 = bottom - MIN_HIT;
      it({ id: "pprev", kind: "button", rect: R(PAD, y0, 200, MIN_HIT), label: "\u25C0", disabled: pp === 0 });
      it({ id: "ppage", kind: "note", rect: R(PAD + 216, y0, inner - 432, MIN_HIT), label: (pp + 1) + " of " + pages });
      it({ id: "pnext", kind: "button", rect: R(W - PAD - 200, y0, 200, MIN_HIT), label: "\u25B6", disabled: pp === pages - 1 });
    }
  } else if (view.page === "graph") {
    it({ id: "diagram", kind: "diagram", rect: R(PAD, top, DIAG_W, DIAG_H), label: "" });
  }
  const fy = FOOT_Y;
  it({ id: "play", kind: "button", rect: R(PAD, fy, 240, MIN_HIT), label: st.playing ? "Pause" : "Play", on: st.playing });
  it({ id: "eye", kind: "button", rect: R(PAD + 256, fy, 336, MIN_HIT), label: "Eye level" });
  it({ id: "tdown", kind: "button", rect: R(W - PAD - 2 * MIN_HIT - 16, fy, MIN_HIT, MIN_HIT), label: "\u25BC" });
  it({ id: "tup", kind: "button", rect: R(W - PAD - MIN_HIT, fy, MIN_HIT, MIN_HIT), label: "\u25B2" });
  it({ id: "tlabel", kind: "note", rect: R(PAD + 608, fy, W - PAD - 2 * MIN_HIT - 32 - (PAD + 608), MIN_HIT), label: "Table" });
  return { w: W, h: CON_H, items };
}
/** Preset rows in desktop order: [i] for a chip alone on its row, [i, j] for two half-width chips. */
export function presetRows(list, measure = approxMeasure) {
  const half = (CON_W - 2 * PAD - GAP) / 2 - 24, rows = []; // 12 px side padding, as the chip text is drawn
  let open = null;
  list.forEach((c, i) => {
    if (measure(c.label, MIN_TEXT) <= half) { if (open) { open.push(i); open = null; } else { open = [i]; rows.push(open); } }
    else { open = null; rows.push([i]); }
  });
  return rows;
}
/** Topmost pressable item under a canvas pixel. */
export function consoleHit(layout, px, py) {
  for (let i = layout.items.length - 1; i >= 0; i--) {
    const it = layout.items[i], r = it.rect;
    if (it.kind === "label" || it.kind === "title" || it.kind === "note" || it.kind === "diagram" || it.disabled) continue;
    if (px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h) return it;
  }
  return null;
}
/** Slider value for a pixel x inside a slider rect, snapped to the desktop step. */
export function sliderValueAt(it, px) {
  const s = P.SLIDERS[it.key], f = P.clamp((px - it.rect.x - MIN_HIT / 2) / (it.rect.w - MIN_HIT), 0, 1);
  const v = s.min + f * (s.max - s.min);
  return P.clamp(+(s.min + Math.round((v - s.min) / s.step) * s.step).toFixed(6), s.min, s.max);
}

/** Readout board pages: rows from P.readouts (label line, then a big value that wraps by measured width), then caption pages. */
export function boardPages(st, snap, measure = approxMeasure) {
  const rows = P.readouts(st.mode, st, snap), inner = BOARD_W - 2 * PAD, pages = [];
  let cur = [];
  for (const r of rows) {
    const label = wrap(r.label, inner, MIN_TEXT, measure), value = wrap(r.text, inner, 64, measure);
    const row = { label, value, alert: /eclipse/i.test(r.label + r.text) && !/^No /.test(r.text) && (r.label === "Result" || r.label === "Eclipse now") };
    if (cur.length && (cur.length >= BOARD_ROWS || cur.reduce((h, x) => h + rowHeight(x), 0) + rowHeight(row) > BOARD_ROWS_H)) { pages.push({ kind: "rows", rows: cur }); cur = []; }
    cur.push(row);
  }
  if (cur.length) pages.push({ kind: "rows", rows: cur });
  const lines = wrap(P.CAPTIONS[st.mode], inner, MIN_TEXT, measure), per = Math.floor((BOARD_H - BOARD_TAKE_Y - 16) / 66);
  for (let i = 0; i < lines.length; i += per) pages.push({ kind: "notes", lines: lines.slice(i, i + per) });
  return pages;
}
export function rowHeight(row) { return row.label.length * 64 + row.value.length * 76 + 20; }
