// Quest 3S controller, hand-tracking, and ?xrsim=1 input wiring on top of vr-kit (Round 2).
// Uses EXACT positional VRInput(THREE, renderer, rig, callbacks) and vrInput.update(dt),
// comfort.processThumbstick(rawX, nowMs), comfort.setViewpoint(id, { blink: true }),
// Left X button (buttons[4]) P/S/Both toggle, station-pin grip drag, and Mystery globe trigger guess.

import { VRInput } from "../../shared/vr-kit/input.js";
import { vec3ToLatLon } from "../sw-triangulation.js";
import { hitTestConsoleUV } from "./swv-layout.js";
import { applyVRAction, pickVRMysteryOnset, placeVRMysteryGuess } from "./swv-core.js";
import { hitTestVRSeismogramUV, hitTestVRTelemetryUV } from "./swv-hud.js";

const PRIMARY_BUTTON_INDEX = 4; // X (left) or A (right) on Quest Touch controllers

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
  let grabbingStationIdx = -1;
  let lastGrabX = 0;
  let leftXWas = false;

  const consoleTargets = [hud.consoleBoard.mesh, hud.seismogramBoard.mesh, hud.telemetryBoard.mesh].filter(Boolean);
  const globeTargets = diorama && diorama.globeGroup ? [diorama.globeGroup] : [];
  const mysteryTargets = diorama && diorama.mysterySphere ? [diorama.mysterySphere] : [];
  const stationTargets = diorama && diorama.stationPins ? diorama.stationPins : [];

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
      if (grabbingStationIdx >= 0 && ray && ray.dir) {
        const dx = ray.dir.x - lastGrabX;
        lastGrabX = ray.dir.x;
        if (!state.customStationDeltas) {
          state.customStationDeltas = state.stations.map((s) => s.deltaDeg || 30);
        }
        state.customStationDeltas[grabbingStationIdx] = Math.max(
          8,
          Math.min(172, state.customStationDeltas[grabbingStationIdx] + dx * 110)
        );
        if (onStateChanged) onStateChanged(hoveredButtonId);
      } else if (grabbingGlobe && ray && ray.dir && diorama && diorama.globeGroup) {
        const dx = ray.dir.x - lastGrabX;
        lastGrabX = ray.dir.x;
        diorama.globeGroup.rotation.y += dx * 2.2;
      }
    },

    onSelectStart: (_idx, ray) => {
      const btn = checkConsoleHit(vrInput, ray);
      if (btn) {
        applyVRAction(state, btn.id, performance.now());
        if (btn.id === "toggle_height" && comfort) {
          comfort.setViewpoint(state.heightMode, { blink: true });
        }
        if (onStateChanged) onStateChanged(hoveredButtonId);
        return;
      }
      // In Mystery mode, trigger on globe places epicenter guess!
      if (state.mode === "mystery" && mysteryTargets.length && diorama && diorama.globeGroup) {
        const hits = vrInput.hitTest(ray, mysteryTargets);
        if (hits.length && hits[0].point) {
          const localPt = diorama.globeGroup.worldToLocal(hits[0].point.clone());
          placeVRMysteryGuess(state, vec3ToLatLon([localPt.x, localPt.y, localPt.z]));
          if (onStateChanged) onStateChanged(hoveredButtonId);
        }
      }
    },

    onSqueezeStart: (_idx, ray) => {
      if (state.mode === "explore" && stationTargets.length) {
        const stHits = vrInput.hitTest(ray, stationTargets);
        if (stHits.length && stHits[0].object && stHits[0].object.userData.stationIdx !== undefined) {
          grabbingStationIdx = stHits[0].object.userData.stationIdx;
          lastGrabX = ray && ray.dir ? ray.dir.x : 0;
          return;
        }
      }
      const hits = vrInput.hitTest(ray, globeTargets);
      if (hits.length) {
        grabbingGlobe = true;
        lastGrabX = ray && ray.dir ? ray.dir.x : 0;
      }
    },

    onSqueezeEnd: () => {
      grabbingGlobe = false;
      grabbingStationIdx = -1;
    },

    onThumbstick: (_idx, axes, _dt, source) => {
      const handedness = source && source.handedness ? source.handedness : "right";
      // Poll Left X button (buttons[4]) to toggle P / S / Both per Spec 5.3!
      if (handedness === "left" && source && source.gamepad && source.gamepad.buttons) {
        const xBtn = source.gamepad.buttons[PRIMARY_BUTTON_INDEX];
        const xPressed = !!(xBtn && xBtn.pressed);
        if (xPressed && !leftXWas) {
          applyVRAction(state, "cycle_wave", performance.now());
          if (onStateChanged) onStateChanged(hoveredButtonId);
        }
        leftXWas = xPressed;
        return; // Left thumbstick NEVER snap-turns!
      }
      if (comfort && typeof comfort.processThumbstick === "function") {
        comfort.processThumbstick(axes.rawX, performance.now());
      }
    },

    onSecondaryButton: (_idx, handedness) => {
      if (handedness === "left") {
        applyVRAction(state, "toggle_height", performance.now());
        if (comfort) comfort.setViewpoint(state.heightMode, { blink: true });
      } else {
        state.consoleVisible = !state.consoleVisible;
      }
      if (onStateChanged) onStateChanged(hoveredButtonId);
    },
  };

  // EXACT positional constructor: new VRInput(THREE, renderer, rig, callbacks)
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
