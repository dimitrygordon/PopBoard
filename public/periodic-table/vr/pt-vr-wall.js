// Curved 118-tile InstancedMesh periodic wall and 3D trend height bars.
import { tilePose, trendExtrusion, TILE_W, TILE_H, TILE_D, PALETTE } from "./pt-vr-panel-layout.js";
import { catKey, stateAt, trendLevel, trendRange } from "../pt-core.js";

const CAT_COLOR = {
  alkali: 0xE69F00, alkaline: 0xE6B84C, transition: 0x2B6CB0, post: 0x56B4E9,
  metalloid: 0xCC79A7, nonmetal: 0x7CE8E0, halogen: 0xE6B84C, noble: 0x94A3B8,
  lanthanide: 0xCC79A7, actinide: 0xE69F00, unknown: 0x1D2432,
};
const PHASE_COLOR = { solid: 0x2B6CB0, liquid: 0x56B4E9, gas: 0xE69F00, unknown: 0x1D2432 };
const LEVEL_COLOR = [0x1D2432, 0x2B6CB0, 0x56B4E9, 0xE6B84C, 0xF3EAD6];
const DECAY_COLOR = { stable: 0x56B4E9, alpha: 0xE69F00, "beta-": 0xE6B84C, ec: 0xCC79A7, sf: 0x94A3B8, unknown: 0x1D2432 };

export function bakeAtlas(elements) {
  const canvas = document.createElement("canvas");
  canvas.width = 2048;
  canvas.height = 2048;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#111827";
  ctx.fillRect(0, 0, 2048, 2048);
  const cell = 186;
  elements.forEach((e, i) => {
    const col = i % 11, row = Math.floor(i / 11);
    const x = col * cell, y = row * cell;
    ctx.fillStyle = "#1D2432";
    ctx.fillRect(x + 4, y + 4, cell - 8, cell - 8);
    ctx.strokeStyle = "#94A3B8";
    ctx.lineWidth = 4;
    ctx.strokeRect(x + 6, y + 6, cell - 12, cell - 12);
    ctx.fillStyle = "#F3EAD6";
    ctx.font = "700 56px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(String(e.z), x + 16, y + 44);
    ctx.font = "700 72px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(e.sym, x + cell / 2, y + 118);
  });
  return canvas;
}

function tileColor(el, state) {
  if (state.mode === "phase") return PHASE_COLOR[stateAt(el, state.T)] || PHASE_COLOR.unknown;
  if (state.mode === "decay") return DECAY_COLOR[el.decay] || DECAY_COLOR.unknown;
  if (state.mode === "trends") {
    const range = trendRange(state.elements, state.trendField);
    const lv = trendLevel(el, state.trendField, range);
    return LEVEL_COLOR[lv == null ? 0 : lv];
  }
  return CAT_COLOR[catKey(el.cat)] || CAT_COLOR.unknown;
}

export function buildWall(THREE, elements) {
  const atlas = bakeAtlas(elements);
  const tex = new THREE.CanvasTexture(atlas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;

  const geo = new THREE.BoxGeometry(TILE_W, TILE_H, TILE_D);
  const atlasIndex = new Float32Array(118);
  for (let i = 0; i < 118; i++) atlasIndex[i] = i;
  geo.setAttribute("atlasIndex", new THREE.InstancedBufferAttribute(atlasIndex, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { atlas: { value: tex } },
    vertexShader: `
      attribute float atlasIndex;
      varying vec2 vUv;
      varying vec3 vTint;
      void main() {
        float col = mod(atlasIndex, 11.0);
        float row = floor(atlasIndex / 11.0);
        vUv = vec2((col + uv.x) / 11.0, 1.0 - (row + 1.0 - uv.y) / 11.0);
        vTint = vec3(1.0);
        #ifdef USE_INSTANCING_COLOR
          vTint = instanceColor;
        #endif
        vec4 mvPosition = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          mvPosition = instanceMatrix * mvPosition;
        #endif
        mvPosition = modelViewMatrix * mvPosition;
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      uniform sampler2D atlas;
      varying vec2 vUv;
      varying vec3 vTint;
      void main() {
        vec4 tex = texture2D(atlas, vUv);
        gl_FragColor = vec4(mix(tex.rgb, vTint, 0.28), 1.0);
      }
    `,
  });
  mat.toneMapped = false;
  const tiles = new THREE.InstancedMesh(geo, mat, 118);
  tiles.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  tiles.frustumCulled = false;
  tiles.name = "pt-tiles";

  const barGeo = new THREE.BoxGeometry(TILE_W * 0.72, TILE_H * 0.72, 1);
  const barMat = new THREE.MeshBasicMaterial({ color: 0x56B4E9, toneMapped: false });
  const bars = new THREE.InstancedMesh(barGeo, barMat, 118);
  bars.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  bars.frustumCulled = false;
  bars.name = "pt-bars";
  bars.count = 118;

  const hover = new THREE.Mesh(
    new THREE.BoxGeometry(TILE_W + 0.012, TILE_H + 0.012, TILE_D + 0.012),
    new THREE.MeshBasicMaterial({ color: 0x7CE8E0, wireframe: true, toneMapped: false })
  );
  hover.visible = false;
  const selected = new THREE.Mesh(
    new THREE.BoxGeometry(TILE_W + 0.02, TILE_H + 0.02, TILE_D + 0.02),
    new THREE.MeshBasicMaterial({ color: 0xE6B84C, wireframe: true, toneMapped: false })
  );

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  function place(Oy, state) {
    const range = state.mode === "trends" ? trendRange(elements, state.trendField) : null;
    elements.forEach((el, i) => {
      const p = tilePose(el, Oy);
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(0, p.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      tiles.setMatrixAt(i, dummy.matrix);
      color.setHex(tileColor(el, { ...state, elements }));
      tiles.setColorAt(i, color);

      const depth = state.mode === "trends" ? trendExtrusion(el[state.trendField], range) : 0.001;
      dummy.position.set(
        p.x - Math.sin(p.yaw) * (TILE_D / 2 + depth / 2),
        p.y,
        p.z + Math.cos(p.yaw) * (TILE_D / 2 + depth / 2)
      );
      dummy.scale.set(1, 1, Math.max(0.001, depth));
      dummy.updateMatrix();
      bars.setMatrixAt(i, dummy.matrix);
      bars.setColorAt(i, color);
    });
    tiles.instanceMatrix.needsUpdate = true;
    bars.instanceMatrix.needsUpdate = true;
    if (tiles.instanceColor) tiles.instanceColor.needsUpdate = true;
    if (bars.instanceColor) bars.instanceColor.needsUpdate = true;
    bars.visible = state.mode === "trends";
  }

  function poseHighlight(mesh, el, Oy) {
    if (!el) { mesh.visible = false; return; }
    const p = tilePose(el, Oy);
    mesh.position.set(p.x, p.y, p.z);
    mesh.rotation.set(0, p.yaw, 0);
    mesh.visible = true;
  }

  return { tiles, bars, hover, selected, place, poseHighlight, atlasTex: tex };
}

export { PALETTE };
