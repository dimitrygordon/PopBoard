// 3D kinetic-theory particle box for Gases and Thermodynamics VR.
// Wall-only elastic bounces (Tesla Q6). Live P_wall uses Tesla's time-and-volume correction.
import {
  NA, DOTS_PER_MOL, moleculeMass, sampleVelocity, rng, speedOf, rescale as rescaleParts,
} from "../gas-physics.js";

export const VR_SIM_SPEED = 0.00045;
export const L_VR = 0.34;
export const H_PER_L = 0.12;
export const P_WALL_SCALE = 30826.67;
export const WINDOW_S = 1.5;
export const MAX_DOTS = 160;
export const FLASH_POOL = 32;

export function litresOf(Vreal) {
  return Vreal / 1e-3;
}

export function chamberHeightM(Vreal) {
  return H_PER_L * litresOf(Vreal);
}

export function vrVolume(Vreal) {
  return L_VR * L_VR * chamberHeightM(Vreal);
}

export function wallArea(Vreal) {
  const H = chamberHeightM(Vreal);
  return 2 * L_VR * L_VR + 4 * L_VR * H;
}

export function pWallScale(Vreal) {
  return vrVolume(Vreal) / (VR_SIM_SPEED * Vreal);
}

export function nReal(nMol) {
  return nMol * NA;
}

export function visualDotCount(nMol, highN = false) {
  const raw = Math.max(1, Math.round(nMol * DOTS_PER_MOL));
  const cap = highN ? MAX_DOTS : 80;
  return Math.max(10, Math.min(cap, raw));
}

export function particleRadius(gasId) {
  return { he: 0.008, ne: 0.010, n2: 0.012, o2: 0.012, ar: 0.014 }[gasId] || 0.012;
}

// Physics uses point-like walls so P_wall matches nRT/V. Visual spheres stay enlarged.
export const PHYSICS_RADIUS = 0.0004;

export function isDiatomic(gas) {
  return !!(gas && gas.f === 5);
}

/**
 * Tesla correction 1:
 * P_wall = (N_real / N_dots) * (V_vr / (VR_SIM_SPEED * V_real))
 *          * [ sum_6faces(2 m |v_perp|) / (A_total_vr * Delta t_wall) ]
 */
export function computePwall({ nMol, nDots, Vreal, impulseSum, dtWall }) {
  if (!(nDots > 0) || !(dtWall > 0) || !(Vreal > 0)) return 0;
  const Nreal = nReal(nMol);
  const A = wallArea(Vreal);
  return (Nreal / nDots) * pWallScale(Vreal) * (impulseSum / (A * dtWall));
}

export function makeChamberBox(Vreal, radius) {
  const H = chamberHeightM(Vreal);
  const half = L_VR / 2;
  return {
    x0: -half, x1: half,
    y0: 0, y1: H,
    z0: -half, z1: half,
    r: radius,
    H, Vreal,
  };
}

export function spawnParticles(gas, T, nDots, Vreal, seed = 1) {
  const rand = rng(seed);
  const r = PHYSICS_RADIUS;
  const box = makeChamberBox(Vreal, r);
  const parts = [];
  for (let i = 0; i < nDots; i++) {
    const v = sampleVelocity(gas, T, rand);
    parts.push({
      x: box.x0 + r + rand() * (box.x1 - box.x0 - 2 * r),
      y: box.y0 + r + rand() * (box.y1 - box.y0 - 2 * r),
      z: box.z0 + r + rand() * (box.z1 - box.z0 - 2 * r),
      vx: v.vx, vy: v.vy, vz: v.vz,
    });
  }
  return parts;
}

export function kineticEnergy(parts, mass) {
  let ke = 0;
  for (const p of parts) ke += 0.5 * mass * (p.vx * p.vx + p.vy * p.vy + p.vz * p.vz);
  return ke;
}

export function clampInside(parts, box) {
  const r = box.r;
  for (const p of parts) {
    p.x = Math.min(box.x1 - r, Math.max(box.x0 + r, p.x));
    p.y = Math.min(box.y1 - r, Math.max(box.y0 + r, p.y));
    p.z = Math.min(box.z1 - r, Math.max(box.z0 + r, p.z));
  }
}

/**
 * Advance particles by wall-clock dt. Visual speed is v_real * VR_SIM_SPEED.
 * Elastic wall bounces only. Returns impulse sum (N s) using real SI velocities
 * and the list of hit events for flash rings.
 */
export function stepParticles3D(parts, box, dt, mass) {
  const r = box.r;
  const hits = [];
  let impulse = 0;
  const s = VR_SIM_SPEED * dt;
  for (const p of parts) {
    p.x += p.vx * s;
    p.y += p.vy * s;
    p.z += p.vz * s;
    if (p.x < box.x0 + r) {
      p.x = 2 * (box.x0 + r) - p.x;
      impulse += 2 * mass * Math.abs(p.vx);
      p.vx = Math.abs(p.vx);
      hits.push({ face: "left", x: box.x0, y: p.y, z: p.z });
    } else if (p.x > box.x1 - r) {
      p.x = 2 * (box.x1 - r) - p.x;
      impulse += 2 * mass * Math.abs(p.vx);
      p.vx = -Math.abs(p.vx);
      hits.push({ face: "right", x: box.x1, y: p.y, z: p.z });
    }
    if (p.y < box.y0 + r) {
      p.y = 2 * (box.y0 + r) - p.y;
      impulse += 2 * mass * Math.abs(p.vy);
      p.vy = Math.abs(p.vy);
      hits.push({ face: "floor", x: p.x, y: box.y0, z: p.z });
    } else if (p.y > box.y1 - r) {
      p.y = 2 * (box.y1 - r) - p.y;
      impulse += 2 * mass * Math.abs(p.vy);
      p.vy = -Math.abs(p.vy);
      hits.push({ face: "piston", x: p.x, y: box.y1, z: p.z });
    }
    if (p.z < box.z0 + r) {
      p.z = 2 * (box.z0 + r) - p.z;
      impulse += 2 * mass * Math.abs(p.vz);
      p.vz = Math.abs(p.vz);
      hits.push({ face: "back", x: p.x, y: p.y, z: box.z0 });
    } else if (p.z > box.z1 - r) {
      p.z = 2 * (box.z1 - r) - p.z;
      impulse += 2 * mass * Math.abs(p.vz);
      p.vz = -Math.abs(p.vz);
      hits.push({ face: "front", x: p.x, y: p.y, z: box.z1 });
    }
    p.x = Math.min(box.x1 - r, Math.max(box.x0 + r, p.x));
    p.y = Math.min(box.y1 - r, Math.max(box.y0 + r, p.y));
    p.z = Math.min(box.z1 - r, Math.max(box.z0 + r, p.z));
  }
  return { impulse, hits };
}

export function createImpulseWindow(windowS = WINDOW_S) {
  return { windowS, samples: [], impulse: 0, time: 0 };
}

export function pushImpulse(win, impulse, dt) {
  win.samples.push({ impulse, dt });
  win.impulse += impulse;
  win.time += dt;
  while (win.samples.length && win.time - win.samples[0].dt > win.windowS + 1e-12) {
    // keep a rolling window by dropping oldest chunks once total time exceeds window
    break;
  }
  let t = 0, imp = 0;
  for (let i = win.samples.length - 1; i >= 0; i--) {
    t += win.samples[i].dt;
    imp += win.samples[i].impulse;
    if (t >= win.windowS) {
      win.samples.splice(0, i);
      break;
    }
  }
  win.impulse = 0;
  win.time = 0;
  for (const s of win.samples) {
    win.impulse += s.impulse;
    win.time += s.dt;
  }
  return win;
}

export function windowPressure(win, nMol, nDots, Vreal) {
  return computePwall({
    nMol, nDots, Vreal,
    impulseSum: win.impulse,
    dtWall: Math.max(win.time, 1e-9),
  });
}

export function simulatePwall({
  gas, nMol, T, Vreal, nDots, seconds = 4, dt = 1 / 72, seed = 7, highN = false,
}) {
  const dots = nDots || visualDotCount(nMol, highN);
  const mass = moleculeMass(gas);
  const parts = spawnParticles(gas, T, dots, Vreal, seed);
  const box = makeChamberBox(Vreal, PHYSICS_RADIUS);
  const win = createImpulseWindow(WINDOW_S);
  const steps = Math.max(1, Math.round(seconds / dt));
  const samples = [];
  let ke0 = kineticEnergy(parts, mass);
  for (let i = 0; i < steps; i++) {
    const { impulse } = stepParticles3D(parts, box, dt, mass);
    pushImpulse(win, impulse, dt);
    if (win.time >= WINDOW_S * 0.99) samples.push(windowPressure(win, nMol, dots, Vreal));
  }
  const ke1 = kineticEnergy(parts, mass);
  const mean = samples.length ? samples.reduce((a, b) => a + b, 0) / samples.length : 0;
  return { parts, box, mean, samples, ke0, ke1, nDots: dots, mass };
}

export function rescaleVelocities(parts, T0, T1) {
  rescaleParts(parts, T0, T1);
}

export function particleSpeeds(parts) {
  return parts.map(speedOf);
}

export function allInside(parts, box) {
  const r = box.r;
  return parts.every((p) =>
    p.x >= box.x0 + r - 1e-12 && p.x <= box.x1 - r + 1e-12 &&
    p.y >= box.y0 + r - 1e-12 && p.y <= box.y1 - r + 1e-12 &&
    p.z >= box.z0 + r - 1e-12 && p.z <= box.z1 - r + 1e-12
  );
}

export function speedTierColor(v, vRef) {
  const r = v / Math.max(1e-9, vRef);
  if (r < 0.6) return "#2B6CB0";
  if (r < 1.2) return "#56B4E9";
  if (r < 1.8) return "#F3EAD6";
  return "#E69F00";
}
