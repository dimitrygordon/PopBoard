// Observation queue service with full Spec Section 5.2 state machine (KV or in-memory store).

export const QUEUE_STATES = [
  "DRAFT",
  "SUBMITTED",
  "QUEUED",
  "WEATHER_CHECK",
  "EXPOSING",
  "COMPLETED",
  "WEATHERED_OUT",
  "TARGET_UNAVAILABLE",
  "REJECTED",
  "CANCELLED",
];

const VALID_TRANSITIONS = {
  DRAFT: ["SUBMITTED", "CANCELLED"],
  SUBMITTED: ["QUEUED", "REJECTED", "CANCELLED"],
  QUEUED: ["WEATHER_CHECK", "TARGET_UNAVAILABLE", "CANCELLED"],
  WEATHER_CHECK: ["EXPOSING", "WEATHERED_OUT", "CANCELLED"],
  EXPOSING: ["COMPLETED", "CANCELLED"],
  WEATHERED_OUT: ["QUEUED", "CANCELLED"],
  TARGET_UNAVAILABLE: [],
  REJECTED: [],
  COMPLETED: [],
  CANCELLED: [],
};

export function createMemoryStore() {
  const map = new Map();
  return {
    async get(key) {
      return map.has(key) ? map.get(key) : null;
    },
    async put(key, val) {
      map.set(key, val);
    },
    async delete(key) {
      map.delete(key);
    },
    async list() {
      return { keys: [...map.keys()].map((name) => ({ name })) };
    },
  };
}

export function validateBid(bid) {
  if (!bid || typeof bid !== "object") return "Body must be JSON object";
  if (!["KP", "MK", "LP", "PA", "HST"].includes(bid.siteId)) return "Invalid siteId";
  if (typeof bid.raDeg !== "number" || bid.raDeg < 0 || bid.raDeg >= 360) return "Invalid raDeg";
  if (typeof bid.decDeg !== "number" || bid.decDeg < -90 || bid.decDeg > 90) return "Invalid decDeg";
  if (typeof bid.exptimeSec !== "number" || bid.exptimeSec < 1 || bid.exptimeSec > 3600) return "Invalid exptimeSec";
  return null;
}

export function canTransition(fromState, toState) {
  return (VALID_TRANSITIONS[fromState] || []).includes(toState);
}

export async function createBid(store, bid, nowMs = Date.now()) {
  const err = validateBid(bid);
  const id = `PB-RTS-${nowMs.toString(36).toUpperCase()}-${Math.floor(Math.random() * 900 + 100)}`;
  const item = {
    id,
    siteId: bid.siteId,
    object: bid.object || "Custom Target",
    raDeg: bid.raDeg,
    decDeg: bid.decDeg,
    filterId: bid.filterId || "r",
    exptimeSec: bid.exptimeSec,
    stackCount: Math.max(1, Math.min(8, Number(bid.stackCount) || 1)),
    binning: bid.binning === "1x1" ? "1x1" : "2x2",
    state: err ? "REJECTED" : "QUEUED",
    error: err || null,
    submittedAt: new Date(nowMs).toISOString(),
  };
  await store.put(`bid:${id}`, JSON.stringify(item));
  return item;
}

export async function listBids(store) {
  const listed = await store.list({ prefix: "bid:" });
  const out = [];
  for (const k of listed.keys || []) {
    if (!k.name.startsWith("bid:")) continue;
    const raw = await store.get(k.name);
    if (raw) out.push(JSON.parse(raw));
  }
  out.sort((a, b) => (a.submittedAt < b.submittedAt ? 1 : -1));
  return out;
}

export async function transitionBid(store, id, nextState) {
  const raw = await store.get(`bid:${id}`);
  if (!raw) return null;
  const item = JSON.parse(raw);
  if (!canTransition(item.state, nextState)) {
    throw new Error(`Invalid transition ${item.state} -> ${nextState}`);
  }
  item.state = nextState;
  await store.put(`bid:${id}`, JSON.stringify(item));
  return item;
}

export async function cancelBid(store, id) {
  const raw = await store.get(`bid:${id}`);
  if (!raw) return null;
  const item = JSON.parse(raw);
  if (["COMPLETED", "REJECTED", "TARGET_UNAVAILABLE", "CANCELLED"].includes(item.state)) {
    return item;
  }
  item.state = "CANCELLED";
  await store.put(`bid:${id}`, JSON.stringify(item));
  return item;
}
