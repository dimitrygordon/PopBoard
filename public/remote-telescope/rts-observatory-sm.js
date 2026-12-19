// Pure observatory dome/mount/shutter animation state machine (no DOM, no Three.js).

export const OBS_STATES = {
  CLOSED: "CLOSED",
  OPENING: "OPENING",
  IDLE_OPEN: "IDLE_OPEN",
  SLEWING: "SLEWING",
  TRACKING: "TRACKING",
  EXPOSING: "EXPOSING",
  CLOSING: "CLOSING",
  WEATHER_LOCKED: "WEATHER_LOCKED",
};

/** Shortest signed angular delta in degrees in (-180, 180]. */
export function shortestAngleDeltaDeg(fromDeg, toDeg) {
  let d = ((toDeg - fromDeg) % 360 + 540) % 360 - 180;
  if (d <= -180) d += 360;
  return d;
}

export function normalizeDeg(deg) {
  return ((deg % 360) + 360) % 360;
}

export function clampAltitudeDeg(altDeg) {
  if (!Number.isFinite(altDeg)) return 55;
  return Math.max(20, Math.min(85, altDeg));
}

export function createObservatorySM(initial = {}) {
  return {
    state: initial.state ?? OBS_STATES.CLOSED,
    shutterOpen: initial.shutterOpen ?? 0, // 0 = closed, 1 = open (24 deg per leaf)
    azDeg: normalizeDeg(initial.azDeg ?? 0),
    altDeg: clampAltitudeDeg(initial.altDeg ?? 55),
    targetAzDeg: normalizeDeg(initial.targetAzDeg ?? 0),
    targetAltDeg: clampAltitudeDeg(initial.targetAltDeg ?? 55),
    exposeElapsed: 0,
    exposeDuration: 2.4,
    weatherReason: null,
  };
}

export function transitionSM(sm, event) {
  const next = { ...sm };
  switch (event.type) {
    case "WEATHER_LOCK":
      next.weatherReason = event.reason || "Weather limit exceeded";
      next.state = OBS_STATES.WEATHER_LOCKED;
      next.exposeElapsed = 0;
      return next;
    case "WEATHER_CLEAR":
      next.weatherReason = null;
      if (next.state === OBS_STATES.WEATHER_LOCKED) {
        next.state = next.shutterOpen > 0.01 ? OBS_STATES.CLOSING : OBS_STATES.CLOSED;
      }
      return next;
    case "OPEN_DOME":
      if (next.state === OBS_STATES.WEATHER_LOCKED) return next;
      if (next.shutterOpen >= 0.99) {
        next.shutterOpen = 1;
        next.state = OBS_STATES.IDLE_OPEN;
      } else {
        next.state = OBS_STATES.OPENING;
      }
      return next;
    case "CLOSE_DOME":
      next.exposeElapsed = 0;
      if (next.shutterOpen <= 0.01) {
        next.shutterOpen = 0;
        next.state = next.weatherReason ? OBS_STATES.WEATHER_LOCKED : OBS_STATES.CLOSED;
      } else {
        next.state = OBS_STATES.CLOSING;
      }
      return next;
    case "SLEW_TO":
      if (next.state === OBS_STATES.WEATHER_LOCKED) return next;
      next.targetAzDeg = normalizeDeg(event.azDeg);
      next.targetAltDeg = clampAltitudeDeg(event.altDeg);
      if (next.shutterOpen < 0.95) {
        // Automatically open shutter if closed so user never hits a dead-end
        next.state = OBS_STATES.OPENING;
      } else {
        next.state = OBS_STATES.SLEWING;
      }
      return next;
    case "START_EXPOSE":
      if (next.state === OBS_STATES.WEATHER_LOCKED) return next;
      if (next.shutterOpen < 0.95) return next;
      next.exposeElapsed = 0;
      next.exposeDuration = event.durationSec ?? 2.4;
      next.state = OBS_STATES.EXPOSING;
      return next;
    case "TRACK_UPDATE":
      if (next.state === OBS_STATES.TRACKING || next.state === OBS_STATES.EXPOSING) {
        next.targetAzDeg = normalizeDeg(event.azDeg);
        next.targetAltDeg = clampAltitudeDeg(event.altDeg);
        next.azDeg = next.targetAzDeg;
        next.altDeg = next.targetAltDeg;
      }
      return next;
    default:
      return next;
  }
}

/** Advance state machine by dtSec. If reducedMotion is true, snap immediately to end states. */
export function stepSM(sm, dtSec, { reducedMotion = false } = {}) {
  const next = { ...sm };
  const dt = Math.max(0, Math.min(dtSec, 0.25));

  if (next.state === OBS_STATES.WEATHER_LOCKED) {
    next.shutterOpen = reducedMotion ? 0 : Math.max(0, next.shutterOpen - dt * 1.4);
    return next;
  }

  if (next.state === OBS_STATES.OPENING) {
    next.shutterOpen = reducedMotion ? 1 : Math.min(1, next.shutterOpen + dt * 1.15);
    if (next.shutterOpen >= 1) {
      const needSlew =
        Math.abs(shortestAngleDeltaDeg(next.azDeg, next.targetAzDeg)) > 0.5 ||
        Math.abs(next.altDeg - next.targetAltDeg) > 0.5;
      next.state = needSlew ? OBS_STATES.SLEWING : OBS_STATES.IDLE_OPEN;
    }
    return next;
  }

  if (next.state === OBS_STATES.CLOSING) {
    next.shutterOpen = reducedMotion ? 0 : Math.max(0, next.shutterOpen - dt * 1.15);
    if (next.shutterOpen <= 0) {
      next.state = OBS_STATES.CLOSED;
    }
    return next;
  }

  if (next.state === OBS_STATES.SLEWING) {
    if (reducedMotion) {
      next.azDeg = next.targetAzDeg;
      next.altDeg = next.targetAltDeg;
      next.state = OBS_STATES.TRACKING;
      return next;
    }
    const azDelta = shortestAngleDeltaDeg(next.azDeg, next.targetAzDeg);
    const altDelta = next.targetAltDeg - next.altDeg;
    const maxAzStep = 75 * dt;
    const maxAltStep = 35 * dt;
    next.azDeg = normalizeDeg(
      Math.abs(azDelta) <= maxAzStep ? next.targetAzDeg : next.azDeg + Math.sign(azDelta) * maxAzStep
    );
    next.altDeg =
      Math.abs(altDelta) <= maxAltStep ? next.targetAltDeg : next.altDeg + Math.sign(altDelta) * maxAltStep;
    if (
      Math.abs(shortestAngleDeltaDeg(next.azDeg, next.targetAzDeg)) < 0.15 &&
      Math.abs(next.altDeg - next.targetAltDeg) < 0.15
    ) {
      next.azDeg = next.targetAzDeg;
      next.altDeg = next.targetAltDeg;
      next.state = OBS_STATES.TRACKING;
    }
    return next;
  }

  if (next.state === OBS_STATES.EXPOSING) {
    next.exposeElapsed = reducedMotion ? next.exposeDuration : next.exposeElapsed + dt;
    if (next.exposeElapsed >= next.exposeDuration) {
      next.exposeElapsed = 0;
      next.state = OBS_STATES.TRACKING;
    }
    return next;
  }

  return next;
}
