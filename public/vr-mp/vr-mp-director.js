// Teacher Director Console (2D, iPad landscape first). Same actions as the VR wrist dock, same session fields.
// Roster, Breakout Builder, pod cards, Proximity Map (drag a dot to fix it), controls, Class Passthrough, Freeze & Follow Me.
import { podStuck, PALETTE } from "./vr-mp-core.js";
import { drawProximityMap, hitProximityMap, lockConfirmCopy } from "./vr-mp-proximity.js";
import { summarize } from "./vr-mp-adapter.js";

const h = (tag, props = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) { if (k === "dataset") Object.assign(n.dataset, v); else if (k.includes("-")) n.setAttribute(k, v); else n[k] = v; }
  for (const k of kids) if (k != null && k !== false) n.append(k);
  return n;
};
const b = (text, act, extra = {}) => h("button", { type: "button", textContent: text, dataset: { act, ...(extra.dataset || {}) }, ...(extra.props || {}) });
const pressed = (el, on) => { el.setAttribute("aria-pressed", String(!!on)); return el; };
const mmss = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return String(Math.floor(s / 3600)).padStart(2, "0") + ":" + String(Math.floor(s / 60) % 60).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0"); };

export function mountDirector(rt, { adapter, moduleInfo = {}, parent = document.body, overlay = true, onClose = null, now = () => Date.now() } = {}) {
  const T = rt.teacher;
  const root = h("section", { className: "mp-dir mp-root", id: "mpDirector", "aria-label": "Class Session Director Console" });
  parent.append(root);
  const ui = { build: "pairs", n: 3, preview: null, selected: null, confirm: null, radius: 1.8, maxSize: 2, copilot: "", drag: null, busy: false, allowCode: false, toast: "" };
  const run = async (fn) => { if (ui.busy) return; ui.busy = true; try { await fn(); } catch (e) { ui.toast = String(e && e.message || e); console.warn("Director:", e); } finally { ui.busy = false; render(); } };

  // persistent map column parts (kept across renders so drags and sliders never reset)
  const map = h("canvas", { className: "mp-map", id: "mpMap", width: 640, height: 800, "aria-label": "Proximity Map: top-down classroom" });
  const radius = h("input", { type: "range", min: 0.8, max: 3, step: 0.1, value: ui.radius, id: "mpRadius", "aria-label": "Pairing radius" });
  const radiusOut = h("output", { textContent: ui.radius.toFixed(1) + " m" });
  const maxSel = h("select", { className: "mp-select", id: "mpMax", "aria-label": "Max group size" }, ...[["", "Off"], ["2", "2 (pairs only)"], ["3", "3"], ["4", "4"], ["5", "5"], ["6", "6"]].map(([v, t]) => h("option", { value: v, textContent: t })));
  maxSel.value = "2";
  radius.addEventListener("input", () => { ui.radius = +radius.value; radiusOut.textContent = ui.radius.toFixed(1) + " m"; if (rt.st.sess && rt.st.sess.pairing && rt.st.sess.pairing.on) T.startPairing({ radiusM: ui.radius, maxSize: ui.maxSize, roomWidthM: rt.st.sess.pairing.roomWidthM }).catch(() => {}); });
  maxSel.addEventListener("change", () => { ui.maxSize = maxSel.value ? +maxSel.value : null; if (rt.st.sess && rt.st.sess.pairing && rt.st.sess.pairing.on) T.startPairing({ radiusM: ui.radius, maxSize: ui.maxSize, roomWidthM: rt.st.sess.pairing.roomWidthM }).catch(() => {}); });
  let mapGeom = null;
  const mapPt = (e) => { const r = map.getBoundingClientRect(); return { x: (e.clientX - r.left) * (map.width / r.width), y: (e.clientY - r.top) * (map.height / r.height) }; };
  map.addEventListener("pointerdown", (e) => { const pv = rt.st.preview; if (!pv || !mapGeom) return; const p = mapPt(e), id = hitProximityMap(pv, p.x, p.y, mapGeom); if (id) { ui.drag = id; map.setPointerCapture(e.pointerId); } });
  map.addEventListener("pointermove", (e) => { if (!ui.drag || !mapGeom) return; const p = mapPt(e); T.overridePosition(ui.drag, mapGeom.ix(p.x), mapGeom.iz(p.y)); });
  map.addEventListener("pointerup", () => { ui.drag = null; });

  root.addEventListener("click", (e) => {
    const el = e.target.closest("[data-act]"); if (!el || el.disabled) return;
    const a = el.dataset.act, d = el.dataset, st = rt.st;
    const acts = {
      golive: () => run(() => T.goLive({ allowCode: ui.allowCode })),
      code: () => { ui.allowCode = !ui.allowCode; render(); },
      close: () => { onClose && onClose(); },
      end: () => run(() => T.end()),
      stage: () => run(() => T.backToStage()), pods: () => run(() => T.resumePods()), debrief: () => run(() => T.pullBack()),
      pt: () => run(() => T.passthrough(!st.sess.passthroughForced)),
      ctl: () => run(() => (d.v === "copilot" ? T.setCtl("copilot", ui.copilot || firstPresent()) : T.setCtl(d.v))),
      snap: () => run(() => T.pushSnapshot()),
      freeze: () => run(() => T.freeze(!(st.sess.panic && st.sess.panic.on))),
      baton: () => run(() => T.setBatonMode(d.v)),
      build: () => { ui.build = d.v; ui.preview = null; if (d.v === "proximity" && !(st.sess.pairing && st.sess.pairing.on)) run(() => T.startPairing({ radiusM: ui.radius, maxSize: ui.maxSize })); else render(); },
      nminus: () => { ui.n = Math.max(2, ui.n - 1); render(); }, nplus: () => { ui.n = Math.min(6, ui.n + 1); render(); },
      send: () => run(async () => { if (ui.build === "proximity") { ui.confirm = rt.preview(); return; } await T.sendToPods(ui.build, ui.n); }),
      pair: () => run(() => (st.sess.pairing && st.sess.pairing.on ? T.stopPairing() : T.startPairing({ radiusM: ui.radius, maxSize: ui.maxSize }))),
      lock: () => { ui.confirm = rt.preview(); render(); },
      lockyes: () => run(async () => { ui.confirm = null; await T.lockProximity(); }),
      lockno: () => { ui.confirm = null; render(); },
      peek: () => { T.peek(st.peek && st.peek.podId === d.pod ? null : d.pod); },
      dropin: () => run(() => T.dropIn(st.dropIn && st.dropIn.podId === d.pod ? null : d.pod, true)),
      spot: () => run(() => T.spotlight(st.sess.spotlightPodId === d.pod ? null : d.pod)),
      give: () => { const p = st.pods.find((x) => x.id === d.pod); if (p && p.members.length > 1) run(() => T.giveBaton(p.id, p.members[(p.members.indexOf(p.baton) + 1) % p.members.length])); },
      refork: () => run(() => T.pushSnapshot()),
      podpt: () => { const p = st.pods.find((x) => x.id === d.pod); if (p) run(() => T.setPodPassthrough(p.id, p.studentPassthroughAllowed === false)); },
      adopt: () => run(() => T.adopt(d.pod || st.sess.spotlightPodId)),
      gallery: () => run(() => T.galleryWalk(!st.gallery)),
      select: () => { ui.selected = ui.selected === d.id ? null : d.id; render(); },
      move: () => { if (ui.selected) { const id = ui.selected; ui.selected = null; run(() => T.moveStudent(id, d.pod)); } },
      solo: () => { const id = d.id; ui.selected = null; run(() => T.kickToSolo(id)); },
      help: () => run(() => T.clearHelp(d.id))
    };
    if (acts[a]) acts[a]();
  });
  root.addEventListener("change", (e) => {
    if (e.target.id === "mpLabels") run(() => T.setLabelMode(e.target.value));
    if (e.target.id === "mpCopilot") { ui.copilot = e.target.value; if (rt.st.sess && rt.st.sess.ctl === "copilot" && ui.copilot) run(() => T.setCtl("copilot", ui.copilot)); }
  });
  const fresh = (j) => j && j.data && now() - (j.data.ts || 0) < 60e3;
  const firstPresent = () => (rt.st.joined.find(fresh) || {}).id || "";
  const name = (id) => rt.label(id);
  const studentInfo = (id) => { const s = rt.st.students.find((x) => x.id === id); return s ? s.data : {}; };

  function topBar(st) {
    const s = st.sess, ph = s.phase, joinedQ = st.joined.filter((j) => fresh(j) && j.data.device === "quest"), ptOn = joinedQ.filter((j) => j.data.pt).length;
    const ptSwitch = h("button", { type: "button", className: "mp-switch", id: "mpClassPt", dataset: { act: "pt" }, title: joinedQ.length ? "Force passthrough for every headset" : "No joined headset reports passthrough yet" }, h("span", { textContent: "Class Passthrough" }), h("span", { className: "mp-knob" }));
    pressed(ptSwitch, s.passthroughForced);
    const labels = h("select", { className: "mp-select", id: "mpLabels", "aria-label": "Name labels" }, ...[["first", "First name"], ["initial", "First + Initial"], ["alias", "Alias"]].map(([v, t]) => h("option", { value: v, textContent: t, selected: s.labelMode === v })));
    const seg = h("div", { className: "mp-seg", role: "group", "aria-label": "Class phase" },
      pressed(b("Stage", "stage"), ph === "stage"), pressed(b("Pods", "pods", { props: { disabled: !st.pods.length } }), ph === "pods"), pressed(b("Debrief", "debrief", { props: { disabled: ph !== "pods" } }), ph === "debrief"));
    return h("header", { className: "mp-top" },
      h("span", { className: "mp-live-tag" }, h("span", { className: "mp-dot mp-live", style: "background:#FFB300" }), "LIVE"),
      h("span", { className: "mp-title", textContent: moduleInfo.title || s.title || "Class Session" }),
      h("span", { className: "mp-sub", textContent: st.lite ? "Lite mode" : (s.joinCode ? "Code " : "Class Session") }, s.joinCode ? h("b", { className: "mp-code", textContent: " " + s.joinCode }) : null),
      seg, h("span", { className: "mp-clock", id: "mpClock", textContent: mmss(now() - (s.createdAt || now())) }),
      h("span", { className: "mp-grow" }),
      h("label", { className: "mp-sub" }, h("span", { className: "mp-lbl-word", textContent: "Labels " }), labels),
      h("span", { className: "mp-sub", id: "mpPtCount", textContent: "Passthrough " + ptOn + "/" + joinedQ.length }), ptSwitch,
      overlay ? h("button", { type: "button", className: "mp-tbtn", dataset: { act: "close" }, textContent: "Back to lab" }) : null,
      h("button", { type: "button", className: "mp-end", dataset: { act: "end" }, textContent: "End" }));
  }
  function rosterCol(st) {
    const inPod = new Map(); for (const p of st.pods) for (const m of p.members) inPod.set(m, p);
    const present = st.joined.filter(fresh), absent = st.joined.filter((j) => !fresh(j));
    const card = (j) => {
      const id = j.id, d = j.data || {}, age = now() - (d.ts || 0), pod = inPod.get(id), info = studentInfo(id);
      const sel = ui.selected === id;
      return h("div", { className: "mp-card", style: sel ? "border-color:#FFB300" : "", dataset: { id } },
        h("span", { className: "mp-sig", style: "background:" + (age < 20e3 ? "#5FD3C4" : age < 60e3 ? "#FFB300" : "#5C6874"), title: "Signal" }),
        h("span", { className: "mp-name", textContent: name(id) }),
        h("span", { className: "mp-glyph", textContent: d.device === "quest" ? "Q" : "2D" }),
        d.calibrated ? h("span", { className: "mp-sig", style: "background:#76B7F2", title: "Aligned" }) : null,
        d.pt ? h("span", { className: "mp-glyph", textContent: "PT", title: "Passthrough on" }) : null,
        info.handRaised ? h("button", { type: "button", className: "mp-flag", title: "Needs help: tap to clear", "aria-label": "Clear help flag for " + name(id), dataset: { act: "help", id } }) : null,
        pod ? h("span", { className: "mp-podchip", style: "background:" + pod.color, textContent: pod.label }) : null,
        h("button", { type: "button", className: "mp-mini", dataset: { act: "select", id }, textContent: sel ? "Done" : "Move" }),
        pod && pod.members.length > 1 ? h("button", { type: "button", className: "mp-mini", dataset: { act: "solo", id }, textContent: "Solo" }) : null);
    };
    const un = present.filter((j) => !inPod.has(j.id)), ip = present.filter((j) => inPod.has(j.id));
    const bt = (v, t) => pressed(b(t, "build", { dataset: { v } }), ui.build === v);
    return h("section", { className: "mp-col", id: "mpRoster" },
      h("h2", {}, "Roster", h("span", { textContent: present.length + " present" })),
      h("p", { className: "mp-lane", textContent: "Unassigned (" + un.length + ")" }), ...(un.length ? un.map(card) : [h("p", { className: "mp-empty", textContent: present.length ? "Everyone is placed." : "Waiting for students to join." })]),
      ip.length ? h("p", { className: "mp-lane", textContent: "In pods (" + ip.length + ")" }) : null, ...ip.map(card),
      absent.length ? h("p", { className: "mp-lane", textContent: "Absent (" + absent.length + ")" }) : null, ...absent.map(card),
      h("p", { className: "mp-lane", textContent: "Build breakouts" }),
      h("div", { className: "mp-build", id: "mpBuild" }, bt("individual", "Solo"), bt("pairs", "Auto-Pairs"), bt("groups", "Groups of " + ui.n), bt("seats", "Seat Neighbors"), bt("proximity", "Proximity"), bt("custom", "Custom"),
        ui.build === "groups" || ui.build === "seats" ? b("Size -", "nminus") : null, ui.build === "groups" || ui.build === "seats" ? b("Size +", "nplus") : null,
        b(ui.build === "proximity" ? "Review groups" : ui.build === "custom" ? "Tap Move, then a pod" : "Send to Pods", "send", { props: { className: "mp-wide", id: "mpSend", disabled: ui.build === "custom" || !present.length } })));
  }
  function podsCol(st) {
    const s = st.sess, students = Object.fromEntries(st.students.map((x) => [x.id, x.data]));
    const cards = st.pods.map((p) => {
      let state = null; try { state = p.s ? JSON.parse(p.s) : null; } catch { state = null; }
      const chips = state && adapter ? summarize(adapter, state) : [];
      const stuck = s.phase === "pods" && podStuck(p, students, now());
      const peeking = st.peek && st.peek.podId === p.id, dropped = st.dropIn && st.dropIn.podId === p.id, spot = s.spotlightPodId === p.id && (+s.spotlightUntil || 0) > now();
      const card = h("article", { className: "mp-podcard" + (stuck ? " mp-stuck" : "") + (spot ? " mp-spot" : ""), style: "--c:" + p.color, dataset: { pod: p.id } },
        h("div", { className: "mp-podhead" }, h("span", { textContent: p.label }), h("small", { textContent: (p.formedBy || "") + (stuck ? "  needs a look" : "") })),
        h("div", { className: "mp-members" }, ...p.members.map((m) => h("span", { className: "mp-mem" + (m === p.baton && p.members.length > 1 ? " mp-driver" : "") }, m === p.baton && p.members.length > 1 ? h("span", { className: "mp-baton", title: "Driver" }) : null, (p.labels && p.labels[m]) || name(m)))),
        chips.length ? h("div", { className: "mp-summ" }, ...chips.map((c) => h("span", { textContent: c.label + " " + c.text }))) : null,
        peeking ? h("p", { className: "mp-empty", textContent: "Peeking: " + st.peekPresence.length + " live in this pod" }) : null,
        h("div", { className: "mp-acts" },
          pressed(b("Peek", "peek", { dataset: { pod: p.id } }), peeking), pressed(b("Drop in", "dropin", { dataset: { pod: p.id } }), dropped), pressed(b("Spotlight", "spot", { dataset: { pod: p.id }, props: { disabled: s.phase === "stage", title: s.phase === "pods" ? "Pull the class into Debrief on this pod" : s.phase === "debrief" ? "Show this pod to the class for 5 minutes" : "Spotlight works in Pods and Debrief" } }), spot),
          b("Baton", "give", { dataset: { pod: p.id }, props: { disabled: p.members.length < 2 } }), s.phase === "debrief" ? b("Adopt", "adopt", { dataset: { pod: p.id } }) : b("Re-fork", "refork", { dataset: { pod: p.id } }),
          pressed(b(p.studentPassthroughAllowed === false ? "Room: off" : "Room: on", "podpt", { dataset: { pod: p.id } }), p.studentPassthroughAllowed !== false)),
        ui.selected ? b("Move " + name(ui.selected) + " here", "move", { dataset: { pod: p.id }, props: { className: "mp-btn mp-primary" } }) : null);
      return card;
    });
    return h("section", { className: "mp-col", id: "mpPods" },
      h("h2", {}, "Pods", h("span", { textContent: String(st.pods.length) })),
      cards.length ? h("div", { className: "mp-pods" }, ...cards) : h("p", { className: "mp-empty", textContent: "No pods yet. Build breakouts from the roster, or start Pair-up and lock proximity groups." }));
  }
  function mapCol(st) {
    const on = !!(st.sess.pairing && st.sess.pairing.on), pv = st.preview;
    const lockBtn = h("button", { type: "button", className: "mp-lockbtn", id: "mpLock", dataset: { act: "lock" }, textContent: "Lock Proximity Groups", disabled: !on || !pv || !pv.clusters.length });
    const conf = ui.confirm ? h("div", { className: "mp-confirm", id: "mpConfirm" }, lockConfirmCopy({ ...ui.confirm, unplaced: ui.confirm.unplaced.map(name) }),
      h("div", { className: "mp-row" }, b("Lock anyway", "lockyes", { props: { className: "mp-btn mp-primary", id: "mpLockYes" } }), b("Place manually", "lockno", { props: { className: "mp-btn" } }))) : null;
    const pairBtn = pressed(b(on ? "Pair-up on" : "Start Pair-up", "pair", { props: { className: "mp-btn", id: "mpPair" } }), on);
    return h("section", { className: "mp-col", id: "mpMapCol" },
      h("h2", {}, "Proximity map", h("span", { textContent: on ? (pv ? pv.clusters.length + (pv.clusters.length === 1 ? " group" : " groups") : "...") : "off" })),
      map,
      h("div", { className: "mp-maprow" }, "Radius", radius, radiusOut),
      h("div", { className: "mp-maprow" }, "Max group", maxSel, pairBtn),
      lockBtn, conf);
  }
  function ctlCol(st) {
    const s = st.sess, present = st.joined.filter(fresh);
    const cop = h("select", { className: "mp-select", id: "mpCopilot", "aria-label": "Co-Pilot student" }, h("option", { value: "", textContent: "Pick a Co-Pilot" }), ...present.map((j) => h("option", { value: j.id, textContent: name(j.id), selected: (s.copilotStudentId || ui.copilot) === j.id })));
    return h("section", { className: "mp-col", id: "mpControls" },
      h("h2", {}, "Controls"),
      h("div", { className: "mp-ctl" },
        h("p", { className: "mp-lane", textContent: "Stage mode" }),
        h("div", { className: "mp-seg", role: "group" }, pressed(b("Demo Lock", "ctl", { dataset: { v: "demo" } }), s.ctl === "demo"), pressed(b("Co-Pilot", "ctl", { dataset: { v: "copilot" }, props: { disabled: !present.length } }), s.ctl === "copilot"), pressed(b("Open Lab", "ctl", { dataset: { v: "open" } }), s.ctl === "open")),
        cop,
        b("Push Snapshot", "snap", { props: { className: "mp-big mp-primary", id: "mpSnap" } }),
        h("p", { className: "mp-lane", textContent: "Batons" }),
        h("div", { className: "mp-seg", role: "group" }, pressed(b("Driver", "baton", { dataset: { v: "driver" } }), s.batonMode !== "free"), pressed(b("Free for all", "baton", { dataset: { v: "free" } }), s.batonMode === "free")),
        h("p", { className: "mp-lane", textContent: "Debrief" }),
        pressed(b(st.gallery ? "Stop Gallery Walk" : "Gallery Walk", "gallery", { props: { className: "mp-big", disabled: s.phase !== "debrief" || !st.pods.length } }), !!st.gallery),
        b("Adopt spotlight", "adopt", { props: { className: "mp-big", disabled: !s.spotlightPodId } }),
        ui.toast ? h("p", { className: "mp-empty", textContent: ui.toast }) : null));
  }
  function startCard() {
    return h("div", { className: "mp-startcard", id: "mpStart" },
      h("h2", { textContent: "Start a Class Session" }),
      h("p", { textContent: "Students on this board see a Join banner. You keep driving this lab; their copies follow you in Demo Lock until you send them to pods." }),
      h("div", { className: "mp-row", style: "justify-content:center" }, pressed(b(ui.allowCode ? "Join by code: on" : "Join by code: off", "code", { props: { className: "mp-btn" } }), ui.allowCode)),
      h("button", { type: "button", className: "mp-go", id: "mpGoLive", dataset: { act: "golive" }, textContent: "Go Live" }),
      overlay ? h("div", { className: "mp-row", style: "justify-content:center;margin-top:12px" }, b("Back to lab", "close", { props: { className: "mp-btn" } })) : null);
  }
  let built = false;
  function render() {
    const st = rt.st;
    if (!st.live) { root.replaceChildren(startCard()); built = false; return; }
    const top = topBar(st), body = h("div", { className: "mp-body" }, rosterCol(st), podsCol(st), mapCol(st), ctlCol(st));
    const fz = pressed(h("button", { type: "button", className: "mp-freeze", id: "mpFreeze", dataset: { act: "freeze" }, textContent: st.sess.panic && st.sess.panic.on ? "Release class" : "Freeze & Follow Me" }), st.sess.panic && st.sess.panic.on);
    const scroll = root.querySelector(".mp-body") ? root.querySelector(".mp-body").scrollTop : 0;
    const bar = h("footer", { className: "mp-actions" }, h("span", { className: "mp-actions-hint", textContent: st.sess.panic && st.sess.panic.on ? "Class is frozen on your view" : "Freezes every headset and pulls the class to you" }), fz);
    root.replaceChildren(top, body, bar);
    body.scrollTop = scroll; built = true;
    drawMap();
  }
  function drawMap() {
    const st = rt.st; if (!st.live) return;
    const c = map.getContext("2d"), rw = (st.sess.pairing && st.sess.pairing.roomWidthM) || 8;
    const pv = st.preview || { clusters: [], unplaced: [] };
    const named = { ...pv, clusters: pv.clusters.map((cl) => ({ ...cl, members: cl.members.map((m) => ({ ...m, label: name(m.id) })) })), unplaced: pv.unplaced.map(name) };
    const cssW = map.getBoundingClientRect().width || 320, k = Math.max(1, Math.min(3, map.width / cssW));
    mapGeom = drawProximityMap(c, named, { w: map.width, h: map.height, roomWidthM: rw, roomDepthM: 10, dragId: ui.drag, k, radiusM: (st.sess.pairing && st.sess.pairing.radiusM) || ui.radius });
  }
  let lastKey = "";
  const off = rt.on(() => {
    const st = rt.st;
    const key = JSON.stringify([st.live, st.sess && [st.sess.phase, st.sess.ctl, st.sess.copilotStudentId, st.sess.batonMode, st.sess.passthroughForced, st.sess.pairing, st.sess.panic, st.sess.spotlightPodId, st.sess.labelMode, st.sess.joinCode], st.pods, st.joined.map((j) => [j.id, j.data && [j.data.device, j.data.pt, j.data.calibrated, Math.floor((now() - (j.data.ts || 0)) / 20e3)]]), st.students.map((s) => [s.id, s.data && s.data.handRaised]), st.peek && st.peek.podId, st.peekPresence.length, st.dropIn && st.dropIn.podId, !!st.gallery, st.lite, st.preview && [st.preview.clusters.length, st.preview.unplaced.length]]); // the preview count drives the Lock button and the group count
    if (key !== lastKey || !built) { lastKey = key; render(); } else drawMap();
    const clk = root.querySelector("#mpClock"); if (clk && st.sess) clk.textContent = mmss(now() - (st.sess.createdAt || now()));
  });
  render();
  return { el: root, render, show() { root.hidden = false; render(); }, hide() { root.hidden = true; }, destroy() { off(); root.remove(); }, ui };
}
export { PALETTE };
