declare module 'svg2ttf' {
  export interface Svg2TtfOptions {
    copyright?: string;
    description?: string;
    url?: string;
    version?: string;
    ts?: number;
  }

  /** The returned MicroBuffer wraps the encoded font bytes. */
  export interface Svg2TtfResult {
    buffer: Uint8Array;
  }

  export default function svg2ttf(svgFont: string, options?: Svg2TtfOptions): Svg2TtfResult;
}
