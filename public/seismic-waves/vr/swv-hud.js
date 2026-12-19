// World-space CanvasTexture HUDs for Quest 3S VR:
// 1. Console (1024 x 768)
// 2. Seismogram & Travel-Time Board (1024 x 768)
// 3. Telemetry Board (1024 x 768)
// Strictly >= 72 px titles, >= 56 px body/buttons, >= 112 px buttons, dirty-flagged redraws.

import { OKABE_ITO, VR_HUD_PALETTE } from "../../shared/vr-kit/palette.js";
import { computeSeismicModel } from "../sw-rays.js";
import { SW_STRINGS } from "../sw-strings.js";
import {
  CONSOLE_WIDTH,
  CONSOLE_HEIGHT,
  BOARD_WIDTH,
  BOARD_HEIGHT,
  HUD_TYPOGRAPHY,
  CONSOLE_BUTTONS,
} from "./swv-layout.js";

function drawChrome(ctx, w, h, title) {
  ctx.clearRect(0, 0, w, h);
  // Panel background (#111827 at 0.94 alpha, 24 px corners, 4 px #94A3B8 border, 6 px #E6B84C top rule)
  ctx.save();
  const r = 24;
  ctx.beginPath();
  ctx.moveTo(r, 4);
  ctx.lineTo(w - r, 4);
  ctx.quadraticCurveTo(w - 4, 4, w - 4, r);
  ctx.lineTo(w - 4, h - r);
  ctx.quadraticCurveTo(w - 4, h - 4, w - r, h - 4);
  ctx.lineTo(r, h - 4);
  ctx.quadraticCurveTo(4, h - 4, 4, h - r);
  ctx.lineTo(4, r);
  ctx.quadraticCurveTo(4, 4, r, 4);
  ctx.closePath();
  ctx.fillStyle = "rgba(17, 24, 39, 0.95)";
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = "#94A3B8";
  ctx.stroke();

  // 6 px gold top rule
  ctx.fillStyle = "#E6B84C";
  ctx.fillRect(24, 8, w - 48, 6);

  // Title (>= 72 px bold)
  ctx.fillStyle = VR_HUD_PALETTE.textPrimary;
  ctx.font = "700 " + HUD_TYPOGRAPHY.titlePx + "px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(title, 32, 76);
  ctx.restore();
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function makeCanvas(w, h) {
  if (typeof document !== "undefined" && typeof document.createElement === "function") {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    return c;
  }
  return null;
}

export function createDirtyBoard(THREE, width, height, worldW, worldH, drawFn) {
  const canvas = makeCanvas(width, height);
  const ctx = canvas ? canvas.getContext("2d") : null;
  let tex = null;
  let mesh = null;
  if (THREE && canvas) {
    tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.generateMipmaps = false;
    tex.minFilter = THREE.LinearFilter;
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true });
    mesh = new THREE.Mesh(new THREE.PlaneGeometry(worldW, worldH), mat);
  }

  let lastKey = "";
  let redrawCount = 0;

  return {
    mesh,
    canvas,
    get redrawCount() {
      return redrawCount;
    },
    get lastKey() {
      return lastKey;
    },
    update(stateKey, payload) {
      if (stateKey === lastKey) return false;
      lastKey = stateKey;
      redrawCount += 1;
      if (ctx) drawFn(ctx, width, height, payload);
      if (tex) tex.needsUpdate = true;
      return true;
    },
  };
}

export function createSeismicVRHud(THREE) {
  const consoleBoard = createDirtyBoard(THREE, CONSOLE_WIDTH, CONSOLE_HEIGHT, 0.84, 0.63, (ctx, w, h, p) => {
    drawChrome(ctx, w, h, "SEISMIC LAB CONSOLE");
    const { state, hoveredId } = p;
    for (const btn of CONSOLE_BUTTONS) {
      let active = false;
      let label = btn.label;
      if (btn.id === "depth_" + state.depthKm) active = true;
      if (btn.id === "wave_" + state.waveDisplay) active = true;
      if (btn.id === "toggle_pkikp") active = state.showPkikp;
      if (btn.id === "play_pause") label = state.playing ? "Pause" : "Play";
      if (btn.id === "cycle_mode") {
        label = state.mode === "guided" ? "Guided" : state.mode === "explore" ? "Explore" : "Mystery";
      }
      if (btn.id === "toggle_height") {
        label = state.heightMode === "standing" ? "Stand 1.25m" : "Seat 0.95m";
      }

      const hovered = hoveredId === btn.id;
      drawRoundedRect(ctx, btn.x, btn.y, btn.w, btn.h, 16);
      ctx.fillStyle = active
        ? OKABE_ITO.skyBlue
        : btn.id === "trigger"
          ? OKABE_ITO.orange
          : hovered
            ? VR_HUD_PALETTE.hover
            : VR_HUD_PALETTE.panelSurface;
      ctx.fill();
      ctx.lineWidth = hovered ? 5 : 3;
      ctx.strokeStyle = hovered ? OKABE_ITO.yellow : "#64748B";
      ctx.stroke();

      ctx.fillStyle = active || btn.id === "trigger" ? "#0B1220" : VR_HUD_PALETTE.textPrimary;
      ctx.font = "700 " + HUD_TYPOGRAPHY.buttonPx + "px system-ui, -apple-system, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(label, btn.x + btn.w / 2, btn.y + btn.h / 2 + 2);
    }

    // Bottom caption (>= 44 px)
    ctx.fillStyle = VR_HUD_PALETTE.textMuted;
    ctx.font = "600 " + HUD_TYPOGRAPHY.captionPx + "px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("Right Stick: 30 deg Snap | Grip: Rotate Globe", 32, 722);
  });

  const seismogramBoard = createDirtyBoard(THREE, BOARD_WIDTH, BOARD_HEIGHT, 1.18, 0.88, (ctx, w, h, p) => {
    drawChrome(ctx, w, h, "SEISMOGRAMS (A, B, C)");
    const { state } = p;
    const rowTop = 136;
    const rowH = 194;
    const colors = [OKABE_ITO.skyBlue, OKABE_ITO.orange, OKABE_ITO.bluishGreen];

    state.stations.forEach((st, idx) => {
      const y0 = rowTop + idx * rowH;
      const cy = y0 + 116;
      ctx.fillStyle = colors[idx];
      ctx.font = "700 " + HUD_TYPOGRAPHY.bodyPx + "px system-ui, sans-serif";
      ctx.textAlign = "left";
      ctx.fillText("Stn " + st.id + " (" + st.deltaDeg.toFixed(0) + " deg)", 32, y0 + 44);

      // Right status (>= 56 px)
      ctx.textAlign = "right";
      if (st.arrivals.spLagSec !== null) {
        ctx.fillStyle = OKABE_ITO.yellow;
        ctx.fillText("S-P " + st.arrivals.spLagSec.toFixed(0) + "s", w - 32, y0 + 44);
      } else {
        ctx.fillStyle = OKABE_ITO.orange;
        ctx.fillText("S SHADOW", w - 32, y0 + 44);
      }

      // Waveform
      const tr = st.trace;
      if (tr && tr.length) {
        ctx.strokeStyle = "#E2E8F0";
        ctx.lineWidth = 3;
        ctx.beginPath();
        for (let i = 0; i < tr.length; i++) {
          const x = 32 + (i / (tr.length - 1)) * (w - 64);
          const y = cy - tr[i] * 50;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      // Onset vertical bars
      const mark = (tVal, col, dashed) => {
        if (tVal === null || tVal === undefined) return;
        const x = 32 + (tVal / 1600) * (w - 64);
        ctx.save();
        ctx.strokeStyle = col;
        ctx.lineWidth = 5;
        if (dashed) ctx.setLineDash([12, 8]);
        ctx.beginPath();
        ctx.moveTo(x, y0 + 72);
        ctx.lineTo(x, y0 + 170);
        ctx.stroke();
        ctx.restore();
      };
      mark(st.arrivals.tP, OKABE_ITO.skyBlue, false);
      mark(st.arrivals.tS, OKABE_ITO.orange, true);
      mark(st.arrivals.tPKP, OKABE_ITO.bluishGreen, true);
      mark(st.arrivals.tPKIKP, OKABE_ITO.reddishPurple, true);
    });
  });

  const telemetryBoard = createDirtyBoard(THREE, BOARD_WIDTH, BOARD_HEIGHT, 1.05, 0.79, (ctx, w, h, p) => {
    drawChrome(ctx, w, h, "PREM TELEMETRY");
    const { state, model } = p;
    const e = model.shadowEdges;
    ctx.textAlign = "left";
    ctx.font = "700 " + HUD_TYPOGRAPHY.bodyPx + "px system-ui, sans-serif";

    ctx.fillStyle = OKABE_ITO.skyBlue;
    ctx.fillText("P Shadow: " + e.pShadowStartDeg.toFixed(1) + " - " + e.pkpCausticDeg.toFixed(1) + " deg", 32, 168);

    ctx.fillStyle = OKABE_ITO.orange;
    ctx.fillText("S Shadow: > " + e.sShadowStartDeg.toFixed(1) + " deg", 32, 248);

    ctx.fillStyle = OKABE_ITO.bluishGreen;
    ctx.fillText("PKP Caustic: " + e.pkpCausticDeg.toFixed(1) + " deg", 32, 328);

    ctx.fillStyle = VR_HUD_PALETTE.textPrimary;
    ctx.fillText("Kola Hole: 12.26 km (0.19%)", 32, 408);

    ctx.fillStyle = OKABE_ITO.yellow;
    ctx.fillText(
      "Depth: " + state.depthKm + " km | t = " + Math.round(state.modelTimeSec) + " s",
      32,
      488
    );

    ctx.fillStyle = OKABE_ITO.reddishPurple;
    ctx.fillText("PKIKP (1936): " + (state.showPkikp ? "ON (117-180 deg)" : "OFF"), 32, 568);

    // Full spec disclaimer (auto-fit maxWidth 960 so zero right-edge clipping at 44 px!)
    ctx.fillStyle = VR_HUD_PALETTE.textMuted;
    ctx.font = "600 " + HUD_TYPOGRAPHY.captionPx + "px system-ui, sans-serif";
    const disc = SW_STRINGS.vrDisclaimer.split(" | ");
    ctx.fillText(disc[0] || "", 32, 652, w - 64);
    ctx.fillText(disc[1] || "", 32, 706, w - 64);
  });

  function updateAll(state, hoveredId = null) {
    const model = computeSeismicModel(state.depthKm);
    const cKey = [
      state.depthKm,
      state.waveDisplay,
      state.showPkikp,
      state.playing,
      state.mode,
      state.heightMode,
      hoveredId || "",
    ].join("|");
    consoleBoard.update(cKey, { state, hoveredId });

    const sKey = [
      state.mode,
      state.depthKm,
      state.showPkikp,
      state.stations.map((s) => s.deltaDeg.toFixed(1)).join(","),
    ].join("|");
    seismogramBoard.update(sKey, { state });

    // Throttle live time readout to 5-second buckets so dirty-flag skips redundant redraws!
    const tBucket = Math.floor(state.modelTimeSec / 5) * 5;
    const tKey = [state.depthKm, state.showPkikp, tBucket, state.kolaPulsed].join("|");
    telemetryBoard.update(tKey, { state, model });
  }

  return {
    consoleBoard,
    seismogramBoard,
    telemetryBoard,
    updateAll,
  };
}
