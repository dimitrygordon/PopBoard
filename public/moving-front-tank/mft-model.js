// Moving-front tank: physics model. Pure functions and a small state machine, no DOM, no three.js,
// so tests/moving-front-tank.test.mjs can check every number in node.
//
// Apparatus (matches the plan's isometric drawings): a long clear tank pre-filled with one water mass,
// a raised reservoir that gravity-feeds dyed water of the other temperature through a valve and a pipe
// into a port at one end, and a spill line at the top of the far end that carries displaced water to a
// catch bucket. The tank stays brim full, so every litre in pushes a litre out of the spill line.
//
// Model (2D vertical slice through the tank, uniform across its width). See README.md beside this file.
//   rho(T)    Tanaka et al. (2001) equation of state for pure water, 0 to 40 C.
//   g'        = g (rho_cold - rho_warm) / rho_mean            reduced gravity
//   q         = Q / W                                         inflow per unit tank width (continuity)
//   U         = Fr(a) sqrt(g' h)                              front condition for a gravity current
//   Fr(a)     = 1.19 for a < 0.075, 0.5 a^(-1/3) above        Huppert & Simpson (1980), a = h / D
//   q         = U h                                           constant-flux current: what enters fills the
//                                                             current behind the advancing front
// Solving the last two together gives h and U for a given valve setting and temperature difference.
// At fixed Q, U grows like g'^(1/3) and h shrinks like g'^(-1/3); U / sqrt(g'h) stays near Fr.

export const G = 9.81;               // m/s^2
export const T_COLD = 10;            // C, the cold water in both modes
export const TANK = Object.freeze({
  L: 1.0,                            // m, inside length, feed port to far wall
  D: 0.28,                           // m, water depth up to the spill line
  H: 0.30,                           // m, glass height
  W: 0.10,                           // m, inside width
});
export const RESERVOIR_L = 30;       // litres of dyed water in the raised reservoir
export const DT_RANGE = Object.freeze({ min: 4, max: 30, step: 1, def: 15 });       // C
export const Q_RANGE = Object.freeze({ min: 0.05, max: 0.5, step: 0.01, def: 0.25 }); // L/s
export const H_MAX_FRAC = 0.5;       // a current cannot be deeper than half the tank (Benjamin 1968)

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/** Density of pure water in kg/m^3 at T in C (Tanaka et al. 2001, Metrologia 38, 301). */
export function rhoWater(T) {
  const a1 = -3.983035, a2 = 301.797, a3 = 522528.9, a4 = 69.34881, a5 = 999.974950;
  return a5 * (1 - ((T + a1) ** 2 * (T + a2)) / (a3 * (T + a4)));
}

/** Densities and reduced gravity for a temperature difference dT (warm = T_COLD + dT). */
export function densities(dT) {
  const Tc = T_COLD, Tw = T_COLD + dT;
  const rhoC = rhoWater(Tc), rhoW = rhoWater(Tw);
  const drho = rhoC - rhoW;
  const rhoMean = (rhoC + rhoW) / 2;
  const gp = G * drho / rhoMean;
  const alpha = drho / (rhoMean * dT); // mean thermal expansion coefficient over the range, 1/K
  return { Tc, Tw, rhoC, rhoW, drho, rhoMean, gp, alpha };
}

/** Front Froude number U / sqrt(g' h) against fractional depth a = h / D (Huppert & Simpson 1980). */
export function frontFroude(a) {
  return a < 0.075 ? 1.19 : 0.5 * Math.pow(a, -1 / 3);
}

/**
 * Current depth h (m) and front speed U (m/s) for flux q (m^2/s), reduced gravity gp, tank depth D.
 * Solves q = Fr(h/D) sqrt(gp h) h by bisection (the left side rises monotonically with h).
 * If even a half-depth current cannot carry q, the inflow is forcing the front: h is held at D/2 and
 * U = q / h, which is faster than a free gravity current (forced = true, Fr above the free value).
 */
export function currentState(q, gp, D = TANK.D) {
  if (!(q > 0) || !(gp > 0)) return { h: 0, U: 0, Fr: 0, a: 0, forced: false, c: 0 };
  const flux = (h) => frontFroude(h / D) * Math.sqrt(gp * h) * h;
  const hMax = H_MAX_FRAC * D;
  if (flux(hMax) < q) {
    const U = q / hMax;
    return { h: hMax, U, Fr: U / Math.sqrt(gp * hMax), a: H_MAX_FRAC, forced: true, c: Math.sqrt(gp * hMax) };
  }
  let lo = 0, hi = hMax;
  for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (flux(m) < q) lo = m; else hi = m; }
  const h = (lo + hi) / 2, c = Math.sqrt(gp * h), Fr = frontFroude(h / D);
  return { h, U: Fr * c, Fr, a: h / D, forced: false, c };
}

/** A fresh run. mode: "cold" (cold dense water fed in low under warm) or "warm" (warm fed in high over cold). */
export function createRun({ mode = "cold", dT = DT_RANGE.def, Q = Q_RANGE.def } = {}) {
  return {
    mode, dT, Q,               // Q in L/s
    open: false,
    t: 0,                      // s since the valve first opened
    xf: 0,                     // m, front position from the feed-port wall
    vIn: 0,                    // m^3 fed in
    vOutWarm: 0, vOutCold: 0,  // m^3 spilled into the bucket, by water mass
    arrived: false, tArrive: 0, areaArrive: 0,
    empty: false,
    track: [],                 // [t, xf] samples for the position graph
    cur: currentState(0, 1),
    phys: densities(dT),
  };
}

/** Advance the run by dt seconds of tank time. */
export function stepRun(s, dt) {
  s.phys = densities(s.dT);
  const Qm3 = s.open && !s.empty ? s.Q / 1000 : 0;
  const q = Qm3 / TANK.W;
  s.cur = currentState(q, s.phys.gp);
  if (Qm3 <= 0) {
    // Valve shut (or reservoir empty) after some water went in: no inflow and no spill, but the current keeps
    // spreading as a fixed-volume current. Same front condition, with h = mean depth A / x_f.
    if (s.vIn <= 0) return s;
    s.t += dt;
    if (!s.arrived && s.xf > 0) {
      const h = Math.min(areaIn(s) / s.xf, H_MAX_FRAC * TANK.D), Fr = frontFroude(h / TANK.D), c = Math.sqrt(s.phys.gp * h);
      s.cur = { h, U: Fr * c, Fr, a: h / TANK.D, forced: false, c, slumping: true };
      s.xf += s.cur.U * dt;
      if (s.xf >= TANK.L) { s.xf = TANK.L; s.arrived = true; s.tArrive = s.t; s.areaArrive = areaIn(s); }
    }
    const last = s.track[s.track.length - 1];
    if (!last || s.t - last[0] >= 0.25) s.track.push([s.t, s.xf]);
    return s;
  }
  s.t += dt;
  s.vIn += Qm3 * dt;
  if (s.vIn >= RESERVOIR_L / 1000) { s.vIn = RESERVOIR_L / 1000; s.empty = true; }
  if (!s.arrived) {
    s.xf += s.cur.U * dt;
    if (s.xf >= TANK.L) { s.xf = TANK.L; s.arrived = true; s.tArrive = s.t; s.areaArrive = s.vIn / TANK.W; }
  }
  // The tank is brim full, so the spill line passes exactly Q. It draws from the top layer at the far end:
  // warm water in cold-front mode; in warm-front mode cold water until the warm front reaches the far wall.
  const coldAtSpill = s.mode === "warm" ? !s.arrived : s.vIn / TANK.W / TANK.L >= TANK.D * 0.98;
  if (coldAtSpill) s.vOutCold += Qm3 * dt; else s.vOutWarm += Qm3 * dt;
  const last = s.track[s.track.length - 1];
  if (!last || s.t - last[0] >= 0.25) s.track.push([s.t, s.xf]);
  return s;
}

/** Fed-in area per unit width (m^2) in the 2D slice. */
export const areaIn = (s) => s.vIn / TANK.W;

/**
 * Where the new water sits, sampled at n points along the tank. For sample i at x = (i + 0.5) / n * L:
 * the new water fills lo[i] < y < hi[i] (metres above the floor); mix[i] is the half-width (m) of the
 * dyed mixing band on the interface. Shape is drawn from the model state:
 *   cold front: body of mean depth A / x_f, raised head about 1.2 h tall with a steep, blunt elliptical
 *               nose that rides slightly above the floor (no-slip floor), Kelvin-Helmholtz billows
 *               trailing the head on the upper interface.
 *   warm front: long wedge from about 2 A / x_f at the feed end thinning toward the nose, a low rounded nose
 *               (free-slip top: no raised nose), weaker billows.
 * The areas under these shapes equal the fed-in area A = V_in / W (checked in the tests to within 6%).
 */
export function sampleProfile(s, n, lo, hi, mix, time = s.t) {
  const { L, D } = TANK;
  const A = areaIn(s);
  const h = Math.max(s.cur.h, 0.004);
  for (let i = 0; i < n; i++) { lo[i] = 0; hi[i] = 0; mix[i] = 0; }
  if (A <= 0 || s.xf <= 0.002) return;
  const xs = Math.min(s.xf, L);
  const Ashape = s.arrived ? s.areaArrive : A;       // area held in the advancing shape
  // Area fed in after the front hit the far wall. Cold mode: it stays in the tank and thickens the floor layer
  // (warm water spills). Warm mode: warm water now reaches the top spill line and leaves, so the layer stops growing.
  const extra = s.arrived && s.mode === "cold" ? Math.max(0, A - s.areaArrive) : 0;
  const sinceArr = s.arrived ? s.t - s.tArrive : 0;
  const dx = L / n;
  const th = hi;                                      // reuse hi[] as scratch for thickness
  let area = 0;
  if (s.mode === "cold") {
    const hm = Ashape / xs;
    const hh = Math.max(1.2 * h, hm * 1.1);            // head height
    const r = Math.min(0.9 * hh, xs * 0.5);            // nose radius: steep and blunt
    const xc = xs - r;
    for (let i = 0; i < n; i++) {
      const x = (i + 0.5) * dx;
      if (x > xs) { th[i] = 0; continue; }
      let top;
      if (x > xc) { const e = (x - xc) / r; top = hh * Math.sqrt(Math.max(0, 1 - e * e)); }
      else {
        const body = hm * (1.12 - 0.24 * x / xs);      // slightly thicker by the feed port
        top = body + (hh - body) * Math.exp(-(xc - x) / (0.8 * hh)); // head rises out of the body
      }
      th[i] = top; area += top * dx;
    }
    const k = Ashape / Math.max(area, 1e-9);           // keep the area equal to what went in
    const kw = 2 * Math.PI / (1.3 * hh);               // billows about 1.3 head heights long
    const om = kw * 0.35 * Math.max(s.cur.U, 0.01);     // drifting back relative to the head
    for (let i = 0; i < n; i++) {
      const x = (i + 0.5) * dx;
      if (x > xs) { lo[i] = 0; hi[i] = 0; continue; }
      let top = th[i] * k;
      const back = xc - x;
      if (back > 0) top += 0.16 * hh * Math.exp(-back / (3.5 * hh)) * smooth(0, 0.6 * hh, back) * Math.sin(kw * (x - s.xf) + om * time);
      let bottom = s.arrived ? 0 : 0.11 * hh * smooth(xs - 0.6 * r, xs, x); // raised nose on a no-slip floor
      if (s.arrived) {
        // the head runs up the far wall and a bore travels back; the bump settles over a few seconds
        top += 0.7 * hh * Math.exp(-sinceArr / 4) * Math.exp(-(L - x) / Math.max(0.05, 0.25 * hh + sinceArr * s.cur.U * 0.5));
      }
      top += extra / L;
      lo[i] = bottom; hi[i] = Math.min(top, D);
      mix[i] = 0.0025 + 0.007 * smooth(0, 1, (xs - x) / (6 * hh));
    }
  } else {
    const hm = Ashape / xs;                            // mean thickness of the warm layer
    const nose = Math.min(0.35 * h, hm);               // low rounded nose
    const ln = 2.2 * nose;
    const relax = s.arrived ? 1 - Math.exp(-sinceArr / 12) : 0;
    for (let i = 0; i < n; i++) {
      const x = (i + 0.5) * dx;
      if (x > xs) { th[i] = 0; continue; }
      const u = x / xs;
      let wedge = 2 * hm * (1 - u);
      wedge = wedge * (1 - 0.35 * relax) + hm * (1.3 - 0.6 * u) * 0.35 * relax; // flattens a little once spilling
      let nz = nose;
      if (x > xs - ln) { const e = (x - (xs - ln)) / ln; nz = nose * Math.sqrt(Math.max(0, 1 - e * e)); }
      th[i] = Math.max(wedge, nz); area += th[i] * dx;
    }
    const k = Ashape / Math.max(area, 1e-9);
    const kw = 2 * Math.PI / (1.6 * Math.max(nose, 0.01));
    const om = kw * 0.3 * Math.max(s.cur.U, 0.01);
    for (let i = 0; i < n; i++) {
      const x = (i + 0.5) * dx;
      if (x > xs) { lo[i] = D; hi[i] = D; continue; }
      let t = th[i] * k + extra / L;
      t += 0.06 * nose * Math.exp(-(xs - x) / (6 * Math.max(nose, 0.01))) * Math.sin(kw * (x - s.xf) + om * time);
      lo[i] = D - clamp(t, 0, D); hi[i] = D;
      mix[i] = 0.0025 + 0.005 * smooth(0, 1, (xs - x) / 0.4);
    }
  }
}

/** Area (m^2) of the new water in a sampled profile. */
export function profileArea(lo, hi, n) {
  let a = 0;
  for (let i = 0; i < n; i++) a += Math.max(0, hi[i] - lo[i]);
  return a * TANK.L / n;
}

/** Where did the student say the new water would go, and where did it go? y is metres above the floor. */
export function judgePrediction(mode, y) {
  const D = TANK.D, f = y / D;
  const said = f < 0.4 ? "low" : f > 0.6 ? "high" : "middle";
  const went = mode === "cold" ? "low" : "high";
  return { said, went, right: said === went };
}
