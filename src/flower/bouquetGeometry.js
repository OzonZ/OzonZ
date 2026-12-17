import {
  BUTTERFLY_SPAN,
  COLORS,
  DEW_PER_PETAL,
  DOME_CENTER,
  GOLDEN,
  INTRO_FLIGHT,
  INTRO_SECONDS,
  INTRO_TURNS,
  LEAF_COUNT,
  LILY_CURVE_STEPS,
  LILY_LENGTH,
  LILY_RINGS,
  LOOP_SECONDS,
  MAT,
  PETAL_WIDTH,
  ROSE_CREAM_RATIO,
  ROSE_SIZE,
  SEED,
  SEPAL_WIDTH,
  TAU,
} from './constants';
import {
  SeededRNG,
  add3,
  applyFrame,
  bezier,
  clamp,
  computeGridNormals,
  cross3,
  direction,
  dot3,
  flowerFrame,
  gradient1D,
  interp1D,
  lerp,
  mix3,
  norm3,
  pathLength,
  resample,
  scale3,
  smoothstep,
} from './math';

// ─── Static Mesh Builder ─────────────────────────────────────────────────────

class MeshBuilder {
  constructor() {
    this.pos = [];
    this.nrm = [];
    this.col = [];
    this.meta = []; // [materialId, arriveOrDissolve, groupFlag, extra]
    this.idx = [];
    this.vertCount = 0;
  }

  addGrid(grid, nrms, cols, rows, colsN, materialId, arriveFn, wrapCols = false, groupFlag = 0) {
    const base = this.vertCount;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < colsN; c++) {
        const i = r * colsN + c;
        const p = grid[i];
        const n = nrms[i];
        const cl = cols[i];
        const arrive = arriveFn(p, r, c);
        this.pos.push(p[0], p[1], p[2]);
        this.nrm.push(n[0], n[1], n[2]);
        this.col.push(cl[0], cl[1], cl[2]);
        this.meta.push(materialId, arrive, groupFlag, 0);
      }
    }
    const cEnd = wrapCols ? colsN : colsN - 1;
    for (let r = 0; r < rows - 1; r++) {
      for (let c = 0; c < cEnd; c++) {
        const cNext = (c + 1) % colsN;
        const a = base + r * colsN + c;
        const b = base + r * colsN + cNext;
        const d = base + (r + 1) * colsN + c;
        const e = base + (r + 1) * colsN + cNext;
        this.idx.push(a, d, b, b, d, e);
      }
    }
    this.vertCount += rows * colsN;
  }

  addSphere(center, scaleVec, color, materialId, arriveFn, latSteps = 14, lonSteps = 22, groupFlag = 0, lobeAmp = 0) {
    const grid = [];
    const nrms = [];
    const cols = [];
    for (let r = 0; r <= latSteps; r++) {
      const phi = (r / latSteps) * Math.PI;
      const sp = Math.sin(phi);
      const cp = Math.cos(phi);
      for (let c = 0; c < lonSteps; c++) {
        const theta = (c / lonSteps) * TAU;
        const nx = sp * Math.cos(theta);
        const ny = cp;
        const nz = sp * Math.sin(theta);
        const lobe = lobeAmp !== 0 ? 1.0 + lobeAmp * Math.cos(3 * Math.atan2(nz, nx)) : 1.0;
        const p = [
          center[0] + nx * scaleVec[0] * lobe,
          center[1] + ny * scaleVec[1] * lobe,
          center[2] + nz * scaleVec[2] * lobe,
        ];
        grid.push(p);
        nrms.push(norm3([nx / scaleVec[0], ny / scaleVec[1], nz / scaleVec[2]]));
        cols.push(color);
      }
    }
    this.addGrid(grid, nrms, cols, latSteps + 1, lonSteps, materialId, arriveFn, true, groupFlag);
  }

  build() {
    return {
      positions: new Float32Array(this.pos),
      normals: new Float32Array(this.nrm),
      colors: new Float32Array(this.col),
      meta: new Float32Array(this.meta),
      indices: new Uint32Array(this.idx),
    };
  }
}

function buildTubeGrid(path, radiusProfile, nSegs, mSides) {
  const center = resample(path, nSegs);
  const tangents = gradient1D(center).map(norm3);
  const profile = Array.isArray(radiusProfile) ? radiusProfile : [radiusProfile];
  const profXs = profile.map((_, i) => (profile.length === 1 ? 0 : i / (profile.length - 1)));
  const grid = new Array(nSegs * mSides);
  const nrms = new Array(nSegs * mSides);
  const ref = [0.31, 0.22, 0.92];
  for (let i = 0; i < nSegs; i++) {
    const t = nSegs === 1 ? 0 : i / (nSegs - 1);
    const r = profile.length === 1 ? profile[0] : interp1D(t, profXs, profile);
    const tan = tangents[i];
    const side = norm3(cross3(tan, ref));
    const up = cross3(side, tan);
    for (let j = 0; j < mSides; j++) {
      const a = (j / mSides) * TAU;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const n = [
        side[0] * ca + up[0] * sa,
        side[1] * ca + up[1] * sa,
        side[2] * ca + up[2] * sa,
      ];
      const idx = i * mSides + j;
      nrms[idx] = n;
      grid[idx] = [
        center[i][0] + n[0] * r,
        center[i][1] + n[1] * r,
        center[i][2] + n[2] * r,
      ];
    }
  }
  return { grid, nrms, rows: nSegs, cols: mSides };
}

// ─── Intro Arrival Timing (matches Scene._intro_plan + Intro.__init__) ───────

function computeArrive(y, materialId) {
  const climb = clamp((y + 5.2) / 7.0, 0, 1);
  const isWrap = materialId === MAT.PAPER || materialId === MAT.RIBBON;
  const isLily = materialId === MAT.LILY || materialId === MAT.STAMEN || materialId === MAT.DEW;
  const raw = isWrap ? 0.70 * climb : isLily ? 0.02 + 0.80 * climb : 0.05 + 0.80 * climb;
  return INTRO_FLIGHT + clamp(raw, 0, 1) * (0.98 - INTRO_FLIGHT);
}

// ─── 1. 3D Sculpted Gift Box ("present to you") ──────────────────────────────

function addBeveledBox(builder, samples, rng, cx, cy, cz, w, h, d, lightCol, darkCol, matId, groupFlag, dissolveFn) {
  const hw = w * 0.5;
  const hh = h * 0.5;
  const hd = d * 0.5;
  const bevel = 0.065;

  const faces = [
    { u: [1, 0, 0], v: [0, 1, 0], n: [0, 0, 1], su: hw, sv: hh, sn: hd },
    { u: [-1, 0, 0], v: [0, 1, 0], n: [0, 0, -1], su: hw, sv: hh, sn: hd },
    { u: [0, 0, -1], v: [0, 1, 0], n: [1, 0, 0], su: hd, sv: hh, sn: hw },
    { u: [0, 0, 1], v: [0, 1, 0], n: [-1, 0, 0], su: hd, sv: hh, sn: hw },
    { u: [1, 0, 0], v: [0, 0, -1], n: [0, 1, 0], su: hw, sv: hd, sn: hh },
    { u: [1, 0, 0], v: [0, 0, 1], n: [0, -1, 0], su: hw, sv: hd, sn: hh },
  ];

  const segs = 14;
  for (const f of faces) {
    const grid = [];
    const nrms = [];
    const cols = [];
    for (let r = 0; r <= segs; r++) {
      const vt = (r / segs) * 2 - 1;
      for (let c = 0; c <= segs; c++) {
        const ut = (c / segs) * 2 - 1;
        // Soft pillowed bevel near face borders
        const edgeU = smoothstep(0.84, 1.0, Math.abs(ut));
        const edgeV = smoothstep(0.84, 1.0, Math.abs(vt));
        const pull = (edgeU + edgeV) * bevel * 0.42;
        const px = cx + f.u[0] * ut * f.su + f.v[0] * vt * f.sv + f.n[0] * (f.sn - pull);
        const py = cy + f.u[1] * ut * f.su + f.v[1] * vt * f.sv + f.n[1] * (f.sn - pull);
        const pz = cz + f.u[2] * ut * f.su + f.v[2] * vt * f.sv + f.n[2] * (f.sn - pull);
        const nx = f.n[0] + f.u[0] * Math.sign(ut) * edgeU * 0.45 + f.v[0] * Math.sign(vt) * edgeV * 0.45;
        const ny = f.n[1] + f.u[1] * Math.sign(ut) * edgeU * 0.45 + f.v[1] * Math.sign(vt) * edgeV * 0.45;
        const nz = f.n[2] + f.u[2] * Math.sign(ut) * edgeU * 0.45 + f.v[2] * Math.sign(vt) * edgeV * 0.45;

        const verticalTone = clamp((py - (cy - hh)) / Math.max(h, 0.01), 0, 1);
        const subtleGrain = 0.04 * Math.sin(ut * 11 + vt * 7) * Math.cos(vt * 9);
        const rimShade = 1.0 - 0.14 * (edgeU + edgeV);
        const col = scale3(mix3(darkCol, lightCol, clamp(0.32 + 0.58 * verticalTone + subtleGrain, 0, 1)), rimShade);

        grid.push([px, py, pz]);
        nrms.push(norm3([nx, ny, nz]));
        cols.push(col);
      }
    }
    builder.addGrid(grid, nrms, cols, segs + 1, segs + 1, matId, dissolveFn, false, groupFlag);

    // Sample particles uniformly across this face
    const faceArea = 4 * f.su * f.sv;
    const count = Math.round(faceArea * 210);
    for (let k = 0; k < count; k++) {
      const ut = rng.uniform(-1, 1);
      const vt = rng.uniform(-1, 1);
      const px = cx + f.u[0] * ut * f.su + f.v[0] * vt * f.sv + f.n[0] * f.sn;
      const py = cy + f.u[1] * ut * f.su + f.v[1] * vt * f.sv + f.n[1] * f.sn;
      const pz = cz + f.u[2] * ut * f.su + f.v[2] * vt * f.sv + f.n[2] * f.sn;
      const vt01 = clamp((py - (cy - hh)) / Math.max(h, 0.01), 0, 1);
      const col = mix3(darkCol, lightCol, clamp(0.35 + 0.60 * vt01, 0, 1));
      samples.push({
        pos: [px, py, pz],
        color: col,
        dissolve: dissolveFn([px, py, pz]),
        isLid: groupFlag,
      });
    }
  }
}

function addBoxRibbonBand(builder, samples, rng, cx, cy, cz, w, h, d, bandW, axis, groupFlag, dissolveFn) {
  // axis === 'x' wraps around Y-Z perimeter (runs along X=0, width along X)
  // axis === 'z' wraps around X-Y perimeter (runs along Z=0, width along Z)
  const hw = w * 0.5 + 0.028;
  const hh = h * 0.5 + 0.028;
  const hd = d * 0.5 + 0.028;
  const hb = bandW * 0.5;
  const strips = axis === 'x'
    ? [
        { p0: [cx, cy - hh, cz + hd], p1: [cx, cy + hh, cz + hd], u: [1, 0, 0], n: [0, 0, 1] },
        { p0: [cx, cy - hh, cz - hd], p1: [cx, cy + hh, cz - hd], u: [-1, 0, 0], n: [0, 0, -1] },
        { p0: [cx, cy + hh, cz - hd], p1: [cx, cy + hh, cz + hd], u: [1, 0, 0], n: [0, 1, 0] },
        { p0: [cx, cy - hh, cz + hd], p1: [cx, cy - hh, cz - hd], u: [1, 0, 0], n: [0, -1, 0] },
      ]
    : [
        { p0: [cx + hw, cy - hh, cz], p1: [cx + hw, cy + hh, cz], u: [0, 0, -1], n: [1, 0, 0] },
        { p0: [cx - hw, cy - hh, cz], p1: [cx - hw, cy + hh, cz], u: [0, 0, 1], n: [-1, 0, 0] },
        { p0: [cx - hw, cy + hh, cz], p1: [cx + hw, cy + hh, cz], u: [0, 0, 1], n: [0, 1, 0] },
        { p0: [cx + hw, cy - hh, cz], p1: [cx - hw, cy - hh, cz], u: [0, 0, 1], n: [0, -1, 0] },
      ];

  const rows = 10;
  const colsN = 7;
  for (const st of strips) {
    const grid = [];
    const nrms = [];
    const cols = [];
    for (let r = 0; r < rows; r++) {
      const t = r / (rows - 1);
      const mid = mix3(st.p0, st.p1, t);
      for (let c = 0; c < colsN; c++) {
        const v = (c / (colsN - 1)) * 2 - 1;
        const arch = 0.016 * (1 - v * v);
        const p = [
          mid[0] + st.u[0] * v * hb + st.n[0] * arch,
          mid[1] + st.u[1] * v * hb + st.n[1] * arch,
          mid[2] + st.u[2] * v * hb + st.n[2] * arch,
        ];
        const tone = clamp(0.68 + 0.24 * Math.abs(v) + 0.12 * Math.sin(t * 7), 0, 1);
        grid.push(p);
        nrms.push(norm3([st.n[0] + st.u[0] * v * 0.2, st.n[1] + st.u[1] * v * 0.2, st.n[2] + st.u[2] * v * 0.2]));
        cols.push(mix3(COLORS.RIBBON_DARK, COLORS.RIBBON_LIGHT, tone));
      }
    }
    builder.addGrid(grid, nrms, cols, rows, colsN, MAT.BOX_RIBBON, dissolveFn, false, groupFlag);

    for (let k = 0; k < 140; k++) {
      const t = rng.uniform(0, 1);
      const v = rng.uniform(-1, 1);
      const mid = mix3(st.p0, st.p1, t);
      const p = [
        mid[0] + st.u[0] * v * hb,
        mid[1] + st.u[1] * v * hb,
        mid[2] + st.u[2] * v * hb,
      ];
      samples.push({
        pos: p,
        color: mix3(COLORS.RIBBON_DARK, COLORS.RIBBON_LIGHT, 0.8),
        dissolve: dissolveFn(p),
        isLid: groupFlag,
      });
    }
  }
}

export function buildGiftBox() {
  const rng = new SeededRNG(SEED + 99);
  const builder = new MeshBuilder();
  const samples = [];

  const boxCenterY = -1.42;
  const bodyW = 2.28;
  const bodyH = 1.88;
  const bodyD = 2.28;

  const lidW = 2.48;
  const lidH = 0.50;
  const lidD = 2.48;
  const lidCenterY = boxCenterY + bodyH * 0.5 + lidH * 0.34;
  const bowBaseY = lidCenterY + lidH * 0.5 + 0.04;

  // Dissolve sweeps gracefully from top bow & lid down through base with spiral ripple
  const dissolveFn = (p) => {
    const hNorm = clamp((p[1] - (boxCenterY - bodyH * 0.5)) / 3.3, 0, 1);
    const angle = Math.atan2(p[2], p[0]);
    const swirl = 0.11 * Math.sin(angle * 2.0 + p[1] * 2.6) + 0.05 * Math.cos(p[0] * 4.5 - p[2] * 4.5);
    return clamp(0.06 + 0.78 * (1.0 - hNorm) + swirl, 0.02, 0.96);
  };

  // Main body + overhanging lid
  addBeveledBox(
    builder, samples, rng,
    0, boxCenterY, 0, bodyW, bodyH, bodyD,
    COLORS.BOX_LIGHT, COLORS.BOX_DARK, MAT.BOX, 0.0, dissolveFn
  );
  addBeveledBox(
    builder, samples, rng,
    0, lidCenterY, 0, lidW, lidH, lidD,
    COLORS.BOX_LID_LIGHT, COLORS.BOX_LID_DARK, MAT.BOX, 1.0, dissolveFn
  );

  // Satin cross ribbons on body and lid
  addBoxRibbonBand(builder, samples, rng, 0, boxCenterY, 0, bodyW, bodyH, bodyD, 0.34, 'x', 0.0, dissolveFn);
  addBoxRibbonBand(builder, samples, rng, 0, boxCenterY, 0, bodyW, bodyH, bodyD, 0.34, 'z', 0.0, dissolveFn);
  addBoxRibbonBand(builder, samples, rng, 0, lidCenterY, 0, lidW, lidH, lidD, 0.36, 'x', 1.0, dissolveFn);
  addBoxRibbonBand(builder, samples, rng, 0, lidCenterY, 0, lidW, lidH, lidD, 0.36, 'z', 1.0, dissolveFn);

  // Sculpted 3D Bow Loops on top of lid (4 elegant curved loops + 2 cascading tails + knot)
  const loopAngles = [0.22, Math.PI - 0.22, Math.PI + 0.22, TAU - 0.22];
  for (let li = 0; li < loopAngles.length; li++) {
    const ang = loopAngles[li];
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    const isOuter = li < 2;
    const reach = isOuter ? 1.08 : 0.86;
    const height = isOuter ? 0.86 : 0.72;
    const width = isOuter ? 0.24 : 0.20;
    const localCurve = bezier(
      [
        [0, 0, 0],
        [reach * 0.55, height * 1.05, 0.14],
        [reach * 1.18, height * 0.20, -0.14],
        [0, 0.05, 0],
      ],
      34
    );
    const worldCurve = localCurve.map(([lx, ly, lz]) => [
      lx * ca - lz * sa,
      bowBaseY + ly,
      lx * sa + lz * ca,
    ]);
    const tangents = gradient1D(worldCurve).map(norm3);
    const acrossAxis = [-sa, 0.22, ca];
    const nv = 9;
    const grid = [];
    const cols = [];
    for (let i = 0; i < worldCurve.length; i++) {
      const t = i / (worldCurve.length - 1);
      const pinch = smoothstep(1.0, 0.72, t);
      const w = width * (0.32 + 0.68 * smoothstep(0.0, 0.28, t) * pinch);
      const flat = norm3(cross3(tangents[i], [0, 1, 0]));
      const across = norm3(add3(scale3(flat, 0.55), scale3(acrossAxis, 0.45)));
      for (let j = 0; j < nv; j++) {
        const v = (j / (nv - 1)) * 2 - 1;
        const p = add3(worldCurve[i], scale3(across, w * v));
        const tone = clamp(0.60 + 0.35 * Math.abs(v) + 0.18 * Math.sin(5 * t), 0, 1);
        grid.push(p);
        cols.push(mix3(COLORS.RIBBON_DARK, COLORS.RIBBON_LIGHT, tone));
      }
    }
    const nrms = computeGridNormals(grid, worldCurve.length, nv, false);
    builder.addGrid(grid, nrms, cols, worldCurve.length, nv, MAT.BOX_RIBBON, dissolveFn, false, 1.0);

    for (let k = 0; k < 220; k++) {
      const idx = Math.floor(rng.next() * grid.length);
      samples.push({
        pos: grid[idx],
        color: cols[idx],
        dissolve: dissolveFn(grid[idx]),
        isLid: 1.0,
      });
    }
  }

  // Two ribbon tails draped across the front of the lid
  for (const sign of [-1, 1]) {
    const tail = bezier(
      [
        [0, bowBaseY + 0.04, 0.06],
        [sign * 0.42, bowBaseY + 0.12, 0.55],
        [sign * 0.68, bowBaseY - 0.12, 1.12],
        [sign * 0.86, bowBaseY - 0.46, 1.38],
      ],
      24
    );
    const tangents = gradient1D(tail).map(norm3);
    const nv = 7;
    const grid = [];
    const cols = [];
    for (let i = 0; i < tail.length; i++) {
      const t = i / (tail.length - 1);
      const w = 0.16 * (0.45 + 0.55 * smoothstep(0.0, 0.25, t));
      const across = norm3(cross3(tangents[i], [0, 0.35, 0.94]));
      for (let j = 0; j < nv; j++) {
        const v = (j / (nv - 1)) * 2 - 1;
        const p = add3(tail[i], scale3(across, w * v));
        const tone = clamp(0.58 + 0.38 * Math.abs(v) + 0.14 * Math.sin(4 * t), 0, 1);
        grid.push(p);
        cols.push(mix3(COLORS.RIBBON_DARK, COLORS.RIBBON_LIGHT, tone));
      }
    }
    const nrms = computeGridNormals(grid, tail.length, nv, false);
    builder.addGrid(grid, nrms, cols, tail.length, nv, MAT.BOX_RIBBON, dissolveFn, false, 1.0);

    for (let k = 0; k < 120; k++) {
      const idx = Math.floor(rng.next() * grid.length);
      samples.push({
        pos: grid[idx],
        color: cols[idx],
        dissolve: dissolveFn(grid[idx]),
        isLid: 1.0,
      });
    }
  }

  // Center satin knot on top of bow
  builder.addSphere(
    [0, bowBaseY + 0.12, 0],
    [0.22, 0.19, 0.22],
    COLORS.RIBBON_LIGHT,
    MAT.BOX_RIBBON,
    dissolveFn,
    12,
    18,
    1.0
  );

  return {
    mesh: builder.build(),
    samples,
    lidPivotY: lidCenterY,
  };
}

// ─── 2. Bouquet Arrangement (exact port of arrange()) ────────────────────────

export function arrangeBouquet() {
  const rng = new SeededRNG(SEED);
  const lilies = [];
  for (const [count, polarDeg, turnDeg] of LILY_RINGS) {
    for (let k = 0; k < count; k++) {
      const polar = ((polarDeg + rng.uniform(-3, 3)) * Math.PI) / 180;
      const az = (TAU * k) / count + ((turnDeg + rng.uniform(-4, 4)) * Math.PI) / 180;
      lilies.push(direction(polar, az));
    }
  }

  const minY = Math.cos((93.0 * Math.PI) / 180);
  const clearCos = Math.cos(0.30);
  const roseCos = Math.cos(0.42);
  const roses = [];

  for (let i = 0; i < 9000; i++) {
    const v = norm3([rng.normal(0, 1), rng.normal(0, 1), rng.normal(0, 1)]);
    if (v[1] <= minY) continue;
    let okLily = true;
    for (let j = 0; j < lilies.length; j++) {
      if (dot3(v, lilies[j]) >= clearCos) {
        okLily = false;
        break;
      }
    }
    if (!okLily) continue;
    let okRose = true;
    for (let j = 0; j < roses.length; j++) {
      if (dot3(v, roses[j]) >= roseCos) {
        okRose = false;
        break;
      }
    }
    if (okRose) roses.push(v);
  }
  return { lilies, roses };
}

// ─── 3. Wrapping Paper (exact port of build_paper()) ─────────────────────────

function buildPaper(builder, samples, rng) {
  const stops = [0.0, 0.10, 0.16, 0.50, 0.78, 1.0, 1.2];
  const radii = [0.95, 0.42, 0.36, 1.34, 2.16, 2.76, 3.18];
  const heights = [-5.15, -4.42, -4.10, -2.10, -0.80, 0.02, 0.52];
  const layers = [
    [5, 0.2, 0.0],
    [6, 0.75, 0.09],
  ];

  const ns = 54;
  const na = 144;

  for (let layer = 0; layer < layers.length; layer++) {
    const [corners, turn, gap] = layers[layer];
    const grid = new Array(ns * na);
    const cols = new Array(ns * na);

    for (let si = 0; si < ns; si++) {
      const s = si / (ns - 1);
      for (let ai = 0; ai < na; ai++) {
        const a = (ai / na) * TAU;
        const frac = ((a / TAU) * corners + turn) % 1.0;
        const wedge = Math.abs((frac < 0 ? frac + 1 : frac) * 2 - 1);
        const q = s * (0.84 + (0.25 - 0.05 * layer) * Math.pow(wedge, 1.2));
        const fold = Math.sin(a * corners * 3 + 1.4 * layer) + 0.5 * Math.sin(a * corners * 5 + 2.0);
        let r = interp1D(q, stops, radii) + gap * smoothstep(0.2, 0.8, q);
        r *=
          1 +
          0.04 * fold * smoothstep(0.02, 0.35, q) * (1 - 0.45 * q) +
          0.05 * fold * smoothstep(0.12, 0.0, q);
        const y = interp1D(q, stops, heights) - 0.10 * layer * smoothstep(0.3, 0.9, q);

        const p = [r * Math.sin(a), y, r * Math.cos(a)];
        const tone = clamp(
          0.62 +
            0.10 * fold +
            0.22 * smoothstep(0.35, 1.0, s) -
            0.45 * Math.exp(-Math.pow((q - 0.14) / 0.06, 2)),
          0,
          1
        );
        let col = mix3(COLORS.PAPER_DARK, COLORS.PAPER_LIGHT, tone);
        col = mix3(col, COLORS.PAPER_TRIM, 0.75 * smoothstep(0.975, 0.99, s));

        const idx = si * na + ai;
        grid[idx] = p;
        cols[idx] = col;
      }
    }
    const nrms = computeGridNormals(grid, ns, na, true);
    builder.addGrid(grid, nrms, cols, ns, na, MAT.PAPER, (p) => computeArrive(p[1], MAT.PAPER), true);

    // Sample bouquet weave particles from paper
    for (let k = 0; k < 2400; k++) {
      const idx = Math.floor(rng.next() * grid.length);
      samples.push({
        pos: grid[idx],
        color: cols[idx],
        arrive: computeArrive(grid[idx][1], MAT.PAPER),
        weight: 1.0,
      });
    }
  }
}

// ─── 4. Ribbon & Bow (exact port of build_ribbon()) ──────────────────────────

function buildRibbon(builder, samples, rng) {
  // Waist band
  const nh = 12;
  const na = 48;
  const bandGrid = new Array(nh * na);
  const bandCols = new Array(nh * na);
  for (let hi = 0; hi < nh; hi++) {
    const h = (hi / (nh - 1)) * 2 - 1;
    const r = 0.44 + 0.03 * Math.cos(h * 2.5);
    const tone = clamp(0.80 + 0.2 * Math.sin(h * 9), 0, 1);
    const col = mix3(COLORS.RIBBON_DARK, COLORS.RIBBON_LIGHT, tone);
    for (let ai = 0; ai < na; ai++) {
      const a = (ai / na) * TAU;
      const idx = hi * na + ai;
      bandGrid[idx] = [r * Math.sin(a), -4.22 + 0.17 * h, r * Math.cos(a)];
      bandCols[idx] = col;
    }
  }
  const bandNrms = computeGridNormals(bandGrid, nh, na, true);
  builder.addGrid(bandGrid, bandNrms, bandCols, nh, na, MAT.RIBBON, (p) => computeArrive(p[1], MAT.RIBBON), true);

  const front = [0.0, -4.20, 0.52];
  for (const sign of [-1, 1]) {
    const loop = bezier(
      [
        [0, 0, 0],
        [sign * 0.85, 0.80, 0.16],
        [sign * 1.45, -0.25, 0.20],
        [0, 0, 0.10],
      ],
      42
    );
    const tail = bezier(
      [
        [0, 0, 0.05],
        [sign * 0.20, -0.35, 0.22],
        [sign * 0.28, -0.75, 0.20],
        [sign * 0.62, -1.22, 0.30],
      ],
      30
    );

    const items = [
      { path: loop, width: 0.17, isLoop: true },
      { path: tail, width: 0.13, isLoop: false },
    ];
    for (const { path, width, isLoop } of items) {
      const n = path.length;
      const nv = 9;
      const tangents = gradient1D(path).map(norm3);
      const grid = [];
      const cols = [];
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        const flat = norm3(cross3(tangents[i], [0, 0, 1]));
        const across = norm3([0.75 * flat[0], 0.75 * flat[1], 0.75 * flat[2] + 0.66]);
        const pinch = isLoop ? smoothstep(1.0, 0.7, t) : 1.0;
        const w = width * (0.35 + 0.65 * smoothstep(0, 0.3, t) * pinch);
        for (let j = 0; j < nv; j++) {
          const v = (j / (nv - 1)) * 2 - 1;
          const p = [
            front[0] + path[i][0] + across[0] * w * v,
            front[1] + path[i][1] + across[1] * w * v,
            front[2] + path[i][2] + across[2] * w * v,
          ];
          const tone = clamp(0.55 + 0.45 * Math.abs(v) + 0.2 * Math.sin(5 * t), 0, 1);
          grid.push(p);
          cols.push(mix3(COLORS.RIBBON_DARK, COLORS.RIBBON_LIGHT, tone));
        }
      }
      const nrms = computeGridNormals(grid, n, nv, false);
      builder.addGrid(grid, nrms, cols, n, nv, MAT.RIBBON, (p) => computeArrive(p[1], MAT.RIBBON), false);

      for (let k = 0; k < 260; k++) {
        const idx = Math.floor(rng.next() * grid.length);
        samples.push({
          pos: grid[idx],
          color: cols[idx],
          arrive: computeArrive(grid[idx][1], MAT.RIBBON),
          weight: 1.0,
        });
      }
    }
  }

  // Knot ball
  builder.addSphere(
    [front[0], front[1], front[2] + 0.08],
    [0.13, 0.15, 0.11],
    COLORS.RIBBON_LIGHT,
    MAT.RIBBON,
    (p) => computeArrive(p[1], MAT.RIBBON),
    10,
    16
  );
}

// ─── 5. Leaves & Foliage Dome (exact port of build_leaves()) ─────────────────

function buildLeaves(builder, rng, lilyDirs, samples) {
  // Foliage dome (radius 1.56, y > -0.37)
  const latSteps = 34;
  const lonSteps = 64;
  const maxPolar = Math.acos(-0.37);
  const domeGrid = [];
  const domeNrms = [];
  const domeCols = [];
  for (let r = 0; r <= latSteps; r++) {
    const polar = 0.02 + (r / latSteps) * (maxPolar - 0.02);
    const sp = Math.sin(polar);
    const cp = Math.cos(polar);
    for (let c = 0; c < lonSteps; c++) {
      const turn = (c / lonSteps) * TAU;
      const dx = sp * Math.sin(turn);
      const dy = cp;
      const dz = sp * Math.cos(turn);
      const p = [DOME_CENTER[0] + dx * 1.56, DOME_CENTER[1] + dy * 1.56, DOME_CENTER[2] + dz * 1.56];
      const tone = clamp(0.28 + 0.22 * Math.sin(9 * turn + 14 * polar) * Math.sin(17 * polar - 4 * turn), 0, 1);
      const col = scale3(mix3(COLORS.LEAF_DARK, COLORS.LEAF_LIGHT, tone), 0.6);
      domeGrid.push(p);
      domeNrms.push([dx, dy, dz]);
      domeCols.push(col);
    }
  }
  builder.addGrid(domeGrid, domeNrms, domeCols, latSteps + 1, lonSteps, MAT.LEAF, (p) => computeArrive(p[1], MAT.LEAF), true);

  for (let k = 0; k < 1200; k++) {
    const idx = Math.floor(rng.next() * domeGrid.length);
    samples.push({
      pos: domeGrid[idx],
      color: domeCols[idx],
      arrive: computeArrive(domeGrid[idx][1], MAT.LEAF),
      weight: 1.0,
    });
  }

  // 26 protruding arched leaves
  const skipCos = Math.cos(0.36);
  for (let k = 0; k < LEAF_COUNT; k++) {
    const azimuth = (TAU * (k + rng.uniform(-0.3, 0.3))) / LEAF_COUNT;
    const axis = direction((rng.uniform(58, 86) * Math.PI) / 180, azimuth);
    let tooClose = false;
    for (let j = 0; j < lilyDirs.length; j++) {
      if (dot3(lilyDirs[j], axis) > skipCos) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;

    let side = norm3(cross3(axis, [0, 1, 0]));
    side = norm3(add3(side, scale3(cross3(axis, side), rng.uniform(-0.5, 0.5))));
    const back = cross3(side, axis);
    const length = rng.uniform(0.95, 1.25);
    const width = rng.uniform(0.13, 0.19);
    const ns = 14;
    const nv = 7;
    const tintShift = rng.uniform(-0.1, 0.1);
    const grid = [];
    const cols = [];
    for (let si = 0; si < ns; si++) {
      const s = si / (ns - 1);
      const w = width * Math.pow(Math.max(Math.sin(Math.PI * Math.pow(s, 0.8)), 0), 0.8);
      for (let vi = 0; vi < nv; vi++) {
        const v = (vi / (nv - 1)) * 2 - 1;
        const reach = 1.45 + length * s;
        const arch = 0.22 * s * s + 0.05 * Math.abs(v);
        const p = [
          DOME_CENTER[0] + axis[0] * reach + side[0] * w * v + back[0] * arch,
          DOME_CENTER[1] + axis[1] * reach + side[1] * w * v + back[1] * arch,
          DOME_CENTER[2] + axis[2] * reach + side[2] * w * v + back[2] * arch,
        ];
        const tone = clamp(0.35 + 0.45 * s - 0.35 * Math.exp(-Math.pow(v / 0.22, 2)) + tintShift, 0, 1);
        grid.push(p);
        cols.push(mix3(COLORS.LEAF_DARK, COLORS.LEAF_LIGHT, tone));
      }
    }
    const nrms = computeGridNormals(grid, ns, nv, false);
    builder.addGrid(grid, nrms, cols, ns, nv, MAT.LEAF, (p) => computeArrive(p[1], MAT.LEAF), false);

    for (let m = 0; m < 45; m++) {
      const idx = Math.floor(rng.next() * grid.length);
      samples.push({
        pos: grid[idx],
        color: cols[idx],
        arrive: computeArrive(grid[idx][1], MAT.LEAF),
        weight: 1.0,
      });
    }
  }
}

// ─── 6. Spiral Roses (exact port of build_rose()) ────────────────────────────

function buildRoses(builder, rng, roseDirs, lilyDirs, samples) {
  const petals = 17;
  const covLo = Math.cos(0.50);
  const covHi = Math.cos(0.18);

  for (const axis of roseDirs) {
    const cream = rng.next() < ROSE_CREAM_RATIO;
    const light = cream ? COLORS.ROSE_CREAM : COLORS.ROSE_PINK;
    const dark = cream ? COLORS.ROSE_CREAM_DARK : COLORS.ROSE_PINK_DARK;
    const spin = rng.uniform(0, TAU);
    const frame = flowerFrame(axis, spin);
    const origin = add3(DOME_CENTER, scale3(axis, 1.60));

    for (let k = 0; k < petals; k++) {
      const q = k / (petals - 1);
      const reach = ROSE_SIZE * (0.95 + 0.22 * q);
      const span = 1.35 - 0.50 * q;
      const ns = 8;
      const nu = 9;
      const lean = ((3 + 62 * Math.pow(q, 1.15)) * Math.PI) / 180;
      const sinLean = Math.sin(lean);
      const cosLean = Math.cos(lean);
      const sinK = 0.08 * Math.sin(k * 2.1);

      const grid = [];
      const cols = [];
      for (let si = 0; si < ns; si++) {
        const s = lerp(0.25, 1.0, si / (ns - 1));
        const curl = 0.55 * q * smoothstep(0.62, 1.0, s);
        const tone = clamp(smoothstep(0.62, 1.0, s) * (0.85 + 0.15 * q) + sinK, 0, 1);
        const baseCol = mix3(dark, light, tone);

        for (let ui = 0; ui < nu; ui++) {
          const u = (ui / (nu - 1)) * 2 - 1;
          const edge = 1.0 - 0.20 * Math.pow(Math.abs(u), 2.6);
          let radius = 0.035 + 0.11 * q + reach * s * edge * sinLean * 0.80 + 0.11 * curl;
          radius += 0.03 * u * (1 - 0.4 * q);
          const height = reach * s * edge * cosLean * (1.0 - 0.12 * q) - 0.09 * curl + 0.06 * (1 - q);
          const angle = GOLDEN * k + u * span;
          const local = [radius * Math.cos(angle), height, radius * Math.sin(angle)];
          const pos = add3(origin, applyFrame(local, frame));

          // Lily shadow occlusion + outer rim darkening
          const dirFromDome = norm3([
            pos[0] - DOME_CENTER[0],
            pos[1] - DOME_CENTER[1],
            pos[2] - DOME_CENTER[2],
          ]);
          let maxCover = -1;
          for (let j = 0; j < lilyDirs.length; j++) {
            const d = dot3(dirFromDome, lilyDirs[j]);
            if (d > maxCover) maxCover = d;
          }
          const lilyShade = 1.0 - 0.28 * smoothstep(covLo, covHi, maxCover);
          const outerShade = 1.0 - 0.45 * smoothstep(0.70, 1.22, radius / ROSE_SIZE);
          const col = scale3(baseCol, lilyShade * outerShade);

          grid.push(pos);
          cols.push(col);
        }
      }
      const nrms = computeGridNormals(grid, ns, nu, false);
      builder.addGrid(grid, nrms, cols, ns, nu, MAT.ROSE, (p) => computeArrive(p[1], MAT.ROSE), false);

      // Sample weave particles
      if (k % 2 === 0) {
        for (let m = 0; m < 10; m++) {
          const idx = Math.floor(rng.next() * grid.length);
          samples.push({
            pos: grid[idx],
            color: cols[idx],
            arrive: computeArrive(grid[idx][1], MAT.ROSE),
            weight: 1.0,
          });
        }
      }
    }
  }
}

// ─── 7. Animated Blooming Lilies + Freckles + Dew Drops + Stamens ────────────

function lilySurface(s, v, width, wavePhase) {
  const shape = Math.pow(Math.max(Math.sin(Math.PI * Math.pow(0.07 + 0.93 * s, 0.95)), 0), 0.80);
  const signV = v > 0 ? 1 : v < 0 ? -1 : 0;
  const wave = 17 * s + wavePhase + 1.2 * signV;
  let lift = (0.17 * v * v - 0.055 * Math.exp(-Math.pow(v / 0.16, 2))) * shape * (width / 0.29);
  lift += 0.050 * Math.sin(wave) * Math.pow(Math.abs(v), 2.5) * shape;
  const tiltV = -(
    0.80 * v +
    0.55 * signV * Math.exp(-Math.pow((Math.abs(v) - 0.12) / 0.14, 2)) +
    0.10 * Math.sin(v * 30.0) * (1 - v * v)
  );
  const tiltS = -0.48 * Math.cos(wave) * Math.pow(Math.abs(v), 2.5);
  return { shape, lift, tiltV, tiltS };
}

function lilyPetalColor(s, v) {
  const signV = v > 0 ? 1 : v < 0 ? -1 : 0;
  const edge = 0.80 + 0.06 * Math.sin(23 * s + 2.0 * signV) - 0.22 * smoothstep(0.55, 1.0, s);
  const blush = smoothstep(edge + 0.14, edge - 0.40, Math.abs(v)) * (0.25 + 0.75 * smoothstep(1.04, 0.62, s));
  let col = mix3(COLORS.LILY_WHITE, COLORS.LILY_PINK, blush);
  const heart = Math.exp(-Math.pow(v / (0.46 - 0.22 * s), 2)) * smoothstep(1.02, 0.50, s);
  col = mix3(col, COLORS.LILY_DEEP, 0.80 * heart);
  const vein = 0.5 + 0.5 * Math.cos(v * 30.0 * (1.0 - 0.15 * s));
  col = mix3(col, COLORS.LILY_DEEP, 0.20 * vein * vein * vein * blush);
  const rib = Math.exp(-Math.pow(v / 0.055, 2)) * smoothstep(0.95, 0.60, s);
  col = mix3(col, COLORS.LILY_WHITE, 0.28 * rib);
  const nectar = smoothstep(0.30, 0.12, s) * Math.exp(-Math.pow(v / 0.30, 2));
  col = mix3(col, COLORS.LILY_WHITE, 0.55 * smoothstep(0.26, 0.10, s));
  col = mix3(col, COLORS.LILY_THROAT, nectar);
  const baseDark = 0.60 + 0.40 * smoothstep(0.0, 0.20, s);
  return scale3(col, baseDark);
}

export function buildLilies(lilyDirs) {
  const rng = new SeededRNG(SEED + 2);
  const count = lilyDirs.length;
  const frames = [];
  const origins = [];
  const sizes = new Float32Array(count);
  const offsets = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    frames.push(flowerFrame(lilyDirs[i], rng.uniform(0, TAU)));
    origins.push(add3(DOME_CENTER, scale3(lilyDirs[i], 1.80)));
    sizes[i] = rng.uniform(0.95, 1.06);
    offsets[i] = rng.uniform(0, TAU);
  }

  // Petal texture atlas: 8 cols x 7 rows of 128x72 RGBA8 tiles (54 petals)
  const tileW = 128;
  const tileH = 72;
  const atlasCols = 8;
  const atlasRows = 7;
  const atlasW = tileW * atlasCols;
  const atlasH = tileH * atlasRows;
  const petalAtlasData = new Uint8Array(atlasW * atlasH * 4);

  // Petal mesh attributes
  const pMeta = []; // [lilyIdx, rowIdx, s, phi]
  const pShape = []; // [across, lift, tiltV, tiltS]
  const pUv = []; // [atlasU, atlasV, arrive, materialId]
  const pIdx = [];
  let pVerts = 0;

  // Dewdrop mesh attributes (same shader pipeline, flagged by materialId = DEW)
  const dMeta = [];
  const dShape = [];
  const dColArr = []; // [r, g, b, arrive]
  const dIdx = [];
  let dVerts = 0;

  // Lily weave particle samples (will be placed dynamically at bloom state or static approx)
  const lilySamples = [];

  const ns = 36;
  const nv = 18;

  for (let lily = 0; lily < count; lily++) {
    const arriveLily = computeArrive(origins[lily][1], MAT.LILY);
    for (let k = 0; k < 6; k++) {
      const kind = k % 2;
      const width = kind ? SEPAL_WIDTH : PETAL_WIDTH;
      const wavePhase = rng.uniform(0, TAU);
      const phi = (TAU * k) / 6;
      const rowIdx = lily * 2 + kind;

      // Freckles for this petal
      const freckleCount = kind ? 30 : 46;
      const fs = new Float32Array(freckleCount);
      const fv = new Float32Array(freckleCount);
      const fSize = new Float32Array(freckleCount);
      for (let f = 0; f < freckleCount; f++) {
        fs[f] = 0.16 + 0.48 * Math.pow(rng.next(), 0.9);
        fv[f] = rng.uniform(-0.70, 0.70);
        fSize[f] = rng.uniform(0.010, 0.018);
      }

      // Bake crisp petal tile (color + freckles + bump peak in alpha)
      const tileIdx = lily * 6 + k;
      const tx = (tileIdx % atlasCols) * tileW;
      const ty = Math.floor(tileIdx / atlasCols) * tileH;
      for (let py = 0; py < tileH; py++) {
        const v = (py / (tileH - 1)) * 2 - 1;
        for (let px = 0; px < tileW; px++) {
          const s = px / (tileW - 1);
          let col = lilyPetalColor(s, v);
          let peak = 0;
          if (s >= 0.12 && s <= 0.70 && Math.abs(v) <= 0.78) {
            for (let f = 0; f < freckleCount; f++) {
              const ds = ((s - fs[f]) * LILY_LENGTH) / 1.5;
              const dv = (v - fv[f]) * width;
              const inv = 1.0 / (fSize[f] * fSize[f]);
              const d2 = (ds * ds + dv * dv) * inv;
              if (d2 < 8.0) {
                const b = Math.exp(-d2);
                if (b > peak) peak = b;
              }
            }
          }
          if (peak > 0.002) {
            col = mix3(col, COLORS.LILY_SPOT, 0.92 * Math.min(1.25 * peak, 1.0));
          }
          const outIdx = ((ty + py) * atlasW + (tx + px)) * 4;
          petalAtlasData[outIdx] = Math.round(clamp(col[0], 0, 1) * 255);
          petalAtlasData[outIdx + 1] = Math.round(clamp(col[1], 0, 1) * 255);
          petalAtlasData[outIdx + 2] = Math.round(clamp(col[2], 0, 1) * 255);
          petalAtlasData[outIdx + 3] = Math.round(clamp(peak, 0, 1) * 255);
        }
      }

      // Build petal mesh grid
      const base = pVerts;
      for (let si = 0; si < ns; si++) {
        const s = si / (ns - 1);
        for (let vi = 0; vi < nv; vi++) {
          const v = (vi / (nv - 1)) * 2 - 1;
          const surf = lilySurface(s, v, width, wavePhase);

          // Sample freckle bump at vertex for micro relief
          let peak = 0;
          let bestDv = 0;
          let bestDs = 0;
          let bestSize = 0.014;
          if (s >= 0.12 && s <= 0.70 && Math.abs(v) <= 0.78) {
            for (let f = 0; f < freckleCount; f++) {
              const ds = ((s - fs[f]) * LILY_LENGTH) / 1.5;
              const dv = (v - fv[f]) * width;
              const b = Math.exp(-(ds * ds + dv * dv) / (fSize[f] * fSize[f]));
              if (b > peak) {
                peak = b;
                bestDs = ds;
                bestDv = dv;
                bestSize = fSize[f];
              }
            }
          }
          const lift = surf.lift + 0.014 * peak;
          const tiltV = surf.tiltV + (0.9 * peak * bestDv) / bestSize;
          const tiltS = surf.tiltS + (0.9 * peak * bestDs) / bestSize;

          const uAtlas = (tx + 0.5 + s * (tileW - 1)) / atlasW;
          const vAtlas = (ty + 0.5 + ((v + 1) * 0.5) * (tileH - 1)) / atlasH;

          pMeta.push(lily, rowIdx, s, phi);
          pShape.push(v * surf.shape * width, lift, tiltV, tiltS);
          pUv.push(uAtlas, vAtlas, arriveLily + s * 0.035, MAT.LILY);
        }
      }
      for (let si = 0; si < ns - 1; si++) {
        for (let vi = 0; vi < nv - 1; vi++) {
          const a = base + si * nv + vi;
          const b = a + 1;
          const c = a + nv;
          const d = c + 1;
          pIdx.push(a, c, b, b, c, d);
        }
      }
      pVerts += ns * nv;

      // Sample weave particles across petal (2x weight for lilies!)
      for (let m = 0; m < 130; m++) {
        const s = rng.next();
        const v = rng.uniform(-1, 1);
        const surf = lilySurface(s, v, width, wavePhase);
        const col = lilyPetalColor(s, v);
        lilySamples.push({
          lily,
          rowIdx,
          s,
          phi,
          across: v * surf.shape * width,
          lift: surf.lift,
          color: col,
          arrive: arriveLily + s * 0.035,
        });
      }

      // 4 Dew Drops per petal (smooth hemisphere domes riding on petal surface)
      const rings = 4;
      const segs = 12;
      for (let di = 0; di < DEW_PER_PETAL; di++) {
        const atS = rng.uniform(0.34, 0.90);
        const atV = rng.uniform(-0.75, 0.75);
        const radius = rng.uniform(0.018, 0.036);
        const surf = lilySurface(atS, atV, width, wavePhase);
        const petalCol = lilyPetalColor(atS, atV);
        const baseD = dVerts;

        // Center apex vertex + concentric rings
        const apexCol = mix3(petalCol, COLORS.DEW_GLOSS, 0.35);
        dMeta.push(lily, rowIdx, atS, phi);
        dShape.push(atV * surf.shape * width, surf.lift + 0.009 + 0.78 * radius, 0, 0);
        dColArr.push(apexCol[0], apexCol[1], apexCol[2], arriveLily + atS * 0.035);
        dVerts++;

        for (let ri = 1; ri <= rings; ri++) {
          const frac = ri / rings;
          const dome = Math.sqrt(Math.max(1.0 - frac * frac, 0.0));
          for (let ci = 0; ci < segs; ci++) {
            const ang = (ci / segs) * TAU;
            const a = frac * Math.cos(ang);
            const b = frac * Math.sin(ang);
            const sDrop = clamp(atS + (a * radius) / LILY_LENGTH, 0, 1);
            const across = atV * surf.shape * width + b * radius;
            const lift = surf.lift + 0.008 + 0.78 * radius * dome;
            const gloss = 0.12 + 0.50 * smoothstep(0.2, 1.0, -a);
            const cDrop = scale3(mix3(petalCol, COLORS.DEW_GLOSS, gloss), 0.74 + 0.26 * dome);
            dMeta.push(lily, rowIdx, sDrop, phi);
            dShape.push(across, lift, 1.15 * b, 1.15 * a);
            dColArr.push(cDrop[0], cDrop[1], cDrop[2], arriveLily + sDrop * 0.035);
            dVerts++;
          }
        }
        // Connect apex to ring 1
        for (let ci = 0; ci < segs; ci++) {
          const cNext = (ci + 1) % segs;
          dIdx.push(baseD, baseD + 1 + ci, baseD + 1 + cNext);
        }
        // Connect rings
        for (let ri = 1; ri < rings; ri++) {
          const rStart = baseD + 1 + (ri - 1) * segs;
          const rNext = baseD + 1 + ri * segs;
          for (let ci = 0; ci < segs; ci++) {
            const cNext = (ci + 1) % segs;
            dIdx.push(
              rStart + ci, rNext + ci, rStart + cNext,
              rStart + cNext, rNext + ci, rNext + cNext
            );
          }
        }
      }
    }
  }

  // Build shared Stamen + Pistil local geometry replicated across all 9 lilies
  const stBuilder = new MeshBuilder();
  const up = [0, 1, 0];
  for (let k = 0; k < 7; k++) {
    const angle = (TAU * (k + 0.5)) / 6;
    const isPistil = k === 6;
    const out = [Math.cos(angle), 0, Math.sin(angle)];
    const reach = isPistil ? 0.90 : 0.72;
    const spread = isPistil ? 0.14 : 0.46;
    const path = bezier(
      [
        scale3(up, 0.05),
        add3(scale3(up, reach * 0.4), scale3(out, 0.17 * spread)),
        add3(scale3(up, reach * 0.8), scale3(out, 0.38 * spread)),
        add3(scale3(up, reach), scale3(out, spread)),
      ],
      18
    );
    const radius = isPistil ? [0.022, 0.018, 0.020] : [0.018, 0.013, 0.009];
    const filTube = buildTubeGrid(path, radius, 16, 8);
    const filCols = new Array(filTube.grid.length).fill(COLORS.FILAMENT);
    stBuilder.addGrid(filTube.grid, filTube.nrms, filCols, filTube.rows, filTube.cols, MAT.STAMEN, () => 0, true);

    const tip = path[path.length - 1];
    if (isPistil) {
      stBuilder.addSphere(tip, [0.058, 0.035, 0.058], COLORS.STIGMA, MAT.STAMEN, () => 0, 10, 16, 0, 0.22);
    } else {
      const tangent = cross3(up, out);
      const bar = [];
      for (let i = 0; i < 12; i++) {
        const along = (i / 11) * 2 - 1;
        bar.push([
          tip[0] + 0.100 * along * tangent[0],
          tip[1] + 0.100 * along * tangent[1] - 0.030 * along * along,
          tip[2] + 0.100 * along * tangent[2],
        ]);
      }
      const anthTube = buildTubeGrid(bar, [0.016, 0.036, 0.040, 0.036, 0.016], 12, 8);
      const anthCols = new Array(anthTube.grid.length).fill(COLORS.ANTHER);
      stBuilder.addGrid(anthTube.grid, anthTube.nrms, anthCols, anthTube.rows, anthTube.cols, MAT.STAMEN, () => 0, true);
    }
  }
  const singleStamen = stBuilder.build();
  const sVertCount = singleStamen.positions.length / 3;
  const sIdxCount = singleStamen.indices.length;

  const stPos = new Float32Array(sVertCount * count * 3);
  const stNrm = new Float32Array(sVertCount * count * 3);
  const stCol = new Float32Array(sVertCount * count * 3);
  const stMeta = new Float32Array(sVertCount * count * 4); // [lilyIdx, arrive, matId, 0]
  const stIdx = new Uint32Array(sIdxCount * count);

  for (let lily = 0; lily < count; lily++) {
    const arriveLily = computeArrive(origins[lily][1], MAT.STAMEN);
    stPos.set(singleStamen.positions, lily * sVertCount * 3);
    stNrm.set(singleStamen.normals, lily * sVertCount * 3);
    stCol.set(singleStamen.colors, lily * sVertCount * 3);
    for (let v = 0; v < sVertCount; v++) {
      const off = (lily * sVertCount + v) * 4;
      stMeta[off] = lily;
      stMeta[off + 1] = arriveLily + 0.02;
      stMeta[off + 2] = MAT.STAMEN;
      stMeta[off + 3] = 0;
    }
    const baseV = lily * sVertCount;
    for (let j = 0; j < sIdxCount; j++) {
      stIdx[lily * sIdxCount + j] = singleStamen.indices[j] + baseV;
    }
  }

  return {
    count,
    frames,
    origins,
    sizes,
    offsets,
    petalAtlas: { data: petalAtlasData, width: atlasW, height: atlasH },
    petalMesh: {
      meta: new Float32Array(pMeta),
      shape: new Float32Array(pShape),
      uv: new Float32Array(pUv),
      indices: new Uint32Array(pIdx),
    },
    dewMesh: {
      meta: new Float32Array(dMeta),
      shape: new Float32Array(dShape),
      colorArrive: new Float32Array(dColArr),
      indices: new Uint32Array(dIdx),
    },
    stamenMesh: {
      positions: stPos,
      normals: stNrm,
      colors: stCol,
      meta: stMeta,
      indices: stIdx,
    },
    lilySamples,
  };
}

// Compute lily petal curves into a Float32Array RGBA32F texture:
// width = LILY_CURVE_STEPS + 1, height = count * 2 (row = lily * 2 + kind)
// texel = (sinTheta, cosTheta, r, h)
const KNOTS = [0, 0.2, 0.4, 0.6, 0.8, 1.0];
const CLOSED_DEG = [24, 14, 4, -4, -10, -15];
const OPENED_PETAL_DEG = [22, 38, 56, 76, 108, 158];
const OPENED_SEPAL_DEG = [26, 43, 64, 88, 124, 176];

const PRE_CLOSED = new Float32Array(LILY_CURVE_STEPS + 1);
const PRE_OPEN_0 = new Float32Array(LILY_CURVE_STEPS + 1);
const PRE_OPEN_1 = new Float32Array(LILY_CURVE_STEPS + 1);
for (let i = 0; i <= LILY_CURVE_STEPS; i++) {
  const s = i / LILY_CURVE_STEPS;
  PRE_CLOSED[i] = interp1D(s, KNOTS, CLOSED_DEG);
  PRE_OPEN_0[i] = interp1D(s, KNOTS, OPENED_PETAL_DEG);
  PRE_OPEN_1[i] = interp1D(s, KNOTS, OPENED_SEPAL_DEG);
}

export function fillLilyCurves(bloomArray, outData) {
  const steps = LILY_CURVE_STEPS;
  const stride = steps + 1;
  const stepLen = LILY_LENGTH / steps;
  const deg2rad = Math.PI / 180;

  for (let lily = 0; lily < bloomArray.length; lily++) {
    const b = bloomArray[lily];
    for (let kind = 0; kind < 2; kind++) {
      const opened = kind === 0 ? PRE_OPEN_0 : PRE_OPEN_1;
      const row = lily * 2 + kind;
      let rCum = 0.05;
      let hCum = 0.0;
      for (let i = 0; i <= steps; i++) {
        const theta = (PRE_CLOSED[i] + (opened[i] - PRE_CLOSED[i]) * b) * deg2rad;
        const st = Math.sin(theta);
        const ct = Math.cos(theta);
        rCum += st * stepLen;
        hCum += ct * stepLen;
        const off = (row * stride + i) * 4;
        outData[off] = st;
        outData[off + 1] = ct;
        outData[off + 2] = Math.max(rCum, 0.01);
        outData[off + 3] = hCum;
      }
    }
  }
}

// ─── 8. Blue Morpho Butterfly (exact port of Butterfly) ──────────────────────

export function butterflyPath(seconds) {
  const phase = (TAU * seconds) / LOOP_SECONDS;
  const early = INTRO_SECONDS > 0 ? Math.max(0.0, -seconds / INTRO_SECONDS) : 0.0;
  const orbit = phase - TAU * INTRO_TURNS * Math.pow(early, 1.6);
  const height = 2.15 + 0.28 * Math.sin(2 * phase + 0.6) + 0.10 * Math.sin(5 * phase);
  return [
    2.30 * Math.sin(orbit) - 5.0 * Math.pow(early, 7),
    height - 6.6 * Math.pow(early, 1.4),
    (1.9 + 0.5 * early) * Math.cos(orbit),
  ];
}

export function butterflyFrameAndPos(seconds) {
  const pAhead = butterflyPath(seconds + 0.04);
  const pBehind = butterflyPath(seconds - 0.04);
  const ahead = norm3([
    (pAhead[0] - pBehind[0]) * 1.0,
    (pAhead[1] - pBehind[1]) * 0.6,
    (pAhead[2] - pBehind[2]) * 1.0,
  ]);
  const side = norm3(cross3([-0.15, 1.0, 0.75], ahead));
  const up = cross3(ahead, side);
  const frame = [side, up, ahead];
  const where = butterflyPath(seconds);
  return { frame, where };
}

export function buildButterfly() {
  const half = BUTTERFLY_SPAN / 2;
  const foreAng = [-12, 2, 22, 42, 58, 72];
  const foreRad = [0.40, 0.74, 0.96, 1.08, 0.80, 0.0];
  const hindAng = [-84, -70, -48, -28, -8, 6];
  const hindRad = [0.0, 0.55, 0.80, 0.80, 0.66, 0.0];

  const pos = [];
  const nrm = [];
  const col = [];
  const wingFlag = []; // +1 right wing, -1 left wing, 0 body
  const idx = [];
  let verts = 0;

  // Build smooth polar radial wing grid for right (+1) and left (-1)
  const nAng = 110;
  const qStops = [0.0, 0.08, 0.18, 0.30, 0.45, 0.60, 0.72, 0.80, 0.85, 0.89, 0.92, 0.96, 1.0];
  const nQ = qStops.length;

  for (const sideSign of [1, -1]) {
    const base = verts;
    for (let ai = 0; ai < nAng; ai++) {
      const aDeg = lerp(-84, 72, ai / (nAng - 1));
      const aRad = (aDeg * Math.PI) / 180;
      const fore = aDeg >= -12 && aDeg <= 72 ? interp1D(aDeg, foreAng, foreRad) : 0.0;
      const hind = aDeg >= -84 && aDeg <= 6 ? interp1D(aDeg, hindAng, hindRad) : 0.0;
      const limit = Math.max(fore, hind);
      const ca = Math.cos(aRad);
      const sa = Math.sin(aRad);

      for (let qi = 0; qi < nQ; qi++) {
        const q = qStops[qi];
        const r = q * limit * half;
        const x = Math.max(r * ca, 0.001);
        const z = r * sa;
        let c = mix3(COLORS.MORPHO_LIGHT, COLORS.MORPHO_BLUE, smoothstep(0.10, 0.62, q));
        c = mix3(c, COLORS.MORPHO_EDGE, smoothstep(0.80, 0.88, q));
        const spot = Math.sin(aDeg * 0.42) > 0.75 ? 1.0 : 0.0;
        c = mix3(c, COLORS.MORPHO_SPOT, smoothstep(0.90, 0.93, q) * spot);

        pos.push(x, 0, z);
        nrm.push(0, 1, 0);
        col.push(c[0], c[1], c[2]);
        wingFlag.push(sideSign);
      }
    }
    for (let ai = 0; ai < nAng - 1; ai++) {
      for (let qi = 0; qi < nQ - 1; qi++) {
        const a = base + ai * nQ + qi;
        const b = a + 1;
        const c = a + nQ;
        const d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }
    verts += nAng * nQ;
  }

  // Body + 2 curved antennae
  const addBodyTube = (pts, rads, segs, sides) => {
    const scaled = pts.map((p) => scale3(p, half));
    const tube = buildTubeGrid(scaled, rads, segs, sides);
    const base = verts;
    for (let i = 0; i < tube.grid.length; i++) {
      pos.push(tube.grid[i][0], tube.grid[i][1], tube.grid[i][2]);
      nrm.push(tube.nrms[i][0], tube.nrms[i][1], tube.nrms[i][2]);
      col.push(COLORS.MORPHO_BODY[0], COLORS.MORPHO_BODY[1], COLORS.MORPHO_BODY[2]);
      wingFlag.push(0);
    }
    for (let r = 0; r < tube.rows - 1; r++) {
      for (let c = 0; c < tube.cols; c++) {
        const cNext = (c + 1) % tube.cols;
        const a = base + r * tube.cols + c;
        const b = base + r * tube.cols + cNext;
        const d = base + (r + 1) * tube.cols + c;
        const e = base + (r + 1) * tube.cols + cNext;
        idx.push(a, d, b, b, d, e);
      }
    }
    verts += tube.grid.length;
  };

  addBodyTube(
    [[0, 0, -0.52], [0, 0.02, 0], [0, 0.02, 0.46]],
    [0.02, 0.06, 0.07, 0.10, 0.07, 0.05].map((r) => r * half),
    16,
    10
  );
  for (const sign of [-1, 1]) {
    addBodyTube(
      [[0, 0.03, 0.42], [sign * 0.12, 0.12, 0.62], [sign * 0.24, 0.16, 0.80]],
      0.012,
      10,
      6
    );
  }

  return {
    positions: new Float32Array(pos),
    normals: new Float32Array(nrm),
    colors: new Float32Array(col),
    wingFlag: new Float32Array(wingFlag),
    indices: new Uint32Array(idx),
  };
}

// ─── 9. Build Full Scene Geometry & GPU Particle Streams ─────────────────────

export function buildAllSceneData() {
  const { lilies: lilyDirs, roses: roseDirs } = arrangeBouquet();
  const rng = new SeededRNG(SEED + 1);

  const staticBuilder = new MeshBuilder();
  const staticSamples = [];

  buildPaper(staticBuilder, staticSamples, rng);
  buildRibbon(staticBuilder, staticSamples, rng);
  buildLeaves(staticBuilder, rng, lilyDirs, staticSamples);
  buildRoses(staticBuilder, rng, roseDirs, lilyDirs, staticSamples);

  const staticMesh = staticBuilder.build();
  const lilies = buildLilies(lilyDirs);
  const butterfly = buildButterfly();
  const giftBox = buildGiftBox();

  // Compute approximate world target positions for lily weave particles (semi-bloomed pose)
  const tempBloom = new Float32Array(lilies.count).fill(0.25);
  const tempCurves = new Float32Array((LILY_CURVE_STEPS + 1) * lilies.count * 2 * 4);
  fillLilyCurves(tempBloom, tempCurves);
  const stride = LILY_CURVE_STEPS + 1;

  const lilyWeaveTargets = lilies.lilySamples.map((ls) => {
    const step = Math.round(ls.s * LILY_CURVE_STEPS);
    const off = (ls.rowIdx * stride + step) * 4;
    const st = tempCurves[off];
    const ct = tempCurves[off + 1];
    const r = tempCurves[off + 2];
    const h = tempCurves[off + 3];
    const radial = r - ls.lift * ct;
    const height = h + ls.lift * st;
    const across = ls.across * (0.55 + 0.45 * 0.25);
    const cPhi = Math.cos(ls.phi);
    const sPhi = Math.sin(ls.phi);
    const local = scale3(
      [radial * cPhi - across * sPhi, height, radial * sPhi + across * cPhi],
      lilies.sizes[ls.lily]
    );
    const world = add3(lilies.origins[ls.lily], applyFrame(local, lilies.frames[ls.lily]));
    return { pos: world, color: ls.color, arrive: ls.arrive, weight: 2.0 };
  });

  // Combine all bouquet weave particles (~15,000 crisp luminous particles)
  const pRng = new SeededRNG(5);
  const allWeave = staticSamples.concat(lilyWeaveTargets);
  const weaveCount = allWeave.length;
  const weaveStartWorld = new Float32Array(weaveCount * 3);
  const weaveTargetWorld = new Float32Array(weaveCount * 3);
  const weaveColor = new Float32Array(weaveCount * 3);
  const weaveDrift = new Float32Array(weaveCount * 3); // [dx, dy, dz]
  const weaveTiming = new Float32Array(weaveCount * 2); // [arrive, sizeRand]

  for (let i = 0; i < weaveCount; i++) {
    const item = allWeave[i];
    const jitter = pRng.uniform(-0.03, 0.03);
    const arrive = clamp(item.arrive + jitter, INTRO_FLIGHT + 0.01, 0.99);
    const launchT = clamp(arrive - INTRO_FLIGHT, 0.0, 1.0);
    const launchSec = (launchT - 1.0) * INTRO_SECONDS;
    const trailPos = butterflyPath(launchSec);

    weaveStartWorld[i * 3] = trailPos[0] + pRng.normal(0, 0.20);
    weaveStartWorld[i * 3 + 1] = trailPos[1] + pRng.normal(0, 0.20);
    weaveStartWorld[i * 3 + 2] = trailPos[2] + pRng.normal(0, 0.20);

    weaveTargetWorld[i * 3] = item.pos[0];
    weaveTargetWorld[i * 3 + 1] = item.pos[1];
    weaveTargetWorld[i * 3 + 2] = item.pos[2];

    // Boost tint brightness just like `tint * max(1.0, 185.0 / peak)` in Intro
    const peak = Math.max(item.color[0], item.color[1], item.color[2], 0.004);
    const boost = Math.max(1.0, (185 / 255) / peak);
    weaveColor[i * 3] = clamp(item.color[0] * boost, 0, 1);
    weaveColor[i * 3 + 1] = clamp(item.color[1] * boost, 0, 1);
    weaveColor[i * 3 + 2] = clamp(item.color[2] * boost, 0, 1);

    weaveDrift[i * 3] = pRng.normal(0, 0.65);
    weaveDrift[i * 3 + 1] = pRng.uniform(-0.85, -0.05);
    weaveDrift[i * 3 + 2] = pRng.normal(0, 0.65);

    weaveTiming[i * 2] = arrive;
    weaveTiming[i * 2 + 1] = pRng.uniform(0.75, 1.35);
  }

  // Gift box dissolve particles (peel off exact box surface -> swirl upward into bouquet!)
  const dRng = new SeededRNG(77);
  const boxSamples = giftBox.samples;
  const dissolveCount = boxSamples.length;
  const disOrigin = new Float32Array(dissolveCount * 3);
  const disColor = new Float32Array(dissolveCount * 3);
  const disParams = new Float32Array(dissolveCount * 4); // [dissolveAt, swirlAng, radialSpeed, liftSpeed]
  const disTarget = new Float32Array(dissolveCount * 3); // flows toward lower bouquet/swirl
  const disLid = new Float32Array(dissolveCount);

  for (let i = 0; i < dissolveCount; i++) {
    const s = boxSamples[i];
    disOrigin[i * 3] = s.pos[0];
    disOrigin[i * 3 + 1] = s.pos[1];
    disOrigin[i * 3 + 2] = s.pos[2];
    disLid[i] = s.isLid;

    const peak = Math.max(s.color[0], s.color[1], s.color[2], 0.004);
    const boost = Math.max(1.0, (205 / 255) / peak);
    disColor[i * 3] = clamp(s.color[0] * boost, 0, 1);
    disColor[i * 3 + 1] = clamp(s.color[1] * boost, 0, 1);
    disColor[i * 3 + 2] = clamp(s.color[2] * boost, 0, 1);

    disParams[i * 4] = clamp(s.dissolve + dRng.uniform(-0.04, 0.04), 0.01, 0.96);
    disParams[i * 4 + 1] = dRng.uniform(0, TAU);
    disParams[i * 4 + 2] = dRng.uniform(0.9, 2.8);
    disParams[i * 4 + 3] = dRng.uniform(1.6, 4.4);

    // Map each dissolved box particle smoothly toward a real bouquet point!
    const dest = allWeave[Math.floor(dRng.next() * weaveCount)];
    disTarget[i * 3] = dest.pos[0];
    disTarget[i * 3 + 1] = dest.pos[1];
    disTarget[i * 3 + 2] = dest.pos[2];
  }

  // Ambient stardust motes
  const aRng = new SeededRNG(101);
  const ambientCount = 320;
  const ambientPos = new Float32Array(ambientCount * 3);
  const ambientSeed = new Float32Array(ambientCount * 3); // [phase, speed, colorMix]
  for (let i = 0; i < ambientCount; i++) {
    const rad = aRng.uniform(1.4, 4.8);
    const ang = aRng.uniform(0, TAU);
    ambientPos[i * 3] = Math.cos(ang) * rad;
    ambientPos[i * 3 + 1] = aRng.uniform(-5.0, 3.2);
    ambientPos[i * 3 + 2] = Math.sin(ang) * rad;
    ambientSeed[i * 3] = aRng.uniform(0, TAU);
    ambientSeed[i * 3 + 1] = aRng.uniform(0.4, 1.3);
    ambientSeed[i * 3 + 2] = aRng.next();
  }

  return {
    staticMesh,
    lilies,
    butterfly,
    giftBox,
    weaveParticles: {
      count: weaveCount,
      startWorld: weaveStartWorld,
      targetWorld: weaveTargetWorld,
      color: weaveColor,
      drift: weaveDrift,
      timing: weaveTiming,
    },
    dissolveParticles: {
      count: dissolveCount,
      origin: disOrigin,
      color: disColor,
      params: disParams,
      target: disTarget,
      isLid: disLid,
    },
    ambientParticles: {
      count: ambientCount,
      pos: ambientPos,
      seed: ambientSeed,
    },
  };
}
