// D03 p10 "Copernicus": the Sun at the center with planets on perfect circular hoops; drag to spin the planets around their hoops.
import { kit, cardsPage, BODY } from "../kit.js";

const ART = [["v2/L10-7.webp",[6.25,64.0,15.125,34.222]],["v2/L10-6.webp",[64.875,47.667,8.812,15.667]]]; // the page's own cutouts, as depth planes

export default function build(ctx) {
  const K = kit(ctx), { T, V, P, RM } = K;
  K.stars(); K.art(ART);
  const sun = K.sun(0.6), L = [["mercury", 0.1, 1.2], ["venus", 0.15, 1.8], ["earth", 0.16, 2.5], ["mars", 0.13, 3.3], ["jupiter", 0.3, 4.4], ["saturn", 0.26, 5.5]];
  L.forEach(([, , R]) => K.hoop(R, 0.02, P.gold, { opacity: 0.6 })); const bods = L.map(([b, r]) => K.body(b, r, b[0].toUpperCase() + b.slice(1), { h: 0.22 }));
  K.title("Copernicus: the Sun at the center", [0, 3.0, 0]); K.label("perfect circles (his guess)", [0, -3.2, 0], { h: 0.28, color: P.goldCss }); K.notToScale([4.6, -3.2, 0]);
  const drag = K.scrub(5), cam = K.cam([0, 5.5, 12], [0, 0, 0], 0.3);
  K.touch(...bods);
  return { update(t) { cam(t); bods.forEach((b, i) => { const R = L[i][2], a = -(K.tick(t) * 0.5 + drag.v) / Math.pow(R, 1.5) * 2 + i * 1.3; b.userData.at(V(Math.cos(a) * R, 0, Math.sin(a) * R)); }); }, dispose() {} };
}
