// Quantum VR three-bench tabletop: double slit, square well, rectangular barrier.

import { slitIntensity, wellPsi, barrierTR } from "./q-vr-model.js";

const TABLE_Y = 0.78;

export function buildQuantumScene(THREE) {
  const root = new THREE.Group();
  const table = new THREE.Mesh(
    new THREE.BoxGeometry(1.7, 0.06, 1.15),
    new THREE.MeshStandardMaterial({ color: 0x3a4d63, roughness: 0.55 })
  );
  table.position.set(0, TABLE_Y, -0.85);
  root.add(table);

  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(2.4, 24),
    new THREE.MeshStandardMaterial({ color: 0x0b1220, roughness: 1 })
  );
  floor.rotation.x = -Math.PI / 2;
  root.add(floor);

  const slitPlate = new THREE.Mesh(
    new THREE.BoxGeometry(0.06, 0.36, 0.46),
    new THREE.MeshStandardMaterial({ color: 0x56b4e9 })
  );
  slitPlate.position.set(-0.35, TABLE_Y + 0.2, -0.85);
  root.add(slitPlate);

  const screen = new THREE.Mesh(
    new THREE.BoxGeometry(0.04, 0.36, 0.62),
    new THREE.MeshStandardMaterial({ color: 0xf4efe6 })
  );
  screen.position.set(0.35, TABLE_Y + 0.2, -0.85);
  root.add(screen);

  const well = new THREE.Mesh(
    new THREE.BoxGeometry(0.5, 0.04, 0.18),
    new THREE.MeshStandardMaterial({ color: 0x009e73 })
  );
  well.position.set(-0.4, TABLE_Y + 0.08, -0.55);
  root.add(well);

  const barrier = new THREE.Mesh(
    new THREE.BoxGeometry(0.12, 0.22, 0.18),
    new THREE.MeshStandardMaterial({ color: 0xd55e00, transparent: true, opacity: 0.7 })
  );
  barrier.position.set(0.4, TABLE_Y + 0.16, -0.55);
  root.add(barrier);

  const psi = new THREE.Mesh(
    new THREE.SphereGeometry(0.03, 10, 8),
    new THREE.MeshBasicMaterial({ color: 0xf0e442 })
  );
  psi.position.set(-0.4, TABLE_Y + 0.16, -0.55);
  root.add(psi);

  const light = new THREE.DirectionalLight(0xffffff, 1.1);
  light.position.set(0.4, 2.2, 0.6);
  root.add(light);
  root.add(new THREE.AmbientLight(0x8899aa, 0.55));

  return { root, table, slitPlate, screen, well, barrier, psi };
}

export function updateQuantumScene(bits, state, t) {
  bits.slitPlate.visible = state.bench === "slit";
  bits.screen.visible = state.bench === "slit";
  bits.well.visible = state.bench === "well";
  bits.barrier.visible = state.bench === "barrier";
  bits.psi.visible = state.bench !== "slit";
  if (state.bench === "well") {
    const L = 0.5;
    const x = ((state.playing ? t * 0.15 : 0.25) % 1) * L;
    const amp = Math.abs(wellPsi(state.wellN, x, L));
    bits.psi.position.set(-0.65 + x, TABLE_Y + 0.1 + amp * 0.08, -0.55);
  } else if (state.bench === "barrier") {
    const tr = barrierTR(state.E_eV, state.V0_eV, state.Lb_nm);
    bits.barrier.scale.y = 0.6 + state.V0_eV / 10;
    const u = state.playing ? (t * 0.25) % 1 : 0.5;
    bits.psi.position.set(0.1 + u * 0.6, TABLE_Y + 0.16, -0.55);
    bits.psi.material.color.set(u > 0.5 && tr.T > 0.5 ? 0x009e73 : 0xf0e442);
  }
  void slitIntensity;
}
