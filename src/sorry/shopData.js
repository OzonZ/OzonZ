// Shop upgrades & flirty/romantic interaction modes for Non the stickman

export const TAP_POWER_MAX = 10;
export const CRIT_MAX = 5;
export const AUTOPAT_MAX = 5;

export function getTapPowerCost(level) {
  return Math.round(15 * Math.pow(1.55, level - 1));
}

export function getTapPowerBonus(level) {
  return (level - 1) * 2;
}

export function getCritCost(level) {
  return Math.round(30 * Math.pow(1.75, level));
}

export function getCritChance(level) {
  if (level <= 0) return 0;
  return Math.min(0.6, 0.12 + level * 0.09);
}

export function getAutoPatCost(level) {
  return Math.round(40 * Math.pow(1.8, level));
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
