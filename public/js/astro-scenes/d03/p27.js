// D03 p27 "One More Question": Uranus and Neptune hoops stand up, Neptune glowing at its predicted spot.
import { kit, cardsPage, BODY } from "../kit.js";

const ART = [["v2/L27-2.webp",[0.0,9.929,8.438,19.858]]]; // the page's own cutouts, as depth planes

export default function build(ctx) {
  const K = kit(ctx), { T, V, P, RM } = K;
  K.stars(); K.art(ART);
  const sun = K.sun(0.35); K.hoop(3.4, 0.025, P.blue, { opacity: 0.7 }); K.hoop(5.0, 0.025, P.blue, { opacity: 0.7 });
  const ur = K.body("uranus", 0.22, "Uranus"), nep = K.body("neptune", 0.25, "Neptune"), g = K.glow(1.6, "127,166,217"); ctx.layers.mid.add(g);
  K.title("One more question", [0, 2.9, 0]); K.label("What else could gravity math predict?", [0, -3.0, 0], { h: 0.32, color: P.goldCss });
  const cam = K.cam([0, 5, 10], [0, 0, 0], 0.3);
  return { update(t) { cam(t); const a = -K.tick(t) * 0.08; ur.userData.at(V(Math.cos(a / 1.84) * 3.4, 0, Math.sin(a / 1.84) * 3.4)); const n = V(Math.cos(a / 3.4 - 2) * 5, 0, Math.sin(a / 3.4 - 2) * 5); nep.userData.at(n); g.position.copy(n); g.scale.setScalar(1.5 + Math.sin(t * 2) * (RM ? 0 : 0.2)); }, dispose() {} };
}
