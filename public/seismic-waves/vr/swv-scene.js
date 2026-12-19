import { shouldHideVRGuidedDataSpoilers } from "./swv-core.js";
// Stationary Quest 3S 3D Tabletop Earth Cutaway & Mystery Globe Diorama (Round 2).
// <= 45 draw calls, <= 20,000 triangles (well under 80 / 50,000 budget).
// Encodes dashed S-rays and dash-dot PKP/PKIKP directly in merged LineSegments buffers,
// adds hatched & labeled P/S shadow arcs (hidden in Guided Steps 1-2), Crust/Mantle/Station labels,
// and full Mystery Quake 3D globe with shape-coded distance rings.

import {
  EARTH_RADIUS_KM,
  MOHO_RADIUS_KM,
  CMB_RADIUS_KM,
  ICB_RADIUS_KM,
} from "../sw-prem.js";
import { computeSeismicModel } from "../sw-rays.js";
import { latLonToVec3, greatCircleRingPoints } from "../sw-triangulation.js";
import { OKABE_ITO_HEX } from "../../shared/vr-kit/palette.js";
import {
  SEATED_TABLE_HEIGHT_M,
  STANDING_TABLE_HEIGHT_M,
  shouldHideVRShadowSpoilers,
} from "./swv-core.js";

const GLOBE_R = 0.24;
// Globe-local position for the Kola label: left of the VR Console, clear of its "600 km" button and the seismogram board.
const KOLA_LABEL_POS = [-0.80, -0.20, 0.30];
const KM_TO_M = GLOBE_R / EARTH_RADIUS_KM;

function makeWorldLabel(THREE, text, borderHex = "#56B4E9", widthM = 0.26) {
  const c = document.createElement("canvas");
  c.width = 640;
  c.height = 128;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "rgba(17, 24, 39, 0.94)";
  ctx.strokeStyle = borderHex;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.roundRect(6, 6, 628, 116, 22);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#F4EFE6";
  ctx.font = "700 50px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 320, 66, 596);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide });
  return new THREE.Mesh(new THREE.PlaneGeometry(widthM, widthM * (128 / 640)), mat);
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

/**
 * Emit solid, dashed, or dash-dot 3D segment vertices along a polyline directly into verts[].
 * pattern = null (solid), [dash, gap] (dashed), or [dash, gap, dot, gap] (dash-dot).
 */
function appendPatternedSegments(verts, pts3, pattern) {
  if (!pattern) {
    for (let i = 1; i < pts3.length; i++) {
      const a = pts3[i - 1];
      const b = pts3[i];
      verts.push(a[0], a[1], a[2], b[0], b[1], b[2]);
    }
    return;
  }
  let patIdx = 0;
  let patRem = pattern[0];
  let draw = true;
  for (let i = 1; i < pts3.length; i++) {
    let ax = pts3[i - 1][0], ay = pts3[i - 1][1], az = pts3[i - 1][2];
    const bx = pts3[i][0], by = pts3[i][1], bz = pts3[i][2];
    let segLen = Math.hypot(bx - ax, by - ay, bz - az);
    if (segLen < 1e-7) continue;
    const dx = (bx - ax) / segLen, dy = (by - ay) / segLen, dz = (bz - az) / segLen;
    while (segLen > 1e-7) {
      const step = Math.min(segLen, patRem);
      const nx = ax + dx * step, ny = ay + dy * step, nz = az + dz * step;
      if (draw) verts.push(ax, ay, az, nx, ny, nz);
      ax = nx; ay = ny; az = nz;
      segLen -= step;
      patRem -= step;
      if (patRem <= 1e-7) {
        patIdx = (patIdx + 1) % pattern.length;
        patRem = pattern[patIdx];
        draw = patIdx % 2 === 0;
      }
    }
  }
}

export function buildSeismicVRDiorama(THREE, scene, hud) {
  scene.background = new THREE.Color(0x0b1220);

  scene.add(new THREE.HemisphereLight(0xe2e8f0, 0x1e293b, 1.15));
  const dir = new THREE.DirectionalLight(0xffffff, 1.0);
  dir.position.set(2, 4, 3);
  scene.add(dir);

  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(3.2, 32),
    new THREE.MeshStandardMaterial({ color: 0x101929, roughness: 0.92 })
  );
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);

  const tableGroup = new THREE.Group();
  tableGroup.position.set(0, SEATED_TABLE_HEIGHT_M, -0.78);
  scene.add(tableGroup);

  const tabletop = new THREE.Mesh(
    new THREE.CylinderGeometry(0.54, 0.50, 0.04, 32),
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

  const globeGroup = new THREE.Group();
  globeGroup.position.set(0, GLOBE_R + 0.06, 0);
  tableGroup.add(globeGroup);

  // Cutaway subgroup (Guided & Explore)
  const cutawaySub = new THREE.Group();
  globeGroup.add(cutawaySub);

  const rearSphere = new THREE.Mesh(
    new THREE.SphereGeometry(GLOBE_R * 0.996, 32, 24, Math.PI, Math.PI),
    new THREE.MeshStandardMaterial({ color: 0x1d3557, roughness: 0.75 })
  );
  cutawaySub.add(rearSphere);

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
    cutawaySub.add(mesh);
  }

  // Epicenter star marker
  const sourceStar = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.014, 0),
    new THREE.MeshBasicMaterial({ color: 0xf0e442 })
  );
  sourceStar.position.set(0, GLOBE_R, 0.016);
  cutawaySub.add(sourceStar);

  // Kola marker (exact 12.262 km) + ALL 4 layer labels (Crust, Mantle, Outer Core, Inner Core)
  const kolaPin = new THREE.Mesh(
    new THREE.CylinderGeometry(0.004, 0.004, 0.032, 8),
    new THREE.MeshBasicMaterial({ color: 0xf8fafc })
  );
  kolaPin.position.set((GLOBE_R + 0.01) * Math.sin(-0.56), (GLOBE_R + 0.01) * Math.cos(-0.56), 0.012);
  kolaPin.rotation.z = 0.56;
  cutawaySub.add(kolaPin);

  const lblKola = makeWorldLabel(THREE, "Kola: 12.262 km (0.19%)", "#F8FAFC", 0.26);
  lblKola.position.set(KOLA_LABEL_POS[0], KOLA_LABEL_POS[1], KOLA_LABEL_POS[2]);
  const lblKolaNeutral = makeWorldLabel(THREE, "Kola Borehole (?)", "#F8FAFC", 0.24);
  lblKolaNeutral.position.set(KOLA_LABEL_POS[0], KOLA_LABEL_POS[1], KOLA_LABEL_POS[2]);
  lblKolaNeutral.visible = false;
  const lblCrust = makeWorldLabel(THREE, "CRUST", "#94A3B8", 0.14);
  lblCrust.position.set(0.24, GLOBE_R - 0.02, 0.02);
  const lblMantle = makeWorldLabel(THREE, "MANTLE (SOLID)", "#C28554", 0.21);
  lblMantle.position.set(-0.18, 0.08, 0.02);
  const lblOuter = makeWorldLabel(THREE, "OUTER CORE (LIQUID)", "#E69F00", 0.24);
  lblOuter.position.set(0, -0.09, 0.018);
  const lblOuterNeutral = makeWorldLabel(THREE, "OUTER CORE", "#E69F00", 0.22);
  lblOuterNeutral.position.set(0, -0.09, 0.018);
  lblOuterNeutral.visible = false;
  const lblInner = makeWorldLabel(THREE, "INNER CORE (SOLID)", "#F0E442", 0.20);
  lblInner.position.set(0, 0.0, 0.020);
  cutawaySub.add(lblKola, lblKolaNeutral, lblCrust, lblMantle, lblOuter, lblOuterNeutral, lblInner);

  const rayGroup = new THREE.Group();
  const shadowArcGroup = new THREE.Group();
  cutawaySub.add(rayGroup, shadowArcGroup);

  const wfDots = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.007, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0xf0e442 }),
    120
  );
  wfDots.count = 0;
  cutawaySub.add(wfDots);

  // Mystery Quake full 3D globe subgroup
  const mysterySub = new THREE.Group();
  mysterySub.visible = false;
  globeGroup.add(mysterySub);

  const mysterySphere = new THREE.Mesh(
    new THREE.SphereGeometry(GLOBE_R, 32, 24),
    new THREE.MeshStandardMaterial({ color: 0x3b6ea8, emissive: 0x1d3f6b, roughness: 0.6 })
  );
  mysterySub.add(mysterySphere);
  // Merged lat/lon grid lines (1 draw call) so Mystery globe pops cleanly
  const gridVerts = [];
  for (let lat = -60; lat <= 60; lat += 30) {
    for (let lon = -180; lon < 180; lon += 10) {
      const a = latLonToVec3(lat, lon);
      const b = latLonToVec3(lat, lon + 10);
      gridVerts.push(a[0]*(GLOBE_R+0.002), a[1]*(GLOBE_R+0.002), a[2]*(GLOBE_R+0.002), b[0]*(GLOBE_R+0.002), b[1]*(GLOBE_R+0.002), b[2]*(GLOBE_R+0.002));
    }
  }
  for (let lon = -180; lon < 180; lon += 30) {
    for (let lat = -90; lat < 90; lat += 10) {
      const a = latLonToVec3(lat, lon);
      const b = latLonToVec3(lat + 10, lon);
      gridVerts.push(a[0]*(GLOBE_R+0.002), a[1]*(GLOBE_R+0.002), a[2]*(GLOBE_R+0.002), b[0]*(GLOBE_R+0.002), b[1]*(GLOBE_R+0.002), b[2]*(GLOBE_R+0.002));
    }
  }
  const gridGeo = new THREE.BufferGeometry();
  gridGeo.setAttribute("position", new THREE.Float32BufferAttribute(gridVerts, 3));
  mysterySub.add(new THREE.LineSegments(gridGeo, new THREE.LineBasicMaterial({ color: 0xa8cdf2, transparent: true, opacity: 0.7 })));

  const mysteryRingGroup = new THREE.Group();
  mysterySub.add(mysteryRingGroup);

  const guessPin = new THREE.Mesh(
    new THREE.SphereGeometry(0.020, 12, 10),
    new THREE.MeshBasicMaterial({ color: 0xf0e442 })
  );
  guessPin.visible = false;
  mysterySub.add(guessPin);

  const truePin = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.024, 0),
    new THREE.MeshBasicMaterial({ color: 0x56b4e9 })
  );
  truePin.visible = false;
  mysterySub.add(truePin);

  // Station pins A (sphere), B (box), C (cone) + crisp labels A, B, C
  const stationPins = [
    new THREE.Mesh(new THREE.SphereGeometry(0.011, 10, 8), new THREE.MeshBasicMaterial({ color: OKABE_ITO_HEX.skyBlue })),
    new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.018, 0.018), new THREE.MeshBasicMaterial({ color: OKABE_ITO_HEX.orange })),
    new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.024, 3), new THREE.MeshBasicMaterial({ color: OKABE_ITO_HEX.bluishGreen })),
  ];
  const stationLabels = [
    makeWorldLabel(THREE, "Stn A", "#56B4E9", 0.20),
    makeWorldLabel(THREE, "Stn B", "#E69F00", 0.20),
    makeWorldLabel(THREE, "Stn C", "#009E73", 0.20),
  ];
  stationPins.forEach((p, idx) => {
    p.userData.stationIdx = idx;
    globeGroup.add(p, stationLabels[idx]);
  });

  // World-space CanvasTexture HUD boards cleanly framed with zero overlap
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
  let lastMysteryKey = "";
  const tmpMat = new THREE.Matrix4();
  const tmpPos = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const tmpScale = new THREE.Vector3(1, 1, 1);

  function rebuildRaysAndShadows(state) {
    const hideSpoilers = shouldHideVRShadowSpoilers(state);
    const key = [state.depthKm, state.waveDisplay, state.showPkikp, hideSpoilers].join("|");
    if (key === lastRayKey) return;
    lastRayKey = key;

    while (rayGroup.children.length) {
      const c = rayGroup.children.pop();
      if (c.geometry) c.geometry.dispose();
      if (c.material) c.material.dispose();
    }
    while (shadowArcGroup.children.length) {
      const c = shadowArcGroup.children.pop();
      if (c.geometry) c.geometry.dispose();
      if (c.material) c.material.dispose();
    }
    activeRays = [];

    const model = computeSeismicModel(state.depthKm);
    sourceStar.position.set(0, model.rSource * KM_TO_M, 0.016);

    const buildMerged = (rays, colorHex, sideSign, zOff, dashPattern) => {
      if (!rays || !rays.length) return;
      const verts = [];
      for (const ray of rays) {
        if (!ray.polyline || ray.polyline.length < 2) continue;
        activeRays.push({ pts: ray.polyline, sideSign, zOff: zOff + 0.004 });
        const pts3 = ray.polyline.map((pt) => [
          sideSign * pt.r * KM_TO_M * Math.sin(pt.theta),
          pt.r * KM_TO_M * Math.cos(pt.theta),
          zOff,
        ]);
        appendPatternedSegments(verts, pts3, dashPattern);
      }
      if (!verts.length) return;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
      rayGroup.add(new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: colorHex })));
    };

    const showP = state.waveDisplay === "both" || state.waveDisplay === "P";
    const showS = state.waveDisplay === "both" || state.waveDisplay === "S";
    if (showP) {
      // P solid, PKP dash-dot, PKIKP double-dash
      buildMerged(model.visualRays.P, OKABE_ITO_HEX.skyBlue, 1, 0.008, null);
      buildMerged(model.visualRays.PKP, OKABE_ITO_HEX.bluishGreen, 1, 0.009, [0.018, 0.009, 0.005, 0.009]);
      if (state.showPkikp) {
        buildMerged(model.visualRays.PKIKP, OKABE_ITO_HEX.reddishPurple, 1, 0.010, [0.012, 0.008]);
      }
    }
    if (showS) {
      // S clearly dashed!
      buildMerged(model.visualRays.S, OKABE_ITO_HEX.orange, showP ? -1 : 1, 0.008, [0.016, 0.012]);
    }

    // Hatched & labeled P and S shadow arcs (hidden during Guided Steps 1-2!)
    if (!hideSpoilers) {
      const e = model.shadowEdges;
      const addShadowArc = (d0, d1, sideSign, colorHex, hexStr, labelTxt) => {
        const verts = [];
        const rArc = GLOBE_R + 0.018;
        const steps = 28;
        for (let i = 1; i <= steps; i++) {
          const t0 = ((d0 + ((d1 - d0) * (i - 1)) / steps) * Math.PI) / 180;
          const t1 = ((d0 + ((d1 - d0) * i) / steps) * Math.PI) / 180;
          verts.push(
            sideSign * rArc * Math.sin(t0), rArc * Math.cos(t0), 0.012,
            sideSign * rArc * Math.sin(t1), rArc * Math.cos(t1), 0.012
          );
        }
        // Hatch ticks
        for (let d = d0 + 5; d < d1; d += 8) {
          const th = (d * Math.PI) / 180;
          verts.push(
            sideSign * (rArc - 0.008) * Math.sin(th), (rArc - 0.008) * Math.cos(th), 0.012,
            sideSign * (rArc + 0.012) * Math.sin(th), (rArc + 0.012) * Math.cos(th), 0.012
          );
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
        shadowArcGroup.add(new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: colorHex })));

        const mid = (((d0 + d1) * 0.5) * Math.PI) / 180;
        const lbl = makeWorldLabel(THREE, labelTxt, hexStr, 0.22);
        lbl.position.set(sideSign * (GLOBE_R + 0.085) * Math.sin(mid), (GLOBE_R + 0.085) * Math.cos(mid), 0.02);
        shadowArcGroup.add(lbl);
      };

      if (showP) {
        addShadowArc(
          e.pShadowStartDeg,
          e.pkpCausticDeg,
          1,
          OKABE_ITO_HEX.skyBlue,
          "#56B4E9",
          "P SHADOW (" + e.pShadowStartDeg.toFixed(0) + "-" + e.pkpCausticDeg.toFixed(0) + " deg)"
        );
      }
      if (showS) {
        addShadowArc(
          e.sShadowStartDeg,
          180,
          -1,
          OKABE_ITO_HEX.orange,
          "#E69F00",
          "S SHADOW (>" + e.sShadowStartDeg.toFixed(0) + " deg)"
        );
      }
    }
  }

  function rebuildMysteryRings(state) {
    const ringSig = state.stations.map((s) => (s.ringVisible && Number.isFinite(s.ringDeltaDeg) ? s.ringDeltaDeg.toFixed(1) : "x")).join(",");
    const key = [state.mode, state.mysterySeed, state.mysteryRingCount, ringSig].join("|");
    if (key === lastMysteryKey) return;
    lastMysteryKey = key;

    while (mysteryRingGroup.children.length) {
      const c = mysteryRingGroup.children.pop();
      if (c.geometry) c.geometry.dispose();
      if (c.material) {
        if (c.material.map) c.material.map.dispose();
        c.material.dispose();
      }
    }
    if (state.mode !== "mystery") return;

    const ringCols = [OKABE_ITO_HEX.skyBlue, OKABE_ITO_HEX.orange, OKABE_ITO_HEX.bluishGreen];
    const ringHexStr = ["#56B4E9", "#E69F00", "#009E73"];
    const patterns = [null, [0.022, 0.014], [0.008, 0.012]];
    const tickGeos = [
      new THREE.SphereGeometry(0.0085, 8, 6),
      new THREE.BoxGeometry(0.014, 0.014, 0.014),
      new THREE.ConeGeometry(0.0095, 0.019, 3),
    ];
    const dummy = new THREE.Object3D();
    // Obstacles for tag placement: station labels (offset outward like the scene positions them)
    const tagObstacles = state.stations.map((st) => {
      const v = latLonToVec3(st.lat, st.lon);
      return [v[0] * (GLOBE_R + 0.055), v[1] * (GLOBE_R + 0.055)];
    });
    state.stations.forEach((st, idx) => {
      if (!st.ringVisible || !Number.isFinite(st.ringDeltaDeg)) return;
      const pts3 = greatCircleRingPoints(st, st.ringDeltaDeg, 72).map((p) => [
        p[0] * (GLOBE_R + 0.006),
        p[1] * (GLOBE_R + 0.006),
        p[2] * (GLOBE_R + 0.006),
      ]);
      const verts = [];
      appendPatternedSegments(verts, pts3, patterns[idx]);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
      mysteryRingGroup.add(new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: ringCols[idx] })));
      // Shape-redundant tick marks (1 InstancedMesh per ring -> stays well under 80 draw calls)
      const tickStep = 6;
      const tickCount = Math.floor(pts3.length / tickStep);
      const ticks = new THREE.InstancedMesh(tickGeos[idx], new THREE.MeshBasicMaterial({ color: ringCols[idx] }), tickCount);
      for (let ti = 0; ti < tickCount; ti++) {
        const pt = pts3[ti * tickStep];
        dummy.position.set(pt[0], pt[1], pt[2]);
        dummy.updateMatrix();
        ticks.setMatrixAt(ti, dummy.matrix);
      }
      ticks.instanceMatrix.needsUpdate = true;
      mysteryRingGroup.add(ticks);
      // Ring X (N deg) tag: placed on the front-facing arc at the candidate farthest (screen x/y)
      // from every station label and every previously placed ring tag, so no tag hides behind "Stn C".
      let best = null;
      let bestScore = -Infinity;
      for (let pi = 0; pi < pts3.length; pi++) {
        const q = pts3[pi];
        if (q[2] < 0.02) continue; // back side of the globe
        const tx = q[0] * 1.2;
        const ty = q[1] * 1.2;
        let dMin = Infinity;
        for (const o of tagObstacles) dMin = Math.min(dMin, Math.hypot(tx - o[0], ty - o[1]));
        // prefer upper half slightly so tags stay off the table, but never at the cost of overlap
        const score = dMin + (ty > 0 ? 0.01 : 0);
        if (score > bestScore) {
          bestScore = score;
          best = [tx, ty, q[2] * 1.2 + 0.02];
        }
      }
      if (!best) best = [pts3[0][0] * 1.2, pts3[0][1] * 1.2, 0.05];
      tagObstacles.push(best);
      const tag = makeWorldLabel(THREE, "Ring " + st.id + " (" + st.ringDeltaDeg.toFixed(0) + " deg)", ringHexStr[idx], 0.24);
      // Always float the tag in front of the globe surface so it is never swallowed by the sphere
      tag.position.set(best[0], best[1], Math.max(best[2], GLOBE_R + 0.05));
      tag.renderOrder = 5;
      if (tag.material) tag.material.depthTest = false;
      mysteryRingGroup.add(tag);
    });
  }

  function updateFrame(state) {
    tableGroup.position.y =
      state.heightMode === "standing" ? STANDING_TABLE_HEIGHT_M : SEATED_TABLE_HEIGHT_M;
    if (hud.consoleBoard.mesh) hud.consoleBoard.mesh.visible = state.consoleVisible;

    const isMystery = state.mode === "mystery";
    cutawaySub.visible = !isMystery;
    mysterySub.visible = isMystery;

    if (!isMystery) {
      const hideSpoilers = shouldHideVRShadowSpoilers(state);
      const hideData = shouldHideVRGuidedDataSpoilers(state);
      const hideKola = state.mode === "guided" && state.guidedStep === 0 && !state.stepRevealed && !state.kolaPulsed;
      lblKola.visible = !hideKola;
      lblKolaNeutral.visible = hideKola;
      lblOuter.visible = !hideSpoilers;
      lblOuterNeutral.visible = hideSpoilers;
      rayGroup.visible = !(hideData && state.modelTimeSec <= 0);
      wfDots.visible = !(hideData && state.modelTimeSec <= 0);
      rebuildRaysAndShadows(state);
      state.stations.forEach((st, idx) => {
        if (!stationPins[idx]) return;
        const th = ((st.deltaDeg || 0) * Math.PI) / 180;
        const side = idx === 2 ? -1 : 1;
        stationPins[idx].position.set(
          side * (GLOBE_R + 0.012) * Math.sin(th),
          (GLOBE_R + 0.012) * Math.cos(th),
          0.014
        );
        stationLabels[idx].position.set(
          side * (GLOBE_R + 0.065) * Math.sin(th),
          (GLOBE_R + 0.065) * Math.cos(th),
          0.020
        );
      });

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
    } else {
      rebuildMysteryRings(state);
      state.stations.forEach((st, idx) => {
        const v = latLonToVec3(st.lat, st.lon);
        stationPins[idx].position.set(v[0] * (GLOBE_R + 0.01), v[1] * (GLOBE_R + 0.01), v[2] * (GLOBE_R + 0.01));
        stationLabels[idx].position.set(v[0] * (GLOBE_R + 0.055), v[1] * (GLOBE_R + 0.055), v[2] * (GLOBE_R + 0.055));
      });
      if (state.guess) {
        const v = latLonToVec3(state.guess.lat, state.guess.lon);
        guessPin.position.set(v[0] * (GLOBE_R + 0.012), v[1] * (GLOBE_R + 0.012), v[2] * (GLOBE_R + 0.012));
        guessPin.visible = true;
      } else {
        guessPin.visible = false;
      }
      if (state.mysteryResult && state.mystery) {
        const v = latLonToVec3(state.mystery.epicenter.lat, state.mystery.epicenter.lon);
        truePin.position.set(v[0] * (GLOBE_R + 0.014), v[1] * (GLOBE_R + 0.014), v[2] * (GLOBE_R + 0.014));
        truePin.visible = true;
      } else {
        truePin.visible = false;
      }
    }
  }

  return {
    tableGroup,
    globeGroup,
    mysterySphere,
    stationPins,
    updateFrame,
  };
}
