// E&M Fields VR: assembles the active bench station from the shared state. Static parts come from ev-kit.js; lines,
// arrows, charges, wires, compasses, the slice card, the potential landscape, the particle and the ghost hands are
// preallocated once at their caps and refilled on change, so no GPU object is created after construction.
// Physics comes only from emfields-physics.js (flat rules) and emfields-3d.js (3D rules); layout from ev-geom.js.
import * as P from "../emfields-physics.js";
import { traceFieldLines3, sliceGrid, landscapeHeight, eField3, wiresB3, lorentz3, cross3, len3 } from "../emfields-3d.js";
import { BENCH, PLANE_Y, scaleFor, rectOf, toScene, dirToScene, poleLayout, POLE_GAP, POLE_R, POLE_T, arrowMeters, vectorGrid, budgetLines, decimate, RIBBON_CAPS, TRAIL_CAP, TRAIL_CAP_FALLBACK, KNOBS, zLimits, VOLUME_TOP } from "./ev-geom.js";
import { rhrFrame, wrongHandFrame, wirePose, buildHandGeometry, ghostMaterial, SHOW_SIN, PARALLEL_SIN } from "./ev-hand.js";
import { createRibbons, createArrows } from "./ev-lines.js";
import { createKit, HEX } from "./ev-kit.js";
import { VR_TEXT, MODE_SLIDERS, SEL_SLOWMO } from "./ev-core.js";
import { SLIDER_LABEL } from "./ev-panel-layout.js";
import { knobAngleFromStep, KNOB_SWEEP } from "./ev-input.js";
import { mergeGeometries } from "../../vendor/three/BufferGeometryUtils.js";

const W_RIB = 0.0025, W_RIB_FALLBACK = 0.004, HEAD_EVERY = 0.12;
const FONT = (px, w = 800) => w + " " + px + "px system-ui, -apple-system, Segoe UI, Roboto, sans-serif";

export function createBenchScene(THREE) {
  const owned = new Set();
  const own = (x) => { owned.add(x); return x; };
  const kit = createKit(THREE, own, mergeGeometries);
  const root = kit.root, dyn = new THREE.Group(); dyn.name = "ev-dynamic"; root.add(dyn);
  const V3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);
  const tm = new THREE.Matrix4(), tq = new THREE.Quaternion(), tp = new THREE.Vector3(), ts = new THREE.Vector3(), tc = new THREE.Color(), Yup = new THREE.Vector3(0, 1, 0);

  // ---------- parts ----------
  const sphereG = own(new THREE.SphereGeometry(1, 24, 16)), boxG = own(new THREE.BoxGeometry(1, 1, 1)), ringG = own(new THREE.TorusGeometry(1, 0.08, 8, 40));
  const charges = new THREE.InstancedMesh(sphereG, own(new THREE.MeshStandardMaterial({ roughness: 0.6 })), 8); charges.name = "charges";
  for (let i = 0; i < 8; i++) charges.setColorAt(i, tc.setHex(HEX.red)); charges.count = 0; dyn.add(charges);
  const glyphs = new THREE.InstancedMesh(boxG, own(new THREE.MeshBasicMaterial({ color: 0xf2f4f7 })), 16); glyphs.count = 0; dyn.add(glyphs);
  const selRing = new THREE.Mesh(ringG, own(new THREE.MeshBasicMaterial({ color: 0xe0a368 }))); selRing.rotation.x = -Math.PI / 2; dyn.add(selRing);
  const goldM = own(new THREE.MeshStandardMaterial({ color: HEX.I, roughness: 0.35, metalness: 0.4, emissive: 0x3a2a00 }));
  const testBead = new THREE.Mesh(sphereG, goldM); testBead.name = "test"; dyn.add(testBead);
  const testRing = new THREE.Mesh(ringG, own(new THREE.MeshBasicMaterial({ color: HEX.I }))); testRing.rotation.x = -Math.PI / 2; dyn.add(testRing);
  const probeRing = new THREE.Mesh(ringG, own(new THREE.MeshBasicMaterial({ color: 0xe8edf3 }))); probeRing.rotation.x = -Math.PI / 2; probeRing.name = "probe"; dyn.add(probeRing);
  const launchRing = new THREE.Mesh(ringG, own(new THREE.MeshBasicMaterial({ color: HEX.I }))); launchRing.rotation.x = -Math.PI / 2; launchRing.name = "launch"; dyn.add(launchRing);
  const rodG = own(new THREE.CylinderGeometry(0.004, 0.004, 1, 12)); rodG.translate(0, 0.5, 0);
  const rods = new THREE.InstancedMesh(rodG, kit.M.copper, 6); rods.count = 0; rods.name = "rods"; dyn.add(rods);
  const plugG = own(new THREE.CylinderGeometry(0.014, 0.016, 0.014, 16)); plugG.translate(0, 0.007, 0);
  const plugs = new THREE.InstancedMesh(plugG, kit.M.dark, 6); plugs.count = 0; dyn.add(plugs);
  const housingG = own(new THREE.CylinderGeometry(0.02, 0.02, 0.006, 20)), needleG = own(new THREE.ConeGeometry(0.0045, 0.017, 8)); needleG.translate(0, 0.0085, 0);
  const COMPASS_CAP = 48;
  const housings = new THREE.InstancedMesh(housingG, own(new THREE.MeshStandardMaterial({ color: 0x23262d, roughness: 0.7 })), COMPASS_CAP);
  const needleN = new THREE.InstancedMesh(needleG, own(new THREE.MeshBasicMaterial({ color: 0xff3b3b })), COMPASS_CAP);
  const needleS = new THREE.InstancedMesh(needleG, own(new THREE.MeshBasicMaterial({ color: 0xeef1f5 })), COMPASS_CAP);
  for (const m of [housings, needleN, needleS]) { m.count = 0; dyn.add(m); }
  const bead = new THREE.Mesh(sphereG, own(new THREE.MeshBasicMaterial({ color: 0xfff1c2 }))); bead.name = "particle"; dyn.add(bead);
  const rib = {
    E: createRibbons(THREE, { color: HEX.E, cap: RIBBON_CAPS.E, width: W_RIB, name: "ribbon:E" }),
    B: createRibbons(THREE, { color: HEX.B, cap: RIBBON_CAPS.B, width: W_RIB, name: "ribbon:B" }),
    I: createRibbons(THREE, { color: HEX.I, cap: RIBBON_CAPS.I, width: W_RIB, name: "ribbon:I" })
  };
  const arr = {
    E: createArrows(THREE, { color: HEX.E, cap: 640, name: "arrows:E" }), B: createArrows(THREE, { color: HEX.B, cap: 140, name: "arrows:B" }),
    I: createArrows(THREE, { color: HEX.I, cap: 64, name: "arrows:I" }), F: createArrows(THREE, { color: HEX.F, cap: 8, name: "arrows:F" }),
    // per-frame arrows (test charge, probe, particle) live in their own sets, so retraced sets are never appended to
    Et: createArrows(THREE, { color: HEX.E, cap: 12, name: "arrows:E-live" }), Bt: createArrows(THREE, { color: HEX.B, cap: 8, name: "arrows:B-live" })
  };
  for (const r of Object.values(rib)) dyn.add(r.mesh);
  for (const a of Object.values(arr)) dyn.add(a.shafts, a.heads);
  // slice card (equipotentials painted with the desktop's contourSegments) and the potential landscape
  const cardC = document.createElement("canvas"); cardC.width = 640; cardC.height = 448; const cardX = cardC.getContext("2d");
  const cardTex = own(new THREE.CanvasTexture(cardC)); cardTex.colorSpace = THREE.SRGBColorSpace; cardTex.generateMipmaps = false; cardTex.minFilter = THREE.LinearFilter; cardTex.magFilter = THREE.LinearFilter;  cardTex.anisotropy = 4;
  const card = new THREE.Mesh(own(new THREE.PlaneGeometry(BENCH.areaW, BENCH.areaD)), own(new THREE.MeshBasicMaterial({ map: cardTex, transparent: true, depthWrite: false, side: THREE.DoubleSide })));
  card.rotation.x = -Math.PI / 2; card.renderOrder = 4; card.name = "card"; dyn.add(card);
  const TNX = 96, TNY = 64;
  const terrainG = own(new THREE.PlaneGeometry(BENCH.areaW, BENCH.areaD, TNX - 1, TNY - 1)); terrainG.rotateX(-Math.PI / 2);
  terrainG.setAttribute("color", new THREE.BufferAttribute(new Float32Array(TNX * TNY * 3), 3));
  const terrain = new THREE.Mesh(terrainG, own(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide, wireframe: false })));
  terrain.position.set(BENCH.cx, PLANE_Y + 0.01, BENCH.cz); terrain.renderOrder = 3; terrain.name = "terrain"; dyn.add(terrain);
  // ghost hands: a right hand for v, B, F; a separately built LEFT hand for the wrong-hand comparison; a right fist for wires
  const ghostR = own(ghostMaterial(THREE, HEX.B)), ghostL = own(ghostMaterial(THREE, HEX.F));
  const handR = new THREE.Mesh(own(buildHandGeometry(THREE, mergeGeometries, { side: "right", pose: "rhr" })), ghostR); handR.name = "hand:right"; handR.matrixAutoUpdate = false; handR.renderOrder = 25;
  const handL = new THREE.Mesh(own(buildHandGeometry(THREE, mergeGeometries, { side: "left", pose: "rhr" })), ghostL); handL.name = "hand:left"; handL.matrixAutoUpdate = false; handL.renderOrder = 25;
  const handW = new THREE.Mesh(own(buildHandGeometry(THREE, mergeGeometries, { side: "right", pose: "curl" })), ghostR); handW.name = "hand:wire"; handW.matrixAutoUpdate = false; handW.renderOrder = 25;
  dyn.add(handR, handL, handW);
  // labels (made once)
  const L = {
    // pills: >= 0.045 m tall, 64 px type; every other in-scene label is >= 0.036 m and >= 56 px
    v: kit.label("v", { px: 64, color: "#ffc21a", h: 0.1175 }), B: kit.label("B", { px: 64, color: "#19d3ff", h: 0.1175 }), F: kit.label("F", { px: 64, color: "#ff4f7b", h: 0.1175 }), I: kit.label("I", { px: 64, color: "#ffc21a", h: 0.1175 }),
    Bw: kit.label("B", { px: 64, color: "#19d3ff", h: 0.1175 }),
    electron: kit.label(VR_TEXT.electronTag, { px: 56, color: "#ff4f7b", h: 0.0940 }),
    wrong: kit.label("Wrong hand: opposite F", { px: 56, color: "#ff4f7b", h: 0.1057 }),
    magnet: kit.label(VR_TEXT.electromagnet, { px: 56, color: "#19d3ff", h: 0.0940 }),
    N: kit.label("N", { px: 64, color: "#ffffff", bg: "rgba(163,37,43,0.95)", border: "#ff8a8a", h: 0.1175 }), S: kit.label("S", { px: 64, color: "#ffffff", bg: "rgba(31,79,158,0.95)", border: "#8ab4ff", h: 0.1175 }),
    plus: kit.label("+", { px: 64, color: "#ff6b57", h: 0.1175 }), minus: kit.label("\u2212", { px: 64, color: "#4aa3ff", h: 0.1175 }),
    terrain: kit.label(VR_TEXT.landscape, { px: 56, color: "#b6ff3b", h: 0.0846, maxW: 900 }),
    scale: kit.label("Arrow length is not to scale", { px: 56, color: "#9aa6b4", h: 0.0846, maxW: 1100 }),
    parallel: kit.label(VR_TEXT.parallel, { px: 56, color: "#e8edf3", h: 0.0846, maxW: 760 })
  };

  // ---------- state of the build ----------
  let mode = null, linesKey = "", cardKey = "", knobKey = "", handShown = false, lastTrace = -1e9;
  const LIVE_ARROWS = 64 + 8 + 12 + 8; // I, F, E-live, B-live caps
  const stats = { retraces: 0, ribbonPoints: 0, ribbonVertices: 0, arrows: 0, lines: 0, lineStep: 1, handTris: 0, cardRepaints: 0 };
  const pos = (x, y, z = 0) => toScene(mode, x, y, z);
  const placeAt = (o, p) => o.position.set(p[0], p[1], p[2]);

  function setStation(m, st) {
    mode = m; const S = scaleFor(m);
    kit.paintGrid(S, m === "cyclotron" ? "10 cm" : "5 cm");
    linesKey = cardKey = knobKey = "";
  }
  // Schematic electromagnet: two proper 0.40 m ceramic poles (never stretched), the lower one solid and the upper one a faint
  // cutaway. The uniform B itself is drawn as a faint cyan box: the view area in flat rules, and the WHOLE bench volume (down
  // to the stage, up to VOLUME_TOP) in 3D rules, because the physics applies the same B at every height.
  function setPoles(on, Bdir, r3) {
    const parts = [kit.lower, kit.upper, kit.coilL, kit.coilU, kit.glass, kit.glassEdges];
    for (const o of parts) o.visible = on;
    L.N.visible = L.S.visible = L.magnet.visible = on;
    if (!on) return;
    let cx = BENCH.cx, cz = BENCH.cz, bw = BENCH.areaW + 0.04, bd = BENCH.areaD + 0.04, y0 = PLANE_Y - POLE_GAP / 2, y1 = PLANE_Y + POLE_GAP / 2;
    if (mode === "selector") { const S = scaleFor(mode), a = pos(0, 0), b = pos(P.SELECTOR.L, 0); cx = (a[0] + b[0]) / 2; cz = a[2]; bw = P.SELECTOR.L * S; bd = P.SELECTOR.gap * S + 0.02; }
    else if (r3) { y0 = PLANE_Y - 0.12; y1 = PLANE_Y + VOLUME_TOP; }
    for (const o of [kit.lower, kit.upper, kit.coilL, kit.coilU]) { o.position.x = cx; o.position.z = cz; }
    kit.glass.position.set(cx, (y0 + y1) / 2, cz); kit.glass.scale.set(bw, y1 - y0, bd);
    kit.glassEdges.position.copy(kit.glass.position); kit.glassEdges.scale.copy(kit.glass.scale);
    const lay = poleLayout(Bdir), M = kit.M;
    kit.lower.material = lay.lower === "N" ? M.red : M.blue;
    kit.upper.material = lay.upper === "N" ? M.redT : M.blueT;
    kit.rimTop.material = kit.rimBot.material = lay.upper === "N" ? M.rimRed : M.rimBlue;
    const front = cz + POLE_R + 0.05;
    // N and S badges stand in front of the left rim of their poles, clear of a ghost hand placed left of the magnet
    L.N.position.set(cx - 0.30, (lay.upper === "N" ? kit.upper.position.y : kit.lower.position.y) + 0.07, cz - 0.20);
    L.S.position.set(cx + 0.30, (lay.upper === "S" ? kit.upper.position.y : kit.lower.position.y) - 0.03, cz - 0.20);
    L.magnet.position.set(cx + 0.1, BENCH.top + 0.035, front + 0.06);   // on the bench lip below the poles, out of the orbit's way
  }
  function setSelectorParts(on, st) {
    kit.selector.visible = on; L.plus.visible = L.minus.visible = on;
    if (!on) return;
    const S = scaleFor(mode), G = P.SELECTOR, a = pos(G.L / 2, G.gap / 2), b = pos(G.L / 2, -G.gap / 2);
    kit.plateTop.scale.x = kit.plateBot.scale.x = G.L * S; placeAt(kit.plateTop, a); placeAt(kit.plateBot, b);
    kit.plateTop.position.z -= 0.003; kit.plateBot.position.z += 0.003;
    const half = 0.078, ys = G.slit / 2 + half / 2, wx = G.L + 0.05;
    const sa = pos(wx, ys), sb = pos(wx, -ys); placeAt(kit.screenA, sa); placeAt(kit.screenB, sb); kit.screenA.scale.z = kit.screenB.scale.z = half * S;
    placeAt(kit.phosphor, pos(wx + 0.006, 0));
    L.plus.position.set(a[0] - G.L * S / 2 - 0.03, PLANE_Y + 0.05, a[2]); L.minus.position.set(b[0] - G.L * S / 2 - 0.03, PLANE_Y + 0.05, b[2]);
  }

  // ---------- lines (retraced only when their inputs change, at most 20 times a second) ----------
  function polyToScene(line, z3) { return line.map((p) => pos(p[0], p[1], z3 ? p[2] : 0)); }
  function headsAlong(set, lines, every, thick) {
    for (const l of lines) {
      let acc = every * 0.5;
      for (let i = 1; i < l.length; i++) {
        const a = l[i - 1], b = l[i], d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], s = Math.hypot(d[0], d[1], d[2]);
        acc += s; if (acc >= every && s > 0) { acc = 0; set.add(a, d, 0.012, thick, true); }
      }
    }
  }
  function traceBLoops(wires, rect) {
    const loops = [];
    for (const w of wires) {
      const others = wires.filter((o) => o !== w);
      for (let k = 0; k < 9; k++) {
        const r = 0.012 * Math.exp(0.3 * k); let x = w.x + r, y = w.y;
        if (x > rect.x1 || loops.some((l) => l.some((p) => Math.hypot(p[0] - x, p[1] - y) < 0.004))) continue;
        const h = Math.min(0.006, Math.max(0.0015, r * 0.12)), pts = [[x, y]], sx = x, sy = y;
        for (let n = 0; n < 700; n++) {
          const b1 = P.bField(wires, x, y), m1 = Math.hypot(b1.x, b1.y) || 1;
          const mx = x + 0.5 * h * b1.x / m1, my = y + 0.5 * h * b1.y / m1, b2 = P.bField(wires, mx, my), m2 = Math.hypot(b2.x, b2.y) || 1;
          x += h * b2.x / m2; y += h * b2.y / m2; pts.push([x, y]);
          if (x < rect.x0 || x > rect.x1 || y < rect.y0 || y > rect.y1) break;
          if (others.some((o) => Math.hypot(x - o.x, y - o.y) < 0.006)) break;
          if (n > 10 && Math.hypot(x - sx, y - sy) < h * 0.9) { pts.push([sx, sy]); break; }
        }
        loops.push(pts);
      }
    }
    return loops;
  }
  function retrace(v) {
    const st = v.st, m = mode, rect = rectOf(m), fb = v.fallback, r3 = v.rules === "3d";
    const chargesNow = m === "sandbox" ? st.box.charges : st.charges, wiresNow = m === "sandbox" ? st.box.wires : st.wires;
    const capE = fb ? RIBBON_CAPS.E / 2 : RIBBON_CAPS.E, capB = fb ? RIBBON_CAPS.B / 2 : RIBBON_CAPS.B;
    for (const r of Object.values(rib)) r.setWidth(fb ? W_RIB_FALLBACK : W_RIB);
    arr.E.begin(); arr.B.begin();
    // E field lines
    const showE = (m === "field" && st.show.lines) || (m === "potential" && st.show.potLines) || (m === "sandbox" && st.show.lines);
    let eLines = [];
    if (showE && chargesNow.length) {
      const vol3 = r3 && (m === "field" || m === "sandbox"), zl = zLimits(m);
      // 3D lines are clipped to the bench volume: the view rectangle, the stage posts below and VOLUME_TOP above the page plane
      const inVol = (p) => p[0] >= rect.x0 && p[0] <= rect.x1 && p[1] >= rect.y0 && p[1] <= rect.y1 && p[2] >= zl.z0 && p[2] <= zl.z1;
      const clip = (l) => { const o = []; for (const p of l) { if (!inVol(p)) break; o.push(p); } return o.length >= 2 ? o : l.slice(0, 2); };
      const raw = vol3 ? traceFieldLines3(chargesNow, { ...rect, ...zl }).map(clip) : P.traceFieldLines(chargesNow, rect);
      const b = budgetLines(raw.map((l) => polyToScene(l, vol3)), capE);
      eLines = b.lines; stats.lineStep = b.step; stats.lines = eLines.length;
      headsAlong(arr.E, eLines, HEAD_EVERY, 0.002);
    }
    rib.E.set(eLines);
    // B loops around wires (in the page)
    let bLines = [];
    if (((m === "magnetic") || (m === "sandbox")) && st.show.blines && wiresNow.length) {
      bLines = budgetLines(traceBLoops(wiresNow, rect).map((l) => polyToScene(l, false)), capB).lines;
      headsAlong(arr.B, bLines, HEAD_EVERY, 0.002);
    }
    rib.B.set(bLines);
    // vector grid (log length rule shared with the desktop)
    if ((m === "field" || m === "sandbox") && st.show.vectors) {
      const f = m === "sandbox" ? v.core.boxFields() : null;
      // total arrow budget 600 (300 on the fallback ladder): the grid gets what the line heads and the live sets leave
      const gridCap = Math.max(4, (fb ? 300 : 600) - LIVE_ARROWS - arr.E.count - arr.B.count);
      for (const p of vectorGrid(m, gridCap)) {
        const e = f ? (() => { const q = f(p.x, p.y); return { x: q.Ex, y: q.Ey }; })() : P.eField(chargesNow, p.x, p.y), mag = Math.hypot(e.x, e.y);
        if (!mag || chargesNow.some((c) => Math.hypot(c.x - p.x, c.y - p.y) < P.CHARGE_R * 1.3)) continue;
        const L0 = arrowMeters(mag, 300, 9, 20); if (L0 <= 0.004) continue;
        const s = pos(p.x, p.y), d = dirToScene(e); arr.E.add([s[0] - d[0] / mag * L0 / 2, s[1] + 0.002, s[2] - d[2] / mag * L0 / 2], d, L0, 0.0012);
      }
    }
    // selector: E between the plates points from + (top) to - (bottom)
    if (m === "selector") {
      for (let i = 0; i < 6; i++) for (const yy of [0.012, -0.012]) { const s = pos(0.025 + i * 0.05, yy + 0.008); arr.E.add([s[0], PLANE_Y + 0.02, s[2]], dirToScene({ x: 0, y: -1, z: 0 }), 0.026, 0.0016); }
    }
    // sandbox uniform E indicator
    if (m === "sandbox" && st.box.Eon) {
      const rad = st.box.Edir * Math.PI / 180, d = dirToScene({ x: Math.cos(rad), y: Math.sin(rad), z: 0 });
      for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) { const s = pos(rect.x0 + (i + 0.5) * (rect.x1 - rect.x0) / 4, rect.y0 + (j + 0.5) * (rect.y1 - rect.y0) / 3); arr.E.add([s[0] - d[0] * 0.03, PLANE_Y + 0.006, s[2] - d[2] * 0.03], d, 0.06, 0.0022); }
    }
    // uniform B arrows inside the gap (5 x 4)
    const Bon = m === "cyclotron" || m === "selector" || (m === "sandbox" && st.box.Bon), Bdir = m === "cyclotron" ? st.cyc.dir : m === "selector" ? -1 : st.box.Bdir;
    if (Bon) {
      const R = m === "selector" ? { x0: 0, x1: P.SELECTOR.L, y0: -P.SELECTOR.gap / 2, y1: P.SELECTOR.gap / 2 } : rect, nx = m === "selector" ? 6 : 5, ny = m === "selector" ? 1 : 4;
      for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
        const x = R.x0 + (i + 0.5) * (R.x1 - R.x0) / nx, y = ny === 1 ? 0.02 : R.y0 + (j + 0.5) * (R.y1 - R.y0) / ny, s = pos(x, y);
        arr.B.add([s[0], PLANE_Y - Bdir * 0.07, s[2]], [0, Bdir, 0], 0.14, 0.0016);
      }
    }
    setPoles(Bon, Bdir, r3 && m === "sandbox");
    // compasses: needles along the net B (red end along B), skipping spots next to a wire
    let nC = 0;
    if (m === "magnetic" && st.show.compass) {
      for (let j = 0; j < 5; j++) for (let i = 0; i < 7; i++) {
        const x = rect.x0 + (i + 0.5) * (rect.x1 - rect.x0) / 7, y = rect.y0 + (j + 0.5) * (rect.y1 - rect.y0) / 5;
        if (wiresNow.some((w) => Math.hypot(w.x - x, w.y - y) < 0.045) || nC >= COMPASS_CAP) continue;
        const b = P.bField(wiresNow, x, y), s = pos(x, y), d = dirToScene(b);
        tp.set(s[0], PLANE_Y - 0.01, s[2]); tm.compose(tp, tq.identity(), ts.set(1, 1, 1)); housings.setMatrixAt(nC, tm);
        const l = Math.hypot(d[0], d[2]) || 1; tq.setFromUnitVectors(Yup, tp.set(d[0] / l, 0, d[2] / l));
        tp.set(s[0], PLANE_Y - 0.004, s[2]); tm.compose(tp, tq, ts.set(1, 1, 1)); needleN.setMatrixAt(nC, tm);
        tq.setFromUnitVectors(Yup, tp.set(-d[0] / l, 0, -d[2] / l)); tp.set(s[0], PLANE_Y - 0.004, s[2]); tm.compose(tp, tq, ts.set(1, 1, 1)); needleS.setMatrixAt(nC, tm);
        nC++;
      }
    }
    for (const c of [housings, needleN, needleS]) { c.count = nC; c.instanceMatrix.needsUpdate = true; c.visible = nC > 0; }
    arr.E.end(); arr.B.end();
    stats.retraces++;
  }
  // ---------- slice card and landscape (resampled only when charges or the card height change) ----------
  function paintCard(chargesNow, zc) {
    const g = cardX, Wc = cardC.width, Hc = cardC.height, rect = rectOf(mode);
    g.clearRect(0, 0, Wc, Hc); g.fillStyle = "rgba(10,14,20,0.35)"; g.fillRect(0, 0, Wc, Hc);
    if (chargesNow.length) {
      const G = sliceGrid(chargesNow, rect, zc, 96, 64);
      const tx = (x) => (x - rect.x0) / (rect.x1 - rect.x0) * Wc, ty = (y) => (1 - (y - rect.y0) / (rect.y1 - rect.y0)) * Hc;
      g.lineWidth = 3;
      for (const lv of P.equipotentialLevels()) {
        const segs = P.contourSegments(G.grid, G.nx, G.ny, G.x0, G.y0, G.dx, G.dy, lv);
        if (!segs.length) continue;
        g.strokeStyle = lv > 0 ? "rgba(255,107,87,0.9)" : "rgba(74,163,255,0.9)"; g.beginPath();
        for (const [a, b] of segs) { g.moveTo(tx(a[0]), ty(a[1])); g.lineTo(tx(b[0]), ty(b[1])); }
        g.stroke();
      }
    }
    g.strokeStyle = "rgba(25,211,255,0.55)"; g.lineWidth = 4; g.strokeRect(2, 2, Wc - 4, Hc - 4);
    cardTex.needsUpdate = true; stats.cardRepaints++;
  }
  function shapeTerrain(chargesNow) {
    const rect = rectOf(mode), p = terrainG.getAttribute("position"), c = terrainG.getAttribute("color");
    for (let j = 0; j < TNY; j++) for (let i = 0; i < TNX; i++) {
      const k = j * TNX + i, x = rect.x0 + i / (TNX - 1) * (rect.x1 - rect.x0), y = rect.y1 - j / (TNY - 1) * (rect.y1 - rect.y0);
      const h = landscapeHeight(P.potential(chargesNow, x, y));
      p.setY(k, h * 0.1);
      const a = Math.abs(h); if (h >= 0) c.setXYZ(k, 0.12 + 0.88 * a, 0.12 + 0.3 * a, 0.12 + 0.2 * a); else c.setXYZ(k, 0.12 + 0.17 * a, 0.12 + 0.5 * a, 0.12 + 0.88 * a);
    }
    p.needsUpdate = true; c.needsUpdate = true;
  }

  // ---------- per-frame parts ----------
  function placeCharges(list, sel, r3) {
    const S = scaleFor(mode); let g = 0;
    list.slice(0, 8).forEach((c, i) => {
      const r = P.CHARGE_R * S * Math.max(0.7, Math.min(1.6, Math.sqrt(Math.abs(c.q) / (2 * P.NC)))), s = pos(c.x, c.y, r3 ? c.z || 0 : 0);
      tm.compose(tp.set(s[0], s[1], s[2]), tq.identity(), ts.set(r, r, r)); charges.setMatrixAt(i, tm); charges.setColorAt(i, tc.setHex(c.q > 0 ? HEX.red : HEX.blue));
      tm.compose(tp.set(s[0], s[1] + r * 1.002, s[2]), tq.identity(), ts.set(r * 0.9, 0.0015, r * 0.22)); glyphs.setMatrixAt(g++, tm);
      if (c.q > 0) { tm.compose(tp.set(s[0], s[1] + r * 1.002, s[2]), tq.identity(), ts.set(r * 0.22, 0.0015, r * 0.9)); glyphs.setMatrixAt(g++, tm); }
      if (c === sel) { selRing.visible = true; selRing.position.set(s[0], s[1] - r * 0.2, s[2]); selRing.scale.setScalar(r * 1.35); }
    });
    charges.count = Math.min(8, list.length); glyphs.count = g;
    charges.instanceMatrix.needsUpdate = glyphs.instanceMatrix.needsUpdate = true; if (charges.instanceColor) charges.instanceColor.needsUpdate = true;
    charges.visible = glyphs.visible = list.length > 0;
  }
  function placeWires(list, phase) {
    list.slice(0, 6).forEach((w, i) => {
      const s = pos(w.x, w.y);
      tm.compose(tp.set(s[0], BENCH.top, s[2]), tq.identity(), ts.set(1, PLANE_Y + 0.31 - BENCH.top, 1)); rods.setMatrixAt(i, tm);
      tm.compose(tp.set(s[0], BENCH.top, s[2]), tq.identity(), ts.set(1, 1, 1)); plugs.setMatrixAt(i, tm);
      // current arrows (gold) travel along the rod: up for +I (out of the page), down for -I
      const dir = w.I > 0 ? 1 : -1, len = PLANE_Y + 0.29 - (BENCH.top + 0.02);
      for (let k = 0; k < 5; k++) {
        const u = (((k * 0.08 + phase * dir * 0.04) % len) + len) % len;
        arr.I.add([s[0], BENCH.top + 0.02 + (dir > 0 ? u : len - u) - (dir > 0 ? 0 : 0.016), s[2]], [0, dir, 0], 0.016, 0.004, true);
      }
    });
    rods.count = plugs.count = Math.min(6, list.length); rods.instanceMatrix.needsUpdate = plugs.instanceMatrix.needsUpdate = true;
    rods.visible = plugs.visible = list.length > 0;
  }
  function setHand(mesh, f, at, scale = 1) {
    const e1 = V3(dirToScene(f.index)), e2 = V3(dirToScene(f.middle)), e3 = new THREE.Vector3().crossVectors(e1, e2);
    tm.makeBasis(e1, e2, e3); tm.scale(ts.set(scale, scale, scale)); tm.setPosition(at[0], at[1], at[2]);
    mesh.matrix.copy(tm); mesh.matrixWorldNeedsUpdate = true; mesh.visible = true;
  }
  const HS = 1.3;               // ghost hand scale (the mesh is about 0.2 m long at 1.0)
  const WRONG_OFFSET = 0.4;   // the wrong-hand comparison stands 0.40 m to the side of the real one
  const add3 = (a, d, k) => [a[0] + d[0] * k, a[1] + d[1] * k, a[2] + d[2] * k];
  const unitS = (d) => { const l = Math.hypot(d[0], d[1], d[2]) || 1; return [d[0] / l, d[1] / l, d[2] / l]; };
  /** Particle, its v, B, F arrows and the ghost hand. p: { x, y, z?, vx, vy, vz? }, B: sim vector at the particle. */
  function particle(v, p, part, Bv, trail, tagElectron) {
    const r3 = p.z !== undefined && v.rules === "3d", s = pos(p.x, p.y, r3 ? p.z : 0);
    bead.visible = true; bead.position.set(s[0], s[1], s[2]); bead.scale.setScalar(part.q < 0 ? 0.0045 : 0.006);
    bead.material.color.setHex(part.q < 0 ? 0x9fd0ff : 0xfff1c2);
    const vel = { x: p.vx, y: p.vy, z: r3 ? p.vz || 0 : 0 }, vd = unitS(dirToScene(vel));
    const ak = mode === "cyclotron" ? 1.5 : 1, lv = 0.075 * ak, lb = 0.055 * ak;   // Circles: 1.5x longer v, B and F arrows
    arr.I.add(s, vd, lv, 0.003);
    const Bm = len3(Bv);
    if (Bm > 0) arr.Bt.add(s, unitS(dirToScene(Bv)), lb, 0.003);
    const ratio = Bm && len3(vel) ? len3(cross3(vel, Bv)) / (len3(vel) * Bm) : 0;
    handShown = handShown ? ratio > PARALLEL_SIN : ratio > SHOW_SIN;      // hysteresis: no flicker near parallel
    const f = rhrFrame(vel, Bv, part.q);
    const ok = handShown && f.ok;
    if (ok) arr.F.add(s, unitS(dirToScene(f.force)), lb, 0.0032);
    L.parallel.visible = !ok && Bm > 0 && v.rhr;
    if (L.parallel.visible) L.parallel.position.set(s[0], s[1] + 0.11, s[2]);
    if (v.rhr && ok) {
      setHand(handR, f, s, HS); stats.handTris = handR.geometry.attributes.position.count / 3;
      L.v.visible = L.B.visible = L.F.visible = true;
      // pills sit past both the arrow tip and the fingertip, so they never cover the hand
      placeAt(L.v, add3(s, vd, Math.max(lv, 0.115 * HS) + 0.05)); placeAt(L.B, add3(s, unitS(dirToScene(Bv)), Math.max(lb, 0.1 * HS) + 0.05)); placeAt(L.F, add3(s, unitS(dirToScene(f.force)), Math.max(lb, 0.125 * HS) + 0.05));
      // the electron tag is short and sits below the particle, clear of the v, B and F pills (the full rule is on the board's Note page)
      L.electron.visible = !!tagElectron; if (tagElectron) L.electron.position.set(s[0] + 0.02, s[1] - 0.27, s[2] + 0.12);   // below and left of the particle, off the B pill
      if (v.wrong) {
        const w = wrongHandFrame(vel, Bv), at = [s[0] + WRONG_OFFSET, s[1], s[2]];
        if (w.ok) { setHand(handL, w, at, HS); L.wrong.visible = true; L.wrong.position.set(at[0] - 0.46, at[1] + 0.16, at[2]); }
      }
    }
    if (trail) rib.I.set(trail);
  }

  function hideTransient() {
    for (const o of [handR, handL, handW, L.v, L.B, L.F, L.I, L.Bw, L.electron, L.wrong, bead, L.parallel]) o.visible = false;
    selRing.visible = false;
  }
  /** v: { mode, st, core, rules, rhr, wrong, card, terrain, cardZ, fallback, now, reduced, phase, dragging } */
  function update(v) {
    const st = v.st;
    if (v.mode !== mode) setStation(v.mode, st);
    const m = mode, r3 = v.rules === "3d", chargesNow = m === "sandbox" ? st.box.charges : st.charges, wiresNow = m === "sandbox" ? st.box.wires : st.wires;
    // static visibility per station
    setSelectorParts(m === "selector", st);
    const key = JSON.stringify([m, v.rules, v.fallback, chargesNow.map((c) => [c.x, c.y, c.z || 0, c.q]), wiresNow.map((w) => [w.x, w.y, w.I]), st.show,
      m === "sandbox" ? [st.box.Eon, st.box.Edir, st.box.E, st.box.Bon, st.box.Bdir] : 0, m === "cyclotron" ? st.cyc.dir : 0]);
    if (key !== linesKey && (!v.dragging || v.now - lastTrace >= 50)) { retrace(v); linesKey = key; lastTrace = v.now; }
    // card and landscape
    const cardOn = (m === "potential" && v.card) || (m === "sandbox" && st.show.equip), terrOn = m === "potential" && v.terrain;
    card.visible = cardOn; terrain.visible = terrOn; L.terrain.visible = terrOn;
    const ck = JSON.stringify([m, chargesNow.map((c) => [c.x, c.y, c.z || 0, c.q]), v.cardZ, cardOn, terrOn]);
    if ((cardOn || terrOn) && ck !== cardKey && (!v.dragging || v.now - lastTrace >= 50 || cardKey === "")) {
      if (cardOn) paintCard(chargesNow, v.cardZ || 0);
      if (terrOn) shapeTerrain(chargesNow);
      cardKey = ck;
    }
    card.position.set(BENCH.cx, PLANE_Y + 0.003 + scaleFor(m) * (v.cardZ || 0), BENCH.cz);
    if (terrOn) L.terrain.position.set(BENCH.cx, BENCH.top + 0.03, BENCH.cz + BENCH.d / 2 - 0.03);   // on the front lip of the bench, below the stage
    // parts
    hideTransient();
    arr.I.begin(); arr.F.begin(); arr.Et.begin(); arr.Bt.begin();
    const showCharges = m === "field" || m === "potential" || m === "sandbox";
    placeCharges(showCharges ? chargesNow : [], m === "sandbox" ? v.core.boxSel : st.sel, r3 && m === "sandbox");
    placeWires(m === "magnetic" || m === "sandbox" ? wiresNow : [], v.phase || 0);
    testBead.visible = testRing.visible = m === "field" || m === "potential";
    if (testBead.visible) { const s = pos(st.test.x, st.test.y); testBead.position.set(s[0], s[1], s[2]); testBead.scale.setScalar(0.008); testRing.position.set(s[0], s[1], s[2]); testRing.scale.setScalar(0.03); }
    probeRing.visible = m === "magnetic";
    if (probeRing.visible) { const s = pos(st.probe.x, st.probe.y); probeRing.position.set(s[0], s[1], s[2]); probeRing.scale.setScalar(0.03); }
    launchRing.visible = m === "sandbox";
    if (launchRing.visible) { const s = pos(st.box.launch.x, st.box.launch.y, r3 ? st.box.launch.z || 0 : 0); launchRing.position.set(s[0], s[1], s[2]); launchRing.scale.setScalar(0.035); }
    L.scale.visible = (m === "field" && (st.show.vectors || st.show.parts)) || m === "magnetic";
    if (L.scale.visible) L.scale.position.set(BENCH.cx + 0.3, PLANE_Y + 0.02, BENCH.cz + BENCH.areaD / 2 + 0.05);
    // test charge superposition arrows (E field) and net B at the probe
    if (m === "field") {
      const t = st.test, s = pos(t.x, t.y);
      if (st.show.parts && st.charges.length > 1) for (const c of st.charges) { const e = P.eFieldFrom(c, t.x, t.y), mg = Math.hypot(e.x, e.y); if (mg) arr.Et.add([s[0], s[1] + 0.004, s[2]], dirToScene(e), arrowMeters(mg, 300, 22, 70), 0.0014); }
      const E = P.eField(st.charges, t.x, t.y), mg = Math.hypot(E.x, E.y);
      if (mg) arr.Et.add([s[0], s[1] + 0.006, s[2]], dirToScene(E), arrowMeters(mg, 300, 22, 70), 0.0035);
    }
    if (m === "magnetic") {
      const s = pos(st.probe.x, st.probe.y), B = P.bField(st.wires, st.probe.x, st.probe.y), mg = Math.hypot(B.x, B.y);
      if (mg) arr.Bt.add([s[0], s[1] + 0.005, s[2]], dirToScene(B), arrowMeters(mg, 3e-6, 22, 70), 0.0035);
      const w = v.core.selWire();
      if (v.rhr && w) {
        const ws = pos(w.x, w.y), at = [ws[0], PLANE_Y + 0.12, ws[2]], up = w.I > 0 ? 1 : -1;
        const e3 = new THREE.Vector3(0, up, 0), e1 = new THREE.Vector3(1, 0, 0), e2 = new THREE.Vector3().crossVectors(e3, e1);
        tm.makeBasis(e1, e2, e3); tm.scale(ts.set(HS, HS, HS)); tm.setPosition(at[0], at[1], at[2]); handW.matrix.copy(tm); handW.matrixWorldNeedsUpdate = true; handW.visible = true;
        L.I.visible = true; L.I.position.set(at[0] - 0.12, at[1] + up * 0.1, at[2] + 0.08);   // beside the rod, lower and in front of the thumb, below the board
        // B beside the fist, from the same right-hand rule as wirePose(): thumb x r_perp (point on the +x side)
        const pose = wirePose(w, { x: w.x + 0.02, y: w.y, z: 0 }), cd = dirToScene(pose.curl);
        L.Bw.visible = true; L.Bw.position.set(at[0] + 0.046 + 0.08, at[1] + 0.01, at[2] + cd[2] * 0.03);   // 6+ cm past the B arrow
        arr.Bt.add([at[0] + 0.046, at[1], at[2]], cd, 0.035, 0.0025);
      }
    }
    // particles
    let trail = null;
    if (m === "cyclotron") {
      const c = v.core.cycState(), Bv = { x: 0, y: 0, z: st.cyc.dir * st.cyc.B }, pts = [];
      for (let i = 0; i < 48; i++) { const a0 = i / 48 * Math.PI * 2, a1 = (i + 0.5) / 48 * Math.PI * 2; pts.push([pos(c.r * Math.cos(a0), c.r * Math.sin(a0)), pos(c.r * Math.cos(a1), c.r * Math.sin(a1))]); }
      rib.I.set(pts);
      particle(v, c, c.P, Bv, null, false);
    } else if (m === "selector") {
      const s = st.selr, Pp = P.PARTICLES[s.part];
      if (!s.path) s.path = P.selectorPath(Pp, s.v, s.E, s.B);
      const pts = s.path.pts, tNow = v.reduced ? Infinity : (v.now - s.t0) / 1000 * SEL_SLOWMO, shown = pts.filter((p) => p.t <= tNow), last = shown[shown.length - 1] || pts[0];
      let vx = s.v, vy = 0; const k = shown.length;
      if (k > 1) { vx = last.x - shown[k - 2].x; vy = last.y - shown[k - 2].y; const l = Math.hypot(vx, vy) || 1; vx = vx / l * s.v; vy = vy / l * s.v; }
      const inside = last.x >= 0 && last.x <= P.SELECTOR.L;
      particle(v, { x: last.x, y: last.y, vx, vy }, Pp, { x: 0, y: 0, z: inside ? -s.B : 0 }, [shown.map((p) => pos(p.x, p.y))], false);
    } else if (m === "sandbox") {
      const b = st.box, Pp = P.PARTICLES[b.part], p = b.p;
      if (p) {
        const f = r3 && p.vz !== undefined ? v.core.boxFields3()(p.x, p.y, p.z) : null;
        const Bv = f ? { x: f.Bx, y: f.By, z: f.Bz } : { x: 0, y: 0, z: b.Bon ? b.Bdir * b.B : 0 };
        const tr = decimate(b.trail, v.fallback ? TRAIL_CAP_FALLBACK : TRAIL_CAP).map((q) => pos(q.x, q.y, r3 && q.z !== undefined ? q.z : 0));
        particle(v, p, Pp, Bv, [tr], Pp.q < 0);
      } else rib.I.set([]);
    } else rib.I.set([]);
    arr.I.end(); arr.F.end(); arr.Et.end(); arr.Bt.end();
    // knob bank: the mode's log sliders
    const ks = MODE_SLIDERS[m] || [], xs = ks.length === 4 ? KNOBS.xs : KNOBS.xs.slice(0, ks.length).map((x, i) => (i - (ks.length - 1) / 2) * 0.28);
    ks.forEach((k, i) => {
      const a = knobAngleFromStep(v.core.sliderStep(k)) - KNOB_SWEEP / 2;
      tq.setFromAxisAngle(Yup, -a); tm.compose(tp.set(xs[i], BENCH.top, KNOBS.z), tq, ts.set(1, 1, 1)); kit.knobs.setMatrixAt(i, tm); kit.ticks.setMatrixAt(i, tm);
    });
    kit.knobs.count = kit.ticks.count = ks.length; kit.knobs.instanceMatrix.needsUpdate = kit.ticks.instanceMatrix.needsUpdate = true;
    const kk = JSON.stringify([m, ks.map((k) => [k, v.core.sliderDisabled(k), v.core.sliderGet[k]()])]);
    if (kk !== knobKey) { knobKey = kk; paintApron(v.core, ks, xs); }
    stats.ribbonPoints = rib.E.points + rib.B.points + rib.I.points; stats.ribbonVertices = stats.ribbonPoints * 2;
    stats.arrows = Object.values(arr).reduce((s, a) => s + a.count, 0);
  }
  const knobX = [];
  function paintApron(core, ks, xs) {
    const g = kit.apronX, Wc = 1536, Hc = 144; knobX.length = 0;
    g.fillStyle = "#0b0c0f"; g.fillRect(0, 0, Wc, Hc); g.fillStyle = "#b87333"; g.fillRect(0, 0, Wc, 4);
    stats.apronClipped = [];
    const apronItems = ks.map((k, i) => {
      const cx = (xs[i] - BENCH.cx + 0.54) / 1.08 * Wc, dis = core.sliderDisabled(k);
      const val = dis ? "none" : k === "slowmo" ? P.fmt(core.sliderGet[k](), "s") : core.sliderFmt[k](core.sliderGet[k]());
      const text = SLIDER_LABEL[k] + " " + val;
      knobX.push(xs[i]);
      return { k, cx, dis, text };
    });
    // 84 px apron text is about 71 effective px. Long knob labels can overlap a neighbor or run off the apron.
    // Drop the font only as far as 67 px (still above 56 effective) and slide labels apart so each stays inside the apron.
    const gap = 18, margin = 10;
    let px = 84;
    const widthsAt = (size) => {
      g.font = FONT(size, 700);
      return apronItems.map((it) => g.measureText(it.text).width);
    };
    let widths = widthsAt(px);
    const fits = (ws) => ws.reduce((a, b) => a + b, 0) + gap * Math.max(0, ws.length - 1) + margin * 2 <= Wc;
    while (px > 67 && !fits(widths)) { px -= 1; widths = widthsAt(px); }
    const placed = apronItems.map((it, i) => ({ ...it, w: widths[i], x: it.cx }));
    for (let i = 0; i < placed.length; i++) {
      const half = placed[i].w / 2;
      placed[i].x = Math.min(Wc - margin - half, Math.max(margin + half, placed[i].x));
      if (i > 0) {
        const minX = placed[i - 1].x + placed[i - 1].w / 2 + gap + half;
        if (placed[i].x < minX) placed[i].x = minX;
      }
    }
    for (let i = placed.length - 1; i >= 0; i--) {
      const half = placed[i].w / 2;
      placed[i].x = Math.min(Wc - margin - half, Math.max(margin + half, placed[i].x));
      if (i < placed.length - 1) {
        const maxX = placed[i + 1].x - placed[i + 1].w / 2 - gap - half;
        if (placed[i].x > maxX) placed[i].x = maxX;
      }
    }
    g.font = FONT(px, 700); g.textAlign = "center"; g.textBaseline = "middle";
    for (const it of placed) {
      if (it.x - it.w / 2 < -0.5 || it.x + it.w / 2 > Wc + 0.5) stats.apronClipped.push(it.k);
      g.fillStyle = it.dis ? "#5b6472" : "#e8edf3";
      g.fillText(it.text, it.x, Hc / 2 + 2);
    }
    kit.apronTex.needsUpdate = true;
  }
  /** Ray hits on the movable parts, in priority order. Returns { kind, index?, point, distance }. */
  const ray = new THREE.Raycaster();
  function pick(origin, dir, opts = {}) {
    ray.set(origin, dir); ray.far = 4;
    const cand = [];
    const test = (obj, kind) => { if (!obj.visible) return; const h = ray.intersectObject(obj, false)[0]; if (h) cand.push({ kind, index: h.instanceId, point: h.point, distance: h.distance }); };
    test(charges, "charge"); test(testBead, "test"); test(testRing, "test"); test(probeRing, "probe"); test(launchRing, "launch"); test(rods, "wire"); test(kit.knobs, "knob");
    if (opts.card) test(card, "card");
    cand.sort((a, b) => a.distance - b.distance);
    return cand[0] || null;
  }
  function pickStage(origin, dir) { ray.set(origin, dir); const h = ray.intersectObject(kit.stage, false)[0]; return h ? h.point : null; }
  function setLevel({ fallback }) { linesKey = ""; stats.fallback = !!fallback; }
  function dispose() { for (const r of Object.values(rib)) r.dispose(); for (const a of Object.values(arr)) a.dispose(); for (const m of [charges, glyphs, rods, plugs, housings, needleN, needleS, kit.knobs, kit.ticks]) m.dispose(); for (const x of owned) x.dispose?.(); owned.clear(); }
  return {
    root, kit, update, pick, pickStage, setLevel, dispose, stats, labels: L, hands: { right: handR, left: handL, wire: handW }, card, terrain, knobX,
    parts: { charges, rods, testBead, probeRing, launchRing, bead, knobs: kit.knobs },
    ownedCount: () => owned.size,
    get mode() { return mode; }
  };
}
