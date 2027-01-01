// Lightweight VR entry button bootstrap for /study-orbits.
// Lazy-loads Three.js r170 and orbits-vr.js only when the user enters VR or ?xrsim=1 is set.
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
  "font:600 14px/1.2 system-ui,sans-serif;cursor:pointer;min-height:44px;min-width:44px;";
document.body.appendChild(btn);

let mounted = null;

async function launchVR({ startSession = false } = {}) {
  if (!mounted) {
    const mod = await import("./orbits-vr.js");
    mounted = mod.mountOrbitsVR({ search: window.location.search, xrsim });
  }
  if (startSession && mounted.sessionController && !mounted.sessionController.isActive()) {
    await mounted.sessionController.enterVR();
  }
  return mounted;
}

const bootstrapHook = {
  module: "orbits",
  ready: true,
  active: false,
  xrsim,
  button: btn,
  enterPreview: () => launchVR({ startSession: false }),
};
window.__omVR = bootstrapHook;
window.__orbitsVR = bootstrapHook;

btn.addEventListener("click", () => {
  launchVR({ startSession: !xrsim }).catch((err) => console.error("[orbits-vr]", err));
});

if (xrsim) {
  btn.hidden = true;
  btn.disabled = true;
  btn.setAttribute("aria-hidden", "true");
  launchVR({ startSession: false }).catch((err) => console.error("[orbits-vr]", err));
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
