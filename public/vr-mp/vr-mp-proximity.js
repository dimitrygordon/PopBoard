// Proximity Pairing helpers: live rings/tethers from a pairing/preview doc, teacher Lock, virtual movement.
import { clusterByProximity, clusterTethers, proximityPlan, PAIRING_DEFAULTS, moveVirtual, cleanPosXZ, calibrate, toClassroom, fromClassroom, seatToClassroom } from "./vr-mp-core.js";

export { clusterByProximity, clusterTethers, proximityPlan, PAIRING_DEFAULTS, moveVirtual, cleanPosXZ, calibrate, toClassroom, fromClassroom, seatToClassroom };

/** Teacher client: joined docs -> clusters + preview payload (written at <= 1 Hz). */
export function previewFromJoined(joined, { radiusM = PAIRING_DEFAULTS.radiusM, maxSize = null, labelOf = (id) => id } = {}) {
  const placed = [], unplaced = [];
  for (const { id, data } of joined) {
    const p = cleanPosXZ(data && data.posXZ);
    if (p && data && data.calibrated) placed.push({ id, x: p[0], z: p[1], label: labelOf(id) });
    else unplaced.push(id);
  }
  const clusters = clusterByProximity(placed, { radiusCm: Math.round(radiusM * 100), maxSize });
  const byId = new Map(placed.map((p) => [p.id, p]));
  const rich = clusters.map((c) => ({
    id: c.id, color: c.color, alone: c.alone, capped: c.capped, size: c.size, centroid: c.centroid,
    members: c.memberIds.map((id) => { const p = byId.get(id); return { id, x: p.x, z: p.z, label: p.label }; }),
    tethers: clusterTethers(c, byId, Math.round(radiusM * 100))
  }));
  return { clusters: rich, unplaced, radiusM, maxSize, placed };
}

/** Confirm copy for Lock Proximity Groups. */
export function lockConfirmCopy(preview) {
  const pairs = preview.clusters.filter((c) => c.size === 2).length;
  const trios = preview.clusters.filter((c) => c.size === 3).length;
  const solos = preview.clusters.filter((c) => c.size === 1).length + preview.unplaced.length;
  const parts = [];
  if (pairs) parts.push(pairs + " pair" + (pairs === 1 ? "" : "s"));
  if (trios) parts.push(trios + " trio" + (trios === 1 ? "" : "s"));
  if (solos) parts.push(solos + " solo");
  return preview.clusters.length + " pods: " + (parts.join(", ") || "none") + ". " + preview.unplaced.length + " unplaced" + (preview.unplaced.length ? ": " + preview.unplaced.join(", ") : "") + ".";
}

/** 2D Proximity Map: classroom plan view (front at the top), rings, tethers, cluster colors, Unplaced tray. k = canvas px per CSS px. */
export const EDGE_CM = 25;
export function mapGeometry(w, h, { roomWidthM = 8, roomDepthM = 10, k = 2 } = {}) {
  const pad = 14 * k, tray = 44 * k, top = 36 * k, rw = roomWidthM * 100, rd = roomDepthM * 100;
  const pw = w - 2 * pad, ph = h - top - tray - pad;
  const s = Math.min(pw / rw, ph / rd), ox = pad + (pw - rw * s) / 2, oz = top + (ph - rd * s) / 2;
  return {
    k, pad, tray, top, s, ox, oz, rw, rd,
    sx: (x) => ox + (x + rw / 2) * s, sy: (z) => oz + z * s,
    /** a student's dot: always inside the room, EDGE_CM in from the walls (headsets report positions past the walls) */
    dx: (x) => ox + (Math.min(Math.max(+x || 0, -rw / 2 + EDGE_CM), rw / 2 - EDGE_CM) + rw / 2) * s,
    dy: (z) => oz + Math.min(Math.max(+z || 0, EDGE_CM), rd - EDGE_CM) * s,
    ix: (px) => (px - ox) / s - rw / 2, iz: (py) => (py - oz) / s
  };
}
export function drawProximityMap(ctx, preview, { w, h, roomWidthM = 8, roomDepthM = 10, dragId = null, k = 2, radiusM = 1.8 } = {}) {
  const g = mapGeometry(w, h, { roomWidthM, roomDepthM, k }), F = (px, wt = 500) => wt + " " + px * k + "px Inter, system-ui, sans-serif";
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = "#11161b"; ctx.fillRect(0, 0, w, h);
  // room
  const rx = g.sx(-g.rw / 2), ry = g.sy(0), rW = g.rw * g.s, rH = g.rd * g.s;
  ctx.fillStyle = "#171C22"; ctx.fillRect(rx, ry, rW, rH);
  ctx.strokeStyle = "#1E252D"; ctx.lineWidth = 1 * k;
  for (let x = -g.rw / 2 + 100; x < g.rw / 2; x += 100) { ctx.beginPath(); ctx.moveTo(g.sx(x), ry); ctx.lineTo(g.sx(x), ry + rH); ctx.stroke(); }
  for (let z = 100; z < g.rd; z += 100) { ctx.beginPath(); ctx.moveTo(rx, g.sy(z)); ctx.lineTo(rx + rW, g.sy(z)); ctx.stroke(); }
  ctx.strokeStyle = "#3A4854"; ctx.lineWidth = 2 * k; ctx.strokeRect(rx, ry, rW, rH);
  // whiteboard + front mark
  ctx.fillStyle = "#E9E6DE"; ctx.fillRect(g.sx(-150), ry - 7 * k, 300 * g.s, 4 * k);
  ctx.fillStyle = "#93A0AC"; ctx.font = F(11); ctx.textAlign = "center"; ctx.textBaseline = "bottom"; ctx.fillText("Whiteboard", g.sx(0), ry - 12 * k); // above the bar and the border, never inside the room
  ctx.strokeStyle = "#FFB300"; ctx.lineWidth = 2 * k; const mx = g.sx(0), my = g.sy(0) + 10 * k; ctx.beginPath(); ctx.moveTo(mx - 6 * k, my); ctx.lineTo(mx + 6 * k, my); ctx.moveTo(mx, my - 6 * k); ctx.lineTo(mx, my + 6 * k); ctx.stroke();
  // clusters
  const R = 0.35 * 100 * g.s;
  for (const c of preview.clusters || []) {
    ctx.globalAlpha = 0.35; ctx.fillStyle = c.color;
    for (const m of c.members) { ctx.beginPath(); ctx.arc(g.dx(m.x), g.dy(m.z), R, 0, Math.PI * 2); ctx.fill(); }
    ctx.globalAlpha = 1; ctx.lineWidth = 3 * k; ctx.strokeStyle = c.capped ? "#FFB300" : c.color;
    for (const t of c.tethers || []) {
      const a = c.members.find((m) => m.id === t.a), b = c.members.find((m) => m.id === t.b); if (!a || !b) continue;
      ctx.setLineDash(t.near ? [6 * k, 5 * k] : []); ctx.globalAlpha = 0.85;
      ctx.beginPath(); ctx.moveTo(g.dx(a.x), g.dy(a.z)); ctx.lineTo(g.dx(b.x), g.dy(b.z)); ctx.stroke();
    }
    ctx.setLineDash([]); ctx.globalAlpha = 1;
  }
  // dots + labels (label sits on the side with more room, never over a dot)
  ctx.textBaseline = "middle";
  const dots = [], boxes = [];
  for (const c of preview.clusters || []) for (const m of c.members) {
    const x = g.dx(m.x), y = g.dy(m.z), big = m.id === dragId;
    ctx.fillStyle = c.alone ? "#93A0AC" : c.color; ctx.beginPath(); ctx.arc(x, y, (big ? 9 : 7) * k, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = 2 * k; ctx.strokeStyle = "#0F1216"; ctx.stroke();
    dots.push({ x: x - 9 * k, y: y - 9 * k, w: 18 * k, h: 18 * k, m, cx: x, cy: y });
  }
  // labels: first free spot among right, left, below, above (never over a dot or another label)
  const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  ctx.font = F(12, 600);
  for (const d of dots) {
    const text = d.m.label || d.m.id, tw = ctx.measureText(text).width + 8 * k, th = 20 * k, x = d.cx, y = d.cy;
    const tries = [[x + 12 * k, y - th / 2], [x - 12 * k - tw, y - th / 2], [x - tw / 2, y + 11 * k], [x - tw / 2, y - 11 * k - th]];
    for (let i = 1; i <= 3; i++) tries.push([x + 12 * k, y - th / 2 + i * (th + 2 * k)], [x - 12 * k - tw, y - th / 2 + i * (th + 2 * k)]); // crowded spot: stack below
    let r = null;
    for (const [bx, by] of tries) { const c = { x: bx, y: by, w: tw, h: th }; if (bx >= rx && bx + tw <= rx + rW && by >= ry + 2 * k && by + th <= ry + rH && !boxes.some((o) => hit(o, c)) && !dots.some((o) => o !== d && hit(o, c))) { r = c; break; } }
    r ||= { x: Math.min(Math.max(rx, tries[0][0]), rx + rW - tw), y: Math.min(Math.max(ry + 2 * k, tries[0][1]), ry + rH - th), w: tw, h: th };
    boxes.push(r);
    ctx.fillStyle = "rgba(15,18,22,0.88)"; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(r.x, r.y, r.w, r.h, 5 * k) : ctx.rect(r.x, r.y, r.w, r.h); ctx.fill();
    ctx.fillStyle = "#E9E6DE"; ctx.textAlign = "left"; ctx.fillText(text, r.x + 4 * k, r.y + r.h / 2 + 1 * k);
  }
  // radius scale
  ctx.strokeStyle = "#5FD3C4"; ctx.lineWidth = 2 * k; const sy0 = ry + rH - 12 * k, sx0 = rx + 10 * k; ctx.beginPath(); ctx.moveTo(sx0, sy0); ctx.lineTo(sx0 + radiusM * 100 * g.s, sy0); ctx.stroke();
  ctx.fillStyle = "#93A0AC"; ctx.font = F(11); ctx.textAlign = "left"; ctx.textBaseline = "bottom"; ctx.fillText("radius " + radiusM.toFixed(1) + " m", sx0, sy0 - 4 * k);
  // Unplaced tray
  const ty = h - g.tray + 6 * k;
  ctx.fillStyle = "#1E252D"; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(g.pad, ty, w - 2 * g.pad, g.tray - 12 * k, 8 * k) : ctx.rect(g.pad, ty, w - 2 * g.pad, g.tray - 12 * k); ctx.fill();
  ctx.textBaseline = "middle"; ctx.textAlign = "left"; ctx.font = F(11, 600); ctx.fillStyle = "#93A0AC";
  const un = preview.unplaced || [];
  let x = g.pad + 10 * k; const cy = ty + (g.tray - 12 * k) / 2;
  ctx.fillText("UNPLACED " + un.length, x, cy); x += ctx.measureText("UNPLACED " + un.length).width + 12 * k;
  ctx.font = F(12, 500); ctx.fillStyle = "#E9E6DE";
  for (const id of un) { const t = id; const tw = ctx.measureText(t).width; if (x + tw > w - g.pad - 10 * k) { ctx.fillText("...", x, cy); break; } ctx.fillText(t, x, cy); x += tw + 14 * k; }
  if (!un.length) { ctx.fillStyle = "#5C6874"; ctx.fillText("All placed", x, cy); }
  return g;
}

/** Hit-test a Proximity Map canvas point -> student id (for the teacher's drag override). */
export function hitProximityMap(preview, mx, my, g) {
  let best = null, bd = 18 * (g.k || 1);
  for (const c of preview.clusters || []) for (const m of c.members) {
    const d = Math.hypot(mx - g.dx(m.x), my - g.dy(m.z));
    if (d < bd) { bd = d; best = m.id; }
  }
  return best;
}
