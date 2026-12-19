// Stationary Tabletop 3D Diorama for Coriolis Effect & Global Winds VR.
// Strictly <= 80 draw calls, <= 50,000 triangles, zero per-frame allocations.
// Includes:
//  - 0.70 m diameter Spinning Oblate-Geoid Globe (left-center at [-0.38, 1.18, -1.25])
//  - 0.60 m diameter Flat Frictionless Polar Turntable Disc (right-center at [+0.42, 1.06, -1.18], tilted 22 deg)
//  - Instanced surface wind arrows, 3D meridional cell loops (Warm Rising vs. Cool Sinking), Jet Stream rings
//  - Pre-allocated ring-buffer Inertial [SPACE] and Rotating [EARTH] parcel trails

import {
  DEG_TO_RAD,
  JASPER_LAT_DEG,
  JASPER_LON_DEG,
  computeCirculationRegime,
  evaluateFlatTurntable,
} from "../cw-physics.js";
import { CW_VR_PALETTE } from "./cw-kit-fallback.js";

export const GLOBE_RADIUS = 0.35; // 0.70 m diameter
export const TURNTABLE_RADIUS = 0.30; // 0.60 m diameter
export const MAX_TRAIL_POINTS = 140;
export const MAX_WIND_ARROWS = 180;
export const MAX_CELL_SEGMENTS = 140;

/**
 * Convert geographic (latDeg, lonDeg) to Three.js sphere coordinates (Y = North Pole).
 */
export function latLonToVec3(latDeg, lonDeg, radius, target) {
  const phi = latDeg * DEG_TO_RAD;
  const lam = lonDeg * DEG_TO_RAD;
  const cosPhi = Math.cos(phi);
  target.set(
    radius * cosPhi * Math.cos(lam),
    radius * Math.sin(phi),
    -radius * cosPhi * Math.sin(lam)
  );
  return target;
}

/**
 * Convert a point on the globe mesh (in globe-local space) back to (latDeg, lonDeg).
 */
export function localVec3ToLatLon(localPt) {
  const r = Math.hypot(localPt.x, localPt.y, localPt.z) || 1;
  const latDeg = Math.asin(Math.max(-1, Math.min(1, localPt.y / r))) * (180 / Math.PI);
  const lonDeg = Math.atan2(-localPt.z, localPt.x) * (180 / Math.PI);
  return { latDeg, lonDeg };
}

/**
 * Build a crisp procedural Earth/Planet texture (1024 x 512) with stylized continents,
 * subtle bathymetry, and a bright Jasper, IN marker.
 */
function buildPlanetTexture(THREE) {
  const w = 1024;
  const h = 512;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");

  // Deep ocean gradient
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, "#1D3557");
  grad.addColorStop(0.14, "#13294B");
  grad.addColorStop(0.5, "#0D213F");
  grad.addColorStop(0.86, "#13294B");
  grad.addColorStop(1, "#1D3557");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle zonal climate bands
  ctx.fillStyle = "rgba(230, 184, 76, 0.06)";
  ctx.fillRect(0, h * (60 / 180), w, h * (60 / 180)); // 30S - 30N tropical belt

  // Helper: map (lonDeg [-180..180], latDeg [-90..90]) -> canvas (x, y)
  // Three.js SphereGeometry UV has u=0 at -X (lon=-180), u=0.5 at +X (lon=0), u=1 at -X (lon=+180)
  // Wait: with x = R cos(phi) cos(lam), z = -R cos(phi) sin(lam):
  // SphereGeometry default: x = -R cos(u*2pi) sin(v*pi), z = R sin(u*2pi) sin(v*pi)
  // So u = (lonDeg + 180) / 360 maps lon=0 to u=0.5 (+X) and lon=-90 to u=0.25 (+Z).
  const toXY = (lonDeg, latDeg) => [
    ((lonDeg + 180) / 360) * w,
    ((90 - latDeg) / 180) * h,
  ];

  const drawLand = (pts) => {
    ctx.beginPath();
    pts.forEach(([lon, lat], idx) => {
      const [x, y] = toXY(lon, lat);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.fillStyle = "#263B59";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "rgba(124, 232, 224, 0.32)";
    ctx.stroke();
  };

  // Stylized clean continents (recognizable, high contrast with Okabe-Ito overlays)
  // North America
  drawLand([[-165, 65], [-135, 70], [-95, 68], [-60, 52], [-75, 35], [-82, 25], [-98, 22], [-105, 18], [-118, 32], [-126, 48], [-145, 60]]);
  // South America
  drawLand([[-80, 10], [-60, 10], [-35, -6], [-40, -23], [-55, -36], [-68, -54], [-75, -45], [-72, -18], [-81, -4]]);
  // Europe
  drawLand([[-10, 36], [0, 44], [10, 56], [28, 70], [45, 66], [42, 46], [26, 38], [12, 40]]);
  // Africa
  drawLand([[-17, 15], [-6, 35], [12, 36], [34, 31], [50, 11], [40, -15], [28, -33], [18, -34], [10, -5], [-8, 5]]);
  // Asia
  drawLand([[42, 46], [45, 66], [100, 74], [168, 66], [142, 44], [122, 30], [105, 10], [88, 22], [75, 8], [62, 25], [48, 30]]);
  // Australia
  drawLand([[114, -22], [130, -12], [145, -15], [153, -28], [146, -38], [132, -33], [115, -34]]);
  // Antarctica
  drawLand([[-180, -72], [-120, -73], [-60, -68], [0, -70], [60, -69], [120, -68], [180, -72], [180, -90], [-180, -90]]);

  // Faint graticule lines
  ctx.strokeStyle = "rgba(148, 163, 184, 0.16)";
  ctx.lineWidth = 1.5;
  for (let lon = -150; lon <= 180; lon += 30) {
    const [x] = toXY(lon, 0);
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  for (let lat = -60; lat <= 60; lat += 30) {
    const [, y] = toXY(0, lat);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  // Jasper, IN marker (38.4 N, -86.93 W)
  const [jx, jy] = toXY(JASPER_LON_DEG, JASPER_LAT_DEG);
  ctx.fillStyle = "#E6B84C";
  ctx.beginPath();
  ctx.arc(jx, jy, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#F3EAD6";
  ctx.lineWidth = 2;
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Build a procedural Flat Frictionless Polar Turntable disc texture (512 x 512).
 */
function buildTurntableTexture(THREE) {
  const s = 512;
  const c = document.createElement("canvas");
  c.width = s;
  c.height = s;
  const ctx = c.getContext("2d");
  const cx = s / 2;
  const cy = s / 2;
  const r = s / 2 - 12;

  ctx.fillStyle = "#0F182D";
  ctx.fillRect(0, 0, s, s);

  // Concentric latitude rings
  for (const frac of [0.25, 0.5, 0.75, 1.0]) {
    ctx.beginPath();
    ctx.arc(cx, cy, r * frac, 0, Math.PI * 2);
    ctx.strokeStyle = frac === 1.0 ? "#E6B84C" : "rgba(148, 163, 184, 0.35)";
    ctx.lineWidth = frac === 1.0 ? 5 : 2;
    ctx.stroke();
  }

  // Radial meridians every 30 deg
  ctx.strokeStyle = "rgba(148, 163, 184, 0.28)";
  ctx.lineWidth = 2;
  for (let deg = 0; deg < 360; deg += 30) {
    const rad = deg * DEG_TO_RAD;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + r * Math.cos(rad), cy + r * Math.sin(rad));
    ctx.stroke();
  }

  // North Pole center marker & Jasper ring highlight
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.57, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(230, 184, 76, 0.55)";
  ctx.setLineDash([8, 6]);
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = "#F3EAD6";
  ctx.font = "700 22px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("FLAT TURNTABLE", cx, 42);
  ctx.fillStyle = "#E6B84C";
  ctx.fillText("38.4N JASPER", cx, cy + r * 0.57 + 22);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createCoriolisVRScene(THREE, scene) {
  scene.background = new THREE.Color(CW_VR_PALETTE.bgHex);

  // Max 2 active lights per Style Guide
  const dirLight = new THREE.DirectionalLight(0xfff7e6, 2.6);
  dirLight.position.set(2.4, 3.2, 2.0);
  scene.add(dirLight);

  const ambLight = new THREE.AmbientLight(0x2a3b5c, 0.42);
  scene.add(ambLight);

  // Starfield Backdrop (1,000 stars, 1 draw call)
  const starCount = 1000;
  const starPos = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const u = ((i * 2654435761) % 10000) / 10000;
    const v = ((i * 1597334677) % 10000) / 10000;
    const theta = u * Math.PI * 2;
    const phi = Math.acos(2 * v - 1);
    const rad = 18 + (i % 7);
    starPos[i * 3] = rad * Math.sin(phi) * Math.cos(theta);
    starPos[i * 3 + 1] = rad * Math.cos(phi);
    starPos[i * 3 + 2] = rad * Math.sin(phi) * Math.sin(theta);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
  const starMat = new THREE.PointsMaterial({ color: 0xf3ead6, size: 0.08, sizeAttenuation: true });
  const stars = new THREE.Points(starGeo, starMat);
  scene.add(stars);

  // Root Diorama Group (shifted vertically for Seated/Standing comfort offset)
  const dioramaGroup = new THREE.Group();
  dioramaGroup.name = "CW_Diorama_Root";
  scene.add(dioramaGroup);

  // Observatory Tabletop Pedestal (dark slate)
  const pedestalMat = new THREE.MeshLambertMaterial({ color: CW_VR_PALETTE.slateHex });
  const pedestal = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.05, 0.78), pedestalMat);
  pedestal.position.set(0.02, 0.74, -1.22);
  dioramaGroup.add(pedestal);

  // =========================================================================
  // 1. 3D Spinning Globe (0.70 m diameter at [-0.38, 1.18, -1.25])
  // =========================================================================
  const globeAnchor = new THREE.Group();
  globeAnchor.position.set(-0.38, 1.18, -1.25);
  dioramaGroup.add(globeAnchor);

  const globeSpinGroup = new THREE.Group();
  globeAnchor.add(globeSpinGroup);

  const planetTex = buildPlanetTexture(THREE);
  const globeMat = new THREE.MeshLambertMaterial({ map: planetTex });
  const globeMesh = new THREE.Mesh(new THREE.SphereGeometry(GLOBE_RADIUS, 48, 32), globeMat);
  globeMesh.name = "CW_Globe_Mesh";
  globeSpinGroup.add(globeMesh);

  // Merged Latitude Grid + Equator + Jasper Ring (1 draw call)
  const gridVerts = [];
  const ringLats = [0, 30, -30, 60, -60, JASPER_LAT_DEG];
  const segs = 64;
  const pA = new THREE.Vector3();
  const pB = new THREE.Vector3();
  for (const lat of ringLats) {
    for (let i = 0; i < segs; i++) {
      const lon1 = (i / segs) * 360 - 180;
      const lon2 = ((i + 1) / segs) * 360 - 180;
      latLonToVec3(lat, lon1, GLOBE_RADIUS * 1.006, pA);
      latLonToVec3(lat, lon2, GLOBE_RADIUS * 1.006, pB);
      gridVerts.push(pA.x, pA.y, pA.z, pB.x, pB.y, pB.z);
    }
  }
  const gridGeo = new THREE.BufferGeometry();
  gridGeo.setAttribute("position", new THREE.Float32BufferAttribute(gridVerts, 3));
  const gridLines = new THREE.LineSegments(
    gridGeo,
    new THREE.LineBasicMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.42 })
  );
  globeSpinGroup.add(gridLines);

  // Instanced Surface Wind Arrows (1 draw call, up to 180 cones)
  const arrowGeo = new THREE.ConeGeometry(0.011, 0.036, 6);
  const arrowMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const windArrows = new THREE.InstancedMesh(arrowGeo, arrowMat, MAX_WIND_ARROWS);
  windArrows.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  globeSpinGroup.add(windArrows);

  // 3D Meridional Cell Ribbons (2 InstancedMesh sets: Warm Rising vs Cool Sinking)
  const beadGeo = new THREE.OctahedronGeometry(0.011, 0);
  const warmCellMat = new THREE.MeshBasicMaterial({ color: CW_VR_PALETTE.brassHex, toneMapped: false });
  const coolCellMat = new THREE.MeshBasicMaterial({ color: CW_VR_PALETTE.cyanHex, toneMapped: false });
  const warmCells = new THREE.InstancedMesh(beadGeo, warmCellMat, MAX_CELL_SEGMENTS);
  const coolCells = new THREE.InstancedMesh(beadGeo, coolCellMat, MAX_CELL_SEGMENTS);
  globeAnchor.add(warmCells);
  globeAnchor.add(coolCells);

  // Jet Stream Rings (4 pooled TubeGeometry/TorusGeometry rings, Bright Ice Cyan)
  const jetMat = new THREE.MeshBasicMaterial({ color: CW_VR_PALETTE.iceCyanHex, toneMapped: false });
  const jetRings = [];
  for (let i = 0; i < 4; i++) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(GLOBE_RADIUS * 1.07, 0.006, 5, 56), jetMat);
    ring.rotation.x = Math.PI / 2;
    ring.visible = false;
    globeAnchor.add(ring);
    jetRings.push(ring);
  }

  // Pre-allocated Ring-Buffer Parcel Trails on Globe (Inertial Ivory vs Rotating Cyan/Amber)
  const trailBeadGeo = new THREE.OctahedronGeometry(0.0095, 0);
  const globeInertialTrail = new THREE.InstancedMesh(
    trailBeadGeo,
    new THREE.MeshBasicMaterial({ color: CW_VR_PALETTE.ivoryHex, toneMapped: false }),
    MAX_TRAIL_POINTS
  );
  const globeRotatingMat = new THREE.MeshBasicMaterial({ color: CW_VR_PALETTE.cyanHex, toneMapped: false });
  const globeRotatingTrail = new THREE.InstancedMesh(trailBeadGeo, globeRotatingMat, MAX_TRAIL_POINTS);
  globeAnchor.add(globeInertialTrail);
  globeSpinGroup.add(globeRotatingTrail);

  // =========================================================================
  // 2. Flat Frictionless Polar Turntable (0.60 m diameter at [+0.42, 1.06, -1.18])
  // =========================================================================
  const turntableAnchor = new THREE.Group();
  turntableAnchor.position.set(0.42, 1.06, -1.18);
  turntableAnchor.rotation.x = 22 * DEG_TO_RAD; // Tilted 22 deg toward user
  dioramaGroup.add(turntableAnchor);

  const turntableSpinGroup = new THREE.Group();
  turntableAnchor.add(turntableSpinGroup);

  const ttTex = buildTurntableTexture(THREE);
  const ttDisc = new THREE.Mesh(
    new THREE.CylinderGeometry(TURNTABLE_RADIUS, TURNTABLE_RADIUS, 0.022, 48),
    new THREE.MeshLambertMaterial({ map: ttTex })
  );
  turntableSpinGroup.add(ttDisc);

  // Brass Gold Grab Ring around Turntable
  const grabRing = new THREE.Mesh(
    new THREE.TorusGeometry(TURNTABLE_RADIUS + 0.014, 0.009, 8, 48),
    new THREE.MeshBasicMaterial({ color: CW_VR_PALETTE.brassHex, toneMapped: false })
  );
  grabRing.rotation.x = Math.PI / 2;
  turntableAnchor.add(grabRing);

  // Pre-allocated Turntable Trails (Inertial straight line in anchor space vs Rotating spiral in spin space)
  const ttInertialTrail = new THREE.InstancedMesh(
    trailBeadGeo,
    new THREE.MeshBasicMaterial({ color: CW_VR_PALETTE.ivoryHex, toneMapped: false }),
    MAX_TRAIL_POINTS
  );
  const ttRotatingTrail = new THREE.InstancedMesh(
    trailBeadGeo,
    new THREE.MeshBasicMaterial({ color: CW_VR_PALETTE.cyanHex, toneMapped: false }),
    MAX_TRAIL_POINTS
  );
  turntableAnchor.add(ttInertialTrail);
  turntableSpinGroup.add(ttRotatingTrail);

  // Reusable scratch objects (0 per-frame allocations)
  const dummy = new THREE.Object3D();
  const scratchPos = new THREE.Vector3();
  const scratchNormal = new THREE.Vector3();
  const scratchEast = new THREE.Vector3();
  const scratchNorth = new THREE.Vector3();
  const scratchDir = new THREE.Vector3();
  const upVec = new THREE.Vector3(0, 1, 0);
  const scratchQuat = new THREE.Quaternion();
  const colorCyan = new THREE.Color(CW_VR_PALETTE.cyanHex);
  const colorAmber = new THREE.Color(CW_VR_PALETTE.amberHex);
  const zeroMat = new THREE.Matrix4().makeScale(0, 0, 0);

  let jetsWanted = true;
  let currentRegime = computeCirculationRegime(1.0);

  function updateCirculationVisuals(omegaRatio, animPhase = 0) {
    currentRegime = computeCirculationRegime(omegaRatio);

    // 1. Update Instanced Surface Wind Arrows
    let arrowIdx = 0;
    const lonsPerBand = currentRegime.nCells >= 5 ? 10 : 14;
    for (const band of currentRegime.bands) {
      const midLat = 0.5 * (band.latMin + band.latMax);
      const headingRad = band.surfaceWindDirectionDeg * DEG_TO_RAD;
      const col = band.zonalSign > 0 ? colorCyan : colorAmber;

      for (let j = 0; j < lonsPerBand && arrowIdx < MAX_WIND_ARROWS; j++) {
        const lon = -180 + (j * 360) / lonsPerBand + (animPhase * 12 * band.zonalSign);
        latLonToVec3(midLat, lon, GLOBE_RADIUS * 1.032, scratchPos);
        scratchNormal.copy(scratchPos).normalize();
        const phi = midLat * DEG_TO_RAD;
        const lam = lon * DEG_TO_RAD;
        scratchEast.set(-Math.sin(lam), 0, -Math.cos(lam)).normalize();
        scratchNorth.set(-Math.sin(phi) * Math.cos(lam), Math.cos(phi), Math.sin(phi) * Math.sin(lam)).normalize();

        scratchDir
          .copy(scratchEast)
          .multiplyScalar(Math.sin(headingRad))
          .addScaledVector(scratchNorth, Math.cos(headingRad))
          .normalize();

        scratchQuat.setFromUnitVectors(upVec, scratchDir);
        dummy.position.copy(scratchPos);
        dummy.quaternion.copy(scratchQuat);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        windArrows.setMatrixAt(arrowIdx, dummy.matrix);
        windArrows.setColorAt(arrowIdx, col);
        arrowIdx++;
      }
    }
    for (let k = arrowIdx; k < MAX_WIND_ARROWS; k++) {
      windArrows.setMatrixAt(k, zeroMat);
    }
    windArrows.instanceMatrix.needsUpdate = true;
    if (windArrows.instanceColor) windArrows.instanceColor.needsUpdate = true;

    // 2. Update 3D Meridional Cell Ribbons (Warm Rising vs Cool Sinking along lon = 0 & 180)
    let warmIdx = 0;
    let coolIdx = 0;
    const cellLons = [-90]; // front meridian facing the classroom viewer
    const ptsPerCell = 8;
    for (const lon of cellLons) {
      for (const band of currentRegime.bands) {
        const latLow = band.hemiSign > 0 ? band.absLatMin : -band.absLatMin;
        const latHigh = band.hemiSign > 0 ? band.absLatMax : -band.absLatMax;
        for (let s = 0; s < ptsPerCell; s++) {
          const frac = ((s / ptsPerCell) + animPhase * 0.25) % 1;
          // Loop: 0..0.25 rise at warm edge, 0.25..0.5 aloft, 0.5..0.75 sink at cool edge, 0.75..1 surface
          const isDirect = band.circulationType === "direct";
          let lat = latLow;
          let alt = 0.025;
          let isWarm = false;
          if (frac < 0.25) {
            const f = frac / 0.25;
            lat = isDirect ? latLow : latHigh;
            alt = 0.02 + f * 0.055;
            isWarm = true;
          } else if (frac < 0.5) {
            const f = (frac - 0.25) / 0.25;
            lat = isDirect ? latLow + (latHigh - latLow) * f : latHigh + (latLow - latHigh) * f;
            alt = 0.075;
            isWarm = true;
          } else if (frac < 0.75) {
            const f = (frac - 0.5) / 0.25;
            lat = isDirect ? latHigh : latLow;
            alt = 0.075 - f * 0.055;
            isWarm = false;
          } else {
            const f = (frac - 0.75) / 0.25;
            lat = isDirect ? latHigh + (latLow - latHigh) * f : latLow + (latHigh - latLow) * f;
            alt = 0.02;
            isWarm = false;
          }

          latLonToVec3(lat, lon, GLOBE_RADIUS + alt, scratchPos);
          dummy.position.copy(scratchPos);
          dummy.quaternion.identity();
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          if (isWarm && warmIdx < MAX_CELL_SEGMENTS) {
            warmCells.setMatrixAt(warmIdx++, dummy.matrix);
          } else if (!isWarm && coolIdx < MAX_CELL_SEGMENTS) {
            coolCells.setMatrixAt(coolIdx++, dummy.matrix);
          }
        }
      }
    }
    for (let k = warmIdx; k < MAX_CELL_SEGMENTS; k++) warmCells.setMatrixAt(k, zeroMat);
    for (let k = coolIdx; k < MAX_CELL_SEGMENTS; k++) coolCells.setMatrixAt(k, zeroMat);
    warmCells.instanceMatrix.needsUpdate = true;
    coolCells.instanceMatrix.needsUpdate = true;

    // 3. Update Jet Stream Rings (up to 4)
    const jets = currentRegime.jetStreamLatitudes.slice(0, 4);
    for (let i = 0; i < jetRings.length; i++) {
      if (i < jets.length) {
        const phi = jets[i] * DEG_TO_RAD;
        const ringR = GLOBE_RADIUS * 1.08 * Math.cos(phi);
        const ringY = GLOBE_RADIUS * 1.08 * Math.sin(phi);
        jetRings[i].visible = jetsWanted;
        jetRings[i].position.set(0, ringY, 0);
        const s = ringR / (GLOBE_RADIUS * 1.07);
        jetRings[i].scale.set(s, s, 1);
      } else {
        jetRings[i].visible = false;
      }
    }
  }

  function updateParcelTrails(samples, progressCount, showInertialGhost, lat0Deg, omegaRatio) {
    globeInertialTrail.visible = !!showInertialGhost;
    ttInertialTrail.visible = !!showInertialGhost;
    globeRotatingMat.color.setHex(lat0Deg < 0 ? CW_VR_PALETTE.amberHex : CW_VR_PALETTE.cyanHex);

    const n = Math.min(progressCount, samples.length, MAX_TRAIL_POINTS);
    const stride = samples.length > MAX_TRAIL_POINTS ? samples.length / MAX_TRAIL_POINTS : 1;

    for (let i = 0; i < MAX_TRAIL_POINTS; i++) {
      if (i < n) {
        const pt = samples[Math.min(samples.length - 1, Math.floor(i * stride))];
        // Rotating ground track on globeSpinGroup
        latLonToVec3(pt.latDeg, pt.lonDeg, GLOBE_RADIUS * 1.022, scratchPos);
        dummy.position.copy(scratchPos);
        dummy.quaternion.identity();
        const headScale = i === n - 1 ? 1.85 : 0.85;
        dummy.scale.set(headScale, headScale, headScale);
        dummy.updateMatrix();
        globeRotatingTrail.setMatrixAt(i, dummy.matrix);

        // Inertial Space track on globeAnchor
        latLonToVec3(pt.latDeg, pt.inertialLonDeg, GLOBE_RADIUS * 1.045, scratchPos);
        dummy.position.copy(scratchPos);
        dummy.scale.set(headScale, headScale, headScale);
        dummy.updateMatrix();
        globeInertialTrail.setMatrixAt(i, dummy.matrix);
      } else {
        globeRotatingTrail.setMatrixAt(i, zeroMat);
        globeInertialTrail.setMatrixAt(i, zeroMat);
      }
    }
    globeRotatingTrail.instanceMatrix.needsUpdate = true;
    globeInertialTrail.instanceMatrix.needsUpdate = true;

    // Synchronized Flat Turntable Pole-Origin Trail (M1)
    const omegaEff = 0.55 * omegaRatio;
    const tMax = 3.8;
    for (let i = 0; i < MAX_TRAIL_POINTS; i++) {
      if (i < n) {
        const frac = i / Math.max(1, MAX_TRAIL_POINTS - 1);
        const tt = evaluateFlatTurntable({
          x0: 0,
          y0: 0,
          vxR0: 0,
          vyR0: 0.24,
          omegaEff,
          t: frac * tMax,
        });
        const headScale = i === n - 1 ? 1.65 : 0.72;
        const rScale = TURNTABLE_RADIUS * 0.92;
        // Rotating ground track on turntableSpinGroup
        dummy.position.set(tt.xR * rScale, 0.022, -tt.yR * rScale);
        dummy.scale.set(headScale, headScale, headScale);
        dummy.updateMatrix();
        ttRotatingTrail.setMatrixAt(i, dummy.matrix);

        // Inertial Space straight line on turntableAnchor
        dummy.position.set(tt.xI * rScale, 0.036, -tt.yI * rScale);
        dummy.scale.set(headScale, headScale, headScale);
        dummy.updateMatrix();
        ttInertialTrail.setMatrixAt(i, dummy.matrix);
      } else {
        ttRotatingTrail.setMatrixAt(i, zeroMat);
        ttInertialTrail.setMatrixAt(i, zeroMat);
      }
    }
    ttRotatingTrail.instanceMatrix.needsUpdate = true;
    ttInertialTrail.instanceMatrix.needsUpdate = true;
  }

  function setSpinAngles(globeYawRad, turntableYawRad) {
    globeSpinGroup.rotation.y = globeYawRad;
    turntableSpinGroup.rotation.y = turntableYawRad;
  }

  // Initial population
  updateCirculationVisuals(1.0, 0);

  function setLayerVisibility({ winds = true, cells = true, jets = true } = {}) {
    windArrows.visible = !!winds;
    warmCells.visible = !!cells;
    coolCells.visible = !!cells;
    jetsWanted = !!jets;
    if (!jetsWanted) {
      for (const ring of jetRings) ring.visible = false;
    }
  }

  function setParcelTrailsVisible(on) {
    globeRotatingTrail.visible = !!on;
    ttRotatingTrail.visible = !!on;
    if (!on) {
      globeInertialTrail.visible = false;
      ttInertialTrail.visible = false;
    }
  }

  return {
    dioramaGroup,
    globeAnchor,
    turntableAnchor,
    setLayerVisibility,
    setParcelTrailsVisible,
    globeMesh,
    globeSpinGroup,
    turntableSpinGroup,
    updateCirculationVisuals,
    updateParcelTrails,
    setSpinAngles,
    dispose() {
      planetTex.dispose();
      ttTex.dispose();
      starGeo.dispose();
      starMat.dispose();
      arrowGeo.dispose();
      arrowMat.dispose();
      beadGeo.dispose();
      trailBeadGeo.dispose();
    },
  };
}
