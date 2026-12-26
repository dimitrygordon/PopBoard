// Three.js r170 Curved Wrap-Around WebXR Gallery Scene for PopBoard NASA Space Image Visualizer.
// Supports Dark Obsidian Cosmic Gallery, Class Passthrough (immersive-ar), Compare Mode (off/side/wipe/overlay),
// zoom/pan inspection, desktop mouse/keyboard controls, ?xrsim=1 deterministic preview, and fallback ladder.

import * as THREE from "../vendor/three/three.module.min.js";
import { FRAME_PARAMS } from "./nasa-tokens.js";
import {
  EYE_HEIGHT_M,
  computePanelLayout,
  buildCurvedCanvasGeometry,
  computeSideBySideOffsets,
  computeZoomUV,
} from "./nasa-geom.js";
import { NasaTextureManager } from "./nasa-textures.js";
import { createVRPanel, VRInput, VR_HUD_PALETTE } from "../shared/vr-kit/index.js";

const COMPARE_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

// Single / Wipe / Overlay shader with smooth zoom/pan UV transform and 300ms crossfade support.
// No tone mapping applied so authentic NASA image luminance and colors stay true.
const COMPARE_FRAG = /* glsl */ `
  uniform sampler2D uTexA;
  uniform sampler2D uTexB;
  uniform int uMode;       // 0 = single A, 1 = wipe A/B, 2 = overlay A+B
  uniform float uWipe;     // 0.05..0.95
  uniform float uOverlay;  // 0..1
  uniform float uZoom;     // 1..8
  uniform vec2 uPan;       // clamped pan offset
  uniform float uHasB;
  varying vec2 vUv;

  vec2 zoomedUv(vec2 uv) {
    return (uv - vec2(0.5)) / uZoom + vec2(0.5) + uPan;
  }

  void main() {
    vec2 uv = zoomedUv(vUv);
    vec4 colA = texture2D(uTexA, uv);
    if (uMode == 0 || uHasB < 0.5) {
      gl_FragColor = vec4(colA.rgb, 1.0);
      return;
    }
    vec4 colB = texture2D(uTexB, uv);
    if (uMode == 1) {
      float edge = abs(vUv.x - uWipe);
      vec3 base = vUv.x < uWipe ? colA.rgb : colB.rgb;
      // Ivory rim divider line (2LEO brief 5.4, colorblind-safe)
      float line = 1.0 - smoothstep(0.0016, 0.0038, edge);
      vec3 finalCol = mix(base, vec3(0.918, 0.984, 1.0), line);
      gl_FragColor = vec4(finalCol, 1.0);
      return;
    }
    vec3 blended = mix(colA.rgb, colB.rgb, uOverlay);
    gl_FragColor = vec4(blended, 1.0);
  }
`;

// 4-stop ivory-to-cyan additive glow around the rim (2LEO brief 3.3). One shader, no bloom pass.
function makeGlowMaterial(THREE) {
  const stops = FRAME_PARAMS.glowStops;
  const cols = stops.map((st) => new THREE.Color(st.color));
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    uniforms: {
      uHalf: { value: new THREE.Vector2(1, 1) },
      uGlowWidth: { value: FRAME_PARAMS.glowWidthM },
      uIntensity: { value: FRAME_PARAMS.glowIntensity },
      uPower: { value: FRAME_PARAMS.glowFalloffPower },
      uC0: { value: cols[0] }, uC1: { value: cols[1] }, uC2: { value: cols[2] }, uC3: { value: cols[3] },
      uA0: { value: stops[0].alpha }, uA1: { value: stops[1].alpha }, uA2: { value: stops[2].alpha }, uA3: { value: stops[3].alpha },
    },
    vertexShader: /* glsl */ `
      attribute vec2 aMeter;
      varying vec2 vM;
      void main() {
        vM = aMeter;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec2 uHalf;
      uniform float uGlowWidth;
      uniform float uIntensity;
      uniform float uPower;
      uniform vec3 uC0; uniform vec3 uC1; uniform vec3 uC2; uniform vec3 uC3;
      uniform float uA0; uniform float uA1; uniform float uA2; uniform float uA3;
      varying vec2 vM;
      void main() {
        // Distance outside the rim rectangle (the glow mesh extends uGlowWidth past it)
        vec2 q = abs(vM) - (uHalf - vec2(uGlowWidth));
        float outside = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
        if (outside <= 0.0) discard;
        float t = clamp(outside / uGlowWidth, 0.0, 1.0);
        vec3 col; float a;
        if (t < 0.35) { float f = t / 0.35; col = mix(uC0, uC1, f); a = mix(uA0, uA1, f); }
        else if (t < 0.70) { float f = (t - 0.35) / 0.35; col = mix(uC1, uC2, f); a = mix(uA1, uA2, f); }
        else { float f = (t - 0.70) / 0.30; col = mix(uC2, uC3, f); a = mix(uA2, uA3, f); }
        a *= pow(1.0 - t, max(0.0, uPower - 1.0) * 0.5);
        // Outer 10 percent fades to zero so the halo ends softly
        a *= 1.0 - smoothstep(0.9, 1.0, t);
        gl_FragColor = vec4(col, a * uIntensity);
      }
    `,
  });
}

function makeStarfield(count) {
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  let seed = 133742;
  const rng = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const cool = new THREE.Color(FRAME_PARAMS.starCoolHex);
  const warm = new THREE.Color(FRAME_PARAMS.starWarmHex);
  const R = FRAME_PARAMS.domeRadiusM - 1.5;
  for (let i = 0; i < count; i++) {
    const u = rng() * 2 - 1;
    const phi = rng() * Math.PI * 2;
    const q = Math.sqrt(Math.max(0, 1 - u * u));
    positions[i * 3] = R * q * Math.cos(phi);
    positions[i * 3 + 1] = R * u + EYE_HEIGHT_M;
    positions[i * 3 + 2] = R * q * Math.sin(phi);
    const c = rng() < FRAME_PARAMS.starWarmFraction ? warm : cool;
    const lum = 0.55 + rng() * 0.45;
    colors[i * 3] = c.r * lum;
    colors[i * 3 + 1] = c.g * lum;
    colors[i * 3 + 2] = c.b * lum;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  const mat = new THREE.PointsMaterial({
    size: FRAME_PARAMS.starSizePx,
    sizeAttenuation: false,
    vertexColors: true,
    transparent: true,
    opacity: FRAME_PARAMS.starOpacity,
    depthWrite: false,
    toneMapped: false,
  });
  const pts = new THREE.Points(geo, mat);
  pts.name = "nv-starfield";
  return pts;
}

// Vertical gradient dome: horizon #0A0F1A, mid #05080F, zenith #03050A (2LEO brief 2.1)
function makeDome() {
  const geo = new THREE.SphereGeometry(FRAME_PARAMS.domeRadiusM, 48, 32);
  const pos = geo.getAttribute("position");
  const colors = new Float32Array(pos.count * 3);
  const stops = FRAME_PARAMS.domeStops.map((st) => ({ at: st.at, c: new THREE.Color(st.color) }));
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const t = Math.min(1, Math.max(0, (pos.getY(i) / FRAME_PARAMS.domeRadiusM + 1) / 2));
    let a = stops[0];
    let b = stops[stops.length - 1];
    for (let k = 0; k < stops.length - 1; k++) {
      if (t >= stops[k].at && t <= stops[k + 1].at) { a = stops[k]; b = stops[k + 1]; break; }
    }
    const f = b.at > a.at ? (t - a.at) / (b.at - a.at) : 0;
    tmp.copy(a.c).lerp(b.c, f);
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, toneMapped: false, depthWrite: false });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = EYE_HEIGHT_M;
  mesh.name = "nv-dome";
  return mesh;
}

function makeFloor() {
  const geo = new THREE.CircleGeometry(FRAME_PARAMS.domeRadiusM - 2, 64);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({ color: FRAME_PARAMS.floorColorHex, toneMapped: false });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = 0;
  mesh.name = "nv-floor";
  return mesh;
}

function makeFloorPool() {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  const g = ctx.createRadialGradient(128, 128, 6, 128, 128, 126);
  g.addColorStop(0, "rgba(92, 225, 242, 1.0)");
  g.addColorStop(0.55, "rgba(92, 225, 242, 0.35)");
  g.addColorStop(1, "rgba(92, 225, 242, 0.0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const geo = new THREE.CircleGeometry(FRAME_PARAMS.floorPoolRadiusM, 48);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    opacity: FRAME_PARAMS.floorPoolOpacity,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(0, 0.006, -4.0);
  mesh.name = "nv-floor-pool";
  return mesh;
}


const NV_VR_PALETTE = Object.freeze({
  ...VR_HUD_PALETTE,
  panelBg: "#131B26",
  panelSurface: "#1C2736",
  panelBorder: "#56B4E9",
  textPrimary: "#F4EFE6",
  textMuted: "#B9C4D4",
  textOnAccent: "#0B1018",
  active: "#E6A82E",
  activeText: "#0B1018",
  hover: "#253447",
  danger: "#D55E00",
});

function sanitizeVrText(str) {
  return String(str || "").replace(/[\u2013\u2014]/g, "-").replace(/\s+/g, " ").trim();
}

function wrapCanvasText(ctx, text, maxWidth) {
  const clean = sanitizeVrText(text);
  if (!clean) return [""];
  const words = clean.split(" ");
  const lines = [];
  let line = "";
  for (const word of words) {
    const test = line ? line + " " + word : word;
    if (ctx.measureText(test).width <= maxWidth) {
      line = test;
    } else if (!line) {
      // Single word wider than maxWidth: break cleanly by character without ellipsis
      let chunk = "";
      for (const ch of word) {
        if (chunk && ctx.measureText(chunk + ch).width > maxWidth) {
          lines.push(chunk);
          chunk = ch;
        } else {
          chunk += ch;
        }
      }
      line = chunk;
    } else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function createVrMetaBoard(THREE, palette) {
  const W = 1200;
  const PAD = 52;
  const innerW = W - PAD * 2;
  const titleFont = "700 68px Inter, system-ui, -apple-system, sans-serif";
  const labelFont = "600 56px Inter, system-ui, -apple-system, sans-serif";
  const valueFont = "600 56px Inter, system-ui, -apple-system, sans-serif";
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = 1080;
  const ctx = canvas.getContext("2d");
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;

  const worldWidth = 0.66;
  const geo = new THREE.PlaneGeometry(worldWidth, worldWidth * (canvas.height / W));
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide, toneMapped: false });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 40;

  let rows = [
    { label: "Target", value: "Loading" },
    { label: "Observatory", value: "NASA" },
    { label: "Wavelength", value: "Multi-band" },
    { label: "Credit", value: "NASA / STScI" },
  ];
  let dirty = true;

  function drawRoundedRect(x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }

  function render() {
    if (!dirty) return;
    dirty = false;
    ctx.font = valueFont;
    const measured = rows.map((r) => ({
      label: sanitizeVrText(r.label),
      lines: wrapCanvasText(ctx, r.value, innerW),
    }));

    const titleH = 84;
    const labelLineH = 64;
    const valueLineH = 68;
    const rowGap = 28;
    let totalH = PAD + titleH + 24;
    for (const m of measured) {
      totalH += labelLineH + m.lines.length * valueLineH + rowGap;
    }
    totalH = Math.max(920, totalH + PAD - rowGap);
    if (canvas.height !== totalH) {
      canvas.height = totalH;
      mesh.geometry.dispose();
      mesh.geometry = new THREE.PlaneGeometry(worldWidth, worldWidth * (totalH / W));
    }

    ctx.clearRect(0, 0, W, canvas.height);
    drawRoundedRect(6, 6, W - 12, canvas.height - 12, 28);
    ctx.fillStyle = palette.bg || "#0D1524";
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = palette.border || "#273A58";
    ctx.stroke();

    let y = PAD;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.font = titleFont;
    ctx.fillStyle = palette.textPrimary || "#F4EFE6";
    ctx.fillText("Image Metadata", PAD, y);
    y += titleH + 24;

    for (const m of measured) {
      ctx.font = labelFont;
      ctx.fillStyle = palette.textMuted || "#8EA3BF";
      ctx.fillText(m.label, PAD, y);
      y += labelLineH;

      ctx.font = valueFont;
      ctx.fillStyle = palette.textPrimary || "#F4EFE6";
      for (const line of m.lines) {
        ctx.fillText(line, PAD, y);
        y += valueLineH;
      }
      y += rowGap;
    }
    tex.needsUpdate = true;
  }

  return {
    mesh,
    setReadouts(nextRows) {
      rows = (nextRows || []).map((r) => ({ label: r.label, value: r.value }));
      dirty = true;
      render();
    },
    render,
  };
}

function makeVrOnboardBanner(THREE) {
  const canvas = document.createElement("canvas");
  canvas.width = 1536;
  canvas.height = 160;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#131B26";
  ctx.strokeStyle = "#56B4E9";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(12, 12, canvas.width - 24, canvas.height - 24, 28);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#F4EFE6";
  ctx.font = "600 56px Inter, system-ui, -apple-system, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText('Pull trigger on "Next Target" to tour JWST & Hubble in 3D', canvas.width / 2, canvas.height / 2, canvas.width - 80);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1.15, 0.12),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false })
  );
  mesh.name = "nv-vr-onboard";
  return mesh;
}

export class NasaGalleryScene {
  constructor(canvas, { proxyBase = "", xrsim = false, onStateChange, onVrAction } = {}) {
    this.canvas = canvas;
    this.xrsim = xrsim;
    this.onStateChange = onStateChange || (() => {});
    this.onVrAction = onVrAction || (() => {});

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: "high-performance",
      preserveDrawingBuffer: xrsim,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.xr.enabled = true;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.1, 100);
    this.camera.position.set(0, EYE_HEIGHT_M, 0);

    // Environment group (hidden during passthrough)
    this.envGroup = new THREE.Group();
    this.envGroup.name = "nv-environment";
    this.dome = makeDome();
    this.floor = makeFloor();
    this.starfield = makeStarfield(FRAME_PARAMS.starCount);
    this.floorPool = makeFloorPool();
    this.envGroup.add(this.dome, this.floor, this.starfield, this.floorPool);
    this.scene.add(this.envGroup);

    // Gallery stage root (recentered on student heading)
    this.stageRoot = new THREE.Group();
    this.stageRoot.name = "nv-stage";
    this.scene.add(this.stageRoot);

    // Panel A (hero curved canvas + luminous rim + museum backing)
    this.panelAGroup = new THREE.Group();
    this.panelBGroup = new THREE.Group();
    this.panelBGroup.visible = false;
    this.stageRoot.add(this.panelAGroup, this.panelBGroup);

    this.blankTex = new THREE.DataTexture(new Uint8Array([15, 20, 30, 255]), 1, 1);
    this.blankTex.colorSpace = THREE.SRGBColorSpace;
    this.blankTex.needsUpdate = true;

    this.matA = new THREE.ShaderMaterial({
      vertexShader: COMPARE_VERT,
      fragmentShader: COMPARE_FRAG,
      toneMapped: false,
      uniforms: {
        uTexA: { value: this.blankTex },
        uTexB: { value: this.blankTex },
        uMode: { value: 0 },
        uWipe: { value: 0.5 },
        uOverlay: { value: 0.5 },
        uZoom: { value: 1.0 },
        uPan: { value: new THREE.Vector2(0, 0) },
        uHasB: { value: 0.0 },
      },
    });

    this.matB = new THREE.ShaderMaterial({
      vertexShader: COMPARE_VERT,
      fragmentShader: COMPARE_FRAG,
      toneMapped: false,
      uniforms: {
        uTexA: { value: this.blankTex },
        uTexB: { value: this.blankTex },
        uMode: { value: 0 },
        uWipe: { value: 0.5 },
        uOverlay: { value: 0.5 },
        uZoom: { value: 1.0 },
        uPan: { value: new THREE.Vector2(0, 0) },
        uHasB: { value: 0.0 },
      },
    });

    this.rimMat = new THREE.MeshBasicMaterial({ color: FRAME_PARAMS.rimColorHex, transparent: true, opacity: FRAME_PARAMS.rimOpacity, toneMapped: false });
    this.glowMat = makeGlowMaterial(THREE);
    this.backingMat = new THREE.MeshBasicMaterial({
      color: FRAME_PARAMS.backingColorHex,
      transparent: true,
      opacity: FRAME_PARAMS.backingOpacityGallery,
      side: THREE.DoubleSide,
    });

    this.meshA = new THREE.Mesh(new THREE.BufferGeometry(), this.matA);
    this.rimA = new THREE.Mesh(new THREE.BufferGeometry(), this.rimMat);
    this.backA = new THREE.Mesh(new THREE.BufferGeometry(), this.backingMat);
    this.glowA = new THREE.Mesh(new THREE.BufferGeometry(), this.glowMat);
    this.glowA.renderOrder = -3;
    this.backA.renderOrder = -2;
    this.rimA.renderOrder = -1;
    this.panelAGroup.add(this.glowA, this.backA, this.rimA, this.meshA);

    this.meshB = new THREE.Mesh(new THREE.BufferGeometry(), this.matB);
    this.rimB = new THREE.Mesh(new THREE.BufferGeometry(), this.rimMat);
    this.backB = new THREE.Mesh(new THREE.BufferGeometry(), this.backingMat);
    // Separate material so each portrait keeps its own uHalf; a shared one let B's size drive A's glow mask.
    this.glowMatB = this.glowMat.clone();
    this.glowB = new THREE.Mesh(new THREE.BufferGeometry(), this.glowMatB);
    this.glowB.renderOrder = -3;
    this.backB.renderOrder = -2;
    this.rimB.renderOrder = -1;
    this.panelBGroup.add(this.glowB, this.backB, this.rimB, this.meshB);

    // Texture manager
    this.textures = new NasaTextureManager(THREE, this.renderer, { proxyBase });

    // View & layout state
    this.view = {
      aspectA: 1.5,
      aspectB: 1.5,
      curveDeg: 90,
      heightM: 3.0,
      radiusM: 4.0,
      zoom: 1.0,
      panX: 0,
      panY: 0,
      linkZoom: true,
      compareMode: "off", // off | side | wipe | overlay
      wipe: 0.5,
      overlay: 0.5,
      passthrough: false,
      yaw: 0,
      pitch: 0,
    };

    // Performance fallback ladder
    this._slowFrames = 0;
    this._fallbackLevel = 0;
    this._lastFrameMs = performance.now();
    this._mpXr = null;

    this._initVrHudAndInput();
    this._applyBackdrop();
    this.rebuildGeometry();
    this._bindDesktopControls();
    this.resize();
    window.addEventListener("resize", () => this.resize());

    this.renderer.setAnimationLoop((t, frame) => this._tick(t, frame));
  }


  _initVrHudAndInput() {
    this.vrHudGroup = new THREE.Group();
    this.vrHudGroup.name = "nv-vr-hud";
    this.vrHudGroup.visible = !!this.xrsim;
    this.scene.add(this.vrHudGroup);

    const eye = new THREE.Vector3(0, EYE_HEIGHT_M, 0);
    const arcR = 1.32;
    const az = (26 * Math.PI) / 180;

    this.vrMetaPanel = createVrMetaBoard(THREE, NV_VR_PALETTE);
    if (this.vrMetaPanel.mesh) {
      this.vrMetaPanel.mesh.position.set(-Math.sin(az) * arcR, EYE_HEIGHT_M - 0.16, -Math.cos(az) * arcR);
      this.vrMetaPanel.mesh.lookAt(eye);
      this.vrHudGroup.add(this.vrMetaPanel.mesh);
    }

    this.vrCtrlPanel = createVRPanel({
      THREE,
      title: "Gallery Controls",
      width: 1024,
      height: 768,
      worldWidth: 0.62,
      fontPx: 56,
      titleFontPx: 68,
      buttonHeight: 112,
      columns: 2,
      palette: NV_VR_PALETTE,
      buttons: [
        { id: "prev", label: "Prev Target" },
        { id: "next", label: "Next Target", active: true },
        { id: "curveDown", label: "Curve -" },
        { id: "curveUp", label: "Curve +" },
        { id: "zoomOut", label: "Zoom -" },
        { id: "zoomIn", label: "Zoom +" },
        { id: "recenter", label: "Recenter" },
        { id: "exitVr", label: "Exit VR", variant: "danger" },
      ],
    });
    if (this.vrCtrlPanel.mesh) {
      this.vrCtrlPanel.mesh.position.set(Math.sin(az) * arcR, EYE_HEIGHT_M - 0.16, -Math.cos(az) * arcR);
      this.vrCtrlPanel.mesh.lookAt(eye);
      this.vrHudGroup.add(this.vrCtrlPanel.mesh);
    }

    this.vrOnboardMesh = makeVrOnboardBanner(THREE);
    this.vrOnboardMesh.position.set(0, EYE_HEIGHT_M + 0.56, -1.32);
    this.vrOnboardMesh.lookAt(eye);
    this.vrHudGroup.add(this.vrOnboardMesh);

    // Gold reticle dot for VR controller/hand aim
    const dotGeo = new THREE.SphereGeometry(0.009, 12, 8);
    const dotMat = new THREE.MeshBasicMaterial({ color: 0xE6A82E, toneMapped: false });
    this.vrCursorDot = new THREE.Mesh(dotGeo, dotMat);
    this.vrCursorDot.visible = false;
    this.vrCursorDot.renderOrder = 60;
    this.scene.add(this.vrCursorDot);

    this._snapLatch = false;
    this._snapAngleRad = (30 * Math.PI) / 180;

    const hitTargets = () => [this.vrCtrlPanel.mesh, this.vrMetaPanel.mesh].filter(Boolean);
    this.vrInput = new VRInput(THREE, this.renderer, this.scene, {
      onSelectStart: (st) => {
        if (!this.vrHudGroup.visible) return;
        const hit = this.vrInput.raycast(st.index, hitTargets());
        if (hit && hit.object === this.vrCtrlPanel.mesh && hit.uv) {
          const btn = this.vrCtrlPanel.hitTest(hit.uv.x, hit.uv.y);
          if (btn) this.onVrAction(btn.id);
        }
      },
      onThumbstick: (st, x) => {
        if (st.hand === "right" || st.index === 1) {
          if (Math.abs(x) > 0.65 && !this._snapLatch) {
            this._snapLatch = true;
            this.stageRoot.rotation.y -= Math.sign(x) * this._snapAngleRad;
          } else if (Math.abs(x) < 0.25) {
            this._snapLatch = false;
          }
        }
      },
      onSecondary: () => {
        this.recenter();
      },
    }, { rayColor: 0xCFE0FF, knobColor: 0xE6A82E });
  }

  setVrMetadata({ title, mission, band, credit } = {}) {
    if (!this.vrMetaPanel) return;
    this.vrMetaPanel.setReadouts([
      { label: "Target", value: sanitizeVrText(title || "NASA Image") },
      { label: "Observatory", value: sanitizeVrText(mission || "NASA") },
      { label: "Wavelength", value: sanitizeVrText(band || "Optical") },
      { label: "Credit", value: sanitizeVrText(credit || "NASA") },
    ]);
  }

  _updateVrFrame(dtSec) {
    const inVr = this.renderer.xr.isPresenting || this.xrsim;
    if (this.vrHudGroup) this.vrHudGroup.visible = inVr;
    if (this.vrInput && this.renderer.xr.isPresenting) {
      this.vrInput.update(dtSec);
      const targets = [this.vrCtrlPanel.mesh].filter(Boolean);
      let hoverId = null;
      let hitPt = null;
      for (let i = 0; i < 2; i++) {
        const hit = this.vrInput.raycast(i, targets);
        if (hit && hit.uv) {
          hitPt = hit.point;
          const btn = this.vrCtrlPanel.hitTest(hit.uv.x, hit.uv.y);
          if (btn) hoverId = btn.id;
          break;
        }
      }
      this.vrCtrlPanel.setHover(hoverId);
      if (this.vrCursorDot) {
        this.vrCursorDot.visible = !!hitPt;
        if (hitPt) this.vrCursorDot.position.copy(hitPt);
      }
    } else if (this.vrCursorDot) {
      this.vrCursorDot.visible = false;
    }
    if (this.vrMetaPanel) this.vrMetaPanel.render();
    if (this.vrCtrlPanel) this.vrCtrlPanel.render();
  }

  getTHREE() {
    return THREE;
  }

  setMpXr(mpXr) {
    this._mpXr = mpXr;
  }

  environment() {
    return [this.envGroup];
  }

  anchor() {
    return { x: this.stageRoot.position.x, y: 0, z: this.stageRoot.position.z, yaw: this.stageRoot.rotation.y };
  }

  _applyBackdrop() {
    if (this.view.passthrough) {
      this.renderer.setClearColor(0x000000, 0);
      this.scene.background = null;
      this.envGroup.visible = false;
      this.backingMat.opacity = FRAME_PARAMS.backingOpacityPassthrough;
      this.rimMat.opacity = FRAME_PARAMS.rimOpacityPassthrough;
      document.body.classList.add("nv-passthrough");
    } else {
      this.renderer.setClearColor(FRAME_PARAMS.backdropHex, 1);
      this.scene.background = new THREE.Color(FRAME_PARAMS.backdropHex);
      this.envGroup.visible = true;
      this.backingMat.opacity = FRAME_PARAMS.backingOpacityGallery;
      this.rimMat.opacity = FRAME_PARAMS.rimOpacity;
      document.body.classList.remove("nv-passthrough");
    }
  }

  setPassthrough(on) {
    this.view.passthrough = !!on;
    this._applyBackdrop();
    this.rebuildGeometry();
  }

  setTextureA(tex, aspect) {
    if (tex) this.matA.uniforms.uTexA.value = tex;
    if (Number.isFinite(aspect) && aspect > 0.05) {
      this.view.aspectA = aspect;
      this.rebuildGeometry();
    }
  }

  setTextureB(tex, aspect) {
    if (tex) {
      this.matA.uniforms.uTexB.value = tex;
      this.matB.uniforms.uTexA.value = tex;
      this.matA.uniforms.uHasB.value = 1.0;
    } else {
      this.matA.uniforms.uHasB.value = 0.0;
    }
    if (Number.isFinite(aspect) && aspect > 0.05) this.view.aspectB = aspect;
    // B can finish loading after compare mode was set; re-evaluate panel B visibility and layout.
    this.updateView({});
  }

  updateView(patch) {
    Object.assign(this.view, patch);
    const uv = computeZoomUV({ zoom: this.view.zoom, panX: this.view.panX, panY: this.view.panY });
    this.view.zoom = uv.zoom;
    this.view.panX = uv.panX;
    this.view.panY = uv.panY;

    this.matA.uniforms.uZoom.value = this.view.zoom;
    this.matA.uniforms.uPan.value.set(this.view.panX, this.view.panY);
    this.matA.uniforms.uWipe.value = this.view.wipe;
    this.matA.uniforms.uOverlay.value = this.view.overlay;

    if (this.view.linkZoom) {
      this.matB.uniforms.uZoom.value = this.view.zoom;
      this.matB.uniforms.uPan.value.set(this.view.panX, this.view.panY);
    } else {
      this.matB.uniforms.uZoom.value = 1.0;
      this.matB.uniforms.uPan.value.set(0, 0);
    }

    const modeInt = this.view.compareMode === "wipe" ? 1 : this.view.compareMode === "overlay" ? 2 : 0;
    this.matA.uniforms.uMode.value = modeInt;
    this.panelBGroup.visible = this.view.compareMode === "side" && this.matA.uniforms.uHasB.value > 0.5;
    this.rebuildGeometry();
  }

  recenter() {
    this.view.yaw = 0;
    this.view.pitch = 0;
    this.view.zoom = 1.0;
    this.view.panX = 0;
    this.view.panY = 0;
    if (this.renderer.xr.isPresenting) {
      const xrCam = this.renderer.xr.getCamera();
      const e = new THREE.Euler().setFromQuaternion(xrCam.quaternion, "YXZ");
      this.stageRoot.rotation.y = e.y;
    } else {
      this.stageRoot.rotation.y = 0;
    }
    this.updateView({});
  }

  /** Backing 0.10 m, rim 0.028 m (0.004 m gap), glow 0.26 m beyond the rim, all following the arc. */
  buildFrame(layout, rim, back, glow) {
    const replaceGeo = (mesh, geo) => {
      if (mesh.geometry) mesh.geometry.dispose();
      mesh.geometry = geo;
    };
    const F = FRAME_PARAMS;
    const rimOuter = F.rimGapM + F.rimWidthM;
    replaceGeo(rim, buildCurvedCanvasGeometry(THREE, layout, { expandM: rimOuter, zOffsetM: -0.008 }));
    replaceGeo(back, buildCurvedCanvasGeometry(THREE, layout, { expandM: F.backingBorderM, zOffsetM: -F.backingOffsetM }));
    const glowGeo = buildCurvedCanvasGeometry(THREE, layout, { expandM: rimOuter + F.glowWidthM, zOffsetM: -0.02, meters: true });
    replaceGeo(glow, glowGeo);
    glow.material.uniforms.uHalf.value.set(glowGeo.userData.arcWidthM / 2, glowGeo.userData.heightM / 2);
  }

  rebuildGeometry() {
    const layoutA = computePanelLayout({
      aspect: this.view.aspectA,
      curveDeg: this.view.compareMode === "side" ? Math.min(this.view.curveDeg, 75) : this.view.curveDeg,
      heightM: this.view.compareMode === "side" ? Math.min(this.view.heightM, 2.7) : this.view.heightM,
      radiusM: this.view.radiusM,
      passthrough: this.view.passthrough,
    });
    this.lastLayoutA = layoutA;

    const replaceGeo = (mesh, geo) => {
      if (mesh.geometry) mesh.geometry.dispose();
      mesh.geometry = geo;
    };

    replaceGeo(this.meshA, buildCurvedCanvasGeometry(THREE, layoutA));
    this.buildFrame(layoutA, this.rimA, this.backA, this.glowA);

    if (this.panelBGroup.visible) {
      const layoutB = computePanelLayout({
        aspect: this.view.aspectB,
        curveDeg: Math.min(this.view.curveDeg, 75),
        heightM: Math.min(this.view.heightM, 2.7),
        radiusM: this.view.radiusM,
        passthrough: this.view.passthrough,
      });
      replaceGeo(this.meshB, buildCurvedCanvasGeometry(THREE, layoutB));
      this.buildFrame(layoutB, this.rimB, this.backB, this.glowB);

      const offsets = computeSideBySideOffsets(layoutA, layoutB);
      this.panelAGroup.position.set(offsets.left.x, 0, offsets.left.z);
      this.panelAGroup.rotation.y = offsets.left.yaw;
      this.panelBGroup.position.set(offsets.right.x, 0, offsets.right.z);
      this.panelBGroup.rotation.y = offsets.right.yaw;
      this.panelAGroup.scale.setScalar(1);
      this.panelBGroup.scale.setScalar(1);
      this.dollySideBySideDesktop();
    } else {
      this.panelAGroup.position.set(0, 0, 0);
      this.panelAGroup.rotation.y = 0;
      this.panelAGroup.scale.setScalar(1);
      this.panelBGroup.scale.setScalar(1);
      this.stageRoot.position.z = 0;
    }
  }

  /** Desktop preview only: dolly the stage back so both side-by-side portraits fit the window. VR keeps real scale. */
  dollySideBySideDesktop() {
    this.stageRoot.position.z = 0;
    if (this.renderer.xr.isPresenting) return;
    this.stageRoot.updateMatrixWorld(true);
    const cam = this.camera;
    cam.updateMatrixWorld(true);
    const inv = cam.matrixWorldInverse;
    let maxRatio = 0;
    this._fitDepth = 0;
    const v = new THREE.Vector3();
    for (const m of [this.glowA, this.glowB, this.meshA, this.meshB]) {
      const pos = m.geometry.attributes.position;
      if (!pos) continue;
      m.updateWorldMatrix(true, false);
      for (let i = 0; i < pos.count; i += 4) {
        v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
        const depth = -v.clone().applyMatrix4(inv).z;
        if (depth <= 0.01) continue;
        this._fitDepth = Math.max(this._fitDepth || 0, depth);
        const p = v.clone().project(cam);
        // Keep inside NDC 0.80 horizontally and between -0.42 and 0.74 vertically (clear of rail, tags, dock).
        this._dbgX = Math.max(this._dbgX || 0, Math.abs(p.x) / 0.80);
        maxRatio = Math.max(maxRatio, Math.abs(p.x) / 0.80);
        const vy = p.y > 0.16 ? (p.y - 0.16) / 0.58 : (0.16 - p.y) / 0.58;
        this._dbgY = Math.max(this._dbgY || 0, vy);
        maxRatio = Math.max(maxRatio, vy);
      }
    }
    if (maxRatio > 1) {
      // Apparent size scales with 1 / depth; push the stage back until the widest corner fits.
      const refDepth = this._fitDepth || Math.max(1, this.view.radiusM || 4);
      this.stageRoot.position.z = -refDepth * (maxRatio - 1);
    }
  }

  _bindDesktopControls() {
    let dragging = false;
    let lastX = 0;
    let lastY = 0;

    this.canvas.addEventListener("pointerdown", (e) => {
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
      try { this.canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    });
    this.canvas.addEventListener("pointerup", () => { dragging = false; });
    this.canvas.addEventListener("pointercancel", () => { dragging = false; });
    this.canvas.addEventListener("pointermove", (e) => {
      if (!dragging || this.renderer.xr.isPresenting) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      if (this.view.zoom > 1.02) {
        const scale = 1 / (this.view.zoom * 420);
        this.updateView({ panX: this.view.panX - dx * scale, panY: this.view.panY + dy * scale });
      } else {
        this.view.yaw = Math.max(-1.6, Math.min(1.6, this.view.yaw + dx * 0.0045));
        this.view.pitch = Math.max(-0.7, Math.min(0.7, this.view.pitch + dy * 0.0038));
      }
    });

    this.canvas.addEventListener("wheel", (e) => {
      if (this.renderer.xr.isPresenting) return;
      e.preventDefault();
      const dir = Math.sign(e.deltaY);
      if (e.shiftKey) {
        this.updateView({ heightM: Math.max(1.0, Math.min(6.0, this.view.heightM - dir * 0.2)) });
      } else if (e.ctrlKey || e.metaKey) {
        this.updateView({ zoom: Math.max(1.0, Math.min(8.0, this.view.zoom - dir * 0.35)) });
      } else {
        this.updateView({ radiusM: Math.max(2.0, Math.min(8.0, this.view.radiusM + dir * 0.25)) });
      }
      this.onStateChange("wheel");
    }, { passive: false });
  }

  resize() {
    const w = Math.max(320, this.canvas.clientWidth || window.innerWidth);
    const h = Math.max(240, this.canvas.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  _tick(t, frame) {
    const now = performance.now();
    const dt = now - this._lastFrameMs;
    this._lastFrameMs = now;

    // Performance fallback ladder (if frame time stays > 18ms for 60 consecutive frames)
    if (!this.xrsim && dt > 18 && dt < 250) {
      this._slowFrames++;
      if (this._slowFrames >= 60 && this._fallbackLevel < 2) {
        this._slowFrames = 0;
        this._fallbackLevel++;
        if (this._fallbackLevel === 1) {
          this.textures.setAnisotropyCap(2);
        } else if (this._fallbackLevel === 2) {
          this.starfield.geometry.setDrawRange(0, FRAME_PARAMS.starCountFallback); // halve star count (brief 2.2)
        }
      }
    } else if (dt <= 16) {
      this._slowFrames = 0;
    }

    if (!this.renderer.xr.isPresenting) {
      const lookY = this.lastLayoutA ? this.lastLayoutA.centerY : EYE_HEIGHT_M + 0.25;
      this.camera.position.set(0, EYE_HEIGHT_M, 0);
      this.camera.rotation.order = "YXZ";
      this.camera.rotation.y = this.view.yaw;
      this.camera.rotation.x = this.view.pitch + Math.atan2(lookY - EYE_HEIGHT_M, this.view.radiusM) * 0.65;
    }

    if (this._mpXr && this._mpXr.frame) {
      this._mpXr.frame(t, frame);
    }

    this._updateVrFrame(Math.min(0.1, Math.max(0.001, dt / 1000)));
    this.renderer.render(this.scene, this.camera);
  }

  sceneStats() {
    const info = this.renderer.info;
    return {
      drawCalls: info.render.calls,
      triangles: info.render.triangles,
      texturesLoaded: this.textures.stats.loaded,
      texturesDisposed: this.textures.stats.disposed,
      activeTextures: info.memory.textures,
      geometries: info.memory.geometries,
      curveDeg: this.view.curveDeg,
      aspectA: this.view.aspectA,
      compareMode: this.view.compareMode,
      passthrough: this.view.passthrough,
      fallbackLevel: this._fallbackLevel,
    };
  }
}
