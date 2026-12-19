// Shared pure-ES physics engine for PopBoard Sim 3: Buoyancy & Fluid Pressure.
// Imported by BOTH Desktop Browser UI and Meta Quest 3S WebXR/VR lab for 100% numeric parity.
// Zero DOM or Three.js dependencies so headless Node unit tests run directly.

export const G_EARTH = 9.80665;
export const G_TITAN = 1.352;
export const TANK_DEPTH = 2.0; // meters (physical hydrostatic depth scale)
export const DEFAULT_DT = 1 / 120; // fixed RK4 timestep (s)
export const ADDED_MASS_COEFF = 0.50; // simplified added-mass term (sphere benchmark)
export const DRAG_COEFF_CUBE = 1.05;
export const LINEAR_DAMPING_C1 = 18.0; // N*s/m classroom settling damping
export const STANDARD_CUBE_VOLUME = 0.0080; // 8.0 L (0.20 m cube)

export const GRAVITIES = Object.freeze({
  earth: Object.freeze({
    id: "earth",
    name: "Earth",
    shortLabel: "Earth (9.81 m/s^2)",
    g: G_EARTH,
  }),
  titan: Object.freeze({
    id: "titan",
    name: "Titan",
    shortLabel: "Titan (1.35 m/s^2)",
    g: G_TITAN,
  }),
});

export const FLUIDS = Object.freeze({
  water: Object.freeze({
    id: "water",
    name: "Fresh Water",
    shortName: "Water",
    rho: 1000,
    P0: 101325,
    mu: 1.00e-3,
    defaultGravity: "earth",
    colorHex: "#56B4E9",
    tooltip:
      "Pure liquid water (1000 kg/m^3, P0 = 101.325 kPa). Ice floats with about 91.7% of its volume underwater in fresh water, about 89.5% in ocean seawater (1025 kg/m^3), and about 74.0% in Dead Sea brine. Treated as incompressible in a tabletop tank (real ocean water compresses ~1.8% at 4 km depth).",
  }),
  brine: Object.freeze({
    id: "brine",
    name: "Dead Sea Brine",
    shortName: "Brine",
    rho: 1240,
    P0: 101325,
    mu: 2.00e-3,
    defaultGravity: "earth",
    colorHex: "#3AA89B",
    tooltip:
      "Dead Sea surface brine (~34% salinity, 1240 kg/m^3). P0 is kept at 101.325 kPa for sea-level comparison; actual Dead Sea elevation is about -441.6 m (about 440 meters below sea level, Dec 2026), where ambient air pressure is ~106.6 to 106.8 kPa. Ice floats at 74.0% submerged.",
  }),
  methane: Object.freeze({
    id: "methane",
    name: "Titan Liquid Methane",
    shortName: "Titan CH4",
    rho: 447, // NIST pure liquid methane at 94 K, 146.7 kPa is 447.14 kg/m^3
    P0: 146700,
    mu: 1.90e-4,
    defaultGravity: "titan",
    colorHex: "#E6B84C",
    tooltip:
      "Pure liquid methane at Titan's 94 K surface (146.7 kPa = 1.448 atm) has density 447 kg/m^3 (NIST 447.14 kg/m^3). Titan's real seas are methane-ethane-nitrogen mixtures, measured at roughly 450 to 650 kg/m^3 depending on composition. Pine wood and water ice both sink.",
  }),
});

export const MATERIALS = Object.freeze({
  pine: Object.freeze({
    id: "pine",
    name: "Pine Wood",
    placard: "PINE 550",
    rho: 550,
    volume: STANDARD_CUBE_VOLUME,
    mass: 550 * STANDARD_CUBE_VOLUME, // 4.40 kg
    colorHex: "#C9965B",
    hatch: "wood",
  }),
  ice: Object.freeze({
    id: "ice",
    name: "Water Ice",
    placard: "ICE 917",
    rho: 917,
    volume: STANDARD_CUBE_VOLUME,
    mass: 917 * STANDARD_CUBE_VOLUME, // 7.336 kg
    colorHex: "#B8E2F4",
    hatch: "ice",
  }),
  aluminum: Object.freeze({
    id: "aluminum",
    name: "Aluminum",
    placard: "AL 2700",
    rho: 2700,
    volume: STANDARD_CUBE_VOLUME,
    mass: 2700 * STANDARD_CUBE_VOLUME, // 21.60 kg
    colorHex: "#9BA7B8",
    hatch: "diagonal",
  }),
  steel: Object.freeze({
    id: "steel",
    name: "Steel",
    placard: "STEEL 7850",
    rho: 7850,
    volume: STANDARD_CUBE_VOLUME,
    mass: 7850 * STANDARD_CUBE_VOLUME, // 62.80 kg
    colorHex: "#64748B",
    hatch: "cross",
  }),
  lead: Object.freeze({
    id: "lead",
    name: "Lead",
    placard: "LEAD 11340",
    rho: 11340,
    volume: STANDARD_CUBE_VOLUME,
    mass: 11340 * STANDARD_CUBE_VOLUME, // 90.72 kg
    colorHex: "#475569",
    hatch: "dots",
  }),
});

export const MATERIAL_ORDER = Object.freeze(["pine", "ice", "aluminum", "steel", "lead"]);
export const FLUID_ORDER = Object.freeze(["water", "brine", "methane"]);

export const MISCONCEPTION_PRESETS = Object.freeze({
  same_mass_float: Object.freeze({
    id: "same_mass_float",
    title: "Same Mass (5 kg, 10 L)",
    mass: 5.0,
    volume: 0.010,
    rho: 500,
    placard: "5kg / 10L",
    colorHex: "#D4A35A",
    hatch: "wood",
    fluidId: "water",
    gravityId: "earth",
    note: "5.0 kg at 10.0 L has density 500 kg/m^3 -> FLOATS at 50% submerged.",
  }),
  same_mass_sink: Object.freeze({
    id: "same_mass_sink",
    title: "Same Mass (5 kg, 2 L)",
    mass: 5.0,
    volume: 0.002,
    rho: 2500,
    placard: "5kg / 2L",
    colorHex: "#8C9BB0",
    hatch: "diagonal",
    fluidId: "water",
    gravityId: "earth",
    note: "Same 5.0 kg mass compressed to 2.0 L has density 2500 kg/m^3 -> SINKS.",
  }),
  same_vol_pine: Object.freeze({
    id: "same_vol_pine",
    title: "Same Vol (8 L Pine)",
    mass: 4.40,
    volume: 0.008,
    rho: 550,
    placard: "PINE 550",
    colorHex: "#C9965B",
    hatch: "wood",
    fluidId: "water",
    gravityId: "earth",
    note: "8.0 L Pine (4.40 kg, 550 kg/m^3) -> FLOATS at 55.0% submerged.",
  }),
  same_vol_al: Object.freeze({
    id: "same_vol_al",
    title: "Same Vol (8 L Al)",
    mass: 21.60,
    volume: 0.008,
    rho: 2700,
    placard: "AL 2700",
    colorHex: "#9BA7B8",
    hatch: "diagonal",
    fluidId: "water",
    gravityId: "earth",
    note: "Same 8.0 L volume in Aluminum (21.60 kg, 2700 kg/m^3) -> SINKS.",
  }),
});

export const SUBMERSIBLES = Object.freeze({
  earth_sub: Object.freeze({
    id: "earth_sub",
    name: "Earth Submersible",
    shortName: "Earth Sub",
    mHull: 8.0, // kg dry hull
    volume: 0.010, // 10.0 L fixed displaced hull volume
    ballastMax: 0.0040, // 4.0 L internal floodable ballast
    H: 0.20, // m vertical height
    A: 0.050, // m^2 effective horizontal cross-section (V / H)
    recommendedFluids: ["water", "brine"],
    note: "8.0 kg hull (empty 800 kg/m^3). Neutral at 50.0% (2.00 L) in Fresh Water and 88.7% (3.55 L) in Dead Sea Brine.",
  }),
  titan_sub: Object.freeze({
    id: "titan_sub",
    name: "Titan Cryo-Submarine",
    shortName: "Titan Sub",
    mHull: 3.0, // kg lightweight composite hull (NASA NIAC concept)
    volume: 0.010, // 10.0 L
    ballastMax: 0.0040, // 4.0 L
    H: 0.20,
    A: 0.050,
    recommendedFluids: ["methane"],
    note: "3.0 kg lightweight composite hull for Titan's 447 kg/m^3 methane seas. Neutral at 82.2% (3.289 L). Cannot submerge in fluids >= 500 kg/m^3.",
  }),
});

export function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

/** Return cube dimensions { V, H, A } for any block volume V (m^3). */
export function cubeGeometry(volume) {
  const V = Math.max(1e-6, Number(volume) || STANDARD_CUBE_VOLUME);
  const H = Math.cbrt(V);
  const A = H * H;
  return { V, H, A };
}

/** Hydrostatic pressure P(h) = P_0 + rho * g * h (Pa) at depth h >= 0 below surface. */
export function hydrostaticPressure(h, rhoFluid, g, P0 = 101325) {
  return P0 + rhoFluid * g * Math.max(0, h);
}

/** Exact pressure-integral proof on a vertical prism of height H and area A at top depth hTop. */
export function pressureIntegralCheck({
  hTop = 0.5,
  H = 0.20,
  A = 0.040,
  rhoFluid = 1000,
  g = G_EARTH,
  P0 = 101325,
} = {}) {
  const hT = Math.max(0, hTop);
  const hB = hT + H;
  const PTop = hydrostaticPressure(hT, rhoFluid, g, P0);
  const PBot = hydrostaticPressure(hB, rhoFluid, g, P0);
  const deltaP = PBot - PTop;
  const FTop = PTop * A;
  const FBot = PBot * A;
  const FNet = FBot - FTop;
  const Fb = rhoFluid * (H * A) * g;
  return {
    hTop: hT,
    hBot: hB,
    PTop,
    PBot,
    deltaP,
    FTop,
    FBot,
    FNet,
    Fb,
    diff: Math.abs(FNet - Fb),
  };
}

/** Exact static buoyancy analysis for any block of mass (kg) and volume (m^3). */
export function analyzeBlock({
  mass,
  volume = STANDARD_CUBE_VOLUME,
  rhoFluid = 1000,
  g = G_EARTH,
  P0 = 101325,
  hTop = 0,
} = {}) {
  const { V, H, A } = cubeGeometry(volume);
  const m = Math.max(1e-4, Number(mass) || 1);
  const rhoObj = m / V;
  const Fg = m * g;
  const FbFull = rhoFluid * V * g;
  const fSubEq = clamp(rhoObj / rhoFluid, 0, 1);
  const VDispEq = fSubEq * V;
  const FbEq = rhoFluid * VDispEq * g;
  const WDispEq = FbEq;
  const WAppEq = Math.max(0, Fg - FbEq);
  const WAppFull = Math.max(0, Fg - FbFull);

  let state = "SINKS";
  if (rhoObj < rhoFluid - 1e-9) state = "FLOATS";
  else if (Math.abs(rhoObj - rhoFluid) <= 1e-9) state = "NEUTRAL";

  const pCheck = pressureIntegralCheck({
    hTop: Math.max(0, hTop),
    H,
    A,
    rhoFluid,
    g,
    P0,
  });

  return {
    mass: m,
    volume: V,
    H,
    A,
    rhoObj,
    rhoFluid,
    g,
    P0,
    state,
    fSubEq,
    VDispEq,
    Fg,
    FbEq,
    WDispEq,
    WAppEq,
    FbFull,
    WAppFull,
    pressure: pCheck,
  };
}

/** Exact submersible ballast and neutral-buoyancy analysis. */
export function analyzeSubmersible({
  subId = "earth_sub",
  ballastFraction = 0.5,
  rhoFluid = 1000,
  g = G_EARTH,
  P0 = 101325,
} = {}) {
  const sub = SUBMERSIBLES[subId] || SUBMERSIBLES.earth_sub;
  const fBallast = clamp(Number(ballastFraction) || 0, 0, 1);
  const ballastVolume = fBallast * sub.ballastMax;
  const ballastMass = rhoFluid * ballastVolume;
  const totalMass = sub.mHull + ballastMass;
  const rhoSub = totalMass / sub.volume;
  const fNeutralRaw = (rhoFluid * sub.volume - sub.mHull) / (rhoFluid * sub.ballastMax);
  const canAchieveNeutral = fNeutralRaw >= -1e-9 && fNeutralRaw <= 1 + 1e-9;
  const fNeutral = canAchieveNeutral ? clamp(fNeutralRaw, 0, 1) : null;
  const neutralVolumeL = canAchieveNeutral ? fNeutral * sub.ballastMax * 1000 : null;
  const Fg = totalMass * g;
  const FbFull = rhoFluid * sub.volume * g;
  const FNetFull = FbFull - Fg;

  let buoyancyState = "NEUTRAL";
  if (Math.abs(rhoSub - rhoFluid) <= 2.5) {
    buoyancyState = "NEUTRAL";
  } else if (rhoSub < rhoFluid) {
    buoyancyState = "RISING";
  } else {
    buoyancyState = "DIVING";
  }

  return {
    sub,
    fBallast,
    ballastVolume,
    ballastVolumeL: ballastVolume * 1000,
    ballastMass,
    totalMass,
    rhoSub,
    rhoFluid,
    fNeutralRaw,
    fNeutral,
    neutralVolumeL,
    canAchieveNeutral,
    Fg,
    FbFull,
    FNetFull,
    buoyancyState,
    P0,
    g,
  };
}

/** Create initial dynamic state for a block or submersible. y = bottom height relative to fluid surface (y < 0 submerged). */
export function createBodyState({
  y = 0.0,
  v = 0.0,
  mass = 4.4,
  volume = STANDARD_CUBE_VOLUME,
  H = null,
  A = null,
} = {}) {
  const geom = cubeGeometry(volume);
  return {
    y: Number(y) || 0,
    v: Number(v) || 0,
    mass: Math.max(1e-4, Number(mass) || 1),
    volume: geom.V,
    H: H !== null ? H : geom.H,
    A: A !== null ? A : geom.A,
  };
}

/** Compute instantaneous forces and hydrostatic pressures at vertical bottom position y. */
export function evaluateBodyAtY(state, { rhoFluid = 1000, g = G_EARTH, P0 = 101325, tankDepth = TANK_DEPTH } = {}) {
  const { y, v, mass, volume, H, A } = state;
  const fSub = clamp(-y / H, 0, 1);
  const VDisp = fSub * volume;
  const Fg = mass * g;
  const Fb = rhoFluid * VDisp * g;
  const WDisp = Fb;
  const onFloor = y <= -tankDepth + 1e-6;
  const NFloor = onFloor ? Math.max(0, Fg - Fb) : 0;
  const WApp = Math.max(0, Fg - Fb);

  // Depth of top and bottom faces below fluid surface (clamped >= 0)
  const yTop = y + H;
  const hTop = Math.max(0, -yTop);
  const hBot = Math.max(0, -y);
  const PTop = hydrostaticPressure(hTop, rhoFluid, g, P0);
  const PBot = hydrostaticPressure(hBot, rhoFluid, g, P0);
  const deltaP = PBot - PTop;
  const FPressureNet = deltaP * A;

  return {
    y,
    v,
    fSub,
    VDisp,
    VDispL: VDisp * 1000,
    Fg,
    Fb,
    WDisp,
    WApp,
    NFloor,
    FNet: Fb - Fg + NFloor,
    hTop,
    hBot,
    PTop,
    PBot,
    deltaP,
    FPressureNet,
    onFloor,
  };
}

/** Advance body state by one fixed RK4 step (dt = 1/120 s by default). */
export function stepBodyRK4(
  state,
  {
    rhoFluid = 1000,
    g = G_EARTH,
    P0 = 101325,
    dt = DEFAULT_DT,
    tankDepth = TANK_DEPTH,
    heldY = null,
    c1 = LINEAR_DAMPING_C1,
    cd = DRAG_COEFF_CUBE,
    cm = ADDED_MASS_COEFF,
  } = {}
) {
  const { mass, volume, H, A } = state;

  // If held by user pointer or spring scale, lock position and zero velocity
  if (heldY !== null && Number.isFinite(heldY)) {
    const clampedY = clamp(heldY, -tankDepth, 0.55);
    state.y = clampedY;
    state.v = 0;
    return evaluateBodyAtY(state, { rhoFluid, g, P0, tankDepth });
  }

  function accel(yVal, vVal) {
    const fSub = clamp(-yVal / H, 0, 1);
    const VDisp = fSub * volume;
    const Fg = mass * g;
    const Fb = rhoFluid * VDisp * g;
    const FDrag = -(c1 * fSub * vVal + 0.5 * rhoFluid * cd * A * fSub * vVal * Math.abs(vVal));
    const mEff = mass + cm * rhoFluid * VDisp;
    return (Fb - Fg + FDrag) / mEff;
  }

  const y0 = state.y;
  const v0 = state.v;

  const k1y = v0;
  const k1v = accel(y0, v0);

  const k2y = v0 + 0.5 * dt * k1v;
  const k2v = accel(y0 + 0.5 * dt * k1y, k2y);

  const k3y = v0 + 0.5 * dt * k2v;
  const k3v = accel(y0 + 0.5 * dt * k2y, k3y);

  const k4y = v0 + dt * k3v;
  const k4v = accel(y0 + dt * k3y, k4y);

  let yNext = y0 + (dt / 6) * (k1y + 2 * k2y + 2 * k3y + k4y);
  let vNext = v0 + (dt / 6) * (k1v + 2 * k2v + 2 * k3v + k4v);

  // Tank floor clamp
  if (yNext <= -tankDepth) {
    yNext = -tankDepth;
    if (vNext < 0) vNext = 0;
  }
  // Upper air ceiling clamp (so light blocks don't fly off-screen on release)
  if (yNext > 0.65) {
    yNext = 0.65;
    if (vNext > 0) vNext = 0;
  }

  state.y = yNext;
  state.v = vNext;

  return evaluateBodyAtY(state, { rhoFluid, g, P0, tankDepth });
}

export const TARGET_DEPTH_MIN = 0.80; // m (exact submersible target zone top)
export const TARGET_DEPTH_MAX = 1.20; // m (exact submersible target zone bottom)

/** Return recommended submersible hull id for a given fluid id. */
export function recommendedSubForFluid(fluidId) {
  return fluidId === "methane" ? "titan_sub" : "earth_sub";
}

/**
 * Exact piecewise waterline mapping from physics bottom position y (m, 0 at surface, -tankDepth at floor)
 * to visual bottom coordinate (px for Desktop yDown=true, world meters for VR yDown=false).
 * Guarantees visual submerged fraction matches physics f_sub to 0.0% error for all -H <= y < 0.
 */
export function mapVisualBottomY({
  y,
  H,
  tankDepth = TANK_DEPTH,
  surfaceY,
  floorY,
  visualH,
  yDown = false,
  airScale = null,
}) {
  const depthSpan = Math.abs(floorY - surfaceY);
  const sAir = airScale !== null ? airScale : depthSpan / Math.max(1e-6, tankDepth);

  if (y >= 0) {
    return yDown ? surfaceY - y * sAir : surfaceY + y * sAir;
  }
  if (y >= -H) {
    const fSub = clamp(-y / Math.max(1e-6, H), 0, 1);
    return yDown ? surfaceY + fSub * visualH : surfaceY - fSub * visualH;
  }
  const subSpan = Math.max(1e-6, tankDepth - H);
  const t = clamp((-y - H) / subSpan, 0, 1);
  const botAtFullSub = yDown ? surfaceY + visualH : surfaceY - visualH;
  return botAtFullSub + t * (floorY - botAtFullSub);
}

/**
 * Normalized hydrostatic gauge pressure depth fraction in [0, 1].
 * Since P_gauge(h) / P_gauge(tankDepth) = (rho * g * h) / (rho * g * tankDepth) = h / tankDepth,
 * this is exact for any gravity g (Earth, Titan, Moon, Mars) and never saturates prematurely.
 */
export function pressureArrowNorm(h, tankDepth = TANK_DEPTH) {
  return clamp(Math.max(0, Number(h) || 0) / Math.max(1e-6, tankDepth), 0, 1);
}

/**
 * Scientifically accurate spring-scale readout caption.
 * A spring scale can only pull upward (T >= 0); when F_b > F_g, the line is slack (T = 0)
 * and W_air - T = F_g != F_b.
 */
export function springScaleCaption({ Fg, Fb, WApp, heldOnScale }) {
  if (!heldOnScale) {
    return {
      title: "SPRING SCALE (IDLE)",
      subtitle: "Click 'Hold on Scale' to weigh",
      slack: false,
      excessUp: 0,
    };
  }
  if (Fb > Fg + 1e-9) {
    const excess = Fb - Fg;
    return {
      title: "SCALE T = 0.00 N (SLACK)",
      subtitle: "Buoyant force exceeds weight (T = 0; line is slack)",
      slack: true,
      excessUp: excess,
    };
  }
  return {
    title: "SCALE T = " + WApp.toFixed(2) + " N",
    subtitle: "W_air - T = " + (Fg - WApp).toFixed(2) + " N = F_b",
    slack: false,
    excessUp: 0,
  };
}
