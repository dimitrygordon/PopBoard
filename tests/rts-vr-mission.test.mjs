import test from "node:test";
import assert from "node:assert/strict";
import { createStore, MISSIONS } from "../public/remote-telescope/rts-state.js";

test("Mission 1 progression tracks dome, slew, expose, and stretch to completion", () => {
  assert.equal(MISSIONS.length, 3);
  const store = createStore({ mode: "sim", siteId: "MK", targetId: "M42" });
  store.dispatch({ type: "SET_WEATHER_OVERRIDE", mode: "clear" });
  assert.equal(store.getState().mission1.complete, false);

  store.dispatch({ type: "SET_DOME_OPEN", open: true });
  assert.equal(store.getState().mission1.domeOpened, true);

  store.dispatch({ type: "TRIGGER_SLEW" });
  assert.equal(store.getState().mission1.slewed, true);

  store.dispatch({ type: "SUBMIT_OBSERVATION" });
  const req = store.getState().queue[0];
  store.dispatch({ type: "COMPLETE_OBSERVATION", id: req.id, openViewer: false });
  assert.equal(store.getState().mission1.exposed, true);
  assert.equal(store.getState().mission1.complete, false);

  store.dispatch({ type: "AUTO_STRETCH" });
  assert.equal(store.getState().mission1.stretched, true);
  assert.equal(store.getState().mission1.complete, true);

  store.dispatch({ type: "RESET_SANDBOX" });
  assert.equal(store.getState().mission1.complete, false);
  assert.equal(store.getState().domeOpen, false);
});

test("xrSimMode and calmMode initialize interior sim cleanly", () => {
  const store = createStore({ xrSimMode: true, calmMode: true });
  assert.equal(store.getState().mode, "sim");
  assert.equal(store.getState().viewMode, "interior");
  assert.equal(store.getState().xrSimMode, true);
  assert.equal(store.getState().calmMode, true);
});
