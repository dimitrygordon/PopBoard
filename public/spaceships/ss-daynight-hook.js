// Day/night hook for the on-screen <model-viewer> path.
// This file does not import three.js, so it uses the same Three instance as model-viewer.
// The VR session uses daynight.mjs with the vendored three.js build instead.
import {
  DAY_GAIN,
  DEFAULT_TERM_DEG,
  FLOOR_MATERIAL,
  NIGHT_FLOOR,
  TOWN_LIGHT_GAIN,
  NIGHT_SHELL,
  SHADE_MATERIALS,
  patchDayNightMaterial,
} from "./ss-daynight-shader.js";

export function installDayNightOn(gltf, { gain = TOWN_LIGHT_GAIN, termDeg = DEFAULT_TERM_DEG, flicker = true, dayGain = DAY_GAIN } = {}) {
  const root = gltf.scene;
  let floor = null;
  const shade = [];
  root.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    const name = o.material.name;
    if (name === FLOOR_MATERIAL) floor = o;
    else if (SHADE_MATERIALS.includes(name)) shade.push(o);
  });
  if (!floor) throw new Error("Ring_floor_decal not found");
  const mat = floor.material;
  if (!mat.emissiveMap) throw new Error("floor has no emissiveMap (night_lights)");
  if (mat.emissiveMap.colorSpace != null) mat.emissiveMap.colorSpace = "srgb";
  // model-viewer leaves the GLB emissive factor at [0,0,0]. The shader overwrites
  // totalEmissiveRadiance, but a white factor keeps lights visible if the patch misses.
  if (mat.emissive && mat.emissive.set) mat.emissive.set(1, 1, 1);
  if (mat.emissiveIntensity != null) mat.emissiveIntensity = 1;
  const Matrix4 = root.matrixWorld.constructor;
  const Vector2 = (mat.emissiveMap.repeat && mat.emissiveMap.repeat.constructor) || null;
  const texW = (mat.emissiveMap.image && mat.emissiveMap.image.width) || 8192;
  const texH = (mat.emissiveMap.image && mat.emissiveMap.image.height) || 512;
  const uni = {
    uShipInv: { value: new Matrix4() },
    uTerm: { value: termDeg * Math.PI / 180 },
    uGain: { value: gain },
    uTime: { value: 0 },
    uTexSize: { value: Vector2 ? new Vector2(texW, texH) : { x: texW, y: texH } },
    uFlicker: { value: flicker ? 1 : 0 },
    uDayGain: { value: dayGain },
  };
  patchDayNightMaterial(mat, uni, { lights: true, nightAmp: NIGHT_FLOOR });
  for (const mesh of shade) {
    patchDayNightMaterial(mesh.material, uni, { lights: false, nightAmp: NIGHT_SHELL });
  }
  return {
    uniforms: uni,
    update(t = 0) {
      root.updateMatrixWorld(true);
      uni.uShipInv.value.copy(root.matrixWorld).invert();
      uni.uTime.value = t;
    },
  };
}
