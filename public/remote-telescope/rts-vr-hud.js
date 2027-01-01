// World-space Quest 3S VR Cockpit & ?xrsim=1 Interactive HUD for Remote Telescope Simulator.
// Uses shared/vr-kit (createVRPanel, VRInput, createVRComfort) + Leo's shared design tokens.
import {
  createVRPanel,
  VRInput,
  createVRComfort,
  VR_HUD_PALETTE,
} from "../shared/vr-kit/index.js";
import { SITE_BY_ID } from "./rts-sites.js";
import { TARGET_BY_ID } from "./rts-catalog.js";
import { computeTargetGeometry, evaluateWeather } from "./rts-astro.js";
import { getActiveWeather, REQUEST_STATES, VISUAL_THEMES, mission1NextStep, mission1CompletionLines } from "./rts-state.js";
import { synthesizeFitsFrame, parseFits } from "./rts-fits.js";
import { renderFitsToCanvas } from "./rts-viewer.js";

// Leo's shared VR design tokens (Okabe-Ito colorblind-safe, >= 56 px type, >= 112 px targets)
const RTS_VR_PALETTE = {
  ...VR_HUD_PALETTE,
  panelBg: "rgba(11, 16, 27, 0.92)",
  panelSurface: "#151D2E",
  panelBorder: "#324056",
  hover: "#22304A",
  active: "#E6A82E",
  activeText: "#0B101B",
  textPrimary: "#F4EFE6",
  textMuted: "#C8D0DC",
  textSecondary: "#C8D0DC",
  textOnAccent: "#0B101B",
  accent: "#E6A82E",
  skyBlue: "#56B4E9",
  okGreen: "#009E73",
  alertVermilion: "#D55E00",
};

const VR_TARGET_CYCLE = ["M42", "M31", "M45", "M13", "NGC3372"];

const DOME_VIEWPOINTS = [
  { id: "pier", label: "Pier", position: [0.85, 0, 3.85], yawDeg: 16 },
  { id: "catwalk", label: "Catwalk", position: [-1.55, 0, 3.25], yawDeg: -22 },
];

function drawRoundedRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function wrapLines(ctx, text, maxWidth) {
  const words = String(text).split(/[ \t\n\r]+/);
  const lines = [];
  let line = "";
  for (const w of words) {
    const test = line ? line + " " + w : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export function createRtsVrHud({
  THREE,
  renderer,
  scene,
  camera,
  vrRig,
  store,
  getSM,
  actions,
  isCalm = () => false,
}) {
  const hudGroup = new THREE.Group();
  hudGroup.name = "RTS_VR_HUD_Group";
  hudGroup.visible = false;
  scene.add(hudGroup);

  // Comfort controller (30 deg snap turn, Pier/Catwalk teleport, Recenter)
  const comfort = createVRComfort({
    rig: vrRig,
    snapAngleDeg: 30,
    viewpoints: DOME_VIEWPOINTS,
    initialViewpointId: "pier",
    onViewpointChange() {
      syncHudToRig();
    },
  });

  // Left Control Panel (createVRPanel enforces >= 56 px font and >= 112 px hit height)
  const controlPanel = createVRPanel({
    THREE,
    title: "OBSERVATORY CONTROL",
    width: 1024,
    height: 896,
    worldWidth: 0.84,
    padding: 40,
    gap: 18,
    fontPx: 56,
    titleFontPx: 72,
    buttonHeight: 118,
    columns: 2,
    palette: RTS_VR_PALETTE,
    readouts: [{ id: "step", label: "Next Step", value: "1. Open Dome", color: RTS_VR_PALETTE.accent }],
    buttons: [
      { id: "open-dome", label: "Open Dome", active: true },
      { id: "slew-target", label: "Slew M 42" },
      { id: "expose", label: "Expose 30s" },
      { id: "stretch", label: "Stretch Frame" },
      { id: "theme", label: "HyperReal" },
      { id: "viewpoint", label: "Catwalk View" },
      { id: "recenter", label: "Recenter" },
      { id: "exit-vr", label: "Exit VR" },
    ],
  });
  controlPanel.mesh.name = "RTS_VR_ControlPanel";
  controlPanel.mesh.position.set(-0.46, 1.32, -1.32);
  controlPanel.mesh.rotation.y = THREE.MathUtils.degToRad(16);
  hudGroup.add(controlPanel.mesh);

  // Right Telemetry & FITS Preview Panel
  const telemetryPanel = createVRPanel({
    THREE,
    title: "TELESCOPE & FITS",
    width: 1024,
    height: 896,
    worldWidth: 0.84,
    padding: 40,
    gap: 14,
    fontPx: 56,
    titleFontPx: 72,
    columns: 1,
    palette: RTS_VR_PALETTE,
    readouts: [
      { id: "dome", label: "Dome", value: "CLOSED", color: RTS_VR_PALETTE.accent },
      { id: "target", label: "Target", value: "M 42 Orion", color: RTS_VR_PALETTE.skyBlue },
      { id: "altaz", label: "Alt / Az", value: "62\u00b0 / 145\u00b0", color: RTS_VR_PALETTE.textPrimary },
      { id: "stretch", label: "FITS", value: "No frame yet", color: RTS_VR_PALETTE.textSecondary },
    ],
    buttons: [],
  });
  telemetryPanel.mesh.name = "RTS_VR_TelemetryPanel";
  telemetryPanel.mesh.position.set(0.46, 1.32, -1.32);
  telemetryPanel.mesh.rotation.y = THREE.MathUtils.degToRad(-16);
  hudGroup.add(telemetryPanel.mesh);

  // Top Mission 1 Start Card / Completion Banner (world-space CanvasTexture, >= 56 px font)
  const bannerCanvas = document.createElement("canvas");
  bannerCanvas.width = 1440;
  bannerCanvas.height = 390;
  const bannerTex = new THREE.CanvasTexture(bannerCanvas);
  bannerTex.generateMipmaps = false;
  bannerTex.minFilter = THREE.LinearFilter;
  bannerTex.magFilter = THREE.LinearFilter;
  bannerTex.colorSpace = THREE.SRGBColorSpace;
  const bannerMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1.36, 1.36 * (390 / 1440)),
    new THREE.MeshBasicMaterial({ map: bannerTex, transparent: true })
  );
  bannerMesh.name = "RTS_VR_MissionBanner";
  bannerMesh.position.set(0, 1.88, -1.36);
  bannerMesh.rotation.x = THREE.MathUtils.degToRad(6);
  hudGroup.add(bannerMesh);

  // Gold aim cursor dot (#E6A82E)
  const cursorDot = new THREE.Mesh(
    new THREE.SphereGeometry(0.013, 14, 10),
    new THREE.MeshBasicMaterial({ color: 0xE6A82E })
  );
  cursorDot.visible = false;
  cursorDot.renderOrder = 60;
  scene.add(cursorDot);

  // Offscreen FITS canvas for live rendering onto the Right Panel
  const fitsOffscreen = document.createElement("canvas");
  fitsOffscreen.width = 256;
  fitsOffscreen.height = 256;
  const fitsCache = new Map();

  let active = false;
  let lastRenderKey = "";
  let currentVpId = "pier";
  let vrStretchMode = "raw"; // "raw" | "asinh" | "log"
  let hoveredBtnId = null;

  function syncHudToRig() {
    if (!vrRig) return;
    hudGroup.position.copy(vrRig.position);
    hudGroup.rotation.set(0, vrRig.rotation.y, 0);
  }

  function recenter() {
    const vp = DOME_VIEWPOINTS.find((v) => v.id === currentVpId) || DOME_VIEWPOINTS[0];
    comfort.setViewpoint(vp.id, { blink: false });
    syncHudToRig();
  }

  function getOrBuildFits(item) {
    if (!item) return null;
    if (fitsCache.has(item.id)) return fitsCache.get(item.id);
    const site = SITE_BY_ID[item.siteId];
    const target = TARGET_BY_ID[item.targetId];
    const synth = synthesizeFitsFrame({
      site,
      target,
      filterId: item.filterId,
      exptimeSec: item.exptimeSec,
      stackCount: item.stackCount,
      binning: item.binning,
      airmassX: item.airmassX,
      altDeg: item.altDeg,
      azDeg: item.azDeg,
      width: 192,
      height: 192,
    });
    const parsed = parseFits(synth.buffer);
    fitsCache.set(item.id, parsed);
    return parsed;
  }

  function drawBanner(state) {
    const ctx = bannerCanvas.getContext("2d");
    if (!ctx) return;
    const W = bannerCanvas.width;
    const H = bannerCanvas.height;
    ctx.clearRect(0, 0, W, H);

    const done = state.mission1.complete;
    drawRoundedRect(ctx, 6, 6, W - 12, H - 12, 28);
    ctx.fillStyle = done ? "rgba(10, 34, 28, 0.94)" : "rgba(11, 16, 27, 0.92)";
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = done ? RTS_VR_PALETTE.okGreen : RTS_VR_PALETTE.accent;
    ctx.stroke();

    const fontStack = "system-ui, -apple-system, Segoe UI, Roboto, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "top";

    if (done) {
      const rec = mission1CompletionLines(state.mission1);
      ctx.font = "700 72px " + fontStack;
      ctx.fillStyle = RTS_VR_PALETTE.okGreen;
      const titleLines = wrapLines(ctx, "\u2713 MISSION 1 COMPLETE: STRETCHED M\u00a042", W - 80);
      ctx.fillText(titleLines[0] || "", 40, 14);
      let y = 14;
      if (titleLines[1]) {
        ctx.fillText(titleLines[1], 40, 92);
        y = 92;
      }
      ctx.font = "600 56px " + fontStack;
      ctx.fillStyle = RTS_VR_PALETTE.textPrimary;
      const detailLines = wrapLines(ctx, rec.timeLabel + ". " + rec.steps.join(", ") + ": all checked.", W - 80);
      y += 84;
      ctx.fillText(detailLines[0] || "", 40, y);
      if (detailLines[1]) {
        y += 64;
        ctx.fillText(detailLines[1], 40, y);
      }
      y += 68;
      ctx.fillText("Show teacher. Try Next Target or Catwalk View!", 40, y);
      if (state.actionNotice) {
        ctx.fillStyle = RTS_VR_PALETTE.accent;
        ctx.fillText(state.actionNotice, 40, 276);
      }
    } else {
      ctx.font = "700 72px " + fontStack;
      ctx.fillStyle = RTS_VR_PALETTE.accent;
      ctx.fillText("Mission 1: First Light", 40, 16);

      ctx.font = "600 56px " + fontStack;
      ctx.fillStyle = RTS_VR_PALETTE.textPrimary;
      const goal = "Your picture came out black. Open the dome, slew to M\u00a042, expose, then stretch.";
      const lines = wrapLines(ctx, goal, W - 80);
      ctx.fillText(lines[0] || "", 40, 108);
      if (lines[1]) ctx.fillText(lines[1], 40, 176);
      ctx.font = "600 56px " + fontStack;
      if (state.actionNotice) {
        ctx.fillStyle = RTS_VR_PALETTE.alertVermilion;
        ctx.fillText(state.actionNotice, 40, 250);
      } else {
        ctx.fillStyle = RTS_VR_PALETTE.skyBlue;
        ctx.fillText("Trigger: select | R-Stick: 30\u00b0 | B/Y: Recenter", 40, 250);
      }
    }
    bannerTex.needsUpdate = true;
  }

  function drawFitsOverlayOnTelemetry(state, latestFrame) {
    const canvas = telemetryPanel.canvas;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const boxX = 48;
    const boxY = 512;
    const boxW = 928;
    const boxH = 360;

    drawRoundedRect(ctx, boxX, boxY, boxW, boxH, 20);
    ctx.fillStyle = "#060911";
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = latestFrame ? RTS_VR_PALETTE.skyBlue : "#324056";
    ctx.stroke();

    const fontStack = "system-ui, -apple-system, Segoe UI, Roboto, sans-serif";

    if (!latestFrame) {
      ctx.font = "600 56px " + fontStack;
      ctx.fillStyle = RTS_VR_PALETTE.textSecondary;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("FITS Preview Board", boxX + boxW / 2, boxY + boxH / 2 - 36);
      ctx.fillStyle = RTS_VR_PALETTE.accent;
      ctx.fillText("Press Expose 30s", boxX + boxW / 2, boxY + boxH / 2 + 40);
    } else {
      const parsed = getOrBuildFits(latestFrame);
      const stretchOpts =
        vrStretchMode === "raw"
          ? { stretch: "linear", blackPct: 0.0, whitePct: 1.0, invert: false, colormap: "gray" }
          : vrStretchMode === "log"
            ? { stretch: "log", blackPct: 0.03, whitePct: 0.992, invert: false, colormap: "dusk" }
            : { stretch: "asinh", blackPct: 0.04, whitePct: 0.992, invert: false, colormap: "gray" };

      renderFitsToCanvas(fitsOffscreen, parsed, stretchOpts);

      const imgSize = 336;
      const imgX = boxX + 22;
      const imgY = boxY + 18;
      ctx.drawImage(fitsOffscreen, imgX, imgY, imgSize, imgSize);
      ctx.strokeStyle = "#56B4E9";
      ctx.lineWidth = 3;
      ctx.strokeRect(imgX, imgY, imgSize, imgSize);

      // Right-hand FITS status text (>= 56 px)
      const tx = imgX + imgSize + 30;
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.font = "700 56px " + fontStack;
      ctx.fillStyle = RTS_VR_PALETTE.textPrimary;
      ctx.fillText(latestFrame.targetCode, tx, boxY + 34);

      ctx.font = "600 56px " + fontStack;
      ctx.fillStyle = vrStretchMode === "raw" ? RTS_VR_PALETTE.accent : RTS_VR_PALETTE.okGreen;
      const modeLabel = vrStretchMode === "raw" ? "RAW (Black)" : vrStretchMode === "log" ? "LOG Dusk" : "AUTO Asinh";
      ctx.fillText(modeLabel, tx, boxY + 124);

      ctx.fillStyle = RTS_VR_PALETTE.textSecondary;
      const cue = vrStretchMode === "raw" ? "Hit Stretch!" : "Nebula live";
      ctx.fillText(cue, tx, boxY + 216);
    }

    if (telemetryPanel.texture) telemetryPanel.texture.needsUpdate = true;
  }


  function paintExitButton() {
    const canvas = controlPanel.canvas;
    if (!canvas || typeof controlPanel.getLayout !== "function") return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const btn = controlPanel.getLayout().buttons.find((b) => b.id === "exit-vr");
    if (!btn) return;
    const rad = Math.min(22, btn.width / 2, btn.height / 2);
    ctx.beginPath();
    ctx.moveTo(btn.x + rad, btn.y);
    ctx.arcTo(btn.x + btn.width, btn.y, btn.x + btn.width, btn.y + btn.height, rad);
    ctx.arcTo(btn.x + btn.width, btn.y + btn.height, btn.x, btn.y + btn.height, rad);
    ctx.arcTo(btn.x, btn.y + btn.height, btn.x, btn.y, rad);
    ctx.arcTo(btn.x, btn.y, btn.x + btn.width, btn.y, rad);
    ctx.closePath();
    ctx.fillStyle = "#2A1B18";
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#D55E00";
    ctx.stroke();
    ctx.fillStyle = "#F4EFE6";
    ctx.font = "700 56px system-ui, -apple-system, Segoe UI, Roboto, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(btn.label, btn.x + btn.width / 2, btn.y + btn.height / 2);
    if (controlPanel.texture) controlPanel.texture.needsUpdate = true;
  }

  function refreshPanels(force = false) {
    if (!active && !force) return;
    const state = store.getState();
    const sm = getSM();
    const site = SITE_BY_ID[state.siteId];
    const target = TARGET_BY_ID[state.targetId];
    const geom = computeTargetGeometry(site, target, state.simMs);
    const wx = evaluateWeather(getActiveWeather(state));
    const latestCompleted = state.queue.find((q) => q.state === REQUEST_STATES.COMPLETED) || null;

    const m1 = state.mission1;
    const next = mission1NextStep(m1);
    const nextStep = state.actionNotice || next.label;

    const key = [
      state.domeOpen,
      sm.state,
      state.targetId,
      state.visualTheme,
      currentVpId,
      vrStretchMode,
      latestCompleted ? latestCompleted.id : "none",
      m1.domeOpened,
      m1.slewed,
      m1.exposed,
      m1.stretched,
      state.actionNotice,
      state.exposureActive,
      state.mission1.completedAtMs,
      hoveredBtnId,
      Math.round(geom.altDeg || 0),
      Math.round(geom.azDeg || 0),
    ].join("|");

    if (!force && key === lastRenderKey) return;
    lastRenderKey = key;

    const exposing = !!state.exposureActive;
    const domeText = wx.domeClosed
      ? "WEATHER LOCK"
      : sm.state === "SLEWING"
        ? "SLEWING"
        : exposing
          ? "EXPOSING"
          : state.domeOpen
            ? "OPEN"
            : "CLOSED";
    const domeColor = wx.domeClosed
      ? RTS_VR_PALETTE.alertVermilion
      : sm.state === "SLEWING" || exposing
        ? RTS_VR_PALETTE.skyBlue
        : state.domeOpen
          ? RTS_VR_PALETTE.okGreen
          : RTS_VR_PALETTE.accent;

    controlPanel.setReadouts([
      { id: "step", label: "Mission 1", value: nextStep, color: state.actionNotice ? RTS_VR_PALETTE.alertVermilion : m1.complete ? RTS_VR_PALETTE.okGreen : RTS_VR_PALETTE.accent },
    ]);
    controlPanel.setButtons([
      { id: "open-dome", label: state.domeOpen ? "Close Dome" : "Open Dome", active: next.button === "open-dome" },
      { id: "slew-target", label: state.slewedToTarget ? "Next Target" : "Slew M\u00a042", active: next.button === "slew-target" },
      { id: "expose", label: exposing ? "Exposing..." : "Expose 30s", active: next.button === "expose" },
      { id: "stretch", label: vrStretchMode === "raw" ? "Stretch Auto" : vrStretchMode === "asinh" ? "Stretch Log" : "Stretch Raw", active: next.button === "stretch" },
      { id: "theme", label: state.visualTheme === VISUAL_THEMES.HYPERREAL ? "Stylized" : "HyperReal" },
      { id: "viewpoint", label: currentVpId === "pier" ? "Catwalk View" : "Pier View" },
      { id: "recenter", label: "Recenter" },
      { id: "exit-vr", label: "Exit VR" },
    ]);
    controlPanel.setHover(hoveredBtnId);
    controlPanel.render();
    paintExitButton();

    telemetryPanel.setReadouts([
      { id: "dome", label: "Dome", value: domeText, color: domeColor },
      { id: "target", label: "Target", value: `${target.code} ${target.name.split(" ")[0]}`, color: RTS_VR_PALETTE.skyBlue },
      { id: "altaz", label: "Alt / Az", value: `${Math.round(geom.altDeg ?? 0)}\u00b0 / ${Math.round(geom.azDeg ?? 0)}\u00b0`, color: RTS_VR_PALETTE.textPrimary },
      { id: "stretch", label: "View", value: vrStretchMode.toUpperCase(), color: vrStretchMode === "raw" ? RTS_VR_PALETTE.accent : RTS_VR_PALETTE.okGreen },
    ]);
    telemetryPanel.render();
    drawFitsOverlayOnTelemetry(state, latestCompleted);
    drawBanner(state);
  }

  function handleButtonAction(btnId) {
    const state = store.getState();
    switch (btnId) {
      case "open-dome":
        actions.toggleDome();
        break;
      case "slew-target":
        if (state.slewedToTarget) {
          const idx = VR_TARGET_CYCLE.indexOf(state.targetId);
          const nextId = VR_TARGET_CYCLE[(idx + 1) % VR_TARGET_CYCLE.length];
          store.dispatch({ type: "SELECT_TARGET", targetId: nextId });
        }
        actions.slewToTarget();
        break;
      case "expose":
        vrStretchMode = "raw";
        actions.exposeFrame({ openDesktopViewer: false });
        break;
      case "stretch": {
        const hasFrame = state.queue.some((q) => q.state === REQUEST_STATES.COMPLETED);
        if (!hasFrame) {
          store.dispatch({ type: "SET_ACTION_NOTICE", notice: "Expose 30s first" });
          break;
        }
        vrStretchMode = vrStretchMode === "raw" ? "asinh" : vrStretchMode === "asinh" ? "log" : "raw";
        if (vrStretchMode === "asinh") {
          store.dispatch({ type: "AUTO_STRETCH" });
        } else if (vrStretchMode === "log") {
          store.dispatch({ type: "SET_VIEWER", patch: { stretch: "log", blackPct: 0.03, whitePct: 0.992 } });
        } else {
          store.dispatch({ type: "SET_VIEWER", patch: { stretch: "linear", blackPct: 0.0, whitePct: 1.0 } });
        }
        break;
      }
      case "theme":
        actions.toggleTheme();
        break;
      case "viewpoint":
        currentVpId = currentVpId === "pier" ? "catwalk" : "pier";
        comfort.setViewpoint(currentVpId, { blink: !isCalm() });
        break;
      case "recenter":
        recenter();
        break;
      case "exit-vr":
        actions.exitVR();
        break;
      default:
        break;
    }
    refreshPanels(true);
  }

  // Raycast helper for both WebXR controllers/hands and ?xrsim=1 mouse pointer
  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();

  function testRayHit(origin, direction) {
    raycaster.set(origin, direction);
    const hits = raycaster.intersectObject(controlPanel.mesh, false);
    if (hits.length > 0 && hits[0].uv) {
      const btn = controlPanel.hitTestUV(hits[0].uv.x, hits[0].uv.y);
      return { hit: hits[0], btn };
    }
    return null;
  }

  // Attach VRInput to vrRig (NOT scene!) to avoid CC-2 rig-desync bug.
  const vrInput = new VRInput(
    THREE,
    renderer,
    vrRig,
    {
      onConnect(i, src) {
        // Keep aim ray visible for Quest 3S hand-tracking (CC-1 workaround)
        const st = vrInput.ctrl[i];
        if (st && st.ray) st.ray.visible = true;
      },
      onSelectStart(i, ray) {
        if (!active || !ray) return;
        const res = testRayHit(ray.origin, ray.direction);
        if (res && res.btn) {
          handleButtonAction(res.btn.id);
        }
      },
      onThumbstick(i, axes) {
        if (!active || !axes) return;
        // Right stick X (or either stick X) performs 30 deg snap turn
        if (Math.abs(axes.x) > 0.2) {
          comfort.processThumbstick(axes.x);
        }
      },
      onSecondaryButton() {
        if (!active) return;
        recenter();
      },
    },
    {
      rayColor: 0xCFE0FF,
      knobColor: 0xE6A82E,
      jointColor: 0x56B4E9,
    }
  );

  // Desktop ?xrsim=1 mouse hover/click interaction on the VR panels
  function onPointerMove(e) {
    if (!active || renderer.xr.isPresenting) return;
    const rect = renderer.domElement.getBoundingClientRect();
    pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointerNdc, camera);
    const hits = raycaster.intersectObject(controlPanel.mesh, false);
    if (hits.length > 0 && hits[0].uv) {
      const btn = controlPanel.hitTestUV(hits[0].uv.x, hits[0].uv.y);
      hoveredBtnId = btn ? btn.id : null;
      cursorDot.position.copy(hits[0].point);
      cursorDot.visible = true;
      renderer.domElement.style.cursor = btn ? "pointer" : "default";
      refreshPanels(false);
    } else {
      if (hoveredBtnId !== null) {
        hoveredBtnId = null;
        refreshPanels(false);
      }
      cursorDot.visible = false;
      renderer.domElement.style.cursor = "default";
    }
  }

  function onPointerDown(e) {
    if (!active || renderer.xr.isPresenting) return;
    const rect = renderer.domElement.getBoundingClientRect();
    pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointerNdc, camera);
    const hits = raycaster.intersectObject(controlPanel.mesh, false);
    if (hits.length > 0 && hits[0].uv) {
      const btn = controlPanel.hitTestUV(hits[0].uv.x, hits[0].uv.y);
      if (btn) {
        e.stopPropagation();
        handleButtonAction(btn.id);
      }
    }
  }

  renderer.domElement.addEventListener("pointermove", onPointerMove);
  renderer.domElement.addEventListener("pointerdown", onPointerDown);

  const unsub = store.subscribe(() => {
    if (active) refreshPanels(true);
  });

  function setActive(nextActive) {
    active = !!nextActive;
    hudGroup.visible = active;
    if (!active) {
      cursorDot.visible = false;
      hoveredBtnId = null;
      return;
    }
    recenter();
    refreshPanels(true);
  }

  function update() {
    if (!active) return;
    if (renderer.xr.isPresenting) {
      vrInput.update();
      // Keep hand-tracking aim ray visible and update gold cursor dot
      let foundHover = null;
      let hitPoint = null;
      for (let i = 0; i < vrInput.ctrl.length; i++) {
        const st = vrInput.ctrl[i];
        if (st.source && st.ray) {
          st.ray.visible = true;
        }
        if (st.source) {
          const ray = vrInput.rayOf(i);
          const res = testRayHit(ray.origin, ray.direction);
          if (res) {
            hitPoint = res.hit.point;
            if (res.btn) foundHover = res.btn.id;
          }
        }
      }
      hoveredBtnId = foundHover;
      if (hitPoint) {
        cursorDot.position.copy(hitPoint);
        cursorDot.visible = true;
      } else {
        cursorDot.visible = false;
      }
    }
    refreshPanels(false);
  }

  function snapTurn(dir) {
    comfort.snapTurn(dir);
  }

  function destroy() {
    unsub();
    renderer.domElement.removeEventListener("pointermove", onPointerMove);
    renderer.domElement.removeEventListener("pointerdown", onPointerDown);
    vrInput.dispose();
    controlPanel.dispose();
    telemetryPanel.dispose();
    bannerTex.dispose();
    bannerMesh.geometry.dispose();
    bannerMesh.material.dispose();
    cursorDot.geometry.dispose();
    cursorDot.material.dispose();
    scene.remove(hudGroup);
    scene.remove(cursorDot);
  }

  const api = {
    setActive,
    update,
    recenter,
    snapTurn,
    triggerButton: handleButtonAction,
    refresh: () => refreshPanels(true),
    destroy,
    getState: () => ({ active, currentVpId, vrStretchMode, hoveredBtnId }),
  };

  if (typeof window !== "undefined") {
    window.__RTS_VR_HUD__ = api;
  }

  return api;
}
