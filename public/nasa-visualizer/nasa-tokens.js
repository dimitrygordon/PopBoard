// Dark Obsidian Cosmic Gallery theme tokens, curved portrait frame params, and SVG icons.
// Designed as a clean swap boundary so 2LEO's style guide tokens and custom icons plug straight in.
// Colorblind-safe palette: luminance-separated obsidian/ivory base with cyan, blue, and amber accents.
// State is NEVER signaled by red versus green alone; every state pairs color with shape, icon, or label.

export const THEME_TOKENS = Object.freeze({
  "--nv-bg-obsidian": "#07090d",
  "--nv-bg-gallery": "#0b0f17",
  "--nv-surface": "rgba(15, 20, 30, 0.88)",
  "--nv-surface-strong": "rgba(12, 16, 25, 0.96)",
  "--nv-surface-hover": "rgba(26, 35, 52, 0.94)",
  "--nv-border": "rgba(148, 179, 214, 0.24)",
  "--nv-border-strong": "rgba(56, 189, 248, 0.58)",
  "--nv-text-primary": "#f3f6fb",
  "--nv-text-secondary": "#b7c4d8",
  "--nv-text-muted": "#8a9bb5",
  "--nv-accent-cyan": "#38bdf8",
  "--nv-accent-cyan-soft": "rgba(56, 189, 248, 0.16)",
  "--nv-accent-blue": "#60a5fa",
  "--nv-accent-amber": "#f59e0b",
  "--nv-accent-amber-soft": "rgba(245, 158, 11, 0.18)",
  "--nv-accent-ivory": "#fef3c7",
  "--nv-focus-ring": "#7dd3fc",
  "--nv-shadow": "0 14px 40px rgba(0, 0, 0, 0.58)",
  "--nv-radius-panel": "14px",
  "--nv-radius-pill": "999px",
  "--nv-font-sans": "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
  "--nv-font-mono": "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
});

export const FRAME_PARAMS = Object.freeze({
  backdropHex: 0x07090d,
  backdropCss: "#07090d",
  rimColorHex: 0x7dd3fc,
  rimEmissiveHex: 0x1e40af,
  rimThicknessM: 0.032,
  rimDepthM: 0.025,
  backingColorHex: 0x0b0f17,
  backingOpacityGallery: 0.92,
  backingOpacityPassthrough: 0.98,
  starCountDesktop: 900,
  starCountFallback: 350,
  starOpacity: 0.55,
  floorPoolRadiusM: 4.8,
  floorPoolOpacity: 0.18,
  passthroughMinBottomM: 0.3,
});

export const ICONS = Object.freeze({
  shelf: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="7" height="7" rx="1.5"/><rect x="14" y="4" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="6" rx="1.5"/><rect x="14" y="14" width="7" height="6" rx="1.5"/></svg>',
  search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
  compare: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="7" height="14" rx="1.5"/><rect x="14" y="5" width="7" height="14" rx="1.5"/><path d="M12 3v18"/></svg>',
  curve: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 15c3.5-4.5 14.5-4.5 18 0"/></svg>',
  zoom: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/><path d="M11 8v6M8 11h6"/></svg>',
  recenter: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3"/></svg>',
  passthrough: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="6.5" width="19" height="11" rx="3"/><circle cx="8.5" cy="12" r="2"/><circle cx="15.5" cy="12" r="2"/></svg>',
  info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 10v6"/><circle cx="12" cy="7.2" r="0.8" fill="currentColor"/></svg>',
  lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>',
  mic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0"/><path d="M12 18v3"/></svg>',
  keyboard: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6 10h1M10 10h1M14 10h1M18 10h0.5M7 14h10"/></svg>',
});

export function applyThemeTokens(root = typeof document !== "undefined" ? document.documentElement : null, overrides = {}) {
  if (!root || !root.style) return;
  const merged = { ...THEME_TOKENS, ...overrides };
  for (const [k, v] of Object.entries(merged)) {
    root.style.setProperty(k, v);
  }
}
