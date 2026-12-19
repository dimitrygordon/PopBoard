// Quest 3S controller, hand-tracking, and ?xrsim=1 input wiring on top of vr-kit.
// Uses EXACT positional VRInput(THREE, renderer, rig, callbacks) and vrInput.update(dt),
// plus comfort.processThumbstick(rawX, nowMs) and comfort.setViewpoint(id, { blink: true }).

import { VRInput } from "../../shared/vr-kit/input.js";
import { hitTestConsoleUV } from "./swv-layout.js";
import { applyVRAction } from "./swv-core.js";

export function createSeismicVRInput({
  THREE,
  renderer,
  rig,
  comfort,
  state,
  hud,
  diorama,
  onStateChanged,
}) {
  let hoveredButtonId = null;
  let grabbingGlobe = false;
  let lastGrabX = 0;

  const consoleTargets = hud.consoleBoard.mesh ? [hud.consoleBoard.mesh] : [];
  const globeTargets = diorama && diorama.globeGroup ? [diorama.globeGroup] : [];

  function checkConsoleHit(vrInput, ray) {
    if (!state.consoleVisible || !consoleTargets.length) return null;
    const hits = vrInput.hitTest(ray, consoleTargets);
    if (!hits.length || !hits[0].uv) return null;
    return hitTestConsoleUV(hits[0].uv.x, hits[0].uv.y);
  }

  const callbacks = {
    onHover: (_idx, ray) => {
      const btn = checkConsoleHit(vrInput, ray);
      const nextId = btn ? btn.id : null;
      if (nextId !== hoveredButtonId) {
        hoveredButtonId = nextId;
        if (onStateChanged) onStateChanged(hoveredButtonId);
      }
      if (grabbingGlobe && ray && ray.dir && diorama && diorama.globeGroup) {
        const dx = ray.dir.x - lastGrabX;
        lastGrabX = ray.dir.x;
        diorama.globeGroup.rotation.y += dx * 2.2;
      }
    },

    onSelectStart: (_idx, ray) => {
      const btn = checkConsoleHit(vrInput, ray);
      if (!btn) return;
      applyVRAction(state, btn.id);
      if (btn.id === "toggle_height" && comfort) {
        comfort.setViewpoint(state.heightMode, { blink: true });
      }
      if (onStateChanged) onStateChanged(hoveredButtonId);
    },

    onSqueezeStart: (_idx, ray) => {
      const hits = vrInput.hitTest(ray, globeTargets);
      if (hits.length) {
        grabbingGlobe = true;
        lastGrabX = ray && ray.dir ? ray.dir.x : 0;
      }
    },

    onSqueezeEnd: () => {
      grabbingGlobe = false;
    },

    onThumbstick: (_idx, axes, _dt, source) => {
      // Right thumbstick X ONLY for 30-degree snap turn; left thumbstick never turns.
      const handedness = source && source.handedness ? source.handedness : "right";
      if (handedness === "left") return;
      if (comfort && typeof comfort.processThumbstick === "function") {
        comfort.processThumbstick(axes.rawX, performance.now());
      }
    },

    onSecondaryButton: (_idx, handedness) => {
      if (handedness === "left") {
        // Left Y toggles Seated (0.95 m) / Standing (1.25 m)
        applyVRAction(state, "toggle_height");
        if (comfort) comfort.setViewpoint(state.heightMode, { blink: true });
      } else {
        // Right B toggles console visibility
        state.consoleVisible = !state.consoleVisible;
      }
      if (onStateChanged) onStateChanged(hoveredButtonId);
    },
  };

  // EXACT positional constructor signature: new VRInput(THREE, renderer, rig, callbacks)
  const vrInput = new VRInput(THREE, renderer, rig, callbacks);

  return {
    vrInput,
    getHoveredId: () => hoveredButtonId,
    update(dt) {
      vrInput.update(dt);
    },
    dispose() {
      if (typeof vrInput.dispose === "function") vrInput.dispose();
    },
  };
}
