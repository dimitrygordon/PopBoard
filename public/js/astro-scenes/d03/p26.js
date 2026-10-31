// D03 p26 "Exit Ticket": prompt cards fold up one at a time; a pencil taps beside each.
import { kit, cardsPage, BODY } from "../kit.js";

const ART = [["v2/L26-2.webp",[4.438,18.556,8.25,14.667]],["v2/L26-4.webp",[4.438,68.556,8.25,14.667]],["v2/L26-6.webp",[86.812,87.556,5.5,9.889]]]; // the page's own cutouts, as depth planes

export default function build(ctx) {
  return cardsPage(ctx, { title: "Exit ticket", kind: "exit", art: ART, items: ["1. Mars's backward loop: Ptolemy's and Copernicus's way", "2. A planet's year is 8 years. Its distance?", "3. Venus's full phases rule out which model?"] });
}
