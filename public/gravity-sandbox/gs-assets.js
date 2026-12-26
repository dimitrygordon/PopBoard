// Split-World Gravity Sandbox VR: Angelo's 3D asset contract, plus code-built placeholders that follow the same
// contract, so the same prepare*() functions run on a placeholder today and on a delivered GLB later.
//
// Contract (settled with Angelo, asset_formats_v1.md): metres, Y up, glTF 2.0 binary (.glb) with EXT_meshopt_compression,
// one material and one 1024 px albedo embedded per asset (variant A). A second 1024 px PNG on the same UVs, named
// <asset>_albedo_b.png (for example hammer_albedo_b.png), is swapped onto a cloned material for the second instance
// of each throwable pair (the right-hand object). sRGB, flipY false. The B texture is requested only when both the
// GLB and the PNG are listed as shipped, so a missing file never 404s. Throwables: origin at the center of mass, an
// optional hidden collider child named collider_sphere, collider_box or collider_capsule (fallback: mesh bounds), a
// "grip" empty whose -Z points forward along the handle, optional node extras mass_kg (informational; gs-config.js
// stays the physics source).
// Rig: nodes base, button (press travels -Y), ball_a, ball_b, launch_arm; empties ball_a_rest, ball_b_rest,
// launch_dir (-Z = launch direction), button_travel_end. Tray: a border_line empty at X = 0.
// Front of every asset faces +Z (toward the student); the student looks down -Z.
export const MODEL_BASE = "models/";
export const MODEL_FILES = Object.freeze({
  bowling: "bowling_ball_meshopt.glb", rock: "rock_meshopt.glb", hammer: "hammer_meshopt.glb", feather: "feather_meshopt.glb",
  wrench: "iss_wrench_meshopt.glb", tray: "tray_meshopt.glb", rig: "drop_launch_rig_meshopt.glb",
});
/** GLBs actually committed under gravity-sandbox/models/. A kind is listed only when its file is present, so nothing 404s. */
export const SHIPPED = Object.freeze(["bowling", "rock", "hammer", "feather", "wrench", "tray", "rig"]);
/** Second-instance albedo, same UVs as the map embedded in the GLB. Requested only when the kind is in both SHIPPED and this list. */
export const ALBEDO_B_FILES = Object.freeze({
  bowling: "bowling_ball_albedo_b.png", rock: "rock_albedo_b.png", hammer: "hammer_albedo_b.png",
  feather: "feather_albedo_b.png", wrench: "iss_wrench_albedo_b.png",
});
export const SHIPPED_ALBEDO_B = Object.freeze(["bowling", "rock", "hammer", "feather", "wrench"]);
export const RIG_NODES = Object.freeze(["base", "button", "ball_a", "ball_b", "launch_arm", "ball_a_rest", "ball_b_rest", "launch_dir", "button_travel_end"]);
export const COLLIDER_RE = /^collider_(sphere|box|capsule)/;
/** Upcoming world environments. A world is requested only when it is in SHIPPED_ENV / SHIPPED_SKY, so nothing 404s. */
export const ENV_BASE = "env/";
export const ENV_FILES = Object.freeze({ earth: "env_earth_v1_8_2_meshopt.glb", moon: "env_moon_v1_1_meshopt.glb", mars: "env_mars_v1_3_1_meshopt.glb", jupiter: "env_jupiter_v1_5_meshopt.glb", iss: "env_iss_v2_0_meshopt.glb" });
/** One sky WebP per world. Jupiter's entry is the single-pano FALLBACK (v1.5, same picture as the layers at t = 0); the living sky is JUPITER_SKY below. */
export const SKY_FILES = Object.freeze({ earth: "env_earth_sky_v1_8_1.webp", moon: "env_moon_sky.webp", mars: "env_mars_sky_v1_1.webp", jupiter: "env_jupiter_sky_v1_5.webp", iss: "env_iss_sky_v2_0.webp" });
/** Jupiter v1.5 animation layers (Angelo's Animation contract v1): far (RGB, sun + zenith), mid and near (RGBA cloud decks), flow (RGB data:
 *  R zonal along +U, G meridional along +V, B convection; 0.5 = rest). All 0.5-centred, equirect, same mapping as the other skies. */
export const JUPITER_SKY = Object.freeze({ far: "env_jupiter_sky_far_v1_5.webp", mid: "env_jupiter_sky_mid_v1_5.webp", near: "env_jupiter_sky_near_v1_5.webp", flow: "env_jupiter_flow_v1_5.png" });
export const SHIPPED_ENV = Object.freeze(["earth", "moon", "mars", "jupiter", "iss"]);   // Earth v1.8.2, Mars v1.3.1, Jupiter v1.5, ISS v2.0, Moon v1.1 (credits in env/CREDITS.md)
export const SHIPPED_SKY = Object.freeze(["earth", "moon", "mars", "jupiter", "iss"]);
export const envPath = (world) => (SHIPPED_ENV.includes(world) && ENV_FILES[world] ? ENV_BASE + ENV_FILES[world] : null);
export const skyPath = (world) => (SHIPPED_SKY.includes(world) && SKY_FILES[world] ? ENV_BASE + SKY_FILES[world] : null);
export const SLOT_NODE = Object.freeze({ bowling: "bowling_ball", rock: "rock", hammer: "hammer", feather: "feather", wrench: "iss_wrench" });

/** Hide collider_* meshes and any node with extras.visible = false (Angelo's contract). */
export function hideColliders(root) {
  root.traverse((o) => {
    const ex = o.userData || {};
    if (COLLIDER_RE.test(o.name || "") || (o.name || "").startsWith("collider_") || ex.visible === false || ex.collider === true) {
      o.visible = false; if (o.isMesh) o.castShadow = o.receiveShadow = false;
    }
  });
}
/** Placeholder palette (Leo will replace). Silhouette carries identity; tint is only a helper. */
export const TINT = Object.freeze({ bowling: 0x3b4f9a, rock: 0x8c8378, hammer: 0xb0703c, feather: 0xf4efe6, wrench: 0xc9ced6, labball: 0x2b2f3a });

const GLTF = {};
/** Load one delivered GLB once (GLTFLoader + meshopt decoder). Resolves to the glTF scene, or null (placeholder stays). */
let _loaderP = null;
function getLoader() {
  if (!_loaderP) _loaderP = Promise.all([import("../vendor/three/GLTFLoader.js"), import("../vendor/three/meshopt_decoder.module.js")]).then(([{ GLTFLoader }, { MeshoptDecoder }]) => { const l = new GLTFLoader(); l.setMeshoptDecoder(MeshoptDecoder); return l; });
  return _loaderP;
}
export function loadModel(THREE, name) {
  if (!SHIPPED.includes(name) || !MODEL_FILES[name]) return Promise.resolve(null);
  if (!GLTF[name]) GLTF[name] = (async () => {
    try {
      const [{ GLTFLoader }, { MeshoptDecoder }] = await Promise.all([import("../vendor/three/GLTFLoader.js"), import("../vendor/three/meshopt_decoder.mjs")]);
      const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
      return (await loader.loadAsync(new URL(MODEL_BASE + MODEL_FILES[name], import.meta.url).href)).scene;
    } catch (e) { console.info("Gravity Sandbox: keeping the placeholder " + name + " (" + (e && e.message ? e.message : e) + ")"); return null; }
  })();
  return GLTF[name];
}

/** Path of the pair-B albedo, or null when it must not be requested (GLB or PNG not shipped). */
export function albedoBPath(kind) {
  return SHIPPED.includes(kind) && SHIPPED_ALBEDO_B.includes(kind) && ALBEDO_B_FILES[kind] ? MODEL_BASE + ALBEDO_B_FILES[kind] : null;
}
const ALBEDO = {};
/** Load the pair-B albedo once. Resolves to a texture (sRGB, flipY false) or null; never fetches when albedoBPath is null. */
export function loadAlbedoB(THREE, kind) {
  const path = albedoBPath(kind); if (!path) return Promise.resolve(null);
  if (!ALBEDO[kind]) ALBEDO[kind] = (async () => {
    try {
      const tex = await new Promise((resolve, reject) => new THREE.TextureLoader().load(new URL(path, import.meta.url).href, resolve, undefined, reject));
      tex.colorSpace = THREE.SRGBColorSpace; tex.flipY = false; tex.needsUpdate = true; return tex;
    } catch (e) { console.info("Gravity Sandbox: keeping the embedded albedo for " + kind + " (" + (e && e.message ? e.message : e) + ")"); return null; }
  })();
  return ALBEDO[kind];
}
/** Clone every visible material on root and, if a texture is given, assign it as the albedo (same UVs). No-op if texture is null. */
/** Kinds whose shipped _albedo_b is too close in value to the A texture; the page lightens it until Angelo re-paints. */
export const LIGHTEN_B = Object.freeze([]);   // v2.1 bowling B is already cream (mean 199 vs plain 63); no page-side lightening
/** A light-valued copy of a texture: invert lightness, keep hue (same UVs, so the pattern stays). */
export function lightVariant(THREE, tex) {
  const img = tex && tex.image; if (!img || typeof document === "undefined") return tex;
  const c = document.createElement("canvas"); c.width = img.width; c.height = img.height; const g = c.getContext("2d");
  g.filter = "invert(1) hue-rotate(180deg) saturate(0.8) brightness(1.05)"; g.drawImage(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.needsUpdate = true; return t;
}
export function applyAlbedoB(THREE, root, texture) {
  if (!texture || !root) return false;
  texture.colorSpace = THREE.SRGBColorSpace; texture.flipY = false;
  let n = 0;
  root.traverse((o) => {
    if (!o.isMesh || o.visible === false || COLLIDER_RE.test(o.name || "")) return;
    const list = Array.isArray(o.material) ? o.material : [o.material];
    const next = list.map((m) => { if (!m) return m; const c = m.clone(); c.map = texture; c.needsUpdate = true; n++; return c; });
    o.material = Array.isArray(o.material) ? next : next[0];
  });
  return n > 0;
}

const ENV = {}, SKY = {}, SKY_LAYERS = {};
/** Load one shipped environment GLB (MeshoptDecoder, same path as props). Null when not shipped. */
export function loadEnv(THREE, world) {
  const path = envPath(world); if (!path) return Promise.resolve(null);
  if (!ENV[world]) ENV[world] = (async () => {
    try {
      const [{ GLTFLoader }, { MeshoptDecoder }] = await Promise.all([import("../vendor/three/GLTFLoader.js"), import("../vendor/three/meshopt_decoder.mjs")]);
      const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
      return (await loader.loadAsync(new URL(path, import.meta.url).href)).scene;
    } catch (e) { console.info("Gravity Sandbox: keeping the procedural " + world + " (" + (e && e.message ? e.message : e) + ")"); return null; }
  })();
  return ENV[world];
}
/** Forget a world's cached GLB and sky so their GPU memory can go (the browser cache makes a reload cheap). */
export function dropEnv(world) { delete ENV[world]; delete SKY[world]; delete SKY_LAYERS[world]; }
/** Load a shipped 2048 x 1024 sky WebP (sRGB). Null when not shipped. */
export function loadSky(THREE, world) {
  const path = skyPath(world); if (!path) return Promise.resolve(null);
  if (!SKY[world]) SKY[world] = (async () => {
    try {
      const tex = await new Promise((resolve, reject) => new THREE.TextureLoader().load(new URL(path, import.meta.url).href, resolve, undefined, reject));
      tex.colorSpace = THREE.SRGBColorSpace; tex.mapping = THREE.EquirectangularReflectionMapping; tex.needsUpdate = true; return tex;
    } catch (e) { console.info("Gravity Sandbox: no sky for " + world + " (" + (e && e.message ? e.message : e) + ")"); return null; }
  })();
  return SKY[world];
}
/** Load Jupiter's four sky layers together (far, mid, near sRGB; flow is data, linear). Resolves to { far, mid, near, flow } or null when any
 *  layer fails, so the caller falls back to the single v1.5 sky. Repeat in U, clamp in V (equirect). */
export function loadJupiterLayers(THREE) {
  if (!SKY_LAYERS.jupiter) SKY_LAYERS.jupiter = (async () => {
    try {
      const load = (file, srgb) => new Promise((resolve, reject) => new THREE.TextureLoader().load(new URL(ENV_BASE + file, import.meta.url).href, (tex) => {
        tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.ClampToEdgeWrapping; tex.needsUpdate = true; resolve(tex);
      }, undefined, reject));
      const [far, mid, near, flow] = await Promise.all([load(JUPITER_SKY.far, true), load(JUPITER_SKY.mid, true), load(JUPITER_SKY.near, true), load(JUPITER_SKY.flow, false)]);
      return { far, mid, near, flow };
    } catch (e) { console.info("Gravity Sandbox: Jupiter sky layers failed, using the single sky (" + (e && e.message ? e.message : e) + ")"); return null; }
  })();
  return SKY_LAYERS.jupiter;
}
/** Show only env_left (X < 0) or env_right (X > 0); hide collider_floor. */
export function prepareEnv(THREE, root, half) {
  hideColliders(root);
  const left = root.getObjectByName("env_left"), right = root.getObjectByName("env_right");
  if (left) left.visible = half !== "right";
  if (right) right.visible = half !== "left";
  const floor = root.getObjectByName("collider_floor"); if (floor) floor.visible = false;
  return { root, left, right, hasHalves: !!(left && right) };
}

// ---------------- contract readers (work on GLBs and placeholders alike) ----------------
/** Throwable: hide every collider, measure them (or the visible bounds), read the grip and mass_kg extras. */
export function prepareThrowable(THREE, root) {
  hideColliders(root);
  // Feather (and any MASK material): alpha-to-coverage so the cutout edge is soft under MSAA, in flat and in XR.
  root.traverse((o) => {
    if (!o.isMesh) return;
    for (const m of (Array.isArray(o.material) ? o.material : [o.material])) {
      if (m && m.alphaTest > 0) { m.alphaToCoverage = true; m.needsUpdate = true; }
    }
  });
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const colNodes = []; root.traverse((o) => { if (o !== root && COLLIDER_RE.test(o.name || "")) colNodes.push(o); });
  let collider;
  if (colNodes.length) {
    const box = new THREE.Box3(); const m = new THREE.Matrix4();
    for (const colNode of colNodes) {
      colNode.visible = false;
      colNode.traverse((o) => { if (o.isMesh && o.geometry) { o.geometry.computeBoundingBox(); m.multiplyMatrices(inv, o.matrixWorld); box.union(o.geometry.boundingBox.clone().applyMatrix4(m)); } });
    }
    if (box.isEmpty()) { const s = new THREE.Vector3(); colNodes[0].getWorldScale(s); box.setFromCenterAndSize(new THREE.Vector3().setFromMatrixPosition(new THREE.Matrix4().multiplyMatrices(inv, colNodes[0].matrixWorld)), s); }
    const type = (COLLIDER_RE.exec(colNodes[0].name) || [])[1] || "box";
    collider = shapeFromBox(THREE, type, box, "collider");
  } else {
    const box = new THREE.Box3(); const m = new THREE.Matrix4();
    root.traverse((o) => { if (o.isMesh && o.visible && o.geometry) { o.geometry.computeBoundingBox(); m.multiplyMatrices(inv, o.matrixWorld); box.union(o.geometry.boundingBox.clone().applyMatrix4(m)); } });
    collider = shapeFromBox(THREE, "sphere", box, "bounds");
  }
  const g = root.getObjectByName("grip");
  const grip = g ? new THREE.Matrix4().multiplyMatrices(inv, g.matrixWorld) : new THREE.Matrix4();
  let massKg = null; root.traverse((o) => { if (massKg == null && o.userData && Number.isFinite(o.userData.mass_kg)) massKg = o.userData.mass_kg; });
  return { root, collider, grip, hasGrip: !!g, massKg };
}
function shapeFromBox(THREE, type, box, source) {
  const size = box.getSize(new THREE.Vector3()), center = box.getCenter(new THREE.Vector3());
  const half = [size.x / 2, size.y / 2, size.z / 2];
  const sorted = [...half].sort((a, b) => a - b);
  // contact radius for the sim's floor test: a sphere's radius, a box's or capsule's smallest half extent (it lies flat)
  const contact = type === "sphere" ? Math.max(...half) : sorted[0];
  return { type, source, center: [center.x, center.y, center.z], half, radius: Math.max(...half), contact };
}
/** Rig: returns the named parts and anchors in the rig's own space, or null if a required node is missing. */
export function prepareRig(THREE, root) {
  hideColliders(root);
  root.updateMatrixWorld(true); const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const n = {}; for (const k of RIG_NODES) { n[k] = root.getObjectByName(k); if (!n[k]) return null; }
  const local = (o) => new THREE.Vector3().setFromMatrixPosition(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
  const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().multiplyMatrices(inv, n.launch_dir.matrixWorld));
  const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(q).normalize();
  const rest = local(n.button), end = local(n.button_travel_end);
  return { root, nodes: n, restA: local(n.ball_a_rest), restB: local(n.ball_b_rest), dir, buttonRest: n.button.position.clone(), buttonTravel: Math.max(0.002, rest.y - end.y), buttonAt: rest };
}
/** Tray: offset so border_line sits on x = 0, plus slot seats and rig mounts in world space (after the caller places the root). */
export function prepareTray(THREE, root) {
  hideColliders(root);
  root.updateMatrixWorld(true);
  const b = root.getObjectByName("border_line");
  const origin = new THREE.Vector3().setFromMatrixPosition(root.matrixWorld);
  const x = b ? new THREE.Vector3().setFromMatrixPosition(b.matrixWorld).x - origin.x : 0;
  const yawOf = (o) => {
    const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(o.matrixWorld));
    const e = new THREE.Euler().setFromQuaternion(q, "YXZ"); return e.y;
  };
  const pos = (name) => { const o = root.getObjectByName(name); return o ? new THREE.Vector3().setFromMatrixPosition(o.matrixWorld) : null; };
  const slots = { left: {}, right: {} };
  for (const [kind, file] of Object.entries(SLOT_NODE)) {
    for (const [side, tag] of [["left", "L"], ["right", "R"]]) {
      const n = root.getObjectByName("slot_" + tag + "_" + file);
      if (n) slots[side][kind] = { p: new THREE.Vector3().setFromMatrixPosition(n.matrixWorld).toArray(), yaw: yawOf(n), node: n.name };
    }
  }
  const mounts = { left: pos("rig_mount_L"), right: pos("rig_mount_R") };
  return { root, offsetX: -x, hasBorderLine: !!b, slots, mounts };
}

// ---------------- placeholders (primitives, same node names as the contract) ----------------
const lam = (THREE, color, o = {}) => new THREE.MeshLambertMaterial({ color, ...o });
function named(o, name) { o.name = name; return o; }
function hiddenCollider(THREE, type, geo) { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ visible: false })); m.name = "collider_" + type; m.visible = false; return m; }
function gripEmpty(THREE, pos, yaw = 0, pitch = 0) { const g = new THREE.Object3D(); g.name = "grip"; g.position.set(...pos); g.rotation.set(pitch, yaw, 0, "YXZ"); return g; }

/** A placeholder throwable of this kind, origin at its center of mass. variant "b" is the second of the pair (a stripe, spots or a warmer tint). */
export function placeholderThrowable(THREE, kind, radius, variant = "a") {
  const g = new THREE.Group(); g.name = kind; g.userData.variant = variant === "b" ? "b" : "a"; const pairB = g.userData.variant === "b";
  const add = (m) => { g.add(m); return m; };
  if (kind === "bowling" || kind === "labball") {
    const r = radius || (kind === "bowling" ? 0.108 : 0.025);
    add(named(new THREE.Mesh(new THREE.SphereGeometry(r, kind === "bowling" ? 28 : 16, kind === "bowling" ? 20 : 12), lam(THREE, TINT[kind])), "body"));
    if (kind === "bowling") {
      for (const [a, b] of [[0.25, 0.1], [0.38, -0.05], [0.38, 0.25]]) { const h = new THREE.Mesh(new THREE.CircleGeometry(r * 0.13, 12), lam(THREE, 0x101320)); h.position.setFromSphericalCoords(r * 1.002, a, b); h.lookAt(h.position.clone().multiplyScalar(2)); add(h); }
      if (pairB) { const stripe = named(new THREE.Mesh(new THREE.TorusGeometry(r * 0.98, r * 0.045, 8, 32), lam(THREE, 0xe8d9a8)), "pairMark"); stripe.rotation.x = Math.PI / 2; add(stripe); }
    }
    add(hiddenCollider(THREE, "sphere", new THREE.SphereGeometry(r, 8, 6))); add(gripEmpty(THREE, [0, 0, 0]));
  } else if (kind === "rock") {
    const r = radius || 0.037; const geo = new THREE.IcosahedronGeometry(r, 1); geo.scale(1.08, 0.86, 1);
    add(named(new THREE.Mesh(geo, lam(THREE, pairB ? 0xa07a58 : TINT.rock, { flatShading: true })), "body"));
    if (pairB) { const band = named(new THREE.Mesh(new THREE.TorusGeometry(r * 0.7, r * 0.07, 6, 20), lam(THREE, 0xd9c4a0, { flatShading: true })), "pairMark"); band.rotation.x = Math.PI / 2; add(band); }
    add(hiddenCollider(THREE, "sphere", new THREE.SphereGeometry(r, 8, 6))); add(gripEmpty(THREE, [0, 0, 0]));
  } else if (kind === "hammer") {
    // head forward (-Z), handle back toward the student; origin near the head (center of mass)
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.015, 0.30, 12), lam(THREE, pairB ? 0x6e3f1c : 0x8a5a32)); handle.rotation.x = Math.PI / 2; handle.position.z = 0.10; add(named(handle, "body"));
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.032, 0.032), lam(THREE, pairB ? 0x8a94a4 : 0x6d7480)); head.position.z = -0.045; add(head);
    const pick = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.06, 8), lam(THREE, pairB ? 0x8a94a4 : 0x6d7480)); pick.rotation.z = -Math.PI / 2; pick.position.set(0.09, 0, -0.045); add(pick);
    if (pairB) { const ring = named(new THREE.Mesh(new THREE.TorusGeometry(0.018, 0.005, 6, 16), lam(THREE, 0xe8d9a8)), "pairMark"); ring.rotation.x = Math.PI / 2; ring.position.z = 0.17; add(ring); }
    const col = hiddenCollider(THREE, "capsule", new THREE.BoxGeometry(0.07, 0.07, 0.34)); col.position.z = 0.06; add(col);
    add(gripEmpty(THREE, [0, 0, 0.17]));
  } else if (kind === "feather") {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.0012, 0.002, 0.24, 6), lam(THREE, pairB ? 0xc4a06a : 0xe6dccb)); shaft.rotation.x = Math.PI / 2; add(named(shaft, "body"));
    const vane = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 8), lam(THREE, pairB ? 0xe8c48a : TINT.feather, { side: THREE.DoubleSide })); vane.scale.set(0.022, 0.0015, 0.095); vane.position.z = -0.025; add(vane);
    if (pairB) for (const [z, x] of [[-0.04, 0.008], [0.01, -0.007], [-0.08, 0.002]]) { const spot = named(new THREE.Mesh(new THREE.SphereGeometry(0.004, 8, 6), lam(THREE, 0x6a3a2a)), "pairMark"); spot.position.set(x, 0.002, z); add(spot); }
    add(hiddenCollider(THREE, "box", new THREE.BoxGeometry(0.045, 0.012, 0.24))); add(gripEmpty(THREE, [0, 0, 0.1]));
  } else if (kind === "wrench") {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.008, 0.20), lam(THREE, pairB ? 0x9aa3b0 : TINT.wrench)); add(named(bar, "body"));
    for (const z of [-0.105, 0.105]) { const jaw = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.008, 6, 14, Math.PI * 1.5), lam(THREE, pairB ? 0x9aa3b0 : TINT.wrench)); jaw.rotation.x = Math.PI / 2; jaw.rotation.z = z < 0 ? Math.PI * 0.25 : Math.PI * 1.25; jaw.position.z = z; add(jaw); }
    if (pairB) { const band = named(new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.012, 0.028), lam(THREE, 0x2a4a8c)), "pairMark"); band.position.z = 0.02; add(band); }
    add(hiddenCollider(THREE, "box", new THREE.BoxGeometry(0.06, 0.016, 0.26))); add(gripEmpty(THREE, [0, 0, 0.04]));
  }
  return g;
}

/** Placeholder rig, origin at the base's table contact, front +Z; balls rest past the base along -Z. */
export function placeholderRig(THREE, ballHeight = 0.10, reach = 0.26) {
  const g = new THREE.Group(); g.name = "drop_launch_rig";
  const base = named(new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.05, 0.22), lam(THREE, 0x39425e)), "base"); base.position.y = 0.025; g.add(base);
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.04, ballHeight + 0.03, 0.04), lam(THREE, 0x4a5578)); post.position.set(0, (ballHeight + 0.03) / 2, -0.08); g.add(post);
  const arm = named(new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.018, reach - 0.04), lam(THREE, 0x56628a)), "launch_arm"); arm.position.set(0, ballHeight + 0.03, -0.08 - (reach - 0.12) / 2); g.add(arm);
  const button = named(new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.022, 24), lam(THREE, 0xd2553f)), "button"); button.position.set(0, 0.061, 0.05); g.add(button);
  const end = named(new THREE.Object3D(), "button_travel_end"); end.position.set(0, 0.051, 0.05); g.add(end);
  for (const [nm, x] of [["ball_a", -0.06], ["ball_b", 0.06]]) {
    const rest = named(new THREE.Object3D(), nm + "_rest"); rest.position.set(x, ballHeight, -reach); g.add(rest);
    const ball = named(new THREE.Mesh(new THREE.SphereGeometry(0.025, 16, 12), lam(THREE, TINT.labball)), nm); ball.position.copy(rest.position); g.add(ball);
    const cup = new THREE.Mesh(new THREE.TorusGeometry(0.027, 0.004, 6, 16), lam(THREE, 0x8b96b8)); cup.rotation.x = Math.PI / 2; cup.position.set(x, ballHeight - 0.02, -reach); g.add(cup);
    const fork = new THREE.Mesh(new THREE.BoxGeometry(Math.abs(x) + 0.01, 0.01, 0.012), lam(THREE, 0x56628a)); fork.position.set(x / 2, ballHeight - 0.02, -reach); g.add(fork);
  }
  const dir = named(new THREE.Object3D(), "launch_dir"); dir.position.set(0.06, ballHeight, -reach); g.add(dir);   // identity: -Z is the launch direction
  return g;
}
/** Placeholder table (origin on the floor) used only if the tray GLB is missing. Empties match the current tray slot / mount contract. */
export function placeholderTray(THREE, w = 2.4, d = 0.62, top = 0.911) {
  const g = new THREE.Group(); g.name = "tray";
  const oak = lam(THREE, 0xc4a06a), legM = lam(THREE, 0x8a6a3c);
  const topM = new THREE.Mesh(new THREE.BoxGeometry(w, 0.04, d), oak); topM.position.y = top - 0.02; g.add(topM);
  for (const x of [-1, 1]) for (const z of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.07, top - 0.04, 0.07), legM);
    leg.position.set(x * (w / 2 - 0.12), (top - 0.04) / 2, z * (d / 2 - 0.08)); g.add(leg);
  }
  const b = named(new THREE.Object3D(), "border_line"); b.position.set(0, top, 0); g.add(b);
  const seats = {
    bowling: { x: 0.17, y: 0.995, z: 0.14, yaw: 0 }, hammer: { x: 0.52, y: 0.9098, z: 0.13, yaw: 90 },
    wrench: { x: 0.20, y: 0.9062, z: -0.14, yaw: -90 }, rock: { x: 0.43, y: 0.9242, z: -0.14, yaw: 0 },
    feather: { x: 0.64, y: 0.8994, z: -0.29 / 2, yaw: -90 },
  };
  for (const [kind, file] of Object.entries(SLOT_NODE)) {
    const def = seats[kind];
    for (const [tag, sign] of [["L", -1], ["R", 1]]) {
      const e = named(new THREE.Object3D(), "slot_" + tag + "_" + file);
      e.position.set(sign * def.x, def.y, def.z);
      e.rotation.y = ((tag === "L" ? -def.yaw : def.yaw) * Math.PI) / 180;
      g.add(e);
    }
  }
  for (const [nm, x] of [["rig_mount_L", -1.03], ["rig_mount_R", 1.03]]) { const e = named(new THREE.Object3D(), nm); e.position.set(x, 0.900, -d / 2); g.add(e); }
  return g;
}
