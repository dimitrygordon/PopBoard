import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  G_EARTH,
  PENDULUM_DEFAULTS,
  PV_BUDGET,
  PV_DISCLAIMERS,
  degToRad,
  smallAnglePeriod,
  exactPeriod,
  smallAngleErrorPercent,
  visualRodLength,
  singlePendulumEnergy,
  stepSinglePendulumRK4,
  createPendulumVRState,
  getPendulumPanelButtons,
} from "../public/pendulum/vr/pv-vr-model.js";
import { createVRPanel, MIN_FONT_PX, MIN_BUTTON_PX } from "../public/shared/vr-kit/panel.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const vrDir = path.resolve(__dirname, "../public/pendulum/vr");

test("AGM elliptic-integral period matches verified amplitude breakdown table within 1e-5", () => {
  const expected = [
    [15, 1.004301],
    [30, 1.017409],
    [45, 1.039973],
    [60, 1.073182],
    [90, 1.180341],
    [120, 1.372881],
    [150, 1.762204],
  ];
  const t0 = smallAnglePeriod(1.0, G_EARTH);
  for (const [deg, ratio] of expected) {
    const got = exactPeriod(1.0, G_EARTH, degToRad(deg)) / t0;
    assert.ok(Math.abs(got - ratio) < 1e-5, deg + " deg mismatch: " + got);
  }
  assert.ok(Math.abs(smallAngleErrorPercent(degToRad(90)) - 18.0341) < 0.01);
});

test("Single pendulum RK4 (dt=1/240s, 10s, 90 deg, undamped) conserves energy < 1e-4", () => {
  const st = createPendulumVRState({ L: 1.0, m: 1.5, theta0Deg: 90, dampingEnabled: false });
  let maxRel = 0;
  for (let i = 0; i < 2400; i++) {
    stepSinglePendulumRK4(st, PENDULUM_DEFAULTS.dt);
    const e = singlePendulumEnergy(st.theta, st.omega, st.L, st.m, st.g).E;
    maxRel = Math.max(maxRel, Math.abs(e - st.E0) / st.E0);
  }
  assert.ok(maxRel < 1e-4, "Energy drift too high: " + maxRel);
});

test("Linear air damping (b=0.15 s^-1) monotonically reduces energy and includes Tesla Q3 note", () => {
  const st = createPendulumVRState({ L: 0.6, m: 1.0, theta0Deg: 60, dampingEnabled: true });
  assert.equal(st.dampingCoeff, 0.15);
  let prevE = st.E0;
  for (let i = 0; i < 480; i++) {
    stepSinglePendulumRK4(st, PENDULUM_DEFAULTS.dt);
    const e = singlePendulumEnergy(st.theta, st.omega, st.L, st.m, st.g).E;
    assert.ok(e <= prevE + 1e-12);
    prevE = e;
  }
  assert.ok(prevE < st.E0 * 0.8);
  assert.match(PV_DISCLAIMERS.dampingNote, /quadratic/i);
  assert.ok(PV_DISCLAIMERS.dampingNote.includes("-b*omega"));
});

test("Visual rod scale and VR panel layout meet Quest 3S standards", () => {
  assert.equal(visualRodLength(0.5), 0.5);
  assert.ok(Math.abs(visualRodLength(1.0) - 0.55) < 1e-9);
  const st = createPendulumVRState();
  const panel = createVRPanel({
    title: "Pendulum Lab Controls",
    width: 1024,
    height: 920,
    columns: 4,
    buttons: getPendulumPanelButtons(st),
  });
  assert.ok(PV_BUDGET.minFontPx >= MIN_FONT_PX);
  assert.ok(PV_BUDGET.minButtonPx >= MIN_BUTTON_PX);
  assert.equal(PV_BUDGET.snapTurnDeg, 30);
  for (const rect of panel.getLayout().buttons) {
    assert.ok(rect.width >= 112 && rect.height >= 112, "Button too small: " + rect.id);
  }
});

test("Zero em dashes in public/pendulum/vr/", () => {
  for (const f of fs.readdirSync(vrDir)) {
    const text = fs.readFileSync(path.join(vrDir, f), "utf8");
    assert.ok(!text.includes("\u2014"), "Em dash found in " + f);
  }
});

test("Pendulum VR: Exit VR button present, VR canvas fonts >= 56px, zero em dashes in HTML/UI", () => {
  const btns = getPendulumPanelButtons(createPendulumVRState());
  assert.ok(btns.some((b) => b.id === "exit" && b.label === "Exit VR"));
  const vrSrc = fs.readFileSync(path.join(vrDir, "pv-vr.js"), "utf8");
  const ctxFonts = [...vrSrc.matchAll(/ctx\.font\s*=\s*"[^"]*?(\d+)px/g)].map((m) => Number(m[1]));
  assert.ok(ctxFonts.length > 0);
  for (const px of ctxFonts) assert.ok(px >= 56, "VR canvas font below 56px: " + px);
  for (const rel of ["../public/study-pendulum.html", "../public/pendulum-ui.js", "../public/pendulum-physics.js", "../public/pendulum-theme.css"]) {
    const t = fs.readFileSync(path.resolve(__dirname, rel), "utf8");
    assert.ok(!t.includes("\u2014") && !t.includes("\u2013"), "Dash found in " + rel);
  }
});
