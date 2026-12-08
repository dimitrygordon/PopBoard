// D03 p06 "Retrograde Motion": a curved star backdrop stands up; Mars dots pop out week by week tracing a backward loop; drag to scrub the weeks.
import { kit, cardsPage, BODY } from "../kit.js";

const ART = []; // the page's own cutouts, as depth planes

export default function build(ctx) {
  const K = kit(ctx), { T, V, P, RM } = K;
  K.stars(); K.art(ART);
  const R = 9, W = 30, dots = [], labs = [];
  K.add(K.specks(K.phone ? 70 : 160, () => { const a = (Math.random() - 0.5) * 1.6; return [Math.sin(a) * R, Math.random() * 6 - 3, -Math.cos(a) * R]; }, P.ink, 0.12));
  const pos = (w) => { const s = w / W, x = (s - 0.5) * 5 - 1.1 * Math.sin(s * Math.PI * 2), y = 0.7 * (1 - Math.cos(s * Math.PI * 2)) - 0.8 + s * 0.6; const a = x * 0.5; return V(Math.sin(a) * (R - 0.4), y, -Math.cos(a) * (R - 0.4)); };
  for (let w = 0; w <= W; w++) { const d = new T.Mesh(new T.SphereGeometry(0.11, 8, 6), K.mat("mars", { basic: true })); d.position.copy(pos(w)); d.visible = false; ctx.layers.mid.add(d); dots.push(d); }
  const path = K.add(K.line(Array.from({ length: 61 }, (_, i) => pos(i / 2)), P.red, { dash: 0.12, opacity: 0.6 }));
  K.title("Retrograde motion: Mars loops backward", [0, 2.9, 0]); const wk = K.label("week 0", [0, -2.9, 0], { h: 0.34, color: P.goldCss });
  K.label("east", [-4.2, -2.2, 0], { h: 0.28 }); K.label("west", [4.2, -2.2, 0], { h: 0.28 });
  const drag = K.scrub(30, 0, 0, W), cam = K.cam([0, 0, 2], [0, 0, -9], 0.15); let shown = -1;
  K.touch(path);
  return { update(t) { cam(t); const w = Math.floor(drag.touched ? drag.v : RM ? W : (t * 4) % (W + 8)); if (w !== shown) { shown = w; dots.forEach((d, i) => (d.visible = i <= w)); } }, dispose() {} };
}
