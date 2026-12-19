// Arena drawing: perspective plane, Home Edge, food, and trait-encoded blobs.

const SPEED_STOPS = [
  [0, [0x3D, 0x5A, 0x99]],
  [0.25, [0x3E, 0x86, 0xD6]],
  [0.5, [0x3F, 0xC6, 0xEA]],
  [0.75, [0x8F, 0xE3, 0xF2]],
  [1, [0xFF, 0xF1, 0xC9]]
];

export function speedColor(t) {
  const x = Math.max(0, Math.min(1, t));
  let i = 0;
  while (i < SPEED_STOPS.length - 2 && x > SPEED_STOPS[i + 1][0]) i += 1;
  const [t0, c0] = SPEED_STOPS[i];
  const [t1, c1] = SPEED_STOPS[i + 1];
  const u = (x - t0) / (t1 - t0 || 1);
  const rgb = c0.map((v, k) => Math.round(v + (c1[k] - v) * u));
  return `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
}

export function speedT(speed, vMin = 0.28, vMax = 1.85) {
  return Math.max(0, Math.min(1, (speed - vMin) / (vMax - vMin)));
}

function relLum(hexOrRgb) {
  let r, g, b;
  if (hexOrRgb.startsWith("#")) {
    r = parseInt(hexOrRgb.slice(1, 3), 16);
    g = parseInt(hexOrRgb.slice(3, 5), 16);
    b = parseInt(hexOrRgb.slice(5, 7), 16);
  } else {
    const m = hexOrRgb.match(/\d+/g).map(Number);
    [r, g, b] = m;
  }
  const lin = [r, g, b].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}

export function project(u, v, layout) {
  const { x, y, w, h, backInset } = layout;
  const topW = w * (1 - backInset * 2);
  const botW = w;
  const yy = y + v * h;
  const left = x + (w - (topW + (botW - topW) * v)) / 2;
  const width = topW + (botW - topW) * v;
  return { x: left + u * width, y: yy, scale: 0.72 + 0.4 * v };
}

export function unproject(px, py, layout) {
  const { y, h } = layout;
  const v = Math.max(0, Math.min(1, (py - y) / h));
  const a = project(0, v, layout);
  const b = project(1, v, layout);
  const u = (px - a.x) / (b.x - a.x || 1);
  return { u, v };
}

export function arenaLayout(cssW, cssH) {
  const padX = cssW * 0.06;
  const padTop = cssH * 0.07;
  const padBot = cssH * 0.2;
  return {
    x: padX,
    y: padTop,
    w: cssW - padX * 2,
    h: cssH - padTop - padBot,
    backInset: 0.08
  };
}

function pathPoly(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
}

function drawDiamond(ctx, x, y, s, fill, stroke) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.PI / 4);
  ctx.fillStyle = fill;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.rect(-s / 2, -s / 2, s, s);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawBlob(ctx, blob, layout, opts) {
  const p = project(blob.x, blob.y, layout);
  const depth = p.scale;
  const r = 15 * blob.size * depth * (layout.w / 720);
  const t = speedT(blob.speed);
  const body = speedColor(t);
  const outline = relLum(body) > 0.3 ? "#0B1530" : "#EAF2FF";
  const selected = opts.selectedId === blob.id;

  ctx.save();
  ctx.translate(p.x, p.y);

  ctx.fillStyle = `rgba(5,6,20,${0.28 + 0.19 * Math.min(1, (blob.size - 0.4) / 1.6)})`;
  ctx.beginPath();
  ctx.ellipse(0, r * 0.72, r * 0.95, r * 0.32, 0, 0, Math.PI * 2);
  ctx.fill();

  if ((opts.senseRings || opts.selectedId === blob.id) && blob.sense > 0.15) {
    const ring = r + (8 + blob.sense * 16) * depth * Math.min(1.15, layout.w / 780);
    ctx.beginPath();
    ctx.setLineDash([6, 5]);
    ctx.strokeStyle = "rgba(195,181,255,0.85)";
    ctx.fillStyle = "rgba(195,181,255,0.08)";
    ctx.lineWidth = 2;
    ctx.arc(0, 0, ring, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.setLineDash([]);
  }

  const moving = blob.state !== "home" && !blob.home && (blob.stepMove || 0) > 0.0008;
  if (moving && blob.speed >= 0.55) {
    const n = blob.speed > 0.8 ? 3 : 2;
    const hx = Math.cos(blob.heading || 0);
    const hy = Math.sin(blob.heading || 0);
    ctx.strokeStyle = body;
    ctx.lineWidth = 2;
    ctx.globalAlpha = 0.7;
    for (let i = 1; i <= n; i++) {
      ctx.beginPath();
      ctx.moveTo(-hx * (r + 2), -hy * (r + 2) + (i - (n + 1) / 2) * 3);
      ctx.lineTo(-hx * (r + 6 + i * 2), -hy * (r + 6 + i * 2) + (i - (n + 1) / 2) * 3);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  const grd = ctx.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.1, 0, 0, r);
  grd.addColorStop(0, lighten(body, 0.35));
  grd.addColorStop(1, darken(body, 0.28));
  ctx.beginPath();
  ctx.ellipse(0, 0, r, r * 0.92, 0, 0, Math.PI * 2);
  ctx.fillStyle = grd;
  ctx.fill();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = outline;
  ctx.stroke();

  if (selected) {
    ctx.beginPath();
    ctx.ellipse(0, 0, r + 5, r * 0.92 + 5, 0, 0, Math.PI * 2);
    ctx.strokeStyle = "#FFF1D0";
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(0, 0, r + 10, r * 0.92 + 10, 0, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(255,241,208,0.35)";
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  const lookX = Math.cos(blob.heading || 0) * r * 0.18;
  const lookY = Math.sin(blob.heading || 0) * r * 0.12;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(side * r * 0.28, -r * 0.12, r * 0.18, r * 0.22, 0, 0, Math.PI * 2);
    ctx.fillStyle = "#FBF8FF";
    ctx.fill();
    ctx.beginPath();
    ctx.arc(side * r * 0.28 + lookX, -r * 0.12 + lookY, r * 0.08, 0, Math.PI * 2);
    ctx.fillStyle = "#141033";
    ctx.fill();
  }

  if (blob.sense > 0.15) {
    const len = r * (0.42 + blob.sense * 0.28);
    ctx.strokeStyle = "#C3B5FF";
    ctx.fillStyle = "#C3B5FF";
    ctx.lineWidth = Math.max(1, r * 0.1);
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * r * 0.22, -r * 0.7);
      ctx.quadraticCurveTo(side * r * 0.4, -r * 0.7 - len * 0.6, side * r * 0.55, -r * 0.7 - len);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(side * r * 0.55, -r * 0.7 - len, Math.max(1.2, r * 0.14), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const pip = Math.max(3.4, r * 0.34);
  for (let i = 0; i < blob.food; i++) {
    drawDiamond(ctx, (i - (blob.food - 1) / 2) * pip * 1.15, r * 0.28, pip, "#FFF4D2", "#1A1533");
  }

  if (blob.state === "hunting") {
    ctx.strokeStyle = "#F2B33D";
    ctx.lineWidth = Math.max(1.1, r * 0.12);
    chevron(ctx, r * 0.7, -r * 0.85, blob.heading || 0, r);
  } else if (blob.state === "fleeing") {
    ctx.strokeStyle = "#EAF2FF";
    ctx.lineWidth = Math.max(1.1, r * 0.12);
    chevron(ctx, -r * 0.7, -r * 0.85, (blob.heading || 0) + Math.PI, r);
  } else if (blob.state === "returning") {
    const caret = Math.max(3.2, r * 0.28);
    ctx.fillStyle = "#F6D58E";
    ctx.beginPath();
    ctx.moveTo(0, -r - caret * 1.7);
    ctx.lineTo(-caret, -r - caret * 0.45);
    ctx.lineTo(caret, -r - caret * 0.45);
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore();
  return { x: p.x, y: p.y, r };
}

function chevron(ctx, x, y, ang, radius) {
  const s = Math.max(0.45, radius / 15);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  ctx.scale(s, s);
  ctx.beginPath();
  ctx.moveTo(-4, -3);
  ctx.lineTo(1, 0);
  ctx.lineTo(-4, 3);
  ctx.moveTo(1, -3);
  ctx.lineTo(6, 0);
  ctx.lineTo(1, 3);
  ctx.stroke();
  ctx.restore();
}

function parseRgb(c) {
  if (c.startsWith("#")) return [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
  return c.match(/\d+/g).map(Number);
}
function lighten(c, a) {
  const [r, g, b] = parseRgb(c);
  return `rgb(${Math.min(255, r + (255 - r) * a)},${Math.min(255, g + (255 - g) * a)},${Math.min(255, b + (255 - b) * a)})`;
}
function darken(c, a) {
  const [r, g, b] = parseRgb(c);
  return `rgb(${r * (1 - a)},${g * (1 - a)},${b * (1 - a)})`;
}

export function drawArena(ctx, world, cssW, cssH, opts = {}) {
  const layout = arenaLayout(cssW, cssH);
  ctx.clearRect(0, 0, cssW, cssH);

  const tl = project(0, 0, layout);
  const tr = project(1, 0, layout);
  const br = project(1, 1, layout);
  const bl = project(0, 1, layout);
  const thick = Math.max(10, cssW * 0.012);

  ctx.fillStyle = "#14203C";
  ctx.beginPath();
  ctx.moveTo(tr.x, tr.y);
  ctx.lineTo(br.x, br.y);
  ctx.lineTo(br.x + thick * 0.7, br.y + thick);
  ctx.lineTo(tr.x + thick * 0.7, tr.y + thick);
  ctx.closePath();
  ctx.fill();

  const front = ctx.createLinearGradient(0, bl.y, 0, bl.y + thick);
  front.addColorStop(0, "#1A2746");
  front.addColorStop(1, "#0E1730");
  ctx.fillStyle = front;
  ctx.beginPath();
  ctx.moveTo(bl.x, bl.y);
  ctx.lineTo(br.x, br.y);
  ctx.lineTo(br.x + thick * 0.7, br.y + thick);
  ctx.lineTo(bl.x - thick * 0.15, bl.y + thick);
  ctx.closePath();
  ctx.fill();

  const plane = ctx.createLinearGradient(0, tl.y, 0, bl.y);
  plane.addColorStop(0, "#263A60");
  plane.addColorStop(1, "#31477A");
  pathPoly(ctx, [tl, tr, br, bl]);
  ctx.fillStyle = plane;
  ctx.fill();

  const band = 0.075;
  ctx.save();
  pathPoly(ctx, [tl, tr, br, bl]);
  ctx.clip();
  ctx.fillStyle = "rgba(246,213,142,0.16)";
  ctx.fillRect(0, 0, cssW, cssH);
  const inner = [
    project(band, band, layout),
    project(1 - band, band, layout),
    project(1 - band, 1 - band, layout),
    project(band, 1 - band, layout)
  ];
  ctx.fillStyle = "#2C4274";
  pathPoly(ctx, inner);
  ctx.fill();
  const plane2 = ctx.createLinearGradient(0, tl.y, 0, bl.y);
  plane2.addColorStop(0, "#263A60");
  plane2.addColorStop(1, "#31477A");
  ctx.fillStyle = plane2;
  pathPoly(ctx, inner);
  ctx.fill();

  ctx.strokeStyle = "rgba(214,226,255,0.07)";
  ctx.lineWidth = 1;
  for (let i = 1; i < 8; i++) {
    const u = band + (1 - 2 * band) * (i / 8);
    const a = project(u, band, layout);
    const b = project(u, 1 - band, layout);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    const v = band + (1 - 2 * band) * (i / 8);
    const c = project(band, v, layout);
    const d = project(1 - band, v, layout);
    ctx.beginPath();
    ctx.moveTo(c.x, c.y);
    ctx.lineTo(d.x, d.y);
    ctx.stroke();
  }

  ctx.save();
  pathPoly(ctx, [tl, tr, br, bl]);
  ctx.clip();
  ctx.strokeStyle = "rgba(246,213,142,0.30)";
  ctx.lineWidth = 1;
  for (let x = -cssH; x < cssW + cssH; x += 9) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + cssH * Math.tan((35 * Math.PI) / 180), cssH);
    ctx.stroke();
  }
  const plane3 = ctx.createLinearGradient(0, tl.y, 0, bl.y);
  plane3.addColorStop(0, "#263A60");
  plane3.addColorStop(1, "#31477A");
  ctx.fillStyle = plane3;
  pathPoly(ctx, inner);
  ctx.fill();
  ctx.strokeStyle = "rgba(214,226,255,0.07)";
  ctx.lineWidth = 1;
  for (let i = 1; i < 8; i++) {
    const u = band + (1 - 2 * band) * (i / 8);
    const a = project(u, band, layout);
    const b = project(u, 1 - band, layout);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    const v = band + (1 - 2 * band) * (i / 8);
    const c = project(band, v, layout);
    const d = project(1 - band, v, layout);
    ctx.beginPath();
    ctx.moveTo(c.x, c.y);
    ctx.lineTo(d.x, d.y);
    ctx.stroke();
  }
  ctx.restore();
  ctx.restore();

  ctx.lineWidth = 2.2;
  ctx.strokeStyle = "#F6D58E";
  pathPoly(ctx, [tl, tr, br, bl]);
  ctx.stroke();
  ctx.setLineDash([7, 5]);
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = "rgba(246,213,142,0.75)";
  pathPoly(ctx, inner);
  ctx.stroke();
  ctx.setLineDash([]);

  const foods = (world.food || []).filter((f) => !f.eaten).slice().sort((a, b) => a.y - b.y);
  for (const f of foods) {
    const p = project(f.x, f.y, layout);
    const s = 10 * p.scale * (layout.w / 720);
    drawDiamond(ctx, p.x, p.y, s, "#FFF4D2", "#1A1533");
    ctx.fillStyle = "#8A6A2A";
    ctx.beginPath();
    ctx.arc(p.x, p.y, 1.3 * p.scale, 0, Math.PI * 2);
    ctx.fill();
  }

  const blobs = (world.blobs || []).filter((b) => b.alive).slice().sort((a, b) => a.y - b.y);
  const hits = [];
  let selectedPos = null;
  for (const blob of blobs) {
    const hit = drawBlob(ctx, blob, layout, opts);
    hits.push({ id: blob.id, ...hit });
    if (opts.selectedId === blob.id) selectedPos = hit;
  }

  const label = project(0.5, 1, layout);
  ctx.font = "700 12px Inter, system-ui, sans-serif";
  const tw = ctx.measureText("HOME EDGE").width;
  const lw = tw + 22;
  const lh = 22;
  const ly = Math.min(cssH - lh - 4, label.y + 10);
  ctx.fillStyle = "#0B0A22";
  ctx.strokeStyle = "#F6D58E";
  ctx.lineWidth = 1.4;
  roundRect(ctx, label.x - lw / 2, ly, lw, lh, 11);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#F6D58E";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("HOME EDGE", label.x, ly + lh / 2);

  return { layout, hits, selectedPos };
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function hitBlob(hits, x, y) {
  let best = null;
  let bestD = 28;
  for (const h of hits) {
    const d = Math.hypot(h.x - x, h.y - y);
    if (d < Math.max(bestD, h.r + 8) && d < (best ? Math.hypot(best.x - x, best.y - y) : 1e9)) {
      best = h;
    }
  }
  return best;
}
