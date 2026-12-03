// Stellar Life Cycle VR: the in-headset panel. One canvas texture: the live H-R diagram on top, then the caption card,
// the prediction, the reveal, readouts and chips, then the life timeline and the controls, all from the same UI model the
// page uses. Pointed at with a controller ray, a hand pinch or a fingertip poke.
// v2 (Dimitry): the panel can be moved out of the way, copied from Gravity Force VR (public/gravity-force/gf-xr.js):
// a handle bar above the panel; grip, or a pinch or trigger on the handle, grabs it; a ray grabs only on the handle, so a
// drag never clicks; after a move the panel keeps its place and turns to face the student; hit-testing follows the panel.
// Layout v2: every block is placed in its own band and recorded in this.boxes, so nothing can draw over anything else
// (tests/stellar-life-v2.test.mjs checks the boxes never overlap in every state).
import { drawHR } from "./sl-hr.js";

/** Least time between two unforced repaints of the headset panel texture (ms): about 3 per second while a life plays. */
export const PANEL_REDRAW_MS = 330;
export const XRP = { W: 1024, H: 1536, M: 0.8, HC: 922 };   // HC: the gallery lectern's height in texture px (Leo round 8: 60 percent, same width)   // texture px and panel width in metres (1280 px per metre, as Gravity Force)
export const PANEL_SPAWN = { dist: 1.0, below: 0.3, afterFrames: 3, leftDeg: 46,   // journey: 1.0 m out, centre a little below the eyes, turned leftDeg to the viewer's left so a star opens unblocked (it still faces the viewer; a grab moves it anywhere)
  // Leo round 8, gallery lectern: the short panel (XRP.HC) placed for the viewer's own eye height. It aims for downDeg below the eyes at
  // dist (level distance) and tries the nearest poses until its bottom edge is at least floorClear above the floor and its top edge (with
  // the handle) at least clearDeg below eye level, under the shelf's lowest text (about 29.7 deg down) plus 3 deg; tilt: the face turned up from upright.
  lectern: { dist: 0.9, downDeg: 45, tiltDeg: 70, floorClear: 0.35, clearDeg: 33.2, scale: 1 } };
const FONT = (px, w = 600) => `${w} ${px}px Inter, -apple-system, system-ui, sans-serif`;
/** Leo round 8: the smallest text on the gallery lectern, texture px. */
export const LECTERN_PX = 56;
/** Calm lines, then the two sound toggles (both off until the student turns them on). */
export const soundToggles = (M) => [{ id: "calm", label: M.calm ? "Calm lines: on" : "Calm lines", on: !!M.calm },
  { id: "narration", label: M.sound && M.sound.narration ? "Narration: on" : "Narration", on: !!(M.sound && M.sound.narration) },
  { id: "music", label: M.sound && M.sound.music ? "Music: on" : "Music", on: !!(M.sound && M.sound.music) }];
export const LECTERN_DOCK = 24;   // Leo round 9: px between the lectern text and the controls docked under it
export const XRL = { pad: 40, hrH: 500, ctlTop: 1536 - 330, tlY: 1536 - 316, tlH: 56, togY: 1536 - 236, btnY: 1536 - 128, btnH: 88 };
/** Word-wrap that never drops a word. measure(text) returns width in the current font. */
export function wrapLines(measure, text, maxW) {
  const words = String(text).split(" ").filter((w) => w.length); const lines = []; let line = "";
  for (const wd of words) { const t = line ? line + " " + wd : wd; if (line && measure(t) > maxW) { lines.push(line); line = wd; } else line = t; }
  if (line) lines.push(line); return lines;
}
/** True when two boxes {x, y, w, h} overlap by more than a pixel. */
export const overlaps = (a, b) => a.x < b.x + b.w - 1 && b.x < a.x + a.w - 1 && a.y < b.y + b.h - 1 && b.y < a.y + a.h - 1;

/** Leo round 8: the gallery lectern's pose for this eye height (metres above the floor): the first of the nearest poses to the aim
 *  (downDeg at dist, tiltDeg) whose bottom edge clears the floor by floorClear and whose top edge (with the handle) is clearDeg or more
 *  below eye level. Returns { dist, downDeg, tiltDeg, bottom, topDeg }. */
export function lecternPose(eyeY) {
  const L = PANEL_SPAWN.lectern, hh = XRP.M * XRP.HC / XRP.W / 2, D = Math.PI / 180; let best = null;
  const at = (dist, downDeg, tiltDeg) => { const c = eyeY - dist * Math.tan(downDeg * D), t = tiltDeg * D, yt = c + (hh + 0.05) * Math.cos(t), xt = dist + (hh + 0.05) * Math.sin(t);
    return { dist, downDeg, tiltDeg, bottom: c - hh * Math.cos(t), topDeg: Math.atan2(eyeY - yt, xt) / D }; };
  for (let dd = 0; dd <= 30; dd++) for (let k = 0; k <= 8; k++) for (const tilt of [L.tiltDeg, L.tiltDeg + 5, L.tiltDeg - 5, L.tiltDeg + 10]) {
    const p = at(Math.max(0.45, L.dist - 0.05 * k), L.downDeg + dd * 0.5, tilt); const cost = dd * 0.5 + k * 1.5 + Math.abs(tilt - L.tiltDeg) * 0.2;
    if (p.bottom >= L.floorClear && p.topDeg >= L.clearDeg && (!best || cost < best.cost)) best = { ...p, cost }; }
  return best || at(L.dist, L.downDeg, L.tiltDeg);
}
export class XRPanel {
  constructor(THREE) {
    this.T = THREE; const c = document.createElement("canvas"); c.width = XRP.W; c.height = XRP.H; this.c = c; this.g = c.getContext("2d");
    this.hr = document.createElement("canvas"); this.hr.width = XRP.W - 2 * XRL.pad; this.hr.height = XRL.hrH; this.hrRect = { x: XRL.pad, y: 24, w: this.hr.width, h: this.hr.height };
    this.tex = new THREE.CanvasTexture(c); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.minFilter = THREE.LinearFilter; this.tex.generateMipmaps = false;
    const h = XRP.M * XRP.H / XRP.W; this.geoFull = new THREE.PlaneGeometry(XRP.M, h);
    // the short lectern shows only the top HC px of the texture, so a hit's uv still maps straight to texture px
    this.fitH = 0; this.geoShort = null; this.fitShort(XRP.HC);
    this.mesh = new THREE.Mesh(this.geoFull, new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
    this.mesh.renderOrder = 60; this.mesh.frustumCulled = false; this.mesh.visible = false;
    this.cursor = new THREE.Mesh(new THREE.RingGeometry(0.006, 0.011, 24), new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, depthWrite: false, transparent: true }));
    this.cursor.renderOrder = 61; this.cursor.visible = false; this.mesh.add(this.cursor);
    // handle bar above the panel: grip or a hand pinch here moves the panel (as Gravity Force VR)
    const handle = new THREE.Mesh(new THREE.BoxGeometry(XRP.M * 0.92, 0.04, 0.035), new THREE.MeshBasicMaterial({ color: 0xF3E9D2, toneMapped: false }));
    handle.position.set(0, h / 2 + 0.03, 0.01); handle.renderOrder = 62; handle.userData.handle = true; this.mesh.add(handle); this.handle = handle;
    this.spawned = false; this.frames = 0;
    this._grabLocal = new THREE.Matrix4(); this.hits = []; this.boxes = []; this.hover = null; this.key = ""; this.last = 0; this.ray = new THREE.Raycaster();
  }
  /** WORLD-LOCKED (Dimitry, after testing Gravity VR on the Quest): the panel never follows the head. It spawns once, front and
   *  centre, from the real viewer pose a few frames into the session; after that only a grab (or "bring panel here") moves it. */
  spawnPose(headPos, headQuat, centred = false) {
    const T = this.T; const f = new T.Vector3(0, 0, -1).applyQuaternion(headQuat); f.y = 0; if (f.lengthSq() < 1e-6) f.set(0, 0, -1); f.normalize();
    if (this.pose === "lectern") {   // Leo rounds 5 to 8 (gallery): the short lectern, centred below the shelf, its face tilted up toward you, clear of the floor
      const L = lecternPose(headPos.y); const pos = headPos.clone().addScaledVector(f, L.dist); pos.y = headPos.y - L.dist * Math.tan(L.downDeg * Math.PI / 180);
      const m = new T.Object3D(); m.position.copy(pos); m.lookAt(headPos.x, pos.y, headPos.z); m.rotateX(-L.tiltDeg * Math.PI / 180); return { pos, quat: m.quaternion.clone(), scale: 1, ...L };
    }
    if (!centred) f.applyAxisAngle(new T.Vector3(0, 1, 0), PANEL_SPAWN.leftDeg * Math.PI / 180);   // a positive turn about +Y swings the forward direction to the left
    const pos = headPos.clone().addScaledVector(f, PANEL_SPAWN.dist); pos.y = headPos.y - PANEL_SPAWN.below;
    const m = new T.Object3D(); m.position.copy(pos); m.lookAt(headPos.x, headPos.y, headPos.z); return { pos, quat: m.quaternion.clone(), scale: 1 };
  }
  /** Put the panel at its spawn pose now (first spawn, and a lane pick). centred: the "bring panel here" action puts it dead ahead instead of off to the left. */
  bringHere(headPos, headQuat, centred = false) { const p = this.spawnPose(headPos, headQuat, centred); this.setShort(this.pose === "lectern"); this.mesh.position.copy(p.pos); this.mesh.quaternion.copy(p.quat); this.mesh.scale.setScalar(p.scale); this.spawnedAs = this.pose || "journey"; this.mesh.visible = true; this.spawned = true; this.mesh.updateMatrixWorld(); }
  /** Swap between the full panel and the short gallery lectern (same width, the top HC px of the texture). */
  setShort(on) { this.short = on; this.mesh.geometry = on ? this.geoShort : this.geoFull; this.handle.position.y = (on ? XRP.M * XRP.HC / XRP.W : this.geoFull.parameters.height) / 2 + 0.03; }
  /** Leo round 9: the lectern card shrinks to fit what it shows. Its top edge (and the handle) stays where the HC px pose put it,
   *  so the gap under the shelf never changes, and only the bottom edge moves up (further from the floor). hpx: card height in texture px. */
  fitShort(hpx) {
    hpx = Math.round(Math.min(XRP.HC, Math.max(120, hpx))); if (hpx === this.fitH) return; this.fitH = hpx;
    const T = this.T, hm = XRP.M * hpx / XRP.W, top = XRP.M * XRP.HC / XRP.W / 2, g = new T.PlaneGeometry(XRP.M, hm); g.translate(0, top - hm / 2, 0);
    const uv = g.getAttribute("uv"); for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - (1 - uv.getY(i)) * hpx / XRP.H);   // a hit's uv still maps straight to texture px
    const old = this.geoShort; this.geoShort = g; if (this.mesh && this.short) this.mesh.geometry = g; if (old) old.dispose();
  }
  /** Once per XR frame. Spawns after the first frames when the viewer pose is real; otherwise it does nothing at all to the panel. */
  frame(headPos, headQuat) {
    this.frames++;
    if (this.spawned && (this.pose || "journey") !== this.spawnedAs && headPos && headPos.y > 0.3) this.bringHere(headPos, headQuat);   // picking a lane (or going back to the gallery) re-spawns once in that screen's pose; world-locked in between
    if (!this.spawned && this.frames > PANEL_SPAWN.afterFrames && headPos && headPos.y > 0.3) this.bringHere(headPos, headQuat);
    return this.spawned;
  }
  /** New session: hide until the next spawn. */
  reset() { this.spawned = false; this.frames = 0; this.mesh.visible = false; }
  /** On release the panel stays pinned where it was let go, turned to face the student. */
  endGrab(headPos) { this.mesh.lookAt(headPos.x, headPos.y, headPos.z); this.mesh.updateMatrixWorld(); }
  beginGrab(obj) { obj.updateMatrixWorld(); this.mesh.updateMatrixWorld(); this._grabLocal.copy(obj.matrixWorld).invert().multiply(this.mesh.matrixWorld); }
  followGrab(obj) { obj.updateMatrixWorld(); const w = obj.matrixWorld.clone().multiply(this._grabLocal); w.decompose(this.mesh.position, this.mesh.quaternion, new this.T.Vector3()); }
  hitHandle(origin, dir) { if (!this.mesh.visible) return false; this.mesh.updateMatrixWorld(); this.ray.set(origin, dir); return this.ray.intersectObject(this.handle, false).length > 0; }
  nearHandle(worldPoint, radius = 0.1) { if (!this.mesh.visible || !worldPoint) return false; this.mesh.updateMatrixWorld(); return this.handle.getWorldPosition(new this.T.Vector3()).distanceTo(worldPoint) < radius; }
  /** Canvas px to a button id ("scrub:<fraction>" on the timeline), "panel", or null. */
  idAtPx(x, y) {
    for (const r of this.hits) if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return r.id === "scrub" ? "scrub:" + Math.max(0, Math.min(1, (x - r.x) / r.w)).toFixed(4) : r.id;
    return "panel";
  }
  /** Map a local point on the panel (metres, origin at the centre, +y up) to a button id, or "panel", or null if off the card. */
  idAtLocal(local) {
    const hw = XRP.M / 2; if (Math.abs(local.x) > hw) return null; const x = (local.x / XRP.M + 0.5) * XRP.W;
    if (this.short) { const y = (XRP.M * XRP.HC / XRP.W / 2 - local.y) / XRP.M * XRP.W; return y < 0 || y > this.fitH ? null : this.idAtPx(x, y); }   // top-anchored short card
    const hm = this.geoFull.parameters.height; if (Math.abs(local.y) > hm / 2) return null; return this.idAtPx(x, (0.5 - local.y / hm) * XRP.H);
  }
  pick(origin, dir) {
    if (!this.mesh.visible) return null; this.mesh.updateMatrixWorld();
    this.ray.set(origin, dir); const h = this.ray.intersectObject(this.mesh, false)[0];
    if (!h || !h.uv) { this.cursor.visible = false; return null; }
    const p = this.mesh.worldToLocal(h.point.clone()); this.cursor.position.set(p.x, p.y, 0.002); this.cursor.visible = true;
    return this.idAtPx(h.uv.x * XRP.W, (1 - h.uv.y) * XRP.H);
  }
  /** Hand poke: a fingertip near the front face of the panel, after the panel has been moved too. */
  poke(worldPoint, depth = 0.03) {
    if (!this.mesh.visible || !worldPoint) return null; this.mesh.updateMatrixWorld();
    const local = this.mesh.worldToLocal(worldPoint.clone()); if (local.z < -0.02 || local.z > depth) return null;
    return this.idAtLocal(local);
  }
  draw(M, hrModel, now, force = false) {
    const tl = M.timeline; const lect = this.pose === "lectern"; const key = JSON.stringify([lect, M.title, M.kicker, M.cards, M.cardIdx, M.question && M.question.key, M.buttons, M.toggles, M.chips, M.readouts, M.reveal, M.masses, M.pinPrompt, M.calm, M.sound, M.scale, tl && Math.round(tl.T * 200), this.hover]);
    if (!force && key === this.key && now - this.last < 200) return; if (!force && key === this.key && !(hrModel && hrModel.live)) return;
    // Dec 2026 (Quest stutter): while a life plays, the readouts and timeline change on every 8 Hz motion step, and each redraw repaints
    // this 1024 x 1536 canvas and re-uploads a 6 MB texture. Unforced changes repaint at most PANEL_REDRAW_MS apart; a hover change or
    // a click (force) still repaints at once, so the panel never feels laggy to point at
    if (!force && this.hover === this.hoverDrawn && now - this.last < PANEL_REDRAW_MS) return;
    this.key = key; this.last = now; this.hoverDrawn = this.hover;
    if (lect) { this.drawShort(M); this.tex.needsUpdate = true; return; }
    const g = this.g, W = XRP.W, H = XRP.H, P = XRL.pad; g.clearRect(0, 0, W, H); this.hits = []; this.boxes = [];
    g.fillStyle = "rgba(10,13,32,0.92)"; g.beginPath(); g.roundRect ? g.roundRect(0, 0, W, H, 40) : g.rect(0, 0, W, H); g.fill();
    g.strokeStyle = "rgba(255,255,255,0.18)"; g.lineWidth = 3; g.stroke();
    let y = 24; let limit = XRL.ctlTop - 12;
    // the scale card (Dec 2026) is docked right above the control band and measured first, so it is never cut off and the text
    // above stops short of it: the regime, the true size and the notes that used to float over the model
    if (M.scale && M.scale.head) limit = this.scaleCard(M.scale, limit) - 14;
    if (hrModel) { const hg = this.hr.getContext("2d"); if (hg) drawHR(hg, this.hr.width, this.hr.height, hrModel, 2.1); g.drawImage(this.hr, P, y); this.box("hr", P, y, this.hr.width, this.hr.height); if (M.screen === "hub" && M.pinPrompt) this.hits.push({ id: "hr", x: P, y, w: this.hr.width, h: this.hr.height }); y += this.hr.height + 18; }
    const line = (text, px, col, w = 600) => { if (y + px * 1.3 > limit) return false; g.font = FONT(px, w); g.fillStyle = col; g.fillText(text, P, y + px, W - 2 * P); this.box("text", P, y, Math.min(W - 2 * P, g.measureText(text).width), px * 1.25); y += px * 1.3; return true; };
    // text block: wraps, and stops at the control band with an ellipsis rather than ever drawing over it
    const wrap = (text, px, col, maxLines = 6, w = 550) => { g.font = FONT(px, w); const lines = wrapLines((t) => g.measureText(t).width, text, W - 2 * P);
      for (let i = 0; i < Math.min(lines.length, maxLines); i++) { const last = i === maxLines - 1 && lines.length > maxLines; if (y + px * 1.3 > limit) return false; g.font = FONT(px, w); if (!line(last ? lines[i] + "..." : lines[i], px, col, w)) return false; } return true; };
    if (M.kicker) line(M.kicker, 30, "#A9B0D0");
    if (M.title) line(M.title, 50, "#FFFFFF", 700);
    const card = M.cards && M.cards.length ? M.cards[M.cardIdx || 0] : "";
    if (card) { wrap(card, 36, "#F2F4FF"); if (M.cards.length > 1 && y + 70 < limit) { g.fillStyle = "#A9B0D0"; g.font = FONT(30); g.fillText(`Card ${M.cardIdx + 1} of ${M.cards.length}`, P, y + 40); this.box("text", P, y + 8, 260, 40); if (M.cardIdx < M.cards.length - 1) this.btn("card+", "Next card", W - P - 280, y, 280, 62, false); else this.btn("card-", "Previous card", W - P - 280, y, 280, 62, false); y += 76; } }
    if (M.question) { y += 6; if (M.question.head) line(M.question.head, 30, "#FFD27F", 700); wrap(M.question.text, 38, "#C9BDFF"); y += 6; this.choices(M.question, y, limit); y = this.cy; }
    if (M.masses) { let x = P; for (const m of M.masses) { this.btn(m.act || "mass:" + m.id, m.short || m.label, x, y, 176, 76, m.on); x += 186; } y += 92; }
    for (const r of M.reveal || []) { wrap(`You predicted: ${r.picked}`, 32, "#C9BDFF", 2); wrap(`The model: ${r.model}${r.extra ? ". " + r.extra : ""}`, 32, "#AACDFF", 3); }
    if (M.pinPrompt) wrap(M.pinPrompt, 32, "#C9BDFF", 3);
    if (M.readouts && M.readouts.length) { g.font = FONT(32, 600); let x = P; const rh = 46; for (const [k, v] of M.readouts) { const t = `${k}: ${v}`; const tw = Math.min(W - 2 * P, g.measureText(t).width + 24); if (x + tw > W - P) { x = P; y += rh + 8; } if (y + rh > limit) break; g.fillStyle = "rgba(255,255,255,0.08)"; g.fillRect(x, y, tw, rh); g.fillStyle = "#E6E9F8"; g.fillText(t, x + 12, y + 33, tw - 24); this.box("readout", x, y, tw, rh); x += tw + 10; } y += rh + 14; }
    for (const ch of M.chips || []) if (!wrap(ch, 30, "#C3C9E6", 3)) break;
    if (M.credit) wrap(M.credit, 26, "#8E95B8", 2);
    // the control band, always at the bottom and never shared with content: timeline, toggles, buttons
    if (tl) this.timeline(tl);
    // one toggle row; the font shrinks (never below 24 px) so Narration and Music always fit beside the rest
    let bx = P; const tgs = (M.toggles || []).concat(soundToggles(M)); let tpx = 32, ws = [];
    for (; tpx >= 24; tpx -= 2) { g.font = FONT(tpx, 650); ws = tgs.map((t) => Math.max(tpx * 5, Math.min(420, g.measureText(t.label).width + tpx * 1.6))); if (ws.reduce((a, w) => a + w, 0) + 12 * (ws.length - 1) <= W - 2 * P) break; }
    tgs.forEach((t, i) => { const w = ws[i]; if (bx + w > W - P) return; this.btn(t.id, t.label, bx, XRL.togY, w, 72, t.on, false, tpx); bx += w + 12; });
    bx = P; for (const b of M.buttons || []) { g.font = FONT(34, 650); const w = Math.max(170, Math.min(340, g.measureText(b.label).width + 56)); if (bx + w > W - P) break; this.btn(b.id, b.label, bx, XRL.btnY, w, XRL.btnH, !!b.primary, b.disabled); bx += w + 12; }
    this.tex.needsUpdate = true;
  }
  /** Leo round 8: the gallery lectern. Same width, HC px tall, every word at 56 px or more, one short card at a time (paged with
   *  Next card), the controls at the bottom. Nothing ever draws over anything else: text stops at the control band. */
  drawShort(M) {
    const g = this.g, W = XRP.W, H = XRP.HC, P = XRL.pad, px = LECTERN_PX, bh = 96, gap = 12; g.clearRect(0, 0, W, XRP.H); this.hits = []; this.boxes = [];
    // Leo round 9: measure the control rows first, draw the text from the top, dock the controls right under it, then fit the card to that
    const items = (M.toggles || []).concat(soundToggles(M)).map((t) => ({ ...t, tog: true })).concat(M.buttons || []);
    g.font = FONT(px, 650); const rows = [[]]; let rw = 0;
    for (const it of items) { const w = Math.min(W - 2 * P, g.measureText(it.label).width + 64); if (rw && rw + gap + w > W - 2 * P) { rows.push([]); rw = 0; } rows[rows.length - 1].push({ it, w }); rw += (rw ? gap : 0) + w; }
    const ctlH = rows.length * bh + (rows.length - 1) * gap, limit = H - 28 - ctlH - LECTERN_DOCK; let y = 28;
    const wrap = (text, size, col, maxLines, w = 600) => { g.font = FONT(size, w); const lines = wrapLines((t) => g.measureText(t).width, text, W - 2 * P);
      for (let i = 0; i < Math.min(lines.length, maxLines); i++) { if (y + size * 1.3 > limit) return false; const t = i === maxLines - 1 && lines.length > maxLines ? lines[i].replace(/\s*\S+$/, "") + "..." : lines[i];
        g.fillStyle = col; g.fillText(t, P, y + size, W - 2 * P); this.box("text", P, y, Math.min(W - 2 * P, g.measureText(t).width), size * 1.25); y += size * 1.3; } return true; };
    if (M.title) wrap(M.title, px + 8, "#FFFFFF", 2, 700); y += 8;
    const cards = M.cards || [], i = Math.min(M.cardIdx || 0, Math.max(0, cards.length - 1));
    if (cards.length) wrap(cards[i], px, "#F2F4FF", 4, 550);
    if (cards.length > 1 && y + 8 + bh <= limit) { y += 8; g.font = FONT(px, 600); g.fillStyle = "#A9B0D0"; const t = `${i + 1} of ${cards.length}`; g.fillText(t, P, y + bh * 0.66); this.box("text", P, y + bh * 0.66 - px, g.measureText(t).width, px * 1.25);
      if (i > 0) this.btn("card-", "Back", W - P - 2 * 230 - gap, y, 230, bh, false, false, px); if (i < cards.length - 1) this.btn("card+", "Next", W - P - 230, y, 230, bh, false, false, px); y += bh; }
    let by = Math.min(y, limit) + LECTERN_DOCK;   // the controls dock right under the text: no empty band
    for (const r of rows) { let bx = P; for (const { it, w } of r) { this.btn(it.id, it.label, bx, by, w, bh, it.tog ? it.on : !!it.primary, it.disabled, px); bx += w + gap; } by += bh + gap; }
    const fh = Math.round(by - gap + 28); this.fitShort(fh); this.ctlTop = by - gap - ctlH; this.textBottom = y;
    // the card background goes in behind what was drawn, sized to fit it
    g.globalCompositeOperation = "destination-over"; g.fillStyle = "rgba(10,13,32,0.92)"; g.beginPath(); g.roundRect ? g.roundRect(0, 0, W, fh, 40) : g.rect(0, 0, W, fh); g.fill(); g.globalCompositeOperation = "source-over";
    g.strokeStyle = "rgba(255,255,255,0.18)"; g.lineWidth = 3; g.beginPath(); g.roundRect ? g.roundRect(0, 0, W, fh, 40) : g.rect(0, 0, W, fh); g.stroke();
  }
  /** Draw the scale card ending at yBottom; returns its top edge. At most 2 lines for the regime, 2 for the size and 4 for notes. */
  scaleCard(S, yBottom) {
    const g = this.g, P = XRL.pad, W = XRP.W, ip = 16, tw = W - 2 * P - 2 * ip, rows = [];
    const add = (text, px, col, w, max) => { g.font = FONT(px, w); const L = wrapLines((t) => g.measureText(t).width, text, tw); L.slice(0, max).forEach((t, i) => rows.push({ t: i === max - 1 && L.length > max ? t.replace(/\s*\S+$/, "") + "..." : t, px, col, w })); };
    add(S.head, 30, "#FFD27F", 650, 2); if (S.size) add(S.size, 29, "#E6E9F8", 550, 2);
    let n = 0; for (const t of S.notes || []) { const before = rows.length; add(t, 27, "#B8BFDD", 500, Math.max(0, 4 - n)); n += rows.length - before; if (n >= 4) break; }
    const h = rows.reduce((a, r) => a + r.px * 1.3, 0) + 2 * ip, top = yBottom - h;
    g.fillStyle = "rgba(255,210,127,0.08)"; g.beginPath(); g.roundRect ? g.roundRect(P, top, W - 2 * P, h, 18) : g.rect(P, top, W - 2 * P, h); g.fill(); g.strokeStyle = "rgba(255,210,127,0.32)"; g.lineWidth = 2; g.stroke();
    let y = top + ip; for (const r of rows) { g.font = FONT(r.px, r.w); g.fillStyle = r.col; g.fillText(r.t, P + ip, y + r.px, tw); this.box("text", P + ip, y, Math.min(tw, g.measureText(r.t).width), r.px * 1.25); y += r.px * 1.3; }
    return top;
  }
  timeline(tl) {
    const g = this.g, P = XRL.pad, W = XRP.W, x = P, w = W - 2 * P, y = XRL.tlY, h = XRL.tlH, n = tl.span;
    g.fillStyle = "rgba(255,255,255,0.10)"; g.beginPath(); g.roundRect ? g.roundRect(x, y + h / 2 - 10, w, 20, 10) : g.rect(x, y + h / 2 - 10, w, 20); g.fill();
    g.fillStyle = tl.locked ? "rgba(170,205,255,0.35)" : "rgba(127,178,255,0.85)"; const f = Math.max(0, Math.min(1, tl.T / n)); g.fillRect(x, y + h / 2 - 10, w * f, 20);
    g.fillStyle = "rgba(255,255,255,0.55)"; for (let i = 1; i < n; i++) g.fillRect(x + w * i / n - 1.5, y + h / 2 - 16, 3, 32);
    g.fillStyle = this.hover === "scrub" ? "#FFFFFF" : "#DDE6FF"; g.beginPath(); g.arc(x + w * f, y + h / 2, 22, 0, Math.PI * 2); g.fill();
    this.box("timeline", x, y, w, h); if (!tl.locked) this.hits.push({ id: "scrub", x, y, w, h });
  }
  choices(q, y, limit) {
    const P = XRL.pad, W = XRP.W; let x = P; this.cy = y; const bh = 76;
    if (q.kind === "massMeter") { const steps = [q.min, (q.min * 3 + q.max) / 4, (q.min + q.max) / 2, (q.min + 3 * q.max) / 4, q.max].map((v) => +v.toFixed(2)); for (const v of steps) { this.btn("choice:" + q.i + ":" + v, `${v} Suns`, x, y, 176, bh, false); x += 186; } this.cy = y + bh + 14; return; }
    this.g.font = FONT(34, 650);
    for (const c of q.choices) { const w = Math.max(200, Math.min(W - 2 * P, this.g.measureText(c.label).width + 60)); if (x + w > W - P) { x = P; y += bh + 10; } if (y + bh > limit) break; this.btn(c.act || (q.key === "H-End" ? "end:" : "choice:" + q.i + ":") + c.label, c.label, x, y, w, bh, c.picked); x += w + 12; }
    this.cy = y + bh + 14;
  }
  box(kind, x, y, w, h) { this.boxes.push({ kind, x, y, w, h }); }
  btn(id, label, x, y, w, h, on, disabled, px) {
    const g = this.g; const hov = this.hover === id;
    g.fillStyle = disabled ? "rgba(255,255,255,0.05)" : on ? "rgba(127,178,255,0.42)" : hov ? "rgba(255,255,255,0.22)" : "rgba(255,255,255,0.12)";
    g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, h / 2) : g.rect(x, y, w, h); g.fill(); if (on || hov) { g.strokeStyle = "rgba(170,205,255,0.9)"; g.lineWidth = 3; g.stroke(); }
    g.fillStyle = disabled ? "#7A809E" : "#FFFFFF"; g.font = FONT(px || Math.min(36, Math.round(h * 0.45)), 650); g.textAlign = "center"; g.fillText(label, x + w / 2, y + h * (px ? 0.66 : 0.64), w - 24); g.textAlign = "left";
    this.box("button", x, y, w, h); if (!disabled) this.hits.push({ id, x, y, w, h });
  }
}

/** Trigger or pinch: grab only when the ray hits the handle, so grabbing never clicks a button. Grip squeeze: grab if the
 *  ray hits the handle or the grip is near it. After a move, pick() still hits the same buttons because it uses the panel's world transform. */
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
