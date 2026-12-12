// Plate Tectonics VR: the Living Museum Geology Diorama in three.js (vendored r170). Builds the room, the slate pedestal,
// the sliced specimen and its furniture from the pure descriptors in pv-geom.js. Owns every GPU object it makes and
// disposes old geometry on each rebuild; dispose() frees everything.
import { BLOCK, COLORS, SEA_FLOOR_Y, CONT_TOP, MANTLE_TOP_Y, depthColor, rulerTicks, mountainField, LEGEND_TITLE, DEPTH_STOPS, DEPTH_CLASSES, RIBBON_SPEED, FOCI_CAP, MEGATHRUST_TEXT, VR_SCALE_TEXT, LITHO_LABEL, ASTHENO_LABEL } from "./pv-geom.js";
import { RIDGE_CAPTION, PIECES, FOSSILS, PREDICT } from "../pt-model.js";
import { wrapLines } from "./pv-panel-layout.js";
import { PREDICT_SHORT } from "./pv-panel-layout.js";
import { unitsToMeters, LEVER, PUZZLE } from "./pv-input.js";

export const ROOM = {
  pedestal: { x: 0, z: -0.85 }, plinthY: 0.8, specBase: 1.0,
  get seaY() { return this.specBase - BLOCK.bottom; },          // sea level 0.38 m above the specimen base (700 km fits)
  puzzle: { x: -1.45, z: -0.5, y: 0.8 },
  board: { x: 0, y: 2.22, z: -1.8, w: 1.3 },
  console: { x: 1.0, y: 1.28, z: -0.2, w: 0.55 }
};
const FONT = (px, w = 700) => w + " " + px + "px system-ui, -apple-system, Segoe UI, Roboto, sans-serif";

export function createDiorama(THREE, { fociCap = FOCI_CAP } = {}) {
  const owned = new Set();     // geometries, materials and textures this module created
  const own = (x) => { owned.add(x); return x; };
  const matCache = new Map();
  const lambert = (hex, extra = {}) => { const k = hex + JSON.stringify(extra); if (!matCache.has(k)) matCache.set(k, own(new THREE.MeshLambertMaterial({ color: hex, flatShading: true, ...extra }))); return matCache.get(k); };
  const root = new THREE.Group(); root.name = "plate-diorama";

  // ---------- room and light ----------
  root.add(new THREE.HemisphereLight(0xcfd8e6, 0x6a5e56, 0.6));   // warm ground bounce: undersides (slab base near the trench) never go black
  const sun = new THREE.DirectionalLight(0xfff1d6, 2.0); sun.position.set(0.6, 3, 1.6); root.add(sun);
  const pool = (() => { const c = document.createElement("canvas"); c.width = c.height = 256; const g = c.getContext("2d"); const gr = g.createRadialGradient(128, 128, 10, 128, 128, 128); gr.addColorStop(0, "rgba(255,241,214,0.55)"); gr.addColorStop(1, "rgba(255,241,214,0)"); g.fillStyle = gr; g.fillRect(0, 0, 256, 256); const t = own(new THREE.CanvasTexture(c)); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  const floor = new THREE.Mesh(own(new THREE.CircleGeometry(4, 48)), own(new THREE.MeshLambertMaterial({ color: 0x15181c })));
  floor.rotation.x = -Math.PI / 2; root.add(floor);
  const glow = new THREE.Mesh(own(new THREE.PlaneGeometry(3.2, 3.2)), own(new THREE.MeshBasicMaterial({ map: pool, transparent: true, depthWrite: false })));
  glow.rotation.x = -Math.PI / 2; glow.position.set(0, 0.002, ROOM.pedestal.z); root.add(glow);

  // ---------- slate pedestal (one merged mesh with vertex colors) ----------
  const furniture = new THREE.Group(); furniture.position.set(ROOM.pedestal.x, 0, ROOM.pedestal.z); root.add(furniture);
  function boxPart(w, h, d, x, y, z, hex) {
    const g = new THREE.BoxGeometry(w, h, d).toNonIndexed(); g.translate(x, y, z);
    const c = new THREE.Color(hex), n = g.attributes.position.count, col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const f = 0.94 + 0.06 * ((i * 7919) % 13) / 13; col[i * 3] = c.r * f; col[i * 3 + 1] = c.g * f; col[i * 3 + 2] = c.b * f; }
    g.setAttribute("color", new THREE.BufferAttribute(col, 3)); return g;
  }
  function merged(parts) {
    let count = 0; for (const p of parts) count += p.attributes.position.count;
    const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), col = new Float32Array(count * 3); let o = 0;
    for (const p of parts) { pos.set(p.attributes.position.array, o * 3); nor.set(p.attributes.normal.array, o * 3); col.set(p.attributes.color.array, o * 3); o += p.attributes.position.count; p.dispose(); }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.BufferAttribute(nor, 3)); g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    return own(g);
  }
  const vcol = own(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
  const pY = ROOM.plinthY, sb = ROOM.specBase, bw = BLOCK.w, bd = BLOCK.d;
  const pedestalParts = [
    boxPart(0.5, pY - 0.05, 0.5, 0, (pY - 0.05) / 2, 0, "#2b3139"),
    boxPart(1.6, 0.05, 0.9, 0, pY - 0.025, 0, "#2b3139"),
    boxPart(1.62, 0.012, 0.012, 0, pY - 0.006, 0.451, "#b9954a"),
    boxPart(LEVER.len + 0.08, 0.012, 0.06, 0, pY + 0.006, 0.38, "#3a4048")          // lever rail bed
  ];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) pedestalParts.push(boxPart(0.014, sb - pY, 0.014, sx * (bw / 2 - 0.02), pY + (sb - pY) / 2, sz * (bd / 2 - 0.02), "#b9954a"));
  // puzzle plinth
  const pz = ROOM.puzzle;
  pedestalParts.push(boxPart(0.36, pz.y - 0.05, 0.36, pz.x - ROOM.pedestal.x, (pz.y - 0.05) / 2, pz.z - ROOM.pedestal.z, "#2b3139"), boxPart(0.84, 0.05, 0.84, pz.x - ROOM.pedestal.x, pz.y - 0.025, pz.z - ROOM.pedestal.z, "#2b3139"));
  const pedestal = new THREE.Mesh(merged(pedestalParts), vcol); pedestal.name = "pedestal"; furniture.add(pedestal);

  // ---------- specimen: sea level at the group origin ----------
  const specimen = new THREE.Group(); specimen.name = "specimen";
  specimen.position.set(ROOM.pedestal.x, ROOM.seaY, ROOM.pedestal.z); root.add(specimen);
  const inspect = new THREE.Group(); specimen.add(inspect);             // view-only rotation and tilt (P8)
  const fixedG = new THREE.Group(), rightG = new THREE.Group(), slabG = new THREE.Group(), featG = new THREE.Group();
  inspect.add(fixedG, rightG, slabG, featG);
  // mantle block: solid-looking rock (Tesla override 5: not a smoky liquid), translucent only so the slab and foci read
  const mantleH = MANTLE_TOP_Y - BLOCK.bottom;
  const mantle = new THREE.Mesh(own(new THREE.BoxGeometry(bw - 0.001, mantleH, bd - 0.001)), own(new THREE.MeshLambertMaterial({ color: COLORS.asthenosphere, transparent: true, opacity: 0.9, depthWrite: false })));
  mantle.position.y = BLOCK.bottom + mantleH / 2; mantle.renderOrder = 1; mantle.name = "mantle"; inspect.add(mantle);
  // glass case edges (brass frame) and back and side panes
  const frame = new THREE.LineSegments(own(new THREE.EdgesGeometry(own(new THREE.BoxGeometry(bw + 0.004, -BLOCK.bottom + 0.06, bd + 0.004)))), own(new THREE.LineBasicMaterial({ color: 0xb9954a })));
  frame.position.y = (BLOCK.bottom + 0.06) / 2; inspect.add(frame);
  const glass = new THREE.Mesh(own(new THREE.BoxGeometry(bw + 0.004, -BLOCK.bottom + 0.06, bd + 0.004)), own(new THREE.MeshBasicMaterial({ color: 0xdfe8ef, transparent: true, opacity: 0.06, depthWrite: false, side: THREE.BackSide })));
  glass.position.y = frame.position.y; glass.renderOrder = 6; inspect.add(glass);
  // right plate handle bar (grab target for P1)
  const handle = new THREE.Mesh(own(new THREE.CylinderGeometry(0.012, 0.012, bd * 0.8, 10)), lambert("#b9954a"));
  handle.rotation.x = Math.PI / 2; handle.position.set(bw / 2 + 0.035, 0.01, 0); handle.name = "rightHandle"; rightG.add(handle);
  const handleArmG = own(new THREE.BoxGeometry(0.04, 0.008, 0.008));
  for (const z of [-0.2, 0.2]) { const arm = new THREE.Mesh(handleArmG, lambert("#b9954a")); arm.position.set(bw / 2 + 0.017, 0.01, z); rightG.add(arm); }

  // ---------- text helpers ----------
  function textCanvas(lines, { px = 56, pad = 24, bg = "rgba(29,34,40,0.92)", fg = "#f6efe2", border = "#b9954a", maxW = 900, weight = 700 } = {}) {
    const c = document.createElement("canvas"), g = c.getContext("2d"); g.font = FONT(px, weight);
    const wrapped = lines.flatMap((l) => wrapLines((s) => g.measureText(s).width, l, maxW));
    const w = Math.ceil(Math.max(...wrapped.map((l) => g.measureText(l).width)) + pad * 2), lh = Math.round(px * 1.22), h = lh * wrapped.length + pad * 2;
    c.width = w; c.height = h; g.font = FONT(px, weight);
    if (bg) { g.fillStyle = bg; g.beginPath(); g.roundRect(3, 3, w - 6, h - 6, 18); g.fill(); g.lineWidth = 4; g.strokeStyle = border; g.stroke(); }
    g.fillStyle = fg; g.textBaseline = "top"; wrapped.forEach((l, i) => g.fillText(l, pad, pad + i * lh + px * 0.06));
    return { c, w, h, lines: wrapped };
  }
  function sprite(lines, heightPerLine = 0.034, opts) {
    const t = textCanvas(Array.isArray(lines) ? lines : [lines], opts), tex = own(new THREE.CanvasTexture(t.c)); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const s = new THREE.Sprite(own(new THREE.SpriteMaterial({ map: tex, depthTest: !(opts && opts.onTop), depthWrite: false, transparent: true })));
    const hm = heightPerLine * (t.lines.length + 0.9); s.scale.set(hm * t.w / t.h, hm, 1); s.renderOrder = 30; s.userData.text = t.lines.join(" ");
    return s;
  }
  function plaque(lines, width, opts) {
    const t = textCanvas(lines, opts); if (opts && opts.height) width = opts.height * t.w / t.h; const tex = own(new THREE.CanvasTexture(t.c)); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const m = new THREE.Mesh(own(new THREE.PlaneGeometry(width, width * t.h / t.w)), own(new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.02 })));
    m.userData.text = t.lines.join(" "); return m;
  }
  function freeObject(o) { o.traverse((n) => { for (const k of ["geometry", "material"]) { const v = n[k]; if (!v) continue; for (const x of [].concat(v)) { if (x.map && owned.has(x.map)) { x.map.dispose(); owned.delete(x.map); } if (owned.has(x) && ![...matCache.values()].includes(x)) { x.dispose(); owned.delete(x); } } } }); }
  function clear(g) { for (const ch of [...g.children]) { if (ch.userData.keep) continue; g.remove(ch); freeObject(ch); } }

  // ---------- static placards on the plinth front (brass) ----------
  const placardOpts = { px: 56, bg: "#b9954a", fg: "#1a1408", border: "#8a6d2f", maxW: 1300, weight: 700 };
  const scalePlaque = plaque([VR_SCALE_TEXT], 0.34, { ...placardOpts, maxW: 980 });
  scalePlaque.position.set(0.6, pY + 0.07, 0.385); scalePlaque.rotation.x = -0.6; scalePlaque.name = "scalePlaque"; furniture.add(scalePlaque);
  // depth ruler on the front-left edge (true scale, linear) and the legend placard beside it
  const rulerG = new THREE.Group(); rulerG.position.set(-bw / 2 - 0.004, 0, bd / 2 + 0.002); inspect.add(rulerG);
  {
    const c = document.createElement("canvas"); c.width = 320; c.height = 1024 + 64; const g = c.getContext("2d");
    const px = (y) => 32 + (-y / 0.36) * 1024 * (0.36 / 0.36);
    g.fillStyle = "rgba(29,34,40,0.94)"; g.fillRect(0, 0, 320, c.height);
    g.fillStyle = "#b9954a"; g.fillRect(300, 0, 8, c.height);
    g.font = FONT(64, 800); g.textAlign = "right"; g.textBaseline = "middle";
    for (const t of rulerTicks()) { const yy = 32 + (-t.y) / 0.36 * 1024; g.fillStyle = "#b9954a"; g.fillRect(220, yy - 3, 88, 6); g.fillStyle = "#f6efe2"; g.fillText(String(t.km), 206, yy); }
    g.font = FONT(56, 700); g.fillStyle = "#cfc6b6"; g.textAlign = "left"; g.fillText("km", 16, 30);
    const tex = own(new THREE.CanvasTexture(c)); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const H = 0.36 * (c.height / 1024), W = H * 320 / c.height;
    const m = new THREE.Mesh(own(new THREE.PlaneGeometry(W, H)), own(new THREE.MeshBasicMaterial({ map: tex, transparent: true })));
    m.position.set(-W / 2, 32 / 1024 * 0.36 - H / 2, 0); m.userData.keep = true; rulerG.add(m); rulerG.userData.size = { W, H };
  }
  const legend = (() => {
    const c = document.createElement("canvas"); c.width = 1320; c.height = 340; const g = c.getContext("2d");
    g.fillStyle = "#1d2228"; g.beginPath(); g.roundRect(4, 4, 1312, 332, 24); g.fill(); g.strokeStyle = "#b9954a"; g.lineWidth = 6; g.stroke();
    g.fillStyle = "#f6efe2"; g.font = FONT(64, 800); g.textBaseline = "top"; g.fillText(LEGEND_TITLE, 40, 26);
    const gr = g.createLinearGradient(40, 0, 1280, 0); for (const [k, col] of DEPTH_STOPS) gr.addColorStop(k / 700, col);
    g.fillStyle = gr; g.beginPath(); g.roundRect(40, 112, 1240, 44, 12); g.fill();
    DEPTH_CLASSES.forEach((cl, i) => { const x = 40 + i * 420; g.font = FONT(56, 800); g.fillStyle = "#f6efe2"; g.fillText(cl.name, x, 178); g.fillStyle = "#cfc6b6"; g.font = FONT(50, 600); g.fillText(cl.km0 + " to " + cl.km1 + " km", x, 252); });
    const tex = own(new THREE.CanvasTexture(c)); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const m = new THREE.Mesh(own(new THREE.PlaneGeometry(0.5, 0.5 * 340 / 1320)), own(new THREE.MeshBasicMaterial({ map: tex, transparent: true })));
    m.name = "legend"; m.userData.text = LEGEND_TITLE; return m;
  })();
  legend.position.set(-0.52, pY + 0.07, 0.38); legend.rotation.x = -0.6; legend.scale.setScalar(0.88); furniture.add(legend);

  // ---------- furniture: time lever, run button, prediction tray, medals ----------
  const lever = new THREE.Group(); lever.position.set(0, pY + 0.012, 0.38); furniture.add(lever);
  const knob = new THREE.Mesh(own(new THREE.CylinderGeometry(0.018, 0.018, 0.05, 12)), lambert("#e2c17a")); knob.position.y = 0.025; knob.name = "leverKnob"; lever.add(knob);
  const runBtn = new THREE.Mesh(own(new THREE.CylinderGeometry(0.035, 0.035, 0.02, 20)), lambert("#b9954a")); runBtn.position.set(0.34, pY + 0.012, 0.38); runBtn.name = "runBtn"; furniture.add(runBtn);
  // prediction tray: four cards on a stepped riser behind the scale plaque, each row higher, all tilted toward the viewer
  const tray = new THREE.Group(); tray.position.set(0.72, pY + 0.004, 0.0); furniture.add(tray);
  const risers = [];
  const trayItems = PREDICT.map((p, i) => {
    const row = 3 - i, z = -0.12 + i * 0.075, y0 = 0.026 + row * 0.022;
    risers.push(boxPart(0.16, y0 - 0.008, 0.07, 0, (y0 - 0.008) / 2, z, "#343b44"));
    const m = plaque([PREDICT_SHORT[p.id]], 0.1, { px: 64, bg: "#b9954a", fg: "#1a1408", border: "#8a6d2f", maxW: 600, height: 0.044, pad: 20 });
    m.rotation.x = -0.55; m.position.set(0, y0 + 0.012, z); m.userData.y0 = y0 + 0.012; m.name = "tray:" + p.id; tray.add(m); return m;
  });
  tray.add(new THREE.Mesh(merged(risers), vcol));   // one stepped riser, one draw call
  // medal case: a slate tray with three labeled slots; earned medals shine, unearned ones sit dark
  const MEDALS = [["bronze", "Bronze", "#c07f45"], ["silver", "Silver", "#d4d8de"], ["gold", "Gold", "#f0c75a"]];
  const medalCase = new THREE.Mesh(own(new THREE.BoxGeometry(0.13, 0.014, 0.3)), lambert("#232830")); medalCase.position.set(-0.7, pY + 0.007, -0.04); furniture.add(medalCase);
  const medalTex = (label, hex, on) => {
    const c = document.createElement("canvas"); c.width = c.height = 256; const g = c.getContext("2d");
    g.fillStyle = on ? hex : "#3a4048"; g.beginPath(); g.arc(128, 128, 124, 0, Math.PI * 2); g.fill();
    g.lineWidth = 12; g.strokeStyle = on ? "#fff3cf" : "#59606a"; g.beginPath(); g.arc(128, 128, 104, 0, Math.PI * 2); g.stroke();
    g.fillStyle = on ? "#3a2a10" : "#59606a"; g.beginPath(); for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, r = k % 2 ? 30 : 70; g.lineTo(128 + r * Math.cos(a), 112 + r * Math.sin(a)); } g.closePath(); g.fill();
    g.font = FONT(44, 800); g.textAlign = "center"; g.fillText(label, 128, 214);
    const t = own(new THREE.CanvasTexture(c)); t.colorSpace = THREE.SRGBColorSpace; return t;
  };
  const medalGeo = own(new THREE.CylinderGeometry(0.03, 0.03, 0.008, 24));
  const medals = MEDALS.map(([id, label, hex], i) => {
    const on = own(new THREE.MeshLambertMaterial({ map: medalTex(label, hex, true), emissive: 0x2a2010 })), off = own(new THREE.MeshLambertMaterial({ map: medalTex(label, hex, false) }));
    const m = new THREE.Mesh(medalGeo, off); m.userData.mats = { on, off };
    m.rotation.x = 0.55; m.position.set(-0.7, pY + 0.03, -0.14 + i * 0.09); m.name = "medal:" + id; furniture.add(m); return m;
  });
  function setMedals(earned) { MEDALS.forEach(([id], i) => { const got = earned.includes(id), m = medals[i]; m.material = got ? m.userData.mats.on : m.userData.mats.off; m.scale.setScalar(got ? 1.1 : 0.9); }); }

  // ---------- fossil puzzle table ----------
  const puzzle = new THREE.Group(); puzzle.position.set(pz.x, pz.y + 0.002, pz.z); root.add(puzzle);
  const toTable = ([u, v]) => new THREE.Vector2(unitsToMeters(u - 50), unitsToMeters(v - 50));
  function pieceMesh(outline, hex) {
    const sh = new THREE.Shape(outline.map(toTable));
    const g = own(new THREE.ExtrudeGeometry(sh, { depth: 0.02, bevelEnabled: false })); g.rotateX(Math.PI / 2); g.translate(0, 0.02, 0);
    return new THREE.Mesh(g, lambert(hex));
  }
  const west = pieceMesh(PIECES.west.outline, "#d9a441"); puzzle.add(west);
  const africa = new THREE.Group(); puzzle.add(africa); africa.add(pieceMesh(PIECES.east.outline, "#e8d3a3")); africa.name = "africa";
  const fossilCols = ["#3a6e8f", "#4f7a3a", "#8f3a3a"];
  FOSSILS.forEach((f, i) => {
    const v0 = unitsToMeters(f.y0 - 50), v1 = unitsToMeters(f.y1 - 50), d = v1 - v0;
    const band = (x0, x1, parent) => { const m = new THREE.Mesh(own(new THREE.BoxGeometry(x1 - x0, 0.003, d)), lambert(fossilCols[i])); m.position.set((x0 + x1) / 2, 0.0215, v0 + d / 2); parent.add(m); };
    band(unitsToMeters(30 - 50), unitsToMeters(55 - 50), west); band(unitsToMeters(58 - 50), unitsToMeters(80 - 50), africa);
    // the fossil's name and a simple icon, printed on each band
    const label = (x0, x1, parent) => {
      const c = document.createElement("canvas"); c.width = 640; c.height = Math.round(640 * d / (x1 - x0)); const g = c.getContext("2d");
      g.fillStyle = fossilCols[i]; g.fillRect(0, 0, c.width, c.height); g.fillStyle = "#f6efe2"; g.strokeStyle = "#f6efe2"; g.lineWidth = 10;
      const cy = c.height / 2, ix = 70;
      if (f.id === "glossopteris") { g.beginPath(); g.ellipse(ix, cy, 22, 46, 0.5, 0, Math.PI * 2); g.fill(); }
      else if (f.id === "mesosaurus") { g.beginPath(); g.moveTo(ix - 46, cy); for (let k = 0; k <= 8; k++) g.lineTo(ix - 46 + k * 12, cy + Math.sin(k) * 12); g.stroke(); g.beginPath(); g.arc(ix + 52, cy + 6, 12, 0, Math.PI * 2); g.fill(); }
      else { for (const [dx, dy, rr] of [[0, 14, 22], [-26, -18, 11], [-8, -30, 11], [12, -30, 11], [28, -16, 11]]) { g.beginPath(); g.arc(ix + dx, cy + dy, rr, 0, Math.PI * 2); g.fill(); } }
      g.font = FONT(64, 800); g.textBaseline = "middle"; g.fillText(f.name, 140, cy + 2);
      const t = own(new THREE.CanvasTexture(c)); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
      const m = new THREE.Mesh(own(new THREE.PlaneGeometry(x1 - x0, d)), own(new THREE.MeshBasicMaterial({ map: t }))); m.rotation.x = -Math.PI / 2; m.position.set((x0 + x1) / 2, 0.0232, v0 + d / 2); parent.add(m);
    };
    label(unitsToMeters(30 - 50), unitsToMeters(55 - 50), west); label(unitsToMeters(58 - 50), unitsToMeters(80 - 50), africa);
  });
  const puzzleTag = plaque(["Fossil match"], 0.2, { px: 64, maxW: 900 }); puzzleTag.position.set(0, 0.035, -0.4); puzzleTag.rotation.x = -0.35; puzzleTag.name = "puzzleTag"; puzzle.add(puzzleTag);

  // ---------- dynamic layers ----------
  const fociMat = own(new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x262626, transparent: true, opacity: 1, depthWrite: true }));
  const fociMesh = new THREE.InstancedMesh(own(new THREE.IcosahedronGeometry(1, 0)), fociMat, FOCI_CAP);
  fociMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(FOCI_CAP * 3), 3);
  fociMesh.count = 0; fociMesh.renderOrder = 4; fociMesh.frustumCulled = false; fociMesh.name = "foci"; inspect.add(fociMesh);
  const ribbonGeo = own(new THREE.ConeGeometry(0.011, 0.028, 4)); ribbonGeo.rotateZ(-Math.PI / 2);
  const ribbonMat = own(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, depthWrite: false }));
  const glowMat = own(new THREE.MeshBasicMaterial({ color: COLORS.ribbonCool, transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending }));
  const CHEV = 24, ribbonMeshes = [0, 1, 2, 3, 4, 5].map(() => { const m = new THREE.InstancedMesh(ribbonGeo, ribbonMat, CHEV); m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(CHEV * 3), 3); m.count = 0; m.renderOrder = 3; m.frustumCulled = false; inspect.add(m); return m; });
  let ribbonPathsNow = [], ribbonPhase = 0, ribbonLimit = 6;
  const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpS = new THREE.Vector3(), tmpP = new THREE.Vector3(), xAxis = new THREE.Vector3(1, 0, 0), tmpD = new THREE.Vector3(), tmpC = new THREE.Color();

  const extrude = (poly, z0 = -bd / 2, depth = bd) => { const sh = new THREE.Shape(poly.map(([x, y]) => new THREE.Vector2(x, y))); const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: false, curveSegments: 1 }); g.translate(0, 0, z0); return own(g); };
  let megathrustOk = true;
  // past about 35 degrees off the front, the megathrust note would collide with the earthquake note, so it steps aside
  let labelsOk = true;   // the layer labels sit on the front face, so a near top-down view hides them instead of letting them overlap the plinth
  function setViewAngle(deg, elevDeg = 0) {
    const ok = Math.abs(deg) < 35, lok = elevDeg < 50;
    if (ok !== megathrustOk) { megathrustOk = ok; const m = featG.getObjectByName("placard:megathrust"); if (m) m.visible = ok; }
    if (lok !== labelsOk) { labelsOk = lok; for (const n of ["label:litho", "label:astheno"]) { const m = featG.getObjectByName(n); if (m) m.visible = lok; } }
  }
  const tags = { ridge: null, feature: null, placards: [] };
  let lastDesc = null;

  function build(desc, st, opts = {}) {
    lastDesc = desc;
    clear(fixedG); clear(rightG); clear(slabG); clear(featG);
    for (const b of desc.blocks) {
      const parent = b.id === "right" ? rightG : fixedG;
      for (const band of b.bands) { const m = new THREE.Mesh(extrude(band.poly), lambert(band.color)); m.name = band.id; parent.add(m); }
    }
    if (desc.slab && desc.slab.lengthKm > 0) {
      // plain cold rock: matte gray, no emissive, a little translucent so the foci inside it read
      const m = new THREE.Mesh(extrude(desc.slab.poly, -bd / 2 + 0.0005, bd - 0.001), lambert(COLORS.slab, { transparent: true, opacity: 0.82, depthWrite: false }));
      m.renderOrder = 2; m.name = "slab"; slabG.add(m);
      // close the wedge between the slab tip and the overriding plate's edge with plate rock (no dark gap at the joint)
      if (!desc.slab.flat) {
        const pl = desc.slab.poly, n = pl.length / 2, a = pl[n - 1], b = pl[n], yc = -0.034, ax = a[0] + (b[0] - a[0]) * (a[1] - yc) / (a[1] - b[1]);
        const w = new THREE.Mesh(extrude([[ax, yc], [a[0], yc], [a[0], b[1]], b], -bd / 2 + 0.0005, bd + 0.0004), lambert(COLORS.lithMantle)); w.name = "slabTipFill"; slabG.add(w);
      }
    }
    if (desc.megathrust) {
      const pts = desc.megathrust.pts, g = new THREE.BufferGeometry(), arr = [];
      for (let i = 0; i < pts.length - 1; i++) { const [a, b] = [pts[i], pts[i + 1]]; const h = 0.002; arr.push(a[0], a[1] + h, 0, b[0], b[1] + h, 0, b[0], b[1] - h, 0, a[0], a[1] + h, 0, b[0], b[1] - h, 0, a[0], a[1] - h, 0); }
      g.setAttribute("position", new THREE.Float32BufferAttribute(arr, 3)); own(g);
      const band = new THREE.Mesh(g, own(new THREE.MeshBasicMaterial({ color: COLORS.quake, side: THREE.DoubleSide, transparent: true, depthWrite: false }))); band.position.z = bd / 2 + 0.0015; band.renderOrder = 5; featG.add(band);
    }
    // water: translucent sheets over the ocean floor, sea level at y = 0
    for (const w of desc.water) {
      // split around continental stretches (skip), so water never sits over land
      let spans = [[w.x0, w.x1]];
      for (const [s0, s1] of w.skip || []) spans = spans.flatMap(([a, b]) => [[a, Math.min(b, s0)], [Math.max(a, s1), b]]).filter(([a, b]) => b - a > 0.002);
      const parent = w.x0 >= -0.0001 && desc.blocks.some((b) => b.id === "right" && b.x0 >= -0.0001 && Math.abs(b.x0 - w.x0) < 1e-6) ? rightG : fixedG;
      for (const [x0, x1] of spans) {
        const depth = -SEA_FLOOR_Y + 0.004;
        const m = new THREE.Mesh(own(new THREE.BoxGeometry(x1 - x0, depth, bd)), own(new THREE.MeshPhongMaterial({ color: COLORS.water, emissive: 0x06224a, specular: 0x9fd8ff, shininess: 80, transparent: true, opacity: 0.62, depthWrite: false })));
        m.position.set((x0 + x1) / 2, -depth / 2 + 0.0002, 0); m.renderOrder = 5; m.name = "water"; parent.add(m);
        const top = new THREE.Mesh(own(new THREE.PlaneGeometry(x1 - x0, bd)), own(new THREE.MeshBasicMaterial({ color: COLORS.waterTop, transparent: true, opacity: 0.28, depthWrite: false })));
        top.rotation.x = -Math.PI / 2; top.position.set((x0 + x1) / 2, 0.0004, 0); top.renderOrder = 6; parent.add(top);
      }
    }
    // the lithosphere base: a crisp line on the front face of every plate (Tesla F4)
    for (const b of desc.blocks) {
      const pts = b.base, arr = [], h = 0.0011;
      for (let i = 0; i < pts.length - 1; i++) { const [a, c] = [pts[i], pts[i + 1]]; arr.push(a[0], a[1] + h, 0, c[0], c[1] + h, 0, c[0], c[1] - h, 0, a[0], a[1] + h, 0, c[0], c[1] - h, 0, a[0], a[1] - h, 0); }
      const g = own(new THREE.BufferGeometry()); g.setAttribute("position", new THREE.Float32BufferAttribute(arr, 3));
      const line = new THREE.Mesh(g, own(new THREE.MeshBasicMaterial({ color: "#f6efe2", side: THREE.DoubleSide }))); line.position.z = bd / 2 + 0.0012; line.renderOrder = 5; line.name = "lithoLine";
      (b.id === "right" ? rightG : fixedG).add(line);
    }
    for (const f of desc.features) {
      if (f.kind === "volcano") {
        // a faceted cone with an open crater near the front of the specimen
        const h = (f.top - f.base) * 1.15 * 1.3, rb = h * 1.5, rc = h * 0.34;
        const prof = [[0.0005, h * 0.72], [rc * 0.7, h * 0.74], [rc, h], [rc * 1.25, h * 0.97], [rb * 0.55, h * 0.45], [rb, 0]].map(([r, y]) => new THREE.Vector2(r, y)).reverse();
        const cone = new THREE.Mesh(own(new THREE.LatheGeometry(prof, 9)), lambert(COLORS.rock, { side: THREE.DoubleSide })); cone.position.set(f.x, f.base, 0.23); cone.name = "volcano"; featG.add(cone);
        const lava = new THREE.Mesh(own(new THREE.CircleGeometry(rc * 0.85, 9)), own(new THREE.MeshBasicMaterial({ color: "#ff7a1f" }))); lava.rotation.x = -Math.PI / 2; lava.position.set(f.x, f.base + h * 0.735, 0.23); featG.add(lava);
        const cone2 = new THREE.Mesh(cone.geometry, cone.material); cone2.position.set(f.x + 0.01, f.base, -0.08); cone2.scale.setScalar(0.65); featG.add(cone2);
      } else if (f.kind === "island") {
        const h = f.top - SEA_FLOOR_Y, cone = new THREE.Mesh(own(new THREE.CylinderGeometry(0.004, h * 2, h, 7)), lambert(COLORS.rock)); cone.position.set(0, SEA_FLOOR_Y + h / 2, 0.05); featG.add(cone);
      } else if (f.kind === "mountains") {
        const mf = mountainField(f), g = new THREE.BufferGeometry(), pos = [], col = [], rock = new THREE.Color(COLORS.rock), snow = new THREE.Color(COLORS.snow);
        const at = (i, j) => mf.h[j * (mf.nx + 1) + i];
        for (let j = 0; j < mf.nz; j++) for (let i = 0; i < mf.nx; i++) {
          const q = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
          for (const tri of [[0, 2, 1], [0, 3, 2]]) {
            const ys = tri.map((k) => q[k].y), cc = Math.max(...ys) > 6 * 0.005 * (f.peak / (f.peakKm * 0.005)) ? snow : rock;
            for (const k of tri) { pos.push(q[k].x, CONT_TOP + q[k].y * 0.8, q[k].z); col.push(cc.r, cc.g, cc.b); }
          }
        }
        g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals(); own(g);
        featG.add(new THREE.Mesh(g, vcol));
      } else if (f.kind === "fault") {
        const pane = new THREE.Mesh(own(new THREE.PlaneGeometry(bd, 0.03)), own(new THREE.MeshBasicMaterial({ color: COLORS.fault, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false })));
        pane.rotation.y = Math.PI / 2; pane.position.set(0, -0.006, 0); pane.renderOrder = 5; featG.add(pane);
        // the seam on top: a bright stripe with dark lips so the fault line reads from any angle
        const topY = Math.max(desc.blocks[0].top(-0.001), desc.blocks[1].top(0.001));
        const seam = new THREE.Mesh(own(new THREE.BoxGeometry(0.006, 0.002, bd)), own(new THREE.MeshBasicMaterial({ color: "#ffd27a" }))); seam.position.set(0, topY + 0.001, 0); seam.name = "faultSeam"; featG.add(seam);
        const lip = new THREE.Mesh(own(new THREE.BoxGeometry(0.016, 0.0014, bd)), lambert("#2a2420")); lip.position.set(0, topY + 0.0007, 0); featG.add(lip);
        const postG = own(new THREE.CylinderGeometry(0.003, 0.003, 0.016, 6)), spacing = 0.06, shift = (f.slipM % spacing + spacing) % spacing;
        for (let k = -4; k <= 4; k++) {
          const a = new THREE.Mesh(postG, lambert("#b9954a")); a.position.set(-0.03, CONT_TOP + 0.008, k * spacing); featG.add(a);
          const z = k * spacing + shift; if (Math.abs(z) < bd / 2 - 0.01) { const b = new THREE.Mesh(postG, lambert("#f6efe2")); b.position.set(0.03, CONT_TOP + 0.008, z); featG.add(b); }
        }
      }
    }
    // melt: small amber pockets only (ridge, above the slab, plume top)
    for (const mp of desc.melt) { const m = new THREE.Mesh(own(new THREE.IcosahedronGeometry(mp.r, 1)), lambert(COLORS.melt, { transparent: true, opacity: 1 })); m.position.set(mp.x, mp.y, bd / 2 - 0.03); m.scale.set(1.6, 0.8, 1); m.renderOrder = 3; featG.add(m); }
    if (desc.plume) { const p = desc.plume, h = p.y1 - p.y0, m = new THREE.Mesh(own(new THREE.CylinderGeometry(p.r * 0.7, p.r, h, 8)), lambert(COLORS.plume, { transparent: true, opacity: 1 })); m.position.set(p.x, p.y0 + h / 2, 0); m.renderOrder = 3; m.name = "plume"; featG.add(m); }
    // labels: the ridge caption is live text (Tesla rule), plus one feature tag and the science placards
    const a = desc.anchors;
    if (desc.o.feature === "ridge" && a.ridge) { const s = sprite([RIDGE_CAPTION], 0.03); s.position.set(a.ridge.x, a.ridge.y + 0.075, bd / 2); s.name = "ridgeCaption"; featG.add(s); }
    if (opts.tag && a[opts.tag.anchor]) { const s = sprite([opts.tag.text], 0.03); const p = a[opts.tag.anchor]; s.position.set(p.x, p.y + 0.08, bd / 2 + 0.02); s.name = "featureTag"; s.userData.tag = opts.tag.text; featG.add(s); }
    if (desc.slab && desc.slab.lengthKm > 0) {
      const { dir, xt } = desc.slab, side = dir;
      for (const pc of desc.placards) {
        let pos = null, h = 0.022;
        // every placard sits inside the block face, clear of the ruler, the plinth plaques and each other
        if (pc.id === "foci") pos = [xt + side * 0.52, -0.17];
        else if (pc.id === "pull") pos = [-side * 0.33, -0.27];
        else if (pc.id === "flatten") pos = [side * 0.1, -0.3];
        if (!pos) continue;
        const s = sprite([pc.text], h, { px: 56, maxW: 820, onTop: true }); s.position.set(pos[0], pos[1], bd / 2 + 0.05); s.name = "placard:" + pc.id; featG.add(s);
      }
      if (desc.megathrust) { const s = sprite([MEGATHRUST_TEXT], 0.017, { px: 56, maxW: 1200, onTop: true }); s.position.set(xt + side * 0.2, -0.07, bd / 2 + 0.05); s.name = "placard:megathrust"; featG.add(s); s.visible = megathrustOk; }
    }
    // layer labels on the side away from any slab (Tesla F4)
    {
      const side = desc.slab ? -desc.slab.dir : -1, x = side * 0.37;
      const b = desc.blocks.find((q) => x >= q.x0 && x <= q.x1) || desc.blocks[0];
      const at = (pts) => { for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) { const f = (x - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0] || 1); return pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * f; } return pts[pts.length - 1][1]; };
      const base = at(b.base), top = b.top(x);
      // two wrapped lines at 0.028 m per line, kept clear of the depth ruler (x > -0.57) and the right handle (x < 0.57)
      const lo = { px: 56, maxW: 720, bg: "rgba(29,34,40,0.9)", onTop: true };
      const l1 = sprite([LITHO_LABEL], 0.028, lo), l2 = sprite([ASTHENO_LABEL], 0.028, lo);
      for (const l of [l1, l2]) l.position.x = Math.max(-0.57 + l.scale.x / 2, Math.min(0.57 - l.scale.x / 2, x));
      l1.position.y = base + 0.006 + l1.scale.y / 2; l2.position.y = base - 0.006 - l2.scale.y / 2;
      l1.position.z = l2.position.z = bd / 2 + 0.06; l1.name = "label:litho"; l2.name = "label:astheno"; l1.visible = l2.visible = labelsOk; featG.add(l1, l2);
    }
    // glowing translucent ribbons along each open flow path, under the moving chevrons
    desc.ribbons.slice(0, ribbonLimit).forEach((p, k) => {
      const curve = new THREE.CatmullRomCurve3(p.map(([x, y, z]) => new THREE.Vector3(x, y, z)), false, "centripetal");
      const t = new THREE.Mesh(own(new THREE.TubeGeometry(curve, Math.max(16, p.length * 10), 0.008, 8, false)), glowMat); t.renderOrder = 3; t.name = "ribbonTube:" + k; featG.add(t);
    });
    ribbonPathsNow = desc.ribbons.map((p) => { const segs = []; let L = 0; for (let i = 1; i < p.length; i++) { const l = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1], p[i][2] - p[i - 1][2]); segs.push({ a: p[i - 1], b: p[i], l, at: L }); L += l; } return { segs, L }; });
  }

  function setFoci(list, cap) {
    const n = Math.min(list.length, cap, FOCI_CAP);
    for (let i = 0; i < n; i++) {
      const f = list[i], s = 0.0045 + 0.0035 * ((i * 37) % 10) / 10;
      tmpM.compose(tmpP.set(f.x, f.y, f.z), tmpQ.identity(), tmpS.set(s, s, s)); fociMesh.setMatrixAt(i, tmpM);
      const [r, g, b] = depthColor(f.km); tmpC.setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace); fociMesh.setColorAt(i, tmpC);
    }
    fociMesh.count = n; fociMesh.instanceMatrix.needsUpdate = true; if (fociMesh.instanceColor) fociMesh.instanceColor.needsUpdate = true;
  }

  // ribbons: chevrons advance at one constant slow speed along OPEN paths and restart at the path's start (no loop back)
  function tickRibbons(dt, paused) {
    if (!paused) ribbonPhase += dt * RIBBON_SPEED;
    const hot = new THREE.Color(COLORS.ribbonHot), cool = new THREE.Color(COLORS.ribbonCool);
    ribbonMeshes.forEach((m, k) => {
      const p = ribbonPathsNow[k];
      if (!p || k >= ribbonLimit || p.L <= 0) { m.count = 0; m.visible = false; return; }
      m.visible = true; const n = Math.max(4, Math.min(CHEV, Math.round(p.L / 0.03)));
      for (let i = 0; i < n; i++) {
        const s = ((ribbonPhase + i * p.L / n) % p.L + p.L) % p.L, seg = p.segs.find((q) => s <= q.at + q.l) || p.segs[p.segs.length - 1], f = (s - seg.at) / (seg.l || 1);
        tmpP.set(seg.a[0] + (seg.b[0] - seg.a[0]) * f, seg.a[1] + (seg.b[1] - seg.a[1]) * f, seg.a[2] + (seg.b[2] - seg.a[2]) * f);
        tmpD.set(seg.b[0] - seg.a[0], seg.b[1] - seg.a[1], seg.b[2] - seg.a[2]).normalize(); tmpQ.setFromUnitVectors(xAxis, tmpD);
        const fade = Math.min(1, s / 0.03, (p.L - s) / 0.03);
        tmpM.compose(tmpP, tmpQ, tmpS.setScalar(Math.max(0.05, fade))); m.setMatrixAt(i, tmpM);
        tmpC.copy(hot).lerp(cool, s / p.L); m.setColorAt(i, tmpC);
      }
      m.count = n; m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true;
    });
  }
  function setLevel({ fallback }) { ribbonLimit = fallback ? 3 : 6; featG.children.forEach((c) => { if (c.name.startsWith("ribbonTube:")) c.visible = +c.name.split(":")[1] < ribbonLimit; }); }
  function dispose() { freeObject(root); for (const x of owned) x.dispose?.(); owned.clear(); matCache.clear(); }
  return {
    root, specimen, inspect, rightG, fixedG, featG, handle, knob, lever, runBtn, trayItems, medals, africa, puzzle, legend, rulerG, fociMesh, mantle,
    build, setFoci, tickRibbons, setLevel, setMedals, setViewAngle, dispose, get desc() { return lastDesc; },
    ownedCount: () => owned.size
  };
}
