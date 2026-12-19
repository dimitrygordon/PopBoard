// Stationary local-floor 3D glass-tank workbench diorama for PopBoard Sim 3 (Quest 3S).
// Vendored Three.js r170, Okabe-Ito colorblind-safe palette, <= 80 draw calls, <= 50k tris.

import { TANK_DEPTH, clamp } from "../buoyancy-physics.js";
import { OKABE_ITO_HEX, hexToInt } from "../../shared/vr-kit/index.js";

function makeCanvasTexture(THREE, width, height, drawFn) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  drawFn(ctx, width, height);
  const tex = new THREE.CanvasTexture(canvas);
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  if ("SRGBColorSpace" in THREE) tex.colorSpace = THREE.SRGBColorSpace;
  return { canvas, ctx, tex };
}

function buildArrow3D(THREE, colorHex, { doubleHead = false, shaftRadius = 0.008, headRadius = 0.022, headLength = 0.05 } = {}) {
  const group = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: colorHex, toneMapped: false });

  const shaftGeo = new THREE.CylinderGeometry(shaftRadius, shaftRadius, 1, 10);
  shaftGeo.translate(0, 0.5, 0);
  const shaft = new THREE.Mesh(shaftGeo, mat);
  group.add(shaft);

  const headGeo = new THREE.ConeGeometry(headRadius, headLength, 12);
  headGeo.translate(0, headLength * 0.5, 0);
  const head1 = new THREE.Mesh(headGeo, mat);
  group.add(head1);

  let head2 = null;
  if (doubleHead) {
    head2 = new THREE.Mesh(headGeo, mat);
    group.add(head2);
  }

  function setLength(len) {
    const L = Math.max(0.001, len);
    const shaftLen = Math.max(0.01, L - headLength);
    shaft.scale.set(1, shaftLen, 1);
    head1.position.y = shaftLen;
    if (head2) {
      head2.position.y = Math.max(0, shaftLen - headLength * 0.72);
    }
  }

  setLength(0.18);
  return { group, setLength, mat };
}

export function createBuoyancyVRScene({ THREE, O_y = 1.05 } = {}) {
  const root = new THREE.Group();
  root.name = "buoyancy-vr-diorama";

  // Subtle floor grid for spatial grounding (zero motion sickness)
  const floorGrid = new THREE.GridHelper(10, 20, 0x2b6cb0, 0x162236);
  floorGrid.position.y = 0.002;
  root.add(floorGrid);

  // Workbench tabletop centered at z = -0.95 m
  const benchY = O_y - 0.34;
  const benchMat = new THREE.MeshLambertMaterial({ color: 0x161e2e });
  const bench = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.06, 0.74), benchMat);
  bench.position.set(0.0, benchY - 0.03, -0.95);
  root.add(bench);

  const brassMat = new THREE.MeshLambertMaterial({ color: 0xe6b84c });
  const benchTrim = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.014, 0.76), brassMat);
  benchTrim.position.set(0.0, benchY + 0.002, -0.95);
  root.add(benchTrim);

  // Main Glass Aquarium Tank (left-center on bench)
  const tankW = 0.56;
  const tankH = 0.64;
  const tankD = 0.40;
  const fluidH = 0.54; // maps to TANK_DEPTH = 2.0 m
  const tankCenterX = -0.16;
  const tankCenterZ = -0.95;
  const tankBottomY = benchY + 0.012;
  const fluidSurfaceY = tankBottomY + fluidH;

  const tankGeo = new THREE.BoxGeometry(tankW, tankH, tankD);
  const tankGlassMat = new THREE.MeshBasicMaterial({
    color: 0xb8d8f0,
    transparent: true,
    opacity: 0.13,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const tankGlass = new THREE.Mesh(tankGeo, tankGlassMat);
  tankGlass.position.set(tankCenterX, tankBottomY + tankH * 0.5, tankCenterZ);
  root.add(tankGlass);

  const tankEdges = new THREE.LineSegments(
    new THREE.EdgesGeometry(tankGeo),
    new THREE.LineBasicMaterial({ color: 0x94a3b8 })
  );
  tankEdges.position.copy(tankGlass.position);
  root.add(tankEdges);

  // Fluid Volume inside tank
  const fluidMat = new THREE.MeshBasicMaterial({
    color: OKABE_ITO_HEX.skyBlue,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
  });
  const fluidMesh = new THREE.Mesh(new THREE.BoxGeometry(tankW - 0.016, fluidH, tankD - 0.016), fluidMat);
  fluidMesh.position.set(tankCenterX, tankBottomY + fluidH * 0.5, tankCenterZ);
  root.add(fluidMesh);

  const surfaceMat = new THREE.MeshBasicMaterial({
    color: OKABE_ITO_HEX.skyBlue,
    transparent: true,
    opacity: 0.65,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const surfacePlane = new THREE.Mesh(new THREE.PlaneGeometry(tankW - 0.016, tankD - 0.016), surfaceMat);
  surfacePlane.rotation.x = -Math.PI / 2;
  surfacePlane.position.set(tankCenterX, fluidSurfaceY, tankCenterZ);
  root.add(surfacePlane);

  // Overflow Spout + Pour Stream + Catch Beaker + Live Digital Scale (right of tank)
  const beakerX = tankCenterX + tankW * 0.5 + 0.24;
  const spout = new THREE.Mesh(
    new THREE.CylinderGeometry(0.014, 0.014, 0.22, 10),
    new THREE.MeshLambertMaterial({ color: 0x94a3b8 })
  );
  spout.rotation.z = -Math.PI * 0.42;
  spout.position.set(tankCenterX + tankW * 0.5 + 0.09, fluidSurfaceY - 0.02, tankCenterZ);
  root.add(spout);

  const streamMat = new THREE.MeshBasicMaterial({
    color: OKABE_ITO_HEX.skyBlue,
    transparent: true,
    opacity: 0.72,
    toneMapped: false,
  });
  const pourStream = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.32, 8), streamMat);
  pourStream.position.set(tankCenterX + tankW * 0.5 + 0.19, fluidSurfaceY - 0.22, tankCenterZ);
  root.add(pourStream);

  // Digital Weight Scale base
  const scaleH = 0.075;
  const scaleBase = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, scaleH, 0.24),
    new THREE.MeshLambertMaterial({ color: 0x1e293b })
  );
  scaleBase.position.set(beakerX, tankBottomY + scaleH * 0.5, tankCenterZ);
  root.add(scaleBase);

  // Live CanvasTexture LCD on front of Digital Weight Scale
  const scaleLcd = makeCanvasTexture(THREE, 512, 160, (ctx, w, h) => {
    ctx.fillStyle = "#08121E";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#E6B84C";
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, w - 8, h - 8);
    ctx.fillStyle = "#56B4E9";
    ctx.font = "700 58px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("W_disp: 43.1 N", w / 2, h / 2);
  });
  const scaleScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.21, 0.062),
    new THREE.MeshBasicMaterial({ map: scaleLcd.tex, toneMapped: false })
  );
  scaleScreen.position.set(beakerX, tankBottomY + scaleH * 0.5, tankCenterZ + 0.122);
  root.add(scaleScreen);

  // Glass Catch Beaker on top of Digital Scale
  const beakerH = 0.22;
  const beakerY = tankBottomY + scaleH;
  const beakerGlass = new THREE.Mesh(
    new THREE.CylinderGeometry(0.085, 0.085, beakerH, 18, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0xd7e8f8,
      transparent: true,
      opacity: 0.26,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  beakerGlass.position.set(beakerX, beakerY + beakerH * 0.5, tankCenterZ);
  root.add(beakerGlass);

  const beakerFluidGeo = new THREE.CylinderGeometry(0.08, 0.08, beakerH - 0.02, 16);
  beakerFluidGeo.translate(0, (beakerH - 0.02) * 0.5, 0);
  const beakerFluidMat = new THREE.MeshBasicMaterial({
    color: OKABE_ITO_HEX.skyBlue,
    transparent: true,
    opacity: 0.65,
    toneMapped: false,
  });
  const beakerFluid = new THREE.Mesh(beakerFluidGeo, beakerFluidMat);
  beakerFluid.position.set(beakerX, beakerY + 0.005, tankCenterZ);
  root.add(beakerFluid);

  // Overhead Brass Spring Scale Gantry
  const gantryY = tankBottomY + tankH + 0.14;
  const gantryBar = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.03, 0.06), brassMat);
  gantryBar.position.set(tankCenterX, gantryY, tankCenterZ);
  root.add(gantryBar);

  const springCable = new THREE.Mesh(
    new THREE.CylinderGeometry(0.005, 0.005, 1, 8),
    new THREE.MeshBasicMaterial({ color: 0xe6b84c, toneMapped: false })
  );
  root.add(springCable);

  // 3D Block Group with live engraved CanvasTexture placard
  const blockGroup = new THREE.Group();
  const blockTex = makeCanvasTexture(THREE, 256, 256, (ctx, w, h) => {
    ctx.fillStyle = "#C9965B";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#F3EAD6";
    ctx.lineWidth = 10;
    ctx.strokeRect(6, 6, w - 12, h - 12);
    ctx.fillStyle = "#0B1120";
    ctx.fillRect(22, 92, w - 44, 72);
    ctx.fillStyle = "#F3EAD6";
    ctx.font = "700 40px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("PINE 550", w / 2, h / 2);
  });
  const blockMat = new THREE.MeshLambertMaterial({ map: blockTex.tex });
  const blockMesh = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.16), blockMat);
  blockGroup.add(blockMesh);
  root.add(blockGroup);

  // 3D Cutaway Submersible Group
  const subGroup = new THREE.Group();
  const subHull = new THREE.Mesh(
    new THREE.CylinderGeometry(0.068, 0.068, 0.24, 18),
    new THREE.MeshLambertMaterial({ color: 0x334155, transparent: true, opacity: 0.72 })
  );
  subHull.rotation.z = Math.PI / 2;
  subGroup.add(subHull);

  const subTower = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.055, 0.045), brassMat);
  subTower.position.y = 0.085;
  subGroup.add(subTower);

  const ballastGeo = new THREE.BoxGeometry(0.14, 0.09, 0.08);
  ballastGeo.translate(0, 0.045, 0);
  const subBallastMat = new THREE.MeshBasicMaterial({ color: OKABE_ITO_HEX.skyBlue, toneMapped: false });
  const subBallast = new THREE.Mesh(ballastGeo, subBallastMat);
  subBallast.position.y = -0.045;
  subGroup.add(subBallast);
  subGroup.visible = false;
  root.add(subGroup);

  // Target Depth Ring (visible in Submersible mode)
  const targetRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.18, 0.006, 8, 32),
    new THREE.MeshBasicMaterial({ color: OKABE_ITO_HEX.skyBlue, toneMapped: false })
  );
  targetRing.rotation.x = Math.PI / 2;
  targetRing.position.set(tankCenterX, fluidSurfaceY - fluidH * 0.5, tankCenterZ);
  targetRing.visible = false;
  root.add(targetRing);

  // 3D Force Vectors (Okabe-Ito colorblind-safe)
  const vecFb = buildArrow3D(THREE, OKABE_ITO_HEX.skyBlue, { doubleHead: true });
  const vecFg = buildArrow3D(THREE, OKABE_ITO_HEX.vermillion, { doubleHead: false });
  vecFg.group.rotation.z = Math.PI; // point downward
  const vecSupport = buildArrow3D(THREE, 0xe6b84c, { doubleHead: false, shaftRadius: 0.006 });
  root.add(vecFb.group, vecFg.group, vecSupport.group);

  // 3D Inward Hydrostatic Pressure Arrows (Signal Amber)
  const pTopArrow = buildArrow3D(THREE, OKABE_ITO_HEX.orange, { shaftRadius: 0.006, headRadius: 0.017, headLength: 0.036 });
  pTopArrow.group.rotation.z = Math.PI;
  const pBotArrow = buildArrow3D(THREE, OKABE_ITO_HEX.orange, { shaftRadius: 0.006, headRadius: 0.017, headLength: 0.036 });
  const pLeftArrow = buildArrow3D(THREE, OKABE_ITO_HEX.orange, { shaftRadius: 0.005, headRadius: 0.015, headLength: 0.032 });
  pLeftArrow.group.rotation.z = -Math.PI / 2;
  const pRightArrow = buildArrow3D(THREE, OKABE_ITO_HEX.orange, { shaftRadius: 0.005, headRadius: 0.015, headLength: 0.032 });
  pRightArrow.group.rotation.z = Math.PI / 2;
  root.add(pTopArrow.group, pBotArrow.group, pLeftArrow.group, pRightArrow.group);

  let lastPlacard = "";
  let lastScaleText = "";

  function updateBlockPlacard(label, colorHex) {
    const key = label + "|" + colorHex;
    if (key === lastPlacard) return;
    lastPlacard = key;
    const { ctx, canvas, tex } = blockTex;
    ctx.fillStyle = colorHex || "#C9965B";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = "#F3EAD6";
    ctx.lineWidth = 10;
    ctx.strokeRect(6, 6, canvas.width - 12, canvas.height - 12);
    ctx.fillStyle = "#0B1120";
    ctx.fillRect(18, 90, canvas.width - 36, 76);
    ctx.fillStyle = "#F3EAD6";
    ctx.font = "700 38px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, canvas.width / 2, canvas.height / 2);
    tex.needsUpdate = true;
  }

  function updateScaleDisplay(wDisp) {
    const text = "W_disp: " + wDisp.toFixed(1) + " N";
    if (text === lastScaleText) return;
    lastScaleText = text;
    const { ctx, canvas, tex } = scaleLcd;
    ctx.fillStyle = "#08121E";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = "#E6B84C";
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, canvas.width - 8, canvas.height - 8);
    ctx.fillStyle = "#56B4E9";
    ctx.font = "700 58px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, canvas.width / 2, canvas.height / 2);
    tex.needsUpdate = true;
  }

  function syncFromState(vrState, evalData, fluid) {
    const fHex = hexToInt(fluid.colorHex);
    fluidMat.color.setHex(fHex);
    surfaceMat.color.setHex(fHex);
    streamMat.color.setHex(fHex);
    beakerFluidMat.color.setHex(fHex);
    subBallastMat.color.setHex(fHex);

    // Map physics y (bottom in meters, 0 at surface, -TANK_DEPTH at floor) to 3D scene Y
    const metersToWorld = fluidH / TANK_DEPTH;
    const isSub = vrState.mode === "submersible";
    const objVisualH = isSub ? 0.14 : 0.16;
    const objBotWorldY = fluidSurfaceY + evalData.y * metersToWorld;
    const objCenterY = objBotWorldY + objVisualH * 0.5;

    blockGroup.visible = !isSub;
    subGroup.visible = isSub;
    targetRing.visible = isSub;

    if (isSub) {
      subGroup.position.set(tankCenterX, objCenterY, tankCenterZ);
      subBallast.scale.y = clamp(vrState.ballastFraction, 0.04, 1);
    } else {
      blockGroup.position.set(tankCenterX, objCenterY, tankCenterZ);
      updateBlockPlacard(vrState.materialPlacard, vrState.materialColor);
    }

    // Spring scale cable
    const showCable = !isSub && vrState.heldOnScale;
    springCable.visible = showCable;
    if (showCable) {
      const topOfBlock = objCenterY + objVisualH * 0.5;
      const cableLen = Math.max(0.02, gantryY - topOfBlock);
      springCable.scale.set(1, cableLen, 1);
      springCable.position.set(tankCenterX, topOfBlock + cableLen * 0.5, tankCenterZ);
    }

    // Catch beaker fluid level & stream
    const beakerFrac = clamp(evalData.VDispL / 14.0, 0.02, 0.95);
    beakerFluid.scale.y = beakerFrac;
    pourStream.visible = evalData.VDispL > 0.08;
    updateScaleDisplay(evalData.WDisp);

    // Force vectors
    const refF = Math.max(10, evalData.Fg, evalData.Fb);
    const fLen = (val) => clamp((val / refF) * 0.24, 0.06, 0.26);

    vecFb.group.visible = evalData.Fb > 0.05;
    vecFb.group.position.set(tankCenterX - 0.14, objCenterY, tankCenterZ);
    vecFb.setLength(fLen(evalData.Fb));

    vecFg.group.visible = evalData.Fg > 0.05;
    vecFg.group.position.set(tankCenterX + 0.14, objCenterY, tankCenterZ);
    vecFg.setLength(fLen(evalData.Fg));

    const supVal = vrState.heldOnScale ? evalData.WApp : evalData.NFloor;
    vecSupport.group.visible = supVal > 0.05;
    vecSupport.group.position.set(tankCenterX + 0.14, objCenterY, tankCenterZ);
    vecSupport.setLength(fLen(supVal));

    // Inward pressure arrows
    const showP = vrState.showPressure && evalData.fSub > 0.05;
    pTopArrow.group.visible = showP && evalData.hTop > 0.01;
    pBotArrow.group.visible = showP;
    pLeftArrow.group.visible = showP;
    pRightArrow.group.visible = showP;

    if (showP) {
      const maxG = Math.max(100, fluid.rho * evalData.Fg / Math.max(0.1, vrState.mass) * TANK_DEPTH);
      const pLen = (h) => 0.06 + clamp((fluid.rho * 9.81 * h) / Math.max(1000, maxG), 0, 1) * 0.10;
      const lBot = pLen(evalData.hBot);
      const lTop = pLen(evalData.hTop);
      const lMid = pLen((evalData.hTop + evalData.hBot) * 0.5);
      pBotArrow.setLength(lBot);
      pBotArrow.group.position.set(tankCenterX, objBotWorldY - lBot - 0.01, tankCenterZ);

      pTopArrow.setLength(lTop);
      pTopArrow.group.position.set(tankCenterX, objBotWorldY + objVisualH + lTop + 0.01, tankCenterZ);

      pLeftArrow.setLength(lMid);
      pLeftArrow.group.position.set(tankCenterX - 0.11 - lMid, objCenterY, tankCenterZ);

      pRightArrow.setLength(lMid);
      pRightArrow.group.position.set(tankCenterX + 0.11 + lMid, objCenterY, tankCenterZ);
    }
  }

  return {
    root,
    syncFromState,
    tankCenter: { x: tankCenterX, y: O_y, z: tankCenterZ },
  };
}
