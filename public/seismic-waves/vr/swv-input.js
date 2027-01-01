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
  onRecenter,
  onStateChanged,
}) {
  let hoveredButtonId = null;
  let grabbingGlobe = false;
  let grabbingStationIdx = -1;
  let lastGrabX = 0;
  let leftXWas = false;
  let rightAWas = false;

  // Console ray targets are ONLY the console board. Seismogram and telemetry boards are routed
  // to their own pick / choice handlers below so a trigger on them never fires a console button.
  const consoleTargets = [hud.consoleBoard.mesh].filter(Boolean);
  const seismogramTargets = [hud.seismogramBoard.mesh].filter(Boolean);
  const telemetryTargets = [hud.telemetryBoard.mesh].filter(Boolean);
  const globeTargets = diorama && diorama.globeGroup ? [diorama.globeGroup] : [];
  const mysteryTargets = diorama && diorama.mysterySphere ? [diorama.mysterySphere] : [];
  const stationTargets = diorama && diorama.stationPins ? diorama.stationPins : [];

  /** Nearest controller-ray hit on a board, or null. */
  function boardHit(vrInput, ray, targets) {
    if (!targets.length) return null;
    const hits = vrInput.hitTest(ray, targets);
    return hits.length ? hits[0] : null;
  }

  function checkConsoleHit(vrInput, ray) {
    if (!state.consoleVisible) return null;
    const hit = boardHit(vrInput, ray, consoleTargets);
    if (!hit || !hit.uv) return null;
    return hitTestConsoleUV(hit.uv.x, hit.uv.y);
  }

  const callbacks = {
    onConnect: (i) => {
      // CC-1 workaround: keep aim ray visible for Quest 3S hand-tracking
      const st = vrInput && vrInput.ctrl ? vrInput.ctrl[i] : null;
      if (st && st.ray) st.ray.visible = true;
    },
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
      // A trigger anywhere on the console board is consumed by the console (button or blank area).
      const consoleHit = state.consoleVisible ? boardHit(vrInput, ray, consoleTargets) : null;
      if (consoleHit) {
        const btn = consoleHit.uv ? hitTestConsoleUV(consoleHit.uv.x, consoleHit.uv.y) : null;
        if (btn) {
          applyVRAction(state, btn.id, performance.now());
          if (btn.id === "toggle_height" && comfort) {
            comfort.setViewpoint(state.heightMode, { blink: !state.calm });
          }
          if (btn.id === "recenter" && onRecenter) {
            onRecenter();
          }
        }
        if (onStateChanged) onStateChanged(hoveredButtonId);
        return;
      }
      // Mystery: controller trigger on a seismogram row picks P then S onset (same as xrsim mouse).
      if (state.mode === "mystery" && !state.exitOpen && seismogramTargets.length) {
        const sHits = vrInput.hitTest(ray, seismogramTargets);
        if (sHits.length && sHits[0].uv) {
          const pick = hitTestVRSeismogramUV(sHits[0].uv.x, sHits[0].uv.y);
          if (pick) pickVRMysteryOnset(state, pick.stationId, pick.tSec);
          if (onStateChanged) onStateChanged(hoveredButtonId);
          return;
        }
      }
      // Guided choices / Check and Exit Ticket answers / Submit live on the telemetry board.
      if ((state.mode === "guided" || state.exitOpen) && telemetryTargets.length) {
        const tHits = vrInput.hitTest(ray, telemetryTargets);
        if (tHits.length && tHits[0].uv) {
          const act = hitTestVRTelemetryUV(state, tHits[0].uv.x, tHits[0].uv.y);
          if (act) applyVRAction(state, act, performance.now());
          if (onStateChanged) onStateChanged(hoveredButtonId);
          return;
        }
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
      // Poll Right A button (buttons[4]) to Recenter globe and boards
      if (handedness === "right" && source && source.gamepad && source.gamepad.buttons) {
        const aBtn = source.gamepad.buttons[PRIMARY_BUTTON_INDEX];
        const aPressed = !!(aBtn && aBtn.pressed);
        if (aPressed && !rightAWas) {
          applyVRAction(state, "recenter", performance.now());
          if (onRecenter) onRecenter();
          if (onStateChanged) onStateChanged(hoveredButtonId);
        }
        rightAWas = aPressed;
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
      // CC-1 workaround: keep aim ray visible during Quest 3S hand tracking
      if (vrInput && vrInput.ctrl) {
        for (const st of vrInput.ctrl) {
          if (st && st.connected && st.ray && !st.ray.visible) st.ray.visible = true;
        }
      }
    },
    dispose() {
      if (typeof vrInput.dispose === "function") vrInput.dispose();
    },
  };
}
