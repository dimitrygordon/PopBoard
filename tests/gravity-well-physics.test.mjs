// Gravity Well Sandbox VR: Kepler's three laws from the integrator the headset runs (gw-physics.js), headless.
//   node --test tests/gravity-well-physics.test.mjs
// (a) an orbit closes: over 20 orbits the perihelion angle and the semi-major axis drift under 0.5 percent
// (b) equal areas in equal times within 1 percent
// (c) T^2 is proportional to a^3 within 1 percent across 3 orbits
import test from "node:test";
import assert from "node:assert/strict";
import * as P from "../public/gravity-well/gw-physics.js";
import { PHYS, THROW, SHEET, SUNS, LIMITS, MARBLE_ORDER, CHIME, WEDGE, TRAIL } from "../public/gravity-well/gw-config.js";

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

test("wedges: eight equal-time slices of one period, and they fade when switched off", () => {
  const S = P.createSim(); P.setWedges(S, true);
  const m = P.spawnHeld(S, "mars", 0.3, 0); P.release(S, m.id, 0, 1); m.vx = 0; m.vz = Math.sqrt(P.gm(S) / 0.3);
  P.step(S, 1 / 72);
  const ws = S.wedges.filter((w) => w.marble === m.id && w.retireT == null);
  assert.equal(ws.length, 8, "wedges " + ws.length);
  assert.deepEqual(ws.map((w) => w.k).sort((a, b) => a - b), [0, 1, 2, 3, 4, 5, 6, 7]);
  P.setWedges(S, false);
  assert.ok(S.wedges.every((w) => w.retireT != null), "toggle off retires the pie");
  for (let i = 0; i < Math.ceil(WEDGE.clear * 72) + 4; i++) P.step(S, 1 / 72);
  assert.equal(S.wedges.length, 0, "fans are gone after the clear time");
});

test("wedges follow only the most recently thrown or grabbed marble; earlier fans fade in about 0.3 s", () => {
  const S = P.createSim(); P.setWedges(S, true);
  const circ = (body, r) => {
    const m = P.spawnHeld(S, body, r, 0); P.release(S, m.id, 0, 1); m.vx = 0; m.vz = Math.sqrt(P.gm(S) / r); return m;
  };
  const a = circ("mars", 0.3);
  for (let i = 0; i < 72 * 2; i++) P.step(S, 1 / 72);
  assert.equal(S.wedges.filter((w) => w.marble === a.id && w.retireT == null).length, 8);
  const b = circ("earth", 0.45);
  assert.equal(S.wedgeFocus, b.id);
  assert.ok(S.wedges.filter((w) => w.marble === a.id).every((w) => w.retireT != null));
  P.step(S, 0.1);
  const fading = S.wedges.filter((w) => w.marble === a.id);
  assert.ok(fading.length > 0, "previous fans are still visible during the short fade");
  for (const w of fading) { const al = P.wedgeAlpha(S, w); assert.ok(al > 0 && al < 1, "fading alpha " + al); }
  for (let i = 0; i < Math.ceil(WEDGE.clear * 72) + 4; i++) P.step(S, 1 / 72);
  assert.equal(S.wedges.filter((w) => w.marble === a.id).length, 0, "previous fans are gone after the clear time");
  for (let i = 0; i < 72; i++) P.step(S, 1 / 72);
  assert.ok(S.wedges.length > 0 && S.wedges.every((w) => w.marble === b.id), "fresh fans only on the new marble");
  // grab switches focus and starts the fade; no new fans while the marble is held
  P.catchMarble(S, a.id);
  assert.equal(S.wedgeFocus, a.id);
  P.step(S, 0.05);
  assert.ok(S.wedges.filter((w) => w.marble === b.id).every((w) => w.retireT != null));
  assert.equal(S.wedges.filter((w) => w.marble === a.id && w.retireT == null).length, 0);
  P.release(S, a.id, 0, 1); a.vx = 0; a.vz = Math.sqrt(P.gm(S) / Math.hypot(a.x, a.z));
  for (let i = 0; i < 72; i++) P.step(S, 1 / 72);
  assert.ok(S.wedges.filter((w) => w.marble === a.id && w.retireT == null).length >= 1);
  // pause freezes the retire fade
  const c = circ("moon", 0.25);
  const retiring = S.wedges.find((w) => w.retireT != null);
  assert.ok(retiring);
  const frozen = P.wedgeAlpha(S, retiring);
  P.setPaused(S, true); P.step(S, 0.2); assert.equal(P.wedgeAlpha(S, retiring), frozen);
  P.setPaused(S, false);
  P.setWedges(S, false);
  assert.ok(S.wedges.every((w) => w.retireT != null), "toggle off retires the pie");
  for (let i = 0; i < Math.ceil(WEDGE.clear * 72) + 4; i++) P.step(S, 1 / 72);
  assert.equal(S.wedges.length, 0, "fans are gone after the clear time");
});

test("dropping the sun from 1.6x to 0.6x unbinds a circle: no chime and no NaN", () => {
  const S = P.createSim(); P.nudgeSun(S, 0.6); assert.ok(Math.abs(S.sun.nudge - 1.6) < 1e-12);
  const r = 0.35, m = P.spawnHeld(S, "earth", r, 0);
  const v = Math.sqrt(P.gm(S) / r); P.release(S, m.id, 0, 1, 1); m.vx = 0; m.vz = v;
  for (let i = 0; i < 36; i++) P.step(S, 1 / 72);
  P.nudgeSun(S, -1); assert.ok(Math.abs(S.sun.nudge - 0.6) < 1e-12);
  const el = P.elements(m, P.gm(S));
  assert.ok(!(el.E < 0), "circle becomes unbound");
  assert.equal(P.chimeFreq(el.a), null);
  for (const bad of [Infinity, -1, 0, NaN, -0, Number.POSITIVE_INFINITY]) {
    assert.equal(P.chimeFreq(bad), null);
    assert.equal(P.chimeDegree(bad), null);
  }
  m.lapAcc = Math.PI * 2; S.events.length = 0;
  const nanish = [];
  const walk = (o, path) => {
    if (o == null || typeof o !== "object") {
      if (typeof o === "number" && !Number.isFinite(o)) nanish.push(path + "=" + o);
      return;
    }
    if (Array.isArray(o)) { o.forEach((v, i) => walk(v, path + "[" + i + "]")); return; }
    for (const k of Object.keys(o)) walk(o[k], path + "." + k);
  };
  for (let i = 0; i < 72 * 4; i++) { P.step(S, 1 / 72); walk(S, "S"); walk(S.events, "events"); }
  assert.deepEqual(nanish, []);
  assert.equal(S.events.filter((e) => e.id === m.id).length, 0, "unbound marble does not chime");
  for (const ev of S.events) {
    assert.ok(Number.isFinite(ev.freq) && ev.freq > 0, "chime freq");
    assert.ok(Number.isFinite(ev.a) && ev.a > 0, "chime a");
  }
});

test("trails last about one lap (within 5%) for three orbit sizes; the 12 s cap holds for long and unbound paths", () => {
  const S = P.createSim();
  const add = (body, r) => {
    const m = P.spawnHeld(S, body, r, 0); const v = Math.sqrt(P.gm(S) / r);
    P.release(S, m.id, 0, 1, 1); m.vx = 0; m.vz = v; return m;
  };
  const cases = [["mercury", 0.22], ["earth", 0.4], ["mars", 0.52]];
  const ms = cases.map(([b, r]) => add(b, r));
  const Ts = ms.map((m) => P.elements(m, P.gm(S)).period);
  for (const T of Ts) assert.ok(T > TRAIL.minLife && T < TRAIL.maxLife, "case in the unclamped range: " + T);
  const hold = Math.max(...Ts) * 2 + 0.25;
  for (let t = 0; t < hold; t += 1 / 72) P.step(S, 1 / 72);
  for (let i = 0; i < ms.length; i++) {
    const m = ms[i], T = Ts[i];
    const tr = S.trails.find((q) => q.marble === m.id && !q.done);
    assert.ok(tr && tr.pts.length > 8, "trail exists");
    const span = S.t - tr.pts[0].t;
    assert.ok(Math.abs(span - T) / T < 0.05, `span ${span} vs T ${T} (orbit ${cases[i][1]})`);
    assert.ok(Math.abs(tr.life - T) / T < 0.05, `life ${tr.life} vs T ${T}`);
  }
  // a wide circle whose period is over the cap stays at 12 s, not a full lap
  const big = add("jupiter", 0.7); const Tbig = P.elements(big, P.gm(S)).period;
  assert.ok(Tbig > TRAIL.maxLife, "wide orbit is over the cap: " + Tbig);
  assert.equal(P.trailLifeFor(big, P.gm(S)), TRAIL.maxLife);
  for (let t = 0; t < TRAIL.maxLife + 1.5; t += 1 / 72) P.step(S, 1 / 72);
  const trb = S.trails.find((q) => q.marble === big.id && !q.done);
  const spanB = S.t - trb.pts[0].t;
  assert.ok(Math.abs(spanB - TRAIL.maxLife) / TRAIL.maxLife < 0.05, "capped span " + spanB);
  // unbound: E >= 0 uses the cap, never a NaN life
  const u = add("moon", 0.35);
  u.vx = 0; u.vz = Math.sqrt(2 * P.gm(S) / 0.35) * 1.05;
  assert.ok(!(P.elements(u, P.gm(S)).E < 0));
  assert.equal(P.trailLifeFor(u, P.gm(S)), TRAIL.maxLife);
  assert.ok(Number.isFinite(P.trailLifeFor({ x: 0.3, z: 0, vx: 2, vz: 0 }, P.gm(S))));
  // a mass change eases the length: one short step must not jump to the new T
  const mid = ms[1], trm = S.trails.find((q) => q.marble === mid.id && !q.done);
  const spanBefore = S.t - trm.pts[0].t;
  P.nudgeSun(S, 0.6);
  const Tnew = P.trailLifeFor(mid, P.gm(S));
  P.step(S, 1 / 72);
  const spanAfter = S.t - trm.pts[0].t;
  assert.ok(Tnew < spanBefore * 0.85, "new period is shorter");
  assert.ok(spanAfter > Tnew * 1.15, "trail length did not jump to the new period in one frame");
});

test("trail fade is solid except over the oldest 15 percent", () => {
  const life = 8;
  assert.equal(P.trailAlpha(10, 10, life), 1);
  assert.equal(P.trailAlpha(10, 10 - life * 0.5, life), 1);
  assert.ok(P.trailAlpha(10, 10 - life * (1 - TRAIL.fade) + 1e-9, life) > 0.99);
  const mid = P.trailAlpha(10, 10 - life * (1 - TRAIL.fade / 2), life);
  assert.ok(mid > 0.4 && mid < 0.6, "mid-fade " + mid);
  assert.equal(P.trailAlpha(10, 10 - life, life), 0);
  assert.equal(P.trailAlpha(10, 10 - life - 1, life), 0);
});
