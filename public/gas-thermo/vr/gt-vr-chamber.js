// Transparent KMT chamber, grabbable piston, thermal base, gauge and thermometer.
import { L_VR, chamberHeightM } from "./gt-vr-particles.js";
import { V_MIN, V_MAX, L } from "../gas-physics.js";

export function volumeToHeight(V) {
  return chamberHeightM(V);
}

export function heightToVolume(H) {
  const litres = H / 0.12;
  const V = litres * L;
  return Math.min(V_MAX, Math.max(V_MIN, V));
}

export function buildChamber(THREE) {
  const root = new THREE.Group();
  root.name = "gt-chamber";

  const glass = new THREE.Mesh(
    new THREE.BoxGeometry(L_VR, 0.54, L_VR),
    new THREE.MeshBasicMaterial({ color: 0x56B4E9, transparent: true, opacity: 0.12, depthWrite: false, side: THREE.DoubleSide, toneMapped: false })
  );
  glass.position.y = 0.27;
  root.add(glass);

  const railMat = new THREE.MeshBasicMaterial({ color: 0x94A3B8, toneMapped: false });
  const rails = new THREE.InstancedMesh(new THREE.BoxGeometry(0.012, 0.54, 0.012), railMat, 4);
  const dummy = new THREE.Object3D();
  const hx = L_VR / 2, hz = L_VR / 2;
  [[-hx, -hz], [hx, -hz], [-hx, hz], [hx, hz]].forEach(([x, z], i) => {
    dummy.position.set(x, 0.27, z);
    dummy.updateMatrix();
    rails.setMatrixAt(i, dummy.matrix);
  });
  rails.instanceMatrix.needsUpdate = true;
  root.add(rails);

  const piston = new THREE.Group();
  const plate = new THREE.Mesh(
    new THREE.BoxGeometry(0.336, 0.035, 0.336),
    new THREE.MeshBasicMaterial({ color: 0xE6B84C, toneMapped: false })
  );
  const rod = new THREE.Mesh(
    new THREE.CylinderGeometry(0.012, 0.012, 0.16, 8),
    new THREE.MeshBasicMaterial({ color: 0x94A3B8, toneMapped: false })
  );
  rod.position.y = 0.09;
  const handle = new THREE.Mesh(
    new THREE.BoxGeometry(0.16, 0.03, 0.03),
    new THREE.MeshBasicMaterial({ color: 0x7CE8E0, toneMapped: false })
  );
  handle.position.y = 0.18;
  handle.name = "piston-handle";
  piston.add(plate, rod, handle);
  root.add(piston);

  const base = new THREE.Mesh(
    new THREE.BoxGeometry(0.40, 0.04, 0.40),
    new THREE.MeshBasicMaterial({ color: 0x1D2432, toneMapped: false })
  );
  base.position.y = -0.02;
  root.add(base);

  const weights = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.05, 0.05, 0.04, 10),
    new THREE.MeshBasicMaterial({ color: 0x94A3B8, toneMapped: false }),
    3
  );
  weights.count = 0;
  root.add(weights);

  const gauge = new THREE.Group();
  const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.01, 8, 24), new THREE.MeshBasicMaterial({ color: 0xE6B84C, toneMapped: false }));
  const face = new THREE.Mesh(new THREE.CircleGeometry(0.085, 24), new THREE.MeshBasicMaterial({ color: 0x111827, toneMapped: false }));
  const needleIdeal = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.07, 0.004), new THREE.MeshBasicMaterial({ color: 0xF3EAD6, toneMapped: false }));
  needleIdeal.position.y = 0.03;
  const needleWall = new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.065, 0.004), new THREE.MeshBasicMaterial({ color: 0x7CE8E0, transparent: true, opacity: 0.8, toneMapped: false }));
  needleWall.position.y = 0.028;
  gauge.add(bezel, face, needleIdeal, needleWall);
  gauge.position.set(0, 0.42, -0.24);
  root.add(gauge);

  const thermo = new THREE.Group();
  const tube = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.28, 0.03), new THREE.MeshBasicMaterial({ color: 0x1D2432, toneMapped: false }));
  const fill = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.24, 0.018), new THREE.MeshBasicMaterial({ color: 0x56B4E9, toneMapped: false }));
  fill.position.y = 0;
  thermo.add(tube, fill);
  thermo.position.set(0.20, 0.26, -0.18);
  root.add(thermo);

  function setVolume(V) {
    const H = volumeToHeight(V);
    piston.position.y = H;
    glass.scale.y = Math.max(0.12, H / 0.54);
    glass.position.y = H / 2;
    rails.scale.y = Math.max(0.12, H / 0.54);
    rails.position.y = H / 2 - 0.27;
  }

  function setSource(id) {
    const colors = { none: 0x1D2432, ice: 0x2B6CB0, plate: 0xE6B84C, burner: 0xE69F00 };
    base.material.color.setHex(colors[id] || colors.none);
  }

  function setNeedles(Pideal, Pwall, full = 800000) {
    const a = (P) => -0.75 * Math.PI + 1.5 * Math.PI * Math.min(1, Math.max(0, P / full));
    needleIdeal.rotation.z = a(Pideal);
    needleWall.rotation.z = a(Pwall);
  }

  function setTemp(T) {
    const u = Math.min(1, Math.max(0, (T - 100) / 500));
    fill.scale.y = Math.max(0.05, u);
    fill.position.y = -0.12 + 0.12 * u;
    fill.material.color.setHex(u > 0.55 ? 0xE69F00 : 0x56B4E9);
  }

  function setWeights(n) {
    weights.count = Math.max(0, Math.min(3, n));
    for (let i = 0; i < weights.count; i++) {
      dummy.position.set(0, piston.position.y + 0.22 + i * 0.045, 0);
      dummy.updateMatrix();
      weights.setMatrixAt(i, dummy.matrix);
    }
    weights.instanceMatrix.needsUpdate = true;
  }

  setVolume(2 * L);
  return { root, piston, handle, glass, setVolume, setSource, setNeedles, setTemp, setWeights, base };
}
