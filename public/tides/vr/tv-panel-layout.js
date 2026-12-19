// Lunar Tides VR: pure HUD layout. Hit rectangles and font constants for unit tests.

export const MIN_TEXT = 56;
export const MIN_HIT = 112;
export const CON_W = 1024;
export const CON_H = 768;
export const BOARD_W = 1024;
export const BOARD_H = 768;
export const TITLE_PX = 64;
export const BODY_PX = 56;
export const PAD = 20;
export const GAP = 12;

const R = (x, y, w, h) => ({ x, y, w, h });

function overlaps(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

export function hitItems(layout) {
  return layout.items.filter((it) => it.kind === "button" || it.kind === "slider" || it.kind === "chip");
}

export function findOverlaps(layout) {
  const hits = hitItems(layout);
  const pairs = [];
  for (let i = 0; i < hits.length; i++) {
    for (let j = i + 1; j < hits.length; j++) {
      if (overlaps(hits[i].rect, hits[j].rect)) pairs.push([hits[i].id, hits[j].id]);
    }
  }
  return pairs;
}

export function consoleLayout(state = {}) {
  const items = [];
  const it = (o) => { items.push(o); return o; };
  it({ id: "title", kind: "title", rect: R(PAD, 12, 984, 68), label: "Lunar Tides", fontPx: TITLE_PX });

  [
    ["play", state.playing ? "Pause" : "Play"],
    ["view", "View"],
    ["recenter", "Recenter"]
  ].forEach((pair, i) => {
    it({ id: pair[0], kind: "button", rect: R(PAD + i * 328, 84, 316, MIN_HIT), label: pair[1], fontPx: BODY_PX });
  });

  [
    ["springNew", "Spring New"],
    ["neap1", "Neap 1st"],
    ["springFull", "Spring Full"],
    ["neap3", "Neap 3rd"]
  ].forEach((pair, i) => {
    it({ id: pair[0], kind: "chip", rect: R(PAD + i * 248, 208, 236, MIN_HIT), label: pair[1], fontPx: BODY_PX });
  });

  [
    ["vec", "Vectors"],
    ["sun", "Sun"],
    ["split", "Split"],
    ["eq", "Equations"]
  ].forEach((pair, i) => {
    it({ id: pair[0], kind: "button", rect: R(PAD + i * 248, 332, 236, MIN_HIT), label: pair[1], fontPx: BODY_PX });
  });

  [
    ["stepTide", "+6h 12m"],
    ["stepDay", "+24h 50m"],
    ["coast", "Coast"]
  ].forEach((pair, i) => {
    it({ id: pair[0], kind: "button", rect: R(PAD + i * 328, 456, 316, MIN_HIT), label: pair[1], fontPx: BODY_PX });
  });

  it({ id: "distLabel", kind: "label", rect: R(PAD, 576, 984, 56), label: "Moon Distance 0.80x to 1.25x", fontPx: BODY_PX });
  it({ id: "dist", kind: "slider", rect: R(72, 632, 880, MIN_HIT), label: "Moon Distance", fontPx: BODY_PX });

  return { width: CON_W, height: CON_H, items, minText: MIN_TEXT, minHit: MIN_HIT };
}

export function boardLayout(state = {}) {
  const items = [];
  const it = (o) => { items.push(o); return o; };
  it({ id: "title", kind: "title", rect: R(PAD, 12, 984, 68), label: "Tide Graph", fontPx: TITLE_PX });
  it({ id: "graph", kind: "graph", rect: R(PAD, 88, 984, 220), label: "48 h sea level", fontPx: BODY_PX });
  it({ id: "regime", kind: "readout", rect: R(PAD, 320, 984, 60), label: "Tide Regime", fontPx: BODY_PX });
  it({ id: "height", kind: "readout", rect: R(PAD, 384, 984, 60), label: "Coastal Height", fontPx: BODY_PX });
  it({ id: "range", kind: "readout", rect: R(PAD, 448, 984, 60), label: "Daily Range", fontPx: BODY_PX });
  it({ id: "interval", kind: "readout", rect: R(PAD, 512, 984, 60), label: "High Tide Interval", fontPx: BODY_PX });
  if (state.showEquations) {
    it({ id: "eq", kind: "readout", rect: R(PAD, 576, 984, 56), label: "h = h_0 P_2, h_0 = 0.36 m", fontPx: BODY_PX });
  }
  it({
    id: "scale",
    kind: "footer",
    rect: R(PAD, 688, 984, 64),
    label: "BULGE EXAGGERATED ~10^6x | EQUILIBRIUM MODEL",
    fontPx: BODY_PX
  });
  return { width: BOARD_W, height: BOARD_H, items, minText: MIN_TEXT, minHit: MIN_HIT };
}

export function hitTest(layout, x, y) {
  for (const it of hitItems(layout)) {
    const r = it.rect;
    if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return it;
  }
  return null;
}
