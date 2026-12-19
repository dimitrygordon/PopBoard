// Dark Obsidian Cosmic Gallery design tokens by 2LEO (visual-brief/tokens.json, v1.0.0).
// Every color, frame, environment, HUD, motion, and type value lives here and is mirrored to CSS
// custom properties by applyThemeTokens(), so design updates land in one module.
// Colorblind-safe: luminance contrast plus blue, cyan, amber, ivory. State is NEVER shown by red
// versus green; every state pairs color with shape, icon, label, or position.

export const COLORS = Object.freeze({
  obsidianVoid: "#03050A",
  obsidianDeep: "#05080F",
  obsidianHorizon: "#0A0F1A",
  floor: "#04060B",
  floorPool: "rgba(92,225,242,0.06)",
  panel: "#0A0F18",
  panelGlass: "rgba(10,15,24,0.90)",
  panelSolid: "#0A0F18",
  panelRaised: "#121A27",
  line: "#1B2636",
  panelBorder: "rgba(140,194,255,0.22)",
  ivory: "#F4F1E8",
  ivoryRim: "#EAFBFF",
  mist: "#C6D0DC",
  muted: "#8B98A9",
  skyBlue: "#8CC2FF",
  cyan: "#5CE1F2",
  cyanBright: "#9FEFFF",
  amber: "#FFC15A",
  amberSoft: "#FFF4DE",
  inkOnCyan: "#04181D",
  inkOnAmber: "#3A2506",
  backing: "#070A10",
  starCool: "#DDE9FF",
  starWarm: "#FFF1D6",
});

const hex = (h) => parseInt(h.slice(1), 16);

export const THEME_TOKENS = Object.freeze({
  "--nv-bg-obsidian": COLORS.obsidianVoid,
  "--nv-bg-deep": COLORS.obsidianDeep,
  "--nv-bg-horizon": COLORS.obsidianHorizon,
  "--nv-bg-gallery": COLORS.obsidianDeep,
  "--nv-surface": COLORS.panelGlass,
  "--nv-surface-strong": "rgba(10, 15, 24, 0.97)",
  "--nv-surface-solid": COLORS.panelSolid,
  "--nv-surface-raised": COLORS.panelRaised,
  "--nv-surface-hover": COLORS.panelRaised,
  "--nv-line": COLORS.line,
  "--nv-border": COLORS.panelBorder,
  "--nv-border-strong": "rgba(140, 194, 255, 0.55)",
  "--nv-text-primary": COLORS.ivory,
  "--nv-text-secondary": COLORS.mist,
  "--nv-text-muted": COLORS.muted,
  "--nv-accent-sky": COLORS.skyBlue,
  "--nv-accent-cyan": COLORS.cyan,
  "--nv-accent-cyan-bright": COLORS.cyanBright,
  "--nv-accent-cyan-soft": "rgba(92, 225, 242, 0.16)",
  "--nv-accent-blue": COLORS.skyBlue,
  "--nv-accent-amber": COLORS.amber,
  "--nv-accent-amber-soft": "rgba(255, 193, 90, 0.14)",
  "--nv-accent-ivory": COLORS.ivoryRim,
  "--nv-ink-on-cyan": COLORS.inkOnCyan,
  "--nv-ink-on-amber": COLORS.inkOnAmber,
  "--nv-focus-ring": COLORS.ivoryRim,
  "--nv-shadow": "0 16px 44px rgba(0, 0, 0, 0.62)",
  "--nv-radius-panel": "20px",
  "--nv-radius-shelf": "26px",
  "--nv-radius-pill": "999px",
  "--nv-radius-chip": "14px",
  "--nv-radius-card": "12px",
  "--nv-ease": "cubic-bezier(0.2, 0.8, 0.2, 1)",
  "--nv-hover-ms": "120ms",
  "--nv-press-ms": "80ms",
  "--nv-panel-open-ms": "220ms",
  "--nv-panel-close-ms": "180ms",
  "--nv-drawer-ms": "260ms",
  "--nv-font-sans": "Inter, 'Segoe UI', Roboto, system-ui, -apple-system, sans-serif",
  "--nv-font-mono": "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
});

// VR canvas texture type scale (2LEO brief section 4.3). 56 px is the hard floor on a 2048 px canvas.
export const VR_TYPE = Object.freeze({
  display: { px: 88, weight: 700 },
  heading: { px: 72, weight: 700 },
  body: { px: 60, weight: 500 },
  label: { px: 56, weight: 600 },
  minimumPx: 56,
  referenceWidthPx: 2048,
  lineHeight: 1.25,
  canvasScale: 2,
});

/** Font size in canvas px for a VR text level, scaled to the canvas width, never below the 56 px floor ratio. */
export function vrFontPx(level, canvasWidthPx = VR_TYPE.referenceWidthPx) {
  const base = (VR_TYPE[level] || VR_TYPE.label).px;
  const scaled = base * (canvasWidthPx / VR_TYPE.referenceWidthPx);
  const floor = VR_TYPE.minimumPx * (canvasWidthPx / VR_TYPE.referenceWidthPx);
  return Math.max(floor, scaled);
}

// Texture settings for any canvas-texture panel (2LEO crispness guidelines).
export function applyPanelTextureSettings(THREE, tex, renderer) {
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  const maxAniso = renderer && renderer.capabilities ? renderer.capabilities.getMaxAnisotropy() : 8;
  tex.anisotropy = Math.min(8, maxAniso || 8);
  tex.needsUpdate = true;
  return tex;
}

export const FRAME_PARAMS = Object.freeze({
  backdropHex: hex(COLORS.obsidianVoid),
  backdropCss: COLORS.obsidianVoid,
  // Dark bevel backing: 0.10 m beyond the image, 0.03 m behind it
  backingColorHex: hex(COLORS.backing),
  backingBorderM: 0.10,
  backingOffsetM: 0.03,
  backingOpacityGallery: 1.0,
  backingOpacityPassthrough: 0.85,
  // Luminous rim: 0.028 m band, 0.004 m gap outside the image
  rimColorHex: hex(COLORS.cyanBright),
  rimWidthM: 0.028,
  rimGapM: 0.004,
  rimOpacity: 0.95,
  rimOpacityPassthrough: 1.0,
  // 4-stop ivory-to-cyan glow, 0.26 m, additive
  glowWidthM: 0.26,
  glowIntensity: 0.75,
  glowHoverBoost: 1.15,
  glowFalloffPower: 2.2,
  glowEndFadeFraction: 0.1,
  glowStops: Object.freeze([
    { at: 0.0, color: COLORS.ivoryRim, alpha: 0.90 },
    { at: 0.35, color: COLORS.cyanBright, alpha: 0.55 },
    { at: 0.70, color: COLORS.cyan, alpha: 0.22 },
    { at: 1.0, color: COLORS.cyan, alpha: 0.0 },
  ]),
  // Environment
  domeRadiusM: 40,
  domeStops: Object.freeze([
    { at: 0.0, color: COLORS.obsidianHorizon },
    { at: 0.55, color: COLORS.obsidianDeep },
    { at: 1.0, color: COLORS.obsidianVoid },
  ]),
  starCount: 1400,
  starCountFallback: 700,
  starSizePx: 1.0,
  starOpacity: 0.55,
  starCoolHex: hex(COLORS.starCool),
  starWarmHex: hex(COLORS.starWarm),
  starWarmFraction: 0.15,
  floorColorHex: hex(COLORS.floor),
  floorPoolColorHex: hex(COLORS.cyan),
  floorPoolRadiusM: 3.0,
  floorPoolOpacity: 0.06,
  vignetteStrength: 0.25,
  vignetteStart: 0.65,
  passthroughMinBottomM: 0.3,
  crossfadeMs: 300,
});

export const MOTION = Object.freeze({
  hoverMs: 120, pressMs: 80, panelOpenMs: 220, panelCloseMs: 180,
  curveDampingMs: 90, imageCrossfadeMs: 300, drawerMs: 260,
});

export function applyThemeTokens(root = typeof document !== "undefined" ? document.documentElement : null, overrides = {}) {
  if (!root || !root.style) return;
  const merged = { ...THEME_TOKENS, ...overrides };
  for (const [k, v] of Object.entries(merged)) {
    root.style.setProperty(k, v);
  }
}
