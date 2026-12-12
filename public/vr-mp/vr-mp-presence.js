// Class Session presence renderer (Quest budget: 3 draw calls, about 0.64 MiB, ceiling 0.65 MiB).
//  1. one InstancedMesh of a ~96-triangle stylized bust (heads + hands; visor band in the pod color)
//  2. one instanced quad batch with one shader: name pills (R8 text atlas), rays, tethers, pins, pings, floor rings,
//     and the far-plane opaque backdrop used when passthrough is OFF in an immersive-ar session
//  3. one HUD plane (512 x 192 canvas, no mipmaps): student strip or teacher wrist dock (drawn by vr-mp-hud.js)
// three.js is injected (the lab's own copy), so this module never loads a second three.

export const AVATAR_CAP = 48, QUAD_CAP = 128;
export const ATLAS = { w: 1024, h: 256, cols: 4, rows: 4, font: 56 }; // 16 name cells of 256 x 64 (a full pair-up of 16 never re-rasterizes)
export const PILL_H = 0.11, TETHER_W = 0.02; // metres: names read at 1.5 to 2 m, the partner link reads at a glance
export const HUD = { w: 512, h: 192, worldW: 0.42 };
export const T = { PILL: 0, STRIP: 1, DIAMOND: 2, PING: 3, RING: 4, BACKDROP: 5 };

const QUAD_VS = [
  "attribute vec4 iA; attribute vec4 iB; attribute vec4 iC; attribute vec4 iD;",
  "varying vec2 vUv; varying vec4 vC; varying vec4 vD; varying float vT; varying float vLen; varying float vAsp;",
  "void main() {",
  "  vUv = position.xy; vC = iC; vD = iD; vT = iA.w; vLen = 1.0; vAsp = 1.0;",
  "  int t = int(iA.w + 0.5);",
  "  if (t == 5) { gl_Position = vec4(position.xy, 1.0, 1.0); return; }",
  "  vec4 mv;",
  "  if (t == 1) {",
  "    vec4 a = modelViewMatrix * vec4(iA.xyz, 1.0); vec4 b = modelViewMatrix * vec4(iB.xyz, 1.0);",
  "    vec2 d = b.xy - a.xy; float L = length(d); vec2 n = L > 1e-5 ? vec2(-d.y, d.x) / L : vec2(0.0, 1.0);",
  "    mv = mix(a, b, position.x * 0.5 + 0.5); mv.xy += n * position.y * iB.w * 0.5; vLen = length(b.xyz - a.xyz);",
  "  } else if (t == 4) {",
  "    mv = modelViewMatrix * vec4(iA.xyz + vec3(position.x * iB.w, 0.0, position.y * iB.w), 1.0);",
  "  } else {",
  "    mv = modelViewMatrix * vec4(iA.xyz, 1.0);",
  "    vec2 sz = t == 0 ? iB.xy : vec2(iB.w); vAsp = sz.x / max(sz.y, 1e-4);",
  "    mv.xy += position.xy * sz * 0.5;",
  "  }",
  "  gl_Position = projectionMatrix * mv;",
  "}"
].join("\n");
const QUAD_FS = [
  "uniform sampler2D atlas; uniform vec3 ink; uniform vec3 glass;",
  "varying vec2 vUv; varying vec4 vC; varying vec4 vD; varying float vT; varying float vLen; varying float vAsp;",
  "void main() {",
  "  int t = int(vT + 0.5); vec2 p = vUv;",
  "  if (t == 5) { gl_FragColor = vec4(vC.rgb, 1.0); return; }",
  "  if (t == 0) {",
  "    vec2 q = vec2(abs(p.x) * vAsp, abs(p.y)); vec2 e = q - vec2(vAsp - 1.0, 0.0);",
  "    float dd = length(max(e, 0.0)) - 1.0; if (dd > 0.0) discard;",
  "    float edge = 1.0 - smoothstep(-0.03, 0.0, dd); float ring = smoothstep(-0.2, -0.14, dd);",
  "    vec2 uv = vec2(mix(vD.x, vD.z, p.x * 0.5 + 0.5), mix(vD.w, vD.y, p.y * 0.5 + 0.5));",
  "    float txt = texture2D(atlas, uv).r;",
  "    vec3 col = mix(glass, vC.rgb, ring); col = mix(col, ink, txt * (1.0 - ring));",
  "    gl_FragColor = vec4(col, edge); return;",
  "  }",
  "  if (t == 1) {",
  "    float a = 1.0 - smoothstep(0.55, 1.0, abs(p.y));",
  "    if (vD.x > 0.5 && fract((p.x * 0.5 + 0.5) * vLen / 0.04) > 0.55) discard;",
  "    gl_FragColor = vec4(vC.rgb, vC.a * a); return;",
  "  }",
  "  if (t == 2) { float d = abs(p.x) + abs(p.y); if (d > 1.0) discard; vec3 c = d > 0.72 ? vC.rgb * 0.62 : vC.rgb; gl_FragColor = vec4(c, vC.a); return; }",
  "  float r = length(p); if (r > 1.0) discard;",
  "  if (t == 3) { float a = smoothstep(0.7, 0.8, r) * (1.0 - smoothstep(0.92, 1.0, r)); gl_FragColor = vec4(vC.rgb, vC.a * a); return; }",
  "  float band = smoothstep(0.80, 0.86, r) * (1.0 - smoothstep(0.95, 1.0, r));",
  "  gl_FragColor = vec4(vC.rgb, vC.a * (band + 0.10 * (1.0 - band)));",
  "}"
].join("\n");
const AV_VS = [
  "attribute float visor; attribute vec4 iCol; varying vec3 vN; varying float vVisor; varying vec4 vCol;",
  "void main() {",
  "  mat4 im = instanceMatrix; vVisor = visor; vCol = iCol;",
  "  vN = normalize(normalMatrix * mat3(im) * normal);",
  "  gl_Position = projectionMatrix * modelViewMatrix * im * vec4(position, 1.0);",
  "}"
].join("\n");
const AV_FS = [
  "uniform vec3 shell; varying vec3 vN; varying float vVisor; varying vec4 vCol;",
  "void main() {",
  "  float l = 0.58 + 0.42 * max(dot(normalize(vN), normalize(vec3(0.35, 0.8, 0.5))), 0.0);",
  "  vec3 base = vCol.a > 0.5 ? mix(shell, vCol.rgb, vVisor) : vCol.rgb;",
  "  gl_FragColor = vec4(base * l, 1.0);",
  "}"
].join("\n");

/** ~96-triangle bust: a faceted head (icosahedron, detail 1) with a visor band, and open 8-sided shoulders. */
export function bustGeometry(THREE) {
  const ico = new THREE.IcosahedronGeometry(0.1, 1), head = ico.index ? ico.toNonIndexed() : ico;
  const sh = new THREE.CylinderGeometry(0.06, 0.15, 0.13, 8, 1, true).toNonIndexed(); sh.translate(0, -0.17, 0);
  const pos = [], nor = [], vis = [];
  const push = (g, visorFn) => {
    const p = g.attributes.position.array; g.computeVertexNormals(); const n = g.attributes.normal.array;
    for (let f = 0; f < p.length; f += 9) {
      const cy = (p[f + 1] + p[f + 4] + p[f + 7]) / 3, cz = (p[f + 2] + p[f + 5] + p[f + 8]) / 3, v = +visorFn(cy, cz);
      for (let k = 0; k < 9; k++) { pos.push(p[f + k]); nor.push(n[f + k]); }
      vis.push(v, v, v);
    }
  };
  push(head, (cy, cz) => cz > 0.03 && cy > -0.015 && cy < 0.05);
  push(sh, () => 0.65); // shoulders carry the pod color too, so a bust reads at a glance
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("visor", new THREE.Float32BufferAttribute(vis, 1));
  g.computeBoundingSphere();
  if (head !== ico) head.dispose(); ico.dispose(); sh.dispose();
  return g;
}

export function createPresence(THREE, { scene, anchor = () => ({ x: 0, y: 0, z: 0, yaw: 0 }), reducedMotion = () => false, hudPose = null, pill = null, nameplateTop = false } = {}) {
  // pill: { scale, lift } per lab (a wide classmate ring needs bigger names to keep the Phase 1 cap height); same atlas, same quad batch
  const pillH = PILL_H * (pill && pill.scale > 0 ? Math.min(2, pill.scale) : 1), pillLift = pill && Number.isFinite(pill.lift) ? pill.lift : 0.2;
  const group = new THREE.Group(); group.name = "vr-mp"; scene.add(group);
  // ---- 1. avatars ----
  const bust = bustGeometry(THREE);
  const iCol = new THREE.InstancedBufferAttribute(new Float32Array(AVATAR_CAP * 4), 4); iCol.setUsage(THREE.DynamicDrawUsage);
  bust.setAttribute("iCol", iCol);
  const avMat = new THREE.ShaderMaterial({ vertexShader: AV_VS, fragmentShader: AV_FS, uniforms: { shell: { value: new THREE.Color(0xd9dde2) } }, side: THREE.DoubleSide });
  const avatars = new THREE.InstancedMesh(bust, avMat, AVATAR_CAP); avatars.count = 0; avatars.frustumCulled = false; avatars.instanceMatrix.setUsage(THREE.DynamicDrawUsage); avatars.name = "vr-mp-avatars";
  group.add(avatars);
  // ---- 2. quad batch ----
  const qg = new THREE.InstancedBufferGeometry();
  qg.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  const qa = {}; for (const k of ["iA", "iB", "iC", "iD"]) { qa[k] = new THREE.InstancedBufferAttribute(new Float32Array(QUAD_CAP * 4), 4); qa[k].setUsage(THREE.DynamicDrawUsage); qg.setAttribute(k, qa[k]); }
  qg.instanceCount = 0;
  const atlasData = new Uint8Array(ATLAS.w * ATLAS.h);
  const atlas = new THREE.DataTexture(atlasData, ATLAS.w, ATLAS.h, THREE.RedFormat, THREE.UnsignedByteType);
  atlas.generateMipmaps = false; atlas.minFilter = THREE.LinearFilter; atlas.magFilter = THREE.LinearFilter; atlas.flipY = false; atlas.needsUpdate = true;
  const qMat = new THREE.ShaderMaterial({ vertexShader: QUAD_VS, fragmentShader: QUAD_FS, uniforms: { atlas: { value: atlas }, ink: { value: new THREE.Color(0xf4f1ea) }, glass: { value: new THREE.Color(0x0f1216) } }, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const quads = new THREE.Mesh(qg, qMat); quads.frustumCulled = false; quads.renderOrder = -1000; quads.name = "vr-mp-quads";
  group.add(quads);
  // ---- 3. HUD plane ----
  const hudCanvas = typeof document !== "undefined" ? document.createElement("canvas") : null;
  if (hudCanvas) { hudCanvas.width = HUD.w; hudCanvas.height = HUD.h; }
  const hudTex = hudCanvas ? new THREE.CanvasTexture(hudCanvas) : new THREE.DataTexture(new Uint8Array(HUD.w * HUD.h * 4), HUD.w, HUD.h);
  hudTex.generateMipmaps = false; hudTex.minFilter = THREE.LinearFilter; hudTex.magFilter = THREE.LinearFilter; hudTex.colorSpace = THREE.SRGBColorSpace;
  const hud = new THREE.Mesh(new THREE.PlaneGeometry(HUD.worldW, HUD.worldW * HUD.h / HUD.w), new THREE.MeshBasicMaterial({ map: hudTex, transparent: true, toneMapped: false }));
  hud.name = "vr-mp-hud"; hud.visible = false; group.add(hud);
  if (hudPose) { hud.position.set(...hudPose.pos); hud.rotation.set(hudPose.pitch || 0, hudPose.yaw || 0, 0, "YXZ"); hud.scale.setScalar(hudPose.scale || 1); }

  // ---- atlas text (names: 16 cells of 256 x 64, 56 px). A cell drawn this frame is never evicted, so 13 to 16
  //      pair-up labels never thrash getImageData or show a classmate under someone else's name. ----
  const cells = new Map(); let frameNo = 0, rasterized = 0;
  const atlasCanvas = typeof document !== "undefined" ? document.createElement("canvas") : null;
  if (atlasCanvas) { atlasCanvas.width = ATLAS.w; atlasCanvas.height = ATLAS.h; }
  function cellFor(text) {
    const hit = cells.get(text); if (hit) { hit.used = frameNo; return hit; }
    const N = ATLAS.cols * ATLAS.rows, taken = new Set([...cells.values()].map((c) => c.idx));
    let idx = -1; for (let i = 0; i < N; i++) if (!taken.has(i)) { idx = i; break; }
    if (idx < 0) { // least recently used cell that is not on screen this frame; none free means skip this pill
      let lru = null; for (const [k, c] of cells) if (c.used !== frameNo && (!lru || c.used < lru[1].used)) lru = [k, c];
      if (!lru) return null;
      idx = lru[1].idx; cells.delete(lru[0]);
    }
    rasterized++;
    const cw = ATLAS.w / ATLAS.cols, ch = ATLAS.h / ATLAS.rows, x0 = (idx % ATLAS.cols) * cw, y0 = Math.floor(idx / ATLAS.cols) * ch;
    let tw = cw * 0.6;
    if (atlasCanvas) {
      const c = atlasCanvas.getContext("2d");
      c.clearRect(x0, y0, cw, ch); c.fillStyle = "#000"; c.fillRect(x0, y0, cw, ch);
      c.font = "600 " + ATLAS.font + "px Inter, 'Segoe UI', system-ui, sans-serif"; c.textBaseline = "middle"; c.fillStyle = "#fff";
      let s = text; while (c.measureText(s).width > cw - 44 && s.length > 2) s = s.slice(0, -2) + ".";
      tw = c.measureText(s).width;
      const w = Math.min(cw, tw + 44), xs = x0 + (cw - w) / 2;
      c.fillText(s, xs + 22, y0 + ch / 2 + 2);
      const img = c.getImageData(x0, y0, cw, ch).data;
      for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) atlasData[(y0 + y) * ATLAS.w + x0 + x] = img[(y * cw + x) * 4];
      atlas.needsUpdate = true;
      const cell = { idx, used: frameNo, u0: xs / ATLAS.w, u1: (xs + w) / ATLAS.w, v0: y0 / ATLAS.h, v1: (y0 + ch) / ATLAS.h, aspect: w / ch };
      cells.set(text, cell); return cell;
    }
    const cell = { idx, used: frameNo, u0: x0 / ATLAS.w, u1: (x0 + cw) / ATLAS.w, v0: y0 / ATLAS.h, v1: (y0 + ch) / ATLAS.h, aspect: 3 }; cells.set(text, cell); return cell;
  }

  // ---- state ----
  let peers = [], rings = [], tethers = [], pins = [], pings = [], rays = [], backdrop = null, degradeLevel = 0;
  const glide = new Map(); // id -> { cur, target }
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, "YXZ"), v3 = new THREE.Vector3(), s3 = new THREE.Vector3(), col = new THREE.Color();
  const hex = (h) => col.set(h);
  let nQ = 0;
  const putQ = (type, p0, p1w, c, alpha, d) => {
    if (nQ >= QUAD_CAP) return; const i = nQ++ * 4;
    qa.iA.array.set([p0[0], p0[1], p0[2], type], i);
    qa.iB.array.set(p1w, i);
    hex(c); qa.iC.array.set([col.r, col.g, col.b, alpha], i);
    qa.iD.array.set(d || [0, 0, 0, 0], i);
  };

  function rebuild(camera) {
    nQ = 0; frameNo++;
    if (backdrop) putQ(T.BACKDROP, [0, 0, 0], [0, 0, 0, 0], backdrop, 1);
    // Draw order: with a backdrop the batch goes first among the translucent passes (the fill must sit under the lab's glass and
    // water) and writes depth, so a lab's translucent room drawn later cannot paint over the name pills. Without one it goes
    // last, so the pills always read over translucent walls, grids and boards behind them (Beyond 3D, Moving-Front Tank).
    // Opt-in only (nameplateTop, Batch 2 labs): Ripple Tank and Batch 1 leave it unset and keep the batch at renderOrder -1000
    // with no depth write, exactly as before.
    if (nameplateTop) { quads.renderOrder = backdrop ? -1000 : 1000; qMat.depthWrite = !!backdrop; }
    // floor rings (proximity) and tethers
    const ringList = degradeLevel >= 2 ? rings.filter((r) => r.mine) : rings;
    for (const r of ringList) putQ(T.RING, [r.x, r.y ?? 0.005, r.z], [0, 0, 0, r.radius || 0.35], r.color, r.alpha ?? 0.35);
    for (const t of tethers) putQ(T.STRIP, t.a, [t.b[0], t.b[1], t.b[2], TETHER_W], t.capped ? "#FFB300" : t.color, 0.75, [t.near ? 1 : 0, 0, 0, 0]);
    for (const r of rays) putQ(T.STRIP, r.a, [r.b[0], r.b[1], r.b[2], 0.004], r.color, 0.8, [r.dashed ? 1 : 0, 0, 0, 0]);
    for (const p of pins) putQ(T.DIAMOND, p.pos, [0, 0, 0, 0.035], p.color || "#FFB300", 0.95);
    const now = typeof performance !== "undefined" ? performance.now() : Date.now();
    pings = pings.filter((p) => now - p.at < 1500);
    for (const p of pings) { const k = (now - p.at) / 1500; putQ(T.PING, p.pos, [0, 0, 0, 0.05 + 0.12 * k], p.color, 0.9 * (1 - k)); }
    // name pills over heads (and the crown-less driver diamond: shape, not color alone)
    let pillN = 0; const pillCap = degradeLevel >= 2 ? 4 : 12;
    for (const p of peers) {
      if (!p.label || pillN >= pillCap) continue;
      const g = glide.get(p.id); if (!g) continue;
      const c = cellFor(p.label); if (!c) continue;
      const h = pillH, w = h * c.aspect, top = [g.cur[0], g.cur[1] + pillLift, g.cur[2]];
      putQ(T.PILL, top, [w, h, 0, 0], p.role === "teacher" ? "#FFB300" : p.color, 1, [c.u0, c.v0, c.u1, c.v1]); pillN++;
      if (p.role === "driver" || p.role === "teacher") putQ(T.DIAMOND, [top[0], top[1] + h * 0.5 + 0.035, top[2]], [0, 0, 0, 0.032], "#FFB300", 1);
    }
    for (const p of peers.filter((x) => x.pillOnly)) { const c = cellFor(p.label), h = pillH; if (!c) continue; putQ(T.PILL, p.at, [h * c.aspect, h, 0, 0], p.color, 1, [c.u0, c.v0, c.u1, c.v1]); }
    qg.instanceCount = nQ; for (const k in qa) qa[k].needsUpdate = true;
    quads.visible = nQ > 0;
  }
  function placeAvatars(dt) {
    let n = 0; const k = reducedMotion() ? 1 : Math.min(1, dt / 1.2 * 3);
    for (const p of peers) {
      if (p.pillOnly || n >= AVATAR_CAP) continue;
      const target = p.world;
      let g = glide.get(p.id); if (!g) { g = { cur: [...target], rot: p.rot || [0, 0, 0] }; glide.set(p.id, g); }
      for (let i = 0; i < 3; i++) g.cur[i] += (target[i] - g.cur[i]) * k;
      g.rot = p.rot || g.rot;
      e.set(g.rot[0] || 0, g.rot[1] || 0, 0, "YXZ"); q.setFromEuler(e); // rot = [pitch, yaw, roll]: busts face where the head faces
      m4.compose(v3.set(...g.cur), q, s3.set(1, 1, 1)); avatars.setMatrixAt(n, m4);
      hex(p.role === "teacher" ? "#FFB300" : p.color); iCol.array.set([col.r, col.g, col.b, 1], n * 4); n++;
      if (degradeLevel < 1) for (const hk of ["rh", "lh"]) { const h = p[hk]; if (!h || n >= AVATAR_CAP) continue; m4.compose(v3.set(g.cur[0] + h[0], g.cur[1] + h[1], g.cur[2] + h[2]), q, s3.set(0.3, 0.3, 0.3)); avatars.setMatrixAt(n, m4); hex(p.role === "teacher" ? "#FFB300" : p.color); iCol.array.set([col.r, col.g, col.b, 0], n * 4); n++; }
    }
    for (const id of [...glide.keys()]) if (!peers.some((p) => p.id === id)) glide.delete(id);
    avatars.count = n; avatars.visible = n > 0; avatars.instanceMatrix.needsUpdate = true; iCol.needsUpdate = true;
  }
  const api = {
    group, avatars, quads, hud, hudCanvas, hudTex, atlas,
    /** Name atlas health: cells in use and how many times a label was rasterized (stable labels rasterize once). */
    atlasStats() { return { cells: cells.size, capacity: ATLAS.cols * ATLAS.rows, rasterized }; },
    /** peers: [{ id, label, color, role, world:[x,y,z], rot:[pitch,yaw,roll], rh, lh }] or pill-only [{ id, label, color, pillOnly:true, at }] */
    setPeers(list) { peers = list || []; },
    setRings(list) { rings = list || []; }, setTethers(list) { tethers = list || []; }, setPins(list) { pins = list || []; }, setRays(list) { rays = list || []; },
    ping(pos, color = "#5FD3C4") { pings.push({ pos, color, at: typeof performance !== "undefined" ? performance.now() : Date.now() }); },
    /** Opaque far-plane backdrop color (passthrough OFF in an immersive-ar session) or null. */
    setBackdrop(color) { backdrop = color || null; },
    get backdrop() { return backdrop; },
    showHud(on) { hud.visible = !!on; },
    hudDirty() { hudTex.needsUpdate = true; },
    frame(dt = 1 / 72, camera = null) { placeAvatars(dt); rebuild(camera); },
    degrade(level) { degradeLevel = Math.max(0, Math.min(3, level | 0)); },
    get degradeLevel() { return degradeLevel; },
    /** True while a ray is over MP geometry (the HUD plane): the lab must skip that ray. */
    captures(ray, raycaster) {
      if (!hud.visible || !ray) return false;
      const rc = raycaster || new THREE.Raycaster(); rc.set(ray.origin, ray.dir);
      return rc.intersectObject(hud, false).length > 0;
    },
    hudHit(ray, raycaster) {
      if (!hud.visible || !ray) return null;
      const rc = raycaster || new THREE.Raycaster(); rc.set(ray.origin, ray.dir);
      const h = rc.intersectObject(hud, false)[0]; if (!h || !h.uv) return null;
      return { px: h.uv.x * HUD.w, py: (1 - h.uv.y) * HUD.h, dist: h.distance };
    },
    stats() {
      const visible = [avatars, quads, hud].filter((m) => m.visible && (m !== avatars || avatars.count > 0) && (m !== quads || qg.instanceCount > 0));
      const bytes = budgetBytes({ avatarVerts: bust.attributes.position.count });
      return { drawCalls: visible.length, maxDrawCalls: 3, vramBytes: bytes.total, vramMiB: +(bytes.total / 1048576).toFixed(3), parts: bytes, avatars: avatars.count, quads: qg.instanceCount, hud: hud.visible, backdrop: !!backdrop, degrade: degradeLevel, triangles: bust.attributes.position.count / 3 };
    },
    dispose() {
      scene.remove(group); avatars.dispose(); bust.dispose(); avMat.dispose(); qg.dispose(); qMat.dispose(); atlas.dispose(); hudTex.dispose(); hud.geometry.dispose(); hud.material.dispose();
    }
  };
  return api;
}

/** GPU bytes the presence layer holds: textures without mipmaps + vertex and instance buffers. */
export function budgetBytes({ avatarVerts = 288 } = {}) {
  const atlas = ATLAS.w * ATLAS.h * 1;                 // R8
  const hud = HUD.w * HUD.h * 4;                       // RGBA, no mips
  const avatarGeo = avatarVerts * (3 + 3 + 1) * 4;     // position, normal, visor
  const avatarInst = AVATAR_CAP * (16 + 4) * 4;        // instanceMatrix + iCol
  const quadGeo = 6 * 3 * 4, quadInst = QUAD_CAP * 16 * 4;
  const hudGeo = 4 * (3 + 3 + 2) * 4 + 6 * 2;
  const total = atlas + hud + avatarGeo + avatarInst + quadGeo + quadInst + hudGeo;
  return { atlas, hud, avatarGeo, avatarInst, quadGeo, quadInst, hudGeo, total };
}
