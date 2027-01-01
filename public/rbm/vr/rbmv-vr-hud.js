// World-space CanvasTexture HUD panels for RBMK Reactor Simulator VR (#40).

import { createVRPanel } from "../../shared/vr-kit/panel.js";
import {
  RBMV_CONSOLE_SPEC,
  RBMV_TELEMETRY_SPEC,
  buildRbmConsoleButtons,
  buildRbmTelemetryReadouts,
  fitReadoutsToBoard
} from "./rbmv-vr-panel-layout.js";

export function createRbmHUD(THREE, { onAction }) {
  const consolePanel = createVRPanel({
    ...RBMV_CONSOLE_SPEC,
    buttons: buildRbmConsoleButtons(),
    THREE
  });

  const telemetryPanel = createVRPanel({
    ...RBMV_TELEMETRY_SPEC,
    readouts: [],
    THREE
  });

  const group = new THREE.Group();
  group.name = "RbmVRHUD";
  if (consolePanel.mesh) {
    consolePanel.mesh.name = "RbmConsolePanel";
    group.add(consolePanel.mesh);
  }
  if (telemetryPanel.mesh) {
    telemetryPanel.mesh.name = "RbmTelemetryPanel";
    group.add(telemetryPanel.mesh);
  }

  let visible = true;

  function placeAroundOrigin(origin) {
    if (consolePanel.mesh) {
      consolePanel.mesh.position.set(
        RBMV_CONSOLE_SPEC.pose.x,
        origin.y + RBMV_CONSOLE_SPEC.pose.yOffset,
        RBMV_CONSOLE_SPEC.pose.z
      );
      consolePanel.mesh.rotation.set(0, RBMV_CONSOLE_SPEC.pose.yaw, 0);
    }
    if (telemetryPanel.mesh) {
      telemetryPanel.mesh.position.set(
        RBMV_TELEMETRY_SPEC.pose.x,
        origin.y + RBMV_TELEMETRY_SPEC.pose.yOffset,
        RBMV_TELEMETRY_SPEC.pose.z
      );
      telemetryPanel.mesh.rotation.set(0, RBMV_TELEMETRY_SPEC.pose.yaw, 0);
    }
  }

  function updateConsole(uiState) {
    consolePanel.setButtons(buildRbmConsoleButtons(uiState));
    consolePanel.render();
  }

  function updateTelemetry(tel, uiState) {
    telemetryPanel.setReadouts(fitReadoutsToBoard(buildRbmTelemetryReadouts(tel, uiState)));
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
