// Pure physics and state core for #19 Space Sandbox VR (/study-sandbox).
// Verbatim numerical parity with public/study-sandbox.html inline physics.
// Mandatory Tesla fix: Plummer-softened gravity a_vec = G * m * r_vec / (d^2 + s^2)^(3/2)
// and scalar magnitude a = G * m * d / (d^2 + s^2)^(3/2).

export const G = 0.6;
export const SOFTENING = 4;
export const EARTH_MASS = 1;
export const EARTH_RADIUS = 1;
export const SUN_MASS = 50;
export const SUN_RADIUS = 20;
export const STAR_RADIUS_CUTOFF = 6;
export const BLACK_HOLE_DENSITY = 6;
export const MASS_MIN = 0.05;
export const MASS_MAX = 4000;
export const RADIUS_MIN = 0.15;
export const RADIUS_MAX = 60;
export const DEFAULT_MASS = 1;
export const DEFAULT_RADIUS = 1;
export const DEFAULT_COLOR = Object.freeze({ r: 90, g: 200, b: 120 });
export const TRAIL_MAX_POINTS = 260;
export const LAUNCH_SPEED_SCALE = 0.35;
export const MERGE_OVERLAP_FRACTION = 0.65;
export const MAX_SUBSTEP_DT = 1 / 120;
export const MAX_BODIES = 160;
export const HAS_CRAZY_ROTATION = false;
export const AUTO_CENTER_MOVES_CAMERA = false;

export const TABLE_RADIUS_M = 0.45;
export const SEATED_TABLE_Y = 0.95;
export const STANDING_TABLE_Y = 1.25;
export const WORLD_TO_TABLE_BASE = 0.004;

export const SCALE_STEPS = Object.freeze([0.5, 1, 2, 4]);
export const SPEED_STEPS = Object.freeze([0.25, 0.5, 1, 2, 5]);
export const ORBIT_ASSIST_MODES = Object.freeze(["off", "smart", "closest", "biggest"]);
export const PLACE_MODES = Object.freeze(["object", "comet", "cluster"]);
export const SELF_CHECK_LEVELS = Object.freeze(["Got It", "Getting There", "Got Stuck"]);

export const CAPTIONS = Object.freeze({
  softening: "Close passes are softened in this simulation.",
  merge: "Merges keep momentum, not kinetic energy.",
  blackHole: "A black hole pulls by gravity only",
  blackHoleHint: "An object with large mass but a small radius will become a black hole! (The size at which this happens has been exaggerated to make black holes more visible.)",
  orbitAssistHint: "Attempts to orbit around the biggest object or cluster, even if a smaller object is closer.",
});

export const SPACE_SANDBOX_VIEWPOINTS = Object.freeze([
  { id: "oblique", label: "Oblique", position: [0, 0, 0], yawDeg: 0 },
  { id: "topdown", label: "Top-Down", position: [0, 0.32, -0.35], yawDeg: 0 },
]);

/**
 * Scalar Plummer-softened gravitational acceleration magnitude:
 *   a = G * m * d / (d^2 + s^2)^(3/2)
 */
export function softenedGravityMagnitude(gConst, mass, dist, softening = SOFTENING) {
  if (!(dist > 0) || !(mass > 0)) return 0;
  const denom = Math.pow(dist * dist + softening * softening, 1.5);
  return (gConst * mass * dist) / denom;
}

/**
 * Pairwise N-body accelerations matching study-sandbox.html verbatim:
 *   a_i = sum_{j != i} G * m_j * (r_j - r_i) / (d^2 + s^2)^(3/2)
 */
export function computeAccelerations(particles, gConst = G, softening = SOFTENING) {
  const n = particles.length;
  const ax = new Array(n).fill(0);
  const ay = new Array(n).fill(0);
  const s2 = softening * softening;
  for (let i = 0; i < n; i++) {
    const pi = particles[i];
    for (let j = i + 1; j < n; j++) {
      const pj = particles[j];
      const dx = pj.x - pi.x;
      const dy = pj.y - pi.y;
      const distSq = dx * dx + dy * dy + s2;
      const invDist3 = 1 / (distSq * Math.sqrt(distSq));
      const f = gConst * invDist3;
      ax[i] += dx * f * pj.mass;
      ay[i] += dy * f * pj.mass;
      ax[j] -= dx * f * pi.mass;
      ay[j] -= dy * f * pi.mass;
    }
  }
  return { ax, ay };
}

/**
 * Semi-implicit (symplectic) Euler step matching study-sandbox.html verbatim.
 */
export function stepPhysics(particles, dt, gConst = G, softening = SOFTENING) {
  const n = particles.length;
  if (n === 0 || dt === 0) return;
  const acc = computeAccelerations(particles, gConst, softening);
  for (let i = 0; i < n; i++) {
    particles[i].ax = acc.ax[i];
    particles[i].ay = acc.ay[i];
    particles[i].vx += acc.ax[i] * dt;
    particles[i].vy += acc.ay[i] * dt;
  }
  for (let i = 0; i < n; i++) {
    particles[i].x += particles[i].vx * dt;
    particles[i].y += particles[i].vy * dt;
  }
}

export function classify(mass, radius, wasBlackHole = false) {
  if (wasBlackHole) return "blackhole";
  const density = mass / (radius * radius * radius);
  if (density > BLACK_HOLE_DENSITY) return "blackhole";
  if (radius >= STAR_RADIUS_CUTOFF) return "star";
  return "planet";
}

export function mergeParticles(a, b) {
  const totalMass = a.mass + b.mass;
  const wa = a.mass / totalMass;
  const wb = b.mass / totalMass;
  const radius = Math.cbrt(a.radius ** 3 + b.radius ** 3);
  const wasBlackHole = Boolean(a.wasBlackHole || b.wasBlackHole || classify(totalMass, radius) === "blackhole");
  return {
    mass: totalMass,
    x: a.x * wa + b.x * wb,
    y: a.y * wa + b.y * wb,
    vx: a.vx * wa + b.vx * wb,
    vy: a.vy * wa + b.vy * wb,
    radius,
    wasBlackHole,
    color: {
      r: Math.round(a.color.r * wa + b.color.r * wb),
      g: Math.round(a.color.g * wa + b.color.g * wb),
      b: Math.round(a.color.b * wa + b.color.b * wb),
    },
  };
}

export function sliderToValue(sliderPct, min, max) {
  const t = Math.max(0, Math.min(100, sliderPct)) / 100;
  return min * Math.pow(max / min, t);
}

export function valueToSlider(value, min, max) {
  const v = Math.max(min, Math.min(max, value));
  const t = Math.log(v / min) / Math.log(max / min);
  return Math.max(0, Math.min(100, t * 100));
}

export function pickFollowTarget(particles, mode = "biggest", refX = 0, refY = 0) {
  if (!particles.length || mode === "off") return null;
  if (mode === "biggest") {
    let best = particles[0];
    for (let i = 1; i < particles.length; i++) {
      if (particles[i].mass > best.mass) best = particles[i];
    }
    return best;
  }
  if (mode === "closest") {
    let best = particles[0];
    let bestD2 = Infinity;
    for (let i = 0; i < particles.length; i++) {
      const dx = particles[i].x - refX;
      const dy = particles[i].y - refY;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = particles[i];
      }
    }
    return best;
  }
  if (mode === "smart") {
    let best = particles[0];
    let bestScore = -1;
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      const reach = 40 + Math.sqrt(p.mass) * 25;
      const r2 = reach * reach;
      let count = 0;
      for (let j = 0; j < particles.length; j++) {
        if (i === j) continue;
        const dx = particles[j].x - p.x;
        const dy = particles[j].y - p.y;
        if (dx * dx + dy * dy <= r2) count++;
      }
      if (count > bestScore || (count === bestScore && p.mass > best.mass)) {
        bestScore = count;
        best = p;
      }
    }
    return best;
  }
  return null;
}

export function createParticle(id, x, y, vx, vy, mass, radius, color, opts = {}) {
  const c = color || { ...DEFAULT_COLOR };
  const wasBlackHole = Boolean(opts.wasBlackHole || classify(mass, radius) === "blackhole");
  return {
    id,
    x,
    y,
    vx,
    vy,
    ax: 0,
    ay: 0,
    mass,
    radius,
    color: { r: c.r, g: c.g, b: c.b },
    isComet: Boolean(opts.isComet),
    wasBlackHole,
    trail: [{ x, y }],
  };
}

export function createSpaceSandboxState({ calm = false } = {}) {
  const state = {
    nextId: 1,
    particles: [],
    selectedId: null,
    paused: Boolean(calm),
    standing: false,
    consolePage: 0, // 0: main, 1: properties, 2: extras
    placeMode: "object",
    scaleIdx: 1, // 1x
    speedIdx: 2, // 1x
    speedMultiplier: 1,
    centerOffset: { x: 0, y: 0 },
    template: {
      mass: DEFAULT_MASS,
      radius: DEFAULT_RADIUS,
      color: { ...DEFAULT_COLOR },
    },
    extras: {
      starryBackground: true,
      devStats: true,
      accelerationVectors: true,
      velocityVectors: true,
      planetTrails: true,
      autoCenterHighlight: true,
      orbitAssist: "biggest",
    },
    selfCheck: "Got It",
    lastMergeCount: 0,
  };

  // Starter demonstration system: central star + two orbiting planets so VR opens alive.
  const star = spawnBody(state, 0, 0, 0, 0, { mass: 50, radius: 12, color: { r: 245, g: 204, b: 82 } });
  const r1 = 42;
  const v1 = Math.sqrt(softenedGravityMagnitude(G, star.mass, r1, SOFTENING) * r1);
  const p1 = spawnBody(state, r1, 0, 0, v1, { mass: 1.5, radius: 2.2, color: { r: 86, g: 180, b: 233 } });
  const r2 = 76;
  const v2 = Math.sqrt(softenedGravityMagnitude(G, star.mass, r2, SOFTENING) * r2) * 0.92;
  spawnBody(state, -r2, 0, 0, -v2, { mass: 2.5, radius: 2.8, color: { r: 0, g: 158, b: 115 } });
  state.selectedId = p1.id;
  return state;
}

export function spawnBody(state, x, y, vx = 0, vy = 0, opts = {}) {
  if (state.particles.length >= MAX_BODIES) return null;
  const mass = opts.mass ?? state.template.mass;
  const radius = opts.radius ?? state.template.radius;
  const color = opts.color ?? state.template.color;
  const p = createParticle(state.nextId++, x, y, vx, vy, mass, radius, color, opts);
  state.particles.push(p);
  state.selectedId = p.id;
  return p;
}

export function spawnComet(state, x, y, vx = 0, vy = 0) {
  return spawnBody(state, x, y, vx, vy, {
    mass: 0.08,
    radius: 0.3,
    color: { r: 210, g: 230, b: 255 },
    isComet: true,
  });
}

export function spawnAsteroidCluster(state, cx, cy, rng = Math.random) {
  const targetCount = 30 + Math.floor(rng() * 20); // 30..49
  const spawned = [];
  for (let i = 0; i < targetCount; i++) {
    if (state.particles.length >= MAX_BODIES) break;
    const angle = rng() * Math.PI * 2;
    const rad = Math.sqrt(rng()) * 60;
    const x = cx + Math.cos(angle) * rad;
    const y = cy + Math.sin(angle) * rad;
    const tangSpeed = (rng() - 0.5) * 6;
    const vx = -Math.sin(angle) * tangSpeed;
    const vy = Math.cos(angle) * tangSpeed;
    const mass = 0.02 + rng() * 0.3;
    const radius = 0.2 + rng() * 0.5;
    const p = createParticle(state.nextId++, x, y, vx, vy, mass, radius, { r: 185, g: 175, b: 160 });
    state.particles.push(p);
    spawned.push(p);
  }
  return spawned;
}

export function resolveCollisions(state) {
  const MAX_PASSES = 6;
  let merges = 0;
  for (let pass = 0; pass < MAX_PASSES; pass++) {
    let mergedAny = false;
    for (let i = 0; i < state.particles.length && !mergedAny; i++) {
      for (let j = i + 1; j < state.particles.length; j++) {
        const a = state.particles[i];
        const b = state.particles[j];
        const dx = a.x - b.x;
        const dy = a.y - b.y;
        const dist = Math.hypot(dx, dy);
        if (dist < (a.radius + b.radius) * MERGE_OVERLAP_FRACTION) {
          const merged = mergeParticles(a, b);
          const wasSelected = state.selectedId === a.id || state.selectedId === b.id;
          state.particles.splice(j, 1);
          state.particles.splice(i, 1);
          const np = createParticle(
            state.nextId++,
            merged.x,
            merged.y,
            merged.vx,
            merged.vy,
            merged.mass,
            merged.radius,
            merged.color,
            { wasBlackHole: merged.wasBlackHole }
          );
          np.trail = (a.mass >= b.mass ? a.trail : b.trail) || [{ x: merged.x, y: merged.y }];
          state.particles.push(np);
          if (wasSelected) state.selectedId = np.id;
          mergedAny = true;
          merges++;
          break;
        }
      }
    }
    if (!mergedAny) break;
  }
  state.lastMergeCount += merges;
  return merges;
}

export function updateBlackHoleFlags(particles) {
  for (let i = 0; i < particles.length; i++) {
    const p = particles[i];
    if (!p.wasBlackHole && classify(p.mass, p.radius) === "blackhole") {
      p.wasBlackHole = true;
    }
  }
}

export function stepSpaceSandbox(state, rawDt) {
  updateBlackHoleFlags(state.particles);
  if (state.paused || state.particles.length === 0) return;
  const dt = Math.min(0.1, Math.max(0, rawDt));
  const simDt = dt * state.speedMultiplier;
  if (simDt <= 0) return;
  const steps = Math.max(1, Math.ceil(simDt / MAX_SUBSTEP_DT));
  const subDt = simDt / steps;
  for (let s = 0; s < steps; s++) {
    stepPhysics(state.particles, subDt, G, SOFTENING);
    resolveCollisions(state);
  }
  updateBlackHoleFlags(state.particles);
  if (state.extras.planetTrails) {
    for (let i = 0; i < state.particles.length; i++) {
      const p = state.particles[i];
      p.trail.push({ x: p.x, y: p.y });
      if (p.trail.length > TRAIL_MAX_POINTS) p.trail.shift();
    }
  }
}

export function computeDevStats(particles) {
  let totalMass = 0;
  let px = 0;
  let py = 0;
  let ke = 0;
  for (let i = 0; i < particles.length; i++) {
    const p = particles[i];
    totalMass += p.mass;
    px += p.mass * p.vx;
    py += p.mass * p.vy;
    ke += 0.5 * p.mass * (p.vx * p.vx + p.vy * p.vy);
  }
  return {
    objects: particles.length,
    totalMass,
    momentum: Math.hypot(px, py),
    kineticEnergy: ke,
  };
}

export function worldToTable(wx, wy, state) {
  const scale = WORLD_TO_TABLE_BASE * SCALE_STEPS[state.scaleIdx];
  return {
    x: (wx - state.centerOffset.x) * scale,
    z: (wy - state.centerOffset.y) * scale,
  };
}

export function tableToWorld(tx, tz, state) {
  const scale = WORLD_TO_TABLE_BASE * SCALE_STEPS[state.scaleIdx];
  return {
    x: tx / scale + state.centerOffset.x,
    y: tz / scale + state.centerOffset.y,
  };
}

export function getSpaceSandboxTelemetry(state) {
  const sel = state.particles.find((p) => p.id === state.selectedId) || null;
  const stats = computeDevStats(state.particles);
  const readouts = [];
  if (sel) {
    const cls = sel.isComet ? "Comet" : classify(sel.mass, sel.radius, sel.wasBlackHole);
    const labelMap = { planet: "Planet", star: "Star", blackhole: "Black hole", Comet: "Comet" };
    const density = sel.mass / (sel.radius ** 3);
    const useSun = sel.radius >= STAR_RADIUS_CUTOFF;
    const mStr = useSun ? (sel.mass / SUN_MASS).toFixed(2) + " Sun" : sel.mass.toFixed(2) + " Earth";
    const rStr = useSun ? (sel.radius / SUN_RADIUS).toFixed(2) + " Sun" : sel.radius.toFixed(2) + " Earth";
    readouts.push({ label: "Selected", value: labelMap[cls] || cls });
    readouts.push({ label: "Mass / Radius", value: mStr + " / " + rStr });
    readouts.push({
      label: "Density (black hole above 6)",
      value: density.toFixed(2) + (cls === "blackhole" ? " (Gravity only)" : " Earth densities"),
    });
  } else {
    readouts.push({ label: "Selected", value: "none (tap body to inspect)" });
  }
  if (state.extras.devStats) {
    readouts.push({
      label: "Bodies / Mass",
      value: stats.objects + "/" + MAX_BODIES + " | M=" + stats.totalMass.toFixed(1),
    });
    readouts.push({
      label: "Momentum / KE",
      value: "p=" + stats.momentum.toFixed(1) + " | K=" + stats.kineticEnergy.toFixed(1),
    });
  }
  readouts.push({
    label: "Note",
    value: sel && classify(sel.mass, sel.radius, sel.wasBlackHole) === "blackhole"
      ? CAPTIONS.blackHole
      : CAPTIONS.softening,
  });
  return {
    title: "Space Sandbox Telemetry",
    readouts,
  };
}
