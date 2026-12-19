// Pure geometry and layout math for the curved wrap-around NASA Space Image Visualizer.
// Guarantees aspect ratio preservation at every curve (0 to 210 deg), scale, distance, and zoom.

export const CURVE_MIN_DEG = 0;
export const CURVE_MAX_DEG = 210;
export const HEIGHT_MIN_M = 1.0;
export const HEIGHT_MAX_M = 6.0;
export const RADIUS_MIN_M = 2.0;
export const RADIUS_MAX_M = 8.0;
export const ZOOM_MIN = 1.0;
export const ZOOM_MAX = 8.0;
export const MIN_EYE_CLEARANCE_M = 1.0;
export const EYE_HEIGHT_M = 1.55;
export const PASSTHROUGH_MIN_BOTTOM_M = 0.3;

export function clamp(v, lo, hi) {
  const n = Number(v);
  if (!Number.isFinite(n)) return lo;
  return Math.min(hi, Math.max(lo, n));
}

function lerp(a, b, t) {
  return a + (b - a) * clamp(t, 0, 1);
}

/**
 * Default horizontal wrap arc in degrees based on image aspect ratio (width / height).
 * Spec table:
 *   <= 1.2 (tall or square portrait): 65 to 80 deg
 *   1.2 to 2.0 (standard landscape):  80 to 110 deg
 *   2.0 to 3.5 (wide panorama):       110 to 160 deg
 *   > 3.5 (ultra-wide panorama):      160 to 210 deg
 * Clamped to [65, 210].
 */
export function defaultArcForAspect(aspect) {
  const a = Number(aspect);
  if (!Number.isFinite(a) || a <= 0) return 85;
  if (a <= 0.7) return 65;
  if (a <= 1.2) return Math.round(lerp(65, 80, (a - 0.7) / 0.5));
  if (a <= 2.0) return Math.round(lerp(80, 110, (a - 1.2) / 0.8));
  if (a <= 3.5) return Math.round(lerp(110, 160, (a - 2.0) / 1.5));
  if (a <= 5.5) return Math.round(lerp(160, 210, (a - 3.5) / 2.0));
  return CURVE_MAX_DEG;
}

/**
 * Recommended default portrait height in meters.
 * Standard portraits stand about 3.0 m tall; wide panoramas stay comfortable between 2.2 m and 3.0 m.
 */
export function defaultHeightForAspect(aspect) {
  const a = Number(aspect);
  if (!Number.isFinite(a) || a <= 0) return 3.0;
  if (a <= 1.8) return 3.0;
  if (a >= 3.5) return 2.25;
  return Math.round(lerp(3.0, 2.25, (a - 1.8) / 1.7) * 100) / 100;
}

/**
 * Compute exact curved panel dimensions preserving aspect ratio (arcWidthM / heightM === aspect).
 * When curveDeg > 0, the cylinder radius that yields the requested horizontal span (curveDeg) for
 * arcWidthM is arcWidthM / curveRad; to keep the image centered at the requested viewing distance
 * radiusM without stretching, we place the curved surface so its center sits at z = -radiusM and
 * bends around the vertical axis at cylinderRadius = arcWidthM / thetaRad (clamped so the nearest
 * edge never comes closer than MIN_EYE_CLEARANCE_M to the student's head).
 */
export function computePanelLayout({
  aspect = 1.5,
  curveDeg = 90,
  heightM = 3.0,
  radiusM = 4.0,
  passthrough = false,
  eyeHeightM = EYE_HEIGHT_M,
} = {}) {
  const safeAspect = Number.isFinite(aspect) && aspect > 0.05 ? aspect : 1.5;
  const h = clamp(heightM, HEIGHT_MIN_M, HEIGHT_MAX_M);
  const dist = clamp(radiusM, RADIUS_MIN_M, RADIUS_MAX_M);
  const deg = clamp(curveDeg, CURVE_MIN_DEG, CURVE_MAX_DEG);
  const arcWidthM = h * safeAspect;

  let effectiveDeg = deg;
  let cylRadiusM = Infinity;
  let sagittaM = 0;

  if (effectiveDeg > 0.05) {
    const theta = (effectiveDeg * Math.PI) / 180;
    cylRadiusM = arcWidthM / theta;
    // Center of canvas sits at z = -dist. Edges curve toward the viewer by sagitta = R * (1 - cos(theta/2)).
    // Keep edges at least MIN_EYE_CLEARANCE_M from viewer at origin (0, eyeHeight, 0).
    const half = theta / 2;
    const edgeZ = -dist + cylRadiusM * (1 - Math.cos(half));
    const edgeX = cylRadiusM * Math.sin(half);
    const edgeDist = Math.hypot(edgeX, edgeZ);
    if (edgeDist < MIN_EYE_CLEARANCE_M) {
      // Gently limit curve angle only if a huge panel at close distance would clip the viewer's head
      const maxTheta = Math.min(theta, (arcWidthM / Math.max(dist - MIN_EYE_CLEARANCE_M, 0.8)));
      effectiveDeg = clamp((maxTheta * 180) / Math.PI, 0, CURVE_MAX_DEG);
      const t2 = (effectiveDeg * Math.PI) / 180;
      cylRadiusM = t2 > 0.001 ? arcWidthM / t2 : Infinity;
    }
    const finalTheta = (effectiveDeg * Math.PI) / 180;
    sagittaM = Number.isFinite(cylRadiusM) ? cylRadiusM * (1 - Math.cos(finalTheta / 2)) : 0;
  }

  // Vertical center sits slightly above eye height so tall portraits tower naturally.
  let centerY = eyeHeightM + 0.25 + Math.max(0, (h - 2.6) * 0.12);
  let bottomY = centerY - h / 2;
  if (passthrough && bottomY < PASSTHROUGH_MIN_BOTTOM_M) {
    centerY += PASSTHROUGH_MIN_BOTTOM_M - bottomY;
    bottomY = centerY - h / 2;
  }

  const segsX = effectiveDeg > 110 ? 128 : 64; // 2LEO brief 3.1: >= 64 segments, 128 for wide arcs
  return {
    aspect: safeAspect,
    heightM: h,
    arcWidthM,
    radiusM: dist,
    curveDeg: effectiveDeg,
    cylRadiusM,
    sagittaM,
    centerY,
    bottomY,
    segsX,
    segsY: 16,
  };
}

/**
 * Sample a vertex position and inward-facing normal for normalized coordinates u in [-0.5, 0.5], v in [-0.5, 0.5].
 * Surface center (u=0, v=0) is ALWAYS at (0, centerY, -radiusM), facing +Z toward the student.
 */
export function sampleCurvedSurface(layout, u, v) {
  const y = layout.centerY + v * layout.heightM;
  if (!Number.isFinite(layout.cylRadiusM) || layout.curveDeg <= 0.05) {
    return {
      x: u * layout.arcWidthM,
      y,
      z: -layout.radiusM,
      nx: 0,
      ny: 0,
      nz: 1,
    };
  }
  const theta = (layout.curveDeg * Math.PI) / 180;
  const angle = u * theta; // -theta/2 .. +theta/2
  const R = layout.cylRadiusM;
  // Cylinder axis sits at (0, *, -radiusM + R) so at angle=0, point is (0, y, -radiusM)
  const axisZ = -layout.radiusM + R;
  const x = R * Math.sin(angle);
  const z = axisZ - R * Math.cos(angle);
  // Inward normal pointing toward cylinder axis
  const nx = -Math.sin(angle);
  const nz = Math.cos(angle);
  return { x, y, z, nx, ny: 0, nz };
}

/**
 * Build a Three.js BufferGeometry for the curved canvas (or a slightly larger frame backing).
 * expandM expands width & height symmetrically while keeping curvature aligned.
 * zOffsetM pushes slightly behind the image (negative = away from student) to prevent z-fighting.
 */
export function buildCurvedCanvasGeometry(THREE, layout, { expandM = 0, zOffsetM = 0, meters = false } = {}) {
  const segsX = Math.max(64, layout.segsX || 64);
  const segsY = Math.max(4, layout.segsY || 16);
  const adj = expandM === 0 && zOffsetM === 0
    ? layout
    : {
        ...layout,
        arcWidthM: layout.arcWidthM + expandM * 2,
        heightM: layout.heightM + expandM * 2,
        radiusM: layout.radiusM - zOffsetM,
        curveDeg:
          Number.isFinite(layout.cylRadiusM) && layout.cylRadiusM > 0
            ? ((layout.arcWidthM + expandM * 2) / layout.cylRadiusM) * (180 / Math.PI)
            : 0,
      };

  const verts = (segsX + 1) * (segsY + 1);
  const positions = new Float32Array(verts * 3);
  const normals = new Float32Array(verts * 3);
  const uvs = new Float32Array(verts * 2);
  const meterXY = meters ? new Float32Array(verts * 2) : null;

  let p = 0;
  let uIdx = 0;
  for (let iy = 0; iy <= segsY; iy++) {
    const tv = iy / segsY; // 0 bottom -> 1 top
    const v = tv - 0.5;
    for (let ix = 0; ix <= segsX; ix++) {
      const tu = ix / segsX; // 0 left -> 1 right
      const u = tu - 0.5;
      const pt = sampleCurvedSurface(adj, u, v);
      positions[p] = pt.x;
      positions[p + 1] = pt.y;
      positions[p + 2] = pt.z;
      normals[p] = pt.nx;
      normals[p + 1] = pt.ny;
      normals[p + 2] = pt.nz;
      p += 3;
      uvs[uIdx] = tu;
      uvs[uIdx + 1] = tv;
      uIdx += 2;
      if (meterXY) {
        meterXY[uIdx - 2] = u * adj.arcWidthM;
        meterXY[uIdx - 1] = v * adj.heightM;
      }
    }
  }

  const indices = [];
  const stride = segsX + 1;
  for (let iy = 0; iy < segsY; iy++) {
    for (let ix = 0; ix < segsX; ix++) {
      const a = iy * stride + ix;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  if (meterXY) geo.setAttribute("aMeter", new THREE.BufferAttribute(meterXY, 2));
  geo.userData = { arcWidthM: adj.arcWidthM, heightM: adj.heightM };
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Compute side-by-side compare placements for two panels along the same arc.
 * Each panel preserves its own aspect ratio; angular yaw offsets place Panel A left and Panel B right.
 */
export function computeSideBySideOffsets(layoutA, layoutB, gapM = 0.28) {
  const halfA = layoutA.arcWidthM / 2;
  const halfB = layoutB.arcWidthM / 2;
  const totalHalf = halfA + halfB + gapM / 2;
  const offsetA = -(totalHalf - halfA);
  const offsetB = totalHalf - halfB;
  const dist = Math.max(layoutA.radiusM, layoutB.radiusM);
  // Subtle inward yaw so both panels face the student along the shared gallery arc
  const yawA = -Math.atan2(offsetA, dist);
  const yawB = -Math.atan2(offsetB, dist);
  return {
    left: { x: offsetA, z: -Math.abs(offsetA) * 0.12, yaw: yawA * 0.7 },
    right: { x: offsetB, z: -Math.abs(offsetB) * 0.12, yaw: yawB * 0.7 },
  };
}

/**
 * Clamp zoom [1..8] and pan so the texture window always stays within [0, 1] UV bounds.
 */
export function computeZoomUV({ zoom = 1, panX = 0, panY = 0 } = {}) {
  const z = clamp(zoom, ZOOM_MIN, ZOOM_MAX);
  const maxPan = Math.max(0, 0.5 - 0.5 / z);
  return {
    zoom: z,
    panX: clamp(panX, -maxPan, maxPan),
    panY: clamp(panY, -maxPan, maxPan),
    maxPan,
  };
}
