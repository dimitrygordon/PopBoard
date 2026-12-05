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

## Props on the side pedestal (player's right, about X 1.12, Z -0.6, top at Y 0.95 m)

| Node | Size | Notes |
|---|---|---|
| `pedestal` | 0.58 x 0.70 m top | holds the four props below |
| `tray` | about 50 x 15 cm, 3 cm tall | 8 empties `slot_pluto`, `slot_moon`, `slot_mercury`, `slot_mars`, `slot_earth`, `slot_neptune`, `slot_saturn`, `slot_jupiter`, left to right in size order, 6.25 cm apart; `collider_box` |
| `wedge_button` | about 9 cm cap | a physical push button or lever; fan icon shape modelled or as texture (no text); `hit_wedge_button`; glows when on (code drives emissive) |
| `reset` | about 9 cm cap | push button or lever with a circular-arrow shape; `hit_reset` |
| `catch_bin` | about 20 cm across, 12 cm tall | open cup; a marble released over it is deleted; `collider_cylinder` |

## Leo: look and palette

* Placeholder palette is `LOOK` in `gw-config.js`: near-black navy room, deep blue sheet, cyan grid and rim, fans that
  alternate light then dark of one gold hue (colour-blind safe), with 1.5 mm bright radial edge lines. Per-body trail
  colours live in the `TRAIL_TINT` table in `gw-config.js` (Leo's values; do not scatter them).
* Wanted: a grid and rim treatment that reads as "rubber sheet" in a headset at arm's length, a fan palette that stays
  readable on top of the grid, and label styling (currently a dark pill, light text).
* Constraints: no numbers or text other than object names; nothing that looks like a readout, meter or scale.
