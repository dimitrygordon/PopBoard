// Class Session HUD: the 2D DOM strip for students (session pill, pod badge, baton chip, passthrough chip, banner,
// Need Help, Sync), the teacher's in-lab Class Session button, and canvas drawing for the in-VR strip and wrist dock.
import { HUD } from "./vr-mp-presence.js";

const h = (tag, props = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) { if (k.includes("-")) n.setAttribute(k, v); else n[k] = v; }
  for (const k of kids) if (k != null) n.append(k);
  return n;
};
const dot = (color, cls = "mp-dot") => { const d = h("span", { className: cls }); d.style.background = color; return d; };

/** Student DOM HUD. host: element to insert into. rt: session runtime. Returns { el, render, destroy }. */
export function mountStudentHud(host, rt, { onMove = null, xrActive = () => false } = {}) {
  const el = h("div", { className: "mp-hud", id: "mpHud", role: "region" }); el.setAttribute("aria-label", "Class session");
  const banner = h("p", { className: "mp-banner", id: "mpBanner", role: "status" }); banner.hidden = true;
  const row = h("div", { className: "mp-row" });
  el.append(row, banner);
  host.append(el);
  const btn = (text, cls, act) => { const b = h("button", { type: "button", className: "mp-btn " + (cls || ""), textContent: text }); b.dataset.act = act; return b; };
  el.addEventListener("click", (e) => {
    const b = e.target.closest("[data-act]"); if (!b) return;
    const a = b.dataset.act, S = rt.student;
    if (a === "help") S.needHelp(!rt.st.needHelp);
    else if (a === "baton") S.requestBaton(!rt.st.wantBaton);
    else if (a === "pass") S.passBaton(b.dataset.to).catch(() => {});
    else if (a === "notyet") { rt.st.requests = []; rt.emit(); }
    else if (a === "pt") S.togglePassthrough();
    else if (a === "sync") S.syncNow();
    else if (a.startsWith("mv:")) { const [dx, dz] = a.slice(3).split(",").map(Number); S.moveBy(dx, dz); onMove && onMove(); }
  });
  const passBtn = (id) => { const b = btn("Pass", "mp-primary", "pass"); b.dataset.to = id; return b; };
  function render(st) {
    row.replaceChildren();
    if (!st.live) {
      if (st.ended) row.append(h("span", { className: "mp-pill mp-pill-off" }, dot("#93A0AC"), "Class session ended. Your work is still here."));
      banner.hidden = true; el.dataset.state = st.ended ? "ended" : "idle"; return;
    }
    el.dataset.state = "live";
    const s = st.sess, phase = s.phase;
    const lead = phase === "pods" ? (st.pod ? st.pod.label : "Waiting to be placed") : phase === "debrief" ? "Debrief" : "Stage";
    const pill = h("span", { className: "mp-pill" }, dot("#FFB300", "mp-dot mp-live"), h("b", { textContent: "Live" }), h("span", { className: "mp-sep", textContent: lead }));
    pill.id = "mpPill"; row.append(pill);
    if (st.pod && phase === "pods" && st.pod.members.length > 1) { // pod-mates ride in the Live pill so the row stays one line above the tank
      const mates = st.pod.members.filter((m) => m !== st.me.studentId).map((m) => (st.pod.labels && st.pod.labels[m]) || rt.label(m));
      pill.append(h("span", { className: "mp-pod", id: "mpPod" }, dot(st.pod.color || "#5FD3C4"), "with " + mates.join(", ")));
    }
    // baton / control chip
    const m = st.mode;
    if (phase === "pods" && st.pod && st.pod.members.length > 1) {
      const driving = st.pod.baton === st.me.studentId && !st.teacherInPod;
      if (st.teacherInPod) row.append(h("span", { className: "mp-chip mp-chip-teacher", id: "mpBaton", textContent: "Teacher is driving" }));
      else if (s.batonMode === "free") row.append(h("span", { className: "mp-chip mp-chip-drive", id: "mpBaton", textContent: "Free for all: everyone drives" }));
      else if (driving) {
        const c = h("span", { className: "mp-chip mp-chip-drive", id: "mpBaton" }, h("span", { className: "mp-baton", "aria-hidden": "true" }), "You are driving");
        row.append(c);
        for (const id of st.requests.slice(0, 1)) row.append(h("span", { className: "mp-ask", id: "mpAsk" }, ((st.pod.labels && st.pod.labels[id]) || rt.label(id)) + " wants to drive.", passBtn(id), btn("Not yet", "", "notyet")));
      } else {
        row.append(h("span", { className: "mp-chip", id: "mpBaton" }, h("span", { className: "mp-eye", "aria-hidden": "true" }), ((st.pod.labels && st.pod.labels[st.pod.baton]) || rt.label(st.pod.baton)) + " is driving"));
        row.append(btn(st.wantBaton ? "Baton requested" : "Request baton", st.wantBaton ? "mp-on" : "", "baton"));
      }
    } else if (m.locked && !m.banner) row.append(h("span", { className: "mp-chip", id: "mpBaton", textContent: s.ctl === "copilot" ? rt.label(s.copilotStudentId) + " is driving" : "Teacher is demoing" }));
    else if (m.write === "stage") row.append(h("span", { className: "mp-chip mp-chip-drive", id: "mpBaton" }, h("span", { className: "mp-baton", "aria-hidden": "true" }), "You are driving the class"));
    else if (m.follow === "chip") row.append(h("span", { className: "mp-chip", id: "mpBaton", textContent: "Open lab: explore on your own" }));
    if (st.chip) row.append(btn(st.chip.text, "mp-primary", "sync"));
    // passthrough (headsets, or the ?arsim=1 preview)
    if (st.passthrough.supported || xrActive()) {
      const p = st.passthrough, b = btn(p.on ? "Room view on" : "Room view off", "mp-pt" + (p.on ? " mp-on" : ""), "pt");
      b.disabled = !!p.locked; b.title = p.reason || "See your classroom"; b.id = "mpPt"; b.setAttribute("aria-pressed", String(!!p.on));
      row.append(b);
      if (p.locked && p.reason) row.append(h("span", { className: "mp-note", id: "mpPtNote", textContent: p.reason }));
    }
    const help = btn(st.needHelp ? "Help is on the way" : "Need help", "mp-help" + (st.needHelp ? " mp-on" : ""), "help"); help.id = "mpHelp"; row.append(help);
    // banners
    let b = m.banner || "";
    if (st.hostLost) b = "Teacher connection lost. Keep working; you will rejoin automatically.";
    if (s.phase === "debrief" && st.spot) b = (st.spot.label || "A pod") + "'s lab is on every screen.";
    banner.textContent = b; banner.hidden = !b; banner.dataset.kind = s.panic && s.panic.on ? "panic" : s.pairing && s.pairing.on ? "pair" : "info";
    if (s.pairing && s.pairing.on && s.phase !== "pods") {
      const pad = h("span", { className: "mp-move", id: "mpMove" }, h("span", { className: "mp-note", textContent: "Move:" }), btn("Left", "", "mv:-50,0"), btn("Forward", "", "mv:0,-50"), btn("Back", "", "mv:0,50"), btn("Right", "", "mv:50,0"));
      banner.append(pad);
    }
    document.documentElement.classList.toggle("mp-frozen", !!(s.panic && s.panic.on));
  }
  const off = rt.on(render); render(rt.st);
  const key = (e) => {
    if (!rt.st.live || !rt.st.sess || !rt.st.sess.pairing || !rt.st.sess.pairing.on) return;
    const k = e.key.toLowerCase(), d = { w: [0, -25], arrowup: [0, -25], s: [0, 25], arrowdown: [0, 25], a: [-25, 0], arrowleft: [-25, 0], d: [25, 0], arrowright: [25, 0] }[k];
    if (d && !(e.target && /input|textarea|select/i.test(e.target.tagName))) { rt.student.moveBy(d[0], d[1]); e.preventDefault(); }
  };
  addEventListener("keydown", key);
  return { el, render, destroy() { off(); removeEventListener("keydown", key); el.remove(); } };
}

/** Lock overlay for the lab's control panel: greyed with a short reason. */
export function lockPanel(panel, on, reason) {
  if (!panel) return;
  panel.classList.toggle("mp-locked", !!on);
  let n = panel.querySelector(".mp-lock-note");
  if (on) { if (!n) { n = h("p", { className: "mp-lock-note", role: "status" }); panel.prepend(n); } n.textContent = reason || "Teacher is demoing"; }
  else if (n) n.remove();
}

// ---------- in-VR canvas (512 x 192): student strip and teacher wrist dock, text >= 56 px ----------
export const DOCK_PAGES = [
  // page 1 (run the room): mode cycle, the Co-Pilot cycle (which student drives when Co-Pilot is on), snapshot, freeze, pods
  [{ id: "ctl", label: (st) => ({ demo: "DEMO", copilot: "PILOT", open: "OPEN" })[st.sess ? st.sess.ctl : "demo"] }, { id: "pick", label: (st) => (st.dockPick ? st.dockPick.toUpperCase() : "PICK") }, { id: "snap", label: "SNAP" }, { id: "freeze", label: (st) => (st.sess && st.sess.panic && st.sess.panic.on ? "THAW" : "FREEZE") }, { id: "pods", label: "PODS" }],
  [{ id: "pull", label: "BACK" }, { id: "spot", label: "SPOT" }, { id: "peek", label: "PEEK" }, { id: "end", label: "END" }],
  [{ id: "room", label: "ROOM" }, { id: "pair", label: (st) => (st.sess && st.sess.pairing && st.sess.pairing.on ? "UNPAIR" : "PAIR") }, { id: "lock", label: "LOCK" }, { id: "align", label: "ALIGN" }]
];
/** Teacher dock: a 3 x 2 grid of 170 x 96 cells: the page's buttons, then MORE, then the joined counter if a cell is left. */
export function hudLayout(role, page = 0) {
  if (role === "teacher") {
    const W = HUD.w / 3, H2 = HUD.h / 2, cell = (i) => ({ x: (i % 3) * W, y: Math.floor(i / 3) * H2, w: W, h: H2 });
    const items = DOCK_PAGES[page % 3].map((b, i) => ({ ...b, rect: cell(i) }));
    items.push({ id: "more", label: "MORE", rect: cell(items.length) });
    if (items.length < 6) items.push({ id: "status", label: "", rect: cell(items.length), passive: true });
    return items;
  }
  const W = HUD.w / 3;
  return [{ id: "status", label: "", rect: { x: 0, y: 0, w: HUD.w, h: 96 }, passive: true }, { id: "room", label: "ROOM", rect: { x: 0, y: 96, w: W, h: 96 } }, { id: "align", label: "ALIGN", rect: { x: W, y: 96, w: W, h: 96 } }, { id: "help", label: "HELP", rect: { x: 2 * W, y: 96, w: W, h: 96 } }];
}
export function hudHit(role, page, px, py) { return hudLayout(role, page).find((it) => !it.passive && px >= it.rect.x && px <= it.rect.x + it.rect.w && py >= it.rect.y && py <= it.rect.y + it.rect.h) || null; }
function rr(c, x, y, w, hh, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + hh, r); c.arcTo(x + w, y + hh, x, y + hh, r); c.arcTo(x, y + hh, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
function fitText(c, text, maxW, px = 56, family = "Oswald, 'Arial Narrow', sans-serif", weight = 600) {
  c.font = weight + " " + px + "px " + family; let s = text;
  while (c.measureText(s).width > maxW && s.length > 3) s = s.slice(0, -2).trimEnd() + ".";
  return s;
}
/** Short HUD wording for the 2D banners (the strip holds about 14 characters at 56 px). */
export function hudBanner(b) {
  if (/^Eyes up/.test(b)) return "Eyes up";
  if (/^Stand next/.test(b)) return "Find your partner";
  if (/^Waiting/.test(b)) return "Waiting for teacher";
  return b.split(".")[0];
}
/** Draws the HUD canvas for the runtime's role. Returns true when the texture must be re-uploaded. */
export function drawHud(c, rt, { page = 0, hover = null } = {}) {
  const st = rt.st, role = st.role;
  c.clearRect(0, 0, HUD.w, HUD.h);
  rr(c, 2, 2, HUD.w - 4, HUD.h - 4, 22); c.fillStyle = "rgba(23,28,34,0.96)"; c.fill(); c.lineWidth = 3; c.strokeStyle = role === "teacher" ? "#FFB300" : "#3A4854"; c.stroke();
  c.textBaseline = "middle"; c.textAlign = "center";
  for (const it of hudLayout(role, page)) {
    const r = it.rect;
    if (it.id === "status") {
      let txt;
      if (role === "teacher") txt = String((st.joined || []).length);
      else if (!st.live) txt = st.ended ? "Session ended" : "Not in class";
      else if (st.mode.banner) txt = hudBanner(st.mode.banner);
      else if (st.sess.phase === "pods" && st.pod) txt = st.teacherInPod ? "Teacher driving" : st.pod.baton === st.me.studentId ? "You drive" : rt.label(st.pod.baton) + " drives";
      else txt = st.mode.locked ? "Teacher demoing" : "Explore";
      c.fillStyle = role === "teacher" ? "#FFB300" : "#E9E6DE"; c.textAlign = role === "teacher" ? "center" : "left";
      if (role !== "teacher") { c.beginPath(); c.arc(40, r.y + r.h / 2, 12, 0, Math.PI * 2); c.fillStyle = st.live ? "#FFB300" : "#93A0AC"; c.fill(); c.fillStyle = "#E9E6DE"; }
      c.fillText(fitText(c, txt, r.w - (role === "teacher" ? 24 : 92)), role === "teacher" ? r.x + r.w / 2 : 70, r.y + r.h / 2 + 2);
      c.textAlign = "center"; continue;
    }
    const lbl = typeof it.label === "function" ? it.label(st) : it.label;
    const on = (it.id === "room" && st.passthrough.on) || (it.id === "help" && st.needHelp) || (it.id === "freeze" && st.sess && st.sess.panic && st.sess.panic.on) || (it.id === "pair" && st.sess && st.sess.pairing && st.sess.pairing.on);
    const dis = it.id === "room" && role !== "teacher" && st.passthrough.locked;
    rr(c, r.x + 8, r.y + 8, r.w - 16, r.h - 16, 14);
    c.fillStyle = on ? "#FFB300" : hover === it.id ? "#2C3742" : "#252E38"; c.fill();
    c.lineWidth = 3; c.strokeStyle = on ? "#FFB300" : dis ? "#56636F" : "#6B7A88"; c.stroke(); // inactive keys still read at arm's length
    c.fillStyle = on ? "#0F1216" : dis ? "#AEB8C2" : "#F4F1EA";
    c.fillText(fitText(c, lbl, r.w - 28), r.x + r.w / 2, r.y + r.h / 2 + 3);
  }
  return true;
}
