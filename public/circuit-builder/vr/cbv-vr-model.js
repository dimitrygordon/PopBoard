// Pure testable Modified Nodal Analysis (MNA) solver and layout model for Module #18: Circuit Builder VR.
// Includes battery r_int = 0.1 ohm, 5.0 A resettable fuse, strictly ohmic 50 ohm lamp,
// exact Tesla drift-velocity wording polish, and verified classroom presets.
// Zero DOM or Three.js dependencies. Zero em dashes.

export const CBV_CONSTANTS = Object.freeze({
  BATTERY_R_INT: 0.1,
  FUSE_TRIP_AMPS: 5.0,
  SWITCH_R_OPEN: 1e9,
  SWITCH_R_CLOSED: 0.01,
  WIRE_R: 0.01,
  LAMP_R_OHMIC: 50,
  LAMP_P_RATED: 1.5,
  LAMP_P_OVERPOWER: 2.0,
  VOLTMETER_R: 1e7,
  MAX_CHEVRONS: 256,
});

export const CBV_BUDGET = Object.freeze({
  maxDrawCalls: 80,
  maxTriangles: 50000,
  minFontPx: 56,
  minButtonPx: 112,
  snapTurnDeg: 30,
});

export const CBV_VIEWPOINTS = Object.freeze([
  { id: "workbench", label: "Workbench Angle", position: [0, 0, 0], yawDeg: 0 },
  { id: "topdown", label: "Top-Down Schematic", position: [0, 0.55, -0.78], yawDeg: 0 },
]);

export const CBV_DISCLAIMERS = Object.freeze({
  driftVelocity:
    "VISUAL CURRENT SCALED: Animated chevron speed increases with branch current I (compressed logarithmically for clarity). Real copper electron drift velocity is ~0.1 mm/s while the electric field signal propagates near the speed of light c.",
  lampOhmicNote:
    "Lamp is modeled as constant 50 ohm for Ohm's Law clarity; real tungsten filaments increase resistance ~10x when hot.",
  fuseBanner: "SHORT CIRCUIT: FUSE TRIPPED (over 5.0 A)",
});

export const CBV_PANEL = Object.freeze({
  width: 1024,
  height: 1146,
  boardHeight: 1024,
  pad: 32,
  gap: 12,
  cols: 2,
  minText: 72,
  titlePx: 72,
  worldWidth: 0.80,
  standardPanelPx: 1024,
  standardPanelM: 0.80,
  previewFov: 62,
  previewCameraZ: 1.20,
  labelPad: 20,
  labelGap: 24,
  eyeY: 1.48,
  radius: 1.20,
  azimuthDeg: 34,
  y: 1.48 - 0.15,
});

const INTER_BOLD_UNITS = 2048;
const INTER_BOLD_ADV = Object.freeze({
  " ": 485, "!": 620, "%": 2080, "'": 694, "(": 772, ")": 772, "+": 1390, ",": 684, "-": 958,
  ".": 684, "/": 795, "0": 1381, "1": 883, "2": 1290, "3": 1322, "4": 1385, "5": 1274,
  "6": 1330, "7": 1191, "8": 1333, "9": 1330, ":": 684, "=": 1390, "?": 1146, ">": 1390,
  A: 1529, B: 1355, C: 1515, D: 1479, E: 1244, F: 1202, G: 1537, H: 1530, I: 575,
  J: 1197, K: 1473, L: 1158, M: 1908, N: 1561, O: 1578, P: 1327, Q: 1591, R: 1345,
  S: 1341, T: 1367, U: 1499, V: 1529, W: 2125, X: 1512, Y: 1497, Z: 1360,
  a: 1189, b: 1291, c: 1205, d: 1291, e: 1220, f: 815, g: 1294, h: 1275, i: 555,
  j: 555, k: 1188, l: 555, m: 1869, n: 1275, o: 1256, p: 1291, q: 1291, r: 834,
  s: 1147, t: 750, u: 1275, v: 1228, w: 1741, x: 1188, y: 1233, z: 1173,
  "|": 761, _: 975
});

export function measureLabelWidth(text, px = CBV_PANEL.minText) {
  let units = 0;
  for (const ch of String(text || "")) {
    units += INTER_BOLD_ADV[ch] ?? Math.round(INTER_BOLD_UNITS * 0.72);
  }
  return (units * px) / INTER_BOLD_UNITS;
}

export function wrapLabelWords(text, maxW, px = CBV_PANEL.minText) {
  const words = String(text || "").trim().split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = "";
  for (const word of words) {
    if (measureLabelWidth(word, px) > maxW) {
      return { ok: false, lines: cur ? [...lines, cur, word] : [...lines, word] };
    }
    const next = cur ? cur + " " + word : word;
    if (!cur || measureLabelWidth(next, px) <= maxW) cur = next;
    else {
      lines.push(cur);
      cur = word;
    }
  }
  if (cur) lines.push(cur);
  const joined = lines.join(" ");
  const original = words.join(" ");
  return {
    ok: lines.length > 0 && joined === original && lines.every((line) => measureLabelWidth(line, px) <= maxW),
    lines
  };
}

export function circuitButtonLayout(buttons) {
  const inner = CBV_PANEL.width - 2 * CBV_PANEL.pad;
  const colW = Math.floor((inner - CBV_PANEL.gap * (CBV_PANEL.cols - 1)) / CBV_PANEL.cols);
  const titleH = Math.ceil(CBV_PANEL.titlePx * 1.25);
  let y = CBV_PANEL.pad + titleH + CBV_PANEL.gap;
  let col = 0;
  const placed = [];
  for (const btn of buttons) {
    const span = btn.colSpan === 2 ? 2 : 1;
    if (col + span > CBV_PANEL.cols) {
      col = 0;
      y += 112 + CBV_PANEL.gap;
    }
    const width = span === 2 ? inner : colW;
    placed.push({
      ...btn,
      x: CBV_PANEL.pad + col * (colW + CBV_PANEL.gap),
      y,
      width,
      height: 112
    });
    col += span;
    if (col >= CBV_PANEL.cols) {
      col = 0;
      y += 112 + CBV_PANEL.gap;
    }
  }
  return placed;
}

export function circuitPanelHeight(buttons) {
  const layout = circuitButtonLayout(buttons);
  const last = layout[layout.length - 1];
  return last.y + last.height + CBV_PANEL.pad;
}

export function unfitCircuitLabels(buttons, px = CBV_PANEL.minText) {
  const layout = circuitButtonLayout(buttons);
  const maxW = layout[0].width - 2 * CBV_PANEL.labelPad;
  return layout.filter((btn) => {
    const wrapped = wrapLabelWords(btn.label, maxW, px);
    return !wrapped.ok || wrapped.lines.join(" ") !== String(btn.label).trim().replace(/\s+/g, " ");
  });
}

export function telemetryRowFit(label, value, rowW, px = CBV_PANEL.minText) {
  const size = Math.max(CBV_PANEL.minText, px);
  const valueMax = rowW * 0.54;
  const labelMax = rowW - valueMax - CBV_PANEL.labelGap;
  const labelWrap = wrapLabelWords(label, labelMax, size);
  const valueWrap = wrapLabelWords(String(value), valueMax, size);
  return {
    px: size,
    labelPx: size,
    valuePx: size,
    labelWrap,
    valueWrap,
    fits: labelWrap.ok && valueWrap.ok
  };
}

export function standardHitPx(buttonCanvasPx, worldWidthM = CBV_PANEL.worldWidth, canvasWidthPx = CBV_PANEL.width) {
  return buttonCanvasPx * worldWidthM / canvasWidthPx * (CBV_PANEL.standardPanelPx / CBV_PANEL.standardPanelM);
}

export function panelPose(azimuthDeg, radius = CBV_PANEL.radius) {
  const az = azimuthDeg * Math.PI / 180;
  return {
    x: Math.sin(az) * radius,
    y: CBV_PANEL.y,
    z: -Math.cos(az) * radius
  };
}

export function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

/** Smoothly monotonic visual chevron speed in m/s (zero when |I| < 1e-6 A). */
export function visualChevronSpeed(currentAmps) {
  const absI = Math.abs(currentAmps);
  if (absI < 1e-6) return 0;
  return clamp(0.06 + 0.14 * Math.log10(1 + 50 * absI), 0.06, 0.45);
}

/** Lamp normalized glow in [0, 1] with overpower flag when P > 2.0 W. */
export function lampGlowFromPower(powerWatts) {
  if (powerWatts <= 1e-7) return { intensity: 0, overpower: false };
  return {
    intensity: clamp(powerWatts / CBV_CONSTANTS.LAMP_P_RATED, 0, 1),
    overpower: powerWatts > CBV_CONSTANTS.LAMP_P_OVERPOWER,
  };
}

/** Dense linear solver Ax = b via Gaussian elimination with partial pivoting. */
export function solveLinearSystem(A, b) {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxAbs = Math.abs(M[col][col]);
    for (let r = col + 1; r < n; r++) {
      const v = Math.abs(M[r][col]);
      if (v > maxAbs) {
        maxAbs = v;
        pivotRow = r;
      }
    }
    if (maxAbs < 1e-15) {
      throw new Error("Singular MNA matrix at column " + col);
    }
    if (pivotRow !== col) {
      const tmp = M[col];
      M[col] = M[pivotRow];
      M[pivotRow] = tmp;
    }
    const pivot = M[col][col];
    for (let r = col + 1; r < n; r++) {
      const factor = M[r][col] / pivot;
      if (factor === 0) continue;
      for (let c = col; c <= n; c++) {
        M[r][c] -= factor * M[col][c];
      }
    }
  }

  const x = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let sum = M[r][n];
    for (let c = r + 1; c < n; c++) {
      sum -= M[r][c] * x[c];
    }
    x[r] = sum / M[r][r];
  }
  return x;
}

/**
 * Solve a DC resistive + voltage-source network via Modified Nodal Analysis (MNA).
 * Components:
 *  - { id, type: "battery", nPlus, nMinus, voltage, rInt = 0.1, fuseTripped = false, pA, pB }
 *  - { id, type: "resistor", nPlus, nMinus, resistance, pA, pB }
 *  - { id, type: "lamp", nPlus, nMinus, resistance = 50, pA, pB }
 *  - { id, type: "switch", nPlus, nMinus, closed = true, pA, pB }
 *  - { id, type: "wire", nPlus, nMinus, resistance = 0.01, pA, pB }
 * Node 0 is reference ground (v_0 = 0 V).
 */
export function solveCircuitMNA(components, options = {}) {
  const enforceFuse = options.enforceFuse !== false;
  const fuseLimit = options.fuseLimit ?? CBV_CONSTANTS.FUSE_TRIP_AMPS;

  // Determine active node set and normalize internal battery nodes.
  const nodeSet = new Set([0]);
  const batteries = [];
  const passiveBranches = [];

  let nextAuxNode = 1000;
  for (const c of components) {
    nodeSet.add(c.nPlus);
    nodeSet.add(c.nMinus);
  }

  // First pass: build MNA with batteries modeled as ideal V_emf in series with r_int (or open if fuse tripped).
  function runPass(trippedIds) {
    const allNodes = new Set([0]);
    const vSources = [];
    const resistors = [];
    let auxCounter = 1000;

    for (const c of components) {
      allNodes.add(c.nPlus);
      allNodes.add(c.nMinus);

      if (c.type === "battery") {
        const rInt = c.rInt ?? CBV_CONSTANTS.BATTERY_R_INT;
        const tripped = trippedIds.has(c.id) || !!c.fuseTripped;
        if (tripped) {
          // Fuse open: represent battery as open circuit (1e9 ohm) so matrix stays non-singular
          resistors.push({ id: c.id, type: "battery", nPlus: c.nPlus, nMinus: c.nMinus, R: CBV_CONSTANTS.SWITCH_R_OPEN, isBatteryInternal: false, comp: c, tripped: true });
        } else {
          const aux = auxCounter++;
          allNodes.add(aux);
          // Ideal EMF between aux (+) and nMinus (-)
          vSources.push({ id: c.id, nPlus: aux, nMinus: c.nMinus, V: c.voltage, comp: c });
          // Internal series resistance between aux and nPlus
          resistors.push({ id: c.id + "__rint", type: "rint", nPlus: aux, nMinus: c.nPlus, R: rInt, isBatteryInternal: true, comp: c, tripped: false });
        }
      } else if (c.type === "resistor") {
        resistors.push({ id: c.id, type: "resistor", nPlus: c.nPlus, nMinus: c.nMinus, R: Math.max(1e-6, c.resistance), comp: c });
      } else if (c.type === "lamp") {
        resistors.push({ id: c.id, type: "lamp", nPlus: c.nPlus, nMinus: c.nMinus, R: c.resistance ?? CBV_CONSTANTS.LAMP_R_OHMIC, comp: c });
      } else if (c.type === "switch") {
        const R = c.closed ? CBV_CONSTANTS.SWITCH_R_CLOSED : CBV_CONSTANTS.SWITCH_R_OPEN;
        resistors.push({ id: c.id, type: "switch", nPlus: c.nPlus, nMinus: c.nMinus, R, comp: c });
      } else if (c.type === "wire") {
        resistors.push({ id: c.id, type: "wire", nPlus: c.nPlus, nMinus: c.nMinus, R: c.resistance ?? CBV_CONSTANTS.WIRE_R, comp: c });
      }
    }

    const nonGroundNodes = [...allNodes].filter((n) => n !== 0).sort((a, b) => a - b);
    const nodeToIdx = new Map();
    nonGroundNodes.forEach((n, idx) => nodeToIdx.set(n, idx));

    const N = nonGroundNodes.length;
    const M = vSources.length;
    const size = N + M;

    if (size === 0) {
      return {
        nodeVoltages: { 0: 0 },
        branches: [],
        trippedBatteryIds: [...trippedIds],
        maxKCLResidual: 0,
        maxKVLResidual: 0,
        powerEmf: 0,
        powerDissipated: 0,
        powerResidual: 0,
        fuseTripped: trippedIds.size > 0,
      };
    }

    const A = Array.from({ length: size }, () => new Array(size).fill(0));
    const z = new Array(size).fill(0);

    // Stamp conductances
    for (const r of resistors) {
      const g = 1 / r.R;
      const ia = nodeToIdx.get(r.nPlus);
      const ib = nodeToIdx.get(r.nMinus);
      if (ia !== undefined) A[ia][ia] += g;
      if (ib !== undefined) A[ib][ib] += g;
      if (ia !== undefined && ib !== undefined) {
        A[ia][ib] -= g;
        A[ib][ia] -= g;
      }
    }

    // Stamp voltage sources
    for (let k = 0; k < M; k++) {
      const vs = vSources[k];
      const row = N + k;
      const ia = nodeToIdx.get(vs.nPlus);
      const ib = nodeToIdx.get(vs.nMinus);
      if (ia !== undefined) {
        A[ia][row] += 1;
        A[row][ia] += 1;
      }
      if (ib !== undefined) {
        A[ib][row] -= 1;
        A[row][ib] -= 1;
      }
      z[row] = vs.V;
    }

    // Weak gmin tie only for completely floating nodes
    for (let i = 0; i < N; i++) {
      if (Math.abs(A[i][i]) < 1e-12) {
        A[i][i] += 1e-12;
      }
    }

    const sol = solveLinearSystem(A, z);

    const vAll = new Map();
    vAll.set(0, 0);
    nonGroundNodes.forEach((n, idx) => vAll.set(n, sol[idx]));

    const nodeVoltages = { 0: 0 };
    for (const n of nonGroundNodes) {
      if (n < 1000) nodeVoltages[n] = vAll.get(n);
    }

    // Compute branch currents, voltages, powers, and check KCL/KVL/Power residuals
    const branches = [];
    const kclSum = new Map();
    for (const n of allNodes) kclSum.set(n, 0);

    let maxKVLResidual = 0;
    let powerEmf = 0;
    let powerDissipated = 0;

    // Voltage sources: sol[N + k] is current entering nPlus from source (so I_out = -sol[N + k])
    const newlyOverLimit = [];
    for (let k = 0; k < M; k++) {
      const vs = vSources[k];
      const iSrc = sol[N + k]; // enters aux (+), leaves nMinus (-)
      const iOut = -iSrc; // conventional current delivered out of + terminal
      const vPlus = vAll.get(vs.nPlus);
      const vMinus = vAll.get(vs.nMinus);
      maxKVLResidual = Math.max(maxKVLResidual, Math.abs((vPlus - vMinus) - vs.V));

      kclSum.set(vs.nPlus, kclSum.get(vs.nPlus) + iSrc);
      kclSum.set(vs.nMinus, kclSum.get(vs.nMinus) - iSrc);

      const rInt = vs.comp.rInt ?? CBV_CONSTANTS.BATTERY_R_INT;
      const vTerm = vAll.get(vs.comp.nPlus) - vAll.get(vs.comp.nMinus);
      const pEmf = vs.V * iOut;
      const pInt = iOut * iOut * rInt;
      powerEmf += pEmf;

      if (Math.abs(iOut) > fuseLimit) {
        newlyOverLimit.push({ id: vs.id, current: iOut });
      }

      branches.push({
        id: vs.id,
        type: "battery",
        nPlus: vs.comp.nPlus,
        nMinus: vs.comp.nMinus,
        voltage: vTerm,
        emf: vs.V,
        current: iOut,
        power: vTerm * iOut,
        powerEmf: pEmf,
        powerInternal: pInt,
        resistance: rInt,
        fuseTripped: false,
      });
    }

    for (const r of resistors) {
      const va = vAll.get(r.nPlus);
      const vb = vAll.get(r.nMinus);
      const vDrop = va - vb;
      const current = vDrop / r.R; // from nPlus to nMinus
      const power = vDrop * current;

      kclSum.set(r.nPlus, kclSum.get(r.nPlus) + current);
      kclSum.set(r.nMinus, kclSum.get(r.nMinus) - current);
      powerDissipated += power;

      if (!r.isBatteryInternal) {
        branches.push({
          id: r.id,
          type: r.type,
          nPlus: r.nPlus,
          nMinus: r.nMinus,
          voltage: vDrop,
          current,
          power,
          resistance: r.R,
          fuseTripped: !!r.tripped,
        });
      }
    }

    let maxKCLResidual = 0;
    for (const n of nonGroundNodes) {
      maxKCLResidual = Math.max(maxKCLResidual, Math.abs(kclSum.get(n)));
    }

    const powerResidual = Math.abs(powerEmf - powerDissipated);

    return {
      nodeVoltages,
      branches,
      newlyOverLimit,
      trippedBatteryIds: [...trippedIds],
      maxKCLResidual,
      maxKVLResidual,
      powerEmf,
      powerDissipated,
      powerResidual,
      fuseTripped: trippedIds.size > 0,
    };
  }

  const initialTripped = new Set(components.filter((c) => c.type === "battery" && c.fuseTripped).map((c) => c.id));
  const rawResult = runPass(initialTripped);

  if (enforceFuse && rawResult.newlyOverLimit.length > 0) {
    const tripped = new Set(initialTripped);
    for (const item of rawResult.newlyOverLimit) tripped.add(item.id);
    const trippedResult = runPass(tripped);
    trippedResult.rawFaultCurrents = rawResult.newlyOverLimit;
    trippedResult.rawShortResult = rawResult;
    return trippedResult;
  }

  return rawResult;
}

export const CIRCUIT_PRESETS = Object.freeze({
  series: {
    id: "series",
    label: "Series (100+220)",
    description: "9 V battery (r_int=0.1 ohm) + 100 ohm + 220 ohm in series",
    components: [
      { id: "B1", type: "battery", nPlus: 1, nMinus: 0, voltage: 9.0, rInt: 0.1, pA: [1, 1], pB: [1, 4] },
      { id: "R1", type: "resistor", nPlus: 1, nMinus: 2, resistance: 100, pA: [1, 1], pB: [6, 1] },
      { id: "R2", type: "resistor", nPlus: 2, nMinus: 0, resistance: 220, pA: [6, 1], pB: [6, 4] },
      { id: "W1", type: "wire", nPlus: 0, nMinus: 0, resistance: 0.01, pA: [6, 4], pB: [1, 4], visualOnly: true },
    ],
  },
  parallel: {
    id: "parallel",
    label: "Parallel (100||220)",
    description: "6 V battery (r_int=0.1 ohm) driving 100 ohm || 220 ohm branches",
    components: [
      { id: "B1", type: "battery", nPlus: 1, nMinus: 0, voltage: 6.0, rInt: 0.1, pA: [1, 1], pB: [1, 4] },
      { id: "R1", type: "resistor", nPlus: 1, nMinus: 0, resistance: 100, pA: [3, 1], pB: [3, 4] },
      { id: "R2", type: "resistor", nPlus: 1, nMinus: 0, resistance: 220, pA: [6, 1], pB: [6, 4] },
    ],
  },
  bridge: {
    id: "bridge",
    label: "Series-Parallel Bridge",
    description: "9 V Wheatstone bridge (100, 220, 470, 100, 47 ohm)",
    components: [
      { id: "B1", type: "battery", nPlus: 1, nMinus: 0, voltage: 9.0, rInt: 0.1, pA: [1, 1], pB: [1, 4] },
      { id: "R1", type: "resistor", nPlus: 1, nMinus: 2, resistance: 100, pA: [2, 1], pB: [4, 2] },
      { id: "R2", type: "resistor", nPlus: 1, nMinus: 3, resistance: 220, pA: [2, 1], pB: [6, 2] },
      { id: "R3", type: "resistor", nPlus: 2, nMinus: 0, resistance: 470, pA: [4, 2], pB: [4, 4] },
      { id: "R4", type: "resistor", nPlus: 3, nMinus: 0, resistance: 100, pA: [6, 2], pB: [6, 4] },
      { id: "R5", type: "resistor", nPlus: 2, nMinus: 3, resistance: 47, pA: [4, 2], pB: [6, 2] },
    ],
  },
  switchLamp: {
    id: "switchLamp",
    label: "Lamp+Sw",
    description: "6 V battery + SPST knife switch + 50 ohm ohmic lamp",
    components: [
      { id: "B1", type: "battery", nPlus: 1, nMinus: 0, voltage: 6.0, rInt: 0.1, pA: [1, 1], pB: [1, 4] },
      { id: "SW1", type: "switch", nPlus: 1, nMinus: 2, closed: true, pA: [1, 1], pB: [4, 1] },
      { id: "L1", type: "lamp", nPlus: 2, nMinus: 0, resistance: 50, pA: [4, 1], pB: [6, 4] },
    ],
  },
  shortTest: {
    id: "shortTest",
    label: "Short Test (5A Fuse)",
    description: "9 V battery (r_int=0.1 ohm) shorted by 0.01 ohm wire -> trips 5 A fuse",
    components: [
      { id: "B1", type: "battery", nPlus: 1, nMinus: 0, voltage: 9.0, rInt: 0.1, pA: [1, 1], pB: [1, 4] },
      { id: "W_SHORT", type: "wire", nPlus: 1, nMinus: 0, resistance: 0.01, pA: [4, 1], pB: [4, 4] },
    ],
  },
  clear: {
    id: "clear",
    label: "Clear",
    description: "Empty breadboard ready for placement",
    components: [],
  },
});

export function clonePresetComponents(presetId) {
  const preset = CIRCUIT_PRESETS[presetId] || CIRCUIT_PRESETS.series;
  return preset.components.filter((c) => !c.visualOnly).map((c) => ({ ...c }));
}

export function createCircuitVRState(presetId = "series") {
  const components = clonePresetComponents(presetId);
  const solution = solveCircuitMNA(components);
  return {
    presetId,
    components,
    solution,
    flowMode: "conventional", // "conventional" (+ -> -) | "electron" (- -> +)
    probeNodeA: 1,
    probeNodeB: 0,
    selectedBranchId: components[1] ? components[1].id : (components[0] ? components[0].id : null),
    showEquations: false,
    viewpointIndex: 0,
    seated: false,
    hudVisible: true,
  };
}

export function toggleSwitchInState(state, switchId = "SW1") {
  const sw = state.components.find((c) => c.type === "switch" && (!switchId || c.id === switchId));
  if (sw) {
    sw.closed = !sw.closed;
    state.solution = solveCircuitMNA(state.components);
  }
  return state;
}

export function resetFuseInState(state) {
  // If currently on shortTest, switch to safe switchLamp or clear fuse flag
  if (state.presetId === "shortTest") {
    state.presetId = "series";
    state.components = clonePresetComponents("series");
  } else {
    for (const c of state.components) {
      if (c.type === "battery") c.fuseTripped = false;
    }
  }
  state.solution = solveCircuitMNA(state.components);
  return state;
}

export function getCircuitPanelButtons(state) {
  return [
    { id: "preset-series", label: "Series", active: state.presetId === "series" },
    { id: "preset-parallel", label: "Parallel", active: state.presetId === "parallel" },
    { id: "preset-bridge", label: "Bridge", active: state.presetId === "bridge" },
    { id: "preset-lamp", label: "Lamp", active: state.presetId === "switchLamp" },
    { id: "preset-short", label: "Short 5A", active: state.presetId === "shortTest" },
    { id: "preset-clear", label: "Clear", active: state.presetId === "clear" },
    {
      id: "toggle-flow",
      label: state.flowMode === "conventional" ? "Normal" : "Electron",
      active: state.flowMode === "electron",
    },
    { id: "toggle-switch", label: "Switch", active: false },
    {
      id: "reset-fuse",
      label: state.solution.fuseTripped ? "Reset 5A" : "Fuse OK",
      active: state.solution.fuseTripped,
    },
    { id: "cycle-probe", label: "Probe V", active: false },
    { id: "toggle-eq", label: state.showEquations ? "Hide eq" : "Equations", active: state.showEquations },
    { id: "cycle-view", label: "View", active: false },
    { id: "recenter", label: state.seated ? "Seated" : "Standing", active: false },
    { id: "reset-circuit", label: "Reset", active: false },
    { id: "exit-vr", label: "Exit VR", active: false, colSpan: 2 },
  ];
}

export const CBV_BOARD_Z = -1.50;
export const CBV_SUBJECT_BOX = Object.freeze({
  minX: -0.39, maxX: 0.39, minY: 0.76, maxY: 0.96, minZ: -1.76, maxZ: -1.24
});
