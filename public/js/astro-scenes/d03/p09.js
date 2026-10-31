// D03 p09 "Check: Ptolemy's Mars": answer cards stand up from the page, wobble on hover and flip when picked.
import { kit, cardsPage, BODY } from "../kit.js";

const ART = [["v2/L09-7.webp",[49.75,42.889,6.188,11.0]],["v2/L09-11.webp",[49.75,68.889,6.188,11.0]],["v2/L09-6.webp",[6.0,42.889,6.188,10.889]]]; // the page's own cutouts, as depth planes

export default function build(ctx) {
  return cardsPage(ctx, { title: "Ptolemy's model: why does Mars go backward?", art: ART, items: ["A) Mars rides its epicycle", "B) Earth passes Mars", "C) Mars stops and reverses", "D) Clouds block our view"], backs: ["Yes: that is Ptolemy's idea", "True, but that is Copernicus", "No: Mars never reverses", "No: clouds do not move Mars"] });
}
