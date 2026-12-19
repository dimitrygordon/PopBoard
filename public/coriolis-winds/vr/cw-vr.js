// WebXR Session Lifecycle, Comfort Controller & ?xrsim=1 Harness for Coriolis Effect & Global Winds.
// CRITICAL COMFORT RULE: Camera/rig NEVER rotates with the planet. User stays stationary in local-floor,
// 30-deg discrete snap turn ONLY, 3 fixed comfort viewpoints with 180 ms fade-to-black blink.

import * as THREE from "../../vendor/three/three.module.min.js";
import {
  OMEGA_EARTH,
  JASPER_LAT_DEG,
  JASPER_LON_DEG,
  PLANET_PRESETS,
  ROSSBY_PRESETS,
  coriolisParameter,
  simulateSphereParcel,
  computeCirculationRegime,
  analyzeRossbyScale,
} from "../cw-physics.js";
import {
  isWebXRSupported,
  createVRSession,
  createVRComfort,
  VRInput,
} from "./cw-kit-fallback.js";
import { createCoriolisVRHud, hitTestConsoleUV } from "./cw-vr-hud.js";
import { createCoriolisVRScene, localVec3ToLatLon, MAX_TRAIL_POINTS } from "./cw-vr-scene.js";

export const VR_VIEWPOINTS = Object.freeze([
  { id: "vp1", index: 1, label: "Tabletop Overview", position: [0.0, 0.0, 0.15], yawDeg: 0 },
  { id: "vp2", index: 2, label: "North Pole Top-Down", position: [0.36, 0.18, -0.58], yawDeg: -10 },
  { id: "vp3", index: 3, label: "Equatorial Cell Cutaway", position: [-0.36, 0.02, -0.22], yawDeg: 10 },
]);

/**
 * Initialize WebXR button and optional ?xrsim=1 desktop VR preview harness.
 */
export function initCoriolisVR({ containerEl, enterBtnEl, statusEl } = {}) {
  const params = new URLSearchParams(window.location.search);
  const isXrSim = params.get("xrsim") === "1";

  let renderer = null;
  let scene = null;
  let camera = null;
  let rig = null;
  let comfort = null;
  let vrScene = null;
  let hud = null;
  let vrInput = null;
  let vrSession = null;
  let consoleVisible = true;
  let hoveredBtnId = null;
  let animTime = 0;
  let lastFrameMs = performance.now();

  const state = {
    mode: "vr",
    viewpoint: 1,
    planetPreset: "earth",
    omegaRatio: 1.0,
    latDeg: JASPER_LAT_DEG,
    lonDeg: JASPER_LON_DEG,
    headingDeg: 0,
    v0: 100,
    pgfEnabled: false,
    inertialGhost: true,
    rossbyPreset: "sink",
    playing: true,
    seated: false,
    samples: [],
    progress: 0,
    f: coriolisParameter(JASPER_LAT_DEG, OMEGA_EARTH),
    nCells: 3,
    ro: 18400,
    rossbyShort: "Negligible",
    deflection10s: 0.00226,
  };

  function recomputePhysics() {
    const omega = state.omegaRatio * OMEGA_EARTH;
    state.f = coriolisParameter(state.latDeg, omega);
    const regime = computeCirculationRegime(state.omegaRatio);
    state.nCells = regime.nCells;

    const rPreset = ROSSBY_PRESETS.find((p) => p.id === state.rossbyPreset) || ROSSBY_PRESETS[0];
    const rAnalysis = analyzeRossbyScale({
      U: rPreset.U,
      L: rPreset.L,
      latDeg: state.latDeg,
      omega: OMEGA_EARTH,
    });
    state.ro = rAnalysis.Ro;
    state.rossbyShort = rAnalysis.regime.shortLabel;
    state.deflection10s = rAnalysis.deflection10s;

    state.samples = simulateSphereParcel({
      latDeg: state.latDeg,
      lonDeg: state.lonDeg,
      headingDeg: state.headingDeg,
      v0: state.v0,
      omega,
      pgx: state.pgfEnabled ? 1.6e-3 : 0,
      pgy: 0,
      dragK: state.pgfEnabled ? 3.0e-5 : 0,
      duration: 21600,
      dt: 60,
      sampleEvery: 3,
    });
    state.progress = Math.min(state.samples.length, Math.max(24, state.progress));
  }

  function buildSceneAndRenderer(mountEl) {
    if (renderer) return;

    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.shadowMap.enabled = false;
    renderer.setPixelRatio(1); // Strictly capped at 1 for Quest 3S 72 Hz

    const w = mountEl ? mountEl.clientWidth || 1280 : 1280;
    const h = mountEl ? mountEl.clientHeight || 720 : 720;
    renderer.setSize(w, h, false);
    if (mountEl) {
      mountEl.innerHTML = "";
      mountEl.appendChild(renderer.domElement);
      renderer.domElement.style.width = "100%";
      renderer.domElement.style.height = "100%";
      renderer.domElement.style.display = "block";
    }

    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(62, w / h, 0.05, 60);
    camera.position.set(0, 1.55, 0.1);
    camera.lookAt(0, 1.28, -1.4);

    rig = new THREE.Group();
    rig.name = "CW_User_Rig";
    rig.add(camera);
    scene.add(rig);

    comfort = createVRComfort({
      rig,
      viewpoints: VR_VIEWPOINTS,
      initialViewpointId: "vp1",
      onViewpointChange: (vp) => {
        const found = VR_VIEWPOINTS.find((v) => v.id === vp.id);
        if (found) state.viewpoint = found.index;
      },
    });

    vrScene = createCoriolisVRScene(THREE, scene);
    hud = createCoriolisVRHud(THREE);

    // Near-Hand Console (0.85 m wide at [0, 0.95, -0.68], tilted 35 deg upward)
    hud.consoleMesh.position.set(0.58, 1.07, -0.66);
    hud.consoleMesh.scale.setScalar(0.8);
    hud.consoleMesh.rotation.x = -38 * (Math.PI / 180);
    hud.consoleMesh.rotation.y = -8 * (Math.PI / 180);
    scene.add(hud.consoleMesh);

    // Mid-Distance Telemetry Board (1.35 m wide at [0, 1.72, -1.78])
    hud.telemetryMesh.position.set(0.0, 1.98, -1.86);
    hud.telemetryMesh.scale.setScalar(0.8);
    scene.add(hud.telemetryMesh);

    recomputePhysics();
    state.progress = state.samples.length;
    vrScene.updateCirculationVisuals(state.omegaRatio, 0);
    vrScene.updateParcelTrails(state.samples, state.progress, state.inertialGhost, state.latDeg, state.omegaRatio);
    hud.renderConsole(state, null);
    hud.renderTelemetry(state, performance.now(), true);

    window.addEventListener("resize", () => {
      if (!mountEl || !renderer || renderer.xr.isPresenting) return;
      const nw = mountEl.clientWidth || 1280;
      const nh = mountEl.clientHeight || 720;
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh, false);
    });
  }

  function handleConsoleButton(btnId) {
    if (btnId === "vp1") setViewpoint(1);
    else if (btnId === "vp2") setViewpoint(2);
    else if (btnId === "vp3") setViewpoint(3);
    else if (btnId === "ghost") {
      state.inertialGhost = !state.inertialGhost;
    } else if (btnId === "venus") setPlanetPreset("venus");
    else if (btnId === "earth") setPlanetPreset("earth");
    else if (btnId === "jupiter") setPlanetPreset("jupiter");
    else if (btnId === "pgf") {
      state.pgfEnabled = !state.pgfEnabled;
      recomputePhysics();
      state.progress = state.samples.length;
    } else if (btnId === "ro_sink") setRossbyPreset("sink");
    else if (btnId === "ro_hurr") setRossbyPreset("hurricane");
    else if (btnId === "play") {
      state.playing = !state.playing;
    } else if (btnId === "reset") {
      state.latDeg = JASPER_LAT_DEG;
      state.lonDeg = JASPER_LON_DEG;
      state.headingDeg = 0;
      state.v0 = 100;
      state.pgfEnabled = false;
      state.playing = true;
      state.seated = !state.seated;
      comfort.setHeightOffset(state.seated ? -0.15 : 0.0);
      setPlanetPreset("earth");
      setViewpoint(1);
    }
    hud && hud.renderConsole(state, hoveredBtnId);
    hud && hud.renderTelemetry(state, performance.now(), true);
  }

  function setViewpoint(idx) {
    const vp = VR_VIEWPOINTS.find((v) => v.index === Number(idx)) || VR_VIEWPOINTS[0];
    state.viewpoint = vp.index;
    const presenting = !!(renderer && renderer.xr.isPresenting);
    // The comfort rig carries viewpoint offsets; the camera keeps a fixed local eye pose
    // so offsets are never applied twice. The rig never rotates with the planet.
    if (comfort && presenting) comfort.setViewpoint(vp.id);
    if (rig && !presenting) {
      rig.position.set(0, 0, 0);
    }
    if (!presenting && camera) {
      if (vp.index === 1) {
        camera.position.set(0, 1.55, 0.1);
        camera.lookAt(0, 1.28, -1.4);
      } else if (vp.index === 2) {
        camera.position.set(0.42, 1.8, -0.7);
        camera.lookAt(0.42, 1.06, -1.18);
      } else if (vp.index === 3) {
        camera.position.set(-0.2, 1.26, -0.3);
        camera.lookAt(-0.38, 1.18, -1.25);
      }
    }
    hud && hud.renderConsole(state, hoveredBtnId);
  }

  function launchParcel({ latDeg = JASPER_LAT_DEG, lonDeg = JASPER_LON_DEG, headingDeg = 0, v0 = 100 } = {}) {
    state.latDeg = latDeg;
    state.lonDeg = lonDeg;
    state.headingDeg = headingDeg;
    state.v0 = v0;
    recomputePhysics();
    state.progress = state.samples.length;
    vrScene && vrScene.updateParcelTrails(state.samples, state.progress, state.inertialGhost, state.latDeg, state.omegaRatio);
    hud && hud.renderTelemetry(state, performance.now(), true);
  }

  function setPlanetPreset(presetId) {
    const p = PLANET_PRESETS[presetId] || PLANET_PRESETS.earth;
    state.planetPreset = p.id;
    state.omegaRatio = p.omegaRatio;
    recomputePhysics();
    state.progress = state.samples.length;
    vrScene && vrScene.updateCirculationVisuals(state.omegaRatio, animTime);
    vrScene && vrScene.updateParcelTrails(state.samples, state.progress, state.inertialGhost, state.latDeg, state.omegaRatio);
    hud && hud.renderConsole(state, hoveredBtnId);
    hud && hud.renderTelemetry(state, performance.now(), true);
  }

  function setRossbyPreset(presetId) {
    const found = ROSSBY_PRESETS.find((p) => p.id === presetId) || ROSSBY_PRESETS[0];
    state.rossbyPreset = found.id;
    recomputePhysics();
    hud && hud.renderConsole(state, hoveredBtnId);
    hud && hud.renderTelemetry(state, performance.now(), true);
  }

  function snapTurn(dir) {
    if (!comfort) return 0;
    return comfort.snapTurn(dir);
  }

  function toggleConsole() {
    consoleVisible = !consoleVisible;
    if (hud) hud.consoleMesh.visible = consoleVisible;
    return consoleVisible;
  }

  function renderFrame(nowMs) {
    const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastFrameMs) / 1000));
    lastFrameMs = nowMs;

    if (vrInput) {
      vrInput.update();
      // Hover detection on console
      let nextHover = null;
      let hit = null;
      if (consoleVisible && hud) {
        for (const idx of [1, 0]) {
          try {
            const ray = vrInput.rayOf(idx);
            hit = ray ? vrInput.hitTest(ray, [hud.consoleMesh])[0] : null;
          } catch (e) {
            hit = null;
          }
          if (hit) break;
        }
        if (hit && hit.uv) {
          const btn = hitTestConsoleUV(hit.uv.x, hit.uv.y);
          nextHover = btn ? btn.id : null;
        }
      }
      if (nextHover !== hoveredBtnId) {
        hoveredBtnId = nextHover;
        hud && hud.renderConsole(state, hoveredBtnId);
      }
    }

    if (state.playing) {
      animTime += dt;
      // Rotate ONLY the tabletop globe and turntable meshes (NEVER the camera/rig!)
      const visualSpin = state.omegaRatio * 0.25 * animTime;
      vrScene.setSpinAngles(visualSpin, visualSpin * 1.4);
      vrScene.updateCirculationVisuals(state.omegaRatio, animTime);

      const prog = Math.min(
        state.samples.length,
        Math.max(12, Math.floor(((animTime * 0.22) % 1) * state.samples.length))
      );
      state.progress = prog;
      vrScene.updateParcelTrails(state.samples, prog, state.inertialGhost, state.latDeg, state.omegaRatio);
      hud.renderTelemetry(state, nowMs, false);
    }

    renderer.render(scene, camera);
  }

  function getState() {
    const info = renderer ? renderer.info.render : { calls: 0, triangles: 0 };
    const redraws = hud ? hud.getRedrawCounts() : { consoleRedraws: 0, telemetryRedraws: 0, total: 0 };
    return {
      mode: state.mode,
      viewpoint: state.viewpoint,
      planetPreset: state.planetPreset,
      omegaRatio: state.omegaRatio,
      latDeg: state.latDeg,
      lonDeg: state.lonDeg,
      headingDeg: state.headingDeg,
      v0: state.v0,
      f: state.f,
      ro: state.ro,
      nCells: state.nCells,
      activeParcels: 1,
      inertialGhost: state.inertialGhost,
      pgfEnabled: state.pgfEnabled,
      rossbyPreset: state.rossbyPreset,
      consoleVisible,
      rigYawDeg: comfort ? comfort.yawDeg : 0,
      cameraRotatesWithPlanet: false,
      drawCalls: info.calls,
      triangles: info.triangles,
      hudRedraws: redraws.total,
    };
  }

  // Expose ?xrsim=1 QA handle when active
  if (isXrSim && containerEl) {
    buildSceneAndRenderer(containerEl);
    renderer.setAnimationLoop((t) => renderFrame(t));

    window.__POPBOARD_XRSIM__ = {
      getState,
      setViewpoint,
      launchParcel,
      setPlanetPreset,
      setRossbyPreset,
      snapTurn,
      toggleConsole,
    };
  }

  // Wire Enter VR button
  if (enterBtnEl) {
    isWebXRSupported().then((res) => {
      if (res.supported) {
        enterBtnEl.disabled = false;
        enterBtnEl.textContent = "Enter VR";
        enterBtnEl.title = "Launch Meta Quest 3S WebXR Classroom Lab";
        enterBtnEl.addEventListener("click", async () => {
          buildSceneAndRenderer(containerEl);
          if (!vrSession) {
            vrSession = createVRSession({
              renderer,
              onBuildRig: () => {
                vrInput = new VRInput(THREE, renderer, rig, {
                  onThumbstick: (handIdx, axes) => {
                    if (handIdx === 1) comfort.processThumbstick(axes.x);
                  },
                  onTogglePanel: () => toggleConsole(),
                  onSelectStart: (handIdx, ray) => {
                    if (consoleVisible && hud) {
                      const hitC = vrInput.hitTest(ray, [hud.consoleMesh])[0];
                      if (hitC && hitC.uv) {
                        const btn = hitTestConsoleUV(hitC.uv.x, hitC.uv.y);
                        if (btn) {
                          handleConsoleButton(btn.id);
                          return;
                        }
                      }
                    }
                    // Point & Trigger on Globe launches parcel from exact raycasted lat/lon
                    if (vrScene) {
                      const hitG = vrInput.hitTest(ray, [vrScene.globeMesh])[0];
                      if (hitG) {
                        const localPt = vrScene.globeSpinGroup.worldToLocal(hitG.point.clone());
                        const { latDeg, lonDeg } = localVec3ToLatLon(localPt);
                        launchParcel({ latDeg, lonDeg, headingDeg: 0, v0: 100 });
                      }
                    }
                  },
                });
              },
              onSessionStart: () => {
                renderer.setAnimationLoop((t) => renderFrame(t));
              },
              onSessionEnd: () => {
                renderer.setAnimationLoop(null);
                vrInput && vrInput.dispose();
                vrInput = null;
              },
            });
          }
          await vrSession.enterVR();
        });
      } else {
        enterBtnEl.disabled = true;
        enterBtnEl.textContent = "Enter VR (Quest 3S)";
        enterBtnEl.title = "WebXR headset not detected here. Use VR Sim Preview (?xrsim=1) to inspect the 3D VR diorama.";
        if (statusEl) statusEl.textContent = "Quest 3S Ready";
      }
    });
  }

  return { isXrSim, getState };
}
