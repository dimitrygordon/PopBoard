# Spaceships assets

Wave 3 batch 5 is live (189 items). The SpaceX batch (3 commercial craft) is on `feat/spaceships-spacex`. Tesla cleared it on Nov 21, 2026, with one optional subtitle wording fix applied. Starman Roadster and the IVA suit are held back while Angelo rebuilds them.

This file is the contract for Angelo's handoff in `/workspace/angelo/spaceships/`. Drop files under `public/spaceships/` using the paths below. The gallery and viewer load `fleet.json` and resolve every asset path relative to that folder. Models are fetched only on the detail page (`study-spaceship.html`). The gallery never loads a GLB or USDZ.

## Pages and deep links

Paths are relative to the site root (for example a local `http://127.0.0.1:PORT/`).

| Page | URL |
|---|---|
| Gallery | `study-spaceships.html` |
| Detail | `study-spaceship.html?id=<id>` |

Example: `study-spaceship.html?id=voyager`. Unknown ids show a not-found state and a link back to the gallery. Query keys forwarded by `board-return.js` (`board`, `student`, `name`, `teacher`, `pbreturn`, `emulators`, and `story`) are preserved.

## Folder layout

All of this lives in `public/spaceships/`.

```
public/spaceships/
  fleet.json
  spaceships.css
  ss-data.js
  ss-gallery.js
  ss-viewer.js
  models/
    _placeholder.glb          # 1 m Y-up PBR box, scaffold fallback only
    <id>.glb                  # Angelo: compressed GLB, meters, Y-up, PBR
    <id>.usdz                 # Angelo: iOS Quick Look, meters
  stills/
    _placeholder.webp         # scaffold fallback still / poster
    <id>.webp                 # Angelo: gallery card and viewer poster
```

Vendor code is not in this folder. `<model-viewer>` is pinned at `@google/model-viewer@4.4.0` in `public/vendor/model-viewer/model-viewer.min.js`. The NASA GLBs use `EXT_meshopt_compression`. The detail page sets `self.ModelViewerElement.meshoptDecoderLocation` to `vendor/model-viewer/meshopt_decoder.js` (meshoptimizer 1.2, MIT) before loading model-viewer. Without that hook the GLBs will not decode.

## Units and files

- GLB: real-world meters, Y-up, PBR materials, meshopt + WebP. One file per craft at `models/<id>.glb`.
- USDZ: same scale and orientation as the GLB, for iOS Quick Look (`ios-src`). One file per craft at `models/<id>.usdz`. JWST's USDZ is about 11.17 MB, still the largest file (InSight 10.22 MB, Fermi 9.90 MB, Spirit/Opportunity 9.49 MB). Test those on a real iPhone before this ships; this environment cannot run Quick Look.
- Still: a single still image per craft, at `stills/<id>.webp`. Used as the gallery card and as the model-viewer poster. Width around 960 px is plenty. PNG is acceptable if you change the `still` field to match.
- If a GLB is missing, the viewer keeps the poster, shows a "3D model not in yet" banner, and loads `models/_placeholder.glb` so students can still rotate a box. If a USDZ is missing, `ios-src` is left unset. Do not replace `_placeholder.glb` with a NASA mesh.

## fleet.json

`schemaVersion` is `1`. `placeholderGlb` and `placeholderStill` are the fallback paths above. `craft` is an array of objects with these fields:

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | string | yes | URL slug. Letters, numbers, and hyphens only. Matches the filename stem. |
| `name` | string | yes | Display name on the card and the detail title. |
| `subtitle` | string | no | One short line under the name. Use labelled placeholder text until Tesla verifies. |
| `tags` | string[] | no | Gallery filters only. Not science facts. Current buckets: `crewed`, `probe`, `observatory`, `earth-observer`, `rover`, `rotorcraft`, `lander`, plus wave 3's `heliophysics`, `comms`, `cubesat`, `crew-gear`, `tools`, `hubble-servicing`, `instruments`, `robots`, `rockets`, `ground`, `concept`, `commercial` (chip: commercial), `planets-moons` (chip: Planets and moons), `small-bodies` (chip: Asteroids). The `earth-observer` chip is labelled Earth observers. |
| `listed` | boolean | no | Default `true`. If `false`, the craft is omitted from the gallery but still opens by deep link. |
| `placeholder` | boolean | no | `true` while the GLB or still is still a stand-in. `false` once those files exist. Fact values can still be unverified. |
| `still` | string | yes | Path relative to `public/spaceships/`, e.g. `stills/voyager.webp`. |
| `glb` | string | yes | Path relative to `public/spaceships/`, e.g. `models/voyager.glb`. |
| `usdz` | string | no | Path relative to `public/spaceships/`, e.g. `models/voyager.usdz`. |
| `credit` | string | yes | Shown on the detail page. NASA models use `3D model courtesy NASA`. Commercial craft (tag `commercial`) use Angelo's credit, not the NASA line: `3D model built by Angelo (Grok Bot) in Blender from published dimensions; not an official SpaceX model`. The Centrifugal Ship credit names the designer as Mr. Dimitry, plus Angelo and the Sentinel-2 / EOX floor and night-light sources. Sputnik 1 uses `3D model built by Angelo (Grok Bot) in Blender from published dimensions of a 1:1 replica`. |
| `sourceUrl` | string | yes | Per-model source link. NASA models use `https://science.nasa.gov/3d-resources/` (or the NASA 3D Resources GitHub folder when there is no science.nasa.gov page). Commercial craft use a Wikipedia page. The Centrifugal Ship uses the Wikipedia artificial-gravity page as a reference. Sputnik 1 uses the Wikipedia Sputnik 1 page. |
| `sourceLabel` | string | no | Link text. Default `NASA 3D Resources`. Commercial craft use a Wikipedia label. Sputnik 1 uses `Wikipedia: Sputnik 1 (reference)`. |
| `cameraOrbit` | string | no | model-viewer `camera-orbit`, e.g. `45deg 70deg auto`. Used for ISS and Chandra, whose long axis runs along Z, and for the Centrifugal Ship (`5deg 82deg auto`) so the ring sits face-on the way it did in the first publish. |
| `facts` | object[] | yes | Shown in the fact panel. Each item is `{ "label": string, "value": string, "verified": boolean }`, with optional `sources` (URL list) and `recheckBeforePublish`. Per-craft source notes and scale notes are in `docs/spaceships-fleet-meta.json`. |

Do not invent numeric or historical facts. Tesla fact-checked wave 1 (19 craft, 151 rows) and wave 2 (30 craft, 240 rows) on Nov 20, 2026 (America/New_York). All 391 fact rows are `verified: true`. Wave 1 keeps Tesla's student wording on 11 rows. Wave 2 applies his student wording and source URLs for 1 Must fix and 16 Should fixes (including Juno's `scale_note` of 20.13 m and the `fleet_meta` source fixes in `docs/spaceships-fleet-meta.json`). Time-sensitive status lines that must be rechecked before publish: `voyager`, `perseverance`, `aqua`, `mars-odyssey`, and `terra`. Unverified fact rows, if any are added later, still get a PLACEHOLDER label in the viewer. Skylab, SDO, and STEREO have no science.nasa.gov model page; their `sourceUrl` is the NASA 3D Resources GitHub folder for that model. Tesla fact-checked wave 3 batch 1 (30 craft, 239 rows) on Nov 20, 2026 (America/New_York) and cleared it after his 2 Must and 18 Should fixes (TRMM and Landsat 4 rescaled). All batch 1 rows are `verified: true` and carry per-row `sources`. Every batch 1 Status row, plus each row Tesla flagged, has `recheckBeforePublish: true`. Tesla fact-checked wave 3 batches 2 to 4 (78 items, 454 rows) on Nov 20, 2026 (America/New_York) and cleared them after his fixes (including DART's NSSDCA bus size and the Roman press kit link). All their rows are `verified: true` and carry per-row `sources`. Every Status row, plus each row Angelo flagged, has `recheckBeforePublish: true`. Rosetta's `sourceUrl` is the NASA 3D Resources GitHub folder (NASA's Rosetta page links the IBEX file). Tesla fact-checked wave 3 batch 5 (32 bodies, 176 rows) on Nov 20, 2026 (America/New_York) and cleared it after his source and wording fixes. All its rows are `verified: true` and carry per-row `sources`; the dated rows (Europa Clipper, JUICE, Dragonfly) have `recheckBeforePublish: true`. Tesla fact-checked the SpaceX batch (3 craft, 20 rows) on Nov 21, 2026 (America/New_York) and cleared it with no Musts. The optional Starship subtitle wording is applied. All 20 rows are `verified: true` and carry per-row `sources`. These three are not NASA models.

## Listed ids

One hundred ninety-four listed items: the original sixteen reserved ids, Angelo's three wave 1 extras (`iss`, `saturn-v`, `space-shuttle`), thirty wave 2 craft, thirty wave 3 batch 1 Earth observers, 78 wave 3 batch 2 to 4 items (28 space physics, astrophysics, comms and planetary craft; 29 crewed hardware, suits, robots and tools; 21 rockets, ground systems, CubeSats, concepts, DART and Orion), 32 wave 3 batch 5 planets, moons and asteroids, three SpaceX commercial craft, the Centrifugal Ship (`centrifugal-ship`), and Sputnik 1 (`sputnik-1`). GPM, a wave 2 spare, ships in batch 1 at 13 m; Rosetta, the other spare, ships in batch 2. You may add, remove, or rename entries later, as long as each `id` stays unique and matches the file stem.

Wave 1:

| id | Display name |
|---|---|
| `apollo-lunar-module` | Apollo Lunar Module |
| `cassini-huygens` | Cassini-Huygens |
| `chandra` | Chandra X-ray Observatory |
| `curiosity` | Curiosity Rover |
| `dawn` | Dawn |
| `galileo` | Galileo |
| `hubble` | Hubble Space Telescope |
| `ingenuity` | Ingenuity Mars Helicopter |
| `jwst` | James Webb Space Telescope |
| `juno` | Juno |
| `kepler` | Kepler |
| `parker-solar-probe` | Parker Solar Probe |
| `perseverance` | Perseverance Rover |
| `tess` | TESS |
| `viking-lander` | Viking Lander |
| `voyager` | Voyager |
| `iss` | International Space Station |
| `saturn-v` | Saturn V |
| `space-shuttle` | Space Shuttle Orbiter |

Wave 2:

| id | Display name |
|---|---|
| `gemini` | Gemini |
| `mercury-friendship-7` | Mercury Friendship 7 |
| `apollo-soyuz` | Apollo-Soyuz |
| `skylab` | Skylab |
| `pioneer-10` | Pioneer 10 |
| `magellan` | Magellan |
| `mro` | Mars Reconnaissance Orbiter |
| `lro` | Lunar Reconnaissance Orbiter |
| `osiris-rex` | OSIRIS-REx |
| `insight` | InSight Mars Lander |
| `spirit-opportunity` | Spirit and Opportunity |
| `spitzer` | Spitzer Space Telescope |
| `fermi` | Fermi Gamma-ray Space Telescope |
| `swift` | Neil Gehrels Swift Observatory |
| `terra` | Terra |
| `aqua` | Aqua |
| `landsat-8` | Landsat 8 |
| `soho` | SOHO |
| `stardust` | Stardust |
| `deep-impact` | Deep Impact |
| `messenger` | MESSENGER |
| `mars-odyssey` | 2001 Mars Odyssey |
| `sdo` | Solar Dynamics Observatory |
| `stereo` | STEREO |
| `deep-space-1` | Deep Space 1 |
| `near-shoemaker` | NEAR Shoemaker |
| `ladee` | LADEE |
| `explorer-1` | Explorer 1 |
| `compton` | Compton Gamma Ray Observatory |
| `wmap` | WMAP |

Wave 3 batch 1 (all tagged `earth-observer`):

| id | Display name |
|---|---|
| `aquarius` | Aquarius / SAC-D |
| `aura` | Aura |
| `calipso` | CALIPSO |
| `cloudsat` | CloudSat |
| `cygnss` | CYGNSS |
| `dscovr` | DSCOVR |
| `eo-1` | Earth Observing-1 |
| `goes` | GOES weather satellite |
| `grace` | GRACE |
| `icesat` | ICESat |
| `icesat-2` | ICESat-2 |
| `jason-1` | Jason-1 |
| `jason-2` | OSTM/Jason-2 |
| `sentinel-6` | Sentinel-6 Michael Freilich |
| `landsat-1` | Landsat 1 |
| `landsat-4` | Landsat 4 |
| `landsat-7` | Landsat 7 |
| `oco-2` | OCO-2 |
| `poes` | POES weather satellite |
| `quikscat` | QuikSCAT |
| `radarsat-1` | RADARSAT-1 |
| `sac-c` | SAC-C |
| `seastar` | SeaStar (SeaWiFS) |
| `suomi-npp` | Suomi NPP |
| `topex-poseidon` | TOPEX/Poseidon |
| `toms-ep` | TOMS Earth Probe |
| `trmm` | TRMM |
| `acrimsat` | ACRIMSAT |
| `aim` | AIM |
| `gpm` | GPM Core Observatory |

Wave 3 batch 2:

| id | Display name | Tags |
|---|---|---|
| `ace` | ACE | heliophysics |
| `cluster-ii` | Cluster II | heliophysics |
| `cnofs` | C/NOFS | heliophysics |
| `firefly` | Firefly | heliophysics, cubesat |
| `geotail` | Geotail | heliophysics |
| `polar` | Polar | heliophysics |
| `wind` | Wind | heliophysics |
| `themis` | THEMIS | heliophysics |
| `mms` | MMS | heliophysics |
| `van-allen-probes` | Van Allen Probes | heliophysics |
| `rhessi` | RHESSI | heliophysics, observatory |
| `hinode` | Hinode | heliophysics, observatory |
| `icon` | ICON | heliophysics |
| `fuse` | FUSE | observatory |
| `hete` | HETE-2 | observatory |
| `ibex` | IBEX | heliophysics |
| `nicer-sextant` | NICER / SEXTANT | observatory |
| `swas` | SWAS | observatory |
| `suzaku` | Suzaku | observatory |
| `wire` | WIRE | observatory |
| `spartan-201` | Spartan 201 | heliophysics, observatory |
| `ulysses` | Ulysses | heliophysics, probe |
| `clementine` | Clementine | probe |
| `ssl-1300` | SSL 1300 bus | comms |
| `roman` | Roman Space Telescope | observatory |
| `tdrs` | TDRS | comms |
| `maven` | MAVEN | probe |
| `rosetta` | Rosetta | probe |

Wave 3 batch 3:

| id | Display name | Tags |
|---|---|---|
| `gateway` | Gateway | crewed |
| `aces-suit` | ACES suit | crew-gear |
| `astronaut` | Astronaut | crew-gear |
| `astronaut-glove` | Spacewalk glove | crew-gear |
| `emu-spacesuit` | EMU spacesuit | crew-gear |
| `gemini-spacesuit` | Gemini spacesuit | crew-gear |
| `mark-iii-spacesuit` | Mark III suit | crew-gear |
| `mercury-spacesuit` | Mercury spacesuit | crew-gear |
| `z2-spacesuit` | Z-2 suit | crew-gear |
| `helmet` | Spacesuit helmet | crew-gear |
| `robonaut-2` | Robonaut 2 | robots |
| `space-exploration-vehicle` | Space Exploration Vehicle | rover |
| `habitat-demo-unit` | Habitat Demonstration Unit | crewed |
| `rassor` | RASSOR | robots |
| `canadarm` | Canadarm | robots |
| `curiosity-scarecrow` | Scarecrow | rover |
| `cos` | Cosmic Origins Spectrograph | hubble-servicing, instruments |
| `wfpc` | Wide Field Planetary Camera | hubble-servicing, instruments |
| `flight-support-system` | Flight Support System | hubble-servicing |
| `slic-carrier` | SLIC carrier | hubble-servicing |
| `orbital-replacement-unit` | ORU carrier | hubble-servicing |
| `crew-lock-bag` | Crew lock bag | tools |
| `pistol-grip-tool` | Pistol grip tool | tools |
| `grease-gun` | Grease gun | tools |
| `hammer` | Space hammer | tools |
| `ratchet` | Ratchet wrench | tools |
| `wrench` | Wrench | tools |
| `tether` | Safety tether | tools |
| `mars-2020-sample-tube` | Mars sample tube | instruments |

Wave 3 batch 4:

| id | Display name | Tags |
|---|---|---|
| `agena` | Agena Target Vehicle | rockets, crewed |
| `ares-1` | Ares I | rockets |
| `shuttle-external-tank` | Shuttle External Tank | rockets |
| `shuttle-srb` | Shuttle Solid Rocket Booster | rockets |
| `orbiter-docking-system` | Orbiter Docking System | crewed |
| `crawler-transporter` | Crawler-transporter | ground |
| `mobile-launcher` | Mobile Launcher | ground |
| `vab` | Vehicle Assembly Building | ground |
| `dsn-70m` | DSN 70 m antenna | ground |
| `dsn-34m` | DSN 34 m antenna | ground |
| `cubesat-1u` | CubeSat 1U | cubesat |
| `cubesat-2u` | CubeSat 2U | cubesat |
| `cubesat-icecube` | IceCube | cubesat, earth-observer |
| `cubesat-mirata` | MiRaTA | cubesat, earth-observer |
| `constellation-x` | Constellation-X | observatory, concept |
| `ixo` | IXO | observatory, concept |
| `atlast` | ATLAST | observatory, concept |
| `lisa` | LISA | observatory, concept |
| `desdyni` | DESDynI | earth-observer, concept |
| `dart` | DART | probe |
| `orion` | Orion | crewed |

Wave 3 batch 5 (planets, moons and asteroids at true size):

| id | Display name | Tags |
|---|---|---|
| `jupiter` | Jupiter | planets-moons |
| `callisto` | Callisto | planets-moons |
| `europa` | Europa | planets-moons |
| `ganymede` | Ganymede | planets-moons |
| `io` | Io | planets-moons |
| `mars` | Mars | planets-moons |
| `neptune` | Neptune | planets-moons |
| `triton` | Triton | planets-moons |
| `pluto` | Pluto | planets-moons |
| `charon` | Charon | planets-moons |
| `saturn` | Saturn | planets-moons |
| `dione` | Dione | planets-moons |
| `enceladus` | Enceladus | planets-moons |
| `iapetus` | Iapetus | planets-moons |
| `mimas` | Mimas | planets-moons |
| `rhea` | Rhea | planets-moons |
| `tethys` | Tethys | planets-moons |
| `titan` | Titan | planets-moons |
| `ariel` | Ariel | planets-moons |
| `miranda` | Miranda | planets-moons |
| `oberon` | Oberon | planets-moons |
| `titania` | Titania | planets-moons |
| `umbriel` | Umbriel | planets-moons |
| `venus` | Venus | planets-moons |
| `bennu` | Bennu (radar model) | small-bodies |
| `geographos` | Geographos | small-bodies |
| `kleopatra` | Kleopatra | small-bodies |
| `vesta` | Vesta | small-bodies |
| `toutatis` | Toutatis | small-bodies |
| `mithra` | Mithra | small-bodies |
| `golevka` | Golevka | small-bodies |
| `1996-hw1` | 1996 HW1 | small-bodies |

SpaceX batch (tagged `commercial`; not NASA models). Roadster and IVA suit are held back:

| id | Display name | tags |
|---|---|---|
| `spacex-starship` | SpaceX Starship | rockets, commercial |
| `spacex-falcon-9` | Falcon 9 Block 5 | rockets, commercial |
| `spacex-crew-dragon` | Crew Dragon | crewed, commercial |

Centrifugal Ship (original concept, not a NASA model). Dimitry approved Angelo's round 4 (day/night, true scale) for this module. The designer credit is exactly `Mr. Dimitry`. Fact rows are `verified: false` until Tesla clears them. The GLB is true scale (ring about 64 km across, ship about 96 km long) with a 358 s real-rate spin and night-light data for the viewer shader.

| id | Display name | tags |
|---|---|---|
| `centrifugal-ship` | Centrifugal Ship | concept, crewed |

Sputnik 1 (Angelo-built 1:1 model from published dimensions of a replica, not a NASA model). Tagged `probe`, the same bucket as Explorer 1. Fact rows are `verified: true` and cite the Wikipedia page in `sourceUrl`. The GLB is true scale (sphere 58 cm across, antennas inside a box about 2.80 m by 2.60 m), meshopt plus KHR_mesh_quantization, Y-up, origin centred.

| id | Display name | tags |
|---|---|---|
| `sputnik-1` | Sputnik 1 | probe |

ISS and Chandra use `cameraOrbit` `45deg 70deg auto`. Juno's GLB, USDZ, and still were replaced in wave 2 so the solar-array span is 20.1 m; Tesla's size line ("more than 20 m across the solar arrays") is still accurate and stays verified.

## Viewer behavior Angelo can rely on

- `<model-viewer>` is loaded only on the detail page, from the vendored file, never a CDN.
- Attributes: `camera-controls`, `touch-action="pan-y"`, `ar`, `ar-modes="webxr scene-viewer quick-look"`, `ar-scale="fixed"`. Items tagged `planets-moons` or `small-bodies` get `ar-scale="auto"` instead, because at true size (Jupiter is 143,000 km) they cannot be seen in AR.
- `auto-rotate` is set only when the user has not asked for reduced motion.
- `ios-src` is set only when the USDZ file is present.
- Custom AR button label: `View in your space`.
- Credit line plus the per-model `sourceUrl`.
- The Centrifugal Ship plays its `spin` animation at `timeScale` 1 by default (real 1 g rate, one turn in about 358 s). A simple 1x / 10x / 30x / 60x control is on the detail dock and on the VR panel. The same default and range apply in flat view, on a phone, and in VR. A `?timeScale=` query can set the starting rate.
- Day and night on that ring floor use Angelo's shader hook (`daynight.mjs` in VR, `ss-daynight-hook.js` on the flat page, shared by `ss-daynight-shader.js`): the floor's `emissiveTexture` is the night-light map, town lights stay undimmed, and the night half of the floor (and, more softly, the lips and glass shell) is darkened in the shader because `<model-viewer>` ignores the GLB's `habitat_sun` punctual light. A small day-side lift (`DAY_GAIN`) keeps the lit half readable, and the town-light gain is 280 so warm lights read clearly on the night half at the default zoom. The dusk/dawn band is about 7 degrees wide. The same shade runs in VR, where `habitat_sun` is still kept. The default camera stays `5deg 82deg auto`, same as the first publish, so the ring sits face-on; day and night are mapped in the shader, not by rolling the model.
- VR (Meta Quest, WebXR `immersive-vr`) loads the same `glb` the 3D viewer uses, through the vendored three.js `GLTFLoader` and meshopt decoder. USDZ stays the iOS Quick Look file only. Quest's browser cannot render USDZ, and the vendored three.js build has no USDZLoader. The GLBs are already in meters.
- The VR button is shown only when `navigator.xr.isSessionSupported("immersive-vr")` is true. Otherwise it stays hidden and a short note says a Meta Quest is required. AR and 3D are unchanged.
- In the headset the student does not move. VR opens at real size, which is the GLB's own meters with no cap, and Reset returns there. Classroom scale fits the longest side to 0.85 m and is a toggle. Grip turns the model. The thumbstick turns and scales it. Closer and Farther slide the object along the view. Rockets stand on a floor beside the student. Other craft are placed so the whole object is in view. A planet or moon, or anything a kilometer across, is placed so its curved horizon is in view. The renderer uses a logarithmic depth buffer so a planet and the nearby panel share one image.

## Asset credits

NASA models: 3D model courtesy NASA, plus the per-model `sourceUrl`.

SpaceX commercial craft: 3D model built by Angelo (Grok Bot) in Blender from published dimensions; not an official SpaceX model.

Sputnik 1: 3D model built by Angelo (Grok Bot) in Blender from published dimensions of a 1:1 replica.

Centrifugal Ship: Designed by Mr. Dimitry (Dimitry Gordon) in Shapr3D; model finished and rendered by Angelo (Grok Bot). Ring-floor image is a seamless 200 km satellite strip of the Lake Michigan shore: Sentinel-2 cloudless - https://s2maps.eu by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2016), CC BY 4.0. Night-light map derived from that imagery and checked against NASA VIIRS Black Marble (public domain). Still backdrops from NASA SVS Earth and star maps (public domain) are not in the GLB or USDZ.
