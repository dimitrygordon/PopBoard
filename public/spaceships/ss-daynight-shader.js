// Shared GLSL patches for the Centrifugal Ship day/night shade.
// No three.js import: the model-viewer path and the VR path both reuse this.
// model-viewer ignores the GLB's habitat_sun (KHR_lights_punctual), so the
// night half of the ring has to be darkened in the shader. Emissive town
// lights are added after that dimming and must not be scaled.

export const FLOOR_MATERIAL = "Ring_floor_decal";
export const SHADE_MATERIALS = ["Ring_lip_navy_glass", "Ring_shell_glass"];
// Half width of the dusk/dawn band. The full terminator is about 7 degrees.
export const DEFAULT_TERM_DEG = 3.5;
export const NIGHT_FLOOR = 0.025;
export const DAY_GAIN = 2.2;
export const TOWN_LIGHT_GAIN = 280;
export const NIGHT_SHELL = 0.12;

const OUTGOING_WITH_EMISSIVE = "vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;";
const OUTGOING_LIT_ONLY = "vec3 outgoingLight = totalDiffuse + totalSpecular;";

export function injectVertex(vertexShader) {
  return vertexShader
    .replace("#include <common>", "#include <common>\nvarying vec3 vWPos;")
    .replace("#include <begin_vertex>", "#include <begin_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;");
}

export function injectFragmentHead(fragmentShader, { lights = false } = {}) {
  const lightUnis = lights ? ", uGain, uTime, uFlicker; uniform vec2 uTexSize" : "";
  const lightFns = lights ? `
        float hash21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
        float vnoise(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
          float a=hash21(i.xy+i.z*7.1), b=hash21(i.xy+vec2(1,0)+i.z*7.1), c=hash21(i.xy+vec2(0,1)+i.z*7.1), d=hash21(i.xy+vec2(1,1)+i.z*7.1);
          float a2=hash21(i.xy+(i.z+1.)*7.1), b2=hash21(i.xy+vec2(1,0)+(i.z+1.)*7.1), c2=hash21(i.xy+vec2(0,1)+(i.z+1.)*7.1), d2=hash21(i.xy+vec2(1,1)+(i.z+1.)*7.1);
          return mix(mix(mix(a,b,f.x),mix(c,d,f.x),f.y), mix(mix(a2,b2,f.x),mix(c2,d2,f.x),f.y), f.z); }` : "";
  return fragmentShader.replace("#include <common>", `#include <common>
        varying vec3 vWPos;
        uniform mat4 uShipInv; uniform float uTerm, uNightAmp, uDayGain${lightUnis};
        float dnElevOf(vec3 wp){ vec3 P = (uShipInv * vec4(wp, 1.0)).xyz; return atan(P.y, abs(P.x)); }
        float dnDayOf(vec3 wp){
          float elev = dnElevOf(wp);
          return smoothstep(-uTerm, uTerm, elev) * clamp(sin(elev) * 1.5 + 0.35, 0.0, 1.0);
        }${lightFns}`);
}

export function replaceEmissiveMap(fragmentShader) {
  return fragmentShader.replace("#include <emissivemap_fragment>", `
        #ifdef USE_EMISSIVEMAP
          vec3 P = (uShipInv * vec4(vWPos, 1.0)).xyz;
          float elev = atan(P.y, abs(P.x));
          vec4 nl = texture2D(emissiveMap, vEmissiveMapUv);
          float r  = smoothstep(radians(1.5), radians(-9.0), elev);
          vec2 cell = floor(vEmissiveMapUv * uTexSize);
          float jit = (hash21(cell) - 0.5) * 0.26 + uFlicker * (vnoise(vec3(P.xy / 350.0, uTime * 0.045)) - 0.5) * 0.14;
          float on  = smoothstep(-0.04, 0.05, r * 1.32 - 0.22 + jit - nl.a);
          vec3 warm = mix(vec3(1.0, 0.30, 0.10), vec3(1.0), on);
          totalEmissiveRadiance = nl.rgb * warm * on * uGain;
        #endif`);
}

export function scaleOutgoingByDay(fragmentShader) {
  let s = fragmentShader;
  let stripped = false;
  if (s.includes(OUTGOING_WITH_EMISSIVE)) {
    s = s.replace(OUTGOING_WITH_EMISSIVE, OUTGOING_LIT_ONLY);
    stripped = true;
  }
  const apply = stripped
    ? "outgoingLight = outgoingLight * mix(uNightAmp, uDayGain, dnDayOf(vWPos)) + totalEmissiveRadiance;\n"
    : "outgoingLight = (outgoingLight - totalEmissiveRadiance) * mix(uNightAmp, uDayGain, dnDayOf(vWPos)) + totalEmissiveRadiance;\n";
  if (s.includes("#include <opaque_fragment>")) {
    return s.replace("#include <opaque_fragment>", apply + "#include <opaque_fragment>");
  }
  if (s.includes("#include <output_fragment>")) {
    return s.replace("#include <output_fragment>", apply + "#include <output_fragment>");
  }
  return s;
}

export function patchDayNightMaterial(mat, uni, { lights = false, nightAmp = NIGHT_FLOOR } = {}) {
  const nightU = { value: nightAmp };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uni);
    sh.uniforms.uNightAmp = nightU;
    if (sh.uniforms.uDayGain == null) sh.uniforms.uDayGain = uni.uDayGain || { value: 1.5 };
    sh.vertexShader = injectVertex(sh.vertexShader);
    sh.fragmentShader = injectFragmentHead(sh.fragmentShader, { lights });
    if (lights) sh.fragmentShader = replaceEmissiveMap(sh.fragmentShader);
    sh.fragmentShader = scaleOutgoingByDay(sh.fragmentShader);
  };
  mat.needsUpdate = true;
}
