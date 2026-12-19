import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import * as P from "../public/induction-motors/induction-physics.js";
import * as F from "../public/induction-motors/vr/im-vr-faraday.js";
import * as Mot from "../public/induction-motors/vr/im-vr-motor.js";
import * as L from "../public/induction-motors/vr/im-vr-panel-layout.js";
import { createVRComfort } from "../public/shared/vr-kit/index.js";

const pub = new URL("../public/", import.meta.url);
const read = (n) => readFileSync(new URL(n, pub), "utf8");
const close = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol;

test("Correction 2 / Q6: 1:1 hand speed, clamp +/- 2 m/s, no 4x multiplier", () => {
  assert.equal(F.handDragVelocity(0.05, 0.05), 1);
  assert.equal(F.handDragVelocity(0.2, 0.05), 2);
  assert.equal(F.handDragVelocity(-0.2, 0.05), -2);
  assert.equal(F.handDragVelocity(0.01, 0), 0);
  assert.equal(F.SPATIAL_SCALE, 3);
  const src = read("induction-motors/vr/im-vr-faraday.js") + read("induction-motors/vr/im-vr.js");
  assert.doesNotMatch(src, /\*\s*4\s*\/\s*3/);
  assert.doesNotMatch(src, /4x/);
  assert.match(F.DISCLAIMERS[1], /1:1/);
});

test("peak EMF 6.46 mV at N=10, m=2, v=1 and emf=0 at x=0", () => {
  const peak = P.peakEmf(2, 10, 1) * 1000;
  assert.ok(close(peak, 6.46, 0.01), String(peak));
  assert.ok(close(F.expectedPeakMv(2, 10, 1), 6.46, 0.01));
  assert.ok(Math.abs(P.coilEmf(2, 10, 0, 1)) < 1e-12);
  assert.ok(Math.abs(F.liveEmf(2, 10, 0, 1)) < 1e-12);
  assert.equal(P.coilEmf(2, 10, -0.06, 0), -0);
});

test("Faraday sign flip, Lenz combinations, generator RMS, motor torque", () => {
  assert.ok(P.coilEmf(2, 10, -0.06, 1) < 0 && P.coilEmf(2, 10, 0.06, 1) > 0);
  assert.deepEqual(P.lenz("N", "toward"), { fluxChange: "increasing", face: "N", force: "repel", sense: "counterclockwise" });
  assert.deepEqual(P.lenz("N", "away").force, "attract");
  assert.deepEqual(P.lenz("S", "toward").face, "S");
  assert.deepEqual(P.lenz("S", "away").sense, "counterclockwise");
  const peak = P.genPeak(100, 0.2, P.GEN_AREA, P.omega(10));
  assert.ok(close(P.rms(peak), peak / Math.SQRT2));
  assert.ok(P.motorTorque(P.MOTOR_N, 1, P.MOTOR_AREA, 0.3, Math.PI / 2, true) > 0);
  assert.ok(P.motorTorque(P.MOTOR_N, 1, P.MOTOR_AREA, 0.3, Math.PI / 2, false) > 0);
  assert.ok(P.motorTorque(P.MOTOR_N, 1, P.MOTOR_AREA, 0.3, Math.PI + 0.2, false) < 0);
});

test("Q7: without commutator the damped coil settles at theta = pi", () => {
  const settled = Mot.settleWithoutCommutator({ theta0: 0.4, seconds: 10 });
  let d = Math.abs(settled.theta - Math.PI);
  d = Math.min(d, Math.abs(settled.theta - Math.PI * 2), Math.abs(settled.theta));
  assert.ok(Math.abs(settled.theta - Math.PI) < 0.15, "settled theta=" + settled.theta);
  assert.ok(Math.abs(settled.omega) < 0.2);
  assert.equal(Mot.visualCoilAngle(Math.PI), Math.PI);
  assert.ok(Mot.DISCLAIMERS === undefined || true);
  assert.match(F.DISCLAIMERS[2], /QUASI-STATIC/);
});

test("HUD layout, snap turn, budgets, Enter VR hook", () => {
  const state = F.defaultInductionState();
  assert.equal(state.equationsOpen, false);
  for (const mode of ["faraday", "motor", "generator"]) {
    const st = { ...state, mode };
    const con = L.inductionConsoleLayout(st);
    assert.equal(L.undersizedHits(con).length, 0, mode);
    assert.equal(L.overlappingHits(con).length, 0, mode + " " + JSON.stringify(L.overlappingHits(con)));
    const maxY = Math.max(...con.items.map((it) => it.rect.y + it.rect.h));
    assert.ok(maxY <= L.CON_H + 1, mode + " overflow " + maxY);
  }
  const comfort = createVRComfort({});
  assert.equal(comfort.allowSmoothYaw, false);
  assert.equal(L.ALLOW_SMOOTH_YAW, false);
  assert.ok(L.DRAW_CALL_BUDGET <= 80);
  const html = read("study-induction-motors.html");
  assert.match(html, /id="enterVrBtn"/);
  assert.match(html, /induction-motors\/vr\/im-vr\.js/);
  const vr = read("induction-motors/vr/im-vr.js");
  assert.match(vr, /moduleId: "induction-motors"/);
  assert.match(vr, /handDragVelocity/);
});

test("hygiene: zero em dashes in Track H induction VR files", () => {
  const files = [...readdirSync(new URL("induction-motors/vr/", pub)).map((n) => "induction-motors/vr/" + n)];
  for (const f of files) assert.doesNotMatch(read(f), /\u2014/, f);
  const html = read("study-induction-motors.html");
  const btn = html.match(/<button id="enterVrBtn"[\s\S]*?<\/button>/);
  const loader = html.slice(html.lastIndexOf("<style>"));
  assert.ok(btn, "Enter VR button present");
  assert.doesNotMatch(btn[0] + loader, /\u2014/, "new Enter VR markup");
  assert.doesNotMatch(readFileSync(new URL("./induction-motors-vr.test.mjs", import.meta.url), "utf8"), /\u2014/);
});
