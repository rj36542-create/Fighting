/**
 * Monetization stub (File 04).
 *
 * Rewarded Video placements:
 *   - 'unlock_chaos'  → unlock one of the advanced Chaos Rules in the Sandbox
 *   - 'custom_slot'   → +1 saved Custom Fighter slot
 * Banner placement:
 *   - 'leaderboard'   → optional banner slot above the ladder
 *
 * Web / stub mode simulates the ad experience locally and persists rewards in
 * localStorage. When AdMob keys are ready, swap the bodies of `showRewarded`
 * and `showBanner` with `@capacitor-community/admob` calls — the rest of the
 * app only talks to this interface.
 */

export type RewardedPlacement = 'unlock_chaos' | 'custom_slot';
export type BannerPlacement = 'leaderboard' | 'home';

export interface AdReward {
  kind: 'chaos_rule' | 'custom_slot';
  value?: string;
}

export interface RewardedResult {
  completed: boolean;
  reward: AdReward | null;
}

export interface AdService {
  readonly provider: 'stub';
  readonly isStub: boolean;
  isRewardedReady(placement: RewardedPlacement): boolean;
  /** Shows a rewarded video; resolves after the user finished watching. */
  showRewarded(placement: RewardedPlacement, opts?: { chaosRule?: string }): Promise<RewardedResult>;
  /** Banner availability for a placement (stub: always available). */
  hasBanner(placement: BannerPlacement): boolean;
  /** Ad unit id placeholder for the native AdMob setup. */
  bannerUnitId(placement: BannerPlacement): string;
  rewardedUnitId(placement: RewardedPlacement): string;
  // Unlock state (persisted).
  unlockedChaos(): string[];
  bonusSlots(): number;
  isChaosUnlocked(id: string): boolean;
  grantReward(reward: AdReward): void;
}

const STORAGE_KEY = 'arena_chaos_ads_v1';
const SIMULATED_WATCH_MS = 1500;

export const DEFAULT_UNLOCKED_CHAOS: readonly string[] = ['standard', 'speed_doubles', 'shrinking_lava'];
export const BASE_CUSTOM_SLOTS = 2;
export const MAX_CUSTOM_SLOTS = 8;

interface AdState {
  unlockedChaos: string[];
  bonusSlots: number;
}

class StubAdService implements AdService {
  readonly provider = 'stub' as const;
  readonly isStub = true;
  private state: AdState;

  constructor() {
    this.state = this.load();
  }

  private load(): AdState {
    const base: AdState = { unlockedChaos: [...DEFAULT_UNLOCKED_CHAOS], bonusSlots: 0 };
    try {
      if (typeof localStorage === 'undefined') return base;
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return base;
      const parsed = JSON.parse(raw) as Partial<AdState>;
      const merged = new Set<string>([...DEFAULT_UNLOCKED_CHAOS, ...(Array.isArray(parsed.unlockedChaos) ? parsed.unlockedChaos : [])]);
      return {
        unlockedChaos: [...merged],
        bonusSlots: Math.max(0, Math.min(MAX_CUSTOM_SLOTS - BASE_CUSTOM_SLOTS, Math.round(parsed.bonusSlots ?? 0))),
      };
    } catch {
      return base;
    }
  }

  private save(): void {
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
    } catch {
      // ignore storage errors
    }
  }

  isRewardedReady(_placement: RewardedPlacement): boolean {
    // Stub is always ready; native AdMob would check the SDK's load state.
    return true;
  }

  showRewarded(placement: RewardedPlacement, opts?: { chaosRule?: string }): Promise<RewardedResult> {
    // Native swap: RewardedAd.prepareShow({ adId: this.rewardedUnitId(placement) }) → AdMob.showRewardVideoAd().
    const reward: AdReward = placement === 'unlock_chaos' ? { kind: 'chaos_rule', value: opts?.chaosRule } : { kind: 'custom_slot' };
    return new Promise((resolve) => {
      setTimeout(() => {
        this.grantReward(reward);
        resolve({ completed: true, reward });
      }, SIMULATED_WATCH_MS);
    });
  }

  hasBanner(_placement: BannerPlacement): boolean {
    return true;
  }

  bannerUnitId(placement: BannerPlacement): string {
    return `ca-banner-stub-${placement}`;
  }

  rewardedUnitId(placement: RewardedPlacement): string {
    return `ca-rewarded-stub-${placement}`;
  }

  unlockedChaos(): string[] {
    return [...this.state.unlockedChaos];
  }

  bonusSlots(): number {
    return this.state.bonusSlots;
  }

  isChaosUnlocked(id: string): boolean {
    return this.state.unlockedChaos.includes(id);
  }

  grantReward(reward: AdReward): void {
    if (reward.kind === 'chaos_rule' && reward.value && !this.state.unlockedChaos.includes(reward.value)) {
      this.state.unlockedChaos.push(reward.value);
    } else if (reward.kind === 'custom_slot') {
      this.state.bonusSlots = Math.min(MAX_CUSTOM_SLOTS - BASE_CUSTOM_SLOTS, this.state.bonusSlots + 1);
    }
    this.save();
  }
}

export const adService: AdService = new StubAdService();
