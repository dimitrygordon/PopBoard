# Gravity Well Sandbox: physics notes (for Tesla's review)

The rubber sheet is a picture. The marbles move under exact 2D Kepler gravity in the sheet plane. Nothing about the
sheet's shape feeds back into the motion. Code: `gw-physics.js`. Constants: `gw-config.js`. Tests:
`tests/gravity-well-physics.test.mjs`.

## 1. Equations of motion

Sun fixed at the origin of the sheet plane (x, z), in metres. Each marble feels only the sun:

    a = -GM * r_hat / r^2            for r >= R_sun

No marble-marble gravity, no collisions, no friction, no rolling resistance. Marble mass never enters (the sim ignores
it; `real_mass_earths` in the asset extras is for labels and future use only).

GM = `PHYS.gmPerMass` x `play_mass` x `nudge`, with `gmPerMass = 0.07 m^3/s^2`.

| Sun | play_mass | GM (m^3/s^2) | circle at r = 0.4 m: lap time |
|---|---|---|---|
| Red Dwarf (sun_light) | 0.5 | 0.035 | about 8.5 s |
| Yellow Star (sun_medium) | 1 | 0.07 | about 6.0 s |
| White Star (sun_heavy) | 2 | 0.14 | about 4.2 s |

Grab-and-squeeze nudges `nudge` within 0.6 to 1.6 (`NUDGE`). Changing GM mid-flight is an instant change of the central
mass, so live orbits re-shape on the spot (they stay Kepler orbits, about the new mass).

## 2. Softening

Only inside the sun's sphere: for r < R_sun the field is that of a uniform ball, `a = -GM * r / R_sun^3`, which matches the
inverse square at r = R_sun and stays finite at the centre. A marble that reaches r <= R_sun is swallowed (fades into
the sun) on that step, so in practice the softened region only guards the integrator for one step. Outside the sun the
force is exactly inverse square.

## 3. Integrator

Kick-drift-kick leapfrog (velocity Verlet), fixed step h = 1/240 s:

    v += (h/2) a(x);   x += h v;   v += (h/2) a(x)

It is symplectic and time-reversible, so energy errors stay bounded (no secular drift), and for a central force it
conserves angular momentum exactly (the kick is along r, the drift is along v; neither changes r x v). That is why
equal areas hold to round-off.

Frame time is fed into an accumulator and consumed in whole 1/240 s steps (a frame longer than 0.1 s is clamped). Near
the sun a base step is split into n equal substeps, n = ceil(h / (eta * sqrt(r^3/GM))), eta = 0.03, n <= 64. For every
orbit that stays outside about 0.12 m (medium sun) n = 1, so the plain fixed-step leapfrog runs. The split only kicks in
for close comet passes; varying n breaks exact symplecticity, but the test below shows such orbits still close.

## 4. Hand velocity to orbit

On release, the hand (controller grip, pinch point, or the flat pointer on the sheet) velocity over the last
50 to 120 ms is projected onto the sheet plane (the vertical part is dropped), then:

1. speed s = gain x |v_hand|, gain 0.55 in the headset, 0.7 for the flat pointer (`THROW`), direction kept.
2. Cap L: the largest speed along that direction whose orbit's far point (apoapsis) stays inside 0.76 m (`apoCap`, the
   rim is 0.8 m), found by bisection on the closed-form apoapsis a(1 + e). For a release outside 0.76 m the cap is
   1.02 x the release radius, so a circle near the rim is still possible.
3. Soft knee: linear up to 0.9 L, then `0.9L + 0.1L tanh((s - 0.9L) / 0.1L)`, so the cap is approached smoothly.
4. A hand slower than 0.03 m/s is a set-down: zero velocity, and the marble falls straight into the sun.

Result: a gentle sideways flick at about 0.75 m/s at r = 0.4 m gives a near circle (the test asserts e < 0.05 for a
flick at circular speed); a hard throw near the sun gives a long comet loop (e > 0.5); every throw is bound and turns
back inside the rim. A marble can still leave: drop it past the rim, or make the sun lighter mid-orbit.

## 5. What the student sees

* Law 1: every released marble lays a trail that lasts one current lap, T = 2 pi sqrt(a^3 / GM), with a = -GM / (2E)
  taken from that marble's specific energy. The ribbon is solid for most of the lap and fades only over the oldest 15
  percent, so one clean loop shows. Unbound or escaping paths (E >= 0), and any period longer than 12 s, use a 12 s cap;
  very tight orbits are clamped at 1.5 s. When the sun's mass changes, T is recomputed and the visible length eases
  toward the new period (4 /s) so the trail does not jump. The point buffer is sized for the cap at the 60 Hz sample
  rate (720 points).
* Law 2: with the glow fans on, only the most recently thrown or grabbed marble paints fans (a flat-mode launch counts as
  thrown). The fans are eight equal-time slices of one current period T = 2 pi sqrt(a^3 / GM), drawn from the predicted
  Kepler orbit as soon as the marble is released (honest, and a full pie before the first lap). They rebuild when the
  orbit or the sun's mass changes. An unbound flight has no closed period, so it does not get a full eight-slice pie.
  Alternating light then dark of one gold hue (the same hue, different value, so the fans stay distinct for colour-blind
  students). The fill is warm gold #FFD9A0 with additive blending; the light fill is about 55 percent opaque and the dark
  fill about 20 percent, with a 2 mm full-alpha line on each radial edge so the fans stay countable. While the fans
  are on, every trail except the active marble's is dimmed to about 35 percent so the gold pie owns the moment. Wedges are drawn
  after the sun's corona, and their alpha does not drop near the star, so the glow does not swallow the inner fans.
  Equal times, so equal areas: fat near the sun, long and skinny far out. Throwing or grabbing another marble fades the
  previous fans out in 0.3 s and starts a fresh set on the new one. The toggle still turns fans on and off for the sandbox
  as a whole. Pause freezes the fade; reduced motion leaves this behaviour alone.
* Law 3: each marble chimes once per lap, detected by accumulated angle around the sun reaching 2 pi. Pitch comes from the
  osculating semi-major axis a = -GM / (2E), on a log scale from a = 0.10 m (high) to 0.62 m (deep), quantized to a major
  pentatonic scale over three octaves from G3. Since T is fixed by a, a chime's pitch and its rhythm always agree. If the
  orbit is unbound (E >= 0), a is infinite or negative and there is no chime and no NaN in the pitch map.

## 6. The sheet (visual only)

Height below the rim: `depth x g(r)`, `g(r) = (1/max(r, R_sun) - 1/R) / (1/R_sun - 1/R)` clamped to 0..1, R = 0.8 m. This
is the -1/r potential, scaled so the rim is flat and the floor under the sun is flat. depth = 0.15 m per unit play mass,
so the heavy sun's well is 0.30 m (cap 0.36 m). The depth eases toward a new mass at 4 /s, so the sheet visibly sinks or
relaxes. Marbles, trails and fans are drawn on that surface; the dynamics stay 2D.

## 7. Test results (headless, `npm run test:gravitywell` in tests/)

* (a) Orbits close. 20 orbits each at (r_p, e) = (0.2, 0.5), (0.3, 0.2), (0.16, 0.65): semi-major axis drift at most
  1.5e-4 percent, perihelion angle drift at most 0.035 percent of a turn. A comet pass (e = 0.7, r_p = 0.13 m, light sun,
  adaptive substeps on) drifts 9e-4 percent in a and 0.031 percent in perihelion angle. Limit: 0.5 percent.
* (b) Equal areas. 24 slices of T/12 on e = 0.6: worst deviation from the mean below 1e-4 percent. Limit: 1 percent.
* (c) T^2/a^3 measured from lap times and the path's min/max radius on three orbits (a = 0.13 to 0.43 m):
  563.93, 563.97, 563.97 against 4 pi^2 / GM = 563.98; spread 0.008 percent. Limit: 1 percent.

## 8. Open points for review

* gmPerMass = 0.07 sets the pace (about 6 s per lap at 0.4 m). Faster feels livelier, slower is easier to watch.
* The throw gain (0.55) is a guess until someone flicks in a Quest 3S; it is one constant.
* Changing the sun's mass instantly is not physical (real masses do not change), but it shows how the orbit depends on
  the central mass. The sheet eases, the physics does not.

## 9. Teacher notes

These stay in the notes, never on the sheet or in the headset. The only in-world text is object names.

* The instant mass change (swap or squeeze) is physically honest for a sudden change of central mass: live orbits become
  new Kepler orbits about the new GM on the spot. It is not real. Stars do not change mass that way, and the well's
  visible easing is only a picture of the new potential.
* A mass drop below 0.5 times the mass that set a circular orbit unbinds that orbit (specific energy becomes non-negative).
  Within the squeeze range, going from a 1.6x nudge down to 0.6x is enough to fling a circle out of the well.
* T^2 / a^3 is the same for every orbit around a given star, but the constant is 4 pi^2 / GM, so it depends on the star's
  mass. Swap or squeeze the sun and the rhythm of the chimes changes with it.
* The sheet is a potential-energy map, not spacetime. Height is a scaled -1/r, drawn so students can see the well. The
  marbles follow the real inverse-square law in the plane; they do not roll down the slope. A real spandex sheet with a
  weight in the middle is a different system: orbits on it precess and spiral in. This sandbox does neither.
* The whole room is a tabletop scale model (a 1.6 m sheet, centimetre marbles, a sun you can hold). Periods and masses
  are chosen so the motion is watchable, not so they match the solar system.
