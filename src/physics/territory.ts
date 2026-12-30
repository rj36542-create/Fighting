import { ARENA, DT } from '../config/layout';
import { GRID_COLS, GRID_ROWS, type PowerTileKind, type PowerTileState } from '../render25d/territoryTiles';
import { clamp, type Rng } from './rng';

export interface ToxicPool {
  id: number;
  side: 0 | 1;
  x: number;
  y: number;
  radius: number;
  life: number;
  maxLife: number;
  bleedAccum: number;
}

export interface TerritoryCaptureEvent {
  side: 0 | 1;
  flipped: number;
  x: number;
  y: number;
}

const POWER_TILE_KINDS: readonly PowerTileKind[] = ['surge_bomb', 'nova_cross', 'overclock'];
const POWER_TILE_INTERVAL = 6.0;
const POWER_TILE_MAX = 2;

/**
 * Deterministic 24x28 Territory Conquest grid for V3 (672 tiles).
 * Match start (00:00): Side 0 owns top 50% (rows 0..13), Side 1 owns bottom 50% (rows 14..27).
 * Every movement, slash, slam, beam, projectile, and power-up flips tiles at 60 Hz.
 */
export class TerritoryGrid {
  readonly cols = GRID_COLS;
  readonly rows = GRID_ROWS;
  readonly total = GRID_COLS * GRID_ROWS;
  readonly tileW = ARENA.w / GRID_COLS;
  readonly tileH = ARENA.h / GRID_ROWS;

  readonly owners: Uint8Array;
  readonly flipTimers: Float32Array;
  readonly counts: [number, number] = [0, 0];

  powerTiles: PowerTileState[] = [];
  toxicPools: ToxicPool[] = [];
  readonly trackFlips: boolean;
  private nextPowerId = 1;
  private nextPoolId = 1;
  private nextPowerSpawnAt = 4.5;

  constructor(trackFlips = true) {
    this.trackFlips = trackFlips;
    this.owners = new Uint8Array(this.total);
    this.flipTimers = new Float32Array(this.total);
    this.reset();
  }

  reset(): void {
    const halfRows = this.rows >> 1;
    let c0 = 0;
    let c1 = 0;
    for (let r = 0; r < this.rows; r++) {
      const owner: 0 | 1 = r < halfRows ? 0 : 1;
      for (let c = 0; c < this.cols; c++) {
        const idx = r * this.cols + c;
        this.owners[idx] = owner;
        this.flipTimers[idx] = 0;
        if (owner === 0) c0++;
        else c1++;
      }
    }
    this.counts[0] = c0;
    this.counts[1] = c1;
    this.powerTiles = [];
    this.toxicPools = [];
    this.nextPowerId = 1;
    this.nextPoolId = 1;
    this.nextPowerSpawnAt = 4.5;
  }

  pct(side: 0 | 1): number {
    return (this.counts[side] / this.total) * 100;
  }

  frac(side: 0 | 1): number {
    return this.counts[side] / this.total;
  }

  tileCenterX(col: number): number {
    return ARENA.x + (col + 0.5) * this.tileW;
  }

  tileCenterY(row: number): number {
    return ARENA.y + (row + 0.5) * this.tileH;
  }

  colAt(wx: number): number {
    return clamp(Math.floor((wx - ARENA.x) / this.tileW), 0, this.cols - 1);
  }

  rowAt(wy: number): number {
    return clamp(Math.floor((wy - ARENA.y) / this.tileH), 0, this.rows - 1);
  }

  setOwner(col: number, row: number, side: 0 | 1): boolean {
    if (col < 0 || col >= this.cols || row < 0 || row >= this.rows) return false;
    const idx = row * this.cols + col;
    const prev = this.owners[idx];
    if (prev === side) return false;
    this.owners[idx] = side;
    if (this.trackFlips) this.flipTimers[idx] = 0.22;
    this.counts[prev]--;
    this.counts[side]++;
    return true;
  }

  /** Flip enemy tiles inside a world-space circle. Returns number of newly captured tiles. */
  claimCircle(wx: number, wy: number, radius: number, side: 0 | 1): number {
    const minC = Math.max(0, Math.floor((wx - radius - ARENA.x) / this.tileW));
    const maxC = Math.min(this.cols - 1, Math.floor((wx + radius - ARENA.x) / this.tileW));
    const minR = Math.max(0, Math.floor((wy - radius - ARENA.y) / this.tileH));
    const maxR = Math.min(this.rows - 1, Math.floor((wy + radius - ARENA.y) / this.tileH));
    const r2 = radius * radius;
    let flipped = 0;
    for (let r = minR; r <= maxR; r++) {
      const cy = ARENA.y + (r + 0.5) * this.tileH;
      const dy = cy - wy;
      const dy2 = dy * dy;
      for (let c = minC; c <= maxC; c++) {
        const cx = ARENA.x + (c + 0.5) * this.tileW;
        const dx = cx - wx;
        if (dx * dx + dy2 <= r2) {
          if (this.setOwner(c, r, side)) flipped++;
        }
      }
    }
    return flipped;
  }

  /** Flip enemy tiles inside an axis-aligned rectangle (e.g. Hammer craters / Shield waves). */
  claimRect(x: number, y: number, w: number, h: number, side: 0 | 1): number {
    const minC = Math.max(0, Math.floor((x - ARENA.x) / this.tileW));
    const maxC = Math.min(this.cols - 1, Math.floor((x + w - ARENA.x) / this.tileW));
    const minR = Math.max(0, Math.floor((y - ARENA.y) / this.tileH));
    const maxR = Math.min(this.rows - 1, Math.floor((y + h - ARENA.y) / this.tileH));
    let flipped = 0;
    for (let r = minR; r <= maxR; r++) {
      for (let c = minC; c <= maxC; c++) {
        if (this.setOwner(c, r, side)) flipped++;
      }
    }
    return flipped;
  }

  /** Flip enemy tiles along a line segment / capsule (Laser beams, Bow arrow lanes, Dagger streaks). */
  claimLine(x0: number, y0: number, x1: number, y1: number, halfWidth: number, side: 0 | 1): number {
    const minX = Math.min(x0, x1) - halfWidth;
    const maxX = Math.max(x0, x1) + halfWidth;
    const minY = Math.min(y0, y1) - halfWidth;
    const maxY = Math.max(y0, y1) + halfWidth;
    const minC = Math.max(0, Math.floor((minX - ARENA.x) / this.tileW));
    const maxC = Math.min(this.cols - 1, Math.floor((maxX - ARENA.x) / this.tileW));
    const minR = Math.max(0, Math.floor((minY - ARENA.y) / this.tileH));
    const maxR = Math.min(this.rows - 1, Math.floor((maxY - ARENA.y) / this.tileH));
    const vx = x1 - x0;
    const vy = y1 - y0;
    const len2 = vx * vx + vy * vy || 1;
    const hw2 = halfWidth * halfWidth;
    let flipped = 0;
    for (let r = minR; r <= maxR; r++) {
      const cy = ARENA.y + (r + 0.5) * this.tileH;
      for (let c = minC; c <= maxC; c++) {
        const cx = ARENA.x + (c + 0.5) * this.tileW;
        const t = clamp(((cx - x0) * vx + (cy - y0) * vy) / len2, 0, 1);
        const px = x0 + vx * t;
        const py = y0 + vy * t;
        const dx = cx - px;
        const dy = cy - py;
        if (dx * dx + dy * dy <= hw2) {
          if (this.setOwner(c, r, side)) flipped++;
        }
      }
    }
    return flipped;
  }

  /** Flip enemy tiles inside a concentric ring (Magnet pulse waves). */
  claimRing(cx: number, cy: number, innerR: number, outerR: number, side: 0 | 1): number {
    const minC = Math.max(0, Math.floor((cx - outerR - ARENA.x) / this.tileW));
    const maxC = Math.min(this.cols - 1, Math.floor((cx + outerR - ARENA.x) / this.tileW));
    const minR = Math.max(0, Math.floor((cy - outerR - ARENA.y) / this.tileH));
    const maxR = Math.min(this.rows - 1, Math.floor((cy + outerR - ARENA.y) / this.tileH));
    const in2 = innerR * innerR;
    const out2 = outerR * outerR;
    let flipped = 0;
    for (let r = minR; r <= maxR; r++) {
      const py = ARENA.y + (r + 0.5) * this.tileH;
      const dy = py - cy;
      for (let c = minC; c <= maxC; c++) {
        const px = ARENA.x + (c + 0.5) * this.tileW;
        const dx = px - cx;
        const d2 = dx * dx + dy * dy;
        if (d2 >= in2 && d2 <= out2) {
          if (this.setOwner(c, r, side)) flipped++;
        }
      }
    }
    return flipped;
  }

  /** Add a bubbling toxic pool for Poison that organically bleeds into adjacent enemy tiles. */
  addToxicPool(side: 0 | 1, x: number, y: number, radius: number, maxPools: number): void {
    if (this.toxicPools.length >= maxPools) {
      this.toxicPools.shift();
    }
    this.toxicPools.push({
      id: this.nextPoolId++,
      side,
      x,
      y,
      radius,
      life: 4.0,
      maxLife: 4.0,
      bleedAccum: 0,
    });
  }

  /** Tick flip animations, toxic pool organic bleed, and periodic Power-Up Tile spawning. */
  step(time: number, rng: Rng, poisonBleedRate: number): { spawnedPowerTile: PowerTileState | null } {
    if (this.trackFlips) {
      for (let i = 0; i < this.total; i++) {
        if (this.flipTimers[i] > 0) {
          this.flipTimers[i] = Math.max(0, this.flipTimers[i] - DT);
        }
      }
    }

    // Organic toxic pool bleed into adjacent enemy tiles.
    for (let i = this.toxicPools.length - 1; i >= 0; i--) {
      const pool = this.toxicPools[i];
      pool.life -= DT;
      if (pool.life <= 0) {
        this.toxicPools.splice(i, 1);
        continue;
      }
      pool.bleedAccum += DT * poisonBleedRate;
      if (pool.bleedAccum >= 1) {
        const steps = Math.floor(pool.bleedAccum);
        pool.bleedAccum -= steps;
        const pc = this.colAt(pool.x);
        const pr = this.rowAt(pool.y);
        const radCells = Math.max(1, Math.round(pool.radius / this.tileW));
        for (let s = 0; s < steps; s++) {
          const dc = rng.int(-radCells, radCells);
          const dr = rng.int(-radCells, radCells);
          const tc = clamp(pc + dc, 0, this.cols - 1);
          const tr = clamp(pr + dr, 0, this.rows - 1);
          const idx = tr * this.cols + tc;
          if (this.owners[idx] !== pool.side) {
            this.setOwner(tc, tr, pool.side);
          } else {
            // Try immediate 4-neighbors of owned tile to bleed along the frontier.
            const dirs: Array<[number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];
            for (const [ox, oy] of dirs) {
              if (this.setOwner(tc + ox, tr + oy, pool.side)) break;
            }
          }
        }
      }
    }

    let spawnedPowerTile: PowerTileState | null = null;
    if (time >= this.nextPowerSpawnAt) {
      this.nextPowerSpawnAt += POWER_TILE_INTERVAL;
      if (this.powerTiles.length < POWER_TILE_MAX) {
        spawnedPowerTile = this.spawnPowerTile(time, rng);
      }
    }

    return { spawnedPowerTile };
  }

  private spawnPowerTile(time: number, rng: Rng): PowerTileState | null {
    // Prefer a tile near the contested border so both fighters fight over it!
    const borderCandidates: Array<[number, number]> = [];
    for (let r = 2; r < this.rows - 2; r++) {
      for (let c = 2; c < this.cols - 2; c++) {
        const o = this.owners[r * this.cols + c];
        if (
          this.owners[r * this.cols + c + 1] !== o ||
          this.owners[r * this.cols + c - 1] !== o ||
          this.owners[(r + 1) * this.cols + c] !== o ||
          this.owners[(r - 1) * this.cols + c] !== o
        ) {
          if (!this.powerTiles.some((pt) => Math.abs(pt.col - c) <= 2 && Math.abs(pt.row - r) <= 2)) {
            borderCandidates.push([c, r]);
          }
        }
      }
    }
    const [col, row] =
      borderCandidates.length > 0
        ? rng.pick(borderCandidates)
        : [rng.int(4, this.cols - 5), rng.int(5, this.rows - 6)];

    const kind = rng.pick(POWER_TILE_KINDS);
    const tile: PowerTileState = { id: this.nextPowerId++, col, row, kind, spawnT: time };
    this.powerTiles.push(tile);
    return tile;
  }

  /** Activate and remove any Power-Up Tile at or near (wx, wy). */
  triggerPowerTileNear(wx: number, wy: number, radius: number, side: 0 | 1): { tile: PowerTileState; flipped: number } | null {
    for (let i = this.powerTiles.length - 1; i >= 0; i--) {
      const pt = this.powerTiles[i];
      const cx = this.tileCenterX(pt.col);
      const cy = this.tileCenterY(pt.row);
      if (Math.hypot(wx - cx, wy - cy) <= radius + Math.max(this.tileW, this.tileH) * 0.65) {
        this.powerTiles.splice(i, 1);
        let flipped = 0;
        if (pt.kind === 'surge_bomb') {
          flipped = this.claimCircle(cx, cy, this.tileW * 2.9, side);
        } else if (pt.kind === 'nova_cross') {
          for (let c = 0; c < this.cols; c++) {
            if (this.setOwner(c, pt.row, side)) flipped++;
          }
          for (let r = 0; r < this.rows; r++) {
            if (this.setOwner(pt.col, r, side)) flipped++;
          }
        } else {
          flipped = this.claimCircle(cx, cy, this.tileW * 1.6, side);
        }
        return { tile: pt, flipped };
      }
    }
    return null;
  }

  /** Final sweep wave: convert all remaining tiles to the winner at 98.5%+ territory. */
  finalSweep(winnerSide: 0 | 1): number {
    let flipped = 0;
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        if (this.setOwner(c, r, winnerSide)) flipped++;
      }
    }
    return flipped;
  }

  /* ---------------- Spatial queries for Directional Steering AI ---------------- */

  /** Find center of the densest enemy-owned 4x4 tile cluster. */
  findDensestEnemyCluster(mySide: 0 | 1, fallbackX: number, fallbackY: number): { x: number; y: number } {
    const enemySide = 1 - mySide;
    let bestScore = 0;
    let bestC = -1;
    let bestR = -1;
    const step = 3;
    for (let r = 0; r < this.rows - 1; r += step) {
      for (let c = 0; c < this.cols - 1; c += step) {
        let score = 0;
        for (let dr = 0; dr < 4; dr++) {
          for (let dc = 0; dc < 4; dc++) {
            const rr = r + dr;
            const cc = c + dc;
            if (rr >= this.rows || cc >= this.cols) continue;
            if (this.owners[rr * this.cols + cc] === enemySide) score++;
          }
        }
        if (score > bestScore) {
          bestScore = score;
          bestC = c + 1.5;
          bestR = r + 1.5;
        }
      }
    }
    if (bestC < 0) return { x: fallbackX, y: fallbackY };
    return {
      x: ARENA.x + (bestC + 0.5) * this.tileW,
      y: ARENA.y + (bestR + 0.5) * this.tileH,
    };
  }

  /**
   * Centroid of every enemy tile (true remaining mass, not a block). Used by the late-game press.
   */
  findEnemyCentroid(mySide: 0 | 1): { x: number; y: number; count: number } {
    const enemySide = 1 - mySide;
    let sx = 0;
    let sy = 0;
    let n = 0;
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        if (this.owners[r * this.cols + c] !== enemySide) continue;
        sx += ARENA.x + (c + 0.5) * this.tileW;
        sy += ARENA.y + (r + 0.5) * this.tileH;
        n++;
      }
    }
    if (n === 0) return { x: 0, y: 0, count: 0 };
    return { x: sx / n, y: sy / n, count: n };
  }

  /** Find a contested borderline tile near (fromX, fromY) for Poison's Border Snake AI. */
  findBorderTarget(mySide: 0 | 1, fromX: number, fromY: number, phaseAngle: number): { x: number; y: number } {
    const enemySide = 1 - mySide;
    const dirX = Math.cos(phaseAngle);
    const dirY = Math.sin(phaseAngle);
    let bestScore = -1e9;
    let bestX = ARENA.x + ARENA.w / 2;
    let bestY = ARENA.y + ARENA.h / 2;
    for (let r = 1; r < this.rows - 1; r += 2) {
      for (let c = 1; c < this.cols - 1; c += 2) {
        const idx = r * this.cols + c;
        if (this.owners[idx] !== enemySide) continue;
        const hasAllyNeighbor =
          this.owners[idx - 1] === mySide ||
          this.owners[idx + 1] === mySide ||
          this.owners[idx - this.cols] === mySide ||
          this.owners[idx + this.cols] === mySide;
        if (!hasAllyNeighbor) continue;
        const tx = this.tileCenterX(c);
        const ty = this.tileCenterY(r);
        const d = Math.hypot(tx - fromX, ty - fromY);
        const forward = (tx - fromX) * dirX + (ty - fromY) * dirY;
        const score = forward * 0.6 - Math.abs(d - 180) * 0.9;
        if (score > bestScore) {
          bestScore = score;
          bestX = tx;
          bestY = ty;
        }
      }
    }
    return { x: bestX, y: bestY };
  }

  /** Find an enemy-rich corner quadrant for Clone's divergent flanking clones. */
  findEnemyCorner(mySide: 0 | 1, slotIndex: number): { x: number; y: number } {
    const enemySide = 1 - mySide;
    const quadrants: Array<[number, number, number, number]> = [
      [1, 1, Math.floor(this.cols / 2), Math.floor(this.rows / 2)],
      [Math.floor(this.cols / 2), 1, this.cols - 1, Math.floor(this.rows / 2)],
      [1, Math.floor(this.rows / 2), Math.floor(this.cols / 2), this.rows - 1],
      [Math.floor(this.cols / 2), Math.floor(this.rows / 2), this.cols - 1, this.rows - 1],
    ];
    const [c0, r0, c1, r1] = quadrants[Math.abs(slotIndex) % quadrants.length];
    let sumX = 0;
    let sumY = 0;
    let count = 0;
    for (let r = r0; r < r1; r += 2) {
      for (let c = c0; c < c1; c += 2) {
        if (this.owners[r * this.cols + c] === enemySide) {
          sumX += this.tileCenterX(c);
          sumY += this.tileCenterY(r);
          count++;
        }
      }
    }
    if (count > 0) return { x: sumX / count, y: sumY / count };
    return {
      x: ARENA.x + (slotIndex % 2 === 0 ? 0.2 : 0.8) * ARENA.w,
      y: ARENA.y + (slotIndex < 2 ? 0.2 : 0.8) * ARENA.h,
    };
  }
}
