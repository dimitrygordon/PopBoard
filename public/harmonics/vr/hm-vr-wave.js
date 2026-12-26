// Harmonics VR wave visuals. Displacement and pressure share cos(omega t).
import {
  displacementAt, pressureAt, airHarmonicNumber, VISUAL_HZ
} from "./hm-vr-model.js";

const STRING_SEGS = 96;
export const STRING_SPAN = 0.66;
export const STRING_AMP = 0.18;
export const STRING_THICK = 0.022;

export function createWaveBank(THREE) {
  const positions = new Float32Array((STRING_SEGS + 1) * 2 * 3);
  const indices = [];
  for (let i = 0; i < STRING_SEGS; i++) {
    const a = i * 2;
    indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setIndex(indices);
  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshBasicMaterial({ color: 0xE6A82E, side: THREE.DoubleSide, toneMapped: false })
  );
  mesh.frustumCulled = false;
  mesh.name = "hm-string";
  return { mesh, line: mesh, geo, positions };
}

export function updateString(bank, state, t) {
  const n = state.n;
  const span = STRING_SPAN;
  const phase = Math.cos(2 * Math.PI * VISUAL_HZ * t);
  for (let i = 0; i <= STRING_SEGS; i++) {
    const xf = i / STRING_SEGS;
    const y = STRING_AMP * Math.sin(n * Math.PI * xf) * phase;
    const x = -span / 2 + xf * span;
    const o = i * 6;
    bank.positions[o] = x;
    bank.positions[o + 1] = y + STRING_THICK;
    bank.positions[o + 2] = 0.012;
    bank.positions[o + 3] = x;
    bank.positions[o + 4] = y - STRING_THICK;
    bank.positions[o + 5] = -0.012;
  }
  bank.geo.attributes.position.needsUpdate = true;
  bank.geo.computeVertexNormals();
}

export function parcelOffset(state, xf, t) {
  const harm = airHarmonicNumber(state.airType, state.airMode);
  return 0.05 * displacementAt(state.airType, harm, xf, t);
}

export function pressureValue(state, xf, t) {
  const harm = airHarmonicNumber(state.airType, state.airMode);
  return pressureAt(state.airType, harm, xf, t);
}
