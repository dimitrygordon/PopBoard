// Planet Forge asset slots for Leo's Colorful Space-Age Bitmap art.
// Drop-in: put a file under public/planet-forge/art/ and set its `src` below. Nothing else changes:
// badges swap in place, sprites and textures are picked up by the renderer, the card frame by CSS.
// Until a slot has art, a crisp procedural pixel glyph (drawn here, 12 x 12 grid) fills it.
// Art rules (spec 15.2): authored on the pixel grid, PNG with hard edges, no anti-aliasing; shown at whole-number scales only.

export const ART_BASE = new URL("./art/", import.meta.url).href;

// Badges: object classes (12), star classes (7), modes, stamps. id -> { src, alt, glyph, colors }
// src is relative to art/ (Leo's sprites, native 1x). glyph + colors = procedural fallback if the file is missing.
// colors: a = main, b = second, c = accent, k = outline.
const I = "sprites/icons/";
export const BADGES = {
  "class:black-hole":         { src: I + "class_black_hole.png", alt: "Black hole badge", glyph: "blackhole", colors: { a: "#FF9F43", b: "#8A5CFF", c: "#4DE3FF", k: "#000000" } },
  "class:neutron-star":       { src: I + "class_neutron_star.png", alt: "Neutron star badge", glyph: "spikes", colors: { a: "#F4F6FA", b: "#7DEAFF", c: "#4DE3FF", k: "#050A14" } },
  "class:white-dwarf":        { src: I + "class_white_dwarf.png", alt: "White dwarf badge", glyph: "dot", colors: { a: "#F4F6FA", b: "#BBCCFF", c: "#7DEAFF", k: "#050A14" } },
  "class:star":               { src: I + "class_star_main_sequence.png", alt: "Main-sequence star badge", glyph: "burst", colors: { a: "#FFE08A", b: "#FFD166", c: "#FF9F43", k: "#050A14" } },
  "class:brown-dwarf":        { src: I + "class_brown_dwarf.png", alt: "Brown dwarf badge", glyph: "disk", colors: { a: "#9C4A2E", b: "#5E2A1E", c: "#FF9F43", k: "#050A14" } },
  "class:unstable":           { src: I + "class_too_dense.png", alt: "Unstable, would collapse, badge", glyph: "hatch", colors: { a: "#FF5D8F", b: "#8A5CFF", c: "#FFD166", k: "#050A14" } },
  "class:too-compressed":     { src: I + "class_too_dense.png", alt: "Too compressed, would expand, badge", glyph: "hatch", colors: { a: "#FF5D8F", b: "#8A5CFF", c: "#FFD166", k: "#050A14" } },
  "class:fluff":              { src: I + "class_unphysical_fluff.png", alt: "Dust cloud badge", glyph: "stipple", colors: { a: "#A9BEDD", b: "#8A5CFF", c: "#4DE3FF", k: "#050A14" } },
  "class:gas-giant":          { src: I + "class_gas_giant.png", alt: "Gas giant badge", glyph: "ringed", colors: { a: "#FF8A2A", b: "#FFE08A", c: "#4DE3FF", k: "#050A14" } },
  "class:ice-world":          { src: I + "class_ice_giant.png", alt: "Ice giant badge", glyph: "globe", colors: { a: "#7DEAFF", b: "#F4F6FA", c: "#2F7BFF", k: "#050A14" } },
  "class:iron-rich":          { src: I + "class_iron_rich_planet.png", alt: "Iron-rich planet badge", glyph: "core", colors: { a: "#C2552D", b: "#FFD166", c: "#FF5D8F", k: "#050A14" } },
  "class:loose-ice":          { src: I + "class_very_loose_ice_ball.png", alt: "Very loose ice ball badge", glyph: "stipple", colors: { a: "#7DEAFF", b: "#F4F6FA", c: "#2F7BFF", k: "#050A14" } },
  "class:ice-giant":          { src: I + "class_ice_giant.png", alt: "Ice giant badge", glyph: "globe", colors: { a: "#7DEAFF", b: "#F4F6FA", c: "#2F7BFF", k: "#050A14" } },
  "class:mini-neptune":       { src: I + "class_mini_neptune_water_world.png", alt: "Mini-Neptune or water world badge", glyph: "globe", colors: { a: "#4DE3FF", b: "#2F7BFF", c: "#F4F6FA", k: "#050A14" } },
  "class:icy-world":          { src: I + "class_icy_world.png", alt: "Icy world badge", glyph: "globe", colors: { a: "#F4F6FA", b: "#7DEAFF", c: "#2F7BFF", k: "#050A14" } },
  "class:rocky-planet":       { src: I + "class_rocky_planet.png", alt: "Rocky planet badge", glyph: "globe", colors: { a: "#18C9B5", b: "#2F7BFF", c: "#9BE22D", k: "#050A14" } },
  "class:small-body":         { src: I + "class_asteroid_comet_dwarf_planet.png", alt: "Asteroid, comet or dwarf planet badge", glyph: "rock", colors: { a: "#A9BEDD", b: "#5B6B8A", c: "#FFD166", k: "#050A14" } },
  // small 12 px glyphs inside the mode toggle (Leo's mode badges carry their own text, so they label panels instead)
  "mode:free":                { src: null, alt: "", glyph: "chevron", colors: { a: "#7CF0A0", b: "#F4F6FA", c: "#7CF0A0", k: "#050A14" } },
  "mode:target":              { src: null, alt: "", glyph: "target", colors: { a: "#FFD166", b: "#FF9F43", c: "#F4F6FA", k: "#050A14" } },
  "badge:free-build":         { src: I + "mode_free_build.png", alt: "FREE BUILD", glyph: "chevron", colors: { a: "#7CF0A0", b: "#F4F6FA", c: "#7CF0A0", k: "#050A14" } },
  "badge:target-challenge":   { src: I + "mode_target_challenge.png", alt: "TARGET CHALLENGE", glyph: "target", colors: { a: "#FFD166", b: "#FF9F43", c: "#F4F6FA", k: "#050A14" } },
  "badge:altitude":           { src: I + "mode_altitude_mode.png", alt: "ALTITUDE MODE", glyph: "target", colors: { a: "#4DE3FF", b: "#F4F6FA", c: "#4DE3FF", k: "#050A14" } },
  "badge:style-only":         { src: I + "mode_style_only.png", alt: "STYLE ONLY", glyph: "sparkle", colors: { a: "#C79BFF", b: "#F4F6FA", c: "#C79BFF", k: "#050A14" } },
  "stamp:target-hit":         { src: I + "stamp_target_hit.png", alt: "TARGET HIT", glyph: "sparkle", colors: { a: "#7DEAFF", b: "#FFD166", c: "#F4F6FA", k: "#050A14" } },
  "stamp:free-build":         { src: I + "stamp_free_build.png", alt: "FREE BUILD", glyph: "chevron", colors: { a: "#4DE3FF", b: "#F4F6FA", c: "#4DE3FF", k: "#050A14" } },
  "stamp:extreme":            { src: I + "stamp_extreme_state.png", alt: "EXTREME STATE", glyph: "burst", colors: { a: "#FF9F43", b: "#FFD166", c: "#F4F6FA", k: "#050A14" } },
  "stamp:target-challenge":   { src: I + "mode_target_challenge.png", alt: "TARGET CHALLENGE", glyph: "target", colors: { a: "#FFD166", b: "#FF9F43", c: "#F4F6FA", k: "#050A14" } },
  "glyph:sparkle":            { src: I + "glyph_sparkle_11_frame1.png", alt: "", glyph: "sparkle", colors: { a: "#7DEAFF", b: "#FFD166", c: "#F4F6FA", k: "#050A14" } }
};
// Section 13 pathway badges (Leo, 32 x 32)
for (const [k, file, alt] of [["stripping", "pathway_atmo_stripping_tail", "Air being stripped"], ["coma", "pathway_comet_coma_tail", "Comet coma and tail"],
  ["dusty-rings", "pathway_ring_dusty_rocky", "Dusty rock rings"], ["tidal-lock", "pathway_tidal_lock", "Tidally locked or nearly"], ["hot-jupiter", "pathway_hot_jupiter_outflow", "Hot Jupiter outflow"]]) {
  BADGES["pathway:" + k] = { src: I + file + ".png", alt, glyph: "sparkle", colors: { a: "#FF9F43", b: "#4DE3FF", c: "#FFD166", k: "#050A14" } };
}
// Star class badges, one slot per class. Leo drew them with the locked tints; recolorStar is a guard that only acts if
// pf-config.js and art/palette.json ever disagree.
for (const cls of ["O", "B", "A", "F", "G", "K", "M"]) {
  BADGES["star:" + cls] = { recolorStar: cls, src: I + `star_badge_${cls}.png`, alt: `Class ${cls} star badge`, glyph: "letter:" + cls, colors: { a: "#FFF4D6", b: "#FFF4D6", c: "#FFD166", k: "#050A14" } };
}
// Style Your World look chips
for (const look of ["rocky", "gaseous", "icy", "oceanic", "volcanic", "mixed"]) {
  BADGES["look:" + look] = { src: I + `style_chip_${look}.png`, alt: "", glyph: "globe", colors: { a: "#4DE3FF", b: "#F4F6FA", c: "#FFD166", k: "#050A14" } };
}

// Scene sprites, drawn at native size (or a whole-number multiple), centered on the object.
// frames: one file per frame; sequence: frame order for stepped animation (index 0 is the reduced-motion frame).
const RM = "sprites/remnants/";
// One icon per classifier outcome: row 9 (ice-world) has three icons, one per variant.
export const classBadgeId = (cls) => "class:" + (cls.id === "ice-world" && cls.variant ? cls.variant : cls.id);

// ---- Leo's stepped-animation GIFs (art/manifest.json "gifs"). HTML only: the scene canvas stays procedural so custom
// palettes, rings, moons and stars redraw instantly. Each GIF has a frame-1 PNG for prefers-reduced-motion.
const G1 = "gifs/1x/", GS = "gifs/static/";
const gif = (name, w, h, alt = "") => ({ src: G1 + name + ".gif", still: GS + name + ".png", w, h, alt });
export const GIFS = {
  "planet:rocky": gif("planet_rocky", 80, 80), "planet:gaseous": gif("planet_gaseous", 80, 80), "planet:icy": gif("planet_icy", 80, 80),
  "planet:oceanic": gif("planet_oceanic", 80, 80), "planet:volcanic": gif("planet_volcanic", 80, 80), "planet:mixed": gif("planet_mixed", 80, 80),
  "rings:saturn": gif("ringed_planet_saturn", 160, 96), "rings:tilted": gif("ringed_planet_tilted", 160, 96),
  "object:black-hole": gif("black_hole", 192, 128, "A black hole: dark shadow, photon ring and a swirling disk"),
  "object:neutron-star": gif("pulsar", 64, 64, "A pulsar: a neutron star sweeping its beam"),
  "object:brown-dwarf": gif("brown_dwarf", 64, 64, "A rotating brown dwarf"),
  "object:star": gif("classifier_star", 128, 128, "A main-sequence star"),
  "host:O": gif("host_star_O", 96, 96), "host:G": gif("host_star_G", 96, 96), "host:M": gif("host_star_M", 96, 96),
  "glyph:globe": gif("glyph_wireframe_globe", 32, 32), "glyph:galaxy": gif("glyph_spiral_galaxy", 32, 32), "glyph:atom": gif("glyph_orbital_atom", 32, 32),
  "glyph:well": gif("glyph_gravity_well", 32, 32), "glyph:sparkle": gif("glyph_sparkle", 11, 11),
  "hero:card": gif("world_card_hero", 176, 96, "A World Card being stamped")
};
// Leo's Section 13 pack (art/manifest.json "section13", finer density). Category GIFs are 128 x 128; pathway overlays are
// transparent and sized around a planet of radius 28 (anchor = where that planet's center sits in the overlay), so the
// 80 x 80 planet GIFs drop in 1:1. Static frame-1 PNGs in gifs/static serve prefers-reduced-motion.
export const SECTION13_GIFS = {
  "category:fluff": { ...gif("fluff", 128, 128, "A see-through cloud of violet and cyan gas"), anchor: [64, 64] },
  "category:small-body": { ...gif("asteroid_small_body", 128, 128, "A lumpy, cratered rock tumbling slowly"), anchor: [64, 64] },
  "category:loose-ice": { ...gif("loose_ice_comet_ball", 128, 128, "A craggy, porous snowball tumbling slowly"), anchor: [64, 64] },
  "category:unstable": { ...gif("unstable_collapse", 128, 128, "Rings pulling inward: gravity wins and it would collapse"), anchor: [64, 64] },
  "category:too-compressed": { ...gif("too_compressed_expand", 128, 128, "Pressure arcs pushing outward: it would expand"), anchor: [64, 64] },
  "env:stripping": { ...gif("atmo_stripping_tail", 240, 144), anchor: [60, 44], tail: { dir: [0.8493, 0.5279], max: 176 } },
  "env:coma": { ...gif("comet_coma_tail", 240, 144), anchor: [60, 44], tail: { dir: [0.8493, 0.5279], max: 176 } },
  "env:hot-jupiter": { ...gif("hot_jupiter_outflow", 240, 144), anchor: [60, 44], tail: { dir: [0.8493, 0.5279], max: 176 } },
  "env:dusty-rings": { ...gif("ring_dusty_rocky", 240, 144), anchor: [120, 72] },
  "env:tidal-lock": { ...gif("tidal_lock_overlay_80", 80, 80), anchor: [40, 40] },
  "env:tidal-lock-128": { ...gif("tidal_lock_overlay", 128, 128), anchor: [64, 64] }
};
Object.assign(GIFS, SECTION13_GIFS);
// Static ring halves (frame 1) for the "ring back > planet > ring front" order, same 240 x 144 frame and anchor.
export const DUSTY_RING_LAYERS = { back: "sprites/planets/ring_dusty_rocky_back.png", front: "sprites/planets/ring_dusty_rocky_front.png", w: 240, h: 144, anchor: [120, 72] };
// The Section 13 pathway to preview for an environment (pf-env.js environment()), in priority order.
export function envGifId(env) {
  if (!env) return null;
  if (env.coma != null) return "env:coma";
  if (env.kind === "ENVELOPE" && env.tail > 0) return "env:hot-jupiter";
  if (env.kind === "SOLID" && env.tail > 0) return "env:stripping";
  if (env.locked && (env.cue || env.dayNight)) return "env:tidal-lock";
  if (env.ringsDusty && env.ringsDraw !== "none") return "env:dusty-rings";
  return null;
}
// Every active pathway (for the telemetry badges), in Leo's layer order.
export function envPathways(env) {
  if (!env) return [];
  const out = [];
  if (env.coma != null) out.push("coma");
  if (env.ringsDusty && env.ringsDraw !== "none") out.push("dusty-rings");
  if (env.locked && (env.cue || env.dayNight) && env.kind !== "FLUFF") out.push("tidal-lock");
  if (env.kind === "SOLID" && env.tail > 0) out.push("stripping");
  if (env.kind === "ENVELOPE" && env.tail > 0) out.push("hot-jupiter");
  return out;
}
// The layered "what you built" preview, in Leo's draw order:
// comet coma and tail > ring back > planet > tidal lock > ring front > atmosphere and hot Jupiter tails.
// Returns { w, h, layers: [{ gif | src, x, y, w, h, clip? }] } in 1x pixels, or null when the live canvas is the only true picture.
export function previewStack(cls, style, env) {
  const paths = envPathways(env);
  const id = paths.includes("coma") ? "planet:icy" : previewGifId(cls, style, null);
  if (!id) return null;
  if (!id.startsWith("planet:") && !id.startsWith("rings:")) return { w: GIFS[id].w, h: GIFS[id].h, layers: [{ gif: id, x: 0, y: 0, w: GIFS[id].w, h: GIFS[id].h }] };
  if (!paths.length) return { w: GIFS[id].w, h: GIFS[id].h, layers: [{ gif: id, x: 0, y: 0, w: GIFS[id].w, h: GIFS[id].h }] };
  const tailId = paths.includes("coma") ? "env:coma" : paths.includes("hot-jupiter") ? "env:hot-jupiter" : paths.includes("stripping") ? "env:stripping" : null;
  const W = 240, H = 144, [ax, ay] = tailId ? [60, 44] : [120, 72];   // where the planet's center sits
  const planet = paths.includes("coma") ? "planet:icy" : "planet:" + style.look; // the 80 x 80 body (comet nucleus: Leo's icy planet)
  const at = (g, w, h, anchor, extra = {}) => ({ ...g, x: ax - anchor[0], y: ay - anchor[1], w, h, ...extra });
  const layers = [];
  const strength = (k) => (k === "env:coma" ? env.coma : env.tail);
  const clipFor = (k) => { // hide tail pixels beyond strength x max length along the tail axis (Leo's strength_clip rule)
    const t = SECTION13_GIFS[k].tail, L = Math.max(0, Math.min(1, strength(k))) * t.max, [dx, dy] = t.dir, nx = -dy, ny = dx, o = SECTION13_GIFS[k].anchor, B = 1000;
    const p = (a, b) => `${Math.round(o[0] + dx * a + nx * b)}px ${Math.round(o[1] + dy * a + ny * b)}px`;
    return `polygon(${p(-B, -B)}, ${p(L, -B)}, ${p(L, B)}, ${p(-B, B)})`;
  };
  if (tailId === "env:coma") layers.push(at({ gif: tailId }, 240, 144, [60, 44], { clip: clipFor(tailId) }));
  if (paths.includes("dusty-rings")) layers.push(at({ src: DUSTY_RING_LAYERS.back }, 240, 144, DUSTY_RING_LAYERS.anchor));
  layers.push(at({ gif: planet }, 80, 80, [40, 40]));
  if (paths.includes("tidal-lock")) layers.push(at({ gif: "env:tidal-lock" }, 80, 80, [40, 40]));
  if (paths.includes("dusty-rings")) layers.push(at({ src: DUSTY_RING_LAYERS.front }, 240, 144, DUSTY_RING_LAYERS.anchor));
  if (tailId && tailId !== "env:coma") layers.push(at({ gif: tailId }, 240, 144, [60, 44], { clip: clipFor(tailId) }));
  return { w: W, h: H, layers };
}
// Build the stack as DOM: absolutely placed <picture>/<img> layers at a whole-number scale, pixelated.
export function stackElement(stack, scale = 1) {
  if (!stack || typeof document === "undefined") return null;
  const box = document.createElement("div");
  box.className = "pf-stack"; box.style.width = stack.w * scale + "px"; box.style.height = stack.h * scale + "px";
  for (const L of stack.layers) {
    let el;
    if (L.gif) el = gifPicture(L.gif, scale);
    else { el = document.createElement("img"); el.src = new URL(L.src, ART_BASE).href; el.width = L.w * scale; el.height = L.h * scale; el.alt = ""; el.setAttribute("aria-hidden", "true"); }
    if (!el) continue;
    el.classList.add("pf-layer");
    el.style.left = L.x * scale + "px"; el.style.top = L.y * scale + "px";
    if (L.clip) el.style.clipPath = scale === 1 ? L.clip : L.clip.replace(/(-?\d+)px/g, (m, n) => n * scale + "px");
    box.append(el);
  }
  return box;
}

// Which animation previews "what you built". Planets only animate when the colors are Leo's own (all three on auto);
// a custom palette means the live canvas is the only true picture, so the GIF steps aside.
export function previewGifId(cls, style, env = null) {
  if (cls.extreme && GIFS["object:" + cls.id]) return "object:" + cls.id;
  const pathway = envGifId(env);                       // a single Section 13 overlay, when asked for one
  if (pathway && GIFS[pathway]) return pathway;
  const cat = "category:" + (cls.id === "ice-world" ? "" : cls.id);
  if (GIFS[cat]) return cat;
  if (cls.extreme || ["unstable", "too-compressed", "fluff", "small-body", "loose-ice"].includes(cls.id)) return null;
  const auto = ["surface", "glow", "bands"].every((k) => style[k] === "auto");
  if (!auto) return null;
  if (style.rings === "saturn" || style.rings === "tilted") return "rings:" + style.rings;
  return "planet:" + style.look;
}
// <picture> with the static frame for reduced motion, shown at a whole-number scale.
export function gifPicture(id, scale = 1) {
  const g = GIFS[id];
  if (!g || typeof document === "undefined") return null;
  const pic = document.createElement("picture");
  pic.className = "pf-gif"; pic.dataset.gif = id;
  const src = document.createElement("source");
  src.media = "(prefers-reduced-motion: reduce)"; src.srcset = new URL(g.still, ART_BASE).href;
  const img = document.createElement("img");
  img.src = new URL(g.src, ART_BASE).href; img.width = g.w * scale; img.height = g.h * scale; img.alt = g.alt; img.decoding = "async";
  if (!g.alt) img.setAttribute("aria-hidden", "true");
  pic.append(src, img);
  return pic;
}

export const SPRITES = {
  "object:black-hole": { frames: [RM + "black_hole.png"] },
  "object:black-hole-isolated": { frames: [RM + "black_hole_isolated.png"] },
  "object:neutron-star": { frames: [RM + "neutron_star_pulsar_1.png", RM + "neutron_star_pulsar_2.png", RM + "neutron_star_pulsar_3.png"], sequence: [0, 1, 2, 1] },
  "object:white-dwarf": { frames: [RM + "white_dwarf.png"] },
  "object:star": { frames: [RM + "main_sequence_star.png"] },
  "object:brown-dwarf": { frames: [RM + "brown_dwarf.png"] },
  "backdrop": { frames: [RM + "backdrop_void_tile.png"] }
};
for (const cls of ["O", "B", "A", "F", "G", "K", "M"]) SPRITES["host:" + cls] = { frames: [RM + `star_${cls}.png`] };

// Surface textures: Leo's 64 x 64 index masks (gray = 20 + 26 * index; 0-4 = the student's ramp shade, 5+ = accent slots).
// The renderer recolors them with the student's palette, then applies dithered star lighting, rim and halo at any planet size.
const TX = "sprites/planets/textures/";
// The color tile supplies Leo's own accent pixels (craters, lava, clouds) when the student keeps the bands color on "auto".
export const TEXTURES = Object.fromEntries(["rocky", "gaseous", "icy", "oceanic", "volcanic", "mixed"].map((l) => [l, { mask: TX + `tex_${l}_index_mask.png`, color: TX + `tex_${l}.png` }]));
export const maskIndex = (gray) => Math.max(0, Math.round((gray - 20) / 26));

// World Card frame: Leo's 24 x 24 9-slice with 8 px slices, used as CSS border-image at 2x.
export const CARD_FRAME = { src: "sprites/ui/card_frame_9slice.png", slice: 8, scale: 2 };
// Fixed-size layers Leo drew for the 80 px reference planet (rings, tracks, altitude overlay, moons, rim comparisons):
// kept in art/ for reference. The scene draws scalable equivalents in pf-render.js with Leo's ring ramp and palette.

// ---- Procedural glyphs (12 x 12). '.' = empty ----
const GLYPHS = {
  globe: ["....kkkk....", "..kkaaabkk..", ".kaabaabaak.", ".kaabaabaak.", "kbbbbbbbbbbk", "kaabaabaaaak", "kaabaabaaaak", "kbbbbbbbbbbk", ".kaabaabaak.", ".kaabaabaak.", "..kkaabakk..", "....kkkk...."],
  ringed: ["............", ".....kkk...c", "...kkaaakkc.", "..kbbbbbbck.", "..kaaaaacak.", "cccccccccccc", ".ckaaacaaak.", "c.kbbcbbbk..", "...kkaaakk..", ".....kkk....", "............", "............"],
  burst: [".....a......", ".....a......", "..b..b..b...", "...bbbbb....", "...bcccb....", "aabbcccbbaa.", "...bcccb....", "...bbbbb....", "..b..b..b...", ".....a......", ".....a......", "............"],
  disk: ["............", "....kkkk....", "...kbbbbk...", "..kbaaaabk..", "..kbaaaabk..", "..kbaacabk..", "..kbaaaabk..", "..kbaaaabk..", "...kbbbbk...", "....kkkk....", "............", "............"],
  dot: ["............", "............", ".....c......", "....cbc.....", "...cbabc....", "..cbaaabc...", "...cbabc....", "....cbc.....", ".....c......", "............", "............", "............"],
  spikes: [".....c......", ".....c......", ".....b......", ".....b......", "....bab.....", "ccbbaaabbcc.", "....bab.....", ".....b......", ".....b......", ".....c......", ".....c......", "............"],
  blackhole: ["............", "....cccc....", "...c.kk.c...", "aabbkkkkbbaa", "abbkkkkkkbba", ".aabkkkkbaa.", "...bkkkkb...", "....bkkb....", "....cccc....", "............", "............", "............"],
  hatch: ["kkkkkkkkkkkk", "ka.b.a.b.a.k", "k.a.b.a.b.ak", "kb.a.b.a.b.k", "k.b.a.c.a.bk", "ka.b.c.b.a.k", "k.a.b.a.b.ak", "kb.a.b.a.b.k", "k.b.a.b.a.bk", "ka.b.a.b.a.k", "k.a.b.a.b.ak", "kkkkkkkkkkkk"],
  stipple: ["............", "...a...b....", ".b...a...a..", "...b...c....", ".a..a.b..b..", "..c..b...a..", ".b..a..a....", "...a..b...b.", ".a...c..a...", "...b...a....", "............", "............"],
  core: ["....kkkk....", "..kkaaaakk..", ".kaaaaaaaak.", ".kaabbbbaak.", "kaabbccbbaak", "kaabccccbaak", "kaabccccbaak", "kaabbccbbaak", ".kaabbbbaak.", ".kaaaaaaaak.", "..kkaaaakk..", "....kkkk...."],
  rock: ["............", "....kkk.....", "...kaaakk...", "..kaabaaak..", ".kaaaaabaak.", ".kabaaaaaak.", ".kaaaacaabk.", "..kaaaaaak..", "..kkbaaak...", "....kkkk....", "............", "............"],
  chevron: ["............", "..aa....bb..", "...aa....bb.", "....aa....bb", ".....aa....b", "......aa....", ".....aa....b", "....aa....bb", "...aa....bb.", "..aa....bb..", "............", "............"],
  target: ["....aaaa....", "..aa....aa..", ".a..bbbb..a.", ".a.b....b.a.", "a.b..cc..b.a", "a.b.cccc.b.a", "a.b.cccc.b.a", "a.b..cc..b.a", ".a.b....b.a.", ".a..bbbb..a.", "..aa....aa..", "....aaaa...."],
  sparkle: [".....a......", ".....a......", ".....b......", "....bcb.....", "aabbcccbbaa.", "....bcb.....", ".....b......", ".....a....c.", ".....a...ccc", "..c.......c.", ".ccc........", "..c........."]
};
// 5 x 7 letters for star class badges
const LETTERS = {
  O: [".aaa.", "a...a", "a...a", "a...a", "a...a", "a...a", ".aaa."], B: ["aaaa.", "a...a", "a...a", "aaaa.", "a...a", "a...a", "aaaa."],
  A: [".aaa.", "a...a", "a...a", "aaaaa", "a...a", "a...a", "a...a"], F: ["aaaaa", "a....", "a....", "aaaa.", "a....", "a....", "a...."],
  G: [".aaa.", "a...a", "a....", "a.aaa", "a...a", "a...a", ".aaa."], K: ["a...a", "a..a.", "a.a..", "aa...", "a.a..", "a..a.", "a...a"],
  M: ["a...a", "aa.aa", "a.a.a", "a.a.a", "a...a", "a...a", "a...a"]
};
export function glyphGrid(name) {
  if (name.startsWith("letter:")) {
    const L = LETTERS[name.slice(7)] || LETTERS.G;
    const rows = Array.from({ length: 12 }, () => "kkkkkkkkkkkk".split(""));
    for (let y = 1; y < 11; y++) for (let x = 1; x < 11; x++) rows[y][x] = ".";
    for (let y = 0; y < 7; y++) for (let x = 0; x < 5; x++) if (L[y][x] === "a") rows[y + 2][x + 4 - 1] = "a";
    rows[1][1] = rows[1][10] = rows[10][1] = rows[10][10] = "c";
    return rows.map((r) => r.join(""));
  }
  return GLYPHS[name] || GLYPHS.globe;
}
export function drawGlyph(ctx, name, colors, ox = 0, oy = 0) {
  const g = glyphGrid(name);
  for (let y = 0; y < g.length; y++) for (let x = 0; x < g[y].length; x++) {
    const ch = g[y][x];
    if (ch === "." || !colors[ch]) continue;
    ctx.fillStyle = colors[ch];
    ctx.fillRect(ox + x, oy + y, 1, 1);
  }
}

// Fill a badge slot element. Art wins when present; otherwise the glyph is drawn at an integer scale.
export function renderBadge(el, slotId, scale = 2, recolor = null) {
  const slot = BADGES[slotId];
  if (!el || !slot) return;
  if (el.dataset.slot === slotId && el.firstChild && el.dataset.scale === String(scale)) return; // already showing
  el.dataset.scale = String(scale);
  el.dataset.slot = slotId;
  el.replaceChildren();
  if (slot.src && recolor && slot.recolorStar) {
    const img = new Image();
    img.onload = () => {
      const cv = document.createElement("canvas"); cv.width = img.width; cv.height = img.height; cv.className = "pf-px";
      cv.setAttribute("role", "img"); cv.setAttribute("aria-label", slot.alt);
      const cx = cv.getContext("2d", { willReadFrequently: true }); cx.drawImage(img, 0, 0);
      const px = { w: img.width, h: img.height, data: cx.getImageData(0, 0, img.width, img.height).data };
      const out = recolor(px, slot.recolorStar);
      cx.putImageData(new ImageData(new Uint8ClampedArray(out.data), img.width, img.height), 0, 0);
      cv.style.width = img.width * scale + "px"; cv.style.height = img.height * scale + "px";
      el.replaceChildren(cv);
    };
    img.onerror = () => { slot.src = null; renderBadge(el, slotId, scale); };
    img.src = new URL(slot.src, ART_BASE).href;
    return;
  }
  if (slot.src) {
    const img = new Image();
    img.className = "pf-px"; img.alt = slot.alt; img.decoding = "async";
    img.onload = () => { img.style.width = img.naturalWidth * scale + "px"; img.style.height = img.naturalHeight * scale + "px"; };
    img.onerror = () => { slot.src = null; renderBadge(el, slotId, scale); }; // missing file: procedural fallback
    img.src = new URL(slot.src, ART_BASE).href;
    el.append(img);
    return;
  }
  const cv = document.createElement("canvas");
  cv.width = 12; cv.height = 12; cv.className = "pf-px";
  cv.style.width = cv.style.height = 12 * scale + "px";
  cv.setAttribute("role", "img"); cv.setAttribute("aria-label", slot.alt);
  const ctx = cv.getContext("2d");
  ctx.imageSmoothingEnabled = false;
  drawGlyph(ctx, slot.glyph, slot.colors);
  el.append(cv);
}

// Load scene sprites and texture masks once, as raw pixels, so the renderer composites them into its own
// buffer with hard alpha (no per-frame canvas readback).
// Resolves to { sprites: {id: {frames: [{w, h, data}], sequence}}, textures: {look: {w, h, idx, rgb}} }.
export async function loadArt() {
  const load = (src) => new Promise((res) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = new URL(src, ART_BASE).href; });
  const pixels = (im) => {
    const cv = document.createElement("canvas"); cv.width = im.width; cv.height = im.height;
    const cx = cv.getContext("2d", { willReadFrequently: true }); cx.drawImage(im, 0, 0);
    return { w: im.width, h: im.height, data: cx.getImageData(0, 0, im.width, im.height).data };
  };
  const sprites = {}, textures = {};
  await Promise.all([
    ...Object.entries(SPRITES).map(async ([id, s]) => {
      const frames = await Promise.all(s.frames.map(load));
      if (frames.every(Boolean)) sprites[id] = { frames: frames.map(pixels), sequence: s.sequence || frames.map((_, i) => i) };
    }),
    ...Object.entries(TEXTURES).map(async ([look, t]) => {
      const [m, c] = await Promise.all([load(t.mask), load(t.color)]);
      if (!m || !c) return;
      const M = pixels(m), C = pixels(c);
      const idx = new Uint8Array(M.w * M.h);
      for (let i = 0; i < idx.length; i++) idx[i] = maskIndex(M.data[i * 4]);
      textures[look] = { w: M.w, h: M.h, idx, rgb: C.data };
    })
  ]);
  return { sprites, textures };
}
