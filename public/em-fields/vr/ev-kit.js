// E&M Fields VR: the Dark-Lab Neon Vector Bench kit in three.js (vendored r170). Static parts only: room, matte-black
// bench with copper rails, the glass page stage with its 1 cm sim grid, red and blue ceramic pole pieces wrapped in
// copper coils (a schematic electromagnet), selector plates and slit screen, the knob bank and label sprites.
// Every geometry, material and texture goes through own(), so the scene can count and dispose them.
// Reused by the Induction & Motors VR later (Phase B).
import { BENCH, PLANE_Y, POLE_GAP, POLE_R, POLE_T, KNOBS } from "./ev-geom.js";

export const HEX = Object.freeze({
  bench: 0x0b1018, grid: 0x1c2736, room: 0x060a10, copper: 0xe6a82e, red: 0xd55e00, blue: 0x0072b2,
  B: 0xcc79a7, I: 0x56b4e9, F: 0xf4efe6, E: 0xe6a82e, pos: 0xe6a82e, neg: 0x56b4e9, ghost: 0xdff6ff, text: 0xf4efe6
});
const FONT = (px, w = 800) => w + " " + px + "px system-ui, -apple-system, Segoe UI, Roboto, sans-serif";

export function createKit(THREE, own, mergeGeometries) {
  const root = new THREE.Group(); root.name = "ev-kit";
  const std = (color, extra = {}) => own(new THREE.MeshStandardMaterial({ color, roughness: 0.9, metalness: 0, ...extra }));
  const M = {
    bench: std(HEX.bench, { roughness: 0.95 }), copper: std(HEX.copper, { metalness: 0.7, roughness: 0.38 }),
    red: std(HEX.red, { roughness: 0.62 }), blue: std(HEX.blue, { roughness: 0.62 }), dark: std(0x15171c, { roughness: 0.85 }),
    floor: own(new THREE.MeshBasicMaterial({ color: HEX.room }))
  };
  // the upper pole sits between the eye and the orbit, so it is a cutaway: a faint ghost (at most 0.15 opacity) with a
  // crisp rim ring, so the neon vectors stay clean; the lower pole is solid matte ceramic
  const ghost = (c, o) => std(c, { roughness: 0.62, transparent: true, opacity: o, depthWrite: false });
  M.redT = ghost(HEX.red, 0.12); M.blueT = ghost(HEX.blue, 0.12); M.copperT = ghost(HEX.copper, 0.15);
  M.rimRed = own(new THREE.MeshBasicMaterial({ color: 0xd55e00, transparent: true, opacity: 0.7, depthWrite: false }));
  M.rimBlue = own(new THREE.MeshBasicMaterial({ color: 0x56b4e9, transparent: true, opacity: 0.7, depthWrite: false }));
  // ---------- light: one soft overhead key, a cool fill, no shadows ----------
  const key = new THREE.DirectionalLight(0xffffff, 1.2); key.position.set(0.3, 3, 0.8); root.add(key);
  root.add(new THREE.HemisphereLight(0x9fb4d8, 0x050608, 0.25));
  root.add(new THREE.AmbientLight(0x8090a8, 0.25));
  // ---------- room ----------
  const floor = new THREE.Mesh(own(new THREE.CircleGeometry(4, 40)), M.floor); floor.rotation.x = -Math.PI / 2; floor.name = "floor"; root.add(floor); // the virtual backdrop Class Passthrough hides
  // ---------- bench: matte top, body, copper rails, front apron for the knob labels ----------
  const benchG = new THREE.Group(); benchG.name = "bench"; root.add(benchG);
  const top = new THREE.Mesh(own(new THREE.BoxGeometry(BENCH.w, BENCH.thick, BENCH.d)), M.bench);
  top.position.set(BENCH.cx, BENCH.top - BENCH.thick / 2, BENCH.cz); benchG.add(top);
  const bodyG = own(new THREE.BoxGeometry(BENCH.w - 0.1, BENCH.top - BENCH.thick, BENCH.d - 0.1)); bodyG.translate(BENCH.cx, (BENCH.top - BENCH.thick) / 2, BENCH.cz);
  benchG.add(new THREE.Mesh(bodyG, M.dark));
  const railParts = [];
  for (const z of [BENCH.cz - BENCH.d / 2 + 0.03, BENCH.cz + BENCH.d / 2 - 0.012]) { const g = new THREE.BoxGeometry(BENCH.w - 0.04, 0.006, 0.012); g.translate(BENCH.cx, BENCH.top + 0.003, z); railParts.push(g); }
  // stage posts (the glass page stage stands on four copper posts)
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const g = new THREE.CylinderGeometry(0.008, 0.008, BENCH.lift, 10); g.translate(BENCH.cx + sx * (BENCH.areaW / 2 + 0.01), BENCH.top + BENCH.lift / 2, BENCH.cz + sz * (BENCH.areaD / 2 + 0.01)); railParts.push(g); }
  const rails = new THREE.Mesh(own(mergeGeometries(railParts.map((g) => g.toNonIndexed()), false)), M.copper); railParts.forEach((g) => g.dispose()); benchG.add(rails);
  // ---------- glass page stage with the engraved 1 cm sim grid (repainted per mode, same texture) ----------
  const gridC = document.createElement("canvas"); gridC.width = 960; gridC.height = 672; const gridX = gridC.getContext("2d");
  const gridTex = own(new THREE.CanvasTexture(gridC)); gridTex.colorSpace = THREE.SRGBColorSpace; gridTex.generateMipmaps = false; gridTex.minFilter = THREE.LinearFilter; gridTex.magFilter = THREE.LinearFilter;  gridTex.anisotropy = 4;
  const stage = new THREE.Mesh(own(new THREE.PlaneGeometry(BENCH.areaW + 0.04, BENCH.areaD + 0.04)), own(new THREE.MeshBasicMaterial({ map: gridTex, transparent: true, depthWrite: false })));
  stage.rotation.x = -Math.PI / 2; stage.position.set(BENCH.cx, PLANE_Y - 0.002, BENCH.cz); stage.renderOrder = 1; stage.name = "stage"; benchG.add(stage);
  function paintGrid(S, label) {
    const g = gridX, W = gridC.width, H = gridC.height, px = W / (BENCH.areaW + 0.04);
    g.clearRect(0, 0, W, H);
    g.fillStyle = "rgba(14,18,26,0.55)"; g.fillRect(0, 0, W, H);
    const step = 0.01 * S * px, cx = W / 2, cy = H / 2;
    g.lineWidth = 1.5;
    for (let k = -60; k <= 60; k++) {
      const x = cx + k * step, y = cy + k * step;
      g.strokeStyle = k % 5 === 0 ? "rgba(60,68,84,0.9)" : "rgba(27,30,38,0.95)";
      if (x >= 0 && x <= W) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
      if (y >= 0 && y <= H) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
    }
    g.strokeStyle = "rgba(184,115,51,0.8)"; g.lineWidth = 4; g.strokeRect(2, 2, W - 4, H - 4);
    // scale bar: 5 cm (or 10 cm) of SIM length, labeled in sim meters as on the desktop
    const bar = label === "10 cm" ? 0.1 : 0.05, bw = bar * S * px;
    g.fillStyle = "#e8edf3"; g.fillRect(54, H - 84, bw, 12); g.fillRect(54, H - 108, 8, 60); g.fillRect(54 + bw - 8, H - 108, 8, 60);
    g.font = FONT(84, 700); g.textBaseline = "bottom"; g.fillText(label, 54 + bw + 30, H - 36);
    gridTex.needsUpdate = true;
  }
  // ---------- schematic electromagnet: two ceramic pole pieces wrapped in copper coils ----------
  const poles = new THREE.Group(); poles.name = "poles"; root.add(poles);
  const poleG = own(new THREE.CylinderGeometry(POLE_R, POLE_R, POLE_T, 64));
  const lower = new THREE.Mesh(poleG, M.red), upper = new THREE.Mesh(poleG, M.blueT); upper.renderOrder = 3;
  lower.position.set(BENCH.cx, PLANE_Y - POLE_GAP / 2 - POLE_T / 2, BENCH.cz); upper.position.set(BENCH.cx, PLANE_Y + POLE_GAP / 2 + POLE_T / 2, BENCH.cz);
  lower.name = "pole:lower"; upper.name = "pole:upper"; poles.add(lower, upper);
  const coilParts = [];
  for (let k = 0; k < 8; k++) { const t = new THREE.TorusGeometry(POLE_R + 0.004, 0.003, 8, 64); t.rotateX(Math.PI / 2); t.translate(0, -POLE_T / 2 + 0.006 + k * (POLE_T - 0.012) / 7, 0); coilParts.push(t); }
  const coilG = own(mergeGeometries(coilParts.map((g) => g.toNonIndexed()), false)); coilParts.forEach((g) => g.dispose());
  const coilL = new THREE.Mesh(coilG, M.copper), coilU = new THREE.Mesh(coilG, M.copperT); coilU.renderOrder = 3;
  coilL.position.copy(lower.position); coilU.position.copy(upper.position); poles.add(coilL, coilU);
  // rim rings on the cutaway pole (the outline that stays readable at 0.12 opacity)
  const rimG = own(new THREE.TorusGeometry(POLE_R, 0.0025, 6, 96)); rimG.rotateX(Math.PI / 2);
  const rimTop = new THREE.Mesh(rimG, M.rimBlue), rimBot = new THREE.Mesh(rimG, M.rimBlue); rimTop.renderOrder = rimBot.renderOrder = 3;
  rimTop.position.set(0, POLE_T / 2, 0); rimBot.position.set(0, -POLE_T / 2, 0); upper.add(rimTop, rimBot);
  // the uniform B volume: a faint cyan box (the slider value fills it; sized per rules by setPoles in ev-scene.js)
  const boxU = own(new THREE.BoxGeometry(1, 1, 1));
  const glass = new THREE.Mesh(boxU, own(new THREE.MeshBasicMaterial({ color: HEX.B, transparent: true, opacity: 0.025, side: THREE.DoubleSide, depthWrite: false })));
  glass.renderOrder = 2; poles.add(glass);
  const glassEdges = new THREE.LineSegments(own(new THREE.EdgesGeometry(boxU)), own(new THREE.LineBasicMaterial({ color: HEX.B, transparent: true, opacity: 0.2, depthWrite: false })));
  glassEdges.renderOrder = 2; poles.add(glassEdges);
  // ---------- selector: copper plates (+ top, - bottom), slit screen with phosphor strip ----------
  const selector = new THREE.Group(); selector.name = "selector"; root.add(selector);
  const plateG = own(new THREE.BoxGeometry(1, 0.05, 0.006)), plateTop = new THREE.Mesh(plateG, M.copper), plateBot = new THREE.Mesh(plateG, M.copper);
  const screenG = own(new THREE.BoxGeometry(0.008, 0.07, 1)), screenA = new THREE.Mesh(screenG, M.dark), screenB = new THREE.Mesh(screenG, M.dark);
  const phosphor = new THREE.Mesh(own(new THREE.BoxGeometry(0.004, 0.05, 0.06)), own(new THREE.MeshBasicMaterial({ color: 0x2a6f52 })));
  selector.add(plateTop, plateBot, screenA, screenB, phosphor);
  // ---------- label sprites (made once, reused) ----------
  const sprites = [];
  function label(text, { px = 56, color = "#e8edf3", bg = "rgba(11,12,15,0.88)", border = "#b87333", h = 0.035, maxW = 900 } = {}) {
    const c = document.createElement("canvas"), g = c.getContext("2d"); g.font = FONT(px);
    const words = String(text).split(" "), lines = []; let cur = "";
    for (const w of words) { const n = cur ? cur + " " + w : w; if (cur && g.measureText(n).width > maxW) { lines.push(cur); cur = w; } else cur = n; }
    if (cur) lines.push(cur);
    const tw = Math.ceil(Math.max(...lines.map((l) => g.measureText(l).width))) + 56, th = lines.length * px * 1.2 + 32;
    c.width = tw; c.height = Math.ceil(th); g.font = FONT(px);
    if (bg) { g.fillStyle = bg; g.beginPath(); g.roundRect(3, 3, tw - 6, c.height - 6, 22); g.fill(); g.strokeStyle = border; g.lineWidth = 4; g.stroke(); }
    g.fillStyle = color; g.textBaseline = "middle"; g.textAlign = "center";
    lines.forEach((l, i) => g.fillText(l, tw / 2, 16 + px * 0.6 + i * px * 1.2));
    const tex = own(new THREE.CanvasTexture(c)); tex.colorSpace = THREE.SRGBColorSpace; tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter; tex.magFilter = THREE.LinearFilter; 
    const sp = new THREE.Sprite(own(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true })));
    const lineH = h * (c.height / (px * 1.2 + 32)); sp.scale.set(lineH * tw / c.height, lineH, 1); sp.renderOrder = 30; sp.visible = false; sp.userData.text = text; sp.userData.px = px;
    sprites.push(sp); root.add(sp); return sp;
  }
  // ---------- knob bank on the bench front (the mode's log sliders) and its label apron ----------
  const knobG = own(new THREE.CylinderGeometry(KNOBS.r, KNOBS.r * 1.08, 0.028, 24)); knobG.translate(0, 0.014, 0);
  const knobs = new THREE.InstancedMesh(knobG, M.copper, 4); knobs.name = "knobs"; knobs.count = 0; root.add(knobs);
  const tickG = own(new THREE.BoxGeometry(0.004, 0.004, KNOBS.r * 0.9)); tickG.translate(0, 0.03, -KNOBS.r * 0.45);
  const ticks = new THREE.InstancedMesh(tickG, own(new THREE.MeshBasicMaterial({ color: 0xffffff })), 4); ticks.count = 0; root.add(ticks);
  const apronC = document.createElement("canvas"); apronC.width = 1536; apronC.height = 144; const apronX = apronC.getContext("2d");
  const apronTex = own(new THREE.CanvasTexture(apronC)); apronTex.colorSpace = THREE.SRGBColorSpace; apronTex.generateMipmaps = false; apronTex.minFilter = THREE.LinearFilter; apronTex.magFilter = THREE.LinearFilter;  apronTex.anisotropy = 4;
  const apron = new THREE.Mesh(own(new THREE.PlaneGeometry(1.08, 1.08 * 144 / 1536)), own(new THREE.MeshBasicMaterial({ map: apronTex })));
  apron.position.set(BENCH.cx, BENCH.top - 0.064, BENCH.cz + BENCH.d / 2 + 0.002); apron.name = "apron"; root.add(apron);
  return { root, benchG, stage, paintGrid, poles, lower, upper, coilL, coilU, glass, glassEdges, rimTop, rimBot, selector, plateTop, plateBot, screenA, screenB, phosphor, label, sprites, knobs, ticks, apron, apronX, apronTex, M };
}
