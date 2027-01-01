// Zero-motion-sickness comfort and locomotion helper for Quest 3S classroom use.
// Enforces 30-degree snap turns with hysteresis/cooldown, zero smooth artificial yaw/pitch,
// fixed viewpoints, and local-floor height offset clamping.

export const SNAP_TURN_DEG = 30;
export const SNAP_TURN_RAD = (SNAP_TURN_DEG * Math.PI) / 180;
export const SNAP_ENGAGE_THRESHOLD = 0.7;
export const SNAP_RELEASE_THRESHOLD = 0.35;
export const SNAP_COOLDOWN_MS = 280;
export const MIN_HEIGHT_OFFSET = -0.6;
export const MAX_HEIGHT_OFFSET = 0.8;

// Rigs registered by createVRComfort, so VRInput can attach controllers to the moving
// rig even when a module passes the scene (CC-2). Weak references avoid leaks.
const registeredRigs = [];
let rigRegistryVersion = 0;

/** Monotonic version counter incremented when rigs register or unregister. */
export function getRegisteredVRRigVersion() {
  return rigRegistryVersion;
}

/** Register a player rig so kit input can follow it. Returns an unregister function. */
export function registerVRRig(rig) {
  if (!rig) return () => {};
  registeredRigs.push(new WeakRef(rig));
  rigRegistryVersion++;
  return () => unregisterVRRig(rig);
}

export function unregisterVRRig(rig) {
  let removed = false;
  for (let i = registeredRigs.length - 1; i >= 0; i--) {
    const r = registeredRigs[i].deref();
    if (!r || r === rig) {
      registeredRigs.splice(i, 1);
      removed = true;
    }
  }
  if (removed) rigRegistryVersion++;
}

/** Live registered rigs, most recent last. */
export function getRegisteredVRRigs() {
  const out = [];
  for (let i = registeredRigs.length - 1; i >= 0; i--) {
    const r = registeredRigs[i].deref();
    if (!r) registeredRigs.splice(i, 1);
    else out.push(r);
  }
  return out;
}

function degToRad(deg) {
  return (deg * Math.PI) / 180;
}

function normalizeDeg(deg) {
  let d = deg % 360;
  if (d >= 180) d -= 360;
  if (d < -180) d += 360;
  return d === -0 ? 0 : d;
}

/** Detect user reduced-motion preference safely in browser or Node. */
export function isReducedMotion(win = globalThis.window) {
  if (!win || typeof win.matchMedia !== "function") return false;
  return !!win.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Create a Quest 3S comfort controller.
 * Smooth artificial yaw and pitch are strictly disabled by design.
 */
export function createVRComfort({
  snapAngleDeg = SNAP_TURN_DEG,
  engageThreshold = SNAP_ENGAGE_THRESHOLD,
  releaseThreshold = SNAP_RELEASE_THRESHOLD,
  cooldownMs = SNAP_COOLDOWN_MS,
  viewpoints = [],
  initialViewpointId = null,
  minHeightOffset = MIN_HEIGHT_OFFSET,
  maxHeightOffset = MAX_HEIGHT_OFFSET,
  rig = null,
  onSnapTurn = null,
  onViewpointChange = null,
  onBlink = null,
} = {}) {
  if (rig) registerVRRig(rig);
  const stepDeg = Math.abs(Number(snapAngleDeg) || SNAP_TURN_DEG);
  const vpList = viewpoints.map((vp) => ({
    id: vp.id,
    label: vp.label || vp.id,
    position: Array.isArray(vp.position) ? [vp.position[0] || 0, vp.position[1] || 0, vp.position[2] || 0] : [0, 0, 0],
    yawDeg: Number(vp.yawDeg) || 0,
  }));

  let yawDeg = 0;
  let heightOffset = 0;
  let armed = true;
  let lastSnapMs = -Infinity;
  let currentVpIndex = vpList.length ? 0 : -1;

  if (initialViewpointId && vpList.length) {
    const idx = vpList.findIndex((v) => v.id === initialViewpointId);
    if (idx >= 0) currentVpIndex = idx;
  }

  function applyRigTransform() {
    if (!rig) return;
    const basePos = currentVpIndex >= 0 ? vpList[currentVpIndex].position : [0, 0, 0];
    if (rig.position && typeof rig.position.set === "function") {
      rig.position.set(basePos[0], basePos[1] + heightOffset, basePos[2]);
    } else if (rig.position) {
      rig.position.x = basePos[0];
      rig.position.y = basePos[1] + heightOffset;
      rig.position.z = basePos[2];
    }
    if (rig.rotation) {
      rig.rotation.y = degToRad(yawDeg);
      // Enforce zero artificial pitch/roll on the rig.
      rig.rotation.x = 0;
      rig.rotation.z = 0;
    }
  }

  if (currentVpIndex >= 0) {
    yawDeg = normalizeDeg(vpList[currentVpIndex].yawDeg);
    applyRigTransform();
  }

  function snapTurn(direction) {
    const dir = direction >= 0 ? 1 : -1;
    const deltaDeg = dir * stepDeg;
    const deltaRad = degToRad(deltaDeg);
    yawDeg = normalizeDeg(yawDeg + deltaDeg);
    const yawRad = degToRad(yawDeg);
    applyRigTransform();

    const payload = { turned: true, direction: dir, deltaDeg, deltaRad, yawDeg, yawRad };
    if (typeof onSnapTurn === "function") onSnapTurn(payload);
    return payload;
  }

  /**
   * Process horizontal thumbstick input with hysteresis and cooldown.
   * Positive stick X (push right) turns clockwise (negative yaw in Three.js Y-up).
   */
  function processThumbstick(x, nowMs = Date.now()) {
    const val = Number(x) || 0;
    const abs = Math.abs(val);

    if (abs <= releaseThreshold) {
      armed = true;
      return { turned: false, yawDeg, yawRad: degToRad(yawDeg) };
    }

    if (armed && abs >= engageThreshold && nowMs - lastSnapMs >= cooldownMs) {
      armed = false;
      lastSnapMs = nowMs;
      const direction = val > 0 ? -1 : 1;
      return snapTurn(direction);
    }

    return { turned: false, yawDeg, yawRad: degToRad(yawDeg) };
  }

  function setViewpoint(id, { blink = true } = {}) {
    const idx = vpList.findIndex((v) => v.id === id);
    if (idx < 0) return null;
    const vp = vpList[idx];

    if (blink && typeof onBlink === "function") {
      onBlink({ phase: "start", viewpoint: vp });
    }

    currentVpIndex = idx;
    yawDeg = normalizeDeg(vp.yawDeg);
    applyRigTransform();

    if (typeof onViewpointChange === "function") {
      onViewpointChange(vp);
    }

    if (blink && typeof onBlink === "function") {
      onBlink({ phase: "end", viewpoint: vp });
    }

    return vp;
  }

  function nextViewpoint(opts) {
    if (!vpList.length) return null;
    const nextIdx = (currentVpIndex + 1) % vpList.length;
    return setViewpoint(vpList[nextIdx].id, opts);
  }

  function prevViewpoint(opts) {
    if (!vpList.length) return null;
    const prevIdx = (currentVpIndex - 1 + vpList.length) % vpList.length;
    return setViewpoint(vpList[prevIdx].id, opts);
  }

  function setHeightOffset(meters) {
    const m = Number(meters);
    const val = Number.isFinite(m) ? m : 0;
    heightOffset = Math.max(minHeightOffset, Math.min(maxHeightOffset, val));
    applyRigTransform();
    return heightOffset;
  }

  function reset() {
    armed = true;
    lastSnapMs = -Infinity;
    heightOffset = 0;
    if (vpList.length) {
      currentVpIndex = 0;
      yawDeg = normalizeDeg(vpList[0].yawDeg);
    } else {
      yawDeg = 0;
    }
    applyRigTransform();
  }

  return {
    get allowSmoothYaw() {
      return false;
    },
    get allowSmoothPitch() {
      return false;
    },
    get snapAngleDeg() {
      return stepDeg;
    },
    get yawDeg() {
      return yawDeg;
    },
    get yawRad() {
      return degToRad(yawDeg);
    },
    getHeightOffset: () => heightOffset,
    getViewpoint: () => (currentVpIndex >= 0 ? vpList[currentVpIndex] : null),
    getViewpoints: () => vpList.slice(),
    processThumbstick,
    snapTurn,
    setViewpoint,
    nextViewpoint,
    prevViewpoint,
    setHeightOffset,
    reset,
  };
}
