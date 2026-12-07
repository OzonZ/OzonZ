// Web Audio API Synthesizer, Effects Bus & Lookahead Strudel Scheduler for PINK FIZZ
import { midiToFreq, midiToNoteLabel } from './miniNotation';
import {
  DEFAULT_PATTERNS,
  SECTIONS,
  TOTAL_BARS,
  TRACKS,
  generateBarEvents,
  getSectionAtBar,
} from './songData';

function createNoiseBuffer(ctx, seconds = 2.0) {
  const length = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  return buffer;
}

function createReverbImpulse(ctx, duration = 2.4, decay = 2.6) {
  const sampleRate = ctx.sampleRate;
  const length = Math.floor(sampleRate * duration);
  const impulse = ctx.createBuffer(2, length, sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const channelData = impulse.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      const env = Math.pow(1 - t, decay) * (1 - Math.exp(-i / (sampleRate * 0.015)));
      const white = Math.random() * 2 - 1;
      // Gentle damping lowpass for warm lo-fi room character
      lp = lp * 0.62 + white * 0.38;
      channelData[i] = lp * env;
    }
  }
  return impulse;
}

export class CycletronAudioEngine {
  constructor() {
    this.ctx = null;
    this.noiseBuffer = null;

    // Master & FX nodes
    this.dryBus = null;
    this.reverbSend = null;
    this.reverbWet = null;
    this.delaySend = null;
    this.delayNodeL = null;
    this.delayNodeR = null;
    this.delayFeedback = null;
    this.delayWet = null;
    this.chorusSend = null;
    this.masterFilter = null;
    this.compressor = null;
    this.masterGain = null;
    this.analyser = null;

    // Analysis buffers
    this.freqData = null;
    this.timeData = null;
    this.low = 0;
    this.mid = 0;
    this.high = 0;
    this.prevLow = 0;
    this.prevMid = 0;
    this.prevHigh = 0;
    this.peakLevel = 0;

    // Transport & scheduling state
    this.isPlaying = false;
    this.bpm = DEFAULT_PATTERNS.bpm;
    this.volume = 0.9;
    this.config = { ...DEFAULT_PATTERNS };

    // Continuous cycle clock
    this.anchorCycle = 0;
    this.anchorAudioTime = 0;
    this.pausedCycle = 0;
    this.scheduledUpToCycle = 0;
    this.schedulerTimer = null;

    // Section looping & Q launch quantization
    this.loopSectionId = null;
    this.launchQuantum = 0; // 0 = Now, 1, 2, 4 bars
    this.pendingSwap = null; // { targetCycle, apply: fn, label: string }

    // Mixer state (mute/solo)
    this.muted = new Set();
    this.soloed = new Set();

    // Interactive FX Warp state (x: filter 0..1, y: space reverb/delay 0..1)
    this.fxActive = false;
    this.fxX = 1.0;
    this.fxY = 0.35;

    // Visual sync: pending visual fires & live ring buffer
    this.pendingVisualEvents = [];
    this.recentHaps = [];
    this.trackEnergy = Object.fromEntries(TRACKS.map((t) => [t.id, 0]));
    this.activeVoices = 0;
    this.eventListeners = new Set();
    this.stateListeners = new Set();
  }

  initContext() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume();
      }
      return this.ctx;
    }

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const ctx = new AudioCtx();
    this.ctx = ctx;
    this.noiseBuffer = createNoiseBuffer(ctx, 2.5);

    // Master filter (interactive XY Warp!)
    this.masterFilter = ctx.createBiquadFilter();
    this.masterFilter.type = 'lowpass';
    this.masterFilter.frequency.value = 18000;
    this.masterFilter.Q.value = 0.8;

    // Soft glue compressor
    this.compressor = ctx.createDynamicsCompressor();
    this.compressor.threshold.value = -10;
    this.compressor.knee.value = 16;
    this.compressor.ratio.value = 3.2;
    this.compressor.attack.value = 0.008;
    this.compressor.release.value = 0.18;

    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = this.volume;

    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 1024;
    this.analyser.smoothingTimeConstant = 0.76;
    this.freqData = new Uint8Array(this.analyser.frequencyBinCount);
    this.timeData = new Uint8Array(this.analyser.frequencyBinCount);

    // Dry bus
    this.dryBus = ctx.createGain();
    this.dryBus.gain.value = 1.0;
    this.dryBus.connect(this.masterFilter);

    // Warm Stereo Convolution Reverb
    this.reverbSend = ctx.createGain();
    this.reverbSend.gain.value = 1.0;
    const convolver = ctx.createConvolver();
    convolver.buffer = createReverbImpulse(ctx, 2.5, 2.5);
    const revHp = ctx.createBiquadFilter();
    revHp.type = 'highpass';
    revHp.frequency.value = 180;
    this.reverbWet = ctx.createGain();
    this.reverbWet.gain.value = 0.42;

    this.reverbSend.connect(convolver);
    convolver.connect(revHp);
    revHp.connect(this.reverbWet);
    this.reverbWet.connect(this.masterFilter);

    // Dotted-Eighth Stereo Ping-Pong Tape Delay (3/16 cycle = 0.5488s @ 82 BPM)
    this.delaySend = ctx.createGain();
    this.delaySend.gain.value = 1.0;
    const dotted8 = this.getDottedEighthSec();

    this.delayNodeL = ctx.createDelay(2.0);
    this.delayNodeR = ctx.createDelay(2.0);
    this.delayNodeL.delayTime.value = dotted8;
    this.delayNodeR.delayTime.value = dotted8 * 0.992;

    const delayLpL = ctx.createBiquadFilter();
    delayLpL.type = 'lowpass';
    delayLpL.frequency.value = 2600;
    const delayLpR = ctx.createBiquadFilter();
    delayLpR.type = 'lowpass';
    delayLpR.frequency.value = 2400;

    this.delayFeedback = ctx.createGain();
    this.delayFeedback.gain.value = 0.42;

    const panL = ctx.createStereoPanner();
    panL.pan.value = -0.55;
    const panR = ctx.createStereoPanner();
    panR.pan.value = 0.55;

    this.delayWet = ctx.createGain();
    this.delayWet.gain.value = 0.44;

    this.delaySend.connect(this.delayNodeL);
    this.delayNodeL.connect(delayLpL);
    delayLpL.connect(panL);
    panL.connect(this.delayWet);

    delayLpL.connect(this.delayNodeR);
    this.delayNodeR.connect(delayLpR);
    delayLpR.connect(panR);
    panR.connect(this.delayWet);

    delayLpR.connect(this.delayFeedback);
    this.delayFeedback.connect(this.delayNodeL);
    this.delayWet.connect(this.masterFilter);

    // Subtle Warm Stereo Chorus
    this.chorusSend = ctx.createGain();
    this.chorusSend.gain.value = 0.35;
    const chorusDelayL = ctx.createDelay(0.1);
    const chorusDelayR = ctx.createDelay(0.1);
    chorusDelayL.delayTime.value = 0.015;
    chorusDelayR.delayTime.value = 0.021;

    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 0.48;
    const lfoDepthL = ctx.createGain();
    lfoDepthL.gain.value = 0.0038;
    const lfoDepthR = ctx.createGain();
    lfoDepthR.gain.value = -0.0038;
    lfo.connect(lfoDepthL);
    lfo.connect(lfoDepthR);
    lfoDepthL.connect(chorusDelayL.delayTime);
    lfoDepthR.connect(chorusDelayR.delayTime);
    lfo.start();

    const chPanL = ctx.createStereoPanner();
    chPanL.pan.value = -0.65;
    const chPanR = ctx.createStereoPanner();
    chPanR.pan.value = 0.65;
    const chWet = ctx.createGain();
    chWet.gain.value = 0.32;

    this.chorusSend.connect(chorusDelayL);
    this.chorusSend.connect(chorusDelayR);
    chorusDelayL.connect(chPanL);
    chorusDelayR.connect(chPanR);
    chPanL.connect(chWet);
    chPanR.connect(chWet);
    chWet.connect(this.masterFilter);

    // Master chain out
    this.masterFilter.connect(this.compressor);
    this.compressor.connect(this.masterGain);
    this.masterGain.connect(this.analyser);
    this.analyser.connect(ctx.destination);

    return ctx;
  }

  getCycleDurSec() {
    // 1 cycle = 1 bar (4 beats)
    return 240 / this.bpm;
  }

  getDottedEighthSec() {
    return (3 / 16) * this.getCycleDurSec();
  }

  getCurrentCycle() {
    if (!this.isPlaying || !this.ctx) return this.pausedCycle;
    const elapsed = Math.max(0, this.ctx.currentTime - this.anchorAudioTime);
    return this.anchorCycle + elapsed / this.getCycleDurSec();
  }

  getMappedBar(rawCycle) {
    const rawBar = Math.floor(rawCycle);
    if (this.loopSectionId) {
      const sec = SECTIONS.find((s) => s.id === this.loopSectionId);
      if (sec) {
        const offset = ((rawBar - sec.startBar) % sec.bars + sec.bars) % sec.bars;
        return sec.startBar + offset;
      }
    }
    return ((rawBar % TOTAL_BARS) + TOTAL_BARS) % TOTAL_BARS;
  }

  getDisplayPosition() {
    const rawCycle = this.getCurrentCycle();
    const frac = rawCycle - Math.floor(rawCycle);
    const bar = this.getMappedBar(rawCycle);
    const info = getSectionAtBar(bar);
    return {
      rawCycle,
      cycle: bar + frac,
      bar,
      frac,
      beat: Math.floor(frac * 4) + 1,
      section: info.section,
      localBar: info.localBar,
      chordName: info.chordName,
    };
  }

  onEvent(cb) {
    this.eventListeners.add(cb);
    return () => this.eventListeners.delete(cb);
  }

  onStateChange(cb) {
    this.stateListeners.add(cb);
    return () => this.stateListeners.delete(cb);
  }

  emitState() {
    const snap = this.getStateSnapshot();
    for (const cb of this.stateListeners) cb(snap);
  }

  getStateSnapshot() {
    const pos = this.getDisplayPosition();
    return {
      isPlaying: this.isPlaying,
      bpm: this.bpm,
      volume: this.volume,
      loopSectionId: this.loopSectionId,
      launchQuantum: this.launchQuantum,
      pendingSwapLabel: this.pendingSwap ? this.pendingSwap.label : null,
      pendingSwapCyclesLeft: this.pendingSwap
        ? Math.max(0, this.pendingSwap.targetCycle - this.getCurrentCycle())
        : 0,
      muted: Array.from(this.muted),
      soloed: Array.from(this.soloed),
      sectionId: pos.section.id,
      bar: pos.bar,
      chordName: pos.chordName,
    };
  }

  // ─── Transport Controls ────────────────────────────────────────────────────

  async play() {
    const ctx = this.initContext();
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    if (this.isPlaying) return;

    this.isPlaying = true;
    this.anchorCycle = this.pausedCycle;
    this.anchorAudioTime = ctx.currentTime + 0.04;
    this.scheduledUpToCycle = this.anchorCycle;

    if (this.schedulerTimer) clearInterval(this.schedulerTimer);
    this.schedulerTimer = setInterval(() => this.scheduleTick(), 25);
    this.scheduleTick();
    this.emitState();
  }

  pause() {
    if (!this.isPlaying) return;
    this.pausedCycle = this.getCurrentCycle();
    this.isPlaying = false;
    if (this.schedulerTimer) {
      clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    this.pendingVisualEvents.length = 0;
    this.emitState();
  }

  async togglePlay() {
    if (this.isPlaying) this.pause();
    else await this.play();
  }

  stop() {
    this.isPlaying = false;
    this.pausedCycle = 0;
    this.anchorCycle = 0;
    this.scheduledUpToCycle = 0;
    this.pendingSwap = null;
    this.pendingVisualEvents.length = 0;
    if (this.schedulerTimer) {
      clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    this.emitState();
  }

  seekToBar(targetBar, quantize = false) {
    const clamped = ((Math.floor(targetBar) % TOTAL_BARS) + TOTAL_BARS) % TOTAL_BARS;
    const apply = () => {
      if (this.isPlaying && this.ctx) {
        this.anchorCycle = clamped;
        this.anchorAudioTime = this.ctx.currentTime + 0.03;
        this.scheduledUpToCycle = clamped;
        this.pendingVisualEvents.length = 0;
      } else {
        this.pausedCycle = clamped;
      }
      this.emitState();
    };
    if (quantize && this.isPlaying && this.launchQuantum > 0) {
      this.parkSwap(apply, `JUMP → BAR ${clamped + 1}`);
    } else {
      apply();
    }
  }

  skipBars(delta) {
    const pos = this.getDisplayPosition();
    this.seekToBar(pos.bar + delta, false);
  }

  setLoopSection(sectionId) {
    this.loopSectionId = this.loopSectionId === sectionId ? null : sectionId;
    if (this.loopSectionId) {
      const sec = SECTIONS.find((s) => s.id === this.loopSectionId);
      if (sec) {
        const pos = this.getDisplayPosition();
        if (pos.bar < sec.startBar || pos.bar >= sec.startBar + sec.bars) {
          this.seekToBar(sec.startBar, false);
        }
      }
    }
    this.emitState();
  }

  setBpm(newBpm) {
    const clamped = Math.min(200, Math.max(40, Math.round(newBpm)));
    if (clamped === this.bpm) return;
    if (this.isPlaying && this.ctx) {
      const cur = this.getCurrentCycle();
      this.anchorCycle = cur;
      this.anchorAudioTime = this.ctx.currentTime;
    }
    this.bpm = clamped;
    if (this.ctx && this.delayNodeL && this.delayNodeR) {
      const d8 = this.getDottedEighthSec();
      this.delayNodeL.delayTime.setTargetAtTime(d8, this.ctx.currentTime, 0.06);
      this.delayNodeR.delayTime.setTargetAtTime(d8 * 0.992, this.ctx.currentTime, 0.06);
    }
    this.emitState();
  }

  setVolume(val) {
    this.volume = Math.min(1.5, Math.max(0, val));
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.03);
    }
    this.emitState();
  }

  cycleLaunchQuantum() {
    const steps = [0, 1, 2, 4];
    const idx = steps.indexOf(this.launchQuantum);
    this.launchQuantum = steps[(idx + 1) % steps.length];
    if (this.launchQuantum === 0 && this.pendingSwap) {
      const swap = this.pendingSwap;
      this.pendingSwap = null;
      swap.apply();
    }
    this.emitState();
  }

  parkSwap(applyFn, label = 'EVAL') {
    const cur = this.getCurrentCycle();
    const q = this.launchQuantum;
    const nextBoundary = Math.ceil((cur + 0.04) / q) * q;
    this.pendingSwap = { targetCycle: nextBoundary, apply: applyFn, label };
    this.emitState();
  }

  applyPatternConfig(newCfg) {
    const doApply = () => {
      this.config = { ...newCfg };
      if (newCfg.bpm && newCfg.bpm !== this.bpm) {
        this.setBpm(newCfg.bpm);
      }
      this.emitState();
    };
    if (this.isPlaying && this.launchQuantum > 0) {
      this.parkSwap(doApply, 'PATTERN');
    } else {
      doApply();
    }
  }

  // ─── Mixer Mute / Solo ─────────────────────────────────────────────────────

  toggleMute(trackId) {
    const apply = () => {
      if (this.muted.has(trackId)) this.muted.delete(trackId);
      else this.muted.add(trackId);
      this.emitState();
    };
    if (this.isPlaying && this.launchQuantum > 0) {
      this.parkSwap(apply, `MUTE ${trackId.toUpperCase()}`);
    } else {
      apply();
    }
  }

  toggleSolo(trackId) {
    const apply = () => {
      if (this.soloed.has(trackId)) this.soloed.delete(trackId);
      else this.soloed.add(trackId);
      this.emitState();
    };
    if (this.isPlaying && this.launchQuantum > 0) {
      this.parkSwap(apply, `SOLO ${trackId.toUpperCase()}`);
    } else {
      apply();
    }
  }

  clearMixer() {
    this.muted.clear();
    this.soloed.clear();
    this.emitState();
  }

  isTrackAudible(trackId) {
    if (this.soloed.size > 0) return this.soloed.has(trackId);
    return !this.muted.has(trackId);
  }

  // ─── Interactive XY FX Warp (Kaoss-Pad Style Filter + Space) ───────────────

  setFxWarp(active, normX = 1.0, normY = 0.35) {
    this.fxActive = active;
    this.fxX = Math.min(1, Math.max(0, normX));
    this.fxY = Math.min(1, Math.max(0, normY));
    if (!this.ctx || !this.masterFilter) return;
    const now = this.ctx.currentTime;
    if (active) {
      // Logarithmic filter cutoff 260 Hz -> 16000 Hz
      const cutoff = 260 * Math.pow(16000 / 260, this.fxX);
      const q = 0.8 + (1 - this.fxX) * 4.5;
      this.masterFilter.frequency.setTargetAtTime(cutoff, now, 0.035);
      this.masterFilter.Q.setTargetAtTime(q, now, 0.04);
      // Y controls space shimmer (reverb wet & delay feedback)
      if (this.reverbWet) {
        this.reverbWet.gain.setTargetAtTime(0.32 + this.fxY * 0.85, now, 0.05);
      }
      if (this.delayFeedback) {
        this.delayFeedback.gain.setTargetAtTime(0.35 + this.fxY * 0.42, now, 0.05);
      }
    } else {
      this.masterFilter.frequency.setTargetAtTime(18000, now, 0.14);
      this.masterFilter.Q.setTargetAtTime(0.8, now, 0.12);
      if (this.reverbWet) this.reverbWet.gain.setTargetAtTime(0.42, now, 0.16);
      if (this.delayFeedback) this.delayFeedback.gain.setTargetAtTime(0.42, now, 0.16);
    }
  }

  // ─── Lookahead Scheduler ───────────────────────────────────────────────────

  scheduleTick() {
    if (!this.isPlaying || !this.ctx) return;

    const cycleDur = this.getCycleDurSec();
    const lookaheadCycles = 0.15 / cycleDur;
    const nowCycle = this.getCurrentCycle();
    const targetCycle = nowCycle + lookaheadCycles;

    // Apply parked Q-quantized swap right when reaching boundary
    if (this.pendingSwap && targetCycle >= this.pendingSwap.targetCycle) {
      const swap = this.pendingSwap;
      this.pendingSwap = null;
      swap.apply();
    }

    const fromCycle = Math.max(this.scheduledUpToCycle, nowCycle - 0.01);
    if (targetCycle <= fromCycle) return;

    const startBarFloor = Math.floor(fromCycle);
    const endBarFloor = Math.floor(targetCycle);

    for (let rawBar = startBarFloor; rawBar <= endBarFloor; rawBar++) {
      const mappedBar = this.getMappedBar(rawBar);
      const barEvents = generateBarEvents(mappedBar, this.config);

      for (const ev of barEvents) {
        const evCycle = rawBar + ev.start;
        if (evCycle >= fromCycle && evCycle < targetCycle) {
          if (!this.isTrackAudible(ev.track)) continue;
          const audioTime = this.anchorAudioTime + (evCycle - this.anchorCycle) * cycleDur;
          if (audioTime < this.ctx.currentTime - 0.02) continue;
          const safeTime = Math.max(this.ctx.currentTime + 0.005, audioTime);
          this.triggerEvent(ev, safeTime, cycleDur);

          this.pendingVisualEvents.push({
            ...ev,
            audioTime: safeTime,
            cycle: evCycle,
            bar: mappedBar,
            fired: false,
          });
        }
      }
    }

    this.scheduledUpToCycle = targetCycle;
  }

  // ─── Frame Analysis & Sync (called at 60fps from visualizer RAF loop) ──────

  sampleFrame(dt) {
    // 1. Fire any audio-synced visual haps whose audioTime has arrived
    const nowAudio = this.ctx ? this.ctx.currentTime : 0;
    const firedNow = [];
    if (this.pendingVisualEvents.length > 0) {
      let keepIdx = 0;
      for (let i = 0; i < this.pendingVisualEvents.length; i++) {
        const item = this.pendingVisualEvents[i];
        if (nowAudio >= item.audioTime - 0.008) {
          firedNow.push(item);
          this.trackEnergy[item.track] = Math.min(1, (this.trackEnergy[item.track] || 0) + 0.65 + item.gain * 0.7);
          this.recentHaps.push({ ...item, wallTime: performance.now() });
          for (const cb of this.eventListeners) cb(item);
        } else {
          this.pendingVisualEvents[keepIdx++] = item;
        }
      }
      this.pendingVisualEvents.length = keepIdx;
    }

    // Trim recentHaps older than 6 seconds
    const cutoffWall = performance.now() - 6000;
    while (this.recentHaps.length > 0 && this.recentHaps[0].wallTime < cutoffWall) {
      this.recentHaps.shift();
    }

    // Decay per-track meters smoothly
    const decay = Math.exp(-dt * 5.2);
    for (const t of TRACKS) {
      this.trackEnergy[t.id] = (this.trackEnergy[t.id] || 0) * decay;
    }

    // 2. Compute live FFT bands + oscilloscope waveform
    let low = 0;
    let mid = 0;
    let high = 0;
    let peak = 0;

    if (this.analyser && this.freqData && this.timeData) {
      this.analyser.getByteFrequencyData(this.freqData);
      this.analyser.getByteTimeDomainData(this.timeData);

      const n = this.freqData.length;
      const lowEnd = Math.max(4, Math.floor(n * 0.06));
      const midEnd = Math.max(lowEnd + 4, Math.floor(n * 0.28));
      const highEnd = Math.floor(n * 0.72);

      let sumL = 0;
      for (let i = 1; i < lowEnd; i++) sumL += this.freqData[i];
      low = sumL / ((lowEnd - 1) * 255);

      let sumM = 0;
      for (let i = lowEnd; i < midEnd; i++) sumM += this.freqData[i];
      mid = sumM / ((midEnd - lowEnd) * 255);

      let sumH = 0;
      for (let i = midEnd; i < highEnd; i++) sumH += this.freqData[i];
      high = sumH / ((highEnd - midEnd) * 255);

      for (let i = 0; i < this.timeData.length; i += 4) {
        const amp = Math.abs(this.timeData[i] - 128) / 128;
        if (amp > peak) peak = amp;
      }
    }

    // Smooth energy curves
    const smooth = 1 - Math.exp(-dt * 18);
    this.low += (low - this.low) * smooth;
    this.mid += (mid - this.mid) * smooth;
    this.high += (high - this.high) * smooth;
    this.peakLevel += (peak - this.peakLevel) * smooth;

    const kickHit = this.low - this.prevLow > 0.055 && this.low > 0.22;
    const snareHit = this.mid - this.prevMid > 0.055 && this.mid > 0.18;
    const hatHit = this.high - this.prevHigh > 0.035 && this.high > 0.12;
    this.prevLow = this.low;
    this.prevMid = this.mid;
    this.prevHigh = this.high;

    const pos = this.getDisplayPosition();

    return {
      ...pos,
      bpm: this.bpm,
      isPlaying: this.isPlaying,
      low: this.low,
      mid: this.mid,
      high: this.high,
      peak: this.peakLevel,
      kickHit,
      snareHit,
      hatHit,
      freqData: this.freqData,
      timeData: this.timeData,
      firedNow,
      recentHaps: this.recentHaps,
      trackEnergy: this.trackEnergy,
      activeVoices: this.activeVoices,
      fxActive: this.fxActive,
      fxX: this.fxX,
      fxY: this.fxY,
    };
  }

  // ─── Interactive Note Trigger (Canvas click / Marble bounce / Keyboard) ───

  playInteractiveNote(midi, { brightness = 0.55, pan = 0.5, gain = 0.26, style = 'chime' } = {}) {
    const ctx = this.initContext();
    const now = ctx.currentTime + 0.004;
    const freq = midiToFreq(midi);

    if (style === 'bell' || brightness > 0.65) {
      this.synthBell(freq, now, {
        gain: gain * 0.9,
        lpf: 2600 + brightness * 3800,
        pan,
        delay: 0.38,
        room: 0.58,
        decay: 0.48,
        release: 0.5,
      });
    } else {
      this.synthFMKeys(freq, now, 0.55, {
        gain: gain * 1.15,
        lpf: 1500 + brightness * 2800,
        pan,
        fmratio: 1,
        fmindex: 0.7 + brightness * 0.9,
        attack: 0.008,
        decay: 0.65,
        sustain: 0.08,
        release: 0.55,
        chorus: 0.35,
        room: 0.52,
        delay: 0.28,
      });
    }

    const ev = {
      track: style === 'bell' || brightness > 0.65 ? 'bells' : 'melody',
      voice: 'interactive',
      midi,
      label: midiToNoteLabel(midi),
      start: 0,
      dur: 0.25,
      gain,
      pan,
      interactive: true,
      wallTime: performance.now(),
    };
    this.trackEnergy[ev.track] = Math.min(1, (this.trackEnergy[ev.track] || 0) + 0.75);
    this.recentHaps.push(ev);
    for (const cb of this.eventListeners) cb(ev);
    return ev;
  }

  // ─── Voice Routing ─────────────────────────────────────────────────────────

  triggerEvent(ev, time, cycleDur) {
    const durSec = Math.max(0.06, ev.dur * cycleDur);
    if (ev.voice === 'fm') {
      this.synthFMKeys(midiToFreq(ev.midi), time, durSec, ev);
    } else if (ev.voice === 'bass') {
      this.synthBass(midiToFreq(ev.midi), time, durSec, ev);
    } else if (ev.voice === 'pad') {
      this.synthPad(midiToFreq(ev.midi), time, durSec, ev);
    } else if (ev.voice === 'pluck') {
      this.synthPluck(midiToFreq(ev.midi), time, ev);
    } else if (ev.voice === 'bell') {
      this.synthBell(midiToFreq(ev.midi), time, ev);
    } else if (ev.voice === 'bd') {
      this.synthKick(time, ev);
    } else if (ev.voice === 'sd') {
      this.synthSnare(time, ev);
    } else if (ev.voice === 'rs') {
      this.synthRim(time, ev);
    } else if (ev.voice === 'hh') {
      this.synthHat(time, ev);
    } else if (ev.voice === 'crackle') {
      this.synthCrackle(time, ev);
    }
  }

  routeToBuses(node, panVal = 0.5, { room = 0, delay = 0, chorus = 0 } = {}) {
    const ctx = this.ctx;
    const panner = ctx.createStereoPanner();
    panner.pan.value = Math.max(-0.9, Math.min(0.9, (panVal - 0.5) * 1.6));
    node.connect(panner);
    panner.connect(this.dryBus);

    if (room > 0.01 && this.reverbSend) {
      const g = ctx.createGain();
      g.gain.value = room;
      panner.connect(g);
      g.connect(this.reverbSend);
    }
    if (delay > 0.01 && this.delaySend) {
      const g = ctx.createGain();
      g.gain.value = delay;
      panner.connect(g);
      g.connect(this.delaySend);
    }
    if (chorus > 0.01 && this.chorusSend) {
      const g = ctx.createGain();
      g.gain.value = chorus;
      panner.connect(g);
      g.connect(this.chorusSend);
    }
  }

  trackVoice(osc, stopTime) {
    this.activeVoices++;
    osc.onended = () => {
      this.activeVoices = Math.max(0, this.activeVoices - 1);
    };
    osc.stop(stopTime);
  }

  // 1. Warm FM Electric Piano (Rhodes)
  synthFMKeys(freq, time, durSec, ev) {
    const ctx = this.ctx;
    const atk = ev.attack ?? 0.02;
    const dec = ev.decay ?? 1.0;
    const sus = ev.sustain ?? 0.14;
    const rel = ev.release ?? 0.9;
    const gainVal = (ev.gain ?? 0.2) * 0.42;

    const carrier = ctx.createOscillator();
    carrier.type = 'sine';
    carrier.frequency.setValueAtTime(freq, time);

    const mod = ctx.createOscillator();
    mod.type = 'sine';
    mod.frequency.setValueAtTime(freq * (ev.fmratio ?? 1), time);

    const modGain = ctx.createGain();
    const idx = ev.fmindex ?? 0.9;
    modGain.gain.setValueAtTime(freq * idx * 1.15, time);
    modGain.gain.exponentialRampToValueAtTime(Math.max(1, freq * idx * 0.22), time + Math.min(dec, 0.7));

    const lpf = ctx.createBiquadFilter();
    lpf.type = 'lowpass';
    lpf.frequency.setValueAtTime(ev.lpf ?? 2200, time);
    lpf.Q.value = 0.7;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(gainVal, time + atk);
    const noteOff = time + Math.max(atk + 0.15, Math.min(durSec, 1.5));
    env.gain.exponentialRampToValueAtTime(Math.max(0.0008, gainVal * Math.max(0.08, sus)), noteOff);
    env.gain.exponentialRampToValueAtTime(0.0001, noteOff + rel);

    mod.connect(modGain);
    modGain.connect(carrier.frequency);
    carrier.connect(lpf);
    lpf.connect(env);

    this.routeToBuses(env, ev.pan ?? 0.45, {
      room: ev.room ?? 0.45,
      chorus: ev.chorus ?? 0.3,
      delay: ev.delay ?? 0,
    });

    const end = noteOff + rel + 0.05;
    mod.start(time);
    carrier.start(time);
    mod.stop(end);
    this.trackVoice(carrier, end);
  }

  // 2. Soft Upright Triangle Bass
  synthBass(freq, time, durSec, ev) {
    const ctx = this.ctx;
    const atk = ev.attack ?? 0.01;
    const dec = ev.decay ?? 0.4;
    const sus = ev.sustain ?? 0.3;
    const rel = ev.release ?? 0.22;
    const gainVal = (ev.gain ?? 0.45) * 0.72;

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, time);

    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(freq, time);
    const subGain = ctx.createGain();
    subGain.gain.value = 0.42;

    const lpf = ctx.createBiquadFilter();
    lpf.type = 'lowpass';
    lpf.frequency.setValueAtTime(ev.lpf ?? 650, time);
    lpf.Q.value = 1.1;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(gainVal, time + atk);
    const holdEnd = time + Math.max(0.24, Math.min(durSec * 1.6, 0.85));
    env.gain.exponentialRampToValueAtTime(Math.max(0.001, gainVal * sus), time + atk + dec);
    env.gain.setValueAtTime(Math.max(0.001, gainVal * sus), holdEnd);
    env.gain.exponentialRampToValueAtTime(0.0001, holdEnd + rel);

    osc.connect(lpf);
    sub.connect(subGain);
    subGain.connect(lpf);
    lpf.connect(env);

    this.routeToBuses(env, ev.pan ?? 0.5, { room: 0.08 });

    const end = holdEnd + rel + 0.05;
    osc.start(time);
    sub.start(time);
    sub.stop(end);
    this.trackVoice(osc, end);
  }

  // 3. Airy Detuned Strings Pad (wt_pad)
  synthPad(freq, time, durSec, ev) {
    const ctx = this.ctx;
    const atk = ev.attack ?? 0.6;
    const rel = ev.release ?? 1.2;
    const gainVal = (ev.gain ?? 0.1) * 0.28;

    const osc1 = ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc1.frequency.setValueAtTime(freq, time);
    osc1.detune.value = -7;

    const osc2 = ctx.createOscillator();
    osc2.type = 'sawtooth';
    osc2.frequency.setValueAtTime(freq, time);
    osc2.detune.value = 7;

    const osc3 = ctx.createOscillator();
    osc3.type = 'triangle';
    osc3.frequency.setValueAtTime(freq * 2, time);
    const octGain = ctx.createGain();
    octGain.gain.value = 0.16;

    const lpf = ctx.createBiquadFilter();
    lpf.type = 'lowpass';
    lpf.frequency.setValueAtTime(ev.lpf ?? 1300, time);
    lpf.Q.value = 0.9;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(gainVal, time + atk);
    const holdEnd = time + Math.max(atk + 0.3, durSec);
    env.gain.setValueAtTime(gainVal * 0.85, holdEnd);
    env.gain.exponentialRampToValueAtTime(0.0001, holdEnd + rel);

    osc1.connect(lpf);
    osc2.connect(lpf);
    osc3.connect(octGain);
    octGain.connect(lpf);
    lpf.connect(env);

    this.routeToBuses(env, ev.pan ?? 0.5, {
      room: ev.room ?? 0.55,
      chorus: ev.chorus ?? 0.4,
    });

    const end = holdEnd + rel + 0.06;
    osc1.start(time);
    osc2.start(time);
    osc3.start(time);
    osc2.stop(end);
    osc3.stop(end);
    this.trackVoice(osc1, end);
  }

  // 4. Gentle Plucked Melody (triangle + dotted-8th delay)
  synthPluck(freq, time, ev) {
    const ctx = this.ctx;
    const atk = ev.attack ?? 0.01;
    const dec = ev.decay ?? 0.32;
    const rel = ev.release ?? 0.3;
    const gainVal = (ev.gain ?? 0.22) * 0.72;

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, time);

    const overtone = ctx.createOscillator();
    overtone.type = 'sine';
    overtone.frequency.setValueAtTime(freq * 2, time);
    const otGain = ctx.createGain();
    otGain.gain.setValueAtTime(0.18, time);
    otGain.gain.exponentialRampToValueAtTime(0.001, time + 0.14);

    const lpf = ctx.createBiquadFilter();
    lpf.type = 'lowpass';
    lpf.frequency.setValueAtTime(ev.lpf ?? 3000, time);
    lpf.Q.value = 0.8;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(gainVal, time + atk);
    env.gain.exponentialRampToValueAtTime(0.0001, time + atk + dec + rel);

    osc.connect(lpf);
    overtone.connect(otGain);
    otGain.connect(lpf);
    lpf.connect(env);

    this.routeToBuses(env, ev.pan ?? 0.6, {
      delay: ev.delay ?? 0.32,
      room: ev.room ?? 0.42,
    });

    const end = time + atk + dec + rel + 0.05;
    osc.start(time);
    overtone.start(time);
    overtone.stop(end);
    this.trackVoice(osc, end);
  }

  // 5. Sparkling High Bells
  synthBell(freq, time, ev) {
    const ctx = this.ctx;
    const atk = ev.attack ?? 0.005;
    const dec = ev.decay ?? 0.45;
    const rel = ev.release ?? 0.5;
    const gainVal = (ev.gain ?? 0.13) * 0.75;

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, time);

    const shimmer = ctx.createOscillator();
    shimmer.type = 'sine';
    shimmer.frequency.setValueAtTime(freq * 2.756, time);
    const shGain = ctx.createGain();
    shGain.gain.setValueAtTime(0.14, time);
    shGain.gain.exponentialRampToValueAtTime(0.0005, time + 0.22);

    const lpf = ctx.createBiquadFilter();
    lpf.type = 'lowpass';
    lpf.frequency.setValueAtTime(ev.lpf ?? 4200, time);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(gainVal, time + atk);
    env.gain.exponentialRampToValueAtTime(0.0001, time + atk + dec + rel);

    osc.connect(lpf);
    shimmer.connect(shGain);
    shGain.connect(lpf);
    lpf.connect(env);

    this.routeToBuses(env, ev.pan ?? 0.68, {
      delay: ev.delay ?? 0.4,
      room: ev.room ?? 0.55,
    });

    const end = time + atk + dec + rel + 0.05;
    osc.start(time);
    shimmer.start(time);
    shimmer.stop(end);
    this.trackVoice(osc, end);
  }

  // 6. Warm Lo-Fi Kick (bd)
  synthKick(time, ev) {
    const ctx = this.ctx;
    const gainVal = (ev.gain ?? 0.55) * 0.92;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(142, time);
    osc.frequency.exponentialRampToValueAtTime(48, time + 0.058);
    osc.frequency.exponentialRampToValueAtTime(38, time + 0.24);

    const lpf = ctx.createBiquadFilter();
    lpf.type = 'lowpass';
    lpf.frequency.setValueAtTime(ev.lpf || 650, time);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.001, time);
    env.gain.linearRampToValueAtTime(gainVal, time + 0.005);
    env.gain.exponentialRampToValueAtTime(0.0001, time + 0.28);

    osc.connect(lpf);
    lpf.connect(env);
    this.routeToBuses(env, ev.pan ?? 0.5, { room: 0.04 });

    osc.start(time);
    this.trackVoice(osc, time + 0.3);
  }

  // 7. Lo-Fi Snare (sd)
  synthSnare(time, ev) {
    const ctx = this.ctx;
    const gainVal = (ev.gain ?? 0.32) * 0.78;

    // Noise snap
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(750, time);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(ev.lpf || 3800, time);

    const nEnv = ctx.createGain();
    nEnv.gain.setValueAtTime(gainVal * 0.72, time);
    nEnv.gain.exponentialRampToValueAtTime(0.0001, time + 0.16);

    noise.connect(hp);
    hp.connect(lp);
    lp.connect(nEnv);
    this.routeToBuses(nEnv, ev.pan ?? 0.5, { room: ev.room ?? 0.28 });

    // Shell body
    const body = ctx.createOscillator();
    body.type = 'triangle';
    body.frequency.setValueAtTime(195, time);
    body.frequency.exponentialRampToValueAtTime(125, time + 0.075);
    const bEnv = ctx.createGain();
    bEnv.gain.setValueAtTime(gainVal * 0.45, time);
    bEnv.gain.exponentialRampToValueAtTime(0.0001, time + 0.1);
    body.connect(bEnv);
    this.routeToBuses(bEnv, ev.pan ?? 0.5, { room: (ev.room ?? 0.28) * 0.5 });

    noise.start(time, Math.random() * 1.2, 0.2);
    body.start(time);
    this.trackVoice(body, time + 0.12);
  }

  // 8. Woody Rimshot (rs)
  synthRim(time, ev) {
    const ctx = this.ctx;
    const gainVal = (ev.gain ?? 0.16) * 0.85;

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(480, time);
    osc.frequency.exponentialRampToValueAtTime(340, time + 0.025);

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1250, time);
    bp.Q.value = 3.2;

    const env = ctx.createGain();
    env.gain.setValueAtTime(gainVal, time);
    env.gain.exponentialRampToValueAtTime(0.0001, time + 0.045);

    osc.connect(bp);
    bp.connect(env);
    this.routeToBuses(env, ev.pan ?? 0.4, { room: ev.room ?? 0.22 });

    osc.start(time);
    this.trackVoice(osc, time + 0.055);
  }

  // 9. Crisp Shuffled Hi-Hat (hh)
  synthHat(time, ev) {
    const ctx = this.ctx;
    const gainVal = (ev.gain ?? 0.07) * 0.95;

    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(ev.hpf || 5800, time);
    hp.Q.value = 0.7;

    const env = ctx.createGain();
    env.gain.setValueAtTime(gainVal, time);
    env.gain.exponentialRampToValueAtTime(0.0001, time + 0.048);

    noise.connect(hp);
    hp.connect(env);
    this.routeToBuses(env, ev.pan ?? 0.58, { room: 0.08 });

    noise.start(time, Math.random() * 1.5, 0.07);
  }

  // 10. Warm Vinyl Crackle (crackle)
  synthCrackle(time, ev) {
    const ctx = this.ctx;
    const baseGain = (ev.gain ?? 0.14) * 0.16;

    // 2–3 tiny organic micro-dust grains scattered across the beat
    const grains = 2 + Math.floor(Math.random() * 2);
    for (let i = 0; i < grains; i++) {
      const t = time + Math.random() * 0.55;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1800 + Math.random() * 2800, t);
      bp.Q.value = 2.4;

      const env = ctx.createGain();
      const amp = baseGain * (0.35 + Math.random() * 0.9);
      env.gain.setValueAtTime(amp, t);
      env.gain.exponentialRampToValueAtTime(0.0001, t + 0.012 + Math.random() * 0.016);

      src.connect(bp);
      bp.connect(env);
      this.routeToBuses(env, 0.35 + Math.random() * 0.3, { room: 0.1 });

      src.start(t, Math.random() * 1.6, 0.035);
    }
  }
}
