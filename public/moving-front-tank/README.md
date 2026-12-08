# Moving-Front Tank: model and assumptions

Status: built 2026-12-07, waiting for Tesla's physics check. Page: `study-moving-front-tank.html`.

## Apparatus
Matches the plan's isometric drawings (gravity-fed cold front tank and warm front tank).

- Tank: 100 cm long, 10 cm wide, 30 cm glass, filled to 28 cm (the spill line).
- Reservoir: 16 L of dyed water on a stand above the feed end. A valve sets the inflow rate Q.
- Cold front mode: cold, blue-dyed water at 10 C enters through a low port into a tank of warm water.
- Warm front mode: warm, red-dyed water enters through a high port into a tank of cold water at 10 C.
- Spill line: at the top of the far end, both modes, into a 16 L catch bucket.

## Model
This is a 2D vertical slice, assumed uniform across the tank's width. Shapes are drawn from a gravity-current model. It is not a Navier-Stokes simulation. `mft-model.js` holds every number, and `tests/moving-front-tank.test.mjs` checks them.

1. Density, from Tanaka et al. (2001) for pure water, 0 to 40 C:
   rho(T) = 999.97495 [1 - (T - 3.983035)^2 (T + 301.797) / (522528.9 (T + 69.34881))] kg/m^3.
   The cold water is fixed at 10 C, and the warm water is 10 C + dT, with dT from 4 to 30 C.
   For example, dT = 15 C gives rho = 999.70 vs 997.05 kg/m^3, so drho = 2.66 kg/m^3.
   The readout uses the full equation of state, not one thermal expansion coefficient. Over 10 to 25 C the mean alpha is about 1.8e-4 per K.
2. Reduced gravity: g' = g drho / rho_mean, with g = 9.81 m/s^2. At dT = 15 C, g' = 2.61 cm/s^2.
3. Continuity: the inflow per unit width is q = Q / W. Q runs from 0.05 to 0.50 L/s, so q runs from 5 to 50 cm^2/s.
   The tank is brim full and the water is incompressible, so the spill line passes exactly Q.
4. Front condition: U = Fr sqrt(g' h). Fr comes from Huppert & Simpson (1980, J. Fluid Mech. 99, 785):
   Fr = 1.19 for a = h/D < 0.075, and Fr = 0.5 a^(-1/3) for larger a. Here D is the 28 cm water depth.
5. Constant-flux current: everything fed in stays in the current behind the front, so q = U h.
   Combined with step 4, this gives h and U (solved by bisection). At fixed Q, U grows like g'^(1/3). Raising dT therefore speeds up the front, and h thins like g'^(-1/3).
   Default (dT 15 C, Q 0.25 L/s): h = 7.3 cm, sqrt(g'h) = 4.37 cm/s, U = 3.42 cm/s, Fr = 0.78. The front takes 29 s to cross 1 m.
6. Half-depth limit: no free gravity current is deeper than D/2 (Benjamin 1968). If even h = D/2 cannot carry q, the page holds h = D/2 and sets U = q/h. The readout then says "pushed by inflow", because the inflow, not buoyancy alone, sets the speed. This happens only for small dT with a wide-open valve, for example dT 4 C with Q at 0.25 L/s or more.
7. Valve shut mid-run: inflow and spill stop. The current keeps spreading as a fixed-volume current, using the same front condition with h equal to its mean depth (area / x_f).

## Shapes (stylized; please check)
- **Cold front.** The body's mean depth is A / x_f, where A = V_in / W is the fed-in area, so the drawn area equals what went in (tested to within 6%).
  - The head is about 1.2 h tall, with a steep, blunt, elliptical nose.
  - The nose rides slightly above the floor: about 0.1 of the head height, the raised nose of a current on a no-slip floor.
  - Kelvin-Helmholtz billows about 1.3 head heights long trail the head and drift backward relative to it. A thin dye-mixing band thickens behind the head.
- **Warm front.** The warm water forms a long wedge: about 2 A / x_f thick at the feed end, thinning to a low, rounded nose. There is no raised nose, because the top of the tank acts as a free-slip lid. The area is again A.
  - **Flag for Tesla:** in a real water tank with the same drho and Q, a warm surface current is close to a mirror image of the cold bottom current. It moves at the same speed and still has a head, though a lower one with no raised nose.
  - The long, shallow wedge is drawn on purpose to match the lesson's drawing and the atmospheric picture, where surface friction holds back the retreating cold air. The page uses the same front speed for both modes, so it does not claim warm fronts move slower.
- After the front reaches the far wall:
  - **Cold mode:** the head runs up the wall and a bore travels back. The later inflow thickens the floor layer, and warm water keeps spilling.
  - **Warm mode:** the warm water reaches the top spill line and leaves, so the wedge stops growing and flattens a little. The spill and the bucket change from cold to warm water.
- Mixing at the interface is drawn with a noise texture. It is not a computed field.

## What the spill line carries
The spill line is at the top of the far end, so it always takes the top water there:
- **Cold front mode:** displaced warm water. Cold water would reach the spill only if the cold layer filled the tank to 28 cm, which needs 28 L, more than the 16 L reservoir holds.
- **Warm front mode:** displaced cold water until the warm front reaches the far wall, then warm water.

## Not modelled
- The reservoir's head falling as it drains. Q is held at the valve setting, as if the reservoir were large or kept at a constant level.
- Inflow momentum or jet mixing at the port.
- Viscous slowing at very low flow.
- Heat exchange between the two waters.
- Sidewall friction.

## Controls
- Mode, temperature difference, valve or inflow rate, speed (1x, 2x, 4x), Replay (same settings and prediction; the valve opens by itself), and Reset (clears the prediction).
- The valve stays locked until the student taps the tank to predict where the new water will go. The marker stays up during the run, and the result card compares it with the outcome: low, middle or high, judged on the height of the tap.
- Recording: the Record button or the H key hides the controls. The prompt or result line and a small caption stay on (C hides both). V cycles the camera views (wide, tank, three-quarter).
- URL options for scripted takes: `?mode=warm&dT=20&Q=0.3&speed=2&view=tank&rec=1&cap=0&labels=0&pred=0.5,0.05&open=1`.
- Headset (Quest browser): Enter VR places a real-size tank on a table about 0.9 m in front of you, with a control panel on the right. Point a controller or a pinching hand and pull the trigger or pinch: on the panel to press buttons, or on the tank to place the prediction. B or Y hides the panel.
