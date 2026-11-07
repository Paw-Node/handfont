import sharp from 'sharp';

import { otsuThreshold } from './detect';
import type { Raster } from './geometry';
import { BASELINE_PX, UNITS_PER_EM, UNITS_PER_PX } from './layout';
import {
  contourBounds,
  normalizeWinding,
  parsePath,
  serializeContours,
  transformContours,
} from './path';
import { tracePng } from './trace';

/** Breathing room either side of the ink, in font units. */
const SIDE_BEARING = 35;

/**
 * Ink has to be clearly darker than the paper. The printed baseline guide is
 * the darkest thing on the sheet that must NOT be traced; it lands around 165
 * on white paper, so the cutoff stays well below it.
 */
const INK_RATIO = 0.5;
const MIN_INK_PIXELS = 40;
const MAX_INK_FRACTION = 0.7;

export interface TracedGlyph {
  /** Path data in font units, baseline at y=0. */
  path: string;
  advanceWidth: number;
}

/** Robust estimate of the paper's white level, ignoring specular highlights. */
function percentile(data: Uint8Array, fraction: number): number {
  const histogram = new Uint32Array(256);
  for (let i = 0; i < data.length; i += 1) histogram[data[i]] += 1;

  const target = data.length * fraction;
  let seen = 0;
  for (let level = 0; level < 256; level += 1) {
    seen += histogram[level];
    if (seen >= target) return level;
  }
  return 255;
}

function countBelow(data: Uint8Array, threshold: number): number {
  let count = 0;
  for (let i = 0; i < data.length; i += 1) {
    if (data[i] < threshold) count += 1;
  }
  return count;
}

/**
 * Turn one drawing box into a glyph outline, or null when the box was left
 * blank. Coordinates come out in font units with the baseline at y=0 and the
 * left side bearing already applied.
 */
export async function traceGlyph(crop: Raster): Promise<TracedGlyph | null> {
  const paper = percentile(crop.data, 0.9);
  const threshold = Math.max(
    12,
    Math.round(Math.min(otsuThreshold(crop.data), paper * INK_RATIO)),
  );

  const inkPixels = countBelow(crop.data, threshold);
  if (inkPixels < MIN_INK_PIXELS) return null;
  if (inkPixels > crop.data.length * MAX_INK_FRACTION) return null;

  const png = await sharp(Buffer.from(crop.data), {
    raw: { width: crop.width, height: crop.height, channels: 1 },
  })
    .png()
    .toBuffer();

  const pathData = await tracePng(png, threshold);
  if (!pathData) return null;

  // Crop pixels are y-down from the box top; fonts are y-up from the baseline.
  const contours = normalizeWinding(
    transformContours(parsePath(pathData), (point) => ({
      x: point.x * UNITS_PER_PX,
      y: (BASELINE_PX - point.y) * UNITS_PER_PX,
    })),
  );

  const bounds = contourBounds(contours);
  if (!bounds) return null;

  const shift = SIDE_BEARING - bounds.xMin;
  const shifted = transformContours(contours, (point) => ({
    x: point.x + shift,
    y: point.y,
  }));

  const inkWidth = bounds.xMax - bounds.xMin;
  const advanceWidth = Math.min(
    UNITS_PER_EM + SIDE_BEARING * 2,
    Math.round(inkWidth + SIDE_BEARING * 2),
  );

  return {
    path: serializeContours(shifted),
    advanceWidth,
  };
}
