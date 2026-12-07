import { useCallback, useEffect, useRef, useState } from 'react';
import { CycletronAudioEngine } from './audioEngine';
import { SequenceGridCanvas, SignalScopeCanvas } from './SequenceWidgets';
import {
  DEFAULT_STRUDEL_CODE,
  INTERACTIVE_SCALE,
  SECTIONS,
  TOTAL_BARS,
  TRACKS,
  parseStrudelConfig,
} from './songData';
import { InteractiveVisualizerStage, VISUALIZER_MODES } from './visualizers';
import './page2.css';

export default function Page2App() {
  const engineRef = useRef(null);
  const stageRef = useRef(null);
  const canvasRef = useRef(null);
  const frameRef = useRef(null);
  const lastDragNoteTimeRef = useRef(0);

  if (!engineRef.current) {
    engineRef.current = new CycletronAudioEngine();
  }

  // UI state
  const [hasStarted, setHasStarted] = useState(false);
  const [transport, setTransport] = useState(() => engineRef.current.getStateSnapshot());
  const [hudStats, setHudStats] = useState({
    cycle: 0,
    bar: 0,
    beat: 1,
    sectionId: 'intro',
    sectionLabel: 'Intro',
    chordName: 'Fmaj7',
    voices: 0,
    trackEnergy: Object.fromEntries(TRACKS.map((t) => [t.id, 0])),
    pendingSwapLabel: null,
  });

  const [vizModeId, setVizModeId] = useState(VISUALIZER_MODES[0].id);
  const [autoCycleViz, setAutoCycleViz] = useState(false);
  const [interactMode, setInteractMode] = useState('notes'); // 'notes' | 'marbles' | 'fx'
  const [seqView, setSeqView] = useState('cycle'); // 'cycle' | 'piano' | 'fft'
  const [showCode, setShowCode] = useState(false);
  const [showSidebar, setShowSidebar] = useState(() => window.innerWidth >= 960);
  const [stageMode, setStageMode] = useState(false);
  const [scanlines, setScanlines] = useState(true);
  const [codeText, setCodeText] = useState(DEFAULT_STRUDEL_CODE);
  const [evalNotice, setEvalNotice] = useState('Ready · non.strudel');
  const [litKeyIndex, setLitKeyIndex] = useState(-1);

  const autoCycleRef = useRef(autoCycleViz);
  autoCycleRef.current = autoCycleViz;
  const interactModeRef = useRef(interactMode);
  interactModeRef.current = interactMode;

  // Subscribe to engine state changes
  useEffect(() => {
    const engine = engineRef.current;
    return engine.onStateChange((snap) => setTransport(snap));
  }, []);

  // Initialize visualizer canvas & 60fps loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const engine = engineRef.current;

    const stage = new InteractiveVisualizerStage(canvas, {
      onMarbleBounce: (midi, xNorm, yNorm) => {
        engine.playInteractiveNote(midi, {
          brightness: Math.min(1, Math.max(0.25, yNorm)),
          pan: xNorm,
          gain: 0.16,
          style: 'bell',
        });
      },
    });
    stageRef.current = stage;

    const handleResize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const rect = parent.getBoundingClientRect();
      stage.resize(rect.width, rect.height);
    };
    handleResize();
    const ro = new ResizeObserver(handleResize);
    if (canvas.parentElement) ro.observe(canvas.parentElement);

    let rafId = 0;
    let lastTime = performance.now();
    let lastHudUpdate = 0;
    let lastAutoBarBucket = -1;

    const loop = (now) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const frame = engine.sampleFrame(dt);
      frameRef.current = frame;

      // Auto-cycle visualizers every 8 bars when enabled
      if (autoCycleRef.current && frame.isPlaying) {
        const bucket = Math.floor(frame.rawCycle / 8);
        if (lastAutoBarBucket !== -1 && bucket !== lastAutoBarBucket) {
          const next = stage.nextMode(1);
          setVizModeId(next.id);
        }
        lastAutoBarBucket = bucket;
      } else {
        lastAutoBarBucket = -1;
      }

      stage.render(dt, frame);

      // Throttle React HUD state updates to ~15fps so UI stays buttery smooth
      if (now - lastHudUpdate > 66) {
        lastHudUpdate = now;
        setHudStats({
          cycle: frame.cycle,
          bar: frame.bar,
          beat: frame.beat,
          sectionId: frame.section.id,
          sectionLabel: frame.section.label,
          chordName: frame.chordName,
          voices: frame.activeVoices,
          trackEnergy: { ...frame.trackEnergy },
          pendingSwapLabel: engine.pendingSwap
            ? `${engine.pendingSwap.label} (${Math.max(0, engine.pendingSwap.targetCycle - frame.rawCycle).toFixed(1)})`
            : null,
        });
      }

      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, []);

  // Trigger an interactive note at canvas coordinates
  const triggerCanvasInteraction = useCallback(
    (clientX, clientY, isDrag = false, shiftKey = false) => {
      const canvas = canvasRef.current;
      const stage = stageRef.current;
      const engine = engineRef.current;
      if (!canvas || !stage) return;

      const rect = canvas.getBoundingClientRect();
      const px = clientX - rect.left;
      const py = clientY - rect.top;
      const xNorm = Math.min(1, Math.max(0, px / rect.width));
      const yNorm = Math.min(1, Math.max(0, 1 - py / rect.height));

      stage.setPointer(px, py, true, true);

      const mode = shiftKey ? 'fx' : interactModeRef.current;
      if (mode === 'fx') {
        engine.initContext();
        engine.setFxWarp(true, xNorm, yNorm);
        return;
      }

      const now = performance.now();
      if (isDrag && now - lastDragNoteTimeRef.current < (mode === 'marbles' ? 140 : 110)) {
        return;
      }
      lastDragNoteTimeRef.current = now;

      const idx = Math.min(
        INTERACTIVE_SCALE.length - 1,
        Math.floor(xNorm * INTERACTIVE_SCALE.length)
      );
      const noteObj = INTERACTIVE_SCALE[idx];
      const hue = 185 + (idx / INTERACTIVE_SCALE.length) * 145;

      if (mode === 'marbles') {
        // Switch automatically to Marble Drop if user picks Drop Marbles
        if (stage.getCurrentMode().id !== 'marble-drop') {
          stage.setMode('marble-drop');
          setVizModeId('marble-drop');
        }
        engine.playInteractiveNote(noteObj.midi, {
          brightness: 0.35 + yNorm * 0.6,
          pan: xNorm,
          gain: 0.14,
          style: 'chime',
        });
        stage.spawnInteractiveBurst(px, py, {
          label: noteObj.label,
          hue,
          dropMarble: true,
          midi: noteObj.midi,
        });
      } else {
        engine.playInteractiveNote(noteObj.midi, {
          brightness: yNorm,
          pan: xNorm,
          gain: isDrag ? 0.18 : 0.27,
          style: yNorm > 0.62 ? 'bell' : 'chime',
        });
        stage.spawnInteractiveBurst(px, py, {
          label: noteObj.label,
          hue,
          dropMarble: stage.getCurrentMode().id === 'marble-drop',
          midi: noteObj.midi,
        });
      }
    },
    []
  );

  // Play note via mini-pad or keyboard
  const triggerScalePad = useCallback((idx) => {
    const noteObj = INTERACTIVE_SCALE[idx];
    if (!noteObj) return;
    const engine = engineRef.current;
    const stage = stageRef.current;
    const xNorm = (idx + 0.5) / INTERACTIVE_SCALE.length;
    engine.playInteractiveNote(noteObj.midi, {
      brightness: 0.45 + xNorm * 0.45,
      pan: xNorm,
      gain: 0.25,
      style: idx >= 7 ? 'bell' : 'chime',
    });
    if (stage) {
      stage.spawnInteractiveBurst(stage.width * xNorm, stage.height * (0.68 - xNorm * 0.38), {
        label: noteObj.label,
        hue: 185 + xNorm * 145,
        dropMarble: stage.getCurrentMode().id === 'marble-drop',
        midi: noteObj.midi,
      });
    }
    setLitKeyIndex(idx);
    setTimeout(() => setLitKeyIndex((prev) => (prev === idx ? -1 : prev)), 180);
  }, []);

  const handleLaunchPlay = useCallback(async () => {
    setHasStarted(true);
    await engineRef.current.play();
  }, []);

  const handleTogglePlay = useCallback(async () => {
    setHasStarted(true);
    await engineRef.current.togglePlay();
  }, []);

  const handleEvalCode = useCallback(() => {
    const { config } = parseStrudelConfig(codeText);
    engineRef.current.applyPatternConfig(config);
    setEvalNotice(`Evaluated @ ${config.bpm} BPM (${new Date().toLocaleTimeString()})`);
    if (!engineRef.current.isPlaying) {
      setHasStarted(true);
      engineRef.current.play();
    }
  }, [codeText]);

  const handleResetCode = useCallback(() => {
    setCodeText(DEFAULT_STRUDEL_CODE);
    const { config } = parseStrudelConfig(DEFAULT_STRUDEL_CODE);
    engineRef.current.applyPatternConfig(config);
    setEvalNotice('Restored original non.strudel (PINK FIZZ)');
  }, []);

  const handleSelectViz = useCallback((idOrStep, isStep = false) => {
    const stage = stageRef.current;
    if (!stage) return;
    const mode = isStep ? stage.nextMode(idOrStep) : stage.setMode(idOrStep);
    setVizModeId(mode.id);
  }, []);

  // Global keyboard shortcuts (Transport, Viz switch, Stage Mode, Playable F-Major keys!)
  useEffect(() => {
    const onKeyDown = (e) => {
      const tag = e.target?.tagName;
      const inInput = tag === 'TEXTAREA' || tag === 'INPUT' || tag === 'SELECT';

      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        if (inInput) handleEvalCode();
        else handleTogglePlay();
        return;
      }
      if (e.key === 'Escape') {
        if (stageMode) {
          setStageMode(false);
        } else {
          engineRef.current.stop();
        }
        return;
      }
      if (inInput) return;

      if (e.code === 'Space') {
        e.preventDefault();
        handleTogglePlay();
      } else if (e.key === ']') {
        handleSelectViz(1, true);
      } else if (e.key === '[') {
        handleSelectViz(-1, true);
      } else if (e.key === 'F' && e.shiftKey) {
        setStageMode((v) => !v);
      } else {
        const lower = e.key.toLowerCase();
        const padIdx = INTERACTIVE_SCALE.findIndex((n) => n.key === lower);
        if (padIdx >= 0 && !e.repeat) {
          e.preventDefault();
          triggerScalePad(padIdx);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleEvalCode, handleSelectViz, handleTogglePlay, stageMode, triggerScalePad]);

  const qLabel =
    transport.pendingSwapLabel ||
    (transport.launchQuantum === 0 ? 'Q ·' : `Q ${transport.launchQuantum}`);

  return (
    <div className={`c-app ${scanlines ? 'has-scanlines' : ''}`}>
      {/* ─── Header Transport Bar (hidden in Stage Mode) ─────────────────── */}
      {!stageMode && (
        <header className="c-header">
          <div className="c-header-left">
            <a className="c-home-link" href="./index.html" title="Return to OzonZ Home">
              ← OzonZ
            </a>
            <div className="c-brand">
              <span className="c-brand-title">CYCLETRON</span>
              <span className="c-brand-sub">PINK FIZZ · non.strudel</span>
            </div>
          </div>

          <div className="c-header-center">
            <button
              type="button"
              className="c-btn"
              onClick={() => engineRef.current.skipBars(-4)}
              title="Back 4 bars"
            >
              ◀ 4
            </button>
            <button
              type="button"
              className={`c-btn ${transport.isPlaying ? 'c-btn--playing' : 'c-btn--primary'}`}
              onClick={handleTogglePlay}
              title="Play / Pause (Space or Ctrl+Enter)"
            >
              {transport.isPlaying ? '❚❚ Pause' : '▶ Play'}
            </button>
            <button
              type="button"
              className="c-btn c-btn--danger"
              onClick={() => engineRef.current.stop()}
              title="Stop & rewind (Esc)"
            >
              ■ Stop
            </button>
            <button
              type="button"
              className="c-btn"
              onClick={() => engineRef.current.skipBars(4)}
              title="Forward 4 bars"
            >
              4 ▶
            </button>

            <button
              type="button"
              className={`c-btn ${hudStats.pendingSwapLabel ? 'c-btn--pulse' : transport.launchQuantum > 0 ? 'c-btn--active' : ''}`}
              onClick={() => engineRef.current.cycleLaunchQuantum()}
              title="Launch Quantization: holds pattern/mixer/section moves until the next bar boundary"
            >
              {hudStats.pendingSwapLabel || qLabel}
            </button>

            <div className="c-control-pill" title="Tempo (40–200 BPM)">
              <span>BPM</span>
              <input
                type="range"
                min="40"
                max="160"
                value={transport.bpm}
                onChange={(e) => engineRef.current.setBpm(Number(e.target.value))}
              />
              <input
                type="number"
                className="c-bpm-input"
                min="40"
                max="200"
                value={transport.bpm}
                onChange={(e) => engineRef.current.setBpm(Number(e.target.value))}
              />
            </div>

            <div className="c-control-pill" title="Master Volume">
              <span>VOL</span>
              <input
                type="range"
                min="0"
                max="130"
                value={Math.round(transport.volume * 100)}
                onChange={(e) => engineRef.current.setVolume(Number(e.target.value) / 100)}
              />
            </div>
          </div>

          <div className="c-header-right">
            <button
              type="button"
              className="c-btn"
              onClick={() => handleSelectViz(-1, true)}
              title="Previous visualizer ([)"
            >
              ‹
            </button>
            <select
              className="c-select"
              value={vizModeId}
              onChange={(e) => handleSelectViz(e.target.value, false)}
              aria-label="Visualizer mode"
            >
              {VISUALIZER_MODES.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="c-btn"
              onClick={() => handleSelectViz(1, true)}
              title="Next visualizer (])"
            >
              ›
            </button>

            <button
              type="button"
              className={`c-btn ${autoCycleViz ? 'c-btn--active' : ''}`}
              onClick={() => setAutoCycleViz((v) => !v)}
              title="Auto-cycle visualizer modes every 8 bars"
            >
              AUTO
            </button>
            <button
              type="button"
              className={`c-btn ${showCode ? 'c-btn--active' : ''}`}
              onClick={() => setShowCode((v) => !v)}
              title="Toggle live editable non.strudel code console"
            >
              Code
            </button>
            <button
              type="button"
              className="c-btn"
              onClick={() => setStageMode(true)}
              title="Stage Mode — full-bleed visuals (Shift+F)"
            >
              Stage
            </button>
            <button
              type="button"
              className={`c-btn ${scanlines ? 'c-btn--active' : ''}`}
              onClick={() => setScanlines((v) => !v)}
              title="Toggle CRT scanlines"
            >
              CRT
            </button>
            <button
              type="button"
              className={`c-btn ${showSidebar ? 'c-btn--active' : ''}`}
              onClick={() => setShowSidebar((v) => !v)}
              title="Toggle Mixer & Scope Sidebar"
            >
              Studio
            </button>
          </div>
        </header>
      )}

      {/* ─── Main Workspace ──────────────────────────────────────────────── */}
      <div className="c-workspace">
        <main className="c-stage-wrap">
          {/* Interactive 60fps Visualizer Canvas */}
          <canvas
            ref={canvasRef}
            className="c-stage-canvas"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              triggerCanvasInteraction(e.clientX, e.clientY, false, e.shiftKey || e.button === 2);
            }}
            onPointerMove={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const px = e.clientX - rect.left;
              const py = e.clientY - rect.top;
              if (e.buttons > 0) {
                triggerCanvasInteraction(e.clientX, e.clientY, true, e.shiftKey || (e.buttons & 2) !== 0);
              } else {
                stageRef.current?.setPointer(px, py, true, false);
              }
            }}
            onPointerUp={() => {
              engineRef.current.setFxWarp(false);
              if (stageRef.current) stageRef.current.pointer.down = false;
            }}
            onPointerLeave={() => {
              engineRef.current.setFxWarp(false);
              if (stageRef.current) stageRef.current.setPointer(0, 0, false, false);
            }}
            onContextMenu={(e) => e.preventDefault()}
          />

          {/* Top-Left Live Musical Telemetry */}
          <div className="c-telemetry">
            <span className="c-telemetry-section">{hudStats.sectionLabel}</span>
            <span className="c-telemetry-chord">{hudStats.chordName}</span>
            <span className="c-telemetry-bar">
              BAR {String(hudStats.bar + 1).padStart(2, '0')}/{TOTAL_BARS}
            </span>
            <div className="c-beat-dots" aria-hidden="true">
              {[1, 2, 3, 4].map((b) => (
                <span
                  key={b}
                  className={`c-beat-dot ${transport.isPlaying && hudStats.beat === b ? 'on' : ''}`}
                />
              ))}
            </div>
          </div>

          {/* Stage Mode Minimal Floating HUD */}
          {stageMode && (
            <div className="c-stage-hud">
              <button type="button" className="c-btn" onClick={handleTogglePlay}>
                {transport.isPlaying ? '❚❚' : '▶'}
              </button>
              <button type="button" className="c-btn" onClick={() => handleSelectViz(-1, true)}>
                ‹
              </button>
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--neon)', padding: '0 4px' }}>
                {VISUALIZER_MODES.find((m) => m.id === vizModeId)?.name}
              </span>
              <button type="button" className="c-btn" onClick={() => handleSelectViz(1, true)}>
                ›
              </button>
              <button type="button" className={`c-btn ${showCode ? 'c-btn--active' : ''}`} onClick={() => setShowCode((v) => !v)}>
                Code
              </button>
              <button type="button" className="c-btn c-btn--primary" onClick={() => setStageMode(false)}>
                Exit Stage
              </button>
            </div>
          )}

          {/* Live Editable Strudel Pattern Console */}
          {showCode && (
            <section className="c-code-drawer" aria-label="Pattern Console">
              <div className="c-code-header">
                <span className="c-code-title">PATTERN CONSOLE · non.strudel</span>
                <span className="c-code-status">{evalNotice}</span>
                <div style={{ display: 'flex', gap: 5 }}>
                  <button type="button" className="c-btn c-btn--primary" onClick={handleEvalCode} title="Apply edits (Ctrl+Enter)">
                    ▶ Eval
                  </button>
                  <button type="button" className="c-btn" onClick={handleResetCode}>
                    Reset
                  </button>
                  <button type="button" className="c-btn" onClick={() => setShowCode(false)}>
                    ✕
                  </button>
                </div>
              </div>
              <textarea
                className="c-code-textarea"
                value={codeText}
                onChange={(e) => setCodeText(e.target.value)}
                spellCheck={false}
              />
            </section>
          )}

          {/* Interaction Mode Switcher Dock */}
          {!stageMode && (
            <div className="c-interact-dock">
              <button
                type="button"
                className={`c-mode-chip ${interactMode === 'notes' ? 'active' : ''}`}
                onClick={() => setInteractMode('notes')}
              >
                ✦ Play Notes (F Maj)
              </button>
              <button
                type="button"
                className={`c-mode-chip ${interactMode === 'marbles' ? 'active' : ''}`}
                onClick={() => {
                  setInteractMode('marbles');
                  handleSelectViz('marble-drop', false);
                }}
              >
                ◎ Drop Marbles
              </button>
              <button
                type="button"
                className={`c-mode-chip ${interactMode === 'fx' ? 'active' : ''}`}
                onClick={() => setInteractMode('fx')}
              >
                ≋ XY Filter &amp; Space FX
              </button>
              <span className="c-interact-hint">
                Click/drag canvas · Hold Shift for XY FX · Keys A–&apos; play
              </span>
            </div>
          )}

          {/* 72-Bar Interactive Section Timeline */}
          {!stageMode && (
            <div className="c-timeline-bar" role="navigation" aria-label="Song Sections">
              {SECTIONS.map((sec) => {
                const isActive = hudStats.sectionId === sec.id;
                const isLooped = transport.loopSectionId === sec.id;
                let fillPct = 0;
                if (isActive) {
                  fillPct = Math.min(100, Math.max(0, ((hudStats.cycle - sec.startBar) / sec.bars) * 100));
                } else if (hudStats.bar >= sec.startBar + sec.bars) {
                  fillPct = 100;
                }
                return (
                  <div
                    key={sec.id}
                    className={`c-sec-seg ${isActive ? 'active' : ''} ${isLooped ? 'looped' : ''}`}
                    style={{ flexGrow: sec.bars }}
                    onClick={() => engineRef.current.seekToBar(sec.startBar, true)}
                    title={`${sec.label} (${sec.bars} bars) — ${sec.desc}`}
                  >
                    <div className="c-sec-progress" style={{ width: `${fillPct}%` }} />
                    <div className="c-sec-top">
                      <span className="c-sec-name">{sec.label}</span>
                      <button
                        type="button"
                        className="c-sec-loop-btn"
                        title={isLooped ? 'Unlock section loop' : `Loop ${sec.label}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          engineRef.current.setLoopSection(sec.id);
                        }}
                      >
                        ↻
                      </button>
                    </div>
                    <span className="c-sec-meta">{sec.bars}b</span>
                  </div>
                );
              })}
            </div>
          )}

          {/* Welcome / Audio Unlock Overlay */}
          {!hasStarted && !transport.isPlaying && (
            <div className="c-launch-overlay">
              <div className="c-launch-card">
                <div className="c-launch-kicker">CYCLETRON WEB STUDIO · 82 BPM · F MAJOR</div>
                <h1 className="c-launch-title">PINK FIZZ</h1>
                <p className="c-launch-desc">
                  Interactive real-time Strudel music &amp; neon visual stage for{' '}
                  <code style={{ color: 'var(--neon)' }}>non.strudel</code>. Press play to launch
                  all 72 bars, then click or drag the canvas to jam in key, drop musical marbles, or
                  sculpt the sound live.
                </p>
                <button type="button" className="c-launch-cta" onClick={handleLaunchPlay}>
                  ▶ PLAY PINK FIZZ
                </button>
                <div className="c-launch-tips">
                  <span>Click / Drag = F-Major Chimes</span>
                  <span>6 Visual Modes ([ / ])</span>
                  <span>8-Track Live Mixer</span>
                  <span>Editable Strudel Code</span>
                </div>
              </div>
            </div>
          )}
        </main>

        {/* ─── Right Studio Sidebar (Sequence Grid, Scope, Mixer, Pads) ─── */}
        {!stageMode && showSidebar && (
          <aside className="c-sidebar" aria-label="Studio Controls">
            {/* Sequence Grid */}
            <div className="c-side-section">
              <div className="c-side-header">
                <span className="c-side-title">Sequence Grid</span>
                <div className="c-tabs">
                  <button
                    type="button"
                    className={`c-tab ${seqView === 'cycle' ? 'active' : ''}`}
                    onClick={() => setSeqView('cycle')}
                  >
                    Cycle
                  </button>
                  <button
                    type="button"
                    className={`c-tab ${seqView === 'piano' ? 'active' : ''}`}
                    onClick={() => setSeqView('piano')}
                  >
                    Piano
                  </button>
                  <button
                    type="button"
                    className={`c-tab ${seqView === 'fft' ? 'active' : ''}`}
                    onClick={() => setSeqView('fft')}
                  >
                    FFT
                  </button>
                </div>
              </div>
              <SequenceGridCanvas frameRef={frameRef} viewMode={seqView} />
            </div>

            {/* Signal Scope */}
            <div className="c-side-section">
              <div className="c-side-header">
                <span className="c-side-title">Signal Scope</span>
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10, color: 'var(--yellow)' }}>
                  LIVE
                </span>
              </div>
              <SignalScopeCanvas frameRef={frameRef} />
            </div>

            {/* Runtime Stats */}
            <div className="c-side-section">
              <div className="c-stats-grid">
                <div className="c-stat-box">
                  <div className="c-stat-label">Cycle</div>
                  <div className="c-stat-val">{hudStats.cycle.toFixed(1)}</div>
                </div>
                <div className="c-stat-box">
                  <div className="c-stat-label">Chord</div>
                  <div className="c-stat-val" style={{ color: 'var(--magenta)' }}>
                    {hudStats.chordName}
                  </div>
                </div>
                <div className="c-stat-box">
                  <div className="c-stat-label">Voices</div>
                  <div className="c-stat-val">{hudStats.voices}</div>
                </div>
                <div className="c-stat-box">
                  <div className="c-stat-label">BPM</div>
                  <div className="c-stat-val">{transport.bpm}</div>
                </div>
              </div>
            </div>

            {/* Live 8-Track Mixer */}
            <div className="c-side-section">
              <div className="c-side-header">
                <span className="c-side-title">Mixer ({TRACKS.length})</span>
                <button
                  type="button"
                  className="c-tab"
                  onClick={() => engineRef.current.clearMixer()}
                >
                  Clear
                </button>
              </div>
              <div className="c-mixer-list">
                {TRACKS.map((track) => {
                  const isMuted = transport.muted.includes(track.id);
                  const isSoloed = transport.soloed.includes(track.id);
                  const isDimmed =
                    (transport.soloed.length > 0 && !isSoloed) ||
                    (transport.soloed.length === 0 && isMuted);
                  const energy = Math.min(1, hudStats.trackEnergy[track.id] || 0);

                  return (
                    <div key={track.id} className={`c-mixer-row ${isDimmed ? 'dimmed' : ''}`}>
                      <span className="c-mixer-swatch" style={{ background: track.color }} />
                      <span className="c-mixer-name" title={track.desc}>
                        {track.name}
                      </span>
                      <div className="c-mixer-meter-bg">
                        <div
                          className="c-mixer-meter-fill"
                          style={{ width: `${Math.round(energy * 100)}%`, background: track.color }}
                        />
                      </div>
                      <button
                        type="button"
                        className={`c-ms-btn ${isMuted ? 'muted' : ''}`}
                        onClick={() => engineRef.current.toggleMute(track.id)}
                        title={`Mute ${track.name}`}
                      >
                        M
                      </button>
                      <button
                        type="button"
                        className={`c-ms-btn ${isSoloed ? 'soloed' : ''}`}
                        onClick={() => engineRef.current.toggleSolo(track.id)}
                        title={`Solo ${track.name}`}
                      >
                        S
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Interactive F-Major Note Pads */}
            <div className="c-side-section">
              <div className="c-side-header">
                <span className="c-side-title">F-Major Live Pads</span>
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: 9, color: 'var(--text-muted)' }}>
                  Keys A – &apos;
                </span>
              </div>
              <div className="c-pads-grid">
                {INTERACTIVE_SCALE.map((noteObj, idx) => (
                  <button
                    key={noteObj.label}
                    type="button"
                    className={`c-note-pad ${litKeyIndex === idx ? 'lit' : ''}`}
                    onPointerDown={() => triggerScalePad(idx)}
                  >
                    <span className="c-note-pad-pitch">{noteObj.label}</span>
                    <span className="c-note-pad-key">{noteObj.key.toUpperCase()}</span>
                  </button>
                ))}
              </div>
            </div>
          </aside>
        )}
      </div>

      {/* ─── Status Footer ───────────────────────────────────────────────── */}
      {!stageMode && (
        <footer className="c-statusbar">
          <span>
            {transport.isPlaying
              ? `Playing ${hudStats.sectionLabel.toUpperCase()} · ${hudStats.chordName} · ${VISUALIZER_MODES.find((m) => m.id === vizModeId)?.name}`
              : 'Press Play or Space to launch PINK FIZZ'}
          </span>
          <span className="c-status-live">
            <span
              className="c-status-dot"
              style={{
                background: transport.isPlaying ? 'var(--green)' : 'var(--text-muted)',
                boxShadow: transport.isPlaying ? '0 0 8px var(--green)' : 'none',
              }}
            />
            non.strudel · Web Audio Synth
          </span>
        </footer>
      )}
    </div>
  );
}
