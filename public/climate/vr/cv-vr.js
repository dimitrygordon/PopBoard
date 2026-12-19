// Planetary Climate VR: Quest 3S scene, HUD, grab, snap turn, and ?xrsim=1 preview.
import * as THREE from "../../vendor/three/three.module.min.js";
import {
  createVRSession, VRInput, createVRComfort, SNAP_TURN_DEG, isReducedMotion
} from "../../shared/vr-kit/index.js";
import * as P from "./cv-physics.js";
import { COMPARE_IDS } from "./cv-planets.js";
import * as L from "./cv-panel-layout.js";

let RT = null;

function qs() { return new URLSearchParams(location.search); }
function calmMode() { return qs().get("calm") === "1" || isReducedMotion(); }

function makeCanvas(w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

function makeHudTexture(canvas) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function drawPanel(canvas, layout, hoverId, values) {
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  roundRect(ctx, 4, 4, canvas.width - 8, canvas.height - 8, 24);
  ctx.fillStyle = "#111827";
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = "#94A3B8";
  ctx.stroke();
  ctx.fillStyle = "#E6B84C";
  ctx.fillRect(24, 80, canvas.width - 48, 6);
  const font = "system-ui, Segoe UI, sans-serif";
  for (const it of layout.items) {
    const r = it.rect;
    if (it.kind === "title" || it.kind === "label" || it.kind === "readout" || it.kind === "footer") {
      ctx.font = (it.kind === "title" ? "700 " : "600 ") + it.fontPx + "px " + font;
      ctx.fillStyle = it.kind === "footer" ? "#B8B2A6" : "#F3EAD6";
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText((values && values[it.id]) || it.label, r.x, r.y + r.h / 2, r.w);
      continue;
    }
    const hover = hoverId === it.id;
    roundRect(ctx, r.x, r.y, r.w, r.h, 16);
    ctx.fillStyle = hover ? "#24344D" : "#1D2432";
    ctx.fill();
    ctx.lineWidth = hover ? 5 : 3;
    ctx.strokeStyle = hover ? "#56B4E9" : "#94A3B8";
    ctx.stroke();
    ctx.font = "700 " + (it.fontPx || 56) + "px " + font;
    ctx.fillStyle = "#F3EAD6";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(it.label, r.x + r.w / 2, r.y + r.h / 2, r.w - 12);
  }
}

function planetTexture(kind, ice) {
  const c = makeCanvas(1024, 512);
  const ctx = c.getContext("2d");
  if (kind === "mercury") ctx.fillStyle = "#8A8478";
  else if (kind === "venus") ctx.fillStyle = "#E6B84C";
  else if (kind === "mars") ctx.fillStyle = "#C47A4A";
  else ctx.fillStyle = ice > 0.7 ? "#D9E7F2" : "#2B5B84";
  ctx.fillRect(0, 0, 1024, 512);
  if (kind === "earth" && ice < 0.85) {
    ctx.fillStyle = "#C4B48A";
    ctx.beginPath();
    ctx.ellipse(360, 240, 140, 80, 0.2, 0, Math.PI * 2);
    ctx.fill();
  }
  const cap = Math.round(40 + ice * 90);
  ctx.fillStyle = "#F3EAD6";
  ctx.fillRect(0, 0, 1024, cap);
  ctx.fillRect(0, 512 - cap, 1024, cap);
  return c;
}

function pedestalY(state) {
  return state.heightMode === "standing" ? 1.20 : 1.05;
}

function buildRuntime(sim) {
  const state = P.defaultClimateState(calmMode());
  const canvas = document.createElement("canvas");
  canvas.className = "cv-xr-canvas";
  canvas.setAttribute("aria-label", "Planetary climate headset view");
  canvas.style.cssText = "position:fixed;inset:0;width:100%;height:100%;z-index:80;background:#060A14;";
  document.body.appendChild(canvas);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(1);
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.shadowMap.enabled = false;
  renderer.xr.enabled = true;
  renderer.xr.setReferenceSpaceType("local-floor");
  if (renderer.xr.setFramebufferScaleFactor) renderer.xr.setFramebufferScaleFactor(1.0);
  if (renderer.xr.setFoveation) {
    try { renderer.xr.setFoveation(1); } catch (e) { /* optional */ }
  }

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x060a14);
  const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.05, 40);
  camera.position.set(0, 1.6, 0);
  const rig = new THREE.Group();
  scene.add(rig);
  rig.add(camera);
  scene.add(new THREE.AmbientLight(0x2a3b5c, 0.14));
  const sunLight = new THREE.DirectionalLight(0xfff7e6, 2.6);
  sunLight.position.set(-3, 1.3, -1.0);
  scene.add(sunLight);

  const starsGeo = new THREE.BufferGeometry();
  const starPos = new Float32Array(800 * 3);
  for (let i = 0; i < 800; i++) {
    starPos[i * 3] = (Math.random() - 0.5) * 30;
    starPos[i * 3 + 1] = Math.random() * 16;
    starPos[i * 3 + 2] = (Math.random() - 0.5) * 30;
  }
  starsGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
  scene.add(new THREE.Points(starsGeo, new THREE.PointsMaterial({ color: 0xf3ead6, size: 0.035, sizeAttenuation: false })));

  const diorama = new THREE.Group();
  scene.add(diorama);

  const globeTex = new THREE.CanvasTexture(planetTexture("earth", 0.2));
  globeTex.colorSpace = THREE.SRGBColorSpace;
  const globe = new THREE.Mesh(
    new THREE.SphereGeometry(0.24, 32, 24),
    new THREE.MeshLambertMaterial({ map: globeTex })
  );
  globe.userData.grab = "planet";
  diorama.add(globe);

  const shells = [0.265, 0.280, 0.295, 0.315].map((r, i) => {
    const m = new THREE.Mesh(
      new THREE.SphereGeometry(r, 24, 16),
      new THREE.MeshBasicMaterial({ color: 0xcc79a7, transparent: true, opacity: 0.12 + i * 0.04, depthWrite: false })
    );
    m.userData.grab = "shell";
    diorama.add(m);
    return m;
  });

  const sun = new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 12), new THREE.MeshBasicMaterial({ color: 0xfff3d6 }));
  sun.position.set(-2.2, 0.15, 0);
  diorama.add(sun);

  const fluxGeo = new THREE.ConeGeometry(0.012, 0.06, 6);
  const incoming = new THREE.InstancedMesh(fluxGeo, new THREE.MeshBasicMaterial({ color: 0xe6b84c }), 10);
  const reflected = new THREE.InstancedMesh(fluxGeo, new THREE.MeshBasicMaterial({ color: 0x7ce8e0 }), 8);
  const irUp = new THREE.InstancedMesh(fluxGeo, new THREE.MeshBasicMaterial({ color: 0xe69f00 }), 8);
  diorama.add(incoming, reflected, irUp);
  const dummy = new THREE.Object3D();

  const gallery = COMPARE_IDS.map((id, i) => {
    const rec = P.planetCompareRecord(id);
    const radius = id === "mercury" ? 0.10 : id === "mars" ? 0.12 : 0.16;
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(radius, 24, 16),
      new THREE.MeshLambertMaterial({ color: id === "venus" ? 0xe6b84c : id === "mars" ? 0xc47a4a : id === "mercury" ? 0x8a8478 : 0x2b5b84 })
    );
    const ang = ((-36 + i * 24) * Math.PI) / 180;
    mesh.position.set(Math.sin(ang) * 1.35, 0, -Math.cos(ang) * 1.35 + 0.95);
    mesh.visible = false;
    diorama.add(mesh);
    const teBar = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.2, 0.03), new THREE.MeshBasicMaterial({ color: 0x56b4e9 }));
    const tsBar = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.2, 0.03), new THREE.MeshBasicMaterial({ color: 0xe69f00 }));
    teBar.visible = false;
    tsBar.visible = false;
    diorama.add(teBar, tsBar);
    return { id, rec, mesh, teBar, tsBar, radius };
  });

  const conCv = makeCanvas(L.CON_W, L.CON_H);
  const brdCv = makeCanvas(L.BOARD_W, L.BOARD_H);
  const conTex = makeHudTexture(conCv);
  const brdTex = makeHudTexture(brdCv);
  const consoleMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.74, 0.56),
    new THREE.MeshBasicMaterial({ map: conTex, transparent: true, toneMapped: false })
  );
  const boardMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.90, 0.68),
    new THREE.MeshBasicMaterial({ map: brdTex, transparent: true, toneMapped: false })
  );
  scene.add(consoleMesh, boardMesh);

  const comfort = createVRComfort({
    rig,
    snapAngleDeg: 30,
    viewpoints: [
      { id: "globe", label: "Globe", position: [0, 0, 0], yawDeg: 0 },
      { id: "cutaway", label: "Cutaway", position: [0.2, 0, -0.35], yawDeg: 15 },
      { id: "gallery", label: "Gallery", position: [0, 0, 0.15], yawDeg: 0 }
    ]
  });

  let vrInput = null;
  let hoverId = null;
  let hudDirty = true;
  let grab = null;
  let panelVisible = true;
  let lastHud = 0;
  let particleScale = 1;
  let lastTexKey = "";
  const frameMs = [];
  const viewpoints = ["globe", "cutaway", "gallery"];

  function applyPreset(id) {
    const rec = P.planetCompareRecord(id);
    state.planet = id;
    state.dAU = rec.d;
    state.albedo = rec.albedo;
    if (id === "earth") {
      state.eps = P.EARTH_EPS;
      state.atmosphere = true;
    } else if (id === "venus") {
      state.eps = 0.95;
      state.atmosphere = true;
    } else if (id === "mars") {
      state.eps = 0.08;
      state.atmosphere = true;
    } else {
      state.eps = 0;
      state.atmosphere = false;
    }
    hudDirty = true;
  }

  function syncScene(dt) {
    const snap = P.climateSnapshot(state);
    const ice = P.iceCapFraction(snap.Ts, snap.albedo);
    const key = state.planet + ":" + ice.toFixed(2) + ":" + snap.water;
    if (key !== lastTexKey) {
      globeTex.image = planetTexture(state.planet, ice);
      globeTex.needsUpdate = true;
      lastTexKey = key;
    }
    if (state.spin && !calmMode()) globe.rotation.y += dt * ((Math.PI * 2) / 30);
    const layers = state.atmosphere ? Math.max(1, Math.round(1 + state.eps * 3)) : 0;
    shells.forEach((s, i) => { s.visible = i < layers && state.viewpoint !== "gallery"; });
    globe.visible = state.viewpoint !== "gallery";
    const compare = state.viewpoint === "gallery" || state.mode === "compare";
    gallery.forEach((g) => {
      g.mesh.visible = compare;
      g.teBar.visible = compare;
      g.tsBar.visible = compare;
      const teH = Math.max(0.06, Math.min(0.55, g.rec.Te / 900));
      const tsH = Math.max(0.06, Math.min(0.70, g.rec.Tobs / 900));
      g.teBar.scale.y = teH / 0.2;
      g.tsBar.scale.y = tsH / 0.2;
      g.teBar.position.set(g.mesh.position.x - 0.04, teH / 2 + 0.22, g.mesh.position.z);
      g.tsBar.position.set(g.mesh.position.x + 0.04, tsH / 2 + 0.22, g.mesh.position.z);
    });
    const nIn = Math.max(3, Math.round(10 * particleScale * Math.min(1.4, snap.S / 1361)));
    incoming.count = nIn;
    for (let i = 0; i < nIn; i++) {
      dummy.position.set(-0.7, (i - nIn / 2) * 0.04, 0);
      dummy.rotation.set(0, 0, -Math.PI / 2);
      dummy.updateMatrix();
      incoming.setMatrixAt(i, dummy.matrix);
    }
    incoming.instanceMatrix.needsUpdate = true;
    const nRef = Math.max(1, Math.round(8 * particleScale * snap.albedo));
    reflected.count = nRef;
    for (let i = 0; i < nRef; i++) {
      dummy.position.set(-0.28, 0.1 + i * 0.03, 0.12);
      dummy.rotation.set(0, 0, Math.PI / 2);
      dummy.updateMatrix();
      reflected.setMatrixAt(i, dummy.matrix);
    }
    reflected.instanceMatrix.needsUpdate = true;
    irUp.count = state.atmosphere ? Math.max(2, Math.round(6 * particleScale)) : Math.max(4, Math.round(8 * particleScale));
    for (let i = 0; i < irUp.count; i++) {
      dummy.position.set(0.05, 0.26 + i * 0.03, 0);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      irUp.setMatrixAt(i, dummy.matrix);
    }
    irUp.instanceMatrix.needsUpdate = true;
    return snap;
  }

  function boardValues(snap) {
    const water = snap.water === "ice" ? "FROZEN ICE" : snap.water === "steam" ? "STEAM / BOIL" : "LIQUID WATER";
    return {
      ts: "T_s = " + snap.Ts.toFixed(0) + " K (" + P.toC(snap.Ts).toFixed(0) + " C)",
      te: "T_eq = " + snap.Te.toFixed(1) + " K   boost " + (snap.Ts - snap.Te).toFixed(0) + " K",
      water,
      bars: "Absorbed " + snap.absorbed.toFixed(0) + " W/m^2   IR up " + snap.surfUp.toFixed(0),
      eqTe: "T_eq = [S (1 - A) / (4 sigma)]^(1/4)",
      eqTs: "T_s = T_eq * [2 / (2 - eps)]^(1/4)",
      eqF: "dF = 5.35 ln(C / 280)",
      eqL: "lambda = -1.16 (AR6 total)",
      scale: "NOT TO SCALE | GLOBAL MEAN MODEL"
    };
  }

  let lastSnap = P.climateSnapshot(state);

  function redrawHud() {
    drawPanel(conCv, L.consoleLayout(state), hoverId, null);
    drawPanel(brdCv, L.boardLayout(state), null, boardValues(lastSnap));
    conTex.needsUpdate = true;
    brdTex.needsUpdate = true;
    hudDirty = false;
  }

  function applyAction(id, uv) {
    if (id === "modeEnergy") { state.mode = "energy"; state.viewpoint = "globe"; comfort.setViewpoint("globe"); }
    else if (id === "modeGH") { state.mode = "greenhouse"; state.viewpoint = "globe"; comfort.setViewpoint("globe"); }
    else if (id === "modeCompare") { state.mode = "compare"; state.viewpoint = "gallery"; comfort.setViewpoint("gallery"); }
    else if (id === "modeFb") { state.mode = "feedbacks"; state.viewpoint = "globe"; comfort.setViewpoint("globe"); }
    else if (id === "mercury" || id === "venus" || id === "earth" || id === "mars") applyPreset(id);
    else if (id === "atm") state.atmosphere = !state.atmosphere;
    else if (id === "ice") state.iceFeedback = !state.iceFeedback;
    else if (id === "view") {
      const i = viewpoints.indexOf(state.viewpoint);
      state.viewpoint = viewpoints[(i + 1) % viewpoints.length];
      comfort.setViewpoint(state.viewpoint);
    } else if (id === "eq") state.showEquations = !state.showEquations;
    else if (id === "slider1" && uv) {
      const rail = L.consoleLayout(state).items.find((x) => x.id === "slider1").rect;
      const t = Math.max(0, Math.min(1, (uv.x * L.CON_W - rail.x) / rail.w));
      state.albedo = 0.05 + t * 0.85;
    } else if (id === "slider2" && uv) {
      const rail = L.consoleLayout(state).items.find((x) => x.id === "slider2").rect;
      const t = Math.max(0, Math.min(1, (uv.x * L.CON_W - rail.x) / rail.w));
      state.eps = t * 0.95;
      state.atmosphere = state.eps > 0.01;
    }
    hudDirty = true;
  }

  const session = createVRSession({
    renderer,
    onBuildRig: () => {
      vrInput = new VRInput(THREE, renderer, rig, {
        onSelectStart: (i, ray) => {
          const hits = vrInput.hitTest(ray, [consoleMesh]);
          if (hits[0] && hits[0].uv) {
            const x = hits[0].uv.x * L.CON_W;
            const y = (1 - hits[0].uv.y) * L.CON_H;
            const item = L.hitTest(L.consoleLayout(state), x, y);
            if (item) applyAction(item.id, hits[0].uv);
            return;
          }
          if (vrInput.hitTest(ray, [globe]).length) grab = "planet";
          else if (vrInput.hitTest(ray, shells).length) grab = "shell";
        },
        onSelectEnd: () => { grab = null; },
        onThumbstick: (i, axes) => {
          const handed = vrInput.ctrl[i] && vrInput.ctrl[i].source && vrInput.ctrl[i].source.handedness;
          if (handed === "right" || i === 1) {
            comfort.processThumbstick(axes.x);
            if (axes.y > 0.7) {
              const idx = viewpoints.indexOf(state.viewpoint);
              state.viewpoint = viewpoints[(idx + 1) % viewpoints.length];
              comfort.setViewpoint(state.viewpoint);
            } else if (axes.y < -0.7) {
              state.viewpoint = "globe";
              comfort.setViewpoint("globe");
            }
          } else if (Math.abs(axes.x) > 0.2) {
            state.albedo = Math.max(0.05, Math.min(0.90, state.albedo + axes.x * 0.01));
          }
          hudDirty = true;
        },
        onTogglePanel: () => {
          panelVisible = !panelVisible;
          consoleMesh.visible = panelVisible;
        }
      });
    },
    onSessionEnd: () => {
      if (vrInput) vrInput.dispose();
      vrInput = null;
      canvas.remove();
    }
  });

  function tick() {
    const t0 = performance.now();
    if (vrInput) vrInput.update(0.016);
    if (grab === "planet" && vrInput) globe.rotation.y += 0.02;
    if (grab === "shell" && vrInput) {
      state.eps = Math.max(0, Math.min(0.95, state.eps + 0.01));
      state.atmosphere = true;
    }
    const Oy = pedestalY(state);
    diorama.position.set(0, Oy, -1.00);
    consoleMesh.position.set(0.70, Oy + 0.08, -0.60);
    consoleMesh.rotation.y = -Math.PI / 6;
    boardMesh.position.set(-0.74, Oy + 0.24, -1.32);
    boardMesh.rotation.y = Math.PI / 8;
    lastSnap = syncScene(0.016);
    const now = performance.now();
    if (hudDirty || now - lastHud > 100) {
      redrawHud();
      lastHud = now;
    }
    renderer.render(scene, camera);
    frameMs.push(performance.now() - t0);
    if (frameMs.length > 30) frameMs.shift();
    const avg = frameMs.reduce((a, b) => a + b, 0) / frameMs.length;
    particleScale = avg > 11 ? 0.5 : 1;
  }

  diorama.position.set(0, pedestalY(state), -1.00);
  lastSnap = syncScene(0);
  redrawHud();
  if (sim) {
    camera.position.set(0, 1.70, 0.95);
    camera.lookAt(0, 1.05, -1.00);
  }
  renderer.setAnimationLoop(tick);

  if (sim) {
    canvas.addEventListener("pointerdown", (ev) => {
      const rect = canvas.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((ev.clientX - rect.left) / rect.width) * 2 - 1,
        -((ev.clientY - rect.top) / rect.height) * 2 + 1
      );
      const raycaster = new THREE.Raycaster();
      raycaster.setFromCamera(ndc, camera);
      const hits = raycaster.intersectObject(consoleMesh);
      if (hits[0] && hits[0].uv) {
        const x = hits[0].uv.x * L.CON_W;
        const y = (1 - hits[0].uv.y) * L.CON_H;
        const item = L.hitTest(L.consoleLayout(state), x, y);
        if (item) applyAction(item.id, hits[0].uv);
      }
    });
  }

  window.addEventListener("resize", () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight, false);
  });

  RT = {
    renderer, scene, camera, state, session, comfort,
    getBudget() {
      renderer.render(scene, camera);
      return {
        calls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        snapTurnDeg: SNAP_TURN_DEG,
        allowSmoothYaw: comfort.allowSmoothYaw
      };
    }
  };
  window.__climateVr = RT;
  return RT;
}

export async function start(opts = {}) {
  const sim = !!opts.sim;
  if (RT && RT.renderer) return RT;
  const rt = buildRuntime(sim);
  if (!sim) await rt.session.enterVR();
  return rt;
}

export { SNAP_TURN_DEG };
