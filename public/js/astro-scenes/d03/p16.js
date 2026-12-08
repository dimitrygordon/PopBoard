// D03 p16 "Activity: Draw an Ellipse": two pins and a string loop on cardboard; the pencil inside the string traces an ellipse; drag to move the pins apart.
import { kit, cardsPage, BODY } from "../kit.js";

const ART = [["v2/L16-6.webp",[5.812,19.667,6.0,11.556]],["v2/L16-9.webp",[5.812,45.556,6.0,11.556]],["v2/L16-10.webp",[38.125,45.556,5.938,11.556]]]; // the page's own cutouts, as depth planes

export default function build(ctx) {
  const K = kit(ctx), { T, V, P, RM } = K;
  K.stars(); K.art(ART);
  K.block(9, 0.15, 5, "ground", [0, -0.6, 0]); const pins = [0, 1].map(() => K.add(new T.Mesh(new T.CylinderGeometry(0.06, 0.06, 0.8, 6), K.flat(P.ink))));
  const pen = K.pencilProp(); K.add(pen); const str = K.add(K.line([V(), V(), V(), V()], P.blue)), trace = K.add(K.line([V(), V()], P.gold)), tr = [];
  K.title("Activity: draw an ellipse", [0, 2.6, 0]); K.label("pins = the two foci", [-3, 1.6, 0], { h: 0.28 }); K.label("string loop keeps the total distance the same", [0, -2.8, 0], { h: 0.28, color: P.goldCss });
  const drag = K.scrub(2, 1.2, 0.2, 2.6), cam = K.cam([0, 7, 10], [0, -0.4, 0], 0.2); let lc = -1;
  K.touch(pen);
  return { update(t) { cam(t); const c = drag.v, L = 2 * 2.8, a = L / 2; if (Math.abs(c - lc) > 0.02) { lc = c; tr.length = 0; }
    pins[0].position.set(-c, -0.1, 0); pins[1].position.set(c, -0.1, 0); const b = Math.sqrt(Math.max(0.01, a * a - c * c)), th = -K.tick(t) * 0.8 - (RM ? 1 : 0), p = V(Math.cos(th) * a, -0.45, Math.sin(th) * b);
    pen.position.copy(p); pen.rotation.set(0.3, 0, 0.2); K.setLine(str, [V(-c, 0, 0), p.clone().setY(0), V(c, 0, 0), V(-c, 0, 0)]); tr.push(p.clone().setY(-0.5)); if (tr.length > 260) tr.shift(); if (tr.length > 1) K.setLine(trace, tr); }, dispose() {} };
}
