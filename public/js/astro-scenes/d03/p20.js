// D03 p20 "Newton's Gravity": two mass spheres on a track with equal and opposite F_g arrows scaled to strength; drag them apart and F_g falls with distance squared.
import { kit, cardsPage, BODY } from "../kit.js";

const ART = [["v2/L20-6.webp",[5.25,67.778,14.0,31.333]],["v2/L20-5.webp",[25.938,66.444,6.375,11.556]]]; // the page's own cutouts, as depth planes

export default function build(ctx) {
  const K = kit(ctx), { T, V, P, RM } = K;
  K.stars(); K.art(ART);
  K.add(K.line([V(-5.5, -0.9, 0), V(5.5, -0.9, 0)], P.ink)); const A = K.ball(0.6, "rock"), B = K.ball(0.45, "moon");
  const fA = K.arrow(P.gold, { r: 0.06 }), fB = K.arrow(P.gold, { r: 0.06 }), lA = K.label("F_g", [0, 0, 0], { layer: "mid", h: 0.32, color: P.goldCss }), lB = K.label("F_g", [0, 0, 0], { layer: "mid", h: 0.32, color: P.goldCss });
  const sl = K.slider("mass of the big ball", [3.2, -2.5, 0], 2.4, 0.5), info = K.label("F_g = G m₁ m₂ / d²   equal and opposite", [0, 2.2, 0], { h: 0.32 });
  K.title("Newton's gravity", [0, 2.9, 0]); const drag = K.scrub(3, 2.5, 1.6, 4.8), cam = K.cam([0, 1.5, 11], [0, 0, 0], 0.25);
  K.touch(A, B);
  return { update(t) { cam(t); const d = drag.touched ? drag.v : RM ? 3 : 3.2 + Math.sin(K.tick(t) * 0.5) * 1.4, m = 0.4 + sl.place() * 1.6;
    A.scale.setScalar(Math.cbrt(m)); A.position.set(-d / 2, 0, 0); B.position.set(d / 2, 0, 0); const F = Math.min(3, 3.2 * m / (d * d));
    fA.userData.set(V(-d / 2 + 0.6, 0.0, 0.7), V(1, 0, 0), F); fB.userData.set(V(d / 2 - 0.5, 0.0, 0.7), V(-1, 0, 0), F); lA.position.set(-d / 2 + 0.6 + F / 2, 0.45, 0.7); lB.position.set(d / 2 - 0.5 - F / 2, 0.45, 0.7); }, dispose() {} };
}
