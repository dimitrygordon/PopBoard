// D03 p01 "How Did We Figure Out That Earth Moves?": a geocentric wheel of planets with Earth at the hub refolds into a Sun-centered wheel; Jupiter's four moons circle in the corner.
import { kit, cardsPage, BODY } from "../kit.js";

const ART = [["v2/L01-1.webp",[0.0,0.0,24.812,99.111]],["v2/L01-4.webp",[74.688,77.222,15.875,12.222]]]; // the page's own cutouts, as depth planes

export default function build(ctx) {
  const K = kit(ctx), { T, V, P, RM } = K;
  K.stars(); K.art(ART);
  const names = ["mercury", "venus", "mars", "jupiter", "saturn"], rad = [1.6, 2.3, 3.7, 4.6, 5.4];
  const earth = K.body("earth", 0.32, "Earth"), sun = K.sun(0.5), hoops = rad.map((r) => K.ring(r, P.gold, { opacity: 0.6 })), eh = K.ring(3.0, P.blue, { dash: 0.15 });
  const pl = names.map((b, i) => K.body(b, 0.16 + i * 0.03, null));
  const jup = K.body("jupiter", 0.3, "Jupiter's moons", { pos: [-6.5, 3, -2] }), jm = [0, 1, 2, 3].map(() => K.ball(0.06, "moon"));
  K.title("How did we figure out that Earth moves?", [0, 3.1, 0]);
  const cap = K.label("", [0, -3.3, 0], { h: 0.3, color: P.goldCss }), cam = K.cam([0, 5.5, 13], [0, 0, 0], 0.3), drag = K.scrub(1, 0, 0, 1); let last = -1;
  K.touch(earth);
  return { update(t) { cam(t); const k = drag.touched ? drag.v : RM ? 1 : Math.min(1, Math.max(0, (t - 3) / 3) % 1 + (t > 6 ? 1 : 0)), s = k * k * (3 - 2 * k);
    // k = 0: Earth at hub, Sun on a hoop; k = 1: Sun at hub, Earth on its 1 AU hoop
    const tt = K.tick(t) * 0.3, ea = V(Math.cos(-tt * 0.5) * 3, 0, Math.sin(-tt * 0.5) * 3).multiplyScalar(s), sa = V(Math.cos(-tt * 0.5 + Math.PI) * 3, 0, Math.sin(-tt * 0.5 + Math.PI) * 3).multiplyScalar(1 - s);
    earth.userData.at(ea); sun.position.copy(sa); const c = sun.position; hoops.forEach((h) => h.position.copy(c)); eh.position.copy(c); eh.material.opacity = 1;
    pl.forEach((p, i) => { const a = -tt / Math.pow(rad[i], 1.5) * 4 + i; p.userData.at(V(c.x + Math.cos(a) * rad[i], 0, c.z + Math.sin(a) * rad[i])); });
    jm.forEach((m, i) => { const a = -tt * (4 - i) + i; m.position.set(-6.5 + Math.cos(a) * (0.5 + i * 0.18), 3, -2 + Math.sin(a) * (0.5 + i * 0.18)); });
    const ph = k > 0.5 ? 1 : 0; if (ph !== last) { last = ph; cap.material.map && ctx.label && (cap.visible = true); cap.visible = true; } }, dispose() {} };
}
