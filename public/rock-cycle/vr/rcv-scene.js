// Forge pedestal, specimen chamber, crystal cutaway, lithification column, boards, shelf.

import { describeState } from "../rc-model.js";
import { nucleationSeeds, N_RENDER_MAX } from "../rc-crystals.js";
import { OKABE } from "../rc-rocks.js";
import { CRYSTAL_CAP, SEDIMENT_CAP, SHELF_LABEL_MAX_M, SHELF_LABEL_H_M } from "./rcv-layout.js";
import {
  paintConsole, paintPTBoard, paintWebBoard, paintIndianaCard, makeCanvas, configureTexture,
  CONSOLE_W, CONSOLE_H, BOARD_W, BOARD_H, WEB_W, WEB_H,
} from "./rcv-panel.js";
import { clampInstances } from "./rcv-core.js";

function canvasTexture(THREE, canvas) {
  const tex = new THREE.CanvasTexture(canvas);
  return configureTexture(THREE, tex);
}

export function buildRockCycleScene(THREE) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b1220);
  scene.add(new THREE.AmbientLight(0xffffff, 0.9));
  const key = new THREE.DirectionalLight(0xfff3dc, 1.25);
  key.position.set(0.6, 2.2, 1.1);
  scene.add(key);
  const coolFill = new THREE.DirectionalLight(0x8ab4e8, 0.85);
  coolFill.position.set(-1.4, 1.6, 0.8);
  scene.add(coolFill);
  const spotTarget = new THREE.Object3D();
  spotTarget.position.set(-0.2, 1.15, -0.55);
  scene.add(spotTarget);
  const specimenSpot = new THREE.SpotLight(0xfff3dc, 2.4, 6, 0.55, 0.45, 1);
  specimenSpot.position.set(0.15, 2.35, 0.35);
  specimenSpot.target = spotTarget;
  scene.add(specimenSpot);

  const root = new THREE.Group();
  scene.add(root);

  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(1.4, 32),
    new THREE.MeshBasicMaterial({ color: 0x111827 })
  );
  floor.rotation.x = -Math.PI / 2;
  root.add(floor);

  const pedestal = new THREE.Mesh(
    new THREE.CylinderGeometry(0.42, 0.48, 0.12, 24),
    new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.7 })
  );
  root.add(pedestal);

  const chamber = new THREE.Mesh(
    new THREE.CylinderGeometry(0.15, 0.15, 0.30, 24, 1, true),
    new THREE.MeshBasicMaterial({ color: 0x9ec9e6, transparent: true, opacity: 0.22, side: THREE.DoubleSide })
  );
  root.add(chamber);

  const specimen = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.07, 0),
    new THREE.MeshStandardMaterial({ color: 0xe6b84c, flatShading: true })
  );
  specimen.name = "specimen";
  root.add(specimen);

  const crystalCube = new THREE.Mesh(
    new THREE.BoxGeometry(0.25, 0.25, 0.25),
    new THREE.MeshBasicMaterial({ color: 0x1f2937, transparent: true, opacity: 0.35 })
  );
  root.add(crystalCube);
  const crystalMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.012, 0.012, 0.012),
    new THREE.MeshStandardMaterial({ color: 0xf4efe6 }),
    CRYSTAL_CAP
  );
  crystalMesh.count = 0;
  root.add(crystalMesh);

  const litho = new THREE.Mesh(
    new THREE.CylinderGeometry(0.07, 0.07, 0.28, 16),
    new THREE.MeshBasicMaterial({ color: 0x334155, transparent: true, opacity: 0.35 })
  );
  root.add(litho);
  const sedMesh = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.008, 6, 4),
    new THREE.MeshStandardMaterial({ color: 0xe6b84c }),
    SEDIMENT_CAP
  );
  sedMesh.count = 0;
  root.add(sedMesh);
  const cement = new THREE.Mesh(
    new THREE.CylinderGeometry(0.065, 0.065, 0.26, 16),
    new THREE.MeshBasicMaterial({ color: 0x56b4e9, transparent: true, opacity: 0.0 })
  );
  root.add(cement);

  const consoleCanvas = makeCanvas(CONSOLE_W, CONSOLE_H);
  const ptCanvas = makeCanvas(BOARD_W, BOARD_H);
  const webCanvas = makeCanvas(WEB_W, WEB_H);
  const consoleTex = canvasTexture(THREE, consoleCanvas);
  const ptTex = canvasTexture(THREE, ptCanvas);
  const webTex = canvasTexture(THREE, webCanvas);

  const consoleMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.72, 0.72 * CONSOLE_H / CONSOLE_W),
    new THREE.MeshBasicMaterial({ map: consoleTex, transparent: true })
  );
  consoleMesh.name = "console";
  root.add(consoleMesh);

  const ptMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1.5, 1.0),
    new THREE.MeshBasicMaterial({ map: ptTex })
  );
  ptMesh.name = "ptBoard";
  root.add(ptMesh);

  const webMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.9, 0.68),
    new THREE.MeshBasicMaterial({ map: webTex })
  );
  webMesh.name = "webBoard";
  root.add(webMesh);

  const indianaCanvas = makeCanvas(1024, 640);
  const indianaTex = canvasTexture(THREE, indianaCanvas);
  const indianaMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.92, 0.575),
    new THREE.MeshBasicMaterial({ map: indianaTex })
  );
  indianaMesh.name = "indianaCard";
  indianaMesh.visible = false;
  root.add(indianaMesh);

  const shelf = [];
  const labels = [];
  for (let i = 0; i < 3; i++) {
    const slot = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.03, 0.14),
      new THREE.MeshStandardMaterial({ color: 0x374151 })
    );
    slot.userData.slot = i;
    slot.name = "shelf" + i;
    root.add(slot);
    shelf.push(slot);
    const lc = makeCanvas(512, 128);
    const ltex = canvasTexture(THREE, lc);
    const label = new THREE.Mesh(
      new THREE.PlaneGeometry(SHELF_LABEL_MAX_M, SHELF_LABEL_H_M),
      new THREE.MeshBasicMaterial({ map: ltex, transparent: true })
    );
    root.add(label);
    const rockMesh = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.035, 0),
      new THREE.MeshStandardMaterial({ color: 0xe6b84c, flatShading: true })
    );
    rockMesh.visible = false;
    root.add(rockMesh);
    labels.push({ mesh: label, canvas: lc, tex: ltex, rock: rockMesh });
  }

  const dummy = new THREE.Object3D();
  const fade = new THREE.Mesh(
    new THREE.PlaneGeometry(0.4, 0.4),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0 })
  );

  // 2ANG sculpted Meshopt GLB groups (petrology_lab_suite.glb + rock_specimens.glb)
  const suiteGroup = new THREE.Group();
  suiteGroup.name = "RC_Petrology_Lab_Suite";
  root.add(suiteGroup);

  const specimenModels = { Magma: null, Igneous: null, Sedimentary: null, Metamorphic: null };
  const specimenAnchor = new THREE.Group();
  specimenAnchor.name = "RC_Specimen_Archetypes";
  specimen.add(specimenAnchor);

  const assetsLoaded = { suite: false, specimens: false };

  function buildCenteredGroup(nodes) {
    const g = new THREE.Group();
    const box3 = new THREE.Box3();
    for (const n of nodes) {
      n.updateWorldMatrix(true, false);
      const clone = n.clone();
      clone.position.copy(n.position);
      clone.quaternion.copy(n.quaternion);
      clone.scale.copy(n.scale);
      g.add(clone);
      box3.expandByObject(clone);
    }
    const center = new THREE.Vector3();
    box3.getCenter(center);
    for (const ch of g.children) ch.position.sub(center);
    return g;
  }

  if (typeof window !== "undefined") {
    Promise.all([
      import("../../vendor/three/GLTFLoader.js"),
      import("../../vendor/three/meshopt_decoder.mjs"),
    ]).then(([{ GLTFLoader }, { MeshoptDecoder }]) => {
      const loader = new GLTFLoader();
      loader.setMeshoptDecoder(MeshoptDecoder);

      const suiteUrl = new URL("../models/petrology_lab_suite.glb", import.meta.url).href;
      loader.load(
        suiteUrl,
        (gltf) => {
          suiteGroup.add(gltf.scene);
          pedestal.visible = false;
          chamber.visible = false;
          crystalCube.visible = false;
          litho.visible = false;
          assetsLoaded.suite = true;
        },
        undefined,
        () => {}
      );

      const specUrl = new URL("../models/rock_specimens.glb", import.meta.url).href;
      loader.load(
        specUrl,
        (gltf) => {
          const buckets = { Igneous: [], Sedimentary: [], Metamorphic: [], Magma: [] };
          gltf.scene.traverse((obj) => {
            if (!obj.isMesh) return;
            const n = obj.name || "";
            if (n.startsWith("Igneous_Body") || n.startsWith("Quartz_Prism")) buckets.Igneous.push(obj);
            else if (n.startsWith("Sed_Layer")) buckets.Sedimentary.push(obj);
            else if (n.startsWith("Meta_Body") || n.startsWith("Meta_Foliation")) buckets.Metamorphic.push(obj);
            else if (n.startsWith("Magma_Core") || n.startsWith("Magma_Plate")) buckets.Magma.push(obj);
          });
          for (const key of Object.keys(buckets)) {
            if (buckets[key].length > 0) {
              const g = buildCenteredGroup(buckets[key]);
              g.visible = key === "Igneous";
              specimenAnchor.add(g);
              specimenModels[key] = g;
            }
          }
          specimen.material.visible = false;
          assetsLoaded.specimens = true;
        },
        undefined,
        () => {}
      );
    }).catch(() => {});
  }

  function place(height) {
    const y = height;
    pedestal.position.set(0, y, -0.55);
    suiteGroup.position.set(0, y, -0.55);
    spotTarget.position.set(-0.2, y + 0.22, -0.55);
    chamber.position.set(0, y + 0.22, -0.55);
    specimen.position.set(0, y + 0.22, -0.55);
    crystalCube.position.set(-0.42, y + 0.2, -0.55);
    crystalMesh.position.copy(crystalCube.position);
    litho.position.set(0.42, y + 0.22, -0.55);
    sedMesh.position.copy(litho.position);
    cement.position.copy(litho.position);
    consoleMesh.position.set(-0.96, y + 0.55, -0.15);
    consoleMesh.rotation.y = 0.45;
    ptMesh.position.set(-0.12, y + 0.85, -1.56);
    webMesh.position.set(1.36, y + 0.96, -1.45);
    indianaMesh.position.set(1.36, y + 0.22, -1.42);
    for (let i = 0; i < 3; i++) {
      const x = -0.24 + i * 0.48;
      shelf[i].position.set(x, y + 0.08, -0.18);
      labels[i].mesh.position.set(x, y + 0.08, -0.04);
      labels[i].rock.position.set(x, y + 0.13, -0.18);
    }
  }

  function paintShelf(state) {
    labels.forEach((lb, i) => {
      const ctx = lb.canvas.getContext("2d");
      ctx.fillStyle = "rgba(19,27,38,0.94)";
      ctx.fillRect(0, 0, 512, 128);
      ctx.fillStyle = "#F4EFE6";
      ctx.font = "bold 56px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const slot = state.shelf[i];
      const text = slot ? slot.rockName : ("Shelf " + (i + 1));
      ctx.fillText(text, 256, 64);
      ctx.textAlign = "left";
      ctx.textBaseline = "alphabetic";
      lb.tex.needsUpdate = true;
      lb.rock.visible = !!slot;
      if (slot) lb.rock.material.color.set(slot.rockId === "obsidian" ? 0x1f2937 : 0xe6b84c);
    });
  }

  function updateMeshes(state, calm, elapsed) {
    const d = describeState(state);
    specimen.material.color.set(d.node === "Magma" ? OKABE.magma : d.family === "metamorphic" ? OKABE.metamorphic : d.family === "sedimentary" ? OKABE.sedimentary : OKABE.igneous);
    const quench = d.cooling === "quench" || d.crystalSizeMm === 0;
    const nCry = quench ? 0 : clampInstances("crystal", d.nRender);
    const seeds = nucleationSeeds(nCry, 17);
    crystalMesh.count = seeds.length;
    const grow = calm ? 1 : Math.min(1, 0.4 + elapsed * 0.2);
    const grain = Math.max(0.004, Math.min(0.03, (d.crystalSizeMm || 0) * 0.006));
    seeds.forEach((g, i) => {
      dummy.position.set((g.x - 0.5) * 0.2, (g.y - 0.5) * 0.2, (g.z - 0.5) * 0.2);
      dummy.scale.setScalar((grain / 0.012) * (0.4 + g.growth) * grow);
      dummy.updateMatrix();
      crystalMesh.setMatrixAt(i, dummy.matrix);
    });
    crystalMesh.instanceMatrix.needsUpdate = true;

    const nSed = clampInstances("sediment", state.sedimentId === "mud" ? 280 : 160);
    sedMesh.count = nSed;
    for (let i = 0; i < nSed; i++) {
      dummy.position.set(((i * 17) % 10) / 10 * 0.1 - 0.05, ((i * 13) % 20) / 20 * 0.22 - 0.11, ((i * 7) % 10) / 10 * 0.1 - 0.05);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      sedMesh.setMatrixAt(i, dummy.matrix);
    }
    sedMesh.instanceMatrix.needsUpdate = true;
    if (assetsLoaded.specimens) {
      const targetKey = state.node === "Magma" ? "Magma" : state.node === "Metamorphic" ? "Metamorphic" : (state.node === "Sedimentary" || state.node === "Sediment") ? "Sedimentary" : "Igneous";
      for (const k of Object.keys(specimenModels)) {
        if (specimenModels[k]) specimenModels[k].visible = k === targetKey;
      }
    }
    const lithified = state.node === "Sedimentary" || state.node === "Metamorphic";
    cement.material.opacity = lithified ? 0.45 : 0.0;
    indianaMesh.visible = state.rockId === "limestone" || state.rockId === "marble" || state.sedimentId === "lime";
  }

  place(0.95);

  return {
    scene, root, fade, specimen, chamber, consoleMesh, ptMesh, webMesh, indianaMesh, shelf, labels,
    consoleCanvas, ptCanvas, webCanvas, consoleTex, ptTex, webTex,
    place, paintShelf, updateMeshes, getAssetsLoaded: () => ({ ...assetsLoaded }),
    paintConsole: (state, page, hover, lab) => {
      paintConsole(consoleCanvas.getContext("2d"), state, page, hover, lab);
      consoleTex.needsUpdate = true;
    },
    paintPT: (state) => {
      paintPTBoard(ptCanvas.getContext("2d"), state);
      ptTex.needsUpdate = true;
    },
    paintWeb: (state) => {
      paintWebBoard(webCanvas.getContext("2d"), state);
      webTex.needsUpdate = true;
    },
    paintIndiana: () => {
      paintIndianaCard(indianaCanvas.getContext("2d"));
      indianaTex.needsUpdate = true;
    },
  };
}
