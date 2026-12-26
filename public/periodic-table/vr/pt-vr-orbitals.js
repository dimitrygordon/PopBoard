// Tabletop Bohr 3D schematic and QM orbital clouds. Reuses orbitalCloud() (Tesla Q1).
import { orbitalCloud, defaultOrbital } from "../pt-core.js";
import { DISCLAIMER_QM, ORBITAL_MAX_R } from "./pt-vr-panel-layout.js";

export { DISCLAIMER_QM };

export function occupiedOrbitals(el) {
  return (el.orbs || []).filter((o) => o.e > 0);
}

export function orbitalAt(el, index) {
  const list = occupiedOrbitals(el);
  if (!list.length) return defaultOrbital(el.orbs || []);
  const i = ((index % list.length) + list.length) % list.length;
  return list[i];
}

function splitCloud(l, m, n) {
  const count = l === "s" ? 2400 : 3600;
  const pts = orbitalCloud(l, m, count, 11 + n);
  const plus = [], minus = [];
  const scale = Math.min(0.22, ORBITAL_MAX_R);
  for (const [x, y, z, s] of pts) {
    (s >= 0 ? plus : minus).push(x * scale, y * scale, z * scale);
  }
  return { plus, minus };
}

export function buildInspector(THREE) {
  const root = new THREE.Group();
  root.name = "pt-inspector";

  const pedestal = new THREE.Mesh(
    new THREE.TorusGeometry(0.30, 0.018, 8, 32), // outer radius 0.318 m, under the 0.36 m clamp
    new THREE.MeshBasicMaterial({ color: 0x2B6CB0, toneMapped: false })
  );
  pedestal.rotation.x = Math.PI / 2;
  root.add(pedestal);

  const plusGeo = new THREE.BufferGeometry();
  plusGeo.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(3600 * 3), 3));
  const minusGeo = new THREE.BufferGeometry();
  minusGeo.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(3600 * 3), 3));
  const plus = new THREE.Points(plusGeo, new THREE.PointsMaterial({ color: 0xE6B84C, size: 0.012, transparent: true, opacity: 0.85, depthWrite: false }));
  const minus = new THREE.Points(minusGeo, new THREE.PointsMaterial({ color: 0x56B4E9, size: 0.012, transparent: true, opacity: 0.85, depthWrite: false }));
  plus.name = "qm-plus";
  minus.name = "qm-minus";

  const axisMat = new THREE.MeshBasicMaterial({ color: 0x94A3B8, toneMapped: false });
  const axes = new THREE.Group();
  for (const [dx, dy, dz] of [[1, 0, 0], [0, 1, 0], [0, 0, 1]]) {
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.5, 6), axisMat);
    if (dx) tube.rotation.z = Math.PI / 2;
    if (dz) tube.rotation.x = Math.PI / 2;
    axes.add(tube);
  }
  const nucleus = new THREE.Mesh(new THREE.SphereGeometry(0.018, 10, 8), new THREE.MeshBasicMaterial({ color: 0xE6B84C, toneMapped: false }));

  const qm = new THREE.Group();
  qm.add(plus, minus, axes, nucleus);
  root.add(qm);

  const nucMesh = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.012, 8, 6),
    new THREE.MeshBasicMaterial({ toneMapped: false }),
    120
  );
  nucMesh.frustumCulled = false;
  const eMesh = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.01, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0x7CE8E0, toneMapped: false }),
    118
  );
  eMesh.frustumCulled = false;
  const shells = [];
  for (let i = 0; i < 7; i++) {
    const t = new THREE.Mesh(
      new THREE.TorusGeometry(0.08 + i * 0.035, 0.003, 6, 24),
      new THREE.MeshBasicMaterial({ color: 0x94A3B8, transparent: true, opacity: 0.7, toneMapped: false })
    );
    t.rotation.x = 0.4 + i * 0.15;
    t.visible = false;
    shells.push(t);
  }
  const bohr = new THREE.Group();
  bohr.add(nucMesh, eMesh, ...shells);
  bohr.visible = false;
  root.add(bohr);

  const dummy = new THREE.Object3D();
  const col = new THREE.Color();

  function setQM(el, orb) {
    qm.visible = true;
    bohr.visible = false;
    const m = 0;
    const { plus: p, minus: n } = splitCloud(orb.l, m, orb.n);
    plusGeo.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
    minusGeo.setAttribute("position", new THREE.Float32BufferAttribute(n, 3));
    plusGeo.computeBoundingSphere();
    minusGeo.computeBoundingSphere();
  }

  function setBohr(el) {
    qm.visible = false;
    bohr.visible = true;
    const A = Math.min(120, el.z + (el.neutrons || 0));
    nucMesh.count = A;
    for (let i = 0; i < A; i++) {
      const u = (i + 0.5) / A, a = i * 2.39996, rr = 0.05 * Math.cbrt(u);
      const y = 1 - 2 * u, k = Math.sqrt(1 - y * y);
      dummy.position.set(rr * k * Math.cos(a), rr * y, rr * k * Math.sin(a));
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      nucMesh.setMatrixAt(i, dummy.matrix);
      col.setHex(i < el.z ? 0xE69F00 : 0x94A3B8);
      nucMesh.setColorAt(i, col);
    }
    nucMesh.instanceMatrix.needsUpdate = true;
    if (nucMesh.instanceColor) nucMesh.instanceColor.needsUpdate = true;
    const shellsArr = el.shells || [];
    let ei = 0;
    shells.forEach((s, i) => { s.visible = i < shellsArr.length; });
    shellsArr.forEach((k, si) => {
      const r = 0.08 + si * 0.035;
      for (let j = 0; j < k && ei < 118; j++, ei++) {
        const a = (j / k) * Math.PI * 2;
        dummy.position.set(r * Math.cos(a), 0, r * Math.sin(a));
        dummy.updateMatrix();
        eMesh.setMatrixAt(ei, dummy.matrix);
      }
    });
    eMesh.count = ei;
    eMesh.instanceMatrix.needsUpdate = true;
  }

  function setMode(mode, el, orb) {
    if (!el) return;
    if (mode === "bohr") setBohr(el);
    else setQM(el, orb);
  }

  return { root, setMode, qm, bohr };
}
