import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import * as THREE from "../public/vendor/three/three.module.min.js";
import { VRInput } from "../public/shared/vr-kit/input.js";
import { createVRPanel } from "../public/shared/vr-kit/panel.js";

const src = readFileSync(new URL("../public/double-pendulum/vr/dpv-vr.js", import.meta.url), "utf8");
function slice(a, b) {
  const i = src.indexOf(a);
  const j = i < 0 ? -1 : src.indexOf(b, i + a.length);
  assert.ok(i >= 0 && j > i, "source section " + a);
  return src.slice(i, j);
}

test("Double Pendulum: controller select presses console buttons and Exit VR", () => {
  const canvas = { width: 1024, height: 1024, getContext: () => null };
  const panel = createVRPanel({
    THREE, canvas, title: "Double Pendulum", width: 1024, height: 1024, worldWidth: 0.85,
    buttons: [{ id: "play-pause", label: "Toggle" }, { id: "exit", label: "Exit VR", danger: true }],
  });
  const mesh = panel.mesh;
  mesh.position.set(0.4, 1.2, -1);
  mesh.rotation.y = -0.3;
  const scene = new THREE.Scene();
  const rig = new THREE.Group();
  scene.add(rig, mesh);
  const controllers = [new THREE.Group(), new THREE.Group()];
  const renderer = {
    xr: {
      getController: (i) => controllers[i],
      getControllerGrip: () => new THREE.Group(),
      getHand: () => new THREE.Group(),
    },
  };
  const state = { playing: true, showBField: true };
  let exits = 0;
  const context = vm.createContext({
    THREE, VRInput, renderer, rig, state,
    panel, consolePanel: panel,
    setOverlayVisible: () => {},
    sessionCtrl: { isActive: () => true, exitVR: () => { exits++; } },
    refreshHUD: () => {},
    exitVR: () => { exits++; },
  });
  const actionStart = src.indexOf('  function handleAction(id) {');
  assert.ok(actionStart >= 0);
  const nl = String.fromCharCode(10);
  const actionLines = src.slice(actionStart).split(nl);
  const actionEnd = actionLines.indexOf('  }');
  assert.ok(actionEnd > 0);
  vm.runInContext(actionLines.slice(0, actionEnd + 1).join(nl), context);
  const setup = 'let vrInput = null, simActive = true;' + String.fromCharCode(10) + slice("    vrInput = new VRInput(", "    const raycaster = new THREE.Raycaster();");
  vm.runInContext(setup, context);
  scene.updateMatrixWorld(true);

  const select = (id, index, away = false) => {
    const b = panel.getLayout().buttons.find((x) => x.id === id);
    assert.ok(b, id);
    const pl = mesh.geometry.parameters;
    const u = (b.x + b.width / 2) / canvas.width;
    const v = 1 - (b.y + b.height / 2) / panel.height;
    const x = (u - 0.5) * pl.width, y = (v - 0.5) * pl.height;
    const target = mesh.localToWorld(new THREE.Vector3(x, y, 0));
    const origin = mesh.localToWorld(new THREE.Vector3(x, y, 1));
    const c = controllers[index];
    c.position.copy(origin);
    // Controllers point along their local -Z axis.
    c.lookAt(target);
    if (!away) c.rotateY(Math.PI);
    scene.updateMatrixWorld(true);
    c.dispatchEvent({ type: "selectstart" });
    c.dispatchEvent({ type: "selectend" });
  };

  select("play-pause", 1, true);
  assert.equal(state.playing, true, "pointing away does nothing");
  assert.equal(exits, 0);
  select("play-pause", 1);
  assert.equal(state.playing, false);
  select("play-pause", 0);
  assert.equal(state.playing, true);
  assert.equal(exits, 0);
  select("exit", 1);
  assert.equal(exits, 1);
});
