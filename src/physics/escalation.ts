import { DT } from '../config/layout';
import type { PowerBuffId } from '../fighters/types';
import type { Rng } from './rng';

/**
 * Escalation rules (File 02):
 *  - 30.0s: "30s OVERTIME — MYSTERY POWER DROP!" crate falls into the arena.
 *  - 55.0s: Sudden Death — walls close inward at 6 px/s and all damage scales
 *    by +50% every 10 seconds.
 */

export const OVERTIME_AT = 30.0;
export const SUDDEN_DEATH_AT = 55.0;
export const CRATE_AUTO_GRANT_AFTER = 8.0;
export const SUDDEN_DEATH_WALL_SPEED = 6; // px/s
export const SUDDEN_DEATH_SCALE_STEP = 1.5;
export const SUDDEN_DEATH_SCALE_INTERVAL = 10.0;
export const MAX_WALL_SHRINK = 300;

export interface CrateState {
  x: number;
  y: number;
  radius: number;
  active: boolean;
  age: number;
  spawnT: number;
  buff: PowerBuffId;
  collectedBy: number | null;
  auto: boolean;
  both: boolean;
}

/** Host callbacks the engine implements for the escalation rules. */
export interface EscalationHost {
  time: number;
  rng: Rng;
  spawnCrate(): void;
  /** Trailing side by primary HP fraction; null when exactly tied. */
  trailingSide(): 0 | 1 | null;
  grantCrate(side: 0 | 1 | null, auto: boolean, both: boolean): void;
  onSuddenDeath(): void;
  onDamageScale(scale: number): void;
  onCrateExpire(): void;
}

export class Escalation {
  overtimeTriggered = false;
  overtimeTime: number | null = null;
  crateSpawned = false;
  suddenDeath = false;
  suddenDeathTime: number | null = null;
  damageScale = 1;
  wallShrink = 0;
  private nextScaleAt = SUDDEN_DEATH_AT + SUDDEN_DEATH_SCALE_INTERVAL;

  /** Current arena wall inset in px (0 until Sudden Death). */
  get wallInset(): number {
    return this.wallShrink;
  }

  update(host: EscalationHost, crate: CrateState | null): void {
    const t = host.time;

    // 30s Mystery Power Drop
    if (!this.overtimeTriggered && t >= OVERTIME_AT) {
      this.overtimeTriggered = true;
      this.overtimeTime = OVERTIME_AT;
      if (!this.crateSpawned) host.spawnCrate();
    }

    // Crate lifetime + trailing-fighter fallback grant.
    if (crate && crate.active) {
      crate.age += DT;
      if (crate.age >= CRATE_AUTO_GRANT_AFTER) {
        const trailing = host.trailingSide();
        if (trailing === null) {
          host.grantCrate(null, true, true);
        } else {
          host.grantCrate(trailing, true, false);
        }
      }
    }

    // 55s Sudden Death
    if (!this.suddenDeath && t >= SUDDEN_DEATH_AT) {
      this.suddenDeath = true;
      this.suddenDeathTime = SUDDEN_DEATH_AT;
      this.damageScale = SUDDEN_DEATH_SCALE_STEP;
      this.nextScaleAt = SUDDEN_DEATH_AT + SUDDEN_DEATH_SCALE_INTERVAL;
      host.onSuddenDeath();
    }

    if (this.suddenDeath) {
      this.wallShrink = Math.min(MAX_WALL_SHRINK, SUDDEN_DEATH_WALL_SPEED * (t - SUDDEN_DEATH_AT));
      if (t >= this.nextScaleAt) {
        this.damageScale *= SUDDEN_DEATH_SCALE_STEP;
        this.nextScaleAt += SUDDEN_DEATH_SCALE_INTERVAL;
        host.onDamageScale(this.damageScale);
      }
    }
  }

  /** Mark the 30s drop as handled when the player manually drops a crate. */
  markManualCrate(time: number): void {
    if (!this.overtimeTriggered) {
      this.overtimeTriggered = true;
      this.overtimeTime = time;
    }
  }
}
