import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useAnimate } from 'framer-motion';
import { sfxBody, sfxHappy, sfxHead, sfxLevelUp, sfxLimb, unlockAudio } from './sfx';

const STORAGE_KEY = 'ozonz_non_affection_v1';

const LEVELS = [
  { min: 0, label: 'เฉยๆ', emoji: '😐' },
  { min: 15, label: 'เริ่มใจอ่อน', emoji: '🙂' },
  { min: 40, label: 'ชอบนะ', emoji: '😊' },
  { min: 80, label: 'ชอบมากๆ', emoji: '🥰' },
  { min: 140, label: 'หลงรักเลย', emoji: '😍' },
  { min: 220, label: 'รักหมดใจ', emoji: '💘' },
];

const PARTS = {
  head: { gain: 4, sfx: sfxHead, verb: 'โป๊ก!', lines: ['อุ๊ย หัวน้า 🥺', 'hehe ตีอีกก็ได้', 'มึนเลย แต่ชอบ 💫', 'โป๊กกก 🤭'] },
  body: { gain: 3, sfx: sfxBody, verb: 'ปุ้ก!', lines: ['อึ๊ก! แต่ชอบ 😳', 'ตบเบาๆ ดีจัง', 'ฮึบ! ไม่เจ็บหรอก 💪', 'อุ่นๆ 🥰'] },
  armL: { gain: 2, sfx: sfxLimb, verb: 'แปะ!', lines: ['อ๊ะ แขนน~', 'จับมือหน่อยสิ 🤝', 'hehe 🤭'] },
  armR: { gain: 2, sfx: sfxLimb, verb: 'แปะ!', lines: ['อ๊ะ แขนน~', 'จับมือหน่อยสิ 🤝', 'hehe 🤭'] },
  legL: { gain: 2, sfx: sfxLimb, verb: 'ตุบ!', lines: ['ขาาา 🦵', 'จั๊กจี้อ่ะ 🤭', 'อ๊ากก ชอบบ'] },
  legR: { gain: 2, sfx: sfxLimb, verb: 'ตุบ!', lines: ['ขาาา 🦵', 'จั๊กจี้อ่ะ 🤭', 'อ๊ากก ชอบบ'] },
};

const LOVE_LINES = ['ชอบที่สุดเลย 💖', 'ไม่โกรธแล้วนะ? 🥺', 'อีกๆ 🥰', 'ขอโทษนะ รักนะ 💗'];

function getLevelIndex(score) {
  let idx = 0;
  LEVELS.forEach((lv, i) => {
    if (score >= lv.min) idx = i;
  });
  return idx;
}

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

let uid = 0;

export default function NonStickman({ interactive = true }) {
  const stageRef = useRef(null);
  const [figureScope, animateFigure] = useAnimate();
  const lastHitRef = useRef(0);
  const comboRef = useRef(0);
  const faceTimerRef = useRef(null);
  const bubbleTimerRef = useRef(null);

  const [score, setScore] = useState(() => {
    const saved = Number(window.localStorage.getItem(STORAGE_KEY));
    return Number.isFinite(saved) && saved > 0 ? saved : 0;
  });
  const [face, setFace] = useState('idle'); // idle | ouch | happy
  const [hit, setHit] = useState({ part: null, n: 0 });
  const [particles, setParticles] = useState([]);
  const [bubble, setBubble] = useState(null);
  const [combo, setCombo] = useState(0);
  const [toast, setToast] = useState(null);

  const levelIdx = getLevelIndex(score);
  const level = LEVELS[levelIdx];
  const nextLevel = LEVELS[levelIdx + 1];
  const progress = nextLevel
    ? ((score - level.min) / (nextLevel.min - level.min)) * 100
    : 100;
  const isMaxLove = !nextLevel;

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEY, String(score));
  }, [score]);

  useEffect(() => {
    return () => {
      clearTimeout(faceTimerRef.current);
      clearTimeout(bubbleTimerRef.current);
    };
  }, []);

  const spawnParticles = useCallback((x, y, gainText, verb) => {
    const id = ++uid;
    const hearts = Array.from({ length: 7 }, (_, i) => {
      const angle = (i / 7) * Math.PI * 2 + Math.random() * 0.5;
      const dist = 48 + Math.random() * 46;
      return {
        id: `${id}-h${i}`,
        kind: 'heart',
        x,
        y,
        dx: Math.cos(angle) * dist,
        dy: Math.sin(angle) * dist - 20,
        emoji: pick(['💗', '💖', '💕', '✨', '💘']),
      };
    });
    const items = [
      { id: `${id}-g`, kind: 'gain', x, y, text: gainText },
      { id: `${id}-v`, kind: 'verb', x, y, text: verb },
      ...hearts,
    ];
    setParticles((prev) => [...prev, ...items].slice(-60));
    setTimeout(() => {
      setParticles((prev) => prev.filter((p) => !p.id.startsWith(`${id}-`)));
    }, 1300);
  }, []);

  const handleHit = useCallback(
    (part, e) => {
      if (!interactive) return;
      e.stopPropagation();
      unlockAudio();
      const conf = PARTS[part];

      // Combo tracking
      const now = performance.now();
      comboRef.current = now - lastHitRef.current < 700 ? comboRef.current + 1 : 1;
      lastHitRef.current = now;
      setCombo(comboRef.current);
      const bonus = Math.floor(comboRef.current / 5);
      const gain = conf.gain + bonus;

      // Sound
      conf.sfx();
      setTimeout(() => sfxHappy(), 140);

      // Particles at click position
      const rect = stageRef.current?.getBoundingClientRect();
      if (rect) {
        spawnParticles(e.clientX - rect.left, e.clientY - rect.top, `+${gain} 💗`, conf.verb);
      }

      // Part wiggle + whole body squash
      setHit((prev) => ({ part, n: prev.n + 1 }));
      const dir = e.clientX < (rect ? rect.left + rect.width / 2 : 0) ? 1 : -1;
      if (figureScope.current) {
        animateFigure(
          figureScope.current,
          {
            scaleY: [1, 0.9, 1.05, 0.98, 1],
            scaleX: [1, 1.08, 0.97, 1.01, 1],
            rotate: [0, dir * 6, -dir * 3, dir, 0],
          },
          { duration: 0.5, ease: 'easeOut' }
        );
      }

      // Face: ouch -> happy -> idle
      clearTimeout(faceTimerRef.current);
      setFace('ouch');
      faceTimerRef.current = setTimeout(() => {
        setFace('happy');
        faceTimerRef.current = setTimeout(() => setFace('idle'), 1600);
      }, 200);

      // Affection + level up
      setScore((prev) => {
        const next = prev + gain;
        const prevIdx = getLevelIndex(prev);
        const nextIdx = getLevelIndex(next);
        if (nextIdx > prevIdx) {
          setTimeout(() => sfxLevelUp(), 260);
          setToast({ id: ++uid, text: `${LEVELS[nextIdx].emoji} Non ${LEVELS[nextIdx].label}!` });
        }
        return next;
      });

      // Speech bubble
      clearTimeout(bubbleTimerRef.current);
      const useLove = Math.random() < 0.3;
      setBubble({ id: ++uid, text: useLove ? pick(LOVE_LINES) : pick(conf.lines) });
      bubbleTimerRef.current = setTimeout(() => setBubble(null), 1500);
    },
    [animateFigure, figureScope, interactive, spawnParticles]
  );

  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(null), 2200);
    return () => clearTimeout(t);
  }, [toast]);

  const resetLove = () => {
    setScore(0);
    setCombo(0);
    comboRef.current = 0;
  };

  const blushOpacity = Math.min(0.95, 0.25 + levelIdx * 0.13 + (face === 'happy' ? 0.25 : 0));
  const hitKey = (part) => (hit.part === part ? `${part}-${hit.n}` : part);
  const hitClass = (part) => (hit.part === part ? `nm-hit-${part.replace(/[LR]$/, '')}` : '');

  return (
    <div className="nm-wrap">
      {/* Affection Meter */}
      <div className="nm-meter" aria-live="polite">
        <div className="nm-meter-top">
          <span className="nm-meter-title">ค่าความชอบของ Non</span>
          <span className="nm-meter-level">
            {level.emoji} {level.label}
          </span>
        </div>
        <div className="nm-bar">
          <motion.div
            className="nm-bar-fill"
            animate={{ width: `${Math.max(4, progress)}%` }}
            transition={{ type: 'spring', stiffness: 160, damping: 18 }}
          />
          <span className="nm-bar-heart" style={{ left: `${Math.max(4, progress)}%` }}>
            💗
          </span>
        </div>
        <div className="nm-meter-bottom">
          <span>
            💖 {score} {nextLevel ? `/ ${nextLevel.min}` : '· MAX LOVE'}
          </span>
          {combo >= 3 && <span className="nm-combo">combo x{combo}!</span>}
          <button type="button" className="nm-reset" onClick={resetLove}>
            เริ่มใหม่
          </button>
        </div>
      </div>

      {/* Stage */}
      <div ref={stageRef} className={`nm-stage ${interactive ? 'is-live' : ''}`}>
        <div className="nm-floor" aria-hidden="true" />

        <AnimatePresence>
          {bubble && (
            <motion.div
              key={bubble.id}
              className="nm-bubble"
              initial={{ opacity: 0, y: 12, scale: 0.7 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.85 }}
              transition={{ type: 'spring', stiffness: 380, damping: 20 }}
            >
              {bubble.text}
            </motion.div>
          )}
        </AnimatePresence>

        <div ref={figureScope} className="nm-figure">
          <svg
            className={`nm-svg ${isMaxLove ? 'is-love' : ''}`}
            viewBox="0 0 260 400"
            role="img"
            aria-label="Non the stickman"
          >
            <g className="nm-breathe">
              {/* Name tag */}
              <g className="nm-name">
                <rect x="96" y="6" width="68" height="32" rx="16" className="nm-name-bg" />
                <text x="130" y="28" textAnchor="middle" className="nm-name-text">
                  Non
                </text>
              </g>

              {/* Legs */}
              <g key={hitKey('legL')} className={`nm-part nm-leg-l ${hitClass('legL')}`}>
                <line x1="130" y1="262" x2="92" y2="360" className="nm-stroke" />
                <ellipse cx="88" cy="364" rx="13" ry="7" className="nm-shoe" />
                <line x1="130" y1="262" x2="92" y2="360" className="nm-hit" onPointerDown={(e) => handleHit('legL', e)} />
              </g>
              <g key={hitKey('legR')} className={`nm-part nm-leg-r ${hitClass('legR')}`}>
                <line x1="130" y1="262" x2="168" y2="360" className="nm-stroke" />
                <ellipse cx="172" cy="364" rx="13" ry="7" className="nm-shoe" />
                <line x1="130" y1="262" x2="168" y2="360" className="nm-hit" onPointerDown={(e) => handleHit('legR', e)} />
              </g>

              {/* Body */}
              <g key={hitKey('body')} className={`nm-part nm-body ${hitClass('body')}`}>
                <line x1="130" y1="146" x2="130" y2="262" className="nm-stroke" />
                <path d="M122 196 q8 -10 16 0 q-8 12 -16 0 z" className="nm-chest-heart" transform="translate(0 4)" />
                <line x1="130" y1="146" x2="130" y2="262" className="nm-hit nm-hit--wide" onPointerDown={(e) => handleHit('body', e)} />
              </g>

              {/* Arms */}
              <g key={hitKey('armL')} className={`nm-part nm-arm-l ${hitClass('armL')}`}>
                <line x1="130" y1="176" x2="78" y2="236" className="nm-stroke" />
                <circle cx="75" cy="239" r="8" className="nm-hand" />
                <line x1="130" y1="176" x2="78" y2="236" className="nm-hit" onPointerDown={(e) => handleHit('armL', e)} />
              </g>
              <g key={hitKey('armR')} className={`nm-part nm-arm-r ${hitClass('armR')}`}>
                <line x1="130" y1="176" x2="182" y2="236" className="nm-stroke" />
                <circle cx="185" cy="239" r="8" className="nm-hand" />
                <line x1="130" y1="176" x2="182" y2="236" className="nm-hit" onPointerDown={(e) => handleHit('armR', e)} />
              </g>

              {/* Head */}
              <g key={hitKey('head')} className={`nm-part nm-head ${hitClass('head')}`}>
                <circle cx="130" cy="100" r="46" className="nm-head-fill" />

                {/* Blush */}
                <ellipse cx="102" cy="112" rx="9" ry="5.5" className="nm-blush" style={{ opacity: blushOpacity }} />
                <ellipse cx="158" cy="112" rx="9" ry="5.5" className="nm-blush" style={{ opacity: blushOpacity }} />

                {/* Eyes */}
                {face === 'ouch' && (
                  <g className="nm-face-line">
                    <path d="M106 88 L118 95 L106 102" />
                    <path d="M154 88 L142 95 L154 102" />
                  </g>
                )}
                {face === 'happy' && !isMaxLove && (
                  <g className="nm-face-line">
                    <path d="M106 98 Q113 87 120 98" />
                    <path d="M140 98 Q147 87 154 98" />
                  </g>
                )}
                {(face === 'idle' || (face === 'happy' && isMaxLove)) && !isMaxLove && (
                  <g className="nm-eyes-idle">
                    <circle cx="114" cy="95" r="5" />
                    <circle cx="146" cy="95" r="5" />
                    <circle cx="116" cy="93" r="1.6" className="nm-eye-shine" />
                    <circle cx="148" cy="93" r="1.6" className="nm-eye-shine" />
                  </g>
                )}
                {isMaxLove && face !== 'ouch' && (
                  <g className="nm-eyes-love">
                    <path d="M114 101 l-7 -7 a4.2 4.2 0 0 1 7 -4.5 a4.2 4.2 0 0 1 7 4.5 z" />
                    <path d="M146 101 l-7 -7 a4.2 4.2 0 0 1 7 -4.5 a4.2 4.2 0 0 1 7 4.5 z" />
                  </g>
                )}

                {/* Mouth */}
                {face === 'ouch' ? (
                  <path d="M119 118 q3.5 -5 7 0 q3.5 5 7 0 q3.5 -5 7 0" className="nm-face-line nm-mouth" />
                ) : face === 'happy' || levelIdx >= 3 ? (
                  <path d="M117 112 Q130 132 143 112 Z" className="nm-mouth-open" />
                ) : (
                  <path d="M121 115 Q130 122 139 115" className="nm-face-line nm-mouth" />
                )}

                <circle cx="130" cy="100" r="56" className="nm-hit" onPointerDown={(e) => handleHit('head', e)} />
              </g>
            </g>
          </svg>
        </div>

        {/* Particles */}
        {particles.map((p) =>
          p.kind === 'heart' ? (
            <motion.span
              key={p.id}
              className="nm-particle nm-particle--heart"
              style={{ left: p.x, top: p.y }}
              initial={{ x: 0, y: 0, scale: 0.4, opacity: 1 }}
              animate={{ x: p.dx, y: p.dy, scale: 1.1, opacity: 0 }}
              transition={{ duration: 0.9, ease: 'easeOut' }}
            >
              {p.emoji}
            </motion.span>
          ) : (
            <motion.span
              key={p.id}
              className={`nm-particle nm-particle--${p.kind}`}
              style={{ left: p.x, top: p.y }}
              initial={{ y: 0, scale: 0.6, opacity: 0 }}
              animate={{
                y: p.kind === 'gain' ? -86 : -46,
                scale: p.kind === 'gain' ? 1.15 : 1,
                opacity: [0, 1, 1, 0],
              }}
              transition={{ duration: p.kind === 'gain' ? 1.15 : 0.8, ease: 'easeOut' }}
            >
              {p.text}
            </motion.span>
          )
        )}

        {/* Level-up toast */}
        <AnimatePresence>
          {toast && (
            <motion.div
              key={toast.id}
              className="nm-toast"
              initial={{ opacity: 0, y: -20, scale: 0.6 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -14, scale: 0.9 }}
              transition={{ type: 'spring', stiffness: 300, damping: 16 }}
            >
              LEVEL UP! {toast.text}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <p className="nm-hint">👆 แตะ ตบ ทุบ ตี ตรงไหนของ Non ก็ได้ (เบาๆ นะ) ยิ่งตี Non ยิ่งชอบ 💗</p>
    </div>
  );
}
