// Milky Way: a soft band painted on a sphere in galactic coordinates, then turned into the J2000 equatorial frame by
// one fixed matrix (ns-galactic.js). It lives in skyGroup, so the sky matrix carries it with the stars: it sits on
// Sagittarius, Cygnus and Crux and rotates with the date, time and place. Off by default (state.milkyway); the map is
// painted a few rows per frame the first time it is switched on, so the headset never stalls.
import { SKY_R, setMatrix3 } from "../ns-util.js";
import { REFRACT_GLSL } from "../ns-astro.js";
import { EQ_FROM_GAL, MW_MAP, createMilkyWayBuilder } from "../ns-galactic.js?v=20261211a";

export const MW_CONFIG = { radius: SKY_R + 40, lonSegments: 360, latStepDeg: 1.6, rowBudgetMs: 5, fadePerSecond: 3.5, passthroughStrength: 0.65 };

const VERT = REFRACT_GLSL + /* glsl */`
varying vec2 vUv;
varying float vAlt;
void main() {
  vUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  wp.xyz = nsRefractWorld(wp.xyz); // Real Sky: lifted by refraction like the stars
  vAlt = degrees(asin(clamp(normalize(wp.xyz - cameraPosition).y, -1.0, 1.0)));
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const FRAG = /* glsl */`
uniform sampler2D uMap;
uniform float uStrength, uFade, uGround, uDaylight;
varying vec2 vUv;
varying float vAlt;
void main() {
  vec3 c = texture2D(uMap, vUv).rgb;
  float vis = uFade * uStrength;
  vis *= mix(1.0, smoothstep(-0.5, 0.5, vAlt), uGround);        // solid ground on: nothing below the horizon, as for the stars
  vis *= mix(0.4, 1.0, smoothstep(0.0, 24.0, vAlt));             // thicker air near the horizon dims the band
  vis *= clamp(1.0 - 3.0 * uDaylight, 0.0, 1.0);                 // Real Sky: twilight and daylight wash it out
  c *= vis;
  gl_FragColor = vec4(c, max(max(c.r, c.g), c.b));              // alpha is the glow itself, so the passthrough room stays clear where there is none
}`;

/** The sphere strip: l 0..360 by b -bMax..bMax in galactic coordinates; u = l / 360, v = (b + bMax) / (2 bMax). */
export function milkyWayGeometry(THREE, { radius, lonSegments, latStepDeg }) {
  const bMax = MW_MAP.bMax, rows = Math.round((2 * bMax) / latStepDeg), cols = lonSegments;
  const pos = new Float32Array((cols + 1) * (rows + 1) * 3), uv = new Float32Array((cols + 1) * (rows + 1) * 2), idx = [];
  let p = 0, q = 0;
  for (let j = 0; j <= rows; j++) {
    const b = (-bMax + (j / rows) * 2 * bMax) * Math.PI / 180;
    for (let i = 0; i <= cols; i++) {
      const l = (i / cols) * Math.PI * 2;
      pos[p++] = radius * Math.cos(b) * Math.cos(l); pos[p++] = radius * Math.cos(b) * Math.sin(l); pos[p++] = radius * Math.sin(b);
      uv[q++] = i / cols; uv[q++] = j / rows;
    }
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const a = j * (cols + 1) + i, b = a + 1, c = a + cols + 1, d = c + 1; idx.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.BufferAttribute(uv, 2)); g.setIndex(idx);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), radius * 1.01);
  return g;
}

export function milkyWayLayer() {
  let mesh, mat, tex, builder = null, ready = false, fade = 0;
  const reduceMotion = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  return {
    id: "milkyway",
    init(ctx) {
      const { THREE } = ctx;
      tex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1, THREE.RGBAFormat); tex.needsUpdate = true;
      mat = new THREE.ShaderMaterial({
        uniforms: { uRefract: ctx.frame.uRefract, uMap: { value: tex }, uStrength: { value: 1 }, uFade: { value: 0 }, uGround: { value: 1 }, uDaylight: { value: 0 } },
        vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide,
        blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor,
      });
      mesh = new THREE.Mesh(milkyWayGeometry(THREE, MW_CONFIG), mat);
      mesh.matrixAutoUpdate = false; setMatrix3(mesh.matrix, EQ_FROM_GAL); mesh.matrixWorldNeedsUpdate = true;
      mesh.frustumCulled = false; mesh.renderOrder = -5; mesh.visible = false; // after the sky dome (-10), before stars (2), lines and the ground (10)
      ctx.skyGroup.add(mesh);
    },
    update(ctx, dt) {
      const on = !!ctx.state.milkyway, f = ctx.frame;
      if (on && !ready) { // paint the map a few rows per frame, then swap it in
        if (!builder) builder = createMilkyWayBuilder();
        const t0 = performance.now();
        do { builder.step(2); } while (!builder.done && performance.now() - t0 < MW_CONFIG.rowBudgetMs);
        if (builder.done) {
          const { THREE } = ctx;
          tex.dispose();
          tex = new THREE.DataTexture(builder.pixels, builder.width, builder.height, THREE.RGBAFormat);
          tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.ClampToEdgeWrapping; tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter;
          tex.generateMipmaps = true; tex.anisotropy = 4; tex.needsUpdate = true;
          mat.uniforms.uMap.value = tex; ready = true; builder = null;
        }
      }
      const target = on && ready ? 1 : 0;
      fade = reduceMotion() ? target : (fade < target ? Math.min(target, fade + dt * MW_CONFIG.fadePerSecond) : Math.max(target, fade - dt * MW_CONFIG.fadePerSecond));
      mesh.visible = fade > 0.001;
      const u = mat.uniforms;
      u.uFade.value = fade; u.uStrength.value = f.passthrough ? MW_CONFIG.passthroughStrength : 1;
      u.uGround.value = (ctx.state.ground && !f.passthrough) ? 1 : 0; u.uDaylight.value = f.daylight || 0;
    },
    /** For tests and the page: true once the map exists. */
    isReady: () => ready,
    setVisible(on) { if (mesh) mesh.visible = on && fade > 0.001; },
    dispose() { mesh.geometry.dispose(); mat.dispose(); tex.dispose(); },
  };
}
