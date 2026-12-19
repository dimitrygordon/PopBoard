// Three.js r170 Observatory Diorama viewport + 2D SVG fallback.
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
    const phi = Math.acos(0.05 + rand() * 0.95); // upper hemisphere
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
        <g opacity="0.7" fill="#F5ECD8">
          <circle cx="130" cy="70" r="1.5"/><circle cx="240" cy="110" r="1.2"/><circle cx="380" cy="52" r="1.8"/>
          <circle cx="520" cy="88" r="1.4"/><circle cx="670" cy="64" r="1.6"/><circle cx="720" cy="130" r="1.1"/>
        </g>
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
          <rect x="34" y="-36" width="84" height="46" fill="#E6D9BE" stroke="#2B1D24" stroke-width="2"/>
          <polygon points="28,-36 76,-68 124,-36" fill="#B85A3A"/>
          <rect x="50" y="-22" width="18" height="16" fill="#F2B880"/>
          <rect x="82" y="-22" width="18" height="16" fill="#F2B880"/>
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
  forceFallback = false,
  onStateChange = () => {},
}) {
  let mode = "preview";
  let sm = createObservatorySM({ state: OBS_STATES.CLOSED, shutterOpen: 0, azDeg: 142, altDeg: 58 });
  let usingFallback = false;
  let fallbackApi = null;
  let destroyed = false;
  let rafId = 0;
  let lastTs = 0;
  let elapsed = 0;

  const reducedMotionMq = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : { matches: false };
  const isReduced = () => !!reducedMotionMq.matches;

  const debugInfo = {
    mode: () => mode,
    usingFallback: () => usingFallback,
    pivotsFound: [],
    missingPivots: [],
    sm: () => ({ ...sm }),
    loaded: false,
  };
  window.__RTS_DEBUG__ = debugInfo;

  let renderer = null;
  let scene = null;
  let camera = null;
  let controls = null;
  let islandRoot = null;
  let nodes = {};
  let beamMat = null;

  function activateFallback() {
    if (usingFallback) return;
    usingFallback = true;
    debugInfo.loaded = true;
    if (posterEl) posterEl.classList.add("is-hidden");
    if (renderer && renderer.domElement && renderer.domElement.parentNode) {
      renderer.domElement.parentNode.removeChild(renderer.domElement);
      renderer.dispose();
      renderer = null;
    }
    fallbackApi = renderFallbackSvg(container);
    fallbackApi.update(sm);
  }

  function applyPoseToNodes(azDeg, altDeg, shutterOpen, beamVisible, beamOpacity) {
    if (nodes.Dome_Rotating) {
      nodes.Dome_Rotating.rotation.y = -THREE.MathUtils.degToRad(azDeg);
    }
    if (nodes.Dome_Shutter_Left) {
      nodes.Dome_Shutter_Left.rotation.z = shutterOpen * MAX_SHUTTER_RAD;
    }
    if (nodes.Dome_Shutter_Right) {
      nodes.Dome_Shutter_Right.rotation.z = -shutterOpen * MAX_SHUTTER_RAD;
    }
    if (nodes.Telescope_Tube) {
      nodes.Telescope_Tube.rotation.x = THREE.MathUtils.degToRad(clampAltitudeDeg(altDeg));
    }
    if (nodes.Sky_Beam) {
      nodes.Sky_Beam.visible = !!beamVisible;
      if (beamMat && typeof beamOpacity === "number") {
        beamMat.opacity = beamOpacity;
      }
    }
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
    container.appendChild(renderer.domElement);

    scene = new THREE.Scene();
    scene.add(createSkyBackdrop());
    scene.add(createStarfield());

    // Twilight three-point lighting matching Angelo's diorama palette
    const hemi = new THREE.HemisphereLight(0x8e7cc3, 0xd9825b, 1.05);
    scene.add(hemi);
    const key = new THREE.DirectionalLight(0xf2b880, 1.65);
    key.position.set(14, 12, 16);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0x6ec4e8, 0.75);
    rim.position.set(-14, 8, -12);
    scene.add(rim);

    camera = new THREE.PerspectiveCamera(
      36,
      (container.clientWidth || 1280) / Math.max(1, container.clientHeight || 800),
      0.1,
      200
    );
    const isNarrow = (container.clientWidth || window.innerWidth) < 700;
    camera.position.set(isNarrow ? 15.8 : 12.6, isNarrow ? 7.6 : 6.6, isNarrow ? 23.8 : 19.2);

    controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0.2, 2.3, 0);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.enablePan = false;
    controls.minDistance = 8.5;
    controls.maxDistance = 26;
    controls.minPolarAngle = 0.35;
    controls.maxPolarAngle = Math.PI * 0.52;
    controls.enabled = mode === "sim";
    controls.update();

    islandRoot = new THREE.Group();
    scene.add(islandRoot);

    const loader = new GLTFLoader();
    loader.load(
      modelUrl,
      (gltf) => {
        if (destroyed || usingFallback) return;
        const root = gltf.scene;
        islandRoot.add(root);

        for (const name of [...REQUIRED_NODES, "Environment_Clouds"]) {
          const obj = root.getObjectByName(name);
          if (obj) {
            nodes[name] = obj;
            if (REQUIRED_NODES.includes(name)) debugInfo.pivotsFound.push(name);
          } else if (REQUIRED_NODES.includes(name)) {
            debugInfo.missingPivots.push(name);
          }
        }

        if (nodes.Sky_Beam) {
          nodes.Sky_Beam.traverse((child) => {
            if (child.isMesh && child.material) {
              child.material.transparent = true;
              child.material.depthWrite = false;
              beamMat = child.material;
            }
          });
        }

        debugInfo.loaded = true;
        if (posterEl) posterEl.classList.add("is-hidden");
        renderOnce();
      },
      undefined,
      () => {
        // Silent 2D SVG fallback on network / 404 failure (0 console errors)
        activateFallback();
      }
    );
  }

  function renderOnce() {
    if (!renderer || !scene || !camera) return;
    if (controls) controls.update();
    renderer.render(scene, camera);
  }

  function resize() {
    if (!renderer || !camera) return;
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    renderOnce();
  }

  function tick(ts) {
    if (destroyed) return;
    rafId = requestAnimationFrame(tick);
    if (document.hidden) {
      lastTs = ts;
      return;
    }
    const dt = lastTs ? Math.min(0.1, (ts - lastTs) / 1000) : 0.016;
    lastTs = ts;
    elapsed += dt;

    const reduced = isReduced();

    if (mode === "preview") {
      // Launch screen: floating island bob + drifting clouds + gentle twilight dome sweep
      if (islandRoot) {
        islandRoot.position.y = reduced ? 0 : Math.sin(elapsed * 0.72) * 0.16;
      }
      if (nodes.Environment_Clouds && !reduced) {
        nodes.Environment_Clouds.rotation.y += dt * 0.045;
      }
      const previewAz = reduced ? 148 : 148 + Math.sin(elapsed * 0.24) * 44;
      const previewAlt = reduced ? 56 : 56 + Math.cos(elapsed * 0.31) * 10;
      const beamAlpha = reduced ? 0.55 : 0.48 + Math.sin(elapsed * 1.4) * 0.12;
      applyPoseToNodes(previewAz, previewAlt, 0.96, true, beamAlpha);
      if (usingFallback && fallbackApi) {
        fallbackApi.update({ ...sm, shutterOpen: 0.96, azDeg: previewAz, altDeg: previewAlt, state: OBS_STATES.TRACKING });
      } else {
        renderOnce();
      }
      return;
    }

    // Simulator mode: step state machine
    if (islandRoot) {
      islandRoot.position.y = reduced ? 0 : Math.sin(elapsed * 0.55) * 0.06;
    }
    if (nodes.Environment_Clouds && !reduced) {
      nodes.Environment_Clouds.rotation.y += dt * 0.025;
    }

    const prevState = sm.state;
    sm = stepSM(sm, dt, { reducedMotion: reduced });
    if (sm.state !== prevState) {
      onStateChange(sm);
    }

    const beamOn =
      sm.shutterOpen > 0.65 &&
      (sm.state === OBS_STATES.TRACKING || sm.state === OBS_STATES.EXPOSING || sm.state === OBS_STATES.IDLE_OPEN);
    const beamAlpha =
      sm.state === OBS_STATES.EXPOSING
        ? reduced
          ? 0.78
          : 0.68 + Math.sin(elapsed * 5.0) * 0.18
        : 0.42;

    applyPoseToNodes(sm.azDeg, sm.altDeg, sm.shutterOpen, beamOn, beamAlpha);
    if (usingFallback && fallbackApi) {
      fallbackApi.update(sm);
    } else {
      renderOnce();
    }
  }

  window.addEventListener("resize", resize);
  initThree();
  rafId = requestAnimationFrame(tick);

  return {
    setMode(nextMode) {
      mode = nextMode;
      if (controls) {
        controls.enabled = mode === "sim";
        if (mode === "sim" && camera) {
          const isNarrow = (container.clientWidth || window.innerWidth) < 700;
          camera.position.set(isNarrow ? 16.5 : 13.4, isNarrow ? 7.8 : 6.8, isNarrow ? 24.5 : 20.2);
          controls.target.set(0.0, isNarrow ? 1.4 : 2.1, 0);
          controls.update();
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
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      if (renderer) renderer.dispose();
    },
  };
}
