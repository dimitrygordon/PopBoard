// D03 p11 "Copernicus's Way": Sun, Earth on the inside track and Mars outside, star wall behind; scrub time and numbered sight lines 1 to 7 show Mars's apparent spot loop backward as Earth passes.
import { kit, cardsPage, BODY } from "../kit.js";

const ART = [["v2/L11-4.webp",[40.625,89.778,4.188,7.444]]]; // the page's own cutouts, as depth planes

export default function build(ctx) {
  const K = kit(ctx), { T, V, P, RM } = K;
  K.stars(); K.art(ART);
  const sun = K.sun(0.4, [0, 0, 2]); K.ring(1.6, P.blue, { pos: [0, 0, 2] }); K.ring(2.6, P.red, { pos: [0, 0, 2], opacity: 0.7 });
  const earth = K.body("earth", 0.18, "Earth", { h: 0.22 }), mars = K.body("mars", 0.15, "Mars", { h: 0.22 }), wallZ = -7;
  K.add(K.specks(K.phone ? 60 : 140, () => [(Math.random() - 0.5) * 18, (Math.random() - 0.5) * 5, wallZ - 0.2], P.ink, 0.12));
  const lines = [], nums = [], marks = [];
  for (let i = 0; i < 7; i++) { lines.push(K.add(K.line([V(), V()], P.gold, { dash: 0.12, opacity: 0.8 }))); nums.push(K.label(String(i + 1), [0, 0, 0], { layer: "mid", h: 0.3, color: P.goldCss }));
    const m = new T.Mesh(new T.SphereGeometry(0.12, 8, 6), K.mat("mars", { basic: true })); ctx.layers.mid.add(m); marks.push(m); }
  const ep = (k) => { const a = 0.9 - k * 0.3; return [V(Math.cos(a) * 1.6, 0, 2 - Math.sin(a) * 1.6), V(Math.cos(0.9 - k * 0.3 * 0.53) * 2.6, 0, 2 - Math.sin(0.9 - k * 0.3 * 0.53) * 2.6)]; };
  K.title("Copernicus's way: Earth passes Mars", [0, 2.9, 0]); K.notToScale();
  const drag = K.scrub(8, 0, 0, 7), cam = K.cam([0, 4, 9], [0, 0, -2], 0.25);
  K.touch(earth);
  return { update(t) { cam(t); const k = drag.touched ? drag.v : RM ? 6.99 : (t * 0.8) % 8.5, n = Math.min(7, Math.floor(k) + 1);
    const [e, m] = ep(Math.min(6, k)); earth.userData.at(e); mars.userData.at(m);
    for (let i = 0; i < 7; i++) { const [ei, mi] = ep(i), d = mi.clone().sub(ei), s = (wallZ - ei.z) / d.z, hit = ei.clone().add(d.multiplyScalar(s)); hit.y = 0.25 * Math.sin(i / 6 * Math.PI) + 0.5;
      K.setLine(lines[i], [ei, hit]); lines[i].visible = marks[i].visible = nums[i].visible = i < n; marks[i].position.copy(hit); nums[i].position.set(hit.x, hit.y + 0.4, hit.z); } }, dispose() {} };
}
