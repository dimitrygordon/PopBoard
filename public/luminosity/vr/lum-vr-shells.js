// Concentric light shells, solid-angle pyramid, and unit-area patch tiles.

export const SHELL_RADII = [0.10, 0.20, 0.30];
export const TILE_COUNTS = [1, 4, 9];

export function buildShells(THREE, starPos) {
  const group = new THREE.Group();
  group.name = "shells";
  const positions = [];
  const segs = 48;
  for (const r of SHELL_RADII) {
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      positions.push(Math.cos(a0) * r, 0, Math.sin(a0) * r, Math.cos(a1) * r, 0, Math.sin(a1) * r);
      positions.push(0, Math.cos(a0) * r, Math.sin(a0) * r, 0, Math.cos(a1) * r, Math.sin(a1) * r);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  const lines = new THREE.LineSegments(
    geo,
    new THREE.LineBasicMaterial({ color: 0xe6b84c, transparent: true, opacity: 0.28 })
  );
  lines.position.copy(starPos);
  group.add(lines);

  const pulseGeo = new THREE.RingGeometry(0.085, 0.098, 48);
  const pulse = new THREE.Mesh(
    pulseGeo,
    new THREE.MeshBasicMaterial({ color: 0xe6b84c, transparent: true, opacity: 0.35, side: THREE.DoubleSide })
  );
  pulse.rotation.x = Math.PI / 2;
  pulse.position.copy(starPos);
  pulse.name = "pulse";
  group.add(pulse);

  const tileCount = 14;
  const tileGeo = new THREE.PlaneGeometry(0.028, 0.028);
  const tileMat = new THREE.MeshBasicMaterial({
    color: 0xe6b84c,
    transparent: true,
    opacity: 0.65,
    side: THREE.DoubleSide,
  });
  const tiles = new THREE.InstancedMesh(tileGeo, tileMat, tileCount);
  tiles.name = "tiles";
  const dummy = new THREE.Object3D();
  let idx = 0;
  const half = (12 * Math.PI) / 180;
  for (let s = 0; s < 3; s++) {
    const n = s + 1;
    const r = SHELL_RADII[s];
    for (let iy = 0; iy < n; iy++) {
      for (let ix = 0; ix < n; ix++) {
        const u = n === 1 ? 0 : (ix / (n - 1) - 0.5) * 2 * half;
        const v = n === 1 ? 0 : (iy / (n - 1) - 0.5) * 2 * half;
        dummy.position.set(starPos.x + Math.cos(v) * Math.cos(u) * r, starPos.y + Math.sin(v) * r, starPos.z + Math.cos(v) * Math.sin(u) * r);
        dummy.lookAt(starPos);
        dummy.updateMatrix();
        tiles.setMatrixAt(idx++, dummy.matrix);
      }
    }
  }
  tiles.instanceMatrix.needsUpdate = true;
  group.add(tiles);

  const pyr = [];
  const r = SHELL_RADII[2];
  const corners = [
    [half, half],
    [half, -half],
    [-half, half],
    [-half, -half],
  ];
  for (const [u, v] of corners) {
    pyr.push(starPos.x, starPos.y, starPos.z);
    pyr.push(starPos.x + Math.cos(v) * Math.cos(u) * r, starPos.y + Math.sin(v) * r, starPos.z + Math.cos(v) * Math.sin(u) * r);
  }
  const pgeo = new THREE.BufferGeometry();
  pgeo.setAttribute("position", new THREE.Float32BufferAttribute(pyr, 3));
  group.add(new THREE.LineSegments(pgeo, new THREE.LineBasicMaterial({ color: 0xf3ead6, transparent: true, opacity: 0.7 })));

  const pipGeo = new THREE.SphereGeometry(0.006, 6, 4);
  const pips = new THREE.InstancedMesh(pipGeo, new THREE.MeshBasicMaterial({ color: 0xf3ead6 }), 48);
  pips.name = "pips";
  group.add(pips);

  group.userData.tiles = tiles;
  group.userData.pips = pips;
  group.userData.pulse = pulse;
  group.userData.dummy = dummy;
  return group;
}

export function updatePips(THREE, shells, t, starPos, paused) {
  const pips = shells.userData.pips;
  const dummy = shells.userData.dummy;
  const phase = paused ? 0.35 : (t * 0.25) % 1;
  for (let i = 0; i < 48; i++) {
    const u = ((i % 8) / 7 - 0.5) * 0.35;
    const v = (Math.floor(i / 8) / 5 - 0.5) * 0.35;
    const r = 0.06 + phase * (SHELL_RADII[2] - 0.06);
    dummy.position.set(starPos.x + r, starPos.y + v * r, starPos.z + u * r);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    pips.setMatrixAt(i, dummy.matrix);
  }
  pips.instanceMatrix.needsUpdate = true;
  if (shells.userData.pulse) {
    const s = 0.9 + phase * 2.2;
    shells.userData.pulse.scale.setScalar(s);
  }
}
