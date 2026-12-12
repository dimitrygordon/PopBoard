// Beyond 3D (fourth-dimension) Class Session adapters. One moduleId for both books: the VR storybook
// (study-fourth-dimension-vr.html) and the flat 22-page book (study-fourth-dimension.html). Syncs control INPUTS only: which
// book, the page id p and, in the storybook, the help level. Never synced: the exit-ticket answers (student work), narration
// audio and mute, the view (look yaw and pitch, captions, paper theme) and any hands-on twist of the page's model. A page id
// from the other book is ignored, so a mixed class never jumps to a page that does not exist here.
import { defineAdapter, watchByPolling } from "../../vr-mp/vr-mp-adapter.js"; // same URL vr-mp-session.js resolves: one module instance, one echo-guard flag
import { guardLockedState } from "../../vr-mp/vr-mp-lab2.js?v=20261212d"; // Demo Lock state-revert guard (same URL the lab glue is loaded from: one instance)

export const MP_KEYS = ["book", "p", "help"];
export const PRIVATE_KEYS = ["ticket", "muted", "yaw", "pitch", "paper", "captionScale"];
/** Seated: the arc is centred 1.48 m ahead (ahead), so the first two classmates sit about 33 deg left and right of the seat,
 * about 2.1 m out at head height: inside the view, above the caption panel and the strip, either side of the scene. */
export const PEER_RING = { r: 1.2, angScale: 1.75, shift: 0, rightShift: 0, ahead: 1.48 };
export const SUMMARY = [{ k: "p", label: "page" }, { k: "help", label: "help" }];
export const MODULE_VR = { moduleId: "fourth-dimension", file: "study-fourth-dimension-vr.html", title: "Beyond 3D" };
export const MODULE_FLAT = { moduleId: "fourth-dimension", file: "study-fourth-dimension.html", title: "Beyond 3D" };

const clampHelp = (v, d) => (Number.isFinite(+v) && v !== null && v !== "" ? Math.max(0, Math.min(2, Math.round(+v))) : d);
const cleanId = (v) => (typeof v === "string" && /^[a-z0-9:-]{1,40}$/i.test(v) ? v : null);

/** Storybook state. book.pageId(): current id ("s3" or "card:<scene>"); book.help(). */
export function storyState(book) { return { book: "vr", p: book.pageId(), help: book.help() }; }
/** Flat book state (help is carried for the storybook, never shown here). */
export function flatState(book, lastHelp = 1) { return { book: "flat", p: book.pageId(), help: lastHelp }; }

/**
 * Storybook bridge: { pageId(), help(), ids(), setHelp(n), goTo(id), setLockedUI(on, reason), anchor(), environment(), sceneStats() }.
 * goTo and setHelp must apply without transitions or narration side effects that write back.
 */
export function createStoryAdapter(bridge) {
  const getState = () => storyState(bridge);
  return guardLockedState(defineAdapter({
    id: "fourth-dimension", schema: 1,
    getState,
    applyState(s) {
      if (!s || (s.book && s.book !== "vr")) return; // a flat-book page id means nothing in the storybook
      const h = clampHelp(s.help, bridge.help()); if (h !== bridge.help()) bridge.setHelp(h);
      const id = cleanId(s.p); if (id && id !== bridge.pageId() && bridge.ids().includes(id)) bridge.goTo(id);
    },
    setLocked(on, reason) { bridge.setLockedUI(!!on, reason || ""); },
    onControlChange: (cb) => watchByPolling(getState, cb, { ms: 250 }),
    peerRing: PEER_RING,
    keys: MP_KEYS, privateKeys: PRIVATE_KEYS, summaryKeys: SUMMARY, lockGroups: [], events: [],
    anchor: () => bridge.anchor(), environment: () => bridge.environment(), sceneStats: () => bridge.sceneStats()
  }));
}

/** Flat book bridge: { pageId(), ids(), goTo(id), setLockedUI(on, reason) }. */
export function createFlatAdapter(bridge) {
  let help = 1;
  const getState = () => flatState(bridge, help);
  return guardLockedState(defineAdapter({
    id: "fourth-dimension", schema: 1,
    getState,
    applyState(s) {
      if (!s || (s.book && s.book !== "flat")) return;
      help = clampHelp(s.help, help);
      const id = cleanId(s.p); if (id && id !== bridge.pageId() && bridge.ids().includes(id)) bridge.goTo(id);
    },
    setLocked(on, reason) { bridge.setLockedUI(!!on, reason || ""); },
    onControlChange: (cb) => watchByPolling(getState, cb, { ms: 250 }),
    keys: MP_KEYS, privateKeys: PRIVATE_KEYS, summaryKeys: SUMMARY, lockGroups: [], events: []
  }));
}

/** Called only when the URL carries a class context (?board=, ?teacher=, ?mp=, ?mplocal=1). */
export async function startStoryMp(bridge) {
  const { startLabMp, mountHost } = await import("../../vr-mp/vr-mp-lab2.js?v=20261212d");
  return startLabMp(createStoryAdapter(bridge), { moduleInfo: MODULE_VR, applyPassthrough: (on) => bridge.applyPassthrough(on), host: mountHost(bridge.hostStyle || {}, [document.querySelector("header.top")]), controls: null, hdr: document.querySelector("header.top") });
}
export async function startFlatMp(bridge) {
  const { startLabMp, mountHost } = await import("../../vr-mp/vr-mp-lab2.js?v=20261212d");
  return startLabMp(createFlatAdapter(bridge), { moduleInfo: MODULE_FLAT, host: mountHost({}, [document.querySelector("header.hud"), document.getElementById("caption")]), controls: null, hdr: document.querySelector("header.hud") });
}
