// Stormridge Circuit geometry: a closed Catmull-Rom spline through the
// control points, sampled into a dense centreline. Everything the race
// needs — where a car is, how far along the lap it is, whether it is on
// the asphalt, where the next checkpoint sits — comes from this module.
import { clamp, dist2 } from './rng.js';

/** Sample a closed Catmull-Rom spline through `points` into `count` points. */
function sampleSpline(points, count) {
  const n = points.length;
  const out = [];
  for (let i = 0; i < count; i++) {
    const t = (i / count) * n;
    const seg = Math.floor(t) % n;
    const u = t - Math.floor(t);
    const p0 = points[(seg - 1 + n) % n];
    const p1 = points[seg];
    const p2 = points[(seg + 1) % n];
    const p3 = points[(seg + 2) % n];
    const u2 = u * u;
    const u3 = u2 * u;
    const x = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * u + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * u2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * u3);
    const y = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * u + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * u2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * u3);
    out.push([x, y]);
  }
  return out;
}

export class Track {
  constructor(points, samples, halfWidth) {
    this.points = sampleSpline(points, samples);
    this.count = samples;
    this.halfWidth = halfWidth;
    // Cumulative length along the loop, for lap progress in metres-ish.
    this.cum = [0];
    for (let i = 1; i <= samples; i++) {
      const a = this.points[i - 1];
      const b = this.points[i % samples];
      this.cum.push(this.cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
    }
    this.length = this.cum[samples];
    // Checkpoints at quarter laps; the start/finish line is index 0.
    this.checkpoints = [0.25, 0.5, 0.75].map((f) => Math.floor(f * samples));
  }

  /** Direction of the centreline at sample `i`, as a unit vector. */
  direction(i) {
    const a = this.points[(i - 1 + this.count) % this.count];
    const b = this.points[(i + 1) % this.count];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1;
    return [dx / len, dy / len];
  }

  /** Heading angle of the centreline at sample `i`. */
  heading(i) {
    const [dx, dy] = this.direction(i);
    return Math.atan2(dy, dx);
  }

  /**
   * Nearest centreline sample to (x, y). `hint` is the last known index:
   * the search walks a window around it, so it stays O(1) per car per step
   * and never jumps across the loop. Returns { index, dist, along } where
   * along is 0..1 around the lap.
   */
  nearest(x, y, hint) {
    const window = 40;
    let best = hint ?? 0;
    let bestD = Infinity;
    for (let k = -window; k <= window; k++) {
      const i = (((hint ?? 0) + k) % this.count + this.count) % this.count;
      const d = dist2(x, y, this.points[i][0], this.points[i][1]);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    // If the hint was stale (a teleport, a reset), fall back to a full scan.
    if (bestD > (this.halfWidth * 4) ** 2) {
      for (let i = 0; i < this.count; i++) {
        const d = dist2(x, y, this.points[i][0], this.points[i][1]);
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      }
    }
    return { index: best, dist: Math.sqrt(bestD), along: best / this.count };
  }

  /** A point `ahead` samples past index `i`, pushed sideways by `lateral`. */
  pointAhead(i, ahead, lateral) {
    const idx = (((i + ahead) % this.count) + this.count) % this.count;
    const [px, py] = this.points[idx];
    const [dx, dy] = this.direction(idx);
    return [px - dy * lateral, py + dx * lateral];
  }

  /** True when (x, y) is on the asphalt, with a small margin. */
  onTrack(x, y, hint) {
    return this.nearest(x, y, hint).dist <= this.halfWidth + 6;
  }

  /** Clamp a position back inside the asphalt, keeping its heading. */
  clampToTrack(x, y, hint) {
    const n = this.nearest(x, y, hint);
    if (n.dist <= this.halfWidth) return { x, y, index: n.index, hit: false };
    const [px, py] = this.points[n.index];
    const k = this.halfWidth / n.dist;
    return { x: px + (x - px) * k, y: py + (y - py) * k, index: n.index, hit: true };
  }
}
