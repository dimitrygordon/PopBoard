// Lighting, floor ring, viewpoints, inspector pedestal, and 72 Hz scene graph.
import { buildWall } from "./pt-vr-wall.js";
import { buildInspector, orbitalAt } from "./pt-vr-orbitals.js";
import { VIEWPOINTS, originHeight } from "./pt-vr-panel-layout.js";
import { drawConsole, drawBoard, makeCanvas, applyCanvasTexture } from "./pt-vr-panels.js";
import { consoleLayout, boardLayout } from "./pt-vr-panel-layout.js";

export function buildScene(THREE, elements) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x060A14);
  scene.add(new THREE.AmbientLight(0x8AA0C0, 0.55));
  const sun = new THREE.DirectionalLight(0xFFF7E6, 0.85);
  sun.position.set(1.2, 2.4, 0.6);
  scene.add(sun);

  const floor = new THREE.Mesh(
    new THREE.RingGeometry(0.55, 0.62, 32),
    new THREE.MeshBasicMaterial({ color: 0x2B6CB0, side: THREE.DoubleSide, toneMapped: false })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = 0.01;
  scene.add(floor);

  const wall = buildWall(THREE, elements);
  scene.add(wall.tiles, wall.bars, wall.hover, wall.selected);

  const inspector = buildInspector(THREE);
  scene.add(inspector.root);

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
    new THREE.PlaneGeometry(0.92, 0.92 * brdLay.height / brdLay.width),
    new THREE.MeshBasicMaterial({ map: brdTex, transparent: true, toneMapped: false })
  );
  scene.add(consoleMesh, boardMesh);

  const fade = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0, depthTest: false, toneMapped: false })
  );
  fade.renderOrder = 99;

  function placeDiorama(Oy) {
    inspector.root.position.set(0, Oy + 0.06, -1.05);
    consoleMesh.position.set(0.58, Oy - 0.14, -0.78);
    consoleMesh.rotation.set(-24 * Math.PI / 180, -0.35, 0);
    boardMesh.position.set(-0.68, Oy + 0.14, -1.18);
    boardMesh.rotation.set(0, 22 * Math.PI / 180, 0);
  }

  function redraw(state, hoverId) {
    drawConsole(conCv, state, hoverId);
    drawBoard(brdCv, state);
    conTex.needsUpdate = true;
    brdTex.needsUpdate = true;
  }

  return {
    scene, wall, inspector, consoleMesh, boardMesh, fade, conCv, brdCv,
    placeDiorama, redraw, orbitalAt, VIEWPOINTS, originHeight,
  };
}
