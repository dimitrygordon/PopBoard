// Split-World Gravity Sandbox VR: the three.js view of the split room. Reads sim positions and ribbon points only.
// Headset rule (spec section 2): no HUD, no panel, no numbers, no prompts. The only text drawn anywhere in 3D is a
// world name under each World Switcher icon (spec 3.2), and it comes from WORLD_NAMES.
import { ROOM, RIBBON, WORLD_ORDER } from "./gs-config.js";
import { SIDES, TABLE_Z, setRigAnchors, setContactRadius, ribbonLife } from "./gs-sim.js";
import { WORLD_NAMES } from "./gs-strings.js";
import { placeholderThrowable, placeholderRig, placeholderTray, prepareThrowable, prepareRig, prepareTray, loadModel, loadAlbedoB, applyAlbedoB, TINT } from "./gs-assets.js";

/** Ribbon look per object type: tint is a helper, thickness carries identity too (color-blind safe). */
export const RIBBON_STYLE = Object.freeze({
  bowling: { w: 0.024, tint: 0x8fb4ff }, rock: { w: 0.013, tint: 0xffd08a }, hammer: { w: 0.018, tint: 0xff9a7a },
  feather: { w: 0.006, tint: 0xf4f4ff }, wrench: { w: 0.010, tint: 0x9ff0d8 }, labball: { w: 0.009, tint: 0xd6a8ff },
});
const DEPTH = ROOM.depthFront + ROOM.depthBack, ZMID = (ROOM.depthBack - ROOM.depthFront) / 2;
const SW = { spacing: 0.088, size: 0.078, y: ROOM.tableTop + 0.07, z: ROOM.tableNearZ - 0.06, x0: 0.66, tilt: -0.85 };
// both clusters read Earth to ISS from left to right, so the order never flips at the border
export const switcherIconPos = (side, i) => [side === "left" ? -(SW.x0 + (4 - i) * SW.spacing) : SW.x0 + i * SW.spacing, SW.y, SW.z];
export const RESET_POS = Object.freeze([0, ROOM.tableTop + 0.012, ROOM.tableNearZ - 0.07]);

const RIBBON_VS = `
attribute vec3 nextPos; attribute float side; attribute float birth; attribute float seg;
uniform float uNow; uniform float uLife; uniform float uWidth;
varying float vA; varying float vSeg;
void main() {
  vec3 dir = nextPos - position; float l = length(dir); dir = l > 1e-6 ? dir / l : vec3(0.0, 1.0, 0.0);
  vec3 toCam = normalize(cameraPosition - position);
  vec3 off = cross(dir, toCam); float ol = length(off); off = ol > 1e-6 ? off / ol : vec3(1.0, 0.0, 0.0);
  vec3 p = position + off * side * uWidth * 0.5;
  vA = clamp(1.0 - (uNow - birth) / uLife, 0.0, 1.0); vSeg = seg;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
const RIBBON_FS = `
uniform vec3 uTint; uniform vec3 uTint2; varying float vA; varying float vSeg;
void main() { if (vA <= 0.0) discard; vec3 c = mod(vSeg, 2.0) < 0.5 ? uTint : uTint2; gl_FragColor = vec4(c * vA, vA); }`;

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
    const st = RIBBON_STYLE[kind] || RIBBON_STYLE.rock; const t = new THREE.Color(st.tint); const t2 = t.clone().lerp(new THREE.Color(0xffffff), 0.45);
    this.mat = new THREE.ShaderMaterial({ vertexShader: RIBBON_VS, fragmentShader: RIBBON_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { uNow: { value: 0 }, uLife: { value: RIBBON.life }, uWidth: { value: st.w }, uTint: { value: t }, uTint2: { value: t2 } } });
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
function worldIconTexture(THREE, world, locked) {
  const [c, g] = canvas2d(256, 320); const name = WORLD_NAMES[world];
  squircle(g, 6, 6, 244, 308, 64); g.fillStyle = locked ? "#1a1f33" : "#1F2D5C"; g.fill(); g.lineWidth = 6; g.strokeStyle = "rgba(255,255,255,0.22)"; g.stroke();
  drawWorldGlyph(g, world, 128, 122, 78);
  g.fillStyle = locked ? "#7f86a3" : "#F2F4FF"; g.textAlign = "center"; g.textBaseline = "middle"; g.font = "600 56px Inter, system-ui, sans-serif";
  g.fillText(name, 128, 262, 232);   // the only text in the headset: a world name (spec 3.2)
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
/** Reset glyph: a tray with a return arrow, no word mark (spec 3.4). Shared with the flat bar. */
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
  if (world === "earth") { g.add(halfDome(THREE, side, 0x4f8fdc, 0xd4e9ff)); g.add(ground(THREE, side, 0x6f9150, 0xb9b1a3)); }
  if (world === "moon") {
    g.add(halfDome(THREE, side, 0x010104, 0x050508)); g.add(ground(THREE, side, 0x7d7d7b, 0x8c8c89));
    const r = rng(side === "left" ? 3 : 5); const pts = []; for (let i = 0; i < 400; i++) { const th = Math.PI / 2 * r() * 0.9 + 0.08, ph = (s < 0 ? -Math.PI / 2 : Math.PI / 2) + Math.PI * r(); pts.push(-55 * Math.cos(ph) * Math.cos(th) * 1, 55 * Math.sin(th), 55 * Math.sin(ph) * Math.cos(th) + ZMID); }
    const sg = new THREE.BufferGeometry(); sg.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3)); g.add(new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 0.12, sizeAttenuation: true })));
    const earth = new THREE.Mesh(new THREE.SphereGeometry(1.3, 24, 16), lam(THREE, 0x4a86d8, { emissive: 0x0c1a33 })); earth.position.set(s * 16, 3.2, -48); g.add(earth);
    for (const [x, y, rr] of [[1.6, -1.2, 0.22], [2.4, -3.0, 0.3], [0.9, -4.6, 0.26]]) { const c = new THREE.Mesh(new THREE.CircleGeometry(rr, 20), lam(THREE, 0x6c6c6a)); c.rotation.x = -Math.PI / 2; c.position.set(s * x, 0.004, y); g.add(c); }
  }
  if (world === "mars") { g.add(halfDome(THREE, side, 0xc79060, 0xe9c194)); g.add(ground(THREE, side, 0x9c4b2b, 0xab5a36)); }
  if (world === "jupiter") {
    const tex = bandsTexture(THREE); const dome = new THREE.Mesh(new THREE.SphereGeometry(60, 32, 16, s < 0 ? -Math.PI / 2 : Math.PI / 2, Math.PI), basic(THREE, 0xffffff, { map: tex, side: THREE.BackSide, fog: false })); dome.position.z = ZMID; g.add(dome);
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
  return g;
}
function setOpacity(group, a) {
  group.visible = a > 0.001;
  group.traverse((o) => { const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : []; for (const m of ms) { if (m.userData.baseOpacity == null) m.userData.baseOpacity = m.opacity; m.transparent = a < 0.999 || m.userData.baseOpacity < 1; m.opacity = m.userData.baseOpacity * a; } });
}

export class SandboxView {
  constructor(THREE, S, opts = {}) {
    this.THREE = THREE; this.S = S; this.calm = !!opts.calm; this.root = new THREE.Group(); this.pickables = []; this.ribbons = new Map(); this.meshes = new Map(); this.press = {};
    const R = this.root;
    R.add(new THREE.HemisphereLight(0xeef3ff, 0x40404a, 1.4)); const sun = new THREE.DirectionalLight(0xffffff, 1.8); sun.position.set(2, 6, 3); R.add(sun);
    // worlds: five sceneries per half, one visible, cross-faded on a switch
    this.worlds = {}; this.fade = {};
    for (const side of SIDES) { this.worlds[side] = {}; for (const w of WORLD_ORDER) { const g = buildWorld(THREE, side, w); setOpacity(g, w === S.worlds[side] ? 1 : 0); R.add(g); this.worlds[side][w] = g; } this.fade[side] = { from: null, to: S.worlds[side], k: 1 }; }
    // the border: steady translucent sheet plus floor and ceiling seam lines (no text, no grid)
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(DEPTH, ROOM.headroom), basic(THREE, 0xbfeaff, { transparent: true, opacity: 0.09, side: THREE.DoubleSide, depthWrite: false }));
    sheet.rotation.y = Math.PI / 2; sheet.position.set(0, ROOM.headroom / 2, ZMID); sheet.renderOrder = 10; R.add(sheet); this.border = sheet;
    for (const y of [0.004, ROOM.headroom]) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.006, DEPTH), basic(THREE, 0xdff6ff, { transparent: true, opacity: 0.85 })); l.position.set(0, y, ZMID); R.add(l); }
    this.buildTable(); this.buildSwitchers(); this.buildObjects(); this.buildRigs();
    this.upgrade();
  }
  buildTable() {
    const T = this.THREE, top = new T.Mesh(new T.BoxGeometry(ROOM.tableW, 0.04, ROOM.tableNearZ - ROOM.tableFarZ), lam(T, 0x2d3555)); top.position.set(0, ROOM.tableTop - 0.02, TABLE_Z); this.root.add(top);
    for (const x of [-1, 1]) for (const z of [-1, 1]) { const leg = new T.Mesh(new T.BoxGeometry(0.05, ROOM.tableTop - 0.04, 0.05), lam(T, 0x222840)); leg.position.set(x * (ROOM.tableW / 2 - 0.06), (ROOM.tableTop - 0.04) / 2, TABLE_Z + z * 0.24); this.root.add(leg); }
    const tray = placeholderTray(T); const info = prepareTray(T, tray); tray.position.set(info.offsetX, ROOM.tableTop, TABLE_Z - 0.03); this.root.add(tray); this.tray = tray;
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
        const tex = worldIconTexture(T, w, locked);
        const plate = new T.Mesh(new T.BoxGeometry(SW.size, SW.size * 1.25, 0.012), [lam(T, 0x1b2448), lam(T, 0x1b2448), lam(T, 0x1b2448), lam(T, 0x1b2448), basic(T, 0xffffff, { map: tex }), lam(T, 0x1b2448)]);
        const holder = new T.Group(); holder.position.set(...switcherIconPos(side, i)); holder.rotation.x = SW.tilt; holder.add(plate);
        const ring = new T.Mesh(new T.TorusGeometry(SW.size * 0.62, 0.004, 6, 32), basic(T, 0xffffff)); ring.scale.set(1, 1.3, 1); ring.position.z = 0.004; holder.add(ring);
        plate.userData.act = "world:" + side + ":" + w; plate.userData.locked = locked; this.pickables.push(plate);
        this.root.add(holder); this.icons[side].push({ world: w, holder, plate, ring });
      });
    }
  }
  buildObjects() {
    const T = this.THREE;
    for (const o of this.S.objects) {
      if (o.kind === "labball") continue;
      const root = placeholderThrowable(T, o.kind, undefined, o.id.startsWith("right:") ? "b" : "a"); const info = prepareThrowable(T, root);
      setContactRadius(this.S, o.kind, info.collider.contact);
      root.position.set(...o.p); if (o.id.startsWith("left")) root.rotation.y = Math.PI; root.userData.objId = o.id; root.userData.grip = info.grip;
      this.root.add(root); this.meshes.set(o.id, root); this.pickables.push(root);
    }
  }
  buildRigs() {
    const T = this.THREE; this.rigs = {};
    for (const side of SIDES) {
      const rig = placeholderRig(T, 0.10, 0.26); rig.position.set(side === "left" ? -0.85 : 0.85, ROOM.tableTop, ROOM.tableFarZ + 0.18); this.root.add(rig);
      this.mountRig(side, rig);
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
    for (const kind of ["bowling", "rock", "hammer", "feather", "wrench"]) {
      const scene = await loadModel(T, kind); if (!scene) continue;
      const texB = await loadAlbedoB(T, kind);
      for (const o of this.S.objects) if (o.kind === kind) {
        const old = this.meshes.get(o.id); const m = scene.clone(true); const info = prepareThrowable(T, m);
        if (o.id.startsWith("right:")) applyAlbedoB(T, m, texB);
        setContactRadius(this.S, kind, info.collider.contact); m.userData.objId = o.id; m.userData.grip = info.grip; m.position.copy(old.position); m.quaternion.copy(old.quaternion);
        this.root.remove(old); this.root.add(m); this.meshes.set(o.id, m); this.pickables.splice(this.pickables.indexOf(old), 1, m);
      }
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
      for (const ic of this.icons[side]) { const on = ic.world === want; ic.plate.position.z = on ? 0.012 : -0.004; ic.ring.visible = on; }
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
      rm.sync(r); rm.mat.uniforms.uNow.value = S.t; rm.mat.uniforms.uLife.value = life;
    }
    for (const [id, rm] of this.ribbons) if (!seen.has(id)) { this.root.remove(rm.mesh); rm.dispose(); this.ribbons.delete(id); }
  }
}
