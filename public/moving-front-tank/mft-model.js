// Moving-front tank: physics model. Pure functions and a small state machine, no DOM, no three.js,
// so tests/moving-front-tank.test.mjs can check every number in node. README.md beside this file has the notes.
//
// Apparatus (matches the plan's isometric drawings, with one change: ONE feed port at mid-depth on the left
// wall, used in both modes, so the port position gives nothing away and density alone decides where the water
// goes). A long clear tank pre-filled with one water mass, a raised reservoir that gravity-feeds dyed water of
// the other temperature through a valve into the port, and a spill line at the top of the far end that carries
// displaced water to a catch bucket. The tank stays brim full, so every litre in pushes a litre out.
//
// Model (2D vertical slice through the tank, uniform across its width).
//   rho(T)    Tanaka et al. (2001) equation of state for pure water.
//   g'        = g (rho_cold - rho_warm) / rho_mean                       reduced gravity
//   q         = Q / W                                                     inflow per unit tank width
//   entry     the inflow leaves the port at y = D/2 as a line plume. It falls (cold) or rises (warm) D/2 at
//             w = 1.6 B^(1/3), B = q g', and entrains ambient water: mixing factor m multiplies the volume
//             flux and divides g', so the buoyancy flux q g' is conserved. Default m = 1 (little mixing).
//   current   q_eff = m q,  g'_eff = g' / m
//             U = Fr(a) sqrt(g'_eff h),  Fr = 1.19 (a < 0.075), 0.5 a^(-1/3) above,  a = h / D   Huppert & Simpson (1980)
//             q_eff = U h                       constant-flux current: what enters fills the current behind the front
//   Solving both: q_eff = 0.5 D^(1/3) g'_eff^(1/2) h^(7/6) for a > 0.075, so h ~ q_eff^(6/7) g'_eff^(-3/7)
//   and U = q_eff / h ~ q_eff^(1/7) g'_eff^(3/7). For a < 0.075 (Fr constant) h ~ (q_eff^2 / g'_eff)^(1/3) and
//   U ~ g'_eff^(1/3).
//   filling box (cold): after the front reaches the far wall the layer deepens uniformly as inflow accumulates;
//   the spill line removes the upper (warm) water. Warm mode cannot deepen: the spill line is at the top, so
//   it removes the warm water. That is a limit of this apparatus.

export const G = 9.81;               // m/s^2
export const T_COLD = 10;            // C, the cold water in both modes
export const TANK = Object.freeze({
  L: 1.0,                            // m, inside length, left wall to far wall
  D: 0.28,                           // m, water depth up to the spill line
  H: 0.30,                           // m, glass height
  W: 0.10,                           // m, inside width
});
export const PORT_Y = TANK.D / 2;    // m above the floor: the single feed port, both modes
export const PORT_X = 0.04;          // m from the left wall: where the pipe ends inside the tank
export const RESERVOIR_L = 40;       // litres of dyed water in the raised reservoir
export const DT_RANGE = Object.freeze({ min: 4, max: 30, step: 1, def: 7 });          // C
export const Q_RANGE = Object.freeze({ min: 0.05, max: 0.5, step: 0.01, def: 0.25 });  // L/s
export const MIX_RANGE = Object.freeze({ min: 1, max: 2, def: 1 });                  // port mixing factor m
export const H_MAX_FRAC = 0.5;       // a current cannot be deeper than half the tank (Benjamin 1968)
export const PLUME_K = 1.6;          // line-plume speed = PLUME_K B^(1/3), order of magnitude from Lee & Emmons (1961)
export const ENTRAIN_ALPHA = 0.1;    // line-plume entrainment coefficient (top-hat), used only for the m estimate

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
 * U = q / h, which is faster than a free gravity current (forced = true).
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

/** Flow rate Q (L/s) at which the half-depth cap starts to bind for a temperature difference dT (m = 1). */
export function capFlow(dT, m = 1, D = TANK.D) {
  const gp = densities(dT).gp / m, hMax = H_MAX_FRAC * D;
  const qEff = frontFroude(H_MAX_FRAC) * Math.sqrt(gp * hMax) * hMax;
  return qEff / m * TANK.W * 1000;
}

/** Entry plume: buoyancy flux per unit width B = q g' (conserved by entrainment), rise speed, and travel time over D/2. */
export function plumeInfo(q, gp) {
  const B = q * gp;
  if (!(B > 0)) return { B: 0, w: 0, t: Infinity };
  const w = PLUME_K * Math.cbrt(B);
  return { B, w, t: PORT_Y / w };
}

/** Line-plume estimate of the mixing factor m = 1 + 2 alpha (1.6 B^(1/3)) (D/2) / q. Documented, not applied unless chosen. */
export function entrainmentEstimate(q, gp) {
  const B = q * gp;
  return 1 + 2 * ENTRAIN_ALPHA * PLUME_K * Math.cbrt(B) * PORT_Y / q;
}

/** A fresh run. mode: "cold" (cold dense water, sinks) or "warm" (warm light water, rises). */
export function createRun({ mode = "cold", dT = DT_RANGE.def, Q = Q_RANGE.def, mix = MIX_RANGE.def } = {}) {
  return {
    mode, dT, Q, m: mix,       // Q in L/s
    open: false,
    phase: "idle",             // idle -> plume -> current
    pf: 0,                     // plume progress 0..1 (fraction of D/2 travelled)
    t: 0,                      // s since the valve first opened
    xf: 0,                     // m, front position from the left wall
    vIn: 0,                    // m^3 fed in
    vOutWarm: 0, vOutCold: 0,  // m^3 spilled into the bucket, by water mass
    arrived: false, tArrive: 0, areaArrive: 0,
    empty: false,
    track: [],                 // [t, xf] samples for the position graph
    cur: currentState(0, 1),
    plume: plumeInfo(0, 1),
    phys: densities(dT),
  };
}

/** Area (m^2) of current fluid per unit width: fed-in water plus the ambient water it entrained. */
export const areaIn = (s) => s.m * s.vIn / TANK.W;
/** Mean depth of the new layer once it spans the tank (filling box), m. */
export const layerDepth = (s) => areaIn(s) / TANK.L;
/** True once the cold layer is deepening across the whole tank: no longer a moving front. */
export const isPiling = (s) => s.mode === "cold" && s.arrived && s.t > s.tArrive + 3 && s.vIn > 0 && layerDepth(s) > s.areaArrive / TANK.L + 0.01;

function arrive(s) { s.xf = TANK.L; s.arrived = true; s.tArrive = s.t; s.areaArrive = areaIn(s); }

/** Advance the run by dt seconds of tank time. */
export function stepRun(s, dt) {
  s.phys = densities(s.dT);
  const gpEff = s.phys.gp / s.m;
  const Qm3 = s.open && !s.empty ? s.Q / 1000 : 0;
  const q = Qm3 / TANK.W;
  s.cur = currentState(s.m * q, gpEff);
  s.plume = plumeInfo(Qm3 > 0 ? q : s.Q / 1000 / TANK.W, s.phys.gp);
  const last = () => s.track[s.track.length - 1];
  if (Qm3 <= 0) {
    // Valve shut (or reservoir empty): no inflow and no spill. A plume in flight stalls. A formed current keeps
    // spreading as a fixed-volume current: same front condition, h = mean depth (area / x_f).
    if (s.vIn <= 0 || s.phase === "plume") return s;
    s.t += dt;
    if (!s.arrived && s.xf > 0) {
      const h = Math.min(areaIn(s) / s.xf, H_MAX_FRAC * TANK.D), Fr = frontFroude(h / TANK.D), c = Math.sqrt(gpEff * h);
      s.cur = { h, U: Fr * c, Fr, a: h / TANK.D, forced: false, c, slumping: true };
      s.xf += s.cur.U * dt;
      if (s.xf >= TANK.L) arrive(s);
    }
    if (!last() || s.t - last()[0] >= 0.25) s.track.push([s.t, s.xf]);
    return s;
  }
  s.t += dt;
  if (s.phase === "idle") s.phase = "plume";
  const dV = Math.min(Qm3 * dt, RESERVOIR_L / 1000 - s.vIn);   // never feed in more than the reservoir holds
  s.vIn += dV;
  if (s.vIn >= RESERVOIR_L / 1000 - 1e-12) { s.vIn = RESERVOIR_L / 1000; s.empty = true; }
  if (s.phase === "plume") {
    s.pf += dt / s.plume.t;
    if (s.pf >= 1) {
      // The plume has reached the floor (cold) or the surface (warm) and collapses into the gravity current.
      // Water fed in so far forms a first slug of mean depth h at the left wall.
      s.pf = 1; s.phase = "current";
      s.xf = clamp(areaIn(s) / Math.max(s.cur.h, 0.01), 0.02, 0.3 * TANK.L);
    }
  } else if (!s.arrived) {
    s.xf += s.cur.U * dt;
    if (s.xf >= TANK.L) arrive(s);
  }
  // The tank is brim full, so the spill line passes exactly Q. It draws from the top layer at the far end:
  // warm water in cold mode until the cold layer fills the tank; in warm mode cold water until the warm front
  // reaches the far wall, then warm water.
  const coldAtSpill = s.mode === "warm" ? !s.arrived : layerDepth(s) >= TANK.D * 0.98;
  if (coldAtSpill) s.vOutCold += dV; else s.vOutWarm += dV;
  if (!last() || s.t - last()[0] >= 0.25) s.track.push([s.t, s.xf]);
  return s;
}

/** Thickness profile of a head-and-body current (cold shape, also the warm tank-view shape, mirrored). */
function headBody(s, A, xs, n, th, lift, time, raised) {
  const { L, D } = TANK, dx = L / n;
  const h = Math.max(s.cur.h, 0.004);
  const hm = A / xs;
  const hh = Math.max(1.2 * h, hm * 1.1);               // head height
  const r = Math.min(0.9 * hh, xs * 0.5);               // nose radius: steep and blunt
  const xc = xs - r;
  const sinceArr = s.arrived ? s.t - s.tArrive : 0;
  let area = 0;
  for (let i = 0; i < n; i++) {
    const x = (i + 0.5) * dx;
    if (x > xs) { th[i] = 0; continue; }
    let top;
    if (x > xc) { const e = (x - xc) / r; top = hh * Math.sqrt(Math.max(0, 1 - e * e)); }
    else {
      const body = hm * (1.12 - 0.24 * x / xs);          // slightly thicker by the feed end
      top = body + (hh - body) * Math.exp(-(xc - x) / (0.8 * hh)); // head rises out of the body
    }
    th[i] = top; area += top * dx;
  }
  const k = A / Math.max(area, 1e-9);                   // keep the area equal to what went in
  const kw = 2 * Math.PI / (1.3 * hh);                  // billows about 1.3 head heights long
  const om = kw * 0.35 * Math.max(s.cur.U, 0.01);       // drifting back relative to the head
  for (let i = 0; i < n; i++) {
    const x = (i + 0.5) * dx;
    if (x > xs) { th[i] = 0; lift[i] = 0; continue; }
    let top = th[i] * k;
    const back = xc - x;
    if (back > 0) top += 0.16 * hh * Math.exp(-back / (3.5 * hh)) * smooth(0, 0.6 * hh, back) * Math.sin(kw * (x - s.xf) + om * time);
    lift[i] = raised && !s.arrived ? 0.11 * hh * smooth(xs - 0.6 * r, xs, x) : 0; // raised nose on a no-slip floor
    if (s.arrived) {
      // the head runs up the far wall and a bore travels back; the bump settles over a few seconds
      top += 0.7 * hh * Math.exp(-sinceArr / 4) * Math.exp(-(L - x) / Math.max(0.05, 0.25 * hh + sinceArr * s.cur.U * 0.5));
    }
    th[i] = top;
  }
  return { hh };
}

/**
 * Warm-front model shape: a deliberate, stylized atmospheric wedge, not tank physics.
 * Along the top of the tank the new water is thickest at the left (inlet) wall and thins in a straight line to a
 * thin leading edge at the tip, x = x_f. The tip is the front position the model already tracks (U from the
 * gravity-current model, so dT, the valve and the twist-valve rate move it as before).
 * Area: the wedge holds A, the current-fluid area (m V_in / W) at the moment the front reaches the far wall, and
 * keeps it afterwards (warm water leaves by the top spill line, it does not pile up).
 *   inlet + tip thickness = 2 A / x_f.
 *   if that fits with a zero tip and an inlet no deeper than the tank, the tip is zero (a triangle);
 *   otherwise the inlet is held at the tank depth D and the tip takes the rest (a trapezoid), and if even a
 *   full-depth rectangle cannot hold A, the wedge is D deep everywhere and the excess is not drawn.
 * Returns the drawn inlet and tip thickness (m).
 */
function warmWedge(A, xs, n, th) {
  const { L, D } = TANK, dx = L / n;
  const sum = 2 * A / Math.max(xs, 1e-4);
  let h0, ht;
  if (sum <= D) { h0 = sum; ht = 0; }
  else { h0 = D; ht = Math.min(D, sum - D); }
  for (let i = 0; i < n; i++) {
    const x = (i + 0.5) * dx;
    th[i] = x > xs ? 0 : h0 + (ht - h0) * Math.min(1, x / xs);
  }
  return { h0, ht };
}

const _th = new Float64Array(1024), _lift = new Float64Array(1024);

/**
 * Where the new water sits, sampled at n points along the tank. For sample i at x = (i + 0.5) / n * L the new
 * water fills lo[i] < y < hi[i] (metres above the floor); an empty column has hi <= lo. mix[i] is the half-width
 * (m) of the dyed mixing band on the interface. This band is drawn for looks; it is not computed or measured data.
 *   plume phase: a narrow column from the port (y = D/2) falling to the floor (cold) or rising to the surface (warm).
 *   cold:        floor current, steep blunt elliptical head, billows behind it, deepening after the far wall.
 *   warm:        surface wedge (stylized atmospheric shape): straight interface from a thick inlet at the left wall
 *                to a thin leading edge at the tip. See warmWedge.
 * Areas under all shapes equal the current-fluid area (checked in the tests to within 6%).
 */
export function sampleProfile(s, n, lo, hi, mix, time = s.t) {
  const { L, D } = TANK, dx = L / n;
  const warm = s.mode === "warm";
  for (let i = 0; i < n; i++) { lo[i] = 0; hi[i] = 0; mix[i] = 0; }
  if (s.vIn <= 0) return;
  if (s.phase === "plume") {
    const z = clamp(s.pf, 0, 1) * PORT_Y, xw = 0.012 + 0.22 * z;
    for (let i = 0; i < n; i++) {
      const x = (i + 0.5) * dx;
      if (x < PORT_X - 0.012 || x > PORT_X + xw) continue;
      if (warm) { lo[i] = PORT_Y - 0.01; hi[i] = PORT_Y + z; } else { lo[i] = PORT_Y - z; hi[i] = PORT_Y + 0.01; }
      mix[i] = 0.004 + 0.01 * s.pf;
    }
    return;
  }
  if (s.phase !== "current") return;
  const A = areaIn(s);
  const xs = Math.min(s.xf, L);
  const Ashape = s.arrived ? s.areaArrive : A;
  const extra = s.arrived && !warm ? Math.max(0, A - s.areaArrive) : 0; // filling box: cold layer deepens, warm cannot
  const th = _th, lift = _lift;
  if (warm) warmWedge(Ashape, xs, n, th); else headBody(s, Ashape, xs, n, th, lift, time, true);
  if (!warm) {
    for (let i = 0; i < n; i++) {
      const x = (i + 0.5) * dx;
      if (x > xs) continue;
      lo[i] = lift[i]; hi[i] = Math.min(th[i] + extra / L, D);
      mix[i] = 0.0025 + 0.007 * smooth(0, 1, (xs - x) / (0.6 * Math.max(s.cur.h, 0.02)));
    }
    return;
  }
  for (let i = 0; i < n; i++) {
    const x = (i + 0.5) * dx;
    if (x > xs) { lo[i] = D; hi[i] = D; continue; }
    lo[i] = D - clamp(th[i], 0, D); hi[i] = D;
    mix[i] = 0.0025 + 0.006 * smooth(0, 1, (xs - x) / (0.6 * Math.max(s.cur.h, 0.02)));
  }
}

/**
 * Warm-front model, for the readouts: the drawn wedge's thickness at the inlet wall and at its tip, its interface
 * slope (thickness drop per metre) and how much of the current-fluid area it holds (drawn / target, 1 = exact).
 * Null before the current has formed.
 */
export function warmWedgeInfo(s) {
  if (s.mode !== "warm" || s.phase !== "current" || !(s.xf > 0)) return null;
  const xs = Math.min(s.xf, TANK.L), A = s.arrived ? s.areaArrive : areaIn(s);
  const { h0, ht } = warmWedge(A, xs, 2, _th);
  return { inlet: h0, tip: ht, slope: (h0 - ht) / xs, drawn: (h0 + ht) / 2 * xs, target: A };
}

/** Area (m^2) of the new water in a sampled profile. */
export function profileArea(lo, hi, n) {
  let a = 0;
  for (let i = 0; i < n; i++) a += Math.max(0, hi[i] - lo[i]);
  return a * TANK.L / n;
}

/** Where did the student say the new water would go, and where did it go? y is metres above the floor. */
export function judgePrediction(mode, y) {
  const f = y / TANK.D;
  const said = f < 0.4 ? "down" : f > 0.6 ? "up" : "straight across";
  const went = mode === "cold" ? "down" : "up";
  return { said, went, right: said === went };
}
