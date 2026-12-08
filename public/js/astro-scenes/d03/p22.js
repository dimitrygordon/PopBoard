// D03 p22 "Gravity Makes Tides": Earth with a water shell and the Moon; F_g arrows are longest on the near side and shortest on the far side; drag the Moon and the two bulges follow.
import { kit, cardsPage, BODY } from "../kit.js";

const ART = [["v2/L22-3.webp",[45.688,30.556,40.375,50.222]],["v2/L22-4.webp",[41.812,54.0,8.062,14.222]]]; // the page's own cutouts, as depth planes

export default function build(ctx) {
  const K = kit(ctx), { T, V, P, RM } = K;
  K.stars(); K.art(ART);
  const earth = K.ball(1.1, "earth"), water = K.add(new T.Mesh(new T.SphereGeometry(1.2, 32, 16), K.flat(P.blue, 0.35)));
  const moon = K.body("moon", 0.35, "Moon", { h: 0.26 }), arr = [0, 1, 2].map(() => K.arrow(P.gold, { r: 0.05 })), labs = ["near", "center", "far"].map((n) => K.label(`F_g ${n}`, [0, 0, 0], { layer: "mid", h: 0.24, color: P.goldCss }));
  K.title("Gravity makes tides", [0, 2.9, 0]); K.label("two bulges: toward and away from the Moon", [0, -2.9, 0], { h: 0.3 }); K.notToScale([4.6, -2.4, 0]);
  const drag = K.scrub(4), cam = K.cam([0, 5, 9], [0, 0, 0], 0.25);
  K.touch(moon);
  return { update(t) { cam(t); const a = -(K.tick(t) * 0.15 + drag.v), dir = V(Math.cos(a), 0, Math.sin(a)); moon.userData.at(dir.clone().multiplyScalar(4.6));
    water.scale.set(1.18, 0.92, 0.92); water.rotation.y = -a; [1.25, 0, -1.25].forEach((o, i) => { const p = dir.clone().multiplyScalar(o); arr[i].userData.set(p.clone().add(V(0, 0.8 - i * 0.0, 0)).setY(1.4 - i * 0.0), dir, [1.6, 1.15, 0.8][i]); labs[i].position.copy(p).setY(1.85); }); }, dispose() {} };
}
