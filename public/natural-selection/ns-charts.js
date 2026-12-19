// Population chart, trait averages chart, and rotatable 3D trait scatter.

import { speedColor, speedT } from "./ns-render.js";

function resizeCanvas(canvas) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const rect = canvas.getBoundingClientRect();
  const w = Math.max(1, Math.floor(rect.width));
  const h = Math.max(1, Math.floor(rect.height));
  if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
  }
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w, h };
}

function axes(ctx, w, h, pad) {
  ctx.strokeStyle = "rgba(246,213,142,0.45)";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(pad.l, pad.t);
  ctx.lineTo(pad.l, h - pad.b);
  ctx.lineTo(w - pad.r, h - pad.b);
  ctx.stroke();
}

function gridY(ctx, w, h, pad, y0, y1, ticks) {
  ctx.font = "12px Inter, system-ui, sans-serif";
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  for (const t of ticks) {
    const y = yOf(t, y0, y1, pad, h);
    ctx.strokeStyle = "rgba(214,226,255,0.10)";
    ctx.beginPath();
    ctx.moveTo(pad.l, y);
    ctx.lineTo(w - pad.r, y);
    ctx.stroke();
    ctx.fillStyle = "#B9B3D6";
    const label = Number.isInteger(t) ? String(t) : t.toFixed(1);
    ctx.fillText(label, pad.l - 6, y);
  }
}

function xOf(day, maxDay, pad, w) {
  return pad.l + ((day - 1) / Math.max(1, maxDay - 1)) * (w - pad.l - pad.r);
}
function yOf(v, y0, y1, pad, h) {
  return pad.t + (h - pad.t - pad.b) - ((v - y0) / ((y1 - y0) || 1)) * (h - pad.t - pad.b);
}

export function drawPopulation(canvas, history) {
  const { ctx, w, h } = resizeCanvas(canvas);
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = "rgba(8,7,26,0.35)";
  ctx.fillRect(0, 0, w, h);
  const pad = { l: 42, r: 12, t: 12, b: 46 };
  const maxDay = Math.max(2, history.length ? history[history.length - 1].day : 2);
  const peak = Math.max(20, ...history.map((d) => Math.max(d.population, d.food)), 100);
  const y1 = Math.ceil(peak * 1.15);
  axes(ctx, w, h, pad);
  const ticks = [0, y1 / 2, y1];
  gridY(ctx, w, h, pad, 0, y1, ticks);
  drawDayAxis(ctx, w, h, pad, maxDay);

  if (!history.length) return;

  ctx.setLineDash([8, 6]);
  ctx.strokeStyle = "#AEB9D6";
  ctx.lineWidth = 2;
  ctx.beginPath();
  history.forEach((d, i) => {
    const x = xOf(d.day, maxDay, pad, w);
    const y = yOf(d.food, 0, y1, pad, h);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();
  ctx.setLineDash([]);
  history.forEach((d, i) => {
    if (i % Math.ceil(history.length / 12) !== 0 && i !== history.length - 1) return;
    const x = xOf(d.day, maxDay, pad, w);
    const y = yOf(d.food, 0, y1, pad, h);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = "#AEB9D6";
    ctx.fillRect(-3.2, -3.2, 6.4, 6.4);
    ctx.restore();
  });

  ctx.strokeStyle = "#FFF1D0";
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  history.forEach((d, i) => {
    const x = xOf(d.day, maxDay, pad, w);
    const y = yOf(d.population, 0, y1, pad, h);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();
  history.forEach((d, i) => {
    if (i % Math.ceil(history.length / 12) !== 0 && i !== history.length - 1) return;
    const x = xOf(d.day, maxDay, pad, w);
    const y = yOf(d.population, 0, y1, pad, h);
    ctx.beginPath();
    ctx.fillStyle = "#FFF1D0";
    ctx.strokeStyle = "#0B0A22";
    ctx.lineWidth = 1.5;
    ctx.arc(x, y, 3.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  });

  const last = history[history.length - 1];
  const cx = xOf(last.day, maxDay, pad, w);
  ctx.setLineDash([2, 4]);
  ctx.strokeStyle = "rgba(255,241,208,0.55)";
  ctx.beginPath();
  ctx.moveTo(cx, pad.t);
  ctx.lineTo(cx, h - pad.b);
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawDayAxis(ctx, w, h, pad, maxDay) {
  ctx.fillStyle = "#B9B3D6";
  ctx.font = "12px Inter, system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const tickY = h - pad.b + 14;
  [1, Math.round(maxDay / 2), maxDay].forEach((d) => {
    ctx.fillText(String(d), xOf(d, maxDay, pad, w), tickY);
  });
  ctx.fillText("Day", w / 2, tickY + 14);
}

function marker(ctx, x, y, kind, color) {
  ctx.fillStyle = color;
  ctx.strokeStyle = "#0B0A22";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  if (kind === "circle") ctx.arc(x, y, 3.5, 0, Math.PI * 2);
  else if (kind === "square") ctx.rect(x - 3.3, y - 3.3, 6.6, 6.6);
  else {
    ctx.moveTo(x, y - 4.2);
    ctx.lineTo(x + 4, y + 3.2);
    ctx.lineTo(x - 4, y + 3.2);
    ctx.closePath();
  }
  ctx.fill();
  ctx.stroke();
}

export function drawTraits(canvas, history) {
  const { ctx, w, h } = resizeCanvas(canvas);
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = "rgba(8,7,26,0.35)";
  ctx.fillRect(0, 0, w, h);
  const pad = { l: 42, r: 12, t: 12, b: 46 };
  const maxDay = Math.max(2, history.length ? history[history.length - 1].day : 2);
  let y0 = 0.4;
  let y1 = 2.0;
  for (const d of history) {
    y0 = Math.min(y0, d.speed.q1, d.size.q1, d.sense.q1);
    y1 = Math.max(y1, d.speed.q3, d.size.q3, d.sense.q3);
  }
  y0 = Math.max(0, y0 - 0.1);
  y1 += 0.15;
  axes(ctx, w, h, pad);
  gridY(ctx, w, h, pad, y0, y1, [y0, (y0 + y1) / 2, y1].map((v) => Math.round(v * 10) / 10));
  drawDayAxis(ctx, w, h, pad, maxDay);

  const series = [
    { key: "speed", color: "#3FC6EA", dash: [], kind: "circle" },
    { key: "size", color: "#F2B33D", dash: [8, 5], kind: "square" },
    { key: "sense", color: "#C3B5FF", dash: [2, 4], kind: "triangle" }
  ];
  for (const s of series) {
    if (!history.length) continue;
    ctx.fillStyle = s.color;
    ctx.globalAlpha = 0.14;
    ctx.beginPath();
    history.forEach((d, i) => {
      const x = xOf(d.day, maxDay, pad, w);
      const y = yOf(d[s.key].q3, y0, y1, pad, h);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    for (let i = history.length - 1; i >= 0; i--) {
      const d = history[i];
      ctx.lineTo(xOf(d.day, maxDay, pad, w), yOf(d[s.key].q1, y0, y1, pad, h));
    }
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.setLineDash(s.dash);
    ctx.strokeStyle = s.color;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    history.forEach((d, i) => {
      const x = xOf(d.day, maxDay, pad, w);
      const y = yOf(d[s.key].mean, y0, y1, pad, h);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.setLineDash([]);
    history.forEach((d, i) => {
      if (i % Math.ceil(history.length / 12) !== 0 && i !== history.length - 1) return;
      marker(ctx, xOf(d.day, maxDay, pad, w), yOf(d[s.key].mean, y0, y1, pad, h), s.kind, s.color);
    });
  }
}

export function createScatterState() {
  return { yaw: 0.7, pitch: 0.45, zoom: 1 };
}

function rot(p, yaw, pitch) {
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  const x1 = p.x * cy - p.z * sy;
  const z1 = p.x * sy + p.z * cy;
  const y1 = p.y * cp - z1 * sp;
  const z2 = p.y * sp + z1 * cp;
  return { x: x1, y: y1, z: z2 };
}

export function drawScatter(canvas, blobs, view) {
  const { ctx, w, h } = resizeCanvas(canvas);
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = "rgba(8,7,26,0.35)";
  ctx.fillRect(0, 0, w, h);
  const cx = w * 0.52;
  const cy = h * 0.58;
  const scale = Math.min(w, h) * 0.408 * view.zoom;

  const project = (speed, size, sense) => {
    const p = rot({ x: speed, y: sense, z: size }, view.yaw, view.pitch);
    return { x: cx + p.x * scale, y: cy - p.y * scale, z: p.z };
  };

  ctx.strokeStyle = "rgba(214,226,255,0.13)";
  ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    const t = i / 4;
    const a = project(t, 0, 0);
    const b = project(t, 1, 0);
    const c = project(0, t, 0);
    const d = project(1, t, 0);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.lineTo(d.x, d.y); ctx.stroke();
    const e = project(0, 0, t);
    const f = project(0, 1, t);
    const g = project(0, t, 0);
    const hh = project(0, t, 1);
    ctx.beginPath(); ctx.moveTo(e.x, e.y); ctx.lineTo(f.x, f.y); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(g.x, g.y); ctx.lineTo(hh.x, hh.y); ctx.stroke();
  }

  const origin = project(0, 0, 0);
  const axS = project(1.15, 0, 0);
  const axZ = project(0, 1.15, 0);
  const axR = project(0, 0, 1.15);
  ctx.lineWidth = 2;
  ctx.strokeStyle = "#3FC6EA";
  ctx.beginPath(); ctx.moveTo(origin.x, origin.y); ctx.lineTo(axS.x, axS.y); ctx.stroke();
  ctx.strokeStyle = "#F2B33D";
  ctx.beginPath(); ctx.moveTo(origin.x, origin.y); ctx.lineTo(axZ.x, axZ.y); ctx.stroke();
  ctx.strokeStyle = "#C3B5FF";
  ctx.beginPath(); ctx.moveTo(origin.x, origin.y); ctx.lineTo(axR.x, axR.y); ctx.stroke();
  ctx.font = "12px Inter, system-ui, sans-serif";
  ctx.fillStyle = "#3FC6EA"; ctx.fillText("Speed (v)", axS.x + 4, axS.y);
  ctx.fillStyle = "#F2B33D"; ctx.fillText("Size (s)", axZ.x - 48, axZ.y + 12);
  ctx.fillStyle = "#C3B5FF"; ctx.fillText("Sense (r)", axR.x + 4, axR.y - 4);

  const pts = blobs.map((b) => {
    const ns = Math.max(0, Math.min(1, (b.speed - 0.28) / 1.57));
    const nz = Math.max(0, Math.min(1, (b.size - 0.38) / 1.77));
    const nr = Math.max(0, Math.min(1, (b.sense - 0.12) / 2.28));
    const p = project(ns, nz, nr);
    const floor = project(ns, nz, 0);
    return { b, p, floor, ns };
  }).sort((a, b) => a.p.z - b.p.z);

  for (const d of pts) {
    ctx.strokeStyle = "rgba(214,226,255,0.10)";
    ctx.beginPath();
    ctx.moveTo(d.p.x, d.p.y);
    ctx.lineTo(d.floor.x, d.floor.y);
    ctx.stroke();
    const rad = 2.4 + d.b.size * 1.7;
    ctx.beginPath();
    ctx.fillStyle = speedColor(speedT(d.b.speed));
    ctx.arc(d.p.x, d.p.y, rad, 0, Math.PI * 2);
    ctx.fill();
    if (d.b.sense >= 1.15) {
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = "#C3B5FF";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(d.p.x, d.p.y, rad + 3.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }
}
