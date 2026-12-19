// Stationary Quest 3S 3D Tabletop Earth Cutaway Diorama.
// Designed for <= 35 draw calls and <= 25,000 triangles (well under 80 / 50,000 budget).
// Uses merged LineSegments for ray fans and one InstancedMesh for wavefront dots.

import {
  EARTH_RADIUS_KM,
  MOHO_RADIUS_KM,
  CMB_RADIUS_KM,
  ICB_RADIUS_KM,
} from "../sw-prem.js";
import { computeSeismicModel } from "../sw-rays.js";
import { OKABE_ITO_HEX } from "../../shared/vr-kit/palette.js";
import { SEATED_TABLE_HEIGHT_M, STANDING_TABLE_HEIGHT_M } from "./swv-core.js";

const GLOBE_R = 0.24; // 0.48 m diameter tabletop globe
const KM_TO_M = GLOBE_R / EARTH_RADIUS_KM;

function makeWorldLabel(THREE, text, borderHex = "#56B4E9", widthM = 0.28) {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 112;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "rgba(17, 24, 39, 0.92)";
  ctx.strokeStyle = borderHex;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.roundRect(6, 6, 500, 100, 20);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#F4EFE6";
  ctx.font = "700 44px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 256, 58);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(widthM, widthM * (112 / 512)), mat);
  return mesh;
}

function sampleAtTime(pts, tSec) {
  if (!pts || !pts.length || tSec <= pts[0].t) return null;
  if (tSec >= pts[pts.length - 1].t) return null;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    if (tSec >= a.t && tSec <= b.t) {
      const f = b.t > a.t ? (tSec - a.t) / (b.t - a.t) : 0;
      return { r: a.r + f * (b.r - a.r), theta: a.theta + f * (b.theta - a.theta) };
    }
  }
  return null;
}

export function buildSeismicVRDiorama(THREE, scene, hud) {
  scene.background = new THREE.Color(0x0b1220);

  // Clean classroom lab lighting
  const hemi = new THREE.HemisphereLight(0xe2e8f0, 0x1e293b, 1.15);
  scene.add(hemi);
  const dir = new THREE.DirectionalLight(0xffffff, 1.0);
  dir.position.set(2, 4, 3);
  scene.add(dir);

  // Floor reference grid
  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(3.2, 32),
    new THREE.MeshStandardMaterial({ color: 0x101929, roughness: 0.92 })
  );
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);

  // Tabletop group moves vertically between Seated (0.95 m) and Standing (1.25 m)
  const tableGroup = new THREE.Group();
  tableGroup.position.set(0, SEATED_TABLE_HEIGHT_M, -0.78);
  scene.add(tableGroup);

  const tabletop = new THREE.Mesh(
    new THREE.CylinderGeometry(0.56, 0.52, 0.04, 32),
    new THREE.MeshStandardMaterial({ color: 0x1b2638, roughness: 0.75, metalness: 0.1 })
  );
  tabletop.position.y = -0.02;
  tableGroup.add(tabletop);

  const pedestal = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.18, 0.95, 16),
    new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.8 })
  );
  pedestal.position.y = -0.50;
  tableGroup.add(pedestal);

  // Rotatable Earth cutaway globe centered above tabletop
  const globeGroup = new THREE.Group();
  globeGroup.position.set(0, GLOBE_R + 0.05, 0);
  tableGroup.add(globeGroup);

  // Rear hemisphere + 4 concentric cutaway rings (5 draw calls, ~4,200 tris)
  const rearSphere = new THREE.Mesh(
    new THREE.SphereGeometry(GLOBE_R * 0.996, 32, 24, Math.PI, Math.PI),
    new THREE.MeshStandardMaterial({ color: 0x1d3557, roughness: 0.75 })
  );
  globeGroup.add(rearSphere);

  const layerDefs = [
    { rOut: GLOBE_R, rIn: MOHO_RADIUS_KM * KM_TO_M, col: 0x94a3b8, z: 0.001 },
    { rOut: MOHO_RADIUS_KM * KM_TO_M, rIn: CMB_RADIUS_KM * KM_TO_M, col: 0xb67647, z: 0.002 },
    { rOut: CMB_RADIUS_KM * KM_TO_M, rIn: ICB_RADIUS_KM * KM_TO_M, col: 0xe09519, z: 0.003 },
    { rOut: ICB_RADIUS_KM * KM_TO_M, rIn: 0, col: 0xf0e442, z: 0.004 },
  ];
  for (const l of layerDefs) {
    const geo = l.rIn > 0 ? new THREE.RingGeometry(l.rIn, l.rOut, 48) : new THREE.CircleGeometry(l.rOut, 32);
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: l.col, side: THREE.DoubleSide }));
    mesh.position.z = l.z;
    globeGroup.add(mesh);
  }

  // Kola marker & world-space labels
  const kolaPin = new THREE.Mesh(
    new THREE.CylinderGeometry(0.004, 0.004, 0.032, 8),
    new THREE.MeshBasicMaterial({ color: 0xf8fafc })
  );
  kolaPin.position.set((GLOBE_R + 0.01) * Math.sin(0.48), (GLOBE_R + 0.01) * Math.cos(0.48), 0.012);
  kolaPin.rotation.z = -0.48;
  globeGroup.add(kolaPin);

  const lblKola = makeWorldLabel(THREE, "Kola 12.26 km (0.19%)", "#F8FAFC", 0.25);
  lblKola.position.set(0.20, GLOBE_R + 0.055, 0.018);
  const lblOuter = makeWorldLabel(THREE, "OUTER CORE (LIQUID)", "#E69F00", 0.23);
  lblOuter.position.set(0, -0.09, 0.016);
  const lblInner = makeWorldLabel(THREE, "INNER CORE (SOLID)", "#F0E442", 0.20);
  lblInner.position.set(0, 0.0, 0.018);
  globeGroup.add(lblKola, lblOuter, lblInner);

  // Merged ray fan group (at most 4 draw calls)
  const rayGroup = new THREE.Group();
  globeGroup.add(rayGroup);

  // Instanced wavefront dots (1 draw call for up to 120 dots!)
  const wfDots = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.007, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0xf0e442 }),
    120
  );
  wfDots.count = 0;
  globeGroup.add(wfDots);

  // Station pins A (sphere), B (box), C (cone)
  const stationPins = [
    new THREE.Mesh(new THREE.SphereGeometry(0.011, 10, 8), new THREE.MeshBasicMaterial({ color: OKABE_ITO_HEX.skyBlue })),
    new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.018, 0.018), new THREE.MeshBasicMaterial({ color: OKABE_ITO_HEX.orange })),
    new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.024, 3), new THREE.MeshBasicMaterial({ color: OKABE_ITO_HEX.bluishGreen })),
  ];
  stationPins.forEach((p) => globeGroup.add(p));

  // Place the 3 world-space CanvasTexture HUD boards within 1.4 m comfortable viewing zone
  if (hud.consoleBoard.mesh) {
    hud.consoleBoard.mesh.position.set(-0.78, 0.34, 0.02);
    hud.consoleBoard.mesh.rotation.set(-0.14, 0.32, 0);
    hud.consoleBoard.mesh.scale.setScalar(0.84);
    tableGroup.add(hud.consoleBoard.mesh);
  }
  if (hud.seismogramBoard.mesh) {
    hud.seismogramBoard.mesh.position.set(-0.58, 0.96, -0.62);
    hud.seismogramBoard.mesh.rotation.set(0, 0.16, 0);
    hud.seismogramBoard.mesh.scale.setScalar(0.92);
    tableGroup.add(hud.seismogramBoard.mesh);
  }
  if (hud.telemetryBoard.mesh) {
    hud.telemetryBoard.mesh.position.set(0.58, 0.96, -0.62);
    hud.telemetryBoard.mesh.rotation.set(0, -0.16, 0);
    hud.telemetryBoard.mesh.scale.setScalar(0.92);
    tableGroup.add(hud.telemetryBoard.mesh);
  }

  let activeRays = [];
  let lastRayKey = "";
  const tmpMat = new THREE.Matrix4();
  const tmpPos = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const tmpScale = new THREE.Vector3(1, 1, 1);

  function rebuildRays(state) {
    const key = [state.depthKm, state.waveDisplay, state.showPkikp].join("|");
    if (key === lastRayKey) return;
    lastRayKey = key;

    while (rayGroup.children.length) {
      const c = rayGroup.children.pop();
      if (c.geometry) c.geometry.dispose();
      if (c.material) c.material.dispose();
    }
    activeRays = [];

    const model = computeSeismicModel(state.depthKm);
    const buildMerged = (rays, colorHex, sideSign, zOff) => {
      if (!rays || !rays.length) return;
      const verts = [];
      for (const ray of rays) {
        if (!ray.polyline || ray.polyline.length < 2) continue;
        activeRays.push({ pts: ray.polyline, sideSign, zOff: zOff + 0.004 });
        for (let i = 1; i < ray.polyline.length; i++) {
          const a = ray.polyline[i - 1];
          const b = ray.polyline[i];
          verts.push(
            sideSign * a.r * KM_TO_M * Math.sin(a.theta),
            a.r * KM_TO_M * Math.cos(a.theta),
            zOff,
            sideSign * b.r * KM_TO_M * Math.sin(b.theta),
            b.r * KM_TO_M * Math.cos(b.theta),
            zOff
          );
        }
      }
      if (!verts.length) return;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
      const mat = new THREE.LineBasicMaterial({ color: colorHex });
      rayGroup.add(new THREE.LineSegments(geo, mat));
    };

    const showP = state.waveDisplay === "both" || state.waveDisplay === "P";
    const showS = state.waveDisplay === "both" || state.waveDisplay === "S";
    if (showP) {
      buildMerged(model.visualRays.P, OKABE_ITO_HEX.skyBlue, 1, 0.008);
      buildMerged(model.visualRays.PKP, OKABE_ITO_HEX.bluishGreen, 1, 0.009);
      if (state.showPkikp) buildMerged(model.visualRays.PKIKP, OKABE_ITO_HEX.reddishPurple, 1, 0.010);
    }
    if (showS) {
      buildMerged(model.visualRays.S, OKABE_ITO_HEX.orange, showP ? -1 : 1, 0.008);
    }
  }

  function updateFrame(state) {
    tableGroup.position.y =
      state.heightMode === "standing" ? STANDING_TABLE_HEIGHT_M : SEATED_TABLE_HEIGHT_M;

    if (hud.consoleBoard.mesh) {
      hud.consoleBoard.mesh.visible = state.consoleVisible;
    }

    rebuildRays(state);

    // Update station pins on cutaway rim
    state.stations.forEach((st, idx) => {
      if (!stationPins[idx]) return;
      const th = ((st.deltaDeg || 0) * Math.PI) / 180;
      const side = idx === 2 ? -1 : 1;
      stationPins[idx].position.set(
        side * (GLOBE_R + 0.012) * Math.sin(th),
        (GLOBE_R + 0.012) * Math.cos(th),
        0.012
      );
    });

    // Update InstancedMesh wavefront dots
    let count = 0;
    for (const r of activeRays) {
      if (count >= 120) break;
      const pt = sampleAtTime(r.pts, state.modelTimeSec);
      if (!pt) continue;
      tmpPos.set(
        r.sideSign * pt.r * KM_TO_M * Math.sin(pt.theta),
        pt.r * KM_TO_M * Math.cos(pt.theta),
        r.zOff
      );
      tmpMat.compose(tmpPos, tmpQuat, tmpScale);
      wfDots.setMatrixAt(count++, tmpMat);
    }
    wfDots.count = count;
    wfDots.instanceMatrix.needsUpdate = true;
  }

  return {
    tableGroup,
    globeGroup,
    updateFrame,
  };
}
