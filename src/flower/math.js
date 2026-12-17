import { TAU } from './constants';

export class SeededRNG {
  constructor(seed) {
    this.state = seed >>> 0;
    this._spare = null;
  }

  next() {
    let t = (this.state += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  uniform(lo = 0, hi = 1) {
    return lo + (hi - lo) * this.next();
  }

  normal(mean = 0, std = 1) {
    if (this._spare !== null) {
      const val = this._spare;
      this._spare = null;
      return mean + std * val;
    }
    let u = 0;
    let v = 0;
    while (u <= 1e-12) u = this.next();
    v = this.next();
    const mag = Math.sqrt(-2.0 * Math.log(u));
    const z0 = mag * Math.cos(TAU * v);
    this._spare = mag * Math.sin(TAU * v);
    return mean + std * z0;
  }
}

export function clamp(x, lo, hi) {
  return x < lo ? lo : x > hi ? hi : x;
}

export function smoothstep(lo, hi, x) {
  const t = clamp((x - lo) / (hi - lo), 0, 1);
  return t * t * (3 - 2 * t);
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function mix3(a, b, t) {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

export function add3(a, b) {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

export function sub3(a, b) {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

export function scale3(a, s) {
  return [a[0] * s, a[1] * s, a[2] * s];
}

export function dot3(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

export function cross3(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

export function len3(a) {
  return Math.hypot(a[0], a[1], a[2]);
}

export function norm3(a) {
  const l = Math.max(Math.hypot(a[0], a[1], a[2]), 1e-9);
  return [a[0] / l, a[1] / l, a[2] / l];
}

export function direction(polar, azimuth) {
  const sp = Math.sin(polar);
  return [sp * Math.sin(azimuth), Math.cos(polar), sp * Math.cos(azimuth)];
}

export function flowerFrame(axis, spin) {
  const ref = Math.abs(axis[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0];
  const side = norm3(cross3(ref, axis));
  const other = cross3(side, axis);
  const c = Math.cos(spin);
  const s = Math.sin(spin);
  return [
    [c * side[0] + s * other[0], c * side[1] + s * other[1], c * side[2] + s * other[2]],
    [axis[0], axis[1], axis[2]],
    [c * other[0] - s * side[0], c * other[1] - s * side[1], c * other[2] - s * side[2]],
  ];
}

// local @ frame (row-vector * 3x3 rows)
export function applyFrame(local, frame) {
  const [x, y, z] = local;
  const r0 = frame[0];
  const r1 = frame[1];
  const r2 = frame[2];
  return [
    x * r0[0] + y * r1[0] + z * r2[0],
    x * r0[1] + y * r1[1] + z * r2[1],
    x * r0[2] + y * r1[2] + z * r2[2],
  ];
}

export function interp1D(x, xs, ys) {
  if (x <= xs[0]) return ys[0];
  const last = xs.length - 1;
  if (x >= xs[last]) return ys[last];
  for (let i = 0; i < last; i++) {
    if (x <= xs[i + 1]) {
      const t = (x - xs[i]) / (xs[i + 1] - xs[i]);
      return ys[i] + (ys[i + 1] - ys[i]) * t;
    }
  }
  return ys[last];
}

export function bezier(points, n) {
  const [p0, p1, p2, p3] = points;
  const out = new Array(n);
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 0 : i / (n - 1);
    const u = 1 - t;
    const w0 = u * u * u;
    const w1 = 3 * t * u * u;
    const w2 = 3 * t * t * u;
    const w3 = t * t * t;
    out[i] = [
      w0 * p0[0] + w1 * p1[0] + w2 * p2[0] + w3 * p3[0],
      w0 * p0[1] + w1 * p1[1] + w2 * p2[1] + w3 * p3[1],
      w0 * p0[2] + w1 * p1[2] + w2 * p2[2] + w3 * p3[2],
    ];
  }
  return out;
}

export function pathLength(path) {
  let sum = 0;
  for (let i = 1; i < path.length; i++) {
    sum += len3(sub3(path[i], path[i - 1]));
  }
  return sum;
}

export function resample(path, n) {
  const len = path.length;
  const out = new Array(n);
  for (let i = 0; i < n; i++) {
    const u = n === 1 ? 0 : (i / (n - 1)) * (len - 1);
    const lo = Math.floor(u);
    const hi = Math.min(lo + 1, len - 1);
    const t = u - lo;
    out[i] = mix3(path[lo], path[hi], t);
  }
  return out;
}

export function gradient1D(arr) {
  const n = arr.length;
  const out = new Array(n);
  for (let i = 0; i < n; i++) {
    if (i === 0) out[i] = sub3(arr[1], arr[0]);
    else if (i === n - 1) out[i] = sub3(arr[n - 1], arr[n - 2]);
    else out[i] = scale3(sub3(arr[i + 1], arr[i - 1]), 0.5);
  }
  return out;
}

// Compute smooth per-vertex normals on a rows x cols grid of [x,y,z]
export function computeGridNormals(grid, rows, cols, wrapCols = false) {
  const nrms = new Array(rows * cols);
  const at = (r, c) => {
    const rr = clamp(r, 0, rows - 1);
    const cc = wrapCols ? ((c % cols) + cols) % cols : clamp(c, 0, cols - 1);
    return grid[rr * cols + cc];
  };
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const dr = sub3(at(r + 1, c), at(r - 1, c));
      const dc = sub3(at(r, c + 1), at(r, c - 1));
      nrms[r * cols + c] = norm3(cross3(dr, dc));
    }
  }
  return nrms;
}
