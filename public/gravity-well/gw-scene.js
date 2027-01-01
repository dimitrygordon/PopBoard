// Gravity Well Sandbox VR: the three.js view. Reads the sim (gw-physics.js) and draws it; never changes physics.
// The sheet's height is the same scaled -1/r as sheetHeight() in gw-physics.js, computed in the vertex shader, so the
// sheet, the trails and the wedges all sink together when the sun changes. Placeholders follow asset_formats.md.
import { SHEET, SUNS, SUN_ORDER, MARBLES, TRAIL, WEDGE, LAYOUT, LOOK, LABEL_GAP, LABEL_NEAR, LABEL_FADE, SHIPPED_LAYOUT, SHIPPED_RADIUS, SHEET_LOOK, ENV_LOOK, SUN_LOOK, MARBLE_FILL, marbleSpec, trailTint, trailTubeRadius } from "./gw-config.js";
import { sheetHeight, sunRadius, wedgeAlpha } from "./gw-physics.js";
import { planetCanvas, ringCanvas, sunCanvas, glowCanvas, labelCanvas } from "./gw-textures.js";
import { BODY_NAMES, SUN_NAMES } from "./gw-strings.js";
import { instanceModel, findByName, attachToSlot, forceUniformScale, collectMaterials, hideColliders, cloneWithMaterials, loadTexture } from "./gw-assets.js";

const HEIGHT_GLSL = /* glsl */`
uniform float uDepth, uCore, uR, uRimY;
float gwH(vec2 p) { float rr = max(length(p), uCore); return uRimY - uDepth * clamp((1.0 / rr - 1.0 / uR) / (1.0 / uCore - 1.0 / uR), 0.0, 1.0); }`;

const SHEET_VS = HEIGHT_GLSL + /* glsl */`
varying vec2 vP; varying float vH; varying vec3 vN; varying vec3 vW;
void main() {
  vec2 p = position.xz; float h = gwH(p); float e = 0.004;
  vN = normalize(vec3(gwH(p - vec2(e, 0.0)) - gwH(p + vec2(e, 0.0)), 2.0 * e, gwH(p - vec2(0.0, e)) - gwH(p + vec2(0.0, e))));
  vP = p; vH = (uRimY - h) / max(uDepth, 1e-3);
  vec4 w = modelMatrix * vec4(p.x, h, p.y, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w;
}`;
const SHEET_FS = /* glsl */`
uniform vec3 uBase, uLine, uRim, uSun, uSheen; uniform float uGrid, uGridFine, uR, uTime, uCalm, uCore, uDepth;
uniform float uSlopeGain, uRampFlat, uRampSlope, uFineStart, uFineGain, uRepeat, uHasAlbedo, uHasNormal, uNrmScale;
uniform float uFineFadeNear, uFineFadeFar, uSheenW;
uniform sampler2D uAlbedo, uNormal;
varying vec2 vP; varying float vH; varying vec3 vN; varying vec3 vW;
void main() {
  float r = length(vP); if (r > uR) discard;
  vec2 uv = (vP / (2.0 * uR) + 0.5) * uRepeat;
  vec3 base = uBase;
  if (uHasAlbedo > 0.5) base = mix(uBase, texture2D(uAlbedo, uv).rgb, 0.85);
  vec3 N = vN;
  if (uHasNormal > 0.5) {
    vec3 tn = texture2D(uNormal, uv).xyz * 2.0 - 1.0; tn.xy *= uNrmScale;
    // tangent is radial in the sheet plane
    vec3 T = normalize(vec3(vP.x, 0.0, vP.y)); vec3 B = normalize(cross(N, T));
    N = normalize(T * tn.x + N * tn.z + B * tn.y);
  }
  vec2 q = vP / uGrid; vec2 g = abs(fract(q - 0.5) - 0.5) / max(fwidth(q), vec2(1e-4));
  float line = 1.0 - min(min(g.x, g.y), 1.0);
  vec2 qf = vP / uGridFine; vec2 gf = abs(fract(qf - 0.5) - 0.5) / max(fwidth(qf), vec2(1e-4));
  float fineL = 1.0 - min(min(gf.x, gf.y), 1.0);
  float ring = 1.0 - min(abs(fract(r / (uGrid * 1.5) - 0.5) - 0.5) / max(fwidth(r / (uGrid * 1.5)), 1e-4), 1.0);
  vec3 V = normalize(cameraPosition - vW); float fres = pow(1.0 - abs(dot(V, N)), 2.0);
  float slope = clamp((1.0 - N.y) * uSlopeGain, 0.0, 1.0); float rim = smoothstep(uR * (1.0 - 0.035), uR, r);
  float wave = uCalm > 0.5 ? 0.0 : 0.5 + 0.5 * sin(r * 34.0 - uTime * 1.3);
  vec3 col = base * (0.65 + 0.5 * vH) + uSun * 0.55 * pow(vH, 4.0);
  col += uLine * line * (uRampFlat + uRampSlope * slope + 0.25 * vH) * (0.9 + 0.1 * wave);
  float eye = length(cameraPosition - vW);
  float fineFade = 1.0 - smoothstep(uFineFadeNear, uFineFadeFar, eye);
  float fine = clamp((slope - uFineStart) * uFineGain, 0.0, 1.0);
  col += uLine * fineL * (0.27 + 1.65 * slope) * fine * fineFade;
  col += uLine * ring * 0.08 * (1.0 - rim);
  col += uRim * rim * 0.6 + uSheen * fres * 0.45;
  // faked satin band along the radial tangent toward the sun
  vec3 T = normalize(vec3(vP.x, 0.0, vP.y)); vec3 L = normalize(vec3(-vP.x, 0.2, -vP.y));
  col *= 1.0 + 0.35 * pow(max(dot(T, L), 0.0), 8.0);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const TRAIL_VS = HEIGHT_GLSL + /* glsl */`
attribute float aT; attribute float aSide; uniform float uNow, uLife, uFade, uLift; varying float vA; varying float vS;
void main() {
  vec2 p = position.xz; vS = aSide;
  float age = uNow - aT; float fadeStart = uLife * (1.0 - uFade);
  vA = age >= uLife ? 0.0 : 1.0 - smoothstep(fadeStart, uLife, age);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p.x, gwH(p) + uLift, p.y, 1.0); }`;
const TRAIL_FS = /* glsl */`
uniform vec3 uColor; uniform float uGain; varying float vA; varying float vS;
void main() { float edge = 1.0 - abs(vS); float a = vA * smoothstep(0.0, 0.7, edge) * uGain;
  gl_FragColor = vec4(uColor * (0.6 + 0.5 * edge), a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const WEDGE_VS = HEIGHT_GLSL + /* glsl */`
attribute float aT; attribute vec3 aColor; attribute float aA;
uniform float uNow, uLife, uLift;
varying float vA; varying vec3 vC; varying float vBase; varying float vR;
void main() {
  vec2 p = position.xz; vC = aColor; vBase = aA; vR = length(p);
  vA = 1.0;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p.x, gwH(p) + uLift, p.y, 1.0);
}`;
const WEDGE_FS = /* glsl */`
uniform float uCore, uNearMode, uNearStart, uNearEnd;
varying float vA; varying vec3 vC; varying float vBase; varying float vR;
void main() {
  float a = vBase * sqrt(max(vA, 0.0));
  float lo = uCore + uNearStart, hi = uCore + uNearEnd;
  if (uNearMode > 0.5 && uNearMode < 1.5) {
    // fade: drop the fill toward the star; edges keep their full a (they are a separate pass with aEdge flag via vBase already including edge alpha)
    float fade = smoothstep(lo, hi, vR);
    if (vBase < 0.8) a *= fade;  // fill only; radial edges stay at full alpha
  } else {
    // boost: raise fill near the star, cap so the corona does not swallow the fans
    float near = 1.0 - smoothstep(lo, hi, vR);
    a = mix(a, min(0.85, a + 0.18), near);
  }
  gl_FragColor = vec4(vC, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const SUN_VS = /* glsl */`varying vec3 vN; varying vec3 vV; varying vec2 vUv;
void main() { vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`;
const SUN_FS = /* glsl */`uniform sampler2D uMap; uniform vec3 uColor, uGlow; uniform float uTime; varying vec3 vN; varying vec3 vV; varying vec2 vUv;
void main() { float mu = clamp(dot(normalize(vN), normalize(vV)), 0.0, 1.0);
  float g = texture2D(uMap, vUv + vec2(uTime * 0.004, 0.0)).r;
  vec3 col = uColor * (0.5 + 0.55 * g) * (0.5 + 0.5 * pow(mu, 0.6)) * 1.12 + uGlow * pow(1.0 - mu, 2.5) * 0.7;
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
/** Shipped sun disc: display-referred core/limb (no ACES crush) with a shader-side limb term and granulation from the emissive map. */
const SHIPPED_SUN_FS = /* glsl */`uniform sampler2D uMap; uniform vec3 uCenter, uLimb; uniform float u1, u2, uk, uGranAmp;
varying vec3 vN; varying vec3 vV; varying vec2 vUv;
void main() {
  float mu = clamp(dot(normalize(vN), normalize(vV)), 0.0, 1.0);
  float I = pow(max(1.0 - u1 * (1.0 - mu) - u2 * pow(1.0 - mu, 2.0), 0.0), uk);
  float g = dot(texture2D(uMap, vUv).rgb, vec3(0.3333));
  vec3 col = mix(uLimb, uCenter, I);
  col *= 1.0 + (g - 0.5) * uGranAmp * 2.0;
  col = min(col, vec3(0.96));
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

/** Back-face glow shell: full glow where the inner limb meets the disc, falling off smoothly outward. */
const GLOW_SHELL_VS = /* glsl */`precision highp float;
varying highp vec3 vViewPos; varying highp vec3 vCenterView;
void main() {
  vViewPos = (modelViewMatrix * vec4(position, 1.0)).xyz;
  vCenterView = (modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  gl_Position = projectionMatrix * vec4(vViewPos, 1.0);
}`;
const GLOW_SHELL_FS = /* glsl */`precision highp float;
uniform vec3 uColor; uniform float uGain, uInner;
varying highp vec3 vViewPos; varying highp vec3 vCenterView;
void main() {
  vec3 P = vViewPos, C = vCenterView;
  float Rs = max(length(P - C), 1e-5);
  float plen = max(length(P), 1e-5);
  // impact parameter of the camera ray, in units of the shell radius (0 at the core, 1 at the silhouette)
  float b = clamp(length(cross(P, C)) / (plen * Rs), 0.0, 1.0);
  // full glow at the disc edge (b = R/Rs = uInner), smoothstep to 0 at the outer silhouette; no gap, no dither
  float a = uGain * (1.0 - smoothstep(uInner, 1.0, b));
  gl_FragColor = vec4(uColor * a, a);
  #include <colorspace_fragment>
}`;

/** One fading trail: a flat ribbon lying on the sheet (offsets in the sheet plane, height from gwH in the shader). */
class TrailMesh {
  constructor(T, U, color, asGlow = false) {
    const N = TRAIL.maxPoints; this.T = T;
    const g = new T.BufferGeometry();
    this.pos = new Float32Array(N * 2 * 3); this.at = new Float32Array(N * 2); this.side = new Float32Array(N * 2);
    for (let i = 0; i < N; i++) { this.side[i * 2] = -1; this.side[i * 2 + 1] = 1; }
    const idx = []; for (let i = 0; i < N - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    g.setIndex(idx); g.setAttribute("position", new T.BufferAttribute(this.pos, 3).setUsage(T.DynamicDrawUsage));
    g.setAttribute("aT", new T.BufferAttribute(this.at, 1).setUsage(T.DynamicDrawUsage)); g.setAttribute("aSide", new T.BufferAttribute(this.side, 1));
    g.setDrawRange(0, 0); g.boundingSphere = new T.Sphere(new T.Vector3(0, SHEET.rimY, 0), SHEET.radius * 1.5);
    const col = new T.Color(color);
    if (!asGlow) col.lerp(new T.Color(0xffffff), TRAIL.coreWhiten);
    else col.multiplyScalar(TRAIL.glowAlpha);
    this.mat = new T.ShaderMaterial({ vertexShader: TRAIL_VS, fragmentShader: TRAIL_FS, transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide,
      uniforms: { ...U, uNow: { value: 0 }, uLife: { value: TRAIL.maxLife }, uFade: { value: TRAIL.fade }, uLift: { value: TRAIL.lift }, uColor: { value: col }, uGain: { value: 1 } } });
    const core = new T.Mesh(g, this.mat); core.frustumCulled = false; core.renderOrder = 3; core.material.uniforms.uColor.value = col;
    this.g = g; this.width = TRAIL.width; this._isGlow = asGlow;
    if (asGlow) { this.mat.opacity = TRAIL.glowAlpha; this.mesh = core; }
    else {
      this.glow = new TrailMesh(T, U, color, true);
      const grp = new T.Group(); grp.add(this.glow.mesh, core); grp.frustumCulled = false;
      this.mesh = grp;
    }
  }
  sync(tr, now, life, width, opts = {}) {
    if (this.glow) this.glow.sync(tr, now, life, width, opts);
    const p = tr.pts, n = Math.min(p.length, TRAIL.maxPoints); this.mat.uniforms.uNow.value = now; this.mat.uniforms.uLife.value = life;
    this.mat.uniforms.uGain.value = opts.gain != null ? opts.gain : 1;
    const tail = TRAIL.tailScale, glowW = this._isGlow ? TRAIL.glowScale : 1;
    for (let i = 0; i < n; i++) {
      const u = n < 2 ? 1 : i / (n - 1); // 0 at the tail, 1 at the head
      const w = width * (tail + (1 - tail) * u) * glowW;
      const a = p[Math.max(0, i - 1)], b = p[Math.min(n - 1, i + 1)]; let dx = b.x - a.x, dz = b.z - a.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      const ox = -dz * w * 0.5, oz = dx * w * 0.5, k = i * 6;
      this.pos[k] = p[i].x + ox; this.pos[k + 1] = 0; this.pos[k + 2] = p[i].z + oz; this.pos[k + 3] = p[i].x - ox; this.pos[k + 4] = 0; this.pos[k + 5] = p[i].z - oz;
      this.at[i * 2] = this.at[i * 2 + 1] = p[i].t;
    }
    this.g.attributes.position.needsUpdate = true; this.g.attributes.aT.needsUpdate = true; this.g.setDrawRange(0, Math.max(0, n - 1) * 6);
  }
  dispose() { this.g.dispose(); this.mat.dispose(); if (this.glow) this.glow.dispose(); }
}


export class WellView {
  constructor(T, S, opts = {}) {
    this.T = T; this.S = S; this.opts = opts; this.low = !!opts.lowEnd; this.calm = !!opts.calm;
    this.root = new T.Group(); this.pickables = []; this.marbleMeshes = new Map(); this.trailMeshes = new Map(); this.time = 0;
    this.shipped = {}; this.assetsReady = false; this.traySize = { w: LAYOUT.tray.w, d: LAYOUT.tray.d };
    this._camPos = new T.Vector3(); this._facePos = new T.Vector3(); this._aim = new T.Vector3();
    this.sheetG = new T.Group(); this.sheetG.position.set(0, 0, SHEET.centerZ); this.root.add(this.sheetG);
    this.U = { uDepth: { value: S.depth }, uCore: { value: sunRadius(S) }, uR: { value: SHEET.radius }, uRimY: { value: SHEET.rimY } };
    this.texSize = this.low ? 256 : 512; this.planetTex = {}; this.held = {};
    this.buildEnv(); this.buildSheet(); this.buildSun(); this.buildStand(); this.buildPedestal(); this.buildWedges();
  }
  tex(canvas, srgb = true) { const t = new this.T.CanvasTexture(canvas); if (srgb) t.colorSpace = this.T.SRGBColorSpace; t.anisotropy = 4; return t; }
  label(text, h = 0.024) {
    h *= this.opts.labelScale || 1; const T = this.T, L = labelCanvas(text), m = new T.SpriteMaterial({ map: this.tex(L.canvas), transparent: true, depthWrite: false, depthTest: true });
    const s = new T.Sprite(m); s.scale.set(h * L.aspect, h, 1); s.renderOrder = 6; s.userData.isLabel = true; s.userData.labelAspect = L.aspect; s.raycast = () => {}; s.center.set(0.5, 0); return s;
  }
  /** A tray-slot name: hidden until a hand, pointer, or grab comes near, then a quick fade. */
  trayLabel(text, y) {
    const lab = this.label(text, 0.019);
    lab.position.set(0, y, 0); lab.material.opacity = 0; lab.visible = false; lab.userData.fade = 0;
    return lab;
  }
  pick(obj, data) { obj.userData.pick = data; this.pickables.push(obj); return obj; }
  /** The pick data of a raycast hit (walks up to the object that carries it). */
  static resolve(o) { while (o) { if (o.userData && o.userData.pick) return o.userData.pick; o = o.parent; } return null; }

  buildEnv() {
    const T = this.T;
    this.root.add(new T.HemisphereLight(0x8fb0ff, 0x10121c, 0.55));
    const key = new T.DirectionalLight(0xdfe8ff, 0.7); key.position.set(-1.5, 3, 1.5); this.root.add(key);
    // stars
    const n = this.low ? 700 : 1600, pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const u = Math.random() * 2 - 1, th = Math.random() * Math.PI * 2, s = Math.sqrt(1 - u * u), r = 60; pos.set([r * s * Math.cos(th), Math.abs(r * u) * 0.9 + 2, r * s * Math.sin(th)], i * 3); const w = 0.6 + Math.random() * 0.4, tint = Math.random(); col.set([w * (0.85 + 0.15 * tint), w * 0.9, w], i * 3); }
    const g = new T.BufferGeometry(); g.setAttribute("position", new T.BufferAttribute(pos, 3)); g.setAttribute("color", new T.BufferAttribute(col, 3));
    this.root.add(new T.Points(g, new T.PointsMaterial({ size: 1.6, sizeAttenuation: false, vertexColors: true, depthWrite: false })));
    // floor: dark stone disc that fades into the stars, plus a comfort ring around the sheet
    const floor = new T.Mesh(new T.CircleGeometry(ENV_LOOK.floorR, 64), new T.MeshBasicMaterial({ color: 0x0a0b0e, transparent: true, opacity: 0.9, depthWrite: false }));
    floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0.001, SHEET.centerZ); this.root.add(floor); this.floor = floor;
    const comfort = new T.Mesh(new T.TorusGeometry(ENV_LOOK.comfortR, ENV_LOOK.comfortTube, 8, 128), new T.MeshBasicMaterial({ color: LOOK.gridLine, transparent: true, opacity: ENV_LOOK.comfortOpacity, depthWrite: false }));
    comfort.rotation.x = -Math.PI / 2; comfort.position.set(0, 0.004, SHEET.centerZ); this.root.add(comfort);
  }

  buildSheet() {
    const T = this.T, NR = this.low ? SHEET.ringsLow : SHEET.rings, NS = this.low ? SHEET.segmentsLow : SHEET.segments, R = SHEET.radius;
    const pos = [0, 0, 0], idx = [];
    for (let i = 1; i <= NR; i++) { const r = R * Math.pow(i / NR, 1.6); for (let j = 0; j < NS; j++) { const a = j / NS * Math.PI * 2; pos.push(r * Math.cos(a), 0, r * Math.sin(a)); } }
    for (let j = 0; j < NS; j++) idx.push(0, 1 + ((j + 1) % NS), 1 + j);
    for (let i = 1; i < NR; i++) for (let j = 0; j < NS; j++) { const a = 1 + (i - 1) * NS + j, b = 1 + (i - 1) * NS + (j + 1) % NS, c = a + NS, d = b + NS; idx.push(a, b, c, b, d, c); }
    const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
    g.boundingSphere = new T.Sphere(new T.Vector3(0, SHEET.rimY - 0.15, 0), R * 1.2);
    const SL = SHEET_LOOK;
    this.sheetMat = new T.ShaderMaterial({ vertexShader: SHEET_VS, fragmentShader: SHEET_FS, side: T.DoubleSide, extensions: {},
      uniforms: { ...this.U, uBase: { value: new T.Color(LOOK.sheet) }, uLine: { value: new T.Color(LOOK.gridLine) }, uRim: { value: new T.Color(LOOK.rim) }, uSun: { value: new T.Color(SUNS[this.S.sun.id].color) },
        uSheen: { value: new T.Color(SL.sheenColor) },
        uGrid: { value: SL.gridMajor }, uGridFine: { value: SL.gridFine }, uTime: { value: 0 }, uCalm: { value: this.calm ? 1 : 0 },
        uSlopeGain: { value: SL.slopeGain }, uRampFlat: { value: SL.rampFlat }, uRampSlope: { value: SL.rampSlope },
        uFineStart: { value: SL.fineStart }, uFineGain: { value: SL.fineGain }, uRepeat: { value: SL.weaveRepeat },
        uHasAlbedo: { value: 0 }, uHasNormal: { value: 0 }, uNrmScale: { value: SL.normalScale },
        uFineFadeNear: { value: SL.fineFadeNear }, uFineFadeFar: { value: SL.fineFadeFar }, uSheenW: { value: SL.sheen },
        uAlbedo: { value: null }, uNormal: { value: null } } });
    // not in pickables: the mesh is flat and only displaced in the shader, so input hit-tests the sheet analytically (sheetPoint)
    this.sheet = new T.Mesh(g, this.sheetMat); this.sheet.frustumCulled = false; this.sheetG.add(this.sheet);
    const rim = new T.Mesh(new T.TorusGeometry(R, 0.007, 10, this.low ? 96 : 192), new T.MeshBasicMaterial({ color: LOOK.rim })); rim.rotation.x = Math.PI / 2; rim.position.y = SHEET.rimY; this.sheetG.add(rim);
    const halo = new T.Mesh(new T.RingGeometry(R, R + 0.05, 128), new T.MeshBasicMaterial({ color: LOOK.rim, transparent: true, opacity: 0.12, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending }));
    halo.rotation.x = -Math.PI / 2; halo.position.y = SHEET.rimY; halo.material.opacity = SHEET_LOOK.haloOpacity; this.sheetG.add(halo);
  }

  sunMaterial(id) {
    const T = this.T, s = SUNS[id]; if (!this.sunTex) { this.sunTex = this.tex(sunCanvas(this.low ? 128 : 256), false); this.sunTex.wrapS = T.RepeatWrapping; }
    return new T.ShaderMaterial({ vertexShader: SUN_VS, fragmentShader: SUN_FS, uniforms: { uMap: { value: this.sunTex }, uColor: { value: new T.Color(s.color) }, uGlow: { value: new T.Color(s.glow) }, uTime: { value: 0 } } });
  }
  wrapShippedSun(id, root) {
    const T = this.T, s = SUNS[id];
    hideColliders(root);
    const core = findByName(root, s.node) || root;
    const corona = findByName(root, "sun_corona");
    if (corona) { corona.renderOrder = 1; corona.userData.noPick = true; corona.raycast = () => {}; }
    const collider = findByName(root, "collider_sphere");
    const g = new T.Group(); g.name = s.node;
    // Limb darkening is baked on the +Z face. A face rig yaws and pitches toward the camera;
    // the collider stays on the unrotated group, and name labels are added to the group, not the face.
    if (collider && collider.parent) { collider.parent.remove(collider); g.add(collider); }
    const face = new T.Group(); face.name = "sun_face"; face.add(root); g.add(face);
    g.userData.core = core; g.userData.glow = corona || null; g.userData.face = face;
    g.userData.shipped = true; g.userData.mats = collectMaterials(g);
    // Angelo's sun_corona is a flat XY quad (~2.4x radius, z=0) on the face rig. At oblique
    // stand angles it reads as a second disc, and it doubles our centered halo sprite. Hide it
    // on every sun; the one halo is the additive sprite on the unrotated group, same for all three.
    root.traverse((o) => {
      if (!o.isMesh || !o.material) return;
      if (/corona/i.test((o.name || "") + " " + (o.material.name || ""))) o.visible = false;
    });
    this.applyShippedSunDisc(id, core);
    this.addSunHalo(g, id);
    forceUniformScale(g);
    return g;
  }
  /** Replace the PBR emissive with a display-referred limb shader so the disc reads as a light, not a matte ball. */
  applyShippedSunDisc(id, core) {
    const T = this.T, look = SUN_LOOK[id]; if (!core || !core.isMesh || !look) return;
    const src = core.material || {};
    const map = src.emissiveMap || src.map;
    if (map) { map.colorSpace = T.SRGBColorSpace; map.needsUpdate = true; }
    core.material = new T.ShaderMaterial({
      vertexShader: SUN_VS, fragmentShader: SHIPPED_SUN_FS, toneMapped: false,
      uniforms: {
        uMap: { value: map },
        uCenter: { value: new T.Color(look.center) }, uLimb: { value: new T.Color(look.limb) },
        u1: { value: look.u1 }, u2: { value: look.u2 }, uk: { value: look.k }, uGranAmp: { value: look.granAmp },
      },
    });
  }
  /** Additive BackSide glow shell at ~1.25x radius: fresnel-bright at the limb, always centered. */
  addSunHalo(g, id) {
    const T = this.T, s = SUNS[id], look = SUN_LOOK[id]; if (!look) return;
    if (!this.shellGeo) this.shellGeo = new T.SphereGeometry(1, 48, 32);
    const mat = new T.ShaderMaterial({
      vertexShader: GLOW_SHELL_VS, fragmentShader: GLOW_SHELL_FS, toneMapped: false,
      transparent: true, depthTest: true, depthWrite: false, side: T.BackSide,
      blending: T.AdditiveBlending, premultipliedAlpha: true,
      uniforms: {
        uColor: { value: new T.Color(look.glow) },
        uGain: { value: look.glowOpacity },
        uInner: { value: 1 / (look.shell || 1.25) },
      },
    });
    const shell = new T.Mesh(this.shellGeo, mat);
    shell.scale.setScalar(s.radius * (look.shell || 1.25));
    shell.renderOrder = 2; shell.userData.noPick = true; shell.raycast = () => {};
    g.add(shell); g.userData.halo = shell;
  }
  /** Point a shipped sun's baked +Z face at the camera (three.js lookAt aims -Z, so aim at the anti-camera point). */
  orientSunFace(face, camera) {
    if (!face || !camera) return;
    const cam = camera.getWorldPosition(this._camPos); const pos = face.getWorldPosition(this._facePos);
    this._aim.copy(pos).multiplyScalar(2).sub(cam);
    face.lookAt(this._aim);
  }
  sunMesh(id) {
    const T = this.T, s = SUNS[id];
    const proto = this.shipped[s.node];
    if (proto) return this.wrapShippedSun(id, cloneWithMaterials(proto));
    const g = new T.Group(), m = new T.Mesh(new T.SphereGeometry(s.radius, 48, 32), this.sunMaterial(id)); g.add(m);
    const glow = new T.Sprite(new T.SpriteMaterial({ map: this.coronaTex || (this.coronaTex = this.tex(glowCanvas(128), false)), color: s.glow, transparent: true, depthWrite: false, blending: T.AdditiveBlending, opacity: 0.75 }));
    glow.scale.setScalar(s.radius * 4.2); glow.renderOrder = 1; glow.userData.noPick = true; glow.raycast = () => {}; g.add(glow); g.userData.core = m; g.userData.glow = glow; g.name = s.node; return g;
  }
  buildSun() {
    const T = this.T; this.sunG = new T.Group(); this.sheetG.add(this.sunG); this.activeSun = null;
    this.sunLight = new T.PointLight(0xffffff, 2.2, 0, 0); this.sunG.add(this.sunLight);
    this.sunLabel = this.label(SUN_NAMES[this.S.sun.id], 0.03); this.sunG.add(this.sunLabel);
    this.setActiveSun(this.S.sun.id);
  }
  setActiveSun(id, force = false) {
    if (this.activeSunId === id && !force) return; this.activeSunId = id;
    if (this.activeSun) { this.sunG.remove(this.activeSun); const i = this.pickables.indexOf(this.activeSun); if (i >= 0) this.pickables.splice(i, 1); }
    this.activeSun = this.pick(this.sunMesh(id), { activeSun: id }); forceUniformScale(this.activeSun); this.sunG.add(this.activeSun);
    this.sunLight.color.set(SUNS[id].glow); this.sheetMat.uniforms.uSun.value.set(SUNS[id].color);
    const L = labelCanvas(SUN_NAMES[id]), lh = 0.03 * (this.opts.labelScale || 1); this.sunLabel.material.map.dispose(); this.sunLabel.material.map = this.tex(L.canvas); this.sunLabel.scale.set(lh * L.aspect, lh, 1);
    if (this.standSuns) for (const [k, g] of Object.entries(this.standSuns)) g.visible = k !== id;
  }

  buildStand() {
    const T = this.T, L = LAYOUT.stand, mat = new T.MeshStandardMaterial({ color: LOOK.stand, roughness: 0.55, metalness: 0.3 }), metal = new T.MeshStandardMaterial({ color: LOOK.metal, roughness: 0.35, metalness: 0.8 });
    const g = new T.Group(); g.position.set(L.x, 0, L.z); g.name = "sun_stand"; this.root.add(g); this.standG = g; this.standSuns = {}; this.standSlots = {};
    const len = L.slotGap * 3;
    const top = new T.Mesh(new T.BoxGeometry(0.4, 0.04, len), mat); top.position.y = L.topY - 0.02; g.add(top);
    const leg = new T.Mesh(new T.CylinderGeometry(0.05, 0.08, L.topY - 0.04, 20), mat); leg.position.y = (L.topY - 0.04) / 2; g.add(leg);
    SUN_ORDER.forEach((id, i) => {
      const s = SUNS[id], z = (i - 1) * L.slotGap, slot = new T.Group(); slot.name = s.slot; slot.position.set(0, L.topY, z); g.add(slot); this.standSlots[id] = slot;
      const cradle = new T.Mesh(new T.TorusGeometry(s.radius * 0.62, 0.008, 10, 40), metal); cradle.rotation.x = Math.PI / 2; cradle.position.y = 0.012; slot.add(cradle);
      const sun = this.sunMesh(id); sun.userData.glow.scale.setScalar(s.radius * 2.6); sun.userData.glow.material.opacity = 0.45; sun.position.y = s.radius * 0.8 + 0.012; slot.add(this.pick(sun, { standSun: id })); this.standSuns[id] = sun;
      const lab = this.label(s.name, 0.026); lab.position.set(0, s.radius + LABEL_GAP, 0); sun.add(lab);
    });
    for (const [k, sun] of Object.entries(this.standSuns)) sun.visible = k !== this.S.sun.id;
  }

  buildPedestal() {
    const T = this.T, P = LAYOUT.pedestal, mat = new T.MeshStandardMaterial({ color: LOOK.pedestal, roughness: 0.6, metalness: 0.25 }), metal = new T.MeshStandardMaterial({ color: LOOK.metal, roughness: 0.35, metalness: 0.8 });
    const g = new T.Group(); g.position.set(P.x, 0, P.z); this.root.add(g); this.pedG = g; g.name = "pedestal";
    const top = new T.Mesh(new T.BoxGeometry(P.w, 0.04, P.d), mat); top.position.y = P.topY - 0.02; g.add(top);
    const col = new T.Mesh(new T.BoxGeometry(0.16, P.topY - 0.04, 0.16), mat); col.position.y = (P.topY - 0.04) / 2; g.add(col);
    // tray: 50 x 15 cm, slot_<body> empties in size order along x
    const TR = LAYOUT.tray, tray = new T.Group(); tray.name = "tray"; tray.position.set(0, P.topY, TR.z - P.z); g.add(tray); this.tray = tray;
    const trayMat = new T.MeshStandardMaterial({ color: 0x23305e, roughness: 0.5, metalness: 0.2 });
    const base = new T.Mesh(new T.BoxGeometry(TR.w, TR.h, TR.d), trayMat); base.position.y = TR.h / 2; tray.add(this.pick(base, { tray: true }));
    this.trayMarbles = {}; this.traySlots = {};
    const gap = TR.w / MARBLES.length;
    MARBLES.forEach((spec, i) => {
      const slot = new T.Group(); slot.name = spec.slot; slot.position.set(-TR.w / 2 + gap * (i + 0.5), TR.h, 0); tray.add(slot); this.traySlots[spec.body] = slot;
      const cup = new T.Mesh(new T.TorusGeometry(Math.min(spec.radius * 0.8, gap * 0.4), 0.003, 8, 28), metal); cup.rotation.x = Math.PI / 2; slot.add(cup);
      const m = this.marbleMesh(spec.body); m.position.y = spec.radius * 0.85; slot.add(this.pick(m, { trayBody: spec.body })); this.trayMarbles[spec.body] = m;
      const lab = this.trayLabel(spec.name, spec.radius * 0.85 + spec.radius + LABEL_GAP); slot.add(lab); m.userData.trayLabel = lab;
    });
    // glow-wedge button and reset control: hit_* press points, icons only
    const btn = (key, dx, dz, r, color, glyph) => {
      const grp = new T.Group(); grp.position.set(dx, P.topY, dz); grp.name = key; g.add(grp);
      const ring = new T.Mesh(new T.CylinderGeometry(r * 1.15, r * 1.25, 0.02, 32), metal); ring.position.y = 0.01; grp.add(ring);
      const capMat = new T.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.25, roughness: 0.4 });
      const cap = new T.Mesh(new T.CylinderGeometry(r, r, 0.025, 32), capMat); cap.position.y = 0.032; grp.add(cap);
      const icon = new T.Mesh(new T.CircleGeometry(r * 0.8, 32), new T.MeshBasicMaterial({ map: this.tex(glyph), transparent: true, depthWrite: false })); icon.rotation.x = -Math.PI / 2; icon.position.y = 0.0452; grp.add(icon);
      const hit = new T.Object3D(); hit.name = "hit_" + key; hit.position.y = 0.045; grp.add(hit);
      this.pick(cap, { button: key }); this.pick(icon, { button: key });
      return { grp, cap, capMat, hit, press: 0 };
    };
    this.wedgeBtn = btn("wedge_button", LAYOUT.wedgeButton.dx, LAYOUT.wedgeButton.dz + (LAYOUT.tray.z - P.z) - 0.05, LAYOUT.wedgeButton.r, 0xffc860, fanGlyph());
    this.resetBtn = btn("reset", LAYOUT.reset.dx, LAYOUT.reset.dz + (LAYOUT.tray.z - P.z) - 0.05, LAYOUT.reset.r, 0x7ad0ff, resetGlyph());
    // catch bin: open cup at the back of the pedestal
    const B = LAYOUT.bin, bin = new T.Group(); bin.name = "catch_bin"; bin.position.set(B.dx, P.topY, B.dz); g.add(bin); this.bin = bin;
    const wall = new T.Mesh(new T.CylinderGeometry(B.r, B.r * 0.85, B.h, 40, 1, true), new T.MeshStandardMaterial({ color: 0x2a3768, roughness: 0.5, metalness: 0.3, side: T.DoubleSide })); wall.position.y = B.h / 2; bin.add(this.pick(wall, { bin: true }));
    const floor = new T.Mesh(new T.CircleGeometry(B.r * 0.85, 40), new T.MeshStandardMaterial({ color: 0x0b1030 })); floor.rotation.x = -Math.PI / 2; floor.position.y = 0.004; bin.add(floor);
    const lip = new T.Mesh(new T.TorusGeometry(B.r, 0.006, 8, 48), new T.MeshBasicMaterial({ color: LOOK.rim })); lip.rotation.x = Math.PI / 2; lip.position.y = B.h; bin.add(lip);
  }
  /** World-space press points and drop zones, for XR pokes and releases. */
  zones() {
    const T = this.T, w = (o) => o.getWorldPosition(new T.Vector3());
    const binHit = this.binHit || this.bin;
    return { wedge: w(this.wedgeBtn.hit), reset: w(this.resetBtn.hit), bin: w(binHit), binR: this.binR || LAYOUT.bin.r, binH: this.binH || LAYOUT.bin.h, tray: w(this.tray), trayW: this.traySize.w, trayD: this.traySize.d };
  }

  planetMap(look) { return this.planetTex[look] || (this.planetTex[look] = this.tex(planetCanvas(look, this.texSize))); }
  marbleMesh(body, own = false) {
    const T = this.T, spec = marbleSpec(body), shipped = this.shipped[body];
    if (shipped) {
      const g = new T.Group(); g.name = spec.node; g.add(cloneWithMaterials(shipped));
      hideColliders(g); g.userData.mats = collectMaterials(g); g.userData.shipped = true;
      this.applyMarbleFill(g.userData.mats);
      if (own) for (const mt of g.userData.mats) { mt.transparent = true; mt.depthWrite = mt.depthWrite && mt.name !== "saturn_ring"; }
      return g;
    }
    const g = new T.Group(); g.name = spec.node;
    const mat = new T.MeshStandardMaterial({ map: this.planetMap(spec.look), roughness: body === "earth" || body === "neptune" ? 0.55 : 0.85, metalness: 0, transparent: own });
    const ball = new T.Mesh(new T.SphereGeometry(spec.radius, this.low ? 20 : 32, this.low ? 14 : 22), mat); g.add(ball); g.userData.mats = [mat]; this.applyMarbleFill(g.userData.mats);
    if (body === "saturn") {
      const rg = new T.RingGeometry(spec.radius * 1.25, spec.radius * 2.2, 64, 1); const uv = rg.attributes.uv, p = rg.attributes.position;
      for (let i = 0; i < uv.count; i++) { const r = Math.hypot(p.getX(i), p.getY(i)); uv.setXY(i, (r - spec.radius * 1.25) / (spec.radius * 0.95), 0.5); }
      const rmat = new T.MeshStandardMaterial({ map: this.ringTex || (this.ringTex = this.tex(ringCanvas())), transparent: true, side: T.DoubleSide, depthWrite: false, roughness: 0.9, emissive: 0x101010 });
      const ring = new T.Mesh(rg, rmat); ring.rotation.x = -Math.PI / 2 + 0.47; g.add(ring); g.userData.mats.push(rmat);
    }
    return g;
  }

  buildWedges() {
    const T = this.T, g = new T.BufferGeometry(), max = 90000;
    this.wPos = new Float32Array(max * 3); this.wT = new Float32Array(max); this.wC = new Float32Array(max * 3); this.wA = new Float32Array(max); this.wMax = max;
    g.setAttribute("position", new T.BufferAttribute(this.wPos, 3).setUsage(T.DynamicDrawUsage));
    g.setAttribute("aT", new T.BufferAttribute(this.wT, 1).setUsage(T.DynamicDrawUsage));
    g.setAttribute("aColor", new T.BufferAttribute(this.wC, 3).setUsage(T.DynamicDrawUsage));
    g.setAttribute("aA", new T.BufferAttribute(this.wA, 1).setUsage(T.DynamicDrawUsage));
    g.setDrawRange(0, 0); this.wG = g;
    const nearMode = this.opts.wedgeNear === "fade" ? 1 : 2;
    this.wMat = new T.ShaderMaterial({ vertexShader: WEDGE_VS, fragmentShader: WEDGE_FS, transparent: true, depthWrite: false, depthTest: true, side: T.DoubleSide,
      blending: T.AdditiveBlending,
      uniforms: { ...this.U, uNow: { value: 0 }, uLife: { value: 1 }, uLift: { value: WEDGE.lift },
        uNearMode: { value: nearMode }, uNearStart: { value: WEDGE.nearFadeStart }, uNearEnd: { value: WEDGE.nearFadeEnd } } });
    this.wMesh = new T.Mesh(g, this.wMat); this.wMesh.frustumCulled = false; this.wMesh.renderOrder = 4; this.sheetG.add(this.wMesh);
    this.cA = new T.Color(LOOK.wedgeLight); this.cB = new T.Color(LOOK.wedgeDark); this.cEdge = new T.Color(LOOK.wedgeEdge);
  }
  syncWedges() {
    const S = this.S, K = 6, core = sunRadius(S) * 0.98, width = WEDGE.edgeWidth; let n = 0;
    const push = (x, z, t, c, a) => { if (n >= this.wMax) return; this.wPos[n * 3] = x; this.wPos[n * 3 + 1] = 0; this.wPos[n * 3 + 2] = z; this.wT[n] = t; this.wC[n * 3] = c.r; this.wC[n * 3 + 1] = c.g; this.wC[n * 3 + 2] = c.b; this.wA[n] = a; n++; };
    const line = (x0, z0, x1, z1, t, c, a) => {
      const dx = x1 - x0, dz = z1 - z0, L = Math.hypot(dx, dz) || 1, ox = -dz / L * width * 0.5, oz = dx / L * width * 0.5;
      push(x0 + ox, z0 + oz, t, c, a); push(x0 - ox, z0 - oz, t, c, a); push(x1 + ox, z1 + oz, t, c, a);
      push(x0 - ox, z0 - oz, t, c, a); push(x1 - ox, z1 - oz, t, c, a); push(x1 + ox, z1 + oz, t, c, a);
    };
    const edges = [];
    for (const w of S.wedges) {
      const fade = wedgeAlpha(S, w); if (fade <= 0) continue;
      const aT = S.t - (1 - fade) * WEDGE.life;
      const dark = !!(w.k % 2), c = dark ? this.cB : this.cA, fill = (dark ? WEDGE.alphaDark : WEDGE.alphaLight) * fade;
      const p = w.pts; if (p.length < 2) continue; // light, then dark, of one hue
      const stride = p.length > 16 ? 2 : 1;
      for (let i = 0; i < p.length - 1; i += stride) {
        const a = p[i], b = p[Math.min(p.length - 1, i + stride)];
        const ra = Math.hypot(a.x, a.z), rb = Math.hypot(b.x, b.z);
        // radial bands from the sun's edge out to the path, each vertex on the curved sheet
        for (let k = 0; k < K; k++) {
          const s0 = k / K, s1 = (k + 1) / K, f = (s, r) => (core + (r - core) * Math.pow(s, 1.4)) / (r || 1);
          const a0 = f(s0, ra), a1 = f(s1, ra), b0 = f(s0, rb), b1 = f(s1, rb);
          push(a.x * a0, a.z * a0, aT, c, fill); push(b.x * b0, b.z * b0, aT, c, fill); push(a.x * a1, a.z * a1, aT, c, fill);
          push(b.x * b0, b.z * b0, aT, c, fill); push(b.x * b1, b.z * b1, aT, c, fill); push(a.x * a1, a.z * a1, aT, c, fill);
        }
      }
      // 2 mm full-alpha lines on the two radial boundaries, drawn after the fill
      const first = p[0], last = p[p.length - 1], eA = WEDGE.edgeAlpha * fade;
      const inward = (q) => { const r = Math.hypot(q.x, q.z) || 1, s = core / r; return [q.x * s, q.z * s]; };
      edges.push([inward(first), first, aT, eA], [inward(last), last, aT, eA]);
    }
    for (const [[x0, z0], q, aT, eA] of edges) line(x0, z0, q.x, q.z, aT, this.cEdge, eA);
    const g = this.wG; g.attributes.position.needsUpdate = g.attributes.aT.needsUpdate = g.attributes.aColor.needsUpdate = g.attributes.aA.needsUpdate = true; g.setDrawRange(0, n);
    this.wMat.uniforms.uNow.value = S.t;
  }

  /** Per frame. held: { marbleId: Vector3 world position } for marbles in a hand; sunLift: metres the held sun is pushed. */
  update(dt, { held = {}, sunLift = 0, wide = false, camera = null, hover = null, near = [] } = {}) {
    const T = this.T, S = this.S; this.time += S.paused ? 0 : dt;
    this.U.uDepth.value = S.depth; this.U.uCore.value = sunRadius(S); this.sheetMat.uniforms.uTime.value = this.time;
    this.sheetMat.uniforms.uSlopeGain.value = SHEET_LOOK.slopeGain * Math.sqrt(0.15 / Math.max(S.depth, 0.04));
    this.setActiveSun(S.sun.id);
    const sr = sunRadius(S); this.sunG.position.set(0, SHEET.rimY - S.depth + sr + sunLift, 0);
    const pulse = this.calm ? 1 : 1 + 0.03 * Math.sin(this.time * 2.1);
    const core = this.activeSun.userData.core, glow = this.activeSun.userData.glow;
    if (glow && glow.scale && !this.activeSun.userData.shipped) glow.scale.setScalar(sr * 4.2 * pulse * (0.85 + 0.15 * S.sun.nudge));
    if (core && core.material && core.material.uniforms && core.material.uniforms.uTime) core.material.uniforms.uTime.value = this.time;
    if (core && !this.activeSun.userData.shipped) core.scale.setScalar(0.94 + 0.06 * S.sun.nudge);
    forceUniformScale(this.activeSun);
    if (this.activeSun.userData.face) this.orientSunFace(this.activeSun.userData.face, camera);
    this.sunLight.intensity = 1.4 + 0.5 * S.sun.nudge; this.sunLabel.position.set(0, sr + LABEL_GAP, 0);
    // marbles
    const seen = new Set();
    for (const m of S.marbles) {
      seen.add(m.id); let g = this.marbleMeshes.get(m.id);
      if (!g) { g = this.marbleMesh(m.body, true); const lab = this.label(BODY_NAMES[m.body], 0.022); lab.position.y = m.radius + LABEL_GAP; g.add(lab); g.userData.label = lab; this.pick(g, { marble: m.id }); this.sheetG.add(g); this.marbleMeshes.set(m.id, g); g.userData.dropY = 0; }
      const hp = held[m.id];
      if (hp) { const local = this.sheetG.worldToLocal(hp.clone()); g.position.copy(local); g.userData.dropY = local.y - (sheetHeight(S, m.x, m.z) + m.radius); }
      else {
        g.userData.dropY *= Math.exp(-dt * 12); if (Math.abs(g.userData.dropY) < 1e-4) g.userData.dropY = 0;
        let y = sheetHeight(S, m.x, m.z) + m.radius + g.userData.dropY, x = m.x, z = m.z, sc = 1, op = 1;
        if (m.held) y = Math.max(y, SHEET.rimY + 0.03);
        if (m.fade) {
          const f = Math.min(1, m.fade);
          if (m.fadeKind === "sun") { const k = 1 - f; x *= k; z *= k; y = y * k + (SHEET.rimY - S.depth + sr) * f; sc = 1 - f; }
          else if (m.fadeKind === "edge") { const r = Math.hypot(m.x, m.z); y = SHEET.rimY + m.radius - Math.max(0, r - SHEET.radius) * 0.9 - f * 0.25; op = 1 - f; }
          else { op = 1 - f; sc = 1 - 0.4 * f; }
        }
        g.position.set(x, y, z); g.scale.setScalar(Math.max(0.001, sc));
        for (const mt of g.userData.mats) { mt.opacity = op; mt.transparent = true; }
        g.userData.label.material.opacity = op;
      }
      g.rotation.y += dt * 0.6;
      g.userData.label.visible = !m.fade;
    }
    for (const [id, g] of this.marbleMeshes) if (!seen.has(id)) { this.sheetG.remove(g); this.pickables.splice(this.pickables.indexOf(g), 1); g.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material && o.material.map && o.userData.isLabel) o.material.map.dispose(); }); this.marbleMeshes.delete(id); }
    // trails
    const tseen = new Set();
    for (const tr of S.trails) {
      tseen.add(tr.id); let tm = this.trailMeshes.get(tr.id);
      if (!tm) { tm = new TrailMesh(T, this.U, trailTint(tr.body)); this.trailMeshes.set(tr.id, tm); this.sheetG.add(tm.mesh); }
      const width = 2 * trailTubeRadius(tr.body) * (wide ? 1.15 : 1);
      const gain = (S.wedgesOn && tr.marble !== S.wedgeFocus) ? TRAIL.wedgeDim : 1;
      tm.sync(tr, S.t, tr.life || TRAIL.maxLife, width, { gain });
    }
    for (const [id, tm] of this.trailMeshes) if (!tseen.has(id)) { this.sheetG.remove(tm.mesh); tm.dispose(); this.trailMeshes.delete(id); }
    this.syncWedges();
    // buttons: placeholder caps sink; shipped buttons travel toward their travel empty
    for (const b of [this.wedgeBtn, this.resetBtn]) {
      b.press = Math.max(0, b.press - dt * 5);
      if (b.button && b.rest && b.travel) b.button.position.lerpVectors(b.rest, b.travel, b.press);
      else if (b.cap) b.cap.position.y = 0.032 - 0.012 * b.press;
      if (b.glowMats) for (const m of b.glowMats) m.emissiveIntensity = (b === this.wedgeBtn && S.wedgesOn) ? 1.3 : (b === this.wedgeBtn ? 0.2 : m.userData._baseEi || 0.2);
    }
    if (this.wedgeBtn.capMat) this.wedgeBtn.capMat.emissiveIntensity = S.wedgesOn ? 1.3 : 0.2;
    for (const s of Object.values(this.standSuns)) {
      forceUniformScale(s);
      if (s.userData.face) this.orientSunFace(s.userData.face, camera);
      const c = s.userData.core;
      if (c && c.material && c.material.uniforms && c.material.uniforms.uTime) c.material.uniforms.uTime.value = this.time;
    }
    this.syncTrayLabels(dt, { held, hover, near });
  }
  /** Tray names only when a hand is within ~12 cm, the pointer hovers, or that marble is grabbed.
   *  Slots are closer than 12 cm, so a hand shows only the nearest marble and a pointer only the hovered one. */
  syncTrayLabels(dt, { held = {}, hover = null, near = [] } = {}) {
    const T = this.T, p = this._trayLabPos || (this._trayLabPos = new T.Vector3());
    const k = 1 - Math.exp(-dt / Math.max(LABEL_FADE, 1e-3));
    const grabbed = new Set();
    for (const m of this.S.marbles) if (m.held) grabbed.add(m.body);
    let nearest = hover && hover.trayBody, nearestD = Infinity;
    if (!nearest && near && near.length) {
      for (const mesh of Object.values(this.trayMarbles || {})) {
        const body = mesh.userData.pick && mesh.userData.pick.trayBody; if (!body) continue;
        mesh.getWorldPosition(p);
        for (const q of near) {
          if (!q) continue;
          const d = p.distanceTo(q);
          if (d <= LABEL_NEAR && d < nearestD) { nearest = body; nearestD = d; }
        }
      }
    }
    for (const mesh of Object.values(this.trayMarbles || {})) {
      const lab = mesh.userData && mesh.userData.trayLabel; if (!lab) continue;
      const body = mesh.userData.pick && mesh.userData.pick.trayBody;
      const on = !!(body && (body === nearest || grabbed.has(body)));
      const fade = lab.userData.fade = (lab.userData.fade || 0) + ((on ? 1 : 0) - (lab.userData.fade || 0)) * k;
      lab.material.opacity = fade; lab.visible = fade > 0.02;
    }
  }
  pressButton(key) { const b = key === "reset" ? this.resetBtn : this.wedgeBtn; if (b) b.press = 1; }

  under(obj, roots) { while (obj) { if (roots.has(obj)) return true; obj = obj.parent; } return false; }

  async loadLook() {
    const T = this.T, SL = SHEET_LOOK, U = this.sheetMat.uniforms;
    const [albedo, normal, star, halo] = await Promise.all([
      loadTexture(T, "satin_albedo", { srgb: true, flipY: false, repeat: SL.weaveRepeat }),
      loadTexture(T, "satin_normal", { srgb: false, flipY: false, repeat: SL.weaveRepeat }),
      loadTexture(T, "starmap", { srgb: true, flipY: false }),
      loadTexture(T, "sun_halo", { srgb: true, flipY: false }),
    ]);
    if (albedo) { U.uAlbedo.value = albedo; U.uHasAlbedo.value = 1; }
    if (normal) { U.uNormal.value = normal; U.uHasNormal.value = 1; }
    if (star) { star.mapping = T.EquirectangularReflectionMapping; this.starMap = star; }
    if (halo) this.haloTex = halo;
  }

  /** Load Angelo's SHIPPED meshopt GLBs and swap them for the procedural furniture, suns and tray marbles. */
  async loadShipped() {
    const T = this.T, keys = ["pluto","moon","mercury","mars","earth","neptune","saturn","jupiter",
      "sun_light","sun_medium","sun_heavy","sun_stand","tray","side_pedestal","catch_bin","reset_control","glow_toggle"];
    await this.loadLook();
    const loaded = {};
    await Promise.all(keys.map(async (k) => { loaded[k] = await instanceModel(T, k); }));
    this.shipped = loaded;
    const furn = ["side_pedestal","sun_stand","tray","glow_toggle","reset_control","catch_bin"];
    if (furn.every((k) => loaded[k])) this.replaceFurniture(loaded);
    if (SUN_ORDER.every((id) => loaded[SUNS[id].node])) this.replaceSuns();
    this.assetsReady = true;
  }

  replaceFurniture(M) {
    const T = this.T, drop = new Set([this.standG, this.pedG].filter(Boolean));
    this.pickables = this.pickables.filter((o) => !this.under(o, drop));
    if (this.standG) this.root.remove(this.standG);
    if (this.pedG) this.root.remove(this.pedG);

    const ped = M.side_pedestal; ped.name = "side_pedestal";
    ped.position.set(SHIPPED_LAYOUT.pedestal.x, 0, SHIPPED_LAYOUT.pedestal.z);
    this.root.add(ped); this.pedG = ped;

    const stand = M.sun_stand; stand.name = "sun_stand";
    attachToSlot(ped, "pedestal_slot_sun_stand", stand);
    this.standG = stand; this.standSuns = {}; this.standSlots = {};

    const tray = M.tray; tray.name = "tray";
    attachToSlot(ped, "pedestal_slot_tray", tray);
    this.tray = tray; this.trayMarbles = {}; this.traySlots = {};
    this.pick(tray, { tray: true });
    for (const spec of MARBLES) {
      const slot = findByName(tray, spec.slot);
      if (!slot) continue;
      this.traySlots[spec.body] = slot;
      const m = this.marbleMesh(spec.body); m.position.set(0, 0, 0);
      slot.add(this.pick(m, { trayBody: spec.body })); this.trayMarbles[spec.body] = m;
      const lab = this.trayLabel(spec.name, this.marbleRadius(spec.body) + LABEL_GAP);
      slot.add(lab); m.userData.trayLabel = lab;
    }
    const box = new T.Box3().setFromObject(tray);
    this.traySize = { w: Math.max(0.5, box.max.x - box.min.x), d: Math.max(0.15, box.max.z - box.min.z) };

    this.wedgeBtn = this.bindButton(M.glow_toggle, "glow_toggle", "glow_button", "glow_travel", "hit_glow", "wedges");
    attachToSlot(ped, "pedestal_slot_glow_toggle", this.wedgeBtn.grp);
    this.resetBtn = this.bindButton(M.reset_control, "reset_control", "reset_button", "reset_travel", "hit_reset", "reset");
    attachToSlot(ped, "pedestal_slot_reset_control", this.resetBtn.grp);

    const bin = M.catch_bin; bin.name = "catch_bin";
    attachToSlot(ped, "pedestal_slot_catch_bin", bin);
    this.bin = bin; this.binHit = findByName(bin, "hit_bin") || bin;
    this.binR = SHIPPED_LAYOUT.binR; this.binH = SHIPPED_LAYOUT.binH;
    this.pick(bin, { bin: true });
  }

  applyMarbleFill(mats) {
    for (const m of mats || []) {
      if (!m || /ring/i.test(m.name || "")) continue;
      if (m.map) { m.emissiveMap = m.map; m.emissive.setRGB(1, 1, 1); }
      else m.emissive.setRGB(1, 1, 1);
      m.emissiveIntensity = MARBLE_FILL; m.needsUpdate = true;
    }
  }
  marbleRadius(body) {
    const spec = marbleSpec(body);
    return (this.shipped[body] && SHIPPED_RADIUS[body]) || spec.radius;
  }

  bindButton(root, rootName, buttonName, travelName, hitName, pickKey) {
    const T = this.T;
    root.name = rootName;
    const button = findByName(root, buttonName);
    const travel = findByName(root, travelName);
    const hit = findByName(root, hitName) || root;
    const rest = button ? button.position.clone() : new T.Vector3();
    const dest = travel ? travel.position.clone() : rest.clone();
    const glowMats = [];
    root.traverse((o) => {
      if (!o.isMesh || !o.visible) return;
      this.pick(o, { button: pickKey });
      const list = [].concat(o.material || []);
      for (const m of list) {
        if (!m) continue;
        const em = m.emissive;
        const lit = /glow/i.test(m.name || o.name || "") || (em && (em.r || em.g || em.b));
        if (lit) { m.userData = m.userData || {}; m.userData._baseEi = m.emissiveIntensity || 0.2; glowMats.push(m); }
      }
    });
    return { grp: root, button, rest, travel: dest, hit, press: 0, glowMats };
  }

  replaceSuns() {
    // rebuild stand suns in stand_slot_* empties, origin at the sphere centre, uniform scale
    if (this.standSuns) {
      const drop = new Set(Object.values(this.standSuns));
      this.pickables = this.pickables.filter((o) => !this.under(o, drop));
      for (const s of drop) if (s.parent) s.parent.remove(s);
    }
    this.standSuns = {}; this.standSlots = this.standSlots || {};
    for (const id of SUN_ORDER) {
      const s = SUNS[id];
      const slot = findByName(this.standG, s.slot) || this.standSlots[id];
      if (!slot) continue;
      this.standSlots[id] = slot;
      // a fresh instance (this.shipped[node] was already used or will be cloned again)
      const sun = this.sunMesh(id);
      sun.position.set(0, 0, 0);
      forceUniformScale(sun);
      slot.add(this.pick(sun, { standSun: id }));
      const lab = this.label(s.name, 0.026); lab.position.set(0, s.radius + LABEL_GAP, 0); sun.add(lab);
      this.standSuns[id] = sun;
      sun.visible = id !== this.S.sun.id;
    }
    this.setActiveSun(this.S.sun.id, true);
  }
}


function glyph(draw) { const c = document.createElement("canvas"); c.width = c.height = 128; const g = c.getContext("2d"); draw(g); return c; }
/** A fan of three wedges from a dot: the glow-wedge icon (no text). */
function fanGlyph() { return glyph((g) => { g.translate(64, 64); g.fillStyle = "rgba(255,255,255,0.95)"; g.beginPath(); g.arc(-34, 30, 9, 0, Math.PI * 2); g.fill(); [[-1.15, -0.75], [-0.6, -0.3], [-0.12, 0.12]].forEach(([a, b], i) => { g.globalAlpha = 0.95 - i * 0.22; g.beginPath(); g.moveTo(-34, 30); g.arc(-34, 30, 86 - i * 6, a, b); g.closePath(); g.fill(); }); }); }
/** A circular arrow: the reset icon. */
function resetGlyph() { return glyph((g) => { g.translate(64, 64); g.strokeStyle = "white"; g.lineWidth = 13; g.lineCap = "round"; g.beginPath(); g.arc(0, 0, 36, -Math.PI * 0.35, Math.PI * 1.45); g.stroke(); g.fillStyle = "white"; g.beginPath(); const a = -Math.PI * 0.35, x = 36 * Math.cos(a), y = 36 * Math.sin(a); g.moveTo(x + 18, y - 4); g.lineTo(x - 6, y - 20); g.lineTo(x - 4, y + 12); g.closePath(); g.fill(); }); }
