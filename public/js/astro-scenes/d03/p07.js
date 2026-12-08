// D03 p07 "Ptolemy's Way: Epicycles": Mars rides a small wheel that rides a big wheel around Earth; drag the speed slider: when the small wheel wins, Mars seems to go backward.
import { kit, cardsPage, BODY } from "../kit.js";

const ART = []; // the page's own cutouts, as depth planes

export default function build(ctx) {
  const K = kit(ctx), { T, V, P, RM } = K;
  K.stars(); K.art(ART);
  const earth = K.body("earth", 0.35, "Earth"), big = K.ring(3.2, P.blue, { opacity: 0.7 }), small = K.ring(1.1, P.gold), mars = K.body("mars", 0.18, "Mars", { h: 0.24 });
  const spoke = K.add(K.line([V(), V(1, 0, 0)], P.ink, { opacity: 0.6 })), trail = [], tl = K.add(K.line([V(), V()], P.red, { opacity: 0.7 }));
  const sight = K.add(K.line([V(), V()], P.gold, { dash: 0.15 }));
  K.title("Ptolemy's way: epicycles", [0, 3.0, 0]); const st = K.label("", [0, -3.2, 0], { h: 0.3, color: P.goldCss });
  const sp = K.slider("epicycle speed", [2.6, -1.9, 0], 2.4, 0.6), cam = K.cam([0, 6, 11], [0, 0, 0], 0.3); let A = 0, B = 0, prev = 0, back = false, sBack = null, sFwd = null;
  sBack = ctx.label("Mars seems to go backward!", [-1.5, -1.9, 0], { layer: "fg", h: 0.3, color: P.goldCss }); sFwd = ctx.label("Mars moves forward", [-1.5, -1.9, 0], { layer: "fg", h: 0.3 }); st.visible = false;
  return { update(t, dt) { cam(t); const v = sp.place(), d = RM ? 0.016 : (dt || 0.016); A += d * 0.25; B += d * (0.3 + v * 3);
    const c = V(Math.cos(-A) * 3.2, 0, Math.sin(-A) * 3.2); small.position.copy(c); const m = c.clone().add(V(Math.cos(-B) * 1.1, 0, Math.sin(-B) * 1.1)); mars.userData.at(m);
    K.setLine(spoke, [c, m]); K.setLine(sight, [V(), m.clone().multiplyScalar(1.6)]); trail.push(m.clone()); if (trail.length > 160) trail.shift(); if (trail.length > 1) K.setLine(tl, trail);
    const ang = Math.atan2(-m.z, m.x), dA = Math.atan2(Math.sin(ang - prev), Math.cos(ang - prev)); prev = ang; back = dA < 0; sBack.visible = back; sFwd.visible = !back; }, dispose() {} };
}
