// Curved spectroscope wall, nm ruler, and compact Bohr hydrogen tower.

import { paintSpectroscopeWall } from "./sp-vr-panels.js";
import { bohrEnergy } from "./sp-vr-model.js";

export function buildSpectroscope(THREE) {
  const group = new THREE.Group();
  group.name = "spectroscope";

  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 384;
  const ctx = canvas.getContext("2d");
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;

  const wall = new THREE.Mesh(
    new THREE.CylinderGeometry(0.44, 0.44, 0.24, 32, 1, true, -0.7, 1.4),
    new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide, toneMapped: false })
  );
  wall.position.set(0.58, 1.18, -0.95);
  wall.rotation.y = Math.PI;
  wall.name = "wall";
  group.add(wall);

  const tower = new THREE.Group();
  tower.name = "bohr";
  tower.position.set(-0.58, 1.18, -1.24);
  for (let n = 1; n <= 6; n++) {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.03 * n, 0.004, 8, 32),
      new THREE.MeshBasicMaterial({ color: n === 2 ? 0x7ce8e0 : 0xe6b84c })
    );
    ring.rotation.x = Math.PI / 2;
    ring.userData.n = n;
    ring.userData.E = bohrEnergy(n);
    tower.add(ring);
  }
  const electron = new THREE.Mesh(
    new THREE.SphereGeometry(0.012, 10, 8),
    new THREE.MeshBasicMaterial({ color: 0x56b4e9 })
  );
  electron.name = "electron";
  tower.add(electron);
  const photon = new THREE.Mesh(
    new THREE.SphereGeometry(0.01, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0xe69f00 })
  );
  photon.name = "photon";
  photon.visible = false;
  tower.add(photon);
  group.add(tower);

  group.userData.canvas = canvas;
  group.userData.ctx = ctx;
  group.userData.tex = tex;
  group.userData.wall = wall;
  group.userData.tower = tower;
  group.userData.electron = electron;
  group.userData.photon = photon;
  return group;
}

export function updateSpectroscope(spec, state, t) {
  paintSpectroscopeWall(spec.userData.ctx, state);
  spec.userData.tex.needsUpdate = true;
  const n = state.bohrN || 3;
  spec.userData.electron.position.set(0.03 * n, 0, 0);
  spec.userData.photon.visible = state.element1 === "H";
  spec.userData.photon.position.set(0.08 + 0.04 * Math.sin(t * 3), 0.04, 0);
}
