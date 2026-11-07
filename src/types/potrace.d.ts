declare module 'potrace' {
  export interface PotraceOptions {
    turnPolicy?: 'black' | 'white' | 'left' | 'right' | 'minority' | 'majority';
    turdSize?: number;
    alphaMax?: number;
    optCurve?: boolean;
    optTolerance?: number;
    threshold?: number;
    blackOnWhite?: boolean;
    color?: string;
    background?: string;
    width?: number | null;
    height?: number | null;
  }

  export class Potrace {
    constructor(options?: PotraceOptions);
    loadImage(source: Buffer | string, callback: (error: Error | null) => void): void;
    setParameters(options: PotraceOptions): void;
    getPathTag(fillColor?: string, scale?: number): string;
    getSVG(): string;
  }

  export class Posterizer {
    constructor(options?: PotraceOptions);
    loadImage(source: Buffer | string, callback: (error: Error | null) => void): void;
    getSVG(): string;
  }

  export function trace(
    file: Buffer | string,
    options: PotraceOptions,
    callback: (error: Error | null, svg: string, instance: Potrace) => void,
  ): void;
}
