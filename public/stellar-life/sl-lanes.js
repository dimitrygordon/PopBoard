// Stellar Life Cycle VR: the gallery as LIFE LANES (Leo, round 3; after D17 slide 4 "Three Ways to End").
// Five lanes, 0.2 to 40 Suns, top to bottom, on one shallow curved shelf floating in space: real 3D mini objects (our painted
// star spheres and the journey's shells), warm tan quill arrows between the stages, and text with a soft dark glow. No cards.
// Hover or point at a lane to bring it forward; click, tap or pinch anywhere in it to fly into its first star and play that life.
import { PRESETS } from "./sl-ui.js";
import { filamentShell, filamentMaterial, skinMaterial, snBodyMaterial, SN_ARCS_LIGHT, SN_LINES, SN_GHOST, STAGE_40_COLLAPSE } from "./sl-world.js";
import { MASS_LABEL } from "./sl-data.js";

/** Stage rows. r: drawn radius in lane units (relative within a lane only, like the D17 key); rm: model radius in Suns (texture
 *  choice). teff is the model's: the 0.2 Sun star's hottest point (4,206 K) and the 40 Sun star's biggest point (4,822 K at 1,057 Suns,
 *  a yellow supergiant in tracks.json) take the blackbody tint for that temperature. Stage names: D17's own where it has one, as Tesla checked them. */
export const LANES = Object.freeze([
  { m: "0.2", stages: [{ k: "star", teff: 3229, rm: 0.21, r: 0.13, name: "red dwarf" }, { k: "star", teff: 4206, rm: 0.25, r: 0.14, name: "hotter, orange dwarf" }, { k: "wd", teff: 9000, r: 0.05, name: "helium white dwarf" }, { k: "pred", r: 0.05, name: "predicted" }] },
  { m: "1", stages: [{ k: "star", teff: 5772, rm: 0.89, r: 0.15, name: "main sequence" }, { k: "star", teff: 4300, rm: 30, r: 0.34, name: "red giant" }, { k: "neb", r: 0.28, name: "planetary nebula" }, { k: "wd", teff: 25000, r: 0.05, name: "white dwarf" }] },
  { m: "3", stages: [{ k: "star", teff: 12368, rm: 1.6, r: 0.17, name: "blue-white main sequence" }, { k: "star", teff: 4200, rm: 60, r: 0.36, name: "red giant" }, { k: "neb", r: 0.3, name: "planetary nebula" }, { k: "wd", teff: 30000, r: 0.05, name: "white dwarf" }] },
  { m: "15", stages: [{ k: "star", teff: 31293, rm: 4.8, r: 0.19, name: "blue main sequence" }, { k: "star", teff: 3600, rm: 700, r: 0.4, name: "red supergiant" }, { k: "sn", r: 0.33, name: "supernova" }, { k: "ns", teff: 60000, r: 0.045, name: "neutron star" }] },
  { m: "40", stages: [{ k: "star", teff: 43704, rm: 8, r: 0.22, name: "blue main sequence" }, { k: "star", teff: 4822, rm: 1057, r: 0.43, name: "yellow supergiant" }, { k: STAGE_40_COLLAPSE.art, r: 0.35, name: STAGE_40_COLLAPSE.name }, { k: "bh", r: 0.075, name: "black hole (most likely)" }] },
]);
/** D17 arrow ink: #8A5B3A at about 0.57 alpha on white composites to about #BCA28F; on the dark sky we draw the composite. */
export const LANE_ARROW = Object.freeze({ ink: "#8A5B3A", inkAlpha: 0.57, color: "#BCA28F", flowPeriod: 3.5 });
/** The shelf is drawn on the gallery (no scene yet) and while a picked lane flies in, never under a running life (Dec 2026 fix). */
export const hubShown = (scene, flying) => !scene || !!flying;
export const LANE_NOTE = "Sizes are relative within each lane, not to scale";
export const SHELF = Object.freeze({ arcDeg: 15, tiltDeg: 8, widthFrac: 0.7, dim: 0.4, push: 0.05, phoneStarPx: 44, phoneRowPx: 300, phoneClearPx: 40, namePx: 24, vrNamePx: 56, flySec: 1.25, playAt: 0.8 });
/** Long stage names wrap at the space nearest the middle, so neighbours never touch (display only; the words stay the same). */
export const stageLines = (t) => { if (t.length <= 14) return [t]; const mid = t.length / 2; let best = -1; for (let i = 0; i < t.length; i++) if (t[i] === " " && (best < 0 || Math.abs(i - mid) < Math.abs(best - mid))) best = i; return best < 0 ? [t] : [t.slice(0, best), t.slice(best + 1)]; };
export const laneSub = (m) => { const p = PRESETS.find((x) => x.id === m); return `${MASS_LABEL[m]}, ends as a ${p.fate}`; };

const SN_GLOW = Object.freeze({ mode: 0, s: [0.12, 0.4, 1.0, 1.7], w: [0.32, 0.26, 0.16, 0.07], fade: 0.7, ext: 3.4 });   // the D17 burst's soft warm disc, sized to the burst
const BH_GLOW = Object.freeze({ mode: 0, s: [0.05, 0.14, 0.35, 0.7], w: [0.3, 0.12, 0.04, 0], fade: 0.6, ext: 1.8 });
/** Skin with the limb off: mean opacity 0.32 instead of 0.32 + 0.6 * 0.143 (the area mean of the round 6 limb glow under the soft edge), so the ghost skin is raised by this much. */
const SKIN_FLAT = (0.32 + 0.6 * 0.143) / 0.32;
const SLOT_DX = 1.42;   // desktop and headset: stage slot spacing in lane units (the label column is measured)
const ARROW_VERT = `attribute float aT; attribute vec3 aDir; uniform float uBoilT; uniform float uBoil; varying float vT; varying float vSide;
float h1(float n) { return fract(sin(n) * 43758.5453); }
void main() { vT = aT; float f = floor(uBoilT * 8.0) * uBoil; float j = h1(f * 1.7 + floor(aT * 9.0) * 3.1) - 0.5, j2 = h1(f * 2.3 + floor(aT * 5.0) * 7.7) - 0.5;
  vec3 p = position + aDir * j * 0.004 * uBoil + vec3(0.0, j2 * 0.006 * uBoil, 0.0); vSide = aDir.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`;
const ARROW_FRAG = `uniform vec3 uCol; uniform float uAlpha; uniform float uFlow; varying float vT; varying float vSide;
void main() { float x = fract(uFlow) * 2.8 - 0.2; float b = exp(-pow((vT - x) * 6.0, 2.0)); vec3 c = uCol * (0.86 + 0.18 * vSide) + vec3(1.0, 0.93, 0.8) * 0.5 * b; gl_FragColor = vec4(c, uAlpha * 0.92); }`;

/** A thin tapered quill tube along +x from 0 to 1 (scaled to length), ending in a tapered head. */
function arrowGeometry(T, seed) {
  const N = 28, S = 6, pos = [], at = [], dir = [], idx = [];
  const rad = (t) => t < 0.84 ? 0.011 * (1 - 0.25 * t) : 0.032 * (1 - (t - 0.84) / 0.16);
  const ts = []; for (let i = 0; i <= N; i++) ts.push(i / N * 0.84); ts.push(0.84); for (let i = 1; i <= 6; i++) ts.push(0.84 + i / 6 * 0.16);
  ts.forEach((t, i) => { const r = i === N ? 0.0095 : rad(t + (i === N + 1 ? 0 : 0)); const wob = 0.006 * Math.sin(t * 9 + seed);
    for (let s = 0; s < S; s++) { const a = s / S * Math.PI * 2, cy = Math.cos(a), cz = Math.sin(a); pos.push(t, wob + cy * r, cz * r); dir.push(0, cy, cz); at.push(t); } });
  for (let i = 0; i < ts.length - 1; i++) for (let s = 0; s < S; s++) { const a = i * S + s, b = i * S + (s + 1) % S, c = a + S, d = b + S; idx.push(a, c, b, b, c, d); }
  const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); g.setAttribute("aT", new T.Float32BufferAttribute(at, 1)); g.setAttribute("aDir", new T.Float32BufferAttribute(dir, 3)); g.setIndex(idx); return g;
}

/** Text on the starfield: white with a soft dark glow, no plate. lines: [[text, px, weight, colour], ...] at a 1024 x 256 canvas. */
function textSprite(T, lines, align = "left") {
  const c = document.createElement("canvas"); c.width = 1024; c.height = 256; const g = c.getContext("2d"); const font = (px, wt) => `${wt} ${px}px Inter, -apple-system, system-ui, sans-serif`;
  const hs = lines.map(([, px]) => px * 1.2), total = hs.reduce((a, b) => a + b, 0); let y = (256 - total) / 2, wMax = 0;
  g.textAlign = align; g.textBaseline = "middle"; const x = align === "left" ? 24 : 512;
  lines.forEach(([t, px, wt, col], i) => { g.font = font(px, wt); wMax = Math.max(wMax, g.measureText(t).width); const yc = y + hs[i] / 2; y += hs[i];
    g.shadowColor = "rgba(3,5,18,0.92)"; g.shadowBlur = 22; g.fillStyle = col; g.fillText(t, x, yc, 980); g.shadowBlur = 8; g.fillText(t, x, yc, 980); g.shadowBlur = 0; g.fillText(t, x, yc, 980); });
  const tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace; tex.minFilter = T.LinearFilter; tex.generateMipmaps = false;
  const sp = new T.Sprite(new T.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false })); sp.renderOrder = 42;
  const x0 = align === "left" ? 24 / 1024 : (512 - wMax / 2) / 1024, x1 = align === "left" ? (24 + wMax) / 1024 : (512 + wMax / 2) / 1024;
  sp.center.set(align === "left" ? x0 : 0.5, 0.5); sp.userData = { label: true, lanes: true, text: lines.map((l) => l[0]).join("|"), x0, x1, ph: total / 256, em: lines[0][1] / 256 }; return sp;
}

/** Phone (Leo round 4): one name line, the name in bold and the rest smaller after it, glow and no plate. */
function lineSprite(T, name, sub) {
  const c = document.createElement("canvas"); c.width = 2048; c.height = 128; const g = c.getContext("2d"); g.textBaseline = "middle";
  const draw = (t, x, px, wt, col) => { g.font = `${wt} ${px}px Inter, -apple-system, system-ui, sans-serif`; g.fillStyle = col; g.shadowColor = "rgba(3,5,18,0.92)"; g.shadowBlur = 18; g.fillText(t, x, 66); g.shadowBlur = 6; g.fillText(t, x, 66); g.shadowBlur = 0; g.fillText(t, x, 66); return g.measureText(t).width; };
  const w1 = draw(name, 24, 76, 650, "#FFFFFF"), w2 = draw(sub, 24 + w1 + 30, 54, 500, "#C9CEEA");
  const tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace; tex.minFilter = T.LinearFilter; tex.generateMipmaps = false;
  const sp = new T.Sprite(new T.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false })); sp.renderOrder = 42;
  const x0 = 24 / 2048, x1 = Math.min(1, (24 + w1 + 30 + w2) / 2048); sp.center.set(x0, 0.5);
  sp.userData = { label: true, lanes: true, text: name + "|" + sub, x0, x1, ph: 0.8, aspect: 16, canvasH: 128 }; return sp;
}

export class Lanes {
  constructor(T, life, uni) {
    this.T = T; this.life = life; this.uni = uni; this.root = new T.Group(); this.root.name = "life_lanes";
    this.hover = -1; this.focus = -1; this.fly = null; this.flowT = 0; this.mode = "desk"; this.onPlay = null;
    this.arrowMat = new T.ShaderMaterial({ vertexShader: ARROW_VERT, fragmentShader: ARROW_FRAG, transparent: true, depthWrite: false, uniforms: { uCol: { value: new T.Color(LANE_ARROW.color) }, uAlpha: { value: 1 }, uFlow: { value: 0 }, uBoilT: uni.uBoilT, uBoil: uni.uBoil } });
    this.lanes = LANES.map((L, i) => { const g = new T.Group(); g.name = "lane_" + L.m; this.root.add(g);
      const p = PRESETS.find((x) => x.id === L.m);
      const label = textSprite(T, [[p.name, 76, 650, "#FFFFFF"], [laneSub(L.m), 50, 500, "#C9CEEA"]]); g.add(label);
      const sub = laneSub(L.m), cut = sub.indexOf(" ends as a ") + 1;
      const labelX = textSprite(T, [[p.name, 76, 650, "#FFFFFF"], [sub.slice(0, cut + 9).trim(), 54, 500, "#C9CEEA"], [sub.slice(cut + 9).trim(), 54, 500, "#C9CEEA"]]); labelX.visible = false; g.add(labelX);   // headset: the smaller line wraps in two
      const labelP = lineSprite(T, p.name, sub); labelP.visible = false; g.add(labelP);   // phone: one name line above the row
      const items = L.stages.map((s, j) => { const o = this.mini(s); o.g.name = "stage_" + L.m + "_" + j; g.add(o.g); const nm = textSprite(T, stageLines(s.name).map((t) => [t, 64, 600, "#E6E9F8"]), "center"); g.add(nm); return { s, o, nm, j }; });
      const arrows = items.slice(1).filter((it) => it.s.k !== "pred").map((it, j) => { const m = new T.Mesh(arrowGeometry(T, i * 4 + j), this.arrowMat.clone()); m.material.uniforms = { ...this.arrowMat.uniforms, uAlpha: { value: 1 } }; m.renderOrder = 8; m.frustumCulled = false; m.name = "lane_arrow"; g.add(m); return m; });
      return { L, g, label: label, labelD: label, labelX, labelP, items, arrows, i, a: 1, k: 1 }; });
    this.note = textSprite(T, [[LANE_NOTE, 46, 500, "#C3C9E6"]], "center"); this.root.add(this.note);
  }
  /** One stage object, unit radius (the lane scales it). Painted stand-ins until Angelo's sculpts for these stages arrive. */
  mini(s) {
    const T = this.T, life = this.life; const g = new T.Group(); const o = { g, s, mats: [], tiles: [], blooms: [] };
    const tile = (teff, rm, k = 1) => { const t = life.tileStar(teff, rm); t.mesh.material.transparent = true; t.g.scale.setScalar(k); g.add(t.g); o.tiles.push(t); return t; };
    if (s.k === "star") tile(s.teff, s.rm);
    else if (s.k === "wd" || s.k === "ns") tile(s.teff, 0.012);
    else if (s.k === "neb") {
      const inner = new T.Mesh(new T.SphereGeometry(0.62, 48, 32), life.shellMat("#4FD8C0", "#7FE8D2", { seed: 1.7, rim: 1.8 })); inner.scale.set(1, 0.86, 1);
      const outer = new T.Mesh(new T.SphereGeometry(1, 48, 32), life.shellMat("#FF5A6A", "#FF7A8E", { seed: 4.2, rim: 2.6 })); outer.scale.set(1.12, 0.86, 1);
      inner.renderOrder = 13; outer.renderOrder = 14; g.add(inner, outer); o.mats.push(inner.material, outer.material); tile(30000, 0.012, 0.13);
    } else if (s.k === "sn") {   // Leo round 5/6: short tapered H-alpha and [O III] arcs over a soft skin that is brightest near the limb (no outline), darker inside; no rays or spikes
      const skin = new T.Mesh(new T.SphereGeometry(1, 40, 28), skinMaterial(T, SN_LINES.halpha, "#2E2A4A")); skin.renderOrder = 12;
      const fil = new T.Mesh(filamentShell(T, { seed: 17 + (s.seed || 0), n: SN_ARCS_LIGHT.n, share: 0.5, lines: SN_ARCS_LIGHT }), filamentMaterial(T, SN_ARCS_LIGHT.w, SN_ARCS_LIGHT.op)); fil.renderOrder = 14;   // Leo round 6: short curled arcs, lobes upper left and right (the tile faces the viewer); round 8: lighter, thinner, fainter, fewer (this icon only)
      fil.frustumCulled = false;
      const body = new T.Mesh(new T.SphereGeometry(0.99, 40, 28), snBodyMaterial(T, 1, true)); body.renderOrder = 13;   // Leo round 7: the brightest thing in its lane, a white-hot core in a glowing pink-magenta shell
      g.add(skin, body, fil); o.mats.push(skin.material, fil.material); o.body = body.material;
      const b = life.bloomMesh(); g.add(b); o.blooms.push({ b, glow: SN_GLOW, col: [1, 0.55, 0.62], core: 0.9, k: 0.35 });
    } else if (s.k === "quiet") {   // Tesla ruling (b), 40 Suns: the star fades and shrinks to the dark disk while a faint ghost shell expands round it (loops; Calm lines holds it)
      const t = tile(4822, 1057, 0.8);
      const disk = new T.Mesh(new T.SphereGeometry(0.22, 32, 20), new T.MeshBasicMaterial({ color: 0x030308, transparent: true, opacity: 0 })); disk.renderOrder = 15;
      const ghost = new T.Group(); const skin = new T.Mesh(new T.SphereGeometry(1, 40, 28), skinMaterial(T, SN_LINES.halpha, "#1A1030", 0)); skin.renderOrder = 12;
      const fil = new T.Mesh(filamentShell(T, { seed: 29, n: 100 }), filamentMaterial(T, 0.016)); fil.renderOrder = 14; fil.frustumCulled = false;
      ghost.add(skin, fil); g.add(ghost, disk); o.mats.push(skin.material, fil.material);
      skin.material.userData.k = SN_GHOST * SKIN_FLAT; fil.material.userData.k = SN_GHOST;   // the same share of the 15 Sun supernova's opacity, and no bright limb
      o.ghost = { skin: skin.material, fil: fil.material };
      o.anim = (p) => { const sm = (a, b, x) => { const v = Math.min(1, Math.max(0, (x - a) / (b - a))); return v * v * (3 - 2 * v); };
        t.g.scale.setScalar(0.8 * (1 - 0.8 * sm(0.05, 0.8, p))); o.tileDim = 1 - 0.85 * sm(0.1, 0.8, p); disk.material.opacity = sm(0.55, 0.85, p) * (o.a || 1);
        ghost.scale.setScalar(0.45 + 0.55 * sm(0, 0.9, p)); o.ghostK = sm(0, 0.15, p) * (1 - sm(0.9, 1, p)); };
    } else if (s.k === "bh") {
      const sh = new T.Mesh(new T.SphereGeometry(1, 40, 28), new T.MeshBasicMaterial({ color: 0x030308, transparent: true })); sh.renderOrder = 12; g.add(sh); o.basic = [sh.material];
      const b = life.bloomMesh(); b.renderOrder = 13; g.add(b); o.blooms.push({ b, glow: BH_GLOW, col: [1.0, 0.86, 0.68] });
    } else if (s.k === "pred") {   // the 0.2 Sun lane ends in a dashed line that fades: no red dwarf has died yet
      const n = 24, pts = [], col = []; for (let i = 0; i <= n; i++) { pts.push(new T.Vector3(i / n * 17, 0, 0)); const f = 0.75 * (1 - i / n); col.push(f, f, f * 1.05); }
      const geo = new T.BufferGeometry().setFromPoints(pts); geo.setAttribute("color", new T.Float32BufferAttribute(col, 3));
      const line = new T.Line(geo, new T.LineDashedMaterial({ vertexColors: true, dashSize: 0.9, gapSize: 0.7, transparent: true, blending: T.AdditiveBlending, depthWrite: false })); line.computeLineDistances(); g.add(line); o.basic = [line.material];
    }
    return o;
  }
  /** Widest lane label in px when its name line is drawn at namePx. */
  labelPx(namePx, wrapped = false) { return Math.max(...this.lanes.map((ln) => { const d = (wrapped ? ln.labelX : ln.labelD).userData; return (d.x1 - d.x0) * 4 * namePx * 256 / 76; })); }
  /** Lane positions for this frame. mode: "desk" | "phone" | "xr"; v: { labW (label column, lane units), sy (lane spacing), rK (radius
   *  scale), left (phone: the lanes' left edge) }. Desktop and headset: centred, on a 15 degree arc; phone: flat, left aligned. */
  place(mode, v) {
    if (mode === "phone") return this.placePhone(v);
    const T = this.T; this.mode = mode; const ph = mode === "phone"; const dx = ph ? 0.86 : mode === "xr" ? 1.6 : SLOT_DX, gap = 0.34; this.dx = dx;
    const total = v.labW + gap + 3 * dx + 0.62, x0 = ph ? v.left : -total / 2 + (v.shift || 0); this.total = total;
    const arc = ph ? 0 : SHELF.arcDeg * Math.PI / 180, Rc = arc ? total / arc : 0, xc = ph ? 0 : v.shift || 0;
    const curve = (x) => (Rc ? new T.Vector3(xc + Rc * Math.sin((x - xc) / Rc), 0, Rc * (1 - Math.cos((x - xc) / Rc))) : new T.Vector3(x, 0, 0));
    const sy = v.sy; this.sy = sy;
    for (const ln of this.lanes) {
      const rs = ln.L.stages[0].r, kR = (r) => ph ? Math.min(0.19, 0.16 * Math.pow(r / rs, 0.55)) : r * v.rK;   // phone: 44 px starting stars, giants only a little bigger so the lanes stay apart
      const slot0 = x0 + v.labW + gap + kR(rs); const xs = ln.items.map((it) => slot0 + it.j * dx);
      const wrap = mode === "xr"; ln.label = wrap ? ln.labelX : ln.labelD; ln.labelD.visible = !wrap; ln.labelX.visible = wrap; ln.labelP.visible = false;
      ln.g.position.set(0, (2 - ln.i) * sy, 0); ln.label.position.copy(curve(x0));
      ln.items.forEach((it, j) => { const r = it.s.k === "pred" ? 0.05 : kR(it.s.r); it.r = r; if (it.s.k === "pred") xs[j] = xs[j - 1] + ln.items[j - 1].r + 0.08;
        it.o.g.position.copy(curve(xs[j])); it.o.g.scale.setScalar(r); it.nmY = -(Math.max(r, 0.12) + 0.05); it.nmX = it.s.k === "pred" ? (ph ? 0.3 : mode === "xr" ? 0.92 : 0.58) : 0; });
      let ai = 0; ln.items.forEach((it, j) => { if (j === 0 || it.s.k === "pred") return; const pr = ln.items[j - 1]; const a = curve(xs[j - 1] + pr.r + 0.08), b = curve(xs[j] - it.r - 0.1);
        const m = ln.arrows[ai++]; const d = b.clone().sub(a); m.position.copy(a); m.scale.set(d.length(), 1, 1); m.quaternion.setFromUnitVectors(new T.Vector3(1, 0, 0), d.normalize()); });
      ln.x0 = x0; ln.x1 = Math.max(xs[3] + ln.items[3].r, xs[2] + ln.items[2].r) + (ln.items[3].s.k === "pred" ? 0.85 : 0.1); ln.contentW = ln.x1 - ln.x0; }
    this.note.position.copy(curve(0)).setY(ph ? 2 * sy + 0.5 * sy : -2 * sy - (mode === "xr" ? 1.3 : 1.16)); if (ph) this.note.position.x = 0;   // phone: above the lanes, clear of the sheet
  }
  /** Phone (Leo round 4): each lane is a name line, then a 300 px row of the four stages, no sideways scroll.
   *  v: { sy (lane pitch), rowW (300 px), left (name line start), nameH (name line height), namesH (stage names under the open lane), rs (starting star radius), rowR (largest radius), dt }, lane units. */
  placePhone(v) {
    const T = this.T; this.mode = "phone"; const sy = v.sy; this.sy = sy; const slot = v.rowW / 4, rowL = -v.rowW / 2, rowY = sy / 2 - v.nameH - v.rowR - 0.03;
    for (const ln of this.lanes) {
      ln.label = ln.labelP; ln.labelP.visible = true; ln.labelD.visible = false; ln.labelX.visible = false;
      const open = this.focus >= 0 && ln.i > this.focus ? v.namesH : 0; ln.dy = (ln.dy || 0) + (open - (ln.dy || 0)) * Math.min(1, (v.dt || 1) * 10);   // the tapped lane opens: the lanes under it slide down to make room for its stage names
      ln.g.position.set(0, (2 - ln.i) * sy - ln.dy, 0); ln.label.position.set(v.left, sy / 2 - v.nameH / 2, 0);
      const rs0 = ln.L.stages[0].r, kR = (r) => Math.min(v.rowR, v.rs * Math.pow(r / rs0, 0.55)); const xs = ln.items.map((it) => rowL + (it.j + 0.5) * slot);
      ln.items.forEach((it, j) => { const pred = it.s.k === "pred"; const r = pred ? slot * 0.95 / 17 : kR(it.s.r); it.r = r; if (pred) xs[j] = xs[j - 1] + ln.items[j - 1].r + 0.06;
        it.o.g.position.set(xs[j], rowY, 0); it.o.g.scale.setScalar(r); it.nmY = rowY - (Math.max(r, 0.08) + 0.03); it.nmX = pred ? xs[j - 1] + 1.25 * slot - xs[j] : 0; });   // "predicted" sits at the row's right end, clear of the white dwarf's name
      let ai = 0; ln.items.forEach((it, j) => { if (j === 0 || it.s.k === "pred") return; const pr = ln.items[j - 1]; const a = new T.Vector3(xs[j - 1] + pr.r + 0.05, rowY, 0), b = new T.Vector3(xs[j] - it.r - 0.07, rowY, 0);
        const m = ln.arrows[ai++]; const d = b.clone().sub(a); m.position.copy(a); m.scale.set(Math.max(0.05, d.length()), 1, 1); m.quaternion.setFromUnitVectors(new T.Vector3(1, 0, 0), d.normalize()); });
      ln.x0 = Math.min(v.left, rowL); ln.x1 = rowL + v.rowW; ln.contentW = ln.x1 - ln.x0; }
    this.note.position.set(0, 2.5 * sy + 0.12, 0);
  }
  /** Screen box (px) of the shelf: label left edges, the right end of each lane, the top label and the note. */
  bounds(project) { let L = 1e9, R = -1e9, Tp = 1e9, B = -1e9; const T = this.T, v = new T.Vector3();
    for (const ln of this.lanes) { ln.label.getWorldPosition(v); const a = project(v); L = Math.min(L, a.x); const hh = ln.label.scale.y * this.root.scale.x * ln.label.userData.ph * 0.5;
      const last = ln.items[3]; last.o.g.getWorldPosition(v); const b = project(v); const rx = (last.s.k === "pred" ? 0.85 : last.r) * this.root.scale.x * ln.k; const nmHalf = (last.nm.userData.x1 - last.nm.userData.x0) * last.nm.scale.x * this.root.scale.x * 0.5 * b.ppw; R = Math.max(R, b.x + Math.max(rx * b.ppw, nmHalf + (last.nmX || 0) * this.root.scale.x * b.ppw)); Tp = Math.min(Tp, a.y - hh * a.ppw); }
    this.note.getWorldPosition(v); const n = project(v); B = n.y + this.note.scale.y * this.root.scale.x * 0.12 * n.ppw; return { L, R, T: Tp, B }; }
  /** Lane under a world ray (origin, dir), or -1. */
  pick(origin, dir) {
    const T = this.T; this.root.updateMatrixWorld(); const inv = new T.Matrix4().copy(this.root.matrixWorld).invert(); const o = origin.clone().applyMatrix4(inv), e = origin.clone().add(dir).applyMatrix4(inv), d = e.sub(o);
    if (Math.abs(d.z) < 1e-9) return -1; const t = -o.z / d.z; if (t < 0) return -1; const p = o.addScaledVector(d, t);
    for (const ln of this.lanes) { const yc = ln.g.position.y, xo = ln.g.position.x; if (Math.abs(p.y - yc) <= this.sy * 0.5 && p.x >= ln.x0 + xo - 0.1 && p.x <= ln.x1 + xo + 0.1) return ln.i; }
    return -1;
  }
  play(i) { if (this.fly || i < 0) return; this.fly = { i, t: 0, fired: false }; }
  get flying() { return !!this.fly; }
  /** ctx: { quat (shelf facing), S (world units per lane unit before root scale), camW, vpH, tanH, time, dt, calm, xr, phone, heroPx } */
  update(ctx) {
    const T = this.T; const tilt = new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), -SHELF.tiltDeg * Math.PI / 180);
    this.root.quaternion.copy(ctx.quat).multiply(tilt); let S = ctx.S; this.root.position.set(0, 0, 0);
    if (!ctx.calm) this.flowT += ctx.dt; this.arrowMat.uniforms.uFlow.value = this.flowT / LANE_ARROW.flowPeriod;
    let fe = 0, fadeAll = 1; const F = this.fly;
    if (F) { F.t += ctx.dtReal; const e = Math.min(1, F.t / SHELF.playAt); fe = e * e * (3 - 2 * e);
      const ln = this.lanes[F.i], it = ln.items[0]; const sL = it.o.g.position.clone().add(ln.g.position);   // the first star, in shelf units
      const kf = Math.max(1, ctx.heroPx / Math.max(1, it.r * ctx.ppl)); const k = Math.pow(kf, fe); const S1 = S * k;
      this.root.scale.setScalar(S1); this.root.position.copy(sL.applyQuaternion(this.root.quaternion).multiplyScalar(S * (1 - fe) - S1));
      if (F.t >= SHELF.playAt && !F.fired) { F.fired = true; if (this.onPlay) this.onPlay(ln.L.m); }
      fadeAll = 1 - Math.max(0, Math.min(1, (F.t - SHELF.playAt) / (SHELF.flySec - SHELF.playAt)));
      if (F.t >= SHELF.flySec) { this.fly = null; fe = 0; fadeAll = 1; this.root.scale.setScalar(S); this.root.position.set(0, 0, 0); }
    } else this.root.scale.setScalar(S);
    const hv = this.fly ? this.fly.i : this.hover >= 0 ? this.hover : this.focus;
    const sNow = this.root.scale.x, pplNow = ctx.ppl * sNow / S;   // px per lane unit at the shelf, this frame
    const labPx = (px) => px * 256 / 76 / pplNow;   // sprite height (lane units) that draws the main line at px
    for (const ln of this.lanes) { const on = hv < 0 || hv === ln.i; const aim = this.fly ? 1 : on ? 1 : SHELF.dim; ln.a += (aim - ln.a) * Math.min(1, ctx.dtReal * 8 || 1);
      const push = !this.fly && hv === ln.i && !ctx.phone ? 1 : 0; ln.k += ((1 + SHELF.push * push) - ln.k) * Math.min(1, ctx.dtReal * 8 || 1);
      ln.g.scale.setScalar(ln.k); ln.g.position.z = (ln.k - 1) * 6;
      // dim: brightness (40 percent for the other lanes while one is hovered); fade: alpha (the fly-in clears everything but its star)
      const dim = ln.a, flown = this.fly && ln.i === hv, fadeLane = fadeAll * (this.fly && !flown ? 1 - fe : 1), fadeText = fadeLane * (this.fly ? 1 - fe : 1);
      const xk = ctx.xrK || 1, name = ctx.xr ? SHELF.vrNamePx * xk : ctx.phone ? 15 : SHELF.namePx, stagePx = ctx.xr ? 26 * xk : ctx.phone ? 11 : 13;   // headset text keeps its size relative to the shelf
      const ud = ln.label.userData, lh = labPx(name) * (ud.canvasH || 256) / 256; ln.label.scale.set(lh * (ud.aspect || 4), lh, 1); ln.label.material.opacity = fadeText * (0.35 + 0.65 * dim); ln.label.visible = fadeText > 0.01;
      const showNames = ctx.xr || hv === ln.i;   // desktop: hover or focus; phone: the first tap; headset: always
      ln.items.forEach((it, j) => { const first = j === 0; const fa = flown && !first ? fadeLane * (1 - fe) : fadeLane;
        const sh = labPx(stagePx * 76 / 64); it.nm.scale.set(sh * 4, sh, 1); it.nm.position.set(it.o.g.position.x + it.nmX, it.nmY - sh * 0.5 * it.nm.userData.ph, it.o.g.position.z); it.nm.visible = showNames && fadeText > 0.05; it.nm.material.opacity = fadeText * dim;
        this.drawMini(it, ctx, fa, dim, first); });
      ln.arrows.forEach((m) => { m.material.uniforms.uAlpha.value = fadeText * dim; m.visible = m.material.uniforms.uAlpha.value > 0.01; }); }
    const nh = labPx(ctx.xr ? 30 * (ctx.xrK || 1) : ctx.phone ? 12 : 15) * 76 / 46; this.note.scale.set(nh * 4, nh, 1); this.note.material.opacity = 0.9 * fadeAll * (1 - fe);
  }
  drawMini(it, ctx, a, dim, first) {
    const T = this.T, o = it.o; o.g.visible = a > 0.01; if (!o.g.visible) return;
    const wp = new T.Vector3(); const dist = (obj) => Math.max(1e-6, obj.getWorldPosition(wp).distanceTo(ctx.camW));
    const ppw = (obj) => ctx.vpH / (2 * dist(obj) * ctx.tanH);
    if (o.anim) { o.a = a; o.anim(ctx.calm ? 0.6 : (ctx.time * 0.22) % 1); }
    for (const t of o.tiles) { const ws = t.g.getWorldScale(new T.Vector3()).x; const pxR = ws * ppw(t.g); t.update(ws, pxR, first ? (ctx.calm ? 0 : ctx.time * 4) : 0, a, dim * (o.tileDim ?? 1)); }
    for (const m of o.mats) m.uniforms.uAlpha.value = a * dim * (m.userData.k ?? 1) * (o.ghost && (m === o.ghost.skin || m === o.ghost.fil) ? o.ghostK : 1);
    if (o.basic) for (const m of o.basic) m.opacity = a * (o.s.k === "bh" ? 1 : dim);
    for (const bl of o.blooms) { const ws = o.g.getWorldScale(new T.Vector3()).x; const ctr = o.g.getWorldPosition(new T.Vector3()); const k = bl.core || 1; this.life.setBloom(bl.b, bl.glow, bl.col, a * dim * (bl.k || 1), ctr, ws * k, ws * k * ppw(o.g), k); }   // the glow starts at the solid core (inside it the shell only darkens)
  }
}
