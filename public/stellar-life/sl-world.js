// Stellar Life Cycle VR v2: ONE continuous 3D world for a whole life (Dimitry, round 13). Nothing here cuts between scenes:
// every piece (cloud, disk and jets, the star, winds, cutaway layers, nebula, supernova shell, white dwarf, neutron star,
// black hole) lives in the same space and fades in or out, and the view eases with a smooth log-radius dolly.
// The star is a real sphere with a painted-style shader: a painted equirect stroke texture (Leo's bakes when present,
// a code-painted placeholder until then), three boil variants crossfading at 8 fps (Calm lines holds variant 1 and only
// turns slowly), limb darkening as a shader multiply, and a broken, boiling silhouette ink rim in the star's hue x 0.35.
// The dolly is done by scaling the star world about its centre, which gives the same picture as moving the camera in a
// star-centred scene while keeping float precision from neutron star (12 km) to supernova remnant (light years).
// Every size is the model's: the star radius is MIST (or Bedard cooling) at this moment, never an eased "drawn" radius.
import { temperatureToSRGB } from "../night-sky/ns-astro.js";
import { ONION } from "./sl-strokes.js";
import { about } from "./sl-data.js";
import { quillMesh, buildQuillSurface, buildQuillHalo, buildQuillRim, buildQuillWind, buildProminence, buildWisps, buildFieldQuills, QUILL } from "./sl-quill.js";

export const RSUN_KM = 695700;
export const AU_RSUN = 1.495978707e8 / RSUN_KM;   // 215.03 Suns of radius per AU
export const KM_RSUN = 1 / RSUN_KM;
/** Sizes in Suns of radius for the drawn-not-modelled pieces (schematic sizes, labelled by the scale bar). */
export const SIZES = Object.freeze({ cloud0: 2.0e6, cloud1: 4.0e4, disk: 100 * AU_RSUN, nebula: 4.0e6, snShell: 4.0e7, ns: 12 * KM_RSUN, bhPerSun: 2.95 * KM_RSUN, bhMass: 10, earth: 6371 * KM_RSUN });
export const ORBIT_AU = Object.freeze({ Mercury: 0.387, Venus: 0.723, Earth: 1.0, Mars: 1.524, Jupiter: 5.2 });
/** Framing (Leo, round 2): the hero spans 40 to 50 percent of the frame height in every stage, and the pull-back holds it.
 *  x = radius / frame unit; on screen the page passes frameK (half the view height in frame units), so x = band x frameK. */
export const FRAME = Object.freeze({ star: [0.42, 0.50], wide: [0.42, 0.50], minX: 0.006, omega: 3.0, vmax: 4.0, amax: 30 });
/** Dimitry (Dec 2026): three LOCKED scale regimes and no auto-zoom inside one. The journey's view only changes scale when the
 *  regime changes (a smooth, labelled ease); inside a regime the scale holds, so a swelling star really grows in front of the
 *  student. Frame units are 0.9 m each in the headset (sl-main: world.scale 0.9 for the life world).
 *   cloud:   the cloud, the collapse, the disk, the planetary nebula and the supernova shell; locked per stage at that stage's
 *            largest extent (0.46 of the frame), so a shell grows into the view instead of the view backing away from it.
 *   star:    ONE fixed ratio for every star stage: 1 Sun of radius = 5 cm (the Sun is 10 cm across, a 974 Sun red supergiant
 *            is about 97 m across). 0.9 m / 0.05 m = 18 Suns of radius per frame unit.
 *   compact: the white dwarf, the neutron star and the black hole, each magnified once to a fixed size (about 0.4 to 0.8 m)
 *            and held there; the panel says how much it is magnified and its true size. */
export const XR_UNIT_M = 0.9;
export const STAR_M_PER_SUN = 0.05;
export const SCALE = Object.freeze({
  cloud: Object.freeze({ name: "Cloud / Nebula scale", x: 0.46 }),
  star: Object.freeze({ name: "Star scale", rf: XR_UNIT_M / STAR_M_PER_SUN }),
  compact: Object.freeze({ name: "Compact scale", x: 0.46 }) });
export const REGIME_OF = Object.freeze({ cloud: "cloud", collapse: "cloud", disk: "cloud", nebula: "cloud", supernova: "cloud",
  ignite: "star", star: "star", cutaway: "star", twopaths: "star", wd: "compact", ns: "compact", bh: "compact" });
export const regimeOf = (scene) => REGIME_OF[scene] || "star";
/** Surface clearance: a star that would reach the viewer is pushed back along the 16 degree downward viewing ray (from
 *  the eye through the stage centre), so the student stands in front of a swelling giant and still looks slightly down
 *  at it. The near surface stays about C from the eye (about 1.8 to 2.5 m in the headset). Only the Star regime moves;
 *  the Sun, the protostar disk and compact remnants stay at the normal stage. xrM: metres in the headset; desk: a share
 *  of the camera's distance on screen; soft: the smooth start in frame units; pitchDeg: the stage look-down. */
export const CLEARANCE = Object.freeze({ xrM: 2.0, desk: 0.45, soft: 0.15, pitchDeg: 16 });
/** The compact objects' framing radius: the white dwarf at 1.7 R (about 0.48 m across in the headset as it enters), the neutron
 *  star at 7 R (its beams span about 0.8 m), the black hole at 5 Schwarzschild radii (the shadow is about 0.43 m across). */
export function compactHero(look, scene) { if (scene === "wd") return look.star.R * 1.7; if (scene === "ns") return SIZES.ns * 7; if (scene === "bh") return look.bh.rs * 5; return look.hero; }
/** log10 of the locked frame radius (Suns of radius per frame unit). heroMax is the stage's largest extent (cloud) or the
 *  compact framing radius; K is half the view height in frame units (1 in the headset). The star regime ignores both. */
export function lockedFrame(regime, heroMax, K = 1) {
  if (regime === "star") return Math.log10(SCALE.star.rf);
  return Math.log10(heroMax) - Math.log10((regime === "compact" ? SCALE.compact.x : SCALE.cloud.x) * K);
}
const softMax0 = (x, e) => (x + Math.sqrt(x * x + e * e)) / 2;
/** How far to push a sphere of radius r back along the eye-to-stage ray so its near surface stays at least C from an
 *  eye at horizontal distance h and height y above the stage centre (all in frame units). The ray is the 16 degree
 *  downward look: the unit away from the eye is (0, -y/D, -h/D). The hard rule is |eye - centre| = r + C, i.e.
 *  D + s = r + C, so s = r + C - D. s is a softened max with 0, so the push eases in with no kink. 0 at r = 0, a few
 *  millimetres for a Sun, and never more than a few centimetres short of the hard rule. soft: frame units. */
export function clearancePush(r, eye, C, soft = CLEARANCE.soft) {
  const D = Math.hypot(Math.max(0, eye.h), Math.max(0, eye.y));
  const at = (rr) => softMax0(rr + C - D, soft);
  return Math.max(0, at(r) - at(0));
}
/** The life-world root offset for a push of s along the eye-to-stage ray (away from the eye). out may be a Vector3. */
export function clearanceOffset(s, eye, out) {
  const h = Math.max(0, eye.h), y = Math.max(0, eye.y), D = Math.hypot(h, y) || 1;
  const v = out || { x: 0, y: 0, z: 0 }; v.x = 0; v.y = -s * (y / D); v.z = -s * (h / D); return v;
}
const sig2 = (v) => about(v, 2);
/** A size in the room, in words: "9 cm", "1.4 m", "97 m". */
export const acrossHere = (m) => m < 1 ? `${Math.max(1, Math.round(m * 100))} cm` : `${m < 10 ? m.toFixed(1) : Math.round(m)} m`;
/** A length (given in Suns of radius) in words: km, Suns, AU or light-years. */
export function lenText(rSun) {
  const km = rSun * RSUN_KM, au = km / 1.495978707e8, ly = km / 9.4607e12;
  if (km < 3e5) return `${sig2(km)} km`; if (au < 0.3) return `${sig2(rSun)} Suns`; if (ly < 0.05) return `${sig2(au)} AU`; return `${sig2(ly)} light-years`;
}
/** The star's radius for the panel: "about 974 Suns (4.5 AU)", "about 1 Sun". */
export function radiusText(R) { const n = sig2(R); const au = R / AU_RSUN; return `about ${n} ${n === "1" ? "Sun" : "Suns"}` + (au >= 0.5 ? ` (${sig2(au)} AU)` : ""); }
/** The orbit note that used to float over the star (Tesla round 3 wording): Earth's line only from 215 Suns (1 AU); "deep inside" above 2 AU. */
export function orbitNote(R, inside, outside) {
  const names = (L) => { const n = L.map((x) => `${x}'s`); return (n.length > 1 ? n.slice(0, -1).join(", ") + " and " + n[n.length - 1] : n[0]) + (L.length > 1 ? " orbits" : " orbit"); };
  const parts = []; const ins = R >= 215 ? inside : inside.filter((n) => n !== "Earth");
  if (ins.length) parts.push(ins.includes("Earth") ? `Earth's orbit (1 AU) ${R / AU_RSUN > 2 ? "would be deep inside" : "would be inside the star"}` : `Inside the star: ${names(ins)}`);
  if (outside.length) parts.push(`${names(outside)} ${outside.length > 1 ? "ring" : "rings"} it`);
  return parts.length ? parts.join("; ") + "." : "";
}
/** The "drawn bigger than scale" chip: true whenever the minimum drawn size (the floor) is in use (Tesla, round 13). */
export const drawnBigger = (x) => x < FRAME.minX;
/** LOOK-SPEC 3.2 Sun limb darkening, I(mu) = 1 - a(1 - mu) - b(1 - mu)^2 per channel (R, G, B). */
export const NS_REMNANT = Object.freeze(["Supernova remnant", "far behind, not to scale"]);
/** Tesla (round 4): the nebula shell is drawn at its true size (SIZES.nebula), so a true-size white dwarf would vanish; this says so. */
export const WD_NOTE = Object.freeze(["White dwarf", "enlarged, not to scale"]);
export const STROKE = Object.freeze({ sunContrast: 0.15, rsgInner: [0.03, 0.06, 0.06] });   // Leo round 3: Sun strokes 15% more contrast; RSG inner 30% lifted about 6% toward #F4C081
export const LIMB_QUAD = Object.freeze({ a: [0.40, 0.47, 0.56], b: [0.12, 0.13, 0.14] });
/** Star display (LOOK-SPEC 3.2, 3.3, 3.4): exposure in linear light, then the equal film bleed; the bloom shell outside the
 *  limb uses the spec's sigmas as fractions of the radius (Sun: 5/20/70/220 px at R 400 px) at weights 0.30/0.24/0.13/0.05. */
export const GLOW = Object.freeze({
  sun: { expo: 1.18, mode: 0, s: [0.0125, 0.05, 0.175, 0.55], w: [0.30, 0.24, 0.13, 0.05], fade: 0.6, ext: 1.7 },
  rsg: { expo: 1.0, mode: 0, s: [0.016, 0.06, 0.2, 0.45], w: [0.30, 0.34, 0.14, 0.08], fade: 0.9, ext: 2.0 },
  ns: { expo: 1.0, mode: 1, s: [12, 48, 160, 1], w: [0.42, 0.16, 0.04, 0], ring: [0.85, 1.8], core: 2.6 },   // px: a tight blue-white bloom
  point: { expo: 1.18, mode: 1, s: [3, 12, 40, 1], w: [0.5, 0.25, 0.08, 0] },
  bh: { mode: 1, s: [4, 16, 50, 1], w: [0.35, 0.12, 0.03, 0] },
});

// Angelo's sculpted pieces (unlit painted style B, meshopt GLB, Y up, 1 m unit radius, an empty "core_anchor" where our
// star sphere goes). MODEL_FILES names the files the code knows; the code-built placeholders below use the same node names
// and stay until a model loads. A file is only fetched when tex/manifest.json lists it under "models" (so the
// hosted page never asks for a GLB that is not there, and the placeholder keeps rendering until Dimitry OKs hosting it).
export const MODEL_BASE = "models/";
export const MODEL_FILES = Object.freeze({ protostar: "protostar.glb", planetary_nebula: "planetary_nebula.glb", supernova_remnant: "supernova_remnant.glb", blackhole_disk: "blackhole_disk.glb", pulsar_beams: "pulsar_beams.glb" });   // Angelo protostar v3.6, planetary nebula v6.1, supernova remnant v3.3, black hole v1.3, pulsar v1.3
// Angelo's boil atlases: three painted poses swapped at 8 fps (p1, p2, p3, p2, ...); p1 is the Calm lines hold
export const MODEL_ATLAS = Object.freeze({ protostar: ["protostar_atlas_p1.webp", "protostar_atlas_p2.webp", "protostar_atlas_p3.webp"], planetary_nebula: ["planetary_nebula_atlas_p1.webp", "planetary_nebula_atlas_p2.webp", "planetary_nebula_atlas_p3.webp"], supernova_remnant: ["supernova_remnant_atlas_p1.webp", "supernova_remnant_atlas_p2.webp", "supernova_remnant_atlas_p3.webp"], blackhole_disk: ["blackhole_disk_atlas_p1.webp", "blackhole_disk_atlas_p2.webp", "blackhole_disk_atlas_p3.webp"], pulsar_beams: ["pulsar_beams_atlas_p1.webp", "pulsar_beams_atlas_p2.webp", "pulsar_beams_atlas_p3.webp"] });
export const PROTO_SCALE = Object.freeze({ cloud: 1.6, disk: 1.0 });   // Angelo v3.6: unit = outer disk radius; the cloud reaches about 1.6
export const MODEL_NODES = Object.freeze({
  protostar: ["cloud_shell", "disk", "jet_n", "jet_s", "core_anchor"],
  planetary_nebula: ["shell_inner", "shell_outer", "halo", "core_anchor"],
  supernova_remnant: ["filaments", "shock_shell", "halo_shell", "core_anchor"],
  pulsar_beams: ["pulsar_rig", "ns_core", "spin_axis", "mag_tilt", "beams", "field_lines"],
  blackhole_disk: ["disk", "photon_ring", "core_anchor", "horizon_annotation"],
});
// Leo's painted stroke textures: tex/<star>_v<1-3>_<2k|1k>.webp (2048x1024 and 1024x512, no limb darkening baked in).
// tex/manifest.json lists the ones that exist, so a missing bake never makes a 404; until then the placeholder paints.
export const TEX_STARS = Object.freeze(["sun", "rsg", "zams15", "rg", "protostar"]);
export const texName = (star, v, lvl) => `${star}_v${v}_${lvl}.webp`;

const GLTF = {};
/** Load one of Angelo's GLBs once (GLTFLoader with the meshopt decoder, as in Gravity Force). Resolves to the glTF scene or null. */
export function loadModel(name, base = import.meta.url) {
  if (!MODEL_BASE || !MODEL_FILES[name]) return Promise.resolve(null);
  if (!GLTF[name]) GLTF[name] = (async () => {
    try {
      const [{ GLTFLoader }, { MeshoptDecoder }] = await Promise.all([import("../vendor/three/GLTFLoader.js"), import("../vendor/three/meshopt_decoder.mjs")]);
      const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
      return (await loader.loadAsync(new URL(MODEL_BASE + MODEL_FILES[name], base).href)).scene;
    } catch (e) { console.info("Stellar Life: keeping the built-in " + name + " (" + (e && e.message ? e.message : e) + ")"); return null; }
  })();
  return GLTF[name];
}

/** Patch an unlit material so overlapping additive colour cannot exceed 1 (Angelo: PN and SNR). */
export function applyAdditiveColorClamp(material) {
  if (!material || (material.userData && material.userData._additiveClamp)) return material;
  material.userData = material.userData || {};
  material.userData._additiveClamp = true;
  const prev = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    if (prev) prev(shader, renderer);
    if (shader.fragmentShader.includes("__additiveClamp")) return;
    if (shader.fragmentShader.includes("#include <dithering_fragment>")) {
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <dithering_fragment>",
        `#include <dithering_fragment>
         gl_FragColor.rgb = min(gl_FragColor.rgb, vec3(1.0)); // __additiveClamp`
      );
    } else shader.fragmentShader += "\n  gl_FragColor.rgb = min(gl_FragColor.rgb, vec3(1.0)); // __additiveClamp\n";
  };
  material.needsUpdate = true;
  return material;
}

/** Angelo SNR v3.3: fresnel limb on snr_additive only (face 0.15, power 1.5), plus the RGB clamp at 1. */
export function applySnrFresnelLimb(material) {
  if (!material || (material.userData && material.userData._snrFresnelLimb)) return material;
  material.userData = material.userData || {};
  material.userData._snrFresnelLimb = true;
  material.transparent = true;
  material.depthWrite = false;
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
         varying vec3 vFresnelNormal;
         varying vec3 vFresnelViewDir;`
      )
      .replace(
        "#include <project_vertex>",
        `#include <project_vertex>
         vFresnelNormal = normalize(normalMatrix * normal);
         vFresnelViewDir = normalize(-mvPosition.xyz);`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
         varying vec3 vFresnelNormal;
         varying vec3 vFresnelViewDir;`
      )
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
         diffuseColor.a *= mix(0.15, 1.0, pow(1.0 - abs(dot(normalize(vFresnelNormal), normalize(vFresnelViewDir))), 1.5));`
      );
    if (!shader.fragmentShader.includes("__additiveClamp")) {
      if (shader.fragmentShader.includes("#include <dithering_fragment>")) {
        shader.fragmentShader = shader.fragmentShader.replace(
          "#include <dithering_fragment>",
          `#include <dithering_fragment>
         gl_FragColor.rgb = min(gl_FragColor.rgb, vec3(1.0)); // __additiveClamp`
        );
      } else shader.fragmentShader += "\n  gl_FragColor.rgb = min(gl_FragColor.rgb, vec3(1.0)); // __additiveClamp\n";
    }
  };
  material.userData._additiveClamp = true;
  material.needsUpdate = true;
  return material;
}

/** Angelo black hole v1.3 limb term (bh_limb.glsl). Do not reuse the SNR fresnel. */
const BH_STROKE_DRIFT = 0.006;
const BH_RING_COL = [0.904661, 0.879622, 1.0];   // linear #F4F1FF
const BH_BLEED_COL = [0.623960, 0.745404, 1.0];   // linear #CFE0FF
export const BH_RING_WIDTH_PLATE = 1.6;   // V6 plate camera only; 1 when the hole is large (Angelo's closer stills)
export const BH_BLEED_GAIN = 0.08;
export const BH_BLEED_GAIN_PLATE = 0.11;
/** 1 at the V6 plate framing (shadow radius about 60 px), 0 once the hole is large enough that the authored 0.034 width already reads. */
export function bhPlateFactor(pxShadowRadius) {
  const t = Math.max(0, Math.min(1, (pxShadowRadius - 90) / 110));
  return 1 - t * t * (3 - 2 * t);
}
const BH_LIMB_VERT = /* glsl */`
#if defined(HAS_BH_COLOR) && HAS_BH_COLOR && !defined(USE_COLOR) && !defined(USE_COLOR_ALPHA)
attribute vec4 color;
#endif
varying vec3 vFresnelNormal;
varying vec3 vFresnelViewDir;
varying vec2 vBhUv;
varying vec4 vCol;
void main(){
  vBhUv = uv;
#ifdef USE_COLOR_ALPHA
  vCol = color;
#elif defined(USE_COLOR)
  vCol = vec4(color, 1.0);
#elif defined(HAS_BH_COLOR) && HAS_BH_COLOR
  vCol = color;
#else
  vCol = vec4(1.0);
#endif
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vFresnelNormal = normalize(normalMatrix * normal);
  vFresnelViewDir = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}`;
const BH_LIMB_FRAG = /* glsl */`
uniform sampler2D uMap;
uniform float uTime;
uniform float uShell;
uniform float uGain;
uniform float uWidthK;
uniform vec3 uCol;
uniform float uAlpha;
varying vec3 vFresnelNormal;
varying vec3 vFresnelViewDir;
varying vec2 vBhUv;
varying vec4 vCol;
const float BH_STROKE_DRIFT = 0.006;
float bh_mu(vec3 n, vec3 v){ return abs(dot(normalize(n), normalize(v))); }
float bh_b(float mu, float shellRadius){ return shellRadius * sqrt(max(0.0, 1.0 - mu * mu)); }
float bh_smoothstep(float e0, float e1, float x){ float t = clamp((x - e0) / (e1 - e0), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
float bh_width_noise(float u){
  float az = u * 6.28318530718;
  float n = 0.55 * sin(2.0 * az + 0.40) + 0.30 * sin(3.0 * az + 1.10) + 0.15 * cos(az - 0.70);
  return clamp(n, -1.0, 1.0);
}
float bh_ring_rim(float b, float u){
  float w = 0.034 * uWidthK * (1.0 + 0.20 * bh_width_noise(u));
  float inner = bh_smoothstep(1.000, 1.002, b);
  float feather = 0.007;
  float outer = 1.0 - bh_smoothstep(1.0 + w - feather, 1.0 + w, b);
  return min(inner * outer, 1.0);
}
float bh_bleed_rim(float b){
  const float r0 = 1.04;
  const float r1 = 1.35;
  const float k  = 3.0;
  float gate = step(r0, b) * step(b, r1);
  float x = clamp((b - r0) / (r1 - r0), 0.0, 1.0);
  float e = (exp(-k * x) - exp(-k)) / (1.0 - exp(-k));
  return max(gate * e, 0.0);
}
float bh_bleed_stroke_amt(float b){ return 1.0 - bh_smoothstep(1.04, 1.143, b); }
void main(){
  float shellRadius = (uShell < 0.5) ? 1.08 : 1.50;
  float mu = bh_mu(vFresnelNormal, vFresnelViewDir);
  float b = bh_b(mu, shellRadius);
  vec2 uvS = vec2(fract(vBhUv.x + uTime * BH_STROKE_DRIFT), vBhUv.y);
  vec4 tex = texture2D(uMap, uvS);
  float rim = (uShell < 0.5) ? bh_ring_rim(b, vBhUv.x) : bh_bleed_rim(b);
  float texA = tex.a;
  if (uShell > 0.5) texA = mix(1.0, tex.a, bh_bleed_stroke_amt(b));
  float a = texA * vCol.a * rim * uGain * uAlpha;
  gl_FragColor = vec4(min(uCol * a, vec3(1.0)), 1.0);
}`;
export function bhLimbMaterial(T, { kind = "ring", map = null, vertexColors = false } = {}) {
  const ring = kind === "ring";
  if (map) { map.wrapS = T.RepeatWrapping; map.flipY = false; }
  return new T.ShaderMaterial({
    vertexShader: BH_LIMB_VERT, fragmentShader: BH_LIMB_FRAG,
    uniforms: { uMap: { value: map }, uTime: { value: 0 }, uShell: { value: ring ? 0 : 1 }, uGain: { value: ring ? 0.62 : 0.08 }, uWidthK: { value: 1 }, uCol: { value: new T.Vector3(...(ring ? BH_RING_COL : BH_BLEED_COL)) }, uAlpha: { value: 1 } },
    defines: { HAS_BH_COLOR: vertexColors ? 1 : 0 },
    transparent: true, depthTest: true, depthWrite: false, side: T.FrontSide, blending: T.AdditiveBlending, toneMapped: false, vertexColors,
  });
}

/** The meshopt GLB has no normals. The v1.3 limb term needs them; for these spherical shells, the normal is the radial direction. */
export function bhEnsureRadialNormals(T, geometry) {
  if (!geometry || geometry.getAttribute("normal")) return geometry;
  const pos = geometry.getAttribute("position"); if (!pos) return geometry;
  const nrm = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) { const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), len = Math.hypot(x, y, z) || 1; nrm[i * 3] = x / len; nrm[i * 3 + 1] = y / len; nrm[i * 3 + 2] = z / len; }
  geometry.setAttribute("normal", new T.BufferAttribute(nrm, 3));
  return geometry;
}

export const PULSAR_FIELD_DRIFT = 0.12;
export const PULSAR_SPIN = 0.5;
export const PULSAR_SPIN_CALM = 0.05;
export const PULSAR_BEAM_GAIN = 0.22;
export const PULSAR_GLOW_GAIN = 0.13;
export const PULSAR_FIELD_GAIN = 1.0;
export const PULSAR_NS_COL = Object.freeze([0.300544, 0.439657, 1.0]);
export const PULSAR_GLOW_COL = Object.freeze([0.57758, 0.686685, 1.0]);
export const PULSAR_FIELD_COL = Object.freeze([0.274677, 0.391572, 1.0]);
const PULSAR_VERT = /* glsl */`
#if defined(HAS_PULSAR_COLOR) && HAS_PULSAR_COLOR && !defined(USE_COLOR) && !defined(USE_COLOR_ALPHA)
attribute vec4 color;
#endif
varying vec3 vFresnelNormal;
varying vec3 vFresnelViewDir;
varying vec2 vPulUv;
varying vec4 vCol;
void main(){
  vPulUv = uv;
#ifdef USE_COLOR_ALPHA
  vCol = color;
#elif defined(USE_COLOR)
  vCol = vec4(color, 1.0);
#elif defined(HAS_PULSAR_COLOR) && HAS_PULSAR_COLOR
  vCol = color;
#else
  vCol = vec4(1.0);
#endif
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vFresnelNormal = normalize(normalMatrix * normal);
  vFresnelViewDir = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}`;
const PULSAR_FRAG = /* glsl */`
uniform sampler2D uMap;
uniform float uTime;
uniform float uKind;
uniform float uGain;
uniform vec3 uCol;
uniform float uAlpha;
varying vec3 vFresnelNormal;
varying vec3 vFresnelViewDir;
varying vec2 vPulUv;
varying vec4 vCol;
const float PULSAR_FIELD_DRIFT = 0.12;
float pulsar_smoothstep(float e0, float e1, float x){ float t = clamp((x - e0) / (e1 - e0), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
float pulsar_mu(vec3 n, vec3 v){ return clamp(abs(dot(normalize(n), normalize(v))), 0.0, 1.0); }
float pulsar_ns_I(float mu, float texA){ float limb = mix(0.62, 1.0, pow(mu, 0.55)); return limb * (0.65 + 0.55 * texA); }
float pulsar_glow(float u){ return exp(-7.0 * u) * (1.0 - pulsar_smoothstep(0.45, 1.20, u)); }
float pulsar_beam_axial(float v){ return 0.22 + 0.78 * (1.0 - pulsar_smoothstep(0.12, 0.88, abs(v))); }
float pulsar_beam_limb(float mu){ return pulsar_smoothstep(0.10, 0.34, mu); }
void main(){
  float mu = pulsar_mu(vFresnelNormal, vFresnelViewDir);
  vec4 tex = texture2D(uMap, vPulUv);
  vec3 col = uCol;
  float a = 1.0;
  if (uKind < 0.5) {
    a = pulsar_ns_I(mu, tex.a);
    gl_FragColor = vec4(min(col * a, vec3(1.0)), 1.0);
  } else if (uKind < 1.5) {
    a = pulsar_glow(vPulUv.x) * uGain * uAlpha;
    gl_FragColor = vec4(min(col * a, vec3(1.0)), 1.0);
  } else if (uKind < 2.5) {
    a = pulsar_beam_limb(mu) * pulsar_beam_axial(vPulUv.x) * vCol.a * uGain * uAlpha;
    col = vCol.rgb;
    gl_FragColor = vec4(min(col * a, vec3(1.0)), 1.0);
  } else if (uKind < 3.5) {
    vec2 uvF = vec2(fract(vPulUv.x + uTime * PULSAR_FIELD_DRIFT), vPulUv.y);
    tex = texture2D(uMap, uvF);
    a = tex.a * vCol.a * uGain * uAlpha;
    gl_FragColor = vec4(min(col * a, vec3(1.0)), 1.0);
  } else {
    gl_FragColor = vec4(min(col * uAlpha, vec3(1.0)), 1.0);
  }
}`;
export function pulsarMaterial(T, { kind = "beam", map = null, vertexColors = false } = {}) {
  const kinds = { core: 0, glow: 1, beam: 2, field: 3, axis: 4 };
  const id = kinds[kind] ?? 2;
  const core = id === 0;
  const col = kind === "core" ? PULSAR_NS_COL : kind === "glow" ? PULSAR_GLOW_COL : kind === "field" ? PULSAR_FIELD_COL : kind === "axis" ? [0.30, 0.30, 0.30] : [1, 1, 1];
  const gain = kind === "glow" ? PULSAR_GLOW_GAIN : kind === "beam" ? PULSAR_BEAM_GAIN : kind === "field" ? PULSAR_FIELD_GAIN : 1;
  if (map) { map.wrapS = T.RepeatWrapping; map.flipY = false; }
  return new T.ShaderMaterial({
    vertexShader: PULSAR_VERT, fragmentShader: PULSAR_FRAG,
    uniforms: { uMap: { value: map }, uTime: { value: 0 }, uKind: { value: id }, uGain: { value: gain }, uCol: { value: new T.Vector3(...col) }, uAlpha: { value: 1 } },
    defines: { HAS_PULSAR_COLOR: vertexColors ? 1 : 0 },
    transparent: !core, depthTest: true, depthWrite: core, side: kind === "beam" ? T.DoubleSide : T.FrontSide,
    blending: core ? T.NormalBlending : T.AdditiveBlending, toneMapped: false, vertexColors,
  });
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const logLerp = (a, b, t) => Math.pow(10, Math.log10(a) + (Math.log10(b) - Math.log10(a)) * clamp(t, 0, 1));

/** Which of Leo's stroke textures a star wears now (by surface temperature, radius and stage). */
/** Leo round 4: supernova and remnant line colours, H-alpha and [O III]. */
export const SN_LINES = Object.freeze({ halpha: "#FF6A7C", oiii: "#4FD8C0" });
/** Leo round 8: the 15 Sun supernova close-up's arcs, lightened toward the glow; half width, 60 percent opacity, about 30 percent fewer. */
export const SN_ARCS_LIGHT = Object.freeze({ halpha: "#FFB0C4", oiii: "#A0EADC", n: 70, w: 0.008, op: 0.6 });
/** Leo round 6: where a remnant shell's filaments crowd, in the shell's own frame (+z faces the viewer, +y up): two bright lobes, upper
 *  left and upper right, and a sparse, frayed patch at lower left (his frame3c look). The shells are turned to face the camera so the lobes stay put. */
export const SHELL_LOBES = Object.freeze({ ul: [-0.68, 0.5, 0.53], ur: [0.68, 0.5, 0.53], ll: [-0.6, -0.6, 0.53] });
/** Leo round 6: a hollow shell of many short, gently curled filaments lying on a sphere (each at one radius between r0 and r1, so every
 *  point is on the shell and none cuts through the inside). Each filament walks along the surface for span[0] to span[1] degrees while
 *  its heading turns slowly (curl, radians over the whole arc), so none is a great circle or a hoop. Start points are drawn densest in
 *  the two SHELL_LOBES and thinnest at lower left, where the filaments are also shorter, curlier and dimmer (frayed). Each is drawn as a
 *  camera-facing ribbon that tapers to a point at both ends, like a quill stroke. share: the H-alpha share (the rest is [O III]).
 *  Attributes: position (the curve point), aTan (its tangent), aSide (-1 or 1 across the ribbon), aT (0 to 1 along it), aCol. */
export function filamentShell(T, { seed = 91, n = 110, samples = 14, r0 = 0.95, r1 = 1.0, share = 0.6, span = [15, 40], curl = 0.7, lines = SN_LINES } = {}) {
  const pos = [], tan = [], side = [], at = [], col = [], idx = [], arcs = []; let s = seed; const R = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const ha = hexOf(lines.halpha), o3 = hexOf(lines.oiii); const V = T.Vector3; const L = (a) => new V(...a).normalize();
  const ul = L(SHELL_LOBES.ul), ur = L(SHELL_LOBES.ur), ll = L(SHELL_LOBES.ll), mz = (v) => new V(v.x, v.y, -v.z);
  const bump = (d, c, w) => Math.exp((d.dot(c) - 1) / w), weight = (d) => (0.03 + bump(d, ul, 0.1) + bump(d, ur, 0.1) + 0.35 * (bump(d, mz(ul), 0.1) + bump(d, mz(ur), 0.1))) * (1 - 0.6 * Math.max(bump(d, ll, 0.25), bump(d, mz(ll), 0.25)));
  const D = Math.PI / 180;
  for (let f = 0; f < n; f++) {
    let d0; do { d0 = new V(R() * 2 - 1, R() * 2 - 1, R() * 2 - 1); } while (d0.lengthSq() > 1 || d0.lengthSq() < 1e-4 || R() * 1.1 > weight(d0.normalize()));
    const fray = Math.max(bump(d0, ll, 0.25), bump(d0, mz(ll), 0.25)) > 0.45;   // the frayed lower-left patch
    const sp = (fray ? span[0] + R() * 0.3 * (span[1] - span[0]) : span[0] + R() * (span[1] - span[0])) * D, turn = (R() < 0.5 ? -1 : 1) * curl * (fray ? 1.6 : 0.5 + 0.5 * R());
    const rr = r0 + (r1 - r0) * R(), c = R() < share ? ha : o3, k0 = (0.7 + 0.3 * R()) * (fray ? 0.6 : 1);
    let d = d0.clone(), h = new V(R() * 2 - 1, R() * 2 - 1, R() * 2 - 1).cross(d).normalize(); const pts = [d.clone()];
    for (let i = 1; i < samples; i++) { const u = i / (samples - 1); const ax = new V().crossVectors(d, h).normalize(); d.applyAxisAngle(ax, sp / (samples - 1)).normalize();
      h.applyAxisAngle(ax, sp / (samples - 1)); h.applyAxisAngle(d, turn / (samples - 1) * (0.6 + 0.8 * Math.sin(Math.PI * u))); h.sub(d.clone().multiplyScalar(h.dot(d))).normalize(); pts.push(d.clone()); }
    const base = pos.length / 3; arcs.push({ r: rr, span: sp / D, fray, start: [d0.x, d0.y, d0.z] });
    for (let i = 0; i < samples; i++) { const p = pts[i].clone().multiplyScalar(rr), t = pts[Math.min(samples - 1, i + 1)].clone().sub(pts[Math.max(0, i - 1)]).normalize();
      for (const sd of [-1, 1]) { pos.push(p.x, p.y, p.z); tan.push(t.x, t.y, t.z); side.push(sd); at.push(i / (samples - 1)); col.push(c[0] * k0, c[1] * k0, c[2] * k0); }
      if (i) { const a = base + (i - 1) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } } }
  const geo = new T.BufferGeometry(); geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); geo.setAttribute("aTan", new T.Float32BufferAttribute(tan, 3));
  geo.setAttribute("aSide", new T.Float32BufferAttribute(side, 1)); geo.setAttribute("aT", new T.Float32BufferAttribute(at, 1)); geo.setAttribute("aCol", new T.Float32BufferAttribute(col, 3)); geo.setIndex(idx);
  geo.userData = { filaments: n, samples, arcs }; return geo;
}
/** The shells face the camera (so the lobes stay upper left and upper right) with a slow few-degree sway about the view axis, so they stay alive. */
export function shellFacing(T, q, time, calm) { return q.clone().multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 0, 1), calm ? 0 : 0.05 * Math.sin((time || 0) * 0.25))); }
const FIL_VERT = /* glsl */`attribute vec3 aTan; attribute float aSide; attribute float aT; attribute vec3 aCol; uniform float uW; uniform float uAlpha;
varying vec3 vC; varying float vA; varying float vS;
void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vec3 tv = (modelViewMatrix * vec4(aTan, 0.0)).xyz; vec2 d = tv.xy; d = length(d) > 1e-6 ? normalize(d) : vec2(1.0, 0.0);
  float sc = length(modelViewMatrix[0].xyz); float taper = pow(sin(3.14159265 * aT), 0.7);   // a quill stroke: full in the middle, a point at both ends
  mv.xy += vec2(-d.y, d.x) * aSide * uW * sc * taper;
  vec3 cn = (modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz; float front = clamp(normalize(mv.xyz - cn).z * 0.5 + 0.5, 0.0, 1.0);   // the far side of the bubble is fainter
  vA = uAlpha * (0.12 + 0.88 * front * front) * smoothstep(0.0, 0.12, aT) * smoothstep(1.0, 0.88, aT); vC = aCol; vS = aSide; gl_Position = projectionMatrix * mv; }`;
const FIL_FRAG = /* glsl */`uniform float uOp; varying vec3 vC; varying float vA; varying float vS; void main(){ float a = uOp * vA * smoothstep(0.0, 0.75, 1.0 - vS * vS); gl_FragColor = vec4(vC * a, a); }`;
/** The filament ribbons' material: normal blending (added together the two lines would wash to white). w: half-width, object units. */
export function filamentMaterial(T, w = 0.012, op = 1) { return new T.ShaderMaterial({ vertexShader: FIL_VERT, fragmentShader: FIL_FRAG, transparent: true, depthWrite: false, premultipliedAlpha: true, side: T.DoubleSide, uniforms: { uW: { value: w }, uAlpha: { value: 1 }, uOp: { value: op } } }); }   // op: a fixed opacity factor on top of uAlpha
/** Leo round 5: the soft emissive skin under the filaments: brightest at the limb, a darker interior, normal blending. limb 0 gives an even, dim
 *  skin with no bright edge (the 40 Sun ghost shell). */
/** Leo round 6: no hard outline at the limb. By projected radius rho (0 centre, 1 silhouette): a gentle limb glow rises from rho 0.45 to 0.92,
 *  and everything fades out over the last fifth of the radius instead of stopping at the silhouette. */
const SOFT_EDGE = "(1.0 - smoothstep(0.8, 1.0, sqrt(max(0.0, 1.0 - mu * mu))))", LIMB_GLOW = "(0.35 * smoothstep(0.45, 0.92, sqrt(max(0.0, 1.0 - mu * mu))))";
const SKIN_FRAG = /* glsl */`uniform vec3 uCol; uniform vec3 uIn; uniform float uAlpha; uniform float uLimb; varying vec3 vObj; varying vec3 vVN; varying vec3 vVP;
void main(){ float mu = abs(dot(normalize(vVN), normalize(-vVP))); float rim = ${LIMB_GLOW} * uLimb;
  vec3 c = mix(uIn, uCol, rim); float a = (0.32 + 0.6 * rim) * uAlpha * ${SOFT_EDGE}; gl_FragColor = vec4(c * a, a); }`;
export function skinMaterial(T, col, inner, limb = 1) { return new T.ShaderMaterial({ vertexShader: SPHERE_VERT, fragmentShader: SKIN_FRAG, transparent: true, depthWrite: false, premultipliedAlpha: true, side: T.FrontSide,
  uniforms: { uCol: { value: new T.Color(col) }, uIn: { value: new T.Color(inner) }, uAlpha: { value: 1 }, uLimb: { value: limb } } }); }
/** Leo round 7: the 15 Sun supernova's glowing body, between the skin and the arcs: a white-hot core (SN_CORE at the centre, an even soft
 *  bleed out to 40 percent of the radius) inside a pink-magenta skin that is brightest at the limb, fading out before the silhouette.
 *  Only the 15 Sun supernova wears it (gallery and journey); the 40 Sun ghost and the neutron star remnant stay dark and hollow. */
export const SN_CORE = "#FDF3F1";
export const SN_BODY = Object.freeze({ inner: "#F08CCA", limb: "#FFC4E4", coreR: 0.4, journey: 0.6, mid: "#FFA4CB", lift: "#FFB9D9" });   // mid, lift: the gallery icon (Leo round 8)   // journey: the body's opacity in the journey (the gallery icon is pushed to 1)
const SN_BODY_FRAG = /* glsl */`uniform vec3 uCore; uniform vec3 uIn; uniform vec3 uLimbC; uniform float uAlpha; uniform float uCoreR; uniform float uSteady; uniform vec3 uMid; uniform vec3 uLift; varying vec3 vObj; varying vec3 vVN; varying vec3 vVP;
void main(){ float mu = abs(dot(normalize(vVN), normalize(-vVP))); float rho = sqrt(max(0.0, 1.0 - mu * mu));
  vec3 c = mix(uIn, uLimbC, smoothstep(0.35, 0.85, rho)); float core = 1.0 - smoothstep(0.3 * uCoreR, uCoreR, rho);   // brightest at the limb; the white-hot core bleeds evenly out to uCoreR
  c = mix(c, uCore, core);
  // uSteady 1 (Leo round 8, the gallery icon, the journey look): brightness falls steadily from the core to the limb, no darker ring, then lifts a little
  vec3 st = mix(uCore, uMid, pow(clamp(rho / 0.9, 0.0, 1.0), 0.8)); st = mix(st, uLift, 0.7 * smoothstep(0.74, 0.9, rho)); c = mix(c, st, uSteady); float a = clamp(uAlpha * (1.0 - smoothstep(0.9, 1.0, rho)) + core * uAlpha, 0.0, 1.0); gl_FragColor = vec4(c * a, a); }`;   // a soft edge, no outline
export function snBodyMaterial(T, alpha = 1, steady = false) { return new T.ShaderMaterial({ vertexShader: SPHERE_VERT, fragmentShader: SN_BODY_FRAG, transparent: true, depthWrite: false, premultipliedAlpha: true, side: T.FrontSide,
  uniforms: { uCore: { value: new T.Color().setRGB(...hexOf(SN_CORE)) }, uIn: { value: new T.Color().setRGB(...hexOf(SN_BODY.inner)) }, uLimbC: { value: new T.Color().setRGB(...hexOf(SN_BODY.limb)) }, uAlpha: { value: alpha }, uCoreR: { value: SN_BODY.coreR }, uSteady: { value: steady ? 1 : 0 }, uMid: { value: new T.Color().setRGB(...hexOf(SN_BODY.mid)) }, uLift: { value: new T.Color().setRGB(...hexOf(SN_BODY.lift)) } } }); }
/** Tesla's ruling (b) for 40 Suns stage 3, "supernova or quiet collapse": the star fades and shrinks to the dark disk while a faint ghosted
 *  shell expands round it. The ghost shell's opacity is this share of the 15 Sun supernova's, with no bright limb. */
export const SN_GHOST = 0.27;
/** With the limb off, a shell's mean opacity over its disc drops from 0.10 + 0.95 * 0.100 to 0.10 (with the round 6 soft edge, the
 *  area mean of 0.7 * LIMB_GLOW is 0.100 of the disc's), so the ghost's alpha is raised by this much to keep its mean at SN_GHOST of the 15 Sun shell's. */
export const GHOST_FLAT = (0.10 + 0.95 * 0.100) / 0.10;
/** One source for the 40 Sun stage-3 name: desktop, phone and headset lane labels all read it (the label never changes with the art). */
export const STAGE_40_COLLAPSE = Object.freeze({ name: "supernova or quiet collapse", art: "quiet" });
const hexOf = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
export function starTex(teff, R, scene) {
  if (scene === "disk") return "protostar";
  if (teff < 4200 && R > 250) return "rsg";
  if (teff >= 4600 && R > 250) return "sun";   // a yellow supergiant (40 Suns peaks at 4,822 K): the orange giant bakes cannot tint up to its colour
  if (teff < 5400 && R > 6) return "rg";
  if (teff > 15000) return "zams15";
  return "sun";
}
/** Limb darkening as a multiply (LOOK-SPEC: Sun limb ring about #E4D2C5 against #FFF1EA, gentle; red supergiant strong,
 *  towards #FFB05D). Returns [limb multiplier rgb, exponent]. */
export function limbFor(teff) {
  const sun = [0xE4 / 0xFF, 0xD2 / 0xF1, 0xC5 / 0xEA], rsg = [0.72, 0.62, 0.47];
  const k = smooth(5200, 3500, teff); return [sun.map((v, i) => v + (rsg[i] - v) * k), 1.6 - 0.8 * k];
}

/** What the world shows at this moment: a pure function of the flow's view (node tests run it). Sizes in Suns of radius. */
export function lookFor(v, mass, st = {}, opts = {}) {
  // opts.locked (the journey's locked Cloud / Nebula scale): shells expand at a steady speed (radius linear in time, as real ejecta
  // coast) instead of the log growth the old auto-zoom was built round, so a shell is on screen and growing for the whole stage
  const lin = !!opts.locked, lerp = (a, b, x) => a + (b - a) * clamp(x, 0, 1);
  const s = v.stage || {}; const sc = v.sceneKind === "wd" ? "wd" : s.scene; const t = v.t || 0; const row = v.cooling || v.row;
  const tg = st.toggles || {};
  const L = { star: { on: false, R: 1, teff: 5772, a: 1, bright: 1, kind: "star", cut: 0, layers: null, flash: 0 }, cloud: { a: 0, r: SIZES.cloud0, ir: 0 }, disk: { a: 0, r: SIZES.disk }, jets: { a: 0 },
    nebula: { a: 0, r: 1 }, sn: { a: 0, r: 1, ghost: 0 }, ns: { a: 0, beams: 0 }, bh: { a: 0, rs: SIZES.bhPerSun * SIZES.bhMass }, earth: { a: 0 }, winds: { a: 0 }, proms: 0, orbits: [], rings: [], hero: 1, band: "star" };
  const R = row && row.logR != null ? Math.pow(10, row.logR) : 1, teff = row && row.logT != null ? Math.pow(10, row.logT) : 5772;
  const star = (o = {}) => Object.assign(L.star, { on: true, R, teff }, o);
  if (sc === "cloud") { L.cloud = { a: 1, r: SIZES.cloud0, ir: tg.ir ? 1 : 0 }; L.hero = SIZES.cloud0; L.band = "wide"; }
  else if (sc === "collapse") { const r = logLerp(SIZES.cloud0, SIZES.cloud1, t); L.cloud = { a: 1, r, ir: 0 }; L.hero = r; L.band = "wide"; if (t > 0.55) star({ R: 15, teff: 3500, a: smooth(0.55, 1, t), kind: "proto" }); }
  else if (sc === "disk") { const f3 = s.id === "F3"; star({ kind: "proto" }); L.disk = { a: f3 ? smooth(0, 0.5, t) : 1, r: SIZES.disk * (f3 ? 0.55 + 0.45 * t : 1) }; L.jets = { a: f3 ? smooth(0.1, 0.5, t) : 1 - 0.7 * t };
    if (f3) L.cloud = { a: 1 - smooth(0, 0.6, t), r: SIZES.cloud1, ir: 0 }; L.hero = L.disk.r * 1.05; L.band = "wide"; }
  else if (sc === "ignite") { star(); L.disk = { a: 1 - smooth(0, 0.8, t), r: SIZES.disk }; L.jets = { a: 0.3 * (1 - smooth(0, 0.5, t)) }; L.hero = R; }
  else if (sc === "star") { star(); L.hero = R; if (s.winds) L.winds.a = 1; L.proms = teff > 4300 && teff < 7500 && R < 3 ? 1 : 0; }
  else if (sc === "cutaway") {
    star({ cut: tg.cut === false ? 0 : 1 }); L.hero = R; const n = ONION.length;
    if (s.cut === "flash" || s.cut === "quiet") L.star.layers = { n: 2, flash: s.cut === "flash" ? Math.max(0, Math.sin(Math.PI * clamp((t - 0.3) / 0.4, 0, 1))) : 0, collapse: 0 };
    else if (s.cut === "collapse") L.star.layers = { n, flash: smooth(0.75, 0.95, t) * (1 - smooth(0.95, 1, t)), collapse: smooth(0.35, 0.8, t) };
    else L.star.layers = { n: 1 + Math.min(n - 1, Math.floor((v.onion != null ? v.onion : t) * n)), flash: 0, collapse: 0 };
  }
  else if (sc === "nebula") { star(); const r0 = Math.max(200, R); L.nebula = { a: smooth(0, 0.2, t), r: lin ? lerp(r0 * 1.6, SIZES.nebula, t) : logLerp(r0 * 1.6, SIZES.nebula, Math.pow(t, 0.6)) }; L.hero = L.nebula.r * (tg.scope ? 3 : 1); L.band = "wide"; if (v.cooling) L.star.kind = "wd"; }
  else if (sc === "wd") { star({ kind: "wd" }); L.earth.a = 1; L.hero = R * 3.2; L.band = "wide"; }
  else if (sc === "supernova") { star({ a: 1 - smooth(0.04, 0.3, t), bright: 1 + 6 * (1 - smooth(0, 0.12, t)) * smooth(0, 0.02, t) }); const r = lin ? lerp(R * 1.3, SIZES.snShell, t) : logLerp(R * 1.3, SIZES.snShell, smooth(0, 1, t)); L.sn = { a: 1, r, ghost: 0 }; L.ns = { a: smooth(0.2, 0.5, t), beams: 0 }; L.hero = r; L.band = "wide"; }
  else if (sc === "ns") { L.ns = { a: 1, beams: 1 }; L.sn = { a: 1 - smooth(0, 0.35, t), r: SIZES.snShell * (1 + 0.2 * t), ghost: 0 }; L.hero = SIZES.ns * 7; L.band = "wide"; }   // tiny and white-hot: about 13 percent of the frame height, as in frame 3b
  else if (sc === "twopaths") {   // Tesla ruling (b): the star fades and shrinks toward the dark disk while a faint ghost shell expands round it
    star({ a: 1 - smooth(0.25, 0.95, t), bright: 1 - 0.6 * smooth(0.1, 0.9, t), R: R * (1 - 0.85 * smooth(0.1, 0.95, t)) }); L.sn = { a: smooth(0, 0.2, t) * (1 - 0.4 * smooth(0.85, 1, t)), r: R * (1.2 + 2.2 * smooth(0, 1, t)), ghost: 1 }; L.bh = { ...L.bh, a: smooth(0.6, 1, t) }; L.hero = R * 1.25; }
  else if (sc === "bh") { L.bh.a = 1; L.hero = L.bh.rs * 5; L.band = "wide"; }
  if (s.orbits) for (const p of s.orbits) if (ORBIT_AU[p]) L.orbits.push({ name: p, r: ORBIT_AU[p] * AU_RSUN });
  if (s.ref === "sunRing") L.rings.push({ r: 1, label: "the Sun's size" });
  if (s.ref === "msRing" && v.refR) L.rings.push({ r: v.refR, label: "its main-sequence size" });
  return L;
}

/** The smooth dolly (log10 of the frame radius, in Suns): a critically damped spring towards the nearest framing that keeps
 *  the hero inside its band, with a speed cap. Velocity is continuous, so it eases in and out and never jumps. */
export function bandTarget(Lf, heroR, band, k = 1) { const [lo, hi] = (FRAME[band] || FRAME.star).map((x) => x * k); const h = Math.log10(heroR); return clamp(Lf, h - Math.log10(hi), h - Math.log10(lo)); }
export function springStep(c, target, dt, vRef = 0) {
  // vRef: how fast the target itself is moving (a fast swell): tracking it removes the lag, so the star never balloons past the frame
  // a star bigger than its band pulls the camera back twice as briskly (Leo: the pull-back holds 40 to 50 percent)
  const w = FRAME.omega * (target > c.L + 0.05 ? 2 : 1); let a = w * w * (target - c.L) + 2 * w * (vRef - c.v); a = clamp(a, -FRAME.amax, FRAME.amax);   // capped acceleration too: it always eases in, even after a jump
  c.v += a * dt; c.v = clamp(c.v, -FRAME.vmax, FRAME.vmax); c.L += c.v * dt; return c;
}

/** One frame of the dolly towards a band target: feeds the target's own speed forward (a fast swell is tracked without lag),
 *  but a jump in the target (a new stage) is eased by the spring instead. Shared by the scene and the tests. */
export function dollyStep(cam, target, dt) {
  let vRef = 0; if (dt > 0 && cam.lastT != null) { const r = (target - cam.lastT) / dt; vRef = Math.abs(r) < 2 * FRAME.vmax ? clamp(r, -FRAME.vmax, FRAME.vmax) : 0; }
  cam.vRef = (cam.vRef || 0) + (vRef - (cam.vRef || 0)) * Math.min(1, dt * 30); cam.lastT = target; return springStep(cam, target, dt, cam.vRef);
}

// ---------------- GLSL ----------------
const NOISE = /* glsl */`
float h11(float p){ p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float h31(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float vn1(float x){ float i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(h11(i), h11(i + 1.0), f); }
float vn3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z); }
float fbm(vec3 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * vn3(p); p = p * 2.03 + 1.7; a *= 0.5; } return s; }
vec3 bleed(vec3 c){ float o = max(max(c.r, c.g), c.b) - 1.0; if (o > 0.0) c = min(c, vec3(1.0)) + o * 0.9; return min(c, vec3(1.0)); }
vec3 toLin(vec3 c){ return pow(max(c, vec3(0.0)), vec3(2.2)); }
vec3 toSrgb(vec3 c){ return pow(max(c, vec3(0.0)), vec3(1.0 / 2.2)); }
`;
const SPHERE_VERT = /* glsl */`
varying vec3 vObj; varying vec3 vVN; varying vec3 vVP;
void main(){ vObj = position; vec4 mv = modelViewMatrix * vec4(position, 1.0); vVP = mv.xyz; vVN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * mv; }`;
const STAR_FRAG = /* glsl */`
uniform sampler2D uA0; uniform sampler2D uA1; uniform sampler2D uA2; uniform sampler2D uB0; uniform sampler2D uB1; uniform sampler2D uB2;
uniform vec3 uW; uniform float uMixB; uniform vec2 uMode; uniform vec3 uKA; uniform vec3 uKB; uniform vec3 uBase; uniform vec3 uLimb; uniform float uLimbK; uniform float uAmp;
uniform float uBoilT; uniform float uBoil; uniform float uRot; uniform float uPxR; uniform float uAlpha; uniform float uBright;
uniform float uCut; uniform vec3 uCtr; uniform float uRadV; uniform vec3 uInside; uniform float uInk; uniform vec3 uCore; uniform float uCoreOn; uniform float uExpo; uniform float uCoreK; uniform vec3 uLdA; uniform vec3 uLdB; uniform float uCon; uniform vec3 uInLift;
varying vec3 vObj; varying vec3 vVN; varying vec3 vVP;
${NOISE}
vec3 tex3(sampler2D a, sampler2D b, sampler2D c, vec2 uv){ return uW.x * texture2D(a, uv).rgb + uW.y * texture2D(b, uv).rgb + uW.z * texture2D(c, uv).rgb; }
void main(){
  vec3 rel = vVP - (viewMatrix * vec4(uCtr, 1.0)).xyz;
  if (uCut > 0.5 && rel.x > 0.0 && rel.y > 0.0 && rel.z > 0.0) discard;   // cutaway: the octant facing the student is removed
  if (!gl_FrontFacing) { float d = length(rel) / max(uRadV, 1e-6); gl_FragColor = vec4(uInside * (0.78 + 0.22 * d), uAlpha); return; }
  vec3 n = normalize(vObj);
  vec2 uv = vec2(atan(n.x, n.z) / 6.2831853 + 0.5 + uRot, 1.0 - acos(clamp(n.y, -1.0, 1.0)) / 3.14159265);   // Leo's bakes: u = 0.5 faces +Z, seam at -Z, u grows toward +X; row 0 is +Y (TextureLoader flips Y, so v = 1 there)
  vec3 ta = tex3(uA0, uA1, uA2, uv), tb = tex3(uB0, uB1, uB2, uv);
  vec3 ca = uMode.x > 0.5 ? ta * uKA : uBase * (1.0 + uAmp * (ta.r - 0.55) * 1.3);
  vec3 cb = uMode.y > 0.5 ? tb * uKB : uBase * (1.0 + uAmp * (tb.r - 0.55) * 1.3);
  vec3 col = mix(ca, cb, uMixB);
  // Leo round 3: stroke contrast as a multiply only (pow of the stroke's brightness over the model colour), so the mean stays put
  if (uCon > 0.0) { float lb = max(dot(uBase, vec3(0.299, 0.587, 0.114)), 1e-3); col *= pow(max(dot(col, vec3(0.299, 0.587, 0.114)) / lb, 1e-3), uCon) / (1.0 + 0.6 * uCon * uCon); }
  float mu = clamp(dot(normalize(vVN), normalize(-vVP)), 0.0, 1.0);
  col *= mix(vec3(1.0), uLimb, pow(1.0 - mu, uLimbK));
  col *= vec3(1.0) + uInLift * (1.0 - smoothstep(0.18, 0.42, sqrt(max(0.0, 1.0 - mu * mu))));   // Leo round 3: the RSG's inner 30% lifted toward #F4C081
  if (uCoreOn > 0.5) {   // neutron star (LOOK-SPEC 3.4): I = 1 + 2.6 mu^3.2 on #95B1FF, white mixed in where it overflows, so the core is white-hot
    float lum = dot(ta, vec3(0.3333)); vec3 lin = toLin(uBase) * (1.0 + 0.16 * (lum - 0.5)) * (1.0 + uCoreK * pow(mu, 3.2)) * uBright;
    float o = max(max(lin.r, lin.g), lin.b) - 1.0; lin = mix(min(lin, vec3(1.0)), toLin(uCore), o > 0.0 ? 1.0 - exp(-o) : 0.0); col = toSrgb(lin);
  } else {   // emissive: exposure in linear light, the overflow bled equally into all channels (adds white, keeps the hue)
    float m1 = 1.0 - mu; vec3 lin = toLin(col) * max(vec3(0.0), 1.0 - uLdA * m1 - uLdB * m1 * m1) * uExpo * uBright; float o = max(max(lin.r, lin.g), lin.b) - 1.0; if (o > 0.0) lin = min(lin, vec3(1.0)) + o * 0.9; col = toSrgb(min(lin, vec3(1.0)));
  }
  // silhouette ink: 2 to 3 px, uneven and broken, boiling at 8 fps (held by Calm lines); the star's hue x 0.35, never black
  float r = sqrt(max(0.0, 1.0 - mu * mu)); float ang = atan(rel.y, rel.x); float bf = floor(uBoilT * 8.0) * uBoil;
  float px = 1.0 / max(uPxR, 1.0); float w = 2.5 * px * (0.55 + 0.9 * vn1(ang * 9.0 + bf * 3.7));
  float gap = step(0.3, vn1(ang * 5.3 + 11.0 + bf * 1.31));
  float ink = smoothstep(1.0 - w - px, 1.0 - w, r) * gap * uInk;
  col = mix(col, uBase * 0.35, ink);
  gl_FragColor = vec4(col, uAlpha);
}`;
const LAYER_FRAG = /* glsl */`
uniform vec3 uCol; uniform float uAlpha; uniform float uCut; uniform vec3 uCtr; uniform float uGlow; uniform float uBoilT; uniform float uBoil;
varying vec3 vObj; varying vec3 vVN; varying vec3 vVP;
${NOISE}
void main(){ vec3 rel = vVP - (viewMatrix * vec4(uCtr, 1.0)).xyz; if (uCut > 0.5 && rel.x > 0.0 && rel.y > 0.0 && rel.z > 0.0) discard;
  float bf = floor(uBoilT * 8.0) * uBoil; float n = fbm(normalize(vObj) * 4.0 + bf * 0.05);
  vec3 c = uCol * (gl_FrontFacing ? 0.92 : 0.78 + 0.25 * n); c = bleed(c * (1.0 + uGlow * 2.5));
  gl_FragColor = vec4(c, uAlpha); }`;
const SHELL_FRAG = /* glsl */`
uniform vec3 uCol; uniform vec3 uCol2; uniform float uAlpha; uniform float uBoilT; uniform float uBoil; uniform float uSeed; uniform float uRim; uniform float uDark; uniform float uLimbK; uniform float uSoft;
varying vec3 vObj; varying vec3 vVN; varying vec3 vVP;
${NOISE}
void main(){ float mu = abs(dot(normalize(vVN), normalize(-vVP))); float rim = mix(pow(1.0 - mu, uRim), 0.7 * ${LIMB_GLOW}, uSoft);   // uSoft 1: a broad limb glow, no outline
  float bf = floor(uBoilT * 8.0) * uBoil; vec3 q = normalize(vObj) * 3.2 + uSeed; float n = fbm(q + vec3(0.0, bf * 0.06, 0.0));
  float streak = smoothstep(0.42, 0.72, n); float a = (0.10 + 0.95 * rim * uLimbK) * (0.3 + 0.9 * streak) * uAlpha * mix(1.0, ${SOFT_EDGE}, uSoft);   // uLimbK 0: no bright limb (the 40 Sun ghost shell)
  vec3 c = mix(uCol, uCol2, smoothstep(0.35, 0.65, fbm(q * 0.7 + 5.0)));
  if (uDark > 0.5) { a = clamp(a * 1.6, 0.0, 0.9); gl_FragColor = vec4(c * a, a); } else gl_FragColor = vec4(c * a, a); }`;
const DISK_VERT = /* glsl */`varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const DISK_FRAG = /* glsl */`
uniform float uT; uniform float uIn; uniform float uAlpha; uniform float uBoilT; uniform float uBoil; uniform vec3 uC0; uniform vec3 uC1; uniform vec3 uC2; uniform vec3 uC3; varying vec2 vP;
${NOISE}
void main(){ float r = length(vP); if (r < uIn || r > 1.0) discard; float ang = atan(vP.y, vP.x);
  float a2 = ang - 1.6 * pow(max(r, 0.04), -1.5) * uT;   // Keplerian shear: inner gas laps the outer gas
  float bf = floor(uBoilT * 8.0) * uBoil;
  float streak = vn3(vec3(cos(a2) * 7.0, sin(a2) * 7.0, r * 46.0 + bf * 0.15)); float gaps = smoothstep(0.18, 0.4, vn1(r * 21.0 + 3.0));
  float lr = clamp(log(r / uIn) / log(1.0 / uIn), 0.0, 1.0);
  vec3 c = mix(mix(uC0, uC1, smoothstep(0.0, 0.35, lr)), mix(uC2, uC3, smoothstep(0.55, 1.0, lr)), smoothstep(0.25, 0.65, lr));
  c *= 0.75 + 0.45 * streak; float a = (0.5 + 0.5 * streak) * gaps * (1.0 - smoothstep(0.8, 1.0, r)) * smoothstep(uIn, uIn * 1.6, r) * uAlpha;
  gl_FragColor = vec4(c * a, a); }`;
const JET_FRAG = /* glsl */`
uniform vec3 uCol; uniform float uAlpha; uniform float uT; uniform float uBoilT; uniform float uBoil; uniform float uGain; varying vec3 vObj; varying vec3 vVN; varying vec3 vVP;
${NOISE}
void main(){ float bf = floor(uBoilT * 8.0) * uBoil; float y = clamp(vObj.y, 0.0, 1.0);
  float n = vn3(vec3(vObj.x * 9.0, vObj.y * 7.0 - uT * 2.4 - bf * 0.2, vObj.z * 9.0)); float a = (0.25 + 0.75 * smoothstep(0.35, 0.7, n)) * (1.0 - y) * smoothstep(0.0, 0.06, y) * uAlpha * uGain;
  gl_FragColor = vec4(uCol * a, a); }`;
// the bloom shell: a sphere around the star whose fragments measure how far their view ray passes from the star's centre, so the
// glow sits only OUTSIDE the limb (it never washes out the limb darkening) and is real 3D geometry, not a camera-facing card.
// mode 0: the spec's equal-bleed bloom, a disc blurred by four Gaussians (sigmas in radii), faded out by uFade radii;
// mode 1: compact objects, exponential falloffs in screen px plus a thin ring just off the edge (neutron star).
const BLOOM_FRAG = /* glsl */`
uniform vec3 uCtr; uniform float uRadV; uniform float uPxR; uniform vec3 uGlow; uniform vec3 uRingCol; uniform vec4 uS; uniform vec4 uW; uniform float uMode; uniform float uFade; uniform float uAlpha; uniform vec3 uRing;
varying vec3 vObj; varying vec3 vVN; varying vec3 vVP;
${NOISE}
float erfcA(float x){ float z = abs(x); float t = 1.0 / (1.0 + 0.5 * z);
  float y = t * exp(-z * z - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))));
  return x >= 0.0 ? y : 2.0 - y; }
void main(){ vec3 D = normalize(vVP); vec3 C = (viewMatrix * vec4(uCtr, 1.0)).xyz; float tt = dot(C, D); float d = length(C - D * tt) / max(uRadV, 1e-6) - 1.0; if (d < 0.0 || tt < 0.0) discard;
  float I = 0.0; vec3 lin;
  if (uMode < 0.5) { I = uW.x * 0.5 * erfcA(d / (uS.x * 1.41421356)) + uW.y * 0.5 * erfcA(d / (uS.y * 1.41421356)) + uW.z * 0.5 * erfcA(d / (uS.z * 1.41421356)) + uW.w * 0.5 * erfcA(d / (uS.w * 1.41421356));
    I *= 1.0 - smoothstep(uFade * 0.4, uFade, d); lin = toLin(uGlow) * I; }
  else { float dp = d * uPxR; I = uW.x * exp(-dp / uS.x) + uW.y * exp(-dp / uS.y) + uW.z * exp(-dp / uS.z); lin = toLin(uGlow) * I + toLin(uRingCol) * uRing.x * exp(-pow((dp - uRing.y) / uRing.z, 2.0)); }
  float o = max(max(lin.r, lin.g), lin.b) - 1.0; if (o > 0.0) lin = min(lin, vec3(1.0)) + o * 0.9;
  // added in linear light over the dark sky: encode(sky + glow) - encode(sky), so the faint tails stay faint
  vec3 sky = vec3(0.010, 0.012, 0.045); vec3 c = toSrgb(sky + min(lin, vec3(1.0)) * uAlpha) - toSrgb(sky); if (max(c.r, max(c.g, c.b)) < 0.003) discard; gl_FragColor = vec4(c, 0.0); }`;
const EARTH_FRAG = /* glsl */`
uniform vec3 uSun; uniform float uPxR; uniform float uAlpha; varying vec3 vObj; varying vec3 vVN; varying vec3 vVP;
${NOISE}
void main(){ vec3 n = normalize(vObj); float land = smoothstep(0.52, 0.56, fbm(n * 2.6 + 4.0)); vec3 c = mix(vec3(0.18, 0.37, 0.66), vec3(0.42, 0.52, 0.30), land);
  c = mix(c, vec3(0.94), smoothstep(0.62, 0.75, fbm(n * 5.0 + 9.0)) * 0.7); float l = clamp(dot(normalize(vVN), normalize(uSun)), 0.0, 1.0);
  c *= 0.18 + 0.9 * l; float mu = clamp(dot(normalize(vVN), normalize(-vVP)), 0.0, 1.0); float r = sqrt(1.0 - mu * mu);
  float ink = smoothstep(1.0 - 3.0 / max(uPxR, 1.0), 1.0 - 1.5 / max(uPxR, 1.0), r); c = mix(c, vec3(0.08, 0.09, 0.14), ink); gl_FragColor = vec4(c, uAlpha); }`;

const srgb = (T) => temperatureToSRGB(T).map((x) => clamp(x, 0, 1));
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);

/** Placeholder painted stroke texture (until Leo's bakes land): luminance only, the shader multiplies the star colour.
 *  Packed bright cells with darker lanes between them, then short ribbons along a curling tangent flow; each variant moves
 *  the cells a little (the boil). Width is stretched by 1/cos(latitude) so cells stay round on the sphere. */
export function paintPlaceholder(kind, variant, W = 1024, H = 512) {
  const c = document.createElement("canvas"); c.width = W; c.height = H; const g = c.getContext("2d"); if (!g) return c;
  let s = (kind === "coarse" ? 977 : kind === "smooth" ? 433 : 211) + variant * 7919; const R = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const cells = kind === "coarse" ? 46 : kind === "smooth" ? 260 : 1500, cell = kind === "coarse" ? 0.16 : kind === "smooth" ? 0.05 : 0.026;
  g.fillStyle = "rgb(92,92,92)"; g.fillRect(0, 0, W, H);   // the lanes
  let s0 = (kind === "coarse" ? 977 : 211) * 3; const R0 = () => { s0 = (s0 * 16807) % 2147483647; return s0 / 2147483647; };
  for (let i = 0; i < cells; i++) {
    const u = R0(), z = R0() * 2 - 1, lat = Math.asin(z); const jx = (R() - 0.5) * cell * 0.25, jy = (R() - 0.5) * cell * 0.25;
    const x = ((u + jx) % 1) * W, y = (0.5 - lat / Math.PI + jy) * H; const rr = cell * H * (0.55 + 0.5 * R0()) * (0.85 + 0.3 * R()); const sx = 1 / Math.max(0.12, Math.cos(lat));
    const v = 150 + Math.floor(R() * 90);
    for (const dx of [-W, 0, W]) { g.save(); g.translate(x + dx, y); g.scale(sx, 1); const gr = g.createRadialGradient(0, 0, 0, 0, 0, rr); gr.addColorStop(0, `rgb(${v},${v},${v})`); gr.addColorStop(0.72, `rgb(${v - 30},${v - 30},${v - 30})`); gr.addColorStop(1, "rgba(92,92,92,0)"); g.fillStyle = gr; g.beginPath(); g.arc(0, 0, rr, 0, Math.PI * 2); g.fill(); g.restore(); }
  }
  // ribbons along the flow field
  const n = kind === "coarse" ? 900 : kind === "smooth" ? 500 : 2600; g.lineCap = "round";
  for (let i = 0; i < n; i++) {
    let x = R() * W, y = R() * H; const lat = (0.5 - y / H) * Math.PI; const sx = 1 / Math.max(0.15, Math.cos(lat)); const len = (kind === "coarse" ? 40 : 12) * (0.6 + R());
    const v = R() < 0.35 ? 60 + Math.floor(R() * 30) : 175 + Math.floor(R() * 70); g.strokeStyle = `rgba(${v},${v},${v},${0.25 + 0.35 * R()})`; g.lineWidth = (kind === "coarse" ? 5 : 2) * (0.6 + R());
    g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 6; k++) { const a = Math.sin(x * 0.013 + variant) * 2.1 + Math.cos(y * 0.021) * 1.7; x += Math.cos(a) * len / 6 * sx; y += Math.sin(a) * len / 6; g.lineTo(x, y); } g.stroke();
  }
  return c;
}

export class LifeWorld {
  constructor(THREE, uni, scenes, base = import.meta.url) {
    const T = THREE; this.T = T; this.uni = uni; this.scenes = scenes; this.base = base; this.kind = "life"; this.centered = true; this.strokes = 0; this.chips = [];
    this.root = new T.Group(); this.root.name = "life_world"; this.cam = { L: 0, v: 0 }; this.fresh = true; this.radius = 0.4; this.camDist = 6;
    // locked: the journey (sl-main) uses the three locked scale regimes and keeps every word on the panel (this.info); COMPARE's two lives keep the dolly and their labels
    this.locked = false; this.regime = null; this.lockKey = null; this.lockL = null; this.push = 0; this.drop = 0; this.info = null; this._off = new T.Vector3();
    this.fade = {}; this.texCache = {}; this.manifest = null; this.models = {};
    const ph = this.placeholderTex(); this.texSet = { A: { name: "sun", tex: ph.fine }, B: { name: "sun", tex: ph.fine }, mix: 1 };
    // the star
    const su = { uA0: { value: ph.fine[0] }, uA1: { value: ph.fine[1] }, uA2: { value: ph.fine[2] }, uB0: { value: ph.fine[0] }, uB1: { value: ph.fine[1] }, uB2: { value: ph.fine[2] },
      uW: { value: new T.Vector3(1, 0, 0) }, uMixB: { value: 0 }, uMode: { value: new T.Vector2(0, 0) }, uKA: { value: new T.Vector3(1, 1, 1) }, uKB: { value: new T.Vector3(1, 1, 1) }, uBase: { value: new T.Color(1, 0.945, 0.918) }, uLimb: { value: new T.Vector3(0.89, 0.87, 0.84) }, uLimbK: { value: 1.6 }, uAmp: { value: 0.5 },
      uBoilT: uni.uBoilT, uBoil: uni.uBoil, uRot: { value: 0 }, uPxR: { value: 200 }, uAlpha: { value: 1 }, uBright: { value: 1 }, uCut: { value: 0 }, uCtr: { value: new T.Vector3() }, uRadV: { value: 1 }, uInside: { value: new T.Color(0.9, 0.6, 0.3) }, uInk: { value: 1 }, uCore: { value: new T.Color(...hex("#F1F2F7")) }, uCoreOn: { value: 0 }, uExpo: { value: 1 }, uCoreK: { value: GLOW.ns.core }, uLdA: { value: new T.Vector3() }, uLdB: { value: new T.Vector3() }, uCon: { value: 0 }, uInLift: { value: new T.Vector3() } };
    this.starMat = new T.ShaderMaterial({ vertexShader: SPHERE_VERT, fragmentShader: STAR_FRAG, uniforms: su, side: T.DoubleSide });
    this.star = new T.Mesh(new T.SphereGeometry(1, 96, 64), this.starMat); this.star.name = "star_sphere"; this.star.renderOrder = 10; this.root.add(this.star);
    // cutaway layers (nested spheres, not to scale)
    this.layers = ONION.map(([name, col], i) => { const m = new T.Mesh(new T.SphereGeometry(1, 48, 32), new T.ShaderMaterial({ vertexShader: SPHERE_VERT, fragmentShader: LAYER_FRAG, side: T.DoubleSide,
      uniforms: { uCol: { value: new T.Color(...hex(col)) }, uAlpha: { value: 1 }, uCut: { value: 1 }, uCtr: su.uCtr, uGlow: { value: 0 }, uBoilT: uni.uBoilT, uBoil: uni.uBoil } })); m.name = "layer_" + name; m.renderOrder = 9; m.visible = false; this.root.add(m); return m; });
    // the 3D quill overlay (sl-quill.js): surface quills turn with the star; halo, rim and wind quills stand around it and do not.
    // All of it is stroke geometry rooted on the sphere: no camera-facing card anywhere (Dimitry, round 13)
    this.qSurf = quillMesh(T, buildQuillSurface(21), uni, 11); this.qSurf.name = "quill_surface"; this.qSurf.scale.setScalar(1.004); this.star.add(this.qSurf);
    this.qG = new T.Group(); this.qG.name = "quill_overlay"; this.root.add(this.qG);
    this.qRim = quillMesh(T, buildQuillRim(29), uni, 13); this.qRim.name = "quill_rim"; this.qG.add(this.qRim);
    // limb pieces live in the limb plane (the group's +z is turned to the viewer each frame, as the labels are), so tangent
    // strokes stay tangent and the prominence stays rooted on the visible limb; every piece is 3D ribbon geometry with depth
    this.limbG = new T.Group(); this.limbG.name = "limb_overlay"; this.root.add(this.limbG);
    this.qHalo = quillMesh(T, buildQuillHalo(23), uni, 12); this.qHalo.name = "quill_halo";
    this.qWind = quillMesh(T, buildQuillWind(31), uni, 12); this.qWind.name = "quill_wind";
    this.promSun = quillMesh(T, buildProminence(43), uni, 12); this.promSun.name = "prominence_halpha"; this.promSun.material.uniforms.uBase.value.setRGB(...hex("#FF5A6A")); this.promSun.material.uniforms.uBase2.value.setRGB(...hex("#FF7A8E"));
    this.wisps = quillMesh(T, buildWisps(47), uni, 12, true); this.wisps.name = "rsg_wisps"; this.wisps.material.uniforms.uBase.value.setRGB(...srgb(3000)); this.wisps.material.uniforms.uBase2.value.setRGB(...srgb(3400));
    this.limbG.add(this.qHalo, this.qWind, this.promSun, this.wisps);
    // the bloom shell (equal-bleed glow outside the limb), one for the star (and the neutron star) and one for the black hole
    this.bloom = this.bloomMesh(); this.bloom.name = "bloom_shell"; this.root.add(this.bloom);
    this.buildProtostar(); this.buildNebula(); this.buildRemnant(); this.buildPulsar(); this.buildLens(); this.buildEarth(); this.buildWinds(); this.buildOrbits();
    this.ready = this.loadManifest().then(() => { const have = (this.manifest && this.manifest.models) || [];
      for (const name of Object.keys(MODEL_FILES)) if (have.includes(name)) loadModel(name, base).then((sc) => { if (sc) this.attachModel(name, sc); }); });
    this.holders = { protostar: this.proto.g, planetary_nebula: this.neb.g, supernova_remnant: this.rem.g, pulsar_beams: this.pulsar.g };
  }
  /** Drop in a sculpted GLB: each named node is attached at the placeholder node of the same name (so it follows that piece's
   *  size and fade), and the placeholder's own surface is hidden. Nodes are authored at unit radius about core_anchor. */
  attachModel(name, scene) {
    if (name === "protostar") return this.attachProtostar(scene);
    if (name === "planetary_nebula") return this.attachNebula(scene);
    if (name === "supernova_remnant") return this.attachRemnant(scene);
    if (name === "blackhole_disk") return this.attachBlackHole(scene);
    if (name === "pulsar_beams") return this.attachPulsar(scene);
    const holder = this.holders[name]; if (!holder) return 0; let n = 0;
    for (const node of MODEL_NODES[name]) { if (node === "core_anchor" || node === "spin_axis") continue; const src = scene.getObjectByName(node), dst = holder.getObjectByName(node); if (!src || !dst) continue;
      const c = src.clone(true); c.position.set(0, 0, 0); c.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); o.material.toneMapped = false; o.material.transparent = true; o.material.depthWrite = false; o.userData.sculpt = true; } });
      if (dst.material) dst.material.visible = false; dst.traverse((o) => { if (o !== dst && o.material && !o.userData.sculpt) o.material.visible = false; }); dst.add(c); n++; }
    holder.userData.sculpted = n > 0; return n;
  }
  /** Angelo's protostar (v3.5): cloud_shell, disk, jet_n, jet_s keep their authored shapes about core_anchor (our star goes there).
   *  Each node is scaled on its own (disk and jets by the disk radius, the cloud so its 1.6 edge meets the cloud radius), the mask
   *  material alpha-tests at 0.5 and writes depth, the blend material never writes depth and draws after the disk. */
  attachProtostar(scene) {
    const T = this.T, P = this.proto; const hold = new T.Group(); hold.name = "protostar_sculpt"; P.g.add(hold); P.sculpt = {};
    for (const node of ["cloud_shell", "disk", "jet_n", "jet_s"]) { const src = scene.getObjectByName(node); if (!src) continue; const c = src.clone(true); c.position.set(0, 0, 0); c.quaternion.identity(); c.scale.setScalar(1); const mats = [];
      c.traverse((o) => { if (!o.isMesh) return; const m = o.material.clone(); m.toneMapped = false; const blend = /blend/i.test(m.name) || m.transparent;
        if (blend) { m.transparent = true; m.depthWrite = false; o.renderOrder = 13; } else { m.alphaTest = 0.5; m.transparent = false; m.depthWrite = true; o.renderOrder = 9; }
        m.userData.blend = blend; o.material = m; o.userData.sculpt = true; mats.push(m); });
      hold.add(c); P.sculpt[node] = { o: c, mats }; }
    if (!Object.keys(P.sculpt).length) { P.g.remove(hold); P.sculpt = null; return 0; }
    P.shell.children.forEach((m) => { m.material.visible = false; }); P.disk.material.visible = false; P.jetMat.visible = false;
    const L = new T.TextureLoader(); P.atlas = MODEL_ATLAS.protostar.map((f) => { const t = L.load(new URL(MODEL_BASE + f, this.base).href); t.flipY = false; t.colorSpace = T.SRGBColorSpace; return t; });
    P.g.userData.sculpted = true; return Object.keys(P.sculpt).length;
  }
  /** Angelo's planetary nebula (v6.1): shell_inner, shell_outer, halo and the core_anchor children, all at one scale (unit = the
   *  mid-outer radius, our nebula radius). pn_additive draws additive with no depth write (so teal over red reads pink-white, never
   *  muddy); pn_core is a normal blend. Our white dwarf sphere stays at core_anchor; the placeholder shells hide. */
  attachNebula(scene) {
    const T = this.T, N = this.neb; const hold = new T.Group(); hold.name = "planetary_nebula_sculpt"; N.g.add(hold); const mats = [];
    for (const node of ["shell_inner", "shell_outer", "halo", "core_anchor"]) { const src = scene.getObjectByName(node); if (!src) continue; const c = src.clone(true); c.position.set(0, 0, 0);
      c.traverse((o) => { if (!o.isMesh) return; const m = o.material.clone(); m.toneMapped = false; m.transparent = true; m.depthWrite = false; m.side = T.DoubleSide;
        const add = /additive/i.test(m.name); if (add) { m.blending = T.AdditiveBlending; applyAdditiveColorClamp(m); } m.userData.base = m.opacity; o.renderOrder = 13; o.material = m; o.userData.sculpt = true; mats.push(m); });
      hold.add(c); }
    if (!mats.length) { N.g.remove(hold); return 0; }
    N.parts.forEach((m) => { m.material.visible = false; }); N.sculpt = { hold, mats };
    const L = new T.TextureLoader(); N.atlas = MODEL_ATLAS.planetary_nebula.map((f) => { const t = L.load(new URL(MODEL_BASE + f, this.base).href); t.flipY = false; t.colorSpace = T.SRGBColorSpace; return t; });
    N.g.userData.sculpted = true; return mats.length;
  }
  /** Angelo's supernova remnant (v3.3): filaments, shock_shell, halo_shell and core_anchor, all at one scale (unit = the
   *  shock radius, our remnant radius). snr_additive draws additive with no depth write, a colour clamp at 1, and a fresnel
   *  limb (face 0.15, power 1.5). ns_core is hidden: we draw our own neutron star. The placeholder shells hide. */
  attachRemnant(scene) {
    const T = this.T, R = this.rem; const hold = new T.Group(); hold.name = "supernova_remnant_sculpt"; R.g.add(hold); const mats = [];
    for (const node of MODEL_NODES.supernova_remnant) { const src = scene.getObjectByName(node); if (!src) continue; const c = src.clone(true); c.position.set(0, 0, 0);
      c.traverse((o) => { if (o.name === "ns_core" || (o.material && /snr_core/i.test(o.material.name))) { o.visible = false; return; }   // we draw our own neutron star
        if (!o.isMesh) return; const m = o.material.clone(); m.toneMapped = false; m.transparent = true; m.depthWrite = false; m.side = T.DoubleSide;
        const add = /snr_additive/i.test(m.name) || /additive/i.test(m.name); if (add) { m.blending = T.AdditiveBlending; applySnrFresnelLimb(m); }
        m.userData.base = m.opacity; o.renderOrder = 14; o.material = m; o.userData.sculpt = true; mats.push(m); });
      hold.add(c); }
    if (!mats.length) { R.g.remove(hold); return 0; }
    [R.shock, R.fil, R.body, R.halo].forEach((m) => { if (m && m.material) m.material.visible = false; }); R.sculpt = { hold, mats };
    const L = new T.TextureLoader(); R.atlas = MODEL_ATLAS.supernova_remnant.map((f) => { const t = L.load(new URL(MODEL_BASE + f, this.base).href); t.flipY = false; t.colorSpace = T.SRGBColorSpace; return t; });
    R.g.userData.sculpted = true; this.attachFarRemnant(scene); return mats.length;
  }
  /** Cheap swap: the faint 'not to scale' remnant behind the 15 Sun neutron star uses the same SNR GLB. */
  attachFarRemnant(scene) {
    const T = this.T, P = this.pulsar; if (!P || !P.rem || P.remSculpt) return 0; const hold = new T.Group(); hold.name = "ns_remnant_sculpt"; const mats = [];
    for (const node of MODEL_NODES.supernova_remnant) { const src = scene.getObjectByName(node); if (!src) continue; const c = src.clone(true); c.position.set(0, 0, 0);
      c.traverse((o) => { if (o.name === "ns_core" || (o.material && /snr_core/i.test(o.material.name))) { o.visible = false; return; }
        if (!o.isMesh) return; const m = o.material.clone(); m.toneMapped = false; m.transparent = true; m.depthWrite = false; m.side = T.DoubleSide;
        const add = /snr_additive/i.test(m.name) || /additive/i.test(m.name); if (add) { m.blending = T.AdditiveBlending; applySnrFresnelLimb(m); }
        m.userData.base = m.opacity; o.renderOrder = 3; o.material = m; o.userData.sculpt = true; mats.push(m); });
      hold.add(c); }
    if (!mats.length) return 0;
    if (P.rem.userData.fil && P.rem.userData.fil.material) P.rem.userData.fil.material.visible = false;
    if (P.rem.userData.rim && P.rem.userData.rim.material) P.rem.userData.rim.material.visible = false;
    P.rem.add(hold); P.remSculpt = { hold, mats }; return mats.length;
  }
  /** Angelo's black hole (v1.3): disk (the 1.50 cool bleed shell, not an accretion disk), photon_ring, core_anchor
   *  with an opaque #02030A shadow, and horizon_annotation. Additive shells use the v1.3 limb term, not the SNR fresnel.
   *  Placeholder surfaces hide. The shadow is never made transparent. */
  attachBlackHole(scene) {
    const T = this.T, B = this.bh; const hold = new T.Group(); hold.name = "blackhole_disk_sculpt"; B.g.add(hold); const mats = []; let horizon = null, shadow = null;
    const L = new T.TextureLoader(); const atlas = MODEL_ATLAS.blackhole_disk.map((f) => { const t = L.load(new URL(MODEL_BASE + f, this.base).href); t.flipY = false; t.wrapS = T.RepeatWrapping; t.colorSpace = T.NoColorSpace; return t; });
    for (const node of MODEL_NODES.blackhole_disk) { const src = scene.getObjectByName(node); if (!src) continue; const c = src.clone(true); c.position.set(0, 0, 0);
      c.traverse((o) => {
        if (!o.isMesh) return;
        if (o.geometry) o.geometry = o.geometry.clone();
        const matName = (o.material && o.material.name) || "";
        if (o.name === "shadow" || /bh_shadow/i.test(matName)) {
          const m = o.material.clone(); m.toneMapped = false; m.transparent = false; m.opacity = 1; m.depthWrite = true; m.depthTest = true; m.color = new T.Color(0x02030A);
          o.material = m; o.userData.sculpt = true; o.userData.bhShadow = true; shadow = o; return;
        }
        if (o.name === "horizon_annotation" || /bh_horizon/i.test(matName)) {
          const m = o.material.clone(); m.toneMapped = false; m.transparent = true; m.opacity = 0.5; m.color = new T.Color(0xBFD4F5); m.depthTest = false; m.depthWrite = false; m.side = T.DoubleSide; m.vertexColors = !!o.geometry.getAttribute("color");
          o.material = m; o.userData.sculpt = true; o.userData.bhHorizon = true; o.renderOrder = 20; horizon = o; return;
        }
        const ring = o.name === "photon_ring" || /bh_ring/i.test(matName);
        const bleed = o.name === "disk" || /bh_bleed/i.test(matName);
        if (!ring && !bleed) return;
        bhEnsureRadialNormals(T, o.geometry);
        const col = o.geometry && o.geometry.getAttribute("color"); let hasCol = !!col;
        if (col && col.itemSize === 3) { const n = col.count, a = new Float32Array(n * 4); for (let i = 0; i < n; i++) { a[i * 4] = col.getX(i); a[i * 4 + 1] = col.getY(i); a[i * 4 + 2] = col.getZ(i); a[i * 4 + 3] = 1; } o.geometry.setAttribute("color", new T.BufferAttribute(a, 4)); }
        const map = (atlas && atlas[0]) || (o.material && o.material.map) || null;
        const sm = bhLimbMaterial(T, { kind: ring ? "ring" : "bleed", map, vertexColors: hasCol });
        o.material = sm; o.renderOrder = ring ? 15 : 14; o.userData.sculpt = true; mats.push(sm);
      });
      hold.add(c); }
    if (!mats.length && !shadow) { B.g.remove(hold); return 0; }
    [B.shadow, B.ring, B.glow, B.disk, B.horizon].forEach((m) => { if (!m) return; m.visible = false; if (m.material) m.material.visible = false; });
    B.sculpt = { hold, mats, horizon, shadow }; B.atlas = atlas; B.g.userData.sculpted = true; return mats.length;
  }
  /** Angelo's pulsar (v1.3): clone pulsar_rig so mag_tilt keeps its 30 deg tilt. Spin only the rig around +Y.
   *  ns_core is opaque and writes depth. Beams, field_lines, glow and spin_axis are additive, depthTest on, depthWrite off, RGB clamp at 1.
   *  Every primitive already has NORMAL, so the BH radial-normal patch is not applied unless a primitive is truly missing them.
   *  When the sculpt attaches, our own NS sphere hides so it does not double up with ns_core. The placeholder still draws if the GLB is absent. */
  attachPulsar(scene) {
    const T = this.T, P = this.pulsar; const src = scene.getObjectByName("pulsar_rig") || scene;
    const hold = src.clone(true); hold.name = "pulsar_rig"; hold.position.set(0, 0, 0);
    const mats = []; let axis = null, core = null, patchedNormals = 0;
    const L = new T.TextureLoader(); const atlas = MODEL_ATLAS.pulsar_beams.map((f) => { const t = L.load(new URL(MODEL_BASE + f, this.base).href); t.flipY = false; t.wrapS = T.RepeatWrapping; t.colorSpace = T.NoColorSpace; return t; });
    hold.traverse((o) => {
      if (!o.isMesh) return;
      if (o.geometry) o.geometry = o.geometry.clone();
      if (o.geometry && !o.geometry.getAttribute("normal")) { bhEnsureRadialNormals(T, o.geometry); patchedNormals++; }
      const col = o.geometry && o.geometry.getAttribute("color"); let hasCol = !!col;
      if (col && col.itemSize === 3) { const n = col.count, a = new Float32Array(n * 4); for (let i = 0; i < n; i++) { a[i * 4] = col.getX(i); a[i * 4 + 1] = col.getY(i); a[i * 4 + 2] = col.getZ(i); a[i * 4 + 3] = 1; } o.geometry.setAttribute("color", new T.BufferAttribute(a, 4)); }
      const matName = (o.material && o.material.name) || "";
      let kind = null;
      if (/pulsar_ns_glow/i.test(matName)) kind = "glow";
      else if (/pulsar_ns_core/i.test(matName) || o.name === "ns_core") kind = "core";
      else if (/pulsar_beams/i.test(matName) || o.name === "beams") kind = "beam";
      else if (/pulsar_field/i.test(matName) || o.name === "field_lines") kind = "field";
      else if (/pulsar_spin_axis/i.test(matName) || o.name === "spin_axis") kind = "axis";
      else return;
      const useCol = hasCol && (kind === "beam" || kind === "field");
      const map = (atlas && atlas[0]) || (o.material && o.material.map) || null;
      const sm = pulsarMaterial(T, { kind, map, vertexColors: useCol });
      o.material = sm; o.userData.sculpt = true; o.renderOrder = kind === "core" ? 10 : kind === "glow" ? 12 : kind === "field" ? 15 : kind === "beam" ? 16 : 20;
      if (kind === "core") core = o; if (kind === "axis") axis = o; mats.push(sm);
    });
    if (!mats.length) return 0;
    if (P.rig) P.rig.visible = false;
    P.g.add(hold); P.sculpt = { hold, mats, axis, core, patchedNormals }; P.atlas = atlas; P.g.userData.sculpted = true; return mats.length;
  }
  bloomMesh() { const T = this.T; const m = new T.Mesh(new T.SphereGeometry(1, 64, 40), new T.ShaderMaterial({ vertexShader: SPHERE_VERT, fragmentShader: BLOOM_FRAG, transparent: true, depthWrite: false, depthTest: true, premultipliedAlpha: true, blending: T.AdditiveBlending,
    uniforms: { uCtr: { value: new T.Vector3() }, uRadV: { value: 1 }, uPxR: { value: 100 }, uGlow: { value: new T.Color(1, 1, 1) }, uRingCol: { value: new T.Color(...hex("#C8D8FF")) }, uS: { value: new T.Vector4() }, uW: { value: new T.Vector4() }, uMode: { value: 0 }, uFade: { value: 0.6 }, uAlpha: { value: 1 }, uRing: { value: new T.Vector3(0, 0, 1) } } }));
    m.renderOrder = 11; m.frustumCulled = false; m.visible = false; return m; }
  /** Set a bloom shell: g is a GLOW entry, col the glow colour (sRGB), ctr the world-space centre, radV the view radius, pxR px per radius. */
  setBloom(m, g, col, a, ctr, radV, pxR, scale) { const u = m.material.uniforms; u.uMode.value = g.mode; u.uS.value.set(...g.s); u.uW.value.set(...g.w); u.uFade.value = g.fade || 0.6; u.uGlow.value.setRGB(...col); u.uAlpha.value = a; u.uCtr.value.copy(ctr); u.uRadV.value = radV; u.uPxR.value = Math.max(pxR, 0.5);
    u.uRing.value.set(g.ring ? g.ring[0] : 0, 0.016 * pxR, g.ring ? g.ring[1] : 1); const ext = g.mode ? 1 + Math.min(40, 3.2 * g.s[2] / Math.max(pxR, 0.5)) : g.ext; m.scale.setScalar(scale * Math.max(ext, 1.02)); m.visible = a > 0.01; }   // the shell sits at least 2 percent out, so a huge star's faceted shell never dips inside the limb
  /** A gallery tile star (round 14): a real sphere with the same painted star shader, Leo's bake (tinted to the model colour)
   *  and the same bloom shell as the life, so the gallery shows our own 3D stars, never a flat card. rModel is its radius in Suns. */
  tileStar(teff, rModel) {
    const T = this.T; const ph = this.placeholderTex(); const name = starTex(teff, rModel, "star"); const p0 = this.phFor(name); const base = srgb(teff);
    const u = { uA0: { value: p0[0] }, uA1: { value: p0[1] }, uA2: { value: p0[2] }, uB0: { value: p0[0] }, uB1: { value: p0[1] }, uB2: { value: p0[2] }, uW: { value: new T.Vector3(1, 0, 0) }, uMixB: { value: 0 }, uMode: { value: new T.Vector2(0, 0) },
      uKA: { value: new T.Vector3(1, 1, 1) }, uKB: { value: new T.Vector3(1, 1, 1) }, uBase: { value: new T.Color(...base) }, uLimb: { value: new T.Vector3(1, 1, 1) }, uLimbK: { value: 1 }, uAmp: { value: 0.55 }, uBoilT: this.uni.uBoilT, uBoil: this.uni.uBoil,
      uRot: { value: 0 }, uPxR: { value: 100 }, uAlpha: { value: 1 }, uBright: { value: 1 }, uCut: { value: 0 }, uCtr: { value: new T.Vector3() }, uRadV: { value: 1 }, uInside: { value: new T.Color(...base) }, uInk: { value: 1 }, uCore: { value: new T.Color(...hex("#F1F2F7")) }, uCoreOn: { value: 0 },
      uExpo: { value: 1.0 },   /* Tesla round 3: gallery stars show the blackbody colour of their model temperature, so no overexposure toward white */ uCoreK: { value: GLOW.ns.core }, uLdA: { value: new T.Vector3(...LIMB_QUAD.a) }, uLdB: { value: new T.Vector3(...LIMB_QUAD.b) }, uCon: { value: 0 }, uInLift: { value: new T.Vector3() } };
    if (teff < 4600) { u.uLdA.value.set(0.5, 0.5, 0.5); u.uLdB.value.set(0.15, 0.15, 0.15); }
    const mesh = new T.Mesh(new T.SphereGeometry(1, 64, 40), new T.ShaderMaterial({ vertexShader: SPHERE_VERT, fragmentShader: STAR_FRAG, uniforms: u })); mesh.name = "tile_star"; mesh.renderOrder = 10;
    const bloom = this.bloomMesh(); bloom.name = "tile_bloom"; const g = new T.Group(); g.name = "gallery_tile"; g.add(mesh, bloom);
    const ctr = new T.Vector3(); const tile = { g, mesh, bloom, name, base, tex: null };
    /** radV: the sphere's radius in view units; pxR: its radius on screen in px. The centre is read in world space; the shader turns it into each eye's view space. */
    tile.update = (radV, pxR, time = 0, alpha = 1, bright = 1) => {
      if (!tile.tex && this.manifest) { const t = this.starTextures(name, "1k"); tile.tex = t;
        if (t.mode) { ["uA0", "uA1", "uA2"].forEach((k, i) => { u[k].value = t.tex[i]; }); ["uB0", "uB1", "uB2"].forEach((k, i) => { u[k].value = t.tex[i]; }); u.uMode.value.set(1, 1); const kk = base.map((b, i) => Math.min(1.1, b / Math.max(0.05, t.mean ? t.mean[i] : b))); u.uKA.value.set(...kk); u.uKB.value.set(...kk); } }
      if (this.uni.uBoil.value > 0.5) { const bt = (this.uni.uBoilT.value || 0) * 8, f = Math.floor(bt), fr = bt - f; const w = [0, 0, 0]; w[f % 3] = 1 - fr; w[(f + 1) % 3] += fr; u.uW.value.set(...w); } else u.uW.value.set(1, 0, 0);
      mesh.updateMatrixWorld(); ctr.setFromMatrixPosition(mesh.matrixWorld); u.uCtr.value.copy(ctr); u.uRadV.value = radV; u.uPxR.value = pxR; u.uInk.value = 0; u.uRot.value = time * 0.006; u.uAlpha.value = alpha; u.uBright.value = bright;   // Leo round 3: no dark ink rim on the gallery spheres, only the hero stars' soft halo
      this.setBloom(bloom, GLOW.sun, base, alpha * Math.min(1, bright * 1.15), ctr, radV, pxR, 1); };
    return tile;
  }
  placeholderTex() {
    const T = this.T; if (this.ph) return this.ph; const mk = (kind) => [0, 1, 2].map((v) => { const cv = typeof document !== "undefined" ? paintPlaceholder(kind, v) : null; const t = cv ? new T.CanvasTexture(cv) : new T.DataTexture(new Uint8Array([140, 140, 140, 255]), 1, 1); t.wrapS = T.RepeatWrapping; t.needsUpdate = true; return t; });
    this.ph = { fine: mk("fine"), coarse: mk("coarse"), smooth: mk("smooth") }; return this.ph;
  }
  phFor(name) { return name === "rsg" || name === "rg" ? this.ph.coarse : name === "zams15" ? this.ph.smooth : this.ph.fine; }
  async loadManifest() { try { const r = await fetch(new URL("tex/manifest.json", this.base).href); this.manifest = r.ok ? await r.json() : { textures: [] }; } catch (e) { this.manifest = { textures: [] }; } }
  /** Leo's bake for a star at a level, or the placeholder. Returns { tex: [3], mode } (mode 1: colour texture). */
  starTextures(name, lvl) {
    const have = this.manifest && this.manifest.textures || []; const full = (l) => [1, 2, 3].every((v) => have.includes(texName(name, v, l)));
    if (!full(lvl)) { const other = lvl === "2k" ? "1k" : "2k"; if (!full(other)) return { tex: this.phFor(name), mode: 0 }; lvl = other; }   // only one level baked so far: use it
    const key = name + lvl; if (!this.texCache[key]) { const T = this.T; const loader = new T.TextureLoader(); this.texCache[key] = [1, 2, 3].map((v) => { const t = loader.load(new URL("tex/" + texName(name, v, lvl), this.base).href); t.colorSpace = T.NoColorSpace; t.wrapS = T.RepeatWrapping; return t; }); }
    return { tex: this.texCache[key], mode: 1, mean: (this.manifest.means || {})[name] || null };
  }
  shellMat(c1, c2, { seed = 0, rim = 2.2, dark = 0, additive = true } = {}) {
    const T = this.T; return new T.ShaderMaterial({ vertexShader: SPHERE_VERT, fragmentShader: SHELL_FRAG, transparent: true, depthWrite: false, side: T.DoubleSide, premultipliedAlpha: true,
      blending: additive ? T.AdditiveBlending : T.NormalBlending, uniforms: { uCol: { value: new T.Color(...hex(c1)) }, uCol2: { value: new T.Color(...hex(c2)) }, uAlpha: { value: 1 }, uBoilT: this.uni.uBoilT, uBoil: this.uni.uBoil, uSeed: { value: seed }, uRim: { value: rim }, uLimbK: { value: 1 }, uSoft: { value: 0 }, uDark: { value: dark } } });
  }
  jetMat(col) { const T = this.T; return new T.ShaderMaterial({ vertexShader: SPHERE_VERT, fragmentShader: JET_FRAG, transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, uniforms: { uCol: { value: new T.Color(...hex(col)) }, uAlpha: { value: 1 }, uT: { value: 0 }, uBoilT: this.uni.uBoilT, uBoil: this.uni.uBoil, uGain: { value: 0.8 } } }); }
  /** protostar.glb placeholder: cloud_shell (nested alpha shells), disk, jet_n, jet_s, core_anchor. */
  buildProtostar() {
    const T = this.T; const g = new T.Group(); g.name = "protostar"; const shell = new T.Group(); shell.name = "cloud_shell";
    [1, 0.82, 0.64].forEach((k, i) => { const m = new T.Mesh(new T.SphereGeometry(k, 48, 32), this.shellMat(i === 2 ? "#6A4E7A" : "#40325E", "#8A5A6A", { seed: i * 3.1, rim: 1.4, dark: 1, additive: false })); m.renderOrder = 4 + i; shell.add(m); });
    const disk = new T.Mesh(new T.RingGeometry(0.03, 1, 160, 8), new T.ShaderMaterial({ vertexShader: DISK_VERT, fragmentShader: DISK_FRAG, transparent: true, depthWrite: false, side: T.DoubleSide, premultipliedAlpha: true,
      uniforms: { uT: { value: 0 }, uIn: { value: 0.03 }, uAlpha: { value: 1 }, uBoilT: this.uni.uBoilT, uBoil: this.uni.uBoil, uC0: { value: new T.Color(...hex("#FFDCB8")) }, uC1: { value: new T.Color(...hex("#E9B98A")) }, uC2: { value: new T.Color(...hex("#C98E62")) }, uC3: { value: new T.Color(...hex("#8E5C46")) } } }));
    disk.name = "disk"; disk.rotation.x = -Math.PI / 2; disk.renderOrder = 8;
    const jg = new T.CylinderGeometry(0.1, 0.012, 1, 24, 8, true); jg.translate(0, 0.5, 0); const jm = this.jetMat("#FF7A8E");
    const jn = new T.Mesh(jg, jm); jn.name = "jet_n"; const js = new T.Mesh(jg, jm); js.name = "jet_s"; js.rotation.z = Math.PI; jn.renderOrder = js.renderOrder = 12;
    const anchor = new T.Object3D(); anchor.name = "core_anchor"; g.add(shell, disk, jn, js, anchor); this.root.add(g);
    this.proto = { g, shell, disk, jets: [jn, js], jetMat: jm };
  }
  /** planetary_nebula.glb placeholder: shell_inner ([O III] teal), shell_outer (H-alpha), halo. */
  buildNebula() { const T = this.T; const g = new T.Group(); g.name = "planetary_nebula";
    const inner = new T.Mesh(new T.SphereGeometry(0.62, 64, 40), this.shellMat("#4FD8C0", "#7FE8D2", { seed: 1.7, rim: 1.8 })); inner.name = "shell_inner"; inner.scale.set(1, 0.86, 1);
    const outer = new T.Mesh(new T.SphereGeometry(1, 64, 40), this.shellMat("#FF5A6A", "#FF7A8E", { seed: 4.2, rim: 2.6 })); outer.name = "shell_outer"; outer.scale.set(1.08, 0.9, 1);
    const halo = new T.Mesh(new T.SphereGeometry(1.5, 48, 32), this.shellMat("#8FA8FF", "#FF7A8E", { seed: 8.0, rim: 3.5 })); halo.name = "halo";
    const anchor = new T.Object3D(); anchor.name = "core_anchor"; [inner, outer, halo].forEach((m, i) => { m.renderOrder = 13 + i; }); g.add(inner, outer, halo, anchor); this.root.add(g); this.neb = { g, parts: [inner, outer, halo] }; }
  /** supernova_remnant.glb placeholder: filaments (wobbling strands on a torn shell), shock_shell and halo_shell. */
  buildRemnant() { const T = this.T; const g = new T.Group(); g.name = "supernova_remnant";
    const shock = new T.Mesh(new T.SphereGeometry(1, 64, 40), this.shellMat("#8FA8FF", "#FF7A8E", { seed: 2.5, rim: 3.0 })); shock.name = "shock_shell"; shock.material.uniforms.uSoft.value = 1;   // Leo round 6: the limb glow fades out, no outline ring
    const fil = new T.Mesh(filamentShell(T, { seed: 91, n: 120 }), filamentMaterial(T, 0.006)); fil.name = "filaments"; fil.frustumCulled = false;   // Leo round 6: many short curled arcs, two bright upper lobes
    const body = new T.Mesh(new T.SphereGeometry(0.97, 48, 32), snBodyMaterial(T, 0)); body.name = "sn_body"; body.renderOrder = 13;   // Leo round 7: white-hot core and glowing pink-magenta skin (15 Suns only)
    const halo = new T.Mesh(new T.SphereGeometry(1.15, 48, 32), this.shellMat("#FF7A8E", "#8FA8FF", { seed: 6.0, rim: 3.2 })); halo.name = "halo_shell"; halo.material.uniforms.uSoft.value = 1;
    const anchor = new T.Object3D(); anchor.name = "core_anchor"; shock.renderOrder = 14; fil.renderOrder = 15; halo.renderOrder = 13; g.add(body, shock, fil, halo, anchor); this.root.add(g); this.rem = { g, shock, fil, body, halo }; }
  /** pulsar_beams.glb placeholder: pulsar_rig (spin around +Y only) holds ns_core, spin_axis, and mag_tilt (already 30 deg) with beams and field_lines. If the GLB is absent, this still draws. Our own NS sphere is the no-GLB core; it hides once the sculpted ns_core attaches. */
  buildPulsar() { const T = this.T; const g = new T.Group(); g.name = "pulsar_beams"; const rig = new T.Group(); rig.name = "pulsar_rig";
    const core = new T.Mesh(new T.SphereGeometry(1, 48, 32), new T.MeshBasicMaterial({ color: 0x95B1FF, depthWrite: true, depthTest: true, transparent: false })); core.name = "ns_core"; core.renderOrder = 10; core.visible = false;
    const axisPts = []; for (let i = 0; i <= 24; i++) axisPts.push(new T.Vector3(0, -4 + 8 * (i / 24), 0));
    const axis = new T.Line(new T.BufferGeometry().setFromPoints(axisPts), new T.LineDashedMaterial({ color: 0xFFFFFF, transparent: true, opacity: 0.3, dashSize: 0.12, gapSize: 0.12, depthTest: true, depthWrite: false })); axis.computeLineDistances(); axis.name = "spin_axis"; axis.renderOrder = 20;
    const tilt = new T.Group(); tilt.name = "mag_tilt"; tilt.rotation.x = 30 * Math.PI / 180;
    const beams = new T.Group(); beams.name = "beams";
    const bg = new T.CylinderGeometry(0.06, 0.004, 1, 24, 6, true); bg.translate(0, 0.5, 0); const bm = this.jetMat("#8FA8FF");   // narrow, soft synchrotron blue
    bm.uniforms.uGain.value = 0.75; const bn = new T.Mesh(bg, bm); bn.name = "beam_n"; bn.scale.set(1, 5, 1); const bs = new T.Mesh(bg, bm); bs.name = "beam_s"; bs.scale.set(1, 5, 1); bs.rotation.z = Math.PI;
    beams.add(bn, bs);
    // Leo round 3: the field loops are thin boiling quill strokes (about 2 px), not hairlines
    const fl = quillMesh(T, buildFieldQuills(53), this.uni, 15, true); fl.name = "field_lines"; fl.material.uniforms.uBase.value.setRGB(...hex("#8FA8FF")); fl.material.uniforms.uBase2.value.setRGB(...hex("#C8D8FF")); fl.material.uniforms.uMinW.value = 0.0022;
    tilt.add(beams, fl); bn.renderOrder = bs.renderOrder = 16; rig.add(core, axis, tilt); g.add(rig); this.root.add(g);
    // a faint supernova remnant far behind the neutron star (frame3b), labelled "not to scale"
    // Leo round 4: the remnant is a hollow shell of H-alpha and [O III] filaments with only a faint edge glow, nothing filled in
    const rem = new T.Group(); rem.name = "ns_remnant"; rem.visible = false; this.root.add(rem);
    const remFil = new T.Mesh(filamentShell(T, { seed: 63, n: 110 }), filamentMaterial(T, 0.007)); remFil.name = "remnant_filaments"; remFil.renderOrder = 3; remFil.frustumCulled = false;
    const remRim = new T.Mesh(new T.SphereGeometry(1, 48, 32), skinMaterial(T, "#C85A78", "#160C22")); remRim.name = "remnant_edge"; remRim.renderOrder = 2; rem.add(remRim, remFil); rem.userData = { fil: remFil, rim: remRim };   // Leo round 5: a soft skin, bright at the limb, darker inside
    const remlab = this.scenes.label(NS_REMNANT[0], { size: 0.04, plate: true, sub: NS_REMNANT[1] }); remlab.visible = false; remlab.userData.clamp = true; this.root.add(remlab);
    this.pulsar = { g, rig, axis, beamMat: bm, fl, rem, remlab };
    const wdlab = this.scenes.label(WD_NOTE[0], { size: 0.04, plate: true, sub: WD_NOTE[1], align: "left" }); wdlab.visible = false; wdlab.userData.clamp = true; this.root.add(wdlab); this.wdlab = wdlab; }
  /** Black hole placeholder: opaque shadow at 2.6 horizon radii, photon_ring, disk (bleed stand-in, not an accretion disk), horizon_annotation. */
  buildLens() { const T = this.T; const g = new T.Group(); g.name = "black_hole";
    const anchor = new T.Object3D(); anchor.name = "core_anchor";
    const shadow = new T.Mesh(new T.SphereGeometry(1, 48, 32), new T.MeshBasicMaterial({ color: 0x02030A, depthWrite: true, depthTest: true, transparent: false })); shadow.name = "shadow"; shadow.renderOrder = 10; anchor.add(shadow);
    const ring = quillMesh(T, buildQuillRim(37, 420, 1.0), this.uni, 14); ring.name = "photon_ring"; ring.scale.setScalar(1.01); ring.material.uniforms.uBase.value.setRGB(1.0, 0.86, 0.68);
    const disk = new T.Mesh(new T.SphereGeometry(1.5, 48, 32), this.shellMat("#CFE0FF", "#F4F1FF", { seed: 9.1, rim: 3.4 })); disk.name = "disk"; disk.material.uniforms.uSoft.value = 1; disk.renderOrder = 13; disk.material.side = T.FrontSide;
    const hzPts = []; for (let i = 0; i <= 96; i++) { const a = i / 96 * Math.PI * 2; hzPts.push(new T.Vector3(Math.cos(a) * 0.385, Math.sin(a) * 0.385, 0)); }
    const horizon = new T.Line(new T.BufferGeometry().setFromPoints(hzPts), new T.LineDashedMaterial({ color: 0xBFD4F5, transparent: true, opacity: 0.5, dashSize: 0.025, gapSize: 0.025, depthTest: false, depthWrite: false })); horizon.computeLineDistances(); horizon.name = "horizon_annotation"; horizon.renderOrder = 20;
    const glow = this.bloomMesh(); glow.name = "lensed_light"; glow.renderOrder = 13;
    g.add(anchor, ring, disk, horizon, glow); this.root.add(g); this.lens = g; this.bh = { g, shadow, ring, glow, disk, horizon, anchor }; }
  buildEarth() { const T = this.T; this.earth = new T.Mesh(new T.SphereGeometry(1, 48, 32), new T.ShaderMaterial({ vertexShader: SPHERE_VERT, fragmentShader: EARTH_FRAG, transparent: true, uniforms: { uSun: { value: new T.Vector3(-1, 0.2, 0.4) }, uPxR: { value: 40 }, uAlpha: { value: 1 } } })); this.earth.name = "earth"; this.root.add(this.earth); }
  buildWinds() { this.winds = this.qWind; }   // winds are quills now (sl-quill.js kind 3)
  buildOrbits() { const T = this.T; this.orbitObjs = {}; const pts = []; for (let i = 0; i <= 160; i++) { const a = i / 160 * Math.PI * 2; pts.push(new T.Vector3(Math.cos(a), 0, Math.sin(a))); }
    const geo = new T.BufferGeometry().setFromPoints(pts);
    for (const name of [...Object.keys(ORBIT_AU), "ring0", "ring1"]) { const line = new T.Line(geo, new T.LineDashedMaterial({ color: 0xAACDFF, dashSize: 0.04, gapSize: 0.035, transparent: true, opacity: 0.85, depthWrite: false })); line.computeLineDistances(); line.renderOrder = 19; line.visible = false; line.rotation.x = 0.28;
      const lab = this.scenes.label(name.startsWith("ring") ? "" : `${name}'s orbit`, { size: 0.04, plate: true }); lab.visible = false; lab.userData.clamp = true; this.root.add(line, lab); this.orbitObjs[name] = { line, lab }; }
    // planet orbits are named in at most two rows (inside the star, outside it), so labels can never pile up
    this.orbRows = ["left", "left"].map((align) => { const lab = this.scenes.label("", { size: 0.04, plate: true, align }); lab.visible = false; this.root.add(lab); return lab; }); }

  /** Snap the dolly to the current hero (used once when a run starts from the masses screen). */
  reset() { this.fresh = true; }
  ease(key, target, dt, tau = 0.7) { const f = this.fade; if (f[key] == null || this.fresh) f[key] = target; else f[key] += (target - f[key]) * (1 - Math.exp(-dt / tau)); return f[key]; }
  kmPerUnit() { return Math.pow(10, this.cam.L) * RSUN_KM; }
  /** c: { v, st, dt, time, camLocal, camQuatLocal, ppu (px per world unit), calm, phone } */
  update(c) {
    const T = this.T; const v = c.v; if (!v || !v.stage) return; const dt = this.fresh ? 0 : Math.max(0, Math.min(0.1, c.dt || 0)); const look = lookFor(v, c.st && c.st.mass, c.st || {}, { locked: this.locked }); this.look = look;
    // the dolly
    // frameK: half the view height in frame units (the page passes it), so the band is a share of the frame height
    const K = c.frameK || 1; const sceneKey = v.sceneKind === "wd" ? "wd" : v.stage.scene; const regime = this.locked ? regimeOf(sceneKey) : null; this.regime = regime;
    let target;
    if (regime) target = this.lockTarget(regime, sceneKey, look, v, c, K);   // locked: constant inside a regime, so the spring only moves on a regime change
    else { const hero = look.hero * (this.labRows ? 1 + 0.3 * this.labRows : 1); target = bandTarget(this.fresh ? Math.log10(hero) - Math.log10(0.46 * K) : this.cam.L, hero, look.band, K); }
    if (this.fresh) { this.cam.L = target; this.cam.v = 0; this.cam.vRef = 0; this.cam.lastT = target; } else dollyStep(this.cam, target, dt);
    if (regime && Math.abs(target - this.cam.L) < 2e-3 && Math.abs(this.cam.v) < 0.03) { this.cam.L = target; this.cam.v = 0; }   // locked: once the ease lands it holds exactly, with no spring tail
    const Rf = Math.pow(10, this.cam.L); const u = (rSun) => rSun / Rf; this.Rf = Rf;
    const q = c.camQuatLocal; const ppu = c.ppu || 300; const chips = [];
    // star
    const S = look.star; const aStar = this.ease("star", S.on ? S.a : 0, dt, 0.5); let R = S.R; let xr = u(R);
    if (S.kind === "ns" || look.ns.a > 0.01) { /* the neutron star is drawn below */ }
    const drawn = Math.max(xr, FRAME.minX); if (S.on && drawnBigger(xr) && aStar > 0.5) chips.push("The star is drawn bigger than scale here, so you can see where it is.");
    this.star.visible = aStar > 0.01; this.star.scale.setScalar(drawn);
    // surface clearance (locked Star regime only): a star big enough to reach the viewer is pushed back along the 16 degree
    // downward ray (from the eye through the stage centre), so its near surface stays C ahead and the student still looks slightly down at it
    if (this.locked) { const xrEye = c.xr && c.eyeRef; const D = c.camLocal ? c.camLocal.length() : 2.8, pitch = (CLEARANCE.pitchDeg || 16) * Math.PI / 180;
      const eye = xrEye ? c.eyeRef : { h: D * Math.cos(pitch), y: D * Math.sin(pitch) };   // screen: the default 16 degree view at the current distance, so orbiting never moves the star
      const C = xrEye ? CLEARANCE.xrM / XR_UNIT_M : CLEARANCE.desk * D;
      this.push = regime === "star" && S.on && aStar > 0.01 ? clearancePush(drawn, eye, C) : 0; this.drop = this.push;
      clearanceOffset(this.push, eye, this._off);
      if (!this.root.position.equals(this._off)) { this.root.position.copy(this._off); this.root.updateMatrixWorld(true); } }
    const sm = this.starMat.uniforms; const base = S.kind === "proto" && S.teff < 5000 ? hex("#FFDCB8") : srgb(S.teff); sm.uBase.value.setRGB(...base);
    const [limb, lk] = limbFor(S.teff); sm.uLimb.value.set(...limb); sm.uLimbK.value = lk; sm.uAlpha.value = aStar; this.starMat.transparent = aStar < 0.99; this.starMat.depthWrite = aStar >= 0.99;
    const rsgLike = S.teff < 4200 && R > 6, point = drawn > xr * 1.5 && S.kind !== "wd"; const gl = point ? GLOW.point : rsgLike ? GLOW.rsg : GLOW.sun; sm.uExpo.value = gl.expo;
    // limb darkening: hot stars use the spec's quadratic per channel in linear light (the limb turns amber); cool giants keep the multiply towards their cooler limb
    const quad = S.teff >= 4600 && S.kind !== "wd"; sm.uCon.value = quad && S.teff < 7000 ? STROKE.sunContrast : 0; if (rsgLike) sm.uInLift.value.set(...STROKE.rsgInner); else sm.uInLift.value.set(0, 0, 0); if (quad) { sm.uLimb.value.set(1, 1, 1); sm.uLdA.value.set(...LIMB_QUAD.a); sm.uLdB.value.set(...LIMB_QUAD.b); } else { sm.uLdA.value.set(0, 0, 0); sm.uLdB.value.set(0, 0, 0); }
    sm.uBright.value = S.bright; sm.uCoreOn.value = 0; sm.uCut.value = S.cut; sm.uInside.value.setRGB(...base.map((x) => x * 0.85)); sm.uAmp.value = S.kind === "wd" ? 0.15 : 0.55;
    sm.uRot.value = (c.time || 0) * (c.calm ? 0.004 : 0.006); const pxR = drawn * ppu; sm.uPxR.value = pxR; sm.uInk.value = pxR > 6 ? 1 : 0;
    const wB = this.uni.uBoil.value > 0.5; if (wB) { const bt = (this.uni.uBoilT.value || 0) * 8, f = Math.floor(bt), fr = bt - f; const w = [0, 0, 0]; w[f % 3] = 1 - fr; w[(f + 1) % 3] += fr; sm.uW.value.set(...w); } else sm.uW.value.set(1, 0, 0);
    // stroke texture by star type and on-screen size (strokes stay about the same size on screen)
    const tname = starTex(S.teff, R, v.stage.scene), lvl = pxR > 260 ? "2k" : "1k"; const want = tname + ":" + lvl;
    if (this.texSet.want !== want) { const nt = this.starTextures(tname, lvl); const st = this.texSet; st.A = st.mixDone ? st.B : st.A; st.B = { name: want, ...nt }; st.want = want; st.mix = this.fresh ? 1 : 0; st.mixDone = false; }
    { const st = this.texSet; const rdy = (set) => !!set.tex && (!set.mode || set.tex.every((t) => t && t.image)); const aR = rdy(st.A), bR = rdy(st.B);
      // never fade toward a bake that has not arrived yet (it samples black): hold the old one (or the painted placeholder) until it loads.
      // The locked Star scale draws big stars with the 2k bakes, which can still be loading when a giant first swells.
      if (bR) { st.mix = Math.min(1, st.mix + dt / 1.0); if (st.mix >= 1) st.mixDone = true; } else st.mix = 0;
      const A = aR ? st.A.tex : this.ph.fine, B = bR ? st.B.tex : A, mA = aR ? st.A.mode || 0 : 0; sm.uA0.value = A[0]; sm.uA1.value = A[1]; sm.uA2.value = A[2]; sm.uB0.value = B[0]; sm.uB1.value = B[1]; sm.uB2.value = B[2]; sm.uMixB.value = st.mix; sm.uMode.value.set(mA, bR ? st.B.mode || 0 : mA);
      // a colour bake keeps its painted detail but takes the model's surface colour: multiply by (star colour / bake average)
      const k = (set, u) => { if (!set.mean) { u.set(1, 1, 1); return; } u.set(...base.map((b, i) => Math.min(1.1, b / Math.max(0.05, set.mean[i])))); }; k(aR ? st.A : {}, sm.uKA.value); k(bR ? st.B : aR ? st.A : {}, sm.uKB.value); }
    this.star.updateMatrixWorld(); const ctr = new T.Vector3().setFromMatrixPosition(this.star.matrixWorld); sm.uCtr.value.copy(ctr); sm.uRadV.value = drawn * (c.worldScale || 1);
    // layers (cutaway)
    const Ly = S.layers; const fr = [0.62, 0.47, 0.36, 0.27, 0.2, 0.14, 0.09];
    this.layers.forEach((m, i) => { const on = S.on && S.cut > 0 && Ly && i < Ly.n; const a = this.ease("layer" + i, on ? 1 : 0, dt, 0.4); m.visible = a > 0.02 && this.star.visible; let k = fr[i] * (Ly && Ly.n === 2 ? (i === 0 ? 0.4 : 0.18) / fr[i] : 1);
      if (Ly && Ly.collapse && i === Ly.n - 1) k *= 1 - 0.85 * Ly.collapse; m.scale.setScalar(drawn * k); m.material.uniforms.uAlpha.value = 1; m.material.uniforms.uGlow.value = Ly && i === Ly.n - 1 ? Ly.flash : 0; });
    // quill overlay: surface quills on the near side, halo quills 1.05 to 1.2 R (longer only when the star is drawn bigger than scale), rim quills at the silhouette
    const compact = S.kind === "wd" || drawn > xr * 1.5; const hLen = compact ? (drawn > xr * 1.5 ? 2.5 : 0.4) : 1.0;
    const qa = aStar * Math.min(1, S.bright); const radV = drawn * (c.worldScale || 1);
    // a star close enough to loom over the viewer has a horizon, not a round limb: the quill strokes (surface, rim, halo, prominences, wisps, winds) would be metres-long flat ribbons, so they fade out; the painted texture, the ink rim and the bloom are perspective-exact and stay
    const loom = this.locked && c.camLocal ? drawn / Math.max(1e-6, Math.hypot(c.camLocal.x - this.root.position.x, c.camLocal.y - this.root.position.y, c.camLocal.z - this.root.position.z)) : 0; const qaL = qa * (1 - smooth(0.3, 0.5, loom)); this.loom = loom;
    const qset = (m, a, len) => { const uq = m.material.uniforms; uq.uAlpha.value = a; uq.uCtr.value.copy(ctr); uq.uRadV.value = radV; uq.uT.value = c.time || 0; if (len != null) uq.uLen.value = len; m.visible = a > 0.01; };
    this.qG.position.copy(this.star.position); this.qG.scale.setScalar(drawn); this.qG.visible = this.star.visible;
    qset(this.qSurf, S.cut > 0.01 ? 0 : qaL * 0.5); this.qSurf.material.uniforms.uExpo.value = gl.expo; this.qSurf.material.uniforms.uBase.value.setRGB(...base); this.qSurf.rotation.y = sm.uRot.value * 6.2831853;
    this.limbG.position.copy(this.star.position); this.limbG.quaternion.copy(q); this.limbG.scale.setScalar(drawn); this.limbG.visible = this.star.visible;
    qset(this.qHalo, pxR > 30 && S.cut < 0.01 ? qaL : 0, 1); this.qHalo.material.uniforms.uBase.value.setRGB(...base);
    qset(this.qRim, pxR > 6 ? qaL : 0); this.qRim.material.uniforms.uBase.value.setRGB(...base);
    // the bloom shell: soft emissive glow outside the limb, in the limb colour (Sun) or the star colour (red supergiant)
    const glowCol = base; this.bloom.position.copy(this.star.position); this.setBloom(this.bloom, gl, glowCol, aStar * Math.min(1, S.bright) * (S.cut > 0.01 ? 0.5 : 1), ctr, radV, pxR, drawn);
    // a looming star: its glow shell (up to 2 R) would wrap round the viewer's head, so it fades out with the quills and never reaches the eye
    if (this.locked) { const bu = this.bloom.material.uniforms; bu.uAlpha.value *= 1 - smooth(0.3, 0.5, loom); this.bloom.visible = this.bloom.visible && bu.uAlpha.value > 0.01; const eyeD = loom > 0 ? drawn / loom : Infinity; if (this.bloom.scale.x > eyeD * 0.95) this.bloom.scale.setScalar(Math.max(drawn * 1.02, eyeD * 0.95)); }
    // prominences: the Sun's H-alpha loop; a few wisps on red supergiants (both rooted on the limb, boiling at 8 fps)
    const ap = this.ease("proms", look.proms && S.on && S.cut < 0.01 ? 1 : 0, dt); qset(this.promSun, pxR > 30 ? 0.95 * ap * qaL : 0);
    const aw2 = this.ease("wisps", S.on && S.teff < 4200 && R > 100 && S.cut < 0.01 ? 1 : 0, dt); qset(this.wisps, pxR > 30 ? aw2 * qaL : 0);
    // protostar pieces
    const ac = this.ease("cloud", look.cloud.a, dt, 0.8); this.proto.shell.visible = ac > 0.01; this.proto.shell.scale.setScalar(u(look.cloud.r)); this.proto.shell.children.forEach((m) => { m.material.uniforms.uAlpha.value = ac * (look.cloud.ir ? 0.35 : 0.8); });
    const ad = this.ease("disk", look.disk.a, dt, 0.8); this.proto.disk.visible = ad > 0.01; this.proto.disk.scale.setScalar(u(look.disk.r)); this.proto.disk.material.uniforms.uAlpha.value = ad; this.proto.disk.material.uniforms.uT.value = (c.flowT || 0) * 0.5; this.proto.disk.material.uniforms.uIn.value = clamp(u(R * 4) / Math.max(u(look.disk.r), 1e-9), 0.012, 0.2);
    const aj = this.ease("jets", look.jets.a, dt, 0.8); this.proto.jets.forEach((j) => { j.visible = aj > 0.01; j.scale.set(u(look.disk.r) * 0.6, u(look.disk.r) * 1.2, u(look.disk.r) * 0.6); }); this.proto.jetMat.uniforms.uAlpha.value = aj; this.proto.jetMat.uniforms.uT.value = c.time || 0;
    if (this.proto.sculpt) { const S2 = this.proto.sculpt, dr = u(look.disk.r), bt = this.uni.uBoil.value > 0.5 ? [0, 1, 2, 1][Math.floor((this.uni.uBoilT.value || 0) * 8) % 4] : 0, at = this.proto.atlas;
      const set = (k, sc, a) => { const e = S2[k]; if (!e) return; e.o.scale.setScalar(sc); e.o.visible = a > 0.01 && sc > 1e-4 && sc < 400;
        for (const m of e.mats) { m.opacity = a; if (!m.userData.blend) m.transparent = a < 0.99; if (at && at[bt] && at[bt].image && m.map !== at[bt]) m.map = at[bt]; } };
      const k = look.disk.a > 0 || look.jets.a > 0 ? dr / PROTO_SCALE.disk : u(look.cloud.r) / PROTO_SCALE.cloud;   // Angelo: every node by the same factor
      set("cloud_shell", k, ac); set("disk", k, ad); set("jet_n", k, aj); set("jet_s", k, aj); }
    // nebula
    const an = this.ease("neb", look.nebula.a, dt, 0.8); this.neb.g.visible = an > 0.01; this.neb.g.scale.setScalar(u(look.nebula.r)); this.neb.parts.forEach((m, i) => { m.material.uniforms.uAlpha.value = an * [0.8, 0.9, 0.25][i]; });
    if (this.neb.sculpt) { const bt = this.uni.uBoil.value > 0.5 ? [0, 1, 2, 1][Math.floor((this.uni.uBoilT.value || 0) * 8) % 4] : 0, at = this.neb.atlas;   // Angelo's boil: p1, p2, p3, p2 at 8 fps; p1 holds with Calm lines
      for (const m of this.neb.sculpt.mats) { m.opacity = an * (m.userData.base ?? 1); if (at && at[bt] && at[bt].image && m.map !== at[bt]) m.map = at[bt]; } }
    // Tesla round 4: the white dwarf note, only while the nebula is on screen, just right of the (enlarged) white dwarf
    { const on = an > 0.5 && aStar > 0.5 && !c.xr; this.wdlab.visible = on; if (on) { this.wdlab.position.copy(new T.Vector3(drawn * 1.3 + 0.04, drawn * 0.3, 0).applyQuaternion(q)); this.wdlab.quaternion.copy(q); } }
    // supernova remnant (a ghost for the 40 Sun "explode first" path)
    const as = this.ease("sn", look.sn.a, dt, 0.5); this.rem.g.visible = as > 0.01; this.rem.g.scale.setScalar(u(look.sn.r)); this.rem.g.quaternion.copy(shellFacing(T, q, c.time, c.calm)); const gh = look.sn.ghost ? 1 : 0; const su = this.rem.shock.material.uniforms; su.uLimbK.value = 1 - gh; su.uAlpha.value = as * 0.7 * (gh ? SN_GHOST * GHOST_FLAT : 1); this.rem.fil.material.uniforms.uAlpha.value = as * 0.9 * (gh ? SN_GHOST : 1); this.rem.body.material.uniforms.uAlpha.value = gh ? 0 : as * SN_BODY.journey; this.rem.halo.material.uniforms.uAlpha.value = as * 0.25 * (gh ? SN_GHOST : 1);   // Tesla (b): the 40 Sun shell is a ghost, about 27 percent of the 15 Sun shell's opacity, no bright limb
    if (this.rem.sculpt) { const bt = this.uni.uBoil.value > 0.5 ? [0, 1, 2, 1][Math.floor((this.uni.uBoilT.value || 0) * 8) % 4] : 0, at = this.rem.atlas;   // Angelo's boil: p1, p2, p3, p2 at 8 fps; p1 holds with Calm lines
      const fade = as * (gh ? SN_GHOST * GHOST_FLAT : 1); for (const m of this.rem.sculpt.mats) { m.opacity = fade * (m.userData.base ?? 1); if (at && at[bt] && at[bt].image && m.map !== at[bt]) m.map = at[bt]; } }
    // neutron star (12 km sphere, NS colour #95B1FF with a white-hot core) and its beams
    const ans = this.ease("ns", look.ns.a, dt, 0.5); this.pulsar.g.visible = ans > 0.01 && look.ns.beams > 0; const nsR = Math.max(u(SIZES.ns), FRAME.minX);
    this.pulsar.g.scale.setScalar(nsR); const spinY = (c.time || 0) * Math.PI * 2 * (c.calm ? PULSAR_SPIN_CALM : PULSAR_SPIN); const spinNode = this.pulsar.sculpt ? this.pulsar.sculpt.hold : this.pulsar.rig; if (spinNode) spinNode.rotation.y = spinY;   // 0.5 rev/s, or 0.05 in Calm lines / reduced motion; spin only pulsar_rig around +Y
    if (this.pulsar.beamMat) { this.pulsar.beamMat.uniforms.uAlpha.value = ans; this.pulsar.beamMat.uniforms.uT.value = c.time || 0; }
    const axOn = !!(c.help || c.calm); if (this.pulsar.axis) this.pulsar.axis.visible = axOn;   // spin_axis follows the Numbers / Calm-lines toggle
    if (this.pulsar.sculpt) { const bt = this.uni.uBoil.value > 0.5 ? [0, 1, 2, 1][Math.floor((this.uni.uBoilT.value || 0) * 8) % 4] : 0, at = this.pulsar.atlas;
      for (const m of this.pulsar.sculpt.mats) { m.uniforms.uAlpha.value = ans; m.uniforms.uTime.value = c.time || 0; if (at && at[bt] && at[bt].image && m.uniforms.uMap && m.uniforms.uMap.value !== at[bt]) m.uniforms.uMap.value = at[bt]; }
      if (this.pulsar.sculpt.axis) this.pulsar.sculpt.axis.visible = axOn; }
    if (ans > 0.01 && aStar < 0.05) { this.qG.visible = false; this.limbG.visible = false; this.qSurf.visible = false;
      if (this.pulsar.sculpt) { this.star.visible = false; this.bloom.visible = false; }   // Angelo's ns_core (opaque, depth write) is the star; ours would double up
      else { this.star.visible = true; this.star.scale.setScalar(nsR); sm.uBase.value.setRGB(...hex("#95B1FF")); sm.uLimb.value.set(1, 1, 1); sm.uLimbK.value = 1; sm.uCoreOn.value = 1; sm.uAlpha.value = ans; this.starMat.transparent = ans < 0.99; this.starMat.depthWrite = true; sm.uLdA.value.set(0, 0, 0); sm.uLdB.value.set(0, 0, 0); sm.uAmp.value = 0.2; sm.uCut.value = 0;
      // white-hot and emissive (LOOK-SPEC 3.4): core #F1F2F7, edge #95B1FF, a crisp edge and a tight blue-white bloom; no fur, no ink
      sm.uPxR.value = nsR * ppu; sm.uInk.value = 0; sm.uBright.value = 1; sm.uExpo.value = 1; const radN = nsR * (c.worldScale || 1);
      this.star.updateMatrixWorld(); ctr.setFromMatrixPosition(this.star.matrixWorld); sm.uCtr.value.copy(ctr); sm.uRadV.value = radN;
      this.setBloom(this.bloom, GLOW.ns, hex("#95B1FF").map((x) => x + (1 - x) * 0.3), ans, ctr, radN, nsR * ppu, nsR);
      const fu = this.pulsar.fl.material.uniforms; fu.uCtr.value.copy(ctr); fu.uRadV.value = radN; fu.uAlpha.value = ans; } }
    // the faint remnant far behind (only with the neutron star on screen): up and to the left, well behind, not to scale
    { const P = this.pulsar, on = ans > 0.01 && look.ns.beams > 0 && !c.xr; P.rem.visible = on; P.remlab.visible = on && ans > 0.5;
      if (on) { P.rem.position.copy(new T.Vector3(-2.3, 0.75, -3.2).applyQuaternion(q)); P.rem.scale.setScalar(1.25); P.rem.quaternion.copy(shellFacing(T, q, c.time, c.calm));
        if (P.remSculpt) { const bt = this.uni.uBoil.value > 0.5 ? [0, 1, 2, 1][Math.floor((this.uni.uBoilT.value || 0) * 8) % 4] : 0, at = this.rem.atlas;
          for (const m of P.remSculpt.mats) { m.opacity = 0.8 * ans * (m.userData.base ?? 1); if (at && at[bt] && at[bt].image && m.map !== at[bt]) m.map = at[bt]; } }
        else { P.rem.userData.fil.material.uniforms.uAlpha.value = 0.8 * ans; P.rem.userData.rim.material.uniforms.uAlpha.value = 0.22 * ans; }
        P.remlab.position.copy(new T.Vector3(-0.82, 0.42, 0).applyQuaternion(q)); P.remlab.quaternion.copy(q); } }
    if (ans > 0.01 && drawnBigger(u(SIZES.ns))) chips.push("The neutron star is drawn bigger than scale here. It is only about 24 km across.");
    // black hole lens
    const ab = this.ease("bh", look.bh.a, dt, 0.6); this.lens.visible = ab > 0.01; const rsU = Math.max(u(look.bh.rs), FRAME.minX / 2.6); this.lens.scale.setScalar(rsU * 2.6);
    if (this.lens.visible) { this.lens.updateMatrixWorld(); const bc = new T.Vector3().setFromMatrixPosition(this.lens.matrixWorld); const br = rsU * 2.6 * (c.worldScale || 1);
      if (this.bh.sculpt) {
        const bt = this.uni.uBoil.value > 0.5 ? [0, 1, 2, 1][Math.floor((this.uni.uBoilT.value || 0) * 8) % 4] : 0, at = this.bh.atlas;
        const plate = bhPlateFactor((rsU * 2.6) * ppu);   // V6 plate: widen the ring *1.6 and lift bleed gain to 0.11; closer stills keep the authored width and 0.08
        for (const m of this.bh.sculpt.mats) { m.uniforms.uAlpha.value = ab; m.uniforms.uTime.value = c.time || 0; m.uniforms.uWidthK.value = 1 + (BH_RING_WIDTH_PLATE - 1) * plate; if (m.uniforms.uShell.value > 0.5) m.uniforms.uGain.value = BH_BLEED_GAIN + (BH_BLEED_GAIN_PLATE - BH_BLEED_GAIN) * plate; if (at && at[bt] && at[bt].image && m.uniforms.uMap.value !== at[bt]) m.uniforms.uMap.value = at[bt]; }
        const sh = this.bh.sculpt.shadow; if (sh && sh.material) { sh.material.transparent = false; sh.material.opacity = 1; sh.material.depthWrite = true; }
      } else {
        { const uq = this.bh.ring.material.uniforms; uq.uAlpha.value = ab; uq.uCtr.value.copy(bc); uq.uRadV.value = br * 1.01; uq.uT.value = c.time || 0; }
        this.setBloom(this.bh.glow, GLOW.bh, [1.0, 0.86, 0.68], ab * 0.8, bc, br * 1.01, br / (c.worldScale || 1) * ppu, 1.01); this.bh.shadow.material.transparent = ab < 0.99; this.bh.shadow.material.opacity = ab;
        if (this.bh.disk && this.bh.disk.material.uniforms) this.bh.disk.material.uniforms.uAlpha.value = ab * 0.35;
      }
      const hz = (this.bh.sculpt && this.bh.sculpt.horizon) || this.bh.horizon;
      if (hz) { hz.visible = ab > 0.01;   // the dashed horizon is a label; shown with the BH (Numbers starts off, but the caption names it)
        if (hz.visible && q) { const p = new T.Quaternion(), r = new T.Quaternion(); if (hz.parent) hz.parent.getWorldQuaternion(p); this.root.getWorldQuaternion(r); hz.quaternion.copy(p).invert().multiply(r).multiply(q); } }
    }
    // Earth beside the white dwarf, same scale
    const ae = this.ease("earth", look.earth.a, dt, 0.6); this.earth.visible = ae > 0.01; this.earth.scale.setScalar(u(SIZES.earth)); this.earth.position.set(xr * 2.4 + u(SIZES.earth) * 1.2, 0, 0); this.earth.material.uniforms.uAlpha.value = ae; this.earth.material.uniforms.uPxR.value = u(SIZES.earth) * ppu; this.earth.material.transparent = ae < 0.99;
    // winds
    const aw = this.ease("winds", look.winds.a, dt); { const uq = this.qWind.material.uniforms; this.qWind.visible = aw > 0.01 && this.star.visible; uq.uAlpha.value = aw * qaL; uq.uT.value = c.flowT || 0; uq.uBase.value.setRGB(...base); uq.uCtr.value.copy(ctr); uq.uRadV.value = radV; uq.uLen.value = 1; }
    // orbit rings (same scale) and comparison rings
    const want2 = {}; const labs = []; const inside = [], outside = []; for (const o of look.orbits) want2[o.name] = o.r; look.rings.forEach((r, i) => { want2["ring" + i] = r.r; });
    for (const [name, o] of Object.entries(this.orbitObjs)) { const r = want2[name]; const a = this.ease("orb" + name, r != null && u(r) < (this.locked ? 400 : 4) && u(r) > 0.04 ? 1 : 0, dt, 0.5); o.line.visible = a > 0.02; if (r != null) { o.r = r; } const rr = u(o.r || 1); o.line.scale.setScalar(rr); o.line.material.opacity = 0.85 * a;
      // dashes: a fixed size up to a ring of about 1 unit, then a fixed share of the ring (about 120 dashes), so a huge ring round a supergiant never shimmers
      o.line.material.dashSize = Math.min(0.04 / Math.max(rr, 1e-6) * 0.6, 0.03); o.line.material.gapSize = Math.min(0.03 / Math.max(rr, 1e-6) * 0.6, 0.022);
      const ringLab = name.startsWith("ring") ? (look.rings[+name.slice(4)] || {}).label : null; if (ringLab) this.scenes.setLabel(o.lab, ringLab);
      const show = o.line.visible && a > 0.5; o.rr = rr; if (!name.startsWith("ring")) { o.lab.visible = false; if (show) (rr < drawn ? inside : outside).push(name); continue; }
      o.lab.visible = show; if (show) labs.push({ o, rr }); }
    const names = (L) => { const n = L.map((x) => `${x}'s`); return (n.length > 1 ? n.slice(0, -1).join(", ") + " and " + n[n.length - 1] : n[0]) + (L.length > 1 ? " orbits" : " orbit"); };
    // planet orbits are named ON their own dashed rings (Leo, round 2): the inside one hangs off its ring's right end, over the
    // star ("Earth's orbit, 1 AU, would be deep inside"); the outside one hangs off its ring's left end. They sit on different
    // rows, and the page keeps both plates inside the free view (left or right aligned labels are clamped there).
    const rAU = R / AU_RSUN; const [labIn, labOut] = this.orbRows;
    labIn.visible = inside.length > 0; labOut.visible = outside.length > 0;
    // Tesla (round 3): the Earth line only once the model radius reaches 215 Suns (1 AU); "deep inside" only above 2 AU (3, 15, 40 Suns)
    const earthOk = R >= 215, ins = earthOk ? inside : inside.filter((n) => n !== "Earth"); if (!ins.length) labIn.visible = false;
    if (labIn.visible) { const pl = ins.includes("Earth") ? "Earth" : ins[ins.length - 1];
      if (pl === "Earth") this.scenes.setLabel(labIn, "Earth's orbit, 1 AU,", rAU > 2 ? "would be deep inside" : "would be inside the star"); else this.scenes.setLabel(labIn, `Inside the star: ${names(ins)}`);
      labIn.position.set(this.orbitObjs[pl].rr, 0, 0).add(new T.Vector3(0.012, -0.13, 0).applyQuaternion(q)); labIn.quaternion.copy(q); }
    if (labOut.visible) { const pl = outside[0]; this.scenes.setLabel(labOut, names(outside));
      // Leo round 3: the label sits ON its ring, at the upper-left point where the ring first clears the star and is still inside
      // the frame (not at the ring's far left end, which leaves the view when the ring is big)
      const ln = this.orbitObjs[pl].line; ln.updateMatrix(); const qi = q.clone().invert(); let at = null, best = null;
      for (let k = 0; k <= 48; k++) { const ang = -Math.PI / 2 - k * Math.PI / 96; const p = new T.Vector3(Math.cos(ang), 0, Math.sin(ang)).applyMatrix4(ln.matrix); const v = p.clone().applyQuaternion(qi);
        if (!best) best = p; if (Math.hypot(v.x, v.y) > drawn * 1.1 && Math.abs(v.x) < 0.82 && v.y < 0.8) { at = p; break; } }
      labOut.position.copy(at || best).add(new T.Vector3(0.012, 0.05, 0).applyQuaternion(q)); labOut.quaternion.copy(q); }
    // comparison ring labels stack above the star, one row each
    labs.sort((p, q2) => p.rr - q2.rr).forEach(({ o, rr }, i) => { o.lab.quaternion.copy(q); o.lab.position.copy(new T.Vector3(0, Math.max(drawn * 1.06, Math.min(rr, drawn * 1.3)) + 0.06 + i * 0.1, 0).applyQuaternion(q)); }); this.labRows = labs.length;
    // sculpted GLB pieces fade with the placeholder they replace
    const fades = { protostar: Math.max(ac, ad, aj), planetary_nebula: an, supernova_remnant: as, pulsar_beams: ans };
    for (const [k, h] of Object.entries(this.holders)) if (h.userData.sculpted && k !== "protostar" && k !== "supernova_remnant") h.traverse((o) => { if (o.userData.sculpt) o.material.opacity = fades[k]; });
    // pieces far outside the view (or far too small to see) are hidden, so nothing huge sits past the far plane
    for (const o of [this.proto.shell, this.proto.disk, this.neb.g, this.rem.g]) { const k = o.scale.x; if (k > 400 || k < 1e-4) o.visible = false; }
    if (!this.neb.g.visible) this.wdlab.visible = false;   // the white dwarf note goes with the nebula
    for (const j of this.proto.jets) if (j.scale.y > 400 || j.scale.y < 1e-4) j.visible = false;
    this.radius = clamp(u(look.hero), 0.2, 1); const by = Math.min(Math.max(drawn * 1.04, look.band === "wide" ? 0.5 : 0) + 0.07, 0.62); this.barAt = c.phone ? [-0.34, -0.47] : [0, -by]; this.barMax = c.phone ? 0.24 : 0.3;   // phone: the bar sits in the free lower-left corner of the strip, off the star   // the bar always sits inside the scene region, so it never goes under a card
    if (this.locked) this.panelInfo(look, sceneKey, R, drawn, inside, outside, c);
    this.chips = chips; this.strokes = 0; this.fresh = false;
  }
  /** The locked regime's frame target, held for the whole stage (cloud and compact) or for every star stage (star). */
  lockTarget(regime, sceneKey, look, v, c, K) {
    if (regime === "star") return lockedFrame("star");
    const tg = (c.st && c.st.toggles) || {}; const key = [regime, sceneKey, c.st && c.st.mass, v.stage.id, tg.scope ? 1 : 0, Math.round(K * 100)].join("|");
    if (this.lockKey !== key || this.lockL == null) {
      let hero;
      if (regime === "compact") hero = compactHero(look, sceneKey);
      else { const m = c.st && c.st.mass, st = c.st || {}; hero = Math.max(look.hero, lookFor({ ...v, t: 0 }, m, st, { locked: true }).hero, lookFor({ ...v, t: 1 }, m, st, { locked: true }).hero); }   // the stage's largest extent
      this.lockKey = key; this.lockL = lockedFrame(regime, hero, K);
    }
    return this.lockL;
  }
  /** Every word that used to float in 3D now goes to the panel (Dimitry, Dec 2026): the regime, the true size, the orbit note
   *  and the remnant notes. The floating plates are hidden in the locked journey; COMPARE keeps its own labels. */
  panelInfo(look, sceneKey, R, drawn, inside, outside, c) {
    for (const o of [this.wdlab, this.pulsar.remlab, ...this.orbRows, ...Object.values(this.orbitObjs).map((x) => x.lab)]) o.visible = false;
    const regime = this.regime, xr = !!c.xr, Rf = this.Rf; let head, size = "", notes = [];
    if (regime === "star") head = xr ? `${SCALE.star.name}: 1 Sun = ${Math.round(STAR_M_PER_SUN * 200)} cm across, locked` : `${SCALE.star.name}: locked, so the star really grows and shrinks`;
    else if (regime === "compact") { const mag = SCALE.star.rf / Rf; head = `${SCALE.compact.name}: magnified ${about(mag, 2)} times compared with Star scale, locked`; }
    else head = `${SCALE.cloud.name}: locked for this stage, ` + (xr ? `1 m here = about ${lenText(Rf / XR_UNIT_M)}` : `the view is about ${lenText(2 * Rf)} across`);
    const S = look.star;
    if (sceneKey === "wd") size = `White dwarf: ${radiusText(R).replace("about", "radius about")}, about ${lenText(2 * R)} across (about Earth's size)`;
    else if (sceneKey === "ns") size = `Neutron star: about ${lenText(2 * SIZES.ns)} across`;
    else if (sceneKey === "bh") size = `Black hole: event horizon about ${lenText(2 * look.bh.rs)} across`;
    else if (sceneKey === "nebula") size = `Planetary nebula: about ${lenText(2 * look.nebula.r)} across`;
    else if (sceneKey === "supernova") size = `Supernova shell: about ${lenText(2 * look.sn.r)} across`;
    else if (sceneKey === "disk") size = `Disk: about ${lenText(2 * look.disk.r)} across`;
    else if (sceneKey === "cloud" || sceneKey === "collapse") size = `Cloud: about ${lenText(2 * look.cloud.r)} across`;
    else if (S.on) size = `Radius: ${radiusText(S.R)}` + (xr ? `, ${acrossHere(drawn * 2 * XR_UNIT_M)} across here` : "");
    const on = orbitNote(R, inside, outside); if (on) notes.push(on);
    look.rings.forEach((r, i) => { const o = this.orbitObjs["ring" + i]; if (o && o.line.visible) notes.push(`Dashed ring: ${r.label}.`); });
    if (this.neb.g.visible && (this.fade.neb || 0) > 0.5 && (this.fade.star || 0) > 0.5) notes.push(`${WD_NOTE[0]}: ${WD_NOTE[1]}.`);
    if (this.pulsar.rem.visible) notes.push(`${NS_REMNANT[0]} (upper left): ${NS_REMNANT[1]}.`);
    this.info = { regime, head, size, notes };
  }
}
