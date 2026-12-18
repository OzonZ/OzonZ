import { useCallback, useEffect, useRef, useState } from 'react';
import { FlowerEngine } from './FlowerEngine';
import FlowerAudioControl from './FlowerAudioControl';
import LetterExperience from './LetterExperience';
import { clamp, smoothstep } from './math';
import './flower.css';

function formatDegrees(deg) {
  const s = deg.toFixed(2);
  return s.padStart(6, '0');
}

function formatBloom(val) {
  const pct = Math.round(clamp(val, 0, 1) * 100);
  return `${String(pct).padStart(3, ' ')}%`;
}

export default function FlowerApp() {
  const runwayRef = useRef(null);
  const canvasRef = useRef(null);
  const engineRef = useRef(null);
  const letterPinRef = useRef(null);
  const paperTextRef = useRef(null);
  const hasReadLetterRef = useRef(false);
  const dragRef = useRef({ active: false, lastX: 0 });
  const autoScrollRafRef = useRef(null);

  const [webglError, setWebglError] = useState(null);
  const [autoPlaying, setAutoPlaying] = useState(false);
  const [letterOpen, setLetterOpen] = useState(false);
  const [letterInitP, setLetterInitP] = useState(0);
  const [letterZoomReady, setLetterZoomReady] = useState(0);
  const [brideSignature, setBrideSignature] = useState({ strokes: [], sealed: false });
  const [hud, setHud] = useState({
    scroll: 0,
    rotationDeg: 30,
    bloomMean: 0,
    letters: 0,
    close: 0,
  });

  const stopAutoPlay = useCallback(() => {
    if (autoScrollRafRef.current !== null) {
      cancelAnimationFrame(autoScrollRafRef.current);
      autoScrollRafRef.current = null;
    }
    setAutoPlaying(false);
    if (engineRef.current) engineRef.current.setAutoCinema(false);
  }, []);

  const openLetter = useCallback(
    (startP = 0) => {
      stopAutoPlay();
      hasReadLetterRef.current = true;
      if (letterPinRef.current) {
        letterPinRef.current.style.opacity = '0';
        letterPinRef.current.style.pointerEvents = 'none';
      }
      setLetterInitP(startP);
      setLetterOpen(true);
      if (engineRef.current) {
        engineRef.current.setHoverPause(false);
        engineRef.current.setLetterMode(true, startP);
      }
    },
    [stopAutoPlay]
  );

  const closeLetter = useCallback(() => {
    setLetterOpen(false);
    setLetterInitP(0);
    if (engineRef.current) {
      engineRef.current.setHoverPause(false);
      engineRef.current.setLetterMode(false);
    }
  }, []);

  const handleLetterProgress = useCallback((lp) => {
    if (engineRef.current) {
      engineRef.current.setLetterProgress(lp);
    }
  }, []);

  // Lock background page scroll while reading the scroll-driven 3D letter
  useEffect(() => {
    if (letterOpen) {
      document.documentElement.style.overflowY = 'hidden';
      document.body.style.overflowY = 'hidden';
    } else {
      document.documentElement.style.overflowY = '';
      document.body.style.overflowY = '';
    }
    return () => {
      document.documentElement.style.overflowY = '';
      document.body.style.overflowY = '';
    };
  }, [letterOpen]);

  // Initialize WebGL2 engine
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    let lastZoomReported = -1;
    const onEnvelopeProject = (proj) => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;

      // 1. Update 3D-tracked floating "The Letter to my Lover" pin — shows ONLY once before being opened, and only while facing viewer!
      const el = letterPinRef.current;
      if (el) {
        const vis =
          !hasReadLetterRef.current && proj.ready && proj.letterFocus < 0.08
            ? (proj.visibility ?? 0)
            : 0;
        if (vis <= 0.01) {
          el.style.opacity = '0';
          el.style.pointerEvents = 'none';
        } else {
          const rightPad = vw < 560 ? 195 : 260;
          const clampedX = clamp(proj.x, 24, Math.max(24, vw - rightPad));
          const clampedY = clamp(proj.y, 76, vh - 110);
          el.style.transform = `translate3d(${clampedX.toFixed(1)}px, ${clampedY.toFixed(1)}px, 0)`;
          el.style.opacity = vis.toFixed(3);
          el.style.pointerEvents = vis > 0.25 ? 'auto' : 'none';
        }
      }

      // 2. Lock pure letter typography directly inside the projected 3D WebGL2 ASCII paper inner frame!
      // On desktop (>= ref size): keeps exact current desktop layout untouched.
      // On mobile / narrow tablet: scales exact desktop layout proportionally so proportions match desktop 1:1!
      const paperEl = paperTextRef.current;
      if (paperEl && proj.paperRect) {
        const { cx, cy, w, h } = proj.paperRect;
        const availW = w * 0.81;
        const availH = h * 0.83;
        const refW = 444;
        const refH = 556;
        if (availW < refW || availH < refH || vw < 1024) {
          const s = Math.min(availW / refW, availH / refH);
          paperEl.dataset.scaled = 'true';
          paperEl.style.width = `${refW}px`;
          paperEl.style.height = `${refH}px`;
          paperEl.style.transformOrigin = 'center center';
          paperEl.style.transform = `translate3d(${(cx - refW * 0.5).toFixed(1)}px, ${(cy - refH * 0.5).toFixed(1)}px, 0) scale(${s.toFixed(4)})`;
        } else {
          const innerW = clamp(availW, 280, Math.min(vw * 0.88, 540));
          const innerH = clamp(availH, 330, vh * 0.80);
          paperEl.dataset.scaled = 'false';
          paperEl.style.width = `${innerW.toFixed(1)}px`;
          paperEl.style.height = `${innerH.toFixed(1)}px`;
          paperEl.style.transformOrigin = 'center center';
          paperEl.style.transform = `translate3d(${(cx - innerW * 0.5).toFixed(1)}px, ${(cy - innerH * 0.5).toFixed(1)}px, 0)`;
        }
      }

      if (Math.abs(proj.letterFocus - lastZoomReported) > 0.015) {
        lastZoomReported = proj.letterFocus;
        setLetterZoomReady(proj.letterFocus);
      }
    };

    let engine;
    try {
      engine = new FlowerEngine(
        canvas,
        (telemetry) => {
          setHud(telemetry);
        },
        onEnvelopeProject
      );
      engineRef.current = engine;
      engine.start();
    } catch (err) {
      setWebglError(err instanceof Error ? err.message : 'Unable to initialize WebGL2.');
      return undefined;
    }

    const onResize = () => engine.resize();
    window.addEventListener('resize', onResize, { passive: true });

    if ('scrollRestoration' in window.history) {
      window.history.scrollRestoration = 'manual';
    }

    const syncScroll = () => {
      const runway = runwayRef.current;
      if (!runway) return;
      const maxScroll = Math.max(runway.offsetHeight - window.innerHeight, 1);
      const p = clamp(window.scrollY / maxScroll, 0, 1);
      engine.setScroll(p);
    };

    const forceTop = () => {
      window.scrollTo(0, 0);
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
      engine.resetToStart();
    };

    const params = new URLSearchParams(window.location.search);
    const hasExplicitP = params.has('p');
    const initialP = parseFloat(params.get('p') ?? '');
    const hasExplicitLetter = params.has('letter');
    const initialLetterP = parseFloat(params.get('letter') ?? '');
    let resetRaf1 = null;
    let resetRaf2 = null;

    if (hasExplicitP && !Number.isNaN(initialP) && runwayRef.current) {
      const clampedP = clamp(initialP, 0, 1);
      const maxScroll = Math.max(runwayRef.current.offsetHeight - window.innerHeight, 1);
      window.scrollTo(0, Math.round(clampedP * maxScroll));
      engine.scroll = clampedP;
      engine.targetScroll = clampedP;
      if (hasExplicitLetter && !Number.isNaN(initialLetterP)) {
        const lp = clamp(initialLetterP, 0, 1);
        hasReadLetterRef.current = true;
        setLetterInitP(lp);
        setLetterOpen(true);
        engine.setLetterMode(true, lp);
        engine.letterFocus = 1;
        setLetterZoomReady(1);
      }
    } else {
      forceTop();
      resetRaf1 = requestAnimationFrame(() => {
        forceTop();
        resetRaf2 = requestAnimationFrame(forceTop);
      });
    }

    const mountTime = performance.now();
    const onBeforeUnload = () => {
      if (!hasExplicitP) {
        window.scrollTo(0, 0);
      }
    };
    const onPageShow = (e) => {
      if (!hasExplicitP && (e.persisted || performance.now() - mountTime < 600)) {
        forceTop();
      }
    };

    window.addEventListener('scroll', syncScroll, { passive: true });
    window.addEventListener('beforeunload', onBeforeUnload);
    window.addEventListener('pageshow', onPageShow);

    const onManualInput = () => {
      if (autoScrollRafRef.current !== null) {
        cancelAnimationFrame(autoScrollRafRef.current);
        autoScrollRafRef.current = null;
        setAutoPlaying(false);
        engine.setAutoCinema(false);
      }
    };
    window.addEventListener('wheel', onManualInput, { passive: true });
    window.addEventListener('touchstart', onManualInput, { passive: true });

    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', syncScroll);
      window.removeEventListener('beforeunload', onBeforeUnload);
      window.removeEventListener('pageshow', onPageShow);
      window.removeEventListener('wheel', onManualInput);
      window.removeEventListener('touchstart', onManualInput);
      if (resetRaf1 !== null) cancelAnimationFrame(resetRaf1);
      if (resetRaf2 !== null) cancelAnimationFrame(resetRaf2);
      if (autoScrollRafRef.current !== null) {
        cancelAnimationFrame(autoScrollRafRef.current);
        autoScrollRafRef.current = null;
      }
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const startAutoPlay = useCallback(() => {
    const runway = runwayRef.current;
    if (!runway) return;
    if (autoScrollRafRef.current !== null) {
      stopAutoPlay();
      return;
    }
    const maxScroll = Math.max(runway.offsetHeight - window.innerHeight, 1);
    if (window.scrollY >= maxScroll * 0.96) {
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
    setAutoPlaying(true);
    if (engineRef.current) engineRef.current.setAutoCinema(true);

    let lastTs = performance.now();
    const speedPerSec = maxScroll / 22.0;

    const step = (now) => {
      const dt = Math.min((now - lastTs) / 1000, 0.05);
      lastTs = now;
      const cur = window.scrollY;
      const next = Math.min(cur + speedPerSec * dt, maxScroll);
      window.scrollTo(0, next);
      if (next >= maxScroll - 1) {
        autoScrollRafRef.current = null;
        setAutoPlaying(false);
        return;
      }
      autoScrollRafRef.current = requestAnimationFrame(step);
    };
    autoScrollRafRef.current = requestAnimationFrame(step);
  }, [stopAutoPlay]);

  const handleReplay = useCallback(() => {
    closeLetter();
    stopAutoPlay();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [closeLetter, stopAutoPlay]);

  const handlePointerDown = (e) => {
    if (letterOpen) return;
    dragRef.current.active = true;
    dragRef.current.lastX = e.clientX;
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const handlePointerMove = (e) => {
    if (!dragRef.current.active || !engineRef.current || letterOpen) return;
    const dx = e.clientX - dragRef.current.lastX;
    dragRef.current.lastX = e.clientX;
    engineRef.current.addDragYaw(dx * 0.008);
  };

  const handlePointerUp = () => {
    dragRef.current.active = false;
  };

  const heroFade = 1 - smoothstep(0.015, 0.145, hud.scroll);
  const heroLift = -smoothstep(0.0, 0.15, hud.scroll) * 44;
  const heroBlur = smoothstep(0.03, 0.145, hud.scroll) * 8;
  const cueOpacity = 1 - smoothstep(0.01, 0.09, hud.scroll);
  const closingOpacity = smoothstep(0.93, 0.99, hud.scroll) * (1 - smoothstep(0.0, 0.35, letterZoomReady));

  return (
    <div ref={runwayRef} className="fl-runway">
      <div className="fl-stage">
        <canvas
          ref={canvasRef}
          className="fl-canvas"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
        />

        {webglError && (
          <div className="fl-fallback">
            <h1 className="fl-title">present to you</h1>
            <p className="fl-subtitle">please forgive me whatever I do</p>
            <p style={{ marginTop: '1.2rem', fontSize: '0.78rem', opacity: 0.6 }}>
              {webglError}
            </p>
          </div>
        )}

        {/* Screen 1 Poetic Header */}
        {!webglError && heroFade > 0.004 && (
          <header
            className="fl-hero"
            style={{
              opacity: heroFade,
              transform: `translate3d(0, ${heroLift}px, 0)`,
              filter: heroBlur > 0.2 ? `blur(${heroBlur.toFixed(1)}px)` : 'none',
            }}
          >
            <span className="fl-eyebrow">for you</span>
            <h1 className="fl-title">present to you</h1>
            <p className="fl-subtitle">please forgive me whatever I do</p>
          </header>
        )}

        {/* Whispered Closing Line at Full Bloom */}
        {closingOpacity > 0.01 && (
          <div className="fl-caption" style={{ opacity: closingOpacity }}>
            please forgive me whatever I do
          </div>
        )}

        {/* 60fps 3D-Tracked Clickable Envelope Hotspot ("The Letter to my Lover") — NO inline style prop so React never resets it! */}
        <button
          ref={letterPinRef}
          type="button"
          className="fl-letter-pin"
          onClick={() => openLetter(0)}
          onMouseEnter={() => engineRef.current?.setHoverPause(true)}
          onMouseLeave={() => engineRef.current?.setHoverPause(false)}
          aria-label="Open The Letter to my Lover"
        >
          <span className="fl-pin-dot" aria-hidden="true" />
          <span className="fl-pin-stem" aria-hidden="true" />
          <span className="fl-pin-card">
            <span className="fl-pin-title">The Letter to my Lover</span>
            <span className="fl-pin-hint">click to read</span>
          </span>
        </button>

        {/* Scroll Cue (Screen 1) */}
        {cueOpacity > 0.01 && !letterOpen && (
          <button
            type="button"
            className="fl-scroll-cue"
            style={{ opacity: cueOpacity }}
            onClick={startAutoPlay}
            aria-label="Scroll or click to unwrap the present"
          >
            <span>scroll to open</span>
            <span className="fl-scroll-line" aria-hidden="true" />
          </button>
        )}

        {/* Bottom-Left Monospace HUD (fades gently away while reading letter) */}
        <aside
          className="fl-hud"
          style={{ opacity: 1 - smoothstep(0.15, 0.65, letterZoomReady) }}
          aria-label="Bouquet telemetry"
        >
          <div className="fl-hud-name">present.for.you</div>
          <div className="fl-hud-stat">
            {`rotation ${formatDegrees(hud.rotationDeg)}°   bloom ${formatBloom(hud.bloomMean)}`}
          </div>
          <div className="fl-hud-stat">{`letters ${hud.letters.toLocaleString()}`}</div>
        </aside>

        {/* Bottom-Right Minimal Controls */}
        {!letterOpen && (
          <div className="fl-controls">
            {hud.scroll > 0.28 && (
              <button type="button" className="fl-btn" onClick={handleReplay}>
                replay
              </button>
            )}
            <button
              type="button"
              className="fl-btn"
              data-active={autoPlaying}
              onClick={startAutoPlay}
            >
              {autoPlaying ? 'pause' : 'auto'}
            </button>
          </div>
        )}

        {/* Right-Edge Progress Hairline (bouquet mode) */}
        {!letterOpen && (
          <div className="fl-progress-rail" aria-hidden="true">
            <div
              className="fl-progress-fill"
              style={{ height: `${Math.max(4, hud.scroll * 100)}%` }}
            />
          </div>
        )}

        {/* Bottom-Left Persistent Audio Controller (Dept - Bloom: On/Off + Volume -/+) */}
        <FlowerAudioControl />

        {/* Native 3D WebGL2 Scroll-Driven Letter Overlay — unmounts cleanly when closed so reopening always starts fresh at p=0! */}
        {letterOpen && (
          <LetterExperience
            zoomReady={letterZoomReady}
            initialProgress={letterInitP}
            paperTextRef={paperTextRef}
            signature={brideSignature}
            onSignatureChange={setBrideSignature}
            onProgressChange={handleLetterProgress}
            onClose={closeLetter}
          />
        )}
      </div>
    </div>
  );
}
