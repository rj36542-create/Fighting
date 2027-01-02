import { P } from '../theme/palette';
import { ARENA } from '../config/layout';
import type { PowerTileState } from '../render25d/territoryTiles';
import { CELLS, GRID_COLS, GRID_ROWS, cellAt, nearestCell, traceCells } from './boardGeometry';
import { clamp, type Rng } from './rng';

export interface ToxicPool {
  id: number;
  side: number;
  x: number;
  y: number;
  radius: number;
  life: number;
  maxLife: number;
  bleedAccum: number;
}

export interface ClaimOpts {
  /** Armor points granted to tiles captured by this claim (Shield). */
  armor?: number;
  /** Break armor without flipping (armor absorbs the hit). */
  ignoreArmor?: boolean;
}

/** Inward Lock-In hold after t=80s, in seconds. Constant: no late-match shortcut. */
export const LOCK_HOLD_SECONDS = 8.0;

/**
 * Territory-Lock 18x26 square conquest board (468 cells). Supports 1v1 (top/bottom split)
 * and 1v1v1 (3 x 120-degree sectors). Tiles are owned by a side index 0..2.
 *  - `armor`: 0..2 hits required to flip an armored cell.
 *  - `infected`: 1 when a tile carries active Poison contagion.
 */
export class TerritoryGrid {
  readonly cols = GRID_COLS;
  readonly rows = GRID_ROWS;
  readonly total = GRID_COLS * GRID_ROWS;
  readonly tileW = ARENA.w / GRID_COLS;
  readonly tileH = ARENA.h / GRID_ROWS;

  readonly owners: Uint8Array;
  readonly flipGlow:string[]=[];
  readonly armor: Uint8Array;
  readonly infected: Uint8Array;
  readonly locked: Uint8Array;
  /** Locked tiles that belong to no side (neutral arena shrink walls). */
  readonly neutral: Uint8Array;
  readonly heldSince: Float64Array;
  readonly cells = CELLS;
  lockedCounts: number[] = [0, 0, 0, 0];
  lockActive = false;
  time = 0;
  flipsThisStep = 0;
  counts: number[] = [0, 0, 0, 0];

  powerTiles: PowerTileState[] = [];
  toxicPools: ToxicPool[] = [];
  sideCount = 2;
  armoredSides=new Set<number>();
  armorCracks: number[]=[];
  /** A contested cell may be held until the occupant exits through a friendly edge. */
  claimGuard?: (idx:number, side:number, opts:ClaimOpts)=>boolean;
  onFlip?: (idx:number, prev:number, side:number)=>void;
  readonly previousOwner=new Int8Array(this.total).fill(-1);
  readonly changedAt=new Float64Array(this.total).fill(-Infinity);
  readonly cutSince=new Float64Array(this.total).fill(-1);
  readonly cutBy=new Int8Array(this.total).fill(-1);
  readonly cutKind=new Uint8Array(this.total);
  readonly cutDue=new Float64Array(this.total).fill(-1);
  /** Next neutral outer-ring shrink lock time; shrink warn set previews it 4s early. */
  shrinkAt = Infinity;
  readonly shrinkWarnSet = new Set<number>();
  private activeMinCol = 0; private activeMaxCol = 0;
  private activeMinRow = 0; private activeMaxRow = 0;
  private nextLockWave=0;
  private nextLockScan=0;
  private nextPoolId = 1;

  constructor(_trackFlips = true) {
    this.owners = new Uint8Array(this.total);
    this.armor = new Uint8Array(this.total);
    this.infected = new Uint8Array(this.total);
    this.locked = new Uint8Array(this.total);
    this.neutral = new Uint8Array(this.total);
    this.heldSince = new Float64Array(this.total);
    this.reset(2);
  }

  reset(sideCount = this.sideCount): void {
    this.sideCount = sideCount;
    this.locked.fill(0); this.neutral.fill(0); this.heldSince.fill(0); this.previousOwner.fill(-1); this.changedAt.fill(-Infinity); this.cutSince.fill(-1); this.cutBy.fill(-1); this.cutKind.fill(0); this.cutDue.fill(-1); this.nextLockWave=0; this.nextLockScan=0;
    this.lockedCounts = [0, 0, 0, 0]; this.lockActive = false; this.time = 0; this.flipsThisStep = 0;
    this.activeMinCol = 0; this.activeMaxCol = this.cols - 1;
    this.activeMinRow = 0; this.activeMaxRow = this.rows - 1;
    this.shrinkWarnSet.clear();
    // First ring telegraphs at t=10s (4s), seals at t=14s, then every 5s.
    this.shrinkAt = this.cols > 18 || this.rows > 26 ? 14 : Infinity;
    const c = Array<number>(sideCount).fill(0);
    const cx = this.cols / 2;
    const cy = this.rows / 2;
    for (let r = 0; r < this.rows; r++) {
      for (let col = 0; col < this.cols; col++) {
        const idx = r * this.cols + col;
        let owner = 0;
        if(sideCount===4){
          owner=(r>=cy?2:0)+(col>=cx?1:0);
        }else if (sideCount === 3) {
          // Three 120-degree sectors radiating from the arena center.
          // Side 0 = top sector, side 1 = bottom-right, side 2 = bottom-left.
          const ang = Math.atan2((r + 0.5 - cy) * 0.82, col + 0.5 - cx); // -PI..PI, top = -PI/2
          const shifted = (ang + Math.PI * 2.5) % (Math.PI * 2); // top sector centered on PI*1.5
          owner = Math.min(2, Math.floor((shifted / (Math.PI * 2)) * 3));
        } else {
          owner = r < this.rows / 2 ? 0 : 1;
        }
        this.owners[idx] = owner;
        this.armor[idx] = 0;
        this.infected[idx] = 0;
        c[owner]++;
      }
    }
    if(sideCount===3){
      // Equal angular quantiles, with connected sectors and exactly 156 cells each.
      const order=CELLS.map((_,i)=>i).sort((a,b)=>{
        const angle=(i:number)=>((Math.atan2(CELLS[i].center.y-ARENA.y-ARENA.h/2,CELLS[i].center.x-ARENA.x-ARENA.w/2)+Math.PI*2.5)%(Math.PI*2));
        return angle(a)-angle(b);
      });
      c.fill(0);
      order.forEach((i,j)=>{const owner=Math.floor(j*3/this.total);this.owners[i]=owner;c[owner]++;});
    }
    this.counts = c;
    this.powerTiles = [];
    this.toxicPools = [];
  }

  get openCols(){return this.activeMaxCol-this.activeMinCol+1;}
  get openRows(){return this.activeMaxRow-this.activeMinRow+1;}
  get playable(){
    return (this.activeMaxCol-this.activeMinCol+1)*(this.activeMaxRow-this.activeMinRow+1);
  }

  pct(side: number): number {
    return ((this.counts[side] ?? 0) / this.playable) * 100;
  }

  frac(side: number): number {
    return (this.counts[side] ?? 0) / this.playable;
  }

  /**
   * Territory pressure: the more ground a side holds, the harder its attacks
   * push (1.0 at a fair share, 0.7 when nearly wiped out, 1.3 when dominant).
   * Applied to the reach of every claim so a cornered pocket collapses
   * naturally instead of holding a perfect 50/50 grind forever.
   */
  momentum(side: number): number {
    const share = (this.counts[side] ?? 0) / this.total;
    const rel = share * this.sideCount; // 1 at fair share
    return Math.min(1.45, Math.max(0.55, 0.55 + 0.5 * rel));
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

  inGrid(col: number, row: number): boolean {
    return col >= 0 && col < this.cols && row >= 0 && row < this.rows;
  }

  /** Owner of the tile under a world point, or -1 when outside the arena. */
  ownerAtPoint(wx: number, wy: number): number {
    const idx = cellAt(wx, wy);
    return idx < 0 ? -1 : this.owners[idx];
  }

  ownerAt(col: number, row: number): number {
    if (!this.inGrid(col, row)) return -1;
    return this.owners[row * this.cols + col];
  }

  /**
   * Core tile claim with armor handling.
   * Returns 'flip' when captured, 'armor' when absorbed by armor, 'none' otherwise.
   */
  tryClaim(idx: number, side: number, opts: ClaimOpts = {}): 'flip' | 'armor' | 'pending' | 'none' {
    if (idx < 0 || idx >= this.total) return 'none';
    const prev = this.owners[idx];
    if (prev === side || this.locked[idx]) return 'none';
    if (this.armor[idx] > 1 && !opts.ignoreArmor) {
      this.armor[idx]--;
      this.armorCracks.push(idx);
      return 'armor';
    }
    if(this.claimGuard && !this.claimGuard(idx,side,opts))return 'pending';
    this.flipGlow[idx]=P.WARM_PAPER;this.previousOwner[idx]=prev; this.changedAt[idx]=this.time;
    this.clearCut(idx);
    this.owners[idx] = side;
    this.heldSince[idx] = this.time;
    this.flipsThisStep++;
    this.armor[idx] = opts.armor ?? (this.armoredSides.has(side)?2:0);
    this.infected[idx] = 0;
    this.counts[prev] = Math.max(0, (this.counts[prev] ?? 0) - 1);
    this.counts[side] = (this.counts[side] ?? 0) + 1;
    this.onFlip?.(idx,prev,side);
    return 'flip';
  }

  setOwner(col: number, row: number, side: number): boolean {
    if (!this.inGrid(col, row)) return false;
    return this.tryClaim(row*this.cols+col,side)==='flip';
  }

  /** Mark an enemy tile as infected by poison. Returns true when newly infected. */
  infect(idx: number, sourceSide: number): boolean {
    if (idx < 0 || idx >= this.total) return false;
    if (this.owners[idx] === sourceSide || this.locked[idx]) return false;
    if (this.infected[idx]) return false;
    this.infected[idx] = sourceSide + 1;
    return true;
  }

  /** Flip enemy tiles inside a world-space circle. `armor: 3` marks infected-source tiles. */
  claimCircle(wx: number, wy: number, radius: number, side: number, opts: ClaimOpts & { hits?: { armor: number; x: number; y: number }[] } = {}): number {
    // Radius is the exact fighter power, not territory-dependent.
    const minC = Math.max(0, Math.floor((wx - radius - ARENA.x) / this.tileW)-1);
    const maxC = Math.min(this.cols - 1, Math.floor((wx + radius - ARENA.x) / this.tileW)+1);
    const minR = Math.max(0, Math.floor((wy - radius - ARENA.y) / this.tileH)-1);
    const maxR = Math.min(this.rows - 1, Math.floor((wy + radius - ARENA.y) / this.tileH)+1);
    const r2 = radius * radius;
    let flipped = 0;
    for (let r = minR; r <= maxR; r++) {
      for (let c = minC; c <= maxC; c++) {
        const p=CELLS[r*this.cols+c].center;
        if ((p.x-wx)**2+(p.y-wy)**2 > r2) continue;
        const res = this.tryClaim(r * this.cols + c, side, opts);
        if (res === 'flip') flipped++;
        else if (res === 'armor') opts.hits?.push({ armor: 1, x: this.tileCenterX(c), y: this.tileCenterY(r) });
      }
    }
    return flipped;
  }

  /** Flip tiles inside a grid-aligned square centered on (col,row): half = 0 -> 1x1, 1 -> 3x3 ... */
  claimSquare(col: number, row: number, half: number, side: number, opts: ClaimOpts = {}): number {
    const span = Math.floor(half);
    let flipped = 0;
    for (let r = Math.max(0,row - span); r <= Math.min(this.rows-1,row + span); r++) {
      for (let c = Math.max(0,col - span); c <= Math.min(this.cols-1,col + span); c++) {
        if (!this.inGrid(c, r)) continue;
        if (this.tryClaim(r * this.cols + c, side, opts) === 'flip') flipped++;
      }
    }
    return flipped;
  }

  claimRect(x: number, y: number, w: number, h: number, side: number, opts: ClaimOpts = {}): number {
    const k = this.momentum(side);
    const cx = x + w / 2;
    const cy = y + h / 2;
    const sx = cx - (w * k) / 2;
    const sy = cy - (h * k) / 2;
    const sw = w * k;
    const sh = h * k;
    const c0 = Math.max(0, this.colAt(sx));
    const c1 = Math.min(this.cols - 1, this.colAt(sx + sw - 0.001));
    const r0 = Math.max(0, this.rowAt(sy));
    const r1 = Math.min(this.rows - 1, this.rowAt(sy + sh - 0.001));
    let flipped = 0;
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        if (this.tryClaim(r * this.cols + c, side, opts) === 'flip') flipped++;
      }
    }
    return flipped;
  }

  /** Supercover line between two world points with a tile half-width. */
  claimLine(x0: number, y0: number, x1: number, y1: number, halfWidth: number, side: number, opts: ClaimOpts = {}): number {
    const k = this.momentum(side);
    x1 = x0 + (x1 - x0) * k;
    y1 = y0 + (y1 - y0) * k;
    halfWidth = Math.max(0.6, halfWidth * k);
    const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / (this.tileW * 0.4)));
    const rTiles = Math.max(1, halfWidth);
    let flipped = 0;
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const px = x0 + (x1 - x0) * u;
      const py = y0 + (y1 - y0) * u;
      flipped += this.claimCircle(px, py, rTiles * this.tileW * 0.5, side, opts);
    }
    return flipped;
  }

  claimRing(cx: number, cy: number, innerR: number, outerR: number, side: number, opts: ClaimOpts = {}): number {
    const k = this.momentum(side);
    innerR *= k;
    outerR *= k;
    const minC = Math.max(0, Math.floor((cx - outerR - ARENA.x) / this.tileW));
    const maxC = Math.min(this.cols - 1, Math.floor((cx + outerR - ARENA.x) / this.tileW));
    const minR = Math.max(0, Math.floor((cy - outerR - ARENA.y) / this.tileH));
    const maxR = Math.min(this.rows - 1, Math.floor((cy + outerR - ARENA.y) / this.tileH));
    const o2 = outerR * outerR;
    const i2 = innerR * innerR;
    let flipped = 0;
    for (let r = minR; r <= maxR; r++) {
      for (let c = minC; c <= maxC; c++) {
        const dx = this.tileCenterX(c) - cx;
        const dy = this.tileCenterY(r) - cy;
        const d2 = dx * dx + dy * dy;
        if (d2 > o2 || d2 < i2) continue;
        if (this.tryClaim(r * this.cols + c, side, opts) === 'flip') flipped++;
      }
    }
    return flipped;
  }

  /**
   * Flip the `count` enemy tiles nearest to (wx, wy), anywhere on the board.
   * The yield never depends on frontier geometry: every point of power removes
   * exactly `count` (momentum-scaled) enemy tiles, so a small cornered pocket
   * collapses naturally instead of grinding.
   */
  /** Claim connected enemy cells outward from the impact. Count is power,
   * never attenuated; the finite board bounds work, not the counter. */
  claimNearestEnemy(wx: number, wy: number, maxRadiusTiles: number, count: number, side: number, opts: ClaimOpts = {}): number {
    const start = nearestCell(wx, wy);
    const seen = new Uint8Array(this.total);
    const queue = [start];
    seen[start] = 1;
    let flipped = 0, attempts = 0;
    for (let i=0; i<queue.length && attempts<count; i++) {
      const idx=queue[i];
      const p=CELLS[idx].center;
      if (maxRadiusTiles > 0 && Math.hypot(p.x-wx,p.y-wy)> (maxRadiusTiles+0.75)*Math.max(this.tileW,this.tileH)) continue;
      if(this.owners[idx]!==side && !this.locked[idx]) {
        const result=this.tryClaim(idx,side,opts);
        if(result!=='none')attempts++;
        if(result==='flip')flipped++;
      }
      for(const n of CELLS[idx].neighbors) {
        if(seen[n] || this.locked[n] || (this.owners[n]===side && idx!==start))continue;
        seen[n]=1; queue.push(n);
      }
    }
    return flipped;
  }

  claimRay(x: number,y: number,ex: number,ey: number,side: number,maxHits=Infinity,opts:ClaimOpts={}): number {
    let attempts=0, flipped=0;
    traceCells(x,y,ex,ey,(idx)=>{
      if(idx<0 || attempts>=maxHits)return false;
      const res=this.tryClaim(idx,side,opts);
      if(res!=='none')attempts++;
      if(res==='flip')flipped++;
      return true;
    });
    return flipped;
  }

  /** Graph traversal uses cardinal edges, never grid-diagonal guesses. */
  pocket(start:number, side:number, passableOnly=false, excluded=-1): Set<number> {
    const seen=new Set<number>();
    if(start<0 || this.neutral[start] || start===excluded || this.owners[start]!==side || (passableOnly && this.locked[start]))return seen;
    const queue=[start]; seen.add(start);
    for(let i=0;i<queue.length;i++)for(const n of CELLS[queue[i]].neighbors){
      if(this.neutral[n] || n===excluded || seen.has(n) || this.owners[n]!==side || (passableOnly && this.locked[n]))continue;
      queue.push(n);seen.add(n);
    }
    return seen;
  }

  passable(idx:number,side:number):boolean {
    return idx>=0 && this.owners[idx]===side && !this.locked[idx];
  }

  clearCut(idx:number):void {this.cutSince[idx]=-1;this.cutBy[idx]=-1;this.cutKind[idx]=0;this.cutDue[idx]=-1;}

  private shrinkRing(): number[] {
    const out: number[] = [];
    const c0 = this.activeMinCol, c1 = this.activeMaxCol, r0 = this.activeMinRow, r1 = this.activeMaxRow;
    for (let c = c0; c <= c1; c++) { out.push(r0 * this.cols + c); if (r1 !== r0) out.push(r1 * this.cols + c); }
    if(c1-c0+1>18)for (let r = r0 + 1; r < r1; r++) { out.push(r * this.cols + c0); if (c1 !== c0) out.push(r * this.cols + c1); }
    return out;
  }

  /** Early arena shrink: telegraph 4s, then neutralize one outer ring every 5s until 18x26. */
  updateShrink(time: number): number {
    if (!isFinite(this.shrinkAt) || time < this.shrinkAt - 4) return 0;
    if (time < this.shrinkAt - 1e-7) {
      if (this.shrinkWarnSet.size === 0) for (const i of this.shrinkRing()) if (!this.locked[i]) this.shrinkWarnSet.add(i);
      return 0;
    }
    let lockedNow = 0;
    for (const i of this.shrinkRing()) {
      if (this.locked[i]) continue;
      const side = this.owners[i];
      this.neutral[i] = 1; this.locked[i] = 1;
      this.armor[i] = 0; this.infected[i] = 0; this.clearCut(i);
      this.counts[side] = Math.max(0, (this.counts[side] ?? 0) - 1);
      this.heldSince[i] = time;
      lockedNow++;
    }
    if (this.activeMaxCol - this.activeMinCol + 1 > 18) { this.activeMinCol++; this.activeMaxCol--; }
    if (this.activeMaxRow - this.activeMinRow + 1 > 26) { this.activeMinRow++; this.activeMaxRow--; }
    this.shrinkWarnSet.clear();
    this.shrinkAt = this.activeMaxCol - this.activeMinCol + 1 > 18 || this.activeMaxRow - this.activeMinRow + 1 > 26
      ? time + 5 : Infinity;
    return lockedNow;
  }

  enableLock(time: number): void {
    this.lockActive=true;
    // Ownership age is continuous from the start; no locks before activation.
    this.nextLockWave=time;
  }

  /** Edge-first layers. Snapshot eligibility so an entire board cannot
   * become a solid wall in one tick. Engine vetoes unsafe occupied/cutoff cells. */
  updateLocks(time: number, canLock:(idx:number)=>boolean=()=>true): number {
    // Hard 4 Hz ceiling on lock scans, on top of the 8s ring hold.
    if(!this.lockActive || time+1e-7<this.nextLockWave || time+1e-7<this.nextLockScan)return 0;
    this.nextLockWave=time+LOCK_HOLD_SECONDS;
    this.nextLockScan=time+.25;
    const eligible:number[]=[];
    // Lock-In hold is a constant 8.0s per inward ring at every point of the match.
    const hold = LOCK_HOLD_SECONDS;
    for(let i=0;i<this.total;i++){
      if(this.locked[i] || this.cutKind[i] || time-this.heldSince[i]<hold-1e-7)continue;
      if(CELLS[i].edges.some(e=>e.neighbor<0 || (this.locked[e.neighbor] && this.owners[e.neighbor]===this.owners[i])))eligible.push(i);
    }
    let newly=0;
    for(const i of eligible){
      if(!canLock(i))continue;
      this.locked[i]=1; this.infected[i]=0;
      this.clearCut(i);
      this.lockedCounts[this.owners[i]]++; newly++;
    }
    return newly;
  }

  addToxicPool(side: number, x: number, y: number, radius: number, maxPools: number): void {
    this.toxicPools.push({ id: this.nextPoolId++, side, x, y, radius, life: 2.4, maxLife: 2.4, bleedAccum: 0 });
    while (this.toxicPools.length > maxPools) this.toxicPools.shift();
  }

  step(time: number, _rng: Rng, _poisonBleedRate: number): { spawnedPowerTile: PowerTileState | null } {
    for (let i = this.toxicPools.length - 1; i >= 0; i--) {
      const p = this.toxicPools[i];
      p.life -= 1 / 60;
      if (p.life <= 0) { this.toxicPools[i]=this.toxicPools[this.toxicPools.length-1]; this.toxicPools.pop(); }
    }
    void time;
    return { spawnedPowerTile: null };
  }

  triggerPowerTileNear(_wx: number, _wy: number, _radius: number, _side: number): { tile: PowerTileState; flipped: number } | null {
    return null;
  }

  /** Final blow: every tile becomes the winner's colour. */
  finalSweep(winnerSide: number): number {
    let flipped = 0;
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        if (this.setOwner(c, r, winnerSide)) flipped++;
      }
    }
    return flipped;
  }

  /* ---------------- Spatial queries ---------------- */

  /** Side with the most tiles other than `mySide` (-1 when none). */
  biggestEnemy(mySide: number): number {
    let best = -1;
    let bestN = 0;
    for (let s = 0; s < this.sideCount; s++) {
      if (s === mySide) continue;
      if (this.counts[s] > bestN) {
        bestN = this.counts[s];
        best = s;
      }
    }
    return best;
  }

  findDensestEnemyCluster(mySide: number, fallbackX: number, fallbackY: number): { x: number; y: number } {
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
            const o = this.owners[rr * this.cols + cc];
            if (o !== mySide && o < this.sideCount) score++;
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
    return { x: ARENA.x + (bestC + 0.5) * this.tileW, y: ARENA.y + (bestR + 0.5) * this.tileH };
  }

  findEnemyCentroid(mySide: number): { x: number; y: number; count: number } {
    let sx = 0;
    let sy = 0;
    let n = 0;
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const o = this.owners[r * this.cols + c];
        if (o === mySide || o >= this.sideCount) continue;
        sx += this.tileCenterX(c);
        sy += this.tileCenterY(r);
        n++;
      }
    }
    if (n === 0) return { x: 0, y: 0, count: 0 };
    return { x: sx / n, y: sy / n, count: n };
  }

  findBorderTarget(mySide: number, fromX: number, fromY: number, phaseAngle: number): { x: number; y: number } {
    const dirX = Math.cos(phaseAngle);
    const dirY = Math.sin(phaseAngle);
    let bestScore = -1e9;
    let bestX = ARENA.x + ARENA.w / 2;
    let bestY = ARENA.y + ARENA.h / 2;
    const isMine = (i: number): boolean => this.owners[i] === mySide;
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const idx = r * this.cols + c;
        const o = this.owners[idx];
        if (o === mySide || o >= this.sideCount) continue;
        // Frontline enemy tile: an enemy tile that touches at least one own tile.
        const touches = CELLS[idx].neighbors.some(isMine);
        if (!touches) continue;
        const tx = this.tileCenterX(c);
        const ty = this.tileCenterY(r);
        const d = Math.hypot(tx - fromX, ty - fromY);
        const forward = (tx - fromX) * dirX + (ty - fromY) * dirY;
        // Prefer the main enemy mass: count enemy tiles in the 5x5 around the candidate.
        // Isolated pockets (single bat-bitten tiles) score low so fighters stop chasing them.
        let mass = 0;
        for (let rr = Math.max(0, r - 2); rr <= Math.min(this.rows - 1, r + 2); rr++) {
          for (let cc = Math.max(0, c - 2); cc <= Math.min(this.cols - 1, c + 2); cc++) {
            const oo = this.owners[rr * this.cols + cc];
            if (oo !== mySide && oo < this.sideCount) mass++;
          }
        }
        const score = forward * 0.6 - Math.abs(d - 200) * 0.9 + mass * 16;
        if (score > bestScore) {
          bestScore = score;
          bestX = tx;
          bestY = ty;
        }
      }
    }
    return { x: bestX, y: bestY };
  }

  /** Nearest tile owned by `side`; used to walk a stranded body back home. */
  findNearestOwn(side: number, wx: number, wy: number): { x: number; y: number; found: boolean } {
    let bestD = Infinity;
    let bx = wx;
    let by = wy;
    let found = false;
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        if (this.owners[r * this.cols + c] !== side) continue;
        const {x:tx,y:ty} = CELLS[r*this.cols+c].center;
        const d = (tx - wx) * (tx - wx) + (ty - wy) * (ty - wy);
        if (d < bestD) {
          bestD = d;
          bx = tx;
          by = ty;
          found = true;
        }
      }
    }
    return { x: bx, y: by, found };
  }

  findEnemyCorner(mySide: number, slotIndex: number): { x: number; y: number } {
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
        const o = this.owners[r * this.cols + c];
        if (o !== mySide && o < this.sideCount) {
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
