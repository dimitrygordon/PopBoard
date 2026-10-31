// D03 p28 "The Standards Behind This Lesson": static standards cards.
import { kit, cardsPage, BODY } from "../kit.js";

const ART = [["v2/L28-3.webp",[3.438,43.222,11.188,9.444]],["v2/L28-4.webp",[3.5,71.778,11.125,9.333]]]; // the page's own cutouts, as depth planes

export default function build(ctx) {
  return cardsPage(ctx, { title: "The standards behind this lesson", kind: "standards", art: ART, items: ["ES.2.5: how ideas change with new data", "ES.2.4: models of orbits from Newton's gravity", "ES.4.7: Sun and Moon gravity make tides"] });
}
