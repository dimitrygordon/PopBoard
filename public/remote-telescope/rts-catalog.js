// Curated 12-object astronomical catalog from Remote Telescope Simulator Spec v1.1 (Section 10.1).
// Coordinates are J2000 ICRS, verified against SIMBAD TAP, NED, OpenNGC, and Harris VII/202.

export const CATALOG = [
  { id: "M31",     code: "M 31",     name: "Andromeda Galaxy",     type: "Spiral galaxy",        raHms: "00h 42m 44s", decDms: "+41° 16'", raDeg: 10.684708,  decDeg: 41.26875,   magV: 3.44, sizeArcmin: 199.5, recFilters: ["g", "r", "i"],          morphology: "spiral" },
  { id: "M45",     code: "M 45",     name: "Pleiades",             type: "Open cluster",         raHms: "03h 46m 24s", decDms: "+24° 07'", raDeg: 56.600833,  decDeg: 24.113889,  magV: 1.20, sizeArcmin: 76.9,  recFilters: ["B", "V", "r"],          morphology: "cluster" },
  { id: "M42",     code: "M 42",     name: "Orion Nebula",         type: "H II emission nebula", raHms: "05h 35m 17s", decDms: "-05° 23'", raDeg: 83.8201,    decDeg: -5.3876,    magV: 4.00, sizeArcmin: 66.0,  recFilters: ["Ha", "OIII", "r"],      morphology: "nebula" },
  { id: "M1",      code: "M 1",      name: "Crab Nebula",          type: "Supernova remnant",    raHms: "05h 34m 32s", decDms: "+22° 01'", raDeg: 83.6324,    decDeg: 22.0174,    magV: 8.40, sizeArcmin: 7.0,   recFilters: ["r", "OIII", "SII"],     morphology: "filament" },
  { id: "M13",     code: "M 13",     name: "Hercules Cluster",     type: "Globular cluster",     raHms: "16h 41m 42s", decDms: "+36° 28'", raDeg: 250.423475, decDeg: 36.461319,  magV: 5.78, sizeArcmin: 33.0,  recFilters: ["g", "r", "i"],          morphology: "globular" },
  { id: "M57",     code: "M 57",     name: "Ring Nebula",          type: "Planetary nebula",     raHms: "18h 53m 35s", decDms: "+33° 02'", raDeg: 283.396237, decDeg: 33.029134,  magV: 8.80, sizeArcmin: 1.15,  recFilters: ["OIII", "Ha"],           morphology: "ring" },
  { id: "M27",     code: "M 27",     name: "Dumbbell Nebula",      type: "Planetary nebula",     raHms: "19h 59m 36s", decDms: "+22° 43'", raDeg: 299.901513, decDeg: 22.721198,  magV: 7.40, sizeArcmin: 6.7,   recFilters: ["OIII", "Ha"],           morphology: "nebula" },
  { id: "M51",     code: "M 51",     name: "Whirlpool Galaxy",     type: "Interacting spiral",   raHms: "13h 29m 53s", decDms: "+47° 12'", raDeg: 202.469575, decDeg: 47.195258,  magV: 8.36, sizeArcmin: 9.0,   recFilters: ["g", "r", "i"],          morphology: "spiral" },
  { id: "NGC7000", code: "NGC 7000", name: "North America Nebula", type: "Emission nebula",      raHms: "20h 58m 47s", decDms: "+44° 20'", raDeg: 314.695833, decDeg: 44.33,      magV: 4.00, sizeArcmin: 120.0, recFilters: ["Ha"],                   morphology: "nebula" },
  { id: "NGC5139", code: "NGC 5139", name: "Omega Centauri",       type: "Globular cluster",     raHms: "13h 26m 47s", decDms: "-47° 29'", raDeg: 201.697,    decDeg: -47.479472, magV: 3.68, sizeArcmin: 36.3,  recFilters: ["g", "r", "i"],          morphology: "globular" },
  { id: "NGC104",  code: "NGC 104",  name: "47 Tucanae",           type: "Globular cluster",     raHms: "00h 24m 05s", decDms: "-72° 05'", raDeg: 6.022329,   decDeg: -72.081444, magV: 3.95, sizeArcmin: 43.8,  recFilters: ["g", "r", "i"],          morphology: "globular" },
  { id: "NGC3372", code: "NGC 3372", name: "Carina Nebula",        type: "H II emission nebula", raHms: "10h 45m 02s", decDms: "-59° 42'", raDeg: 161.259292, decDeg: -59.699944, magV: 3.00, sizeArcmin: 120.0, recFilters: ["Ha", "OIII", "SII"],    morphology: "nebula" },
];

export const TARGET_BY_ID = Object.fromEntries(CATALOG.map((t) => [t.id, t]));
