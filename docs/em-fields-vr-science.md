# E&M Fields VR: science notes (Dark-Lab Neon Vector Bench)

Build #3 of the PopBoard immersive series. The headset version of `study-em-fields.html` puts the same simulation on
a matte-black workbench. The physics is the desktop's own code (`emfields-physics.js`), lifted into a DOM-free core
(`em-fields/vr/ev-core.js`) that both the screen page and the headset drive, plus a 3D extension
(`em-fields/emfields-3d.js`) that is used only when the student picks **3D rules** in Sandbox.

## 1. Axes and the bench

Sim axes are the desktop's: x right, y up the page, z out of the page. The page plane floats 14 cm above the bench top.

| Sim | Scene | Note |
| --- | --- | --- |
| x | X | right |
| y | -Z | away from the student |
| z | Y | up, out of the page |

The map has determinant +1 (a rotation, not a mirror). Cross products survive it, so v x B computed in sim axes
points the same way on the bench. One scale S per mode fits the desktop view rectangle into the 1.0 m x 0.7 m bench
area: `S = min(1.0 / viewW, 0.7 / viewH)`.

## 2. Fields

- **Point charge:** E = k q r / |r|^3, V = k q / |r|, with k = 1 / (4 pi eps0). At z = 0 these equal the desktop to
  1e-12 (`tests/emfields-3d.test.mjs`).
- **Long straight wire, any direction** (Tesla override 3). For a wire through point a with unit direction u and
  current I, and a field point p:

      r      = p - a
      r_perp = r - (r . u) u
      B      = mu0 I (u x r_perp) / (2 pi |r_perp|^2)

  B = 0 when |r_perp|^2 <= 1e-18 m^2 (on the axis), never NaN. The desktop's wires are the case u = +z (out of the
  page for +I). Tests check |B| = mu0 |I| / (2 pi d), B . u = 0, B . r_perp = 0 and the u x r_perp sense at 300
  random tilted wires.
- **Uniform fields (Sandbox, Circles, Selector):** the bench shows a **schematic electromagnet**: two pole pieces 0.20 m
  apart, 0.40 m across, copper coils. B out of the page (+z) leaves the lower N pole. The label says "schematic
  electromagnet" because real pole faces would need to be much wider than the gap for B to be this uniform.

## 3. Motion

- **Lorentz force:** F = q (E + v x B), full cross product (`lorentz3`).
- **Integrator:** 3D Boris pusher (`borisStep3`), not Euler. In a pure magnetic field it keeps the speed exactly
  (tested to 1e-12 over 10,000 steps in a tilted field plus a wire). With z, vz, Ez, Bx and By zero it reduces to the
  desktop's 2D Boris step operation for operation (1000-step trace equal to 1e-12).
- **Substeps** (override 4): every substep is at most T/80, with T = 2 pi m / (|q| |B|) and |B| including the wires'
  own field at the particle, so the smallest local period wins. The desktop's charge-distance and acceleration caps
  are kept. Boris keeps the radius to within 0.1 percent and lags in phase by about 80 (w dt)^3 / 12, roughly 3e-3 rad per orbit at
  T/80, which the eye cannot see.
- **Helix:** in a uniform B, radius = m v_perp / (|q| B) and pitch = |v_par| T. The pitch uses |v_par|, so a particle
  launched down the field has the same pitch as one launched up it. Measured after one integrated period: the z
  advance equals the formula to 1e-9.
- **Wires steer:** a +q moving parallel to +I is pulled toward the wire; antiparallel is pushed away; an electron is
  the opposite. In flat rules this does not happen at all (the desktop rule: a wire's B lies in the page, so for
  in-page motion it pushes straight out of the page, and the flat view ignores that). 3D rules show it.
- **Speed and energy:** "A magnetic force is always perpendicular to the motion, so it never changes the speed. An
  electric field can speed a particle up or slow it down." This sentence is on the readout board's Note page in
  Circles, Selector and Sandbox.
- **Uniform B fills the volume (3D rules):** the uniform B slider value applies everywhere on the bench, at every height, so
  helices stay tall enough to inspect. "In 3D rules, the uniform B fills the whole bench volume. The magnet is a schematic
  picture." is on the Note page next to "3D rules: a +q moving along +I is pulled toward the wire. Moving against +I, it is
  pushed away. Electrons do the opposite. Motion along B makes a helix."
- **Rules switch:** Flat and 3D rules never mix. Switching resets the particle at the launch point. Flat rules in VR
  run the desktop integrator unchanged. The only addition is that a frame that hits its 1500-substep cap carries the
  unfinished time into the next frame, so slow headsets never lose time.

## 4. The ghost right hand (override 2)

The pose is locked: **index along v, middle along B, thumb along F for a positive charge.**

- The frame is index = unit(v), thumb = unit(v x B), middle = thumb x index (the part of B square to v, so the hand
  stays a hand). The mesh basis (index, middle, index x middle) always has determinant +1.
- **Electrons:** the hand is the same right hand in the same pose. Only the force arrow reverses. The tag reads
  "Use the right-hand rule as for a positive charge, then reverse the force direction." The hand is never mirrored
  (no `scale.x = -1` anywhere, enforced by a source test).
- **Wrong hand** (View > Wrong hand): a separately built left-hand mesh with its thumb on the other side shows that
  the left hand gives the opposite answer. It is its own geometry with outward faces, not a mirrored right hand.
- **v nearly parallel to B:** v x B is tiny, so the hand and the force arrow hide under 5 degrees and show again
  above 6 degrees (hysteresis, no flicker).
- **Wires:** the curl hand grips the rod with its thumb along the current. At 100 random points its finger direction
  matches the desktop's B direction to 1e-9.
- **Particle choice** (override 1): Circles and Selector offer proton and alpha only, as on the desktop. The electron
  (and its reversed force) appears only in Sandbox. A shared link or URL that asks for an electron in Circles is
  ignored.

## 5. Potential landscape

The slice card shows the desktop's equipotentials at height z (the same contour code). The optional landscape lifts
the card into a height map of V, with "Height is potential, clamped near the charges": the height is V / 1500 V,
clamped to -1..1, because V goes to infinity at a point charge. Clamping is for display only and readouts use the
true V.

## 6. Field lines, vectors and budgets

- E lines per charge = clamp(round(6 |q| / nC), 4, 48), exactly the desktop's count. 3D rules seed them on a
  Fibonacci sphere, and flat rules use the desktop's in-plane lines. When the ribbon budget is tight, lines are
  thinned (every k-th point, both ends kept). No line is ever dropped.
- Vector arrows use the desktop's logarithmic `arrowLen` rule (now exported from `emfields-render.js`). "Arrow
  length is not to scale" stays on the bench.
- Quest budgets: at most 90 draw calls, 100k triangles, 8,000 ribbon vertices and 600 arrows. A fallback ladder
  thins lines, the grid and the trail after 60 slow frames.

## 7. What is schematic

- The pole pieces and coils are a picture of an electromagnet, not a field solver: B between them is the uniform
  slider value.
- Particle beads and charge spheres are drawn far larger than real particles.
- Arrow lengths are logarithmic, not proportional.

## 8. Tests

| File | Covers |
| --- | --- |
| `tests/emfields-3d.test.mjs` | z = 0 parity (E, V, wire B, Lorentz, 1000 Boris steps), tilted-wire formula, zero guard, speed conservation, T/80 cap with wires, helix pitch, parallel threshold, wire steering, line counts, slice grid, landscape clamp |
| `tests/ev-core.test.mjs` | trace equivalence against the original desktop code from origin/main (60 random sessions x 80 ops, state and readouts identical), limits 8 and 6, particle restriction, sliders, share hash, VR carry, 3D parity at zero tilt, exact wording |
| `tests/ev-vr-units.test.mjs` | right-hand frame, electron reversal, wrong hand, wire curl, hand meshes not mirrored, scene map determinant, poles, budgets, knob twist, console and board layout |
| `tests/study-vr-filter.test.mjs` | the gallery's VR filter now lists eight modules, including em-fields |
| `tests/em-fields-vr-browser.py` | headless Chrome: desktop and phone pages unchanged, 28 `?xrsim=1` scenes, budgets, clipped text, interaction, 5x exit and re-entry with no GPU growth |
