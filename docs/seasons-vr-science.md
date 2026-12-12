# Seasons & Eclipses VR: what the headset view claims

The VR orrery reads every number from `public/seasons-physics.js` through the same state object as the 2D page. Nothing below is a second physics model.

## Drawn true
- Terminator: Earth and Moon shaders light a hemisphere from the Sun direction (smoothstep of about 2 degrees around 90 degrees). The DirectionalLight runs along Sun to Earth. No PointLight.
- Solar shadow cones: widths at the Moon and at Earth are the true km values scaled by Earth radius (umbra about 105 km on 12 Aug 2026, antumbra about 148 km on 17 Feb 2026). Only the axial length is squeezed. The shadow spot on the globe is computed in km on the shader, so the cone and the spot agree.
- Lunar shadow cones: umbra and penumbra radii at the Moon distance are the true km values.
- Earth tilt about 23.4 degrees (3x exaggerated only in Eclipse Seasons when "Tilt drawn 3x" is on, labelled). Moon orbit tilt about 5.1 degrees, drawn 3x in Eclipse Seasons, labelled.
- Sky dome: altitude and azimuth match `P.geometryAt` to better than 1e-12 degrees.
- Pole label: "The north celestial pole stands at an altitude equal to your latitude. Polaris is within about 1 degree of it today."

## Drawn squeezed (labelled "Distances squeezed")
- Sun size and distance, Moon distance, cone axial length.
- Shadow marker on Earth is drawn enlarged; the label says so.

## Known rounding
- Time snaps to 15 minutes like the 2D slider. At the snapped time the 17 Feb annular antumbra reads 149 km; the label string quotes the reference value, about 148 km.
