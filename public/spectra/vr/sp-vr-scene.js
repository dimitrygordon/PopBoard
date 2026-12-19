// Spectra VR scene assembly: bench plus spectroscope wall and Bohr tower.

import { buildBench, updateBench } from "./sp-vr-bench.js";
import { buildSpectroscope, updateSpectroscope } from "./sp-vr-spectroscope.js";

export function buildSpectraScene(THREE, eyeY = 1.2) {
  const bench = buildBench(THREE, eyeY);
  const spec = buildSpectroscope(THREE);
  spec.userData.wall.position.y = eyeY - 0.02;
  spec.userData.tower.position.y = eyeY - 0.02;
  bench.root.add(spec);
  return { ...bench, spec };
}

export function updateSpectraScene(bits, state, t) {
  updateBench(bits, state, t);
  updateSpectroscope(bits.spec, state, t);
}
