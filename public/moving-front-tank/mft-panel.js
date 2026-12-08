// Headset furniture. Nothing floats in the air except the step arrow:
//  - the console: a tilted desk on the table's front edge with six buttons, pressed by a controller ray, a poke
//    from a fingertip or a controller tip, or a hand pinch ray
//  - the caption board behind the tank, which carries every caption the desktop page shows (info line, mixing,
//    Atmosphere view, piling up, apparatus limit) and the prompt or result line
//  - the step arrow and label ("Make your prediction", "Twist the valve to open", "Watch the front")
import * as THREE from "../vendor/three/three.module.min.js";
import { CON_W, CON_H, CONSOLE_BUTTONS, consoleRect, consoleHit } from "./mft-vr.js?v=20261207e";
import { textSprite } from "./mft-scene.js?v=20261207e";

export const CON_PW = 0.5, CON_PH = CON_PW * CON_H / CON_W;
const TILT = 25 * Math.PI / 180;                       // desk surface tilt from horizontal

function rr(g, x, y, w, h, r) { g.beginPath(); g.roundRect(x, y, w, h, r); }
function wrapText(g, text, x, y, maxW, lh, maxLines) {
  const words = text.split(" "); let line = "", n = 0;
  for (const w of words) {
    const t = line ? line + " " + w : w;
    if (g.measureText(t).width > maxW && line) { g.fillText(line, x, y + n * lh); line = w; n++; if (n >= maxLines) return n; }
    else line = t;
  }
  if (line && n < maxLines) { g.fillText(line, x, y + n * lh); n++; }
  return n;
}

/** The table console. Placed in apparatus coordinates (the group moves with the table). */
export function createConsole() {
  const group = new THREE.Group();
  const canvas = document.createElement("canvas"); canvas.width = CON_W; canvas.height = CON_H;
  const g = canvas.getContext("2d");
  const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const D = CON_PH;                      // surface length down the slope
  // wedge body: triangle in (z, y) extruded along x, hypotenuse is the tilted face
  const depth = D * Math.cos(TILT), rise = D * Math.sin(TILT);
  const sh = new THREE.Shape(); sh.moveTo(depth / 2, 0); sh.lineTo(-depth / 2, 0); sh.lineTo(-depth / 2, rise); sh.closePath();
  const body = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: CON_PW + 0.03, bevelEnabled: false }), new THREE.MeshStandardMaterial({ color: 0x3a434d, roughness: 0.7 }));
  body.rotation.y = -Math.PI / 2; body.position.x = (CON_PW + 0.03) / 2;   // extrude axis z -> x
  group.add(body);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(CON_PW, CON_PH), new THREE.MeshBasicMaterial({ map: tex }));
  mesh.rotation.x = -(Math.PI / 2 - TILT);
  mesh.position.set(0, rise / 2 + 0.0015 * Math.cos(TILT), 0.0015 * Math.sin(TILT) * 0 + 0.0015 * 0);
  const nrm = new THREE.Vector3(0, Math.cos(TILT), Math.sin(TILT));              // face normal (up and toward the student)
  mesh.position.set(0, rise / 2, 0).addScaledVector(nrm, 0.0015);
  mesh.renderOrder = 10; group.add(mesh);
  let hover = null, pressed = null, pressedAt = 0;
  let last = "";

  function draw(v, now = performance.now()) {
    const key = JSON.stringify([v.mode, v.atmo, v.atmoOn, v.exag, hover, pressed && now - pressedAt < 220 ? pressed : null]);
    if (key === last) return false; last = key;
    g.clearRect(0, 0, CON_W, CON_H);
    rr(g, 0, 0, CON_W, CON_H, 30); g.fillStyle = "#2b333c"; g.fill();
    g.fillStyle = "#e8edf3"; g.font = "800 40px system-ui, sans-serif"; g.textAlign = "left"; g.textBaseline = "alphabetic";
    g.fillText("Moving-Front Tank", 28, 52);
    for (const b of CONSOLE_BUTTONS) {
      const r = consoleRect(b);
      const disabled = b.id === "atmo" && !v.atmoOn;
      const on = (b.id === "cold" && v.mode === "cold") || (b.id === "warm" && v.mode === "warm") || (b.id === "atmo" && v.atmo && v.atmoOn) || (b.id === "exag" && v.exag > 1);
      const col = b.id === "warm" ? "#d4572f" : b.id === "exag" ? "#c8960c" : "#2f74e0";
      const flash = pressed === b.id && now - pressedAt < 220;
      rr(g, r.x, r.y + (flash ? 5 : 0), r.w, r.h - (flash ? 5 : 0), 22);
      g.fillStyle = disabled ? "#59626c" : flash ? "#ffd75a" : on ? col : hover === b.id ? "#dbe8fb" : "#f6f8fb"; g.fill();
      g.lineWidth = hover === b.id && !disabled ? 8 : 3; g.strokeStyle = hover === b.id && !disabled ? "#ffc21a" : "#a3adb8"; g.stroke();
      g.fillStyle = disabled ? "#9aa4ae" : on && !flash ? "#ffffff" : "#1c232b";
      g.textAlign = "center"; g.textBaseline = "middle";
      const label = b.id === "exag" ? `Vertical exaggeration ${v.exag}x` : b.id === "atmo" && v.atmo && v.atmoOn ? "Atmosphere view: on" : b.label;
      const room = r.w - 36;
      let size = 38; g.font = `700 ${size}px system-ui, sans-serif`;
      if (g.measureText(label).width <= room) g.fillText(label, r.x + r.w / 2, r.y + r.h / 2 + 2);
      else {
        const words = label.split(" ");
        let best = 1, gap = Infinity;   // the split whose two lines are closest in width
        for (let k = 1; k < words.length; k++) { const d = Math.abs(g.measureText(words.slice(0, k).join(" ")).width - g.measureText(words.slice(k).join(" ")).width); if (d < gap) { gap = d; best = k; } }
        const l1 = words.slice(0, best).join(" "), l2 = words.slice(best).join(" ");
        while (size > 24 && Math.max(g.measureText(l1).width, g.measureText(l2).width) > room) { size -= 2; g.font = `700 ${size}px system-ui, sans-serif`; }
        g.fillText(l1, r.x + r.w / 2, r.y + r.h / 2 - size * 0.58); g.fillText(l2, r.x + r.w / 2, r.y + r.h / 2 + size * 0.58);
      }
    }
    tex.needsUpdate = true; return true;
  }
  /** uv hit on the face to a button id. */
  const hitId = (uv) => consoleHit(uv.x * CON_W, (1 - uv.y) * CON_H);
  /** a point in the console face's own frame (x right, y up, z out of the face) to a button id, or null. */
  function hitLocal(p) { return consoleHit((p.x / CON_PW + 0.5) * CON_W, (0.5 - p.y / CON_PH) * CON_H); }
  function setHover(id) { if (id === hover) return false; hover = id; return true; }
  function flash(id, now = performance.now()) { pressed = id; pressedAt = now; last = ""; }
  return { group, mesh, draw, hitId, hitLocal, setHover, flash, get hover() { return hover; } };
}

/** The caption board: sits behind the tank, only in the headset. lines: [{ text, note }] */
export function createBoard() {
  const BW = 1280, BH = 560, W = 0.96, H = W * BH / BW;
  const canvas = document.createElement("canvas"); canvas.width = BW; canvas.height = BH;
  const g = canvas.getContext("2d");
  const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
  mesh.renderOrder = 4;
  let last = "";
  function draw({ head, headCls, lines }) {
    const key = JSON.stringify([head, headCls, lines]); if (key === last) return false; last = key;
    g.clearRect(0, 0, BW, BH);
    rr(g, 0, 0, BW, BH, 34); g.fillStyle = "rgba(250,251,253,0.94)"; g.fill(); g.lineWidth = 4; g.strokeStyle = "#a3adb8"; g.stroke();
    g.textAlign = "left"; g.textBaseline = "alphabetic";
    g.font = "700 38px system-ui, sans-serif"; g.fillStyle = headCls === "good" ? "#1f7a46" : headCls === "miss" ? "#b03a20" : "#1c232b";
    let y = 62; y += wrapText(g, head || "", 30, y, BW - 60, 46, 3) * 46 + 8;
    g.font = "600 32px system-ui, sans-serif";
    for (const ln of lines) {
      if (y > BH - 50) break;
      g.font = "600 32px system-ui, sans-serif";
      const n = Math.min(3, Math.ceil(g.measureText(ln.text).width / (BW - 100)));
      const hh = n * 40 + 14;
      rr(g, 20, y - 30, BW - 40, hh, 14); g.fillStyle = ln.note ? "rgba(255,243,205,0.95)" : "rgba(235,240,246,0.95)"; g.fill();
      g.fillStyle = "#1c232b"; wrapText(g, ln.text, 36, y + 4, BW - 72, 40, 3);
      y += hh + 8;
    }
    tex.needsUpdate = true; return true;
  }
  return { mesh, draw, W, H };
}

/** Floating arrow and label for the step the student is on. */
export function createPrompt() {
  const group = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: 0xffc21a, depthTest: false, transparent: true });
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.06, 20), mat); cone.rotation.x = Math.PI; cone.position.y = 0.03;
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.07, 12), mat); stem.position.y = 0.095;
  cone.renderOrder = stem.renderOrder = 55;
  const label = textSprite("Make your prediction", { size: 0.05, bg: "rgba(255,194,26,0.97)", depthTest: false });
  label.renderOrder = 56; label.position.y = 0.2;
  group.add(cone, stem, label); group.visible = false;
  let id = null;
  /** tip: where the arrow points (parent frame). */
  function set(step, tip, t) {
    if (!step || !tip) { group.visible = false; id = null; return; }
    group.visible = true; if (step.text !== id) { label.setText(step.text); id = step.text; }
    group.position.set(tip.x, tip.y + 0.03 + Math.sin(t * 3.2) * 0.012, tip.z);
  }
  return { group, set };
}
