// D03 p17 "Check: Asteroid Year": answer cards stand up from the page, wobble on hover and flip when picked.
import { kit, cardsPage, BODY } from "../kit.js";

const ART = [["v2/L17-5.webp",[6.0,42.889,6.188,10.889]],["v2/L17-6.webp",[37.312,42.889,6.062,11.0]],["v2/L17-11.webp",[37.312,68.778,6.062,11.0]]]; // the page's own cutouts, as depth planes

export default function build(ctx) {
  return cardsPage(ctx, { title: "An asteroid orbits at 4 AU. Its year?", art: ART, items: ["A) 4 years", "B) 8 years", "C) 16 years", "D) 64 years"], backs: ["No: P is not equal to a", "Yes! P² = 4³ = 64, P = 8", "No: that is a², not P", "No: that is P², take the root"] });
}
