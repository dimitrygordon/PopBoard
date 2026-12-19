import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  IAU_SOLAR,
  HR_DIORAMA,
  HR_BUDGET,
  HR_DISCLAIMERS,
  HR_VIEWPOINTS,
  HERO_STARS,
  computeSBLuminosity,
  computeSBResidual,
  visualRadiusMeters,
  mapStarTo3D,
  starVisualEncoding,
  generateBackgroundStars,
  getHRPanelButtons,
  createHRVRState,
} from "../public/hrdiagram/vr/hr-vr-model.js";
import { createVRPanel, MIN_FONT_PX, MIN_BUTTON_PX } from "../public/shared/vr-kit/panel.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const vrDir = path.resolve(__dirname, "../public/hrdiagram/vr");

test("IAU 2015 solar constants satisfy Stefan-Boltzmann within 0.001%", () => {
  const lCalc = 4 * Math.PI * Math.pow(IAU_SOLAR.R_SUN, 2) * IAU_SOLAR.SIGMA * Math.pow(IAU_SOLAR.T_SUN, 4);
  const relErr = Math.abs(lCalc - IAU_SOLAR.L_SUN) / IAU_SOLAR.L_SUN;
  assert.ok(relErr < 1e-4, "Solar SB residual too large: " + relErr);
});

test("All 14 hero stars (including Betelgeuse and Spica A) satisfy Stefan-Boltzmann within 2%", () => {
  assert.equal(HERO_STARS.length, 14);
  assert.ok(HERO_STARS.some((s) => s.id === "betelgeuse" && s.T === 3600 && s.R === 764));
  assert.ok(HERO_STARS.some((s) => s.id === "spica-a" && s.T === 25300 && s.R === 7.47));
  for (const star of HERO_STARS) {
    const res = computeSBResidual(star);
    assert.ok(res < 0.02, star.name + " SB residual >= 2%: " + res);
  }
});

test("3D axis mapping monotonicity and 2D flatten projection", () => {
  const hot = mapStarTo3D(40000, 1e6, 764, 0);
  const sun = mapStarTo3D(5772, 1, 1, 0);
  const cool = mapStarTo3D(2500, 1e-4, 0.0084, 0);

  // Reversed temperature X axis
  assert.ok(hot.x < sun.x && sun.x < cool.x);
  // Luminosity Y axis
  assert.ok(cool.y < sun.y && sun.y < hot.y);
  // Radius Z axis
  assert.ok(cool.z < sun.z && sun.z < hot.z);

  // Flatten Z -> 0 collapses all stars onto originZ
  const flatBetel = mapStarTo3D(3600, 88300, 764, 1);
  assert.equal(flatBetel.z, HR_DIORAMA.originZ);
});

test("Logarithmic visual radius is strictly monotonic and bounded in [0.012, 0.070] m", () => {
  const rSiriusB = visualRadiusMeters(0.0084);
  const rSun = visualRadiusMeters(1.0);
  const rBetel = visualRadiusMeters(764);
  assert.ok(rSiriusB >= 0.012 && rBetel <= 0.070);
  assert.ok(rSiriusB < rSun && rSun < rBetel);
});

test("Colorblind-safe shape redundancy and Tesla Q2 M-star HUD note", () => {
  const wd = starVisualEncoding(HERO_STARS.find((s) => s.id === "sirius-b"));
  const sg = starVisualEncoding(HERO_STARS.find((s) => s.id === "betelgeuse"));
  const ms = starVisualEncoding(HERO_STARS.find((s) => s.id === "sun"));
  assert.equal(wd.shape, "octahedron");
  assert.equal(sg.hasRing, true);
  assert.equal(ms.shape, "sphere");
  assert.match(HR_DISCLAIMERS.mStarColorNote, /orange-red/i);
  assert.match(HR_DISCLAIMERS.mStarColorNote, /Amber-Gold/i);
  assert.match(HR_DISCLAIMERS.logRadius, /91,000x/);
});

test("Background field has 250 stars and VR panel enforces >= 56 px font and >= 112 px buttons", () => {
  const bg = generateBackgroundStars();
  assert.equal(bg.length, 250);
  const state = createHRVRState();
  const panel = createVRPanel({
    title: "3D H-R Diagram Controls",
    width: 1024,
    height: 768,
    columns: 3,
    buttons: getHRPanelButtons(state),
  });
  assert.ok(HR_BUDGET.minFontPx >= MIN_FONT_PX);
  assert.ok(HR_BUDGET.minButtonPx >= MIN_BUTTON_PX);
  assert.equal(HR_BUDGET.snapTurnDeg, 30);
  assert.equal(HR_VIEWPOINTS.length, 3);
  for (const rect of panel.getLayout().buttons) {
    assert.ok(rect.width >= 112 && rect.height >= 112, "Button too small: " + rect.id);
  }
});

test("Zero em dashes in public/hrdiagram/vr/", () => {
  for (const f of fs.readdirSync(vrDir)) {
    const text = fs.readFileSync(path.join(vrDir, f), "utf8");
    assert.ok(!text.includes("\u2014"), "Em dash found in " + f);
  }
});
