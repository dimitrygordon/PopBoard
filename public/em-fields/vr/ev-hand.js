// E&M Fields VR: right-hand rule frames and ghost-hand poses (pure, node-testable: tests/ev-hand.test.mjs) plus the
// translucent ghost-hand mesh builder (three.js passed in).
// Tesla override 2: the pose is locked. Index along v, middle along B, thumb along F for +q (F = q v x B).
// Electrons keep the same RIGHT hand; only the force arrow is reversed. The "wrong hand" comparison is a separately
// built LEFT hand mesh (thumb on the other side), never a mirrored right hand (no scale.x = -1 anywhere).
import { cross3, unit3, len3, dot3, nearlyParallel, PARALLEL_SIN, UP } from "../emfields-3d.js";

export const SHOW_SIN = Math.sin(6 * Math.PI / 180);   // hysteresis: hide under 5 degrees, show again above 6

/** Right-hand-rule frame for F = q v x B. Returns unit vectors in sim axes:
 *  index (v), middle (B, the part perpendicular to v so the hand stays a hand), thumb (v x B), force (sign(q) thumb),
 *  ok = false when v is nearly parallel to B (hand and force arrow hidden; override 4). */
export function rhrFrame(v, B, q = 1) {
  if (nearlyParallel(v, B)) return { ok: false, reversed: q < 0 };
  const index = unit3(v), thumb = unit3(cross3(v, B)), middle = cross3(thumb, index);
  const s = q < 0 ? -1 : 1;
  return { ok: true, index, middle, thumb, force: { x: s * thumb.x, y: s * thumb.y, z: s * thumb.z }, reversed: q < 0, hand: "right" };
}
/** The wrong (left) hand with index along v and middle along B: its thumb points the opposite way, -(v x B). */
export function wrongHandFrame(v, B) {
  const f = rhrFrame(v, B, 1); if (!f.ok) return { ok: false };
  return { ok: true, index: f.index, middle: f.middle, thumb: { x: -f.thumb.x, y: -f.thumb.y, z: -f.thumb.z }, hand: "left" };
}
/** Right-hand rule for B around a current: thumb along the current (u for +I, -u for -I), fingers curl along B.
 *  At a point p, the fingers' direction is thumb x r_perp (counterclockwise seen from the thumb tip). */
export function wirePose(w, p) {
  const u = w.u || UP, s = w.I < 0 ? -1 : 1, thumb = { x: s * u.x, y: s * u.y, z: s * u.z };
  const rx = p.x - w.x, ry = p.y - w.y, rz = (p.z || 0) - (w.z || 0), ru = rx * u.x + ry * u.y + rz * u.z;
  const rp = { x: rx - ru * u.x, y: ry - ru * u.y, z: rz - ru * u.z };
  if (len3(rp) < 1e-12) return { ok: false, thumb };
  return { ok: true, thumb, curl: unit3(cross3(thumb, rp)), radial: unit3(rp) };
}
/** Proper rotation basis (determinant +1) for the hand mesh: local +X = index, +Y = middle, +Z = index x middle.
 *  The right hand's thumb is built along local +Z (= v x B); the left hand's along local -Z. */
export function handBasis(f) { const e3 = cross3(f.index, f.middle); return { e1: f.index, e2: f.middle, e3 }; }
export const basisDet = (b) => dot3(b.e1, cross3(b.e2, b.e3));
export { PARALLEL_SIN };

// ---------- mesh (three.js) ----------
const GHOST_VS = "varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }";
const GHOST_FS = "uniform vec3 uBody; uniform vec3 uRim; uniform float uAlpha; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.2); gl_FragColor = vec4(mix(uBody, uRim, f), uAlpha + 0.55 * f);\n#include <colorspace_fragment>\n}";
export function ghostMaterial(THREE, rim = 0x19d3ff) {
  return new THREE.ShaderMaterial({
    vertexShader: GHOST_VS, fragmentShader: GHOST_FS, transparent: true, depthWrite: false,
    uniforms: { uBody: { value: new THREE.Color(0xdff6ff) }, uRim: { value: new THREE.Color(rim) }, uAlpha: { value: 0.28 } }
  });
}
/** Build one hand geometry. side: "right" | "left" (thumb +Z or -Z, built that way, not mirrored). pose: "rhr" | "curl".
 *  Units: meters, about 0.17 m long. Local frame as in handBasis(). */
export function buildHandGeometry(THREE, mergeGeometries, { side = "right", pose = "rhr" } = {}) {
  const zs = side === "left" ? -1 : 1, parts = [];
  const seg = (a, b, r) => {   // a capsule from point a to point b
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), L = A.distanceTo(B);
    const g = new THREE.CapsuleGeometry(r, Math.max(0.001, L), 3, 8);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize());
    g.applyQuaternion(q); const m = A.clone().add(B).multiplyScalar(0.5); g.translate(m.x, m.y, m.z); parts.push(g);
  };
  const palm = new THREE.BoxGeometry(0.075, 0.022, 0.07, 1, 1, 1); palm.translate(-0.04, 0, 0); parts.push(palm);
  if (pose === "rhr") {
    seg([0, 0, 0.022 * zs * -0.2], [0.09, 0, 0], 0.0085);                       // index, straight along +X (v)
    seg([0.0, 0, -0.012 * zs], [0.012, 0.075, -0.012 * zs], 0.0085);            // middle, bent to +Y (B)
    seg([-0.005, 0, -0.03 * zs], [0.01, 0.03, -0.03 * zs], 0.008);              // ring, curled
    seg([-0.012, 0, -0.046 * zs], [0.0, 0.025, -0.046 * zs], 0.0075);           // pinky, curled
    seg([-0.05, 0, 0.03 * zs], [-0.03, 0, 0.1 * zs], 0.009);                    // thumb along +Z (right) or -Z (left)
  } else {
    // fist around a rod along +Z: thumb up the rod, four fingers curl counterclockwise seen from the thumb tip
    const thumb = new THREE.CapsuleGeometry(0.009, 0.06, 3, 8); thumb.rotateX(Math.PI / 2); thumb.translate(0.03, 0, 0.06); parts.push(thumb);
    for (let k = 0; k < 4; k++) {
      const t = new THREE.TorusGeometry(0.03, 0.0085, 6, 14, Math.PI * 1.45); t.translate(0, 0, 0.022 - k * 0.019); parts.push(t);
    }
    parts[0] = new THREE.BoxGeometry(0.03, 0.06, 0.08); parts[0].translate(0.045, 0, 0);
  }
  const merged = mergeGeometries(parts.map((p) => p.toNonIndexed()), false);
  for (const p of parts) p.dispose();
  merged.computeVertexNormals();
  return merged;
}
