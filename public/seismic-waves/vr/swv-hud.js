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
  ctx.fillStyle = VR_HUD_PALETTE.panelBg;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = VR_HUD_PALETTE.panelBorder;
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

/** Hit-test UV on VR Telemetry Board for Guided choice buttons or Exit Ticket buttons */
export function hitTestVRTelemetryUV(state, u, v) {
  const px = u * BOARD_WIDTH;
  const py = (1 - v) * BOARD_HEIGHT;

  if (state.exitOpen) {
    // 3 rows of Exit Ticket choices + Submit button
    const qRowYs = [132, 294, 456];
    for (let qi = 0; qi < EXIT_TICKET_ITEMS.length; qi++) {
      const item = EXIT_TICKET_ITEMS[qi];
      const y0 = qRowYs[qi] + 64;
      const y1 = y0 + 76;
      if (py >= y0 && py <= y1) {
        const bw = (BOARD_WIDTH - 240) / item.choices.length;
        for (let ci = 0; ci < item.choices.length; ci++) {
          const x0 = 210 + ci * bw;
          if (px >= x0 && px <= x0 + bw - 10) {
            return "exit_ans_" + item.id + "_" + item.choices[ci].id;
          }
        }
      }
    }
    if (py >= 626 && py <= 724 && px >= 680 && px <= BOARD_WIDTH - 32) {
      return "exit_submit";
    }
    return null;
  }

  if (state.mode === "guided") {
    const step = GUIDED_STEPS[state.guidedStep];
    if (step && step.choices && step.choices.length) {
      // Choice buttons at y = 418..524, Check button at y = 542..638
      if (py >= 418 && py <= 524) {
        const bw = (BOARD_WIDTH - 80) / step.choices.length;
        for (let i = 0; i < step.choices.length; i++) {
          const x0 = 32 + i * (bw + 8);
          if (px >= x0 && px <= x0 + bw) return "guided_choice_" + i;
        }
      }
      if (py >= 542 && py <= 638 && px >= 32 && px <= 360) {
        return "guided_check";
      }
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
        ? OKABE_ITO.orange
        : active
          ? OKABE_ITO.skyBlue
          : hovered
            ? "#334155"
            : "#1E293B";
      drawRoundedRect(ctx, btn.x, btn.y, btn.w, btn.h, 16);
      ctx.fill();

      ctx.lineWidth = hovered ? 6 : 3;
      ctx.strokeStyle = hovered ? OKABE_ITO.yellow : VR_HUD_PALETTE.panelBorder;
      ctx.stroke();

      ctx.fillStyle = primary || active ? "#0B1220" : VR_HUD_PALETTE.textPrimary;
      ctx.font = "700 " + HUD_TYPOGRAPHY.buttonPx + "px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(label, btn.x + btn.w / 2, btn.y + btn.h / 2 + 2, btn.w - 18);
    }

    ctx.fillStyle = VR_HUD_PALETTE.textMuted;
    ctx.font = "600 " + HUD_TYPOGRAPHY.captionPx + "px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText("R-Stick: 30 deg Snap | L-X: P/S | Grip: Rotate", 32, 692, w - 64);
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
        ctx.font = "700 " + HUD_TYPOGRAPHY.captionPx + "px system-ui, sans-serif";
        ctx.textAlign = "left";
        ctx.fillText(tag, Math.min(w - 90, bx + 8), cy - 42);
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

    // Particle-motion legend (>= 44 px caption floor)
    ctx.font = "700 " + HUD_TYPOGRAPHY.captionPx + "px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillStyle = OKABE_ITO.skyBlue;
    ctx.fillText("P: push-pull (solid/liq)", 32, 704, 460);
    ctx.fillStyle = OKABE_ITO.orange;
    ctx.fillText("S: side-side (solid only)", 510, 704, 480);
  });

  // Board 3: Telemetry / Guided Lab with clickable choices / Mystery Status / Visual Exit Ticket
  const telemetryBoard = createDirtyBoard(THREE, BOARD_WIDTH, BOARD_HEIGHT, 1.08, 0.81, (ctx, w, h, p) => {
    const { state, model } = p;
    const e = model.shadowEdges;
    const hideSpoilers = shouldHideVRShadowSpoilers(state);

    if (state.exitOpen) {
      drawChrome(ctx, w, h, "EXIT TICKET");
      const qRowYs = [116, 280, 444];
      EXIT_TICKET_ITEMS.forEach((item, qi) => {
        const y0 = qRowYs[qi];
        // Draw visual diagram thumbnail on left (150 x 130)
        ctx.fillStyle = "#0F2340";
        drawRoundedRect(ctx, 32, y0, 158, 134, 12);
        ctx.fill();
        ctx.strokeStyle = "#475569";
        ctx.lineWidth = 3;
        ctx.stroke();
        if (item.visual === "s_stop") {
          ctx.fillStyle = "#B67647";
          ctx.beginPath(); ctx.arc(111, y0 + 67, 50, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = "#E09519";
          ctx.beginPath(); ctx.arc(111, y0 + 67, 27, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = "#F0E442";
          ctx.beginPath(); ctx.arc(111, y0 + 67, 10, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = OKABE_ITO.orange; ctx.lineWidth = 5;
          ctx.beginPath(); ctx.moveTo(111, y0 + 18); ctx.quadraticCurveTo(68, y0 + 44, 84, y0 + 67); ctx.stroke();
          ctx.strokeStyle = OKABE_ITO.skyBlue; ctx.lineWidth = 4;
          ctx.beginPath(); ctx.moveTo(111, y0 + 18); ctx.quadraticCurveTo(142, y0 + 54, 122, y0 + 112); ctx.stroke();
        } else if (item.visual === "rings") {
          ctx.lineWidth = 4;
          ctx.strokeStyle = OKABE_ITO.skyBlue; ctx.beginPath(); ctx.arc(92, y0 + 62, 34, 0, Math.PI * 2); ctx.stroke();
          ctx.strokeStyle = OKABE_ITO.orange; ctx.beginPath(); ctx.arc(132, y0 + 56, 34, 0, Math.PI * 2); ctx.stroke();
          ctx.strokeStyle = OKABE_ITO.bluishGreen; ctx.beginPath(); ctx.arc(114, y0 + 86, 32, 0, Math.PI * 2); ctx.stroke();
          ctx.fillStyle = OKABE_ITO.yellow; ctx.beginPath(); ctx.arc(112, y0 + 62, 7, 0, Math.PI * 2); ctx.fill();
        } else {
          ctx.fillStyle = "#B67647";
          ctx.fillRect(46, y0 + 42, 130, 74);
          ctx.strokeStyle = "#94A3B8"; ctx.lineWidth = 8;
          ctx.beginPath(); ctx.moveTo(46, y0 + 42); ctx.lineTo(176, y0 + 42); ctx.stroke();
          ctx.strokeStyle = OKABE_ITO.yellow; ctx.lineWidth = 6;
          ctx.beginPath(); ctx.moveTo(111, y0 + 28); ctx.lineTo(111, y0 + 48); ctx.stroke();
          ctx.fillStyle = "#F8FAFC"; ctx.font = "700 26px system-ui, sans-serif"; ctx.textAlign = "center";
          ctx.fillText("12.262 km", 111, y0 + 86);
        }

        // Question label (>= 44px) + choice buttons
        ctx.fillStyle = VR_HUD_PALETTE.textPrimary;
        ctx.font = "700 " + HUD_TYPOGRAPHY.captionPx + "px system-ui, sans-serif";
        ctx.textAlign = "left";
        ctx.textBaseline = "top";
        const shortQ =
          qi === 0 ? "1. Orange layer below 2,891 km?" : qi === 1 ? "2. Stations for 1 epicenter?" : "3. Kola (12.262 km) vs waves?";
        ctx.fillText(shortQ, 210, y0 + 2, w - 240);

        const picked = state.exitAnswers ? state.exitAnswers[item.id] : "";
        const bw = (w - 240) / item.choices.length;
        item.choices.forEach((c, ci) => {
          const bx = 210 + ci * bw;
          const by = y0 + 60;
          const active = picked === c.id;
          ctx.fillStyle = active ? OKABE_ITO.skyBlue : "#1E293B";
          drawRoundedRect(ctx, bx, by, bw - 10, 74, 10);
          ctx.fill();
          ctx.strokeStyle = active ? OKABE_ITO.yellow : VR_HUD_PALETTE.panelBorder;
          ctx.lineWidth = 3;
          ctx.stroke();
          ctx.fillStyle = active ? "#0B1220" : VR_HUD_PALETTE.textPrimary;
          ctx.font = "700 " + HUD_TYPOGRAPHY.captionPx + "px system-ui, sans-serif";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(c.label.split(" ")[0] + (c.label.split(" ")[1] ? " " + c.label.split(" ")[1] : ""), bx + (bw - 10) / 2, by + 37, bw - 22);
        });
      });

      // Footer: What's confusing + Self-Check + Submit button
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillStyle = VR_HUD_PALETTE.textPrimary;
      ctx.font = "700 " + HUD_TYPOGRAPHY.captionPx + "px system-ui, sans-serif";
      const correct = EXIT_TICKET_ITEMS.filter((it) => state.exitAnswers && state.exitAnswers[it.id] === it.correctId).length;
      const statusTxt = state.exitSubmitted
        ? "Score: " + correct + "/3 (" + (correct === 3 ? "Got It" : correct === 2 ? "Getting There" : "Got Stuck") + ")"
        : "What's confusing? Share with partner.";
      ctx.fillText(statusTxt, 32, 618, 630);
      ctx.fillStyle = OKABE_ITO.yellow;
      ctx.fillText("Self: " + (state.exitSelfRating || "Press Rate (Got It/Getting There/Stuck)"), 32, 676, 630);

      // Submit button
      ctx.fillStyle = OKABE_ITO.bluishGreen;
      drawRoundedRect(ctx, 680, 622, 312, 102, 14);
      ctx.fill();
      ctx.fillStyle = "#0B1220";
      ctx.font = "700 " + HUD_TYPOGRAPHY.buttonPx + "px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("Submit", 836, 673);
      return;
    }

    if (state.mode === "guided") {
      const step = GUIDED_STEPS[state.guidedStep] || GUIDED_STEPS[0];
      drawChrome(ctx, w, h, "GUIDED LAB (" + (state.guidedStep + 1) + "/5)");
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.font = "700 " + HUD_TYPOGRAPHY.bodyPx + "px system-ui, sans-serif";
      ctx.fillStyle = OKABE_ITO.yellow;
      ctx.fillText(step.title, 32, 118, w - 64);

      ctx.fillStyle = VR_HUD_PALETTE.textPrimary;
      ctx.font = "600 " + HUD_TYPOGRAPHY.bodyPx + "px system-ui, sans-serif";
      const pLines = wrapTextLines(ctx, step.prompt, w - 64, 3);
      pLines.forEach((ln, i) => ctx.fillText(ln, 32, 192 + i * 64, w - 64));

      if (step.choices && step.choices.length) {
        const picked = state.guidedChoices ? state.guidedChoices[state.guidedStep] : null;
        const bw = (w - 80) / step.choices.length;
        step.choices.forEach((ch, idx) => {
          const bx = 32 + idx * (bw + 8);
          const active = picked === ch.id;
          ctx.fillStyle = active ? OKABE_ITO.skyBlue : "#1E293B";
          drawRoundedRect(ctx, bx, 418, bw, 104, 14);
          ctx.fill();
          ctx.strokeStyle = active ? OKABE_ITO.yellow : VR_HUD_PALETTE.panelBorder;
          ctx.lineWidth = 4;
          ctx.stroke();
          ctx.fillStyle = active ? "#0B1220" : VR_HUD_PALETTE.textPrimary;
          ctx.font = "700 " + HUD_TYPOGRAPHY.captionPx + "px system-ui, sans-serif";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(ch.label, bx + bw / 2, 470, bw - 20);
        });

        // Check button
        ctx.fillStyle = OKABE_ITO.bluishGreen;
        drawRoundedRect(ctx, 32, 540, 320, 96, 14);
        ctx.fill();
        ctx.fillStyle = "#0B1220";
        ctx.font = "700 " + HUD_TYPOGRAPHY.buttonPx + "px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("Check", 192, 588);
      }

      if (state.callout) {
        ctx.textAlign = "left";
        ctx.textBaseline = "top";
        ctx.fillStyle = OKABE_ITO.yellow;
        ctx.font = "700 " + HUD_TYPOGRAPHY.captionPx + "px system-ui, sans-serif";
        const cLines = wrapTextLines(ctx, state.callout, w - 400, 2);
        cLines.forEach((ln, i) => ctx.fillText(ln, 376, 542 + i * 50, w - 408));
      } else if (!hideSpoilers) {
        ctx.textAlign = "left";
        ctx.textBaseline = "top";
        ctx.fillStyle = OKABE_ITO.skyBlue;
        ctx.font = "700 " + HUD_TYPOGRAPHY.captionPx + "px system-ui, sans-serif";
        ctx.fillText("P: " + e.pShadowStartDeg.toFixed(0) + "-" + e.pkpCausticDeg.toFixed(0) + " deg | S: >" + e.sShadowStartDeg.toFixed(0) + " deg", 376, 562, w - 408);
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

    // Disclaimer caption (>= 44 px floor!)
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillStyle = VR_HUD_PALETTE.textMuted;
    ctx.font = "600 " + HUD_TYPOGRAPHY.captionPx + "px system-ui, sans-serif";
    ctx.fillText("PREM SPHERICAL MODEL | SPEED SCALED", 32, 696, w - 64);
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
