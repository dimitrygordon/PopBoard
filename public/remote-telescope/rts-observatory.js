// Three.js r170 Observatory Diorama (Exterior + Interior Dome Bay + optional WebXR VR + 2D SVG fallback).
import * as THREE from "../vendor/three/three.module.min.js";
import { GLTFLoader } from "../vendor/three/GLTFLoader.js";
import { OrbitControls } from "../vendor/three/OrbitControls.js";
import {
  OBS_STATES,
  createObservatorySM,
  transitionSM,
  stepSM,
  clampAltitudeDeg,
} from "./rts-observatory-sm.js";

const REQUIRED_NODES = [
  "Dome_Rotating",
  "Dome_Shutter_Left",
  "Dome_Shutter_Right",
  "Telescope_Mount",
  "Telescope_Tube",
  "Sky_Beam",
];

const MAX_SHUTTER_RAD = THREE.MathUtils.degToRad(24);
const MAX_INT_SHUTTER_RAD = THREE.MathUtils.degToRad(30);
const INTERIOR_NODES = [
  "VR_Spawn",
  "Interior_Dome_Rotating",
  "Interior_Shutter_Left",
  "Interior_Shutter_Right",
  "Interior_Telescope_Mount",
  "Interior_Telescope_Tube",
  "Interior_Sky_Beam",
];

function createSkyBackdrop() {
  const geo = new THREE.SphereGeometry(90, 32, 20);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uZenith:  { value: new THREE.Color("#151124") },
      uMid:     { value: new THREE.Color("#282140") },
      uHorizon: { value: new THREE.Color("#D9825B") },
      uGlow:    { value: new THREE.Color("#E89D72") },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uZenith;
      uniform vec3 uMid;
      uniform vec3 uHorizon;
      uniform vec3 uGlow;
      varying vec3 vWorldPos;
      void main() {
        vec3 d = normalize(vWorldPos);
        float h = clamp(d.y * 0.5 + 0.5, 0.0, 1.0);
        vec3 col = mix(uHorizon, uMid, smoothstep(0.38, 0.62, h));
        col = mix(col, uZenith, smoothstep(0.58, 0.88, h));
        float band = exp(-pow((d.y + 0.06) * 5.2, 2.0));
        col = mix(col, uGlow, band * 0.35);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  return new THREE.Mesh(geo, mat);
}

function createStarfield() {
  const count = 420;
  const pos = new Float32Array(count * 3);
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < count; i++) {
    const theta = rand() * Math.PI * 2;
    const phi = Math.acos(0.05 + rand() * 0.95);
    const r = 72;
    pos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    pos[i * 3 + 1] = r * Math.cos(phi);
    pos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({
    color: 0xf5ecd8,
    size: 0.55,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });
  return new THREE.Points(geo, mat);
}

/** Procedural 1m-scale Interior Dome Bay fallback (matches Angelo's pivot contract & VR_Spawn anchor). */
function buildProceduralInterior() {
  const group = new THREE.Group();
  group.name = "Interior_Procedural_Root";

  // Floor deck (radius 5.2m)
  const floorMat = new THREE.MeshStandardMaterial({ color: 0x1a1d2a, roughness: 0.85, metalness: 0.15 });
  const floor = new THREE.Mesh(new THREE.CylinderGeometry(5.2, 5.2, 0.2, 32), floorMat);
  floor.position.y = -0.1;
  group.add(floor);

  // Warm perimeter floor glow ring
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xf2b880, transparent: true, opacity: 0.45 });
  const ring = new THREE.Mesh(new THREE.RingGeometry(4.6, 4.72, 48), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.01;
  group.add(ring);

  // Lower cylindrical drum wall with terracotta band
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x262338, roughness: 0.75, side: THREE.BackSide });
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(5.2, 5.2, 2.8, 32, 1, true), wallMat);
  wall.position.y = 1.4;
  group.add(wall);

  const bandMat = new THREE.MeshStandardMaterial({ color: 0xd9825b, roughness: 0.65, side: THREE.BackSide });
  const band = new THREE.Mesh(new THREE.CylinderGeometry(5.16, 5.16, 0.36, 32, 1, true), bandMat);
  band.position.y = 2.55;
  group.add(band);

  // Concrete + steel central telescope pier
  const pierMat = new THREE.MeshStandardMaterial({ color: 0x3a374e, roughness: 0.7, metalness: 0.25 });
  const pier = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.75, 1.5, 16), pierMat);
  pier.position.y = 0.75;
  group.add(pier);

  // Interior rotating dome shell (open slit facing -Z) + shutters + mount + tube + sky beam
  const domeRot = new THREE.Group();
  domeRot.name = "Dome_Rotating";
  domeRot.position.set(0, 2.8, 0);
  group.add(domeRot);

  // Left & right dome shell hemispheres leaving a viewing slit along -Z
  const domeMat = new THREE.MeshStandardMaterial({ color: 0x342f48, roughness: 0.72, side: THREE.DoubleSide });
  const shellL = new THREE.Mesh(new THREE.SphereGeometry(5.15, 24, 16, 0.26, Math.PI - 0.26, 0, Math.PI * 0.5), domeMat);
  shellL.rotation.y = Math.PI * 0.5;
  domeRot.add(shellL);
  const shellR = new THREE.Mesh(new THREE.SphereGeometry(5.15, 24, 16, Math.PI, Math.PI - 0.26, 0, Math.PI * 0.5), domeMat);
  shellR.rotation.y = Math.PI * 0.5;
  domeRot.add(shellR);

  // Concentric shutters
  const shutMat = new THREE.MeshStandardMaterial({ color: 0xe6d9be, roughness: 0.65, side: THREE.DoubleSide });
  const shutL = new THREE.Group();
  shutL.name = "Dome_Shutter_Left";
  const shutLMesh = new THREE.Mesh(new THREE.SphereGeometry(5.05, 12, 12, 0, 0.28, 0, Math.PI * 0.5), shutMat);
  shutLMesh.rotation.y = Math.PI * 0.5;
  shutL.add(shutLMesh);
  domeRot.add(shutL);

  const shutR = new THREE.Group();
  shutR.name = "Dome_Shutter_Right";
  const shutRMesh = new THREE.Mesh(new THREE.SphereGeometry(5.05, 12, 12, -0.28, 0.28, 0, Math.PI * 0.5), shutMat);
  shutRMesh.rotation.y = Math.PI * 0.5;
  shutR.add(shutRMesh);
  domeRot.add(shutR);

  // Fork mount + tube
  const mount = new THREE.Group();
  mount.name = "Telescope_Mount";
  mount.position.set(0, -1.2, 0);
  const yokeMat = new THREE.MeshStandardMaterial({ color: 0xe89d72, roughness: 0.5, metalness: 0.35 });
  const basePlate = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.65, 0.22, 16), yokeMat);
  mount.add(basePlate);
  const armL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.35, 0.28), yokeMat);
  armL.position.set(-0.68, 0.72, 0);
  mount.add(armL);
  const armR = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.35, 0.28), yokeMat);
  armR.position.set(0.68, 0.72, 0);
  mount.add(armR);
  domeRot.add(mount);

  const tube = new THREE.Group();
  tube.name = "Telescope_Tube";
  tube.position.set(0, 1.2, 0);
  const tubeMat = new THREE.MeshStandardMaterial({ color: 0xf5ecd8, roughness: 0.45, metalness: 0.2 });
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.46, 2.7, 20), tubeMat);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.z = -0.5;
  tube.add(barrel);
  const trim = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.26, 20), new THREE.MeshStandardMaterial({ color: 0xd9825b }));
  trim.rotation.x = Math.PI / 2;
  trim.position.z = -1.45;
  tube.add(trim);
  mount.add(tube);

  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xf5ecd8,
    transparent: true,
    opacity: 0.28,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.36, 12, 16, 1, true), beamMat);
  beam.name = "Sky_Beam";
  beam.rotation.x = Math.PI / 2;
  beam.position.z = -7.8;
  tube.add(beam);

  // VR_Spawn anchor on the dome bay floor
  const vrSpawn = new THREE.Object3D();
  vrSpawn.name = "VR_Spawn";
  vrSpawn.position.set(0, 0, 3.4);
  group.add(vrSpawn);

  // Warm interior work light
  const bayLight = new THREE.PointLight(0xf2b880, 1.4, 14);
  bayLight.position.set(2.4, 2.2, 2.6);
  group.add(bayLight);

  return { group, beamMat };
}

function renderFallbackSvg(container) {
  container.innerHTML = `
    <div class="rts-svg-fallback" role="img" aria-label="2D Observatory Fallback View">
      <svg viewBox="0 0 800 500" width="100%" height="100%" preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id="rtsFbSky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#151124"/>
            <stop offset="56%" stop-color="#282140"/>
            <stop offset="86%" stop-color="#D9825B"/>
            <stop offset="100%" stop-color="#E89D72"/>
          </linearGradient>
          <linearGradient id="rtsFbBeam" x1="0" y1="1" x2="0" y2="0">
            <stop offset="0%" stop-color="#F5ECD8" stop-opacity="0.45"/>
            <stop offset="100%" stop-color="#F5ECD8" stop-opacity="0"/>
          </linearGradient>
        </defs>
        <rect width="800" height="500" fill="url(#rtsFbSky)"/>
        <g id="fbIsland" transform="translate(400, 345)">
          <polygon points="-210,20 -130,-14 140,-10 210,24 130,86 -120,90" fill="#46252B"/>
          <polygon points="-195,18 -110,-22 125,-18 195,22 0,34" fill="#7D4334"/>
          <g id="fbBeamGroup" opacity="0.85">
            <polygon points="-8,-92 8,-92 42,-360 -42,-360" fill="url(#rtsFbBeam)"/>
          </g>
          <rect x="-78" y="-68" width="128" height="72" rx="4" fill="#E6D9BE" stroke="#2B1D24" stroke-width="2"/>
          <rect x="-78" y="-56" width="128" height="12" fill="#D9825B"/>
          <path d="M-78,-68 A64,62 0 0,1 50,-68 Z" fill="#F5ECD8" stroke="#2B1D24" stroke-width="2"/>
          <rect id="fbSlit" x="-26" y="-128" width="24" height="62" rx="6" fill="#151124"/>
          <g id="fbTube" transform="translate(-14, -92) rotate(-35)">
            <rect x="-8" y="-44" width="16" height="48" rx="3" fill="#2B3248" stroke="#F5ECD8" stroke-width="1.5"/>
          </g>
        </g>
      </svg>
    </div>
  `;
  return {
    update(sm) {
      const slit = container.querySelector("#fbSlit");
      const tube = container.querySelector("#fbTube");
      const beam = container.querySelector("#fbBeamGroup");
      if (slit) slit.setAttribute("width", String(Math.round(2 + sm.shutterOpen * 26)));
      const tilt = -(90 - sm.altDeg);
      if (tube) tube.setAttribute("transform", `translate(-14, -92) rotate(${tilt.toFixed(1)})`);
      const showBeam = sm.shutterOpen > 0.6 && (sm.state === OBS_STATES.TRACKING || sm.state === OBS_STATES.EXPOSING || sm.state === OBS_STATES.IDLE_OPEN);
      if (beam) {
        beam.setAttribute("opacity", showBeam ? (sm.state === OBS_STATES.EXPOSING ? "0.95" : "0.55") : "0");
        beam.setAttribute("transform", `translate(-14, -92) rotate(${tilt.toFixed(1)}) translate(14, 92)`);
      }
    },
  };
}

export function createObservatoryViewport({
  container,
  posterEl,
  modelUrl = "remote-telescope/models/observatory.glb",
  interiorModelUrl = "remote-telescope/models/observatory_interior.glb",
  forceFallback = false,
  onStateChange = () => {},
  onVrSupport = () => {},
}) {
  let mode = "preview";
  let viewMode = "exterior"; // "exterior" | "interior"
  let sm = createObservatorySM({ state: OBS_STATES.CLOSED, shutterOpen: 0, azDeg: 142, altDeg: 58 });
  let usingFallback = false;
  let fallbackApi = null;
  let destroyed = false;
  let lastTs = 0;
  let elapsed = 0;

  const reducedMotionMq = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : { matches: false };
  const isReduced = () => !!reducedMotionMq.matches;

  const debugInfo = {
    mode: () => mode,
    viewMode: () => viewMode,
    usingFallback: () => usingFallback,
    pivotsFound: [],
    missingPivots: [],
    interiorReady: false,
    interiorPivotsFound: [],
    interiorMissingPivots: [],
    sm: () => ({ ...sm }),
    loaded: false,
  };
  window.__RTS_DEBUG__ = debugInfo;

  let renderer = null;
  let scene = null;
  let camera = null;
  let vrRig = null;
  let controls = null;
  let exteriorRoot = null;
  let interiorRoot = null;
  let extNodes = {};
  let intNodes = {};
  let extBeamMat = null;
  let intBeamMat = null;
  let interiorLoaded = false;

  function activateFallback() {
    if (usingFallback) return;
    usingFallback = true;
    debugInfo.loaded = true;
    if (posterEl) posterEl.classList.add("is-hidden");
    if (renderer && renderer.domElement && renderer.domElement.parentNode) {
      renderer.setAnimationLoop(null);
      renderer.domElement.parentNode.removeChild(renderer.domElement);
      renderer.dispose();
      renderer = null;
    }
    fallbackApi = renderFallbackSvg(container);
    fallbackApi.update(sm);
  }

  function applyPoseToSet(nodeSet, bMat, azDeg, altDeg, shutterOpen, beamVisible, beamOpacity, maxShutRad = MAX_SHUTTER_RAD) {
    const dome = nodeSet.Dome_Rotating || nodeSet.Interior_Dome_Rotating;
    const shutL = nodeSet.Dome_Shutter_Left || nodeSet.Interior_Shutter_Left;
    const shutR = nodeSet.Dome_Shutter_Right || nodeSet.Interior_Shutter_Right;
    const tube = nodeSet.Telescope_Tube || nodeSet.Interior_Telescope_Tube;
    const beam = nodeSet.Sky_Beam || nodeSet.Interior_Sky_Beam;
    if (dome) dome.rotation.y = -THREE.MathUtils.degToRad(azDeg);
    if (shutL) shutL.rotation.z = shutterOpen * maxShutRad;
    if (shutR) shutR.rotation.z = -shutterOpen * maxShutRad;
    if (tube) tube.rotation.x = THREE.MathUtils.degToRad(clampAltitudeDeg(altDeg));
    if (beam) {
      beam.visible = !!beamVisible;
      if (bMat && typeof beamOpacity === "number") {
        bMat.opacity = beamOpacity;
      }
    }
  }

  function bindInteriorNodes(root, fallbackBeamMat = null) {
    intNodes = {};
    debugInfo.interiorPivotsFound = [];
    debugInfo.interiorMissingPivots = [];
    for (const name of [...INTERIOR_NODES, ...REQUIRED_NODES]) {
      const obj = root.getObjectByName(name);
      if (obj) {
        intNodes[name] = obj;
        if (INTERIOR_NODES.includes(name) && !debugInfo.interiorPivotsFound.includes(name)) {
          debugInfo.interiorPivotsFound.push(name);
        }
      } else if (INTERIOR_NODES.includes(name) && !debugInfo.interiorMissingPivots.includes(name)) {
        debugInfo.interiorMissingPivots.push(name);
      }
    }
    intBeamMat = fallbackBeamMat;
    const beamObj = intNodes.Interior_Sky_Beam || intNodes.Sky_Beam;
    if (!intBeamMat && beamObj) {
      beamObj.traverse((child) => {
        if (child.isMesh && child.material) {
          child.material.transparent = true;
          child.material.depthWrite = false;
          intBeamMat = child.material;
        }
      });
    }
    interiorLoaded = true;
    debugInfo.interiorReady = true;
  }

  function loadInteriorModel() {
    if (interiorLoaded || !interiorRoot) return;
    if (interiorModelUrl) {
      const loader = new GLTFLoader();
      loader.load(
        interiorModelUrl,
        (gltf) => {
          if (destroyed) return;
          interiorRoot.clear();
          interiorRoot.add(gltf.scene);
          bindInteriorNodes(gltf.scene);
        },
        undefined,
        () => {
          const proc = buildProceduralInterior();
          interiorRoot.clear();
          interiorRoot.add(proc.group);
          bindInteriorNodes(proc.group, proc.beamMat);
        }
      );
      return;
    }
    const proc = buildProceduralInterior();
    interiorRoot.clear();
    interiorRoot.add(proc.group);
    bindInteriorNodes(proc.group, proc.beamMat);
  }

  function positionCameraForView() {
    if (!camera || !controls) return;
    const isNarrow = (container.clientWidth || window.innerWidth) < 700;
    if (viewMode === "interior") {
      camera.position.set(0.85, 1.6, 3.85);
      controls.target.set(-1.05, 2.3, -0.55);
      controls.minDistance = 1.2;
      controls.maxDistance = 4.8;
      controls.maxPolarAngle = Math.PI * 0.68;
    } else if (mode === "sim") {
      camera.position.set(isNarrow ? 16.5 : 13.4, isNarrow ? 7.8 : 6.8, isNarrow ? 24.5 : 20.2);
      controls.target.set(0.0, isNarrow ? 1.4 : 2.1, 0);
      controls.minDistance = 8.5;
      controls.maxDistance = 28;
      controls.maxPolarAngle = Math.PI * 0.52;
    } else {
      camera.position.set(isNarrow ? 15.8 : 12.6, isNarrow ? 7.6 : 6.6, isNarrow ? 23.8 : 19.2);
      controls.target.set(0.2, 2.3, 0);
    }
    controls.update();
  }

  function initThree() {
    if (forceFallback) {
      activateFallback();
      return;
    }
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance" });
    } catch {
      activateFallback();
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth || 1280, container.clientHeight || 800);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.xr.enabled = true;
    container.appendChild(renderer.domElement);

    scene = new THREE.Scene();
    scene.add(createSkyBackdrop());
    scene.add(createStarfield());

    const hemi = new THREE.HemisphereLight(0x8e7cc3, 0xd9825b, 1.05);
    scene.add(hemi);
    const key = new THREE.DirectionalLight(0xf2b880, 1.65);
    key.position.set(14, 12, 16);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0x6ec4e8, 0.75);
    rim.position.set(-14, 8, -12);
    scene.add(rim);

    camera = new THREE.PerspectiveCamera(
      42,
      (container.clientWidth || 1280) / Math.max(1, container.clientHeight || 800),
      0.1,
      200
    );
    vrRig = new THREE.Group();
    vrRig.add(camera);
    scene.add(vrRig);

    controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.enablePan = false;
    controls.minPolarAngle = 0.25;
    controls.enabled = mode === "sim";
    positionCameraForView();

    exteriorRoot = new THREE.Group();
    scene.add(exteriorRoot);

    interiorRoot = new THREE.Group();
    interiorRoot.visible = false;
    scene.add(interiorRoot);

    const loader = new GLTFLoader();
    loader.load(
      modelUrl,
      (gltf) => {
        if (destroyed || usingFallback) return;
        const root = gltf.scene;
        exteriorRoot.add(root);

        for (const name of [...REQUIRED_NODES, "Environment_Clouds"]) {
          const obj = root.getObjectByName(name);
          if (obj) {
            extNodes[name] = obj;
            if (REQUIRED_NODES.includes(name)) debugInfo.pivotsFound.push(name);
          } else if (REQUIRED_NODES.includes(name)) {
            debugInfo.missingPivots.push(name);
          }
        }

        if (extNodes.Sky_Beam) {
          extNodes.Sky_Beam.traverse((child) => {
            if (child.isMesh && child.material) {
              child.material.transparent = true;
              child.material.depthWrite = false;
              extBeamMat = child.material;
            }
          });
        }

        debugInfo.loaded = true;
        if (posterEl) posterEl.classList.add("is-hidden");
      },
      undefined,
      () => {
        activateFallback();
      }
    );

    renderer.setAnimationLoop(tick);
  }

  function resize() {
    if (!renderer || !camera) return;
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  }

  function tick(ts) {
    if (destroyed || !renderer || !scene || !camera) return;
    if (document.hidden && !renderer.xr.isPresenting) {
      lastTs = ts;
      return;
    }
    const dt = lastTs ? Math.min(0.1, (ts - lastTs) / 1000) : 0.016;
    lastTs = ts;
    elapsed += dt;

    const reduced = isReduced();

    if (mode === "preview" && viewMode === "exterior") {
      if (exteriorRoot) {
        exteriorRoot.position.y = reduced ? 0 : Math.sin(elapsed * 0.72) * 0.16;
      }
      if (extNodes.Environment_Clouds && !reduced) {
        extNodes.Environment_Clouds.rotation.y += dt * 0.045;
      }
      const previewAz = reduced ? 148 : 148 + Math.sin(elapsed * 0.24) * 44;
      const previewAlt = reduced ? 56 : 56 + Math.cos(elapsed * 0.31) * 10;
      const beamAlpha = reduced ? 0.55 : 0.48 + Math.sin(elapsed * 1.4) * 0.12;
      applyPoseToSet(extNodes, extBeamMat, previewAz, previewAlt, 0.96, true, beamAlpha);
      if (controls && !renderer.xr.isPresenting) controls.update();
      renderer.render(scene, camera);
      return;
    }

    if (exteriorRoot && viewMode === "exterior") {
      exteriorRoot.position.y = reduced ? 0 : Math.sin(elapsed * 0.55) * 0.06;
    }
    if (extNodes.Environment_Clouds && !reduced) {
      extNodes.Environment_Clouds.rotation.y += dt * 0.025;
    }

    const prevState = sm.state;
    sm = stepSM(sm, dt, { reducedMotion: reduced });
    if (sm.state !== prevState) onStateChange(sm);

    const beamOn =
      sm.shutterOpen > 0.65 &&
      (sm.state === OBS_STATES.TRACKING || sm.state === OBS_STATES.EXPOSING || sm.state === OBS_STATES.IDLE_OPEN);
    const beamAlpha =
      sm.state === OBS_STATES.EXPOSING
        ? reduced
          ? 0.78
          : 0.68 + Math.sin(elapsed * 5.0) * 0.18
        : 0.38;

    applyPoseToSet(extNodes, extBeamMat, sm.azDeg, sm.altDeg, sm.shutterOpen, beamOn, beamAlpha);
    if (interiorLoaded) {
      applyPoseToSet(intNodes, intBeamMat, sm.azDeg, sm.altDeg, sm.shutterOpen, beamOn, beamAlpha, MAX_INT_SHUTTER_RAD);
    }

    if (controls && !renderer.xr.isPresenting) controls.update();
    renderer.render(scene, camera);
  }

  // Optional WebXR VR capability probe (only shows Enter VR button when truly supported)
  async function checkVrSupport() {
    try {
      if (navigator.xr && typeof navigator.xr.isSessionSupported === "function") {
        const supported = await navigator.xr.isSessionSupported("immersive-vr");
        onVrSupport(!!supported);
        return;
      }
    } catch {
      // ignore
    }
    onVrSupport(false);
  }

  window.addEventListener("resize", resize);
  initThree();
  checkVrSupport();

  return {
    setMode(nextMode) {
      mode = nextMode;
      if (controls) controls.enabled = mode === "sim";
      positionCameraForView();
    },
    setViewMode(nextView) {
      viewMode = nextView === "interior" ? "interior" : "exterior";
      if (viewMode === "interior") loadInteriorModel();
      if (exteriorRoot) exteriorRoot.visible = viewMode === "exterior";
      if (interiorRoot) interiorRoot.visible = viewMode === "interior";
      positionCameraForView();
    },
    async enterVR() {
      if (!renderer || !navigator.xr) return false;
      this.setViewMode("interior");
      const spawn = intNodes.VR_Spawn;
      if (vrRig && spawn) {
        vrRig.position.copy(spawn.position);
        vrRig.rotation.y = THREE.MathUtils.degToRad(16);
      } else if (vrRig) {
        vrRig.position.set(0.85, 0, 3.85);
        vrRig.rotation.y = THREE.MathUtils.degToRad(16);
      }
      try {
        const session = await navigator.xr.requestSession("immersive-vr", {
          optionalFeatures: ["local-floor"],
        });
        await renderer.xr.setSession(session);
        return true;
      } catch {
        return false;
      }
    },
    send(event) {
      const prevState = sm.state;
      sm = transitionSM(sm, event);
      if (isReduced()) {
        for (let i = 0; i < 4; i++) {
          if (
            sm.state === OBS_STATES.OPENING ||
            sm.state === OBS_STATES.SLEWING ||
            sm.state === OBS_STATES.CLOSING ||
            sm.state === OBS_STATES.EXPOSING ||
            sm.state === OBS_STATES.WEATHER_LOCKED
          ) {
            sm = stepSM(sm, 10, { reducedMotion: true });
          }
        }
      }
      if (sm.state !== prevState) onStateChange(sm);
      if (usingFallback && fallbackApi) fallbackApi.update(sm);
    },
    getSM: () => ({ ...sm }),
    destroy() {
      destroyed = true;
      window.removeEventListener("resize", resize);
      if (renderer) {
        renderer.setAnimationLoop(null);
        renderer.dispose();
      }
    },
  };
}
