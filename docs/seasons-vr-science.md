# Seasons & Eclipses VR: what the headset view claims

The VR orrery reads every number from `public/seasons-physics.js` through the same state object as the 2D page. Nothing below is a second physics model.

## Drawn true
- Terminator: Earth and Moon shaders light a hemisphere from the Sun direction (smoothstep of about 2 degrees around 90 degrees). The DirectionalLight runs along Sun to Earth. No PointLight.
- Solar shadow cones: widths at the Moon and at Earth are the true km values scaled by Earth radius. The labels are computed live: "Umbra about 105 km wide (drawn enlarged)." on 12 Aug 2026, and an antumbra "about 149 km wide (drawn enlarged)" on 17 Feb 2026 (see Known rounding). Only the axial length is squeezed. The shadow spot on the globe is computed in km on the shader, so the cone and the spot agree.
- Lunar shadow cones: umbra and penumbra radii at the Moon distance are the true km values. The cone axis passes the drawn Moon at the true impact distance, on the side opposite the Moon's offset, so the Moon sits on the correct side of the shadow (unit test checks the sign).
- Earth's axial tilt is always drawn true (about 23.4 degrees by default) and is never exaggerated.
- Moon orbit tilt about 5.1 degrees. It is drawn 3x only in Moon tilt mode while "Tilt drawn 3x" is on (labelled); the chip switches it to 1x. Everywhere else it is drawn true.
- Sky dome: altitude and azimuth match `P.geometryAt` to better than 1e-12 degrees.
- Pole label: "The north celestial pole stands at an altitude equal to your latitude. Polaris is within about 1 degree of it today."

## Drawn squeezed
- Sun size and distance, Moon distance, cone axial length. The table says "Sizes and distances not to scale".
- While a shadow cone is shown, the table says: "Distances squeezed, so the shadow looks tilted. In real life it points along the sunlight." Squeezing the length while keeping the true sideways offset tilts the drawn cone slightly away from the Sun line.
- The shadow marker on Earth is drawn enlarged; its label says so.

## Known rounding
- Time snaps to 15 minutes like the 2D slider. At the snapped time of the 17 Feb 2026 annular eclipse the live antumbra width computes to 149 km, and the label shows that number ("about 149 km"). Published values are about 148 km; the 1 km gap is the 15 minute snap.
