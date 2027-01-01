// World-space CanvasTexture HUD panels for Mechanics Playground VR (#39).

import { createVRPanel } from "../../shared/vr-kit/panel.js";
import {
  MPV_CONSOLE_SPEC,
  MPV_TELEMETRY_SPEC,
  buildConsoleButtons,
  buildTelemetryReadouts,
  fitReadoutsToBoard
} from "./mpv-vr-panel-layout.js";

export function createMechanicsHUD(THREE, { onAction }) {
  const consolePanel = createVRPanel({
    ...MPV_CONSOLE_SPEC,
    buttons: buildConsoleButtons(),
    THREE
  });

  const telemetryPanel = createVRPanel({
    ...MPV_TELEMETRY_SPEC,
    readouts: fitReadoutsToBoard(buildTelemetryReadouts(null, {})),
    THREE
  });

  const group = new THREE.Group();
  group.name = "MechanicsVRHUD";
  if (consolePanel.mesh) {
    consolePanel.mesh.name = "MechanicsConsolePanel";
    group.add(consolePanel.mesh);
  }
  if (telemetryPanel.mesh) {
    telemetryPanel.mesh.name = "MechanicsTelemetryPanel";
    group.add(telemetryPanel.mesh);
  }

  let visible = true;

  function placeAroundOrigin(origin) {
    if (consolePanel.mesh) {
      consolePanel.mesh.position.set(
        MPV_CONSOLE_SPEC.pose.x,
        origin.y + MPV_CONSOLE_SPEC.pose.yOffset,
        MPV_CONSOLE_SPEC.pose.z
      );
      consolePanel.mesh.rotation.set(0, MPV_CONSOLE_SPEC.pose.yaw, 0);
    }
    if (telemetryPanel.mesh) {
      telemetryPanel.mesh.position.set(
        MPV_TELEMETRY_SPEC.pose.x,
        origin.y + MPV_TELEMETRY_SPEC.pose.yOffset,
        MPV_TELEMETRY_SPEC.pose.z
      );
      telemetryPanel.mesh.rotation.set(0, MPV_TELEMETRY_SPEC.pose.yaw, 0);
    }
  }

  function updateConsole(uiState) {
    consolePanel.setButtons(buildConsoleButtons(uiState));
    consolePanel.render();
  }

  function updateTelemetry(snap, meta) {
    telemetryPanel.setReadouts(fitReadoutsToBoard(buildTelemetryReadouts(snap, meta)));
    telemetryPanel.render();
  }

  function setVisible(next) {
    visible = !!next;
    group.visible = visible;
  }

  function handleRaycastHit(hit, triggerPressed) {
    if (!visible || !hit || !hit.object || !hit.uv) return false;
    if (hit.object === consolePanel.mesh) {
      const btn = consolePanel.hitTest(hit.uv);
      consolePanel.setHover(btn ? btn.id : null);
      if (triggerPressed && btn && typeof onAction === "function") {
        onAction(btn.id);
        return true;
      }
      return !!btn;
    }
    consolePanel.setHover(null);
    return false;
  }

  function clearHover() {
    consolePanel.setHover(null);
  }

  function getInteractiveMeshes() {
    return consolePanel.mesh ? [consolePanel.mesh] : [];
  }

  function dispose() {
    consolePanel.dispose();
    telemetryPanel.dispose();
  }

  return {
    group,
    consolePanel,
    telemetryPanel,
    placeAroundOrigin,
    updateConsole,
    updateTelemetry,
    setVisible,
    isVisible: () => visible,
    handleRaycastHit,
    clearHover,
    getInteractiveMeshes,
    dispose
  };
}
