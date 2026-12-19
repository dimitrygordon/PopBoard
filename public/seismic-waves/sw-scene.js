// Desktop 3D Earth Cutaway Scene (Three.js r170, vendored).
// Renders Earth cutaway (Crust, Mantle, Outer Core, Inner Core), PREM ray fan polylines,
// animated wavefronts, Kola 12.262 km borehole, draggable stations & epicenter in Explore,
// anti-spoiler gating for Guided Steps 1-2, and colorblind-safe shape-ticked Mystery rings.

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

export const COLORS = Object.freeze({
  p: 0x56b4e9,
  s: 0xe69f00,
  pkp: 0x009e73,
  pkikp: 0xcc79a7,
  refl: 0x94a3b8,
  crust: 0x94a3b8,
  mantle: 0xb87647,
  outerCore: 0xd98a1e,
  innerCore: 0xf0e442,
  epicenter: 0xf0e442,
  ringA: 0x56b4e9,
  ringB: 0xe69f00,
  ringC: 0x009e73,
});

function makeSpriteLabel(text, bg = "rgba(15,23,42,0.90)", fg = "#F8FAFC", border = "#64748B", scale = 0.50) {
  const canvas = document.createElement("canvas");
  canvas.width = 440;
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
  ctx.font = "700 31px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, canvas.width / 2, canvas.height / 2 + 1, canvas.width - 28);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(scale * 2.25, scale * 0.49, 1);
  sprite.renderOrder = 20;
  return { sprite, canvas, tex };
}

function rayPointToCutawayVec(rKm, thetaRad, sideSign = 1, zOffset = 0.025) {
  const rad = rKm * KM_TO_UNIT;
  return new THREE.Vector3(sideSign * rad * Math.sin(thetaRad), rad * Math.cos(thetaRad), zOffset);
}

function samplePolylineAtTime(pts, tSec) {
  if (!pts || !pts.length || tSec <= pts[0].t) return null;
  if (tSec >= pts[pts.length - 1].t) return null;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    if (tSec >= a.t && tSec <= b.t) {
      const span = b.t - a.t;
      const f = span > 1e-9 ? (tSec - a.t) / span : 0;
      return { r: a.r + f * (b.r - a.r), theta: a.theta + f * (b.theta - a.theta), t: tSec };
    }
  }
  return null;
}

export class DesktopSeismicScene {
  constructor(
    container,
    { onGlobeClick = null, onLayerClick = null, onStationDrag = null, onEpicenterDrag = null } = {}
  ) {
    this.container = container;
    this.onGlobeClick = onGlobeClick;
    this.onLayerClick = onLayerClick;
    this.onStationDrag = onStationDrag;
    this.onEpicenterDrag = onEpicenterDrag;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0b1220);

    const w = Math.max(280, container.clientWidth || 720);
    const h = Math.max(240, container.clientHeight || 460);
    this.camera = new THREE.PerspectiveCamera(36, w / h, 0.1, 40);
    this.camera.position.set(0, 0.0, 7.35);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);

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

    this.viewMode = "cutaway";
    this.rotY = 0.45; // Neutral orientation for Mystery Quake (never faces hidden epicenter!)
    this.rotX = 0.25;
    this.dragging = false;
    this.dragMoved = false;
    this.dragStationIdx = -1;
    this.dragEpicenter = false;
    this.allowDragInCutaway = false;
    this.hideShadowSpoilers = false;
    this.lastPtr = { x: 0, y: 0 };
    this.raycaster = new THREE.Raycaster();
    this.activeRays = [];
    this.stationPinMeshes = [];

    this._buildCutawayEarth();
    this._buildMysteryGlobe();
    this._bindPointer();
    this._bindResize();
  }

  _buildCutawayEarth() {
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
      const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: l.color, side: THREE.DoubleSide }));
      mesh.position.z = l.z;
      mesh.userData.layerId = l.id;
      this.cutawayGroup.add(mesh);
      this.layerMeshes.push(mesh);

      const ring = new THREE.Mesh(
        new THREE.RingGeometry(l.rOut - 0.012, l.rOut + 0.004, 96),
        new THREE.MeshBasicMaterial({ color: 0x0f172a, side: THREE.DoubleSide })
      );
      ring.position.z = l.z + 0.002;
      this.cutawayGroup.add(ring);
    }

    // Epicenter marker (draggable in Explore)
    this.epicenterMarker = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.095, 0),
      new THREE.MeshBasicMaterial({ color: 0xf0e442 })
    );
    this.epicenterMarker.position.set(0, GLOBE_R, 0.07);
    this.epicenterMarker.userData.isEpicenter = true;
    this.cutawayGroup.add(this.epicenterMarker);

    // Kola Superdeep Borehole pin at ~36 deg left of north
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

    // Explicit CRUST leader line + label on upper-left rim (clear of Kola & Mantle)
    const crustAngle = -1.06;
    const crustLeader = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(GLOBE_R * Math.sin(crustAngle), GLOBE_R * Math.cos(crustAngle), 0.07),
        new THREE.Vector3((GLOBE_R + 0.34) * Math.sin(crustAngle), (GLOBE_R + 0.34) * Math.cos(crustAngle), 0.07),
      ]),
      new THREE.LineBasicMaterial({ color: 0xcbd5e1 })
    );
    this.labelGroup.add(crustLeader);

    this.lblCrust = makeSpriteLabel("CRUST (0-24.4 km)", "rgba(15,23,42,0.90)", "#E2E8F0", "#94A3B8", 0.40);
    this.lblCrust.sprite.position.set(-2.22, 1.18, 0.09);

    const lblMantle = makeSpriteLabel("MANTLE (SOLID)", "rgba(15,23,42,0.84)", "#F8FAFC", "#C28554", 0.46);
    this.lblMantleRevealed = lblMantle.sprite;
    this.lblMantleNeutral = makeSpriteLabel("MANTLE", "rgba(15,23,42,0.84)", "#F8FAFC", "#C28554", 0.46).sprite;
    this.lblMantleNeutral.visible = false;
    this.labelGroup.add(this.lblMantleNeutral);
    lblMantle.sprite.position.set(-1.38, 0.46, 0.08);
    this.lblMantleNeutral.position.copy(lblMantle.sprite.position);
    const lblOuter = makeSpriteLabel("OUTER CORE (LIQUID)", "rgba(15,23,42,0.88)", "#FDE68A", "#E69F00", 0.48);
    lblOuter.sprite.position.set(0, -0.74, 0.08);
    this.lblOuterRevealed = lblOuter.sprite;
    this.lblOuterNeutral = makeSpriteLabel("OUTER CORE", "rgba(15,23,42,0.88)", "#FDE68A", "#E69F00", 0.48).sprite;
    this.lblOuterNeutral.position.set(0, -0.74, 0.08);
    this.lblOuterNeutral.visible = false;
    this.labelGroup.add(this.lblOuterNeutral);
    const lblInner = makeSpriteLabel("INNER CORE (SOLID)", "rgba(15,23,42,0.92)", "#FEF08A", "#F0E442", 0.44);
    this.lblInnerRevealed = lblInner.sprite;
    this.lblInnerNeutral = makeSpriteLabel("INNER CORE", "rgba(15,23,42,0.92)", "#FEF08A", "#F0E442", 0.44).sprite;
    this.lblInnerNeutral.visible = false;
    this.labelGroup.add(this.lblInnerNeutral);
    lblInner.sprite.position.set(0, 0.0, 0.09);
    this.lblInnerNeutral.position.copy(lblInner.sprite.position);
    // Exact 12.262 km Kola label
    this.lblKola = makeSpriteLabel("Kola: 12.262 km (0.19%)", "rgba(15,23,42,0.92)", "#F8FAFC", "#E2E8F0", 0.44);
    this.lblKola.sprite.position.set(-1.68, 1.76, 0.09);
    this.lblKolaNeutral = makeSpriteLabel("Kola Borehole (?)", "rgba(15,23,42,0.92)", "#F8FAFC", "#E2E8F0", 0.44).sprite;
    this.lblKolaNeutral.position.set(-1.68, 1.76, 0.09);
    this.lblKolaNeutral.visible = false;
    this.labelGroup.add(this.lblKolaNeutral);
    this.lblSStop = makeSpriteLabel("LIQUID: S-WAVES STOP", "rgba(124,45,18,0.92)", "#FEF3C7", "#E69F00", 0.48);
    this.lblSStop.sprite.position.set(-1.34, -0.92, 0.11);
    this.lblSStop.sprite.visible = false;

    this.labelGroup.add(
      this.lblCrust.sprite,
      lblMantle.sprite,
      lblOuter.sprite,
      lblInner.sprite,
      this.lblKola.sprite,
      this.lblSStop.sprite
    );
  }

  _buildMysteryGlobe() {
    this.mysterySphere = new THREE.Mesh(
      new THREE.SphereGeometry(GLOBE_R, 48, 36),
      new THREE.MeshStandardMaterial({ color: 0x35639a, emissive: 0x1a3a63, roughness: 0.6, metalness: 0.05 })
    );
    this.globeGroup.add(this.mysterySphere);

    const gridMat = new THREE.LineBasicMaterial({ color: 0x6ea0d6, transparent: true, opacity: 0.55 });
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

  /** Pick a front-facing ring point whose tag stays clear of station labels and other ring tags. */
  pickRingTagPoint(ringPts, obstacles) {
    let best = ringPts[Math.floor(ringPts.length * 0.25)];
    let bestScore = -Infinity;
    for (const q of ringPts) {
      if (q.z < 0.05) continue;
      const tx = q.x * 1.07;
      const ty = q.y * 1.07;
      let dMin = Infinity;
      for (const o of obstacles) dMin = Math.min(dMin, Math.hypot(tx - o[0], ty - o[1]));
      if (dMin > bestScore) {
        bestScore = dMin;
        best = q;
      }
    }
    obstacles.push([best.x * 1.07, best.y * 1.07, best.z * 1.07]);
    return best;
  }

  setViewMode(mode, { allowDragInCutaway = false, hideShadowSpoilers = false, hideKolaAnswer = false, hideStaticRays = false } = {}) {
    this.viewMode = mode === "mystery" ? "globe" : "cutaway";
    this.allowDragInCutaway = allowDragInCutaway;
    this.hideShadowSpoilers = hideShadowSpoilers;
    const isGlobe = this.viewMode === "globe";
    this.cutawayGroup.visible = !isGlobe;
    this.rayGroup.visible = !isGlobe && !hideStaticRays;
    this.wavefrontGroup.visible = !isGlobe && !hideStaticRays;
    this.shadowArcGroup.visible = !isGlobe && !hideShadowSpoilers;
    this.labelGroup.visible = !isGlobe;
    this.globeGroup.visible = isGlobe;
    this.ringGroup.visible = isGlobe;
    if (this.lblOuterRevealed && this.lblOuterNeutral) {
      this.lblOuterRevealed.visible = !hideShadowSpoilers;
      this.lblOuterNeutral.visible = !!hideShadowSpoilers;
    }
    if (this.lblMantleRevealed && this.lblInnerRevealed) {
      this.lblMantleRevealed.visible = !hideShadowSpoilers;
      this.lblMantleNeutral.visible = !!hideShadowSpoilers;
      this.lblInnerRevealed.visible = !hideShadowSpoilers;
      this.lblInnerNeutral.visible = !!hideShadowSpoilers;
    }
    if (this.lblKola && this.lblKolaNeutral) {
      this.lblKola.sprite.visible = !hideKolaAnswer;
      this.lblKolaNeutral.visible = !!hideKolaAnswer;
    }
    const w = Math.max(260, this.container.clientWidth || 640);
    const h = Math.max(220, this.container.clientHeight || 400);
    if (isGlobe) {
      this.camera.position.z = w < 460 ? 9.8 : 8.2;
      this.root.rotation.set(this.rotX, this.rotY, 0);
    } else {
      this.camera.position.z = w < 460 ? 9.1 : h < 440 ? 7.7 : 7.35;
      this.root.rotation.set(0, 0, 0);
    }
    this.camera.updateProjectionMatrix();
  }

  resetNeutralGlobeView() {
    this.rotY = 0.45;
    this.rotX = 0.25;
    if (this.viewMode === "globe") {
      this.root.rotation.set(this.rotX, this.rotY, 0);
    }
  }

  updateRays(model, { waveDisplay = "both", showPkikp = false, showReflections = false, hideShadowSpoilers = false } = {}) {
    this.hideShadowSpoilers = hideShadowSpoilers;
    while (this.rayGroup.children.length) {
      const c = this.rayGroup.children.pop();
      if (c.geometry) c.geometry.dispose();
      if (c.material) c.material.dispose();
    }
    this.activeRays = [];

    this.epicenterMarker.position.set(0, model.rSource * KM_TO_UNIT, 0.07);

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
    this.shadowArcGroup.visible = this.viewMode === "cutaway" && !hideShadowSpoilers;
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
      this.shadowArcGroup.add(
        new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color }))
      );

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
        const lbl = makeSpriteLabel(
          labelText,
          "rgba(15,23,42,0.92)",
          "#F8FAFC",
          "#" + color.toString(16).padStart(6, "0"),
          0.44
        );
        lbl.sprite.position.set(
          sideSign * (GLOBE_R + 0.38) * Math.sin(midRad),
          (GLOBE_R + 0.38) * Math.cos(midRad),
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

    if (this.lblSStop) {
      this.lblSStop.sprite.visible =
        !this.hideShadowSpoilers && modelTimeSec >= 380 && modelTimeSec <= 1650;
    }

    if (modelTimeSec <= 0 || !this.activeRays.length) return;

    const dotGeo = new THREE.SphereGeometry(0.042, 10, 8);
    const mats = {};
    for (const r of this.activeRays) {
      const pt = samplePolylineAtTime(r.pts, modelTimeSec);
      if (!pt) continue;
      if (!mats[r.color]) mats[r.color] = new THREE.MeshBasicMaterial({ color: r.color });
      const mesh = new THREE.Mesh(dotGeo, mats[r.color]);
      mesh.position.copy(rayPointToCutawayVec(pt.r, pt.theta, r.sideSign, r.zOff));
      this.wavefrontGroup.add(mesh);
    }
  }

  updateStationsAndRings(stations, guess = null, revealTrue = null) {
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
    this.stationPinMeshes = [];

    const ringColors = [COLORS.ringA, COLORS.ringB, COLORS.ringC];
    const isGlobe = this.viewMode === "globe";
    const isNarrow = (this.container.clientWidth || 640) < 460;

    // Obstacles for ring-tag placement: station labels plus tags already placed
    const tagObstacles = isGlobe
      ? stations.map((st) => {
          const v = latLonToVec3(st.lat, st.lon);
          return [v[0] * (GLOBE_R + 0.24), v[1] * (GLOBE_R + 0.24), v[2] * (GLOBE_R + 0.24)];
        })
      : [];
    stations.forEach((st, idx) => {
      const col = ringColors[idx % 3];
      const geo =
        idx === 0
          ? new THREE.SphereGeometry(0.068, 14, 10)
          : idx === 1
            ? new THREE.BoxGeometry(0.115, 0.115, 0.115)
            : new THREE.ConeGeometry(0.078, 0.15, 3);
      const pin = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: col }));
      pin.userData.stationIdx = idx;
      this.stationPinMeshes.push(pin);

      if (isGlobe) {
        const v = latLonToVec3(st.lat, st.lon);
        pin.position.set(v[0] * (GLOBE_R + 0.04), v[1] * (GLOBE_R + 0.04), v[2] * (GLOBE_R + 0.04));
        this.stationGroup.add(pin);

        const lbl = makeSpriteLabel(
          "Station " + st.id,
          "rgba(15,23,42,0.92)",
          "#F8FAFC",
          "#" + col.toString(16).padStart(6, "0"),
          0.34
        );
        lbl.sprite.position.set(v[0] * (GLOBE_R + 0.24), v[1] * (GLOBE_R + 0.24), v[2] * (GLOBE_R + 0.24));
        this.stationGroup.add(lbl.sprite);

        // Only draw a station's ring if the student has picked/unlocked it (st.ringDeltaDeg > 0)
        if (st.ringVisible && Number.isFinite(st.ringDeltaDeg) && st.ringDeltaDeg > 0) {
          const ringPts = greatCircleRingPoints(st, st.ringDeltaDeg, 84).map(
            (p) => new THREE.Vector3(p[0] * (GLOBE_R + 0.02), p[1] * (GLOBE_R + 0.02), p[2] * (GLOBE_R + 0.02))
          );
          // Colorblind-safe dash redundancy: A solid, B dashed, C dotted
          const ringMat =
            idx === 0
              ? new THREE.LineBasicMaterial({ color: col })
              : idx === 1
                ? new THREE.LineDashedMaterial({ color: col, dashSize: 0.11, gapSize: 0.06 })
                : new THREE.LineDashedMaterial({ color: col, dashSize: 0.04, gapSize: 0.05 });
          const ringLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints(ringPts), ringMat);
          if (idx > 0) ringLine.computeLineDistances();
          this.ringGroup.add(ringLine);

          // Shape tick glyphs along the ring (A=circles, B=squares, C=triangles) + letter tag
          const tickGeo =
            idx === 0
              ? new THREE.SphereGeometry(0.032, 8, 6)
              : idx === 1
                ? new THREE.BoxGeometry(0.055, 0.055, 0.055)
                : new THREE.ConeGeometry(0.042, 0.08, 3);
          const tickMat = new THREE.MeshBasicMaterial({ color: col });
          for (let k = 0; k < ringPts.length - 1; k += 7) {
            const m = new THREE.Mesh(tickGeo, tickMat);
            m.position.copy(ringPts[k]);
            this.ringGroup.add(m);
          }
          const tagPt = this.pickRingTagPoint(ringPts, tagObstacles);
          const ringTag = makeSpriteLabel(
            "Ring " + st.id + " (" + st.ringDeltaDeg.toFixed(0) + " deg)",
            "rgba(15,23,42,0.92)",
            "#F8FAFC",
            "#" + col.toString(16).padStart(6, "0"),
            0.28
          );
          ringTag.sprite.position.copy(tagPt).multiplyScalar(1.07);
          this.ringGroup.add(ringTag.sprite);
        }
      } else {
        const th = ((st.deltaDeg || 0) * Math.PI) / 180;
        const side = idx === 2 ? -1 : 1;
        pin.position.set(side * (GLOBE_R + 0.04) * Math.sin(th), (GLOBE_R + 0.04) * Math.cos(th), 0.07);
        this.stationGroup.add(pin);

        const lblScale = isNarrow ? 0.27 : 0.34;
        const lbl = makeSpriteLabel(
          st.id + " (" + Math.round(st.deltaDeg || 0) + " deg)",
          "rgba(15,23,42,0.92)",
          "#F8FAFC",
          "#" + col.toString(16).padStart(6, "0"),
          lblScale
        );
        const radOff = isNarrow ? 0.18 : idx === 2 ? 0.22 : 0.30;
        const yBias = idx === 2 ? 0.12 : 0;
        // Clamp X on narrow viewports so Station B never clips the right edge
        let lx = side * (GLOBE_R + radOff) * Math.sin(th);
        const ly = (GLOBE_R + radOff) * Math.cos(th) + yBias;
        if (isNarrow) lx = Math.max(-2.15, Math.min(2.15, lx));
        lbl.sprite.position.set(lx, ly, 0.09);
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
    this.kolaPin.material.color.setHex(0xf0e442);
    setTimeout(() => this.kolaPin.material.color.setHex(0xf8fafc), 2400);
  }

  _pointerToNdc(e) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    return new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1
    );
  }

  _bindPointer() {
    const dom = this.renderer.domElement;
    dom.addEventListener("pointerdown", (e) => {
      this.dragging = true;
      this.dragMoved = false;
      this.dragStationIdx = -1;
      this.dragEpicenter = false;
      this.lastPtr = { x: e.clientX, y: e.clientY };

      if (this.viewMode === "cutaway" && this.allowDragInCutaway) {
        this.raycaster.setFromCamera(this._pointerToNdc(e), this.camera);
        const stHits = this.raycaster.intersectObjects(this.stationPinMeshes, false);
        if (stHits.length) {
          this.dragStationIdx = stHits[0].object.userData.stationIdx;
          return;
        }
        const epiHits = this.raycaster.intersectObject(this.epicenterMarker, false);
        if (epiHits.length) {
          this.dragEpicenter = true;
        }
      }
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
      } else if (this.dragStationIdx >= 0 && this.onStationDrag) {
        // Project pointer onto z=0 plane and compute angular distance from north (+Y)
        this.raycaster.setFromCamera(this._pointerToNdc(e), this.camera);
        const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
        const hit = new THREE.Vector3();
        if (this.raycaster.ray.intersectPlane(plane, hit)) {
          const deg = Math.max(5, Math.min(175, (Math.atan2(Math.abs(hit.x), hit.y) * 180) / Math.PI));
          this.onStationDrag(this.dragStationIdx, deg);
        }
      } else if (this.dragEpicenter && this.onEpicenterDrag) {
        this.onEpicenterDrag(dx * 0.35, -dy * 0.35);
      }
    });

    window.addEventListener("pointerup", (e) => {
      if (!this.dragging) return;
      const wasPinDrag = this.dragStationIdx >= 0 || this.dragEpicenter;
      this.dragging = false;
      this.dragStationIdx = -1;
      this.dragEpicenter = false;
      if (this.dragMoved || wasPinDrag) return;

      const rect = dom.getBoundingClientRect();
      if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) return;
      this.raycaster.setFromCamera(this._pointerToNdc(e), this.camera);

      if (this.viewMode === "globe" && this.onGlobeClick) {
        const hits = this.raycaster.intersectObject(this.mysterySphere, false);
        if (hits.length) {
          const localPt = this.root.worldToLocal(hits[0].point.clone());
          this.onGlobeClick(vec3ToLatLon([localPt.x, localPt.y, localPt.z]));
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
      this.camera.position.z = w < 460 ? 9.1 : h < 440 ? 7.7 : 7.35;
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
