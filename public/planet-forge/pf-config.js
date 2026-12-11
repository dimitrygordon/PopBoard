// Planet Forge config: every number, threshold, label and tint the module uses lives here.
// Tesla's fact-check is a one-file edit: change values below, run `node --test tests/planet-forge.test.mjs`.
// Rows marked TESLA are proposals from the teaching spec (docs/planet-forge-science.md, spec sections 5, 6, 8, 15.6, 16).
// No DOM. Imported by the browser modules and by the Node tests.

export const CONFIG_VERSION = "tesla-2026-12-11"; // locked values from docs/planet-forge-science.md (Tesla's fact-check)

// ---- Constants (science doc section 1, locked) ----
const G = 6.6743e-11;                 // m^3 kg^-1 s^-2, CODATA 2022
const M_EARTH = 5.9722e24, R_EARTH = 6.371e6; // kg; m (volumetric mean)
export const CONST = {
  G, c: 299792458,                    // m/s, exact
  G_PAPER: 6.67e-11,                  // the lesson's paper value (-0.064%, never changes a 2% check)
  M_EARTH, R_EARTH,
  g_EARTH: (G * M_EARTH) / (R_EARTH * R_EARTH), // 9.820 m/s^2, so Earth reads exactly 1.00 x Earth
  g_STANDARD: 9.80665,                // reference line only
  M_SUN: 1.3271244e20 / G,            // 1.98841e30 kg (GM_sun / G)
  R_SUN: 6.957e8,                     // m, IAU 2015 B3
  M_JUP: 1.26686534e17 / G,           // 1.89813e27 kg (GM_J / G)
  R_JUP: 7.1492e7                     // m, equatorial (the classifier uses this one)
};

// ---- Input ranges (spec 5.1; radius floor lowered per science doc section 6) ----
export const RANGES = {
  M: { min: 1e10, max: 1e32 },   // kg, log slider
  R: { min: 1e-3, max: 1e10 },   // m, log slider. 1 mm floor so Earth's mass reaches r_s = 8.87 mm
  h: { min: 1, max: 1e10 },      // m, log slider; the far-left stop is h = 0
  nameMax: 24,
  moonsMax: 5
};

// ---- Feel indicators (science doc section 5) ----
export const FEEL = {
  dropHeight: 2,        // m: t = sqrt(2h/g). Earth 0.638 s
  jumpOnEarth: 0.5,     // m with the Earth takeoff speed (3.13 m/s): jump = 0.5 g_Earth / g
  jumpCaveat: "if you jump as hard as you do on Earth"
};

// ---- Validity of Newtonian g (science doc section 2, Rule B) ----
export const VALIDITY = {
  newtonianRatio: 0.04, // r_s / r at or above this: tag the Newtonian estimate
  newtonianTag: "Newtonian estimate, the real value is higher",
  horizonText: "No surface to stand on. A hovering observer would need infinite push at the horizon."
};

// ---- Density reference markers (science doc section 3), g/cm^3 ----
export const DENSITY_MARKERS = [
  { id: "saturn", label: "Saturn", rho: 0.687 },
  { id: "water", label: "Water", rho: 1.0 },
  { id: "rock", label: "Rock", rho: 3.0, note: "about 3" },
  { id: "moon", label: "Moon", rho: 3.344 },
  { id: "mercury", label: "Mercury", rho: 5.429 },
  { id: "earth", label: "Earth", rho: 5.513 },
  { id: "iron", label: "Iron", rho: 7.874 },
  { id: "white-dwarf", label: "White dwarf", rho: 1e6, range: [1e5, 1e7], note: "about 10^6, typical 10^5 to 10^7" },
  { id: "neutron-star", label: "Neutron star", rho: 3e14, range: [2.4e14, 6.6e14], note: "a few times 10^14" }
];
export const DENSITY_BAR = { minLog: -1, maxLog: 15, blocks: 16 }; // log10 g/cm^3, one block per decade

// Plain-language density hints, first match from the top (g/cm^3). Wording from the science doc where it has one.
export const DENSITY_HINTS = [
  { below: 0.02, text: "far less dense than water, more like a cloud" },
  { below: 1.0, text: "less dense than water" },
  { below: 1.2, text: "about like water" },
  { below: 2.7, text: "between water and rock, like ice mixed with rock" },
  { below: 4.0, text: "about like rock" },
  { below: 7.0, text: "denser than rock, like rock and metal" },
  { below: 9.0, text: "about like iron" },
  { below: 1e5, text: "denser than iron" },
  { below: 1e10, text: "white-dwarf matter: a teaspoon would weigh tons" },
  { below: Infinity, text: "neutron-star matter: a teaspoon would weigh billions of tons" }
];

// ---- Object classifier (science doc section 4, locked). Logic in pf-physics.js classify(). ----
// E = measured or derived, C = teaching convention (doc section 10).
export const CLASSIFIER = {
  neutronStar: { msMin: 1.1, msMax: 2.5, rMin: 9e3, rMax: 20e3 },   // Suns; m. E / C
  whiteDwarf: { msMin: 0.15, msMax: 1.44, bandLo: 0.6, bandHi: 2.5, rwd0: 0.0112 }, // R_wd = rwd0 sqrt((Ms/1.44)^(-2/3) - (Ms/1.44)^(2/3)) Sun radii
  chandrasekhar: 1.44,                 // Suns
  star: { msMin: 0.08, rFrac: 0.5, giantFrac: 3 }, // star if Rs >= 0.5 R_ms(Ms); "puffed up" note above 3 R_ms
  brownDwarf: { mjMin: 13, rjMin: 0.6, rjMax: 3.0 }, // C (13) / E
  gasGiant: { meMin: 50, rjMin: 0.6, rjMax: 2.2 },   // C
  fluffRho: 0.02,                      // g/cm^3, below 50 Earths. C
  compressionExp: 0.19,                // rho_c = rho / max(1, Me)^0.19
  ironCeiling: { floor: 8.0, k: 11.84, meCap: 100 }, // rho_fe = max(8.0, 11.84 min(Me, 100)^0.19)
  iceGiantMe: 10, miniNeptuneMe: 2,    // Earth masses
  iceCut: 3.0, looseIceCut: 1.0, ironCut: 7.0, // rho_c cuts, g/cm^3
  smallBodyR: 0.15 * R_EARTH,          // 955 km
  closeCallBand: 0.05,                 // UI convention (not from the doc): note when a 5% nudge to M or R flips the label
  mostLikePrefix: "Most like",
  collapseToBh: { msMin: 1.1, rBelow: 9e3 } // 6a: Ms >= 1.1 squeezed below 9 km (outside r_s) collapses to a black hole
};

// The 13 outcomes (row 9 has three icy variants, row 6 splits into 6a and 6b). extreme = rows 1-5: styling steps aside (spec 6, 9).
// Labels match Tesla's classifier.py output; reasons are the doc's student wording.
export const CLASSES = [
  { id: "black-hole", label: "Black hole", extreme: true, reason: "Your object is smaller than its Schwarzschild radius, the size where even light cannot escape. It got there by being squeezed, not by getting heavier." },
  { id: "neutron-star", label: "Neutron star", extreme: true, reason: "More than the Sun's mass squeezed into a ball about as wide as a city." },
  { id: "white-dwarf", label: "White dwarf", extreme: true, reason: "A star's worth of mass packed into a ball about the size of Earth." },
  { id: "star", label: "Star", extreme: true, reason: "Massive enough to fuse hydrogen in its core.", giantNote: "Puffed up, like a giant star." },
  { id: "brown-dwarf", label: "Brown dwarf", extreme: true, reason: "Too light to be a star, too heavy to be a planet. It stays about as wide as Jupiter, however heavy it gets." },
  // Row 6 is split in two (Tesla, 2026-12-11): 6a gravity wins, 6b pressure wins. Keep the label strings here only.
  { id: "unstable", row: "6a", label: "Unstable (would collapse)", extreme: false, reason: "Gravity wins, and it would collapse.",
    reasons: {
      "over-mass": "More mass than a white dwarf or neutron star can hold up. Gravity wins, and it would collapse into a black hole.",
      "squeezed-ns": "Squeezed tighter than a stable neutron star. Gravity wins, and it would collapse into a black hole.",
      "over-chandrasekhar": "Too heavy to stop as a white dwarf. Gravity wins, and it would collapse into a neutron star.",
      "star-squeezed": "Squeezed smaller than a normal star, but not yet packed like a white dwarf. Gravity would pull it inward until it either heats back up or shrinks to a white dwarf."
    } },
  { id: "too-compressed", row: "6b", label: "Too compressed (would expand)", extreme: false, reason: "Internal pressure would push it back out.",
    reasons: {
      "star-core": "Squeezed tighter than a white dwarf of this mass, without enough mass to crush it further. Internal pressure would push it back out.",
      "giant-too-small": "Squeezed smaller than a giant planet or brown dwarf can stay. Its mass is too small to collapse further, so internal pressure would push it back out toward Jupiter's size.",
      "denser-than-iron": "Squeezed denser than pure iron, with nowhere near enough mass to collapse into a neutron star or black hole. If you let go, pressure inside would push it back out."
    } },
  { id: "fluff", label: "Fluff", extreme: false, reason: "This is more like a cloud than a world." },
  { id: "gas-giant", label: "Gas giant", mostLike: true, extreme: false, reason: "Mostly hydrogen and helium, like Jupiter or Saturn." },
  { id: "ice-world", label: "Ice giant / icy world", mostLike: true, extreme: false, reason: "Rock mixed with lots of ice, like Pluto or Ganymede.",
    variants: {
      "ice-giant": { label: "Ice giant", reason: "A thick shell of water, ammonia and methane ices around a rocky core, with a hydrogen and helium sky. Uranus and Neptune are examples." },
      "mini-neptune": { label: "Mini-Neptune or water world", reason: "Smaller than Neptune, but with a deep layer of water or gas, so it is puffier than rock." },
      "icy-world": { label: "Icy world", reason: "Rock mixed with lots of ice, like Pluto or Ganymede." }
    } },
  { id: "loose-ice", label: "Icy rubble ball / comet-like", mostLike: true, extreme: false, row: 9, reason: "So loose it is more like a giant comet than a world." },
  { id: "iron-rich", label: "Iron-rich planet", mostLike: true, extreme: false, reason: "Denser than Earth for its size, so it must be mostly iron, like a giant Mercury." },
  { id: "rocky-planet", label: "Rocky planet", mostLike: true, extreme: false, reason: "Rock and metal, like Earth or Mars." },
  { id: "small-body", label: "Asteroid, comet or dwarf planet", mostLike: true, extreme: false, reason: "Small and solid, like Ceres or a large asteroid." }
];

// Colors for the object kinds that are not styled by the Look chips (Leo's ramps stay the source for rocky looks).
// ramp = 5 shades dark to light; glow = atmosphere or halo; accents/dust/storm = extra hues. Visual only: no physics reads this.
export const VISUALS = {
  "gas-giant":     { ramp: ["#3A1A0A", "#8A4A1A", "#D88A3A", "#F0C070", "#FFE8B8"], glow: "#FFB060", storm: ["#7A1420", "#C23B3B", "#FFB8A0"] },
  "ice-giant":     { ramp: ["#050F3A", "#0F2A78", "#1F55B8", "#3FA0E0", "#9BE8F0"], glow: "#4DA8FF" },
  "mini-neptune":  { ramp: ["#062A4A", "#0F5F8A", "#2A9ABF", "#6FD6E0", "#CFF8F0"], glow: "#7DEAFF" },
  "icy-world":     { ramp: ["#1C3A58", "#5A8FB0", "#A8DCEB", "#E0F6FA", "#FFFFFF"], glow: "#BDF4FF", crack: "#3E7090" },
  "loose-ice":     { ramp: ["#3C5068", "#8CA6BC", "#C8DDE8", "#EEF7FA", "#FFFFFF"], glow: "#DFF6FF", dust: ["#6A5A3E", "#A8946A", "#D8C79A"] },
  "iron-rich":     { ramp: ["#0E1014", "#232831", "#454C57", "#7A828F", "#C9CED6"], glow: "#8A93A6", accents: ["#5A2E14", "#8F4F24", "#B87333", "#E0A070", "#FFD2A8"] },
  "small-body":    { ramp: ["#1E1814", "#3E342B", "#665849", "#94826C", "#C9B89C"], glow: "#665849" },
  "fluff":         { ramp: ["#2A1A5A", "#5A3AA0", "#8A6AE0", "#B8A0FF", "#E8DCFF"], glow: "#7DEAFF" },
  "unstable":      { ramp: ["#2A0408", "#7A0F1A", "#C81E2A", "#FF7A2A", "#FFD166"], glow: "#FF5A4A" },
  "too-compressed": { ramp: ["#2A0A3A", "#8A1A6A", "#FF5D8F", "#FF9F43", "#FFF6D8"], glow: "#FF9F43" }
};

// Which Surface buttons are enabled is decided by Section 13 (pf-env.js environment()), from temperature, air and kind.
// What the student reads on the buttons. The ids stay put (they key Leo's art and the palette).
export const LOOK_LABELS = { rocky: "Rocky", gaseous: "Gas Banded", icy: "Ice", oceanic: "Oceanic", volcanic: "Lava", mixed: "Desert" };

// ---- Reference worlds (Tesla's test-world inputs, science doc section 12) ----
const MS = 1.3271244e20 / G;
export const REFERENCE_WORLDS = [
  { id: "mercury", name: "Mercury", M: 0.3301e24, R: 2439.7e3 },
  { id: "venus", name: "Venus", M: 4.8673e24, R: 6051.8e3 },
  { id: "earth", name: "Earth", M: M_EARTH, R: R_EARTH },
  { id: "moon", name: "Moon", M: 0.07346e24, R: 1737.4e3 },
  { id: "mars", name: "Mars", M: 0.64169e24, R: 3389.5e3 },
  { id: "ceres", name: "Ceres", M: 9.38e20, R: 469.7e3 },
  { id: "pluto", name: "Pluto", M: 1.303e22, R: 1188.3e3 },
  { id: "jupiter", name: "Jupiter", M: 1898.13e24, R: 69911e3 },
  { id: "saturn", name: "Saturn", M: 568.32e24, R: 58232e3 },
  { id: "uranus", name: "Uranus", M: 86.811e24, R: 25362e3 },
  { id: "neptune", name: "Neptune", M: 102.409e24, R: 24622e3 },
  { id: "sun", name: "Sun", M: MS, R: 6.957e8 },
  { id: "sirius-b", name: "Sirius B (white dwarf)", M: 1.018 * MS, R: 0.0084 * 6.957e8 },
  { id: "neutron", name: "Neutron star (1.4 Suns, 12 km)", M: 1.4 * MS, R: 12e3 }
];

// ---- Altitude presets (science doc section 6), m ----
export const ALTITUDE_PRESETS = [
  { id: "airplane", label: "Airplane", h: 11e3 },
  { id: "iss", label: "ISS", h: 400e3 },
  { id: "geo", label: "Geostationary", h: 35786e3 }
];

// ---- Target-g Challenge (spec 7.2; science doc sections 5 and 6) ----
export const CHALLENGE = {
  successBand: 0.02,    // locked: for 54, accept 52.92 to 55.08. Teacher-adjustable via ?band=
  handBand: 0.02,       // hand vs simulator agreement
  hintBand: 0.03,       // a mistake pattern matches within this fraction
  targets: [
    { id: "54", label: "54 m/s^2", g: 54, note: "No place on or in Earth pulls that hard. The strongest pull inside Earth is about 10.7. To get 54 you need a different world, like a planet about twice Jupiter's mass." },
    { id: "9.8", label: "9.8 m/s^2 (not Earth's M and R)", g: 9.8, notEarth: true },
    { id: "1.62", label: "1.62 m/s^2", g: 1.62 }
  ],
  notEarthBand: 0.05,   // M and R must both differ from Earth's by more than this fraction
  constraints: [
    { id: "no-star", label: "Without turning into a star or black hole" },
    { id: "denser-than-water", label: "Must be denser than water" },
    { id: "rocky", label: "Must be a rocky world" },
    { id: "altitude-earth", label: "Use an altitude h above Earth instead of a new planet" }
  ],
  insideNote: "Inside a planet, gravity works differently. Not modeled here. (Inside Earth the pull peaks near 10.7 m/s^2, so going inside never reaches 54.)"
};

// ---- Course lenses and URL settings (spec 12; D17 prompt from the science doc section 6) ----
export const LENSES = {
  physics: {
    label: "Physics 101 M7 L2", units: "si", mode: "target", target: 54,
    prompt: "Calculate g by hand, then check it. Hit g = 54 m/s^2 by engineering a new world, without turning it into a star.",
    constraints: ["no-star"],
    guide: "Predict first: if you double the radius and keep the mass, what happens to g?"
  },
  "astro-d08": {
    label: "Astronomy D08", units: "earth", mode: "free",
    prompt: "Build a world and compare its density and g with the Fact Sheet planets.",
    guide: "Find a world with huge mass but about Earth-like surface gravity. What makes that possible?"
  },
  "astro-d17": {
    label: "Astronomy D17", units: "si", mode: "target", goals: ["white-dwarf", "neutron-star", "black-hole"], start: { M: 1.3 * MS, R: 6.957e8 },
    prompt: "Start with 1.3 solar masses. Shrink the radius to make a white dwarf (near 2,900 km), a neutron star (near 12 km), and a black hole (below 3.84 km). What changed: mass or size?",
    guide: "Shrink it without adding mass. When does it become a black hole?"
  },
  "astro-d20": {
    label: "Astronomy D20", units: "earth", mode: "free",
    prompt: "Design an exoplanet. Is it a rocky super-Earth, a mini-Neptune, or a gas giant? What does its density tell you?",
    guide: "Find two worlds with the same mass but different g."
  }
};
// A Try it card from an Astronomy storybook page arrives with ?story=<deck>-<page>; the deck picks the lens.
export const STORY_LENS = { d08: "astro-d08", d17: "astro-d17", d20: "astro-d20" };
export const DEFAULT_LENS = "astro-d08";

// ---- Styling (spec 9). Styling never feeds the physics. ----
export const SURFACE_STYLES = ["rocky", "gaseous", "icy", "oceanic", "volcanic", "mixed"];
export const RING_OPTIONS = ["none", "faint", "saturn", "tilted"];
export const DEFAULT_STYLE = {
  // "auto" = Leo's ramp, accents and glow for the chosen look (pf-palette.js); a hex = the student's own color
  name: "Nova Prime", moons: 2, rings: "saturn", surface: "auto", glow: "auto", bands: "auto",
  look: "oceanic", star: "G", distance: 0.5, atm: "Earth-like" // distance = slider position 0..1 on a log AU scale (ENV.distance)
};

// ---- OBAFGKM star tints (science doc section 7, Charity class table; locked). Display tints for main-sequence stars. ----
// M uses the Charity class value #FFCC6F (Leo and Tesla, 2026-12-11); K vs M stays legible through the corona ramp. relDiameter = doc section 8 size feel.
export const STAR_CLASSES = {
  O: { tint: "#9BB0FF", relDiameter: 11, label: "O main-sequence, blue, hottest" },
  B: { tint: "#AABFFF", relDiameter: 5, label: "B main-sequence, blue-white" },
  A: { tint: "#CAD7FF", relDiameter: 2, label: "A main-sequence, white-blue" },
  F: { tint: "#F8F7FF", relDiameter: 1.6, label: "F main-sequence, white" },
  G: { tint: "#FFF4EA", relDiameter: 1, label: "G main-sequence, white, Sun-like" },
  K: { tint: "#FFD2A1", relDiameter: 0.75, label: "K main-sequence, orange" },
  M: { tint: "#FFCC6F", relDiameter: 0.35, label: "M main-sequence, red-orange, coolest" }
};
export const STAR_ORDER = ["O", "B", "A", "F", "G", "K", "M"];
// When the student's own object is a star, its color comes from its mass (upper bounds in Suns, midpoints of the
// doc section 7 mass columns; convention).
export const MASS_TO_CLASS = [
  { below: 0.64, cls: "M" }, { below: 0.94, cls: "K" }, { below: 1.18, cls: "G" }, { below: 1.75, cls: "F" },
  { below: 3.4, cls: "A" }, { below: 18, cls: "B" }, { below: Infinity, cls: "O" }
];

// ---- World Card export (Dimitry, 2026-12-11): print-ready JPG, front and center; PNG kept as the screen copy. ----
export const EXPORT = {
  jpg: { mime: "image/jpeg", quality: 0.95, ext: "jpg", label: "EXPORT JPG", theme: "print" }, // white paper, black ink: prints clean in grayscale
  png: { mime: "image/png", ext: "png", label: "Download PNG", theme: "screen" },                 // HUD colors, for screens
  layoutW: 720,      // card layout width in CSS px; the bitmap is layoutW * scale
  scale: 2,          // whole-number upscale: the 320 x 180 scene lands at 4x, every pixel an exact square
  studentMax: 40     // student name length cap
};

// ---- HUD palette (spec 15.5). Leo confirms. ----
export const HUD = {
  void: "#050A14", panel: "#0B1220", hairline: "#1B2C47", text: "#F4F6FA", label: "#A9BEDD",
  gold: "#FFD166", goldLight: "#FFE08A", cyan: "#4DE3FF", orange: "#FF9F43", pink: "#FF5D8F", success: "#7DEAFF"
};

// ---- Pixel scene (spec 15.2) ----
export const SCENE = { w: 320, h: 180, fps: 10, bayer: 8, densities: [2, 1.5, 1] }; // base grid; P x denser internal canvases, 2 preferred, 1 only when nothing finer fits at 1:1

// ---- Section 13: planetary environment and auto-constraints (science doc section 13, Tesla, locked 2026-12-11) ----
// Exact port of /workspace/planet-forge-science-work/section13.py. Rules live in pf-env.js; every number lives here.
// E = established physics, C = teaching convention (say "most like", never "is").
const MSUN_13 = 1.98841e30; // section13.py MSUN (same as CONST.M_SUN to 6 figures)
export const ENV = {
  AU: 1.495978707e11, SIGMA: 5.670374419e-8, L_SUN: 3.828e26, // m; W m^-2 K^-4; W (IAU 2015 nominal)
  M_SUN: MSUN_13, M_JUP: 1.89813e27, R_JUP: 7.1492e7,
  albedo: 0.30,                                  // C: fixed Bond albedo, so Surface never feeds back into temperature
  distance: { minAU: 0.01, maxAU: 100, steps: 400 }, // log slider; position 0.5 = 1 AU
  // 13.1 host star table: Mamajek main-sequence representatives. M Suns, L Suns, Teff K, R Suns
  stars: {
    O: { rep: "O5V", M: 43.0, L: 10 ** 5.54, Teff: 41400, R: 11.45 },
    B: { rep: "B5V", M: 4.7, L: 10 ** 2.77, Teff: 15700, R: 3.36 },
    A: { rep: "A5V", M: 1.88, L: 10 ** 1.09, Teff: 8100, R: 1.785 },
    F: { rep: "F5V", M: 1.33, L: 10 ** 0.56, Teff: 6550, R: 1.473 },
    G: { rep: "G2V", M: 1.0, L: 1.0, Teff: 5770, R: 1.012 },
    K: { rep: "K5V", M: 0.70, L: 10 ** -0.76, Teff: 4440, R: 0.701 },
    M: { rep: "M3V", M: 0.37, L: 10 ** -1.79, Teff: 3430, R: 0.361 }
  },
  // Kopparapu et al. 2013 Table 3: S0, a, b, c, d. Teff clamped to 2600..7200 K, T = Teff - 5780
  kopparapu: {
    run: [1.0512, 1.3242e-4, 1.5418e-8, -7.9895e-12, -1.8328e-15],
    maxgh: [0.3438, 5.8942e-5, 1.6558e-9, -3.0045e-12, -5.2983e-16],
    teffMin: 2600, teffMax: 7200, teffRef: 5780
  },
  tiers: ["None", "Thin", "Earth-like", "Thick"],
  // 13.2 greenhouse offsets, K. thin +5 (E, Mars); earth +33 (E); thick +60 in the thermostat band (C);
  // runaway +440 (Venus, C value, E trigger); cold earth +33 / thick +12 (Titan); thermostat floor 275 K (C)
  greenhouse: { thin: 5, earth: 33, thickBand: 60, thickCold: 12, runaway: 440, floor: 275 },
  eps: { None: 0.0, Thin: 0.1, "Earth-like": 0.8, Thick: 1.0, envelope: 0.3 }, // C heat redistribution
  nightFloor: 40,                                   // K
  // 13.2 thermal tint ramp: T K, hex, alpha. Neutral band 250..320 K. Blended over SOLID T_surf or ENVELOPE T_eq.
  ramp: [[40, "#6FA0FF", 0.45], [100, "#8DB8FF", 0.40], [200, "#BFDCFF", 0.22], [250, "#FFFFFF", 0.0],
    [320, "#FFFFFF", 0.0], [400, "#FFD27A", 0.18], [700, "#FF9A3C", 0.32], [1300, "#FF5A1F", 0.45], [2000, "#FF3B1A", 0.55]],
  vibes: [{ below: 250, id: "frozen" }, { below: 320, id: "temperate" }, { below: 1300, id: "hot" }, { below: Infinity, id: "molten" }],
  // 13.2 surface limits, K
  lavaT: 1300, freezeT: 273.15, boilT: 373.15, smallIceT: 400, deepColdT: 150,
  // 13.3 cosmic shoreline (Zahnle and Catling 2017; slope 4 E, Mars anchor C): S_cs = 0.43 (v_esc / 5030)^4
  shoreline: { s0: 0.43, v0: 5030, retained: 0.5, stripped: 2.0 },
  maxTier: { Retained: 3, "Actively stripping": 1, Stripped: 0 },
  // 13.4 couplings
  iceLineT: 170, comaSpan: 80, ringDustT: 1500, ringDustTint: "#A89880",
  hill: 5,                                          // R_H >= 5 R for moons and rings (E mechanism, C 2.5 R)
  lock: { muRock: 3e10, muIce: 4e9, years: 5e8 },   // Pa; locked when t_lock < 5e8 yr (C)
  hotJupiterT: 1000, ultraHotT: 2000, outflowSpan: 1000
};
// Section 13 student strings (C). Never call a world "habitable".
export const ENV_TEXT = {
  surface: {
    Lava: "Too cool for molten rock.",
    Oceanic: "Liquid water needs a real atmosphere and a temperature between 0 and 100 C.",
    Ice: "Too warm for surface ice.",
    "Gas Banded": "Only worlds with a deep gas envelope have bands.",
    molten: "The surface is molten.",
    envelope: "Its deep gas envelope hides any surface, so it shows bands.",
    nonplanet: "Your numbers made a {label}, so the planet styling steps aside."
  },
  atm: {
    disabledTier: "This world cannot hold that much air at this distance.",
    envelope: "Deep gas envelope (locked)",
    fluff: "A loose cloud, not a world with an atmosphere (locked)."
  },
  retention: {
    Retained: "Heavy enough and far enough from its star to keep its air.",
    "Actively stripping": "Starlight is stripping its air away about as fast as gravity can hold it. Mars is like this today.",
    Stripped: "Too much starlight for this little gravity, so the air has escaped, like the Moon and Mercury."
  },
  gh: {
    runaway: "Runaway greenhouse: the oceans boil away and the sky fills with steam, like Venus.",
    cold: "Too far out for its greenhouse to keep it warm."
  },
  mDwarf: "Real worlds around red dwarfs may lose more than this simple test says. The test uses today's total starlight, not the strong X-ray and ultraviolet flares young red dwarfs give off.",
  coma: "Heated by its star, the ice turns to gas and drags dust with it. The tail always points away from the star because starlight and the solar wind push it.",
  iceGone: "All its ice has boiled off.",
  lockLabel: "Tidally locked or nearly",
  lock: "One side always faces its star, like the Moon faces Earth. Without thick air to carry heat around, one side bakes and the other freezes.",
  moltenDay: "The day side is hot enough to melt rock.",
  rings: {
    hill: "This planet is too close to its star for its gravity to hold rings.",
    dusty: "Too warm for icy rings, so only faint rock dust is left.",
    gone: "Too hot, ice and dust would vaporize."
  },
  moons: {
    hill: "This planet is too close to its star for its gravity to hold a moon.",
    lock: "A planet that always shows one face to its star cannot keep a moon, tides pull it in."
  },
  hot: { "hot Jupiter": "Hot Jupiter: starlight heats its gas so much that some escapes in a faint tail.", "ultra-hot": "Ultra-hot Jupiter: starlight heats its gas so much that some escapes in a faint tail." },
  nonplanetStar: "Host star and distance step aside while your numbers make a star or a stellar remnant.",
  hzNote: "Temperature is a world average with a fixed albedo of 0.30. It shows temperature, not whether anything could live there."
};
