// D03 p03 "Today I Can": goal tabs fold up one by one, each ticked with a hand-drawn check.
import { kit, cardsPage, BODY } from "../kit.js";

const ART = [["v2/L03-5.webp",[6.562,56.444,5.188,9.222]],["v2/L03-3.webp",[6.75,30.222,4.812,8.667]],["v2/L03-6.webp",[7.0,83.667,4.312,7.778]]]; // the page's own cutouts, as depth planes

export default function build(ctx) {
  return cardsPage(ctx, { title: "Today I can...", kind: "goals", art: ART, items: ["explain retrograde motion two ways", "tell how Tycho, Kepler and Galileo changed the model", "use P² = a³ for a year or a distance", "explain an orbit as falling around Earth"] });
}
