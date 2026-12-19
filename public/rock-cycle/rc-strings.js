// Shared student-facing copy for desktop and VR. Keep punctuation as ASCII hyphen or plain words.

import { GEOTHERM_COPY, MELT_COPY, MANTLE_COPY, DIAGRAM_LABEL, NOT_TYPICAL_CAPTION } from "./rc-pt-diagram.js";
import {
  INDIANA_FIELD_CARD, SALEM_AGE, SALEM_NOTE, MARBLE_MELT_NOTE, SIO2,
} from "./rc-rocks.js";
import { PEGMATITE_NOTE } from "./rc-crystals.js";

export const TITLE = "Rock Cycle & Crystal Cooling";
export const HELP_TITLE = "About this lab";
export const HELP_BODY =
  "Move the marker on the pressure-temperature diagram, cool magma at different rates, and follow rocks around a History Web. The classic circle is one path. Real rocks also take shortcuts.";

export const STRINGS = Object.freeze({
  title: TITLE,
  helpTitle: HELP_TITLE,
  helpBody: HELP_BODY,
  geotherm: GEOTHERM_COPY,
  melt: MELT_COPY,
  mantle: MANTLE_COPY,
  diagram: DIAGRAM_LABEL,
  notTypical: NOT_TYPICAL_CAPTION,
  indiana: INDIANA_FIELD_CARD,
  salemAge: SALEM_AGE,
  salem: SALEM_NOTE,
  marbleMelt: MARBLE_MELT_NOTE,
  pegmatite: PEGMATITE_NOTE,
  sio2Felsic: SIO2.felsic,
  sio2Intermediate: SIO2.intermediate,
  sio2Mafic: SIO2.mafic,
  meltingBegins: "Melting begins",
  drySolidus: "Dry solidus (no water)",
  wetSolidus: "Wet solidus (with water)",
  classicCircle: "Classic circle",
  cement: "cement",
  magma: "MAGMA",
  paper: "Paper",
  enterVr: "Enter VR",
  enterVrShort: "VR",
  guided: "Guided Lab",
  explore: "Explore",
  breakCircle: "Break the Circle",
  predictPrompt: "Which cooled more slowly? Why?",
  coolingSplit: "Cooling rate sets: crystal size and texture",
  compositionSplit: "Composition sets: minerals and color",
  pressureNote: "Pressure estimated from depth assuming average crust density.",
  liquidusLabel: "Full melt / Liquidus",
  metaNeed: "Metamorphism needs more heat or pressure. Move the marker into a metamorphic field (above about 200 degrees C), then press Metamorphose.",
  maficMeta: "Basalt and gabbro change into greenschist, then amphibolite, as metamorphic grade rises. Granite can become granitic gneiss.",
  raceAskSize: "What changed crystal size?",
  raceAskColor: "What changed color?",
  marbleAsk: "Did the limestone melt to become marble?",
  exitFast: "Which cooled fastest?",
  exitSame: "Which two have the same composition?",
  exitPath: "Name one path the circle does not show.",
  predictGranite: "Granite cooled more slowly",
  predictBasalt: "Basalt cooled more slowly",
  raceStep1: "Cool felsic magma slowly to make granite.",
  raceStep2: "Quench felsic magma to make obsidian.",
  raceStep3: "Cool mafic magma slowly to make gabbro.",
  indianaStep: "Start with marine calcite sediment, lithify limestone, then metamorphose it to marble.",
  marbleCheck: "Marble forms by solid-state recrystallization. The calcite crystals grow without melting the rock.",
  breakMeta: "Turn metamorphic rock into sediment without melting.",
  breakIgneous: "Turn igneous rock into sedimentary rock without making metamorphic rock.",
  exitTicket: "Visual Exit Ticket",
  confusing: "What's confusing?",
  gotIt: "Got It",
  gettingThere: "Getting There",
  gotStuck: "Got Stuck",
  linksPlate: "Plate Tectonics",
  linksPatoka: "Patoka Valley",
});

export function familyLabel(family) {
  if (family === "igneous") return "Igneous";
  if (family === "sedimentary") return "Sedimentary";
  if (family === "metamorphic") return "Metamorphic";
  if (family === "magma") return "MAGMA";
  return "Sediment";
}
