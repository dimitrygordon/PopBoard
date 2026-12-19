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
    "In the PREM Earth model for a shallow quake, direct P-waves reach about 98 degrees, direct S-waves reach about 103 degrees, and strong core-bent PKP waves emerge near 145 degrees. Many textbooks quote 103 to 142 degrees because weak P-waves diffract along the core boundary (P_diff) out to about 103 to 105 degrees, and older tables placed the PKP focus slightly closer.",
  pkikpLehmann:
    "Faint PKIKP waves pass through the solid inner core and arrive inside the P-wave shadow zone from about 117 to 180 degrees. In 1936, Inge Lehmann used these faint arrivals to prove Earth has a solid inner core.",
  sksNote:
    "Note: S-waves can convert to P in the outer core and back to S (SKS) at large distances, so the S shadow zone means no direct S-waves.",
  regionalRule:
    "Regional rule of thumb (nearby crustal quakes only): distance in km is roughly 8 times the S-P lag in seconds. This lab uses the exact global PREM S-P curve for your chosen depth.",
  ringsOne:
    "One station tells you how far away the epicenter is, but not which direction.",
  ringsTwo:
    "Two stations give two possible epicenters where the rings cross.",
  ringsThree:
    "Three stations share one point. That point is the epicenter.",
  noS:
    "No direct S arrival: this station is in the S-wave shadow zone.",
  noP:
    "No direct P arrival: this station is in the P-wave shadow zone.",
  particleP:
    "P-wave (Primary): compresses and stretches rock along the travel direction. Travels through solids and liquids.",
  particleS:
    "S-wave (Secondary): shakes rock side to side across the travel direction. Solids only; liquids cannot carry shear.",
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

export const GUIDED_STEPS = Object.freeze([
  Object.freeze({
    id: 1,
    time: "0:00 to 0:45",
    title: "1. Predict: Can we drill to the core?",
    prompt:
      "Click 'Try Drilling' to test the Kola Superdeep Borehole (12.262 km, 0.19% of Earth's radius). How do scientists know what lies 2,891 km below?",
    lookFor: "Drilling barely scratches the crust; seismic waves probe the deep interior.",
  }),
  Object.freeze({
    id: 2,
    time: "0:45 to 2:00",
    title: "2. Watch the Shadow Zones",
    prompt:
      "Trigger a shallow 10 km quake with Both waves. Watch S-waves pass through the solid mantle and stop at the liquid outer core, while P-waves bend sharply inward.",
    lookFor: "S-waves prove the mantle is solid and the outer core is liquid.",
  }),
  Object.freeze({
    id: 3,
    time: "2:00 to 3:45",
    title: "3. Triangulate the Mystery Quake",
    prompt:
      "Switch to Mystery Quake, read S-P lags on Stations A, B, and C to draw 1, 2, then 3 distance rings, and click the globe where all three rings meet.",
    lookFor: "One ring = circle, two = 2 points, three = 1 epicenter.",
  }),
  Object.freeze({
    id: 4,
    time: "3:45 to 4:30",
    title: "4. Explain with Evidence",
    prompt:
      "Sentence starter: 'The outer core must be liquid because S-waves...' and 'Three stations are needed because two rings...'",
    lookFor: "Evidence-based explanation connecting S-wave shear motion and 3-ring intersection.",
  }),
  Object.freeze({
    id: 5,
    time: "4:30 to 5:00",
    title: "5. Depth Check & PKIKP",
    prompt:
      "Switch focal depth to Deep 600 km to see how shadow edges shift inward, then toggle PKIKP in Explore to see Inge Lehmann's 1936 inner-core arrivals.",
    lookFor: "Deeper focus shifts shadow edges; PKIKP proves the inner core is solid.",
  }),
]);
