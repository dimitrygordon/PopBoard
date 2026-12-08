// D03 p25 "Newton's Math Finds a Planet": Uranus drifts off a dashed predicted path; drag the search cursor; at the predicted spot Neptune pops up.
import { kit, cardsPage, BODY } from "../kit.js";

const ART = []; // the page's own cutouts, as depth planes

export default function build(ctx) {
  const K = kit(ctx), { T, V, P, RM } = K;
  K.stars(); K.art(ART);
  const sun = K.sun(0.35); K.ring(3.2, P.blue, { opacity: 0.7 }); K.ring(5.0, P.blue, { dash: 0.15 }); const ur = K.body("uranus", 0.2, "Uranus", { h: 0.24 }), pred = K.add(K.line([V(), V()], P.gold, { dash: 0.1 }));
  const nep = K.body("neptune", 0.22, "Neptune!", { h: 0.28, color: P.goldCss }), cur = K.hoop(0.35, 0.03, P.gold, {}); const tgt = -2.2;
  K.title("Newton's math finds a planet (1846)", [0, 2.9, 0]); K.label("Uranus drifts off its predicted path", [0, -3.0, 0], { h: 0.3 }); K.notToScale([4.6, -3.0, 0]);
  const drag = K.scrub(3, -0.5), cam = K.cam([0, 6, 9.5], [0, 0, 0], 0.25);
  K.touch(cur);
  return { update(t) { cam(t); const a = -K.tick(t) * 0.1 - 1.2; const w = Math.sin(a - tgt) * 0.15; ur.userData.at(V(Math.cos(a) * (3.2 + w), 0, Math.sin(a) * (3.2 + w)));
    const pts = []; for (let i = 0; i <= 12; i++) { const b = a - 0.6 + i * 0.1; pts.push(V(Math.cos(b) * 3.2, 0, Math.sin(b) * 3.2)); } K.setLine(pred, pts);
    const c = drag.touched ? drag.v : RM ? tgt : tgt + Math.sin(K.tick(t) * 0.4) * 1.2; cur.position.set(Math.cos(c) * 5, 0, Math.sin(c) * 5);
    const hit = Math.abs(c - tgt) < 0.2; nep.visible = nep.userData.lab.visible = hit; nep.userData.at(V(Math.cos(tgt) * 5, 0, Math.sin(tgt) * 5)); }, dispose() {} };
}
