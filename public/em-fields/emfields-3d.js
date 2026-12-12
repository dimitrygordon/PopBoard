// E&M Fields: pure 3D extensions of emfields-physics.js for the VR bench (3D rules only).
// Pure: no DOM, no three.js. Every in-plane quantity still comes from emfields-physics.js; this file only adds the
// out-of-plane parts, and each function equals its 2D twin at z = 0 (tests/emfields-3d.test.mjs, relative error under 1e-12).
// Sim frame: x right, y up the page, z out of the page. Vectors are { x, y, z }.
// Claims for Tesla: docs/em-fields-vr-science.md.
import { K, MU0, NC, LINES_PER_NC, cyclotronPeriod } from "./emfields-physics.js";

const ZERO = Object.freeze({ x: 0, y: 0, z: 0 });
export const dot3 = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
export const cross3 = (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
export const len3 = (a) => Math.hypot(a.x, a.y, a.z);
export const unit3 = (a) => { const l = len3(a); return l > 0 ? { x: a.x / l, y: a.y / l, z: a.z / l } : { x: 0, y: 0, z: 0 }; };
export const UP = Object.freeze({ x: 0, y: 0, z: 1 });     // out of the page

// ---------- electric field and potential of point charges in 3D (same k q / r^2) ----------
export function eFieldFrom3(c, x, y, z) {
  const dx = x - c.x, dy = y - c.y, dz = z - (c.z || 0);
  const r2 = dx * dx + dy * dy + dz * dz;
  if (r2 === 0) return { x: 0, y: 0, z: 0 };
  const s = K * c.q / (r2 * Math.sqrt(r2));
  return { x: s * dx, y: s * dy, z: s * dz };
}
export function eField3(charges, x, y, z) {
  let ex = 0, ey = 0, ez = 0;
  for (const c of charges) { const e = eFieldFrom3(c, x, y, z); ex += e.x; ey += e.y; ez += e.z; }
  return { x: ex, y: ey, z: ez };
}
export function potentialFrom3(c, x, y, z) {
  const dz = z - (c.z || 0);
  const r = dz === 0 ? Math.hypot(x - c.x, y - c.y) : Math.hypot(x - c.x, y - c.y, dz);
  return r === 0 ? (c.q >= 0 ? Infinity : -Infinity) : K * c.q / r;
}
export function potential3(charges, x, y, z) {
  let v = 0;
  for (const c of charges) v += potentialFrom3(c, x, y, z);
  return v;
}

// ---------- infinite straight wire along an arbitrary unit direction u (Tesla override 3) ----------
// w: { x, y, z?, I, u? } passes through (x, y, z); u defaults to +z (the desktop's wires, out of the page for +I).
//   r_perp = r - (r . u) u
//   B = mu0 I (u x r_perp) / (2 pi |r_perp|^2), and B = 0 when |r_perp| = 0 (on the wire).
export const WIRE_EPS2 = 1e-18;                              // m^2: closer than 1 nm to the axis counts as on the wire
export function wireB3(w, x, y, z) {
  const u = w.u || UP;
  const rx = x - w.x, ry = y - w.y, rz = z - (w.z || 0);
  const ru = rx * u.x + ry * u.y + rz * u.z;
  const px = rx - ru * u.x, py = ry - ru * u.y, pz = rz - ru * u.z;      // r_perp
  const d2 = px * px + py * py + pz * pz;
  if (d2 <= WIRE_EPS2) return { x: 0, y: 0, z: 0 };
  const s = MU0 * w.I / (2 * Math.PI * d2);
  return { x: s * (u.y * pz - u.z * py), y: s * (u.z * px - u.x * pz), z: s * (u.x * py - u.y * px) };
}
export function wiresB3(wires, x, y, z) {
  let bx = 0, by = 0, bz = 0;
  for (const w of wires) { const b = wireB3(w, x, y, z); bx += b.x; by += b.y; bz += b.z; }
  return { x: bx, y: by, z: bz };
}
/** Distance from a point to a wire's axis (|r_perp|). */
export function wireDistance(w, x, y, z) {
  const u = w.u || UP, rx = x - w.x, ry = y - w.y, rz = z - (w.z || 0), ru = rx * u.x + ry * u.y + rz * u.z;
  return Math.hypot(rx - ru * u.x, ry - ru * u.y, rz - ru * u.z);
}

// ---------- Lorentz force and the 3D Boris pusher (Tesla override 4) ----------
/** F = q (E + v x B), full cross product. */
export function lorentz3(q, v, E, B) {
  return {
    x: q * (E.x + (v.y * B.z - v.z * B.y)),
    y: q * (E.y + (v.z * B.x - v.x * B.z)),
    z: q * (E.z + (v.x * B.y - v.y * B.x))
  };
}
/** One 3D Boris step. p: { x, y, z, vx, vy, vz }; fields(x, y, z) -> { Ex, Ey, Ez, Bx, By, Bz }.
 *  Exact speed in a pure magnetic field; equals borisStep() of emfields-physics.js when z, vz, Ez, Bx and By are 0. */
export function borisStep3(p, q, m, dt, fields) {
  const f = fields(p.x, p.y, p.z);
  const h = q * dt / (2 * m);
  let vx = p.vx + h * f.Ex, vy = p.vy + h * f.Ey, vz = p.vz + h * f.Ez;
  const tx = h * f.Bx, ty = h * f.By, tz = h * f.Bz;
  const tt = tx * tx + ty * ty + tz * tz;
  const sx = 2 * tx / (1 + tt), sy = 2 * ty / (1 + tt), sz = 2 * tz / (1 + tt);
  const ux = vx + (vy * tz - vz * ty), uy = vy + (vz * tx - vx * tz), uz = vz + (vx * ty - vy * tx);
  vx += uy * sz - uz * sy; vy += uz * sx - ux * sz; vz += ux * sy - uy * sx;
  vx += h * f.Ex; vy += h * f.Ey; vz += h * f.Ez;
  return { x: p.x + vx * dt, y: p.y + vy * dt, z: p.z + vz * dt, vx, vy, vz };
}
/** Advance by time seconds. Substeps are capped at T/80 of the local gyration period, using |B| including the wires'
 *  field (so the smallest period wins), plus the desktop's charge-distance and acceleration caps. near(x, y, z) is
 *  the distance to the nearest charge or wire axis. Returns { p, done, steps, left } so a caller can carry the rest. */
export const SUBSTEPS_PER_PERIOD = 80;
export function advance3(p, part, time, fields, opts = {}) {
  const maxSteps = opts.maxSteps || 4000;
  const near = opts.near || (() => Infinity);
  let left = time, steps = 0, cur = p;
  while (left > 0 && steps < maxSteps) {
    const f = fields(cur.x, cur.y, cur.z);
    const v = Math.hypot(cur.vx, cur.vy, cur.vz) || 1;
    let dt = left;
    const Bm = Math.hypot(f.Bx, f.By, f.Bz);
    if (Bm) dt = Math.min(dt, cyclotronPeriod(part.m, part.q, Bm) / SUBSTEPS_PER_PERIOD);
    dt = Math.min(dt, 0.01 * Math.max(near(cur.x, cur.y, cur.z), 1e-4) / v);
    const a = Math.hypot(f.Ex, f.Ey, f.Ez) * Math.abs(part.q) / part.m;
    if (a > 0) dt = Math.min(dt, 0.02 * v / a + 1e-12);
    cur = borisStep3(cur, part.q, part.m, dt, fields);
    left -= dt; steps++;
  }
  return { p: cur, done: left <= 0, steps, left: Math.max(0, left) };
}

// ---------- helix in a uniform B ----------
/** Radius from the perpendicular speed and pitch from |v_parallel|: r = m v_perp / (|q| B), pitch = 2 pi m |v_par| / (|q| B). */
export function helix(part, v, B) {
  const Bm = len3(B);
  if (!Bm) return { radius: Infinity, pitch: Infinity, vPar: 0, vPerp: len3(v), period: Infinity };
  const b = { x: B.x / Bm, y: B.y / Bm, z: B.z / Bm };
  const vPar = dot3(v, b);
  const vPerp = Math.hypot(v.x - vPar * b.x, v.y - vPar * b.y, v.z - vPar * b.z);
  const T = cyclotronPeriod(part.m, part.q, Bm);
  return { radius: part.m * vPerp / (Math.abs(part.q) * Bm), pitch: Math.abs(vPar) * T, vPar, vPerp, period: T };
}
/** Is v nearly parallel to B? Then v x B is tiny and the ghost hand and force arrow are hidden (override 4). */
export const PARALLEL_SIN = Math.sin(5 * Math.PI / 180);
export function nearlyParallel(v, B) {
  const lv = len3(v), lb = len3(B);
  if (!lv || !lb) return true;
  return len3(cross3(v, B)) / (lv * lb) < PARALLEL_SIN;
}
/** Wire steering: radial part of q v x B for a particle near a wire. +1 = pulled toward the wire, -1 = pushed away, 0 = none.
 *  A +q moving parallel to +I is pulled toward the wire; antiparallel is pushed away; electrons the opposite. */
export function wireSteer(q, v, w, pos) {
  const B = wireB3(w, pos.x, pos.y, pos.z || 0), F = lorentz3(q, v, ZERO, B);
  const u = w.u || UP, rx = pos.x - w.x, ry = pos.y - w.y, rz = (pos.z || 0) - (w.z || 0), ru = rx * u.x + ry * u.y + rz * u.z;
  const radial = { x: rx - ru * u.x, y: ry - ru * u.y, z: rz - ru * u.z };
  const s = dot3(F, radial);
  return Math.abs(s) < 1e-300 ? 0 : s < 0 ? 1 : -1;
}

// ---------- field lines in 3D (Fibonacci-sphere seeds, the desktop's line counts) ----------
export function linesFor(q) { return Math.max(4, Math.min(48, Math.round(LINES_PER_NC * Math.abs(q) / NC))); }
export function fibonacciSphere(n) {
  const out = [], ga = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const z = 1 - 2 * (i + 0.5) / n, r = Math.sqrt(Math.max(0, 1 - z * z)), a = i * ga;
    out.push({ x: r * Math.cos(a), y: r * Math.sin(a), z });
  }
  return out;
}
/** bounds: { x0, x1, y0, y1, z0, z1 }. Lines per charge = clamp(round(6 |q| / nC), 4, 48), exactly as desktop. */
export function traceFieldLines3(charges, bounds, opts = {}) {
  const r0 = opts.r0 || 0.012, step = opts.step || 0.003, maxN = opts.maxN || 900;
  const pos = charges.filter((c) => c.q > 0), neg = charges.filter((c) => c.q < 0);
  const seeds = pos.length ? pos : neg, dir = pos.length ? 1 : -1, lines = [];
  for (const c of seeds) {
    const cz = c.z || 0;
    for (const s of fibonacciSphere(linesFor(c.q))) {
      let x = c.x + r0 * s.x, y = c.y + r0 * s.y, z = cz + r0 * s.z;
      const pts = [[x, y, z]];
      for (let k = 0; k < maxN; k++) {
        const e1 = eField3(charges, x, y, z), m1 = len3(e1) || 1;
        const mx = x + dir * 0.5 * step * e1.x / m1, my = y + dir * 0.5 * step * e1.y / m1, mz = z + dir * 0.5 * step * e1.z / m1;
        const e2 = eField3(charges, mx, my, mz), m2 = len3(e2) || 1;
        x += dir * step * e2.x / m2; y += dir * step * e2.y / m2; z += dir * step * e2.z / m2;
        pts.push([x, y, z]);
        if (x < bounds.x0 || x > bounds.x1 || y < bounds.y0 || y > bounds.y1 || z < bounds.z0 || z > bounds.z1) break;
        if (charges.some((o) => o !== c && Math.hypot(x - o.x, y - o.y, z - (o.z || 0)) < r0 * 0.8)) break;
      }
      lines.push(pts);
    }
  }
  return lines;
}

// ---------- slice card: potential sampled on a horizontal sheet at height z ----------
/** Returns { grid, nx, ny, x0, y0, dx, dy } ready for contourSegments() of emfields-physics.js. At z = 0 it equals the
 *  desktop's potential on the page plane. */
export function sliceGrid(charges, rect, z = 0, nx = 96, ny = 64) {
  const dx = (rect.x1 - rect.x0) / (nx - 1), dy = (rect.y1 - rect.y0) / (ny - 1), grid = new Float64Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) grid[j * nx + i] = potential3(charges, rect.x0 + i * dx, rect.y0 + j * dy, z);
  return { grid, nx, ny, x0: rect.x0, y0: rect.y0, dx, dy };
}
/** Landscape height: potential clamped near the charges (display only), mapped to -1..1. */
export const LANDSCAPE_CLAMP_V = 1500;
export const landscapeHeight = (V) => (Number.isFinite(V) ? Math.max(-1, Math.min(1, V / LANDSCAPE_CLAMP_V)) : V > 0 ? 1 : -1);
