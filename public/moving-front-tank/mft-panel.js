// Headset furniture. Nothing floats in the air except the step arrow:
//  - the console: a tilted desk on the table's front edge with five buttons, pressed by a controller ray, a poke
//    from a fingertip or a controller tip, or a hand pinch ray
//  - the caption board behind the tank, which carries every caption the desktop page shows (info line, mixing,
//    warm-front caption, piling up, apparatus limit) and the prompt or result line
//  - the step arrow and label ("Make your prediction", "Twist the valve to open", "Watch the front")
import * as THREE from "../vendor/three/three.module.min.js";
import { CON_W, CON_H, CONSOLE_BUTTONS, consoleRect, consoleHit } from "./mft-vr.js?v=20261209a";
import { textSprite } from "./mft-scene.js?v=20261212a";

export const CON_PW = 0.85;   // 0.85 m wide, the vr-kit standard panel, so 98 px canvas text is 56 px effective
const HEAD = 0;             // extra canvas rows above the buttons so the Exit VR button can be a tall target
export const CON_PH = CON_PW * (Math.round(CON_H * 1.75) + HEAD) / Math.round(CON_W * 1.75);   // 0.85 m wide, the vr-kit standard panel, so 98 px canvas text is 56 px effective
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
  const SCALE = 1.75;
  const CW = Math.round(CON_W * SCALE), CH = Math.round(CON_H * SCALE) + HEAD;
  const EXIT_RECT = { x: CW - 360, y: 8, w: 340, h: 120 };   // taller than the old 112 px header button, about 0.059 m on the 0.85 m mesh
  const canvas = document.createElement("canvas"); canvas.width = CW; canvas.height = CH;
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

  function hitExit(cx, cy) {
    return cx >= EXIT_RECT.x && cx <= EXIT_RECT.x + EXIT_RECT.w && cy >= EXIT_RECT.y && cy <= EXIT_RECT.y + EXIT_RECT.h;
  }

  function draw(v, now = performance.now()) {
    const key = JSON.stringify([v.mode, v.exag, hover, pressed && now - pressedAt < 220 ? pressed : null]);
    if (key === last) return false; last = key;
    g.clearRect(0, 0, CW, CH);
    rr(g, 0, 0, CW, CH, 44); g.fillStyle = "#131B26"; g.fill(); g.lineWidth = 8; g.strokeStyle = "#56B4E9"; g.stroke();
    g.fillStyle = "#F4EFE6"; g.font = "700 104px system-ui, sans-serif"; g.textAlign = "left"; g.textBaseline = "middle";
    g.fillText("Moving-Front Tank", 36, 68);
    // Vermillion Exit VR button in console header
    const exFlash = pressed === "exit" && now - pressedAt < 220;
    rr(g, EXIT_RECT.x, EXIT_RECT.y + (exFlash ? 5 : 0), EXIT_RECT.w, EXIT_RECT.h - (exFlash ? 5 : 0), 24);
    g.fillStyle = exFlash ? "#D55E00" : "#2A1B18"; g.fill();
    g.lineWidth = hover === "exit" ? 6 : 4; g.strokeStyle = hover === "exit" ? "#F0E442" : "#D55E00"; g.stroke();
    g.fillStyle = "#F4EFE6"; g.font = "700 98px system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText("Exit VR", EXIT_RECT.x + EXIT_RECT.w / 2, EXIT_RECT.y + EXIT_RECT.h / 2 + 4);
    for (const b of CONSOLE_BUTTONS) {
      const br = consoleRect(b);
      const r = { x: br.x * SCALE, y: br.y * SCALE + HEAD, w: br.w * SCALE, h: br.h * SCALE };
      const on = (b.id === "cold" && v.mode === "cold") || (b.id === "warm" && v.mode === "warm") || (b.id === "exag" && v.exag > 1);
      const col = b.id === "warm" ? "#D55E00" : b.id === "exag" ? "#E6A82E" : "#56B4E9";
      const flash = pressed === b.id && now - pressedAt < 220;
      rr(g, r.x, r.y + (flash ? 6 : 0), r.w, r.h - (flash ? 6 : 0), 30);
      g.fillStyle = flash ? "#F0E442" : on ? col : hover === b.id ? "#253447" : "#1C2736"; g.fill();
      g.lineWidth = hover === b.id ? 10 : 4; g.strokeStyle = hover === b.id ? "#F0E442" : on ? "#F4EFE6" : "#33465E"; g.stroke();
      g.fillStyle = flash ? "#0B1018" : on ? (b.id === "warm" ? "#F4EFE6" : "#0B1018") : "#F4EFE6";
      g.textAlign = "center"; g.textBaseline = "middle";
      const label = b.id === "exag" ? `Vertical exaggeration ${v.exag}x` : b.label;
      const room = r.w - 48;
      const size = 98; g.font = `700 ${size}px system-ui, sans-serif`;
      if (g.measureText(label).width <= room) g.fillText(label, r.x + r.w / 2, r.y + r.h / 2 + 2);
      else {
        const words = label.includes(" ") ? label.split(" ") : label.includes("-") ? [label.slice(0, label.indexOf("-") + 1), label.slice(label.indexOf("-") + 1)] : [label];
        let best = 1, gap = Infinity;
        for (let k = 1; k < words.length; k++) { const d = Math.abs(g.measureText(words.slice(0, k).join(" ")).width - g.measureText(words.slice(k).join(" ")).width); if (d < gap) { gap = d; best = k; } }
        const l1 = words.slice(0, best).join(" "), l2 = words.slice(best).join(" ");
        g.fillText(l1, r.x + r.w / 2, r.y + r.h / 2 - size * 0.56); g.fillText(l2, r.x + r.w / 2, r.y + r.h / 2 + size * 0.56);
      }
    }
    tex.needsUpdate = true; return true;
  }
  /** uv hit on the face to a button id. */
  const hitId = (uv) => hitExit(uv.x * CW, (1 - uv.y) * CH) ? "exit" : consoleHit(uv.x * CON_W, ((1 - uv.y) * CH - HEAD) / SCALE);
  /** a point in the console face's own frame (x right, y up, z out of the face) to a button id, or null. */
  function hitLocal(p) {
    const u = p.x / CON_PW + 0.5, v = 0.5 - p.y / CON_PH;
    return hitExit(u * CW, v * CH) ? "exit" : consoleHit(u * CON_W, (v * CH - HEAD) / SCALE);
  }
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
    g.font = F(72, 700);
    const headL = lines(head || "", BW - 72), hlh = 78 * k;
    g.font = F(64);
    const blocks = items.map((ln) => ({ ...ln, ls: lines(ln.text, BW - 96) }));
    const blh = 72 * k;
    let need = 28 * k + (headL.length ? headL.length * hlh + 14 * k : 0);
    for (const b of blocks) need += b.ls.length * blh + 20 * k;
    need += 14 * k;
    const used = Math.min(BH, need);
    rr(g, 0, 0, BW, used, 34); g.fillStyle = "rgba(19,27,38,0.96)"; g.fill(); g.lineWidth = 6; g.strokeStyle = "#56B4E9"; g.stroke();
    let y = 28 * k;
    g.font = F(72, 700); g.fillStyle = headCls === "good" ? "#009E73" : headCls === "miss" ? "#D55E00" : "#E6A82E";
    headL.forEach((l, n) => g.fillText(l, 36, y + 54 * k + n * hlh));
    y += headL.length ? headL.length * hlh + 14 * k : 0;
    for (const b of blocks) {
      const hh = b.ls.length * blh + 14 * k;
      rr(g, 24, y, BW - 48, hh, 16); g.fillStyle = b.note ? "rgba(42,35,22,0.95)" : "rgba(28,39,54,0.95)"; g.fill();
      g.font = F(64); g.fillStyle = b.note ? "#F0E442" : "#F4EFE6";
      b.ls.forEach((l, n) => g.fillText(l, 48, y + 52 * k + n * blh));
      y += hh + 8 * k;
    }
    return used;
  }
  /**
   * maxH: the tallest the board may be, in metres. If the text needs more, the font shrinks (down to 60%) so the
   * whole board fits between its fixed bottom edge and the top of the view.
   */
  function draw({ head, headCls, lines: items, maxH = 0.72 }) {
    const key = JSON.stringify([head, headCls, items, maxH]); if (key === last) return false; last = key;
    let k = 1, used = paint(head, headCls, items, k);
    for (let n = 0; n < 6 && used / PPM > maxH && k > 0.6; n++) { k = Math.max(0.6, k * maxH / (used / PPM)); used = paint(head, headCls, items, k); }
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
