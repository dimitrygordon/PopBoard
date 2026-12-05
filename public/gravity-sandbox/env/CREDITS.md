# World environment credits

Everything is CC0, public domain or made here. No Fab/Megascans/Sketchfab content used. No paid assets or APIs.

- Kloofendal 48d Partly Cloudy (Pure Sky) (Poly Haven, CC0 1.0 (Poly Haven)), by Greg Zaal, Jarod Guest: earth (sky, tree-bake lighting). https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky
- Moon 01 (Poly Haven, CC0 1.0 (Poly Haven)), by Greg Zaal, Rico Cilliers, Jenelle van Heerden, Dario Barresi: moon ground. https://polyhaven.com/a/moon_01
- Moon Rock 01 (Poly Haven, CC0 1.0 (Poly Haven)), by Greg Zaal, Rico Cilliers, Jenelle van Heerden, Dario Barresi: moon rocks. https://polyhaven.com/a/moon_rock_01
- Moon Rock 03 (Poly Haven, CC0 1.0 (Poly Haven)), by Greg Zaal, Rico Cilliers, Jenelle van Heerden: moon, earth rocks. https://polyhaven.com/a/moon_rock_03
- Moon Rock 06 (Poly Haven, CC0 1.0 (Poly Haven)), by Greg Zaal, Jenelle van Heerden, Rico Cilliers: moon, mars rocks. https://polyhaven.com/a/moon_rock_06
- Moon Rock 07 (Poly Haven, CC0 1.0 (Poly Haven)), by Greg Zaal, Rico Cilliers, Jenelle van Heerden: moon rocks. https://polyhaven.com/a/moon_rock_07
- Namaqualand Boulder 02 (Poly Haven, CC0 1.0 (Poly Haven)), by Greg Zaal, Rico Cilliers: earth, mars rocks. https://polyhaven.com/a/namaqualand_boulder_02
- Namaqualand Boulder 04 (Poly Haven, CC0 1.0 (Poly Haven)), by Jenelle van Heerden: earth, mars rocks. https://polyhaven.com/a/namaqualand_boulder_04
- Rock 07 (Poly Haven, CC0 1.0 (Poly Haven)), by Jenelle van Heerden: earth, mars rocks. https://polyhaven.com/a/rock_07
- Island Tree 02 (Poly Haven, CC0 1.0 (Poly Haven)), by Rob Tuytel, Rico Cilliers: earth tree line. https://polyhaven.com/a/island_tree_02
- Jacaranda Tree (Poly Haven, CC0 1.0 (Poly Haven)), by Rob Tuytel, Rico Cilliers: earth tree line. https://polyhaven.com/a/jacaranda_tree
- Terrain Red 01 (Poly Haven, CC0 1.0 (Poly Haven)), by Rob Tuytel: mars ground. https://polyhaven.com/a/terrain_red_01
- Metal Plate (Poly Haven, CC0 1.0 (Poly Haven)), by Rob Tuytel: jupiter deck. https://polyhaven.com/a/metal_plate
- Metal Plate 02 (Poly Haven, CC0 1.0 (Poly Haven)), by Rob Tuytel: jupiter frame/railings. https://polyhaven.com/a/metal_plate_02
- Grass 004 (ambientCG, CC0 1.0 (ambientCG)), by ambientCG (Lennart Demes): earth ground. https://ambientcg.com/view?id=Grass004
- Ground 054 (ambientCG, CC0 1.0 (ambientCG)), by ambientCG (Lennart Demes): mars ground. https://ambientcg.com/view?id=Ground054
- Equirectangular Projected Earth for "LARGEST" (Blue Marble Next Generation imagery) (NASA Goddard Scientific Visualization Studio, NASA imagery, public domain under NASA media usage guidelines (credit: NASA/Goddard Space Flight Center Scientific Visualization Studio, Blue Marble data by Reto Stockli, NASA Earth Observatory)), by NASA/GSFC SVS: moon sky, iss sky. https://svs.gsfc.nasa.gov/3615
- Procedural (made for this project) (Angelo / Grok Bot scripts in env/src, Project-owned), by Angelo: all. -
- Earth day map in art/earth_1k.webp: Solar System Scope (INOVE), CC BY 4.0, based on NASA imagery.

## v1.1 environments (Dec 4)
Switched to `env_<world>_v1_1_meshopt.glb` for all five worlds. Mars and ISS skies are `env_mars_sky_v1_1.webp` and `env_iss_sky_v1_1.webp`; Earth, Moon and Jupiter skies are unchanged. Props are v2.1 meshopt+WebP (see Angelo NOTES.md). Assets are CC0 / public domain as listed above, plus Solar System Scope Earth day map (CC BY 4.0) in `art/earth_1k.webp`.

## v1.2 Earth (Dec 4)
Switched Earth to `env_earth_v1_2_meshopt.glb` (photo HDRI tree line, 3 materials, 55k tris) and `env_earth_sky_v1_2.webp`. Sun direction (0.0253, 0.9969, -0.0739) and haze #BFD3E8 from Angelo's NOTES sky_meta. Noon Grass (Poly Haven, CC0 1.0), by Greg Zaal: earth v1.2 sky and horizon. https://polyhaven.com/a/noon_grass
Moon, Mars, Jupiter and ISS stay on the v1.1 files above.

## v1.6 living worlds (Dec 4)
Earth `env_earth_v1_6_meshopt.glb` (86k tris, wind-ready trees and grass, tree-free sky `env_earth_sky_v1_6.webp`), Mars `env_mars_v1_3_meshopt.glb` (sky unchanged), ISS `env_iss_v1_4_meshopt.glb` + `env_iss_sky_v1_4.webp`, Jupiter `env_jupiter_v1_5_meshopt.glb` (deck unchanged) with the animated sky layers `env_jupiter_sky_{far,mid,near}_v1_5.webp`, flow map `env_jupiter_flow_v1_5.png` and the single-pano fallback `env_jupiter_sky_v1_5.webp`. Moon stays `env_moon_v1_1_meshopt.glb`. Rig v2.5 and tray v2.3 are in `../models/`.
New sources, all CC0 and listed in `credits.json`: Poly Haven Bark Brown 01 (https://polyhaven.com/a/bark_brown_01), Poly Haven Leafy Grass (https://polyhaven.com/a/leafy_grass), Poly Haven Noon Grass by Greg Zaal, ambientCG Grass004, Grass007, LeafSet014 and LeafSet017 by Lennart Demes (https://ambientcg.com). Kloofendal 48d Partly Cloudy (Pure Sky) by Greg Zaal and Jarod Guest stays the Earth sky. The Jupiter layers are made here from Blender Cycles volume bakes; NASA/JPL-Caltech/SwRI/MSSS JunoCam imagery was used as a visual reference only, not as a texture. Trees, twig atlas and everything else new in this drop are made for this project.
Superseded files (Earth v1.2, Mars v1.1, ISS v1.1, Jupiter v1.1 and its sky) are removed from this folder.

## v1.8.1 Earth (Dec 4)
Earth switches to `env_earth_v1_8_1_meshopt.glb` (81,219 visible tris: left 43,176 / right 38,555, 2.97 MB) and `env_earth_sky_v1_8_1.webp` (same tree-free kloofendal puresky pixels as v1.6-v1.8, 74 KB). Five materials: `earth_ground`, `earth_far`, `earth_rock`, `wind_bark`, `wind_leaves`. `earth_far` is the hills and far meadow past 91.6 m; the aerial haze is baked into its albedo. COLOR_0 on `wind_*` is real wind data (the v1.6 flat (1,1,1,1) weights are gone). Moon, Mars, ISS, and Jupiter stay on the files listed under v1.6. Sources stay CC0 as in `credits.json`.

## v1.8.2 Earth, v1.3.1 Mars, v1.5 ISS (Dec 5)
Earth switches to `env_earth_v1_8_2_meshopt.glb` (81,169 visible tris: left 43,150 / right 38,531, 3.23 MB). The sky stays `env_earth_sky_v1_8_1.webp` (byte-identical to v1.8.2, same kloofendal puresky as v1.6-v1.8.1). Five materials are unchanged. Near ground gets a grass-blade normal and light value mottling; distant clumps have more varied silhouettes. COLOR_0 on `wind_*` is still the v1.8.1 wind contract.
Mars switches to `env_mars_v1_3_1_meshopt.glb` (87,347 visible tris: left 43,456 / right 43,891, 3.39 MB), sky unchanged at `env_mars_sky_v1_1.webp`. Each half extends 30 m of textured ground past X = 0 so a clip at the seam cuts real ground, not a sky wedge or a flat slab.
ISS switches to `env_iss_v1_5_meshopt.glb` (about 10,990 tris, 0.47 MB) and a new sky `env_iss_sky_v1_5.webp` (larger Earth limb, no stars). Six materials: `iss_glass_unlit`, `iss_light`, `iss_panels`, `iss_trim`, and the new `iss_hull` and `iss_array`. New right-half nodes `iss_right_hull`, `iss_right_array`, and `iss_right_trim` stay at x > 0. Moon and Jupiter stay on the files listed above. Sources stay CC0 as in `credits.json`.

## v1.5.1 ISS seam clearance (Dec 5)
ISS switches to `env_iss_v1_5_1_meshopt.glb` (11,042 visible tris, 0.50 MB) and `env_iss_sky_v1_5_1.webp` (larger Earth limb toward +X, no stars). Seven materials: the v1.5 set plus `iss_radiator`. Exterior hull wraps the cabin only for x > 2, and seam modules stay at |z| >= 2.4, so nothing exterior sits in the cabin or the 4 x 4 m play area. The default camera view matches the v1.4 cabin. Earth, Moon, Mars, and Jupiter stay on the files listed above. Sources stay CC0 as in `credits.json`.

## v2.0 ISS spacewalk (Dec 5)
ISS switches to `env_iss_v2_0_meshopt.glb` (38,094 visible tris: left 912 / right 37,182, 1.61 MB) and `env_iss_sky_v2_0.webp` (NASA SVS 3615 Blue Marble plate, 2048 x 1024, 61 KB). Four materials: `iss_hull`, `iss_array`, `iss_radiator`, `iss_eva`. The Destiny cabin is gone. The student stands on an EVA platform around the existing table (deck top at y = 0, 0.911 m below the table top; rail tops at 0.82 m). The NASA station sits wholly on the ISS half (bbox min [100.207, -6.355, -50.621], max [169.299, 50.373, 66.621]) and is not rotated at runtime. `iss_left_eva` holds the 912-triangle platform overflow past X = 0; half-clip cuts any stray x > 0. v1.5.1 cabin files are removed from this folder. Earth, Moon, Mars, and Jupiter stay on the files listed above. Sources: NASA 3D Resources International Space Station (ISS) (B), NASA SVS 3615 Blue Marble, and maps made here, as in `credits.json`.
