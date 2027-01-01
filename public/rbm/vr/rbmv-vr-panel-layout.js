// Pure world-space HUD layout specifications for RBMK Reactor Simulator VR (#40).
// Generous canvas height and 2048 px wide telemetry board prevent button clipping and text overlap.

import { MIN_FONT_PX, MIN_BUTTON_PX } from "../../shared/vr-kit/index.js";
import { RBMK_OKABE_ITO_STATUS, XENON_PIT_BENCHMARK } from "./rbmv-vr-core.js";

export const RBMV_CONSOLE_SPEC = Object.freeze({
  title: "RBMK-1000 CONSOLE",
  width: 1024,
  height: 1080,
  worldWidth: 0.78,
  padding: 40,
  gap: 16,
  fontPx: 62,
  titleFontPx: 70,
  buttonHeight: MIN_BUTTON_PX,
  columns: 2,
  pose: { x: 1.02, yOffset: -0.02, z: -0.92, yaw: -0.30 }
});

export const RBMV_TELEMETRY_SPEC = Object.freeze({
  title: "REACTIVITY & KINETICS BOARD",
  // 1120 px on 1.04 m keeps 56 px rows at 62 px effective (kit reference 1204.7 px/m).
  // 1024 px would clip the 64 px title, which is about 998 px wide plus 56 px padding each side.
  width: 1120,
  height: 1120,
  worldWidth: 1.04,
  padding: 56,
  gap: 16,
  fontPx: MIN_FONT_PX,
  titleFontPx: 64,
  buttonHeight: MIN_BUTTON_PX,
  columns: 1,
  pose: { x: -1.04, yOffset: 0.06, z: -0.98, yaw: 0.28 }
});

export function buildRbmConsoleButtons(ui = {}) {
  const pumps = Number.isFinite(ui.pumpsRunning) ? ui.pumpsRunning : 6;
  const timeScale = ui.timeScale || 1;
  const scenLabel = ui.scenarioShort || "Nominal";
  const viewLabel = ui.viewMode === "tip" ? "View: Tip" : "View: Core";
  const postureLabel = ui.posture === "standing" ? "Stand" : "Seated";
  const paused = !!ui.paused;

  return [
    { id: "rodsOut",   label: "Rods -5% Out", accent: "#56B4E9" },
    { id: "rodsIn",    label: "Rods +5% In",  accent: "#56B4E9" },
    { id: "pumps",     label: "Pumps: " + pumps + "/8" },
    { id: "tripPumps", label: "Trip 4 Pumps", accent: RBMK_OKABE_ITO_STATUS.WARNING.color },
    { id: "timeScale", label: "Time: " + timeScale + "x" },
    { id: "scenario",  label: "Mode: " + scenLabel, accent: "#E6B84C" },
    { id: "az5",       label: "AZ-5 SCRAM", active: !!ui.scram, accent: RBMK_OKABE_ITO_STATUS.SCRAM.color },
    { id: "reset",     label: "Reset Core" },
    { id: "view",      label: viewLabel },
    { id: "posture",   label: postureLabel },
    { id: "recenter",  label: "Recenter" },
    { id: "playPause", label: paused ? "Resume" : "Pause", active: !paused }
  ];
}

export function buildRbmTelemetryReadouts(tel, ui = {}) {
  const badge = tel.badge || RBMK_OKABE_ITO_STATUS.NOMINAL;
  const timeScale = ui.timeScale || 1;
  const ormTag = tel.orm >= 30 ? "SAFE" : "WARN";
  const tipLower = tel.rho.tip * 1.22;
  const z0 = (v) => (Math.abs(v) < 0.5 ? 0 : v).toFixed(0);
  const cleanDetail = String(badge.detail || "Nominal").replace(/^NOMINAL/, "Nominal");

  return [
    {
      id: "status",
      label: "Status",
      value: cleanDetail,
      color: badge.color
    },
    {
      id: "power",
      label: "Thermal",
      value: tel.powerMW.toFixed(0) + " MWth | " + tel.pressureMPa.toFixed(2) + " MPa | Void " + tel.voidPct.toFixed(1) + "%"
    },
    {
      id: "orm",
      label: "Control",
      value: "ORM " + tel.orm.toFixed(1) + " (" + ormTag + ") | Rod " + tel.rodPct.toFixed(0) + "% | Pumps " + tel.pumpsRunning + "/8"
    },
    {
      id: "xenon",
      label: "Xe-135",
      value: "Xe " + tel.xe.toFixed(3) + "x (Pit " + XENON_PIT_BENCHMARK.peakXeRounded + "x @ " + XENON_PIT_BENCHMARK.peakTimeHr + "h) | " + timeScale + "x"
    },
    {
      id: "rhoTot",
      label: "Net rho",
      value: "Low " + tel.rho.lower.toFixed(1) + " pcm | Up " + tel.rho.upper.toFixed(1) + " pcm"
    },
    {
      id: "rhoParts",
      label: "Terms",
      value: "TipL " + z0(tipLower) + " | Void " + z0(tel.rho.void) + " | Fuel " + z0(tel.rho.fuel) + " | Xe " + z0(tel.rho.xenon)
    },
    {
      id: "framing",
      label: "Safety",
      value: "STEAM EXPLOSION, NOT NUCLEAR BOMB"
    },
    {
      id: "halflife",
      label: "Timing",
      value: "600x Xe pit (6.6/9.2h sim | 6.57/9.14h reference data)"
    }
  ];
}

// The kit painter draws each readout on one line (label left, value right) and never wraps.
// On the narrower board a row that no longer fits is split: the label keeps its line and the
// value moves to the next line, and a value wider than the board wraps at " | " or spaces.
let measureCtx = null;
function textWidth(text, px, weight) {
  if (!measureCtx && typeof document !== "undefined") {
    measureCtx = document.createElement("canvas").getContext("2d");
  }
  if (!measureCtx) return String(text).length * px * 0.56;
  measureCtx.font = weight + " " + px + "px system-ui, -apple-system, Segoe UI, Roboto, sans-serif";
  return measureCtx.measureText(String(text)).width;
}

function wrapValue(value, maxW, px) {
  if (textWidth(value, px, 600) <= maxW) return [value];
  const parts = String(value).split(" | ");
  const lines = [];
  let cur = "";
  const pushWords = (chunk) => {
    for (const word of chunk.split(" ")) {
      const next = cur ? cur + " " + word : word;
      if (cur && textWidth(next, px, 600) > maxW) {
        lines.push(cur);
        cur = word;
      } else {
        cur = next;
      }
    }
  };
  for (const part of parts) {
    const next = cur ? cur + " | " + part : part;
    if (textWidth(next, px, 600) <= maxW) {
      cur = next;
    } else {
      if (cur) lines.push(cur);
      cur = "";
      pushWords(part);
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

export function fitReadoutsToBoard(rows, spec = RBMV_TELEMETRY_SPEC) {
  const innerW = spec.width - spec.padding * 2;
  const px = spec.fontPx;
  const gapPx = px * 0.6;
  const out = [];
  for (const row of rows) {
    const label = String(row.label || "");
    const value = String(row.value !== undefined ? row.value : "");
    const fits = textWidth(label, px, 600) + gapPx + textWidth(value, px, 600) <= innerW;
    if (fits) {
      out.push(row);
      continue;
    }
    if (label) out.push({ ...row, value: "" });
    for (const line of wrapValue(value, innerW, px)) {
      out.push({ id: row.id + "_cont" + out.length, label: line, value: "", color: row.color });
    }
  }
  return out;
}

export function validateRbmPanelSpec(spec, buttonCount, readoutCount = 0) {
  const titleH = spec.title ? Math.ceil(spec.titleFontPx * 1.25) + spec.gap : 0;
  const readoutH = readoutCount * (Math.ceil(spec.fontPx * 1.3) + spec.gap);
  const rows = Math.ceil(buttonCount / Math.max(1, spec.columns));
  const buttonsH = rows > 0 ? rows * spec.buttonHeight + Math.max(0, rows - 1) * spec.gap : 0;
  const totalH = spec.padding * 2 + titleH + readoutH + buttonsH;
  const innerW = spec.width - spec.padding * 2;
  const btnW = Math.floor((innerW - spec.gap * (spec.columns - 1)) / Math.max(1, spec.columns));
  return {
    fitsHeight: totalH <= spec.height,
    totalH,
    canvasH: spec.height,
    btnW,
    btnH: spec.buttonHeight,
    meetsFontFloor: spec.fontPx >= MIN_FONT_PX && spec.titleFontPx >= MIN_FONT_PX,
    meetsButtonFloor: btnW >= MIN_BUTTON_PX && spec.buttonHeight >= MIN_BUTTON_PX
  };
}
