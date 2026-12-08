# Moving-Front Tank: model and assumptions

Status: physics checked by Tesla on PR #228; this revision adds the single mid-depth port, the entry plume, the filling box, the mirrored warm current with an Atmosphere view, and vertical exaggeration. Page: `study-moving-front-tank.html`.

## Apparatus
Matches the plan's isometric drawings, with one change: **one** feed port, at mid-depth (14 cm) on the left wall, used in both models. The port gives nothing away, so density alone decides where the water goes.

- Tank: 100 cm long, 10 cm wide, 30 cm glass, filled to 28 cm (the spill line).
- Reservoir: **40 L** of dyed water on a stand above the feed end (0.34 x 0.34 x 0.346 m). It is labelled in the scene and the readouts. 16 L could only average 16 cm of depth over the tank, and 28 L fills the tank, so 40 L lets the cold layer fill it.
- Valve on the feed pipe, then the pipe runs down to the port and a short way into the tank.
- Cold-front model: cold, blue-dyed water at 10 C enters a tank of warm water.
- Warm-front model: warm, red-dyed water enters a tank of cold water at 10 C.
- Spill line at the top of the far end, both models, into a 40 L catch bucket.

## Model
2D vertical slice, assumed uniform across the tank's width. Shapes are drawn from a gravity-current model, not from a Navier-Stokes solve. `mft-model.js` holds every number and `tests/moving-front-tank.test.mjs` checks them.

1. **Density** (Tanaka et al. 2001, pure water): rho(T) = 999.97495 [1 - (T - 3.983035)^2 (T + 301.797) / (522528.9 (T + 69.34881))] kg/m^3. Cold water is 10 C, warm water is 10 C + dT, with dT from 4 to 30 C. Default dT = 7 C: rho = 999.70 and 998.78 kg/m^3, drho = 0.93 kg/m^3. The readout uses the full equation, not one thermal expansion coefficient (mean alpha is about 1.3e-4 per K over 10 to 17 C).
2. **Reduced gravity:** g' = g drho / rho_mean, g = 9.81 m/s^2. Default g' = 0.91 cm/s^2.
3. **Continuity:** inflow per unit width q = Q / W. Q runs from 0.05 to 0.50 L/s, so q runs from 5 to 50 cm^2/s. The tank is brim full and the water incompressible, so the spill line passes exactly Q.
4. **Front condition:** U = Fr sqrt(g'_eff h), with Fr = 1.19 for a = h/D < 0.075 and Fr = 0.5 a^(-1/3) above it (Huppert & Simpson 1980, J. Fluid Mech. 99, 785). D = 28 cm.
5. **Constant flux:** q_eff = U h, so what is fed in fills the current behind the front. Here q_eff = m q and g'_eff = g'/m, with m the port mixing factor (item 8; m = 1 by default).

### Scaling (derivation)
Put Fr = 0.5 (h/D)^(-1/3) into q_eff = Fr sqrt(g'_eff h) h:

    q_eff = 0.5 D^(1/3) g'_eff^(1/2) h^(7/6)
    h = (2 q_eff / (D^(1/3) g'_eff^(1/2)))^(6/7)  ~  q_eff^(6/7) g'_eff^(-3/7)
    U = q_eff / h  ~  q_eff^(1/7) g'_eff^(3/7)

So **at the default setting (h/D = 0.41 > 0.075) U scales like g'^(3/7)**, not g'^(1/3). The g'^(1/3) law only holds when Fr is constant, which needs h/D < 0.075 (low flow, large dT):

    q_eff = 1.19 g'_eff^(1/2) h^(3/2)  ->  h = (q_eff^2 / (1.19^2 g'_eff))^(1/3)  ~  (q^2/g')^(1/3),  U ~ g'^(1/3)

The tests check both exponents numerically (3/7 between 6 and 8 C at 0.25 L/s, 1/3 between 18 and 22 C at 0.05 L/s) and h ~ q^(6/7).

### Defaults and the cap
Default dT 7 C, Q 0.25 L/s, tank 100 x 10 x 28 cm: **h = 11.5 cm, sqrt(g'h) = 3.23 cm/s, U = 2.17 cm/s, Fr = 0.67, and 46 s to cross 1 m.** The thicker, slower current comes from the low dT: h ~ g'^(-3/7), U ~ g'^(3/7), with no change to the tank or the flux.

No free gravity current is deeper than D/2 = 14 cm (Benjamin 1968). If even h = D/2 cannot carry q_eff, the page holds h = D/2 and sets U = q_eff/h, and the readout says **"pushed by inflow"**. The cap binds at Q of about 0.28 L/s at 6 C, 0.31 L/s at 7 C and 0.34 L/s at 8 C (tested).

### Entry plume at the mid-depth port (note for Tesla)
The model's h and U describe the current once it has formed on the floor or under the surface. Water leaving a mid-depth port first has to get there:

- Cold water is denser than its surroundings, so it **sinks** as a line plume from y = D/2; warm water **rises** as one. Both travel D/2 = 14 cm.
- Plume speed w = 1.6 B^(1/3), with B = q g' the buoyancy flux per unit width (order of magnitude from Lee & Emmons 1961). At the defaults B = 2.3e-5 m^3/s^3, w = 4.5 cm/s, so the transition takes **about 3.1 s** (2.9 to 3.3 s over 6 to 8 C).
- The page animates a narrow plume that widens as it goes. At 3.1 s it "collapses" into the gravity current. The water fed in so far forms a first slug of mean depth h at the left wall (about 7 cm long at the defaults), and the front then moves at U. The slug's head start about cancels the 3 s delay: the front still reaches the far wall about 46 s after the valve opens (3.1 s plume, then (1 - 0.067) m at 2.17 cm/s).
- **Entrainment.** A line plume entrains ambient water over its fall. With a top-hat entrainment coefficient alpha = 0.1 (volume flux grows by 2 alpha w per unit height) the estimate is m = 1 + 0.32 B^(1/3) (D/2) / q, about **1.5 at the defaults**. Mixing is modelled with a factor m: the effective flux is m q, g' is divided by m (so the buoyancy flux q g' is conserved), and the dye is paler by 1/m. A larger m thickens the current (h ~ m^(9/7)).
- **Default m = 1, shown with the caption "Shape assumes little mixing at the port."** Reason: the estimate above is only an order of magnitude, and with m = 1.3 or more the default current hits the half-depth cap, which would hide the thicker, slower current that the verified defaults describe. A real tank with a bare mid-depth port will mix more than m = 1 suggests, so the dye would be paler and the current somewhat thicker. `?mix=1.5` shows that case (m from 1 to 2); the caption then reads "Port mixing m = 1.50: ...".
- Not modelled: the jet momentum of the inflow, and the plume bending toward the wall it leaves.

### Filling box (cold-front model only)
After the front reaches the far wall (about 46 s at the defaults) the run goes on. Fed-in fluid piles up behind the current, the layer deepens uniformly (volume conservation: depth = m V_in / (W L)) and the spill line removes the upper, warm water. Once that starts the page captions it "a cold air mass piling up, no longer a moving front." 28 L of cold water fills the tank, which at 0.25 L/s takes about 112 s. After that, cold water reaches the spill line and leaves. The 40 L reservoir empties at 160 s.

**Warm-front model: the layer does not deepen**, because the spill line is at the top and takes the warm water straight out. This is a limit of the apparatus (a tank with the spill at the bottom would make the warm layer pile up), not a difference between warm and cold fronts. The page says so with a caption.

## Shapes (stylized; please check)
- **Cold-front model.** The body's mean depth is A / x_f, where A = m V_in / W is the current-fluid area, so the drawn area equals what went in (tested to within 6%).
  - The head is about 1.2 h tall with a steep, blunt, elliptical nose, slightly raised off the floor (about 0.1 head heights, the raised nose of a current on a no-slip floor).
  - Billows about 1.3 head heights long trail the head and drift back relative to it.
  - After the far wall: the head runs up the wall and a bore travels back.
- **Warm-front model, tank view (default).** The mirror image of the cold current, with the same model: the same h, U and head shape, spreading across the top, without a raised nose because the top is a free surface. A real tank with the same drho and Q behaves like this.
- **Atmosphere view.** A toggle that smoothly morphs (1.5 s) the warm shape into a long gentle wedge: thick at the feed end, thinning to a low rounded nose, with the same area. The morph blends the two thickness profiles. It changes only the drawing. It does **not** change the front speed, and it is **not** done with viscosity. The caption: "In the atmosphere, friction near the ground and Earth's spin keep the warm front at a very gentle slope." The warm-front shape difference is in this view only. Switch it on with the button, with A, in the headset, or with `?atmo=1`.
- **Mixing texture.** Mixing at the interface is drawn with a noise texture for looks. It is not a computed or measured field, and the page does not present it as data.

## What the spill line carries
It sits at the top of the far end, so it takes the top water there:
- **Cold-front model:** displaced warm water, until the cold layer has filled the tank (about 112 s at the defaults), then cold water.
- **Warm-front model:** displaced cold water until the warm front reaches the far wall, then warm water.

## Real fronts
The info line "Real fronts: both air masses are moving, and cold fronts usually travel faster than warm fronts. Tank speeds are not real front speeds." is shown in both models, in recording mode too, unless C hides captions. In the tank, only the incoming water moves and the tank water is pushed ahead of it.

## Vertical exaggeration
The Vertical exaggeration button (1x, 3x, 5x), the E key and `?exag=3` redraw the tank f times taller relative to its length (width scaled by 1/sqrt(f), height by sqrt(f)), like a weather cross-section. The reservoir, valve and bucket stay put and the pipes re-route. The label "Vertical exaggeration 3x" is drawn **in the 3D scene** above the tank whenever the factor is not 1x, so it shows in recording mode, with captions hidden, and in a headset. The model does not change, and no viscosity or other physics is used to fake a shape.

## Not modelled
- The reservoir's head falling as it drains (Q is held at the valve setting, as if the reservoir were large).
- Jet momentum at the port, viscous slowing at very low flow, heat exchange between the waters, sidewall friction.

## Controls
- Cold-front model or Warm-front model, temperature difference, valve or inflow rate, speed (1x, 2x, 4x, 8x), Atmosphere view (warm model), Vertical exaggeration, Replay (same settings and prediction; the valve opens by itself) and Reset (clears the prediction).
- The valve stays locked until the student taps the tank to predict where the new water will go: up, down or straight across. The marker stays up during the run, and the result line compares it with the outcome. The prompts and the result line stay neutral about the answer.
- Recording: the Record button or the H key hides the controls. The prompt or result line, the info line, the captions and a status line stay on (C hides them). V cycles the camera views (wide, tank, three-quarter).
- URL options for scripted takes: `?mode=warm&dT=8&Q=0.25&mix=1&speed=4&view=tank&rec=1&cap=0&labels=0&atmo=1&exag=3&pred=0.5,0.05&open=1`.
- Headset (Quest browser): Enter VR places a real-size tank on a table about 0.9 m in front of you with a control panel on the right. Point a controller or a pinching hand and pull the trigger or pinch, on the panel to press buttons, or on the tank to place the prediction. B or Y hides the panel.
