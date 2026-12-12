// Shop upgrades & flirty/romantic interaction modes for Non the stickman

export const MAX_AFFECTION_LEVEL = 100;
export const TAP_POWER_MAX = 100;
export const CRIT_MAX = 10;
export const AUTOPAT_MAX = 10;

const AFFECTION_TIERS = [
  { from: 1, label: 'เฉยๆ', emoji: '😐' },
  { from: 10, label: 'เริ่มใจอ่อน', emoji: '🙂' },
  { from: 20, label: 'ชอบนะ', emoji: '😊' },
  { from: 30, label: 'ชอบมากๆ', emoji: '🥰' },
  { from: 40, label: 'หลงรักเลย', emoji: '😍' },
  { from: 50, label: 'ติดหนึบ', emoji: '💗' },
  { from: 60, label: 'หวานเจี๊ยบ', emoji: '💕' },
  { from: 70, label: 'รักหมดใจ', emoji: '💘' },
  { from: 80, label: 'คลั่งรักสุดๆ', emoji: '💖' },
  { from: 90, label: 'โลกทั้งใบให้เธอ', emoji: '💝' },
  { from: 100, label: 'คู่แท้ตลอดไป', emoji: '👑' },
];

export function getAffectionThreshold(level) {
  const lv = Math.max(1, Math.min(MAX_AFFECTION_LEVEL, level));
  if (lv <= 1) return 0;
  return Math.round(12 * (lv - 1) + 4.5 * Math.pow(lv - 1, 1.85));
}

export function getAffectionTier(level) {
  let tier = AFFECTION_TIERS[0];
  for (const t of AFFECTION_TIERS) {
    if (level >= t.from) tier = t;
  }
  return tier;
}

export function getAffectionLevelInfo(score) {
  let level = 1;
  for (let lv = 2; lv <= MAX_AFFECTION_LEVEL; lv += 1) {
    if (score >= getAffectionThreshold(lv)) {
      level = lv;
    } else {
      break;
    }
  }
  const min = getAffectionThreshold(level);
  const isMax = level >= MAX_AFFECTION_LEVEL;
  const nextMin = isMax ? null : getAffectionThreshold(level + 1);
  const progress = isMax ? 100 : Math.min(100, Math.max(0, ((score - min) / (nextMin - min)) * 100));
  const tier = getAffectionTier(level);
  return {
    level,
    maxLevel: MAX_AFFECTION_LEVEL,
    label: tier.label,
    emoji: tier.emoji,
    min,
    nextMin,
    progress,
    isMax,
  };
}

export function getTapPowerCost(level) {
  return Math.round(15 + (level - 1) * 18 + Math.pow(level - 1, 1.55) * 3.2);
}

export function getTapPowerBonus(level) {
  return (level - 1) * 2 + Math.floor((level - 1) / 10) * 3;
}

export function getCritCost(level) {
  return Math.round(30 + level * 45 + Math.pow(level, 1.7) * 18);
}

export function getCritChance(level) {
  if (level <= 0) return 0;
  return Math.min(0.75, 0.1 + level * 0.065);
}

export function getAutoPatCost(level) {
  return Math.round(40 + level * 55 + Math.pow(level, 1.75) * 22);
}

export const POSES = [
  {
    id: 'normal',
    name: 'ตบเบาๆ',
    emoji: '👋',
    cost: 0,
    bonusGain: 0,
    verb: null,
    desc: 'ตบ ทุบ ตีเบาๆ แบบคลาสสิก',
    lines: [],
  },
  {
    id: 'caress',
    name: 'ลูบไล้',
    emoji: '✨',
    cost: 20,
    bonusGain: 2,
    verb: 'ลูบ~',
    desc: 'ลูบหัว ลูบแก้ม ลูบตัวเบาๆ จน Non เคลิ้ม (+2 แต้ม)',
    lines: [
      'อื้ออ... ลูบอีกหน่อยสิ 😳💗',
      'มืออุ่นจังเลยย เคลิ้มแล้ว 🫠',
      'ลูบแบบนี้ใจละลายหมดแล้ว 💕',
      'อย่าหยุดนะ ชอบมากเลย 🥺✨',
    ],
  },
  {
    id: 'kiss',
    name: 'จูบ',
    emoji: '💋',
    cost: 35,
    bonusGain: 4,
    verb: 'จุ๊บ! 💋',
    desc: 'ฝากรอยจูบสีชมพูไว้บนตัว Non จนหน้าแดงแจ๋ (+4 แต้ม)',
    lines: [
      'จุ๊บ!! เขินจนตัวจะแตกแล้ว 😳💋',
      'อ๊ากก จูบอีกทีได้มั้ย 🥺💘',
      'หน้าแดงหมดแล้วนะ รู้มั้ย 🙈💕',
      'หายโกรธแล้วใช่มั้ย จุ๊บๆ 😘',
    ],
  },
  {
    id: 'hold',
    name: 'จับ',
    emoji: '🤗',
    cost: 50,
    bonusGain: 5,
    verb: 'กอดแน่น~',
    desc: 'จับแน่นๆ อ้าแขนรอให้กอด ไม่ยอมปล่อย (+5 แต้ม)',
    lines: [
      'จับไว้แน่นๆ นะ ไม่ให้หนีแล้ว 💘',
      'จับตรงไหนก็ยอมหมดเลย 😳💗',
      'ขอมือหน่อย จะไม่ปล่อยแล้วนะ 🤝',
      'อุ่นจังเลย ขออยู่ใกล้ๆ นะ 🥰',
    ],
  },
  {
    id: 'clingy',
    name: 'อ้อน',
    emoji: '🥺',
    cost: 70,
    bonusGain: 6,
    verb: 'อ้อน~ 💗',
    desc: 'Non เอียงคอตาแป๋ว อ้อนงอแงขอกอดสุดใจ (+6 แต้ม)',
    lines: [
      'อ้อนนน~ หายโกรธเถอะนะ 🥺💗',
      'อยู่ใกล้ๆ หน่อยสิ คิดถึงจะแย่แล้ว 🫠',
      'ตามใจทุกอย่างเลย ขอแค่อ้อนได้มั้ย 💕',
      'สนใจ Non หน่อยน้าาา 😘✨',
    ],
  },
  {
    id: 'bow',
    name: 'กราบง้อ',
    emoji: '🙇',
    cost: 100,
    bonusGain: 7,
    verb: 'กราบ!',
    desc: 'คุกเข่าก้มกราบง้อแบบเต็มระบบ (+7 แต้ม)',
    lines: [
      'ขอโทษคร้าบบบ ยกโทษให้เถอะ 🙇',
      'กราบงามๆ 3 ที 😭💗',
      'ยอมทุกอย่างแล้วค้าบ 🥺',
    ],
  },
];

export const POSE_BY_ID = Object.fromEntries(POSES.map((p) => [p.id, p]));
