// Harmonics VR acoustic bench.
import { createWaveBank, updateString, parcelOffset, pressureValue, STRING_SPAN } from "./hm-vr-wave.js";
import { BENCH_POS } from "./hm-vr-panel-layout.js";

export const VIEWPOINTS = Object.freeze([
  { id: "bench", label: "Bench", position: [0, 0, 0], yawDeg: 0 },
  { id: "close", label: "Close", position: [0, 0, -0.46], yawDeg: 0 },
  { id: "end", label: "End", position: [0.78, 0.04, -0.88], yawDeg: -72 }
]);

function mat(THREE, color, opts = {}) {
  return new THREE.MeshBasicMaterial({ color, toneMapped: false, ...opts });
}

export function buildHarmonicsScene(THREE, renderer) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x060A14);
  const root = new THREE.Group();
  scene.add(root);
  scene.add(new THREE.AmbientLight(0x8aa0c0, 0.55));
  const key = new THREE.DirectionalLight(0xFFF3D6, 0.85);
  key.position.set(0.3, 2.1, 0.5);
  scene.add(key);

  const bench = new THREE.Group();
  bench.position.set(BENCH_POS[0], BENCH_POS[1], BENCH_POS[2]);
  root.add(bench);
  bench.add(new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.05, 0.22), mat(THREE, 0x1D2432)));

  const leftPost = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.28, 0.04), mat(THREE, 0xF4EFE6));
  leftPost.position.set(-STRING_SPAN / 2, 0.14, 0);
  const rightPost = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.28, 0.04), mat(THREE, 0xF4EFE6));
  rightPost.position.set(STRING_SPAN / 2, 0.14, 0);
  bench.add(leftPost, rightPost);

  const wave = createWaveBank(THREE);
  wave.mesh.position.y = 0.16;
  bench.add(wave.mesh);

  const parcels = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.018, 8, 6),
    mat(THREE, 0x56B4E9),
    120
  );
  parcels.frustumCulled = false;
  bench.add(parcels);

  const slices = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.11, 0.11, 0.012, 16),
    mat(THREE, 0xE69F00, { transparent: true, opacity: 0.45 }),
    16
  );
  slices.frustumCulled = false;
  bench.add(slices);

  const pipe = new THREE.Mesh(
    new THREE.CylinderGeometry(0.13, 0.13, 0.78, 20, 1, true),
    mat(THREE, 0x94A3B8, { transparent: true, opacity: 0.28, side: THREE.DoubleSide })
  );
  pipe.rotation.z = Math.PI / 2;
  pipe.position.y = 0.16;
  bench.add(pipe);

  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.135, 0.03, 16), mat(THREE, 0xE6B84C));
  cap.rotation.z = Math.PI / 2;
  cap.position.set(-0.40, 0.16, 0);
  bench.add(cap);

  const dummy = new THREE.Object3D();
  renderer.shadowMap.enabled = false;

  function applyState(state, t) {
    const air = state.mode === "air";
    wave.mesh.visible = !air;
    leftPost.visible = !air;
    rightPost.visible = !air;
    parcels.visible = air;
    slices.visible = air && state.airView !== "disp";
    pipe.visible = air;
    cap.visible = air && state.airType === "openclosed";
    if (!air) updateString(wave, state, t);
    if (air) {
      const len = 0.52 + (state.airL - 0.2) * (0.10 / 1.8);
      pipe.scale.set(1, len / 0.78, 1);
      cap.position.x = -len / 2;
      for (let i = 0; i < 120; i++) {
        const xf = (i % 40) / 39;
        dummy.position.set(-len / 2 + xf * len + parcelOffset(state, xf, t), 0.16 + ((i / 40) | 0) * 0.028 - 0.028, ((i % 3) - 1) * 0.028);
        dummy.updateMatrix();
        parcels.setMatrixAt(i, dummy.matrix);
      }
      parcels.instanceMatrix.needsUpdate = true;
      for (let i = 0; i < 16; i++) {
        const xf = i / 15;
        const p = pressureValue(state, xf, t);
        dummy.position.set(-len / 2 + xf * len, 0.16, 0);
        dummy.rotation.set(0, 0, Math.PI / 2);
        dummy.scale.setScalar(0.85 + Math.abs(p) * 0.45);
        dummy.updateMatrix();
        slices.setMatrixAt(i, dummy.matrix);
      }
      slices.instanceMatrix.needsUpdate = true;
    }
  }

  return { scene, root, bench, applyState };
}
