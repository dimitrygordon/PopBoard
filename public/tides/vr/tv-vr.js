// Lunar Tides VR: Quest 3S scene, HUD, grab, snap turn, and ?xrsim=1 preview.
import * as THREE from "../../vendor/three/three.module.min.js";
import {
  createVRSession, VRInput, createVRComfort, SNAP_TURN_DEG, isReducedMotion
} from "../../shared/vr-kit/index.js";
import * as P from "./tv-physics.js";
import * as L from "./tv-panel-layout.js";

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
    if (it.kind === "title" || it.kind === "label" || it.kind === "readout" || it.kind === "footer" || it.kind === "graph") {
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

function earthTexture() {
  const c = makeCanvas(512, 256);
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#2B5B84";
  ctx.fillRect(0, 0, 512, 256);
  ctx.fillStyle = "#C4B48A";
  ctx.beginPath();
  ctx.ellipse(200, 120, 80, 42, 0.1, 0, Math.PI * 2);
  ctx.fill();
  return c;
}

function bindState() {
  const api = window.TidesSandbox;
  if (api && api.state) {
    const s = api.state;
    if (s.splitBulges == null) s.splitBulges = false;
    if (s.showEquations == null) s.showEquations = false;
    if (s.viewpoint == null) s.viewpoint = "table";
    if (s.heightMode == null) s.heightMode = "seated";
    if (s.showVec == null) s.showVec = true;
    if (calmMode()) s.playing = false;
    return s;
  }
  return P.defaultTidesState(calmMode());
}

function pedestalY(state) {
  return state.heightMode === "standing" ? 1.20 : 1.05;
}

function buildRuntime(sim) {
  const state = bindState();
  const canvas = document.createElement("canvas");
  canvas.className = "tv-xr-canvas";
  canvas.setAttribute("aria-label", "Lunar tides headset view");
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
  scene.add(new THREE.AmbientLight(0x2a3b5c, 0.16));
  const sunLight = new THREE.DirectionalLight(0xfff7e6, 2.4);
  sunLight.position.set(-4, 1.4, -0.95);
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

  const earthTex = new THREE.CanvasTexture(earthTexture());
  earthTex.colorSpace = THREE.SRGBColorSpace;
  const earth = new THREE.Mesh(
    new THREE.SphereGeometry(0.16, 32, 24),
    new THREE.MeshLambertMaterial({ map: earthTex })
  );
  earth.userData.grab = "earth";
  diorama.add(earth);

  const oceanGeo = new THREE.SphereGeometry(0.172, 32, 24);
  const oceanBase = oceanGeo.attributes.position.array.slice();
  const ocean = new THREE.Mesh(
    oceanGeo,
    new THREE.MeshBasicMaterial({ color: 0x56b4e9, transparent: true, opacity: 0.38, depthWrite: false })
  );
  diorama.add(ocean);

  const lunarShell = new THREE.Mesh(
    new THREE.SphereGeometry(0.176, 24, 16),
    new THREE.MeshBasicMaterial({ color: 0x56b4e9, transparent: true, opacity: 0.22, wireframe: true })
  );
  const solarShell = new THREE.Mesh(
    new THREE.SphereGeometry(0.180, 24, 16),
    new THREE.MeshBasicMaterial({ color: 0xe69f00, transparent: true, opacity: 0.22, wireframe: true })
  );
  diorama.add(lunarShell, solarShell);

  const moon = new THREE.Mesh(
    new THREE.SphereGeometry(0.040, 24, 16),
    new THREE.MeshLambertMaterial({ color: 0xc9c3b6 })
  );
  moon.userData.grab = "moon";
  diorama.add(moon);
  const moonGrab = new THREE.Mesh(
    new THREE.SphereGeometry(0.075, 10, 8),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  moonGrab.userData.grab = "moon";
  moon.add(moonGrab);

  const pin = new THREE.Mesh(new THREE.SphereGeometry(0.014, 10, 8), new THREE.MeshBasicMaterial({ color: 0xe6b84c }));
  diorama.add(pin);

  const sun = new THREE.Mesh(new THREE.SphereGeometry(0.42, 20, 14), new THREE.MeshBasicMaterial({ color: 0xfff3d6 }));
  sun.position.set(-5.8, 0, 0);
  diorama.add(sun);

  const arrowGeo = new THREE.ConeGeometry(0.012, 0.05, 6);
  const arrows = new THREE.InstancedMesh(arrowGeo, new THREE.MeshBasicMaterial({ color: 0x7ce8e0 }), 16);
  diorama.add(arrows);
  const dummy = new THREE.Object3D();

  const orbit = new THREE.Mesh(
    new THREE.TorusGeometry(0.52, 0.005, 8, 64),
    new THREE.MeshBasicMaterial({ color: 0x2b5b84 })
  );
  orbit.rotation.x = Math.PI / 2;
  diorama.add(orbit);

  const conCv = makeCanvas(L.CON_W, L.CON_H);
  const brdCv = makeCanvas(L.BOARD_W, L.BOARD_H);
  const conTex = makeHudTexture(conCv);
  const brdTex = makeHudTexture(brdCv);
  const consoleMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.72, 0.54),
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
      { id: "table", label: "Table", position: [0, 0, 0], yawDeg: 0 },
      { id: "vec", label: "Vectors", position: [0, 0, -0.32], yawDeg: 0 },
      { id: "pier", label: "Pier", position: [0.4, 0, 0.2], yawDeg: -20 }
    ]
  });

  let vrInput = null;
  let hoverId = null;
  let hudDirty = true;
  let grab = null;
  let panelVisible = true;
  let lastHud = 0;
  let particleScale = 1;
  const frameMs = [];
  const viewpoints = ["table", "vec", "pier"];
  const coasts = ["semi", "mixed", "diurnal", "fundy"];

  function tideOpts() {
    return {
      moonDistF: state.moonDistF || 1,
      useSun: state.showSun !== false,
      latDeg: state.latDeg == null ? 42 : state.latDeg,
      coast: state.coast || "semi",
      inclDeg: state.inclDeg == null ? 5.14 : state.inclDeg
    };
  }

  function deformOcean() {
    const pos = oceanGeo.attributes.position;
    const g = P.geometryAt(state.tHours);
    const moonAng = (g.phaseDeg * Math.PI) / 180;
    const mx = Math.cos(moonAng);
    const mz = Math.sin(moonAng);
    const moonF = P.tidalScaling(state.moonDistF || 1);
    const sunAmp = state.showSun === false ? 0 : P.tidalRatioSunMoon();
    for (let i = 0; i < pos.count; i++) {
      const x = oceanBase[i * 3];
      const y = oceanBase[i * 3 + 1];
      const z = oceanBase[i * 3 + 2];
      const len = Math.hypot(x, y, z) || 1;
      const nx = x / len;
      const ny = y / len;
      const nz = z / len;
      const cosM = nx * mx + nz * mz;
      const cosS = nx;
      const h = P.A_VIS_M * (moonF * P.p2(cosM) + sunAmp * P.p2(cosS));
      pos.setXYZ(i, nx * (0.172 + h), ny * (0.172 + h), nz * (0.172 + h));
    }
    pos.needsUpdate = true;
    oceanGeo.computeVertexNormals();
  }

  function syncScene() {
    const g = P.geometryAt(state.tHours);
    const rM = Math.max(0.38, Math.min(0.72, 0.52 * (state.moonDistF || 1)));
    const ang = (g.phaseDeg * Math.PI) / 180;
    moon.position.set(Math.cos(ang) * rM, 0, Math.sin(ang) * rM);
    orbit.scale.setScalar(rM / 0.52);
    earth.rotation.y = (g.observerDeg * Math.PI) / 180;
    const lat = ((state.latDeg == null ? 42 : state.latDeg) * Math.PI) / 180;
    pin.position.set(Math.cos(lat) * 0.17, Math.sin(lat) * 0.17, 0);
    pin.position.applyAxisAngle(new THREE.Vector3(0, 1, 0), earth.rotation.y);
    deformOcean();
    lunarShell.visible = !!state.splitBulges;
    solarShell.visible = !!state.splitBulges;
    arrows.visible = !!state.showVec;
    sun.visible = state.showSun !== false;
    const count = Math.max(8, Math.round(16 * particleScale));
    arrows.count = count;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      const outward = Math.abs(Math.cos(a - ang)) > 0.7;
      dummy.position.set(Math.cos(a) * 0.25, 0, Math.sin(a) * 0.25);
      dummy.lookAt(outward ? dummy.position.clone().multiplyScalar(2) : new THREE.Vector3(0, 0, 0));
      dummy.rotateX(Math.PI / 2);
      dummy.updateMatrix();
      arrows.setMatrixAt(i, dummy.matrix);
    }
    arrows.instanceMatrix.needsUpdate = true;
  }

  function boardValues() {
    const g = P.geometryAt(state.tHours);
    const h = P.seaLevelAt(state.tHours, tideOpts());
    const range = P.rangeAtPhase(g.phaseDeg, tideOpts());
    const regime = P.tideRegime(g.phaseDeg);
    return {
      graph: "Cyan solid tide, amber dashed Sun",
      regime: regime === "spring" ? "SPRING TIDE - Aligned" : "NEAP TIDE - 90 deg",
      height: "Coastal height " + (h >= 0 ? "+" : "") + h.toFixed(2) + " m",
      range: "Daily range " + range.toFixed(2) + " m",
      interval: "High tide interval 12 h 25 min",
      eq: "h = h_0 [P_2], h_0 = 0.36 m, range 0.54 m",
      scale: "BULGE ~10^6x | EQUILIBRIUM MODEL"
    };
  }

  function redrawHud() {
    drawPanel(conCv, L.consoleLayout(state), hoverId, null);
    drawPanel(brdCv, L.boardLayout(state), null, boardValues());
    conTex.needsUpdate = true;
    brdTex.needsUpdate = true;
    hudDirty = false;
  }

  function setPhase(deg) {
    state.tHours = (P.norm360(deg) / 360) * P.SYNODIC_DAYS * 24;
    state.playing = false;
    hudDirty = true;
  }

  function applyAction(id, uv) {
    if (id === "play") state.playing = !state.playing;
    else if (id === "view") {
      const i = viewpoints.indexOf(state.viewpoint || "table");
      state.viewpoint = viewpoints[(i + 1) % viewpoints.length];
      comfort.setViewpoint(state.viewpoint);
    } else if (id === "recenter") {
      diorama.position.y = Math.max(0.90, Math.min(1.35, (camera.position.y || 1.2) - 0.18));
    } else if (id === "springNew") setPhase(0);
    else if (id === "neap1") setPhase(90);
    else if (id === "springFull") setPhase(180);
    else if (id === "neap3") setPhase(270);
    else if (id === "vec") state.showVec = !state.showVec;
    else if (id === "sun") state.showSun = !state.showSun;
    else if (id === "split") state.splitBulges = !state.splitBulges;
    else if (id === "eq") state.showEquations = !state.showEquations;
    else if (id === "stepTide") state.tHours += P.HIGH_TIDE_INTERVAL_HOURS;
    else if (id === "stepDay") state.tHours += P.LUNAR_DAY_HOURS;
    else if (id === "coast") {
      const i = coasts.indexOf(state.coast || "semi");
      state.coast = coasts[(i + 1) % coasts.length];
    } else if (id === "dist" && uv) {
      const rail = L.consoleLayout(state).items.find((x) => x.id === "dist").rect;
      const t = Math.max(0, Math.min(1, (uv.x * L.CON_W - rail.x) / rail.w));
      state.moonDistF = 0.80 + t * 0.45;
    }
    hudDirty = true;
  }

  function hitPanel(ray) {
    if (!vrInput) return null;
    const hits = vrInput.hitTest(ray, [consoleMesh]);
    if (!hits.length || !hits[0].uv) return null;
    const x = hits[0].uv.x * L.CON_W;
    const y = (1 - hits[0].uv.y) * L.CON_H;
    return { item: L.hitTest(L.consoleLayout(state), x, y), uv: hits[0].uv };
  }

  const session = createVRSession({
    renderer,
    onBuildRig: () => {
      vrInput = new VRInput(THREE, renderer, rig, {
        onSelectStart: (i, ray) => {
          const moonHits = vrInput.hitTest(ray, [moonGrab, moon]);
          if (moonHits.length) { grab = "moon"; state.playing = false; return; }
          const earthHits = vrInput.hitTest(ray, [earth]);
          if (earthHits.length) { grab = "earth"; state.playing = false; return; }
          const panel = hitPanel(ray);
          if (panel && panel.item) applyAction(panel.item.id, panel.uv);
        },
        onSelectEnd: () => { grab = null; },
        onThumbstick: (i, axes) => {
          const handed = vrInput.ctrl[i] && vrInput.ctrl[i].source && vrInput.ctrl[i].source.handedness;
          if (handed === "right" || i === 1) {
            comfort.processThumbstick(axes.x);
            if (axes.y > 0.7) {
              const idx = viewpoints.indexOf(state.viewpoint || "table");
              state.viewpoint = viewpoints[(idx + 1) % viewpoints.length];
              comfort.setViewpoint(state.viewpoint);
            } else if (axes.y < -0.7) {
              state.viewpoint = "table";
              comfort.setViewpoint("table");
            }
          } else if (Math.abs(axes.x) > 0.2) {
            state.tHours += axes.x * 12 * 0.016;
            state.playing = false;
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
    if (state.playing) state.tHours += (state.speedHrsPerSec || 6) * 0.016;
    if (grab && vrInput) {
      for (let i = 0; i < vrInput.ctrl.length; i++) {
        if (!vrInput.ctrl[i].selecting) continue;
        const ray = vrInput.rayOf(i);
        const origin = ray.origin;
        const dir = ray.dir;
        if (Math.abs(dir.y) < 1e-4) continue;
        const t = (diorama.position.y - origin.y) / dir.y;
        if (t < 0) continue;
        const hx = origin.x + dir.x * t - diorama.position.x;
        const hz = origin.z + dir.z * t - diorama.position.z;
        if (grab === "moon") {
          const deg = P.norm360((Math.atan2(hz, hx) * 180) / Math.PI);
          setPhase(deg);
        } else if (grab === "earth") {
          const g = P.geometryAt(state.tHours);
          const want = P.norm360((Math.atan2(hz, hx) * 180) / Math.PI);
          state.tHours += ((want - g.observerDeg) / 360) * 24;
        }
      }
    }
    if (vrInput) vrInput.update(0.016);
    const Oy = pedestalY(state);
    diorama.position.set(0, Oy, -0.95);
    consoleMesh.position.set(0.68, Oy + 0.08, -0.58);
    consoleMesh.rotation.y = -Math.PI / 6;
    boardMesh.position.set(-0.72, Oy + 0.24, -1.30);
    boardMesh.rotation.y = Math.PI / 8;
    syncScene();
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

  diorama.position.set(0, pedestalY(state), -0.95);
  syncScene();
  redrawHud();
  if (sim) {
    camera.position.set(0, 1.70, 0.95);
    camera.lookAt(0, 1.05, -0.95);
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
  window.__tidesVr = RT;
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
