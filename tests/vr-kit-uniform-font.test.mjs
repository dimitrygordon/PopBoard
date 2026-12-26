// Round 3: every button label in a kit panel uses one font size.
import test from "node:test";
import assert from "node:assert/strict";
import { createVRPanel, MIN_FONT_PX } from "../public/shared/vr-kit/index.js";

function recordingCanvas() {
  const draws = [];
  const ctx = {
    font: "",
    textAlign: "left",
    save() {}, restore() {}, beginPath() {}, rect() {}, clearRect() {},
    fill() {}, stroke() {}, closePath() {}, moveTo() {}, lineTo() {}, bezierCurveTo() {},
    translate() {}, scale() {}, fillRect() {}, clip() {},
    measureText(t) {
      const m = /(\d+(?:\.\d+)?)px/.exec(this.font);
      const px = m ? Number(m[1]) : 10;
      return { width: String(t).length * px * 0.56 };
    },
    fillText(text) {
      const m = /(\d+(?:\.\d+)?)px/.exec(this.font);
      draws.push({ text: String(text), px: m ? Number(m[1]) : 0 });
    },
  };
  return { canvas: { width: 0, height: 0, getContext: () => ctx }, draws };
}

const SPRINGS = ["Hooke", "Vert", "SHM", "Limits", "Ser/Par", "Damping", "Horiz", "Pause", "Reset", "k +50", "m +0.5", "c_crit", "1.0x", "Graph", "Seat"];

function render(labels, extra = {}) {
  const rec = recordingCanvas();
  const panel = createVRPanel({
    canvas: rec.canvas,
    title: "Springs & SHM",
    columns: 3,
    buttons: labels.map((label, i) => ({ id: "b" + i, label, active: i === 2 })),
    ...extra,
  });
  panel.render();
  const layout = panel.getLayout();
  const buttonTexts = new Set(layout.buttons.flatMap((b) => (b.lines && b.lines.length ? b.lines : [b.label])));
  const labelDraws = rec.draws.filter((d) => buttonTexts.has(d.text));
  return { panel, layout, labelDraws };
}

test("Springs console: one label font size across every button", () => {
  const { layout, labelDraws } = render(SPRINGS);
  assert.ok(labelDraws.length >= SPRINGS.length, "every label drawn");
  const sizes = new Set(labelDraws.map((d) => d.px));
  assert.equal(sizes.size, 1, "label sizes: " + [...sizes].join(", "));
  assert.ok([...sizes][0] >= MIN_FONT_PX);
  assert.equal(new Set(layout.buttons.map((b) => b.fontPx)).size, 1);
  assert.equal(layout.buttons[0].fontPx, layout.buttonFontPx);
});

test("mixed long and short labels still share one size at or above the floor", () => {
  const { layout, labelDraws } = render(["Go", "Next Subshell", "BuilderCompare", "QM Orbital", "Reset", "Internationalization"], { fontPx: 72 });
  const sizes = new Set(labelDraws.map((d) => d.px));
  assert.equal(sizes.size, 1, "label sizes: " + [...sizes].join(", "));
  assert.ok([...sizes][0] >= MIN_FONT_PX);
  assert.ok(layout.buttons.every((b) => b.fontPx === layout.buttonFontPx));
});
