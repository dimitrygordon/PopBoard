// Gravity Well Sandbox VR: Kepler's three laws from the integrator the headset runs (gw-physics.js), headless.
//   node --test tests/gravity-well-physics.test.mjs
// (a) an orbit closes: over 20 orbits the perihelion angle and the semi-major axis drift under 0.5 percent
// (b) equal areas in equal times within 1 percent
// (c) T^2 is proportional to a^3 within 1 percent across 3 orbits
import test from "node:test";
import assert from "node:assert/strict";
import * as P from "../public/gravity-well/gw-physics.js";
import { PHYS, THROW, SHEET, SUNS, LIMITS, MARBLE_ORDER, CHIME } from "../public/gravity-well/gw-config.js";

const TAU = Math.PI * 2, H = 1 / PHYS.hz;
const GM = PHYS.gmPerMass * SUNS.medium.playMass, RS = SUNS.medium.radius;
/** A body at perihelion rp with eccentricity e (perihelion on +x, moving +z). */
function atPerihelion(rp, e, gm = GM, rot = 0) {
  const v = Math.sqrt(gm * (1 + e) / rp), c = Math.cos(rot), s = Math.sin(rot);
  return { x: rp * c, z: rp * s, vx: -v * s, vz: v * c };
}
/** Integrate with the sandbox's own step and record perihelion passages (by r minimum) and lap times (by angle). */
function run(b, gm, orbits) {
  const el0 = P.elements(b, gm), T = el0.period, steps = Math.ceil(orbits * T / H) + 4;
  const peri = [], laps = []; let acc = 0, th = Math.atan2(b.z, b.x), rPrev2 = Infinity, rPrev1 = Math.hypot(b.x, b.z), rmin = Infinity, rmax = 0;
  const prev = { ...b }; let t = 0;
  for (let i = 0; i < steps; i++) {
    Object.assign(prev, b); P.advance(b, gm, H, RS); t += H;
    const r = Math.hypot(b.x, b.z); rmin = Math.min(rmin, r); rmax = Math.max(rmax, r);
    if (rPrev1 < rPrev2 && rPrev1 <= r) peri.push({ t: t - H, omega: Math.atan2(prev.z, prev.x), el: P.elements(prev, gm) });
    rPrev2 = rPrev1; rPrev1 = r;
    const nth = Math.atan2(b.z, b.x), d = Math.atan2(Math.sin(nth - th), Math.cos(nth - th)); const before = acc; acc += d; th = nth;
    if (Math.floor(acc / TAU) > Math.floor(before / TAU)) laps.push(t - H + H * ((Math.floor(acc / TAU) * TAU - before) / d));
  }
  return { el0, T, peri, laps, rmin, rmax, end: P.elements(b, gm) };
}

test("(a) an eccentric orbit closes: 20 orbits, perihelion angle and semi-major axis drift under 0.5 percent", () => {
  for (const [rp, e] of [[0.2, 0.5], [0.3, 0.2], [0.16, 0.65]]) {
    const b = atPerihelion(rp, e); const R = run(b, GM, 20);
    assert.equal(P.substepsFor(rp, GM, H), 1, "these orbits run the plain fixed step");
    const da = Math.abs(R.end.a - R.el0.a) / R.el0.a;
    let dOmega = 0; for (const p of R.peri) dOmega = Math.max(dOmega, Math.abs(Math.atan2(Math.sin(p.el.omega - R.el0.omega), Math.cos(p.el.omega - R.el0.omega))));
    const dOmegaFrac = dOmega / TAU;
    assert.ok(R.peri.length >= 20, "saw 20 perihelion passages, got " + R.peri.length);
    assert.ok(da < 0.005, `a drift ${da} (rp ${rp}, e ${e})`);
    assert.ok(dOmegaFrac < 0.005, `perihelion angle drift ${dOmega} rad = ${dOmegaFrac} of a turn (rp ${rp}, e ${e})`);
    // the closed ellipse stays on the sheet at the radii Kepler predicts
    assert.ok(Math.abs(R.rmin - rp) / rp < 0.002 && Math.abs(R.rmax - R.el0.apo) / R.el0.apo < 0.002);
    console.log(`(a) rp ${rp} e ${e}: a drift ${(da * 100).toExponential(2)} %, perihelion drift ${(dOmegaFrac * 100).toExponential(2)} % of a turn over ${R.peri.length} orbits`);
  }
});

test("(a') a comet loop that dips close to the sun (adaptive substeps) still closes", () => {
  const b = atPerihelion(0.13, 0.7, PHYS.gmPerMass * SUNS.light.playMass); const gm = PHYS.gmPerMass * SUNS.light.playMass;
  const R = run(b, gm, 20); const da = Math.abs(R.end.a - R.el0.a) / R.el0.a;
  const dO = Math.abs(Math.atan2(Math.sin(R.end.omega - R.el0.omega), Math.cos(R.end.omega - R.el0.omega))) / TAU;
  assert.ok(da < 0.005 && dO < 0.005, `a ${da} omega ${dO}`);
  console.log(`(a') comet e 0.7: a drift ${(da * 100).toExponential(2)} %, perihelion drift ${(dO * 100).toExponential(2)} %`);
});

test("(b) equal areas in equal times within 1 percent (near the sun and far out)", () => {
  const b = atPerihelion(0.18, 0.6); const T = P.elements(b, GM).period;
  const slice = T / 12, n = Math.round(slice / H); const areas = [];
  for (let k = 0; k < 24; k++) {
    let A = 0;
    for (let i = 0; i < n; i++) { const x0 = b.x, z0 = b.z; P.advance(b, GM, H, RS); A += 0.5 * Math.abs(x0 * b.z - z0 * b.x); }
    areas.push(A);
  }
  const mean = areas.reduce((s, a) => s + a, 0) / areas.length;
  const worst = Math.max(...areas.map((a) => Math.abs(a - mean) / mean));
  assert.ok(worst < 0.01, "worst slice " + worst);
  // the fans really are different shapes: fat and short near the sun, long and skinny far out
  console.log(`(b) 24 slices of T/12 on e 0.6: worst area deviation ${(worst * 100).toFixed(4)} %`);
});

test("(c) T^2 / a^3 is the same constant (4 pi^2 / GM) within 1 percent across 3 orbits", () => {
  const ks = [];
  for (const [rp, e] of [[0.12, 0.1], [0.2, 0.45], [0.3, 0.3]]) {
    const R = run(atPerihelion(rp, e), GM, 3);
    const T = (R.laps[2] - R.laps[0]) / 2;          // measured lap period, from the angle the sandbox uses for chimes
    const a = (R.rmin + R.rmax) / 2;                // measured semi-major axis, from the path
    ks.push(T * T / (a ** 3));
  }
  const k0 = TAU * TAU / GM;
  for (const k of ks) assert.ok(Math.abs(k - k0) / k0 < 0.01, `T^2/a^3 ${k} vs ${k0}`);
  const spread = (Math.max(...ks) - Math.min(...ks)) / k0;
  assert.ok(spread < 0.01);
  console.log(`(c) T^2/a^3 = ${ks.map((k) => k.toFixed(3)).join(", ")} (theory ${k0.toFixed(3)}), spread ${(spread * 100).toFixed(4)} %`);
});

test("angular momentum is conserved exactly by the leapfrog (central force)", () => {
  const b = atPerihelion(0.2, 0.5); const h0 = b.x * b.vz - b.z * b.vx;
  for (let i = 0; i < 20000; i++) P.advance(b, GM, H, RS);
  assert.ok(Math.abs((b.x * b.vz - b.z * b.vx) - h0) / h0 < 1e-10);
});

test("inverse square outside the sun, softened only inside its radius", () => {
  const [ax] = P.accel(0.4, 0, GM, RS); assert.ok(Math.abs(ax + GM / 0.16) < 1e-12);
  const [a1] = P.accel(RS, 0, GM, RS), [a2] = P.accel(RS * (1 - 1e-9), 0, GM, RS); assert.ok(Math.abs(a1 - a2) / Math.abs(a1) < 1e-6, "continuous at the sun's surface");
  assert.ok(Number.isFinite(P.accel(0, 0, GM, RS)[0]));
  assert.equal(P.substepsFor(0.3, GM, H), 1); assert.ok(P.substepsFor(0.02, GM, H) > 1, "subdivides close to the sun");
});

test("throw mapping: gentle sideways flicks give near circles, hard throws long loops, all bound and inside the rim", () => {
  const r0 = 0.4, vc = Math.sqrt(GM / r0);
  const gentle = P.releaseVelocity(0, vc / THROW.gainXR, r0, 0, GM, THROW.gainXR);
  const eg = P.elements({ x: r0, z: 0, vx: gentle[0], vz: gentle[1] }, GM); assert.ok(eg.e < 0.05, "gentle flick at circle speed stays a near circle: e " + eg.e);
  for (const hand of [0.2, 0.5, 0.8, 1.2, 2, 3, 6, 12]) for (const ang of [0, 0.5, 1.2, 2.4, Math.PI]) for (const rr of [0.2, 0.35, 0.55, 0.7]) {
    const v = P.releaseVelocity(hand * Math.cos(ang + Math.PI / 2), hand * Math.sin(ang + Math.PI / 2), rr, 0, GM, THROW.gainXR);
    const el = P.elements({ x: rr, z: 0, vx: v[0], vz: v[1] }, GM);
    assert.ok(el.a < Infinity && el.apo <= Math.max(THROW.apoCap, rr * 1.02) + 1e-6, `hand ${hand} ang ${ang} r ${rr}: apo ${el.apo}`);
  }
  const hard = P.releaseVelocity(0, 6, 0.2, 0, GM, THROW.gainXR); const eh = P.elements({ x: 0.2, z: 0, vx: hard[0], vz: hard[1] }, GM);
  assert.ok(eh.e > 0.5, "hard throw from near the sun gives a long comet loop: e " + eh.e);
  assert.deepEqual(P.releaseVelocity(0.001, 0, 0.3, 0, GM), [0, 0], "a held-still release is a set-down");
});

test("sandbox: laps chime once per orbit, inner orbits ring higher, the cap fades the oldest, edge and sun remove", () => {
  const S = P.createSim(); const gm = P.gm(S);
  const add = (r, e) => { const m = P.spawnHeld(S, "earth", r, 0); const v = Math.sqrt(gm * (1 + e) / r); P.release(S, m.id, 0, 1, 1); m.vx = 0; m.vz = v; return m; };
  const inner = add(0.2, 0), outer = add(0.5, 0);
  const Tin = P.elements(inner, gm).period, Tout = P.elements(outer, gm).period;
  for (let t = 0; t < Tout * 3 + 0.05; t += 1 / 72) P.step(S, 1 / 72);
  const ci = S.events.filter((e) => e.id === inner.id), co = S.events.filter((e) => e.id === outer.id);
  assert.equal(co.length, 3); assert.equal(ci.length, Math.floor((Tout * 3 + 0.05) / Tin));
  assert.ok(ci[0].freq > co[0].freq, "inner orbit is the higher note");
  let last = Infinity; for (let a = CHIME.aHigh; a <= CHIME.aLow; a += 0.01) { const f = P.chimeFreq(a); assert.ok(f <= last + 1e-9); last = f; }
  // cap: 12 live, the 13th fades the oldest
  for (let i = 0; i < 12; i++) add(0.3 + i * 0.01, 0);
  assert.equal(P.liveMarbles(S).length, LIMITS.maxActive);
  // edge: a marble set past the rim fades; a dropped marble falls into the sun and fades
  const d = P.spawnHeld(S, "moon", 0.3, 0); P.release(S, d.id, 0, 0);
  for (let i = 0; i < 400; i++) P.step(S, 1 / 72);
  assert.ok(!P.marbleById(S, d.id), "fell into the sun and vanished");
  const ed = P.spawnHeld(S, "moon", 0.79, 0); P.release(S, ed.id, 0, 0); ed.vx = 2; for (let i = 0; i < 200; i++) P.step(S, 1 / 72);
  assert.ok(!P.marbleById(S, ed.id), "left the sheet and vanished");
});

test("sun swap and squeeze change GM for live orbits; the well deepens with mass; pause freezes", () => {
  const S = P.createSim(); const d0 = P.targetDepth(S);
  P.setSun(S, "heavy"); assert.ok(Math.abs(P.targetDepth(S) - SHEET.maxDepth) < 1e-9, "heavy sun: 0.30 m well");
  for (let i = 0; i < 300; i++) P.step(S, 1 / 72);
  assert.ok(S.depth > d0 * 1.9);
  P.nudgeSun(S, 1); assert.ok(P.targetDepth(S) <= SHEET.depthCap);
  P.setSun(S, "light"); P.nudgeSun(S, -1); assert.ok(P.gm(S) > 0 && P.targetDepth(S) < d0);
  P.setPaused(S, true); const t = S.t; P.step(S, 0.1); assert.equal(S.t, t);
  assert.ok(P.wellShape(0, 0.1) === 1 && P.wellShape(SHEET.radius, 0.1) === 0);
  assert.equal(MARBLE_ORDER.length, 8);
});

test("wedges: one fan per fixed slice of time per marble, alternating, and they clear when switched off", () => {
  const S = P.createSim(); P.setWedges(S, true);
  const m = P.spawnHeld(S, "mars", 0.3, 0); P.release(S, m.id, 0, 1); m.vx = 0; m.vz = Math.sqrt(P.gm(S) / 0.3);
  for (let i = 0; i < 72 * 2; i++) P.step(S, 1 / 72);
  const ws = S.wedges.filter((w) => w.marble === m.id); assert.ok(ws.length >= 3 && ws.length <= 5, "wedges " + ws.length);
  for (let i = 1; i < ws.length; i++) assert.equal(ws[i].k, ws[i - 1].k + 1);
  P.setWedges(S, false); assert.equal(S.wedges.length, 0);
});
