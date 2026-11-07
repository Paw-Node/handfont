export interface Point {
  x: number;
  y: number;
}

/** Gaussian elimination with partial pivoting. Returns null if singular. */
function solveLinearSystem(matrix: number[][], rhs: number[]): number[] | null {
  const n = rhs.length;
  const a = matrix.map((row, i) => [...row, rhs[i]]);

  for (let col = 0; col < n; col += 1) {
    let pivot = col;
    for (let row = col + 1; row < n; row += 1) {
      if (Math.abs(a[row][col]) > Math.abs(a[pivot][col])) pivot = row;
    }
    if (Math.abs(a[pivot][col]) < 1e-10) return null;
    [a[col], a[pivot]] = [a[pivot], a[col]];

    for (let row = 0; row < n; row += 1) {
      if (row === col) continue;
      const factor = a[row][col] / a[col][col];
      if (factor === 0) continue;
      for (let k = col; k <= n; k += 1) {
        a[row][k] -= factor * a[col][k];
      }
    }
  }

  return a.map((row, i) => row[n] / row[i]);
}

/**
 * Coefficients of a projective transform:
 *   x' = (a*x + b*y + c) / (g*x + h*y + 1)
 *   y' = (d*x + e*y + f) / (g*x + h*y + 1)
 */
export type Homography = [number, number, number, number, number, number, number, number];

/** Solve the transform that maps each `from` point onto the matching `to` point. */
export function solveHomography(from: Point[], to: Point[]): Homography | null {
  if (from.length !== 4 || to.length !== 4) return null;

  const matrix: number[][] = [];
  const rhs: number[] = [];

  for (let i = 0; i < 4; i += 1) {
    const { x: u, y: v } = from[i];
    const { x, y } = to[i];
    matrix.push([u, v, 1, 0, 0, 0, -u * x, -v * x]);
    rhs.push(x);
    matrix.push([0, 0, 0, u, v, 1, -u * y, -v * y]);
    rhs.push(y);
  }

  const solution = solveLinearSystem(matrix, rhs);
  return solution ? (solution as Homography) : null;
}

export function applyHomography(h: Homography, x: number, y: number): Point {
  const denominator = h[6] * x + h[7] * y + 1;
  return {
    x: (h[0] * x + h[1] * y + h[2]) / denominator,
    y: (h[3] * x + h[4] * y + h[5]) / denominator,
  };
}

export interface Raster {
  data: Uint8Array;
  width: number;
  height: number;
}

function sampleBilinear(src: Raster, x: number, y: number): number {
  if (x < 0 || y < 0 || x > src.width - 1 || y > src.height - 1) return 255;

  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = Math.min(x0 + 1, src.width - 1);
  const y1 = Math.min(y0 + 1, src.height - 1);
  const fx = x - x0;
  const fy = y - y0;

  const topLeft = src.data[y0 * src.width + x0];
  const topRight = src.data[y0 * src.width + x1];
  const bottomLeft = src.data[y1 * src.width + x0];
  const bottomRight = src.data[y1 * src.width + x1];

  const top = topLeft + (topRight - topLeft) * fx;
  const bottom = bottomLeft + (bottomRight - bottomLeft) * fx;
  return top + (bottom - top) * fy;
}

/**
 * Resample `src` into a flat, rectangular raster using the supplied transform,
 * which must map destination coordinates back onto source coordinates.
 */
export function warp(src: Raster, h: Homography, width: number, height: number): Raster {
  const out = new Uint8Array(width * height);

  for (let v = 0; v < height; v += 1) {
    const rowOffset = v * width;
    for (let u = 0; u < width; u += 1) {
      const denominator = h[6] * u + h[7] * v + 1;
      const x = (h[0] * u + h[1] * v + h[2]) / denominator;
      const y = (h[3] * u + h[4] * v + h[5]) / denominator;
      out[rowOffset + u] = sampleBilinear(src, x, y) + 0.5;
    }
  }

  return { data: out, width, height };
}

export function cropRaster(
  src: Raster,
  x: number,
  y: number,
  width: number,
  height: number,
): Raster {
  const out = new Uint8Array(width * height);
  for (let row = 0; row < height; row += 1) {
    const srcY = y + row;
    if (srcY < 0 || srcY >= src.height) {
      out.fill(255, row * width, row * width + width);
      continue;
    }
    for (let col = 0; col < width; col += 1) {
      const srcX = x + col;
      out[row * width + col] =
        srcX < 0 || srcX >= src.width ? 255 : src.data[srcY * src.width + srcX];
    }
  }
  return { data: out, width, height };
}
