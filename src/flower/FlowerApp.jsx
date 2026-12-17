import { useCallback, useEffect, useRef, useState } from 'react';
import { FlowerEngine } from './FlowerEngine';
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
  const dragRef = useRef({ active: false, lastX: 0 });
  const autoScrollRafRef = useRef(null);

  const [webglError, setWebglError] = useState(null);
  const [autoPlaying, setAutoPlaying] = useState(false);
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

  // Initialize WebGL2 engine
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    let engine;
    try {
      engine = new FlowerEngine(canvas, (telemetry) => {
        setHud(telemetry);
      });
      engineRef.current = engine;
      engine.start();
    } catch (err) {
      setWebglError(err instanceof Error ? err.message : 'Unable to initialize WebGL2.');
      return undefined;
    }

    const onResize = () => engine.resize();
    window.addEventListener('resize', onResize, { passive: true });

    // Always disable native browser scroll restoration so F5 / Ctrl+R restarts at "present to you"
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

    // Optional query parameter ?p=0.0..1.0 to start at a specific scroll stage
    const params = new URLSearchParams(window.location.search);
    const hasExplicitP = params.has('p');
    const initialP = parseFloat(params.get('p') ?? '');
    let resetRaf1 = null;
    let resetRaf2 = null;

    if (hasExplicitP && !Number.isNaN(initialP) && runwayRef.current) {
      const clampedP = clamp(initialP, 0, 1);
      const maxScroll = Math.max(runwayRef.current.offsetHeight - window.innerHeight, 1);
      window.scrollTo(0, Math.round(clampedP * maxScroll));
      engine.scroll = clampedP;
      engine.targetScroll = clampedP;
    } else {
      forceTop();
      // Guard against delayed browser scroll restoration after DOMContentLoaded / load
      resetRaf1 = requestAnimationFrame(() => {
        forceTop();
        resetRaf2 = requestAnimationFrame(forceTop);
      });
    }

    const onBeforeUnload = () => {
      if (!hasExplicitP) {
        window.scrollTo(0, 0);
      }
    };
    const mountTime = performance.now();
    const onPageShow = (e) => {
      if (!hasExplicitP && (e.persisted || performance.now() - mountTime < 600)) {
        forceTop();
      }
    };

    window.addEventListener('scroll', syncScroll, { passive: true });
    window.addEventListener('beforeunload', onBeforeUnload);
    window.addEventListener('pageshow', onPageShow);

    // Cancel auto-cinema immediately on manual wheel / touch input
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

  // Auto-cinema smooth scroll driver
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
    // Smooth ~22 second cinematic glide so empty cone spin + stems + roses + lilies + closeup all shine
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
    stopAutoPlay();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [stopAutoPlay]);

  // Pointer drag to orbit horizontally
  const handlePointerDown = (e) => {
    dragRef.current.active = true;
    dragRef.current.lastX = e.clientX;
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const handlePointerMove = (e) => {
    if (!dragRef.current.active || !engineRef.current) return;
    const dx = e.clientX - dragRef.current.lastX;
    dragRef.current.lastX = e.clientX;
    engineRef.current.addDragYaw(dx * 0.008);
  };

  const handlePointerUp = () => {
    dragRef.current.active = false;
  };

  // Hero text dissolve synced smoothly with scroll 0.00 -> 0.15
  const heroFade = 1 - smoothstep(0.015, 0.145, hud.scroll);
  const heroLift = -smoothstep(0.0, 0.15, hud.scroll) * 44;
  const heroBlur = smoothstep(0.03, 0.145, hud.scroll) * 8;

  const cueOpacity = 1 - smoothstep(0.01, 0.09, hud.scroll);

  // Subtle closing whisper once the full bouquet finishes blooming
  const closingOpacity = smoothstep(0.93, 0.99, hud.scroll);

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

        {/* Scroll Cue (also triggers gentle auto-unwrap on click) */}
        {cueOpacity > 0.01 && (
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

        {/* Bottom-Left Monospace HUD (exact lily_bouquet.py style) */}
        <aside className="fl-hud" aria-label="Bouquet telemetry">
          <div className="fl-hud-name">present.for.you</div>
          <div className="fl-hud-stat">
            {`rotation ${formatDegrees(hud.rotationDeg)}°   bloom ${formatBloom(hud.bloomMean)}`}
          </div>
          <div className="fl-hud-stat">{`letters ${hud.letters.toLocaleString()}`}</div>
        </aside>

        {/* Bottom-Right Minimal Controls */}
        <div className="fl-controls">
          {hud.scroll > 0.28 && (
            <button
              type="button"
              className="fl-btn"
              onClick={handleReplay}
            >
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

        {/* Right-Edge Progress Hairline */}
        <div className="fl-progress-rail" aria-hidden="true">
          <div
            className="fl-progress-fill"
            style={{ height: `${Math.max(4, hud.scroll * 100)}%` }}
          />
        </div>
      </div>
    </div>
  );
}
