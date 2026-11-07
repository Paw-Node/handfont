/**
 * Shared geometry for the printable template and the scan processor.
 *
 * Everything here is expressed in PDF points (72 per inch). The template is
 * drawn from these constants and the scanner derives its crop rectangles from
 * the same numbers, so the two can never drift apart.
 */

export const PAGE_WIDTH = 612;
export const PAGE_HEIGHT = 792;

export const FIDUCIAL_SIZE = 18;
/** The top-left square is deliberately bigger so a rotated scan can be re-oriented. */
export const FIDUCIAL_SIZE_TL = 26;
export const FIDUCIAL_MARGIN = 36;

/** Centres of the four registration squares (PDF space, origin bottom-left). */
export const REG_LEFT = FIDUCIAL_MARGIN + FIDUCIAL_SIZE / 2;
export const REG_RIGHT = PAGE_WIDTH - FIDUCIAL_MARGIN - FIDUCIAL_SIZE / 2;
export const REG_BOTTOM = FIDUCIAL_MARGIN + FIDUCIAL_SIZE / 2;
export const REG_TOP = PAGE_HEIGHT - FIDUCIAL_MARGIN - FIDUCIAL_SIZE / 2;
export const REG_WIDTH = REG_RIGHT - REG_LEFT;
export const REG_HEIGHT = REG_TOP - REG_BOTTOM;

/** Clockwise from the top-left, matching the order the detector returns. */
export const FIDUCIAL_CENTERS = [
  { x: REG_LEFT, y: REG_TOP },
  { x: REG_RIGHT, y: REG_TOP },
  { x: REG_RIGHT, y: REG_BOTTOM },
  { x: REG_LEFT, y: REG_BOTTOM },
];

export function fiducialSize(corner: number): number {
  return corner === 0 ? FIDUCIAL_SIZE_TL : FIDUCIAL_SIZE;
}

export const COLS = 6;
export const ROWS = 6;
export const CELLS_PER_PAGE = COLS * ROWS;

export const GRID_LEFT = 54;
export const GRID_TOP = 726;
export const CELL_WIDTH = 84;
export const CELL_HEIGHT = 110;

/** The drawing box: the only part of a cell that gets traced. */
export const BOX_INSET_X = 6;
export const BOX_TOP_OFFSET = 15;
export const BOX_WIDTH = 72;
export const BOX_HEIGHT = 88;

/** The printed border sits outside the traced box so it never enters a crop. */
export const BORDER_PAD = 3;
export const LABEL_HEIGHT = 12;

/** Guide lines, measured upward from the bottom edge of the drawing box. */
export const GUIDE_DESCENDER = 4;
export const GUIDE_BASELINE = 22;
export const GUIDE_XHEIGHT = 58;
export const GUIDE_CAP = 76;

export const UNITS_PER_EM = 1000;
/** The em square spans the descender guide up to the cap guide. */
export const EM_SPAN_PT = GUIDE_CAP - GUIDE_DESCENDER;
export const UNITS_PER_PT = UNITS_PER_EM / EM_SPAN_PT;
export const FONT_ASCENDER = Math.round((GUIDE_CAP - GUIDE_BASELINE) * UNITS_PER_PT);
export const FONT_DESCENDER = -Math.round((GUIDE_BASELINE - GUIDE_DESCENDER) * UNITS_PER_PT);

/** Resolution of the perspective-corrected raster, in pixels per point. */
export const SCALE = 3;
export const CANON_WIDTH = REG_WIDTH * SCALE;
export const CANON_HEIGHT = REG_HEIGHT * SCALE;

/** Where the fiducial centres land once the scan has been flattened. */
export const CANONICAL_CORNERS = [
  { x: 0, y: 0 },
  { x: CANON_WIDTH, y: 0 },
  { x: CANON_WIDTH, y: CANON_HEIGHT },
  { x: 0, y: CANON_HEIGHT },
];

export const BOX_PX_WIDTH = BOX_WIDTH * SCALE;
export const BOX_PX_HEIGHT = BOX_HEIGHT * SCALE;
/** Baseline position within a crop, measured down from the crop's top edge. */
export const BASELINE_PX = BOX_PX_HEIGHT - GUIDE_BASELINE * SCALE;
export const UNITS_PER_PX = UNITS_PER_PT / SCALE;

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function cellOrigin(index: number): { x: number; yTop: number } {
  const col = index % COLS;
  const row = Math.floor(index / COLS);
  return {
    x: GRID_LEFT + col * CELL_WIDTH,
    yTop: GRID_TOP - row * CELL_HEIGHT,
  };
}

/** Drawing box in PDF space (origin bottom-left, y up). */
export function boxRectPdf(index: number): Rect {
  const { x, yTop } = cellOrigin(index);
  return {
    x: x + BOX_INSET_X,
    y: yTop - BOX_TOP_OFFSET - BOX_HEIGHT,
    width: BOX_WIDTH,
    height: BOX_HEIGHT,
  };
}

/** Drawing box in canonical raster space (origin top-left, y down). */
export function boxRectCanonical(index: number): Rect {
  const rect = boxRectPdf(index);
  return {
    x: Math.round((rect.x - REG_LEFT) * SCALE),
    y: Math.round((REG_TOP - (rect.y + rect.height)) * SCALE),
    width: BOX_PX_WIDTH,
    height: BOX_PX_HEIGHT,
  };
}

export interface CharSlot {
  /** The character this cell represents. */
  char: string;
  /** Adobe glyph name, used in the intermediate SVG font. */
  name: string;
}

function slots(chars: string, names?: string[]): CharSlot[] {
  return Array.from(chars).map((char, i) => ({
    char,
    name: names ? names[i] : char,
  }));
}

const DIGIT_NAMES = [
  'zero',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
];

const PUNCTUATION_NAMES = [
  'period',
  'comma',
  'question',
  'exclam',
  'quotesingle',
  'quotedbl',
  'hyphen',
  'colon',
  'parenleft',
  'parenright',
];

/**
 * 72 glyphs across two pages of 36. Order matters: it defines which cell on
 * which printed page maps to which character.
 */
export const CHARSET: CharSlot[] = [
  ...slots('ABCDEFGHIJKLMNOPQRSTUVWXYZ'),
  ...slots('abcdefghij'),
  ...slots('klmnopqrstuvwxyz'),
  ...slots('0123456789', DIGIT_NAMES),
  ...slots('.,?!\'"-:()', PUNCTUATION_NAMES),
];

export const PAGE_COUNT = Math.ceil(CHARSET.length / CELLS_PER_PAGE);

export function charsetForPage(page: number): CharSlot[] {
  const start = page * CELLS_PER_PAGE;
  return CHARSET.slice(start, start + CELLS_PER_PAGE);
}
