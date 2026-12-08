// D03 p12 "Tycho Brahe's Data": a giant quadrant stands up and its arm sweeps to a star; a notebook fills with marks; drag to swing the arm.
import { kit, cardsPage, BODY } from "../kit.js";

const ART = [["v2/L12-4.webp",[33.812,61.111,13.625,24.111]],["v2/L12-6.webp",[73.5,68.667,4.0,7.111]]]; // the page's own cutouts, as depth planes

export default function build(ctx) {
  const K = kit(ctx), { T, V, P, RM } = K;
  K.stars(); K.art(ART);
  const R = 3.2, q = new T.Group(); K.add(q); q.position.set(-2.2, -2.2, -1);
  q.add(K.line([V(0, 0, 0), V(R, 0, 0)], P.ink)); q.add(K.line([V(0, 0, 0), V(0, R, 0)], P.ink));
  const arcP = []; for (let i = 0; i <= 30; i++) { const a = i / 30 * Math.PI / 2; arcP.push(V(Math.cos(a) * R, Math.sin(a) * R, 0)); } q.add(K.line(arcP, P.gold));
  for (let d = 0; d <= 90; d += 10) { const a = d * Math.PI / 180; q.add(K.line([V(Math.cos(a) * R, Math.sin(a) * R, 0), V(Math.cos(a) * (R - 0.25), Math.sin(a) * (R - 0.25), 0)], P.gold)); }
  const arm = new T.Mesh(new T.BoxGeometry(R + 0.4, 0.08, 0.08), K.flat(P.gold)); arm.geometry.translate((R + 0.4) / 2, 0, 0); q.add(arm);
  const star = K.add(new T.Mesh(new T.OctahedronGeometry(0.18, 0), new T.MeshBasicMaterial({ color: P.gold }))); const sa = 0.85; star.position.set(-2.2 + Math.cos(sa) * 6, -2.2 + Math.sin(sa) * 6, -1);
  const book = K.card(2.4, 2.6, { pos: [3.6, -0.6, 0] }), marks = []; for (let i = 0; i < 12; i++) { const m = K.line([V(-0.8, 0, 0.05), V(-0.8 + 0.4 + Math.random() * 1.1, 0, 0.05)], P.ink); m.position.y = 1 - i * 0.18; m.visible = false; book.add(m); marks.push(m); }
  K.title("Tycho Brahe's careful data", [0, 2.9, 0]); K.label("quadrant", [-1.2, -2.6, 0], { h: 0.28 }); const deg = K.label("", [3.6, 1.1, 0], { h: 0.3, color: P.goldCss });
  const drag = K.scrub(1.6, 0.3, 0, 1.5), cam = K.cam([0, 0, 13], [0, 0, 0], 0.25); let n = 0, on = false;
  K.touch(arm);
  return { update(t) { cam(t); const a = drag.touched ? drag.v : RM ? sa : sa + Math.sin(K.tick(t) * 0.6) * 0.5; arm.rotation.z = a;
    const hit = Math.abs(a - sa) < 0.05; star.scale.setScalar(hit ? 1.6 : 1); if (hit && !on && n < 12) marks[n++].visible = true; on = hit; }, dispose() {} };
}
