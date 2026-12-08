// Headset furniture. Nothing floats in the air except the step arrow:
//  - the console: a tilted desk on the table's front edge with five buttons, pressed by a controller ray, a poke
//    from a fingertip or a controller tip, or a hand pinch ray
//  - the caption board behind the tank, which carries every caption the desktop page shows (info line, mixing,
//    warm-front caption, piling up, apparatus limit) and the prompt or result line
//  - the step arrow and label ("Make your prediction", "Twist the valve to open", "Watch the front")
import * as THREE from "../vendor/three/three.module.min.js";
import { CON_W, CON_H, CONSOLE_BUTTONS, consoleRect, consoleHit } from "./mft-vr.js?v=20261208a";
import { textSprite } from "./mft-scene.js?v=20261208a";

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
    const key = JSON.stringify([v.mode, v.exag, hover, pressed && now - pressedAt < 220 ? pressed : null]);
    if (key === last) return false; last = key;
    g.clearRect(0, 0, CON_W, CON_H);
    rr(g, 0, 0, CON_W, CON_H, 30); g.fillStyle = "#2b333c"; g.fill();
    g.fillStyle = "#e8edf3"; g.font = "800 40px system-ui, sans-serif"; g.textAlign = "left"; g.textBaseline = "alphabetic";
    g.fillText("Moving-Front Tank", 28, 52);
    for (const b of CONSOLE_BUTTONS) {
      const r = consoleRect(b);
      const on = (b.id === "cold" && v.mode === "cold") || (b.id === "warm" && v.mode === "warm") || (b.id === "exag" && v.exag > 1);
      const col = b.id === "warm" ? "#d4572f" : b.id === "exag" ? "#c8960c" : "#2f74e0";
      const flash = pressed === b.id && now - pressedAt < 220;
      rr(g, r.x, r.y + (flash ? 5 : 0), r.w, r.h - (flash ? 5 : 0), 22);
      g.fillStyle = flash ? "#ffd75a" : on ? col : hover === b.id ? "#dbe8fb" : "#f6f8fb"; g.fill();
      g.lineWidth = hover === b.id ? 8 : 3; g.strokeStyle = hover === b.id ? "#ffc21a" : "#a3adb8"; g.stroke();
      g.fillStyle = on && !flash ? "#ffffff" : "#1c232b";
      g.textAlign = "center"; g.textBaseline = "middle";
      const label = b.id === "exag" ? `Vertical exaggeration ${v.exag}x` : b.label;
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

/** The caption board: sits behind the tank, only in the headset. lines: [{ text, note }]. The canvas is a fixed
 * size and the board is drawn from its top; whatever is not used is transparent, so the board grows and shrinks
 * with its text and long captions are never cut off. */
export function createBoard() {
  const BW = 1760, BH = 1700, PPM = 1333.33;           // 1.32 m wide (was 0.96 m); the used height varies with the text. PPM: pixels per metre, same as the old 1280 px / 0.96 m board
  const canvas = document.createElement("canvas"); canvas.width = BW; canvas.height = BH;
  const g = canvas.getContext("2d");
  const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
  mesh.renderOrder = 4;
  let last = "";
  function lines(text, maxW) {
    const words = text.split(" "); const out = []; let line = "";
    for (const w of words) {
      const t = line ? line + " " + w : w;
      if (g.measureText(t).width > maxW && line) { out.push(line); line = w; } else line = t;
    }
    if (line) out.push(line);
    return out;
  }
  /** Draws at a font scale k (1 = full size). Returns the used canvas height in px. */
  function paint(head, headCls, items, k) {
    const F = (px, w = 600) => `${w} ${Math.round(px * k)}px system-ui, sans-serif`;
    g.clearRect(0, 0, BW, BH);
    g.textAlign = "left"; g.textBaseline = "alphabetic";
    g.font = F(40, 700);
    const headL = lines(head || "", BW - 60), hlh = 48 * k;
    g.font = F(34);
    const blocks = items.map((ln) => ({ ...ln, ls: lines(ln.text, BW - 84) }));
    const blh = 42 * k;
    let need = 34 * k + (headL.length ? headL.length * hlh + 18 * k : 0);
    for (const b of blocks) need += b.ls.length * blh + 28 * k;
    need += 16 * k;
    const used = Math.min(BH, need);
    rr(g, 0, 0, BW, used, 34); g.fillStyle = "rgba(250,251,253,0.94)"; g.fill(); g.lineWidth = 4; g.strokeStyle = "#a3adb8"; g.stroke();
    let y = 34 * k;
    g.font = F(40, 700); g.fillStyle = headCls === "good" ? "#1f7a46" : headCls === "miss" ? "#b03a20" : "#1c232b";
    headL.forEach((l, n) => g.fillText(l, 30, y + 36 * k + n * hlh));
    y += headL.length ? headL.length * hlh + 18 * k : 0;
    for (const b of blocks) {
      const hh = b.ls.length * blh + 18 * k;
      rr(g, 20, y, BW - 40, hh, 14); g.fillStyle = b.note ? "rgba(255,243,205,0.95)" : "rgba(235,240,246,0.95)"; g.fill();
      g.font = F(34); g.fillStyle = "#1c232b";
      b.ls.forEach((l, n) => g.fillText(l, 42, y + 35 * k + n * blh));
      y += hh + 10 * k;
    }
    return used;
  }
  /**
   * maxH: the tallest the board may be, in metres. If the text needs more, the font shrinks (down to 70%) so the
   * whole board fits between its fixed bottom edge and the top of the view.
   */
  function draw({ head, headCls, lines: items, maxH = 0.72 }) {
    const key = JSON.stringify([head, headCls, items, maxH]); if (key === last) return false; last = key;
    let k = 1, used = paint(head, headCls, items, k);
    for (let n = 0; n < 4 && used / PPM > maxH && k > 0.7; n++) { k = Math.max(0.7, k * maxH / (used / PPM)); used = paint(head, headCls, items, k); }
    // show only the used top part of the canvas
    tex.repeat.set(1, used / BH); tex.offset.set(0, 1 - used / BH);
    tex.needsUpdate = true;
    mesh.scale.set(BW / PPM, used / PPM, 1);
    usedPx = used;
    return true;
  }
  let usedPx = BH;
  const api = { mesh, draw, get usedM() { return usedPx / PPM; }, get W() { return BW / PPM; } };
  return api;
}

/** Floating arrow and label for the step the student is on. */
export function createPrompt() {
  const group = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: 0xffc21a, depthTest: true, transparent: true });
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.06, 20), mat); cone.rotation.x = Math.PI; cone.position.y = 0.03;
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.07, 12), mat); stem.position.y = 0.085;
  cone.renderOrder = stem.renderOrder = 3;
  const label = textSprite("Make your prediction", { size: 0.05, bg: "rgba(255,194,26,0.97)", depthTest: true });
  label.renderOrder = 3;
  // The label sits to the left of the arrow and level with its tip, not above it: the caption board is just above the
  // tank, and from a low or close viewpoint an overhead label projected onto the board's text.
  const LABEL_DX = -0.32, LABEL_DY = 0.03;
  group.add(cone, stem, label); group.visible = false;
  let id = null;
  /** tip: where the arrow points (parent frame). */
  function set(step, tip, t) {
    if (!step || !tip) { group.visible = false; id = null; return; }
    group.visible = true; if (step.text !== id) { label.setText(step.text); id = step.text; }
    group.position.set(tip.x, tip.y + 0.03 + Math.sin(t * 3.2) * 0.012, tip.z);
    label.position.set(LABEL_DX, LABEL_DY, 0);
  }
  return { group, set };
}
