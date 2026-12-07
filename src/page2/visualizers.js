// Dedicated full-screen PINK VECTOR NEXUS audio-reactive background visualizer
// Palette: Velvet plum-black (#0c050d), glowing rose (#ff4d8d), soft sakura (#ffb3c6),
//          warm pearl-blush (#ffe5ec) — zero harsh cyan.

const TAU = Math.PI * 2;

function beatPulse(phase) {
  const frac = 1 - (phase - Math.floor(phase));
  const sq = frac * frac;
  return sq * sq;
}

// Exact unit regular icosahedron (12 vertices, 30 edges)
function buildIcosahedron() {
  const phi = (1 + Math.sqrt(5)) / 2;
  const raw = [
    [-1, phi, 0], [1, phi, 0], [-1, -phi, 0], [1, -phi, 0],
    [0, -1, phi], [0, 1, phi], [0, -1, -phi], [0, 1, -phi],
    [phi, 0, -1], [phi, 0, 1], [-phi, 0, -1], [-phi, 0, 1],
  ];
  const verts = raw.map(([x, y, z]) => {
    const len = Math.hypot(x, y, z);
    return [x / len, y / len, z / len];
  });
  const edges = [];
  for (let i = 0; i < verts.length; i++) {
    for (let j = i + 1; j < verts.length; j++) {
      const d = Math.hypot(
        verts[i][0] - verts[j][0],
        verts[i][1] - verts[j][1],
        verts[i][2] - verts[j][2]
      );
      if (d < 1.15) edges.push([i, j]);
    }
  }
  return { verts, edges };
}

const ICOSAHEDRON = buildIcosahedron();

export class VectorNexusBackground {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.width = 800;
    this.height = 600;
    this.dpr = 1;
    this.time = 0;

    // Smooth pointer parallax state
    this.pointer = { x: 0.5, y: 0.5, smoothX: 0.5, smoothY: 0.5, active: false };

    // 3D icosahedron rotation & reactivity
    this.rotX = 0.42;
    this.rotY = 0.65;
    this.rotZ = 0.18;
    this.spinKick = 0;
    this.pulse = 0;
    this.spectrumSmooth = new Float32Array(96);

    // Subtle rose-sakura interactive ripples
    this.ripples = [];
  }

  resize(width, height) {
    if (width < 10 || height < 10) return;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = width;
    this.height = height;
    this.canvas.width = Math.floor(width * this.dpr);
    this.canvas.height = Math.floor(height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  setPointer(px, py, active) {
    if (active && this.width > 0 && this.height > 0) {
      this.pointer.x = Math.min(1, Math.max(0, px / this.width));
      this.pointer.y = Math.min(1, Math.max(0, py / this.height));
      this.pointer.active = true;
    } else {
      this.pointer.active = false;
    }
  }

  triggerPulse(px, py, hue = 338) {
    this.spinKick = Math.min(2.2, this.spinKick + 0.75);
    this.pulse = 1;
    this.ripples.push({
      x: px,
      y: py,
      radius: 10,
      hue,
      life: 0.9,
    });
  }

  ingestEvents(firedEvents) {
    if (!firedEvents || firedEvents.length === 0) return;
    for (const ev of firedEvents) {
      if (ev.voice === 'bd') {
        this.pulse = Math.max(this.pulse, 0.95);
        this.spinKick = Math.min(1.8, this.spinKick + 0.42);
      } else if (ev.track === 'keys') {
        this.pulse = Math.max(this.pulse, 0.55);
        this.spinKick = Math.min(1.8, this.spinKick + 0.16);
      } else if (ev.track === 'melody' || ev.track === 'bells') {
        this.pulse = Math.max(this.pulse, 0.72);
      }
    }
  }

  render(dt, frame) {
    const safeDt = Math.min(0.05, Math.max(0.001, dt));
    this.time += safeDt;
    this.ingestEvents(frame.firedNow);

    const ctx = this.ctx;
    const { width: w, height: h } = this;
    const cx = w * 0.5;
    const cy = h * 0.5;
    const minDim = Math.min(w, h);
    const beat = beatPulse(frame.cycle * 4);
    const bar = beatPulse(frame.cycle);

    // Smooth pointer parallax interpolation
    const targetX = this.pointer.active ? this.pointer.x : 0.5;
    const targetY = this.pointer.active ? this.pointer.y : 0.5;
    const pSmooth = 1 - Math.exp(-safeDt * 4.5);
    this.pointer.smoothX += (targetX - this.pointer.smoothX) * pSmooth;
    this.pointer.smoothY += (targetY - this.pointer.smoothY) * pSmooth;

    this.spinKick *= Math.exp(-safeDt * 2.8);
    this.pulse *= Math.exp(-safeDt * 4.5);

    const speedMul = (frame.isPlaying ? 1 : 0.48) + frame.mid * 0.9 + this.spinKick * 0.6;
    this.rotY += safeDt * 0.34 * speedMul;
    this.rotX += safeDt * 0.2 * speedMul;
    this.rotZ += safeDt * 0.09 * speedMul;

    // 1. Deep velvet plum-black canvas + dreamy ambient rose blush glow
    ctx.fillStyle = frame.isPlaying ? 'rgba(12, 5, 13, 0.78)' : 'rgba(12, 5, 13, 0.86)';
    ctx.fillRect(0, 0, w, h);

    const glowRad = Math.max(w, h) * 0.54;
    const bgGrad = ctx.createRadialGradient(cx, cy, 12, cx, cy, glowRad);
    bgGrad.addColorStop(0, `rgba(255, 77, 141, ${0.12 + frame.low * 0.14})`);
    bgGrad.addColorStop(0.42, `rgba(255, 179, 198, ${0.045 + frame.mid * 0.06})`);
    bgGrad.addColorStop(1, 'rgba(12, 5, 13, 0)');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    // 2. Delicate rose-sakura horizontal oscilloscope wave
    ctx.save();
    ctx.strokeStyle = `rgba(255, 179, 198, ${0.24 + frame.mid * 0.26})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    const waveSpan = Math.min(w * 0.84, minDim * 0.98);
    const waveStartX = cx - waveSpan * 0.5;
    if (frame.timeData && frame.isPlaying) {
      const len = frame.timeData.length;
      const step = 4;
      for (let i = 0; i < len; i += step) {
        const u = i / (len - 1);
        const x = waveStartX + u * waveSpan;
        const env = Math.sin(u * Math.PI);
        const amp = ((frame.timeData[i] - 128) / 128) * (28 + frame.mid * 36) * env;
        if (i === 0) ctx.moveTo(x, cy + amp);
        else ctx.lineTo(x, cy + amp);
      }
    } else {
      for (let i = 0; i <= 64; i++) {
        const u = i / 64;
        const x = waveStartX + u * waveSpan;
        const env = Math.sin(u * Math.PI);
        const amp = Math.sin(u * 18 + this.time * 2.0) * 3.5 * env;
        if (i === 0) ctx.moveTo(x, cy + amp);
        else ctx.lineTo(x, cy + amp);
      }
    }
    ctx.stroke();
    ctx.restore();

    // 3. Concentric delicate sakura telemetry rings
    const outerR = minDim * 0.39;
    const ringScales = [0.64, 0.73, 0.82, 0.91, 1.0];
    ringScales.forEach((s, idx) => {
      const r = outerR * s + (idx === 4 ? frame.low * 6 : 0);
      ctx.strokeStyle =
        idx === 4
          ? `rgba(255, 179, 198, ${0.32 + beat * 0.16})`
          : `rgba(255, 179, 198, ${0.12 + (idx % 2) * 0.06})`;
      ctx.lineWidth = idx === 4 ? 1.15 : 0.85;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, TAU);
      ctx.stroke();
    });

    // Slow dashed inner calibration ring
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-this.time * 0.11);
    ctx.setLineDash([3, 7]);
    ctx.strokeStyle = 'rgba(255, 179, 198, 0.2)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0, 0, outerR * 0.775, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // 4. Opposing sweeping glowing hot-rose & pearl-blush orbital arcs
    const arcBaseAng = (frame.isPlaying ? frame.cycle * 0.75 : this.time * 0.14) * TAU;
    const arcSpan1 = 0.9 + frame.mid * 0.45 + beat * 0.16;
    const arcSpan2 = 0.72 + frame.high * 0.4 + this.pulse * 0.2;

    ctx.lineCap = 'round';
    ctx.strokeStyle = `rgba(255, 77, 141, ${0.68 + frame.mid * 0.28})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, outerR * 0.865, arcBaseAng, arcBaseAng + arcSpan1);
    ctx.stroke();

    ctx.strokeStyle = `rgba(255, 179, 198, ${0.5 + frame.low * 0.34})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(cx, cy, outerR * 0.865, arcBaseAng + Math.PI, arcBaseAng + Math.PI + arcSpan2);
    ctx.stroke();

    ctx.strokeStyle = `rgba(255, 229, 236, ${0.3 + beat * 0.22})`;
    ctx.lineWidth = 1.15;
    ctx.beginPath();
    ctx.arc(cx, cy, outerR * 0.955, -arcBaseAng * 0.65, -arcBaseAng * 0.65 + 0.6);
    ctx.stroke();
    ctx.lineCap = 'butt';

    // 5. Outer 360° Radial FFT Spectrum Bars in warm rose -> pearl-blush
    const barCount = this.spectrumSmooth.length;
    const baseTickR = outerR * 1.015;
    const maxBarLen = minDim * 0.115;
    const smoothRate = 1 - Math.exp(-safeDt * 16);

    for (let i = 0; i < barCount; i++) {
      const halfIdx = i < barCount / 2 ? i : barCount - 1 - i;
      const u = halfIdx / (barCount / 2);
      let target = 0;
      if (frame.freqData && frame.isPlaying) {
        const bin = Math.min(frame.freqData.length - 1, Math.floor(Math.pow(u, 1.35) * 165) + 2);
        target = frame.freqData[bin] / 255;
      } else {
        target = 0.08 + 0.09 * Math.pow(0.5 + 0.5 * Math.sin(u * Math.PI * 5 + this.time * 1.4), 2);
      }

      this.spectrumSmooth[i] += (target - this.spectrumSmooth[i]) * smoothRate;
      const val = this.spectrumSmooth[i];

      const ang = (i / barCount) * TAU - Math.PI * 0.5;
      const cosA = Math.cos(ang);
      const sinA = Math.sin(ang);
      const barLen = 3.5 + val * maxBarLen * (0.85 + frame.low * 0.45);
      const isMajor = i % 6 === 0;

      const innerTick = baseTickR - (isMajor ? 4 : 0);
      const x0 = cx + cosA * innerTick;
      const y0 = cy + sinA * innerTick;
      const x1 = cx + cosA * (baseTickR + barLen);
      const y1 = cy + sinA * (baseTickR + barLen);

      const alpha = 0.3 + val * 0.68;
      ctx.strokeStyle =
        val > 0.68
          ? `rgba(255, 229, 236, ${alpha})`
          : val > 0.36
            ? `rgba(255, 117, 160, ${alpha})`
            : `rgba(255, 179, 198, ${alpha * 0.85})`;
      ctx.lineWidth = isMajor || val > 0.35 ? 1.6 : 1.05;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    }

    // 6. Rotating 3D Wireframe Icosahedron (rose-pink & sakura edges + pearl-blush vertices)
    const rx = this.rotX + (this.pointer.smoothY - 0.5) * 0.78;
    const ry = this.rotY + (this.pointer.smoothX - 0.5) * 1.02;
    const rz = this.rotZ;

    const cosX = Math.cos(rx);
    const sinX = Math.sin(rx);
    const cosY = Math.cos(ry);
    const sinY = Math.sin(ry);
    const cosZ = Math.cos(rz);
    const sinZ = Math.sin(rz);

    const scale = minDim * (0.205 + frame.low * 0.04 + beat * 0.014 + this.pulse * 0.016);
    const camDist = 3.35;

    const projected = ICOSAHEDRON.verts.map(([vx, vy, vz]) => {
      const y1 = vy * cosX - vz * sinX;
      const z1 = vy * sinX + vz * cosX;
      const x2 = vx * cosY + z1 * sinY;
      const z2 = -vx * sinY + z1 * cosY;
      const x3 = x2 * cosZ - y1 * sinZ;
      const y3 = x2 * sinZ + y1 * cosZ;

      const persp = camDist / (camDist - z2);
      return {
        x: cx + x3 * scale * persp,
        y: cy + y3 * scale * persp,
        z: z2,
      };
    });

    const sortedEdges = ICOSAHEDRON.edges
      .map(([a, b]) => ({
        a: projected[a],
        b: projected[b],
        avgZ: (projected[a].z + projected[b].z) * 0.5,
      }))
      .sort((e1, e2) => e1.avgZ - e2.avgZ);

    for (const edge of sortedEdges) {
      const depthNorm = Math.min(1, Math.max(0, (edge.avgZ + 1) * 0.5));
      const isFront = depthNorm > 0.5;
      const alpha = 0.2 + Math.pow(depthNorm, 1.35) * (0.7 + this.pulse * 0.14);
      const lineW = isFront ? 1.4 + depthNorm * 0.55 + beat * 0.25 : 0.9;

      if (depthNorm > 0.65) {
        ctx.strokeStyle = `rgba(255, 77, 141, ${(depthNorm - 0.52) * 0.34})`;
        ctx.lineWidth = lineW + 3.6;
        ctx.beginPath();
        ctx.moveTo(edge.a.x, edge.a.y);
        ctx.lineTo(edge.b.x, edge.b.y);
        ctx.stroke();
      }

      ctx.strokeStyle = isFront
        ? `rgba(255, 143, 184, ${Math.min(1, alpha)})`
        : `rgba(255, 77, 141, ${alpha * 0.72})`;
      ctx.lineWidth = lineW;
      ctx.beginPath();
      ctx.moveTo(edge.a.x, edge.a.y);
      ctx.lineTo(edge.b.x, edge.b.y);
      ctx.stroke();
    }

    // Glowing pearl-blush vertices (#ffe5ec) with soft rose aura
    for (const p of projected) {
      const depthNorm = Math.min(1, Math.max(0, (p.z + 1) * 0.5));
      const r = 1.55 + depthNorm * 1.4 + this.pulse * 0.9;

      ctx.fillStyle = `rgba(255, 77, 141, ${0.18 + depthNorm * 0.3})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r * 3.3, 0, TAU);
      ctx.fill();

      ctx.fillStyle = `rgba(255, 229, 236, ${0.5 + depthNorm * 0.5})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, TAU);
      ctx.fill();
    }

    // Subtle rose downbeat ring echo
    if (bar > 0.04 && frame.isPlaying) {
      const echoR = outerR * (0.62 + (1 - bar) * 0.45);
      ctx.strokeStyle = `rgba(255, 117, 160, ${bar * 0.28})`;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.arc(cx, cy, echoR, 0, TAU);
      ctx.stroke();
    }

    // Warm rose-sakura interactive ripples
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const r = this.ripples[i];
      r.radius += safeDt * 185;
      r.life -= safeDt * 1.3;
      if (r.life <= 0) {
        this.ripples.splice(i, 1);
        continue;
      }
      ctx.strokeStyle = `hsla(${r.hue}, 96%, 76%, ${r.life * 0.6})`;
      ctx.lineWidth = 1.6 * r.life;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.radius, 0, TAU);
      ctx.stroke();
    }
  }
}
