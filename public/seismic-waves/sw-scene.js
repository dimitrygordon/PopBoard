// Desktop 3D Earth Cutaway Scene (Three.js r170, vendored).
// Renders a quarter-wedge Earth cutaway showing Crust, Mantle (SOLID), Outer Core (LIQUID),
// Inner Core (SOLID), PREM ray fan polylines, animated P/S/PKP/PKIKP wavefronts,
// shadow-zone arcs, Kola borehole + drill demo, station markers A/B/C, and great-circle rings.

import * as THREE from "/vendor/three/three.module.min.js";
import {
  EARTH_RADIUS_KM,
  MOHO_RADIUS_KM,
  CMB_RADIUS_KM,
  ICB_RADIUS_KM,
} from "./sw-prem.js";
import { latLonToVec3, greatCircleRingPoints, vec3ToLatLon } from "./sw-triangulation.js";

const GLOBE_R = 2.0;
const KM_TO_UNIT = GLOBE_R / EARTH_RADIUS_KM;

// Okabe-Ito colorblind-safe palette
export const COLORS = Object.freeze({
  p: 0x56b4e9,
  s: 0xe69f00,
  pkp: 0x009e73,
  pkikp: 0xcc79a7,
  refl: 0x94a3b8,
  crust: 0x64748b,
  mantle: 0xb87647,
  outerCore: 0xd98a1e,
  innerCore: 0xf0e442,
  epicenter: 0xf0e442,
  ringA: 0x56b4e9,
  ringB: 0xe69f00,
  ringC: 0x009e73,
});

function makeSpriteLabel(text, bg = "rgba(15,23,42,0.88)", fg = "#F8FAFC", border = "#64748B", scale = 0.65) {
  const canvas = document.createElement("canvas");
  canvas.width = 384;
  canvas.height = 96;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = bg;
  ctx.strokeStyle = border;
  ctx.lineWidth = 4;
  const r = 18;
  ctx.beginPath();
  ctx.moveTo(r, 6);
  ctx.lineTo(canvas.width - r, 6);
  ctx.quadraticCurveTo(canvas.width - 6, 6, canvas.width - 6, r);
  ctx.lineTo(canvas.width - 6, canvas.height - r);
  ctx.quadraticCurveTo(canvas.width - 6, canvas.height - 6, canvas.width - r, canvas.height - 6);
  ctx.lineTo(r, canvas.height - 6);
  ctx.quadraticCurveTo(6, canvas.height - 6, 6, canvas.height - r);
  ctx.lineTo(6, r);
  ctx.quadraticCurveTo(6, 6, r, 6);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = fg;
  ctx.font = "700 32px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, canvas.width / 2, canvas.height / 2 + 1);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(scale * 2.1, scale * 0.52, 1);
  sprite.renderOrder = 20;
  return { sprite, canvas, tex };
}

/** Convert (r_km, theta_rad) in cutaway XY plane (epicenter at +Y = north pole of cross-section) to Vector3. */
function rayPointToCutawayVec(rKm, thetaRad, sideSign = 1, zOffset = 0.025) {
  const rad = rKm * KM_TO_UNIT;
  const x = sideSign * rad * Math.sin(thetaRad);
  const y = rad * Math.cos(thetaRad);
  return new THREE.Vector3(x, y, zOffset);
}

/** Interpolate position along a ray polyline at model time tSec. */
function samplePolylineAtTime(pts, tSec) {
  if (!pts || !pts.length) return null;
  if (tSec <= pts[0].t) return pts[0];
  const last = pts[pts.length - 1];
  if (tSec >= last.t) return null; // already arrived at surface
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    if (tSec >= a.t && tSec <= b.t) {
      const span = b.t - a.t;
      const f = span > 1e-9 ? (tSec - a.t) / span : 0;
      return {
        r: a.r + f * (b.r - a.r),
        theta: a.theta + f * (b.theta - a.theta),
        t: tSec,
      };
    }
  }
  return null;
}

export class DesktopSeismicScene {
  constructor(container, { onGlobeClick = null, onLayerClick = null } = {}) {
    this.container = container;
    this.onGlobeClick = onGlobeClick;
    this.onLayerClick = onLayerClick;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0b1220);

    const w = Math.max(300, container.clientWidth || 720);
    const h = Math.max(240, container.clientHeight || 460);
    this.camera = new THREE.PerspectiveCamera(36, w / h, 0.1, 40);
    this.camera.position.set(0, 0.0, 7.35);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);

    // Lighting
    const hemi = new THREE.HemisphereLight(0xe2e8f0, 0x1e293b, 1.15);
    this.scene.add(hemi);
    const dir = new THREE.DirectionalLight(0xffffff, 1.1);
    dir.position.set(4, 5, 6);
    this.scene.add(dir);

    this.root = new THREE.Group();
    this.scene.add(this.root);

    this.cutawayGroup = new THREE.Group();
    this.globeGroup = new THREE.Group();
    this.rayGroup = new THREE.Group();
    this.wavefrontGroup = new THREE.Group();
    this.stationGroup = new THREE.Group();
    this.ringGroup = new THREE.Group();
    this.shadowArcGroup = new THREE.Group();
    this.labelGroup = new THREE.Group();

    this.root.add(
      this.cutawayGroup,
      this.globeGroup,
      this.rayGroup,
      this.wavefrontGroup,
      this.stationGroup,
      this.ringGroup,
      this.shadowArcGroup,
      this.labelGroup
    );

    this.viewMode = "cutaway"; // "cutaway" for Guided/Explore, "globe" for Mystery Quake
    this.rotY = 0;
    this.rotX = 0.08;
    this.dragging = false;
    this.dragMoved = false;
    this.lastPtr = { x: 0, y: 0 };
    this.raycaster = new THREE.Raycaster();
    this.activeRays = [];
    this.drillActive = false;

    this._buildCutawayEarth();
    this._buildMysteryGlobe();
    this._bindPointer();
    this._bindResize();
  }

  _buildCutawayEarth() {
    // 2.5D scientific cutaway disk + rear 3D hemisphere so rays, layers, and labels are razor-sharp
    const rearShell = new THREE.Mesh(
      new THREE.SphereGeometry(GLOBE_R * 0.996, 48, 32, Math.PI, Math.PI),
      new THREE.MeshStandardMaterial({ color: 0x1d3557, roughness: 0.78, metalness: 0.08 })
    );
    this.cutawayGroup.add(rearShell);

    const layers = [
      { id: "crust", rOut: GLOBE_R, rIn: MOHO_RADIUS_KM * KM_TO_UNIT, color: 0x94a3b8, z: 0.002 },
      { id: "mantle", rOut: MOHO_RADIUS_KM * KM_TO_UNIT, rIn: CMB_RADIUS_KM * KM_TO_UNIT, color: 0xb67647, z: 0.004 },
      { id: "outer_core", rOut: CMB_RADIUS_KM * KM_TO_UNIT, rIn: ICB_RADIUS_KM * KM_TO_UNIT, color: 0xe09519, z: 0.006 },
      { id: "inner_core", rOut: ICB_RADIUS_KM * KM_TO_UNIT, rIn: 0, color: 0xf0e442, z: 0.008 },
    ];

    this.layerMeshes = [];
    for (const l of layers) {
      const geo =
        l.rIn > 0
          ? new THREE.RingGeometry(l.rIn, l.rOut, 96)
          : new THREE.CircleGeometry(l.rOut, 64);
      const mat = new THREE.MeshBasicMaterial({ color: l.color, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.z = l.z;
      mesh.userData.layerId = l.id;
      this.cutawayGroup.add(mesh);
      this.layerMeshes.push(mesh);

      // Crisp boundary ring
      const ringGeo = new THREE.RingGeometry(l.rOut - 0.012, l.rOut + 0.004, 96);
      const ringMat = new THREE.MeshBasicMaterial({ color: 0x0f172a, side: THREE.DoubleSide });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.z = l.z + 0.002;
      this.cutawayGroup.add(ring);
    }

    // Epicenter star marker (at top of cutaway)
    this.epicenterMarker = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.085, 0),
      new THREE.MeshBasicMaterial({ color: 0xf0e442 })
    );
    this.epicenterMarker.position.set(0, GLOBE_R, 0.06);
    this.cutawayGroup.add(this.epicenterMarker);

    // Kola Superdeep Borehole pin at ~36 deg left of north (cleanly separated from Station A on right)
    const kolaAngle = -0.62;
    this.kolaPin = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.018, 0.14, 10),
      new THREE.MeshBasicMaterial({ color: 0xf8fafc })
    );
    this.kolaPin.position.set(
      (GLOBE_R + 0.04) * Math.sin(kolaAngle),
      (GLOBE_R + 0.04) * Math.cos(kolaAngle),
      0.06
    );
    this.kolaPin.rotation.z = -kolaAngle;
    this.cutawayGroup.add(this.kolaPin);

    // Layer labels (clean, non-overlapping positions)
    const lblMantle = makeSpriteLabel("MANTLE (SOLID)", "rgba(15,23,42,0.82)", "#F8FAFC", "#C28554", 0.50);
    lblMantle.sprite.position.set(-1.38, 0.62, 0.08);
    const lblOuter = makeSpriteLabel("OUTER CORE (LIQUID)", "rgba(15,23,42,0.86)", "#FDE68A", "#E69F00", 0.52);
    lblOuter.sprite.position.set(0, -0.74, 0.08);
    const lblInner = makeSpriteLabel("INNER CORE (SOLID)", "rgba(15,23,42,0.90)", "#FEF08A", "#F0E442", 0.46);
    lblInner.sprite.position.set(0, 0.0, 0.09);
    const lblKola = makeSpriteLabel("Kola: 12.26 km (0.19%)", "rgba(15,23,42,0.90)", "#F8FAFC", "#E2E8F0", 0.46);
    lblKola.sprite.position.set(-1.68, 1.72, 0.09);
    this.lblSStop = makeSpriteLabel("LIQUID: S-WAVES STOP", "rgba(124,45,18,0.92)", "#FEF3C7", "#E69F00", 0.52);
    this.lblSStop.sprite.position.set(-1.34, -0.92, 0.11);
    this.lblSStop.sprite.visible = false;

    this.labelGroup.add(
      lblMantle.sprite,
      lblOuter.sprite,
      lblInner.sprite,
      lblKola.sprite,
      this.lblSStop.sprite
    );
  }

  _buildMysteryGlobe() {
    // Full 3D globe for Mystery Quake triangulation (shows 3 stations, 1/2/3 distance rings, click-to-guess)
    this.mysterySphere = new THREE.Mesh(
      new THREE.SphereGeometry(GLOBE_R, 48, 36),
      new THREE.MeshStandardMaterial({ color: 0x173052, roughness: 0.72, metalness: 0.08 })
    );
    this.globeGroup.add(this.mysterySphere);

    // Subtle lat/lon graticule lines so students can read global coordinates
    const gridMat = new THREE.LineBasicMaterial({ color: 0x33557a, transparent: true, opacity: 0.45 });
    for (let lat = -60; lat <= 60; lat += 30) {
      const pts = [];
      for (let lon = -180; lon <= 180; lon += 6) {
        const v = latLonToVec3(lat, lon);
        pts.push(new THREE.Vector3(v[0] * (GLOBE_R + 0.005), v[1] * (GLOBE_R + 0.005), v[2] * (GLOBE_R + 0.005)));
      }
      this.globeGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), gridMat));
    }
    for (let lon = -180; lon < 180; lon += 30) {
      const pts = [];
      for (let lat = -90; lat <= 90; lat += 6) {
        const v = latLonToVec3(lat, lon);
        pts.push(new THREE.Vector3(v[0] * (GLOBE_R + 0.005), v[1] * (GLOBE_R + 0.005), v[2] * (GLOBE_R + 0.005)));
      }
      this.globeGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), gridMat));
    }

    this.guessMarker = new THREE.Mesh(
      new THREE.SphereGeometry(0.075, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0xf0e442 })
    );
    this.guessMarker.visible = false;
    this.globeGroup.add(this.guessMarker);

    this.trueRevealMarker = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.095, 0),
      new THREE.MeshBasicMaterial({ color: 0x56b4e9 })
    );
    this.trueRevealMarker.visible = false;
    this.globeGroup.add(this.trueRevealMarker);

    this.globeGroup.visible = false;
  }

  setViewMode(mode) {
    this.viewMode = mode === "mystery" ? "globe" : "cutaway";
    const isGlobe = this.viewMode === "globe";
    this.cutawayGroup.visible = !isGlobe;
    this.rayGroup.visible = !isGlobe;
    this.wavefrontGroup.visible = !isGlobe;
    this.shadowArcGroup.visible = !isGlobe;
    this.labelGroup.visible = !isGlobe;
    this.globeGroup.visible = isGlobe;
    this.ringGroup.visible = isGlobe;
    if (!isGlobe) {
      this.root.rotation.set(0, 0, 0);
    } else {
      this.root.rotation.set(this.rotX, this.rotY, 0);
    }
  }

  focusOnLatLon(lat, lon) {
    // Orient mystery globe so (lat, lon) faces camera (+Z)
    const lonRad = (lon * Math.PI) / 180;
    const latRad = (lat * Math.PI) / 180;
    this.rotY = Math.PI / 2 - lonRad;
    this.rotX = latRad * 0.65;
    if (this.viewMode === "globe") {
      this.root.rotation.set(this.rotX, this.rotY, 0);
    }
  }

  updateRays(model, { waveDisplay = "both", showPkikp = false, showReflections = false } = {}) {
    while (this.rayGroup.children.length) {
      const c = this.rayGroup.children.pop();
      if (c.geometry) c.geometry.dispose();
      if (c.material) c.material.dispose();
    }
    this.activeRays = [];

    // Position focus marker at exact focal depth
    this.epicenterMarker.position.set(0, model.rSource * KM_TO_UNIT, 0.06);

    const addPhaseLines = (rays, color, dashed, sideSign, zOff, phaseName) => {
      if (!rays || !rays.length) return;
      const mat = dashed
        ? new THREE.LineDashedMaterial({ color, dashSize: 0.07, gapSize: 0.045, transparent: true, opacity: 0.88 })
        : new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.88 });
      for (const ray of rays) {
        if (!ray.polyline || ray.polyline.length < 2) continue;
        const pts = ray.polyline.map((pt) => rayPointToCutawayVec(pt.r, pt.theta, sideSign, zOff));
        const geo = new THREE.BufferGeometry().setFromPoints(pts);
        const line = new THREE.Line(geo, mat);
        if (dashed) line.computeLineDistances();
        this.rayGroup.add(line);
        this.activeRays.push({ phase: phaseName, color, sideSign, zOff: zOff + 0.015, pts: ray.polyline });
      }
    };

    const showP = waveDisplay === "both" || waveDisplay === "P";
    const showS = waveDisplay === "both" || waveDisplay === "S";

    // P & PKP on right (+1) and left (-1) when P-only; when Both, P on right (+1) & S on left (-1) for ultra-clean classroom legibility!
    if (showP && showS) {
      addPhaseLines(model.visualRays.P, COLORS.p, false, 1, 0.024, "P");
      addPhaseLines(model.visualRays.PKP, COLORS.pkp, true, 1, 0.026, "PKP");
      if (showPkikp) addPhaseLines(model.visualRays.PKIKP, COLORS.pkikp, true, 1, 0.028, "PKIKP");
      addPhaseLines(model.visualRays.S, COLORS.s, true, -1, 0.024, "S");
      if (showReflections) {
        addPhaseLines(model.visualRays.PcP, COLORS.refl, true, 1, 0.020, "PcP");
        addPhaseLines(model.visualRays.ScS, COLORS.refl, true, -1, 0.020, "ScS");
      }
    } else if (showP) {
      addPhaseLines(model.visualRays.P, COLORS.p, false, 1, 0.024, "P");
      addPhaseLines(model.visualRays.P, COLORS.p, false, -1, 0.024, "P");
      addPhaseLines(model.visualRays.PKP, COLORS.pkp, true, 1, 0.026, "PKP");
      addPhaseLines(model.visualRays.PKP, COLORS.pkp, true, -1, 0.026, "PKP");
      if (showPkikp) {
        addPhaseLines(model.visualRays.PKIKP, COLORS.pkikp, true, 1, 0.028, "PKIKP");
        addPhaseLines(model.visualRays.PKIKP, COLORS.pkikp, true, -1, 0.028, "PKIKP");
      }
    } else if (showS) {
      addPhaseLines(model.visualRays.S, COLORS.s, true, 1, 0.024, "S");
      addPhaseLines(model.visualRays.S, COLORS.s, true, -1, 0.024, "S");
    }

    this._rebuildShadowArcs(model.shadowEdges, showP, showS);
  }

  _rebuildShadowArcs(edges, showP, showS) {
    while (this.shadowArcGroup.children.length) {
      const c = this.shadowArcGroup.children.pop();
      if (c.geometry) c.geometry.dispose();
      if (c.material) c.material.dispose();
    }

    const addRimArc = (startDeg, endDeg, sideSign, color, rOff, labelText) => {
      const pts = [];
      const steps = 36;
      const rArc = GLOBE_R + rOff;
      for (let i = 0; i <= steps; i++) {
        const deg = startDeg + ((endDeg - startDeg) * i) / steps;
        const th = (deg * Math.PI) / 180;
        pts.push(new THREE.Vector3(sideSign * rArc * Math.sin(th), rArc * Math.cos(th), 0.04));
      }
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const mat = new THREE.LineBasicMaterial({ color, linewidth: 2 });
      this.shadowArcGroup.add(new THREE.Line(geo, mat));

      // Hatch ticks along the shadow arc for colorblind-safe pattern redundancy
      const tickPts = [];
      for (let d = startDeg + 4; d < endDeg; d += 6) {
        const th = (d * Math.PI) / 180;
        tickPts.push(
          new THREE.Vector3(sideSign * (rArc - 0.04) * Math.sin(th), (rArc - 0.04) * Math.cos(th), 0.04),
          new THREE.Vector3(sideSign * (rArc + 0.06) * Math.sin(th), (rArc + 0.06) * Math.cos(th), 0.04)
        );
      }
      if (tickPts.length) {
        this.shadowArcGroup.add(
          new THREE.LineSegments(
            new THREE.BufferGeometry().setFromPoints(tickPts),
            new THREE.LineBasicMaterial({ color })
          )
        );
      }

      if (labelText) {
        const midRad = (((startDeg + endDeg) * 0.5) * Math.PI) / 180;
        const lbl = makeSpriteLabel(labelText, "rgba(15,23,42,0.92)", "#F8FAFC", "#" + color.toString(16).padStart(6, "0"), 0.48);
        lbl.sprite.position.set(
          sideSign * (GLOBE_R + 0.42) * Math.sin(midRad),
          (GLOBE_R + 0.42) * Math.cos(midRad),
          0.09
        );
        this.shadowArcGroup.add(lbl.sprite);
      }
    };

    if (showP) {
      addRimArc(
        edges.pShadowStartDeg,
        edges.pkpCausticDeg,
        1,
        COLORS.p,
        0.09,
        "P SHADOW (" + edges.pShadowStartDeg.toFixed(0) + "-" + edges.pkpCausticDeg.toFixed(0) + " deg)"
      );
    }
    if (showS) {
      addRimArc(
        edges.sShadowStartDeg,
        180,
        -1,
        COLORS.s,
        0.09,
        "S SHADOW (>" + edges.sShadowStartDeg.toFixed(0) + " deg)"
      );
    }
  }

  updateWavefronts(modelTimeSec) {
    while (this.wavefrontGroup.children.length) {
      const c = this.wavefrontGroup.children.pop();
      if (c.geometry) c.geometry.dispose();
      if (c.material) c.material.dispose();
    }

    // Show "LIQUID: S-WAVES STOP" badge once S waves reach CMB (~420 s to 1600 s)
    if (this.lblSStop) {
      this.lblSStop.sprite.visible = modelTimeSec >= 380 && modelTimeSec <= 1650;
    }

    if (modelTimeSec <= 0 || !this.activeRays.length) return;

    const dotGeo = new THREE.SphereGeometry(0.042, 10, 8);
    const mats = {};
    for (const r of this.activeRays) {
      const pt = samplePolylineAtTime(r.pts, modelTimeSec);
      if (!pt) continue;
      if (!mats[r.color]) {
        mats[r.color] = new THREE.MeshBasicMaterial({ color: r.color });
      }
      const mesh = new THREE.Mesh(dotGeo, mats[r.color]);
      mesh.position.copy(rayPointToCutawayVec(pt.r, pt.theta, r.sideSign, r.zOff));
      this.wavefrontGroup.add(mesh);
    }
  }

  updateStationsAndRings(stations, ringCount = 3, guess = null, revealTrue = null) {
    while (this.stationGroup.children.length) {
      const c = this.stationGroup.children.pop();
      if (c.geometry) c.geometry.dispose();
      if (c.material) c.material.dispose();
    }
    while (this.ringGroup.children.length) {
      const c = this.ringGroup.children.pop();
      if (c.geometry) c.geometry.dispose();
      if (c.material) c.material.dispose();
    }

    const ringColors = [COLORS.ringA, COLORS.ringB, COLORS.ringC];
    const isGlobe = this.viewMode === "globe";

    stations.forEach((st, idx) => {
      const col = ringColors[idx % 3];
      // Distinct marker shape per station (A=sphere/circle, B=box/square, C=cone/triangle)
      const geo =
        idx === 0
          ? new THREE.SphereGeometry(0.062, 14, 10)
          : idx === 1
            ? new THREE.BoxGeometry(0.105, 0.105, 0.105)
            : new THREE.ConeGeometry(0.072, 0.14, 3);
      const pin = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: col }));

      if (isGlobe) {
        const v = latLonToVec3(st.lat, st.lon);
        pin.position.set(v[0] * (GLOBE_R + 0.04), v[1] * (GLOBE_R + 0.04), v[2] * (GLOBE_R + 0.04));
        this.stationGroup.add(pin);

        const lbl = makeSpriteLabel("Station " + st.id, "rgba(15,23,42,0.92)", "#F8FAFC", "#" + col.toString(16).padStart(6, "0"), 0.36);
        lbl.sprite.position.set(v[0] * (GLOBE_R + 0.24), v[1] * (GLOBE_R + 0.24), v[2] * (GLOBE_R + 0.24));
        this.stationGroup.add(lbl.sprite);

        // Draw great-circle distance ring if idx < ringCount and deltaDeg is known
        if (idx < ringCount && Number.isFinite(st.deltaDeg)) {
          const pts = greatCircleRingPoints(st, st.deltaDeg, 84).map(
            (p) => new THREE.Vector3(p[0] * (GLOBE_R + 0.02), p[1] * (GLOBE_R + 0.02), p[2] * (GLOBE_R + 0.02))
          );
          const ringLine = new THREE.Line(
            new THREE.BufferGeometry().setFromPoints(pts),
            new THREE.LineBasicMaterial({ color: col })
          );
          this.ringGroup.add(ringLine);
        }
      } else {
        // Place station pin on cutaway rim at its angular distance deltaDeg
        const th = ((st.deltaDeg || 0) * Math.PI) / 180;
        const side = idx === 2 ? -1 : 1;
        pin.position.set(side * (GLOBE_R + 0.04) * Math.sin(th), (GLOBE_R + 0.04) * Math.cos(th), 0.07);
        this.stationGroup.add(pin);

        const lbl = makeSpriteLabel(
          st.id + " (" + Math.round(st.deltaDeg || 0) + " deg)",
          "rgba(15,23,42,0.90)",
          "#F8FAFC",
          "#" + col.toString(16).padStart(6, "0"),
          0.36
        );
        const radOff = idx === 2 ? 0.22 : 0.32;
        const yBias = idx === 2 ? 0.14 : 0;
        lbl.sprite.position.set(side * (GLOBE_R + radOff) * Math.sin(th), (GLOBE_R + radOff) * Math.cos(th) + yBias, 0.09);
        this.stationGroup.add(lbl.sprite);
      }
    });

    if (isGlobe) {
      if (guess) {
        const v = latLonToVec3(guess.lat, guess.lon);
        this.guessMarker.position.set(v[0] * (GLOBE_R + 0.05), v[1] * (GLOBE_R + 0.05), v[2] * (GLOBE_R + 0.05));
        this.guessMarker.visible = true;
      } else {
        this.guessMarker.visible = false;
      }
      if (revealTrue) {
        const v = latLonToVec3(revealTrue.lat, revealTrue.lon);
        this.trueRevealMarker.position.set(v[0] * (GLOBE_R + 0.06), v[1] * (GLOBE_R + 0.06), v[2] * (GLOBE_R + 0.06));
        this.trueRevealMarker.visible = true;
      } else {
        this.trueRevealMarker.visible = false;
      }
    }
  }

  pulseKolaDrill() {
    this.drillActive = true;
    this.kolaPin.material.color.setHex(0xf0e442);
    setTimeout(() => {
      this.drillActive = false;
      this.kolaPin.material.color.setHex(0xf8fafc);
    }, 2400);
  }

  _bindPointer() {
    const dom = this.renderer.domElement;
    dom.addEventListener("pointerdown", (e) => {
      this.dragging = true;
      this.dragMoved = false;
      this.lastPtr = { x: e.clientX, y: e.clientY };
    });
    window.addEventListener("pointermove", (e) => {
      if (!this.dragging) return;
      const dx = e.clientX - this.lastPtr.x;
      const dy = e.clientY - this.lastPtr.y;
      if (Math.hypot(dx, dy) > 4) this.dragMoved = true;
      this.lastPtr = { x: e.clientX, y: e.clientY };
      if (this.viewMode === "globe") {
        this.rotY += dx * 0.008;
        this.rotX = Math.max(-1.2, Math.min(1.2, this.rotX + dy * 0.008));
        this.root.rotation.set(this.rotX, this.rotY, 0);
      }
    });
    window.addEventListener("pointerup", (e) => {
      if (!this.dragging) return;
      this.dragging = false;
      if (this.dragMoved) return;

      const rect = dom.getBoundingClientRect();
      if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) return;
      const ndc = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      );
      this.raycaster.setFromCamera(ndc, this.camera);

      if (this.viewMode === "globe" && this.onGlobeClick) {
        const hits = this.raycaster.intersectObject(this.mysterySphere, false);
        if (hits.length) {
          const localPt = this.root.worldToLocal(hits[0].point.clone());
          const ll = vec3ToLatLon([localPt.x, localPt.y, localPt.z]);
          this.onGlobeClick(ll);
        }
      } else if (this.viewMode === "cutaway" && this.onLayerClick) {
        const hits = this.raycaster.intersectObjects(this.layerMeshes, false);
        if (hits.length && hits[0].object.userData.layerId) {
          this.onLayerClick(hits[0].object.userData.layerId);
        }
      }
    });
  }

  _bindResize() {
    const resize = () => {
      const w = Math.max(260, this.container.clientWidth || 640);
      const h = Math.max(220, this.container.clientHeight || 400);
      this.camera.aspect = w / h;
      // Pull camera slightly back on narrow viewports so full globe + shadow labels fit cleanly
      this.camera.position.z = w < 440 ? 8.3 : h < 440 ? 7.6 : 7.35;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    };
    window.addEventListener("resize", resize);
    resize();
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }
}
