// Stationary tabletop 3D diorama for Coriolis Effect & Global Winds VR & Desktop Mode 2.
// Spec Section 5.1 & 5.5 budgets:
// - Stationary room (user never rotates with planet)
// - Spinning oblate-geoid globe (r = 0.42 m, center [-0.38, 1.18, -1.25])
// - Flat frictionless polar turntable (r = 0.34 m, center [+0.48, 1.02, -1.18])
// - Instanced shafted surface wind arrows, 3D meridional cutaway loop arcs (dashed rise / solid sink),
//   jet stream rings, and L/H pressure belt rings (<= 80 draw calls, <= 50,000 triangles)

import { CW_VR_PALETTE } from "./cw-kit-fallback.js";
import {
  DEG_TO_RAD,
  JASPER_LAT_DEG,
  JASPER_LON_DEG,
  OMEGA_EARTH,
  computeCirculationRegime,
  evaluateFlatTurntable,
} from "../cw-physics.js";

export const GLOBE_RADIUS = 0.42;
export const TURNTABLE_RADIUS = 0.34;
export const GLOBE_POS = Object.freeze([-0.38, 1.18, -1.25]);
export const TURNTABLE_POS = Object.freeze([0.78, 1.02, -1.08]);
export const TURNTABLE_SHIFT = Object.freeze([TURNTABLE_POS[0] - 0.48, TURNTABLE_POS[2] + 1.18]);
export const MAX_WIND_INSTANCES = 96;
export const MAX_CELL_SEGMENTS = 180;
export const TRAIL_SEGMENTS = 128;

/**
 * Convert geographic (latDeg, lonDeg, radius) to Three.js sphere coordinates (Y = North Pole).
 */
/**
 * Pure helper computing rendered VR turntable coordinates in the disc-fixed rotating frame
 * (matching Desktop Mode A1): curved ground track sits at (xR, -yR) while the straight
 * inertial trail is rotated by -discAngleRad so heads coincide and NH bends RIGHT, SH bends LEFT.
 */
export function computeRenderedTurntablePoints({ omegaRatio = 1, lat0Deg = 38.4, progressFrac = 0.65, steps = TRAIL_SEGMENTS } = {}) {
  const hemiSign = lat0Deg < 0 ? -1 : 1;
  const omegaEff = 0.55 * omegaRatio * hemiSign;
  const tMax = 3.8;
  const curT = Math.max(0.05, progressFrac * tMax);
  const scale = TURNTABLE_RADIUS * 0.92;
  const endSample = evaluateFlatTurntable({ x0: 0, y0: 0, headingDeg: 0, speed: 0.24, omegaEff, t: curT });
  const discAngleRad = endSample.discAngleRad;
  const cosNeg = Math.cos(-discAngleRad);
  const sinNeg = Math.sin(-discAngleRad);

  const rotating = [];
  const inertialWorld = [];
  for (let i = 0; i < steps; i++) {
    const t = (i / (steps - 1)) * curT;
    const p = evaluateFlatTurntable({ x0: 0, y0: 0, headingDeg: 0, speed: 0.24, omegaEff, t });
    const rx = p.xR * scale;
    const rz = -p.yR * scale;
    rotating.push({ x: rx, z: rz });

    // Apply Three.js rotation.y = -discAngleRad to inertial (xI, -yI)
    const ix0 = p.xI * scale;
    const iz0 = -p.yI * scale;
    const ix = ix0 * cosNeg + iz0 * sinNeg;
    const iz = -ix0 * sinNeg + iz0 * cosNeg;
    inertialWorld.push({ x: ix, z: iz });
  }
  return { discAngleRad, rotating, inertialWorld, hemiSign };
}

export function latLonToVec3(latDeg, lonDeg, radius, THREE, out) {
  const phi = latDeg * DEG_TO_RAD;
  const lam = lonDeg * DEG_TO_RAD;
  const cosP = Math.cos(phi);
  const x = radius * cosP * Math.cos(lam);
  const y = radius * Math.sin(phi);
  const z = -radius * cosP * Math.sin(lam);
  if (out) return out.set(x, y, z);
  return new THREE.Vector3(x, y, z);
}

/**
 * Inverse: local point on globe surface -> { latDeg, lonDeg }.
 */
export function localVec3ToLatLon(v) {
  const r = Math.hypot(v.x, v.y, v.z) || 1;
  const latDeg = Math.asin(Math.max(-1, Math.min(1, v.y / r))) / DEG_TO_RAD;
  const lonDeg = Math.atan2(-v.z, v.x) / DEG_TO_RAD;
  return { latDeg, lonDeg };
}

/**
 * Build a merged shaft + cone arrow BufferGeometry pointing along +Y (unit length ~0.052 m).
 * Only ~36 triangles per arrow, so 96 instanced arrows cost ~3,456 triangles and 1 draw call.
 */
function buildShaftedArrowGeometry(THREE, shaftLen = 0.030, shaftR = 0.0032, headLen = 0.020, headR = 0.0095) {
  const segs = 6;
  const positions = [];
  const normals = [];
  const indices = [];

  const pushVert = (x, y, z, nx, ny, nz) => {
    const idx = positions.length / 3;
    positions.push(x, y, z);
    const len = Math.hypot(nx, ny, nz) || 1;
    normals.push(nx / len, ny / len, nz / len);
    return idx;
  };

  // Shaft cylinder from y = -shaftLen/2 to y = +shaftLen/2
  const y0 = -shaftLen * 0.5;
  const y1 = shaftLen * 0.5;
  const shaftStart = 0;
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    pushVert(ca * shaftR, y0, sa * shaftR, ca, 0, sa);
    pushVert(ca * shaftR, y1, sa * shaftR, ca, 0, sa);
  }
  for (let i = 0; i < segs; i++) {
    const b = shaftStart + i * 2;
    indices.push(b, b + 1, b + 3, b, b + 3, b + 2);
  }

  // Cone head from y = y1 to y = y1 + headLen
  const tipIdx = pushVert(0, y1 + headLen, 0, 0, 1, 0);
  const baseStart = positions.length / 3;
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    pushVert(ca * headR, y1, sa * headR, ca, 0.45, sa);
  }
  for (let i = 0; i < segs; i++) {
    indices.push(baseStart + i, tipIdx, baseStart + i + 1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geo.setIndex(indices);
  return geo;
}

/**
 * Procedural equirectangular canvas texture for Earth / Venus / Jupiter.
 */
function buildPlanetTexture(THREE, planetId) {
  const w = 1024;
  const h = 512;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");

  if (planetId === "venus") {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "#8f6f3b");
    g.addColorStop(0.5, "#caa25a");
    g.addColorStop(1, "#8f6f3b");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "rgba(244, 224, 170, 0.18)";
    for (let i = 0; i < 16; i++) {
      ctx.fillRect(0, i * 32 + 6, w, 12);
    }
  } else if (planetId === "jupiter") {
    const bands = [
      "#7b5d44", "#d9c29e", "#9e6b43", "#e6d2b5", "#b0764a",
      "#ecdcc3", "#9b5e39", "#e8d5b8", "#b37447", "#dfd0b4",
      "#8d5e3c", "#dec8a6", "#a86d44", "#7b5d44",
    ];
    const bh = h / bands.length;
    bands.forEach((col, i) => {
      ctx.fillStyle = col;
      ctx.fillRect(0, i * bh, w, bh + 1);
    });
    // Subtle Great Red Spot (amber/ochre, colorblind-safe)
    ctx.fillStyle = "#c97a3a";
    ctx.beginPath();
    ctx.ellipse(w * 0.62, h * 0.62, 42, 22, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Deep-ocean stylized Earth with clean continent silhouettes & graticule
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "#1d3a58");
    g.addColorStop(0.5, "#102846");
    g.addColorStop(1, "#1d3a58");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Subtle latitude/longitude graticule
    ctx.strokeStyle = "rgba(182, 148, 88, 0.22)";
    ctx.lineWidth = 1.5;
    for (let lat = -60; lat <= 60; lat += 30) {
      const y = ((90 - lat) / 180) * h;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    for (let lon = -180; lon <= 180; lon += 30) {
      const x = ((lon + 180) / 360) * w;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }

    // Simplified stylized landmass polygons (warm slate-olive, high contrast under cyan/amber)
    ctx.fillStyle = "#294754";
    ctx.strokeStyle = "rgba(244, 240, 232, 0.25)";
    ctx.lineWidth = 2;
    const drawLand = (pts) => {
      ctx.beginPath();
      pts.forEach(([lon, lat], i) => {
        const x = ((lon + 180) / 360) * w;
        const y = ((90 - lat) / 180) * h;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    };
    // North America
    drawLand([[-165, 65], [-130, 58], [-122, 37], [-105, 20], [-82, 9], [-80, 26], [-66, 45], [-85, 62], [-115, 70]]);
    // South America
    drawLand([[-80, 9], [-60, 5], [-35, -8], [-45, -26], [-68, -54], [-75, -40], [-81, -5]]);
    // Europe + Africa
    drawLand([[-10, 36], [5, 48], [30, 62], [42, 42], [32, 31], [50, 11], [38, -28], [18, -34], [8, 4], [-17, 15]]);
    // Asia
    drawLand([[32, 62], [95, 72], [160, 65], [138, 36], [118, 22], [102, 8], [76, 10], [52, 26], [38, 40]]);
    // Australia
    drawLand([[114, -22], [134, -12], [153, -26], [146, -38], [116, -34]]);
    // Polar ice caps
    ctx.fillStyle = "rgba(230, 240, 250, 0.28)";
    ctx.fillRect(0, 0, w, 26);
    ctx.fillRect(0, h - 26, w, 26);

    // Jasper, IN brass star marker (38.4N, 86.93W)
    const jx = ((JASPER_LON_DEG + 180) / 360) * w;
    const jy = ((90 - JASPER_LAT_DEG) / 180) * h;
    ctx.fillStyle = CW_VR_PALETTE.brass;
    ctx.beginPath();
    ctx.arc(jx, jy, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = CW_VR_PALETTE.ink;
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  // Equator highlight line
  ctx.strokeStyle = "rgba(182, 148, 88, 0.65)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, h / 2);
  ctx.lineTo(w, h / 2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Procedural top-face texture for the Flat Frictionless Polar Turntable (30 px labels).
 */
function buildTurntableTexture(THREE) {
  const s = 1024;
  const c = document.createElement("canvas");
  c.width = s;
  c.height = s;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#162133";
  ctx.fillRect(0, 0, s, s);

  const cx = s / 2;
  const cy = s / 2;
  // Concentric latitude / radius rings
  ctx.strokeStyle = "rgba(182, 148, 88, 0.48)";
  ctx.lineWidth = 2.5;
  for (const frac of [0.25, 0.5, 0.75, 0.94]) {
    ctx.beginPath();
    ctx.arc(cx, cy, cx * frac, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Radial spokes every 30 deg
  ctx.strokeStyle = "rgba(244, 240, 232, 0.24)";
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a) * cx * 0.94, cy + Math.sin(a) * cx * 0.94);
    ctx.stroke();
  }
  // Target marker at top (12 o'clock)
  ctx.fillStyle = CW_VR_PALETTE.brass;
  ctx.beginPath();
  ctx.arc(cx, 64, 26, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = CW_VR_PALETTE.ink;
  ctx.font = "700 56px 'IBM Plex Sans', sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("TARGET", cx, 150);
  ctx.fillText("FLAT TURNTABLE", cx, s - 120);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Small crisp L / H pressure badge texture (shared material, 1 draw call per sprite).
 */
function buildPressureBadgeSprite(THREE, text, colorHex) {
  const s = 128;
  const c = document.createElement("canvas");
  c.width = s;
  c.height = s;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "rgba(11, 16, 28, 0.88)";
  ctx.beginPath();
  ctx.arc(s / 2, s / 2, 52, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 8;
  ctx.strokeStyle = colorHex;
  ctx.stroke();
  ctx.fillStyle = colorHex;
  ctx.font = "700 68px 'IBM Plex Sans', sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, s / 2, s / 2 + 4);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: true, toneMapped: false });
  const sp = new THREE.Sprite(mat);
  sp.scale.set(0.068, 0.068, 1);
  return sp;
}

/**
 * Build the complete stationary VR diorama (globe, flat turntable, cutaway cells,
 * shafted wind arrows, jet rings, pressure belts, trails).
 */
export function createCoriolisVRScene(THREE, sceneOrOpts = {}) {
  const isThreeScene = sceneOrOpts && typeof sceneOrOpts.add === "function";
  const includeTurntable = isThreeScene ? true : (sceneOrOpts.includeTurntable ?? true);
  const includePedestalRoom = isThreeScene ? true : (sceneOrOpts.includePedestalRoom ?? true);
  const root = new THREE.Group();
  root.name = "CW_Diorama_Root";
  if (isThreeScene) sceneOrOpts.add(root);

  // Lighting (Spec 5.5: Hemisphere 0.65 + Directional 1.15 + Ambient 0.28, zero shadows)
  const hemiLight = new THREE.HemisphereLight(0xcfe4ff, 0x1a2233, 0.65);
  const keyLight = new THREE.DirectionalLight(0xfff4e0, 1.15);
  keyLight.position.set(2.4, 3.2, 2.0);
  const ambLight = new THREE.AmbientLight(0x8899bb, 0.28);
  root.add(hemiLight, keyLight, ambLight);

  // Round 2: soft warm key spot aimed at the turntable top, plus a slate hemisphere fill,
  // so the turntable top and both pedestal shafts read against the floor instead of the black void.
  const ttSpotTarget = new THREE.Object3D();
  ttSpotTarget.position.set(TURNTABLE_POS[0], TURNTABLE_POS[1], TURNTABLE_POS[2]);
  const ttSpot = new THREE.SpotLight(0xfff3dc, 6.0, 6, 0.62, 0.7, 1.2);
  ttSpot.position.set(TURNTABLE_POS[0] + 0.35, TURNTABLE_POS[1] + 1.9, TURNTABLE_POS[2] + 1.1);
  ttSpot.target = ttSpotTarget;
  const slateFill = new THREE.HemisphereLight(0xdce6f5, 0x2a3140, 0.55);
  root.add(ttSpot, ttSpotTarget, slateFill);

  if (includePedestalRoom) {
    // Grounded dark observatory floor disc (prevents floating-in-void)
    const floorGeo = new THREE.CircleGeometry(4.2, 32);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x2a3140,
      roughness: 0.92,
      metalness: 0.08,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = 0;
    root.add(floor);

    // Subtle brass orientation ring on the floor around the lab table
    const ringGeo = new THREE.RingGeometry(1.45, 1.50, 48);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xb69458,
      transparent: true,
      opacity: 0.35,
      side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(0, 0.004, -1.2);
    root.add(ring);
  }

  // ---- 1. Spinning Oblate-Geoid Globe Diorama ----
  const globeGroup = new THREE.Group();
  globeGroup.name = "CW_Globe_Group";
  globeGroup.position.set(GLOBE_POS[0], GLOBE_POS[1], GLOBE_POS[2]);
  root.add(globeGroup);

  const globeSpinGroup = new THREE.Group();
  globeGroup.add(globeSpinGroup);

  const textures = {
    earth: buildPlanetTexture(THREE, "earth"),
    venus: buildPlanetTexture(THREE, "venus"),
    jupiter: buildPlanetTexture(THREE, "jupiter"),
  };

  const globeGeo = new THREE.SphereGeometry(GLOBE_RADIUS, 36, 24);
  const globeMat = new THREE.MeshStandardMaterial({
    map: textures.earth,
    roughness: 0.72,
    metalness: 0.06,
  });
  const globeMesh = new THREE.Mesh(globeGeo, globeMat);
  globeMesh.name = "CW_Globe_Mesh";
  globeSpinGroup.add(globeMesh);

  // Brass pedestal column under globe (fallback until armillary_globe_pedestal.glb loads)
  const procGlobePedGroup = new THREE.Group();
  procGlobePedGroup.name = "CW_Proc_Globe_Pedestal";
  if (includePedestalRoom) {
    const pedGeo = new THREE.CylinderGeometry(0.055, 0.14, 0.74, 16);
    const pedMat = new THREE.MeshStandardMaterial({ color: 0x3b352c, metalness: 0.55, roughness: 0.45 });
    const ped = new THREE.Mesh(pedGeo, pedMat);
    ped.position.y = -0.80;
    procGlobePedGroup.add(ped);

    const collarGeo = new THREE.TorusGeometry(0.145, 0.012, 8, 24);
    const collarMat = new THREE.MeshStandardMaterial({ color: 0xb69458, metalness: 0.6, roughness: 0.35 });
    const collar = new THREE.Mesh(collarGeo, collarMat);
    collar.rotation.x = Math.PI / 2;
    collar.position.y = -0.44;
    procGlobePedGroup.add(collar);
    globeGroup.add(procGlobePedGroup);
  }

  // Instanced SHAFTED surface wind arrows (single merged BufferGeometry, 1 draw call)
  const windGeo = buildShaftedArrowGeometry(THREE, 0.032, 0.0032, 0.020, 0.0095);
  const windMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const windArrows = new THREE.InstancedMesh(windGeo, windMat, MAX_WIND_INSTANCES);
  windArrows.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  globeSpinGroup.add(windArrows);

  // 3D Meridional Cutaway Loop Arcs:
  // - Warm Rising & Poleward Aloft (DASHED gold/amber directional arrows)
  // - Cool Sinking & Equatorward Return (SOLID ice-cyan cylindrical/arrow segments)
  // Continuous ribbon segments (unit-length cylinders along +Y) + separate arrowheads
  const warmGeo = new THREE.CylinderGeometry(0.0042, 0.0042, 1, 6, 1);
  const warmMat = new THREE.MeshBasicMaterial({ color: 0xe6b84c, toneMapped: false });
  const warmCells = new THREE.InstancedMesh(warmGeo, warmMat, MAX_CELL_SEGMENTS);
  warmCells.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  globeGroup.add(warmCells);

  const coolGeo = new THREE.CylinderGeometry(0.0046, 0.0046, 1, 6, 1);
  const coolMat = new THREE.MeshBasicMaterial({ color: 0x56b4e9, toneMapped: false });
  const coolCells = new THREE.InstancedMesh(coolGeo, coolMat, MAX_CELL_SEGMENTS);
  coolCells.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  globeGroup.add(coolCells);

  const warmHeadGeo = new THREE.ConeGeometry(0.0125, 0.028, 7);
  const warmHeads = new THREE.InstancedMesh(warmHeadGeo, warmMat, 64);
  warmHeads.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  globeGroup.add(warmHeads);
  const coolHeadGeo = new THREE.ConeGeometry(0.0125, 0.028, 7);
  const coolHeads = new THREE.InstancedMesh(coolHeadGeo, coolMat, 64);
  coolHeads.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  globeGroup.add(coolHeads);

  // Jet stream glowing orchid torus rings (pooled up to 6 so Jupiter shows more jets)
  const jetRings = [];
  const jetMat = new THREE.MeshBasicMaterial({
    color: 0xcc79a7,
    transparent: true,
    opacity: 0.85,
    toneMapped: false,
  });
  for (let i = 0; i < 6; i++) {
    const jMesh = new THREE.Mesh(new THREE.TorusGeometry(GLOBE_RADIUS * 1.035, 0.0055, 6, 40), jetMat);
    jMesh.rotation.x = Math.PI / 2;
    jMesh.visible = false;
    globeGroup.add(jMesh);
    jetRings.push(jMesh);
  }

  // Pressure Belt Rings (Equatorial L, Subtropical H +/-30, Subpolar L +/-60) + L/H badges
  const pressureGroup = new THREE.Group();
  pressureGroup.name = "CW_Pressure_Belts";
  globeGroup.add(pressureGroup);

  const pressureBeltDefs = [
    { lat: 0, label: "L", color: 0xe6b84c, hex: "#E6B84C" },
    { lat: 30, label: "H", color: 0x56b4e9, hex: "#56B4E9" },
    { lat: -30, label: "H", color: 0x56b4e9, hex: "#56B4E9" },
    { lat: 60, label: "L", color: 0xe6b84c, hex: "#E6B84C" },
    { lat: -60, label: "L", color: 0xe6b84c, hex: "#E6B84C" },
  ];
  const pressureRingItems = pressureBeltDefs.map((def) => {
    const phi = def.lat * DEG_TO_RAD;
    const r = GLOBE_RADIUS * 1.018 * Math.cos(phi);
    const y = GLOBE_RADIUS * 1.018 * Math.sin(phi);
    const ringMat = new THREE.MeshBasicMaterial({
      color: def.color,
      transparent: true,
      opacity: 0.55,
      toneMapped: false,
    });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.0032, 6, 40), ringMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = y;
    pressureGroup.add(ring);

    const badge = buildPressureBadgeSprite(THREE, def.label, def.hex);
    badge.position.set(0, y, r + 0.036);
    pressureGroup.add(badge);
    return { def, ring, badge };
  });

  // Pre-allocated parcel trails on globe (Inertial ghost ivory vs Rotating cyan/amber)
  const inertialPos = new Float32Array(TRAIL_SEGMENTS * 3);
  const rotatingPos = new Float32Array(TRAIL_SEGMENTS * 3);
  const inertialGeo = new THREE.BufferGeometry();
  inertialGeo.setAttribute("position", new THREE.BufferAttribute(inertialPos, 3));
  const rotatingGeo = new THREE.BufferGeometry();
  rotatingGeo.setAttribute("position", new THREE.BufferAttribute(rotatingPos, 3));

  const inertialLine = new THREE.Line(
    inertialGeo,
    new THREE.LineDashedMaterial({ color: 0xf4efe6, dashSize: 0.025, gapSize: 0.015, transparent: true, opacity: 0.9, toneMapped: false })
  );
  const rotatingLine = new THREE.Line(
    rotatingGeo,
    new THREE.LineBasicMaterial({ color: 0xe6a82e, toneMapped: false })
  );
  globeGroup.add(inertialLine);
  globeSpinGroup.add(rotatingLine);

  // Parcel head spheres (world-space inertial + rotating-frame)
  const headGeo = new THREE.SphereGeometry(0.015, 10, 8);
  const inertialHead = new THREE.Mesh(headGeo, new THREE.MeshBasicMaterial({ color: 0xf4efe6, toneMapped: false }));
  const rotatingHead = new THREE.Mesh(headGeo, new THREE.MeshBasicMaterial({ color: 0xe6a82e, toneMapped: false }));
  globeGroup.add(inertialHead);
  globeSpinGroup.add(rotatingHead);

  // ---- 2. Flat Frictionless Polar Turntable Diorama ----
  const turntableGroup = new THREE.Group();
  turntableGroup.name = "CW_Turntable_Group";
  turntableGroup.position.set(TURNTABLE_POS[0], TURNTABLE_POS[1], TURNTABLE_POS[2]);
  if (includeTurntable) root.add(turntableGroup);

  const turntableSpinGroup = new THREE.Group();
  turntableGroup.add(turntableSpinGroup);

  const ttTex = buildTurntableTexture(THREE);
  const discGeo = new THREE.CylinderGeometry(TURNTABLE_RADIUS, TURNTABLE_RADIUS, 0.032, 32);
  const discMatSide = new THREE.MeshStandardMaterial({ color: 0xb69458, metalness: 0.55, roughness: 0.35 });
  const discMatTop = new THREE.MeshStandardMaterial({ map: ttTex, roughness: 0.65, metalness: 0.08 });
  const discMesh = new THREE.Mesh(discGeo, [discMatSide, discMatTop, discMatSide]);
  discMesh.rotation.y = Math.PI / 2;
  discMesh.position.y = 0.017;
  turntableSpinGroup.add(discMesh);

  const procTtPedGroup = new THREE.Group();
  procTtPedGroup.name = "CW_Proc_Turntable_Pedestal";
  if (includePedestalRoom && includeTurntable) {
    const ttPed = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.12, 0.98, 16),
      new THREE.MeshStandardMaterial({ color: 0x3b352c, metalness: 0.5, roughness: 0.5 })
    );
    ttPed.position.y = -0.51;
    procTtPedGroup.add(ttPed);
    turntableGroup.add(procTtPedGroup);
  }

  // Load 2ANG sculpted Meshopt GLBs (armillary_globe_pedestal.glb + coriolis_turntable.glb) in browser
  let assetsLoaded = { pedestal: false, turntable: false };
  if (includePedestalRoom && typeof window !== "undefined") {
    Promise.all([
      import("../../vendor/three/GLTFLoader.js"),
      import("../../vendor/three/meshopt_decoder.mjs"),
    ]).then(([{ GLTFLoader }, { MeshoptDecoder }]) => {
      const loader = new GLTFLoader();
      loader.setMeshoptDecoder(MeshoptDecoder);

      const pedUrl = new URL("../models/armillary_globe_pedestal.glb", import.meta.url).href;
      loader.load(
        pedUrl,
        (gltf) => {
          const model = gltf.scene;
          model.name = "CW_Armillary_Globe_Pedestal";
          model.position.set(0, 0, 0);
          globeGroup.add(model);
          procGlobePedGroup.visible = false;
          assetsLoaded.pedestal = true;
        },
        undefined,
        () => {}
      );

      if (includeTurntable) {
        const ttUrl = new URL("../models/coriolis_turntable.glb", import.meta.url).href;
        loader.load(
          ttUrl,
          (gltf) => {
            const model = gltf.scene;
            model.name = "CW_Coriolis_Turntable_Model";
            model.position.set(0, 0, 0);
            turntableGroup.add(model);
            procTtPedGroup.visible = false;
            assetsLoaded.turntable = true;
          },
          undefined,
          () => {}
        );
      }
    }).catch(() => {});
  }

  // Flat turntable pre-allocated inertial (straight parchment dashed) & rotating (curved Dune Gold solid) trails
  const ttInertialPos = new Float32Array(TRAIL_SEGMENTS * 3);
  const ttRotatingPos = new Float32Array(TRAIL_SEGMENTS * 3);
  const ttInertialGeo = new THREE.BufferGeometry();
  ttInertialGeo.setAttribute("position", new THREE.BufferAttribute(ttInertialPos, 3));
  const ttRotatingGeo = new THREE.BufferGeometry();
  ttRotatingGeo.setAttribute("position", new THREE.BufferAttribute(ttRotatingPos, 3));

  const ttInertialLine = new THREE.Line(
    ttInertialGeo,
    new THREE.LineDashedMaterial({ color: 0xf4efe6, dashSize: 0.025, gapSize: 0.015, toneMapped: false })
  );
  const ttRotatingLine = new THREE.Line(
    ttRotatingGeo,
    new THREE.LineBasicMaterial({ color: 0xe6a82e, toneMapped: false })
  );
  const ttInertialGroup = new THREE.Group();
  ttInertialGroup.name = "CW_TT_Inertial_Group";
  turntableGroup.add(ttInertialGroup);
  ttInertialGroup.add(ttInertialLine);
  turntableSpinGroup.add(ttRotatingLine);

  const ttHeadI = new THREE.Mesh(headGeo, new THREE.MeshBasicMaterial({ color: 0xf4efe6, toneMapped: false }));
  const ttHeadR = new THREE.Mesh(headGeo, new THREE.MeshBasicMaterial({ color: 0xe6a82e, toneMapped: false }));
  ttInertialGroup.add(ttHeadI);
  turntableSpinGroup.add(ttHeadR);

  // Reusable scratch objects (zero per-frame allocations)
  const dummy = new THREE.Object3D();
  const upVec = new THREE.Vector3(0, 1, 0);
  const tmpPos = new THREE.Vector3();
  const tmpPos2 = new THREE.Vector3();
  const tmpDir = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const tmpColor = new THREE.Color();
  const colorCyan = new THREE.Color(0x0099cc);
  const colorAmber = new THREE.Color(0xe69f00);

  let currentPlanet = "earth";
  let jetsWanted = true;
  let pressureWanted = true;
  let lastDiscAngleRad = 0;

  function setPlanet(planetId) {
    currentPlanet = planetId;
    globeMat.map = textures[planetId] || textures.earth;
    globeMat.needsUpdate = true;
    const oblate = planetId === "jupiter" ? 0.935 : planetId === "venus" ? 1.0 : 0.985;
    globeMesh.scale.set(1, oblate, 1);
  }

  function updateCirculationVisuals(omegaRatio, animPhase = 0) {
    const regime = computeCirculationRegime(omegaRatio);

    // 1. Instanced shafted surface wind arrows tangent to the globe
    let idx = 0;
    for (const belt of regime.bands) {
      if (idx >= MAX_WIND_INSTANCES) break;
      const midLat = (belt.latMin + belt.latMax) * 0.5;
      const lons = Math.min(10, Math.max(5, Math.floor(10 * Math.cos(midLat * DEG_TO_RAD))));
      for (let j = 0; j < lons && idx < MAX_WIND_INSTANCES; j++) {
        const lon = (j / lons) * 360 - 180 + animPhase * 8 * belt.zonalSign;
        latLonToVec3(midLat, lon, GLOBE_RADIUS * 1.022, THREE, tmpPos);
        const dLon = belt.zonalSign * 5.0;
        const dLat = belt.meridionalDir * 2.4;
        latLonToVec3(midLat + dLat, lon + dLon, GLOBE_RADIUS * 1.022, THREE, tmpPos2);
        tmpDir.subVectors(tmpPos2, tmpPos).normalize();
        tmpQuat.setFromUnitVectors(upVec, tmpDir);

        dummy.position.copy(tmpPos);
        dummy.quaternion.copy(tmpQuat);
        dummy.scale.setScalar(1.0);
        dummy.updateMatrix();
        windArrows.setMatrixAt(idx, dummy.matrix);
        tmpColor.copy(belt.zonalSign < 0 ? colorAmber : colorCyan);
        windArrows.setColorAt(idx, tmpColor);
        idx++;
      }
    }
    windArrows.count = idx;
    windArrows.instanceMatrix.needsUpdate = true;
    if (windArrows.instanceColor) windArrows.instanceColor.needsUpdate = true;

    // 2. Broadside meridional cutaway cell loops on the right limb (lon = -4 deg lies in the XY plane, face-on to the camera).
    // Tall closed textbook loops between rInner = 1.06 R and rOuter = 1.24 R:
    // bold dashed-gold radial RISING legs (upward cone heads) at even boundaries (Equator, Subpolar Low),
    // bold solid ice-cyan radial SINKING legs (downward cone heads) at odd boundaries (Subtropical High, Poles),
    // joined by the dashed-gold upper arc and the solid ice-cyan lower return arc of each cell.
    let wIdx = 0;
    let cIdx = 0;
    let whIdx = 0;
    let chIdx = 0;
    const cellLon = -4;
    const altBase = GLOBE_RADIUS * 0.07;
    const altPeak = GLOBE_RADIUS * 0.40;
    const LEG_THICK = 1.7;

    const placeRibbon = (mesh, lat0, alt0, lat1, alt1, thick = 1) => {
      latLonToVec3(lat0, cellLon, GLOBE_RADIUS + alt0, THREE, tmpPos);
      latLonToVec3(lat1, cellLon, GLOBE_RADIUS + alt1, THREE, tmpPos2);
      const len = tmpPos.distanceTo(tmpPos2);
      if (len < 1e-5) return;
      tmpDir.subVectors(tmpPos2, tmpPos).normalize();
      tmpQuat.setFromUnitVectors(upVec, tmpDir);
      dummy.position.copy(tmpPos).addScaledVector(tmpDir, len * 0.5);
      dummy.quaternion.copy(tmpQuat);
      dummy.scale.set(thick, len, thick);
      dummy.updateMatrix();
      mesh.setMatrixAt(mesh === warmCells ? wIdx++ : cIdx++, dummy.matrix);
    };
    const placeHead = (mesh, lat, alt, dLat, dAlt, size = 1) => {
      latLonToVec3(lat, cellLon, GLOBE_RADIUS + alt, THREE, tmpPos);
      latLonToVec3(lat + dLat, cellLon, GLOBE_RADIUS + alt + dAlt, THREE, tmpPos2);
      tmpDir.subVectors(tmpPos2, tmpPos).normalize();
      tmpQuat.setFromUnitVectors(upVec, tmpDir);
      dummy.position.copy(tmpPos);
      dummy.quaternion.copy(tmpQuat);
      dummy.scale.setScalar(size);
      dummy.updateMatrix();
      mesh.setMatrixAt(mesh === warmHeads ? whIdx++ : chIdx++, dummy.matrix);
    };

    const legSpan = altPeak - altBase;
    for (const hemiSign of [1, -1]) {
      const b = regime.edgesDeg;
      const nB = Math.min(b.length, 8);

      // Radial legs, one per cell boundary
      for (let i = 0; i < nB; i++) {
        const lat = b[i] * hemiSign;
        if (i % 2 === 0) {
          // Rising: dashed gold, arrow pointing outward (up)
          const dashes = 3;
          for (let s = 0; s < dashes && wIdx < MAX_CELL_SEGMENTS; s++) {
            const f0 = s / dashes + 0.04;
            const f1 = (s + 0.66) / dashes;
            placeRibbon(warmCells, lat, altBase + f0 * legSpan, lat, altBase + Math.min(0.8, f1) * legSpan, LEG_THICK);
          }
          if (whIdx < 62) placeHead(warmHeads, lat, altBase + legSpan * 0.86, 0, 1, 1.35);
        } else {
          // Sinking: solid cyan, arrow pointing inward (down)
          if (cIdx < MAX_CELL_SEGMENTS) placeRibbon(coolCells, lat, altPeak, lat, altBase + legSpan * 0.2, LEG_THICK);
          if (chIdx < 62) placeHead(coolHeads, lat, altBase + legSpan * 0.14, 0, -1, 1.35);
        }
      }

      // Connecting arcs per cell
      const maxCells = Math.min(b.length - 1, 7);
      for (let k = 0; k < maxCells; k++) {
        const latA = b[k] * hemiSign;
        const latB = b[k + 1] * hemiSign;
        const isDirect = k % 2 === 0;
        const riseLat = isDirect ? latA : latB;
        const sinkLat = isDirect ? latB : latA;
        const span = sinkLat - riseLat;
        const dir = Math.sign(span) || 1;
        const insetDeg = Math.min(1.2, Math.abs(span) * 0.05);
        const rLat = riseLat + dir * insetDeg;
        const sLat = sinkLat - dir * insetDeg;
        const arcLen = Math.abs(sLat - rLat) * DEG_TO_RAD * (GLOBE_RADIUS + altPeak);

        // Upper arc: dashed gold, from the rising boundary toward the sinking boundary
        const dashCount = Math.max(3, Math.min(7, Math.round(arcLen / 0.045)));
        const dashPhase = ((animPhase * 0.18) % 1) / dashCount;
        for (let s = 0; s < dashCount && wIdx < MAX_CELL_SEGMENTS; s++) {
          const f0 = Math.min(1, (s + dashPhase) / dashCount);
          const f1 = Math.min(1, f0 + 0.6 / dashCount);
          if (f1 - f0 < 1e-3) continue;
          placeRibbon(warmCells, rLat + (sLat - rLat) * f0, altPeak, rLat + (sLat - rLat) * f1, altPeak, 1.25);
        }
        if (whIdx < 62) placeHead(warmHeads, rLat + (sLat - rLat) * 0.55, altPeak, dir, 0, 1.1);

        // Lower return arc: solid cyan, from the sinking boundary back toward the rising boundary
        const retSegs = Math.max(2, Math.min(5, Math.round(arcLen / 0.06)));
        for (let s = 0; s < retSegs && cIdx < MAX_CELL_SEGMENTS; s++) {
          const f0 = s / retSegs;
          const f1 = (s + 1) / retSegs;
          placeRibbon(coolCells, sLat + (rLat - sLat) * f0, altBase, sLat + (rLat - sLat) * f1, altBase, 1.25);
        }
        if (chIdx < 62) placeHead(coolHeads, sLat + (rLat - sLat) * 0.55, altBase, -dir, 0, 1.1);
      }
    }
    warmCells.count = wIdx;
    warmCells.instanceMatrix.needsUpdate = true;
    coolCells.count = cIdx;
    coolCells.instanceMatrix.needsUpdate = true;
    warmHeads.count = whIdx;
    warmHeads.instanceMatrix.needsUpdate = true;
    coolHeads.count = chIdx;
    coolHeads.instanceMatrix.needsUpdate = true;

    // 3. Jet stream rings at interior cell boundaries
    const jetLats = [];
    for (let i = 1; i < regime.edgesDeg.length - 1; i++) {
      jetLats.push(regime.edgesDeg[i], -regime.edgesDeg[i]);
    }
    for (let i = 0; i < jetRings.length; i++) {
      if (jetsWanted && i < jetLats.length) {
        const lat = jetLats[i] * DEG_TO_RAD;
        const r = Math.cos(lat);
        jetRings[i].visible = true;
        jetRings[i].scale.set(r, r, 1);
        jetRings[i].position.y = Math.sin(lat) * GLOBE_RADIUS * 1.035;
      } else {
        jetRings[i].visible = false;
      }
    }

    // 4. Pressure belt rings + L/H badges positioned cleanly at regime latitudes
    pressureGroup.visible = pressureWanted;
    if (pressureWanted) {
      const hadleyLat = regime.edgesDeg[1] || 30;
      const ferrelLat = regime.edgesDeg[2] || 60;
      const targetLats = [0, hadleyLat, -hadleyLat, ferrelLat, -ferrelLat];
      for (let i = 0; i < pressureRingItems.length; i++) {
        const item = pressureRingItems[i];
        const latDeg = targetLats[i];
        const show = Math.abs(latDeg) < 85 && (i < 3 || regime.nCells >= 3);
        item.ring.visible = show;
        item.badge.visible = show;
        if (show) {
          const phi = latDeg * DEG_TO_RAD;
          const rNorm = Math.cos(phi);
          const r = GLOBE_RADIUS * 1.018 * rNorm;
          const y = GLOBE_RADIUS * 1.018 * Math.sin(phi);
          const baseR = GLOBE_RADIUS * 1.018 * Math.cos(item.def.lat * DEG_TO_RAD) || 1;
          item.ring.scale.set(r / baseR, r / baseR, 1);
          item.ring.position.y = y;
          // Place badge slightly to the right-front so it never collides with center meridian
          const badgeLon = 28 * DEG_TO_RAD;
          item.badge.position.set(
            Math.sin(badgeLon) * (r + 0.036),
            y,
            Math.cos(badgeLon) * (r + 0.036)
          );
        }
      }
    }

    return regime;
  }

  /**
   * Update both globe and flat turntable parcel trails up to progress fraction [0, 1].
   * Synchronizes turntableSpinGroup.rotation.y directly with physics discAngleRad
   * and applies Southern Hemisphere sign (lat0Deg < 0 ? -1 : 1) so VR matches Desktop Mode A1!
   */
  function updateParcelTrails(samples, progressFrac, { showGhost = true, omegaRatio = 1, lat0Deg = 38.4 } = {}) {
    if (!samples || samples.length < 2) return { discAngleRad: 0, globeAngleRad: 0 };
    const maxIdx = Math.max(1, Math.min(samples.length - 1, Math.floor(progressFrac * (samples.length - 1))));
    const stride = Math.max(1, Math.floor(maxIdx / (TRAIL_SEGMENTS - 1)));
    const isSouth = lat0Deg < 0;
    const hemiSign = isSouth ? -1 : 1;
    const trailHex = 0xe6a82e;
    rotatingLine.material.color.setHex(trailHex);
    rotatingHead.material.color.setHex(trailHex);
    ttRotatingLine.material.color.setHex(trailHex);
    ttHeadR.material.color.setHex(trailHex);

    let count = 0;
    for (let i = 0; i <= maxIdx && count < TRAIL_SEGMENTS; i += stride) {
      const s = samples[i];
      latLonToVec3(s.latDeg, s.inertialLonDeg, GLOBE_RADIUS * 1.028, THREE, tmpPos);
      inertialPos[count * 3] = tmpPos.x;
      inertialPos[count * 3 + 1] = tmpPos.y;
      inertialPos[count * 3 + 2] = tmpPos.z;

      latLonToVec3(s.latDeg, s.lonDeg, GLOBE_RADIUS * 1.032, THREE, tmpPos2);
      rotatingPos[count * 3] = tmpPos2.x;
      rotatingPos[count * 3 + 1] = tmpPos2.y;
      rotatingPos[count * 3 + 2] = tmpPos2.z;
      count++;
    }
    const cur = samples[maxIdx];
    latLonToVec3(cur.latDeg, cur.inertialLonDeg, GLOBE_RADIUS * 1.032, THREE, inertialHead.position);
    latLonToVec3(cur.latDeg, cur.lonDeg, GLOBE_RADIUS * 1.036, THREE, rotatingHead.position);

    inertialGeo.setDrawRange(0, count);
    inertialGeo.attributes.position.needsUpdate = true;
    if (typeof inertialLine.computeLineDistances === "function") inertialLine.computeLineDistances();
    rotatingGeo.setDrawRange(0, count);
    rotatingGeo.attributes.position.needsUpdate = true;

    inertialLine.visible = showGhost;
    inertialHead.visible = showGhost;

    // Sync globe yaw with physics Omega * t so inertial & rotating heads coincide in world space
    const globeAngleRad = (omegaRatio * OMEGA_EARTH) * cur.t;

    // Flat turntable analytical trail (matching Mode A1 with hemisphere sign!)
    const omegaEff = 0.55 * omegaRatio * hemiSign;
    const tMax = 3.8;
    const curT = Math.max(0.05, progressFrac * tMax);
    let tCount = 0;
    let curDiscAngleRad = 0;
    for (let i = 0; i < TRAIL_SEGMENTS; i++) {
      const frac = i / (TRAIL_SEGMENTS - 1);
      const t = frac * curT;
      const p = evaluateFlatTurntable({ x0: 0, y0: 0, headingDeg: 0, speed: 0.24, omegaEff, t });
      const scale = TURNTABLE_RADIUS * 0.92;
      ttInertialPos[i * 3] = p.xI * scale;
      ttInertialPos[i * 3 + 1] = 0.041;
      ttInertialPos[i * 3 + 2] = -p.yI * scale;

      ttRotatingPos[i * 3] = p.xR * scale;
      ttRotatingPos[i * 3 + 1] = 0.045;
      ttRotatingPos[i * 3 + 2] = -p.yR * scale;
      tCount++;
      if (i === TRAIL_SEGMENTS - 1) {
        curDiscAngleRad = p.discAngleRad;
        ttHeadI.position.set(p.xI * scale, 0.049, -p.yI * scale);
        ttHeadR.position.set(p.xR * scale, 0.051, -p.yR * scale);
      }
    }
    // Render VR turntable in rotating disc frame (matching Desktop Mode A1):
    // Keep disc fixed so NH curves RIGHT and SH curves LEFT; rotate inertial line by -discAngleRad so heads coincide!
    lastDiscAngleRad = curDiscAngleRad;
    turntableSpinGroup.rotation.y = 0;
    ttInertialGroup.rotation.y = -curDiscAngleRad;

    ttInertialGeo.setDrawRange(0, tCount);
    ttInertialGeo.attributes.position.needsUpdate = true;
    if (typeof ttInertialLine.computeLineDistances === "function") ttInertialLine.computeLineDistances();
    ttRotatingGeo.setDrawRange(0, tCount);
    ttRotatingGeo.attributes.position.needsUpdate = true;
    ttInertialLine.visible = showGhost;
    ttHeadI.visible = showGhost;

    return { discAngleRad: curDiscAngleRad, globeAngleRad };
  }

  function setLayerVisibility({ winds = true, cells = true, jets = true, pressureBelts = true } = {}) {
    windArrows.visible = !!winds;
    warmCells.visible = !!cells;
    coolCells.visible = !!cells;
    warmHeads.visible = !!cells;
    coolHeads.visible = !!cells;
    jetsWanted = !!jets;
    pressureWanted = !!pressureBelts;
    pressureGroup.visible = pressureWanted;
    if (!jetsWanted) {
      for (const ring of jetRings) ring.visible = false;
    }
  }

  function setParcelTrailsVisible(vis) {
    const v = !!vis;
    inertialLine.visible = v;
    rotatingLine.visible = v;
    inertialHead.visible = v;
    rotatingHead.visible = v;
    ttInertialLine.visible = v;
    ttRotatingLine.visible = v;
    ttHeadI.visible = v;
    ttHeadR.visible = v;
  }

  return {
    root,
    dioramaGroup: root,
    globeGroup,
    globeAnchor: globeGroup,
    turntableAnchor: turntableGroup,
    setParcelTrailsVisible,
    globeSpinGroup,
    globeMesh,
    turntableGroup,
    turntableSpinGroup,
    setPlanet,
    setLayerVisibility,
    setSpinAngles(globeYaw = 0, ttYaw = null) {
      globeSpinGroup.rotation.y = globeYaw;
      if (ttYaw !== null) turntableSpinGroup.rotation.y = ttYaw;
    },
    updateCirculationVisuals,
    updateParcelTrails,
    getDiscAngleRad() {
      return lastDiscAngleRad;
    },
    getCurrentPlanet() {
      return currentPlanet;
    },
    getAssetsLoaded() {
      return { ...assetsLoaded };
    },
    dispose() {
      Object.values(textures).forEach((t) => t.dispose());
      ttTex.dispose();
      globeGeo.dispose();
      globeMat.dispose();
      windGeo.dispose();
      windMat.dispose();
      warmGeo.dispose();
      warmMat.dispose();
      coolGeo.dispose();
      coolMat.dispose();
      inertialGeo.dispose();
      rotatingGeo.dispose();
      ttInertialGeo.dispose();
      ttRotatingGeo.dispose();
      headGeo.dispose();
      discGeo.dispose();
    },
  };
}
