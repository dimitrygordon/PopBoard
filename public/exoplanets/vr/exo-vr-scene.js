// Tabletop exoplanet stage: barycenter, telescope on +Z, HZ ring, inclination arc.

import { limbIntensity } from "../../exoplanets-physics.js";
import { visualPlanetRadius } from "./exo-vr-system.js";

export function tableY(eyeY) {
  return eyeY - 0.16;
}

export function buildExoScene(THREE, eyeY = 1.2) {
  const root = new THREE.Group();
  const cy = tableY(eyeY);
  const cz = -0.95;

  const floor = new THREE.Mesh(
    new THREE.RingGeometry(2.15, 2.2, 64),
    new THREE.MeshBasicMaterial({ color: 0x2b6cb0, transparent: true, opacity: 0.22, side: THREE.DoubleSide })
  );
  floor.rotation.x = -Math.PI / 2;
  root.add(floor);

  const stage = new THREE.Mesh(
    new THREE.CylinderGeometry(0.78, 0.78, 0.06, 48),
    new THREE.MeshLambertMaterial({ color: 0x111827 })
  );
  stage.position.set(0, cy, cz);
  root.add(stage);

  const bary = new THREE.Group();
  const barMat = new THREE.MeshBasicMaterial({ color: 0xe6b84c });
  const bx = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.006, 0.008), barMat);
  const bz = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.006, 0.06), barMat);
  bary.add(bx, bz);
  bary.position.set(0, cy + 0.04, cz);
  bary.name = "barycenter";
  root.add(bary);

  const star = new THREE.Mesh(
    new THREE.SphereGeometry(0.08, 32, 24),
    new THREE.MeshBasicMaterial({ color: 0xfff3d6 })
  );
  paintLimb(THREE, star, 0.4, 0.25);
  star.material.vertexColors = true;
  star.material.needsUpdate = true;
  star.position.set(0, cy + 0.14, cz);
  star.name = "star";
  root.add(star);

  const halo = new THREE.Mesh(
    new THREE.TorusGeometry(0.1, 0.006, 8, 32),
    new THREE.MeshBasicMaterial({ color: 0x56b4e9 })
  );
  halo.rotation.x = Math.PI / 2;
  halo.position.copy(star.position);
  halo.name = "dopplerHalo";
  root.add(halo);

  const planet = new THREE.Mesh(
    new THREE.SphereGeometry(0.02, 16, 12),
    new THREE.MeshLambertMaterial({ color: 0x94a3b8 })
  );
  planet.name = "planet";
  root.add(planet);

  const reticle = new THREE.Mesh(
    new THREE.TorusGeometry(0.028, 0.003, 8, 24),
    new THREE.MeshBasicMaterial({ color: 0xe6b84c })
  );
  reticle.name = "reticle";
  root.add(reticle);

  const orbitPts = [];
  for (let i = 0; i <= 64; i++) {
    const a = (i / 64) * Math.PI * 2;
    orbitPts.push(new THREE.Vector3(Math.cos(a) * 0.42, 0, Math.sin(a) * 0.42));
  }
  const orbit = new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints(orbitPts),
    new THREE.LineBasicMaterial({ color: 0x56b4e9 })
  );
  orbit.position.set(0, cy + 0.14, cz);
  orbit.name = "orbit";
  root.add(orbit);

  const hz = new THREE.Mesh(
    new THREE.RingGeometry(0.28, 0.36, 48),
    new THREE.MeshBasicMaterial({ color: 0x56b4e9, transparent: true, opacity: 0.18, side: THREE.DoubleSide })
  );
  hz.rotation.x = -Math.PI / 2;
  hz.position.set(0, cy + 0.135, cz);
  hz.name = "hz";
  root.add(hz);

  const arcPts = [];
  for (let i = 0; i <= 24; i++) {
    const a = (i / 24) * (Math.PI / 2);
    arcPts.push(new THREE.Vector3(0.56 * Math.cos(a), 0.56 * Math.sin(a), 0));
  }
  const arc = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(arcPts),
    new THREE.LineBasicMaterial({ color: 0xe6b84c })
  );
  arc.position.set(0, cy + 0.14, cz);
  arc.name = "incArc";
  root.add(arc);

  const scope = new THREE.Mesh(
    new THREE.CylinderGeometry(0.025, 0.03, 0.12, 12),
    new THREE.MeshLambertMaterial({ color: 0x94a3b8 })
  );
  scope.rotation.x = Math.PI / 2;
  scope.position.set(0, cy + 0.14, -0.22);
  scope.name = "telescope";
  root.add(scope);

  const sight = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, cy + 0.14, -0.22),
      new THREE.Vector3(0, cy + 0.14, cz),
    ]),
    new THREE.LineBasicMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.55 })
  );
  root.add(sight);

  root.add(new THREE.HemisphereLight(0xf3ead6, 0x111827, 0.9));

  return { root, star, planet, halo, reticle, orbit, hz, arc, cy, cz };
}

function paintLimb(THREE, mesh, u1, u2) {
  const geo = mesh.geometry;
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i);
    const r = Math.min(0.999, Math.hypot(x, y) / 0.08);
    const I = Math.max(0.35, limbIntensity(r, u1, u2));
    colors[i * 3] = I;
    colors[i * 3 + 1] = 0.95 * I;
    colors[i * 3 + 2] = 0.82 * I;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
}

export function updateExoScene(bits, mapped, derived, state) {
  const scale = 0.42 / Math.max(derived.aAU, 0.02);
  const wobble = Math.max(8, 0.08 / Math.max(1e-6, Math.hypot(mapped.star.x, mapped.star.z) / derived.aAU / 1.496e11 || 1e-4));
  const starScale = 2.2e-10 * wobble;
  bits.star.position.set(mapped.star.x * starScale, bits.cy + 0.14 + mapped.star.y * starScale, bits.cz + mapped.star.z * starScale);
  const px = mapped.planet.x * scale * 2.2e-10;
  const py = mapped.planet.y * scale * 2.2e-10;
  const pz = mapped.planet.z * scale * 2.2e-10;
  bits.planet.position.set(px, bits.cy + 0.14 + py, bits.cz + pz);
  const starR = 0.08;
  const pr = visualPlanetRadius(derived.k, state.trueK && state.viewIndex === 1, starR);
  bits.planet.scale.setScalar(pr / 0.02);
  bits.reticle.position.copy(bits.planet.position);
  bits.reticle.visible = derived.k < 0.03;
  bits.reticle.lookAt(0, bits.cy + 0.14, -0.22);
  bits.hz.visible = !!state.showHZ;
  bits.halo.material.color.set(derived.rv < 0 ? 0x56b4e9 : 0xe69f00);
  const inc = (state.incDeg * Math.PI) / 180;
  bits.orbit.rotation.x = Math.PI / 2 - inc;
  bits.planet.position.y = bits.cy + 0.14 + py * Math.sin(inc) + pz * Math.cos(inc) * 0;
}
