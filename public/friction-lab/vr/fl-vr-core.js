// Pure physics and state core for #31 Friction Lab VR (/study-friction).
// Verbatim port of the inline physics in public/study-friction.html for exact parity.

export const G = 9.81; // m/s^2
export const AUTO_RAMP_RATE = 25; // N/s
export const MAX_SUBSTEP_DT = 1 / 120; // s
export const REST_VELOCITY_EPS = 0.005; // m/s
export const MOTION_ACCEL_EPS = 0.05; // m/s^2
export const MOTION_VEL_EPS = 0.02; // m/s
export const BENCH_HALF_LENGTH_M = 0.45; // +/- 0.45 m fixed bench clamp
export const VR_HAND_DRAG_GAIN = 150; // N/m
export const ARROW_SCALE_M_PER_N = 0.0011;
export const ARROW_MAX_M = 0.50;

export const SEATED_CENTER_Y = 0.95;
export const STANDING_CENTER_Y = 1.25;
export const CENTER_Z = -0.88;

export const OBJECT_MATERIALS = Object.freeze([
  "wood",
  "cardboard",
  "leather",
  "rubber",
  "glass",
  "stone",
  "steel",
  "castiron",
]);

export const SURFACE_MATERIALS = Object.freeze([
  "wood",
  "rubber",
  "leather",
  "glass",
  "ice",
  "concrete",
  "steel",
  "castiron",
]);

export const MATERIAL_LABELS = Object.freeze({
  wood: "Wood",
  cardboard: "Cardboard",
  leather: "Leather",
  rubber: "Rubber",
  glass: "Glass",
  stone: "Stone",
  steel: "Steel",
  castiron: "Cast Iron",
  ice: "Ice",
  concrete: "Concrete",
});

export const MATERIAL_COLORS_HEX = Object.freeze({
  wood: 0xa67c52,
  cardboard: 0xb89668,
  leather: 0x7c4d34,
  rubber: 0x2d3238,
  glass: 0x8ad8f0,
  stone: 0x7e858f,
  steel: 0x9aa7b8,
  castiron: 0x4b525c,
  ice: 0xbbe8ff,
  concrete: 0x8d9299,
});

// All 64 (object, surface) pairs verbatim from public/study-friction.html.
export const FRICTION_TABLE = Object.freeze({
  "wood|wood": { mus: 0.50, muk: 0.30 },
  "wood|steel": { mus: 0.40, muk: 0.25 },
  "wood|rubber": { mus: 0.55, muk: 0.40 },
  "wood|ice": { mus: 0.06, muk: 0.04 },
  "wood|concrete": { mus: 0.55, muk: 0.35 },
  "wood|glass": { mus: 0.35, muk: 0.22 },
  "wood|castiron": { mus: 0.42, muk: 0.28 },
  "wood|leather": { mus: 0.40, muk: 0.28 },

  "steel|wood": { mus: 0.40, muk: 0.25 },
  "steel|steel": { mus: 0.35, muk: 0.25 },
  "steel|rubber": { mus: 0.60, muk: 0.45 },
  "steel|ice": { mus: 0.03, muk: 0.02 },
  "steel|concrete": { mus: 0.50, muk: 0.40 },
  "steel|glass": { mus: 0.25, muk: 0.18 },
  "steel|castiron": { mus: 0.40, muk: 0.29 },
  "steel|leather": { mus: 0.35, muk: 0.24 },

  "cardboard|wood": { mus: 0.45, muk: 0.30 },
  "cardboard|steel": { mus: 0.35, muk: 0.22 },
  "cardboard|rubber": { mus: 0.50, muk: 0.35 },
  "cardboard|ice": { mus: 0.05, muk: 0.03 },
  "cardboard|concrete": { mus: 0.45, muk: 0.30 },
  "cardboard|glass": { mus: 0.30, muk: 0.20 },
  "cardboard|castiron": { mus: 0.38, muk: 0.25 },
  "cardboard|leather": { mus: 0.42, muk: 0.28 },

  "rubber|wood": { mus: 0.55, muk: 0.40 },
  "rubber|steel": { mus: 0.60, muk: 0.45 },
  "rubber|rubber": { mus: 0.95, muk: 0.80 },
  "rubber|ice": { mus: 0.15, muk: 0.08 },
  "rubber|concrete": { mus: 0.90, muk: 0.70 },
  "rubber|glass": { mus: 0.70, muk: 0.55 },
  "rubber|castiron": { mus: 0.68, muk: 0.52 },
  "rubber|leather": { mus: 0.75, muk: 0.58 },

  "stone|wood": { mus: 0.45, muk: 0.30 },
  "stone|steel": { mus: 0.40, muk: 0.28 },
  "stone|rubber": { mus: 0.70, muk: 0.55 },
  "stone|ice": { mus: 0.04, muk: 0.025 },
  "stone|concrete": { mus: 0.60, muk: 0.45 },
  "stone|glass": { mus: 0.30, muk: 0.20 },
  "stone|castiron": { mus: 0.45, muk: 0.32 },
  "stone|leather": { mus: 0.42, muk: 0.29 },

  "glass|wood": { mus: 0.35, muk: 0.22 },
  "glass|steel": { mus: 0.25, muk: 0.18 },
  "glass|rubber": { mus: 0.70, muk: 0.55 },
  "glass|ice": { mus: 0.02, muk: 0.015 },
  "glass|concrete": { mus: 0.40, muk: 0.28 },
  "glass|glass": { mus: 0.30, muk: 0.20 },
  "glass|castiron": { mus: 0.32, muk: 0.22 },
  "glass|leather": { mus: 0.30, muk: 0.20 },

  "castiron|wood": { mus: 0.42, muk: 0.28 },
  "castiron|steel": { mus: 0.40, muk: 0.29 },
  "castiron|rubber": { mus: 0.68, muk: 0.52 },
  "castiron|ice": { mus: 0.025, muk: 0.018 },
  "castiron|concrete": { mus: 0.52, muk: 0.40 },
  "castiron|glass": { mus: 0.32, muk: 0.22 },
  "castiron|castiron": { mus: 0.45, muk: 0.35 },
  "castiron|leather": { mus: 0.40, muk: 0.28 },

  "leather|wood": { mus: 0.40, muk: 0.28 },
  "leather|steel": { mus: 0.35, muk: 0.24 },
  "leather|rubber": { mus: 0.75, muk: 0.58 },
  "leather|ice": { mus: 0.05, muk: 0.03 },
  "leather|concrete": { mus: 0.55, muk: 0.40 },
  "leather|glass": { mus: 0.30, muk: 0.20 },
  "leather|castiron": { mus: 0.40, muk: 0.28 },
  "leather|leather": { mus: 0.50, muk: 0.38 },
});

export const PAIR_PRESETS = Object.freeze({
  slickest: { id: "slickest", label: "Slickest", objectMaterial: "glass", surfaceMaterial: "ice" },
  grippiest: { id: "grippiest", label: "Grippiest", objectMaterial: "rubber", surfaceMaterial: "rubber" },
  everyday: { id: "everyday", label: "Everyday", objectMaterial: "wood", surfaceMaterial: "wood" },
});

export const LIFT_OFF_CAPTION = "Lifted off surface: normal force and friction are 0";

export const MOTION_BADGES = Object.freeze({
  speeding: { state: "speeding", icon: ">>", label: "Speeding up", text: ">> Speeding up" },
  slowing: { state: "slowing", icon: "||", label: "Slowing down", text: "|| Slowing down" },
  starting: { state: "starting", icon: "o", label: "Starting", text: "o Starting" },
  steady: { state: "steady", icon: "=", label: "Steady", text: "Steady" },
});

export const REGIME_BADGES = Object.freeze({
  static: { shape: "square", text: "[=] HOLDING STATIC" },
  sliding: { shape: "triangle", text: "/\\ SLIDING: KINETIC" },
});

export const SELF_CHECK_LEVELS = Object.freeze(["Got It", "Getting There", "Got Stuck"]);

export const FL_VIEWPOINTS = Object.freeze([
  { id: "oblique", label: "Oblique Tabletop", position: [0, 0, 0], yawDeg: 0 },
  { id: "side", label: "Side Profile", position: [0, 0, 0.12], yawDeg: 0 },
  { id: "top", label: "Overhead", position: [0, 0.25, -0.15], yawDeg: 0 },
]);

export function getFriction(objectMat, surfaceMat) {
  const entry = FRICTION_TABLE[objectMat + "|" + surfaceMat];
  if (!entry) {
    throw new Error("No friction entry for " + objectMat + "|" + surfaceMat);
  }
  return entry;
}

export function normalForceFlat(mass) {
  return mass * G;
}

export function normalForceIncline(mass, angleRad) {
  return mass * G * Math.cos(angleRad);
}

export function gravityAlongIncline(mass, angleRad) {
  return mass * G * Math.sin(angleRad);
}

export function resolveFriction(p) {
  const driveForce = p.appliedForce + p.biasForce;
  const maxStatic = p.mus * p.normalForce;

  if (p.regime === "static" && Math.abs(driveForce) <= maxStatic) {
    return { regime: "static", frictionForce: -driveForce, netForce: 0, acceleration: 0 };
  }

  if (Math.abs(p.velocity) < REST_VELOCITY_EPS) {
    if (Math.abs(driveForce) <= maxStatic) {
      return { regime: "static", frictionForce: -driveForce, netForce: 0, acceleration: 0 };
    }
    const dir = driveForce > 0 ? 1 : -1;
    const frictionAtRest = -dir * p.muk * p.normalForce;
    const netAtRest = driveForce + frictionAtRest;
    return {
      regime: "sliding",
      frictionForce: frictionAtRest,
      netForce: netAtRest,
      acceleration: netAtRest / p.mass,
    };
  }

  const vDir = p.velocity > 0 ? 1 : -1;
  const frictionForce = -vDir * p.muk * p.normalForce;
  const netForce = driveForce + frictionForce;
  return {
    regime: "sliding",
    frictionForce,
    netForce,
    acceleration: netForce / p.mass,
  };
}

export function stepFriction(state, phys, dt) {
  const resolved = resolveFriction({
    regime: state.regime,
    velocity: state.velocity,
    appliedForce: phys.appliedForce,
    biasForce: phys.biasForce,
    normalForce: phys.normalForce,
    mus: phys.mus,
    muk: phys.muk,
    mass: phys.mass,
  });
  const velocity = resolved.regime === "static" ? 0 : state.velocity + resolved.acceleration * dt;
  const position = state.position + velocity * dt;
  return {
    regime: resolved.regime,
    velocity,
    position,
    frictionForce: resolved.frictionForce,
    netForce: resolved.netForce,
    acceleration: resolved.acceleration,
  };
}

export function fitSlopeThroughOrigin(points) {
  let sumXY = 0;
  let sumXX = 0;
  for (let i = 0; i < points.length; i++) {
    sumXY += points[i].x * points[i].y;
    sumXX += points[i].x * points[i].x;
  }
  if (sumXX === 0) return null;
  return sumXY / sumXX;
}

export function classifyMotionState(velocity, acceleration) {
  if (Math.abs(acceleration) < MOTION_ACCEL_EPS) return "steady";
  if (Math.abs(velocity) < MOTION_VEL_EPS) return "starting";
  const sameSign = (acceleration > 0) === (velocity > 0);
  return sameSign ? "speeding" : "slowing";
}

export function getMotionBadge(velocity, acceleration) {
  return MOTION_BADGES[classifyMotionState(velocity, acceleration)];
}

export function currentPhys(params) {
  const f = getFriction(params.objectMaterial, params.surfaceMaterial);
  const thetaRad = params.scenario === "incline" ? (params.angleDeg * Math.PI) / 180 : 0;
  const biasForce = params.scenario === "incline" ? gravityAlongIncline(params.mass, thetaRad) : 0;
  const pullRad = params.scenario === "flat" ? (params.pullAngleDeg * Math.PI) / 180 : 0;
  let alongForce;
  let liftForce;
  let normalForce;
  if (params.scenario === "flat") {
    alongForce = params.appliedForce * Math.cos(pullRad);
    liftForce = Math.abs(params.appliedForce) * Math.sin(pullRad);
    normalForce = Math.max(0, normalForceFlat(params.mass) - liftForce);
  } else {
    alongForce = params.appliedForce;
    liftForce = 0;
    normalForce = normalForceIncline(params.mass, thetaRad);
  }
  return {
    mus: f.mus,
    muk: f.muk,
    mass: params.mass,
    normalForce,
    biasForce,
    appliedForce: alongForce,
    rawAppliedForce: params.appliedForce,
    pullAngleRad: pullRad,
    liftForce,
    thetaRad,
    liftedOff: params.scenario === "flat" && normalForce <= 0,
  };
}

export function createFrictionVRState() {
  return {
    scenario: "flat", // "flat" | "incline"
    objectMaterial: "wood",
    surfaceMaterial: "wood",
    mass: 10, // kg
    angleDeg: 0, // -55 to 55
    pullAngleDeg: 0, // 0 to 60
    appliedForce: 0, // -400 to 400 N
    regime: "static",
    velocity: 0,
    position: 0, // clamped to +/- BENCH_HALF_LENGTH_M
    autoRamp: false,
    paused: false,
    muted: true, // VR boots muted for 22-headset room
    standing: false,
    consoleTab: "setup", // "setup" | "push" | "vectors" | "lab"
    selfCheck: "Got It",
    vectors: {
      gravity: true,
      normal: true,
      applied: true,
      friction: true,
      net: true,
      gravComp: false,
    },
    staticTrials: [], // { x: N, y: fsMax }
    kineticTrials: [], // { x: N, y: fk }
    lastBreakawayN: null,
    benchClamped: false,
  };
}

export function resetCrate(state) {
  state.regime = "static";
  state.velocity = 0;
  state.position = 0;
  state.benchClamped = false;
  state.autoRamp = false;
}

export function stepFrictionVR(state, dt) {
  const clampedDt = Math.min(0.1, Math.max(0, dt));
  if (state.paused || clampedDt === 0) {
    const phys = currentPhys(state);
    return {
      phys,
      resolved: resolveFriction({
        regime: state.regime,
        velocity: state.velocity,
        appliedForce: phys.appliedForce,
        biasForce: phys.biasForce,
        normalForce: phys.normalForce,
        mus: phys.mus,
        muk: phys.muk,
        mass: phys.mass,
      }),
    };
  }

  let remaining = clampedDt;
  let lastResult = null;
  let lastPhys = null;

  while (remaining > 1e-9) {
    const subDt = Math.min(MAX_SUBSTEP_DT, remaining);
    remaining -= subDt;

    if (state.autoRamp) {
      state.appliedForce = Math.min(400, state.appliedForce + AUTO_RAMP_RATE * subDt);
    }

    const prevRegime = state.regime;
    const phys = currentPhys(state);
    const next = stepFriction(state, phys, subDt);

    if (prevRegime === "static" && next.regime === "sliding") {
      state.lastBreakawayN = Math.abs(phys.appliedForce + phys.biasForce);
      if (state.autoRamp) {
        state.autoRamp = false;
      }
    }

    state.regime = next.regime;
    state.velocity = next.velocity;

    if (next.position > BENCH_HALF_LENGTH_M) {
      state.position = BENCH_HALF_LENGTH_M;
      state.velocity = 0;
      state.benchClamped = true;
      state.paused = true;
    } else if (next.position < -BENCH_HALF_LENGTH_M) {
      state.position = -BENCH_HALF_LENGTH_M;
      state.velocity = 0;
      state.benchClamped = true;
      state.paused = true;
    } else {
      state.position = next.position;
      state.benchClamped = false;
    }

    lastResult = next;
    lastPhys = phys;
  }

  return { phys: lastPhys, resolved: lastResult };
}

export function recordStaticTrial(state) {
  const phys = currentPhys(state);
  const val = state.lastBreakawayN !== null ? state.lastBreakawayN : phys.mus * phys.normalForce;
  if (phys.normalForce > 0) {
    state.staticTrials.push({ x: phys.normalForce, y: val });
  }
  return fitSlopeThroughOrigin(state.staticTrials);
}

export function recordKineticTrial(state) {
  const phys = currentPhys(state);
  const res = resolveFriction({
    regime: state.regime,
    velocity: state.velocity,
    appliedForce: phys.appliedForce,
    biasForce: phys.biasForce,
    normalForce: phys.normalForce,
    mus: phys.mus,
    muk: phys.muk,
    mass: phys.mass,
  });
  const val = state.regime === "sliding" ? Math.abs(res.frictionForce) : phys.muk * phys.normalForce;
  if (phys.normalForce > 0) {
    state.kineticTrials.push({ x: phys.normalForce, y: val });
  }
  return fitSlopeThroughOrigin(state.kineticTrials);
}

export function getFrictionTelemetry(state) {
  const phys = currentPhys(state);
  const res = resolveFriction({
    regime: state.regime,
    velocity: state.velocity,
    appliedForce: phys.appliedForce,
    biasForce: phys.biasForce,
    normalForce: phys.normalForce,
    mus: phys.mus,
    muk: phys.muk,
    mass: phys.mass,
  });
  const fsMax = phys.mus * phys.normalForce;
  const fk = phys.muk * phys.normalForce;
  const badge = getMotionBadge(state.velocity, res.acceleration);
  const regimeBanner = state.regime === "static" ? "Holding Static" : "Sliding: Kinetic Friction";
  const objName = MATERIAL_LABELS[state.objectMaterial] || state.objectMaterial;
  const surfName = MATERIAL_LABELS[state.surfaceMaterial] || state.surfaceMaterial;

  const lines = [
    regimeBanner + "  |  " + badge.text + "  |  " + objName + " on " + surfName,
    "Normal F = " + phys.normalForce.toFixed(1) + " N  |  max static = " + fsMax.toFixed(1) + " N  |  kinetic = " + fk.toFixed(1) + " N",
    "Applied F = " + state.appliedForce.toFixed(1) + " N  |  Friction = " + res.frictionForce.toFixed(1) + " N  |  Net F = " + res.netForce.toFixed(1) + " N",
    "v = " + state.velocity.toFixed(2) + " m/s  |  a = " + res.acceleration.toFixed(2) + " m/s²  |  static μ " + phys.mus.toFixed(2) + ", kinetic μ " + phys.muk.toFixed(2),
  ];

  if (phys.liftedOff) {
    lines.push(LIFT_OFF_CAPTION);
  } else if (state.consoleTab === "lab") {
    const muS = fitSlopeThroughOrigin(state.staticTrials);
    const muK = fitSlopeThroughOrigin(state.kineticTrials);
    lines.push(
      "Lab trials: static=" + state.staticTrials.length +
      " (fit " + (muS !== null ? muS.toFixed(2) : "none") + ")  kinetic=" + state.kineticTrials.length +
      " (fit " + (muK !== null ? muK.toFixed(2) : "none") + ")"
    );
  } else if (state.scenario === "flat") {
    lines.push("Flat bench (plus or minus 0.45 m)  |  m = " + state.mass + " kg  |  pull angle = " + state.pullAngleDeg + " deg");
  } else {
    const slipDeg = (Math.atan(phys.mus) * 180) / Math.PI;
    lines.push("Incline = " + state.angleDeg + " deg  |  m = " + state.mass + " kg  |  slip angle = " + slipDeg.toFixed(1) + " deg");
  }

  return {
    title: "Friction Lab Telemetry",
    readouts: lines,
    phys,
    resolved: res,
    motionBadge: badge,
    liftedOff: phys.liftedOff,
  };
}
