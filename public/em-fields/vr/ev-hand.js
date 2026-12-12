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
const GHOST_FS = "uniform vec3 uBody; uniform vec3 uRim; uniform float uAlpha; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.2); gl_FragColor = vec4(mix(uBody, uRim, min(1.0, 1.35 * f)), uAlpha + 0.6 * f);\n#include <colorspace_fragment>\n}";
export function ghostMaterial(THREE, rim = 0x4fe6ff) {
  return new THREE.ShaderMaterial({
    vertexShader: GHOST_VS, fragmentShader: GHOST_FS, transparent: true, depthWrite: false,
    uniforms: { uBody: { value: new THREE.Color(0xeaf9ff) }, uRim: { value: new THREE.Color(rim) }, uAlpha: { value: 0.4 } }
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
  // Tapered palm: wide at the knuckles (x = 0), narrow and thin at the wrist (x = -0.085). Built per side (z * zs), and the
  // triangle winding is flipped for the left hand so both stay outward-facing (never a scale.x = -1 mirror).
  const palm = new THREE.BoxGeometry(1, 1, 1, 1, 1, 1), pp = palm.attributes.position;
  for (let i = 0; i < pp.count; i++) {
    const t = pp.getX(i) + 0.5, sy = Math.sign(pp.getY(i)), sz = Math.sign(pp.getZ(i));
    const halfT = 0.011 + 0.005 * t, halfW = 0.03 + 0.019 * t, zc = -0.012 - 0.008 * t;   // 22 mm thick at the wrist, 32 mm at the knuckles
    pp.setXYZ(i, -0.085 + 0.085 * t, sy * halfT, (zc + sz * halfW) * zs);
  }
  if (zs < 0) { const ix = palm.index.array; for (let i = 0; i < ix.length; i += 3) { const a = ix[i]; ix[i] = ix[i + 2]; ix[i + 2] = a; } }
  parts.push(palm);
  if (pose === "rhr") {
    // fingers are 0.0044 to 0.0058 m in radius; at the 1.3x hand scale that is 14 to 15 mm across on screen.
    // index and middle sit further apart across the palm so the gaps between thumb (F), index (v) and middle (B) read clearly
    seg([-0.004, 0, 0.02 * zs], [0.115, 0, 0.02 * zs], 0.0058);                                       // index, extended along +X (v)
    seg([-0.004, 0, -0.022 * zs], [0.006, 0.05, -0.022 * zs], 0.0058);                                // middle, knuckle up ...
    seg([0.006, 0.05, -0.022 * zs], [0.02, 0.098, -0.022 * zs], 0.0054);                              // ... bent on to +Y (B)
    seg([-0.006, 0, -0.044 * zs], [0.008, 0.03, -0.044 * zs], 0.005);                                 // ring, curled
    seg([-0.014, 0, -0.06 * zs], [0.0, 0.026, -0.06 * zs], 0.0044);                                   // pinky, curled
    seg([-0.06, 0, 0.03 * zs], [-0.03, 0, 0.118 * zs], 0.006);                                        // thumb along +Z (right) or -Z (left)
  } else {
    // fist around a rod along +Z: thumb up the rod, four fingers curl counterclockwise seen from the thumb tip
    const thumb = new THREE.CapsuleGeometry(0.0058, 0.06, 3, 8); thumb.rotateX(Math.PI / 2); thumb.translate(0.03, 0, 0.06); parts.push(thumb);
    for (let k = 0; k < 4; k++) {
      const t = new THREE.TorusGeometry(0.03, 0.0054, 6, 14, Math.PI * 1.45); t.translate(0, 0, 0.022 - k * 0.019); parts.push(t);
    }
    // rounded palm: an ellipsoid, full at the knuckles and tapering toward the wrist end of the fist (no boxy corners)
    const fist = new THREE.SphereGeometry(1, 18, 12), fp = fist.attributes.position;
    for (let i = 0; i < fp.count; i++) {
      const x = fp.getX(i), k = 1 - 0.22 * Math.max(0, -x);   // shrink the half facing away from the rod
      fp.setXYZ(i, x * 0.02, fp.getY(i) * 0.034 * k, fp.getZ(i) * 0.046 * k);
    }
    fist.computeVertexNormals(); fist.translate(0.044, 0, -0.004); parts[0] = fist;
  }
  const merged = mergeGeometries(parts.map((p) => p.toNonIndexed()), false);
  for (const p of parts) p.dispose();
  merged.computeVertexNormals();
  return merged;
}
