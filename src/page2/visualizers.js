// 6-Mode Interactive Music-Reactive Visualizers for Cycletron · PINK FIZZ
import { INTERACTIVE_SCALE, TRACK_BY_ID } from './songData';

const TAU = Math.PI * 2;

function beatPulse(phase) {
  const frac = 1 - (phase - Math.floor(phase));
  const sq = frac * frac;
  return sq * sq;
}

export const VISUALIZER_MODES = [
  { id: 'neon-circuit', name: 'NEON CIRCUIT', desc: 'Constellation & cursor arcs' },
  { id: 'marble-drop', name: 'MARBLE DROP', desc: 'Interactive musical physics' },
  { id: 'orbital-core', name: 'ORBITAL CORE', desc: 'Polyrhythmic cycle rings' },
  { id: 'wave-terrain', name: 'WAVE TERRAIN', desc: '3D FFT horizon grid' },
  { id: 'kaleidoscope', name: 'KALEIDOSCOPE', desc: '8-fold harmonic mandala' },
  { id: 'bloom-matrix', name: 'BLOOM MATRIX', desc: 'Note-reactive glyph rain' },
];

export class InteractiveVisualizerStage {
  constructor(canvas, { onMarbleBounce } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.onMarbleBounce = onMarbleBounce || null;

    this.width = 800;
    this.height = 600;
    this.dpr = 1;
    this.modeIndex = 0;
    this.time = 0;

    // Pointer state
    this.pointer = { x: 0.5, y: 0.5, px: 400, py: 300, active: false, down: false };

    // Shared interactive overlays (ripples, sparks, floating note badges)
    this.ripples = [];
    this.sparks = [];
    this.noteBadges = [];

    // Mode 1: Neon Circuit
    this.circuitNodes = [];

    // Mode 2: Marble Drop (interactive physics!)
    this.pegs = [];
    this.marbles = [];

    // Mode 3: Orbital Core
    this.orbitalParticles = [];

    // Mode 4: Wave Terrain
    this.terrainHistory = [];

    // Mode 5: Kaleidoscope
    this.kaleidoPulses = [];

    // Mode 6: Bloom Matrix
    this.matrixCols = [];

    this.resize(800, 600);
  }

  setMode(modeIdOrIndex) {
    if (typeof modeIdOrIndex === 'number') {
      this.modeIndex = ((modeIdOrIndex % VISUALIZER_MODES.length) + VISUALIZER_MODES.length) % VISUALIZER_MODES.length;
    } else {
      const idx = VISUALIZER_MODES.findIndex((m) => m.id === modeIdOrIndex);
      if (idx >= 0) this.modeIndex = idx;
    }
    this.layoutMode();
    return VISUALIZER_MODES[this.modeIndex];
  }

  nextMode(step = 1) {
    return this.setMode(this.modeIndex + step);
  }

  getCurrentMode() {
    return VISUALIZER_MODES[this.modeIndex];
  }

  resize(width, height) {
    if (width < 10 || height < 10) return;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = width;
    this.height = height;
    this.canvas.width = Math.floor(width * this.dpr);
    this.canvas.height = Math.floor(height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.layoutMode();
  }

  layoutMode() {
    const { width: w, height: h } = this;

    // Circuit nodes
    this.circuitNodes = [];
    const count = Math.min(34, Math.max(16, Math.floor(Math.max(w, h) / 38)));
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * TAU;
      const ring = 0.18 + (i % 4) * 0.085;
      const rad = Math.min(w, h) * ring;
      this.circuitNodes.push({
        baseX: w * 0.5 + Math.cos(angle) * rad * 1.25,
        baseY: h * 0.5 + Math.sin(angle) * rad * 0.85,
        x: w * 0.5 + Math.cos(angle) * rad * 1.25,
        y: h * 0.5 + Math.sin(angle) * rad * 0.85,
        phase: (i / count) * TAU,
        hue: i % 2 === 0 ? 185 : 312,
      });
    }

    // Marble Drop pegs
    this.pegs = [];
    const topMargin = 88;
    const bottomMargin = 72;
    const availH = Math.max(120, h - topMargin - bottomMargin);
    const rows = Math.max(5, Math.min(9, Math.floor(availH / 54)));
    const colSpacing = Math.max(58, Math.min(84, w / 12));
    const cols = Math.max(5, Math.floor((w - 80) / colSpacing));
    for (let r = 0; r < rows; r++) {
      const y = topMargin + ((r + 0.5) / rows) * availH;
      const offset = (r % 2) * (colSpacing * 0.5);
      for (let c = 0; c < cols; c++) {
        const x = 40 + offset + ((c + 0.5) / cols) * (w - 80 - colSpacing * 0.5);
        if (x < 34 || x > w - 34) continue;
        const scaleIdx = Math.floor(((x / w) * INTERACTIVE_SCALE.length)) % INTERACTIVE_SCALE.length;
        this.pegs.push({
          x,
          y,
          radius: 4,
          hit: 0,
          midi: INTERACTIVE_SCALE[Math.max(0, scaleIdx)].midi,
          hue: r % 2 === 0 ? 185 : 312,
        });
      }
    }

    // Matrix columns
    const colW = 28;
    const nCols = Math.max(12, Math.floor(w / colW));
    const glyphs = ['F4', 'G4', 'A4', 'Bb', 'C5', 'D5', 'E5', 'F5', 'A5', '♪', '◈', '✦', '◇'];
    this.matrixCols = Array.from({ length: nCols }, (_, i) => ({
      x: (i + 0.5) * (w / nCols),
      y: Math.random() * h,
      speed: 48 + Math.random() * 88,
      hue: i % 3 === 0 ? 312 : i % 3 === 1 ? 185 : 147,
      glyph: glyphs[i % glyphs.length],
      flash: 0,
    }));
  }

  setPointer(px, py, active, down = false) {
    this.pointer.px = px;
    this.pointer.py = py;
    this.pointer.x = this.width > 0 ? Math.min(1, Math.max(0, px / this.width)) : 0.5;
    this.pointer.y = this.height > 0 ? Math.min(1, Math.max(0, py / this.height)) : 0.5;
    this.pointer.active = active;
    this.pointer.down = down;
  }

  // Called when user clicks/plays a note or drops a musical marble
  spawnInteractiveBurst(px, py, { label = '', hue = 312, dropMarble = false, midi = 72 } = {}) {
    this.ripples.push({
      x: px,
      y: py,
      radius: 8,
      maxRadius: 150,
      hue,
      life: 1,
    });
    if (label) {
      this.noteBadges.push({
        x: px,
        y: py - 12,
        vy: -36,
        label,
        hue,
        life: 1,
      });
    }
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * TAU + Math.random() * 0.3;
      const spd = 55 + Math.random() * 140;
      this.sparks.push({
        x: px,
        y: py,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: 1.8 + Math.random() * 2.5,
        hue: i % 2 === 0 ? hue : 185,
        life: 0.75 + Math.random() * 0.4,
      });
    }
    if (dropMarble || this.getCurrentMode().id === 'marble-drop') {
      this.spawnMarble(px, py, hue, 6.2, true, midi);
    }
    if (this.getCurrentMode().id === 'kaleidoscope') {
      this.kaleidoPulses.push({ radius: 18, hue, life: 1, sides: 6 + (midi % 5) });
    }
  }

  spawnMarble(x, y, hue, radius = 5, userOwned = false, midi = 72) {
    this.marbles.push({
      x,
      y,
      vx: (Math.random() - 0.5) * 70,
      vy: userOwned ? 35 : 40 + Math.random() * 40,
      radius,
      hue,
      life: 1,
      cooldown: 0,
      userOwned,
      midi,
      trail: [],
    });
    if (this.marbles.length > 90) {
      this.marbles.splice(0, this.marbles.length - 90);
    }
  }

  ingestMusicalEvents(firedEvents) {
    if (!firedEvents || firedEvents.length === 0) return;
    const modeId = this.getCurrentMode().id;

    for (const ev of firedEvents) {
      const meta = TRACK_BY_ID[ev.track] || { hue: 185 };
      const hue = meta.hue;

      // Spawn subtle stage pulse for melody/bells/kicks
      if (ev.track === 'melody' || ev.track === 'bells') {
        const xNorm = ev.midi ? Math.min(0.88, Math.max(0.12, (ev.midi - 60) / 28)) : Math.random();
        const px = xNorm * this.width;
        const py = (ev.track === 'bells' ? 0.24 : 0.42) * this.height + (Math.random() - 0.5) * 40;
        this.ripples.push({
          x: px,
          y: py,
          radius: 4,
          maxRadius: ev.track === 'bells' ? 110 : 85,
          hue,
          life: 0.85,
        });
      }

      if (modeId === 'marble-drop') {
        if (ev.voice === 'bd') {
          this.spawnMarble(this.width * (0.14 + Math.random() * 0.14), 18, 312, 6.8, false);
        } else if (ev.voice === 'sd' || ev.voice === 'rs') {
          this.spawnMarble(this.width * (0.36 + Math.random() * 0.18), 18, 63, 5.4, false);
        } else if (ev.voice === 'hh' && Math.random() < 0.35) {
          this.spawnMarble(this.width * (0.76 + Math.random() * 0.16), 18, 185, 3.4, false);
        } else if (ev.track === 'melody' || ev.track === 'bells') {
          const xNorm = ev.midi ? Math.min(0.85, Math.max(0.15, (ev.midi - 62) / 26)) : 0.5;
          this.spawnMarble(this.width * xNorm, 20, hue, 5.8, false, ev.midi || 72);
        }
      } else if (modeId === 'kaleidoscope') {
        if (ev.voice === 'bd' || ev.track === 'melody' || ev.track === 'bells') {
          this.kaleidoPulses.push({
            radius: 14,
            hue,
            life: 0.95,
            sides: ev.voice === 'bd' ? 8 : 6,
          });
        }
      } else if (modeId === 'bloom-matrix' && this.matrixCols.length > 0) {
        const idx = ev.midi
          ? ev.midi % this.matrixCols.length
          : Math.floor(Math.random() * this.matrixCols.length);
        const col = this.matrixCols[idx];
        if (col) {
          col.flash = 1;
          col.hue = hue;
          if (ev.label) col.glyph = ev.label;
        }
      }
    }
  }

  // ─── Main Update + Render Loop ─────────────────────────────────────────────

  render(dt, frame) {
    const safeDt = Math.min(0.05, Math.max(0.001, dt));
    this.time += safeDt;
    this.ingestMusicalEvents(frame.firedNow);

    const ctx = this.ctx;
    const { width: w, height: h } = this;

    // Deep cyberpunk-pink-fizz void background with subtle persistence trail
    ctx.fillStyle = frame.isPlaying ? 'rgba(5, 6, 12, 0.26)' : 'rgba(5, 6, 12, 0.38)';
    ctx.fillRect(0, 0, w, h);

    // Soft ambient radial glow tied to bass + chord energy
    const glowRad = Math.max(w, h) * 0.56;
    const bgGrad = ctx.createRadialGradient(w * 0.5, h * 0.5, 10, w * 0.5, h * 0.5, glowRad);
    const bassGlow = 0.07 + frame.low * 0.14;
    const midGlow = 0.04 + frame.mid * 0.08;
    bgGrad.addColorStop(0, `rgba(255, 43, 214, ${bassGlow})`);
    bgGrad.addColorStop(0.45, `rgba(71, 246, 255, ${midGlow})`);
    bgGrad.addColorStop(1, 'rgba(5, 6, 12, 0)');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    const modeId = this.getCurrentMode().id;
    if (modeId === 'neon-circuit') this.drawNeonCircuit(ctx, safeDt, frame);
    else if (modeId === 'marble-drop') this.drawMarbleDrop(ctx, safeDt, frame);
    else if (modeId === 'orbital-core') this.drawOrbitalCore(ctx, safeDt, frame);
    else if (modeId === 'wave-terrain') this.drawWaveTerrain(ctx, safeDt, frame);
    else if (modeId === 'kaleidoscope') this.drawKaleidoscope(ctx, safeDt, frame);
    else if (modeId === 'bloom-matrix') this.drawBloomMatrix(ctx, safeDt, frame);

    // Universal interactive layer (ripples, sparks, note badges, XY FX reticle)
    this.drawInteractiveOverlay(ctx, safeDt, frame);
  }

  // ─── Mode 1: NEON CIRCUIT ──────────────────────────────────────────────────

  drawNeonCircuit(ctx, dt, frame) {
    const { width: w, height: h } = this;
    const cx = w * 0.5;
    const cy = h * 0.5;
    const beat = beatPulse(frame.cycle * 4);
    const bar = beatPulse(frame.cycle);
    const t = this.time;

    // Gentle drift + cursor magnetism
    for (const n of this.circuitNodes) {
      const orbitX = Math.cos(t * 0.55 + n.phase) * (12 + frame.mid * 24);
      const orbitY = Math.sin(t * 0.42 + n.phase * 1.3) * (10 + frame.low * 20);
      let tx = n.baseX + orbitX;
      let ty = n.baseY + orbitY;
      if (this.pointer.active) {
        const dx = this.pointer.px - tx;
        const dy = this.pointer.py - ty;
        const dist = Math.hypot(dx, dy);
        if (dist < 220 && dist > 1) {
          const pull = (1 - dist / 220) * 34;
          tx += (dx / dist) * pull;
          ty += (dy / dist) * pull;
        }
      }
      n.x += (tx - n.x) * Math.min(1, dt * 8);
      n.y += (ty - n.y) * Math.min(1, dt * 8);
    }

    // Connecting filaments
    ctx.lineWidth = 0.9 + beat * 1.3;
    for (let i = 0; i < this.circuitNodes.length; i++) {
      const a = this.circuitNodes[i];
      for (let j = i + 1; j < this.circuitNodes.length; j++) {
        const b = this.circuitNodes[j];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (d < 230 && d > 16) {
          const alpha = (1 - d / 230) * (0.24 + frame.mid * 0.5 + beat * 0.25);
          ctx.strokeStyle = `hsla(${a.hue}, 92%, 68%, ${alpha})`;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
      }

      // Live glowing filaments to cursor
      if (this.pointer.active) {
        const dp = Math.hypot(a.x - this.pointer.px, a.y - this.pointer.py);
        if (dp < 210) {
          ctx.strokeStyle = `hsla(312, 96%, 68%, ${(1 - dp / 210) * 0.65})`;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(this.pointer.px, this.pointer.py);
          ctx.stroke();
        }
      }
    }

    // Pulsing nodes
    for (const n of this.circuitNodes) {
      const localBeat = beatPulse(frame.cycle * 4 + n.phase / TAU);
      const r = 3.2 + localBeat * 6.5 + frame.high * 4;
      ctx.fillStyle = `hsla(${n.hue}, 95%, 70%, ${0.12 + localBeat * 0.22})`;
      ctx.beginPath();
      ctx.arc(n.x, n.y, r * 3.1, 0, TAU);
      ctx.fill();

      ctx.fillStyle = `hsla(${n.hue}, 95%, 80%, ${0.55 + localBeat * 0.45})`;
      ctx.beginPath();
      ctx.arc(n.x, n.y, r, 0, TAU);
      ctx.fill();
    }

    // Center harmonic waveform ring
    if (frame.timeData) {
      const baseR = Math.min(w, h) * (0.15 + frame.low * 0.05);
      ctx.strokeStyle = `hsla(63, 98%, 68%, ${0.42 + beat * 0.4})`;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      const step = 4;
      const len = frame.timeData.length;
      for (let i = 0; i <= len; i += step) {
        const idx = i % len;
        const amp = (frame.timeData[idx] - 128) / 128;
        const ang = (i / len) * TAU;
        const rad = baseR + amp * (42 + frame.mid * 55);
        const x = cx + Math.cos(ang) * rad;
        const y = cy + Math.sin(ang) * rad;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.stroke();
    }

    // Bar downbeat shockwave
    if (bar > 0.03) {
      const rad = Math.min(w, h) * (0.06 + (1 - bar) * 0.56);
      ctx.strokeStyle = `hsla(312, 95%, 66%, ${bar * 0.5})`;
      ctx.lineWidth = 1.5 + bar * 2.5;
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, TAU);
      ctx.stroke();
    }
  }

  // ─── Mode 2: MARBLE DROP (Interactive Acoustic Physics!) ───────────────────

  drawMarbleDrop(ctx, dt, frame) {
    const { width: w, height: h } = this;
    const gravity = 360;
    const bounce = 0.64;

    // Update marbles & peg collisions
    for (let i = this.marbles.length - 1; i >= 0; i--) {
      const m = this.marbles[i];
      m.cooldown = Math.max(0, m.cooldown - dt);
      m.vy += gravity * dt;
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      m.vx *= 0.992;

      m.trail.push({ x: m.x, y: m.y });
      if (m.trail.length > 9) m.trail.shift();

      if (m.x < m.radius) {
        m.x = m.radius;
        m.vx = Math.abs(m.vx) * bounce;
      } else if (m.x > w - m.radius) {
        m.x = w - m.radius;
        m.vx = -Math.abs(m.vx) * bounce;
      }

      if (m.cooldown <= 0) {
        for (const p of this.pegs) {
          const dx = m.x - p.x;
          const dy = m.y - p.y;
          const minDist = m.radius + p.radius;
          const distSq = dx * dx + dy * dy;
          if (distSq < minDist * minDist) {
            const dist = Math.sqrt(distSq) || 0.001;
            const nx = dx / dist;
            const ny = dy / dist;
            m.x = p.x + nx * minDist;
            m.y = p.y + ny * minDist;
            const dot = m.vx * nx + m.vy * ny;
            m.vx = (m.vx - 2 * dot * nx) * bounce + (Math.random() - 0.5) * 48;
            m.vy = (m.vy - 2 * dot * ny) * bounce;
            m.cooldown = 0.055;
            p.hit = 1;

            // Spark burst
            for (let k = 0; k < 5; k++) {
              this.sparks.push({
                x: p.x,
                y: p.y,
                vx: (Math.random() - 0.5) * 110,
                vy: -30 - Math.random() * 80,
                size: 2,
                hue: m.hue,
                life: 0.45,
              });
            }

            // User-dropped marbles ACTUALLY play harmonious notes on peg impact!
            if (m.userOwned && this.onMarbleBounce) {
              this.onMarbleBounce(p.midi, p.x / w, 1 - p.y / h);
            }
            break;
          }
        }
      }

      if (m.y > h - 22) m.life -= dt * 2.4;
      if (m.life <= 0 || m.y > h + 30) {
        this.marbles.splice(i, 1);
      }
    }

    // Render glowing peg field
    for (const p of this.pegs) {
      p.hit *= Math.exp(-dt * 8);
      if (p.hit > 0.04) {
        ctx.fillStyle = `hsla(${p.hue}, 96%, 76%, ${p.hit * 0.45})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius * (3.2 + p.hit * 2.5), 0, TAU);
        ctx.fill();
      }
      ctx.fillStyle = p.hit > 0.1
        ? `hsla(63, 100%, 75%, ${0.65 + p.hit * 0.35})`
        : `hsla(${p.hue}, 70%, 62%, ${0.32 + frame.mid * 0.25})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius + p.hit * 2.2, 0, TAU);
      ctx.fill();
    }

    // Render marbles with luminous trails
    for (const m of this.marbles) {
      if (m.trail.length > 1) {
        ctx.strokeStyle = `hsla(${m.hue}, 96%, 72%, ${0.38 * m.life})`;
        ctx.lineWidth = m.radius * 0.9;
        ctx.lineCap = 'round';
        ctx.beginPath();
        m.trail.forEach((pt, idx) => {
          if (idx === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        });
        ctx.stroke();
      }

      ctx.fillStyle = `hsla(${m.hue}, 95%, 70%, ${0.24 * m.life})`;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.radius * 2.4, 0, TAU);
      ctx.fill();

      ctx.fillStyle = m.userOwned
        ? `hsla(63, 100%, 82%, ${m.life})`
        : `hsla(${m.hue}, 96%, 80%, ${m.life})`;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.radius, 0, TAU);
      ctx.fill();
    }
  }

  // ─── Mode 3: ORBITAL CORE ──────────────────────────────────────────────────

  drawOrbitalCore(ctx, dt, frame) {
    const { width: w, height: h } = this;
    const cx = w * 0.5;
    const cy = h * 0.5;
    const minDim = Math.min(w, h);
    const beat = beatPulse(frame.cycle * 4);
    const bar = beatPulse(frame.cycle);
    const sweep = frame.cycle * TAU - Math.PI * 0.5;

    // Radar sweep line
    const sweepLen = minDim * 0.44;
    const grad = ctx.createLinearGradient(cx, cy, cx + Math.cos(sweep) * sweepLen, cy + Math.sin(sweep) * sweepLen);
    grad.addColorStop(0, 'rgba(71, 246, 255, 0)');
    grad.addColorStop(1, 'rgba(71, 246, 255, 0.45)');
    ctx.strokeStyle = grad;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(sweep) * sweepLen, cy + Math.sin(sweep) * sweepLen);
    ctx.stroke();

    // Polyrhythmic rings
    const rings = [
      { ratio: 0.14, mult: 4, hue: 185 },
      { ratio: 0.22, mult: 2, hue: 312 },
      { ratio: 0.30, mult: 1, hue: 262 },
      { ratio: 0.38, mult: 0.5, hue: 147 },
      { ratio: 0.45, mult: 0.25, hue: 41 },
    ];

    rings.forEach((ring, idx) => {
      const phase = frame.cycle * ring.mult * TAU + idx * 0.5;
      const r = minDim * ring.ratio + Math.sin(phase) * (5 + frame.low * 14) + bar * 8;
      const pulse = beatPulse(frame.cycle * ring.mult);
      ctx.strokeStyle = `hsla(${ring.hue}, 92%, 68%, ${0.22 + pulse * 0.45 + beat * 0.12})`;
      ctx.lineWidth = 1.4 + pulse * 2.2;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, TAU);
      ctx.stroke();

      // 8 radial ticks + orbiting node
      for (let k = 0; k < 8; k++) {
        const a = phase + (k / 8) * TAU;
        const tickLen = 6 + pulse * 8;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * (r - tickLen * 0.5), cy + Math.sin(a) * (r - tickLen * 0.5));
        ctx.lineTo(cx + Math.cos(a) * (r + tickLen * 0.5), cy + Math.sin(a) * (r + tickLen * 0.5));
        ctx.stroke();
      }

      const ox = cx + Math.cos(phase) * r;
      const oy = cy + Math.sin(phase) * r;
      ctx.fillStyle = `hsla(${ring.hue}, 98%, 76%, ${0.25 + pulse * 0.3})`;
      ctx.beginPath();
      ctx.arc(ox, oy, 11 + pulse * 8, 0, TAU);
      ctx.fill();
      ctx.fillStyle = `hsla(${ring.hue}, 100%, 86%, 0.95)`;
      ctx.beginPath();
      ctx.arc(ox, oy, 4.5 + pulse * 3, 0, TAU);
      ctx.fill();
    });

    // Core bass bursts
    if (frame.low > 0.36 && Math.random() < dt * 16) {
      const a = Math.random() * TAU;
      this.orbitalParticles.push({
        x: cx + Math.cos(a) * 28,
        y: cy + Math.sin(a) * 28,
        vx: Math.cos(a) * (90 + frame.low * 140),
        vy: Math.sin(a) * (90 + frame.low * 140),
        life: 0.9,
        hue: Math.random() > 0.5 ? 312 : 185,
      });
    }
    for (let i = this.orbitalParticles.length - 1; i >= 0; i--) {
      const p = this.orbitalParticles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt * 1.1;
      if (p.life <= 0) {
        this.orbitalParticles.splice(i, 1);
        continue;
      }
      ctx.fillStyle = `hsla(${p.hue}, 95%, 76%, ${p.life})`;
      ctx.fillRect(p.x - 1.5, p.y - 1.5, 3, 3);
    }

    // Center Pink Fizz plasma sun
    const coreR = 24 + (frame.low + frame.mid) * 26 + beat * 12;
    const coreGrad = ctx.createRadialGradient(cx, cy, 4, cx, cy, coreR * 2.2);
    coreGrad.addColorStop(0, `rgba(255, 190, 240, ${0.85})`);
    coreGrad.addColorStop(0.35, `rgba(255, 43, 214, ${0.52 + frame.low * 0.3})`);
    coreGrad.addColorStop(1, 'rgba(71, 246, 255, 0)');
    ctx.fillStyle = coreGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, coreR * 2.2, 0, TAU);
    ctx.fill();
  }

  // ─── Mode 4: WAVE TERRAIN (3D Synthwave FFT Landscape) ─────────────────────

  drawWaveTerrain(ctx, dt, frame) {
    const { width: w, height: h } = this;
    const horizonY = h * (0.38 + (this.pointer.y - 0.5) * 0.08);
    const centerX = w * (0.5 + (this.pointer.x - 0.5) * 0.14);
    const beat = beatPulse(frame.cycle * 4);

    // Sample current spectrum row
    const cols = 32;
    const row = new Float32Array(cols);
    for (let c = 0; c < cols; c++) {
      const distFromCenter = Math.abs((c / (cols - 1)) * 2 - 1);
      const bin = Math.min(200, Math.floor(distFromCenter * 90) + 2);
      const spec = frame.freqData ? frame.freqData[bin] / 255 : 0;
      // Valley in the middle, taller spectral peaks on the flanks
      const ridge = 0.25 + Math.pow(distFromCenter, 1.35) * 1.4;
      const wave = Math.sin(this.time * 2.2 + c * 0.5) * 0.12;
      row[c] = (spec * 1.25 + frame.low * 0.3 + Math.abs(wave)) * ridge;
    }

    if (this.terrainHistory.length === 0 || this.time * 16 > this.terrainHistory.length) {
      this.terrainHistory.unshift(row);
      if (this.terrainHistory.length > 26) this.terrainHistory.pop();
    }

    // Pink Fizz retro sun on horizon
    const sunR = Math.min(w, h) * (0.14 + frame.low * 0.04 + beat * 0.015);
    const sunGrad = ctx.createLinearGradient(centerX, horizonY - sunR, centerX, horizonY + sunR * 0.2);
    sunGrad.addColorStop(0, '#f7ff5a');
    sunGrad.addColorStop(0.45, '#ff2bd6');
    sunGrad.addColorStop(1, 'rgba(157, 124, 255, 0.15)');
    ctx.save();
    ctx.fillStyle = sunGrad;
    ctx.beginPath();
    ctx.arc(centerX, horizonY - sunR * 0.12, sunR, 0, TAU);
    ctx.fill();
    // Horizon slice lines through sun
    ctx.fillStyle = '#05060c';
    for (let s = 0; s < 5; s++) {
      const sy = horizonY - sunR * 0.08 + s * (sunR * 0.15);
      ctx.fillRect(centerX - sunR - 4, sy, sunR * 2 + 8, 2 + s * 1.3);
    }
    ctx.restore();

    // Horizon glow line
    ctx.strokeStyle = `rgba(255, 43, 214, ${0.55 + beat * 0.35})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, horizonY);
    ctx.lineTo(w, horizonY);
    ctx.stroke();

    // Perspective audio rows (far -> near)
    const rowsCount = this.terrainHistory.length;
    for (let r = rowsCount - 1; r >= 0; r--) {
      const depth = 1 - r / Math.max(1, rowsCount);
      const persp = Math.pow(depth, 1.9);
      const yBase = horizonY + persp * (h - horizonY + 40);
      const spanW = w * (0.42 + persp * 1.35);
      const elevScale = (28 + persp * 115) * (0.6 + frame.mid * 0.8);
      const data = this.terrainHistory[r];

      const hue = 185 + (1 - depth) * 128;
      ctx.strokeStyle = `hsla(${hue}, 94%, 66%, ${0.15 + depth * 0.72})`;
      ctx.lineWidth = 0.8 + depth * 1.5;
      ctx.beginPath();
      for (let c = 0; c < cols; c++) {
        const u = c / (cols - 1) - 0.5;
        const x = centerX + u * spanW;
        const y = yBase - data[c] * elevScale;
        if (c === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    // Perspective vertical guide lines
    ctx.strokeStyle = `rgba(71, 246, 255, ${0.12 + frame.low * 0.15})`;
    ctx.lineWidth = 1;
    for (let c = -6; c <= 6; c++) {
      const topX = centerX + c * (w * 0.036);
      const botX = centerX + c * (w * 0.18);
      ctx.beginPath();
      ctx.moveTo(topX, horizonY);
      ctx.lineTo(botX, h);
      ctx.stroke();
    }
  }

  // ─── Mode 5: KALEIDOSCOPE (8-Fold Harmonic Mandala) ────────────────────────

  drawKaleidoscope(ctx, dt, frame) {
    const { width: w, height: h } = this;
    const cx = w * 0.5;
    const cy = h * 0.5;
    const maxR = Math.min(w, h) * 0.45;
    const folds = 8;
    const rot = this.time * 0.25 + frame.cycle * 0.4 + (this.pointer.x - 0.5) * 0.8;
    const beat = beatPulse(frame.cycle * 4);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);

    for (let f = 0; f < folds; f++) {
      ctx.save();
      ctx.rotate((f / folds) * TAU);
      if (f % 2 === 1) ctx.scale(1, -1);

      // Layered harmonic petals
      for (let layer = 0; layer < 4; layer++) {
        const ratio = (layer + 1) / 4;
        const amp = layer === 0 ? frame.low : layer === 1 ? frame.mid : frame.high;
        const r = maxR * ratio * (0.72 + amp * 0.42 + beat * 0.1);
        const hue = (185 + layer * 44 + frame.cycle * 14) % 360;

        ctx.strokeStyle = `hsla(${hue}, 96%, 68%, ${0.28 + amp * 0.55})`;
        ctx.lineWidth = 1.2 + amp * 2.4;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(
          r * 0.55,
          r * (0.28 + Math.sin(this.time * 1.4 + layer) * 0.18),
          r,
          0
        );
        ctx.stroke();

        ctx.fillStyle = `hsla(${hue}, 98%, 78%, ${0.5 + beat * 0.45})`;
        ctx.beginPath();
        ctx.arc(r, 0, 2.5 + amp * 5, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }

    // Expanding kaleido pulses
    for (let i = this.kaleidoPulses.length - 1; i >= 0; i--) {
      const p = this.kaleidoPulses[i];
      p.radius += dt * (180 + frame.mid * 160);
      p.life -= dt * 0.9;
      if (p.life <= 0) {
        this.kaleidoPulses.splice(i, 1);
        continue;
      }
      ctx.strokeStyle = `hsla(${p.hue}, 96%, 72%, ${p.life * 0.65})`;
      ctx.lineWidth = 1.6 * p.life;
      ctx.beginPath();
      for (let s = 0; s <= p.sides; s++) {
        const a = (s / p.sides) * TAU;
        const px = Math.cos(a) * p.radius;
        const py = Math.sin(a) * p.radius;
        if (s === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }

    ctx.restore();
  }

  // ─── Mode 6: BLOOM MATRIX (Music-Reactive Note Rain) ───────────────────────

  drawBloomMatrix(ctx, dt, frame) {
    const { width: w, height: h } = this;
    ctx.font = '600 13px "JetBrains Mono", "Fira Code", monospace';
    ctx.textAlign = 'center';

    for (const col of this.matrixCols) {
      col.y += col.speed * (0.65 + frame.mid * 1.4 + frame.low * 0.8) * dt;
      col.flash *= Math.exp(-dt * 4.5);
      if (col.y > h + 80) {
        col.y = -40 - Math.random() * 80;
      }

      // Cursor repulsion shimmer
      let drawX = col.x;
      if (this.pointer.active) {
        const dx = col.x - this.pointer.px;
        const dy = col.y - this.pointer.py;
        const d = Math.hypot(dx, dy);
        if (d < 120 && d > 1) {
          drawX += (dx / d) * (1 - d / 120) * 28;
          col.flash = Math.max(col.flash, 1 - d / 120);
        }
      }

      // Draw tail of 7 glyphs
      for (let k = 0; k < 7; k++) {
        const gy = col.y - k * 20;
        if (gy < -20 || gy > h + 20) continue;
        const fade = (1 - k / 7) * (0.28 + col.flash * 0.65 + frame.high * 0.25);
        ctx.fillStyle =
          k === 0 && col.flash > 0.35
            ? `rgba(247, 255, 90, ${Math.min(1, fade + 0.3)})`
            : `hsla(${col.hue}, 94%, ${64 + col.flash * 22}%, ${fade})`;
        ctx.fillText(k === 0 ? col.glyph : '·', drawX, gy);
      }
    }
  }

  // ─── Universal Interactive Overlay (Ripples, Sparks, Note Badges, FX HUD) ──

  drawInteractiveOverlay(ctx, dt, frame) {
    // Ripples
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const r = this.ripples[i];
      r.radius += dt * 190;
      r.life -= dt * 1.25;
      if (r.life <= 0) {
        this.ripples.splice(i, 1);
        continue;
      }
      ctx.strokeStyle = `hsla(${r.hue}, 96%, 72%, ${r.life * 0.72})`;
      ctx.lineWidth = 2.2 * r.life;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.radius, 0, TAU);
      ctx.stroke();

      ctx.strokeStyle = `hsla(63, 100%, 76%, ${r.life * 0.35})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.radius * 0.65, 0, TAU);
      ctx.stroke();
    }

    // Sparks
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vx *= 0.94;
      s.vy *= 0.94;
      s.life -= dt * 1.4;
      if (s.life <= 0) {
        this.sparks.splice(i, 1);
        continue;
      }
      ctx.fillStyle = `hsla(${s.hue}, 98%, 78%, ${s.life})`;
      ctx.fillRect(s.x - s.size * 0.5, s.y - s.size * 0.5, s.size, s.size);
    }

    // Floating note badges (A5, C5, F4...)
    ctx.font = '700 12px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    for (let i = this.noteBadges.length - 1; i >= 0; i--) {
      const b = this.noteBadges[i];
      b.y += b.vy * dt;
      b.life -= dt * 1.05;
      if (b.life <= 0) {
        this.noteBadges.splice(i, 1);
        continue;
      }
      ctx.fillStyle = `hsla(${b.hue}, 100%, 82%, ${b.life})`;
      ctx.fillText(b.label, b.x, b.y);
    }

    // Cursor aura or XY FX Warp crosshair
    if (this.pointer.active) {
      const { px, py } = this.pointer;
      if (frame.fxActive) {
        const cutoffHz = Math.round(260 * Math.pow(16000 / 260, frame.fxX));
        const spacePct = Math.round(frame.fxY * 100);
        ctx.strokeStyle = 'rgba(247, 255, 90, 0.85)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(px, py, 24 + frame.low * 18, 0, TAU);
        ctx.stroke();
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(px, 0);
        ctx.lineTo(px, this.height);
        ctx.moveTo(0, py);
        ctx.lineTo(this.width, py);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = '#f7ff5a';
        ctx.font = '700 11px "JetBrains Mono", monospace';
        ctx.textAlign = 'left';
        ctx.fillText(`LPF ${cutoffHz} Hz · SPACE ${spacePct}%`, px + 14, py - 12);
      } else {
        const aura = ctx.createRadialGradient(px, py, 2, px, py, 36);
        aura.addColorStop(0, 'rgba(71, 246, 255, 0.32)');
        aura.addColorStop(1, 'rgba(71, 246, 255, 0)');
        ctx.fillStyle = aura;
        ctx.beginPath();
        ctx.arc(px, py, 36, 0, TAU);
        ctx.fill();
      }
    }
  }
}
