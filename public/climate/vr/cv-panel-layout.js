// Planetary Climate VR: pure HUD layout. Hit rectangles and font constants for unit tests.

export const MIN_TEXT = 56;
export const MIN_HIT = 112;
export const CON_W = 1024;
export const CON_H = 768;
export const BOARD_W = 1024;
export const BOARD_H = 768;
export const TITLE_PX = 64;
export const BODY_PX = 56;
export const PAD = 20;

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
  it({ id: "title", kind: "title", rect: R(PAD, 12, 984, 68), label: "Planetary Climate", fontPx: TITLE_PX });

  [
    ["modeEnergy", "Energy"],
    ["modeGH", "Greenhouse"],
    ["modeCompare", "Compare 4"],
    ["modeFb", "Feedbacks"]
  ].forEach((pair, i) => {
    it({ id: pair[0], kind: "button", rect: R(PAD + i * 248, 84, 236, MIN_HIT), label: pair[1], fontPx: BODY_PX });
  });

  [
    ["mercury", "Mercury"],
    ["venus", "Venus"],
    ["earth", "Earth"],
    ["mars", "Mars"]
  ].forEach((pair, i) => {
    it({ id: pair[0], kind: "chip", rect: R(PAD + i * 248, 208, 236, MIN_HIT), label: pair[1], fontPx: BODY_PX });
  });

  [
    ["atm", "Atm ON/OFF"],
    ["ice", "Ice Feedback"],
    ["view", "Viewpoint"],
    ["eq", "Equations"]
  ].forEach((pair, i) => {
    it({ id: pair[0], kind: "button", rect: R(PAD + i * 248, 332, 236, MIN_HIT), label: pair[1], fontPx: BODY_PX });
  });

  it({ id: "s1Label", kind: "label", rect: R(PAD, 452, 984, 56), label: "Bond Albedo A", fontPx: BODY_PX });
  it({ id: "slider1", kind: "slider", rect: R(72, 508, 880, MIN_HIT), label: "Albedo", fontPx: BODY_PX });
  it({ id: "slider2", kind: "slider", rect: R(72, 636, 880, MIN_HIT), label: "Greenhouse eps", fontPx: BODY_PX });

  return { width: CON_W, height: CON_H, items, minText: MIN_TEXT, minHit: MIN_HIT };
}

export function boardLayout(state = {}) {
  const items = [];
  const it = (o) => { items.push(o); return o; };
  it({ id: "title", kind: "title", rect: R(PAD, 12, 984, 68), label: "Energy Budget", fontPx: TITLE_PX });
  it({ id: "ts", kind: "readout", rect: R(PAD, 92, 984, 60), label: "Surface Temp", fontPx: BODY_PX });
  it({ id: "te", kind: "readout", rect: R(PAD, 156, 984, 60), label: "Equilibrium Temp", fontPx: BODY_PX });
  it({ id: "water", kind: "readout", rect: R(PAD, 220, 984, 60), label: "Water State", fontPx: BODY_PX });
  it({ id: "bars", kind: "readout", rect: R(PAD, 284, 984, 60), label: "Absorbed vs IR", fontPx: BODY_PX });
  if (state.showEquations) {
    it({ id: "eqTe", kind: "readout", rect: R(PAD, 360, 984, 60), label: "T_eq = [S(1-A)/(4 sigma)]^(1/4)", fontPx: BODY_PX });
    it({ id: "eqTs", kind: "readout", rect: R(PAD, 424, 984, 60), label: "T_s = T_eq [2/(2-eps)]^(1/4)", fontPx: BODY_PX });
    it({ id: "eqF", kind: "readout", rect: R(PAD, 488, 984, 60), label: "dF = 5.35 ln(C/280)", fontPx: BODY_PX });
    it({ id: "eqL", kind: "readout", rect: R(PAD, 552, 984, 60), label: "lambda = -1.16 (AR6 total)", fontPx: BODY_PX });
  }
  it({
    id: "scale",
    kind: "footer",
    rect: R(PAD, 688, 984, 64),
    label: "PLANET AND SHELL NOT TO SCALE | 1-LAYER MODEL",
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
