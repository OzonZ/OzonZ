// Strudel-compatible mini-notation parser & music theory helpers
// Supports: <alt>, [seq], [a,b,c] chords, *repeat, /slow, @weight, ~ rests,
// note names (f3, bb1, c#4), scale degrees (.scale("F4:major")), .struct(), .late()

const NOTE_SEMITONES = {
  c: 0,
  d: 2,
  e: 4,
  f: 5,
  g: 7,
  a: 9,
  b: 11,
};

const NOTE_NAMES_FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

const SCALE_INTERVALS = {
  major: [0, 2, 4, 5, 7, 9, 11],
  ionian: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  aeolian: [0, 2, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  pentatonic: [0, 2, 4, 7, 9],
  minor_pentatonic: [0, 3, 5, 7, 10],
};

export function noteNameToMidi(raw) {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  const s = String(raw).trim().toLowerCase();
  const m = s.match(/^([a-g])([#b]?)(-?\d)$/);
  if (!m) return null;
  let semi = NOTE_SEMITONES[m[1]];
  if (m[2] === '#') semi += 1;
  else if (m[2] === 'b') semi -= 1;
  const octave = parseInt(m[3], 10);
  return (octave + 1) * 12 + semi;
}

export function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function midiToNoteLabel(midi) {
  const rounded = Math.round(midi);
  const name = NOTE_NAMES_FLAT[((rounded % 12) + 12) % 12];
  const octave = Math.floor(rounded / 12) - 1;
  return `${name}${octave}`;
}

export function scaleDegreeToMidi(degree, scaleSpec = 'F4:major') {
  const num = Number(degree);
  if (!Number.isFinite(num)) return null;
  const [rootStr = 'F4', modeStr = 'major'] = String(scaleSpec).split(':');
  const rootMidi = noteNameToMidi(rootStr) ?? 65; // F4 default
  const intervals = SCALE_INTERVALS[modeStr.toLowerCase()] || SCALE_INTERVALS.major;
  const len = intervals.length;
  const octaves = Math.floor(num / len);
  const idx = ((num % len) + len) % len;
  return rootMidi + octaves * 12 + intervals[idx];
}

// ─── Recursive Descent Parser for Strudel Mini-Notation ───────────────────────

function tokenize(src) {
  const tokens = [];
  let i = 0;
  const n = src.length;
  while (i < n) {
    const ch = src[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if ('[]<>,*/@'.includes(ch)) {
      tokens.push({ type: ch, value: ch });
      i++;
      continue;
    }
    let start = i;
    while (i < n && !/[\s\[\]<>,*/@]/.test(src[i])) {
      i++;
    }
    tokens.push({ type: 'ATOM', value: src.slice(start, i) });
  }
  return tokens;
}

function parseMiniAst(src) {
  const tokens = tokenize(src);
  let pos = 0;

  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  function parseStack(stopChar) {
    const layers = [parseSeq(stopChar)];
    while (peek() && peek().type === ',') {
      consume();
      layers.push(parseSeq(stopChar));
    }
    if (layers.length === 1) return layers[0];
    return { type: 'stack', items: layers };
  }

  function parseSeq(stopChar) {
    const items = [];
    while (peek() && peek().type !== ',' && peek().type !== stopChar) {
      const node = parseModified();
      if (node) items.push(node);
      else break;
    }
    if (items.length === 0) return { type: 'rest', weight: 1 };
    if (items.length === 1 && items[0].weight === 1) return items[0];
    return { type: 'seq', items, weight: 1 };
  }

  function parseModified() {
    let base = parsePrimary();
    if (!base) return null;
    let weight = 1;
    let repeat = 1;
    let slow = 1;

    while (peek() && (peek().type === '*' || peek().type === '/' || peek().type === '@')) {
      const op = consume().type;
      const numTok = peek();
      if (numTok && numTok.type === 'ATOM') {
        const val = parseFloat(consume().value);
        if (Number.isFinite(val) && val > 0) {
          if (op === '*') repeat *= val;
          else if (op === '/') slow *= val;
          else if (op === '@') weight *= val;
        }
      }
    }

    let node = base;
    if (repeat !== 1) node = { type: 'fast', factor: repeat, child: node, weight: 1 };
    if (slow !== 1) node = { type: 'slow', factor: slow, child: node, weight: 1 };
    node.weight = weight;
    return node;
  }

  function parsePrimary() {
    const tok = peek();
    if (!tok) return null;
    if (tok.type === '[') {
      consume();
      const inner = parseStack(']');
      if (peek() && peek().type === ']') consume();
      return { ...inner, weight: 1 };
    }
    if (tok.type === '<') {
      consume();
      const items = [];
      while (peek() && peek().type !== '>') {
        const item = parseModified();
        if (item) items.push(item);
        else break;
      }
      if (peek() && peek().type === '>') consume();
      return { type: 'alt', items, weight: 1 };
    }
    if (tok.type === 'ATOM') {
      const val = consume().value;
      if (val === '~' || val === '-') return { type: 'rest', weight: 1 };
      return { type: 'atom', value: val, weight: 1 };
    }
    // Skip unexpected closing token safely
    consume();
    return null;
  }

  return parseStack(null);
}

const astCache = new Map();

export function getMiniAst(src) {
  const key = String(src || '').trim();
  if (!key) return { type: 'rest', weight: 1 };
  let ast = astCache.get(key);
  if (!ast) {
    ast = parseMiniAst(key);
    if (astCache.size > 256) astCache.clear();
    astCache.set(key, ast);
  }
  return ast;
}

/**
 * Evaluate a mini-notation pattern for a specific cycle (bar) index.
 * Returns an array of { value, start, end, dur } with start/end in [0, 1).
 */
export function queryMiniPattern(src, cycleIndex) {
  const ast = getMiniAst(src);
  const events = [];

  function evalNode(node, start, end, cyc) {
    if (!node || node.type === 'rest') return;

    if (node.type === 'atom') {
      events.push({
        value: node.value,
        start,
        end,
        dur: Math.max(0.01, end - start),
      });
      return;
    }

    if (node.type === 'stack') {
      for (const layer of node.items) {
        evalNode(layer, start, end, cyc);
      }
      return;
    }

    if (node.type === 'alt') {
      if (!node.items || node.items.length === 0) return;
      // Expand weights inside <...>
      const totalWeight = node.items.reduce((acc, it) => acc + Math.max(1, Math.round(it.weight || 1)), 0);
      const slot = ((Math.floor(cyc) % totalWeight) + totalWeight) % totalWeight;
      let cursor = 0;
      for (const it of node.items) {
        const w = Math.max(1, Math.round(it.weight || 1));
        if (slot < cursor + w) {
          evalNode(it, start, end, Math.floor(cyc / totalWeight));
          return;
        }
        cursor += w;
      }
      return;
    }

    if (node.type === 'seq') {
      const totalWeight = node.items.reduce((acc, it) => acc + (it.weight || 1), 0);
      if (totalWeight <= 0) return;
      const span = end - start;
      let accW = 0;
      for (const it of node.items) {
        const w = it.weight || 1;
        const s = start + (accW / totalWeight) * span;
        const e = start + ((accW + w) / totalWeight) * span;
        evalNode(it, s, e, cyc);
        accW += w;
      }
      return;
    }

    if (node.type === 'fast') {
      const n = Math.max(1, Math.round(node.factor));
      const span = (end - start) / n;
      for (let i = 0; i < n; i++) {
        evalNode(node.child, start + i * span, start + (i + 1) * span, cyc * n + i);
      }
      return;
    }

    if (node.type === 'slow') {
      const factor = Math.max(1, node.factor);
      evalNode(node.child, start, end, Math.floor(cyc / factor));
    }
  }

  evalNode(ast, 0, 1, cycleIndex);
  return events;
}

/**
 * Sample a numeric pattern (like gain("[0.06 ~ 0.035]*4")) at normalized cycle time t in [0, 1).
 */
export function samplePatternNumber(patternOrNum, cycleIndex, t, fallback = 0.5) {
  if (typeof patternOrNum === 'number') return patternOrNum;
  if (!patternOrNum) return fallback;
  const events = queryMiniPattern(patternOrNum, cycleIndex);
  for (const ev of events) {
    if (t >= ev.start - 1e-4 && t < ev.end + 1e-4) {
      const n = parseFloat(ev.value);
      if (Number.isFinite(n)) return n;
    }
  }
  return fallback;
}

/**
 * Apply Strudel .struct("1 ~ ~ 1 ~ ~ 1 ~") gating to a pitch/chord pattern.
 */
export function queryWithStruct(notePattern, structPattern, cycleIndex) {
  const baseEvents = queryMiniPattern(notePattern, cycleIndex);
  if (!structPattern) return baseEvents;
  const maskEvents = queryMiniPattern(structPattern, cycleIndex).filter(
    (ev) => ev.value !== '0' && ev.value !== 'f' && ev.value !== 'false'
  );
  const out = [];
  for (const mask of maskEvents) {
    // Gather every active note in baseEvents overlapping mask.start
    const matched = baseEvents.filter(
      (b) => mask.start >= b.start - 1e-4 && mask.start < b.end + 1e-4
    );
    const chosen = matched.length > 0 ? matched : baseEvents;
    for (const b of chosen) {
      out.push({
        value: b.value,
        start: mask.start,
        end: mask.end,
        dur: mask.dur,
      });
    }
  }
  return out;
}

/**
 * Inverted sawtooth curve over slowBars: 1 at bar 0 -> 0 at bar slowBars.
 */
export function evalIsaw(min, max, slowBars, sectionBar, t = 0) {
  const progress = Math.min(1, Math.max(0, (sectionBar + t) / slowBars));
  return min + (1 - progress) * (max - min);
}
