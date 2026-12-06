// Day/night hook for the on-screen <model-viewer> path.
// This file does not import three.js, so it uses the same Three instance as model-viewer.
// The VR session uses daynight.mjs with the vendored three.js build instead.
export function installDayNightOn(gltf, { gain = 2.5, termDeg = 3.5, flicker = true } = {}) {
  const root = gltf.scene;
  let floor = null;
  root.traverse((o) => {
    if (o.isMesh && o.material && o.material.name === "Ring_floor_decal") floor = o;
  });
  if (!floor) throw new Error("Ring_floor_decal not found");
  const mat = floor.material;
  if (!mat.emissiveMap) throw new Error("floor has no emissiveMap (night_lights)");
  if (mat.emissiveMap.colorSpace != null) mat.emissiveMap.colorSpace = "srgb";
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
  };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uni);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWPos;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>
        varying vec3 vWPos;
        uniform mat4 uShipInv; uniform float uTerm, uGain, uTime, uFlicker; uniform vec2 uTexSize;
        float hash21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
        float vnoise(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
          float a=hash21(i.xy+i.z*7.1), b=hash21(i.xy+vec2(1,0)+i.z*7.1), c=hash21(i.xy+vec2(0,1)+i.z*7.1), d=hash21(i.xy+vec2(1,1)+i.z*7.1);
          float a2=hash21(i.xy+(i.z+1.)*7.1), b2=hash21(i.xy+vec2(1,0)+(i.z+1.)*7.1), c2=hash21(i.xy+vec2(0,1)+(i.z+1.)*7.1), d2=hash21(i.xy+vec2(1,1)+(i.z+1.)*7.1);
          return mix(mix(mix(a,b,f.x),mix(c,d,f.x),f.y), mix(mix(a2,b2,f.x),mix(c2,d2,f.x),f.y), f.z); }`)
      .replace("#include <emissivemap_fragment>", `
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
  };
  mat.needsUpdate = true;
  return {
    uniforms: uni,
    update(t = 0) {
      root.updateMatrixWorld(true);
      uni.uShipInv.value.copy(root.matrixWorld).invert();
      uni.uTime.value = t;
    },
  };
}
