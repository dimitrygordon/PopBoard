import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  DPV_DEFAULTS,
  DPV_BUDGET,
  DPV_DISCLAIMERS,
  DPV_PRESETS,
  doublePendulumEnergy,
  butterflySeparation,
  createDoublePendulumVRState,
  stepDoublePendulumState,
  getDoublePendulumPanelButtons,
} from "../public/double-pendulum/vr/dpv-vr-model.js";
import { createVRPanel, MIN_FONT_PX, MIN_BUTTON_PX } from "../public/shared/vr-kit/panel.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const vrDir = path.resolve(__dirname, "../public/double-pendulum/vr");

test("Double pendulum RK4 (dt=1/480s, 10s, 120/120 deg) holds |Delta E / E0| < 1e-4", () => {
  const st = createDoublePendulumVRState("butterfly001");
  assert.ok(Math.abs(st.E0 - 22.065) < 0.002, "Unexpected E0: " + st.E0);
  let tCross = null;
  for (let i = 0; i < 4800; i++) {
    stepDoublePendulumState(st, DPV_DEFAULTS.dt);
    if (tCross === null && butterflySeparation(st.rigA, st.rigB) >= 1.0) {
      tCross = st.t;
    }
  }
  assert.ok(st.maxRelDrift < 1e-4, "Energy drift exceeded 1e-4: " + st.maxRelDrift);
  assert.ok(tCross !== null && tCross < 5.0, "Butterfly +0.01 rad did not diverge < 5 s: " + tCross);
  assert.ok(Math.abs(tCross - 3.14) < 0.15, "Expected ~3.14 s divergence, got " + tCross);
});

test("Tesla Q4 Butterfly +0.1 deg preset diverges to 1.0 rad at ~4.98 s", () => {
  assert.ok(DPV_PRESETS.butterfly01deg, "Missing butterfly01deg preset");
  const st = createDoublePendulumVRState("butterfly01deg");
  let tCross = null;
  for (let i = 0; i < 4800; i++) {
    stepDoublePendulumState(st, DPV_DEFAULTS.dt);
    if (tCross === null && butterflySeparation(st.rigA, st.rigB) >= 1.0) {
      tCross = st.t;
      break;
    }
  }
  assert.ok(tCross !== null, "Butterfly +0.1 deg never crossed 1.0 rad");
  assert.ok(Math.abs(tCross - 4.98) < 0.15, "Expected ~4.98 s divergence, got " + tCross);
});

test("Tesla Q3 quadratic air drag note and Quest 3S panel button sizing", () => {
  assert.match(DPV_DISCLAIMERS.dampingNote, /quadratic/i);
  const st = createDoublePendulumVRState("butterfly001");
  const panel = createVRPanel({
    title: "Double Pendulum Controls",
    width: 1024,
    height: 768,
    columns: 4,
    buttons: getDoublePendulumPanelButtons(st),
  });
  assert.ok(DPV_BUDGET.minFontPx >= MIN_FONT_PX);
  assert.ok(DPV_BUDGET.minButtonPx >= MIN_BUTTON_PX);
  assert.equal(DPV_BUDGET.snapTurnDeg, 30);
  for (const rect of panel.getLayout().buttons) {
    assert.ok(rect.width >= 112 && rect.height >= 112, "Button too small: " + rect.id);
  }
});

test("Zero em dashes in public/double-pendulum/vr/", () => {
  for (const f of fs.readdirSync(vrDir)) {
    const text = fs.readFileSync(path.join(vrDir, f), "utf8");
    assert.ok(!text.includes("\u2014"), "Em dash found in " + f);
  }
});

test("Double Pendulum VR: Exit VR button present and all VR canvas fonts >= 56px", () => {
  const btns = getDoublePendulumPanelButtons(createDoublePendulumVRState());
  assert.ok(btns.some((b) => b.id === "exit" && b.label === "Exit VR"));
  const vrSrc = fs.readFileSync(path.join(vrDir, "dpv-vr.js"), "utf8");
  const ctxFonts = [...vrSrc.matchAll(/ctx\.font\s*=\s*"[^"]*?(\d+)px/g)].map((m) => Number(m[1]));
  assert.ok(ctxFonts.length > 0);
  for (const px of ctxFonts) assert.ok(px >= 56, "VR canvas font below 56px: " + px);
});
