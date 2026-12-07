// Exact song data & live Strudel parser for "PINK FIZZ" (non.strudel)
import {
  evalIsaw,
  midiToNoteLabel,
  noteNameToMidi,
  queryMiniPattern,
  queryWithStruct,
  samplePatternNumber,
  scaleDegreeToMidi,
} from './miniNotation';

export const DEFAULT_STRUDEL_CODE = `// PINK FIZZ — original lo-fi / K-indie R&B piece (non.strudel)
// Mood: sweet, dreamy, a little bittersweet; late-evening playlist energy.
// Tempo: 82 BPM · Key: F major · 1 cycle = 1 bar (≈2.93s)
// Progressions:  A (verse/build/break): Fmaj7 – Am7 – Dm7 – Gm7
//                B (chorus):            Bbmaj7 – Am7 – Gm7 – C7
//
// FORM (72 bars · ~3:31 · loops):
//   intro     8  0:00  vinyl crackle + electric piano, alone
//   verse     8  0:23  + soft bass, light rim & shuffled hats
//   build     8  0:47  + kick & snare, a gentle plucked melody
//   chorus   16  1:10  + airy strings; MelB x2, MelC climbs, MelD lifts
//   break     8  1:57  drums out, piano + strings + high bell notes
//   chorus2  16  2:20  full band + custom drum variations + sparkling bells
//   outro     8  3:07  piano, crackle and fading bell; seamless loop

setbpm(82);

// Hand-written voicings (smooth voice leading, soft mid register)
const keysA = "<[f3,a3,c4,e4] [e3,a3,c4,g4] [d3,a3,c4,f4] [d3,g3,bb3,f4]>";
const keysB = "<[f3,bb3,d4,a4] [e3,a3,c4,g4] [d3,g3,bb3,f4] [e3,g3,bb3,c4]>";

// Bass: root on 1, fifth on 3 (verse) / a little more movement (chorus)
const bassA = "<[f1 ~ ~ ~ ~ c2 ~ ~] [a1 ~ ~ ~ ~ e2 ~ ~] [d2 ~ ~ ~ ~ a1 ~ ~] [g1 ~ ~ ~ ~ d2 ~ ~]>";
const bassB = "<[bb1 ~ ~ bb1 ~ f2 ~ ~] [a1 ~ ~ a1 ~ e2 ~ ~] [g1 ~ ~ g1 ~ d2 ~ ~] [c2 ~ ~ c2 ~ g1 ~ ~] [bb1 ~ ~ bb1 ~ f2 bb1 f2] [f2 ~ ~ a1 ~ ~ f2 f2] [g1 ~ ~ g1 ~ d2 ~ f2] [c2 ~ ~ c2 ~ g1 ~ ~]>";

// Melodies (F4:major): 0=F4 1=G4 2=A4 3=Bb4 4=C5 5=D5 6=E5 7=F5
const melA = "<[~ 2 ~ 4 ~ 2 ~ ~] [~ 4 ~ 6 ~ 4 ~ ~] [~ 5 ~ 4 ~ 2 ~ ~] [~ 4 ~ 3 4 2 1 ~]>";
const bellA = "<[~ ~ ~ ~ 2 ~ ~ ~] [~ ~ ~ ~ 4 ~ ~ ~] [~ ~ ~ ~ 5 ~ ~ ~] [~ ~ ~ ~ 3 ~ ~ ~] [~ ~ ~ ~ 2 ~ ~ ~] [~ ~ ~ ~ 4 ~ ~ ~] [~ ~ ~ ~ 5 ~ ~ ~] [~ ~ ~ ~ 7 ~ ~ ~]>";

// 16-bar chorus melody: MelB x2 (1-8), MelC climbs (9-12), MelD lifts then falls (13-16)
const melChorus = "<[5 ~ 7 ~ 5 ~ 4 ~] [6 ~ 4 ~ 3 ~ 4 ~] [5 ~ 3 ~ 1 ~ ~ ~] [2 ~ 3 ~ 4 ~ ~ ~] [5 ~ 7 ~ 5 ~ 4 ~] [6 ~ 7 ~ 9 ~ 6 ~] [5 ~ ~ 7 8 ~ ~ ~] [2 ~ ~ 3 4 ~ ~ ~] [5 ~ 7 ~ 8 ~ 7 5] [6 ~ 7 ~ 9 8 9 10] [11 ~ 9 ~ 10 ~ 9 ~] [10 ~ 9 ~ 7 ~ 8 ~] [5 ~ 7 ~ 5 ~ 4 ~] [6 ~ 7 ~ 9 ~ 8 7] [8 10 ~ ~ ~ ~ 8 7] [9 11 12 9 ~ ~ ~ ~]>";
const bellChorus = "<[~ ~ ~ ~ 9 ~ 12 ~] [~ ~ ~ ~ 11 ~ 9 ~] [~ ~ ~ ~ 12 ~ 10 ~] [~ ~ ~ ~ 10 ~ 11 ~] [~ ~ ~ ~ 9 ~ 12 ~] [~ ~ ~ ~ 11 ~ 9 ~] [~ ~ ~ ~ 12 ~ 10 ~] [~ ~ ~ ~ 10 ~ 11 ~] ~ ~ ~ ~ ~ ~ ~ ~>";

// Custom chorus2 drum & hat variations
const kickBuild = "<[bd ~ ~ ~ ~ bd ~ ~] [bd ~ ~ ~ ~ ~ bd ~]>";
const kickChorus2 = "<[bd ~ ~ ~ ~ bd ~ ~] [bd ~ ~ bd bd ~ bd ~]>";
const snareFillC2 = "<~ ~ ~ [sd ~ sd sd*2]>";

"<intro@2 verse@2 build@2 chorus@4 break@2 chorus2@4 outro@2>".slow(4).pickRestart({

  // INTRO: only crackle + electric piano
  intro: stack(
    s("crackle*4").gain(0.16),
    note(keysA).s("fm").fmratio(1).fmindex(0.9)
      .lpf(2200).chorus(0.3).room(0.5).gain(0.2).pan(0.45)
  ),

  // VERSE: + bass, + light drums (rim & shuffled hats)
  verse: stack(
    s("crackle*4").gain(0.12),
    note(keysA).s("fm").struct("1 ~ ~ 1 ~ ~ ~ ~").lpf(2200).gain(0.2),
    note(bassA).s("triangle").lpf(600).gain(0.45),
    s("~ rs ~ rs").late(0.01).gain(0.14).pan(0.4),
    s("[hh ~ hh]*4").late(0.008).hpf(6000).gain("[0.06 ~ 0.035]*4").pan(0.58)
  ),

  // BUILD: + kick & snare, + gentle plucked melody
  build: stack(
    s("crackle*4").gain(0.1),
    note(keysA).s("fm").struct("1 ~ ~ 1 ~ ~ ~ ~").lpf(2400).gain(0.2),
    note(bassA).s("triangle").lpf(650).gain(0.46),
    s(kickBuild).lpf(600).gain(0.55),
    s("~ sd ~ sd").late(0.012).lpf(3500).room(0.3).gain(0.3),
    s("[hh ~ hh]*4").late(0.008).hpf(6000).gain("[0.07 ~ 0.04]*4").pan(0.58),
    s("<~ ~ ~ ~ ~ ~ ~ [~ ~ sd sd*2]>").late(0.012).lpf(3500).gain(0.24),
    note(melA).scale("F4:major").s("triangle").lpf(2800).delay(0.3).gain(0.2)
  ),

  // CHORUS: fuller, keys + bass + drums + airy strings + chorus melody
  chorus: stack(
    s("crackle*4").gain(0.08),
    note(keysB).s("fm").struct("1 ~ ~ 1 ~ ~ 1 ~").lpf(2600).gain(0.2),
    note(bassB).s("triangle").lpf(700).gain(0.48),
    s(kickBuild).lpf(650).gain(0.58),
    s("~ sd ~ sd").late(0.012).lpf(3800).room(0.3).gain(0.34),
    s("[hh ~ hh]*4").late(0.008).hpf(6000).gain("[0.09 ~ 0.05]*4").pan(0.58),
    note(keysB).s("wt_pad").attack(0.6).release(1.2).lpf(1300).gain(0.1),
    note(melChorus).scale("F4:major").s("triangle").lpf(3000).delay(0.3).gain(0.22)
  ),

  // BREAK: drums out, breathe
  break: stack(
    s("crackle*4").gain(0.14),
    note(keysA).s("fm").lpf(2000).room(0.55).gain(0.19),
    note(keysA).s("wt_pad").attack(0.8).release(1.5).lpf(1100).gain(0.09),
    note(bellA).scale("F5:major").s("triangle").lpf(4000).delay(0.4).gain(0.13)
  ),

  // CHORUS 2: full energy + double-time hats & snares + sparkling counter-bells
  chorus2: stack(
    s("crackle*4").gain(0.08),
    note(keysB).s("fm").struct("1 ~ ~ 1 ~ ~ 1 ~").lpf(2800).gain(0.2),
    note(bassB).s("triangle").lpf(750).gain(0.5),
    s(kickChorus2).lpf(650).gain(0.6),
    s("~ sd ~ sd").late(0.012).lpf(4000).room(0.3).gain(0.36),
    s("[hh hh]*4, [hh ~ hh]*4, [hh hh]*8").late(0.008).hpf(5000).gain("[0.08 ~ 0.045]*4"),
    s(snareFillC2).late(0.012).lpf(3800).gain(0.24),
    s("[sd sd ~ ~ ~ ~ ~ ~]*2, [sd ~ sd sd]*2").late(0.012).lpf(3800).gain(0.24),
    note(keysB).s("wt_pad").attack(0.6).release(1.2).lpf(1500).gain(0.11),
    note(melChorus).scale("F4:major").s("triangle").lpf(3200).delay(0.3).gain(0.23),
    note(bellChorus).scale("F4:major").s("triangle").lpf(4500).delay(0.3).gain(0.1)
  ),

  // OUTRO: piano, crackle & fading bell — loops seamlessly into intro
  outro: stack(
    s("crackle*4").gain(0.16),
    note(keysA).s("fm").lpf(isaw.range(900, 2200).slow(8)).gain(isaw.range(0.08, 0.2).slow(8)),
    note(bellA).scale("F5:major").s("triangle").lpf(3500).gain(isaw.range(0.02, 0.12).slow(8))
  )
})`;

export const TRACKS = [
  { id: 'keys', name: 'E. Piano', short: 'FM KEYS', color: '#47f6ff', hue: 185, desc: 'Warm FM Rhodes' },
  { id: 'bass', name: 'Bass', short: 'BASS', color: '#9d7cff', hue: 262, desc: 'Soft Triangle Bass' },
  { id: 'drums', name: 'Kick & Snare', short: 'DRUMS', color: '#ff2bd6', hue: 312, desc: 'Lo-Fi Kick · Snare · Rim' },
  { id: 'hats', name: 'Shuffled Hats', short: 'HATS', color: '#f7ff5a', hue: 63, desc: '12/8 Triplet Hats' },
  { id: 'strings', name: 'Airy Strings', short: 'PAD', color: '#ff77b7', hue: 332, desc: 'Detuned Wavetable Pad' },
  { id: 'melody', name: 'Lead Pluck', short: 'MELODY', color: '#52ff9f', hue: 147, desc: 'Dotted-8th Delay Pluck' },
  { id: 'bells', name: 'High Bells', short: 'BELLS', color: '#ffb000', hue: 41, desc: 'Sparkling Counter-Bells' },
  { id: 'crackle', name: 'Vinyl Crackle', short: 'VINYL', color: '#7b8db0', hue: 220, desc: 'Warm Tape Dust' },
];

export const TRACK_BY_ID = Object.fromEntries(TRACKS.map((t) => [t.id, t]));

export const SECTIONS = [
  { id: 'intro', label: 'Intro', bars: 8, startBar: 0, energy: 1, chordSet: 'A', desc: 'Vinyl crackle + warm FM piano' },
  { id: 'verse', label: 'Verse', bars: 8, startBar: 8, energy: 2, chordSet: 'A', desc: '+ upright bass, rim & shuffled hats' },
  { id: 'build', label: 'Build', bars: 8, startBar: 16, energy: 3, chordSet: 'A', desc: '+ kick, snare & gentle melody' },
  { id: 'chorus', label: 'Chorus', bars: 16, startBar: 24, energy: 4, chordSet: 'B', desc: '+ airy strings & soaring 16-bar lead' },
  { id: 'break', label: 'Break', bars: 8, startBar: 40, energy: 2, chordSet: 'A', desc: 'Drums drop out · piano, pad & high bells' },
  { id: 'chorus2', label: 'Chorus II', bars: 16, startBar: 48, energy: 5, chordSet: 'B', desc: 'Full band · double-time grooves & sparkles' },
  { id: 'outro', label: 'Outro', bars: 8, startBar: 64, energy: 1, chordSet: 'A', desc: 'Warm lowpass fade back into intro' },
];

export const TOTAL_BARS = 72;

export const CHORD_LABELS_A = ['Fmaj7', 'Am7', 'Dm7', 'Gm7'];
export const CHORD_LABELS_B = ['Bbmaj7', 'Am7', 'Gm7', 'C7'];

// Interactive F Major playable notes (100% harmonic with every bar of PINK FIZZ!)
export const INTERACTIVE_SCALE = [
  { midi: 65, label: 'F4', key: 'a' },
  { midi: 67, label: 'G4', key: 's' },
  { midi: 69, label: 'A4', key: 'd' },
  { midi: 70, label: 'Bb4', key: 'f' },
  { midi: 72, label: 'C5', key: 'g' },
  { midi: 74, label: 'D5', key: 'h' },
  { midi: 76, label: 'E5', key: 'j' },
  { midi: 77, label: 'F5', key: 'k' },
  { midi: 79, label: 'G5', key: 'l' },
  { midi: 81, label: 'A5', key: ';' },
  { midi: 84, label: 'C6', key: "'" },
];

export const DEFAULT_PATTERNS = {
  bpm: 82,
  keysA: '<[f3,a3,c4,e4] [e3,a3,c4,g4] [d3,a3,c4,f4] [d3,g3,bb3,f4]>',
  keysB: '<[f3,bb3,d4,a4] [e3,a3,c4,g4] [d3,g3,bb3,f4] [e3,g3,bb3,c4]>',
  bassA: '<[f1 ~ ~ ~ ~ c2 ~ ~] [a1 ~ ~ ~ ~ e2 ~ ~] [d2 ~ ~ ~ ~ a1 ~ ~] [g1 ~ ~ ~ ~ d2 ~ ~]>',
  bassB: '<[bb1 ~ ~ bb1 ~ f2 ~ ~] [a1 ~ ~ a1 ~ e2 ~ ~] [g1 ~ ~ g1 ~ d2 ~ ~] [c2 ~ ~ c2 ~ g1 ~ ~] [bb1 ~ ~ bb1 ~ f2 bb1 f2] [f2 ~ ~ a1 ~ ~ f2 f2] [g1 ~ ~ g1 ~ d2 ~ f2] [c2 ~ ~ c2 ~ g1 ~ ~]>',
  melA: '<[~ 2 ~ 4 ~ 2 ~ ~] [~ 4 ~ 6 ~ 4 ~ ~] [~ 5 ~ 4 ~ 2 ~ ~] [~ 4 ~ 3 4 2 1 ~]>',
  bellA: '<[~ ~ ~ ~ 2 ~ ~ ~] [~ ~ ~ ~ 4 ~ ~ ~] [~ ~ ~ ~ 5 ~ ~ ~] [~ ~ ~ ~ 3 ~ ~ ~] [~ ~ ~ ~ 2 ~ ~ ~] [~ ~ ~ ~ 4 ~ ~ ~] [~ ~ ~ ~ 5 ~ ~ ~] [~ ~ ~ ~ 7 ~ ~ ~]>',
  melChorus: '<[5 ~ 7 ~ 5 ~ 4 ~] [6 ~ 4 ~ 3 ~ 4 ~] [5 ~ 3 ~ 1 ~ ~ ~] [2 ~ 3 ~ 4 ~ ~ ~] [5 ~ 7 ~ 5 ~ 4 ~] [6 ~ 7 ~ 9 ~ 6 ~] [5 ~ ~ 7 8 ~ ~ ~] [2 ~ ~ 3 4 ~ ~ ~] [5 ~ 7 ~ 8 ~ 7 5] [6 ~ 7 ~ 9 8 9 10] [11 ~ 9 ~ 10 ~ 9 ~] [10 ~ 9 ~ 7 ~ 8 ~] [5 ~ 7 ~ 5 ~ 4 ~] [6 ~ 7 ~ 9 ~ 8 7] [8 10 ~ ~ ~ ~ 8 7] [9 11 12 9 ~ ~ ~ ~]>',
  bellChorus: '<[~ ~ ~ ~ 9 ~ 12 ~] [~ ~ ~ ~ 11 ~ 9 ~] [~ ~ ~ ~ 12 ~ 10 ~] [~ ~ ~ ~ 10 ~ 11 ~] [~ ~ ~ ~ 9 ~ 12 ~] [~ ~ ~ ~ 11 ~ 9 ~] [~ ~ ~ ~ 12 ~ 10 ~] [~ ~ ~ ~ 10 ~ 11 ~] ~ ~ ~ ~ ~ ~ ~ ~>',
  kickBuild: '<[bd ~ ~ ~ ~ bd ~ ~] [bd ~ ~ ~ ~ ~ bd ~]>',
  kickChorus2: '<[bd ~ ~ ~ ~ bd ~ ~] [bd ~ ~ bd bd ~ bd ~]>',
  snareFillC2: '<~ ~ ~ [sd ~ sd sd*2]>',
};

/**
 * Parse live edits from the Pattern Console so modifying BPM or any const pattern
 * updates playback cleanly in real time.
 */
export function parseStrudelConfig(code) {
  const cfg = { ...DEFAULT_PATTERNS };
  if (!code || typeof code !== 'string') return { config: cfg, warnings: [] };

  const warnings = [];
  const bpmMatch = code.match(/setbpm\(\s*(\d+(?:\.\d+)?)\s*\)/i);
  if (bpmMatch) {
    const val = parseFloat(bpmMatch[1]);
    if (Number.isFinite(val)) cfg.bpm = Math.min(200, Math.max(40, val));
  }

  const varNames = [
    'keysA',
    'keysB',
    'bassA',
    'bassB',
    'melA',
    'bellA',
    'melChorus',
    'bellChorus',
    'kickBuild',
    'kickChorus2',
    'snareFillC2',
  ];

  for (const name of varNames) {
    const re = new RegExp(`(?:const|let|var)\\s+${name}\\s*=\\s*["'\`]([^"'\`]+)["'\`]`);
    const m = code.match(re);
    if (m && m[1].trim()) {
      cfg[name] = m[1].trim();
    }
  }

  return { config: cfg, warnings };
}

export function getSectionAtBar(globalBar) {
  const bar = ((Math.floor(globalBar) % TOTAL_BARS) + TOTAL_BARS) % TOTAL_BARS;
  for (const sec of SECTIONS) {
    if (bar >= sec.startBar && bar < sec.startBar + sec.bars) {
      const localBar = bar - sec.startBar;
      const chordLabels = sec.chordSet === 'B' ? CHORD_LABELS_B : CHORD_LABELS_A;
      return {
        section: sec,
        globalBar: bar,
        localBar,
        chordName: chordLabels[localBar % chordLabels.length],
      };
    }
  }
  return {
    section: SECTIONS[0],
    globalBar: 0,
    localBar: 0,
    chordName: CHORD_LABELS_A[0],
  };
}

/**
 * Compile all musical events (haps) for a single bar index (0..71).
 * Returns array of normalized bar events with start in [0, 1) and full synth params.
 */
export function generateBarEvents(globalBar, cfg = DEFAULT_PATTERNS) {
  const { section, localBar } = getSectionAtBar(globalBar);
  const events = [];

  const pushNotes = (patternStr, opts) => {
    const raw = opts.struct
      ? queryWithStruct(patternStr, opts.struct, localBar)
      : queryMiniPattern(patternStr, localBar);

    for (const ev of raw) {
      const midi = opts.scale
        ? scaleDegreeToMidi(ev.value, opts.scale)
        : noteNameToMidi(ev.value);
      if (midi == null) continue;

      const gain =
        typeof opts.gainFn === 'function'
          ? opts.gainFn(localBar, ev.start)
          : samplePatternNumber(opts.gain, localBar, ev.start, 0.25);

      const lpf =
        typeof opts.lpfFn === 'function'
          ? opts.lpfFn(localBar, ev.start)
          : opts.lpf ?? 2400;

      events.push({
        track: opts.track,
        voice: opts.voice,
        midi,
        label: midiToNoteLabel(midi),
        start: ev.start + (opts.late || 0),
        dur: ev.dur,
        gain,
        lpf,
        hpf: opts.hpf || 0,
        pan: opts.pan ?? 0.5,
        attack: opts.attack,
        decay: opts.decay,
        sustain: opts.sustain,
        release: opts.release,
        fmratio: opts.fmratio,
        fmindex: opts.fmindex,
        room: opts.room || 0,
        delay: opts.delay || 0,
        chorus: opts.chorus || 0,
        sectionId: section.id,
      });
    }
  };

  const pushDrums = (patternStr, opts) => {
    const raw = queryMiniPattern(patternStr, localBar);
    for (const ev of raw) {
      const sound = String(ev.value).toLowerCase();
      if (!['bd', 'sd', 'hh', 'rs', 'crackle'].includes(sound)) continue;
      const gain = samplePatternNumber(opts.gain, localBar, ev.start, 0.25);
      events.push({
        track: opts.track,
        voice: sound,
        midi: null,
        label: sound.toUpperCase(),
        start: ev.start + (opts.late || 0),
        dur: ev.dur,
        gain,
        lpf: opts.lpf || 0,
        hpf: opts.hpf || 0,
        pan: opts.pan ?? 0.5,
        room: opts.room || 0,
        sectionId: section.id,
      });
    }
  };

  if (section.id === 'intro') {
    pushDrums('crackle*4', { track: 'crackle', gain: 0.16 });
    pushNotes(cfg.keysA, {
      track: 'keys', voice: 'fm', fmratio: 1, fmindex: 0.9,
      attack: 0.02, decay: 1.2, sustain: 0.15, release: 1.2,
      lpf: 2200, chorus: 0.3, room: 0.5, gain: 0.22, pan: 0.45,
    });
  } else if (section.id === 'verse') {
    pushDrums('crackle*4', { track: 'crackle', gain: 0.12 });
    pushNotes(cfg.keysA, {
      track: 'keys', voice: 'fm', struct: '1 ~ ~ 1 ~ ~ ~ ~',
      fmratio: 1, fmindex: 0.9,
      attack: 0.02, decay: 0.9, sustain: 0.12, release: 0.8,
      lpf: 2200, chorus: 0.3, room: 0.45, gain: 0.22, pan: 0.45,
    });
    pushNotes(cfg.bassA, {
      track: 'bass', voice: 'bass',
      attack: 0.01, decay: 0.4, sustain: 0.3, release: 0.2,
      lpf: 600, gain: 0.45, pan: 0.5,
    });
    pushDrums('~ rs ~ rs', { track: 'drums', late: 0.01, gain: 0.16, pan: 0.4, room: 0.2 });
    pushDrums('[hh ~ hh]*4', { track: 'hats', late: 0.008, hpf: 6000, gain: '[0.07 ~ 0.04]*4', pan: 0.58 });
  } else if (section.id === 'build') {
    pushDrums('crackle*4', { track: 'crackle', gain: 0.1 });
    pushNotes(cfg.keysA, {
      track: 'keys', voice: 'fm', struct: '1 ~ ~ 1 ~ ~ ~ ~',
      fmratio: 1, fmindex: 0.9,
      attack: 0.02, decay: 0.9, sustain: 0.12, release: 0.8,
      lpf: 2400, chorus: 0.3, room: 0.45, gain: 0.22, pan: 0.45,
    });
    pushNotes(cfg.bassA, {
      track: 'bass', voice: 'bass',
      attack: 0.01, decay: 0.4, sustain: 0.3, release: 0.2,
      lpf: 650, gain: 0.46, pan: 0.5,
    });
    pushDrums(cfg.kickBuild, { track: 'drums', lpf: 600, gain: 0.58, pan: 0.5 });
    pushDrums('~ sd ~ sd', { track: 'drums', late: 0.012, lpf: 3500, room: 0.3, gain: 0.32, pan: 0.5 });
    pushDrums('[hh ~ hh]*4', { track: 'hats', late: 0.008, hpf: 6000, gain: '[0.08 ~ 0.045]*4', pan: 0.58 });
    pushDrums('<~ ~ ~ ~ ~ ~ ~ [~ ~ sd sd*2]>', { track: 'drums', late: 0.012, lpf: 3500, room: 0.25, gain: 0.24, pan: 0.52 });
    pushNotes(cfg.melA, {
      track: 'melody', voice: 'pluck', scale: 'F4:major',
      attack: 0.01, decay: 0.3, sustain: 0.02, release: 0.3,
      lpf: 2800, delay: 0.32, room: 0.4, gain: 0.22, pan: 0.6,
    });
  } else if (section.id === 'chorus') {
    pushDrums('crackle*4', { track: 'crackle', gain: 0.08 });
    pushNotes(cfg.keysB, {
      track: 'keys', voice: 'fm', struct: '1 ~ ~ 1 ~ ~ 1 ~',
      fmratio: 1, fmindex: 0.9,
      attack: 0.02, decay: 0.9, sustain: 0.12, release: 0.8,
      lpf: 2600, chorus: 0.3, room: 0.45, gain: 0.22, pan: 0.45,
    });
    pushNotes(cfg.bassB, {
      track: 'bass', voice: 'bass',
      attack: 0.01, decay: 0.4, sustain: 0.3, release: 0.2,
      lpf: 700, gain: 0.48, pan: 0.5,
    });
    pushDrums(cfg.kickBuild, { track: 'drums', lpf: 650, gain: 0.6, pan: 0.5 });
    pushDrums('~ sd ~ sd', { track: 'drums', late: 0.012, lpf: 3800, room: 0.3, gain: 0.35, pan: 0.5 });
    pushDrums('[hh ~ hh]*4', { track: 'hats', late: 0.008, hpf: 6000, gain: '[0.095 ~ 0.055]*4', pan: 0.58 });
    pushNotes(cfg.keysB, {
      track: 'strings', voice: 'pad',
      attack: 0.6, decay: 0.4, sustain: 0.75, release: 1.2,
      lpf: 1300, chorus: 0.35, room: 0.55, gain: 0.11, pan: 0.5,
    });
    pushNotes(cfg.melChorus, {
      track: 'melody', voice: 'pluck', scale: 'F4:major',
      attack: 0.01, decay: 0.32, sustain: 0.05, release: 0.3,
      lpf: 3000, delay: 0.34, room: 0.4, gain: 0.24, pan: 0.6,
    });
  } else if (section.id === 'break') {
    pushDrums('crackle*4', { track: 'crackle', gain: 0.14 });
    pushNotes(cfg.keysA, {
      track: 'keys', voice: 'fm', fmratio: 1, fmindex: 0.9,
      attack: 0.02, decay: 1.2, sustain: 0.15, release: 1.2,
      lpf: 2000, chorus: 0.3, room: 0.55, gain: 0.2, pan: 0.45,
    });
    pushNotes(cfg.keysA, {
      track: 'strings', voice: 'pad',
      attack: 0.8, decay: 0.4, sustain: 0.7, release: 1.5,
      lpf: 1100, chorus: 0.35, room: 0.6, gain: 0.1, pan: 0.5,
    });
    pushNotes(cfg.bellA, {
      track: 'bells', voice: 'bell', scale: 'F5:major',
      attack: 0.005, decay: 0.5, sustain: 0, release: 0.55,
      lpf: 4200, delay: 0.42, room: 0.55, gain: 0.15, pan: 0.65,
    });
  } else if (section.id === 'chorus2') {
    pushDrums('crackle*4', { track: 'crackle', gain: 0.08 });
    pushNotes(cfg.keysB, {
      track: 'keys', voice: 'fm', struct: '1 ~ ~ 1 ~ ~ 1 ~',
      fmratio: 1, fmindex: 0.9,
      attack: 0.02, decay: 0.9, sustain: 0.12, release: 0.8,
      lpf: 2800, chorus: 0.3, room: 0.45, gain: 0.22, pan: 0.45,
    });
    pushNotes(cfg.bassB, {
      track: 'bass', voice: 'bass',
      attack: 0.01, decay: 0.4, sustain: 0.3, release: 0.2,
      lpf: 750, gain: 0.5, pan: 0.5,
    });
    pushDrums(cfg.kickChorus2, { track: 'drums', lpf: 650, gain: 0.62, pan: 0.5 });
    pushDrums('~ sd ~ sd', { track: 'drums', late: 0.012, lpf: 4000, room: 0.3, gain: 0.36, pan: 0.5 });
    // User's custom layered chorus2 hats & syncopated snares from non.strudel!
    pushDrums('[hh hh]*4', { track: 'hats', late: 0.008, hpf: 5000, gain: '[0.075 ~ 0.04]*4', pan: 0.56 });
    pushDrums('[hh ~ hh]*4', { track: 'hats', late: 0.008, hpf: 5200, gain: '[0.065 ~ 0.035]*4', pan: 0.6 });
    pushDrums('[hh hh]*8', { track: 'hats', late: 0.008, hpf: 5800, gain: '[0.045 ~ 0.025]*4', pan: 0.62 });
    pushDrums(cfg.snareFillC2, { track: 'drums', late: 0.012, lpf: 3800, room: 0.25, gain: 0.24, pan: 0.48 });
    pushDrums('[sd sd ~ ~ ~ ~ ~ ~]*2', { track: 'drums', late: 0.012, lpf: 3600, room: 0.22, gain: 0.17, pan: 0.44 });
    pushDrums('[sd ~ sd sd]*2', { track: 'drums', late: 0.012, lpf: 3800, room: 0.22, gain: 0.17, pan: 0.56 });
    pushNotes(cfg.keysB, {
      track: 'strings', voice: 'pad',
      attack: 0.6, decay: 0.4, sustain: 0.78, release: 1.2,
      lpf: 1500, chorus: 0.35, room: 0.55, gain: 0.12, pan: 0.5,
    });
    pushNotes(cfg.melChorus, {
      track: 'melody', voice: 'pluck', scale: 'F4:major',
      attack: 0.01, decay: 0.32, sustain: 0.05, release: 0.3,
      lpf: 3200, delay: 0.35, room: 0.4, gain: 0.25, pan: 0.6,
    });
    pushNotes(cfg.bellChorus, {
      track: 'bells', voice: 'bell', scale: 'F4:major',
      attack: 0.005, decay: 0.35, sustain: 0, release: 0.42,
      lpf: 4500, delay: 0.34, room: 0.5, gain: 0.12, pan: 0.72,
    });
  } else if (section.id === 'outro') {
    pushDrums('crackle*4', { track: 'crackle', gain: 0.16 });
    pushNotes(cfg.keysA, {
      track: 'keys', voice: 'fm', fmratio: 1, fmindex: 0.9,
      attack: 0.02, decay: 1.2, sustain: 0.15, release: 1.5,
      lpfFn: (bar, t) => evalIsaw(900, 2200, 8, bar, t),
      gainFn: (bar, t) => evalIsaw(0.08, 0.22, 8, bar, t),
      chorus: 0.3, room: 0.6, pan: 0.45,
    });
    pushNotes(cfg.bellA, {
      track: 'bells', voice: 'bell', scale: 'F5:major',
      attack: 0.005, decay: 0.5, sustain: 0, release: 0.6,
      lpf: 3500, delay: 0.45, room: 0.6,
      gainFn: (bar, t) => evalIsaw(0.02, 0.13, 8, bar, t),
      pan: 0.65,
    });
  }

  events.sort((a, b) => a.start - b.start);
  return events;
}
