# Plate Tectonics VR: science claims for Tesla

Living Museum Geology Diorama (`public/plate-tectonics/vr/`). The VR scene reuses `pt-model.js` unchanged; every outcome
(boundary type, sinking side, features, fault stress) comes from the same model as the screen version, through `pv-core.js`.
Geometry rules live in `pv-geom.js` and are tested in `tests/pv-geom.test.mjs`.

## Vertical scale

- Below sea level is true scale: 0.0005 m per km, so 700 km is 0.35 m. The specimen bottom sits at -0.38 m, so the 700 km
  ruler tick fits. Every depth on the ruler, the legend and the foci is measured from sea level.
- Only height above sea level is stretched (mountains, volcanoes, islands), and the scale plaque says so.

## The 7 Tesla Science Pre-Check Overrides

1. Slab dip is locked at 30 degrees (`SLAB_DIP_DEG = 30`). It matches claim 8: 200 km of slab reaches 100 km depth, and that
   is where the volcano appears.
2. The slab, foci, megathrust band and volcanic or island arc all mirror with `outcome().subducting`: ocean under land, land
   with ocean on the right, and ocean-ocean (older, denser plate) all sink on the side the model says.
3. The specimen extends at least 0.35 m below sea level for the 700 km scale, with depths read from sea level on the true scale.
4. Plates are full lithosphere: oceanic 80 km, continental 150 km, with crust shown as a thin top band. The sinking slab is
   80 km thick oceanic lithosphere.
5. The asthenosphere is solid rock that flows slowly (opaque, labeled). The hotspot plume is a narrow column of solid rock;
   the only melt is a small pocket at its top, under the plate.
6. Mantle-flow ribbons move at one constant slow speed, are open paths (no closed conveyor loops), and never read the plate
   drag rate. An optional placard says: "Heavy sinking plates pull themselves down. This pull is the main force moving plates."
7. Exact wording:
   - Flattening: "Some sinking plates flatten out near 660 km deep. Others sink deeper."
   - Megathrust: "Megathrust: about 10 to 50 km deep"
   - Foci: "Most earthquakes here happen inside the cold sinking plate."
   - Legend title: "Earthquake depth" (shallow 0 to 70 km, intermediate 70 to 300 km, deep 300 to 700 km)

## Earthquake foci

- Subduction foci sit inside the cold slab (2 to 10 km below its top surface), down to 700 km, never deeper. Megathrust foci
  sit on the plate contact, 10 to 50 km deep.
- Ridges and rifts: shallow, under the crest. Transforms: 2 to 15 km along the fault. Collisions: shallow, spread under the range.
- Foci are deterministic and only ever added as time runs, so scrubbing back and forth never makes them jump.

## Kept from the screen version

Boundary blurbs, the mantle note, the fault stress and quake count, the prediction game, medals and the Pangaea fossil puzzle
all come from the shared model and core, with the same wording.
