// Owned Rocket Mission VR panels: labels and values share one font, never under 56 px.

const PAL = {
  bg: "#0E141B",
  surface: "#18222E",
  text: "#F4EFE6",
  muted: "#C9D3DF",
  border: "#56B4E9",
  active: "#E6A82E",
  activeText: "#0B1130",
};

export const MIN_TEXT = 56;
export const MIN_HIT = 112;
export const VALUE_CAP = 0.48;
export const TELEMETRY_FONT = 72;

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

export function wrapValueLines(ctx, text, maxW) {
  const raw = String(text);
  if (ctx.measureText(raw).width <= maxW) return [raw];
  const words = raw.split(/\s+/);
  const lines = [];
  let cur = "";
  for (const word of words) {
    const next = cur ? cur + " " + word : word;
    if (ctx.measureText(next).width <= maxW) cur = next;
    else {
      if (cur) lines.push(cur);
      cur = word;
    }
  }
  if (cur) lines.push(cur);
  return lines.slice(0, 2);
}

function makeMesh(THREE, canvas, worldWidth) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(worldWidth, worldWidth * (canvas.height / canvas.width)),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false })
  );
  return { tex, mesh };
}

export function createRocketTelemetryPanel(THREE) {
  const canvas = document.createElement("canvas");
  canvas.width = 1600;
  canvas.height = 920;
  const ctx = canvas.getContext("2d");
  const { tex, mesh } = makeMesh(THREE, canvas, 1.02);
  let title = "Mission Telemetry";
  let readouts = [];

  function setTitle(next) { title = String(next || ""); }
  function setReadouts(next) { readouts = (next || []).map((r) => ({ ...r })); }

  function render() {
    const width = canvas.width;
    const height = canvas.height;
    const fontPx = TELEMETRY_FONT;
    const valueMax = Math.floor(width * VALUE_CAP);
    ctx.fillStyle = PAL.bg;
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = PAL.border;
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, width - 16, height - 16);
    ctx.fillStyle = PAL.text;
    ctx.font = "700 76px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(title, 36, 58);

    const rowH = 140;
    let y = 120;
    ctx.font = "600 " + fontPx + "px system-ui, sans-serif";
    for (const row of readouts) {
      const mid = y + rowH / 2;
      ctx.textAlign = "left";
      ctx.fillStyle = PAL.muted;
      ctx.fillText(String(row.label), 36, mid);
      ctx.textAlign = "right";
      ctx.fillStyle = PAL.text;
      const lines = wrapValueLines(ctx, row.value, valueMax);
      const lineH = fontPx + 10;
      const start = mid - ((lines.length - 1) * lineH) / 2;
      for (let i = 0; i < lines.length; i++) ctx.fillText(lines[i], width - 36, start + i * lineH);
      y += rowH;
    }
    tex.needsUpdate = true;
    return { fontPx, valueMax };
  }

  return { canvas, mesh, setTitle, setReadouts, render };
}

export function createRocketConsolePanel(THREE, buttons) {
  const canvas = document.createElement("canvas");
  canvas.width = 1280;
  canvas.height = 980;
  const ctx = canvas.getContext("2d");
  const { tex, mesh } = makeMesh(THREE, canvas, 0.78);
  let currentButtons = (buttons || []).map((b) => ({ ...b }));
  let layoutButtons = [];

  function setButtons(next) {
    currentButtons = (next || []).map((b) => ({ ...b }));
  }

  function render() {
    const width = canvas.width;
    const height = canvas.height;
    const pad = 28;
    const gap = 16;
    const titleH = 88;
    const cols = 2;
    const innerW = width - pad * 2;
    const colW = Math.floor((innerW - gap) / cols);
    const rows = Math.ceil(currentButtons.length / cols);
    const availH = height - pad - titleH - pad;
    const btnH = Math.max(MIN_HIT, Math.floor((availH - gap * (rows - 1)) / rows));
    ctx.fillStyle = PAL.bg;
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = PAL.border;
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, width - 16, height - 16);
    ctx.fillStyle = PAL.text;
    ctx.font = "700 68px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText("Rocket Mission", pad, 56);

    let fontPx = 64;
    ctx.font = "700 " + fontPx + "px system-ui, sans-serif";
    while (fontPx > MIN_TEXT && currentButtons.some((b) => ctx.measureText(b.label).width > colW - 36)) {
      fontPx -= 1;
      ctx.font = "700 " + fontPx + "px system-ui, sans-serif";
    }
    fontPx = Math.max(MIN_TEXT, fontPx);
    ctx.font = "700 " + fontPx + "px system-ui, sans-serif";
    ctx.textAlign = "center";
    layoutButtons = currentButtons.map((btn, i) => {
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
    for (const btn of layoutButtons) {
      roundRect(ctx, btn.x, btn.y, btn.w, btn.h, 16);
      ctx.fillStyle = btn.active ? PAL.active : PAL.surface;
      ctx.fill();
      ctx.lineWidth = btn.active ? 5 : 3;
      ctx.strokeStyle = btn.active ? PAL.text : PAL.border;
      ctx.stroke();
      ctx.fillStyle = btn.active ? PAL.activeText : PAL.text;
      ctx.fillText(btn.label, btn.x + btn.w / 2, btn.y + btn.h / 2);
    }
    tex.needsUpdate = true;
    return { buttons: layoutButtons, fontPx };
  }

  function hitTestUV(u, v) {
    const x = u * canvas.width;
    const y = (1 - v) * canvas.height;
    for (const btn of layoutButtons) {
      if (x >= btn.x && x <= btn.x + btn.w && y >= btn.y && y <= btn.y + btn.h) return btn;
    }
    return null;
  }

  render();
  return { canvas, mesh, setButtons, render, hitTestUV };
}
