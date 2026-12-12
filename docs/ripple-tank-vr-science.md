# Ripple Tank VR: science notes for review

Build #4, the Illuminated Glass Tabletop Tank. The headset view reuses the desktop simulation exactly: `rt-sim.js` holds the
frame loop (drive, leapfrog step, energy average, gain, governor) and both the page and the headset call `sim.advance()`.
`rt-paint.js` holds the painter and the nodal (coral) rule. Nothing in `public/ripple-tank/vr/` steps the water.

## Tesla's locked overrides

1. **Gold antinodal overlay.** Measured, shown only for two in-phase dippers or two slits (`antinodalGate`).
   Each cell is compared with a local box mean over 1.5 wavelengths of open water only (`antinodalMask`): the box sum
   of avg x weight over the box sum of weight, where weight is 1 for cells that are not walls, not damped by the sponge
   (sponge > 0.97) and, for slits, past the wall. So the 1/r fall-off of 2D waves cancels and the quiet beach border no
   longer drags the reference down (Round 1 showed false gold bars along the tank edges). A cell also needs at least
   70% open water in its box. Cells within 0.75 wavelength of a dipper are skipped; for slits only water from
   1 wavelength past the wall (x = 12.8 cm + 1 lambda) counts, since the slit near field is not a hyperbola.
   Measured at 150 cells: gold cells farther than 0.25 lambda (in path difference) from a theory antinodal line are
   0 to 1.3% for two dippers (3 to 10 Hz) and under 1% for two slits; the test requires under 3%. A single dipper paints zero gold (test). The theory hyperbolas are the
   primary gold lines; the measured overlay is drawn fainter on top of the sheet and the water film.
2. **Two-slit theory.** Exact hyperbolas |r1 - r2| = m lambda (antinodal, gold) and (m + 1/2) lambda (nodal, coral)
   with foci at the slit centres on the back face of the wall, x = 12.8 cm. Drawn only when a / lambda <= 1, since
   wider slits make the point-source model wrong. Counts equal `antinodalLines` / `nodalLines`.
3. **Gentle start.** Every headset entry starts paused, in Gentle and in 1/4 slow motion (0.75 to 2.5 Hz on screen).
   The caps apply to the sheet palette (the projected pattern under the tank, the part that flickers): its rendered
   LUT colours measure 2.89:1 by default (cap 3:1) and 1.96:1 in Gentle (cap 2:1), checked by a unit test. The lit paper
   around the pattern is a steady colour and does not change the ratio. The sharpen pass is clamped to the local min and max, so it cannot raise contrast.
   Contrast caps and Gentle mode are design choices, not a medical safety certification.
4. **Dispersion, cork and cleanup.** The grid shortens the wavelength slightly: measured about 1.3% at 150 cells and
   10 Hz, about 6.3% at 80 cells (test allows 2% and 7%). The cork placard reads: "The cork mostly bobs up and down
   and stays in place. The wave travels, but the water does not travel across the tank." The stale TODO-TESLA
   comments in `rt-model.js` are gone.

## Speed note

Turning Slow off in the headset shows: "Real speed: the pattern changes 3 to 10 times a second." Turning Cork on jumps
the board to the Model page, so the cork placard is visible at once. Leaving the headset puts the desktop's Slow setting
back as it was, unless the student changed Slow or Gentle in the headset.

## Other display choices

- Displayed crest height is clamp(u x gain, -1, 1) x 6 mm, exaggerated (placard says so). The bobbers bob 3 mm.
- The sloped beaches are drawn at the real sponge width of the grid (5.6 cm at 200 cells).
- Tank scale 1.5x by default (0.60 x 0.42 m on the bench); the View tab has a 1.0x true-size option.
