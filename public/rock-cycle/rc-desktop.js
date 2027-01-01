// Desktop and mobile Rock Cycle lab. Shares the pure geology engine with VR.

import {
  createState, describeState, setTemp, setDepth, setCooling, setCoolingYears, setComposition,
  setWater, setGas, setSediment, runProcess, saveToShelf, recallShelf, PROCESSES, CLASSIC_CIRCLE,
  breakCircleStatus, NODES, processAvailability, shortcutEdges,
  createLabProgress, trackLabSeen, labStepReady, nextLabHint,
} from "./rc-model.js";
import {
  lookupField, diagramPoint, diagramInverse, geothermCurve, solidusCurve, liquidusCurve,
  fieldColor, fieldHatch, FIELD, FIELD_LABELS, T_MIN_C, T_MAX_C, DEPTH_MAX_KM, DIAGRAM_LABEL,
  pressureGPa,
} from "./rc-pt-diagram.js";
import { STRINGS } from "./rc-strings.js";
import { OKABE, INDIANA_FIELD_CARD, SALEM_AGE, SALEM_NOTE, SIO2, ROCKS } from "./rc-rocks.js";
import { createDesktopScene } from "./rc-scene.js";
import { sliderFromYears, yearsFromSlider, coolingYearsFor } from "./rc-crystals.js";

const HAS_DOM = typeof document !== "undefined" && typeof window !== "undefined" && typeof location !== "undefined";
const $ = (id) => (HAS_DOM ? document.getElementById(id) : null);
const THEME_KEY = "popboard.rock-cycle.theme";
const calm = HAS_DOM && (new URLSearchParams(location.search).get("calm") === "1"
  || (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches));
const PT_PAD = { left: 62, right: 68, top: 48, bottom: 42 };

let state = createState({
  tempC: 180, depthKm: 8, composition: "felsic", water: true, cooling: "deep",
  node: "Igneous", rockId: "granite", sedimentId: "lime",
});
let mode = "guided";
let lab = createLabProgress();
let scene = null;
let dragging = false;

function themeIsLight() {
  return document.documentElement.getAttribute("data-theme") === "light";
}

function applyTheme(light) {
  document.documentElement.setAttribute("data-theme", light ? "light" : "dark");
  $("themeBtn").setAttribute("aria-pressed", light ? "true" : "false");
  $("themeBtn").textContent = light ? "Night" : "Paper";
  try { localStorage.setItem(THEME_KEY, light ? "light" : "dark"); } catch (e) {}
  drawAll();
}

function announce(msg) {
  $("liveStatus").textContent = msg;
}

function trackProgress() {
  lab = trackLabSeen(lab, state);
}

function setState(next, msg) {
  state = next;
  trackProgress();
  syncControls();
  drawAll();
  if (!$("labModal").hidden) renderLab();
  if (msg) announce(msg);
}

function syncControls() {
  document.body.dataset.mode = mode;
  $("tempSlider").value = String(Math.round(state.tempC));
  $("depthSlider").value = String(state.depthKm);
  $("tempOut").textContent = Math.round(state.tempC) + " C";
  $("depthOut").textContent = state.depthKm.toFixed(1) + " km";
  if ($("coolSlider")) {
    $("coolSlider").value = String(Math.round(sliderFromYears(state.coolingYears || coolingYearsFor(state.cooling)) * 1000));
    const y = state.coolingYears || 0;
    $("coolOut").textContent = y < 1 / 365 ? Math.max(1, Math.round(y * 365.25 * 24 * 3600)) + " s" : y < 1 ? (y * 365).toFixed(1) + " d" : y < 1000 ? y.toFixed(1) + " yr" : (y / 1000).toFixed(0) + " kyr";
  }
  document.querySelectorAll("[data-comp]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.comp === state.composition ? "true" : "false"));
  document.querySelectorAll("[data-cool]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.cool === state.cooling ? "true" : "false"));
  document.querySelectorAll("[data-sed]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.sed === state.sedimentId ? "true" : "false"));
  $("waterBtn").setAttribute("aria-pressed", state.water ? "true" : "false");
  $("waterBtn").textContent = state.water ? "Water on" : "Water off";
  $("gasBtn").setAttribute("aria-pressed", state.gas ? "true" : "false");
  $("gasBtn").textContent = state.gas ? "Gas on" : "Gas off";
  $("circleBtn").setAttribute("aria-pressed", state.classicCircle ? "true" : "false");
  const avail = processAvailability(state);
  document.querySelectorAll("[data-process]").forEach((b) => {
    const info = avail[b.dataset.process] || { ok: true, reason: "" };
    b.disabled = false;
    b.setAttribute("aria-disabled", info.ok ? "false" : "true");
    b.classList.toggle("is-disabled", !info.ok);
    b.title = info.reason || b.textContent;
  });
  $("processHint").textContent = state.note || "";
  const d = describeState(state);
  const fam = d.family;
  const icon = fam === "igneous" ? "icon-tri" : fam === "sedimentary" ? "icon-layers" : fam === "metamorphic" ? "icon-wave" : fam === "magma" ? "icon-flame" : "";
  const rock = ROCKS[state.rockId] || {};
  const indiana = (state.rockId === "limestone" || state.rockId === "marble") ? "<p>" + INDIANA_FIELD_CARD + "</p>" : "";
  $("rockCard").innerHTML =
    "<h2 class=\"" + icon + " family-" + fam + "\">" + (d.rockName || d.node) + "</h2>" +
    "<p>Family: " + fam + "</p>" +
    "<p>Texture: " + (d.textureRock || d.texture) + "</p>" +
    "<p>Composition: " + state.composition + (d.sio2 ? " · " + d.sio2 : "") + "</p>" +
    "<p>Minerals: " + ((d.minerals && d.minerals.length) ? d.minerals.join(", ") : "none visible") + "</p>" +
    "<p>Crystal size: " + d.crystalSizeMm.toFixed(2) + " mm</p>" +
    "<p>How it formed: " + d.howFormed + "</p>" +
    "<p>" + STRINGS.coolingSplit + "</p>" +
    "<p>" + STRINGS.compositionSplit + "</p>" +
    "<p>" + STRINGS.pressureNote + "</p>" +
    "<p>P = " + d.pressureGPa.toFixed(3) + " GPa (" + d.pressureKbar.toFixed(2) + " kbar) · Field: " + d.field + "</p>" +
    (d.note ? "<p>" + d.note + "</p>" : "") +
    indiana;
  state.shelf.forEach((slot, i) => {
    const btn = document.querySelector("[data-slot=\"" + i + "\"]");
    btn.textContent = slot ? ("Shelf " + (i + 1) + " " + slot.rockName) : ("Shelf " + (i + 1) + " empty");
  });
  highlightLabControls();
}

function highlightLabControls() {
  document.querySelectorAll(".rc-hint").forEach((el) => el.classList.remove("rc-hint"));
  if (mode !== "guided" && mode !== "break") return;
  const hint = mode === "break" ? "weather" : nextLabHint(lab, state);
  if (!hint) return;
  const sel = hint.startsWith("comp:") ? "[data-comp=\"" + hint.slice(5) + "\"]"
    : hint.startsWith("cool:") ? "[data-cool=\"" + hint.slice(5) + "\"]"
    : hint.startsWith("sed:") ? "[data-sed=\"" + hint.slice(4) + "\"]"
    : "[data-process=\"" + hint + "\"]";
  document.querySelector(sel)?.classList.add("rc-hint");
}

function fitCanvas(canvas) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = canvas.clientWidth || 320;
  const h = canvas.clientHeight || 200;
  const W = Math.max(1, Math.round(w * dpr));
  const H = Math.max(1, Math.round(h * dpr));
  if (canvas.width !== W || canvas.height !== H) {
    canvas.width = W;
    canvas.height = H;
  }
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w, h };
}

function hatchField(ctx, x, y, w, h, kind, color) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 1;
  if (kind === "dots") {
    for (let i = 2; i < w; i += 7) for (let j = 2; j < h; j += 7) ctx.fillRect(x + i, y + j, 1.4, 1.4);
  } else if (kind === "horiz") {
    for (let j = 2; j < h; j += 6) { ctx.beginPath(); ctx.moveTo(x, y + j); ctx.lineTo(x + w, y + j); ctx.stroke(); }
  } else if (kind === "vert") {
    for (let i = 2; i < w; i += 6) { ctx.beginPath(); ctx.moveTo(x + i, y); ctx.lineTo(x + i, y + h); ctx.stroke(); }
  } else if (kind === "cross") {
    for (let i = -h; i < w + h; i += 7) {
      ctx.beginPath(); ctx.moveTo(x + i, y); ctx.lineTo(x + i + h, y + h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x + i, y + h); ctx.lineTo(x + i + h, y); ctx.stroke();
    }
  } else if (kind === "wave") {
    for (let j = 3; j < h; j += 7) {
      ctx.beginPath();
      for (let i = 0; i <= w; i += 4) ctx.lineTo(x + i, y + j + Math.sin(i / 4) * 1.5);
      ctx.stroke();
    }
  } else if (kind !== "solid" && kind !== "none") {
    for (let i = -h; i < w + h; i += kind === "dense" ? 5 : 8) {
      ctx.beginPath(); ctx.moveTo(x + i, y); ctx.lineTo(x + i + h, y + h); ctx.stroke();
    }
  }
  ctx.restore();
}

function drawCurve(ctx, pts, w, h, color, width, dash) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  if (dash) ctx.setLineDash(dash);
  ctx.beginPath();
  pts.forEach((p, i) => {
    const q = diagramPoint(p.tempC, p.depthKm, w, h, PT_PAD);
    if (i === 0) ctx.moveTo(q.x, q.y); else ctx.lineTo(q.x, q.y);
  });
  ctx.stroke();
  ctx.restore();
}

function drawPT() {
  const canvas = $("ptCanvas");
  const { ctx, w, h } = fitCanvas(canvas);
  const light = themeIsLight();
  const axis = light ? "#1c1917" : "#e8eef7";
  const grid = light ? "#57534e" : "#334155";
  ctx.fillStyle = light ? "#fffaf0" : "#0b1220";
  ctx.fillRect(0, 0, w, h);

  const stepT = 40;
  const stepZ = 2;
  const labelAt = {};
  for (let z = 0; z < DEPTH_MAX_KM; z += stepZ) {
    for (let t = T_MIN_C; t < T_MAX_C; t += stepT) {
      const field = lookupField({ tempC: t + 1, depthKm: z + 0.2, composition: state.composition, water: state.water });
      const a = diagramPoint(t, z, w, h, PT_PAD);
      const b = diagramPoint(Math.min(T_MAX_C, t + stepT), z + stepZ, w, h, PT_PAD);
      ctx.globalAlpha = 0.42;
      ctx.fillStyle = fieldColor(field);
      ctx.fillRect(a.x, a.y, Math.max(1, b.x - a.x), Math.max(1, b.y - a.y));
      ctx.globalAlpha = 1;
      hatchField(ctx, a.x, a.y, Math.max(1, b.x - a.x), Math.max(1, b.y - a.y), fieldHatch(field), light ? "#44403c" : "#0b1220");
      if (!labelAt[field]) labelAt[field] = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    }
  }

  ctx.strokeStyle = axis;
  ctx.lineWidth = 1.5;
  const origin = diagramPoint(T_MIN_C, 0, w, h, PT_PAD);
  const xEnd = diagramPoint(T_MAX_C, 0, w, h, PT_PAD);
  const yEnd = diagramPoint(T_MIN_C, 40, w, h, PT_PAD);
  ctx.beginPath();
  ctx.moveTo(origin.x, origin.y);
  ctx.lineTo(xEnd.x, xEnd.y);
  ctx.moveTo(origin.x, origin.y);
  ctx.lineTo(yEnd.x, yEnd.y);
  ctx.stroke();
  ctx.fillStyle = axis;
  ctx.font = "11px system-ui, sans-serif";
  ctx.fillText(DIAGRAM_LABEL, PT_PAD.left, 16);
  [0, 400, 800, 1200].forEach((t) => {
    const p = diagramPoint(Math.max(T_MIN_C, t), 0, w, h, PT_PAD);
    ctx.fillText(t + " C", Math.min(w - PT_PAD.right - 28, Math.max(PT_PAD.left, p.x - 10)), origin.y - 10);
  });
  [0, 10, 20, 30, 40].forEach((z) => {
    const p = diagramPoint(T_MIN_C, z, w, h, PT_PAD);
    ctx.fillText(String(z), 28, p.y + 4);
    const tick = z === 0 ? "0" : z === 10 ? "0.274" : z === 20 ? "0.549" : z === 30 ? "0.823" : "1.10";
    ctx.fillText(tick, w - PT_PAD.right + 6, p.y + 4);
  });
  const p35 = diagramPoint(T_MIN_C, 35, w, h, PT_PAD);
  ctx.fillText("0.960", w - PT_PAD.right + 6, p35.y + 4);
  ctx.save();
  ctx.translate(10, h / 2 + 28);
  ctx.rotate(-Math.PI / 2);
  ctx.fillText("Depth (km)", 0, 0);
  ctx.restore();
  ctx.fillText("GPa", w - 36, 16);

  const geoColor = light ? "#6b5420" : "#F0E442";
  drawCurve(ctx, geothermCurve(48), w, h, geoColor, 2.5, null);
  const activeWater = state.water;
  drawCurve(ctx, solidusCurve(state.composition, activeWater, 48), w, h, "#E69F00", 3.5, [7, 5]);
  drawCurve(ctx, solidusCurve(state.composition, !activeWater, 48), w, h, light ? "#44403c" : "#94A3B8", 1.4, [3, 4]);
  drawCurve(ctx, liquidusCurve(state.composition, activeWater, 48), w, h, "#0072B2", 2, [2, 3]);

  const solLabel = diagramPoint(solidusCurve(state.composition, activeWater, 8)[2].tempC, 8, w, h, PT_PAD);
  ctx.fillStyle = "#E69F00";
  ctx.font = "bold 12px system-ui, sans-serif";
  ctx.fillText("Melting begins", Math.min(w - 130, solLabel.x + 6), solLabel.y - 6);
  const liqLabel = diagramPoint(liquidusCurve(state.composition, activeWater, 8)[3].tempC, 12, w, h, PT_PAD);
  ctx.fillStyle = "#0072B2";
  ctx.fillText("Full melt / Liquidus", Math.min(w - PT_PAD.right - 150, liqLabel.x - 40), liqLabel.y + 42);
  ctx.fillStyle = axis;
  ctx.font = "11px system-ui, sans-serif";
  ctx.fillText(activeWater ? "Dry solidus (no water)" : "Wet solidus (with water)", PT_PAD.left, h - 8);
  const geoPt = diagramPoint(geothermCurve(48).find((p) => p.depthKm >= 34)?.tempC || 600, 34, w, h, PT_PAD);
  ctx.fillStyle = geoColor;
  ctx.fillText("Geotherm", Math.min(w - PT_PAD.right - 70, geoPt.x + 8), geoPt.y - 6);

  ctx.fillStyle = axis;
  ctx.font = "bold 11px system-ui, sans-serif";
  const anchors = {
    [FIELD.SURFACE]: [40, 0.8],
    [FIELD.DIAGENESIS]: [70, 15.5],
    [FIELD.NOT_TYPICAL]: [40, 30],
    [FIELD.CONTACT]: [420, 2.2],
    [FIELD.LOW]: [240, 18],
    [FIELD.MEDIUM]: [400, 27],
    [FIELD.HIGH]: [560, 34],
    [FIELD.PARTIAL]: [860, 16],
    [FIELD.MELT]: [1040, 36],
  };
  anchors[FIELD.HIGH] = [560, 26];
  const narrow = w < 420;
  const wrapNames = {
    [FIELD.NOT_TYPICAL]: ["NOT", "TYPICAL"],
    [FIELD.PARTIAL]: ["PARTIAL", "MELT"],
    [FIELD.DIAGENESIS]: ["DIAGENESIS"],
  };
  Object.keys(anchors).forEach((field) => {
    const [t, z] = anchors[field];
    const p = diagramPoint(t, z, w, h, PT_PAD);
    const lines = narrow && wrapNames[field] ? wrapNames[field] : [FIELD_LABELS[field]];
    ctx.font = (narrow ? "bold 9px" : "bold 11px") + " system-ui, sans-serif";
    let tw = 0;
    lines.forEach((line) => { tw = Math.max(tw, ctx.measureText(line).width); });
    const boxH = lines.length * 12 + 4;
    ctx.fillStyle = light ? "rgba(255,250,240,0.86)" : "rgba(11,16,32,0.82)";
    ctx.fillRect(p.x - 3, p.y - 11, tw + 6, boxH);
    ctx.fillStyle = axis;
    lines.forEach((line, i) => ctx.fillText(line, p.x, p.y + i * 11));
  });

  if (state.path.length > 1) {
    ctx.strokeStyle = OKABE.cement;
    ctx.lineWidth = 2;
    ctx.beginPath();
    state.path.forEach((p, i) => {
      const q = diagramPoint(p.tempC, p.depthKm, w, h, PT_PAD);
      if (i === 0) ctx.moveTo(q.x, q.y); else ctx.lineTo(q.x, q.y);
    });
    ctx.stroke();
  }

  const m = diagramPoint(state.tempC, state.depthKm, w, h, PT_PAD);
  ctx.fillStyle = "#111827";
  ctx.strokeStyle = "#F8FAFC";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(m.x, m.y, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
}

function rectsOverlap(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

export function uniqueHistoryEdges(state) {
  const classicKeys = new Set(CLASSIC_CIRCLE.map((e) => e.fromNode + "|" + e.process + "|" + e.toNode));
  const seen = new Set();
  const out = [];
  const add = (e, traversed) => {
    const key = e.fromNode + "|" + e.toNode + "|" + e.process;
    if (seen.has(key)) {
      const row = out.find((item) => item.fromNode + "|" + item.toNode + "|" + item.process === key);
      if (row && traversed) {
        row.traversed = true;
        row.shortcut = !classicKeys.has(e.fromNode + "|" + e.process + "|" + e.toNode);
      }
      return;
    }
    seen.add(key);
    out.push({
      fromNode: e.fromNode,
      process: e.process,
      toNode: e.toNode,
      traversed: !!traversed,
      shortcut: traversed ? !classicKeys.has(e.fromNode + "|" + e.process + "|" + e.toNode) : false,
    });
  };
  if (state.classicCircle) CLASSIC_CIRCLE.forEach((e) => add(e, false));
  (state.edges || []).forEach((e) => add(e, true));
  return out;
}

export function historyWebPositions(w, h) {
  const top = Math.max(28, Math.min(36, h * 0.30));
  const bot = h - Math.max(26, Math.min(34, h * 0.28));
  return {
    Magma: { x: w * 0.50, y: top },
    Igneous: { x: w * 0.86, y: h * 0.50 },
    Sediment: { x: w * 0.72, y: bot },
    Sedimentary: { x: w * 0.28, y: bot },
    Metamorphic: { x: w * 0.14, y: h * 0.50 },
  };
}

function nodeLabelAnchor(n, p, h) {
  if (n === "Magma") return { x: p.x, y: Math.max(12, p.y - 16) };
  if (n === "Metamorphic") return { x: Math.max(28, p.x - 2), y: p.y - 14 };
  if (n === "Igneous") return { x: p.x + 2, y: p.y - 14 };
  return { x: p.x, y: Math.min(h - 5, p.y + 16) };
}

function inflateRect(r, pad) {
  return { x: r.x - pad, y: r.y - pad, w: r.w + pad * 2, h: r.h + pad * 2 };
}

function boxesConflict(a, b, pad = 8) {
  return rectsOverlap(inflateRect(a, pad), b);
}

export function historyEdgeCurve(e, pos, edges) {
  const a = pos[e.fromNode];
  const b = pos[e.toNode];
  if (!a || !b) return null;
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  if (a.x === b.x && a.y === b.y) return { a, b, cx: a.x + 18, cy: a.y - 16 };
  const reverse = (edges || []).some((o) => o.fromNode === e.toNode && o.toNode === e.fromNode);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  let bow = -8;
  if (reverse) {
    const pairSign = e.fromNode < e.toNode ? 1 : -1;
    bow = pairSign * 18;
  }
  return { a, b, cx: mx + nx * bow, cy: my + ny * bow, nx, ny };
}

function pointOnCurve(curve, t) {
  const u = 1 - t;
  return {
    x: u * u * curve.a.x + 2 * u * t * curve.cx + t * t * curve.b.x,
    y: u * u * curve.a.y + 2 * u * t * curve.cy + t * t * curve.b.y,
  };
}

export function layoutHistoryWeb(state, w, h, measure = (s) => String(s).length * 6.4) {
  const pos = historyWebPositions(w, h);
  const edges = uniqueHistoryEdges(state);
  const nodeBoxes = [];
  NODES.forEach((n) => {
    const p = pos[n];
    const tw = measure(n);
    const anchor = nodeLabelAnchor(n, p, h);
    nodeBoxes.push({ name: n, x: anchor.x - tw / 2 - 2, y: anchor.y - 12, w: tw + 4, h: 16, lx: anchor.x, ly: anchor.y });
    nodeBoxes.push({ name: n + " dot", x: p.x - 8, y: p.y - 8, w: 16, h: 16, lx: anchor.x, ly: anchor.y });
  });
  const labels = [];
  const placed = [];
  const labeledProcesses = new Set();
  const processes = [];
  for (const e of edges) {
    if (e.process && !processes.includes(e.process)) processes.push(e.process);
  }
  processes.sort((a, b) => measure(b) - measure(a) || a.localeCompare(b));
  const ts = [0.5, 0.36, 0.64, 0.28, 0.72, 0.2, 0.8];
  const offsets = [0, -14, 14, -24, 24, -34, 34, -44, 44];
  const pillPad = 3;
  for (const process of processes) {
    if (labeledProcesses.has(process)) continue;
    const candidates = edges.filter((e) => e.process === process).sort((a, b) => (a.shortcut ? 1 : 0) - (b.shortcut ? 1 : 0));
    const tw = measure(process);
    let chosen = null;
    let used = null;
    for (const e of candidates) {
      const curve = historyEdgeCurve(e, pos, edges);
      if (!curve) continue;
      for (const t of ts) {
        const p = pointOnCurve(curve, t);
        for (const off of offsets) {
          const cx = p.x + curve.nx * off;
          const cy = p.y + curve.ny * off;
          const rect = { x: cx - tw / 2 - pillPad, y: cy - 9 - pillPad, w: tw + pillPad * 2, h: 16 + pillPad * 2 };
          if (rect.x < 4 || rect.y < 4 || rect.x + rect.w > w - 4 || rect.y + rect.h > h - 4) continue;
          if (nodeBoxes.some((nb) => boxesConflict(rect, nb, 8))) continue;
          if (placed.some((pb) => boxesConflict(rect, pb, 8))) continue;
          chosen = { rect, cx, cy };
          used = e;
          break;
        }
        if (chosen) break;
      }
      if (chosen) break;
    }
    if (!chosen) {
      for (let gy = 14; gy <= h - 14 && !chosen; gy += 2) {
        for (let gx = 6; gx <= w - tw - 6 && !chosen; gx += 2) {
          const rect = { x: gx - pillPad, y: gy - 9 - pillPad, w: tw + pillPad * 2, h: 16 + pillPad * 2 };
          if (rect.x < 4 || rect.y < 4 || rect.x + rect.w > w - 4 || rect.y + rect.h > h - 4) continue;
          if (nodeBoxes.some((nb) => boxesConflict(rect, nb, 8))) continue;
          if (placed.some((pb) => boxesConflict(rect, pb, 8))) continue;
          chosen = { rect, cx: gx + tw / 2, cy: gy };
          used = candidates[0] || null;
        }
      }
    }
    if (!chosen) continue;
    labeledProcesses.add(process);
    placed.push(chosen.rect);
    labels.push({ process, edge: used, rect: chosen.rect, cx: chosen.cx, cy: chosen.cy });
  }
  return { pos, edges, nodeBoxes, labels };
}

function drawWeb() {
  const canvas = $("webCanvas");
  const { ctx, w, h } = fitCanvas(canvas);
  const light = themeIsLight();
  ctx.fillStyle = light ? "#fffaf0" : "#0b1220";
  ctx.fillRect(0, 0, w, h);
  ctx.font = "12px system-ui, sans-serif";
  const layout = layoutHistoryWeb(state, w, h, (s) => ctx.measureText(s).width);
  const pos = layout.pos;
  function edge(e, color, width, dash) {
    const curve = historyEdgeCurve(e, pos, layout.edges);
    if (!curve) return;
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = width;
    ctx.setLineDash(dash || []);
    ctx.beginPath();
    ctx.moveTo(curve.a.x, curve.a.y);
    ctx.quadraticCurveTo(curve.cx, curve.cy, curve.b.x, curve.b.y);
    ctx.stroke();
    ctx.setLineDash([]);
    const ang = Math.atan2(curve.b.y - curve.cy, curve.b.x - curve.cx);
    ctx.beginPath();
    ctx.moveTo(curve.b.x, curve.b.y);
    ctx.lineTo(curve.b.x - 8 * Math.cos(ang - 0.4), curve.b.y - 8 * Math.sin(ang - 0.4));
    ctx.lineTo(curve.b.x - 8 * Math.cos(ang + 0.4), curve.b.y - 8 * Math.sin(ang + 0.4));
    ctx.closePath();
    ctx.fill();
  }
  layout.edges.forEach((e) => {
    const color = e.shortcut ? OKABE.cement : e.traversed ? (light ? "#1c1917" : "#e8eef7") : (light ? "#a8a29e" : "#475569");
    edge(e, color, e.shortcut ? 2.6 : 2, e.shortcut ? [2, 3] : e.traversed ? [] : [5, 4]);
  });
  ctx.font = "12px system-ui, sans-serif";
  layout.labels.forEach((item) => {
    ctx.save();
    ctx.globalAlpha = 0.88;
    ctx.fillStyle = light ? "#fffaf0" : "#0b1220";
    ctx.fillRect(item.rect.x, item.rect.y, item.rect.w, item.rect.h);
    ctx.restore();
    ctx.fillStyle = light ? "#334155" : "#CBD5E1";
    ctx.textAlign = "center";
    ctx.fillText(item.process, item.cx, item.cy);
    ctx.textAlign = "left";
  });
  NODES.forEach((n) => {
    const p = pos[n];
    ctx.fillStyle = n === state.node ? OKABE.igneous : (light ? "#1c1917" : "#e8eef7");
    ctx.beginPath();
    ctx.arc(p.x, p.y, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = light ? "#1c1917" : "#e8eef7";
    ctx.font = "11px system-ui, sans-serif";
    ctx.textAlign = "center";
    const anchor = layout.nodeBoxes.find((box) => box.name === n);
    ctx.fillText(n, anchor.lx, anchor.ly);
    ctx.textAlign = "left";
  });
}

function drawAll() {
  drawPT();
  drawWeb();
  if (scene) {
    scene.update(state);
    scene.frame();
  }
}

function markerFromEvent(ev) {
  const canvas = $("ptCanvas");
  const rect = canvas.getBoundingClientRect();
  return diagramInverse(ev.clientX - rect.left, ev.clientY - rect.top, rect.width, rect.height, PT_PAD);
}

function openLab() {
  $("labModal").hidden = false;
  renderLab();
}

function stepReady() {
  return labStepReady(lab, state);
}

function drawSpecimenThumb(canvas, kind) {
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  canvas.width = 84;
  canvas.height = 84;
  if (kind === "obsidian") {
    ctx.fillStyle = "#111827";
    ctx.fillRect(0, 0, 84, 84);
    ctx.fillStyle = "rgba(226,232,240,0.35)";
    ctx.beginPath();
    ctx.moveTo(18, 50);
    ctx.quadraticCurveTo(40, 10, 68, 42);
    ctx.quadraticCurveTo(50, 74, 18, 50);
    ctx.fill();
    return;
  }
  ctx.fillStyle = kind === "gabbro" ? "#1f2937" : "#e7d3c4";
  ctx.fillRect(0, 0, 84, 84);
  const colors = kind === "gabbro" ? ["#334155", "#64748b", "#1e293b", "#94a3b8"] : ["#f8fafc", "#e6b84c", "#cbd5e1", "#334155"];
  for (let i = 0; i < 18; i++) {
    ctx.fillStyle = colors[i % colors.length];
    ctx.fillRect(6 + (i * 17) % 68, 8 + (i * 13) % 64, 12, 10);
  }
}

export function layoutDesktopMiniWeb(measure = (s) => String(s).length * 12) {
  const nodes = [
    { name: "Magma", x: 220, y: 42, align: "center", baseline: "bottom", lx: 220, ly: 30 },
    { name: "Metamorphic", x: 156, y: 98, align: "right", baseline: "middle", lx: 144, ly: 98 },
    { name: "Igneous", x: 284, y: 98, align: "left", baseline: "middle", lx: 296, ly: 98 },
    { name: "Sedimentary", x: 168, y: 168, align: "center", baseline: "top", lx: 132, ly: 182 },
    { name: "Sediment", x: 272, y: 168, align: "center", baseline: "top", lx: 318, ly: 182 },
  ];
  return nodes.map((n) => {
    const tw = measure(n.name);
    const th = 22;
    let x = n.lx;
    if (n.align === "center") x = n.lx - tw / 2;
    if (n.align === "right") x = n.lx - tw;
    let y = n.ly;
    if (n.baseline === "bottom") y = n.ly - th;
    if (n.baseline === "middle") y = n.ly - th / 2;
    return { ...n, box: { x, y, w: tw, h: th }, dot: { x: n.x - 7, y: n.y - 7, w: 14, h: 14 } };
  });
}

export function desktopMiniWebShortcutSamples() {
  const pts = [];
  const x0 = 156, y0 = 98, x1 = 220, y1 = 120, x2 = 272, y2 = 170;
  for (let i = 0; i <= 24; i++) {
    const t = i / 24;
    const u = 1 - t;
    pts.push({
      x: u * u * x0 + 2 * u * t * x1 + t * t * x2,
      y: u * u * y0 + 2 * u * t * y1 + t * t * y2,
    });
  }
  return pts;
}

function drawMiniWeb(canvas) {
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  canvas.width = 440;
  canvas.height = 220;
  ctx.fillStyle = "#0b1220";
  ctx.fillRect(0, 0, 440, 220);
  const nodes = layoutDesktopMiniWeb((s) => ctx.measureText(s).width);
  const byName = Object.fromEntries(nodes.map((n) => [n.name, n]));
  const cycle = ["Magma", "Igneous", "Sediment", "Sedimentary", "Metamorphic"];
  ctx.strokeStyle = "#94A3B8";
  ctx.lineWidth = 3;
  ctx.beginPath();
  cycle.forEach((name, i) => {
    const n = byName[name];
    if (i === 0) ctx.moveTo(n.x, n.y); else ctx.lineTo(n.x, n.y);
  });
  ctx.closePath();
  ctx.stroke();
  ctx.strokeStyle = "#56B4E9";
  ctx.lineWidth = 4;
  ctx.setLineDash([10, 7]);
  ctx.beginPath();
  ctx.moveTo(byName.Metamorphic.x, byName.Metamorphic.y);
  ctx.quadraticCurveTo(220, 120, byName.Sediment.x, byName.Sediment.y);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = "#56B4E9";
  ctx.beginPath();
  ctx.moveTo(byName.Sediment.x, byName.Sediment.y);
  ctx.lineTo(byName.Sediment.x - 16, byName.Sediment.y - 12);
  ctx.lineTo(byName.Sediment.x - 12, byName.Sediment.y + 8);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#E2E8F0";
  ctx.font = "22px system-ui, sans-serif";
  nodes.forEach((n) => {
    ctx.beginPath();
    ctx.arc(n.x, n.y, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.textAlign = n.align;
    ctx.textBaseline = n.baseline;
    ctx.fillText(n.name, n.lx, n.ly);
  });
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
}

function thumb(color, label) {
  return "<span class=\"rc-thumb\" style=\"background:" + color + "\" title=\"" + label + "\"></span><span>" + label + "</span>";
}

function renderLab() {
  const body = $("labBody");
  $("labTitle").textContent = mode === "break" ? STRINGS.breakCircle : mode === "explore" ? STRINGS.explore : STRINGS.guided;
  if (mode === "explore") {
    body.innerHTML = "<p>Change temperature, depth, composition, water, and cooling. Run processes with keys 1 to 6.</p>";
    return;
  }
  if (mode === "break") {
    const st = breakCircleStatus(state);
    body.innerHTML =
      "<p>" + STRINGS.breakMeta + "</p>" +
      "<p>" + STRINGS.breakIgneous + "</p>" +
      "<p class=\"" + (st.ok ? "rc-feedback ok" : "rc-feedback bad") + "\">" +
      (st.ok ? "✓ Two shortcut paths are on the History Web." : "! Use Weather and Lithify on the real controls.") +
      "</p>" +
      "<p>Shortcut edges: " + st.shortcutCount + "</p>";
    return;
  }
  const steps = [
    {
      title: "1. Predict",
      html: "<div class=\"rc-lab-bar\"><span class=\"rc-lab-thumbs\">" + thumb("#E6A82E", "Granite") + thumb("#3F4A57", "Basalt") + "</span>" +
        "<span>" + STRINGS.predictPrompt + "</span></div>" +
        "<div class=\"rc-lab-bar rc-predict-row\">" +
        "<button type=\"button\" data-predict=\"granite\">" + STRINGS.predictGranite + "</button>" +
        "<button type=\"button\" data-predict=\"basalt\">" + STRINGS.predictBasalt + "</button>" +
        "<label>Why? <select id=\"whySelect\"><option value=\"\">Choose a reason</option>" +
        "<option value=\"slow\">It cooled slowly underground</option>" +
        "<option value=\"fast\">It cooled quickly at the surface</option></select></label>" +
        (lab.predict && lab.why ? "<span class=\"rc-feedback " + (lab.predict === "granite" ? "ok" : "bad") + "\">" +
          (lab.predict === "granite" ? "Check your idea in the cooling race." : "Try the cooling race and compare crystal sizes.") +
          "</span>" : "") +
        "</div>",
    },
    {
      title: "2. Crystal Cooling Race",
      html: "<p>" + STRINGS.raceStep1 + "</p><p>" + STRINGS.raceStep2 + "</p><p>" + STRINGS.raceStep3 + "</p>" +
        "<p>Granite: " + (lab.seen.granite ? "Made" : "Not yet") + " · Obsidian: " + (lab.seen.obsidian ? "Made" : "Not yet") + " · Gabbro: " + (lab.seen.gabbro ? "Made" : "Not yet") + "</p>" +
        (lab.seen.granite && lab.seen.obsidian && lab.seen.gabbro
          ? "<label>" + STRINGS.raceAskSize + " <select id=\"sizeSelect\"><option value=\"\">Choose</option><option value=\"cooling\">Cooling rate</option><option value=\"color\">Color</option></select></label>" +
            (lab.raceAnswers.size ? "<p class=\"rc-feedback " + (lab.raceAnswers.size === "cooling" ? "ok" : "bad") + "\">" + (lab.raceAnswers.size === "cooling" ? "✓ Cooling rate sets crystal size." : "! Crystal size follows cooling rate.") + "</p>" : "") +
            "<label>" + STRINGS.raceAskColor + " <select id=\"colorSelect\"><option value=\"\">Choose</option><option value=\"composition\">Composition</option><option value=\"cooling\">Cooling rate</option></select></label>" +
            (lab.raceAnswers.color ? "<p class=\"rc-feedback " + (lab.raceAnswers.color === "composition" ? "ok" : "bad") + "\">" + (lab.raceAnswers.color === "composition" ? "✓ Composition sets minerals and color." : "! Color follows composition.") + "</p>" : "")
          : "<p>Use Melt, composition, cooling, and Cool. The highlighted control is the next step.</p>"),
    },
    {
      title: "3. Southern Indiana Limestone to Marble",
      html: "<p>" + STRINGS.indianaStep + "</p>" +
        "<p>Limestone: " + (lab.seen.limestone ? "Made" : "Not yet") + " · Marble: " + (lab.seen.marble ? "Made" : "Not yet") + "</p>" +
        (lab.seen.limestone ? "<p>" + INDIANA_FIELD_CARD + "</p>" : "") +
        (lab.seen.marble ? "<label>" + STRINGS.marbleAsk + " <select id=\"marbleSelect\"><option value=\"\">Choose</option><option value=\"yes\">Yes</option><option value=\"no\">No</option></select></label>" +
          (lab.marbleAnswer ? "<p class=\"rc-feedback " + (lab.marbleAnswer === "no" ? "ok" : "bad") + "\">" + (lab.marbleAnswer === "no" ? "✓ " + STRINGS.marbleCheck : "! Marble forms without melting.") + "</p>" : "")
          : "<p>Use Lime mud, Lithify, then move the marker into a metamorphic field and press Metamorphose.</p>"),
    },
    {
      title: "4. Break the Circle Challenge",
      html: "<p>" + STRINGS.breakMeta + "</p><p>" + STRINGS.breakIgneous + "</p>" +
        "<p>Shortcut edges: " + shortcutEdges(state.edges).length + "</p>",
    },
    {
      title: "5. Visual Exit Ticket",
      html: "<div class=\"rc-lab-bar\"><div class=\"rc-exit-row\">" +
        "<span class=\"rc-exit-item\"><canvas id=\"thumbObs\" width=\"84\" height=\"84\" aria-label=\"Obsidian thumbnail\"></canvas><span>Obsidian</span></span>" +
        "<span class=\"rc-exit-item\"><canvas id=\"thumbGran\" width=\"84\" height=\"84\" aria-label=\"Granite thumbnail\"></canvas><span>Granite</span></span>" +
        "<span class=\"rc-exit-item\"><canvas id=\"thumbGab\" width=\"84\" height=\"84\" aria-label=\"Gabbro thumbnail\"></canvas><span>Gabbro</span></span>" +
        "<span class=\"rc-exit-item\"><canvas id=\"thumbWeb\" width=\"160\" height=\"84\" aria-label=\"History Web thumbnail\"></canvas><span>Mini Web</span></span>" +
        "</div>" +
        "<span>" + STRINGS.exitFast + "</span><span>" + STRINGS.exitSame + "</span><span>" + STRINGS.exitPath + "</span>" +
        "<label>" + STRINGS.confusing + " <textarea id=\"confuseBox\" rows=\"1\"></textarea></label>" +
        "<button type=\"button\" data-exit=\"got\">" + STRINGS.gotIt + "</button>" +
        "<button type=\"button\" data-exit=\"there\">" + STRINGS.gettingThere + "</button>" +
        "<button type=\"button\" data-exit=\"stuck\">" + STRINGS.gotStuck + "</button></div>" +
        (lab.exitChoice ? "<div class=\"rc-lab-bar rc-completion-line\"><strong>Lab Complete: Steps 5/5 | Rating: " +
          (lab.exitChoice === "got" ? STRINGS.gotIt : lab.exitChoice === "there" ? STRINGS.gettingThere : STRINGS.gotStuck) +
          "</strong> <span class=\"rc-teacher-badge\">Show teacher</span></div>" : ""),
    },
  ];
  const step = steps[lab.labStep] || steps[0];
  body.innerHTML = "<div class=\"rc-lab-bar\"><strong>" + step.title + "</strong></div>" + step.html +
    "<div class=\"rc-lab-bar\"><button type=\"button\" id=\"labPrev\">Back step</button><button type=\"button\" id=\"labNext\"" + (stepReady() || lab.labStep === 4 ? "" : " disabled") + ">Next step</button></div>";
  drawSpecimenThumb($("thumbObs"), "obsidian");
  drawSpecimenThumb($("thumbGran"), "granite");
  drawSpecimenThumb($("thumbGab"), "gabbro");
  drawMiniWeb($("thumbWeb"));
}

function bind() {
  $("studyBackBtn").addEventListener("click", () => { location.href = "study.html"; });
  $("helpBtn").addEventListener("click", () => { $("helpModal").hidden = false; });
  $("helpClose").addEventListener("click", () => { $("helpModal").hidden = true; });
  $("helpBody").textContent = STRINGS.helpBody + " " + STRINGS.geotherm + " " + STRINGS.mantle + " " + STRINGS.pressureNote + " " + STRINGS.pegmatite + " " + STRINGS.coolingSplit + " " + STRINGS.compositionSplit;
  $("indianaFull").textContent = INDIANA_FIELD_CARD;
  $("salemNote").textContent = "Salem Limestone is " + SALEM_AGE + ". " + SALEM_NOTE;
  $("indianaMore").addEventListener("click", () => { $("indianaModal").hidden = false; });
  $("indianaClose").addEventListener("click", () => { $("indianaModal").hidden = true; });
  $("labClose").addEventListener("click", () => { $("labModal").hidden = true; });
  $("themeBtn").addEventListener("click", () => applyTheme(!themeIsLight()));
  $("circleBtn").addEventListener("click", () => setState({ ...state, classicCircle: !state.classicCircle }));

  document.querySelectorAll("[data-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      mode = btn.dataset.mode;
      document.querySelectorAll("[data-mode]").forEach((b) => b.setAttribute("aria-selected", b === btn ? "true" : "false"));
      document.body.dataset.mode = mode;
      if (mode !== "explore") openLab();
      else $("labModal").hidden = true;
      syncControls();
    });
  });

  const processRow = $("processRow");
  PROCESSES.forEach((p) => {
    const b = document.createElement("button");
    b.type = "button";
    b.dataset.process = p.id;
    b.textContent = p.key + " " + p.label;
    b.addEventListener("click", () => {
      const info = processAvailability(state)[p.id];
      if (info && !info.ok) { announce(info.reason); $("processHint").textContent = info.reason; return; }
      setState(runProcess(state, p.id), p.label);
    });
    processRow.appendChild(b);
  });

  $("tempSlider").addEventListener("input", () => setState(setTemp(state, Number($("tempSlider").value))));
  $("depthSlider").addEventListener("input", () => setState(setDepth(state, Number($("depthSlider").value))));
  $("coolSlider").addEventListener("input", () => setState(setCoolingYears(state, yearsFromSlider(Number($("coolSlider").value) / 1000))));
  document.querySelectorAll("[data-comp]").forEach((b) => b.addEventListener("click", () => setState(setComposition(state, b.dataset.comp))));
  document.querySelectorAll("[data-cool]").forEach((b) => b.addEventListener("click", () => setState(setCooling(state, b.dataset.cool))));
  document.querySelectorAll("[data-sed]").forEach((b) => b.addEventListener("click", () => setState(setSediment(state, b.dataset.sed))));
  $("waterBtn").addEventListener("click", () => setState(setWater(state, !state.water)));
  $("gasBtn").addEventListener("click", () => setState(setGas(state, !state.gas)));
  document.querySelectorAll("[data-slot]").forEach((b) => b.addEventListener("click", () => {
    const i = Number(b.dataset.slot);
    if (state.shelf[i]) setState(recallShelf(state, i), "Recalled shelf specimen");
    else setState(saveToShelf(state, i), "Saved to shelf");
  }));

  const pt = $("ptCanvas");
  pt.addEventListener("pointerdown", (ev) => {
    dragging = true;
    pt.setPointerCapture(ev.pointerId);
    const p = markerFromEvent(ev);
    setState(setDepth(setTemp(state, p.tempC), p.depthKm));
  });
  pt.addEventListener("pointermove", (ev) => {
    if (!dragging) return;
    const p = markerFromEvent(ev);
    setState(setDepth(setTemp(state, p.tempC), p.depthKm));
  });
  pt.addEventListener("pointerup", () => { dragging = false; });

  $("labModal").addEventListener("click", (ev) => {
    const t = ev.target;
    if (t.id === "labNext" && (stepReady() || lab.labStep === 4)) { lab.labStep = Math.min(4, lab.labStep + 1); renderLab(); highlightLabControls(); }
    if (t.id === "labPrev") { lab.labStep = Math.max(0, lab.labStep - 1); renderLab(); }
    if (t.dataset.predict) { lab.predict = t.dataset.predict; renderLab(); }
    if (t.dataset.exit) announce(t.textContent);
  });
  $("labModal").addEventListener("change", (ev) => {
    if (ev.target.id === "whySelect") { lab.why = ev.target.value; renderLab(); }
    if (ev.target.id === "sizeSelect") { lab.raceAnswers.size = ev.target.value; renderLab(); }
    if (ev.target.id === "colorSelect") { lab.raceAnswers.color = ev.target.value; renderLab(); }
    if (ev.target.id === "marbleSelect") { lab.marbleAnswer = ev.target.value; renderLab(); }
  });

  window.addEventListener("keydown", (ev) => {
    if (ev.target && (ev.target.tagName === "TEXTAREA" || ev.target.tagName === "SELECT" || (ev.target.tagName === "INPUT" && ev.target.type !== "range"))) return;
    const proc = PROCESSES.find((p) => p.key === ev.key);
    if (proc) {
      ev.preventDefault();
      const info = processAvailability(state)[proc.id];
      if (info && !info.ok) { announce(info.reason); $("processHint").textContent = info.reason; return; }
      setState(runProcess(state, proc.id), proc.label);
    }
    if (ev.key === "ArrowLeft" || ev.key === "ArrowRight") {
      const slider = document.activeElement === $("depthSlider") ? "depth" : "temp";
      if (slider === "temp") setState(setTemp(state, state.tempC + (ev.key === "ArrowRight" ? 5 : -5)));
      else setState(setDepth(state, state.depthKm + (ev.key === "ArrowRight" ? 0.5 : -0.5)));
    }
  });

  window.addEventListener("resize", () => {
    if (scene) scene.resize();
    const short = window.innerWidth <= 420;
    $("vrBtn").dataset.short = short ? "1" : "0";
    drawAll();
  });
}

async function importVrModule() {
  const url = new URL("./vr/rcv-vr.js", import.meta.url);
  let lastErr = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await import(url.href);
    } catch (err) {
      lastErr = err;
      await new Promise((resolve) => setTimeout(resolve, 150 * (attempt + 1)));
    }
  }
  throw lastErr;
}

async function setupVR() {
  const btn = $("vrBtn");
  const xrsim = new URLSearchParams(location.search).get("xrsim") === "1";
  let supported = false;
  try {
    supported = !!(navigator.xr && await navigator.xr.isSessionSupported("immersive-vr"));
  } catch (e) { supported = false; }
  if (supported || xrsim) btn.hidden = false;
  if (window.innerWidth <= 420) btn.dataset.short = "1";
  btn.addEventListener("click", async () => {
    const mod = await importVrModule();
    await mod.enterFromPage();
  });
  if (xrsim) {
    btn.hidden = false;
    const mod = await importVrModule();
    await mod.enterFromPage();
  }
}

function boot() {
  let stored = null;
  try { stored = localStorage.getItem(THEME_KEY); } catch (e) {}
  applyTheme(stored === "light");
  try {
    scene = createDesktopScene($("scene3d"), $("microCanvas"), $("lithoCanvas"));
    scene.setCalm(calm);
  } catch (err) {
    console.error(err);
  }
  bind();
  setupVR();
  syncControls();
  drawAll();
  if (mode === "guided") openLab();
  const loop = () => {
    if (scene) scene.frame();
    requestAnimationFrame(loop);
  };
  if (!calm) requestAnimationFrame(loop);
  else if (scene) scene.frame();
}

if (HAS_DOM) boot();
