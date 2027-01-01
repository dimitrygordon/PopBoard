// Gravity Force Lab VR: the in-headset panel. One canvas texture, drawn from the same sceneModel() and controlsFor()
// as the page: title, the prediction chips, the reveal, the readout dial (Leo's spec), the lines, the controls, the
// scene tabs and the help levels. Pointed at with a controller ray or a hand pinch (three's WebXR controllers).
import { INK, CREAM } from "./gf-props.js";
import { pretty } from "./gf-scenes.js";

export const XRP = { W: 1024, H: 1792, M: 0.85 };  // 56 px on 1024 px canvas = 56.0 effective px at 1204.7 px/m
/** World-locked spawn: metres in front of the head, and how far below the eyes. */
export const PANEL_SPAWN = { dist: 1.10, below: 0.01, minHeadY: 0.4, waitFrames: 8, maxWaitFrames: 45 };
/** True once the XR viewer pose has settled (not the 0,0,0 origin or a local-floor height guess). */
export function panelPoseReady(headPos, frames) {
  if (frames < PANEL_SPAWN.waitFrames) return false;
  const y = headPos && headPos.y, len2 = headPos && headPos.lengthSq ? headPos.lengthSq() : 0;
  if (frames < PANEL_SPAWN.maxWaitFrames && (len2 < 0.01 || y < PANEL_SPAWN.minHeadY)) return false;
  return true;
}
const FONT = (px, w = 600) => `${w} ${px}px Inter, -apple-system, system-ui, sans-serif`;
/** Readout sizes: main value 96 px on a 1280 px/m panel is 7.5 cm tall, about 3.6 degrees at 1.2 m (over 56 headset px). */
export const READOUT = { mainPx: 96, subScale: 0.6, subAlpha: 0.7, ink: INK, dial: CREAM };
/** Word-wrap that never drops a word. measure(text) returns width in the current font. */
export function wrapLines(measure, text, maxW) {
  const words = String(text).split(" ").filter((w) => w.length); const lines = []; let line = "";
  for (const wd of words) { const t = line ? line + " " + wd : wd; if (line && measure(t) > maxW) { lines.push(line); line = wd; } else line = t; }
  if (line) lines.push(line); return lines;
}


export class XRPanel {
  constructor(THREE) {
    this.T = THREE; const c = document.createElement("canvas"); c.width = XRP.W; c.height = XRP.H; this.c = c; this.g = c.getContext("2d");
    this.tex = new THREE.CanvasTexture(c); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.minFilter = THREE.LinearFilter; this.tex.generateMipmaps = false;
    const h = XRP.M * XRP.H / XRP.W;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(XRP.M, h), new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
    this.mesh.renderOrder = 60; this.mesh.frustumCulled = false; this.mesh.visible = false;
    this.cursor = new THREE.Mesh(new THREE.RingGeometry(0.006, 0.011, 24), new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, depthWrite: false, transparent: true }));
    this.cursor.renderOrder = 61; this.cursor.visible = false; this.mesh.add(this.cursor);
    // handle bar above the panel: grip or a hand pinch here moves the panel (Dimitry, from Stellar Life)
    const handle = new THREE.Mesh(new THREE.BoxGeometry(XRP.M * 0.92, 0.04, 0.035), new THREE.MeshBasicMaterial({ color: 0xF3E9D2, toneMapped: false }));
    handle.position.set(0, h / 2 + 0.03, 0.01); handle.renderOrder = 62; handle.userData.handle = true; this.mesh.add(handle); this.handle = handle;
    this.userMoved = false;
    this._grabLocal = new THREE.Matrix4(); this.hits = []; this.hover = null; this.key = ""; this.ray = new THREE.Raycaster();
  }
  /** Comfortable reading pose, world-locked: 1.10 m in front of the head's yaw, slightly below eye level, facing the student, no side offset. */
  spawnInView(headPos, headQuat) {
    const T = this.T;
    const fwd = new T.Vector3(0, 0, -1).applyQuaternion(headQuat); fwd.y = 0;
    if (fwd.lengthSq() < 1e-8) fwd.set(0, 0, -1); else fwd.normalize();
    const pos = new T.Vector3(headPos.x + fwd.x * PANEL_SPAWN.dist, headPos.y - PANEL_SPAWN.below, headPos.z + fwd.z * PANEL_SPAWN.dist);
    this.mesh.position.copy(pos);
    this.mesh.lookAt(headPos.x, headPos.y, headPos.z);
    this.mesh.updateMatrixWorld();
    this.userMoved = false;
  }
  /** After a grab, stay exactly here in world space and face the student once. Later head motion must not move it. */
  pinInWorld(headPos) {
    this.mesh.lookAt(headPos.x, headPos.y, headPos.z);
    this.mesh.updateMatrixWorld();
    this.userMoved = true;
  }
  beginGrab(obj) { obj.updateMatrixWorld(); this.mesh.updateMatrixWorld(); this._grabLocal.copy(obj.matrixWorld).invert().multiply(this.mesh.matrixWorld); }
  followGrab(obj) { obj.updateMatrixWorld(); const w = obj.matrixWorld.clone().multiply(this._grabLocal); w.decompose(this.mesh.position, this.mesh.quaternion, new this.T.Vector3()); }
  hitHandle(origin, dir) {
    if (!this.mesh.visible) return false; this.mesh.updateMatrixWorld();
    this.ray.set(origin, dir); return this.ray.intersectObject(this.handle, false).length > 0;
  }
  nearHandle(worldPoint, radius = 0.1) {
    if (!this.mesh.visible || !worldPoint) return false; this.mesh.updateMatrixWorld();
    return this.handle.getWorldPosition(new this.T.Vector3()).distanceTo(worldPoint) < radius;
  }
  /** Map a local point on the panel (metres, origin at the centre, +y up) to a button id, or "panel", or null if off the card. */
  idAtLocal(local) {
    const hm = XRP.M * XRP.H / XRP.W, hw = XRP.M / 2, hh = hm / 2;
    if (Math.abs(local.x) > hw || Math.abs(local.y) > hh) return null;
    const x = (local.x / XRP.M + 0.5) * XRP.W, y = (0.5 - local.y / hm) * XRP.H;
    for (const r of this.hits) if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return r.id;
    return "panel";
  }
  pick(origin, dir) {
    if (!this.mesh.visible) return null; this.mesh.updateMatrixWorld();
    this.ray.set(origin, dir); const h = this.ray.intersectObject(this.mesh, false)[0];
    if (!h || !h.uv) { this.cursor.visible = false; return null; }
    const x = h.uv.x * XRP.W, y = (1 - h.uv.y) * XRP.H; const p = this.mesh.worldToLocal(h.point.clone()); this.cursor.position.set(p.x, p.y, 0.002); this.cursor.visible = true;
    for (const r of this.hits) if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return r.id;
    return "panel";
  }
  /** Hand poke: a fingertip near the front face of the panel, after the panel has been moved too. */
  poke(worldPoint, depth = 0.03) {
    if (!this.mesh.visible || !worldPoint) return null; this.mesh.updateMatrixWorld();
    const local = this.mesh.worldToLocal(worldPoint.clone());
    if (local.z < -0.02 || local.z > depth) return null;
    return this.idAtLocal(local);
  }
  draw(M, controls, tabs, helps, force = false) {
    const key = JSON.stringify([M.title, M.lines, M.cards, M.predict, M.reveal, M.result, M.readout, controls, tabs, helps, this.hover, M.sort, M.wrongOpen, M.whyOpen, M.log]);
    if (!force && key === this.key) return; this.key = key;
    const g = this.g, W = XRP.W, H = XRP.H, hy = H - 104; g.clearRect(0, 0, W, H); this.hits = [];
    g.fillStyle = "rgba(19,27,38,0.96)"; g.beginPath(); g.roundRect ? g.roundRect(0, 0, W, H, 40) : g.rect(0, 0, W, H); g.fill();
    g.strokeStyle = "#33465E"; g.lineWidth = 3; g.stroke();
    let y = 24;
    // scene tabs (two rows so every label has >= 12 px gap and zero overlap)
    let x = 16;
    const tabGap = 8, row1Count = Math.ceil(tabs.length / 2), tabH = 72;
    g.font = FONT(56, 650);
    for (let r = 0; r < 2; r++) {
      const slice = r === 0 ? tabs.slice(0, row1Count) : tabs.slice(row1Count);
      if (!slice.length) continue;
      const avail = W - 32 - (slice.length - 1) * tabGap;
      const ws = slice.map((t) => g.measureText(t.label).width + 20);
      const sum = ws.reduce((a, b) => a + b, 0) || 1;
      const extra = Math.max(0, (avail - sum) / slice.length);
      x = 16;
      slice.forEach((t, idx) => { const tw = sum > avail ? ws[idx] * (avail / sum) : ws[idx] + extra; this.btn(t.id, t.label, x, y, tw, tabH, t.on, t.disabled); x += tw + tabGap; });
      y += tabH + 10;
    }
    y += 4;
    g.fillStyle = "#A9B0D0"; g.font = FONT(56, 600); g.fillText(M.kicker || "", 40, y + 52); y += 64;
    g.fillStyle = "#FFFFFF"; g.font = FONT(68, 700); g.fillText(M.title || "", 40, y + 64); y += 82;
    const bodyPx = M.figure ? 56 : 56; let lead = 1.16;
    const wrap = (text, px, col, maxLines = 12, wgt = 600) => { const sz = Math.max(56, px); g.font = FONT(sz, wgt); g.fillStyle = col;
      for (const line of wrapLines((t) => g.measureText(t).width, text, W - 80).slice(0, maxLines)) { g.fillText(line, 40, y + sz); y += sz * lead; } };
    // predict strip
    if (M.predict) {
      wrap(M.predict.text, 56, "#C9BDFF", 3, 600); y += 8; x = 40;
      const ch = 76, cy = 84;
      M.predict.ids.forEach((id, i) => { const lab = M.predict.chips[i]; g.font = FONT(56, 650); const w = Math.max(190, Math.min(W - 80, g.measureText(lab).width + 44)); if (x + w > W - 30) { x = 40; y += cy; }
        const on = M.predict.order ? (M.predict.progress || []).includes(lab) : M.predict.picked === lab; this.btn("predict:" + id, M.predict.order && on ? `${(M.predict.progress || []).indexOf(lab) + 1}. ${lab}` : lab, x, y, w, ch, on, M.predict.picked != null && M.predict.order); x += w + 10; });
      y += 88;
    }
    if (M.reveal) { wrap(`You picked: ${M.reveal.picked}`, 56, "#C9BDFF", 2); wrap(`The model: ${M.reveal.model}`, 56, "#AACDFF", 2); if (M.result) wrap(M.result, 56, "#F2F4FF", 3, 600); y += 6; }
    // readout dial (Leo): Inter semibold tabular figures, warm ink on a cream dial, 2% inner shadow, no glow
    if (M.readout) {
      const second = M.readout.second; const dw = second ? (W - 100) * 0.62 : W - 80, dh = (M.readout.sub || M.readout.unit) ? 256 : 196;
      this.dial(40, y, dw, dh, M.readout.label, M.readout.main, M.readout.sub || M.readout.unit, !M.readout.sub);
      if (second) this.dial(40 + dw + 20, y, W - 100 - dw, dh, second.label, second.main, null);
      y += dh + 16;
    }
    // S3 recorded readings: one compact row per world already weighed (only the student's, or only the robot's)
    if (M.log && M.log.rows.length) {
      g.fillStyle = "#A9B0D0"; g.font = FONT(56, 650); g.fillText(M.log.title, 40, y + 52); y += 66;
      const cols = 1, cw = W - 80, rh = 66;
      M.log.rows.forEach((r, i) => { const cx = 40, cy = y + i * rh;
        g.fillStyle = "#E6E9F8"; g.font = FONT(56, 650); g.fillText(r.name, cx, cy + 52);
        g.fillStyle = "#C3C9E6"; g.font = FONT(56, 600); g.fillText(`${pretty(r.main)}, ${r.sub.replace(/^about /, "")}`, cx + cw * 0.44, cy + 52); });
      y += M.log.rows.length * rh + 10;
    }
    // S6: the live equation tiles (Leo's round 8 frame), drawn on cream like the dial
    if (M.tiles) {
      const tw = (W - 80 - 16) / 2, th = 180; M.tiles.forEach((t, i) => {
        const col = i % 2, row = Math.floor(i / 2); const tx = 40 + col * (tw + 16), ty = y + row * (th + 10);
        g.fillStyle = t.glow ? "#F7E2B8" : CREAM; g.beginPath(); g.roundRect ? g.roundRect(tx, ty, tw, th, 24) : g.rect(tx, ty, tw, th); g.fill();
        g.fillStyle = INK; g.font = FONT(56, 700); g.fillText(pretty(t.sym), tx + 18, ty + 58);
        g.font = FONT(56, 600); if ("fontVariantNumeric" in g) g.fontVariantNumeric = "tabular-nums"; g.fillText(pretty(t.val), tx + 18, ty + 118);
        const unit = pretty(t.unit || ""); if (unit && unit.length <= 18) { g.globalAlpha = 0.75; g.font = FONT(56, 400); g.fillText(unit, tx + 18, ty + 166); g.globalAlpha = 1; }
      });
      y += 2 * (th + 10) + 8;
      g.fillStyle = "#FFFFFF"; g.font = FONT(56, 650); g.fillText(`F = G m\u2081 m\u2082 / r\u00B2 = ${pretty(M.force)}`, 40, y + 56); y += 72;
      const rt = M.tiles.find((t) => t.id === "r");
      if (rt && rt.bubble) { g.fillStyle = "#E8A85A"; g.font = FONT(56, 650); g.fillText(pretty(rt.bubble), 40, y + 56); y += 72; }
    }
    if (M.figure && M.view !== "sort") {
      const mainBody = [...(M.cards || []).slice(0, 1).map((c) => [c, "#E6E9F8"]), ...(M.lines || []).slice(0, 2).map((l) => [l, "#C3C9E6"])];
      // the controls always fit: reserve their rows first, then size the body text into what is left (56 px, down to 40)
      const ctrRoom = this.controlRows(controls) * 86 + 20;
      const bodyPx2 = 56; g.font = FONT(bodyPx2, 600);
      const linesAt = (q) => { g.font = FONT(q, 600); let u = 0; for (const [text] of mainBody) u += q * wrapLines((s) => g.measureText(s).width, text, W - 80).length; return u; };
      let units = linesAt(bodyPx2);
      const room = Math.max(units, (hy - Math.max(150, ctrRoom)) - y);
      lead = Math.min(1.16, Math.max(1.04, room / Math.max(1, units)));
      for (const [text, col] of mainBody) wrap(text, bodyPx2, col, 4, 600);
      const extra = (M.lines || []).slice(2, 5);
      if (extra.length) {
        g.font = FONT(56, 600);
        let need = 0; for (const text of extra) need += 56 * wrapLines((s) => g.measureText(s).width, text, W - 80).length;
        if (y + need * 1.08 + Math.max(150, ctrRoom) <= hy) { const saved = lead; lead = 1.08; for (const text of extra) wrap(text, 56, "#C3C9E6", 2, 600); lead = saved; }
      }
    } else {
      if (M.view !== "sort") for (const c of (M.cards || []).slice(0, 1)) wrap(c, 56, "#E6E9F8", 3, 600);
      for (const l of (M.lines || []).slice(0, M.view === "sort" ? 0 : 4)) wrap(l, 56, "#C3C9E6", 2, 600);
    }
    if (M.whyOpen && M.why) { wrap(M.why.text, 56, "#E3DBFF", 3, 600); wrap(M.why.foot, 56, "#A9B0D0", 1, 600); }
    if ((M.wrongOpen || M.view === "sort") && M.wrong && M.view !== "sort") M.wrong.forEach((w, i) => wrap(`${i + 1}. ${w}`, 56, "#E3DBFF", 2, 600));
    // S5 sort (two bins): Real / Model buttons per card
    if (M.sort && M.view === "sort") {
      y += 8;
      const colW = (W - 80 - 20) / 2, btnH = 80, typ = 56, lineH = typ * 1.15, maxW = colW - 16;
      g.font = FONT(typ, 550);
      const packed = M.sort.map((c, i) => { const lines = wrapLines((t) => g.measureText(t).width, c.text, maxW); return { c, i, col: i % 2, lines, h: 12 + lineH * Math.max(1, lines.length) + 10 + btnH + 16 }; });
      for (let row = 0; row * 2 < packed.length; row++) {
        const pair = packed.slice(row * 2, row * 2 + 2); const rowH = Math.max(...pair.map((p) => p.h));
        for (const item of pair) {
          const tx = 40 + item.col * (colW + 20), ty = y;
          g.font = FONT(typ, 550); g.fillStyle = "#E6E9F8"; let yy = ty + typ;
          for (const line of item.lines) { g.fillText(line, tx, yy); yy += lineH; }
          const byCard = ty + 12 + lineH * item.lines.length + 8;
          this.btn(`sort:${item.c.id}:real`, "Real", tx, byCard, (colW - 16) / 2, btnH, item.c.picked === "real");
          this.btn(`sort:${item.c.id}:model`, "Model", tx + (colW - 16) / 2 + 16, byCard, (colW - 16) / 2, btnH, item.c.picked === "model");
        }
        y += rowH;
      }
      y += 8;
    }
    // controls sit under the content, never over it; help stays at the bottom
    let by = y + 16; const bh = 76, step = 84;
    if (by + bh > hy) by = Math.max(y + 4, hy - bh - 4);
    x = 40;
    for (const b of controls.filter((c) => !/^sort:/.test(c.id))) { g.font = FONT(56, 650); const w = Math.max(170, Math.min(460, g.measureText(b.label).width + 44)); if (x + w > W - 30) { x = 40; by += step; } if (by + bh > hy) break; this.btn(b.id, b.label, x, by, w, bh, !!b.on || !!b.primary, b.disabled); x += w + 10; }
    x = 24; g.textAlign = "left"; g.fillStyle = "#A9B0D0"; g.font = FONT(56, 600); g.fillText("Help", x, hy + 56); x += 132;
    const hw = Math.floor((W - 24 - x - (helps.length - 1) * 8) / Math.max(1, helps.length));
    for (const h of helps) { this.btn(h.id, h.label, x, hy, hw, 76, h.on, h.disabled); x += hw + 8; }
    this.tex.needsUpdate = true;
  }
  /** Rows the control buttons take, with the same wrap as draw(). */
  controlRows(controls) {
    const g = this.g; let x = 40, rows = 1; g.font = FONT(56, 650);
    for (const b of controls.filter((c) => !/^sort:/.test(c.id))) { const w = Math.max(170, Math.min(460, g.measureText(b.label).width + 44)); if (x + w > XRP.W - 30) { x = 40; rows++; } x += w + 10; }
    return rows;
  }
  dial(x, y, w, h, label, main, sub, subIsUnit) {
    const g = this.g; main = pretty(main); g.fillStyle = READOUT.dial; g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, 28) : g.rect(x, y, w, h); g.fill();
    const sh = g.createLinearGradient(0, y, 0, y + h * 0.2); sh.addColorStop(0, "rgba(42,36,32,0.02)"); sh.addColorStop(1, "rgba(42,36,32,0)"); g.fillStyle = sh; g.fill();
    if ("fontVariantNumeric" in g) g.fontVariantNumeric = "tabular-nums";
    g.fillStyle = READOUT.ink; g.globalAlpha = 0.7; g.font = FONT(56, 600); g.fillText(label || "", x + 24, y + 58); g.globalAlpha = 1;
    let px = READOUT.mainPx; g.font = FONT(px, 600); while (g.measureText(main).width > w - 48 && px > 56) { px -= 4; g.font = FONT(px, 600); }
    const mainBase = y + 66 + px * 0.88; g.fillText(main, x + 24, mainBase);
    if (sub) { const subPx = Math.max(56, Math.round(READOUT.mainPx * READOUT.subScale * (subIsUnit ? 0.6 : 1))); g.globalAlpha = READOUT.subAlpha; g.font = FONT(subPx, 600); const gap = 0.16 * subPx; g.fillText(sub, x + 24, mainBase + gap + subPx * 0.85); g.globalAlpha = 1; }
  }
  btn(id, label, x, y, w, h, on, disabled) {
    const g = this.g; const hov = this.hover === id;
    g.fillStyle = disabled ? "rgba(255,255,255,0.05)" : on ? "rgba(127,178,255,0.42)" : hov ? "rgba(255,255,255,0.22)" : "rgba(255,255,255,0.12)";
    g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, h / 2) : g.rect(x, y, w, h); g.fill(); if (on || hov) { g.strokeStyle = "rgba(170,205,255,0.9)"; g.lineWidth = 3; g.stroke(); }
    g.fillStyle = disabled ? "#6E7B8B" : on ? "#0B1018" : "#F4EFE6"; g.font = FONT(56, 650); g.textAlign = "center"; g.fillText(label, x + w / 2, y + h * 0.68); g.textAlign = "left";
    if (!disabled) this.hits.push({ id, x, y, w, h });
  }
}

/** Trigger or pinch: grab only when the ray hits the handle, so grabbing never clicks a chip. Grip squeeze: grab if the
 *  ray hits the handle or the grip is near it. After a move, pick() still hits the same chips because it uses the panel's world transform. */
export function panelInputAt(panel, origin, dir, gripPoint, mode = "select") {
  const aim = !!(origin && dir && panel.hitHandle(origin, dir));
  if (mode === "select") {
    if (aim) return { grab: true };
    const id = origin && dir ? panel.pick(origin, dir) : null;
    if (id && id !== "panel" && id !== "handle") return { click: id };
    return { id: id || null };
  }
  if (aim || (gripPoint && panel.nearHandle(gripPoint))) return { grab: true };
  return { id: null };
}

/** S3 walking in the headset (Dimitry t507). The lab never moves the student's body: it shifts the reference space by a
 *  rig offset, so world = real room position + rig. Real steps always count; the rig only helps a small room reach
 *  every pad. RIG.glide is the right-thumbstick walk speed in m/s (gentle, comfort first); RIG.dead is the stick dead zone. */
export const RIG = Object.freeze({ glide: 0.9, dead: 0.2, maxR: 4 });
/** Teleport so the head lands on target (XZ): the new rig offset. */
export function rigTeleport(rig, head, target) {
  const r = { x: rig.x + target.x - head.x, z: rig.z + target.z - head.z };
  const d = Math.hypot(r.x, r.z); if (d > RIG.maxR) { r.x *= RIG.maxR / d; r.z *= RIG.maxR / d; }
  return r;
}
/** Right-stick glide, relative to where the head faces (yaw, radians, 0 = -Z). Stick up (negative y) walks forward. */
export function rigGlide(rig, sx, sy, yaw, dt) {
  const ax = Math.abs(sx) > RIG.dead ? sx : 0, ay = Math.abs(sy) > RIG.dead ? sy : 0;
  if (!ax && !ay) return rig;
  const f = -ay * RIG.glide * dt, st = ax * RIG.glide * dt; const c = Math.cos(yaw), s = Math.sin(yaw);
  const r = { x: rig.x + (-s) * f + c * st, z: rig.z + (-c) * f + (-s) * st };
  const d = Math.hypot(r.x, r.z); if (d > RIG.maxR) { r.x *= RIG.maxR / d; r.z *= RIG.maxR / d; }
  return r;
}
/** The XRRigidTransform position for getOffsetReferenceSpace: the offset space's origin sits at -rig in the room. */
export function rigOrigin(rig) { return { x: -rig.x, y: 0, z: -rig.z, w: 1 }; }

/** Gamepad mapping (xr-standard): right A fires a marble, right thumbstick press next scene, left thumbstick X steps a chip,
 *  left thumbstick press brings the panel in front, left X held pauses motion, grip or a hand pinch on the panel handle
 *  moves the panel and pins it in world space, B or Y shows or hides the panel (handled in ns-input). Returns edge events for this frame. */
export function readPads(sources, prev) {
  const ev = { fire: false, nextScene: false, chip: 0, pause: false, stickX: 0, stickY: 0, bringPanel: false };
  for (const src of sources || []) {
    const gp = src && src.gamepad; if (!gp) continue; const hand = src.handedness; const p = prev[hand] || (prev[hand] = { a: false, stick: false, chip: 0 });
    const pressed = (i) => !!(gp.buttons[i] && gp.buttons[i].pressed);
    if (hand === "right") { const a = pressed(4); if (a && !p.a) ev.fire = true; p.a = a; const st = pressed(3); if (st && !p.stick) ev.nextScene = true; p.stick = st; ev.stickX = gp.axes.length >= 4 ? gp.axes[2] : 0; ev.stickY = gp.axes.length >= 4 ? gp.axes[3] : 0; }
    if (hand === "left") { ev.pause = pressed(4); const st = pressed(3); if (st && !p.stick) ev.bringPanel = true; p.stick = st; const x = gp.axes.length >= 4 ? gp.axes[2] : 0; const d = x > 0.7 ? 1 : x < -0.7 ? -1 : 0; if (d && d !== p.chip) ev.chip = d; p.chip = d; }
  }
  return ev;
}
