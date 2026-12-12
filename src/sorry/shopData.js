// Shop upgrades & funny poses catalog for Non the stickman

export const TAP_POWER_MAX = 10;
export const CRIT_MAX = 5;
export const AUTOPAT_MAX = 5;

export function getTapPowerCost(level) {
  // level starts at 1
  return Math.round(15 * Math.pow(1.55, level - 1));
}

export function getTapPowerBonus(level) {
  // Extra love per click beyond base part gain
  return (level - 1) * 2;
}

export function getCritCost(level) {
  // level starts at 0
  return Math.round(30 * Math.pow(1.75, level));
}

export function getCritChance(level) {
  if (level <= 0) return 0;
  return Math.min(0.6, 0.12 + level * 0.09);
}

export function getAutoPatCost(level) {
  // level starts at 0
  return Math.round(40 * Math.pow(1.8, level));
}

export const POSES = [
  {
    id: 'normal',
    name: 'ยืนปกติ',
    emoji: '🧍',
    cost: 0,
    desc: 'Non ยืนง้อแบบเรียบร้อย',
    lines: [],
  },
  {
    id: 'handstand',
    name: 'หกสูง',
    emoji: '🙃',
    cost: 25,
    desc: 'กลับหัวเอาแขนยันพื้น ขาตีอากาศ!',
    lines: ['เลือดลงหัวแล้ว แต่ยอม 🥺', 'โลกกลับหัวเลยย 🙃', 'ตีขาหน่อย จั๊กจี้!'],
  },
  {
    id: 'disco',
    name: 'ดิสโก้เฟี้ยว',
    emoji: '🕺',
    cost: 45,
    desc: 'ชี้ฟ้าเต้นยับใต้ลูกบอลดิสโก้!',
    lines: ['โย่ววว ตีตามจังหวะหน่อย 🕺', 'ดิสโก้ง้อแฟน ✨', 'อู้ววว ฟีลกู๊ดดด 🪩'],
  },
  {
    id: 'zen',
    name: 'ลอยตัวเข้าฌาน',
    emoji: '🧘',
    cost: 75,
    desc: 'ขัดสมาธิลอยกลางอากาศแบบสงบนิ่ง',
    lines: ['โอม... ขอโทษนะ 🧘', 'ลอยแล้ววว ตีเบาๆ น้า ✨', 'จิตสงบแต่ใจละลาย 💗'],
  },
  {
    id: 'spin',
    name: 'ติ้วๆ พัดลม',
    emoji: '🌪️',
    cost: 110,
    desc: 'กางแขนหมุนติ้วเป็นเฮลิคอปเตอร์!',
    lines: ['วี้ววววว เวียนหัววว 🌪️', 'บินไปง้อแล้วค้าบบ 🚁', 'หมุนจนตาลายแต่ชอบ 💫'],
  },
  {
    id: 'crab',
    name: 'ปูไต่ข้าง',
    emoji: '🦀',
    cost: 150,
    desc: 'ย่อตัวยกก้ามเดินสไลด์ข้างแบบปู!',
    lines: ['กิ๊บๆ ปูไต่มาง้อแล้ว 🦀', 'หนีบใจเธอไว้เลย 💘', 'เดินข้างๆ ไปง้อนะ 🤭'],
  },
  {
    id: 'bow',
    name: 'กราบง้อสุดใจ',
    emoji: '🙇',
    cost: 200,
    desc: 'คุกเข่าก้มกราบแบบเต็มระบบ!',
    lines: ['ขอโทษคร้าบบบ ยกโทษให้เถอะ 🙇', 'กราบงามๆ 3 ที 😭💗', 'ยอมทุกอย่างแล้วค้าบ 🥺'],
  },
];

export const POSE_BY_ID = Object.fromEntries(POSES.map((p) => [p.id, p]));
