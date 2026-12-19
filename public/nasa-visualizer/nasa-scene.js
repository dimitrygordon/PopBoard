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
      // Crisp cyan divider line (colorblind-safe)
      float line = 1.0 - smoothstep(0.0018, 0.0042, edge);
      vec3 finalCol = mix(base, vec3(0.22, 0.74, 0.97), line);
      gl_FragColor = vec4(finalCol, 1.0);
      return;
    }
    vec3 blended = mix(colA.rgb, colB.rgb, uOverlay);
    gl_FragColor = vec4(blended, 1.0);
  }
`;

function makeStarfield(count) {
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  let seed = 133742;
  const rng = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < count; i++) {
    const u = rng() * 2 - 1;
    const phi = rng() * Math.PI * 2;
    const r = 18 + rng() * 24;
    const s = Math.sqrt(Math.max(0, 1 - u * u));
    positions[i * 3] = r * s * Math.cos(phi);
    positions[i * 3 + 1] = r * u + EYE_HEIGHT_M;
    positions[i * 3 + 2] = r * s * Math.sin(phi);
    const tint = rng();
    // Subtle cool ivory / blue-white stars (low brightness so NASA imagery stays hero)
    const lum = 0.35 + rng() * 0.45;
    colors[i * 3] = tint > 0.8 ? lum : lum * 0.86;
    colors[i * 3 + 1] = lum * 0.92;
    colors[i * 3 + 2] = tint > 0.8 ? lum * 0.82 : lum;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  const mat = new THREE.PointsMaterial({
    size: 0.08,
    vertexColors: true,
    transparent: true,
    opacity: FRAME_PARAMS.starOpacity,
    depthWrite: false,
  });
  const pts = new THREE.Points(geo, mat);
  pts.name = "nv-starfield";
  return pts;
}

function makeFloorPool() {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  const g = ctx.createRadialGradient(128, 128, 8, 128, 128, 126);
  g.addColorStop(0, "rgba(56, 189, 248, 0.28)");
  g.addColorStop(0.5, "rgba(30, 64, 175, 0.10)");
  g.addColorStop(1, "rgba(7, 9, 13, 0.0)");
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
  mesh.position.set(0, 0.01, -3.5);
  mesh.name = "nv-floor-pool";
  return mesh;
}

export class NasaGalleryScene {
  constructor(canvas, { proxyBase = "", xrsim = false, onStateChange } = {}) {
    this.canvas = canvas;
    this.xrsim = xrsim;
    this.onStateChange = onStateChange || (() => {});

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
    this.starfield = makeStarfield(FRAME_PARAMS.starCountDesktop);
    this.floorPool = makeFloorPool();
    this.envGroup.add(this.starfield, this.floorPool);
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

    this.rimMat = new THREE.MeshBasicMaterial({ color: FRAME_PARAMS.rimColorHex, transparent: true, opacity: 0.72 });
    this.backingMat = new THREE.MeshBasicMaterial({
      color: FRAME_PARAMS.backingColorHex,
      transparent: true,
      opacity: FRAME_PARAMS.backingOpacityGallery,
      side: THREE.DoubleSide,
    });

    this.meshA = new THREE.Mesh(new THREE.BufferGeometry(), this.matA);
    this.rimA = new THREE.Mesh(new THREE.BufferGeometry(), this.rimMat);
    this.backA = new THREE.Mesh(new THREE.BufferGeometry(), this.backingMat);
    this.panelAGroup.add(this.backA, this.rimA, this.meshA);

    this.meshB = new THREE.Mesh(new THREE.BufferGeometry(), this.matB);
    this.rimB = new THREE.Mesh(new THREE.BufferGeometry(), this.rimMat);
    this.backB = new THREE.Mesh(new THREE.BufferGeometry(), this.backingMat);
    this.panelBGroup.add(this.backB, this.rimB, this.meshB);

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

    this._applyBackdrop();
    this.rebuildGeometry();
    this._bindDesktopControls();
    this.resize();
    window.addEventListener("resize", () => this.resize());

    this.renderer.setAnimationLoop((t, frame) => this._tick(t, frame));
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
    } else {
      this.renderer.setClearColor(FRAME_PARAMS.backdropHex, 1);
      this.scene.background = new THREE.Color(FRAME_PARAMS.backdropHex);
      this.envGroup.visible = true;
      this.backingMat.opacity = FRAME_PARAMS.backingOpacityGallery;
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
    if (Number.isFinite(aspect) && aspect > 0.05) {
      this.view.aspectB = aspect;
      this.rebuildGeometry();
    }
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
    replaceGeo(this.rimA, buildCurvedCanvasGeometry(THREE, layoutA, { expandM: FRAME_PARAMS.rimThicknessM, zOffsetM: -0.012 }));
    replaceGeo(this.backA, buildCurvedCanvasGeometry(THREE, layoutA, { expandM: FRAME_PARAMS.rimThicknessM * 1.4, zOffsetM: -0.025 }));

    if (this.panelBGroup.visible) {
      const layoutB = computePanelLayout({
        aspect: this.view.aspectB,
        curveDeg: Math.min(this.view.curveDeg, 75),
        heightM: Math.min(this.view.heightM, 2.7),
        radiusM: this.view.radiusM,
        passthrough: this.view.passthrough,
      });
      replaceGeo(this.meshB, buildCurvedCanvasGeometry(THREE, layoutB));
      replaceGeo(this.rimB, buildCurvedCanvasGeometry(THREE, layoutB, { expandM: FRAME_PARAMS.rimThicknessM, zOffsetM: -0.012 }));
      replaceGeo(this.backB, buildCurvedCanvasGeometry(THREE, layoutB, { expandM: FRAME_PARAMS.rimThicknessM * 1.4, zOffsetM: -0.025 }));

      const offsets = computeSideBySideOffsets(layoutA, layoutB);
      this.panelAGroup.position.set(offsets.left.x, 0, offsets.left.z);
      this.panelAGroup.rotation.y = offsets.left.yaw;
      this.panelBGroup.position.set(offsets.right.x, 0, offsets.right.z);
      this.panelBGroup.rotation.y = offsets.right.yaw;
    } else {
      this.panelAGroup.position.set(0, 0, 0);
      this.panelAGroup.rotation.y = 0;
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
          this.starfield.geometry.setDrawRange(0, FRAME_PARAMS.starCountFallback);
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
