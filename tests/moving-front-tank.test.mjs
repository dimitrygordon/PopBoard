// Moving-Front Tank: physics model checks (node --test moving-front-tank.test.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  rhoWater, densities, frontFroude, currentState, capFlow, plumeInfo, entrainmentEstimate, createRun, stepRun, sampleProfile,
  profileArea, warmWedgeInfo, areaIn, layerDepth, isPiling, judgePrediction, TANK, G, PORT_Y, RESERVOIR_L, DT_RANGE, Q_RANGE, MIX_RANGE,
} from "../public/moving-front-tank/mft-model.js";

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);
const read = (f) => readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8");
const qOf = (Q) => Q / 1000 / TANK.W;

test("water density follows the reference values", () => {
  near(rhoWater(4), 999.97, 0.01, "4 C");
  near(rhoWater(10), 999.70, 0.01, "10 C");
  near(rhoWater(20), 998.21, 0.01, "20 C");
  near(rhoWater(25), 997.05, 0.01, "25 C");
  near(rhoWater(40), 992.22, 0.02, "40 C");
});

test("reduced gravity g' = g drho / rho", () => {
  const d = densities(15);
  near(d.drho, 2.655, 0.01, "drho at dT 15");
  near(d.gp, G * d.drho / d.rhoMean, 1e-12, "g'");
  near(d.gp, 0.0261, 0.0002, "g' value");
  assert.ok(densities(30).gp > densities(15).gp && densities(15).gp > densities(5).gp);
});

test("Huppert-Simpson front Froude number is continuous", () => {
  near(frontFroude(0.0749), 1.19, 1e-9, "shallow");
  near(frontFroude(0.0751), 1.19, 0.01, "join");
  near(frontFroude(0.5), 0.63, 0.005, "half depth");
});

test("defaults: dT 7 C at 0.25 L/s gives h 11.5 cm, U 2.2 cm/s and about 46 s to cross", () => {
  assert.equal(DT_RANGE.def, 7); assert.equal(Q_RANGE.def, 0.25);
  assert.deepEqual([TANK.L, TANK.W, TANK.D], [1.0, 0.10, 0.28]);
  const c = currentState(qOf(0.25), densities(7).gp);
  near(c.h, 0.115, 0.001, "h"); near(c.U, 0.0217, 0.0003, "U"); near(TANK.L / c.U, 46, 1, "crossing time");
  assert.equal(c.forced, false);
});

test("the half-depth cap (D/2 = 14 cm) binds at about 0.28 to 0.34 L/s for 6 to 8 C and reads as pushed", () => {
  near(capFlow(6), 0.284, 0.004, "6 C"); near(capFlow(7), 0.314, 0.004, "7 C"); near(capFlow(8), 0.344, 0.004, "8 C");
  for (const dT of [6, 7, 8]) {
    const Qc = capFlow(dT), gp = densities(dT).gp;
    assert.equal(currentState(qOf(Qc * 0.97), gp).forced, false, `${dT} C below`);
    const c = currentState(qOf(Qc * 1.05), gp);
    assert.equal(c.forced, true, `${dT} C above`); near(c.h, TANK.D / 2, 1e-12, "h at the cap");
  }
  const src = read("moving-front-tank/mft-main.js");
  assert.match(src, /pushed by inflow/);
});

test("constant-flux current: q = U h and U = Fr sqrt(g' h)", () => {
  for (const dT of [5, 7, 10, 15, 20, 30]) for (const Q of [0.05, 0.15, 0.25]) {
    const gp = densities(dT).gp, q = qOf(Q), c = currentState(q, gp);
    if (c.forced) continue;
    near(c.U * c.h, q, q * 1e-6, `continuity dT ${dT} Q ${Q}`);
    near(c.U, frontFroude(c.h / TANK.D) * Math.sqrt(gp * c.h), 1e-9, `front condition dT ${dT} Q ${Q}`);
    assert.ok(c.h <= TANK.D / 2 + 1e-9);
  }
});

test("scaling: U goes like g'^(3/7) when h/D > 0.075 and like g'^(1/3) when h/D < 0.075", () => {
  const slope = (Q, d1, d2, regime) => {
    const a = currentState(qOf(Q), densities(d1).gp), b = currentState(qOf(Q), densities(d2).gp);
    assert.ok(!a.forced && !b.forced);
    if (regime === "deep") assert.ok(a.a > 0.075 && b.a > 0.075); else assert.ok(a.a < 0.075 && b.a < 0.075);
    return Math.log(b.U / a.U) / Math.log(densities(d2).gp / densities(d1).gp);
  };
  near(slope(0.25, 6, 8, "deep"), 3 / 7, 0.01, "deep");
  near(slope(0.05, 18, 22, "shallow"), 1 / 3, 0.01, "shallow");
  // and h goes like q^(6/7) g'^(-3/7) in the deep regime
  const g = densities(7).gp, h1 = currentState(qOf(0.15), g).h, h2 = currentState(qOf(0.3), g).h;
  near(Math.log(h2 / h1) / Math.log(2), 6 / 7, 0.01, "h vs q");
});

test("front speed rises with the temperature difference and with inflow", () => {
  const q = qOf(0.25);
  let prev = 0;
  for (const dT of [6, 10, 15, 20, 25, 30]) { const U = currentState(q, densities(dT).gp).U; assert.ok(U > prev, `dT ${dT}`); prev = U; }
  const gp = densities(15).gp;
  assert.ok(currentState(qOf(0.4), gp).U > currentState(qOf(0.1), gp).U);
});

test("port mixing m: flux times m, g' divided by m, buoyancy flux conserved, dye paler by 1/m, default little mixing", () => {
  assert.equal(MIX_RANGE.def, 1);
  const s = createRun({ mode: "cold", dT: 7, Q: 0.1, mix: 1.4 }); s.open = true; stepRun(s, 0.1);
  const d = densities(7), qEff = 1.4 * qOf(0.1), gpEff = d.gp / 1.4;
  near(qEff * gpEff, qOf(0.1) * d.gp, 1e-15, "buoyancy flux");
  near(s.cur.U * s.cur.h, qEff, qEff * 1e-6, "q_eff = U h");
  near(s.cur.c, Math.sqrt(gpEff * s.cur.h), 1e-9, "g' divided by m");
  const plain = createRun({ mode: "cold", dT: 7, Q: 0.1 }); plain.open = true; stepRun(plain, 0.1);
  assert.ok(s.cur.h > plain.cur.h, "entrainment thickens the current");
  assert.ok(entrainmentEstimate(qOf(0.25), densities(7).gp) > 1.3, "the line-plume estimate is above 1");
  const src = read("moving-front-tank/mft-scene.js");
  assert.match(src, /paler by 1\/m/);
  assert.ok(read("moving-front-tank/mft-main.js").includes('Shape assumes little mixing at the port. Real mixing would make the current thicker and its dye paler.'), "exact mixing caption in the page and the VR caption board");
  assert.ok(read("moving-front-tank/README.md").includes('Shape assumes little mixing at the port. Real mixing would make the current thicker and its dye paler.'));
});

function runTo(mode, until, opts = {}) {
  const s = createRun({ mode, dT: 7, Q: 0.25, ...opts }); s.open = true;
  while (!until(s) && s.t < 600) stepRun(s, 1 / 72);
  return s;
}
const prof = (s, atmo = 0, n = 512) => {
  const lo = new Float64Array(n), hi = new Float64Array(n), mx = new Float64Array(n);
  sampleProfile(s, n, lo, hi, mx, 0, atmo);
  return { lo, hi, mx, n };
};

test("one mid-depth port in both modes: a plume falls (cold) or rises (warm) D/2, then the current forms", () => {
  assert.equal(PORT_Y, TANK.D / 2);
  const info = plumeInfo(qOf(0.25), densities(7).gp);
  near(info.w, 1.6 * Math.cbrt(qOf(0.25) * densities(7).gp), 1e-12, "plume speed");
  near(info.t, 3.1, 0.1, "plume time at the defaults");
  for (const mode of ["cold", "warm"]) {
    const s = runTo(mode, (s) => s.t >= info.t * 0.5);
    assert.equal(s.phase, "plume"); assert.equal(s.xf, 0);
    const { lo, hi, n } = prof(s);
    let tip = mode === "cold" ? Infinity : -Infinity;
    for (let i = 0; i < n; i++) if (hi[i] > lo[i]) { assert.ok((i + 0.5) / n * TANK.L < 0.1, "plume stays near the port"); tip = mode === "cold" ? Math.min(tip, lo[i]) : Math.max(tip, hi[i]); }
    if (mode === "cold") { assert.ok(tip < PORT_Y && tip > 0.05, `cold plume tip ${tip}`); } else { assert.ok(tip > PORT_Y && tip < TANK.D - 0.05, `warm plume tip ${tip}`); }
    const t = runTo(mode, (s) => s.phase === "current");
    near(t.t, info.t, 0.1, `${mode} collapse time`);
    assert.ok(t.xf > 0.02 && t.xf < 0.3, "first slug");
  }
  // identical before the valve opens: the model has no mode-dependent port
  assert.doesNotMatch(read("moving-front-tank/mft-scene.js"), /mode === "cold" \? FLOOR_Y \+ 0\.025/);
});

test("the front advances at U after the plume, spill passes Q, and the drawn area matches the current fluid", () => {
  for (const mode of ["cold", "warm"]) for (const mix of [1, 1.25]) {
    const s = runTo(mode, (s) => s.t >= 25, { mix });
    const t0 = s.plume.t;
    assert.equal(s.phase, "current");
    near(s.vOutWarm + s.vOutCold, s.vIn, 1e-9, `${mode} spill = inflow`);
    const { lo, hi, n } = prof(s);
    near(profileArea(lo, hi, n) / areaIn(s), 1, 0.06, `${mode} m ${mix} area`);
    assert.ok(s.xf > 0.2 && s.xf < TANK.L, "front still moving");
    if (mix === 1) near(s.xf - s.cur.U * (s.t - t0), 0, 0.12, `${mode} x_f = x0 + U t`);
    if (mode === "cold") assert.ok(lo.every((v) => v < 0.02), "cold water sits on the floor");
    else assert.ok(hi.every((v, i) => hi[i] <= lo[i] || v === TANK.D), "warm water sits at the top");
  }
});

test("the D/2 cap makes the current as thick as it gets: drawn depth about 14 cm, U = q_eff/h, and only the readout changes", () => {
  const depth = (s) => {
    const { lo, hi, n } = prof(s); const hs = [];
    for (let i = 0; i < n; i++) { const x = (i + 0.5) * TANK.L / n; if (x >= 0.1 * s.xf && x <= 0.8 * s.xf) hs.push(hi[i] - lo[i]); }
    return hs.reduce((a, b) => a + b, 0) / hs.length;
  };
  // Cold only: the warm-front model draws a stylized wedge instead (its own tests are below).
  for (const mode of ["cold"]) {
    let prev = 0;
    for (const mix of [1, 1.3, 1.5, 2]) {
      const s = runTo(mode, (r) => r.xf >= 0.45, { mix });
      const d = depth(s);
      assert.ok(d >= prev - 0.004, `${mode} m ${mix}: drawn depth ${(d * 100).toFixed(1)} cm did not drop below ${(prev * 100).toFixed(1)}`);
      prev = d;
      if (mix === 1) { assert.equal(s.cur.forced, false); near(d, 0.115, 0.012, "default drawn depth"); }
      else {
        assert.equal(s.cur.forced, true, "cap binds");
        near(s.cur.h, 0.14, 1e-9, "capped h = D/2");
        const qEff = mix * s.Q / 1000 / TANK.W;
        near(s.cur.U, qEff / s.cur.h, 1e-9, "U = q_eff/h");
        near(d, 0.14, 0.014, `${mode} m ${mix}: drawn depth about 14 cm`);
      }
    }
  }
});

test("warm-front model: a straight wedge, thick at the inlet and thin at the tip, that holds the fed volume and follows the front", () => {
  const th = (p) => Array.from({ length: p.n }, (_, i) => Math.max(0, p.hi[i] - p.lo[i]));
  const at = (t, x, n) => t[Math.min(n - 1, Math.floor(x / TANK.L * n))];
  for (const xf of [0.25, 0.45, 0.65, 0.85]) {
    const w = runTo("warm", (s) => s.xf >= xf);
    const p = prof(w), t = th(p), n = p.n;
    // straight: the thickness falls linearly from the inlet to the tip
    const inlet = at(t, 0.002, n), mid = at(t, 0.5 * w.xf, n), nearTip = at(t, 0.97 * w.xf, n);
    near(mid, inlet * 0.5, 0.006, "straight line at the middle");
    assert.ok(nearTip < 0.06 * inlet, `thin leading edge ${nearTip} vs inlet ${inlet}`);
    near(inlet, 0.23, 0.006, "inlet thickness 23 cm at the defaults");
    for (let i = 1; i < n; i++) { const x = (i + 0.5) / n; if (x < w.xf - 0.01 && x > 0.01) assert.ok(t[i] <= t[i - 1] + 1e-6, "no rounded head: thickness never rises toward the tip"); }
    near(profileArea(p.lo, p.hi, n) / areaIn(w), 1, 0.01, "wedge area = fed volume");
    for (let i = 0; i < n; i++) { const x = (i + 0.5) / n; if (x < w.xf) assert.equal(p.hi[i], TANK.D, "warm water hangs from the top"); }
  }
});

test("warm wedge: slope is much gentler than the cold nose, and it responds to dT, the valve and mixing", () => {
  const ifaceSlope = (s, mode) => {   // |drop| of the interface over the middle half of the current, per metre
    const p = prof(s); const n = p.n; const y = (x) => { const i = Math.min(n - 1, Math.floor(x / TANK.L * n)); return mode === "cold" ? p.hi[i] : p.lo[i]; };
    return Math.abs(y(0.75 * s.xf) - y(0.25 * s.xf)) / (0.5 * s.xf);
  };
  const noseSlope = (s) => {   // steepest interface slope in the leading 40% of the cold current
    const p = prof(s), n = p.n; let m = 0;
    for (let i = 1; i < n; i++) { const x = (i + 0.5) / n; if (x > 0.6 * s.xf && x < s.xf) m = Math.max(m, Math.abs(p.hi[i] - p.hi[i - 1]) / (TANK.L / n)); }
    return m;
  };
  for (const xf of [0.4, 0.6, 0.8]) {
    const c = runTo("cold", (s) => s.xf >= xf), w = runTo("warm", (s) => s.xf >= xf);
    const sw = ifaceSlope(w, "warm"), sn = noseSlope(c);
    assert.ok(sw * 2 <= sn, `xf ${xf}: warm slope ${sw.toFixed(3)} is at least twice as shallow as the cold nose ${sn.toFixed(2)}`);
  }
  // dT: larger temperature difference, faster tip
  const speed = (opts) => { const s = runTo("warm", (r) => r.t >= 25, opts); return s.xf; };
  assert.ok(speed({ dT: 30 }) > speed({ dT: 4 }) * 1.3, "higher dT advances faster");
  assert.ok(speed({ Q: 0.4 }) > speed({ Q: 0.1 }) * 1.1, "higher inflow advances faster");
  // valve closed mid-run: the tip keeps moving, the inlet gets thinner, the area stays the same
  const s = runTo("warm", (r) => r.xf >= 0.3); s.open = false;
  const before = warmWedgeInfo(s), A0 = areaIn(s), x0 = s.xf;
  for (let k = 0; k < 72 * 8; k++) stepRun(s, 1 / 72);
  const after = warmWedgeInfo(s);
  assert.ok(s.xf > x0 + 0.05, "tip keeps advancing after the valve closes");
  assert.ok(after.inlet < before.inlet - 0.01, "inlet thins");
  near(areaIn(s), A0, 1e-12, "no new volume");
  near(after.drawn / after.target, 1, 0.01, "still conserves");
});

test("warm wedge area: exact for the default and for high mixing; the inlet is capped by the tank depth", () => {
  for (const opts of [{}, { mix: 1.5 }, { mix: 2 }, { dT: 4, Q: 0.5 }, { dT: 30, Q: 0.05 }]) {
    const w = runTo("warm", (s) => s.xf >= 0.6, opts);
    const info = warmWedgeInfo(w);
    assert.ok(info.inlet <= TANK.D + 1e-12 && info.tip >= 0 && info.tip <= info.inlet);
    near(info.drawn / info.target, 1, 0.01, JSON.stringify(opts));
    near(profileArea(...Object.values(prof(w)).slice(0, 2), prof(w).n) / areaIn(w), 1, 0.015, "sampled " + JSON.stringify(opts));
  }
  const d = warmWedgeInfo(runTo("warm", (s) => s.xf >= 0.6));
  near(d.inlet, 0.23, 0.006); assert.equal(d.tip, 0);
});

test("spill water: warm in cold mode; cold then warm in warm mode", () => {
  const c = runTo("cold", (s) => s.arrived && s.t > s.tArrive + 5);
  assert.equal(c.vOutCold, 0); assert.ok(c.vOutWarm > 0);
  const w = runTo("warm", (s) => s.arrived && s.t > s.tArrive + 5);
  assert.ok(w.vOutCold > 0 && w.vOutWarm > 0);
  near(w.vOutCold, w.vIn - w.vOutWarm, 1e-9, "warm mode split");
});

test("filling box: the cold layer deepens after the far wall and is captioned; warm cannot deepen", () => {
  const c0 = runTo("cold", (s) => s.arrived && s.t > s.tArrive + 3.5);
  assert.equal(isPiling(c0), false, "not piling in the first seconds");
  const c1 = runTo("cold", (s) => s.t >= 90), c2 = runTo("cold", (s) => s.t >= 120);
  assert.equal(isPiling(c1), true);
  const meanDepth = (s) => { const p = prof(s); return profileArea(p.lo, p.hi, p.n) / TANK.L; };
  assert.ok(meanDepth(c2) > meanDepth(c1) + 0.02, "layer keeps rising");
  near(meanDepth(c1), layerDepth(c1), 0.012, "mean depth = inflow area / length (volume conservation)");
  assert.ok(meanDepth(c2) <= TANK.D + 1e-9);
  const w1 = runTo("warm", (s) => s.t >= 90), w2 = runTo("warm", (s) => s.t >= 120);
  assert.equal(isPiling(w1), false);
  near(meanDepth(w1), meanDepth(w2), 0.01, "warm layer does not deepen");
  // cold reaches the spill line only after the tank has filled with cold water
  assert.equal(runTo("cold", (s) => s.t >= 100).vOutCold, 0);
  assert.ok(runTo("cold", (s) => s.t >= 150).vOutCold > 0);
});

test("the reservoir holds 40 L, enough to fill the 28 L tank", () => {
  assert.equal(RESERVOIR_L, 40);
  assert.ok(RESERVOIR_L / 1000 > TANK.L * TANK.W * TANK.D);
  const s = runTo("cold", (s) => s.empty);
  near(s.vIn, 0.04, 1e-9, "all 40 L fed in"); near(s.vOutWarm + s.vOutCold, 0.04, 1e-6, "all of it spilled");
  assert.ok(s.t > 155 && s.t < 165, `empties in ${s.t} s`);
});

test("closing the valve stops inflow and spill, but the current keeps spreading and slows", () => {
  const s = runTo("cold", (s) => s.t >= 12);
  const v = s.vIn, out = s.vOutWarm, x = s.xf, U0 = s.cur.U;
  s.open = false;
  for (let i = 0; i < 72 * 3; i++) stepRun(s, 1 / 72);
  assert.equal(s.vIn, v); assert.equal(s.vOutWarm, out);
  assert.ok(s.xf > x); assert.ok(s.cur.U < U0);
});

test("a valve closed during the plume stalls it", () => {
  const s = runTo("cold", (s) => s.t >= 1); s.open = false;
  const pf = s.pf; for (let i = 0; i < 72 * 2; i++) stepRun(s, 1 / 72);
  assert.equal(s.pf, pf); assert.equal(s.phase, "plume");
});

test("prediction is up, down or straight across, judged by the height of the tap", () => {
  assert.deepEqual(judgePrediction("cold", 0.03), { said: "down", went: "down", right: true });
  assert.deepEqual(judgePrediction("cold", 0.14), { said: "straight across", went: "down", right: false });
  assert.equal(judgePrediction("cold", 0.25).said, "up");
  assert.equal(judgePrediction("warm", 0.25).right, true);
  assert.equal(judgePrediction("warm", 0.03).right, false);
});

test("page wording: model labels, captions, info line, exaggeration, no misleading mixing label", () => {
  const html = read("study-moving-front-tank.html"), main = read("moving-front-tank/mft-main.js");
  const scene = read("moving-front-tank/mft-scene.js"), vrjs = read("moving-front-tank/mft-vr.js"), panel = read("moving-front-tank/mft-panel.js") + vrjs;
  for (const f of [html, vrjs]) { assert.match(f, /Cold-front model/); assert.match(f, /Warm-front model/); }
  // the headset caption board carries the same captions as the page (info line, mixing, Atmosphere, piling, apparatus limit)
  const drawVr = main.slice(main.indexOf("function drawVrFurniture"), main.indexOf("function drawGraph"));
  for (const k of ["INFO_LINE", "mixLine()", "WARM_CAPTION", "PILE_LINE", "LIMIT_LINE"]) assert.ok(drawVr.includes(k), `VR board shows ${k}`);
  assert.match(scene, /Vertical exaggeration \$\{exag\}x/);   // the exaggeration label is drawn into the 3D scene
  for (const f of [html, main, scene, panel]) { assert.doesNotMatch(f, /Cold front<|Warm front<|"Cold front"|"Warm front"/); }
  assert.match(html, /Real fronts: both air masses are moving, and cold fronts usually travel faster than warm fronts\. Tank speeds are not real front speeds\./);
  const CAP = "Warm front drawn like a real one: a long, gentle slope. In this tank, warm water spreads from one feed port along the top, so real tank water would form a rounded nose like the cold front, just flipped upside down. In the atmosphere, advancing warm air slides up and over retreating cold air across hundreds of kilometers. Friction with the ground slows the cold air near the surface, so the warm air rides far ahead over it and the front stretches into a gentle slope.";
  assert.ok(main.includes(`const WARM_CAPTION = "${CAP}"`), "the warm caption is exactly the cleared wording, in one constant");
  assert.equal(main.split(CAP).length - 1, 1, "written once");
  assert.match(main, /setCap\("capWarm", st\.mode === "warm" \? WARM_CAPTION : ""\)/);
  assert.match(html, /id="capWarm"/);
  // the Atmosphere view toggle and its old caption are gone; ?atmo= is simply ignored
  assert.doesNotMatch(html, /atmoBtn|Atmosphere view/); assert.doesNotMatch(main, /atmoBtn|ATMO_LINE|toggleAtmo|atmoActive/);
  assert.doesNotMatch(main, /rounded head, like the cold water along the bottom/);
  assert.match(main, /params\.get\("exag"\)/); assert.match(scene, /Vertical exaggeration \$\{exag\}x/);
  assert.match(scene, /exagLabel/); assert.doesNotMatch(main, /exagLabel\.visible\s*=/);
  for (const f of [html, main, scene, panel]) assert.doesNotMatch(f, /(?<!not )(measured|real data)/i);
  assert.match(html, /<p class="cap-info"/);
});

test("page and gallery entry", () => {
  const html = read("study-moving-front-tank.html");
  assert.match(html, /mft-main\.js\?v=/);
  assert.doesNotMatch(html, /\u2014/);
  assert.match(read("study.html"), /file: "study-moving-front-tank\.html"/);
  for (const f of ["mft-main.js", "mft-scene.js", "mft-panel.js", "mft-model.js", "README.md"]) {
    assert.doesNotMatch(read(`moving-front-tank/${f}`), /\u2014|Ryan/, f);
  }
  assert.doesNotMatch(read("moving-front-tank/moving-front-tank.css"), /\u2014/);
  assert.doesNotMatch(readFileSync(new URL("../docs/moving-front-tank-science.md", import.meta.url), "utf8"), /\u2014/);
});
