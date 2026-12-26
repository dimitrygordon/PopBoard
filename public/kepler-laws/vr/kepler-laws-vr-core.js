// Pure physics and state core for #20 Kepler's Laws Sandbox VR (/study-kepler).
// Verbatim RK4 + adaptive substep parity with public/study-kepler.html.
// Incorporates all Tesla-approved wording:
//   - "This planet's path passed inside the star's surface."
//   - "a second sweep of the same length starts right after you press Stop"
//   - "Bound Orbit" for bound trajectories

export const TWO_PI = Math.PI * 2;
export const STAR_COLLISION_RADIUS_AU = 0.06;
export const MAX_ANGLE_PER_SUBSTEP = 0.05;
export const MAX_SUBSTEPS_PER_FRAME = 2000;
export const MIN_R3_EPS = 1e-12;
export const MIN_R2_EPS = 1e-9;
export const ENERGY_ESCAPE_EPS = 1e-6;
export const ECC_CIRCULAR_EPS = 1e-6;
export const MIN_SWEEP_ELAPSED = 0.02;
export const TRAIL_MAX_POINTS = 240;
export const LAUNCH_SPEED_SCALE = 3;

export const TABLE_RADIUS_M = 0.42;
export const SEATED_TABLE_Y = 0.95;
export const STANDING_TABLE_Y = 1.25;
export const AU_TO_TABLE_BASE = 0.11;

export const SCALE_STEPS = Object.freeze([0.5, 1, 2]);
export const SPEED_STEPS = Object.freeze([0.1, 0.25, 0.5, 1, 2, 5]);
export const STAR_MASS_STEPS = Object.freeze([0.5, 1.0, 2.0, 4.0]);
export const LAWS = Object.freeze(["law1", "law2", "law3"]);
export const SELF_CHECK_LEVELS = Object.freeze(["Got It", "Getting There", "Got Stuck"]);

export const KEPLER_WORDING = Object.freeze({
  boundStatus: "Bound Orbit",
  escapeStatus: "Escape Trajectory",
  crashedStatus: "Crashed Into Star",
  noneStatus: "No Planet Selected",
  crashDetail: "This planet's path passed inside the star's surface.",
  law2ComparisonNote: "a second sweep of the same length starts right after you press Stop",
  csvNote: "Export CSV on the desktop page",
  missing: "none",
});

// Colorblind-safe series with explicit shape and label backups (no red-green reliance).
export const PLANET_SERIES = Object.freeze([
  { hex: 0x56b4e9, css: "#56B4E9", shape: "circle", badge: "[O]" },
  { hex: 0xe69f00, css: "#E69F00", shape: "diamond", badge: "[<>]" },
  { hex: 0xcc79a7, css: "#CC79A7", shape: "square", badge: "[]" },
  { hex: 0xd55e00, css: "#D55E00", shape: "triangle", badge: "[^]" },
  { hex: 0x009e73, css: "#009E73", shape: "cross", badge: "[+]" },
  { hex: 0xf0e442, css: "#F0E442", shape: "ring", badge: "[@]" },
]);

export const KEPLER_VIEWPOINTS = Object.freeze([
  { id: "oblique", label: "Oblique 35 deg", position: [0, 0, 0], yawDeg: 0 },
  { id: "topdown", label: "Top-Down", position: [0, 0.34, -0.36], yawDeg: 0 },
]);

export function muOf(starMassSolar) {
  return 4 * Math.PI * Math.PI * starMassSolar;
}

export function gravityAccel(muStar, x, y) {
  const r2 = x * x + y * y;
  const r = Math.sqrt(r2);
  const r3 = r2 * r;
  if (r3 < MIN_R3_EPS) return { ax: 0, ay: 0 };
  const f = -muStar / r3;
  return { ax: f * x, ay: f * y };
}

function derivative(state, muStar) {
  const acc = gravityAccel(muStar, state.x, state.y);
  return { x: state.vx, y: state.vy, vx: acc.ax, vy: acc.ay };
}

function addScaled(state, d, dt) {
  return {
    x: state.x + d.x * dt,
    y: state.y + d.y * dt,
    vx: state.vx + d.vx * dt,
    vy: state.vy + d.vy * dt,
  };
}

export function stepPlanetState(state, muStar, dt) {
  const k1 = derivative(state, muStar);
  const k2 = derivative(addScaled(state, k1, dt / 2), muStar);
  const k3 = derivative(addScaled(state, k2, dt / 2), muStar);
  const k4 = derivative(addScaled(state, k3, dt), muStar);
  return {
    x: state.x + (dt / 6) * (k1.x + 2 * k2.x + 2 * k3.x + k4.x),
    y: state.y + (dt / 6) * (k1.y + 2 * k2.y + 2 * k3.y + k4.y),
    vx: state.vx + (dt / 6) * (k1.vx + 2 * k2.vx + 2 * k3.vx + k4.vx),
    vy: state.vy + (dt / 6) * (k1.vy + 2 * k2.vy + 2 * k3.vy + k4.vy),
  };
}

export function computeAdaptiveSubstepPlan(planets, muStar, frameSimDt) {
  if (frameSimDt <= 0) return { steps: 1, subDt: 0 };
  let dtBound = Infinity;
  for (let i = 0; i < planets.length; i++) {
    const p = planets[i];
    if (p.crashed) continue;
    const r2 = p.x * p.x + p.y * p.y;
    const h = p.x * p.vy - p.y * p.vx;
    const omega = Math.abs(h) / Math.max(r2, MIN_R2_EPS);
    if (omega > 1e-9) dtBound = Math.min(dtBound, MAX_ANGLE_PER_SUBSTEP / omega);
  }
  if (!Number.isFinite(dtBound)) dtBound = frameSimDt;
  const steps = Math.max(1, Math.min(MAX_SUBSTEPS_PER_FRAME, Math.ceil(frameSimDt / dtBound)));
  return { steps, subDt: frameSimDt / steps };
}

export function isStarCollision(x, y, collisionRadius = STAR_COLLISION_RADIUS_AU) {
  return x * x + y * y < collisionRadius * collisionRadius;
}

export function stepPlanets(planets, muStar, frameSimDt, collisionRadius = STAR_COLLISION_RADIUS_AU) {
  if (frameSimDt <= 0 || planets.length === 0) return;
  const plan = computeAdaptiveSubstepPlan(planets, muStar, frameSimDt);
  for (let s = 0; s < plan.steps; s++) {
    for (let i = 0; i < planets.length; i++) {
      const p = planets[i];
      if (p.crashed) continue;
      const next = stepPlanetState(p, muStar, plan.subDt);
      p.x = next.x;
      p.y = next.y;
      p.vx = next.vx;
      p.vy = next.vy;
      if (collisionRadius && isStarCollision(p.x, p.y, collisionRadius)) {
        p.crashed = true;
      }
    }
  }
}

export function orbitalElementsFromState(x, y, vx, vy, muStar, lastPeriapsisDir = null) {
  const r = Math.hypot(x, y);
  const v2 = vx * vx + vy * vy;
  const v = Math.sqrt(v2);
  const energy = v2 / 2 - muStar / r;
  const h = x * vy - y * vx;
  const rdotv = x * vx + y * vy;
  const exFactor = (v2 - muStar / r) / muStar;
  const ex = exFactor * x - (rdotv / muStar) * vx;
  const ey = exFactor * y - (rdotv / muStar) * vy;
  const e = Math.hypot(ex, ey);

  let periapsisDir;
  if (e > ECC_CIRCULAR_EPS) {
    periapsisDir = { x: ex / e, y: ey / e };
  } else if (lastPeriapsisDir) {
    periapsisDir = lastPeriapsisDir;
  } else {
    periapsisDir = r > 1e-9 ? { x: x / r, y: y / r } : { x: 1, y: 0 };
  }

  const isEscape = energy > -ENERGY_ESCAPE_EPS || e >= 1 - 1e-9;
  const periapsisDistance = ((h * h) / muStar) / (1 + e);
  const a = -muStar / (2 * energy);

  let apoapsisDistance = null;
  let period = null;
  let center = null;
  let focus2 = null;
  let semiMinorAxis = null;
  if (!isEscape) {
    apoapsisDistance = a * (1 + e);
    period = TWO_PI * Math.sqrt((a * a * a) / muStar);
    semiMinorAxis = a * Math.sqrt(Math.max(0, 1 - e * e));
    center = { x: -a * e * periapsisDir.x, y: -a * e * periapsisDir.y };
    focus2 = { x: -2 * a * e * periapsisDir.x, y: -2 * a * e * periapsisDir.y };
  }

  return {
    r,
    v,
    energy,
    h,
    e,
    eVec: { x: ex, y: ey },
    a,
    periapsisDistance,
    apoapsisDistance,
    period,
    periapsisDir,
    center,
    focus2,
    semiMinorAxis,
    isEscape,
  };
}

export function sampleEllipsePoints(elements, segments = 96) {
  if (elements.isEscape || elements.a === null) return [];
  const a = elements.a;
  const e = elements.e;
  const p = a * (1 - e * e);
  const u = elements.periapsisDir;
  const perp = { x: -u.y, y: u.x };
  const pts = [];
  for (let i = 0; i <= segments; i++) {
    const nu = (i / segments) * TWO_PI;
    const r = p / (1 + e * Math.cos(nu));
    const cx = Math.cos(nu);
    const cy = Math.sin(nu);
    pts.push({
      x: (cx * u.x + cy * perp.x) * r,
      y: (cx * u.y + cy * perp.y) * r,
    });
  }
  return pts;
}

export function circularVelocity(muStar, r) {
  return Math.sqrt(muStar / r);
}

export function stateFromOrbitalControls(r, thetaDeg, v, launchAngleDeg = 0) {
  const theta = (thetaDeg * Math.PI) / 180;
  const x = r * Math.cos(theta);
  const y = r * Math.sin(theta);
  const radial = { x: Math.cos(theta), y: Math.sin(theta) };
  const tangential = { x: -Math.sin(theta), y: Math.cos(theta) };
  const la = (launchAngleDeg * Math.PI) / 180;
  const dirx = Math.cos(la) * tangential.x + Math.sin(la) * radial.x;
  const diry = Math.cos(la) * tangential.y + Math.sin(la) * radial.y;
  return { x, y, vx: v * dirx, vy: v * diry };
}

export function createDefaultPlanets(starMassSolar = 1.0) {
  const mu = muOf(starMassSolar);
  // Planet 1: r = 1.0 AU, theta = 20 deg, circular speed, mass = 1 Earth
  const s1 = stateFromOrbitalControls(1.0, 20, circularVelocity(mu, 1.0), 0);
  const p1 = {
    id: 1,
    ...s1,
    massEarth: 1,
    crashed: false,
    trail: [{ x: s1.x, y: s1.y }],
  };
  // Planet 2: a = 2.2 AU, e = 0.55, starts at periapsis rp = 0.99 AU, theta = 160 deg, mass = 4 Earth
  const a2 = 2.2;
  const e2 = 0.55;
  const rp2 = a2 * (1 - e2); // 0.99 AU
  const vp2 = Math.sqrt(mu * (2 / rp2 - 1 / a2));
  const s2 = stateFromOrbitalControls(rp2, 160, vp2, 0);
  const p2 = {
    id: 2,
    ...s2,
    massEarth: 4,
    crashed: false,
    trail: [{ x: s2.x, y: s2.y }],
  };
  return [p1, p2];
}

export function createKeplerVRState({ calm = false } = {}) {
  return {
    starMassSolar: 1.0,
    nextPlanetId: 3,
    planets: createDefaultPlanets(1.0),
    selectedId: 2,
    paused: Boolean(calm),
    standing: false,
    activeLaw: "law1",
    consolePage: 0, // 0: main, 1: props, 2: law tools, 3: display
    scaleIdx: 1, // 1x
    speedIdx: 2, // 0.5 yr/s
    simTimeScale: 0.5,
    showAxesLaw1: true,
    extras: {
      orbitPaths: true,
      trails: true,
      fociApsides: true,
      velocityVectors: true,
    },
    sweep: {
      phase: "idle", // idle | primary | comparison | done
      planetId: 2,
      elapsed1: 0,
      area1: 0,
      points1: [],
      elapsed2: 0,
      area2: 0,
      points2: [],
    },
    law3Rows: [],
    selfCheck: "Got It",
  };
}

export function startSweep(state) {
  const p = state.planets.find((x) => x.id === state.selectedId && !x.crashed);
  if (!p) return false;
  state.sweep = {
    phase: "primary",
    planetId: p.id,
    elapsed1: 0,
    area1: 0,
    points1: [{ x: p.x, y: p.y }],
    elapsed2: 0,
    area2: 0,
    points2: [],
  };
  return true;
}

export function stopSweep(state) {
  if (state.sweep.phase !== "primary") return false;
  if (state.sweep.elapsed1 < MIN_SWEEP_ELAPSED) return false;
  const p = state.planets.find((x) => x.id === state.sweep.planetId && !x.crashed);
  if (!p) return false;
  // Comparison sweep starts immediately right after Stop, for the same elapsed time.
  state.sweep.phase = "comparison";
  state.sweep.elapsed2 = 0;
  state.sweep.area2 = 0;
  state.sweep.points2 = [{ x: p.x, y: p.y }];
  return true;
}

export function resetSweep(state) {
  state.sweep = {
    phase: "idle",
    planetId: state.selectedId,
    elapsed1: 0,
    area1: 0,
    points1: [],
    elapsed2: 0,
    area2: 0,
    points2: [],
  };
}

export function recordSelectedPlanetLaw3(state) {
  const p = state.planets.find((x) => x.id === state.selectedId && !x.crashed);
  if (!p) return null;
  const mu = muOf(state.starMassSolar);
  const el = orbitalElementsFromState(p.x, p.y, p.vx, p.vy, mu);
  if (el.isEscape || !(el.a > 0) || !(el.period > 0)) return null;
  const row = {
    id: state.law3Rows.length + 1,
    planetId: p.id,
    a: el.a,
    T: el.period,
    e: el.e,
    starMass: state.starMassSolar,
  };
  state.law3Rows.push(row);
  return row;
}

export function computeLaw3Fit(rows, currentStarMass) {
  const active = rows.filter((r) => Math.abs(r.starMass - currentStarMass) < 1e-6);
  const theoreticalSlope = 1 / currentStarMass;
  if (active.length === 0) {
    return { measuredSlope: null, theoreticalSlope, activeCount: 0, staleCount: rows.length };
  }
  let num = 0;
  let den = 0;
  for (let i = 0; i < active.length; i++) {
    const a3 = active[i].a ** 3;
    const t2 = active[i].T ** 2;
    num += a3 * t2;
    den += a3 * a3;
  }
  return {
    measuredSlope: den > 0 ? num / den : null,
    theoreticalSlope,
    activeCount: active.length,
    staleCount: rows.length - active.length,
  };
}

export function stepKeplerVR(state, rawDt) {
  if (state.paused || state.planets.length === 0) return;
  const dt = Math.min(0.08, Math.max(0, rawDt));
  const frameSimDt = dt * state.simTimeScale;
  if (frameSimDt <= 0) return;
  const mu = muOf(state.starMassSolar);

  stepPlanets(state.planets, mu, frameSimDt, STAR_COLLISION_RADIUS_AU);

  for (let i = 0; i < state.planets.length; i++) {
    const p = state.planets[i];
    if (p.crashed) continue;
    if (state.extras.trails) {
      p.trail.push({ x: p.x, y: p.y });
      if (p.trail.length > TRAIL_MAX_POINTS) p.trail.shift();
    }
  }

  // Sweep accumulation (dA = 0.5 * |h| * simDt)
  const sw = state.sweep;
  if (sw.phase === "primary" || sw.phase === "comparison") {
    const p = state.planets.find((x) => x.id === sw.planetId && !x.crashed);
    if (!p) {
      resetSweep(state);
    } else {
      const h = Math.abs(p.x * p.vy - p.y * p.vx);
      if (sw.phase === "primary") {
        sw.elapsed1 += frameSimDt;
        sw.area1 += 0.5 * h * frameSimDt;
        sw.points1.push({ x: p.x, y: p.y });
      } else if (sw.phase === "comparison") {
        const rem = sw.elapsed1 - sw.elapsed2;
        const step = Math.min(frameSimDt, Math.max(0, rem));
        sw.elapsed2 += step;
        sw.area2 += 0.5 * h * step;
        sw.points2.push({ x: p.x, y: p.y });
        if (sw.elapsed2 >= sw.elapsed1 - 1e-9) {
          sw.phase = "done";
        }
      }
    }
  }
}

export function getPlanetStatus(planet, starMassSolar) {
  if (!planet) {
    return { status: KEPLER_WORDING.noneStatus, detail: KEPLER_WORDING.missing, el: null };
  }
  if (planet.crashed) {
    return { status: KEPLER_WORDING.crashedStatus, detail: KEPLER_WORDING.crashDetail, el: null };
  }
  const el = orbitalElementsFromState(planet.x, planet.y, planet.vx, planet.vy, muOf(starMassSolar));
  if (el.isEscape) {
    return {
      status: KEPLER_WORDING.escapeStatus,
      detail: "e = " + el.e.toFixed(3) + " this planet will never return.",
      el,
    };
  }
  return {
    status: KEPLER_WORDING.boundStatus,
    detail: "e=" + el.e.toFixed(2) + " a=" + el.a.toFixed(2) + " AU T=" + el.period.toFixed(2) + " yr",
    el,
  };
}

export function auToTable(xAu, yAu, state) {
  const s = AU_TO_TABLE_BASE * SCALE_STEPS[state.scaleIdx];
  return { x: xAu * s, z: yAu * s };
}

export function tableToAu(tx, tz, state) {
  const s = AU_TO_TABLE_BASE * SCALE_STEPS[state.scaleIdx];
  return { x: tx / s, y: tz / s };
}

export function getKeplerTelemetry(state) {
  const pIdx = state.planets.findIndex((p) => p.id === state.selectedId);
  const p = pIdx >= 0 ? state.planets[pIdx] : null;
  const series = pIdx >= 0 ? PLANET_SERIES[pIdx % PLANET_SERIES.length] : null;
  const st = getPlanetStatus(p, state.starMassSolar);
  const readouts = [];

  readouts.push({
    label: p ? "Selected: Planet " + p.id : "Status",
    value: st.status,
  });

  if (st.el) {
    readouts.push({
      label: "Dist / Speed",
      value: st.el.r.toFixed(2) + " AU, " + st.el.v.toFixed(2) + " AU/yr",
    });
    readouts.push({
      label: "Orbit e, a, T",
      value: "e " + st.el.e.toFixed(2) + ", a " + st.el.a.toFixed(2) + ", T " + st.el.period.toFixed(2),
    });
  } else {
    readouts.push({ label: "Detail", value: st.detail });
  }

  if (state.activeLaw === "law1" && st.el && !st.el.isEscape) {
    readouts.push({
      label: "Law 1 (b, 2ae)",
      value: "b " + st.el.semiMinorAxis.toFixed(2) + ", 2ae " + (2 * st.el.a * st.el.e).toFixed(2),
    });
  } else if (state.activeLaw === "law2") {
    const sw = state.sweep;
    if (sw.phase === "done" && sw.area1 > 0) {
      const diffPct = (Math.abs(sw.area1 - sw.area2) / sw.area1) * 100;
      readouts.push({
        label: "Law 2 Sweep",
        value: "A1=" + sw.area1.toFixed(3) + " A2=" + sw.area2.toFixed(3) + " (" + diffPct.toFixed(2) + "%)",
      });
    } else {
      readouts.push({
        label: "Law 2 Sweep",
        value: sw.phase === "idle" ? KEPLER_WORDING.law2ComparisonNote : "t=" + sw.elapsed1.toFixed(2) + " yr A1=" + sw.area1.toFixed(3),
      });
    }
  } else if (state.activeLaw === "law3") {
    const fit = computeLaw3Fit(state.law3Rows, state.starMassSolar);
    const mStr = fit.measuredSlope === null ? KEPLER_WORDING.missing : fit.measuredSlope.toFixed(3);
    readouts.push({
      label: "Law 3 T^2/a^3",
      value: "Fit=" + mStr + " | 1/M=" + fit.theoreticalSlope.toFixed(3) + " (" + fit.activeCount + " rows)",
    });
  }

  readouts.push({
    label: "Star",
    value: state.starMassSolar.toFixed(1) + " M_sun",
  });

  return {
    title: "Kepler's Laws Telemetry",
    readouts,
  };
}
