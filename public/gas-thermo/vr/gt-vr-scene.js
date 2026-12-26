// Lab bench stage, KMT chamber, particle instancing, HUD panels, 72 Hz loop helpers.
import { buildChamber } from "./gt-vr-chamber.js";
import {
  visualDotCount, spawnParticles, particleRadius, isDiatomic, speedTierColor,
  MAX_DOTS, FLASH_POOL,
} from "./gt-vr-particles.js";
import { VIEWPOINTS, originHeight, consoleLayout, boardLayout } from "./gt-vr-panel-layout.js";
import { drawConsole, drawBoard, makeCanvas, applyCanvasTexture } from "./gt-vr-panels.js";
import { vRms, speedOf, L } from "../gas-physics.js";

export function buildScene(THREE) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x060A14);
  scene.add(new THREE.AmbientLight(0x8AA0C0, 0.55));
  const sun = new THREE.DirectionalLight(0xFFF7E6, 0.85);
  sun.position.set(1.0, 2.2, 0.4);
  scene.add(sun);

  const floor = new THREE.Mesh(
    new THREE.RingGeometry(0.55, 0.62, 32),
    new THREE.MeshBasicMaterial({ color: 0x2B6CB0, side: THREE.DoubleSide, toneMapped: false })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = 0.01;
  scene.add(floor);

  const bench = new THREE.Mesh(
    new THREE.BoxGeometry(1.15, 0.04, 0.55),
    new THREE.MeshBasicMaterial({ color: 0x1D2432, toneMapped: false })
  );
  scene.add(bench);

  const chamber = buildChamber(THREE);
  scene.add(chamber.root);

  const particles = new THREE.InstancedMesh(
    new THREE.SphereGeometry(1, 10, 8),
    new THREE.MeshBasicMaterial({ toneMapped: false }),
    MAX_DOTS
  );
  particles.frustumCulled = false;
  particles.count = 0;
  chamber.root.add(particles);

  const dumbbell = new THREE.InstancedMesh(
    new THREE.SphereGeometry(1, 8, 6),
    new THREE.MeshBasicMaterial({ toneMapped: false }),
    MAX_DOTS
  );
  dumbbell.frustumCulled = false;
  dumbbell.count = 0;
  dumbbell.visible = false;
  chamber.root.add(dumbbell);

  const flashes = new THREE.InstancedMesh(
    new THREE.RingGeometry(0.012, 0.02, 12),
    new THREE.MeshBasicMaterial({ color: 0x7CE8E0, side: THREE.DoubleSide, transparent: true, opacity: 0.85, toneMapped: false }),
    FLASH_POOL
  );
  flashes.frustumCulled = false;
  flashes.count = 0;
  chamber.root.add(flashes);

  const conLay = consoleLayout();
  const brdLay = boardLayout();
  const conCv = makeCanvas(conLay.width, conLay.height);
  const brdCv = makeCanvas(brdLay.width, brdLay.height);
  const conTex = applyCanvasTexture(THREE, conCv);
  const brdTex = applyCanvasTexture(THREE, brdCv);
  const consoleMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.86, 0.86 * conLay.height / conLay.width),
    new THREE.MeshBasicMaterial({ map: conTex, transparent: true, toneMapped: false })
  );
  const boardMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.98, 0.98 * brdLay.height / brdLay.width),
    new THREE.MeshBasicMaterial({ map: brdTex, transparent: true, toneMapped: false })
  );
  scene.add(consoleMesh, boardMesh);

  const fade = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0, depthTest: false, toneMapped: false })
  );
  fade.renderOrder = 99;

  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  const flashAge = new Float32Array(FLASH_POOL);
  let flashHead = 0;

  function placeDiorama(Oy) {
    const eyeY = 1.2;
    const az = 32 * Math.PI / 180;
    const radius = 1.18;
    bench.position.set(0, 0.48, -1.16);
    chamber.root.position.set(0.12, 0.54, -1.18);
    chamber.root.scale.setScalar(0.54);
    consoleMesh.position.set(Math.sin(az) * radius, 1.10, -Math.cos(az) * radius);
    boardMesh.position.set(-Math.sin(az) * radius, 1.10, -Math.cos(az) * radius);
    consoleMesh.lookAt(0, eyeY, 0.35);
    boardMesh.lookAt(0, eyeY, 0.35);
  }

  function syncParticles(parts, gas) {
    const r = particleRadius(gas.id);
    const vRef = vRms(gas, 300);
    particles.count = parts.length;
    const dia = isDiatomic(gas);
    dumbbell.visible = dia;
    dumbbell.count = dia ? parts.length : 0;
    parts.forEach((p, i) => {
      dummy.position.set(p.x, p.y, p.z);
      dummy.scale.setScalar(r);
      dummy.updateMatrix();
      particles.setMatrixAt(i, dummy.matrix);
      col.set(speedTierColor(speedOf(p), vRef));
      particles.setColorAt(i, col);
      if (dia) {
        dummy.position.set(p.x + r * 1.15, p.y, p.z);
        dummy.scale.setScalar(r * 0.72);
        dummy.updateMatrix();
        dumbbell.setMatrixAt(i, dummy.matrix);
        dumbbell.setColorAt(i, col);
      }
    });
    particles.instanceMatrix.needsUpdate = true;
    if (particles.instanceColor) particles.instanceColor.needsUpdate = true;
    if (dia) {
      dumbbell.instanceMatrix.needsUpdate = true;
      if (dumbbell.instanceColor) dumbbell.instanceColor.needsUpdate = true;
    }
  }

  function spawnFlash(hit) {
    const i = flashHead++ % FLASH_POOL;
    dummy.position.set(hit.x, hit.y, hit.z);
    dummy.scale.set(1, 1, 1);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    flashes.setMatrixAt(i, dummy.matrix);
    flashAge[i] = 0.18;
    flashes.count = FLASH_POOL;
    flashes.instanceMatrix.needsUpdate = true;
  }

  function tickFlashes(dt) {
    for (let i = 0; i < FLASH_POOL; i++) {
      if (flashAge[i] > 0) flashAge[i] -= dt;
    }
  }

  function redraw(state, hoverId) {
    drawConsole(conCv, state, hoverId);
    drawBoard(brdCv, state);
    conTex.needsUpdate = true;
    brdTex.needsUpdate = true;
  }

  return {
    scene, chamber, particles, flashes, consoleMesh, boardMesh, fade, bench,
    placeDiorama, redraw, syncParticles, spawnFlash, tickFlashes,
    VIEWPOINTS, originHeight, visualDotCount, spawnParticles, L,
  };
}
