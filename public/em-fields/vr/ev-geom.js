// E&M Fields VR: pure mapping from the sim (the page) to the bench scene, per-station layout, vector scaling and
// line budgets. No three.js, node-testable (tests/ev-geom.test.mjs). Layout only: no physics here.
// Sim frame: x right, y up the page, z out of the page. Scene frame (three.js): X right, Y up, Z toward the viewer.
// The page is the bench top: scene X = S x, scene Y = plane + S z, scene Z = -S y. The matrix has determinant +1,
// so cross products map to cross products and "out of the page" is up, toward the student's face.
import { VIEW, VIEW_H, SELECTOR, MODES } from "../emfields-physics.js";
import { arrowLen } from "../emfields-render.js";

export const MAP = Object.freeze([[1, 0, 0], [0, 0, 1], [0, -1, 0]]);
export const det3 = (m) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
/** A sim direction in scene axes (no scale): [x, z, -y]. */
export const dirToScene = (v) => [v.x, v.z || 0, -v.y];
export const dirFromScene = (d) => ({ x: d[0], y: -d[2], z: d[1] });

export const BENCH = Object.freeze({ w: 1.6, d: 0.9, top: 0.82, cx: 0, cz: -0.62, areaW: 1.0, areaD: 0.7, lift: 0.14, thick: 0.05 });
export const PLANE_Y = BENCH.top + BENCH.lift;        // the page plane (sim z = 0) floats 14 cm above the bench top
/** The desktop view rectangle per mode (viewOf in emfields-ui.js): width, height and center, in sim meters. */
export const VIEWS = Object.freeze({
  field: Object.freeze({ w: VIEW, h: VIEW_H, ox: 0, oy: 0 }),
  potential: Object.freeze({ w: VIEW, h: VIEW_H, ox: 0, oy: 0 }),
  magnetic: Object.freeze({ w: VIEW, h: VIEW_H, ox: 0, oy: 0 }),
  cyclotron: Object.freeze({ w: 0.6, h: 0.48, ox: 0, oy: 0 }),
  selector: Object.freeze({ w: 0.48, h: 0.16, ox: SELECTOR.L / 2 + 0.01, oy: 0 }),
  sandbox: Object.freeze({ w: VIEW, h: VIEW_H, ox: 0, oy: 0 })
});
/** Display scale (scene meters per sim meter) so the mode's view fills the 1.0 x 0.7 m bench area. */
export function scaleFor(mode) { const v = VIEWS[mode] || VIEWS.field; return Math.min(BENCH.areaW / v.w, BENCH.areaD / v.h); }
export function rectOf(mode) { const v = VIEWS[mode] || VIEWS.field; return { x0: v.ox - v.w / 2, x1: v.ox + v.w / 2, y0: v.oy - v.h / 2, y1: v.oy + v.h / 2 }; }
/** Sim point to scene point, in the room (bench) frame. */
export function toScene(mode, x, y, z = 0) {
  const v = VIEWS[mode] || VIEWS.field, S = scaleFor(mode);
  return [BENCH.cx + S * (x - v.ox), PLANE_Y + S * z, BENCH.cz - S * (y - v.oy)];
}
export function fromScene(mode, X, Y, Z) {
  const v = VIEWS[mode] || VIEWS.field, S = scaleFor(mode);
  return { x: (X - BENCH.cx) / S + v.ox, y: -(Z - BENCH.cz) / S + v.oy, z: (Y - PLANE_Y) / S };
}
/** Keep a dragged part inside the view rectangle (the desktop clamps with a 1 cm margin). */
export function clampToView(mode, x, y, m = 0.01) {
  const r = rectOf(mode);
  return { x: Math.min(r.x1 - m, Math.max(r.x0 + m, x)), y: Math.min(r.y1 - m, Math.max(r.y0 + m, y)) };
}
/** Off the bench into the bin: released more than 3 cm (sim) outside the view rectangle. */
export function inBin(mode, x, y, m = 0.03) { const r = rectOf(mode); return x < r.x0 - m || x > r.x1 + m || y < r.y0 - m || y > r.y1 + m; }
/** 3D rules: charges and the launch point may leave the page by up to 0.15 m (sim), but not through the bench. */
export function zLimits(mode) { return { z0: -(BENCH.lift - 0.02) / scaleFor(mode), z1: 0.25 / scaleFor(mode) }; }
export const clampZ = (mode, z) => { const L = zLimits(mode); return Math.max(L.z0, Math.min(L.z1, z)); };
/** The bench volume: 3D field lines and parts live between the stage posts and this height above the page plane (scene m). */
export const VOLUME_TOP = 0.25;

/** Pole pieces for a uniform B (schematic electromagnet). B up (+z, out of the page) means the field leaves the LOWER
 *  pole, so the lower pole is N (red) and the upper is S (blue); B down is the reverse. Field lines leave N, enter S. */
export function poleLayout(Bdir) { return Bdir > 0 ? { lower: "N", upper: "S" } : { lower: "S", upper: "N" }; }
export const POLE_GAP = 0.20, POLE_R = 0.20, POLE_T = 0.06;

/** Vector arrow length in scene meters from the desktop's log rule (arrowLen in emfields-render.js, pixels). */
export const PX_M = 0.0021;
export const arrowMeters = (mag, ref, per = 9, max = 20) => arrowLen(mag, ref, per, max) * PX_M;
/** The vector grid: nx by ny sample points over the view, at most cap arrows (600; 300 on the fallback ladder). */
export function vectorGrid(mode, cap = 600) {
  const r = rectOf(mode), aspect = (r.x1 - r.x0) / (r.y1 - r.y0);
  let ny = Math.max(2, Math.floor(Math.sqrt(cap / aspect))), nx = Math.max(2, Math.floor(ny * aspect));
  while (nx * ny > cap) { if (nx > ny) nx--; else ny--; }
  const pts = [], dx = (r.x1 - r.x0) / nx, dy = (r.y1 - r.y0) / ny;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) pts.push({ x: r.x0 + (i + 0.5) * dx, y: r.y0 + (j + 0.5) * dy });
  return pts;
}

/** Ribbon budget: never drop a line, thin points instead (every k-th point, keeping both ends) until under cap. */
export function budgetLines(lines, cap) {
  const total = (k) => lines.reduce((s, l) => s + Math.min(l.length, Math.ceil(l.length / k) + 1), 0);
  let k = 1;
  while (total(k) > cap && k < 64) k *= 2;
  const out = lines.map((l) => { if (k === 1 || l.length <= 2) return l; const o = []; for (let i = 0; i < l.length; i += k) o.push(l[i]); if (o[o.length - 1] !== l[l.length - 1]) o.push(l[l.length - 1]); return o; });
  return { lines: out, step: k, points: out.reduce((s, l) => s + l.length, 0) };
}
/** Decimate a trail to at most cap points, keeping the newest point. */
export function decimate(pts, cap) {
  if (pts.length <= cap) return pts;
  const k = Math.ceil(pts.length / cap), out = [];
  for (let i = (pts.length - 1) % k; i < pts.length; i += k) out.push(pts[i]);
  return out;
}
/** Ribbon point caps per color role (2 vertices per point; total 8,000 vertices). */
export const RIBBON_CAPS = Object.freeze({ E: 1500, B: 900, I: 1550 });
export const TRAIL_CAP = 1500, TRAIL_CAP_FALLBACK = 800;
export const KNOBS = Object.freeze({ xs: [-0.42, -0.14, 0.14, 0.42], z: BENCH.cz + BENCH.d / 2 - 0.045, r: 0.022 });
export const MODE_IDS = MODES;
/** Camera presets for ?xrsim=1 (eye position, look target), room frame. */
export const CAMS = Object.freeze({
  bench: [[-0.085, 1.661, 0.93], [0.3, 1.1, -0.6]],   // round 2: about 15 percent closer to the bench, shifted left so board and console stay in frame
  top: [[0, 2.35, -0.6], [0, PLANE_Y, -0.62]],
  side: [[-1.2, PLANE_Y + 0.08, -0.62], [0, PLANE_Y + 0.05, -0.62]],
  closeup: [[0.1, 1.25, -0.2], [0, PLANE_Y, -0.6]],
  hand: [[0.50, 1.40, -0.03], [-0.12, PLANE_Y + 0.20, -0.62]],
  console: [[0.1, 1.6, 0.2], [1.16, 1.45, -0.34]],   // straight on: from where the student stands
  board: [[0, 1.38, 0.2], [0, 1.38, -1.3]]
});
