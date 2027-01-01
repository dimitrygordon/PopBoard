// Seasons & Eclipses VR: the Brass & Indigo Observatory Orrery scene graph. Only this file and sv-vr.js import THREE.
// Positions come from sv-geom.js (pure, tested); this file places meshes and paints labels.
import * as THREE from "../../vendor/three/three.module.min.js";
import * as P from "../../seasons-physics.js";
import * as G from "./sv-geom.js?v=20261212e";

export const PAL = {
  indigo: 0x0a0f2a, indigoMid: 0x151d4a, floor: 0x05070f, brass: 0xc9a24a, glow: 0xffd36e, parchment: 0xefe3c2,
  sun: 0xffe9a8, glass: 0xbcd3ff, umbra: 0x1a0f1f, penumbra: 0x6b4a7a, coral: 0xff6b57
};
export const ORRERY_Z = -0.85;
export const DOME_R = 3.2, DOME_C = new THREE.Vector3(0, G.S.ECL_Y, -0.4);
const SEG = 40;
/** Shown on the table while a shadow cone is drawn (Tesla round 2). */
export const SQUEEZE_NOTE = "Distances squeezed, so the shadow looks tilted. In real life it points along the sunlight.";

function seeded(seed) { let s = (seed >>> 0) || 7; return () => ((s = (s * 16807) % 2147483647) / 2147483647); }
const V = (a) => new THREE.Vector3(a[0], a[1], a[2]);

/** Balanced greedy wrap: as many lines as a greedy wrap at maxW needs, but each as even as possible (no orphan word). */
export function balancedLines(words, maxW, width) {
  const greedy = (w) => { const out = []; let line = ""; for (const wd of words) { const t = line ? line + " " + wd : wd; if (line && width(t) > w) { out.push(line); line = wd; } else line = t; } if (line) out.push(line); return out; };
  const first = greedy(maxW);
  if (first.length < 2) return first;
  let lo = Math.max(...words.map(width)), hi = maxW;
  for (let k = 0; k < 14; k++) { const mid = (lo + hi) / 2; if (greedy(mid).length <= first.length) hi = mid; else lo = mid; }
  return greedy(hi);
}
/** Text sprite on a canvas: opaque indigo pill, brass border, 56 px or larger text. setText repaints only when the text changes.
 *  Depth tested (renderOrder 5), so the console, the board and nearer geometry hide it instead of it painting over them. */
/** Every label sprite made so far: hidden ones give their GPU texture back (re-uploaded on the next show). */
const ALL_LABELS = [];
/** Frees the GPU copy of every label texture whose sprite (or a parent) is hidden; marks shown ones resident. */
export function labelResidency() {
  for (const ref of ALL_LABELS) {
    let o = ref.sp, on = true; while (o) { if (!o.visible) { on = false; break; } o = o.parent; }
    const t = ref.sp.material.map;
    if (!on && t.userData.resident) { t.dispose(); t.userData.resident = false; } else if (on) t.userData.resident = true;
  }
}
export function makeLabel(text, { h = 0.034, px = 60, maxW = 1400, color = "#f4efe6", border = "#56b4e9", bg = "#0a0f2a" } = {}) {
  px = Math.max(56, px);
  const sp_ref = {};
  const cv = document.createElement("canvas"), ctx = cv.getContext("2d");
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter;
  tex.userData.label = true; tex.userData.resident = false; ALL_LABELS.push(sp_ref);
  const mat = new THREE.SpriteMaterial({ map: tex, depthTest: true, depthWrite: false, transparent: true, toneMapped: false });
  const sp = sp_ref.sp = new THREE.Sprite(mat); sp.renderOrder = 5; sp.center.set(0.5, 0.5);
  let cur = null;
  sp.userData.setText = (t) => {
    t = String(t == null ? "" : t).trim();
    if (t === cur) return; cur = t;
    if (!t) { cv.width = cv.height = 2; ctx.clearRect(0, 0, 2, 2); tex.dispose(); tex.image = cv; tex.needsUpdate = true; sp.scale.set(1e-4, 1e-4, 1); sp.userData.empty = true; return; }
    sp.userData.empty = false;
    const font = "700 " + px + "px system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
    ctx.font = font;
    const lines = balancedLines(t.split(/\s+/), maxW, (x) => ctx.measureText(x).width);
    const lw = Math.max(1, ...lines.map((l) => ctx.measureText(l).width)), lh = px * 1.2;
    cv.width = Math.ceil(lw + px * 1.2); cv.height = Math.ceil(lines.length * lh + px * 0.7);
    ctx.font = font; ctx.textBaseline = "middle"; ctx.textAlign = "center";
    if (bg) { ctx.fillStyle = bg; ctx.beginPath(); ctx.roundRect(3, 3, cv.width - 6, cv.height - 6, px * 0.4); ctx.fill(); if (border) { ctx.strokeStyle = border; ctx.lineWidth = 4; ctx.stroke(); } }
    ctx.fillStyle = color; lines.forEach((l, i) => ctx.fillText(l, cv.width / 2, px * 0.35 + lh * (i + 0.5)));
    tex.dispose(); tex.image = cv; tex.needsUpdate = true;
    const hh = Math.max(h, 0.0565);   // 0.0565 m line height puts the 60 px glyphs at 56.7 px effective
    sp.scale.set(hh * cv.width / lh, hh * cv.height / lh, 1);
  };
  sp.userData.setText(text);
  return sp;
}

/** A shadow cone as a lathe of rings [(s, r)...] along an axis. Positions are rewritten in place (no per-frame allocation). */
function makeCone(rings, color, opacity, order) {
  const n = rings, g = new THREE.BufferGeometry();
  const pos = new Float32Array(n * (SEG + 1) * 3), idx = [];
  for (let k = 0; k < n - 1; k++) for (let i = 0; i < SEG; i++) { const a = k * (SEG + 1) + i, b = a + SEG + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setIndex(idx);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
  m.renderOrder = order; m.frustumCulled = false; m.visible = false;
  return m;
}
const _u = new THREE.Vector3(), _w = new THREE.Vector3(), _o = new THREE.Vector3(), _d = new THREE.Vector3(), _p = new THREE.Vector3();
function setCone(mesh, origin, dir, prof) {
  _o.set(origin[0], origin[1], origin[2]); _d.set(dir[0], dir[1], dir[2]).normalize();
  _u.set(0, 1, 0); if (Math.abs(_d.dot(_u)) > 0.9) _u.set(1, 0, 0);
  _u.crossVectors(_d, _u).normalize(); _w.crossVectors(_d, _u).normalize();
  const a = mesh.geometry.attributes.position, arr = a.array;
  for (let k = 0; k < prof.length; k++) {
    const [s, r] = prof[k];
    for (let i = 0; i <= SEG; i++) {
      const t = i / SEG * Math.PI * 2, c = Math.cos(t) * r, sn = Math.sin(t) * r, j = (k * (SEG + 1) + i) * 3;
      arr[j] = _o.x + _d.x * s + _u.x * c + _w.x * sn; arr[j + 1] = _o.y + _d.y * s + _u.y * c + _w.y * sn; arr[j + 2] = _o.z + _d.z * s + _u.z * c + _w.z * sn;
    }
  }
  a.needsUpdate = true; mesh.geometry.computeBoundingSphere();
}

const GLOBE_VS = "varying vec3 vW; varying vec3 vN; varying vec2 vUv; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }";
// Earth: true 90 degree terminator from the Sun direction (Tesla override 3), Moon shadow from kilometer uniforms (true footprint).
const EARTH_FS = [
  "uniform sampler2D map; uniform vec3 uSunDir; uniform vec3 uEarthC; uniform vec3 uMoonKm; uniform float uKmPerM; uniform float uTanU; uniform float uTanP; uniform float uRm; uniform float uShadow;",
  "varying vec3 vW; varying vec3 vN; varying vec2 vUv;",
  "void main(){ vec3 base = texture2D(map, vUv).rgb; float ndl = dot(normalize(vN), uSunDir);",
  " float day = smoothstep(-0.035, 0.035, ndl); float lit = mix(0.13, 1.0, day) * (0.62 + 0.38 * max(ndl, 0.0));",
  " if (uShadow > 0.5) { vec3 pk = (vW - uEarthC) * uKmPerM; vec3 ax = -uSunDir; vec3 v = pk - uMoonKm; float x = dot(v, ax);",
  "  if (x > 0.0) { float d = length(v - ax * x); float rU = abs(uRm - x * uTanU); float rP = uRm + x * uTanP;",
  "   float pen = clamp((rP - d) / max(1.0, rP - rU), 0.0, 1.0); lit *= 1.0 - 0.7 * pen; if (d < rU) lit *= 0.1; } }",
  " gl_FragColor = vec4(base * lit, 1.0);",
  " #include <colorspace_fragment>",
  "}"].join("\n");
// Moon: same terminator rule, plus Earth's umbra and penumbra from kilometer uniforms (Tesla override 2).
const MOON_FS = [
  "uniform vec3 uSunDir; uniform vec3 uMoonC; uniform vec3 uMoonKm; uniform float uKmPerM; uniform float uTanU; uniform float uTanP; uniform float uRe; uniform float uShadow;",
  "varying vec3 vW; varying vec3 vN; varying vec2 vUv;",
  "float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }",
  "void main(){ vec3 n = normalize(vN); float ndl = dot(n, uSunDir); vec3 q = floor(n * 9.0);",
  " vec3 base = vec3(0.86, 0.83, 0.76) * (0.86 + 0.14 * h(q));",
  " float lit = mix(0.08, 1.0, smoothstep(-0.03, 0.03, ndl)) * (0.6 + 0.4 * max(ndl, 0.0)); vec3 tint = vec3(1.0);",
  " if (uShadow > 0.5) { vec3 pk = uMoonKm + (vW - uMoonC) * uKmPerM; vec3 ax = -uSunDir; float x = dot(pk, ax);",
  "  if (x > 0.0) { float d = length(pk - ax * x); float rU = uRe - x * uTanU; float rP = uRe + x * uTanP;",
  "   if (d < rU) { lit *= 0.32; tint = vec3(1.0, 0.42, 0.28); } else if (d < rP) { lit *= 1.0 - 0.45 * clamp((rP - d) / (rP - rU), 0.0, 1.0); } } }",
  " gl_FragColor = vec4(base * tint * lit, 1.0);",
  " #include <colorspace_fragment>",
  "}"].join("\n");

/** Procedural fallback map when earth-equirect.webp fails: coarse continents as ellipses (approximate, no borders). */
function fallbackMap() {
  const cv = document.createElement("canvas"); cv.width = 512; cv.height = 256; const c = cv.getContext("2d");
  c.fillStyle = "#151d4a"; c.fillRect(0, 0, 512, 256); c.fillStyle = "#efe3c2";
  const blob = (lon, lat, w, h, rot = 0) => { c.beginPath(); c.ellipse((lon + 180) / 360 * 512, (90 - lat) / 180 * 256, w, h, rot, 0, 7); c.fill(); };
  blob(-100, 45, 50, 28, 0.3); blob(-60, -15, 22, 40, 0.2); blob(20, 5, 30, 42); blob(15, 52, 30, 12); blob(90, 45, 70, 26); blob(135, -25, 22, 14); blob(0, -82, 256, 8); blob(-42, 72, 16, 10);
  return cv;
}

export function buildScene(renderer, { seed = 7, mapUrl } = {}) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(PAL.floor);
  // tiny gradient environment for the brass, built once
  const pm = new THREE.PMREMGenerator(renderer);
  const envCube = gradientCube(32);
  const envRT = pm.fromCubemap(envCube); scene.environment = envRT.texture; pm.dispose(); envCube.dispose();

  const brass = new THREE.MeshStandardMaterial({ color: PAL.brass, metalness: 0.9, roughness: 0.35 });
  const brassGlow = new THREE.MeshStandardMaterial({ color: PAL.brass, emissive: PAL.glow, emissiveIntensity: 0.75, metalness: 0.6, roughness: 0.3 });
  scene.add(new THREE.HemisphereLight(0x8090c0, 0x05070f, 0.12));
  const sunLight = new THREE.DirectionalLight(0xfff4e0, 2.4); scene.add(sunLight, sunLight.target);

  // ---------- dome, stars, floor ----------
  const dome = new THREE.Mesh(new THREE.SphereGeometry(DOME_R, 48, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { cTop: { value: new THREE.Color(PAL.indigo) }, cMid: { value: new THREE.Color(PAL.indigoMid) }, cLow: { value: new THREE.Color(PAL.floor) } },
    vertexShader: "varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
    fragmentShader: "uniform vec3 cTop; uniform vec3 cMid; uniform vec3 cLow; varying vec3 vP; float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); } void main(){ float y = vP.y; vec3 c = y > 0.0 ? mix(cMid, cTop, pow(y, 0.6)) : mix(cMid, cLow, clamp(-y * 4.0, 0.0, 1.0)); c += (h(gl_FragCoord.xy) - 0.5) / 255.0; gl_FragColor = vec4(c, 1.0);\n#include <colorspace_fragment>\n}"
  }));
  dome.position.copy(DOME_C); dome.renderOrder = -10; dome.name = "sv-dome"; scene.add(dome); // dome, stars and floor: the virtual backdrop Class Passthrough hides
  const rnd = seeded(seed), starN = 700, sp = new Float32Array(starN * 3), sc = new Float32Array(starN * 3);
  for (let i = 0; i < starN; i++) {
    const z = 0.04 + rnd() * 0.96, a = rnd() * Math.PI * 2, r = Math.sqrt(1 - z * z), R = DOME_R - 0.08;
    sp[i * 3] = DOME_C.x + R * r * Math.cos(a); sp[i * 3 + 1] = DOME_C.y + R * z; sp[i * 3 + 2] = DOME_C.z + R * r * Math.sin(a);
    const b = 0.55 + rnd() * 0.45, warm = rnd(); sc[i * 3] = b; sc[i * 3 + 1] = b * (0.92 + warm * 0.08); sc[i * 3 + 2] = b * (0.8 + (1 - warm) * 0.2);
  }
  const starGeo = new THREE.BufferGeometry(); starGeo.setAttribute("position", new THREE.BufferAttribute(sp, 3)); starGeo.setAttribute("color", new THREE.BufferAttribute(sc, 3));
  const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ size: 0.014, vertexColors: true, sizeAttenuation: true, depthWrite: false, toneMapped: false }));
  stars.name = "sv-stars"; scene.add(stars);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(DOME_R, 64), new THREE.MeshBasicMaterial({ color: PAL.floor }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(DOME_C.x, 0, DOME_C.z); floor.name = "floor"; scene.add(floor);
  const floorRing = new THREE.Mesh(new THREE.RingGeometry(0.9, 0.97, 96), new THREE.MeshBasicMaterial({ color: 0x141c4c }));
  floorRing.rotation.x = -Math.PI / 2; floorRing.position.set(0, 0.002, ORRERY_Z); floorRing.name = "floorRing"; scene.add(floorRing);
  const ecLine = circleLine(DOME_R - 0.15, PAL.brass, 0.75); ecLine.position.copy(DOME_C); scene.add(ecLine);

  // ---------- apparatus (moves with the table height chips) ----------
  const app = new THREE.Group(); app.position.set(0, 0, ORRERY_Z); scene.add(app);
  const table = new THREE.Mesh(new THREE.CylinderGeometry(G.S.TABLE_R, G.S.TABLE_R * 0.97, 0.04, 96), new THREE.MeshStandardMaterial({ color: PAL.indigo, roughness: 0.9, metalness: 0, envMapIntensity: 0.05 }));
  table.position.y = G.S.TABLE_Y - 0.02; app.add(table);
  const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.16, G.S.TABLE_Y - 0.04, 24), brass); leg.position.y = (G.S.TABLE_Y - 0.04) / 2; app.add(leg);
  const top = new THREE.Mesh(new THREE.CircleGeometry(G.S.TABLE_R * 0.995, 128), new THREE.MeshStandardMaterial({ color: 0x111a4a, roughness: 0.92, metalness: 0, envMapIntensity: 0.04 }));
  top.rotation.x = -Math.PI / 2; top.position.y = G.S.TABLE_Y + 0.0008; app.add(top);
  const rim = new THREE.Mesh(polarRing(0.44, 0.72, 256), new THREE.MeshStandardMaterial({ map: rimTexture(), roughness: 0.38, metalness: 0.55, transparent: true, depthWrite: false }));
  rim.position.y = G.S.TABLE_Y + 0.0016; rim.renderOrder = 1; app.add(rim);
  const studs = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.009, 0.009, 0.012, 16), brassGlow, 4);
  G.SEASON_DAYS.forEach((d, i) => { const lon = P.sunAt(d + 0.5).lon + 180, v = G.eclToScene(G.sph(lon, 0)); studs.setMatrixAt(i, new THREE.Matrix4().makeTranslation(v[0] * 0.475, G.S.TABLE_Y + 0.006, v[2] * 0.475)); });
  app.add(studs);
  const orr = new THREE.Group(); orr.position.y = G.S.ECL_Y; app.add(orr);
  const pointer = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.004, 0.44), brass); pointer.position.y = G.S.TABLE_Y - G.S.ECL_Y + 0.004; orr.add(pointer);
  const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.012, G.S.ECL_Y - G.S.TABLE_Y, 16), brass); pillar.position.y = -(G.S.ECL_Y - G.S.TABLE_Y) / 2; orr.add(pillar);
  const sun = new THREE.Mesh(new THREE.SphereGeometry(G.S.SUN_R, 40, 28), new THREE.MeshBasicMaterial({ color: PAL.sun, toneMapped: false })); orr.add(sun);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: radialTex("rgba(255,233,168,0.5)", "rgba(255,200,120,0)", 0.18), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false }));
  halo.scale.set(0.34, 0.34, 1); orr.add(halo);
  const orbit = new THREE.Mesh(new THREE.TorusGeometry(G.S.ORBIT_R, 0.0016, 6, 180), brass); orbit.rotation.x = Math.PI / 2; orr.add(orbit);
  const eclDisc = new THREE.Mesh(new THREE.CircleGeometry(0.62, 96), new THREE.MeshBasicMaterial({ color: PAL.brass, transparent: true, opacity: 0.07, depthWrite: false, side: THREE.DoubleSide }));
  eclDisc.rotation.x = -Math.PI / 2; eclDisc.renderOrder = 1; orr.add(eclDisc);
  const levelLine = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.0007, 4, 180), new THREE.MeshBasicMaterial({ color: PAL.glow, toneMapped: false })); levelLine.rotation.x = Math.PI / 2; orr.add(levelLine);
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.006, 1), brass); arm.position.y = G.S.TABLE_Y - G.S.ECL_Y + 0.03; orr.add(arm);
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 1, 10), brass); orr.add(post);

  // ---------- Earth ----------
  const earthG = new THREE.Group(); orr.add(earthG);
  const loader = new THREE.TextureLoader();
  const mapTex = new THREE.CanvasTexture(fallbackMap()); mapTex.colorSpace = THREE.SRGBColorSpace;
  const earthU = {
    map: { value: mapTex }, uSunDir: { value: new THREE.Vector3(1, 0, 0) }, uEarthC: { value: new THREE.Vector3() }, uMoonKm: { value: new THREE.Vector3() },
    uKmPerM: { value: 1 / G.KM }, uTanU: { value: 0 }, uTanP: { value: 0 }, uRm: { value: P.REAL.moonRadius }, uShadow: { value: 0 }
  };
  if (mapUrl) loader.load(mapUrl, (t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; earthU.map.value = t; mapTex.dispose(); }, undefined, () => {});
  const globeHi = new THREE.SphereGeometry(G.S.EARTH_R, 64, 48), globeLo = new THREE.SphereGeometry(G.S.EARTH_R, 48, 32);
  const globe = new THREE.Mesh(globeHi, new THREE.ShaderMaterial({ uniforms: earthU, vertexShader: GLOBE_VS, fragmentShader: EARTH_FS }));
  globe.matrixAutoUpdate = false; earthG.add(globe);
  const spin = new THREE.Group(); spin.matrixAutoUpdate = false; earthG.add(spin);
  const meridianRing = new THREE.Mesh(new THREE.TorusGeometry(G.S.EARTH_R * 1.004, 0.0006, 6, 96), brass); spin.add(meridianRing);
  const eqRing = new THREE.Mesh(new THREE.TorusGeometry(G.S.EARTH_R * 1.1, 0.0016, 8, 96), brass); eqRing.rotation.x = Math.PI / 2; spin.add(eqRing);
  const obsPivot = new THREE.Group(); spin.add(obsPivot);
  const obsPin = new THREE.Mesh(new THREE.CylinderGeometry(0.0012, 0.0012, 0.014, 8), brassGlow); obsPin.rotation.z = -Math.PI / 2; obsPin.position.x = G.S.EARTH_R + 0.007; obsPivot.add(obsPin);
  const obsHead = new THREE.Mesh(new THREE.SphereGeometry(0.0032, 12, 8), new THREE.MeshBasicMaterial({ color: PAL.coral, toneMapped: false })); obsHead.position.x = G.S.EARTH_R + 0.015; obsPivot.add(obsHead);
  const axisG = new THREE.Group(); earthG.add(axisG);
  const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.0025, 0.0025, G.S.PIN_LEN, 12), brassGlow); axisG.add(pin);
  const pinTip = new THREE.Mesh(new THREE.SphereGeometry(0.0055, 14, 10), brassGlow); pinTip.position.y = G.S.PIN_LEN / 2; axisG.add(pinTip);
  const normalRef = new THREE.Mesh(new THREE.CylinderGeometry(0.0009, 0.0009, 0.1, 6), new THREE.MeshBasicMaterial({ color: PAL.parchment, transparent: true, opacity: 0.55 })); normalRef.position.y = 0.05; earthG.add(normalRef);
  const gaugeGeo = new THREE.BufferGeometry(); gaugeGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(33 * 3), 3));
  const gauge = new THREE.Line(gaugeGeo, new THREE.LineBasicMaterial({ color: PAL.glow, toneMapped: false })); gauge.frustumCulled = false; earthG.add(gauge);
  const ghost = new THREE.Mesh(new THREE.CylinderGeometry(0.0025, 0.0025, G.S.PIN_LEN, 10), new THREE.MeshBasicMaterial({ color: PAL.glow, transparent: true, opacity: 0.2, depthWrite: false })); ghost.visible = false; orr.add(ghost);

  // ---------- Moon, ring, nodes ----------
  const moonU = { uSunDir: { value: new THREE.Vector3(1, 0, 0) }, uMoonC: { value: new THREE.Vector3() }, uMoonKm: { value: new THREE.Vector3() }, uKmPerM: { value: 1 / G.KM }, uTanU: { value: 0 }, uTanP: { value: 0 }, uRe: { value: P.REAL.earthRadius }, uShadow: { value: 0 } };
  const moon = new THREE.Mesh(new THREE.SphereGeometry(G.S.MOON_R, 32, 24), new THREE.ShaderMaterial({ uniforms: moonU, vertexShader: GLOBE_VS, fragmentShader: MOON_FS })); orr.add(moon);
  const ringG = new THREE.Group(); orr.add(ringG);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.155, 0.165, 160), new THREE.MeshStandardMaterial({ color: PAL.glass, transparent: true, opacity: 0.34, roughness: 0.15, metalness: 0, depthWrite: false, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2; ring.renderOrder = 2; ringG.add(ring);
  const ringEdge = circleLine(0.165, 0xdfe9ff, 0.9); ringG.add(ringEdge);
  const nodeMat = new THREE.MeshStandardMaterial({ color: PAL.glow, emissive: PAL.glow, emissiveIntensity: 0.8, metalness: 0.5, roughness: 0.3 });
  const nodeMeshes = [0, 1].map(() => { const m = new THREE.Mesh(new THREE.TorusGeometry(0.006, 0.0016, 8, 24), nodeMat); orr.add(m); return m; });

  // ---------- cones, shadow marker, beams ----------
  const sPen = makeCone(3, PAL.penumbra, 0.28, 3), sUmb = makeCone(3, PAL.umbra, 0.55, 4), sAnt = makeCone(3, PAL.umbra, 0.45, 4);
  const lPen = makeCone(3, PAL.penumbra, 0.22, 3), lUmb = makeCone(3, PAL.umbra, 0.5, 4);
  for (const m of [sPen, sUmb, sAnt, lPen, lUmb]) orr.add(m);
  const marker = new THREE.Mesh(new THREE.TorusGeometry(0.008, 0.0011, 8, 48), new THREE.MeshBasicMaterial({ color: PAL.coral, toneMapped: false })); marker.renderOrder = 6; orr.add(marker);
  const leaderGeo = new THREE.BufferGeometry(); leaderGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(6), 3));
  const leader = new THREE.Line(leaderGeo, new THREE.LineBasicMaterial({ color: PAL.coral, toneMapped: false })); leader.renderOrder = 6; leader.frustumCulled = false; orr.add(leader);
  // sunlight: a 3 x 3 bundle of soft strands (fewer and gentler than a solid ribbon) and a bright footprint where it lands
  const beams = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0011, 0.0011, 1, 8, 1, true), new THREE.MeshBasicMaterial({ color: PAL.sun, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }), 9);
  beams.frustumCulled = false; orr.add(beams);
  const foot = new THREE.Mesh(new THREE.RingGeometry(0.72, 1, 64), new THREE.MeshBasicMaterial({ color: 0xffe9a8, side: THREE.DoubleSide, toneMapped: false }));
  foot.matrixAutoUpdate = false; orr.add(foot);
  const footFill = new THREE.Mesh(new THREE.CircleGeometry(0.72, 48), new THREE.MeshBasicMaterial({ color: PAL.glow, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
  foot.add(footFill);

  // ---------- labels ----------
  const L = {
    obs: makeLabel("You", { h: 0.03 }), tilt: makeLabel("", { h: 0.028 }), ring: makeLabel("", { h: 0.028, maxW: 1300 }),
    beam: makeLabel("", { h: 0.028, maxW: 1100 }), umbra: makeLabel("", { h: 0.028, maxW: 1100, border: "#d55e00" }),
    scale: makeLabel("Sizes and distances not to scale", { h: 0.024 }), squeeze: makeLabel(SQUEEZE_NOTE, { h: 0.016, maxW: 1500, border: "#8a7cc2" }),
    timeNote: makeLabel("Time moves when you move the Moon", { h: 0.019 })
  };
  for (const k of ["obs", "tilt", "beam", "umbra", "timeNote", "squeeze"]) earthG.parent.add(L[k]);
  orr.add(L.ring);
  L.scale.position.set(0, G.S.TABLE_Y + 0.02, 0.79); app.add(L.scale);

  // ---------- dome overlays: sky view and precession ----------
  const skyG = new THREE.Group(); skyG.position.copy(DOME_C); scene.add(skyG);
  const horizon = circleLine(DOME_R - 0.2, PAL.brass, 0.9); skyG.add(horizon);
  const compassL = ["N", "E", "S", "W"].map((t, i) => { const s = makeLabel(t, { h: 0.13, px: 96 }); const d = G.skyDir(3, i * 90); s.position.set(d[0] * 2.9, d[1] * 2.9 + 0.09, d[2] * 2.9); skyG.add(s); return s; });
  const skySun = new THREE.Sprite(new THREE.SpriteMaterial({ map: radialTex("rgba(255,240,190,1)", "rgba(255,200,120,0)"), depthWrite: false, transparent: true, toneMapped: false })); skySun.scale.set(0.34, 0.34, 1); skyG.add(skySun);
  const skyMoon = new THREE.Sprite(new THREE.SpriteMaterial({ map: radialTex("rgba(239,227,194,1)", "rgba(239,227,194,0)", 0.55), depthWrite: false, transparent: true, toneMapped: false })); skyMoon.scale.set(0.2, 0.2, 1); skyG.add(skyMoon);
  const pathGeo = new THREE.BufferGeometry(); pathGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(97 * 3), 3));
  const sunPathLine = new THREE.Line(pathGeo, new THREE.LineBasicMaterial({ color: PAL.glow, transparent: true, opacity: 0.85, toneMapped: false })); sunPathLine.frustumCulled = false; skyG.add(sunPathLine);
  const poleMark = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.008, 8, 32), new THREE.MeshBasicMaterial({ color: PAL.glow, toneMapped: false })); skyG.add(poleMark);
  const poleLabel = makeLabel(G.POLE_LABEL, { h: 0.075, maxW: 1250 }); skyG.add(poleLabel);
  const precG = new THREE.Group(); precG.position.copy(DOME_C); scene.add(precG);
  const pcGeo = new THREE.BufferGeometry(); pcGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(97 * 3), 3));
  const poleCircle = new THREE.LineLoop(pcGeo, new THREE.LineBasicMaterial({ color: PAL.brass, toneMapped: false })); poleCircle.frustumCulled = false; precG.add(poleCircle);
  const eqGeo = new THREE.BufferGeometry(); eqGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(97 * 3), 3));
  const celEq = new THREE.LineLoop(eqGeo, new THREE.LineBasicMaterial({ color: 0x9cc0ff, transparent: true, opacity: 0.7, toneMapped: false })); celEq.frustumCulled = false; precG.add(celEq);
  const poleNow = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.008, 8, 32), new THREE.MeshBasicMaterial({ color: PAL.coral, toneMapped: false })); precG.add(poleNow);
  const starLabels = P.POLE_STARS.map((s) => { const d = G.eclipticDomeDir(s.lon, s.lat), lab = makeLabel(s.name, { h: 0.1 }); lab.position.set(d[0] * 2.85, d[1] * 2.85, d[2] * 2.85); precG.add(lab); return lab; });
  const pStarGeo = new THREE.BufferGeometry(); pStarGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(P.POLE_STARS.flatMap((s) => G.eclipticDomeDir(s.lon, s.lat).map((x) => x * 2.95))), 3));
  precG.add(new THREE.Points(pStarGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.07, sizeAttenuation: true, toneMapped: false })));
  const nearLabel = makeLabel("", { h: 0.1 }); precG.add(nearLabel);

  let ghostSet = false, lastPathKey = "", lastPrecKey = "";
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), yAxis = new THREE.Vector3(0, 1, 0), zAxis = new THREE.Vector3(0, 0, 1), tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3();
  const beamM = new THREE.Matrix4(), beamS = new THREE.Vector3(1, 1, 1);
  const state = { o: null, cones: null, lunar: null, slow: false };

  function update(st, snap, view) {
    const o = G.orrery(st, snap, { nodes3x: view.nodes3x });
    state.o = o;
    app.position.y = view.tableOffset || 0;
    const E = V(o.earth);
    earthG.position.copy(E);
    // globe and spin frame
    m4.makeBasis(V(o.basis[0]), V(o.basis[1]), V(o.basis[2])); globe.matrix.copy(m4); spin.matrix.copy(m4);
    obsPivot.rotation.set(0, 0, st.lat * Math.PI / 180);
    q.setFromUnitVectors(yAxis, V(o.pole)); axisG.quaternion.copy(q);
    if (!ghostSet || view.resetGhost) { ghost.position.copy(E); ghostSet = true; view.resetGhost = false; }
    ghost.quaternion.copy(q); ghost.visible = ["seasons", "sunlight", "daylight", "sandbox"].includes(st.mode);
    // tilt gauge arc from ecliptic north to the pole
    const ga = gauge.geometry.attributes.position, pv = V(o.pole), r = 0.072;
    for (let i = 0; i <= 32; i++) { tmp.copy(yAxis).lerp(pv, i / 32); if (tmp.lengthSq() < 1e-8) tmp.copy(yAxis); tmp.normalize().multiplyScalar(r); ga.setXYZ(i, tmp.x, tmp.y, tmp.z); }
    ga.needsUpdate = true;
    L.tilt.userData.setText(G.tiltLabel(st.tilt)); L.tilt.visible = !["eclipses", "nodes", "sky"].includes(st.mode); L.tilt.position.copy(E).addScaledVector(tmp2.set(E.x, 0, E.z).normalize(), 0.06).add(tmp2.set(0, 0.34, 0));
    // arm and pointer
    const lonR = Math.atan2(o.earth[0], o.earth[2]);
    pointer.rotation.y = lonR; pointer.position.x = Math.sin(lonR) * 0.22; pointer.position.z = Math.cos(lonR) * 0.22;
    arm.rotation.y = lonR; arm.scale.z = G.S.ORBIT_R; arm.position.x = Math.sin(lonR) * G.S.ORBIT_R / 2; arm.position.z = Math.cos(lonR) * G.S.ORBIT_R / 2;
    const postTop = -0.095, postBot = arm.position.y; post.scale.y = postTop - postBot; post.position.set(E.x, (postTop + postBot) / 2, E.z);
    // light: parallel, Sun to Earth (Tesla override 3)
    const sd = V(o.sunDir);
    sunLight.position.copy(E).addScaledVector(sd, 1).applyMatrix4(orr.matrixWorld); sunLight.target.position.copy(E).applyMatrix4(orr.matrixWorld);
    earthU.uSunDir.value.copy(sd); moonU.uSunDir.value.copy(sd);
    orr.updateMatrixWorld(true);
    earthU.uEarthC.value.copy(E).applyMatrix4(orr.matrixWorld);
    // Moon and its glass ring
    const M = V(o.moon); moon.position.copy(M); moonU.uMoonC.value.copy(M).applyMatrix4(orr.matrixWorld);
    ringG.position.copy(E); q.setFromUnitVectors(yAxis, V(o.ringNormal)); ringG.quaternion.copy(q);
    o.nodes.forEach((n, i) => { nodeMeshes[i].position.set(n[0], n[1], n[2]); nodeMeshes[i].lookAt(tmp.copy(E).applyMatrix4(orr.matrixWorld)); });
    state.nodePulse = o.nodePulse;
    const showMoon = ["eclipses", "nodes", "sandbox", "sky"].includes(st.mode);
    for (const x of [moon, ringG, ...nodeMeshes]) x.visible = showMoon;
    L.ring.visible = showMoon && st.mode !== "sky";
    L.ring.userData.setText(G.moonTiltLabel(st.incl, o.ex)); L.ring.position.copy(E).add(tmp2.set(0, 0.085, 0)); // above the globe: below it the orrery arm and table hide it
    // cones and the true shadow footprint
    const coneMode = st.mode === "eclipses" || st.mode === "sandbox";
    const newish = snap.theta < 35 || snap.theta > 325, fullish = Math.abs(snap.theta - 180) < 35;
    const sc = G.solarCones(snap, o), lc = G.lunarCones(snap, o); state.cones = sc; state.lunar = lc;
    earthU.uMoonKm.value.set(sc.km.moonRel[0], sc.km.moonRel[1], sc.km.moonRel[2]); earthU.uTanU.value = sc.km.tanU; earthU.uTanP.value = sc.km.tanP; earthU.uShadow.value = newish ? 1 : 0;
    moonU.uMoonKm.value.set(lc.km.moonRel[0], lc.km.moonRel[1], lc.km.moonRel[2]); moonU.uTanU.value = lc.km.tanU; moonU.uTanP.value = lc.km.tanP; moonU.uShadow.value = fullish ? 1 : 0;
    const showS = coneMode && newish, showL = coneMode && fullish;
    sPen.visible = sUmb.visible = showS; sAnt.visible = showS && sc.antumbra; lPen.visible = lUmb.visible = showL;
    if (showS) {
      const ext = 0.05;
      setCone(sPen, sc.origin, sc.dir, [[0, sc.r0], [sc.L, sc.penumbraAtEarth], [sc.L + ext, sc.penumbraAtEarth + ext * (sc.penumbraAtEarth - sc.r0) / sc.L]]);
      if (!sc.antumbra) setCone(sUmb, sc.origin, sc.dir, [[0, sc.r0], [sc.L, sc.umbraAtEarth], [Math.max(sc.L, sc.tip), 0]]);
      else {
        const tip = Math.max(0.01, sc.tip);
        setCone(sUmb, sc.origin, sc.dir, [[0, sc.r0], [tip, 0], [tip, 0]]);
        setCone(sAnt, sc.origin, sc.dir, [[tip, 0], [sc.L, sc.umbraAtEarth], [sc.L + 0.03, sc.umbraAtEarth * (sc.L + 0.03 - tip) / Math.max(1e-4, sc.L - tip)]]);
      }
    }
    if (showL) {
      const L2 = lc.L * 1.25;
      setCone(lUmb, lc.origin, lc.dir, [[0, lc.r0], [lc.L, lc.umbraAtMoon], [L2, lc.umbraAtMoon - (lc.r0 - lc.umbraAtMoon) * 0.25]]);
      setCone(lPen, lc.origin, lc.dir, [[0, lc.r0], [lc.L, lc.penumbraAtMoon], [L2, lc.penumbraAtMoon + (lc.penumbraAtMoon - lc.r0) * 0.25]]);
    }
    L.squeeze.visible = showS || showL; L.squeeze.position.copy(E).add(tmp2.set(0, 0.085, 0)); // stacked above the globe by declutter
    const spot = showS ? G.shadowSpot(sc, o) : null, ul = spot ? G.umbraLabel(sc) : "";
    marker.visible = leader.visible = L.umbra.visible = !!ul;
    if (ul) {
      marker.position.copy(V(spot.point)).addScaledVector(V(spot.normal), 0.0012); q.setFromUnitVectors(zAxis, V(spot.normal)); marker.quaternion.copy(q);
      L.umbra.userData.setText(ul);
      const lp = tmp.copy(E).add(tmp2.set(0, 0.105 + L.umbra.scale.y / 2, 0));
      L.umbra.position.copy(lp);
      const la = leader.geometry.attributes.position; la.setXYZ(0, marker.position.x, marker.position.y, marker.position.z); la.setXYZ(1, lp.x, lp.y - L.umbra.scale.y / 2, lp.z); la.needsUpdate = true;
    }
    // beams and footprint (Seasons, Sunlight angle, Daylight)
    const beamMode = ["seasons", "sunlight", "daylight"].includes(st.mode);
    const fp = G.footprint(o);
    beams.visible = foot.visible = beamMode && !fp.down;
    L.beam.visible = beamMode;
    if (beamMode) {
      if (fp.down) L.beam.userData.setText("Sun down");
      else {
        const row = P.readouts("sunlight", st, snap)[2];
        L.beam.userData.setText("1 m\u00b2 of sunlight covers " + (fp.capped && /more than/.test(row.text) ? "more than 28 m\u00b2" : row.text));
        const Z = V(o.zenith), A = V(fp.alongDir), C = V(fp.acrossDir), Ob = V(o.observer);
        // strands: 3 x 3 square perpendicular to the sunlight, each ending where it meets the globe
        const sdv = V(o.sunDir), u = tmp.copy(C), w = new THREE.Vector3().crossVectors(sdv, u).normalize();
        let k = 0;
        for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
          const a = (i - 1) / 2 * G.S.BEAM_W * 0.9, b = (j - 1) / 2 * G.S.BEAM_W * 0.9;
          const c0 = new THREE.Vector3().copy(Ob).addScaledVector(u, a).addScaledVector(w, b).addScaledVector(sdv, 0.2);
          const rel = c0.clone().sub(E), bb = rel.dot(sdv), cc = rel.lengthSq() - G.S.EARTH_R * G.S.EARTH_R, disc = bb * bb - cc;
          const hit = disc > 0 ? c0.clone().addScaledVector(sdv, -bb - Math.sqrt(disc)) : c0.clone().addScaledVector(sdv, -0.2);
          const mid = hit.clone().addScaledVector(sdv, G.S.BEAM_LEN / 2);
          q.setFromUnitVectors(yAxis, sdv); beamS.set(1, G.S.BEAM_LEN, 1); beamM.compose(mid, q, beamS); beams.setMatrixAt(k++, beamM);
        }
        beams.instanceMatrix.needsUpdate = true;
        m4.makeBasis(C.clone().multiplyScalar(fp.across), A.clone().multiplyScalar(fp.along), Z.clone().multiplyScalar(1)); m4.setPosition(Ob.clone().addScaledVector(Z, 0.0012)); foot.matrix.copy(m4);
      }
      L.beam.position.copy(V(o.observer)).addScaledVector(V(o.sunDir), 0.34).add(tmp2.set(0, 0.38, 0)); // under the strands; declutter lifts it above them when the camera sees the ecliptic edge on
    }
    L.obs.userData.setText("You, " + P.fmtLat(st.lat)); L.obs.position.copy(V(o.observer)).addScaledVector(V(o.zenith), 0.03).add(tmp2.set(-0.10, 0.22, 0));
    L.obs.visible = st.mode !== "eclipses" && st.mode !== "nodes";
    L.timeNote.visible = !!view.moonGrab; L.timeNote.position.copy(E).add(tmp2.set(0, 0.085, 0));
    // sky view
    skyG.visible = st.mode === "sky";
    if (skyG.visible) {
      const Rr = DOME_R - 0.3;
      const sd2 = G.skyDir(snap.sunSky.alt, snap.sunSky.az); skySun.position.set(sd2[0] * Rr, sd2[1] * Rr, sd2[2] * Rr); skySun.material.opacity = snap.sunSky.alt > -0.833 ? 1 : 0.35;
      const md = G.skyDir(snap.moonSky.alt, snap.moonSky.az); skyMoon.position.set(md[0] * Rr, md[1] * Rr, md[2] * Rr); skyMoon.material.opacity = snap.moonSky.alt > 0 ? 1 : 0.3;
      const key = st.lat + ":" + snap.dec.toFixed(3);
      if (key !== lastPathKey) {
        lastPathKey = key; const pa = sunPathLine.geometry.attributes.position;
        G.sunPath(st.lat, snap.dec).forEach((s, i) => { const d = G.skyDir(s.alt, s.az); pa.setXYZ(i, d[0] * Rr, d[1] * Rr, d[2] * Rr); }); pa.needsUpdate = true;
      }
      const pd = G.skyDir(Math.max(0, st.lat), 0); poleMark.position.set(pd[0] * Rr, pd[1] * Rr, pd[2] * Rr); poleMark.lookAt(DOME_C); poleMark.visible = st.lat >= 0;
      poleLabel.visible = st.lat >= 0; poleLabel.position.copy(poleMark.position).multiplyScalar(0.94).add(tmp2.set(0, -0.25, 0));
    }
    // precession dome
    precG.visible = st.mode === "precession";
    if (precG.visible) {
      const key = st.year + ":" + st.tilt;
      if (key !== lastPrecKey) {
        lastPrecKey = key; const pc = poleCircle.geometry.attributes.position, ce = celEq.geometry.attributes.position, Rr = DOME_R - 0.25;
        for (let i = 0; i < 97; i++) { const d = G.eclipticDomeDir(i * 360 / 96, 90 - st.tilt); pc.setXYZ(i, d[0] * Rr, d[1] * Rr, d[2] * Rr); }
        const pole = P.poleAt(st.year, st.tilt), pv2 = G.eclipticDomeDir(pole.lon, pole.lat), f = G.equatorFrame(st.year, st.tilt);
        for (let i = 0; i < 97; i++) { const a = i / 96 * Math.PI * 2, d = G.eclToScene(G.add(G.mul(f.X, Math.cos(a)), G.mul(f.Y, Math.sin(a)))); ce.setXYZ(i, d[0] * Rr, d[1] * Rr, d[2] * Rr); }
        pc.needsUpdate = ce.needsUpdate = true;
        poleNow.position.set(pv2[0] * Rr, pv2[1] * Rr, pv2[2] * Rr); poleNow.lookAt(DOME_C);
        const ns = P.nearestPoleStar(st.year, st.tilt);
        nearLabel.userData.setText("Pole now near " + ns.name); nearLabel.position.copy(poleNow.position).multiplyScalar(0.92).add(tmp2.set(0, -0.22, 0));
      }
    }
    celEq.visible = precG.visible;
    for (const sp of DECL) (sp.userData.base || (sp.userData.base = new THREE.Vector3())).copy(sp.position);
    (L.beam.userData.alt || (L.beam.userData.alt = new THREE.Vector3())).copy(L.beam.position).y += 0.11;
  }
  // ---------- label declutter (screen space, every frame, from the base positions) ----------
  const DECL = [L.umbra, L.ring, L.squeeze, L.timeNote, L.tilt, L.obs, L.beam], FIXED = [L.scale];
  const _vp = new THREE.Matrix4(), _cp = new THREE.Vector3(), _up = new THREE.Vector3(), _q = new THREE.Vector3(), _wp = new THREE.Vector3(), _corner = new THREE.Vector3();
  let _tanX = 1, _tanY = 1;
  function ndcRect(world, w, h, inv) {
    _q.copy(world).applyMatrix4(inv); const dist = -_q.z; if (dist <= 0.02) return null;
    _q.copy(world).applyMatrix4(_vp);
    return { x: _q.x, y: _q.y, hw: w / 2 / (dist * _tanX), hh: h / 2 / (dist * _tanY), dist };
  }
  const overlap = (a, b, m) => Math.abs(a.x - b.x) < a.hw + b.hw + m && Math.abs(a.y - b.y) < a.hh + b.hh + m;
  /** Lifts or lowers labels along the camera's up direction until no two overlap on screen, and keeps them off the given panels. */
  function declutter(cam, panels = []) {
    labelResidency();
    cam.updateMatrixWorld(); const inv = cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
    _vp.multiplyMatrices(cam.projectionMatrix, inv); _tanX = 1 / cam.projectionMatrix.elements[0]; _tanY = 1 / cam.projectionMatrix.elements[5];
    _up.set(0, 1, 0).transformDirection(cam.matrixWorld); orr.updateMatrixWorld();
    const placed = [], M = 0.012;
    for (const p of panels) {
      if (!p.visible) continue;
      const g = p.geometry.parameters, xs = [], ys = []; let ok = true;
      for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        _corner.set(sx * g.width / 2, sy * g.height / 2, 0); p.localToWorld(_corner);
        _q.copy(_corner).applyMatrix4(inv); if (-_q.z <= 0.02) { ok = false; break; }
        _q.copy(_corner).applyMatrix4(_vp); xs.push(_q.x); ys.push(_q.y);
      }
      if (ok) placed.push({ x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2, hw: (Math.max(...xs) - Math.min(...xs)) / 2, hh: (Math.max(...ys) - Math.min(...ys)) / 2, panel: true });
    }
    for (const sp of FIXED) if (sp.visible && !sp.userData.empty) { const r = ndcRect(sp.getWorldPosition(_wp), sp.scale.x, sp.scale.y, inv); if (r) placed.push(r); }
    // seen nearly edge on, the strands and Earth's orbit ring sit in the plane of the beam label: carry it above them instead of under
    earthG.getWorldPosition(_cp);
    const edgeOn = Math.atan2(Math.abs(cam.matrixWorld.elements[13] - _cp.y), Math.hypot(cam.matrixWorld.elements[12] - _cp.x, cam.matrixWorld.elements[14] - _cp.z)) < 0.3;
    for (const sp of DECL) {
      if (!sp.visible || sp.userData.empty || !sp.userData.base) continue;
      const bp = sp === L.beam && edgeOn && sp.userData.alt ? sp.userData.alt : sp.userData.base;
      _wp.copy(bp); orr.localToWorld(_wp);
      const r0 = ndcRect(_wp, sp.scale.x, sp.scale.y, inv); if (!r0) { sp.position.copy(bp); continue; }
      let off = 0;
      for (let k = 0; k < 24; k++) {
        // lift past the highest label or panel that still overlaps (taking the first hit alone can stall on a rounding tie)
        let up = 0;
        for (const p of placed) if (!(p.panel && p.hh > 0.6) && overlap({ ...r0, y: r0.y + off }, p, M)) up = Math.max(up, p.y + p.hh + M - (r0.y + off - r0.hh));
        if (up <= 0) break;
        off += up + 1e-3; // stack upward only: below the globe sit the arm, rods and table top
        if (Math.abs(off) > 1.8) break;
      }
      off = Math.max(-1.8, Math.min(1.8, off));
      sp.position.copy(bp).addScaledVector(_up, off * r0.dist * _tanY);
      placed.push({ ...r0, y: r0.y + off });
    }
    const tags = placed.filter((p) => !p.panel); let clash = 0;
    for (let i = 0; i < tags.length; i++) for (let j = i + 1; j < tags.length; j++) if (overlap(tags[i], tags[j], 0)) clash++;
    state.labelClashes = clash; // pairs of text labels still overlapping on screen (the browser test wants 0)
    if (leader.visible) { const la = leader.geometry.attributes.position; la.setXYZ(1, L.umbra.position.x, L.umbra.position.y - L.umbra.scale.y / 2, L.umbra.position.z); la.needsUpdate = true; }
  }
  function animate(time, playing) {
    const pulse = state.nodePulse ? 0.55 + 0.45 * Math.sin(time * Math.PI * 2 * 0.6) : 0.35;
    nodeMat.emissiveIntensity = pulse;
    if (!state.slow) beams.material.opacity = 0.28 + 0.04 * Math.sin(time * 2.2);
  }
  /** Fallback ladder for slow frames: fewer stars, coarser globe, no strand shimmer. */
  function setSlow(on) { state.slow = on; starGeo.setDrawRange(0, on ? 400 : starN); globe.geometry = on ? globeLo : globeHi; }
  const grabbables = { earth: globe, moon, tip: pinTip, ring: eqRing, observer: obsHead };
  return { scene, app, orr, earthG, update, animate, setSlow, declutter, state, grabbables, sunLight, objects: { sun, globe, moon, ring, beams, foot, marker, sPen, sUmb, sAnt, lPen, lUmb, skyG, precG, dome, stars, ghost, pin, L, poleLabel } };
}

/** Tiny gradient cubemap for the brass reflections: indigo below, warm light above. Faces +x, -x, +y, -y, +z, -z. */
function gradientCube(n) {
  const lo = new THREE.Color(PAL.indigoMid), hi = new THREE.Color(0xfff0d0), col = new THREE.Color();
  const face = (fy) => {
    const cv = document.createElement("canvas"); cv.width = cv.height = n; const c = cv.getContext("2d"), img = c.createImageData(n, n);
    for (let v = 0; v < n; v++) for (let u = 0; u < n; u++) {
      const a = (u + 0.5) / n * 2 - 1, b = (v + 0.5) / n * 2 - 1, y = fy(a, b) / Math.hypot(1, a, b);
      col.copy(lo).lerp(hi, Math.max(0, y) * 0.7); const k = (v * n + u) * 4;
      img.data[k] = col.r * 255; img.data[k + 1] = col.g * 255; img.data[k + 2] = col.b * 255; img.data[k + 3] = 255;
    }
    c.putImageData(img, 0, 0); return cv;
  };
  const side = (a, b) => -b, top = () => 1, bottom = () => -1;
  const t = new THREE.CubeTexture([face(side), face(side), face(top), face(bottom), face(side), face(side)]);
  t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t;
}
function circleLine(r, color, opacity = 1) {
  const pts = []; for (let i = 0; i <= 192; i++) { const a = i / 192 * Math.PI * 2; pts.push(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r)); }
  const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color, transparent: opacity < 1, opacity, toneMapped: false }));
  return l;
}
function radialTex(inner, outer, stop = 0.25) {
  const cv = document.createElement("canvas"); cv.width = cv.height = 128; const c = cv.getContext("2d");
  // fades to fully transparent at radius 60 of 64, so no edge or corner of the square sprite ever shows
  const g = c.createRadialGradient(64, 64, 0, 64, 64, 60); g.addColorStop(0, inner); g.addColorStop(stop, inner); g.addColorStop(stop + (1 - stop) * 0.45, outer.replace(/,\s*0\)$/, ",0.18)")); g.addColorStop(1, outer);
  c.clearRect(0, 0, 128, 128); c.fillStyle = g; c.beginPath(); c.arc(64, 64, 60, 0, Math.PI * 2); c.fill();
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}
/** Flat ring on the table with polar UVs (u = ecliptic longitude / 360, v = radius), so a thin strip texture can carry the engraving. */
function polarRing(r0, r1, seg) {
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= seg; i++) {
    const lon = i / seg * 360, v = G.eclToScene(G.sph(lon, 0));
    pos.push(v[0] * r0, 0, v[2] * r0, v[0] * r1, 0, v[2] * r1); uv.push(i / seg, 0, i / seg, 1);
    if (i < seg) { const k = i * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  if (g.attributes.normal.getY(0) < 0) g.setIndex(idx.map((x, i) => idx[i - (i % 3) + [0, 2, 1][i % 3]]));
  g.computeVertexNormals();
  return g;
}
/** Rim engraving strip: brass inlay band (0.45 to 0.50 m) with day ticks every 5 days, then month names outside it. */
function rimTexture() {
  const H = 192, r0 = 0.44, r1 = 0.72, span = r1 - r0;
  const labelR = 0.65;                                   // centered between brass inlay (0.50) and outer rim (0.72), clear of Earth
  const W = Math.round(H / span * 2 * Math.PI * labelR);   // canvas x and y map to equal metres, so glyphs stay isotropic
  const cv = document.createElement("canvas"); cv.width = W; cv.height = H; const c = cv.getContext("2d");
  // polarRing maps r0->v=0 (canvas bottom y=H) and r1->v=1 (canvas top y=0) with CanvasTexture flipY=true
  const y = (r) => (r1 - r) / span * H, x = (lon) => P.norm360(lon) / 360 * W;
  const grd = c.createLinearGradient(0, y(0.5), 0, y(0.45)); grd.addColorStop(0, "#a8832f"); grd.addColorStop(0.5, "#e1bd62"); grd.addColorStop(1, "#a8832f");
  c.fillStyle = grd; c.fillRect(0, y(0.5), W, y(0.45) - y(0.5));
  c.fillStyle = "#0a0f2a";
  for (let d = 0; d < 365; d += 5) { const lx = x(P.sunAt(d + 0.5).lon + 180), big = P.dateParts(d).label.endsWith(" 1"); c.fillRect(lx - 1, y(0.5), 2, (big ? 1 : 0.55) * (y(0.45) - y(0.5))); }
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  c.fillStyle = "#e3c77a"; c.textAlign = "center"; c.textBaseline = "middle";
  // Month names stand upright for someone at the front of the table (and in the top view): each glyph's right maps to world +x
  // and its down to world +z, whatever the month's place on the ring. Strip axes: canvas x runs along increasing longitude
  // (scene tangent [cos lon, -sin lon]); canvas y runs inward (scene -[sin lon, cos lon]).
  c.font = "700 36px system-ui, sans-serif";
  const yc = y(labelR);
  MONTHS.forEach((m, i) => {
    const lon = P.norm360(P.sunAt(P.dayOfYear(i, 15)).lon + 180), L0 = lon * Math.PI / 180, cs = Math.cos(L0), sn = Math.sin(L0);
    c.setTransform(cs, -sn, -sn, -cs, x(lon), yc); c.fillText(m, 0, 0);
  });
  c.setTransform(1, 0, 0, 1, 0, 0);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; return t;
}
