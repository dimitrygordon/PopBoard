// D03 p19 "Galileo's Telescope": a telescope tips toward Jupiter; step night by night: the four moons shift side to side as they orbit.
import { kit, cardsPage, BODY } from "../kit.js";

const ART = [["v2/L19-7.webp",[4.625,43.0,27.75,17.778]],["v2/L19-5.webp",[40.812,37.889,15.75,27.889]],["v2/L19-6.webp",[70.75,37.889,15.75,27.889]]]; // the page's own cutouts, as depth planes

export default function build(ctx) {
  const K = kit(ctx), { T, V, P, RM } = K;
  K.stars(); K.art(ART);
  const tube = K.add(new T.Mesh(new T.CylinderGeometry(0.18, 0.26, 3.2, 10), K.flat(P.gold))); tube.position.set(-3.6, -1.6, 2); tube.rotation.set(0, 0, -0.9);
  const jup = K.body("jupiter", 0.7, "Jupiter", { pos: [2, 0.4, -3] }), per = [1.77, 3.55, 7.15, 16.7], R = [1.3, 1.8, 2.5, 3.4], nm = ["Io", "Europa", "Ganymede", "Callisto"];
  const moons = nm.map((n, i) => K.body(["io", "europa", "rock", "moon"][i], 0.12, n, { h: 0.2 }));
  const night = K.label("", [0, -2.9, 0], { h: 0.32, color: P.goldCss }); night.visible = false; const nl = []; for (let i = 0; i < 8; i++) { const s = ctx.label(`night ${i + 1}`, [0, -2.9, 0], { layer: "fg", h: 0.32, color: P.goldCss }); s.visible = false; nl.push(s); }
  K.title("Galileo's telescope: moons circle Jupiter", [0, 3.0, 0]); K.notToScale();
  const drag = K.scrub(6, 0, 0, 7.99), cam = K.cam([-1, 0.6, 8], [1.5, 0.3, -3], 0.2);
  K.touch(...moons);
  return { update(t) { cam(t); const n = drag.touched ? drag.v : RM ? 2 : (t * 0.6) % 8; const k = Math.floor(n); nl.forEach((s, i) => (s.visible = i === k));
    moons.forEach((m, i) => { const a = n / per[i] * Math.PI * 2 + i; m.userData.at(V(2 + Math.cos(a) * R[i], 0.4, -3 + Math.sin(a) * R[i] * 0.3)); }); }, dispose() {} };
}
