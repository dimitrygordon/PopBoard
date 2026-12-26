// Harmonics VR wave visuals. Displacement and pressure share cos(omega t).
import {
  displacementAt, pressureAt, airHarmonicNumber, VISUAL_HZ
} from "./hm-vr-model.js";

const STRING_SEGS = 64;

export function createWaveBank(THREE) {
  const positions = new Float32Array((STRING_SEGS + 1) * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xE6B84C }));
  line.frustumCulled = false;
  return { line, geo, positions };
}

export function updateString(bank, state, t) {
  const n = state.n;
  const span = 0.28 + (state.L - 0.4) * (0.36 / 1.6);
  for (let i = 0; i <= STRING_SEGS; i++) {
    const xf = i / STRING_SEGS;
    const y = 0.04 * Math.sin(n * Math.PI * xf) * Math.cos(2 * Math.PI * VISUAL_HZ * t);
    bank.positions[i * 3] = -span / 2 + xf * span;
    bank.positions[i * 3 + 1] = y;
    bank.positions[i * 3 + 2] = 0;
  }
  bank.geo.attributes.position.needsUpdate = true;
}

export function parcelOffset(state, xf, t) {
  const harm = airHarmonicNumber(state.airType, state.airMode);
  return 0.03 * displacementAt(state.airType, harm, xf, t);
}

export function pressureValue(state, xf, t) {
  const harm = airHarmonicNumber(state.airType, state.airMode);
  return pressureAt(state.airType, harm, xf, t);
}
