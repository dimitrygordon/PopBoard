// Gravity Well Sandbox VR: every physical and visual constant in one place. Metres, seconds, Y up.
// Physics is exact 2D Kepler in the sheet plane (see PHYSICS.md); the rubber sheet is a picture of the potential only.
// Sizes match the asset contract sent to Angelo (asset_formats.md): 1.6 m sheet, rim at Y 0.95, well up to ~0.30 m deep.

/** The sheet: a disc floating at waist height. The centre is the sun and the origin of the physics plane. */
export const SHEET = Object.freeze({
  radius: 0.8,                 // 1.6 m diameter
  rimY: 0.95,                  // rim height above the floor
  centerZ: -0.95,              // in front of the standing player (local-floor origin)
  maxDepth: 0.30,              // depth of the well with the heavy sun at its base mass
  depthCap: 0.36,              // deepest the well gets with the heavy sun nudged all the way up
  depthPerMass: 0.15,          // depth (m) per unit of effective play mass, so heavy (2) gives 0.30
  depthEase: 4.0,              // 1/s: how fast the sheet sinks or relaxes toward a new mass
  rings: 72, segments: 128,    // sheet mesh (rings are packed toward the centre)
  ringsLow: 40, segmentsLow: 72,
  grid: 0.08,                  // spacing of the glowing grid lines (m)
});

/** Physics scale. GM in m^3/s^2 for one unit of play mass; a medium sun gives a 0.4 m circle a ~6 s lap. */
export const PHYS = Object.freeze({
  gmPerMass: 0.07,
  hz: 240,                     // fixed leapfrog step
  maxFrame: 0.1,               // a long frame is clamped, never a jump
  adaptiveEta: 0.03,           // near the sun: substep so that h <= eta * sqrt(r^3 / GM)
  maxSub: 64,
  trailHz: 60,                 // trail and wedge samples per second of sim time
});

/** Hand to orbit mapping (PHYSICS.md section 4). Planar hand speed is scaled, then soft-capped so a typical flick is bound. */
export const THROW = Object.freeze({
  gainXR: 0.55,                // controller m/s to sheet m/s, before the cap
  gainFlat: 0.7,               // flat pointer drag on the sheet
  apoCap: 0.76,                // the cap: the farthest point of a thrown orbit stays inside the 0.8 m rim
  knee: 0.9,                   // linear up to 90 percent of the cap, then a soft tanh knee
  minHand: 0.03,               // below this the marble is simply set down (drop: it falls toward the sun)
});

/** Suns: three on the stand. play_mass is the only mass the sim uses. Radii are sphere radii (m). */
export const SUNS = Object.freeze({
  light: Object.freeze({ id: "light", body: "red_dwarf", name: "Red Dwarf", node: "sun_light", radius: 0.09, playMass: 0.5, color: 0xff6a3d, glow: 0xff8a5a, slot: "stand_slot_light" }),
  medium: Object.freeze({ id: "medium", body: "yellow_star", name: "Yellow Star", node: "sun_medium", radius: 0.12, playMass: 1, color: 0xffd060, glow: 0xffe39a, slot: "stand_slot_medium" }),
  heavy: Object.freeze({ id: "heavy", body: "white_star", name: "White Star", node: "sun_heavy", radius: 0.15, playMass: 2, color: 0xf0f4ff, glow: 0xf7f9ff, slot: "stand_slot_heavy" }),
});
export const SUN_ORDER = Object.freeze(["light", "medium", "heavy"]);
export const DEFAULT_SUN = "medium";
/** Grab-and-squeeze nudge: the held sun's mass moves within [min, max] times its base play_mass. */
export const NUDGE = Object.freeze({ min: 0.6, max: 1.6, perSecond: 0.45, pushPerMetre: 6.0, flatStep: 0.08 });

/** Marbles, smallest first. radius = sphere radius (m): diameters 1.4 to 5.5 cm. The sim ignores marble mass. */
const M = (body, name, diameterCm, realMassEarths, look) => Object.freeze({ body, name, radius: diameterCm / 200, realMassEarths, look, node: "marble_" + body, slot: "slot_" + body });
export const MARBLES = Object.freeze([
  M("pluto", "Pluto", 1.4, 0.0022, "pluto"),
  M("moon", "Moon", 1.7, 0.0123, "moon"),
  M("mercury", "Mercury", 2.0, 0.0553, "mercury"),
  M("mars", "Mars", 2.4, 0.107, "mars"),
  M("earth", "Earth", 2.9, 1.0, "earth"),
  M("neptune", "Neptune", 3.6, 17.15, "neptune"),
  M("saturn", "Saturn", 4.5, 95.16, "saturn"),
  M("jupiter", "Jupiter", 5.5, 317.8, "jupiter"),
]);
export const MARBLE_ORDER = Object.freeze(MARBLES.map((m) => m.body));
export const marbleSpec = (body) => MARBLES.find((m) => m.body === body) || null;

export const LIMITS = Object.freeze({
  maxActive: 12,               // the oldest live marble fades when a 13th is thrown
  fadeOut: 0.7,                // s: edge, sun or cap fade
  sunSwallow: 0.45,            // s: shrink into the sun
});

/** Trails (Law 1): one lap of the current orbit, with a soft fade only on the oldest fraction. */
export const TRAIL = Object.freeze({
  minLife: 1.5,                // s: a very tight orbit still leaves a readable ribbon
  maxLife: 12,                 // s: cap for unbound, escaping, or very long periods
  fade: 0.15,                  // oldest fraction of the trail that fades; the rest stays solid
  lifeEase: 4.0,               // 1/s: trail length eases toward a new period when GM changes
  width: 0.009, widthXR: 0.011, lift: 0.004,
  maxPoints: 720,              // maxLife * PHYS.trailHz, the buffer at the cap
});
/** Glow wedges (Law 2): a fan from the sun to the marble for every fixed slice of time, alternating two tones. */
export const LABEL_GAP = 0.008;  // m: name labels sit this far above the top of a sphere (suns and marbles share it)
/** Shipped marble radii from Angelo's extras.radius_m, used for seating when the GLB is in SHIPPED. Contract sizes stay in MARBLES. */
export const SHIPPED_RADIUS = Object.freeze({
  pluto: 0.007, moon: 0.008, mercury: 0.009, mars: 0.011,
  earth: 0.015, neptune: 0.018, saturn: 0.021, jupiter: 0.0275,
});
/** Glow wedges (Law 2): eight equal-time slices of one current period T, from the predicted Kepler orbit. */
export const WEDGE = Object.freeze({
  count: 8, samples: 16, clear: 0.3, maxPerMarble: 8,
  alphaLight: 0.35,            // fill opacity of the light gold fans
  alphaDark: 0.12,             // fill opacity of the dark gold fans
  edgeWidth: 0.0015,           // m: 1.5 mm brighter line on each radial boundary
  edgeAlpha: 0.70,             // edge lines twice as bright as the light fill
  lift: 0.003,
});
/** Per-body trail colours (Leo). One table; the view must not invent its own tints. */
export const TRAIL_TINT = Object.freeze({
  pluto: 0x4c6fff, moon: 0xf2e8d0, mercury: 0xe36aa5, mars: 0xd55e00,
  earth: 0x00c2d7, neptune: 0xc77dff, saturn: 0xf0e442, jupiter: 0xe69f00,
});
/** Chimes (Law 3): once per lap, pitch from the semi-major axis on a major pentatonic scale. Small orbit = high note. */
export const CHIME = Object.freeze({
  aHigh: 0.10, aLow: 0.62,     // semi-major axes mapped to the top and bottom of the scale
  baseHz: 196.0,               // G3, the deepest note
  scale: Object.freeze([0, 2, 4, 7, 9]),   // major pentatonic steps (semitones)
  octaves: 3,
  master: 0.55, decay: 2.6, attack: 0.004,
});

/** Room layout (world metres). The stand is on the left, the pedestal with tray, wedge button, reset and bin on the right. */
export const LAYOUT = Object.freeze({
  stand: Object.freeze({ x: -1.14, z: -0.62, topY: 0.95, slotGap: 0.36 }),
  pedestal: Object.freeze({ x: 1.12, z: -0.6, topY: 0.95, w: 0.58, d: 0.7 }),
  tray: Object.freeze({ w: 0.50, d: 0.15, h: 0.03, z: -0.36 }),
  wedgeButton: Object.freeze({ dx: -0.15, dz: -0.08, r: 0.045 }),
  reset: Object.freeze({ dx: 0.15, dz: -0.08, r: 0.045 }),
  bin: Object.freeze({ dx: 0.0, dz: -0.24, r: 0.1, h: 0.12 }),
});

/** Placeholder look (Leo owns the palette; see asset_formats.md). */
export const LOOK = Object.freeze({
  clear: 0x03050f, sheet: 0x0b1840, gridLine: 0x5fb4ff, rim: 0x8fd0ff,
  wedgeLight: 0xffd9a0, wedgeDark: 0xffd9a0, wedgeEdge: 0xfff3d6,
  label: "#e8f0ff", labelBg: "rgba(6,10,28,0.62)",
  pedestal: 0x1a2140, stand: 0x1a2140, metal: 0x8a93a8,
});
export const trailTint = (body) => TRAIL_TINT[body] ?? TRAIL_TINT.earth;

/** World anchor for Angelo's side_pedestal (1.52 x 0.66 m, origin at the floor centre). Props sit on pedestal_slot_* empties, including the sun stand. */
export const SHIPPED_LAYOUT = Object.freeze({
  pedestal: Object.freeze({ x: 1.64, z: -0.80 }),
  binR: 0.10, binH: 0.15,
});

/** Angelo's delivered meshopt GLBs, by asset key. A key is fetched only when it is listed here, so nothing 404s. */
export const SHIPPED = Object.freeze([
  "pluto", "moon", "mercury", "mars", "earth", "neptune", "saturn", "jupiter",
  "sun_light", "sun_medium", "sun_heavy", "sun_stand", "tray", "side_pedestal",
  "catch_bin", "reset_control", "glow_toggle",
]);
export const ASSET_FILES = Object.freeze({
  pluto: "pluto_meshopt.glb", moon: "moon_meshopt.glb", mercury: "mercury_meshopt.glb", mars: "mars_meshopt.glb",
  earth: "earth_meshopt.glb", neptune: "neptune_meshopt.glb", saturn: "saturn_meshopt.glb", jupiter: "jupiter_meshopt.glb",
  sun_light: "sun_light_meshopt.glb", sun_medium: "sun_medium_meshopt.glb", sun_heavy: "sun_heavy_meshopt.glb",
  sun_stand: "sun_stand_meshopt.glb", tray: "tray_meshopt.glb", side_pedestal: "side_pedestal_meshopt.glb",
  catch_bin: "catch_bin_meshopt.glb", reset_control: "reset_control_meshopt.glb", glow_toggle: "glow_toggle_meshopt.glb",
});
