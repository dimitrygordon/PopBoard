// D03 p18 "Venus's Phases": Sun, Venus and Earth; Venus circles the Sun; drag Venus around; the Earth-view inset shows a big crescent near and a small gibbous far.
import { kit, cardsPage, BODY } from "../kit.js";

const ART = [["v2/L18-7.webp",[83.438,73.333,6.0,10.667]],["v2/L18-8.webp",[68.312,81.667,5.0,8.889]],["v2/L18-9.webp",[18.75,85.444,4.125,7.222]]]; // the page's own cutouts, as depth planes

export default function build(ctx) {
  const K = kit(ctx), { T, V, P, RM } = K;
  K.stars(); K.art(ART);
  const sun = K.sun(0.5); K.ring(2.2, P.gold, { opacity: 0.7 }); K.ring(3.8, P.blue, { dash: 0.12 }); const earth = K.body("earth", 0.22, "Earth", { pos: [3.8, 0, 0] });
  const venus = K.litBall(0.18, "venus"), sight = K.add(K.line([V(), V()], P.ink, { dash: 0.1 }));
  const inset = K.card(2.2, 2.2, { pos: [-4.4, 0.6, 0], layer: "fg" }), iv = K.litBall(0.5, "venus", { layer: "fg" }); iv.position.set(-4.4, 0.6, 0.6);
  K.label("view from Earth", [-4.4, 2.0, 0], { h: 0.26 }); K.label("Sun-centered: full set of phases", [0, -3.0, 0], { h: 0.3, color: P.goldCss }); K.title("Venus's phases", [0, 3.0, 0]); K.notToScale([4.6, -3.0, 0]);
  const drag = K.scrub(5), cam = K.cam([0, 6, 9.5], [0, 0, 0], 0.25);
  K.touch(venus);
  return { update(t) { cam(t); const a = -(K.tick(t) * 0.35 + drag.v), v = V(Math.cos(a) * 2.2, 0, Math.sin(a) * 2.2); venus.position.copy(v); venus.userData.face(V());
    K.setLine(sight, [earth.position, v]); const d = earth.position.distanceTo(v); iv.scale.setScalar(1.6 / d * 1.2);
    // inset: Venus as seen from Earth: turn the lit half toward where the Sun sits relative to the Earth to Venus line
    const toV = v.clone().sub(earth.position).normalize(), toS = V().sub(v).normalize(), ang = Math.acos(Math.max(-1, Math.min(1, toV.dot(toS)))), side = Math.sign(toV.x * toS.z - toV.z * toS.x) || 1;
    iv.rotation.set(0, Math.PI + side * (Math.PI - ang), 0); }, dispose() {} };
}
