// World-space CanvasTexture console and telemetry board for Periodic Table Studio VR.
import { PALETTE, consoleLayout, boardLayout, DISCLAIMER_QM, DISCLAIMER_ZEFF, DISCLAIMER_BOHR } from "./pt-vr-panel-layout.js";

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
  ctx.font = "700 56px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2, b.w - 24);
}

function wrapLines(ctx, text, maxW) {
  const words = String(text).split(" ");
  const lines = [];
  let line = "";
  for (const w of words) {
    const test = line ? line + " " + w : w;
    if (line && ctx.measureText(test).width > maxW) {
      lines.push(line);
      line = w;
    } else line = test;
  }
  if (line) lines.push(line);
  return lines;
}

function fillWrapped(ctx, text, x, y, maxW, lineH) {
  wrapLines(ctx, text, maxW).forEach((ln, i) => ctx.fillText(ln, x, y + i * lineH, maxW));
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
  ctx.fillText("Periodic Table Studio", 28, 60);
  const active = {
    "mode-category": state.mode === "category",
    "mode-trends": state.mode === "trends",
    "mode-phase": state.mode === "phase",
    "mode-decay": state.mode === "decay",
    "insp-qm": state.inspector === "qm",
    "insp-bohr": state.inspector === "bohr",
    equations: !!state.eqOpen,
  };
  for (const b of layout.buttons) paintButton(ctx, b, !!active[b.id], hoverId === b.id);
  if (state.eqOpen) {
    ctx.fillStyle = PALETTE.muted;
    ctx.font = "600 56px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("Equations on", 700, 60, 400);
  }
  return layout;
}

export function drawBoard(canvas, state) {
  const layout = boardLayout();
  const ctx = canvas.getContext("2d");
  paintChrome(ctx, layout.width, layout.height);
  const e = state.element;
  ctx.fillStyle = PALETTE.text;
  ctx.font = "700 76px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(e ? (e.z + "  " + e.sym + "  -  " + e.name) : "Select an element", 36, 58, 952);
  ctx.font = "600 56px system-ui, sans-serif";
  const lines = e ? [
    "Mass: " + e.mass + " u     Config: " + e.config,
    "Shells: " + (e.shells || []).join(", ") + "     Phase @ " + state.T + " K: " + state.phaseLabel,
    "Trend: " + state.trendLabel,
    "Viewing: " + state.orbitalLabel,
    state.inspector === "qm" ? DISCLAIMER_QM : DISCLAIMER_BOHR,
  ] : ["Point at a tile on the curved wall."];
  lines.forEach((t, i) => ctx.fillText(t, 36, 140 + i * 64, 952));
  ctx.fillStyle = PALETTE.muted;
  ctx.font = "600 56px system-ui, sans-serif";
  ctx.textBaseline = "top";
  fillWrapped(ctx, "Z_eff = Z - S: radius shrinks across a period.", 36, 500, 952, 62);
  fillWrapped(ctx, "QM: Angular shape only (radial nodes omitted).", 36, 628, 952, 62);
  fillWrapped(ctx, "Phases at 1 atm. Missing EA is never shown as 0.", 36, 756, 952, 62);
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
