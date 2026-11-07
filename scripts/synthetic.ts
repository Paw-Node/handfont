/**
 * Synthesises filled-in template sheets for testing: the same geometry the
 * real template uses, with typeset characters standing in for handwriting.
 */

import sharp from 'sharp';

import { solveHomography, warp, type Point, type Raster } from '../src/lib/geometry';
import {
  BORDER_PAD,
  FIDUCIAL_CENTERS,
  GUIDE_BASELINE,
  GUIDE_CAP,
  GUIDE_DESCENDER,
  GUIDE_XHEIGHT,
  PAGE_COUNT,
  PAGE_HEIGHT,
  PAGE_WIDTH,
  boxRectPdf,
  charsetForPage,
  fiducialSize,
} from '../src/lib/layout';

const DPI = 200;
const K = DPI / 72;
const WIDTH = Math.round(PAGE_WIDTH * K);
const HEIGHT = Math.round(PAGE_HEIGHT * K);

function escapeText(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function renderPageSvg(
  page: number,
  filled: (index: number) => boolean = () => true,
): string {
  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}">`,
    `<rect width="${WIDTH}" height="${HEIGHT}" fill="white"/>`,
  ];

  FIDUCIAL_CENTERS.forEach((centre, corner) => {
    const size = fiducialSize(corner);
    parts.push(
      `<rect x="${(centre.x - size / 2) * K}" y="${(PAGE_HEIGHT - centre.y - size / 2) * K}" ` +
        `width="${size * K}" height="${size * K}" fill="black"/>`,
    );
  });

  charsetForPage(page).forEach((slot, index) => {
    const box = boxRectPdf(index);
    const left = box.x * K;
    const right = (box.x + box.width) * K;

    // The printed chrome the tracer has to ignore.
    parts.push(
      `<rect x="${(box.x - BORDER_PAD) * K}" ` +
        `y="${(PAGE_HEIGHT - (box.y + box.height + BORDER_PAD)) * K}" ` +
        `width="${(box.width + BORDER_PAD * 2) * K}" ` +
        `height="${(box.height + BORDER_PAD * 2) * K}" ` +
        `fill="none" stroke="rgb(191,217,240)" stroke-width="${0.6 * K}"/>`,
    );

    const guide = (offset: number, stroke: string, width: number, dash: boolean) => {
      const y = (PAGE_HEIGHT - (box.y + offset)) * K;
      parts.push(
        `<line x1="${left}" y1="${y}" x2="${right}" y2="${y}" stroke="${stroke}" ` +
          `stroke-width="${width * K}"${dash ? ` stroke-dasharray="${2 * K} ${2 * K}"` : ''}/>`,
      );
    };

    guide(GUIDE_CAP, 'rgb(184,217,245)', 0.4, true);
    guide(GUIDE_XHEIGHT, 'rgb(184,217,245)', 0.4, true);
    guide(GUIDE_DESCENDER, 'rgb(184,217,245)', 0.4, true);
    guide(GUIDE_BASELINE, 'rgb(115,173,232)', 0.8, false);

    const centreX = (box.x + box.width / 2) * K;
    const baselineY = (PAGE_HEIGHT - (box.y + GUIDE_BASELINE)) * K;
    if (filled(index)) {
      parts.push(
        `<text x="${centreX}" y="${baselineY}" font-family="Helvetica, Arial, sans-serif" ` +
          `font-size="${70 * K}" text-anchor="middle" fill="black">${escapeText(slot.char)}</text>`,
      );
    }
  });

  parts.push('</svg>');
  return parts.join('');
}

export async function renderPagePng(
  page: number,
  filled?: (index: number) => boolean,
): Promise<Buffer> {
  return sharp(Buffer.from(renderPageSvg(page, filled))).png().toBuffer();
}

export async function renderAllPages(): Promise<Buffer[]> {
  const pages: Buffer[] = [];
  for (let page = 0; page < PAGE_COUNT; page += 1) {
    pages.push(await renderPagePng(page));
  }
  return pages;
}

/** Simulate an underexposed scan, where everything drifts darker. */
export async function dim(png: Buffer, factor: number): Promise<Buffer> {
  return sharp(png).linear(factor, 0).png().toBuffer();
}

/** Re-project a flat sheet so it looks photographed from an angle. */
export async function distort(png: Buffer): Promise<Buffer> {
  const { data, info } = await sharp(png).grayscale().raw().toBuffer({ resolveWithObject: true });
  const source: Raster = {
    data: new Uint8Array(data.buffer, data.byteOffset, data.length),
    width: info.width,
    height: info.height,
  };

  const corners: Point[] = [
    { x: 0, y: 0 },
    { x: source.width, y: 0 },
    { x: source.width, y: source.height },
    { x: 0, y: source.height },
  ];

  // Where the sheet's corners should land in the photographed view.
  const quad: Point[] = [
    { x: source.width * 0.09, y: source.height * 0.05 },
    { x: source.width * 0.96, y: source.height * 0.12 },
    { x: source.width * 0.9, y: source.height * 0.97 },
    { x: source.width * 0.04, y: source.height * 0.89 },
  ];

  const homography = solveHomography(quad, corners);
  if (!homography) throw new Error('Could not build the test distortion');

  const warped = warp(source, homography, source.width, source.height);
  return sharp(Buffer.from(warped.data), {
    raw: { width: warped.width, height: warped.height, channels: 1 },
  })
    .png()
    .toBuffer();
}
