/**
 * Renders text with a real shaping engine (pango via librsvg) rather than
 * opentype.js, which is the only way to prove the generated TTF actually
 * loads and lays out in production text stacks.
 *
 * Run through scripts/verify-pipeline.ts, which sets FONTCONFIG_FILE so that
 * fontconfig sees only the font under test.
 */

import sharp from 'sharp';

const [, , family, outPath, text] = process.argv;

function escapeText(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

const WIDTH = 900;
const HEIGHT = 160;

async function main(): Promise<void> {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}">` +
    `<rect width="${WIDTH}" height="${HEIGHT}" fill="white"/>` +
    `<text x="20" y="110" font-family="${family}" font-size="72" fill="black">` +
    `${escapeText(text)}</text></svg>`;

  const { data, info } = await sharp(Buffer.from(svg))
    .grayscale()
    .raw()
    .toBuffer({ resolveWithObject: true });

  let x1 = Infinity;
  let y1 = Infinity;
  let x2 = -Infinity;
  let y2 = -Infinity;
  let ink = 0;

  for (let y = 0; y < info.height; y += 1) {
    for (let x = 0; x < info.width; x += 1) {
      if (data[y * info.width + x] >= 128) continue;
      ink += 1;
      if (x < x1) x1 = x;
      if (y < y1) y1 = y;
      if (x > x2) x2 = x;
      if (y > y2) y2 = y;
    }
  }

  await sharp(Buffer.from(svg)).png().toFile(outPath);

  console.log(
    JSON.stringify({
      ink,
      x1: Number.isFinite(x1) ? x1 : null,
      y1: Number.isFinite(y1) ? y1 : null,
      x2: Number.isFinite(x2) ? x2 : null,
      y2: Number.isFinite(y2) ? y2 : null,
    }),
  );
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
