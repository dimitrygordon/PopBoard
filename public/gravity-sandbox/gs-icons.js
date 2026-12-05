// Leo's monochrome currentColor SVG glyphs (24 px grid). World names are drawn in Inter by the page, not baked into the file.
export const ICON_BASE = new URL("./art/icons/", import.meta.url);
export const WORLD_ICON = Object.freeze({ earth: "worlds/earth.svg", moon: "worlds/moon.svg", mars: "worlds/mars.svg", jupiter: "worlds/jupiter.svg", iss: "worlds/iss.svg" });
export const TOOL_ICON = Object.freeze({
  reset: "tools/reset.svg", pause: "tools/pause.svg", resume: "tools/resume.svg",
  rig: "tools/drop-and-launch.svg", hold2: "tools/hold-two.svg", drop2: "tools/let-go-together.svg",
  left: "tools/left-half.svg", right: "tools/right-half.svg",
});

const textCache = {};
export function iconUrl(rel) { return new URL(rel, ICON_BASE).href; }
export function loadIconSvg(rel) {
  if (!textCache[rel]) textCache[rel] = fetch(iconUrl(rel)).then((r) => { if (!r.ok) throw new Error(rel + " " + r.status); return r.text(); });
  return textCache[rel];
}
/** Inline SVG markup with currentColor, ready to drop into a button. */
export async function iconMarkup(rel) { return (await loadIconSvg(rel)).replace(/<\?xml[^>]*>/, "").trim(); }
/** Rasterize an SVG in a given color (for in-world plates). */
export async function iconImage(rel, color = "#F2F4FF", size = 256) {
  const raw = await loadIconSvg(rel);
  const svg = raw.replace(/currentColor/g, color);
  const blob = new Blob([svg], { type: "image/svg+xml" });
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image(); img.decoding = "sync";
    await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = url; });
    const c = document.createElement("canvas"); c.width = c.height = size; const g = c.getContext("2d");
    g.drawImage(img, 0, 0, size, size); return c;
  } finally { URL.revokeObjectURL(url); }
}
