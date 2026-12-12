// Planet Forge 2D render cases for the golden-hash parity test (tests/planet-forge-vr.test.mjs).
// The hashes in planet-forge-render-hashes.json were taken from the renderer before the shared sampler split
// (pf-sample.js), so any change to the 2D picture fails the test. Node has no canvas: a tiny stand-in captures the pixels.
export function mockCanvas() {
  const c = { width: 0, height: 0, last: null };
  c.getContext = () => ({
    imageSmoothingEnabled: false,
    createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
    putImageData: (img) => { c.last = img.data; }
  });
  return c;
}
// FNV-1a over the RGBA bytes
export function hashPixels(data) {
  let h = 2166136261;
  for (let i = 0; i < data.length; i++) { h ^= data[i]; h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(16).padStart(8, "0");
}
// The page's view(), rebuilt from the pure modules (pf-ui.js view()).
export function viewOf(M, S, extra = {}) {
  const { derive } = M.P, Mo = M.Mo, C = M.C, E = M.E;
  const d = derive(S.phys), scene = Mo.resolveScene(d.cls, S.style);
  const env = E.environment(S.phys, S.style, d.cls), style = Mo.effectiveStyle(S.style, env);
  return { phys: S.phys, d, env, style, palette: Mo.scenePalette(scene, style), scene, ownTint: C.STAR_CLASSES[Mo.ownStarClass(S.phys.M)].tint, animate: true, transition: null, ...extra };
}
// Every object kind, every Section 13 cue, rings, moons, altitude and the four phase transitions.
export function renderCases(M) {
  const { Mo, C, E } = M, ME = C.CONST.M_EARTH, RE = C.CONST.R_EARTH, MJ = C.CONST.M_JUP || 1.89813e27, RJ = 7.1492e7;
  const base = Mo.createState();
  const w = (id) => C.REFERENCE_WORLDS.find((x) => x.id === id);
  const at = (patch, style = {}) => Mo.setStyle(Mo.setPhys(base, patch), style);
  const out = [];
  for (const rw of C.REFERENCE_WORLDS) out.push([rw.id, at({ M: rw.M, R: rw.R })]);
  out.push(["fluff", at({ M: 1e20, R: 6e7 })]);
  out.push(["small-body", at({ M: 9.38e20, R: 469.7e3 }, { look: "rocky" })]);
  out.push(["comet", at({ M: 1e13, R: 1.7e3 })]);
  out.push(["hot-jupiter", at({ M: MJ, R: 1.4 * RJ }, { distance: E.posOf(0.03) })]);
  out.push(["brown-dwarf", at({ M: 40 * MJ, R: RJ })]);
  out.push(["unstable", at({ M: 3 * C.CONST.M_SUN, R: 2e4 })]);
  out.push(["too-compressed", at({ M: ME, R: 0.3 * RE })]);
  out.push(["altitude", at({ M: ME, R: RE, altitudeOn: true, h: 35786e3 })]);
  out.push(["tilted-moons", at({ M: 95 * ME, R: 9 * RE }, { rings: "tilted", moons: 5, distance: 0.9 })]);
  out.push(["faint-thin", at({ M: 0.5 * ME, R: 0.8 * RE }, { rings: "faint", atm: "Thin", look: "rocky", distance: 0.62 })]);
  out.push(["locked-hot", at({ M: ME, R: RE }, { star: "M", distance: 0.05 })]);
  out.push(["stripped", at({ M: 0.05 * ME, R: 0.5 * RE }, { star: "O", distance: 0.35, atm: "Earth-like" })]);
  out.push(["custom-colors", at({ M: 2 * ME, R: 1.3 * RE }, { surface: "#FF5D8F", glow: "#4DE3FF", bands: "#FFD166", look: "rocky" })]);
  out.push(["shrunk", Mo.shrinkToBlackHole(at({ M: 10 * C.CONST.M_SUN, R: 7e8 }))]);
  return out;
}
export const TRANSITION_CASES = [["star", "sun"], ["white-dwarf", "sirius-b"], ["neutron-star", "neutron"], ["black-hole", "shrunk"]];
// Stand-in art: deterministic texture masks for every look, so Leo's texture path (index 0..4 ramp, 5+ accent pixels) is drawn too.
export function syntheticArt() {
  const textures = {};
  ["rocky", "gaseous", "icy", "oceanic", "volcanic", "mixed"].forEach((look, n) => {
    const w = 64, h = 32, idx = new Uint8Array(w * h), rgb = new Uint8ClampedArray(w * h * 4);
    let s = 9001 + n * 77;
    const r = () => { s = (Math.imul(s, 1103515245) + 12345) >>> 0; return s >>> 8; };
    for (let i = 0; i < w * h; i++) { idx[i] = r() % 7; rgb[i * 4] = r() & 255; rgb[i * 4 + 1] = r() & 255; rgb[i * 4 + 2] = r() & 255; rgb[i * 4 + 3] = 255; }
    textures[look] = { w, h, idx, rgb };
  });
  return { sprites: {}, textures };
}
// Which renders the golden file holds: [density P, frames]
export const RENDER_PLAN = [[2, [0, 13]], [1, [5]]];
