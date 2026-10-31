// D03 p23 "Check: Draw It": blank Earth frames lie flat with Sun and Moon pieces standing ready.
import { kit, cardsPage, BODY } from "../kit.js";

const ART = [["v2/L23-6.webp",[23.188,57.889,6.75,12.0]],["v2/L23-7.webp",[68.0,57.889,6.688,12.0]]]; // the page's own cutouts, as depth planes

export default function build(ctx) {
  return cardsPage(ctx, { title: "Draw spring and neap tides", kind: "standards", art: ART, items: ["Frame 1: spring tide (new or full Moon)", "Frame 2: neap tide (quarter Moon)", "Label high and low tide, add pull arrows"] });
}
