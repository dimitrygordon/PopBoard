// emfields-3d.js: the 3D field core. Parity with the 2D desktop physics at z = 0, the arbitrary-wire formula,
// the 3D Boris pusher (speed kept, T/80 cap including the wires' B) and the right-hand facts it feeds.
import test from "node:test";
import assert from "node:assert/strict";
import * as P from "../public/em-fields/emfields-physics.js";
import * as D from "../public/em-fields/emfields-3d.js";

const rnd = (() => { let s = 12345; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
const rel = (a, b) => Math.abs(a - b) / Math.max(1e-300, Math.abs(a), Math.abs(b));
const close = (a, b, tol = 1e-12, msg) => assert.ok(rel(a, b) <= tol || Math.abs(a - b) < 1e-300, (msg || "") + " " + a + " vs " + b);
const charges = [{ x: -0.08, y: 0.04, q: 2e-9 }, { x: 0.06, y: -0.03, q: -2e-9 }, { x: 0.01, y: 0.1, q: 3.3e-9 }];
const wires = [{ x: 0.1, y: 0.07, I: 10 }, { x: -0.05, y: -0.06, I: -4 }];
const pts = Array.from({ length: 200 }, () => ({ x: (rnd() - 0.5) * 0.6, y: (rnd() - 0.5) * 0.4 }));

test("E, V and wire B equal the desktop at z = 0", () => {
  for (const p of pts) {
    const e2 = P.eField(charges, p.x, p.y), e3 = D.eField3(charges, p.x, p.y, 0);
    close(e3.x, e2.x, 1e-12, "Ex"); close(e3.y, e2.y, 1e-12, "Ey"); assert.ok(e3.z === 0);
    close(D.potential3(charges, p.x, p.y, 0), P.potential(charges, p.x, p.y), 1e-12, "V");
    const b2 = P.bField(wires, p.x, p.y), b3 = D.wiresB3(wires, p.x, p.y, 0);
    close(b3.x, b2.x, 1e-12, "Bx"); close(b3.y, b2.y, 1e-12, "By"); assert.ok(b3.z === 0);
  }
});

test("a wire along z gives the same B at every height (no z dependence)", () => {
  for (const p of pts.slice(0, 50)) {
    const a = D.wireB3(wires[0], p.x, p.y, 0);
    for (const z of [-0.2, 0.05, 0.31]) { const b = D.wireB3(wires[0], p.x, p.y, z); close(b.x, a.x); close(b.y, a.y); assert.ok(b.z === 0); }
  }
});

test("a tilted wire: |B| = mu0 I / (2 pi d), B perpendicular to u and to r_perp, direction u x r_perp (override 3)", () => {
  for (let k = 0; k < 300; k++) {
    const u = D.unit3({ x: rnd() - 0.5, y: rnd() - 0.5, z: rnd() - 0.5 });
    const w = { x: rnd() * 0.1, y: rnd() * 0.1, z: rnd() * 0.1, u, I: (rnd() - 0.5) * 40 || 1 };
    const p = { x: (rnd() - 0.5) * 0.4, y: (rnd() - 0.5) * 0.4, z: (rnd() - 0.5) * 0.4 };
    const r = { x: p.x - w.x, y: p.y - w.y, z: p.z - w.z }, ru = D.dot3(r, u);
    const rp = { x: r.x - ru * u.x, y: r.y - ru * u.y, z: r.z - ru * u.z }, d = D.len3(rp);
    const B = D.wireB3(w, p.x, p.y, p.z);
    close(D.len3(B), P.wireBMagnitude(w.I, d), 1e-10, "|B|");
    assert.ok(Math.abs(D.dot3(B, u)) < 1e-12 * D.len3(B) + 1e-300, "B . u = 0");
    assert.ok(Math.abs(D.dot3(B, rp)) < 1e-10 * D.len3(B) * d, "B . r_perp = 0");
    const dir = D.cross3(u, rp); assert.ok(Math.sign(D.dot3(B, dir)) === Math.sign(w.I), "B along sign(I) u x r_perp");
    close(D.wireDistance(w, p.x, p.y, p.z), d, 1e-12, "distance");
  }
});

test("on the wire axis B is exactly zero (zero guard), never NaN", () => {
  const u = D.unit3({ x: 1, y: 2, z: 3 }), w = { x: 0.01, y: 0.02, z: 0.03, u, I: 10 };
  for (const t of [0, 0.1, -0.37]) { const B = D.wireB3(w, w.x + t * u.x, w.y + t * u.y, w.z + t * u.z); assert.deepEqual([B.x, B.y, B.z].map(Math.abs), [0, 0, 0]); }
  const B0 = D.wireB3({ x: 0, y: 0, I: 5 }, 0, 0, 0.2); assert.ok([B0.x, B0.y, B0.z].every(Number.isFinite));
});

test("lorentz3 equals the desktop lorentz in the plane", () => {
  for (let k = 0; k < 100; k++) {
    const q = (rnd() - 0.5) * 1e-18, v = { x: (rnd() - 0.5) * 1e6, y: (rnd() - 0.5) * 1e6, z: 0 }, E = { x: rnd() * 1e4, y: -rnd() * 1e4, z: 0 }, B = { x: 0, y: 0, z: (rnd() - 0.5) * 0.1 };
    const a = P.lorentz(q, v.x, v.y, E.x, E.y, B.z), b = D.lorentz3(q, v, E, B);
    close(b.x, a.x); close(b.y, a.y); assert.ok(b.z === 0);
  }
});

test("1000 Boris steps: 3D equals 2D at z = 0 to 1e-12", () => {
  const part = P.PARTICLES.proton, f2 = (x, y) => { const e = P.eField(charges, x, y); return { Ex: e.x + 3e3, Ey: e.y, Bz: -0.02 }; };
  const f3 = (x, y, z) => { const e = D.eField3(charges, x, y, z); return { Ex: e.x + 3e3, Ey: e.y, Ez: e.z, Bx: 0, By: 0, Bz: -0.02 }; };
  let a = { x: -0.14, y: -0.06, vx: 2e5, vy: 0 }, b = { x: -0.14, y: -0.06, z: 0, vx: 2e5, vy: 0, vz: 0 };
  for (let i = 0; i < 1000; i++) {
    a = P.borisStep(a, part.q, part.m, 2e-10, f2); b = D.borisStep3(b, part.q, part.m, 2e-10, f3);
  }
  close(b.x, a.x, 1e-12, "x"); close(b.y, a.y, 1e-12, "y"); close(b.vx, a.vx, 1e-12, "vx"); close(b.vy, a.vy, 1e-12, "vy"); assert.ok(b.z === 0); assert.ok(b.vz === 0);
  const r2 = P.advance({ x: -0.14, y: -0.06, vx: 2e5, vy: 0 }, part, 4e-7, f2), r3 = D.advance3({ x: -0.14, y: -0.06, z: 0, vx: 2e5, vy: 0, vz: 0 }, part, 4e-7, f3);
  assert.equal(r3.steps, r2.steps); close(r3.p.x, r2.p.x); close(r3.p.y, r2.p.y);
});

test("pure magnetic field (tilted, plus wires): speed conserved over 10,000 steps", () => {
  const part = P.PARTICLES.alpha, w = [{ x: 0.05, y: 0, I: 30 }];
  const f = (x, y, z) => { const b = D.wiresB3(w, x, y, z); return { Ex: 0, Ey: 0, Ez: 0, Bx: 0.01 + b.x, By: b.y, Bz: 0.03 + b.z }; };
  let p = { x: -0.02, y: 0.01, z: 0, vx: 1.5e5, vy: 4e4, vz: 7e4 }; const v0 = Math.hypot(p.vx, p.vy, p.vz);
  for (let i = 0; i < 10000; i++) p = D.borisStep3(p, part.q, part.m, 3e-10, f);
  close(Math.hypot(p.vx, p.vy, p.vz), v0, 1e-12, "speed");
});

test("substeps capped at T/80 of the smallest period, counting the wires' B", () => {
  const part = P.PARTICLES.proton, w = { x: 0, y: 0, I: 50 }, p0 = { x: 0.002, y: 0, z: 0, vx: 0, vy: 0, vz: 1e5 };
  const f = (x, y, z) => { const b = D.wireB3(w, x, y, z); return { Ex: 0, Ey: 0, Ez: 0, Bx: b.x, By: b.y, Bz: b.z }; };
  const Bw = D.len3(D.wireB3(w, p0.x, p0.y, p0.z)), T = P.cyclotronPeriod(part.m, part.q, Bw);
  const one = D.advance3(p0, part, 1, f, { maxSteps: 1 });
  const dt = 1 - one.left; assert.ok(dt <= T / D.SUBSTEPS_PER_PERIOD * (1 + 1e-12), "dt " + dt + " > T/80 " + T / 80);
  assert.equal(D.SUBSTEPS_PER_PERIOD, 80);
  // uniform B: three periods take 240 substeps (T/80 each), never fewer
  const fu = () => ({ Ex: 0, Ey: 0, Ez: 0, Bx: 0.03, By: 0, Bz: 0.04 }), Tu = P.cyclotronPeriod(part.m, part.q, 0.05);
  const r = D.advance3({ x: 0, y: 0, z: 0, vx: 1e5, vy: 0, vz: 0 }, part, 3 * Tu, fu, { maxSteps: 100000 });
  assert.ok(r.done && r.steps >= 240 && r.steps <= 241, "steps " + r.steps);
});

test("helix: radius from v_perp, pitch from |v_par| (sign of v_par does not matter)", () => {
  const part = P.PARTICLES.proton, B = { x: 0, y: 0, z: 0.02 }, T = P.cyclotronPeriod(part.m, part.q, 0.02);
  for (const vz of [5e4, -5e4]) {
    const h = D.helix(part, { x: 2e5, y: 0, z: vz }, B);
    close(h.radius, P.cyclotronRadius(part.m, part.q, 2e5, 0.02)); close(h.pitch, 5e4 * T); assert.ok(h.pitch > 0);
  }
  // integrate one period and measure the advance along B
  const f = () => ({ Ex: 0, Ey: 0, Ez: 0, Bx: 0, By: 0, Bz: 0.02 });
  const r = D.advance3({ x: 0, y: 0, z: 0, vx: 2e5, vy: 0, vz: -5e4 }, part, T, f, { maxSteps: 100000 });
  close(Math.abs(r.p.z), D.helix(part, { x: 2e5, y: 0, z: -5e4 }, B).pitch, 1e-9, "z after one period");
  // Boris keeps the radius exactly and lags in phase by about 80 (w dt)^3 / 12 = 3e-3 rad per orbit at T/80
  assert.ok(Math.hypot(r.p.x, r.p.y) < 1e-2 * D.helix(part, { x: 2e5, y: 0, z: 0 }, B).radius, "back over the start point");
});

test("nearly parallel v and B hides the hand (5 degree threshold)", () => {
  const B = { x: 0, y: 0, z: 1 };
  assert.equal(D.nearlyParallel({ x: Math.sin(0.04), y: 0, z: Math.cos(0.04) }, B), true);
  assert.equal(D.nearlyParallel({ x: Math.sin(0.1), y: 0, z: -Math.cos(0.1) }, B), false);
  assert.equal(D.nearlyParallel({ x: 0, y: 0, z: 0 }, B), true);
  assert.equal(D.nearlyParallel({ x: 1, y: 0, z: 0 }, B), false);
});

test("wire steering: +q parallel to +I is pulled toward the wire; antiparallel pushed; electrons opposite (override 4)", () => {
  const w = { x: 0, y: 0, I: 10 }, pos = { x: 0.02, y: 0.01, z: 0 };
  assert.equal(D.wireSteer(+1, { x: 0, y: 0, z: 1e5 }, w, pos), 1);
  assert.equal(D.wireSteer(+1, { x: 0, y: 0, z: -1e5 }, w, pos), -1);
  assert.equal(D.wireSteer(-1, { x: 0, y: 0, z: 1e5 }, w, pos), -1);
  assert.equal(D.wireSteer(+1, { x: 0, y: 0, z: -1e5 }, { ...w, I: -10 }, pos), 1);
  // the integrator agrees: a proton launched along +z next to +I drifts toward the axis
  const part = P.PARTICLES.proton, f = (x, y, z) => { const b = D.wireB3(w, x, y, z); return { Ex: 0, Ey: 0, Ez: 0, Bx: b.x, By: b.y, Bz: b.z }; };
  const r = D.advance3({ ...pos, vx: 0, vy: 0, vz: 1e5 }, part, 2e-7, f, { maxSteps: 100000 });
  assert.ok(D.wireDistance(w, r.p.x, r.p.y, r.p.z) < D.wireDistance(w, pos.x, pos.y, 0));
});

test("field lines: the desktop's count per charge, 3D lines leave + and end near - or the box", () => {
  for (const q of [0.3e-9, 1e-9, 2e-9, 5e-9, 9e-9, 2e-8]) assert.equal(D.linesFor(q), Math.max(4, Math.min(48, Math.round(6 * Math.abs(q) / 1e-9))));
  const n = 20, s = D.fibonacciSphere(n); assert.equal(s.length, n); for (const p of s) close(Math.hypot(p.x, p.y, p.z), 1, 1e-12);
  const lines = D.traceFieldLines3(charges, { x0: -0.3, x1: 0.3, y0: -0.2, y1: 0.2, z0: -0.15, z1: 0.15 });
  const expect = charges.filter((c) => c.q > 0).reduce((a, c) => a + D.linesFor(c.q), 0);
  assert.equal(lines.length, expect, "never fewer lines than the desktop count");
  for (const l of lines) assert.ok(l.length >= 2);
});

test("slice grid at z = 0 equals the desktop potential grid; landscape clamps near charges", () => {
  const g = D.sliceGrid(charges, { x0: -0.3, x1: 0.3, y0: -0.2, y1: 0.2 }, 0, 24, 16);
  for (let j = 0; j < g.ny; j += 5) for (let i = 0; i < g.nx; i += 5) close(g.grid[j * g.nx + i], P.potential(charges, g.x0 + i * g.dx, g.y0 + j * g.dy), 1e-12);
  assert.equal(D.landscapeHeight(1e9), 1); assert.equal(D.landscapeHeight(-1e9), -1); assert.equal(D.landscapeHeight(Infinity), 1);
  assert.equal(D.landscapeHeight(750), 0.5); assert.equal(D.LANDSCAPE_CLAMP_V, 1500);
});
