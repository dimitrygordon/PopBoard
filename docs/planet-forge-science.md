# Planet Forge (Design Your Own Planet): science reference

For fact-checking (Tesla). Fact-check of `/workspace/popboard-planet-forge-spec.md` (Section 16, the Section 5.4 markers, Section 6 classifier, Sections 8, 11, 15.3 and 15.6), dated 2026-12-11. Nothing in the spec file was edited. Turing: the numbers in the "Locked" columns are the ones to code. Everything marked "teaching convention" is a design choice, not a measured value, and the page should say "most like", never "is".

Re-run checks: `/workspace/planet-forge-science-work/verify.py` (constants, markers, altitudes, g values, stars), `classifier.py` (the locked classifier plus 50 test worlds) and `grid.py` (gap and overlap scan over the whole slider range). Plain Python, no libraries.

Labels used below: **established** (measured or textbook), **convention** (agreed definition or teaching choice), **hypothesis** (plausible, not shown), **speculation**, **unknown**.

## 0. Verdict on the 18 items in spec Section 16

| # | Item | Verdict |
|---|---|---|
| 1 | G = 6.67 x 10^-11 | correct as a rounding. Sim uses 6.6743 x 10^-11 |
| 2 | Earth M and R | imprecise. Lesson R (6.38e6 m) is the equatorial radius rounded, M is fine. Lock M 5.9722e24, R 6.371e6 |
| 3 | Density markers (5.4) | imprecise. 7 of 9 correct. White dwarf and neutron star markers need ranges |
| 4 | Black hole test | wrong in one place. Use R, not R + h. r_s for Earth is 8.87 mm, not "about 1 cm" |
| 5 | Neutron star | imprecise. Lower mass bound too high. Locked 1.1 to 2.5 Suns, 9 to 20 km |
| 6 | White dwarf | imprecise. Radius band must scale with mass. Locked 0.15 to 1.44 Suns |
| 7 | Hydrogen-burning limit 0.08 | correct (0.075 to 0.08). Locked 0.08 for consistency with Build a Star |
| 8 | Brown dwarf 13 Jupiters to 0.08 Suns | correct. Needs a radius test (0.6 to 3 Jupiter radii) |
| 9 | "Too dense to be real" | wrong as written. It has no number, and for star-mass objects it can never fire |
| 10 | "Fluff" lower density | imprecise. 0.01 is loose. Locked 0.02 g/cm^3 |
| 11 | Gas, ice, rocky, iron, small-body cuts | wrong. Uranus and Neptune come out "gas giant"; any giant heavier than about 1.6 Jupiters (at Jupiter's width) falls out of the gas giant row; iron-rich cut ignores compression |
| 12 | "Most like" wording and overlaps | correct. Keep it, add a "close call" note |
| 13 | Drop time and jump model | correct, with one caveat (jump is a simple model) |
| 14 | 2% success band | correct |
| 15 | Altitude presets | imprecise. Airplane and ISS fine. Geostationary is 35,786 km, not 35,785 |
| 16 | The g = 54 m/s^2 question | wrong in one claim. Going "inside" Earth does not help (peak inside is about 10.7) |
| 17 | OBAFGKM tints and sizes | imprecise. A, F, G and M tints are shifted or invented. Locked set below |
| 18 | Habitable zone by star class | correct to keep "for fun". If made physical, use the Kopparapu table in Section 9 |

## 1. Constants (locked)

| Symbol | Value | Source / note |
|---|---|---|
| G | 6.6743e-11 m^3 kg^-1 s^-2 | CODATA 2022, 6.67430(15)e-11, same value as CODATA 2018. https://physics.nist.gov/cgi-bin/cuu/Value?bg |
| G (student paper value) | 6.67e-11 | differs from CODATA by -0.064%. Never changes a 2% check |
| c | 299792458 m/s (exact) | the spec's 2.998e8 is fine on paper, the sim should use the exact value |
| M_earth | 5.9722e24 kg | GM_E (IAU nominal 3.986004e14) divided by G gives 5.97217e24. https://arxiv.org/abs/1510.07674 and https://nssdc.gsfc.nasa.gov/planetary/factsheet/earthfact.html |
| R_earth | 6.371e6 m (volumetric mean) | NASA Earth fact sheet, 6371.000 km. Same as Gravity Force (`gf-sim.js`) and Relativity (`relativity-physics.js`) |
| g_earth in the sim | G M_E / R_E^2 = 9.820 m/s^2 | NASA lists mean surface gravity 9.820. This makes Earth read exactly "1.00 x Earth" |
| g standard | 9.80665 m/s^2 (exact) | Show only as a reference line. Real surface g runs 9.78 (equator) to 9.83 (poles) |
| rho_earth | 5.513 g/cm^3 | computed 5.5134. NASA 5513 to 5514 kg/m^3 |
| M_sun | 1.98841e30 kg | GM_sun (1.3271244e20) divided by G. Build a Star uses this. Black Hole Explorer uses 1.98847e30 (0.003% apart, harmless) |
| R_sun | 6.957e8 m | IAU 2015 B3 |
| M_jup | 1.89813e27 kg (317.83 Earths) | IAU nominal GM_J / G |
| R_jup | 7.1492e7 m (equatorial) | IAU nominal. NASA volumetric mean is 6.9911e7 m. Say which one you use. The classifier below uses 7.1492e7 |
| Light-time, AU | 1.495978707e11 m | exact |

**Two Earth sets.** The Physics 101 lesson uses 6.67e-11, 5.97e24 and 6.38e6. That gives g = 9.783. The sim gives 9.820. The gap is 0.38%, almost all from 6.38e6 versus 6.371e6. Both are inside the 2% check, so the students' hand answers still pass. Tell students once: "Earth's radius depends on where you measure, 6.378e6 m at the equator, 6.371e6 m on average." The exoplanet module uses the equatorial 6.3781e6 m as its Earth unit (IAU convention). The 0.11% difference changes no label, but the two modules would print 5.50 and 5.51 g/cm^3 for Earth. Pick one on purpose, and this doc picks the mean radius.

The book example in the lesson photo (9.8 x (6.38e6)^2 / 6.67e-11) gives 5.98e24 kg, correct for those inputs.

Spec example `g = (6.67e-11)(1.19e25)/(7.02e6)^2`: 7.94e14 / 4.93e13 = **16.1 m/s^2**, 1.64 times Earth (that world is 1.99 Earth masses and 1.10 Earth radii).

## 2. Equations and live outputs (all correct)

| Quantity | Equation | Note |
|---|---|---|
| Surface gravity | g = G M / R^2 | Newtonian. See the validity rule below |
| At altitude | g = G M / (R + h)^2 | label "g at altitude h" |
| Bulk density | rho = M / ((4/3) pi R^3) | 1 g/cm^3 = 1000 kg/m^3 |
| Schwarzschild radius | r_s = 2 G M / c^2 | Earth: 2(6.6743e-11)(5.9722e24)/(2.9979e8)^2 = 0.00887 m, radius 0.89 cm, about 1.8 cm across ("marble-sized" is right). Sun 2.95 km. 1.4 Suns 4.13 km |
| Earth shortcut | g/g_E = (M/M_E) / (R/R_E)^2 | correct |
| Altitude doubling | halving R multiplies g by 4: 9.820 to 39.28 m/s^2 | matches the lesson answer to Q10 |

**Rule A (wrong in the spec): the black hole test uses R only.** The spec says "R + h <= r_s". The object is a black hole if its own surface radius is inside r_s, wherever the viewer sits. Example: 4 Suns squeezed to R = 0.5 r_s, viewer at h = r_s above it. The spec tests R + h = 1.5 r_s, fails, and calls it a "Main-sequence star". Use R only. A viewer at R + h below r_s is already covered, because that needs R < r_s.

**Rule B (new): Newtonian g stops being accurate for compact objects.** A hovering observer's acceleration is (G M / r^2) / sqrt(1 - r_s / r). The error is 2% when r_s/R = 0.04, 5.4% at 0.1, 24% for a 1.4 Sun, 12 km neutron star (r_s/R = 0.345, factor 1.235). Locked behavior:
- If r_s / R is under 0.04: print g normally.
- If 0.04 or more and R is above r_s: print g with the tag "Newtonian estimate, the real value is higher" (established, general relativity). Gravity Force already says neutron-star results are Newton only.
- At or inside the horizon (R <= r_s): do not print a surface g. Print "No surface to stand on. A hovering observer would need infinite push at the horizon." Using Newton here is meaningless: Newton gives 1.5e12 m/s^2 for a 10 Sun hole at 1.0001 r_s, relativity gives 100 times that.

## 3. Density markers (Section 5.4 locked)

Log bar from 10^-1 to 10^15 g/cm^3 (the neutron star marker is near the top, so draw to 10^15).

| Marker | Spec | Verdict | Locked value | Source |
|---|---|---|---|---|
| Water | 1.0 | correct | 1.0 (0.99997 at 4 C) | standard |
| Saturn | 0.687 | correct | 0.687 (mean radius 58,232 km). Using the 60,268 km 1-bar equatorial radius gives 0.600 | NASA Saturn fact sheet |
| Rock (silicate) | about 3 | correct, loosely | "about 3" (crustal rock 2.7 to 3.3; Moon 3.34) | NASA |
| Moon | 3.34 | correct | 3.344 | NASA Moon fact sheet |
| Earth | 5.51 | correct | 5.513 | NASA Earth fact sheet |
| Mercury | 5.43 | correct | 5.429 | NASA Mercury fact sheet |
| Iron | about 7.9 | correct | 7.874 at room temperature | standard tables |
| White dwarf | about 10^6 | imprecise | "about 10^6, typical range 10^5 to 10^7". Our computed cold values: 0.6 Suns 4e5, Sirius B (1.02 Suns) 2.4e6, 1.3 Suns 2.6e7 | computed from the Section 5 cold radius relation (Nauenberg form) |
| Neutron star | about 10^14 | imprecise | "a few times 10^14" (computed 2.4e14 to 6.6e14 for 1.4 Suns at 14 to 10 km; 5.2e14 for J0740 at 12.4 km). Nuclear saturation density is 2.7e14 | computed; NICER radii below |

D17 teaspoon claims (a teaspoon is about 5 cm^3):
- White dwarf "several tons": 5 cm^3 at 4e5 to 2.4e6 g/cm^3 is 2 to 12 metric tons. **Correct.**
- Neutron star "about as much as a mountain": 5 cm^3 at 2.4e14 to 6.6e14 g/cm^3 is 1.2 to 3.3 billion metric tons. **Imprecise.** I did not find a reliable mass for "a mountain", so avoid the comparison. Student wording: "A teaspoon of neutron star would weigh billions of tons."

## 4. Object classifier (Section 6, locked)

First match wins. Thresholds below are the ones to code. The three kinds of numbers are marked: **E** measured or derived, **C** convention or teaching choice.

Helper values (all on the same constants as Section 1):
- `rho` in g/cm^3, `Ms = M / M_sun`, `Me = M / M_earth`, `Rj = R / R_jup`, `Rs = R / R_sun`.
- Main-sequence radius from Build a Star: `R_ms(Ms)` = 0.35^0.8 (Ms/0.35)^1.125 for Ms < 0.35; Ms^0.8 for 0.35 to 1; Ms^1.06 for 1 to 2; 1.41 Ms^0.56 above 2 (in Sun radii).
- Cold white dwarf radius: `R_wd(Ms)` = 0.0112 sqrt( (Ms/1.44)^(-2/3) - (Ms/1.44)^(2/3) ) in Sun radii (Nauenberg form). Gives 0.0208 at 0.2 Suns, 0.0124 at 0.6, 0.0078 at 1.0, 0.0041 at 1.3, 0.0022 at 1.4. Sirius B observed: 0.0084 at 1.02 (inside the band below).
- Compression factor `s(Me) = max(1, Me)^0.19` (Earth-like rocky radius goes as M^0.27, so density as M^0.19; Zeng et al. 2016, Chen and Kipping 2017 find 0.16 +/- 0.03). `rho_c = rho / s`.
- Iron ceiling `rho_fe(Me) = max(8.0, 11.84 min(Me, 100)^0.19)` g/cm^3 (a pure-iron planet is about 0.775 of an Earth-like radius at the same mass).

| Order | Label | Rule (locked) | Student reason | Type |
|---|---|---|---|---|
| 1 | Black hole | R <= r_s (R only, never R + h) | "Your object is smaller than its Schwarzschild radius, the size where even light cannot escape. It got there by being squeezed, not by getting heavier." | E |
| 2 | Neutron star | 1.1 <= Ms <= 2.5 and 9 km <= R <= 20 km | "More than the Sun's mass squeezed into a ball about as wide as a city." | E / C |
| 3 | White dwarf | 0.15 <= Ms < 1.44 and 0.6 R_wd(Ms) <= Rs <= 2.5 R_wd(Ms) | "A star's worth of mass packed into a ball about the size of Earth." | E / C |
| 4 | Star | Ms >= 0.08 and Rs >= 0.5 R_ms(Ms). If Rs > 3 R_ms, add the note "puffed up, like a giant star" | "Massive enough to fuse hydrogen in its core." | E |
| 5 | Brown dwarf | 13 M_jup <= M < 0.08 Suns and 0.6 <= Rj <= 3 | "Too light to be a star, too heavy to be a planet. It stays about as wide as Jupiter, however heavy it gets." | C (13) / E |
| 6a | Unstable (would collapse) | star-mass object squeezed into a collapse regime (see cases below) | see the collapse reasons under the table | E |
| 6b | Too compressed (would expand) | sub-stellar object (or low-mass stellar core below R_wd) squeezed past its equilibrium size but still outside r_s | see the rebound reasons under the table | E |
| 7 | Fluff | rho < 0.02 g/cm^3 (below 50 Earths), or a heavy giant or brown dwarf wider than the allowed band | "This is more like a cloud than a world." | C |
| 8 | Gas giant | Me >= 50 and 0.6 <= Rj <= 2.2 | "Mostly hydrogen and helium, like Jupiter or Saturn." | C |
| 9a | Ice giant | 10 <= Me < 50 and rho_c < 3.0 | "A thick shell of water, ammonia and methane ices around a rocky core, with a hydrogen and helium sky. Uranus and Neptune are examples." | E / C |
| 9b | Mini-Neptune or water world | 2 <= Me < 10 and rho_c < 3.0 | "Smaller than Neptune, but with a deep layer of water or gas, so it is puffier than rock." | E / C |
| 9c | Icy world | Me < 2, R >= 0.15 R_earth and 1.0 <= rho_c < 3.0 | "Rock mixed with lots of ice, like Pluto or Ganymede." | E |
| 9d | Very loose ice ball | Me < 2, R >= 0.15 R_earth and rho_c < 1.0 | "So loose it is more like a giant comet than a world." | C |
| 10 | Iron-rich planet | rho_c > 7.0 (and not above the iron ceiling) | "Denser than Earth for its size, so it must be mostly iron, like a giant Mercury." | E |
| 11 | Rocky planet | 3.0 <= rho_c <= 7.0 | "Rock and metal, like Earth or Mars." | E |
| 12 | Asteroid, comet or dwarf planet | R < 0.15 R_earth (955 km) and not too dense or fluff | "Small and solid, like Ceres or a large asteroid." | E / C |

The order of evaluation in code (this differs from the table's numbering, which keeps the spec's row order for readability):
1. Black hole test.
2. If Ms >= 0.08: neutron star, white dwarf, star, then 6a ("Unstable (would collapse)") or 6b ("Too compressed (would expand)") per the sub-cases below.
3. Else if M >= 13 M_jup: brown dwarf if 0.6 <= Rj <= 3, else 6b ("Too compressed (would expand)") if Rj < 0.6, else "fluff" (Rj > 3).
4. Else if Me >= 50: gas giant if 0.6 <= Rj <= 2.2, else 6b ("Too compressed (would expand)") if Rj < 0.6, else "fluff" (Rj > 2.2).
5. Else (below 50 Earths): 6b ("Too compressed (would expand)") if rho > rho_fe(Me); "fluff" if rho < 0.02; asteroid if R < 0.15 R_earth; then 9a, 9b, 9c, 9d, iron-rich if rho_c > 7, else rocky.

Split of Row 6 into two physical labels (pick the matching reason by case):

**6a. Unstable (would collapse)** (gravity wins):
- Ms > 2.5 (below 0.5 R_ms, outside r_s): "More mass than a white dwarf or neutron star can hold up. Gravity wins, and it would collapse into a black hole." (established above ~2.9 Suns; 2.5 Suns is the teaching cap)
- 1.1 <= Ms <= 2.5 and r_s < R < 9 km: "Squeezed tighter than a stable neutron star. Gravity wins, and it would collapse into a black hole." (established)
- 1.44 <= Ms <= 2.5 and 20 km < R < 0.5 R_ms: "Too heavy to stop as a white dwarf. Gravity wins, and it would collapse into a neutron star." (established, Chandrasekhar limit near 1.44 Suns)
- 0.08 <= Ms < 1.44 and 2.5 R_wd(Ms) < R < 0.5 R_ms: "Squeezed smaller than a normal star, but not yet packed like a white dwarf. Gravity would pull it inward until it either heats back up or shrinks to a white dwarf." (established)

**6b. Too compressed (would expand)** (internal atomic or electron pressure beats gravity, still outside r_s):
- 0.08 <= Ms < 1.44 and R < 0.6 R_wd(Ms) (excluding NS band 1.1 to 1.44 at 9 to 20 km, and excluding R < 9 km for Ms >= 1.1): "Squeezed tighter than a white dwarf of this mass, without enough mass to crush it further. Internal pressure would push it back out." (established)
- 50 Earths <= M < 0.08 Suns and Rj < 0.6: "Squeezed smaller than a giant planet or brown dwarf can stay. Its mass is too small to collapse further, so internal pressure would push it back out toward Jupiter's size." (established)
- M < 50 Earths and rho > rho_fe(Me): "Squeezed denser than pure iron, with nowhere near enough mass to collapse into a neutron star or black hole. If you let go, pressure inside would push it back out." (established)

### 4.1 Why each spec row changed (evidence)

- **Row 1 (black hole).** R <= r_s is correct (established). Remove "+ h" (Rule A). A static ball squeezed to between r_s and 9/8 r_s (the Buchdahl limit, general relativity) cannot hold up either. The neutron-star band's lower edge (9 km) sits above that limit for every mass up to 2.5 Suns (9/8 of r_s is 8.3 km at 2.5 Suns), so no extra row is needed.
- **Row 2 (neutron star).** Mass: the lightest precisely measured neutron star is 1.174 +/- 0.004 Suns (Martinez et al. 2015, https://arxiv.org/abs/1509.08805), so the spec's lower bound of 1.4 wrongly sends real 1.1 to 1.4 Sun neutron stars to "star". Locked 1.1 as a round number just below. Upper end: the heaviest neutron stars are 2.08 +/- 0.07 (J0740+6620, radio timing) and 2.35 +/- 0.11 (J0952-0607, Romani et al. 2026, https://iopscience.iop.org/article/10.3847/1538-4357/ae28c5/meta). The maximum mass of a non-rotating neutron star (TOV limit) is not known exactly: Rezzolla et al. found 2.01 to 2.16, a 2024 fit gives 2.25 +0.08 -0.07, and the general theory cap is about 2.9. Keep the spec's 2.5 as a teaching cap, and call it unknown. Radius: NICER gives 12.39 +1.30 -0.98 km for the 2.07 Sun pulsar (Riley et al. 2021, https://arxiv.org/abs/2105.06980) and a 1.4 Sun star about 12.45 +/- 0.65 km. The band 9 to 20 km is wider than the measurements on purpose and still contains D17's 10 to 20 km.
- **Row 3 (white dwarf).** The Chandrasekhar limit is about 1.44 Suns, "about 1.4" in the deck is fine. The spec's fixed radius band (0.005 to 0.03 Sun radii) misses heavy white dwarfs: a 1.3 Sun white dwarf is 0.0041 Sun radii, so the spec calls it a "Main-sequence star". It also misses extremely low mass helium white dwarfs below 0.2 Suns (spec lower bound), which exist. A mass-scaled band fixes both.
- **Row 4 (star).** The spec says "R in a star-like range" without numbers, and no check below it can ever fire for a star-mass object. In the spec, 1 Sun squeezed to 5 km, or 3 Suns at 15 km, comes out "Main-sequence star". Locked: a star must be at least half the Build a Star main-sequence radius.
- **Rows 5 and 7 (brown dwarf).** The deuterium cut at 13 Jupiter masses is a convention, not a sharp physical edge: the burning mass runs 11.0 to 16.3 Jupiter masses depending on composition (Spiegel, Burrows and Milsom 2011, https://iopscience.iop.org/article/10.1088/0004-637X/727/1/57). The hydrogen-burning minimum is 0.075 Suns (78.5 Jupiter masses) for solar composition (Chabrier et al. 2023, https://www.aanda.org/articles/aa/full_html/2023/03/aa43832-22/aa43832-22.html), and the Build a Star module uses 0.08 (83.8 Jupiter masses). Locked 0.08 so the two modules agree, and the page can say "about 0.075 to 0.08 Suns". Without a radius test the spec calls a 50 Jupiter-mass object a brown dwarf whether it is 1 m or 14 Sun radii wide. Brown dwarf and giant radii are nearly flat with mass (the radius-mass slope is -0.04 for Jovian worlds, Chen and Kipping 2017, https://arxiv.org/abs/1603.08614), so a width band is physically right.
- **Row 6 (too dense).** The spec gives no density. See the table above and the three reasons.
- **Row 7 (fluff).** The lowest density measured for any planet is about 0.038 g/cm^3 (Kepler-51 d, 0.038 +/- 0.009; TOI-791 b is the same; WASP-193 b is 0.059). The spec's 0.01 is 4 times below that: loose, not wrong. Locked 0.02, about half the lowest known, and the label stays "convention". The spec also limits the fluff test to "planet mass". Keep that. A star-mass ball at 0.001 g/cm^3 is a real red giant.
- **Row 8 (gas giant).** Wrong as written. "Density under 2 and above 10 Earths" fails for any giant that is heavy. A 3 Jupiter-mass planet that is 1.1 Jupiter radii wide is 2.8 g/cm^3 dense, which falls in the 2.5 to 3 gap and matches no row; a 10 Jupiter-mass planet of Jupiter's width is 12.4 g/cm^3 and lands in "too dense" or "iron-rich" depending on how row 6 is read. Real planets like these exist, with radii near 1 Jupiter radius regardless of mass. Giants are classified by mass and width, not density. Locked: 50 Earth masses (about 0.16 Jupiters) as the convention for "Saturn-like and up" (Chen and Kipping's data-driven Neptunian to Jovian transition is 0.41 +/- 0.07 Jupiters, 130 Earths, but every textbook calls Saturn at 95 Earths a gas giant), and a width band of 0.6 to 2.2 Jupiter radii (teaching limits; the widest planets known are about 2 Jupiter radii, which I did not re-check).
- **Row 9 (ice giant).** Uranus (14.5 Earths, 1.27 g/cm^3) and Neptune (17.1 Earths, 1.64 g/cm^3) both satisfy "under 2 and above 10 Earths", so row 8 steals them. Rows 8 and 9 also overlap for 1 to 2 g/cm^3, and 2.5 to 3 g/cm^3 matches nothing. The spec reason text says "ice, rock and gas", wrong for Pluto or Ganymede, which have no gas layer. Locked: split by mass (10 and 50 Earths; the 2 Earths edge is the data-driven solid to Neptunian break, 2.0 +/- 0.7 Earths, Chen and Kipping 2017).
- **Rows 10 and 11 (iron-rich, rocky).** Constant density cuts (3 to 7, above 7) ignore compression. An Earth-like planet of 10 Earth masses has radius 10^0.27 = 1.86 Earth radii and density 5.51 x 10^0.19 = 8.5 g/cm^3, so the spec calls an ordinary rocky super-Earth "iron-rich". Locked: compare the compression-corrected density (rho_c). For Earth itself rho_c is 5.51. The "R above 1 Earth radius" test is dropped, since density now carries it. A super-Mercury (K2-229 b, values recalled from Santerne et al. 2018, not re-fetched) at about 2.6 Earths and 1.16 Earth radii is 8.9 g/cm^3, rho_c about 7.4, and comes out iron-rich. Mercury (5.43) comes out rocky. Note for Socrates: Mercury is the most iron-rich planet in our system, but a cut of 7 is for very iron-heavy worlds, so Mercury reads Rocky. If Dimitry wants Mercury to read iron-rich, that needs its own rule and I have not tested one.
- **Row 12 (small body).** The 0.15 Earth radius cut (955 km) is fine (Ceres 0.074, Vesta 0.041; Pluto 0.186 is above it and comes out "icy world", which is right). In the spec, row 11 (rocky, "planet-sized") has no size bound, so a Vesta-like rock (3.4 g/cm^3) matches row 11 first and row 12 is never reached. The small-body test now runs before the density tests.
- **Overlap and gaps, measured.** Scanning the full slider range (M 10^10 to 10^32 kg, R 1 m to 10^10 m, 22,321 grid points), the spec as written (reading "too dense" as above 12 g/cm^3 so it can run at all) leaves 4.8% of points matching no row, 10% matching two or more rows, 1,096 points where a "star" is denser than 1000 g/cm^3 and 549 where a "brown dwarf" has an absurd width. The locked classifier ends every branch with a label, so it has no gaps by construction, and has no overlaps because it is first-match with disjoint bands at each step.

### 4.2 Test worlds (spec as written versus locked)

The 50 worlds in Section 12 check the logic. Inputs for Earth, Moon, Saturn and Mercury are from the NASA fact sheets I opened this pass. Other inputs are rounded published values from memory (mostly NASA or discovery papers, not re-fetched), so treat that table as a logic test, not locked data. I tuned the thresholds on these worlds, so 50 of 50 is not an independent test. The spec as written gets 35 of 50 under the most generous reading of its blanks.


## 5. Feel indicators and success band (Items 13 and 14)

| Item | Verdict | Locked |
|---|---|---|
| Drop time from 2 m, t = sqrt(2h/g) | correct | Earth 0.638 s, Moon (1.62) 1.571 s, Mars (3.73) 1.036 s, Jupiter (24.8) 0.402 s, g = 54: 0.272 s |
| Jump height, same takeoff speed, 0.5 m on Earth | correct as a simple model | takeoff speed sqrt(2 x 9.820 x 0.5) = 3.13 m/s, jump = 0.5 x 9.820 / g. Moon 3.03 m, Mars 1.32 m, Jupiter 0.20 m, g = 54: 0.09 m |
| Success band 2% | correct | for target 54, accept 52.92 to 55.08. Compare the student's hand g with the sim g computed from the student's own typed M and R. Constant rounding (6.67 versus 6.6743) moves g only 0.06%, so 2% is safe |

Jump caveat (hypothesis, not tested): real jumps are not set by takeoff speed alone. Pushing off is easier in low gravity, and Moon suits are heavy, so label it "if you jump as hard as you do on Earth". Human tolerance thresholds are not in the spec and none are locked. I will verify a set if Socrates adds "can you stand here?" tags.

## 6. Altitude presets (Item 15) and the g = 54 question (Item 16)

Computed with the Section 1 Earth, r = R + h, surface g = 9.820.

| Preset | Spec | Verdict | Locked h | g (m/s^2) | Percent of surface |
|---|---|---|---|---|---|
| Airplane | about 10 to 12 km | correct | 11 km (about 36,000 ft) | 9.787 | 99.66% |
| ISS | about 400 km | correct | 400 km | 8.694 | 88.5% |
| Geostationary | 35,785 km | imprecise | 35,786 km above the equator | 0.2243 | 2.28% |

Geostationary check: r = (GM T^2 / 4 pi^2)^(1/3) with T = 86,164.09 s gives 42,164.2 km from Earth's center, 35,786.0 km above the equatorial radius 6,378.137 km. Using the mean radius the sim's r is 42,157 km, 0.017% low, which changes nothing visible. Student wording: "Gravity at the space station is still about 89% of what you feel on the ground. Astronauts float because they are falling around Earth, not because gravity is gone."

**g = 54 m/s^2 (wrong claim in spec Section 8).** The spec says students find it needs "a location inside or a different world". Inside does not work.
- At or above Earth's surface g is at most 9.83 (poles), so 54 needs h = -3,654 km, below ground.
- Inside Earth, g peaks at 10.68 m/s^2 at the core-mantle boundary (3,480 km down) in the standard PREM model, then falls to zero at the center. Nowhere reaches 54 (established).
- Earth's mass would give 54 only at 2,717 km from its center if all the mass were squeezed inside that, a density of 71 g/cm^3. Impossible (iron is 7.9).
- Worlds that work: about 2.1 Jupiter masses at 1 Jupiter radius (established physics, plausible real planet type); about 41 Earth masses of Earth-like rock at 2.72 Earth radii (R = M^0.27, density 11.1 g/cm^3), which is a plausible hypothesis only, no such rocky planet is known; and 5.5 Earth masses at 1 Earth radius, which needs 30 g/cm^3 and the classifier calls "too dense".
Student wording: "No place on or in Earth pulls that hard. The strongest pull inside Earth is about 10.7. To get 54 you need a different world, like a planet about twice Jupiter's mass."
Also: "g = 9.8 with a non-Earth M and R" works, for example 2 Earth masses at 1.414 Earth radii (density 3.9, rocky). 1.62 is the Moon (established).

Slider problem (spec Section 5.1): the radius slider starts at 1 m, but Earth's mass becomes a black hole at 8.87 mm. The D17 and Section 11 challenge "shrink Earth until it becomes a black hole" cannot be reached. Lower the radius minimum to 1e-3 m, or add a "shrink to black hole" button.

D17 lens (spec Section 12) is wrong: "Start with Earth's mass. Shrink the radius until it becomes a white dwarf, then a black hole." Earth's mass is 1/333,000 of a Sun. Squeezed, it passes through "too dense to be real" straight to a black hole. White dwarfs and neutron stars need star mass. Use instead: "Start with 1.3 Suns. At Earth's size it is a white dwarf (R about 2,900 km). At about 12 km it is a neutron star. Below 3.84 km it is a black hole." (all three match the locked classifier).

Spec Section 11 misconceptions: all correct. Saturn is 1.14 times Earth's surface g at the 1-bar level (11.2), Uranus 0.92 (9.0).

## 7. OBAFGKM star tints and relative size (Item 17, for Leo)

Colors come from the blackbody-and-spectra sRGB table of Mitchell Charity (D65 white point, "not magic values", http://www.vendian.org/mncharity/dir3/starcolor/). Sizes and temperatures are from Mamajek's mean dwarf table (https://www.pas.rochester.edu/~emamajek/EEM_dwarf_UBVIJHK_colors_Teff.txt), and I checked radius against luminosity and temperature with L = 4 pi R^2 sigma T^4 (all rows agree within 3%).

| Class | Spec tint | Verdict | Locked tint | Source value | Main-sequence radius (Suns) | Mass (Suns) | Lifetime |
|---|---|---|---|---|---|---|---|
| O | #9BB0FF | correct | #9BB0FF | O class #9bb0ff | 7.5 (O9.5V) to 13.4 (O3V) | 18 to 59 | 4 million yr |
| B | #BBCCFF | defensible (it is B5V) | #AABFFF | B class #aabfff, B5V #bbccff | 3.4 (B5V) to 7.2 (B0V) | 4.7 to 17.7 | 15 to 120 million yr |
| A | #F8F7FF | wrong (that is the F tint) | #CAD7FF | A class #cad7ff | 1.8 (A5V) to 2.2 (A0V) | 1.9 to 2.2 | about 1 billion yr |
| F | #FFF4EA | wrong (that is the G tint) | #F8F7FF | F class #f8f7ff | 1.5 (F5V) to 1.7 (F0V) | 1.3 to 1.6 | about 4 billion yr |
| G | #FFF4D6 | imprecise (more yellow than any source) | #FFF4EA | G class #fff4ea, Sun G2V #fff5f2 | 1.0 to 1.1 | 1.0 to 1.06 | 10 billion yr (Sun) |
| K | #FFD2A1 | correct | #FFD2A1 | K class #ffd2a1 | 0.7 (K5V) to 0.8 (K0V) | 0.70 to 0.88 | about 24 billion yr (K5) |
| M | #FFB56B | defensible (a late M, 3000 K blackbody #ffb46b) | #FFCC6F class value, or keep #FFB56B for legibility | M class #ffcc6f, M5V #ffbd6f | 0.6 (M0V) down to 0.11 (M8V) | 0.57 to 0.085 | over 100 billion yr (M3) |

Use one source for one set, so the locked set is the single Charity class table. Leo may keep #FFB56B for M so M stays easy to tell from K, and label it a display tint.

Science notes for Leo and the page text:
- **Main sequence, O hottest and largest down to M coolest and smallest: correct (established).** Temperatures run about 41,000 K (O5V) to 3,000 K (M5V). Luminosity runs from 10^5.5 Suns (O5V) to about 0.003 (M5V).
- **Class is a temperature label, not a size.** Cooler giant and supergiant stars are far larger than the Sun (tens to hundreds of Sun radii; Arcturus about 25 and Betelgeuse several hundred are recalled values, not re-fetched). So "M is smallest" holds only for main-sequence M dwarfs. The host star picker should say "main-sequence star".
- **Apparent size depends on radius over distance, not class.** Angular size = 2R/d. The Sun at 1 AU is 0.53 degrees. An M5 dwarf (0.196 Suns) at 1 AU is 0.10 degrees, but at 0.09 AU (inside its habitable zone) it is 1.16 degrees, over twice as wide as our Sun looks. Keep the distance slider tied to this formula.
- **No star is green or true yellow.** The Sun's light is a mix of all colors and looks white from space (Charity gives #fff5f2). It looks yellow through our air. Student wording: "Hotter stars look blue-white. Cooler stars look orange-red. The Sun is really white."
- Build a Star uses an artistic gold for 5,772 K. Planet Forge's locked G is near-white, so label both "display tint" if Dimitry wants a gold Sun for continuity.
- Class boundaries match Build a Star: O 30,000 K and up, B 10,000, A 7,500, F 6,000, G 5,200, K 3,700, M below.
- Most stars are M dwarfs (established, about three in four nearby; figure not re-fetched), and O stars are rare.

## 8. For Leo (Sections 15.3 and 15.6)

**15.6 tints and size feel.** Use the Section 7 table. Fix the A and F tints (they were shifted one class). Size feel: use a log scale, since the main-sequence radius runs 0.11 to 13 Suns. Suggested relative diameters for the host star sprite: O 11, B 5, A 2, F 1.6, G 1, K 0.75, M 0.35. Say "main-sequence" in the picker.

**15.3 remnants and substellar objects.**

| Object | Spec depiction | Verdict | Fix and why |
|---|---|---|---|
| Brown dwarf | dim, deep red-brown dithered disk, faint glow | correct, with one label fix | It is a substellar object, not a stellar remnant. It never ran steady hydrogen fusion. It is a failed star that only cools. Size: about 1 Jupiter radius (0.6 to 3), so draw it Jupiter-sized, not star-sized, even at 70 Jupiter masses. Colors: deep red-orange to dull magenta-brown are fine (hypothesis for the exact color, since cool brown dwarfs glow mostly in the infrared). Wording: "A brown dwarf is bigger than a planet's mass but too small to shine like a star. It glows only from leftover heat." |
| White dwarf | compact, very bright blue-white core, tight halo | imprecise | Small and hard-edged, about Earth-sized (0.9 to 1.4 Earth radii for 0.6 to 1 Sun). Blue-white only when young and hot (above about 20,000 K). Old ones fade through white and yellow to red. It is bright per area but faint overall: a 0.6 Sun white dwarf at 25,000 K gives about 0.05 times the Sun's luminosity and 10,000 K about 0.001 (computed). Do not draw a glowing corona. A real white dwarf has no halo. A faint ring only appears in the first roughly 20,000 years, as a planetary nebula. If you add a glow, call it a "bloom" for visibility. Wording: "A star's core left behind, as small as Earth, slowly cooling." Not "very bright." |
| Neutron star | tiny intense core, narrow polar beams, stepped pulse | imprecise | Tiny: about 24 km across, so draw it as the smallest sprite. Surface is very hot, so blue-white is right. The beams come from the magnetic poles, which are tilted away from the spin axis, so they sweep like a lighthouse. The star does not brighten and dim. We see a pulse only when a beam sweeps past us, and many neutron stars do not point at Earth. So: two opposite narrow beams tilted off the spin axis, rotating in stepped frames, and a flash when one faces the viewer. Label "pulsar" for this look. Spin periods run from about 1.4 milliseconds up to several seconds (the 1.4 ms is the 716 Hz record, recalled, not re-fetched). Not the same as a jet: jets belong to accreting systems and black holes. |
| Black hole | pure-black shadow, thin photon ring, glowing accretion disk, optional narrow polar jets | mostly correct | The black disk you see is about 2.6 times the horizon radius (shadow radius 3 sqrt(3) GM/c^2 = 5.2 GM/c^2 = 2.6 r_s), because light bends around it (established, matches Black Hole Explorer). The photon ring sits at that edge. The disk's inner edge is at about 3 r_s (ISCO, 6 GM/c^2 for no spin). The disk is optional: an isolated black hole with no gas nearby is truly black. Jets are optional and are launched outside the horizon by the disk and magnetic fields, not pulled out of the hole. Orange and gold are artistic. Real disks around star-mass holes are mostly X-ray, and the famous M87 picture is radio colored orange. Seen at an angle, the far side of the disk bends up over and under the shadow, and the side moving toward you is brighter. Wording: "A black hole is not a vacuum cleaner. If the Sun became one, Earth would keep orbiting the same way." |
| Star (classifier result) | bright core, corona, star-colored limb | correct | Real disks are brightest in the center and dimmer and redder at the edge (limb darkening). Corona is only visible during an eclipse, so call the glow artistic. |

## 9. Habitable zone by star class (Item 18)

Keep the hot, temperate, frozen tag "for fun" in v1 (correct). If made physical, use the Kopparapu et al. 2013 model already in `exoplanets-science.md` section 9, valid for 2,600 to 7,200 K. Distance range runs from the moist-greenhouse inner edge to the maximum-greenhouse outer edge (conservative zone), computed from Mamajek's luminosities and temperatures. The Sun gives 0.993 to 1.705 AU, matching that doc.

| Class | Teff (K) | Luminosity (Suns) | Conservative zone (AU) |
|---|---|---|---|
| F0V | 7,220 | 7.2 | 2.55 to 4.15 |
| F5V | 6,550 | 3.6 | 1.84 to 3.06 |
| G2V | 5,770 | 1.0 | 1.00 to 1.73 |
| K0V | 5,270 | 0.46 | 0.69 to 1.21 |
| K5V | 4,440 | 0.17 | 0.44 to 0.80 |
| M0V | 3,850 | 0.069 | 0.28 to 0.53 |
| M3V | 3,430 | 0.016 | 0.14 to 0.26 |
| M5V | 3,060 | 0.0030 | 0.059 to 0.115 |

O, B and A stars are outside the model range, and their lifetimes (4 million, 15 to 120 million and about 1 billion years) are short for life to evolve (informed speculation). Show "no estimate" for them. A "zone" is not a promise of life (D20 already says Earth-like size is not Earth-like conditions).

## 10. Caveats and what I did not verify

- Thresholds marked C are teaching conventions: 13 Jupiter masses, 0.08 Suns, 50 Earths gas giant, 0.6 to 2.2 and 0.6 to 3 Jupiter-radius bands, 0.02 g/cm^3 fluff, 3 and 7 rho_c cuts, 9 to 20 km neutron star band. Measured evidence supports the ranges but not the exact edges.
- The neutron star maximum mass (about 2.2 to 2.9 Suns) is unknown. The tool says "about", never a sharp line.
- White dwarf radius is a cold-star formula, and real hot or helium white dwarfs run larger, which the 0.6 to 2.5 times band covers.
- The compression law rho proportional to M^0.19 is a fit for solid planets from roughly 0.1 to 100 Earth masses (Zeng 2016; Chen and Kipping 2017). Below Mars mass the correction is set to 1.
- Not re-fetched this pass, recalled: inputs for Mars, Venus, Jupiter, Uranus, Neptune, dwarf planets and exoplanet test worlds; Arcturus, Betelgeuse and the 716 Hz pulsar; widest known planet radius; the "three in four nearby stars are M dwarfs" figure; K2-229 b values. None of these are locked constants.
- Pure-iron radius 0.775 times Earth-like at the same mass comes from the Zeng and Sasselov grid as summarized in search results, not read from the paper.
- Real Earth values: surface g varies 9.78 to 9.83, so "9.8" is a rounded mean.

## 11. Sources (opened this pass unless noted)

- G, CODATA 2022: https://physics.nist.gov/cgi-bin/cuu/Value?bg
- IAU 2015 Resolution B3 nominal constants: https://arxiv.org/abs/1510.07674
- NASA Earth, Moon, Saturn, Mercury fact sheets: https://nssdc.gsfc.nasa.gov/planetary/factsheet/earthfact.html (also moonfact, saturnfact, mercuryfact)
- Mamajek dwarf star table: https://www.pas.rochester.edu/~emamajek/EEM_dwarf_UBVIJHK_colors_Teff.txt
- Star colors (Charity): http://www.vendian.org/mncharity/dir3/starcolor/ and /details.html
- Neutron star maximum mass: https://arxiv.org/abs/1711.00314 (Rezzolla et al.), https://journals.aps.org/prd/abstract/10.1103/PhysRevD.109.043052, https://iopscience.iop.org/article/10.3847/1538-4357/ae28c5/meta
- Neutron star radius: https://arxiv.org/abs/2105.06980 (Riley et al. 2021); lightest neutron star: https://arxiv.org/abs/1509.08805
- Deuterium limit: https://iopscience.iop.org/article/10.1088/0004-637X/727/1/57; hydrogen limit: https://www.aanda.org/articles/aa/full_html/2023/03/aa43832-22/aa43832-22.html
- Mass-radius classes: https://arxiv.org/abs/1603.08614 (Chen and Kipping); rocky threshold: https://arxiv.org/abs/1407.4457 (Rogers, rocky planets end near 1.5 to 1.6 Earth radii); rocky radius law: https://iopscience.iop.org/article/10.3847/0004-637X/819/2/127 (Zeng et al.)
- Lowest planet densities: https://iopscience.iop.org/article/10.3847/1538-3881/ae33c0/meta (Kepler-51 d)
- Earth gravity inside, PREM (Dziewonski and Anderson 1981), via https://commons.wikimedia.org/wiki/File:EarthGravityPREM.svg
- Habitable zone: Kopparapu et al. 2013, https://arxiv.org/abs/1301.6674 (via `exoplanets-science.md`)

## 12. Test worlds table (generated by `classifier.py`)

| Test world | Mass | Radius | Spec as written | Locked classifier |
|---|---|---|---|---|
| Sun | 1 Suns | 1 Sun radii | Main-sequence star | Star |
| Proxima Cen (0.122Msun,0.154Rsun) | 0.122 Suns | 0.154 Sun radii | Main-sequence star | Star |
| TRAPPIST-1 (0.09Msun,0.12Rsun) | 0.0898 Suns | 0.119 Sun radii | Main-sequence star | Star |
| Sirius A (2.06,1.71) | 2.06 Suns | 1.71 Sun radii | Main-sequence star | Star |
| O5V (43,11.45) | 43 Suns | 11.4 Sun radii | Main-sequence star | Star |
| Betelgeuse-ish giant 18Msun,764Rsun | 18 Suns | 764 Sun radii | Main-sequence star | Star (giant-like) |
| Arcturus 1.1Msun 25Rsun | 1.1 Suns | 25.4 Sun radii | Main-sequence star | Star (giant-like) |
| Sirius B (1.018,0.0084) | 1.02 Suns | 5,844 km | White dwarf | White dwarf |
| typical WD 0.6/0.0124 | 0.6 Suns | 8,627 km | White dwarf | White dwarf |
| Procyon B 0.6/0.0096 | 0.6 Suns | 6,679 km | White dwarf | White dwarf |
| massive WD 1.3/0.0041 | 1.3 Suns | 2,852 km | Main-sequence star | White dwarf |
| ELM WD 0.17/0.04 | 0.17 Suns | 0.04 Sun radii | Main-sequence star | White dwarf |
| PSR J0740 2.08/12.39km | 2.08 Suns | 12.4 km | Neutron star | Neutron star |
| NS 1.4/12km | 1.4 Suns | 12 km | Neutron star | Neutron star |
| light NS 1.17/12km | 1.17 Suns | 12 km | Main-sequence star | Neutron star |
| J0952 2.35/12km (just above 2.3) | 2.35 Suns | 12 km | Neutron star | Neutron star |
| Sgr A* 4.3e6 Msun | 4.3e+06 Suns | 18.3 Sun radii | Black hole | Black hole (horizon) |
| Earth squeezed | 1 Earths | 0.00878 m | Black hole | Black hole (horizon) |
| 10 Msun BH | 10 Suns | 29.5 km | Black hole | Black hole (horizon) |
| Gliese 229B 38MJ,0.9RJ (BD) | 0.0363 Suns | 0.0976 Sun radii | Brown dwarf | Brown dwarf |
| 60 MJ 0.85 RJ | 0.0573 Suns | 0.0873 Sun radii | Brown dwarf | Brown dwarf |
| Jupiter | 318 Earths | 0.1 Sun radii | Gas giant | Gas giant |
| Saturn | 95.2 Earths | 0.0837 Sun radii | Gas giant | Gas giant |
| 3 MJ hot Jupiter R=1.1RJ | 953 Earths | 0.113 Sun radii | NO MATCH | Gas giant |
| 10 MJ R=1RJ | 3.18e+03 Earths | 0.103 Sun radii | Too dense to be real | Gas giant |
| WASP-193b 0.139MJ 1.46RJ | 44.2 Earths | 0.15 Sun radii | Gas giant | Ice giant / icy world (ice giant) |
| HD 149026b 0.36MJ 0.65RJ | 114 Earths | 0.0668 Sun radii | Gas giant | Gas giant |
| Uranus | 14.5 Earths | 0.0365 Sun radii | Gas giant | Ice giant / icy world (ice giant) |
| Neptune | 17.1 Earths | 0.0354 Sun radii | Gas giant | Ice giant / icy world (ice giant) |
| GJ 1214b 8.2ME 2.74RE | 8.17 Earths | 0.0251 Sun radii | Ice giant / icy world | Ice giant / icy world (mini-Neptune or water world) |
| Kepler-51d 5.7ME 9.7RE (super-puff) | 5.7 Earths | 0.0888 Sun radii | NO MATCH | Ice giant / icy world (mini-Neptune or water world) |
| Earth | 1 Earths | 6,371 km | Rocky planet | Rocky planet |
| Venus | 0.815 Earths | 6,052 km | Rocky planet | Rocky planet |
| Mars | 0.107 Earths | 3,390 km | Rocky planet | Rocky planet |
| Mercury | 0.0553 Earths | 2,440 km | Rocky planet | Rocky planet |
| Moon | 0.0123 Earths | 1,737 km | Rocky planet | Rocky planet |
| Kepler-10b 3.3ME 1.47RE | 3.3 Earths | 9,365 km | Rocky planet | Rocky planet |
| 55 Cnc e 8ME 1.88RE | 8 Earths | 11,977 km | Rocky planet | Rocky planet |
| Kepler-20b-ish 9.7ME 1.87RE | 9.7 Earths | 11,914 km | Iron-rich super-Earth | Rocky planet |
| K2-229b super-Mercury 2.6ME 1.16RE | 2.6 Earths | 7,390 km | Iron-rich super-Earth | Iron-rich planet |
| Earth-comp 10ME R=M^0.27 (1.86RE) | 10 Earths | 11,863 km | Iron-rich super-Earth | Rocky planet |
| Earth-comp 5ME | 5 Earths | 9,839 km | Iron-rich super-Earth | Rocky planet |
| Ganymede | 0.0248 Earths | 2,634 km | Ice giant / icy world | Ice giant / icy world (icy world) |
| Titan | 0.0225 Earths | 2,575 km | Ice giant / icy world | Ice giant / icy world (icy world) |
| Pluto | 1.3e+22 kg | 1,188 km | Ice giant / icy world | Ice giant / icy world (icy world) |
| Ceres | 9.38e+20 kg | 470 km | Ice giant / icy world | Asteroid, comet or dwarf planet |
| Vesta | 2.59e+20 kg | 263 km | Rocky planet | Asteroid, comet or dwarf planet |
| Eris 1.66e22 1163km | 1.66e+22 kg | 1,163 km | NO MATCH | Ice giant / icy world (icy world) |
| Comet 67P 1e13 kg R=1.7km | 1e+13 kg | 1.7 km | Asteroid / dwarf planet | Asteroid, comet or dwarf planet |
| Bennu 7.3e10 kg R=245m | 7.33e+10 kg | 245 m | Ice giant / icy world | Asteroid, comet or dwarf planet |

## 13. Planetary environment and auto-constraints (code-ready, for Turing)

Added 2026-12-11 at Dimitry's request, through Socrates. Zero new sliders: every rule below reads only the existing controls (Host Star, Distance d_AU, M, R, Atmosphere, Surface, Rings, Moons) and drives what the planet looks like and which options are enabled. Sections 0 to 12 are unchanged. Reference code and tests: `/workspace/planet-forge-science-work/section13.py` (the rules), `test13.py` and `expect13.py` (23 benchmark checks, all pass), `sweep13.py` (5.04 million state evaluations, 0 failures). Plain Python, no libraries.

Labels: **E** = established physics or a measured fact. **C** = teaching convention (a design choice, say "most like", never "is"). Where a rule mixes both, the mechanism is E and the number is C.

Control names. The spec (Section 9) lists composition styles Rocky, gaseous, icy, oceanic, volcanic, mixed, and has no Atmosphere tier control. The names used here come from Dimitry's request: Atmosphere = `None`, `Thin`, `Earth-like`, `Thick`; Surface = `Ice`, `Oceanic`, `Rocky`, `Desert`, `Lava`, `Gas Banded`. Mapping to the spec: icy is `Ice`, oceanic is `Oceanic`, rocky is `Rocky`, volcanic is `Lava`, gaseous is `Gas Banded`. `Desert` and the Atmosphere tiers are new. The spec file was not edited, so Socrates should add them there.

### 13.0 How the rules fit together (no flip-flop loops)

1. **Request versus effective (C).** The student's choices (Atmosphere, Surface, Rings, Moons) are stored as the **request** and are never overwritten by the rules. The rules compute an **effective** value from the request and the physics, and the page draws the effective value. Move the slider back and the original request returns by itself.
2. **One direction only (C).** Evaluate in this order, and nothing later feeds back into anything earlier: class (Section 4) then T_eq then retention (13.3) then effective Atmosphere then T_surf then effective Surface, then Rings, Moons, tidal lock and visual cues. Albedo is fixed (13.2), so changing Surface cannot change temperature. Retention does not read Atmosphere or Surface.
3. **Disabled options stay visible** with a one-line reason (reason strings below). Do not hide them.
4. Tested: feeding the effective values back in as the request gives the same effective values everywhere (idempotent), and sweeping distance from 0.01 to 100 AU for 7 star classes, 10 worlds, 4 Atmosphere requests and 6 Surface requests never revisits an earlier state.

Object kinds (from the Section 4 labels):

| Kind | Section 4 labels | Atmosphere | Surface | Rings and Moons |
|---|---|---|---|---|
| NONPLANET | Black hole, Neutron star, White dwarf, Star, 6a Unstable, 6b Too compressed | disabled | disabled | disabled |
| FLUFF | Fluff | locked "envelope" | locked `Gas Banded` | disabled |
| ENVELOPE | Brown dwarf, Gas giant, Ice giant (9a), Mini-Neptune or water world (9b) | locked "deep envelope" | locked `Gas Banded` | allowed (13.4) |
| SOLID | Icy world (9c), Very loose ice ball (9d), Iron-rich, Rocky, Asteroid, comet or dwarf planet | tiers (13.3) | rules (13.2) | allowed (13.4) |

NONPLANET text (C): "Your numbers made a [label], so the planet styling steps aside." Host Star is also disabled for NONPLANET. A mini-Neptune is treated as ENVELOPE because its surface is hidden under gas or deep water (C).

### 13.1 Host star table (locked)

Main-sequence representatives from Mamajek's dwarf table (opened this pass: https://www.pas.rochester.edu/~emamajek/EEM_dwarf_UBVIJHK_colors_Teff.txt). L = 10^logL. Class values sit inside the Section 7 ranges and match Section 9 luminosities (K5V 0.17, M3V 0.016). **E** for the values, **C** for choosing one representative per class.

| Class | Representative | M_star (Suns) | L_star (Suns) | Teff (K) | R_star (Suns) |
|---|---|---|---|---|---|
| O | O5V | 43 | 3.47e5 | 41,400 | 11.45 |
| B | B5V | 4.7 | 589 | 15,700 | 3.36 |
| A | A5V | 1.88 | 12.3 | 8,100 | 1.785 |
| F | F5V | 1.33 | 3.63 | 6,550 | 1.473 |
| G | G2V | 1.00 | 1.00 | 5,770 | 1.012 |
| K | K5V | 0.70 | 0.174 | 4,440 | 0.701 |
| M | M3V | 0.37 | 0.0162 | 3,430 | 0.361 |

Check: L = R^2 (Teff / 5772)^4 agrees with the table within 5% for all seven (O 3.47e5, B 618, A 12.4, F 3.60, G 1.02, K 0.172, M 0.0163). Say "main-sequence" in the picker (Section 7). Distance slider: d_AU from 0.01 to 100 on a log scale is enough for every benchmark. Stellar flux in Earth units: `S = L_star / d_AU^2` (E).

### 13.2 Temperature, greenhouse, surface rules, thermal tint

**Equilibrium temperature (E).** Fixed Bond albedo A = 0.30 (C, same for every world and every Surface, so no feedback).

`T_eq = (L_star * 3.828e26 * (1 - A) / (16 * pi * 5.670374e-8 * (d_AU * 1.495979e11)^2))^(1/4)` kelvin

Earth, 1 AU, G2V: **254.59 K** (matches 254.6). Shortcut: `T_eq = 254.59 * (L_star)^(1/4) / sqrt(d_AU)`. This is the full heat redistribution value, a world average.

**Greenhouse (T_surf).** `S` is stellar flux in Earth units. `S_run` (runaway greenhouse) and `S_mg` (maximum greenhouse) are Kopparapu et al. 2013 limits, computed from the class Teff with the coefficients already in `exoplanets-science.md` Section 9 (Teff clamped to 2,600 to 7,200 K). Locked values:

| Class | S_run | S_mg | Inner edge (AU) | Outer edge (AU) |
|---|---|---|---|---|
| O, B, A | 1.240 | 0.420 | 529 / 21.8 / 3.15 | 909 / 37.4 / 5.41 |
| F | 1.158 | 0.389 | 1.77 | 3.06 |
| G | 1.050 | 0.343 | 0.976 | 1.707 |
| K | 0.915 | 0.273 | 0.436 | 0.797 |
| M | 0.873 | 0.237 | 0.136 | 0.261 |

(O, B, A use the clamped 7,200 K value, outside the model's range, so show no habitable-zone claim for them, same as Section 9.) Edges are `sqrt(L_star / S)`. They agree with the Section 9 conservative zone (G 1.00 to 1.73, K5V 0.44 to 0.80).

| Atmosphere | T_surf rule | Type |
|---|---|---|
| None | `T_eq` | E |
| Thin | `T_eq + 5` | E value (Mars: 206 K computed, about 210 K measured) |
| Earth-like | if `S >= S_run`: `T_eq + 440` (runaway). Else if `S >= S_mg`: `max(T_eq + 33, 275)`. Else `T_eq + 33` | +33 is E (Earth 288 minus 254.6). The 275 K floor is C, standing for the carbonate-silicate thermostat that holds a wet world near freezing across the habitable zone (E mechanism). Below `S_mg` the CO2 greenhouse gives out (E) |
| Thick | if `S >= S_run`: `T_eq + 440`. Else if `S >= S_mg`: `max(T_eq + 60, 275)`. Else `T_eq + 12` | +440 from Venus (737 K measured minus 299.3 K at this albedo). +12 from Titan (93.7 K measured minus 82.4 K). +60 is C |

Runaway status string (C): "Runaway greenhouse: the oceans boil away and the sky fills with steam, like Venus." Cold status: "Too far out for its greenhouse to keep it warm."

**Surface rules, SOLID kind (apply top to bottom).** `T = T_surf` from above.

| Surface | Enabled when | Type |
|---|---|---|
| `Lava` | `T >= 1300 K`. At or above 1300 K it is the **only** enabled Surface | C (basaltic rock begins to melt near 1,000 to 1,200 C, textbook range) |
| `Oceanic` | Atmosphere (effective) is `Earth-like` or `Thick`, no runaway, and `273.15 <= T <= 373.15` | C simplification of E (liquid water needs pressure and the right temperature) |
| `Ice` | `T < 273.15`. For classes 9d and 12 (small bodies) `T < 400` | E for 273.15. The 400 K small-body limit is C (dirty ice insulated under a dust crust) |
| `Rocky` | always (when `T < 1300`) | C |
| `Desert` | always (when `T < 1300`) | C |
| `Gas Banded` | never for SOLID. Always (locked) for ENVELOPE and FLUFF | C |

**Auto-switch (the only fallback).** If the requested Surface is enabled, use it. Otherwise use the world's **default**, the first match of:
1. `Lava` if `T >= 1300`.
2. `Oceanic` if its enabled test passes.
3. `Ice` if `T < 150`, or the class is Icy world, Very loose ice ball, or small body and `T` is below its Ice limit, or the effective Atmosphere is `Earth-like` or `Thick` and `T < 273.15` (a snowball).
4. `Desert` if the effective Atmosphere is not `None`, else `Rocky`.

The default is always an enabled Surface (proved in the sweep test). Request is kept, so the choice comes back when the world allows it.

Reason strings (C): Lava disabled: "Too cool for molten rock." Oceanic disabled: "Liquid water needs a real atmosphere and a temperature between 0 and 100 C." Ice disabled: "Too warm for surface ice." Gas Banded disabled: "Only worlds with a deep gas envelope have bands." Rocky, Desert, Ice, Oceanic disabled at 1300 K or more: "The surface is molten."

**Thermal tint.** Draw over the planet disk (not stars or remnants, not brown dwarfs, not Fluff). Linear blend between stops on `T_surf` (SOLID) or `T_eq` (ENVELOPE). The color is blended by `alpha` over the student's surface colors, so the palette discipline of Section 15.5 stays intact. The neutral band 250 to 320 K has alpha 0, so only colder and hotter worlds are tinted.

| T (K) | Tint | Alpha |
|---|---|---|
| 40 | #6FA0FF | 0.45 |
| 100 | #8DB8FF | 0.40 |
| 200 | #BFDCFF | 0.22 |
| 250 to 320 | none | 0 |
| 400 | #FFD27A | 0.18 |
| 700 | #FF9A3C | 0.32 |
| 1300 | #FF5A1F | 0.45 |
| 2000 and up | #FF3B1A | 0.55 |

Vibe tag (replaces the "for fun" hot, temperate, frozen tag, still C): `T_surf < 250` "frozen", `250 to 320` "temperate", `320 to 1300` "hot", `1300 and up` "molten". The tag shows temperature, not habitability. Show T_surf in K and in C. Never call a world "habitable".

### 13.3 Atmosphere retention, stripping, and non-planet controls

Mechanism (E): small, hot, heavily irradiated worlds lose their air, and large, cold ones keep it. Zahnle and Catling 2017 (ApJ 843, 122; opened: https://arxiv.org/html/1702.03386v2) found the dividing line between worlds with and without atmospheres follows `I proportional to v_esc^4`, with `I` the stellar flux in Earth units. They give the slope and a by-eye line, not a formula. I anchored the line through Mars, which sits on it (v_esc 5.03 km/s, flux 0.43), so the **anchor is C**.

```
v_esc = sqrt(2 G M / R)                      (E, m/s)
S_cs  = 0.43 * (v_esc / 5030)^4              (slope E, anchor C)
q     = S / S_cs        with S = L_star / d_AU^2
```

| State | Rule (SOLID kind only) | Atmosphere tiers enabled | Visual |
|---|---|---|---|
| `Retained` | `q < 0.5` | all four | none |
| `Actively stripping` | `0.5 <= q < 2` | `None`, `Thin` only. Effective tier is reduced to `Thin` if the request was higher | wispy pixel tail pointing directly away from the star. Length = `clamp(ln(q / 0.5) / ln(4), 0, 1)` of the maximum tail (q = 1 gives 0.5) |
| `Stripped` | `q >= 2` | `None` only (all other tiers disabled, effective `None`) | no tail. Optional one-time note "Its air has been lost." |

The band edges (0.5 and 2) are C: the plotted worlds scatter by at least a factor of a few about the line. Reason strings (C): Retained, "Heavy enough and far enough from its star to keep its air." Actively stripping, "Starlight is stripping its air away about as fast as gravity can hold it. Mars is like this today." Stripped, "Too much starlight for this little gravity, so the air has escaped, like the Moon and Mercury." Disabled tier tooltip, "This world cannot hold that much air at this distance."

Why not a simple Jeans test with T_eq (E, checked): `v_esc / v_rms` for nitrogen at T_eq gives Earth 23.5, Venus 20.1, Mars 11.7, Titan 9.7, Pluto 6.4, **Mercury 7.0** and Moon 5.0. Mercury looks safe by that test but has no air, because real escape happens from a much hotter upper atmosphere and by stellar wind and radiation (E). So the shoreline is the primary test and Jeans is not used.

Known limits (state in the page's info text): the shoreline uses today's bolometric flux. Real loss also depends on the star's X-ray and ultraviolet history, which is harder on small cool stars. So for M-dwarf worlds like TRAPPIST-1e and Proxima b the true answer is **unknown** (plausible that some lose air that this test keeps). Show "Retained" with the note "Real worlds around red dwarfs may lose more than this simple test says."

ENVELOPE worlds (13.4, hot Jupiter outflow) skip this table. Atmosphere control shows "Deep gas envelope (locked)".

### 13.4 Couplings (all through existing controls)

**A. Comet coma and tail (E mechanism, C numbers).** Applies when the class is 9d (Very loose ice ball) or 12 (Asteroid, comet or dwarf planet), or 9c (Icy world) with state `Stripped`, **and** the effective Surface is `Ice`, **and** `170 <= T_eq < 400`. Coma strength `= clamp((T_eq - 170) / 80, 0, 1)`: a glowing pixel halo around the body, plus a tail pointing directly away from the star, longer with strength. Below 170 K: no coma (water ice is stable). At 400 K or above (small bodies) Ice is disabled and the body switches to `Rocky`: "All its ice has boiled off." 170 K is the water-ice line (E, about where water ice sublimates quickly in space). With A = 0.30 it is at **2.24 AU** for a G star, and real comets become active around 2 to 3 AU (recalled, not re-fetched). Student text: "Heated by its star, the ice turns to gas and drags dust with it. The tail always points away from the star because starlight and the solar wind push it."

**B. Ring survival (E mechanism, C numbers).** For enabled Rings, state by `T_eq`: `<= 170 K` **icy** (draw as chosen), `170 to 1500 K` **dusty** (draw at most "faint" brightness with the tint #A89880 instead of white), `> 1500 K` **gone** (Rings disabled: "Too hot, ice and dust would vaporize"). 1500 K is C, about where rock dust vaporizes. Also needs the Hill test in D (rings reach about 2.3 R in Saturn's case, tested with 2.5 R). Rings are also disabled for NONPLANET and FLUFF.

**C. Tidal locking and the day-night look (E).** Time to lock (Peale 1977, Gladman et al. 1996 simplified form as quoted at https://en.wikipedia.org/wiki/Tidal_locking, opened):

`t_lock = 6e10 * (a^6 * R * mu) / (M * M_star^2)` years, `a` in m, `R` in m, masses in kg, `mu` = 3e10 Pa for rocky and giant worlds, 4e9 Pa for classes 9c, 9d and 12.

Locked when **`t_lock < 5e8 years`** (C). This estimate is only good to a factor of 10 or worse, so the cut leaves margin: Venus (9.1e8 yr) and Earth (5.4e9 yr) correctly stay unlocked, Mercury (1.3e8 yr) comes out locked, though the real Mercury is in a 3:2 spin-orbit resonance, not fully locked, so word the cue as "tidally locked or nearly" (E for Mercury's resonance). Cowan and Agol 2011 style day and night temperatures (formula recalled, not re-fetched, and consistent at both limits: no redistribution gives 1.278 T_eq on the day side, full redistribution gives T_eq everywhere), with redistribution fraction `eps` by effective Atmosphere (C): `None 0`, `Thin 0.1`, `Earth-like 0.8`, `Thick 1.0`, and `0.3` for ENVELOPE worlds.

```
T_day   = T_eq * sqrt(2) * (2/3 - 5*eps/12)^(1/4) + dT_gh
T_night = max(T_eq * eps^(1/4), 40) + dT_gh        (dT_gh = T_surf - T_eq)
```

When locked, split the planet at the terminator: tint the day half with `tint(T_day)` and the night half with `tint(T_night)`. Contrast is strong for `None` and `Thin`, mild for `Earth-like` (about 30 K for TRAPPIST-1e), zero for `Thick`. If `T_day >= 1300` and not already `Lava`, draw a glowing molten patch on the day side only (global Surface rules still use the mean `T_surf`). Student text: "One side always faces its star, like the Moon faces Earth. Without thick air to carry heat around, one side bakes and the other freezes."

**D. Hill sphere, Moons and Rings (E).** `R_H = d * (M / (3 * M_star))^(1/3)` with `d = d_AU * 1.496e11 m`. Stable prograde moons orbit inside about 0.5 R_H (Domingos et al. 2006, recalled, not re-fetched), and a moon must stay outside about 2.5 R (Roche limit for similar densities, textbook). So `Moons` (and Rings) are allowed only if **`R_H >= 5 R`** (same as `0.5 R_H >= 2.5 R`) (E mechanism, C 2.5). Also, a **tidally locked** planet cannot keep a moon (E, derived): its spin period equals its orbital period, and a moon at the Hill radius orbits in only 0.58 of that period, so the moon is below the synchronous orbit and tides pull it inward. So `Moons` is also disabled when locked. Reason strings: "This planet is too close to its star for its gravity to hold a moon." and "A planet that always shows one face to its star cannot keep a moon, tides pull it in." Venus and Mercury have no moons in reality; the rules explain Mercury, but Venus passes both tests (not locked, Hill sphere large), so **why Venus has no moon is unknown** and the page must not claim it is explained.

**E. Hot Jupiter outflow (E observed, C numbers).** ENVELOPE worlds with `T_eq >= 1000 K` are "hot Jupiters": add a warm dayside tint (the 13.2 ramp) and a faint gas tail pointing away from the star, strength `clamp((T_eq - 1000) / 1000, 0, 1)`. At `T_eq >= 2000 K` label "ultra-hot". Escaping gas from hot Jupiters has been observed (for example HD 209458b, recalled, not re-fetched).

### 13.5 Benchmark results (from `expect13.py`, 23 of 23 pass)

Inputs for Earth, Venus, Mars, Mercury, Moon, Titan, Pluto, Saturn and Jupiter are rounded NASA values (recalled, not re-fetched, not locked constants). TRAPPIST-1e (L 5.53e-4, M_star 0.0898, 0.0293 AU, 0.692 M_E, 0.92 R_E) and Proxima b (minimum mass 1.07 M_E, radius **assumed** 1.07 R_E, L 0.00155, M_star 0.122, 0.0485 AU) are recalled and rough. Measured values are in parentheses.

| World | T_eq (K) | T_surf (K) | q | Atmosphere state | Surface | Notes |
|---|---|---|---|---|---|---|
| Earth, Earth-like | 254.6 | 287.6 (288) | 0.10 | Retained | Oceanic | Moons allowed. Not locked (5.4e9 yr) |
| Venus, Thick | 299.3 | 739 (737) | 0.25 | Retained | Desert | runaway greenhouse. Not locked (9.1e8 yr) |
| Mars, Thin | 206.2 | 211 (about 210) | 1.00 | **Actively stripping**, tail 0.5 | Desert | matches MAVEN-observed ongoing loss (recalled) |
| Mercury | 409 | 409 | 30 | Stripped, `None` | Rocky | locked (1.3e8 yr), Moons off, day 523 K, night 40 K (real night about 100 K) |
| Moon, alone at 1 AU | 254.6 | 254.6 | 47 | Stripped | Rocky | Moon's own lock to Earth is not modeled (star only) |
| Titan, Thick | 82.4 | 94.4 (93.7) | 0.34 | Retained | Ice | `Oceanic` correctly off (cold). Water ice default |
| Pluto, Thin | 40.5 | 45.5 (about 44) | 0.45 | Retained | Ice | q is close to the 0.5 edge |
| Saturn | 82.4 | 82.4 (81.1) | n/a | locked envelope | Gas Banded | Rings icy, Moons allowed |
| Jupiter | 111.6 | 111.6 (110) | n/a | locked envelope | Gas Banded | Rings icy, Moons allowed |
| Hot Jupiter 1 M_J, 1.4 R_J, 0.03 AU | 1470 (HD 209458b about 1450) | 1470 | n/a | outflow tail 0.47 | Gas Banded | locked (0.2 yr). R_H = 3.06 R so Moons and Rings **off** |
| Comet 67P at 1 AU | 254.6 | 254.6 | huge | Stripped | Ice | **coma 1.0**, tail away from star |
| Comet 67P at 5 AU | 113.9 | 113.9 | huge | Stripped | Ice | no coma |
| Comet 67P at 0.3 AU | 464.8 | 464.8 | huge | Stripped | Ice switches to Rocky | ice exhausted, no coma |
| TRAPPIST-1e, real star | 228 | 275 (thermostat floor) | 0.11 | Retained | Oceanic | locked (570 yr), Moons off, day 292 K, night 263 K |
| TRAPPIST-1e flux on picker M3V (0.157 AU) | 229 | 275 | 0.11 | Retained | Oceanic | same result with the class table star |
| Proxima b | 229 | 275 | 0.06 | Retained | Oceanic | locked, Moons off. Real atmosphere unknown |
| Earth at 0.05 AU, G star, asks Earth-like | 1139 | 1139 | 38 | Stripped, tier forced to `None` | Rocky | locked (85 yr), day side 1455 K so molten patch, night 40 K |

Extra edge checks (all pass): Earth-like Earth at 0.9 AU runs away (708 K, Desert). At 1.5 AU it stays `Oceanic` (275 K floor, inside the 1.707 AU outer edge). At 1.9 AU it is `Ice` (217.7 K, past the maximum greenhouse limit). Ceres at 2.77 AU asking Thick and Oceanic gets `None` and `Ice`. A black hole disables all four controls. Earth around an O star at 1 AU is `Lava`, stripped and locked (T_eq 6178 K), which is physically sensible (a planet that close to an O star would be vaporized, and the tint and Lava say so).

Sweep test (`sweep13.py`): 5,040,000 evaluations. Checks: effective Surface always enabled, never `Gas Banded` on SOLID, `Lava` only at or above 1300 K and forced there, `Oceanic` only in its window, `Ice` never above its limit, Atmosphere never raised above the request, Stripped always `None`, Actively stripping never above `Thin`, T_eq always falls with distance, ring state matches its temperature band, idempotence, and no state revisited along a distance sweep. 0 failures.

### 13.6 Reference implementation (pseudocode, matches `section13.py`)

```
S = L / d^2;  Teq = 254.59 * L^0.25 / sqrt(d)
v = sqrt(2 G M / R);  q = S / (0.43 * (v / 5030)^4)
state = q < 0.5 ? Retained : q < 2 ? Stripping : Stripped
maxTier = {Retained: Thick, Stripping: Thin, Stripped: None}
atmEff = min(atmRequest, maxTier)                 // order None < Thin < Earth-like < Thick
Tsurf  = greenhouse(atmEff, S, Teq, S_run, S_mg)  // table in 13.2
iceLim = (class is 9d or 12) ? 400 : 273.15
oceanOk = atmEff in [Earth-like, Thick] && !runaway && 273.15 <= Tsurf <= 373.15
allowed = Tsurf >= 1300 ? {Lava} : {Rocky, Desert} + (Tsurf < iceLim ? {Ice}) + (oceanOk ? {Oceanic})
surfEff = surfRequest in allowed ? surfRequest : defaultSurface()    // 13.2
hillOk = d*AU*cbrt(M/(3*Mstar)) >= 5*R
locked = 6e10*(a^6*R*mu)/(M*Mstar^2) < 5e8
ringsEff = !hillOk ? off : Teq <= 170 ? icy : Teq <= 1500 ? dusty : off
moonsEff = (hillOk && !locked) ? requested : off
coma = (class in [9d, 12] || (class 9c && state == Stripped)) && surfEff == Ice && 170 <= Teq < 400
```

### 13.7 Caveats and what I did not verify

- Not re-fetched this pass, recalled: all planet and exoplanet inputs in 13.5, the 3:2 Mercury resonance, MAVEN-measured Mars loss, comets active at 2 to 3 AU, Domingos et al. 0.5 R_H, the Cowan and Agol day-night form, HD 209458b outflow and temperature, Venus 737 K, Titan 93.7 K. None are locked constants.
- The Zahnle and Catling anchor (Mars on the line, v_esc 5.03 km/s, flux 0.43) is my choice (C). The two edges (0.5, 2) are C. The Mars anchor figures were cross-read from a secondary wiki summary of the paper, not from the paper's data table.
- Fixed albedo 0.30 is wrong for individual worlds (Venus about 0.76, Moon about 0.12, comets about 0.05). It is a deliberate teaching simplification (C) so Surface cannot change temperature.
- The greenhouse offsets are tier averages, not a climate model. Thick CO2 worlds and thick nitrogen worlds differ hugely (Venus +440 K, Titan +12 K), which the runaway and cold cases approximate. Greenhouse stays **C** for everything except the +33, +5 and the two Kopparapu limits.
- The tidal lock formula assumes `k2` small and `Q` = 100 (as quoted) and is good to a factor of 10 or worse. The 5e8 year cut is C.
- Fully redistributed `T_eq` underestimates day-side heat on airless worlds and overestimates the night side. The day-night formula covers it only for the visual cue.
- Does not model tidal heating (Io is volcanic at 110 K), magnetic fields (Mars lost air partly because it has none), planet age, or the star's age and activity. Rings are not checked against the Roche limit.
- O, B and A hosts: Kopparapu limits are outside their valid Teff range, so the runaway and thermostat rules there are rough (flagged C). Lifetimes remain short (Section 9).

Section 13 sources (opened this pass): Zahnle and Catling 2017, https://arxiv.org/html/1702.03386v2. Mamajek table, https://www.pas.rochester.edu/~emamajek/EEM_dwarf_UBVIJHK_colors_Teff.txt. Tidal locking formula quoted from https://en.wikipedia.org/wiki/Tidal_locking (cites Peale 1977, Gladman et al. 1996, Icarus 122, 166). Kopparapu et al. 2013, https://arxiv.org/abs/1301.6674 (coefficients via `exoplanets-science.md` Section 9). Mars anchor cross-read from https://crvscience.com/wiki/cosmic-shoreline.
