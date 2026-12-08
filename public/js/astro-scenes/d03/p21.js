// D03 p21 "Newton's Cannonball": a mountain stands on Earth; launch speeds: slow lands nearby, faster lands farther, orbital speed falls around Earth forever, F_g always toward the center.
import { kit, cardsPage, BODY } from "../kit.js";

const ART = [["v2/L21-3.webp",[0.0,22.333,56.563,77.667]]]; // the page's own cutouts, as depth planes

export default function build(ctx) {
  const K = kit(ctx), { T, V, P, RM } = K;
  K.stars(); K.art(ART);
  const R = 2.2, earth = K.ball(R, "earth"); const mt = K.add(new T.Mesh(new T.ConeGeometry(0.5, 0.9, 8), K.mat("ground"))); mt.position.set(0, R + 0.35, 0);
  const ball = K.ball(0.1, "iron"), fg = K.arrow(P.gold, { r: 0.04 }), fl = K.label("F_g", [0, 0, 0], { layer: "mid", h: 0.3, color: P.goldCss }), tr = K.add(K.line([V(), V()], P.red));
  const paths = [0.55, 0.75, 1.0].map((v) => { const pts = []; let p = V(0, R + 0.85, 0), u = V(v * 1.48, 0, 0); for (let i = 0; i < 900 && p.length() >= R; i++) { const a = p.clone().normalize().multiplyScalar(-4.84 / p.lengthSq()); u.addScaledVector(a, 0.01); p.addScaledVector(u, 0.01); if (i % 6 === 0) pts.push(p.clone()); } return pts; });
  paths.forEach((p, i) => K.add(K.line(p, P.blue, { dash: 0.1, opacity: 0.6 })));
  const sl = K.slider("launch speed", [3.6, -2.4, 0], 2.4, 0.9); K.title("Newton's cannonball: an orbit is falling around Earth", [0, 3.0, 0]); K.notToScale([-4.4, -2.9, 0]);
  const cam = K.cam([0, 1.2, 17], [0, 0.6, 0], 0.25); let p = V(), u = V(), lv = -1, pts = [];
  return { update(t, dt) { cam(t); const v = 0.4 + sl.place() * 0.65; if (Math.abs(v - lv) > 0.02 || p.length() < R) { lv = v; p.set(0, R + 0.85, 0); u.set(v * 1.48, 0, 0); pts = []; }
    for (let s = 0; s < (RM ? 0 : 3); s++) { const a = p.clone().normalize().multiplyScalar(-4.84 / p.lengthSq()); u.addScaledVector(a, 0.01); p.addScaledVector(u, 0.01); if (p.length() < R) { p.setLength(R); break; } }
    ball.position.copy(p); pts.push(p.clone()); if (pts.length > 400) pts.shift(); if (pts.length > 1) K.setLine(tr, pts);
    const dir = p.clone().negate().normalize(); fg.userData.set(p, dir, 0.8); fl.position.copy(p.clone().addScaledVector(dir, 0.4).add(V(0.3, 0, 0.3))); }, dispose() {} };
}
