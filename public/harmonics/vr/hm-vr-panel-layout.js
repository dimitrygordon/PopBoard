// Harmonics VR HUD layout. Pure, node-testable.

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
export const GAP = 16;
export const DRAW_CALL_BUDGET = 80;
export const TRIANGLE_BUDGET = 50000;
export const ALLOW_SMOOTH_YAW = false;
export const SNAP_TURN_DEG = 30;
export const EYE_Y = 1.22;
export const PANEL_RADIUS = 1.25;
export const PANEL_AZIMUTH_DEG = 40;
export const PANEL_Y = EYE_Y - 0.18;
export const BENCH_POS = Object.freeze([0, 0.70, -1.12]);
export const BENCH_SIZE = Object.freeze([0.76, 0.05, 0.36]);

const R = (x, y, w, h) => ({ x, y, w, h });

function row(items, y, h = MIN_HIT) {
  const inner = CON_W - 2 * PAD;
  const n = items.length;
  const w = (inner - GAP * (n - 1)) / n;
  return items.map((it, i) => ({ ...it, rect: R(PAD + i * (w + GAP), y, w, h) }));
}

export function harmonicsConsoleLayout(state) {
  const items = [];
  let y = 16;
  items.push({ id: "title", kind: "title", label: "Harmonics", rect: R(PAD, y, 360, 68), fontPx: TITLE_PX });
  items.push({
    id: "audio",
    kind: "button",
    label: state.audioMuted ? "MUTED" : "AUDIO ON",
    on: !state.audioMuted,
    rect: R(CON_W - PAD - 280, y, 280, MIN_HIT)
  });
  y += MIN_HIT + 8;
  items.push(...row([
    { id: "mode:string", kind: "button", label: "String Lab", on: state.mode === "string" },
    { id: "mode:air", kind: "button", label: "Air Column", on: state.mode === "air" },
    { id: "mode:timbre", kind: "button", label: "Fourier", on: state.mode === "timbre" }
  ], y));
  y += MIN_HIT + GAP;
  items.push(...row([
    { id: "play", kind: "button", label: state.playing ? "Pause" : "Play", on: !!state.playing },
    { id: "pluck", kind: "button", label: "Pluck", on: false },
    { id: "eqToggle", kind: "button", label: state.equationsOpen ? "Hide Eq" : "Equations", on: !!state.equationsOpen }
  ], y));
  y += MIN_HIT + GAP;

  if (state.mode === "string") {
    const chips = [1, 2, 3, 4, 5, 6].map((n) => ({ id: "n:" + n, kind: "button", label: "n=" + n, on: state.n === n }));
    items.push(...row(chips, y));
    y += MIN_HIT + GAP;
    items.push(...row([
      { id: "travel", kind: "button", label: "Traveling", on: !!state.showTraveling },
      { id: "snap", kind: "button", label: "Snap f_n", on: false },
      { id: "nodes", kind: "button", label: "Node Rings", on: !!state.showNodes }
    ], y));
  } else if (state.mode === "air") {
    const closed = state.airType === "openclosed";
    const modes = closed ? [1, 3, 5, 7] : [1, 2, 3, 4, 5, 6];
    items.push(...row(modes.map((h) => ({
      id: "airn:" + h,
      kind: "button",
      label: "n=" + h,
      on: (closed ? 2 * state.airMode - 1 : state.airMode) === h
    })), y));
    y += MIN_HIT + GAP;
    items.push(...row([
      { id: "airType", kind: "button", label: closed ? "Open-Closed" : "Open-Open", on: closed },
      { id: "airView", kind: "button", label: state.airView === "disp" ? "Disp" : state.airView === "press" ? "Press" : "Both", on: true }
    ], y));
  } else {
    items.push(...row([
      { id: "preset:pure", kind: "button", label: "Pure", on: false },
      { id: "preset:string", kind: "button", label: "String", on: false },
      { id: "preset:clarinet", kind: "button", label: "Clarinet", on: false },
      { id: "preset:bright", kind: "button", label: "Bright", on: false }
    ], y));
    y += MIN_HIT + GAP;
    items.push(...row([1, 2, 3, 4, 5, 6].map((k) => ({
      id: "A:" + k, kind: "slider", label: "A" + k, min: 0, max: 1, value: state.harmonics[k - 1]
    })), y));
  }
  y += MIN_HIT + GAP;
  items.push(...row([
    { id: "view:0", kind: "button", label: "1 Bench", on: state.viewpoint === 0 },
    { id: "view:1", kind: "button", label: "2 Close", on: state.viewpoint === 1 },
    { id: "view:2", kind: "button", label: "3 End-On", on: state.viewpoint === 2 }
  ], y));
  return { w: CON_W, h: CON_H, items, minText: MIN_TEXT, minHit: MIN_HIT };
}

export function harmonicsBoardLayout(state) {
  const items = [];
  items.push({ id: "title", kind: "title", label: "Harmonics Telemetry", rect: R(PAD, 16, BOARD_W - 2 * PAD, 68), fontPx: TITLE_PX });
  items.push({ id: "readout", kind: "readout", label: "Live", rect: R(PAD, 92, BOARD_W - 2 * PAD, 260), fontPx: READOUT_PX });
  items.push({
    id: "eqToggle",
    kind: "button",
    label: state.equationsOpen ? "Hide equations" : "Equations",
    on: !!state.equationsOpen,
    rect: R(PAD, 368, BOARD_W - 2 * PAD, MIN_HIT)
  });
  if (state.equationsOpen) {
    items.push({ id: "equations", kind: "note", label: "Equations", rect: R(PAD, 496, BOARD_W - 2 * PAD, 112), fontPx: MIN_TEXT });
  }
  items.push({
    id: "disclaimer",
    kind: "note",
    label: "Slow-motion visual: motion slowed to 0.9 Hz",
    rect: R(PAD, 628, BOARD_W - 2 * PAD, 112),
    fontPx: DISCLAIMER_PX
  });
  return { w: BOARD_W, h: BOARD_H, items, minText: MIN_TEXT, minHit: MIN_HIT };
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

export function panelPose(azimuthDeg, radius = PANEL_RADIUS, eyeY = EYE_Y) {
  const az = azimuthDeg * Math.PI / 180;
  return {
    x: Math.sin(az) * radius,
    y: eyeY - 0.18,
    z: -Math.cos(az) * radius
  };
}
