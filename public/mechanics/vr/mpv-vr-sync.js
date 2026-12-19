// Pure physics, analytical benchmark, preset, and 2D-to-3D extrusion bridge for Mechanics Playground VR (#39).
// Zero DOM dependencies; directly wraps public/mechanics-physics.js and public/mechanics-world.js.

import {
  G, G_MOON, G_MARS, G_ZERO,
  FIXED_DT, SUBSTEPS, MAX_FRAME_STEPS, VELOCITY_ITERATIONS, POSITION_ITERATIONS,
  MAX_BODIES, MAX_JOINTS, GRID, MATERIALS, GRAVITY_PRESETS,
  buildPreset, defaultPart, normalizePart, normalizeJoint,
  atwoodAcceleration, atwoodTension, inclineAcceleration,
  kineticEnergy, gravitationalEnergy, springEnergy
} from "../../mechanics-physics.js";
import { createSimulation } from "../../mechanics-world.js";

export const VR_MECHANICS_CONSTANTS = Object.freeze({
  G,
  G_MOON,
  G_MARS,
  G_ZERO,
  FIXED_DT,
  SUBSTEPS,
  MAX_FRAME_STEPS,
  VELOCITY_ITERATIONS,
  POSITION_ITERATIONS,
  MAX_BODIES,
  MAX_JOINTS,
  GRID,
  SHADOWBOX_WIDTH: 1.20,
  SHADOWBOX_HEIGHT: 0.80,
  EXTRUSION_DEPTH: 0.12,
  DEFAULT_SCALE: 0.12,
  MIN_SCALE: 0.08,
  MAX_SCALE: 0.18,
  DEFAULT_AIR_DRAG: false,
  LINEAR_DRAG_COEFF: 0.35
});

// Okabe-Ito aligned material palette with distinct color + pattern redundancy.
export const VR_MATERIAL_STYLE = Object.freeze({
  ice:    { color: "#7CE8E0", label: "Ice",    pattern: "diagonal", mu: MATERIALS.ice.friction,    e: MATERIALS.ice.restitution },
  wood:   { color: "#E6B84C", label: "Wood",   pattern: "grain",    mu: MATERIALS.wood.friction,   e: MATERIALS.wood.restitution },
  rubber: { color: "#CC79A7", label: "Rubber", pattern: "dots",     mu: MATERIALS.rubber.friction, e: MATERIALS.rubber.restitution },
  custom: { color: "#94A3B8", label: "Custom", pattern: "solid",    mu: MATERIALS.custom.friction, e: MATERIALS.custom.restitution }
});

export const VR_PRESET_LIST = Object.freeze([
  { id: "friction",       label: "Friction Race (35 deg)", scale: 0.095, centerX: 5.5, centerY: 1.4 },
  { id: "incline",        label: "Incline (30 deg)",       scale: 0.14,  centerX: 1.6, centerY: 1.3 },
  { id: "pulley",         label: "Atwood (3 kg vs 1 kg)",  scale: 0.14,  centerX: 0.0, centerY: 2.0 },
  { id: "lever-catapult", label: "Lever & Catapult",       scale: 0.13,  centerX: 0.5, centerY: 1.5 },
  { id: "rube",           label: "Rube Chain",             scale: 0.10,  centerX: 2.2, centerY: 1.4 },
  { id: "sandbox",        label: "Empty Sandbox",          scale: 0.14,  centerX: 0.0, centerY: 1.5 }
]);

export const VR_GRAVITY_LIST = Object.freeze([
  { id: "earth", label: "Earth (9.81)", g: G },
  { id: "moon",  label: "Moon (1.62)",  g: G_MOON },
  { id: "mars",  label: "Mars (3.71)",  g: G_MARS },
  { id: "zero",  label: "Zero (0.00)",  g: G_ZERO }
]);

// --- Exact Analytical Rigid-Body Benchmark Helpers ---

export function momentOfInertiaBox(mass, width, height) {
  return (mass * (width * width + height * height)) / 12;
}

export function momentOfInertiaDisk(mass, radius) {
  return 0.5 * mass * radius * radius;
}

export function momentOfInertiaBarCm(mass, length) {
  return (mass * length * length) / 12;
}

export function momentOfInertiaBarEnd(mass, length) {
  // Parallel-axis theorem: I_end = I_cm + m * (L/2)^2 = (1/3) m L^2
  return momentOfInertiaBarCm(mass, length) + mass * (length / 2) * (length / 2);
}

/** Planck.js / Box2D contact friction mixing rule: geometric mean sqrt(mu_1 * mu_2). */
export function planckEffectiveFriction(mu1, mu2) {
  return Math.sqrt(Math.max(0, mu1) * Math.max(0, mu2));
}

export function inclineAccel(degrees, mu = 0, g = G) {
  const rad = (degrees * Math.PI) / 180;
  return Math.max(0, g * (Math.sin(rad) - mu * Math.cos(rad)));
}

/**
 * Tesla Mandatory Fix 1: Desktop frictionPreset() uses a 35 deg ramp with ramp.friction = 1.
 * Planck.js combines contact friction via mu_eff = sqrt(mu_ramp * mu_block):
 *   Ice (mu = 0.02):    mu_eff = 0.14142 -> a = 4.4888 m/s^2 (4.49 m/s^2)
 *   Wood (mu = 0.45):   mu_eff = 0.67082 -> a = 0.2361 m/s^2 (0.24 m/s^2)
 *   Rubber (mu = 0.95): mu_eff = 0.97468 > tan(35 deg) = 0.7002 -> a = 0 m/s^2 (sticks)
 */
export function frictionRaceBenchmarks(g = G) {
  const degrees = 35;
  const rampFriction = 1;
  const entries = ["ice", "wood", "rubber"].map((mat) => {
    const muBlock = MATERIALS[mat].friction;
    const muEff = planckEffectiveFriction(rampFriction, muBlock);
    const a = inclineAccel(degrees, muEff, g);
    return { material: mat, muBlock, rampFriction, muEff, acceleration: a, sticks: a === 0 };
  });
  return { degrees, rampFriction, entries };
}

export function atwoodBenchmark(mHeavy = 3, mLight = 1, g = G) {
  return {
    acceleration: atwoodAcceleration(mHeavy, mLight, g),
    tension: atwoodTension(mHeavy, mLight, g)
  };
}

export function leverTorque(force, distance) {
  return force * distance;
}

export function angularAcceleration(torque, inertia) {
  return inertia > 0 ? torque / inertia : 0;
}

export function catapultRange(v0, degrees, h0 = 0, g = G) {
  const rad = (degrees * Math.PI) / 180;
  const vx = v0 * Math.cos(rad);
  const vy = v0 * Math.sin(rad);
  const tFlight = (vy + Math.sqrt(vy * vy + 2 * g * Math.max(0, h0))) / g;
  const range = vx * tFlight;
  const rangeFlat = (v0 * v0 * Math.sin(2 * rad)) / g;
  const vyImpact = vy - g * tFlight;
  const impactSpeed = Math.hypot(vx, vyImpact);
  const optimalAngleDeg = (Math.atan(v0 / Math.sqrt(v0 * v0 + 2 * g * Math.max(0, h0))) * 180) / Math.PI;
  return { tFlight, range, rangeFlat, impactSpeed, optimalAngleDeg };
}

/** VR-only Lever & Catapult preset (keeps desktop mechanics-physics.js untouched). */
export function buildLeverCatapultPreset() {
  const parts = [
    normalizePart(defaultPart("ground", 0.5, -0.25, {
      id: "cat_ground", width: 12, height: 0.5, static: true, material: "wood", friction: 0.6, restitution: 0.05
    })),
    normalizePart(defaultPart("box", 0, 0.4, {
      id: "cat_fulcrum", width: 0.36, height: 0.8, static: true, material: "custom", friction: 0.4, restitution: 0.05
    })),
    normalizePart(defaultPart("plank", 0, 0.86, {
      id: "cat_arm", width: 2.8, height: 0.14, mass: 1.5, material: "wood", friction: 0.45, restitution: 0.1
    })),
    normalizePart(defaultPart("box", -1.1, 2.25, {
      id: "cat_weight", width: 0.48, height: 0.48, mass: 4.5, material: "custom", friction: 0.4, restitution: 0.05
    })),
    normalizePart(defaultPart("ball", 1.15, 1.15, {
      id: "cat_ball", radius: 0.18, mass: 0.5, material: "rubber", friction: 0.5, restitution: 0.6
    }))
  ];
  const joints = [
    normalizeJoint({
      id: "cat_hinge",
      type: "revolute",
      bodyA: "cat_fulcrum",
      bodyB: "cat_arm",
      anchorA: { x: 0, y: 0.42 },
      anchorB: { x: 0, y: 0 }
    })
  ];
  return {
    version: 1,
    mode: "lever-catapult",
    settings: {
      gravity: G,
      timeScale: 1,
      airDrag: false,
      dragCoeff: 0.35,
      defriction: false,
      showVectors: true,
      showFbd: true,
      showTrails: false,
      snap: false,
      paused: true
    },
    parts,
    joints,
    ruler: null,
    stopwatch: { running: false, elapsed: 0 }
  };
}

export function buildVRPreset(presetId) {
  if (presetId === "lever-catapult") return buildLeverCatapultPreset();
  return buildPreset(presetId);
}

/** Map a 2D physics coordinate (x, y) into the 3D tabletop shadowbox frame centered at origin. */
export function physicsToShadowbox(x, y, origin, view) {
  const scale = Math.max(VR_MECHANICS_CONSTANTS.MIN_SCALE, Math.min(VR_MECHANICS_CONSTANTS.MAX_SCALE, view.scale));
  return {
    x: origin.x + (x - view.centerX) * scale,
    y: origin.y + (y - view.centerY) * scale,
    z: origin.z
  };
}

/** Inverse map from 3D shadowbox (x, y) back to 2D physics coordinates for VR grabbing. */
export function shadowboxToPhysics(wx, wy, origin, view) {
  const scale = Math.max(VR_MECHANICS_CONSTANTS.MIN_SCALE, Math.min(VR_MECHANICS_CONSTANTS.MAX_SCALE, view.scale));
  return {
    x: (wx - origin.x) / scale + view.centerX,
    y: (wy - origin.y) / scale + view.centerY
  };
}

/** Create a Mechanics Playground VR simulation wrapper enforcing caps and preset parity. */
export function createVRMechanicsSim(planck, presetId = "friction") {
  const initialDoc = buildVRPreset(presetId);
  const sim = createSimulation(planck, initialDoc);
  let activePreset = presetId;
  let activeMaterial = "ice";
  let showVectors = true;
  let airDrag = false;

  function loadPreset(id) {
    activePreset = id;
    const nextDoc = buildVRPreset(id);
    nextDoc.settings.airDrag = airDrag;
    nextDoc.settings.showVectors = showVectors;
    nextDoc.settings.showFbd = showVectors;
    sim.reset(nextDoc);
    const snap = sim.snapshot();
    const firstDynamic = snap.bodies.find((b) => !b.isStatic);
    if (firstDynamic) sim.select(firstDynamic.id);
    return snap;
  }

  function spawnPart(type) {
    const snap = sim.snapshot();
    if (snap.bodies.length >= MAX_BODIES) return { ok: false, reason: "body-cap" };
    const matStyle = VR_MATERIAL_STYLE[activeMaterial] || VR_MATERIAL_STYLE.ice;
    const presetMeta = VR_PRESET_LIST.find((p) => p.id === activePreset) || VR_PRESET_LIST[0];
    const x = presetMeta.centerX + (Math.random() - 0.5) * 0.8;
    const y = presetMeta.centerY + 0.8;
    const part = defaultPart(type, x, y, {
      material: activeMaterial,
      friction: matStyle.mu,
      restitution: matStyle.e,
      mass: 1.5
    });
    return sim.addPart(part);
  }

  function setAirDragEnabled(on) {
    airDrag = !!on;
    sim.setAirDrag(airDrag);
  }

  function setVectorsVisible(on) {
    showVectors = !!on;
    sim.setOverlay({ showVectors, showFbd: showVectors });
  }

  function setMaterial(mat) {
    if (VR_MATERIAL_STYLE[mat]) activeMaterial = mat;
  }

  // Select first dynamic body on initial load
  const initialSnap = sim.snapshot();
  const firstDyn = initialSnap.bodies.find((b) => !b.isStatic);
  if (firstDyn) sim.select(firstDyn.id);

  return {
    sim,
    loadPreset,
    spawnPart,
    setAirDragEnabled,
    setVectorsVisible,
    setMaterial,
    getPresetId: () => activePreset,
    getMaterial: () => activeMaterial,
    getAirDrag: () => airDrag,
    getShowVectors: () => showVectors,
    snapshot: () => sim.snapshot()
  };
}
