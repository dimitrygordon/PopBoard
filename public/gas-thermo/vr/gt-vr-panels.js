// World-space CanvasTexture console and telemetry board for Gases and Thermodynamics VR.
import {
  PALETTE, consoleLayout, boardLayout, DISCLAIMER_IDEAL, QUASI_STATIC_CAPTION, DIATOMIC_CAPTION,
} from "./gt-vr-panel-layout.js";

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

function paintChrome(ctx, w, h) {
  ctx.clearRect(0, 0, w, h);
  roundRect(ctx, 4, 4, w - 8, h - 8, 24);
  ctx.fillStyle = "rgba(17,24,39,0.94)";
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = PALETTE.slate;
  ctx.stroke();
  ctx.fillStyle = PALETTE.gold;
  ctx.fillRect(24, 12, w - 48, 6);
}

function paintButton(ctx, b, active, hover) {
  roundRect(ctx, b.x, b.y, b.w, b.h, 16);
  ctx.fillStyle = active ? PALETTE.gold : hover ? "#24344D" : PALETTE.raised;
  ctx.fill();
  ctx.lineWidth = hover || active ? 5 : 3;
  ctx.strokeStyle = hover ? PALETTE.cyan : active ? PALETTE.text : PALETTE.slate;
  ctx.stroke();
  ctx.fillStyle = active ? "#0B1130" : PALETTE.text;
  ctx.font = "700 56px Inter, system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const words = String(b.label || "").split(/\s+/);
  const maxW = b.w - 40;
  const lines = [];
  let cur = "";
  for (const word of words) {
    const next = cur ? cur + " " + word : word;
    if (cur && ctx.measureText(next).width > maxW) {
      lines.push(cur);
      cur = word;
    } else cur = next;
  }
  if (cur) lines.push(cur);
  const lineH = 62;
  let y = b.y + b.h / 2 - ((lines.length - 1) * lineH) / 2;
  for (const line of lines) {
    ctx.fillText(line, b.x + b.w / 2, y);
    y += lineH;
  }
}

export function makeCanvas(w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

export function drawConsole(canvas, state, hoverId) {
  const layout = consoleLayout();
  const ctx = canvas.getContext("2d");
  paintChrome(ctx, layout.width, layout.height);
  ctx.fillStyle = PALETTE.text;
  ctx.font = "700 72px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText("Gases and Thermodynamics", 28, 60);
  const active = {
    ["gas-" + state.gasId]: true,
    "mode-iso": state.piston === "isothermal",
    "mode-adia": state.piston === "adiabatic",
    "mode-lock": state.piston === "lock",
    "mode-free": state.piston === "free",
    ["bath-" + state.source]: true,
    equations: !!state.eqOpen,
    "high-n": !!state.highN,
  };
  for (const b of layout.buttons) paintButton(ctx, b, !!active[b.id], hoverId === b.id);
  if (state.eqOpen) {
    ctx.fillStyle = PALETTE.muted;
    ctx.font = "600 56px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("PV = nRT", 28, 1480);
    ctx.fillText("dU = Q - W", 28, 1544);
  }
  return layout;
}

export function drawBoard(canvas, state) {
  const layout = boardLayout();
  const ctx = canvas.getContext("2d");
  paintChrome(ctx, layout.width, layout.height);
  ctx.fillStyle = PALETTE.text;
  ctx.font = "700 72px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText("Live telemetry", 28, 52);
  ctx.font = "700 56px Inter, system-ui, sans-serif";
  const rows = state.rows || [];
  rows.forEach((row, i) => {
    const y = 130 + i * 72;
    const label = typeof row === "string" ? row : row.label;
    const value = typeof row === "string" ? "" : row.value;
    ctx.fillStyle = PALETTE.muted;
    ctx.textAlign = "left";
    ctx.fillText(label, 28, y);
    ctx.fillStyle = PALETTE.text;
    ctx.textAlign = "right";
    ctx.fillText(value, layout.width - 28, y);
  });
  ctx.font = "600 56px Inter, system-ui, sans-serif";
  ctx.fillStyle = PALETTE.muted;
  ctx.textAlign = "left";
  ctx.fillText(DISCLAIMER_IDEAL, 28, 760);
  if (state.quasi) ctx.fillText(QUASI_STATIC_CAPTION, 28, 828);
  if (state.diatomic) ctx.fillText("Diatomic f = 5", 28, 828);
  for (const b of layout.buttons) paintButton(ctx, b, (b.id === "plot-mb") === (state.plot !== "pv"), false);

  const bins = state.bins || [];
  const maxB = Math.max(1, ...bins);
  bins.forEach((c, i) => {
    const h = (c / maxB) * 70;
    ctx.fillStyle = PALETTE.cyan;
    ctx.fillRect(40 + i * 28, 1000 - h, 22, h);
  });
  return layout;
}

export function applyCanvasTexture(THREE, canvas) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}
