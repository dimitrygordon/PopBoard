# Gravity Well Sandbox: asset contract v1 (Angelo: models, Leo: look and palette)

Until files land, the page draws procedural placeholders at exactly these sizes (`gw-config.js`, `gw-scene.js`).
Drop deliveries in `/workspace/angelo/gravity-well/<asset>/`; we copy them to `public/gravity-well/models/` and list
the key in `SHIPPED` in `gw-config.js`, so a missing file never 404s.

## Format (every asset)

* glTF 2.0 binary (.glb), metres, Y up, -Z forward. Origin at the sphere centre for suns and marbles, at the base
  centre (floor contact) for props.
* EXT_meshopt_compression, textures as WebP (EXT_texture_webp). One material per asset; Saturn gets two (body, ring).
* No baked text anywhere. Name labels are drawn in code from `gw-strings.js`.
* Budget: the whole scene under 150k triangles and under 12 MB of textures. Each marble under 400 KB, each sun under 600 KB.
* Colliders: a child named `collider_sphere` (marbles, suns) or `collider_box` / `collider_cylinder` (props). Invisible;
  only their transform and size are read.
* Press points: props a hand pokes carry a `hit_<asset>` empty at the surface to press.

## The sheet (code, not an asset)

* A 1.6 m diameter disc (radius 0.8 m), rim at Y 0.95 m, centre 0.95 m in front of the player (Z -0.95).
* The well is a scaled -1/r, up to about 0.30 m deep with the heavy sun (0.36 m nudged all the way), flat floor under the
  sun. The sun sits in the well, sphere bottom on the well floor.
* Glowing grid drawn in the shader. Leo: grid colour, line weight, rim glow and base tone are `LOOK` in `gw-config.js`.

## Suns (3), on the stand

| Node | Name label | Look | Diameter | play_mass |
|---|---|---|---|---|
| `sun_light` | Red Dwarf | deep orange-red, mottled | 18 cm | 0.5 |
| `sun_medium` | Yellow Star | warm yellow, granulated | 24 cm | 1 |
| `sun_heavy` | White Star | faintly bluish-white, bright limb | 30 cm | 2 |

* Emissive only (unlit look is fine; the code adds a corona sprite and a point light in the sun colour).
* extras: `{ "body": "red_dwarf" | "yellow_star" | "white_star", "play_mass": 0.5 | 1 | 2, "radius_m": 0.09 | 0.12 | 0.15 }`.

## Sun stand

* `sun_stand.glb`: a pedestal, top at Y 0.95 m, about 0.40 x 1.08 m, three cradles in a row along Z, 0.36 m apart.
* Empties `stand_slot_light`, `stand_slot_medium`, `stand_slot_heavy` at each cradle's contact point.
* Sits to the player's left at about X -1.14, Z -0.62.

## Marbles (8), smallest first

| Node | Name label | Diameter | real_mass_earths | Look notes |
|---|---|---|---|---|
| `marble_pluto` | Pluto | 1.4 cm | 0.0022 | tan, pale heart |
| `marble_moon` | Moon | 1.7 cm | 0.0123 | grey, maria, craters |
| `marble_mercury` | Mercury | 2.0 cm | 0.0553 | brown-grey, cratered |
| `marble_mars` | Mars | 2.4 cm | 0.107 | rust, dark plains, polar caps |
| `marble_earth` | Earth | 2.9 cm | 1.0 | oceans, land, clouds, caps |
| `marble_neptune` | Neptune | 3.6 cm | 17.15 | deep blue bands, dark spot |
| `marble_saturn` | Saturn | 4.5 cm | 95.16 | pale gold bands, alpha ring (2 materials) |
| `marble_jupiter` | Jupiter | 5.5 cm | 317.8 | cream and brown belts, red spot |

* Each has a `collider_sphere` child and extras `{ "body": "<id>", "radius_m": <m>, "real_mass_earths": <n> }`.
* Saturn's ring: inner 1.25 R, outer 2.2 R, tilted about 27 degrees, alpha-blended (alpha mask with soft edges is fine).
* The sim ignores marble mass; size and look are the only differences students feel.
* One `marbles.glb` with eight root nodes, or eight files; either works.

## Props on the side pedestal (player's right, top at Y 0.95 m)

The original contract asked for a 0.58 x 0.70 m pedestal at about X 1.12, Z -0.6, with the sun stand on the left. Angelo
delivered `side_pedestal` (about 1.52 x 0.66 m, origin at the floor centre) with empties `pedestal_slot_sun_stand`,
`pedestal_slot_tray`, `pedestal_slot_glow_toggle`, `pedestal_slot_reset_control` and `pedestal_slot_catch_bin`. The
shipped layout places that bench on the right and seats the sun stand on `pedestal_slot_sun_stand` (a layout change from
the left-hand stand). Procedural placeholders still use the original split layout if a load fails.

| Node | Size | Notes |
|---|---|---|
| `side_pedestal` | about 1.52 x 0.66 m, top Y 0.95 | `pedestal_slot_*` empties for the stand, tray, buttons and bin |
| `tray` | about 50 x 15 cm, 3 cm tall | 8 empties `slot_pluto`, `slot_moon`, `slot_mercury`, `slot_mars`, `slot_earth`, `slot_neptune`, `slot_saturn`, `slot_jupiter`, left to right in size order; `collider_box` |
| `glow_toggle` (was `wedge_button`) | about 9 cm cap | a physical push button; fan icon, no text; poke point `hit_glow` (was `hit_wedge_button`); nodes `glow_button` and `glow_travel` (8 mm press); glows when on (code drives emissive) |
| `reset_control` | about 9 cm cap | push button with a circular-arrow shape; `hit_reset`; nodes `reset_button` and `reset_travel` (4 mm press) |
| `catch_bin` | about 20 cm across | open cup; a marble released over `hit_bin` (the mouth) is deleted; the solid collider is a box of the outer bounds, not a `collider_cylinder` |


## As delivered (Angelo), vs the sizes in the table above

The contract diameters stay in `MARBLES`. Shipped extras.radius_m differ for some bodies, and the running sim uses those
radii for seating when the GLB is in `SHIPPED` (it does not rewrite the contract table or the files):

* Moon 1.7 to 1.6 cm, Mercury 2.0 to 1.8, Mars 2.4 to 2.2, Earth 2.9 to 3.0, Saturn 4.5 to 4.2. Pluto 1.4, Neptune 3.6
  and Jupiter 5.5 match. Masses match. Sun body ids, radii and play_mass already match (`red_dwarf` / `yellow_star` /
  `white_star`).
* Node names on the marble files are `pluto`, `moon`, ... (not `marble_pluto`). Saturn's ring is a child `saturn_ring`;
  the collider is on the sphere only. Authored ring radii are about 1.11 R inner and 2.27 R outer (contract 1.25 / 2.2).
* Eight marble files, not one `marbles_meshopt.glb`. The wedge control file is `glow_toggle_meshopt.glb`.
* `stand_slot_*` empties sit at the seated sun centre; after the sun-stand swap their Y values follow the authored cups
  (not a single shared deck height).
* Suns are self-luminous: black base color, with colour, granulation and limb darkening in a 2048 emissive map
  (`emissiveStrength` 5.0 / 5.5 / 4.5). The bright face is glTF +Z; the running sandbox yaws and pitches each sun mesh
  toward the camera so the baked limb reads correctly as students walk around, without rotating the collider or the name
  label. The stand is a stepped block about 0.92 x 0.50 x 0.168 m; slot centres are read from the file empties, not hardcoded.

## Leo: look and palette

* Placeholder palette is `LOOK` in `gw-config.js`: near-black navy room, deep blue sheet, cyan grid and rim, fans that
  alternate light then dark of one gold hue (colour-blind safe), with 1.5 mm bright radial edge lines. Per-body trail
  colours live in the `TRAIL_TINT` table in `gw-config.js` (Leo's values; do not scatter them).
* Wanted: a grid and rim treatment that reads as "rubber sheet" in a headset at arm's length, a fan palette that stays
  readable on top of the grid, and label styling (currently a dark pill, light text).
* Constraints: no numbers or text other than object names; nothing that looks like a readout, meter or scale.
