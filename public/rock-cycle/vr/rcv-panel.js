// Console and board CanvasTexture painters with split dirty flags.

import {
  TITLE_PX, BODY_PX, BUTTON_PX, GUTTER_PX, CONSOLE_W, CONSOLE_H, BOARD_W, BOARD_H,
  WEB_W, WEB_H, wrapText, consoleButtons,
} from "./rcv-layout.js";
import {
  lookupField, diagramPoint, geothermCurve, solidusCurve, liquidusCurve, fieldColor, fieldHatch, FIELD,
  FIELD_LABELS, T_MIN_C, T_MAX_C, DEPTH_MAX_KM, DIAGRAM_LABEL, pressureGPa,
} from "../rc-pt-diagram.js";
import { NODES, CLASSIC_CIRCLE, describeState, shortcutEdges, breakCircleStatus, labStepReady } from "../rc-model.js";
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

export function paintConsole(ctx, state, page, hoverId, lab) {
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
  if (page === "lab" && lab) {
    ctx.fillStyle = "#F8FAFC";
    ctx.font = "600 36px system-ui, sans-serif";
    const d = describeState(state);
    const st = breakCircleStatus(state);
    const lines = [
      "Step " + ((lab.labStep || 0) + 1) + ": " + (lab.labStep === 0 ? STRINGS.predictPrompt : lab.labStep === 1 ? STRINGS.raceStep1 : lab.labStep === 2 ? STRINGS.indianaStep : lab.labStep === 3 ? STRINGS.breakMeta : STRINGS.exitTicket),
      "Granite " + (lab.seen.granite ? "Made" : "Not yet") + "  Obsidian " + (lab.seen.obsidian ? "Made" : "Not yet") + "  Gabbro " + (lab.seen.gabbro ? "Made" : "Not yet"),
      "Limestone " + (lab.seen.limestone ? "Made" : "Not yet") + "  Marble " + (lab.seen.marble ? "Made" : "Not yet"),
      "Shortcuts " + st.shortcutCount + (st.ok ? "  both paths done" : "  keep going"),
      labStepReady(lab, state) ? "Ready for next step" : "Finish this step first",
      lab.feedback || d.note || "",
    ];
    lines.forEach((line, i) => ctx.fillText(line, 32, 1680 + i * 48));
    if (lab.labStep === 4) {
      drawExitThumbs(ctx, 32, 1480);
    }
  }
  return layout;
}

function drawExitThumbs(ctx, x, y) {
  ctx.fillStyle = "#111827";
  ctx.fillRect(x, y, 84, 84);
  ctx.fillStyle = "rgba(226,232,240,0.35)";
  ctx.beginPath();
  ctx.moveTo(x + 18, y + 50);
  ctx.quadraticCurveTo(x + 40, y + 10, x + 68, y + 42);
  ctx.quadraticCurveTo(x + 50, y + 74, x + 18, y + 50);
  ctx.fill();
  ctx.fillStyle = "#e7d3c4";
  ctx.fillRect(x + 100, y, 84, 84);
  ctx.fillStyle = "#f8fafc";
  ctx.fillRect(x + 112, y + 16, 18, 14);
  ctx.fillStyle = "#e6b84c";
  ctx.fillRect(x + 136, y + 36, 18, 14);
  ctx.fillStyle = "#1f2937";
  ctx.fillRect(x + 200, y, 84, 84);
  ctx.fillStyle = "#64748b";
  ctx.fillRect(x + 214, y + 18, 18, 14);
  ctx.strokeStyle = "#56B4E9";
  ctx.setLineDash([6, 4]);
  ctx.beginPath();
  ctx.moveTo(x + 300, y + 60);
  ctx.quadraticCurveTo(x + 360, y + 20, x + 420, y + 60);
  ctx.stroke();
  ctx.setLineDash([]);
}

function hatchField(ctx, x, y, w, h, kind) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.strokeStyle = "rgba(11,16,32,0.85)";
  ctx.lineWidth = 2.5;
  if (kind === "horiz") {
    for (let j = 3; j < h; j += 8) { ctx.beginPath(); ctx.moveTo(x, y + j); ctx.lineTo(x + w, y + j); ctx.stroke(); }
  } else if (kind === "vert") {
    for (let i = 3; i < w; i += 8) { ctx.beginPath(); ctx.moveTo(x + i, y); ctx.lineTo(x + i, y + h); ctx.stroke(); }
  } else if (kind === "cross") {
    for (let i = -h; i < w + h; i += 10) {
      ctx.beginPath(); ctx.moveTo(x + i, y); ctx.lineTo(x + i + h, y + h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x + i, y + h); ctx.lineTo(x + i + h, y); ctx.stroke();
    }
  } else if (kind === "dots") {
    for (let j = 4; j < h; j += 10) {
      for (let i = 4; i < w; i += 10) {
        ctx.beginPath();
        ctx.arc(x + i, y + j, 1.4, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  } else if (kind !== "solid" && kind !== "none") {
    for (let i = -h; i < w + h; i += 10) {
      ctx.beginPath(); ctx.moveTo(x + i, y); ctx.lineTo(x + i + h, y + h); ctx.stroke();
    }
  }
  ctx.restore();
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
  ctx.fillText("P-T Board", 24, 78);
  ctx.font = "600 28px system-ui, sans-serif";
  const leftLines = [
    DIAGRAM_LABEL,
    (d.rockName || d.node) + "  " + d.field,
    d.pressureGPa.toFixed(3) + " GPa",
    d.pressureKbar.toFixed(2) + " kbar",
    d.crystalSizeMm.toFixed(2) + " mm  " + (d.textureRock || d.texture),
    STRINGS.coolingSplit,
    STRINGS.compositionSplit,
  ];
  leftLines.forEach((line, i) => ctx.fillText(line, 24, 140 + i * 52));
  if (d.note) {
    const noteLines = wrapText((s) => ctx.measureText(s).width, d.note, 340);
    for (let i = 0; i < noteLines.length && i < 3; i++) ctx.fillText(noteLines[i], 24, 520 + i * 48);
  }
  if (state.rockId === "limestone" || state.rockId === "marble" || state.sedimentId === "lime") {
    const cardLines = wrapText((s) => ctx.measureText(s).width, INDIANA_FIELD_CARD, 340);
    for (let i = 0; i < cardLines.length && i < 6; i++) ctx.fillText(cardLines[i], 24, 680 + i * 48);
  }

  const pad = { left: 460, right: 168, top: 110, bottom: 140 };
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
      hatchField(ctx, a.x, a.y, Math.max(1, b.x - a.x), Math.max(1, b.y - a.y), fieldHatch(field));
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
  const labelPos = {
    [FIELD.SURFACE]: [468, 148],
    [FIELD.DIAGENESIS]: [468, 268],
    [FIELD.CONTACT]: [860, 168],
    [FIELD.NOT_TYPICAL]: [468, 700],
    [FIELD.LOW]: [620, 500],
    [FIELD.MEDIUM]: [700, 620],
    [FIELD.HIGH]: [700, 800],
    [FIELD.PARTIAL]: [860, 430],
    [FIELD.MELT]: [1000, 900],
  };
  ctx.font = "bold 44px system-ui, sans-serif";
  Object.keys(labelPos).forEach((field) => {
    const [x, y] = labelPos[field];
    const label = FIELD_LABELS[field];
    const tw = ctx.measureText(label).width;
    ctx.fillStyle = "rgba(11,16,32,0.82)";
    ctx.fillRect(x - 6, y - 36, tw + 12, 46);
    ctx.fillStyle = "#F8FAFC";
    ctx.fillText(label, x, y);
  });
  ctx.font = "600 28px system-ui, sans-serif";
  ctx.fillStyle = "#F8FAFC";
  [0, 10, 20, 30, 40].forEach((z) => {
    const p = diagramPoint(T_MIN_C, z, w, h, pad);
    ctx.fillText(String(z), 400, p.y + 10);
    const tick = z === 0 ? "0" : z === 10 ? "0.274" : z === 20 ? "0.549" : z === 30 ? "0.823" : "1.10";
    ctx.fillText(tick, w - pad.right + 4, p.y + 10);
  });
  const p35 = diagramPoint(T_MIN_C, 35, w, h, pad);
  ctx.fillText("0.960", w - pad.right + 4, p35.y + 10);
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
  pos.Magma = { x: 512, y: 220 };
  pos.Igneous = { x: 860, y: 340 };
  pos.Sediment = { x: 760, y: 620 };
  pos.Sedimentary = { x: 280, y: 620 };
  pos.Metamorphic = { x: 180, y: 340 };
  function edge(e, color, dash) {
    const a = pos[e.fromNode];
    const b = pos[e.toNode];
    if (!a || !b) return;
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 6;
    ctx.setLineDash(dash || []);
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2 - 28;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.quadraticCurveTo(mx, my, b.x, b.y);
    ctx.stroke();
    ctx.setLineDash([]);
    const ang = Math.atan2(b.y - my, b.x - mx);
    ctx.beginPath();
    ctx.moveTo(b.x, b.y);
    ctx.lineTo(b.x - 16 * Math.cos(ang - 0.4), b.y - 16 * Math.sin(ang - 0.4));
    ctx.lineTo(b.x - 16 * Math.cos(ang + 0.4), b.y - 16 * Math.sin(ang + 0.4));
    ctx.closePath();
    ctx.fill();
    if (e.process) {
      ctx.font = "600 28px system-ui, sans-serif";
      ctx.fillText(e.process, mx - 30, my - 8);
    }
  }
  if (state.classicCircle) CLASSIC_CIRCLE.forEach((e) => edge(e, "#475569", []));
  const classic = new Set(CLASSIC_CIRCLE.map((e) => e.fromNode + "|" + e.process + "|" + e.toNode));
  (state.edges || []).forEach((e) => {
    const shortcut = !classic.has(e.fromNode + "|" + e.process + "|" + e.toNode);
    edge(e, shortcut ? "#56B4E9" : "#E6B84C", shortcut ? [10, 8] : []);
  });
  ctx.font = "600 " + BODY_PX + "px system-ui, sans-serif";
  NODES.forEach((n) => {
    const p = pos[n];
    ctx.fillStyle = n === state.node ? "#E6B84C" : "#F8FAFC";
    ctx.beginPath();
    ctx.arc(p.x, p.y, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#F8FAFC";
    ctx.textAlign = "center";
    ctx.fillText(n, p.x, p.y + 48);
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
