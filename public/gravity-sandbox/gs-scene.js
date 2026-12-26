// Split-World Gravity Sandbox VR: the three.js view of the split room. Reads sim positions and ribbon points only.
// Headset rule (spec section 2): no HUD, no panel, no numbers, no prompts. The only text drawn anywhere in 3D is a
// world name under each World Switcher icon (spec 3.2), and it comes from WORLD_NAMES.
import { ROOM, RIBBON, WORLD_ORDER, ANIM } from "./gs-config.js";
import { SIDES, TABLE_Z, setRigAnchors, setContactRadius, setTraySlots, ribbonLife } from "./gs-sim.js";
import { WORLD_NAMES } from "./gs-strings.js";
import { placeholderThrowable, placeholderRig, placeholderTray, prepareThrowable, prepareRig, prepareTray, prepareEnv, loadModel, loadAlbedoB, applyAlbedoB, loadEnv, loadSky, loadJupiterLayers, dropEnv, LIGHTEN_B, lightVariant, TINT } from "./gs-assets.js";
import { WORLD_ICON, iconImage } from "./gs-icons.js";
import { isWindMaterial, windUniformValues, WIND_VERT_HEAD, WIND_VERT_BODY, stepAnimClocks, createJupiterSkyMaterial } from "./gs-anim.js";

/** v2.2 bowling mesh is already rotated 70 deg about X inside the GLB, so the node stays at identity. Other kinds take the tray slot yaw. */
export function seatRotation(o) {
  return o && o.kind === "bowling" ? 0 : (o && o.slotYaw) || 0;
}

/** Ribbon look (Leo, ribbons/tints.md): thickness carries identity; tint is a helper. After the border, mix 45 percent toward white. */
export const RIBBON_STYLE = Object.freeze({
  bowling: { w: 0.024, tint: 0xE69F00, tint2: 0xF1CA73 }, rock: { w: 0.013, tint: 0x00C2D7, tint2: 0x73DDE9 },
  hammer: { w: 0.018, tint: 0xE36AA5, tint2: 0xF0ADCE }, feather: { w: 0.006, tint: 0xF0E442, tint2: 0xF7F097 },
  wrench: { w: 0.010, tint: 0xD55E00, tint2: 0xE8A673 }, labball: { w: 0.009, tint: 0xC77DFF, tint2: 0xE0B8FF },
});
/** Worlds where additive strips wash out: use normal alpha plus a thin dark edge. Moon and Mars keep a glow. */
export const RIBBON_NORMAL = Object.freeze(["earth", "jupiter", "iss"]);
/** Lighting targets from Leo's world-color-targets.md (key + fill per half). */
export const WORLD_LIGHT = Object.freeze({
  earth: { sun: 0xFFF6E4, fill: 0x9BB8D9, sky: 0x3A70B8, horizon: 0xD7E4F0, sunI: 1.7, fillI: 0.65, hard: false },
  moon: { sun: 0xFFF8F0, fill: 0x121A2C, sky: 0x000000, horizon: 0x000000, sunI: 2.8, fillI: 0.12, hard: true },
  mars: { sun: 0xF3E2B8, fill: 0xB88858, sky: 0xC9A05C, horizon: 0xE3C48A, sunI: 1.5, fillI: 0.55, hard: false },
  jupiter: { sun: 0xF0E6CC, fill: 0x8A8274, sky: 0xB8B3A8, horizon: 0xC5B8A0, sunI: 0.9, fillI: 0.5, hard: false },
  iss: { sun: 0xFFF8F0, fill: 0x8FB8DC, sky: 0x000000, horizon: 0x000000, sunI: 2.6, fillI: 0.12, hard: true },
});
/** Angelo's env NOTES: unit vector toward the sun per world, and Leo's haze (fog) per world. */
// Key lights follow the painted sun in each sky (Earth, Moon, Mars, Jupiter). No extra disc is drawn on top.
// ISS v2.0 spacewalk: key follows sky_meta sun_dir (not the old cabin zenith). Earthshine is a second, unshadowed fill from earth_centre_dir.
export const SUN_DIR = Object.freeze({ earth: [0.2857, 0.742, -0.6065], moon: [-0.963, 0.242, -0.122], mars: [0.282, 0.407, 0.869], jupiter: [0.78, 0.5592, 0.2808], iss: [0.3512, 0.8029, -0.4817] });
export const ISS_EARTHSHINE = Object.freeze({ dir: [0.2756, -0.9587, -0.0697], color: 0x8FB8DC, intensity: 0.85 });
export const ISS_SHADOW = Object.freeze({ min: [-1.55, -0.34, -0.90], max: [2.58, 1.061, 0.90] });   // EVA platform and table, glTF metres, 0.15 m pad
/** Earth as seen from the Moon (Angelo sky_meta): a fixed direction and 1.9 deg disk. Phase is lit from SUN_DIR.moon, not from the scene lights. */
export const MOON_EARTH = Object.freeze({ dir: [0.3272, 0.2588, -0.9088], diamDeg: 1.9 });
/** Phase of Earth as seen from the Moon: angle between the sun and Earth in the lunar sky, and the illuminated fraction.
 *  Sun near Earth (angle ~ 0) is a thin crescent; sun opposite the viewer (angle ~ 180) is nearly full. fraction = (1 - cos(angle)) / 2. */
export function moonEarthPhase(sun = SUN_DIR.moon, earth = MOON_EARTH.dir) {
  const sl = Math.hypot(sun[0], sun[1], sun[2]) || 1, el = Math.hypot(earth[0], earth[1], earth[2]) || 1;
  const c = Math.min(1, Math.max(-1, (sun[0] * earth[0] + sun[1] * earth[1] + sun[2] * earth[2]) / (sl * el)));
  const angleDeg = Math.acos(c) * 180 / Math.PI;
  return { angleDeg, illuminated: (1 - c) / 2 };
}
export const HAZE = Object.freeze({ earth: { c: 0xBFD3E8, near: 150, far: 1400, max: 0.8 }, mars: { c: 0xE3C48A, near: 60, far: 900, max: 0.7 }, jupiter: { c: 0xC5B8A0, near: 200, far: 6000, max: 0.9 } });
/** Below-horizon fill for textured sky halves. Skies are vertical half-domes that also go below the floor, so a
 *  camera on the other side of the seam, looking past the deck, can see that under-sky through the floor gap. The
 *  flat orange wedge on Jupiter-to-Mars was the Mars sky texture under y = 0; discarding it left the navy clear
 *  color in the same spot. Instead, paint the lower hemisphere as distant ground that fades up to the world's
 *  horizon haze (view dir y < 0). Jupiter already has below-horizon clouds, so it is left alone. ISS v2.0 paints
 *  Earth below the horizon, so it must not be filled. */
export const UNDER_SKY = Object.freeze({
  earth: { ground: 0x3F5A36, haze: 0xD7E4F0, amp: 0.07, freq: 70 },
  moon: { ground: 0x1A1917, haze: 0x000000, amp: 0.08, freq: 100 },
  mars: { ground: 0x6B3D24, haze: 0xE3C48A, amp: 0.09, freq: 80 },
});
/** 3D value-noise fbm on the view direction, for under-horizon mottling (a few octaves, ±amp luminance). */
const UNDER_SKY_NOISE = [
  "float gsHash(vec3 p) { p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3)); p += dot(p, p.yzx + 19.19); return fract((p.x + p.y) * p.z); }",
  "float gsVal(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(gsHash(i), gsHash(i + vec3(1.0, 0.0, 0.0)), f.x), mix(gsHash(i + vec3(0.0, 1.0, 0.0)), gsHash(i + vec3(1.0, 1.0, 0.0)), f.x), f.y), mix(mix(gsHash(i + vec3(0.0, 0.0, 1.0)), gsHash(i + vec3(1.0, 0.0, 1.0)), f.x), mix(gsHash(i + vec3(0.0, 1.0, 1.0)), gsHash(i + vec3(1.0, 1.0, 1.0)), f.x), f.y), f.z); }",
  "float gsFbm(vec3 p) { float a = 0.5, s = 0.0; s += a * gsVal(p); p = p * 2.07 + 1.3; a *= 0.5; s += a * gsVal(p); p = p * 2.07 + 1.3; a *= 0.5; s += a * gsVal(p); p = p * 2.07 + 1.3; a *= 0.5; s += a * gsVal(p); return s; }",
].join("\n");
/** Shared per-frame uniforms for env materials: the head position (ISS wall fade in XR). */
export const ENV_UNIFORMS = { uHead: { value: null }, uWallFade: { value: 0 } };
/** Clip each half's env (and its sky) to its own side of X = 0 so a sliced cap face is never visible through the veil.
 *  Two paths: three.js clipping planes (needs renderer.localClippingEnabled) and a shader discard with a small inset, so a
 *  ShaderMaterial sky and a MeshStandardMaterial hillside both lose their cut face.
 *  Under-horizon sky is no longer discarded (that left a navy clear-color slab). Textured skies that need a fill
 *  get one in underHorizonSkyMaterial; terrain with y < 0 is not a sky and is left alone. */
let CLIP_PLANES = null;
function clipPlanesFor(THREE) {
  if (CLIP_PLANES) return CLIP_PLANES;
  const i = ANIM.clipInset;
  // Keep the half opposite the cut: left keeps x < -inset, right keeps x > +inset.
  // (three.js clipping keeps the side the plane normal points toward.)
  CLIP_PLANES = {
    left: [new THREE.Plane(new THREE.Vector3(-1, 0, 0), -i)],
    right: [new THREE.Plane(new THREE.Vector3(1, 0, 0), -i)],
  };
  return CLIP_PLANES;
}
function patchClipHalf(m, side, THREE) {
  if (!m || m.userData.gsClip) return m;
  m.userData.gsClip = true;
  const sign = side === "left" ? -1 : 1, inset = ANIM.clipInset;
  if (THREE) {
    m.clippingPlanes = clipPlanesFor(THREE)[side];
    m.clipShadows = true;
    if (m.isShaderMaterial) m.clipping = true;
  }
  m.userData.gsClipU = { uClipSide: { value: sign }, uClipInset: { value: inset } };
  const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey;
  const inject = (sh) => {
    sh.uniforms.uClipSide = m.userData.gsClipU.uClipSide; sh.uniforms.uClipInset = m.userData.gsClipU.uClipInset;
    if (!sh.vertexShader.includes("vGsClipX")) {
      sh.vertexShader = "varying float vGsClipX;\n" + sh.vertexShader;
      if (sh.vertexShader.includes("#include <begin_vertex>")) sh.vertexShader = sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n vGsClipX = (modelMatrix * vec4(transformed, 1.0)).x;");
      else sh.vertexShader = sh.vertexShader.replace(/gl_Position\s*=\s*[^;]+;/, (stmt) => stmt + "\n vGsClipX = (modelMatrix * vec4(position, 1.0)).x;");
    }
    if (sh.vertexShader.includes("vGsClipX =") && !sh.fragmentShader.includes("uClipSide * vGsClipX")) {
      sh.fragmentShader = "uniform float uClipSide; uniform float uClipInset; varying float vGsClipX;\n" + sh.fragmentShader.replace(/void\s+main\s*\(\s*\)\s*\{/, (stmt) => stmt + "\n if (uClipSide * vGsClipX < uClipInset) discard;");
    }
  };
  m.onBeforeCompile = (sh, r) => { if (prev) prev(sh, r); inject(sh); };
  m.customProgramCacheKey = () => "gsclip4|" + sign + "|" + (prevKey && prevKey !== Object.getPrototypeOf(m).customProgramCacheKey ? prevKey.call(m) : "");
  m.needsUpdate = true; return m;
}
/** Drop triangles that lie entirely on the far side of X = 0 (the cap face of a sliced env). Shared GLB geometry is cloned first. */
function clipMeshGeometry(THREE, mesh, side) {
  if (!mesh || mesh.userData.gsGeomClipped || !mesh.geometry || !mesh.geometry.attributes || !mesh.geometry.attributes.position) return;
  if (/sky/i.test(mesh.name || "") || (mesh.material && mesh.material.isShaderMaterial)) return;   // half-domes already stop at the seam
  const r = mesh.geometry.boundingSphere && mesh.geometry.boundingSphere.radius; if (r == null) mesh.geometry.computeBoundingSphere(); if ((mesh.geometry.boundingSphere && mesh.geometry.boundingSphere.radius) > 200) return;
  mesh.userData.gsGeomClipped = true;
  mesh.updateWorldMatrix(true, false);
  const sign = side === "left" ? -1 : 1, inset = ANIM.clipInset;
  const src = mesh.geometry;
  const g = src.index ? src.toNonIndexed() : src.clone();
  const pos = g.attributes.position, e = mesh.matrixWorld.elements, nTri = (pos.count / 3) | 0;
  const worldX = (i) => { const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i); return e[0] * x + e[4] * y + e[8] * z + e[12]; };
  const keep = new Uint8Array(nTri); let nKeep = 0;
  for (let t = 0, i = 0; t < nTri; t++, i += 3) {
    if (sign * worldX(i) >= inset || sign * worldX(i + 1) >= inset || sign * worldX(i + 2) >= inset) { keep[t] = 1; nKeep++; }
  }
  if (nKeep === nTri) { if (g !== src) { /* cloned or de-indexed, but nothing dropped */ } return; }
  const dst = new THREE.BufferGeometry();
  for (const name of Object.keys(g.attributes)) {
    const a = g.attributes[name], item = a.itemSize, srcArr = a.array, dstArr = new srcArr.constructor(nKeep * 3 * item);
    let w = 0;
    for (let t = 0; t < nTri; t++) if (keep[t]) {
      const base = t * 3 * item;
      for (let k = 0; k < 3 * item; k++) dstArr[w++] = srcArr[base + k];
    }
    dst.setAttribute(name, new THREE.BufferAttribute(dstArr, item, a.normalized));
  }
  if (g.morphAttributes) dst.morphAttributes = g.morphAttributes;
  dst.userData.gsClipped = true;
  mesh.geometry = dst;
}
function clipToHalf(root, side, THREE) {
  if (THREE) root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    if (THREE) clipMeshGeometry(THREE, o, side);
    (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => patchClipHalf(m, side, THREE));
  });
}

/** Living-world clocks and wind constants, shared by every env material (gs-anim.js, constants in ANIM). uWindT and uSkyT advance in
 *  SandboxView.update at animRates(): zero while paused, and under reduced motion. */
const _wv = windUniformValues();
export const ANIM_UNIFORMS = { uWindT: { value: 0 }, uSkyT: { value: 0 }, uWindA: { value: null }, uWindB: { value: null }, uWindD: { value: null } };
/** Haze by view depth (each half keeps its own fog colour) and, in the ISS, a dithered fade of wall near the head. */
function patchEnvMaterial(THREE, m, world) {
  const hz = HAZE[world], iss = world === "iss";
  if (m.isMeshBasicMaterial) m.toneMapped = false;   // unlit tree line and clouds stay as painted
  if (m.transparent) m.depthWrite = false;
  // Earth wind: COLOR_0 on wind_* is sway data, not a tint, so vertex colours are off for these (else R, G, B would darken the leaves
  // and A would fight the MASK cutoff); the vertex shader reads the attribute itself. Leaves are alpha MASK, so alpha-to-coverage keeps edges clean.
  const wind = world === "earth" && isWindMaterial(m.name);
  if (wind) { m.vertexColors = false; if (m.alphaTest > 0) m.alphaToCoverage = true; if (!ANIM_UNIFORMS.uWindA.value) { ANIM_UNIFORMS.uWindA.value = new THREE.Vector4(..._wv.uWindA); ANIM_UNIFORMS.uWindB.value = new THREE.Vector4(..._wv.uWindB); ANIM_UNIFORMS.uWindD.value = new THREE.Vector3(..._wv.uWindD); } }
  // Moon: hard sun + dim earthshine leaves back-facing ridge facets nearly black, which read as cutout shards.
  // A dim albedo emissive keeps those faces as dark regolith without softening the key. Not a hole or a shadow-map artifact.
  if (world === "moon" && (m.isMeshStandardMaterial || m.isMeshPhysicalMaterial || m.isMeshLambertMaterial)) {
    if (m.map && !m.emissiveMap) m.emissiveMap = m.map;
    m.emissive.setHex(0xffffff); m.emissiveIntensity = 0.08;
  }
  if (!hz && !iss && !wind) return m;
  if (!ENV_UNIFORMS.uHead.value) ENV_UNIFORMS.uHead.value = new THREE.Vector3(0, -100, 0);
  m.fog = false;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uHead = ENV_UNIFORMS.uHead; sh.uniforms.uWallFade = ENV_UNIFORMS.uWallFade;
    sh.uniforms.uHaze = { value: new THREE.Color(hz ? hz.c : 0) }; sh.uniforms.uHazeR = { value: new THREE.Vector3(hz ? hz.near : 1e6, hz ? hz.far : 1e6 + 1, hz ? hz.max : 0) };
    let vs = sh.vertexShader;
    if (wind) { sh.uniforms.uWindT = ANIM_UNIFORMS.uWindT; sh.uniforms.uWindA = ANIM_UNIFORMS.uWindA; sh.uniforms.uWindB = ANIM_UNIFORMS.uWindB; sh.uniforms.uWindD = ANIM_UNIFORMS.uWindD; vs = WIND_VERT_HEAD + vs.replace("#include <begin_vertex>", "#include <begin_vertex>\n" + WIND_VERT_BODY); }
    sh.vertexShader = "varying vec3 vGsWorld;\n" + vs.replace("#include <project_vertex>", "#include <project_vertex>\nvGsWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    sh.fragmentShader = "varying vec3 vGsWorld; uniform vec3 uHead; uniform float uWallFade; uniform vec3 uHaze; uniform vec3 uHazeR;\n" + sh.fragmentShader
      .replace("void main() {", "void main() {\n if (uWallFade > 0.5 && abs(vGsWorld.z) > 0.95) { float d = distance(vGsWorld, uHead); float k = smoothstep(0.18, 0.32, d); float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); if (n > k) discard; }")
      .replace("#include <dithering_fragment>", "#include <dithering_fragment>\n float gsD = gl_FragCoord.z / gl_FragCoord.w; gl_FragColor.rgb = mix(gl_FragColor.rgb, uHaze, uHazeR.z * smoothstep(uHazeR.x, uHazeR.y, gsD));");
  };
  m.customProgramCacheKey = () => "gs-env-" + world + (wind ? "-wind" : "");
  m.needsUpdate = true; return m;
}
/** Per-half light masking. three.js cannot clip a light, so every lit material weights each directional and hemisphere
 *  light by the side it belongs to: full on its own half, gone 5 cm past X = 0 (a 10 cm band). One uniform array each,
 *  filled once a frame in three.js's own light order (visible traversal, shadow casters first). */
export const LIGHT_MASK = { uDirSide: { value: new Float32Array(8) }, uHemiSide: { value: new Float32Array(8) }, band: 0.05 };
const MASK_HEAD = "uniform float uDirSide[8]; uniform float uHemiSide[8]; varying vec3 vGsLW;\nfloat gsSideW(float s) { return s == 0.0 ? 1.0 : (s < 0.0 ? 1.0 - smoothstep(-0.05, 0.05, vGsLW.x) : smoothstep(-0.05, 0.05, vGsLW.x)); }\n";
export function maskLights(m) {
  if (!m || m.userData.gsMasked || m.isMeshBasicMaterial || m.isShaderMaterial || m.isLineBasicMaterial) return m;
  m.userData.gsMasked = true; const prev = m.onBeforeCompile; const prevKey = m.customProgramCacheKey;
  m.onBeforeCompile = (sh, r) => {
    if (prev) prev(sh, r);
    sh.uniforms.uDirSide = LIGHT_MASK.uDirSide; sh.uniforms.uHemiSide = LIGHT_MASK.uHemiSide;
    sh.vertexShader = "varying vec3 vGsLW;\n" + sh.vertexShader.replace("#include <project_vertex>", "#include <project_vertex>\nvGsLW = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    sh.fragmentShader = MASK_HEAD + sh.fragmentShader.replace("#include <lights_fragment_begin>", THREE_LIGHTS_BEGIN
      .replace("getDirectionalLightInfo( directionalLight, directLight );", "getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= gsSideW( uDirSide[ i ] );")
      .replace("irradiance += getHemisphereLightIrradiance( hemisphereLights[ i ], geometryNormal );", "irradiance += gsSideW( uHemiSide[ i ] ) * getHemisphereLightIrradiance( hemisphereLights[ i ], geometryNormal );"));
  };
  m.customProgramCacheKey = () => "gsmask|" + (prevKey && prevKey !== Object.getPrototypeOf(m).customProgramCacheKey ? prevKey.call(m) : "");
  m.needsUpdate = true; return m;
}
let THREE_LIGHTS_BEGIN = "#include <lights_fragment_begin>";
export function initLightMask(THREE) { if (THREE.ShaderChunk && THREE.ShaderChunk.lights_fragment_begin) THREE_LIGHTS_BEGIN = THREE.ShaderChunk.lights_fragment_begin; }
/** Fill the side arrays in three.js's order (WebGLLights sorts shadow casters first, stable, else traversal order). */
export function updateLightMask(scene) {
  const dir = [], hemi = [];
  scene.traverseVisible((o) => { if (o.isDirectionalLight) dir.push(o); else if (o.isHemisphereLight) hemi.push(o); });
  dir.sort((a, b) => (b.castShadow ? 2 : 0) - (a.castShadow ? 2 : 0));
  const side = (o) => (o.userData.side === "left" ? -1 : o.userData.side === "right" ? 1 : 0);
  LIGHT_MASK.uDirSide.value.fill(0); LIGHT_MASK.uHemiSide.value.fill(0);
  dir.slice(0, 8).forEach((o, i) => { LIGHT_MASK.uDirSide.value[i] = side(o); });
  hemi.slice(0, 8).forEach((o, i) => { LIGHT_MASK.uHemiSide.value[i] = side(o); });
}
/** Moon shadow pass, per half: casters write depth only from their part on the light's own side of X = 0,
 *  so Earth-side (any non-Moon-side) geometry never shadows the Moon, and the table casts only from its Moon half. */
let SHADOW_DEPTH = null;
function shadowDepth(THREE) {
  if (SHADOW_DEPTH) return SHADOW_DEPTH;
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); m.userData.uSide = { value: 0 };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uShadowSide = m.userData.uSide;
    sh.vertexShader = "varying float vGsSX;\n" + sh.vertexShader.replace("#include <project_vertex>", "#include <project_vertex>\nvGsSX = (modelMatrix * vec4(transformed, 1.0)).x;");
    sh.fragmentShader = "uniform float uShadowSide; varying float vGsSX;\n" + sh.fragmentShader.replace("void main() {", "void main() {\n if (uShadowSide * vGsSX < 0.0) discard;");
  };
  m.customProgramCacheKey = () => "gs-shadow-side";
  SHADOW_DEPTH = m; return m;
}
function sideShadowCaster(THREE, o) {
  if (o.userData.gsSideShadow) return; o.userData.gsSideShadow = true;
  const dm = shadowDepth(THREE); o.customDepthMaterial = dm;
  o.onBeforeShadow = (r, obj, cam, shadowCam) => { const sd = shadowCam.userData.side; dm.userData.uSide.value = sd === "left" ? -1 : sd === "right" ? 1 : 0; dm.uniformsNeedUpdate = true; };
}
/** Half sky dome from an equirect WebP (three.js default mapping: u 0.25 = -Z, 0.5 = +X, 0.75 = +Z). */
function skyHalfGeometry(THREE, side, r = 2500) {
  const phiStart = side === "left" ? -Math.PI / 2 : Math.PI / 2;
  const geo = new THREE.SphereGeometry(r, 64, 32, phiStart, Math.PI);
  const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, (phiStart + uv.getX(i) * Math.PI) / (2 * Math.PI));
  return geo;
}
/** Paint the lower hemisphere of a textured sky as distant ground fading to haze. No fill means the texture is kept.
 *  A soft band of a few degrees around the horizon mixes the fill into the sky image's own pixels (no hard edge).
 *  Fine value-noise mottling on the view direction keeps the fill from reading as a plastic band. */
function underHorizonSkyMaterial(THREE, tex, fill) {
  const mat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide, fog: false, depthWrite: false, toneMapped: false });
  if (!fill) return mat;
  const uGround = { value: new THREE.Color(fill.ground) }, uHaze = { value: new THREE.Color(fill.haze) };
  const uAmp = { value: fill.amp }, uFreq = { value: fill.freq };
  const prev = mat.onBeforeCompile, prevKey = mat.customProgramCacheKey;
  mat.userData.gsUnderSky = true;
  mat.onBeforeCompile = (sh, r) => {
    if (prev) prev(sh, r);
    sh.uniforms.uUnderGround = uGround; sh.uniforms.uUnderHaze = uHaze; sh.uniforms.uUnderAmp = uAmp; sh.uniforms.uUnderFreq = uFreq;
    if (!sh.vertexShader.includes("vGsWorldPos")) {
      sh.vertexShader = "varying vec3 vGsWorldPos;\n" + sh.vertexShader;
      if (sh.vertexShader.includes("#include <begin_vertex>")) sh.vertexShader = sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n vGsWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;");
      else sh.vertexShader = sh.vertexShader.replace(/gl_Position\s*=\s*[^;]+;/, (stmt) => stmt + "\n vGsWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;");
    }
    if (!sh.fragmentShader.includes("uUnderGround")) {
      const body = "vec3 gsView = normalize(vGsWorldPos - cameraPosition); float fade = smoothstep(-0.18, -0.02, gsView.y); float fillAmt = 1.0 - smoothstep(-0.14, 0.035, gsView.y); vec3 fillCol = mix(uUnderGround, uUnderHaze, fade); vec3 gsSrgb = pow(max(fillCol, vec3(0.0)), vec3(0.454545)); gsSrgb *= 1.0 + (gsFbm(gsView * uUnderFreq) - 0.5) * 2.0 * uUnderAmp; fillCol = pow(max(gsSrgb, vec3(0.0)), vec3(2.2)); diffuseColor.rgb = mix(diffuseColor.rgb, fillCol, fillAmt);";
      sh.fragmentShader = "uniform vec3 uUnderGround; uniform vec3 uUnderHaze; uniform float uUnderAmp; uniform float uUnderFreq; varying vec3 vGsWorldPos;\n" + UNDER_SKY_NOISE + "\n" + sh.fragmentShader.replace("#include <map_fragment>", "#include <map_fragment>\n " + body);
    }
  };
  mat.customProgramCacheKey = () => "gsunder3|" + (prevKey && prevKey !== Object.getPrototypeOf(mat).customProgramCacheKey ? prevKey.call(mat) : "");
  return mat;
}
/** Jupiter's living sky: one half sphere, one ShaderMaterial, one pass over far, mid, near and the flow map (gs-anim.js).
 *  Below-horizon clouds stay as they are; no under-sky fill and no under-sky discard. */
function jupiterSkyHalf(THREE, side, layers) {
  const mat = createJupiterSkyMaterial(THREE, layers, { uT: ANIM_UNIFORMS.uSkyT });
  const m = new THREE.Mesh(skyHalfGeometry(THREE, side), mat);
  m.onBeforeRender = () => { mat.uniforms.uOpacity.value = mat.opacity; };   // the cross-fade drives opacity; ShaderMaterial does not read it itself
  m.scale.z = -1; m.renderOrder = -10; m.frustumCulled = false; m.name = "jupiter_sky"; return m;
}
function skyHalf(THREE, side, tex, world, r = 2500) {
  const geo = skyHalfGeometry(THREE, side, r);
  tex.wrapS = THREE.RepeatWrapping; tex.mapping = THREE.UVMapping;
  const mat = underHorizonSkyMaterial(THREE, tex, UNDER_SKY[world]);
  const m = new THREE.Mesh(geo, mat);
  m.scale.z = -1; m.renderOrder = -10; m.frustumCulled = false; m.name = "sky"; return m;
}

/** Tight Moon ortho frustum: this half of the table plus the ground reach of its (and the legs') shadows
 *  along the sun direction. Does not cover the whole play half, so 2048 PCF texels stay small at the table. */
export function fitMoonShadowCamera(THREE, light, side, sun) {
  const s = side === "left" ? -1 : 1;
  const target = new THREE.Vector3(s * (ROOM.tableW / 4), ROOM.tableTop / 2, 0);
  light.target.position.copy(target);
  light.position.copy(target).add(new THREE.Vector3(sun[0] * 25, sun[1] * 25, sun[2] * 25));
  light.target.updateMatrixWorld(true); light.updateMatrixWorld(true);
  const xs = s < 0 ? [-ROOM.tableW / 2, 0] : [0, ROOM.tableW / 2];
  const zs = [ROOM.tableFarZ, ROOM.tableNearZ];
  const ys = [0, ROOM.tableTop, 1.2];
  const pts = [];
  for (const x of xs) for (const z of zs) for (const y of ys) {
    pts.push(new THREE.Vector3(x, y, z));
    if (sun[1] > 0.05 && y > 1e-4) pts.push(new THREE.Vector3(x - sun[0] * (y / sun[1]), 0, z - sun[2] * (y / sun[1])));
  }
  const dummy = new THREE.PerspectiveCamera(); dummy.position.copy(light.position); dummy.up.set(0, 1, 0); dummy.lookAt(target); dummy.updateMatrixWorld(true);
  const view = new THREE.Matrix4().copy(dummy.matrixWorld).invert();
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
  const v = new THREE.Vector3();
  for (const p of pts) {
    v.copy(p).applyMatrix4(view);
    if (v.x < minX) minX = v.x; if (v.x > maxX) maxX = v.x;
    if (v.y < minY) minY = v.y; if (v.y > maxY) maxY = v.y;
    if (v.z < minZ) minZ = v.z; if (v.z > maxZ) maxZ = v.z;
  }
  const pad = 0.25;
  const cam = light.shadow.camera;
  cam.left = minX - pad; cam.right = maxX + pad; cam.top = maxY + pad; cam.bottom = minY - pad;
  // Camera looks down -Z; world points in front have negative view Z. near/far are positive distances.
  cam.near = Math.max(0.5, -maxZ - pad); cam.far = Math.max(cam.near + 1, -minZ + pad);
  cam.updateProjectionMatrix();
}

/** Key + fill for a world, the key aimed along Angelo's sun direction. The Moon and ISS keys each cast one 2048 PCF-soft map per half. */
export function fitIssShadowCamera(THREE, light, side, sun) {
  const s = side === "left" ? -1 : 1, box = ISS_SHADOW;
  const xmin = s < 0 ? box.min[0] : 0, xmax = s < 0 ? 0 : box.max[0];
  const target = new THREE.Vector3((xmin + xmax) / 2, (box.min[1] + box.max[1]) / 2, (box.min[2] + box.max[2]) / 2);
  light.target.position.copy(target);
  light.position.copy(target).add(new THREE.Vector3(sun[0] * 25, sun[1] * 25, sun[2] * 25));
  light.target.updateMatrixWorld(true); light.updateMatrixWorld(true);
  const pts = [];
  for (const x of [xmin, xmax]) for (const y of [box.min[1], box.max[1]]) for (const z of [box.min[2], box.max[2]]) pts.push(new THREE.Vector3(x, y, z));
  const dummy = new THREE.PerspectiveCamera(); dummy.position.copy(light.position); dummy.up.set(0, 1, 0); dummy.lookAt(target); dummy.updateMatrixWorld(true);
  const view = new THREE.Matrix4().copy(dummy.matrixWorld).invert();
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
  const v = new THREE.Vector3();
  for (const p of pts) {
    v.copy(p).applyMatrix4(view);
    if (v.x < minX) minX = v.x; if (v.x > maxX) maxX = v.x;
    if (v.y < minY) minY = v.y; if (v.y > maxY) maxY = v.y;
    if (v.z < minZ) minZ = v.z; if (v.z > maxZ) maxZ = v.z;
  }
  const pad = 0.05;
  const cam = light.shadow.camera;
  cam.left = minX - pad; cam.right = maxX + pad; cam.top = maxY + pad; cam.bottom = minY - pad;
  cam.near = Math.max(0.5, -maxZ - pad); cam.far = Math.max(cam.near + 1, -minZ + pad);
  cam.updateProjectionMatrix();
}
function addWorldLights(THREE, g, side, world) {
  const L = WORLD_LIGHT[world], s = side === "left" ? -1 : 1, d = SUN_DIR[world];
  const key = new THREE.DirectionalLight(L.sun, L.sunI); key.position.set(d[0] * 25, d[1] * 25, d[2] * 25); key.userData.baseIntensity = L.sunI; key.userData.side = side; g.add(key);
  key.target.position.set(s * 0.7, 0.9, 0); key.position.add(key.target.position); g.add(key.target);
  if (L.hard) {
    key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02; key.shadow.camera.userData.side = side;
    if (world === "iss") fitIssShadowCamera(THREE, key, side, d);
    else fitMoonShadowCamera(THREE, key, side, d);
  }
  const fill = new THREE.HemisphereLight(L.fill, new THREE.Color(L.fill).multiplyScalar(0.4), L.fillI); fill.userData.baseIntensity = L.fillI; fill.userData.side = side; g.add(fill);
  if (world === "iss") {
    const e = ISS_EARTHSHINE;
    const shine = new THREE.DirectionalLight(e.color, e.intensity);
    shine.position.set(e.dir[0] * 25, e.dir[1] * 25, e.dir[2] * 25);
    shine.userData.baseIntensity = e.intensity; shine.userData.side = side;
    shine.target.position.set(s * 0.7, 0.9, 0); shine.position.add(shine.target.position);
    g.add(shine); g.add(shine.target);
  }
}
export const BORDER_STYLES = Object.freeze(["aurora", "lattice", "frost"]);
const DEPTH = ROOM.depthFront + ROOM.depthBack, ZMID = (ROOM.depthBack - ROOM.depthFront) / 2;
// Switchers sit on the near edge, inset so the left Earth name and ring stay on a 1280 px desktop frame.
const SW = { spacing: 0.084, size: 0.072, y: ROOM.tableTop + 0.06, z: 0.38, x0: 0.52, tilt: -0.55 };
// both clusters read Earth to ISS from left to right, so the order never flips at the border
export const switcherIconPos = (side, i) => [side === "left" ? -(SW.x0 + (4 - i) * SW.spacing) : SW.x0 + i * SW.spacing, SW.y, SW.z];
export const RESET_POS = Object.freeze([0, ROOM.tableTop + 0.012, 0.28]);

const RIBBON_VS = `
attribute vec3 nextPos; attribute float side; attribute float birth; attribute float seg;
uniform float uNow; uniform float uLife; uniform float uWidth;
varying float vA; varying float vSeg; varying float vSide;
void main() {
  vec3 dir = nextPos - position; float l = length(dir); dir = l > 1e-6 ? dir / l : vec3(0.0, 1.0, 0.0);
  vec3 toCam = normalize(cameraPosition - position);
  vec3 off = cross(dir, toCam); float ol = length(off); off = ol > 1e-6 ? off / ol : vec3(1.0, 0.0, 0.0);
  vec3 p = position + off * side * uWidth * 0.5;
  vA = clamp(1.0 - (uNow - birth) / uLife, 0.0, 1.0); vSeg = seg; vSide = side;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
const RIBBON_FS = `
uniform vec3 uTint; uniform vec3 uTint2; uniform float uEdge; varying float vA; varying float vSeg; varying float vSide;
void main() {
  if (vA <= 0.0) discard;
  vec3 c = mod(vSeg, 2.0) < 0.5 ? uTint : uTint2;
  float edge = smoothstep(0.0, uEdge, 1.0 - abs(vSide));
  vec3 rgb = mix(c * 0.15, c, edge);
  gl_FragColor = vec4(rgb, vA * mix(0.85, 1.0, edge));
}`;

class RibbonMesh {
  constructor(THREE, kind) {
    const N = RIBBON.maxPoints, V = N * 2; this.n = 0; this.THREE = THREE;
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(V * 3); this.next = new Float32Array(V * 3); this.side = new Float32Array(V); this.birth = new Float32Array(V); this.seg = new Float32Array(V);
    for (let i = 0; i < V; i++) this.side[i] = i % 2 ? -1 : 1;
    g.setAttribute("position", new THREE.BufferAttribute(this.pos, 3)); g.setAttribute("nextPos", new THREE.BufferAttribute(this.next, 3));
    g.setAttribute("side", new THREE.BufferAttribute(this.side, 1)); g.setAttribute("birth", new THREE.BufferAttribute(this.birth, 1)); g.setAttribute("seg", new THREE.BufferAttribute(this.seg, 1));
    const idx = new Uint16Array((N - 1) * 6); for (let i = 0; i < N - 1; i++) { const a = i * 2; idx.set([a, a + 1, a + 2, a + 1, a + 3, a + 2], i * 6); }
    g.setIndex(new THREE.BufferAttribute(idx, 1)); g.setDrawRange(0, 0);
    const st = RIBBON_STYLE[kind] || RIBBON_STYLE.rock; const t = new THREE.Color(st.tint); const t2 = st.tint2 ? new THREE.Color(st.tint2) : t.clone().lerp(new THREE.Color(0xffffff), 0.45);
    this.mat = new THREE.ShaderMaterial({ vertexShader: RIBBON_VS, fragmentShader: RIBBON_FS, transparent: true, depthWrite: false, blending: THREE.NormalBlending, side: THREE.DoubleSide,
      uniforms: { uNow: { value: 0 }, uLife: { value: RIBBON.life }, uWidth: { value: st.w }, uTint: { value: t }, uTint2: { value: t2 }, uEdge: { value: 0.35 } } });
    this.w = st.w; this.matAdd = this.mat.clone(); this.matAdd.blending = THREE.AdditiveBlending; this.matAdd.uniforms.uEdge.value = 1.0;
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 20; this.geo = g; this.first = null;
  }
  /** Sync with a sim ribbon (append-only; a pruned or compacted ribbon is rebuilt). */
  sync(r) {
    const pts = r.pts; const first = pts.length ? pts[0].t : null;
    if (first !== this.first) { this.n = 0; this.first = first; }
    if (pts.length === this.n) return;
    const from = Math.max(0, this.n - 1);
    for (let i = from; i < pts.length; i++) {
      const p = pts[i].p, q = i + 1 < pts.length ? pts[i + 1].p : (i > 0 ? [2 * p[0] - pts[i - 1].p[0], 2 * p[1] - pts[i - 1].p[1], 2 * p[2] - pts[i - 1].p[2]] : [p[0], p[1] + 1e-3, p[2]]);
      for (let k = 0; k < 2; k++) { const v = i * 2 + k; this.pos.set(p, v * 3); this.next.set(q, v * 3); this.birth[v] = pts[i].t; this.seg[v] = pts[i].seg; }
    }
    this.n = pts.length; const g = this.geo;
    for (const a of ["position", "nextPos", "birth", "seg"]) g.attributes[a].needsUpdate = true;
    g.setDrawRange(0, Math.max(0, (this.n - 1) * 6));
  }
  dispose() { this.geo.dispose(); this.mat.dispose(); }
}

// ---------------- icon art (canvas) ----------------
function canvas2d(w, h) { const c = document.createElement("canvas"); c.width = w; c.height = h; return [c, c.getContext("2d")]; }
function squircle(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r); g.lineTo(x + w, y + h - r); g.quadraticCurveTo(x + w, y + h, x + w - r, y + h); g.lineTo(x + r, y + h); g.quadraticCurveTo(x, y + h, x, y + h - r); g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y); g.closePath(); }
/** World glyph: shape plus pattern, never color alone (spec 3.2). Shared with the flat icon bar. */
export function drawWorldGlyph(g, world, cx, cy, R) {
  g.save(); g.lineWidth = Math.max(2, R * 0.06);
  if (world === "iss") {
    g.fillStyle = "#E7ECF7"; g.strokeStyle = "#E7ECF7";
    g.fillRect(cx - R * 1.0, cy - R * 0.07, R * 2.0, R * 0.14);
    for (const sx of [-1, 1]) for (const dx of [0.45, 0.8]) { g.fillStyle = "#7FA6E8"; g.fillRect(cx + sx * R * dx - R * 0.13, cy - R * 0.62, R * 0.26, R * 0.5); g.fillRect(cx + sx * R * dx - R * 0.13, cy + R * 0.12, R * 0.26, R * 0.5); }
    g.fillStyle = "#E7ECF7"; g.fillRect(cx - R * 0.16, cy - R * 0.3, R * 0.32, R * 0.6);
    g.restore(); return;
  }
  const base = { earth: "#3E7FD6", moon: "#9A9A9E", mars: "#C1532F", jupiter: "#D8B48A" }[world];
  g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.fillStyle = base; g.fill(); g.save(); g.clip();
  if (world === "earth") { g.fillStyle = "#6DBA6A"; for (const [x, y, r] of [[-0.35, -0.2, 0.36], [0.3, 0.25, 0.3], [0.25, -0.45, 0.18]]) { g.beginPath(); g.ellipse(cx + x * R, cy + y * R, r * R, r * R * 0.7, 0.4, 0, Math.PI * 2); g.fill(); } g.fillStyle = "rgba(255,255,255,0.75)"; g.fillRect(cx - R, cy - R, R * 2, R * 0.18); }
  if (world === "moon") { g.strokeStyle = "#6E6E73"; g.fillStyle = "#86868B"; for (const [x, y, r] of [[-0.3, -0.25, 0.22], [0.32, 0.1, 0.17], [-0.05, 0.42, 0.14], [0.2, -0.5, 0.1]]) { g.beginPath(); g.arc(cx + x * R, cy + y * R, r * R, 0, Math.PI * 2); g.fill(); g.stroke(); } }
  if (world === "mars") { g.fillStyle = "#F3EDE6"; g.beginPath(); g.ellipse(cx, cy - R * 0.92, R * 0.45, R * 0.2, 0, 0, Math.PI * 2); g.fill(); g.fillStyle = "#8F3A20"; g.beginPath(); g.ellipse(cx + R * 0.1, cy + R * 0.1, R * 0.5, R * 0.12, -0.2, 0, Math.PI * 2); g.fill(); }
  if (world === "jupiter") { for (const [y, h, c] of [[-0.6, 0.16, "#A8764E"], [-0.22, 0.2, "#B9875C"], [0.18, 0.18, "#A26B44"], [0.55, 0.14, "#B9875C"]]) { g.fillStyle = c; g.fillRect(cx - R, cy + y * R, R * 2, h * R); } g.fillStyle = "#C24A33"; g.beginPath(); g.ellipse(cx + R * 0.35, cy + R * 0.36, R * 0.2, R * 0.11, 0, 0, Math.PI * 2); g.fill(); }
  g.restore(); g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.strokeStyle = "rgba(255,255,255,0.55)"; g.stroke(); g.restore();
}
/** World name in Inter, drawn on its own plate so the glyph SVG stays monochrome and nameless. */
function nameTexture(THREE, name, locked) {
  const [c, g] = canvas2d(320, 96);
  g.fillStyle = locked ? "#7f86a3" : "#F2F4FF"; g.textAlign = "center"; g.textBaseline = "middle";
  g.font = "600 56px Inter, system-ui, sans-serif"; g.fillText(name, 160, 50, 304);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
/** Reset glyph: a tray with a return arrow, no word mark (spec 3.4). Shared with the flat bar as a fallback. */
export function drawResetGlyph(g, cx, cy, R) {
  g.save(); g.strokeStyle = "#F2F4FF"; g.lineWidth = R * 0.14; g.lineCap = "round"; g.lineJoin = "round";
  g.beginPath(); g.moveTo(cx - R * 0.8, cy + R * 0.25); g.lineTo(cx - R * 0.65, cy + R * 0.7); g.lineTo(cx + R * 0.65, cy + R * 0.7); g.lineTo(cx + R * 0.8, cy + R * 0.25); g.stroke();
  g.beginPath(); g.arc(cx, cy - R * 0.1, R * 0.45, Math.PI * 1.05, Math.PI * 2.1); g.stroke();
  g.beginPath(); g.moveTo(cx - R * 0.62, cy - R * 0.38); g.lineTo(cx - R * 0.45, cy - R * 0.02); g.lineTo(cx - R * 0.12, cy - R * 0.22); g.stroke();
  g.restore();
}

// ---------------- scenery ----------------
const basic = (THREE, color, o = {}) => new THREE.MeshBasicMaterial({ color, ...o });
const lam = (THREE, color, o = {}) => new THREE.MeshLambertMaterial({ color, ...o });
function halfDome(THREE, side, top, horizon, r = 60) {
  const geo = new THREE.SphereGeometry(r, 32, 16, side === "left" ? -Math.PI / 2 : Math.PI / 2, Math.PI, 0, Math.PI * 0.62);
  const col = []; const a = new THREE.Color(top), b = new THREE.Color(horizon); const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) { const k = Math.max(0, Math.min(1, p.getY(i) / r)); const c = b.clone().lerp(a, Math.pow(k, 0.6)); col.push(c.r, c.g, c.b); }
  geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  const m = new THREE.Mesh(geo, basic(THREE, 0xffffff, { vertexColors: true, side: THREE.BackSide, fog: false })); m.position.z = ZMID; return m;
}
function ground(THREE, side, color, patch) {
  const g = new THREE.Group(); const s = side === "left" ? -1 : 1;
  const big = new THREE.Mesh(new THREE.PlaneGeometry(60, 120), lam(THREE, color)); big.rotation.x = -Math.PI / 2; big.position.set(s * 30, 0, ZMID); g.add(big);
  if (patch != null) { const p = new THREE.Mesh(new THREE.PlaneGeometry(ROOM.halfWidth, DEPTH), lam(THREE, patch)); p.rotation.x = -Math.PI / 2; p.position.set(s * ROOM.halfWidth / 2, 0.002, ZMID); g.add(p); }
  return g;
}
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
function bandsTexture(THREE) {
  const [c, g] = canvas2d(64, 512); const r = rng(7); const cols = ["#E8D2AE", "#C89A6A", "#B57E52", "#EADBC2", "#A86C45", "#D9B88E"];
  for (let y = 0; y < 512;) { const h = 12 + r() * 40; g.fillStyle = cols[Math.floor(r() * cols.length)]; g.fillRect(0, y, 64, h); y += h; }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
let EARTH_TEX = null;
/** Earth day map (Solar System Scope, CC BY 4.0, via Angelo's space-assets), shared by the Moon sky and the ISS window. */
function earthTexture(THREE) {
  if (!EARTH_TEX) { EARTH_TEX = new THREE.TextureLoader().load(new URL("./art/earth_1k.webp", import.meta.url).href); EARTH_TEX.colorSpace = THREE.SRGBColorSpace; EARTH_TEX.anisotropy = 4; }
  return EARTH_TEX;
}
/** One Earth in the lunar sky: fixed at MOON_EARTH.dir, 1.9 deg across, lit only by the Moon sun (phase is not washed out by the fill or the other half). Never moves. */
export function makeMoonEarth(THREE, dist = 400) {
  const dir = new THREE.Vector3(...MOON_EARTH.dir).normalize();
  const r = dist * Math.tan((MOON_EARTH.diamDeg / 2) * Math.PI / 180);
  const mat = new THREE.ShaderMaterial({
    uniforms: { map: { value: earthTexture(THREE) }, uSun: { value: new THREE.Vector3(...SUN_DIR.moon).normalize() }, uOpacity: { value: 1 } },
    vertexShader: "varying vec3 vN; varying vec2 vUv; void main() { vUv = uv; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: "uniform sampler2D map; uniform vec3 uSun; uniform float uOpacity; varying vec3 vN; varying vec2 vUv; void main() { vec3 albedo = texture2D(map, vUv).rgb; float mu = dot(normalize(vN), uSun); float day = smoothstep(-0.04, 0.12, mu); vec3 col = mix(albedo * 0.03, albedo * (0.2 + 0.8 * max(mu, 0.0)), day); gl_FragColor = vec4(col, uOpacity); gl_FragColor = linearToOutputTexel(gl_FragColor); }",
    fog: false, toneMapped: false, transparent: true, depthWrite: false,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 48, 24), mat);
  m.position.copy(dir.multiplyScalar(dist)); m.name = "moon_earth"; m.frustumCulled = false; m.renderOrder = -9; m.matrixAutoUpdate = true;
  return m;
}
/** The ISS port: Earth's day side scrolling slowly past, with a dark band of space above a soft limb. */
function windowView(THREE) {
  const [c, g] = canvas2d(512, 512); const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const src = earthTexture(THREE); const draw = (off) => {
    g.fillStyle = "#02030a"; g.fillRect(0, 0, 512, 512);
    const im = src.image; if (im && im.width) {
      g.save(); g.beginPath(); g.ellipse(256, 900, 760, 640, 0, 0, Math.PI * 2); g.clip();
      const sw = im.width * 0.22, sx = ((off % 1) + 1) % 1 * (im.width - sw);
      g.drawImage(im, sx, im.height * 0.3, sw, im.height * 0.3, -40, 200, 592, 330); g.restore();
      const glow = g.createLinearGradient(0, 250, 0, 300); glow.addColorStop(0, "rgba(120,170,255,0)"); glow.addColorStop(0.5, "rgba(140,190,255,0.55)"); glow.addColorStop(1, "rgba(120,170,255,0)");
      g.fillStyle = glow; g.fillRect(0, 240, 512, 70);
    }
    tex.needsUpdate = true;
  };
  tex.userData.draw = draw; tex.userData.off = 0; draw(0);
  return new THREE.MeshBasicMaterial({ map: tex, fog: false });
}
function buildWorld(THREE, side, world) {
  const g = new THREE.Group(); g.name = side + ":" + world; const s = side === "left" ? -1 : 1;
  const L = WORLD_LIGHT[world];
  if (world === "earth") { g.add(halfDome(THREE, side, L.sky, L.horizon)); g.add(ground(THREE, side, 0x6f9150, 0xb9b1a3)); }
  if (world === "moon") {
    // Vacuum: black sky, hard sunlight, no daylight stars. Fill is only dim earthshine.
    g.add(halfDome(THREE, side, 0x000000, 0x000000)); g.add(ground(THREE, side, 0x7d7d7b, 0x8c8c89));
    // Earth in the Moon sky is a single fixed sphere on the view (makeMoonEarth), not a per-half fallback copy.
    for (const [x, y, rr] of [[1.6, -1.2, 0.22], [2.4, -3.0, 0.3], [0.9, -4.6, 0.26]]) { const c = new THREE.Mesh(new THREE.CircleGeometry(rr, 20), lam(THREE, 0x6c6c6a)); c.rotation.x = -Math.PI / 2; c.position.set(s * x, 0.004, y); g.add(c); }
  }
  if (world === "mars") { g.add(halfDome(THREE, side, L.sky, L.horizon)); g.add(ground(THREE, side, 0x9c4b2b, 0xab5a36)); }
  if (world === "jupiter") {
    const tex = bandsTexture(THREE); g.add(halfDome(THREE, side, WORLD_LIGHT.jupiter.sky, WORLD_LIGHT.jupiter.horizon));
    const deck = new THREE.Mesh(new THREE.BoxGeometry(ROOM.halfWidth, 0.12, DEPTH), lam(THREE, 0x4b5160)); deck.position.set(s * ROOM.halfWidth / 2, -0.06, ZMID); g.add(deck);
    const rail = lam(THREE, 0x9aa3b8);
    for (let z = -ROOM.depthFront; z <= ROOM.depthBack + 1e-6; z += 0.85) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.0, 0.04), rail); p.position.set(s * (ROOM.halfWidth - 0.02), 0.5, z); g.add(p); }
    const top = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, DEPTH), rail); top.position.set(s * (ROOM.halfWidth - 0.02), 1.0, ZMID); g.add(top);
    const front = new THREE.Mesh(new THREE.BoxGeometry(ROOM.halfWidth, 0.05, 0.05), rail); front.position.set(s * ROOM.halfWidth / 2, 1.0, -ROOM.depthFront); g.add(front);
    const clouds = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), basic(THREE, 0xffffff, { map: tex.clone(), fog: false })); clouds.material.map.repeat.set(1, 3); clouds.rotation.x = -Math.PI / 2; clouds.position.set(s * 100, -18, ZMID); g.add(clouds); g.userData.clouds = clouds;
  }
  if (world === "iss") {
    const wall = lam(THREE, 0xd7dbe2), trim = lam(THREE, 0xb7bdc9), H = ROOM.issCeiling;
    const plane = (w, h, m, pos, rot) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); p.position.set(...pos); p.rotation.set(...rot); g.add(p); return p; };
    plane(ROOM.halfWidth, DEPTH, lam(THREE, 0xc4c9d3), [s * ROOM.halfWidth / 2, 0.001, ZMID], [-Math.PI / 2, 0, 0]);
    plane(ROOM.halfWidth, DEPTH, wall, [s * ROOM.halfWidth / 2, H, ZMID], [Math.PI / 2, 0, 0]);
    plane(DEPTH, H, wall, [s * ROOM.halfWidth, H / 2, ZMID], [0, -s * Math.PI / 2, 0]);
    plane(ROOM.halfWidth, H, trim, [s * ROOM.halfWidth / 2, H / 2, -ROOM.depthFront], [0, 0, 0]);
    plane(ROOM.halfWidth, H, trim, [s * ROOM.halfWidth / 2, H / 2, ROOM.depthBack], [0, Math.PI, 0]);
    const rail = lam(THREE, 0xd9b64a);
    for (const y of [0.9, 1.9]) { const r = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, DEPTH - 0.4), rail); r.position.set(s * (ROOM.halfWidth - 0.08), y, ZMID); g.add(r); }
    const hatch = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.06, 8, 32), lam(THREE, 0x8d95a6)); hatch.position.set(s * ROOM.halfWidth / 2, 1.2, -ROOM.depthFront + 0.02); g.add(hatch);
    const win = new THREE.Mesh(new THREE.CircleGeometry(0.42, 32), windowView(THREE)); win.position.set(s * (ROOM.halfWidth - 0.01), 1.45, -2.2); win.rotation.y = -s * Math.PI / 2; g.add(win);
    // Earth below the window: a big textured sphere whose limb fills the lower half of the port, turning slowly
    g.userData.winTex = win.material.map;
    const frame = new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.04, 8, 32), trim); frame.position.copy(win.position); frame.rotation.y = win.rotation.y; g.add(frame);
    const dark = new THREE.Mesh(new THREE.SphereGeometry(3, 16, 8), basic(THREE, 0x02030a, { side: THREE.BackSide })); dark.position.set(s * (ROOM.halfWidth + 3.05), 1.45, -2.2); g.add(dark);
  }
  // key + fill, tinted per world; they fade with the scenery so two halves can differ
  if (L) {
    const key = new THREE.DirectionalLight(L.sun, L.sunI); key.position.set(s * (L.hard ? 8 : 4), L.hard ? 14 : 8, 3); key.userData.baseIntensity = L.sunI; key.userData.side = side; g.add(key);
    if (L.hard) {
      // one 2048 PCF-soft map per Moon half; frustum is the table plus the long 14-degree leg shadows
      key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02; key.shadow.camera.userData.side = side;
      g.add(key.target); fitMoonShadowCamera(THREE, key, side, SUN_DIR.moon);
    }
    const fill = new THREE.HemisphereLight(L.fill, L.hard ? 0x05060a : L.fill, L.fillI); fill.userData.baseIntensity = L.fillI; fill.userData.side = side; g.add(fill);
    g.userData.lights = [key, fill];
  }
  return g;
}
function setOpacity(group, a) {
  group.visible = a > 0.001;
  group.traverse((o) => {
    if (o.isLight && o.userData.baseIntensity != null) { o.intensity = o.userData.baseIntensity * a; if (o.shadow && o.userData.casts == null) o.userData.casts = o.castShadow; if (o.userData.casts) o.castShadow = a > 0.5; return; }
    const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
    for (const m of ms) { if (m.userData.baseOpacity == null) { m.userData.baseOpacity = m.opacity; m.userData.baseTransparent = m.transparent; } m.transparent = a < 0.999 || m.userData.baseOpacity < 1 || m.userData.baseTransparent; m.opacity = m.userData.baseOpacity * a; }
  });
}

/** Border styles (Dimitry is still picking). Aurora is the default; lattice and frost stay swappable. No flicker. */
export const BORDER_UNIFORMS = { uTime: { value: 0 } };
// vM is 0..1 on the sheet; vWorld is metres (y up, z along the seam). The sheet covers the whole X = 0 plane from the floor to past the sky.
const VEIL_VS = `varying vec2 vM; varying vec3 vWorld; void main() { vM = uv; vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const VEIL_FS = `
uniform float uTime; uniform vec2 uSize; uniform vec3 uColA; uniform vec3 uColB; uniform float uStyle;
varying vec2 vM; varying vec3 vWorld;
float h(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
void main() {
  vec2 m = vM * uSize; float y = vWorld.y;
  float dEnd = min(m.x, uSize.x - m.x), dTop = uSize.y - m.y;
  // body: about 25 percent at the floor, 10 percent by head height (1.7 m), easing on up to the top
  float body = mix(0.25, 0.10, smoothstep(0.0, 1.7, y)) * smoothstep(0.0, 0.35, dEnd);
  // world-Z, not UV*size: the sheet is 6000 m wide, so m.x is ~3000 at the origin and a sin-hash aliases into streaks
  float dist = length(vec2(vWorld.z, y));
  float glowFade = 1.0 - smoothstep(8.0, 50.0, dist);
  // slow aurora drift (one cheap noise, a minute-scale time uniform, no flicker); even film past the room
  float t = uTime * 0.03;
  float curNear = n(vec2(vWorld.z * 0.9 + t, y * 0.25 - t * 0.5)) * 0.6 + n(vec2(vWorld.z * 2.3 - t * 1.3, y * 0.6)) * 0.4;
  float cur = mix(0.75, curNear, glowFade);
  if (uStyle > 1.5) cur = 0.75;                                            // frost: even
  if (uStyle > 0.5 && uStyle < 1.5) {
    float grid = 0.6 + 0.4 * step(0.94, fract(vWorld.z * 4.0 + 0.5)) + 0.4 * step(0.94, fract(y * 4.0));
    cur = mix(0.75, grid, glowFade);                                       // lattice: fine near the room, soft far away
  }
  body *= 0.7 + 0.6 * cur;
  // soft 2 to 3 cm glow on the silhouette: both ends and the top (now at the far sky rim; faded with distance)
  float edge = exp(-min(dEnd, dTop) / 0.025) * 0.55;
  // floor seam: a soft bright foot where the sheet meets the ground
  float foot = exp(-y / 0.03) * 0.35;
  edge *= glowFade; foot *= glowFade;
  float a = clamp(body + edge + foot, 0.0, 0.85);
  vec3 tint = mix(uColA, uColB, clamp(y / max(uSize.y, 1.0) + 0.3 * (cur - 0.5), 0.0, 1.0));
  // interior is nearly neutral so the far world keeps its true colour (cyan-on-Mars was turning the ground green);
  // the style colour stays on the edge glow and the floor foot (and the floor strip below).
  float glow = clamp((edge + foot) / 0.55, 0.0, 1.0);
  vec3 bodyCol = vec3(dot(tint, vec3(0.2126, 0.7152, 0.0722)));
  vec3 c = mix(bodyCol, tint, glow) + tint * (edge + foot) * 0.6;
  gl_FragColor = vec4(c, a);
}`;
/** Border veil (Dimitry is still picking: aurora default, lattice, frost). A walk-through sheet, not a slab. */
export function makeBorder(THREE, style = "aurora") {
  const g = new THREE.Group(); g.name = "border"; const st = BORDER_STYLES.includes(style) ? style : "aurora"; g.userData.style = st;
  const cols = { aurora: [0x6FF2D6, 0x9C8CFF], lattice: [0xBFE8FF, 0xDFF4FF], frost: [0xE4F0FA, 0xF4F8FF] }[st];
  const R = ANIM.veilRadius, lift = ANIM.veilLift;
  const mat = new THREE.ShaderMaterial({ vertexShader: VEIL_VS, fragmentShader: VEIL_FS, transparent: true, depthWrite: false, depthTest: true, side: THREE.DoubleSide,
    uniforms: { uTime: BORDER_UNIFORMS.uTime, uSize: { value: new THREE.Vector2(2 * R, R) }, uColA: { value: new THREE.Color(cols[0]) }, uColB: { value: new THREE.Color(cols[1]) }, uStyle: { value: BORDER_STYLES.indexOf(st) } } });
  // one quad, sized past the 2500 m sky spheres, lifted off the floor; depth-tested so near scenery draws in front
  // subdivided so a 6 km quad does not streak at a grazing angle; one face per eye so DoubleSide cannot double-blend
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(2 * R, R, 32, 16), mat);
  sheet.name = "veil"; sheet.rotation.y = Math.PI / 2; sheet.position.set(0, R / 2 + lift, 0); sheet.renderOrder = 10; sheet.frustumCulled = false;
  sheet.onBeforeRender = (_r, _s, camera) => {
    mat.side = camera.matrixWorld.elements[12] >= 0 ? THREE.FrontSide : THREE.BackSide;
  };
  g.add(sheet);
  // 30 cm cyan floor strip, as long as the sheet; alpha falls off with distance so the far seam is not a bright line
  const stripMat = new THREE.ShaderMaterial({
    vertexShader: "varying vec2 vM; varying float vZ; void main() { vM = uv; vZ = (modelMatrix * vec4(position, 1.0)).z; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: "varying vec2 vM; varying float vZ; void main() { float across = smoothstep(0.0, 0.5, vM.x) * smoothstep(1.0, 0.5, vM.x); float fade = 1.0 - smoothstep(8.0, 50.0, abs(vZ)); float a = 0.38 * across * fade; if (a < 0.002) discard; gl_FragColor = vec4(0.784, 0.961, 0.941, a); }",
    transparent: true, depthWrite: false, depthTest: true, toneMapped: false, side: THREE.DoubleSide,
  });
  const strip = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 2 * R), stripMat);
  strip.name = "veil_strip"; strip.rotation.x = -Math.PI / 2; strip.position.set(0, 0.006, 0); strip.renderOrder = 9; strip.frustumCulled = false; g.add(strip);
  return g;
}

export class SandboxView {
  constructor(THREE, S, opts = {}) {
    this.THREE = THREE; this.S = S; this.calm = !!opts.calm; this.lowEnd = !!opts.lowEnd; this.windT = 0; this.skyT = 0; this.borderStyle = BORDER_STYLES.includes(opts.border) ? opts.border : "aurora";
    this.root = new THREE.Group(); this.pickables = []; this.ribbons = new Map(); this.meshes = new Map(); this.press = {};
    const R = this.root;
    R.add(new THREE.AmbientLight(0xffffff, 0.08));   // a dim base so a fading half is never pitch black; key and fill live on each world
    // worlds: five sceneries per half, one visible, cross-faded on a switch
    this.worlds = {}; this.fade = {};
    for (const side of SIDES) { this.worlds[side] = {}; for (const w of WORLD_ORDER) { const g = buildWorld(THREE, side, w); clipToHalf(g, side, THREE); setOpacity(g, w === S.worlds[side] ? 1 : 0); R.add(g); this.worlds[side][w] = g; } this.fade[side] = { from: null, to: S.worlds[side], k: 1 }; }
    this.border = makeBorder(THREE, this.borderStyle); R.add(this.border);
    this.moonEarth = makeMoonEarth(THREE); R.add(this.moonEarth);
    this.buildTable(); this.buildSwitchers(); this.buildObjects(); this.buildRigs();
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(() => setTimeout(() => this.upgrade(), 0)); else this.upgrade();
  }
  /** Phone widths: the in-world switchers hide and the flat bar carries them. */
  setSwitchersVisible(on) {
    for (const side of SIDES) for (const ic of this.icons[side]) { ic.holder.visible = on; ic.plate.visible = on; ic.face.visible = on; }
    for (const st of this.stands || []) st.visible = on;
  }
  setBorderStyle(style) {
    if (!BORDER_STYLES.includes(style) || style === this.borderStyle) return;
    this.root.remove(this.border); this.borderStyle = style; this.border = makeBorder(this.THREE, style); this.root.add(this.border);
  }
  buildTable() {
    const T = this.THREE;
    const tray = placeholderTray(T); const info = prepareTray(T, tray); tray.position.set(info.offsetX, 0, 0); this.root.add(tray); this.tray = tray;
    setTraySlots(this.S, info.slots); this.trayInfo = info;
    // Reset: one icon button straddling the border, a tray with a return arrow
    const [c, g] = canvas2d(256, 256); squircle(g, 8, 8, 240, 240, 64); g.fillStyle = "#1F2D5C"; g.fill(); g.lineWidth = 8; g.strokeStyle = "rgba(255,255,255,0.3)"; g.stroke(); drawResetGlyph(g, 128, 128, 80);
    const tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace;
    const btn = new T.Mesh(new T.CylinderGeometry(0.045, 0.048, 0.022, 32), [lam(T, 0x26315e), basic(T, 0xffffff, { map: tex }), lam(T, 0x26315e)]);
    btn.position.set(...RESET_POS); btn.userData.act = "reset"; this.root.add(btn); this.pickables.push(btn); this.resetBtn = btn;
  }
  buildSwitchers() {
    const T = this.THREE; this.icons = { left: [], right: [] };
    for (const side of SIDES) {
      const locked = this.S.lock.has(side);
      const stand = new T.Mesh(new T.BoxGeometry(SW.spacing * 5 + 0.02, 0.012, 0.11), lam(T, 0x222a48)); const mid = switcherIconPos(side, 2);
      stand.position.set(mid[0], ROOM.tableTop + 0.006, mid[2]); this.root.add(stand); (this.stands ||= []).push(stand);
      WORLD_ORDER.forEach((w, i) => {
        const front = lam(T, locked ? 0x1a1f33 : 0x1F2D5C);
        const edge = lam(T, locked ? 0x12162a : 0x2A3566);
        const backMat = lam(T, 0x0a0e1c);
        // Box materials: +x, -x, +y, -y, +z, -z. +z is the icon face; a darker -z and mid-tone rim read as a cheap bevel.
        const plate = new T.Mesh(new T.BoxGeometry(SW.size, SW.size, 0.012), edge);
        const holder = new T.Group(); holder.position.set(...switcherIconPos(side, i)); holder.rotation.x = SW.tilt; holder.add(plate);
        const face = new T.Mesh(new T.PlaneGeometry(SW.size * 0.78, SW.size * 0.78), basic(T, 0xffffff, { side: T.FrontSide })); face.position.z = 0.007; plate.add(face);
        const nameTex = nameTexture(T, WORLD_NAMES[w], locked);
        const label = new T.Mesh(new T.PlaneGeometry(SW.size * 1.28, SW.size * 0.40), basic(T, 0xffffff, { map: nameTex, transparent: true, side: T.FrontSide })); label.position.set(0, -SW.size * 0.72, 0.008); holder.add(label);
        // Ring is a child of the tile, coplanar with the icon, 1.5 mm along the tile normal past the front face. Nothing else positions it.
        const ring = new T.Mesh(new T.TorusGeometry(SW.size * 0.58, 0.004, 6, 32), basic(T, 0xffffff)); ring.position.set(0, 0, 0.0075); plate.add(ring);
        const back = new T.Mesh(new T.PlaneGeometry(SW.size * 0.86, SW.size * 0.86), lam(T, 0x07091a, { side: T.FrontSide }));
        back.rotation.y = Math.PI; back.position.z = -0.0062; plate.add(back);
        plate.userData.act = "world:" + side + ":" + w; plate.userData.locked = locked; face.userData.act = plate.userData.act; face.userData.locked = locked;
        this.pickables.push(plate, face);
        this.root.add(holder); this.icons[side].push({ world: w, holder, plate, ring, face, label, back });
      });
    }
    this.paintSwitcherIcons();
  }
  buildObjects() {
    const T = this.THREE;
    for (const o of this.S.objects) {
      if (o.kind === "labball") continue;
      const root = placeholderThrowable(T, o.kind, undefined, o.id.startsWith("right:") ? "b" : "a"); const info = prepareThrowable(T, root);
      setContactRadius(this.S, o.kind, info.collider.contact);
      root.position.set(...o.p); root.rotation.set(0, seatRotation(o), 0); root.userData.objId = o.id; root.userData.grip = info.grip;
      this.root.add(root); this.meshes.set(o.id, root); this.pickables.push(root);
    }
  }
  buildRigs() {
    const T = this.THREE; this.rigs = {};
    for (const side of SIDES) {
      const rig = placeholderRig(T, 0.10, 0.26);
      const mount = this.trayInfo && this.trayInfo.mounts && this.trayInfo.mounts[side];
      rig.rotation.set(0, 0, 0); if (mount) rig.position.copy(mount); else rig.position.set(side === "left" ? -1.03 : 1.03, ROOM.rigMountY, ROOM.tableFarZ);
      this.root.add(rig); this.mountRig(side, rig);
    }
  }
  mountRig(side, rig) {
    const T = this.THREE; const info = prepareRig(T, rig); if (!info) return false;
    const old = this.rigs[side];
    if (old && old.root !== rig) {
      this.root.remove(old.root);
      for (const nd of [old.info.nodes.ball_a, old.info.nodes.ball_b, old.info.nodes.button, old.info.nodes.base]) { if (nd.parent) nd.parent.remove(nd); const k = this.pickables.indexOf(nd); if (k >= 0) this.pickables.splice(k, 1); }
    }
    // lab balls: v2.3 keeps ball_a cream (#F2E8D0) and ball_b deep navy (#1B2A55) with a band, satin ORM roughness; no page-side tint
    // Identity at the mount empty: do not yaw the rig. Rests come from the ball_*_rest empties' world
    // transforms (children of the rig), not from the mount plus a second copy of the 0.175 / 0.10 offsets.
    rig.rotation.set(0, 0, 0); rig.updateMatrixWorld(true);
    const worldOf = (o) => new T.Vector3().setFromMatrixPosition(o.matrixWorld);
    const dir = info.dir.clone().transformDirection(rig.matrixWorld);
    const R = setRigAnchors(this.S, side, { restA: worldOf(info.nodes.ball_a_rest).toArray(), restB: worldOf(info.nodes.ball_b_rest).toArray(), dir: dir.toArray(), button: worldOf(info.nodes.button).toArray() });
    // the rig's two ball nodes become the visuals for the sim's two lab balls
    for (const [node, o] of [[info.nodes.ball_a, R.a], [info.nodes.ball_b, R.b]]) { this.root.attach(node); node.userData.objId = o.id; this.meshes.set(o.id, node); this.pickables.push(node); }
    info.nodes.button.userData.act = "rig:" + side; info.nodes.base.userData.act = "rigreset:" + side; this.pickables.push(info.nodes.button, info.nodes.base);
    this.rigs[side] = { root: rig, info }; return true;
  }
  /** Swap in Angelo's GLBs when they are committed (gs-assets SHIPPED). Placeholders stay on any failure. */
  async upgrade() {
    const T = this.THREE;
    const trayScene = await loadModel(T, "tray");
    if (trayScene) {
      const tray = trayScene.clone(true); const info = prepareTray(T, tray);
      tray.position.set(info.offsetX, 0, 0); tray.updateMatrixWorld(true);
      const infoW = prepareTray(T, tray);
      this.root.remove(this.tray); this.root.add(tray); this.tray = tray; this.trayInfo = infoW;
      setTraySlots(this.S, infoW.slots);
      for (const o of this.S.objects) if (o.kind !== "labball") { const m = this.meshes.get(o.id); if (m && o.resting) { m.position.set(...o.p); m.rotation.set(0, seatRotation(o), 0); } }
    }
    const rigScene = await loadModel(T, "rig");
    if (rigScene) {
      for (const side of SIDES) {
        const rig = rigScene.clone(true);
        const mount = this.trayInfo && this.trayInfo.mounts && this.trayInfo.mounts[side];
        rig.rotation.set(0, 0, 0); if (mount) rig.position.copy(mount); else rig.position.set(side === "left" ? -1.03 : 1.03, ROOM.rigMountY, ROOM.tableFarZ);
        this.root.add(rig); this.mountRig(side, rig);
      }
    } else if (this.trayInfo && this.trayInfo.mounts) {
      for (const side of SIDES) {
        const r = this.rigs[side], mount = this.trayInfo.mounts[side]; if (!r || !mount) continue;
        r.root.rotation.set(0, 0, 0); r.root.position.copy(mount); r.root.updateMatrixWorld(true);
        const worldOf = (o) => new T.Vector3().setFromMatrixPosition(o.matrixWorld);
        const n = r.info.nodes;
        const Rset = setRigAnchors(this.S, side, { restA: worldOf(n.ball_a_rest).toArray(), restB: worldOf(n.ball_b_rest).toArray(), dir: r.info.dir.clone().transformDirection(r.root.matrixWorld).toArray(), button: worldOf(n.button).toArray() });
        for (const o of [Rset.a, Rset.b]) { const m = this.meshes.get(o.id); if (m && o.resting) m.position.set(...o.p); }
      }
    }
    for (const kind of ["bowling", "rock", "hammer", "feather", "wrench"]) {
      const scene = await loadModel(T, kind); if (!scene) continue;
      let texB = await loadAlbedoB(T, kind);
      if (texB && LIGHTEN_B.includes(kind)) texB = lightVariant(T, texB);
      for (const o of this.S.objects) if (o.kind === kind) {
        const old = this.meshes.get(o.id); const m = scene.clone(true); const info = prepareThrowable(T, m);
        if (o.id.startsWith("right:")) applyAlbedoB(T, m, texB);
        setContactRadius(this.S, kind, info.collider.contact); m.userData.objId = o.id; m.userData.grip = info.grip;
        m.position.set(...o.p); m.rotation.set(0, seatRotation(o), 0);
        this.root.remove(old); this.root.add(m); this.meshes.set(o.id, m); this.pickables.splice(this.pickables.indexOf(old), 1, m);
      }
    }
    this.enableShadows();
    for (const side of SIDES) this.ensureEnv(side, this.S.worlds[side]);
  }
  /** Swap in Angelo's environment for one half: only env_<side>, its own sky half, its own key and fill. */
  async ensureEnv(side, world) {
    const T = this.THREE; this.envState ||= {}; const key = side + ":" + world;
    if (this.envState[key]) return this.envState[key];
    this.envState[key] = (async () => {
      // Jupiter's living sky is four layers in one pass; if any fails to load, or on low-end, it falls back to the single v1.5 sky
      const layers = world === "jupiter" && !this.lowEnd ? await loadJupiterLayers(T) : null;
      const [scene, sky] = await Promise.all([loadEnv(T, world), layers ? null : loadSky(T, world)]);
      if (!scene) return false;
      const root = scene.clone(true); const info = prepareEnv(T, root, side);
      const other = root.getObjectByName(side === "left" ? "env_right" : "env_left"); if (other) other.removeFromParent();
      for (const n of ["play_area", "spawn"]) { const o = root.getObjectByName(n); if (o) o.removeFromParent(); }
      root.traverse((o) => {
        if (!o.isMesh || !o.visible) return;
        o.material = patchEnvMaterial(T, o.material.clone(), world);
        o.receiveShadow = !o.material.isMeshBasicMaterial; o.castShadow = false;
      });
      const g = new T.Group(); g.name = side + ":" + world + ":env"; g.userData.env = true; g.add(root);
      if (layers) g.add(jupiterSkyHalf(T, side, layers));
      else if (sky) { const dome = skyHalf(T, side, side === "right" ? sky.clone() : sky, world); dome.name = world + "_sky"; g.add(dome); if (world === "iss") g.userData.issSky = dome; }
      addWorldLights(T, g, side, world);
      const proc = this.worlds[side][world]; (this.proc ||= { left: {}, right: {} })[side][world] = proc;
      const on = this.S.worlds[side] === world ? (this.fade[side].to === world ? this.fade[side].k : 0) : 0;
      clipToHalf(g, side, T); setOpacity(g, on); this.root.add(g); this.root.remove(proc); this.worlds[side][world] = g;
      this.enableShadows(); return info.hasHalves;
    })();
    return this.envState[key];
  }
  /** Free a world's GPU memory once neither half shows it (two outdoor worlds are about 100 MB of textures). */
  disposeEnv(world) {
    if (SIDES.some((sd) => this.S.worlds[sd] === world || this.fade[sd].from === world)) return;
    const seen = new Set();
    for (const side of SIDES) {
      const g = this.worlds[side][world]; if (!g || !g.userData.env) continue;
      g.traverse((o) => {
        if (o.geometry && !seen.has(o.geometry)) { seen.add(o.geometry); o.geometry.dispose(); }
        const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
        for (const m of ms) { if (m.userData.gsTextures) for (const t of m.userData.gsTextures) if (t && !seen.has(t)) { seen.add(t); t.dispose(); }
          for (const k of ["map", "normalMap", "roughnessMap", "metalnessMap", "aoMap", "emissiveMap", "alphaMap"]) if (m[k] && !seen.has(m[k])) { seen.add(m[k]); m[k].dispose(); } m.dispose(); }
        if (o.isLight && o.shadow && o.shadow.map) o.shadow.map.dispose();
      });
      this.root.remove(g); const proc = this.proc[side][world]; setOpacity(proc, 0); this.root.add(proc); this.worlds[side][world] = proc;
      delete this.envState[side + ":" + world];
    }
    dropEnv(world);
  }
  enableShadows() {
    if (this.tray) this.tray.traverse((o) => { if (o.isMesh && o.visible) { o.receiveShadow = true; o.castShadow = true; } });
    for (const m of this.meshes.values()) m.traverse((o) => { if (o.isMesh && o.visible) o.castShadow = true; });
    for (const side of SIDES) { const r = this.rigs[side]; if (r) r.root.traverse((o) => { if (o.isMesh && o.visible) { o.castShadow = true; o.receiveShadow = true; } }); }
    for (const side of SIDES) { const m = this.worlds[side].moon; m.traverse((o) => { if (o.isMesh && o.geometry && o.geometry.type === "PlaneGeometry") o.receiveShadow = true; }); }
    this.maskAll();   // casters get the per-half shadow depth material right away
  }
  async paintSwitcherIcons() {
    const T = this.THREE;
    for (const side of SIDES) for (const ic of this.icons[side]) {
      try {
        const c = await iconImage(WORLD_ICON[ic.world], ic.plate.userData.locked ? "#7f86a3" : "#F2F4FF", 256);
        const tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 4;
        ic.face.material = basic(T, 0xffffff, { map: tex, transparent: true, side: T.FrontSide });
      } catch (e) { console.info("Gravity Sandbox: world icon " + ic.world + " (" + (e && e.message ? e.message : e) + ")"); }
    }
  }
  /** Which sim object (or button action) a picked mesh belongs to. */
  static resolve(obj) { for (let o = obj; o; o = o.parent) { if (o.userData.objId) return { obj: o.userData.objId }; if (o.userData.act) return { act: o.userData.act, locked: o.userData.locked }; } return null; }
  pressButton(act) { this.press[act] = 0.18; }
  /** Put every lit material in the room on the per-half light mask (cheap: one uniform array lookup per light). */
  maskAll() { const T = this.THREE; this.root.traverse((o) => { if (o.isMesh && o.material) { (Array.isArray(o.material) ? o.material : [o.material]).forEach(maskLights); if (o.castShadow) sideShadowCaster(T, o); } }); }
  update(dt, held = {}) {
    const T = this.THREE, S = this.S;
    if (!this.calm) BORDER_UNIFORMS.uTime.value += dt;
    // living worlds: one wind clock and one cloud clock, frozen by pause (P / B / Y) and by reduced motion
    stepAnimClocks(this, dt, { calm: this.calm, paused: S.paused }); ANIM_UNIFORMS.uWindT.value = this.windT; ANIM_UNIFORMS.uSkyT.value = this.skyT;
    if ((this.maskTick = (this.maskTick || 0) + 1) % 30 === 1) this.maskAll();
    // world cross-fades (reduced motion: much shorter)
    for (const side of SIDES) {
      const f = this.fade[side], want = S.worlds[side];
      if (want !== f.to) { f.from = f.to; f.to = want; f.k = 0; this.ensureEnv(side, want); }
      if (f.k < 1) { f.k = Math.min(1, f.k + dt / (this.calm ? 0.12 : ROOM.crossFade)); if (f.from) setOpacity(this.worlds[side][f.from], 1 - f.k); setOpacity(this.worlds[side][f.to], f.k);
        if (f.k >= 1 && f.from) { const gone = f.from; f.from = null; this.disposeEnv(gone); } }
      for (const ic of this.icons[side]) { const on = ic.world === want; ic.plate.position.z = on ? 0.012 : 0; ic.ring.visible = on; }
      const j = this.worlds[side].jupiter; if (j.visible && !this.calm && j.userData.clouds) j.userData.clouds.material.map.offset.y += dt * 0.004;
      const iss = this.worlds[side].iss; if (iss.visible && iss.userData.issSky) iss.userData.issSky.rotation.x += dt * (ANIM.iss.skyDegPerMin * Math.PI / 180) / 60;   // sky plate only; the station mesh stays still
      const wt = iss.userData.winTex;
      if (wt && iss.visible) { wt.userData.acc = (wt.userData.acc || 0) + dt; if (wt.userData.acc > 0.25) { wt.userData.off += (this.calm ? 0.0008 : 0.003) * wt.userData.acc; wt.userData.draw(wt.userData.off); wt.userData.acc = 0; } }
    }
    // Earth stays fixed in the Moon sky (no rise, no set, no spin). It only fades with the Moon halves.
    if (this.moonEarth) {
      let k = 0; for (const sd of SIDES) { const f = this.fade[sd]; if (f.to === "moon") k = Math.max(k, f.k); if (f.from === "moon") k = Math.max(k, 1 - f.k); }
      this.moonEarth.visible = k > 0.001; this.moonEarth.material.uniforms.uOpacity.value = k;
    }
    // objects (respawn fade: hidden while away)
    for (const o of S.objects) {
      const m = this.meshes.get(o.id); if (!m) continue;
      m.visible = !(o.gone > 0 && o.gone < ROOM.respawnDelay - 0.25);
      if (!held[o.id]) m.position.set(o.p[0], o.p[1], o.p[2]);
    }
    // button press travel (rig button moves along -Y, as the contract says)
    for (const side of SIDES) { const r = this.rigs[side]; if (!r) continue; const k = this.press["rig:" + side] || 0; r.info.nodes.button.position.y = r.info.buttonRest.y - (k > 0 ? r.info.buttonTravel : 0); }
    this.resetBtn.position.y = RESET_POS[1] - ((this.press.reset || 0) > 0 ? 0.008 : 0);
    for (const k in this.press) this.press[k] -= dt;
    // ribbons
    const life = ribbonLife(S); const seen = new Set();
    for (const r of S.ribbons) {
      seen.add(r.id); let rm = this.ribbons.get(r.id);
      if (!rm) { rm = new RibbonMesh(T, r.kind); this.ribbons.set(r.id, rm); this.root.add(rm.mesh); }
      rm.sync(r);
      const half = r.pts.length && r.pts[0].p[0] < 0 ? "left" : "right";
      const useNormal = RIBBON_NORMAL.includes(S.worlds[half]);
      const mat = useNormal ? rm.mat : rm.matAdd;
      if (rm.mesh.material !== mat) rm.mesh.material = mat;
      mat.uniforms.uNow.value = S.t; mat.uniforms.uLife.value = life; mat.uniforms.uWidth.value = rm.w * (this.ribbonScale || 1);
    }
    for (const [id, rm] of this.ribbons) if (!seen.has(id)) { this.root.remove(rm.mesh); rm.dispose(); this.ribbons.delete(id); }
  }
}
