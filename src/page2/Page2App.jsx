import { useCallback, useEffect, useRef, useState } from 'react';
import { Settings, Volume2, VolumeX, X } from 'lucide-react';
import { CycletronAudioEngine } from './audioEngine';
import QuestionCard from './QuestionCard';
import { INTERACTIVE_SCALE } from './songData';
import { VectorNexusBackground } from './visualizers';
import './page2.css';

export default function Page2App() {
  const [engine] = useState(() => new CycletronAudioEngine());
  const canvasRef = useRef(null);
  const bgRef = useRef(null);
  const settingsWrapRef = useRef(null);
  const userPausedRef = useRef(false);

  const [isPlaying, setIsPlaying] = useState(false);
  const [volume, setVolume] = useState(() => Math.round(engine.volume * 100));
  const [needsGesture, setNeedsGesture] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);

  // Sync playing & volume state from audio engine
  useEffect(() => {
    return engine.onStateChange((snap) => {
      setIsPlaying(snap.isPlaying);
      setVolume(Math.round(snap.volume * 100));
      if (snap.isPlaying) setNeedsGesture(false);
    });
  }, [engine]);

  // Attempt autoplay on load; if browser suspends Web Audio, unlock seamlessly on first gesture
  useEffect(() => {
    let active = true;

    const tryAutoStart = () => {
      if (userPausedRef.current) return;
      try {
        const ctx = engine.initContext();
        if (ctx.state === 'running') {
          engine.play();
          if (active) setNeedsGesture(false);
        } else {
          if (active) setNeedsGesture(true);
          ctx.resume().then(() => {
            if (active && !userPausedRef.current && ctx.state === 'running') {
              engine.play();
              setNeedsGesture(false);
            }
          }).catch(() => {});
        }
      } catch {
        if (active) setNeedsGesture(true);
      }
    };

    tryAutoStart();

    const unlockOnGesture = (e) => {
      if (e.target?.closest?.('.pf-settings-wrap')) return;
      if (userPausedRef.current || engine.isPlaying) return;
      engine.play().then(() => {
        if (active && !userPausedRef.current && engine.ctx?.state === 'running') {
          setNeedsGesture(false);
        }
      }).catch(() => {});
    };

    window.addEventListener('pointerdown', unlockOnGesture, { passive: true });
    window.addEventListener('keydown', unlockOnGesture, { passive: true });
    return () => {
      active = false;
      window.removeEventListener('pointerdown', unlockOnGesture);
      window.removeEventListener('keydown', unlockOnGesture);
      engine.pause();
    };
  }, [engine]);

  // Close settings popover on outside click or Escape
  useEffect(() => {
    if (!settingsOpen) return;
    const onPointerDown = (e) => {
      if (settingsWrapRef.current && !settingsWrapRef.current.contains(e.target)) {
        setSettingsOpen(false);
      }
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setSettingsOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [settingsOpen]);

  // Mount locked full-screen Pink Vector Nexus 60fps background
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const bg = new VectorNexusBackground(canvas);
    bgRef.current = bg;

    const handleResize = () => {
      bg.resize(window.innerWidth, window.innerHeight);
    };
    handleResize();
    window.addEventListener('resize', handleResize);

    let rafId = 0;
    let lastTime = performance.now();

    const loop = (now) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      const frame = engine.sampleFrame(dt);
      bg.render(dt, frame);
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
    };
  }, [engine]);

  // Toggle background music on/off inside Settings
  const handleToggleMusic = useCallback(async () => {
    if (engine.isPlaying) {
      userPausedRef.current = true;
      engine.pause();
    } else {
      userPausedRef.current = false;
      setNeedsGesture(false);
      await engine.play();
    }
  }, [engine]);

  const handleVolumeChange = useCallback(
    (e) => {
      const nextPct = Number(e.target.value);
      setVolume(nextPct);
      engine.setVolume(nextPct / 100);
    },
    [engine]
  );

  // Soft sakura pulse + F-major chime when answering questions
  const handleInteractPulse = useCallback(
    (idx = 0) => {
      const noteObj = INTERACTIVE_SCALE[(idx + 2) % INTERACTIVE_SCALE.length];
      if (!userPausedRef.current) {
        engine.playInteractiveNote(noteObj.midi, {
          brightness: 0.58,
          pan: 0.5,
          gain: 0.14,
          style: 'chime',
        });
      }
      bgRef.current?.triggerPulse(window.innerWidth * 0.5, window.innerHeight * 0.5, 338);
    },
    [engine]
  );

  const handleCompleteChime = useCallback(() => {
    if (!userPausedRef.current) {
      [65, 69, 72, 77].forEach((midi, i) => {
        setTimeout(() => {
          engine.playInteractiveNote(midi, {
            brightness: 0.72,
            pan: 0.35 + i * 0.1,
            gain: 0.14,
            style: 'bell',
          });
        }, i * 110);
      });
    }
    bgRef.current?.triggerPulse(window.innerWidth * 0.5, window.innerHeight * 0.5, 338);
  }, [engine]);

  // Ambient chime & warm rose ripple when tapping the background
  const handleCanvasPointerDown = useCallback(
    (e) => {
      const bg = bgRef.current;
      const w = window.innerWidth || 1;
      const h = window.innerHeight || 1;
      const xNorm = Math.min(1, Math.max(0, e.clientX / w));
      const yNorm = Math.min(1, Math.max(0, 1 - e.clientY / h));

      if (!engine.isPlaying && !userPausedRef.current) {
        engine.play().catch(() => {});
      }

      const idx = Math.min(
        INTERACTIVE_SCALE.length - 1,
        Math.floor(xNorm * INTERACTIVE_SCALE.length)
      );
      const noteObj = INTERACTIVE_SCALE[idx];
      if (!userPausedRef.current) {
        engine.playInteractiveNote(noteObj.midi, {
          brightness: 0.4 + yNorm * 0.55,
          pan: xNorm,
          gain: 0.18,
          style: yNorm > 0.62 ? 'bell' : 'chime',
        });
      }
      bg?.triggerPulse(e.clientX, e.clientY, 326 + xNorm * 24);
    },
    [engine]
  );

  return (
    <div className="pf-page">
      {/* Locked full-screen Pink Vector Nexus music-reactive canvas */}
      <canvas
        ref={canvasRef}
        className="pf-bg-canvas"
        onPointerDown={handleCanvasPointerDown}
        onPointerMove={(e) => bgRef.current?.setPointer(e.clientX, e.clientY, true)}
        onPointerLeave={() => bgRef.current?.setPointer(0, 0, false)}
      />

      {/* Semi-transparent black velvet veil over the background visual */}
      <div className="pf-dark-overlay" aria-hidden="true" />

      {/* Centered Frosted Blush-Glass Question Card */}
      <QuestionCard
        onInteractPulse={handleInteractPulse}
        onCompleteChime={handleCompleteChime}
      />

      {/* Minimal Rose-Glass Settings Button & Audio Popover */}
      <div className="pf-settings-wrap" ref={settingsWrapRef}>
        <button
          type="button"
          className={`pf-settings-btn ${settingsOpen ? 'is-open' : ''}`}
          onClick={() => setSettingsOpen((v) => !v)}
          aria-label="Settings"
          aria-expanded={settingsOpen}
          aria-controls="pfSettingsPanel"
          title="Settings"
        >
          <Settings size={17} />
        </button>

        {settingsOpen && (
          <div id="pfSettingsPanel" className="pf-settings-panel" role="dialog" aria-label="Settings">
            <div className="pf-settings-header">
              <span className="pf-settings-title">SETTINGS</span>
              <button
                type="button"
                className="pf-settings-close"
                onClick={() => setSettingsOpen(false)}
                aria-label="Close settings"
              >
                <X size={13} />
              </button>
            </div>

            <div className="pf-settings-row">
              <div className="pf-settings-label-group">
                {isPlaying ? <Volume2 size={15} color="#ffb1c4" /> : <VolumeX size={15} color="#a8898f" />}
                <div>
                  <div className="pf-settings-label">Sound</div>
                  <div className="pf-settings-sub">PINK FIZZ · 82 BPM</div>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={isPlaying}
                aria-label="Toggle Sound"
                className={`pf-switch ${isPlaying ? 'on' : ''}`}
                onClick={handleToggleMusic}
              >
                <span className="pf-switch-thumb" />
              </button>
            </div>

            <div className="pf-settings-vol">
              <div className="pf-settings-vol-top">
                <label htmlFor="pfVolumeSlider" className="pf-settings-label">
                  Volume
                </label>
                <span className="pf-settings-val">{volume}%</span>
              </div>
              <input
                id="pfVolumeSlider"
                name="pfVolumeSlider"
                type="range"
                min="0"
                max="100"
                value={volume}
                onChange={handleVolumeChange}
                className="pf-range"
              />
            </div>
          </div>
        )}
      </div>

      {/* Subtle bottom audio unlock hint */}
      {needsGesture && !isPlaying && (
        <div className="pf-hint" aria-live="polite">
          Tap anywhere to start music
        </div>
      )}
    </div>
  );
}
