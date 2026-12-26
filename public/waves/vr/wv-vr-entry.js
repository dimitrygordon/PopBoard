// Lightweight VR entry button bootstrap for /study-waves.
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
  "position:fixed;right:16px;bottom:76px;z-index:9999;min-height:44px;padding:10px 16px;" +
  "border-radius:999px;border:2px solid #56B4E9;background:#111827;color:#F3EAD6;" +
  "font:600 14px/1.2 system-ui,sans-serif;cursor:pointer;";
document.body.appendChild(btn);

let mounted = null;

async function launchVR({ startSession = false } = {}) {
  if (!mounted) {
    const mod = await import("./wv-vr.js");
    mounted = mod.mountWavesVR({ search: window.location.search, xrsim });
  }
  if (startSession && mounted.sessionController && !mounted.sessionController.isActive()) {
    await mounted.sessionController.enterVR();
  }
  return mounted;
}

const bootstrapHook = {
  module: "waves",
  ready: true,
  active: false,
  xrsim,
  button: btn,
  enterPreview: () => launchVR({ startSession: false }),
};
window.__wavesVR = bootstrapHook;
window.__wavesInterferenceVR = bootstrapHook;

btn.addEventListener("click", () => {
  launchVR({ startSession: !xrsim }).catch((err) => console.error("[wv-vr]", err));
});

if (xrsim) {
  btn.hidden = true;
  btn.disabled = true;
  const bar = document.createElement("div");
  bar.setAttribute("role", "status");
  bar.textContent = 'Pull trigger on "Standing", "Ripple", or "Double Slit" to explore wave benches';
  bar.style.cssText =
    "position:fixed;bottom:16px;left:50%;transform:translateX(-50%);z-index:9999;" +
    "padding:10px 18px;border-radius:999px;background:rgba(19,27,38,0.94);color:#F4EFE6;" +
    "border:1.5px solid #56B4E9;font:600 14px/1.3 system-ui,sans-serif;pointer-events:none;" +
    "max-width:calc(100vw - 32px);text-align:center;";
  document.body.appendChild(bar);
  const exitBtn = document.createElement("button");
  exitBtn.type = "button";
  exitBtn.className = "wv-vr-exit";
  exitBtn.textContent = "Exit VR Preview";
  exitBtn.style.cssText =
    "position:fixed;top:14px;right:16px;z-index:10000;min-height:44px;padding:0 18px;" +
    "border-radius:999px;border:2px solid #D55E00;background:#2A1B18;color:#F4EFE6;" +
    "font:700 15px/1 system-ui,sans-serif;cursor:pointer;";
  exitBtn.addEventListener("click", () => {
    const q = new URLSearchParams(window.location.search);
    q.delete("xrsim");
    const qs = q.toString();
    window.location.href = window.location.pathname + (qs ? "?" + qs : "");
  });
  document.body.appendChild(exitBtn);
  launchVR({ startSession: false }).catch((err) => console.error("[wv-vr]", err));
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
