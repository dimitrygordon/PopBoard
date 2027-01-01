// Lightweight VR entry button bootstrap for /study-rocket-mission.
// Lazy-loads Three.js r170 and rocket-vr.js only on click or ?xrsim=1.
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
    const mod = await import("./rocket-vr.js");
    mounted = mod.mountRocketVR({ search: window.location.search, xrsim });
  }
  if (startSession && mounted.sessionController && !mounted.sessionController.isActive()) {
    await mounted.sessionController.enterVR();
  }
  return mounted;
}

const bootstrapHook = {
  module: "rocket-mission",
  ready: true,
  active: false,
  xrsim,
  button: btn,
  enterPreview: () => launchVR({ startSession: false }),
};
window.__rmVR = bootstrapHook;
window.__rocketVR = bootstrapHook;

btn.addEventListener("click", () => {
  launchVR({ startSession: !xrsim }).catch((err) => console.error("[rocket-vr]", err));
});

if (xrsim) {
  btn.hidden = true;
  btn.disabled = true;
  btn.setAttribute("aria-hidden", "true");
  launchVR({ startSession: false }).catch((err) => console.error("[rocket-vr]", err));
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
