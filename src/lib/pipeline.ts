import sharp from 'sharp';

import { findFiducials } from './detect';
import { buildTtf, type GlyphSpec } from './font';
import { cropRaster, solveHomography, warp, type Point, type Raster } from './geometry';
import { traceGlyph } from './glyph';
import {
  CANON_HEIGHT,
  CANON_WIDTH,
  CANONICAL_CORNERS,
  boxRectCanonical,
  charsetForPage,
} from './layout';

/** Caps memory on huge phone photos while staying above canonical resolution. */
const MAX_DIMENSION = 3000;
/** Fiducial detection does not need full resolution and is much faster small. */
const DETECT_DIMENSION = 1200;
const MIN_USEFUL_WIDTH = 1000;

export interface PageInput {
  /** Zero-based sheet number. */
  page: number;
  buffer: Buffer;
}

export interface PageReport {
  page: number;
  detected: boolean;
  glyphs: number;
  rotation: number;
}

export interface ProcessResult {
  ttf: Uint8Array;
  glyphCount: number;
  pages: PageReport[];
  warnings: string[];
}

export class ScanError extends Error {}

async function toGrayscaleRaster(buffer: Buffer, maxDimension: number): Promise<Raster> {
  let decoded;
  try {
    decoded = await sharp(buffer)
      .rotate()
      .resize({
        width: maxDimension,
        height: maxDimension,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .grayscale()
      .raw()
      .toBuffer({ resolveWithObject: true });
  } catch {
    throw new ScanError('That file could not be read as an image.');
  }

  const { data, info } = decoded;
  return {
    data: new Uint8Array(data.buffer, data.byteOffset, data.length),
    width: info.width,
    height: info.height,
  };
}

/** Flatten one photographed sheet into the canonical grid raster. */
export async function flattenPage(
  buffer: Buffer,
): Promise<{ canonical: Raster; rotation: number; sourceWidth: number }> {
  const full = await toGrayscaleRaster(buffer, MAX_DIMENSION);
  const detect = await toGrayscaleRaster(buffer, DETECT_DIMENSION);

  const found = findFiducials(detect);
  if (!found) {
    throw new ScanError(
      'Could not find the four black corner squares. Make sure the whole sheet is visible and evenly lit.',
    );
  }

  const scale = full.width / detect.width;
  const sourceCorners: Point[] = found.corners.map((corner) => ({
    x: corner.x * scale,
    y: corner.y * scale,
  }));

  const homography = solveHomography(CANONICAL_CORNERS, sourceCorners);
  if (!homography) {
    throw new ScanError('The corner squares did not form a usable rectangle.');
  }

  return {
    canonical: warp(full, homography, CANON_WIDTH, CANON_HEIGHT),
    rotation: found.rotation,
    sourceWidth: full.width,
  };
}

export async function processScans(
  familyName: string,
  pages: PageInput[],
): Promise<ProcessResult> {
  if (pages.length === 0) {
    throw new ScanError('Upload at least one scanned sheet.');
  }

  const collected = new Map<string, GlyphSpec>();
  const reports: PageReport[] = [];
  const warnings: string[] = [];

  for (const { page, buffer } of pages) {
    const slots = charsetForPage(page);
    if (slots.length === 0) continue;

    let flattened;
    try {
      flattened = await flattenPage(buffer);
    } catch (error) {
      if (!(error instanceof ScanError)) throw error;
      reports.push({ page, detected: false, glyphs: 0, rotation: 0 });
      warnings.push(`Sheet ${page + 1}: ${error.message}`);
      continue;
    }

    if (flattened.sourceWidth < MIN_USEFUL_WIDTH) {
      warnings.push(
        `Sheet ${page + 1}: the image is quite small, so the letters may come out rough.`,
      );
    }

    let traced = 0;
    for (let index = 0; index < slots.length; index += 1) {
      const rect = boxRectCanonical(index);
      const crop = cropRaster(
        flattened.canonical,
        rect.x,
        rect.y,
        rect.width,
        rect.height,
      );

      const glyph = await traceGlyph(crop);
      if (!glyph) continue;

      collected.set(slots[index].char, {
        char: slots[index].char,
        name: slots[index].name,
        path: glyph.path,
        advanceWidth: glyph.advanceWidth,
      });
      traced += 1;
    }

    reports.push({ page, detected: true, glyphs: traced, rotation: flattened.rotation });

    if (traced === 0) {
      warnings.push(
        `Sheet ${page + 1}: no drawn characters were found. Check that the ink is dark enough.`,
      );
    }
  }

  const glyphs = [...collected.values()];
  if (glyphs.length === 0) {
    throw new ScanError(
      'No characters could be read from the upload. Try a flatter, brighter scan drawn with a dark pen.',
    );
  }

  return {
    ttf: buildTtf(familyName, glyphs),
    glyphCount: glyphs.length,
    pages: reports,
    warnings,
  };
}
