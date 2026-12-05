// Gravity Well Sandbox VR: the physics. Exact inverse-square central gravity in the sheet plane, sun fixed at the
// origin, no marble-marble forces. Fixed-step kick-drift-kick leapfrog at PHYS.hz, subdivided only close to the sun.
// No DOM and no WebGL here, so node tests run the same code the headset runs. Equations: PHYSICS.md.
import { PHYS, THROW, SHEET, SUNS, NUDGE, LIMITS, CHIME, WEDGE, TRAIL, DEFAULT_SUN, MARBLE_ORDER, marbleSpec, SHIPPED, SHIPPED_RADIUS } from "./gw-config.js";

const TAU = Math.PI * 2;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// ---------------- the integrator ----------------
/** a = -GM r_hat / r^2 outside rs. Inside rs (only ever inside the sun's sphere) the field of a uniform ball, -GM r / rs^3,
 *  which is continuous at rs and finite at the centre. Returns [ax, az]. */
export function accel(x, z, GM, rs = 0) {
  const r2 = x * x + z * z, r = Math.sqrt(r2);
  const k = r >= rs && r > 0 ? -GM / (r2 * r) : -GM / (rs * rs * rs || 1e-12);
  return [k * x, k * z];
}
/** One kick-drift-kick leapfrog step (velocity Verlet) on b = { x, z, vx, vz }. Symplectic, time-reversible, and for a
 *  central force it conserves angular momentum exactly (both the kick and the drift leave r x v unchanged). */
export function leapfrog(b, GM, h, rs = 0) {
  let a = accel(b.x, b.z, GM, rs);
  b.vx += 0.5 * h * a[0]; b.vz += 0.5 * h * a[1];
  b.x += h * b.vx; b.z += h * b.vz;
  a = accel(b.x, b.z, GM, rs);
  b.vx += 0.5 * h * a[0]; b.vz += 0.5 * h * a[1];
  return b;
}
/** Substeps for one base step: 1 everywhere except close to the sun, where h must stay under eta * sqrt(r^3 / GM). */
export function substepsFor(r, GM, h, eta = PHYS.adaptiveEta) {
  if (!(GM > 0)) return 1;
  const tdyn = Math.sqrt(Math.max(r, 1e-4) ** 3 / GM);
  return clamp(Math.ceil(h / (eta * tdyn)), 1, PHYS.maxSub);
}
/** Advance one base step h (adaptive substeps near the sun). */
export function advance(b, GM, h, rs = 0) {
  const n = substepsFor(Math.hypot(b.x, b.z), GM, h);
  for (let i = 0; i < n; i++) leapfrog(b, GM, h / n, rs);
  return n;
}

// ---------------- orbital elements ----------------
/** Osculating elements of a planar Kepler orbit. a is Infinity when unbound. omega is the periapsis angle atan2(z, x). */
export function elements(b, GM) {
  const r = Math.hypot(b.x, b.z), v2 = b.vx * b.vx + b.vz * b.vz;
  const E = 0.5 * v2 - GM / r, h = b.x * b.vz - b.z * b.vx;
  const rv = b.x * b.vx + b.z * b.vz;
  const ex = ((v2 - GM / r) * b.x - rv * b.vx) / GM, ez = ((v2 - GM / r) * b.z - rv * b.vz) / GM;
  const e = Math.hypot(ex, ez);
  const a = E < 0 ? -GM / (2 * E) : Infinity;
  return { r, E, h, e, a, omega: Math.atan2(ez, ex), period: E < 0 ? TAU * Math.sqrt(a ** 3 / GM) : Infinity,
    peri: a === Infinity ? (h * h / GM) / (1 + e) : a * (1 - e), apo: a === Infinity ? Infinity : a * (1 + e) };
}

// ---------------- hand to orbit ----------------
/** Release velocity on the sheet from a planar hand velocity (world m/s, already projected onto the sheet plane).
 *  speed = gain * |hand|, then a soft knee caps it at the speed whose orbit turns back at THROW.apoCap, so typical
 *  flicks make bound orbits that stay on the sheet. A very slow hand is a set-down (zero velocity). */
export function releaseVelocity(vx, vz, x, z, GM, gain = THROW.gainXR) {
  const hand = Math.hypot(vx, vz);
  if (hand < THROW.minHand || !(GM > 0)) return [0, 0];
  const ux = vx / hand, uz = vz / hand, s = hand * gain;
  const r0 = Math.hypot(x, z), cap = Math.max(THROW.apoCap, r0 * 1.02);
  const apoAt = (sp) => elements({ x, z, vx: ux * sp, vz: uz * sp }, GM).apo;
  // the largest speed along this direction whose apoapsis stays inside the cap (apo grows with speed)
  let lo = 0, hi = Math.sqrt(2 * GM / Math.max(r0, 1e-3)) * 1.001;
  if (apoAt(lo) > cap) hi = 0;
  for (let i = 0; i < 40 && hi > 0; i++) { const m = 0.5 * (lo + hi); if (apoAt(m) <= cap) lo = m; else hi = m; }
  const L = lo, k = THROW.knee;
  const sp = s <= k * L ? s : k * L + (1 - k) * L * Math.tanh((s - k * L) / ((1 - k) * L || 1));
  return [ux * sp, uz * sp];
}

// ---------------- Law 3: one chime per lap, pitch from the semi-major axis ----------------
/** Major pentatonic note for a semi-major axis: the smallest orbits ring highest. Monotonic, quantized to the scale. */
export function chimeDegree(a) {
  if (!(a > 0) || !Number.isFinite(a)) return null;
  const n = CHIME.scale.length * CHIME.octaves;
  const u = clamp((Math.log(CHIME.aLow) - Math.log(a)) / (Math.log(CHIME.aLow) - Math.log(CHIME.aHigh)), 0, 1);
  return Math.round(u * (n - 1));
}
export function chimeFreq(a) {
  const d = chimeDegree(a), L = CHIME.scale.length;
  if (d == null) return null;
  const f = CHIME.baseHz * Math.pow(2, (12 * Math.floor(d / L) + CHIME.scale[d % L]) / 12);
  return Number.isFinite(f) && f > 0 ? f : null;
}

// ---------------- the sandbox ----------------
export const playMass = (S) => SUNS[S.sun.id].playMass * S.sun.nudge;
export const gm = (S) => PHYS.gmPerMass * playMass(S);
export const sunRadius = (S) => SUNS[S.sun.id].radius;
export const targetDepth = (S) => Math.min(SHEET.depthCap, SHEET.depthPerMass * playMass(S));

/** Visual only: sheet height below the rim at radius r, a scaled -1/r clamped to a flat floor inside the sun's radius. */
export function wellShape(r, core, R = SHEET.radius) {
  const rr = Math.max(r, core);
  return clamp((1 / rr - 1 / R) / (1 / core - 1 / R), 0, 1);
}
export const sheetHeight = (S, x, z) => SHEET.rimY - S.depth * wellShape(Math.hypot(x, z), sunRadius(S));

export function createSim({ sun = DEFAULT_SUN } = {}) {
  const S = { t: 0, acc: 0, paused: false, sun: { id: SUNS[sun] ? sun : DEFAULT_SUN, nudge: 1 }, depth: 0,
    marbles: [], trails: [], wedges: [], wedgesOn: false, wedgeFocus: 0, wedgeKey: "", nextId: 1, events: [], spawnCursor: 0, swaps: 0 };
  S.depth = targetDepth(S);
  return S;
}
export const liveMarbles = (S) => S.marbles.filter((m) => !m.fade);
export const marbleById = (S, id) => S.marbles.find((m) => m.id === id) || null;

function endTrail(S, m) { const tr = S.trails.find((t) => t.id === m.trail); if (tr) tr.done = true; m.trail = 0; }
function startFade(S, m, kind) { if (m.fade) return; m.fade = 1e-6; m.fadeKind = kind; m.held = false; endTrail(S, m); }
/** Law 2: fans belong only to the most recently thrown or grabbed marble. Earlier fans fade out in WEDGE.clear seconds. */
export function setWedgeFocus(S, id) {
  for (const w of S.wedges) if (w.retireT == null) w.retireT = S.t;
  S.wedgeFocus = id || 0; S.wedgeKey = "";
}

/** A new marble, held (in a hand, on the pointer). Enforces the cap: the oldest live marble fades. */
export function spawnHeld(S, body, x, z) {
  const spec = marbleSpec(body); if (!spec) return null;
  const live = liveMarbles(S).sort((a, b) => a.born - b.born);
  while (live.length >= LIMITS.maxActive) startFade(S, live.shift(), "cap");
  const radius = (SHIPPED.includes(body) && SHIPPED_RADIUS[body]) || spec.radius;
  const m = { id: S.nextId++, body, radius, x, z, vx: 0, vz: 0, held: true, born: S.t, fade: 0, fadeKind: "", theta: Math.atan2(z, x), lapAcc: 0, laps: 0, trail: 0, flightT0: S.t, nextSample: 0 };
  S.marbles.push(m); setWedgeFocus(S, m.id); return m;
}
/** The next body for a flat drag that starts on empty sheet. Cycles through the set, smallest first. */
export function nextBody(S) { const b = MARBLE_ORDER[S.spawnCursor % MARBLE_ORDER.length]; S.spawnCursor++; return b; }
/** Catch a flying marble: it stops, and its trail is left to fade. */
export function catchMarble(S, id) { const m = marbleById(S, id); if (!m || m.fade) return null; m.held = true; m.vx = m.vz = 0; endTrail(S, m); setWedgeFocus(S, m.id); return m; }
export function moveHeld(S, id, x, z) { const m = marbleById(S, id); if (!m || !m.held) return; m.x = x; m.z = z; }
/** Let go with a planar hand velocity (world m/s). gain picks the XR or the flat mapping. Returns the sheet velocity. */
export function release(S, id, hvx, hvz, gain = THROW.gainXR) {
  const m = marbleById(S, id); if (!m || !m.held) return null;
  const r = Math.hypot(m.x, m.z);
  m.held = false;
  if (r > SHEET.radius) { startFade(S, m, "edge"); return [0, 0]; }
  const v = releaseVelocity(hvx, hvz, m.x, m.z, gm(S), gain); m.vx = v[0]; m.vz = v[1];
  m.theta = Math.atan2(m.z, m.x); m.lapAcc = 0; m.flightT0 = S.t; m.nextSample = S.t;
  const tr = { id: S.nextId++, marble: m.id, body: m.body, pts: [], done: false, life: trailLifeFor(m, gm(S)) }; S.trails.push(tr); m.trail = tr.id;
  setWedgeFocus(S, m.id);
  return v;
}
/** Into the tray or the bin: the marble fades out. */
export function removeMarble(S, id, kind = "bin") { const m = marbleById(S, id); if (m) startFade(S, m, kind); return !!m; }

export function setSun(S, id) { if (!SUNS[id] || (S.sun.id === id && S.sun.nudge === 1)) return false; S.sun.id = id; S.sun.nudge = 1; S.swaps++; return true; }
/** Grab-and-squeeze: nudge the active sun's mass by a fraction of its base (clamped to NUDGE.min..max). */
export function nudgeSun(S, delta) { const n = clamp(S.sun.nudge + delta, NUDGE.min, NUDGE.max); const ch = n !== S.sun.nudge; S.sun.nudge = n; return ch; }
export function setWedges(S, on) {
  S.wedgesOn = !!on;
  if (!on) { for (const w of S.wedges) if (w.retireT == null) w.retireT = S.t; S.wedgeKey = ""; }
  else { S.wedgeKey = ""; syncEqualTimeWedges(S); }
  return S.wedgesOn;
}
export function setPaused(S, p) { S.paused = !!p; return S.paused; }
/** Clear everything: every marble, trail and wedge goes, and the medium sun returns at its base mass. */
export function resetAll(S) { for (const m of S.marbles) if (!m.fade) startFade(S, m, "reset"); for (const t of S.trails) t.done = true; S.wedges.length = 0; S.wedgeFocus = 0; S.wedgeKey = ""; setSun(S, DEFAULT_SUN); S.sun.nudge = 1; return true; }

function sample(S, m) {
  const tr = S.trails.find((t) => t.id === m.trail);
  if (tr) { tr.pts.push({ x: m.x, z: m.z, t: S.t }); if (tr.pts.length > TRAIL.maxPoints) tr.pts.splice(0, tr.pts.length - TRAIL.maxPoints); }
}

function substep(S, h) {
  const GM = gm(S), rs = sunRadius(S), R = SHEET.radius;
  for (const m of S.marbles) {
    if (m.held || m.gone) continue;
    if (m.fade) { if (m.fadeKind === "edge") advance(m, GM, h, rs); continue; }
    advance(m, GM, h, rs);
    const r = Math.hypot(m.x, m.z);
    if (r <= rs) { startFade(S, m, "sun"); continue; }
    if (r > R) { startFade(S, m, "edge"); continue; }
    const th = Math.atan2(m.z, m.x); m.lapAcc += wrap(th - m.theta); m.theta = th;
    if (Math.abs(m.lapAcc) >= TAU) {
      m.lapAcc -= Math.sign(m.lapAcc) * TAU; m.laps++;
      const el = elements(m, GM);
      const freq = (el.E < 0 && Number.isFinite(el.a)) ? chimeFreq(el.a) : null;
      if (freq != null) S.events.push({ type: "chime", id: m.id, body: m.body, a: el.a, freq, x: m.x, z: m.z, t: S.t });
    }
    if (S.t + 1e-9 >= m.nextSample) { sample(S, m); m.nextSample += 1 / PHYS.trailHz; if (m.nextSample < S.t) m.nextSample = S.t + 1 / PHYS.trailHz; }
  }
}

/** Advance the sandbox by a frame dt (fixed 1/hz steps inside). Pause freezes everything. */
export function step(S, dt) {
  if (S.paused) return 0;
  dt = clamp(dt, 0, PHYS.maxFrame);
  const goal = targetDepth(S); S.depth += (goal - S.depth) * (1 - Math.exp(-SHEET.depthEase * dt));
  const h = 1 / PHYS.hz; S.acc += dt; let n = 0;
  while (S.acc >= h) { S.acc -= h; S.t += h; substep(S, h); n++; }
  for (const m of S.marbles) if (m.fade && !m.gone) { m.fade += dt / (m.fadeKind === "sun" ? LIMITS.sunSwallow : LIMITS.fadeOut); if (m.fade >= 1) m.gone = true; }
  easeTrails(S, dt);
  syncEqualTimeWedges(S);
  S.wedges = S.wedges.filter((w) => wedgeAlpha(S, w) > 0);
  S.marbles = S.marbles.filter((m) => !m.gone);
  return n;
}

/** Visible trail duration for a body: one current period, clamped, or the cap if unbound. */
export function trailLifeFor(b, GM) {
  const el = elements(b, GM);
  if (!(el.E < 0) || !Number.isFinite(el.period) || !(el.period > 0)) return TRAIL.maxLife;
  return clamp(el.period, TRAIL.minLife, TRAIL.maxLife);
}
function easeTrails(S, dt) {
  const GM = gm(S);
  for (const tr of S.trails) {
    if (!tr.done) {
      const m = marbleById(S, tr.marble);
      if (m && !m.held && !m.fade) {
        const goal = trailLifeFor(m, GM);
        if (tr.life == null) tr.life = goal;
        else tr.life += (goal - tr.life) * (1 - Math.exp(-TRAIL.lifeEase * dt));
      }
    }
    const life = tr.life || TRAIL.maxLife;
    if (tr.pts.length && S.t - tr.pts[0].t > life) {
      const cut = tr.pts.findIndex((p) => S.t - p.t <= life);
      tr.pts.splice(0, cut < 0 ? tr.pts.length : cut);
    }
  }
  S.trails = S.trails.filter((tr) => !(tr.done && tr.pts.length < 2));
}
/** Opacity of a trail sample: solid until the oldest TRAIL.fade of its life, then a soft fade to 0. */
export function trailAlpha(now, t, life) {
  const fade = (life || 0) * TRAIL.fade, age = now - t;
  if (!(life > 0) || age >= life) return 0;
  if (!(fade > 0) || age <= life - fade) return 1;
  return clamp((life - age) / fade, 0, 1);
}
export function wedgeAlpha(S, w) {
  if (w.retireT != null) return clamp(1 - (S.t - w.retireT) / WEDGE.clear, 0, 1);
  return 1;
}

/** Position on a bound Kepler ellipse at time t after periapsis (planar, Y-up sheet). */
export function keplerPosition(el, tFromPeri) {
  if (!(el.period > 0) || !Number.isFinite(el.period) || !(el.a > 0)) return null;
  const n = TAU / el.period;
  let M = n * tFromPeri;
  M = ((M % TAU) + TAU) % TAU;
  let E = el.e < 0.8 ? M : Math.PI;
  for (let i = 0; i < 20; i++) {
    const dE = (E - el.e * Math.sin(E) - M) / (1 - el.e * Math.cos(E) || 1e-12);
    E -= dE;
    if (Math.abs(dE) < 1e-12) break;
  }
  const r = el.a * (1 - el.e * Math.cos(E));
  const nu = Math.atan2(Math.sqrt(Math.max(0, 1 - el.e * el.e)) * Math.sin(E), Math.cos(E) - el.e);
  const ang = el.omega + nu;
  return { x: r * Math.cos(ang), z: r * Math.sin(ang) };
}

/** Eight (or count) equal-time fans of one period, locked to periapsis. Null when the orbit is unbound. */
export function equalTimeWedges(b, GM, count = WEDGE.count, samples = WEDGE.samples) {
  const el = elements(b, GM);
  if (!(el.E < 0) || !Number.isFinite(el.period) || !(el.period > 0) || !(el.a > 0)) return null;
  const out = [];
  const dt = el.period / count;
  for (let k = 0; k < count; k++) {
    const pts = [];
    for (let i = 0; i <= samples; i++) {
      const p = keplerPosition(el, (k + i / samples) * dt);
      if (p) pts.push(p);
    }
    if (pts.length >= 2) out.push({ k, pts });
  }
  return out.length ? { el, wedges: out } : null;
}

function orbitKey(m, GM) {
  const el = elements(m, GM);
  if (!(el.E < 0) || !Number.isFinite(el.a) || !(el.a > 0)) return "unbound:" + m.id;
  return [m.id, el.a.toFixed(4), el.e.toFixed(3), el.omega.toFixed(3), GM.toFixed(5)].join("|");
}

/** Rebuild the focus marble's eight-slice pie when the orbit (or mass) changes. Unbound flights get no closed pie. */
export function syncEqualTimeWedges(S) {
  if (!S.wedgesOn) return;
  const m = marbleById(S, S.wedgeFocus);
  if (!m || m.held || m.fade || m.gone) return;
  const key = orbitKey(m, gm(S));
  if (key === S.wedgeKey) return;
  for (const w of S.wedges) if (w.retireT == null) w.retireT = S.t;
  S.wedgeKey = key;
  if (key.startsWith("unbound:")) return;
  const built = equalTimeWedges(m, gm(S));
  if (!built) return;
  for (const w of built.wedges) S.wedges.push({ marble: m.id, body: m.body, k: w.k, t0: S.t, pts: w.pts, retireT: null });
}

