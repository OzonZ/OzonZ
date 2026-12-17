import { useCallback, useEffect, useRef, useState } from 'react';
import { clamp, smoothstep } from './math';

const ASCII_WATERMARK =
  'bloom{}lily()  note()  letter{}  forgive[]  dear.omim  morpho{}  present{}  ';

function makeSeededParticles(count) {
  const arr = [];
  let s = 4219;
  const rand = () => {
    s = (Math.imul(s ^ (s >>> 15), 1 | s) + 0x6d2b79f5) >>> 0;
    return ((s ^ (s >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = 0; i < count; i++) {
    const ang = rand() * Math.PI * 2;
    const speed = 40 + rand() * 210;
    arr.push({
      ang,
      speed,
      lift: 30 + rand() * 170,
      size: 1.2 + rand() * 2.4,
      delay: rand() * 0.12,
      swirl: (rand() - 0.5) * 2.8,
      isCyan: rand() < 0.58,
      phase: rand() * Math.PI * 2,
    });
  }
  return arr;
}

const SEAL_DUST = makeSeededParticles(150);

export default function LetterExperience({ active, zoomReady, onClose, initialProgress = 0 }) {
  const scrollerRef = useRef(null);
  const dustCanvasRef = useRef(null);
  const targetPRef = useRef(initialProgress);
  const smoothPRef = useRef(initialProgress);
  const autoRafRef = useRef(null);

  const [p, setP] = useState(initialProgress);
  const [autoReading, setAutoReading] = useState(false);

  const stopAutoRead = useCallback(() => {
    if (autoRafRef.current !== null) {
      cancelAnimationFrame(autoRafRef.current);
      autoRafRef.current = null;
    }
    setAutoReading(false);
  }, []);

  // Reset letter scroll when opened
  useEffect(() => {
    if (!active) {
      stopAutoRead();
      return undefined;
    }
    const scroller = scrollerRef.current;
    if (scroller) {
      const maxS = Math.max(scroller.scrollHeight - scroller.clientHeight, 1);
      const startY = Math.round(clamp(initialProgress, 0, 1) * maxS);
      scroller.scrollTop = startY;
      targetPRef.current = clamp(initialProgress, 0, 1);
      smoothPRef.current = clamp(initialProgress, 0, 1);
      setP(clamp(initialProgress, 0, 1));
      // Focus scroller so keyboard PageDown / ArrowDown / Space work right away
      scroller.focus({ preventScroll: true });
    }

    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [active, initialProgress, onClose, stopAutoRead]);

  // Smooth damped letter scroll + live stardust burst canvas
  useEffect(() => {
    if (!active) return undefined;
    let rafId = null;
    let lastTs = performance.now();
    let elapsed = 0;

    const tick = (now) => {
      const dt = Math.min((now - lastTs) / 1000, 0.05);
      lastTs = now;
      elapsed += dt;

      const lerpFactor = 1 - Math.exp(-9.0 * dt);
      const prev = smoothPRef.current;
      const next = prev + (targetPRef.current - prev) * lerpFactor;
      smoothPRef.current = next;

      if (Math.abs(next - prev) > 0.00025) {
        setP(next);
      }

      // Draw stardust burst when wax seal breaks & paper slides out
      const canvas = dustCanvasRef.current;
      if (canvas) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const w = window.innerWidth;
        const h = window.innerHeight;
        if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
          canvas.width = Math.round(w * dpr);
          canvas.height = Math.round(h * dpr);
        }
        const ctx = canvas.getContext('2d');
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);

        const cx = w * 0.5;
        const cy = h * 0.5;
        const sealBreak = smoothstep(0.05, 0.48, next);

        if (sealBreak > 0.005 && sealBreak < 0.995) {
          ctx.globalCompositeOperation = 'lighter';
          for (let i = 0; i < SEAL_DUST.length; i++) {
            const pt = SEAL_DUST[i];
            const age = clamp((sealBreak - pt.delay) / (1 - pt.delay), 0, 1);
            if (age <= 0 || age >= 1) continue;
            const ease = 1 - Math.pow(1 - age, 2.2);
            const swirlAng = pt.ang + age * pt.swirl;
            const px = cx + Math.cos(swirlAng) * pt.speed * ease;
            const py = cy + Math.sin(swirlAng) * pt.speed * 0.72 * ease - pt.lift * age;
            const alpha = smoothstep(0, 0.12, age) * (1 - smoothstep(0.55, 1.0, age));
            const r = pt.size * (1.2 - 0.5 * age);
            ctx.fillStyle = pt.isCyan
              ? `rgba(150, 226, 255, ${(alpha * 0.88).toFixed(3)})`
              : `rgba(255, 166, 210, ${(alpha * 0.85).toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(px, py, r, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.globalCompositeOperation = 'source-over';
        }

        // Subtle ambient floating motes around the letter sheet
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < 36; i++) {
          const pt = SEAL_DUST[i];
          const t = elapsed * 0.45 + pt.phase;
          const px = cx + Math.cos(pt.ang + t * 0.18) * (w * 0.24 + pt.speed * 0.7);
          const py = cy + Math.sin(pt.ang * 1.3 + t * 0.15) * (h * 0.34);
          const tw = 0.18 + 0.42 * Math.pow(0.5 + 0.5 * Math.sin(t * 2.1), 2);
          ctx.fillStyle = pt.isCyan
            ? `rgba(150, 226, 255, ${(tw * 0.55).toFixed(3)})`
            : `rgba(255, 206, 228, ${(tw * 0.50).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(px, py, pt.size * 0.68, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalCompositeOperation = 'source-over';
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [active]);

  const handleScroll = () => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const maxS = Math.max(scroller.scrollHeight - scroller.clientHeight, 1);
    targetPRef.current = clamp(scroller.scrollTop / maxS, 0, 1);
  };

  const toggleAutoRead = useCallback(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    if (autoRafRef.current !== null) {
      stopAutoRead();
      return;
    }
    const maxS = Math.max(scroller.scrollHeight - scroller.clientHeight, 1);
    if (scroller.scrollTop >= maxS * 0.96) {
      scroller.scrollTop = 0;
    }
    setAutoReading(true);
    let lastTs = performance.now();
    const speed = maxS / 12.5;
    const step = (now) => {
      const dt = Math.min((now - lastTs) / 1000, 0.05);
      lastTs = now;
      const next = Math.min(scroller.scrollTop + speed * dt, maxS);
      scroller.scrollTop = next;
      if (next >= maxS - 1) {
        autoRafRef.current = null;
        setAutoReading(false);
        return;
      }
      autoRafRef.current = requestAnimationFrame(step);
    };
    autoRafRef.current = requestAnimationFrame(step);
  }, [stopAutoRead]);

  if (!active) return null;

  // ─── Scroll-Driven Animation Curves (p: 0.00 -> 1.00) ──────────────────────
  const enterOpacity = smoothstep(0.32, 0.92, zoomReady);
  const backdropDim = 0.34 + 0.44 * smoothstep(0.15, 0.65, p);

  // Stage A (0.04 -> 0.25): Wax seal glows & dissolves, top flap swings open in 3D
  const sealDissolve = smoothstep(0.04, 0.18, p);
  const flapAngle = smoothstep(0.08, 0.28, p) * 178; // 0deg -> 178deg

  // Stage B (0.22 -> 0.54): Envelope lowers & dissolves while letter paper glides out
  const envelopeFade = 1 - smoothstep(0.36, 0.56, p);
  const envelopeDropY = smoothstep(0.28, 0.56, p) * 150;
  const envelopeScale = 0.88 + 0.12 * enterOpacity - 0.10 * smoothstep(0.34, 0.56, p);
  const envelopeBlur = smoothstep(0.38, 0.56, p) * 9;

  // Stage C (0.24 -> 0.72): Letter sheet slides out, unfolds, and zooms smoothly into reading focus
  const paperAppear = smoothstep(0.16, 0.30, p);
  const paperRiseY = (1 - smoothstep(0.20, 0.56, p)) * 110;
  const paperZoom = 0.62 + 0.38 * smoothstep(0.26, 0.68, p);
  const paperTiltX = (1 - smoothstep(0.26, 0.62, p)) * 18;
  const creaseOpacity = (1 - smoothstep(0.45, 0.72, p)) * 0.45;

  // Stage D (0.50 -> 0.96): Line-by-line poetic reveal inside the letter sheet
  const lineAlpha = (lo, hi) => smoothstep(lo, hi, p);
  const lineLift = (lo, hi) => (1 - smoothstep(lo, hi, p)) * 14;

  const cueOpacity = (1 - smoothstep(0.01, 0.10, p)) * enterOpacity;

  return (
    <>
      {/* Hidden-scrollbar scroll runway capturing wheel / touch / keyboard */}
      <div
        ref={scrollerRef}
        className="fl-letter-scroller"
        tabIndex={-1}
        onScroll={handleScroll}
        onWheel={stopAutoRead}
        onTouchStart={stopAutoRead}
        aria-label="Letter reading scroll container"
      >
        <div className="fl-letter-runway" />
      </div>

      {/* Fixed visual stage pinned over the zoomed WebGL2 ASCII bouquet */}
      <div
        className="fl-letter-stage"
        style={{
          opacity: enterOpacity,
          backgroundColor: `rgba(5, 5, 5, ${(backdropDim * enterOpacity).toFixed(3)})`,
          backdropFilter: `blur(${(3 + 8 * smoothstep(0.18, 0.62, p)).toFixed(1)}px)`,
          WebkitBackdropFilter: `blur(${(3 + 8 * smoothstep(0.18, 0.62, p)).toFixed(1)}px)`,
        }}
      >
        <canvas ref={dustCanvasRef} className="fl-letter-dust" aria-hidden="true" />

        {/* ─── 3D Luxury ASCII-Textured Envelope ─── */}
        {envelopeFade > 0.005 && (
          <div
            className="fl-env-wrap"
            style={{
              opacity: envelopeFade,
              transform: `translate3d(0, ${envelopeDropY.toFixed(1)}px, 0) scale(${envelopeScale.toFixed(3)})`,
              filter: envelopeBlur > 0.2 ? `blur(${envelopeBlur.toFixed(1)}px)` : 'none',
            }}
          >
            <div className="fl-env-body">
              <div className="fl-env-watermark" aria-hidden="true">
                {ASCII_WATERMARK.repeat(6)}
              </div>

              {/* Inner pocket glow visible as flap opens */}
              <div
                className="fl-env-interior"
                style={{ opacity: smoothstep(0.08, 0.26, p) }}
              />

              {/* Subtle paper edge peeking inside pocket before sliding out */}
              <div
                className="fl-env-peek"
                style={{
                  transform: `translate3d(-50%, ${(-smoothstep(0.18, 0.38, p) * 68).toFixed(1)}px, 0)`,
                  opacity: smoothstep(0.10, 0.22, p) * (1 - smoothstep(0.32, 0.44, p)),
                }}
              />

              {/* Front diagonal pocket folds */}
              <div className="fl-env-fold-left" />
              <div className="fl-env-fold-right" />
              <div className="fl-env-fold-bottom" />

              {/* Inscription on the envelope front */}
              <div
                className="fl-env-inscription"
                style={{ opacity: 1 - smoothstep(0.14, 0.30, p) }}
              >
                <span className="fl-env-code-tag">{'// note()'}</span>
                <span className="fl-env-title">The Letter to my Lover</span>
              </div>

              {/* 3D Hinged Top Flap */}
              <div
                className="fl-env-flap-hinge"
                style={{
                  transform: `rotateX(${flapAngle.toFixed(1)}deg)`,
                  zIndex: flapAngle > 90 ? 1 : 6,
                }}
              >
                <div className="fl-env-flap-face" />
              </div>

              {/* Crimson Wax Seal that glows & dissolves into stardust */}
              {sealDissolve < 0.99 && (
                <div
                  className="fl-env-seal"
                  style={{
                    opacity: 1 - sealDissolve,
                    transform: `translate(-50%, -50%) scale(${(1 + sealDissolve * 0.42).toFixed(3)})`,
                    filter: sealDissolve > 0.05 ? `blur(${(sealDissolve * 8).toFixed(1)}px)` : 'none',
                  }}
                  aria-hidden="true"
                >
                  <span className="fl-env-seal-glyph">♥</span>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ─── Unfolding Letter Paper Sheet (Zooms into Reading Focus) ─── */}
        {paperAppear > 0.005 && (
          <article
            className="fl-paper-card"
            style={{
              opacity: paperAppear,
              transform: `perspective(1200px) translate3d(0, ${paperRiseY.toFixed(1)}px, 0) rotateX(${paperTiltX.toFixed(1)}deg) scale(${paperZoom.toFixed(3)})`,
            }}
            aria-label="The Letter to my Lover"
          >
            {/* Subtle ASCII code border strips keeping the exact bouquet aesthetic */}
            <div className="fl-paper-ascii-top" aria-hidden="true">
              {'~; lily() bloom{}lily()  ::  letter{}  ::  present{}  morpho{}  ~;'}
            </div>

            {/* Subtle horizontal crease glow while unfolding */}
            {creaseOpacity > 0.01 && (
              <div
                className="fl-paper-crease"
                style={{ opacity: creaseOpacity }}
                aria-hidden="true"
              />
            )}

            <div className="fl-paper-inner">
              <div
                className="fl-paper-eyebrow"
                style={{
                  opacity: lineAlpha(0.46, 0.58),
                  transform: `translate3d(0, ${lineLift(0.46, 0.58).toFixed(1)}px, 0)`,
                }}
              >
                {'// The Letter to my Lover'}
              </div>

              <h2
                className="fl-paper-heading"
                style={{
                  opacity: lineAlpha(0.50, 0.64),
                  transform: `translate3d(0, ${lineLift(0.50, 0.64).toFixed(1)}px, 0)`,
                }}
              >
                I&apos;m so sorry
              </h2>

              <div className="fl-paper-body">
                <p
                  style={{
                    opacity: lineAlpha(0.58, 0.70),
                    transform: `translate3d(0, ${lineLift(0.58, 0.70).toFixed(1)}px, 0)`,
                  }}
                >
                  I know I can be clumsy with my words, and sometimes I end up hurting
                  the very person I only ever want to protect and make smile.
                </p>

                <p
                  style={{
                    opacity: lineAlpha(0.66, 0.78),
                    transform: `translate3d(0, ${lineLift(0.66, 0.78).toFixed(1)}px, 0)`,
                  }}
                >
                  If I ever made you feel unseen, tired, or sad — even for a single
                  second — I am truly sorry. You deserve patience, warmth, and someone
                  who always holds your heart gently, even on the hard days.
                </p>

                <p
                  style={{
                    opacity: lineAlpha(0.74, 0.86),
                    transform: `translate3d(0, ${lineLift(0.74, 0.86).toFixed(1)}px, 0)`,
                  }}
                >
                  So here are these flowers that will never wilt, and a quiet promise
                  that I&apos;m still learning, still trying, and still choosing you
                  every single day.
                </p>

                <p
                  className="fl-paper-plea"
                  style={{
                    opacity: lineAlpha(0.80, 0.91),
                    transform: `translate3d(0, ${lineLift(0.80, 0.91).toFixed(1)}px, 0)`,
                  }}
                >
                  Please forgive me, whatever I do.
                </p>
              </div>

              {/* Exact requested bottom-left signature: dear Omim / -Non */}
              <footer
                className="fl-paper-sign"
                style={{
                  opacity: lineAlpha(0.85, 0.96),
                  transform: `translate3d(0, ${lineLift(0.85, 0.96).toFixed(1)}px, 0)`,
                }}
              >
                <div className="fl-sign-dear">dear Omim</div>
                <div className="fl-sign-from">-Non</div>
              </footer>
            </div>

            <div className="fl-paper-ascii-bottom" aria-hidden="true">
              {'rose(){}  leaf()  ribbon[]  dear{}omim  forgive[]  bloom{}'}
            </div>
          </article>
        )}

        {/* Scroll to open letter prompt */}
        {cueOpacity > 0.01 && (
          <button
            type="button"
            className="fl-scroll-cue fl-letter-cue"
            style={{ opacity: cueOpacity }}
            onClick={toggleAutoRead}
          >
            <span>scroll to open letter</span>
            <span className="fl-scroll-line" aria-hidden="true" />
          </button>
        )}

        {/* Letter Controls */}
        <div className="fl-controls fl-letter-controls">
          <button
            type="button"
            className="fl-btn"
            onClick={onClose}
          >
            ← bouquet
          </button>
          <button
            type="button"
            className="fl-btn"
            data-active={autoReading}
            onClick={toggleAutoRead}
          >
            {autoReading ? 'pause' : 'auto'}
          </button>
        </div>

        {/* Matching right-edge hairline progress rail for the letter */}
        <div className="fl-progress-rail" aria-hidden="true">
          <div
            className="fl-progress-fill"
            style={{ height: `${Math.max(4, p * 100)}%` }}
          />
        </div>
      </div>
    </>
  );
}
