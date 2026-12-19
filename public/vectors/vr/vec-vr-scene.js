// Vectors VR force table with a 3D cross-product pedestal.

import { derived, components } from "./vec-vr-model.js";

const TABLE_Y = 0.78;

function arrowMesh(THREE, color) {
  const g = new THREE.Group();
  const shaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.016, 0.016, 1, 8),
    new THREE.MeshStandardMaterial({ color })
  );
  shaft.rotation.z = -Math.PI / 2;
  shaft.position.x = 0.5;
  const head = new THREE.Mesh(
    new THREE.ConeGeometry(0.04, 0.1, 8),
    new THREE.MeshStandardMaterial({ color })
  );
  head.rotation.z = -Math.PI / 2;
  head.position.x = 1.05;
  g.add(shaft, head);
  return g;
}

export function buildVectorsScene(THREE) {
  const root = new THREE.Group();
  const table = new THREE.Mesh(
    new THREE.CylinderGeometry(0.55, 0.55, 0.05, 24),
    new THREE.MeshStandardMaterial({ color: 0x3a4d63, roughness: 0.5 })
  );
  table.position.set(0, TABLE_Y, -0.85);
  root.add(table);

  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(2.4, 24),
    new THREE.MeshStandardMaterial({ color: 0x0b1220, roughness: 1 })
  );
  floor.rotation.x = -Math.PI / 2;
  root.add(floor);

  const arrows = [
    arrowMesh(THREE, 0x56b4e9),
    arrowMesh(THREE, 0xe69f00),
    arrowMesh(THREE, 0x009e73),
    arrowMesh(THREE, 0xcc79a7),
  ];
  arrows.forEach((a) => root.add(a));

  const pedestal = new THREE.Mesh(
    new THREE.CylinderGeometry(0.03, 0.03, 1, 10),
    new THREE.MeshStandardMaterial({ color: 0xf0e442 })
  );
  pedestal.position.set(0, TABLE_Y + 0.05, -0.85);
  root.add(pedestal);

  const light = new THREE.DirectionalLight(0xffffff, 1.1);
  light.position.set(0.4, 2.2, 0.6);
  root.add(light);
  root.add(new THREE.AmbientLight(0x8899aa, 0.55));

  return { root, table, arrows, pedestal };
}

function placeArrow(mesh, mag, deg, scale) {
  const len = Math.max(0.12, mag * scale);
  mesh.scale.set(len, 1, 1);
  mesh.position.set(0, TABLE_Y + 0.06, -0.85);
  mesh.rotation.set(0, -(deg * Math.PI) / 180, 0);
}

export function updateVectorsScene(bits, state) {
  const d = derived(state);
  const scale = 0.012;
  bits.arrows.forEach((a) => { a.visible = false; });
  state.forces.forEach((f, i) => {
    if (!bits.arrows[i]) return;
    bits.arrows[i].visible = true;
    placeArrow(bits.arrows[i], f.mag, f.deg, scale);
  });
  if (state.extra && bits.arrows[3]) {
    bits.arrows[3].visible = true;
    placeArrow(bits.arrows[3], state.extra.mag, state.extra.deg, scale);
  }
  const height = Math.min(0.45, d.area * 0.0004);
  const sign = d.cross >= 0 ? 1 : -1;
  bits.pedestal.scale.y = Math.max(0.04, height);
  bits.pedestal.position.y = TABLE_Y + 0.04 + sign * bits.pedestal.scale.y * 0.5;
  bits.pedestal.material.color.set(sign > 0 ? 0xf0e442 : 0xd55e00);
  void components;
}
