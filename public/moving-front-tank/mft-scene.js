// Moving-front tank: the 3D apparatus. Units are metres, y up, table top at 0.78 m so a standing or seated
// headset user sees it at real size. The tank's water is one box whose shader colours each point from the 2D
// slice profile (mft-model.js sampleProfile), uniform across the tank's width.
// Vertical exaggeration f: the tank is drawn f times taller relative to its length (x scaled by 1/sqrt(f),
// y by sqrt(f)), so the apparatus stays on the table. The model itself never changes.
import * as THREE from "../vendor/three/three.module.min.js";
import { mergeGeometries } from "../vendor/three/BufferGeometryUtils.js";
import { TANK, RESERVOIR_L, PORT_X, PORT_Y, sampleProfile } from "./mft-model.js?v=20261209a";

export const TABLE_Y = 0.78;
export const FLOOR_Y = TABLE_Y + 0.02;          // inside floor of the tank
export const N_PROF = 256;
const { L, D, H, W } = TANK;
const RES = { x: -0.56, y: FLOOR_Y + H + 0.24, w: 0.34, d: 0.34, h: 0.346 };   // 0.34 x 0.34 x 0.346 m = 40 L
const PIPE_X = RES.x;                                        // feed pipe runs straight down from the reservoir
export const VALVE = { x: PIPE_X, y: RES.y - 0.09, z: 0.03, arm: 0.10 };       // pivot of the handle, front of the pipe
const BUCKET = { x: 0.86, y: 0.40, r: 0.19, h: 0.352 };       // bottom y; about 40 L
const BUCKET_L = Math.PI * BUCKET.r * BUCKET.r * BUCKET.h * 1000;
export const RESERVOIR_VOL = RES.w * RES.d * RES.h * 1000;

// sRGB colours used as-is (no colour management in the custom shader)
export const COL = {
  coldNew: [0.17, 0.42, 0.82], coldPale: [0.70, 0.81, 0.94],
  warmNew: [0.88, 0.36, 0.22], warmPale: [0.96, 0.77, 0.67],
  mix: [0.55, 0.38, 0.62],
};
const hex = (c) => new THREE.Color().setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace);

const FLUID_VS = `
varying vec3 vP; varying vec3 vN;
void main() { vP = position; vN = normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const FLUID_FS = `
uniform sampler2D uProf; uniform vec3 uAmb; uniform vec3 uNew; uniform vec3 uMix; uniform float uTime;
varying vec3 vP; varying vec3 vN;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y); }
void main() {
  float x = vP.x + ${(L / 2).toFixed(4)}; float y = vP.y + ${(D / 2).toFixed(4)};
  vec4 p = texture2D(uProf, vec2(clamp(x / ${L.toFixed(4)}, 0.0, 1.0), 0.5));
  float lo = (p.g * 1.5 - 0.25) * ${D.toFixed(4)};
  float hi = (p.r * 1.5 - 0.25) * ${D.toFixed(4)};
  float w = p.b * 0.04 + 0.0015;
  // streaky dye wisps for looks only: stretched along the flow, slowly drifting. Not data.
  float n = vnoise(vec2(x * 22.0 - uTime * 0.03, y * 85.0)) * 0.7 + vnoise(vec2(x * 60.0 + uTime * 0.05, y * 140.0)) * 0.3;
  float d = min(y - lo, hi - y);
  float f = smoothstep(-w, w, d + (n - 0.5) * 1.3 * w);
  float depth = y / ${D.toFixed(4)};
  vec3 amb = uAmb * (0.93 + 0.07 * depth);
  vec3 nw = uNew * (0.9 + 0.1 * depth);
  vec3 c = mix(amb, nw, f);
  float band = 1.0 - abs(f * 2.0 - 1.0);
  c = mix(c, uMix, band * 0.3);
  float shade = vN.y > 0.5 ? 1.06 : (abs(vN.x) > 0.5 ? 0.86 : (vN.z < -0.5 ? 0.8 : 1.0));
  gl_FragColor = vec4(c * shade, 1.0);
}`;

function stripeTexture() {
  const c = document.createElement("canvas"); c.width = 64; c.height = 8;
  const g = c.getContext("2d");
  const grd = g.createLinearGradient(0, 0, 64, 0);
  grd.addColorStop(0, "#ffffff"); grd.addColorStop(0.5, "#c9c9c9"); grd.addColorStop(1, "#ffffff");
  g.fillStyle = grd; g.fillRect(0, 0, 64, 8);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** A sprite with text on a rounded plate. sprite.setText(t) redraws it in place. */
export function textSprite(text, { size = 0.035, color = "#1c232b", bg = "rgba(255,255,255,0.88)", depthTest = true } = {}) {
  const c = document.createElement("canvas"); const g = c.getContext("2d");
  const px = 64;
  const LABEL_M = 0.070;   // sprite height that puts the 64 px glyphs at 57 px effective
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest, transparent: true }));
  sp.renderOrder = 5;
  sp.userData.text = null;
  sp.setText = (str) => {
    if (str === sp.userData.text) return;
    sp.userData.text = str;
    g.font = `600 ${px}px system-ui, sans-serif`;
    const w = Math.ceil(g.measureText(str).width) + 40; c.width = w; c.height = px + 30;
    g.font = `600 ${px}px system-ui, sans-serif`;
    g.clearRect(0, 0, w, c.height);
    g.fillStyle = bg; g.beginPath(); g.roundRect(0, 0, w, c.height, 18); g.fill();
    g.fillStyle = color; g.textBaseline = "middle"; g.fillText(str, 20, c.height / 2 + 2);
    t.dispose(); t.needsUpdate = true;
    sp.scale.set(Math.max(size, LABEL_M) * w / c.height, Math.max(size, LABEL_M), 1);
  };
  sp.setText(text);
  return sp;
}

function edgeFrame(x0, x1, y0, y1, z0, z1, t) {
  const parts = [];
  const bar = (cx, cy, cz, sx, sy, sz) => { const g = new THREE.BoxGeometry(sx, sy, sz); g.translate(cx, cy, cz); parts.push(g); };
  const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, mz = (z0 + z1) / 2, lx = x1 - x0 + t, ly = y1 - y0 + t, lz = z1 - z0 + t;
  for (const y of [y0, y1]) for (const z of [z0, z1]) bar(mx, y, z, lx, t, t);
  for (const x of [x0, x1]) for (const z of [z0, z1]) bar(x, my, z, t, ly, t);
  for (const x of [x0, x1]) for (const y of [y0, y1]) bar(x, y, mz, t, t, lz);
  return mergeGeometries(parts);
}

function rulerTexture() {
  const c = document.createElement("canvas"); c.width = 2150; c.height = 168; const g = c.getContext("2d");
  g.fillStyle = "#fbfbf7"; g.fillRect(0, 0, c.width, c.height);
  g.strokeStyle = "#2a3038"; g.fillStyle = "#2a3038"; g.lineWidth = 5; g.font = "700 98px system-ui, sans-serif"; g.textAlign = "center";
  for (let cm = 0; cm <= 100; cm++) {
    const x = 24 + cm / 100 * (c.width - 48);
    const len = cm % 10 === 0 ? 44 : cm % 5 === 0 ? 30 : 18;
    g.beginPath(); g.moveTo(x, 0); g.lineTo(x, len); g.stroke();
    if (cm % 20 === 0) { if (cm === 100) { g.textAlign = "right"; g.fillText("100 cm", c.width - 12, 150); g.textAlign = "center"; } else g.fillText(String(cm), Math.max(x, 48), 150); }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

export function createApparatus() {
  const root = new THREE.Group();
  const outline = new THREE.MeshBasicMaterial({ color: 0x1f252c });
  const std = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, metalness: 0, ...extra });
  let sx = 1, sy = 1, exag = 1;
  // tank coordinates (x from the left wall, y from the floor, metres) to world
  const twX = (x) => -0.5 * sx * L + sx * x;
  const twY = (y) => FLOOR_Y + sy * y;

  // floor, table, stool
  const floor = new THREE.Mesh(new THREE.CircleGeometry(4, 48), std(0xd3d9e0));
  floor.rotation.x = -Math.PI / 2; root.add(floor);
  const table = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.04, 0.62), std(0xf4f2ec));
  table.position.set(-0.16, TABLE_Y - 0.02, 0.02); root.add(table);
  for (const [x, z] of [[-0.88, -0.25], [0.56, -0.25], [-0.88, 0.29], [0.56, 0.29]]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.04, TABLE_Y - 0.04, 0.04), std(0x8d96a0)); leg.position.set(x, (TABLE_Y - 0.04) / 2, z); root.add(leg);
  }
  const stool = new THREE.Mesh(new THREE.BoxGeometry(0.46, BUCKET.y, 0.46), std(0xe9e6de)); stool.position.set(BUCKET.x, BUCKET.y / 2, 0.02); root.add(stool);

  // water in the tank
  const profData = new Uint8Array(N_PROF * 4);
  const profTex = new THREE.DataTexture(profData, N_PROF, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
  profTex.magFilter = THREE.LinearFilter; profTex.minFilter = THREE.LinearFilter; profTex.needsUpdate = true;
  const fluidMat = new THREE.ShaderMaterial({
    vertexShader: FLUID_VS, fragmentShader: FLUID_FS,
    uniforms: { uProf: { value: profTex }, uAmb: { value: new THREE.Vector3(...COL.warmPale) }, uNew: { value: new THREE.Vector3(...COL.coldNew) }, uMix: { value: new THREE.Vector3(...COL.mix) }, uTime: { value: 0 } },
  });
  const fluid = new THREE.Mesh(new THREE.BoxGeometry(L - 0.002, D, W - 0.002), fluidMat);
  root.add(fluid);

  // glass tank: base slab, faint panes, dark outlines like the drawings
  const base = new THREE.Mesh(new THREE.BoxGeometry(L + 0.02, 0.02, W + 0.02), std(0xdfe6ec)); root.add(base);
  const glass = new THREE.Mesh(new THREE.BoxGeometry(L + 0.008, H, W + 0.008), new THREE.MeshStandardMaterial({ color: 0xeaf4fb, transparent: true, opacity: 0.16, roughness: 0.1, depthWrite: false }));
  glass.renderOrder = 2; root.add(glass);
  const frame = new THREE.Mesh(new THREE.BufferGeometry(), outline); root.add(frame);
  const level = new THREE.Mesh(new THREE.BoxGeometry(L, 0.002, 0.001), new THREE.MeshBasicMaterial({ color: 0x5a6672 })); root.add(level);
  const ruler = new THREE.Mesh(new THREE.PlaneGeometry(L + 0.024, 0.082), new THREE.MeshBasicMaterial({ map: rulerTexture() }));
  ruler.rotation.x = 0; root.add(ruler);

  // reservoir on a stand above the feed end: 0.34 x 0.34 x 0.346 m, 40 L
  const resWater = new THREE.Mesh(new THREE.BoxGeometry(RES.w - 0.006, 1, RES.d - 0.006), std(0x2c6bd0, { roughness: 0.4 }));
  root.add(resWater);
  const resGlass = new THREE.Mesh(new THREE.BoxGeometry(RES.w, RES.h, RES.d), new THREE.MeshStandardMaterial({ color: 0xeaf4fb, transparent: true, opacity: 0.18, depthWrite: false }));
  resGlass.position.set(RES.x, RES.y + RES.h / 2, 0); resGlass.renderOrder = 2; root.add(resGlass);
  root.add(new THREE.Mesh(edgeFrame(RES.x - RES.w / 2, RES.x + RES.w / 2, RES.y, RES.y + RES.h, -RES.d / 2, RES.d / 2, 0.006), outline));
  const shelf = new THREE.Mesh(new THREE.BoxGeometry(RES.w + 0.04, 0.02, RES.d + 0.04), std(0xb9c1ca)); shelf.position.set(RES.x, RES.y - 0.011, 0); root.add(shelf);
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.035, RES.y - TABLE_Y, 0.035), std(0x8d96a0)); post.position.set(RES.x - 0.14, (RES.y + TABLE_Y) / 2, -0.14); root.add(post);
  const post2 = post.clone(); post2.position.set(RES.x - 0.14, (RES.y + TABLE_Y) / 2, 0.14); root.add(post2);

  // valve: body on the pipe, a handle that swings from horizontal (closed) down to the pipe direction (open)
  const valveBody = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.05), std(0x2a3038));
  valveBody.position.set(VALVE.x, VALVE.y, 0); root.add(valveBody);
  const handle = new THREE.Group(); handle.position.set(VALVE.x, VALVE.y, VALVE.z);
  const arm = new THREE.Mesh(new THREE.BoxGeometry(VALVE.arm, 0.014, 0.014), std(0xd33a2c)); arm.position.x = VALVE.arm / 2; handle.add(arm);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.022, 16, 12), std(0xd33a2c)); knob.position.x = VALVE.arm; handle.add(knob);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.02, 16), std(0x2a3038)); hub.rotation.x = Math.PI / 2; handle.add(hub);
  root.add(handle);
  const handleMat = arm.material;
  // affordance ring around the knob, shown on screen versions until the handle has been used (never in a headset)
  const halo = new THREE.Mesh(new THREE.RingGeometry(0.036, 0.045, 40), new THREE.MeshBasicMaterial({ color: 0xffc21a, transparent: true, opacity: 0.95, depthTest: false }));
  halo.position.x = VALVE.arm; halo.position.z = 0.01; halo.renderOrder = 55; halo.visible = false; handle.add(halo);
  let haloOn = false;

  // feed pipe: reservoir, valve, down to the mid-depth port, then in through the left wall
  const stripe = stripeTexture(); stripe.repeat.set(30, 1);
  const feedMat = new THREE.MeshStandardMaterial({ color: 0x2c6bd0, map: stripe, roughness: 0.5 });
  let feedUp = null, feedDown = null;
  const portMark = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.01, 16), std(0x2a3038)); portMark.rotation.z = Math.PI / 2; root.add(portMark);

  // spill line at the top of the far end, down to the bucket
  const spillStripe = stripeTexture(); spillStripe.repeat.set(24, 1);
  const spillMat = new THREE.MeshStandardMaterial({ color: 0xf0c3ad, map: spillStripe, roughness: 0.5 });
  let spill = null;
  const stream = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 1, 8), std(0xf0c3ad, { roughness: 0.4 })); stream.visible = false; root.add(stream);

  // catch bucket
  const bucketWall = new THREE.Mesh(new THREE.CylinderGeometry(BUCKET.r + 0.005, BUCKET.r - 0.01, BUCKET.h, 40, 1, true), new THREE.MeshStandardMaterial({ color: 0xeef2f5, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false }));
  bucketWall.position.set(BUCKET.x, BUCKET.y + BUCKET.h / 2, 0); bucketWall.renderOrder = 2; root.add(bucketWall);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(BUCKET.r + 0.005, 0.004, 6, 48), outline); rim.rotation.x = Math.PI / 2; rim.position.set(BUCKET.x, BUCKET.y + BUCKET.h, 0); root.add(rim);
  const bucketBase = new THREE.Mesh(new THREE.CylinderGeometry(BUCKET.r - 0.01, BUCKET.r - 0.01, 0.006, 40), std(0xc9d1d9)); bucketBase.position.set(BUCKET.x, BUCKET.y + 0.003, 0); root.add(bucketBase);
  const bucketWaterMat = std(0xf0c3ad, { roughness: 0.4 });
  const bucketWater = new THREE.Mesh(new THREE.CylinderGeometry(BUCKET.r - 0.004, BUCKET.r - 0.012, 1, 40), bucketWaterMat);
  bucketWater.visible = false; root.add(bucketWater);
  stream.material = bucketWaterMat;

  // labels
  const labels = {
    res: textSprite(`Reservoir ${RESERVOIR_L} L`), valve: textSprite("Valve"), port: textSprite("Feed port"),
    spill: textSprite("Spill line"), bucket: textSprite(`Catch bucket ${Math.round(BUCKET_L)} L`), front: textSprite("Front", { size: 0.032, bg: "rgba(28,35,43,0.85)", color: "#ffffff" }),
  };
  labels.res.position.set(RES.x, RES.y + RES.h + 0.04, 0);   // above the reservoir, as on main: clear of the desktop prediction card
  labels.valve.position.set(VALVE.x - 0.02, VALVE.y - 0.11, 0.14);
  labels.bucket.position.set(BUCKET.x - 0.06, BUCKET.y + BUCKET.h + 0.08, BUCKET.r + 0.02);
  const labelGroup = new THREE.Group(); Object.values(labels).forEach((s) => labelGroup.add(s)); root.add(labelGroup);

  // vertical exaggeration label: part of the scene, so it shows in recording mode and in a headset
  const exagLabel = textSprite("Vertical exaggeration 3x", { size: 0.05, bg: "rgba(255,194,26,0.96)", depthTest: false });
  exagLabel.renderOrder = 20; exagLabel.visible = false; root.add(exagLabel);

  // prediction marker
  const pred = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.014, 0.022, 32), new THREE.MeshBasicMaterial({ color: 0xffc21a, side: THREE.DoubleSide }));
  const dot = new THREE.Mesh(new THREE.CircleGeometry(0.006, 16), new THREE.MeshBasicMaterial({ color: 0x1c232b }));
  dot.position.z = 0.0005; pred.add(ring, dot);
  const predLabel = textSprite("Your prediction", { size: 0.028, bg: "rgba(255,194,26,0.95)" }); predLabel.position.set(0, 0.05, 0); pred.add(predLabel);
  pred.visible = false; root.add(pred);
  const hover = new THREE.Mesh(new THREE.RingGeometry(0.012, 0.018, 24), new THREE.MeshBasicMaterial({ color: 0xffc21a, transparent: true, opacity: 0.6, side: THREE.DoubleSide }));
  hover.visible = false; root.add(hover);
  let predAt = null, hoverAt = null;
  const placeAt = (obj, p) => obj.position.set(twX(p.x), twY(p.y), W / 2 + 0.006);

  const lo = new Float32Array(N_PROF), hi = new Float32Array(N_PROF), mix = new Float32Array(N_PROF);
  let mode = null, dye = 1;
  const enc = (y) => Math.round(Math.max(0, Math.min(1, (y / D + 0.25) / 1.5)) * 255);
  const disposeMesh = (m) => { if (m) { root.remove(m); m.geometry.dispose(); } };

  function curve(pts, r, seg) {
    const path = new THREE.CurvePath();
    for (let i = 0; i < pts.length - 1; i++) path.add(new THREE.LineCurve3(pts[i], pts[i + 1]));
    return new THREE.TubeGeometry(path, seg, r, 10, false);
  }

  /** Re-lay everything that depends on the exaggeration. Reservoir, valve, bucket and table never move. */
  function layout() {
    sx = 1 / Math.sqrt(exag); sy = Math.sqrt(exag);
    fluid.scale.set(sx, sy, 1); fluid.position.set(0, twY(D / 2), 0);
    base.scale.set(sx, 1, 1); base.position.set(0, FLOOR_Y - 0.01, 0);
    glass.scale.set(sx, sy, 1); glass.position.set(0, twY(H / 2), 0);
    disposeMesh(frame); frame.geometry = edgeFrame(-0.5 * sx * L - 0.004, 0.5 * sx * L + 0.004, FLOOR_Y - 0.02, twY(H), -W / 2 - 0.004, W / 2 + 0.004, 0.006);
    root.add(frame);
    level.scale.x = sx; level.position.set(0, twY(D), W / 2 + 0.005);
    ruler.scale.x = sx; ruler.position.set(0, FLOOR_Y + H - 0.060, W / 2 + 0.012);
    const portY = twY(PORT_Y), portX = twX(PORT_X);
    disposeMesh(feedUp); disposeMesh(feedDown);
    feedUp = new THREE.Mesh(curve([new THREE.Vector3(PIPE_X, RES.y + 0.005, 0), new THREE.Vector3(PIPE_X, VALVE.y, 0)], 0.011, 4), feedMat);
    feedDown = new THREE.Mesh(curve([
      new THREE.Vector3(PIPE_X, VALVE.y, 0), new THREE.Vector3(PIPE_X, portY + 0.04, 0), new THREE.Vector3(PIPE_X + 0.03, portY, 0), new THREE.Vector3(portX, portY, 0),
    ], 0.011, 64), feedMat);
    root.add(feedUp, feedDown);
    portMark.position.set(portX, portY, 0);
    labels.port.position.set(twX(0.02) - 0.16, portY + 0.03, W / 2 + 0.24);
    const sY = twY(D - 0.006), x1 = 0.5 * sx * L;
    disposeMesh(spill);
    spill = new THREE.Mesh(curve([
      new THREE.Vector3(x1 - 0.02, sY, 0), new THREE.Vector3(x1 + 0.06, sY, 0), new THREE.Vector3(BUCKET.x, sY - 0.06, 0), new THREE.Vector3(BUCKET.x, BUCKET.y + BUCKET.h + 0.03, 0),
    ], 0.011, 64), spillMat);
    root.add(spill);
    labels.spill.position.set(x1 + 0.1, sY + 0.05, 0.02);
    exagLabel.position.set(0, twY(H) + 0.11, W / 2 + 0.02);
    exagLabel.visible = exag > 1; exagLabel.setText(`Vertical exaggeration ${exag}x`);
    if (predAt) placeAt(pred, predAt);
    if (hoverAt) placeAt(hover, hoverAt);
  }

  function setMode(m) {
    mode = m;
    fluidMat.uniforms.uAmb.value.set(...(m === "cold" ? COL.warmPale : COL.coldPale));
    paintDye();
  }
  function paintDye() {
    const nw = mode === "cold" ? COL.coldNew : COL.warmNew, amb = mode === "cold" ? COL.warmPale : COL.coldPale;
    // dye gets paler by 1/m when the plume entrains ambient water
    const c = nw.map((v, k) => amb[k] + (v - amb[k]) * dye);
    fluidMat.uniforms.uNew.value.set(...c);
    feedMat.color.copy(hex(nw)); resWater.material.color.copy(hex(nw));
  }
  function setExag(f) { exag = f; layout(); }

  /** Push the run state into the scene. tsec drives the dye texture. */
  function update(run, tsec, dt, valveFrac = null) {
    if (run.mode !== mode) setMode(run.mode);
    if (Math.abs(1 / run.m - dye) > 1e-6) { dye = 1 / run.m; paintDye(); }
    sampleProfile(run, N_PROF, lo, hi, mix, run.t);
    const emptyV = mode === "cold" ? -0.25 * D : 1.25 * D;
    for (let i = 0; i < N_PROF; i++) {
      let a = lo[i], b = hi[i];
      if (b - a <= 1e-6) { a = emptyV; b = emptyV; }
      profData[i * 4] = enc(b); profData[i * 4 + 1] = enc(a);
      profData[i * 4 + 2] = Math.round(Math.min(1, mix[i] / 0.04) * 255); profData[i * 4 + 3] = 255;
    }
    profTex.needsUpdate = true;
    fluidMat.uniforms.uTime.value = tsec;

    const flowing = run.open && !run.empty;
    feedDown.visible = run.t > 0 || flowing;
    if (flowing) { stripe.offset.x -= dt * 2.2; spillStripe.offset.x -= dt * 1.6; }
    // reservoir level falls as water leaves; the label carries the litres
    const left = Math.max(0, RESERVOIR_L - run.vIn * 1000);
    const lvl = Math.max(0.002, (left / RESERVOIR_L) * (RES.h - 0.012));
    resWater.scale.y = lvl; resWater.position.set(RES.x, RES.y + 0.003 + lvl / 2, 0);
    labels.res.setText(`Reservoir ${Math.round(left)} of ${RESERVOIR_L} L left`);
    // valve handle: closed = pointing right, fully open = pointing down along the pipe
    const frac = valveFrac == null ? (flowing ? 1 : 0) : valveFrac;
    handle.rotation.z = -frac * Math.PI / 2;
    if (haloOn) { const k = 1 + 0.22 * (0.5 + 0.5 * Math.sin(tsec * 4.2)); halo.scale.set(k, k, 1); }
    handleMat.color.setHex(frac > 0.02 ? 0x2e9b5e : 0xd33a2c); knob.material.color.copy(handleMat.color);

    // spill and bucket: colour by what is spilling
    const outV = (run.vOutWarm + run.vOutCold) * 1000;
    const spillingCold = mode === "warm" ? !run.arrived : layerFull(run);
    const pale = spillingCold ? COL.coldPale : COL.warmPale;
    spillMat.color.copy(hex(flowing ? pale : [0.95, 0.96, 0.97]));
    const warmFrac = outV > 0 ? run.vOutWarm * 1000 / outV : 0;
    const bc = [0, 1, 2].map((k) => COL.coldPale[k] * (1 - warmFrac) + COL.warmPale[k] * warmFrac);
    bucketWaterMat.color.copy(hex(bc));
    const bh = Math.min(0.97, outV / BUCKET_L) * BUCKET.h;
    bucketWater.visible = bh > 0.001;
    bucketWater.scale.y = Math.max(bh, 0.001); bucketWater.position.set(BUCKET.x, BUCKET.y + 0.006 + bh / 2, 0);
    const sTop = BUCKET.y + BUCKET.h + 0.03, sBot = BUCKET.y + 0.006 + bh;
    stream.visible = flowing; stream.scale.y = Math.max(0.001, sTop - sBot); stream.position.set(BUCKET.x, (sTop + sBot) / 2, 0);

    // front label rides above the front
    const xs = Math.min(run.xf, L);
    labels.front.visible = labelGroup.visible && run.xf > 0.02 && !run.arrived;
    labels.front.position.set(twX(xs), twY(H) + 0.035, W / 2);
  }
  const layerFull = (run) => run.m * run.vIn / W / L >= D * 0.98;

  function setPrediction(p) { predAt = p; pred.visible = !!p; if (p) placeAt(pred, p); }
  function setHover(p) { hoverAt = p; hover.visible = !!p; if (p) placeAt(hover, p); }
  /** World hit point on the water to tank coordinates (x from the left wall, y from the floor), or null. */
  function toTank(worldPoint) {
    const v = root.worldToLocal(worldPoint.clone());
    const x = (v.x + 0.5 * sx * L) / sx, y = (v.y - FLOOR_Y) / sy;
    if (x < 0 || x > L || y < 0 || y > D) return null;
    return { x, y };
  }
  /** Tank coordinates to a point in the apparatus frame. */
  const tankPoint = (x, y, z = 0) => new THREE.Vector3(twX(x), twY(y), z);
  /** World position of the valve handle's tip and pivot (apparatus frame -> world through root). */
  function valvePoints() {
    handle.updateWorldMatrix(true, false);
    const pivot = new THREE.Vector3().setFromMatrixPosition(handle.matrixWorld);
    const tip = knob.getWorldPosition(new THREE.Vector3());
    return { pivot, tip };
  }
  /** Where the apparatus's size and position puts the tank on screen, for camera fitting. */
  const tankBox = () => ({ cx: 0, cy: twY(H / 2), w: sx * L, h: sy * H });
  /** Light up the valve handle while a hand or controller is close enough to take hold of it. */
  function setValveHot(on) { const c = on ? 0x7a5a00 : 0x000000; handleMat.emissive.setHex(c); knob.material.emissive.setHex(c); }
  function setValveHint(on) { haloOn = on; halo.visible = on; }
  layout();
  return { root, fluid, floor, labels: labelGroup, exagLabel, setMode, setExag, update, setPrediction, setHover, toTank, tankPoint, valvePoints, tankBox, setValveHot, setValveHint, BUCKET_L, RES, VALVE, get exag() { return exag; } };
}
