// Meta Quest 3S WebXR entry point for PopBoard Sim 3: Buoyancy & Fluid Pressure.
// Supports native Quest 3S WebXR sessions AND ?xrsim=1 desktop WebXR preview mode.

import * as THREE from "../../vendor/three/three.module.min.js";
import {
  createVRButton,
  createVRSession,
  createVRComfort,
  VRInput,
  SNAP_TURN_DEG,
} from "../../shared/vr-kit/index.js";
import {
  FLUIDS,
  GRAVITIES,
  MATERIALS,
  MATERIAL_ORDER,
  TANK_DEPTH,
  DEFAULT_DT,
  clamp,
  cubeGeometry,
  recommendedSubForFluid,
  analyzeSubmersible,
  createBodyState,
  evaluateBodyAtY,
  stepBodyRK4,
} from "../buoyancy-physics.js";
import { createBuoyancyVRScene } from "./buoyancy-vr-scene.js";
import { createBuoyancyVRHud } from "./buoyancy-vr-hud.js";
import { createBuoyancyVRInteraction } from "./buoyancy-vr-interact.js";

export async function mountBuoyancyVR({ buttonContainer, simContainer, desktopShell, xrsim = false } = {}) {
  const O_y = 1.05;

  const vrState = {
    mode: "blocks",
    fluidId: "water",
    gravityId: "earth",
    materialIndex: 0,
    materialId: "pine",
    materialShort: "Pine",
    materialPlacard: MATERIALS.pine.placard,
    materialColor: MATERIALS.pine.colorHex,
    mass: MATERIALS.pine.mass,
    volume: MATERIALS.pine.volume,
    bodyH: 0.20,
    heldOnScale: false,
    heldTopDepth: 0.60,
    showPressure: true,
    subId: "earth_sub",
    ballastFraction: 0.50,
    viewpoint: "front",
    stateLabel: "FLOATS",
    fluidLabel: FLUIDS.water.shortName,
    gravityLabel: GRAVITIES.earth.name + " g",
  };

  const body = createBodyState({ y: -0.11, v: 0, mass: vrState.mass, volume: vrState.volume });

  function syncPhysicsParams(resetPos = false) {
    const fluid = FLUIDS[vrState.fluidId];
    const grav = GRAVITIES[vrState.gravityId];
    vrState.fluidLabel = fluid.shortName;
    vrState.gravityLabel = grav.name + " g";
    if (vrState.mode === "submersible") {
      const subInfo = analyzeSubmersible({
        subId: vrState.subId,
        ballastFraction: vrState.ballastFraction,
        rhoFluid: fluid.rho,
        g: grav.g,
        P0: fluid.P0,
      });
      body.mass = subInfo.totalMass;
      body.volume = subInfo.sub.volume;
      body.H = subInfo.sub.H;
      body.A = subInfo.sub.A;
      vrState.mass = subInfo.totalMass;
      vrState.bodyH = subInfo.sub.H;
      vrState.stateLabel = subInfo.buoyancyState;
      if (resetPos) {
        body.y = -1.05;
        body.v = 0;
      }
      return subInfo;
    } else {
      const mat = MATERIALS[vrState.materialId];
      const geom = cubeGeometry(mat.volume);
      body.mass = mat.mass;
      body.volume = geom.V;
      body.H = geom.H;
      body.A = geom.A;
      vrState.mass = mat.mass;
      vrState.bodyH = geom.H;
      vrState.materialShort = mat.name.split(" ")[0];
      vrState.materialPlacard = mat.placard;
      vrState.materialColor = mat.colorHex;
      const rhoObj = mat.mass / geom.V;
      vrState.stateLabel = rhoObj < fluid.rho ? "FLOATS" : "SINKS";
      if (resetPos) {
        body.y = 0.06;
        body.v = 0;
      }
      return null;
    }
  }

  let renderer = null;
  let scene = null;
  let camera = null;
  let rig = null;
  let comfort = null;
  let vrInput = null;
  let diorama = null;
  let hud = null;
  let interact = null;
  let running = false;

  function buildSceneAndRig() {
    if (scene) return;
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x060a14);

    const hemi = new THREE.HemisphereLight(0xf3ead6, 0x111827, 0.95);
    scene.add(hemi);
    const dir = new THREE.DirectionalLight(0xfff3d6, 0.75);
    dir.position.set(1.5, 3.0, 2.0);
    scene.add(dir);

    camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.05, 40);
    camera.position.set(0, 1.32, 0.35);

    rig = new THREE.Group();
    rig.name = "buoyancy-vr-rig";
    rig.add(camera);
    scene.add(rig);

    comfort = createVRComfort({
      snapAngleDeg: SNAP_TURN_DEG,
      rig,
      viewpoints: [
        { id: "front", label: "Front Bench", position: [0, 0, 0.25], yawDeg: 0 },
        { id: "sub", label: "Sub Cutaway", position: [-0.16, -0.05, -0.35], yawDeg: 0 },
      ],
      initialViewpointId: "front",
    });

    diorama = createBuoyancyVRScene({ THREE, O_y });
    scene.add(diorama.root);

    const subInfo = syncPhysicsParams(false);
    const fluid = FLUIDS[vrState.fluidId];
    const grav = GRAVITIES[vrState.gravityId];
    const evalData = evaluateBodyAtY(body, { rhoFluid: fluid.rho, g: grav.g, P0: fluid.P0, tankDepth: TANK_DEPTH });

    hud = createBuoyancyVRHud({ THREE, vrState, evalData, subInfo, O_y });
    scene.add(hud.consolePanel.mesh);
    scene.add(hud.telemetryPanel.mesh);

    interact = createBuoyancyVRInteraction({
      THREE,
      consolePanel: hud.consolePanel,
      onAction: handleButtonAction,
    });

    diorama.syncFromState(vrState, evalData, fluid);
  }

  function handleButtonAction(id) {
    if (id === "mode_blocks") {
      vrState.mode = "blocks";
      syncPhysicsParams(false);
    } else if (id === "mode_sub") {
      vrState.mode = "submersible";
      vrState.heldOnScale = false;
      vrState.subId = recommendedSubForFluid(vrState.fluidId);
      syncPhysicsParams(true);
    } else if (id === "sub_hull") {
      vrState.subId = vrState.subId === "titan_sub" ? "earth_sub" : "titan_sub";
      if (vrState.subId === "titan_sub") {
        vrState.fluidId = "methane";
        vrState.gravityId = "titan";
      } else if (vrState.fluidId === "methane") {
        vrState.fluidId = "water";
        vrState.gravityId = "earth";
      }
      syncPhysicsParams(false);
    } else if (id === "fluid_water") {
      vrState.fluidId = "water";
      vrState.gravityId = "earth";
      if (vrState.mode === "submersible") vrState.subId = "earth_sub";
      syncPhysicsParams(false);
    } else if (id === "fluid_brine") {
      vrState.fluidId = "brine";
      vrState.gravityId = "earth";
      if (vrState.mode === "submersible") vrState.subId = "earth_sub";
      syncPhysicsParams(false);
    } else if (id === "fluid_methane") {
      vrState.fluidId = "methane";
      vrState.gravityId = "titan";
      if (vrState.mode === "submersible") vrState.subId = "titan_sub";
      syncPhysicsParams(false);
    } else if (id === "toggle_grav") {
      vrState.gravityId = vrState.gravityId === "earth" ? "titan" : "earth";
      syncPhysicsParams(false);
    } else if (id === "next_mat") {
      vrState.materialIndex = (vrState.materialIndex + 1) % MATERIAL_ORDER.length;
      vrState.materialId = MATERIAL_ORDER[vrState.materialIndex];
      syncPhysicsParams(false);
    } else if (id === "toggle_scale") {
      vrState.heldOnScale = !vrState.heldOnScale;
    } else if (id === "sub_flood") {
      vrState.ballastFraction = clamp(vrState.ballastFraction + 0.10, 0, 1);
      syncPhysicsParams(false);
    } else if (id === "sub_blow") {
      vrState.ballastFraction = clamp(vrState.ballastFraction - 0.10, 0, 1);
      syncPhysicsParams(false);
    } else if (id === "toggle_pressure") {
      vrState.showPressure = !vrState.showPressure;
    } else if (id === "toggle_view") {
      vrState.viewpoint = vrState.viewpoint === "front" ? "sub" : "front";
      if (comfort) comfort.setViewpoint(vrState.viewpoint, { blink: true });
    } else if (id === "action_primary") {
      if (vrState.mode === "submersible") {
        const subInfo = syncPhysicsParams(false);
        if (subInfo && subInfo.canAchieveNeutral) {
          vrState.ballastFraction = subInfo.fNeutral;
          syncPhysicsParams(false);
          body.v = 0;
        }
      } else {
        vrState.heldOnScale = false;
        syncPhysicsParams(true);
      }
    }
    if (hud) {
      hud.updateConsole(vrState);
      const fluid = FLUIDS[vrState.fluidId];
      const grav = GRAVITIES[vrState.gravityId];
      const subInfo = vrState.mode === "submersible" ? syncPhysicsParams(false) : null;
      const evalData = evaluateBodyAtY(body, { rhoFluid: fluid.rho, g: grav.g, P0: fluid.P0, tankDepth: TANK_DEPTH });
      hud.updateTelemetry(vrState, evalData, subInfo, performance.now(), true);
    }
  }

  function ensureRenderer(targetEl) {
    if (renderer) {
      if (targetEl && renderer.domElement.parentNode !== targetEl) {
        targetEl.innerHTML = "";
        targetEl.appendChild(renderer.domElement);
      }
      return;
    }
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.xr.enabled = true;
    if (targetEl) {
      targetEl.innerHTML = "";
      targetEl.appendChild(renderer.domElement);
    }
    window.addEventListener("resize", () => {
      if (!renderer || !camera) return;
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    });
  }

  let accum = 0;
  let lastMs = performance.now();

  function renderLoop(nowMs) {
    if (!running || !renderer || !scene || !camera) return;
    const dt = Math.min((nowMs - lastMs) / 1000, 0.05);
    lastMs = nowMs;

    const fluid = FLUIDS[vrState.fluidId];
    const grav = GRAVITIES[vrState.gravityId];
    const heldY = vrState.heldOnScale && vrState.mode !== "submersible" ? -(vrState.heldTopDepth + body.H) : null;

    accum += dt;
    let evalData = null;
    while (accum >= DEFAULT_DT) {
      evalData = stepBodyRK4(body, {
        rhoFluid: fluid.rho,
        g: grav.g,
        P0: fluid.P0,
        dt: DEFAULT_DT,
        tankDepth: TANK_DEPTH,
        heldY,
      });
      accum -= DEFAULT_DT;
    }
    if (!evalData) {
      evalData = evaluateBodyAtY(body, { rhoFluid: fluid.rho, g: grav.g, P0: fluid.P0, tankDepth: TANK_DEPTH });
    }

    if (vrInput) {
      vrInput.update(dt);
    }

    const subInfo = vrState.mode === "submersible"
      ? analyzeSubmersible({ subId: vrState.subId, ballastFraction: vrState.ballastFraction, rhoFluid: fluid.rho, g: grav.g, P0: fluid.P0 })
      : null;

    diorama.syncFromState(vrState, evalData, fluid);
    hud.updateTelemetry(vrState, evalData, subInfo, nowMs);
    renderer.render(scene, camera);
  }

  function startXrSimPreview() {
    if (desktopShell) desktopShell.classList.add("hidden");
    if (simContainer) simContainer.classList.remove("hidden");
    ensureRenderer(simContainer);
    buildSceneAndRig();
    camera.position.set(0.0, O_y + 0.18, 0.88);
    camera.lookAt(0.0, O_y + 0.04, -0.90);
    running = true;
    lastMs = performance.now();
    renderer.setAnimationLoop(renderLoop);
  }

  let vrSession = null;
  if (buttonContainer) {
    ensureRenderer(null);
    buildSceneAndRig();
    vrSession = createVRSession({
      renderer,
      onBuildRig: () => {
        if (!vrInput) {
          vrInput = new VRInput(THREE, renderer, rig, {
            onSelectStart: (_i, ray) => {
              if (interact && ray) interact.handleSelect(ray);
            },
            onHover: (_i, ray) => {
              if (interact && ray) interact.updateHover(ray);
            },
            onThumbstick: (_i, stick, _dt, source) => {
              if (!comfort || !stick) return;
              if (!source || !source.handedness || source.handedness === "right") {
                comfort.processThumbstick(stick.rawX, performance.now());
              }
            },
            onSecondaryButton: () => {
              if (hud && hud.consolePanel && hud.consolePanel.mesh) {
                hud.consolePanel.mesh.visible = !hud.consolePanel.mesh.visible;
              }
            },
          });
        }
      },
      onSessionStart: () => {
        running = true;
        lastMs = performance.now();
        renderer.setAnimationLoop(renderLoop);
      },
      onSessionEnd: () => {
        running = false;
        renderer.setAnimationLoop(null);
      },
    });

    const vrBtn = createVRButton({
      sessionController: vrSession,
      labelEnter: "Enter VR (Quest 3S)",
      labelUnsupported: "VR (Quest 3S)",
      hideWhenUnsupported: false,
    });
    buttonContainer.appendChild(vrBtn.button);
  }

  if (xrsim) {
    startXrSimPreview();
  }

  window.__buoyancyVR = {
    active: xrsim,
    snapTurnDeg: SNAP_TURN_DEG,
    getState: () => ({ ...vrState }),
    action: handleButtonAction,
    getMetrics: () => ({
      drawCalls: renderer ? renderer.info.render.calls : 0,
      triangles: renderer ? renderer.info.render.triangles : 0,
      consoleLayout: hud ? hud.consolePanel.getLayout() : null,
      telemetryLayout: hud ? hud.telemetryPanel.getLayout() : null,
      telemetryRenderCount: hud ? hud.getTelemetryRenderCount() : 0,
      viewpoint: comfort ? comfort.getViewpoint() : null,
    }),
  };

  return { vrSession, startXrSimPreview };
}
