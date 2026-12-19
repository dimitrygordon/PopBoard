// Module #18: Circuit Builder Quest 3S WebXR experience & ?xrsim=1 desktop preview.
// Tabletop 8x6 breadboard, exact MNA solver, 5A resettable fuse, Conventional vs Electron flow.
// Uses vendored Three.js r170 and public/shared/vr-kit/ helpers. Zero em dashes.

import * as THREE from "../../vendor/three/three.module.min.js";
import {
  createVRSession,
  isWebXRSupported,
  VRInput,
  createVRPanel,
  createVRComfort,
} from "../../shared/vr-kit/index.js";
import {
  CBV_CONSTANTS,
  CBV_VIEWPOINTS,
  CBV_DISCLAIMERS,
  visualChevronSpeed,
  lampGlowFromPower,
  solveCircuitMNA,
  clonePresetComponents,
  createCircuitVRState,
  toggleSwitchInState,
  resetFuseInState,
  getCircuitPanelButtons,
} from "./cbv-vr-model.js";

function isSimFlag() {
  return new URLSearchParams(window.location.search).get("xrsim") === "1";
}

function createOverlay() {
  const overlay = document.createElement("div");
  overlay.id = "cbvVrOverlay";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-label", "Circuit Builder VR View");
  Object.assign(overlay.style, {
    position: "fixed",
    inset: "0",
    zIndex: "9999",
    background: "#060A14",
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
  badge.textContent = "Circuit Builder VR (Quest 3S WebXR | Exact MNA Solver)";
  Object.assign(badge.style, {
    background: "rgba(17,24,39,0.92)",
    color: "#F3EAD6",
    border: "1px solid #56B4E9",
    borderRadius: "8px",
    padding: "8px 12px",
    font: "600 13px/1.3 system-ui, sans-serif",
    pointerEvents: "auto",
  });

  const exitBtn = document.createElement("button");
  exitBtn.type = "button";
  exitBtn.id = "cbvVrExitBtn";
  exitBtn.textContent = "Exit VR Preview";
  Object.assign(exitBtn.style, {
    background: "#1D2432",
    color: "#F3EAD6",
    border: "2px solid #E6B84C",
    borderRadius: "8px",
    padding: "8px 14px",
    font: "700 13px/1.2 system-ui, sans-serif",
    cursor: "pointer",
    pointerEvents: "auto",
  });

  bar.appendChild(badge);
  bar.appendChild(exitBtn);
  overlay.appendChild(bar);
  document.body.appendChild(overlay);
  return { overlay, exitBtn };
}

function createTelemetryBoard() {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 768;
  const ctx = canvas.getContext("2d");
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;

  const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.88, 0.66), mat);

  function draw(state) {
    const sol = state.solution;
    const vA = sol.nodeVoltages[state.probeNodeA] ?? 0;
    const vB = sol.nodeVoltages[state.probeNodeB] ?? 0;
    const dV = vA - vB;
    const br = sol.branches.find((b) => b.id === state.selectedBranchId) || sol.branches[0];

    ctx.fillStyle = "#111827";
    ctx.fillRect(0, 0, 1024, 768);
    ctx.strokeStyle = sol.fuseTripped ? "#E69F00" : "#56B4E9";
    ctx.lineWidth = 6;
    ctx.strokeRect(10, 10, 1004, 748);

    ctx.fillStyle = "#E6B84C";
    ctx.font = "700 58px system-ui, sans-serif";
    ctx.fillText("Multimeter & Kirchhoff Board", 36, 74);

    if (sol.fuseTripped) {
      ctx.fillStyle = "#E69F00";
      ctx.fillRect(36, 98, 952, 76);
      ctx.fillStyle = "#060A14";
      ctx.font = "700 44px system-ui, sans-serif";
      ctx.fillText(CBV_DISCLAIMERS.fuseBanner, 52, 150);
    } else {
      ctx.fillStyle = "#7CE8E0";
      ctx.font = "600 56px system-ui, sans-serif";
      ctx.fillText("Voltmeter (N" + state.probeNodeA + "-N" + state.probeNodeB + "): " + dV.toFixed(3) + " V", 36, 156);
    }

    ctx.fillStyle = "#F3EAD6";
    ctx.font = "600 56px system-ui, sans-serif";
    if (br) {
      ctx.fillText(
        "Branch " + br.id + ": " + (Math.abs(br.current) * 1000).toFixed(2) + " mA",
        36,
        234
      );
      ctx.fillText(
        "V_drop: " + Math.abs(br.voltage).toFixed(3) + " V  P: " + (Math.abs(br.power) * 1000).toFixed(1) + " mW",
        36,
        306
      );
    } else {
      ctx.fillText("Empty Board: Select a Preset", 36, 234);
    }

    ctx.fillStyle = "#56B4E9";
    ctx.font = "600 56px system-ui, sans-serif";
    ctx.fillText(
      "P_emf: " + sol.powerEmf.toFixed(3) + "W = P_tot: " + sol.powerDissipated.toFixed(3) + "W",
      36,
      384
    );

    ctx.fillStyle = "#B8B2A6";
    ctx.font = "500 24px system-ui, sans-serif";
    ctx.fillText(
      "KCL max residual: " + sol.maxKCLResidual.toExponential(1) + " A  |  KVL: " + sol.maxKVLResidual.toExponential(1) + " V  |  r_int = 0.1 ohm",
      36,
      442
    );

    if (state.showEquations) {
      ctx.fillStyle = "#1D2432";
      ctx.fillRect(32, 466, 960, 140);
      ctx.fillStyle = "#7CE8E0";
      ctx.font = "600 24px system-ui, sans-serif";
      ctx.fillText("Ohm's Law: V = I*R | KCL: sum(I) = 0 | KVL: sum(V) = 0 | P = V*I = I^2*R", 46, 504);
      ctx.fillStyle = "#E6B84C";
      ctx.font = "500 21px system-ui, sans-serif";
      ctx.fillText(CBV_DISCLAIMERS.lampOhmicNote, 46, 548);
      ctx.fillStyle = "#F3EAD6";
      ctx.fillText("Battery internal resistance r_int = 0.1 ohm; 5.0 A virtual resettable fuse.", 46, 588);
    } else {
      ctx.fillStyle = "#E6B84C";
      ctx.font = "600 22px system-ui, sans-serif";
      const flowLabel =
        state.flowMode === "conventional"
          ? "Flow: Conventional (+ -> -) Brass Chevrons"
          : "Flow: Electron (- -> +) Cyan Spheres";
      ctx.fillText(flowLabel, 36, 496);

      ctx.fillStyle = "#B8B2A6";
      ctx.font = "500 20px system-ui, sans-serif";
      // Wrap exact Tesla drift-velocity wording polish across 3 clean lines
      const words = CBV_DISCLAIMERS.driftVelocity.split(" ");
      let line = "";
      let y = 540;
      for (const w of words) {
        const test = line ? line + " " + w : w;
        if (ctx.measureText(test).width > 940) {
          ctx.fillText(line, 36, y);
          line = w;
          y += 30;
        } else {
          line = test;
        }
      }
      if (line) ctx.fillText(line, 36, y);
    }

    ctx.fillStyle = "#56B4E9";
    ctx.font = "600 24px system-ui, sans-serif";
    ctx.fillText("Preset: " + state.presetId + "  |  30-deg Snap Turn Only", 36, 718);

    tex.needsUpdate = true;
  }

  return { mesh, draw };
}

function gridToLocal(col, row) {
  return new THREE.Vector3((col - 3.5) * 0.085, 0.025, (row - 2.5) * 0.085);
}

export function initCircuitBuilderVR() {
  const enterBtn = document.getElementById("vrEnterBtn");
  if (!enterBtn) return null;

  const state = createCircuitVRState("series");
  const originY = 1.18;
  const originZ = -0.88;

  let renderer, scene, camera, rig, vrInput, sessionCtrl, comfort, overlayRefs;
  let panel, telemetry, boardGroup, compGroup, chevMesh, lampGlowMat;
  let branchPaths = [];
  let dirtyHUD = true;
  let simActive = false;
  let animPhase = 0;
  const dummy = new THREE.Object3D();

  function rebuildBoardComponents() {
    while (compGroup.children.length) {
      compGroup.remove(compGroup.children[0]);
    }
    branchPaths = [];
    lampGlowMat = null;

    const sol = state.solution;
    const wireMat = new THREE.MeshLambertMaterial({ color: 0x94a3b8 });
    const brassMat = new THREE.MeshLambertMaterial({ color: 0xe6b84c });
    const cyanMat = new THREE.MeshLambertMaterial({ color: 0x56b4e9 });
    const bodyMat = new THREE.MeshLambertMaterial({ color: 0x1d2432 });

    for (const comp of state.components) {
      const a = gridToLocal(comp.pA[0], comp.pA[1]);
      const b = gridToLocal(comp.pB[0], comp.pB[1]);
      const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
      const dir = new THREE.Vector3().subVectors(b, a);
      const len = dir.length() || 0.085;
      const yaw = Math.atan2(dir.x, dir.z);

      const br = sol.branches.find((x) => x.id === comp.id);
      const current = br ? br.current : 0;

      // Connecting lead rod
      const lead = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, len, 8), wireMat);
      lead.position.copy(mid);
      lead.rotation.set(Math.PI / 2, 0, -yaw);
      compGroup.add(lead);

      if (comp.type === "battery") {
        const grp = new THREE.Group();
        grp.position.set(mid.x, 0.055, mid.z);
        grp.rotation.y = yaw;
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.045, 0.11), bodyMat);
        const capPlus = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.047, 0.022), brassMat);
        capPlus.position.z = -0.055;
        const capMinus = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.047, 0.022), cyanMat);
        capMinus.position.z = 0.055;
        grp.add(body, capPlus, capMinus);
        compGroup.add(grp);
      } else if (comp.type === "resistor") {
        const body = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.08, 12), brassMat);
        body.position.set(mid.x, 0.042, mid.z);
        body.rotation.set(Math.PI / 2, 0, -yaw);
        compGroup.add(body);
      } else if (comp.type === "lamp") {
        const power = br ? Math.abs(br.power) : 0;
        const glow = lampGlowFromPower(power);
        lampGlowMat = new THREE.MeshBasicMaterial({
          color: glow.intensity > 0.05 ? 0xe6b84c : 0x334155,
          transparent: true,
          opacity: 0.35 + glow.intensity * 0.65,
        });
        const dome = new THREE.Mesh(new THREE.SphereGeometry(0.036, 16, 12), lampGlowMat);
        dome.position.set(mid.x, 0.06, mid.z);
        compGroup.add(dome);
      } else if (comp.type === "switch") {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.01, 0.09), brassMat);
        blade.position.set(mid.x, comp.closed ? 0.04 : 0.07, mid.z);
        blade.rotation.set(comp.closed ? 0 : -Math.PI / 4, yaw, 0);
        compGroup.add(blade);
      }

      branchPaths.push({ a, b, current, isBattery: comp.type === "battery" });
    }
  }

  function updateChevrons(dt) {
    if (!chevMesh) return;
    animPhase += dt;
    const isConv = state.flowMode === "conventional";
    chevMesh.material.color.set(isConv ? "#E6B84C" : "#56B4E9");

    let idx = 0;
    const perBranch = Math.min(12, Math.floor(CBV_CONSTANTS.MAX_CHEVRONS / Math.max(1, branchPaths.length)));
    const p = new THREE.Vector3();

    for (const bp of branchPaths) {
      const speed = visualChevronSpeed(bp.current);
      if (speed <= 0) continue;
      // Conventional flows nPlus->nMinus for passive (I>0), opposite for electron flow
      const dirSign = (bp.current >= 0 ? 1 : -1) * (isConv ? 1 : -1) * (bp.isBattery ? -1 : 1);
      for (let j = 0; j < perBranch && idx < CBV_CONSTANTS.MAX_CHEVRONS; j++) {
        let u = (j / perBranch + animPhase * speed * 1.4 * dirSign) % 1;
        if (u < 0) u += 1;
        p.lerpVectors(bp.a, bp.b, u);
        dummy.position.set(p.x, 0.05, p.z);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        chevMesh.setMatrixAt(idx, dummy.matrix);
        idx++;
      }
    }
    chevMesh.count = idx;
    chevMesh.instanceMatrix.needsUpdate = true;
  }

  function buildScene() {
    scene = new THREE.Scene();
    scene.background = new THREE.Color("#060A14");

    camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.05, 40);
    camera.position.set(0, 1.48, 0.85);
    camera.lookAt(0, originY, originZ);

    rig = new THREE.Group();
    rig.add(camera);
    scene.add(rig);

    scene.add(new THREE.AmbientLight(0xffffff, 0.85));
    const dl = new THREE.DirectionalLight(0xfff3d6, 0.75);
    dl.position.set(1.5, 3, 2);
    scene.add(dl);

    // Tilted 15-deg breadboard group
    boardGroup = new THREE.Group();
    boardGroup.position.set(0, originY, originZ);
    boardGroup.rotation.x = 15 * (Math.PI / 180);
    scene.add(boardGroup);

    const boardMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.78, 0.03, 0.52),
      new THREE.MeshLambertMaterial({ color: 0x111827 })
    );
    boardGroup.add(boardMesh);

    // 8 x 6 = 48 brass turret sockets in 1 InstancedMesh
    const socketInst = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.011, 0.013, 0.02, 10),
      new THREE.MeshLambertMaterial({ color: 0xe6b84c }),
      48
    );
    let sIdx = 0;
    for (let c = 0; c < 8; c++) {
      for (let r = 0; r < 6; r++) {
        const pt = gridToLocal(c, r);
        dummy.position.set(pt.x, 0.02, pt.z);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        socketInst.setMatrixAt(sIdx++, dummy.matrix);
      }
    }
    socketInst.instanceMatrix.needsUpdate = true;
    boardGroup.add(socketInst);

    compGroup = new THREE.Group();
    boardGroup.add(compGroup);

    // Single InstancedMesh for current-flow chevrons/beads (<= 256, 1 draw call)
    chevMesh = new THREE.InstancedMesh(
      new THREE.OctahedronGeometry(0.009, 0),
      new THREE.MeshBasicMaterial({ color: 0xe6b84c, toneMapped: false }),
      CBV_CONSTANTS.MAX_CHEVRONS
    );
    chevMesh.count = 0;
    boardGroup.add(chevMesh);

    // World-space Control Console
    panel = createVRPanel({
      title: "Circuit Controls",
      width: 1024,
      height: 1024,
      worldWidth: 0.78,
      columns: 3,
      buttons: getCircuitPanelButtons(state),
      THREE,
    });
    panel.mesh.position.set(1.00, originY + 0.10, -0.82);
    panel.mesh.rotation.y = -26 * (Math.PI / 180);
    scene.add(panel.mesh);

    telemetry = createTelemetryBoard();
    telemetry.mesh.position.set(-1.02, originY + 0.14, -0.92);
    telemetry.mesh.rotation.y = 26 * (Math.PI / 180);
    scene.add(telemetry.mesh);

    comfort = createVRComfort({
      snapAngleDeg: 30,
      viewpoints: CBV_VIEWPOINTS,
      initialViewpointId: "workbench",
      rig,
    });

    rebuildBoardComponents();
    refreshHUD();
  }

  function refreshHUD() {
    panel.setButtons(getCircuitPanelButtons(state));
    panel.render();
    telemetry.draw(state);
    panel.mesh.visible = state.hudVisible;
    telemetry.mesh.visible = state.hudVisible;
    dirtyHUD = false;
  }

  function loadPreset(presetId) {
    state.presetId = presetId;
    state.components = clonePresetComponents(presetId);
    state.solution = solveCircuitMNA(state.components);
    state.selectedBranchId = state.components[1] ? state.components[1].id : (state.components[0] ? state.components[0].id : null);
    rebuildBoardComponents();
    dirtyHUD = true;
  }

  function handleAction(id) {
    if (id === "preset-series") loadPreset("series");
    else if (id === "preset-parallel") loadPreset("parallel");
    else if (id === "preset-bridge") loadPreset("bridge");
    else if (id === "preset-lamp") loadPreset("switchLamp");
    else if (id === "preset-short") loadPreset("shortTest");
    else if (id === "preset-clear") loadPreset("clear");
    else if (id === "toggle-flow") {
      state.flowMode = state.flowMode === "conventional" ? "electron" : "conventional";
      dirtyHUD = true;
    } else if (id === "toggle-switch") {
      toggleSwitchInState(state);
      rebuildBoardComponents();
      dirtyHUD = true;
    } else if (id === "reset-fuse") {
      resetFuseInState(state);
      rebuildBoardComponents();
      dirtyHUD = true;
    } else if (id === "cycle-probe") {
      const nodes = Object.keys(state.solution.nodeVoltages).map(Number);
      if (nodes.length >= 2) {
        const idx = nodes.indexOf(state.probeNodeA);
        state.probeNodeA = nodes[(idx + 1) % nodes.length];
        if (state.probeNodeA === state.probeNodeB) state.probeNodeA = nodes[(idx + 2) % nodes.length];
      }
      dirtyHUD = true;
    } else if (id === "toggle-eq") {
      state.showEquations = !state.showEquations;
      dirtyHUD = true;
    } else if (id === "cycle-view") {
      state.viewpointIndex = (state.viewpointIndex + 1) % CBV_VIEWPOINTS.length;
      comfort.setViewpoint(CBV_VIEWPOINTS[state.viewpointIndex].id);
      dirtyHUD = true;
    } else if (id === "recenter") {
      state.seated = !state.seated;
      comfort.setHeightOffset(state.seated ? -0.35 : 0);
      dirtyHUD = true;
    }
  }

  function ensureRenderer() {
    if (renderer) return;
    overlayRefs = createOverlay();
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.xr.enabled = true;
    overlayRefs.overlay.appendChild(renderer.domElement);

    buildScene();

    vrInput = new VRInput(THREE, renderer, rig, {
      interactables: [panel.mesh],
      onSelect: (hit) => {
        if (hit && hit.object === panel.mesh && hit.uv) {
          const btn = panel.hitTestUV(hit.uv.x, hit.uv.y);
          if (btn) handleAction(btn.id);
        }
      },
      onSecondaryPress: () => {
        state.hudVisible = !state.hudVisible;
        dirtyHUD = true;
      },
    });

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    renderer.domElement.addEventListener("pointerdown", (ev) => {
      if (!simActive) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects([panel.mesh], false);
      if (hits.length && hits[0].uv) {
        const btn = panel.hitTestUV(hits[0].uv.x, hits[0].uv.y);
        if (btn) handleAction(btn.id);
      }
    });

    sessionCtrl = createVRSession({
      renderer,
      onBuildRig: () => { if (!rig.parent) scene.add(rig); },
      onSessionStart: () => { overlayRefs.overlay.style.display = "flex"; },
      onSessionEnd: () => { if (!simActive) overlayRefs.overlay.style.display = "none"; },
    });

    overlayRefs.exitBtn.addEventListener("click", () => {
      simActive = false;
      overlayRefs.overlay.style.display = "none";
      renderer.setAnimationLoop(null);
      if (sessionCtrl.isActive()) sessionCtrl.exitVR();
    });

    window.addEventListener("resize", () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    });

    let lastTs = performance.now();
    renderer.setAnimationLoop((ts) => {
      const frameDt = Math.min(0.05, (ts - lastTs) / 1000);
      lastTs = ts;

      updateChevrons(frameDt);

      if (vrInput && sessionCtrl.isActive()) {
        const axes = vrInput.update();
        if (axes && Math.abs(axes.rightX || 0) > 0.01) {
          comfort.updateSnapTurn(axes.rightX, ts);
        }
      }

      if (dirtyHUD) refreshHUD();
      renderer.render(scene, camera);

      window.__circuitBuilderVR = {
        drawCalls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        state: { presetId: state.presetId, flowMode: state.flowMode, fuseTripped: state.solution.fuseTripped },
      };
    });
  }

  enterBtn.addEventListener("click", async () => {
    ensureRenderer();
    if (await isWebXRSupported(navigator)) {
      await sessionCtrl.enterVR();
    } else {
      simActive = true;
      overlayRefs.overlay.style.display = "flex";
    }
  });

  if (isSimFlag()) {
    ensureRenderer();
    simActive = true;
    overlayRefs.overlay.style.display = "flex";
  }

  return { state };
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => initCircuitBuilderVR(), { once: true });
  } else {
    initCircuitBuilderVR();
  }
}
