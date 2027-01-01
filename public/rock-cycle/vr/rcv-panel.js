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
  const stepIdx = lab ? (lab.labStep || 0) : 0;
  const layout = consoleButtons(page, stepIdx);
  ctx.clearRect(0, 0, CONSOLE_W, CONSOLE_H);
  ctx.fillStyle = "rgba(19,27,38,0.94)";
  ctx.fillRect(0, 0, CONSOLE_W, CONSOLE_H);
  roundRect(ctx, 4, 4, CONSOLE_W - 8, CONSOLE_H - 8, 24);
  ctx.strokeStyle = "#33465E";
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.fillStyle = "#E6A82E";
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
    ctx.fillStyle = selected ? "#E6A82E" : hover ? "#243447" : "#1C2736";
    roundRect(ctx, r.x, r.y, r.w, r.h, 24);
    ctx.fill();
    ctx.strokeStyle = hover ? "#56B4E9" : selected ? "#F0E442" : "#33465E";
    ctx.lineWidth = hover || selected ? 5 : 3;
    ctx.stroke();
    ctx.fillStyle = selected ? "#0B1018" : "#F4EFE6";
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
  if (page === "forge") {
    ctx.fillStyle = "#B9C4D4";
    ctx.font = "600 56px system-ui, sans-serif";
    ctx.fillText("New here? Press Lab to start.", 32, 1986, 960);
  }
  if (page === "comfort") {
    let cy = 948;
    ctx.fillStyle = "#E6A82E";
    ctx.font = "bold 56px system-ui, sans-serif";
    ctx.fillText("Controls", 32, cy, 960);
    cy += 76;
    ctx.fillStyle = "#F4EFE6";
    ctx.font = "600 56px system-ui, sans-serif";
    const legend = [
      "Trigger: Select button or P-T",
      "Grip: Hold and inspect rock",
      "R-Stick: 30 deg snap turn",
      "Left X: Classic circle toggle",
      "Left Y: Seat or stand height",
    ];
    for (const line of legend) {
      ctx.fillText(line, 32, cy, 960);
      cy += 74;
    }
  }
  if (page === "lab" && lab) {
    ctx.fillStyle = "#F4EFE6";
    const d = describeState(state);
    const st = breakCircleStatus(state);
    const step = lab.labStep || 0;
    const lastBtn = layout.items[layout.items.length - 1];
    let statusY = (lastBtn ? lastBtn.rect.y + lastBtn.rect.h : 720) + 68;
    ctx.font = "bold 56px system-ui, sans-serif";
    ctx.fillStyle = "#E6A82E";
    const stepTitle = "Step " + (step + 1) + "/5: " + (step === 0 ? "Predict" : step === 1 ? "Cooling Race" : step === 2 ? "Indiana" : step === 3 ? "Break the Circle" : "Exit Ticket");
    ctx.fillText(stepTitle, 32, statusY, 960);
    statusY += 68;

    ctx.fillStyle = "#F4EFE6";
    ctx.font = "600 56px system-ui, sans-serif";
    const promptText = step === 0 ? STRINGS.predictPrompt : step === 1 ? STRINGS.raceStep1 : step === 2 ? STRINGS.indianaStep : step === 3 ? STRINGS.breakMeta : "Answer all 3 exit questions:";
    const promptLines = wrapText(measure, promptText, 960);
    const maxPrompt = step === 4 ? 1 : 3;
    for (let i = 0; i < promptLines.length && i < maxPrompt; i++) {
      ctx.fillText(promptLines[i], 32, statusY, 960);
      statusY += 64;
    }

    if (step === 4) {
      // 2SOC-P2-4: Show the 3 desktop exit questions in VR step 5 above self-rating / completion
      ctx.fillStyle = "#B9C4D4";
      ctx.font = "600 56px system-ui, sans-serif";
      const qs = [
        "1) " + STRINGS.exitFast,
        "2) " + STRINGS.exitSame,
        "3) " + STRINGS.exitPath,
      ];
      for (const q of qs) {
        const qlines = wrapText(measure, q, 960);
        for (let i = 0; i < qlines.length && i < 2; i++) {
          if (statusY <= 1340) ctx.fillText(qlines[i], 32, statusY, 960);
          statusY += 62;
        }
      }
      statusY += 12;
      const ratingMap = { got: "Got It", there: "Getting There", stuck: "Got Stuck" };
      if (lab.exitChoice) {
        // Teacher Completion Card (2SOC global + P3-7)
        ctx.fillStyle = "#E6A82E";
        ctx.font = "bold 56px system-ui, sans-serif";
        ctx.fillText("DONE 5/5 | " + (ratingMap[lab.exitChoice] || lab.exitChoice) + " | Show teacher", 32, statusY, 960);
        statusY += 68;
      } else {
        ctx.fillStyle = "#56B4E9";
        ctx.font = "600 56px system-ui, sans-serif";
        ctx.fillText("Pick Got It, Getting There, or Got Stuck.", 32, statusY, 960);
        statusY += 68;
      }
    }

    // Rock checklist at 56 px
    ctx.fillStyle = "#F4EFE6";
    ctx.font = "600 56px system-ui, sans-serif";
    const rocks = [
      ["Granite", lab.seen.granite],
      ["Obsidian", lab.seen.obsidian],
      ["Gabbro", lab.seen.gabbro],
      ["Limestone", lab.seen.limestone],
      ["Marble", lab.seen.marble],
    ];
    const checkStartY = Math.min(statusY + 8, step === 4 ? 1560 : 1240);
    rocks.forEach((row, i) => {
      const col = i % 2;
      const line = Math.floor(i / 2);
      const yPos = checkStartY + line * 64;
      if (yPos <= 1860) {
        ctx.fillStyle = row[1] ? "#56B4E9" : "#B9C4D4";
        ctx.fillText(row[0] + " " + (row[1] ? "Made" : "Not yet"), 32 + col * 480, yPos, 460);
      }
    });
    statusY = checkStartY + 3 * 64 + 12;

    if (step < 4) {
      ctx.fillStyle = "#F4EFE6";
      ctx.fillText("Shortcuts " + st.shortcutCount + (st.ok ? " done" : " keep going"), 32, statusY, 960);
      statusY += 64;
      ctx.fillStyle = labStepReady(lab, state) ? "#56B4E9" : "#E6A82E";
      ctx.fillText(labStepReady(lab, state) ? "Ready for next step" : "Finish this step first", 32, statusY, 960);
      statusY += 64;
      const note = lab.feedback || d.note || "";
      const noteLines = wrapText(measure, note, 960);
      ctx.fillStyle = "#B9C4D4";
      for (let i = 0; i < noteLines.length && i < 2; i++) {
        if (statusY <= 2005) ctx.fillText(noteLines[i], 32, statusY, 960);
        statusY += 62;
      }
    } else if (statusY <= 1980) {
      ctx.fillStyle = "#B9C4D4";
      ctx.fillText("Shortcuts " + st.shortcutCount + " | Press Lab status to refresh", 32, Math.min(statusY, 1980), 960);
    }
  }
  return layout;
}

export function layoutVrMiniWeb(wx, y, boxW = 400, boxH = 176) {
  const nodes = [
    { name: "Magma", nx: wx + 200, ny: y + 46, lx: wx + 200, ly: y + 26 },
    { name: "Igneous", nx: wx + 352, ny: y + 78, lx: wx + 338, ly: y + 58 },
    { name: "Sediment", nx: wx + 292, ny: y + 132, lx: wx + 318, ly: y + 164 },
    { name: "Sedimentary", nx: wx + 108, ny: y + 132, lx: wx + 108, ly: y + 164 },
    { name: "Metamorphic", nx: wx + 48, ny: y + 78, lx: wx + 118, ly: y + 58 },
  ];
  return nodes.map((n) => {
    const tw = Math.max(48, n.name.length * 14);
    return { ...n, box: { x: n.lx - tw / 2, y: n.ly - 22, w: tw, h: 26 } };
  });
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
  specimen("granite", x + 164);
  specimen("gabbro", x + 328);
  const wx = 592;
  const boxW = 400;
  const boxH = 176;
  ctx.fillStyle = "#0b1220";
  ctx.fillRect(wx, y, boxW, boxH);
  const nodes = layoutVrMiniWeb(wx, y, boxW, boxH);
  ctx.strokeStyle = "#94A3B8";
  ctx.lineWidth = 3;
  ctx.beginPath();
  nodes.forEach((n, i) => {
    if (i === 0) ctx.moveTo(n.nx, n.ny); else ctx.lineTo(n.nx, n.ny);
  });
  ctx.closePath();
  ctx.stroke();
  ctx.strokeStyle = "#56B4E9";
  ctx.setLineDash([8, 6]);
  ctx.beginPath();
  ctx.moveTo(nodes[4].nx, nodes[4].ny);
  ctx.quadraticCurveTo(wx + boxW * 0.50, y + 108, nodes[2].nx, nodes[2].ny);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = "#E2E8F0";
  ctx.font = "bold 68px system-ui, sans-serif";
  ctx.textAlign = "center";
  const captions = [["Obsidian", x + 42], ["Granite", x + 206], ["Gabbro", x + 370]];
  captions.forEach(([name, cx]) => {
    const tw = ctx.measureText(name).width;
    const left = Math.max(20, cx - tw / 2);
    ctx.fillText(name, left + tw / 2, y + 122);
  });
  ctx.font = "bold 68px system-ui, sans-serif";
  nodes.forEach((n) => ctx.fillText(n.name, n.lx, n.ly));
  ctx.textAlign = "left";
}

export function paintIndianaCard(ctx) {
  const w = 1024;
  const h = 640;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = "rgba(19,27,38,0.94)";
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = "#E6A82E";
  ctx.fillRect(0, 0, w, 8);
  ctx.fillStyle = "#F4EFE6";
  ctx.font = "bold 64px system-ui, sans-serif";
  ctx.fillText("Indiana Field Card", 36, 84, w - 72);
  ctx.font = "600 56px system-ui, sans-serif";
  ctx.fillStyle = "#B9C4D4";
  const briefLines = [
    "Salem Limestone: ancient sea floor.",
    "Karst caves in Dubois County bedrock.",
    "Missing rock record: an unconformity.",
  ];
  briefLines.forEach((line, i) => ctx.fillText(line, 36, 196 + i * 96, w - 72));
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

export const PT_PAD = { left: 150, right: 190, top: 210, bottom: 130 };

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
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col < 7; col++) {
      const x = rect.x + ((col + 0.5) / 7) * rect.w;
      const y = rect.y + ((row + 0.5) / 5) * rect.h;
      total += 1;
      if (x < pad.left || x > w - pad.right || y < pad.top || y > h - pad.bottom) continue;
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

function plateSize(lines, measure, leader) {
  let tw = 0;
  for (const line of lines) tw = Math.max(tw, measure(line));
  const lineH = 76;
  return { w: tw + 10, h: lines.length * lineH + 8, tw, leader: !!leader };
}

function fieldTarget(state, info, field, w, h, pad) {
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
  return target;
}

function searchInterior(state, size, marker, plot, placed, field, w, h, pad) {
  let best = null;
  const stepX = 8;
  const stepY = 8;
  for (let y = plot.top + size.h / 2 + 4; y <= plot.bottom - size.h / 2 - 4; y += stepY) {
    for (let x = plot.left + size.w / 2 + 4; x <= plot.right - size.w / 2 - 4; x += stepX) {
      const rect = { x: x - size.w / 2, y: y - size.h / 2, w: size.w, h: size.h };
      if (marker.x >= rect.x - 8 && marker.x <= rect.x + rect.w + 8 && marker.y >= rect.y - 8 && marker.y <= rect.y + rect.h + 8) continue;
      if (placed.some((p) => rectsOverlap(rect, p))) continue;
      const share = ownFieldShare(state, rect, field, w, h, pad);
      if (!best || share > best.share + 0.001 || (Math.abs(share - best.share) <= 0.001 && Math.hypot(x - (plot.left + plot.right) / 2, y - (plot.top + plot.bottom) / 2) < best.dist)) {
        best = { rect, share, dist: Math.hypot(x - (plot.left + plot.right) / 2, y - (plot.top + plot.bottom) / 2) };
      }
    }
  }
  return best;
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
  const placed = [];
  const labels = [];
  const pendingLeaders = [];
  const LEADER_FIELDS = new Set([FIELD.SURFACE, FIELD.DIAGENESIS]);
  const interior = Object.keys(fields).sort((a, b) => fields[b].count - fields[a].count);
  for (const field of interior) {
    const info = fields[field];
    const target = fieldTarget(state, info, field, w, h, pad);
    if (LEADER_FIELDS.has(field)) {
      pendingLeaders.push(field);
      continue;
    }
    const lineOptions = [labelLines(field)];
    if (lineOptions[0].length > 1) lineOptions.push([FIELD_LABELS[field] || field]);
    let chosen = null;
    for (const lines of lineOptions) {
      const size = plateSize(lines, measure, false);
      const best = searchInterior(state, size, marker, plot, placed, field, w, h, pad);
      if (best && best.share >= 0.75 && (!chosen || best.share > chosen.best.share)) chosen = { lines, size, best, target, vertical: false };
    }
    // Region labels stay horizontal. No rotated text.
    if (chosen) {
      placed.push(chosen.best.rect);
      labels.push({ field, text: chosen.lines.join(" "), lines: chosen.lines, plate: chosen.best.rect, share: chosen.best.share, leader: false, mode: "interior", vertical: !!chosen.vertical, target: chosen.target });
      continue;
    }
    pendingLeaders.push(field);
  }
  const leaderItems = pendingLeaders.filter((field) => fields[field]).map((field) => {
    const info = fields[field];
    const target = fieldTarget(state, info, field, w, h, pad);
    const lines = [FIELD_LABELS[field] || field];
    const size = plateSize(lines, measure, true);
    return { field, target, lines, size };
  }).sort((a, b) => {
    const rank = (field) => (field === FIELD.SURFACE ? 0 : field === FIELD.DIAGENESIS ? 1 : 2);
    return rank(a.field) - rank(b.field) || a.target.x - b.target.x || a.target.y - b.target.y;
  });
  const rowY = 16;
  const gap = 16;
  const totalW = leaderItems.reduce((sum, item) => sum + item.size.w, 0) + gap * Math.max(0, leaderItems.length - 1);
  let cursor = Math.max(pad.left, Math.min(w - pad.right - totalW, (w - totalW) / 2));
  leaderItems.forEach((item) => {
    item.x = cursor;
    cursor += item.size.w + gap;
  });
  for (const item of leaderItems) {
    const rect = { x: item.x, y: rowY, w: item.size.w, h: item.size.h };
    placed.push(rect);
    labels.push({
      field: item.field,
      text: item.lines.join(" "),
      lines: item.lines,
      plate: rect,
      share: ownFieldShare(state, rect, item.field, w, h, pad),
      leader: true,
      mode: "leader",
      target: item.target,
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
  ctx.font = "600 56px system-ui, sans-serif";
  ctx.fillStyle = "#E6B84C";
  ctx.fillText(d.pressureGPa.toFixed(3) + " GPa", 24, 148);
  ctx.fillStyle = "#56B4E9";
  ctx.fillText(d.pressureKbar.toFixed(2) + " kbar", 360, 148);
  // Keep coolingSplit note in legend footer when room permits
  if (d.node === "Igneous" || d.node === "Magma") {
    ctx.fillStyle = "#CBD5E1";
    ctx.fillText(STRINGS.coolingSplit, 1180, h - 24, w - 1204);
  }
  const pad = PT_PAD;
  ctx.font = "bold 68px system-ui, sans-serif";
  const labels = placeFieldLabels(state, (s) => Math.max(ctx.measureText(s).width, s.length * 24), w, h, pad);
  const drawn = new Set(labels.map((item) => item.field));
  for (const field of Object.values(FIELD)) {
    if (drawn.has(field)) continue;
    const lines = labelLines(field);
    const size = plateSize(lines, (s) => Math.max(ctx.measureText(s).width, s.length * 24), true);
    labels.push({
      field,
      text: lines.join(" "),
      lines,
      plate: { x: 400, y: 18, w: size.w, h: size.h },
      share: 0,
      leader: true,
      mode: "leader",
      target: diagramPoint(state.tempC, state.depthKm, w, h, pad),
    });
  }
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
  const plotBottom = diagramPoint(T_MIN_C, DEPTH_MAX_KM, w, h, pad).y;
  labels.forEach((item) => {
    const rect = item.plate;
    if (item.leader) {
      ctx.strokeStyle = "#E2E8F0";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(rect.x + rect.w / 2, rect.y + rect.h);
      ctx.lineTo(item.target.x, item.target.y);
      ctx.stroke();
      ctx.fillStyle = "#F8FAFC";
      ctx.beginPath();
      ctx.arc(item.target.x, item.target.y, 5, 0, Math.PI * 2);
      ctx.fill();
    }
  });
  labels.forEach((item) => {
    const rect = item.plate;
    ctx.fillStyle = "rgba(11,16,32,0.82)";
    ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
    ctx.fillStyle = "#F8FAFC";
    const fontPx = 68;
    const lineH = 76;
    ctx.font = "bold 68px system-ui, sans-serif";
    ctx.textAlign = "center";
    const lines = item.lines || [item.text];
    if (item.vertical) {
      ctx.save();
      ctx.translate(rect.x + rect.w / 2, rect.y + rect.h / 2);
      ctx.rotate(-Math.PI / 2);
      const blockH = (lines.length - 1) * lineH;
      lines.forEach((line, i) => ctx.fillText(line, 0, -blockH / 2 + i * lineH + fontPx * 0.35));
      ctx.restore();
    } else {
      lines.forEach((line, i) => ctx.fillText(line, rect.x + rect.w / 2, rect.y + fontPx + 2 + i * lineH));
    }
    ctx.textAlign = "left";
  });
  ctx.font = "600 56px system-ui, sans-serif";
  ctx.fillStyle = "#F4EFE6";
  [0, 10, 20, 30, 40].forEach((z) => {
    const p = diagramPoint(T_MIN_C, z, w, h, pad);
    ctx.textAlign = "right";
    ctx.fillText(String(z), pad.left - 16, p.y + 18);
    ctx.textAlign = "left";
    const tick = z === 0 ? "0" : z === 10 ? "0.274" : z === 20 ? "0.549" : z === 30 ? "0.823" : "1.10";
    ctx.fillText(tick, w - pad.right + 12, p.y + 18);
  });
  const p35 = diagramPoint(T_MIN_C, 35, w, h, pad);
  ctx.fillText("0.960", w - pad.right + 12, p35.y + 18);
  ctx.font = "600 56px system-ui, sans-serif";
  ctx.fillStyle = "#E69F00";
  ctx.fillText("Melting begins", pad.left, plotBottom + 86);
  ctx.fillStyle = "#56B4E9";
  ctx.fillText("Liquidus", pad.left + 420, plotBottom + 86);
  ctx.fillStyle = "#F0E442";
  ctx.fillText("Geotherm", pad.left + 700, plotBottom + 86);
  if (d.field === FIELD.NOT_TYPICAL) ctx.fillText(STRINGS.notTypical, GUTTER_PX, h - 24);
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
  pos.Magma = { x: 800, y: 250 };
  pos.Igneous = { x: 1320, y: 500 };
  pos.Sediment = { x: 1160, y: 900 };
  pos.Sedimentary = { x: 440, y: 900 };
  pos.Metamorphic = { x: 280, y: 500 };
  function edge(e, color, dash) {
    const a = pos[e.fromNode];
    const b = pos[e.toNode];
    if (!a || !b) return;
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 6;
    ctx.setLineDash(dash || []);
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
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
      ctx.font = "bold 56px system-ui, sans-serif";
      const tw = ctx.measureText(e.process).width;
      // Chip sits on the edge midpoint, pushed outward from the web center.
      const cx = 800;
      const cy = 620;
      let ox = mx - cx;
      let oy = my - cy;
      const olen = Math.hypot(ox, oy) || 1;
      const chipX = mx + (ox / olen) * 36;
      const chipY = my + (oy / olen) * 36;
      const chipW = tw + 28;
      const chipH = 72;
      ctx.fillStyle = "rgba(11,16,32,0.92)";
      ctx.fillRect(chipX - chipW / 2, chipY - chipH / 2, chipW, chipH);
      ctx.strokeStyle = "#33465E";
      ctx.lineWidth = 3;
      ctx.strokeRect(chipX - chipW / 2, chipY - chipH / 2, chipW, chipH);
      ctx.fillStyle = "#E2E8F0";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(e.process, chipX, chipY);
      ctx.textAlign = "left";
      ctx.textBaseline = "alphabetic";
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
    ctx.fillText(n, p.x, n === "Magma" ? p.y - 48 : p.y + 72);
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
