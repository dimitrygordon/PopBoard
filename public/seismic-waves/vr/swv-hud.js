// World-space CanvasTexture HUDs for Quest 3S VR (Round 2):
// 1. Console (1024 x 768)
// 2. Seismogram + PREM Travel-Time + Particle Motion Board (1024 x 768)
// 3. Telemetry / Guided Lab / Mystery / Visual Exit Ticket Board (1024 x 768)
// Strictly >= 72 px titles, >= 56 px body/buttons, >= 112 px buttons, dirty-flagged redraws.

import { OKABE_ITO, VR_HUD_PALETTE } from "../../shared/vr-kit/palette.js";
import { computeSeismicModel } from "../sw-rays.js";
import { SW_STRINGS, GUIDED_STEPS, EXIT_TICKET_ITEMS } from "../sw-strings.js";
import { shouldHideVRShadowSpoilers } from "./swv-core.js";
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

  ctx.fillStyle = "#E6B84C";
  ctx.fillRect(24, 8, w - 48, 6);

  ctx.fillStyle = VR_HUD_PALETTE.textPrimary;
  ctx.font = "700 " + HUD_TYPOGRAPHY.titlePx + "px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(title, 32, 72, w - 64);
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
    get redrawCount() { return redrawCount; },
    get lastKey() { return lastKey; },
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
      if (btn.id === "toggle_exit") active = state.exitOpen;
      if (btn.id === "play_pause") label = state.calm ? "Step" : state.playing ? "Pause" : "Play";
      if (btn.id === "cycle_mode") {
        label = state.mode === "guided" ? "Guided" : state.mode === "explore" ? "Explore" : "Mystery";
      }
      if (btn.id === "step_next") {
        label = state.exitOpen ? "Rate" : state.mode === "mystery" ? "Ring+" : "Step+";
      }
      if (btn.id === "toggle_height") {
        label = state.heightMode === "standing" ? "Stand" : "Seat";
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
      ctx.fillText(label, btn.x + btn.w / 2, btn.y + btn.h / 2 + 2, btn.w - 16);
    }

    ctx.fillStyle = VR_HUD_PALETTE.textMuted;
    ctx.font = "600 " + HUD_TYPOGRAPHY.captionPx + "px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("R-Stick: 30 deg Snap | L-X: P/S | Grip: Rotate", 32, 718, w - 64);
  });

  // Board 2: Seismograms (labeled P, S, PKP onsets) + PREM Travel-Time Curve + P/S Particle Motion
  const seismogramBoard = createDirtyBoard(THREE, BOARD_WIDTH, BOARD_HEIGHT, 1.18, 0.88, (ctx, w, h, p) => {
    drawChrome(ctx, w, h, "SEISMOGRAMS & T-T CURVE");
    const { state, model } = p;
    const hideSpoilers = shouldHideVRShadowSpoilers(state);
    const isMystery = state.mode === "mystery";
    const rowTop = 122;
    const rowH = 114;
    const colors = [OKABE_ITO.skyBlue, OKABE_ITO.orange, OKABE_ITO.bluishGreen];

    state.stations.forEach((st, idx) => {
      const y0 = rowTop + idx * rowH;
      const cy = y0 + 74;
      ctx.fillStyle = colors[idx];
      ctx.font = "700 44px system-ui, sans-serif";
      ctx.textAlign = "left";
      const dTxt =
        isMystery && !st.ringVisible
          ? "? deg"
          : Number.isFinite(st.deltaDeg)
            ? st.deltaDeg.toFixed(0) + " deg"
            : "? deg";
      ctx.fillText("Stn " + st.id + " (" + dTxt + ")", 32, y0 + 28);

      ctx.textAlign = "right";
      if (isMystery && !st.ringVisible) {
        ctx.fillStyle = VR_HUD_PALETTE.textMuted;
        ctx.fillText("Press Ring+", w - 32, y0 + 28);
      } else if (st.arrivals.spLagSec !== null) {
        ctx.fillStyle = OKABE_ITO.yellow;
        ctx.fillText("S-P " + st.arrivals.spLagSec.toFixed(0) + "s", w - 32, y0 + 28);
      } else if (!hideSpoilers) {
        ctx.fillStyle = OKABE_ITO.orange;
        ctx.fillText("S SHADOW", w - 32, y0 + 28);
      }

      const tr = st.trace;
      if (tr && tr.length) {
        ctx.strokeStyle = "#E2E8F0";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        for (let i = 0; i < tr.length; i++) {
          const x = 32 + (i / (tr.length - 1)) * (w - 64);
          const y = cy - tr[i] * 30;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }

      const mark = (tVal, col, label, dashed) => {
        if (tVal === null || tVal === undefined) return;
        const x = 32 + (tVal / 1600) * (w - 64);
        ctx.save();
        ctx.strokeStyle = col;
        ctx.lineWidth = 4;
        if (dashed) ctx.setLineDash([10, 6]);
        ctx.beginPath();
        ctx.moveTo(x, y0 + 46);
        ctx.lineTo(x, y0 + 104);
        ctx.stroke();
        ctx.restore();
        ctx.fillStyle = col;
        ctx.font = "700 32px system-ui, sans-serif";
        ctx.textAlign = "left";
        ctx.fillText(label, x + 6, y0 + 62);
      };
      if (!isMystery || st.ringVisible) {
        mark(st.arrivals.tP, OKABE_ITO.skyBlue, "P", false);
        mark(st.arrivals.tS, OKABE_ITO.orange, "S", true);
        mark(st.arrivals.tPKP, OKABE_ITO.bluishGreen, "PKP", true);
        mark(st.arrivals.tPKIKP, OKABE_ITO.reddishPurple, "PKIKP", true);
      }
    });

    // Bottom half: PREM First-Arrival Travel-Time Curve (y = 478..680)
    const gx = 72, gy = 482, gw = w - 110, gh = 186;
    ctx.fillStyle = "#0B1220";
    ctx.fillRect(gx, gy, gw, gh);
    ctx.strokeStyle = "#334155";
    ctx.lineWidth = 2;
    ctx.strokeRect(gx, gy, gw, gh);

    const xOf = (d) => gx + (d / 180) * gw;
    const yOf = (t) => gy + gh - (t / 1600) * gh;
    const e = model.shadowEdges;
    if (!hideSpoilers) {
      ctx.fillStyle = "rgba(86,180,233,0.16)";
      ctx.fillRect(xOf(e.pShadowStartDeg), gy, xOf(e.pkpCausticDeg) - xOf(e.pShadowStartDeg), gh);
      ctx.fillStyle = "rgba(230,159,0,0.13)";
      ctx.fillRect(xOf(e.sShadowStartDeg), gy, xOf(180) - xOf(e.sShadowStartDeg), gh);
    }

    const plot = (pts, col, dash) => {
      if (!pts || !pts.length) return;
      ctx.save();
      ctx.strokeStyle = col;
      ctx.lineWidth = 4;
      if (dash) ctx.setLineDash(dash);
      ctx.beginPath();
      pts.forEach((pt, i) => {
        if (i === 0) ctx.moveTo(xOf(pt.deltaDeg), yOf(pt.timeSec));
        else ctx.lineTo(xOf(pt.deltaDeg), yOf(pt.timeSec));
      });
      ctx.stroke();
      ctx.restore();
    };
    plot(model.pEnvelope, OKABE_ITO.skyBlue, null);
    plot(model.sEnvelope, OKABE_ITO.orange, [12, 8]);
    plot(model.pkpEnvelope, OKABE_ITO.bluishGreen, [6, 6]);
    if (state.showPkikp) plot(model.pkikpEnvelope, OKABE_ITO.reddishPurple, [14, 6, 4, 6]);

    // P vs S Particle Motion legend bar at bottom (>= 44 px)
    ctx.fillStyle = OKABE_ITO.skyBlue;
    ctx.font = "700 44px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("P: push-pull (solid/liq)", 32, 718, 460);
    ctx.fillStyle = OKABE_ITO.orange;
    ctx.textAlign = "right";
    ctx.fillText("S: side-side (solid only)", w - 32, 718, 460);
  });

  // Board 3: Telemetry / Guided Lab Steps / Mystery Status / Visual Exit Ticket
  const telemetryBoard = createDirtyBoard(THREE, BOARD_WIDTH, BOARD_HEIGHT, 1.08, 0.81, (ctx, w, h, p) => {
    const { state, model } = p;
    const e = model.shadowEdges;
    const hideSpoilers = shouldHideVRShadowSpoilers(state);

    if (state.exitOpen) {
      drawChrome(ctx, w, h, "EXIT TICKET");
      ctx.textAlign = "left";
      ctx.font = "700 44px system-ui, sans-serif";
      ctx.fillStyle = OKABE_ITO.skyBlue;
      ctx.fillText("1. S stops at 2,891 km -> Outer core is?", 32, 162, w - 64);
      ctx.fillStyle = OKABE_ITO.orange;
      ctx.fillText("2. Stations needed for 1 epicenter?", 32, 236, w - 64);
      ctx.fillStyle = OKABE_ITO.bluishGreen;
      ctx.fillText("3. Kola (12.262 km) vs seismic waves?", 32, 310, w - 64);
      ctx.fillStyle = VR_HUD_PALETTE.textPrimary;
      ctx.fillText("What's confusing? Share with your partner.", 32, 404, w - 64);
      ctx.fillStyle = OKABE_ITO.yellow;
      ctx.font = "700 " + HUD_TYPOGRAPHY.bodyPx + "px system-ui, sans-serif";
      ctx.fillText(
        "Self-Check: " + (state.exitSelfRating || "Got It / Getting There / Got Stuck"),
        32,
        506,
        w - 64
      );
      ctx.fillStyle = VR_HUD_PALETTE.textMuted;
      ctx.font = "600 44px system-ui, sans-serif";
      ctx.fillText("Press Rate to cycle | Exit to close", 32, 594, w - 64);
    } else if (state.mode === "guided") {
      const step = GUIDED_STEPS[state.guidedStep] || GUIDED_STEPS[0];
      drawChrome(ctx, w, h, "GUIDED LAB (" + (state.guidedStep + 1) + "/5)");
      ctx.textAlign = "left";
      ctx.font = "700 " + HUD_TYPOGRAPHY.bodyPx + "px system-ui, sans-serif";
      ctx.fillStyle = OKABE_ITO.yellow;
      ctx.fillText(step.title, 32, 168, w - 64);

      ctx.fillStyle = VR_HUD_PALETTE.textPrimary;
      ctx.font = "600 44px system-ui, sans-serif";
      // Wrap prompt into 2-3 clean lines
      const words = step.prompt.split(" ");
      let line = "";
      let y = 246;
      for (const word of words) {
        if ((line + " " + word).length > 38) {
          ctx.fillText(line.trim(), 32, y, w - 64);
          line = word;
          y += 58;
        } else {
          line += " " + word;
        }
      }
      if (line.trim()) ctx.fillText(line.trim(), 32, y, w - 64);

      ctx.fillStyle = OKABE_ITO.skyBlue;
      ctx.font = "700 44px system-ui, sans-serif";
      if (!hideSpoilers) {
        ctx.fillText(
          "P Shadow: " + e.pShadowStartDeg.toFixed(1) + "-" + e.pkpCausticDeg.toFixed(1) + " deg | S: >" + e.sShadowStartDeg.toFixed(1) + " deg",
          32,
          482,
          w - 64
        );
      } else {
        if (state.guidedStep > 0 || state.callout) ctx.fillText("Kola Hole: 12.262 km (0.19% of R)", 32, 482, w - 64);
      }
      if (state.callout) {
        ctx.fillStyle = OKABE_ITO.yellow;
        ctx.fillText(state.callout.slice(0, 44), 32, 558, w - 64);
      }
    } else if (state.mode === "mystery") {
      drawChrome(ctx, w, h, "MYSTERY QUAKE (" + state.mysteryRingsShown + "/3 RINGS)");
      ctx.textAlign = "left";
      ctx.fillStyle = OKABE_ITO.yellow;
      ctx.font = "700 " + HUD_TYPOGRAPHY.bodyPx + "px system-ui, sans-serif";
      ctx.fillText("1. Tap Ring+ to draw A, B, C rings", 32, 168, w - 64);
      ctx.fillStyle = VR_HUD_PALETTE.textPrimary;
      ctx.font = "600 46px system-ui, sans-serif";
      ctx.fillText("2. Point at globe intersection & trigger", 32, 242, w - 64);
      ctx.fillText("3. Tap Check to score your guess", 32, 312, w - 64);
      if (state.mysteryResult) {
        ctx.fillStyle = OKABE_ITO.bluishGreen;
        ctx.font = "700 50px system-ui, sans-serif";
        ctx.fillText(state.mysteryResult.rubric + " (" + state.mysteryResult.errorKm.toFixed(0) + " km)", 32, 412, w - 64);
      } else if (state.mysteryGuess) {
        ctx.fillStyle = OKABE_ITO.skyBlue;
        ctx.fillText("Guess: " + state.mysteryGuess.lat.toFixed(1) + ", " + state.mysteryGuess.lon.toFixed(1), 32, 412, w - 64);
      }
    } else {
      drawChrome(ctx, w, h, "EXPLORE INTERIOR (DEPTH " + state.depthKm + " KM)");
      ctx.textAlign = "left";
      ctx.fillStyle = VR_HUD_PALETTE.textPrimary;
      ctx.font = "700 46px system-ui, sans-serif";
      ctx.fillText("P Shadow: " + e.pShadowStartDeg.toFixed(1) + "-" + e.pkpCausticDeg.toFixed(1) + " deg (P_diff ~103)", 32, 174, w - 64);
      ctx.fillStyle = OKABE_ITO.orange;
      ctx.fillText("S Shadow: >" + e.sShadowStartDeg.toFixed(1) + " deg (liquid outer core)", 32, 248, w - 64);
      ctx.fillStyle = OKABE_ITO.reddishPurple;
      const pkikpStr = state.showPkikp ? "PKIKP (Lehmann 1936): ON (" + Math.round(e.pkikpMinDeg) + "-180 deg)" : "PKIKP (Lehmann 1936): OFF";
      ctx.fillText(pkikpStr, 32, 322, w - 64);
      ctx.fillStyle = OKABE_ITO.skyBlue;
      ctx.fillText("Kola Hole: 12.262 km (0.19% of R)", 32, 396, w - 64);
      if (state.callout) {
        ctx.fillStyle = OKABE_ITO.yellow;
        ctx.fillText(state.callout.slice(0, 44), 32, 474, w - 64);
      }
    }

    ctx.fillStyle = VR_HUD_PALETTE.textMuted;
    ctx.font = "600 36px system-ui, sans-serif";
    ctx.fillText("PREM SPHERICAL RAY MODEL (LAND-STATION CRUST)", 32, 668, w - 64);
    ctx.fillText("WAVEFRONT SPEED SCALED FOR CLASSROOM VIEWING", 32, 716, w - 64);
  });

  function updateAll(state, hoveredId = null) {
    const model = computeSeismicModel(state.depthKm);
    const cKey = [state.depthKm, state.waveDisplay, state.showPkikp, state.playing, state.mode, state.seatedMode, state.calmMode, state.exitOpen, hoveredId].join("|");
    consoleBoard.update(cKey, { state, hoveredId });

    const sKey = [state.depthKm, state.mode, state.showPkikp, state.guidedStep, state.mysteryRingsShown, state.mysterySeed, Math.floor(state.modelTimeSec / 5)].join("|");
    seismogramBoard.update(sKey, { state, model });

    const tKey = [state.depthKm, state.mode, state.showPkikp, state.guidedStep, state.exitOpen, state.exitSelfRating, state.mysteryRingsShown, state.callout, state.mysteryResult ? state.mysteryResult.errorKm : "", state.mysteryGuess ? state.mysteryGuess.lat.toFixed(1) : ""].join("|");
    telemetryBoard.update(tKey, { state, model });
  }

  return { consoleBoard, seismogramBoard, telemetryBoard, updateAll };
}
