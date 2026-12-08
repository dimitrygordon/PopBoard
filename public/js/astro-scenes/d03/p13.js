// D03 p13 "Kepler's First Law": a stretched wire ellipse stands over the page, Sun at one focus and an x at the empty focus; drag the planet around.
import { kit, cardsPage, BODY } from "../kit.js";

const ART = [["v2/L13-4.webp",[6.375,58.667,15.0,33.444]]]; // the page's own cutouts, as depth planes

export default function build(ctx) {
  const K = kit(ctx), { T, V, P, RM } = K;
  K.stars(); K.art(ART);
  const a = 3.6, e = 0.6, sun = K.sun(0.35); K.ellipse(a, e, P.gold); const f2 = V(-2 * a * e, 0, 0);
  K.add(K.line([f2.clone().add(V(-0.2, 0, -0.2)), f2.clone().add(V(0.2, 0, 0.2))], P.ink)); K.add(K.line([f2.clone().add(V(-0.2, 0, 0.2)), f2.clone().add(V(0.2, 0, -0.2))], P.ink));
  const pl = K.body("earth", 0.2, "planet", { h: 0.24 }), r1 = K.add(K.line([V(), V()], P.blue, { dash: 0.1 })), r2 = K.add(K.line([V(), V()], P.blue, { dash: 0.1 }));
  K.label("Sun at a focus", [0.3, -0.7, 0], { layer: "mid", h: 0.28, color: P.goldCss }); K.label("empty focus", [f2.x, -0.6, 0], { layer: "mid", h: 0.28 });
  K.title("Kepler's first law: orbits are ellipses", [0, 2.9, 0]); K.notToScale();
  const drag = K.scrub(5), cam = K.cam([-2.2, 5.5, 9.5], [-2.2, 0, 0], 0.25);
  K.touch(pl);
  return { update(t) { cam(t); const p = K.orbitPos(a, e, -(K.tick(t) * 0.4 + drag.v)); pl.userData.at(p); K.setLine(r1, [V(), p]); K.setLine(r2, [f2, p]); }, dispose() {} };
}
