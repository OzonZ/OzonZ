import { useMemo, useRef, useState } from 'react';
import {
  motion,
  useMotionTemplate,
  useMotionValueEvent,
  useScroll,
  useTransform,
} from 'framer-motion';
import NonStickman from './NonStickman';
import bunnyImg from './assets/sorry-bunny.png';
import './sorry.css';

const HEADLINE = 'sorry if i did something wrong with you';

// Deterministic pseudo-random so letters scatter the same way each render
function seeded(i, salt) {
  const x = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

function Letter({ char, index, progress }) {
  const dx = (seeded(index, 1) - 0.5) * 900;
  const dy = (seeded(index, 2) - 0.5) * 700 - 120;
  const rot = (seeded(index, 3) - 0.5) * 220;

  const x = useTransform(progress, [0.02, 0.42], [0, dx]);
  const y = useTransform(progress, [0.02, 0.42], [0, dy]);
  const rotate = useTransform(progress, [0.02, 0.42], [0, rot]);
  const scale = useTransform(progress, [0.02, 0.42], [1, 0.4 + seeded(index, 4)]);

  return (
    <motion.span className="sr-letter-outer" style={{ x, y, rotate, scale }}>
      <motion.span
        className="sr-letter"
        initial={{ opacity: 0, y: 46, rotate: -12, scale: 0.6 }}
        animate={{ opacity: 1, y: 0, rotate: 0, scale: 1 }}
        transition={{ delay: 0.35 + index * 0.035, type: 'spring', stiffness: 260, damping: 14 }}
      >
        <span className="sr-letter-wave" style={{ animationDelay: `${index * 0.08}s` }}>
          {char}
        </span>
      </motion.span>
    </motion.span>
  );
}

function RisingHeart({ i, progress }) {
  const left = 4 + seeded(i, 5) * 92;
  const size = 18 + seeded(i, 6) * 34;
  const start = 0.12 + seeded(i, 7) * 0.18;
  const y = useTransform(progress, [start, start + 0.5], ['115vh', '-25vh']);
  const rotate = useTransform(progress, [start, start + 0.5], [0, (seeded(i, 8) - 0.5) * 120]);
  const opacity = useTransform(progress, [start, start + 0.08, start + 0.42, start + 0.5], [0, 1, 1, 0]);
  return (
    <motion.span
      className="sr-rising-heart"
      style={{ left: `${left}%`, fontSize: size, y, rotate, opacity }}
      aria-hidden="true"
    >
      {['💗', '💖', '💘', '💕', '🌸', '✨'][i % 6]}
    </motion.span>
  );
}

export default function SorryApp() {
  const wrapRef = useRef(null);
  const [revealed, setRevealed] = useState(false);

  const { scrollYProgress } = useScroll({
    target: wrapRef,
    offset: ['start start', 'end end'],
  });

  useMotionValueEvent(scrollYProgress, 'change', (v) => {
    setRevealed(v > 0.82);
  });

  // Hero exit
  const heroOpacity = useTransform(scrollYProgress, [0.08, 0.42], [1, 0]);
  const heroBlurPx = useTransform(scrollYProgress, [0.1, 0.42], [0, 12]);
  const heroFilter = useMotionTemplate`blur(${heroBlurPx}px)`;
  const bunnyScale = useTransform(scrollYProgress, [0, 0.4], [1, 2.4]);
  const bunnyRotate = useTransform(scrollYProgress, [0, 0.4], [0, 25]);
  const bunnyOpacity = useTransform(scrollYProgress, [0.18, 0.38], [1, 0]);
  const hintOpacity = useTransform(scrollYProgress, [0, 0.06], [1, 0]);

  // Iris heart-portal reveal of the stickman stage
  const irisR = useTransform(scrollYProgress, [0.32, 0.86], [0, 150]);
  const clipPath = useMotionTemplate`circle(${irisR}% at 50% 55%)`;
  const stageScale = useTransform(scrollYProgress, [0.32, 0.9], [1.35, 1]);
  const ringSize = useTransform(scrollYProgress, [0.32, 0.86], ['0vmax', '300vmax']);
  const ringOpacity = useTransform(scrollYProgress, [0.32, 0.4, 0.78, 0.88], [0, 1, 1, 0]);

  // Progress bar at top
  const barScale = useTransform(scrollYProgress, [0, 1], [0, 1]);

  const words = useMemo(() => {
    let counter = 0;
    return HEADLINE.split(' ').map((word) => {
      const letters = word.split('').map((char) => ({ char, index: counter++ }));
      return letters;
    });
  }, []);

  return (
    <div ref={wrapRef} className="sr-wrap">
      <motion.div className="sr-progress" style={{ scaleX: barScale }} aria-hidden="true" />

      <div className="sr-sticky">
        {/* ── Scene 1: Sorry Hero ─────────────────────────────── */}
        <motion.section
          className="sr-hero"
          style={{ opacity: heroOpacity, filter: heroFilter }}
          aria-hidden={revealed}
        >
          <div className="sr-bg-hearts" aria-hidden="true">
            {Array.from({ length: 14 }).map((_, i) => (
              <span
                key={i}
                className="sr-bg-heart"
                style={{
                  left: `${seeded(i, 9) * 100}%`,
                  animationDelay: `${seeded(i, 10) * 8}s`,
                  animationDuration: `${9 + seeded(i, 11) * 8}s`,
                  fontSize: `${14 + seeded(i, 12) * 22}px`,
                }}
              >
                {['💗', '💖', '🌸', '💕'][i % 4]}
              </span>
            ))}
          </div>

          <motion.div
            className="sr-bunny-wrap"
            style={{ scale: bunnyScale, rotate: bunnyRotate, opacity: bunnyOpacity }}
          >
            <motion.img
              src={bunnyImg}
              alt="A cute bunny holding a pink heart, saying sorry"
              className="sr-bunny"
              initial={{ opacity: 0, scale: 0.4, y: 40 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ type: 'spring', stiffness: 180, damping: 13 }}
              draggable={false}
            />
          </motion.div>

          <h1 className="sr-headline" aria-label={HEADLINE}>
            {words.map((letters, wi) => (
              <span key={wi} className="sr-word" aria-hidden="true">
                {letters.map(({ char, index }) => (
                  <Letter key={index} char={char} index={index} progress={scrollYProgress} />
                ))}
              </span>
            ))}
          </h1>

          <motion.p
            className="sr-sub"
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 1.9, duration: 0.6 }}
          >
            ขอโทษนะ ถ้าเคยทำอะไรให้ไม่สบายใจ 🥺
          </motion.p>

          <motion.div className="sr-scroll-hint" style={{ opacity: hintOpacity }}>
            <span>เลื่อนลงมาสิ</span>
            <span className="sr-scroll-arrow">⌄</span>
          </motion.div>
        </motion.section>

        {/* ── Transition: rising hearts ───────────────────────── */}
        <div className="sr-rising" aria-hidden="true">
          {Array.from({ length: 22 }).map((_, i) => (
            <RisingHeart key={i} i={i} progress={scrollYProgress} />
          ))}
        </div>

        {/* Glowing iris ring */}
        <motion.div
          className="sr-iris-ring"
          style={{ width: ringSize, height: ringSize, opacity: ringOpacity }}
          aria-hidden="true"
        />

        {/* ── Scene 2: Non Stickman Stage ─────────────────────── */}
        <motion.section
          className={`sr-stage-layer ${revealed ? 'is-revealed' : ''}`}
          style={{ clipPath, WebkitClipPath: clipPath, scale: stageScale }}
          aria-hidden={!revealed}
        >
          <div className="sr-stage-sparkles" aria-hidden="true">
            {Array.from({ length: 18 }).map((_, i) => (
              <span
                key={i}
                className="sr-sparkle"
                style={{
                  left: `${seeded(i, 13) * 100}%`,
                  top: `${seeded(i, 14) * 100}%`,
                  animationDelay: `${seeded(i, 15) * 3}s`,
                }}
              >
                ✦
              </span>
            ))}
          </div>
          <NonStickman interactive={revealed} />
        </motion.section>
      </div>
    </div>
  );
}
