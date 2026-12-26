// Spectra VR HUD layout. Quest 3S floors: text >= 56 px, hits >= 112 px, zero overlap.

export const MIN_TEXT = 56;
export const MIN_HIT = 112;
export const CONSOLE_W = 1024;
export const CONSOLE_H = 768;
export const BOARD_W = 1280;
export const BOARD_H = 800;
export const DRAW_CALL_BUDGET = 80;
export const TRIANGLE_BUDGET = 50000;
export const SNAP_TURN_DEG = 30;
export const ALLOW_SMOOTH_YAW = false;
export const PANEL_PAD = 36;

export function rectsOverlap(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

export function layoutHasOverlap(buttons) {
  for (let i = 0; i < buttons.length; i++) {
    for (let j = i + 1; j < buttons.length; j++) {
      if (rectsOverlap(buttons[i], buttons[j])) return true;
    }
  }
  return false;
}

export function layoutMeetsFloors(layout) {
  if (layout.fontPx < MIN_TEXT) return false;
  if (layout.captionPx < MIN_TEXT) return false;
  for (const b of layout.buttons) {
    if (b.w < MIN_HIT || b.h < MIN_HIT) return false;
    if (b.x < PANEL_PAD || b.x + b.w > layout.width - PANEL_PAD) return false;
    if (b.y + b.h > layout.height - PANEL_PAD) return false;
  }
  return !layoutHasOverlap(layout.buttons);
}

function btn(id, label, x, y, w = 180, h = 112) {
  return { id, label, x, y, w, h };
}

export function layoutConsole(state = {}) {
  const page = state.consolePage || "main";
  const buttons = [
    btn("page-main", "Main", 36, 88, 200, 112),
    btn("page-elem", "Gases", 252, 88, 200, 112),
    btn("eq-toggle", state.equationsOpen ? "Hide eqs" : "Eqs", 688, 88, 300, 112),
  ];
  if (page === "main") {
    buttons.push(btn("mode-continuous", "Cont", 36, 216, 176, 112));
    buttons.push(btn("mode-emission", "Emit", 228, 216, 176, 112));
    buttons.push(btn("mode-absorption", "Abs", 420, 216, 180, 112));
    buttons.push(btn("mode-workbench", "Work", 616, 216, 176, 112));
    buttons.push(btn("mode-mystery", "Find", 808, 216, 180, 112));
    buttons.push(btn("optic-grating", "Grate", 36, 344, 200, 112));
    buttons.push(btn("optic-prism", "Prism", 252, 344, 180, 112));
    buttons.push(btn("T-down", "T -", 448, 344, 128, 112));
    buttons.push(btn("T-up", "T +", 592, 344, 128, 112));
    buttons.push(btn("z-down", "z -", 736, 344, 120, 112));
    buttons.push(btn("z-up", "z +", 872, 344, 116, 112));
    buttons.push(btn("view-1", "V1", 36, 472, 140, 112));
    buttons.push(btn("view-2", "V2", 192, 472, 140, 112));
    buttons.push(btn("view-3", "V3", 348, 472, 140, 112));
    buttons.push(btn("chamber", state.chamberIn ? "In" : "Out", 504, 472, 140, 112));
    buttons.push(btn("check", "Check", 660, 472, 200, 112));
    buttons.push(btn("balmer-3", "3-2 Ha", 36, 600, 220, 112));
    buttons.push(btn("balmer-4", "4-2 Hb", 272, 600, 220, 112));
    buttons.push(btn("balmer-5", "5-2 Hg", 508, 600, 220, 112));
    buttons.push(btn("balmer-6", "6-2 Hd", 744, 600, 244, 112));
  } else {
    ["H", "He", "Na", "Ca", "Mg", "Fe", "Ne"].forEach((el, i) => {
      const col = i % 4;
      const row = Math.floor(i / 4);
      buttons.push(btn("el-" + el, el, 36 + col * 240, 216 + row * 128, 224, 112));
    });
    buttons.push(btn("zoom-full", "380-750", 36, 488, 240, 112));
    buttons.push(btn("axis-nm", "nm axis", 292, 488, 220, 112));
    buttons.push(btn("axis-ev", "eV axis", 528, 488, 220, 112));
  }
  return {
    width: CONSOLE_W,
    height: CONSOLE_H,
    fontPx: MIN_TEXT,
    titlePx: 68,
    captionPx: 56,
    buttons,
    equationsOpen: !!state.equationsOpen,
  };
}

export function layoutBoard() {
  return { width: BOARD_W, height: BOARD_H, fontPx: MIN_TEXT, titlePx: 68, captionPx: 56, buttons: [] };
}

export function hitTest(layout, x, y) {
  for (const b of layout.buttons) {
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return b;
  }
  return null;
}
