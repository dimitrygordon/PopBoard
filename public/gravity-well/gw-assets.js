// Gravity Well Sandbox VR: load Angelo's delivered meshopt GLBs (vendored GLTFLoader + meshopt decoder).
// A key is fetched only when it is in SHIPPED, so a missing file never 404s. On failure the procedural
// placeholder in gw-scene.js stays in the room.
import { SHIPPED, ASSET_FILES, TEXTURE_BASE, TEXTURE_FILES, SHIPPED_TEXTURES } from "./gw-config.js";

export const MODEL_BASE = "models/";
const COLLIDER_RE = /^collider(_|$)/;

const GLTF = {};

/** Hide collider_* meshes and any node marked extras.visible === false or extras.collider === true. */
export function hideColliders(root) {
  if (!root) return;
  root.traverse((o) => {
    const ex = o.userData || {};
    if (COLLIDER_RE.test(o.name || "") || (o.name || "").startsWith("collider") || ex.visible === false || ex.collider === true) {
      o.visible = false; if (o.isMesh) o.castShadow = o.receiveShadow = false;
    }
  });
}

/** First node in the graph whose name matches, or null. */
export function findByName(root, name) {
  if (!root || !name) return null;
  let found = null;
  root.traverse((o) => { if (!found && o.name === name) found = o; });
  return found;
}

/** Force a uniform world scale so a parent stretch cannot squash a sun into an egg. */
export function forceUniformScale(obj) {
  if (!obj) return;
  obj.scale.set(1, 1, 1);
  if (!obj.parent) return;
  obj.parent.updateWorldMatrix(true, false);
  const p = obj.parent;
  const e = p.matrixWorld.elements;
  // column lengths of the parent world matrix (the parent's world scale)
  const sx = Math.hypot(e[0], e[1], e[2]) || 1;
  const sy = Math.hypot(e[4], e[5], e[6]) || 1;
  const sz = Math.hypot(e[8], e[9], e[10]) || 1;
  obj.scale.set(1 / sx, 1 / sy, 1 / sz);
}

/** Clone a loaded scene and clone its materials, so opacity or emissive tweaks stay per instance. */
export function cloneWithMaterials(root) {
  const c = root.clone(true);
  c.traverse((o) => {
    if (o.isMesh && o.material) {
      o.material = Array.isArray(o.material) ? o.material.map((m) => m.clone()) : o.material.clone();
    }
  });
  return c;
}

/** Saturn's ring must sort over the sheet and trails: transparent, no depth write, after trails. */
export function prepareSaturnRing(root, THREE) {
  if (!root) return;
  root.traverse((o) => {
    const nm = (o.name || "") + " " + ((o.material && o.material.name) || "");
    if (!/saturn_ring/.test(nm) || !o.isMesh || !o.material) return;
    const m = o.material;
    m.transparent = true; m.depthWrite = false; m.side = THREE.DoubleSide; m.needsUpdate = true;
    o.renderOrder = 3;
  });
}

/** Load one delivered GLB once. Resolves to the glTF scene, or null (placeholder stays). */
let _loaderP = null;
function getLoader() {
  if (!_loaderP) _loaderP = Promise.all([import("../vendor/three/GLTFLoader.js"), import("../vendor/three/meshopt_decoder.module.js")]).then(([{ GLTFLoader }, { MeshoptDecoder }]) => { const l = new GLTFLoader(); l.setMeshoptDecoder(MeshoptDecoder); return l; });
  return _loaderP;
}
export function loadModel(THREE, name) {
  if (!SHIPPED.includes(name) || !ASSET_FILES[name]) return Promise.resolve(null);
  if (!GLTF[name]) GLTF[name] = (async () => {
    try {
      const [{ GLTFLoader }, { MeshoptDecoder }] = await Promise.all([
        import("../vendor/three/GLTFLoader.js"),
        import("../vendor/three/meshopt_decoder.mjs"),
      ]);
      const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
      const scene = (await loader.loadAsync(new URL(MODEL_BASE + ASSET_FILES[name], import.meta.url).href)).scene;
      hideColliders(scene);
      if (name === "saturn") prepareSaturnRing(scene, THREE);
      return scene;
    } catch (e) {
      console.info("Gravity Well: keeping the placeholder " + name + " (" + (e && e.message ? e.message : e) + ")");
      return null;
    }
  })();
  return GLTF[name];
}

/** A fresh instance of a shipped model, or null. */
export async function instanceModel(THREE, name) {
  const proto = await loadModel(THREE, name);
  if (!proto) return null;
  const inst = cloneWithMaterials(proto);
  hideColliders(inst);
  if (name === "saturn") prepareSaturnRing(inst, THREE);
  return inst;
}

/** Parent `child` at a named empty on `root` (local origin, seated contact). Returns the slot or null. */
export function attachToSlot(root, slotName, child) {
  const slot = findByName(root, slotName);
  if (!slot || !child) return null;
  slot.add(child);
  child.position.set(0, 0, 0);
  child.rotation.set(0, 0, 0);
  return slot;
}

/** Collect unique materials on a root (for fade opacity on a flying marble). */
export function collectMaterials(root) {
  const out = [];
  root.traverse((o) => { if (o.isMesh && o.material) {
    const list = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of list) if (m && !out.includes(m)) out.push(m);
  } });
  return out;
}

const TEX = {};
/** Load one shipped look texture (WebP). Never fetches a key that is not in SHIPPED_TEXTURES. */
export function loadTexture(THREE, name, { srgb = true, flipY = true, repeat = 0 } = {}) {
  if (!SHIPPED_TEXTURES.includes(name) || !TEXTURE_FILES[name]) return Promise.resolve(null);
  const key = name + "|" + (srgb ? "s" : "l") + "|" + (flipY ? "f" : "n") + "|" + repeat;
  if (!TEX[key]) TEX[key] = (async () => {
    try {
      const tex = await new Promise((resolve, reject) =>
        new THREE.TextureLoader().load(new URL(TEXTURE_BASE + TEXTURE_FILES[name], import.meta.url).href, resolve, undefined, reject));
      tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      tex.flipY = flipY; tex.anisotropy = 8; tex.generateMipmaps = true;
      if (repeat > 0) { tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(repeat, repeat); }
      tex.needsUpdate = true; return tex;
    } catch (e) {
      console.info("Gravity Well: skipping texture " + name + " (" + (e && e.message ? e.message : e) + ")");
      return null;
    }
  })();
  return TEX[key];
}
