// Tabletop atom stage, grab trays, HUD panels, and floor ring.
import { buildNucleus } from "./ab-vr-nucleus.js";
import { buildClouds } from "./ab-vr-clouds.js";
import { VIEWPOINTS, originHeight, consoleLayout, boardLayout, PANEL_WORLD_W, PANEL_WORLD_H } from "./ab-vr-panel-layout.js";
import { drawConsole, drawBoard, makeCanvas, applyCanvasTexture } from "./ab-vr-panels.js";

export function buildScene(THREE) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x060A14);
  scene.add(new THREE.AmbientLight(0x8AA0C0, 0.55));
  const sun = new THREE.DirectionalLight(0xFFF7E6, 0.85);
  sun.position.set(1.1, 2.2, 0.5);
  scene.add(sun);

  const floor = new THREE.Mesh(
    new THREE.RingGeometry(0.55, 0.62, 32),
    new THREE.MeshBasicMaterial({ color: 0x2B6CB0, side: THREE.DoubleSide, toneMapped: false })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = 0.01;
  scene.add(floor);

  const atom = new THREE.Group();
  atom.name = "ab-atom";
  const nucleus = buildNucleus(THREE);
  const clouds = buildClouds(THREE);
  atom.add(nucleus.mesh, nucleus.plus, clouds.root);
  atom.scale.setScalar(1.35);
  scene.add(atom);

  const trays = [];
  const traySpec = [
    { id: "proton", x: -0.26, color: 0xE69F00 },
    { id: "neutron", x: 0.00, color: 0x94A3B8 },
    { id: "electron", x: 0.26, color: 0x7CE8E0 },
  ];
  traySpec.forEach((t) => {
    const ped = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.09, 0.04, 12),
      new THREE.MeshBasicMaterial({ color: 0x1D2432, toneMapped: false })
    );
    const ball = new THREE.Mesh(
      new THREE.SphereGeometry(0.035, 10, 8),
      new THREE.MeshBasicMaterial({ color: t.color, toneMapped: false })
    );
    ball.position.y = 0.05;
    ball.name = "tray-" + t.id;
    const g = new THREE.Group();
    g.add(ped, ball);
    g.userData.kind = t.id;
    scene.add(g);
    trays.push(g);
  });

  const conLay = consoleLayout();
  const brdLay = boardLayout();
  const conCv = makeCanvas(conLay.width, conLay.height);
  const brdCv = makeCanvas(brdLay.width, brdLay.height);
  const conTex = applyCanvasTexture(THREE, conCv);
  const brdTex = applyCanvasTexture(THREE, brdCv);
  const conWorldW = PANEL_WORLD_W;
  const brdWorldW = PANEL_WORLD_H * brdLay.width / brdLay.height;
  const consoleMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(conWorldW, PANEL_WORLD_H),
    new THREE.MeshBasicMaterial({ map: conTex, transparent: true, toneMapped: false })
  );
  const boardMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(brdWorldW, PANEL_WORLD_H),
    new THREE.MeshBasicMaterial({ map: brdTex, transparent: true, toneMapped: false })
  );
  scene.add(consoleMesh, boardMesh);

  const fade = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0, depthTest: false, toneMapped: false })
  );
  fade.renderOrder = 99;

  function placeDiorama(Oy, eye) {
    const eyeY = (eye && eye.y) || (Oy + 0.15);
    const eyeX = (eye && eye.x) || 0;
    const eyeZ = (eye && eye.z) || 0;
    atom.position.set(0, Oy + 0.14, -1.00);
    trays.forEach((g, i) => g.position.set(traySpec[i].x, eyeY - 0.52, -0.78));
    const az = 34 * Math.PI / 180;
    const radius = 1.20;
    const panelY = eyeY - 0.15;
    consoleMesh.position.set(eyeX + radius * Math.sin(az), panelY, eyeZ - radius * Math.cos(az));
    consoleMesh.lookAt(eyeX, panelY, eyeZ);
    boardMesh.position.set(eyeX + radius * Math.sin(-az), panelY, eyeZ - radius * Math.cos(-az));
    boardMesh.lookAt(eyeX, panelY, eyeZ);
    atom.position.set(0, Oy + 0.10, -0.95);
  }

  function redraw(state, hoverId) {
    drawConsole(conCv, state, hoverId);
    drawBoard(brdCv, state);
    conTex.needsUpdate = true;
    brdTex.needsUpdate = true;
  }

  return { scene, atom, nucleus, clouds, trays, consoleMesh, boardMesh, conCv, brdCv, fade, placeDiorama, redraw, VIEWPOINTS, originHeight };
}
