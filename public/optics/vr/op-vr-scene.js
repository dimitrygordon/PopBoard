// Optics VR tabletop diorama. Shadow maps off, two lights max.
import { imageDistance, BENCH } from "../optics-physics.js";
import {
  RAIL_M_PER_CM, VERTICAL_SCALE, signedF, collectedFlux, screenBlurRadius, objectHeightM
} from "./op-vr-bench.js";
import { createRayBank, updateBenchRays, updateSceneRays } from "./op-vr-rays.js";

export const VIEWPOINTS = Object.freeze([
  { id: "bench", label: "Bench", position: [0, 0, 0], yawDeg: 0 },
  { id: "eye", label: "Eye", position: [0.78, 0, -0.95], yawDeg: 90 },
  { id: "top", label: "Top", position: [0, 0.32, -0.58], yawDeg: 0 }
]);

function mat(THREE, color, opts = {}) {
  return new THREE.MeshBasicMaterial({ color, ...opts });
}

export function buildOpticsScene(THREE, renderer) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x060A14);
  const root = new THREE.Group();
  scene.add(root);
  scene.add(new THREE.AmbientLight(0x8aa0c0, 0.55));
  const key = new THREE.DirectionalLight(0xFFF3D6, 0.85);
  key.position.set(0.4, 2.2, 0.6);
  scene.add(key);

  const bench = new THREE.Group();
  bench.position.set(0, 0.80, -1.05);
  root.add(bench);

  const rail = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.04, 0.28), mat(THREE, 0x1D2432));
  rail.position.y = -0.02;
  bench.add(rail);

  const lens = new THREE.Mesh(new THREE.SphereGeometry(0.09, 16, 12), mat(THREE, 0x56B4E9, { transparent: true, opacity: 0.45 }));
  lens.scale.set(0.28, 1, 1);
  bench.add(lens);

  const shutter = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.09, 0.12), mat(THREE, 0xE6B84C));
  shutter.position.set(0.02, 0.045, 0);
  shutter.visible = false;
  bench.add(shutter);

  const candle = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, objectHeightM(), 10), mat(THREE, 0xF3EAD6));
  bench.add(candle);
  const flame = new THREE.Mesh(new THREE.SphereGeometry(0.016, 8, 6), mat(THREE, 0xE6B84C));
  bench.add(flame);

  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.04, 0.22), mat(THREE, 0x94A3B8, { transparent: true, opacity: 0.7, side: THREE.DoubleSide }));
  screen.rotation.y = Math.PI / 2;
  bench.add(screen);

  const image = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.012, objectHeightM(), 8), mat(THREE, 0x7CE8E0));
  bench.add(image);

  const prism = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.16, 3), mat(THREE, 0xCC79A7, { transparent: true, opacity: 0.4 }));
  prism.visible = false;
  bench.add(prism);

  const rays = createRayBank(THREE);
  bench.add(rays.lines);

  const fade = new THREE.Mesh(
    new THREE.PlaneGeometry(4, 4),
    new THREE.MeshBasicMaterial({ color: 0x060A14, transparent: true, opacity: 0, depthTest: false })
  );
  fade.position.set(0, 1.2, -0.4);
  fade.renderOrder = 999;
  root.add(fade);

  renderer.shadowMap.enabled = false;

  function applyState(state) {
    const benchMode = state.mode === "lenses" || state.mode === "mirrors";
    lens.visible = benchMode;
    candle.visible = benchMode;
    flame.visible = benchMode;
    screen.visible = benchMode;
    image.visible = benchMode;
    prism.visible = !benchMode;
    shutter.visible = benchMode && state.halfBlocked;
    const originX = state.mode === "mirrors" ? 0.42 : 0;
    lens.position.set(originX, 0.08, 0);
    shutter.position.x = originX + 0.02;
    candle.position.set(originX - state.dObj * RAIL_M_PER_CM, objectHeightM() / 2, 0);
    flame.position.set(candle.position.x, objectHeightM() + 0.02, 0);
    const f = signedF(state.kind, state.f);
    const di = imageDistance(f, state.dObj);
    const flux = collectedFlux(state.halfBlocked);
    image.material.opacity = flux;
    image.material.transparent = true;
    if (isFinite(di) && di > 0) {
      screen.position.set(originX + state.screenX * RAIL_M_PER_CM, 0.08, 0);
      const blur = screenBlurRadius(state.dObj, di, state.screenX);
      image.position.set(screen.position.x, 0.08, 0);
      image.scale.set(1 + blur * 0.04, Math.abs(di / state.dObj), 1);
      image.visible = true;
    } else {
      image.visible = benchMode && isFinite(di);
      image.position.set(originX + (isFinite(di) ? di * RAIL_M_PER_CM : 0.5), 0.08, 0);
      image.material.color.set(0xCC79A7);
    }
    if (benchMode) updateBenchRays(rays, state, { x: originX, y: 0.08, z: 0 });
    else updateSceneRays(rays, state, { x: 0, y: 0.08, z: 0 });
    bench.position.y = 0.80;
  }

  return { scene, root, bench, fade, applyState, rays };
}

export function countBudget(renderer) {
  return {
    drawCalls: renderer.info.render.calls,
    triangles: renderer.info.render.triangles
  };
}
