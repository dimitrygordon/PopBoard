// Split-World Gravity Sandbox VR: living worlds (Earth wind, Jupiter layered sky). Asset names, the COLOR_0 contract, reduced motion, pause.
//   node --test tests/gravity-sandbox-living-worlds.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync, readdirSync } from "node:fs";
import { ANIM } from "../public/gravity-sandbox/gs-config.js";
import * as A from "../public/gravity-sandbox/gs-assets.js";
import * as N from "../public/gravity-sandbox/gs-anim.js";
import { createSandbox, setPaused } from "../public/gravity-sandbox/gs-sim.js";

const pub = new URL("../public/", import.meta.url);
const read = (n) => readFileSync(new URL(n, pub), "utf8");
const glbJson = (n) => { const b = readFileSync(new URL(n, pub)); return JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString()); };

test("asset names: the v1.6 / v1.5 / v1.4 / v1.3 set is shipped, superseded files are gone", () => {
  assert.equal(A.ENV_FILES.earth, "env_earth_v1_6_meshopt.glb"); assert.equal(A.SKY_FILES.earth, "env_earth_sky_v1_6.webp");
  assert.equal(A.ENV_FILES.jupiter, "env_jupiter_v1_5_meshopt.glb"); assert.equal(A.ENV_FILES.mars, "env_mars_v1_3_meshopt.glb");
  assert.equal(A.ENV_FILES.iss, "env_iss_v1_4_meshopt.glb"); assert.equal(A.SKY_FILES.iss, "env_iss_sky_v1_4.webp"); assert.equal(A.ENV_FILES.moon, "env_moon_v1_1_meshopt.glb");
  assert.deepEqual({ ...A.JUPITER_SKY }, { far: "env_jupiter_sky_far_v1_5.webp", mid: "env_jupiter_sky_mid_v1_5.webp", near: "env_jupiter_sky_near_v1_5.webp", flow: "env_jupiter_flow_v1_5.png" });
  assert.equal(A.SKY_FILES.jupiter, "env_jupiter_sky_v1_5.webp", "the single sky stays as the fallback");
  const wanted = [...Object.values(A.ENV_FILES), ...Object.values(A.SKY_FILES), ...Object.values(A.JUPITER_SKY)];
  for (const f of wanted) assert.ok(existsSync(new URL("gravity-sandbox/env/" + f, pub)), f);
  const onDisk = readdirSync(new URL("gravity-sandbox/env/", pub)).filter((f) => /\.(glb|webp|png)$/.test(f)).sort();
  assert.deepEqual(onDisk, [...new Set(wanted)].sort(), "nothing superseded or unused is left in public/");
  assert.equal(statSync(new URL("gravity-sandbox/env/" + A.ENV_FILES.earth, pub)).size, 2776596);
  const png = readFileSync(new URL("gravity-sandbox/env/" + A.JUPITER_SKY.flow, pub)); assert.equal(png.readUInt32BE(16), 1024); assert.equal(png.readUInt32BE(20), 512);
  assert.equal(statSync(new URL("gravity-sandbox/models/drop_launch_rig_meshopt.glb", pub)).size, 514932, "rig v2.5");
  assert.equal(statSync(new URL("gravity-sandbox/models/tray_meshopt.glb", pub)).size, 485024, "tray v2.3");
});

test("contract parsing: Earth materials and COLOR_0 layout", () => {
  const j = glbJson("gravity-sandbox/env/" + A.ENV_FILES.earth);
  const mats = Object.fromEntries(j.materials.map((m) => [m.name, m]));
  assert.deepEqual(Object.keys(mats).sort(), ["earth_ground", "earth_rock", "wind_bark", "wind_leaves"]);
  assert.equal(mats.wind_leaves.alphaMode, "MASK"); assert.ok(Math.abs(mats.wind_leaves.alphaCutoff - 0.45) < 1e-6, "cutoff 0.45");
  assert.equal(mats.wind_leaves.doubleSided, true);
  const types = {};
  for (const m of j.meshes) for (const p of m.primitives) if (p.material != null) (types[j.materials[p.material].name] ||= new Set()).add(j.accessors[p.attributes.COLOR_0].type);
  for (const w of N.WIND_MATERIALS) assert.deepEqual([...types[w]], ["VEC4"], w + " COLOR_0 is VEC4 wind data");
  assert.deepEqual(N.WIND_MATERIALS, ["wind_bark", "wind_leaves"]); assert.ok(N.isWindMaterial("wind_leaves") && !N.isWindMaterial("earth_ground"));
  assert.deepEqual(["env_left", "env_right"].filter((n) => j.nodes.some((x) => x.name === n)), ["env_left", "env_right"]);
});

const fakeAttr = (rows) => ({ count: rows.length, getX: (i) => rows[i][0], getY: (i) => rows[i][1], getZ: (i) => rows[i][2], getW: (i) => rows[i][3] });
test("contract parsing: flat weights are detected and replaced from height, real weights are kept", () => {
  assert.equal(N.windColorIsFlat(fakeAttr([[1, 1, 1, 1], [1, 1, 1, 1], [1, 1, 1, 1]])), true);
  assert.equal(N.windColorIsFlat(fakeAttr([[0, 0.3, 0.9, 0], [1, 0.3, 0.2, 1]])), false);
  assert.equal(N.windColorIsFlat(null), true);
  const pos = fakeAttr([[0, 0, 0], [0, 7, 0], [1, 20, 2]]);
  const w = N.synthWindWeights(pos, true); assert.equal(w.length, 12);
  assert.equal(w[0], 0, "R is 0 at the root"); assert.ok(w[4] > 0 && w[4] < 1 && w[8] === 1, "R rises with height and reaches 1 at the tips");
  assert.ok(w[1] >= 0 && w[1] < 1, "G phase in 0..1"); assert.equal(w[3], 1, "A is 1 on leaf cards");
  assert.equal(N.synthWindWeights(pos, false)[3], 0, "A is 0 on bark");
  const gs = read("gravity-sandbox/gs-scene.js");
  assert.match(gs, /m\.vertexColors = false/, "wind_* COLOR_0 is data, not a tint"); assert.match(gs, /alphaToCoverage = true/);
  assert.match(gs, /prepareWindGeometry\(T, o\)/);
});

test("wind sway: bounded by the tip sway, scaled by R and (1 - B), not in lockstep", () => {
  const w = ANIM.wind; let max = 0;
  for (let t = 0; t < 60; t += 0.05) max = Math.max(max, N.windSway({ t, r: 1, g: 0, b: 0 }));
  assert.ok(max <= w.tipSway + 1e-9 && max > 0.6 * w.tipSway, "tip sway tops out near " + w.tipSway + " m, got " + max);
  assert.equal(N.windSway({ t: 3, r: 0 }), 0); assert.equal(N.windSway({ t: 3, b: 1 }), 0);
  assert.ok(Math.abs(N.windSway({ t: 3, r: 1, b: 0.5 }) * 2 - N.windSway({ t: 3, r: 1, b: 0 })) < 1e-12, "(1 - B) scales the sway");
  const a = N.windSway({ t: 4, hash: 0.1, g: 0.2 }), b = N.windSway({ t: 4, hash: 0.7, g: 0.2 }), c = N.windSway({ t: 4, x: 20, hash: 0.1, g: 0.2 });
  assert.ok(Math.abs(a - b) > 1e-3 && Math.abs(a - c) > 1e-3, "per-tree hash and world position decorrelate the phase");
  assert.ok(N.windSway({ t: 3, rootHeight: 0.2, r: 1 }) <= w.maxLean * 0.2 + 1e-12, "short plants never fold over");
  assert.equal(w.gustPeriod, 5); assert.deepEqual([...w.dir], [1, 0, 0]);
  const vs = N.WIND_VERT_BODY; assert.match(vs, /uWindT \/ uWindA\.z/); assert.match(vs, /color\.r \* \(1\.0 - color\.b\)/); assert.match(vs, /color\.a/);
  assert.match(vs, /USE_INSTANCING/, "instanced copies are handled"); assert.match(N.WIND_VERT_HEAD, /attribute vec4 color/);
  const scene = read("gravity-sandbox/gs-scene.js"); assert.match(scene, /#include <begin_vertex>\\n" \+ WIND_VERT_BODY/); assert.match(scene, /"-wind"/, "wind has its own program key");
});

test("Jupiter sky: one sphere, one pass, the contract composite, comfort caps, 40 to 60 s cycle", () => {
  const fs = N.JUPITER_SKY_FS;
  for (const u of ["tFar", "tMid", "tNear", "tFlow"]) assert.match(fs, new RegExp("uniform sampler2D " + u));
  assert.equal((fs.match(/uniform sampler2D/g) || []).length, 4, "far, mid, near, flow and nothing else");
  assert.match(fs, /col = col \* \(1\.0 - mid\.a\) \+ mid\.rgb/); assert.match(fs, /col = col \* \(1\.0 - nr\.a\) \+ nr\.rgb/, "far, then mid by mid.a, then near by near.a");
  assert.match(fs, /linearToOutputTexel/); assert.match(fs, /uT \/ cyc/, "two-phase flow advection");
  const j = ANIM.jupiter;
  assert.ok(j.farDegPerSec <= 0.12, "far layer capped at 0.12 deg/s for comfort"); assert.equal(j.midDegPerSec, 0.45); assert.equal(j.nearDegPerSec, 0.85);
  assert.ok(j.flowCycle >= 40 && j.flowCycle <= 60); assert.ok(j.midLateralDegPerSec < j.midDegPerSec && j.nearLateralDegPerSec < j.nearDegPerSec);
  const u = N.jupiterUniformValues(); assert.deepEqual(u.uDeg, [0.12, 0.45, 0.85, j.convectionDegPerSec]); assert.equal(u.uLat[2], j.flowCycle);
  const scene = read("gravity-sandbox/gs-scene.js");
  assert.match(scene, /layers \? null : loadSky\(T, world\)/, "the single sky loads only when the layers do not"); assert.match(scene, /jupiterSkyHalf\(T, side, layers\)/);
  assert.match(read("gravity-sandbox/gs-assets.js"), /Jupiter sky layers failed, using the single sky/);
});

test("fallback: low-end devices and ?lowend=1 skip the layers", () => {
  assert.equal(N.isLowEnd(new URLSearchParams("lowend=1"), null), true);
  assert.equal(N.isLowEnd(new URLSearchParams(""), { deviceMemory: ANIM.lowEndMemoryGB }), true);
  assert.equal(N.isLowEnd(new URLSearchParams(""), { deviceMemory: 8 }), false);
  assert.equal(N.isLowEnd(new URLSearchParams(""), {}), false);
  assert.match(read("gravity-sandbox/gs-main.js"), /lowEnd: isLowEnd\(q,/);
});

test("reduced motion freezes the wind and clouds, pause freezes them too, normal play moves them", () => {
  assert.deepEqual(N.animRates({}), { wind: 1, clouds: 1 });
  assert.deepEqual(N.animRates({ calm: true }), { wind: ANIM.reducedMotion.wind, clouds: ANIM.reducedMotion.clouds });
  assert.deepEqual(N.animRates({ paused: true }), { wind: 0, clouds: 0 }); assert.deepEqual(N.animRates({ calm: true, paused: true }), { wind: 0, clouds: 0 });
  const run = (state) => { const c = { windT: 0, skyT: 0 }; for (let i = 0; i < 100; i++) N.stepAnimClocks(c, 1 / 72, state); return c; };
  const live = run({ calm: false, paused: false }); assert.ok(live.windT > 1.3 && live.skyT > 1.3);
  assert.deepEqual(run({ calm: true, paused: false }), { windT: ANIM.reducedMotion.wind * 100 / 72, skyT: ANIM.reducedMotion.clouds * 100 / 72 });
  assert.deepEqual(run({ calm: false, paused: true }), { windT: 0, skyT: 0 });
  assert.equal(N.advanceClock(1, 5, 1), 1.1, "a stalled frame advances at most 0.1 s");
  // the sandbox's own pause flag (the P / B / Y action) is what the view feeds in, and calm is the reduced-motion flag
  const S = createSandbox(undefined, { calm: false }); assert.equal(S.paused, false); setPaused(S, true); assert.equal(S.paused, true);
  const scene = read("gravity-sandbox/gs-scene.js"); assert.match(scene, /stepAnimClocks\(this, dt, \{ calm: this\.calm, paused: S\.paused \}\)/);
  assert.match(read("gravity-sandbox/gs-main.js"), /prefers-reduced-motion: reduce/);
});

test("living-world constants live in gs-config.js only", () => {
  for (const f of ["gs-scene.js", "gs-anim.js", "gs-main.js", "gs-assets.js"]) {
    const src = read("gravity-sandbox/" + f);
    assert.ok(!/0\.45\b.*deg|0\.85\b.*deg|tipSway\s*[:=]\s*0\.25/.test(src), f + " holds no speed or sway literal");
  }
  assert.match(read("gravity-sandbox/gs-config.js"), /export const ANIM = Object\.freeze/);
});
