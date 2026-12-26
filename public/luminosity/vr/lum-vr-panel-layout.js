// Luminosity VR HUD layout. Quest 3S floors: text >= 56 px, hits >= 112 px, zero overlap.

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
export const HUD_REDRAW_HZ = 15;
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
    if (b.x < PANEL_PAD || b.y < 80 || b.x + b.w > layout.width - PANEL_PAD) return false;
    if (b.y + b.h > layout.height - PANEL_PAD) return false;
  }
  return !layoutHasOverlap(layout.buttons);
}

function btn(id, label, x, y, w = 180, h = 112) {
  return { id, label, x, y, w, h };
}

export function layoutConsole(state = {}) {
  const page = state.consolePage || "main";
  const buttons = [];
  buttons.push(btn("page-main", "Main", 36, 88, 200, 112));
  buttons.push(btn("page-stars", "Stars", 252, 88, 200, 112));
  buttons.push(btn("eq-toggle", state.equationsOpen ? "Hide eqs" : "Eqs", 688, 88, 300, 112));

  if (page === "main") {
    buttons.push(btn("mode-shell", "Shell", 36, 216, 200, 112));
    buttons.push(btn("mode-builder", "Build", 252, 216, 220, 112));
    buttons.push(btn("mode-compare", "Compare", 488, 216, 240, 112));
    buttons.push(btn("dist-half", "1/2 d", 36, 344, 176, 112));
    buttons.push(btn("dist-1x", "1 d", 228, 344, 140, 112));
    buttons.push(btn("dist-2x", "2 d", 384, 344, 140, 112));
    buttons.push(btn("dist-3x", "3 d", 540, 344, 140, 112));
    buttons.push(btn("dist-10pc", "10 pc", 696, 344, 180, 112));
    buttons.push(btn("L-down", "L -", 36, 472, 148, 112));
    buttons.push(btn("L-up", "L +", 200, 472, 148, 112));
    buttons.push(btn("d-down", "d -", 364, 472, 148, 112));
    buttons.push(btn("d-up", "d +", 528, 472, 148, 112));
    buttons.push(btn("A-down", "A -", 692, 472, 140, 112));
    buttons.push(btn("A-up", "A +", 848, 472, 140, 112));
    buttons.push(btn("view-1", "View 1", 36, 600, 220, 112));
    buttons.push(btn("view-2", "View 2", 272, 600, 220, 112));
    buttons.push(btn("view-3", "View 3", 508, 600, 220, 112));
    buttons.push(btn("graph-scale", state.graphLog ? "Log" : "Linear", 744, 600, 244, 112));
  } else {
    const names = [
      ["preset-sirius", "Sirius"],
      ["preset-vega", "Vega"],
      ["preset-sun", "Sun"],
      ["preset-proxima", "Proxima"],
      ["preset-betelgeuse", "Betel."],
      ["preset-rigel", "Rigel"],
      ["preset-deneb", "Deneb"],
    ];
    names.forEach((n, i) => {
      const col = i % 3;
      const row = Math.floor(i / 3);
      buttons.push(btn(n[0], n[1], 36 + col * 320, 208 + row * 128, 304, 112));
    });
    buttons.push(btn("R-down", "R -", 36, 600, 148, 112));
    buttons.push(btn("R-up", "R +", 200, 600, 148, 112));
    buttons.push(btn("T-down", "T -", 364, 600, 148, 112));
    buttons.push(btn("T-up", "T +", 528, 600, 148, 112));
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
  return {
    width: BOARD_W,
    height: BOARD_H,
    fontPx: MIN_TEXT,
    titlePx: 68,
    captionPx: 56,
    buttons: [],
    plot: { x: 860, y: 88, w: 384, h: 280 },
    textMaxW: 800,
  };
}

export function hitTest(layout, x, y) {
  for (const b of layout.buttons) {
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return b;
  }
  return null;
}
