// Desktop 3D specimen chamber, crystal microscope inset, and lithification column.
// Uses vendored Three.js r170. No CDN.

import * as THREE from "../vendor/three/three.module.min.js";
import { OrbitControls } from "../vendor/three/OrbitControls.js";
import { describeState } from "./rc-model.js";
import { OKABE, MINERAL_SHAPES, SEDIMENTS } from "./rc-rocks.js";
import { nucleationSeeds, growthProgress, N_RENDER_MAX, microscopeGrainCount } from "./rc-crystals.js";

function hex(c) {
  return new THREE.Color(c);
}

function mineralColor(rockId, family) {
  if (family === "magma") return OKABE.magma;
  if (rockId === "obsidian" || rockId === "basaltic-glass") return "#1F2937";
  if (rockId === "basalt" || rockId === "gabbro" || rockId === "scoria") return "#3F4A57";
  if (rockId === "limestone" || rockId === "marble") return "#E8E0D0";
  if (rockId === "shale" || rockId === "slate") return "#6B7280";
  if (family === "metamorphic") return OKABE.metamorphic;
  if (family === "sedimentary") return OKABE.sedimentary;
  return OKABE.igneous;
}

export function createDesktopScene(canvas, microCanvas, lithoCanvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.shadowMap.enabled = false;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.05, 20);
  camera.position.set(0.55, 0.42, 1.15);
  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false;
  controls.minDistance = 0.7;
  controls.maxDistance = 2.2;
  controls.target.set(0, 0.05, 0);

  scene.add(new THREE.AmbientLight(0xffffff, 0.85));
  const key = new THREE.DirectionalLight(0xffffff, 0.7);
  key.position.set(1.2, 1.6, 1.1);
  scene.add(key);

  const chamber = new THREE.Mesh(
    new THREE.CylinderGeometry(0.34, 0.34, 0.62, 28, 1, true),
    new THREE.MeshPhysicalMaterial({ color: 0x9ec9e6, transparent: true, opacity: 0.18, roughness: 0.1, metalness: 0, side: THREE.DoubleSide })
  );
  scene.add(chamber);

  const specimen = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.18, 1),
    new THREE.MeshStandardMaterial({ color: hex(OKABE.igneous), roughness: 0.55, metalness: 0.05, flatShading: true })
  );
  scene.add(specimen);

  const glow = new THREE.PointLight(0xe69f00, 0.0, 1.4);
  glow.position.set(0, 0.05, 0);
  scene.add(glow);

  const grainGeo = new THREE.BoxGeometry(1, 1, 1);
  const grainMat = new THREE.MeshStandardMaterial({ color: 0xf4efe6, roughness: 0.6 });
  const grains = new THREE.InstancedMesh(grainGeo, grainMat, N_RENDER_MAX);
  grains.count = 0;
  scene.add(grains);

  const dummy = new THREE.Object3D();
  let lastKey = "";
  let calm = false;
  let t0 = performance.now();

  function resize() {
    const w = canvas.clientWidth || 320;
    const h = canvas.clientHeight || 220;
    renderer.setSize(w, h, false);
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
  }

  function setCalm(v) { calm = !!v; }

  function update(state) {
    const d = describeState(state);
    const keyNow = [d.rockId, d.node, d.cooling, d.crystalSizeMm, d.nRender, d.field].join("|");
    specimen.material.color = hex(mineralColor(d.rockId, d.family));
    glow.intensity = d.node === "Magma" || d.melt === "MELT / MAGMA" ? 1.4 : d.melt === "PARTIAL MELT" ? 0.7 : 0.05;
    specimen.scale.setScalar(d.node === "Magma" ? 1.15 : 1);
    if (keyNow !== lastKey) {
      lastKey = keyNow;
      t0 = performance.now();
      const seeds = nucleationSeeds(d.nRender, 17);
      grains.count = seeds.length;
      const size = Math.max(0.012, Math.min(0.07, (d.crystalSizeMm || 0.2) * 0.012));
      seeds.forEach((g, i) => {
        dummy.position.set((g.x - 0.5) * 0.26, (g.y - 0.5) * 0.26, (g.z - 0.5) * 0.26);
        dummy.rotation.set(g.phase, g.phase * 0.7, 0);
        dummy.scale.setScalar(size * g.growth);
        dummy.updateMatrix();
        grains.setMatrixAt(i, dummy.matrix);
      });
      grains.instanceMatrix.needsUpdate = true;
    }
    const elapsed = (performance.now() - t0) / 1000;
    const grow = growthProgress(elapsed, d.cooling, { calm });
    grains.visible = d.node === "Igneous" && d.nRender > 0;
    grains.scale.setScalar(0.55 + 0.45 * grow);
    drawMicroscope(microCanvas, d);
    drawLitho(lithoCanvas, d, state);
  }

  function frame() {
    controls.update();
    renderer.render(scene, camera);
  }

  function dispose() {
    controls.dispose();
    renderer.dispose();
  }

  resize();
  return { resize, update, frame, dispose, setCalm, renderer };
}

function fitCanvas(canvas) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = canvas.clientWidth || 160;
  const h = canvas.clientHeight || 90;
  const W = Math.max(1, Math.round(w * dpr));
  const H = Math.max(1, Math.round(h * dpr));
  if (canvas.width !== W || canvas.height !== H) {
    canvas.width = W;
    canvas.height = H;
  }
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w, h };
}

function mineralsFor(composition) {
  if (composition === "mafic") return ["amphibole", "amphibole", "feldspar", "amphibole"];
  if (composition === "intermediate") return ["feldspar", "amphibole", "feldspar", "amphibole"];
  return ["quartz", "feldspar", "quartz", "mica"];
}

function drawMicroscope(canvas, d) {
  if (!canvas) return;
  const { ctx, w, h } = fitCanvas(canvas);
  ctx.clearRect(0, 0, w, h);
  const glassy = d.cooling === "quench" || d.crystalSizeMm === 0;
  ctx.fillStyle = glassy ? "#1F2937" : "#0B1220";
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = "#94A3B8";
  ctx.strokeRect(0.5, 0.5, w - 1, h - 1);
  const n = microscopeGrainCount(d.cooling, d.crystalSizeMm);
  if (glassy) {
    ctx.fillStyle = "rgba(248,250,252,0.18)";
    ctx.beginPath();
    ctx.arc(w * 0.35, h * 0.4, 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#E5E7EB";
    ctx.font = "11px system-ui, sans-serif";
    ctx.fillText("0.00 mm glass", 6, h - 6);
    return;
  }
  const minerals = mineralsFor(d.composition);
  for (let i = 0; i < n; i++) {
    const m = MINERAL_SHAPES[minerals[i % minerals.length]];
    const x = 10 + ((i * 37) % Math.max(20, w - 24));
    const y = 12 + ((i * 19) % Math.max(16, h - 28));
    const s = d.cooling === "deep" ? 9 : d.cooling === "shallow" ? 6 : 3.5;
    ctx.fillStyle = m.color;
    ctx.strokeStyle = "#111827";
    ctx.beginPath();
    if (m.shape === "hexagon") {
      for (let k = 0; k < 6; k++) {
        const a = (Math.PI / 3) * k;
        const px = x + Math.cos(a) * s;
        const py = y + Math.sin(a) * s;
        if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
    } else if (m.shape === "rectangle") {
      ctx.rect(x - s, y - s * 0.6, s * 2, s * 1.2);
    } else if (m.shape === "thin-plate") {
      ctx.rect(x - s * 1.3, y - s * 0.25, s * 2.6, s * 0.5);
    } else {
      ctx.rect(x - s * 0.35, y - s * 1.2, s * 0.7, s * 2.4);
    }
    ctx.fill();
    ctx.stroke();
  }
  ctx.fillStyle = "#E5E7EB";
  ctx.font = "11px system-ui, sans-serif";
  ctx.fillText((d.crystalSizeMm || 0).toFixed(2) + " mm", 6, h - 6);
}

function drawLitho(canvas, d, state) {
  if (!canvas) return;
  const { ctx, w, h } = fitCanvas(canvas);
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = "#111827";
  ctx.fillRect(0, 0, w, h);
  const sed = SEDIMENTS[state.sedimentId] || SEDIMENTS.sand;
  const lithified = state.node === "Sedimentary" || state.node === "Metamorphic" || state.rockId === sed.rockId;
  const layers = 5;
  const grain = state.sedimentId === "mud" ? 1.3 : state.sedimentId === "lime" ? 3.0 : 2.3;
  const color = state.sedimentId === "lime" ? "#E8E0D0" : state.sedimentId === "mud" ? "#9CA3AF" : "#E6B84C";
  for (let layer = 0; layer < layers; layer++) {
    const y0 = 6 + layer * ((h - 22) / layers) * (lithified ? 0.78 : 1);
    const thick = ((h - 22) / layers) * (lithified ? 0.7 : 0.92);
    ctx.fillStyle = "#1f2937";
    ctx.fillRect(6, y0, w - 12, thick);
    const count = lithified ? 10 : 16;
    for (let i = 0; i < count; i++) {
      const x = 12 + ((i * 17 + layer * 9) % (w - 24));
      const y = y0 + thick * 0.5;
      if (lithified) {
        ctx.fillStyle = "#56B4E9";
        ctx.beginPath();
        ctx.arc(x + grain + 1.5, y + 1, Math.max(1.4, grain * 0.7), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, y, grain * (lithified ? 0.75 : 1), 0, Math.PI * 2);
      ctx.fill();
      if (state.sedimentId === "lime") {
        ctx.strokeStyle = "#a8a29e";
        ctx.beginPath();
        ctx.arc(x + 2, y - 1, 2.2, 0, Math.PI * 1.4);
        ctx.stroke();
      }
    }
  }
  const porosity = lithified ? sed.porosityTo : sed.porosityFrom;
  ctx.fillStyle = lithified ? "#E0F2FE" : "#CBD5E1";
  ctx.font = "11px system-ui, sans-serif";
  if (lithified) ctx.fillText("cement", 8, h - 8);
  ctx.fillText("porosity " + Math.round(porosity * 100) + "%", lithified ? 52 : 8, h - 8);
}

export { microscopeGrainCount };
