// Owned Kepler VR canvas panels: equal 2-column grid and capped telemetry rows.

const PAL = {
  bg: "#131B26",
  surface: "#1C2736",
  text: "#F4EFE6",
  muted: "#C9C2B4",
  border: "#56B4E9",
  active: "#E6A82E",
  activeText: "#0B1130",
  danger: "#D55E00",
};

export const MIN_TEXT = 56;
export const MIN_HIT = 112;
export const VALUE_CAP = 0.48;
export const LABEL_GAP = 24;

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

export function fitPanelFont(ctx, labels, maxW, startPx) {
  let size = Math.max(MIN_TEXT, startPx || 64);
  while (size > MIN_TEXT) {
    ctx.font = "700 " + size + "px system-ui, sans-serif";
    if (labels.every((label) => ctx.measureText(String(label)).width <= maxW)) break;
    size -= 1;
  }
  return Math.max(MIN_TEXT, size);
}

export function layoutConsoleButtons(buttons, width, height) {
  const pad = 28;
  const gap = 16;
  const titleH = 88;
  const cols = 2;
  const innerW = width - pad * 2;
  const colW = Math.floor((innerW - gap) / cols);
  const rows = Math.ceil(buttons.length / cols);
  const availH = height - pad - titleH - pad;
  const btnH = Math.max(MIN_HIT, Math.floor((availH - gap * (rows - 1)) / rows));
  return buttons.map((btn, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    return {
      ...btn,
      x: pad + col * (colW + gap),
      y: pad + titleH + row * (btnH + gap),
      w: colW,
      h: btnH,
    };
  });
}

export function paintConsole(ctx, title, buttons, hoverId) {
  const width = ctx.canvas.width;
  const height = ctx.canvas.height;
  ctx.fillStyle = PAL.bg;
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = PAL.border;
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, width - 16, height - 16);
  ctx.fillStyle = PAL.text;
  ctx.font = "700 68px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(title, 28, 56, width - 56);

  const laid = layoutConsoleButtons(buttons, width, height);
  const fontPx = fitPanelFont(ctx, laid.map((b) => b.label), laid[0].w - 28, 64);
  ctx.font = "700 " + fontPx + "px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const btn of laid) {
    roundRect(ctx, btn.x, btn.y, btn.w, btn.h, 18);
    ctx.fillStyle = btn.active ? PAL.active : hoverId === btn.id ? "#24344D" : PAL.surface;
    ctx.fill();
    ctx.lineWidth = btn.danger || btn.active || hoverId === btn.id ? 5 : 3;
    ctx.strokeStyle = btn.danger ? PAL.danger : btn.active ? PAL.text : PAL.border;
    ctx.stroke();
    ctx.fillStyle = btn.active ? PAL.activeText : PAL.text;
    ctx.fillText(btn.label, btn.x + btn.w / 2, btn.y + btn.h / 2, btn.w - 24);
  }
  return { buttons: laid, fontPx };
}

export function paintTelemetry(ctx, title, readouts) {
  const width = ctx.canvas.width;
  const height = ctx.canvas.height;
  ctx.fillStyle = PAL.bg;
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = PAL.border;
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, width - 16, height - 16);
  ctx.fillStyle = PAL.text;
  ctx.font = "700 68px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(title, 32, 56, width - 64);

  const rowH = 78;
  const valueMax = Math.floor(width * VALUE_CAP);
  let y = 112;
  for (const row of readouts) {
    const mid = y + rowH / 2;
    ctx.font = "600 56px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.fillStyle = PAL.muted;
    ctx.fillText(String(row.label), 32, mid, width - valueMax - LABEL_GAP - 64);
    ctx.textAlign = "right";
    ctx.fillStyle = PAL.text;
    let value = String(row.value);
    while (value.length > 1 && ctx.measureText(value).width > valueMax) value = value.slice(0, -1);
    ctx.fillText(value, width - 32, mid, valueMax);
    y += rowH;
  }
  return { valueMax, gap: LABEL_GAP };
}

export function hitTestButtons(buttons, x, y) {
  for (const btn of buttons) {
    if (x >= btn.x && x <= btn.x + btn.w && y >= btn.y && y <= btn.y + btn.h) return btn;
  }
  return null;
}

export function makeCanvasPanel(THREE, width, height, worldWidth) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(worldWidth, worldWidth * (height / width)),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false })
  );
  return { canvas, ctx: canvas.getContext("2d"), tex, mesh };
}
