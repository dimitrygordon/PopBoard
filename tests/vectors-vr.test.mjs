import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import * as M from "../public/vectors/vr/vec-vr-model.js";
import * as L from "../public/vectors/vr/vec-vr-panel-layout.js";
import { fitWrappedText, wrapTextLines } from "../public/vectors/vr/vec-vr-panels.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pub = (f) => readFileSync(join(root, "public", f), "utf8");
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, (msg || "") + " " + a + " vs " + b);

test("3-4-5 Right: 50.0000 N @ 53.13 deg, equilibrant 233.13 deg", () => {
  const forces = M.PRESETS.right345.forces;
  const sum = M.sumForces(forces);
  near(sum.mag, 50, 1e-9);
  assert.equal(sum.mag.toFixed(4), "50.0000");
  near(sum.deg, 53.13, 0.005);
  const eq = M.equilibrant(forces);
  near(eq.deg, 233.13, 0.005);
  near(eq.mag, 50, 1e-9);
});

test("120-deg Symmetric: |sum F| = 0.0000 N", () => {
  const sum = M.sumForces(M.PRESETS.symmetric120.forces);
  near(sum.mag, 0, 1e-12);
  assert.equal(sum.mag.toFixed(4), "0.0000");
});

test("Asymmetric Lab: |R| = 32.1455 N @ 100.68 deg, A dot B, |A x B|", () => {
  const forces = M.PRESETS.asymmetric.forces;
  const sum = M.sumForces(forces);
  near(sum.mag, 32.1455, 5e-5);
  near(sum.deg, 100.68, 0.005);
  const A = M.components(20, 20);
  const B = M.components(35, 135);
  near(M.dot(A, B), -295.8328, 5e-5);
  near(Math.abs(M.crossZ(A, B)), 634.4155, 5e-5);
});

test("force-table equilibrium lock tolerance max(0.2 N, 0.005 * max |Fi|)", () => {
  near(M.lockTolerance([{ mag: 20 }, { mag: 35 }]), 0.2, 1e-15);
  near(M.lockTolerance([{ mag: 80 }, { mag: 10 }]), 0.4, 1e-15);
  const forces = M.PRESETS.right345.forces;
  const eq = M.equilibrant(forces);
  assert.equal(M.isLocked(forces, eq), true);
  assert.equal(M.isLocked(forces, null), false);
});

test("3D cross product pedestal uses right-hand polarity and parallelogram area", () => {
  const A = M.components(20, 20);
  const B = M.components(35, 135);
  const area = M.parallelogramArea(A, B);
  near(area, Math.abs(M.crossZ(A, B)), 1e-12);
  near(area, 20 * 35 * Math.sin((115 * Math.PI) / 180), 1e-9);
  const scene = pub("vectors/vr/vec-vr-scene.js");
  assert.match(scene, /pedestal/);
  const panels = pub("vectors/vr/vec-vr-panels.js");
  assert.match(panels, /Right-hand/);
});

test("HUD layout: font >= 56, hits >= 112, zero overlap, equations collapsed", () => {
  const layout = L.layoutConsole({ equationsOpen: false });
  assert.equal(layout.equationsOpen, false);
  assert.ok(L.layoutMeetsFloors(layout));
  assert.equal(L.MIN_TEXT, 56);
  assert.equal(L.MIN_HIT, 112);
  assert.equal(M.defaultState().equationsOpen, false);
});

test("Quest 3S budget, snap turn, HTML Enter VR hook", () => {
  assert.equal(L.DRAW_CALL_BUDGET, 80);
  assert.equal(L.TRIANGLE_BUDGET, 50000);
  assert.equal(L.SNAP_TURN_DEG, 30);
  assert.equal(L.ALLOW_SMOOTH_YAW, false);
  const html = pub("study-vectors.html");
  assert.match(html, /id="enterVrBtn"/);
  assert.match(html, /vectors\/vr\/vec-vr\.js/);
  assert.match(html, /xrsim/);
  const vr = pub("vectors/vr/vec-vr.js");
  assert.match(vr, /__POPBOARD_XRSIM__/);
  assert.match(vr, /createVRComfort/);
  assert.match(vr, /shared\/vr-kit/);
});

test("hygiene: zero em dashes in Track L vectors VR files and HTML hook", () => {
  const files = [
    ...readdirSync(join(root, "public", "vectors", "vr")).map((n) => "vectors/vr/" + n),
  ];
  for (const f of files) assert.doesNotMatch(pub(f), /\u2014/, f);
  const html = pub("study-vectors.html");
  const btn = html.match(/<button id="enterVrBtn"[\s\S]*?<\/button>/);
  assert.ok(btn, "Enter VR button");
  assert.doesNotMatch(btn[0], /\u2014/, "Enter VR button");
  const hook = html.slice(html.lastIndexOf("<script type=\"module\">"));
  assert.doesNotMatch(hook, /\u2014/, "Enter VR loader");
  const testSrc = readFileSync(fileURLToPath(import.meta.url), "utf8");
  assert.doesNotMatch(testSrc, /\u2014/);
});

test("CC-2: attaches VRInput to locomotion rig, not scene, and removes em/en dashes from HTML", () => {
  const vrSrc = readFileSync(new URL("../public/vectors/vr/vec-vr.js", import.meta.url), "utf8");
  assert.ok(vrSrc.includes("new VRInput(THREE, renderer, rig,"), "VRInput must attach to rig");
  const htmlSrc = readFileSync(new URL("../public/study-vectors.html", import.meta.url), "utf8");
  assert.ok(!/[\u2013\u2014]/.test(htmlSrc), "study-vectors.html must contain zero em/en dashes");
  assert.ok(htmlSrc.includes('href="/study"'), "study-vectors.html must include direct /study link");
});

test("CC-3: self-drawn Vectors VR text stays at or above 56 px and button labels are not squeezed", () => {
  const panels = readFileSync(new URL("../public/vectors/vr/vec-vr-panels.js", import.meta.url), "utf8");
  const fonts = [...panels.matchAll(/ctx\.font = "([^"]+)"/g)].map((m) => m[1]);
  assert.ok(fonts.length >= 3, "panel fonts found");
  assert.match(panels, /Math\.max\(MIN_TEXT/);
  for (const f of fonts) {
    if (!f.includes("px")) continue;
    const m = /(\d+(?:\.\d+)?)px/.exec(f);
    assert.ok(m && Number(m[1]) >= 56, "font below 56 px: " + f);
    const weight = /^(\d{3})\s/.exec(f);
    assert.ok(!weight || Number(weight[1]) >= 500, "font weight below 500: " + f);
  }
  assert.ok(panels.includes("MIN_TEXT"), "button font uses MIN_TEXT");
  assert.doesNotMatch(panels, /fillText\([^)]*,[^)]*,[^)]*,[^)]*\)/, "no fillText maxWidth squeeze");
  const lay = L.layoutConsole({ equationsOpen: true });
  assert.equal(L.layoutMeetsFloors(lay), true);
  for (const b of lay.buttons) assert.ok(b.w >= 200 || !b.id.startsWith("view-"), b.id + " wide enough for 56 px label");
  const views = lay.buttons.filter((b) => b.id.startsWith("view-"));
  assert.equal(views.length, 3);
  for (const b of views) assert.ok(b.w >= 220, b.id);
});

function mockCanvas() {
  return {
    font: "",
    measureText(text) {
      const m = /(\d+(?:\.\d+)?)px/.exec(this.font);
      const px = m ? Number(m[1]) : 56;
      // Conservative width: wider than Chrome system-ui bold at the same px.
      return { width: String(text).length * px * 0.56 };
    },
  };
}

test("every Vectors VR label fits its button rect at 56 px or more", () => {
  const ctx = mockCanvas();
  for (const equationsOpen of [false, true]) {
    const lay = L.layoutConsole({ equationsOpen });
    for (const b of lay.buttons) {
      const fitted = fitWrappedText(ctx, b.label, b.w - 16, L.MIN_TEXT, "700");
      assert.ok(fitted.px >= 56, b.id + " font " + fitted.px);
      assert.ok(fitted.lines.length >= 1, b.id);
      const lh = fitted.px * 1.05;
      assert.ok(fitted.lines.length * lh <= b.h - 8, b.id + " wrapped lines exceed button height");
      for (const line of fitted.lines) {
        const w = ctx.measureText(line).width;
        assert.ok(w <= b.w - 16, b.id + " label '" + line + "' width " + w + " > " + (b.w - 16));
      }
    }
    const hints = ["Point + trigger preset or Lock", "Lock tol max(0.2 N, 0.005 max F)"];
    if (equationsOpen) hints.push("|A x B| = |A||B|sin(phi)");
    for (const hint of hints) {
      const fitted = fitWrappedText(ctx, hint, lay.width - 48, L.MIN_TEXT, "600");
      assert.ok(fitted.px >= 56, hint);
      for (const line of fitted.lines) {
        assert.ok(ctx.measureText(line).width <= lay.width - 48, "hint overflow: " + line);
      }
    }
  }
  const wrapped = wrapTextLines((t) => t.length * 40, "Point + trigger preset or Lock", 200);
  assert.ok(wrapped.length > 1, "long hint wraps instead of shrinking");
});

test("xrsim preview framing pulls the camera back only in preview", () => {
  const src = readFileSync(new URL("../public/vectors/vr/vec-vr.js", import.meta.url), "utf8");
  assert.match(src, /function frameXrsimPreview/);
  assert.match(src, /if \(!sim\) return;/);
  assert.match(src, /setPreviewDolly/);
});
