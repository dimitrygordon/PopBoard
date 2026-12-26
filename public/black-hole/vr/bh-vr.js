// Black Hole Explorer Quest 3S WebXR experience & ?xrsim=1 desktop preview.
// Uses vendored Three.js r170 and public/shared/vr-kit/ helpers.

import * as THREE from "../../vendor/three/three.module.min.js";
import {
  createVRSession,
  isWebXRSupported,
  VRInput,
  createVRPanel,
  createVRComfort,
  isReducedMotion,
} from "../../shared/vr-kit/index.js";
import {
  METERS_PER_M,
  DIORAMA_Z,
  BH_VIEWPOINTS,
  BH_PALETTE,
  BH_BUDGET,
  HOVER_CLOCK_LABEL,
  LENSING_DISCLAIMER,
  DISK_DISCLAIMER,
  SCALE_DISCLAIMER,
  LAB_PROMPT_TEXT,
  geometricToMeters,
  clampProbeVisualM,
  rayPath,
  createBhVRState,
} from "./bh-vr-model.js";


// Exit controls use the shared destructive tokens in idle and hover: fill #2A1B18, 3 px #D55E00 border, #F4EFE6 text.
const EXIT_STYLE = Object.freeze({ fill: "#2A1B18", border: "#D55E00", text: "#F4EFE6" });

function styleExitOverlayButton(btn) {
  if (!btn) return;
  const apply = () => {
    btn.style.background = EXIT_STYLE.fill;
    btn.style.border = "3px solid " + EXIT_STYLE.border;
    btn.style.color = EXIT_STYLE.text;
  };
  apply();
  for (const ev of ["mouseenter", "mouseleave", "focus", "blur", "pointerdown", "pointerup"]) btn.addEventListener(ev, apply);
}

const MODE_TITLES = {
  horizon: "Event Horizon",
  lensing: "Lensing",
  disk: "Disk",
  orbits: "Orbits",
  time: "Time Dilation",
  tides: "Tides",
  sandbox: "Sandbox",
};

function modeTitle(mode) {
  return MODE_TITLES[mode] || String(mode);
}

function paintExitPanelButton(panel, id) {
  if (!panel || !panel.canvas || !panel.getLayout) return;
  const b = panel.getLayout().buttons.find((x) => x.id === id);
  if (!b) return;
  const ctx = panel.canvas.getContext("2d");
  const r = Math.min(22, b.width / 2, b.height / 2);
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(b.x + r, b.y);
  ctx.arcTo(b.x + b.width, b.y, b.x + b.width, b.y + b.height, r);
  ctx.arcTo(b.x + b.width, b.y + b.height, b.x, b.y + b.height, r);
  ctx.arcTo(b.x, b.y + b.height, b.x, b.y, r);
  ctx.arcTo(b.x, b.y, b.x + b.width, b.y, r);
  ctx.closePath();
  ctx.fillStyle = EXIT_STYLE.fill;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = EXIT_STYLE.border;
  ctx.stroke();
  ctx.fillStyle = EXIT_STYLE.text;
  ctx.font = "700 56px Inter, system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(b.label, b.x + b.width / 2, b.y + b.height / 2, b.width - 24);
  ctx.restore();
  const map = panel.mesh && panel.mesh.material && panel.mesh.material.map;
  if (map) map.needsUpdate = true;
}

function parseCalmFlag() {
  const params = new URLSearchParams(window.location.search);
  return params.get("calm") === "1" || isReducedMotion(window);
}

function isSimFlag() {
  const params = new URLSearchParams(window.location.search);
  return params.get("xrsim") === "1";
}

function fmtMass(n) {
  if (!Number.isFinite(n)) return "none";
  const abs = Math.abs(n);
  if (abs >= 1e5) return n.toExponential(2).replace(/e\+?/, " x 10^") + " solar masses";
  return n.toLocaleString("en-US", { maximumFractionDigits: 2 }) + " solar masses";
}

function fmtTides(n) {
  if (!Number.isFinite(n)) return "none";
  const abs = Math.abs(n);
  if (abs >= 1e5 || (abs > 0 && abs < 1e-2)) return n.toExponential(2) + " g";
  if (abs >= 1000) return (Math.round(n / 100) * 100).toLocaleString("en-US") + " g";
  return n.toFixed(2) + " g";
}

function fmtCompact(n) {
  if (!Number.isFinite(n)) return "none";
  const abs = Math.abs(n);
  if (abs === 0) return "0";
  if (abs >= 1e5 || abs < 1e-2) return n.toExponential(2);
  return n.toFixed(2);
}

function createOverlayContainer() {
  const overlay = document.createElement("div");
  overlay.id = "bhVrOverlay";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-label", "Black Hole Explorer VR View");
  Object.assign(overlay.style, {
    position: "fixed",
    inset: "0",
    zIndex: "9999",
    background: "#0B1018",
    display: "none",
    flexDirection: "column",
  });

  const bar = document.createElement("div");
  Object.assign(bar.style, {
    position: "absolute",
    top: "12px",
    left: "12px",
    right: "12px",
    zIndex: "10",
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "12px",
    pointerEvents: "none",
  });

  const badge = document.createElement("div");
  badge.textContent = "Black Hole Explorer";
  Object.assign(badge.style, {
    background: "rgba(11,18,32,0.92)",
    color: "#F3EAD6",
    border: "1px solid #56B4E9",
    borderRadius: "8px",
    padding: "8px 12px",
    font: "600 13px/1.3 system-ui, sans-serif",
    pointerEvents: "auto",
  });

  const exitBtn = document.createElement("button");
  exitBtn.type = "button";
  exitBtn.id = "bhVrExitBtn";
  exitBtn.textContent = "Exit VR Preview";
  Object.assign(exitBtn.style, {
    background: "#2A1B18",
    color: "#F4EFE6",
    border: "3px solid #D55E00",
    borderRadius: "8px",
    padding: "8px 14px",
    font: "700 16px/1.2 system-ui, sans-serif",
    minHeight: "44px",
    cursor: "pointer",
    pointerEvents: "auto",
  });

  bar.appendChild(badge);
  bar.appendChild(exitBtn);
  overlay.appendChild(bar);
  document.body.appendChild(overlay);
  return { overlay, exitBtn, badge };
}

export function initBhVR() {
  const enterBtn = document.getElementById("vrEnterBtn");
  const model = createBhVRState({ search: window.location.search, calm: parseCalmFlag() });
  const { overlay, exitBtn } = createOverlayContainer();
  styleExitOverlayButton(exitBtn);
  function setOverlayVisible(show) {
    overlay.style.display = show ? "flex" : "none";
    for (const child of document.body.children) {
      if (child === overlay) continue;
      if (show) {
        if (child.dataset.bhPrevVis === undefined) child.dataset.bhPrevVis = child.style.visibility || "";
        child.style.visibility = "hidden";
      } else if (child.dataset.bhPrevVis !== undefined) {
        child.style.visibility = child.dataset.bhPrevVis;
        delete child.dataset.bhPrevVis;
      }
    }
  }

  let renderer = null;
  let scene = null;
  let camera = null;
  let rig = null;
  let holeGroup = null;
  let horizonMesh = null;
  let horizonRing = null;
  let photonRing = null;
  let iscoRing = null;
  let shadowRing = null;
  let diskMesh = null;
  let lensedArcMesh = null;
  let probeMesh = null;
  let raysGroup = null;
  let consolePanel = null;
  let telemetryPanel = null;
  let comfort = null;
  let vrInput = null;
  let vrSession = null;
  let previewActive = false;
  let lastTs = 0;
  let hudAccum = 0;
  let xrSupported = false;

  function buildAccretionDisk() {
    const innerR = geometricToMeters(6);
    const outerR = geometricToMeters(20);
    const geo = new THREE.RingGeometry(innerR, outerR, 64, 1);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uInner: { value: innerR },
        uOuter: { value: outerR },
        uTime: { value: 0 },
      },
      vertexShader: [
        "varying vec3 vPos;",
        "void main() {",
        "  vPos = position;",
        "  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);",
        "}",
      ].join("\n"),
      fragmentShader: [
        "uniform float uInner;",
        "uniform float uOuter;",
        "uniform float uTime;",
        "varying vec3 vPos;",
        "void main() {",
        "  float r = length(vPos.xz);",
        "  float t = clamp((r - uInner) / max(0.001, uOuter - uInner), 0.0, 1.0);",
        "  float ang = atan(vPos.z, vPos.x);",
        "  float streak = 0.82 + 0.18 * sin(ang * 6.0 - uTime * 1.4 + r * 28.0);",
        "  vec3 cHot = vec3(1.0, 0.95, 0.84);",
        "  vec3 cMid = vec3(0.90, 0.72, 0.30);",
        "  vec3 cOut = vec3(0.90, 0.62, 0.0);",
        "  vec3 col = t < 0.35 ? mix(cHot, cMid, t / 0.35) : mix(cMid, cOut, (t - 0.35) / 0.65);",
        "  float alpha = (1.0 - smoothstep(0.75, 1.0, t)) * (0.35 + 0.65 * (1.0 - t)) * streak;",
        "  gl_FragColor = vec4(col, alpha);",
        "}",
      ].join("\n"),
    });
    return new THREE.Mesh(geo, mat);
  }

  function buildTracedRays() {
    const group = new THREE.Group();
    const impacts = [5.3, 6.2, 8.0, 10.5, 13.5];
    const mat = new THREE.MeshBasicMaterial({ color: 0x7ce8e0 });
    for (const b of impacts) {
      const traced = rayPath(b, 16);
      const pts = traced && Array.isArray(traced.points) ? traced.points : [];
      if (pts.length < 2) continue;
      const vecs = pts.map((p) => new THREE.Vector3(p.x * METERS_PER_M, p.y * METERS_PER_M, 0));
      const curve = new THREE.CatmullRomCurve3(vecs);
      const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 36, 0.0022, 6, false), mat);
      group.add(tube);
    }
    return group;
  }


  // ?xrsim=1 uses the window aspect. A tall portrait preview (1832x1920) clips the side panels.
  // Pull the preview camera back along its view direction until both panels are inside 0.96 of the frame,
  // as Vectors does in frameXrsimPreview(). Preview only: headset placement is unchanged.
  let previewBasePos = null;
  let previewBaseQuat = null;
  const previewCorner = new THREE.Vector3();
  const previewDir = new THREE.Vector3();
  const previewWorld = new THREE.Vector3();

  function previewPanelFits(mesh, margin = 0.96) {
    mesh.updateWorldMatrix(true, false);
    camera.updateWorldMatrix(true, false);
    const pos = mesh.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      previewCorner.fromBufferAttribute(pos, i);
      mesh.localToWorld(previewCorner);
      previewCorner.project(camera);
      if (previewCorner.z > 1 || Math.abs(previewCorner.x) > margin || Math.abs(previewCorner.y) > margin) return false;
    }
    return true;
  }

  function previewPanelsFit() {
    return previewPanelFits(consolePanel.mesh) && previewPanelFits(telemetryPanel.mesh);
  }

  function setPreviewDolly(dist) {
    camera.position.copy(previewBasePos);
    camera.quaternion.copy(previewBaseQuat);
    camera.updateWorldMatrix(true, false);
    camera.getWorldDirection(previewDir);
    camera.getWorldPosition(previewWorld);
    previewWorld.addScaledVector(previewDir, -dist);
    if (camera.parent) camera.parent.worldToLocal(previewWorld);
    camera.position.copy(previewWorld);
    camera.updateWorldMatrix(true, false);
  }

  function frameXrsimPreview() {
    if (!isSimFlag() || !camera || !consolePanel || !telemetryPanel) return;
    if (renderer && renderer.xr && renderer.xr.isPresenting) return;
    if (!previewBasePos) {
      previewBasePos = camera.position.clone();
      previewBaseQuat = camera.quaternion.clone();
    }
    setPreviewDolly(0);
    if (previewPanelsFit()) return;
    let lo = 0;
    let hi = 0.5;
    while (hi < 12) {
      setPreviewDolly(hi);
      if (previewPanelsFit()) break;
      hi *= 1.6;
    }
    for (let i = 0; i < 16; i++) {
      const mid = (lo + hi) / 2;
      setPreviewDolly(mid);
      if (previewPanelsFit()) hi = mid;
      else lo = mid;
    }
    setPreviewDolly(hi);
  }

  function buildScene() {
    if (renderer) return;
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = false;
    renderer.xr.enabled = true;
    overlay.appendChild(renderer.domElement);

    scene = new THREE.Scene();
    scene.background = new THREE.Color(BH_PALETTE.voidHex);

    camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.05, 50);
    camera.position.set(0, 1.38, 0.78);
    camera.lookAt(0, model.getDioramaCenterY(), DIORAMA_Z);


    rig = new THREE.Group();
    rig.add(camera);
    scene.add(rig);

    comfort = createVRComfort({
      rig,
      viewpoints: BH_VIEWPOINTS,
      onSnapTurn: () => {},
    });

    scene.add(new THREE.HemisphereLight(0x88b4e6, 0x0b1220, 0.8));
    const key = new THREE.DirectionalLight(0xfff3d6, 1.0);
    key.position.set(1.5, 2.2, 1.5);
    scene.add(key);

    holeGroup = new THREE.Group();
    holeGroup.position.set(0, model.getDioramaCenterY(), DIORAMA_Z);
    scene.add(holeGroup);

    // Pitch-black event horizon sphere
    horizonMesh = new THREE.Mesh(
      new THREE.SphereGeometry(1, 28, 20),
      new THREE.MeshBasicMaterial({ color: BH_PALETTE.horizonHex })
    );
    holeGroup.add(horizonMesh);

    // Overlay rings: horizon ivory, photon cyan, ISCO gold, shadow purple (observer plane)
    horizonRing = new THREE.Mesh(
      new THREE.TorusGeometry(1, 0.012, 8, 48),
      new THREE.MeshBasicMaterial({ color: 0xf3ead6 })
    );
    horizonRing.rotation.x = Math.PI / 2;
    holeGroup.add(horizonRing);

    photonRing = new THREE.Mesh(
      new THREE.TorusGeometry(1, 0.01, 8, 56),
      new THREE.MeshBasicMaterial({ color: 0x56b4e9 })
    );
    photonRing.rotation.x = Math.PI / 2;
    holeGroup.add(photonRing);

    iscoRing = new THREE.Mesh(
      new THREE.TorusGeometry(1, 0.008, 8, 64),
      new THREE.MeshBasicMaterial({ color: 0xe6b84c })
    );
    iscoRing.rotation.x = Math.PI / 2;
    holeGroup.add(iscoRing);

    shadowRing = new THREE.Mesh(
      new THREE.TorusGeometry(1, 0.006, 8, 64),
      new THREE.MeshBasicMaterial({ color: 0xcc79a7 })
    );
    holeGroup.add(shadowRing);

    // Accretion disk (procedural shader) + lensed illustration arc
    diskMesh = buildAccretionDisk();
    holeGroup.add(diskMesh);

    lensedArcMesh = new THREE.Mesh(
      new THREE.TorusGeometry(geometricToMeters(5.5), 0.008, 10, 48, Math.PI),
      new THREE.MeshBasicMaterial({ color: 0xe6b84c, transparent: true, opacity: 0.75 })
    );
    holeGroup.add(lensedArcMesh);

    // Traced Schwarzschild ray paths for Lensing mode
    raysGroup = buildTracedRays();
    holeGroup.add(raysGroup);

    // Ivory probe sphere
    probeMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.018, 16, 12),
      new THREE.MeshStandardMaterial({ color: 0xf3ead6, emissive: 0x3b3528, roughness: 0.3 })
    );
    holeGroup.add(probeMesh);

    // World-space Console HUD
    consolePanel = createVRPanel({
      THREE,
      title: "Black Hole Explorer",
      width: 1280,
      height: 1240,
      worldWidth: 1.08,
      worldHeight: 0.72,
      readouts: [],
      buttons: [
        { id: "m_stellar", label: "10 solar masses" },
        { id: "m_sgra", label: "Sgr A*" },
        { id: "m_m87", label: "M87*" },
        { id: "r_in", label: "Probe -" },
        { id: "r_out", label: "Probe +" },
        { id: "spin_up", label: "Spin +" },
        { id: "mode_next", label: "Next Mode" },
        { id: "clocks", label: "Clocks" },
        { id: "view", label: "Viewpoint" },
        { id: "height", label: model.state.standing ? "Standing" : "Seated" },
      ],
    });
    consolePanel.mesh.position.set(0.86, model.getDioramaCenterY() + 0.08, -0.92);
    consolePanel.mesh.rotation.y = -0.28;
    scene.add(consolePanel.mesh);

    // Telemetry Board
    telemetryPanel = createVRPanel({
      THREE,
      title: "Relativity Readouts",
      width: 1280,
      height: 980,
      worldWidth: 1.08,
      worldHeight: 0.58,
      readouts: [],
      buttons: [
        { id: "got_it", label: "Got It" },
        { id: "getting_there", label: "Getting There" },
        { id: "got_stuck", label: "Got Stuck" },
        { id: "exit_vr", label: "Exit VR" },
      ],
    });
    telemetryPanel.mesh.position.set(-0.86, model.getDioramaCenterY() + 0.10, -0.92);
    telemetryPanel.mesh.rotation.y = 0.28;
    scene.add(telemetryPanel.mesh);

    vrSession = createVRSession({
      renderer,
      onBuildRig: () => {
        vrInput = new VRInput(THREE, renderer, rig, {
          onThumbstick: (handIndex, axes) => {
            if (handIndex === 1) {
              comfort.processThumbstick(axes.x);
              if (Math.abs(axes.y) > 0.6) {
                model.stepActiveSlider(axes.y < 0 ? 1 : -1);
                syncVisuals();
                refreshPanels();
              }
            } else if (Math.abs(axes.x) > 0.5 && !model.state.playing) {
              model.state.probePhase += axes.x * 0.08;
              updateProbePosition();
            }
          },
          onSelectStart: (_handIndex, ray) => {
            const hits = vrInput.hitTest(ray, [consolePanel.mesh, telemetryPanel.mesh]);
            if (hits.length && hits[0].uv) {
              const target = hits[0].object === consolePanel.mesh ? consolePanel : telemetryPanel;
              const btn = target.hitTestUV(hits[0].uv.x, hits[0].uv.y);
              if (btn) handlePanelButton(btn.id);
            }
          },
          onSecondaryPress: (handIndex) => {
            if (handIndex === 1) {
              model.state.consoleVisible = !model.state.consoleVisible;
              consolePanel.mesh.visible = model.state.consoleVisible;
            } else {
              const y = model.toggleHeight();
              holeGroup.position.y = y;
              consolePanel.mesh.position.y = y;
              telemetryPanel.mesh.position.y = y + 0.10;
            }
          },
        });
      },
      onSessionEnd: () => {
        if (vrInput) {
          vrInput.dispose();
          vrInput = null;
        }
        if (!previewActive) {
          setOverlayVisible(false);
        }
      },
    });

    syncVisuals();
    refreshPanels();
    frameXrsimPreview();
    window.addEventListener("resize", onResize);
  }

  function onResize() {
    if (!renderer || !camera) return;
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    frameXrsimPreview();
  }

  function updateProbePosition() {
    const visM = clampProbeVisualM(model.state.r);
    const radMeters = geometricToMeters(visM);
    probeMesh.position.set(
      Math.cos(model.state.probePhase) * radMeters,
      0,
      Math.sin(model.state.probePhase) * radMeters
    );
  }

  function syncVisuals() {
    const snap = model.getSnapshot();
    const ro = snap.readouts;

    const rPlusM = geometricToMeters(ro.rPlus);
    horizonMesh.scale.setScalar(rPlusM);
    horizonRing.scale.setScalar(rPlusM);
    horizonRing.visible = snap.overlays.horizon;

    const rPhM = geometricToMeters(ro.photonPro);
    photonRing.scale.setScalar(rPhM);
    photonRing.visible = snap.overlays.photon;

    const rIscoM = geometricToMeters(ro.iscoPro);
    iscoRing.scale.setScalar(rIscoM);
    iscoRing.visible = snap.overlays.isco;

    const rShadowM = geometricToMeters((ro.shadowPro + ro.shadowRetro) * 0.5);
    shadowRing.scale.setScalar(rShadowM);
    shadowRing.visible = snap.overlays.shadow;

    raysGroup.visible = snap.mode === "lensing" || snap.mode === "sandbox";
    const vp = BH_VIEWPOINTS[model.state.viewpointIndex];
    holeGroup.rotation.x = THREE.MathUtils.degToRad(vp.tiltDeg);
    updateProbePosition();
  }

  function refreshPanels() {
    const snap = model.getSnapshot();
    const ro = snap.readouts;
    consolePanel.setTitle("Black Hole Explorer: " + modeTitle(snap.mode));
    consolePanel.setButtonState("height", { label: model.state.standing ? "Standing" : "Seated" });
    consolePanel.setReadouts([
      { label: "Mass / spin", value: fmtMass(snap.massSun) + " / " + snap.a.toFixed(2) },
      { label: "Probe distance", value: snap.r.toFixed(1) + " M" + (snap.probeClamped ? " (40M clamp)" : "") },
      { label: "1 M Scale", value: fmtCompact(snap.scaleBarKmPerM) + " km" },
      { label: "Orbit", value: snap.orbitBadge.label },
    ]);
    consolePanel.render();

    const hoverRateText = snap.hoverClock.canHover
      ? (snap.hoverClock.rate * 100).toFixed(1) + "% of far clock"
      : snap.hoverClock.status;

    telemetryPanel.setTitle("Relativity Readouts");
    telemetryPanel.setReadouts([
      { label: "Horizon / photon orbit", value: ro.rPlus.toFixed(2) + " M / " + ro.photonPro.toFixed(2) + " M" },
      { label: "ISCO", value: ro.iscoPro.toFixed(2) + " M" },
      { label: "Clock", value: hoverRateText },
      { label: "Tides", value: fmtTides(ro.stretchG) },
    ]);
    telemetryPanel.render();
    paintExitPanelButton(telemetryPanel, "exit_vr");
  }

  function handlePanelButton(id) {
    const modeIds = ["horizon", "lensing", "disk", "orbits", "time", "tides", "sandbox"];
    if (id === "m_stellar") model.setMassPreset(0);
    else if (id === "m_sgra") model.setMassPreset(1);
    else if (id === "m_m87") model.setMassPreset(2);
    else if (id === "r_in") model.setProbeDistance(model.state.r - (model.state.r <= 10 ? 1 : 3));
    else if (id === "r_out") model.setProbeDistance(model.state.r + (model.state.r < 10 ? 1 : 4));
    else if (id === "spin_up") model.setSpin(model.state.a >= 0.9 ? 0 : Math.min(0.998, model.state.a + 0.3));
    else if (id === "mode_next") {
      const idx = (modeIds.indexOf(model.state.mode) + 1) % modeIds.length;
      model.setMode(modeIds[idx]);
    } else if (id === "clocks") {
      model.state.comparingClocks = !model.state.comparingClocks;
    } else if (id === "view") {
      model.cycleViewpoint();
    } else if (id === "height") {
      const y = model.toggleHeight();
      holeGroup.position.y = y;
      consolePanel.mesh.position.y = y;
      telemetryPanel.mesh.position.y = y + 0.10;
    } else if (id === "exit_vr") {
      previewActive = false;
      setOverlayVisible(false);
      if (vrSession && vrSession.isActive && vrSession.isActive()) vrSession.exitVR();
      return;
    } else if (id === "got_it") model.state.selfCheck = "Got It";
    else if (id === "getting_there") model.state.selfCheck = "Getting There";
    else if (id === "got_stuck") model.state.selfCheck = "Got Stuck";
    syncVisuals();
    refreshPanels();
  }

  function tick(ts) {
    const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
    lastTs = ts;
    if (vrInput) vrInput.update();
    model.advance(dt);
    if (diskMesh && diskMesh.material.uniforms) {
      diskMesh.material.uniforms.uTime.value += dt;
    }
    updateProbePosition();
    hudAccum += dt;
    if (hudAccum >= 0.15 && model.state.comparingClocks) {
      hudAccum = 0;
      refreshPanels();
    }
    renderer.render(scene, camera);
  }

  function enterPreview() {
    buildScene();
    previewActive = true;
    setOverlayVisible(true);
    lastTs = 0;
    renderer.setAnimationLoop(tick);
  }

  function exitPreview() {
    previewActive = false;
    if (renderer) renderer.setAnimationLoop(null);
    if (vrSession && vrSession.isActive()) {
      vrSession.exitVR().catch(() => {});
    }
    setOverlayVisible(false);
  }

  async function handleEnterClick() {
    buildScene();
    if (xrSupported && vrSession) {
      try {
        setOverlayVisible(true);
        await vrSession.enterVR();
        renderer.setAnimationLoop(tick);
        return;
      } catch (_err) {
        // Fall back cleanly to desktop 3D VR preview
      }
    }
    enterPreview();
  }

  exitBtn.addEventListener("click", exitPreview);

  if (enterBtn) {
    enterBtn.addEventListener("click", handleEnterClick);
    isWebXRSupported(navigator, "immersive-vr").then((res) => {
      xrSupported = Boolean(res && res.supported);
      enterBtn.dataset.xrSupported = xrSupported ? "true" : "false";
      enterBtn.title = xrSupported
        ? "Enter Meta Quest 3S WebXR session"
        : "Open 3D VR Preview (Quest 3S WebXR ready)";
    });
  }

  const api = {
    state: model.state,
    snapshot: () => model.getSnapshot(),
    pressButton: (id) => {
      buildScene();
      handlePanelButton(id);
      return model.getSnapshot();
    },
    getBudget: () => ({
      drawCalls: renderer ? renderer.info.render.calls : 0,
      triangles: renderer ? renderer.info.render.triangles : 0,
      limits: BH_BUDGET,
    }),
    enterPreview,
    exitPreview,
    hoverClockLabel: HOVER_CLOCK_LABEL,
    lensingDisclaimer: LENSING_DISCLAIMER,
    diskDisclaimer: DISK_DISCLAIMER,
    scaleDisclaimer: SCALE_DISCLAIMER,
    labPrompt: LAB_PROMPT_TEXT,
  };
  window.__bhVR = api;

  if (isSimFlag()) {
    enterPreview();
  }

  return api;
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => initBhVR(), { once: true });
  } else {
    initBhVR();
  }
}
