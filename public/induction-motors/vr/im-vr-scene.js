// Induction and Motors VR dual-bay bench.
import { visualCoilAngle } from "./im-vr-motor.js";
import { physToVrX } from "./im-vr-faraday.js";

export const VIEWPOINTS = Object.freeze([
  { id: "bench", label: "Bench", position: [0, 0, 0], yawDeg: 0 },
  { id: "close", label: "Close", position: [0, 0.02, -0.48], yawDeg: 0 },
  { id: "end", label: "End", position: [-0.72, 0.04, -0.92], yawDeg: -90 }
]);

function mat(THREE, color, opts = {}) {
  return new THREE.MeshBasicMaterial({ color, ...opts });
}

export function buildInductionScene(THREE, renderer) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x060A14);
  const root = new THREE.Group();
  scene.add(root);
  scene.add(new THREE.AmbientLight(0x8aa0c0, 0.55));
  const key = new THREE.DirectionalLight(0xFFF3D6, 0.85);
  key.position.set(0.3, 2.1, 0.5);
  scene.add(key);

  const bench = new THREE.Group();
  bench.position.set(0, 0.95, -0.92);
  root.add(bench);
  bench.add(new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.05, 0.44), mat(THREE, 0x1D2432)));

  const bayA = new THREE.Group();
  bench.add(bayA);
  const coil = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.012, 8, 24), mat(THREE, 0xE6B84C));
  coil.rotation.y = Math.PI / 2;
  coil.position.y = 0.12;
  bayA.add(coil);
  const magnet = new THREE.Group();
  const nPole = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.045, 0.045), mat(THREE, 0xE69F00));
  nPole.position.x = 0.045;
  const sPole = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.045, 0.045), mat(THREE, 0x2B6CB0));
  sPole.position.x = -0.045;
  magnet.add(nPole, sPole);
  magnet.position.y = 0.12;
  bayA.add(magnet);
  const needle = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.008, 0.008), mat(THREE, 0xF3EAD6));
  needle.position.set(0, 0.32, -0.12);
  bayA.add(needle);

  const bayB = new THREE.Group();
  bench.add(bayB);
  const statorN = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.16, 0.12), mat(THREE, 0xE69F00));
  statorN.position.set(-0.26, 0.12, 0);
  const statorS = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.16, 0.12), mat(THREE, 0x2B6CB0));
  statorS.position.set(0.26, 0.12, 0);
  bayB.add(statorN, statorS);
  const armature = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.008, 8, 20), mat(THREE, 0xE6B84C));
  armature.position.y = 0.12;
  bayB.add(armature);

  renderer.shadowMap.enabled = false;

  function applyState(state) {
    const faraday = state.mode === "faraday";
    bayA.visible = faraday;
    bayB.visible = !faraday;
    magnet.position.x = physToVrX(state.magnetX);
    if (state.pole === "S") {
      nPole.material.color.set(0x2B6CB0);
      sPole.material.color.set(0xE69F00);
    } else {
      nPole.material.color.set(0xE69F00);
      sPole.material.color.set(0x2B6CB0);
    }
    const defl = Math.max(-1, Math.min(1, state.emf / 0.02));
    needle.rotation.z = defl * (Math.PI / 4);
    armature.rotation.z = visualCoilAngle(state.theta);
  }

  return { scene, root, bench, applyState };
}
