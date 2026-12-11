// Night Sky Milky Way: galactic transform, the map, the toggle (state, DOM panel, headset panel) and the layer.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as THREE from "../public/vendor/three/three.module.min.js";
import { parseStars, attachMeta } from "../public/night-sky/ns-catalog.js";
import { skyMatrix, raDecToAltAz, worldToAltAz, DEG, RAD } from "../public/night-sky/ns-astro.js";
import { apply, raDecVec } from "../public/night-sky/ns-util.js";
import {
  GAL_FROM_EQ, EQ_FROM_GAL, NGP_RA_DEG, NGP_DEC_DEG, L_NCP_DEG, GC_RA_DEG, GC_DEC_DEG, MW_MAP,
  equatorialToGalactic, galacticToEquatorial, dustTransmission, milkyWayBrightness, milkyWayRGB, createMilkyWayBuilder,
} from "../public/night-sky/ns-galactic.js";
import { parseQuery, serialize, reduce, defaultState } from "../public/night-sky/ns-state.js";
import { panelModel } from "../public/night-sky/ns-ui.js";
import { VRPanel } from "../public/night-sky/ns-vrpanel.js";
import { milkyWayLayer, milkyWayGeometry, MW_CONFIG } from "../public/night-sky/layers/milkyway.js";

const W = Date.UTC(2026, 7, 10, 2, 0);
const D = new URL("../public/night-sky/data/", import.meta.url);
const bin = readFileSync(new URL("stars.bin", D));
const stars = attachMeta(parseStars(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength)), JSON.parse(readFileSync(new URL("stars-meta.json", D))));
const raDec = (hip) => { const v = stars.starVec(stars.indexOfHip.get(hip)); return { ra: ((Math.atan2(v[1], v[0]) * RAD) + 360) % 360, dec: Math.asin(v[2]) * RAD }; };
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b} (tol ${tol})`);
const dAng = (a, b) => Math.abs(((a - b + 540) % 360) - 180);

// ---------- galactic transform ----------
test("the rotation matrix is a proper rotation and EQ_FROM_GAL is its inverse", () => {
  const m = GAL_FROM_EQ;
  const det = m[0] * (m[4] * m[8] - m[5] * m[7]) - m[1] * (m[3] * m[8] - m[5] * m[6]) + m[2] * (m[3] * m[7] - m[4] * m[6]);
  near(det, 1, 1e-12, "det");
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    let s = 0, t = 0; for (let k = 0; k < 3; k++) { s += m[i * 3 + k] * m[j * 3 + k]; t += m[i * 3 + k] * EQ_FROM_GAL[k * 3 + j]; }
    near(s, i === j ? 1 : 0, 1e-12, `orthonormal ${i}${j}`); near(t, i === j ? 1 : 0, 1e-12, `inverse ${i}${j}`);
  }
});
test("matches the published A_G matrix of the Hipparcos catalogue to 1e-7", () => {
  const pub = [-0.0548755604, -0.8734370902, -0.4838350155, 0.4941094279, -0.4448296300, 0.7469822445, -0.8676661490, -0.1980763734, 0.4559837762];
  pub.forEach((v, i) => near(GAL_FROM_EQ[i], v, 1e-7, `A_G[${i}]`));
});
test("Galactic Center (Sagittarius A*) maps to l 0, b 0", () => {
  const g = equatorialToGalactic(GC_RA_DEG, GC_DEC_DEG);
  assert.ok(dAng(g.l, 0) < 0.01, `l ${g.l}`); near(g.b, 0, 0.01, "b");
});
test("north galactic pole in Coma Berenices maps to b +90", () => {
  near(equatorialToGalactic(NGP_RA_DEG, NGP_DEC_DEG).b, 90, 1e-9, "b");
  near(equatorialToGalactic(NGP_RA_DEG + 180, -NGP_DEC_DEG).b, -90, 1e-9, "south pole");
});
test("the north celestial pole sits at l 122.932, b +27.128", () => {
  const g = equatorialToGalactic(0, 90); near(g.l, L_NCP_DEG, 1e-6, "l"); near(g.b, NGP_DEC_DEG, 1e-6, "b");
});
test("anticenter is l 180, b 0", () => {
  const g = equatorialToGalactic(GC_RA_DEG - 180, -GC_DEC_DEG); near(g.l, 180, 0.01, "l"); near(g.b, 0, 0.01, "b");
});
test("catalog stars land on their known galactic coordinates (Deneb, Betelgeuse, Acrux, Sirius, Vega, Antares)", () => {
  const known = [[102098, "Deneb", 84.28, 1.99], [27989, "Betelgeuse", 199.79, -8.96], [60718, "Acrux", 300.13, -0.36],
    [32349, "Sirius", 227.23, -8.89], [91262, "Vega", 67.45, 19.24], [80763, "Antares", 351.95, 15.06]];
  for (const [hip, name, l, b] of known) {
    const p = raDec(hip), g = equatorialToGalactic(p.ra, p.dec);
    assert.ok(dAng(g.l, l) < 0.15, `${name} l ${g.l} vs ${l}`); near(g.b, b, 0.15, `${name} b`);
  }
  const deneb = equatorialToGalactic(raDec(102098).ra, raDec(102098).dec);
  assert.ok(Math.abs(deneb.l - 84) < 1 && Math.abs(deneb.b - 2) < 1);
  const betel = equatorialToGalactic(raDec(27989).ra, raDec(27989).dec);
  assert.ok(Math.abs(betel.l - 199) < 2, "Orion is near the anticenter");
});
test("galactic and equatorial conversions round-trip", () => {
  for (const [l, b] of [[0, 0], [84.3, 2], [199.8, -9], [300, -0.4], [359.99, 20], [123, -77]]) {
    const e = galacticToEquatorial(l, b), g = equatorialToGalactic(e.ra, e.dec);
    assert.ok(dAng(g.l, l) < 1e-9 || Math.abs(b) > 89.9, `l ${l} -> ${g.l}`); near(g.b, b, 1e-9, "b");
  }
});
test("the band follows the sky matrix: the Galactic Center on the sphere lands at the alt/az of Sagittarius A* at any date, time and place", () => {
  const gc = apply(EQ_FROM_GAL, raDecVec(0, 0)); // galactic (l 0, b 0) -> J2000 equatorial
  for (const [t, lat, lon] of [[W, 38.3914, -86.9311], [Date.UTC(2026, 11, 21, 3, 0), -33.8688, 151.2093], [Date.UTC(1999, 0, 1), 0, 0], [Date.UTC(2049, 5, 1, 12), 64, 20]]) {
    const a = worldToAltAz(apply(skyMatrix(t, lat, lon), gc));
    const e = galacticToEquatorial(0, 0), ref = raDecToAltAz(e.ra / 15, e.dec, t, lat, lon);
    near(a.alt, ref.alt, 1e-6, "alt"); assert.ok(dAng(a.az, ref.az) < 1e-6, `az ${a.az} vs ${ref.az}`);
  }
  const jasper = worldToAltAz(apply(skyMatrix(W, 38.3914, -86.9311), gc));
  near(jasper.alt, 22, 2, "Sagittarius is low in the south on an August evening from Jasper"); near(jasper.az, 175, 4, "az");
});

// ---------- the map ----------
test("the band peaks at Sagittarius, is faint at the anticenter and fades with latitude", () => {
  const gc = milkyWayBrightness(0, 0, false), anti = milkyWayBrightness(180, 0, false);
  assert.ok(gc > 4 * anti, `${gc} vs ${anti}`);
  assert.ok(milkyWayBrightness(352, 0, false) > milkyWayBrightness(352, 15, false));
  assert.ok(milkyWayBrightness(352, 15, false) > milkyWayBrightness(352, 35, false));
  assert.ok(milkyWayBrightness(84, -1, false) > milkyWayBrightness(120, -1, false), "Cygnus cloud beats the Cassiopeia stretch");
  assert.ok(milkyWayBrightness(288, -1, false) > milkyWayBrightness(240, -1, false), "Carina beats Puppis");
});
test("the Great Rift and the Coalsack are dark lanes, clear sky is clear", () => {
  assert.ok(dustTransmission(65, 0.5, false) < 0.4, "Cygnus/Aquila rift");
  assert.ok(dustTransmission(40, 1, false) < 0.4, "Aquila rift");
  assert.ok(dustTransmission(303, 1, false) < 0.25, "Coalsack near Crux");
  assert.ok(dustTransmission(65, 25, false) > 0.99, "no dust off the plane");
  assert.ok(dustTransmission(180, 0, false) > 0.95, "no rift at the anticenter");
  assert.ok(milkyWayBrightness(65, 0.5, false) < 0.6 * milkyWayBrightness(65, 7, false), "the lane splits the summer band");
});
test("colour is warm toward the Galactic Center and cooler toward the anticenter", () => {
  const [r1, , b1] = milkyWayRGB(2, -1.5, false), [r2, , b2] = milkyWayRGB(182, 0.2, false);
  assert.ok(r1 / b1 > 1.2, "warm bulge"); assert.ok(r2 / b2 < 1, "cool anticenter");
});
test("the map has no seam at l 0 / 360 and nothing outside the band", () => {
  for (const b of [-20, -5, 0, 4, 12, 30]) {
    const a = milkyWayRGB(0.01, b), c = milkyWayRGB(359.99, b);
    for (let k = 0; k < 3; k++) near(a[k], c[k], 0.01, `seam b ${b} ch ${k}`);
  }
  near(milkyWayBrightness(10, MW_MAP.bMax, true), 0, 1e-9, "top edge");
  near(milkyWayBrightness(10, -MW_MAP.bMax, true), 0, 1e-9, "bottom edge");
});
test("painting the map: row order, no NaN, wrap-safe edges, dim enough not to wash out stars", () => {
  const b = createMilkyWayBuilder({ width: 360, height: 80 });
  assert.equal(b.done, false); b.step(30); assert.equal(b.rowsDone, 30); assert.equal(b.done, false);
  b.step(1000); assert.equal(b.done, true);
  const px = (x, y) => b.pixels.slice((y * b.width + x) * 4, (y * b.width + x) * 4 + 4);
  let max = 0; for (let i = 0; i < b.pixels.length; i++) if (i % 4 !== 3) max = Math.max(max, b.pixels[i]);
  assert.ok(max > 120 && max < 200, `peak channel ${max}`);
  const mid = Math.floor(b.height / 2); // b about 0
  const centre = px(0, mid), anti = px(180, mid), edge = px(0, 0);
  assert.ok(centre[0] + centre[1] > 3 * (anti[0] + anti[1]), "centre brighter than anticenter");
  assert.equal(edge[0] + edge[1] + edge[2] < 12, true, "bottom row is dark");
  for (let k = 0; k < 3; k++) assert.ok(Math.abs(px(0, mid)[k] - px(b.width - 1, mid)[k]) < 40, "first and last columns agree across l = 0");
  assert.equal(px(5, mid)[3], 255);
});

// ---------- state: default off, URL, toggle ----------
test("Milky Way defaults OFF, ?milkyway=1 turns it on, 0 and junk stay off, and the URL round-trips", () => {
  assert.equal(defaultState(W).milkyway, false);
  assert.equal(parseQuery("", W).milkyway, false);
  assert.equal(parseQuery("milkyway=1", W).milkyway, true);
  assert.equal(parseQuery("milkyway=0", W).milkyway, false);
  assert.equal(parseQuery("milkyway=yes", W).milkyway, false);
  assert.equal(serialize(parseQuery("", W), W), "", "default writes nothing");
  assert.equal(serialize(parseQuery("milkyway=1", W), W), "milkyway=1");
  assert.equal(parseQuery(serialize(parseQuery("lines=1&milkyway=1&look=west", W), W), W).milkyway, true);
  assert.equal(parseQuery("milkyway=1", W).extra.length, 0, "milkyway is a known key");
});
test("toggle switches cleanly on and off, touches nothing else, and Reset puts it back OFF", () => {
  const s0 = parseQuery("lines=1&names=1", W);
  const s1 = reduce(s0, { type: "toggle", key: "milkyway", wallMs: W });
  assert.equal(s1.milkyway, true);
  for (const k of ["lines", "art", "names", "starnames", "planets", "ground", "sky", "mag", "trails"]) assert.deepEqual(s1[k], s0[k], k);
  const s2 = reduce(s1, { type: "toggle", key: "milkyway", wallMs: W });
  assert.equal(s2.milkyway, false); assert.deepEqual(s2, s0);
  assert.equal(reduce(s1, { type: "reset", wallMs: W }).milkyway, false);
  assert.equal(reduce(s1, { type: "helpOff", wallMs: W }).milkyway, true, "Help off is only for the constellation helpers");
  assert.equal(reduce(reduce(s0, { type: "set", key: "milkyway", value: true, wallMs: W }), { type: "set", key: "milkyway", value: false, wallMs: W }).milkyway, false);
  const locked = parseQuery("lock=sky", W);
  assert.equal(reduce(locked, { type: "toggle", key: "milkyway", wallMs: W }).milkyway, false, "a locked sky stays locked");
});

// ---------- the two control surfaces stay in sync ----------
const find = (model, id) => { for (const r of model.rows.sky) for (const it of r.items || []) if (it.id === id) return it; return null; };
const fakeGraphics = () => {
  const calls = [];
  const g = new Proxy({ calls }, { get(t, k) {
    if (k in t) return t[k];
    if (k === "measureText") return (s) => ({ width: String(s).length * 12 });
    if (k === "createLinearGradient" || k === "createRadialGradient") return () => ({ addColorStop() {} });
    return (...a) => { calls.push([k, ...a]); };
  }, set(t, k, v) { t[k] = v; return true; } });
  return g;
};
function makeVRPanel() {
  const g = fakeGraphics(); globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => g }) };
  const p = new VRPanel(THREE, {}); p.tab = "sky"; p.page.sky = 1; return { p, g };
}
const vrHit = (p, st, id) => { p.draw(st, { simMs: W, arSupported: false, seeRoom: false, artStatus: "" }); return p.hits.find((h) => h.id === id); };

test("DOM panel and headset panel both show a Milky Way toggle that mirrors the same state", () => {
  const { p, g } = makeVRPanel();
  let st = parseQuery("", W);
  for (const want of [false, true, false, true]) {
    const dom = find(panelModel(st, { simMs: W, artStatus: "", vr: false }), "milkyway");
    assert.ok(dom, "DOM button exists"); assert.equal(dom.on, want); assert.equal(dom.disabled, false);
    assert.deepEqual(dom.action, { type: "toggle", key: "milkyway" });
    const vr = vrHit(p, st, "milkyway");
    assert.ok(vr, "headset button exists on the Display page"); assert.deepEqual(vr.action, dom.action);
    assert.ok(vr.w >= 200 && vr.h >= 112, "headset target is at least 112 px tall");
    assert.ok(g.calls.some((c) => c[0] === "fillText" && c[1] === "Milky Way"), "headset label drawn");
    st = reduce(st, { ...vr.action, wallMs: W }); // pressing either surface runs the same reducer action
    assert.equal(st.milkyway, !want);
  }
});
test("headset Display page keeps every other button, and a locked sky locks the Milky Way button in both surfaces", () => {
  const { p } = makeVRPanel(); const st = parseQuery("lock=sky", W);
  const dom = find(panelModel(st, { simMs: W, artStatus: "", vr: false }), "milkyway"); assert.equal(dom.disabled, true);
  p.draw(st, { simMs: W, arSupported: false, seeRoom: false, artStatus: "" });
  assert.equal(p.hits.some((h) => h.id === "milkyway"), false, "locked: no headset hit");
  const open = parseQuery("", W); p.draw(open, { simMs: W, arSupported: false, seeRoom: false, artStatus: "" });
  for (const id of ["starnames", "polaris", "milkyway", "g-altaz", "g-eq", "g-ecl", "planets", "sky-real", "ground1", "ground0", "tr0", "mag6.5", "reset", "vignette"]) assert.ok(p.hits.some((h) => h.id === id), id);
  const m = p.hits.filter((h) => ["starnames", "polaris", "milkyway"].includes(h.id));
  for (let i = 0; i < m.length; i++) for (let j = i + 1; j < m.length; j++) assert.ok(m[i].x + m[i].w <= m[j].x || m[j].x + m[j].w <= m[i].x, "row buttons do not overlap");
});

// ---------- the three.js layer ----------
function layerCtx(over = {}) {
  const skyGroup = new THREE.Group();
  return { THREE, skyGroup, state: { milkyway: false, ground: true }, frame: { uRefract: { value: 0 }, passthrough: false, daylight: 0 }, ...over, skyGroup };
}
test("geometry: a strip of the sphere in galactic coordinates, u = l / 360, sphere-radius vertices", () => {
  const g = milkyWayGeometry(THREE, MW_CONFIG), pos = g.attributes.position, uv = g.attributes.uv;
  assert.equal(pos.count, (MW_CONFIG.lonSegments + 1) * (Math.round(2 * MW_MAP.bMax / MW_CONFIG.latStepDeg) + 1));
  for (let i = 0; i < pos.count; i += 997) near(Math.hypot(pos.getX(i), pos.getY(i), pos.getZ(i)), MW_CONFIG.radius, 1e-3, "radius");
  const mid = Math.round(MW_MAP.bMax / MW_CONFIG.latStepDeg) * (MW_CONFIG.lonSegments + 1); // row at b = 0, l = 0
  near(pos.getX(mid), MW_CONFIG.radius, 1e-3, "x at (0,0)"); near(pos.getY(mid), 0, 1e-3, "y"); near(pos.getZ(mid), 0, 1e-3, "z");
  near(uv.getX(mid), 0, 1e-9, "u"); near(uv.getY(mid), 0.5, 1e-9, "v"); near(uv.getX(mid + MW_CONFIG.lonSegments), 1, 1e-9, "u at l 360");
  assert.ok(Math.max(...pos.array.filter((_, i) => i % 3 === 2)) / MW_CONFIG.radius <= Math.sin(MW_MAP.bMax * DEG) + 1e-6, "no latitude beyond the map");
});
test("layer: OFF paints nothing and draws nothing; ON paints once, fades in, and OFF fades out and hides", () => {
  const ctx = layerCtx(), L = milkyWayLayer(); L.init(ctx);
  const mesh = ctx.skyGroup.children[0];
  assert.ok(mesh, "mesh is in skyGroup so the sky matrix carries it"); assert.equal(mesh.visible, false);
  assert.equal(mesh.renderOrder < 0, true, "drawn before stars and lines"); assert.equal(mesh.material.depthWrite, false); assert.equal(mesh.material.side, THREE.DoubleSide);
  for (let i = 0; i < 5; i++) L.update(ctx, 0.016);
  assert.equal(mesh.visible, false); assert.equal(L.isReady(), false, "default off: the map is never painted");
  const saved = MW_CONFIG.rowBudgetMs; MW_CONFIG.rowBudgetMs = 1e9;
  ctx.state.milkyway = true; L.update(ctx, 0.016);
  MW_CONFIG.rowBudgetMs = saved;
  assert.equal(L.isReady(), true); assert.ok(mesh.material.uniforms.uMap.value.image.width === MW_MAP.width);
  for (let i = 0; i < 200; i++) L.update(ctx, 0.016);
  assert.equal(mesh.visible, true); near(mesh.material.uniforms.uFade.value, 1, 1e-9, "faded in");
  ctx.state.milkyway = false; L.update(ctx, 0.05); assert.ok(mesh.material.uniforms.uFade.value < 1, "fading out");
  for (let i = 0; i < 200; i++) L.update(ctx, 0.016);
  assert.equal(mesh.visible, false, "off restores the clean sky"); assert.equal(mesh.material.uniforms.uFade.value, 0);
  ctx.state.milkyway = true; L.update(ctx, 0.016); assert.equal(L.isReady(), true, "second toggle on reuses the map");
  L.dispose();
});
test("layer: passthrough AR dims the glow and never writes opaque alpha; ground and daylight uniforms follow the state", () => {
  const ctx = layerCtx(), L = milkyWayLayer(); L.init(ctx); const u = ctx.skyGroup.children[0].material.uniforms, m = ctx.skyGroup.children[0].material;
  ctx.state.milkyway = true; L.update(ctx, 0.016);
  near(u.uStrength.value, 1, 0, "flat strength"); assert.equal(u.uGround.value, 1);
  ctx.frame.passthrough = true; L.update(ctx, 0.016);
  assert.equal(u.uStrength.value, MW_CONFIG.passthroughStrength); assert.equal(u.uGround.value, 0, "no horizon clipping in passthrough");
  assert.equal(m.blending, THREE.CustomBlending); assert.equal(m.blendSrcAlpha, THREE.OneFactor); assert.equal(m.blendDstAlpha, THREE.OneFactor, "alpha only adds the glow, it is never set to 1");
  assert.match(m.fragmentShader, /gl_FragColor = vec4\(c, max\(max\(c\.r, c\.g\), c\.b\)\)/);
  ctx.frame.passthrough = false; ctx.state.ground = false; ctx.frame.daylight = 0.5; L.update(ctx, 0.016);
  assert.equal(u.uGround.value, 0); assert.equal(u.uDaylight.value, 0.5);
  L.dispose();
});
test("the layer sits in the J2000 frame: its matrix sends galactic (0, 0) to Sagittarius A*", () => {
  const ctx = layerCtx(), L = milkyWayLayer(); L.init(ctx);
  const mesh = ctx.skyGroup.children[0]; mesh.updateMatrix = () => {}; // the matrix is set by hand, as skyGroup's is
  const v = new THREE.Vector3(1, 0, 0).applyMatrix4(mesh.matrix);
  const ra = ((Math.atan2(v.y, v.x) * RAD) + 360) % 360, dec = Math.asin(v.z) * RAD;
  near(ra, GC_RA_DEG, 0.01, "ra"); near(dec, GC_DEC_DEG, 0.01, "dec");
  L.dispose();
});
