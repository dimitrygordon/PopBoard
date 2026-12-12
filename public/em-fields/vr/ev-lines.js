// E&M Fields VR: neon line renderer. WebGL lines are 1 px wide (invisible in a headset), so every field line, B loop,
// trail and orbit is a camera-facing ribbon: one merged, preallocated BufferGeometry per color role (position, prev,
// next, side) expanded to a fixed world width in the vertex shader, additive blend, depth test on, depth write off.
// Buffers are allocated once at their cap and only refilled, so retracing never creates GPU objects.
// Arrows: one InstancedMesh for shafts and one for heads per role.
const RIBBON_VS = [
  "attribute vec3 prev; attribute vec3 next; attribute float side; uniform float uWidth; varying float vSide;",
  "void main(){",
  "  vec4 c = modelViewMatrix * vec4(position, 1.0);",
  "  vec3 p = (modelViewMatrix * vec4(prev, 1.0)).xyz; vec3 n = (modelViewMatrix * vec4(next, 1.0)).xyz;",
  "  vec3 t = n - p; t = dot(t, t) < 1e-14 ? vec3(1.0, 0.0, 0.0) : normalize(t);",
  "  vec3 o = cross(t, normalize(-c.xyz)); float l = length(o); o = l > 1e-5 ? o / l : vec3(0.0, 1.0, 0.0);",
  "  c.xyz += o * uWidth * 0.5 * side; vSide = side;",
  "  gl_Position = projectionMatrix * c;",
  "}"
].join("\n");
const RIBBON_FS = [
  "uniform vec3 uColor; uniform float uOpacity; varying float vSide;",
  "void main(){ float a = (1.0 - smoothstep(0.45, 1.0, abs(vSide))) * uOpacity; gl_FragColor = vec4(uColor * a, a);",
  "#include <colorspace_fragment>",
  "}"
].join("\n");

export function createRibbons(THREE, { color, cap, width = 0.0025, opacity = 0.85, name = "ribbon" }) {
  const nv = cap * 2;
  const pos = new Float32Array(nv * 3), prev = new Float32Array(nv * 3), next = new Float32Array(nv * 3), side = new Float32Array(nv);
  const index = nv < 65535 ? new Uint16Array(Math.max(0, cap - 1) * 6) : new Uint32Array(Math.max(0, cap - 1) * 6);
  const g = new THREE.BufferGeometry();
  const attr = (a, n) => { const b = new THREE.BufferAttribute(a, n); b.setUsage(THREE.DynamicDrawUsage); return b; };
  g.setAttribute("position", attr(pos, 3)); g.setAttribute("prev", attr(prev, 3)); g.setAttribute("next", attr(next, 3)); g.setAttribute("side", attr(side, 1));
  const ib = new THREE.BufferAttribute(index, 1); ib.setUsage(THREE.DynamicDrawUsage); g.setIndex(ib);
  g.setDrawRange(0, 0);
  const mat = new THREE.ShaderMaterial({
    vertexShader: RIBBON_VS, fragmentShader: RIBBON_FS, transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending,
    uniforms: { uColor: { value: new THREE.Color(color) }, uWidth: { value: width }, uOpacity: { value: Math.min(0.85, opacity) } }
  });
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.name = name; mesh.renderOrder = 5;
  let points = 0, segments = 0;
  /** lines: arrays of [X, Y, Z] scene points. Points past the cap are dropped from the end (callers budget first). */
  function set(lines) {
    let v = 0, k = 0; points = 0; segments = 0;
    for (const L of lines) {
      if (!L || L.length < 2) continue;
      if (points + L.length > cap) break;
      const base = v;
      for (let i = 0; i < L.length; i++) {
        const a = L[Math.max(0, i - 1)], c = L[i], b = L[Math.min(L.length - 1, i + 1)];
        for (let s = 0; s < 2; s++) {
          const o = (v + s) * 3;
          pos[o] = c[0]; pos[o + 1] = c[1]; pos[o + 2] = c[2];
          prev[o] = a[0]; prev[o + 1] = a[1]; prev[o + 2] = a[2];
          next[o] = b[0]; next[o + 1] = b[1]; next[o + 2] = b[2];
          side[v + s] = s ? 1 : -1;
        }
        v += 2;
      }
      for (let i = 0; i < L.length - 1; i++) {
        const q = base + i * 2;
        index[k++] = q; index[k++] = q + 1; index[k++] = q + 2;
        index[k++] = q + 1; index[k++] = q + 3; index[k++] = q + 2;
        segments++;
      }
      points += L.length;
    }
    for (const n of ["position", "prev", "next", "side"]) { const a = g.getAttribute(n); a.needsUpdate = true; a.clearUpdateRanges?.(); a.addUpdateRange?.(0, (n === "side" ? 1 : 3) * v); }
    ib.needsUpdate = true; ib.clearUpdateRanges?.(); ib.addUpdateRange?.(0, k);
    g.setDrawRange(0, k);
    mesh.visible = k > 0;
  }
  return {
    mesh, set, cap,
    setWidth(w) { mat.uniforms.uWidth.value = w; },
    get points() { return points; }, get vertices() { return points * 2; }, get triangles() { return segments * 2; },
    dispose() { g.dispose(); mat.dispose(); }
  };
}

/** Instanced arrows of one color role. add(origin, unitDir, length, thick) in scene units; begin() and end() per update. */
export function createArrows(THREE, { color, cap, name = "arrows", opacity = 1 }) {
  const shaftG = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true); shaftG.translate(0, 0.5, 0);
  const headG = new THREE.ConeGeometry(1, 1, 8, 1); headG.translate(0, 0.5, 0);
  const mat = new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, toneMapped: false });
  const shafts = new THREE.InstancedMesh(shaftG, mat, cap), heads = new THREE.InstancedMesh(headG, mat, cap);
  shafts.name = name + ":shaft"; heads.name = name + ":head"; shafts.count = heads.count = 0; shafts.frustumCulled = heads.frustumCulled = false;
  const up = new THREE.Vector3(0, 1, 0), d = new THREE.Vector3(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(), m = new THREE.Matrix4();
  let n = 0;
  return {
    shafts, heads, cap,
    begin() { n = 0; },
    add(o, dir, len, thick = 0.0025, headOnly = false) {
      if (n >= cap || !(len > 0)) return false;
      d.set(dir[0], dir[1], dir[2]); const l = d.length(); if (!(l > 0)) return false; d.multiplyScalar(1 / l);
      q.setFromUnitVectors(up, d);
      const hl = Math.min(len * 0.45, thick * 5), hr = thick * 2.2;
      if (headOnly) { p.set(o[0], o[1], o[2]); m.compose(p, q, s.set(1e-5, 1e-5, 1e-5)); shafts.setMatrixAt(n, m); }
      else { p.set(o[0], o[1], o[2]); m.compose(p, q, s.set(thick * 0.5, Math.max(1e-5, len - hl), thick * 0.5)); shafts.setMatrixAt(n, m); }
      p.set(o[0] + d.x * (len - hl), o[1] + d.y * (len - hl), o[2] + d.z * (len - hl)); m.compose(p, q, s.set(hr, hl, hr)); heads.setMatrixAt(n, m);
      n++; return true;
    },
    end() { shafts.count = heads.count = n; shafts.instanceMatrix.needsUpdate = heads.instanceMatrix.needsUpdate = true; shafts.visible = heads.visible = n > 0; },
    get count() { return n; },
    dispose() { shaftG.dispose(); headG.dispose(); mat.dispose(); shafts.dispose(); heads.dispose(); }
  };
}
