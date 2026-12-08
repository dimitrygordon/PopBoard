// Headset control panel: a canvas drawn into a texture on a plane. Buttons are hit by uv, so a controller
// ray or a hand pinch ray works the same way. Redraw only when something on it changes.
import * as THREE from "../vendor/three/three.module.min.js";

const CW = 1024, CH = 760;
export const PANEL_W = 0.52, PANEL_H = PANEL_W * CH / CW;

export function createPanel() {
  const canvas = document.createElement("canvas"); canvas.width = CW; canvas.height = CH;
  const g = canvas.getContext("2d");
  const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(PANEL_W, PANEL_H), new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
  mesh.renderOrder = 10;
  let buttons = [];
  let hoverId = null;

  function rr(x, y, w, h, r) { g.beginPath(); g.roundRect(x, y, w, h, r); }
  function button(id, x, y, w, h, label, { on = false, color = "#2b62b8", disabled = false } = {}) {
    buttons.push({ id, x, y, w, h, disabled });
    rr(x, y, w, h, 18);
    g.fillStyle = disabled ? "#e3e7ec" : on ? color : hoverId === id ? "#dfe9f8" : "#ffffff"; g.fill();
    g.lineWidth = hoverId === id && !disabled ? 5 : 2; g.strokeStyle = hoverId === id && !disabled ? color : "#a3adb8"; g.stroke();
    g.fillStyle = disabled ? "#8a949e" : on ? "#ffffff" : "#1c232b";
    g.font = "700 38px system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText(label, x + w / 2, y + h / 2 + 2);
  }

  /** v: { mode, dT, Q, open, canOpen, speed, labels, prompt, lines[] } */
  function draw(v) {
    buttons = [];
    g.clearRect(0, 0, CW, CH);
    rr(0, 0, CW, CH, 36); g.fillStyle = "rgba(250,251,253,0.96)"; g.fill();
    g.lineWidth = 3; g.strokeStyle = "#a3adb8"; g.stroke();
    g.textAlign = "left"; g.textBaseline = "alphabetic"; g.fillStyle = "#1c232b";
    g.font = "800 44px system-ui, sans-serif"; g.fillText("Moving-Front Tank", 36, 64);
    button("cold", 36, 92, 300, 84, "Cold front", { on: v.mode === "cold" });
    button("warm", 352, 92, 300, 84, "Warm front", { on: v.mode === "warm", color: "#c4472a" });
    button("labels", 668, 92, 320, 84, v.labels ? "Labels on" : "Labels off");
    // temperature difference
    g.font = "600 34px system-ui, sans-serif"; g.fillStyle = "#4c5865"; g.textAlign = "left";
    g.fillText("Temperature difference", 36, 232);
    button("dT-", 36, 248, 96, 80, "\u2212"); button("dT+", 330, 248, 96, 80, "+");
    g.font = "800 44px system-ui, sans-serif"; g.fillStyle = "#1c232b"; g.textAlign = "center"; g.fillText(`${v.dT} \u00b0C`, 231, 302);
    g.font = "600 34px system-ui, sans-serif"; g.fillStyle = "#4c5865"; g.textAlign = "left";
    g.fillText("Inflow rate", 470, 232);
    button("Q-", 470, 248, 96, 80, "\u2212"); button("Q+", 800, 248, 96, 80, "+");
    g.font = "800 44px system-ui, sans-serif"; g.fillStyle = "#1c232b"; g.textAlign = "center"; g.fillText(`${v.Q.toFixed(2)} L/s`, 683, 302);
    button("valve", 36, 352, 360, 92, v.open ? "Close valve" : "Open valve", { on: v.canOpen && !v.open, disabled: !v.canOpen });
    button("replay", 412, 352, 190, 92, "Replay");
    button("reset", 618, 352, 190, 92, "Reset");
    button("speed", 824, 352, 164, 92, `${v.speed}x`);
    // prompt and readouts
    g.textAlign = "left"; g.fillStyle = v.promptColor || "#1c232b"; g.font = "700 36px system-ui, sans-serif";
    wrap(v.prompt || "", 36, 500, CW - 72, 44, 2);
    g.fillStyle = "#4c5865"; g.font = "600 32px system-ui, sans-serif";
    (v.lines || []).slice(0, 4).forEach((ln, i) => g.fillText(ln, 36, 610 + i * 40));
    tex.needsUpdate = true;
  }
  function wrap(text, x, y, maxW, lh, maxLines) {
    const words = text.split(" "); let line = "", n = 0;
    for (const w of words) {
      const t = line ? line + " " + w : w;
      if (g.measureText(t).width > maxW && line) { g.fillText(line, x, y + n * lh); line = w; n++; if (n >= maxLines) return; }
      else line = t;
    }
    if (line && n < maxLines) g.fillText(line, x, y + n * lh);
  }
  /** uv from a raycast hit to a button id (or "panel"). */
  function hitId(uv) {
    const px = uv.x * CW, py = (1 - uv.y) * CH;
    const b = buttons.find((b) => px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h);
    return b ? (b.disabled ? "panel" : b.id) : "panel";
  }
  function setHover(id) { if (id === hoverId) return false; hoverId = id; return true; }
  return { mesh, draw, hitId, setHover };
}
