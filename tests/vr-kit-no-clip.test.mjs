// Round 2: kit panels never clip a word (2LEO review of PR 295).
import test from "node:test";
import assert from "node:assert/strict";
import { createVRPanel, MIN_FONT_PX } from "../public/shared/vr-kit/index.js";

// Records every fillText with its drawn extent, and counts clip() calls.
function recordingCanvas() {
  const draws = [];
  let clips = 0;
  const ctx = {
    font: "",
    textAlign: "left",
    save() {}, restore() {}, beginPath() {}, rect() {}, clearRect() {},
    fill() {}, stroke() {}, closePath() {}, moveTo() {}, lineTo() {}, bezierCurveTo() {},
    translate() {}, scale() {}, fillRect() {},
    clip() { clips++; },
    measureText(t) {
      const m = /(\d+(?:\.\d+)?)px/.exec(this.font);
      const px = m ? Number(m[1]) : 10;
      return { width: String(t).length * px * 0.56 };
    },
    fillText(text, x, y) {
      const m = /(\d+(?:\.\d+)?)px/.exec(this.font);
      const px = m ? Number(m[1]) : 0;
      const w = String(text).length * px * 0.56;
      const left = this.textAlign === "center" ? x - w / 2 : this.textAlign === "right" ? x - w : x;
      draws.push({ text: String(text), left, right: left + w, y, px });
    },
  };
  return { canvas: { width: 0, height: 0, getContext: () => ctx }, draws, clipCount: () => clips };
}

const TITLE = "CONTROL PANEL TITLE THAT IS VERY LONG INDEED";
const RO_LABEL = "Star radius and parsec distances are compressed";
const RO_VALUE = "about thirty eight percent";

function build() {
  const rec = recordingCanvas();
  const panel = createVRPanel({
    canvas: rec.canvas,
    title: TITLE,
    columns: 3,
    readouts: [
      { label: RO_LABEL, value: "1.000 pc" },
      { label: "Short", value: RO_VALUE + " of the real value" },
    ],
    buttons: [
      { id: "cat", label: "Category" },
      { id: "3d", label: "3D Trends" },
      { id: "ph", label: "Phase (T)" },
      { id: "next", label: "Next Subshell" },
      { id: "prev", label: "Prev Subshell" },
      { id: "bc", label: "BuilderCompare" },
      { id: "exit", label: "Exit VR", danger: true },
      { id: "qm", label: "QM Orbital", active: true },
      { id: "hov", label: "Hover Me" },
      { id: "eq", label: "Equations" },
    ],
  });
  panel.setHover("hov");
  panel.render();
  return { ...rec, panel, layout: panel.getLayout() };
}

test("r2: 3-column panel draws every label, title and readout word whole, with no clipping", () => {
  const { canvas, draws, clipCount, layout } = build();
  assert.equal(clipCount(), 0, "clip() must never be called");

  // Every source word appears as a whole token in some drawn string.
  const tokens = new Set(draws.flatMap((d) => d.text.split(/\s+/)).filter(Boolean));
  const sources = [TITLE, RO_LABEL, "1.000 pc", "Short", RO_VALUE + " of the real value",
    ...layout.buttons.map((b) => b.label)];
  for (const src of sources) {
    for (const word of src.split(/\s+/)) {
      assert.ok(tokens.has(word), "word not drawn whole: " + word + " | drawn: " + draws.map((d) => d.text).join(" | "));
    }
  }
  for (const bad of ["parsec di", "ext Subsh", "ev Subsh", "lderComp", "QM Orbita", "rty eight"]) {
    assert.ok(!draws.some((d) => d.text !== bad && d.text.includes(bad) && !sources.some((s) => s.includes(d.text))), "partial: " + bad);
  }

  // Every drawn string stays inside the canvas and at or above the font floor.
  for (const d of draws) {
    assert.ok(d.px >= MIN_FONT_PX, d.text + " below floor");
    assert.ok(d.left >= -0.5, d.text + " starts left of canvas");
    assert.ok(d.right <= canvas.width + 0.5, d.text + " runs past canvas right edge");
    assert.ok(d.y <= canvas.height, d.text + " below canvas");
  }

  // Button label lines stay inside their own button rect.
  for (const b of layout.buttons) {
    const words = b.label.split(/\s+/);
    const lines = draws.filter((d) => d.text.split(/\s+/).every((w) => words.includes(w)) && d.y >= b.y && d.y <= b.y + b.height
      && d.left >= b.x - 0.5 && d.right <= b.x + b.width + 0.5 && (d.left + d.right) / 2 > b.x && (d.left + d.right) / 2 < b.x + b.width);
    const got = lines.flatMap((d) => d.text.split(/\s+/));
    for (const w of words) assert.ok(got.includes(w), b.label + ": word " + w + " not drawn inside its button");
    assert.ok(b.height >= 112);
  }

  // Default-height buttons with long labels grew to at least 140 and wrapped.
  const next = layout.buttons.find((b) => b.id === "next");
  assert.ok(next.height >= 140, "Next Subshell button grows to 140, got " + next.height);
  assert.deepEqual(next.lines, ["Next", "Subshell"]);

  // Single long word spans more than one column instead of clipping.
  const bc = layout.buttons.find((b) => b.id === "bc");
  assert.ok(bc.span >= 2 || bc.width > 296, "BuilderCompare gets more width");

  // Title wrapped to 2 lines.
  assert.ok(layout.titleRect.lines.length >= 2, "title wraps");

  // Readouts that do not fit side by side stack the value under the label.
  assert.equal(layout.readouts[0].stacked, true);

  // Panel grew to contain all content.
  for (const b of layout.buttons) assert.ok(b.y + b.height <= canvas.height, "button bottom clipped");
});
