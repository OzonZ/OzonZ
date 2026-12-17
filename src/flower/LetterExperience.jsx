import { useCallback, useEffect, useRef, useState } from 'react';
import BrideSignaturePad from './BrideSignaturePad';
import { clamp, smoothstep } from './math';

export default function LetterExperience({
  zoomReady,
  initialProgress = 0,
  paperTextRef,
  signature,
  onSignatureChange,
  onProgressChange,
  onClose,
}) {
  const scrollerRef = useRef(null);
  const autoRafRef = useRef(null);
  const [p, setP] = useState(() => clamp(initialProgress, 0, 1));
  const [autoReading, setAutoReading] = useState(false);

  const stopAutoRead = useCallback(() => {
    if (autoRafRef.current !== null) {
      cancelAnimationFrame(autoRafRef.current);
      autoRafRef.current = null;
    }
    setAutoReading(false);
  }, []);

  // Initialize scroll position & keyboard focus cleanly on every fresh mount
  useEffect(() => {
    const scroller = scrollerRef.current;
    if (scroller) {
      const clamped = clamp(initialProgress, 0, 1);
      const maxS = Math.max(scroller.scrollHeight - scroller.clientHeight, 1);
      scroller.scrollTop = Math.round(clamped * maxS);
      onProgressChange(clamped);
      scroller.focus({ preventScroll: true });
    }

    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        stopAutoRead();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (autoRafRef.current !== null) {
        cancelAnimationFrame(autoRafRef.current);
        autoRafRef.current = null;
      }
    };
  }, [initialProgress, onClose, onProgressChange, stopAutoRead]);

  const handleScroll = () => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const maxS = Math.max(scroller.scrollHeight - scroller.clientHeight, 1);
    const next = clamp(scroller.scrollTop / maxS, 0, 1);
    setP(next);
    onProgressChange(next);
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
      setP(0);
      onProgressChange(0);
    }
    setAutoReading(true);
    let lastTs = performance.now();
    const speed = maxS / 13.5;
    const step = (now) => {
      const dt = Math.min((now - lastTs) / 1000, 0.05);
      lastTs = now;
      const nextY = Math.min(scroller.scrollTop + speed * dt, maxS);
      scroller.scrollTop = nextY;
      const frac = clamp(nextY / maxS, 0, 1);
      setP(frac);
      onProgressChange(frac);
      if (nextY >= maxS - 1) {
        autoRafRef.current = null;
        setAutoReading(false);
        return;
      }
      autoRafRef.current = requestAnimationFrame(step);
    };
    autoRafRef.current = requestAnimationFrame(step);
  }, [onProgressChange, stopAutoRead]);

  const enterOpacity = smoothstep(0.45, 0.95, zoomReady);

  // Floating title above the real 3D ASCII envelope right when zoomed in (fades out as flap opens)
  const envCaptionOpacity = enterOpacity * (1 - smoothstep(0.06, 0.22, p));
  const cueOpacity = enterOpacity * (1 - smoothstep(0.02, 0.12, p));

  // Pure borderless typography crystallizes directly onto the real 3D WebGL2 ASCII paper once unfolded!
  const textMasterOpacity = enterOpacity * smoothstep(0.60, 0.72, p);
  const lineAlpha = (lo, hi) => smoothstep(lo, hi, p);
  const lineLift = (lo, hi) => (1 - smoothstep(lo, hi, p)) * 12;

  return (
    <>
      {/* Hidden-scrollbar scroll runway directly driving the 3D WebGL2 envelope/paper animation */}
      <div
        ref={scrollerRef}
        className="fl-letter-scroller"
        tabIndex={-1}
        onScroll={handleScroll}
        onWheel={stopAutoRead}
        onTouchStart={stopAutoRead}
        aria-label="Scroll to open the 3D ASCII letter"
      >
        <div className="fl-letter-runway" />
      </div>

      {/* Pure Typography & Controls Layer (NO fake DOM envelope, NO HTML box!) */}
      <div className="fl-letter-stage">
        {/* Whispered label floating above the real zoomed 3D ASCII envelope */}
        {envCaptionOpacity > 0.01 && (
          <div className="fl-env-float-header" style={{ opacity: envCaptionOpacity }}>
            <span className="fl-eyebrow">{'// note()'}</span>
            <div className="fl-env-float-title">The Letter to my Lover</div>
          </div>
        )}

        {/* Pure luminous words locked directly inside the projected 3D WebGL2 ASCII paper */}
        <article
          ref={paperTextRef}
          className="fl-paper-text-slot"
          style={{
            opacity: textMasterOpacity,
          }}
          aria-label="The Letter to my Lover"
        >
          <div className="fl-paper-text-inner">
            <div
              className="fl-paper-eyebrow"
              style={{
                opacity: lineAlpha(0.62, 0.72),
                transform: `translate3d(0, ${lineLift(0.62, 0.72).toFixed(1)}px, 0)`,
              }}
            >
              {'// The Letter to my Lover'}
            </div>

            <h2
              className="fl-paper-heading"
              style={{
                opacity: lineAlpha(0.66, 0.76),
                transform: `translate3d(0, ${lineLift(0.66, 0.76).toFixed(1)}px, 0)`,
              }}
            >
              I&apos;m so sorry
            </h2>

            <div className="fl-paper-body">
              <p
                style={{
                  opacity: lineAlpha(0.71, 0.80),
                  transform: `translate3d(0, ${lineLift(0.71, 0.80).toFixed(1)}px, 0)`,
                }}
              >
                I know I can be clumsy with my words, and sometimes I end up hurting
                the very person I only ever want to protect and make smile.
              </p>

              <p
                style={{
                  opacity: lineAlpha(0.76, 0.85),
                  transform: `translate3d(0, ${lineLift(0.76, 0.85).toFixed(1)}px, 0)`,
                }}
              >
                If I ever made you feel unseen, tired, or sad — even for a single
                second — I am truly sorry. You deserve patience, warmth, and someone
                who always holds your heart gently, even on the hard days.
              </p>

              <p
                style={{
                  opacity: lineAlpha(0.81, 0.90),
                  transform: `translate3d(0, ${lineLift(0.81, 0.90).toFixed(1)}px, 0)`,
                }}
              >
                So here are these flowers that will never wilt, and a quiet promise
                that I&apos;m still learning, still trying, and still choosing you
                every single day.
              </p>

              <p
                className="fl-paper-plea"
                style={{
                  opacity: lineAlpha(0.86, 0.94),
                  transform: `translate3d(0, ${lineLift(0.86, 0.94).toFixed(1)}px, 0)`,
                }}
              >
                Please forgive me, whatever I do.
              </p>
            </div>

            {/* Bottom Footer: Left = dear Omim / -Non | Right = Bride Consent Signature Pad */}
            <footer className="fl-paper-footer">
              <div
                className="fl-paper-sign"
                style={{
                  opacity: lineAlpha(0.88, 0.96),
                  transform: `translate3d(0, ${lineLift(0.88, 0.96).toFixed(1)}px, 0)`,
                }}
              >
                <div className="fl-sign-dear">dear Omim</div>
                <div className="fl-sign-from">-Non</div>
              </div>

              <BrideSignaturePad
                visible={p >= 0.90 && enterOpacity > 0.7}
                opacity={lineAlpha(0.91, 0.98)}
                liftPx={lineLift(0.91, 0.98)}
                signature={signature}
                onSignatureChange={onSignatureChange}
              />
            </footer>
          </div>
        </article>

        {/* Scroll cue beneath the real 3D ASCII envelope */}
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

        {/* Minimal Letter Controls */}
        <div className="fl-controls fl-letter-controls">
          <button
            type="button"
            className="fl-btn"
            onClick={() => {
              stopAutoRead();
              onClose();
            }}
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

        {/* Matching right-edge hairline progress rail */}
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
