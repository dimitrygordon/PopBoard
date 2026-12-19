// Pure logic, state, and telemetry formatting for #11 Rocket Science & Space Mission + Mars Lander VR.
// Imports rocket-physics.js and ml-model.js read-only so VR matches desktop 1-to-1.

import {
  G0,
  MU_EARTH,
  R_EARTH,
  MU_SUN,
  AU,
  LEO_DV,
  ENGINES,
  EQ_ENGINES,
  PLANETS,
  TARGETS,
  LAUNCH_PRESET,
  KICKS,
  MODES,
  parseQuery,
  thrust,
  veFromIsp,
  weight,
  twr,
  deltaV,
  massRatioFor,
  propFraction,
  staging,
  vCirc,
  vEsc,
  horizontalShot,
  hohmann,
  hohmannPlan,
  transferPos,
  buildRocket,
  idealDv,
  simulate,
  orbitShot,
} from "../rocket-physics.js";

import {
  BODIES,
  LANDER,
  WORLD,
  PAD,
  START,
  LIMITS,
  NOT_TO_SCALE,
  MODEL_NOTE,
  PROFILE,
  terrainAt,
  groundAt,
  twr as landerTwr,
  missionConfig,
  sandboxConfig,
  createLander,
  altitude,
  mass as landerMass,
  fuelFrac,
  step as stepLander,
  judge,
  touchdown,
  headline,
} from "../lander/ml-model.js";

export const ROCKET_ALL_MODES = Object.freeze([...MODES, "mars-lander"]);

// Mandatory Tesla Correction 1: general Hohmann notation valid for both outward and inward transfers.
export const HOHMANN_DV1_EQ = "dv1 = |v_t(r1) - v1|";
export const HOHMANN_DV2_EQ = "dv2 = |v2 - v_t(r2)|";
export const JUPITER_RING_CAPTION = "Jupiter orbit shown closer for visibility";
export const LANDER_TERMINAL_CAPTION = "Approx. terminal speed (current mass, constant air density)";
export const ROCKET_SCALE_NOTE = "Rocket not to scale.";
export const LANDER_SCALE_NOTE = NOT_TO_SCALE;
export const LANDER_MODEL_NOTE = MODEL_NOTE;

export const ROCKET_VIEWPOINTS = Object.freeze([
  Object.freeze({ id: "pad", label: "Pad", position: [0, 0, 0.25], yawDeg: 0 }),
  Object.freeze({ id: "side", label: "Trajectory side view", position: [0.45, 0.1, 0.15], yawDeg: -25 }),
  Object.freeze({ id: "overview", label: "Overview", position: [0, 0.45, 0.35], yawDeg: 0 }),
]);

export const SELF_CHECK_LEVELS = Object.freeze(["Got It", "Getting There", "Got Stuck"]);

export function fmtClean(x, digits = 3) {
  if (!Number.isFinite(x)) return "n/a";
  if (Math.abs(x) < 1e-9) return "0";
  return Number(x.toPrecision(digits)).toString();
}

/**
 * Mandatory Tesla Correction 1:
 * Outward transfers (r1 < r2, Mars & Jupiter) depart at perihelion (prograde) and arrive at aphelion (prograde).
 * Inward Venus transfer (r1 = 1.000 AU > r2 = 0.723 AU) departs at aphelion (retrograde) and arrives at perihelion (retrograde).
 */
export function getHohmannApsisLabels(targetId) {
  const key = PLANETS[targetId] ? targetId : "mars";
  const r1 = PLANETS.earth.aAU;
  const r2 = PLANETS[key].aAU;
  const inward = r2 < r1;
  return {
    targetId: key,
    targetName: PLANETS[key].name,
    direction: inward ? "inward" : "outward",
    burnDirection: inward ? "retrograde" : "prograde",
    departureApsis: inward ? "aphelion" : "perihelion",
    arrivalApsis: inward ? "perihelion" : "aphelion",
    departureLabel: inward ? "aphelion (retrograde)" : "perihelion (prograde)",
    arrivalLabel: inward ? "perihelion (retrograde)" : "aphelion (prograde)",
    eqDv1: HOHMANN_DV1_EQ,
    eqDv2: HOHMANN_DV2_EQ,
    ringCaption: key === "jupiter" ? JUPITER_RING_CAPTION : "",
  };
}

/**
 * Compute approximate terminal speed for Mars Lander (Tesla Q8).
 * F_d = 0.5 * rho * cdA * v_t^2 = m * g  =>  v_t = sqrt(2 * m * g / (rho * cdA)).
 */
export function approxLanderTerminalSpeed(L) {
  const body = BODIES[L.cfg.body] || BODIES.mars;
  if (!L.cfg.air || body.rho <= 0) return Infinity;
  const m = landerMass(L);
  return Math.sqrt((2 * m * body.g) / (body.rho * L.cfg.cdA));
}

export function createRocketVRState(search = "", { calm = false } = {}) {
  const params = new URLSearchParams(search);
  const rawMode = (params.get("mode") || "").toLowerCase();
  const isLander = rawMode === "mars-lander" || rawMode === "lander";
  const parsed = parseQuery(search);
  const mode = isLander ? "mars-lander" : (parsed && parsed.mode ? parsed.mode : "thrust");

  const landerCfg = missionConfig();
  const lander = createLander(landerCfg);
  lander.state = calm ? "ready" : "flying";

  return {
    mode,
    paused: Boolean(calm),
    standing: false,
    selfCheck: null,
    // Thrust mode defaults
    mdot: 300,
    ve: 3000,
    massT: 60,
    // Rocket equation & staging defaults
    eqEngine: "f1",
    massRatio: 8,
    payloadShare: 0.02,
    structShare: 0.10,
    // Launch & sandbox defaults
    kickKey: "medium",
    rocketCfg: { ...LAUNCH_PRESET },
    launchSim: simulate(LAUNCH_PRESET, KICKS.medium),
    launchPlaybackT: 0,
    // Orbits mode defaults
    orbitAltKm: 400,
    orbitSpeedKms: 7.7,
    // Hohmann ("To Mars") defaults
    hohmannTarget: "mars",
    parkKm: 300,
    hohmannProgress: 0,
    hohmannPlaying: !calm,
    // Mars Lander
    landerTab: "mission",
    lander,
    firing: false,
  };
}

export function setRocketMode(state, mode) {
  if (ROCKET_ALL_MODES.includes(mode)) {
    state.mode = mode;
    if (mode === "launch") {
      state.launchSim = simulate(state.rocketCfg, KICKS[state.kickKey] || KICKS.medium);
      state.launchPlaybackT = 0;
    } else if (mode === "mars-lander") {
      resetLander(state);
    }
  }
  return state;
}

export function resetLander(state, sandboxOpts = null) {
  const cfg = state.landerTab === "sandbox" ? sandboxConfig(sandboxOpts || {}) : missionConfig();
  state.lander = createLander(cfg);
  state.lander.state = state.paused ? "ready" : "flying";
  state.firing = false;
  return state.lander;
}

export function tiltLanderByDeg(state, deltaDeg) {
  const maxTilt = state.lander.cfg.maxTilt || LANDER.maxTilt;
  const next = Math.max(-maxTilt, Math.min(maxTilt, state.lander.tilt + deltaDeg));
  state.lander.tilt = next;
  return next;
}

export function stepRocketVR(state, dtSec) {
  if (state.paused || dtSec <= 0) return;
  const dt = Math.min(dtSec, 0.05);
  if (state.mode === "hohmann" && state.hohmannPlaying) {
    state.hohmannProgress = (state.hohmannProgress + dt * 0.12) % 1;
  } else if (state.mode === "launch" || state.mode === "sandbox") {
    const maxT = state.launchSim && state.launchSim.pts && state.launchSim.pts.length
      ? state.launchSim.pts[state.launchSim.pts.length - 1].t
      : 300;
    state.launchPlaybackT = (state.launchPlaybackT + dt * 35) % Math.max(1, maxT);
  } else if (state.mode === "mars-lander") {
    const L = state.lander;
    if (L.state === "ready" && state.firing) L.state = "flying";
    if (L.state === "flying") {
      L.firing = Boolean(state.firing);
      stepLander(L, dt);
    }
  }
}

export function getRocketTelemetry(state) {
  const m = state.mode;
  if (m === "thrust") {
    const F = thrust(state.mdot, state.ve);
    const W = weight(state.massT * 1000, G0);
    const ratio = twr(F, state.massT * 1000);
    const lifts = ratio > 1;
    return {
      mode: m,
      title: "Thrust & Newton's 3rd Law",
      caption: "Thrust comes from throwing exhaust backward (Newton's third law).",
      readouts: [
        { id: "force", label: "Thrust F = mdot * ve", value: fmtClean(F / 1000, 3) + " kN" },
        { id: "weight", label: "Weight m * g0", value: fmtClean(W / 1000, 3) + " kN" },
        { id: "twr", label: "TWR", value: fmtClean(ratio, 3) + (lifts ? " [OK] Lifts off" : " [!] Stays on pad") },
        { id: "scale", label: "Note", value: ROCKET_SCALE_NOTE },
      ],
    };
  }

  if (m === "equation") {
    const eng = ENGINES[state.eqEngine] || ENGINES.f1;
    const ve = veFromIsp(eng.ispVac);
    const dv = deltaV(ve, state.massRatio, 1);
    const pf = propFraction(state.massRatio) * 100;
    return {
      mode: m,
      title: "Tsiolkovsky Rocket Equation",
      caption: "dv = Isp * g0 * ln(m0 / mf)",
      readouts: [
        { id: "eng", label: "Engine / ve", value: eng.name + " (" + fmtClean(ve, 4) + " m/s)" },
        { id: "mr", label: "Mass ratio m0/mf", value: fmtClean(state.massRatio, 3) },
        { id: "dv", label: "Delta-v", value: fmtClean(dv / 1000, 3) + " km/s" },
        { id: "pf", label: "Propellant share", value: fmtClean(pf, 3) + "%" },
      ],
    };
  }

  if (m === "staging") {
    const eng = ENGINES[state.eqEngine] || ENGINES.f1;
    const ve = veFromIsp(eng.ispVac);
    const st = staging(ve, state.payloadShare, state.structShare);
    return {
      mode: m,
      title: "Staging Advantage",
      caption: "Dropping empty tanks raises mass ratio for the upper stage.",
      readouts: [
        { id: "dv1", label: "Single stage dv", value: fmtClean(st.dv1 / 1000, 3) + " km/s" },
        { id: "dv2", label: "Two stages dv", value: fmtClean(st.dv2 / 1000, 3) + " km/s" },
        { id: "gain", label: "Staging gain", value: "+" + fmtClean((st.dv2 - st.dv1) / 1000, 3) + " km/s" },
        { id: "leo", label: "LEO target", value: fmtClean(LEO_DV / 1000, 2) + " km/s" },
      ],
    };
  }

  if (m === "orbits") {
    const shot = orbitShot(state.orbitAltKm, state.orbitSpeedKms);
    return {
      mode: m,
      title: "Orbital Speeds",
      caption: "v_c = sqrt(mu / r), v_esc = sqrt(2 * mu / r)",
      readouts: [
        { id: "alt", label: "Altitude / Speed", value: state.orbitAltKm + " km, " + fmtClean(state.orbitSpeedKms, 3) + " km/s" },
        { id: "vc", label: "Circular v_c", value: fmtClean(shot.vc / 1000, 3) + " km/s" },
        { id: "vesc", label: "Escape v_esc", value: fmtClean(shot.ve / 1000, 3) + " km/s" },
        { id: "kind", label: "Outcome", value: String(shot.kind) },
      ],
    };
  }

  if (m === "hohmann") {
    const plan = hohmannPlan(state.hohmannTarget, state.parkKm);
    const apsis = getHohmannApsisLabels(state.hohmannTarget);
    return {
      mode: m,
      title: "Hohmann Transfer: Earth to " + apsis.targetName,
      caption: HOHMANN_DV1_EQ + ", " + HOHMANN_DV2_EQ,
      apsis,
      plan,
      readouts: [
        { id: "eq", label: "Equations", value: HOHMANN_DV1_EQ + ", " + HOHMANN_DV2_EQ },
        { id: "dep", label: "Departure", value: apsis.departureLabel + ": " + fmtClean(plan.dvDepart / 1000, 3) + " km/s" },
        { id: "arr", label: "Arrival", value: apsis.arrivalLabel + ": " + fmtClean(plan.dv2 / 1000, 3) + " km/s" },
        { id: "time", label: "Transfer / Phase", value: fmtClean(plan.days, 4) + " d, " + fmtClean(plan.phaseDeg, 3) + " deg" },
        ...(apsis.ringCaption ? [{ id: "ring", label: "Scale note", value: apsis.ringCaption }] : []),
      ],
    };
  }

  if (m === "mars-lander") {
    const L = state.lander;
    const body = BODIES[L.cfg.body] || BODIES.mars;
    const alt = Math.max(0, altitude(L));
    const fuelPct = Math.round(fuelFrac(L) * 100);
    const vt = approxLanderTerminalSpeed(L);
    const currentTwr = landerTwr(L.cfg, body.g);
    const statusText = L.state === "flying" || L.state === "ready" ? L.state : headline(L);
    return {
      mode: m,
      title: "Mars Lander (" + body.name + ", g=" + body.g + " m/s^2)",
      caption: LANDER_TERMINAL_CAPTION + ": " + (Number.isFinite(vt) ? fmtClean(vt, 3) + " m/s" : "n/a (vacuum)"),
      gravity: body.g,
      terminalSpeed: vt,
      readouts: [
        { id: "alt", label: "Alt / Descent", value: fmtClean(alt, 3) + " m, vy=" + fmtClean(L.vy, 3) + " m/s" },
        { id: "lat", label: "Sideways / Tilt", value: "vx=" + fmtClean(L.vx, 3) + " m/s, " + fmtClean(L.tilt, 2) + " deg" },
        { id: "fuel", label: "Fuel / TWR", value: fuelPct + "%, TWR " + fmtClean(currentTwr, 2) },
        { id: "status", label: "Status", value: statusText + " (" + LANDER_SCALE_NOTE + ")" },
      ],
    };
  }

  // Launch or Sandbox
  const sim = state.launchSim || simulate(state.rocketCfg, KICKS[state.kickKey] || KICKS.medium);
  const spec = buildRocket(state.rocketCfg);
  const idv = idealDv(state.rocketCfg);
  return {
    mode: m,
    title: m === "sandbox" ? "Rocket Sandbox" : "Gravity-Turn Launch",
    caption: ROCKET_SCALE_NOTE,
    readouts: [
      { id: "mass", label: "Liftoff / TWR", value: fmtClean(spec.m0, 3) + " t, TWR " + fmtClean(spec.twr0, 2) },
      { id: "dv", label: "Ideal delta-v", value: fmtClean(idv / 1000, 3) + " km/s" },
      { id: "res", label: "Result", value: String(sim.kind || "suborbital") },
      { id: "ap", label: "Pe / Ap alt", value: fmtClean(sim.periKm, 3) + " / " + fmtClean(sim.apoKm, 3) + " km" },
    ],
  };
}

export {
  G0,
  MU_EARTH,
  R_EARTH,
  MU_SUN,
  AU,
  LEO_DV,
  ENGINES,
  PLANETS,
  TARGETS,
  BODIES,
  LANDER,
  WORLD,
  PAD,
  LIMITS,
  PROFILE,
  thrust,
  veFromIsp,
  deltaV,
  staging,
  hohmann,
  hohmannPlan,
  transferPos,
  orbitShot,
  simulate,
  judge,
  terrainAt,
  groundAt,
};
