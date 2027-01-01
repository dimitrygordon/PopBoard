// VR hit rects and layout constants. Pure data, no DOM.

export const MODULE_ID = "rock-cycle";
export const TITLE_PX = 72;
export const BODY_PX = 56;
export const BUTTON_PX = 112;
export const GUTTER_PX = 32;
export const CONSOLE_W = 1024;
export const CONSOLE_H = 2048;
export const BOARD_W = 2048;
export const BOARD_H = 1152;
export const WEB_W = 1600;
export const WEB_H = 1100;
export const SHELF_LABEL_MAX_M = 0.42;
export const SHELF_LABEL_H_M = 0.11;
export const DIORAMA_RADIUS_M = 1.4;
export const SEATED_Y = 0.95;
export const STANDING_Y = 1.25;
export const SNAP_TURN_DEG = 30;
export const ALLOW_SMOOTH_YAW = false;
export const ALLOW_SMOOTH_PITCH = false;
export const MAX_DRAW_CALLS = 80;
export const MAX_TRIANGLES = 50000;
export const LIVE_PAINT_HZ = 4;
export const LIVE_PAINT_MS = 1000 / LIVE_PAINT_HZ;
export const CRYSTAL_CAP = 600;
export const SEDIMENT_CAP = 400;

export const VIEWPOINTS = Object.freeze([
  { id: "desk", label: "Desk", position: [0, 0, 1.15], yawDeg: 0 },
  { id: "left", label: "Left", position: [-0.35, 0, 1.05], yawDeg: 18 },
  { id: "right", label: "Right", position: [0.35, 0, 1.05], yawDeg: -18 },
]);

export function wrapText(measure, text, maxW) {
  const words = String(text || "").split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = "";
  for (const word of words) {
    const next = cur ? cur + " " + word : word;
    if (!cur || measure(next) <= maxW) cur = next;
    else {
      lines.push(cur);
      cur = word;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

function rect(x, y, w, h) {
  return { x, y, w, h };
}

export function consoleButtons(page = "forge", labStep = 0) {
  const items = [];
  const pad = GUTTER_PX;
  const inner = CONSOLE_W - pad * 2;
  const colW = (inner - GUTTER_PX) / 2;
  let y = pad;
  items.push({ kind: "title", id: "title", label: "Rock Cycle Forge", rect: rect(pad, y, inner, TITLE_PX + 8) });
  y += TITLE_PX + 8 + GUTTER_PX;
  const tabW = (inner - 2 * GUTTER_PX) / 3;
  items.push({ kind: "button", id: "page:forge", label: "Forge", on: page === "forge", rect: rect(pad, y, tabW, BUTTON_PX) });
  items.push({ kind: "button", id: "page:lab", label: "Lab", on: page === "lab", rect: rect(pad + tabW + GUTTER_PX, y, tabW, BUTTON_PX) });
  items.push({ kind: "button", id: "page:comfort", label: "Comfort", on: page === "comfort", rect: rect(pad + 2 * (tabW + GUTTER_PX), y, tabW, BUTTON_PX) });
  y += BUTTON_PX + GUTTER_PX;

  if (page === "lab") {
    const step = Math.max(0, Math.min(4, Math.trunc(Number(labStep) || 0)));
    let rows;
    if (step === 0) {
      rows = [
        [{ id: "lab:predict:granite", label: "Granite slower" }, { id: "lab:predict:basalt", label: "Basalt slower" }],
        [{ id: "lab:why:slow", label: "Cooled slowly" }, { id: "lab:why:fast", label: "Cooled quickly" }],
        [{ id: "lab:next", label: "Next lab step" }, { id: "page:forge", label: "Open Forge" }],
      ];
    } else if (step === 1) {
      rows = [
        [{ id: "lab:size:cooling", label: "Size: cooling" }, { id: "lab:size:color", label: "Size: color" }],
        [{ id: "lab:color:composition", label: "Color: composition" }, { id: "lab:color:cooling", label: "Color: cooling" }],
        [{ id: "lab:next", label: "Next lab step" }, { id: "page:forge", label: "Open Forge" }],
      ];
    } else if (step === 2) {
      rows = [
        [{ id: "lab:marble:yes", label: "Marble: Yes" }, { id: "lab:marble:no", label: "Marble: No" }],
        [{ id: "lab:next", label: "Next lab step" }, { id: "page:forge", label: "Open Forge" }],
      ];
    } else if (step === 3) {
      rows = [
        [{ id: "circle", label: "Classic circle" }, { id: "lab:next", label: "Next lab step" }],
        [{ id: "shelf:0", label: "Save shelf 1" }, { id: "shelf:1", label: "Save shelf 2" }],
      ];
    } else {
      rows = [
        [{ id: "exit:got", label: "Got It" }, { id: "exit:there", label: "Getting There" }],
        [{ id: "exit:stuck", label: "Got Stuck" }, { id: "lab:status", label: "Lab status" }],
      ];
    }
    for (const row of rows) {
      items.push({ kind: "button", id: row[0].id, label: row[0].label, rect: rect(pad, y, colW, BUTTON_PX) });
      items.push({ kind: "button", id: row[1].id, label: row[1].label, rect: rect(pad + colW + GUTTER_PX, y, colW, BUTTON_PX) });
      y += BUTTON_PX + GUTTER_PX;
    }
    return { width: CONSOLE_W, height: CONSOLE_H, items, page, labStep: step };
  }

  if (page === "comfort") {
    const rows = [
      [{ id: "snap:-30", label: "-30 deg" }, { id: "snap:30", label: "+30 deg" }],
      [{ id: "height", label: "Seat or stand" }, { id: "recenter", label: "Recenter" }],
      [{ id: "shelf:0", label: "Save shelf 1" }, { id: "shelf:1", label: "Save shelf 2" }],
      [{ id: "shelf:2", label: "Save shelf 3" }, { id: "circle", label: "Classic circle" }],
    ];
    for (const row of rows) {
      items.push({ kind: "button", id: row[0].id, label: row[0].label, rect: rect(pad, y, colW, BUTTON_PX) });
      items.push({ kind: "button", id: row[1].id, label: row[1].label, rect: rect(pad + colW + GUTTER_PX, y, colW, BUTTON_PX) });
      y += BUTTON_PX + GUTTER_PX;
    }
    return { width: CONSOLE_W, height: CONSOLE_H, items, page };
  }

  const processes = [
    [{ id: "melt", label: "Melt" }, { id: "cool", label: "Cool" }],
    [{ id: "weather", label: "Weather" }, { id: "lithify", label: "Lithify" }],
    [{ id: "metamorphose", label: "Metamorphose" }, { id: "uplift", label: "Uplift" }],
  ];
  for (const row of processes) {
    items.push({ kind: "button", id: row[0].id, label: row[0].label, rect: rect(pad, y, colW, BUTTON_PX) });
    items.push({ kind: "button", id: row[1].id, label: row[1].label, rect: rect(pad + colW + GUTTER_PX, y, colW, BUTTON_PX) });
    y += BUTTON_PX + GUTTER_PX;
  }
  items.push({ kind: "slider", id: "temp", label: "Temperature", rect: rect(pad, y, inner, BUTTON_PX) });
  y += BUTTON_PX + GUTTER_PX;
  items.push({ kind: "slider", id: "depth", label: "Depth", rect: rect(pad, y, inner, BUTTON_PX) });
  y += BUTTON_PX + GUTTER_PX;
  const comps = [
    [{ id: "comp:felsic", label: "Felsic" }, { id: "comp:mafic", label: "Mafic" }],
    [{ id: "comp:intermediate", label: "Intermediate" }, { id: "water", label: "Water" }],
    [{ id: "cool:deep", label: "Slow deep" }, { id: "cool:shallow", label: "Shallow" }],
    [{ id: "cool:volcanic", label: "Volcanic" }, { id: "cool:quench", label: "Quench" }],
    [{ id: "gas", label: "Gas" }, { id: "sed:sand", label: "Sand" }],
    [{ id: "sed:mud", label: "Mud" }, { id: "sed:lime", label: "Lime mud" }],
  ];
  for (const row of comps) {
    items.push({ kind: "button", id: row[0].id, label: row[0].label, rect: rect(pad, y, colW, BUTTON_PX) });
    items.push({ kind: "button", id: row[1].id, label: row[1].label, rect: rect(pad + colW + GUTTER_PX, y, colW, BUTTON_PX) });
    y += BUTTON_PX + GUTTER_PX;
  }
  return { width: CONSOLE_W, height: CONSOLE_H, items, page };
}

export function hitTest(layout, x, y) {
  for (const it of layout.items) {
    const r = it.rect;
    if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return it;
  }
  return null;
}

export function sliderValue(item, x) {
  const t = (x - item.rect.x) / item.rect.w;
  return Math.max(0, Math.min(1, t));
}

export function assertLayoutFloors(layout = consoleButtons("forge")) {
  const buttons = layout.items.filter((it) => it.kind === "button" || it.kind === "slider");
  const short = buttons.filter((it) => it.rect.h < BUTTON_PX);
  return {
    titlePx: TITLE_PX,
    bodyPx: BODY_PX,
    buttonPx: BUTTON_PX,
    gutterPx: GUTTER_PX,
    buttonCount: buttons.length,
    shortButtons: short.length,
    ok: TITLE_PX >= 72 && BODY_PX >= 56 && BUTTON_PX >= 112 && GUTTER_PX === 32 && short.length === 0,
  };
}
