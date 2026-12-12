import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useAnimate } from 'framer-motion';
import {
  AUTOPAT_MAX,
  CRIT_MAX,
  MAX_AFFECTION_LEVEL,
  POSES,
  POSE_BY_ID,
  TAP_POWER_MAX,
  getAffectionLevelInfo,
  getAutoPatCost,
  getCritChance,
  getCritCost,
  getTapPowerBonus,
  getTapPowerCost,
} from './shopData';
import {
  sfxBody,
  sfxBuy,
  sfxCaress,
  sfxCrit,
  sfxHappy,
  sfxHead,
  sfxHold,
  sfxKiss,
  sfxLevelUp,
  sfxLimb,
  unlockAudio,
} from './sfx';
import { syncDeviceSorryActivity } from '../lib/sorryTracker';

const LEGACY_KEY = 'ozonz_non_affection_v1';
const STATE_KEY = 'ozonz_non_shop_v1';

const PARTS = {
  head: { gain: 4, sfx: sfxHead, verb: 'โป๊ก!', lines: ['อุ๊ย หัวน้า 🥺', 'hehe ตีอีกก็ได้', 'มึนเลย แต่ชอบ 💫', 'โป๊กกก 🤭'] },
  body: { gain: 3, sfx: sfxBody, verb: 'ปุ้ก!', lines: ['อึ๊ก! แต่ชอบ 😳', 'ตบเบาๆ ดีจัง', 'ฮึบ! ไม่เจ็บหรอก 💪', 'อุ่นๆ 🥰'] },
  armL: { gain: 2, sfx: sfxLimb, verb: 'แปะ!', lines: ['อ๊ะ แขนน~', 'จับมือหน่อยสิ 🤝', 'hehe 🤭'] },
  armR: { gain: 2, sfx: sfxLimb, verb: 'แปะ!', lines: ['อ๊ะ แขนน~', 'จับมือหน่อยสิ 🤝', 'hehe 🤭'] },
  legL: { gain: 2, sfx: sfxLimb, verb: 'ตุบ!', lines: ['ขาาา 🦵', 'จั๊กจี้อ่ะ 🤭', 'อ๊ากก ชอบบ'] },
  legR: { gain: 2, sfx: sfxLimb, verb: 'ตุบ!', lines: ['ขาาา 🦵', 'จั๊กจี้อ่ะ 🤭', 'อ๊ากก ชอบบ'] },
};

const LOVE_LINES = ['ชอบที่สุดเลย 💖', 'ไม่โกรธแล้วนะ? 🥺', 'อีกๆ 🥰', 'ขอโทษนะ รักนะ 💗'];

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function loadInitialState() {
  try {
    const raw = window.localStorage.getItem(STATE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      const validOwned = Array.isArray(parsed.ownedPoses)
        ? parsed.ownedPoses.filter((id) => Boolean(POSE_BY_ID[id]))
        : [];
      const ownedPoses = Array.from(new Set(['normal', ...validOwned]));
      return {
        score: Math.max(0, Number(parsed.score) || 0),
        coins: Math.max(0, Number(parsed.coins) || 0),
        tapLevel: Math.max(1, Math.min(TAP_POWER_MAX, Number(parsed.tapLevel) || 1)),
        critLevel: Math.max(0, Math.min(CRIT_MAX, Number(parsed.critLevel) || 0)),
        autoPatLevel: Math.max(0, Math.min(AUTOPAT_MAX, Number(parsed.autoPatLevel) || 0)),
        ownedPoses,
        activePose: ownedPoses.includes(parsed.activePose) ? parsed.activePose : 'normal',
        poseCounts: parsed.poseCounts && typeof parsed.poseCounts === 'object' ? parsed.poseCounts : {},
        partCounts: parsed.partCounts && typeof parsed.partCounts === 'object' ? parsed.partCounts : {},
        totalHits: Math.max(0, Number(parsed.totalHits) || 0),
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
    poseCounts: {},
    partCounts: {},
    totalHits: 0,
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
  const [kissMarks, setKissMarks] = useState([]);
  const [bubble, setBubble] = useState(null);
  const [combo, setCombo] = useState(0);
  const [toast, setToast] = useState(null);

  // Shop UI state
  const [shopOpen, setShopOpen] = useState(false);
  const [shopTab, setShopTab] = useState('upgrades'); // upgrades | poses

  const { score, coins, tapLevel, critLevel, autoPatLevel, ownedPoses, activePose } = game;
  const poseMeta = POSE_BY_ID[activePose] || POSES[0];
  const gameRef = useRef(game);
  const syncTimerRef = useRef(null);
  const dirtyRef = useRef(false);

  useEffect(() => {
    gameRef.current = game;
  }, [game]);

  const levelInfo = getAffectionLevelInfo(score);
  const progress = levelInfo.progress;
  const isMaxLove = levelInfo.isMax;

  const pushDeviceStats = useCallback((snapshot) => {
    const s = snapshot || gameRef.current;
    const lv = getAffectionLevelInfo(s.score).level;
    dirtyRef.current = false;
    syncDeviceSorryActivity({
      ownedPoses: s.ownedPoses,
      activePose: s.activePose,
      poseCounts: s.poseCounts,
      partCounts: s.partCounts,
      totalHits: s.totalHits,
      score: s.score,
      affectionLevel: lv,
      tapLevel: s.tapLevel,
      critLevel: s.critLevel,
      autoPatLevel: s.autoPatLevel,
    });
  }, []);

  const scheduleDeviceSync = useCallback(
    (immediate = false, snapshot = null) => {
      dirtyRef.current = true;
      clearTimeout(syncTimerRef.current);
      if (immediate) {
        pushDeviceStats(snapshot);
      } else {
        syncTimerRef.current = setTimeout(() => {
          pushDeviceStats();
        }, 1400);
      }
    },
    [pushDeviceStats]
  );

  // Flush pending sync if user closes/switches tab
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden' && dirtyRef.current) {
        clearTimeout(syncTimerRef.current);
        pushDeviceStats();
      }
    };
    document.addEventListener('visibilitychange', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      clearTimeout(syncTimerRef.current);
    };
  }, [pushDeviceStats]);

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

  const spawnParticles = useCallback((x, y, gainText, verb, isCrit = false, modeId = 'normal') => {
    const id = ++uid;
    const count = isCrit ? 12 : 7;
    const pool = isCrit
      ? ['💖', '💘', '✨', '🌟', '💗']
      : modeId === 'kiss'
        ? ['💋', '💖', '💘', '💕', '✨']
        : modeId === 'caress'
          ? ['✨', '💗', '🌸', '💕', '💖']
          : ['💗', '💖', '💕', '✨', '💘'];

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
        emoji: pick(pool),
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

  // Leave a cute fading kiss mark when in Kiss mode
  const spawnKissMark = useCallback((x, y) => {
    const id = ++uid;
    const rot = -22 + Math.random() * 44;
    setKissMarks((prev) => [...prev, { id, x, y, rot }].slice(-12));
    setTimeout(() => {
      setKissMarks((prev) => prev.filter((k) => k.id !== id));
    }, 2400);
  }, []);

  // Auto-Pat passive generator when upgraded
  useEffect(() => {
    if (!interactive || autoPatLevel <= 0) return undefined;
    const intervalMs = Math.max(550, 1450 - autoPatLevel * 180);
    const timer = setInterval(() => {
      const autoGain = autoPatLevel * 2;
      setGame((prev) => {
        const nextScore = prev.score + autoGain;
        const prevLv = getAffectionLevelInfo(prev.score);
        const nextLv = getAffectionLevelInfo(nextScore);
        if (nextLv.level > prevLv.level) {
          setToast({ id: ++uid, text: `Lv.${nextLv.level} ${nextLv.emoji} Non ${nextLv.label}!` });
        }
        return { ...prev, score: nextScore, coins: prev.coins + autoGain };
      });
      const rect = stageRef.current?.getBoundingClientRect();
      if (rect) {
        const rx = rect.width * (0.42 + Math.random() * 0.16);
        const ry = rect.height * (0.38 + Math.random() * 0.22);
        spawnParticles(rx, ry, `+${autoGain} 💗`, 'แปะ~', false, activePose);
      }
    }, intervalMs);
    return () => clearInterval(timer);
  }, [activePose, autoPatLevel, interactive, spawnParticles]);

  const handleHit = useCallback(
    (part, e) => {
      if (!interactive) return;
      e.stopPropagation();
      unlockAudio();
      const conf = PARTS[part];
      const modeBonus = poseMeta.bonusGain || 0;

      // Combo tracking
      const now = performance.now();
      comboRef.current = now - lastHitRef.current < 750 ? comboRef.current + 1 : 1;
      lastHitRef.current = now;
      setCombo(comboRef.current);

      const comboBonus = Math.floor(comboRef.current / 5);
      const tapBonus = getTapPowerBonus(tapLevel);
      const isCrit = critLevel > 0 && Math.random() < getCritChance(critLevel);
      const rawGain = conf.gain + tapBonus + modeBonus + comboBonus;
      const gain = isCrit ? rawGain * 3 : rawGain;

      // Mode-specific sound
      if (isCrit) {
        sfxCrit();
      } else if (activePose === 'kiss') {
        sfxKiss();
      } else if (activePose === 'caress' || activePose === 'clingy') {
        sfxCaress();
      } else if (activePose === 'hold') {
        sfxHold();
      } else {
        conf.sfx();
      }
      setTimeout(() => sfxHappy(), 140);

      // Particles & kiss mark at click position
      const rect = stageRef.current?.getBoundingClientRect();
      if (rect) {
        const px = e.clientX - rect.left;
        const py = e.clientY - rect.top;
        if (activePose === 'kiss') {
          spawnKissMark(px, py);
        }
        spawnParticles(
          px,
          py,
          isCrit ? `CRIT +${gain} 💘` : `+${gain} 💗`,
          isCrit ? 'ใจละลาย!!' : poseMeta.verb || conf.verb,
          isCrit,
          activePose
        );
      }

      // Part wiggle + whole body reaction
      setHit((prev) => ({ part, n: prev.n + 1 }));
      const dir = e.clientX < (rect ? rect.left + rect.width / 2 : 0) ? 1 : -1;
      const isGentle = activePose === 'caress' || activePose === 'kiss' || activePose === 'hold' || activePose === 'clingy';
      if (figureScope.current) {
        animateFigure(
          figureScope.current,
          isGentle
            ? {
                scaleY: [1, 1.05, 0.97, 1.02, 1],
                scaleX: [1, 0.97, 1.04, 0.99, 1],
                rotate: [0, dir * 5, -dir * 4, dir * 2, 0],
              }
            : {
                scaleY: [1, isCrit ? 0.84 : 0.9, 1.06, 0.98, 1],
                scaleX: [1, isCrit ? 1.14 : 1.08, 0.96, 1.01, 1],
                rotate: [0, dir * (isCrit ? 10 : 6), -dir * 3, dir, 0],
              },
          { duration: 0.52, ease: 'easeOut' }
        );
      }

      // Face: gentle modes go straight to blushing happy; normal/bow briefly ouch -> happy
      clearTimeout(faceTimerRef.current);
      if (isGentle) {
        setFace('happy');
        faceTimerRef.current = setTimeout(() => setFace('idle'), 1900);
      } else {
        setFace('ouch');
        faceTimerRef.current = setTimeout(() => {
          setFace('happy');
          faceTimerRef.current = setTimeout(() => setFace('idle'), 1600);
        }, 200);
      }

      // Affection + Coins + level up + per-device hit stats
      setGame((prev) => {
        const nextScore = prev.score + gain;
        const prevLv = getAffectionLevelInfo(prev.score);
        const nextLv = getAffectionLevelInfo(nextScore);
        if (nextLv.level > prevLv.level) {
          setTimeout(() => sfxLevelUp(), 260);
          setToast({ id: ++uid, text: `Lv.${nextLv.level} ${nextLv.emoji} Non ${nextLv.label}!` });
        }
        const nextPoseCounts = {
          ...(prev.poseCounts || {}),
          [activePose]: ((prev.poseCounts && prev.poseCounts[activePose]) || 0) + 1,
        };
        const nextPartCounts = {
          ...(prev.partCounts || {}),
          [part]: ((prev.partCounts && prev.partCounts[part]) || 0) + 1,
        };
        return {
          ...prev,
          score: nextScore,
          coins: prev.coins + gain,
          poseCounts: nextPoseCounts,
          partCounts: nextPartCounts,
          totalHits: (prev.totalHits || 0) + 1,
        };
      });
      scheduleDeviceSync(false);

      // Mode-aware speech bubble
      clearTimeout(bubbleTimerRef.current);
      const poseLines = poseMeta.lines || [];
      let line;
      if (poseLines.length > 0 && Math.random() < 0.72) {
        line = pick(poseLines);
      } else if (Math.random() < 0.3) {
        line = pick(LOVE_LINES);
      } else {
        line = pick(conf.lines);
      }
      setBubble({ id: ++uid, text: line });
      bubbleTimerRef.current = setTimeout(() => setBubble(null), 1700);
    },
    [activePose, animateFigure, critLevel, figureScope, interactive, poseMeta, scheduleDeviceSync, spawnKissMark, spawnParticles, tapLevel]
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
      sfxCaress();
      const next = { ...gameRef.current, activePose: pose.id };
      setGame(next);
      scheduleDeviceSync(true, next);
      if (pose.lines.length > 0) {
        setBubble({ id: ++uid, text: pick(pose.lines) });
      }
      return;
    }
    if (coins < pose.cost) return;
    sfxBuy();
    const next = {
      ...gameRef.current,
      coins: gameRef.current.coins - pose.cost,
      ownedPoses: [...gameRef.current.ownedPoses, pose.id],
      activePose: pose.id,
    };
    setGame(next);
    scheduleDeviceSync(true, next);
    setToast({ id: ++uid, text: `${pose.emoji} ปลดล็อกโหมด "${pose.name}"!` });
    if (pose.lines.length > 0) {
      setBubble({ id: ++uid, text: pick(pose.lines) });
    }
  };

  const resetLove = () => {
    const fresh = {
      score: 0,
      coins: 0,
      tapLevel: 1,
      critLevel: 0,
      autoPatLevel: 0,
      ownedPoses: ['normal'],
      activePose: 'normal',
      poseCounts: {},
      partCounts: {},
      totalHits: 0,
    };
    setGame(fresh);
    scheduleDeviceSync(true, fresh);
    setCombo(0);
    comboRef.current = 0;
  };

  const isCaress = activePose === 'caress';
  const isKiss = activePose === 'kiss';
  const isHold = activePose === 'hold';
  const isClingy = activePose === 'clingy';
  const isBow = activePose === 'bow';

  const blushOpacity = Math.min(
    1,
    0.28 +
      (levelInfo.level / MAX_AFFECTION_LEVEL) * 0.6 +
      (face === 'happy' ? 0.25 : 0) +
      (isKiss || isCaress || isClingy ? 0.35 : 0)
  );
  const hitKey = (part) => (hit.part === part ? `${part}-${hit.n}` : part);
  const hitClass = (part) => (hit.part === part ? `nm-hit-${part.replace(/[LR]$/, '')}` : '');

  const headCx = isBow ? 182 : 130;
  const headCy = isBow ? 302 : 100;
  const showHeartEyes = (isMaxLove || isKiss) && face !== 'ouch' && !isBow;
  const showBlissEyes = !showHeartEyes && face !== 'ouch' && (isCaress || isBow || face === 'happy');

  return (
    <div className="nm-wrap">
      {/* Top Bar: Affection Meter + Shop Button */}
      <div className="nm-top-row">
        <div className="nm-meter" aria-live="polite">
          <div className="nm-meter-top">
            <span className="nm-meter-title">
              ค่าความชอบของ Non <span className="nm-lv-pill">Lv.{levelInfo.level}/{MAX_AFFECTION_LEVEL}</span>
            </span>
            <span className="nm-meter-level">
              {levelInfo.emoji} {levelInfo.label}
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
              💖 {score.toLocaleString()} {levelInfo.nextMin ? `/ ${levelInfo.nextMin.toLocaleString()}` : '· MAX LV.100'}
            </span>
            <span className="nm-coins-chip">⭐ {coins.toLocaleString()}</span>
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
          aria-label="เปิดร้านค้าอัปเกรดและโหมดอ้อน"
        >
          <span className="nm-shop-btn-ico">🛍️</span>
          <span className="nm-shop-btn-txt">ร้านค้า</span>
          {canAffordAnything && <span className="nm-shop-dot" aria-hidden="true" />}
        </button>
      </div>

      {/* Quick Mode Bar (appears once any mode is unlocked) */}
      {ownedPoses.length > 1 && (
        <div className="nm-pose-strip" role="group" aria-label="สลับโหมดของ Non">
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
      <div
        ref={stageRef}
        className={`nm-stage nm-cursor-${activePose} ${interactive ? 'is-live' : ''}`}
      >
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
            className={`nm-svg nm-pose-${activePose} ${isMaxLove || isKiss || isHold ? 'is-love' : ''}`}
            viewBox="0 0 260 400"
            role="img"
            aria-label="Non the stickman"
          >
            {/* Name tag ALWAYS upright above head */}
            <g className="nm-name" transform={isBow ? 'translate(42, 188)' : undefined}>
              <rect x="96" y="6" width="68" height="32" rx="16" className="nm-name-bg" />
              <text x="130" y="28" textAnchor="middle" className="nm-name-text">
                Non
              </text>
            </g>

            {/* Romantic Aura for Caress / Kiss / Hold / Clingy */}
            {(isCaress || isKiss || isHold || isClingy) && (
              <g className="nm-love-aura" aria-hidden="true">
                <circle cx="130" cy="185" r="88" fill="none" stroke="#ff9ac6" strokeWidth="2" strokeDasharray="5 7" opacity="0.55" />
                <text x="52" y="96" fontSize="18">💗</text>
                <text x="192" y="106" fontSize="16">{isKiss ? '💋' : '✨'}</text>
              </g>
            )}

            {/* Pose Body Group */}
            <g className={`nm-breathe nm-pose-rig nm-pose-rig--${activePose}`}>
              {/* Legs */}
              {isBow ? (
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
                    <line x1="130" y1="262" x2={isClingy ? '104' : '92'} y2="360" className="nm-stroke" />
                    <ellipse cx={isClingy ? '100' : '88'} cy="364" rx="13" ry="7" className="nm-shoe" />
                    <line x1="130" y1="262" x2={isClingy ? '104' : '92'} y2="360" className="nm-hit" onPointerDown={(e) => handleHit('legL', e)} />
                  </g>
                  <g key={hitKey('legR')} className={`nm-part nm-leg-r ${hitClass('legR')}`}>
                    <line x1="130" y1="262" x2={isClingy ? '156' : '168'} y2="360" className="nm-stroke" />
                    <ellipse cx={isClingy ? '160' : '172'} cy="364" rx="13" ry="7" className="nm-shoe" />
                    <line x1="130" y1="262" x2={isClingy ? '156' : '168'} y2="360" className="nm-hit" onPointerDown={(e) => handleHit('legR', e)} />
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
                    <line x1="130" y1="146" x2="130" y2="262" className="nm-stroke" />
                    <path
                      d="M122 196 q8 -10 16 0 q-8 12 -16 0 z"
                      className="nm-chest-heart"
                      transform="translate(0 4)"
                    />
                    <line
                      x1="130"
                      y1="146"
                      x2="130"
                      y2="262"
                      className="nm-hit nm-hit--wide"
                      onPointerDown={(e) => handleHit('body', e)}
                    />
                  </>
                )}
              </g>

              {/* Arms */}
              {isHold ? (
                // Wide open arms reaching out for a tight hug
                <>
                  <g key={hitKey('armL')} className={`nm-part nm-arm-l ${hitClass('armL')}`}>
                    <path d="M130 176 Q84 166 56 196" className="nm-stroke" />
                    <circle cx="53" cy="199" r="9" className="nm-hand" />
                    <path d="M130 176 Q84 166 56 196" className="nm-hit" onPointerDown={(e) => handleHit('armL', e)} />
                  </g>
                  <g key={hitKey('armR')} className={`nm-part nm-arm-r ${hitClass('armR')}`}>
                    <path d="M130 176 Q176 166 204 196" className="nm-stroke" />
                    <circle cx="207" cy="199" r="9" className="nm-hand" />
                    <path d="M130 176 Q176 166 204 196" className="nm-hit" onPointerDown={(e) => handleHit('armR', e)} />
                  </g>
                </>
              ) : isClingy ? (
                // Shy clasped hands near chin begging for affection
                <>
                  <g key={hitKey('armL')} className={`nm-part nm-arm-l ${hitClass('armL')}`}>
                    <path d="M130 176 Q92 186 114 154" className="nm-stroke" />
                    <circle cx="116" cy="152" r="8" className="nm-hand" />
                    <path d="M130 176 Q92 186 114 154" className="nm-hit" onPointerDown={(e) => handleHit('armL', e)} />
                  </g>
                  <g key={hitKey('armR')} className={`nm-part nm-arm-r ${hitClass('armR')}`}>
                    <path d="M130 176 Q168 186 146 154" className="nm-stroke" />
                    <circle cx="144" cy="152" r="8" className="nm-hand" />
                    <path d="M130 176 Q168 186 146 154" className="nm-hit" onPointerDown={(e) => handleHit('armR', e)} />
                  </g>
                </>
              ) : isCaress || isKiss ? (
                // Soft blushing pose — hands shyly up near cheeks / heart
                <>
                  <g key={hitKey('armL')} className={`nm-part nm-arm-l ${hitClass('armL')}`}>
                    <path d="M130 176 Q88 184 98 134" className="nm-stroke" />
                    <circle cx="99" cy="131" r="8" className="nm-hand" />
                    <path d="M130 176 Q88 184 98 134" className="nm-hit" onPointerDown={(e) => handleHit('armL', e)} />
                  </g>
                  <g key={hitKey('armR')} className={`nm-part nm-arm-r ${hitClass('armR')}`}>
                    <path d="M130 176 Q172 184 162 134" className="nm-stroke" />
                    <circle cx="161" cy="131" r="8" className="nm-hand" />
                    <path d="M130 176 Q172 184 162 134" className="nm-hit" onPointerDown={(e) => handleHit('armR', e)} />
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
                    <line x1="130" y1="176" x2="78" y2="236" className="nm-stroke" />
                    <circle cx="75" cy="239" r="8" className="nm-hand" />
                    <line x1="130" y1="176" x2="78" y2="236" className="nm-hit" onPointerDown={(e) => handleHit('armL', e)} />
                  </g>
                  <g key={hitKey('armR')} className={`nm-part nm-arm-r ${hitClass('armR')}`}>
                    <line x1="130" y1="176" x2="182" y2="236" className="nm-stroke" />
                    <circle cx="185" cy="239" r="8" className="nm-hand" />
                    <line x1="130" y1="176" x2="182" y2="236" className="nm-hit" onPointerDown={(e) => handleHit('armR', e)} />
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

                {/* Blush (extra rosy when kissed/caressed/clingy!) */}
                <ellipse
                  cx="102"
                  cy="112"
                  rx={isKiss || isCaress ? 12 : 9}
                  ry={isKiss || isCaress ? 7 : 5.5}
                  className="nm-blush"
                  style={{ opacity: blushOpacity }}
                />
                <ellipse
                  cx="158"
                  cy="112"
                  rx={isKiss || isCaress ? 12 : 9}
                  ry={isKiss || isCaress ? 7 : 5.5}
                  className="nm-blush"
                  style={{ opacity: blushOpacity }}
                />

                {/* Eyes */}
                {face === 'ouch' && (
                  <g className="nm-face-line">
                    <path d="M106 88 L118 95 L106 102" />
                    <path d="M154 88 L142 95 L154 102" />
                  </g>
                )}
                {showHeartEyes && (
                  <g className="nm-eyes-love">
                    <path d="M114 101 l-7 -7 a4.2 4.2 0 0 1 7 -4.5 a4.2 4.2 0 0 1 7 4.5 z" />
                    <path d="M146 101 l-7 -7 a4.2 4.2 0 0 1 7 -4.5 a4.2 4.2 0 0 1 7 4.5 z" />
                  </g>
                )}
                {showBlissEyes && (
                  <g className="nm-face-line">
                    <path d="M106 98 Q113 87 120 98" />
                    <path d="M140 98 Q147 87 154 98" />
                  </g>
                )}
                {face !== 'ouch' && !showHeartEyes && !showBlissEyes && (
                  <g className="nm-eyes-idle">
                    <circle cx="114" cy="95" r={isClingy ? 6.5 : 5} />
                    <circle cx="146" cy="95" r={isClingy ? 6.5 : 5} />
                    <circle cx="116" cy="92.5" r={isClingy ? 2.4 : 1.6} className="nm-eye-shine" />
                    <circle cx="148" cy="92.5" r={isClingy ? 2.4 : 1.6} className="nm-eye-shine" />
                  </g>
                )}

                {/* Mouth */}
                {face === 'ouch' ? (
                  <path d="M119 118 q3.5 -5 7 0 q3.5 5 7 0 q3.5 -5 7 0" className="nm-face-line nm-mouth" />
                ) : isKiss ? (
                  <path d="M124 114 q3 -3 6 0 q3 -3 6 0 q-3 6 -6 6 q-3 0 -6 -6 z" className="nm-mouth-open" />
                ) : face === 'happy' || isHold || isCaress || levelInfo.level >= 30 ? (
                  <path d="M117 112 Q130 132 143 112 Z" className="nm-mouth-open" />
                ) : (
                  <path d="M121 115 Q130 122 139 115" className="nm-face-line nm-mouth" />
                )}

                <circle cx="130" cy="100" r="56" className="nm-hit" onPointerDown={(e) => handleHit('head', e)} />
              </g>
            </g>
          </svg>
        </div>

        {/* Fading Kiss Marks on Stage */}
        <AnimatePresence>
          {kissMarks.map((k) => (
            <motion.span
              key={k.id}
              className="nm-kiss-mark"
              style={{ left: k.x, top: k.y }}
              initial={{ scale: 0.3, opacity: 0, rotate: k.rot }}
              animate={{ scale: 1.15, opacity: 0.92, rotate: k.rot }}
              exit={{ scale: 0.85, opacity: 0 }}
              transition={{ duration: 0.25 }}
            >
              💋
            </motion.span>
          ))}
        </AnimatePresence>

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
        👆 แตะตรงไหนของ Non ก็ได้ · สะสม ⭐ ไปปลดล็อกโหมด ลูบไล้ · จูบ · จับ · อ้อน ในร้านค้า!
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
                  <p className="nm-shop-sub">อัปเกรดเลเวลการกด &amp; ปลดล็อกโหมดสกินชิพสุดหวาน</p>
                </div>
                <div className="nm-shop-head-right">
                  <span className="nm-shop-wallet">⭐ {coins.toLocaleString()}</span>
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
                  💋 โหมดอ้อน &amp; สกินชิพ ({ownedPoses.length - 1}/{POSES.length - 1})
                </button>
              </div>

              <div className="nm-shop-body">
                {shopTab === 'upgrades' ? (
                  <div className="nm-shop-list">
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
                        {tapLevel >= TAP_POWER_MAX ? 'MAX ✨' : `⭐ ${tapCost.toLocaleString()}`}
                      </button>
                    </div>

                    <div className="nm-shop-item">
                      <div className="nm-shop-ico">💥</div>
                      <div className="nm-shop-info">
                        <div className="nm-shop-name">
                          คริติคอลใจละลาย <span className="nm-shop-lv">Lv.{critLevel}/{CRIT_MAX}</span>
                        </div>
                        <div className="nm-shop-desc">
                          โอกาสติด x3! (ตอนนี้ {Math.round(getCritChance(critLevel) * 100)}%)
                        </div>
                      </div>
                      <button
                        type="button"
                        className="nm-buy-btn"
                        disabled={critLevel >= CRIT_MAX || coins < critCost}
                        onClick={buyCrit}
                      >
                        {critLevel >= CRIT_MAX ? 'MAX ✨' : `⭐ ${critCost.toLocaleString()}`}
                      </button>
                    </div>

                    <div className="nm-shop-item">
                      <div className="nm-shop-ico">👻</div>
                      <div className="nm-shop-info">
                        <div className="nm-shop-name">
                          มือตบออโต้ <span className="nm-shop-lv">Lv.{autoPatLevel}/{AUTOPAT_MAX}</span>
                        </div>
                        <div className="nm-shop-desc">
                          แตะ Non ให้อัตโนมัติเรื่อยๆ (+{autoPatLevel * 2} ต่อรอบ)
                        </div>
                      </div>
                      <button
                        type="button"
                        className="nm-buy-btn"
                        disabled={autoPatLevel >= AUTOPAT_MAX || coins < autoCost}
                        onClick={buyAutoPat}
                      >
                        {autoPatLevel >= AUTOPAT_MAX ? 'MAX ✨' : `⭐ ${autoCost.toLocaleString()}`}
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
                            {equipped ? 'กำลังใช้ 💖' : owned ? 'ใช้โหมดนี้' : `⭐ ${pose.cost}`}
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
