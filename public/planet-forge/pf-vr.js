// Planet Forge VR: the same world as the 2D scene, built from true voxels (pf-voxel.js), with a Quest console (pf-vrpanel.js).
// Shared state: every change goes through pf-ui.js (api.apply) and the pf-model.js setters, so VR and desktop never diverge and
// leaving VR keeps everything. ?xrsim=1 runs the same scene flat in the page (mouse orbit, click the console) for previews and tests.
import * as THREE from "../vendor/three/three.module.min.js";
import { OrbitControls } from "../vendor/three/OrbitControls.js";
import { XRInput } from "../night-sky/ns-input.js";
import { REFERENCE_WORLDS } from "./pf-config.js?v=20261211c";
import { setPhys, setStyle, shrinkToBlackHole } from "./pf-model.js?v=20261211c";
import { VOX, buildVoxels, buildSky, buildHostStar } from "./pf-voxel.js?v=20261212c";
import { PANEL, createUI, normTab, layout, act, hitTest, paint } from "./pf-vrpanel.js?v=20261212c";

// Stage layout in meters (local-floor, viewer at the origin looking down -z). The stage is moved to the head on entry.
const EYE = 1.6;
const MP_HUD_POSE = { pos: [-0.75, 1.2, -0.85], yaw: 0.75, pitch: 0.3 }; // Class Session strip (stage frame): low left, clear of the planet and the console (right)
const PLANET_POS = new THREE.Vector3(0, 1.45, -1.9);
// well to the right of the planet and a little nearer, turned gently in toward the viewer: clear of rings, moon tracks and the black hole disk
const PANEL_POS = new THREE.Vector3(1.1, 1.3, -0.86);
const HOST_OFF = new THREE.Vector3(-0.55, 0.38, 0.3); // up and to the left of the planet, as in 2D; scaled by star distance
const PANEL_W = 0.85, PANEL_H = PANEL_W * PANEL.H / PANEL.W;
const STEP_MS = 100; // SCENE.fps = 10: the voxel world steps like the 2D scene
const SLICE_MS = 3; // planet shell colors are filled in slices of at most this much time per frame
const SLICE_SYNC_MS = 6; // after a press the new body gets a bigger slice, still never the whole job in one frame
const SIM_CAM = { pos: new THREE.Vector3(0.48, 1.62, 1.62), target: new THREE.Vector3(0.48, 1.42, -1.4) };
const WORLD_ALIAS = { pulsar: "neutron", "neutron-star": "neutron", whitedwarf: "sirius-b", "white-dwarf": "sirius-b", blackhole: "@blackhole", "black-hole": "@blackhole" };

// sRGB byte -> linear float, so the palette survives the sRGB output encode exactly (unlit, no tone mapping)
const LIN = new Float32Array(256).map((_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); });

// One InstancedMesh per voxel layer, reused frame to frame. Layers with a key keep their matrices until the key changes.
function makePool(parent, geo, mats) {
  const meshes = new Map();
  function get(id, n, overlay) {
    let m = meshes.get(id);
    if (m && (m.cap < n || m.overlay !== overlay)) { parent.remove(m.mesh); m.mesh.dispose(); meshes.delete(id); m = null; }
    if (!m) {
      const cap = Math.max(256, 2 ** Math.ceil(Math.log2(Math.max(1, n))));
      const mesh = new THREE.InstancedMesh(geo, overlay ? mats.overlay : mats.solid, cap);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
      mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false; mesh.name = id;
      if (overlay) mesh.renderOrder = 10;
      parent.add(mesh);
      m = { mesh, cap, key: null, overlay };
      meshes.set(id, m);
    }
    return m;
  }
  function matrices(m, L) {
    const a = m.mesh.instanceMatrix.array, { pos, scl, n } = L;
    for (let i = 0; i < n; i++) {
      const e = i * 16, s = scl[i];
      a[e] = s; a[e + 1] = 0; a[e + 2] = 0; a[e + 3] = 0;
      a[e + 4] = 0; a[e + 5] = s; a[e + 6] = 0; a[e + 7] = 0;
      a[e + 8] = 0; a[e + 9] = 0; a[e + 10] = s; a[e + 11] = 0;
      a[e + 12] = pos[i * 3]; a[e + 13] = pos[i * 3 + 1]; a[e + 14] = pos[i * 3 + 2]; a[e + 15] = 1;
    }
    m.mesh.instanceMatrix.needsUpdate = true;
  }
  function colors(m, L) {
    const a = m.mesh.instanceColor.array, c = L.col;
    for (let i = 0, n = L.n * 3; i < n; i++) a[i] = LIN[c[i]];
    m.mesh.instanceColor.needsUpdate = true;
  }
  return {
    meshes,
    upload(L) {
      const m = get(L.id, L.n, !!L.overlay);
      if (L.key == null || L.key !== m.key) { matrices(m, L); m.key = L.key == null ? null : L.key; }
      colors(m, L);
      m.mesh.count = L.n; m.mesh.visible = L.n > 0;
      if (L.quat) m.mesh.quaternion.set(L.quat[0], L.quat[1], L.quat[2], L.quat[3]); else m.mesh.quaternion.identity();
    },
    keep(ids) { for (const [id, m] of meshes) if (!ids.has(id)) { m.mesh.count = 0; m.mesh.visible = false; } },
    count() { let n = 0; for (const m of meshes.values()) if (m.mesh.visible) n += m.mesh.count; return n; }
  };
}

// api (from pf-ui.js): state(), apply(next), view(), step(), frame(), animating(), art, setActive(on), toCard()
export function createForgeVR(api) {
  const q = new URLSearchParams(location.search);
  let renderer = null, scene, camera, stage, anchor, body, overG, hostG, skyG, panel, tex, pg, input = null, controls = null;
  let pools = null, altSprites = null, mode = null, placed = false, drag = null, frozen = null, lightDirty = true, pendingCard = false;
  let ui = createUI(q.get("vrtab")), items = [], hoverBy = [null, null], mouseHover = null;
  let lastS = null, lastArt = -1, lastStep = 0, lastPaint = 0, paintDirty = true, paintedS = null, job = null;
  const stats = { total: 0, buildMs: 0, jobMs: 0, fps: 0, frames: 0, t0: performance.now(), kind: "" };
  const NONE = new Set(), wP = new THREE.Vector3(), wH = new THREE.Vector3(), wC = new THREE.Vector3();
  const ray = new THREE.Raycaster(), tmpV = new THREE.Vector3(), tmpQ = new THREE.Quaternion();
  // Class Session layer (only when pf-ui.js booted a class context): presence, HUD strip, passthrough
  const mpCtx = ["board", "teacher", "mp", "mplocal", "mplite"].some((k) => q.has(k));
  let mp = null, mpLoading = false, xrMode = null;

  const canvas = document.createElement("canvas");
  canvas.className = "pf-vrcanvas"; canvas.setAttribute("aria-label", "Planet Forge voxel preview. Drag to orbit, click the console.");
  const simBar = document.createElement("div"); simBar.className = "pf-vrbar"; simBar.hidden = true; document.body.classList.remove("pf-xrsim");
  const simExit = document.createElement("button"); simExit.type = "button"; simExit.className = "pf-btn"; simExit.textContent = "EXIT PREVIEW";
  const simTip = document.createElement("span"); simTip.className = "pf-vrtip"; simTip.textContent = "Drag: orbit. Shift or right drag: turn the planet. Click the console.";
  simBar.append(simExit, simTip);
  document.body.append(canvas, simBar);
  simExit.addEventListener("click", () => exitSim());

  function setup() {
    if (renderer) return;
    // alpha only in a class context, so Class Passthrough can clear to alpha 0; solo keeps its opaque context byte for byte
    renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: mpCtx, powerPreference: "high-performance", preserveDrawingBuffer: q.get("xrsim") === "1" });
    window.__pfRenderer = renderer; // probe hook: renderer.info.render.calls / triangles
    if (mpCtx) renderer.setClearAlpha(1);
    renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.xr.enabled = true;
    renderer.xr.setReferenceSpaceType("local-floor");
    scene = new THREE.Scene(); scene.background = new THREE.Color(0x050a14);
    camera = new THREE.PerspectiveCamera(50, 1, 0.02, 100);
    camera.position.copy(SIM_CAM.pos);
    stage = new THREE.Group(); scene.add(stage);
    anchor = new THREE.Group(); anchor.position.copy(PLANET_POS); stage.add(anchor);
    body = new THREE.Group(); body.scale.setScalar(VOX.size); anchor.add(body);
    hostG = new THREE.Group(); hostG.scale.setScalar(VOX.size); stage.add(hostG);
    skyG = new THREE.Group(); skyG.position.set(0, EYE, 0); stage.add(skyG);
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const mats = { solid: new THREE.MeshBasicMaterial({ color: 0xffffff }), overlay: new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, depthWrite: false }) };
    overG = new THREE.Group(); overG.scale.setScalar(VOX.size); anchor.add(overG); // R and h labels: they do not turn with the planet, so they stay readable
    const makeAltSprite = (text, color) => {
      const c = document.createElement("canvas"); c.width = 96; c.height = 96;
      const g = c.getContext("2d");
      g.font = '700 56px "Inter", system-ui, sans-serif'; g.fillStyle = color; g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText(text, 48, 48);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter;
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthTest: false, depthWrite: false }));
      const s = 0.082 / VOX.size; sp.scale.set(s, s, 1); sp.renderOrder = 30; sp.visible = false; overG.add(sp); return sp;
    };
    altSprites = { R: makeAltSprite("R", "#56B4E9"), h: makeAltSprite("h", "#E6A82E") };
    pools = { body: makePool(body, geo, mats), over: makePool(overG, geo, mats), host: makePool(hostG, geo, mats), sky: makePool(skyG, geo, mats) };
    // the console: one canvas texture, repainted about 3 times a second (PANEL.REPAINT_MS) or right after a press
    const pc = document.createElement("canvas"); pc.width = PANEL.W; pc.height = PANEL.H; pg = pc.getContext("2d");
    tex = new THREE.CanvasTexture(pc); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    panel = new THREE.Mesh(new THREE.PlaneGeometry(PANEL_W, PANEL_H), new THREE.MeshBasicMaterial({ map: tex })); // depth tested, so a controller or hand in front of it is never hidden by it
    panel.renderOrder = 20; stage.add(panel);
    resetPanel();
    addEventListener("resize", resize);
    api.mpReady = () => ensureMp();
  }
  async function ensureMp() {
    if (!renderer || mp || mpLoading || !api.mp || !api.mp.rt) return;
    mpLoading = true;
    try {
      const { attachLabXr } = await import("../vr-mp/vr-mp-lab.js");
      const env = () => [skyG]; // the voxel sky is the virtual backdrop Class Passthrough hides; the planet and its host star stay
      const mpAnchor = () => { stage.updateMatrixWorld(true); const p = anchor.getWorldPosition(new THREE.Vector3()); return { x: p.x, y: p.y, z: p.z, yaw: stage.rotation.y }; };
      mp = await attachLabXr(THREE, { boot: api.mp, renderer, scene, camera, anchor: mpAnchor, environment: env, hudPose: MP_HUD_POSE, hudParent: stage, isAr: () => xrMode === "immersive-ar", reducedMotion: () => !api.animating() });
      api.mpApply = () => mp && mp.applyPolicy(); api.mpAnchor = mpAnchor; api.mpEnvironment = env;
    } catch (e) { console.warn("Planet Forge: Class Session layer unavailable", e); }
    mpLoading = false;
  }

  function resetPanel() { panel.position.copy(PANEL_POS); panel.lookAt(stage.localToWorld(new THREE.Vector3(0, EYE, 0))); }
  // The controller rig is built before setSession (PopBoard Quest convention), so the first select is never missed.
  function rig() {
    if (input) return;
    input = new XRInput(THREE, renderer, scene, {
      onHover: (i) => { if (drag && drag.who === i) { dragTo(freshRay(i)); return; } const h = hitPanel(freshRay(i)); input.setRayLength(i, h ? h.distance : 5); hoverBy[i] = h ? hitTest(items, h.px, h.py) : null; setHover((hoverBy[i] || hoverBy[1 - i] || {}).id || null); },
      onSelectStart: (i) => { const r = freshRay(i); if (mp && mp.select(r, ray)) return; const h = hitPanel(r); if (h) press(h, i); }, // the Class Session strip first
      onSelectEnd: (i) => { if (drag && drag.who === i) drag = null; },
      onScrubHours: (hours) => spin(hours * 15.041 * Math.PI / 180),
      onTogglePanel: () => { panel.visible = !panel.visible; }
    });
  }
  // fresh matrices before every ray, or the ray lags one frame behind the hand (and misses small targets)
  function freshRay(i) {
    const st = input.ctrl[i]; st.c.updateMatrixWorld(true); panel.updateWorldMatrix(true, false);
    return input.rayOf(i);
  }
  function hitPanel(r) {
    if (!panel.visible) return null;
    ray.set(r.origin, r.dir);
    const h = ray.intersectObject(panel, false)[0];
    if (!h || !h.uv) return null;
    return { distance: h.distance, px: h.uv.x * PANEL.W, py: (1 - h.uv.y) * PANEL.H };
  }
  function setHover(id) { if (ui.hover !== id) { ui = { ...ui, hover: id }; paintDirty = true; lastPaint = 0; } } // hover feedback is not throttled
  function press(h, who) {
    const it = hitTest(items, h.px, h.py);
    if (!it) return;
    if (it.kind === "handle") { drag = { who, dist: h.distance }; return; }
    doAct(it);
  }
  function doAct(it) {
    const S = api.state(), r = act(S, ui, it);
    ui = r.ui;
    if (r.S !== S) api.apply(r.S);
    paintDirty = true; lastPaint = 0;
    if (r.exit) leave(r.exit === "export");
  }
  function dragTo(r) {
    const p = tmpV.copy(r.dir).multiplyScalar(drag.dist).add(r.origin);
    stage.worldToLocal(p); panel.position.copy(p);
    camera.getWorldPosition(tmpV); panel.lookAt(tmpV);
  }
  // turn the planet (grip sweep, thumbstick, or shift-drag in the preview); the light stays with the host star
  function spin(rad, pitch = 0) {
    if (rad) body.rotateOnWorldAxis(new THREE.Vector3(0, 1, 0).applyQuaternion(stage.quaternion), rad);
    if (pitch) body.rotateOnWorldAxis(new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion), pitch); // screen-right, so it still works after a yaw
    lightDirty = true;
  }

  // ---------- the voxel world ----------
  function localDir(from, to) {
    const d = to.clone().sub(from).normalize();
    body.getWorldQuaternion(tmpQ).invert();
    return d.applyQuaternion(tmpQ).toArray();
  }
  function hostPlace(view, nonplanet) {
    const k = nonplanet ? 1 : 0.85 + 0.3 * (view.style.distance == null ? 0.5 : view.style.distance); // fixed default light for stars and remnants
    hostG.position.copy(PLANET_POS).addScaledVector(HOST_OFF, k);
  }
  function rebuild(sync) {
    const t0 = performance.now(), f0 = frozen != null ? frozen : api.frame();
    let view = api.view();
    // a frozen frame (vrframe, captures) shows the settled object, never a class-change transition caught mid-way
    if (frozen != null && view.transition) view = { ...view, transition: null };
    const nonplanet = !!view.env && view.env.kind === "NONPLANET"; // stars and remnants have no host star
    hostPlace(view, nonplanet);
    stage.updateMatrixWorld(true);
    const pw = anchor.getWorldPosition(wP), hw = hostG.getWorldPosition(wH), cw = camera.getWorldPosition(wC);
    const L = localDir(pw, hw), eye = localDir(pw, cw);
    if (sync) job = null; // a new world: never finish the old body's colors
    const b = buildVoxels(view, f0, { L, eye, textures: api.art.textures, deferShell: true, reuse: true });
    const ids = new Set(), overIds = new Set();
    let hasJob = false;
    for (const lay of b.layers) {
      const pool = lay.overlay ? pools.over : pools.body;
      (lay.overlay ? overIds : ids).add(lay.id);
      if (lay.job) {
        hasJob = true;
        if (sync || !job) {
          job = { lay, i: 0 };
          const m = pools.body.meshes.get(lay.id);
          if (m && m.key !== lay.key) m.mesh.visible = false; // a different sphere is on its way: hide the old one instead of flashing it
        }
        continue;
      }
      pool.upload(lay);
    }
    if (!hasJob) job = null;
    pools.body.keep(ids); pools.over.keep(overIds);
    const altLay = b.layers.find((l) => l.overlay && l.labels);
    if (altSprites) for (const k of ["R", "h"]) {
      const sp = altSprites[k];
      const lbl = altLay && altLay.labels.find((x) => x.text === k);
      if (lbl) { sp.position.set(lbl.x, lbl.y, lbl.z); sp.visible = true; } else sp.visible = false;
    }
    if (nonplanet) pools.host.keep(NONE); // no host star for a star or a remnant; the light stays at its default direction
    else pools.host.upload(buildHostStar(view.style.star, f0, localDirStage(hw, cw), true));
    pools.sky.upload(buildSky(f0, true));
    stats.total = b.total + (nonplanet ? 0 : pools.host.count()) + pools.sky.count(); stats.kind = b.kind; stats.buildMs = performance.now() - t0;
    lightDirty = false;
  }
  function localDirStage(from, to) { const d = to.clone().sub(from).normalize(); stage.getWorldQuaternion(tmpQ).invert(); return d.applyQuaternion(tmpQ).toArray(); }
  function runJob(budget = SLICE_MS) { // never the whole job in one frame: a press gets a bigger slice, not an unbounded one
    if (!job) return;
    const t0 = performance.now(), { lay } = job, n = lay.job.n;
    while (job.i < n && performance.now() - t0 < budget) { const e = Math.min(n, job.i + 512); lay.job.run(job.i, e); job.i = e; }
    stats.jobMs = performance.now() - t0;
    if (job.i >= n) { const done = job.lay; job = null; pools.body.upload(done); }
  }
  function tick(now) {
    const S = api.state(), nArt = Object.keys(api.art.textures || {}).length;
    const changed = S !== lastS || nArt !== lastArt;
    const due = now - lastStep >= STEP_MS;
    if (due) { lastStep = now; if (frozen == null && api.animating()) api.step(); }
    if (changed || due || lightDirty) rebuild(changed);
    if (changed && job) runJob(SLICE_SYNC_MS);
    lastS = S; lastArt = nArt;
  }
  function maybePaint(now) {
    if (api.state() !== paintedS) paintDirty = true;
    if (!paintDirty || now - lastPaint < PANEL.REPAINT_MS) return;
    items = layout(api.state(), ui);
    paint(pg, items, ui.hover);
    tex.needsUpdate = true;
    paintDirty = false; lastPaint = now; paintedS = api.state();
  }
  function frameLoop(t, xrFrame) {
    const now = performance.now();
    const dt = Math.min(0.1, (now - (stats.last || now)) / 1000); stats.last = now;
    if (mode === "xr") {
      if (!placed && xrFrame) placeAtHead(xrFrame);
      input.update(dt);
    } else if (controls) controls.update();
    tick(now);
    runJob();
    maybePaint(now);
    if (mp) mp.frame(dt, mode === "xr" ? renderer.xr.getCamera() : camera);
    renderer.render(scene, camera);
    stats.frames++;
    if (now - stats.t0 >= 1000) { stats.fps = Math.round(stats.frames * 1000 / (now - stats.t0)); stats.frames = 0; stats.t0 = now; }
  }
  // first presenting frame: put the stage at the head, facing where the viewer looks
  function placeAtHead(xrFrame) {
    const pose = xrFrame.getViewerPose(renderer.xr.getReferenceSpace());
    if (!pose) return;
    const p = pose.transform.position, o = pose.transform.orientation;
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(new THREE.Quaternion(o.x, o.y, o.z, o.w));
    stage.position.set(p.x, p.y - EYE, p.z);
    stage.rotation.set(0, Math.atan2(-fwd.x, -fwd.z), 0);
    placed = true; lightDirty = true;
  }
  function resize() {
    if (!renderer || mode === "xr") return;
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / Math.max(1, innerHeight);
    if (controls) camera.fov = camera.aspect >= 1.2 ? 50 : Math.min(95, 2 * Math.atan(Math.tan(25 * Math.PI / 180) * 1.2 / camera.aspect) * 180 / Math.PI); // portrait previews keep the console in frame
    camera.updateProjectionMatrix();
  }
  function begin(m) {
    mode = m; lastS = null; paintDirty = true; lastPaint = 0; job = null;
    api.setActive(true);
    renderer.setAnimationLoop(frameLoop);
  }
  function leave(toCard) {
    pendingCard = !!toCard;
    if (mode === "xr") { const s = renderer.xr.getSession(); if (s) s.end(); return; }
    if (mode === "sim") exitSim();
  }
  function ended() {
    renderer.setAnimationLoop(null);
    mode = null; drag = null;
    stage.position.set(0, 0, 0); stage.rotation.set(0, 0, 0); placed = false;
    api.setActive(false);
    if (pendingCard) { pendingCard = false; api.toCard(); }
  }

  // ---------- immersive VR (Quest) ----------
  async function enterVR() {
    // requestSession must be the first await, so the click's user activation still counts. immersive-ar (passthrough) only inside
    // a live Class Session on a capable headset, one immersive-vr retry; solo stays immersive-vr
    const opts = { optionalFeatures: ["local-floor", "bounded-floor", "hand-tracking"] }, b = api.mp;
    let session = null; xrMode = "immersive-vr";
    if (b && b.arOk && b.rt && b.rt.st.live) { try { session = await navigator.xr.requestSession("immersive-ar", opts); xrMode = "immersive-ar"; } catch (e) { console.warn("Planet Forge: immersive-ar refused, using immersive-vr", e); } }
    if (!session) session = await navigator.xr.requestSession("immersive-vr", opts);
    try {
      if (mode === "sim") exitSim();
      setup(); rig(); resetPanel(); await ensureMp();
      renderer.xr.setFoveation(1);
      session.addEventListener("end", ended, { once: true });
      await renderer.xr.setSession(session);
      begin("xr");
    } catch (err) { // never leave a headset session open with nothing drawing in it
      try { await session.end(); } catch { /* already ended */ }
      throw err;
    }
  }

  // ---------- ?xrsim=1: the same scene, flat ----------
  function startSim() {
    setup(); ensureMp();
    if (mode) return;
    canvas.classList.add("is-on"); simBar.hidden = false; document.body.classList.add("pf-xrsim"); document.documentElement.classList.add("pf-vr-sim");
    camera.position.copy(SIM_CAM.pos);
    if (!controls) {
      canvas.addEventListener("pointerdown", onDown, { capture: true }); // before OrbitControls sees it
      canvas.addEventListener("pointermove", onMove);
      addEventListener("pointerup", onUp);
      canvas.addEventListener("contextmenu", (e) => e.preventDefault());
      controls = new OrbitControls(camera, canvas);
      controls.enablePan = false; controls.minDistance = 0.4; controls.maxDistance = 4; controls.enableDamping = false;
    }
    controls.target.copy(SIM_CAM.target); controls.update();
    panel.position.copy(PANEL_POS); panel.lookAt(camera.position); // in the preview the console faces the preview camera
    resize();
    begin("sim");
  }
  function exitSim() {
    if (mode !== "sim") return;
    canvas.classList.remove("is-on"); simBar.hidden = true; document.documentElement.classList.remove("pf-vr-sim");
    ended();
  }
  let mouse = null;
  function mouseRay(e) {
    const r = canvas.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
    return { origin: ray.ray.origin.clone(), dir: ray.ray.direction.clone() };
  }
  function onDown(e) {
    const r = mouseRay(e);
    if (mp && mp.select(r, ray)) { e.stopImmediatePropagation(); return; } // the Class Session strip
    const h = hitPanel(r);
    if (h) { controls.enabled = false; mouse = { panel: true }; press(h, "mouse"); return; }
    if (e.shiftKey || e.button === 2) { controls.enabled = false; mouse = { x: e.clientX, y: e.clientY }; }
  }
  function onMove(e) {
    const r = mouseRay(e);
    if (drag && drag.who === "mouse") { dragTo(r); return; }
    if (mouse && mouse.x != null) { spin((e.clientX - mouse.x) * 0.01, (e.clientY - mouse.y) * 0.01); mouse.x = e.clientX; mouse.y = e.clientY; return; }
    const h = hitPanel(r); mouseHover = h ? hitTest(items, h.px, h.py) : null;
    setHover(mouseHover ? mouseHover.id : null);
    canvas.style.cursor = mouseHover ? "pointer" : "";
  }
  function onUp() { mouse = null; if (drag && drag.who === "mouse") drag = null; if (controls) controls.enabled = true; }

  // ---------- hooks for previews and tests (window.pfVR) ----------
  const hooks = {
    setWorld(w) {
      const key = typeof w === "string" ? WORLD_ALIAS[w.toLowerCase()] || w : w;
      if (key === "@blackhole") { api.apply(shrinkToBlackHole(setPhys(api.state(), { M: 1.989e31 }))); return true; } // 10 Suns squeezed inside r_s
      const ref = typeof key === "number" ? REFERENCE_WORLDS[key] : REFERENCE_WORLDS.find((x) => x.id === key || x.name.toLowerCase().startsWith(String(key).toLowerCase()));
      if (ref) api.apply(setPhys(api.state(), { M: ref.M, R: ref.R }));
      return !!ref;
    },
    setPhys(p) { api.apply(setPhys(api.state(), p)); },
    setStyle(p) { api.apply(setStyle(api.state(), p)); },
    setTab(tab, extra = {}) { ui = { ...ui, tab: normTab(tab), sub: null, kp: null, kb: null, ...extra }; paintDirty = true; lastPaint = 0; },
    press(id) { const it = layout(api.state(), ui).find((x) => x.id === id); if (it) doAct(it); return !!it; },
    hover(id) { setHover(id); },
    items() { return layout(api.state(), ui).filter((x) => x.kind === "btn").map((x) => x.id); },
    freeze(f) { frozen = f == null ? null : f === "now" ? api.frame() : f; lightDirty = true; },
    frame() { return api.frame(); },
    orbit(az = 0, el = 0, dist = null) {
      if (!controls) return;
      const off = camera.position.clone().sub(controls.target), sph = new THREE.Spherical().setFromVector3(off);
      sph.theta += az; sph.phi = Math.min(Math.PI - 0.1, Math.max(0.1, sph.phi - el)); if (dist) sph.radius = dist;
      camera.position.copy(controls.target).add(new THREE.Vector3().setFromSpherical(sph)); controls.update(); lightDirty = true;
    },
    spin(yaw = 0, pitch = 0) { spin(yaw, pitch); },
    stats() { const info = renderer ? renderer.info.render : { calls: 0, triangles: 0 }; return { drawCalls: info.calls, triangles: info.triangles, mp: mp ? mp.stats() : null, mode, fps: stats.fps, total: stats.total, kind: stats.kind, buildMs: +stats.buildMs.toFixed(2), jobMs: +stats.jobMs.toFixed(2), instances: pools ? pools.body.count() + pools.host.count() + pools.sky.count() : 0, layers: pools ? [...pools.body.meshes].filter(([, m]) => m.mesh.visible).map(([id, m]) => id + ":" + m.mesh.count) : [] }; },
    state() { return api.state(); },
    ui() { return ui; },
    start: () => startSim(),
    exit: () => leave(false)
  };
  window.pfVR = hooks;
  if (q.get("vrworld")) hooks.setWorld(/^\d+$/.test(q.get("vrworld")) ? +q.get("vrworld") : q.get("vrworld"));
  if (q.get("vrframe") && /^\d+$/.test(q.get("vrframe"))) frozen = +q.get("vrframe");
  return { enterVR, startSim, exitSim, hooks, refresh: () => { paintDirty = true; lastPaint = 0; } };
}
