// Quest 3S WebXR entry point and ?xrsim=1 desktop/mobile VR preview mode (Round 2).
// Uses createVRSession (local-floor, rig-before-setSession), createVRComfort (30-deg snap turn),
// 200 ms fade-blink on mode/depth changes, reduced-motion / ?calm=1 Step mode,
// responsive portrait framing on 390x844, and window.__seismicVR.getState() hook.

import * as THREE from "/vendor/three/three.module.min.js";
import { createVRSession } from "../../shared/vr-kit/session.js";
import { createVRComfort, isReducedMotion } from "../../shared/vr-kit/comfort.js";
import { vec3ToLatLon } from "../sw-triangulation.js";
import { createVRState, applyVRAction, pickVRMysteryOnset, placeVRMysteryGuess, exportVRParitySnapshot } from "./swv-core.js";
import { createSeismicVRHud, hitTestVRSeismogramUV, hitTestVRTelemetryUV } from "./swv-hud.js";
import { buildSeismicVRDiorama } from "./swv-scene.js";
import { createSeismicVRInput } from "./swv-input.js";
import { hitTestConsoleUV } from "./swv-layout.js";

export async function startSeismicVR({ xrSim = false, calm = false, initialState = {}, onExit = null } = {}) {
  const overlay = document.createElement("div");
  overlay.id = "swVrOverlay";
  overlay.style.cssText =
    "position:fixed;inset:0;z-index:200;background:#0b1220;display:flex;flex-direction:column;";
  document.body.appendChild(overlay);

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.xr.enabled = !xrSim;
  overlay.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const rig = new THREE.Group();
  scene.add(rig);

  const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.05, 30);
  const positionPreviewCamera = () => {
    const w = window.innerWidth || 1280;
    const h = window.innerHeight || 800;
    const aspect = w / h;
    camera.aspect = aspect;
    if (aspect < 0.85) {
      // Portrait 390x844 ?xrsim=1 framing: pull back & widen FOV slightly so all 3 boards fit!
      camera.fov = 74;
      camera.position.set(-0.08, 1.56, 2.86);
      camera.lookAt(-0.08, 1.48, -0.72);
    } else {
      camera.fov = 62;
      camera.position.set(0, 1.62, 1.24);
      camera.lookAt(-0.04, 1.48, -0.78);
    }
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  };
  positionPreviewCamera();
  rig.add(camera);

  // 200 ms comfort fade-blink curtain in front of camera
  const blinkMat = new THREE.MeshBasicMaterial({ color: 0x050810, transparent: true, opacity: 0, depthTest: false });
  const blinkQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), blinkMat);
  blinkQuad.position.z = -0.25;
  blinkQuad.visible = false;
  camera.add(blinkQuad);

  const reduced = calm || isReducedMotion();
  const state = createVRState({ ...initialState, calm: reduced });
  const hud = createSeismicVRHud(THREE);
  const diorama = buildSeismicVRDiorama(THREE, scene, hud, renderer);

  const comfort = createVRComfort({
    snapAngleDeg: 30,
    rig,
    viewpoints: [
      { id: "seated", label: "Seated (0.95 m)", position: [0, 0, 0], yawDeg: 0 },
      { id: "standing", label: "Standing (1.25 m)", position: [0, 0, 0], yawDeg: 0 },
    ],
    initialViewpointId: "seated",
    onBlink: (ev) => {
      if (ev.phase === "start") state.blinkUntilMs = performance.now() + 200;
    },
  });

  let inputCtrl = null;
  const doRecenter = () => {
    rig.position.set(0, 0, 0);
    rig.rotation.set(0, 0, 0);
    if (comfort && typeof comfort.setViewpoint === "function") {
      comfort.setViewpoint(state.heightMode, { blink: false });
    }
    if (diorama && diorama.globeGroup) {
      diorama.globeGroup.rotation.set(0, 0, 0);
    }
    if (xrSim) positionPreviewCamera();
  };

  const refreshHud = (hoveredId = null) => {
    hud.updateAll(state, hoveredId);
    diorama.updateFrame(state);
  };

  const buildRig = () => {
    if (!inputCtrl) {
      inputCtrl = createSeismicVRInput({
        THREE,
        renderer,
        rig,
        comfort,
        state,
        hud,
        diorama,
        onRecenter: doRecenter,
        onStateChanged: (hoveredId) => refreshHud(hoveredId),
      });
    }
  };

  refreshHud(null);

  let keyHandler = null;
  let clickHandler = null;
  let resizeHandler = null;

  if (xrSim) {
    buildRig();
    const raycaster = new THREE.Raycaster();
    clickHandler = (e) => {
      const rect = renderer.domElement.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      );
      raycaster.setFromCamera(ndc, camera);
      if (hud.consoleBoard.mesh && state.consoleVisible) {
        const hits = raycaster.intersectObject(hud.consoleBoard.mesh, false);
        if (hits.length && hits[0].uv) {
          const btn = hitTestConsoleUV(hits[0].uv.x, hits[0].uv.y);
          if (btn) {
            applyVRAction(state, btn.id, performance.now());
            if (btn.id === "toggle_height") comfort.setViewpoint(state.heightMode, { blink: !state.calm });
            if (btn.id === "recenter") doRecenter();
            refreshHud(btn.id);
            return;
          }
        }
      }
      if (state.mode === "mystery" && hud.seismogramBoard.mesh) {
        const sHits = raycaster.intersectObject(hud.seismogramBoard.mesh, false);
        if (sHits.length && sHits[0].uv) {
          const hit = hitTestVRSeismogramUV(sHits[0].uv.x, sHits[0].uv.y);
          if (hit) {
            pickVRMysteryOnset(state, hit.stationId, hit.tSec);
            refreshHud(null);
            return;
          }
        }
      }
      if ((state.mode === "guided" || state.exitOpen) && hud.telemetryBoard.mesh) {
        const tHits = raycaster.intersectObject(hud.telemetryBoard.mesh, false);
        if (tHits.length && tHits[0].uv) {
          const act = hitTestVRTelemetryUV(state, tHits[0].uv.x, tHits[0].uv.y);
          if (act) {
            applyVRAction(state, act, performance.now());
            refreshHud(null);
            return;
          }
        }
      }
      if (state.mode === "mystery" && diorama.mysterySphere) {
        const gHits = raycaster.intersectObject(diorama.mysterySphere, false);
        if (gHits.length) {
          const localPt = diorama.globeGroup.worldToLocal(gHits[0].point.clone());
          placeVRMysteryGuess(state, vec3ToLatLon([localPt.x, localPt.y, localPt.z]));
          refreshHud(null);
        }
      }
    };
    renderer.domElement.addEventListener("click", clickHandler);

    keyHandler = (e) => {
      if (e.key === "q" || e.key === "Q") comfort.snapTurn(-1);
      if (e.key === "e" || e.key === "E") comfort.snapTurn(1);
      if (e.key === "r" || e.key === "R") { applyVRAction(state, "recenter", performance.now()); doRecenter(); refreshHud(null); }
      if (e.key === "b" || e.key === "B") { state.consoleVisible = !state.consoleVisible; refreshHud(null); }
    };
    window.addEventListener("keydown", keyHandler);
    resizeHandler = positionPreviewCamera;
    window.addEventListener("resize", resizeHandler);

    const exitBtn = document.createElement("button");
    exitBtn.textContent = "Exit VR Preview";
    exitBtn.style.cssText =
      "position:fixed;top:10px;right:12px;z-index:210;background:#2A1B18;color:#F4EFE6;border:2px solid #D55E00;border-radius:8px;padding:8px 16px;min-height:44px;font-weight:700;cursor:pointer;";
    exitBtn.onclick = cleanup;
    overlay.appendChild(exitBtn);
  } else {
    const vrSession = createVRSession({
      renderer,
      referenceSpaceType: "local-floor",
      optionalFeatures: ["local-floor", "hand-tracking"],
      onBuildRig: () => buildRig(),
      onSessionEnd: () => cleanup(),
    });
    await vrSession.enterVR();
  }

  let disposed = false;
  let lastMs = performance.now();

  function tick(nowMs) {
    if (disposed) return;
    const dt = Math.min(0.1, (nowMs - lastMs) / 1000);
    lastMs = nowMs;

    if (state.playing && !state.calm && state.mode !== "mystery") {
      state.modelTimeSec += dt * 90;
      if (state.modelTimeSec > 1650) state.modelTimeSec = 0;
    }

    // Comfort fade-blink animation (150-250 ms)
    if (state.blinkUntilMs > nowMs) {
      const rem = (state.blinkUntilMs - nowMs) / 200;
      blinkQuad.visible = true;
      blinkMat.opacity = Math.sin(Math.min(1, Math.max(0, rem)) * Math.PI) * 0.65;
    } else {
      blinkQuad.visible = false;
      blinkMat.opacity = 0;
    }

    if (inputCtrl) inputCtrl.update(dt);
    diorama.updateFrame(state);
    hud.updateAll(state, inputCtrl ? inputCtrl.getHoveredId() : null);
    renderer.render(scene, camera);
  }

  renderer.setAnimationLoop(tick);

  window.__seismicVR = {
    getState: () => ({
      ...exportVRParitySnapshot(state, renderer.info.render),
      hudRedraws: {
        console: hud.consoleBoard.redrawCount,
        seismogram: hud.seismogramBoard.redrawCount,
        telemetry: hud.telemetryBoard.redrawCount,
      },
      yawDeg: comfort.yawDeg,
    }),
    pickOnset: (stationId, tSec) => {
      pickVRMysteryOnset(state, stationId, tSec);
      refreshHud(null);
      return window.__seismicVR.getState();
    },
    placeGuess: (latLon) => {
      placeVRMysteryGuess(state, latLon);
      refreshHud(null);
      return window.__seismicVR.getState();
    },
    applyAction: (actionId) => {
      applyVRAction(state, actionId, performance.now());
      if (actionId === "toggle_height") comfort.setViewpoint(state.heightMode, { blink: !state.calm });
      if (actionId === "recenter") doRecenter();
      refreshHud(null);
      return window.__seismicVR.getState();
    },
  };

  function cleanup() {
    if (disposed) return;
    disposed = true;
    renderer.setAnimationLoop(null);
    if (inputCtrl) inputCtrl.dispose();
    if (clickHandler) renderer.domElement.removeEventListener("click", clickHandler);
    if (keyHandler) window.removeEventListener("keydown", keyHandler);
    if (resizeHandler) window.removeEventListener("resize", resizeHandler);
    renderer.dispose();
    overlay.remove();
    if (typeof onExit === "function") onExit();
  }

  return { cleanup };
}
