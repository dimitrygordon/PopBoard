// E&M Fields VR: console and readout board as pure layout (rectangles and labels) plus hit testing, word wrap and
// paging. ev-panel.js paints these items on canvases. No DOM, so tests run in node with an approximate measure.
// Style (2LEO): airy cockpit HUD. Generous inner padding, short labels and numbers, no stacked status lines, no prose
// on the console (prose lives on the board's Note pages). 56 px minimum text, 112 px minimum hit targets.
import { PARTICLES, toSlider, STEPS } from "../emfields-physics.js";
import { MODE_SLIDERS, PARTICLES_FOR, NOTES, VR_TEXT } from "./ev-core.js";

export const PANEL = Object.freeze({ W: 1024, HMAX: 1664, PAD: 48, GAP: 16, ROW: 112, TAB: 112, SECTION: 32, FONT: 56, REPAINT_MS: 100 });
export const BOARD = Object.freeze({ W: 1024, H: 768, PAD: 48, LINE: 66, FONT: 56 });
export const COLORS = Object.freeze({ E: "#b6ff3b", B: "#19d3ff", I: "#ffc21a", F: "#ff4f7b", ink: "#e8edf3", dim: "#9aa6b4", copper: "#b87333", copperHi: "#e0a368" });
export const TABS = Object.freeze([
  { id: "field", label: "E field" }, { id: "potential", label: "Potential" }, { id: "magnetic", label: "B field" },
  { id: "cyclotron", label: "Circles" }, { id: "selector", label: "Selector" }, { id: "sandbox", label: "Sandbox" }
]);
export const MODE_TITLE = Object.freeze({ field: "E field", potential: "Potential", magnetic: "B field", cyclotron: "Circles", selector: "Selector", sandbox: "Sandbox" });
export const BOX_PAGES = Object.freeze([{ id: "parts", label: "Parts" }, { id: "fields", label: "Fields" }, { id: "launch", label: "Launch" }]);
/** Short slider labels (the value carries the unit). */
export const SLIDER_LABEL = Object.freeze({ charge: "|q|", testCharge: "q\u2080", current: "I", cycB: "B", cycV: "v", selE: "E", selB: "B", selV: "v", boxE: "E", boxB: "B", boxV: "v", slowmo: "Slow" });
export const SLIDER_ROLE = Object.freeze({ charge: "ink", testCharge: "ink", current: "I", cycB: "B", cycV: "I", selE: "E", selB: "B", selV: "I", boxE: "E", boxB: "B", boxV: "I", slowmo: "ink" });
export const PART_SHORT = Object.freeze({ proton: "Proton", alpha: "Alpha", electron: "Electron" });

/** Greedy word wrap with a measure function (ctx.measureText(s).width in the browser). Over-long words are split. */
export function wrapLines(measure, text, maxW) {
  const words = String(text).split(/\s+/).filter(Boolean), lines = [];
  let cur = "";
  for (let w of words) {
    while (measure(w) > maxW && w.length > 1) { let k = w.length - 1; while (k > 1 && measure(w.slice(0, k)) > maxW) k--; if (cur) { lines.push(cur); cur = ""; } lines.push(w.slice(0, k)); w = w.slice(k); }
    const next = cur ? cur + " " + w : w;
    if (!cur || measure(next) <= maxW) cur = next; else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  return lines;
}
/** Node fallback measure: 0.62 em per character at 56 px bold. */
export const roughMeasure = (s) => String(s).length * 56 * 0.62;
const box = (x, y, w, h) => ({ x, y, w, h });

/** v: { tab, page, st, core-like getters (sel, selWire, sliderStep, sliderFmt, sliderGet, disabled, toggleOn), view: { rules, rhr, wrong, height } } */
export function layoutConsole(v, measure = roughMeasure) {
  const { W, PAD, GAP, ROW, TAB } = PANEL, inner = W - 2 * PAD, items = [];
  const push = (it) => { items.push(it); return it; };
  // a row of buttons; widths follow the labels (so "Potential" never clips), the spare width is shared evenly
  const row = (y, defs, h = ROW, eq = false) => {
    if (eq) {   // tab rows: equal-width columns
      const w = (inner - GAP * (defs.length - 1)) / defs.length;
      defs.forEach((d, i) => push({ kind: "button", ...d, rect: box(PAD + i * (w + GAP), y, w, h) }));
      return y + h + GAP;
    }
    const need = defs.map((d) => Math.max(h, measure(d.label) + 64)), spare = inner - GAP * (defs.length - 1) - need.reduce((a, b) => a + b, 0);
    const k = spare < 0 ? (inner - GAP * (defs.length - 1)) / (inner - GAP * (defs.length - 1) - spare) : 1;   // too wide: shrink to fit
    let x = PAD;
    defs.forEach((d, i) => { const w = need[i] * k + Math.max(0, spare) / defs.length; push({ kind: "button", ...d, rect: box(x, y, w, h) }); x += w + GAP; });
    return y + h + GAP;
  };
  const slider = (y, k) => {
    const dis = v.disabled(k);
    push({ kind: "label", id: "lbl:" + k, text: SLIDER_LABEL[k], role: SLIDER_ROLE[k] === "dim" ? "ink" : SLIDER_ROLE[k], big: true, rect: box(PAD, y, 200, 64) });
    push({ kind: "value", id: "val:" + k, text: dis ? "none selected" : v.sliderFmt[k](v.sliderGet[k]()), role: SLIDER_ROLE[k], dim: dis, rect: box(PAD + 200, y, inner - 200, 64) });
    y += 64 + 8;
    push({ kind: "button", id: "step:" + k + ":-1", label: "\u2212", disabled: dis, rect: box(PAD, y, ROW, ROW) });
    push({ kind: "slider", id: "slider:" + k, value: v.sliderStep(k) / STEPS, disabled: dis, role: SLIDER_ROLE[k], rect: box(PAD + ROW + GAP, y, inner - 2 * (ROW + GAP), ROW), thumb: 112 });
    push({ kind: "button", id: "step:" + k + ":1", label: "+", disabled: dis, rect: box(W - PAD - ROW, y, ROW, ROW) });
    return y + ROW + GAP + 8;
  };
  push({ kind: "handle", id: "grip", rect: box(0, 0, W, TAB), label: "" });
  push({ kind: "button", id: "tab:view", label: "View", on: v.tab === "view", rect: box(W - PAD - 260 - GAP - 200, 12, 200, 88) });
  push({ kind: "button", id: "exit", label: "Exit VR", rect: box(W - PAD - 260, 12, 260, 88) });
  let y = TAB + 24;
  y = row(y, TABS.slice(0, 3).map((t) => ({ id: "tab:" + t.id, label: t.label, on: v.tab === t.id, tab: true })), TAB, true);
  y = row(y, TABS.slice(3).map((t) => ({ id: "tab:" + t.id, label: t.label, on: v.tab === t.id, tab: true })), TAB, true);
  y += 16;
  const st = v.st, m = v.tab, on = (k) => !!v.toggleOn(k);
  if (m === "view") {
    y += PANEL.SECTION; push({ kind: "label", id: "lbl:rules", text: "Rules", rect: box(PAD, y, inner, 64), role: "copperHi" }); y += 72;
    y = row(y, [{ id: "rules:flat", label: "Flat", on: v.view.rules === "flat" }, { id: "rules:3d", label: "3D", on: v.view.rules === "3d" }]);
    y += PANEL.SECTION; push({ kind: "label", id: "lbl:hand", text: "Ghost hand", rect: box(PAD, y, inner, 64), role: "copperHi" }); y += 72;
    y = row(y, [{ id: "rhr", label: "Right hand", on: v.view.rhr }, { id: "wrong", label: "Wrong hand", on: v.view.wrong }]);
    y += PANEL.SECTION; push({ kind: "label", id: "lbl:table", text: "Table", rect: box(PAD, y, inner, 64), role: "copperHi" }); y += 72;
    y = row(y, [{ id: "height:-1", label: "Lower" }, { id: "height:1", label: "Raise" }]);
  } else if (m === "field" || m === "potential") {
    y = row(y, [{ id: "preset:single", label: "One" }, { id: "preset:dipole", label: "Dipole" }, { id: "preset:like", label: "Pair" }, { id: "preset:three", label: "Three" }]);
    y = row(y, [{ id: "add:1", label: "+q" }, { id: "add:-1", label: "\u2212q" }, { id: "flip", label: "Flip", disabled: !v.sel }, { id: "remove", label: "Remove", disabled: !v.sel }]);
    if (m === "field") y = row(y, [{ id: "toggle:lines", label: "Lines", on: on("lines") }, { id: "toggle:vectors", label: "Vectors", on: on("vectors") }, { id: "toggle:parts", label: "Parts", on: on("parts") }]);
    else y = row(y, [{ id: "toggle:lines", label: "Lines", on: on("lines") }, { id: "card", label: "Card", on: v.view.card }, { id: "terrain", label: "Height", on: v.view.terrain }]);
    for (const k of MODE_SLIDERS[m]) y = slider(y, k);
  } else if (m === "magnetic") {
    y = row(y, [{ id: "wpreset:one", label: "One" }, { id: "wpreset:parallel", label: "Same" }, { id: "wpreset:opposite", label: "Opposite" }]);
    y = row(y, [{ id: "addwire:1", label: "+Out" }, { id: "addwire:-1", label: "+In" }, { id: "flipwire", label: "Reverse", disabled: !v.selWire }, { id: "removewire", label: "Remove", disabled: !v.selWire }]);
    y = row(y, [{ id: "toggle:blines", label: "Lines", on: on("blines") }, { id: "toggle:compass", label: "Compass", on: on("compass") }]);
    for (const k of MODE_SLIDERS[m]) y = slider(y, k);
  } else if (m === "cyclotron") {
    y = row(y, PARTICLES_FOR.cyc.map((id) => ({ id: "part:cyc:" + id, label: PART_SHORT[id], on: st.cyc.part === id })));
    y = row(y, [{ id: "bdir:-1", label: "B in", on: st.cyc.dir === -1 }, { id: "bdir:1", label: "B out", on: st.cyc.dir === 1 }]);
    y = row(y, [{ id: "run", label: st.cyc.running ? "Pause" : "Play", primary: true }, { id: "reset", label: "Restart" }]);
    for (const k of MODE_SLIDERS[m]) y = slider(y, k);
  } else if (m === "selector") {
    y = row(y, PARTICLES_FOR.sel.map((id) => ({ id: "part:sel:" + id, label: PART_SHORT[id], on: st.selr.part === id })));
    y = row(y, [{ id: "match", label: "v = E/B", primary: true }, { id: "reset", label: "Fire" }]);
    for (const k of MODE_SLIDERS[m]) y = slider(y, k);
  } else if (m === "sandbox") {
    const page = v.page || "parts", b = st.box;
    y = row(y, BOX_PAGES.map((p) => ({ id: "page:" + p.id, label: p.label, on: page === p.id })), TAB, true);
    y += 8;
    if (page === "parts") {
      y = row(y, [["plus", "+q"], ["minus", "\u2212q"], ["out", "Out"], ["in", "In"]].map(([t, l]) => ({ id: "tool:" + t, label: l, on: b.tool === t })));
      y = row(y, [["launch", "Launch"], ["erase", "Erase"], ["move", "Move"]].map(([t, l]) => ({ id: "tool:" + t, label: l, on: b.tool === t })));
      y = slider(y, "slowmo");
    } else if (page === "fields") {
      y = row(y, [{ id: "toggle:boxEOn", label: "E", on: b.Eon }, ...[0, 90, 180, 270].map((d) => ({ id: "edir:" + d, label: d + "\u00b0", on: b.Eon && b.Edir === d }))]);
      y = row(y, [{ id: "toggle:boxBOn", label: "B", on: b.Bon }, { id: "boxbdir:-1", label: "In", on: b.Bon && b.Bdir === -1 }, { id: "boxbdir:1", label: "Out", on: b.Bon && b.Bdir === 1 }]);
      y = row(y, [{ id: "toggle:lines", label: "E lines", on: on("lines") }, { id: "toggle:blines", label: "B lines", on: on("blines") }]);
      y = row(y, [{ id: "toggle:vectors", label: "Vectors", on: on("vectors") }, { id: "toggle:equip", label: "V lines", on: on("equip") }]);
      y = slider(y, "boxE"); y = slider(y, "boxB");
    } else {
      y = row(y, PARTICLES_FOR.box.map((id) => ({ id: "part:box:" + id, label: PART_SHORT[id], on: b.part === id })));
      y = row(y, [0, 45, 90, 135].map((d) => ({ id: "vdir:" + d, label: d + "\u00b0", on: b.vdir === d })));
      y = row(y, [180, 225, 270, 315].map((d) => ({ id: "vdir:" + d, label: d + "\u00b0", on: b.vdir === d })));
      if (v.view.rules === "3d") y = row(y, [-30, 0, 30].map((d) => ({ id: "tilt:" + d, label: (d > 0 ? "+" : d < 0 ? "\u2212" : "") + Math.abs(d) + "\u00b0 up", on: v.tilt === d })));
      y = slider(y, "boxV");
    }
    y = row(y, [{ id: "run", label: b.running ? "Pause" : "Run", primary: true }, { id: "reset", label: "Reset" }, { id: "clear", label: "Clear" }]);
  }
  return { items, h: Math.min(PANEL.HMAX, Math.max(720, y + PAD - GAP)) };
}

/** Color role of a readout line, so the text matches the arrows (E lime, B cyan, F coral, v gold). */
export function roleOf(line) {
  if (/^F = |force|per meter/i.test(line)) return "F";
  if (/^(E from|Net E|V at|U = |Drawn lines)/.test(line)) return "E";
  if (/^(B from|Net B)/.test(line)) return "B";
  if (/speed|Kinetic energy|^Balanced/i.test(line)) return "I";
  if (/^(Slow motion|Drawn)/.test(line)) return "dim";
  return "ink";
}
/** Board pages: readout rows (wrapped, color-coded) or the note text. Returns { pages: [[{ text, role }]], ... }. */
export function boardPages(lines, measure = roughMeasure, rows = 7) {
  const maxW = BOARD.W - 2 * BOARD.PAD, out = [];
  let page = [];
  for (const raw of lines) {
    if (!raw) continue;
    const role = raw.role || roleOf(raw.text || raw), text = raw.text || raw;
    const wrapped = wrapLines(measure, text, maxW);
    if (page.length && page.length + wrapped.length > rows) { out.push(page); page = []; }
    wrapped.forEach((t, i) => page.push({ text: t, role, cont: i > 0 }));
  }
  if (page.length) out.push(page);
  return out.length ? out : [[]];
}
export function noteLines(mode, o = {}) {
  const lines = [];
  if (mode === "cyclotron" || mode === "selector" || mode === "sandbox") lines.push({ text: VR_TEXT.speed, role: "ink" });
  if (mode === "sandbox") lines.push({ text: o.rules === "3d" ? VR_TEXT.rules3d : VR_TEXT.flatRules, role: "dim" });
  if (mode === "sandbox" && o.rules === "3d") lines.push({ text: VR_TEXT.uniform3d, role: "dim" });
  if (o.electron) lines.push({ text: VR_TEXT.electronRule, role: "F" });
  if (mode === "potential" && o.terrain) lines.push({ text: VR_TEXT.landscape, role: "E" });
  lines.push({ text: NOTES[mode], role: "dim" });
  return lines;
}
/** Board items: title, the current page's rows, and the page buttons. v: { mode, rules, view: "read" | "note", page, lines, tag } */
export function layoutBoard(v, measure = roughMeasure) {
  const { W, H, PAD, LINE } = BOARD, items = [];
  items.push({ kind: "title", id: "title", text: MODE_TITLE[v.mode] + (v.rules === "3d" ? "  \u00b7  3D rules" : ""), rect: box(PAD, PAD, W - 2 * PAD, 72) });
  const pages = boardPages(v.view === "note" ? noteLines(v.mode, v) : (v.lines || []), measure);
  const p = Math.max(0, Math.min(pages.length - 1, v.page || 0));
  pages[p].forEach((r, i) => items.push({ kind: "line", id: "line:" + i, text: r.text, role: r.role, rect: box(PAD + (r.cont ? 0 : 0), PAD + 96 + i * LINE, W - 2 * PAD, LINE) }));
  const by = H - PAD - 112, bw = (W - 2 * PAD - 2 * 16) / 3;
  items.push({ kind: "button", id: "board:read", label: "Readout", on: v.view !== "note", rect: box(PAD, by, bw, 112) });
  items.push({ kind: "button", id: "board:note", label: "Note", on: v.view === "note", rect: box(PAD + bw + 16, by, bw, 112) });
  items.push({ kind: "button", id: "board:more", label: pages.length > 1 ? "More " + (p + 1) + "/" + pages.length : "More", disabled: pages.length < 2, rect: box(PAD + 2 * (bw + 16), by, bw, 112) });
  return { items, pages: pages.length, page: p };
}

export function hitTest(items, px, py) {
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i]; if (it.kind !== "button" && it.kind !== "slider" && it.kind !== "handle") continue;
    const r = it.rect; if (px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h) return it;
  }
  return null;
}
export const sliderValue = (it, px) => Math.max(0, Math.min(1, (px - it.rect.x - it.thumb / 2) / (it.rect.w - it.thumb)));
export const sliderStepAt = (it, px) => Math.round(sliderValue(it, px) * STEPS);
export { PARTICLES, toSlider };
