// D03 p04 "Part 1: Earth at the Center": nested crystal-sphere hoops stand around a still Earth and turn slowly.
import { kit, cardsPage, BODY } from "../kit.js";

const ART = [["v2/L04-5.webp",[74.125,28.0,5.938,10.667]]]; // the page's own cutouts, as depth planes

export default function build(ctx) {
  const K = kit(ctx), { T, V, P, RM } = K;
  K.stars(); K.art(ART);
  const earth = K.body("earth", 0.5, "Earth (still)");
  const hs = [1.4, 2.1, 2.8, 3.5, 4.2, 4.9, 5.6].map((r, i) => K.hoop(r, 0.025, i % 2 ? P.blue : P.gold, { tilt: 0.25 * (i % 3 - 1), opacity: 0.55 }));
  K.title("Part 1: Earth at the Center", [0, 2.9, 0]); K.label("crystal spheres", [4.8, 1.6, 0], { layer: "mid", h: 0.34, color: P.blueCss });
  const cam = K.cam([0, 2.2, 3.2], [0, 0, -6], 0.2), drag = K.scrub(3);
  K.touch(...hs);
  return { update(t) { cam(t); hs.forEach((h, i) => (h.rotation.z = K.tick(t) * 0.04 * (i + 1) * (i % 2 ? 1 : -1) + drag.v)); }, dispose() {} };
}
