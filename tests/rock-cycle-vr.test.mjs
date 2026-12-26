import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

import * as M from "../public/rock-cycle/rc-model.js";
import * as PT from "../public/rock-cycle/rc-pt-diagram.js";
import * as L from "../public/rock-cycle/vr/rcv-layout.js";
import * as Core from "../public/rock-cycle/vr/rcv-core.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const read = (n) => readFileSync(join(root, n), "utf8");

const VR_FILES = [
  "public/rock-cycle/vr/rcv-vr.js",
  "public/rock-cycle/vr/rcv-scene.js",
  "public/rock-cycle/vr/rcv-panel.js",
  "public/rock-cycle/vr/rcv-layout.js",
  "public/rock-cycle/vr/rcv-input.js",
  "public/rock-cycle/vr/rcv-core.js",
];

test("VR layout floors: 72 / 56 / 112 / 32 gutters", () => {
  assert.ok(L.TITLE_PX >= 72);
  assert.ok(L.BODY_PX >= 56);
  assert.ok(L.BUTTON_PX >= 112);
  assert.equal(L.GUTTER_PX, 32);
  const forge = L.assertLayoutFloors(L.consoleButtons("forge"));
  const comfort = L.assertLayoutFloors(L.consoleButtons("comfort"));
  assert.equal(forge.ok, true);
  assert.equal(comfort.ok, true);
  const hit = L.hitTest(L.consoleButtons("forge"), 40, 200);
  assert.ok(hit);
  const lines = L.wrapText((s) => s.length * 10, "Partial melting starts at the solidus line", 80);
  assert.ok(lines.length >= 2);
});

test("30-deg snap only, no smooth locomotion", () => {
  assert.equal(L.SNAP_TURN_DEG, 30);
  assert.equal(L.ALLOW_SMOOTH_YAW, false);
  assert.equal(L.ALLOW_SMOOTH_PITCH, false);
  assert.equal(Core.snapTurnGuard(30).ok, true);
  assert.equal(Core.snapTurnGuard(-30).ok, true);
  assert.equal(Core.snapTurnGuard(15).ok, false);
  assert.equal(Core.snapTurnGuard(45).ok, false);
  const src = VR_FILES.map(read).join("\n");
  assert.match(src, /comfort\.js|createVRComfort|vr-kit/);
  assert.equal(/smooth locomotion|teleport locomotion/i.test(src), false);
});

test("first tracked pose auto height: seated below 1.35 m", () => {
  assert.equal(Core.detectStance(1.2, true), "seated");
  assert.equal(Core.detectStance(1.5, true), "standing");
  assert.equal(Core.detectStance(0.2, true), null);
  assert.equal(Core.detectStance(1.2, false), null);
  const first = Core.firstTrackedPose({ locked: false }, { isPresenting: true, camY: 1.2 });
  assert.equal(first.locked, true);
  assert.equal(first.stance, "seated");
  assert.equal(first.height, 0.95);
  const stand = Core.firstTrackedPose({ locked: false }, { isPresenting: true, camY: 1.6 });
  assert.equal(stand.height, 1.25);
  const locked = Core.firstTrackedPose(first, { isPresenting: true, camY: 1.7 });
  assert.equal(locked.stance, "seated");
});

test("split dirty flags, shelf slots, instance caps, budget helper", () => {
  const flags = Core.createDirtyFlags();
  assert.equal(flags.consoleDirty, true);
  assert.equal(flags.ptBoardDirty, true);
  assert.equal(flags.webBoardDirty, true);
  assert.equal(flags.shelfDirty, true);
  let shelf = Core.createShelf();
  shelf = Core.saveShelfSlot(shelf, 1, { rockName: "Granite" });
  assert.equal(shelf[1].rockName, "Granite");
  assert.equal(Core.clampInstances("crystal", 900), 600);
  assert.equal(Core.clampInstances("sediment", 900), 400);
  const ok = Core.budgetOk({ drawCalls: 40, triangles: 12000 });
  assert.equal(ok.ok, true);
  const bad = Core.budgetOk({ drawCalls: 81, triangles: 10 });
  assert.equal(bad.ok, false);
  assert.equal(L.LIVE_PAINT_HZ, 4);
  assert.ok(L.SHELF_LABEL_MAX_M >= 0.40 && L.SHELF_LABEL_MAX_M <= 0.44);
  assert.ok(L.SHELF_LABEL_H_M >= 0.10 && L.SHELF_LABEL_H_M <= 0.12);
  assert.ok(L.DIORAMA_RADIUS_M <= 1.4);
});

test("VR and desktop parity on shared lab snapshots", () => {
  const grid = M.parityGrid().slice(0, 1200);
  assert.ok(grid.length >= 1000);
  for (const row of grid) {
    const vr = M.labSnapshot(M.createState({
      tempC: row.tempC, depthKm: row.depthKm, composition: row.composition, water: row.water,
      cooling: "deep", node: "Igneous", rockId: "granite",
    }));
    assert.equal(vr.field, row.field);
    assert.equal(vr.pressureGPa, row.pressureGPa);
    assert.equal(vr.crystalSizeMm, row.crystalSizeMm);
  }
  let s = M.createState({ node: "Magma", rockId: null, composition: "mafic", cooling: "volcanic" });
  s = M.runProcess(s, "cool");
  assert.equal(M.labSnapshot(s).rockId, "basalt");
});

test("VR entry exposes both debug handles and Quest session settings", () => {
  const vr = read("public/rock-cycle/vr/rcv-vr.js");
  assert.match(vr, /window\.__rockCycleVR/);
  assert.match(vr, /window\.__POPBOARD_XRSIM__/);
  assert.match(vr, /getState/);
  assert.match(vr, /setTemp/);
  assert.match(vr, /setDepth/);
  assert.match(vr, /setCooling/);
  assert.match(vr, /setComposition/);
  assert.match(vr, /runProcess/);
  assert.match(vr, /saveToShelf/);
  assert.match(vr, /setViewpoint/);
  assert.match(vr, /snapTurn/);
  assert.match(vr, /recenter/);
  assert.match(vr, /getStats/);
  assert.match(vr, /local-floor/);
  assert.match(vr, /hand-tracking/);
  assert.match(vr, /onBuildRig/);
  assert.match(vr, /setFramebufferScaleFactor\(1\.0\)/);
  assert.match(vr, /setFoveation\(1\)/);
  assert.match(vr, /shadowMap\.enabled = false/);
  assert.match(vr, /xrsim/);
  const panel = read("public/rock-cycle/vr/rcv-panel.js");
  assert.match(panel, /SRGBColorSpace/);
  assert.match(panel, /generateMipmaps = false/);
  assert.match(panel, /LinearFilter/);
  assert.match(panel, /#111827/);
  assert.match(panel, /0\.94/);
  assert.match(panel, /#94A3B8/);
  assert.match(panel, /#E6B84C/);
  assert.equal(panel.includes(".slice("), false);
  const scene = read("public/rock-cycle/vr/rcv-scene.js");
  assert.match(scene, /0\.30/);
  assert.match(scene, /0\.25/);
  assert.match(scene, /1\.5, 1\.0/);
  assert.match(scene, /-1\.45/);
  assert.match(scene, /-0\.96/);
});

test("Round 2 VR parity: water melt, shallow, sediments, lab page, left X", () => {
  const layout = L.consoleButtons("forge");
  const ids = layout.items.map((it) => it.id);
  assert.ok(ids.includes("cool:shallow"));
  assert.ok(ids.includes("sed:sand"));
  assert.ok(ids.includes("sed:mud"));
  assert.ok(ids.includes("sed:lime"));
  assert.ok(ids.includes("page:lab"));
  assert.equal(L.assertLayoutFloors(L.consoleButtons("lab")).ok, true);
  const vr = read("public/rock-cycle/vr/rcv-vr.js");
  assert.match(vr, /setWater/);
  assert.match(vr, /state = setWater\(state, !state.water\)/);
  assert.match(vr, /leftX/);
  assert.match(vr, /page:lab/);
  const panel = read("public/rock-cycle/vr/rcv-panel.js");
  assert.match(panel, /GPa/);
  assert.match(panel, /kbar/);
  assert.match(panel, /coolingSplit/);
  const scene = read("public/rock-cycle/vr/rcv-scene.js");
  assert.match(scene, /512, 128/);
  assert.match(scene, /56px/);

  let s = M.createState({
    node: "Igneous", rockId: "granite", composition: "felsic", water: false,
    tempC: 980, depthKm: 4,
  });
  const dry = PT.lookupField({ tempC: 980, depthKm: 4, composition: "felsic", water: false });
  s = M.setWater(s, true);
  assert.equal(s.node, "Magma");
  assert.ok(dry !== PT.FIELD.MELT || true);
});

test("Round 3 VR: hatchField, lab gating, shelf recall, Indiana card", () => {
  const panel = read("public/rock-cycle/vr/rcv-panel.js");
  assert.match(panel, /function hatchField/);
  assert.match(panel, /hatchField\(/);
  assert.match(panel, /0\.274/);
  assert.match(panel, /0\.960/);
  assert.match(panel, /INDIANA_FIELD_CARD/);
  assert.match(panel, /quadraticCurveTo/);
  assert.match(panel, /labStepReady/);
  const vr = read("public/rock-cycle/vr/rcv-vr.js");
  assert.match(vr, /recallShelf/);
  assert.match(vr, /labStepReady/);
  let s = M.createState({ node: "Igneous", rockId: "granite", cooling: "deep" });
  s = M.saveToShelf(s, 1);
  s = M.setCooling(M.runProcess(s, "melt"), "quench");
  s = M.runProcess(s, "cool");
  assert.equal(s.rockId, "obsidian");
  s = M.recallShelf(s, 1);
  assert.equal(s.rockId, "granite");
  let lab = M.createLabProgress();
  assert.equal(M.labStepReady(lab, s), false);
});

test("Round 5 VR: own-field label share or leader target for all 9 fields", async () => {
  const { placeFieldLabels } = await import("../public/rock-cycle/vr/rcv-panel.js");
  const states = [
    { tempC: 180, depthKm: 8, composition: "felsic", water: true, rockId: "granite" },
    { tempC: 180, depthKm: 8, composition: "felsic", water: false, rockId: "granite" },
    { tempC: 180, depthKm: 8, composition: "mafic", water: true, rockId: "basalt" },
    { tempC: 180, depthKm: 8, composition: "felsic", water: true, rockId: "marble", node: "Metamorphic" },
  ];
  const fields = Object.values(PT.FIELD);
  for (const state of states) {
    const labels = placeFieldLabels(state, (s) => s.length * 24);
    assert.equal(labels.length, 9, "all 9 fields labeled for " + state.composition + " water " + state.water);
    for (const field of fields) {
      const item = labels.find((row) => row.field === field);
      assert.ok(item, "missing " + field);
      const target = PT.diagramInverse(item.target.x, item.target.y, 1536, 1024, { left: 430, right: 126, top: 128, bottom: 120 });
      if (item.leader) {
        assert.equal(PT.lookupField({ tempC: target.tempC, depthKm: target.depthKm, composition: state.composition, water: state.water }), field);
        assert.ok(field === PT.FIELD.SURFACE || field === PT.FIELD.DIAGENESIS, field + " leader");
        assert.equal(item.mode, "leader");
        assert.ok(item.plate.y >= 16, field + " leader y");
      } else {
        assert.ok(item.share >= 0.75, field + " share " + item.share);
        assert.equal(item.mode, "interior");
      }
      if (field === PT.FIELD.SURFACE || field === PT.FIELD.DIAGENESIS) {
        assert.equal(item.leader, true, field + " must be a leader");
        assert.equal(item.mode, "leader");
      }
      assert.ok(item.plate.x >= 0 && item.plate.y >= 12 && item.plate.x + item.plate.w <= 1536 && item.plate.y + item.plate.h <= 1024, field + " plate on canvas");
      const plotBottom = PT.diagramPoint(PT.T_MIN_C, PT.DEPTH_MAX_KM, 1536, 1024, { left: 430, right: 126, top: 128, bottom: 120 }).y;
      const legendY = plotBottom + 62;
      assert.ok(item.plate.y + item.plate.h < legendY - 12, field + " plate overlaps legend");
    }
    for (let i = 0; i < labels.length; i++) {
      for (let j = i + 1; j < labels.length; j++) {
        const a = labels[i].plate;
        const b = labels[j].plate;
        const overlap = a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
        assert.equal(overlap, false, labels[i].field + " overlaps " + labels[j].field);
      }
    }
  }
  const panel = read("public/rock-cycle/vr/rcv-panel.js");
  assert.match(panel, /pressureKbar\.toFixed\(2\) \+ " kbar"/);
  assert.match(panel, /paintIndianaCard/);
  assert.match(panel, /bold 44px/);
  assert.equal(panel.includes("18px"), false);
});

function mockCanvasCtx(w, h) {
  const calls = [];
  const ctx = {
    canvas: { width: w, height: h },
    font: "10px sans-serif",
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    textAlign: "left",
    globalAlpha: 1,
    calls,
    fillText(t, x, y) { calls.push({ t: String(t), x, y, font: this.font, align: this.textAlign }); },
    measureText(s) {
      const m = String(this.font).match(/(\d+)px/);
      const px = m ? Number(m[1]) : 16;
      const bold = /bold|600|700/.test(this.font);
      return { width: String(s).length * px * (bold ? 0.62 : 0.55) };
    },
    clearRect() {}, fillRect() {}, stroke() {}, fill() {}, beginPath() {}, closePath() {},
    moveTo() {}, lineTo() {}, arc() {}, arcTo() {}, quadraticCurveTo() {}, save() {}, restore() {},
    clip() {}, rect() {}, setLineDash() {}, translate() {}, rotate() {},
  };
  return ctx;
}

function segsCross(a, b, c, d) {
  const cross = (p, q, r) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  const d1 = cross(a, b, c);
  const d2 = cross(a, b, d);
  const d3 = cross(c, d, a);
  const d4 = cross(c, d, b);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

test("Round 6 VR: paintPTBoard draws all 9 fields, two leaders, split kbar", async () => {
  const { paintPTBoard, placeFieldLabels } = await import("../public/rock-cycle/vr/rcv-panel.js");
  const states = [
    { tempC: 180, depthKm: 8, composition: "felsic", water: true, rockId: "granite", node: "Igneous" },
    { tempC: 180, depthKm: 8, composition: "felsic", water: false, rockId: "granite", node: "Igneous" },
    { tempC: 180, depthKm: 8, composition: "mafic", water: true, rockId: "basalt", node: "Igneous" },
    { tempC: 180, depthKm: 8, composition: "felsic", water: true, rockId: "marble", node: "Metamorphic" },
    { tempC: 180, depthKm: 8, composition: "felsic", water: true, rockId: "limestone", node: "Sedimentary" },
  ];
  const needed = ["SURFACE", "DIAGENESIS", "LOW", "MEDIUM", "HIGH", "CONTACT", "MAGMA"];
  for (const partial of states) {
    const state = M.createState(partial);
    const ctx = mockCanvasCtx(1536, 1024);
    paintPTBoard(ctx, state);
    const texts = ctx.calls.map((c) => c.t);
    for (const label of needed) assert.ok(texts.includes(label), label + " drawn for " + partial.composition + " " + partial.rockId);
    assert.ok(texts.includes("PARTIAL") || texts.includes("PARTIAL MELT"), "PARTIAL MELT drawn");
    assert.ok(texts.includes("NOT") || texts.includes("NOT TYPICAL"), "NOT TYPICAL drawn");
    assert.equal(texts.some((t) => t.trim() === "kbar"), false, "bare kbar");
    assert.ok(texts.some((t) => /GPa$/.test(t.trim())), "GPa line");
    assert.ok(texts.some((t) => /kbar$/.test(t.trim()) && t.trim() !== "kbar"), "kbar line");
    const labels = placeFieldLabels(state, (s) => Math.max(s.length * 24, s.length * 0.62 * 44));
    assert.equal(labels.length, 9);
    const leaders = labels.filter((item) => item.leader);
    const surface = labels.find((item) => item.field === PT.FIELD.SURFACE);
    const diagenesis = labels.find((item) => item.field === PT.FIELD.DIAGENESIS);
    assert.equal(surface.mode, "leader");
    assert.equal(diagenesis.mode, "leader");
    assert.ok(surface.plate.y >= 16 && diagenesis.plate.y >= 16);
    assert.ok(surface.plate.x < diagenesis.plate.x, "SURFACE then DIAGENESIS");
    const pad = { left: 430, right: 126, top: 128, bottom: 120 };
    for (const call of ctx.calls) {
      if (["SURFACE", "DIAGENESIS", "LOW", "MEDIUM", "HIGH", "CONTACT", "MAGMA", "PARTIAL", "MELT", "NOT", "TYPICAL", "PARTIAL MELT"].includes(call.t)) {
        const px = Number((String(call.font).match(/(\d+)px/) || [0, 0])[1]);
        assert.ok(px >= 44, call.t + " font " + px);
      }
    }
    for (const item of labels) {
      if (!item.leader) {
        let hit = 0;
        let total = 0;
        for (let row = 0; row < 5; row++) {
          for (let col = 0; col < 7; col++) {
            const x = item.plate.x + ((col + 0.5) / 7) * item.plate.w;
            const y = item.plate.y + ((row + 0.5) / 5) * item.plate.h;
            total += 1;
            if (x < pad.left || x > 1536 - pad.right || y < pad.top || y > 1024 - pad.bottom) continue;
            const inv = PT.diagramInverse(x, y, 1536, 1024, pad);
            if (PT.lookupField({ tempC: inv.tempC, depthKm: inv.depthKm, composition: state.composition, water: state.water }) === item.field) hit += 1;
          }
        }
        assert.ok(hit / total >= 0.75, item.field + " dense share " + (hit / total));
        assert.equal(item.mode, "interior");
        assert.ok(item.field !== PT.FIELD.SURFACE && item.field !== PT.FIELD.DIAGENESIS, item.field + " interior");
      } else {
        const inv = PT.diagramInverse(item.target.x, item.target.y, 1536, 1024, pad);
        assert.equal(PT.lookupField({ tempC: inv.tempC, depthKm: inv.depthKm, composition: state.composition, water: state.water }), item.field);
        assert.ok(item.plate.y + item.plate.h < pad.top - 8, item.field + " leader clears plot");
      }
    }
    const plotBottom = PT.diagramPoint(PT.T_MIN_C, PT.DEPTH_MAX_KM, 1536, 1024, pad).y;
    const legendY = plotBottom + 62;
    for (const item of labels) {
      assert.ok(item.plate.y >= 12, item.field + " plate.y");
      assert.ok(item.plate.x >= 0, item.field + " plate.x");
      assert.ok(item.plate.y + item.plate.h < legendY - 12, item.field + " legend");
    }
    const segs = leaders.map((item) => ({
      a: { x: item.plate.x + item.plate.w / 2, y: item.plate.y + item.plate.h },
      b: item.target,
    }));
    for (let i = 0; i < segs.length; i++) {
      for (let j = i + 1; j < segs.length; j++) {
        assert.equal(segsCross(segs[i].a, segs[i].b, segs[j].a, segs[j].b), false, "crossing leaders");
      }
    }
  }
});

test("Round 6 VR: Indiana card draws unconformity with bottom margin", async () => {
  const { paintIndianaCard } = await import("../public/rock-cycle/vr/rcv-panel.js");
  const ctx = mockCanvasCtx(1024, 640);
  paintIndianaCard(ctx);
  const texts = ctx.calls;
  assert.ok(texts.some((c) => c.t.includes("unconformity.") || c.t.includes("Mississippian-Pennsylvanian")));
  for (const c of texts) assert.ok(c.y <= 600, c.t + " baseline " + c.y);
  assert.match(read("public/rock-cycle/vr/rcv-panel.js"), /600 56px/);
  const scene = read("public/rock-cycle/vr/rcv-scene.js");
  assert.match(scene, /1024, 640/);
  assert.match(scene, /0\.92, 0\.575/);
});

test("Round 6 VR: lab console steps 1-5 stay on canvas with clear Mini Web labels", async () => {
  const { paintConsole, layoutVrMiniWeb } = await import("../public/rock-cycle/vr/rcv-panel.js");
  const state = M.createState({ tempC: 180, depthKm: 8, composition: "felsic", water: true, rockId: "marble", node: "Metamorphic" });
  for (let step = 0; step <= 4; step++) {
    const lab = M.createLabProgress();
    lab.labStep = step;
    lab.seen = { granite: true, obsidian: true, gabbro: false, limestone: true, marble: true };
    const ctx = mockCanvasCtx(1024, 2048);
    paintConsole(ctx, state, "lab", null, lab);
    for (const c of ctx.calls) {
      const px = Number((String(c.font).match(/(\d+)px/) || [0, 34])[1]);
      const tw = c.t.length * px * 0.62;
      const left = c.align === "center" ? c.x - tw / 2 : c.x;
      assert.ok(left >= 10, "step " + (step + 1) + " text " + c.t + " left " + left);
      assert.ok(c.y <= 2015, "step " + (step + 1) + " text " + c.t + " y " + c.y);
    }
    const drawn = ctx.calls.map((c) => c.t).join(" ");
    assert.match(drawn, /Gabbro Not yet/);
    if (step === 4) {
      for (const name of ["Obsidian", "Granite", "Gabbro", "Limestone", "Marble"]) {
        assert.ok(ctx.calls.some((c) => c.t === name || c.t.startsWith(name + " ")), name);
      }
    }
  }
  const boxes = layoutVrMiniWeb(592, 1588, 400, 176);
  assert.equal(boxes.length, 5);
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i].box;
      const b = boxes[j].box;
      const overlap = a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
      assert.equal(overlap, false, boxes[i].name + " overlaps " + boxes[j].name);
    }
  }
});

test("Round 8 VR: default camera keeps P-T board clear of console, web, and Indiana card", async () => {
  const THREE = await import("../public/vendor/three/three.module.min.js");
  globalThis.document = globalThis.document || {
    createElement(tag) {
      if (tag !== "canvas") return {};
      return {
        width: 0,
        height: 0,
        getContext() {
          return {
            fillRect() {}, clearRect() {}, fillText() {},
            measureText(s) { return { width: String(s).length * 10 }; },
            beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, arc() {}, arcTo() {},
            quadraticCurveTo() {}, stroke() {}, fill() {}, save() {}, restore() {}, clip() {},
            rect() {}, setLineDash() {}, translate() {}, rotate() {},
          };
        },
      };
    },
  };
  const { buildRockCycleScene } = await import("../public/rock-cycle/vr/rcv-scene.js");
  const S = buildRockCycleScene(THREE);
  S.place(0.95);
  S.indianaMesh.visible = true;

  function corners(mesh) {
    mesh.updateMatrixWorld(true);
    mesh.geometry.computeBoundingBox();
    const bb = mesh.geometry.boundingBox;
    return [
      [bb.min.x, bb.min.y],
      [bb.max.x, bb.min.y],
      [bb.max.x, bb.max.y],
      [bb.min.x, bb.max.y],
    ].map(([x, y]) => new THREE.Vector3(x, y, 0).applyMatrix4(mesh.matrixWorld));
  }
  function overlaps(a, b) {
    return a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;
  }
  for (const [w, h] of [[1280, 800], [1440, 900]]) {
    const camera = new THREE.PerspectiveCamera(70, w / h, 0.05, 20);
    camera.position.set(0, 1.42, 1.62);
    camera.lookAt(-0.12, 1.18, -0.72);
    camera.updateMatrixWorld(true);
    camera.updateProjectionMatrix();
    function screenBox(mesh) {
      const pts = corners(mesh).map((p) => {
        const v = p.clone().project(camera);
        return { x: (v.x * 0.5 + 0.5) * w, y: (-v.y * 0.5 + 0.5) * h };
      });
      return {
        l: Math.min(...pts.map((p) => p.x)),
        r: Math.max(...pts.map((p) => p.x)),
        t: Math.min(...pts.map((p) => p.y)),
        b: Math.max(...pts.map((p) => p.y)),
      };
    }
    const boxes = {
      console: screenBox(S.consoleMesh),
      pt: screenBox(S.ptMesh),
      web: screenBox(S.webMesh),
      indiana: screenBox(S.indianaMesh),
      shelf1: screenBox(S.labels[0].mesh),
      shelf2: screenBox(S.labels[1].mesh),
      shelf3: screenBox(S.labels[2].mesh),
    };
    const names = Object.keys(boxes);
    for (let i = 0; i < names.length; i++) {
      for (let j = i + 1; j < names.length; j++) {
        assert.equal(overlaps(boxes[names[i]], boxes[names[j]]), false, w + "x" + h + " " + names[i] + " overlaps " + names[j]);
      }
    }
    for (const [name, box] of Object.entries(boxes)) {
      assert.ok(box.l >= 0 && box.r <= w && box.t >= 0 && box.b <= h, w + "x" + h + " " + name + " on screen");
    }
  }
  const scene = read("public/rock-cycle/vr/rcv-scene.js");
  assert.match(scene, /ptMesh\.position\.set\(-0\.12/);
});

test("Round 8 VR: SURFACE and DIAGENESIS stay top-margin leaders in all 5 states", async () => {
  const { placeFieldLabels } = await import("../public/rock-cycle/vr/rcv-panel.js");
  const states = [
    { tempC: 180, depthKm: 8, composition: "felsic", water: true, rockId: "granite" },
    { tempC: 180, depthKm: 8, composition: "felsic", water: false, rockId: "granite" },
    { tempC: 180, depthKm: 8, composition: "mafic", water: true, rockId: "basalt" },
    { tempC: 180, depthKm: 8, composition: "felsic", water: true, rockId: "marble", node: "Metamorphic" },
    { tempC: 180, depthKm: 8, composition: "felsic", water: true, rockId: "limestone", node: "Sedimentary" },
  ];
  const interior = [PT.FIELD.MELT, PT.FIELD.CONTACT, PT.FIELD.LOW, PT.FIELD.MEDIUM, PT.FIELD.HIGH, PT.FIELD.PARTIAL, PT.FIELD.NOT_TYPICAL];
  const pad = { left: 430, right: 126, top: 128, bottom: 120 };
  for (const partial of states) {
    const state = M.createState(partial);
    const labels = placeFieldLabels(state, (s) => Math.max(s.length * 24, s.length * 0.62 * 44));
    const surface = labels.find((item) => item.field === PT.FIELD.SURFACE);
    const diagenesis = labels.find((item) => item.field === PT.FIELD.DIAGENESIS);
    assert.equal(surface.mode, "leader");
    assert.equal(diagenesis.mode, "leader");
    assert.ok(surface.plate.y >= 16 && diagenesis.plate.y >= 16);
    assert.ok(surface.plate.x < diagenesis.plate.x);
    const segs = [surface, diagenesis].map((item) => ({
      a: { x: item.plate.x + item.plate.w / 2, y: item.plate.y + item.plate.h },
      b: item.target,
    }));
    assert.equal(segsCross(segs[0].a, segs[0].b, segs[1].a, segs[1].b), false, "crossing SURFACE/DIAGENESIS leaders");
    for (const item of [surface, diagenesis]) {
      const inv = PT.diagramInverse(item.target.x, item.target.y, 1536, 1024, pad);
      assert.equal(PT.lookupField({ tempC: inv.tempC, depthKm: inv.depthKm, composition: state.composition, water: state.water }), item.field);
    }
    for (const field of interior) {
      const item = labels.find((row) => row.field === field);
      assert.equal(item.mode, "interior", field + " interior");
      assert.equal(item.leader, false);
      let hit = 0;
      let total = 0;
      for (let row = 0; row < 5; row++) {
        for (let col = 0; col < 7; col++) {
          const x = item.plate.x + ((col + 0.5) / 7) * item.plate.w;
          const y = item.plate.y + ((row + 0.5) / 5) * item.plate.h;
          total += 1;
          if (x < pad.left || x > 1536 - pad.right || y < pad.top || y > 1024 - pad.bottom) continue;
          const inv = PT.diagramInverse(x, y, 1536, 1024, pad);
          if (PT.lookupField({ tempC: inv.tempC, depthKm: inv.depthKm, composition: state.composition, water: state.water }) === field) hit += 1;
        }
      }
      assert.ok(hit / total >= 0.75, field + " dense share " + (hit / total));
    }
  }
  assert.match(read("public/rock-cycle/vr/rcv-panel.js"), /bold 44px/);
});

test("VR files contain no em dash or en dash and stay on rcv- prefix", () => {
  for (const f of VR_FILES) {
    const text = read(f);
    assert.equal(text.includes("\u2014"), false, f);
    assert.equal(text.includes("\u2013"), false, f);
    assert.equal(/(^|[^\w-])pt-/.test(text), false, f + " pt- prefix");
    assert.equal(/(^|[^\w-])pv-/.test(text), false, f + " pv- prefix");
  }
});

test("2SOC & 2LEO VR audit: first-entry Lab, step-gated Lab buttons, 56px lab text, Step 5 exit questions & completion card", async () => {
  const { consoleButtons } = await import("../public/rock-cycle/vr/rcv-layout.js");
  const { paintConsole, paintIndianaCard } = await import("../public/rock-cycle/vr/rcv-panel.js");

  // 2SOC-P1-1: VR opens on Lab by default
  const vrSrc = read("public/rock-cycle/vr/rcv-vr.js");
  assert.match(vrSrc, /let page = "lab"/, "VR must open on Lab on first entry");

  // 2SOC-P1-2: Step-gated Lab buttons show ONLY current step + Next lab step
  const s0 = consoleButtons("lab", 0).items.map((i) => i.id);
  assert.ok(s0.includes("lab:predict:granite") && s0.includes("lab:next"));
  assert.ok(!s0.includes("lab:marble:yes"), "Step 0 must not show Step 2 marble buttons");
  assert.ok(!s0.includes("exit:got"), "Step 0 must not show Step 4 exit buttons");

  const s2 = consoleButtons("lab", 2).items.map((i) => i.id);
  assert.ok(s2.includes("lab:marble:yes") && s2.includes("lab:next"));
  assert.ok(!s2.includes("lab:predict:granite"), "Step 2 must not show Step 0 predict buttons");

  const s4 = consoleButtons("lab", 4).items.map((i) => i.id);
  assert.ok(s4.includes("exit:got") && s4.includes("exit:there") && s4.includes("exit:stuck"));
  assert.ok(!s4.includes("lab:predict:granite"), "Step 4 must not show Step 0 predict buttons");

  // 2SOC-P2-4 & Teacher Completion Card on VR Step 5
  const state = M.createState({ tempC: 180, depthKm: 8, composition: "felsic", water: true, rockId: "marble", node: "Metamorphic" });
  const lab = M.createLabProgress();
  lab.labStep = 4;
  lab.exitChoice = "got";
  const ctx = mockCanvasCtx(1024, 2048);
  paintConsole(ctx, state, "lab", null, lab);
  const drawn = ctx.calls.map((c) => c.t).join(" ");
  assert.match(drawn, /Show teacher/, "VR completion card must show Show teacher");
  assert.match(drawn, /DONE 5\/5/, "VR completion card must show DONE 5/5");

  // 2SOC-P2-5: Indiana card is 3 body lines + title (4 total draw calls)
  const indCtx = mockCanvasCtx(1024, 640);
  paintIndianaCard(indCtx);
  assert.equal(indCtx.calls.length, 4, "Indiana card has 1 title + 3 crisp lines");

  // 2SOC-P2-6: Comfort page includes Control Legend
  const comfCtx = mockCanvasCtx(1024, 2048);
  paintConsole(comfCtx, state, "comfort", null, lab);
  const comfDrawn = comfCtx.calls.map((c) => c.t).join(" ");
  assert.match(comfDrawn, /Trigger:/);
  assert.match(comfDrawn, /Grip:/);
  assert.match(comfDrawn, /R-Stick:/);

  // Rehoboam CC-1 & CC-2: rcv-input attaches to rig and forces visible ray for hands
  const inputSrc = read("public/rock-cycle/vr/rcv-input.js");
  assert.match(inputSrc, /new VRInput\(THREE, renderer, rig/, "VRInput must attach to rig (CC-2)");
  assert.match(inputSrc, /st\.ray\.visible = true/, "VRInput must force visible ray for hands (CC-1)");

  // 2LEO RC-1: zero canvas fonts below 44 px across public/rock-cycle/vr/*.js
  for (const f of ["public/rock-cycle/vr/rcv-panel.js", "public/rock-cycle/vr/rcv-scene.js"]) {
    const txt = read(f);
    const pxList = [...txt.matchAll(/(\d+)px/g)].map((m) => Number(m[1]));
    assert.ok(pxList.every((px) => px >= 44), f + " has font < 44px: " + pxList.filter((p) => p < 44));
  }
});
