// PopBoard Phase 3 Sim 4: Coriolis Effect & Global Winds
// Pure ES atmospheric dynamics and Coriolis engine (zero DOM / Three.js dependencies).
// Shared bit-for-bit by Desktop Browser and Meta Quest 3S WebXR/VR modes.

export const R_EARTH = 6.371e6; // m (mean Earth radius)
export const T_SIDEREAL_EARTH = 86164.0905; // s (23.9344696 h)
export const OMEGA_EARTH = (2 * Math.PI) / T_SIDEREAL_EARTH; // 7.2921159e-5 rad/s
export const JASPER_LAT_DEG = 38.4; // deg N (Jasper High School, Jasper, IN; 38.39 deg N)
export const JASPER_LON_DEG = -86.93; // deg W
export const RHO_AIR = 1.225; // kg/m^3 (standard sea-level air density)
export const POLE_CLAMP_DEG = 89.5; // deg (clamped 0.5 deg from pole singularity)

export const DEG_TO_RAD = Math.PI / 180;
export const RAD_TO_DEG = 180 / Math.PI;

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function wrapLonDeg(lonDeg) {
  let d = ((lonDeg + 180) % 360 + 360) % 360 - 180;
  if (d === -180) d = 180;
  return d === -0 ? 0 : d;
}

export function formatSpinRatio(omegaRatio) {
  const sign = omegaRatio < 0 ? "-" : "+";
  const mag = Math.abs(omegaRatio);
  const digits = mag > 0 && mag < 0.01 ? 4 : 2;
  return sign + mag.toFixed(digits) + "x";
}

export function wrapHeadingDeg(deg) {
  let d = ((deg % 360) + 360) % 360;
  return d === -0 ? 0 : d;
}

/**
 * Horizontal Coriolis parameter f(phi, Omega) = 2 * Omega * sin(phi).
 * @param {number} latDeg Latitude in degrees [-90, +90]
 * @param {number} [omega=OMEGA_EARTH] Planetary angular velocity in rad/s (signed)
 * @returns {number} f in s^-1
 */
export function coriolisParameter(latDeg, omega = OMEGA_EARTH) {
  const phi = latDeg * DEG_TO_RAD;
  const f = 2 * omega * Math.sin(phi);
  return Math.abs(f) < 1e-16 ? 0 : f;
}

/**
 * Vertical Eotvos acceleration a_z = 2 * Omega * u * cos(phi) (kept for Physics Details footnote).
 */
export function eotvosAcceleration(latDeg, uEast, omega = OMEGA_EARTH) {
  return 2 * omega * uEast * Math.cos(latDeg * DEG_TO_RAD);
}

/**
 * Horizontal Coriolis acceleration components in local East-North coordinates.
 * a_east = +f * v_north, a_north = -f * v_east.
 */
export function coriolisHorizontalAccel(latDeg, uEast, vNorth, omega = OMEGA_EARTH) {
  const f = coriolisParameter(latDeg, omega);
  return {
    f,
    aEast: f * vNorth,
    aNorth: -f * uEast,
    magnitude: Math.abs(f) * Math.hypot(uEast, vNorth),
  };
}

/**
 * Convert compass heading (0 = North, 90 = East, 180 = South, 270 = West) and speed to (uEast, vNorth).
 */
export function headingToUV(headingDeg, speed) {
  const rad = headingDeg * DEG_TO_RAD;
  return {
    u: speed * Math.sin(rad),
    v: speed * Math.cos(rad),
  };
}

/**
 * Convert (uEast, vNorth) to compass heading in [0, 360).
 */
export function uvToHeading(u, v) {
  if (Math.hypot(u, v) < 1e-12) return 0;
  return wrapHeadingDeg(Math.atan2(u, v) * RAD_TO_DEG);
}

/**
 * Signed angular difference (b - a) wrapped to (-180, +180] degrees.
 * Positive = deflected clockwise (to the right of initial heading).
 * Negative = deflected counterclockwise (to the left of initial heading).
 */
export function signedBearingDeltaDeg(initialDeg, currentDeg) {
  let d = ((currentDeg - initialDeg + 540) % 360) - 180;
  if (d <= -180) d += 360;
  return d === -0 ? 0 : d;
}

/**
 * Unit Cartesian vector on sphere from (latDeg, lonDeg).
 */
export function latLonToUnitVec(latDeg, lonDeg) {
  const phi = latDeg * DEG_TO_RAD;
  const lam = lonDeg * DEG_TO_RAD;
  const cosPhi = Math.cos(phi);
  return [
    cosPhi * Math.cos(lam),
    cosPhi * Math.sin(lam),
    Math.sin(phi),
  ];
}

/**
 * Local East and North unit tangent vectors on the sphere at (latDeg, lonDeg).
 */
export function localEastNorthBasis(latDeg, lonDeg) {
  const phi = latDeg * DEG_TO_RAD;
  const lam = lonDeg * DEG_TO_RAD;
  const sinPhi = Math.sin(phi);
  const cosPhi = Math.cos(phi);
  const sinLam = Math.sin(lam);
  const cosLam = Math.cos(lam);
  return {
    east: [-sinLam, cosLam, 0],
    north: [-sinPhi * cosLam, -sinPhi * sinLam, cosPhi],
  };
}

function cross3(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function dot3(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function norm3(a) {
  const m = Math.hypot(a[0], a[1], a[2]);
  return m > 1e-15 ? [a[0] / m, a[1] / m, a[2] / m] : [0, 0, 1];
}

/**
 * Unit normal vector n_gc of the initial great-circle plane for a launch at (lat0Deg, lon0Deg)
 * along compass headingDeg. Used for M2 zero-spin geodesic lateral deflection checks.
 */
export function initialGreatCircleNormal(lat0Deg, lon0Deg, headingDeg) {
  const r0 = latLonToUnitVec(lat0Deg, lon0Deg);
  const { east, north } = localEastNorthBasis(lat0Deg, lon0Deg);
  const h = headingDeg * DEG_TO_RAD;
  const t0 = [
    east[0] * Math.sin(h) + north[0] * Math.cos(h),
    east[1] * Math.sin(h) + north[1] * Math.cos(h),
    east[2] * Math.sin(h) + north[2] * Math.cos(h),
  ];
  return norm3(cross3(r0, t0));
}

/**
 * Geodesic lateral deflection error |r_hat(t) . n_gc| (0 identically on a great circle).
 */
export function geodesicPlaneError(lat0Deg, lon0Deg, headingDeg, latDeg, lonDeg) {
  const nGc = initialGreatCircleNormal(lat0Deg, lon0Deg, headingDeg);
  const r = latLonToUnitVec(latDeg, lonDeg);
  return Math.abs(dot3(r, nGc));
}

// =============================================================================
// Mode A1: Flat Frictionless Polar Turntable (Exact Analytical 2-Frame Solution)
// Mandatory Fix M1: Explicitly a FLAT frictionless turntable (NOT parabolic).
// Pole-origin launches (r0 = 0) yield a straight inertial line and an
// Archimedean spiral in the rotating frame; off-center launches also exhibit
// unbalanced outward centrifugal drift (+Omega^2 * r).
// =============================================================================

export const TURNTABLE_LABEL = "Flat Frictionless Turntable (2D)";
export const TURNTABLE_M1_NOTE =
  "The tabletop turntable is a flat spinning disc, so a ball launched from the center travels in a straight line in space while curving across the spinning surface. On the 3D Earth globe, Earth's slight equatorial bulge balances the outward centrifugal effect so still air stays still.";

/**
 * Evaluate exact analytical Mode A1 flat frictionless turntable state at time t.
 * @param {object} params
 * @param {number} [params.x0=0] Initial rotating-frame x (normalized disc units, radius = 1)
 * @param {number} [params.y0=0] Initial rotating-frame y
 * @param {number} [params.vxR0=0] Initial rotating-frame x velocity (disc units / s)
 * @param {number} [params.vyR0=0.22] Initial rotating-frame y velocity (disc units / s)
 * @param {number} [params.omegaEff=0.45] Signed disc angular velocity (rad/s; +CCW North, -CW South)
 * @param {number} params.t Elapsed time (s)
 */
export function evaluateFlatTurntable({
  x0 = 0,
  y0 = 0,
  vxR0 = 0,
  vyR0 = 0.22,
  omegaEff = 0.45,
  t = 0,
}) {
  // Inertial initial velocity: v_I0 = v_R0 + Omega_eff x r_0
  const vxI0 = vxR0 - omegaEff * y0;
  const vyI0 = vyR0 + omegaEff * x0;

  // Exact inertial straight-line position (zero real horizontal force on flat disc)
  const xI = x0 + vxI0 * t;
  const yI = y0 + vyI0 * t;

  // Exact rotating ground-frame position: rotate inertial vector by theta = -omegaEff * t
  const theta = -omegaEff * t;
  const cosT = Math.cos(theta);
  const sinT = Math.sin(theta);
  const xR = xI * cosT - yI * sinT;
  const yR = xI * sinT + yI * cosT;

  // Rotating-frame velocity: v_R = R(-omega*t) v_I - Omega x r_R
  const vxIrot = vxI0 * cosT - vyI0 * sinT;
  const vyIrot = vxI0 * sinT + vyI0 * cosT;
  const vxR = vxIrot + omegaEff * yR;
  const vyR = vyIrot - omegaEff * xR;

  // Compass-like headings in 2D disc plane (0 = +y, 90 = +x)
  const initialHeadingDeg = uvToHeading(vxR0, vyR0);
  const inertialHeadingDeg = uvToHeading(vxI0, vyI0);
  const rotatingHeadingDeg = uvToHeading(vxR, vyR);
  const bearingDeltaDeg = signedBearingDeltaDeg(initialHeadingDeg, rotatingHeadingDeg);

  return {
    t,
    xI,
    yI,
    xR,
    yR,
    vxI: vxI0,
    vyI: vyI0,
    vxR,
    vyR,
    discAngleRad: omegaEff * t,
    radius: Math.hypot(xR, yR),
    initialHeadingDeg,
    inertialHeadingDeg,
    rotatingHeadingDeg,
    bearingDeltaDeg,
  };
}

/**
 * Sample a full Mode A1 flat frictionless turntable trajectory.
 */
export function simulateFlatTurntable({
  x0 = 0,
  y0 = 0,
  headingDeg = 0,
  speed = 0.22,
  omegaEff = 0.45,
  duration = 4.5,
  steps = 120,
}) {
  const { u: vxR0, v: vyR0 } = headingToUV(headingDeg, speed);
  const points = [];
  const n = Math.max(1, Math.round(steps));
  for (let i = 0; i <= n; i++) {
    const t = (duration * i) / n;
    points.push(evaluateFlatTurntable({ x0, y0, vxR0, vyR0, omegaEff, t }));
  }
  return points;
}

// =============================================================================
// Mode A2: 3D Spherical Oblate-Geoid Parcel Launcher (RK4 Integrator)
// Geoid-balanced horizontal equations on the sphere:
//   du/dt = pgx + f*v + (u*v*tan(phi))/R_E - k*u
//   dv/dt = pgy - f*u - (u^2*tan(phi))/R_E - k*v
//   d(phi)/dt = v / R_E
//   d(lambda)/dt = u / (R_E * cos(phi))
// =============================================================================

export const LAUNCH_PRESETS = Object.freeze([
  {
    id: "north_pole_jasper",
    label: "North Pole -> Jasper",
    shortLabel: "N Pole -> Jasper",
    latDeg: 89.5,
    lonDeg: JASPER_LON_DEG,
    headingDeg: 180, // Due South toward Jasper, IN (Advisory Note 2)
    v0: 100,
    description: "Launch due South from 89.5 deg N along Jasper's meridian (-86.93 deg W).",
  },
  {
    id: "jasper_north",
    label: "Jasper, IN (38.4 deg N)",
    shortLabel: "Jasper 38.4N",
    latDeg: JASPER_LAT_DEG,
    lonDeg: JASPER_LON_DEG,
    headingDeg: 0,
    v0: 100,
    description: "Launch due North from Jasper High School (38.4 deg N, f = +9.06e-5 s^-1).",
  },
  {
    id: "jasper_east",
    label: "Jasper Due East (E-W Test)",
    shortLabel: "Jasper East",
    latDeg: JASPER_LAT_DEG,
    lonDeg: JASPER_LON_DEG,
    headingDeg: 90,
    v0: 100,
    description: "Crushes the N-S myth: Eastward motion at 38.4 deg N deflects South (right).",
  },
  {
    id: "equator_east",
    label: "Equator (0.0 deg)",
    shortLabel: "Equator 0 deg",
    latDeg: 0,
    lonDeg: JASPER_LON_DEG,
    headingDeg: 90,
    v0: 100,
    description: "At 0 deg latitude, f = 0 so horizontal Coriolis deflection vanishes.",
  },
  {
    id: "southern_mirror",
    label: "Southern Mirror (38.4 deg S)",
    shortLabel: "South 38.4S",
    latDeg: -JASPER_LAT_DEG,
    lonDeg: JASPER_LON_DEG,
    headingDeg: 0,
    v0: 100,
    description: "Southern Hemisphere mirror of Jasper (f = -9.06e-5 s^-1): deflects left.",
  },
]);

function sphereDerivatives(state, omega, pgx, pgy, dragK) {
  const { phi, u, v } = state;
  const maxPhi = POLE_CLAMP_DEG * DEG_TO_RAD;
  const phiSafe = clamp(phi, -maxPhi, maxPhi);
  const sinPhi = Math.sin(phiSafe);
  const cosPhi = Math.cos(phiSafe);
  const tanPhi = sinPhi / cosPhi;
  const f = 2 * omega * sinPhi;

  const du = pgx + f * v + (u * v * tanPhi) / R_EARTH - dragK * u;
  const dv = pgy - f * u - (u * u * tanPhi) / R_EARTH - dragK * v;
  const dphi = v / R_EARTH;
  const dlam = u / (R_EARTH * cosPhi);
  return { dphi, dlam, du, dv };
}

/**
 * Advance a 3D spherical parcel by one RK4 step dt (seconds).
 * Handles pole transit cleanly via polar stereographic Cartesian fallback if |lat| > 89.5 deg.
 */
export function stepSphereParcelRK4(state, dt, { omega = OMEGA_EARTH, pgx = 0, pgy = 0, dragK = 0 } = {}) {
  const polarCapRad = 88.5 * DEG_TO_RAD;

  // Polar stereographic Cartesian transit inside |lat| >= 88.5 deg so poleward
  // trajectories cross the pole smoothly onto the opposite meridian without stalling.
  if (Math.abs(state.phi) >= polarCapRad) {
    const hemi = state.phi >= 0 ? 1 : -1;
    const colat = Math.max(0, Math.PI / 2 - Math.abs(state.phi));
    const r = R_EARTH * colat;
    const lam = state.lam;
    const cosL = Math.cos(lam);
    const sinL = Math.sin(lam);

    // Polar plane: e_r = (cos lam, sin lam) points away from pole (-hemi * north),
    // e_theta = (-sin lam, cos lam) points eastward (+u).
    const x0 = r * cosL;
    const y0 = r * sinL;
    const vr0 = -hemi * state.v;
    const vt0 = state.u;
    const vx0 = vr0 * cosL - vt0 * sinL;
    const vy0 = vr0 * sinL + vt0 * cosL;

    // Project horizontal PGF (pgx east, pgy north) into polar plane
    const pgR = -hemi * pgy;
    const pgT = pgx;
    const pgX = pgR * cosL - pgT * sinL;
    const pgY = pgR * sinL + pgT * cosL;

    // Exact Coriolis in polar plane: a_x = +2*omega*vy, a_y = -2*omega*vx for both poles
    const fPlanar = 2 * omega;
    const deriv = (vx, vy) => ({
      ax: pgX + fPlanar * vy - dragK * vx,
      ay: pgY - fPlanar * vx - dragK * vy,
    });

    const d1 = deriv(vx0, vy0);
    const d2 = deriv(vx0 + 0.5 * dt * d1.ax, vy0 + 0.5 * dt * d1.ay);
    const d3 = deriv(vx0 + 0.5 * dt * d2.ax, vy0 + 0.5 * dt * d2.ay);
    const d4 = deriv(vx0 + dt * d3.ax, vy0 + dt * d3.ay);

    const vx1 = vx0 + (dt / 6) * (d1.ax + 2 * d2.ax + 2 * d3.ax + d4.ax);
    const vy1 = vy0 + (dt / 6) * (d1.ay + 2 * d2.ay + 2 * d3.ay + d4.ay);
    const x1 = x0 + 0.5 * (vx0 + vx1) * dt;
    const y1 = y0 + 0.5 * (vy0 + vy1) * dt;

    const r1 = Math.hypot(x1, y1);
    if (r1 < 1e-3) {
      // Directly on the pole: step slightly along velocity direction onto opposite meridian
      const lam1 = Math.atan2(vy1, vx1);
      const vMag = Math.hypot(vx1, vy1);
      return {
        t: state.t + dt,
        phi: hemi * (Math.PI / 2 - 1e-6),
        lam: lam1,
        u: 0,
        v: -hemi * vMag,
      };
    }

    const lam1 = Math.atan2(y1, x1);
    const phi1 = hemi * (Math.PI / 2 - r1 / R_EARTH);
    const vr1 = (x1 * vx1 + y1 * vy1) / r1;
    const vt1 = (-y1 * vx1 + x1 * vy1) / r1;
    return {
      t: state.t + dt,
      phi: phi1,
      lam: lam1,
      u: vt1,
      v: -hemi * vr1,
    };
  }

  const k1 = sphereDerivatives(state, omega, pgx, pgy, dragK);
  const s2 = {
    phi: state.phi + 0.5 * dt * k1.dphi,
    lam: state.lam + 0.5 * dt * k1.dlam,
    u: state.u + 0.5 * dt * k1.du,
    v: state.v + 0.5 * dt * k1.dv,
  };
  const k2 = sphereDerivatives(s2, omega, pgx, pgy, dragK);
  const s3 = {
    phi: state.phi + 0.5 * dt * k2.dphi,
    lam: state.lam + 0.5 * dt * k2.dlam,
    u: state.u + 0.5 * dt * k2.du,
    v: state.v + 0.5 * dt * k2.dv,
  };
  const k3 = sphereDerivatives(s3, omega, pgx, pgy, dragK);
  const s4 = {
    phi: state.phi + dt * k3.dphi,
    lam: state.lam + dt * k3.dlam,
    u: state.u + dt * k3.du,
    v: state.v + dt * k3.dv,
  };
  const k4 = sphereDerivatives(s4, omega, pgx, pgy, dragK);

  let nextPhi = state.phi + (dt / 6) * (k1.dphi + 2 * k2.dphi + 2 * k3.dphi + k4.dphi);
  let nextLam = state.lam + (dt / 6) * (k1.dlam + 2 * k2.dlam + 2 * k3.dlam + k4.dlam);
  let nextU = state.u + (dt / 6) * (k1.du + 2 * k2.du + 2 * k3.du + k4.du);
  let nextV = state.v + (dt / 6) * (k1.dv + 2 * k2.dv + 2 * k3.dv + k4.dv);

  // Reflect cleanly if a large step crosses +/-90 deg
  if (nextPhi > Math.PI / 2) {
    nextPhi = Math.PI - nextPhi;
    nextLam += Math.PI;
    nextU = -nextU;
    nextV = -nextV;
  } else if (nextPhi < -Math.PI / 2) {
    nextPhi = -Math.PI - nextPhi;
    nextLam += Math.PI;
    nextU = -nextU;
    nextV = -nextV;
  }

  return {
    t: state.t + dt,
    phi: nextPhi,
    lam: nextLam,
    u: nextU,
    v: nextV,
  };
}

/**
 * Integrate a 3D spherical parcel trajectory with fixed RK4 substeps (default dt = 60 s).
 */
export function simulateSphereParcel({
  latDeg = JASPER_LAT_DEG,
  lonDeg = JASPER_LON_DEG,
  headingDeg = 0,
  v0 = 100,
  omega = OMEGA_EARTH,
  pgx = 0,
  pgy = 0,
  dragK = 0,
  duration = 21600, // 6 hours
  dt = 60,
  sampleEvery = 1,
} = {}) {
  const safeLat = clamp(latDeg, -POLE_CLAMP_DEG, POLE_CLAMP_DEG);
  const { u: u0, v: vInit } = headingToUV(headingDeg, v0);
  let state = {
    t: 0,
    phi: safeLat * DEG_TO_RAD,
    lam: lonDeg * DEG_TO_RAD,
    u: u0,
    v: vInit,
  };

  const totalSteps = Math.max(1, Math.round(duration / dt));
  const stepDt = duration / totalSteps;
  const stride = Math.max(1, Math.round(sampleEvery));

  const toPoint = (s) => {
    const curLat = s.phi * RAD_TO_DEG;
    const curLon = wrapLonDeg(s.lam * RAD_TO_DEG);
    const inertialLon = wrapLonDeg((s.lam + omega * s.t) * RAD_TO_DEG);
    const speed = Math.hypot(s.u, s.v);
    const bearingDeg = uvToHeading(s.u, s.v);
    const f = coriolisParameter(curLat, omega);
    return {
      t: s.t,
      latDeg: curLat,
      lonDeg: curLon,
      inertialLonDeg: inertialLon,
      u: s.u,
      v: s.v,
      speed,
      bearingDeg,
      bearingDeltaDeg: signedBearingDeltaDeg(headingDeg, bearingDeg),
      f,
      aEast: f * s.v,
      aNorth: -f * s.u,
      aCorMag: Math.abs(f) * speed,
    };
  };

  const samples = [toPoint(state)];
  for (let i = 1; i <= totalSteps; i++) {
    state = stepSphereParcelRK4(state, stepDt, { omega, pgx, pgy, dragK });
    if (i % stride === 0 || i === totalSteps) {
      samples.push(toPoint(state));
    }
  }
  return samples;
}

/**
 * Compute theoretical geostrophic wind speed V_g = |PGF| / |f| and Ekman cross-isobar angle atan(k / |f|).
 */
export function geostrophicAndEkman({ latDeg = JASPER_LAT_DEG, pgfMag = 2.0e-3, dragK = 3.0e-5, omega = OMEGA_EARTH } = {}) {
  const f = coriolisParameter(latDeg, omega);
  const absF = Math.abs(f);
  if (absF < 1e-12) {
    return {
      f: 0,
      geostrophicSpeed: Infinity,
      ekmanAngleDeg: 90,
      cycloneSpin: "NONE",
    };
  }
  return {
    f,
    geostrophicSpeed: pgfMag / absF,
    ekmanAngleDeg: Math.atan(dragK / absF) * RAD_TO_DEG,
    cycloneSpin: f > 0 ? "CCW" : "CW",
  };
}

// =============================================================================
// Mode B: Planetary Spin-Rate & Global Circulation Parameterized Regime Model
// Mandatory Fix M4:
//   - Keep phi_H = clamp(30 * omegaMag^(-0.5), 15, 90)
//   - Attribute to baroclinic eddy-terminated Hadley scaling
//     (Held 2000; Walker & Schneider 2006) and Rhines jet scaling (Rhines 1975)
//     (NOT inviscid Held & Hou 1980 which scales as |Omega|^(-1))
//   - Reported range over 0.55 <= omegaMag < 1.50 is 24.5-40.5 deg
// Q3: Explicit Venus super-rotation disclaimer
// Q4: Explicit Jupiter fractional (angular) Rhines scale L_beta / R_planet note
// =============================================================================

export const MODE_B_MODEL_BADGE =
  "Circulation cells: parameterized eddy-terminated Hadley (Held 2000; Walker & Schneider 2006) & Rhines regime model (not a full 3D GCM)";

export const PLANET_PRESETS = Object.freeze({
  venus: {
    id: "venus",
    name: "Venus",
    subtitle: "Slow Rotator Regime",
    siderealPeriodHours: 243.025 * 24,
    siderealPeriodLabel: "243.0 d (retrograde)",
    omegaRatio: -0.0041,
    retrograde: true,
    radiusEarth: 0.9499,
    disclaimer:
      "Models the slow-rotator 1-cell Hadley regime; real Venus also has ~4-day cloud-top super-rotation driven by thermal tides and wave momentum transport.",
    summary:
      "Single global Hadley cell per hemisphere (0-90 deg): warm air rises at the equator, flows poleward aloft, and sinks at the poles.",
  },
  earth: {
    id: "earth",
    name: "Earth",
    subtitle: "3-Cell Regime",
    siderealPeriodHours: T_SIDEREAL_EARTH / 3600,
    siderealPeriodLabel: "23.93 h (prograde)",
    omegaRatio: 1.0,
    retrograde: false,
    radiusEarth: 1.0,
    disclaimer:
      "3 cells per hemisphere: Hadley (0-30 deg), Ferrel (30-60 deg), Polar (60-90 deg). Jasper, IN (38.4 deg N) sits in the Ferrel Cell under Prevailing Westerlies.",
    summary:
      "ITCZ Low at 0 deg, NE/SE Trade Winds (0-30), Subtropical Highs & Deserts (30), Prevailing Westerlies (30-60), Subpolar Lows (60), Polar Easterlies (60-90).",
  },
  jupiter: {
    id: "jupiter",
    name: "Jupiter",
    subtitle: "Fast Rotator Regime",
    siderealPeriodHours: 9.925,
    siderealPeriodLabel: "9.93 h (prograde)",
    omegaRatio: 2.41,
    retrograde: false,
    radiusEarth: 10.97, // mean R_J = 10.97 R_Earth (11.21 R_Earth equatorial)
    disclaimer:
      "Fast 9.93 h spin and huge radius (10.97 R_Earth mean, 11.21 R_Earth equatorial) shrink the fractional (angular) Rhines scale L_beta / R_planet (~0.048 vs. 0.137 on Earth) even though L_beta in km is larger (~3,400 km vs. ~870 km), packing 7 alternating zonal bands per hemisphere.",
    summary:
      "7 narrow alternating prograde/retrograde zonal jets and cloud belts/zones per hemisphere (14 total pole-to-pole).",
  },
});

/**
 * Compute global circulation cell count, Hadley extent, wind bands, and jet stream latitudes
 * for any signed omegaRatio = Omega / OMEGA_EARTH.
 */
export function computeCirculationRegime(omegaRatio = 1.0) {
  const omegaMag = Math.abs(omegaRatio);
  const spinSign = omegaRatio < 0 ? -1 : 1; // +1 prograde, -1 retrograde

  // Baroclinic eddy-terminated Hadley extent (Held 2000; Walker & Schneider 2006)
  // Over 0.55 <= omegaMag < 1.50, phi_H spans 24.5-40.5 deg.
  const rawHadley = omegaMag > 1e-6 ? 30 * Math.pow(omegaMag, -0.5) : 90;
  let nCells;
  let hadleyEdgeDeg;
  let regimeLabel;

  if (omegaMag < 0.15) {
    nCells = 1;
    hadleyEdgeDeg = 90;
    regimeLabel = "Slow Rotator (1-Cell Global Hadley)";
  } else if (omegaMag < 0.55) {
    nCells = 2;
    hadleyEdgeDeg = clamp(rawHadley, 40.5, 65);
    regimeLabel = "Moderate-Slow Rotator (2-Cell Regime)";
  } else if (omegaMag < 1.5) {
    nCells = 3;
    hadleyEdgeDeg = clamp(rawHadley, 15, 90); // 24.49 to 40.45 deg
    regimeLabel = "Earth-Like (3-Cell Hadley / Ferrel / Polar)";
  } else if (omegaMag < 2.2) {
    nCells = 5;
    hadleyEdgeDeg = clamp(rawHadley, 15, 25);
    regimeLabel = "Fast Rotator (5-Band Multi-Cell)";
  } else {
    nCells = 7;
    hadleyEdgeDeg = clamp(rawHadley, 12, 20);
    regimeLabel = "Rapid Rotator (7 Alternating Zonal Bands)";
  }

  // Build latitude boundaries from 0 to 90 deg in one hemisphere
  const edges = [0];
  if (nCells === 1) {
    edges.push(90);
  } else if (nCells === 2) {
    edges.push(hadleyEdgeDeg, 90);
  } else if (nCells === 3) {
    const ferrelTop = clamp(hadleyEdgeDeg + 30, hadleyEdgeDeg + 15, 78);
    edges.push(hadleyEdgeDeg, ferrelTop, 90);
  } else {
    edges.push(hadleyEdgeDeg);
    const rem = 90 - hadleyEdgeDeg;
    for (let i = 1; i < nCells; i++) {
      edges.push(hadleyEdgeDeg + (rem * i) / (nCells - 1));
    }
  }

  const earthBandNames = ["Trade Winds", "Prevailing Westerlies", "Polar Easterlies"];
  const earthCellNames = ["Hadley Cell", "Ferrel Cell", "Polar Cell"];

  // Construct northern and southern hemisphere bands
  const bands = [];
  for (const hemi of [1, -1]) {
    for (let i = 0; i < nCells; i++) {
      const latMin = edges[i];
      const latMax = edges[i + 1];
      const isDirect = i % 2 === 0;
      // Surface flow in direct cell is equatorward; in indirect cell is poleward
      const meridionalDir = isDirect ? -hemi : hemi; // +1 North, -1 South
      // Coriolis deflects right in NH (hemi*spinSign > 0) and left in SH (hemi*spinSign < 0)
      // For equatorward flow (meridionalDir = -hemi), rightward in NH means Westward (-1);
      // for poleward flow (meridionalDir = +hemi), rightward in NH means Eastward (+1).
      const zonalSign = isDirect ? -spinSign : spinSign; // +1 Eastward (Westerly), -1 Westward (Easterly)
      // Surface wind velocity vector angle (compass heading toward which wind blows)
      // Blowing from NE -> SW is 225 deg (u < 0, v < 0)
      const uUnit = zonalSign * (omegaMag < 0.05 ? 0.25 : 0.78);
      const vUnit = meridionalDir * (omegaMag < 0.05 ? 0.96 : 0.62);
      const surfaceWindDirectionDeg = uvToHeading(uUnit, vUnit);

      const windLabel =
        nCells === 3 && spinSign > 0
          ? i === 0
            ? (hemi > 0 ? "NE Trade Winds" : "SE Trade Winds")
            : earthBandNames[i]
          : zonalSign < 0
            ? "Easterly Belt"
            : "Westerly Belt";

      const cellName =
        nCells === 3
          ? earthCellNames[i]
          : nCells === 1
            ? "Global Hadley Cell"
            : isDirect
              ? "Direct Cell " + (i + 1)
              : "Indirect Cell " + (i + 1);

      bands.push({
        hemisphere: hemi > 0 ? "NH" : "SH",
        hemiSign: hemi,
        index: i,
        latMin: hemi > 0 ? latMin : -latMax,
        latMax: hemi > 0 ? latMax : -latMin,
        absLatMin: latMin,
        absLatMax: latMax,
        cellName,
        windLabel,
        circulationType: isDirect ? "direct" : "indirect",
        // Edges: low-lat edge vs high-lat edge vertical motion
        lowLatEdgeMotion: isDirect ? "rising_low" : "sinking_high",
        highLatEdgeMotion: isDirect ? "sinking_high" : "rising_low",
        zonalSign,
        meridionalDir,
        surfaceWindDirectionDeg,
      });
    }
  }

  // Jet stream latitudes at interior cell boundaries (NH and SH)
  const jetStreamLatitudes = [];
  for (let i = 1; i < edges.length - 1; i++) {
    jetStreamLatitudes.push(edges[i], -edges[i]);
  }

  const periodHours = omegaMag > 1e-6 ? (T_SIDEREAL_EARTH / 3600) / omegaMag : Infinity;

  return {
    omegaRatio,
    omegaMag,
    spinSign,
    retrograde: spinSign < 0,
    periodHours,
    nCells,
    hadleyEdgeDeg,
    edgesDeg: edges,
    regimeLabel,
    bands,
    jetStreamLatitudes,
    modelBadge: MODE_B_MODEL_BADGE,
    scalingCitation: "Held (2000); Walker & Schneider (2006); Rhines (1975)",
  };
}

// =============================================================================
// Mode C: Rossby Number & Scale Check (Sink Drain vs. Hurricane)
// Mandatory Fix M3:
//   - Preset 3b Supercell Mesocyclone (Ro = 33.1) classified as NEGLIGIBLE,
//     matching classifyRossby(33.1) -> NEGLIGIBLE.
//   - Added Preset 3c Mesoscale Convective System / Sea-Breeze Front
//     (L = 50 km, U = 15 m/s, Ro = 3.31) so students see a true TRANSITIONAL case!
// =============================================================================

export const ROSSBY_PRESETS = Object.freeze([
  {
    id: "sink",
    label: "1. Bathroom Sink / Toilet Drain",
    shortLabel: "Sink 0.3m",
    L: 0.3,
    U: 0.5,
    note: "Basin shape, faucet jets, and residual swirl overwhelm Earth's rotation by ~18,000x.",
  },
  {
    id: "dust_devil",
    label: "2. Playground / Local Dust Devil",
    shortLabel: "Dust Devil 20m",
    L: 20,
    U: 10,
    note: "Local surface heating and wind shear dominate; dust devils spin CW or CCW equally.",
  },
  {
    id: "tornado",
    label: "3a. Tornado Funnel",
    shortLabel: "Tornado 500m",
    L: 500,
    U: 30,
    note: "Coriolis is negligible on the funnel itself; ~98% spin CCW in NH only via the parent mesocyclone.",
  },
  {
    id: "mesocyclone",
    label: "3b. Supercell Mesocyclone",
    shortLabel: "Mesocyclone 10km",
    L: 10000,
    U: 30,
    note: "Direct Coriolis Weak / Negligible (Ro = 33.1); inherits CCW rotation from synoptic-scale wind shear.",
  },
  {
    id: "mesoscale_front",
    label: "3c. Mesoscale Convective / Sea-Breeze Front",
    shortLabel: "Mesoscale 50km",
    L: 50000,
    U: 15,
    note: "True transitional mesoscale system (Ro = 3.31 at Jasper): both inertia and Earth's rotation shape the outflow.",
  },
  {
    id: "hurricane",
    label: "4. Hurricane / Mid-Latitude Cyclone",
    shortLabel: "Hurricane 500km",
    L: 500000,
    U: 20,
    note: "Coriolis dominates (Ro = 0.44 at Jasper 38.4 deg N; Ro = 0.80 at 20 deg N). Hurricanes cannot form within ~5 deg of the Equator.",
  },
  {
    id: "trade_winds",
    label: "5. Global Trade Winds / Jet Stream",
    shortLabel: "Trades 3000km",
    L: 3000000,
    U: 15,
    note: "Near-geostrophic planetary balance (Ro = 0.055): Earth's rotation rules the flow.",
  },
]);

/**
 * Compute dimensionless Rossby number Ro = U / (|f| * L).
 */
export function rossbyNumber({ U, L, latDeg = JASPER_LAT_DEG, omega = OMEGA_EARTH }) {
  const absF = Math.abs(coriolisParameter(latDeg, omega));
  if (absF < 1e-12 || L <= 0) return Infinity;
  return U / (absF * L);
}

/**
 * Classify Rossby number into its physical regime.
 */
export function classifyRossby(Ro) {
  if (!Number.isFinite(Ro)) {
    return {
      code: "EQUATOR_ZERO_F",
      label: "Zero Horizontal Coriolis at Equator",
      shortLabel: "Zero f (Equator)",
      tone: "neutral",
    };
  }
  if (Ro > 10) {
    return {
      code: "NEGLIGIBLE",
      label: "Coriolis Negligible - Local Forces Win",
      shortLabel: "Negligible",
      tone: "amber",
    };
  }
  if (Ro >= 1) {
    return {
      code: "TRANSITIONAL",
      label: "Transitional - Both Inertia & Rotation Matter",
      shortLabel: "Transitional",
      tone: "violet",
    };
  }
  if (Ro >= 0.1) {
    return {
      code: "CORIOLIS_DOMINANT",
      label: "Coriolis Dominates - Cyclonic Spin",
      shortLabel: "Coriolis Dominates",
      tone: "cyan",
    };
  }
  return {
    code: "GEOSTROPHIC",
    label: "Near-Geostrophic Planetary Balance",
    shortLabel: "Geostrophic",
    tone: "cyan",
  };
}

/**
 * Full Rossby scale analysis including 10 s deflection, crossing deflection, and inertial circle radius.
 */
export function analyzeRossbyScale({ U, L, latDeg = JASPER_LAT_DEG, omega = OMEGA_EARTH }) {
  const f = coriolisParameter(latDeg, omega);
  const absF = Math.abs(f);
  const Ro = rossbyNumber({ U, L, latDeg, omega });
  const regime = classifyRossby(Ro);
  const tChar = U > 0 ? L / U : Infinity;
  const deflection10s = 0.5 * absF * U * 100; // 0.5 * |f| * U * (10 s)^2 in meters
  const deflectionChar = Number.isFinite(Ro) && Ro > 0 ? L / (2 * Ro) : 0;
  const inertialRadiusM = absF > 1e-12 ? U / absF : Infinity;
  const inertialPeriodHours = absF > 1e-12 ? (2 * Math.PI) / absF / 3600 : Infinity;

  return {
    U,
    L,
    latDeg,
    f,
    absF,
    Ro,
    regime,
    tChar,
    deflection10s,
    deflectionChar,
    inertialRadiusM,
    inertialPeriodHours,
    smallAngleValid: Number.isFinite(Ro) && Ro >= 1,
  };
}

/**
 * Format length in human-readable SI units (um, mm, cm, m, km).
 */
export function formatLengthSI(meters) {
  if (!Number.isFinite(meters)) return "inf";
  const a = Math.abs(meters);
  if (a === 0) return "0 m";
  if (a < 1e-3) return (meters * 1e6).toFixed(2) + " um";
  if (a < 1e-2) return (meters * 1e3).toFixed(2) + " mm";
  if (a < 1) return (meters * 1e2).toFixed(2) + " cm";
  if (a < 1000) return meters.toFixed(2) + " m";
  return (meters / 1000).toFixed(1) + " km";
}
