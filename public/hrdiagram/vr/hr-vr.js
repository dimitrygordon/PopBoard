// Module #16: 3D H-R Diagram Quest 3S WebXR experience & ?xrsim=1 desktop preview.
// Uses vendored Three.js r170 and public/shared/vr-kit/ helpers. Zero em dashes.

import * as THREE from "../../vendor/three/three.module.min.js";
import {
  createVRSession,
  isWebXRSupported,
  VRInput,
  createVRComfort,
  isReducedMotion,
} from "../../shared/vr-kit/index.js";
import {
  HR_DIORAMA,
  HR_ISO_RADII,
  HR_PALETTE,
  HR_DISCLAIMERS,
  HR_VIEWPOINTS,
  HERO_STARS,
  SPECTRAL_TICKS,
  computeSBLuminosity,
  computeSBResidual,
  visualRadiusMeters,
  mapStarTo3D,
  branchGroup,
  starVisualEncoding,
  generateBackgroundStars,
  getHRPanelButtons,
  createHRVRState,
  formatLum,
  layoutHRConsole,
  layoutHRBoard,
  hitTestHRConsole,
  hitTestHRBoard,
  HR_PANEL_FONT,
  HR_CONSOLE_W,
  HR_BOARD_W,
  HR_BOARD_H,
  EXIT_VR_ID,
  EXIT_VR_FILL,
  EXIT_VR_BORDER,
  EXIT_VR_TEXT,
  hitPxAtStandardScale,
} from "./hr-vr-model.js";
import { PX_PER_M, instrumentContext, summarizeSamples } from "./hr-vr-effective.js";

const TARGET_EFFECTIVE = 56.5;

function worldWidthForCanvas(canvasW) {
  return (TARGET_EFFECTIVE * canvasW) / (HR_PANEL_FONT * PX_PER_M);
}

const hudSamples = { console: [], board: [], chips: [] };

function isSimFlag() {
  return new URLSearchParams(window.location.search).get("xrsim") === "1";
}

function createOverlay() {
  const overlay = document.createElement("div");
  overlay.id = "hrVrOverlay";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-label", "3D H-R Diagram VR View");
  Object.assign(overlay.style, {
    position: "fixed",
    inset: "0",
    zIndex: "9999",
    background: HR_PALETTE.spaceVoid,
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
  badge.textContent = "3D H-R Diagram VR (Quest 3S WebXR | 30-deg snap turn)";
  Object.assign(badge.style, {
    background: "rgba(19,27,38,0.94)",
    color: HR_PALETTE.textPrimary,
    border: "1px solid " + HR_PALETTE.accentCool,
    borderRadius: "12px",
    padding: "12px",
    font: "600 14px/1.3 system-ui, sans-serif",
    pointerEvents: "auto",
  });

  const exitBtn = document.createElement("button");
  exitBtn.type = "button";
  exitBtn.id = "hrVrExitBtn";
  exitBtn.textContent = "Exit VR Preview";
  Object.assign(exitBtn.style, {
    background: HR_PALETTE.hudCard,
    color: HR_PALETTE.textPrimary,
    border: "2px solid #D55E00",
    borderRadius: "999px",
    padding: "8px 14px",
    font: "700 14px/1.2 system-ui, sans-serif",
    minHeight: "44px",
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
  canvas.width = HR_BOARD_W;
  canvas.height = HR_BOARD_H;
  const ctx = canvas.getContext("2d");
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;

  const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
  const boardWorldW = worldWidthForCanvas(HR_BOARD_W);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(boardWorldW, boardWorldW * (HR_BOARD_H / HR_BOARD_W)), mat);
  instrumentContext(ctx, canvas, "board", boardWorldW, hudSamples.board);

  function noteLines(notes) {
    ctx.font = "700 " + HR_PANEL_FONT + "px Inter, system-ui, sans-serif";
    const lines = [];
    for (const note of notes) {
      const words = note.split(" ");
      let line = "";
      for (const word of words) {
        const next = line ? line + " " + word : word;
        if (line && ctx.measureText(next).width > HR_BOARD_W - 56) {
          lines.push(line);
          line = word;
        } else line = next;
      }
      if (line) lines.push(line);
    }
    return lines;
  }

  function fitBoard(height) {
    if (canvas.height === height) return;
    canvas.height = height;
    mesh.geometry.dispose();
    mesh.geometry = new THREE.PlaneGeometry(boardWorldW, boardWorldW * (height / HR_BOARD_W));
  }

  function draw(state) {
    const star = HERO_STARS.find((s) => s.id === state.selectedId) || HERO_STARS[0];
    const lCalc = computeSBLuminosity(star.T, star.R);
    const resPct = (computeSBResidual(star) * 100).toFixed(2);
    const notes = [
      "Radius compressed, log scale.",
      "Not a 3D galaxy map.",
      "Betelgeuse is wider than Sirius B.",
      "M stars shown amber gold.",
      "Size marks: small, mid, large.",
    ];
    const rowPitch = HR_PANEL_FONT + 24;
    const noteLineH = HR_PANEL_FONT + 24;
    const lines = noteLines(notes);
    const lastRowY = 188 + 6 * rowPitch;
    const noteStart = lastRowY + rowPitch + 36;
    const boardH = noteStart + Math.max(0, lines.length - 1) * noteLineH + 48;
    fitBoard(boardH);

    ctx.fillStyle = HR_PALETTE.hudBg;
    hudSamples.board.length = 0;
    ctx.fillRect(0, 0, HR_BOARD_W, boardH);
    ctx.strokeStyle = HR_PALETTE.accentCool;
    ctx.lineWidth = 6;
    ctx.strokeRect(10, 10, HR_BOARD_W - 20, boardH - 20);

    ctx.fillStyle = HR_PALETTE.accentWarm;
    ctx.font = "700 " + HR_PANEL_FONT + "px Inter, system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(star.name, 28, 92);

    const rows = [
      ["Class", star.spectral],
      ["Branch", star.branch],
      ["T_eff", star.T.toLocaleString() + " K"],
      ["L", formatLum(star.L) + " Lsun"],
      ["R", String(star.R) + " Rsun"],
      ["SB L", formatLum(lCalc)],
      ["Residual", resPct + "%"],
    ];
    const rowW = HR_BOARD_W - 56;
    const valueMax = rowW * 0.48;
    let rowY = 188;
    rows.forEach((row, i) => {
      rowY = 188 + i * rowPitch;
      ctx.font = "700 " + HR_PANEL_FONT + "px Inter, system-ui, sans-serif";
      ctx.textBaseline = "middle";
      ctx.fillStyle = HR_PALETTE.textSecondary;
      ctx.textAlign = "left";
      ctx.fillText(row[0], 28, rowY);
      ctx.fillStyle = HR_PALETTE.textPrimary;
      ctx.textAlign = "right";
      ctx.fillText(String(row[1]), 28 + rowW, rowY);
      if (valueMax < 24) ctx.fillText(String(row[1]), 28 + rowW, rowY);
    });
    ctx.textAlign = "left";

    ctx.fillStyle = HR_PALETTE.accentWarm;
    ctx.font = "700 " + HR_PANEL_FONT + "px Inter, system-ui, sans-serif";
    ctx.textBaseline = "alphabetic";
    let noteY = rowY + rowPitch + 36;
    ctx.fillStyle = HR_PALETTE.textSecondary;
    for (const line of lines) {
      ctx.fillText(line, 28, noteY);
      noteY += noteLineH;
    }

    tex.needsUpdate = true;
  }

  return {
    mesh,
    canvas,
    draw,
    hitTestUV(u, v) {
      return hitTestHRBoard(layoutHRBoard(), u * canvas.width, (1 - v) * canvas.height);
    },
    dispose: () => { tex.dispose(); mat.dispose(); mesh.geometry.dispose(); },
  };
}

function createOwnedHRPanel(state) {
  const layout0 = layoutHRConsole(state);
  const canvas = document.createElement("canvas");
  canvas.width = layout0.width;
  canvas.height = layout0.height;
  const ctx = canvas.getContext("2d");
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  const worldW = worldWidthForCanvas(layout0.width);
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(worldW, worldW * (layout0.height / layout0.width)),
    new THREE.MeshBasicMaterial({ map: tex, toneMapped: false })
  );
  instrumentContext(ctx, canvas, "console", worldW, hudSamples.console);
  let layout = layout0;

  function render(nextState) {
    layout = layoutHRConsole(nextState || state);
    hudSamples.console.length = 0;
    ctx.fillStyle = "#131B26";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = "#56B4E9";
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, canvas.width - 16, canvas.height - 16);
    ctx.fillStyle = "#F4EFE6";
    ctx.font = "700 " + HR_PANEL_FONT + "px Inter, system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText("3D H-R Controls", 28, 92);
    for (const b of layout.buttons) {
      const exit = b.id === EXIT_VR_ID;
      ctx.fillStyle = exit ? EXIT_VR_FILL : b.active ? "#E6A82E" : "#1C2736";
      ctx.fillRect(b.x, b.y, b.width, b.height);
      ctx.lineWidth = 3;
      ctx.strokeStyle = exit ? EXIT_VR_BORDER : b.active ? "#F0E442" : "#33465E";
      ctx.strokeRect(b.x, b.y, b.width, b.height);
      ctx.fillStyle = exit ? EXIT_VR_TEXT : b.active ? "#0B1018" : "#F4EFE6";
      ctx.font = "700 " + HR_PANEL_FONT + "px Inter, system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(b.label, b.x + b.width / 2, b.y + b.height / 2);
    }
    tex.needsUpdate = true;
  }

  return {
    mesh,
    canvas,
    render,
    setButtons() {},
    hitTestUV(u, v) {
      return hitTestHRConsole(layout, u * canvas.width, (1 - v) * canvas.height);
    },
  };
}

function createTextSprite(text, color = HR_PALETTE.textPrimary) {
  const c = document.createElement("canvas");
  c.width = 160;
  c.height = 160;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "rgba(17,24,39,0.88)";
  ctx.fillRect(4, 4, 152, 152);
  ctx.strokeStyle = HR_PALETTE.structuralCool;
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, 152, 152);
  ctx.fillStyle = color;
  ctx.font = "700 " + HR_PANEL_FONT + "px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const chipWorldW = worldWidthForCanvas(160);
  instrumentContext(ctx, c, "chips", chipWorldW, hudSamples.chips);
  ctx.fillText(text, 80, 82);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(chipWorldW, chipWorldW, 1);
  return sprite;
}

export function initHRDiagramVR() {
  const enterBtn = document.getElementById("vrEnterBtn");
  if (!enterBtn) return null;

  const state = createHRVRState();
  const reducedMotion = isReducedMotion(window);
  let active = false;
  let renderer, scene, camera, rig, vrInput, sessionCtrl, comfort, overlayRefs;
  let panel, telemetry, bgInstanced, isoGroup, sbPlaneMesh, heroGroup, reticle, dropLines, tickGroup;
  let heroMeshes = [];
  let dirtyHUD = true;
  let frameTimes = [];
  let simActive = false;
  let startLoop = () => {};
  const bgStars = generateBackgroundStars();

  function placePanels() {
    if (!camera || !panel || !telemetry) return;
    camera.updateMatrixWorld(true);
    const eye = new THREE.Vector3();
    camera.getWorldPosition(eye);
    const panelY = eye.y - 0.15;
    const forward = new THREE.Vector3();
    camera.getWorldDirection(forward);
    forward.y = 0;
    if (forward.lengthSq() < 1e-6) forward.set(0, 0, -1);
    forward.normalize();
    const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
    const arcR = 1.20;
    const arcYaw = 30 * Math.PI / 180;
    const ahead = arcR * Math.cos(arcYaw);
    const side = arcR * Math.sin(arcYaw);
    const face = (mesh, y) => {
      mesh.lookAt(eye.x, y, eye.z);
      mesh.rotation.set(0, mesh.rotation.y, 0);
      if (simActive || isSimFlag()) {
        const viewQ = new THREE.Quaternion();
        camera.getWorldQuaternion(viewQ);
        mesh.quaternion.copy(viewQ);
      }
    };
    if (camera.aspect < 1) {
      const conH = panel.mesh.geometry.parameters.height;
      const boardH = telemetry.mesh.geometry.parameters.height;
      const gap = 0.04;
      const boardY = panelY + (conH + gap) / 2;
      const conY = panelY - (boardH + gap) / 2;
      const cx = eye.x + forward.x * arcR;
      const cz = eye.z + forward.z * arcR;
      telemetry.mesh.position.set(cx, boardY, cz);
      panel.mesh.position.set(cx, conY, cz);
      face(telemetry.mesh, boardY);
      face(panel.mesh, conY);
    } else {
      panel.mesh.position.set(
        eye.x + forward.x * ahead + right.x * side,
        panelY,
        eye.z + forward.z * ahead + right.z * side,
      );
      telemetry.mesh.position.set(
        eye.x + forward.x * ahead - right.x * side,
        panelY,
        eye.z + forward.z * ahead - right.z * side,
      );
      face(panel.mesh, panelY);
      face(telemetry.mesh, panelY);
    }
    if (tickGroup) placeSpectralStrip();
  }

  function buildScene() {
    scene = new THREE.Scene();
    scene.background = new THREE.Color(HR_PALETTE.spaceVoid);

    camera = new THREE.PerspectiveCamera(74, window.innerWidth / window.innerHeight, 0.05, 40);
    camera.position.set(0, 1.44, 0.92);
    camera.lookAt(0, HR_DIORAMA.originY, HR_DIORAMA.originZ);

    rig = new THREE.Group();
    rig.add(camera);
    scene.add(rig);

    scene.add(new THREE.AmbientLight(0xffffff, 0.85));
    const dirLight = new THREE.DirectionalLight(0xfff3d6, 0.65);
    dirLight.position.set(2, 3, 2);
    scene.add(dirLight);

    // Subtle floor ring
    const floor = new THREE.Mesh(
      new THREE.RingGeometry(1.1, 1.85, 48),
      new THREE.MeshBasicMaterial({ color: 0x1d2432, side: THREE.DoubleSide })
    );
    floor.rotation.x = -Math.PI / 2;
    scene.add(floor);

    // Diorama wireframe bounding box
    const boxGeom = new THREE.BoxGeometry(HR_DIORAMA.width, HR_DIORAMA.height, HR_DIORAMA.depth);
    const edges = new THREE.EdgesGeometry(boxGeom);
    const frameLines = new THREE.LineSegments(
      edges,
      new THREE.LineBasicMaterial({ color: 0x2b6cb0 })
    );
    frameLines.position.set(HR_DIORAMA.originX, HR_DIORAMA.originY, HR_DIORAMA.originZ);
    scene.add(frameLines);
    boxGeom.dispose();

    // Spectral axis labels (O B A F G K M) along bottom front rail
    tickGroup = new THREE.Group();
    for (const tick of SPECTRAL_TICKS) {
      const sp = createTextSprite(tick.label, tick.T >= 7500 ? HR_PALETTE.accentCool : HR_PALETTE.accentWarm);
      sp.userData.chipLabel = tick.label;
      const i = tickGroup.children.length;
      const x = -0.42 + i * 0.14;
      sp.position.set(x, HR_DIORAMA.originY - HR_DIORAMA.height / 2 - 0.16, HR_DIORAMA.originZ + HR_DIORAMA.depth / 2 + 0.04);
      tickGroup.add(sp);
    }
    scene.add(tickGroup);

    // Stefan-Boltzmann tilted plane: logL = 2*logR + 4*(logT - log10(5772))
    const sbGeom = new THREE.PlaneGeometry(1, 1, 8, 8);
    const pos = sbGeom.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const u = pos.getX(i) + 0.5; // [0, 1] -> T
      const v = pos.getY(i) + 0.5; // [0, 1] -> R
      const logT = HR_DIORAMA.logTMin + u * (HR_DIORAMA.logTMax - HR_DIORAMA.logTMin);
      const logR = HR_DIORAMA.logRMin + v * (HR_DIORAMA.logRMax - HR_DIORAMA.logRMin);
      const T = Math.pow(10, logT);
      const R = Math.pow(10, logR);
      const L = computeSBLuminosity(T, R);
      const pt = mapStarTo3D(T, L, R, 0);
      pos.setXYZ(i, pt.x, pt.y, pt.z);
    }
    sbGeom.computeVertexNormals();
    sbPlaneMesh = new THREE.Mesh(
      sbGeom,
      new THREE.MeshBasicMaterial({
        color: 0x2b6cb0,
        transparent: true,
        opacity: 0.22,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    scene.add(sbPlaneMesh);

    // Iso-Radius planes (6 slices)
    isoGroup = new THREE.Group();
    const isoMat = new THREE.MeshBasicMaterial({
      color: 0x56b4e9,
      transparent: true,
      opacity: 0.12,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const isoGeo = new THREE.PlaneGeometry(HR_DIORAMA.width, HR_DIORAMA.height);
    for (const rVal of HR_ISO_RADII) {
      const pt = mapStarTo3D(5772, 1, rVal, 0);
      const slice = new THREE.Mesh(isoGeo, isoMat);
      slice.position.set(HR_DIORAMA.originX, HR_DIORAMA.originY, pt.z);
      isoGroup.add(slice);
    }
    scene.add(isoGroup);

    // Background 250-star InstancedMesh (1 draw call)
    const bgGeo = new THREE.SphereGeometry(0.009, 8, 6);
    const bgMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    bgInstanced = new THREE.InstancedMesh(bgGeo, bgMat, bgStars.length);
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    bgStars.forEach((s, idx) => {
      const pt = mapStarTo3D(s.T, s.L, s.R, 0);
      dummy.position.set(pt.x, pt.y, pt.z);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      bgInstanced.setMatrixAt(idx, dummy.matrix);
      col.set(s.color);
      bgInstanced.setColorAt(idx, col);
    });
    bgInstanced.instanceMatrix.needsUpdate = true;
    if (bgInstanced.instanceColor) bgInstanced.instanceColor.needsUpdate = true;
    scene.add(bgInstanced);

    // 14 Hero Stars with color + shape redundancy
    heroGroup = new THREE.Group();
    heroMeshes = [];
    const sphereGeo = new THREE.SphereGeometry(1, 18, 14);
    const octaGeo = new THREE.OctahedronGeometry(1.15, 0);
    const ringGeo = new THREE.TorusGeometry(1.45, 0.08, 8, 28);

    for (const star of HERO_STARS) {
      const enc = starVisualEncoding(star);
      const rVis = visualRadiusMeters(star.R);
      const geo = enc.shape === "octahedron" ? octaGeo : sphereGeo;
      const mat = new THREE.MeshBasicMaterial({ color: enc.color, toneMapped: false });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.scale.setScalar(rVis);
      const pt = mapStarTo3D(star.T, star.L, star.R, 0);
      mesh.position.set(pt.x, pt.y, pt.z);
      mesh.userData.starId = star.id;
      mesh.userData.star = star;

      if (enc.hasRing) {
        const ring = new THREE.Mesh(
          ringGeo,
          new THREE.MeshBasicMaterial({ color: HR_PALETTE.alertAmber, toneMapped: false })
        );
        ring.rotation.x = Math.PI / 2;
        mesh.add(ring);
      }

      heroGroup.add(mesh);
      heroMeshes.push(mesh);
    }
    scene.add(heroGroup);

    // Selection reticle & drop-lines
    reticle = new THREE.Mesh(
      new THREE.TorusGeometry(0.06, 0.005, 8, 32),
      new THREE.MeshBasicMaterial({ color: HR_PALETTE.iceCyan, toneMapped: false })
    );
    scene.add(reticle);

    const dropGeo = new THREE.BufferGeometry();
    dropGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(18), 3));
    dropLines = new THREE.LineSegments(
      dropGeo,
      new THREE.LineBasicMaterial({ color: HR_PALETTE.iceCyan })
    );
    scene.add(dropLines);

    panel = createOwnedHRPanel(state);
    panel.mesh.userData.isControlPanel = true;
    scene.add(panel.mesh);

    // World-space Star Telemetry & SB Board
    telemetry = createTelemetryBoard();
    scene.add(telemetry.mesh);
    placePanels();

    comfort = createVRComfort({
      snapAngleDeg: 30,
      viewpoints: HR_VIEWPOINTS,
      initialViewpointId: "front",
      rig,
      onSnapTurn: () => placePanels(),
    });

    updateStarPositions(0);
    refreshHUD();
  }

  function updateStarPositions(flatten) {
    const dummy = new THREE.Object3D();
    for (let i = 0; i < bgStars.length; i++) {
      const s = bgStars[i];
      const pt = mapStarTo3D(s.T, s.L, s.R, flatten);
      dummy.position.set(pt.x, pt.y, pt.z);
      const visible = state.branchFilter === "all" || branchGroup(s.branch) === state.branchFilter;
      dummy.scale.setScalar(visible ? 1 : 0.0001);
      dummy.updateMatrix();
      bgInstanced.setMatrixAt(i, dummy.matrix);
    }
    bgInstanced.instanceMatrix.needsUpdate = true;

    for (const mesh of heroMeshes) {
      const s = mesh.userData.star;
      const pt = mapStarTo3D(s.T, s.L, s.R, flatten);
      mesh.position.set(pt.x, pt.y, pt.z);
      mesh.visible = state.branchFilter === "all" || branchGroup(s.branch) === state.branchFilter;
    }

    const sel = HERO_STARS.find((s) => s.id === state.selectedId) || HERO_STARS[0];
    const p = mapStarTo3D(sel.T, sel.L, sel.R, flatten);
    const rVis = visualRadiusMeters(sel.R);
    reticle.position.set(p.x, p.y, p.z);
    reticle.scale.setScalar(Math.max(0.8, rVis / 0.04));

    const arr = dropLines.geometry.attributes.position.array;
    const xMin = HR_DIORAMA.originX - HR_DIORAMA.width / 2;
    const yMin = HR_DIORAMA.originY - HR_DIORAMA.height / 2;
    const zMin = HR_DIORAMA.originZ - HR_DIORAMA.depth / 2;
    // To bottom Y rail
    arr[0] = p.x; arr[1] = p.y; arr[2] = p.z;
    arr[3] = p.x; arr[4] = yMin; arr[5] = p.z;
    // To left X rail
    arr[6] = p.x; arr[7] = p.y; arr[8] = p.z;
    arr[9] = xMin; arr[10] = p.y; arr[11] = p.z;
    // To back Z rail
    arr[12] = p.x; arr[13] = p.y; arr[14] = p.z;
    arr[15] = p.x; arr[16] = p.y; arr[17] = zMin;
    dropLines.geometry.attributes.position.needsUpdate = true;

    isoGroup.visible = state.showIsoPlanes && flatten < 0.85;
    sbPlaneMesh.visible = state.showSBPlane && flatten < 0.85;
  }

  function placeSpectralStrip() {
    if (!tickGroup.children.length || !panel || !telemetry || !camera) return;
    panel.mesh.updateWorldMatrix(true, false);
    telemetry.mesh.updateWorldMatrix(true, false);
    camera.updateMatrixWorld(true);
    const panelBox = new THREE.Box3().setFromObject(panel.mesh);
    const boardBox = new THREE.Box3().setFromObject(telemetry.mesh);
    const eye = new THREE.Vector3();
    camera.getWorldPosition(eye);
    const forward = new THREE.Vector3();
    camera.getWorldDirection(forward);
    forward.y = 0;
    if (forward.lengthSq() < 1e-6) forward.set(0, 0, -1);
    forward.normalize();
    const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
    const need = worldWidthForCanvas(160);
    const chipGap = camera.aspect < 1 ? 0.008 : 0.025;
    const chipDist = 1.15;
    for (const sp of tickGroup.children) sp.scale.set(need, need, 1);
    const y = Math.min(panelBox.min.y, boardBox.min.y) - need / 2 - 0.02;
    const dy = y - eye.y;
    const ahead = Math.sqrt(Math.max(0.25, chipDist * chipDist - dy * dy));
    const origin = eye.clone().addScaledVector(forward, ahead);
    tickGroup.children.forEach((sp, i) => {
      const x = (i - 3) * (need + chipGap);
      sp.position.set(origin.x + right.x * x, y, origin.z + right.z * x);
    });
    tickGroup.updateMatrixWorld(true);
    if (camera.aspect < 1) {
      const lower = Math.min(panelBox.min.y, boardBox.min.y);
      const chipY = lower - need / 2 - 0.08;
      const chipDy = chipY - eye.y;
      const chipAhead = Math.sqrt(Math.max(0.25, chipDist * chipDist - chipDy * chipDy));
      const chipOrigin = eye.clone().addScaledVector(forward, chipAhead);
      tickGroup.children.forEach((sp, i) => {
        const x = (i - 3) * (need + chipGap);
        sp.position.set(chipOrigin.x + right.x * x, chipY, chipOrigin.z + right.z * x);
      });
      tickGroup.updateMatrixWorld(true);
    }
    for (const sp of tickGroup.children) {
      const pos = new THREE.Vector3();
      sp.getWorldPosition(pos);
      const dist = pos.distanceTo(eye);
      const scale = need * (dist / 1.15);
      sp.scale.set(scale, scale, 1);
    }
    tickGroup.updateMatrixWorld(true);
  }

  function refreshHUD() {
    panel.render(state);
    telemetry.draw(state);
    panel.mesh.visible = state.hudVisible;
    telemetry.mesh.visible = state.hudVisible;
    dirtyHUD = false;
  }

  function handleAction(id) {
    if (id === EXIT_VR_ID) {
      simActive = false;
      active = false;
      if (overlayRefs) overlayRefs.overlay.style.display = "none";
      enterBtn.hidden = false;
      document.querySelectorAll(".bar").forEach((el) => { el.style.display = ""; });
      if (renderer) renderer.setAnimationLoop(null);
      if (sessionCtrl && sessionCtrl.isActive()) sessionCtrl.exitVR();
      return;
    }
    if (id.startsWith("filter-")) {
      state.branchFilter = id.replace("filter-", "");
      updateStarPositions(state.flattenProgress);
    } else if (id === "toggle-iso") {
      state.showIsoPlanes = !state.showIsoPlanes;
      isoGroup.visible = state.showIsoPlanes;
    } else if (id === "toggle-sb") {
      state.showSBPlane = !state.showSBPlane;
      sbPlaneMesh.visible = state.showSBPlane;
    } else if (id === "toggle-flat") {
      state.flatten2D = !state.flatten2D;
    } else if (id === "cycle-view") {
      state.viewpointIndex = (state.viewpointIndex + 1) % HR_VIEWPOINTS.length;
      comfort.setViewpoint(HR_VIEWPOINTS[state.viewpointIndex].id);
      placePanels();
    } else if (id === "compare-bs") {
      state.comparePair = "betelgeuse-siriusb";
      state.selectedId = state.selectedId === "betelgeuse" ? "sirius-b" : "betelgeuse";
      updateStarPositions(state.flattenProgress);
    } else if (id === "compare-sr") {
      state.comparePair = "sun-rigel";
      state.selectedId = state.selectedId === "sun" ? "rigel" : "sun";
      updateStarPositions(state.flattenProgress);
    } else if (id === "recenter") {
      state.seated = !state.seated;
      comfort.setHeightOffset(state.seated ? -0.35 : 0);
      placePanels();
    }
    dirtyHUD = true;
  }

  function handleControllerSelect(i, ray) {
    if (!ray) return null;
    const targets = [];
    if (panel.mesh.visible) targets.push(panel.mesh);
    if (telemetry.mesh.visible) targets.push(telemetry.mesh);
    targets.push(...heroMeshes);
    let hits = [];
    if (vrInput) {
      hits = vrInput.hitTest(ray, targets);
    } else {
      const raycaster = new THREE.Raycaster();
      raycaster.set(ray.origin, ray.dir);
      hits = raycaster.intersectObjects(targets, false);
    }
    if (!hits.length) return null;
    const hit = hits[0];
    if (hit.object === panel.mesh && hit.uv) {
      if (!panel.mesh.visible) return null;
      const btn = panel.hitTestUV(hit.uv.x, hit.uv.y);
      if (btn) handleAction(btn.id);
      return btn;
    }
    if (hit.object === telemetry.mesh && hit.uv) {
      if (!telemetry.mesh.visible) return null;
      const btn = telemetry.hitTestUV(hit.uv.x, hit.uv.y);
      if (btn) handleAction(btn.id);
      return btn;
    }
    if (hit.object.userData.starId) {
      state.selectedId = hit.object.userData.starId;
      updateStarPositions(state.flattenProgress);
      dirtyHUD = true;
      return { id: hit.object.userData.starId };
    }
    return null;
  }

  function rayAtButton(id) {
    const layout = layoutHRConsole(state);
    const b = layout.buttons.find((item) => item.id === id);
    if (!b || !panel) return null;
    panel.mesh.updateWorldMatrix(true, false);
    camera.updateMatrixWorld(true);
    const u = (b.x + b.width / 2) / panel.canvas.width;
    const v = 1 - (b.y + b.height / 2) / panel.canvas.height;
    const local = new THREE.Vector3((u - 0.5) * panel.mesh.geometry.parameters.width, (v - 0.5) * panel.mesh.geometry.parameters.height, 0);
    const world = local.applyMatrix4(panel.mesh.matrixWorld);
    const origin = new THREE.Vector3();
    camera.getWorldPosition(origin);
    const dir = world.clone().sub(origin).normalize();
    return { origin, dir };
  }

  function ensureRenderer() {
    if (renderer) {
      startLoop();
      return;
    }
    overlayRefs = createOverlay();
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.xr.enabled = true;
    overlayRefs.overlay.appendChild(renderer.domElement);

    buildScene();

    vrInput = new VRInput(THREE, renderer, rig, {
      onSelectStart: (i, ray) => handleControllerSelect(i, ray),
      onThumbstick: (i, axes, dt, source) => {
        const hand = source && source.handedness;
        if ((hand === "right" || (!hand && i === 1)) && axes) comfort.processThumbstick(axes.x);
      },
      onSecondaryButton: () => {
        state.hudVisible = !state.hudVisible;
        if (panel) panel.mesh.visible = state.hudVisible;
        if (telemetry) telemetry.mesh.visible = state.hudVisible;
        dirtyHUD = true;
      },
    });

    // Desktop click raycast for ?xrsim=1 preview
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    renderer.domElement.addEventListener("pointerdown", (ev) => {
      if (!simActive) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const targets = [];
      if (panel.mesh.visible) targets.push(panel.mesh);
      if (telemetry.mesh.visible) targets.push(telemetry.mesh);
      targets.push(...heroMeshes);
      const hits = raycaster.intersectObjects(targets, false);
      if (!hits.length) return;
      const hit = hits[0];
      if (hit.object === panel.mesh && hit.uv && panel.mesh.visible) {
        const btn = panel.hitTestUV(hit.uv.x, hit.uv.y);
        if (btn) handleAction(btn.id);
      } else if (hit.object === telemetry.mesh && hit.uv && telemetry.mesh.visible) {
        const btn = telemetry.hitTestUV(hit.uv.x, hit.uv.y);
        if (btn) handleAction(btn.id);
      } else if (hit.object.userData.starId) {
        state.selectedId = hit.object.userData.starId;
        updateStarPositions(state.flattenProgress);
        dirtyHUD = true;
      }
    });

    sessionCtrl = createVRSession({
      renderer,
      onBuildRig: () => {
        if (!rig.parent) scene.add(rig);
      },
      onSessionStart: () => {
        active = true;
        overlayRefs.overlay.style.display = "flex";
        placePanels();
        startLoop();
      },
      onSessionEnd: () => {
        active = false;
        if (!simActive) overlayRefs.overlay.style.display = "none";
      },
    });

    overlayRefs.exitBtn.addEventListener("click", () => {
      simActive = false;
      active = false;
      overlayRefs.overlay.style.display = "none";
      enterBtn.hidden = false;
      document.querySelectorAll(".bar").forEach((el) => { el.style.display = ""; });
      renderer.setAnimationLoop(null);
      if (sessionCtrl.isActive()) sessionCtrl.exitVR();
    });

    function meshInFrame(mesh, margin) {
      mesh.updateWorldMatrix(true, false);
      camera.updateMatrixWorld(true);
      const pos = mesh.geometry.attributes.position;
      const v = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld).project(camera);
        if (v.x < -1 + margin || v.x > 1 - margin || v.y < -1 + margin || v.y > 1 - margin) return false;
      }
      return true;
    }

    function spriteInFrame(sprite, margin) {
      camera.updateMatrixWorld(true);
      sprite.updateWorldMatrix(true, false);
      const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0).multiplyScalar(sprite.scale.x / 2);
      const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1).multiplyScalar(sprite.scale.y / 2);
      const center = new THREE.Vector3();
      sprite.getWorldPosition(center);
      const v = new THREE.Vector3();
      for (const sx of [-1, 1]) {
        for (const sy of [-1, 1]) {
          v.copy(center).addScaledVector(right, sx).addScaledVector(up, sy).project(camera);
          if (v.x < -1 + margin || v.x > 1 - margin || v.y < -1 + margin || v.y > 1 - margin) return false;
        }
      }
      return true;
    }

    function chipSprites() {
      const chips = [];
      scene.traverse((obj) => { if (obj.isSprite) chips.push(obj); });
      return chips;
    }

    function projectedRect(corners) {
      camera.updateMatrixWorld(true);
      let left = Infinity;
      let right = -Infinity;
      let top = Infinity;
      let bottom = -Infinity;
      const v = new THREE.Vector3();
      for (const corner of corners) {
        v.copy(corner).project(camera);
        const x = (v.x * 0.5 + 0.5) * window.innerWidth;
        const y = (-v.y * 0.5 + 0.5) * window.innerHeight;
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
      return { left, right, top, bottom };
    }

    function meshScreenRect(mesh) {
      mesh.updateWorldMatrix(true, false);
      const pos = mesh.geometry.attributes.position;
      const corners = [];
      const v = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) {
        corners.push(v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld).clone());
      }
      return projectedRect(corners);
    }

    function spriteScreenRect(sprite) {
      sprite.updateWorldMatrix(true, false);
      const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0).multiplyScalar(sprite.scale.x / 2);
      const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1).multiplyScalar(sprite.scale.y / 2);
      const center = new THREE.Vector3();
      sprite.getWorldPosition(center);
      const corners = [];
      for (const sx of [-1, 1]) {
        for (const sy of [-1, 1]) {
          corners.push(center.clone().addScaledVector(right, sx).addScaledVector(up, sy));
        }
      }
      return projectedRect(corners);
    }

    function stripClearance() {
      const board = meshScreenRect(telemetry.mesh);
      const controls = meshScreenRect(panel.mesh);
      const hits = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
      const chips = chipSprites().map((sprite) => {
        const rect = spriteScreenRect(sprite);
        return {
          label: sprite.userData.chipLabel || "",
          rect,
          inFrame: spriteInFrame(sprite, 0.02),
          clearOfBoard: !hits(rect, board),
          clearOfControls: !hits(rect, controls),
        };
      });
      return {
        board,
        controls,
        chips,
        allClear: chips.length === 7 && chips.every((chip) => chip.inFrame && chip.clearOfBoard && chip.clearOfControls),
      };
    }

    function framingReport() {
      const chips = chipSprites();
      const panels = [
        { name: "console", inFrame: meshInFrame(panel.mesh, 0.02) },
        { name: "board", inFrame: meshInFrame(telemetry.mesh, 0.02) },
        { name: "chips", inFrame: chips.every((s) => spriteInFrame(s, 0.02)) },
      ];
      return {
        width: window.innerWidth,
        height: window.innerHeight,
        fov: camera.fov,
        aspect: camera.aspect,
        panels,
        allInFrame: panels.every((p) => p.inFrame),
      };
    }

    function fitPortraitPreview() {
      camera.fov = 74;
      camera.updateProjectionMatrix();
      if (camera.aspect >= 1) return;
      const chips = chipSprites();
      for (let fov = 74; fov <= 140; fov += 1) {
        camera.fov = fov;
        camera.updateProjectionMatrix();
        if (meshInFrame(panel.mesh, 0.02) && meshInFrame(telemetry.mesh, 0.02) && chips.every((s) => spriteInFrame(s, 0.02)) && stripClearance().allClear) return;
      }
    }

    fitPortraitPreview();

    window.addEventListener("resize", () => {
      if (!renderer || !camera) return;
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
      fitPortraitPreview();
    });

    let lastTs = performance.now();
    function renderLoop(ts) {
      const t0 = performance.now();
      const dt = Math.min(0.05, (ts - lastTs) / 1000);
      lastTs = ts;

      // Smooth 0.6s Z-flatten transition
      const targetFlat = state.flatten2D ? 1 : 0;
      if (Math.abs(state.flattenProgress - targetFlat) > 1e-3) {
        const step = reducedMotion ? 1 : dt / 0.6;
        state.flattenProgress += Math.sign(targetFlat - state.flattenProgress) * Math.min(step, Math.abs(targetFlat - state.flattenProgress));
        updateStarPositions(state.flattenProgress);
      }

      if (vrInput && sessionCtrl.isActive()) {
        vrInput.update();
      }

      if (dirtyHUD) {
        refreshHUD();
        fitPortraitPreview();
      }

      renderer.render(scene, camera);

      const frameMs = performance.now() - t0;
      frameTimes.push(frameMs);
      if (frameTimes.length > 30) frameTimes.shift();
      const avgMs = frameTimes.reduce((a, b) => a + b, 0) / frameTimes.length;
      if (avgMs > 11.0 && bgInstanced.count > 125) {
        bgInstanced.count = Math.floor(bgStars.length / 2);
      }

      window.__hrVR = {
        drawCalls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        get state() { return { ...state }; },
        effective: () => ({
          console: summarizeSamples(hudSamples.console, "console", worldWidthForCanvas(HR_CONSOLE_W), panel.canvas),
          board: summarizeSamples(hudSamples.board, "board", worldWidthForCanvas(HR_BOARD_W), telemetry.canvas),
          chips: summarizeSamples(hudSamples.chips, "chips", worldWidthForCanvas(160), { width: 160, height: 160 }),
        }),
        framing: () => framingReport(),
        stripClearance: () => stripClearance(),
        setHudVisible: (on) => {
          state.hudVisible = !!on;
          if (panel) panel.mesh.visible = state.hudVisible;
          if (telemetry) telemetry.mesh.visible = state.hudVisible;
          dirtyHUD = true;
        },
        legibility: () => {
          const eye = new THREE.Vector3();
          camera.getWorldPosition(eye);
          const rows = [];
          const addPanel = (name, mesh, canvas, samples) => {
            mesh.updateWorldMatrix(true, false);
            const center = new THREE.Vector3();
            mesh.getWorldPosition(center);
            const dist = center.distanceTo(eye);
            const worldH = mesh.geometry.parameters.height;
            for (const sample of samples) {
              const glyphM = sample.drawn * worldH / canvas.height;
              rows.push({ kind: "panel", name, text: sample.text, dist, deg: Math.atan(glyphM / dist) * 180 / Math.PI });
            }
          };
          addPanel("console", panel.mesh, panel.canvas, hudSamples.console);
          addPanel("board", telemetry.mesh, telemetry.canvas, hudSamples.board);
          for (const sp of tickGroup.children) {
            const pos = new THREE.Vector3();
            sp.getWorldPosition(pos);
            const dist = pos.distanceTo(eye);
            const glyphM = HR_PANEL_FONT * sp.scale.y / 160;
            rows.push({
              kind: "sprite",
              name: sp.userData.chipLabel || "",
              dist,
              deg: Math.atan(glyphM / dist) * 180 / Math.PI,
              effective: HR_PANEL_FONT * (sp.scale.y * 1204.7 / 160) * (1.15 / dist),
            });
          }
          return rows;
        },
        panelClear: () => {
          if (!camera || !panel || !telemetry) return false;
          camera.updateMatrixWorld(true);
          scene.traverse((obj) => {
            if (!obj.matrixWorld) obj.matrixWorld = new THREE.Matrix4();
            obj.updateMatrixWorld(true);
          });
          const eye = new THREE.Vector3();
          camera.getWorldPosition(eye);
          const raycaster = new THREE.Raycaster();
          for (const mesh of [panel.mesh, telemetry.mesh]) {
            mesh.updateWorldMatrix(true, false);
            const center = new THREE.Vector3();
            mesh.getWorldPosition(center);
            const dir = center.clone().sub(eye);
            const dist = dir.length();
            raycaster.set(eye, dir.normalize());
            const hittable = [];
            scene.traverse((obj) => {
              if (!obj.matrixWorld) obj.matrixWorld = new THREE.Matrix4();
              if (obj.isMesh || obj.isSprite || obj.isLine || obj.isPoints) hittable.push(obj);
            });
            scene.updateMatrixWorld(true);
            raycaster.camera = camera;
            const hits = raycaster.intersectObjects(hittable, false);
            for (const hit of hits) {
              if (hit.object === mesh) break;
              if (hit.object === panel.mesh || hit.object === telemetry.mesh) continue;
              if (hit.point && hit.point.y < eye.y - 0.7) continue;
              if (hit.distance < dist - 0.02) return false;
            }
          }
          return true;
        },
        selectControl: (id) => handleAction(id),
        selectStar: (id) => { state.selectedId = id; dirtyHUD = true; },
        selectRay: (i, ray) => handleControllerSelect(i, ray),
        rayAtButton: (id) => rayAtButton(id),
        aimKit: (i, id) => {
          const ray = rayAtButton(id);
          const controller = renderer.xr.getController(i);
          window.__vrKitTarget0 = renderer.xr.getController(0);
          window.__vrKitTarget1 = renderer.xr.getController(1);
          const auto = controller.matrixAutoUpdate;
          controller.matrixAutoUpdate = true;
          controller.position.copy(ray.origin);
          const aim = new THREE.Matrix4().lookAt(ray.origin, ray.origin.clone().add(ray.dir), new THREE.Vector3(0, 1, 0));
          controller.quaternion.setFromRotationMatrix(aim);
          controller.updateMatrixWorld(true);
          controller.matrixAutoUpdate = auto;
        },
        panelPose: () => ({
          console: panel.mesh.position.toArray(),
          board: telemetry.mesh.position.toArray(),
          chips: tickGroup.children.map((sp) => sp.position.toArray()),
        }),
        rotateHead: (deg) => {
          camera.rotation.y += (Number(deg) || 0) * Math.PI / 180;
          camera.updateMatrixWorld(true);
        },
        exited: () => !simActive && overlayRefs && overlayRefs.overlay.style.display === "none",
        buttons: () => {
          const conLayout = layoutHRConsole(state);
          const boardLayout = layoutHRBoard();
          const conWorldW = worldWidthForCanvas(HR_CONSOLE_W);
          const boardWorldW = worldWidthForCanvas(HR_BOARD_W);
          const rows = [];
          for (const b of conLayout.buttons) {
            rows.push({ panel: "console", id: b.id, canvasH: b.height, standardPx: hitPxAtStandardScale(b.height, HR_CONSOLE_W, conWorldW) });
          }
          for (const b of boardLayout.buttons) {
            rows.push({ panel: "board", id: b.id, canvasH: b.height, standardPx: hitPxAtStandardScale(b.height, HR_BOARD_W, boardWorldW) });
          }
          return { minStandardPx: Math.min(...rows.map((r) => r.standardPx)), rows };
        },
      };
    }

    startLoop = () => {
      lastTs = performance.now();
      renderer.setAnimationLoop(renderLoop);
    };
    startLoop();
  }

  enterBtn.addEventListener("click", async () => {
    ensureRenderer();
    const supported = await isWebXRSupported(navigator);
    if (supported && supported.supported) {
      await sessionCtrl.enterVR();
      startLoop();
    } else {
      simActive = true;
      active = true;
      enterBtn.hidden = true;
      document.querySelectorAll(".bar").forEach((el) => { el.style.display = "none"; });
      overlayRefs.overlay.style.display = "flex";
      placePanels();
      startLoop();
    }
  });

  if (isSimFlag()) {
    enterBtn.hidden = true;
    document.querySelectorAll(".bar").forEach((el) => { el.style.display = "none"; });
    ensureRenderer();
    simActive = true;
    active = true;
    overlayRefs.overlay.style.display = "flex";
    placePanels();
  }

  return { state };
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => initHRDiagramVR(), { once: true });
  } else {
    initHRDiagramVR();
  }
}
