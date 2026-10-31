// D03 p14 "Kepler's Second Law": an ellipse with the Sun at a focus; the planet speeds up near the Sun and slows far away while equal-time wedges shade in with equal areas; drag the eccentricity slider.
import { kit, cardsPage, BODY } from "../kit.js";

const ART = [["v2/L14-4.webp",[73.5,55.111,16.625,36.889]]]; // the page's own cutouts, as depth planes

export default function build(ctx) {
  const K = kit(ctx), { T, V, P, RM } = K;
  K.stars(); K.art(ART);
  const sun = K.sun(0.3), pl = K.body("earth", 0.17, "planet", { h: 0.22 }), N = K.phone ? 40 : 64;
  let orbit = K.ellipse(3.4, 0.6, P.gold); const mk = () => new T.Mesh(new T.BufferGeometry(), K.flat(P.blue, 0.4, T.DoubleSide));
  const wA = K.add(mk()), wB = K.add(mk()); wB.material.color.set(P.gold); const fan = (g, a, e, M0, M1) => { const v = [V()]; for (let i = 0; i <= 16; i++) v.push(K.orbitPos(a, e, -(M0 + (M1 - M0) * i / 16))); const pos = []; for (let i = 1; i < v.length - 1; i++) pos.push(0, 0, 0, v[i].x, 0, v[i].z, v[i + 1].x, 0, v[i + 1].z); g.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); };
  K.label("fast near the Sun", [3.6, 0.6, 0], { layer: "mid", h: 0.28, color: P.blueCss }); K.label("slow far away", [-6.4, 0.7, 0], { layer: "mid", h: 0.28, color: P.goldCss });
  K.label("equal times sweep equal areas", [0, -3.1, 0], { h: 0.3 }); K.title("Kepler's second law", [0, 2.9, 0]); K.notToScale([4.6, -3.1, 0]);
  const sl = K.slider("eccentricity", [-3.6, -2.4, 0], 2.4, 0.75), cam = K.cam([-2, 6, 9], [-2, 0, 0], 0.25); let le = -1;
  return { update(t) { cam(t); const e = 0.1 + sl.place() * 0.7, a = 3.4;
    if (Math.abs(e - le) > 0.01) { le = e; const pts = []; for (let i = 0; i <= 120; i++) pts.push(K.orbitPos(a, e, i / 120 * Math.PI * 2)); K.setLine(orbit, pts); fan(wA.geometry, a, e, -0.35, 0.35); fan(wB.geometry, a, e, Math.PI - 0.35, Math.PI + 0.35); }
    pl.userData.at(K.orbitPos(a, e, -K.tick(t) * 0.6 - (RM ? 0.5 : 0))); }, dispose() {} };
}
