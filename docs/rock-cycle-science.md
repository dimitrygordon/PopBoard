# Rock Cycle and Crystal Cooling: science claims

Page: `/study-rock-cycle`. Engine: `public/rock-cycle/rc-model.js`, `rc-pt-diagram.js`, `rc-crystals.js`, `rc-rocks.js`. Desktop: `rc-desktop.js`, `rc-scene.js`. VR: `public/rock-cycle/vr/rcv-*.js`. Tests: `tests/rock-cycle.test.mjs`, `tests/rock-cycle-vr.test.mjs`.

Status: ready for Tesla sign-off. The P-T board is labeled "Simplified teaching diagram".

## Tesla Mandatory Fixes

| # | Claim | Code | Status |
|---|---|---|---|
| Fix 4 | Depth to pressure uses rho = 2800 kg/m^3, g = 9.8 m/s^2, and 1 kbar = 0.1 GPa. Gradient = 27.44 MPa/km (0.02744 GPa/km). Benchmarks within 1%: 10 km = 0.274 GPa (2.74 kbar), 20 km = 0.549 GPa (5.49 kbar), 35 km = 0.960 GPa (9.60 kbar), 40 km = 1.098 GPa (10.98 kbar). | `pressureGPa`, `pressureKbar`, `GRADIENT_MPA_PER_KM` | Ready |
| Fix 3 | Curved continental geotherm T_geo(z) = 15 + 25 z - 0.25 z^2 for 0 to 40 km. Benchmarks: 0 km 15 C, 10 km 240 C, 20 km 415 C, 35 km 583.75 C, 40 km 615 C. The curve stays below the wet felsic solidus across the crust. Copy: "Typical continental geotherm: temperature rises by about 25 degrees C per kilometer near the surface and curves more gently deeper in the crust, staying below melting under normal conditions." | `geothermC`, `GEOTHERM_COPY` | Ready |
| Fix 1 | Active solidus curves (P in GPa): wet felsic 615 + 185 exp(-P/0.22); dry felsic 950 + 60 P; wet intermediate 680 + 160 exp(-P/0.25); dry intermediate 1000 + 60 P; wet mafic 820 + 180 exp(-P/0.30); dry mafic 1100 + 110 P. Liquidus = solidus + 150 C, or + 120 C for mafic. PARTIAL MELT for T_solidus <= T < T_liquidus. MELT / MAGMA for T >= T_liquidus. Active solidus is a thick amber dashed curve labeled "Melting begins". Inactive solidus is a thin reference curve labeled "Dry solidus (no water)" or "Wet solidus (with water)". Copy: "Partial melting starts at the solidus line and becomes completely molten above the liquidus line. Adding water lowers the melting temperature by hundreds of degrees." Magma forms by partial melting in small zones; the mantle is solid rock, not a magma ocean. | `solidusC`, `liquidusC`, `meltState` | Ready |
| Fix 2 | Exhaustive non-overlapping partition over T in [20, 1300] C and depth in [0, 40] km, in this order: MELT / MAGMA; PARTIAL MELT; SURFACE / SHALLOW; DIAGENESIS; NOT TYPICAL ON EARTH (caption "Too cold for this depth in Earth's crust"); CONTACT (LOW P, HIGH T); LOW GRADE; MEDIUM GRADE; HIGH GRADE. | `lookupField` | Ready |

## Advisory 1 and classification

| # | Claim | Code | Status |
|---|---|---|---|
| A1 | Reported crystalSizeMm uses d(t_c) = d_ref * (t_c / t_ref)^0.25, with 0 mm for quench. Only N_render is clamped to 600. | `crystalSizeMm`, `renderCrystalCount` | Ready |
| Q10 | Felsic: Granite, Granite Porphyry, Rhyolite, Obsidian, Pumice. Intermediate: Diorite, Diorite Porphyry, Andesite, Obsidian (rare glass), Pumice. Mafic: Gabbro, Gabbro Porphyry, Basalt, Basaltic Glass, Scoria. | `classifyIgneous` | Ready |
| Q11 | Pegmatite, if mentioned, forms from water-rich late fluids, not just slow cooling. | `PEGMATITE_NOTE` | Ready |
| Q16 | Felsic more than about 63% SiO2. Intermediate about 52 to 63% SiO2. Mafic about 45 to 52% SiO2. | `SIO2` | Ready |
| Crystal ranges | Quench 0 mm glass. Volcanic 0.05 to 0.5 mm aphanitic. Shallow intrusive 0.5 to 2 mm. Deep intrusive 1 to 10 mm, typical 2 to 5 mm, phaneritic. | `SIZE_RANGES_MM` | Ready |

## Sedimentary, Indiana, metamorphic, History Web

| # | Claim | Code | Status |
|---|---|---|---|
| Sed | Quartz sand 0.0625 to 2 mm, porosity about 40% to about 25%, becomes Sandstone. Clay and silt less than 0.0625 mm, porosity 60 to 80% then below 20%, fissile, becomes Shale. Calcite mud, shells, and skeletal fragments become Limestone, which reacts with dilute acid. Cement is Observatory Cyan #56B4E9 labeled "cement". | `SEDIMENTS`, lithification column | Ready |
| Q12 Q13 | Indiana Field Card uses the approved wording for Salem and St. Louis limestones, Mitchell Plateau karst, and Dubois County / Patoka River valley Pennsylvanian shale and sandstone of the Raccoon Creek Group above the Mississippian-Pennsylvanian unconformity. Salem Limestone is about 330 to 340 million years old, Middle Mississippian, a fossil-fragment grainstone rich in crinoids, bryozoans, and foraminifers from a warm, shallow tropical sea. | `INDIANA_FIELD_CARD`, `SALEM_AGE`, `SALEM_NOTE` | Ready |
| Meta | Shale to Slate (slaty cleavage) to Schist (visible mica, wavy foliation), with Phyllite as the transitional silky-sheen stage, to Gneiss (light and dark bands). Contact metamorphism of shale, phyllite, schist, and gneiss makes Hornfels. Limestone becomes Marble, non-foliated recrystallized calcite across grades. Sandstone becomes Quartzite. Granite becomes Granitic Gneiss at high grade. Basalt and gabbro become greenschist, then amphibolite. Intermediate parents become greenschist, amphibolite, then intermediate gneiss. | `metamorphoseRock` | Ready |
| Meta marker | Metamorphose does not run in SURFACE / SHALLOW, DIAGENESIS, NOT TYPICAL ON EARTH, or MELT / MAGMA, and the P-T marker stays put. | `runProcess` | Ready |
| Migmatite | Partial melt stores prevRockId and prevNode. Marble, limestone, and quartzite stay themselves. Cooling back below the solidus restores the parent rock and node and clears the note. Uplift also restores a migmatite that left the partial-melt field. | `applyMeltIfNeeded` | Ready |
| Q7 | Melting marble: pure calcite thermally decomposes or needs water or silicate fluxing rather than melting cleanly like granite. | `MARBLE_MELT_NOTE` | Ready |
| Web | History Web nodes: Magma, Igneous, Sediment, Sedimentary, Metamorphic. Edges record (fromNode, process, toNode). Re-metamorphism, uplift or weathering of any rock to sediment, and melting of any rock to magma all work. Classic circle overlay is toggleable. | `runProcess`, `CLASSIC_CIRCLE` | Ready |

## Color and classroom encoding

Igneous #E6B84C with a triangle icon. Sedimentary #56B4E9 with a stacked-layers icon. Metamorphic #CC79A7 with a wavy foliation icon. Magma #E69F00 with a flame outline and the label MAGMA. Challenge feedback uses a cyan check versus an amber ! triangle.
