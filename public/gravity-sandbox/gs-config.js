// Split-World Gravity Sandbox VR: every physics constant in one place (teaching spec v1, section 7).
//
// PROVISIONAL. Tesla has not fact-checked section 7 yet. Swap values here only; no other file holds a physics
// number, so a Tesla pass is a one-file change and the tests re-derive their expectations from this module.
// Nothing in this file is ever shown to a student (spec section 2, rules 1 and 6). Units: SI (m, kg, s), Y up.
//
// Open flags (spec 7.4): J1 Jupiter 1-bar density (RESOLVED by Dimitry: keep, thin 1-bar air), R1 Mars rho, E1 Earth rho, M1 Moon rho = 0, I1 ISS cabin,
// F1/F2 feather, H1 hammer, W1 wrench, C1 g set locked to the Gravity Force Lab, L1 rig height and speed, S1 time step.

/** World halves: uniform downward g (m/s^2) and still-air density rho (kg/m^3). */
export const WORLDS = Object.freeze({
  earth: Object.freeze({ g: 9.82, rho: 1.225 }),   // C1: Gravity Force Lab g. E1: ISA sea level, 15 C.
  moon: Object.freeze({ g: 1.62, rho: 0 }),        // M1: exact vacuum, so hammer and feather fall together.
  mars: Object.freeze({ g: 3.73, rho: 0.020 }),    // R1: fact-sheet style; P / R T gives about 0.015.
  // TODO-J1 resolved: keep, thin 1-bar air (Dimitry, Q1). Value still provisional pending Tesla. 0.16 kg/m^3 is the spec's placeholder for an honest 1-bar
  // H2/He deck, thinner than Earth air, so a feather falls FASTER here than on Earth. Do not invent a thick
  // atmosphere; replace this value only with Tesla's published reference level.
  jupiter: Object.freeze({ g: 24.8, rho: 0.16, todo: "J1" }),
  iss: Object.freeze({ g: 0, rho: 1.20 }),         // I1: cabin frame free fall, pressurized air, no residual g.
});
export const WORLD_ORDER = Object.freeze(["earth", "moon", "mars", "jupiter", "iss"]);

/** Objects: mass m (kg), drag coefficient cd, frontal area a (m^2), contact radius r (m, placeholder collider). */
// Masses: Angelo relay, Tesla-checked per Angelo; pending Dimitry. Rock 0.5 (granite, Tesla/Leo Dec 4) and hammer 1.32; all still provisional.
// Hammer 1.32 kg is the Apollo 15 geology hammer, chosen by Dimitry per Angelo's relay (still provisional).
export const OBJECTS = Object.freeze({
  bowling: Object.freeze({ m: 7.26, cd: 0.50, a: 0.0366, r: 0.108 }),  // 16 lb, 8.5 in ball.
  rock: Object.freeze({ m: 0.5, cd: 0.45, a: 0.0043, r: 0.037 }),    // granite, fist-sized (Angelo extras mass_kg 0.5, Tesla/Leo Dec 4).
  hammer: Object.freeze({ m: 1.32, cd: 0.80, a: 0.010, r: 0.035 }),    // Apollo 15 geology hammer (Dimitry via Angelo, provisional).
  feather: Object.freeze({ m: 0.00080, cd: 1.2, a: 0.020, r: 0.012 }), // F1: target Earth v_t about 0.7 m/s.
  wrench: Object.freeze({ m: 0.45, cd: 0.80, a: 0.008, r: 0.025 }),    // W1: placeholder crew tool.
  labball: Object.freeze({ m: 0.15, cd: 0.47, a: 0.0020, r: 0.025 }),  // rig balls, dense and low drag.
});
export const TRAY_KINDS = Object.freeze(["bowling", "rock", "hammer", "feather", "wrench"]);

/** Integrator (S1): fixed step, implicit drag so the stiff feather stays stable at any throw speed. */
export const SIM = Object.freeze({
  dt: 1 / 240,          // four substeps per 72 Hz frame
  maxFrame: 0.1,        // a long frame is clamped, never integrated in one jump
  buoyancy: false,      // F2: off in v1
});

/** Drop-vs-Launch rig (L1). */
export const RIG = Object.freeze({ height: 1.00, launchSpeed: 3.0 });

/** Floor contact (spec 7.3): heavily damped so objects settle instead of bouncing around the room. */
export const CONTACT = Object.freeze({
  restitution: Object.freeze({ bowling: 0.12, rock: 0.15, hammer: 0.05, feather: 0, wrench: 0.08, labball: 0.1 }),
  friction: 7,          // 1/s horizontal decay while touching a surface
  restSpeed: 0.04,      // below this on a surface, an object is at rest
});

/** Trajectory ribbons (spec 3.6): 30 s trailing life, about 30 Hz samples. Reduced motion shortens the life. */
export const RIBBON = Object.freeze({ life: 30, lifeCalm: 8, hz: 30, maxPoints: 1024, maxRibbons: 16 });

/** Room layout (spec 3.1, 3.4). Border plane is x = 0; Left World is x < 0. The student starts on the seam facing -Z. */
export const ROOM = Object.freeze({
  halfWidth: 3, depthFront: 6, depthBack: 0.8, headroom: 3,
  tableTop: 0.911, tableW: 2.4, tableNearZ: 0.31, tableFarZ: -0.31,  // Angelo v2.2 tray (same as v2.1): 2.40 x 0.62, origin on the floor, oak top at 0.911 m
  rigMountY: 0.900,  // rig_mount_L/R sit in 11 mm recesses; the rig plate (origin at front-edge underside) sits flush here
  respawnRadius: 8, respawnBelow: -2, respawnDelay: 2,
  issCeiling: 2.3,      // ISS half: Angelo's Destiny-like module, 2.3 m floor to ceiling
  issWallZ: 1.15,       // ISS rack faces at z = +/-1.15 (real module width); objects bounce off them
  issEndX: 3.7,         // ISS bulkheads at x = +/-3.7
  jupiterDeckR: 4.98,   // Jupiter: Angelo's octagonal deck, 10.8 m across (inradius); off the deck objects fall and respawn
  snapRadius: 0.08,     // gentle tray snap
  maxThrow: 20,         // m/s cap on a measured release (tracking glitches), well above a real arm
  crossFade: 0.5,       // s, scenery cross-fade on a world switch
});

/** Living worlds (animation contract v1, Angelo env v1.8.1 / v1.5). Every speed, amplitude and cycle for the Earth wind and the
 *  Jupiter sky lives here; nothing is shown to a student. Reduced motion and pause scale the clocks, never the picture.
 *  Quest 3 comfort: the far Jupiter layer and the horizon stay at or under 0.12 deg/s; only the near decks move faster. */
export const ANIM = Object.freeze({
  /** Earth wind on the wind_bark / wind_leaves materials (vertex shader). Wind blows along world +X. */
  wind: Object.freeze({
    dir: Object.freeze([1, 0, 0]),
    tipSway: 0.25,        // m: sway of a full-height tree tip (R = 1, B = 0); scaled by R and (1 - B)
    baseHz: 0.30,         // steady sway frequency
    baseShare: 0.45,      // share of the sway from the steady part; the rest rides the gust envelope
    gustPeriod: 5,        // s: one gust envelope
    gustTravel: 0.03,     // cycles per metre: gusts travel along +X, so neighbours are out of step
    flutterAmp: 0.03,     // m: leaf flutter, weighted by A
    flutterHz: 2.6,       // higher frequency, small amplitude
    maxLean: 0.16,        // sway never exceeds this fraction of a vertex's height above its root (keeps grass from folding)
    refHeight: 14,        // m: when a mesh has no wind weights, sway weight rises with height over this
  }),
  /** Jupiter sky, one sphere, one pass: color = far; mix mid by mid.a; mix near by near.a. */
  jupiter: Object.freeze({
    farDegPerSec: 0.12,   // far layer lateral rotation (cap for comfort; the horizon and the sun live here)
    midDegPerSec: 0.45,   // mid deck flow speed at full belt strength (|R - 0.5| * 2 = 1)
    nearDegPerSec: 0.85,  // near deck flow speed
    midLateralDegPerSec: 0.08,   // gentle lateral drift on top of the belts
    nearLateralDegPerSec: 0.16,
    flowCycle: 50,        // s: two-phase flow-map advection cycle (40 to 60 s keeps it from strobing)
    convectionDegPerSec: 0.20,   // slow upward drift where the flow map's blue channel says rising or sinking
    boil: 0.06,           // subtle brightness boil from the blue channel (0 = off)
    boilHz: 0.05,         // cycles per second
  }),
  /** Clock rates by user state. Pause freezes both clocks. Reduced motion: 0 freezes, a small number only slows. */
  reducedMotion: Object.freeze({ wind: 0, clouds: 0 }),
  /** Quest comfort / low-end switch: Jupiter falls back to the single v1.5 sky below this device memory (GB, where reported). */
  lowEndMemoryGB: 2,
  /** ISS sky (the Earth view past the window) turns about this many degrees per minute. */
  iss: Object.freeze({ skyDegPerMin: 3.9 }),
  /** Inset (m) when clipping each half's env to its own side of X = 0, so a cut face at the seam is discarded. */
  clipInset: 0.005,
  /** Veil sheet on X = 0: covers floor to zenith and both horizons, past the 2500 m sky spheres (camera far is 6000 m). */
  veilRadius: 3000,
  /** Lift the sheet off the floor (m) so it does not z-fight the ground; the floor strip sits just above this. */
  veilLift: 0.008,
});
