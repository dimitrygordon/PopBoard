// Raycast & button interaction handler for PopBoard Sim 3 Quest 3S VR lab.
// Accepts VRInput ray = { origin, dir } directly for exact compatibility with public/shared/vr-kit/input.js.

export function createBuoyancyVRInteraction({ THREE, consolePanel, onAction }) {
  const raycaster = new THREE.Raycaster();
  let hoveredId = null;

  function testRay(ray) {
    if (!ray || !ray.origin || !ray.dir) return null;
    if (!consolePanel || !consolePanel.mesh || !consolePanel.mesh.visible) return null;
    raycaster.set(ray.origin, ray.dir);
    const hits = raycaster.intersectObject(consolePanel.mesh, false);
    if (!hits.length || !hits[0].uv) return null;
    return consolePanel.hitTestUV(hits[0].uv.x, hits[0].uv.y);
  }

  function updateHover(ray) {
    const hit = testRay(ray);
    const nextHover = hit ? hit.id : null;
    if (nextHover !== hoveredId) {
      hoveredId = nextHover;
      consolePanel.setHover(hoveredId);
      consolePanel.render();
    }
    return hoveredId;
  }

  function handleSelect(ray) {
    const hit = testRay(ray);
    if (hit && typeof onAction === "function") {
      onAction(hit.id);
      return hit.id;
    }
    return null;
  }

  return {
    testRay,
    updateHover,
    handleSelect,
    getHoveredId: () => hoveredId,
  };
}
