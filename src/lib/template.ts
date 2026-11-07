import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

import {
  BORDER_PAD,
  BOX_HEIGHT,
  BOX_WIDTH,
  FIDUCIAL_CENTERS,
  GUIDE_BASELINE,
  GUIDE_CAP,
  GUIDE_DESCENDER,
  GUIDE_XHEIGHT,
  PAGE_COUNT,
  PAGE_HEIGHT,
  PAGE_WIDTH,
  boxRectPdf,
  cellOrigin,
  charsetForPage,
  fiducialSize,
} from './layout';

const INK = rgb(0, 0, 0);
const BORDER = rgb(0.75, 0.85, 0.94);
const GUIDE = rgb(0.72, 0.85, 0.96);
const BASELINE = rgb(0.45, 0.68, 0.91);
const LABEL = rgb(0.42, 0.42, 0.42);
const HINT = rgb(0.62, 0.62, 0.62);

/** Longer names make punctuation cells unambiguous on the printed sheet. */
const HINTS: Record<string, string> = {
  '.': 'period',
  ',': 'comma',
  '?': 'question',
  '!': 'exclam',
  "'": 'apostrophe',
  '"': 'quote',
  '-': 'hyphen',
  ':': 'colon',
  '(': 'paren open',
  ')': 'paren close',
};

export async function buildTemplatePdf(): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle('handfont template');
  pdf.setSubject('Draw one character per box, then scan this sheet.');

  const helvetica = await pdf.embedFont(StandardFonts.Helvetica);
  const helveticaBold = await pdf.embedFont(StandardFonts.HelveticaBold);

  for (let pageIndex = 0; pageIndex < PAGE_COUNT; pageIndex += 1) {
    const page = pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]);

    // Registration squares. The scanner locates these to undo perspective, so
    // they must stay solid black and clear of everything else. The top-left one
    // is larger, which is how a rotated scan gets re-oriented.
    FIDUCIAL_CENTERS.forEach((centre, corner) => {
      const size = fiducialSize(corner);
      page.drawRectangle({
        x: centre.x - size / 2,
        y: centre.y - size / 2,
        width: size,
        height: size,
        color: INK,
      });
    });

    const heading = 'Use a dark pen. Keep every stroke inside its box and sit the letter on the solid blue line.';
    page.drawText(heading, {
      x: (PAGE_WIDTH - helvetica.widthOfTextAtSize(heading, 8)) / 2,
      y: PAGE_HEIGHT - 26,
      size: 8,
      font: helvetica,
      color: LABEL,
    });

    const footer = `handfont  ·  sheet ${pageIndex + 1} of ${PAGE_COUNT}  ·  print at 100%, do not scale to fit`;
    page.drawText(footer, {
      x: (PAGE_WIDTH - helvetica.widthOfTextAtSize(footer, 8)) / 2,
      y: 22,
      size: 8,
      font: helvetica,
      color: LABEL,
    });

    charsetForPage(pageIndex).forEach((slot, index) => {
      const { x: cellX, yTop } = cellOrigin(index);
      const box = boxRectPdf(index);

      page.drawRectangle({
        x: box.x - BORDER_PAD,
        y: box.y - BORDER_PAD,
        width: BOX_WIDTH + BORDER_PAD * 2,
        height: BOX_HEIGHT + BORDER_PAD * 2,
        borderColor: BORDER,
        borderWidth: 0.6,
      });

      const guide = (offset: number, color = GUIDE, thickness = 0.4, dashed = true) => {
        page.drawLine({
          start: { x: box.x, y: box.y + offset },
          end: { x: box.x + BOX_WIDTH, y: box.y + offset },
          thickness,
          color,
          dashArray: dashed ? [2, 2] : undefined,
        });
      };

      guide(GUIDE_CAP);
      guide(GUIDE_XHEIGHT);
      guide(GUIDE_DESCENDER);
      guide(GUIDE_BASELINE, BASELINE, 0.8, false);

      page.drawText(slot.char, {
        x: cellX + BORDER_PAD + 1,
        y: yTop - 10,
        size: 9,
        font: helveticaBold,
        color: LABEL,
      });

      const hint = HINTS[slot.char];
      if (hint) {
        page.drawText(hint, {
          x: cellX + BORDER_PAD + 10,
          y: yTop - 9.5,
          size: 5.5,
          font: helvetica,
          color: HINT,
        });
      }
    });
  }

  return pdf.save();
}
