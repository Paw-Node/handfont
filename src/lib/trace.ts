import { Potrace, type PotraceOptions } from 'potrace';

const DEFAULTS: PotraceOptions = {
  turnPolicy: 'minority',
  // Drops scanner dust and stray speckles without losing a drawn period.
  turdSize: 10,
  alphaMax: 1,
  optCurve: true,
  optTolerance: 0.2,
  blackOnWhite: true,
};

/** Trace a single-channel PNG and return the raw SVG path data. */
export async function tracePng(png: Buffer, threshold: number): Promise<string> {
  const potrace = new Potrace({ ...DEFAULTS, threshold });

  await new Promise<void>((resolve, reject) => {
    potrace.loadImage(png, (error) => (error ? reject(error) : resolve()));
  });

  const match = /\bd="([^"]*)"/.exec(potrace.getPathTag(''));
  return match ? match[1] : '';
}
