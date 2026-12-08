// Moving-front tank: the 3D apparatus. Units are metres, y up, table top at 0.78 m so a standing or
// seated headset user sees it at real size. The tank's water is one box whose shader colours each point
// from the 2D slice profile (mft-model.js sampleProfile), uniform across the tank's width.
import * as THREE from "../vendor/three/three.module.min.js";
import { mergeGeometries } from "../vendor/three/BufferGeometryUtils.js";
import { TANK, RESERVOIR_L, sampleProfile } from "./mft-model.js";

export const TABLE_Y = 0.78;
export const FLOOR_Y = TABLE_Y + 0.02;          // inside floor of the tank
export const N_PROF = 256;
const { L, D, H, W } = TANK;
const X0 = -L / 2, X1 = L / 2;
const RES = { x: -0.66, y: FLOOR_Y + H + 0.24, s: 0.25 };   // reservoir centre x, bottom y, inside size
const BUCKET = { x: 0.80, y: 0.40, r: 0.13, h: 0.31 };       // bottom y; about 16 litres
const BUCKET_L = Math.PI * BUCKET.r * BUCKET.r * BUCKET.h * 1000;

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
  // streaky dye wisps: stretched along the flow, slowly drifting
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
  g.fillStyle = "#fff"; g.fillRect(0, 0, 64, 8);
  g.fillStyle = "rgba(255,255,255,0.0)";
  const grd = g.createLinearGradient(0, 0, 64, 0);
  grd.addColorStop(0, "#ffffff"); grd.addColorStop(0.5, "#c9c9c9"); grd.addColorStop(1, "#ffffff");
  g.fillStyle = grd; g.fillRect(0, 0, 64, 8);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function textSprite(text, { size = 0.035, color = "#1c232b", bg = "rgba(255,255,255,0.88)" } = {}) {
  const c = document.createElement("canvas"); const g = c.getContext("2d");
  const px = 64; g.font = `600 ${px}px system-ui, sans-serif`;
  const w = Math.ceil(g.measureText(text).width) + 40; c.width = w; c.height = px + 30;
  g.font = `600 ${px}px system-ui, sans-serif`;
  g.fillStyle = bg; const r = 18;
  g.beginPath(); g.roundRect(0, 0, w, c.height, r); g.fill();
  g.fillStyle = color; g.textBaseline = "middle"; g.fillText(text, 20, c.height / 2 + 2);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: true, transparent: true }));
  sp.scale.set(size * w / c.height, size, 1);
  sp.renderOrder = 5;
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
  const c = document.createElement("canvas"); c.width = 2048; c.height = 96; const g = c.getContext("2d");
  g.fillStyle = "#fbfbf7"; g.fillRect(0, 0, c.width, c.height);
  g.strokeStyle = "#2a3038"; g.fillStyle = "#2a3038"; g.lineWidth = 3; g.font = "600 34px system-ui, sans-serif"; g.textAlign = "center";
  for (let cm = 0; cm <= 100; cm++) {
    const x = 12 + cm / 100 * (c.width - 24);
    const len = cm % 10 === 0 ? 40 : cm % 5 === 0 ? 26 : 14;
    g.beginPath(); g.moveTo(x, 0); g.lineTo(x, len); g.stroke();
    if (cm % 10 === 0) g.fillText(cm === 100 ? "100 cm" : String(cm), Math.min(Math.max(x, 30), c.width - 60), 82);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

export function createApparatus() {
  const root = new THREE.Group();
  const outline = new THREE.MeshBasicMaterial({ color: 0x1f252c });
  const std = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, metalness: 0, ...extra });

  // floor, table, stool
  const floor = new THREE.Mesh(new THREE.CircleGeometry(4, 48), std(0xd3d9e0));
  floor.rotation.x = -Math.PI / 2; root.add(floor);
  const table = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.04, 0.62), std(0xf4f2ec));
  table.position.set(-0.16, TABLE_Y - 0.02, 0.02); root.add(table);
  for (const [x, z] of [[-0.88, -0.25], [0.56, -0.25], [-0.88, 0.29], [0.56, 0.29]]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.04, TABLE_Y - 0.04, 0.04), std(0x8d96a0)); leg.position.set(x, (TABLE_Y - 0.04) / 2, z); root.add(leg);
  }
  const stool = new THREE.Mesh(new THREE.BoxGeometry(0.34, BUCKET.y, 0.34), std(0xe9e6de)); stool.position.set(BUCKET.x, BUCKET.y / 2, 0.02); root.add(stool);

  // water in the tank
  const profData = new Uint8Array(N_PROF * 4);
  const profTex = new THREE.DataTexture(profData, N_PROF, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
  profTex.magFilter = THREE.LinearFilter; profTex.minFilter = THREE.LinearFilter; profTex.needsUpdate = true;
  const fluidMat = new THREE.ShaderMaterial({
    vertexShader: FLUID_VS, fragmentShader: FLUID_FS,
    uniforms: { uProf: { value: profTex }, uAmb: { value: new THREE.Vector3(...COL.warmPale) }, uNew: { value: new THREE.Vector3(...COL.coldNew) }, uMix: { value: new THREE.Vector3(...COL.mix) }, uTime: { value: 0 } },
  });
  const fluid = new THREE.Mesh(new THREE.BoxGeometry(L - 0.002, D, W - 0.002), fluidMat);
  fluid.position.set(0, FLOOR_Y + D / 2, 0); root.add(fluid);

  // glass tank: base slab, faint panes, dark outlines like the drawings
  const base = new THREE.Mesh(new THREE.BoxGeometry(L + 0.02, 0.02, W + 0.02), std(0xdfe6ec)); base.position.set(0, FLOOR_Y - 0.01, 0); root.add(base);
  const glass = new THREE.Mesh(new THREE.BoxGeometry(L + 0.008, H, W + 0.008), new THREE.MeshStandardMaterial({ color: 0xeaf4fb, transparent: true, opacity: 0.16, roughness: 0.1, depthWrite: false }));
  glass.position.set(0, FLOOR_Y + H / 2, 0); glass.renderOrder = 2; root.add(glass);
  const frame = new THREE.Mesh(edgeFrame(X0 - 0.004, X1 + 0.004, FLOOR_Y - 0.02, FLOOR_Y + H, -W / 2 - 0.004, W / 2 + 0.004, 0.006), outline); root.add(frame);
  // spill-level line on the glass
  const level = new THREE.Mesh(new THREE.BoxGeometry(L, 0.002, 0.001), new THREE.MeshBasicMaterial({ color: 0x5a6672 })); level.position.set(0, FLOOR_Y + D, W / 2 + 0.005); root.add(level);

  // ruler in front of the tank
  const ruler = new THREE.Mesh(new THREE.PlaneGeometry(L + 0.024, 0.045), new THREE.MeshBasicMaterial({ map: rulerTexture() }));
  ruler.rotation.x = -Math.PI / 2.6; ruler.position.set(0, TABLE_Y + 0.012, W / 2 + 0.05); root.add(ruler);

  // reservoir on a stand above the feed end
  const rs = RES.s;
  const resWater = new THREE.Mesh(new THREE.BoxGeometry(rs - 0.006, 1, rs - 0.006), std(0x2c6bd0, { roughness: 0.4 }));
  root.add(resWater);
  const resGlass = new THREE.Mesh(new THREE.BoxGeometry(rs, rs, rs), new THREE.MeshStandardMaterial({ color: 0xeaf4fb, transparent: true, opacity: 0.18, depthWrite: false }));
  resGlass.position.set(RES.x, RES.y + rs / 2, 0); resGlass.renderOrder = 2; root.add(resGlass);
  root.add(new THREE.Mesh(edgeFrame(RES.x - rs / 2, RES.x + rs / 2, RES.y, RES.y + rs, -rs / 2, rs / 2, 0.006), outline));
  const shelf = new THREE.Mesh(new THREE.BoxGeometry(rs + 0.04, 0.02, rs + 0.04), std(0xb9c1ca)); shelf.position.set(RES.x, RES.y - 0.011, 0); root.add(shelf);
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.035, RES.y - TABLE_Y, 0.035), std(0x8d96a0)); post.position.set(RES.x - 0.1, (RES.y + TABLE_Y) / 2, -0.1); root.add(post);

  // feed pipe and valve (path rebuilt per mode: low port or high port)
  const stripe = stripeTexture(); stripe.repeat.set(30, 1);
  const feedMat = new THREE.MeshStandardMaterial({ color: 0x2c6bd0, map: stripe, roughness: 0.5 });
  const feedDry = new THREE.MeshStandardMaterial({ color: 0xf2f4f6, transparent: true, opacity: 0.55, roughness: 0.3 });
  let feed = null, feedDryMesh = null;
  const valveBody = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.045, 16), std(0x2a3038));
  valveBody.rotation.z = Math.PI / 2;
  const valveHandle = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.012, 0.09), std(0xd33a2c));
  const valveGroup = new THREE.Group(); valveGroup.add(valveBody); valveGroup.add(valveHandle); root.add(valveGroup);
  const valveY = RES.y - 0.09;
  valveGroup.position.set(RES.x + 0.06, valveY, 0);

  function buildFeed(mode) {
    if (feed) { root.remove(feed); feed.geometry.dispose(); root.remove(feedDryMesh); feedDryMesh.geometry.dispose(); }
    const py = mode === "cold" ? FLOOR_Y + 0.025 : FLOOR_Y + D - 0.03;
    const px = RES.x + 0.06;
    const pts = [
      new THREE.Vector3(px, RES.y + 0.005, 0), new THREE.Vector3(px, valveY, 0),
      new THREE.Vector3(px, py + 0.04, 0), new THREE.Vector3(px + 0.03, py, 0), new THREE.Vector3(X0 + 0.04, py, 0),
    ];
    const path = new THREE.CurvePath();
    for (let i = 0; i < pts.length - 1; i++) path.add(new THREE.LineCurve3(pts[i], pts[i + 1]));
    // the wet part (reservoir to valve) is always full; past the valve it fills once the valve opens
    const up = new THREE.CurvePath(); up.add(new THREE.LineCurve3(pts[0], pts[1]));
    const down = new THREE.CurvePath(); for (let i = 1; i < pts.length - 1; i++) down.add(new THREE.LineCurve3(pts[i], pts[i + 1]));
    feedDryMesh = new THREE.Mesh(new THREE.TubeGeometry(up, 4, 0.011, 10, false), feedMat);
    feed = new THREE.Mesh(new THREE.TubeGeometry(down, 64, 0.011, 10, false), feedMat);
    root.add(feed, feedDryMesh);
    portMark.position.set(X0 + 0.04, py, 0);
    labels.port.position.set(X0 + 0.02, py + (mode === "cold" ? -0.0 : 0.0) + 0.0, W / 2 + 0.05);
  }
  const portMark = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.01, 16), std(0x2a3038)); portMark.rotation.z = Math.PI / 2; root.add(portMark);

  // spill line at the top of the far end, down to the bucket
  const sy = FLOOR_Y + D - 0.006;
  const spillPath = new THREE.CurvePath();
  const sp = [new THREE.Vector3(X1 - 0.02, sy, 0), new THREE.Vector3(X1 + 0.07, sy, 0), new THREE.Vector3(BUCKET.x, sy - 0.04, 0), new THREE.Vector3(BUCKET.x, BUCKET.y + BUCKET.h + 0.03, 0)];
  for (let i = 0; i < sp.length - 1; i++) spillPath.add(new THREE.LineCurve3(sp[i], sp[i + 1]));
  const spillStripe = stripeTexture(); spillStripe.repeat.set(24, 1);
  const spillMat = new THREE.MeshStandardMaterial({ color: 0xf0c3ad, map: spillStripe, roughness: 0.5 });
  const spill = new THREE.Mesh(new THREE.TubeGeometry(spillPath, 48, 0.011, 10, false), spillMat); root.add(spill);

  // catch bucket
  const bucketWall = new THREE.Mesh(new THREE.CylinderGeometry(BUCKET.r + 0.005, BUCKET.r - 0.01, BUCKET.h, 32, 1, true), new THREE.MeshStandardMaterial({ color: 0xeef2f5, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false }));
  bucketWall.position.set(BUCKET.x, BUCKET.y + BUCKET.h / 2, 0); bucketWall.renderOrder = 2; root.add(bucketWall);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(BUCKET.r + 0.005, 0.004, 6, 40), outline); rim.rotation.x = Math.PI / 2; rim.position.set(BUCKET.x, BUCKET.y + BUCKET.h, 0); root.add(rim);
  const bucketBase = new THREE.Mesh(new THREE.CylinderGeometry(BUCKET.r - 0.01, BUCKET.r - 0.01, 0.006, 32), std(0xc9d1d9)); bucketBase.position.set(BUCKET.x, BUCKET.y + 0.003, 0); root.add(bucketBase);
  const bucketWaterMat = std(0xf0c3ad, { roughness: 0.4 });
  const bucketWater = new THREE.Mesh(new THREE.CylinderGeometry(BUCKET.r - 0.004, BUCKET.r - 0.012, 1, 32), bucketWaterMat);
  bucketWater.visible = false; root.add(bucketWater);
  const stream = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 1, 8), bucketWaterMat); stream.visible = false; root.add(stream);

  // labels
  const labels = {
    res: textSprite("Reservoir"), valve: textSprite("Valve"), port: textSprite("Feed port"),
    spill: textSprite("Spill line"), bucket: textSprite("Catch bucket"), front: textSprite("Front", { size: 0.032, bg: "rgba(28,35,43,0.85)", color: "#ffffff" }),
  };
  labels.res.position.set(RES.x, RES.y + rs + 0.04, 0);
  labels.valve.position.set(RES.x + 0.16, valveY, 0.02);
  labels.spill.position.set(X1 + 0.1, sy + 0.05, 0.02);
  labels.bucket.position.set(BUCKET.x, BUCKET.y - 0.04, BUCKET.r + 0.02);
  const labelGroup = new THREE.Group(); Object.values(labels).forEach((s) => labelGroup.add(s)); root.add(labelGroup);

  // prediction marker
  const pred = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.014, 0.022, 32), new THREE.MeshBasicMaterial({ color: 0xffc21a, side: THREE.DoubleSide }));
  const dot = new THREE.Mesh(new THREE.CircleGeometry(0.006, 16), new THREE.MeshBasicMaterial({ color: 0x1c232b }));
  dot.position.z = 0.0005; pred.add(ring, dot);
  const predLabel = textSprite("Your prediction", { size: 0.028, bg: "rgba(255,194,26,0.95)" }); predLabel.position.set(0, 0.05, 0); pred.add(predLabel);
  pred.visible = false; root.add(pred);

  // hover marker for prediction aiming
  const hover = new THREE.Mesh(new THREE.RingGeometry(0.012, 0.018, 24), new THREE.MeshBasicMaterial({ color: 0xffc21a, transparent: true, opacity: 0.6, side: THREE.DoubleSide }));
  hover.visible = false; root.add(hover);

  const lo = new Float32Array(N_PROF), hi = new Float32Array(N_PROF), mix = new Float32Array(N_PROF);
  let mode = null;
  const enc = (y) => Math.round(Math.max(0, Math.min(1, (y / D + 0.25) / 1.5)) * 255);

  function setMode(m) {
    mode = m;
    const amb = m === "cold" ? COL.warmPale : COL.coldPale;
    const nw = m === "cold" ? COL.coldNew : COL.warmNew;
    fluidMat.uniforms.uAmb.value.set(...amb); fluidMat.uniforms.uNew.value.set(...nw);
    feedMat.color.copy(hex(nw)); resWater.material.color.copy(hex(nw));
    buildFeed(m);
  }

  /** Push the run state into the scene. tsec is wall time for the shader noise. */
  function update(run, tsec, dt) {
    if (run.mode !== mode) setMode(run.mode);
    sampleProfile(run, N_PROF, lo, hi, mix);
    const empty = run.vIn <= 0 || run.xf <= 0.002;
    for (let i = 0; i < N_PROF; i++) {
      const x = (i + 0.5) / N_PROF * L;
      let a = lo[i], b = hi[i];
      if (empty || x > Math.min(run.xf, L) + 0.004) { a = mode === "cold" ? -0.25 * D : 1.25 * D; b = a; }
      profData[i * 4] = enc(b); profData[i * 4 + 1] = enc(a);
      profData[i * 4 + 2] = Math.round(Math.min(1, mix[i] / 0.04) * 255); profData[i * 4 + 3] = 255;
    }
    profTex.needsUpdate = true;
    fluidMat.uniforms.uTime.value = tsec;

    const flowing = run.open && !run.empty;
    feed.visible = run.t > 0 || flowing;
    if (flowing) { stripe.offset.x -= dt * 2.2; spillStripe.offset.x -= dt * 1.6; }
    // reservoir level falls as water leaves
    const frac = Math.max(0, 1 - run.vIn * 1000 / RESERVOIR_L);
    const lvl = Math.max(0.002, frac * (rs - 0.03));
    resWater.scale.y = lvl; resWater.position.set(RES.x, RES.y + 0.003 + lvl / 2, 0);
    valveHandle.rotation.y = flowing ? 0 : Math.PI / 2;

    // spill and bucket: colour by what is spilling
    const outV = (run.vOutWarm + run.vOutCold) * 1000;
    const spillingCold = mode === "warm" ? !run.arrived : false;
    const pale = spillingCold ? COL.coldPale : COL.warmPale;
    spillMat.color.copy(hex(flowing ? pale : [0.95, 0.96, 0.97]));
    const warmFrac = outV > 0 ? run.vOutWarm * 1000 / outV : 0;
    const bc = [0, 1, 2].map((k) => COL.coldPale[k] * (1 - warmFrac) + COL.warmPale[k] * warmFrac);
    bucketWaterMat.color.copy(hex(bc));
    const bh = Math.min(0.97, outV / BUCKET_L) * BUCKET.h;
    bucketWater.visible = bh > 0.001;
    bucketWater.scale.y = Math.max(bh, 0.001); bucketWater.position.set(BUCKET.x, BUCKET.y + 0.006 + bh / 2, 0);
    const top = BUCKET.y + BUCKET.h + 0.03, sTop = top, sBot = BUCKET.y + 0.006 + bh;
    stream.visible = flowing; stream.scale.y = sTop - sBot; stream.position.set(BUCKET.x, (sTop + sBot) / 2, 0);

    // front label rides above the front
    const xs = Math.min(run.xf, L);
    labels.front.visible = labelGroup.visible && run.xf > 0.02;
    labels.front.position.set(X0 + xs, FLOOR_Y + H + 0.035, W / 2);
  }

  function setPrediction(p) {
    pred.visible = !!p;
    if (p) pred.position.set(X0 + p.x, FLOOR_Y + p.y, W / 2 + 0.006);
  }
  function setHover(p) {
    hover.visible = !!p;
    if (p) hover.position.set(X0 + p.x, FLOOR_Y + p.y, W / 2 + 0.006);
  }
  /** World hit point on the water to tank coordinates (x from feed wall, y from floor), or null. */
  function toTank(worldPoint) {
    const v = root.worldToLocal(worldPoint.clone());
    const x = v.x - X0, y = v.y - FLOOR_Y;
    if (x < 0 || x > L || y < 0 || y > D) return null;
    return { x, y };
  }

  return { root, fluid, labels: labelGroup, setMode, update, setPrediction, setHover, toTank, BUCKET_L };
}
