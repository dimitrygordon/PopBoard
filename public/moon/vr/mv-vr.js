// Phases of the Moon VR: Quest 3S scene, HUD, grab, snap turn, and ?xrsim=1 preview.
import * as THREE from "../../vendor/three/three.module.min.js";
import {
  createVRSession, VRInput, createVRComfort, SNAP_TURN_DEG, isReducedMotion
} from "../../shared/vr-kit/index.js";
import * as P from "./mv-physics.js";
import * as L from "./mv-panel-layout.js";

const PAL = {
  navy: 0x0b1528, slate: 0x2b5b84, cyan: 0x56b4e9, amber: 0xe69f00,
  ivory: 0xf3ead6, charcoal: 0x111827, brass: 0xe6b84c, ice: 0x7ce8e0
};

let RT = null;

function qs() {
  return new URLSearchParams(location.search);
}

function calmMode() {
  return qs().get("calm") === "1" || isReducedMotion();
}

function makeCanvas(w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

function makeHudTexture(THREE_, canvas) {
  const tex = new THREE_.CanvasTexture(canvas);
  tex.generateMipmaps = false;
  tex.minFilter = THREE_.LinearFilter;
  tex.magFilter = THREE_.LinearFilter;
  tex.colorSpace = THREE_.SRGBColorSpace;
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
  ctx.fillRect(24, 84, canvas.width - 48, 6);
  const font = "system-ui, Segoe UI, sans-serif";
  for (const it of layout.items) {
    const r = it.rect;
    if (it.kind === "title" || it.kind === "label" || it.kind === "readout" || it.kind === "footer") {
      ctx.font = (it.kind === "title" ? "700 " : "600 ") + it.fontPx + "px " + font;
      ctx.fillStyle = it.kind === "footer" ? "#B8B2A6" : "#F3EAD6";
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      const text = values && values[it.id] ? values[it.id] : it.label;
      ctx.fillText(text, r.x, r.y + r.h / 2, r.w);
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
  ctx.ellipse(180, 110, 70, 40, 0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(340, 150, 50, 28, -0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#F3EAD6";
  ctx.fillRect(0, 0, 512, 18);
  ctx.fillRect(0, 238, 512, 18);
  return c;
}

function moonTexture() {
  const c = makeCanvas(512, 256);
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#C9C3B6";
  ctx.fillRect(0, 0, 512, 256);
  ctx.fillStyle = "#8A8478";
  for (let i = 0; i < 28; i++) {
    const x = (i * 73) % 512;
    const y = (i * 41) % 256;
    ctx.beginPath();
    ctx.arc(x, y, 6 + (i % 7), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = "#56B4E9";
  ctx.beginPath();
  ctx.arc(256, 128, 10, 0, Math.PI * 2);
  ctx.fill();
  return c;
}

function pedestalY(state) {
  return state.heightMode === "standing" ? 1.20 : 1.05;
}

function bindDesktopState() {
  const api = window.MoonSandbox;
  if (api && api.state) {
    const s = api.state;
    if (s.nodeAngleDeg == null) s.nodeAngleDeg = 90;
    if (s.tiltExaggerated == null) s.tiltExaggerated = false;
    if (s.showShadowCone == null) s.showShadowCone = false;
    if (s.showEquations == null) s.showEquations = false;
    if (s.viewpoint == null) s.viewpoint = "table";
    if (s.heightMode == null) s.heightMode = "seated";
    if (calmMode()) s.playing = false;
    return s;
  }
  return P.defaultMoonState(calmMode());
}

function buildRuntime(sim) {
  const state = bindDesktopState();
  const canvas = document.createElement("canvas");
  canvas.className = "mv-xr-canvas";
  canvas.setAttribute("aria-label", "Moon phases headset view");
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

  const sunLight = new THREE.DirectionalLight(0xfff7e6, 2.8);
  sunLight.position.set(-4, 1.2, -0.95);
  scene.add(sunLight);
  scene.add(new THREE.AmbientLight(0x2a3b5c, 0.12));

  const starsGeo = new THREE.BufferGeometry();
  const starPos = new Float32Array(900 * 3);
  for (let i = 0; i < 900; i++) {
    const u = Math.random();
    const v = Math.random();
    const th = 2 * Math.PI * u;
    const ph = Math.acos(2 * v - 1);
    const r = 18;
    starPos[i * 3] = r * Math.sin(ph) * Math.cos(th);
    starPos[i * 3 + 1] = r * Math.cos(ph);
    starPos[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th);
  }
  starsGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
  scene.add(new THREE.Points(starsGeo, new THREE.PointsMaterial({ color: 0xf3ead6, size: 0.04, sizeAttenuation: false, transparent: true, opacity: 0.7 })));

  const diorama = new THREE.Group();
  scene.add(diorama);

  const earthTex = new THREE.CanvasTexture(earthTexture());
  earthTex.colorSpace = THREE.SRGBColorSpace;
  const earth = new THREE.Mesh(
    new THREE.SphereGeometry(0.11, 32, 24),
    new THREE.MeshLambertMaterial({ map: earthTex })
  );
  diorama.add(earth);

  const moonTex = new THREE.CanvasTexture(moonTexture());
  moonTex.colorSpace = THREE.SRGBColorSpace;
  const moon = new THREE.Mesh(
    new THREE.SphereGeometry(0.042, 32, 24),
    new THREE.MeshLambertMaterial({ map: moonTex })
  );
  moon.userData.grab = "moon";
  diorama.add(moon);
  const moonGrab = new THREE.Mesh(
    new THREE.SphereGeometry(0.075, 12, 10),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  moonGrab.userData.grab = "moon";
  moon.add(moonGrab);

  const pin = new THREE.Mesh(
    new THREE.SphereGeometry(0.012, 10, 8),
    new THREE.MeshBasicMaterial({ color: PAL.cyan })
  );
  pin.position.set(0, 0, -0.046);
  moon.add(pin);

  const orbit = new THREE.Mesh(
    new THREE.TorusGeometry(0.48, 0.006, 8, 64),
    new THREE.MeshBasicMaterial({ color: PAL.slate })
  );
  orbit.rotation.x = Math.PI / 2;
  diorama.add(orbit);

  const ecliptic = new THREE.Mesh(
    new THREE.TorusGeometry(0.56, 0.004, 8, 64),
    new THREE.MeshBasicMaterial({ color: 0x2b6cb0 })
  );
  ecliptic.rotation.x = Math.PI / 2;
  diorama.add(ecliptic);

  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.58, 0.62, 48),
    new THREE.MeshBasicMaterial({ color: PAL.slate, transparent: true, opacity: 0.45, side: THREE.DoubleSide })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = -0.14;
  diorama.add(ring);

  const nodeA = new THREE.Mesh(new THREE.SphereGeometry(0.018, 10, 8), new THREE.MeshBasicMaterial({ color: PAL.cyan }));
  const nodeD = new THREE.Mesh(new THREE.SphereGeometry(0.018, 10, 8), new THREE.MeshBasicMaterial({ color: PAL.amber }));
  diorama.add(nodeA, nodeD);

  const sun = new THREE.Mesh(new THREE.SphereGeometry(0.55, 24, 16), new THREE.MeshBasicMaterial({ color: 0xfff3d6 }));
  sun.position.set(-6.5, 0, 0);
  diorama.add(sun);

  const rayGeo = new THREE.CylinderGeometry(0.008, 0.008, 0.62, 6);
  rayGeo.rotateZ(Math.PI / 2);
  const rays = new THREE.InstancedMesh(rayGeo, new THREE.MeshBasicMaterial({ color: PAL.amber, transparent: true, opacity: 0.55 }), 7);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 7; i++) {
    dummy.position.set(-0.89, (i - 3) * 0.08, 0);
    dummy.updateMatrix();
    rays.setMatrixAt(i, dummy.matrix);
  }
  diorama.add(rays);

  const umbra = new THREE.Mesh(
    new THREE.ConeGeometry(0.07, 0.64, 20, 1, true),
    new THREE.MeshBasicMaterial({ color: PAL.charcoal, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false })
  );
  umbra.rotation.z = -Math.PI / 2;
  umbra.position.set(0.43, 0, 0);
  const penumbra = new THREE.Mesh(
    new THREE.ConeGeometry(0.12, 0.64, 20, 1, true),
    new THREE.MeshBasicMaterial({ color: PAL.slate, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false })
  );
  penumbra.rotation.z = -Math.PI / 2;
  penumbra.position.set(0.43, 0, 0);
  diorama.add(umbra, penumbra);

  const portal = new THREE.Mesh(
    new THREE.CircleGeometry(0.26, 32),
    new THREE.MeshBasicMaterial({ color: PAL.ivory })
  );
  portal.position.set(0, 0.56, -0.60);
  diorama.add(portal);

  const conCv = makeCanvas(L.CON_W, L.CON_H);
  const brdCv = makeCanvas(L.BOARD_W, L.BOARD_H);
  const conTex = makeHudTexture(THREE, conCv);
  const brdTex = makeHudTexture(THREE, brdCv);
  const consoleMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.72, 0.54),
    new THREE.MeshBasicMaterial({ map: conTex, transparent: true, toneMapped: false })
  );
  const boardMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.86, 0.64),
    new THREE.MeshBasicMaterial({ map: brdTex, transparent: true, toneMapped: false })
  );
  scene.add(consoleMesh, boardMesh);

  const fade = new THREE.Mesh(
    new THREE.SphereGeometry(0.4, 12, 8),
    new THREE.MeshBasicMaterial({ color: 0x0b1528, transparent: true, opacity: 0, side: THREE.BackSide, depthWrite: false })
  );
  camera.add(fade);

  const comfort = createVRComfort({
    rig,
    snapAngleDeg: 30,
    viewpoints: [
      { id: "table", label: "Table", position: [0, 0, 0], yawDeg: 0 },
      { id: "earth", label: "Earth", position: [0, 0, 0], yawDeg: 0 },
      { id: "side", label: "Side", position: [0, 0, -0.35], yawDeg: 90 }
    ]
  });

  let vrInput = null;
  let hoverId = null;
  let hudDirty = true;
  let grabbing = false;
  let panelVisible = true;
  let lastHud = 0;
  let particleScale = 1;
  const frameMs = [];
  const viewpoints = ["table", "earth", "side"];

  function placeHud() {
    const Oy = pedestalY(state);
    diorama.position.set(0, Oy, -0.95);
    consoleMesh.position.set(0.68, Oy + 0.08, -0.58);
    consoleMesh.rotation.y = -Math.PI / 6;
    boardMesh.position.set(-0.72, Oy + 0.22, -1.25);
    boardMesh.rotation.y = Math.PI / 8;
    sun.position.set(-6.5, 0, 0);
  }

  function syncMoon() {
    const i = P.currentInclinationDeg(state);
    const p = P.moonOrbitPosition(state.thetaDeg, state.nodeAngleDeg, i, 0.48);
    moon.position.set(p.x, p.y, p.z);
    const earthWorld = new THREE.Vector3();
    earth.getWorldPosition(earthWorld);
    moon.lookAt(earthWorld);
    orbit.rotation.z = THREE.MathUtils.degToRad(i);
    const n1 = P.moonOrbitPosition(state.nodeAngleDeg, state.nodeAngleDeg, i, 0.48);
    const n2 = P.moonOrbitPosition(state.nodeAngleDeg + 180, state.nodeAngleDeg, i, 0.48);
    nodeA.position.set(n1.x, n1.y, n1.z);
    nodeD.position.set(n2.x, n2.y, n2.z);
    rays.visible = !!state.showSunlight;
    umbra.visible = !!state.showShadowCone;
    penumbra.visible = !!state.showShadowCone;
    rays.count = Math.max(3, Math.round(7 * particleScale));
  }

  function boardValues() {
    const phase = P.phaseForAngle(state.thetaDeg);
    const k = P.illuminatedFraction(state.thetaDeg);
    const ecl = P.eclipseStatus(state.thetaDeg, state.nodeAngleDeg, P.currentInclinationDeg(state));
    const z = P.moonEclipticZKm(state.thetaDeg, state.nodeAngleDeg, P.currentInclinationDeg(state));
    return {
      phase: phase.name + (P.isWaxing(state.thetaDeg) ? "  waxing" : "  waning"),
      lit: "Illuminated " + (k * 100).toFixed(1) + "%",
      theta: "theta = " + P.norm360(state.thetaDeg).toFixed(1) + " deg",
      day: "Day " + P.cycleDay(state.thetaDeg).toFixed(2) + " / 29.53 d",
      eclipse: ecl === "umbra" ? "LUNAR ECLIPSE: IN UMBRA" : "Clear of Shadow",
      eqk: "k = (1 - cos theta) / 2 = " + k.toFixed(3),
      eqp: "P_syn = 29.53 d   P_sid = 27.32 d   i = 5.145 deg",
      eqz: "z_M = " + z.toFixed(0) + " km   R_u = 4620 km",
      scale: state.viewpoint === "earth"
        ? "MOON ANGULAR SIZE MAGNIFIED 4x (True = 0.52 deg)."
        : (state.tiltExaggerated
          ? "ORBIT TILT EXAGGERATED 3x (True tilt = 5.145 deg)."
          : "NOT TO SCALE")
    };
  }

  function redrawHud() {
    drawPanel(conCv, L.consoleLayout(state), hoverId, null);
    drawPanel(brdCv, L.boardLayout(state), null, boardValues());
    conTex.needsUpdate = true;
    brdTex.needsUpdate = true;
    hudDirty = false;
  }

  function applyAction(id, uv) {
    if (!id) return;
    if (id === "play") state.playing = !state.playing;
    else if (id === "view") {
      const i = viewpoints.indexOf(state.viewpoint);
      state.viewpoint = viewpoints[(i + 1) % viewpoints.length];
      comfort.setViewpoint(state.viewpoint);
    } else if (id === "recenter") {
      const headY = camera.position.y || 1.2;
      diorama.position.y = Math.max(0.90, Math.min(1.35, headY - 0.18));
    } else if (id.startsWith("phase:")) {
      state.thetaDeg = Number(id.slice(6));
      state.playing = false;
    } else if (id === "sun") state.showSunlight = !state.showSunlight;
    else if (id === "shadow") state.showShadowCone = !state.showShadowCone;
    else if (id === "tilt") state.tiltExaggerated = !state.tiltExaggerated;
    else if (id === "eq") state.showEquations = !state.showEquations;
    else if (id === "node" && uv) {
      const layout = L.consoleLayout(state);
      const rail = layout.items.find((x) => x.id === "node").rect;
      const t = Math.max(0, Math.min(1, (uv.x * L.CON_W - rail.x) / rail.w));
      state.nodeAngleDeg = t * 360;
    }
    hudDirty = true;
  }

  function hitPanel(ray) {
    if (!vrInput) return null;
    const hits = vrInput.hitTest(ray, [consoleMesh]);
    if (!hits.length || !hits[0].uv) return null;
    const layout = L.consoleLayout(state);
    const x = hits[0].uv.x * L.CON_W;
    const y = (1 - hits[0].uv.y) * L.CON_H;
    return { item: L.hitTest(layout, x, y), uv: hits[0].uv };
  }

  function onSelect(ray) {
    const moonHits = vrInput ? vrInput.hitTest(ray, [moonGrab, moon]) : [];
    if (moonHits.length) {
      grabbing = true;
      state.playing = false;
      return;
    }
    const panel = hitPanel(ray);
    if (panel && panel.item) applyAction(panel.item.id, panel.uv);
  }

  function dragMoon(ray) {
    const origin = ray.origin;
    const dir = ray.dir;
    const planeY = diorama.position.y;
    if (Math.abs(dir.y) < 1e-4) return;
    const t = (planeY - origin.y) / dir.y;
    if (t < 0) return;
    const hx = origin.x + dir.x * t - diorama.position.x;
    const hz = origin.z + dir.z * t - diorama.position.z;
    state.thetaDeg = P.norm360(P.radToDeg(Math.atan2(-hz, -hx)));
    hudDirty = true;
  }

  const session = createVRSession({
    renderer,
    onBuildRig: () => {
      vrInput = new VRInput(THREE, renderer, rig, {
        onSelectStart: (i, ray) => onSelect(ray),
        onSelectEnd: () => { grabbing = false; },
        onThumbstick: (i, axes) => {
          const handed = vrInput.ctrl[i] && vrInput.ctrl[i].source && vrInput.ctrl[i].source.handedness;
          if (handed === "right" || i === 1) {
            comfort.processThumbstick(axes.x);
            if (axes.y > 0.7) {
              const idx = viewpoints.indexOf(state.viewpoint);
              state.viewpoint = viewpoints[(idx + 1) % viewpoints.length];
              comfort.setViewpoint(state.viewpoint);
              hudDirty = true;
            } else if (axes.y < -0.7) {
              state.viewpoint = "table";
              comfort.setViewpoint("table");
              hudDirty = true;
            }
          } else if (Math.abs(axes.x) > 0.2) {
            state.thetaDeg = P.norm360(state.thetaDeg + axes.x * 45 * 0.016);
            state.playing = false;
            hudDirty = true;
          }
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

  function frame(now) {
    const t0 = performance.now();
    const dt = 0.016;
    if (state.playing) {
      state.thetaDeg = P.norm360(state.thetaDeg + state.speedDaysPerSec * dt * (360 / P.SYNODIC_DAYS));
      hudDirty = true;
    }
    if (grabbing && vrInput) {
      for (let i = 0; i < vrInput.ctrl.length; i++) {
        if (vrInput.ctrl[i].selecting) dragMoon(vrInput.rayOf(i));
      }
    }
    if (vrInput) {
      vrInput.update(dt);
      for (const st of vrInput.ctrl) {
        const gp = st.source && st.source.gamepad;
        if (gp && gp.buttons && gp.buttons[4] && gp.buttons[4].pressed) {
          const headY = camera.position.y || 1.2;
          diorama.position.y = Math.max(0.90, Math.min(1.35, headY - 0.18));
        }
      }
    }
    placeHud();
    syncMoon();
    if (hudDirty || now - lastHud > 100) {
      redrawHud();
      lastHud = now;
    }
    renderer.render(scene, camera);
    const ms = performance.now() - t0;
    frameMs.push(ms);
    if (frameMs.length > 30) frameMs.shift();
    const avg = frameMs.reduce((a, b) => a + b, 0) / frameMs.length;
    particleScale = avg > 11 ? 0.5 : 1;
  }

  placeHud();
  syncMoon();
  redrawHud();
  if (sim) {
    camera.position.set(0, 1.70, 0.95);
    camera.lookAt(0, 1.05, -0.95);
  }
  renderer.setAnimationLoop(frame);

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
  window.__moonVr = RT;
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
