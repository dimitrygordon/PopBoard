// D03 p15 "Kepler's Third Law": planets on nested hoops orbit at real relative speeds (outer ones slower); P² and a³ fill in per lap; drag to drop a new planet at any distance.
import { kit, cardsPage, BODY } from "../kit.js";

const ART = [["v2/L15-2.webp",[77.75,15.222,12.875,28.889]]]; // the page's own cutouts, as depth planes

export default function build(ctx) {
  const K = kit(ctx), { T, V, P, RM } = K;
  K.stars(); K.art(ART);
  const sun = K.sun(0.4), L = [["mercury", 0.39], ["venus", 0.72], ["earth", 1], ["mars", 1.52]], S = 2.2;
  L.forEach(([, a]) => K.ring(a * S, P.gold, { opacity: 0.6 })); const bods = L.map(([b, a]) => K.body(b, 0.15, `${b[0].toUpperCase() + b.slice(1)} ${a} AU`, { h: 0.2 }));
  const nr = K.ring(1, P.blue, { dash: 0.12 }), np = K.body("rock", 0.14, "", { h: 0.22 }), info = K.label("", [0, -3.0, 0], { h: 0.3, color: P.goldCss });
  K.title("Kepler's third law: P² = a³", [0, 2.9, 0]); K.notToScale([4.6, -3.0, 0]);
  const sp = K.label("", [0, -3.0, 0], { h: 0.3, color: P.goldCss }); sp.visible = false;
  const drag = K.scrub(2, 2.5, 0.3, 3), cam = K.cam([0, 6, 8.5], [0, 0, 0], 0.25); let la = 0, tags = {};
  const tag = (a) => { const k = a.toFixed(1); if (!tags[k]) { const P2 = Math.pow(+k, 1.5); tags[k] = ctx.label(`new planet: a = ${k} AU, P = ${P2.toFixed(1)} yr (P² = a³ = ${Math.pow(+k, 3).toFixed(1)})`, [0, -3.0, 0], { layer: "fg", h: 0.28, color: P.goldCss }); } Object.values(tags).forEach((s) => (s.visible = false)); tags[k].visible = true; };
  K.touch(np);
  return { update(t) { cam(t); const tt = K.tick(t) * 1.2; bods.forEach((b, i) => { const a = L[i][1], m = -tt / Math.pow(a, 1.5) + i; b.userData.at(V(Math.cos(m) * a * S, 0, Math.sin(m) * a * S)); });
    const a = drag.v; if (Math.abs(a - la) > 0.05) { la = a; nr.scale.setScalar(a * S); tag(a); } const m = -tt / Math.pow(a, 1.5); np.userData.at(V(Math.cos(m) * a * S, 0, Math.sin(m) * a * S)); }, dispose() {} };
}
