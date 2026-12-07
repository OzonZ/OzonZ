import { useEffect, useRef } from 'react';
import { TRACK_BY_ID } from './songData';

const TAU = Math.PI * 2;

export function SequenceGridCanvas({ frameRef, viewMode }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    let rafId = 0;
    const draw = () => {
      const canvas = canvasRef.current;
      const frame = frameRef.current;
      if (canvas && frame) {
        const rect = canvas.getBoundingClientRect();
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const w = Math.max(10, Math.floor(rect.width));
        const h = Math.max(10, Math.floor(rect.height));
        if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
          canvas.width = Math.floor(w * dpr);
          canvas.height = Math.floor(h * dpr);
        }
        const ctx = canvas.getContext('2d');
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.fillStyle = '#070a12';
        ctx.fillRect(0, 0, w, h);

        if (viewMode === 'cycle') {
          drawCycleView(ctx, w, h, frame);
        } else if (viewMode === 'piano') {
          drawPianoRoll(ctx, w, h, frame);
        } else {
          drawSpectrum(ctx, w, h, frame);
        }
      }
      rafId = requestAnimationFrame(draw);
    };
    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [frameRef, viewMode]);

  return <canvas ref={canvasRef} className="c-widget-canvas c-seq-canvas" />;
}

function drawCycleView(ctx, w, h, frame) {
  const cx = w * 0.5;
  const cy = h * 0.5;
  const maxR = Math.min(w, h) * 0.42;

  // Concentric track rings
  ctx.strokeStyle = 'rgba(71, 246, 255, 0.14)';
  ctx.lineWidth = 1;
  for (const frac of [0.38, 0.68, 1.0]) {
    ctx.beginPath();
    ctx.arc(cx, cy, maxR * frac, 0, TAU);
    ctx.stroke();
  }

  // 4 beat ticks
  ctx.strokeStyle = 'rgba(167, 183, 214, 0.25)';
  for (let b = 0; b < 4; b++) {
    const a = (b / 4) * TAU - Math.PI * 0.5;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (maxR * 0.28), cy + Math.sin(a) * (maxR * 0.28));
    ctx.lineTo(cx + Math.cos(a) * (maxR * 1.05), cy + Math.sin(a) * (maxR * 1.05));
    ctx.stroke();
  }

  // Recent event pips mapped onto ring
  const now = performance.now();
  const haps = frame.recentHaps || [];
  for (let i = Math.max(0, haps.length - 48); i < haps.length; i++) {
    const hap = haps[i];
    const age = (now - hap.wallTime) / 2800;
    if (age < 0 || age > 1) continue;
    const meta = TRACK_BY_ID[hap.track] || { hue: 185 };
    const ringFactor =
      hap.track === 'drums' || hap.track === 'bass'
        ? 0.42
        : hap.track === 'keys' || hap.track === 'strings'
          ? 0.68
          : 0.94;
    const ang = ((hap.start ?? 0) % 1) * TAU - Math.PI * 0.5;
    const x = cx + Math.cos(ang) * (maxR * ringFactor);
    const y = cy + Math.sin(ang) * (maxR * ringFactor);
    const alpha = (1 - age) * 0.92;
    ctx.fillStyle = `hsla(${meta.hue}, 96%, 72%, ${alpha})`;
    ctx.beginPath();
    ctx.arc(x, y, 2.5 + (1 - age) * 2.5, 0, TAU);
    ctx.fill();
  }

  // Sweep arm
  const sweepAng = (frame.frac || 0) * TAU - Math.PI * 0.5;
  ctx.strokeStyle = '#f7ff5a';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(sweepAng) * maxR, cy + Math.sin(sweepAng) * maxR);
  ctx.stroke();

  // Center chord label
  ctx.fillStyle = '#e8f4ff';
  ctx.font = '700 12px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(frame.chordName || 'Fmaj7', cx, cy);
}

function drawPianoRoll(ctx, w, h, frame) {
  const now = performance.now();
  const windowMs = 4200;

  // Pitch grid
  ctx.strokeStyle = 'rgba(71, 246, 255, 0.08)';
  ctx.lineWidth = 1;
  for (let row = 1; row < 6; row++) {
    const y = (row / 6) * h;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  // Playhead line on right
  const headX = w - 12;
  ctx.strokeStyle = 'rgba(247, 255, 90, 0.6)';
  ctx.beginPath();
  ctx.moveTo(headX, 0);
  ctx.lineTo(headX, h);
  ctx.stroke();

  const haps = frame.recentHaps || [];
  for (let i = Math.max(0, haps.length - 80); i < haps.length; i++) {
    const hap = haps[i];
    const age = now - hap.wallTime;
    if (age < 0 || age > windowMs) continue;
    const x = headX - (age / windowMs) * (w - 20);
    const meta = TRACK_BY_ID[hap.track] || { color: '#47f6ff' };
    const midi = hap.midi ?? (hap.voice === 'bd' ? 36 : hap.voice === 'sd' ? 46 : 78);
    const normY = 1 - Math.min(1, Math.max(0, (midi - 28) / 62));
    const y = 8 + normY * (h - 16);
    const barW = Math.max(6, Math.min(36, (hap.dur || 0.15) * 65));
    const alpha = Math.max(0.15, 1 - age / windowMs);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = meta.color;
    ctx.fillRect(x - barW, y - 2.5, barW, 5);
  }
  ctx.globalAlpha = 1;
}

function drawSpectrum(ctx, w, h, frame) {
  const freq = frame.freqData;
  if (!freq) return;
  const bars = 28;
  const gap = 2;
  const barW = (w - gap * (bars + 1)) / bars;

  for (let i = 0; i < bars; i++) {
    const bin = Math.min(freq.length - 1, Math.floor(Math.pow(i / bars, 1.55) * 180) + 1);
    const val = freq[bin] / 255;
    const barH = Math.max(2, val * (h - 12));
    const hue = 185 + (i / bars) * 135;
    ctx.fillStyle = `hsla(${hue}, 95%, 64%, ${0.45 + val * 0.55})`;
    ctx.fillRect(gap + i * (barW + gap), h - barH - 4, barW, barH);
  }
}

export function SignalScopeCanvas({ frameRef }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    let rafId = 0;
    const draw = () => {
      const canvas = canvasRef.current;
      const frame = frameRef.current;
      if (canvas && frame) {
        const rect = canvas.getBoundingClientRect();
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const w = Math.max(10, Math.floor(rect.width));
        const h = Math.max(10, Math.floor(rect.height));
        if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
          canvas.width = Math.floor(w * dpr);
          canvas.height = Math.floor(h * dpr);
        }
        const ctx = canvas.getContext('2d');
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.fillStyle = '#070a12';
        ctx.fillRect(0, 0, w, h);

        // Center zero line
        ctx.strokeStyle = 'rgba(71, 246, 255, 0.14)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, h * 0.5);
        ctx.lineTo(w, h * 0.5);
        ctx.stroke();

        const data = frame.timeData;
        if (data && data.length > 0) {
          ctx.strokeStyle = '#f7ff5a';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          const step = 4;
          const count = data.length / step;
          for (let i = 0; i < data.length; i += step) {
            const x = ((i / step) / (count - 1)) * w;
            const y = ((data[i] - 128) / 128) * (h * 0.44) + h * 0.5;
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();
        }
      }
      rafId = requestAnimationFrame(draw);
    };
    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [frameRef]);

  return <canvas ref={canvasRef} className="c-widget-canvas c-scope-canvas" />;
}
