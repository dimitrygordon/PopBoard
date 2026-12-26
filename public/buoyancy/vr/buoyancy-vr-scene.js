// Stationary local-floor 3D glass-tank workbench diorama for PopBoard Sim 3 (Quest 3S).
// Vendored Three.js r170, Okabe-Ito colorblind-safe palette, <= 80 draw calls, <= 50k tris.

import { TANK_DEPTH, clamp, mapVisualBottomY, pressureArrowNorm } from "../buoyancy-physics.js";
import { OKABE_ITO_HEX, hexToInt } from "../../shared/vr-kit/index.js";
import { GLTFLoader } from "../../vendor/three/GLTFLoader.js";
import { MeshoptDecoder } from "../../vendor/three/meshopt_decoder.mjs";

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

function makeForceBadge(THREE, initialText, borderHex, textHex) {
  let currentText = "";
  const { canvas, ctx, tex } = makeCanvasTexture(THREE, 256, 112, () => {});
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, toneMapped: false, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(0.16, 0.07, 1);
  sprite.renderOrder = 40;

  function setText(txt) {
    if (txt === currentText) return;
    currentText = txt;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "rgba(6, 10, 20, 0.92)";
    ctx.fillRect(6, 6, canvas.width - 12, canvas.height - 12);
    ctx.strokeStyle = borderHex;
    ctx.lineWidth = 8;
    ctx.strokeRect(6, 6, canvas.width - 12, canvas.height - 12);
    ctx.fillStyle = textHex;
    ctx.font = "700 62px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(txt, canvas.width / 2, canvas.height / 2 + 2);
    tex.needsUpdate = true;
  }

  setText(initialText);
  return { sprite, setText };
}

function buildArrow3D(
  THREE,
  colorHex,
  { doubleHead = false, dashed = false, shaftRadius = 0.008, headRadius = 0.022, headLength = 0.05 } = {}
) {
  const group = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: colorHex, toneMapped: false });

  const headGeo = new THREE.ConeGeometry(headRadius, headLength, 12);
  headGeo.translate(0, headLength * 0.5, 0);
  const head1 = new THREE.Mesh(headGeo, mat);
  group.add(head1);

  let head2 = null;
  if (doubleHead) {
    head2 = new THREE.Mesh(headGeo, mat);
    group.add(head2);
  }

  let shaft = null;
  const dashSegments = [];
  if (dashed) {
    const segGeo = new THREE.CylinderGeometry(shaftRadius, shaftRadius, 1, 8);
    segGeo.translate(0, 0.5, 0);
    for (let i = 0; i < 4; i++) {
      const seg = new THREE.Mesh(segGeo, mat);
      group.add(seg);
      dashSegments.push(seg);
    }
  } else {
    const shaftGeo = new THREE.CylinderGeometry(shaftRadius, shaftRadius, 1, 10);
    shaftGeo.translate(0, 0.5, 0);
    shaft = new THREE.Mesh(shaftGeo, mat);
    group.add(shaft);
  }

  function setLength(len) {
    const L = Math.max(0.001, len);
    const shaftLen = Math.max(0.01, L - headLength);
    if (dashed) {
      const step = shaftLen / dashSegments.length;
      const segLen = step * 0.58;
      for (let i = 0; i < dashSegments.length; i++) {
        dashSegments[i].position.y = i * step;
        dashSegments[i].scale.set(1, Math.max(0.005, segLen), 1);
      }
    } else if (shaft) {
      shaft.scale.set(1, shaftLen, 1);
    }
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

  const floorGrid = new THREE.GridHelper(10, 20, 0x2b6cb0, 0x162236);
  floorGrid.position.y = 0.002;
  root.add(floorGrid);

  const benchY = O_y - 0.34;
  const benchMat = new THREE.MeshLambertMaterial({ color: 0x161e2e });
  const bench = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.06, 0.74), benchMat);
  bench.position.set(0.0, benchY - 0.03, -0.95);
  root.add(bench);

  const brassMat = new THREE.MeshLambertMaterial({ color: 0xe6b84c });
  const benchTrim = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.014, 0.76), brassMat);
  benchTrim.position.set(0.0, benchY + 0.002, -0.95);
  root.add(benchTrim);

  // Main Glass Aquarium Tank
  const tankW = 0.56;
  const tankH = 0.64;
  const tankD = 0.40;
  const fluidH = 0.54;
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

  // Overflow Spout + Pour Stream + Catch Beaker + Live Digital Scale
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

  const scaleH = 0.075;
  const scaleBase = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, scaleH, 0.24),
    new THREE.MeshLambertMaterial({ color: 0x1e293b })
  );
  scaleBase.position.set(beakerX, tankBottomY + scaleH * 0.5, tankCenterZ);
  root.add(scaleBase);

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

  // 3D Block Group with high-legibility >= 58 px engraved placard
  const blockGroup = new THREE.Group();
  const blockTex = makeCanvasTexture(THREE, 256, 256, () => {});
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

  // Always-visible hint while console is hidden via B/Y (2SOC P2 #7)
  const hiddenHintCanvas = document.createElement("canvas");
  hiddenHintCanvas.width = 768;
  hiddenHintCanvas.height = 144;
  const hhCtx = hiddenHintCanvas.getContext("2d");
  hhCtx.fillStyle = "rgba(19, 27, 38, 0.94)";
  hhCtx.strokeStyle = "#E6A82E";
  hhCtx.lineWidth = 6;
  hhCtx.beginPath();
  hhCtx.roundRect(6, 6, 756, 132, 24);
  hhCtx.fill();
  hhCtx.stroke();
  hhCtx.fillStyle = "#F4EFE6";
  hhCtx.font = "700 60px system-ui, -apple-system, sans-serif";
  hhCtx.textAlign = "center";
  hhCtx.textBaseline = "middle";
  hhCtx.fillText("Press B/Y to show console", 384, 72);
  const hhTex = new THREE.CanvasTexture(hiddenHintCanvas);
  hhTex.colorSpace = THREE.SRGBColorSpace;
  const consoleHiddenHint = new THREE.Mesh(
    new THREE.PlaneGeometry(0.56, 0.105),
    new THREE.MeshBasicMaterial({ map: hhTex, transparent: true, side: THREE.DoubleSide })
  );
  consoleHiddenHint.position.set(1.02, O_y + 0.14, -0.88);
  consoleHiddenHint.rotation.y = -0.46;
  consoleHiddenHint.visible = false;
  root.add(consoleHiddenHint);

  // Load 2ANG PBR Meshopt GLBs (hydrostatics_rig.glb & research_submersible.glb)
  if (typeof window !== "undefined" && typeof GLTFLoader === "function") {
    const loader = new GLTFLoader();
    const ready = MeshoptDecoder && MeshoptDecoder.ready ? MeshoptDecoder.ready : Promise.resolve();
    ready.then(() => {
      if (MeshoptDecoder) loader.setMeshoptDecoder(MeshoptDecoder);
      loader.load(
        "/buoyancy/models/hydrostatics_rig.glb",
        (gltf) => {
          const rigModel = gltf.scene;
          rigModel.position.set(0, benchY, -0.95);
          root.add(rigModel);
          bench.visible = false;
          benchTrim.visible = false;
          tankEdges.visible = false;
          spout.visible = false;
          scaleBase.visible = false;
          gantryBar.visible = false;
        },
        undefined,
        (err) => { console.error("hydrostatics_rig.glb load error:", err); }
      );
      loader.load(
        "/buoyancy/models/research_submersible.glb",
        (gltf) => {
          const subModel = gltf.scene;
          subModel.position.set(0, 0, 0);
          subGroup.add(subModel);
          subHull.visible = false;
          subTower.visible = false;
          subBallast.visible = false;
        },
        undefined,
        () => {}
      );
    }).catch((err) => { console.error("GLB loader err:", err); });
  }

  // Target Depth Ring (visible in Submersible mode)
  const targetRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.18, 0.006, 8, 32),
    new THREE.MeshBasicMaterial({ color: OKABE_ITO_HEX.skyBlue, toneMapped: false })
  );
  targetRing.rotation.x = Math.PI / 2;
  targetRing.position.set(tankCenterX, fluidSurfaceY - fluidH * 0.5, tankCenterZ);
  targetRing.visible = false;
  root.add(targetRing);

  // 3D Force Vectors (Okabe-Ito colorblind-safe: F_b double-head cyan, F_g solid vermilion, T/F_N dashed brass)
  const vecFb = buildArrow3D(THREE, OKABE_ITO_HEX.skyBlue, { doubleHead: true });
  const vecFg = buildArrow3D(THREE, OKABE_ITO_HEX.vermillion, { doubleHead: false });
  vecFg.group.rotation.z = Math.PI;
  const vecSupport = buildArrow3D(THREE, 0xe6b84c, { doubleHead: false, dashed: true, shaftRadius: 0.006 });
  root.add(vecFb.group, vecFg.group, vecSupport.group);

  // World-space Sprite Badges for 3D Force Vectors (color + text redundancy)
  const badgeFb = makeForceBadge(THREE, "F_b", "#56B4E9", "#56B4E9");
  const badgeFg = makeForceBadge(THREE, "F_g", "#E6A82E", "#F4EFE6");
  const badgeSup = makeForceBadge(THREE, "T", "#E6B84C", "#E6B84C");
  root.add(badgeFb.sprite, badgeFg.sprite, badgeSup.sprite);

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
    ctx.fillRect(10, 62, canvas.width - 20, 132);
    const parts = String(label || "").split(" ");
    ctx.fillStyle = "#F3EAD6";
    ctx.font = "700 58px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    if (parts.length >= 2) {
      ctx.fillText(parts[0], canvas.width / 2, 102);
      ctx.fillStyle = "#E6B84C";
      ctx.fillText(parts.slice(1).join(" "), canvas.width / 2, 162);
    } else {
      ctx.fillText(label, canvas.width / 2, canvas.height / 2);
    }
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

    const isSub = vrState.mode === "submersible";
    const objVisualH = isSub ? 0.14 : 0.16;
    const objBotWorldY = mapVisualBottomY({
      y: evalData.y,
      H: vrState.bodyH || 0.20,
      tankDepth: TANK_DEPTH,
      surfaceY: fluidSurfaceY,
      floorY: tankBottomY,
      visualH: objVisualH,
      yDown: false,
    });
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

    const showCable = !isSub && vrState.heldOnScale;
    springCable.visible = showCable;
    if (showCable) {
      const topOfBlock = objCenterY + objVisualH * 0.5;
      const cableLen = Math.max(0.02, gantryY - topOfBlock);
      springCable.scale.set(1, cableLen, 1);
      springCable.position.set(tankCenterX, topOfBlock + cableLen * 0.5, tankCenterZ);
    }

    const beakerFrac = clamp(evalData.VDispL / 14.0, 0.02, 0.95);
    beakerFluid.scale.y = beakerFrac;
    pourStream.visible = evalData.VDispL > 0.08;
    updateScaleDisplay(evalData.WDisp);

    // 3D Force Vectors + World-Space Text Badges
    const refF = Math.max(10, evalData.Fg, evalData.Fb);
    const fLen = (val) => clamp((val / refF) * 0.24, 0.06, 0.26);

    const fbVisible = evalData.Fb > 0.05;
    const fbL = fLen(evalData.Fb);
    vecFb.group.visible = fbVisible;
    vecFb.group.position.set(tankCenterX - 0.14, objCenterY, tankCenterZ);
    vecFb.setLength(fbL);
    badgeFb.sprite.visible = fbVisible;
    badgeFb.sprite.position.set(tankCenterX - 0.22, objCenterY + fbL + 0.04, tankCenterZ + 0.04);

    const fgVisible = evalData.Fg > 0.05;
    const fgL = fLen(evalData.Fg);
    vecFg.group.visible = fgVisible;
    vecFg.group.position.set(tankCenterX + 0.14, objCenterY, tankCenterZ);
    vecFg.setLength(fgL);
    badgeFg.sprite.visible = fgVisible;
    // Round 3: when the block rests on the floor, keep the F_g arrow tip and badge above the bench top
    const fgMinTipY = benchY + 0.06;
    let fgLenVis = fgL;
    if (objCenterY - fgL < fgMinTipY) {
      fgLenVis = Math.max(0.05, objCenterY - fgMinTipY);
      vecFg.setLength(fgLenVis);
    }
    const fgBadgeBelowY = objCenterY - fgLenVis - 0.03;
    if (fgBadgeBelowY - 0.035 < benchY + 0.012) {
      badgeFg.sprite.position.set(tankCenterX + 0.26, objCenterY + 0.035, tankCenterZ + 0.04);
    } else {
      badgeFg.sprite.position.set(tankCenterX + 0.22, fgBadgeBelowY, tankCenterZ + 0.04);
    }

    const supVal = vrState.heldOnScale ? evalData.WApp : evalData.NFloor;
    const supVisible = supVal > 0.05;
    const supL = fLen(supVal);
    vecSupport.group.visible = supVisible;
    vecSupport.group.position.set(tankCenterX + 0.14, objCenterY, tankCenterZ);
    vecSupport.setLength(supL);
    badgeSup.sprite.visible = supVisible;
    badgeSup.setText(vrState.heldOnScale ? "T" : "F_N");
    badgeSup.sprite.position.set(tankCenterX + 0.22, objCenterY + supL + 0.04, tankCenterZ + 0.04);

    // 3D Inward Hydrostatic Pressure Arrows (exact normalized depth, active-g invariant!)
    const showP = vrState.showPressure && evalData.fSub > 0.05;
    pTopArrow.group.visible = showP && evalData.hTop > 0.01;
    pBotArrow.group.visible = showP;
    pLeftArrow.group.visible = showP;
    pRightArrow.group.visible = showP;

    if (showP) {
      const pLen = (h) => 0.045 + pressureArrowNorm(h, TANK_DEPTH) * 0.115;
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
    consoleHiddenHint,
    syncFromState,
    tankCenter: { x: tankCenterX, y: O_y, z: tankCenterZ },
  };
}
