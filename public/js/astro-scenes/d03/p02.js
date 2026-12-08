// D03 p02 "Does the Sun Move Across the Sky, or Do We?": a Sun arcs over a spinning Earth; vote cards stand up, wobble and flip when picked.
import { kit, cardsPage, BODY } from "../kit.js";

const ART = []; // the page's own cutouts, as depth planes

export default function build(ctx) {
  const K = kit(ctx), { T, V, P, RM } = K;
  K.stars(); K.art(ART);
  const earth = K.tiltedEarth(1.1, 0, { pos: [-2.4, -1.4, 0] }), sun = K.sun(0.45, [0, 0, 0]);
  const arc = []; for (let i = 0; i <= 40; i++) { const a = Math.PI * i / 40; arc.push(V(-2.4 - Math.cos(a) * 3.2, -1.4 + Math.sin(a) * 3.2, -1)); } K.add(K.line(arc, P.gold, { dash: 0.15 }));
  const opts = ["A) The Sun circles us", "B) Earth spins", "C) Both look the same from here"], cards = [];
  opts.forEach((o, i) => { const c = K.card(3.5, 0.6, { pos: [3.1, 1.2 - i * 0.85, 0.5] }); const f = ctx.label(o, [0, 0, 0.05], { layer: "mid", h: 0.26 }); c.add(f); K.sk(f);
    const b = ctx.label(["Ptolemy thought so", "Copernicus said so", "That is the puzzle!"][i], [0, 0, -0.05], { layer: "mid", h: 0.26, color: P.goldCss }); c.add(b); b.visible = false; cards.push({ c, f, b, tgt: 0 }); });
  K.title("Does the Sun move across the sky, or do we?", [0, 2.4, 0]);
  let pick = -1; ctx.onDrag(({ x, y }) => { if (x < 0.5) return; const i = Math.max(0, Math.min(2, Math.floor((y - 0.25) / 0.17))); if (i !== pick) { pick = i; cards[i].tgt = Math.PI - cards[i].tgt; } });
  const cam = K.cam([0, 0.3, 13], [0, 0.2, 0], 0.25);
  K.touch(...cards.map((k) => k.c));
  return { update(t, dt) { cam(t); const a = (K.tick(t) * 0.25) % Math.PI; sun.position.set(-2.4 - Math.cos(a) * 3.2, -1.4 + Math.sin(a) * 3.2, -1); earth.userData.spin.rotation.y += (dt || 0) * 0.8;
    cards.forEach((k, i) => { k.c.rotation.y += (k.tgt + (RM ? 0 : Math.sin(t * 1.2 + i) * 0.06) - k.c.rotation.y) * Math.min(1, dt * 5 || 1); const back = Math.cos(k.c.rotation.y) < 0; k.f.visible = !back; k.b.visible = back; }); }, dispose() {} };
}
