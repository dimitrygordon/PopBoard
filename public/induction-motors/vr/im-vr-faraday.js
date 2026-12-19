// Induction VR Faraday helpers. Tesla Correction 2: 1:1 hand speed, clamp +/- 2 m/s.
import {
  TRAVEL, coilEmf, peakEmf, linkage, lenz, CIRCUIT_R
} from "../induction-physics.js";

export const SPATIAL_SCALE = 3.0;
export const V_PHYS_MAX = 2.0;
export const VR_TRAVEL = TRAVEL * SPATIAL_SCALE;

export const DISCLAIMERS = Object.freeze([
  "POINT-DIPOLE MAGNET MODEL: Flux linkage uses the exact axial point-dipole formula summed over N turns; a real finite bar magnet produces a slightly broader EMF pulse.",
  "VISUAL SCALE AND TIME DILATION: Coil and armature are enlarged about 3x for VR ergonomics. Hand-drag speed maps 1:1 to physical v (3x spatial scale paired with 3x time dilation). Generator spin is slowed visually while exact SI readouts use f.",
  "QUASI-STATIC FIELDS AND MOTOR DYNAMICS: Field lines show instantaneous quasi-static dipole or uniform B geometry; motor angular motion is a damped visual model (not a full back-EMF / inertia ODE)."
]);

export function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

/** Tesla Correction 2 / Q6: v_phys = clamp(dx_vr / dt, -2, +2) m/s. Direct 1:1 hand speed. */
export function handDragVelocity(dxVr, dt) {
  if (!(dt > 0)) return 0;
  return clamp(dxVr / dt, -V_PHYS_MAX, V_PHYS_MAX);
}

export function vrToPhysX(xVr) {
  return xVr / SPATIAL_SCALE;
}

export function physToVrX(xPhys) {
  return xPhys * SPATIAL_SCALE;
}

export function liveEmf(m, N, xPhys, vPhys) {
  return coilEmf(m, N, xPhys, vPhys);
}

export function liveLinkage(m, N, xPhys) {
  return linkage(m, N, xPhys);
}

export function expectedPeakMv(m = 2, N = 10, v = 1) {
  return peakEmf(m, N, v) * 1000;
}

export function inducedCurrent(emf) {
  return emf / CIRCUIT_R;
}

export function lenzState(pole, motion) {
  return lenz(pole, motion);
}

export function defaultInductionState(query = "") {
  const p = new URLSearchParams(typeof query === "string" ? query : "");
  const raw = (p.get("mode") || "faraday").trim().toLowerCase();
  const map = {
    flux: "faraday", faraday: "faraday", lenz: "faraday", sandbox: "faraday",
    motor: "motor", generator: "generator", ac: "generator"
  };
  return {
    mode: map[raw] || "faraday",
    turns: 10,
    pole: "N",
    magM: 2,
    speed: 1,
    magnetX: -0.08,
    magnetV: 0,
    emf: 0,
    autoPass: false,
    fieldLines: true,
    commutator: true,
    motorI: 1,
    motorB: 0.3,
    genN: 100,
    genF: 10,
    genB: 0.2,
    theta: 0.4,
    omega: 0,
    autoSpin: true,
    playing: true,
    showVectors: true,
    showFlux: true,
    equationsOpen: false,
    viewpoint: 0
  };
}
