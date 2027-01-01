// Compact world-space button panel. One 56 px font, equal grid cells, no maxWidth squeeze.

function drawRoundedRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export function createHudPanel({
  THREE,
  title = "",
  width,
  height,
  worldWidth,
  columns = 2,
  buttons = [],
  fontPx = 56,
  buttonHeight = 92,
  padding = 16,
  gap = 8,
}) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  const texture = new THREE.CanvasTexture(canvas);
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  if ("SRGBColorSpace" in THREE) texture.colorSpace = THREE.SRGBColorSpace;
  const worldHeight = worldWidth * (height / width);
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(worldWidth, worldHeight),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, toneMapped: false })
  );

  let currentTitle = String(title);
  let currentButtons = buttons.map((button) => ({ ...button }));
  let rects = [];

  function layout() {
    const cols = Math.max(1, columns);
    const innerW = width - padding * 2;
    const colW = Math.floor((innerW - gap * (cols - 1)) / cols);
    const titleH = currentTitle ? Math.ceil(fontPx * 1.25) : 0;
    const titleGap = currentTitle ? Math.max(gap, 24) : 0;
    let y = padding + (currentTitle ? titleH + titleGap : 0);
    const gridButtons = currentButtons.filter((button) => button.id !== "exit");
    const exitButton = currentButtons.find((button) => button.id === "exit");
    rects = gridButtons.map((button, index) => {
      const col = index % cols;
      const row = Math.floor(index / cols);
      return {
        id: button.id,
        label: String(button.label || ""),
        active: !!button.active,
        disabled: !!button.disabled,
        exit: false,
        x: padding + col * (colW + gap),
        y: y + row * (buttonHeight + gap),
        width: colW,
        height: buttonHeight,
      };
    });
    if (exitButton) {
      const rows = Math.ceil(gridButtons.length / cols) || 0;
      rects.push({
        id: "exit",
        label: String(exitButton.label || "Exit VR"),
        active: false,
        disabled: false,
        exit: true,
        x: padding,
        y: y + rows * (buttonHeight + gap),
        width: innerW,
        height: buttonHeight,
      });
    }
    return { titleH, colW };
  }

  function render() {
    const placed = layout();
    ctx.clearRect(0, 0, width, height);
    drawRoundedRect(ctx, 4, 4, width - 8, height - 8, 24);
    ctx.fillStyle = "#111827";
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = "#56B4E9";
    ctx.stroke();

    ctx.font = "700 " + fontPx + "px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#F3EAD6";
    if (currentTitle) ctx.fillText(currentTitle, padding, padding + placed.titleH / 2);

    for (const rect of rects) {
      drawRoundedRect(ctx, rect.x, rect.y, rect.width, rect.height, 16);
      ctx.fillStyle = rect.exit ? "#2A1B18" : rect.active ? "#E6B84C" : "#1D2432";
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = rect.exit ? "#D55E00" : rect.active ? "#F3EAD6" : "#94A3B8";
      ctx.stroke();
      ctx.fillStyle = rect.exit ? "#F4EFE6" : rect.active ? "#0B1130" : "#F3EAD6";
      ctx.font = "700 " + fontPx + "px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(rect.label, rect.x + rect.width / 2, rect.y + rect.height / 2);
    }
    texture.needsUpdate = true;
  }

  function setButtons(next) {
    currentButtons = (next || []).map((button) => ({ ...button }));
  }

  function hitTestUV(u, v) {
    const x = u * width;
    const y = (1 - v) * height;
    for (const rect of rects) {
      if (rect.disabled) continue;
      if (x >= rect.x && x <= rect.x + rect.width && y >= rect.y && y <= rect.y + rect.height) {
        return { id: rect.id, label: rect.label, active: rect.active, rect };
      }
    }
    return null;
  }

  layout();
  return { mesh, canvas, render, setButtons, hitTestUV, getRects() { return rects.map((rect) => ({ ...rect })); }, setTitle(next) { currentTitle = String(next || ""); } };
}

export function createTelemetryPanel({
  THREE,
  title = "",
  width,
  height,
  worldWidth,
  fontPx = 68,
  padding = 48,
  gap = 20,
  readouts = [],
}) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  const texture = new THREE.CanvasTexture(canvas);
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  if ("SRGBColorSpace" in THREE) texture.colorSpace = THREE.SRGBColorSpace;
  const worldHeight = worldWidth * (height / width);
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(worldWidth, worldHeight),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, toneMapped: false })
  );

  let currentTitle = String(title);
  let currentReadouts = readouts.map((row) => ({ ...row }));

  let currentSubtitle = "";

  function setTitle(next) {
    currentTitle = String(next || "");
  }

  function setSubtitle(next) {
    currentSubtitle = String(next || "");
  }

  function setReadouts(next) {
    currentReadouts = (next || []).map((row) => ({ ...row }));
  }

  function render() {
    ctx.clearRect(0, 0, width, height);
    drawRoundedRect(ctx, 4, 4, width - 8, height - 8, 28);
    ctx.fillStyle = "#111827";
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = "#56B4E9";
    ctx.stroke();

    ctx.font = "700 " + fontPx + "px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#F3EAD6";
    const titleH = Math.ceil(fontPx * 1.25);
    ctx.fillText(currentTitle, padding, padding + titleH / 2);
    let headerH = titleH;
    if (currentSubtitle) {
      ctx.fillText(currentSubtitle, padding, padding + titleH + titleH / 2);
      headerH += titleH;
    }

    const rowH = Math.ceil(fontPx * 1.3);
    let y = padding + headerH + gap;
    ctx.font = "700 " + fontPx + "px system-ui, sans-serif";
    let labelCol = 0;
    for (const row of currentReadouts) {
      labelCol = Math.max(labelCol, ctx.measureText(String(row.label || "")).width);
    }
    const valueX = padding + Math.ceil(labelCol) + 36;
    for (const row of currentReadouts) {
      const midY = y + rowH / 2;
      ctx.font = "700 " + fontPx + "px system-ui, sans-serif";
      ctx.textAlign = "left";
      ctx.fillStyle = "#B9C4D4";
      ctx.fillText(String(row.label || ""), padding, midY);
      ctx.fillStyle = row.color || "#F3EAD6";
      ctx.fillText(String(row.value !== undefined ? row.value : ""), valueX, midY);
      y += rowH + Math.floor(gap * 0.6);
    }
    texture.needsUpdate = true;
  }

  return { mesh, canvas, render, setTitle, setSubtitle, setReadouts };
}
