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

test("asset names: the v1.8.2 / v1.5 / v1.3.1 / v2.0 set is shipped, superseded files are gone", () => {
  assert.equal(A.ENV_FILES.earth, "env_earth_v1_8_2_meshopt.glb"); assert.equal(A.SKY_FILES.earth, "env_earth_sky_v1_8_1.webp");
  assert.equal(A.ENV_FILES.jupiter, "env_jupiter_v1_5_meshopt.glb"); assert.equal(A.ENV_FILES.mars, "env_mars_v1_3_1_meshopt.glb");
  assert.equal(A.ENV_FILES.iss, "env_iss_v2_0_meshopt.glb"); assert.equal(A.SKY_FILES.iss, "env_iss_sky_v2_0.webp"); assert.equal(A.ENV_FILES.moon, "env_moon_v1_1_meshopt.glb");
  assert.deepEqual({ ...A.JUPITER_SKY }, { far: "env_jupiter_sky_far_v1_5.webp", mid: "env_jupiter_sky_mid_v1_5.webp", near: "env_jupiter_sky_near_v1_5.webp", flow: "env_jupiter_flow_v1_5.png" });
  assert.equal(A.SKY_FILES.jupiter, "env_jupiter_sky_v1_5.webp", "the single sky stays as the fallback");
  const wanted = [...Object.values(A.ENV_FILES), ...Object.values(A.SKY_FILES), ...Object.values(A.JUPITER_SKY)];
  for (const f of wanted) assert.ok(existsSync(new URL("gravity-sandbox/env/" + f, pub)), f);
  const onDisk = readdirSync(new URL("gravity-sandbox/env/", pub)).filter((f) => /\.(glb|webp|png)$/.test(f)).sort();
  assert.deepEqual(onDisk, [...new Set(wanted)].sort(), "nothing superseded or unused is left in public/");
  assert.equal(statSync(new URL("gravity-sandbox/env/" + A.ENV_FILES.earth, pub)).size, 3225432);
  const png = readFileSync(new URL("gravity-sandbox/env/" + A.JUPITER_SKY.flow, pub)); assert.equal(png.readUInt32BE(16), 1024); assert.equal(png.readUInt32BE(20), 512);
  assert.equal(statSync(new URL("gravity-sandbox/models/drop_launch_rig_meshopt.glb", pub)).size, 514932, "rig v2.5");
  assert.equal(statSync(new URL("gravity-sandbox/models/tray_meshopt.glb", pub)).size, 485024, "tray v2.3");
});

test("contract parsing: Earth materials and COLOR_0 layout", () => {
  const j = glbJson("gravity-sandbox/env/" + A.ENV_FILES.earth);
  const mats = Object.fromEntries(j.materials.map((m) => [m.name, m]));
  assert.deepEqual(Object.keys(mats).sort(), ["earth_far", "earth_ground", "earth_rock", "wind_bark", "wind_leaves"]);
  assert.equal(mats.wind_leaves.alphaMode, "MASK"); assert.ok(Math.abs(mats.wind_leaves.alphaCutoff - 0.45) < 1e-6, "cutoff 0.45");
  assert.equal(mats.wind_leaves.doubleSided, true);
  const types = {};
  for (const m of j.meshes) for (const p of m.primitives) if (p.material != null) (types[j.materials[p.material].name] ||= new Set()).add(j.accessors[p.attributes.COLOR_0].type);
  for (const w of N.WIND_MATERIALS) assert.deepEqual([...types[w]], ["VEC4"], w + " COLOR_0 is VEC4 wind data");
  assert.deepEqual(N.WIND_MATERIALS, ["wind_bark", "wind_leaves"]); assert.ok(N.isWindMaterial("wind_leaves") && !N.isWindMaterial("earth_ground") && !N.isWindMaterial("earth_far"));
  assert.deepEqual(["env_left", "env_right"].filter((n) => j.nodes.some((x) => x.name === n)), ["env_left", "env_right"]);
});

test("shipped COLOR_0 is real wind data; there is no height-based fallback", () => {
  const gs = read("gravity-sandbox/gs-scene.js");
  assert.match(gs, /m\.vertexColors = false/, "wind_* COLOR_0 is data, not a tint"); assert.match(gs, /alphaToCoverage = true/);
  assert.ok(!/prepareWindGeometry|synthWindWeights|windColorIsFlat/.test(gs), "the v1.6 height fallback is gone");
  assert.ok(!/synthWindWeights|windColorIsFlat/.test(read("gravity-sandbox/gs-anim.js")), "synth helpers are gone too");
  // COLOR_0 contract is checked in "Earth v1.8.2 COLOR_0 decodes to the wind contract" below.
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

test("ISS sky drift is 3.9 deg/min, each half is clipped at X = 0, the veil interior is neutral", () => {
  assert.equal(ANIM.iss.skyDegPerMin, 3.9);
  const scene = read("gravity-sandbox/gs-scene.js");
  assert.match(scene, /ANIM\.iss\.skyDegPerMin/);
  assert.match(scene, /issSky\.rotation\.x \+=/);
  assert.ok(!/dt \* \(4 \* Math\.PI/.test(scene), "old 4 deg/min is gone");
  assert.match(scene, /clipToHalf\(/);
  assert.match(scene, /if \(uClipSide \* vGsClipX < uClipInset\) discard;/);
  assert.ok(!/gsSkyUnder/.test(scene), "under-sky discard is gone");
  assert.ok(!/uCamX \* ix/.test(scene), "under-sky ray discard is gone");
  assert.ok(!/updateClipCamera/.test(scene) && !/updateClipCamera/.test(read("gravity-sandbox/gs-main.js")));
  assert.match(scene, /clippingPlanes/);
  assert.equal(ANIM.clipInset, 0.005);
  assert.match(read("gravity-sandbox/gs-main.js"), /localClippingEnabled = true/);
  assert.match(scene, /interior is nearly neutral/);
  assert.match(scene, /mix\(bodyCol, tint, glow\)/);
  assert.ok(ANIM.veilRadius > 2500 && ANIM.veilRadius < 6000, "veil past the sky spheres, inside the camera far plane");
  assert.match(scene, /PlaneGeometry\(2 \* R, R, 32, 16\)/);
  assert.match(scene, /glowFade/);
  assert.match(scene, /smoothstep\(8\.0, 50\.0, dist\)/);
});

test("under-horizon sky fill paints distant ground, and leaves Jupiter and ISS alone", () => {
  const scene = read("gravity-sandbox/gs-scene.js");
  assert.match(scene, /export const UNDER_SKY = Object\.freeze/);
  assert.match(scene, /mars: \{ ground: 0x6B3D24, haze: 0xE3C48A, amp: 0\.09, freq: 80 \}/);
  assert.match(scene, /earth: \{ ground: 0x3F5A36, haze: 0xD7E4F0, amp: 0\.07, freq: 70 \}/);
  assert.match(scene, /moon: \{ ground: 0x1A1917, haze: 0x000000, amp: 0\.08, freq: 100 \}/);
  assert.ok(!/UNDER_SKY = [\s\S]*jupiter:/.test(scene.split("export const UNDER_SKY")[1].split("export const")[0]), "Jupiter is not filled");
  assert.ok(!/UNDER_SKY = [\s\S]*iss:/.test(scene.split("export const UNDER_SKY")[1].split("export const")[0]), "ISS is not filled");
  assert.match(scene, /function underHorizonSkyMaterial/);
  assert.match(scene, /float gsFbm\(vec3 p\)/);
  assert.match(scene, /smoothstep\(-0\.14, 0\.035, gsView\.y\)/);
  assert.ok(!/if \(gsView\.y < 0\.0\)/.test(scene), "hard under-horizon cut is gone");
  assert.match(scene, /mix\(uUnderGround, uUnderHaze, fade\)/);
  assert.match(scene, /uUnderAmp/);
  assert.match(scene, /gsSrgb/);
  assert.match(scene, /smoothstep\(-0\.18, -0\.02, gsView\.y\)/);
  assert.match(scene, /UNDER_SKY\[world\]/);
  assert.match(scene, /skyHalf\(T, side, side === "right" \? sky\.clone\(\) : sky, world\)/);
  assert.ok(!/jupiterSkyHalf[\s\S]{0,200}UNDER_SKY/.test(scene), "Jupiter sky does not take a fill");
  assert.match(scene, /emissiveIntensity = 0\.08/);
});


test("Earth v1.8.2 COLOR_0 decodes to the wind contract, and earth_far is a tinted haze mesh", async () => {
  const { MeshoptDecoder } = await import("../public/vendor/three/meshopt_decoder.mjs");
  await MeshoptDecoder.ready;
  const buf = readFileSync(new URL("gravity-sandbox/env/" + A.ENV_FILES.earth, pub));
  const jsonLen = buf.readUInt32LE(12);
  const j = JSON.parse(buf.subarray(20, 20 + jsonLen).toString());
  const bin = buf.subarray(12 + 8 + jsonLen + 8);
  const views = new Map();
  const viewBytes = (i) => {
    if (views.has(i)) return views.get(i);
    const bv = j.bufferViews[i], ext = bv.extensions && bv.extensions.EXT_meshopt_compression;
    let out;
    if (ext) {
      const dst = new Uint8Array(ext.count * ext.byteStride);
      MeshoptDecoder.decodeGltfBuffer(dst, ext.count, ext.byteStride, bin.subarray(ext.byteOffset, ext.byteOffset + ext.byteLength), ext.mode, ext.filter || "NONE");
      out = { arr: dst, stride: ext.byteStride };
    } else out = { arr: bin.subarray(bv.byteOffset, bv.byteOffset + bv.byteLength), stride: bv.byteStride || 0 };
    views.set(i, out); return out;
  };
  const readAttr = (accIdx) => {
    const a = j.accessors[accIdx], comps = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type];
    const bv = viewBytes(a.bufferView);
    const stride = bv.stride || comps * (a.componentType === 5126 ? 4 : a.componentType === 5121 ? 1 : 2);
    const off = a.byteOffset || 0, out = [];
    const dv = new DataView(bv.arr.buffer, bv.arr.byteOffset, bv.arr.byteLength);
    for (let i = 0; i < a.count; i++) {
      const o = off + i * stride, v = [];
      for (let c = 0; c < comps; c++) {
        if (a.componentType === 5126) v.push(dv.getFloat32(o + c * 4, true));
        else if (a.componentType === 5121) v.push(bv.arr[o + c] / (a.normalized ? 255 : 1));
        else v.push(dv.getUint16(o + c * 2, true) / (a.normalized ? 65535 : 1));
      }
      out.push(v);
    }
    return out;
  };
  const near = (v, t, eps = 0.05) => v.every((x, i) => Math.abs(x - t[i]) <= eps);
  const nodeName = {};
  for (const n of j.nodes) if (n.mesh != null) (nodeName[n.mesh] ||= []).push(n.name);
  let sawFence = 0, sawClump = 0, sawGrass = false, sawWood = false, sawLeaves = false, sawFar = false;
  let leftTris = 0, rightTris = 0;
  for (const n of j.nodes) {
    if (n.mesh == null || /collider|play_area|spawn/i.test(n.name || "")) continue;
    for (const pr of j.meshes[n.mesh].primitives) {
      const acc = pr.indices != null ? j.accessors[pr.indices] : j.accessors[pr.attributes.POSITION];
      const tris = acc.count / 3;
      if (/right/.test(n.name || "")) rightTris += tris;
      else if (/left/.test(n.name || "")) leftTris += tris;
    }
  }
  for (let mi = 0; mi < j.meshes.length; mi++) {
    for (const pr of j.meshes[mi].primitives) {
      if (pr.material == null || pr.attributes.COLOR_0 == null) continue;
      const mat = j.materials[pr.material].name, names = nodeName[mi] || ["?"];
      const cols = readAttr(pr.attributes.COLOR_0), pos = readAttr(pr.attributes.POSITION);
      if (mat === "earth_far") {
        sawFar = true;
        assert.ok(cols.every((c) => c[3] > 0.95 && c[0] >= 0.9 && c[0] <= 1), "earth_far COLOR_0 is a 0.9-1 tint, not wind");
        const ys = pos.map((q) => Math.hypot(q[0], q[2]));
        assert.ok(Math.min(...ys) > 70, "earth_far starts past the 91.6 m split (radial min " + Math.min(...ys) + ")");
        continue;
      }
      if (mat !== "wind_bark" && mat !== "wind_leaves") continue;
      sawFence += cols.filter((c) => near(c, [0, 0.4, 0.949, 0])).length;
      sawClump += cols.filter((c) => near(c, [0, 0, 1, 0])).length;
      if (names.some((n) => /leaves/.test(n) && !/tree|treeline/.test(n))) {
        const r = cols.map((c) => c[0]), a = cols.map((c) => c[3]), y = pos.map((q) => q[1]);
        const corr = (x, y) => { const n = x.length, mx = x.reduce((s, v) => s + v, 0) / n, my = y.reduce((s, v) => s + v, 0) / n; let num = 0, d1 = 0, d2 = 0; for (let i = 0; i < n; i++) { const dx = x[i] - mx, dy = y[i] - my; num += dx * dy; d1 += dx * dx; d2 += dy * dy; } return d1 && d2 ? num / Math.sqrt(d1 * d2) : 0; };
        assert.ok(Math.min(...r) < 0.05 && Math.max(...r) > 0.95, "grass/flower R runs 0 at the root to 1 at the tip");
        assert.ok(Math.min(...a) < 0.05 && Math.max(...a) > 0.95, "grass/flower A runs 0 at the root to 1 at the tip");
        assert.ok(corr(r, a) > 0.9, "R and A travel together on the cards");
        assert.ok(corr(r, y) > 0.8 && corr(a, y) > 0.8, "R and A follow height");
        assert.ok(cols.some((c) => c[1] > 0.5) && cols.some((c) => c[1] < 0.1), "G phase varies");
        sawGrass = true;
      }
      if (names.some((n) => /tree_/.test(n)) && mat === "wind_bark") {
        assert.ok(cols.every((c) => c[3] < 0.05), "wood A = 0");
        assert.ok(Math.max(...cols.map((c) => c[0])) - Math.min(...cols.map((c) => c[0])) > 0.5, "wood R varies up the trunk");
        sawWood = true;
      }
      if (names.some((n) => /tree_/.test(n)) && mat === "wind_leaves") {
        assert.ok(cols.every((c) => c[3] > 0.95), "leaf A = 1");
        sawLeaves = true;
      }
    }
  }
  assert.ok(sawFence >= 1900, "fence COLOR_0 is (0, 0.4, 0.949, 0), got " + sawFence);
  assert.ok(sawClump >= 200, "far clumps are static (0, 0, 1, 0), got " + sawClump);  // v1.8.2: 252 verts, still exactly (0, 0, 1, 0)
  assert.ok(sawGrass && sawWood && sawLeaves && sawFar, "grass, wood, leaves, and earth_far all present");
  assert.equal(leftTris, 42894); assert.equal(rightTris, 38275);  // visible env; each hidden collider_floor adds 256, which is how the 43,150 / 38,531 shipped totals are counted
});

test("Mars v1.3.1 overflows 30 m past X = 0, and ISS v2.0 is a spacewalk with the station off the play area", () => {
  const mars = glbJson("gravity-sandbox/env/" + A.ENV_FILES.mars);
  assert.deepEqual(mars.materials.map((m) => m.name).sort(), ["mars_ground", "mars_rock"]);
  const posMax = (acc) => acc.max || [];
  const posMin = (acc) => acc.min || [];
  const nodeOf = {};
  for (const n of mars.nodes) if (n.mesh != null) (nodeOf[n.mesh] ||= []).push(n.name);
  let leftGroundMax = -Infinity, rightGroundMin = Infinity, leftTris = 0, rightTris = 0;
  for (const n of mars.nodes) {
    if (n.mesh == null || /collider|play_area|spawn/i.test(n.name || "")) continue;
    for (const pr of mars.meshes[n.mesh].primitives) {
      const acc = pr.indices != null ? mars.accessors[pr.indices] : mars.accessors[pr.attributes.POSITION];
      const tris = acc.count / 3;
      if (/right/.test(n.name || "")) rightTris += tris;
      else if (/left/.test(n.name || "")) leftTris += tris;
      const a = mars.accessors[pr.attributes.POSITION];
      if (/mars_left_ground/.test(n.name || "")) leftGroundMax = Math.max(leftGroundMax, a.max[0]);
      if (/mars_right_ground/.test(n.name || "")) rightGroundMin = Math.min(rightGroundMin, a.min[0]);
    }
  }
  assert.equal(leftTris, 43456); assert.equal(rightTris, 43891);
  assert.ok(Math.abs(leftGroundMax - 30) < 0.05, "left ground overflows ~30 m past X = 0, got " + leftGroundMax);
  assert.ok(Math.abs(rightGroundMin + 30) < 0.05, "right ground overflows ~30 m past X = 0, got " + rightGroundMin);
  const iss = glbJson("gravity-sandbox/env/" + A.ENV_FILES.iss);
  assert.deepEqual(iss.materials.map((m) => m.name).sort(), ["iss_array", "iss_eva", "iss_hull", "iss_radiator"]);
  const names = iss.nodes.map((n) => n.name).filter(Boolean);
  for (const n of ["iss_right_hull", "iss_right_array", "iss_right_radiator", "iss_right_eva", "iss_left_eva"]) assert.ok(names.includes(n), n);
  assert.equal(statSync(new URL("gravity-sandbox/env/" + A.ENV_FILES.iss, pub)).size, 1605424);
  assert.equal(statSync(new URL("gravity-sandbox/env/" + A.SKY_FILES.iss, pub)).size, 61484);
  assert.equal(statSync(new URL("gravity-sandbox/env/" + A.ENV_FILES.mars, pub)).size, 3387684);
  let issLeftTris = 0, issRightTris = 0, staMin = [Infinity, Infinity, Infinity], staMax = [-Infinity, -Infinity, -Infinity];
  for (const n of iss.nodes) {
    if (n.mesh == null || /collider|play_area|spawn/i.test(n.name || "")) continue;
    for (const pr of iss.meshes[n.mesh].primitives) {
      const acc = pr.indices != null ? iss.accessors[pr.indices] : iss.accessors[pr.attributes.POSITION];
      const tris = acc.count / 3;
      if (/right/.test(n.name || "")) issRightTris += tris;
      else if (/left/.test(n.name || "")) issLeftTris += tris;
      const a = iss.accessors[pr.attributes.POSITION];
      if (/iss_right_(hull|array|radiator)/.test(n.name || "")) {
        for (let i = 0; i < 3; i++) { staMin[i] = Math.min(staMin[i], a.min[i]); staMax[i] = Math.max(staMax[i], a.max[i]); }
        assert.ok(a.min[0] > 3, n.name + " station stays off the 4x4 play area, min X " + a.min[0]);
      }
    }
  }
  assert.equal(issLeftTris, 912); assert.equal(issRightTris, 37182);
  assert.ok(Math.abs(staMin[0] - 100.207) < 0.05 && Math.abs(staMax[0] - 169.299) < 0.05, "station x " + staMin[0] + ".." + staMax[0]);
  const scene = read("gravity-sandbox/gs-scene.js");
  assert.match(scene, /iss: \[0\.3512, 0\.8029, -0\.4817\]/);
  assert.match(scene, /ISS_EARTHSHINE/);
  assert.match(scene, /0x8FB8DC/);
  assert.match(scene, /fitIssShadowCamera/);
  assert.match(scene, /issSky\.rotation\.x \+=/);
  assert.ok(!/iss\.(rotation|position)\./.test(scene), "the station mesh is not rotated or moved");
});
