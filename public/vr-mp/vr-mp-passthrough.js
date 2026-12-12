// Class Passthrough: immersive-ar negotiation + an instant toggle (clear alpha + hidden virtual backdrop). No session restart.
// Quest 3 guard: when passthrough is OFF the clear alpha is forced back to 1 and the lab's background is restored; inside an
// immersive-ar session the presence quad batch also draws an opaque far-plane backdrop (three clears to alpha 0 in alpha-blend).
import { passthroughPolicy } from "./vr-mp-core.js";
import { mpXrMode, requestMpSession } from "./vr-mp-adapter.js";

export { mpXrMode, requestMpSession };

export function createPassthrough(renderer, scene, {
  environment = () => [],
  getBlendMode = () => { const s = renderer.xr && renderer.xr.getSession && renderer.xr.getSession(); return (s && s.environmentBlendMode) || "opaque"; }
} = {}) {
  let on = false, savedBg = scene.background, savedFog = scene.fog;
  const supported = () => { const b = getBlendMode(); return b === "alpha-blend" || b === "additive"; };
  function setPassthrough(want) {
    const next = !!want && supported();
    if (next === on) return { on, supported: supported() };
    on = next;
    if (on) { savedBg = scene.background; savedFog = scene.fog; scene.background = null; scene.fog = null; }
    else { scene.background = savedBg; scene.fog = savedFog; }
    if (renderer.setClearAlpha) renderer.setClearAlpha(on ? 0 : 1);
    for (const o of environment() || []) if (o) o.visible = !on;
    return { on, supported: supported() };
  }
  return {
    setPassthrough,
    get on() { return on; },
    get supported() { return supported(); },
    policy(p) { return passthroughPolicy({ ...p, supported: supported() }); },
    dispose() { setPassthrough(false); }
  };
}
export function resolvePassthrough(p) { return passthroughPolicy(p); }
