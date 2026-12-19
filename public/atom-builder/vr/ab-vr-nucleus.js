// InstancedMesh proton/neutron cluster for Atom Builder VR.
import { packNucleons, R_ATOM, PALETTE } from "./ab-vr-panel-layout.js";
import { nucleonSize, nucleusRadius, nucleusCap } from "../ab-model.js";

export function buildNucleus(THREE) {
  const geo = new THREE.SphereGeometry(1, 16, 12);
  const mat = new THREE.MeshBasicMaterial({ toneMapped: false });
  const mesh = new THREE.InstancedMesh(geo, mat, 50);
  mesh.frustumCulled = false;
  mesh.count = 0;
  mesh.name = "ab-nucleons";

  const plus = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(0.018, 0.018),
    new THREE.MeshBasicMaterial({ color: 0xF3EAD6, toneMapped: false, side: THREE.DoubleSide }),
    20
  );
  plus.frustumCulled = false;
  plus.count = 0;

  const dummy = new THREE.Object3D();
  const col = new THREE.Color();

  function update(atom, jitter = 0) {
    const A = atom.p + atom.n;
    const S = nucleonSize(A, 0.028, R_ATOM);
    const cap = nucleusCap(S, R_ATOM);
    const nucR = Math.min(cap, nucleusRadius(A, S) || 0.02);
    const pts = packNucleons(A);
    mesh.count = A;
    plus.count = atom.p;
    for (let i = 0; i < A; i++) {
      const [x, y, z] = pts[i] || [0, 0, 0];
      const jx = jitter ? Math.sin(i * 1.7 + jitter) * 0.004 * jitter : 0;
      dummy.position.set(x * nucR * 1.6 + jx, y * nucR * 1.6, z * nucR * 1.6);
      dummy.scale.setScalar(S);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      col.setHex(i < atom.p ? 0xE69F00 : 0x94A3B8);
      mesh.setColorAt(i, col);
      if (i < atom.p) {
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        plus.setMatrixAt(i, dummy.matrix);
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    plus.instanceMatrix.needsUpdate = true;
    return { S, nucR };
  }

  return { mesh, plus, update, palette: PALETTE };
}
