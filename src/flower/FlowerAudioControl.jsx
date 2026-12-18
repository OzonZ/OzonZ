import { useCallback, useEffect, useRef, useState } from 'react';
import { Minus, Plus, Volume1, Volume2, VolumeX } from 'lucide-react';
import { clamp } from './math';

const AUDIO_SRC = `${import.meta.env.BASE_URL}audio/dept-bloom.mp4`;
const DEFAULT_VOLUME = 0.5;
const VOLUME_STEP = 0.1;

export default function FlowerAudioControl() {
  const audioRef = useRef(null);
  const userMutedRef = useRef(false);
  const volumeRef = useRef(DEFAULT_VOLUME);
  const fadeRafRef = useRef(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(DEFAULT_VOLUME);

  const cancelFade = useCallback(() => {
    if (fadeRafRef.current !== null) {
      cancelAnimationFrame(fadeRafRef.current);
      fadeRafRef.current = null;
    }
  }, []);

  const fadeInTo = useCallback(
    (audio, targetVol, durationMs = 650) => {
      cancelFade();
      const startTs = performance.now();
      audio.volume = 0;
      const step = (now) => {
        const t = clamp((now - startTs) / durationMs, 0, 1);
        audio.volume = clamp(targetVol * t, 0, 1);
        if (t < 1 && !audio.paused && !userMutedRef.current) {
          fadeRafRef.current = requestAnimationFrame(step);
        } else {
          fadeRafRef.current = null;
        }
      };
      fadeRafRef.current = requestAnimationFrame(step);
    },
    [cancelFade]
  );

  const startPlayback = useCallback(
    async (withFade = true) => {
      const audio = audioRef.current;
      if (!audio) return false;
      try {
        audio.muted = false;
        const target = volumeRef.current;
        if (!withFade) {
          audio.volume = target;
        }
        await audio.play();
        if (withFade) {
          fadeInTo(audio, target);
        }
        setIsPlaying(true);
        setIsMuted(target <= 0.001);
        return true;
      } catch {
        setIsPlaying(false);
        return false;
      }
    },
    [fadeInTo]
  );

  // Initialize HTML5 Audio & unlock seamlessly on first user gesture if autoplay is blocked
  useEffect(() => {
    const audio = new Audio(AUDIO_SRC);
    audio.loop = true;
    audio.preload = 'auto';
    audio.volume = DEFAULT_VOLUME;
    audioRef.current = audio;

    const onPlay = () => setIsPlaying(true);
    const onPause = () => setIsPlaying(false);
    audio.addEventListener('play', onPlay);
    audio.addEventListener('pause', onPause);

    let unlocked = false;
    const removeUnlockers = () => {
      window.removeEventListener('pointerdown', onFirstGesture);
      window.removeEventListener('keydown', onFirstGesture);
      window.removeEventListener('touchstart', onFirstGesture);
      window.removeEventListener('wheel', onFirstGesture);
    };

    const onFirstGesture = () => {
      if (unlocked || userMutedRef.current) return;
      unlocked = true;
      removeUnlockers();
      startPlayback(true);
    };

    // Attempt immediate autoplay; if blocked by browser policy, unlock on first gesture
    audio
      .play()
      .then(() => {
        unlocked = true;
        fadeInTo(audio, volumeRef.current);
      })
      .catch(() => {
        window.addEventListener('pointerdown', onFirstGesture, { passive: true });
        window.addEventListener('keydown', onFirstGesture, { passive: true });
        window.addEventListener('touchstart', onFirstGesture, { passive: true });
        window.addEventListener('wheel', onFirstGesture, { passive: true });
      });

    return () => {
      cancelFade();
      removeUnlockers();
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('pause', onPause);
      audio.pause();
      audio.src = '';
      audioRef.current = null;
    };
  }, [cancelFade, fadeInTo, startPlayback]);

  const applyVolume = useCallback(
    (nextVol, shouldResume = false) => {
      cancelFade();
      const clamped = Math.round(clamp(nextVol, 0, 1) * 100) / 100;
      volumeRef.current = clamped;
      setVolume(clamped);

      const audio = audioRef.current;
      if (!audio) return;
      audio.volume = clamped;

      if (clamped <= 0.001) {
        audio.muted = true;
        setIsMuted(true);
      } else {
        audio.muted = false;
        setIsMuted(false);
        userMutedRef.current = false;
        if (shouldResume && audio.paused) {
          startPlayback(false);
        }
      }
    },
    [cancelFade, startPlayback]
  );

  const handleToggleSound = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const effectivelyOn = isPlaying && !isMuted && volumeRef.current > 0.001;
    if (effectivelyOn) {
      cancelFade();
      userMutedRef.current = true;
      audio.pause();
      setIsMuted(true);
      setIsPlaying(false);
    } else {
      userMutedRef.current = false;
      if (volumeRef.current <= 0.001) {
        volumeRef.current = 0.4;
        setVolume(0.4);
      }
      setIsMuted(false);
      startPlayback(false);
    }
  }, [cancelFade, isMuted, isPlaying, startPlayback]);

  const handleVolumeDown = useCallback(() => {
    applyVolume(volumeRef.current - VOLUME_STEP, false);
  }, [applyVolume]);

  const handleVolumeUp = useCallback(() => {
    applyVolume(volumeRef.current + VOLUME_STEP, true);
  }, [applyVolume]);

  const handleSliderChange = (e) => {
    const val = parseFloat(e.target.value);
    applyVolume(val, val > 0.001);
  };

  const soundOn = isPlaying && !isMuted && volume > 0.001;
  const pct = Math.round((soundOn ? volume : isMuted ? 0 : volume) * 100);

  return (
    <div
      className="fl-audio-dock"
      onPointerDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      role="region"
      aria-label="Music controls — Dept - Bloom"
    >
      {/* Sound On / Off Toggle */}
      <button
        type="button"
        className="fl-audio-toggle"
        data-playing={soundOn}
        onClick={handleToggleSound}
        aria-label={soundOn ? 'Mute music' : 'Play music'}
        title={soundOn ? 'Mute (Dept - Bloom)' : 'Play Dept - Bloom'}
      >
        <span className="fl-audio-icon" aria-hidden="true">
          {!soundOn ? (
            <VolumeX size={14} strokeWidth={2} />
          ) : volume < 0.45 ? (
            <Volume1 size={14} strokeWidth={2} />
          ) : (
            <Volume2 size={14} strokeWidth={2} />
          )}
        </span>

        <span className="fl-audio-bars" data-playing={soundOn} aria-hidden="true">
          <span />
          <span />
          <span />
        </span>

        <span className="fl-audio-track">Dept - Bloom</span>
      </button>

      <span className="fl-audio-sep" aria-hidden="true" />

      {/* Volume Down / Slider / Volume Up */}
      <div className="fl-vol-group">
        <button
          type="button"
          className="fl-vol-step"
          onClick={handleVolumeDown}
          aria-label="Decrease volume"
          title="Decrease volume"
        >
          <Minus size={12} strokeWidth={2.2} />
        </button>

        <input
          type="range"
          min="0"
          max="1"
          step="0.05"
          value={isMuted ? 0 : volume}
          onChange={handleSliderChange}
          className="fl-vol-slider"
          aria-label="Volume level"
          style={{ '--vol-pct': `${pct}%` }}
        />

        <button
          type="button"
          className="fl-vol-step"
          onClick={handleVolumeUp}
          aria-label="Increase volume"
          title="Increase volume"
        >
          <Plus size={12} strokeWidth={2.2} />
        </button>

        <span className="fl-vol-pct">{`${String(pct).padStart(2, ' ')}%`}</span>
      </div>
    </div>
  );
}
