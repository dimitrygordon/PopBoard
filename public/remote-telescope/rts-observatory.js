// Three.js r170 Observatory Diorama (Exterior + Interior Dome Bay + Stylized/HyperReal PBR + WebXR VR + 2D SVG fallback).
import * as THREE from "../vendor/three/three.module.min.js";
import { GLTFLoader } from "../vendor/three/GLTFLoader.js";
import { MeshoptDecoder } from "../vendor/three/meshopt_decoder.mjs";
import { createRtsVrHud } from "./rts-vr-hud.js";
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

const SKY_PALETTES = {
  stylized: {
    zenith: "#151124",
    mid: "#282140",
    horizon: "#D9825B",
    glow: "#E89D72",
  },
  hyperreal: {
    zenith: "#070910",
    mid: "#0D111C",
    horizon: "#2B1F1E",
    glow: "#7C4828",
  },
};

function createSkyBackdrop() {
  const geo = new THREE.SphereGeometry(90, 32, 20);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uZenith: { value: new THREE.Color(SKY_PALETTES.stylized.zenith) },
      uMid: { value: new THREE.Color(SKY_PALETTES.stylized.mid) },
      uHorizon: { value: new THREE.Color(SKY_PALETTES.stylized.horizon) },
      uGlow: { value: new THREE.Color(SKY_PALETTES.stylized.glow) },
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

/** Zero-dependency procedural RoomEnvironment matching Three.js r170 RoomEnvironment for PBR metallic reflections. */
function createProceduralRoomEnvironment() {
  const envScene = new THREE.Scene();
  const geometry = new THREE.BoxGeometry();
  geometry.deleteAttribute("uv");

  const roomMaterial = new THREE.MeshStandardMaterial({ side: THREE.BackSide });
  const boxMaterial = new THREE.MeshStandardMaterial();
  const mainLight = new THREE.PointLight(0xffffff, 5.0, 28, 2);
  mainLight.position.set(0.418, 16.199, 0.3);
  envScene.add(mainLight);

  const room = new THREE.Mesh(geometry, roomMaterial);
  room.position.set(-0.757, 13.219, 0.717);
  room.scale.set(31.713, 28.305, 28.591);
  envScene.add(room);

  const boxes = [
    { pos: [-10.906, 2.009, 1.846], rot: [0, -0.195, 0], scale: [2.328, 7.905, 4.651] },
    { pos: [-5.607, -0.754, -0.758], rot: [0, 0.994, 0], scale: [1.97, 1.534, 3.955] },
    { pos: [6.167, 0.857, 7.803], rot: [0, 0.561, 0], scale: [3.927, 6.285, 3.687] },
    { pos: [-2.017, 0.018, 6.124], rot: [0, 0.333, 0], scale: [2.002, 4.566, 2.064] },
    { pos: [2.291, -0.756, -2.621], rot: [0, -0.286, 0], scale: [1.546, 1.552, 1.496] },
    { pos: [-2.193, -0.369, -5.547], rot: [0, 0.516, 0], scale: [3.875, 3.487, 2.986] },
  ];
  for (const b of boxes) {
    const m = new THREE.Mesh(geometry, boxMaterial);
    m.position.set(b.pos[0], b.pos[1], b.pos[2]);
    m.rotation.set(b.rot[0], b.rot[1], b.rot[2]);
    m.scale.set(b.scale[0], b.scale[1], b.scale[2]);
    envScene.add(m);
  }

  const areaLights = [
    { color: 0xffffff, intensity: 17, pos: [-16.116, 14.37, 8.208], scale: [0.1, 2.428, 2.739] },
    { color: 0xffd2a1, intensity: 50, pos: [-16.109, 18.021, -8.207], scale: [0.1, 2.425, 2.751] },
    { color: 0xaad4ff, intensity: 17, pos: [14.904, 12.198, -1.832], scale: [0.15, 4.265, 6.331] },
    { color: 0xffffff, intensity: 43, pos: [-0.462, 8.89, 14.52], scale: [4.38, 5.441, 0.088] },
    { color: 0xcfe2ff, intensity: 20, pos: [3.235, 11.486, -12.541], scale: [2.5, 2.0, 0.1] },
    { color: 0xffffff, intensity: 100, pos: [0.0, 20.0, 0.0], scale: [1.0, 0.1, 1.0] },
  ];
  const createdMats = [roomMaterial, boxMaterial];
  for (const al of areaLights) {
    const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(al.color).multiplyScalar(al.intensity) });
    createdMats.push(mat);
    const mesh = new THREE.Mesh(geometry, mat);
    mesh.position.set(al.pos[0], al.pos[1], al.pos[2]);
    mesh.scale.set(al.scale[0], al.scale[1], al.scale[2]);
    envScene.add(mesh);
  }

  return {
    scene: envScene,
    dispose() {
      geometry.dispose();
      for (const m of createdMats) m.dispose();
    },
  };
}

/** Procedural 1m-scale Interior Dome Bay fallback (matches Angelo's pivot contract & VR_Spawn anchor). */
function buildProceduralInterior() {
  const group = new THREE.Group();
  group.name = "Interior_Procedural_Root";

  const floorMat = new THREE.MeshStandardMaterial({ color: 0x1a1d2a, roughness: 0.85, metalness: 0.15 });
  const floor = new THREE.Mesh(new THREE.CylinderGeometry(5.2, 5.2, 0.2, 32), floorMat);
  floor.position.y = -0.1;
  group.add(floor);

  const ringMat = new THREE.MeshBasicMaterial({ color: 0xf2b880, transparent: true, opacity: 0.45 });
  const ring = new THREE.Mesh(new THREE.RingGeometry(4.6, 4.72, 48), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.01;
  group.add(ring);

  const wallMat = new THREE.MeshStandardMaterial({ color: 0x262338, roughness: 0.75, side: THREE.BackSide });
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(5.2, 5.2, 2.8, 32, 1, true), wallMat);
  wall.position.y = 1.4;
  group.add(wall);

  const bandMat = new THREE.MeshStandardMaterial({ color: 0xd9825b, roughness: 0.65, side: THREE.BackSide });
  const band = new THREE.Mesh(new THREE.CylinderGeometry(5.16, 5.16, 0.36, 32, 1, true), bandMat);
  band.position.y = 2.55;
  group.add(band);

  const pierMat = new THREE.MeshStandardMaterial({ color: 0x3a374e, roughness: 0.7, metalness: 0.25 });
  const pier = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.75, 1.5, 16), pierMat);
  pier.position.y = 0.75;
  group.add(pier);

  const domeRot = new THREE.Group();
  domeRot.name = "Dome_Rotating";
  domeRot.position.set(0, 2.8, 0);
  group.add(domeRot);

  const domeMat = new THREE.MeshStandardMaterial({ color: 0x342f48, roughness: 0.72, side: THREE.DoubleSide });
  const shellL = new THREE.Mesh(new THREE.SphereGeometry(5.15, 24, 16, 0.26, Math.PI - 0.26, 0, Math.PI * 0.5), domeMat);
  shellL.rotation.y = Math.PI * 0.5;
  domeRot.add(shellL);
  const shellR = new THREE.Mesh(new THREE.SphereGeometry(5.15, 24, 16, Math.PI, Math.PI - 0.26, 0, Math.PI * 0.5), domeMat);
  shellR.rotation.y = Math.PI * 0.5;
  domeRot.add(shellR);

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

  const vrSpawn = new THREE.Object3D();
  vrSpawn.name = "VR_Spawn";
  vrSpawn.position.set(0, 0, 3.4);
  group.add(vrSpawn);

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

function makeSlot(name) {
  const root = new THREE.Group();
  root.name = name;
  root.visible = false;
  return { root, nodes: {}, beamMat: null, loaded: false, loading: false };
}

export function createObservatoryViewport({
  container,
  posterEl,
  modelUrl = "remote-telescope/models/observatory.glb",
  interiorModelUrl = "remote-telescope/models/observatory_interior.glb",
  hyperrealModelUrl = "remote-telescope/models/observatory_hyperreal.glb",
  hyperrealInteriorModelUrl = "remote-telescope/models/observatory_interior_hyperreal.glb",
  initialTheme = "stylized",
  forceFallback = false,
  calmMode = false,
  store = null,
  vrActions = null,
  onStateChange = () => {},
  onVrSupport = () => {},
  onVrSessionChange = () => {},
}) {
  let mode = "preview";
  let viewMode = "exterior"; // "exterior" | "interior"
  let activeTheme = initialTheme === "hyperreal" ? "hyperreal" : "stylized";
  let sm = createObservatorySM({ state: OBS_STATES.CLOSED, shutterOpen: 0, azDeg: 142, altDeg: 58 });
  let usingFallback = false;
  let fallbackApi = null;
  let destroyed = false;
  let lastTs = 0;
  let elapsed = 0;

  const reducedMotionMq = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : { matches: false };
  const isReduced = () => !!reducedMotionMq.matches;

  let renderer = null;
  let scene = null;
  let camera = null;
  let vrRig = null;
  let vrHud = null;
  let xrSimMode = false;
  let activeXrSession = null;
  let controls = null;
  let skyBackdrop = null;
  let exteriorRoot = null;
  let interiorRoot = null;

  let stylizedLightGroup = null;
  let hyperrealExtLightGroup = null;
  let hyperrealIntLightGroup = null;
  let hyperrealEnvRT = null;

  const extSlots = {
    stylized: makeSlot("Exterior_Stylized"),
    hyperreal: makeSlot("Exterior_HyperReal"),
  };
  const intSlots = {
    stylized: makeSlot("Interior_Stylized"),
    hyperreal: makeSlot("Interior_HyperReal"),
  };

  const debugInfo = {
    mode: () => mode,
    viewMode: () => viewMode,
    theme: () => activeTheme,
    usingFallback: () => usingFallback,
    pivotsFound: [],
    missingPivots: [],
    hyperrealLoaded: () => extSlots.hyperreal.loaded,
    hyperrealPivotsFound: [],
    hyperrealMissingPivots: [],
    interiorReady: false,
    interiorPivotsFound: [],
    interiorMissingPivots: [],
    hyperrealInteriorLoaded: () => intSlots.hyperreal.loaded,
    hyperrealInteriorPivotsFound: [],
    hyperrealInteriorMissingPivots: [],
    toneMapping: () => (renderer ? renderer.toneMapping : null),
    toneMappingExposure: () => (renderer ? renderer.toneMappingExposure : null),
    environmentIntensity: () => (scene ? scene.environmentIntensity : null),
    hasEnvironment: () => !!(scene && scene.environment),
    sm: () => ({ ...sm }),
    renderInfo: () => (renderer ? { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures } : null),
    loaded: false,
  };
  window.__RTS_DEBUG__ = debugInfo;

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

  function getHyperrealEnvTexture() {
    if (!renderer) return null;
    if (hyperrealEnvRT) return hyperrealEnvRT.texture;
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = createProceduralRoomEnvironment();
    hyperrealEnvRT = pmrem.fromScene(roomEnv.scene, 0.04);
    roomEnv.dispose();
    pmrem.dispose();
    return hyperrealEnvRT.texture;
  }

  // Weathered HyperReal pass: COLOR_0 (normalized ubyte VEC4, alpha 255) is enabled by GLTFLoader
  // automatically, and KHR_materials_ior on HR_Puddle_Water loads as MeshPhysicalMaterial with ior 1.333.
  // Per Angelo's README puddle check, pin the puddle water env reflection to full strength so the
  // glossy water mirrors the PMREM environment, cabin windows, and twilight sky at grazing angles.
  function prepareHyperrealMaterials(root) {
    let vertexColorMeshes = 0;
    let puddleMats = 0;
    root.traverse((o) => {
      if (!o.isMesh || !o.material) return;
      if (o.geometry && o.geometry.getAttribute("color")) vertexColorMeshes += 1;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        if (m.name === "HR_Puddle_Water") {
          m.envMapIntensity = 1.0;
          puddleMats += 1;
        }
      }
    });
    return { vertexColorMeshes, puddleMats };
  }

  function applyLightingAndToneMapping() {
    if (!renderer || !scene) return;
    const isHR = activeTheme === "hyperreal";
    const isInt = viewMode === "interior";

    if (isHR) {
      renderer.toneMapping =
        typeof THREE.AgXToneMapping === "number" ? THREE.AgXToneMapping : THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = isInt ? 1.2 : 1.08;
      scene.environment = getHyperrealEnvTexture();
      scene.environmentIntensity = isInt ? 0.35 : 0.45;
    } else {
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08;
      scene.environment = null;
      scene.environmentIntensity = 1.0;
    }

    if (stylizedLightGroup) stylizedLightGroup.visible = !isHR;
    if (hyperrealExtLightGroup) hyperrealExtLightGroup.visible = isHR && !isInt;
    if (hyperrealIntLightGroup) hyperrealIntLightGroup.visible = isHR && isInt;

    if (skyBackdrop && skyBackdrop.material && skyBackdrop.material.uniforms) {
      const pal = isHR ? SKY_PALETTES.hyperreal : SKY_PALETTES.stylized;
      skyBackdrop.material.uniforms.uZenith.value.set(pal.zenith);
      skyBackdrop.material.uniforms.uMid.value.set(pal.mid);
      skyBackdrop.material.uniforms.uHorizon.value.set(pal.horizon);
      skyBackdrop.material.uniforms.uGlow.value.set(pal.glow);
    }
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

  function syncSlotVisibility() {
    const other = activeTheme === "hyperreal" ? "stylized" : "hyperreal";
    const activeExtReady = extSlots[activeTheme].loaded;
    extSlots[activeTheme].root.visible = activeExtReady;
    extSlots[other].root.visible = !activeExtReady && extSlots[other].loaded;

    const activeIntReady = intSlots[activeTheme].loaded;
    intSlots[activeTheme].root.visible = activeIntReady;
    intSlots[other].root.visible = !activeIntReady && intSlots[other].loaded;

    if (exteriorRoot) exteriorRoot.visible = viewMode === "exterior";
    if (interiorRoot) interiorRoot.visible = viewMode === "interior";
  }

  function applyCurrentPoseToSlot(slot, isInterior) {
    if (!slot || !slot.loaded) return;
    const reduced = isReduced();
    if (!isInterior && mode === "preview" && viewMode === "exterior") {
      const previewAz = reduced ? 148 : 148 + Math.sin(elapsed * 0.24) * 44;
      const previewAlt = reduced ? 56 : 56 + Math.cos(elapsed * 0.31) * 10;
      const beamAlpha = reduced ? 0.55 : 0.48 + Math.sin(elapsed * 1.4) * 0.12;
      applyPoseToSet(slot.nodes, slot.beamMat, previewAz, previewAlt, 0.96, true, beamAlpha, MAX_SHUTTER_RAD);
      return;
    }
    const beamOn =
      sm.shutterOpen > 0.65 &&
      (sm.state === OBS_STATES.TRACKING || sm.state === OBS_STATES.EXPOSING || sm.state === OBS_STATES.IDLE_OPEN);
    const beamAlpha = sm.state === OBS_STATES.EXPOSING ? (reduced ? 0.78 : 0.68 + Math.sin(elapsed * 5.0) * 0.18) : 0.38;
    applyPoseToSet(
      slot.nodes,
      slot.beamMat,
      sm.azDeg,
      sm.altDeg,
      sm.shutterOpen,
      beamOn,
      beamAlpha,
      isInterior ? MAX_INT_SHUTTER_RAD : MAX_SHUTTER_RAD
    );
  }

  function bindExteriorNodes(slot, root, theme) {
    slot.nodes = {};
    const found = [];
    const missing = [];
    for (const name of [...REQUIRED_NODES, "Environment_Clouds"]) {
      const obj = root.getObjectByName(name);
      if (obj) {
        slot.nodes[name] = obj;
        if (REQUIRED_NODES.includes(name)) found.push(name);
      } else if (REQUIRED_NODES.includes(name)) {
        missing.push(name);
      }
    }
    slot.beamMat = null;
    if (slot.nodes.Sky_Beam) {
      slot.nodes.Sky_Beam.traverse((child) => {
        if (child.isMesh && child.material) {
          child.material.transparent = true;
          child.material.depthWrite = false;
          slot.beamMat = child.material;
        }
      });
    }
    if (theme === "hyperreal") {
      const info = prepareHyperrealMaterials(root);
      debugInfo.hyperrealVertexColorMeshes = info.vertexColorMeshes;
      debugInfo.hyperrealPuddleMaterials = info.puddleMats;
      debugInfo.hyperrealPivotsFound = found;
      debugInfo.hyperrealMissingPivots = missing;
    }
    if (theme === activeTheme || debugInfo.pivotsFound.length === 0) {
      debugInfo.pivotsFound = found;
      debugInfo.missingPivots = missing;
    }
    slot.loaded = true;
    slot.loading = false;
    debugInfo.loaded = true;
    if (posterEl) posterEl.classList.add("is-hidden");
    syncSlotVisibility();
    applyCurrentPoseToSlot(slot, false);
  }

  function loadExteriorForTheme(theme) {
    const slot = extSlots[theme];
    if (!slot || slot.loaded || slot.loading || !exteriorRoot) return;
    slot.loading = true;
    const url = theme === "hyperreal" ? hyperrealModelUrl : modelUrl;
    const loader = new GLTFLoader();
      loader.setMeshoptDecoder(MeshoptDecoder);
    loader.load(
      url,
      (gltf) => {
        if (destroyed || usingFallback) return;
        slot.root.clear();
        slot.root.add(gltf.scene);
        bindExteriorNodes(slot, gltf.scene, theme);
      },
      undefined,
      () => {
        slot.loading = false;
        if (theme === "stylized" && !extSlots.hyperreal.loaded) {
          activateFallback();
        }
      }
    );
  }

  function bindInteriorNodes(slot, root, theme, fallbackBeamMat = null) {
    slot.nodes = {};
    const found = [];
    const missing = [];
    for (const name of [...INTERIOR_NODES, ...REQUIRED_NODES]) {
      const obj = root.getObjectByName(name);
      if (obj) {
        slot.nodes[name] = obj;
        if (INTERIOR_NODES.includes(name) && !found.includes(name)) found.push(name);
      } else if (INTERIOR_NODES.includes(name) && !missing.includes(name)) {
        missing.push(name);
      }
    }
    slot.beamMat = fallbackBeamMat;
    const beamObj = slot.nodes.Interior_Sky_Beam || slot.nodes.Sky_Beam;
    if (!slot.beamMat && beamObj) {
      beamObj.traverse((child) => {
        if (child.isMesh && child.material) {
          child.material.transparent = true;
          child.material.depthWrite = false;
          slot.beamMat = child.material;
        }
      });
    }
    if (theme === "hyperreal") {
      debugInfo.hyperrealInteriorVertexColorMeshes = prepareHyperrealMaterials(root).vertexColorMeshes;
      debugInfo.hyperrealInteriorPivotsFound = found;
      debugInfo.hyperrealInteriorMissingPivots = missing;
    }
    if (theme === activeTheme || debugInfo.interiorPivotsFound.length === 0) {
      debugInfo.interiorPivotsFound = found;
      debugInfo.interiorMissingPivots = missing;
    }
    slot.loaded = true;
    slot.loading = false;
    debugInfo.interiorReady = true;
    syncSlotVisibility();
    applyCurrentPoseToSlot(slot, true);
  }

  function loadInteriorForTheme(theme) {
    const slot = intSlots[theme];
    if (!slot || slot.loaded || slot.loading || !interiorRoot) return;
    slot.loading = true;
    const url = theme === "hyperreal" ? hyperrealInteriorModelUrl : interiorModelUrl;
    if (url) {
      const loader = new GLTFLoader();
      loader.setMeshoptDecoder(MeshoptDecoder);
      loader.load(
        url,
        (gltf) => {
          if (destroyed) return;
          slot.root.clear();
          slot.root.add(gltf.scene);
          bindInteriorNodes(slot, gltf.scene, theme);
        },
        undefined,
        () => {
          const proc = buildProceduralInterior();
          slot.root.clear();
          slot.root.add(proc.group);
          bindInteriorNodes(slot, proc.group, theme, proc.beamMat);
        }
      );
      return;
    }
    const proc = buildProceduralInterior();
    slot.root.clear();
    slot.root.add(proc.group);
    bindInteriorNodes(slot, proc.group, theme, proc.beamMat);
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
    renderer.xr.enabled = true;
    container.appendChild(renderer.domElement);

    scene = new THREE.Scene();
    skyBackdrop = createSkyBackdrop();
    scene.add(skyBackdrop);
    scene.add(createStarfield());

    // Stylized lighting rig
    stylizedLightGroup = new THREE.Group();
    stylizedLightGroup.name = "Lights_Stylized";
    stylizedLightGroup.add(new THREE.HemisphereLight(0x8e7cc3, 0xd9825b, 1.05));
    const styKey = new THREE.DirectionalLight(0xf2b880, 1.65);
    styKey.position.set(14, 12, 16);
    stylizedLightGroup.add(styKey);
    const styRim = new THREE.DirectionalLight(0x6ec4e8, 0.75);
    styRim.position.set(-14, 8, -12);
    stylizedLightGroup.add(styRim);
    scene.add(stylizedLightGroup);

    // HyperReal exterior lighting rig (Angelo's PBR spec)
    hyperrealExtLightGroup = new THREE.Group();
    hyperrealExtLightGroup.name = "Lights_HyperReal_Exterior";
    hyperrealExtLightGroup.add(new THREE.HemisphereLight(0x4a5e9e, 0x3d251a, 0.55));
    const hrExtKey = new THREE.DirectionalLight(0xff9b5c, 2.4);
    hrExtKey.position.set(16, 8, 12);
    hyperrealExtLightGroup.add(hrExtKey);
    const hrExtZenith = new THREE.DirectionalLight(0x5e80e8, 0.65);
    hrExtZenith.position.set(-14, 12, -14);
    hyperrealExtLightGroup.add(hrExtZenith);
    const hrCabinPool = new THREE.PointLight(0xffad52, 6.0, 10, 2);
    hrCabinPool.position.set(3.6, 1.3, 3.2);
    hyperrealExtLightGroup.add(hrCabinPool);
    scene.add(hyperrealExtLightGroup);

    // HyperReal interior VR lighting rig (Quest 3S friendly, no post-processing bloom)
    hyperrealIntLightGroup = new THREE.Group();
    hyperrealIntLightGroup.name = "Lights_HyperReal_Interior";
    hyperrealIntLightGroup.add(new THREE.HemisphereLight(0x283a6e, 0x2a1a10, 0.35));
    const hrSlitKey = new THREE.DirectionalLight(0x78a6ff, 1.6);
    hrSlitKey.position.set(0, 8.2, -2.5);
    hrSlitKey.target.position.set(0, 3.0, 0);
    hyperrealIntLightGroup.add(hrSlitKey);
    hyperrealIntLightGroup.add(hrSlitKey.target);
    const hrSconceA = new THREE.PointLight(0xffa64a, 8.0, 11, 2);
    hrSconceA.position.set(-3.6, 2.0, 1.5);
    hyperrealIntLightGroup.add(hrSconceA);
    const hrSconceB = new THREE.PointLight(0xffa64a, 8.0, 11, 2);
    hrSconceB.position.set(3.8, 2.1, -1.2);
    hyperrealIntLightGroup.add(hrSconceB);
    scene.add(hyperrealIntLightGroup);

    camera = new THREE.PerspectiveCamera(
      42,
      (container.clientWidth || 1280) / Math.max(1, container.clientHeight || 800),
      0.1,
      200
    );
    vrRig = new THREE.Group();
    vrRig.add(camera);
    scene.add(vrRig);

    if (store && vrActions) {
      vrHud = createRtsVrHud({
        THREE,
        renderer,
        scene,
        camera,
        vrRig,
        store,
        getSM: () => ({ ...sm }),
        actions: vrActions,
        isCalm: () => !!calmMode || isReduced(),
      });
    }

    controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.enablePan = false;
    controls.minPolarAngle = 0.25;
    controls.enabled = mode === "sim";
    positionCameraForView();

    exteriorRoot = new THREE.Group();
    exteriorRoot.add(extSlots.stylized.root);
    exteriorRoot.add(extSlots.hyperreal.root);
    scene.add(exteriorRoot);

    interiorRoot = new THREE.Group();
    interiorRoot.visible = false;
    interiorRoot.add(intSlots.stylized.root);
    interiorRoot.add(intSlots.hyperreal.root);
    scene.add(interiorRoot);

    applyLightingAndToneMapping();
    // Lazy-load ONLY the initial active theme's exterior model
    loadExteriorForTheme(activeTheme);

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

  function getActiveExtSlot() {
    return extSlots[activeTheme].loaded ? extSlots[activeTheme] : extSlots.stylized.loaded ? extSlots.stylized : extSlots.hyperreal;
  }

  function getActiveIntSlot() {
    return intSlots[activeTheme].loaded ? intSlots[activeTheme] : intSlots.stylized.loaded ? intSlots.stylized : intSlots.hyperreal;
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
    const curExt = getActiveExtSlot();
    const curInt = getActiveIntSlot();

    if (mode === "preview" && viewMode === "exterior") {
      if (exteriorRoot) {
        exteriorRoot.position.y = reduced ? 0 : Math.sin(elapsed * 0.72) * 0.16;
      }
      if (curExt.nodes.Environment_Clouds && !reduced) {
        curExt.nodes.Environment_Clouds.rotation.y += dt * 0.045;
      }
      const previewAz = reduced ? 148 : 148 + Math.sin(elapsed * 0.24) * 44;
      const previewAlt = reduced ? 56 : 56 + Math.cos(elapsed * 0.31) * 10;
      const beamAlpha = reduced ? 0.55 : 0.48 + Math.sin(elapsed * 1.4) * 0.12;
      applyPoseToSet(curExt.nodes, curExt.beamMat, previewAz, previewAlt, 0.96, true, beamAlpha);
      if (controls && !renderer.xr.isPresenting) controls.update();
      renderer.render(scene, camera);
      return;
    }

    if (exteriorRoot && viewMode === "exterior") {
      exteriorRoot.position.y = reduced ? 0 : Math.sin(elapsed * 0.55) * 0.06;
    }
    if (curExt.nodes.Environment_Clouds && !reduced) {
      curExt.nodes.Environment_Clouds.rotation.y += dt * 0.025;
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

    if (curExt.loaded) {
      applyPoseToSet(curExt.nodes, curExt.beamMat, sm.azDeg, sm.altDeg, sm.shutterOpen, beamOn, beamAlpha);
    }
    if (curInt.loaded) {
      applyPoseToSet(curInt.nodes, curInt.beamMat, sm.azDeg, sm.altDeg, sm.shutterOpen, beamOn, beamAlpha, MAX_INT_SHUTTER_RAD);
    }

    if (vrHud) vrHud.update();
    if (controls && !renderer.xr.isPresenting && !xrSimMode) controls.update();
    renderer.render(scene, camera);
  }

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
      if (viewMode === "interior") loadInteriorForTheme(activeTheme);
      applyLightingAndToneMapping();
      syncSlotVisibility();
      positionCameraForView();
    },
    setTheme(nextTheme) {
      const normalized = nextTheme === "hyperreal" ? "hyperreal" : "stylized";
      activeTheme = normalized;
      if (usingFallback) return;
      loadExteriorForTheme(activeTheme);
      if (viewMode === "interior") loadInteriorForTheme(activeTheme);
      applyLightingAndToneMapping();
      syncSlotVisibility();
      if (extSlots[activeTheme].loaded) applyCurrentPoseToSlot(extSlots[activeTheme], false);
      if (intSlots[activeTheme].loaded) applyCurrentPoseToSlot(intSlots[activeTheme], true);
    },
    setXrSimMode(enabled) {
      xrSimMode = !!enabled;
      if (xrSimMode) {
        mode = "sim";
        this.setViewMode("interior");
        if (controls) controls.enabled = false;
        if (vrRig) {
          vrRig.position.set(0.85, 0, 3.85);
          vrRig.rotation.set(0, THREE.MathUtils.degToRad(16), 0);
        }
        if (camera) {
          camera.fov = 62;
          camera.updateProjectionMatrix();
          camera.position.set(0, 1.55, 0);
          camera.lookAt(
            vrRig.position.x - Math.sin(vrRig.rotation.y) * 1.4,
            1.44,
            vrRig.position.z - Math.cos(vrRig.rotation.y) * 1.4
          );
        }
        if (vrHud) vrHud.setActive(true);
      } else {
        if (vrHud) vrHud.setActive(false);
        if (vrRig) {
          vrRig.position.set(0, 0, 0);
          vrRig.rotation.set(0, 0, 0);
        }
        if (camera) {
          camera.fov = 42;
          camera.updateProjectionMatrix();
        }
        if (controls) controls.enabled = mode === "sim";
        positionCameraForView();
      }
    },
    async enterVR() {
      if (!renderer) return false;
      if (!navigator.xr || typeof navigator.xr.requestSession !== "function") {
        this.setXrSimMode(true);
        onVrSessionChange({ presenting: false, xrSim: true });
        return true;
      }
      this.setViewMode("interior");
      const curInt = getActiveIntSlot();
      const spawn = curInt.nodes.VR_Spawn;
      if (vrRig && spawn) {
        vrRig.position.copy(spawn.position);
        vrRig.rotation.set(0, THREE.MathUtils.degToRad(16), 0);
      } else if (vrRig) {
        vrRig.position.set(0.85, 0, 3.85);
        vrRig.rotation.set(0, THREE.MathUtils.degToRad(16), 0);
      }
      try {
        const session = await navigator.xr.requestSession("immersive-vr", {
          optionalFeatures: ["local-floor", "hand-tracking"],
        });
        activeXrSession = session;
        if (vrHud) vrHud.setActive(true);
        session.addEventListener("end", () => {
          activeXrSession = null;
          if (!xrSimMode && vrHud) vrHud.setActive(false);
          onVrSessionChange({ presenting: false, xrSim: xrSimMode });
        });
        await renderer.xr.setSession(session);
        onVrSessionChange({ presenting: true, xrSim: false });
        return true;
      } catch {
        // Fallback to interactive VR Preview cockpit when headset session is unavailable
        this.setXrSimMode(true);
        onVrSessionChange({ presenting: false, xrSim: true });
        return true;
      }
    },
    async exitVR() {
      if (activeXrSession) {
        try {
          await activeXrSession.end();
        } catch {
          // ignore
        }
        activeXrSession = null;
      }
      if (xrSimMode) {
        this.setXrSimMode(false);
      }
      onVrSessionChange({ presenting: false, xrSim: false });
    },
    recenterVR() {
      if (vrHud) vrHud.recenter();
    },
    snapTurnVR(dir) {
      if (vrHud) {
        vrHud.snapTurn(dir);
        if (xrSimMode && camera && vrRig) {
          camera.position.set(0, 1.55, 0);
          camera.lookAt(
            vrRig.position.x - Math.sin(vrRig.rotation.y) * 1.4,
            1.44,
            vrRig.position.z - Math.cos(vrRig.rotation.y) * 1.4
          );
        }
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
      if (vrHud) { vrHud.destroy(); vrHud = null; }
      window.removeEventListener("resize", resize);
      if (hyperrealEnvRT) {
        hyperrealEnvRT.dispose();
        hyperrealEnvRT = null;
      }
      if (renderer) {
        renderer.setAnimationLoop(null);
        renderer.dispose();
      }
    },
  };
}
