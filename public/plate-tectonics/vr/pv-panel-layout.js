// Plate Tectonics VR: the lectern console and the readout board, as pure layout (rectangles and labels) plus hit testing
// and word wrap. pv-panel.js paints these items on a canvas; nothing here touches the DOM, so tests run in node.
// Style (2LEO): airy cockpit HUD. Generous padding, short labels and numbers, one status line, no paragraphs.
import { MAX_TIME, PREDICT, BOUNDARY, CRUST } from "../pt-model.js";
import { sceneHint, statusText, boundaryTitle } from "./pv-core.js";
import { LEGEND_TITLE, DEPTH_CLASSES } from "./pv-geom.js";

/** RES: canvas pixels per layout unit. The layout stays in 1024-wide units (hit tests, fonts, rects); the GPU texture is RES times that,
 *  no mipmaps, so the console is 768 x 1080 and the board 768 x 570 (about 4.8 MiB together, against 11.9 MiB at full size with mips). */
export const RES = 0.75;
export const PANEL = { W: 1024, H: 1440, PAD: 48, GAP: 16, ROW: 128, FONT: 56, SMALL: 56, REPAINT_MS: 120 };
export const BOARD = { W: 1024, H: 760, PAD: 48 };
export const TABS = [{ id: "guided", label: "Guided" }, { id: "sandbox", label: "Sandbox" }, { id: "fossils", label: "Fossils" }];
export const SCENE_CHIPS = [{ id: "iceland", label: "Iceland" }, { id: "himalaya", label: "Himalaya" }, { id: "sanandreas", label: "Fault" }];
export const PREDICT_SHORT = { ridge: "Ridge", subduction: "Trench", mountains: "Mountains", quakes: "Quakes" };

/** Greedy word wrap with a measure function (ctx.measureText(s).width in the browser). Long single words are split. */
export function wrapLines(measure, text, maxW) {
  const words = String(text).split(/[ \t\r\n]+/).filter(Boolean), lines = [];
  let cur = "";
  for (let w of words) {
    while (measure(w) > maxW && w.length > 1) { let k = w.length - 1; while (k > 1 && measure(w.slice(0, k)) > maxW) k--; if (cur) { lines.push(cur); cur = ""; } lines.push(w.slice(0, k)); w = w.slice(k); }
    const next = cur ? cur + " " + w : w;
    if (!cur || measure(next) <= maxW) cur = next; else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  return lines;
}

const box = (x, y, w, h) => ({ x, y, w, h });
/** Console items for a view. v: { tab, mode, sceneId, st, playing, guess, piece, hotspot, view: { ruler, foci, lock, sound } } */
export function layoutConsole(v) {
  const { W, PAD, GAP, ROW } = PANEL, inner = W - 2 * PAD, items = [];
  const push = (it) => { items.push(it); return it; };
  const row = (y, defs, h = ROW) => { const n = defs.length, w = (inner - GAP * (n - 1)) / n; defs.forEach((d, i) => push({ kind: "button", ...d, rect: box(PAD + i * (w + GAP), y, w, h) })); return y + h + GAP; };
  // header: grip bar (move the console), title, Exit VR
  push({ kind: "handle", id: "grip", rect: box(0, 0, W, 112), label: "" });
  push({ kind: "button", id: "tab:view", label: "View", on: v.tab === "view", rect: box(W - PAD - 260 - GAP - 200, 16, 200, 88) });
  push({ kind: "button", id: "exit", label: "Exit VR", rect: box(W - PAD - 260, 16, 260, 88) });
  let y = 112 + 24;
  y = row(y, TABS.map((t) => ({ id: "tab:" + t.id, label: t.label, on: v.tab === t.id, tab: true })), 112);
  y += 16;
  if (v.tab === "guided") {
    y = row(y, SCENE_CHIPS.map((s) => ({ id: "scene:" + s.id, label: s.label, on: v.mode === "guided" && v.sceneId === s.id })));
    push({ kind: "text", id: "hint", text: sceneHint(v.sceneId, true), rect: box(PAD, y, inner, 3 * 64), dim: true, maxLines: 3 });
    y += 3 * 64 + GAP;
  } else if (v.tab === "sandbox") {
    for (const side of ["left", "right"]) {
      push({ kind: "label", id: "lbl:" + side, text: side === "left" ? "Left" : "Right", rect: box(PAD, y, 180, ROW) });
      const w = (inner - 180 - 2 * GAP) / 2;
      [["oceanic", "Ocean"], ["continental", "Land"]].forEach(([k, label], i) => push({ kind: "button", id: "crust:" + side + ":" + k, label, on: v.st[side] === k, rect: box(PAD + 180 + GAP + i * (w + GAP), y, w, ROW) }));
      y += ROW + GAP;
    }
    y = row(y, [{ id: "hotspot", label: "Hotspot", on: !!v.st.hotspot }, { id: "stop", label: "Stop plates" }]);
  } else if (v.tab === "fossils") {
    push({ kind: "text", id: "fossilState", text: v.piece.solved ? "Fossils line up." : "Slide Africa to fit.", rect: box(PAD, y, inner, 2 * 64), maxLines: 2 });
    y += 2 * 64 + GAP;
    y = row(y, [{ id: "pullApart", label: "Pull apart" }]);
    return { items, h: Math.max(y + PAD, 720) };
  } else if (v.tab === "view") {
    y = row(y, [{ id: "ruler", label: "Ruler", on: v.view.ruler }, { id: "foci", label: "Quakes", on: v.view.foci }, { id: "lock", label: "Lock", on: v.view.lock }]);
    y = row(y, [{ id: "height:-1", label: "Lower" }, { id: "height:1", label: "Raise" }, { id: "sound", label: "Sound", on: v.view.sound }]);
    y = row(y, [{ id: "about", label: v.view.about ? "Close" : "About", on: v.view.about }]);
    if (v.view.about) { push({ kind: "text", id: "aboutText", text: v.aboutText || "", rect: box(PAD, y, inner, 4 * 64), dim: true, maxLines: 4 }); y += 4 * 64 + GAP; }
    return { items, h: Math.max(y + PAD, 720) };
  }
  // time block: Run, step buttons, slider with value
  y += 8;
  const tlabel = v.playing ? "Pause" : v.st.t >= MAX_TIME ? "Run again" : "Run time";
  push({ kind: "button", id: "play", label: tlabel, primary: true, rect: box(PAD, y, 440, ROW) });
  push({ kind: "value", id: "tval", text: v.st.t.toFixed(1), unit: "Myr", rect: box(PAD + 440 + GAP, y, inner - 440 - GAP, ROW) });
  y += ROW + GAP;
  push({ kind: "button", id: "step:-1", label: "-1", rect: box(PAD, y, 128, ROW) });
  push({ kind: "slider", id: "time", value: v.st.t / MAX_TIME, rect: box(PAD + 128 + GAP, y, inner - 256 - 2 * GAP, ROW), thumb: 112 });
  push({ kind: "button", id: "step:1", label: "+1", rect: box(W - PAD - 128, y, 128, ROW) });
  y += ROW + GAP + 8;
  push({ kind: "label", id: "predLbl", text: "Predict", rect: box(PAD, y, inner, 64), dim: true });
  y += 64 + 8;
  y = row(y, PREDICT.slice(0, 2).map((p) => ({ id: "guess:" + p.id, label: PREDICT_SHORT[p.id], on: v.guess === p.id })));
  y = row(y, PREDICT.slice(2).map((p) => ({ id: "guess:" + p.id, label: PREDICT_SHORT[p.id], on: v.guess === p.id })));
  return { items, h: y + PAD - GAP };
}

/** Readout board: boundary, one status line, crust pair, fault gauge, and the depth legend. */
export function layoutBoard(v) {
  const { W, PAD } = BOARD, items = [], o = v.o;
  items.push({ kind: "title", id: "boundary", text: boundaryTitle(o.type), rect: box(PAD, PAD, W - 2 * PAD, 72) });
  items.push({ kind: "text", id: "status", text: statusText(v.st, o, v.fault).replace(/(\d) cm\/yr/g, "$1\u00a0cm/yr"), rect: box(PAD, PAD + 88, W - 2 * PAD, 136), dim: true, maxLines: 2, size: 52 });
  items.push({ kind: "text", id: "crust", text: (v.st.left === "oceanic" ? "Ocean" : "Land") + "  |  " + (v.st.right === "oceanic" ? "Ocean" : "Land") + "   " + v.st.t.toFixed(1) + " Myr", rect: box(PAD, PAD + 236, W - 2 * PAD, 64), size: 52 });
  if (o.type === "transform") items.push({ kind: "gauge", id: "stress", label: "Fault", value: v.fault.stress, count: v.fault.quakes, rect: box(PAD, PAD + 320, W - 2 * PAD, 60) });
  items.push({ kind: "legend", id: "legend", title: LEGEND_TITLE, classes: DEPTH_CLASSES, rect: box(PAD, BOARD.H - PAD - 232, W - 2 * PAD, 232) });   // 60 px clear of the fault gauge
  return items;
}

export function hitTest(items, px, py) {
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i]; if (it.kind !== "button" && it.kind !== "slider" && it.kind !== "handle") continue;
    const r = it.rect; if (px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h) return it;
  }
  return null;
}
export const sliderValue = (it, px) => Math.max(0, Math.min(1, (px - it.rect.x - it.thumb / 2) / (it.rect.w - it.thumb)));
export { BOUNDARY, CRUST };
