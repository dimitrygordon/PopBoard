// Phases of the Moon VR: pure HUD layout. Hit rectangles and font constants for unit tests.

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

export function textItems(layout) {
  return layout.items.filter((it) => it.fontPx);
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
  it({ id: "title", kind: "title", rect: R(PAD, 16, 984, 72), label: "Moon Phases", fontPx: TITLE_PX });

  const row1 = [
    ["play", state.playing ? "Pause" : "Play"],
    ["view", "View"],
    ["recenter", "Recenter"]
  ];
  row1.forEach((pair, i) => {
    it({ id: pair[0], kind: "button", rect: R(PAD + i * 328, 96, 316, MIN_HIT), label: pair[1], fontPx: BODY_PX });
  });

  const chips = [
    ["phase:0", "New"], ["phase:45", "Wax Cres"], ["phase:90", "1st Qtr"], ["phase:135", "Wax Gib"],
    ["phase:180", "Full"], ["phase:225", "Wan Gib"], ["phase:270", "3rd Qtr"], ["phase:315", "Wan Cres"]
  ];
  chips.forEach((pair, i) => {
    const col = i % 4;
    const row = Math.floor(i / 4);
    it({
      id: pair[0],
      kind: "chip",
      rect: R(PAD + col * 248, 220 + row * 124, 236, MIN_HIT),
      label: pair[1],
      fontPx: BODY_PX
    });
  });

  const toggles = [
    ["sun", "Sun Rays"],
    ["shadow", "Shadow"],
    ["tilt", state.tiltExaggerated ? "Tilt 15" : "Tilt 5.1"],
    ["eq", "Equations"]
  ];
  toggles.forEach((pair, i) => {
    it({ id: pair[0], kind: "button", rect: R(PAD + i * 248, 472, 236, MIN_HIT), label: pair[1], fontPx: BODY_PX });
  });

  it({
    id: "nodeLabel",
    kind: "label",
    rect: R(PAD, 592, 984, 56),
    label: "Node Alignment",
    fontPx: BODY_PX
  });
  it({
    id: "node",
    kind: "slider",
    rect: R(72, 644, 880, MIN_HIT),
    label: "Node Alignment",
    fontPx: BODY_PX
  });

  return { width: CON_W, height: CON_H, items, minText: MIN_TEXT, minHit: MIN_HIT };
}

export function boardLayout(state = {}) {
  const items = [];
  const it = (o) => { items.push(o); return o; };
  it({ id: "title", kind: "title", rect: R(PAD, 16, 984, 72), label: "Live Science", fontPx: TITLE_PX });
  const rows = [
    ["phase", "Phase"],
    ["lit", "Illuminated"],
    ["theta", "Orbital Angle"],
    ["day", "Day of Cycle"],
    ["eclipse", "Eclipse Status"]
  ];
  rows.forEach((pair, i) => {
    it({ id: pair[0], kind: "readout", rect: R(PAD, 96 + i * 64, 984, 60), label: pair[1], fontPx: BODY_PX });
  });
  if (state.showEquations) {
    it({ id: "eqk", kind: "readout", rect: R(PAD, 424, 984, 60), label: "k = (1 - cos theta) / 2", fontPx: BODY_PX });
    it({ id: "eqp", kind: "readout", rect: R(PAD, 488, 984, 60), label: "P_syn 29.53 d  P_sid 27.32 d", fontPx: BODY_PX });
    it({ id: "eqz", kind: "readout", rect: R(PAD, 552, 984, 60), label: "z_M vs umbra R_u", fontPx: BODY_PX });
  }
  it({
    id: "scale",
    kind: "footer",
    rect: R(PAD, 688, 984, 60),
    label: "DIORAMA NOT TO SCALE (Dist 60 R_E compressed)",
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
