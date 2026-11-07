/**
 * A tiny SVG path toolkit, scoped to what potrace emits plus enough of the
 * wider grammar to stay safe. Arcs are not supported and never appear here.
 *
 * Quadratics are promoted to cubics on the way in so downstream code only ever
 * deals with lines and cubic curves.
 */

export interface PathPoint {
  x: number;
  y: number;
}

export type Segment =
  | { type: 'L'; x: number; y: number }
  | { type: 'C'; x1: number; y1: number; x2: number; y2: number; x: number; y: number };

export interface Contour {
  start: PathPoint;
  segments: Segment[];
}

const TOKEN = /([MmLlHhVvCcSsQqTtZz])|(-?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)/g;

function tokenize(d: string): Array<string | number> {
  const tokens: Array<string | number> = [];
  let match: RegExpExecArray | null;
  TOKEN.lastIndex = 0;
  while ((match = TOKEN.exec(d)) !== null) {
    tokens.push(match[1] ?? Number.parseFloat(match[2]));
  }
  return tokens;
}

export function parsePath(d: string): Contour[] {
  const tokens = tokenize(d);
  const contours: Contour[] = [];

  let current: Contour | null = null;
  let command = '';
  let index = 0;
  let cx = 0;
  let cy = 0;
  let startX = 0;
  let startY = 0;
  let cubicControl: PathPoint | null = null;
  let quadControl: PathPoint | null = null;

  const num = () => {
    const value = tokens[index++];
    if (typeof value !== 'number') throw new Error('Malformed path data');
    return value;
  };

  const push = (segment: Segment) => {
    if (!current) throw new Error('Path data began without a moveto');
    current.segments.push(segment);
  };

  const lineTo = (x: number, y: number) => {
    push({ type: 'L', x, y });
    cx = x;
    cy = y;
  };

  const curveTo = (x1: number, y1: number, x2: number, y2: number, x: number, y: number) => {
    push({ type: 'C', x1, y1, x2, y2, x, y });
    cx = x;
    cy = y;
  };

  /** Promote a quadratic to its exact cubic equivalent. */
  const quadTo = (qx: number, qy: number, x: number, y: number) => {
    curveTo(
      cx + (2 / 3) * (qx - cx),
      cy + (2 / 3) * (qy - cy),
      x + (2 / 3) * (qx - x),
      y + (2 / 3) * (qy - y),
      x,
      y,
    );
  };

  while (index < tokens.length) {
    const token = tokens[index];
    if (typeof token === 'string') {
      command = token;
      index += 1;
      if (command === 'Z' || command === 'z') {
        if (current) {
          contours.push(current);
          current = null;
        }
        cx = startX;
        cy = startY;
        cubicControl = null;
        quadControl = null;
        continue;
      }
    }

    const relative = command === command.toLowerCase();
    const dx = relative ? cx : 0;
    const dy = relative ? cy : 0;

    switch (command.toUpperCase()) {
      case 'M': {
        const x = num() + dx;
        const y = num() + dy;
        if (current) contours.push(current);
        current = { start: { x, y }, segments: [] };
        cx = startX = x;
        cy = startY = y;
        cubicControl = null;
        quadControl = null;
        // Repeated coordinate pairs after a moveto are implicit linetos.
        command = relative ? 'l' : 'L';
        break;
      }
      case 'L': {
        const x = num() + dx;
        const y = num() + dy;
        lineTo(x, y);
        cubicControl = null;
        quadControl = null;
        break;
      }
      case 'H': {
        lineTo(num() + dx, cy);
        cubicControl = null;
        quadControl = null;
        break;
      }
      case 'V': {
        lineTo(cx, num() + dy);
        cubicControl = null;
        quadControl = null;
        break;
      }
      case 'C': {
        const x1 = num() + dx;
        const y1 = num() + dy;
        const x2 = num() + dx;
        const y2 = num() + dy;
        const x = num() + dx;
        const y = num() + dy;
        curveTo(x1, y1, x2, y2, x, y);
        cubicControl = { x: x2, y: y2 };
        quadControl = null;
        break;
      }
      case 'S': {
        const x1 = cubicControl ? 2 * cx - cubicControl.x : cx;
        const y1 = cubicControl ? 2 * cy - cubicControl.y : cy;
        const x2 = num() + dx;
        const y2 = num() + dy;
        const x = num() + dx;
        const y = num() + dy;
        curveTo(x1, y1, x2, y2, x, y);
        cubicControl = { x: x2, y: y2 };
        quadControl = null;
        break;
      }
      case 'Q': {
        const qx = num() + dx;
        const qy = num() + dy;
        const x = num() + dx;
        const y = num() + dy;
        quadTo(qx, qy, x, y);
        quadControl = { x: qx, y: qy };
        cubicControl = null;
        break;
      }
      case 'T': {
        const qx: number = quadControl ? 2 * cx - quadControl.x : cx;
        const qy: number = quadControl ? 2 * cy - quadControl.y : cy;
        const x = num() + dx;
        const y = num() + dy;
        quadTo(qx, qy, x, y);
        quadControl = { x: qx, y: qy };
        cubicControl = null;
        break;
      }
      default:
        throw new Error(`Unsupported path command "${command}"`);
    }
  }

  if (current) contours.push(current);
  return contours.filter((contour) => contour.segments.length > 0);
}

export function transformContours(
  contours: Contour[],
  map: (point: PathPoint) => PathPoint,
): Contour[] {
  return contours.map((contour) => ({
    start: map(contour.start),
    segments: contour.segments.map((segment) => {
      if (segment.type === 'L') {
        return { type: 'L' as const, ...map(segment) };
      }
      const control1 = map({ x: segment.x1, y: segment.y1 });
      const control2 = map({ x: segment.x2, y: segment.y2 });
      const end = map({ x: segment.x, y: segment.y });
      return {
        type: 'C' as const,
        x1: control1.x,
        y1: control1.y,
        x2: control2.x,
        y2: control2.y,
        x: end.x,
        y: end.y,
      };
    }),
  }));
}

function cubicAt(
  t: number,
  p0: PathPoint,
  p1: PathPoint,
  p2: PathPoint,
  p3: PathPoint,
): PathPoint {
  const mt = 1 - t;
  const a = mt * mt * mt;
  const b = 3 * mt * mt * t;
  const c = 3 * mt * t * t;
  const d = t * t * t;
  return {
    x: a * p0.x + b * p1.x + c * p2.x + d * p3.x,
    y: a * p0.y + b * p1.y + c * p2.y + d * p3.y,
  };
}

/** Sample a contour into a polygon, which is accurate enough for area and bounds. */
export function flattenContour(contour: Contour, steps = 8): PathPoint[] {
  const points: PathPoint[] = [contour.start];
  let cursor = contour.start;

  for (const segment of contour.segments) {
    if (segment.type === 'L') {
      points.push({ x: segment.x, y: segment.y });
      cursor = { x: segment.x, y: segment.y };
      continue;
    }
    const control1 = { x: segment.x1, y: segment.y1 };
    const control2 = { x: segment.x2, y: segment.y2 };
    const end = { x: segment.x, y: segment.y };
    for (let step = 1; step <= steps; step += 1) {
      points.push(cubicAt(step / steps, cursor, control1, control2, end));
    }
    cursor = end;
  }

  return points;
}

function polygonArea(points: PathPoint[]): number {
  let total = 0;
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    total += a.x * b.y - b.x * a.y;
  }
  return total / 2;
}

/** Positive for counter-clockwise contours in a y-up coordinate system. */
export function contourArea(contour: Contour): number {
  return polygonArea(flattenContour(contour));
}

function pointInPolygon(point: PathPoint, polygon: PathPoint[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const a = polygon[i];
    const b = polygon[j];
    if (a.y > point.y !== b.y > point.y) {
      const crossing = ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x;
      if (point.x < crossing) inside = !inside;
    }
  }
  return inside;
}

export function reverseContour(contour: Contour): Contour {
  const points: PathPoint[] = [contour.start];
  for (const segment of contour.segments) {
    points.push({ x: segment.x, y: segment.y });
  }

  const segments: Segment[] = [];
  for (let i = contour.segments.length - 1; i >= 0; i -= 1) {
    const segment = contour.segments[i];
    const target = points[i];
    if (segment.type === 'L') {
      segments.push({ type: 'L', x: target.x, y: target.y });
    } else {
      segments.push({
        type: 'C',
        x1: segment.x2,
        y1: segment.y2,
        x2: segment.x1,
        y2: segment.y1,
        x: target.x,
        y: target.y,
      });
    }
  }

  return { start: points[points.length - 1], segments };
}

/**
 * Potrace emits even-odd paths, which say nothing about contour direction.
 * TrueType fills with the non-zero rule, so direction is derived from nesting:
 * outer contours run clockwise and each level of enclosure flips the sense.
 */
export function normalizeWinding(contours: Contour[]): Contour[] {
  if (contours.length === 0) return contours;

  const polygons = contours.map((contour) => flattenContour(contour));

  return contours.map((contour, index) => {
    const probe = polygons[index][0];

    let depth = 0;
    for (let other = 0; other < polygons.length; other += 1) {
      if (other === index) continue;
      if (pointInPolygon(probe, polygons[other])) depth += 1;
    }

    const shouldBeClockwise = depth % 2 === 0;
    const isClockwise = polygonArea(polygons[index]) < 0;
    return shouldBeClockwise === isClockwise ? contour : reverseContour(contour);
  });
}

export interface Bounds {
  xMin: number;
  yMin: number;
  xMax: number;
  yMax: number;
}

export function contourBounds(contours: Contour[]): Bounds | null {
  let xMin = Infinity;
  let yMin = Infinity;
  let xMax = -Infinity;
  let yMax = -Infinity;

  for (const contour of contours) {
    for (const point of flattenContour(contour)) {
      if (point.x < xMin) xMin = point.x;
      if (point.y < yMin) yMin = point.y;
      if (point.x > xMax) xMax = point.x;
      if (point.y > yMax) yMax = point.y;
    }
  }

  return Number.isFinite(xMin) ? { xMin, yMin, xMax, yMax } : null;
}

/**
 * Emit integer font units, dropping segments that collapse to nothing once
 * rounded. Degenerate points bloat the glyf table and upset path consumers.
 */
export function serializeContours(contours: Contour[]): string {
  const round = (value: number) => Math.round(value);
  const parts: string[] = [];

  for (const contour of contours) {
    const start = { x: round(contour.start.x), y: round(contour.start.y) };
    const segments: string[] = [];
    let cursor = start;

    for (const segment of contour.segments) {
      const end = { x: round(segment.x), y: round(segment.y) };

      if (segment.type === 'L') {
        if (end.x === cursor.x && end.y === cursor.y) continue;
        segments.push(`L${end.x} ${end.y}`);
      } else {
        const first = { x: round(segment.x1), y: round(segment.y1) };
        const second = { x: round(segment.x2), y: round(segment.y2) };
        const collapsed =
          end.x === cursor.x &&
          end.y === cursor.y &&
          first.x === cursor.x &&
          first.y === cursor.y &&
          second.x === cursor.x &&
          second.y === cursor.y;
        if (collapsed) continue;
        segments.push(`C${first.x} ${first.y} ${second.x} ${second.y} ${end.x} ${end.y}`);
      }

      cursor = end;
    }

    // Fewer than two segments cannot enclose any area.
    if (segments.length < 2) continue;

    parts.push(`M${start.x} ${start.y}`, ...segments, 'Z');
  }

  return parts.join('');
}
