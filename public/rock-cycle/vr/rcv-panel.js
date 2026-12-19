// Console and board CanvasTexture painters with split dirty flags.

import {
  TITLE_PX, BODY_PX, BUTTON_PX, GUTTER_PX, CONSOLE_W, CONSOLE_H, BOARD_W, BOARD_H,
  WEB_W, WEB_H, wrapText, consoleButtons,
} from "./rcv-layout.js";
import {
  lookupField, diagramPoint, geothermCurve, solidusCurve, liquidusCurve, fieldColor, fieldHatch, FIELD,
  FIELD_LABELS, T_MIN_C, T_MAX_C, DEPTH_MAX_KM, DIAGRAM_LABEL, pressureGPa,
} from "../rc-pt-diagram.js";
import { NODES, CLASSIC_CIRCLE, describeState, shortcutEdges } from "../rc-model.js";
import { STRINGS } from "../rc-strings.js";
import { INDIANA_FIELD_CARD } from "../rc-rocks.js";

function roundRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

export function paintConsole(ctx, state, page, hoverId) {
  const layout = consoleButtons(page);
  ctx.clearRect(0, 0, CONSOLE_W, CONSOLE_H);
  ctx.fillStyle = "rgba(17,24,39,0.94)";
  ctx.fillRect(0, 0, CONSOLE_W, CONSOLE_H);
  roundRect(ctx, 4, 4, CONSOLE_W - 8, CONSOLE_H - 8, 24);
  ctx.strokeStyle = "#94A3B8";
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.fillStyle = "#E6B84C";
  ctx.fillRect(0, 0, CONSOLE_W, 6);

  const measure = (s) => ctx.measureText(s).width;
  for (const it of layout.items) {
    const r = it.rect;
    if (it.kind === "title") {
      ctx.fillStyle = "#F8FAFC";
      ctx.font = "bold " + TITLE_PX + "px system-ui, sans-serif";
      ctx.fillText(it.label, r.x, r.y + TITLE_PX);
      continue;
    }
    const hover = hoverId === it.id;
    const selected = !!(it.on
      || (it.id === "comp:" + state.composition)
      || (it.id === "cool:" + state.cooling)
      || (it.id === "sed:" + state.sedimentId)
      || (it.id === "water" && state.water)
      || (it.id === "gas" && state.gas)
      || (it.id === "page:" + (state.vrPage || "")));
    ctx.fillStyle = selected ? "#E6B84C" : hover ? "#164E63" : "#1F2937";
    roundRect(ctx, r.x, r.y, r.w, r.h, 24);
    ctx.fill();
    ctx.strokeStyle = hover ? "#56B4E9" : "#94A3B8";
    ctx.lineWidth = hover ? 5 : 4;
    ctx.stroke();
    ctx.fillStyle = selected ? "#111827" : "#F8FAFC";
    ctx.font = "600 " + BODY_PX + "px system-ui, sans-serif";
    if (it.kind === "slider") {
      const v = it.id === "temp" ? (state.tempC - 20) / (1300 - 20) : state.depthKm / 40;
      ctx.fillStyle = selected ? "#111827" : "#F8FAFC";
      const label = it.id === "temp" ? ("Temp " + Math.round(state.tempC) + " C") : ("Depth " + state.depthKm.toFixed(1) + " km");
      ctx.fillText(label, r.x + 20, r.y + 50);
      ctx.fillStyle = "#334155";
      ctx.fillRect(r.x + 16, r.y + r.h - 34, r.w - 32, 18);
      ctx.fillStyle = "#56B4E9";
      ctx.fillRect(r.x + 16, r.y + r.h - 34, (r.w - 32) * v, 18);
    } else {
      const lines = wrapText(measure, it.label, r.w - 24);
      const line = lines[0] || it.label;
      ctx.fillText(line, r.x + 16, r.y + 72);
    }
  }
  return layout;
}

export function paintPTBoard(ctx, state) {
  const w = BOARD_W;
  const h = BOARD_H;
  const d = describeState(state);
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = "rgba(17,24,39,0.94)";
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = "#E6B84C";
  ctx.fillRect(0, 0, w, 6);
  ctx.fillStyle = "#F8FAFC";
  ctx.font = "bold " + TITLE_PX + "px system-ui, sans-serif";
  ctx.fillText("P-T Board", GUTTER_PX, 80);
  ctx.font = "600 " + BODY_PX + "px system-ui, sans-serif";
  ctx.fillText(DIAGRAM_LABEL, GUTTER_PX, 140);
  ctx.fillText((d.rockName || d.node) + "  " + d.field, GUTTER_PX, 200);
  ctx.fillText(d.pressureGPa.toFixed(3) + " GPa  " + d.pressureKbar.toFixed(2) + " kbar", GUTTER_PX, 260);
  ctx.fillText(d.crystalSizeMm.toFixed(2) + " mm  " + d.texture, GUTTER_PX, 320);
  ctx.fillText(STRINGS.coolingSplit, GUTTER_PX, 380);
  ctx.fillText(STRINGS.compositionSplit, GUTTER_PX, 440);
  if (d.note) ctx.fillText(d.note, GUTTER_PX, 500);
  if (state.rockId === "limestone" || state.rockId === "marble") {
    ctx.fillText("Indiana limestone and marble", GUTTER_PX, 560);
  }

  const pad = { left: 80, right: 130, top: 600, bottom: 110 };
  const labelAt = {};
  for (let z = 0; z < DEPTH_MAX_KM; z += 2) {
    for (let t = T_MIN_C; t < T_MAX_C; t += 40) {
      const field = lookupField({ tempC: t + 1, depthKm: z + 0.2, composition: state.composition, water: state.water });
      const a = diagramPoint(t, z, w, h, pad);
      const b = diagramPoint(t + 40, z + 2, w, h, pad);
      ctx.globalAlpha = 0.4;
      ctx.fillStyle = fieldColor(field);
      ctx.fillRect(a.x, a.y, Math.max(1, b.x - a.x), Math.max(1, b.y - a.y));
      ctx.globalAlpha = 1;
      if (!labelAt[field]) labelAt[field] = { x: a.x, y: a.y };
    }
  }
  function curve(pts, color, width) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    pts.forEach((p, i) => {
      const q = diagramPoint(p.tempC, p.depthKm, w, h, pad);
      if (i === 0) ctx.moveTo(q.x, q.y); else ctx.lineTo(q.x, q.y);
    });
    ctx.stroke();
  }
  curve(geothermCurve(40), "#F0E442", 4);
  curve(solidusCurve(state.composition, state.water, 40), "#E69F00", 6);
  curve(liquidusCurve(state.composition, state.water, 40), "#0072B2", 4);
  const m = diagramPoint(state.tempC, state.depthKm, w, h, pad);
  ctx.fillStyle = "#F8FAFC";
  ctx.beginPath();
  ctx.arc(m.x, m.y, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.font = "600 28px system-ui, sans-serif";
  Object.keys(FIELD_LABELS).forEach((field) => {
    const p = labelAt[field];
    if (p) ctx.fillText(FIELD_LABELS[field], p.x + 4, p.y + 24);
  });
  ctx.font = "600 " + BODY_PX + "px system-ui, sans-serif";
  ctx.fillStyle = "#F8FAFC";
  [0, 10, 20, 30, 40].forEach((z) => {
    const p = diagramPoint(T_MIN_C, z, w, h, pad);
    ctx.fillText(String(z), 8, p.y + 16);
    ctx.fillText(pressureGPa(z).toFixed(2), w - pad.right + 8, p.y + 16);
  });
  const plotBottom = diagramPoint(T_MIN_C, 40, w, h, pad).y;
  ctx.fillStyle = "#E69F00";
  ctx.fillText("Melting begins", pad.left, plotBottom + 62);
  ctx.fillStyle = "#0072B2";
  ctx.fillText("Liquidus", pad.left + 420, plotBottom + 62);
  ctx.fillStyle = "#F0E442";
  ctx.fillText("Geotherm", pad.left + 700, plotBottom + 62);
  if (d.field === FIELD.NOT_TYPICAL) ctx.fillText(STRINGS.notTypical, GUTTER_PX, h - 20);
}

export function paintWebBoard(ctx, state) {
  ctx.clearRect(0, 0, WEB_W, WEB_H);
  ctx.fillStyle = "rgba(17,24,39,0.94)";
  ctx.fillRect(0, 0, WEB_W, WEB_H);
  ctx.fillStyle = "#E6B84C";
  ctx.fillRect(0, 0, WEB_W, 10);
  ctx.fillStyle = "#F8FAFC";
  ctx.font = "bold " + TITLE_PX + "px system-ui, sans-serif";
  ctx.fillText("History Web", GUTTER_PX, 90);
  const pos = {};
  NODES.forEach((n, i) => {
    if (i < 3) pos[n] = { x: 180 + i * 330, y: 280 };
    else pos[n] = { x: 300 + (i - 3) * 424, y: 560 };
  });
  function edge(e, color) {
    const a = pos[e.fromNode];
    const b = pos[e.toNode];
    if (!a || !b) return;
    ctx.strokeStyle = color;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  if (state.classicCircle) CLASSIC_CIRCLE.forEach((e) => edge(e, "#475569"));
  (state.edges || []).forEach((e) => edge(e, "#56B4E9"));
  ctx.font = "600 " + BODY_PX + "px system-ui, sans-serif";
  NODES.forEach((n) => {
    const p = pos[n];
    ctx.fillStyle = n === state.node ? "#E6B84C" : "#F8FAFC";
    ctx.beginPath();
    ctx.arc(p.x, p.y, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#F8FAFC";
    ctx.textAlign = "center";
    ctx.fillText(n, p.x, p.y - 28);
    ctx.textAlign = "left";
  });
}

export function makeCanvas(w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

export function configureTexture(THREE, tex) {
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

export { CONSOLE_W, CONSOLE_H, BOARD_W, BOARD_H, WEB_W, WEB_H, BUTTON_PX, GUTTER_PX };
