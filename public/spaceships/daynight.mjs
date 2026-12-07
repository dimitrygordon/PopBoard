// Copied from Angelo's delivery/day_night/daynight.mjs; the three.js import
// path is remapped to the vendored build, and the night-half shade (floor,
// lips, glass shell) is applied through ss-daynight-shader.js so VR matches
// the on-screen viewer. model-viewer ignores habitat_sun; VR keeps it, and
// the shader still darkens the night half so the split cannot wash out.
// Usage:  import {installDayNight} from './daynight.mjs';  const dn = installDayNight(gltf);  per frame: dn.update(timeSeconds);
// The ship frame is the glTF scene root (it does NOT rotate; only the child node `spin_ring` does).
import * as THREE from '../vendor/three/three.module.min.js';
import {
  DAY_GAIN,
  TOWN_LIGHT_GAIN,
  DEFAULT_TERM_DEG,
  FLOOR_MATERIAL,
  NIGHT_FLOOR,
  NIGHT_SHELL,
  SHADE_MATERIALS,
  patchDayNightMaterial,
} from "./ss-daynight-shader.js";

export function installDayNight(gltf, {gain = TOWN_LIGHT_GAIN, termDeg = DEFAULT_TERM_DEG, flicker = true, dayGain = DAY_GAIN} = {}) {
  const root = gltf.scene;
  let floor = null;
  const shade = [];
  root.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    const name = o.material.name;
    if (name === FLOOR_MATERIAL) floor = o;
    else if (SHADE_MATERIALS.includes(name)) shade.push(o);
  });
  if (!floor) throw new Error('Ring_floor_decal not found');
  const mat = floor.material;
  if (!mat.emissiveMap) throw new Error('floor has no emissiveMap (night_lights)');
  mat.emissiveMap.colorSpace = THREE.SRGBColorSpace;
  if (mat.emissive && mat.emissive.set) mat.emissive.set(1, 1, 1);
  if (mat.emissiveIntensity != null) mat.emissiveIntensity = 1;
  const uni = {
    uShipInv: { value: new THREE.Matrix4() },
    uTerm:    { value: THREE.MathUtils.degToRad(termDeg) },
    uGain:    { value: gain },
    uTime:    { value: 0 },
    uTexSize: { value: new THREE.Vector2(mat.emissiveMap.image?.width || 8192, mat.emissiveMap.image?.height || 512) },
    uFlicker: { value: flicker ? 1 : 0 },
    uDayGain: { value: dayGain },
  };
  patchDayNightMaterial(mat, uni, { lights: true, nightAmp: NIGHT_FLOOR });
  for (const mesh of shade) {
    patchDayNightMaterial(mesh.material, uni, { lights: false, nightAmp: NIGHT_SHELL });
  }
  return { uniforms: uni, update(t = 0) { root.updateMatrixWorld(true); uni.uShipInv.value.copy(root.matrixWorld).invert(); uni.uTime.value = t; } };
}
