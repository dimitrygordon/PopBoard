// Split-World Gravity Sandbox VR: living worlds. The Earth wind and the Jupiter sky, as pure helpers plus the GLSL they run.
// No DOM and no WebGL here, so node tests can read the clocks, the contract parsing and the shader text. All numbers come from
// ANIM in gs-config.js. Angelo's Animation contract v1 (env NOTES v1.6 / v1.5) is the spec.
import { ANIM } from "./gs-config.js";

const TAU = Math.PI * 2;
export const WIND_MATERIALS = Object.freeze(["wind_bark", "wind_leaves"]);
export const isWindMaterial = (name) => WIND_MATERIALS.includes(name);

/** Clock rates for the two animated systems. Pause freezes both; reduced motion applies ANIM.reducedMotion (0 freezes). */
export function animRates({ calm = false, paused = false } = {}) {
  if (paused) return { wind: 0, clouds: 0 };
  if (calm) return { wind: ANIM.reducedMotion.wind, clouds: ANIM.reducedMotion.clouds };
  return { wind: 1, clouds: 1 };
}
/** Advance an animation clock. A long frame is clamped to 0.1 s, like the physics step, so a stall never jumps the wind. */
export const advanceClock = (t, dt, rate) => t + Math.min(Math.max(dt, 0), 0.1) * rate;

/** Step both clocks on any object with windT and skyT (the view). The one place pause and reduced motion take effect. */
export function stepAnimClocks(c, dt, state) {
  const r = animRates(state); c.windT = advanceClock(c.windT, dt, r.wind); c.skyT = advanceClock(c.skyT, dt, r.clouds); return c;
}
/** Jupiter drops to the single v1.5 sky on low-end devices (?lowend=1 forces it, for review). */
export function isLowEnd(query, nav) {
  if (query && typeof query.get === "function" && query.get("lowend") === "1") return true;
  const mem = nav && nav.deviceMemory; return typeof mem === "number" && mem > 0 && mem <= ANIM.lowEndMemoryGB;
}

// ---- Earth wind: COLOR_0 contract ----
/** The contract: on wind_* materials COLOR_0 is VEC4 = (R sway weight, G phase, B stiffness, A flutter), not a tint. */
export const WIND_CONTRACT = Object.freeze({ itemSize: 4, R: "sway", G: "phase", B: "stiffness", A: "flutter" });
/** True when a wind mesh carries no usable weights (every sway weight and stiffness identical, e.g. an exporter wrote white).
 *  `attr` is a three.js BufferAttribute or anything with count, getX and getZ. */
export function windColorIsFlat(attr) {
  if (!attr || !attr.count) return true;
  let r0 = attr.getX(0), b0 = attr.getZ(0);
  for (let i = 1; i < attr.count; i++) if (Math.abs(attr.getX(i) - r0) > 0.01 || Math.abs(attr.getZ(i) - b0) > 0.01) return false;
  return true;
}
/** Stand-in weights from geometry height alone, used only when windColorIsFlat. Returns a Float32Array (count * 4) in the contract layout.
 *  R rises with height above the root, B is stiff on trunks and loose on leaves, G is a smooth spatial phase, A is 1 on leaf cards. */
export function synthWindWeights(pos, leaves, refHeight = ANIM.wind.refHeight) {
  const n = pos.count, out = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const r = Math.pow(Math.min(1, Math.max(0, y / refHeight)), 1.3);
    const ph = x * 0.11 + z * 0.17 + y * 0.03;
    out.set([r, ph - Math.floor(ph), leaves ? 0.25 : 0.95 - 0.6 * r, leaves ? 1 : 0], i * 4);
  }
  return out;
}
/** CPU mirror of the vertex shader's sway (world units along the wind direction), for tests and tuning. t is the wind clock. */
export function windSway({ t, x = 0, hash = 0, r = 1, g = 0, b = 0, rootHeight = 20 }, w = ANIM.wind) {
  const ph = (g + hash) * TAU, gp = t / w.gustPeriod - x * w.gustTravel;
  let gust = 0.5 + 0.5 * Math.sin(TAU * gp); gust = gust * gust * (3 - 2 * gust);
  const base = 0.5 + 0.5 * Math.sin(t * w.baseHz * TAU + ph);
  const sway = w.baseShare * base + (1 - w.baseShare) * gust * (0.7 + 0.3 * Math.sin(t * 1.7 + ph));
  return Math.min(w.tipSway * r * (1 - b) * sway, w.maxLean * rootHeight);
}
/** Shared uniform values for the wind shader. */
export function windUniformValues(w = ANIM.wind) {
  return { uWindA: [w.tipSway, w.baseHz, w.gustPeriod, w.gustTravel], uWindB: [w.baseShare, w.flutterAmp, w.flutterHz, w.maxLean], uWindD: [...w.dir] };
}
/** Vertex declarations and the displacement, spliced after #include <begin_vertex> on wind_* materials. The same chunk can be spliced
 *  into a MeshDepthMaterial to sway a shadow; the Earth half casts no shadow (only the Moon key does), so nothing wires it today. */
export const WIND_VERT_HEAD = `attribute vec4 color; uniform float uWindT; uniform vec4 uWindA; uniform vec4 uWindB; uniform vec3 uWindD;\n`;
export const WIND_VERT_BODY = `{
  mat4 gsM = modelMatrix;
  #ifdef USE_INSTANCING
  gsM = modelMatrix * instanceMatrix;
  #endif
  vec3 gsWp = (gsM * vec4(transformed, 1.0)).xyz;
  vec3 gsOrg = gsM[3].xyz;
  float gsHash = fract(sin(dot(gsOrg.xz, vec2(12.9898, 78.233))) * 43758.5453);
  float gsPh = (color.g + gsHash) * 6.2831853;
  float gsGp = uWindT / uWindA.z - dot(gsWp, uWindD) * uWindA.w;
  float gsG = 0.5 + 0.5 * sin(6.2831853 * gsGp); gsG = gsG * gsG * (3.0 - 2.0 * gsG);
  float gsBase = 0.5 + 0.5 * sin(uWindT * uWindA.y * 6.2831853 + gsPh);
  float gsSway = uWindB.x * gsBase + (1.0 - uWindB.x) * gsG * (0.7 + 0.3 * sin(uWindT * 1.7 + gsPh));
  float gsRoot = max(gsWp.y - gsOrg.y, 0.0);
  float gsDx = min(uWindA.x * color.r * (1.0 - color.b) * gsSway, uWindB.w * gsRoot);
  float gsFl = uWindB.y * color.a * (0.35 + 0.65 * gsSway) * smoothstep(0.0, 2.0, gsRoot);
  float gsFt = uWindT * uWindB.z * 6.2831853;
  vec3 gsD = uWindD * gsDx + gsFl * vec3(sin(gsFt + gsPh * 3.1 + gsWp.y * 1.7), sin(gsFt * 1.31 + gsPh * 5.3 + gsWp.x * 1.3), sin(gsFt * 0.83 + gsPh * 2.7 + gsWp.z * 1.1));
  mat3 gsM3 = mat3(gsM);
  float gsS2 = max(dot(gsM3[0], gsM3[0]), 1e-6);
  transformed += vec3(dot(gsM3[0], gsD), dot(gsM3[1], gsD), dot(gsM3[2], gsD)) / gsS2;
}
`;

// ---- Jupiter sky: ONE sphere per half, ONE pass ----
export const JUPITER_SKY_VS = `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
// color = far; color = mix(color, mid.rgb, mid.a); color = mix(color, near.rgb, near.a). The decks are blended premultiplied so the two flow
// phases cross-fade without a dark fringe. Sampling is behind the motion: content moves toward +U for R > 0.5; G > 0.5 moves it toward +V
// (image rows, so down on the sky); convection (B) lifts content slowly. At t = 0 the stack is exactly Angelo's v1.4 pano.
export const JUPITER_SKY_FS = `
uniform sampler2D tFar; uniform sampler2D tMid; uniform sampler2D tNear; uniform sampler2D tFlow;
uniform float uT; uniform float uOpacity; uniform vec4 uDeg; uniform vec4 uLat; uniform float uBoilHz;
varying vec2 vUv;
vec4 gsDeck(sampler2D tex, vec2 vel, float conv, float lat, float tA, float tB, float wA, float boil) {
  vec2 mv = vec2(vel.x / 360.0, -vel.y / 180.0 + conv / 180.0);
  vec2 base = vUv - vec2(lat * uT / 360.0, 0.0);
  vec4 a = texture2D(tex, base - mv * tA);
  vec4 b = texture2D(tex, base - mv * tB);
  return vec4((a.rgb * a.a * wA + b.rgb * b.a * (1.0 - wA)) * boil, a.a * wA + b.a * (1.0 - wA));
}
void main() {
  vec3 fl = texture2D(tFlow, vUv).rgb;
  vec2 f = (fl.rg - 0.5) * 2.0;
  float cv = (fl.b - 0.5) * 2.0 * smoothstep(0.02, 0.10, fl.b);
  float cyc = uLat.z;
  float pA = fract(uT / cyc), pB = fract(uT / cyc + 0.5);
  float wA = 1.0 - abs(1.0 - 2.0 * pA);
  float tA = (pA - 0.5) * cyc, tB = (pB - 0.5) * cyc;
  float boil = 1.0 + uLat.w * cv * sin(uT * uBoilHz * 6.2831853 + vUv.x * 90.0 + vUv.y * 55.0);
  vec3 col = texture2D(tFar, vUv - vec2(uDeg.x * uT / 360.0, 0.0)).rgb;
  vec4 mid = gsDeck(tMid, f * uDeg.y, cv * uDeg.w, uLat.x, tA, tB, wA, boil);
  col = col * (1.0 - mid.a) + mid.rgb;
  vec4 nr = gsDeck(tNear, f * uDeg.z, cv * uDeg.w, uLat.y, tA, tB, wA, boil);
  col = col * (1.0 - nr.a) + nr.rgb;
  gl_FragColor = vec4(col, uOpacity);
  gl_FragColor = linearToOutputTexel(gl_FragColor);
}`;
/** Jupiter shader uniform values from ANIM (deg/s speeds, cycle, boil). */
export function jupiterUniformValues(j = ANIM.jupiter) {
  return { uDeg: [j.farDegPerSec, j.midDegPerSec, j.nearDegPerSec, j.convectionDegPerSec], uLat: [j.midLateralDegPerSec, j.nearLateralDegPerSec, j.flowCycle, j.boil], uBoilHz: j.boilHz };
}
/** One ShaderMaterial for a half-sky: far, mid, near, flow in one pass. `shared.uT` is the one cloud clock for every half. */
export function createJupiterSkyMaterial(THREE, layers, shared) {
  const v = jupiterUniformValues();
  const mat = new THREE.ShaderMaterial({
    vertexShader: JUPITER_SKY_VS, fragmentShader: JUPITER_SKY_FS, side: THREE.DoubleSide, depthWrite: false, fog: false,
    uniforms: { tFar: { value: layers.far }, tMid: { value: layers.mid }, tNear: { value: layers.near }, tFlow: { value: layers.flow }, uT: shared.uT, uOpacity: { value: 1 },
      uDeg: { value: new THREE.Vector4(...v.uDeg) }, uLat: { value: new THREE.Vector4(...v.uLat) }, uBoilHz: { value: v.uBoilHz } },
  });
  mat.userData.gsTextures = [layers.far, layers.mid, layers.near, layers.flow];
  return mat;
}
