// D03 p05 "The Geocentric Model": Earth on a center post with Moon, Sun and planets on stacked hoops; drag to spin the hoops; everything circles Earth.
import { kit, cardsPage, BODY } from "../kit.js";

const ART = [["v2/L05-5.webp",[60.438,50.0,6.188,11.111]]]; // the page's own cutouts, as depth planes

export default function build(ctx) {
  const K = kit(ctx), { T, V, P, RM } = K;
  K.stars(); K.art(ART);
  const earth = K.body("earth", 0.4, "Earth"); K.add(new T.Mesh(new T.CylinderGeometry(0.04, 0.04, 3, 6), K.flat(P.ink)), "mid").position.y = -1.7;
  const L = [["moon", 0.12, 1.0, "Moon"], ["mercury", 0.1, 1.6, "Mercury"], ["venus", 0.14, 2.2, "Venus"], ["sun", 0.32, 3.0, "Sun"], ["mars", 0.13, 3.8, "Mars"], ["jupiter", 0.24, 4.6, "Jupiter"], ["saturn", 0.2, 5.4, "Saturn"]];
  const bods = L.map(([b, r, R, n], i) => { K.ring(R, b === "sun" ? P.gold : P.blue, { opacity: 0.6 }).position.y = (i - 3) * 0.05; return K.body(b, r, n, { h: 0.24 }); });
  K.title("The geocentric model", [0, 3.0, 0]); K.label("everything circles Earth", [0, -3.2, 0], { h: 0.3, color: P.goldCss }); K.notToScale([4.6, -3.2, 0]);
  const drag = K.scrub(4), cam = K.cam([0, 5, 12.5], [0, 0, 0], 0.3);
  K.touch(...bods);
  return { update(t) { cam(t); bods.forEach((b, i) => { const a = -(K.tick(t) * 0.6 / Math.sqrt(L[i][2]) + drag.v * 1.5 / L[i][2]) + i * 0.9; b.userData.at(V(Math.cos(a) * L[i][2], 0, Math.sin(a) * L[i][2])); }); }, dispose() {} };
}
