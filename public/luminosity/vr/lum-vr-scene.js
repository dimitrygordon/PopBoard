// Tabletop luminosity diorama: plinth, star, rail, photometer, dust, comparison star.

import { visualRadiusM, starColorRgb } from "./lum-vr-model.js";
import { buildShells } from "./lum-vr-shells.js";

export const TABLE_Y_OFFSET = -0.58;
export const STAR_LOCAL = { x: 0, y: 0.14, z: 0 };

export function tableCenter(eyeY) {
  return { x: 0, y: eyeY + TABLE_Y_OFFSET, z: -1.28 };
}

export function starWorld(eyeY) {
  const c = tableCenter(eyeY);
  return { x: c.x + STAR_LOCAL.x, y: eyeY - 0.02, z: c.z };
}

export function buildLuminosityScene(THREE, eyeY = 1.2) {
  const root = new THREE.Group();
  root.name = "lum-diorama";
  const c = tableCenter(eyeY);
  const star = starWorld(eyeY);

  const floor = new THREE.Mesh(
    new THREE.RingGeometry(2.15, 2.2, 64),
    new THREE.MeshBasicMaterial({ color: 0x2b6cb0, transparent: true, opacity: 0.22, side: THREE.DoubleSide })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = 0.002;
  root.add(floor);

  const plinth = new THREE.Mesh(
    new THREE.CylinderGeometry(0.40, 0.40, 0.06, 48),
    new THREE.MeshLambertMaterial({ color: 0x111827 })
  );
  plinth.position.set(c.x, c.y, c.z);
  root.add(plinth);

  const rail = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.012, 0.03),
    new THREE.MeshLambertMaterial({ color: 0xe6b84c })
  );
  rail.position.set(star.x + 0.12, star.y - 0.08, star.z);
  root.add(rail);

  const starMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.07, 24, 16),
    new THREE.MeshBasicMaterial({ color: 0xfff3d6 })
  );
  starMesh.position.set(star.x, star.y, star.z);
  starMesh.name = "starA";
  root.add(starMesh);

  const corona = new THREE.Mesh(
    new THREE.SphereGeometry(0.09, 16, 12),
    new THREE.MeshBasicMaterial({ color: 0xe6b84c, transparent: true, opacity: 0.28 })
  );
  corona.position.copy(starMesh.position);
  corona.name = "coronaA";
  root.add(corona);

  const starB = new THREE.Mesh(
    new THREE.SphereGeometry(0.09, 20, 14),
    new THREE.MeshBasicMaterial({ color: 0xcc79a7 })
  );
  starB.position.set(star.x, star.y, star.z - 0.53);
  starB.name = "starB";
  starB.visible = false;
  root.add(starB);

  const sled = new THREE.Group();
  sled.name = "photometer";
  const tube = new THREE.Mesh(
    new THREE.CylinderGeometry(0.018, 0.022, 0.11, 12),
    new THREE.MeshLambertMaterial({ color: 0xe6b84c })
  );
  tube.rotation.z = Math.PI / 2;
  sled.add(tube);
  const aperture = new THREE.Mesh(
    new THREE.TorusGeometry(0.028, 0.005, 8, 20),
    new THREE.MeshBasicMaterial({ color: 0x7ce8e0 })
  );
  aperture.rotation.y = Math.PI / 2;
  sled.add(aperture);
  sled.position.set(star.x + 0.14, star.y, star.z);
  root.add(sled);

  const dust = new THREE.Mesh(
    new THREE.BoxGeometry(0.18, 0.16, 0.16),
    new THREE.MeshBasicMaterial({ color: 0x1d2432, transparent: true, opacity: 0.0 })
  );
  dust.position.set(star.x + 0.16, star.y, star.z);
  dust.name = "dust";
  root.add(dust);

  const shells = buildShells(THREE, new THREE.Vector3(star.x, star.y, star.z));
  root.add(shells);

  const hemi = new THREE.HemisphereLight(0xf3ead6, 0x111827, 0.85);
  root.add(hemi);

  return { root, starMesh, corona, starB, sled, dust, shells, star, center: c };
}

export function updateLuminosityScene(sceneBits, state) {
  const { starMesh, corona, starB, sled, dust, star } = sceneBits;
  const r = visualRadiusM(state.starA.R || 1);
  starMesh.scale.setScalar((r / 0.07) * 1.2);
  corona.scale.setScalar((r / 0.07) * 1.2);
  const rgb = starColorRgb(state.starA.T || 5772);
  starMesh.material.color.setRGB(rgb.r / 255, rgb.g / 255, rgb.b / 255);
  starB.visible = !!state.compare;
  const d = state.starA.d;
  const t = state.shellMode
    ? Math.max(0, Math.min(1, (d / (state.d0 || 1) - 0.5) / 3.0))
    : Math.max(0, Math.min(1, Math.log10(Math.max(0.1, d) / 0.1) / Math.log10(200 / 0.1)));
  sled.position.x = star.x + 0.06 + t * 0.26;
  const A = state.starA.A || 0;
  dust.material.opacity = A > 0 ? 0.18 + 0.2 * (A / 2) : 0;
  dust.visible = A > 0;
}

export function railDistanceFromX(x, starX, state) {
  const t = Math.max(0, Math.min(1, (x - (starX + 0.06)) / 0.26));
  if (state.shellMode) return 0.5 * (state.d0 || 1) + t * 3.0 * (state.d0 || 1);
  return Math.pow(10, Math.log10(0.1) + t * Math.log10(200 / 0.1));
}
