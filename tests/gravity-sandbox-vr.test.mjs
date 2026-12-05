// Split-World Gravity Sandbox VR: page wiring, the no-text headset rule (T11, T12), URL state, and Angelo's asset
// contract on the code-built placeholders, without a headset.
//   node --test tests/gravity-sandbox-vr.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import * as THREE from "../public/vendor/three/three.module.min.js";
import { parseState, serializeState, DEFAULTS } from "../public/gravity-sandbox/gs-state.js";
import { studentStrings, auditStrings, WORLD_NAMES, UI } from "../public/gravity-sandbox/gs-strings.js";
import { WORLD_ORDER, TRAY_KINDS, WORLDS, OBJECTS } from "../public/gravity-sandbox/gs-config.js";
import * as A from "../public/gravity-sandbox/gs-assets.js";

const pub = new URL("../public/", import.meta.url);
const read = (n) => readFileSync(new URL(n, pub), "utf8");
const walk = (d) => readdirSync(new URL(d, pub)).flatMap((f) => statSync(new URL(d + f, pub)).isDirectory() ? walk(d + f + "/") : [d + f]);
const FILES = ["study-gravity-sandbox.html", ...walk("gravity-sandbox/")];
const JS = FILES.filter((f) => f.endsWith(".js"));

test("page loads the sandbox with one cache-bust version, the Study library lists it with the VR badge", () => {
  const page = read("study-gravity-sandbox.html");
  const vers = [...page.matchAll(/gravity-sandbox\/[\w-]+\.(?:js|css)\?v=(\w+)/g)].map((m) => m[1]);
  assert.ok(vers.length >= 2); assert.equal(new Set(vers).size, 1);
  assert.match(page, /src="gravity-sandbox\/gs-page-ui\.js"/); assert.match(page, /id="studyBackBtn"/); assert.match(page, /astro-course\/story-return\.js/);
  for (const m of page.matchAll(/(?:src|href)="(gravity-sandbox\/[\w.-]+)\?/g)) assert.ok(existsSync(new URL(m[1], pub)), m[1]);
  assert.match(read("study.html"), /id: "gravity-sandbox",\s*kind: "builtin",[\s\S]*?file: "study-gravity-sandbox\.html",\s*vr: true/);
  const main = read("gravity-sandbox/gs-main.js");
  assert.match(main, /isSessionSupported\("immersive-vr"\)/); assert.match(main, /"hand-tracking"/); assert.match(main, /setReferenceSpaceType\("local-floor"\)/);
  assert.match(main, /from "\.\.\/night-sky\/ns-input\.js"/, "same XR input shell as the Gravity Force Lab");
  for (const f of JS) for (const m of read(f).matchAll(/from "\.\/([\w-]+\.js)"/g)) assert.ok(existsSync(new URL("gravity-sandbox/" + m[1], pub)), f + " imports " + m[1]);
});

test("T11 and T12: every student-facing string has no digits, no questions, no task copy, and never mentions air or drag", () => {
  assert.deepEqual(auditStrings(studentStrings()), []);
  // the static page text and attributes too
  const page = read("study-gravity-sandbox.html").replace(/<head>[\s\S]*<\/head>/, "").replace(/<svg[\s\S]*?<\/svg>/g, "");
  const visible = [...page.matchAll(/>([^<>]+)</g)].map((m) => m[1].trim()).filter(Boolean);
  const attrs = [...page.matchAll(/aria-label="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(auditStrings([...visible, ...attrs]), []);
  for (const s of [...visible, ...attrs]) assert.ok(studentStrings().includes(s) || s === "Sandbox controls", "page copy lives in gs-strings.js: " + s);
  assert.ok(auditStrings(["Predict the landing", "air", "9.8", "How far?"]).length >= 4, "the audit catches violations");
  assert.deepEqual(Object.keys(WORLD_NAMES), WORLD_ORDER);
});

test("headset rule: no panel, no HUD, and the only 3D text is a world name on the switcher", () => {
  const scene = read("gravity-sandbox/gs-scene.js"), main = read("gravity-sandbox/gs-main.js");
  const fills = [...scene.matchAll(/fillText\(([^,]+),/g)].map((m) => m[1].trim()); assert.deepEqual(fills, ["name"]);
  assert.match(scene, /nameTexture\(T, WORLD_NAMES\[w\]/);
  assert.ok(!/<text/.test(read("gravity-sandbox/art/icons/worlds/earth.svg")), "world names are not baked into the SVG");
  for (const f of JS) { const t = read(f); assert.ok(!/XRPanel|gf-xr|numeralTexture|toFixed\(/.test(t.replace(/\/\/.*$/gm, "")), "no panel or number formatting in " + f); }
  assert.ok(!/fillText|textContent\s*=\s*[^U]/.test(main.replace(/textContent = UI\.\w+/g, "").replace("statusEl.textContent = msg", "")), "main writes only gs-strings copy");
  for (const m of main.matchAll(/fail\(([^)]*)\)/g)) if (m[1] !== "msg") assert.match(m[1], /^UI\.\w+$/, "status copy comes from gs-strings");
  assert.ok(!/toggle|vacuum|air\b/i.test(JSON.stringify(UI)), "no air toggle in the UI");
});

test("physics constants live only in gs-config.js, with the open Jupiter flag marked TODO-J1", () => {
  const cfg = read("gravity-sandbox/gs-config.js"); assert.match(cfg, /TODO-J1/); assert.match(cfg, /PROVISIONAL/);
  for (const f of JS.filter((f) => !f.endsWith("gs-config.js"))) { const t = read(f); assert.ok(!/\b(9\.8|1\.62|3\.73|24\.8|1\.225|7\.26|0\.145)\b/.test(t), "physics literal outside the config in " + f); }
  assert.deepEqual(Object.keys(WORLDS), WORLD_ORDER); for (const k of [...TRAY_KINDS, "labball"]) assert.ok(OBJECTS[k].m > 0 && OBJECTS[k].cd > 0 && OBJECTS[k].a > 0, k);
});

test("URL state: defaults, invalid values fall back, unknown params survive a round trip", () => {
  assert.deepEqual([parseState("").left, parseState("").right], [DEFAULTS.left, DEFAULTS.right]);
  const s = parseState("?left=ISS&right=pluto&lock=left,bogus&ui=0&v=x&calm=1&utm=a#x");
  assert.equal(s.left, "iss"); assert.equal(s.right, "moon"); assert.deepEqual(s.lock, ["left"]); assert.equal(s.ui, false); assert.equal(s.v, 1);
  assert.equal(serializeState(s), "left=iss&lock=left&ui=0&calm=1&utm=a"); assert.equal(serializeState(parseState("")), "");
  assert.equal(parseState("https://popboard.us/study-gravity-sandbox.html?left=mars").left, "mars");
  for (const bad of [null, undefined, "%%%", "?lock=", 42]) assert.doesNotThrow(() => parseState(bad));
});

test("asset contract: placeholders satisfy the same readers Angelo's GLBs will (collider, grip, rig nodes, border line)", () => {
  for (const kind of [...TRAY_KINDS, "labball"]) {
    const root = A.placeholderThrowable(THREE, kind); const info = A.prepareThrowable(THREE, root);
    assert.equal(info.collider.source, "collider", kind); assert.ok(info.collider.contact > 0.001 && info.collider.contact < 0.2, kind);
    assert.ok(info.hasGrip, kind); root.traverse((o) => { if (A.COLLIDER_RE.test(o.name)) assert.equal(o.visible, false, "collider hidden " + kind); });
  }
  // a GLB without a collider child falls back to its bounds; mass_kg extras are read but never override gs-config
  const bare = new THREE.Group(); bare.add(new THREE.Mesh(new THREE.SphereGeometry(0.05))); bare.userData.mass_kg = 0.2;
  const bi = A.prepareThrowable(THREE, bare); assert.equal(bi.collider.source, "bounds"); assert.ok(Math.abs(bi.collider.radius - 0.05) < 1e-6); assert.equal(bi.massKg, 0.2); assert.equal(bi.hasGrip, false);
  const rig = A.placeholderRig(THREE); const ri = A.prepareRig(THREE, rig); assert.ok(ri);
  assert.ok(Math.abs(ri.dir.z + 1) < 1e-9, "launch_dir -Z"); assert.ok(ri.buttonTravel > 0, "button presses down -Y"); assert.ok(Math.abs(ri.restA.y - ri.restB.y) < 1e-12, "same release height");
  const broken = A.placeholderRig(THREE); broken.remove(broken.getObjectByName("launch_dir")); assert.equal(A.prepareRig(THREE, broken), null, "missing node: keep the placeholder");
  const tray = A.placeholderTray(THREE); tray.position.x = 0.3; tray.updateMatrixWorld(true); const ti = A.prepareTray(THREE, tray); assert.ok(ti.hasBorderLine); assert.ok(Math.abs(ti.offsetX) < 1e-12);
  assert.deepEqual(Object.keys(A.MODEL_FILES).sort(), [...TRAY_KINDS, "rig", "tray"].sort());
  for (const f of Object.values(A.MODEL_FILES)) assert.match(f, /^[a-z_]+_meshopt\.glb$/);
  assert.equal(A.MODEL_BASE, "models/"); for (const n of A.SHIPPED) assert.ok(existsSync(new URL("gravity-sandbox/models/" + A.MODEL_FILES[n], pub)), "shipped GLB exists: " + n);
});

test("no em or en dashes, no secrets, no GLBs until Angelo delivers", () => {
  for (const f of [...FILES.filter((f) => !/\.(glb|png|jpg|webp)$/i.test(f)), "../tests/gravity-sandbox-vr.test.mjs", "../tests/gs-sim.test.mjs"]) {
    const t = read(f); assert.ok(!/[\u2013\u2014]/.test(t), `dash in ${f}`);
    if (!f.startsWith("..")) assert.ok(!/(SWOLE_OWNER_PASSWORD|FIREBASE_LOGIN_CODE|XAI_API_KEY|sk-[A-Za-z0-9]{20,}|AIza[0-9A-Za-z_-]{30,})/.test(t), `secret-like text in ${f}`);
  }
  const expected = [
    ...A.SHIPPED.map((n) => "gravity-sandbox/models/" + A.MODEL_FILES[n]),
    ...A.SHIPPED_ALBEDO_B.map((n) => "gravity-sandbox/models/" + A.ALBEDO_B_FILES[n]),
    "gravity-sandbox/art/earth_1k.webp",
    ...A.SHIPPED_ENV.map((w) => "gravity-sandbox/env/" + A.ENV_FILES[w]),
    ...A.SHIPPED_SKY.map((w) => "gravity-sandbox/env/" + A.SKY_FILES[w]),
  ];
  assert.deepEqual(FILES.filter((f) => /\.(glb|gltf|ktx2|png|jpg|webp)$/i.test(f)).sort(), expected.sort());
});

test("each throwable pair looks different: placeholders carry a mark, GLB pair B swaps a cloned albedo", () => {
  for (const kind of TRAY_KINDS) {
    assert.equal(A.ALBEDO_B_FILES[kind], A.MODEL_FILES[kind].replace(/_meshopt\.glb$/, "_albedo_b.png"), kind);
    assert.equal(A.albedoBPath(kind), A.SHIPPED_ALBEDO_B.includes(kind) && A.SHIPPED.includes(kind) ? "models/" + A.ALBEDO_B_FILES[kind] : null, "albedo_b only requested once shipped: " + kind);
    const a = A.placeholderThrowable(THREE, kind, undefined, "a"), b = A.placeholderThrowable(THREE, kind, undefined, "b");
    assert.equal(a.userData.variant, "a"); assert.equal(b.userData.variant, "b");
    const hex = (root) => { const c = []; root.traverse((o) => { if (o.isMesh && o.visible && o.material && o.material.color) c.push(o.material.color.getHex()); }); return c; };
    let marks = 0; b.traverse((o) => { if (o.name === "pairMark") marks++; });
    assert.ok(marks > 0 || JSON.stringify(hex(a)) !== JSON.stringify(hex(b)), kind + " pair is visibly different");
    const ia = A.prepareThrowable(THREE, a), ib = A.prepareThrowable(THREE, b);
    assert.ok(ia.hasGrip && ib.hasGrip); assert.ok(Math.abs(ia.collider.contact - ib.collider.contact) < 1e-6, kind + " contact radius matches");
  }
  assert.equal(A.albedoBPath("tray"), null);
  const tex = new THREE.Texture(), root = new THREE.Group();
  const mat = new THREE.MeshLambertMaterial({ map: new THREE.Texture() }), mesh = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), mat);
  root.add(mesh); const kept = mesh.material;
  assert.equal(A.applyAlbedoB(THREE, root, null), false); assert.equal(mesh.material, kept);
  assert.equal(A.applyAlbedoB(THREE, root, tex), true);
  assert.notEqual(mesh.material, kept); assert.equal(mesh.material.map, tex);
  assert.equal(tex.flipY, false); assert.equal(tex.colorSpace, THREE.SRGBColorSpace);
  assert.match(read("gravity-sandbox/gs-scene.js"), /loadAlbedoB/);
  assert.match(read("gravity-sandbox/gs-scene.js"), /o\.id\.startsWith\("right:"\) \? "b"/);
  assert.match(read("gravity-sandbox/gs-scene.js"), /if \(o\.id\.startsWith\("right:"\)\) applyAlbedoB/);
  for (const n of A.SHIPPED_ALBEDO_B) assert.ok(existsSync(new URL("gravity-sandbox/models/" + A.ALBEDO_B_FILES[n], pub)), "shipped pair albedo exists: " + n);
});

test("Leo art pass: ribbon tints, non-additive bright worlds, swappable border, no Moon stars, env stubs never 404", async () => {
  const scene = read("gravity-sandbox/gs-scene.js");
  for (const hex of ["E69F00", "00C2D7", "E36AA5", "F0E442", "D55E00", "C77DFF"]) assert.match(scene, new RegExp("0x" + hex));
  assert.match(scene, /RIBBON_NORMAL = Object\.freeze\(\["earth", "jupiter", "iss"\]\)/);
  assert.match(scene, /BORDER_STYLES = Object\.freeze\(\["aurora", "lattice", "frost"\]\)/);
  assert.ok(!/PointsMaterial/.test(scene), "no star points (Moon has no daylight stars)");
  assert.ok(!/KTX2|basis/i.test(JS.map(read).join("\n")), "KTX2 dropped");
  for (const w of WORLD_ORDER) { assert.equal(A.envPath(w), A.SHIPPED_ENV.includes(w) ? "env/" + A.ENV_FILES[w] : null); assert.equal(A.skyPath(w), A.SHIPPED_SKY.includes(w) ? "env/" + A.SKY_FILES[w] : null); }
  const main = read("gravity-sandbox/gs-main.js"); assert.match(main, /q\.get\("xrsim"\) === "1"/);
  for (const k of A.SHIPPED) assert.ok(FILES.includes("gravity-sandbox/models/" + A.MODEL_FILES[k]), "shipped file exists: " + k);
});

test("Leo round 2: XR ribbons double width, soft border without a slab, lab ball colors, phone hides switchers", () => {
  const scene = read("gravity-sandbox/gs-scene.js"), main = read("gravity-sandbox/gs-main.js");
  assert.match(main, /ribbonScale = presenting \|\| xrSim \? 2 : 1/);
  assert.ok(!/BoxGeometry\(0\.03, ROOM\.headroom/.test(scene), "no pillar slab");
  assert.match(scene, /#F2E8D0/); assert.match(scene, /#1B2A55/);
  assert.match(main, /setSwitchersVisible\(!layout\.phone/); assert.match(scene, /castShadow = true; key\.shadow\.mapSize\.set\(2048, 2048\)/);
  assert.deepEqual(A.LIGHTEN_B, [], "v2.1 bowling B is already cream; no page-side lightening");
});

test("Angelo env v1: all five worlds shipped with credits, masses from the relay", () => {
  assert.deepEqual([...A.SHIPPED_ENV], WORLD_ORDER); assert.ok(FILES.includes("gravity-sandbox/env/CREDITS.md"));
  assert.equal(OBJECTS.bowling.m, 7.26); assert.equal(OBJECTS.rock.m, 0.4); assert.equal(OBJECTS.hammer.m, 1.32);
  assert.equal(OBJECTS.wrench.m, 0.45); assert.equal(OBJECTS.feather.m, 0.0008); assert.equal(OBJECTS.labball.m, 0.15);
  assert.match(read("gravity-sandbox/gs-config.js"), /Angelo relay, Tesla-checked per Angelo; pending Dimitry/);
  const scene = read("gravity-sandbox/gs-scene.js"); assert.match(scene, /disposeEnv\(/); assert.match(scene, /toneMapped = false/);
});

test("Leo round 3: veil shader with drift and edge glow, Moon-only 2048 shadows, per-half light mask", async () => {
  const scene = read("gravity-sandbox/gs-scene.js"), main = read("gravity-sandbox/gs-main.js");
  assert.match(scene, /mix\(0\.25, 0\.10, smoothstep\(0\.0, 1\.7, y\)\)/); assert.match(scene, /exp\(-min\(dEnd, dTop\) \/ 0\.025\)/);
  assert.equal((scene.match(/castShadow = true; key\.shadow/g) || []).length, 2, "only the Moon key (env and fallback) casts");
  assert.match(main, /updateLightMask\(scene\)/);
  const S = await import("../public/gravity-sandbox/gs-scene.js");
  const THREE = await import("../public/vendor/three/three.module.min.js"); const sc = new THREE.Scene();
  const a = new THREE.DirectionalLight(); a.userData.side = "left"; const b = new THREE.DirectionalLight(); b.userData.side = "right"; b.castShadow = true;
  const h = new THREE.HemisphereLight(); h.userData.side = "right"; sc.add(a, b, h); S.updateLightMask(sc);
  assert.deepEqual([...S.LIGHT_MASK.uDirSide.value.slice(0, 2)], [1, -1], "shadow casters first, as three.js sorts them");
  assert.equal(S.LIGHT_MASK.uHemiSide.value[0], 1);
});

test("Moon shadow pass is per half: casters discard depth on the other side of X = 0", () => {
  const scene = read("gravity-sandbox/gs-scene.js");
  assert.match(scene, /if \(uShadowSide \* vGsSX < 0\.0\) discard;/); assert.match(scene, /onBeforeShadow = /);
  assert.equal((scene.match(/key\.shadow\.camera\.userData\.side = side/g) || []).length, 2);
});

test("Angelo v2.1: table 0.911, rig mount 0.900 with balls 0.175 past the edge, hammer yaw flipped, env v1.1 names", async () => {
  const { ROOM, RIG } = await import("../public/gravity-sandbox/gs-config.js");
  const G = await import("../public/gravity-sandbox/gs-sim.js");
  assert.equal(ROOM.tableTop, 0.911); assert.equal(ROOM.rigMountY, 0.900);
  assert.equal(RIG.height, 1); assert.equal(ROOM.rigMountY + 0.10, RIG.height);
  const a = G.defaultRigAnchors("right");
  assert.deepEqual(a.restA, [1.03 - 0.06, 1, ROOM.tableFarZ - 0.175]);
  assert.deepEqual(a.restB, [1.03 + 0.06, 1, ROOM.tableFarZ - 0.175]);
  assert.equal(G.trayYaw("right", "hammer"), Math.PI / 2); assert.equal(G.trayYaw("left", "hammer"), -Math.PI / 2);
  assert.match(A.ENV_FILES.earth, /v1_1_meshopt/); assert.match(A.SKY_FILES.mars, /v1_1/); assert.match(A.SKY_FILES.iss, /v1_1/);
  assert.match(read("gravity-sandbox/gs-assets.js"), /alphaToCoverage = true/);
  assert.ok(!/env_earth_meshopt\.glb/.test(FILES.filter((f)=>f.endsWith(".glb")).join("\n")), "old v1 env GLBs are not shipped");
});
