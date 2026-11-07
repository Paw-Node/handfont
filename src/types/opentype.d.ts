/**
 * Minimal declarations for the parts of opentype.js used by the verification
 * scripts. The package ships no types of its own.
 */
declare module 'opentype.js' {
  export interface BoundingBox {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  }

  export interface PathCommand {
    type: 'M' | 'L' | 'C' | 'Q' | 'Z';
    x?: number;
    y?: number;
    x1?: number;
    y1?: number;
    x2?: number;
    y2?: number;
  }

  export class Path {
    commands: PathCommand[];
    toPathData(decimalPlaces?: number): string;
    getBoundingBox(): BoundingBox;
  }

  export class Glyph {
    index: number;
    name: string;
    advanceWidth: number;
    path: Path;
    getPath(x?: number, y?: number, fontSize?: number, options?: unknown, font?: Font): Path;
    getBoundingBox(): BoundingBox;
  }

  export class Font {
    numGlyphs: number;
    unitsPerEm: number;
    glyphs: { get(index: number): Glyph; length: number };
    tables: Record<string, unknown>;
    charToGlyph(character: string): Glyph;
    stringToGlyphs(text: string): Glyph[];
    getKerningValue(left: Glyph, right: Glyph): number;
    getPath(text: string, x?: number, y?: number, fontSize?: number, options?: unknown): Path;
    forEachGlyph(
      text: string,
      x: number,
      y: number,
      fontSize: number,
      options: unknown,
      callback: (glyph: Glyph, x: number, y: number, fontSize: number) => void,
    ): number;
  }

  export function parse(buffer: ArrayBuffer): Font;

  const opentype: {
    parse: typeof parse;
    Font: typeof Font;
    Glyph: typeof Glyph;
    Path: typeof Path;
  };

  export default opentype;
}
