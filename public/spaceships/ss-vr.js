// Spaceships VR. Seated or standing still: the headset pose is WebXR, and this file never moves the camera.
// Session and controllers follow Night Sky (ns-input.js XRInput) and the Beyond 3D storybook.
// Models are the same GLB files the on-screen <model-viewer> loads. USDZ is iOS Quick Look only.
// Real size is the GLB's meters with no cap. Closer and Farther slide the object, not the student.
import * as THREE from "../vendor/three/three.module.min.js";
import { GLTFLoader } from "../vendor/three/GLTFLoader.js";
import { MeshoptDecoder } from "../vendor/three/meshopt_decoder.mjs";
import { XRInput } from "../night-sky/ns-input.js";
import { assetUrl, assetExists, neighborCraft, reducedMotion } from "./ss-data.js";
import {
  CLOSE_MIN_M,
  PANEL_H,
  PANEL_M_H,
  PANEL_M_W,
  PANEL_W,
  SIZE_QUIZ,
  VR_HINT,
  aimFrame,
  buttonAt,
  challengeProgress,
  clampScale,
  classroomPlacement,
  craftEyebrow,
  CHALLENGE_STORE_KEY,
  clearChallengeState,
  createChallengeState,
  depthRange,
  distanceLimits,
  easeDistance,
  grabTurn,
  initialPlacement,
  liftAbovePanel,
  missionBadgeRect,
  loadChallengeState,
  panelButtons,
  panelPose,
  panelTopY,
  placementKind,
  placementNote,
  quizChoiceMark,
  realSizeLine,
  recordChallengeEvent,
  saveChallengeState,
  resolveSelect,
  fullFact,
  shortFact,
  snapTurnStep,
  stepDistance,
  stickDelta,
  viewScale,
} from "./ss-vr-model.js";
import { installDayNight } from "./daynight.mjs";
import { getTimeScale, setTimeScale, onTimeScale, hasSpinControl } from "./ss-timescale.js";

// A three-quarter turn so a station's arrays are not edge-on. Rockets stay unrotated.
const REST_YAW = 1.15;
const FONT_SANS = '"Inter", "Jost", system-ui, sans-serif';

const PAL = {
  bg: 0x070B12,
  bgHex: "#070B12",
  voidHex: "#0B1018",
  panel: "#131B26",
  surface2: "#1C2736",
  hoverFill: "#243447",
  border: "#33465E",
  ink: "#F4EFE6",
  muted: "#B9C4D4",
  gold: "#E6A82E",
  goldBorder: "#F0E442",
  pressedFill: "#C98E1C",
  cyan: "#56B4E9",
  safe: "#009E73",
  safeFill: "#102B24",
  alert: "#D55E00",
  exitFill: "#2A1B18",
  exitHover: "#42261E",
  disabledFill: "#141A22",
  disabledBorder: "#26303D",
  disabledInk: "#6E7B8B",
  aimDot: 0xE6A82E,
  aimRay: 0xCFE0FF,
};

const _eye = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _back = new THREE.Vector3();
const _z = new THREE.Vector3(0, 0, 1);
const _up = new THREE.Vector3(0, 1, 0);
const _q = new THREE.Quaternion();
const _dq = new THREE.Quaternion();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _raycaster = new THREE.Raycaster();
const _size = new THREE.Vector3();
const _center = new THREE.Vector3();

function ensureCanvas() {
  let canvas = document.getElementById("ssVrCanvas");
  if (!canvas) {
    canvas = document.createElement("canvas");
    canvas.id = "ssVrCanvas";
    canvas.className = "ss-vr-canvas";
    canvas.setAttribute("aria-hidden", "true");
    document.body.appendChild(canvas);
  }
  return canvas;
}

async function resolveGlb(fleet, craft, glbUrl) {
  if (glbUrl) return glbUrl;
  const wanted = assetUrl(craft && craft.glb);
  if (wanted && await assetExists(wanted)) return wanted;
  return assetUrl((fleet && fleet.placeholderGlb) || "models/_placeholder.glb");
}

function loadGlb(url) {
  const loader = new GLTFLoader();
  const ready = MeshoptDecoder && MeshoptDecoder.ready ? MeshoptDecoder.ready : Promise.resolve();
  return ready.then(() => {
    if (MeshoptDecoder) loader.setMeshoptDecoder(MeshoptDecoder);
    return loader.loadAsync(url);
  });
}

function disposeRoot(root) {
  if (!root) return;
  root.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    const mats = o.material ? [].concat(o.material) : [];
    for (const m of mats) {
      if (!m) continue;
      for (const key of ["map", "normalMap", "emissiveMap", "roughnessMap", "metalnessMap", "aoMap"]) {
        if (m[key]) m[key].dispose();
      }
      m.dispose();
    }
  });
}

// Lines of as many leading whole sentences as fit in maxLines. If the first sentence alone
// does not fit, use the shortest whole sentence that does. Returns [] only if no sentence fits.
function sentencesThatFit(g, text, font, maxW, maxLines) {
  const sentences = String(text || "").split(/(?<=[.!?])\s+/).filter(Boolean);
  let kept = [];
  for (const s of sentences) {
    const cand = kept.concat(s).join(" ");
    if (wrapText(g, cand, font, maxW).length <= maxLines) kept.push(s);
    else break;
  }
  if (!kept.length) {
    const fit = sentences
      .filter((s) => wrapText(g, s, font, maxW).length <= maxLines)
      .sort((a, b) => a.length - b.length)[0];
    if (fit) kept = [fit];
  }
  return wrapText(g, kept.join(" "), font, maxW);
}

function wrapText(g, text, font, maxW, maxLines = 0) {
  g.font = font;
  const out = [];
  let line = "";
  for (const word of String(text || "").split(" ")) {
    const next = line ? line + " " + word : word;
    if (g.measureText(next).width > maxW && line) {
      out.push(line);
      line = word;
    } else line = next;
  }
  if (line) out.push(line);
  if (maxLines > 0 && out.length > maxLines) {
    const trimmed = out.slice(0, maxLines);
    let last = trimmed[maxLines - 1].replace(/[,;:\s]+$/, "");
    while (last.length > 8 && g.measureText(last + "...").width > maxW) {
      const sp = last.lastIndexOf(" ");
      last = (sp > 4 ? last.slice(0, sp) : last.slice(0, -1)).replace(/[,;:\s]+$/, "");
    }
    trimmed[maxLines - 1] = last + "...";
    return trimmed;
  }
  return out;
}

function roundRectPath(g, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  g.beginPath();
  g.moveTo(x + rad, y);
  g.arcTo(x + w, y, x + w, y + h, rad);
  g.arcTo(x + w, y + h, x, y + h, rad);
  g.arcTo(x, y + h, x, y, rad);
  g.arcTo(x, y, x + w, y, rad);
  g.closePath();
}

function buildStarfield(count = 800, radius = 260) {
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const cool = new THREE.Color(0xDCE8FF);
  const warm = new THREE.Color(0xFFE6B8);
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < count; i++) {
    const u = rand();
    const v = rand();
    const theta = u * Math.PI * 2;
    const phi = Math.acos(2 * v - 1);
    const r = radius * (0.85 + 0.15 * rand());
    pos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    pos[i * 3 + 1] = r * Math.cos(phi);
    pos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    const c = rand() > 0.35 ? cool : warm;
    const dim = 0.55 + 0.45 * rand();
    col[i * 3] = c.r * dim;
    col[i * 3 + 1] = c.g * dim;
    col[i * 3 + 2] = c.b * dim;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  const mat = new THREE.PointsMaterial({
    size: 2.2,
    sizeAttenuation: false,
    vertexColors: true,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
    toneMapped: false,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  pts.name = "ss-starfield";
  return pts;
}

function buildFallbackPad() {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const g = c.getContext("2d");
  const grad = g.createRadialGradient(256, 256, 12, 256, 256, 250);
  grad.addColorStop(0, "#131B26");
  grad.addColorStop(0.7, "#0E1520");
  grad.addColorStop(1, "rgba(7, 11, 18, 0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 512, 512);
  g.strokeStyle = "#33465E";
  g.lineWidth = 3;
  for (const frac of [0.125, 0.25, 0.5, 0.875]) {
    g.beginPath();
    g.arc(256, 256, 240 * frac, 0, Math.PI * 2);
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(
    new THREE.CircleGeometry(8, 64),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide, depthWrite: false })
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0;
  return mesh;
}

function buildVignette() {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const g = c.getContext("2d");
  const grad = g.createRadialGradient(128, 128, 68, 128, 128, 128);
  grad.addColorStop(0, "rgba(7, 11, 18, 0)");
  grad.addColorStop(0.65, "rgba(7, 11, 18, 0.15)");
  grad.addColorStop(1, "rgba(7, 11, 18, 0.82)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    opacity: 0,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.4), mat);
  mesh.position.set(0, 0, -0.45);
  mesh.renderOrder = 200;
  mesh.visible = false;
  mesh.frustumCulled = false;
  return { mesh, mat };
}

function createViewer(canvas) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true, // a Class Session can switch passthrough on instantly (clear alpha 0); solo and passthrough OFF clear at alpha 1
    powerPreference: "high-performance",
    logarithmicDepthBuffer: true,
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.setPixelRatio(1);
  renderer.setClearColor(PAL.bg, 1);
  renderer.xr.enabled = true;
  renderer.xr.setReferenceSpaceType("local-floor");
  renderer.xr.setFramebufferScaleFactor(1);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(PAL.bg);
  const camera = new THREE.PerspectiveCamera(70, 1, 0.05, 500);
  camera.position.set(0, 1.35, 0);

  const stars = buildStarfield(800, 260);
  scene.add(stars);

  // Leo P1-2: warm solar key, cool earthshine fill, warm-slate hemisphere.
  const hemi = new THREE.HemisphereLight(0xDCE6F5, 0x1A2230, 0.85);
  scene.add(hemi);
  const key = new THREE.DirectionalLight(0xFFF3DC, 2.5);
  key.position.set(1.2, 1.9, 1.4);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0x6FA8E8, 0.95);
  fill.position.set(-1.6, -0.5, -0.8);
  scene.add(fill);
  try {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new THREE.Scene();
    envScene.add(new THREE.Mesh(
      new THREE.BoxGeometry(6, 6, 6),
      new THREE.MeshBasicMaterial({ color: 0x243040, side: THREE.BackSide })
    ));
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.35, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0xFFF3DC })
    );
    bulb.position.set(0, 2.1, 0.6);
    envScene.add(bulb);
    scene.environment = pmrem.fromScene(envScene, 0.04).texture;
    pmrem.dispose();
  } catch { /* directional lights still light the model */ }

  // stage sits on the eyes once. The object slides in this frame. The panel does not.
  const stage = new THREE.Group();
  scene.add(stage);
  const anchor = new THREE.Group();
  stage.add(anchor);
  const pivot = new THREE.Group();
  anchor.add(pivot);

  const vignette = buildVignette();
  stage.add(vignette.mesh);
  let vignetteAlpha = 0;

  // Angelo's VR ground pad (spaceships_vr_pad.glb, 8m radius with 1m/2m/4m/7m scale rings, top at Y = 0).
  const floorGroup = new THREE.Group();
  floorGroup.visible = false;
  scene.add(floorGroup);
  const fallbackPad = buildFallbackPad();
  floorGroup.add(fallbackPad);
  let padLoaded = false;
  let padLoading = false;
  function ensureGroundPad() {
    if (padLoaded || padLoading) return;
    padLoading = true;
    const padUrl = assetUrl("models/spaceships_vr_pad.glb");
    loadGlb(padUrl).then((gltf) => {
      padLoaded = true;
      padLoading = false;
      const padRoot = gltf.scene;
      padRoot.name = "spaceships-vr-pad";
      padRoot.traverse((o) => {
        if (!o.isMesh) return;
        o.castShadow = false;
        o.receiveShadow = false;
      });
      fallbackPad.visible = false;
      floorGroup.add(padRoot);
    }).catch(() => {
      padLoading = false;
    });
  }

  // Class Session state (inert without a session): the lab handle, its XR layer, the passthrough floor switch, Demo Lock
  let mp = null, mpXr = null, mpLoading = false, xrMode = null, arGuard = null, mpLocked = false, floorHidden = false;

  const panelCanvas = document.createElement("canvas");
  panelCanvas.width = PANEL_W;
  panelCanvas.height = PANEL_H;
  const panelTex = new THREE.CanvasTexture(panelCanvas);
  panelTex.colorSpace = THREE.SRGBColorSpace;
  const panelMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(PANEL_M_W, PANEL_M_H),
    new THREE.MeshBasicMaterial({ map: panelTex, transparent: true, toneMapped: false, depthTest: true, side: THREE.DoubleSide })
  );
  panelMesh.frustumCulled = false;
  const defaultPose = panelPose("fit", true);
  panelMesh.position.set(defaultPose.x, defaultPose.y, defaultPose.z);
  panelMesh.rotation.set(defaultPose.pitch, 0, 0);
  stage.add(panelMesh);

  // Mission badge sits just below the panel so it never covers the fun fact.
  const missionCanvas = document.createElement("canvas");
  missionCanvas.width = 512;
  missionCanvas.height = 160;
  const missionTex = new THREE.CanvasTexture(missionCanvas);
  missionTex.colorSpace = THREE.SRGBColorSpace;
  const missionMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.34, 0.106),
    new THREE.MeshBasicMaterial({ map: missionTex, transparent: true, toneMapped: false, depthTest: true, side: THREE.DoubleSide })
  );
  missionMesh.position.set(0, -0.40, 0.002);
  missionMesh.frustumCulled = false;
  panelMesh.add(missionMesh);
  function drawMissionBadge(prog) {
    const g = missionCanvas.getContext("2d");
    g.clearRect(0, 0, 512, 160);
    const rect = missionBadgeRect(prog);
    rect.x = 8; rect.y = 8; rect.w = 496; rect.h = 144;
    drawButton(g, rect, {});
    missionTex.needsUpdate = true;
    missionMesh.visible = panelView !== "challenge";
  }

  // One ray and one dot per hand/controller. Ray stays visible for both controllers and hand tracking.
  function makeAim() {
    const dot = new THREE.Mesh(
      new THREE.SphereGeometry(0.011, 12, 8),
      new THREE.MeshBasicMaterial({ color: PAL.aimDot, depthTest: false, toneMapped: false })
    );
    dot.renderOrder = 100;
    dot.visible = false;
    dot.frustumCulled = false;
    const ray = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0028, 0.0028, 1, 6),
      new THREE.MeshBasicMaterial({ color: PAL.aimRay, transparent: true, opacity: 0.9, depthTest: false, toneMapped: false })
    );
    ray.renderOrder = 99;
    ray.visible = false;
    ray.frustumCulled = false;
    scene.add(dot, ray);
    return { dot, ray };
  }
  const aims = [makeAim(), makeAim()];
  let aimState = [{ ray: false, cursor: false }, { ray: false, cursor: false }];
  const _rayO = new THREE.Vector3();
  const _rayD = new THREE.Vector3();
  const _upRay = new THREE.Vector3(0, 1, 0);

  const hits = [];
  let model = null;
  let mixer = null;
  let dayNight = null;
  let span = 1;
  let box = { x: 1, y: 1, z: 1 };
  let real = true;
  let userScale = 1;
  let craft = null;
  let fleet = null;
  let onCraft = null;
  let onEnd = null;
  let onChallenge = null;
  let glbUrl = "";
  let loading = false;
  let placed = false;
  let placeFrames = 0;
  let dirty = true;
  let hover = null;
  let pressedId = null;
  let pressedUntil = 0;
  let panelView = "craft"; // "craft" | "challenge"
  let pressedOnce = false; // hides the gesture pill after the first panel press
  let panelLeft = false; // panel moved to the lower left when lifting the craft would push it out of view
  let resetWas = [false, false];
  const store = (() => { try { return window.sessionStorage; } catch { return null; } })();
  let challenge = loadChallengeState(store, null);
  let snapArmed = true;
  let pointingAtPanel = false;
  let sawButton = false;
  let input = null;
  let session = null;
  let running = null;
  let pinch = 0;
  let last = 0;
  let eyeY = 1.35;
  let kind = "fit";
  let pose = classroomPlacement(eyeY);
  let distNow = pose.distance;
  let distGoal = pose.distance;
  const grabQ = [null, null];

  function pulseVignette(strength = 0.55) {
    if (reducedMotion()) return;
    vignetteAlpha = Math.max(vignetteAlpha, strength);
  }

  function pulseHaptic(index) {
    const st = input && input.ctrl[index];
    const gp = st && st.source && st.source.gamepad;
    const act = gp && gp.hapticActuators && gp.hapticActuators[0];
    if (act && typeof act.pulse === "function") {
      try { act.pulse(0.25, 20); } catch { /* ignore unsupported haptic */ }
    }
  }

  function updateChallenge(ev) {
    challenge = recordChallengeEvent(challenge, ev);
    saveChallengeState(store, challenge);
    if (onChallenge) onChallenge(challenge);
    dirty = true;
  }

  function applyPanelPose() {
    const p = panelPose(kind, real, { left: panelLeft });
    panelMesh.position.set(p.x, p.y, p.z);
    panelMesh.rotation.set(p.pitch, 0, 0);
  }

  function fixHabitatSun(root) {
    if (!root) return;
    const sun = root.getObjectByName("habitat_sun");
    if (!sun || !sun.isDirectionalLight) return;
    if (sun.target.parent !== root) root.add(sun.target);
    const world = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const dir = new THREE.Vector3(0, 0, -1);
    sun.updateMatrixWorld(true);
    sun.getWorldPosition(world);
    sun.getWorldQuaternion(quat);
    dir.applyQuaternion(quat).add(world);
    root.worldToLocal(dir);
    sun.target.position.copy(dir);
    sun.target.updateMatrixWorld(true);
  }

  function applyHabitatLights(on) {
    hemi.intensity = on ? 0.9 : 0.85;
    key.intensity = on ? 0 : 2.5;
    fill.intensity = on ? 0 : 0.95;
  }

  function wireSpin(gltf, next) {
    mixer = null;
    dayNight = null;
    applyHabitatLights(false);
    if (!hasSpinControl(next) || !gltf) return;
    const clip = (gltf.animations || []).find((a) => a.name === "spin");
    if (clip) {
      mixer = new THREE.AnimationMixer(gltf.scene);
      const action = mixer.clipAction(clip);
      action.play();
      mixer.timeScale = getTimeScale();
    }
    try {
      dayNight = installDayNight(gltf);
      dayNight.update(performance.now() / 1000);
    } catch (err) {
      console.warn("Centrifugal Ship day/night hook failed: " + (err && err.message ? err.message : err));
    }
    fixHabitatSun(gltf.scene);
    applyHabitatLights(true);
  }

  function tick(dt) {
    if (mixer) {
      mixer.timeScale = getTimeScale();
      mixer.update(dt);
    }
    if (dayNight) dayNight.update(performance.now() / 1000);
    if (vignetteAlpha > 0) {
      vignetteAlpha = Math.max(0, vignetteAlpha - dt * 2.8);
      vignette.mat.opacity = vignetteAlpha;
      vignette.mesh.visible = vignetteAlpha > 0.01;
    }
    if (pressedId && performance.now() > pressedUntil) {
      pressedId = null;
      dirty = true;
    }
  }

  function advanceSpin(seconds) {
    const s = Number(seconds);
    if (mixer && Number.isFinite(s) && s !== 0) {
      const saved = mixer.timeScale;
      mixer.timeScale = 1;
      mixer.update(s);
      mixer.timeScale = saved;
    }
    if (dayNight) dayNight.update(performance.now() / 1000);
  }

  onTimeScale(() => {
    if (mixer) mixer.timeScale = getTimeScale();
    dirty = true;
  });

  function restOrientation() {
    const yaw = real && kind === "ground" ? 0 : REST_YAW;
    pivot.quaternion.setFromAxisAngle(_up, yaw);
  }
  function baseScale() {
    return viewScale(span, real).scale;
  }
  function gapLimit() {
    const half = (real && kind === "ground") ? Math.max(box.x, box.z) / 2 : span / 2;
    const reach = half * baseScale();
    if (reach < 1e-6) return 3;
    return (distNow - CLOSE_MIN_M) / reach;
  }
  function applyScale() {
    const s = baseScale() * clampScale(userScale, gapLimit());
    pivot.scale.setScalar(Number.isFinite(s) && s > 0 ? s : 1);
    if (pose) applyObjectPosition();
  }
  function limits() {
    return distanceLimits(span, box, real ? kind : "fit");
  }
  function applyDepth() {
    const range = depthRange(real ? span : 2);
    camera.near = range.near;
    camera.far = range.far;
    camera.updateProjectionMatrix();
    if (session && session.updateRenderState) {
      try { session.updateRenderState({ depthNear: range.near, depthFar: range.far }); } catch { /* session already ended */ }
    }
  }
  // Fit craft at real size: lift so the bbox bottom sits >= 0.10 m above the panel top.
  // If the lifted top would leave the view, keep the craft and move the panel to the lower left instead.
  function fitLift() {
    panelLeft = false;
    if (!(real && kind === "fit")) return 0;
    const s = baseScale() * clampScale(userScale, gapLimit());
    const halfH = (box.y / 2) * s;
    const centerY = pose.centerY - eyeY;
    const lift = liftAbovePanel(centerY - halfH, 0.10);
    if (!lift) return 0;
    const dist = Math.max(0.5, distNow);
    const viewTop = dist * Math.tan((70 * Math.PI / 180) / 2) * 0.92;
    // Keep the panel centered for every craft. Moving it to x=-0.62 clipped the left edge in stereo
    // and still covered the LM legs. Lifting the craft keeps the panel inside each eye.
    void viewTop;
    return lift;
  }
  function applyObjectPosition() {
    anchor.position.set(pose.side, pose.centerY - eyeY + fitLift(), -distNow);
    const showFloor = real && kind === "ground";
    floorGroup.visible = showFloor && !floorHidden;
    stars.visible = !floorHidden && xrMode !== "immersive-ar";
    if (showFloor) {
      ensureGroundPad();
      floorGroup.position.set(stage.position.x, 0, stage.position.z);
    }
    applyPanelPose();
  }
  function usePlacement(next, snap) {
    pose = next;
    distGoal = next.distance;
    if (snap) distNow = next.distance;
    applyObjectPosition();
    applyDepth();
  }
  function poseForMode(snap) {
    const next = real ? initialPlacement(span, box, kind, eyeY) : classroomPlacement(eyeY);
    usePlacement(next, snap);
  }
  function placeStage(eye, forward) {
    _fwd.copy(forward);
    _fwd.y = 0;
    if (_fwd.lengthSq() < 1e-8) _fwd.set(0, 0, -1);
    _fwd.normalize();
    _eye.copy(eye);
    if (_eye.y < 0.4) _eye.y = 1.3;
    eyeY = _eye.y;
    stage.position.copy(_eye);
    _back.copy(_fwd).negate();
    stage.quaternion.setFromUnitVectors(_z, _back);
    poseForMode(true);
  }
  function recenterStage() {
    if (!renderer.xr.isPresenting) return;
    const cam = renderer.xr.getCamera();
    cam.getWorldPosition(_eye);
    cam.getWorldDirection(_fwd);
    placeStage(_eye, _fwd);
    dirty = true;
  }
  function placePreview() {
    placeStage(new THREE.Vector3(0, 1.35, 0), new THREE.Vector3(0, 0, -1));
  }
  function lookAtPoint(out) {
    // Keep tall rockets framed while keeping the full raised control panel visible in ?xrsim=1 previews.
    if (kind === "ground" && real) {
      out.set(0, -0.25, -1.1);
    } else {
      out.set(pose.side, pose.centerY - eyeY, -distNow);
    }
    stage.localToWorld(out);
    return out;
  }

  function drawButton(g, r, opts) {
    const isPressed = pressedId === r.id;
    const isHover = hover === r.id;
    const isSelected = !!opts.selected;
    const mark = opts.mark || (isSelected ? "correct" : "");
    const isActive = isSelected || r.kind === "active";
    const isExit = r.kind === "exit";
    const isSafe = r.kind === "safe";
    const isDisabled = !!opts.disabled;

    let fill = PAL.surface2;
    let border = PAL.border;
    let borderW = 2;
    let ink = PAL.ink;
    let weight = 600;

    if (isDisabled) {
      fill = PAL.disabledFill;
      border = PAL.disabledBorder;
      ink = PAL.disabledInk;
    } else if (mark === "wrong") {
      fill = PAL.exitFill;
      border = isHover ? PAL.gold : PAL.alert;
      borderW = 4;
      ink = PAL.ink;
      weight = 700;
    } else if (isPressed) {
      fill = PAL.pressedFill;
      border = PAL.ink;
      borderW = 4;
      ink = PAL.voidHex;
      weight = 700;
    } else if (isExit) {
      fill = isHover ? PAL.exitHover : PAL.exitFill;
      border = isHover ? PAL.gold : PAL.alert;
      borderW = isHover ? 4 : 3;
      ink = PAL.ink;
    } else if (mark === "correct" && !isSelected) {
      fill = PAL.gold;
      border = isHover ? PAL.cyan : PAL.goldBorder;
      borderW = 4;
      ink = PAL.voidHex;
      weight = 700;
    } else if (isActive) {
      fill = PAL.gold;
      border = isHover ? PAL.cyan : PAL.goldBorder;
      borderW = 4;
      ink = PAL.voidHex;
      weight = 700;
    } else if (isSafe) {
      fill = PAL.safeFill;
      border = isHover ? PAL.cyan : PAL.safe;
      borderW = isHover ? 4 : 3;
      ink = PAL.ink;
      weight = 700;
    } else if (isHover) {
      fill = PAL.hoverFill;
      border = PAL.cyan;
      borderW = 4;
      ink = PAL.ink;
    }

    const scale = isPressed ? 0.97 : 1;
    const cx = r.x + r.w / 2;
    const cy = r.y + r.h / 2;
    g.save();
    if (scale !== 1) {
      g.translate(cx, cy);
      g.scale(scale, scale);
      g.translate(-cx, -cy);
    }
    if (isHover && !isDisabled) {
      g.shadowColor = "rgba(86, 180, 233, 0.30)";
      g.shadowBlur = 14;
    }
    roundRectPath(g, r.x, r.y, r.w, r.h, 24);
    g.fillStyle = fill;
    g.fill();
    g.shadowBlur = 0;
    g.strokeStyle = border;
    g.lineWidth = borderW;
    g.stroke();

    // Redundant non-color marker: check mark for a selected or correct choice, cross for a wrong choice.
    const label = mark === "wrong" ? ("✕ " + r.label) : (mark === "correct" ? ("✓ " + r.label) : r.label);
    let fontSize = 44;
    g.font = weight + " " + fontSize + "px " + FONT_SANS;
    const maxW = r.w - 24;
    while (fontSize > 44 && g.measureText(label).width > maxW) {
      fontSize -= 2;
      g.font = weight + " " + fontSize + "px " + FONT_SANS;
    }
    g.fillStyle = ink;
    g.textBaseline = "middle";
    const tw = g.measureText(label).width;
    g.fillText(label, r.x + (r.w - tw) / 2, r.y + r.h / 2 + 2, maxW);
    g.restore();
  }

  function drawPanel() {
    const g = panelCanvas.getContext("2d");
    hits.length = 0;
    g.clearRect(0, 0, PANEL_W, PANEL_H);

    // Outer squircle card in Midnight Slate (#131B26) with Sky Cyan / Slate border.
    roundRectPath(g, 8, 8, PANEL_W - 16, PANEL_H - 16, 32);
    g.fillStyle = PAL.panel;
    g.fill();
    g.strokeStyle = PAL.cyan;
    g.lineWidth = 4;
    g.stroke();

    const prog = challengeProgress(challenge);

    if (panelView === "challenge") {
      missionMesh.visible = false;
      // Mission Card View (Socrates P1-SS-3). Instructional text is at least 44 px; goals and question at least 48 px.
      g.textBaseline = "alphabetic";
      g.fillStyle = prog.complete ? PAL.safe : PAL.cyan;
      g.font = "600 44px " + FONT_SANS;
      g.fillText(prog.complete ? "MISSION COMPLETE" : "SPACECRAFT MISSION", 40, 70);

      // Score pill top-right
      const badgeText = prog.doneCount + " / " + prog.total + " DONE";
      g.font = "700 44px " + FONT_SANS;
      const bw = Math.max(240, g.measureText(badgeText).width + 48);
      roundRectPath(g, PANEL_W - 40 - bw, 22, bw, 62, 24);
      g.fillStyle = prog.complete ? PAL.safe : PAL.gold;
      g.fill();
      g.fillStyle = PAL.voidHex;
      g.textBaseline = "middle";
      const btw = g.measureText(badgeText).width;
      g.fillText(badgeText, PANEL_W - 40 - bw + (bw - btw) / 2, 54);

      g.textBaseline = "alphabetic";
      if (prog.complete) {
        g.fillStyle = PAL.ink;
        g.font = "700 60px " + FONT_SANS;
        g.fillText("Great work, explorer!", 40, 170);
        g.fillStyle = PAL.muted;
        g.font = "500 48px " + FONT_SANS;
        wrapText(g, "You compared scales and craft, looked closely at details, and solved the Saturn V vs ISS size check.", g.font, PANEL_W - 80, 3)
          .forEach((line, i) => g.fillText(line, 40, 250 + i * 60));
        g.fillStyle = PAL.gold;
        g.font = "600 48px " + FONT_SANS;
        g.fillText("✓ All 4 classroom goals complete.", 40, 470);
      } else {
        let y = 140;
        for (const item of prog.goals) {
          const mark = item.done ? "✓" : "○";
          g.fillStyle = item.done ? PAL.safe : PAL.muted;
          g.font = "700 48px " + FONT_SANS;
          g.fillText(mark, 40, y);
          g.fillStyle = item.done ? PAL.ink : PAL.muted;
          g.font = (item.done ? "600 " : "500 ") + "48px " + FONT_SANS;
          g.fillText(item.label, 96, y, PANEL_W - 136);
          y += 58;
        }
        // Size check prompt + Okabe-Ito feedback (blue/orange + icon + label). Sizes appear only in the feedback.
        g.fillStyle = PAL.gold;
        g.font = "700 48px " + FONT_SANS;
        g.fillText(SIZE_QUIZ.question, 40, 374, PANEL_W - 80);
        if (challenge.quizAnswer) {
          const ok = challenge.quizCorrect;
          g.fillStyle = ok ? PAL.cyan : PAL.alert;
          g.font = "600 44px " + FONT_SANS;
          const msg = ok ? ("✓ Correct: " + SIZE_QUIZ.explain) : ("✕ " + SIZE_QUIZ.retry);
          g.fillText(msg, 40, 428, PANEL_W - 80);
        } else {
          g.fillStyle = PAL.muted;
          g.font = "500 44px " + FONT_SANS;
          g.fillText(SIZE_QUIZ.hint, 40, 428, PANEL_W - 80);
        }
      }

      const btns = panelButtons(real, {
        view: "challenge",
        complete: prog.complete,
        quizAnswer: challenge.quizAnswer,
      });
      for (const r of btns) {
        const choice = r.id === "quiz-saturn-v" ? "saturn-v" : (r.id === "quiz-iss" ? "iss" : null);
        drawButton(g, r, { mark: choice ? quizChoiceMark(choice, challenge) : "" });
        hits.push(r);
      }
      panelTex.needsUpdate = true;
      dirty = false;
      return;
    }

    // Main Craft View (Leo P0-1 Quest 3S layout).
    g.textBaseline = "alphabetic";
    const eyebrow = craftEyebrow(craft);
    g.fillStyle = PAL.cyan;
    g.font = "600 44px " + FONT_SANS;
    g.fillText(eyebrow, 40, 74, 620);

    // Top-right scale badge
    const scaleInfo = viewScale(span, real);
    const pillLabel = loading ? "LOADING" : (real ? "REAL SIZE 1:1" : "CLASSROOM");
    g.font = "700 44px " + FONT_SANS;
    const pillW = Math.max(270, g.measureText(pillLabel).width + 48);
    roundRectPath(g, PANEL_W - 40 - pillW, 22, pillW, 64, 24);
    g.fillStyle = real ? PAL.gold : PAL.surface2;
    g.fill();
    if (!real) {
      g.strokeStyle = PAL.cyan;
      g.lineWidth = 3;
      g.stroke();
    }
    g.fillStyle = real ? PAL.voidHex : PAL.ink;
    g.textBaseline = "middle";
    const ptw = g.measureText(pillLabel).width;
    g.fillText(pillLabel, PANEL_W - 40 - pillW + (pillW - ptw) / 2, 55);

    // Craft Title: 700 62px Parchment
    g.textBaseline = "alphabetic";
    const name = (craft && craft.name) || "Spaceship";
    g.fillStyle = PAL.ink;
    g.font = "700 62px " + FONT_SANS;
    g.fillText(name, 40, 148, PANEL_W - 80);

    // Real-Size Readout: 700 44px Dune Gold
    g.fillStyle = PAL.gold;
    g.font = "700 44px " + FONT_SANS;
    // The badge already names the scale mode, so the size line never repeats it.
    const sizeText = realSizeLine(craft);
    g.fillText(sizeText, 40, 206, PANEL_W - 80);

    // Body Fact: 500 44px Parchment, full sentences only (never "...").
    // Up to 2 lines while the gesture pill shows; up to 4 lines (262/314/366/418) once it hides after the first press.
    const spin = hasSpinControl(craft);
    g.fillStyle = PAL.ink;
    g.font = "500 44px " + FONT_SANS;
    const fact = loading ? "Loading 3D spacecraft" : fullFact(craft);
    const factW = PANEL_W - 80;
    const factLines = wrapText(g, fact, g.font, factW);
    const showPill = !spin && !pressedOnce && factLines.length <= 2;
    const maxLines = spin ? 2 : (showPill ? 2 : 4);
    // Keep whole sentences only. Never cut a sentence and never append "...".
    const shownLines = sentencesThatFit(g, fact, g.font, factW, maxLines);
    shownLines.forEach((line, i) => g.fillText(line, 40, 262 + i * 52, factW));

    // Mission opens from a badge attached below the panel, so body lines 3 and 4 stay clear.
    drawMissionBadge(prog);

    // Gesture pill, hidden after the first press or when the fact needs more than 2 lines.
    if (showPill) {
      roundRectPath(g, 36, 348, PANEL_W - 72, 112, 24);
      g.fillStyle = PAL.surface2;
      g.fill();
      g.strokeStyle = PAL.border;
      g.lineWidth = 2;
      g.stroke();
      g.fillStyle = PAL.muted;
      g.font = "500 44px " + FONT_SANS;
      g.textBaseline = "middle";
      g.fillText(VR_HINT, 58, 405, PANEL_W - 116);
    }

    const btns = panelButtons(real, {
      hasSpin: spin,
      timeScale: getTimeScale(),
      missionProgress: prog.doneCount + "/" + prog.total,
      missionDone: prog.complete,
    });
    for (const r of btns) {
      const selected = spin && r.id === ("speed-" + getTimeScale());
      const disabled = mpLocked && (String(r.id).startsWith("speed-") || r.id === "next" || r.id === "prev" || r.id === "reset");
      drawButton(g, r, { selected, disabled });
      hits.push(r);
    }
    panelTex.needsUpdate = true;
    dirty = false;
  }

  // Rebuild controller and panel matrices before testing so selectstart never misses.
  function freshRay(i) {
    const st = input && input.ctrl[i];
    if (!st || !st.c) return null;
    st.c.updateMatrixWorld(true);
    panelMesh.updateWorldMatrix(true, false);
    _rayO.setFromMatrixPosition(st.c.matrixWorld);
    _rayD.set(0, 0, -1).transformDirection(st.c.matrixWorld);
    if (_rayD.lengthSq() < 1e-8) return null;
    return { origin: _rayO.clone(), dir: _rayD.clone() };
  }
  function hitAt(ray) {
    if (!ray || !ray.origin || !ray.dir) return { button: null, panel: false, point: null, distance: 0 };
    panelMesh.updateWorldMatrix(true, false);
    _raycaster.set(ray.origin, ray.dir);
    _raycaster.near = 0;
    _raycaster.far = 8;
    const missionHit = missionMesh.visible ? _raycaster.intersectObject(missionMesh, false)[0] : null;
    if (missionHit) return { button: "challenge", panel: true, point: missionHit.point, distance: missionHit.distance };
    const hit = _raycaster.intersectObject(panelMesh, false)[0];
    if (!hit || !hit.uv) return { button: null, panel: false, point: null, distance: 0 };
    const px = hit.uv.x * PANEL_W;
    const py = (1 - hit.uv.y) * PANEL_H;
    const button = buttonAt(px, py, hits);
    return { button, panel: true, point: hit.point, distance: hit.distance };
  }
  function showAim(i, ray, hit) {
    const pair = aims[i];
    if (!pair) return;
    const tracked = !!(ray && ray.origin && ray.dir);
    aimState = aimFrame(aimState, i, { tracked, panel: !!(hit && hit.panel) });
    const vis = aimState[i];
    pair.ray.visible = vis.ray;
    pair.dot.visible = vis.cursor;
    if (!vis.ray) return;
    const dir = ray.dir;
    const origin = ray.origin;
    const len = hit && hit.panel ? Math.max(0.05, hit.distance) : 2;
    pair.ray.quaternion.setFromUnitVectors(_upRay, dir);
    pair.ray.position.copy(origin).addScaledVector(dir, len / 2);
    pair.ray.scale.set(1, len, 1);
    if (vis.cursor && hit.point) pair.dot.position.copy(hit.point);
  }

  function measure(root, groundUp) {
    root.rotation.set(0, 0, 0);
    root.position.set(0, 0, 0);
    root.updateMatrixWorld(true);
    let bounds = new THREE.Box3().setFromObject(root);
    bounds.getSize(_size);
    if (groundUp && _size.z >= _size.y && _size.z >= _size.x) root.rotation.x = -Math.PI / 2;
    else if (groundUp && _size.x > _size.y && _size.x >= _size.z) root.rotation.z = Math.PI / 2;
    root.updateMatrixWorld(true);
    bounds = new THREE.Box3().setFromObject(root);
    bounds.getCenter(_center);
    root.position.sub(_center);
    root.updateMatrixWorld(true);
    bounds = new THREE.Box3().setFromObject(root);
    bounds.getSize(_size);
    return { x: _size.x, y: _size.y, z: _size.z };
  }

  async function mount(next, url) {
    const gltf = await loadGlb(url);
    disposeRoot(model);
    if (model) pivot.remove(model);
    mixer = null;
    dayNight = null;
    model = gltf.scene;
    model.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = false;
      o.receiveShadow = false;
      const mats = [].concat(o.material || []);
      for (const m of mats) {
        if (m && m.envMapIntensity != null) m.envMapIntensity = hasSpinControl(next) ? 1.4 : 1;
      }
    });
    pivot.scale.setScalar(1);
    pivot.quaternion.identity();
    pivot.add(model);
    wireSpin(gltf, next);
    const savedPos = stage.position.clone();
    const savedQuat = stage.quaternion.clone();
    const savedAnchor = anchor.position.clone();
    stage.position.set(0, 0, 0);
    stage.quaternion.identity();
    anchor.position.set(0, 0, 0);
    stage.updateMatrixWorld(true);
    kind = placementKind(next, 1);
    const measured = measure(model, isGroundGuess(next));
    span = Math.max(measured.x, measured.y, measured.z, 1e-4);
    box = measured;
    kind = placementKind(next, span);
    if (kind === "ground" && !isGroundGuess(next)) {
      const again = measure(model, true);
      span = Math.max(again.x, again.y, again.z, 1e-4);
      box = again;
    }
    stage.position.copy(savedPos);
    stage.quaternion.copy(savedQuat);
    anchor.position.copy(savedAnchor);
    real = true;
    userScale = 1;
    craft = next;
    restOrientation();
    glbUrl = url;
    poseForMode(true);
    applyScale();
    if (next && next.id) updateChallenge({ type: "visit", craftId: next.id });
    dirty = true;
  }

  function isGroundGuess(next) {
    return placementKind(next, 1) === "ground";
  }

  async function go(delta) {
    if (loading || !fleet) return;
    const next = neighborCraft(fleet, craft && craft.id, delta);
    if (!next || (craft && next.id === craft.id)) return;
    loading = true;
    dirty = true;
    try {
      const url = await resolveGlb(fleet, next, "");
      await mount(next, url);
      if (onCraft) await onCraft(next);
    } catch {
      dirty = true;
    } finally {
      loading = false;
      dirty = true;
      drawPanel();
    }
  }

  function resetTransform() {
    real = true;
    userScale = 1;
    restOrientation();
    applyScale();
    poseForMode(false);
    dirty = true;
  }

  function press(id, ctrlIndex) {
    if (!pressedOnce) { pressedOnce = true; dirty = true; }
    if (mpLocked && (String(id).startsWith("speed-") || id === "next" || id === "prev" || id === "reset")) { dirty = true; return; }
    pressedId = id;
    pressedUntil = performance.now() + 80;
    if (ctrlIndex != null) pulseHaptic(ctrlIndex);

    if (id === "challenge") {
      panelView = "challenge";
      dirty = true;
      drawPanel();
      return;
    }
    if (id === "challenge-close") {
      panelView = "craft";
      dirty = true;
      drawPanel();
      return;
    }
    if (id === "challenge-reset") {
      clearChallengeState(store);
      challenge = createChallengeState(craft ? craft.id : null);
      saveChallengeState(store, challenge);
      if (onChallenge) onChallenge(challenge);
      dirty = true;
      drawPanel();
      return;
    }
    if (id === "quiz-saturn-v" || id === "quiz-iss") {
      updateChallenge({ type: "answerQuiz", choice: id.slice(5) });
      drawPanel();
      return;
    }
    if (id && String(id).startsWith("speed-")) {
      const n = Number(String(id).slice(6));
      if (Number.isFinite(n) && n > 0) setTimeScale(n);
      dirty = true;
      return;
    }
    if (id === "exit" && session) { session.end(); return; }
    if (id === "reset") { resetTransform(); drawPanel(); return; }
    if (id === "real") {
      real = !real;
      userScale = 1;
      restOrientation();
      applyScale();
      poseForMode(false);
      updateChallenge({ type: "toggleScale" });
      drawPanel();
      return;
    }
    if (id === "closer") {
      distGoal = stepDistance(distGoal, -1, limits());
      pulseVignette(0.35);
      updateChallenge({ type: "moveDistance" });
      return;
    }
    if (id === "farther") {
      distGoal = stepDistance(distGoal, 1, limits());
      pulseVignette(0.35);
      updateChallenge({ type: "moveDistance" });
      return;
    }
    if (id === "next") go(1);
    if (id === "prev") go(-1);
  }

  function readStick() {
    if (!input) return { x: 0, y: 0 };
    let x = 0;
    let y = 0;
    for (const st of input.ctrl) {
      const gp = st.source && st.source.gamepad;
      if (!gp || gp.axes.length < 4) continue;
      if (Math.abs(gp.axes[2]) > Math.abs(x)) x = gp.axes[2];
      if (Math.abs(gp.axes[3]) > Math.abs(y)) y = gp.axes[3];
    }
    return { x, y };
  }

  function applyGrab() {
    if (!input || pointingAtPanel) {
      grabQ[0] = grabQ[1] = null;
      pinch = 0;
      return;
    }
    const hands = input.ctrl.filter((st) => st.squeeze && st.grip);
    if (hands.length >= 2) {
      hands[0].grip.getWorldPosition(_a);
      hands[1].grip.getWorldPosition(_b);
      const dist = _a.distanceTo(_b);
      if (pinch > 0.05 && dist > 0.05) {
        userScale = clampScale(userScale * (dist / pinch), gapLimit());
        applyScale();
      }
      pinch = dist;
      grabQ[0] = grabQ[1] = null;
      return;
    }
    pinch = 0;
    input.ctrl.forEach((st, i) => {
      if (!st.squeeze || !st.grip) { grabQ[i] = null; return; }
      const q = st.grip.quaternion;
      if (!grabQ[i]) { grabQ[i] = q.clone(); return; }
      const turn = grabTurn(grabQ[i], q);
      grabQ[i].copy(q);
      _dq.set(turn.x, turn.y, turn.z, turn.w);
      const ang = 2 * Math.acos(Math.min(1, Math.abs(_dq.w)));
      if (ang < 0.004 || mpLocked) return;
      pivot.quaternion.premultiply(_dq);
    });
  }

  // Headset frame. The WebXR camera is left alone: no position, no turn, no zoom from this app.
  function sessionFrame(now) {
    const t = now || performance.now();
    const dt = last ? Math.min(0.05, (t - last) / 1000) : 0;
    last = t;
    if (renderer.xr.isPresenting && !placed) {
      placeFrames += 1;
      const cam = renderer.xr.getCamera();
      cam.getWorldPosition(_eye);
      if (_eye.y > 0.3 || placeFrames > 15) {
        cam.getWorldDirection(_fwd);
        placeStage(_eye, _fwd);
        placed = true;
        dirty = true;
      }
    }
    if (input) {
      pointingAtPanel = false;
      sawButton = false;
      for (const st of input.ctrl) if (st.c) st.c.updateMatrixWorld(true);
      input.update(dt);
      input.ctrl.forEach((st, i) => { if (!st.source) showAim(i, null, null); });
      if (!sawButton && hover) { hover = null; dirty = true; }
    }
    if (input) {
      input.ctrl.forEach((st, i) => {
        const gp = st.source && st.source.gamepad;
        const down = !!(gp && gp.buttons[4] && gp.buttons[4].pressed); // A (right) or X (left)
        if (down && !resetWas[i]) press("reset", i);
        resetWas[i] = down;
      });
    }
    const stick = readStick();
    const snap = snapTurnStep(stick.x, snapArmed);
    snapArmed = snap.armed;
    if (snap.yaw && !mpLocked) {
      _q.setFromAxisAngle(_up, snap.yaw);
      pivot.quaternion.premultiply(_q);
      pulseVignette(0.45);
    }
    const d = stickDelta(0, stick.y, dt);
    if (d.scale !== 1) {
      userScale = clampScale(userScale * d.scale, gapLimit());
      applyScale();
    }
    applyGrab();
    const before = distNow;
    distNow = easeDistance(distNow, distGoal, dt);
    if (distNow !== before) applyObjectPosition();
    tick(dt);
    if (dirty) drawPanel();
    mpFrame(dt, renderer.xr.getCamera());
    renderer.render(scene, camera);
  }

  function renderStereo() {
    const w = canvas.width || canvas.clientWidth || 1280;
    const h = canvas.height || canvas.clientHeight || 720;
    renderer.setPixelRatio(1);
    renderer.setSize(w, h, false);
    applyDepth();
    renderer.setScissorTest(true);
    const eyeW = Math.floor(w / 2);
    const saved = camera.position.clone();
    const look = new THREE.Vector3();
    lookAtPoint(look);
    for (let i = 0; i < 2; i++) {
      const sign = i === 0 ? -1 : 1;
      camera.position.set(sign * 0.032, eyeY, 0);
      camera.aspect = eyeW / h;
      camera.fov = 70;
      camera.lookAt(look);
      camera.updateProjectionMatrix();
      renderer.setViewport(i * eyeW, 0, eyeW, h);
      renderer.setScissor(i * eyeW, 0, eyeW, h);
      renderer.render(scene, camera);
    }
    camera.position.copy(saved);
    renderer.setScissorTest(false);
  }

  /** One full-width eye for review stills (?xrsim=1&xrview=mono): the same placement, read like a single headset eye. */
  function renderMono() {
    const w = canvas.width || canvas.clientWidth || 1280;
    const h = canvas.height || canvas.clientHeight || 720;
    renderer.setPixelRatio(1);
    renderer.setSize(w, h, false);
    applyDepth();
    const saved = camera.position.clone();
    const look = new THREE.Vector3();
    lookAtPoint(look);
    camera.position.set(0, eyeY, 0);
    camera.aspect = w / h;
    camera.fov = 70;
    camera.lookAt(look);
    camera.updateProjectionMatrix();
    renderer.setViewport(0, 0, w, h);
    renderer.render(scene, camera);
    camera.position.copy(saved);
  }

  function bindInput() {
    if (input) return;
    input = new XRInput(THREE, renderer, scene, {
      onHover(i) {
        const ray = freshRay(i);
        if (mpXr && ray && mpXr.hoverAt(ray, _raycaster)) { showAim(i, null, null); pointingAtPanel = true; return; }
        const hit = hitAt(ray);
        showAim(i, ray, hit);
        if (hit.panel) pointingAtPanel = true;
        if (hit.button) {
          sawButton = true;
          if (hit.button !== hover) { hover = hit.button; dirty = true; }
        }
        if (input) input.setRayLength(i, hit.panel ? Math.max(0.15, hit.distance) : 2.2);
      },
      onSelectStart(i) {
        const ray = freshRay(i);
        if (mpXr && ray && mpXr.select(ray, _raycaster)) return;
        const hit = hitAt(ray);
        showAim(i, ray, hit);
        pointingAtPanel = !!hit.panel;
        const decision = resolveSelect(hit);
        if (decision.rotate) return;
        if (decision.action) { press(decision.action, i); drawPanel(); }
      },
      onSelectEnd() {},
      onScrubHours() {},
      // B/Y recenters the stage and panel to the student's current seated or standing pose.
      onTogglePanel() { recenterStage(); },
    });
    // Ensure hand-tracking rays never get hidden by ns-input defaults: aims[] draws our own ray for both hands and controllers.
    for (const st of input.ctrl) {
      if (st.ray) st.ray.visible = false;
    }
  }

  function setReal(on) {
    real = on !== false;
    userScale = 1;
    restOrientation();
    applyScale();
    poseForMode(true);
    dirty = true;
  }

  async function run() {
    const xrOpts = { optionalFeatures: ["local-floor", "local", "bounded-floor", "hand-tracking"] };
    const got = mp ? await mp.requestSession(xrOpts) : { session: await navigator.xr.requestSession("immersive-vr", xrOpts), mode: "immersive-vr" };
    const next = got.session;
    xrMode = got.mode;
    session = next;
    let endResolve;
    const ended = new Promise((resolve) => { endResolve = resolve; });
    next.addEventListener("end", () => {
      renderer.setAnimationLoop(null);
      canvas.classList.remove("is-on");
      placed = false;
      placeFrames = 0;
      session = null;
      xrMode = null;
      if (mpXr && mpXr.passthrough.on) mpXr.passthrough.setPassthrough(false);
      if (onEnd) { try { onEnd(); } catch { /* ignore */ } }
      endResolve();
    });
    // Prefer local-floor; fall back to local if the device rejects local-floor.
    try {
      renderer.xr.setReferenceSpaceType("local-floor");
      await renderer.xr.setSession(next);
    } catch {
      try {
        renderer.xr.setReferenceSpaceType("local");
        await renderer.xr.setSession(next);
      } catch (err) {
        try { await next.end(); } catch { /* already ending */ }
        throw err;
      }
    }
    canvas.classList.add("is-on");
    bindInput();
    ensureMp();
    placed = false;
    placeFrames = 0;
    last = 0;
    loading = true;
    real = true;
    panelView = "craft";
    dirty = true;
    try {
      await Promise.all([
        document.fonts.load("600 44px Inter"),
        document.fonts.load("700 62px Inter"),
        document.fonts.load("500 44px Inter"),
      ]);
    } catch { /* system font */ }
    drawPanel();
    renderer.setAnimationLoop(sessionFrame);
    try {
      const url = await resolveGlb(fleet, craft, glbUrl);
      await mount(craft, url);
    } catch {
      loading = false;
      dirty = true;
    }
    loading = false;
    dirty = true;
    drawPanel();
    await ended;
  }

  function start(opts) {
    if (running) return running;
    fleet = opts.fleet;
    onCraft = opts.onCraft || null;
    onEnd = opts.onEnd || null;
    onChallenge = opts.onChallenge || null;
    if (opts.mp) mp = opts.mp;
    if (opts.mpLocked != null) mpLocked = !!opts.mpLocked;
    craft = opts.craft;
    glbUrl = opts.glbUrl || "";
    real = true;
    running = run().finally(() => { running = null; });
    return running;
  }

  // ---------- Class Session hooks (inert without a session) ----------
  const _mpE = new THREE.Euler(), _mpQ = new THREE.Quaternion();
  const restYaw = () => (real && kind === "ground" ? 0 : REST_YAW);
  const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  function getYaw() { _mpE.setFromQuaternion(pivot.quaternion, "YXZ"); return wrapA(_mpE.y - restYaw()); }
  function setYaw(y) { if (Math.abs(wrapA(getYaw() - y)) < 0.006) return; pivot.quaternion.setFromAxisAngle(_up, restYaw() + y); dirty = true; }
  async function showCraft(next) {
    if (!next || (craft && craft.id === next.id) || !fleet) return;
    loading = true; dirty = true;
    try { await mount(next, await resolveGlb(fleet, next, "")); } catch { /* the panel still works */ }
    loading = false; dirty = true; drawPanel();
  }
  const floorSwitch = { get visible() { return !floorHidden; }, set visible(v) { floorHidden = !v; applyObjectPosition(); } };
  function mpAnchor() { _mpE.setFromQuaternion(stage.quaternion, "YXZ"); return { x: stage.position.x, y: stage.position.y, z: stage.position.z, yaw: _mpE.y }; }
  async function ensureMp() {
    if (!mp || mpXr || mpLoading || !mp.boot.rt) return;
    mpLoading = true;
    try {
      mpXr = await mp.attachXr(THREE, {
        renderer, scene, camera, anchor: mpAnchor, environment: () => [floorSwitch], peerRing: mp.adapter.peerRing, backdropColor: PAL.bgHex,
        hudFollow: () => { stage.updateMatrixWorld(true); _mpE.setFromQuaternion(stage.getWorldQuaternion(_mpQ), "YXZ"); const p = new THREE.Vector3(panelMesh.position.x - PANEL_M_W / 2 + 0.21, panelMesh.position.y + PANEL_M_H / 2 + 0.079 + 0.08, panelMesh.position.z).applyMatrix4(stage.matrixWorld); return { pos: p.toArray(), yaw: _mpE.y, pitch: 0 }; },
        isAr: () => xrMode === "immersive-ar", reducedMotion: () => reducedMotion(),
        hands: () => (input ? input.ctrl.map((st) => (st.source && st.c ? st.c.getWorldPosition(new THREE.Vector3()) : null)) : [null, null])
      });
    } catch (e) { console.warn("Spaceships: Class Session layer unavailable", e); }
    mpLoading = false;
  }
  function mpFrame(dt, cam) {
    if (mp && !mpXr && !mpLoading && mp.boot.rt) ensureMp();
    if (!arGuard && xrMode === "immersive-ar" && mp) arGuard = mp.arGuard(THREE, scene);
    if (arGuard) arGuard(xrMode === "immersive-ar" && !mpXr);
    if (mpXr) mpXr.frame(dt, cam);
  }
  function sceneStats() {
    if (mpXr) mpXr.frame(1 / 72, camera);
    renderer.render(scene, camera);
    const info = renderer.info, seen = new Set(), mpG = scene.getObjectByName("vr-mp"); let bytes = 0;
    scene.traverse((o) => { if (mpG && (o === mpG || o.parent === mpG)) return; for (const m of [].concat(o.material || [])) for (const t of [m.map, m.emissiveMap, m.normalMap, m.roughnessMap, m.metalnessMap]) if (t && t.image && !seen.has(t)) { seen.add(t); const mip = t.generateMipmaps && t.minFilter !== THREE.LinearFilter && t.minFilter !== THREE.NearestFilter; bytes += (t.image.width || 0) * (t.image.height || 0) * 4 * (mip ? 4 / 3 : 1); } });
    const mpS = mpXr ? mpXr.stats() : null;
    return { drawCalls: info.render.calls, triangles: info.render.triangles, textureMB: +(bytes / 1048576).toFixed(2), mp: mpS, totalTextureMiB: +((bytes + (mpS ? mpS.vramBytes : 0)) / 1048576).toFixed(2) };
  }

  return {
    start, mount, setReal, placePreview, drawPanel, renderStereo, renderMono, lookAtPoint,
    tick, advanceSpin, press, recenterStage,
    camera, renderer, scene,
    getYaw, setYaw, showCraft, sceneStats,
    setFleet(f) { fleet = f; },
    setOnCraft(fn) { onCraft = fn || null; },
    useMp(lab) { mp = lab; return ensureMp(); },
    mpFrame(dt) { mpFrame(dt, camera); },
    setMpLocked(on) { mpLocked = !!on; dirty = true; },
    get mpXr() { return mpXr; },
    get presenting() { return !!session; },
    get craftId() { return craft ? craft.id : null; },
    get pose() { return pose; },
    get real() { return real; },
    get panelView() { return panelView; },
    get challenge() { return challenge; },
  };
}

let live = null;

export function liveViewer() { return live; }

export async function startSpaceshipVR(opts) {
  const canvas = ensureCanvas();
  if (!live) live = createViewer(canvas);
  return live.start(opts);
}

// One stereo/mono frame of the same placement the headset uses. For checks without a Quest.
export async function renderSpaceshipPreview(canvas, opts) {
  const viewer = createViewer(canvas);
  viewer.setFleet(opts.fleet);
  viewer.setOnCraft(opts.onCraft || null);
  try {
    await Promise.all([
      document.fonts.load("600 44px Inter"),
      document.fonts.load("700 62px Inter"),
      document.fonts.load("500 44px Inter"),
    ]);
  } catch { /* system font */ }
  const url = await resolveGlb(opts.fleet, opts.craft, opts.glbUrl);
  await viewer.mount(opts.craft, url);
  if (opts.classroom) viewer.setReal(false);
  if (opts.timeScale) setTimeScale(opts.timeScale);
  if (opts.advance) viewer.advanceSpin(opts.advance);
  if (opts.mission) viewer.press("challenge");
  viewer.placePreview();
  viewer.drawPanel();
  viewer.renderStereo();
  return viewer;
}
