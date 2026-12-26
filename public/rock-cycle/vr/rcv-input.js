// Ray, trigger, grip, slider drag, and 30-deg snap turn via vr-kit.

import { VRInput, createVRComfort } from "../../shared/vr-kit/index.js";
import { SNAP_TURN_DEG, hitTest, sliderValue, consoleButtons } from "./rcv-layout.js";
import { snapTurnGuard } from "./rcv-core.js";

export function createRockCycleInput({ THREE, renderer, scene, rig, onAction, onSlider }) {
  const comfort = createVRComfort({
    rig,
    snapAngleDeg: SNAP_TURN_DEG,
    viewpoints: [{ id: "desk", label: "Desk", position: [0, 0, 0], yawDeg: 0 }],
  });

  let dragging = null;
  const input = new VRInput(THREE, renderer, rig || scene, {
    onConnect: (i) => {
      if (input && input.ctrl && input.ctrl[i] && input.ctrl[i].ray) {
        input.ctrl[i].ray.visible = true;
      }
    },
    onThumbstick: (i, axes) => {
      if (i === 1) comfort.processThumbstick(axes.x);
    },
    onSelectStart: (i, ray) => {
      if (typeof onAction === "function") onAction({ type: "select", index: i, ray, dragging: true });
    },
    onSelectEnd: (i, ray) => {
      dragging = null;
      if (typeof onAction === "function") onAction({ type: "selectend", index: i, ray });
    },
    onSqueezeStart: (i, ray) => {
      if (typeof onAction === "function") onAction({ type: "grip", index: i, ray, held: true });
    },
    onSqueezeEnd: (i, ray) => {
      if (typeof onAction === "function") onAction({ type: "grip", index: i, ray, held: false });
    },
    onSecondaryButton: (i) => {
      if (i === 0 && typeof onAction === "function") onAction({ type: "leftY" });
    },
    onHover: (i, ray) => {
      if (dragging && typeof onSlider === "function") onSlider({ ray, dragging });
    },
  });

  function snap(deltaDeg) {
    const g = snapTurnGuard(deltaDeg);
    if (!g.ok) return g;
    return comfort.snapTurn(g.deltaDeg > 0 ? 1 : -1);
  }

  return {
    input,
    comfort,
    snap,
    setDragging(v) { dragging = v; },
    hitConsole(uv, page, labStep = 0) {
      const layout = consoleButtons(page, labStep);
      return hitTest(layout, uv.x * layout.width, (1 - uv.y) * layout.height);
    },
    sliderValue,
    update(dt) {
      input.update(dt);
      // Local CC-1 fix: keep aim ray visible for hand-tracking users
      if (input.ctrl) {
        for (const st of input.ctrl) {
          if (st && st.source && st.ray) st.ray.visible = true;
        }
      }
      const left = input.ctrl && input.ctrl[0];
      const gp = left && left.source && left.source.gamepad;
      const btn = gp && gp.buttons && gp.buttons[4];
      const pressed = !!(btn && btn.pressed);
      if (pressed && !input._leftXWas && typeof onAction === "function") onAction({ type: "leftX" });
      input._leftXWas = pressed;
    },
    dispose() { input.dispose(); },
  };
}
