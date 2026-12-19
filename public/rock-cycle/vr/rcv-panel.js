// Console and board CanvasTexture painters with split dirty flags.

import {
  TITLE_PX, BODY_PX, BUTTON_PX, GUTTER_PX, CONSOLE_W, CONSOLE_H, BOARD_W, BOARD_H,
  WEB_W, WEB_H, wrapText, consoleButtons,
} from "./rcv-layout.js";
import {
  lookupField, diagramPoint, diagramInverse, geothermCurve, solidusCurve, liquidusCurve, fieldColor, fieldHatch, FIELD,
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
      let fontPx = BODY_PX;
      ctx.font = "600 " + fontPx + "px system-ui, sans-serif";
      let lines = wrapText(measure, it.label, r.w - 24);
      while (lines.length > 2 && fontPx > 44) {
        fontPx -= 2;
        ctx.font = "600 " + fontPx + "px system-ui, sans-serif";
        lines = wrapText(measure, it.label, r.w - 24);
      }
      const shown = [];
      for (let i = 0; i < lines.length && i < 2; i++) shown.push(lines[i]);
      ctx.textAlign = "center";
      const mid = r.y + r.h / 2;
      if (shown.length === 1) ctx.fillText(shown[0], r.x + r.w / 2, mid + fontPx * 0.35);
      else {
        ctx.fillText(shown[0], r.x + r.w / 2, mid - 4);
        ctx.fillText(shown[1], r.x + r.w / 2, mid + fontPx);
      }
      ctx.textAlign = "left";
    }
  }
  if (page === "lab" && lab) {
    ctx.fillStyle = "#F8FAFC";
    ctx.font = "bold 44px system-ui, sans-serif";
    const d = describeState(state);
    const st = breakCircleStatus(state);
    const lines = [
      "Step " + ((lab.labStep || 0) + 1) + ": " + (lab.labStep === 0 ? STRINGS.predictPrompt : lab.labStep === 1 ? STRINGS.raceStep1 : lab.labStep === 2 ? STRINGS.indianaStep : lab.labStep === 3 ? STRINGS.breakMeta : STRINGS.exitTicket),
      "Granite " + (lab.seen.granite ? "Made" : "Not yet"),
      "Obsidian " + (lab.seen.obsidian ? "Made" : "Not yet"),
      "Gabbro " + (lab.seen.gabbro ? "Made" : "Not yet"),
      "Limestone " + (lab.seen.limestone ? "Made" : "Not yet") + "  Marble " + (lab.seen.marble ? "Made" : "Not yet"),
      "Shortcuts " + st.shortcutCount + (st.ok ? "  both paths done" : "  keep going"),
      labStepReady(lab, state) ? "Ready for next step" : "Finish this step first",
      lab.feedback || d.note || "",
    ];
    const wrapped = [];
    lines.forEach((line) => {
      const parts = wrapText(measure, line, 900);
      for (let i = 0; i < parts.length; i++) wrapped.push(parts[i]);
    });
    let statusY = lab.labStep === 4 ? 1868 : 1688;
    wrapped.forEach((line) => {
      ctx.fillText(line, 32, statusY);
      statusY += 48;
    });
    if (lab.labStep === 4) {
      drawExitThumbs(ctx, 24, 1596);
    }
  }
  return layout;
}

function drawExitThumbs(ctx, x, y) {
  function specimen(kind, ox) {
    if (kind === "obsidian") {
      ctx.fillStyle = "#111827";
      ctx.fillRect(ox, y, 84, 84);
      ctx.fillStyle = "rgba(226,232,240,0.35)";
      ctx.beginPath();
      ctx.moveTo(ox + 18, y + 50);
      ctx.quadraticCurveTo(ox + 40, y + 10, ox + 68, y + 42);
      ctx.quadraticCurveTo(ox + 50, y + 74, ox + 18, y + 50);
      ctx.fill();
    } else {
      ctx.fillStyle = kind === "gabbro" ? "#1f2937" : "#e7d3c4";
      ctx.fillRect(ox, y, 84, 84);
      const colors = kind === "gabbro" ? ["#334155", "#64748b", "#1e293b", "#94a3b8"] : ["#f8fafc", "#e6b84c", "#cbd5e1", "#334155"];
      for (let i = 0; i < 18; i++) {
        ctx.fillStyle = colors[i % colors.length];
        ctx.fillRect(ox + 6 + (i * 17) % 68, y + 8 + (i * 13) % 64, 12, 10);
      }
    }
  }
  specimen("obsidian", x);
  specimen("granite", x + 210);
  specimen("gabbro", x + 420);
  const wx = x + 620;
  ctx.fillStyle = "#0b1220";
  ctx.fillRect(wx, y, 300, 150);
  const nodes = [["Magma", 150, 28], ["Igneous", 250, 58], ["Sediment", 220, 112], ["Sedimentary", 80, 112], ["Metamorphic", 48, 58]];
  ctx.strokeStyle = "#94A3B8";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(wx + 150, y + 28); ctx.lineTo(wx + 250, y + 58); ctx.lineTo(wx + 220, y + 112); ctx.lineTo(wx + 80, y + 112); ctx.lineTo(wx + 48, y + 58); ctx.closePath();
  ctx.stroke();
  ctx.strokeStyle = "#56B4E9";
  ctx.setLineDash([8, 6]);
  ctx.beginPath();
  ctx.moveTo(wx + 48, y + 58); ctx.quadraticCurveTo(wx + 150, y + 86, wx + 220, y + 112); ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = "#E2E8F0";
  ctx.font = "bold 42px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("Obsidian", x + 42, y + 132);
  ctx.fillText("Granite", x + 252, y + 132);
  ctx.fillText("Gabbro", x + 462, y + 132);
  ctx.font = "bold 34px system-ui, sans-serif";
  nodes.forEach(([name, nx, ny]) => ctx.fillText(name, wx + nx, y + ny - 8));
  ctx.textAlign = "left";
}

export function paintIndianaCard(ctx) {
  const w = 1024;
  const h = 512;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = "rgba(17,24,39,0.94)";
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = "#E6B84C";
  ctx.fillRect(0, 0, w, 8);
  ctx.fillStyle = "#F8FAFC";
  ctx.font = "bold 40px system-ui, sans-serif";
  ctx.fillText("Indiana Field Card", 36, 60);
  const lines = wrapText((s) => ctx.measureText(s).width, INDIANA_FIELD_CARD, w - 72);
  lines.forEach((line, i) => ctx.fillText(line, 36, 116 + i * 46));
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

const PT_PAD = { left: 460, right: 168, top: 176, bottom: 140 };

function fieldAtPixel(state, x, y, w, h, pad) {
  const p = diagramInverse(x, y, w, h, pad);
  return lookupField({ tempC: p.tempC, depthKm: p.depthKm, composition: state.composition, water: state.water });
}

function rectsOverlap(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function ownFieldShare(state, rect, field, w, h, pad) {
  let hit = 0;
  let total = 0;
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 5; col++) {
      const x = rect.x + ((col + 0.5) / 5) * rect.w;
      const y = rect.y + ((row + 0.5) / 3) * rect.h;
      total += 1;
      if (fieldAtPixel(state, x, y, w, h, pad) === field) hit += 1;
    }
  }
  return total ? hit / total : 0;
}

function labelLines(field) {
  if (field === FIELD.NOT_TYPICAL) return ["NOT", "TYPICAL"];
  if (field === FIELD.PARTIAL) return ["PARTIAL", "MELT"];
  return [FIELD_LABELS[field] || field];
}

function plateSize(lines, measure) {
  let tw = 0;
  for (const line of lines) tw = Math.max(tw, measure(line));
  return { w: tw + 10, h: lines.length > 1 ? 84 : 46, tw };
}

function searchInterior(state, info, size, measure, marker, plot, placed, field, w, h, pad) {
  let cx = info.sumX / info.count;
  let cy = info.sumY / info.count;
  let target = { x: cx, y: cy };
  let bestDist = Infinity;
  for (const s of info.samples) {
    const dist = Math.hypot(s.x - cx, s.y - cy);
    if (dist < bestDist && fieldAtPixel(state, s.x, s.y, w, h, pad) === field) {
      bestDist = dist;
      target = { x: s.x, y: s.y };
    }
  }
  let best = null;
  for (let y = info.minY; y <= info.maxY; y += 16) {
    for (let x = info.minX; x <= info.maxX; x += 18) {
      const rect = { x: x - size.w / 2, y: y - size.h / 2, w: size.w, h: size.h };
      if (rect.x < plot.left + 4 || rect.y < plot.top + 4 || rect.x + rect.w > plot.right - 4 || rect.y + rect.h > plot.bottom - 4) continue;
      if (marker.x >= rect.x - 8 && marker.x <= rect.x + rect.w + 8 && marker.y >= rect.y - 8 && marker.y <= rect.y + rect.h + 8) continue;
      if (placed.some((p) => rectsOverlap(rect, p))) continue;
      const share = ownFieldShare(state, rect, field, w, h, pad);
      if (!best || share > best.share) best = { rect, share };
    }
  }
  return { best, target };
}

export function placeFieldLabels(state, measure, w = BOARD_W, h = BOARD_H, pad = PT_PAD) {
  const fields = {};
  for (let z = 0; z <= DEPTH_MAX_KM; z += 1) {
    for (let t = T_MIN_C; t <= T_MAX_C; t += 16) {
      const field = lookupField({ tempC: t, depthKm: z, composition: state.composition, water: state.water });
      const p = diagramPoint(t, z, w, h, pad);
      if (!fields[field]) fields[field] = { sumX: 0, sumY: 0, count: 0, minX: p.x, maxX: p.x, minY: p.y, maxY: p.y, samples: [] };
      const f = fields[field];
      f.sumX += p.x;
      f.sumY += p.y;
      f.count += 1;
      f.minX = Math.min(f.minX, p.x);
      f.maxX = Math.max(f.maxX, p.x);
      f.minY = Math.min(f.minY, p.y);
      f.maxY = Math.max(f.maxY, p.y);
      f.samples.push(p);
    }
  }
  const marker = diagramPoint(state.tempC, state.depthKm, w, h, pad);
  const plot = { left: pad.left, right: w - pad.right, top: pad.top, bottom: h - pad.bottom };
  const order = Object.keys(fields).sort((a, b) => fields[b].count - fields[a].count);
  const placed = [];
  const labels = [];
  for (const field of order) {
    const info = fields[field];
    const lineOptions = [labelLines(field)];
    if (lineOptions[0].length > 1) lineOptions.push([FIELD_LABELS[field] || field]);
    let chosen = null;
    let target = null;
    for (const lines of lineOptions) {
      const size = plateSize(lines, measure);
      const found = searchInterior(state, fields[field], size, measure, marker, plot, placed, field, w, h, pad);
      if (!target) target = found.target;
      if (found.best && found.best.share >= 0.75 && (!chosen || found.best.share > chosen.best.share)) {
        chosen = { lines, size, best: found.best, target: found.target };
      }
    }
    if (chosen) {
      placed.push(chosen.best.rect);
      labels.push({ field, text: chosen.lines.join(" "), lines: chosen.lines, plate: chosen.best.rect, share: chosen.best.share, leader: false, target: chosen.target });
      continue;
    }
    const leaderLines = [FIELD_LABELS[field] || field];
    const size = plateSize(leaderLines, measure);
    const spots = [];
    for (let y = 28; y <= plot.top - size.h / 2 - 2; y += 48) {
      for (let x = 400 + size.w / 2; x <= w - 12 - size.w / 2; x += 16) spots.push({ x, y });
    }
    let leader = null;
    for (const c of spots) {
      const rect = { x: c.x - size.w / 2, y: c.y - size.h / 2, w: size.w, h: size.h };
      if (rect.x < 396 || rect.y < 4 || rect.x + rect.w > w - 8 || rect.y + rect.h > plot.top - 2) continue;
      if (placed.some((p) => rectsOverlap(rect, p))) continue;
      leader = { rect, cx: c.x, cy: c.y };
      break;
    }
    if (!leader) {
      const rect = { x: 400, y: 8 + labels.filter((item) => item.leader).length * 50, w: size.w, h: size.h };
      if (rect.y + rect.h <= plot.top - 2 && !placed.some((p) => rectsOverlap(rect, p))) leader = { rect };
    }
    if (!leader) continue;
    placed.push(leader.rect);
    labels.push({
      field,
      text: leaderLines.join(" "),
      lines: leaderLines,
      plate: leader.rect,
      share: ownFieldShare(state, leader.rect, field, w, h, pad),
      leader: true,
      target,
    });
  }
  return labels;
}

export function computeFieldCentroids(state, w = BOARD_W, h = BOARD_H, pad = PT_PAD) {
  const labels = placeFieldLabels(state, (s) => s.length * 24, w, h, pad);
  const out = {};
  for (const item of labels) out[item.field] = { x: item.target.x, y: item.target.y, count: 1 };
  return out;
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
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, 392, h);
  ctx.clip();
  ctx.font = "600 44px system-ui, sans-serif";
  const leftMeasure = (s) => ctx.measureText(s).width;
  const leftLines = [];
  const rawLeft = [
    DIAGRAM_LABEL,
    (d.rockName || d.node) + "  " + d.field,
    d.pressureGPa.toFixed(3) + " GPa   " + d.pressureKbar.toFixed(2) + "\u00a0kbar",
    d.crystalSizeMm.toFixed(2) + " mm  " + (d.textureRock || d.texture),
    STRINGS.coolingSplit,
    STRINGS.compositionSplit,
  ];
  for (const line of rawLeft) {
    const wrapped = wrapText(leftMeasure, line, 360);
    for (let i = 0; i < wrapped.length; i++) leftLines.push(wrapped[i]);
  }
  leftLines.forEach((line, i) => ctx.fillText(line, 24, 124 + i * 46));
  let leftY = 124 + leftLines.length * 46;
  if (d.note) {
    const noteLines = wrapText(leftMeasure, d.note, 360);
    for (let i = 0; i < noteLines.length && i < 2; i++) {
      ctx.fillText(noteLines[i], 24, leftY);
      leftY += 48;
    }
  }
  ctx.restore();

  const pad = PT_PAD;
  const labels = placeFieldLabels(state, (s) => Math.max(ctx.measureText(s).width, s.length * 28), w, h, pad);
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
  ctx.font = "bold 44px system-ui, sans-serif";
  const plotLeft = pad.left;
  const plotRight = w - pad.right;
  const plotTop = pad.top;
  const plotBottom = diagramPoint(T_MIN_C, DEPTH_MAX_KM, w, h, pad).y;
  labels.forEach((item) => {
    const rect = item.plate;
    if (item.leader) {
      ctx.strokeStyle = "#E2E8F0";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(rect.x + rect.w / 2, rect.y + rect.h / 2);
      ctx.lineTo(item.target.x, item.target.y);
      ctx.stroke();
      ctx.fillStyle = "#F8FAFC";
      ctx.beginPath();
      ctx.arc(item.target.x, item.target.y, 5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = "rgba(11,16,32,0.82)";
    ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
    ctx.fillStyle = "#F8FAFC";
    const lines = item.lines || [item.text];
    lines.forEach((line, i) => ctx.fillText(line, rect.x + 5, rect.y + 34 + i * 38));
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
  ctx.font = "600 28px system-ui, sans-serif";
  ctx.fillStyle = "#E69F00";
  ctx.fillText("Melting begins", pad.left, plotBottom + 62);
  ctx.fillStyle = "#0072B2";
  ctx.fillText("Liquidus", pad.left + 290, plotBottom + 62);
  ctx.fillStyle = "#F0E442";
  ctx.fillText("Geotherm", pad.left + 490, plotBottom + 62);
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
      ctx.font = "bold 44px system-ui, sans-serif";
      const tw = ctx.measureText(e.process).width;
      ctx.fillStyle = "rgba(11,16,32,0.82)";
      ctx.fillRect(mx - tw / 2 - 8, my - 52, tw + 16, 50);
      ctx.fillStyle = "#E2E8F0";
      ctx.fillText(e.process, mx - tw / 2, my - 14);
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
    ctx.fillText(n, p.x, n === "Magma" ? p.y - 42 : p.y + 48);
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
