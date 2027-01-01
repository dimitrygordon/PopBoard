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
  wrapLabelWords,
  telemetryRowFit,
  panelPose,
  CBV_PANEL,
} from "./cbv-vr-model.js";
import { createFillTextProbe, effectivePx, meshWorldWidth } from "./cbv-vr-text.js";

const consoleProbe = createFillTextProbe();
const boardProbe = createFillTextProbe();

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
    font: "600 14px/1.3 system-ui, sans-serif",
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
    padding: "10px 14px",
    minHeight: "44px",
    font: "700 14px/1.2 system-ui, sans-serif",
    cursor: "pointer",
    pointerEvents: "auto",
  });

  bar.appendChild(badge);
  bar.appendChild(exitBtn);
  overlay.appendChild(bar);
  document.body.appendChild(overlay);
  if (isSimFlag()) bar.style.display = "none";
  return { overlay, exitBtn };
}

function createTelemetryBoard() {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = CBV_PANEL.boardHeight;
  canvas.dataset.vrPanel = "1";
  const ctx = canvas.getContext("2d");
  boardProbe.wrap(ctx);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;

  const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(CBV_PANEL.worldWidth, CBV_PANEL.worldWidth * CBV_PANEL.boardHeight / 1024), mat);

  function drawWrapped(text, x, y, maxW, px, align) {
    const wrapped = wrapLabelWords(text, maxW, px);
    ctx.textAlign = align || "left";
    wrapped.lines.forEach((line, i) => ctx.fillText(line, x, y + i * (px + 8)));
    return wrapped.lines.length;
  }

  function draw(state) {
    const sol = state.solution;
    const vA = sol.nodeVoltages[state.probeNodeA] ?? 0;
    const vB = sol.nodeVoltages[state.probeNodeB] ?? 0;
    const dV = vA - vB;
    const br = sol.branches.find((b) => b.id === state.selectedBranchId) || sol.branches[0];
    const pad = 36;
    const rowW = 1024 - pad * 2;
    const px = CBV_PANEL.minText;
    boardProbe.reset();

    const boardH = canvas.height;
    ctx.fillStyle = "#131B26";
    ctx.fillRect(0, 0, 1024, boardH);
    ctx.strokeStyle = sol.fuseTripped ? "#E6A82E" : "#56B4E9";
    ctx.lineWidth = 6;
    ctx.strokeRect(10, 10, 1004, boardH - 20);

    ctx.fillStyle = "#F4EFE6";
    ctx.font = "700 " + CBV_PANEL.titlePx + "px Inter, system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillText("Multimeter Board", pad, 88);

    const rows = [];
    if (sol.fuseTripped) rows.push({ label: "Fuse", value: "Tripped" });
    rows.push({ label: "Voltmeter", value: dV.toFixed(3) + " V" });
    if (br) {
      rows.push({ label: "Branch " + br.id, value: (Math.abs(br.current) * 1000).toFixed(2) + " mA" });
      rows.push({ label: "Voltage drop", value: Math.abs(br.voltage).toFixed(3) + " V" });
      rows.push({ label: "Power", value: (Math.abs(br.power) * 1000).toFixed(1) + " mW" });
    } else {
      rows.push({ label: "Board", value: "Select a preset" });
    }
    rows.push({ label: "Source power", value: sol.powerEmf.toFixed(3) + " W" });
    rows.push({ label: "Load power", value: sol.powerDissipated.toFixed(3) + " W" });
    rows.push({ label: "KCL residual", value: sol.maxKCLResidual.toExponential(1) + " A" });
    rows.push({ label: "KVL residual", value: sol.maxKVLResidual.toExponential(1) + " V" });
    rows.push({
      label: "Flow",
      value: state.flowMode === "conventional" ? "Conventional" : "Electron"
    });
    rows.push({ label: "Preset", value: state.presetId });

    ctx.font = "700 " + px + "px Inter, system-ui, sans-serif";
    ctx.textBaseline = "middle";
    let y = 156;
    for (const row of rows) {
      const fit = telemetryRowFit(row.label, row.value, rowW, px);
      ctx.fillStyle = "#B9C4D4";
      ctx.textAlign = "left";
      fit.labelWrap.lines.forEach((line, i) => ctx.fillText(line, pad, y + i * (px + 8)));
      ctx.fillStyle = "#F4EFE6";
      ctx.textAlign = "right";
      fit.valueWrap.lines.forEach((line, i) => ctx.fillText(line, pad + rowW, y + i * (px + 8)));
      y += Math.max(fit.labelWrap.lines.length, fit.valueWrap.lines.length) * (px + 8) + 10;
    }

    ctx.fillStyle = "#B9C4D4";
    ctx.font = "600 " + px + "px Inter, system-ui, sans-serif";
    ctx.textAlign = "left";
    if (state.showEquations) {
      drawWrapped("V = I R", pad, y + 20, rowW, px, "left");
      drawWrapped("KCL sum I = 0", pad, y + 20 + (px + 12), rowW, px, "left");
      drawWrapped("P = V I", pad, y + 20 + 2 * (px + 12), rowW, px, "left");
    } else {
      drawWrapped("Arrow speed scaled for clarity", pad, y + 20, rowW, px, "left");
    }
    const captionLines = state.showEquations ? 3 : wrapLabelWords("Arrow speed scaled for clarity", rowW, px).lines.length;
    const captionStep = state.showEquations ? (px + 12) : (px + 8);
    const needH = Math.ceil(y + 20 + captionLines * captionStep + 36);
    if (canvas.height !== needH) {
      canvas.height = needH;
      mesh.geometry.dispose();
      mesh.geometry = new THREE.PlaneGeometry(CBV_PANEL.worldWidth, CBV_PANEL.worldWidth * needH / 1024);
      draw(state);
      return;
    }

    tex.needsUpdate = true;
  }

  return { mesh, draw, canvas };
}

export function paintCircuitBoard(canvas, state) {
  const board = createTelemetryBoardForCanvas(canvas);
  board.draw(state);
  return board;
}

function createTelemetryBoardForCanvas(canvas) {
  const ctx = canvas.getContext("2d");
  boardProbe.wrap(ctx);
  function drawWrapped(text, x, y, maxW, px, align) {
    const wrapped = wrapLabelWords(text, maxW, px);
    ctx.textAlign = align || "left";
    wrapped.lines.forEach((line, i) => ctx.fillText(line, x, y + i * (px + 8)));
    return wrapped.lines.length;
  }
  function draw(state) {
    const sol = state.solution;
    const vA = sol.nodeVoltages[state.probeNodeA] ?? 0;
    const vB = sol.nodeVoltages[state.probeNodeB] ?? 0;
    const dV = vA - vB;
    const br = sol.branches.find((b) => b.id === state.selectedBranchId) || sol.branches[0];
    const pad = 36;
    const rowW = 1024 - pad * 2;
    const px = CBV_PANEL.minText;
    boardProbe.reset();
    const boardH = canvas.height;
    ctx.fillStyle = "#131B26";
    ctx.fillRect(0, 0, 1024, boardH);
    ctx.fillStyle = "#F4EFE6";
    ctx.font = "700 " + CBV_PANEL.titlePx + "px Inter, system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillText("Multimeter Board", pad, 88);
    const rows = [];
    if (sol.fuseTripped) rows.push({ label: "Fuse", value: "Tripped" });
    rows.push({ label: "Voltmeter", value: dV.toFixed(3) + " V" });
    if (br) {
      rows.push({ label: "Branch " + br.id, value: (Math.abs(br.current) * 1000).toFixed(2) + " mA" });
      rows.push({ label: "Voltage drop", value: Math.abs(br.voltage).toFixed(3) + " V" });
      rows.push({ label: "Power", value: (Math.abs(br.power) * 1000).toFixed(1) + " mW" });
    } else {
      rows.push({ label: "Board", value: "Select a preset" });
    }
    rows.push({ label: "Source power", value: sol.powerEmf.toFixed(3) + " W" });
    rows.push({ label: "Load power", value: sol.powerDissipated.toFixed(3) + " W" });
    rows.push({ label: "KCL residual", value: sol.maxKCLResidual.toExponential(1) + " A" });
    rows.push({ label: "KVL residual", value: sol.maxKVLResidual.toExponential(1) + " V" });
    rows.push({ label: "Flow", value: state.flowMode === "conventional" ? "Conventional" : "Electron" });
    rows.push({ label: "Preset", value: state.presetId });
    ctx.font = "700 " + px + "px Inter, system-ui, sans-serif";
    ctx.textBaseline = "middle";
    let y = 156;
    for (const row of rows) {
      const fit = telemetryRowFit(row.label, row.value, rowW, px);
      ctx.fillStyle = "#B9C4D4";
      ctx.textAlign = "left";
      fit.labelWrap.lines.forEach((line, i) => ctx.fillText(line, pad, y + i * (px + 8)));
      ctx.fillStyle = "#F4EFE6";
      ctx.textAlign = "right";
      fit.valueWrap.lines.forEach((line, i) => ctx.fillText(line, pad + rowW, y + i * (px + 8)));
      y += Math.max(fit.labelWrap.lines.length, fit.valueWrap.lines.length) * (px + 8) + 10;
    }
    ctx.fillStyle = "#B9C4D4";
    ctx.font = "600 " + px + "px Inter, system-ui, sans-serif";
    ctx.textAlign = "left";
    if (state.showEquations) {
      drawWrapped("V = I R", pad, y + 20, rowW, px, "left");
      drawWrapped("KCL sum I = 0", pad, y + 20 + (px + 12), rowW, px, "left");
      drawWrapped("P = V I", pad, y + 20 + 2 * (px + 12), rowW, px, "left");
    } else {
      drawWrapped("Arrow speed scaled for clarity", pad, y + 20, rowW, px, "left");
    }
    const captionLines = state.showEquations ? 3 : wrapLabelWords("Arrow speed scaled for clarity", rowW, px).lines.length;
    const captionStep = state.showEquations ? (px + 12) : (px + 8);
    const needH = Math.ceil(y + 20 + captionLines * captionStep + 36);
    if (canvas.height !== needH) {
      canvas.height = needH;
      draw(state);
    }
  }
  return { draw, canvas };
}

function paintExitButton(panel) {
  const btn = panel.getLayout().buttons.find((b) => b.id === "exit-vr");
  const ctx = panel.canvas && panel.canvas.getContext("2d");
  if (!btn || !ctx) return;
  const r = 22;
  ctx.beginPath();
  ctx.moveTo(btn.x + r, btn.y);
  ctx.arcTo(btn.x + btn.width, btn.y, btn.x + btn.width, btn.y + btn.height, r);
  ctx.arcTo(btn.x + btn.width, btn.y + btn.height, btn.x, btn.y + btn.height, r);
  ctx.arcTo(btn.x, btn.y + btn.height, btn.x, btn.y, r);
  ctx.arcTo(btn.x, btn.y, btn.x + btn.width, btn.y, r);
  ctx.closePath();
  ctx.fillStyle = "#2A1B18";
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = "#D55E00";
  ctx.stroke();
  ctx.fillStyle = "#F4EFE6";
  ctx.font = "700 " + CBV_PANEL.minText + "px Inter, system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("Exit VR", btn.x + btn.width / 2, btn.y + btn.height / 2);
  if (panel.texture) panel.texture.needsUpdate = true;
}

function gridToLocal(col, row) {
  return new THREE.Vector3((col - 3.5) * 0.085, 0.025, (row - 2.5) * 0.085);
}

export function initCircuitBuilderVR() {
  const enterBtn = document.getElementById("vrEnterBtn");
  if (!enterBtn) return null;

  const state = createCircuitVRState("series");
  const originY = 0.86;
  const originZ = -1.50;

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

    camera = new THREE.PerspectiveCamera(CBV_PANEL.previewFov, window.innerWidth / window.innerHeight, 0.05, 40);
    camera.position.set(0, 1.48, CBV_PANEL.previewCameraZ);
    camera.lookAt(0, 1.05, originZ);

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
      width: CBV_PANEL.width,
      height: CBV_PANEL.height,
      padding: CBV_PANEL.pad,
      gap: CBV_PANEL.gap,
      worldWidth: CBV_PANEL.worldWidth,
      columns: 2,
      fontPx: CBV_PANEL.minText,
      titleFontPx: CBV_PANEL.titlePx,
      buttons: getCircuitPanelButtons(state).map((btn) => btn.id === "exit-vr" ? { ...btn, label: " " } : btn),
      THREE,
    });
    panel.canvas.dataset.vrPanel = "1";
    consoleProbe.wrap(panel.canvas.getContext("2d"));
    const conPose = panelPose(CBV_PANEL.azimuthDeg);
    panel.mesh.position.set(conPose.x, conPose.y, conPose.z);
    panel.mesh.lookAt(0, panel.mesh.position.y, isSimFlag() ? CBV_PANEL.previewCameraZ : 0);
    panel.mesh.rotation.x = 0;
    panel.mesh.rotation.z = 0;
    scene.add(panel.mesh);

    telemetry = createTelemetryBoard();
    const boardPose = panelPose(-CBV_PANEL.azimuthDeg);
    telemetry.mesh.position.set(boardPose.x, boardPose.y, boardPose.z);
    telemetry.mesh.lookAt(0, telemetry.mesh.position.y, isSimFlag() ? CBV_PANEL.previewCameraZ : 0);
    telemetry.mesh.rotation.x = 0;
    telemetry.mesh.rotation.z = 0;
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
    consoleProbe.reset();
    panel.setButtons(getCircuitPanelButtons(state).map((btn) => btn.id === "exit-vr" ? { ...btn, label: " " } : btn));
    panel.render();
    paintExitButton(panel);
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
    } else if (id === "reset-circuit") {
      loadPreset("series");
      state.flowMode = "conventional";
      state.showEquations = false;
      state.seated = false;
      comfort.setHeightOffset(0);
      dirtyHUD = true;
    } else if (id === "recenter") {
      state.seated = !state.seated;
      comfort.setHeightOffset(state.seated ? -0.35 : 0);
      dirtyHUD = true;
    } else if (id === "exit-vr") {
      simActive = false;
      if (overlayRefs) overlayRefs.overlay.style.display = "none";
      if (sessionCtrl && sessionCtrl.isActive()) sessionCtrl.exitVR();
      if (enterBtn) enterBtn.hidden = false;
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

    const selectRay = new THREE.Raycaster();
    function onKitSelect(i, ray) {
      if (!ray || !ray.origin || !ray.dir) return;
      selectRay.set(ray.origin, ray.dir);
      const hits = selectRay.intersectObjects([panel.mesh], false);
      if (hits[0] && hits[0].uv) {
        const btn = panel.hitTestUV(hits[0].uv.x, hits[0].uv.y);
        if (btn) handleAction(btn.id);
      }
    }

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
      onBuildRig: () => {
        if (!rig.parent) scene.add(rig);
        vrInput = new VRInput(THREE, renderer, rig, {
          onSelectStart: (i, ray) => onKitSelect(i, ray),
          onThumbstick: (i, axes) => { if (i === 1) comfort.processThumbstick(axes.x); },
          onTogglePanel: () => {
            state.hudVisible = !state.hudVisible;
            dirtyHUD = true;
          },
        });
      },
      onSessionStart: () => { overlayRefs.overlay.style.display = "flex"; },
      onSessionEnd: () => {
        if (vrInput) vrInput.dispose();
        vrInput = null;
        if (!simActive) overlayRefs.overlay.style.display = "none";
      },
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

      if (vrInput && sessionCtrl.isActive()) vrInput.update(frameDt);

      if (dirtyHUD) refreshHUD();
      renderer.render(scene, camera);

      const pack = (mesh, canvas, probe) => {
        const worldW = meshWorldWidth(mesh) || CBV_PANEL.worldWidth;
        const mapped = probe.draws.map((d) => ({ ...d, effectivePx: effectivePx(d.drawnPx, worldW, canvas.width) }));
        const minEffectivePx = mapped.length ? Math.min(...mapped.map((r) => r.effectivePx)) : 0;
        return { worldWidthM: worldW, canvasWidth: canvas.width, canvasHeight: canvas.height, minEffectivePx, draws: mapped };
      };
      window.__circuitBuilderVR = {
        drawCalls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        get state() { return { presetId: state.presetId, flowMode: state.flowMode, fuseTripped: state.solution.fuseTripped }; },
        panels() { return { console: panel.getLayout(), board: null }; },
        viewpoints: CBV_VIEWPOINTS,
        selectControl(id) { handleAction(id); refreshHUD(); return { presetId: state.presetId, flowMode: state.flowMode }; },
        setViewpoint(index) {
          state.viewpointIndex = index;
          comfort.setViewpoint(CBV_VIEWPOINTS[index].id);
          return state.viewpointIndex;
        },
        redrawNow() { refreshHUD(); },
        controller(i) { return renderer.xr.getController(i); },
        clearance() {
          scene.updateMatrixWorld(true);
          camera.updateMatrixWorld(true);
          const cam = new THREE.Vector3();
          camera.getWorldPosition(cam);
          const raycaster = new THREE.Raycaster();
          const panels = [panel.mesh, telemetry.mesh];
          const blocked = [];
          for (const mesh of panels) {
            const w = mesh.geometry.parameters.width;
            const h = mesh.geometry.parameters.height;
            for (const u of [-0.42, 0, 0.42]) {
              for (const v of [-0.42, 0, 0.42]) {
                const target = mesh.localToWorld(new THREE.Vector3(u * w, v * h, 0));
                const dir = target.clone().sub(cam);
                const dist = dir.length();
                raycaster.set(cam, dir.normalize());
                const hit = raycaster.intersectObjects(scene.children, true).find((row) => row.object.isMesh && row.object.visible && row.object !== panel.mesh && row.object !== telemetry.mesh && !(row.object.material && row.object.material.transparent && row.object.material.opacity < 0.05) && row.distance < dist - 0.02);
                if (hit) blocked.push({ panel: mesh === panel.mesh ? "console" : "board", distance: hit.distance, panelDistance: dist });
              }
            }
          }
          return blocked;
        },
        sessionActive() { return !!(sessionCtrl && sessionCtrl.isActive()); },
        enterVR: () => sessionCtrl.enterVR(),
        aimController(i, px, py) {
          const mesh = panel.mesh;
          mesh.updateWorldMatrix(true, false);
          const worldW = mesh.geometry.parameters.width;
          const worldH = mesh.geometry.parameters.height;
          const local = new THREE.Vector3((px / panel.canvas.width - 0.5) * worldW, (0.5 - py / panel.canvas.height) * worldH, 0.02);
          const world = mesh.localToWorld(local);
          const normal = new THREE.Vector3(0, 0, 1).transformDirection(mesh.matrixWorld);
          const ctrl = renderer.xr.getController(i);
          if (ctrl.parent) ctrl.parent.updateWorldMatrix(true, true);
          const origin = world.clone().addScaledVector(normal, 0.35);
          if (ctrl.parent) ctrl.position.copy(ctrl.parent.worldToLocal(origin.clone()));
          else ctrl.position.copy(origin);
          ctrl.matrixAutoUpdate = true;
          ctrl.lookAt(origin.clone().sub(world).add(origin));
          ctrl.updateMatrix();
          ctrl.updateMatrixWorld(true);
        },
        fireKitSelect(i) {
          const ctrl = renderer.xr.getController(i);
          ctrl.updateMatrixWorld(true);
          ctrl.dispatchEvent({ type: "selectstart" });
        },
        textMetrics() {
          return {
            console: pack(panel.mesh, panel.canvas, consoleProbe),
            board: pack(telemetry.mesh, telemetry.canvas, boardProbe),
          };
        },
      };
      window.__POPBOARD_XRSIM__ = window.__circuitBuilderVR;
    });
  }

  enterBtn.addEventListener("click", async () => {
    ensureRenderer();
    if (await isWebXRSupported(navigator)) {
      await sessionCtrl.enterVR();
    } else {
      simActive = true;
      overlayRefs.overlay.style.display = "flex";
      enterBtn.hidden = true;
    }
  });

  if (isSimFlag()) {
    ensureRenderer();
    simActive = true;
    overlayRefs.overlay.style.display = "flex";
    enterBtn.hidden = true;
    if (overlayRefs.exitBtn) {
      overlayRefs.exitBtn.style.font = "700 14px/1.2 system-ui, sans-serif";
      overlayRefs.exitBtn.style.position = "fixed";
      overlayRefs.exitBtn.style.top = "12px";
      overlayRefs.exitBtn.style.right = "12px";
      overlayRefs.exitBtn.style.zIndex = "10000";
      document.body.appendChild(overlayRefs.exitBtn);
    }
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
