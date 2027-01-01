// Meta Quest 3S WebXR scene for #33 Waves & Interference (/study-waves).
import * as THREE from "../../vendor/three/three.module.min.js";
import {
  VR_HUD_PALETTE,
  createVRSession,
  VRInput,
  createVRPanel,
  createVRComfort,
} from "../../shared/vr-kit/index.js";
import {
  MODES,
  RIPPLE_SPEED,
  SINGLE_SLIT_WIDTH,
  STRING_MU,
  WAVE_STYLES,
  LONGITUDINAL_COLS,
  LONGITUDINAL_ROWS,
  BENCH_LENGTH_M,
  RIPPLE_MAX_HEIGHT_M,
  SEATED_CENTER_Y,
  STANDING_CENTER_Y,
  CENTER_Z,
  SELF_CHECK_LEVELS,
  WV_VIEWPOINTS,
  benchForMode,
  computeLongitudinalBeadPositions,
  createWavesVRState,
  getWavesTelemetry,
  travelling,
  wavelength,
  pulseOnString,
  twoPulses,
  standing,
  stringSpeed,
  nodePositions,
  rippleHeight,
  slitIntensity,
  wavelengthRGB,
} from "./wv-vr-core.js";

export function mountWavesVR({ search = "", xrsim = false } = {}) {
  const state = createWavesVRState({ search });

  const container = document.createElement("div");
  container.className = "vr-preview-overlay";
  container.style.cssText = xrsim
    ? "position:fixed;inset:0;z-index:9990;background:#060A14;"
    : "position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;overflow:hidden;";
  document.body.appendChild(container);

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(xrsim ? window.innerWidth : 640, xrsim ? window.innerHeight : 480);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x060a14);

  const rig = new THREE.Group();
  scene.add(rig);

  const camera = new THREE.PerspectiveCamera(
    60,
    (xrsim ? window.innerWidth : 640) / (xrsim ? window.innerHeight : 480),
    0.05,
    60
  );
  camera.position.set(0.08, 1.38, 0.68);
  camera.lookAt(0.14, SEATED_CENTER_Y + 0.16, CENTER_Z);
  rig.add(camera);

  scene.add(new THREE.AmbientLight(0xdce7f5, 0.78));
  const dirLight = new THREE.DirectionalLight(0xfff4dc, 1.0);
  dirLight.position.set(1.8, 2.5, 2.0);
  scene.add(dirLight);

  const dioramaRoot = new THREE.Group();
  dioramaRoot.position.set(0, SEATED_CENTER_Y, CENTER_Z);
  scene.add(dioramaRoot);

  // Shared tabletop slab
  const tableMesh = new THREE.Mesh(
    new THREE.BoxGeometry(1.06, 0.04, 0.48),
    new THREE.MeshStandardMaterial({ color: 0x162033, roughness: 0.88 })
  );
  tableMesh.position.y = -0.025;
  dioramaRoot.add(tableMesh);

  // ================= BENCH A: Wave Bench (basics, reflect, superpose, standing, sandbox) =================
  const benchA = new THREE.Group();
  dioramaRoot.add(benchA);

  const SEG_COUNT = 160;
  function makeCurveLine(colorHex, dashed) {
    const pos = new Float32Array(SEG_COUNT * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const mat = dashed
      ? new THREE.LineDashedMaterial({ color: colorHex, dashSize: 0.02, gapSize: 0.015 })
      : new THREE.LineBasicMaterial({ color: colorHex });
    const line = new THREE.Line(geo, mat);
    return { line, geo, pos };
  }

  const wave1Line = makeCurveLine(WAVE_STYLES.wave1.hex, false);  // Cyan solid
  const wave2Line = makeCurveLine(WAVE_STYLES.wave2.hex, true);   // Gold dashed
  const sumLine = makeCurveLine(WAVE_STYLES.sum.hex, false);      // Ice Cyan sum
  benchA.add(wave1Line.line, wave2Line.line, sumLine.line);

  // Marked bead on transverse wave
  const markedBead = new THREE.Mesh(
    new THREE.SphereGeometry(0.014, 14, 10),
    new THREE.MeshBasicMaterial({ color: WAVE_STYLES.sum.hex })
  );
  benchA.add(markedBead);

  // Standing-wave node markers (instanced rings, up to 7)
  const nodeRingGeo = new THREE.TorusGeometry(0.014, 0.003, 8, 16);
  const nodeRings = new THREE.InstancedMesh(
    nodeRingGeo,
    new THREE.MeshBasicMaterial({ color: WAVE_STYLES.node.hex }),
    7
  );
  benchA.add(nodeRings);

  // Longitudinal instanced beads (70 x 5 = 350 beads, 1 draw call)
  const beadCount = LONGITUDINAL_COLS * LONGITUDINAL_ROWS;
  const beadMesh = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.0045, 8, 6),
    new THREE.MeshBasicMaterial({ color: WAVE_STYLES.wave1.hex }),
    beadCount
  );
  benchA.add(beadMesh);

  // ================= BENCH B: Two-Source Interference Table (ripple) =================
  const benchB = new THREE.Group();
  dioramaRoot.add(benchB);

  const trayW = 0.50;
  const trayH = 0.34;
  const waterGeo = new THREE.PlaneGeometry(trayW, trayH, 95, 63); // 96x64 vertices
  waterGeo.rotateX(-Math.PI / 2);
  const waterVertCount = waterGeo.attributes.position.count;
  const waterColors = new Float32Array(waterVertCount * 3);
  waterGeo.setAttribute("color", new THREE.BufferAttribute(waterColors, 3));
  const waterMesh = new THREE.Mesh(
    waterGeo,
    new THREE.MeshBasicMaterial({ vertexColors: true })
  );
  waterMesh.position.y = 0.02;
  benchB.add(waterMesh);

  // Draggable probe ring + r1/r2 path lines
  const probeRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.016, 0.004, 8, 16),
    new THREE.MeshBasicMaterial({ color: 0xf0e442 })
  );
  probeRing.rotation.x = Math.PI / 2;
  benchB.add(probeRing);

  const rLinesGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(), new THREE.Vector3(),
    new THREE.Vector3(), new THREE.Vector3(),
  ]);
  const rLines = new THREE.LineSegments(rLinesGeo, new THREE.LineBasicMaterial({ color: 0x7ce8e0 }));
  benchB.add(rLines);

  // ================= BENCH C: Light & Sound Bench (slit, beats, doppler) =================
  const benchC = new THREE.Group();
  dioramaRoot.add(benchC);

  // Slit vertical screen with 256x4 luminance fringe texture
  const fringeCanvas = document.createElement("canvas");
  fringeCanvas.width = 256;
  fringeCanvas.height = 4;
  const fringeCtx = fringeCanvas.getContext("2d");
  const fringeTex = new THREE.CanvasTexture(fringeCanvas);
  fringeTex.colorSpace = THREE.SRGBColorSpace;
  const screenMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.48, 0.24),
    new THREE.MeshBasicMaterial({ map: fringeTex })
  );
  screenMesh.position.set(0, 0.16, -0.10);
  benchC.add(screenMesh);

  // Doppler instanced wavefront rings (up to 24 rings, 1 draw call)
  const DOPPLER_MAX_RINGS = 24;
  const dopplerRings = new THREE.InstancedMesh(
    new THREE.TorusGeometry(0.08, 0.003, 6, 32),
    new THREE.MeshBasicMaterial({ color: WAVE_STYLES.wave1.hex }),
    DOPPLER_MAX_RINGS
  );
  dopplerRings.rotation.x = Math.PI / 2;
  dopplerRings.position.y = 0.08;
  benchC.add(dopplerRings);

  // Beats two tuning fork bars
  const forkMat1 = new THREE.MeshStandardMaterial({ color: WAVE_STYLES.wave1.hex, roughness: 0.4 });
  const forkMat2 = new THREE.MeshStandardMaterial({ color: WAVE_STYLES.wave2.hex, roughness: 0.4 });
  const fork1 = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.18, 10), forkMat1);
  fork1.position.set(-0.16, 0.10, 0);
  const fork2 = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.18, 10), forkMat2);
  fork2.position.set(0.16, 0.10, 0);
  benchC.add(fork1, fork2);

  const dummy = new THREE.Object3D();

  function updateFringeTexture() {
    if (!fringeCtx) return;
    const s = state.sim;
    const lam = s.lambdaNm * 1e-9;
    const d = s.slitD * 1e-3;
    const L = s.screenL;
    const [rC, gC, bC] = wavelengthRGB(s.lambdaNm);
    for (let px = 0; px < 256; px++) {
      const yScreen = ((px / 255) - 0.5) * 0.12; // 12 cm screen
      const theta = Math.atan2(yScreen, L);
      const I = slitIntensity(theta, { lambda: lam, d, a: SINGLE_SLIT_WIDTH, slits: s.slits });
      const lum = Math.max(0.06, Math.min(1, I));
      const rr = Math.round(lum * (0.4 * rC + 0.6 * 235));
      const gg = Math.round(lum * (0.4 * gC + 0.6 * 245));
      const bb = Math.round(lum * (0.4 * bC + 0.6 * 255));
      fringeCtx.fillStyle = "rgb(" + rr + "," + gg + "," + bb + ")";
      fringeCtx.fillRect(px, 0, 1, 4);
    }
    fringeTex.needsUpdate = true;
  }

  function updateBenches() {
    const activeBench = benchForMode(state.mode);
    benchA.visible = activeBench === "A";
    benchB.visible = activeBench === "B";
    benchC.visible = activeBench === "C";

    const s = state.sim;
    const t = state.time;

    if (activeBench === "A") {
      const isLong = state.mode === "basics" && s.kind === "longitudinal";
      beadMesh.visible = isLong;
      wave1Line.line.visible = !isLong;
      wave2Line.line.visible = state.mode === "superpose" || state.mode === "sandbox";
      sumLine.line.visible = state.mode === "superpose" || state.mode === "sandbox";
      markedBead.visible = state.mode === "basics" && !isLong;
      nodeRings.visible = state.mode === "standing";

      if (isLong) {
        const res = computeLongitudinalBeadPositions(t, { amp: s.amp, freq: s.freq, speed: s.speed });
        let idx = 0;
        for (let row = 0; row < LONGITUDINAL_ROWS; row++) {
          const yRow = 0.08 + (row - 2) * 0.025;
          for (let col = 0; col < LONGITUDINAL_COLS; col++) {
            dummy.position.set(res.positions[col], yRow, 0);
            dummy.rotation.set(0, 0, 0);
            dummy.scale.set(1, 1, 1);
            dummy.updateMatrix();
            beadMesh.setMatrixAt(idx++, dummy.matrix);
          }
        }
        beadMesh.instanceMatrix.needsUpdate = true;
      } else {
        const yBase = 0.14;
        for (let i = 0; i < SEG_COUNT; i++) {
          const frac = i / (SEG_COUNT - 1);
          const xWorld = -BENCH_LENGTH_M * 0.5 + frac * BENCH_LENGTH_M;
          let y1 = 0;
          let y2 = 0;
          let ySum = 0;
          if (state.mode === "basics") {
            const lam = wavelength(s.speed, s.freq);
            y1 = travelling(frac * 4.0, t, { A: s.amp * 0.015, lambda: lam, f: s.freq, dir: 1 });
          } else if (state.mode === "reflect") {
            y1 = pulseOnString(frac, t % 2.5, {
              A: 0.08,
              w: s.pulseWidth * 0.01,
              v: s.pulseSpeed,
              L: 1.0,
              x0: 0.2,
              end: s.end,
            });
          } else if (state.mode === "superpose") {
            const A1 = 0.05;
            const A2 = (s.side === "same" ? 1 : -1) * s.amp2 * 0.025;
            const tp = twoPulses(frac, t % 2.0, { A1, A2, w: 0.08, v: s.pulseSpeed, L: 1.0 });
            y1 = tp.y1;
            y2 = tp.y2;
            ySum = tp.sum;
          } else if (state.mode === "standing") {
            const v = stringSpeed(s.tension, STRING_MU);
            y1 = standing(frac * s.length, t * 0.05, { A: 0.045, n: s.n, L: s.length, v });
          } else if (state.mode === "sandbox") {
            const lam1 = wavelength(s.boxV, s.f1);
            const lam2 = wavelength(s.boxV, s.f2);
            y1 = travelling(frac * 4.0, t, { A: s.a1 * 0.02, lambda: lam1, f: s.f1, dir: s.dir1 });
            y2 = travelling(frac * 4.0, t, { A: s.a2 * 0.02, lambda: lam2, f: s.f2, dir: s.dir2 });
            ySum = y1 + y2;
          }
          wave1Line.pos[i * 3] = xWorld;
          wave1Line.pos[i * 3 + 1] = yBase + y1;
          wave1Line.pos[i * 3 + 2] = 0;

          wave2Line.pos[i * 3] = xWorld;
          wave2Line.pos[i * 3 + 1] = yBase + y2;
          wave2Line.pos[i * 3 + 2] = -0.02;

          sumLine.pos[i * 3] = xWorld;
          sumLine.pos[i * 3 + 1] = yBase + 0.09 + ySum;
          sumLine.pos[i * 3 + 2] = 0.02;
        }
        wave1Line.geo.attributes.position.needsUpdate = true;
        if (wave2Line.line.visible) {
          wave2Line.geo.attributes.position.needsUpdate = true;
          wave2Line.line.computeLineDistances();
        }
        if (sumLine.line.visible) {
          sumLine.geo.attributes.position.needsUpdate = true;
        }

        if (markedBead.visible) {
          const midIdx = Math.floor(SEG_COUNT * 0.5);
          markedBead.position.set(wave1Line.pos[midIdx * 3], wave1Line.pos[midIdx * 3 + 1], 0.01);
        }

        if (nodeRings.visible) {
          const nodes = nodePositions(s.n, s.length);
          for (let k = 0; k < 7; k++) {
            if (k < nodes.length) {
              const frac = nodes[k] / s.length;
              dummy.position.set(-BENCH_LENGTH_M * 0.5 + frac * BENCH_LENGTH_M, yBase, 0);
              dummy.scale.set(1, 1, 1);
            } else {
              dummy.scale.set(0, 0, 0);
            }
            dummy.updateMatrix();
            nodeRings.setMatrixAt(k, dummy.matrix);
          }
          nodeRings.instanceMatrix.needsUpdate = true;
        }
      }
    } else if (activeBench === "B") {
      // Ripple water mesh (96x64, <= 4 mm height, single-hue luminance ramp)
      const lam = wavelength(RIPPLE_SPEED, s.rippleF);
      const dM = s.sep / 100;
      const sources = [
        [0, -dM * 0.5],
        [0, dM * 0.5],
      ];
      const posAttr = waterGeo.attributes.position;
      const colAttr = waterGeo.attributes.color;
      const slowT = t * 0.25; // 4x slower per desktop parity
      for (let i = 0; i < waterVertCount; i++) {
        const vx = posAttr.getX(i); // -0.25..0.25
        const vz = posAttr.getZ(i); // -0.17..0.17
        const px = vx + trayW * 0.5;
        const py = vz;
        const hNorm = Math.max(-1, Math.min(1, rippleHeight(px, py, slowT, sources, lam, s.rippleF) * 0.6));
        posAttr.setY(i, hNorm * RIPPLE_MAX_HEIGHT_M);
        const lum = 0.5 + 0.45 * hNorm; // single-hue dark navy -> pale ice cyan
        colAttr.setXYZ(i, lum * 0.48, lum * 0.85, lum * 1.0);
      }
      posAttr.needsUpdate = true;
      colAttr.needsUpdate = true;

      const probeX = s.probe.x - trayW * 0.5;
      const probeZ = s.probe.y;
      probeRing.position.set(probeX, 0.032, probeZ);
      rLinesGeo.setFromPoints([
        new THREE.Vector3(-trayW * 0.5, 0.032, -dM * 0.5),
        new THREE.Vector3(probeX, 0.032, probeZ),
        new THREE.Vector3(-trayW * 0.5, 0.032, dM * 0.5),
        new THREE.Vector3(probeX, 0.032, probeZ),
      ]);
    } else if (activeBench === "C") {
      screenMesh.visible = state.mode === "slit";
      dopplerRings.visible = state.mode === "doppler";
      fork1.visible = state.mode === "beats";
      fork2.visible = state.mode === "beats";

      if (state.mode === "slit") {
        updateFringeTexture();
      } else if (state.mode === "doppler") {
        const vNorm = s.srcSpeed / 343;
        for (let i = 0; i < DOPPLER_MAX_RINGS; i++) {
          const age = ((t * 0.6 + i / DOPPLER_MAX_RINGS) % 1);
          const radiusScale = 0.1 + age * 2.6;
          const emitX = -0.22 + (1 - age) * vNorm * 0.25;
          dummy.position.set(emitX, 0, 0);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(radiusScale, radiusScale, 1);
          dummy.updateMatrix();
          dopplerRings.setMatrixAt(i, dummy.matrix);
        }
        dopplerRings.instanceMatrix.needsUpdate = true;
      } else if (state.mode === "beats") {
        const vib1 = Math.sin(t * 18) * 0.008;
        const vib2 = Math.sin(t * (18 + s.beatDf * 0.4)) * 0.008;
        fork1.position.x = -0.16 + vib1;
        fork2.position.x = 0.16 + vib2;
      }
    }
  }

  const comfort = createVRComfort({
    rig,
    viewpoints: WV_VIEWPOINTS,
    initialViewpointId: "oblique",
  });

  function buildConsoleButtons() {
    const cur = state.mode;
    return [
      { id: "mode_basics", label: "Basics", active: cur === "basics" },
      { id: "mode_reflect", label: "Reflect", active: cur === "reflect" },
      { id: "mode_superpose", label: "Superpose", active: cur === "superpose" },
      { id: "mode_standing", label: "Standing", active: cur === "standing" },
      { id: "mode_ripple", label: "Ripple", active: cur === "ripple" },
      { id: "mode_slit", label: "Double Slit", active: cur === "slit" },
      { id: "mode_beats", label: "Beats", active: cur === "beats" },
      { id: "mode_doppler", label: "Doppler", active: cur === "doppler" },
      { id: "mode_sandbox", label: "Sandbox", active: cur === "sandbox" },
      { id: "kind_toggle", label: state.sim.kind === "transverse" ? "Longitudinal" : "Transverse" },
      { id: "exit_vr", label: "Exit VR", colSpan: 2, variant: "danger" },
    ];
  }

  // 1024 x 960 console: 5 rows of 112px buttons -> generous bottom padding, zero clipping.
  const WV_PALETTE = Object.freeze({ ...VR_HUD_PALETTE, panelBg: "#131B26", panelSurface: "#1C2736", panelBorder: "#56B4E9", textPrimary: "#F4EFE6", textMuted: "#B9C4D4", textOnAccent: "#0B1018", active: "#E6A82E", activeText: "#0B1018", hover: "#253447", danger: "#D55E00" });
  const consolePanel = createVRPanel({
    palette: WV_PALETTE,
    THREE,
    title: "Waves & Interference",
    width: 1024,
    height: 1080,
    worldWidth: 0.86,
    fontPx: 56,
    titleFontPx: 72,
    buttonHeight: 112,
    columns: 2,
    buttons: buildConsoleButtons(),
  });
  consolePanel.mesh.position.set(1.16, SEATED_CENTER_Y + 0.08, -0.84);
  consolePanel.mesh.rotation.set(-0.08, -0.34, 0);
  consolePanel.render();
  scene.add(consolePanel.mesh);


  function toPanelReadouts(lines) {
    return lines.map((line, idx) => {
      const sep = line.indexOf(":");
      if (sep > 0 && sep < 28) {
        return { id: "r" + idx, label: line.slice(0, sep).trim(), value: line.slice(sep + 1).trim() };
      }
      return { id: "r" + idx, label: line, value: "" };
    });
  }

  const telemetryPanel = createVRPanel({
    palette: WV_PALETTE,
    THREE,
    title: "Waves & Interference Telemetry",
    width: 2048,
    height: 640,
    worldWidth: 1.74,
    fontPx: 56,
    titleFontPx: 72,
    buttonHeight: 112,
    columns: 1,
    readouts: toPanelReadouts(getWavesTelemetry(state).readouts),
    palette: VR_HUD_PALETTE,
  });
  telemetryPanel.mesh.position.set(-0.16, 1.54, -1.78);
  telemetryPanel.render();
  scene.add(telemetryPanel.mesh);

  function refreshHUD() {
    const tel = getWavesTelemetry(state);
    telemetryPanel.setTitle(tel.title);
    telemetryPanel.setReadouts(toPanelReadouts(tel.readouts));
    telemetryPanel.render();
    consolePanel.setButtons(buildConsoleButtons());
    consolePanel.render();
    updateBenches();
  }

  function applyStandingPose() {
    const y = state.standing ? STANDING_CENTER_Y : SEATED_CENTER_Y;
    dioramaRoot.position.y = y;
    consolePanel.mesh.position.y = y + 0.04;
    telemetryPanel.mesh.position.y = state.standing ? 1.96 : 1.66;
  }

  function handleAction(id) {
    if (id.startsWith("mode_")) {
      const m = id.slice(5);
      if (MODES.includes(m)) state.mode = m;
    } else if (id === "exit_vr") {
      const sess = renderer.xr.getSession();
      if (sess) { sess.end().catch(() => {}); }
      else {
        const q = new URLSearchParams(window.location.search);
        q.delete("xrsim");
        const qs = q.toString();
        window.location.href = window.location.pathname + (qs ? "?" + qs : "");
      }
      return;
    } else if (id === "kind_toggle") {
      state.mode = "basics";
      state.sim.kind = state.sim.kind === "transverse" ? "longitudinal" : "transverse";
    } else if (id === "viewpoint") {
      comfort.nextViewpoint();
    } else if (id === "self_check") {
      const idx = (SELF_CHECK_LEVELS.indexOf(state.selfCheck) + 1) % SELF_CHECK_LEVELS.length;
      state.selfCheck = SELF_CHECK_LEVELS[idx];
    }
    refreshHUD();
  }

  let vrInput = null;
  const sessionController = createVRSession({
    renderer,
    onBuildRig: () => {
      vrInput = new VRInput(THREE, renderer, rig, {
        onThumbstick: (index, axes) => {
          if (index === 1) {
            comfort.processThumbstick(axes.x);
          } else if (index === 0 && Math.abs(axes.y) > 0.5) {
            state.timeScale = Math.max(0.25, Math.min(1.0, state.timeScale + Math.sign(-axes.y) * 0.1));
          }
        },
        onSecondaryButton: (index) => {
          if (index === 0) {
            state.standing = !state.standing;
            applyStandingPose();
          } else {
            comfort.nextViewpoint();
          }
        },
        onSelectStart: (_index, ray) => {
          if (!vrInput) return;
          const hits = vrInput.hitTest(ray, [consolePanel.mesh]);
          if (hits.length && hits[0].uv) {
            const btn = consolePanel.hitTestUV(hits[0].uv.x, hits[0].uv.y);
            if (btn) handleAction(btn.id);
          }
        },
      });
    },
    onSessionStart: () => {
      container.style.cssText = "position:fixed;inset:0;z-index:9990;background:#060A14;";
      hook.active = true;
    },
    onSessionEnd: () => {
      hook.active = false;
      if (!xrsim) {
        container.style.cssText = "position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;overflow:hidden;";
      }
    },
  });

  // Preview only: pull the preview camera back along its view direction until both panels fit inside
  // 0.96 of the frame, as Vectors does in frameXrsimPreview(). Headset placement is unchanged.
  const previewCamHome = camera.position.clone();
  const previewCorner = new THREE.Vector3();
  const previewBack = new THREE.Vector3();
  function previewPanelFits(mesh, margin = 0.96) {
    mesh.updateWorldMatrix(true, false);
    camera.updateWorldMatrix(true, false);
    const pos = mesh.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      previewCorner.fromBufferAttribute(pos, i);
      mesh.localToWorld(previewCorner);
      previewCorner.project(camera);
      if (previewCorner.z > 1 || Math.abs(previewCorner.x) > margin || Math.abs(previewCorner.y) > margin) return false;
    }
    return true;
  }
  function setPreviewDolly(dist) {
    camera.position.copy(previewCamHome);
    camera.getWorldDirection(previewBack);
    camera.position.addScaledVector(previewBack, -dist);
    camera.updateWorldMatrix(true, false);
  }
  function frameXrsimPreview() {
    if (!xrsim) return;
    const w = window.innerWidth;
    const h = Math.max(1, window.innerHeight);
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    setPreviewDolly(0);
    if (previewPanelFits(consolePanel.mesh) && previewPanelFits(telemetryPanel.mesh)) return;
    let lo = 0;
    let hi = 0.5;
    while (hi < 8) {
      setPreviewDolly(hi);
      if (previewPanelFits(consolePanel.mesh) && previewPanelFits(telemetryPanel.mesh)) break;
      hi *= 1.6;
    }
    for (let i = 0; i < 14; i++) {
      const mid = (lo + hi) / 2;
      setPreviewDolly(mid);
      if (previewPanelFits(consolePanel.mesh) && previewPanelFits(telemetryPanel.mesh)) hi = mid;
      else lo = mid;
    }
    setPreviewDolly(hi);
  }
  if (xrsim) {
    frameXrsimPreview();
    window.addEventListener("resize", () => frameXrsimPreview());
  }

  updateBenches();
  let lastT = performance.now();

  renderer.setAnimationLoop((now) => {
    const dt = Math.min(0.1, Math.max(0, (now - lastT) / 1000));
    lastT = now;
    if (vrInput) vrInput.update(dt);
    if (!state.paused) state.time += dt * state.timeScale;
    updateBenches();
    renderer.render(scene, camera);
  });

  const hook = {
    module: "waves",
    ready: true,
    active: xrsim,
    xrsim,
    state,
    pressButton: (id) => handleAction(id),
    snapshot: () => ({
      state: { ...state, sim: { ...state.sim } },
      telemetry: getWavesTelemetry(state),
      budget: {
        drawCalls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
      },
    }),
    getBudget: () => ({
      drawCalls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
    }),
    sessionController,
  };

  window.__wavesVR = hook;
  window.__wavesInterferenceVR = hook;

  return hook;
}
