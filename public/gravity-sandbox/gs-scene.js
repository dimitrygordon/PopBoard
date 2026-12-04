// Split-World Gravity Sandbox VR: the three.js view of the split room. Reads sim positions and ribbon points only.
// Headset rule (spec section 2): no HUD, no panel, no numbers, no prompts. The only text drawn anywhere in 3D is a
// world name under each World Switcher icon (spec 3.2), and it comes from WORLD_NAMES.
import { ROOM, RIBBON, WORLD_ORDER } from "./gs-config.js";
import { SIDES, TABLE_Z, setRigAnchors, setContactRadius, setTraySlots, ribbonLife } from "./gs-sim.js";
import { WORLD_NAMES } from "./gs-strings.js";
import { placeholderThrowable, placeholderRig, placeholderTray, prepareThrowable, prepareRig, prepareTray, prepareEnv, loadModel, loadAlbedoB, applyAlbedoB, loadEnv, loadSky, TINT } from "./gs-assets.js";
import { WORLD_ICON, iconImage } from "./gs-icons.js";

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
  iss: { sun: 0xFFF8F0, fill: 0xE6EAF2, sky: 0x000000, horizon: 0x000000, sunI: 0.35, fillI: 1.0, hard: false },
});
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
    this.matAdd = this.mat.clone(); this.matAdd.blending = THREE.AdditiveBlending; this.matAdd.uniforms.uEdge.value = 1.0;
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
  const [c, g] = canvas2d(256, 80);
  g.fillStyle = locked ? "#7f86a3" : "#F2F4FF"; g.textAlign = "center"; g.textBaseline = "middle";
  g.font = "600 48px Inter, system-ui, sans-serif"; g.fillText(name, 128, 42, 248);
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
function buildWorld(THREE, side, world) {
  const g = new THREE.Group(); g.name = side + ":" + world; const s = side === "left" ? -1 : 1;
  const L = WORLD_LIGHT[world];
  if (world === "earth") { g.add(halfDome(THREE, side, L.sky, L.horizon)); g.add(ground(THREE, side, 0x6f9150, 0xb9b1a3)); }
  if (world === "moon") {
    // Vacuum: black sky, hard sunlight, no daylight stars. Fill is only dim earthshine.
    g.add(halfDome(THREE, side, 0x000000, 0x000000)); g.add(ground(THREE, side, 0x7d7d7b, 0x8c8c89));
    const earth = new THREE.Mesh(new THREE.SphereGeometry(1.3, 24, 16), lam(THREE, 0x4a86d8, { emissive: 0x0c1a33 })); earth.position.set(s * 16, 3.2, -48); g.add(earth);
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
    const win = new THREE.Mesh(new THREE.CircleGeometry(0.42, 32), basic(THREE, 0x02030a)); win.position.set(s * (ROOM.halfWidth - 0.01), 1.45, -2.2); win.rotation.y = -s * Math.PI / 2; g.add(win);
    const earth = new THREE.Mesh(new THREE.SphereGeometry(0.6, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2), basic(THREE, 0x3f7fd0)); earth.position.set(s * (ROOM.halfWidth + 0.7), 0.95, -2.2); earth.rotation.z = s * 0.3; g.add(earth); g.userData.spin = earth;
    const frame = new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.04, 8, 32), trim); frame.position.copy(win.position); frame.rotation.y = win.rotation.y; g.add(frame);
    const dark = new THREE.Mesh(new THREE.SphereGeometry(3, 16, 8), basic(THREE, 0x02030a, { side: THREE.BackSide })); dark.position.set(s * (ROOM.halfWidth + 3.05), 1.45, -2.2); g.add(dark);
  }
  // key + fill, tinted per world; they fade with the scenery so two halves can differ
  if (L) {
    const key = new THREE.DirectionalLight(L.sun, L.sunI); key.position.set(s * (L.hard ? 8 : 4), L.hard ? 14 : 8, 3); key.userData.baseIntensity = L.sunI; g.add(key);
    const fill = new THREE.HemisphereLight(L.fill, L.hard ? 0x05060a : L.fill, L.fillI); fill.userData.baseIntensity = L.fillI; g.add(fill);
    g.userData.lights = [key, fill];
  }
  return g;
}
function setOpacity(group, a) {
  group.visible = a > 0.001;
  group.traverse((o) => {
    if (o.isLight && o.userData.baseIntensity != null) { o.intensity = o.userData.baseIntensity * a; return; }
    const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
    for (const m of ms) { if (m.userData.baseOpacity == null) m.userData.baseOpacity = m.opacity; m.transparent = a < 0.999 || m.userData.baseOpacity < 1; m.opacity = m.userData.baseOpacity * a; }
  });
}

/** Border styles (Dimitry is still picking). Aurora is the default; lattice and frost stay swappable. No flicker. */
export function makeBorder(THREE, style = "aurora") {
  const g = new THREE.Group(); g.name = "border"; g.userData.style = BORDER_STYLES.includes(style) ? style : "aurora";
  const [c, ctx] = canvas2d(64, 512);
  if (g.userData.style === "lattice") {
    ctx.fillStyle = "rgba(190, 230, 255, 0.18)"; ctx.fillRect(0, 0, 64, 512);
    ctx.strokeStyle = "rgba(230, 248, 255, 0.55)"; ctx.lineWidth = 2;
    for (let y = 0; y < 512; y += 32) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(64, y); ctx.stroke(); }
    for (let x = 0; x < 64; x += 16) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 512); ctx.stroke(); }
  } else if (g.userData.style === "frost") {
    const gr = ctx.createLinearGradient(0, 0, 0, 512);
    gr.addColorStop(0, "rgba(236, 246, 255, 0.22)"); gr.addColorStop(0.5, "rgba(210, 230, 245, 0.38)"); gr.addColorStop(1, "rgba(236, 246, 255, 0.22)");
    ctx.fillStyle = gr; ctx.fillRect(0, 0, 64, 512);
  } else {
    // aurora: a steady teal-to-violet curtain, brighter than the first draft, no strobe
    const gr = ctx.createLinearGradient(0, 0, 0, 512);
    gr.addColorStop(0, "rgba(80, 255, 210, 0.08)"); gr.addColorStop(0.22, "rgba(120, 220, 255, 0.42)");
    gr.addColorStop(0.5, "rgba(170, 140, 255, 0.28)"); gr.addColorStop(0.78, "rgba(80, 210, 255, 0.42)");
    gr.addColorStop(1, "rgba(80, 255, 210, 0.08)");
    ctx.fillStyle = gr; ctx.fillRect(0, 0, 64, 512);
    ctx.fillStyle = "rgba(220, 255, 250, 0.18)"; ctx.fillRect(28, 0, 8, 512);
  }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(1, 1);
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(DEPTH, ROOM.headroom), basic(THREE, 0xffffff, { map: tex, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }));
  sheet.rotation.y = Math.PI / 2; sheet.position.set(0, ROOM.headroom / 2, ZMID); sheet.renderOrder = 10; g.add(sheet);
  // a thin glowing slab so the wall still reads when the viewer stands right on the seam (edge-on)
  const slab = new THREE.Mesh(new THREE.BoxGeometry(0.03, ROOM.headroom, DEPTH), basic(THREE, g.userData.style === "frost" ? 0xdfeefa : g.userData.style === "lattice" ? 0xcfeeff : 0x7fe9e0, { transparent: true, opacity: 0.35, depthWrite: false }));
  slab.position.set(0, ROOM.headroom / 2, ZMID); slab.renderOrder = 9; g.add(slab);
  const band = new THREE.Mesh(new THREE.PlaneGeometry(0.22, DEPTH), basic(THREE, 0x8ff5e6, { transparent: true, opacity: 0.28, depthWrite: false }));
  band.rotation.x = -Math.PI / 2; band.position.set(0, 0.008, ZMID); g.add(band);
  for (const y of [0.006, ROOM.headroom]) {
    const l = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.012, DEPTH), basic(THREE, 0xe8fff8, { transparent: true, opacity: 0.95 })); l.position.set(0, y, ZMID); g.add(l);
  }
  return g;
}

export class SandboxView {
  constructor(THREE, S, opts = {}) {
    this.THREE = THREE; this.S = S; this.calm = !!opts.calm; this.borderStyle = BORDER_STYLES.includes(opts.border) ? opts.border : "aurora";
    this.root = new THREE.Group(); this.pickables = []; this.ribbons = new Map(); this.meshes = new Map(); this.press = {};
    const R = this.root;
    R.add(new THREE.AmbientLight(0xffffff, 0.08));   // a dim base so a fading half is never pitch black; key and fill live on each world
    // worlds: five sceneries per half, one visible, cross-faded on a switch
    this.worlds = {}; this.fade = {};
    for (const side of SIDES) { this.worlds[side] = {}; for (const w of WORLD_ORDER) { const g = buildWorld(THREE, side, w); setOpacity(g, w === S.worlds[side] ? 1 : 0); R.add(g); this.worlds[side][w] = g; } this.fade[side] = { from: null, to: S.worlds[side], k: 1 }; }
    this.border = makeBorder(THREE, this.borderStyle); R.add(this.border);
    this.buildTable(); this.buildSwitchers(); this.buildObjects(); this.buildRigs();
    this.upgrade();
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
      stand.position.set(mid[0], ROOM.tableTop + 0.006, mid[2]); this.root.add(stand);
      WORLD_ORDER.forEach((w, i) => {
        const plate = new T.Mesh(new T.BoxGeometry(SW.size, SW.size, 0.012), lam(T, locked ? 0x1a1f33 : 0x1F2D5C));
        const holder = new T.Group(); holder.position.set(...switcherIconPos(side, i)); holder.rotation.x = SW.tilt; holder.add(plate);
        const face = new T.Mesh(new T.PlaneGeometry(SW.size * 0.78, SW.size * 0.78), basic(T, 0xffffff)); face.position.z = 0.007; holder.add(face);
        const nameTex = nameTexture(T, WORLD_NAMES[w], locked);
        const label = new T.Mesh(new T.PlaneGeometry(SW.size * 1.15, SW.size * 0.38), basic(T, 0xffffff, { map: nameTex, transparent: true })); label.position.set(0, -SW.size * 0.72, 0.008); holder.add(label);
        const ring = new T.Mesh(new T.TorusGeometry(SW.size * 0.58, 0.004, 6, 32), basic(T, 0xffffff)); ring.position.z = 0.008; holder.add(ring);
        plate.userData.act = "world:" + side + ":" + w; plate.userData.locked = locked; face.userData.act = plate.userData.act; face.userData.locked = locked;
        this.pickables.push(plate, face);
        this.root.add(holder); this.icons[side].push({ world: w, holder, plate, ring, face, label });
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
      root.position.set(...o.p); root.rotation.y = o.slotYaw || 0; root.userData.objId = o.id; root.userData.grip = info.grip;
      this.root.add(root); this.meshes.set(o.id, root); this.pickables.push(root);
    }
  }
  buildRigs() {
    const T = this.THREE; this.rigs = {};
    for (const side of SIDES) {
      const rig = placeholderRig(T, 0.10, 0.26);
      const mount = this.trayInfo && this.trayInfo.mounts && this.trayInfo.mounts[side];
      if (mount) rig.position.copy(mount); else rig.position.set(side === "left" ? -1.03 : 1.03, ROOM.tableTop, ROOM.tableFarZ);
      this.root.add(rig); this.mountRig(side, rig);
    }
  }
  mountRig(side, rig) {
    const T = this.THREE; const info = prepareRig(T, rig); if (!info) return false;
    const old = this.rigs[side]; if (old && old.root !== rig) this.root.remove(old.root);
    rig.updateMatrixWorld(true); const w = (v) => v.clone().applyMatrix4(rig.matrixWorld);
    const dir = info.dir.clone().transformDirection(rig.matrixWorld);
    const btnW = w(info.buttonAt);
    const R = setRigAnchors(this.S, side, { restA: w(info.restA).toArray(), restB: w(info.restB).toArray(), dir: dir.toArray(), button: btnW.toArray() });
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
      for (const o of this.S.objects) if (o.kind !== "labball") { const m = this.meshes.get(o.id); if (m && o.resting) { m.position.set(...o.p); m.rotation.set(0, o.slotYaw || 0, 0); } }
    }
    const rigScene = await loadModel(T, "rig");
    if (rigScene) {
      for (const side of SIDES) {
        const rig = rigScene.clone(true);
        const mount = this.trayInfo && this.trayInfo.mounts && this.trayInfo.mounts[side];
        if (mount) rig.position.copy(mount); else rig.position.set(side === "left" ? -1.03 : 1.03, ROOM.tableTop, ROOM.tableFarZ);
        this.root.add(rig); this.mountRig(side, rig);
      }
    } else if (this.trayInfo && this.trayInfo.mounts) {
      for (const side of SIDES) {
        const r = this.rigs[side], mount = this.trayInfo.mounts[side]; if (!r || !mount) continue;
        r.root.position.copy(mount); r.root.updateMatrixWorld(true);
        const w = (v) => v.clone().applyMatrix4(r.root.matrixWorld);
        const Rset = setRigAnchors(this.S, side, { restA: w(r.info.restA).toArray(), restB: w(r.info.restB).toArray(), dir: r.info.dir.clone().transformDirection(r.root.matrixWorld).toArray(), button: w(r.info.buttonAt).toArray() });
        for (const o of [Rset.a, Rset.b]) { const m = this.meshes.get(o.id); if (m && o.resting) m.position.set(...o.p); }
      }
    }
    for (const kind of ["bowling", "rock", "hammer", "feather", "wrench"]) {
      const scene = await loadModel(T, kind); if (!scene) continue;
      const texB = await loadAlbedoB(T, kind);
      for (const o of this.S.objects) if (o.kind === kind) {
        const old = this.meshes.get(o.id); const m = scene.clone(true); const info = prepareThrowable(T, m);
        if (o.id.startsWith("right:")) applyAlbedoB(T, m, texB);
        setContactRadius(this.S, kind, info.collider.contact); m.userData.objId = o.id; m.userData.grip = info.grip;
        m.position.set(...o.p); m.rotation.set(0, o.slotYaw || 0, 0);
        this.root.remove(old); this.root.add(m); this.meshes.set(o.id, m); this.pickables.splice(this.pickables.indexOf(old), 1, m);
      }
    }
    for (const world of WORLD_ORDER) {
      const env = await loadEnv(T, world); if (!env) continue;
      for (const side of SIDES) {
        const old = this.worlds[side][world]; const next = env.clone(true); prepareEnv(T, next, side);
        const on = this.S.worlds[side] === world ? 1 : 0; setOpacity(next, on);
        this.root.add(next); if (old) this.root.remove(old); this.worlds[side][world] = next;
      }
    }
  }
  async paintSwitcherIcons() {
    const T = this.THREE;
    for (const side of SIDES) for (const ic of this.icons[side]) {
      try {
        const c = await iconImage(WORLD_ICON[ic.world], ic.plate.userData.locked ? "#7f86a3" : "#F2F4FF", 256);
        const tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 4;
        ic.face.material = basic(T, 0xffffff, { map: tex, transparent: true });
      } catch (e) { console.info("Gravity Sandbox: world icon " + ic.world + " (" + (e && e.message ? e.message : e) + ")"); }
    }
  }
  /** Which sim object (or button action) a picked mesh belongs to. */
  static resolve(obj) { for (let o = obj; o; o = o.parent) { if (o.userData.objId) return { obj: o.userData.objId }; if (o.userData.act) return { act: o.userData.act, locked: o.userData.locked }; } return null; }
  pressButton(act) { this.press[act] = 0.18; }
  update(dt, held = {}) {
    const T = this.THREE, S = this.S;
    // world cross-fades (reduced motion: much shorter)
    for (const side of SIDES) {
      const f = this.fade[side], want = S.worlds[side];
      if (want !== f.to) { f.from = f.to; f.to = want; f.k = 0; }
      if (f.k < 1) { f.k = Math.min(1, f.k + dt / (this.calm ? 0.12 : ROOM.crossFade)); if (f.from) setOpacity(this.worlds[side][f.from], 1 - f.k); setOpacity(this.worlds[side][f.to], f.k); }
      for (const ic of this.icons[side]) { const on = ic.world === want, z = on ? 0.012 : 0; ic.plate.position.z = z; ic.face.position.z = z + 0.007; ic.label.position.z = 0.008; ic.ring.position.z = z + 0.008; ic.ring.visible = on; }
      const j = this.worlds[side].jupiter; if (j.visible && !this.calm && j.userData.clouds) j.userData.clouds.material.map.offset.y += dt * 0.004;
      const iss = this.worlds[side].iss; if (iss.visible && !this.calm && iss.userData.spin) iss.userData.spin.rotation.y += dt * 0.02;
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
      mat.uniforms.uNow.value = S.t; mat.uniforms.uLife.value = life;
    }
    for (const [id, rm] of this.ribbons) if (!seen.has(id)) { this.root.remove(rm.mesh); rm.dispose(); this.ribbons.delete(id); }
  }
}
