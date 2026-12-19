// Optics VR HUD layout. Pure, node-testable. 1024 x 768 canvases, 56 px text, 112 px hits.

export const CON_W = 1024;
export const CON_H = 768;
export const BOARD_W = 1024;
export const BOARD_H = 768;
export const MIN_TEXT = 56;
export const MIN_HIT = 112;
export const TITLE_PX = 64;
export const READOUT_PX = 72;
export const DISCLAIMER_PX = 44;
export const PAD = 20;
export const GAP = 16;
export const DRAW_CALL_BUDGET = 80;
export const TRIANGLE_BUDGET = 50000;
export const ALLOW_SMOOTH_YAW = false;
export const SNAP_TURN_DEG = 30;

const R = (x, y, w, h) => ({ x, y, w, h });

function row(items, y, h = MIN_HIT) {
  const inner = CON_W - 2 * PAD;
  const n = items.length;
  const w = (inner - GAP * (n - 1)) / n;
  return items.map((it, i) => ({
    ...it,
    rect: R(PAD + i * (w + GAP), y, w, h)
  }));
}

export function opticsConsoleLayout(state) {
  const items = [];
  let y = 16;
  items.push({ id: "title", kind: "title", label: "Optics Console", rect: R(PAD, y, CON_W - 2 * PAD, 64), fontPx: TITLE_PX });
  y += 64 + 8;
  items.push(...row([
    { id: "mode:lenses", kind: "button", label: "Lens", on: state.mode === "lenses" },
    { id: "mode:mirrors", kind: "button", label: "Mirror", on: state.mode === "mirrors" },
    { id: "mode:refraction", kind: "button", label: "Refr", on: state.mode === "refraction" },
    { id: "mode:tir", kind: "button", label: "TIR", on: state.mode === "tir" },
    { id: "mode:dispersion", kind: "button", label: "Prism", on: state.mode === "dispersion" },
    { id: "mode:reflection", kind: "button", label: "Refl", on: state.mode === "reflection" }
  ], y));
  y += MIN_HIT + GAP;

  if (state.mode === "lenses") {
    items.push(...row([
      { id: "kind:converging", kind: "button", label: "Conv", on: state.kind === "converging" },
      { id: "kind:diverging", kind: "button", label: "Div", on: state.kind === "diverging" },
      { id: "half", kind: "button", label: "Half", on: !!state.halfBlocked },
      { id: "fan", kind: "button", label: "7 Rays", on: !!state.rayFan }
    ], y));
  } else if (state.mode === "mirrors") {
    items.push(...row([
      { id: "kind:concave", kind: "button", label: "Concave", on: state.kind === "concave" },
      { id: "kind:convex", kind: "button", label: "Convex", on: state.kind === "convex" },
      { id: "showC", kind: "button", label: "Show C", on: !!state.showC },
      { id: "fan", kind: "button", label: "7-Ray Fan", on: !!state.rayFan }
    ], y));
  } else {
    const mats = state.mode === "dispersion"
      ? [["glass", "Crown"], ["flint", "Flint"], ["diamond", "Diamond"], ["water", "Water"]]
      : state.mode === "tir"
        ? [["water", "Water"], ["glass", "Crown"], ["flint", "Flint"], ["diamond", "Diamond"]]
        : [["air", "Air"], ["water", "Water"], ["glass", "Crown"], ["diamond", "Diamond"]];
    items.push(...row(mats.map(([id, label]) => ({
      id: "mat:" + id, kind: "button", label, on: state.mat === id || state.bottom === id
    })), y));
  }
  y += MIN_HIT + GAP;

  if (state.mode === "lenses" || state.mode === "mirrors") {
    items.push({ id: "slider:dObj", kind: "slider", label: "d_o", min: 5, max: 80, value: state.dObj, rect: R(PAD, y, CON_W - 2 * PAD, MIN_HIT) });
    y += MIN_HIT + GAP;
    items.push({ id: "slider:f", kind: "slider", label: "|f|", min: 5, max: 40, value: state.f, rect: R(PAD, y, CON_W - 2 * PAD, MIN_HIT) });
  } else {
    const min = state.mode === "dispersion" ? 20 : 5;
    items.push({ id: "slider:angle", kind: "slider", label: "Angle", min, max: 85, value: state.angle, rect: R(PAD, y, CON_W - 2 * PAD, MIN_HIT) });
    y += MIN_HIT + GAP;
    items.push({ id: "eqToggle", kind: "button", label: state.equationsOpen ? "Hide Eq" : "Equations", on: !!state.equationsOpen, rect: R(PAD, y, CON_W - 2 * PAD, MIN_HIT) });
  }
  y += MIN_HIT + GAP;
  items.push(...row([
    { id: "view:0", kind: "button", label: "1 Bench", on: state.viewpoint === 0 },
    { id: "view:1", kind: "button", label: "2 Eye", on: state.viewpoint === 1 },
    { id: "view:2", kind: "button", label: "3 Top", on: state.viewpoint === 2 }
  ], y));
  return { w: CON_W, h: CON_H, items, minText: MIN_TEXT, minHit: MIN_HIT };
}

export function opticsBoardLayout(state) {
  const items = [];
  let y = 16;
  items.push({ id: "title", kind: "title", label: "Optics Telemetry", rect: R(PAD, y, BOARD_W - 2 * PAD, 64), fontPx: TITLE_PX });
  y += 72;
  items.push({ id: "readout", kind: "readout", label: "Live", rect: R(PAD, y, BOARD_W - 2 * PAD, 220), fontPx: READOUT_PX });
  y += 228;
  items.push({
    id: "eqToggle",
    kind: "button",
    label: state.equationsOpen ? "Hide equations" : "Equations",
    on: !!state.equationsOpen,
    rect: R(PAD, y, BOARD_W - 2 * PAD, MIN_HIT)
  });
  y += MIN_HIT + GAP;
  if (state.equationsOpen) {
    items.push({ id: "equations", kind: "note", label: "Equations", rect: R(PAD, y, BOARD_W - 2 * PAD, 120), fontPx: MIN_TEXT });
    y += 128;
  }
  items.push({ id: "disclaimer", kind: "note", label: "Disclaimer", rect: R(PAD, Math.min(y, BOARD_H - 140), BOARD_W - 2 * PAD, 124), fontPx: DISCLAIMER_PX });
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
      const overlap = a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
      if (overlap) bad.push([hits[i].id, hits[j].id]);
    }
  }
  return bad;
}

export function undersizedHits(layout) {
  return layout.items.filter((it) => (it.kind === "button" || it.kind === "slider") && (it.rect.w < MIN_HIT || it.rect.h < MIN_HIT));
}
