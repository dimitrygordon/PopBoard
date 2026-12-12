// Ripple Tank VR scene: Illuminated Glass Tabletop Tank. Warm wood bench, clear acrylic tank on legs, a translucent
// blue-teal water surface, a white projection sheet under the tank painted by the desktop painter (rt-paint.js),
// a brass lamp, brass bobbers, white barriers in a rack, blocks, beaches, coral and gold overlays and theory ribbons.
// Everything is read from the shared simulation (rt-sim.js); nothing here steps the water.
import * as THREE from "../../vendor/three/three.module.min.js";
import { TANK_CM, WALL_X, BLOCK_CM, MAX_SOURCES, wallRects, analyze, wavelength } from "../rt-model.js";
import { paintField, buildPalette } from "../rt-paint.js?v=20261212c";
import * as C from "./rv-core.js?v=20261212c";
import { drawPlaque } from "./rv-panel.js?v=20261212c";

export const SEG_X = 100, SEG_Z = 70;          // water vertices (about 13,700 triangles)
export const FALLBACK_SEG = [70, 50];          // fallback ladder step 2
const S = C.K / 100;                            // metres per sim cm at the default scale
const TW = TANK_CM * S;                         // 0.60 m
const WATER_LY = C.LEG_H + C.BASE_T + C.WATER_DEPTH; // water level above the bench top
const PAL = { wood: 0xa8794a, metal: 0x2a2d33, acrylic: 0xeaf6ff, water: 0x28a6b8, crest: 0xbff3f7, sheet: 0xf6f4ee, lamp: 0xfff0d0, brass: 0xc9a24a, plastic: 0xf2f2ee, beach: 0x8fb7b0 };
// The overlay texture holds two smooth strengths (R coral nodal, G gold antinodal) computed from the desktop nodal rule by
// C.overlayStrength and C.smoothMask; the film over the water adds them as light, the sheet mixes them into the paper colours.

/** Canvas card texture without mipmaps (cards are seen at or above 1:1), so its memory is exactly w x h x 4 (C.TEX). */
export function canvasTex([w, h]) {
  const cv = document.createElement("canvas"); cv.width = w; cv.height = h; const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.magFilter = THREE.LinearFilter; return { cv, t };
}
// Catmull-Rom bicubic read of a grid texture in 9 bilinear taps: silky edges from a 150 x 105 grid (a plain bilinear read shows cell steps)
const CR_GLSL = [
  "vec4 sampleCR(sampler2D tex, vec2 uv) {",
  "  vec2 sz = vec2(textureSize(tex, 0)); vec2 pos = uv * sz; vec2 c = floor(pos - 0.5) + 0.5; vec2 f = pos - c;",
  "  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f)); vec2 w1 = 1.0 + f * f * (-2.5 + 1.5 * f); vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f)); vec2 w3 = f * f * (-0.5 + 0.5 * f);",
  "  vec2 w12 = w1 + w2; vec2 t0 = (c - 1.0) / sz, t12 = (c + w2 / w12) / sz, t3 = (c + 2.0) / sz;",
  "  return texture2D(tex, vec2(t0.x, t0.y)) * w0.x * w0.y + texture2D(tex, vec2(t12.x, t0.y)) * w12.x * w0.y + texture2D(tex, vec2(t3.x, t0.y)) * w3.x * w0.y",
  "    + texture2D(tex, vec2(t0.x, t12.y)) * w0.x * w12.y + texture2D(tex, vec2(t12.x, t12.y)) * w12.x * w12.y + texture2D(tex, vec2(t3.x, t12.y)) * w3.x * w12.y",
  "    + texture2D(tex, vec2(t0.x, t3.y)) * w0.x * w3.y + texture2D(tex, vec2(t12.x, t3.y)) * w12.x * w3.y + texture2D(tex, vec2(t3.x, t3.y)) * w3.x * w3.y;",
  "}"
].join("\n");
const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0, ...o });

export function buildScene(renderer, { H = TANK_CM * 0.7 } = {}) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0d0f12);
  const TD = H * S;                                // tank inner depth, 0.42 m
  const app = new THREE.Group(); scene.add(app);   // everything on the bench (moves with Table height)
  const tank = new THREE.Group(); tank.position.set(0, C.BENCH.top, C.BENCH.z); app.add(tank);
  const state = { slow: false, seg: [SEG_X, SEG_Z], overlayEvery: 4, frame: 0, uploads: 0, gridKey: "", goldCells: 0 };

  // ---------- room and lights ----------
  const floor = new THREE.Mesh(new THREE.CircleGeometry(3, 32).rotateX(-Math.PI / 2), std(0x16191d, { roughness: 1 })); scene.add(floor);
  scene.add(new THREE.HemisphereLight(0x9fb4c8, 0x2a2118, 0.55));
  const LAMP_H = 0.4; // lamp head height above the bench top
  const sun = new THREE.DirectionalLight(PAL.lamp, 1.6);
  app.add(sun, sun.target);

  // ---------- bench ----------
  // a lab bench: six oiled planks with thin dark seams on a dark core, an apron, square legs and a low stretcher
  const m4 = new THREE.Matrix4(), NPL = 6, plD = C.BENCH.d / NPL;
  const core = new THREE.Mesh(new THREE.BoxGeometry(C.BENCH.w - 0.01, 0.034, C.BENCH.d - 0.01), std(0x3a2616, { roughness: 0.9 }));
  core.position.set(0, C.BENCH.top - 0.021, C.BENCH.z); app.add(core);
  const planks = new THREE.InstancedMesh(new THREE.BoxGeometry(C.BENCH.w, 0.036, plD - 0.004), std(0xffffff, { roughness: 0.55 }), NPL);
  const woodTones = [0xa8794a, 0x9c6e42, 0xb08251, 0xa27447, 0xad7d4c, 0x98693f], tc = new THREE.Color();
  for (let i = 0; i < NPL; i++) { planks.setMatrixAt(i, m4.makeTranslation(0, C.BENCH.top - 0.018, C.BENCH.z - C.BENCH.d / 2 + plD * (i + 0.5))); planks.setColorAt(i, tc.set(woodTones[i])); }
  app.add(planks);
  const darkWood = std(0x5a3b22, { roughness: 0.75 }), LEG = C.BENCH.top - 0.036;
  const frameParts = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), darkWood, 9), q0 = new THREE.Quaternion();
  const part = (i, x, y, z, w, h, d) => frameParts.setMatrixAt(i, m4.compose(new THREE.Vector3(x, y, C.BENCH.z + z), q0, new THREE.Vector3(w, h, d)));
  [[-0.74, -0.34], [0.74, -0.34], [-0.74, 0.34], [0.74, 0.34]].forEach(([x, z], i) => part(i, x, LEG / 2, z, 0.055, LEG, 0.055));
  part(4, 0, LEG - 0.045, -0.36, 1.44, 0.08, 0.03); part(5, 0, LEG - 0.045, 0.36, 1.44, 0.08, 0.03);   // apron
  part(6, -0.74, LEG - 0.045, 0, 0.03, 0.08, 0.64); part(7, 0.74, LEG - 0.045, 0, 0.03, 0.08, 0.64);
  part(8, 0, 0.14, 0, 1.44, 0.03, 0.04);                                                                // stretcher
  app.add(frameParts);
  // warm pool of lamp light on the bench around the sheet (baked radial texture)
  const pool = (() => { const { cv, t } = canvasTex(C.TEX.pool), g = cv.getContext("2d"), gr = g.createRadialGradient(64, 64, 10, 64, 64, 64); gr.addColorStop(0, "rgba(255,236,200,0.55)"); gr.addColorStop(0.6, "rgba(255,226,180,0.18)"); gr.addColorStop(1, "rgba(255,220,170,0)"); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); return t; })();
  const poolMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.78).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: pool, transparent: true, depthWrite: false, toneMapped: false }));
  poolMesh.position.set(0, 0.001, 0); tank.add(poolMesh);

  // ---------- projection sheet (the star): desktop painter output + optional cosmetic sharpening ----------
  // the sheet is wider than the tank (0.84 x 0.60 m, set 2 cm toward the viewer) so the lit paper frames the pattern;
  // texture coordinates come from the tank-local position, so the pattern stays exactly under the water
  const SHEET_W = 0.84, SHEET_D = 0.6, SHEET_Z = 0.02;
  const sheetU = { map: { value: null }, texel: { value: new THREE.Vector2(1 / 150, 1 / 105) }, sharpen: { value: 1 }, tankSize: { value: new THREE.Vector2(TW, TD) }, paper: { value: new THREE.Color(0xf6f4ee) },
    tintMap: { value: null }, tintOn: { value: 0 }, nodeAmt: { value: 0.6 }, goldAmt: { value: 0.4 }, cCoral: { value: new THREE.Color(C.CORAL) }, cGold: { value: new THREE.Color(C.GOLD) } };
  const sheetMat = new THREE.ShaderMaterial({
    uniforms: sheetU, toneMapped: false,
    vertexShader: "varying vec2 vUv; varying vec2 vTank; void main(){ vUv = uv; vTank = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: [
      "uniform sampler2D map; uniform sampler2D tintMap; uniform vec3 cCoral; uniform vec3 cGold; uniform float tintOn; uniform float nodeAmt; uniform float goldAmt;",
      "uniform vec2 texel; uniform float sharpen; uniform vec2 tankSize; uniform vec3 paper; varying vec2 vUv; varying vec2 vTank;",
      CR_GLSL,
      "void main(){",
      "  vec2 t = vTank / tankSize + 0.5;", // row 0 = far edge (sim Y = 0), as the desktop
      "  if (t.x < 0.0 || t.x > 1.0 || t.y < 0.0 || t.y > 1.0) { float e = max(abs(vUv.x - 0.5), abs(vUv.y - 0.5)) * 2.0; gl_FragColor = vec4(paper * (1.0 - 0.14 * e * e), 1.0); }",
      "  else {",
      "    vec3 c = max(sampleCR(map, t).rgb, 0.0);",
      "    vec3 a = texture2D(map, t + vec2(texel.x, 0.0)).rgb, b = texture2D(map, t - vec2(texel.x, 0.0)).rgb, d = texture2D(map, t + vec2(0.0, texel.y)).rgb, e = texture2D(map, t - vec2(0.0, texel.y)).rgb;",
      // unsharp mask, clamped to the local min and max so it never exceeds the palette's contrast cap
      "    vec3 s = c + sharpen * (c - 0.25 * (a + b + d + e));",
      "    vec3 lo = min(min(min(a, b), min(d, e)), c), hi = max(max(max(a, b), max(d, e)), c);",
      "    vec3 o = clamp(s, lo, hi);",
      "    if (tintOn > 0.5) { vec4 tn = clamp(texture2D(tintMap, t), 0.0, 1.0); o = mix(o, cCoral, tn.r * nodeAmt); o = mix(o, cGold, tn.g * goldAmt); }",
      "    gl_FragColor = vec4(o, 1.0);",
      "  }",
      "  #include <colorspace_fragment>",
      "}"
    ].join("\n")
  });
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(SHEET_W, SHEET_D).rotateX(-Math.PI / 2).translate(0, 0, SHEET_Z), sheetMat);
  sheet.position.y = 0.002; tank.add(sheet);

  // ---------- tank: acrylic shell, edges, legs ----------
  const TH = 0.05, oW = TW + 2 * C.WALL_T, oD = TD + 2 * C.WALL_T;
  const glass = new THREE.Mesh(new THREE.BoxGeometry(oW, TH, oD), new THREE.MeshStandardMaterial({ color: PAL.acrylic, transparent: true, opacity: 0.12, roughness: 0.05, depthWrite: false, side: THREE.DoubleSide }));
  glass.position.y = C.LEG_H + TH / 2; glass.renderOrder = 3; tank.add(glass);
  const edgeGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(oW, TH, oD)), edges = new THREE.LineSegments(edgeGeo, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 }));
  edges.position.copy(glass.position); tank.add(edges);
  const innerEdges = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(TW, TH - C.BASE_T, TD)), new THREE.LineBasicMaterial({ color: 0xdff4ff, transparent: true, opacity: 0.35 }));
  innerEdges.position.set(0, C.LEG_H + C.BASE_T + (TH - C.BASE_T) / 2, 0); tank.add(innerEdges);
  // meniscus line at the water level
  const men = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => new THREE.Vector3(a * TW / 2, WATER_LY, b * TD / 2))), new THREE.LineBasicMaterial({ color: PAL.crest, transparent: true, opacity: 0.8 }));
  tank.add(men);
  // stand: a thin brushed frame just outside the glass, legs at its outer corners (never inside the water in top view)
  const standMat = std(0x8d939b, { metalness: 0.7, roughness: 0.35 }), FR = 0.012, fW = oW + 2 * FR, fD = oD + 2 * FR;
  const stand = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), standMat, 8); stand.frustumCulled = false;
  [[0, -fD / 2 + FR / 2, fW, FR], [0, fD / 2 - FR / 2, fW, FR], [-fW / 2 + FR / 2, 0, FR, fD], [fW / 2 - FR / 2, 0, FR, fD]].forEach(([x, z, w, d], i) => stand.setMatrixAt(i, m4.compose(new THREE.Vector3(x, C.LEG_H - 0.004, z), new THREE.Quaternion(), new THREE.Vector3(w, 0.008, d))));
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b], i) => stand.setMatrixAt(4 + i, m4.compose(new THREE.Vector3(a * (fW / 2 - FR / 2), (C.LEG_H - 0.008) / 2, b * (fD / 2 - FR / 2)), new THREE.Quaternion(), new THREE.Vector3(FR, C.LEG_H - 0.008, FR))));
  tank.add(stand);

  // ---------- water surface ----------
  let water = null, wPos = null, wNrm = null, wCol = null, wH = null, map = null;
  const cWater = new THREE.Color(PAL.water), cCrest = new THREE.Color(PAL.crest);
  const waterMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, transparent: true, opacity: 0.42, roughness: 0.14, metalness: 0, depthWrite: false });
  function makeWater(sx, sz) {
    if (water) { tank.remove(water); water.geometry.dispose(); }
    const geo = new THREE.PlaneGeometry(TW, TD, sx - 1, sz - 1).rotateX(-Math.PI / 2);
    const n = sx * sz; geo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    water = new THREE.Mesh(geo, waterMat); water.position.y = WATER_LY; water.renderOrder = 2; tank.add(water);
    wPos = geo.attributes.position; wNrm = geo.attributes.normal; wCol = geo.attributes.color; wH = new Float32Array(n);
    wPos.setUsage(THREE.DynamicDrawUsage); wNrm.setUsage(THREE.DynamicDrawUsage); wCol.setUsage(THREE.DynamicDrawUsage);
    state.seg = [sx, sz]; map = null;
  }
  makeWater(SEG_X, SEG_Z);
  /** Vertex -> grid sample map for the current grid (bilinear weights), rebuilt only when the grid or mesh size changes. */
  function sampleMap(g, Hh) {
    const [sx, sz] = state.seg, n = sx * sz, i0 = new Int32Array(n), fx = new Float32Array(n), fz = new Float32Array(n);
    for (let iz = 0; iz < sz; iz++) for (let ix = 0; ix < sx; ix++) {
      const v = iz * sx + ix, gx = (ix / (sx - 1)) * (g.nx - 1), gz = (iz / (sz - 1)) * (g.ny - 1);
      const a = Math.min(g.nx - 2, Math.floor(gx)), b = Math.min(g.ny - 2, Math.floor(gz));
      i0[v] = b * g.nx + a; fx[v] = gx - a; fz[v] = gz - b;
    }
    return { i0, fx, fz, nx: g.nx, ny: g.ny, seg: sx };
  }

  // ---------- beaches (sloped wedges over the sponge border) ----------
  const beachMat = std(PAL.beach, { roughness: 0.85, transparent: true, opacity: 0.9 });
  let beach = null;
  function makeBeach(nx) {
    if (beach) { tank.remove(beach); beach.geometry.dispose(); }
    const w = C.beachCm(nx) * S, y0 = C.LEG_H + C.BASE_T + 0.001, y1 = WATER_LY - 0.002, x = TW / 2, z = TD / 2;
    const P = [], quad = (a, b, c, d) => P.push(...a, ...b, ...c, ...a, ...c, ...d);
    // each side: outer edge high (y1) at the wall, inner edge low (y0) at the sponge line
    quad([-x, y1, -z], [x, y1, -z], [x - w, y0, -z + w], [-x + w, y0, -z + w]);
    quad([x, y1, z], [-x, y1, z], [-x + w, y0, z - w], [x - w, y0, z - w]);
    quad([-x, y1, z], [-x, y1, -z], [-x + w, y0, -z + w], [-x + w, y0, z - w]);
    quad([x, y1, -z], [x, y1, z], [x - w, y0, z - w], [x - w, y0, -z + w]);
    const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); geo.computeVertexNormals();
    beach = new THREE.Mesh(geo, beachMat); beach.renderOrder = 1; tank.add(beach); state.beachW = w;
  }

  // ---------- overlays: film above the water and theory ribbons ----------
  const filmMat = new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, opacity: 0.9 });
  const filmU = { filmCoral: { value: new THREE.Color(C.CORAL) }, filmGold: { value: new THREE.Color(C.GOLD) } };
  filmMat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, filmU);
    sh.fragmentShader = sh.fragmentShader.replace("void main() {", "uniform vec3 filmCoral; uniform vec3 filmGold;\nvoid main() {").replace("#include <map_fragment>", "vec4 ov = clamp(texture2D(map, vMapUv), 0.0, 1.0); diffuseColor.rgb *= filmCoral * ov.r + filmGold * (0.8 * ov.g);");
  };
  const film = new THREE.Mesh(new THREE.PlaneGeometry(TW, TD).rotateX(-Math.PI / 2), filmMat); film.position.y = WATER_LY + 0.007; film.renderOrder = 4; film.visible = false; tank.add(film);
  { const uv = film.geometry.attributes.uv; for (let i = 1; i < uv.array.length; i += 2) uv.array[i] = 1 - uv.array[i]; uv.needsUpdate = true; } // texture row 0 = far edge, as on the sheet
  const RIB_MAX = 24 * 96 * 6;
  const ribGeo = new THREE.BufferGeometry(); ribGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(RIB_MAX * 3), 3)); ribGeo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(RIB_MAX * 3), 3)); ribGeo.setDrawRange(0, 0);
  const ribbons = new THREE.Mesh(ribGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, toneMapped: false, transparent: true, opacity: 0.95, depthWrite: false }));
  ribbons.position.y = WATER_LY + 0.012; ribbons.renderOrder = 5; ribbons.frustumCulled = false; tank.add(ribbons);
  function buildRibbons(st) {
    const th = C.theoryCurves(st, H), pos = ribGeo.attributes.position.array, col = ribGeo.attributes.color.array;
    const gold = new THREE.Color(C.GOLD), coral = new THREE.Color(C.CORAL), hw = 0.00075 / S; // 1.5 mm wide, in sim cm
    let v = 0;
    for (const c of th.curves) for (const line of c.lines) for (let i = 0; i + 1 < line.length && v + 6 <= RIB_MAX; i++) {
      const [x0, y0] = line[i], [x1, y1] = line[i + 1], dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1, ox = (-dy / L) * hw, oy = (dx / L) * hw;
      const pts = [[x0 + ox, y0 + oy], [x1 + ox, y1 + oy], [x1 - ox, y1 - oy], [x0 + ox, y0 + oy], [x1 - ox, y1 - oy], [x0 - ox, y0 - oy]], cc = c.type === "antinodal" ? gold : coral;
      for (const [X, Y] of pts) { pos[v * 3] = (X - TANK_CM / 2) * S; pos[v * 3 + 1] = 0; pos[v * 3 + 2] = (Y - H / 2) * S; col[v * 3] = cc.r; col[v * 3 + 1] = cc.g; col[v * 3 + 2] = cc.b; v++; }
    }
    ribGeo.setDrawRange(0, v); ribGeo.attributes.position.needsUpdate = true; ribGeo.attributes.color.needsUpdate = true;
    state.theory = { kind: th.kind, curves: th.curves.length, anti: th.curves.filter((c) => c.type === "antinodal").length, nodal: th.curves.filter((c) => c.type === "nodal").length };
  }

  // ---------- barrier in the slot, rack, blocks ----------
  // barrier slabs: bright white tops so the physical slits read clearly from above; dark brass is kept for small hardware
  const slabMat = std(0xffffff, { roughness: 0.7, emissive: 0x7a7a74 }), brassMat = std(PAL.brass, { metalness: 0.75, roughness: 0.32 }), darkBrass = std(0x8a6d2b, { metalness: 0.6, roughness: 0.45 });
  const BAR_H = 0.034, unitBox = new THREE.BoxGeometry(1, 1, 1);
  const slot = new THREE.InstancedMesh(unitBox, slabMat, 3); slot.count = 0; slot.frustumCulled = false; tank.add(slot);
  const slotX = (WALL_X + 0.4 - TANK_CM / 2) * S, slabY = C.LEG_H + C.BASE_T + BAR_H / 2;
  // the slot: two small dark-brass clips on the tank rim only (no bar across the water)
  const slotClips = new THREE.InstancedMesh(new THREE.BoxGeometry(0.014, 0.012, 0.012), darkBrass, 2);
  [-1, 1].forEach((b, i) => slotClips.setMatrixAt(i, m4.makeTranslation(slotX, C.LEG_H + 0.05, b * (oD / 2 + 0.004)))); tank.add(slotClips);
  function fillSlabs(mesh, kind, st, place) {
    const rects = kind === "none" ? [] : wallRects({ ...st, barrier: kind }, H);
    mesh.count = rects.length;
    rects.forEach((r, i) => { const w = (r.x1 - r.x0) * S, d = (r.y1 - r.y0) * S, cz = ((r.y0 + r.y1) / 2 - H / 2) * S; mesh.setMatrixAt(i, place(w, d, cz)); });
    mesh.instanceMatrix.needsUpdate = true;
    return rects;
  }
  // rack: two upright frames at the bench's right end (single slit, double slit)
  const rack = new THREE.Group(); rack.position.set(0.64, C.BENCH.top, C.BENCH.z - 0.19); app.add(rack);
  // walnut block with two dark-brass grooves; each frame has a dark-brass handle so it reads as something to pick up
  const rackBase = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.022, 0.5), std(0x5a3b22, { roughness: 0.6 })); rackBase.position.y = 0.011; rack.add(rackBase);
  const grooves = new THREE.InstancedMesh(new THREE.BoxGeometry(0.012, 0.004, 0.46), darkBrass, 2);
  [-0.035, 0.035].forEach((x, i) => grooves.setMatrixAt(i, m4.makeTranslation(x, 0.023, 0))); rack.add(grooves);
  const frames = {};
  for (const [kind, dx] of [["one", -0.035], ["two", 0.035]]) {
    const grp = new THREE.Group(), slabs = Object.assign(new THREE.InstancedMesh(unitBox, slabMat, 3), { frustumCulled: false }), rail = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.008, 0.12), darkBrass);
    rail.position.y = BAR_H + 0.006; grp.add(slabs, rail); grp.userData = { kind, home: new THREE.Vector3(dx, 0.02, 0) }; grp.position.copy(grp.userData.home);
    rack.add(grp); frames[kind] = { grp, slabs };
  }
  const blocks = new THREE.InstancedMesh(new THREE.BoxGeometry(BLOCK_CM * S, 0.03, BLOCK_CM * S), slabMat, 200); blocks.count = 0; blocks.frustumCulled = false; tank.add(blocks);

  // ---------- bobbers, tray, straight bar, cork, gauge ----------
  const bobGeo = new THREE.SphereGeometry(0.012, 16, 12), stemGeo = new THREE.CylinderGeometry(0.0018, 0.0018, 0.05, 6);
  const bobs = new THREE.InstancedMesh(bobGeo, brassMat, 2 * MAX_SOURCES), stems = new THREE.InstancedMesh(stemGeo, brassMat, 2 * MAX_SOURCES);
  bobs.frustumCulled = stems.frustumCulled = false; tank.add(bobs, stems);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.016, 0.002, 6, 24).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: C.CORAL, toneMapped: false })); ring.visible = false; tank.add(ring);
  const trayPos = new THREE.Vector3(TW / 2 + 0.13, 0.012, TD / 2 + 0.03);
  const tray = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.008, 0.12), brassMat); tray.position.copy(trayPos).setY(0.004); tank.add(tray);
  const traySpot = (k) => new THREE.Vector3(trayPos.x + (k % 2 ? 0.022 : -0.022), 0.02, trayPos.z + (k < 2 ? -0.03 : 0.03));
  const bar = new THREE.Mesh(new THREE.BoxGeometry(0.8 * S, 0.012, TD - 0.03), darkBrass); // dark brass: never mistaken for a gold line tank.add(bar);
  const cork = new THREE.Mesh(new THREE.SphereGeometry(0.006, 12, 8), std(0xd8b98a, { roughness: 0.9 })); cork.visible = false; tank.add(cork);
  const CORK_SIM = { x: 30, y: H / 2 + 3 };
  const gauge = new THREE.InstancedMesh(unitBox, brassMat, 3); gauge.frustumCulled = false; tank.add(gauge);

  // ---------- lamp, knob, plaques ----------
  // an architect lamp at the back-left corner: weighted base, pole, arm, and a brass-rimmed shade tilted at the tank.
  // The head sits off to the side, so a camera straight above the water never has it in view.
  const metal = std(PAL.metal, { metalness: 0.55, roughness: 0.42 });
  const LB = new THREE.Vector3(-TW / 2 - 0.32, 0, -TD / 2 - 0.15), LH = new THREE.Vector3(-0.5, LAMP_H, -0.28), LT = new THREE.Vector3(0, WATER_LY, 0);
  const lampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.022, 24), metal); lampBase.position.copy(LB).setY(0.011); tank.add(lampBase);
  const top = LB.clone().setY(LAMP_H + 0.06);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, top.y, 12), metal); pole.position.copy(LB).setY(top.y / 2); tank.add(pole);
  const joint = new THREE.Mesh(new THREE.SphereGeometry(0.016, 14, 10), brassMat); joint.position.copy(top); tank.add(joint);
  const armLen = top.distanceTo(LH), arm = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, armLen, 10), metal);
  arm.position.copy(top).add(LH).multiplyScalar(0.5); arm.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), LH.clone().sub(top).normalize()); tank.add(arm);
  const head = new THREE.Group(); head.position.copy(LH); head.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), LT.clone().sub(LH).normalize()); tank.add(head);
  const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.075, 0.09, 28, 1, true), std(0x1f3a32, { metalness: 0.45, roughness: 0.4, side: THREE.FrontSide })); head.add(shade);
  const shadeIn = new THREE.Mesh(new THREE.CylinderGeometry(0.029, 0.074, 0.088, 28, 1, true), new THREE.MeshBasicMaterial({ color: 0xffd9a0, side: THREE.BackSide, toneMapped: false })); head.add(shadeIn);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.03, 0.02, 20), brassMat); cap.position.y = 0.055; head.add(cap);
  const lampRing = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.005, 8, 32).rotateX(Math.PI / 2), brassMat); lampRing.position.y = -0.045; head.add(lampRing);
  const bulb = new THREE.Mesh(new THREE.CircleGeometry(0.068, 28).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xfff3da, toneMapped: false, side: THREE.DoubleSide })); bulb.position.y = -0.03; head.add(bulb);
  const shaftLen = LH.distanceTo(LT) - 0.06;
  const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.3, shaftLen, 32, 1, true), new THREE.MeshBasicMaterial({ color: PAL.lamp, transparent: true, opacity: 0.02, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
  cone.position.y = -0.045 - shaftLen / 2; cone.renderOrder = 6; head.add(cone);
  sun.position.copy(LH).add(tank.position); sun.target.position.copy(LT).add(tank.position);
  // frequency knob on its own small brass-trimmed base at the front left, with a pointer
  const knob = new THREE.Group(); knob.position.set(-TW / 2 - 0.17, 0.02, 0.07); tank.add(knob);
  const knobBody = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.025, 0.028, 24), brassMat); knobBody.position.y = 0.014; knob.add(knobBody);
  const notch = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.004, 0.02), metal); notch.position.set(0, 0.029, -0.01); knobBody.add(notch);
  const knobBase = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.004, 24), metal); knob.add(knobBase);
  const knobFoot = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.02, 24), std(0x5a3b22, { roughness: 0.6 })); knobFoot.position.y = -0.01; knob.add(knobFoot);
  // plaques: 64 and 56 px text on a 384 x 192 card (same text density as the console)
  const fPlaque = canvasTex(C.TEX.plaque), fPl = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.06), new THREE.MeshBasicMaterial({ map: fPlaque.t, transparent: true, toneMapped: false }));
  fPl.position.set(knob.position.x, 0.045, knob.position.z + 0.1); fPl.rotation.x = -0.75; tank.add(fPl);
  // front placard on the bench edge: two 56 px lines
  const card = canvasTex(C.TEX.card), cardMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.42 * C.TEX.card[1] / C.TEX.card[0]), new THREE.MeshBasicMaterial({ map: card.t, transparent: true, toneMapped: false }));
  cardMesh.position.set(0, 0.005, C.BENCH.d / 2 - 0.046); cardMesh.renderOrder = 1; cardMesh.rotation.x = -Math.PI / 2; tank.add(cardMesh);
  drawPlaque(card.cv.getContext("2d"), C.TEX.card[0], C.TEX.card[1], [{ text: "Heights exaggerated.", size: 56, weight: 700, color: "#f3ead6" }, { text: "Sloped edges absorb waves.", size: 56, weight: 700, color: "#f3ead6" }]); card.t.needsUpdate = true;

  // ---------- textures painted from the grid ----------
  let sheetTex = null, filmTex = null, px = null, fsm = null, bufs = null, sheetPal = C.sheetPalette(false), sheetPalPlain = { ...sheetPal, nodeMax: 0 }, gentle = null;
  function ensureGrid(g) {
    const key = g.nx + "x" + g.ny;
    if (key === state.gridKey) return;
    state.gridKey = key;
    if (sheetTex) sheetTex.dispose(); if (filmTex) filmTex.dispose();
    const mk = () => { const buf = new Uint32Array(g.nx * g.ny), t = new THREE.DataTexture(new Uint8Array(buf.buffer), g.nx, g.ny, THREE.RGBAFormat, THREE.UnsignedByteType); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; t.needsUpdate = true; return [buf, t]; };
    [px, sheetTex] = mk(); [fsm, filmTex] = mk(); filmTex.colorSpace = THREE.NoColorSpace; // strengths, not colours
    sheetU.map.value = sheetTex; sheetU.tintMap.value = filmTex; sheetU.texel.value.set(1 / g.nx, 1 / g.ny);
    filmMat.map = filmTex; filmTex.flipY = false; filmMat.needsUpdate = true;
    bufs = C.overlayBuffers(g.nx * g.ny); map = null; makeBeach(g.nx);
  }

  // ---------- per-config rebuild ----------
  let cfgKey = "";
  function config(st, view) {
    const key = JSON.stringify([st.barrier, st.a, st.d, st.line, st.f, st.blocks.length, st.sources.map((p) => [p.x, p.y]), view.carryBarrier, view.math]);
    if (key === cfgKey) return; cfgKey = key;
    const inSlot = view.carryBarrier && view.carryBarrier === st.barrier ? "none" : st.barrier;
    fillSlabs(slot, inSlot, st, (w, d, cz) => m4.compose(new THREE.Vector3(slotX, slabY, cz), new THREE.Quaternion(), new THREE.Vector3(w, BAR_H, d)));
    for (const kind of ["one", "two"]) {
      const f = frames[kind];
      fillSlabs(f.slabs, kind, st, (w, d, cz) => m4.compose(new THREE.Vector3(0, BAR_H / 2, cz), new THREE.Quaternion(), new THREE.Vector3(0.8 * S, BAR_H, d)));
      f.grp.visible = st.barrier !== kind || view.carryBarrier === kind;
    }
    blocks.count = st.blocks.length;
    st.blocks.forEach((b, i) => blocks.setMatrixAt(i, m4.makeTranslation((b.x - TANK_CM / 2) * S, C.LEG_H + C.BASE_T + 0.015, (b.y - H / 2) * S)));
    blocks.instanceMatrix.needsUpdate = true;
    const lam = wavelength(st.f) * S, gz = TD / 2 + 0.02; // brass wavelength gauge on the near rim
    [[(-TW / 2 + 0.02) + lam / 2, gz, lam, 0.003], [-TW / 2 + 0.02, gz - 0.006, 0.003, 0.012], [-TW / 2 + 0.02 + lam, gz - 0.006, 0.003, 0.012]].forEach(([x, z, w, d], i) => gauge.setMatrixAt(i, m4.compose(new THREE.Vector3(x, C.LEG_H + 0.052, z), new THREE.Quaternion(), new THREE.Vector3(w, 0.004, d))));
    gauge.instanceMatrix.needsUpdate = true;
    const lx = (1.5 - TANK_CM / 2) * S;
    bar.position.set(lx, st.line ? WATER_LY + 0.004 : WATER_LY + 0.04, 0); bar.rotation.z = st.line ? 0 : 0.5;
    drawPlaque(fPlaque.cv.getContext("2d"), C.TEX.plaque[0], C.TEX.plaque[1], [{ text: (Math.round(st.f * 10) / 10).toFixed(1) + "\u00a0Hz", size: 64 }, { text: "\u03bb\u00a0=\u00a0" + (Math.round(wavelength(st.f) * 10) / 10).toFixed(1) + "\u00a0cm", size: 56, color: "#f3ead6" }]);
    fPlaque.t.needsUpdate = true;
    knobBody.rotation.y = -C.knobAngle(st.f);
    buildRibbons(st);
  }

  // ---------- per-frame ----------
  const q = new THREE.Quaternion(), v3 = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  function update(sim, view, painted) {
    const st = sim.st, g = sim.g;
    ensureGrid(g);
    if (gentle !== !!view.gentle) { gentle = !!view.gentle; sheetPal = C.sheetPalette(gentle); sheetPalPlain = { ...sheetPal, nodeMax: 0 }; sheetU.nodeAmt.value = sheetPal.nodeMax; painted = true; }
    sheetU.sharpen.value = view.sharpen;
    config(st, view);
    const k = view.tankTrue ? 1 / C.K : 1; tank.scale.setScalar(k);
    app.position.y = view.tableOffset || 0;
    const gate = C.antinodalGate(st), wantFilm = st.nodal || (view.anti && gate);
    if (painted) {
      state.frame++;
      const overlayDue = state.frame % (state.slow ? 2 * state.overlayEvery : state.overlayEvery) === 0;
      if (view.anti && gate && (overlayDue || !state.goldFresh)) { state.goldCells = C.antinodalMask(g, st, H, sim.cell, bufs); C.smoothMask(bufs.mask, bufs.sm, bufs.smt, g.nx, g.ny, bufs.wt, C.GOLD_SOFT); state.goldFresh = true; }
      else if (!view.anti || !gate) { if (state.goldCells) { bufs.mask.fill(0); bufs.sm.fill(0); state.goldCells = 0; } state.goldFresh = false; }
      paintField(px, g, sheetPalPlain, sim.gain, st.nodal, sim.avgRef, sim.behind); // no tint in the paint: coral and gold are mixed in the shader
      sheetTex.needsUpdate = true; state.uploads++;
      if (wantFilm && overlayDue) {
        const ns = C.overlayStrength(g, sim.avgRef, sim.behind, st.nodal, bufs), gs = bufs.sm;
        for (let k = 0; k < fsm.length; k++) fsm[k] = ((255 << 24) | ((gs[k] * 255 + 0.5) << 8) | (ns[k] * 255 + 0.5)) >>> 0;
        filmTex.needsUpdate = true;
      }
      updateWater(sim);
    }
    film.visible = wantFilm; sheetU.tintOn.value = wantFilm ? 1 : 0;
    ribbons.visible = !!view.math && !!state.theory && state.theory.curves > 0;
    filmMat.opacity = ribbons.visible ? 0.36 : 0.9; // the theory lines lead when Show math is on; the measured film steps back
    // bobbers: in the tank they bob with the drive value; spare ones wait in the tray
    const drive = sim.drive(), bobY = WATER_LY + 0.006 + drive * C.BOB_MM / 1000;
    let n = 0;
    st.sources.forEach((p, i) => {
      const c = view.carry && view.carry.k === "bobber" && view.carry.i === i && view.carry.local ? view.carry.local : null;
      v3.set(c ? c[0] : (p.x - TANK_CM / 2) * S, c ? c[1] : bobY, c ? c[2] : (p.y - H / 2) * S);
      bobs.setMatrixAt(n, m4.compose(v3, q, one)); stems.setMatrixAt(n, m4.makeTranslation(v3.x, v3.y + 0.03, v3.z)); n++;
    });
    const spare = C.trayCount(st) - (view.carry && view.carry.k === "bobber" && view.carry.i < 0 ? 1 : 0);
    for (let s = 0; s < spare; s++) { const t = traySpot(s); bobs.setMatrixAt(n, m4.compose(t, q, one)); stems.setMatrixAt(n, m4.makeTranslation(t.x, t.y + 0.03, t.z)); n++; }
    if (view.carry && view.carry.k === "bobber" && view.carry.i < 0 && view.carry.local) { const c = view.carry.local; v3.set(c[0], c[1], c[2]); bobs.setMatrixAt(n, m4.compose(v3, q, one)); stems.setMatrixAt(n, m4.makeTranslation(v3.x, v3.y + 0.03, v3.z)); n++; }
    bobs.count = stems.count = n; bobs.instanceMatrix.needsUpdate = stems.instanceMatrix.needsUpdate = true;
    ring.visible = !!(view.carry && view.carry.k === "bobber");
    if (ring.visible && view.carry.local) ring.position.set(view.carry.local[0], view.carry.local[1] - 0.004, view.carry.local[2]);
    // carried barrier frame follows the hand (in rack space)
    for (const kind of ["one", "two"]) { const f = frames[kind]; if (view.carryBarrier === kind && view.carryRack) f.grp.position.set(...view.carryRack); else f.grp.position.copy(f.grp.userData.home); }
    cork.visible = !!view.cork;
    if (cork.visible) { const i = Math.round(CORK_SIM.x / sim.cell), j = Math.round(CORK_SIM.y / sim.cell), kk = j * g.nx + i; cork.position.set((CORK_SIM.x - TANK_CM / 2) * S, WATER_LY + displayHeight(sim, kk, i) + 0.004, (CORK_SIM.y - H / 2) * S); }
  }
  function displayHeight(sim, k, i) {
    const g = sim.g, far = sim.behind && i >= sim.behind.split, gn = far ? sim.behind.gain : sim.gain;
    if (g.wall[k]) return 0;
    let v = g.u[k] * gn; v = v > 1 ? 1 : v < -1 ? -1 : v;
    return v * C.HEIGHT_MM / 1000;
  }
  function updateWater(sim) {
    const g = sim.g, [sx, sz] = state.seg;
    if (!map || map.nx !== g.nx || map.ny !== g.ny || map.seg !== sx) map = sampleMap(g, H);
    const P = wPos.array, N = wNrm.array, Cc = wCol.array, u = g.u, wall = g.wall, hmax = C.HEIGHT_MM / 1000;
    const split = sim.behind ? sim.behind.split : g.nx, g0 = sim.gain, g1 = sim.behind ? sim.behind.gain : g0;
    for (let v = 0; v < sx * sz; v++) {
      const k = map.i0[v], a = map.fx[v], b = map.fz[v];
      let h = 0;
      if (!(wall[k] || wall[k + 1] || wall[k + g.nx] || wall[k + g.nx + 1])) {
        const uu = (u[k] * (1 - a) + u[k + 1] * a) * (1 - b) + (u[k + g.nx] * (1 - a) + u[k + g.nx + 1] * a) * b;
        let val = uu * ((k % g.nx) >= split ? g1 : g0); val = val > 1 ? 1 : val < -1 ? -1 : val; h = val * hmax;
      }
      wH[v] = h; P[v * 3 + 1] = h;
      const t = h > 0 ? Math.min(1, h / hmax) : 0;
      Cc[v * 3] = cWater.r + (cCrest.r - cWater.r) * t * 0.8; Cc[v * 3 + 1] = cWater.g + (cCrest.g - cWater.g) * t * 0.8; Cc[v * 3 + 2] = cWater.b + (cCrest.b - cWater.b) * t * 0.8;
    }
    const dx = TW / (sx - 1), dz = TD / (sz - 1);
    for (let iz = 0; iz < sz; iz++) for (let ix = 0; ix < sx; ix++) {
      const v = iz * sx + ix, l = wH[ix > 0 ? v - 1 : v], r = wH[ix < sx - 1 ? v + 1 : v], f = wH[iz > 0 ? v - sx : v], bk = wH[iz < sz - 1 ? v + sx : v];
      let nx = -(r - l) / (2 * dx) * 4, nz = -(bk - f) / (2 * dz) * 4, ny = 1; const L = Math.hypot(nx, ny, nz); // normals tilted 4x so the lamp glints read
      N[v * 3] = nx / L; N[v * 3 + 1] = ny / L; N[v * 3 + 2] = nz / L;
    }
    wPos.needsUpdate = true; wNrm.needsUpdate = true; wCol.needsUpdate = true;
  }

  // ---------- hit helpers for the session code ----------
  const tmp = new THREE.Vector3();
  function worldToSim(pt) {
    tank.updateMatrixWorld(true); tmp.copy(pt); tank.worldToLocal(tmp);
    return { X: tmp.x / S + TANK_CM / 2, Y: tmp.z / S + H / 2, h: tmp.y - WATER_LY, local: tmp.toArray() };
  }
  function simToWorld(X, Y, ly = WATER_LY) { tank.updateMatrixWorld(true); return tank.localToWorld(new THREE.Vector3((X - TANK_CM / 2) * S, ly, (Y - H / 2) * S)); }
  function worldToRack(pt) { rack.updateMatrixWorld(true); return rack.worldToLocal(pt.clone()).toArray(); }
  function targets(st) {
    tank.updateMatrixWorld(true); rack.updateMatrixWorld(true);
    const out = { bobbers: st.sources.map((p) => simToWorld(p.x, p.y, WATER_LY + 0.006)), tray: tank.localToWorld(trayPos.clone().setY(0.02)), knob: knob.localToWorld(new THREE.Vector3(0, 0.02, 0)) };
    out.frames = {}; for (const kind of ["one", "two"]) out.frames[kind] = frames[kind].grp.visible ? frames[kind].grp.localToWorld(new THREE.Vector3(0, BAR_H, 0)) : null;
    out.slot = st.barrier !== "none" ? tank.localToWorld(new THREE.Vector3(slotX, C.LEG_H + C.BASE_T + BAR_H, 0)) : null;
    return out;
  }
  function setSlow(on) {
    state.slow = on;
    if (on) makeWater(FALLBACK_SEG[0], FALLBACK_SEG[1]); else makeWater(SEG_X, SEG_Z);
  }
  return { scene, app, tank, rack, floor, update, state, worldToSim, simToWorld, worldToRack, targets, setSlow, knob, sheet, water: () => water, H, TW, TD, WATER_LY, pixels: () => px, sheetPalette: () => sheetPal };
}
