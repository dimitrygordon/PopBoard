// World-space CanvasTexture console and valley-of-stability board for Atom Builder VR.
import {
  PALETTE, consoleLayout, boardLayout, UNBOUND_TEXT, SHELL_CAP_DISCLAIMER, SCALE_DISCLAIMER,
} from "./ab-vr-panel-layout.js";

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
  ctx.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2, b.w - 12);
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
  ctx.fillText("Atom Builder", 28, 60);
  for (const b of layout.buttons) paintButton(ctx, b, b.id === "equations" && state.eqOpen, hoverId === b.id);
  if (state.eqOpen) {
    ctx.fillStyle = PALETTE.muted;
    ctx.font = "44px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("A = p + n     q = p - e     m_e ~ (1/1836) m_p", 28, 680);
  }
  return layout;
}

export function drawBoard(canvas, state) {
  const layout = boardLayout();
  const ctx = canvas.getContext("2d");
  paintChrome(ctx, layout.width, layout.height);
  ctx.fillStyle = PALETTE.text;
  ctx.font = "700 76px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(state.header || "Empty atom", 28, 58);
  ctx.font = "600 56px system-ui, sans-serif";
  ctx.fillText(state.chargeLine || "Charge: 0", 28, 140);
  ctx.fillStyle = state.stable ? PALETTE.cyan : PALETTE.amber;
  ctx.fillText(state.stabilityLine || "", 28, 204);
  ctx.fillStyle = PALETTE.text;
  ctx.fillText("A = " + (state.A || 0) + "     p=" + state.p + "  n=" + state.n + "  e=" + state.e, 28, 268);

  // Valley mini-plot: Z 1..20, N 0..30
  const ox = 48, oy = 310, cw = 28, ch = 8;
  ctx.strokeStyle = PALETTE.slate;
  ctx.setLineDash([8, 8]);
  ctx.beginPath();
  ctx.moveTo(ox, oy + 20 * ch);
  ctx.lineTo(ox + 20 * cw, oy);
  ctx.stroke();
  ctx.setLineDash([]);
  for (const cell of state.stableCells || []) {
    ctx.fillStyle = PALETTE.cyan;
    ctx.fillRect(ox + (cell.n) * cw, oy + (20 - cell.z) * ch, cw - 3, ch - 1);
  }
  if (state.p >= 1) {
    ctx.strokeStyle = PALETTE.gold;
    ctx.lineWidth = 4;
    ctx.strokeRect(ox + state.n * cw - 2, oy + (20 - state.p) * ch - 2, cw + 2, ch + 3);
  }

  ctx.fillStyle = PALETTE.muted;
  ctx.font = "44px system-ui, sans-serif";
  ctx.fillText(SCALE_DISCLAIMER.slice(0, 78), 28, 640);
  ctx.fillText(SHELL_CAP_DISCLAIMER, 28, 688);
  if (state.unbound) {
    ctx.fillStyle = PALETTE.amber;
    ctx.font = "600 56px system-ui, sans-serif";
    ctx.fillText(UNBOUND_TEXT, 28, 560);
  }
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
