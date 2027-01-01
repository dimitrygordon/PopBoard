// Pure world-space HUD layout specifications for Mechanics Playground VR (#39).
// Generous canvas dimensions and 2048 px wide telemetry board prevent button clipping or text overlap.

import { MIN_FONT_PX, MIN_BUTTON_PX } from "../../shared/vr-kit/index.js";

export const MPV_CONSOLE_SPEC = Object.freeze({
  title: "MECHANICS CONSOLE",
  width: 1024,
  height: 1080,
  worldWidth: 0.78,
  padding: 40,
  gap: 16,
  fontPx: 62,
  titleFontPx: 70,
  buttonHeight: MIN_BUTTON_PX,
  columns: 2,
  pose: { x: 1.16, yOffset: -0.02, z: -0.92, yaw: -0.30 }
});

export const MPV_TELEMETRY_SPEC = Object.freeze({
  title: "DYNAMICS & ENERGY TELEMETRY",
  // 1152 px on 1.06 m keeps 56 px rows at 62 px effective (kit reference 1204.7 px/m).
  // 1024 px would clip the 64 px title, which is about 1054 px wide.
  width: 1152,
  height: 1200,
  worldWidth: 1.06,
  padding: 44,
  gap: 18,
  fontPx: MIN_FONT_PX,
  titleFontPx: 64,
  buttonHeight: MIN_BUTTON_PX,
  columns: 1,
  pose: { x: -1.20, yOffset: 0.06, z: -0.96, yaw: 0.28 }
});

export function buildConsoleButtons(state = {}) {
  const paused = state.paused !== false;
  const presetLabel = state.presetShort || "Friction 35 deg";
  const gravLabel = state.gravityLabel || "Earth 9.81";
  const matLabel = state.materialLabel || "Ice";
  const dragOn = !!state.airDrag;
  const vecOn = state.showVectors !== false;
  const viewLabel = state.viewMode === "depth" ? "View: 30d" : "View: Front";
  const postureLabel = state.posture === "standing" ? "Stand" : "Seated";

  return [
    { id: "playPause", label: paused ? "Play" : "Pause", active: !paused, accent: "#56B4E9" },
    { id: "reset",     label: "Reset Bench" },
    { id: "preset",    label: presetLabel, accent: "#E6B84C" },
    { id: "gravity",   label: gravLabel },
    { id: "spawnBox",  label: "+ Box" },
    { id: "spawnBall", label: "+ Ball" },
    { id: "material",  label: "Mat: " + matLabel },
    { id: "airDrag",   label: dragOn ? "Drag: ON" : "Drag: OFF", active: dragOn },
    { id: "vectors",   label: vecOn ? "Vectors: ON" : "Vectors: OFF", active: vecOn },
    { id: "view",      label: viewLabel },
    { id: "posture",   label: postureLabel },
    { id: "recenter",  label: "Recenter" }
  ];
}

export function buildTelemetryReadouts(snap, meta = {}) {
  const bodies = (snap && snap.bodies) || [];
  const sel = bodies.find((b) => b.id === snap.selectedId) || bodies.find((b) => !b.isStatic) || null;
  const speed = sel ? Math.hypot(sel.vx || 0, sel.vy || 0) : 0;
  const energy = (snap && snap.energy) || { kinetic: 0, gravitational: 0, spring: 0, thermal: 0 };
  const totalE = energy.kinetic + energy.gravitational + energy.spring;
  const presetName = meta.presetLabel || "Friction Race (35 deg)";
  const dragText = meta.airDrag ? "Linear drag on" : "Drag OFF";

  let benchNote = "F = m a | tau = I alpha | a_30d = 4.90 m/s^2";
  if (meta.presetId === "friction") {
    benchNote = "35 deg (rolling friction on): Ice 4.49 | Wood 0.24 | Rubber 0";
  } else if (meta.presetId === "pulley") {
    benchNote = "Atwood 3v1: a = 4.90 m/s^2 | T = 14.71 N";
  } else if (meta.presetId === "lever-catapult") {
    benchNote = "Lever tau = F d | Catapult h0 = 0.8 m, R = 15.45 m";
  }

  const formatBodyName = (b) => {
    const matRaw = String(b.material || "").trim();
    const mat = matRaw ? matRaw[0].toUpperCase() + matRaw.slice(1) : "";
    const idLow = String(b.id || "").toLowerCase();
    const shape = idLow.includes("ball") || idLow.includes("sphere") || b.shape === "circle" ? "ball" : idLow.includes("block") || idLow.includes("box") || b.shape === "box" ? "block" : "body";
    return mat ? mat + " " + shape : shape[0].toUpperCase() + shape.slice(1);
  };
  const omegaVal = sel ? (Math.abs(sel.omega || 0) < 0.005 ? 0 : (sel.omega || 0)) : 0;

  return [
    { id: "preset",     label: "Preset",   value: presetName + " | " + dragText },
    { id: "selected",   label: "Body",     value: sel ? (formatBodyName(sel) + ", m = " + sel.mass.toFixed(2) + " kg, I = " + sel.inertia.toFixed(3) + " kg m²") : "None" },
    { id: "kinematics", label: "Motion",   value: sel ? ("v = " + speed.toFixed(2) + " m/s | w = " + omegaVal.toFixed(2) + " rad/s | g = " + (snap.gravity || 0).toFixed(2)) : ("g = " + (snap ? snap.gravity.toFixed(2) : "9.81") + " m/s²") },
    { id: "energy",     label: "Energy",   value: "KE " + energy.kinetic.toFixed(1) + " J | PE " + energy.gravitational.toFixed(1) + " J | E " + totalE.toFixed(1) + " J" },
    { id: "bench",      label: "Lab Ref",  value: benchNote },
    { id: "counts",     label: "Limits",   value: "Bodies " + bodies.length + "/48 | Joints " + ((snap && snap.joints && snap.joints.length) || 0) + "/40" },
    { id: "disclaimer", label: "Notice",   value: "Flat 2D physics shown in 3D" }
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

export function fitReadoutsToBoard(rows, spec = MPV_TELEMETRY_SPEC) {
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

export function validatePanelSpec(spec, buttonCount, readoutCount = 0) {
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
