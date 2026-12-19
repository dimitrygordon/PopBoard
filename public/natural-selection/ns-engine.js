// Natural Selection Simulator engine.
// Pure simulation: no DOM. Energy cost per timestep is size^3 * speed^2 + sense.

export const HOME_BAND = 0.075;
export const PREDATION_RATIO = 1.2;
export const ENERGY_START = 240;
export const STEP_DIST = 0.0074;
export const SENSE_SCALE = 0.13;
export const EAT_PAD = 0.012;
export const MAX_STEPS = 520;
export const RETURN_MARGIN = 1.28;
export const MUTATION_STEP = 0.1;
export const TRAIT_MIN = { speed: 0.28, size: 0.38, sense: 0.12 };
export const TRAIT_MAX = { speed: 1.85, size: 2.15, sense: 2.4 };
export const FOOD_MIN_GRADUAL = 10;
export const SUDDEN_DROP_DAY = 180;
export const SUDDEN_DROP_FOOD = 10;

export const PRESETS = {
  1: {
    id: 1,
    name: "Baseline",
    foodPerDay: 100,
    gradualFoodChange: 0,
    initialPopulation: 60,
    mutationRate: 0.08,
    mutateSpeed: false,
    mutateSize: false,
    mutateSense: false,
    suddenDrop: false
  },
  2: {
    id: 2,
    name: "Speed Only",
    foodPerDay: 100,
    gradualFoodChange: 0,
    initialPopulation: 60,
    mutationRate: 0.08,
    mutateSpeed: true,
    mutateSize: false,
    mutateSense: false,
    suddenDrop: false
  },
  3: {
    id: 3,
    name: "All 3 Traits",
    foodPerDay: 100,
    gradualFoodChange: 0,
    initialPopulation: 60,
    mutationRate: 0.08,
    mutateSpeed: true,
    mutateSize: true,
    mutateSense: true,
    suddenDrop: false
  },
  4: {
    id: 4,
    name: "Sudden Food Drop",
    foodPerDay: 100,
    gradualFoodChange: 0,
    initialPopulation: 60,
    mutationRate: 0.08,
    mutateSpeed: true,
    mutateSize: true,
    mutateSense: true,
    suddenDrop: true
  },
  5: {
    id: 5,
    name: "Gradual Food Shift",
    foodPerDay: 100,
    gradualFoodChange: -1,
    initialPopulation: 60,
    mutationRate: 0.08,
    mutateSpeed: true,
    mutateSize: true,
    mutateSense: true,
    suddenDrop: false
  }
};

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function energyCost(size, speed, sense) {
  return size * size * size * speed * speed + sense;
}

export function canEat(predatorSize, preySize) {
  return predatorSize >= PREDATION_RATIO * preySize;
}

export function clampTrait(name, value) {
  return Math.min(TRAIT_MAX[name], Math.max(TRAIT_MIN[name], value));
}

export function distToHome(x, y) {
  const inner = HOME_BAND;
  const outer = 1 - HOME_BAND;
  if (x <= inner || x >= outer || y <= inner || y >= outer) return 0;
  return Math.min(x - inner, outer - x, y - inner, outer - y);
}

export function isHome(x, y) {
  return distToHome(x, y) <= 1e-9;
}

export function nearestHomePoint(x, y) {
  const inner = HOME_BAND;
  const outer = 1 - HOME_BAND;
  const dL = x - inner;
  const dR = outer - x;
  const dT = y - inner;
  const dB = outer - y;
  const m = Math.min(dL, dR, dT, dB);
  if (m === dL) return { x: inner, y };
  if (m === dR) return { x: outer, y };
  if (m === dT) return { x, y: inner };
  return { x, y: outer };
}

function randRange(rng, a, b) {
  return a + (b - a) * rng();
}

function homeSpawn(rng) {
  const side = Math.floor(rng() * 4);
  const t = randRange(rng, HOME_BAND, 1 - HOME_BAND);
  const inset = HOME_BAND * 0.45;
  if (side === 0) return { x: t, y: inset };
  if (side === 1) return { x: t, y: 1 - inset };
  if (side === 2) return { x: inset, y: t };
  return { x: 1 - inset, y: t };
}

function interiorPoint(rng) {
  const m = HOME_BAND + 0.02;
  return { x: randRange(rng, m, 1 - m), y: randRange(rng, m, 1 - m) };
}

function makeBlob(id, gen, traits, rng) {
  const p = homeSpawn(rng);
  return {
    id,
    gen,
    x: p.x,
    y: p.y,
    vx: 0,
    vy: 1,
    speed: traits.speed,
    size: traits.size,
    sense: traits.sense,
    energy: ENERGY_START,
    food: 0,
    alive: true,
    home: false,
    leftHome: false,
    state: "foraging",
    heading: rng() * Math.PI * 2,
    targetId: null,
    stepMove: 0
  };
}

function defaultTraits() {
  return { speed: 1, size: 1, sense: 1 };
}

export function createWorld(options = {}) {
  const seed = options.seed == null ? 1 : options.seed;
  const rng = mulberry32(seed);
  const preset = options.presetId ? PRESETS[options.presetId] : null;
  const cfg = {
    foodPerDay: options.foodPerDay ?? preset?.foodPerDay ?? 100,
    gradualFoodChange: options.gradualFoodChange ?? preset?.gradualFoodChange ?? 0,
    initialPopulation: options.initialPopulation ?? preset?.initialPopulation ?? 60,
    mutationRate: options.mutationRate ?? preset?.mutationRate ?? 0.08,
    mutateSpeed: options.mutateSpeed ?? preset?.mutateSpeed ?? false,
    mutateSize: options.mutateSize ?? preset?.mutateSize ?? false,
    mutateSense: options.mutateSense ?? preset?.mutateSense ?? false,
    suddenDrop: options.suddenDrop ?? preset?.suddenDrop ?? false,
    senseRings: options.senseRings ?? false
  };
  const world = {
    seed,
    rng,
    nextId: 1,
    day: 0,
    step: 0,
    phase: "idle",
    foodSpawned: cfg.foodPerDay,
    food: [],
    blobs: [],
    history: [],
    config: cfg,
    daylight: 0,
    presetId: options.presetId || 1
  };
  for (let i = 0; i < cfg.initialPopulation; i++) {
    world.blobs.push(makeBlob(world.nextId++, 1, defaultTraits(), rng));
  }
  return world;
}

export function applyPreset(world, presetId) {
  const preset = PRESETS[presetId];
  if (!preset) return world;
  const next = createWorld({ seed: world.seed, presetId, senseRings: world.config.senseRings });
  return next;
}

export function setConfig(world, patch) {
  Object.assign(world.config, patch);
  return world;
}

function currentFoodTarget(world) {
  let food = world.config.foodPerDay;
  if (world.config.suddenDrop && world.day >= SUDDEN_DROP_DAY) food = SUDDEN_DROP_FOOD;
  if (world.day > 1 && world.config.gradualFoodChange) {
    const steps = Math.floor((world.day - 1) / 2);
    food = food + steps * world.config.gradualFoodChange;
  }
  if (world.config.gradualFoodChange < 0) food = Math.max(FOOD_MIN_GRADUAL, food);
  return Math.max(0, Math.round(food));
}

export function startDay(world) {
  world.day += 1;
  world.step = 0;
  world.phase = "forage";
  world.foodSpawned = currentFoodTarget(world);
  world.food = [];
  for (let i = 0; i < world.foodSpawned; i++) {
    const p = interiorPoint(world.rng);
    world.food.push({ id: i + 1, x: p.x, y: p.y, eaten: false });
  }
  for (const b of world.blobs) {
    if (!b.alive) continue;
    const p = homeSpawn(world.rng);
    b.x = p.x;
    b.y = p.y;
    b.energy = ENERGY_START;
    b.food = 0;
    b.home = false;
    b.leftHome = false;
    b.state = "foraging";
    const cx = 0.5 - b.x;
    const cy = 0.5 - b.y;
    b.heading = Math.atan2(cy, cx) + (world.rng() - 0.5) * 0.8;
    b.targetId = null;
    b.stepMove = 0;
    b.vx = Math.cos(b.heading);
    b.vy = Math.sin(b.heading);
  }
  world.daylight = 0;
  return world;
}

function living(world) {
  return world.blobs.filter((b) => b.alive);
}

function activeForagers(world) {
  return world.blobs.filter((b) => b.alive && !b.home);
}

function dist(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy);
}

function senseRadius(blob) {
  return blob.sense * SENSE_SCALE;
}

function eatRadius(blob) {
  return 0.016 * blob.size + EAT_PAD;
}

function energyToHome(blob) {
  const d = distToHome(blob.x, blob.y);
  const steps = d / Math.max(1e-6, blob.speed * STEP_DIST);
  return steps * energyCost(blob.size, blob.speed, blob.sense);
}

function moveToward(blob, tx, ty) {
  const dx = tx - blob.x;
  const dy = ty - blob.y;
  const len = Math.hypot(dx, dy) || 1;
  blob.vx = dx / len;
  blob.vy = dy / len;
  blob.heading = Math.atan2(blob.vy, blob.vx);
}

function wander(blob, rng) {
  blob.heading += (rng() - 0.5) * 0.7;
  blob.vx = Math.cos(blob.heading);
  blob.vy = Math.sin(blob.heading);
}

function nearestFood(world, blob, radius) {
  let best = null;
  let bestD = radius;
  for (const f of world.food) {
    if (f.eaten) continue;
    const d = dist(blob, f);
    if (d < bestD) {
      bestD = d;
      best = f;
    }
  }
  return best;
}

function chooseAction(world, blob) {
  const radius = senseRadius(blob);
  let predator = null;
  let predatorD = radius;
  let prey = null;
  let preyD = radius;
  for (const other of world.blobs) {
    if (!other.alive || other.home || other.id === blob.id) continue;
    const d = dist(blob, other);
    if (d > radius) continue;
    if (canEat(other.size, blob.size) && d < predatorD) {
      predator = other;
      predatorD = d;
    } else if (canEat(blob.size, other.size) && blob.food < 2 && d < preyD) {
      prey = other;
      preyD = d;
    }
  }

  if (blob.food >= 2) {
    blob.state = "returning";
    const h = nearestHomePoint(blob.x, blob.y);
    moveToward(blob, h.x, h.y);
    return;
  }

  if (blob.food >= 1 && blob.energy <= energyToHome(blob) * RETURN_MARGIN) {
    blob.state = "returning";
    const h = nearestHomePoint(blob.x, blob.y);
    moveToward(blob, h.x, h.y);
    return;
  }

  if (predator) {
    blob.state = "fleeing";
    blob.targetId = predator.id;
    moveToward(blob, blob.x - (predator.x - blob.x), blob.y - (predator.y - blob.y));
    return;
  }

  if (prey) {
    blob.state = "hunting";
    blob.targetId = prey.id;
    moveToward(blob, prey.x, prey.y);
    return;
  }

  const food = nearestFood(world, blob, radius);
  if (food) {
    blob.state = "foraging";
    blob.targetId = food.id;
    moveToward(blob, food.x, food.y);
    return;
  }

  blob.state = "foraging";
  blob.targetId = null;
  wander(blob, world.rng);
}

function tryEat(world, blob) {
  const reach = eatRadius(blob);
  if (blob.food < 2) {
    for (const f of world.food) {
      if (f.eaten) continue;
      if (dist(blob, f) <= reach) {
        f.eaten = true;
        blob.food += 1;
        break;
      }
    }
  }
  if (blob.food < 2) {
    for (const other of world.blobs) {
      if (!other.alive || other.home || other.id === blob.id) continue;
      if (!canEat(blob.size, other.size)) continue;
      if (dist(blob, other) <= reach + 0.01 * other.size) {
        other.alive = false;
        other.state = "eaten";
        blob.food += 1;
        break;
      }
    }
  }
}

function integrate(blob) {
  const step = blob.speed * STEP_DIST;
  const ox = blob.x;
  const oy = blob.y;
  blob.x += blob.vx * step;
  blob.y += blob.vy * step;
  blob.x = Math.min(0.995, Math.max(0.005, blob.x));
  blob.y = Math.min(0.995, Math.max(0.005, blob.y));
  if (blob.state !== "returning" && isHome(blob.x, blob.y) && blob.food < 1) {
    const h = nearestHomePoint(0.5, 0.5);
    const cx = 0.5;
    const cy = 0.5;
    moveToward(blob, cx, cy);
    blob.x += blob.vx * step;
    blob.y += blob.vy * step;
  }
  blob.stepMove = Math.hypot(blob.x - ox, blob.y - oy);
  blob.energy -= energyCost(blob.size, blob.speed, blob.sense);
  if (!isHome(blob.x, blob.y)) blob.leftHome = true;
  const readyHome = blob.leftHome && isHome(blob.x, blob.y) && blob.food >= 1 && (
    blob.state === "returning" || blob.food >= 2 || blob.energy <= energyToHome(blob) * RETURN_MARGIN
  );
  if (readyHome) {
    blob.home = true;
    blob.state = "home";
    blob.stepMove = 0;
  }
  if (blob.energy <= 0 && !blob.home) {
    blob.alive = false;
    blob.state = "starved";
  }
}

export function stepWorld(world) {
  if (world.phase !== "forage") return world;
  world.step += 1;
  const order = living(world).filter((b) => !b.home);
  for (const blob of order) chooseAction(world, blob);
  for (const blob of order) {
    if (!blob.alive || blob.home) continue;
    integrate(blob);
    if (blob.alive && !blob.home) tryEat(world, blob);
  }
  world.daylight = Math.min(1, world.step / MAX_STEPS);
  const stillOut = activeForagers(world);
  if (stillOut.length === 0 || world.step >= MAX_STEPS) {
    endDay(world);
  }
  return world;
}

function mutateTrait(world, name, value) {
  const on = name === "speed" ? world.config.mutateSpeed : name === "size" ? world.config.mutateSize : world.config.mutateSense;
  if (!on) return value;
  if (world.rng() >= world.config.mutationRate) return value;
  const dir = world.rng() < 0.5 ? -1 : 1;
  return clampTrait(name, value + dir * MUTATION_STEP);
}

function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const i = (sorted.length - 1) * p;
  const lo = Math.floor(i);
  const hi = Math.ceil(i);
  if (lo === hi) return sorted[lo];
  return sorted[lo] * (hi - i) + sorted[hi] * (i - lo);
}

function traitStats(blobs, key) {
  const vals = blobs.map((b) => b[key]).sort((a, b) => a - b);
  if (!vals.length) return { mean: 0, q1: 0, q3: 0 };
  const mean = vals.reduce((s, v) => s + v, 0) / vals.length;
  return { mean, q1: percentile(vals, 0.25), q3: percentile(vals, 0.75) };
}

export function endDay(world) {
  const survivors = [];
  const offspring = [];
  for (const blob of world.blobs) {
    if (!blob.alive) continue;
    const reached = blob.home || (blob.leftHome && isHome(blob.x, blob.y));
    if (!reached || blob.food < 1) {
      blob.alive = false;
      blob.state = "starved";
      continue;
    }
    survivors.push(blob);
    if (blob.food >= 2) {
      const childTraits = {
        speed: mutateTrait(world, "speed", blob.speed),
        size: mutateTrait(world, "size", blob.size),
        sense: mutateTrait(world, "sense", blob.sense)
      };
      offspring.push(makeBlob(world.nextId++, blob.gen + 1, childTraits, world.rng));
    }
  }
  world.blobs = survivors.concat(offspring);
  const live = world.blobs;
  world.history.push({
    day: world.day,
    population: live.length,
    food: world.foodSpawned,
    speed: traitStats(live, "speed"),
    size: traitStats(live, "size"),
    sense: traitStats(live, "sense")
  });
  world.phase = "night";
  world.daylight = 1;
  return world;
}

export function runDay(world) {
  startDay(world);
  let guard = 0;
  while (world.phase === "forage" && guard < MAX_STEPS + 2) {
    stepWorld(world);
    guard += 1;
  }
  if (world.phase === "forage") endDay(world);
  return world;
}

export function runDays(world, n) {
  for (let i = 0; i < n; i++) runDay(world);
  return world;
}

export function snapshot(world) {
  const live = living(world);
  return {
    day: world.day,
    population: live.length,
    foodPerDay: world.foodSpawned || world.config.foodPerDay,
    daylight: world.daylight,
    phase: world.phase,
    blobs: live.map((b) => ({
      id: b.id,
      gen: b.gen,
      x: b.x,
      y: b.y,
      speed: b.speed,
      size: b.size,
      sense: b.sense,
      energy: b.energy,
      food: b.food,
      state: b.state,
      home: b.home,
      heading: b.heading
    }))
  };
}

export function resolveEndOfDay(food, reachedHome, energyLeft) {
  if (!reachedHome || energyLeft < 0 || food < 1) return { survive: false, replicate: false };
  if (food >= 2) return { survive: true, replicate: true };
  return { survive: true, replicate: false };
}
