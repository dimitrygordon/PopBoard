// Phases of the Moon VR: pure science helpers. No DOM, so Node unit tests can import this file.
// Geometry matches public/study-moon.html: theta = 0 is New Moon, 90 is First Quarter, 180 is Full Moon.

export const SYNODIC_DAYS = 29.53059;
export const SIDEREAL_DAYS = 27.32166;
export const TROPICAL_YEAR_DAYS = 365.25636;
export const I_ORB_DEG = 5.145;
export const I_ORB_EXAG_DEG = 15.0;
export const R_E_KM = 6371;
export const R_M_KM = 1737.4;
export const A_M_KM = 384400;
export const R_SUN_KM = 696340;
export const AU_KM = 149600000;
export const R_U_KM = 4620;
export const SPIN_DEG_PER_DAY = 13.176;
export const JASPER_LAT_DEG = 38.4;
export const SNAP_TURN_DEG = 30;
export const DRAW_CALL_BUDGET = 80;
export const TRIANGLE_BUDGET = 50000;

export const PHASES = Object.freeze([
  { name: "New Moon", short: "New", at: 0 },
  { name: "Waxing Crescent", short: "Wax Cres", at: 45 },
  { name: "First Quarter", short: "1st Qtr", at: 90 },
  { name: "Waxing Gibbous", short: "Wax Gib", at: 135 },
  { name: "Full Moon", short: "Full", at: 180 },
  { name: "Waning Gibbous", short: "Wan Gib", at: 225 },
  { name: "Last Quarter", short: "3rd Qtr", at: 270 },
  { name: "Waning Crescent", short: "Wan Cres", at: 315 }
]);

export function norm360(d) {
  return ((Number(d) % 360) + 360) % 360;
}

export function degToRad(d) {
  return (Number(d) * Math.PI) / 180;
}

export function radToDeg(r) {
  return (Number(r) * 180) / Math.PI;
}

/** Illuminated fraction visible from Earth: k = (1 - cos theta) / 2. */
export function illuminatedFraction(thetaDeg) {
  return (1 - Math.cos(degToRad(norm360(thetaDeg)))) / 2;
}

export function phaseForAngle(thetaDeg) {
  const t = norm360(thetaDeg);
  const idx = Math.floor(norm360(t + 22.5) / 45) % 8;
  return PHASES[idx];
}

export function isWaxing(thetaDeg) {
  const t = norm360(thetaDeg);
  return t > 0 && t < 180;
}

export function cycleDay(thetaDeg) {
  return (norm360(thetaDeg) / 360) * SYNODIC_DAYS;
}

/** Geometric umbra radius at the Moon, km. Spec uses ~4620 km for detection. */
export function geometricUmbraRadiusKm(rEarthKm = R_E_KM) {
  return rEarthKm - A_M_KM * (R_SUN_KM - rEarthKm) / AU_KM;
}

/** Moon ecliptic height z_M = a_M sin(i_orb) sin(theta - Omega_node), km. */
export function moonEclipticZKm(thetaDeg, nodeAngleDeg, iOrbDeg = I_ORB_DEG) {
  return A_M_KM * Math.sin(degToRad(iOrbDeg)) * Math.sin(degToRad(norm360(thetaDeg) - norm360(nodeAngleDeg)));
}

export function angleDeltaDeg(a, b) {
  const d = Math.abs(norm360(a) - norm360(b));
  return Math.min(d, 360 - d);
}

/**
 * Lunar eclipse detector.
 * Returns "umbra" only near Full Moon AND when |z_M| is inside the umbra plus Moon radius.
 */
export function eclipseStatus(thetaDeg, nodeAngleDeg, iOrbDeg = I_ORB_DEG) {
  const nearFull = angleDeltaDeg(thetaDeg, 180) < 2;
  const z = moonEclipticZKm(thetaDeg, nodeAngleDeg, iOrbDeg);
  if (nearFull && Math.abs(z) < R_U_KM + R_M_KM) return "umbra";
  return "clear";
}

/**
 * Moon position on the inclined orbit, diorama meters.
 * theta = 0 toward the Sun (-X). Node angle rotates the line of nodes in the ecliptic.
 */
export function moonOrbitPosition(thetaDeg, nodeAngleDeg, iOrbDeg, radius) {
  const th = degToRad(norm360(thetaDeg));
  const om = degToRad(norm360(nodeAngleDeg));
  const i = degToRad(iOrbDeg);
  const xEcl = -Math.cos(th) * radius;
  const zEcl = -Math.sin(th) * radius;
  const y = Math.sin(i) * Math.sin(th - om) * radius;
  const cosI = Math.cos(i);
  return {
    x: xEcl,
    y,
    z: zEcl * cosI
  };
}

export function vecLen(v) {
  return Math.hypot(v.x, v.y, v.z) || 1;
}

export function vecNorm(v) {
  const L = vecLen(v);
  return { x: v.x / L, y: v.y / L, z: v.z / L };
}

export function vecDot(a, b) {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

/** World-space unit vector of the near-side marker. Tidal lock: this points at Earth. */
export function nearSideWorldDir(thetaDeg, nodeAngleDeg, iOrbDeg, radius = 0.48) {
  const p = moonOrbitPosition(thetaDeg, nodeAngleDeg, iOrbDeg, radius);
  return vecNorm({ x: -p.x, y: -p.y, z: -p.z });
}

export function nearSideTowardEarthDot(thetaDeg, nodeAngleDeg = 0, iOrbDeg = I_ORB_DEG, radius = 0.48) {
  const p = moonOrbitPosition(thetaDeg, nodeAngleDeg, iOrbDeg, radius);
  const towardEarth = vecNorm({ x: -p.x, y: -p.y, z: -p.z });
  return vecDot(nearSideWorldDir(thetaDeg, nodeAngleDeg, iOrbDeg, radius), towardEarth);
}

/** World yaw of the Moon body over a sidereal orbit, radians. Completes 2 pi per orbit. */
export function moonWorldYawRad(thetaDeg) {
  return degToRad(norm360(thetaDeg));
}

export function siderealFromSynodicCheck() {
  return 1 / (1 / SIDEREAL_DAYS - 1 / TROPICAL_YEAR_DAYS);
}

export function defaultMoonState(reduceMotion = false) {
  return {
    thetaDeg: 40,
    playing: !reduceMotion,
    speedDaysPerSec: 1,
    showSunlight: true,
    showOrbitArrows: true,
    showDayNight: true,
    showPhaseLabels: true,
    showAngles: true,
    showLines: true,
    nodeAngleDeg: 90,
    tiltExaggerated: false,
    showShadowCone: false,
    showEquations: false,
    viewpoint: "table",
    heightMode: "seated"
  };
}

export function currentInclinationDeg(state) {
  return state && state.tiltExaggerated ? I_ORB_EXAG_DEG : I_ORB_DEG;
}
