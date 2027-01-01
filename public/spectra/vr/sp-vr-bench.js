// Kirchhoff optical bench: lamp, gas tubes, chamber pips, slit, grating/prism, beam fan.

import { wavelengthColor, dispersionAngle } from "./sp-vr-model.js";

export function buildBench(THREE, eyeY = 1.2) {
  const root = new THREE.Group();
  const y = eyeY - 0.50;
  const z = -1.36;

  const floor = new THREE.Mesh(
    new THREE.RingGeometry(2.15, 2.2, 64),
    new THREE.MeshBasicMaterial({ color: 0x2b6cb0, transparent: true, opacity: 0.22, side: THREE.DoubleSide })
  );
  floor.rotation.x = -Math.PI / 2;
  root.add(floor);

  const table = new THREE.Mesh(
    new THREE.BoxGeometry(0.52, 0.05, 0.32),
    new THREE.MeshLambertMaterial({ color: 0x111827 })
  );
  table.position.set(0, y, z);
  root.add(table);

  const rail = new THREE.Mesh(
    new THREE.BoxGeometry(0.46, 0.012, 0.03),
    new THREE.MeshLambertMaterial({ color: 0xe6b84c })
  );
  rail.position.set(0, y + 0.04, z);
  root.add(rail);

  const lamp = new THREE.Mesh(
    new THREE.SphereGeometry(0.045, 16, 12),
    new THREE.MeshBasicMaterial({ color: 0xfff3d6 })
  );
  lamp.position.set(-0.10, y + 0.12, z);
  lamp.name = "lamp";
  root.add(lamp);

  const tube = new THREE.Mesh(
    new THREE.CylinderGeometry(0.025, 0.025, 0.22, 12),
    new THREE.MeshBasicMaterial({ color: 0x7ce8e0, transparent: true, opacity: 0.7 })
  );
  tube.position.set(-0.10, y + 0.16, z);
  tube.name = "tube";
  tube.visible = false;
  root.add(tube);

  const rack = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.012, 0.012, 0.1, 8),
    new THREE.MeshBasicMaterial({ color: 0x56b4e9, transparent: true, opacity: 0.8 }),
    7
  );
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 7; i++) {
    dummy.position.set(-0.02 + (i - 3) * 0.022, y + 0.1, z - 0.08);
    dummy.updateMatrix();
    rack.setMatrixAt(i, dummy.matrix);
  }
  rack.instanceMatrix.needsUpdate = true;
  rack.name = "rack";
  root.add(rack);

  const chamber = new THREE.Mesh(
    new THREE.CylinderGeometry(0.1, 0.1, 0.18, 20),
    new THREE.MeshBasicMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.22 })
  );
  chamber.position.set(-0.10, y + 0.14, z);
  chamber.name = "chamber";
  root.add(chamber);

  const pips = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.006, 6, 4),
    new THREE.MeshBasicMaterial({ color: 0xe6b84c }),
    36
  );
  pips.name = "pips";
  root.add(pips);

  const slit = new THREE.Mesh(
    new THREE.BoxGeometry(0.02, 0.16, 0.12),
    new THREE.MeshLambertMaterial({ color: 0xe6b84c })
  );
  slit.position.set(0.02, y + 0.14, z);
  root.add(slit);

  const grating = new THREE.Mesh(
    new THREE.BoxGeometry(0.01, 0.12, 0.12),
    new THREE.MeshBasicMaterial({ color: 0x7ce8e0, transparent: true, opacity: 0.55 })
  );
  grating.position.set(0.12, y + 0.14, z);
  grating.name = "grating";
  root.add(grating);

  const prism = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0, 0.07, 0.12, 3),
    new THREE.MeshBasicMaterial({ color: 0xcc79a7, transparent: true, opacity: 0.55 })
  );
  prism.position.set(0.12, y + 0.14, z);
  prism.name = "prism";
  prism.visible = false;
  root.add(prism);

  const fanGeo = new THREE.BufferGeometry();
  const fanPos = new Float32Array(3 * 3 * 24);
  const fanCol = new Float32Array(3 * 3 * 24);
  fanGeo.setAttribute("position", new THREE.BufferAttribute(fanPos, 3));
  fanGeo.setAttribute("color", new THREE.BufferAttribute(fanCol, 3));
  const fan = new THREE.Mesh(
    fanGeo,
    new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.55, side: THREE.DoubleSide })
  );
  fan.name = "fan";
  root.add(fan);

  root.add(new THREE.HemisphereLight(0xf3ead6, 0x111827, 0.9));

  return { root, lamp, tube, chamber, pips, grating, prism, fan, dummy, y, z };
}

export function updateBench(bits, state, t) {
  const emission = state.mode === "emission";
  bits.lamp.visible = !emission && state.lampOn !== false;
  bits.tube.visible = emission;
  bits.chamber.visible = state.mode === "absorption" || state.mode === "workbench" || state.mode === "mystery" || state.chamberIn;
  bits.grating.visible = state.opticType !== "prism";
  bits.prism.visible = state.opticType === "prism";

  const pos = bits.fan.geometry.attributes.position;
  const col = bits.fan.geometry.attributes.color;
  const origin = { x: 0.12, y: bits.y + 0.14, z: bits.z };
  for (let i = 0; i < 24; i++) {
    const nm = 380 + (i / 23) * 370;
    const ang = (dispersionAngle(nm, state.opticType) * Math.PI) / 180;
    const c = wavelengthColor(nm);
    const x1 = origin.x + Math.cos(ang) * 0.20;
    const z1 = origin.z + Math.sin(ang) * 0.20;
    const i0 = i * 9;
    pos.array[i0] = origin.x; pos.array[i0 + 1] = origin.y - 0.04; pos.array[i0 + 2] = origin.z;
    pos.array[i0 + 3] = origin.x; pos.array[i0 + 4] = origin.y + 0.04; pos.array[i0 + 5] = origin.z;
    pos.array[i0 + 6] = x1; pos.array[i0 + 7] = origin.y; pos.array[i0 + 8] = z1;
    for (let k = 0; k < 3; k++) {
      col.array[i0 + k * 3] = c.r;
      col.array[i0 + k * 3 + 1] = c.g;
      col.array[i0 + k * 3 + 2] = c.b;
    }
  }
  pos.needsUpdate = true;
  col.needsUpdate = true;

  const dummy = bits.dummy;
  const showPips = bits.chamber.visible;
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2 + t * 0.4;
    const r = 0.11 + 0.04 * ((i % 5) / 5);
    dummy.position.set(-0.10 + Math.cos(a) * r, bits.y + 0.14 + ((i % 3) - 1) * 0.03, bits.z + Math.sin(a) * r);
    dummy.scale.setScalar(showPips ? 1 : 0);
    dummy.updateMatrix();
    bits.pips.setMatrixAt(i, dummy.matrix);
  }
  bits.pips.instanceMatrix.needsUpdate = true;
}
