// Colorblind-safe Okabe-Ito palette tokens and WCAG contrast helpers for Quest 3S VR HUDs.

export const OKABE_ITO = Object.freeze({
  black: "#000000",
  orange: "#E69F00",
  skyBlue: "#56B4E9",
  bluishGreen: "#009E73",
  yellow: "#F0E442",
  blue: "#0072B2",
  vermillion: "#D55E00",
  reddishPurple: "#CC79A7",
});

export const VR_HUD_PALETTE = Object.freeze({
  // Aligned to the PopBoard VR shared design tokens (Leo / 2LEO, Dec 2026).
  voidBg: "#0B1018",
  panelBg: "#131B26",
  panelSurface: "#1C2736",
  borderSubtle: "#33465E",
  panelBorder: OKABE_ITO.skyBlue,
  textPrimary: "#F4EFE6",
  textMuted: "#B9C4D4",
  textOnAccent: "#0B1018",
  focus: OKABE_ITO.yellow,
  active: "#E6A82E",
  activeText: "#0B1018",
  pressed: "#C98E1C",
  hover: "#243447",
  disabledBg: "#141A22",
  disabledBorder: "#26303D",
  disabledText: "#6E7B8B",
  safeZone: OKABE_ITO.bluishGreen,
  warning: OKABE_ITO.orange,
  danger: OKABE_ITO.vermillion,
  dangerBg: "#2A1B18",
  dangerHover: "#42261E",
  ray: "#CFE0FF",
  cursorDot: "#E6A82E",
  cursorRing: "#F4EFE6",
  handJoint: "#E8EDF5",
  // Legacy aliases kept for existing callers.
  bg: "#0B1018",
  text: "#F4EFE6",
});

/**
 * Button state matrix from the shared tokens. Every state differs by fill AND border
 * weight or shape, never by red vs green alone.
 */
export const VR_BUTTON_STATES = Object.freeze({
  off: Object.freeze({ fill: "#1C2736", border: "#33465E", borderPx: 2, text: "#F4EFE6", weight: 600 }),
  hover: Object.freeze({ fill: "#243447", border: "#56B4E9", borderPx: 4, text: "#F4EFE6", weight: 600 }),
  active: Object.freeze({ fill: "#E6A82E", border: "#F0E442", borderPx: 4, text: "#0B1018", weight: 700 }),
  pressed: Object.freeze({ fill: "#C98E1C", border: "#F4EFE6", borderPx: 4, text: "#0B1018", weight: 700, scale: 0.97 }),
  danger: Object.freeze({ fill: "#2A1B18", border: "#D55E00", borderPx: 3, text: "#F4EFE6", weight: 600 }),
  disabled: Object.freeze({ fill: "#141A22", border: "#26303D", borderPx: 2, text: "#6E7B8B", weight: 600, opacity: 0.4 }),
});

export const SERIES_COLORS = Object.freeze([
  OKABE_ITO.skyBlue,
  OKABE_ITO.orange,
  OKABE_ITO.bluishGreen,
  OKABE_ITO.yellow,
  OKABE_ITO.vermillion,
  OKABE_ITO.reddishPurple,
  OKABE_ITO.blue,
]);

/** Convert a #RRGGBB hex string to a 24-bit integer (0xRRGGBB) for Three.js materials. */
export function hexToInt(hex) {
  const clean = String(hex).trim().replace(/^#/, "");
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) {
    throw new Error("Invalid 6-digit hex color: " + hex);
  }
  return parseInt(clean, 16);
}

/** Convert a #RRGGBB hex string to normalized RGB channels in [0, 1]. */
export function hexToRgb(hex) {
  const n = hexToInt(hex);
  return {
    r: ((n >> 16) & 0xff) / 255,
    g: ((n >> 8) & 0xff) / 255,
    b: (n & 0xff) / 255,
  };
}

function mapToHexInts(obj) {
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    out[k] = hexToInt(v);
  }
  return Object.freeze(out);
}

export const OKABE_ITO_HEX = mapToHexInts(OKABE_ITO);
export const VR_HUD_HEX = mapToHexInts(VR_HUD_PALETTE);
export const SERIES_COLORS_HEX = Object.freeze(SERIES_COLORS.map(hexToInt));

function srgbToLinear(c) {
  return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

/** WCAG 2.1 relative luminance for a #RRGGBB color. */
export function relativeLuminance(hex) {
  const { r, g, b } = hexToRgb(hex);
  return 0.2126 * srgbToLinear(r) + 0.7152 * srgbToLinear(g) + 0.0722 * srgbToLinear(b);
}

/** WCAG 2.1 contrast ratio between two #RRGGBB colors (range 1 to 21). */
export function contrastRatio(hexA, hexB) {
  const lumA = relativeLuminance(hexA);
  const lumB = relativeLuminance(hexB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

/** Returns true if contrast ratio meets WCAG AAA (>= 7.0) for normal text. */
export function meetsAAA(hexA, hexB) {
  return contrastRatio(hexA, hexB) >= 7.0;
}

/** Returns true if contrast ratio meets WCAG AA (>= 4.5) for normal text. */
export function meetsAA(hexA, hexB) {
  return contrastRatio(hexA, hexB) >= 4.5;
}
