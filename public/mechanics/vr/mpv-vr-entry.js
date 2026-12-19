// Lightweight VR entry button bootstrap for /study-mechanics (#39).
// Loaded BEFORE mechanics-ui.js so ?xrsim=1 is captured prior to history.replaceState.

import { isWebXRSupported } from "../../shared/vr-kit/session.js";

const params = new URLSearchParams(window.location.search);
const xrsim = params.get("xrsim") === "1";

const btn = document.createElement("button");
btn.type = "button";
btn.className = "vr-kit-btn";
btn.textContent = "Enter VR";
btn.disabled = true;
btn.hidden = true;
btn.style.cssText =
  "position:fixed;right:16px;bottom:76px;z-index:9999;padding:10px 16px;" +
  "border-radius:999px;border:2px solid #56B4E9;background:#111827;color:#F3EAD6;" +
  "font:600 14px/1.2 system-ui,sans-serif;cursor:pointer;";
document.body.appendChild(btn);

let mounted = null;

async function launchVR({ startSession = false } = {}) {
  if (!mounted) {
    const mod = await import("./mpv-vr-scene.js");
    mounted = mod.mountMechanicsVR({
      xrsim,
      onExit: () => {
        mounted = null;
        hook.active = false;
      }
    });
    hook.active = true;
  }
  if (startSession && mounted.sessionController && !mounted.sessionController.isActive()) {
    await mounted.sessionController.enterVR();
  }
  return mounted;
}

const hook = {
  module: "mechanics",
  ready: true,
  active: false,
  xrsim,
  button: btn,
  enterPreview: () => launchVR({ startSession: false }),
  getMetrics: () => (mounted ? mounted.getMetrics() : null),
  action: (id) => (mounted ? mounted.handleAction(id) : null)
};
window.__mechanicsVR = hook;

btn.addEventListener("click", () => {
  launchVR({ startSession: !xrsim }).catch((err) => console.error("[mpv-vr]", err));
});

if (xrsim) {
  btn.hidden = false;
  btn.disabled = false;
  btn.textContent = "VR Preview";
  launchVR({ startSession: false }).catch((err) => console.error("[mpv-vr]", err));
} else {
  isWebXRSupported(navigator, "immersive-vr").then((res) => {
    if (res.supported) {
      btn.hidden = false;
      btn.disabled = false;
    } else {
      btn.hidden = true;
      btn.disabled = true;
    }
  });
}
