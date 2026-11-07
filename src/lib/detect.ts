import type { Point, Raster } from './geometry';

/** Classic Otsu between-class variance maximisation. */
export function otsuThreshold(data: Uint8Array): number {
  const histogram = new Uint32Array(256);
  for (let i = 0; i < data.length; i += 1) histogram[data[i]] += 1;

  const total = data.length;
  let sum = 0;
  for (let level = 0; level < 256; level += 1) sum += level * histogram[level];

  let backgroundWeight = 0;
  let backgroundSum = 0;
  let bestVariance = -1;
  let threshold = 127;

  for (let level = 0; level < 256; level += 1) {
    backgroundWeight += histogram[level];
    if (backgroundWeight === 0) continue;
    const foregroundWeight = total - backgroundWeight;
    if (foregroundWeight === 0) break;

    backgroundSum += level * histogram[level];
    const backgroundMean = backgroundSum / backgroundWeight;
    const foregroundMean = (sum - backgroundSum) / foregroundWeight;
    const variance =
      backgroundWeight * foregroundWeight * (backgroundMean - foregroundMean) ** 2;

    if (variance > bestVariance) {
      bestVariance = variance;
      threshold = level;
    }
  }

  return threshold;
}

interface Blob {
  area: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  centroid: Point;
}

const MAX_BLOBS = 50_000;

/** Label dark regions with an iterative 8-connected flood fill. */
function findBlobs(raster: Raster, threshold: number, minArea: number, maxArea: number): Blob[] {
  const { data, width, height } = raster;
  const visited = new Uint8Array(width * height);
  const stack = new Int32Array(width * height);
  const blobs: Blob[] = [];

  for (let start = 0; start < data.length; start += 1) {
    if (visited[start] || data[start] >= threshold) continue;

    let top = 0;
    stack[top++] = start;
    visited[start] = 1;

    let area = 0;
    let sumX = 0;
    let sumY = 0;
    let minX = width;
    let maxX = -1;
    let minY = height;
    let maxY = -1;

    while (top > 0) {
      const index = stack[--top];
      const x = index % width;
      const y = (index - x) / width;

      area += 1;
      sumX += x;
      sumY += y;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;

      for (let dy = -1; dy <= 1; dy += 1) {
        const ny = y + dy;
        if (ny < 0 || ny >= height) continue;
        for (let dx = -1; dx <= 1; dx += 1) {
          const nx = x + dx;
          if (nx < 0 || nx >= width) continue;
          const neighbour = ny * width + nx;
          if (visited[neighbour] || data[neighbour] >= threshold) continue;
          visited[neighbour] = 1;
          stack[top++] = neighbour;
        }
      }
    }

    if (area >= minArea && area <= maxArea) {
      blobs.push({
        area,
        minX,
        maxX,
        minY,
        maxY,
        centroid: { x: sumX / area, y: sumY / area },
      });
      if (blobs.length >= MAX_BLOBS) break;
    }
  }

  return blobs;
}

/** Keep only solid, roughly square blobs — the shape of our registration marks. */
function isMarkerShaped(blob: Blob): boolean {
  const width = blob.maxX - blob.minX + 1;
  const height = blob.maxY - blob.minY + 1;
  if (width < 4 || height < 4) return false;

  const aspect = width / height;
  if (aspect < 0.55 || aspect > 1.8) return false;

  return blob.area / (width * height) >= 0.65;
}

function quadArea(points: Point[]): number {
  let total = 0;
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    total += a.x * b.y - b.x * a.y;
  }
  return Math.abs(total) / 2;
}

export interface FiducialResult {
  /** Registration centres ordered top-left, top-right, bottom-right, bottom-left. */
  corners: [Point, Point, Point, Point];
  /** Quarter-turns the sheet was rotated by in the scan. */
  rotation: number;
}

/**
 * Locate the four registration squares. Corners are first picked by their
 * extremes in image space, then rolled around so the oversized marker leads,
 * which recovers the sheet's true orientation.
 */
export function findFiducials(raster: Raster): FiducialResult | null {
  const { width, height } = raster;
  const imageArea = width * height;
  const threshold = otsuThreshold(raster.data);

  const blobs = findBlobs(
    raster,
    threshold,
    Math.max(16, imageArea * 0.00002),
    imageArea * 0.02,
  ).filter(isMarkerShaped);

  if (blobs.length < 4) return null;

  // Each corner is the blob that pushes furthest into it.
  const scores = [
    (p: Point) => -(p.x + p.y),
    (p: Point) => p.x - p.y,
    (p: Point) => p.x + p.y,
    (p: Point) => p.y - p.x,
  ];

  const picked = scores.map((score) => {
    let best = blobs[0];
    let bestScore = score(best.centroid);
    for (const blob of blobs) {
      const value = score(blob.centroid);
      if (value > bestScore) {
        best = blob;
        bestScore = value;
      }
    }
    return best;
  });

  if (new Set(picked).size !== 4) return null;

  const centres = picked.map((blob) => blob.centroid);
  if (quadArea(centres) < imageArea * 0.05) return null;

  // The largest marker is the sheet's true top-left.
  let rotation = 0;
  for (let i = 1; i < 4; i += 1) {
    if (picked[i].area > picked[rotation].area) rotation = i;
  }

  const corners = [0, 1, 2, 3].map((i) => centres[(rotation + i) % 4]);

  return {
    corners: corners as [Point, Point, Point, Point],
    rotation,
  };
}
