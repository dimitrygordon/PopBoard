// Lightweight VR entry button bootstrap for /study-sandbox.
// Lazy-loads Three.js r170 and space-sandbox-vr.js only when entering VR or ?xrsim=1.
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
    const mod = await import("./space-sandbox-vr.js");
    mounted = mod.mountSpaceSandboxVR({ search: window.location.search, xrsim });
  }
  if (startSession && mounted.sessionController && !mounted.sessionController.isActive()) {
    await mounted.sessionController.enterVR();
  }
  return mounted;
}

const bootstrapHook = {
  module: "space-sandbox",
  ready: true,
  active: false,
  xrsim,
  button: btn,
  enterPreview: () => launchVR({ startSession: false }),
};
window.__sbVR = bootstrapHook;
window.__spaceSandboxVR = bootstrapHook;

btn.addEventListener("click", () => {
  launchVR({ startSession: !xrsim }).catch((err) => console.error("[space-sandbox-vr]", err));
});

if (xrsim) {
  btn.hidden = false;
  btn.disabled = false;
  btn.textContent = "VR Preview";
  launchVR({ startSession: false }).catch((err) => console.error("[space-sandbox-vr]", err));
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
