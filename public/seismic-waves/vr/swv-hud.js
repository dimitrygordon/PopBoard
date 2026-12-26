// World-space CanvasTexture HUD boards for Quest 3S VR (Round 3).
// Strict floors: >= 72 px titles, >= 56 px body/buttons, >= 44 px captions/onsets,
// >= 112 px button heights, wrapped callouts (zero truncation), dirty-flagged redraws.

import { OKABE_ITO, VR_HUD_PALETTE } from "../../shared/vr-kit/palette.js";
import { KOLA_DEPTH_KM, KOLA_RADIUS_PERCENT } from "../sw-prem.js";
import { GUIDED_STEPS, EXIT_TICKET_ITEMS } from "../sw-strings.js";
import { computeSeismicModel } from "../sw-rays.js";
import { shouldHideVRShadowSpoilers, shouldHideVRGuidedDataSpoilers } from "./swv-core.js";
import {
  CONSOLE_WIDTH,
  CONSOLE_HEIGHT,
  BOARD_WIDTH,
  BOARD_HEIGHT,
  HUD_TYPOGRAPHY,
  CONSOLE_BUTTONS,
} from "./swv-layout.js";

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

/** Wrap text into lines WITHOUT dropping any words (Round 4: zero truncation). */
function wrapAllLines(ctx, text, maxW) {
  const words = String(text || "").split(/\s+/).filter(Boolean);
  const lines = [];
  let line = "";
  for (const word of words) {
    const test = line ? line + " " + word : word;
    if (ctx.measureText(test).width > maxW && line) {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function wrapTextLines(ctx, text, maxW, maxLines = 4) {
  const words = String(text || "").split(/\s+/).filter(Boolean);
  const lines = [];
  let line = "";
  for (const word of words) {
    const test = line ? line + " " + word : word;
    if (ctx.measureText(test).width > maxW && line) {
      lines.push(line);
      line = word;
      if (lines.length >= maxLines - 1) break;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function createDirtyBoard(THREE, widthPx, heightPx, worldW, worldH, drawFn) {
  let canvas = null;
  let ctx = null;
  let texture = null;
  let mesh = null;

  if (typeof document !== "undefined") {
    canvas = document.createElement("canvas");
    canvas.width = widthPx;
    canvas.height = heightPx;
    ctx = canvas.getContext("2d");
    if (THREE) {
      texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.generateMipmaps = false;
      texture.minFilter = THREE.LinearFilter;
      const mat = new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide });
      mesh = new THREE.Mesh(new THREE.PlaneGeometry(worldW, worldH), mat);
    }
  }

  let lastKey = "";
  let redrawCount = 0;

  return {
    mesh,
    canvas,
    get redrawCount() {
      return redrawCount;
    },
    update(key, payload) {
      if (key === lastKey) return false;
      lastKey = key;
      redrawCount += 1;
      if (ctx) {
        drawFn(ctx, widthPx, heightPx, payload);
        if (texture) texture.needsUpdate = true;
      }
      return true;
    },
  };
}

function drawChrome(ctx, w, h, title) {
  ctx.fillStyle = "rgba(19, 27, 38, 0.94)";
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = "#56B4E9";
  ctx.lineWidth = 6;
  ctx.strokeRect(4, 4, w - 8, h - 8);
  ctx.fillStyle = VR_HUD_PALETTE.textPrimary;
  ctx.font = "700 " + HUD_TYPOGRAPHY.titlePx + "px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillText(title, 32, 22, w - 64);
}

/** Hit-test UV on VR Seismogram Board during Mystery mode -> { stationId, tSec } or null */
export function hitTestVRSeismogramUV(u, v) {
  const px = u * BOARD_WIDTH;
  const py = (1 - v) * BOARD_HEIGHT;
  const rows = [
    { id: "A", y0: 112, y1: 252 },
    { id: "B", y0: 252, y1: 392 },
    { id: "C", y0: 392, y1: 532 },
  ];
  for (const r of rows) {
    if (py >= r.y0 && py <= r.y1 && px >= 32 && px <= BOARD_WIDTH - 32) {
      const tSec = Math.max(0, Math.min(1600, ((px - 32) / (BOARD_WIDTH - 64)) * 1600));
      return { stationId: r.id, tSec };
    }
  }
  return null;
}

/**
 * Shared VR Exit Ticket layout (Round 4): each question is a block with the diagram on the left
 * and, on the right, the question line above 3 FULL-WIDTH stacked choice buttons so the complete
 * choice text is readable (wrapped, never cut to the first two words).
 */
export const VR_EXIT_LAYOUT = Object.freeze({ x: 196, w: 800, qH: 46, rowH: 46, gap: 4 });

export function exitChoiceNeedsTwoLines(item, choice) {
  return item.id === "q3" && choice.id === "depth";
}

export function vrExitBlocks() {
  let top = 104;
  return EXIT_TICKET_ITEMS.map((item) => {
    const y0 = top;
    const choicesTop = y0 + VR_EXIT_LAYOUT.qH;
    const rects = [];
    let bottom;
    if (item.id === "q3" || item.id === "q1") {
      // Longest choice wraps to 2 lines, so Q3 stacks its 3 choices full width
      let y = choicesTop;
      for (const c of item.choices) {
        const h = exitChoiceNeedsTwoLines(item, c) ? 82 : 46;
        rects.push({ x: VR_EXIT_LAYOUT.x, y, w: VR_EXIT_LAYOUT.w, h, choiceId: c.id, label: c.label });
        y += h + VR_EXIT_LAYOUT.gap;
      }
      bottom = y - VR_EXIT_LAYOUT.gap;
    } else {
      // Q1 / Q2: 3 side-by-side buttons, each wide and tall enough for the full wrapped label
      const n = item.choices.length;
      const gap = 10;
      const bw = (VR_EXIT_LAYOUT.w - (n - 1) * gap) / n;
      const h = item.id === "q1" ? 132 : 64;
      item.choices.forEach((c, ci) => {
        rects.push({ x: VR_EXIT_LAYOUT.x + ci * (bw + gap), y: choicesTop, w: bw, h, choiceId: c.id, label: c.label });
      });
      bottom = choicesTop + h;
    }
    top = bottom + 6;
    return { item, y0, choicesTop, rects, bottom };
  });
}

export const VR_EXIT_SUBMIT_RECT = Object.freeze({ x: 700, y: 664, w: 296, h: 92 });

/** Stacked full-width Guided choice rows + Check button in the telemetry header (top right). */
export const VR_GUIDED_LAYOUT = Object.freeze({ x: 32, w: 960, y0: 392, rowH: 152, gap: 12 });
export const VR_GUIDED_CHECK_RECT = Object.freeze({ x: 740, y: 10, w: 256, h: 88 });

export function vrGuidedChoiceRects(step) {
  const n = step && step.choices ? step.choices.length : 0;
  const L = VR_GUIDED_LAYOUT;
  const rects = [];
  if (!n) return rects;
  const bw = (L.w - (n - 1) * L.gap) / n;
  for (let i = 0; i < n; i++) rects.push({ x: L.x + i * (bw + L.gap), y: L.y0, w: bw, h: L.rowH });
  return rects;
}

function inRect(px, py, r) {
  return px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h;
}

/** Hit-test UV on VR Telemetry Board for Guided choice buttons / Check or Exit Ticket buttons */
export function hitTestVRTelemetryUV(state, u, v) {
  const px = u * BOARD_WIDTH;
  const py = (1 - v) * BOARD_HEIGHT;

  if (state.exitOpen) {
    for (const blk of vrExitBlocks()) {
      for (const r of blk.rects) {
        if (inRect(px, py, r)) return "exit_ans_" + blk.item.id + "_" + r.choiceId;
      }
    }
    if (inRect(px, py, VR_EXIT_SUBMIT_RECT)) return "exit_submit";
    return null;
  }

  if (state.mode === "guided") {
    const step = GUIDED_STEPS[state.guidedStep];
    if (step && step.choices && step.choices.length) {
      const rects = vrGuidedChoiceRects(step);
      for (let i = 0; i < rects.length; i++) {
        if (inRect(px, py, rects[i])) return "guided_choice_" + i;
      }
      if (inRect(px, py, VR_GUIDED_CHECK_RECT)) return "guided_check";
    }
  }
  return null;
}

/** Build text snapshot of VR Telemetry Board for behavioral unit tests (zero undefined!). */
export function formatVRTelemetryLines(state, model) {
  const e = model.shadowEdges;
  if (state.exitOpen) {
    const correct = EXIT_TICKET_ITEMS.filter((it) => state.exitAnswers && state.exitAnswers[it.id] === it.correctId).length;
    return [
      "EXIT TICKET",
      "What's confusing?",
      state.exitSubmitted ? "Score: " + correct + "/3" : "Select answers + Submit",
      "Self-Check: " + (state.exitSelfRating || "Got It / Getting There / Got Stuck"),
    ];
  }
  if (state.mode === "mystery") {
    const count = Number.isFinite(state.mysteryRingCount) ? state.mysteryRingCount : 0;
    const lines = [
      "MYSTERY QUAKE (" + count + "/3 RINGS)",
      "1. Click P then S on each seismogram",
      "2. Aim at globe intersection + trigger",
      "3. Press Check to score your guess",
    ];
    if (state.mysteryResult) {
      lines.push(state.mysteryResult.rubric + " (" + state.mysteryResult.errorKm.toFixed(0) + " km)");
    } else if (state.guess) {
      lines.push("Guess: " + state.guess.lat.toFixed(1) + ", " + state.guess.lon.toFixed(1));
    }
    return lines;
  }
  if (state.mode === "guided") {
    const step = GUIDED_STEPS[state.guidedStep] || GUIDED_STEPS[0];
    return ["GUIDED LAB (" + (state.guidedStep + 1) + "/5)", step.title, step.prompt];
  }
  return [
    "EXPLORE INTERIOR (" + state.depthKm + " KM)",
    "P Shadow: " + e.pShadowStartDeg.toFixed(1) + "-" + e.pkpCausticDeg.toFixed(1) + " deg",
    "S Shadow: >" + e.sShadowStartDeg.toFixed(1) + " deg",
    state.showPkikp ? "PKIKP: ON (" + Math.round(e.pkikpMinDeg) + "-180 deg)" : "PKIKP: OFF",
  ];
}

export function createSeismicVRHud(THREE) {
  // Board 1: Interactive Console (1024x768, 4 rows of >=112 px buttons, >=56 px labels)
  const consoleBoard = createDirtyBoard(THREE, CONSOLE_WIDTH, CONSOLE_HEIGHT, 0.78, 0.585, (ctx, w, h, p) => {
    const { state, hoveredId } = p;
    drawChrome(ctx, w, h, "SEISMIC LAB CONSOLE");

    for (const btn of CONSOLE_BUTTONS) {
      let label = btn.label;
      if (btn.id === "play_pause") label = state.calm ? "Step" : state.playing ? "Pause" : "Play";
      if (btn.id === "toggle_height") label = state.heightMode === "standing" ? "Stand" : "Seat";
      if (btn.id === "cycle_mode") {
        label = state.mode === "guided" ? "Guided" : state.mode === "explore" ? "Explore" : "Mystery";
      }
      if (btn.id === "step_next") {
        label = state.exitOpen ? "Rate" : state.mode === "mystery" ? "Check" : state.mode === "guided" ? "Step+" : "Step";
      }

      const active =
        (btn.id === "depth_10" && state.depthKm === 10) ||
        (btn.id === "depth_150" && state.depthKm === 150) ||
        (btn.id === "depth_600" && state.depthKm === 600) ||
        (btn.id === "wave_both" && state.waveDisplay === "both") ||
        (btn.id === "wave_P" && state.waveDisplay === "P") ||
        (btn.id === "wave_S" && state.waveDisplay === "S") ||
        (btn.id === "toggle_pkikp" && state.showPkikp) ||
        (btn.id === "toggle_exit" && state.exitOpen);

      const primary = btn.id === "trigger";
      const hovered = hoveredId === btn.id;

      ctx.fillStyle = primary
        ? "#E6A82E"
        : active
          ? "#E6A82E"
          : hovered
            ? "#243447"
            : "#1C2736";
      drawRoundedRect(ctx, btn.x, btn.y, btn.w, btn.h, 16);
      ctx.fill();

      ctx.lineWidth = hovered || active ? 4 : 2;
      ctx.strokeStyle = hovered ? "#56B4E9" : active ? "#F0E442" : "#33465E";
      ctx.stroke();

      ctx.fillStyle = primary || active ? "#0B1018" : "#F4EFE6";
      ctx.font = "700 " + HUD_TYPOGRAPHY.buttonPx + "px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(label, btn.x + btn.w / 2, btn.y + btn.h / 2 + 2, btn.w - 18);
    }

    ctx.fillStyle = "#B9C4D4";
    ctx.font = "600 " + HUD_TYPOGRAPHY.bodyPx + "px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText("Trigger: Select | Grip: Rotate globe | R-Stick: 30 deg turn | L-X: P/S | B: Hide console", 32, 686, w - 64);
  });

  // Board 2: 3-Station Seismograms (with >= 44px onset labels) + PREM Travel-Time Curve + Particle Legend
  const seismogramBoard = createDirtyBoard(THREE, BOARD_WIDTH, BOARD_HEIGHT, 1.08, 0.81, (ctx, w, h, p) => {
    const { state, model } = p;
    drawChrome(ctx, w, h, "SEISMOGRAMS & T-T CURVE");

    const colors = [OKABE_ITO.skyBlue, OKABE_ITO.orange, OKABE_ITO.bluishGreen];
    const rowY = [116, 254, 392];
    const isMystery = state.mode === "mystery";
    const hideSpoilers = shouldHideVRShadowSpoilers(state);
    const hideData = shouldHideVRGuidedDataSpoilers(state);

    state.stations.forEach((st, idx) => {
      const y = rowY[idx];
      ctx.fillStyle = colors[idx];
      ctx.font = "700 " + HUD_TYPOGRAPHY.bodyPx + "px system-ui, sans-serif";
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      const distStr =
        (isMystery && !st.ringVisible) || hideData
          ? "? deg"
          : Number.isFinite(st.deltaDeg)
            ? st.deltaDeg.toFixed(0) + " deg"
            : "? deg";
      ctx.fillText("Stn " + st.id + " (" + distStr + ")", 32, y, 480);

      // Right-aligned S-P / status readout (>= 56 px body floor)
      ctx.textAlign = "right";
      if (isMystery) {
        if (st.pickedLag !== null) {
          ctx.fillStyle = OKABE_ITO.yellow;
          ctx.fillText("S-P " + st.pickedLag.toFixed(0) + "s", w - 32, y, 420);
        } else {
          ctx.fillStyle = VR_HUD_PALETTE.textMuted;
          ctx.fillText("Pick P then S", w - 32, y, 420);
        }
      } else if (hideData) {
        ctx.fillStyle = VR_HUD_PALETTE.textMuted;
        ctx.fillText("Trigger Quake", w - 32, y, 420);
      } else if (st.arrivals && st.arrivals.spLagSec !== null) {
        ctx.fillStyle = OKABE_ITO.yellow;
        ctx.fillText("S-P " + st.arrivals.spLagSec.toFixed(0) + "s", w - 32, y, 420);
      } else if (st.arrivals && st.arrivals.inSShadow && !hideSpoilers) {
        ctx.fillStyle = OKABE_ITO.orange;
        ctx.fillText(st.arrivals.inPShadow ? "P&S SHADOW" : "S SHADOW", w - 32, y, 420);
      }

      // Seismogram trace
      const tr = st.trace || [];
      const cy = y + 92;
      const traceW = w - 64;
      ctx.strokeStyle = "#CBD5E1";
      ctx.lineWidth = 3;
      ctx.beginPath();
      for (let i = 0; i < tr.length; i++) {
        const x = 32 + (i / Math.max(1, tr.length - 1)) * traceW;
        const yy = cy - tr[i] * 34;
        if (i === 0) ctx.moveTo(x, yy);
        else ctx.lineTo(x, yy);
      }
      ctx.stroke();

      // Onset bars & labels (>= 44 px caption floor)
      const drawBar = (tVal, col, tag) => {
        if (tVal === null || tVal === undefined) return;
        const bx = 32 + (tVal / 1600) * traceW;
        ctx.strokeStyle = col;
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(bx, cy - 36);
        ctx.lineTo(bx, cy + 36);
        ctx.stroke();
        ctx.fillStyle = col;
        ctx.font = "700 " + HUD_TYPOGRAPHY.bodyPx + "px system-ui, sans-serif";
        ctx.textAlign = "left";
        ctx.fillText(tag, Math.min(w - 90, bx + 8), cy - 48);
      };

      if (isMystery) {
        const pk = (state.mysteryPicks && state.mysteryPicks[st.id]) || { p: null, s: null };
        drawBar(pk.p, OKABE_ITO.skyBlue, "P");
        drawBar(pk.s, OKABE_ITO.orange, "S");
      } else if (!hideData && st.arrivals) {
        drawBar(st.arrivals.tP, OKABE_ITO.skyBlue, "P");
        drawBar(st.arrivals.tS, OKABE_ITO.orange, "S");
      }
    });

    // Compact PREM Travel-Time Curve (bottom plot)
    const tx = 56;
    const ty = 540;
    const tw = w - 112;
    const th = 148;
    ctx.strokeStyle = "#334155";
    ctx.lineWidth = 3;
    ctx.strokeRect(tx, ty, tw, th);

    const drawCurve = (curve, col, dashed) => {
      if (!curve || !curve.length) return;
      ctx.save();
      ctx.strokeStyle = col;
      ctx.lineWidth = 5;
      if (dashed) ctx.setLineDash([12, 8]);
      ctx.beginPath();
      curve.forEach((pt, i) => {
        const px = tx + (pt.deltaDeg / 180) * tw;
        const py = ty + th - (Math.min(1650, pt.timeSec) / 1650) * th;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
      ctx.restore();
    };
    drawCurve(model.envelopes ? model.envelopes.P : model.pEnvelope, OKABE_ITO.skyBlue, false);
    drawCurve(model.envelopes ? model.envelopes.S : model.sEnvelope, OKABE_ITO.orange, true);
    drawCurve(model.envelopes ? model.envelopes.PKP : model.pkpEnvelope, OKABE_ITO.bluishGreen, true);

    // Particle-motion legend (>= 56 px body floor)
    ctx.font = "700 " + HUD_TYPOGRAPHY.bodyPx + "px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillStyle = "#56B4E9";
    ctx.fillText("P: push-pull (solid/liq)", 32, 696, 460);
    ctx.fillStyle = "#E6A82E";
    ctx.fillText("S: side-side (solid only)", 510, 696, 480);
  });

  // Board 3: Telemetry / Guided Lab with clickable choices / Mystery Status / Visual Exit Ticket
  const telemetryBoard = createDirtyBoard(THREE, BOARD_WIDTH, BOARD_HEIGHT, 1.08, 0.81, (ctx, w, h, p) => {
    const { state, model } = p;
    const e = model.shadowEdges;
    const hideSpoilers = shouldHideVRShadowSpoilers(state);

    if (state.exitOpen && state.exitSubmitted) {
      drawChrome(ctx, w, h, "LAB COMPLETE");
      const correct = EXIT_TICKET_ITEMS.filter((it) => state.exitAnswers && state.exitAnswers[it.id] === it.correctId).length;
      const rubric = correct === 3 ? "Got It" : correct === 2 ? "Getting There" : "Got Stuck";
      const stepsDone = state.guidedStepsSeen ? state.guidedStepsSeen.length : 1;

      // Show teacher badge
      ctx.fillStyle = "#E6A82E";
      drawRoundedRect(ctx, 32, 118, w - 64, 96, 20);
      ctx.fill();
      ctx.fillStyle = "#0B1018";
      ctx.font = "700 60px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("SHOW TEACHER - COMPLETION CARD", w / 2, 166, w - 96);

      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.font = "700 56px system-ui, sans-serif";
      ctx.fillStyle = "#F4EFE6";
      ctx.fillText("Exit Ticket: " + correct + "/3 (" + rubric + ")", 40, 248, w - 80);
      ctx.fillStyle = "#56B4E9";
      ctx.fillText("Guided Steps Done: " + stepsDone + "/5", 40, 328, w - 80);
      ctx.fillStyle = "#E6A82E";
      ctx.fillText("Mystery Rings: " + (state.mysteryRingCount || 0) + "/3", 40, 408, w - 80);
      ctx.fillStyle = "#F0E442";
      ctx.fillText("Self-Rating: " + (state.exitSelfRating || "Press Rate"), 40, 488, w - 80);

      const sb = VR_EXIT_SUBMIT_RECT;
      ctx.fillStyle = "#1C2736";
      drawRoundedRect(ctx, sb.x, 608, sb.w, sb.h, 16);
      ctx.fill();
      ctx.strokeStyle = "#56B4E9";
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.fillStyle = "#F4EFE6";
      ctx.font = "700 " + HUD_TYPOGRAPHY.buttonPx + "px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("Review", sb.x + sb.w / 2, 608 + sb.h / 2);
      return;
    }

    if (state.exitOpen) {
      drawChrome(ctx, w, h, "EXIT TICKET");
      const blocks = vrExitBlocks();
      blocks.forEach((blk, qi) => {
        const item = blk.item;
        const y0 = blk.y0;
        const bh = blk.bottom - y0;
        // Visual diagram thumbnail on left, vertically centered in the block
        const dw = 150;
        const dh = Math.min(bh, 140);
        const dx = 26;
        const dy = y0 + (bh - dh) / 2;
        ctx.fillStyle = "#0F2340";
        drawRoundedRect(ctx, dx, dy, dw, dh, 12);
        ctx.fill();
        ctx.strokeStyle = "#475569";
        ctx.lineWidth = 3;
        ctx.stroke();
        const cx = dx + dw / 2;
        const cy = dy + dh / 2;
        if (item.visual === "s_stop") {
          ctx.fillStyle = "#B67647";
          ctx.beginPath(); ctx.arc(cx, cy, 52, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = "#E09519";
          ctx.beginPath(); ctx.arc(cx, cy, 28, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = "#F0E442";
          ctx.beginPath(); ctx.arc(cx, cy, 10, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = OKABE_ITO.orange; ctx.lineWidth = 5;
          ctx.beginPath(); ctx.moveTo(cx, cy - 50); ctx.quadraticCurveTo(cx - 44, cy - 24, cx - 28, cy); ctx.stroke();
          ctx.strokeStyle = OKABE_ITO.skyBlue; ctx.lineWidth = 4;
          ctx.beginPath(); ctx.moveTo(cx, cy - 50); ctx.quadraticCurveTo(cx + 32, cy - 12, cx + 12, cy + 46); ctx.stroke();
        } else if (item.visual === "rings") {
          ctx.lineWidth = 4;
          ctx.strokeStyle = OKABE_ITO.skyBlue; ctx.beginPath(); ctx.arc(cx - 18, cy - 6, 34, 0, Math.PI * 2); ctx.stroke();
          ctx.strokeStyle = OKABE_ITO.orange; ctx.beginPath(); ctx.arc(cx + 20, cy - 12, 34, 0, Math.PI * 2); ctx.stroke();
          ctx.strokeStyle = OKABE_ITO.bluishGreen; ctx.beginPath(); ctx.arc(cx + 2, cy + 18, 32, 0, Math.PI * 2); ctx.stroke();
          ctx.fillStyle = OKABE_ITO.yellow; ctx.beginPath(); ctx.arc(cx, cy - 6, 7, 0, Math.PI * 2); ctx.fill();
        } else {
          ctx.fillStyle = "#B67647";
          ctx.fillRect(dx + 12, cy - 20, dw - 24, 62);
          ctx.strokeStyle = "#94A3B8"; ctx.lineWidth = 8;
          ctx.beginPath(); ctx.moveTo(dx + 12, cy - 20); ctx.lineTo(dx + dw - 12, cy - 20); ctx.stroke();
          ctx.strokeStyle = OKABE_ITO.yellow; ctx.lineWidth = 6;
          ctx.beginPath(); ctx.moveTo(cx, cy - 36); ctx.lineTo(cx, cy - 14); ctx.stroke();
          // Kola depth caption at the >= 44 px caption floor
          ctx.fillStyle = "#F8FAFC"; ctx.font = "700 " + HUD_TYPOGRAPHY.captionPx + "px system-ui, sans-serif";
          ctx.textAlign = "center"; ctx.textBaseline = "middle";
          ctx.fillText("Kola", cx, cy + 16);
        }

        // Question line (>= 44 px)
        ctx.fillStyle = VR_HUD_PALETTE.textPrimary;
        ctx.font = "700 " + HUD_TYPOGRAPHY.captionPx + "px system-ui, sans-serif";
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        const shortQ =
          qi === 0 ? "1. Orange layer below 2,891 km?" : qi === 1 ? "2. Stations for 1 epicenter?" : "3. Kola (12.262 km) vs waves?";
        ctx.fillText(shortQ, VR_EXIT_LAYOUT.x + 4, y0 + VR_EXIT_LAYOUT.qH / 2, VR_EXIT_LAYOUT.w - 8);

        const picked = state.exitAnswers ? state.exitAnswers[item.id] : "";
        blk.rects.forEach((r) => {
          const active = picked === r.choiceId;
          ctx.fillStyle = active ? OKABE_ITO.skyBlue : "#1E293B";
          drawRoundedRect(ctx, r.x, r.y, r.w, r.h, 10);
          ctx.fill();
          ctx.strokeStyle = active ? OKABE_ITO.yellow : VR_HUD_PALETTE.panelBorder;
          ctx.lineWidth = active ? 5 : 3;
          ctx.stroke();
          ctx.fillStyle = active ? "#0B1220" : VR_HUD_PALETTE.textPrimary;
          ctx.font = "700 " + HUD_TYPOGRAPHY.captionPx + "px system-ui, sans-serif";
          ctx.textAlign = "left";
          ctx.textBaseline = "middle";
          // Full choice text, wrapped (never truncated)
          const lines = wrapAllLines(ctx, r.label, r.w - 36);
          const lh = 44;
          const top = r.y + r.h / 2 - ((lines.length - 1) * lh) / 2;
          lines.forEach((ln, i) => ctx.fillText(ln, r.x + 18, top + i * lh));
        });
      });

      // Footer: What's confusing + Self-Check + Submit button
      const footerTop = blocks[blocks.length - 1].bottom + 10;
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.font = "700 " + HUD_TYPOGRAPHY.captionPx + "px system-ui, sans-serif";
      const correct = EXIT_TICKET_ITEMS.filter((it) => state.exitAnswers && state.exitAnswers[it.id] === it.correctId).length;
      ctx.fillStyle = state.exitSubmitted ? OKABE_ITO.bluishGreen : VR_HUD_PALETTE.textPrimary;
      const statusTxt = state.exitSubmitted
        ? "Score: " + correct + "/3 (" + (correct === 3 ? "Got It" : correct === 2 ? "Getting There" : "Got Stuck") + ")"
        : "What's confusing? Share with partner.";
      ctx.fillText(statusTxt, 32, footerTop + 4, 650);
      ctx.fillStyle = OKABE_ITO.yellow;
      ctx.fillText("Self: " + (state.exitSelfRating || "Press Rate to self-check"), 32, footerTop + 48, 650);

      const sb = VR_EXIT_SUBMIT_RECT;
      const sby = Math.max(sb.y, footerTop);
      ctx.fillStyle = OKABE_ITO.bluishGreen;
      drawRoundedRect(ctx, sb.x, sby, sb.w, sb.h, 14);
      ctx.fill();
      ctx.fillStyle = "#0B1220";
      ctx.font = "700 " + HUD_TYPOGRAPHY.buttonPx + "px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("Submit", sb.x + sb.w / 2, sby + sb.h / 2);
      return;
    }

    if (state.mode === "guided") {
      const step = GUIDED_STEPS[state.guidedStep] || GUIDED_STEPS[0];
      drawChrome(ctx, w, h, "GUIDED LAB (" + (state.guidedStep + 1) + "/5)");
      const hasChoices = !!(step.choices && step.choices.length);

      // Check button lives in the header (top right) so the body has full width for choices + feedback
      if (hasChoices) {
        const cb = VR_GUIDED_CHECK_RECT;
        ctx.fillStyle = OKABE_ITO.bluishGreen;
        drawRoundedRect(ctx, cb.x, cb.y, cb.w, cb.h, 14);
        ctx.fill();
        ctx.fillStyle = "#0B1220";
        ctx.font = "700 " + HUD_TYPOGRAPHY.buttonPx + "px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("Check", cb.x + cb.w / 2, cb.y + cb.h / 2 + 2);
      }

      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.font = "700 " + HUD_TYPOGRAPHY.bodyPx + "px system-ui, sans-serif";
      ctx.fillStyle = OKABE_ITO.yellow;
      ctx.fillText(step.title, 32, 112, w - 64);

      let promptY = 172;
      if (state.guidedStep === 0) {
        ctx.fillStyle = "#56B4E9";
        ctx.font = "700 " + HUD_TYPOGRAPHY.captionPx + "px system-ui, sans-serif";
        ctx.fillText("Goal: find out what seismic waves reveal about Earth's layers.", 32, 166, w - 64);
        promptY = 216;
      }
      ctx.fillStyle = "#F4EFE6";
      ctx.font = "600 " + (state.guidedStep === 0 ? 46 : HUD_TYPOGRAPHY.bodyPx) + "px system-ui, sans-serif";
      const pLines = wrapAllLines(ctx, step.prompt, w - 64);
      pLines.slice(0, 3).forEach((ln, i) => ctx.fillText(ln, 32, promptY + i * 50, w - 64));

      if (hasChoices) {
        const picked = state.guidedChoices ? state.guidedChoices[state.guidedStep] : null;
        const rects = vrGuidedChoiceRects(step);
        rects.forEach((r, idx) => {
          const ch = step.choices[idx];
          const active = picked === ch.id;
          ctx.fillStyle = active ? OKABE_ITO.skyBlue : "#1E293B";
          drawRoundedRect(ctx, r.x, r.y, r.w, r.h, 12);
          ctx.fill();
          ctx.strokeStyle = active ? OKABE_ITO.yellow : VR_HUD_PALETTE.panelBorder;
          ctx.lineWidth = active ? 6 : 3;
          ctx.stroke();
          ctx.fillStyle = active ? "#0B1220" : VR_HUD_PALETTE.textPrimary;
          ctx.font = "700 " + HUD_TYPOGRAPHY.captionPx + "px system-ui, sans-serif";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          // Full label, wrapped onto up to 2 lines (never squeezed or overlapped)
          const lLines = wrapAllLines(ctx, ch.label, r.w - 24);
          const lh = 48;
          lLines.forEach((ln, li) => ctx.fillText(ln, r.x + r.w / 2, r.y + r.h / 2 + (li - (lLines.length - 1) / 2) * lh));
        });
      }

      // Feedback / callout: full board width, every line kept (>= 44 px caption floor)
      const choiceRects = hasChoices ? vrGuidedChoiceRects(step) : [];
      const lastBottom = choiceRects.length
        ? choiceRects[choiceRects.length - 1].y + choiceRects[choiceRects.length - 1].h
        : 174 + pLines.length * 54;
      const fbTop = hasChoices ? lastBottom + 12 : Math.max(lastBottom + 16, 400);
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.font = "700 " + HUD_TYPOGRAPHY.captionPx + "px system-ui, sans-serif";
      if (state.callout) {
        ctx.fillStyle = OKABE_ITO.yellow;
        const cLines = wrapAllLines(ctx, state.callout, w - 64);
        cLines.forEach((ln, i) => ctx.fillText(ln, 32, fbTop + i * 46, w - 64));
      } else if (!hideSpoilers) {
        ctx.fillStyle = OKABE_ITO.skyBlue;
        ctx.fillText("P: " + e.pShadowStartDeg.toFixed(0) + "-" + e.pkpCausticDeg.toFixed(0) + " deg | S: >" + e.sShadowStartDeg.toFixed(0) + " deg", 32, fbTop, w - 64);
      }
    } else if (state.mode === "mystery") {
      const count = Number.isFinite(state.mysteryRingCount) ? state.mysteryRingCount : 0;
      drawChrome(ctx, w, h, "MYSTERY QUAKE (" + count + "/3 RINGS)");
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillStyle = OKABE_ITO.yellow;
      ctx.font = "700 " + HUD_TYPOGRAPHY.bodyPx + "px system-ui, sans-serif";
      ctx.fillText("1. Click P then S on seismograms", 32, 130, w - 64);
      ctx.fillStyle = VR_HUD_PALETTE.textPrimary;
      ctx.fillText("2. Aim at 3-ring intersection + trigger", 32, 212, w - 64);
      ctx.fillText("3. Press Check on Console to score", 32, 294, w - 64);

      if (state.mysteryResult) {
        ctx.fillStyle = OKABE_ITO.bluishGreen;
        ctx.font = "700 " + HUD_TYPOGRAPHY.bodyPx + "px system-ui, sans-serif";
        ctx.fillText(
          state.mysteryResult.rubric + " (" + state.mysteryResult.errorKm.toFixed(0) + " km error)",
          32,
          410,
          w - 64
        );
      } else if (state.guess) {
        ctx.fillStyle = OKABE_ITO.skyBlue;
        ctx.font = "700 " + HUD_TYPOGRAPHY.bodyPx + "px system-ui, sans-serif";
        ctx.fillText(
          "Guess: " + state.guess.lat.toFixed(1) + " lat, " + state.guess.lon.toFixed(1) + " lon (Press Check)",
          32,
          410,
          w - 64
        );
      }
      if (state.callout) {
        ctx.fillStyle = OKABE_ITO.yellow;
        ctx.font = "700 " + HUD_TYPOGRAPHY.captionPx + "px system-ui, sans-serif";
        const cLines = wrapTextLines(ctx, state.callout, w - 64, 2);
        cLines.forEach((ln, i) => ctx.fillText(ln, 32, 502 + i * 52, w - 64));
      }
    } else {
      drawChrome(ctx, w, h, "EXPLORE INTERIOR (" + state.depthKm + " KM)");
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillStyle = VR_HUD_PALETTE.textPrimary;
      ctx.font = "700 " + HUD_TYPOGRAPHY.bodyPx + "px system-ui, sans-serif";
      ctx.fillText("P Shadow: " + e.pShadowStartDeg.toFixed(1) + "-" + e.pkpCausticDeg.toFixed(1) + " deg", 32, 128, w - 64);
      ctx.fillStyle = OKABE_ITO.orange;
      ctx.fillText("S Shadow: >" + e.sShadowStartDeg.toFixed(1) + " deg (liquid)", 32, 206, w - 64);
      ctx.fillStyle = OKABE_ITO.reddishPurple;
      const pkikpStr = state.showPkikp
        ? "PKIKP (1936): ON (" + Math.round(e.pkikpMinDeg) + "-180 deg)"
        : "PKIKP (1936): OFF";
      ctx.fillText(pkikpStr, 32, 284, w - 64);
      ctx.fillStyle = OKABE_ITO.skyBlue;
      ctx.fillText("Kola: " + KOLA_DEPTH_KM.toFixed(3) + " km (" + KOLA_RADIUS_PERCENT.toFixed(2) + "% of R)", 32, 362, w - 64);

      if (state.callout) {
        ctx.fillStyle = OKABE_ITO.yellow;
        ctx.font = "700 " + HUD_TYPOGRAPHY.captionPx + "px system-ui, sans-serif";
        const cLines = wrapTextLines(ctx, state.callout, w - 64, 3);
        cLines.forEach((ln, i) => ctx.fillText(ln, 32, 452 + i * 52, w - 64));
      }
    }

    // Disclaimer caption (>= 44 px floor!). Guided feedback uses the bottom band, so skip it there
    // whenever a callout is showing (prevents overlap with the reveal text).
    if (!(state.mode === "guided" && state.callout)) {
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillStyle = VR_HUD_PALETTE.textMuted;
      ctx.font = "600 " + HUD_TYPOGRAPHY.captionPx + "px system-ui, sans-serif";
      ctx.fillText("PREM SPHERICAL MODEL | SPEED SCALED", 32, 696, w - 64);
    }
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
      state.calm,
      state.exitOpen,
      hoveredId,
    ].join("|");
    consoleBoard.update(cKey, { state, hoveredId });

    const picksKey = state.mysteryPicks
      ? ["A", "B", "C"].map((k) => (state.mysteryPicks[k]?.p ?? "") + ":" + (state.mysteryPicks[k]?.s ?? "")).join(",")
      : "";
    const sKey = [
      state.depthKm,
      state.mode,
      state.showPkikp,
      state.guidedStep,
      state.stepRevealed,
      state.quakeTriggeredInStep2,
      state.mysteryRingCount,
      state.mysterySeed,
      picksKey,
      Math.floor(state.modelTimeSec / 5),
    ].join("|");
    seismogramBoard.update(sKey, { state, model });

    const tKey = [
      state.depthKm,
      state.mode,
      state.showPkikp,
      state.guidedStep,
      state.stepRevealed,
      state.guidedChoices ? state.guidedChoices[state.guidedStep] : "",
      state.exitOpen,
      state.exitSubmitted,
      state.hasTriggeredQuake,
      state.recenterCount,
      state.consoleVisible,
      state.guidedStepsSeen ? state.guidedStepsSeen.length : 1,
      state.exitSelfRating,
      JSON.stringify(state.exitAnswers || {}),
      state.mysteryRingCount,
      state.callout,
      state.mysteryResult ? state.mysteryResult.errorKm : "",
      state.guess ? state.guess.lat.toFixed(1) + "," + state.guess.lon.toFixed(1) : "",
    ].join("|");
    telemetryBoard.update(tKey, { state, model });
  }

  return { consoleBoard, seismogramBoard, telemetryBoard, updateAll };
}
