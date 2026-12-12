# Ripple Tank VR: science notes for review

Build #4, the Illuminated Glass Tabletop Tank. The headset view reuses the desktop simulation exactly: `rt-sim.js` holds the
frame loop (drive, leapfrog step, energy average, gain, governor) and both the page and the headset call `sim.advance()`.
`rt-paint.js` holds the painter and the nodal (coral) rule. Nothing in `public/ripple-tank/vr/` steps the water.

## Tesla's locked overrides

1. **Gold antinodal overlay.** Measured, shown only for two in-phase dippers or two slits (`antinodalGate`).
   Each cell is compared with a local box mean over 1.5 wavelengths (`antinodalMask`), so the 1/r fall-off of
   2D waves cancels. Cells within 0.75 wavelength of a dipper are skipped; for slits only water past
   x = 12.8 cm + 0.5 wavelength counts. A single dipper paints zero gold (test). The theory hyperbolas are the
   primary gold lines; the measured overlay is drawn fainter on top of the sheet and the water film.
2. **Two-slit theory.** Exact hyperbolas |r1 - r2| = m lambda (antinodal, gold) and (m + 1/2) lambda (nodal, coral)
   with foci at the slit centres on the back face of the wall, x = 12.8 cm. Drawn only when a / lambda <= 1, since
   wider slits make the point-source model wrong. Counts equal `antinodalLines` / `nodalLines`.
3. **Gentle start.** Every headset entry starts paused, in Gentle and in 1/4 slow motion (0.75 to 2.5 Hz on screen).
   The sheet palettes are capped by measured WCAG contrast on the rendered LUT colours: default 2.89:1 (cap 3:1),
   Gentle 1.96:1 (cap 2:1). The sharpen pass is clamped to the local min and max, so it cannot raise contrast.
   Contrast caps and Gentle mode are design choices, not a medical safety certification.
4. **Dispersion, cork and cleanup.** The grid shortens the wavelength slightly: measured about 1.3% at 150 cells and
   10 Hz, about 6.3% at 80 cells (test allows 2% and 7%). The cork placard reads: "The cork mostly bobs up and down
   and stays in place. The wave travels, but the water does not travel across the tank." The stale TODO-TESLA
   comments in `rt-model.js` are gone.

## Other display choices

- Displayed crest height is clamp(u x gain, -1, 1) x 6 mm, exaggerated (placard says so). The bobbers bob 3 mm.
- The sloped beaches are drawn at the real sponge width of the grid (5.6 cm at 200 cells).
- Tank scale 1.5x by default (0.60 x 0.42 m on the bench); the View tab has a 1.0x true-size option.
