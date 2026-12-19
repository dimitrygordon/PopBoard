import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  CBV_CONSTANTS,
  CBV_BUDGET,
  CBV_DISCLAIMERS,
  visualChevronSpeed,
  lampGlowFromPower,
  solveCircuitMNA,
  clonePresetComponents,
  createCircuitVRState,
  toggleSwitchInState,
  getCircuitPanelButtons,
} from "../public/circuit-builder/vr/cbv-vr-model.js";
import { createVRPanel, MIN_FONT_PX, MIN_BUTTON_PX } from "../public/shared/vr-kit/panel.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const vrDir = path.resolve(__dirname, "../public/circuit-builder/vr");

test("MNA Benchmark 1: Series 9V (r_int=0.1) + 100 + 220 ohm", () => {
  const sol = solveCircuitMNA(clonePresetComponents("series"));
  const b1 = sol.branches.find((b) => b.id === "B1");
  const r2 = sol.branches.find((b) => b.id === "R2");
  assert.ok(Math.abs(b1.current - 9 / 320.1) < 1e-9);
  assert.ok(Math.abs(r2.voltage - (9 / 320.1) * 220) < 1e-9);
  assert.ok(sol.maxKCLResidual < 1e-9);
  assert.ok(sol.maxKVLResidual < 1e-9);
  assert.ok(sol.powerResidual < 1e-9);
  assert.equal(sol.fuseTripped, false);
});

test("MNA Benchmark 2: Parallel 6V (r_int=0.1) + 100 || 220 ohm", () => {
  const sol = solveCircuitMNA(clonePresetComponents("parallel"));
  const b1 = sol.branches.find((b) => b.id === "B1");
  const r1 = sol.branches.find((b) => b.id === "R1");
  const r2 = sol.branches.find((b) => b.id === "R2");
  assert.ok(Math.abs(b1.current * 1000 - 87.1460) < 0.001);
  assert.ok(Math.abs(r1.current * 1000 - 59.9129) < 0.001);
  assert.ok(Math.abs(r2.current * 1000 - 27.2331) < 0.001);
  assert.ok(sol.maxKCLResidual < 1e-9);
  assert.ok(sol.powerResidual < 1e-9);
});

test("MNA Benchmark 3: Wheatstone Bridge 9V (100, 220, 470, 100, 47 ohm)", () => {
  const sol = solveCircuitMNA(clonePresetComponents("bridge"));
  const b1 = sol.branches.find((b) => b.id === "B1");
  const r5 = sol.branches.find((b) => b.id === "R5");
  assert.ok(Math.abs(b1.current * 1000 - 55.7860) < 0.002);
  assert.ok(Math.abs(r5.current * 1000 - 23.2369) < 0.002);
  assert.ok(sol.maxKCLResidual < 1e-9);
  assert.ok(sol.maxKVLResidual < 1e-9);
  assert.ok(sol.powerResidual < 1e-9);
});

test("MNA Benchmark 4: Short Circuit 9V (r_int=0.1) + 0.01 ohm wire trips 5.0 A resettable fuse", () => {
  const sol = solveCircuitMNA(clonePresetComponents("shortTest"));
  assert.equal(sol.fuseTripped, true);
  assert.ok(sol.rawFaultCurrents && Math.abs(sol.rawFaultCurrents[0].current - 9 / 0.11) < 1e-6);
  const b1 = sol.branches.find((b) => b.id === "B1");
  assert.ok(Math.abs(b1.current) < 1e-7);
});

test("Open switch cuts branch current < 1e-7 A and lamp glow to 0; Conventional vs Electron leaves electrical values unchanged", () => {
  const st = createCircuitVRState("switchLamp");
  const closedLamp = st.solution.branches.find((b) => b.id === "L1");
  assert.ok(closedLamp.current > 0.1);
  assert.ok(lampGlowFromPower(closedLamp.power).intensity > 0.4);

  toggleSwitchInState(st, "SW1");
  const openLamp = st.solution.branches.find((b) => b.id === "L1");
  assert.ok(Math.abs(openLamp.current) < 1e-7);
  assert.equal(lampGlowFromPower(openLamp.power).intensity, 0);

  // Flow convention toggle does not alter MNA solution
  const snapV = { ...st.solution.nodeVoltages };
  st.flowMode = "electron";
  assert.deepEqual(st.solution.nodeVoltages, snapV);
});

test("Tesla wording polish for drift velocity, ohmic 50 ohm lamp note, and monotonic chevron speed", () => {
  assert.ok(
    CBV_DISCLAIMERS.driftVelocity.includes(
      "Animated chevron speed increases with branch current I (compressed logarithmically for clarity)"
    )
  );
  assert.ok(!CBV_DISCLAIMERS.driftVelocity.includes("proportional to branch current I"));
  assert.equal(CBV_CONSTANTS.LAMP_R_OHMIC, 50);
  assert.match(CBV_DISCLAIMERS.lampOhmicNote, /50 ohm/);
  assert.match(CBV_DISCLAIMERS.lampOhmicNote, /~10x/);

  assert.equal(visualChevronSpeed(0), 0);
  const v1 = visualChevronSpeed(0.001);
  const v2 = visualChevronSpeed(0.03);
  const v3 = visualChevronSpeed(0.5);
  assert.ok(v1 < v2 && v2 < v3 && v3 <= 0.45);
});

test("VR panel layout meets Quest 3S standards (>= 56 px font, >= 112 px buttons, 30 deg snap turn)", () => {
  const st = createCircuitVRState("series");
  const panel = createVRPanel({
    title: "Circuit Builder Controls",
    width: 1024,
    height: 768,
    columns: 4,
    buttons: getCircuitPanelButtons(st),
  });
  assert.ok(CBV_BUDGET.minFontPx >= MIN_FONT_PX);
  assert.ok(CBV_BUDGET.minButtonPx >= MIN_BUTTON_PX);
  assert.equal(CBV_BUDGET.snapTurnDeg, 30);
  for (const rect of panel.getLayout().buttons) {
    assert.ok(rect.width >= 112 && rect.height >= 112, "Button too small: " + rect.id);
  }
});

test("Zero em dashes in public/circuit-builder/vr/", () => {
  for (const f of fs.readdirSync(vrDir)) {
    const text = fs.readFileSync(path.join(vrDir, f), "utf8");
    assert.ok(!text.includes("\u2014"), "Em dash found in " + f);
  }
});
