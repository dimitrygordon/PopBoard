// Exoplanet VR system helpers: 180 deg Y rotation, presets, derived quantities.
// Tesla Q4: x_3d = -x_phys, y_3d = +y_phys, z_3d = -z_phys (det = +1).

import {
  R_SUN,
  R_EARTH,
  R_JUP,
  M_SUN,
  M_EARTH,
  M_JUP,
  AU,
  T_SUN,
  mainSequenceStar,
  prepareOrbit,
  orbitState,
  impactParameter,
  transits,
  transitDuration,
  transitDeficit,
  rvSemiAmplitude,
  bulkDensity,
  habitableZone,
  modelFlux,
} from "../../exoplanets-physics.js";

export const Y180_ROTATION = Object.freeze([
  [-1, 0, 0],
  [0, 1, 0],
  [0, 0, -1],
]);

export function det3(m) {
  return (
    m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) -
    m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) +
    m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0])
  );
}

export function physToTable(x, y, z) {
  return { x: -x, y: y, z: -z };
}

export function physVelToTable(vx, vy, vz) {
  return { vx: -vx, vy: vy, vz: -vz };
}

export function mapOrbitState(state) {
  return {
    ...state,
    star: { ...physToTable(state.star.x, state.star.y, state.star.z), ...physVelToTable(state.star.vx, state.star.vy, state.star.vz) },
    planet: { ...physToTable(state.planet.x, state.planet.y, state.planet.z), ...physVelToTable(state.planet.vx, state.planet.vy, state.planet.vz) },
  };
}

export const PRESETS = Object.freeze({
  "hot-jupiter": {
    id: "hot-jupiter",
    label: "Hot Jupiter",
    starMass: 1.0,
    radius: 1.2 * R_JUP,
    mass: 1.0 * M_JUP,
    period: 3.5,
    e: 0,
    omega: Math.PI / 2,
    incDeg: 90,
  },
  "warm-neptune": {
    id: "warm-neptune",
    label: "Warm Neptune",
    starMass: 0.9,
    radius: 3.8 * R_EARTH,
    mass: 17 * M_EARTH,
    period: 12,
    e: 0.05,
    omega: Math.PI / 2,
    incDeg: 89.4,
  },
  "earth-sun": {
    id: "earth-sun",
    label: "Earth-Sun Twin",
    starMass: 1.0,
    radius: R_EARTH,
    mass: M_EARTH,
    period: 365.25,
    e: 0,
    omega: Math.PI / 2,
    incDeg: 90,
  },
  "trappist-1e": {
    id: "trappist-1e",
    label: "TRAPPIST-1 e",
    starMass: 0.089,
    radius: 0.92 * R_EARTH,
    mass: 0.69 * M_EARTH,
    period: 6.1,
    e: 0,
    omega: Math.PI / 2,
    incDeg: 89.86,
  },
  "eclipsing-binary": {
    id: "eclipsing-binary",
    label: "Eclipsing Binary",
    starMass: 1.05,
    radius: 0.28 * R_SUN,
    mass: 0.25 * M_SUN,
    period: 4.2,
    e: 0,
    omega: Math.PI / 2,
    incDeg: 88.5,
    stellar: true,
  },
});

export function buildSandboxTarget(presetId, overrides = {}) {
  const p = { ...PRESETS[presetId] || PRESETS["hot-jupiter"], ...overrides };
  const star = mainSequenceStar(p.starMass);
  star.u1 = 0.4;
  star.u2 = 0.25;
  const inc = ((p.incDeg != null ? p.incDeg : 90) * Math.PI) / 180;
  const planet = {
    name: p.label,
    radius: p.radius,
    mass: p.mass,
    period: p.period,
    e: p.e || 0,
    omega: p.omega != null ? p.omega : Math.PI / 2,
    inc,
    t0: p.t0 != null ? p.t0 : p.period * 0.25,
    stellar: !!p.stellar,
  };
  const orbit = prepareOrbit(star, planet);
  if (p.stellar) orbit.secondaryFlux = 0.08;
  return { star, orbits: [orbit], kind: p.stellar ? "binary" : "planet", presetId: p.id, name: p.label };
}

export function derivedSandbox(target, tDays) {
  const o = target.orbits[0];
  const s = orbitState(o, tDays);
  const mapped = mapOrbitState(s);
  const k = o.radius / o.Rs;
  const b = impactParameter(o);
  const depth = 1 - modelFlux(target, o.t0);
  const dens = bulkDensity(o.mass, o.radius) / 1000;
  return {
    k,
    depth,
    depthPpm: depth * 1e6,
    K: o.K,
    b,
    transits: transits(o),
    T14Hours: transitDuration(o) * 24,
    densityGcm3: dens,
    inFront: s.inFront,
    rv: s.rv,
    mapped,
    hz: habitableZone(target.star.lum, target.star.teff),
    aAU: o.a / AU,
    earthK: R_EARTH / R_SUN,
    earthDepthPpm: Math.pow(R_EARTH / R_SUN, 2) * 1e6,
    tSun: T_SUN,
  };
}

export function visualPlanetRadius(k, trueRatio, starVisR) {
  const scale = trueRatio ? 1 : 3;
  return Math.max(0.004, Math.min(0.045, starVisR * k * scale));
}

export { orbitState, transitDeficit, rvSemiAmplitude, T_SUN, R_EARTH, R_SUN };
