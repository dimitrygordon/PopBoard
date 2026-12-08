// D03 p08 "Why It Lasted": Earth's orbit ring with a near star before a far star wall; drag Earth around: the expected yearly shift shrinks to zero, which is what the Greeks saw.
import { kit, cardsPage, BODY } from "../kit.js";

const ART = [["v2/L08-3.webp",[4.438,19.0,19.438,29.0]],["v2/L08-5.webp",[64.875,74.889,5.625,9.778]]]; // the page's own cutouts, as depth planes

export default function build(ctx) {
  const K = kit(ctx), { T, V, P, RM } = K;
  K.stars(); K.art(ART);
  const ring = K.ring(2.2, P.blue, { dash: 0.15 }), earth = K.body("earth", 0.25, "Earth"), sun = K.sun(0.4);
  K.add(K.specks(K.phone ? 90 : 220, () => [(Math.random() - 0.5) * 22, (Math.random() - 0.5) * 9, -16], P.ink, 0.12), "bg");
  const star = K.add(new T.Mesh(new T.OctahedronGeometry(0.2, 0), new T.MeshBasicMaterial({ color: P.gold }))); star.position.set(0, 0.6, -7); K.label("near star", [0, 1.1, -7], { layer: "mid", h: 0.3, color: P.goldCss });
  const sl = K.add(K.line([V(), V()], P.gold, { dash: 0.12 })), shift = K.arrow(P.red, { r: 0.05 });
  K.title("Why it lasted: no star shift was seen", [0, 3.0, 0]); K.label("expected shift", [3.3, -0.2, -7], { layer: "mid", h: 0.28, color: P.red && P.blueCss }); K.notToScale();
  const lab = K.label("", [0, -2.8, 0], { h: 0.28 }); lab.visible = false; const drag = K.scrub(4), cam = K.cam([0, 3.5, 7], [0, 0.3, -6], 0.2);
  K.touch(earth);
  return { update(t) { cam(t); const a = K.tick(t) * 0.4 + drag.v, e = V(Math.cos(-a) * 2.2, 0, Math.sin(-a) * 2.2); earth.userData.at(e);
    const p = star.position.clone().sub(e).multiplyScalar(1.32).add(e); K.setLine(sl, [e, p]); const sx = (p.x - star.position.x), shrink = Math.max(0, Math.cos(K.tick(t) * 0.12)); shift.userData.set(V(0, -0.2, -9.3), V(Math.sign(sx) || 1, 0, 0), Math.abs(sx) * shrink); }, dispose() {} };
}
