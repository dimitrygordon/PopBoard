// Raycast & button interaction handler for PopBoard Sim 3 Quest 3S VR lab.

export function createBuoyancyVRInteraction({ THREE, consolePanel, onAction }) {
  const raycaster = new THREE.Raycaster();
  const tempMat = new THREE.Matrix4();
  let hoveredId = null;

  function testControllerRay(controller) {
    if (!consolePanel || !consolePanel.mesh || !consolePanel.mesh.visible) return null;
    tempMat.identity().extractRotation(controller.matrixWorld);
    raycaster.ray.origin.setFromMatrixPosition(controller.matrixWorld);
    raycaster.ray.direction.set(0, 0, -1).applyMatrix4(tempMat);

    const hits = raycaster.intersectObject(consolePanel.mesh, false);
    if (!hits.length || !hits[0].uv) return null;
    return consolePanel.hitTestUV(hits[0].uv.x, hits[0].uv.y);
  }

  function updateHover(controllers) {
    let nextHover = null;
    for (const c of controllers) {
      if (!c || !c.visible) continue;
      const hit = testControllerRay(c);
      if (hit) {
        nextHover = hit.id;
        break;
      }
    }
    if (nextHover !== hoveredId) {
      hoveredId = nextHover;
      consolePanel.setHover(hoveredId);
      consolePanel.render();
    }
    return hoveredId;
  }

  function handleSelect(controller) {
    const hit = testControllerRay(controller);
    if (hit && typeof onAction === "function") {
      onAction(hit.id);
      return hit.id;
    }
    return null;
  }

  return {
    updateHover,
    handleSelect,
    getHoveredId: () => hoveredId,
  };
}
