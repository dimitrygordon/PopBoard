import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, dirname } from "node:path";
import * as L from "../public/quantum/vr/q-vr-panel-layout.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pub = (f) => readFileSync(join(root, "public", f), "utf8");

test("CC-2 is owned by shared vr-kit; Quantum keeps the existing VRInput parent", () => {
  const src = pub("quantum/vr/q-vr.js");
  assert.match(src, /new VRInput\(THREE, renderer, scene,/);
});

test("VR console uses full labels, 56 px text, 112 px hits, Reset, and Exit VR", () => {
  const layout = L.layoutConsole({ equationsOpen: false, watched: false, playing: true });
  assert.ok(L.layoutMeetsFloors(layout));
  const labels = layout.buttons.map((b) => b.label);
  for (const need of ["Double Slit", "Energy Well", "Barrier", "Equations", "Open Path", "Energy Down", "Energy Up", "Next View", "Reset", "Exit VR"]) {
    assert.ok(labels.includes(need), need);
  }
  assert.ok(layout.titlePx >= 56);
  assert.ok(layout.captionPx >= 56);
  assert.doesNotMatch(labels.join(" "), /\bEq\b/);
});

test("every Quantum VR button label fits its button with padding and buttons do not overlap", () => {
  for (const state of [
    { equationsOpen: false, watched: false, playing: false },
    { equationsOpen: true, watched: true, playing: true },
  ]) {
    const layout = L.layoutConsole(state);
    for (const b of layout.buttons) {
      const maxW = b.w - L.BUTTON_PAD_X * 2;
      assert.equal(L.buttonLabelFits(b), true, b.label + " width " + L.measureLabel(b.label) + " max " + maxW);
      const fit = L.fitTextLines(b.label, maxW, 56, L.measureLabel, { allowWrap: b.h >= 56 * 2.2, maxLines: 2 });
      assert.equal(fit.clipped, false, b.label);
      assert.ok(fit.fontPx >= 56, b.label);
      for (const line of fit.lines) assert.ok(L.measureLabel(line, fit.fontPx) <= maxW, line);
    }
    for (let i = 0; i < layout.buttons.length; i++) {
      for (let j = i + 1; j < layout.buttons.length; j++) {
        const a = layout.buttons[i];
        const b = layout.buttons[j];
        assert.equal(L.rectsOverlap(a, b), false, a.id + " overlaps " + b.id);
        if (Math.abs(a.y - b.y) < 8) {
          const left = a.x < b.x ? a : b;
          const right = left === a ? b : a;
          assert.ok(right.x - (left.x + left.w) >= 16, left.id + " gap " + right.id);
        }
      }
    }
  }
  const panels = pub("quantum/vr/q-vr-panels.js");
  assert.match(panels, /fitTextLines/);
  assert.doesNotMatch(panels, /fillText\(b\.label/);
  assert.doesNotMatch(pub("quantum/vr/q-vr.js"), /createVRPanel/);
});

test("telemetry rows keep label and value on one baseline and Exit VR clears Reset", () => {
  const panels = pub("quantum/vr/q-vr-panels.js");
  assert.match(panels, /ctx\.fillText\(valueText, x \+ 360, y\)/);
  assert.match(panels, /600 56px/);
  assert.equal(L.BOARD_W, 1024);
  assert.ok(L.BOARD_H >= 960);
  const layout = L.layoutConsole({ equationsOpen: false, watched: false, playing: true });
  const reset = layout.buttons.find((b) => b.id === "reset");
  const exit = layout.buttons.find((b) => b.id === "exit-vr");
  assert.ok(exit.y - (reset.y + reset.h) >= 16);
  assert.ok(exit.y + exit.h <= layout.height);
});

test("desktop Reset is labeled and mobile type stays at least 14 px", () => {
  assert.match(pub("quantum/quantum-ui.js"), /quantumResetBtn/);
  assert.match(pub("quantum/quantum-theme.css"), /\.group-label \{[^}]*font-size: 14px/);
  assert.match(pub("quantum/quantum-theme.css"), /\.toolbar \.tool \{[^}]*font-size: 14px/);
});

test("runtime text metrics keep every Quantum panel at least 56 effective px", async () => {
  const M = await import("../public/quantum/vr/q-vr-text-metrics.js");
  const panelWorldH = 0.88 * L.CONSOLE_H / L.CONSOLE_W;
  const boardW = panelWorldH * L.BOARD_W / L.BOARD_H;
  assert.ok(M.effectivePx(56, 0.88, L.CONSOLE_W) >= 56);
  assert.ok(M.effectivePx(56, boardW, L.BOARD_W) >= 56);
  const vr = pub("quantum/vr/q-vr.js");
  assert.match(vr, /installFillTextProbe/);
  assert.match(vr, /textReport/);
  assert.match(vr, /lookAt\(eyeX, panelY, eyeZ\)/);
  assert.match(vr, /Exit VR Preview/);
  assert.match(vr, /font:700 14px/);
});

test("dash hygiene: no em dash, en dash, or dash entities in owned Quantum files", () => {
  const files = [
    "study-quantum.html",
    "quantum/quantum-physics.js",
    "quantum/quantum-render.js",
    "quantum/quantum-theme.css",
    "quantum/quantum-ui.js",
    "quantum/vr/q-vr-model.js",
    "quantum/vr/q-vr-panel-layout.js",
    "quantum/vr/q-vr-panels.js",
    "quantum/vr/q-vr-scene.js",
    "quantum/vr/q-vr.js",
    "quantum/vr/q-vr-text-metrics.js",
  ];
  const dashChars = [String.fromCharCode(0x2014), String.fromCharCode(0x2013)];
  const dashEnts = ["&" + "mdash;", "&" + "ndash;", "&#" + "8212;", "&#" + "8211;", "&#x" + "2014;", "&#x" + "2013;"];
  const hit = (src) => dashChars.some((c) => src.includes(c)) || dashEnts.some((e) => src.toLowerCase().includes(e));
  for (const f of files) assert.equal(hit(pub(f)), false, f);
});
