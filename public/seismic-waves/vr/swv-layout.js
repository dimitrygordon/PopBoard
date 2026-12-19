// Hit rectangles and typography constants for Quest 3S world-space CanvasTexture boards.
// Enforces >= 72 px titles, >= 56 px body/button labels, >= 112 px button heights, >= 16 px gutters.

export const CONSOLE_WIDTH = 1024;
export const CONSOLE_HEIGHT = 768;
export const BOARD_WIDTH = 1024;
export const BOARD_HEIGHT = 768;

export const HUD_TYPOGRAPHY = Object.freeze({
  titlePx: 72,
  bodyPx: 56,
  buttonPx: 56,
  captionPx: 44,
  minButtonWidthPx: 112,
  minButtonHeightPx: 112,
  gutterPx: 16,
});

// 4 rows of >= 112 px tall buttons with 16 px gutters inside 1024 x 768 console
export const CONSOLE_BUTTONS = Object.freeze([
  // Row 1: Focal Depth (y = 148..264, h = 116)
  Object.freeze({ id: "depth_10", label: "10 km", x: 32, y: 148, w: 308, h: 116 }),
  Object.freeze({ id: "depth_150", label: "150 km", x: 358, y: 148, w: 308, h: 116 }),
  Object.freeze({ id: "depth_600", label: "600 km", x: 684, y: 148, w: 308, h: 116 }),

  // Row 2: Wave Display + PKIKP (y = 284..400, h = 116)
  Object.freeze({ id: "wave_both", label: "Both", x: 32, y: 284, w: 226, h: 116 }),
  Object.freeze({ id: "wave_P", label: "P Only", x: 276, y: 284, w: 226, h: 116 }),
  Object.freeze({ id: "wave_S", label: "S Only", x: 520, y: 284, w: 226, h: 116 }),
  Object.freeze({ id: "toggle_pkikp", label: "PKIKP", x: 764, y: 284, w: 228, h: 116 }),

  // Row 3: Quake Trigger, Play/Pause, Drill Kola (y = 420..536, h = 116)
  Object.freeze({ id: "trigger", label: "Quake", x: 32, y: 420, w: 308, h: 116 }),
  Object.freeze({ id: "play_pause", label: "Play", x: 358, y: 420, w: 308, h: 116 }),
  Object.freeze({ id: "drill", label: "Drill", x: 684, y: 420, w: 308, h: 116 }),

  // Row 4: Mode & Seated/Standing Height (y = 556..672, h = 116)
  Object.freeze({ id: "cycle_mode", label: "Mode", x: 32, y: 556, w: 470, h: 116 }),
  Object.freeze({ id: "toggle_height", label: "Height", x: 522, y: 556, w: 470, h: 116 }),
]);

/** Hit-test UV coordinates (u in [0,1], v in [0,1], Three.js bottom-up v) against console buttons. */
export function hitTestConsoleUV(u, v) {
  const px = u * CONSOLE_WIDTH;
  const py = (1 - v) * CONSOLE_HEIGHT;
  for (const btn of CONSOLE_BUTTONS) {
    if (px >= btn.x && px <= btn.x + btn.w && py >= btn.y && py <= btn.y + btn.h) {
      return btn;
    }
  }
  return null;
}
