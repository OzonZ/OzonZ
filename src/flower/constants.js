export const TAU = Math.PI * 2;
export const GOLDEN = Math.PI * (3.0 - Math.sqrt(5.0));

export const SEED = 4;
export const LOOP_SECONDS = 11.0;
export const START_ANGLE = 30.0;
export const BACKGROUND = [5, 5, 5];

export const INTRO_SECONDS = 4.0;
export const INTRO_FLIGHT = 0.22;
export const INTRO_TURNS = 1.3;
export const INTRO_GLOW = 0.14;
export const BLOOM_START = 0.52;
export const BLOOM_END = 1.0;

export const LILY_RINGS = [
  [3, 27.0, 30.0],
  [6, 70.0, 0.0],
];
export const LILY_LENGTH = 1.22;
export const PETAL_WIDTH = 0.33;
export const SEPAL_WIDTH = 0.22;
export const DEW_PER_PETAL = 4;
export const ROSE_SIZE = 0.43;
export const ROSE_CREAM_RATIO = 0.40;
export const LEAF_COUNT = 26;
export const BREATH = 0.05;

export const BUTTERFLY_SPAN = 1.35;
export const BUTTERFLY_FLAPS = 30;

export const CLOSEUP_LILY = 1;
export const CLOSEUP_ZOOM = 2.3;
export const CLOSEUP_TIMES = [0.16, 0.42, 0.62, 0.88];
export const CLOSEUP_SLOWDOWN = 0.62;

export const CAMERA_TILT = 30.0;
export const CAMERA_DISTANCE = 17.0;
export const VIEW_WIDTH = 6.7;
export const CENTER_HEIGHT = 1.05;

export const CELL_FILL = 0.56;
export const BRIGHTNESS = 1.22;
export const OUTLINE = 0.55;

export const DOME_CENTER = [0.0, -0.45, 0.0];

// Normalized 0..1 RGB palette directly from lily_bouquet.py
const c = (r, g, b) => [r / 255, g / 255, b / 255];

export const COLORS = {
  LILY_WHITE: c(255, 242, 248),
  LILY_PINK: c(250, 98, 168),
  LILY_DEEP: c(214, 14, 100),
  LILY_SPOT: c(122, 0, 44),
  LILY_THROAT: c(190, 216, 84),
  PETAL_SHADOW: c(236, 128, 184),
  FILAMENT: c(224, 226, 172),
  ANTHER: c(164, 60, 16),
  STIGMA: c(150, 70, 110),
  ROSE_PINK: c(244, 150, 150),
  ROSE_PINK_DARK: c(128, 34, 52),
  ROSE_CREAM: c(250, 230, 188),
  ROSE_CREAM_DARK: c(146, 98, 56),
  LEAF_LIGHT: c(104, 158, 74),
  LEAF_DARK: c(16, 46, 26),
  PAPER_LIGHT: c(246, 164, 184),
  PAPER_DARK: c(150, 62, 92),
  PAPER_TRIM: c(255, 226, 232),
  RIBBON_LIGHT: c(255, 236, 226),
  RIBBON_DARK: c(176, 120, 124),
  MORPHO_LIGHT: c(120, 222, 255),
  MORPHO_BLUE: c(26, 120, 246),
  MORPHO_EDGE: c(22, 34, 84),
  MORPHO_SPOT: c(230, 240, 255),
  MORPHO_BODY: c(92, 70, 62),
  DUST: c(150, 226, 255),
  DEW_GLOSS: c(255, 250, 255),
  INTRO_FLASH: c(255, 244, 248),
  // Gift box palette harmonizing with bouquet pink & satin cream ribbon
  BOX_LIGHT: c(252, 122, 176),
  BOX_DARK: c(166, 36, 92),
  BOX_LID_LIGHT: c(255, 156, 198),
  BOX_LID_DARK: c(188, 52, 108),
  // Tucked letter envelope & crimson wax seal
  LETTER_LIGHT: c(255, 245, 238),
  LETTER_DARK: c(206, 174, 166),
  LETTER_EDGE: c(242, 198, 206),
  SEAL_LIGHT: c(238, 56, 122),
  SEAL_DARK: c(138, 12, 54),
};

export const MAT = {
  EMPTY: 0,
  LILY: 1,
  STAMEN: 2,
  ROSE: 3,
  LEAF: 4,
  PAPER: 5,
  RIBBON: 6,
  WING: 7,
  DEW: 8,
  BOX: 9,
  BOX_RIBBON: 10,
  LETTER: 11,
  SEAL: 12,
};

export const TOKENS = [
  [' ', ' ', ' '],
  ['~;', 'lily()', 'bloom{}lily()'],
  ['i;', 'ij', '01'],
  ['(;)', 'rose()', 'rose(){}'],
  [';,', 'leaf;', 'leaf()'],
  [':;', 'wrap=', 'paper[]='],
  ['=-', 'bow()', 'ribbon[]'],
  ['\\/', 'fly()', 'morpho{}'],
  ['o', 'o', '@'],
  [':;', 'gift()', 'present{}'],
  ['=-', 'bow()', 'forgive[]'],
  [':;', 'note()', 'letter{}'],
  ['o', 'love', 'dear{}'],
];

export const LILY_CURVE_STEPS = 64;
