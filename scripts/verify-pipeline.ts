/**
 * End-to-end check for the scan pipeline.
 *
 * Synthesises printed sheets with real typeset characters standing in for
 * handwriting, optionally throws a perspective distortion at them, then runs
 * the full pipeline and inspects the resulting font.
 *
 *   npx tsx scripts/verify-pipeline.ts
 */

import { mkdir, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import opentype from 'opentype.js';
import sharp from 'sharp';

import type { Raster } from '../src/lib/geometry';
import { flattenPage, processScans } from '../src/lib/pipeline';
import { dim, distort, renderAllPages, renderPagePng } from './synthetic';

const OUT_DIR = join(tmpdir(), 'handfont-verify');
const FAMILY = 'Verify Hand';

async function dumpCanonical(label: string, png: Buffer): Promise<void> {
  const { canonical, rotation } = await flattenPage(png);
  await sharp(Buffer.from(canonical.data), {
    raw: { width: canonical.width, height: canonical.height, channels: 1 },
  })
    .png()
    .toFile(join(OUT_DIR, `${label}-canonical.png`));
  console.log(`  flattened ${label} (rotation ${rotation})`);
}

/** Render a glyph the way a text engine would, so winding bugs become visible. */
async function renderPathPng(
  pathData: string,
  width: number,
  height: number,
): Promise<Raster> {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">` +
    `<rect width="${width}" height="${height}" fill="white"/>` +
    `<path d="${pathData}" fill="black" fill-rule="nonzero"/></svg>`;

  const { data, info } = await sharp(Buffer.from(svg))
    .grayscale()
    .raw()
    .toBuffer({ resolveWithObject: true });

  return {
    data: new Uint8Array(data.buffer, data.byteOffset, data.length),
    width: info.width,
    height: info.height,
  };
}

function inkBounds(raster: Raster): { x1: number; y1: number; x2: number; y2: number } | null {
  let x1 = Infinity;
  let y1 = Infinity;
  let x2 = -Infinity;
  let y2 = -Infinity;

  for (let y = 0; y < raster.height; y += 1) {
    for (let x = 0; x < raster.width; x += 1) {
      if (raster.data[y * raster.width + x] >= 128) continue;
      if (x < x1) x1 = x;
      if (y < y1) y1 = y;
      if (x > x2) x2 = x;
      if (y > y2) y2 = y;
    }
  }

  return Number.isFinite(x1) ? { x1, y1, x2, y2 } : null;
}

const SPECIMEN_TEXT = 'Handgloves 123';

/**
 * Install the font where fontconfig can see it and nothing else, then let
 * pango shape a line of text with it.
 */
async function renderWithRealEngine(label: string, ttf: Uint8Array): Promise<void> {
  const slug = label.replace(/\s+/g, '-');
  const fontDir = join(OUT_DIR, `${slug}-fonts`);
  const cacheDir = join(OUT_DIR, 'fc-cache');
  await mkdir(fontDir, { recursive: true });
  await mkdir(cacheDir, { recursive: true });
  await writeFile(join(fontDir, 'verify.ttf'), ttf);

  const confPath = join(OUT_DIR, `${slug}-fonts.conf`);
  await writeFile(
    confPath,
    `<?xml version="1.0"?>\n<fontconfig>\n  <dir>${fontDir}</dir>\n  <cachedir>${cacheDir}</cachedir>\n</fontconfig>\n`,
  );

  const outPath = join(OUT_DIR, `${slug}-rendered.png`);
  const run = spawnSync(
    'npx',
    ['tsx', 'scripts/render-specimen.ts', FAMILY, outPath, SPECIMEN_TEXT],
    { env: { ...process.env, FONTCONFIG_FILE: confPath }, encoding: 'utf8' },
  );

  if (run.status !== 0) {
    check(`${label}: renders in a real engine`, false, (run.stderr || '').slice(0, 120));
    return;
  }

  const measured = JSON.parse(run.stdout.trim().split('\n').pop() as string) as {
    ink: number;
    x1: number | null;
    x2: number | null;
    y1: number | null;
    y2: number | null;
  };

  if (measured.x1 === null || measured.x2 === null) {
    check(`${label}: renders in a real engine`, false, 'no ink');
    return;
  }

  const width = measured.x2 - measured.x1;
  const height = (measured.y2 as number) - (measured.y1 as number);

  check(`${label}: renders in a real engine`, measured.ink > 2000, `${measured.ink} px of ink`);
  // Advances for this string total ~6590 units, i.e. about 474px at 72pt.
  check(`${label}: advance widths shape correctly`, inRange(width, 380, 580), `${width}px wide`);
  check(`${label}: vertical metrics are sane`, inRange(height, 45, 95), `${height}px tall`);
}

interface Check {
  label: string;
  passed: boolean;
  detail: string;
}

const checks: Check[] = [];

function check(label: string, passed: boolean, detail = ''): void {
  checks.push({ label, passed, detail });
}

function inRange(value: number, low: number, high: number): boolean {
  return value >= low && value <= high;
}

async function runCase(label: string, pngs: Buffer[]): Promise<void> {
  console.log(`\n${label}`);
  const started = Date.now();

  const result = await processScans(FAMILY, pngs.map((buffer, page) => ({ page, buffer })));

  console.log(`  ${result.glyphCount} glyphs in ${Date.now() - started}ms`);
  for (const warning of result.warnings) console.log(`  warning: ${warning}`);

  await writeFile(join(OUT_DIR, `${label.replace(/\s+/g, '-')}.ttf`), result.ttf);

  check(`${label}: recovered most glyphs`, result.glyphCount >= 68, `${result.glyphCount}/72`);

  const font = opentype.parse(
    result.ttf.buffer.slice(
      result.ttf.byteOffset,
      result.ttf.byteOffset + result.ttf.byteLength,
    ) as ArrayBuffer,
  );

  const capital = font.charToGlyph('A').getBoundingBox();
  check(
    `${label}: "A" sits on the baseline`,
    inRange(capital.y1, -25, 25),
    `y1=${capital.y1.toFixed(0)}`,
  );
  check(
    `${label}: "A" has a sensible cap height`,
    inRange(capital.y2, 600, 820),
    `y2=${capital.y2.toFixed(0)}`,
  );

  const descender = font.charToGlyph('g').getBoundingBox();
  check(
    `${label}: "g" drops below the baseline`,
    descender.y1 < -40,
    `y1=${descender.y1.toFixed(0)}`,
  );

  const xHeight = font.charToGlyph('x').getBoundingBox();
  check(
    `${label}: "x" has a plausible x-height`,
    inRange(xHeight.y2, 380, 620),
    `y2=${xHeight.y2.toFixed(0)}`,
  );

  const space = font.charToGlyph(' ');
  check(`${label}: space has width`, space.advanceWidth > 100, `${space.advanceWidth}`);

  const period = font.charToGlyph('.').getBoundingBox();
  check(
    `${label}: "." stays near the baseline`,
    inRange(period.y2, 20, 260),
    `y2=${period.y2.toFixed(0)}`,
  );

  // A correctly wound "o" keeps its counter open under the non-zero fill rule.
  const ring = font.charToGlyph('o').getPath(40, 220, 256);
  const rendered = await renderPathPng(ring.toPathData(2), 320, 300);
  const bounds = inkBounds(rendered);
  if (!bounds) {
    check(`${label}: "o" renders`, false, 'no ink');
  } else {
    const centreX = Math.round((bounds.x1 + bounds.x2) / 2);
    const centreY = Math.round((bounds.y1 + bounds.y2) / 2);
    const centre = rendered.data[centreY * rendered.width + centreX];
    check(`${label}: "o" counter stays hollow`, centre > 200, `centre=${centre}`);
  }

  // opentype.js mangles its own serialisation when a coordinate sits a hair off
  // an integer (roundDecimal builds the string "1e-16e+2"), so the font is
  // proved out with a real shaping engine instead.
  await renderWithRealEngine(label, result.ttf);
}

/**
 * Empty boxes still carry printed guide lines and a border. None of that may
 * be mistaken for ink, so a partly filled sheet must yield exactly the glyphs
 * that were actually drawn.
 */
async function runBlankBoxCase(): Promise<void> {
  console.log('\nblank boxes');
  const png = await renderPagePng(0, (index) => index < 6);

  const result = await processScans('Sparse Hand', [{ page: 0, buffer: png }]);
  console.log(`  ${result.glyphCount} glyphs from 6 filled boxes`);
  check(
    'printed guides are never traced',
    result.glyphCount === 6,
    `${result.glyphCount} glyphs, expected 6`,
  );

  // An underexposed scan drags the guides toward the ink threshold.
  const dimmed = await processScans('Dim Hand', [{ page: 0, buffer: await dim(png, 0.75) }]);
  console.log(`  ${dimmed.glyphCount} glyphs from a dim scan`);
  check(
    'guides survive an underexposed scan',
    dimmed.glyphCount === 6,
    `${dimmed.glyphCount} glyphs, expected 6`,
  );
}

async function main(): Promise<void> {
  await mkdir(OUT_DIR, { recursive: true });
  console.log(`artifacts: ${OUT_DIR}`);

  const flat = await renderAllPages();
  await dumpCanonical('flat', flat[0]);
  await runCase('flat scan', flat);

  const skewed: Buffer[] = [];
  for (const page of flat) skewed.push(await distort(page));
  await writeFile(join(OUT_DIR, 'skewed-input.png'), skewed[0]);
  await dumpCanonical('skewed', skewed[0]);
  await runCase('skewed photo', skewed);

  await runBlankBoxCase();

  console.log('');
  let failures = 0;
  for (const result of checks) {
    if (!result.passed) failures += 1;
    console.log(`${result.passed ? 'pass' : 'FAIL'}  ${result.label}  ${result.detail}`);
  }

  console.log(`\n${checks.length - failures}/${checks.length} checks passed`);
  if (failures > 0) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
