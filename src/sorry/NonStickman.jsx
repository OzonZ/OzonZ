import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useAnimate } from 'framer-motion';
import {
  AUTOPAT_MAX,
  CRIT_MAX,
  POSES,
  POSE_BY_ID,
  TAP_POWER_MAX,
  getAutoPatCost,
  getCritChance,
  getCritCost,
  getTapPowerBonus,
  getTapPowerCost,
} from './shopData';
import {
  sfxBody,
  sfxBuy,
  sfxCrit,
  sfxHappy,
  sfxHead,
  sfxLevelUp,
  sfxLimb,
  unlockAudio,
} from './sfx';

const LEGACY_KEY = 'ozonz_non_affection_v1';
const STATE_KEY = 'ozonz_non_shop_v1';

const LEVELS = [
  { min: 0, label: 'เฉยๆ', emoji: '😐' },
  { min: 15, label: 'เริ่มใจอ่อน', emoji: '🙂' },
  { min: 45, label: 'ชอบนะ', emoji: '😊' },
  { min: 100, label: 'ชอบมากๆ', emoji: '🥰' },
  { min: 200, label: 'หลงรักเลย', emoji: '😍' },
  { min: 350, label: 'รักหมดใจ', emoji: '💘' },
  { min: 600, label: 'คลั่งรักสุดๆ', emoji: '💝' },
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

function loadInitialState() {
  try {
    const raw = window.localStorage.getItem(STATE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        score: Math.max(0, Number(parsed.score) || 0),
        coins: Math.max(0, Number(parsed.coins) || 0),
        tapLevel: Math.max(1, Math.min(TAP_POWER_MAX, Number(parsed.tapLevel) || 1)),
        critLevel: Math.max(0, Math.min(CRIT_MAX, Number(parsed.critLevel) || 0)),
        autoPatLevel: Math.max(0, Math.min(AUTOPAT_MAX, Number(parsed.autoPatLevel) || 0)),
        ownedPoses: Array.isArray(parsed.ownedPoses) && parsed.ownedPoses.length > 0
          ? Array.from(new Set(['normal', ...parsed.ownedPoses]))
          : ['normal'],
        activePose: POSE_BY_ID[parsed.activePose] ? parsed.activePose : 'normal',
      };
    }
  } catch {
    // fallback below
  }
  const legacy = Number(window.localStorage.getItem(LEGACY_KEY));
  const initScore = Number.isFinite(legacy) && legacy > 0 ? legacy : 0;
  return {
    score: initScore,
    coins: initScore,
    tapLevel: 1,
    critLevel: 0,
    autoPatLevel: 0,
    ownedPoses: ['normal'],
    activePose: 'normal',
  };
}

let uid = 0;

export default function NonStickman({ interactive = true }) {
  const stageRef = useRef(null);
  const [figureScope, animateFigure] = useAnimate();
  const lastHitRef = useRef(0);
  const comboRef = useRef(0);
  const faceTimerRef = useRef(null);
  const bubbleTimerRef = useRef(null);

  const [game, setGame] = useState(loadInitialState);
  const [face, setFace] = useState('idle'); // idle | ouch | happy
  const [hit, setHit] = useState({ part: null, n: 0 });
  const [particles, setParticles] = useState([]);
  const [bubble, setBubble] = useState(null);
  const [combo, setCombo] = useState(0);
  const [toast, setToast] = useState(null);

  // Shop UI state
  const [shopOpen, setShopOpen] = useState(false);
  const [shopTab, setShopTab] = useState('upgrades'); // upgrades | poses

  const { score, coins, tapLevel, critLevel, autoPatLevel, ownedPoses, activePose } = game;

  const levelIdx = getLevelIndex(score);
  const level = LEVELS[levelIdx];
  const nextLevel = LEVELS[levelIdx + 1];
  const progress = nextLevel
    ? ((score - level.min) / (nextLevel.min - level.min)) * 100
    : 100;
  const isMaxLove = !nextLevel;

  // Persist game state
  useEffect(() => {
    try {
      window.localStorage.setItem(STATE_KEY, JSON.stringify(game));
    } catch {
      // ignore storage errors
    }
  }, [game]);

  useEffect(() => {
    return () => {
      clearTimeout(faceTimerRef.current);
      clearTimeout(bubbleTimerRef.current);
    };
  }, []);

  // Close shop on Escape
  useEffect(() => {
    if (!shopOpen) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setShopOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [shopOpen]);

  const spawnParticles = useCallback((x, y, gainText, verb, isCrit = false) => {
    const id = ++uid;
    const count = isCrit ? 12 : 7;
    const hearts = Array.from({ length: count }, (_, i) => {
      const angle = (i / count) * Math.PI * 2 + Math.random() * 0.5;
      const dist = (isCrit ? 68 : 48) + Math.random() * 52;
      return {
        id: `${id}-h${i}`,
        kind: 'heart',
        x,
        y,
        dx: Math.cos(angle) * dist,
        dy: Math.sin(angle) * dist - 22,
        emoji: pick(isCrit ? ['💖', '💘', '✨', '🌟', '💗'] : ['💗', '💖', '💕', '✨', '💘']),
      };
    });
    const items = [
      { id: `${id}-g`, kind: isCrit ? 'crit' : 'gain', x, y, text: gainText },
      { id: `${id}-v`, kind: 'verb', x, y, text: verb },
      ...hearts,
    ];
    setParticles((prev) => [...prev, ...items].slice(-70));
    setTimeout(() => {
      setParticles((prev) => prev.filter((p) => !p.id.startsWith(`${id}-`)));
    }, 1300);
  }, []);

  // Auto-Pat passive generator when upgraded
  useEffect(() => {
    if (!interactive || autoPatLevel <= 0) return undefined;
    const intervalMs = Math.max(550, 1450 - autoPatLevel * 180);
    const timer = setInterval(() => {
      const autoGain = autoPatLevel * 2;
      setGame((prev) => {
        const nextScore = prev.score + autoGain;
        const prevIdx = getLevelIndex(prev.score);
        const nextIdx = getLevelIndex(nextScore);
        if (nextIdx > prevIdx) {
          setToast({ id: ++uid, text: `${LEVELS[nextIdx].emoji} Non ${LEVELS[nextIdx].label}!` });
        }
        return { ...prev, score: nextScore, coins: prev.coins + autoGain };
      });
      const rect = stageRef.current?.getBoundingClientRect();
      if (rect) {
        const rx = rect.width * (0.42 + Math.random() * 0.16);
        const ry = rect.height * (0.38 + Math.random() * 0.22);
        spawnParticles(rx, ry, `+${autoGain} 💗`, 'แปะ~', false);
      }
    }, intervalMs);
    return () => clearInterval(timer);
  }, [autoPatLevel, interactive, spawnParticles]);

  const handleHit = useCallback(
    (part, e) => {
      if (!interactive) return;
      e.stopPropagation();
      unlockAudio();
      const conf = PARTS[part];

      // Combo tracking
      const now = performance.now();
      comboRef.current = now - lastHitRef.current < 750 ? comboRef.current + 1 : 1;
      lastHitRef.current = now;
      setCombo(comboRef.current);

      const comboBonus = Math.floor(comboRef.current / 5);
      const tapBonus = getTapPowerBonus(tapLevel);
      const isCrit = critLevel > 0 && Math.random() < getCritChance(critLevel);
      const rawGain = conf.gain + tapBonus + comboBonus;
      const gain = isCrit ? rawGain * 3 : rawGain;

      // Sound
      if (isCrit) {
        sfxCrit();
      } else {
        conf.sfx();
      }
      setTimeout(() => sfxHappy(), 140);

      // Particles at click position
      const rect = stageRef.current?.getBoundingClientRect();
      if (rect) {
        spawnParticles(
          e.clientX - rect.left,
          e.clientY - rect.top,
          isCrit ? `CRIT +${gain} 💘` : `+${gain} 💗`,
          isCrit ? 'ใจละลาย!!' : conf.verb,
          isCrit
        );
      }

      // Part wiggle + whole body squash
      setHit((prev) => ({ part, n: prev.n + 1 }));
      const dir = e.clientX < (rect ? rect.left + rect.width / 2 : 0) ? 1 : -1;
      if (figureScope.current) {
        animateFigure(
          figureScope.current,
          {
            scaleY: [1, isCrit ? 0.84 : 0.9, 1.06, 0.98, 1],
            scaleX: [1, isCrit ? 1.14 : 1.08, 0.96, 1.01, 1],
            rotate: [0, dir * (isCrit ? 10 : 6), -dir * 3, dir, 0],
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

      // Affection + Coins + level up
      setGame((prev) => {
        const nextScore = prev.score + gain;
        const prevIdx = getLevelIndex(prev.score);
        const nextIdx = getLevelIndex(nextScore);
        if (nextIdx > prevIdx) {
          setTimeout(() => sfxLevelUp(), 260);
          setToast({ id: ++uid, text: `${LEVELS[nextIdx].emoji} Non ${LEVELS[nextIdx].label}!` });
        }
        return {
          ...prev,
          score: nextScore,
          coins: prev.coins + gain,
        };
      });

      // Pose-aware speech bubble
      clearTimeout(bubbleTimerRef.current);
      const poseLines = POSE_BY_ID[activePose]?.lines || [];
      let line;
      if (poseLines.length > 0 && Math.random() < 0.5) {
        line = pick(poseLines);
      } else if (Math.random() < 0.3) {
        line = pick(LOVE_LINES);
      } else {
        line = pick(conf.lines);
      }
      setBubble({ id: ++uid, text: line });
      bubbleTimerRef.current = setTimeout(() => setBubble(null), 1500);
    },
    [activePose, animateFigure, critLevel, figureScope, interactive, spawnParticles, tapLevel]
  );

  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(null), 2200);
    return () => clearTimeout(t);
  }, [toast]);

  // ─── Shop Purchase Handlers ──────────────────────────────────────────────

  const tapCost = getTapPowerCost(tapLevel);
  const critCost = getCritCost(critLevel);
  const autoCost = getAutoPatCost(autoPatLevel);

  const canAffordAnything =
    (tapLevel < TAP_POWER_MAX && coins >= tapCost) ||
    (critLevel < CRIT_MAX && coins >= critCost) ||
    (autoPatLevel < AUTOPAT_MAX && coins >= autoCost) ||
    POSES.some((p) => !ownedPoses.includes(p.id) && coins >= p.cost);

  const buyTapPower = () => {
    if (tapLevel >= TAP_POWER_MAX || coins < tapCost) return;
    unlockAudio();
    sfxBuy();
    setGame((prev) => ({
      ...prev,
      coins: prev.coins - tapCost,
      tapLevel: prev.tapLevel + 1,
    }));
    setToast({ id: ++uid, text: `⚡ มือตบ Lv.${tapLevel + 1}! (+${getTapPowerBonus(tapLevel + 1)} แรงตบ)` });
  };

  const buyCrit = () => {
    if (critLevel >= CRIT_MAX || coins < critCost) return;
    unlockAudio();
    sfxBuy();
    setGame((prev) => ({
      ...prev,
      coins: prev.coins - critCost,
      critLevel: prev.critLevel + 1,
    }));
    setToast({ id: ++uid, text: `💥 คริใจละลาย Lv.${critLevel + 1}!` });
  };

  const buyAutoPat = () => {
    if (autoPatLevel >= AUTOPAT_MAX || coins < autoCost) return;
    unlockAudio();
    sfxBuy();
    setGame((prev) => ({
      ...prev,
      coins: prev.coins - autoCost,
      autoPatLevel: prev.autoPatLevel + 1,
    }));
    setToast({ id: ++uid, text: `👻 มือตบออโต้ Lv.${autoPatLevel + 1}!` });
  };

  const handlePoseAction = (pose) => {
    unlockAudio();
    if (ownedPoses.includes(pose.id)) {
      sfxLimb();
      setGame((prev) => ({ ...prev, activePose: pose.id }));
      if (pose.lines.length > 0) {
        setBubble({ id: ++uid, text: pick(pose.lines) });
      }
      return;
    }
    if (coins < pose.cost) return;
    sfxBuy();
    setGame((prev) => ({
      ...prev,
      coins: prev.coins - pose.cost,
      ownedPoses: [...prev.ownedPoses, pose.id],
      activePose: pose.id,
    }));
    setToast({ id: ++uid, text: `${pose.emoji} ปลดล็อกท่า "${pose.name}"!` });
    if (pose.lines.length > 0) {
      setBubble({ id: ++uid, text: pick(pose.lines) });
    }
  };

  const resetLove = () => {
    setGame({
      score: 0,
      coins: 0,
      tapLevel: 1,
      critLevel: 0,
      autoPatLevel: 0,
      ownedPoses: ['normal'],
      activePose: 'normal',
    });
    setCombo(0);
    comboRef.current = 0;
  };

  const blushOpacity = Math.min(0.95, 0.25 + levelIdx * 0.12 + (face === 'happy' ? 0.25 : 0));
  const hitKey = (part) => (hit.part === part ? `${part}-${hit.n}` : part);
  const hitClass = (part) => (hit.part === part ? `nm-hit-${part.replace(/[LR]$/, '')}` : '');

  const isBow = activePose === 'bow';
  const isZen = activePose === 'zen';
  const isDisco = activePose === 'disco';
  const isSpin = activePose === 'spin';
  const isCrab = activePose === 'crab';
  const isHandstand = activePose === 'handstand';

  // Head coordinates (moves low when bowing!)
  const headCx = isBow ? 182 : 130;
  const headCy = isBow ? 302 : isCrab ? 132 : isZen ? 94 : 100;

  return (
    <div className="nm-wrap">
      {/* Top Bar: Affection Meter + Shop Button */}
      <div className="nm-top-row">
        <div className="nm-meter" aria-live="polite">
          <div className="nm-meter-top">
            <span className="nm-meter-title">
              ค่าความชอบของ Non <span className="nm-lv-pill">Lv.{tapLevel}</span>
            </span>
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
            <span className="nm-coins-chip">⭐ {coins}</span>
            {combo >= 3 && <span className="nm-combo">x{combo}!</span>}
            <button type="button" className="nm-reset" onClick={resetLove}>
              เริ่มใหม่
            </button>
          </div>
        </div>

        <button
          type="button"
          className={`nm-shop-btn ${canAffordAnything ? 'has-badge' : ''}`}
          onClick={() => setShopOpen(true)}
          aria-label="เปิดร้านค้าอัปเกรดและท่าแปลกๆ"
        >
          <span className="nm-shop-btn-ico">🛍️</span>
          <span className="nm-shop-btn-txt">ร้านค้า</span>
          {canAffordAnything && <span className="nm-shop-dot" aria-hidden="true" />}
        </button>
      </div>

      {/* Quick Pose Bar (appears once any weird pose is unlocked) */}
      {ownedPoses.length > 1 && (
        <div className="nm-pose-strip" role="group" aria-label="สลับท่าของ Non">
          {POSES.filter((p) => ownedPoses.includes(p.id)).map((p) => (
            <button
              key={p.id}
              type="button"
              className={`nm-pose-pill ${activePose === p.id ? 'is-active' : ''}`}
              onClick={() => handlePoseAction(p)}
            >
              <span>{p.emoji}</span>
              <span>{p.name}</span>
            </button>
          ))}
        </div>
      )}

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
            className={`nm-svg nm-pose-${activePose} ${isMaxLove ? 'is-love' : ''}`}
            viewBox="0 0 260 400"
            role="img"
            aria-label="Non the stickman"
          >
            {/* Name tag ALWAYS upright at top */}
            <g className="nm-name" transform={isBow ? 'translate(42, 188)' : isCrab ? 'translate(0, 26)' : undefined}>
              <rect x="96" y="6" width="68" height="32" rx="16" className="nm-name-bg" />
              <text x="130" y="28" textAnchor="middle" className="nm-name-text">
                Non
              </text>
            </g>

            {/* Pose Props: Disco Ball */}
            {isDisco && (
              <g className="nm-prop-disco" aria-hidden="true">
                <line x1="56" y1="0" x2="56" y2="48" stroke="#c9789f" strokeWidth="2.5" />
                <circle cx="56" cy="64" r="18" fill="#ff9ac6" stroke="#fff" strokeWidth="2.5" />
                <line x1="42" y1="64" x2="70" y2="64" stroke="#fff" strokeWidth="1.4" opacity="0.8" />
                <line x1="56" y1="48" x2="56" y2="80" stroke="#fff" strokeWidth="1.4" opacity="0.8" />
                <line x1="56" y1="64" x2="20" y2="112" stroke="#ff5fa2" strokeWidth="1.5" opacity="0.45" />
                <line x1="56" y1="64" x2="98" y2="118" stroke="#ffd6e7" strokeWidth="1.5" opacity="0.55" />
              </g>
            )}

            {/* Pose Props: Zen Aura Rings */}
            {isZen && (
              <g className="nm-prop-zen" aria-hidden="true">
                <ellipse cx="130" cy="346" rx="56" ry="12" fill="none" stroke="#ff9ac6" strokeWidth="2.5" strokeDasharray="6 6" />
                <ellipse cx="130" cy="346" rx="34" ry="7" fill="none" stroke="#ff5fa2" strokeWidth="2" />
              </g>
            )}

            {/* Pose Body Group (animated per pose!) */}
            <g className={`nm-breathe nm-pose-rig nm-pose-rig--${activePose}`}>
              {/* Legs */}
              {isZen ? (
                <>
                  <g key={hitKey('legL')} className={`nm-part nm-leg-l ${hitClass('legL')}`}>
                    <path d="M130 250 Q82 266 96 292 L134 288" className="nm-stroke" />
                    <path d="M130 250 Q82 266 96 292 L134 288" className="nm-hit" onPointerDown={(e) => handleHit('legL', e)} />
                  </g>
                  <g key={hitKey('legR')} className={`nm-part nm-leg-r ${hitClass('legR')}`}>
                    <path d="M130 250 Q178 266 164 292 L126 288" className="nm-stroke" />
                    <path d="M130 250 Q178 266 164 292 L126 288" className="nm-hit" onPointerDown={(e) => handleHit('legR', e)} />
                  </g>
                </>
              ) : isCrab ? (
                <>
                  <g key={hitKey('legL')} className={`nm-part nm-leg-l ${hitClass('legL')}`}>
                    <path d="M130 278 L84 304 L76 360" className="nm-stroke" />
                    <ellipse cx="72" cy="364" rx="13" ry="7" className="nm-shoe" />
                    <path d="M130 278 L84 304 L76 360" className="nm-hit" onPointerDown={(e) => handleHit('legL', e)} />
                  </g>
                  <g key={hitKey('legR')} className={`nm-part nm-leg-r ${hitClass('legR')}`}>
                    <path d="M130 278 L176 304 L184 360" className="nm-stroke" />
                    <ellipse cx="188" cy="364" rx="13" ry="7" className="nm-shoe" />
                    <path d="M130 278 L176 304 L184 360" className="nm-hit" onPointerDown={(e) => handleHit('legR', e)} />
                  </g>
                </>
              ) : isBow ? (
                <>
                  <g key={hitKey('legL')} className={`nm-part nm-leg-l ${hitClass('legL')}`}>
                    <path d="M74 308 L58 358 L98 360" className="nm-stroke" />
                    <path d="M74 308 L58 358 L98 360" className="nm-hit" onPointerDown={(e) => handleHit('legL', e)} />
                  </g>
                  <g key={hitKey('legR')} className={`nm-part nm-leg-r ${hitClass('legR')}`}>
                    <path d="M84 312 L74 358 L112 360" className="nm-stroke" />
                    <path d="M84 312 L74 358 L112 360" className="nm-hit" onPointerDown={(e) => handleHit('legR', e)} />
                  </g>
                </>
              ) : (
                <>
                  <g key={hitKey('legL')} className={`nm-part nm-leg-l ${hitClass('legL')}`}>
                    <line x1="130" y1="262" x2={isHandstand ? '102' : '92'} y2="360" className="nm-stroke" />
                    <ellipse cx={isHandstand ? '98' : '88'} cy="364" rx="13" ry="7" className="nm-shoe" />
                    <line x1="130" y1="262" x2={isHandstand ? '102' : '92'} y2="360" className="nm-hit" onPointerDown={(e) => handleHit('legL', e)} />
                  </g>
                  <g key={hitKey('legR')} className={`nm-part nm-leg-r ${hitClass('legR')}`}>
                    <line x1="130" y1="262" x2={isHandstand ? '158' : '168'} y2="360" className="nm-stroke" />
                    <ellipse cx={isHandstand ? '162' : '172'} cy="364" rx="13" ry="7" className="nm-shoe" />
                    <line x1="130" y1="262" x2={isHandstand ? '158' : '168'} y2="360" className="nm-hit" onPointerDown={(e) => handleHit('legR', e)} />
                  </g>
                </>
              )}

              {/* Body */}
              <g key={hitKey('body')} className={`nm-part nm-body ${hitClass('body')}`}>
                {isBow ? (
                  <>
                    <path d="M74 308 Q122 272 152 296" className="nm-stroke" />
                    <path d="M74 308 Q122 272 152 296" className="nm-hit nm-hit--wide" onPointerDown={(e) => handleHit('body', e)} />
                  </>
                ) : (
                  <>
                    <line x1="130" y1={isCrab ? 178 : 146} x2="130" y2={isCrab ? 278 : isZen ? 250 : 262} className="nm-stroke" />
                    <path
                      d="M122 196 q8 -10 16 0 q-8 12 -16 0 z"
                      className="nm-chest-heart"
                      transform={isCrab ? 'translate(0 28)' : 'translate(0 4)'}
                    />
                    <line
                      x1="130"
                      y1={isCrab ? 178 : 146}
                      x2="130"
                      y2={isCrab ? 278 : isZen ? 250 : 262}
                      className="nm-hit nm-hit--wide"
                      onPointerDown={(e) => handleHit('body', e)}
                    />
                  </>
                )}
              </g>

              {/* Arms */}
              {isDisco ? (
                <>
                  <g key={hitKey('armL')} className={`nm-part nm-arm-l ${hitClass('armL')}`}>
                    <path d="M130 176 L88 212 L120 232" className="nm-stroke" />
                    <circle cx="122" cy="233" r="8" className="nm-hand" />
                    <path d="M130 176 L88 212 L120 232" className="nm-hit" onPointerDown={(e) => handleHit('armL', e)} />
                  </g>
                  <g key={hitKey('armR')} className={`nm-part nm-arm-r ${hitClass('armR')}`}>
                    <line x1="130" y1="176" x2="196" y2="92" className="nm-stroke" />
                    <circle cx="199" cy="88" r="9" className="nm-hand" />
                    <line x1="130" y1="176" x2="196" y2="92" className="nm-hit" onPointerDown={(e) => handleHit('armR', e)} />
                  </g>
                </>
              ) : isSpin ? (
                <>
                  <g key={hitKey('armL')} className={`nm-part nm-arm-l ${hitClass('armL')}`}>
                    <line x1="130" y1="176" x2="36" y2="176" className="nm-stroke" />
                    <circle cx="32" cy="176" r="8" className="nm-hand" />
                    <line x1="130" y1="176" x2="36" y2="176" className="nm-hit" onPointerDown={(e) => handleHit('armL', e)} />
                  </g>
                  <g key={hitKey('armR')} className={`nm-part nm-arm-r ${hitClass('armR')}`}>
                    <line x1="130" y1="176" x2="224" y2="176" className="nm-stroke" />
                    <circle cx="228" cy="176" r="8" className="nm-hand" />
                    <line x1="130" y1="176" x2="224" y2="176" className="nm-hit" onPointerDown={(e) => handleHit('armR', e)} />
                  </g>
                </>
              ) : isCrab ? (
                <>
                  <g key={hitKey('armL')} className={`nm-part nm-arm-l ${hitClass('armL')}`}>
                    <path d="M130 202 L78 184 L68 136" className="nm-stroke" />
                    <path d="M56 126 Q68 110 74 134 Q82 114 84 134" className="nm-claw" />
                    <path d="M130 202 L78 184 L68 136" className="nm-hit" onPointerDown={(e) => handleHit('armL', e)} />
                  </g>
                  <g key={hitKey('armR')} className={`nm-part nm-arm-r ${hitClass('armR')}`}>
                    <path d="M130 202 L182 184 L192 136" className="nm-stroke" />
                    <path d="M204 126 Q192 110 186 134 Q178 114 176 134" className="nm-claw" />
                    <path d="M130 202 L182 184 L192 136" className="nm-hit" onPointerDown={(e) => handleHit('armR', e)} />
                  </g>
                </>
              ) : isZen ? (
                <>
                  <g key={hitKey('armL')} className={`nm-part nm-arm-l ${hitClass('armL')}`}>
                    <path d="M130 170 L88 214 L92 254" className="nm-stroke" />
                    <circle cx="92" cy="256" r="7.5" className="nm-hand" />
                    <path d="M130 170 L88 214 L92 254" className="nm-hit" onPointerDown={(e) => handleHit('armL', e)} />
                  </g>
                  <g key={hitKey('armR')} className={`nm-part nm-arm-r ${hitClass('armR')}`}>
                    <path d="M130 170 L172 214 L168 254" className="nm-stroke" />
                    <circle cx="168" cy="256" r="7.5" className="nm-hand" />
                    <path d="M130 170 L172 214 L168 254" className="nm-hit" onPointerDown={(e) => handleHit('armR', e)} />
                  </g>
                </>
              ) : isBow ? (
                <>
                  <g key={hitKey('armL')} className={`nm-part nm-arm-l ${hitClass('armL')}`}>
                    <path d="M132 292 L154 358 L190 360" className="nm-stroke" />
                    <path d="M132 292 L154 358 L190 360" className="nm-hit" onPointerDown={(e) => handleHit('armL', e)} />
                  </g>
                  <g key={hitKey('armR')} className={`nm-part nm-arm-r ${hitClass('armR')}`}>
                    <path d="M142 296 L166 358 L206 360" className="nm-stroke" />
                    <path d="M142 296 L166 358 L206 360" className="nm-hit" onPointerDown={(e) => handleHit('armR', e)} />
                  </g>
                </>
              ) : (
                <>
                  <g key={hitKey('armL')} className={`nm-part nm-arm-l ${hitClass('armL')}`}>
                    <line x1="130" y1="176" x2={isHandstand ? '92' : '78'} y2={isHandstand ? '118' : '236'} className="nm-stroke" />
                    <circle cx={isHandstand ? '90' : '75'} cy={isHandstand ? '114' : '239'} r="8" className="nm-hand" />
                    <line x1="130" y1="176" x2={isHandstand ? '92' : '78'} y2={isHandstand ? '118' : '236'} className="nm-hit" onPointerDown={(e) => handleHit('armL', e)} />
                  </g>
                  <g key={hitKey('armR')} className={`nm-part nm-arm-r ${hitClass('armR')}`}>
                    <line x1="130" y1="176" x2={isHandstand ? '168' : '182'} y2={isHandstand ? '118' : '236'} className="nm-stroke" />
                    <circle cx={isHandstand ? '170' : '185'} cy={isHandstand ? '114' : '239'} r="8" className="nm-hand" />
                    <line x1="130" y1="176" x2={isHandstand ? '168' : '182'} y2={isHandstand ? '118' : '236'} className="nm-hit" onPointerDown={(e) => handleHit('armR', e)} />
                  </g>
                </>
              )}

              {/* Head */}
              <g
                key={hitKey('head')}
                className={`nm-part nm-head ${hitClass('head')}`}
                transform={`translate(${headCx - 130}, ${headCy - 100})`}
              >
                <circle cx="130" cy="100" r={isBow ? 38 : 46} className="nm-head-fill" />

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
                {face !== 'ouch' && isSpin && (
                  <g className="nm-face-line">
                    <circle cx="113" cy="95" r="7" />
                    <circle cx="113" cy="95" r="2.5" />
                    <circle cx="147" cy="95" r="7" />
                    <circle cx="147" cy="95" r="2.5" />
                  </g>
                )}
                {face !== 'ouch' && !isSpin && (isZen || isBow || (face === 'happy' && !isMaxLove)) && (
                  <g className="nm-face-line">
                    <path d="M106 98 Q113 87 120 98" />
                    <path d="M140 98 Q147 87 154 98" />
                  </g>
                )}
                {face !== 'ouch' && !isSpin && !isZen && !isBow && !isMaxLove && face === 'idle' && (
                  <g className="nm-eyes-idle">
                    <circle cx="114" cy="95" r="5" />
                    <circle cx="146" cy="95" r="5" />
                    <circle cx="116" cy="93" r="1.6" className="nm-eye-shine" />
                    <circle cx="148" cy="93" r="1.6" className="nm-eye-shine" />
                  </g>
                )}
                {isMaxLove && face !== 'ouch' && !isSpin && !isZen && !isBow && (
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
              animate={{ x: p.dx, y: p.dy, scale: 1.15, opacity: 0 }}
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
                y: p.kind === 'crit' ? -105 : p.kind === 'gain' ? -86 : -46,
                scale: p.kind === 'crit' ? 1.3 : p.kind === 'gain' ? 1.15 : 1,
                opacity: [0, 1, 1, 0],
              }}
              transition={{ duration: p.kind === 'crit' ? 1.25 : p.kind === 'gain' ? 1.15 : 0.8, ease: 'easeOut' }}
            >
              {p.text}
            </motion.span>
          )
        )}

        {/* Level-up / Unlock toast */}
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
              {toast.text}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <p className="nm-hint">
        👆 แตะ ตบ ทุบ ตี ตรงไหนของ Non ก็ได้ · สะสม ⭐ ไปซื้ออัปเกรด &amp; ท่าแปลกๆ ในร้านค้า!
      </p>

      {/* ─── Pastel Pink Shop Modal ─────────────────────────────────────── */}
      <AnimatePresence>
        {shopOpen && (
          <motion.div
            className="nm-shop-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setShopOpen(false)}
          >
            <motion.div
              className="nm-shop-modal"
              role="dialog"
              aria-modal="true"
              aria-label="ร้านค้าของ Non"
              initial={{ opacity: 0, y: 28, scale: 0.92 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 20, scale: 0.95 }}
              transition={{ type: 'spring', stiffness: 320, damping: 24 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="nm-shop-head">
                <div>
                  <h2 className="nm-shop-title">🛍️ ร้านค้าของ Non</h2>
                  <p className="nm-shop-sub">ใช้เหรียญหัวใจอัปเลเวลการกด &amp; ปลดล็อกท่าแปลกๆ</p>
                </div>
                <div className="nm-shop-head-right">
                  <span className="nm-shop-wallet">⭐ {coins}</span>
                  <button
                    type="button"
                    className="nm-shop-close"
                    onClick={() => setShopOpen(false)}
                    aria-label="ปิดร้านค้า"
                  >
                    ✕
                  </button>
                </div>
              </div>

              <div className="nm-shop-tabs" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={shopTab === 'upgrades'}
                  className={`nm-shop-tab ${shopTab === 'upgrades' ? 'is-active' : ''}`}
                  onClick={() => setShopTab('upgrades')}
                >
                  ⚡ อัปเกรดการกด
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={shopTab === 'poses'}
                  className={`nm-shop-tab ${shopTab === 'poses' ? 'is-active' : ''}`}
                  onClick={() => setShopTab('poses')}
                >
                  🤪 ท่าแปลกๆ ({ownedPoses.length - 1}/{POSES.length - 1})
                </button>
              </div>

              <div className="nm-shop-body">
                {shopTab === 'upgrades' ? (
                  <div className="nm-shop-list">
                    {/* 1. Tap Power */}
                    <div className="nm-shop-item">
                      <div className="nm-shop-ico">👋</div>
                      <div className="nm-shop-info">
                        <div className="nm-shop-name">
                          มือตบอัปเกรด <span className="nm-shop-lv">Lv.{tapLevel}/{TAP_POWER_MAX}</span>
                        </div>
                        <div className="nm-shop-desc">
                          เพิ่มแต้มต่อคลิก +{getTapPowerBonus(tapLevel)} → +{getTapPowerBonus(Math.min(TAP_POWER_MAX, tapLevel + 1))}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="nm-buy-btn"
                        disabled={tapLevel >= TAP_POWER_MAX || coins < tapCost}
                        onClick={buyTapPower}
                      >
                        {tapLevel >= TAP_POWER_MAX ? 'MAX ✨' : `⭐ ${tapCost}`}
                      </button>
                    </div>

                    {/* 2. Super Crit */}
                    <div className="nm-shop-item">
                      <div className="nm-shop-ico">💥</div>
                      <div className="nm-shop-info">
                        <div className="nm-shop-name">
                          คริติคอลใจละลาย <span className="nm-shop-lv">Lv.{critLevel}/{CRIT_MAX}</span>
                        </div>
                        <div className="nm-shop-desc">
                          โอกาสตบติด x3! (ตอนนี้ {Math.round(getCritChance(critLevel) * 100)}%)
                        </div>
                      </div>
                      <button
                        type="button"
                        className="nm-buy-btn"
                        disabled={critLevel >= CRIT_MAX || coins < critCost}
                        onClick={buyCrit}
                      >
                        {critLevel >= CRIT_MAX ? 'MAX ✨' : `⭐ ${critCost}`}
                      </button>
                    </div>

                    {/* 3. Auto-Pat */}
                    <div className="nm-shop-item">
                      <div className="nm-shop-ico">👻</div>
                      <div className="nm-shop-info">
                        <div className="nm-shop-name">
                          มือตบออโต้ <span className="nm-shop-lv">Lv.{autoPatLevel}/{AUTOPAT_MAX}</span>
                        </div>
                        <div className="nm-shop-desc">
                          ตบ Non ให้อัตโนมัติเรื่อยๆ (+{autoPatLevel * 2} ต่อรอบ)
                        </div>
                      </div>
                      <button
                        type="button"
                        className="nm-buy-btn"
                        disabled={autoPatLevel >= AUTOPAT_MAX || coins < autoCost}
                        onClick={buyAutoPat}
                      >
                        {autoPatLevel >= AUTOPAT_MAX ? 'MAX ✨' : `⭐ ${autoCost}`}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="nm-shop-list">
                    {POSES.map((pose) => {
                      const owned = ownedPoses.includes(pose.id);
                      const equipped = activePose === pose.id;
                      return (
                        <div
                          key={pose.id}
                          className={`nm-shop-item ${equipped ? 'is-equipped' : ''}`}
                        >
                          <div className="nm-shop-ico">{pose.emoji}</div>
                          <div className="nm-shop-info">
                            <div className="nm-shop-name">{pose.name}</div>
                            <div className="nm-shop-desc">{pose.desc}</div>
                          </div>
                          <button
                            type="button"
                            className={`nm-buy-btn ${owned ? 'is-owned' : ''} ${equipped ? 'is-equipped' : ''}`}
                            disabled={!owned && coins < pose.cost}
                            onClick={() => handlePoseAction(pose)}
                          >
                            {equipped ? 'กำลังใช้ 💖' : owned ? 'ใช้ท่านี้' : `⭐ ${pose.cost}`}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
