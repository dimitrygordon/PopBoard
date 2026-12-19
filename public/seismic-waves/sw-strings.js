// Shared student-facing copy for Desktop and Meta Quest 3S VR.
// Zero em dashes, zero en dashes. All dynamic depth values injected at runtime.

export const SW_STRINGS = Object.freeze({
  title: "Seismic Waves & Earth's Interior",
  subtitle: "PREM Seismograph & Shadow Zone Lab",
  kolaCompare:
    "The Kola Superdeep Borehole reached 12.262 km, the deepest vertical hole ever drilled, yet only 0.19 percent of the way to Earth's center. Seismic waves let us study far deeper.",
  kolaDrillStop:
    "Drill stopped at 12.262 km (0.19 percent of Earth's radius). The core begins at 2,891 km depth. Seismic waves are how we 'see' deeper.",
  mantleSolid:
    "S-waves travel through the mantle, so the mantle is solid rock, not a pool of magma.",
  coreLiquid:
    "S-waves stop at the outer core. Liquids cannot carry S-waves, so the outer core is liquid.",
  pShadow:
    "P-waves slow down and bend sharply when they enter the outer core. This leaves a P-wave shadow zone where direct P-waves do not arrive.",
  pDiffNote:
    "In land-station PREM (shallow quake), direct P reaches ~98 deg, direct S ~103 deg, and PKP emerges near ~145 deg. Textbooks quote 103 to 142 deg because weak P_diff waves diffract along the CMB to ~103-105 deg and older tables put PKP slightly closer.",
  pkikpLehmann:
    "Faint PKIKP waves cross the solid inner core and arrive inside the P-wave shadow zone beyond about 116 to 117 degrees. In 1936, Inge Lehmann used these faint arrivals to prove Earth has a solid inner core.",
  sksNote:
    "SKS note: S-waves can convert to P in the liquid outer core and back to S (SKS) at large distances, so the S shadow zone means no direct S-waves.",
  regionalRule:
    "Regional rule (nearby crustal quakes under 500 km only): distance in km is roughly 8 times the S-P lag in seconds. This lab uses the exact global PREM S-P curve.",
  ringsOne:
    "One station gives a distance circle, but not which direction.",
  ringsTwo:
    "Two stations cross at two possible epicenters.",
  ringsThree:
    "Three stations intersect at one unique epicenter.",
  noS:
    "No direct S arrival: this station is in the S-wave shadow zone.",
  noP:
    "No direct P arrival: this station is in the P-wave shadow zone.",
  particleP:
    "P-wave (Primary): compresses rock along the ray. Solids and liquids.",
  particleS:
    "S-wave (Secondary): shakes rock side to side. Solids only.",
  vrDisclaimer:
    "PREM SPHERICAL RAY MODEL (LAND-STATION CRUST) | WAVEFRONT SPEED SCALED FOR CLASSROOM VIEWING",
});

export function formatSShadowString(sShadowDeg) {
  const rounded = Math.round(Number(sShadowDeg) || 103);
  return (
    "No direct S-waves arrive beyond about " +
    rounded +
    " degrees for this quake depth. This is the S-wave shadow zone."
  );
}

// Unspoiled 5-minute Guided Lab prompts: ask first, reveal evidence only after student action.
export const GUIDED_STEPS = Object.freeze([
  Object.freeze({
    id: 1,
    time: "0:00 to 0:45",
    title: "1. Predict: How deep have humans drilled?",
    prompt:
      "Look at the Earth cutaway and Kola marker. Pick a prediction below, then click 'Try Drilling (Kola)' to test it.",
    choices: Object.freeze([
      { id: "core", label: "To the core" },
      { id: "mantle", label: "Halfway down" },
      { id: "crust", label: "Under 1% of radius" },
    ]),
    correctId: "crust",
    revealText:
      "Drilling stopped at 12.262 km (0.19% of Earth's 6,371 km radius). Scientists use seismic waves to probe deeper.",
  }),
  Object.freeze({
    id: 2,
    time: "0:45 to 2:00",
    title: "2. Observe: Watch the Waves Travel",
    prompt:
      "Click 'Trigger Quake' with Both waves. Watch where the dashed orange S-waves go, then pick what you observe.",
    choices: Object.freeze([
      { id: "through", label: "S crosses the core" },
      { id: "stop_oc", label: "S stops at outer core" },
      { id: "stop_m", label: "S stops in crust" },
    ]),
    correctId: "stop_oc",
    revealText:
      "S-waves cross the solid mantle and stop at the outer core (2,891 km), proving the outer core is liquid while P-waves bend sharply inward.",
  }),
  Object.freeze({
    id: 3,
    time: "2:00 to 3:45",
    title: "3. Triangulate the Mystery Quake",
    prompt:
      "Switch to Mystery Quake. Click each seismogram to pick P and S onsets, watch 1, 2, then 3 rings form, and place your epicenter guess.",
    choices: null,
    correctId: null,
    revealText:
      "One ring gives a circle, two rings cross at two points, and three rings meet at one epicenter.",
  }),
  Object.freeze({
    id: 4,
    time: "3:45 to 4:30",
    title: "4. Explain with Evidence",
    prompt:
      "Use your evidence to finish: 'We know the outer core is...' and 'We need three seismic stations because...'",
    choices: null,
    correctId: null,
    revealText:
      "Evidence: S-waves cannot travel through liquids, and three non-collinear distance rings intersect at a single point.",
  }),
  Object.freeze({
    id: 5,
    time: "4:30 to 5:00",
    title: "5. Depth Prediction & Exit Ticket",
    prompt:
      "Predict how a Deep 600 km quake changes the shadow edges, test 'Deep 600 km', then complete the visual Exit Ticket.",
    choices: Object.freeze([
      { id: "wider", label: "Shifts inward (smaller deg)" },
      { id: "same", label: "Stays identical" },
      { id: "outer", label: "Shifts outward (larger deg)" },
    ]),
    correctId: "wider",
    revealText:
      "A deeper 600 km focus shifts both P and S shadow edges inward by about 2.2 degrees. Ready for the Exit Ticket!",
  }),
]);

export const EXIT_TICKET_ITEMS = Object.freeze([
  Object.freeze({
    id: "q1",
    visual: "s_stop",
    question: "Study the diagram on the left. What do these wave paths prove about the orange layer below 2,891 km?",
    choices: Object.freeze([
      { id: "liquid", label: "It is liquid (cannot carry shear)" },
      { id: "solid", label: "It is solid granite" },
      { id: "hollow", label: "It is empty space" },
    ]),
    correctId: "liquid",
  }),
  Object.freeze({
    id: "q2",
    visual: "rings",
    question: "How many seismic stations are needed to pin down one unique epicenter?",
    choices: Object.freeze([
      { id: "1", label: "1 station" },
      { id: "2", label: "2 stations" },
      { id: "3", label: "3 stations" },
    ]),
    correctId: "3",
  }),
  Object.freeze({
    id: "q3",
    visual: "kola",
    question: "Why do scientists use seismic waves instead of drilling to map Earth's core?",
    choices: Object.freeze([
      { id: "depth", label: "Deepest drill (12.262 km) is only 0.19% of Earth's radius" },
      { id: "soft", label: "Mantle rock is too soft to drill" },
      { id: "fast", label: "Drilling is faster than waves" },
    ]),
    correctId: "depth",
  }),
]);
