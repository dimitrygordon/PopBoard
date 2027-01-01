// Atom Builder VR: WebXR session, decay trigger, state bridge, and ?xrsim=1 preview.
import * as THREE from "../../vendor/three/three.module.min.js";
import { createVRSession, VRInput, createVRComfort, isReducedMotion } from "../../shared/vr-kit/index.js";
import {
  describe, isStable, sanitizeAtom, TARGETS, massNumber, charge,
} from "../ab-model.js";
import { createDecay, chargeBadge, chargeNote, meterLevel } from "../ab-decay.js";
import { buildScene } from "./ab-vr-scene.js";
import {
  MODULE_ID, VIEWPOINTS, consoleLayout, hitTest, originHeight, ALLOW_SMOOTH_YAW, SNAP_TURN_DEG,
  UNBOUND_TEXT, SHELL_CAP_DISCLAIMER, PANEL_WORLD_W, PANEL_WORLD_H, BOARD_W, BOARD_H,
} from "./ab-vr-panel-layout.js";
import { installFillTextProbe } from "./ab-vr-text-metrics.js";

const textProbe = installFillTextProbe();

let runtime = null;
const PRESETS = {
  "tgt-h1": { p: 1, n: 0, e: 1 },
  "tgt-he4": { p: 2, n: 2, e: 2 },
  "tgt-c12": { p: 6, n: 6, e: 6 },
  "tgt-c14": { p: 6, n: 8, e: 6 },
};

function query() { return new URLSearchParams(location.search); }
function calmMode() { return query().get("calm") === "1" || isReducedMotion(window); }

async function boot({ xrsim = false } = {}) {
  if (runtime) return runtime;
  const decayData = await fetch(new URL("../ab-decay.json", import.meta.url)).then((r) => r.json());
  const decay = createDecay(decayData);

  const canvas = document.createElement("canvas");
  canvas.style.cssText = "position:fixed;inset:0;width:100%;height:100%;z-index:80;background:#060A14";
  document.body.appendChild(canvas);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(1);
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.shadowMap.enabled = false;
  renderer.xr.enabled = true;
  renderer.xr.setReferenceSpaceType("local-floor");
  renderer.xr.setFramebufferScaleFactor(1.0);
  try { renderer.xr.setFoveation(1); } catch { /* optional */ }

  const camera = new THREE.PerspectiveCamera(xrsim ? 134 : 70, window.innerWidth / window.innerHeight, 0.05, 20);
  camera.position.set(0, 1.2, xrsim ? 1.35 : 0);
  if (xrsim) camera.lookAt(0, 1.05, 1.35 - 1.20);
  const rig = new THREE.Group();
  rig.add(camera);
  const S = buildScene(THREE);
  S.scene.add(rig);
  camera.add(S.fade);
  S.fade.position.set(0, 0, -0.2);

  const state = {
    atom: { p: 1, n: 0, e: 1 },
    history: [],
    eqOpen: false,
    hoverId: null,
    Oy: originHeight(1.2),
    panels: true,
    calm: calmMode(),
    challenge: 0,
    predict: null,
    note: "",
  };

  const comfort = createVRComfort({ rig, viewpoints: VIEWPOINTS, initialViewpointId: "table" });

  const stableCells = [];
  for (let z = 1; z <= 20; z++) {
    for (let n = 0; n <= 30; n++) if (isStable({ p: z, n })) stableCells.push({ z, n });
  }

  function boardState() {
    const a = state.atom;
    const d = describe(a);
    const info = decay.decayOf(a.p, a.n);
    const unbound = !!(info && info.unbound);
    const badge = chargeBadge(a.p, a.e);
    let stabilityLine = d.el ? (d.stable ? "Stable nucleus" : "Unstable: " + (info && info.mode ? info.mode.label : "radioactive")) : "Add a proton to start";
    if (unbound) stabilityLine = UNBOUND_TEXT;
    return {
      ...state,
      p: a.p, n: a.n, e: a.e,
      A: massNumber(a),
      header: d.el ? (d.el.symbol + "-" + d.A + "  (" + d.el.name + ")") : "Empty atom",
      chargeLine: (badge.q > 0 ? "+" + badge.q : String(badge.q)) + " " + (badge.ion || "neutral"),
      stabilityLine,
      stable: d.stable,
      unbound,
      stableCells,
      meter: meterLevel(decay.instability(a.p, a.n)),
    };
  }

  function syncAtom(resample = true) {
    const packed = S.nucleus.update(state.atom, 0);
    S.clouds.update(state.atom, packed.nucR, packed.S, resample);
    S.redraw(boardState(), state.hoverId);
    S.consoleMesh.visible = S.boardMesh.visible = state.panels;
  }

  function eyePose() {
    const p = camera.getWorldPosition(new THREE.Vector3());
    return { x: p.x, y: p.y || 1.2, z: p.z };
  }

  function applyLayout() {
    S.placeDiorama(state.Oy, eyePose());
    syncAtom(false);
  }

  function setAtom(next) {
    state.history.push({ ...state.atom });
    state.atom = sanitizeAtom(next);
    syncAtom(true);
  }

  function setViewpoint(i) {
    const vp = VIEWPOINTS[(i + VIEWPOINTS.length) % VIEWPOINTS.length];
    comfort.setViewpoint(vp.id, { blink: true });
    applyLayout();
  }

  function press(id) {
    const a = state.atom;
    if (id === "p-plus") setAtom({ ...a, p: a.p + 1 });
    if (id === "p-minus") setAtom({ ...a, p: a.p - 1 });
    if (id === "n-plus") setAtom({ ...a, n: a.n + 1 });
    if (id === "n-minus") setAtom({ ...a, n: a.n - 1 });
    if (id === "e-plus") setAtom({ ...a, e: a.e + 1 });
    if (id === "e-minus") setAtom({ ...a, e: a.e - 1 });
    if (PRESETS[id]) setAtom(PRESETS[id]);
    if (id === "clear") setAtom({ p: 0, n: 0, e: 0 });
    if (id === "step-back" && state.history.length) { state.atom = state.history.pop(); syncAtom(true); }
    if (id === "decay") {
      const info = decay.decayOf(a.p, a.n);
      if (info && info.unbound) state.note = UNBOUND_TEXT;
      else if (info && info.daughter) {
        const q0 = charge(a);
        const next = { p: info.daughter.p, n: info.daughter.n, e: a.e };
        if (info.mode && /EC/.test(info.mode.code)) next.e = Math.max(0, a.e - 1);
        setAtom(next);
        state.note = info.mode ? chargeNote(info.mode.code, q0, charge(state.atom)) : "";
      }
    }
    if (id === "predict") state.predict = isStable(a);
    if (id === "next-challenge") {
      state.challenge = (state.challenge + 1) % TARGETS.length;
      const t = TARGETS[state.challenge];
      const map = { h1: PRESETS["tgt-h1"], he4: PRESETS["tgt-he4"], c12: PRESETS["tgt-c12"], c13: { p: 6, n: 7, e: 6 }, na1: { p: 11, n: 12, e: 10 }, cl1: { p: 17, n: 18, e: 18 } };
      if (map[t.id]) setAtom(map[t.id]);
    }
    if (id === "viewpoint") {
      const idx = VIEWPOINTS.findIndex((v) => v.id === (comfort.getViewpoint() && comfort.getViewpoint().id));
      setViewpoint(idx + 1);
    }
    if (id === "equations") { state.eqOpen = !state.eqOpen; S.redraw(boardState(), state.hoverId); }
    if (id === "recenter") { state.Oy = originHeight(camera.position.y || 1.2); applyLayout(); }
    if (id === "exit-vr") {
      if (xrsim) {
        const url = new URL(location.href);
        url.searchParams.delete("xrsim");
        location.href = url.pathname + url.search + url.hash;
      } else session.exitVR();
    }
  }

  applyLayout();

  let vrInput = null;
  let session = null;
  session = createVRSession({
    renderer,
    onBuildRig: () => {
      vrInput = new VRInput(THREE, renderer, S.scene, {
        onSelectStart: (i, ray) => onRay(ray, true),
        onThumbstick: (i, axes) => { if (i === 1) comfort.processThumbstick(axes.x); },
        onSecondaryButton: () => { state.panels = !state.panels; applyLayout(); },
      });
    },
    onSessionEnd: () => { vrInput && vrInput.dispose(); vrInput = null; },
  });

  const raycaster = new THREE.Raycaster();
  function onRay(ray, select) {
    raycaster.set(ray.origin, ray.dir);
    const panelHits = raycaster.intersectObject(S.consoleMesh, false);
    if (panelHits[0] && panelHits[0].uv) {
      const uv = panelHits[0].uv;
      const lay = consoleLayout();
      const btn = hitTest(lay, uv.x * lay.width, (1 - uv.y) * lay.height);
      state.hoverId = btn && btn.id;
      if (select && btn) press(btn.id);
      S.redraw(boardState(), state.hoverId);
      return;
    }
    const trayHits = raycaster.intersectObjects(S.trays, true);
    if (select && trayHits[0]) {
      let obj = trayHits[0].object;
      while (obj && !obj.userData.kind) obj = obj.parent;
      if (obj && obj.userData.kind === "proton") press("p-plus");
      if (obj && obj.userData.kind === "neutron") press("n-plus");
      if (obj && obj.userData.kind === "electron") press("e-plus");
    }
  }

  window.addEventListener("resize", () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight, false);
  });

  if (xrsim) {
    const exitBtn = document.createElement("button");
    exitBtn.type = "button";
    exitBtn.textContent = "Exit VR Preview";
    exitBtn.style.cssText = "position:fixed;top:12px;right:12px;z-index:90;min-height:44px;padding:8px 14px;border-radius:8px;border:2px solid #E6B84C;background:#1D2432;color:#F3EAD6;font:700 14px/1.2 system-ui,sans-serif;cursor:pointer";
    exitBtn.addEventListener("click", () => {
      const url = new URL(location.href);
      url.searchParams.delete("xrsim");
      location.href = url.pathname + url.search + url.hash;
    });
    document.body.appendChild(exitBtn);
    canvas.addEventListener("pointerdown", (ev) => {
      const ndc = new THREE.Vector2((ev.clientX / innerWidth) * 2 - 1, -(ev.clientY / innerHeight) * 2 + 1);
      const origin = camera.getWorldPosition(new THREE.Vector3());
      const dir = new THREE.Vector3(ndc.x, ndc.y, 0.5).unproject(camera).sub(origin).normalize();
      onRay({ origin, dir }, true);
    });
    window.addEventListener("keydown", (ev) => {
      if (ev.key === "1") setViewpoint(0);
      if (ev.key === "2") setViewpoint(1);
      if (ev.key === "3") setViewpoint(2);
      if (ev.key === "q" || ev.key === "Q") comfort.snapTurn(1);
      if (ev.key === "e" || ev.key === "E") comfort.snapTurn(-1);
      if (ev.key === "r" || ev.key === "R") { state.Oy = originHeight(1.2); applyLayout(); }
    });
  }

  const clock = new THREE.Clock();
  let resampleT = 0;
  renderer.setAnimationLoop(() => {
    const dt = clock.getDelta();
    if (vrInput) vrInput.update(dt);
    resampleT += dt;
    if (!state.calm && resampleT > 1.25) { resampleT = 0; syncAtom(true); }
    if (!state.calm && !isStable(state.atom) && state.atom.p) {
      S.nucleus.update(state.atom, performance.now() / 200);
    }
    renderer.render(S.scene, camera);
  });

  runtime = { renderer, state, session, press, selectControl: press, setViewpoint };
  window.__POPBOARD_XRSIM__ = {
    moduleId: MODULE_ID,
    get drawCalls() { return renderer.info.render.calls; },
    get triangles() { return renderer.info.render.triangles; },
    get state() { return boardState(); },
    get panels() { return { console: consoleLayout(), eqOpen: state.eqOpen }; },
    textReport: () => textProbe.report([
      { id: "console", canvas: S.conCv, mesh: S.consoleMesh, worldWidth: PANEL_WORLD_W },
      { id: "board", canvas: S.brdCv, mesh: S.boardMesh, worldWidth: PANEL_WORLD_H * BOARD_W / BOARD_H },
    ]),
    viewpoints: VIEWPOINTS,
    selectControl: (id) => press(id),
    setViewpoint: (i) => setViewpoint(i),
    getInputController: (i) => (vrInput && vrInput.ctrl[i] ? vrInput.ctrl[i].c : null),
    getButtonPoint: (id) => {
      const lay = consoleLayout();
      const button = lay.buttons.find((b) => b.id === id);
      if (!button || !S.consoleMesh) return null;
      const uvx = (button.x + button.w / 2) / lay.width;
      const uvy = 1 - (button.y + button.h / 2) / lay.height;
      const geo = S.consoleMesh.geometry.parameters;
      const local = new THREE.Vector3((uvx - 0.5) * geo.width, (uvy - 0.5) * geo.height, 0);
      S.consoleMesh.updateWorldMatrix(true, false);
      return S.consoleMesh.localToWorld(local).toArray();
    },
    allowSmoothYaw: ALLOW_SMOOTH_YAW,
    snapTurnDeg: SNAP_TURN_DEG,
    unboundText: UNBOUND_TEXT,
    shellDisclaimer: SHELL_CAP_DISCLAIMER,
  };
  return runtime;
}

export async function enterFromPage() {
  const xrsim = query().get("xrsim") === "1";
  const rt = await boot({ xrsim });
  if (!xrsim) await rt.session.enterVR();
  return rt;
}
export async function bootXrSim() { return boot({ xrsim: true }); }
if (typeof window !== "undefined" && query().get("xrsim") === "1") {
  bootXrSim().catch((err) => console.error(err));
}
