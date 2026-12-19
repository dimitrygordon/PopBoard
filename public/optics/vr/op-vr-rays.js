// Optics VR ray geometry. Preallocated buffers, zero per-frame rebuilds.
import {
  principalRays, imageDistance, BENCH, reflectionScene, refractionScene, tirScene, prismScene, trace
} from "../optics-physics.js";
import {
  RAIL_M_PER_CM, RAY_M_PER_CM, VERTICAL_SCALE, rayFan, applyHalfLensBlock, signedF
} from "./op-vr-bench.js";

const MAX_SEGS = 64;

export function createRayBank(THREE) {
  const positions = new Float32Array(MAX_SEGS * 6);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setDrawRange(0, 0);
  const mat = new THREE.LineBasicMaterial({ color: 0xE6B84C, transparent: true, opacity: 0.95 });
  const lines = new THREE.LineSegments(geo, mat);
  lines.frustumCulled = false;
  return { lines, geo, positions, count: 0 };
}

function pushSeg(bank, ax, ay, az, bx, by, bz) {
  if (bank.count >= MAX_SEGS) return;
  const o = bank.count * 6;
  bank.positions[o] = ax; bank.positions[o + 1] = ay; bank.positions[o + 2] = az;
  bank.positions[o + 3] = bx; bank.positions[o + 4] = by; bank.positions[o + 5] = bz;
  bank.count += 1;
}

export function updateBenchRays(bank, state, origin) {
  bank.count = 0;
  const f = signedF(state.kind, state.f);
  const di = imageDistance(f, state.dObj);
  const h = BENCH.objH;
  const rays = state.rayFan ? applyHalfLensBlock(rayFan(f, state.dObj, h), state.halfBlocked) : principalRays(f, state.dObj, h).map((r) => ({ ...r, blocked: false }));
  const ox = origin.x, oy = origin.y, oz = origin.z;
  const xObj = -state.dObj * RAIL_M_PER_CM;
  const yTip = h * RAIL_M_PER_CM * VERTICAL_SCALE;
  for (const ray of rays) {
    const yLens = ray.y * RAIL_M_PER_CM * VERTICAL_SCALE;
    if (ray.blocked) {
      pushSeg(bank, ox + xObj, oy + yTip, oz, ox - 0.01, oy + yLens, oz);
      continue;
    }
    pushSeg(bank, ox + xObj, oy + yTip, oz, ox, oy + yLens, oz);
    if (isFinite(di) && Math.abs(di) < 160) {
      const xIm = di * RAIL_M_PER_CM;
      const yIm = (h * (-di / state.dObj)) * RAIL_M_PER_CM * VERTICAL_SCALE;
      pushSeg(bank, ox, oy + yLens, oz, ox + xIm, oy + yIm, oz);
    } else {
      pushSeg(bank, ox, oy + yLens, oz, ox + 0.7, oy + yLens + ray.t2 * 0.7 * VERTICAL_SCALE, oz);
    }
  }
  bank.geo.attributes.position.needsUpdate = true;
  bank.geo.setDrawRange(0, bank.count * 2);
}

export function updateSceneRays(bank, state, origin) {
  bank.count = 0;
  let scene;
  if (state.mode === "reflection") scene = reflectionScene(state.angle);
  else if (state.mode === "refraction") scene = refractionScene(state.top, state.mat === "air" ? "water" : state.mat, state.angle);
  else if (state.mode === "tir") scene = tirScene(state.mat === "air" ? "glass" : state.mat, state.angle);
  else scene = prismScene(state.mat === "air" ? "glass" : state.mat, state.angle, true);
  const segs = trace(scene.els, scene.rays, scene.bounds);
  const ox = origin.x, oy = origin.y, oz = origin.z;
  for (const s of segs.slice(0, MAX_SEGS)) {
    pushSeg(
      bank,
      ox + s.a[0] * RAY_M_PER_CM, oy + s.a[1] * RAY_M_PER_CM, oz,
      ox + s.b[0] * RAY_M_PER_CM, oy + s.b[1] * RAY_M_PER_CM, oz
    );
  }
  bank.geo.attributes.position.needsUpdate = true;
  bank.geo.setDrawRange(0, bank.count * 2);
}
