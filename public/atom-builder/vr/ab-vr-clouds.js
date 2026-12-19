// Nested translucent probability shells and stochastic electron markers.
import { CLOUD_RADII, R_ATOM } from "./ab-vr-panel-layout.js";
import { shellCounts, electronBand } from "../ab-model.js";

export function buildClouds(THREE) {
  const root = new THREE.Group();
  root.name = "ab-clouds";
  const shells = [];
  const rims = [];
  CLOUD_RADII.forEach((k, i) => {
    const r = k * R_ATOM;
    const sph = new THREE.Mesh(
      new THREE.SphereGeometry(r, 16, 12),
      new THREE.MeshBasicMaterial({
        color: 0x56B4E9, transparent: true, opacity: 0.12 + i * 0.03,
        depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
      })
    );
    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(r, 0.003, 6, 32),
      new THREE.MeshBasicMaterial({ color: 0x56B4E9, transparent: true, opacity: 0.45, toneMapped: false })
    );
    rim.rotation.x = Math.PI / 2;
    sph.visible = rim.visible = false;
    root.add(sph, rim);
    shells.push(sph);
    rims.push(rim);
  });

  const electrons = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.009, 10, 8),
    new THREE.MeshBasicMaterial({ color: 0x7CE8E0, toneMapped: false }),
    22
  );
  electrons.frustumCulled = false;
  electrons.count = 0;
  root.add(electrons);

  const slots = new THREE.InstancedMesh(
    new THREE.TorusGeometry(0.016, 0.0025, 6, 16),
    new THREE.MeshBasicMaterial({ color: 0xE6B84C, toneMapped: false }),
    8
  );
  slots.frustumCulled = false;
  slots.count = 0;
  root.add(slots);

  const dummy = new THREE.Object3D();
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

  function sampleBand(rIn, rOut) {
    const u = rnd() * 2 - 1, t = rnd() * Math.PI * 2, rr = Math.sqrt(1 - u * u);
    const rad = rIn + rnd() * (rOut - rIn);
    return [rad * rr * Math.cos(t), rad * u, rad * rr * Math.sin(t)];
  }

  function update(atom, nucR, S, resample = true) {
    const counts = shellCounts(atom.e);
    const radii = CLOUD_RADII.map((k) => k * R_ATOM);
    counts.forEach((c, i) => {
      shells[i].visible = rims[i].visible = c > 0;
    });
    electrons.count = Math.min(22, atom.e);
    let ei = 0;
    counts.forEach((c, si) => {
      const [rIn, rOut] = electronBand(si, nucR, radii, S);
      for (let j = 0; j < c && ei < 22; j++, ei++) {
        if (resample || !electrons.userData.placed) {
          const [x, y, z] = sampleBand(rIn, rOut);
          dummy.position.set(x, y, z);
        } else {
          dummy.position.set(0, 0, 0);
        }
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        electrons.setMatrixAt(ei, dummy.matrix);
      }
    });
    electrons.userData.placed = true;
    electrons.instanceMatrix.needsUpdate = true;

    const q = atom.p - atom.e;
    const missing = Math.max(0, Math.min(8, q));
    slots.count = missing;
    for (let i = 0; i < missing; i++) {
      const a = (i / Math.max(1, missing)) * Math.PI * 2;
      dummy.position.set(Math.cos(a) * radii[Math.min(3, counts.length - 1)] * 0.7, 0.02, Math.sin(a) * radii[Math.min(3, counts.length - 1)] * 0.7);
      dummy.rotation.set(Math.PI / 2, 0, 0);
      dummy.updateMatrix();
      slots.setMatrixAt(i, dummy.matrix);
    }
    dummy.rotation.set(0, 0, 0);
    slots.instanceMatrix.needsUpdate = true;
  }

  return { root, update, electrons, shells };
}
