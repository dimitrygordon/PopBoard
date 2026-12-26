// Induction and Motors VR HUD layout. Pure, node-testable.

export const CON_W = 1024;
export const CON_H = 768;
export const BOARD_W = 1024;
export const BOARD_H = 768;
export const MIN_TEXT = 56;
export const MIN_HIT = 112;
export const TITLE_PX = 68;
export const READOUT_PX = 64;
export const DISCLAIMER_PX = 56;
export const PAD = 28;
export const GAP = 12;
export const EYE_Y = 1.22;
export const PANEL_RADIUS = 1.25;
export const DRAW_CALL_BUDGET = 80;
export const TRIANGLE_BUDGET = 50000;
export const ALLOW_SMOOTH_YAW = false;
export const SNAP_TURN_DEG = 30;

const R = (x, y, w, h) => ({ x, y, w, h });

function row(items, y, h = MIN_HIT) {
  const inner = CON_W - 2 * PAD;
  const n = items.length;
  const w = (inner - GAP * (n - 1)) / n;
  return items.map((it, i) => ({ ...it, rect: R(PAD + i * (w + GAP), y, w, h) }));
}

export function inductionConsoleLayout(state) {
  const items = [];
  let y = 12;
  items.push({ id: "title", kind: "title", label: "Induction Console", rect: R(PAD, y, CON_W - 2 * PAD, 56), fontPx: TITLE_PX });
  y += 60;
  items.push(...row([
    { id: "mode:faraday", kind: "button", label: "Faraday", on: state.mode === "faraday" },
    { id: "mode:motor", kind: "button", label: "DC Motor", on: state.mode === "motor" },
    { id: "mode:generator", kind: "button", label: "Generator", on: state.mode === "generator" }
  ], y));
  y += MIN_HIT + GAP;

  if (state.mode === "faraday") {
    items.push(...row([
      { id: "turns:5", kind: "button", label: "N=5", on: state.turns === 5 },
      { id: "turns:10", kind: "button", label: "N=10", on: state.turns === 10 },
      { id: "turns:20", kind: "button", label: "N=20", on: state.turns === 20 },
      { id: "flip", kind: "button", label: "Flip N/S", on: state.pole === "S" }
    ], y));
    y += MIN_HIT + GAP;
    items.push(...row([
      { id: "auto", kind: "button", label: state.autoPass ? "Auto-Pass" : "Hand Drag", on: !!state.autoPass },
      { id: "fields", kind: "button", label: "Field Lines", on: !!state.fieldLines }
    ], y));
    y += MIN_HIT + GAP;
    items.push({ id: "slider:magM", kind: "slider", label: "m", min: 0.2, max: 5, value: state.magM, rect: R(PAD, y, (CON_W - 2 * PAD - GAP) / 2, MIN_HIT) });
    items.push({ id: "slider:speed", kind: "slider", label: "v", min: 0.2, max: 2, value: state.speed, rect: R(PAD + (CON_W - 2 * PAD - GAP) / 2 + GAP, y, (CON_W - 2 * PAD - GAP) / 2, MIN_HIT) });
  } else if (state.mode === "motor") {
    items.push(...row([
      { id: "commutator", kind: "button", label: state.commutator ? "Comm ON" : "Comm OFF", on: !!state.commutator },
      { id: "vectors", kind: "button", label: "F=ILxB", on: !!state.showVectors },
      { id: "play", kind: "button", label: state.playing ? "Pause" : "Play", on: !!state.playing },
      { id: "step", kind: "button", label: "Step 45", on: false }
    ], y));
    y += MIN_HIT + GAP;
    items.push({ id: "slider:motorI", kind: "slider", label: "I", min: 0.1, max: 5, value: state.motorI, rect: R(PAD, y, (CON_W - 2 * PAD - GAP) / 2, MIN_HIT) });
    items.push({ id: "slider:motorB", kind: "slider", label: "B", min: 0.05, max: 1, value: state.motorB, rect: R(PAD + (CON_W - 2 * PAD - GAP) / 2 + GAP, y, (CON_W - 2 * PAD - GAP) / 2, MIN_HIT) });
  } else {
    items.push(...row([
      { id: "genN:50", kind: "button", label: "N=50", on: state.genN === 50 },
      { id: "genN:100", kind: "button", label: "N=100", on: state.genN === 100 },
      { id: "genN:200", kind: "button", label: "N=200", on: state.genN === 200 },
      { id: "spin", kind: "button", label: state.autoSpin ? "Auto-Spin" : "Hand Crank", on: !!state.autoSpin }
    ], y));
    y += MIN_HIT + GAP;
    items.push(...row([
      { id: "flux", kind: "button", label: "Show Flux", on: !!state.showFlux },
      { id: "play", kind: "button", label: state.playing ? "Pause" : "Play", on: !!state.playing }
    ], y));
    y += MIN_HIT + GAP;
    items.push({ id: "slider:genF", kind: "slider", label: "f", min: 1, max: 60, value: state.genF, rect: R(PAD, y, (CON_W - 2 * PAD - GAP) / 2, MIN_HIT) });
    items.push({ id: "slider:genB", kind: "slider", label: "B", min: 0.05, max: 1, value: state.genB, rect: R(PAD + (CON_W - 2 * PAD - GAP) / 2 + GAP, y, (CON_W - 2 * PAD - GAP) / 2, MIN_HIT) });
  }
  y += MIN_HIT + GAP;
  items.push(...row([
    { id: "view:0", kind: "button", label: "1 Bench", on: state.viewpoint === 0 },
    { id: "view:1", kind: "button", label: "2 Close", on: state.viewpoint === 1 },
    { id: "view:2", kind: "button", label: "3 End-On", on: state.viewpoint === 2 }
  ], y));
  return { w: CON_W, h: CON_H, items, minText: MIN_TEXT, minHit: MIN_HIT };
}

export function inductionBoardLayout(state) {
  const items = [];
  items.push({ id: "title", kind: "title", label: "Induction Telemetry", rect: R(PAD, 16, BOARD_W - 2 * PAD, 64), fontPx: TITLE_PX });
  items.push({ id: "readout", kind: "readout", label: "Live", rect: R(PAD, 88, BOARD_W - 2 * PAD, 280), fontPx: READOUT_PX });
  items.push({
    id: "eqToggle",
    kind: "button",
    label: state.equationsOpen ? "Hide equations" : "Equations",
    on: !!state.equationsOpen,
    rect: R(PAD, 384, BOARD_W - 2 * PAD, MIN_HIT)
  });
  if (state.equationsOpen) {
    items.push({ id: "equations", kind: "note", label: "Equations", rect: R(PAD, 512, BOARD_W - 2 * PAD, 100), fontPx: MIN_TEXT });
  }
  items.push({ id: "disclaimer", kind: "note", label: "Point-dipole magnet model", rect: R(PAD, 628, BOARD_W - 2 * PAD, 112), fontPx: DISCLAIMER_PX });
  return { w: BOARD_W, h: BOARD_H, items, minText: MIN_TEXT, minHit: MIN_HIT };
}

export function panelPose(azimuthDeg, radius = PANEL_RADIUS, eyeY = EYE_Y) {
  const az = azimuthDeg * Math.PI / 180;
  return {
    x: Math.sin(az) * radius,
    y: eyeY - 0.18,
    z: -Math.cos(az) * radius
  };
}

export function hitItem(layout, px, py) {
  for (const it of layout.items) {
    if (it.kind !== "button" && it.kind !== "slider") continue;
    const r = it.rect;
    if (px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h) return it;
  }
  return null;
}

export function sliderValueAt(item, px) {
  const u = Math.max(0, Math.min(1, (px - item.rect.x) / item.rect.w));
  return item.min + (item.max - item.min) * u;
}

export function overlappingHits(layout) {
  const hits = layout.items.filter((it) => it.kind === "button" || it.kind === "slider");
  const bad = [];
  for (let i = 0; i < hits.length; i++) {
    for (let j = i + 1; j < hits.length; j++) {
      const a = hits[i].rect, b = hits[j].rect;
      if (a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y) bad.push([hits[i].id, hits[j].id]);
    }
  }
  return bad;
}

export function undersizedHits(layout) {
  return layout.items.filter((it) => (it.kind === "button" || it.kind === "slider") && (it.rect.w < MIN_HIT || it.rect.h < MIN_HIT));
}
