// D03 p24 "How Science Changes Its Mind": a timeline of model cards stands up left to right, each older card folding down as a new one rises.
import { kit, cardsPage, BODY } from "../kit.js";

const ART = [["v2/L24-3.webp",[4.0,54.222,90.0,24.778]]]; // the page's own cutouts, as depth planes

export default function build(ctx) {
  const K = kit(ctx), { T, V, P, RM } = K;
  K.stars(); K.art(ART);
  const names = ["Ptolemy", "Copernicus", "Tycho", "Kepler", "Galileo", "Newton"], yrs = ["150", "1543", "1570s", "1609", "1610", "1687"], cards = [];
  K.add(K.arrow(P.ink, { r: 0.03 })).userData.set(V(-6, -1.4, 0), V(1, 0, 0), 12);
  names.forEach((n, i) => { const c = K.card(1.7, 1.2, { pos: [-5 + i * 2, -0.7, 0] }); c.add(ctx.label(n, [0, 0.2, 0.05], { layer: "mid", h: 0.26 })); c.add(ctx.label(yrs[i], [0, -0.25, 0.05], { layer: "mid", h: 0.24, color: P.goldCss })); c.geometry; c.children.forEach((x) => K.sk(x)); c.position.y = -1.4; c.children.forEach(() => {}); cards.push(c); });
  cards.forEach((c) => c.children.forEach((x) => x.position.y += 0.6));
  K.title("How science changes its mind", [0, 2.6, 0]); K.label("new data, better model", [0, -2.6, 0], { h: 0.3, color: P.goldCss });
  const drag = K.scrub(4, 0, 0, 6), cam = K.cam([0, 1, 12], [0, 0, 0], 0.25);
  K.touch(...cards);
  return { update(t) { cam(t); const k = drag.touched ? drag.v : RM ? 6 : (t * 0.6) % 7.5; cards.forEach((c, i) => { const up = Math.max(0, Math.min(1, k - i)), down = i < Math.floor(k) - 0 && i < 5 ? Math.max(0, Math.min(1, k - i - 1)) : 0; c.rotation.x = -(1 - up) * 1.5 - down * 1.1; }); }, dispose() {} };
}
