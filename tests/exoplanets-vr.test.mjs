import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import * as X from "../public/exoplanets-physics.js";
import * as S from "../public/exoplanets/vr/exo-vr-system.js";
import * as L from "../public/exoplanets/vr/exo-vr-panel-layout.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pub = (f) => readFileSync(join(root, "public", f), "utf8");
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, (msg || "") + " " + a + " vs " + b);

test("Tesla Q4: 180 deg Y rotation matrix has det +1 and maps axes", () => {
  assert.equal(S.det3(S.Y180_ROTATION), 1);
  const p = S.physToTable(1.5, -0.4, 2.2);
  assert.deepEqual(p, { x: -1.5, y: -0.4, z: -2.2 });
  const v = S.physVelToTable(3, 4, 5);
  assert.deepEqual(v, { vx: -3, vy: 4, vz: -5 });
});

test("inFront === true maps toward +Z telescope; rv > 0 maps toward -Z recession", () => {
  const target = S.buildSandboxTarget("hot-jupiter", { incDeg: 90 });
  const o = target.orbits[0];
  const mid = X.orbitState(o, o.t0);
  assert.equal(mid.inFront, true);
  assert.ok(mid.planet.z < 0, "physics planet z negative when in front of -Z observer");
  const mapped = S.mapOrbitState(mid);
  assert.ok(mapped.planet.z > 0, "VR planet sits on +Z telescope side at mid-transit");
  near(mapped.planet.z, -mid.planet.z, 1e-12);
  near(mapped.planet.x, -mid.planet.x, 1e-12);
  near(mapped.planet.y, mid.planet.y, 1e-12);

  let recede = null;
  for (let t = 0; t < o.period; t += o.period / 200) {
    const s = X.orbitState(o, t);
    if (s.rv > 0.2 * o.K) { recede = s; break; }
  }
  assert.ok(recede, "found receding sample");
  const m2 = S.mapOrbitState(recede);
  assert.ok(recede.star.vz > 0);
  assert.ok(m2.star.vz < 0, "rv > 0 moves star toward -Z, away from +Z telescope");
});

test("right-handed orbital sense preserved (cross product sign)", () => {
  const target = S.buildSandboxTarget("hot-jupiter");
  const o = target.orbits[0];
  const a = S.mapOrbitState(X.orbitState(o, o.t0));
  const b = S.mapOrbitState(X.orbitState(o, o.t0 + o.period * 0.05));
  const crossPhys = X.orbitState(o, o.t0).planet.x * X.orbitState(o, o.t0 + o.period * 0.05).planet.z
    - X.orbitState(o, o.t0).planet.z * X.orbitState(o, o.t0 + o.period * 0.05).planet.x;
  const crossVr = a.planet.x * b.planet.z - a.planet.z * b.planet.x;
  assert.equal(Math.sign(crossVr), Math.sign(crossPhys));
});

test("Earth-Sun default true k ratio 0.00917 and 84.1 ppm (Tesla Q5)", () => {
  const k = X.R_EARTH / X.R_SUN;
  near(k, 0.00917, 5e-5);
  near(k * k * 1e6, 84.1, 0.2);
  const target = S.buildSandboxTarget("earth-sun");
  const d = S.derivedSandbox(target, target.orbits[0].t0);
  near(d.k, k, 1e-12);
  near(d.earthDepthPpm, 84.1, 0.2);
  const html = pub("exoplanets/vr/exo-vr-panel-layout.js");
  assert.match(html, /1x True k/);
  assert.match(html, /3x Magnified/);
  const vr = pub("exoplanets/vr/exo-vr.js");
  assert.match(vr, /trueK: true/);
});

test("five sandbox presets build and transitDeficit matches physics", () => {
  for (const id of ["hot-jupiter", "warm-neptune", "earth-sun", "trappist-1e", "eclipsing-binary"]) {
    const t = S.buildSandboxTarget(id);
    assert.ok(t.orbits[0].a > 0, id);
    const d = S.derivedSandbox(t, t.orbits[0].t0);
    assert.ok(Number.isFinite(d.K), id);
    const k = t.orbits[0].radius / t.orbits[0].Rs;
    const deficit = X.transitDeficit(0, k, 0, 0);
    near(deficit, k * k, 1e-12, id);
  }
  const hj = S.buildSandboxTarget("hot-jupiter");
  const depth = 1 - X.modelFlux(hj, hj.orbits[0].t0);
  assert.ok(depth > 0.005 && depth < 0.03, "hot Jupiter depth ~1%");
});

test("inclination transit threshold b < 1 + k", () => {
  const edge = S.buildSandboxTarget("hot-jupiter", { incDeg: 90 });
  assert.equal(X.transits(edge.orbits[0]), true);
  const face = S.buildSandboxTarget("hot-jupiter", { incDeg: 60 });
  const k = face.orbits[0].radius / face.orbits[0].Rs;
  assert.ok(X.impactParameter(face.orbits[0]) > 1 + k);
  assert.equal(X.transits(face.orbits[0]), false);
});

test("HUD layout floors, snap turn, budget, HTML hook", () => {
  const sand = L.layoutConsole({ mode: "sandbox", equationsOpen: false, trueK: true, playing: true, showHZ: true });
  const myst = L.layoutConsole({ mode: "mystery", equationsOpen: false, playing: false });
  assert.ok(L.layoutMeetsFloors(sand), "sandbox layout");
  assert.ok(L.layoutMeetsFloors(myst), "mystery layout");
  assert.equal(sand.equationsOpen, false);
  assert.equal(L.SNAP_TURN_DEG, 30);
  assert.equal(L.ALLOW_SMOOTH_YAW, false);
  assert.equal(L.DRAW_CALL_BUDGET, 80);
  assert.equal(L.TRIANGLE_BUDGET, 50000);
  const html = pub("study-exoplanets.html");
  assert.match(html, /id="enterVrBtn"/);
  assert.match(html, /exoplanets\/vr\/exo-vr\.js/);
  const vr = pub("exoplanets/vr/exo-vr.js");
  assert.match(vr, /__POPBOARD_XRSIM__/);
  assert.match(vr, /shared\/vr-kit/);
});

test("hygiene: zero em dashes in Track J exoplanet files", () => {
  const files = [
    ...readdirSync(join(root, "public", "exoplanets", "vr")).map((n) => "exoplanets/vr/" + n),
  ];
  for (const f of files) assert.doesNotMatch(pub(f), /\u2014/, f);
  const html = pub("study-exoplanets.html");
  const idx = html.indexOf("enterVrBtn");
  assert.ok(idx >= 0);
  assert.doesNotMatch(html.slice(idx, idx + 800), /\u2014/);
  assert.doesNotMatch(readFileSync(fileURLToPath(import.meta.url), "utf8"), /\u2014/);
});
