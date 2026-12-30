import { getFighter, listAllFighters, listStarterFighters } from '../fighters/registry';
import type { FighterDef } from '../fighters/types';

/** Ranked ladder state: ratings, win/loss records, streaks and season queue. */

export const WIN_POINTS = 26;
export const LOSS_POINTS = 20;
export const MIN_RATING = 900;
export const LB_STORAGE_KEY = 'arena_chaos_leaderboard_v1';
export const DEFAULT_RATING = 1300;

export interface FighterRecord {
  wins: number;
  losses: number;
  streak: number;
}

export interface LeaderboardData {
  version: number;
  updatedAt: string;
  season?: number;
  ratings: Record<string, number>;
  records: Record<string, FighterRecord>;
  /** Fighters still waiting for a match this season. */
  remaining: string[];
}

export interface RankedEntry {
  rank: number;
  id: string;
  name: string;
  title: string;
  color: string;
  accent: string;
  rating: number;
  wins: number;
  losses: number;
  streak: number;
}

export interface MatchResultSummary {
  winnerId: string;
  loserId: string;
  winnerName: string;
  loserName: string;
  winnerRatingBefore: number;
  winnerRatingAfter: number;
  loserRatingBefore: number;
  loserRatingAfter: number;
  winnerDelta: number;
  loserDelta: number;
  winnerRankBefore: number;
  winnerRankAfter: number;
  loserRankBefore: number;
  loserRankAfter: number;
  rankUp: boolean;
  streakBefore: number;
  streakAfter: number;
  seasonBefore: number;
  seasonAfter: number;
  seasonReset: boolean;
  nextMatchup: [string, string] | null;
  remaining: string[];
}

const DEFAULT_RATINGS: Record<string, number> = {
  hammer: 1612,
  vampire: 1572,
  sword: 1556,
  laser: 1512,
  clone: 1486,
  shield: 1452,
  poison: 1422,
  boomerang: 1396,
  dagger: 1368,
  bow: 1335,
  magnet: 1304,
  wildcard: 1275,
};

export function starterIds(): string[] {
  return listStarterFighters().map((d) => d.id);
}

export function cloneLeaderboard(data: LeaderboardData): LeaderboardData {
  const ratings: Record<string, number> = {};
  const records: Record<string, FighterRecord> = {};
  for (const [id, r] of Object.entries(data.ratings)) ratings[id] = r;
  for (const [id, r] of Object.entries(data.records)) records[id] = { ...r };
  return {
    version: data.version ?? 1,
    updatedAt: data.updatedAt,
    season: data.season ?? 1,
    ratings,
    records,
    remaining: [...data.remaining],
  };
}

export function defaultLeaderboard(): LeaderboardData {
  const records: Record<string, FighterRecord> = {};
  for (const id of Object.keys(DEFAULT_RATINGS)) records[id] = { wins: 0, losses: 0, streak: 0 };
  return {
    version: 1,
    updatedAt: '2026-12-30T00:00:00.000Z',
    season: 1,
    ratings: { ...DEFAULT_RATINGS },
    records,
    remaining: starterIds(),
  };
}

function fighterIdsAvailable(): string[] {
  return listAllFighters().map((d) => d.id);
}

/** Fill in any missing fighters, drop unknown ids from `remaining`, and keep shapes valid. */
export function normalizeLeaderboard(raw: Partial<LeaderboardData> | null | undefined): LeaderboardData {
  const base = defaultLeaderboard();
  const out = cloneLeaderboard(base);
  if (!raw || typeof raw !== 'object') return out;
  out.version = raw.version ?? 1;
  out.updatedAt = raw.updatedAt ?? base.updatedAt;
  out.season = raw.season ?? 1;
  if (raw.ratings && typeof raw.ratings === 'object') {
    for (const [id, rating] of Object.entries(raw.ratings)) {
      if (typeof rating === 'number' && Number.isFinite(rating)) out.ratings[id] = Math.round(rating);
    }
  }
  for (const id of fighterIdsAvailable()) {
    if (out.ratings[id] === undefined) out.ratings[id] = DEFAULT_RATING;
    if (!out.records[id]) out.records[id] = { wins: 0, losses: 0, streak: 0 };
  }
  if (raw.records && typeof raw.records === 'object') {
    for (const [id, rec] of Object.entries(raw.records)) {
      if (!rec) continue;
      out.records[id] = {
        wins: Math.max(0, Math.round(rec.wins ?? 0)),
        losses: Math.max(0, Math.round(rec.losses ?? 0)),
        streak: Math.max(0, Math.round(rec.streak ?? 0)),
      };
    }
  }
  const known = new Set(fighterIdsAvailable());
  if (Array.isArray(raw.remaining)) {
    const seen = new Set<string>();
    out.remaining = raw.remaining.filter((id) => {
      if (typeof id !== 'string' || !known.has(id) || seen.has(id)) return false;
      seen.add(id);
      return true;
    });
  }
  return out;
}

/** Fetch the committed data/leaderboard.json (falls back to defaults offline). */
export async function fetchLeaderboardData(): Promise<LeaderboardData> {
  try {
    const res = await fetch('data/leaderboard.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const raw = (await res.json()) as Partial<LeaderboardData>;
    return normalizeLeaderboard(raw);
  } catch {
    return defaultLeaderboard();
  }
}

export function loadLeaderboardFromStorage(): LeaderboardData {
  try {
    if (typeof localStorage === 'undefined') return defaultLeaderboard();
    const raw = localStorage.getItem(LB_STORAGE_KEY);
    if (!raw) return defaultLeaderboard();
    return normalizeLeaderboard(JSON.parse(raw) as Partial<LeaderboardData>);
  } catch {
    return defaultLeaderboard();
  }
}

export function saveLeaderboardToStorage(data: LeaderboardData): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(LB_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Storage may be unavailable (private mode); the in-memory ladder still works.
  }
}

export function clearStoredLeaderboard(): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.removeItem(LB_STORAGE_KEY);
  } catch {
    // ignore
  }
}

/** Ranked table sorted by rating desc, then wins desc, then name. */
export function rankedEntries(data: LeaderboardData): RankedEntry[] {
  const ids = new Set<string>([...Object.keys(data.ratings), ...Object.keys(data.records)]);
  const list: RankedEntry[] = [];
  for (const id of ids) {
    const def = getFighter(id);
    const rating = data.ratings[id];
    const rec = data.records[id] ?? { wins: 0, losses: 0, streak: 0 };
    if (rating === undefined && !def) continue;
    list.push({
      rank: 0,
      id,
      name: def ? def.name : id.toUpperCase(),
      title: def ? def.title : 'Challenger',
      color: def ? def.color : '#9aa4b5',
      accent: def ? def.accent : '#e2e8f0',
      rating: rating ?? DEFAULT_RATING,
      wins: rec.wins,
      losses: rec.losses,
      streak: rec.streak,
    });
  }
  list.sort((a, b) => b.rating - a.rating || b.wins - a.wins || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  list.forEach((e, i) => {
    e.rank = i + 1;
  });
  return list;
}

export function rankMap(data: LeaderboardData): Record<string, number> {
  const map: Record<string, number> = {};
  for (const e of rankedEntries(data)) map[e.id] = e.rank;
  return map;
}

export function rankOf(data: LeaderboardData, id: string): number | null {
  const e = rankedEntries(data).find((r) => r.id === id);
  return e ? e.rank : null;
}

function nextFromRemaining(remaining: string[]): [string, string] | null {
  const ready = remaining.filter((id) => !!getFighter(id));
  if (ready.length >= 2) return [ready[0], ready[1]];
  const starters = starterIds();
  for (const a of starters) {
    for (const b of starters) {
      if (a !== b) return [a, b];
    }
  }
  return null;
}

/** The next ranked fight: first two fighters in the season queue. */
export function nextMatchup(data: LeaderboardData): [string, string] | null {
  return nextFromRemaining(data.remaining);
}

/**
 * Apply a finished ranked match:
 *  - winner +26 rating, streak +1; loser −20 rating (min 900), streak resets.
 *  - both are removed from `remaining`; when fewer than two fighters remain,
 *    a new season starts and the full roster requeues.
 */
export function applyMatchResult(
  data: LeaderboardData,
  winnerId: string,
  loserId: string,
  nowIso: string = new Date().toISOString(),
): { data: LeaderboardData; summary: MatchResultSummary } {
  const before = rankedEntries(data);
  const beforeRank = new Map(before.map((e) => [e.id, e.rank]));
  const next = cloneLeaderboard(data);

  const ensure = (id: string): void => {
    if (next.ratings[id] === undefined) next.ratings[id] = DEFAULT_RATING;
    if (!next.records[id]) next.records[id] = { wins: 0, losses: 0, streak: 0 };
  };
  ensure(winnerId);
  ensure(loserId);

  const winnerRatingBefore = next.ratings[winnerId];
  const loserRatingBefore = next.ratings[loserId];
  const streakBefore = next.records[winnerId].streak;

  next.ratings[winnerId] = winnerRatingBefore + WIN_POINTS;
  next.ratings[loserId] = Math.max(MIN_RATING, loserRatingBefore - LOSS_POINTS);
  const wRec = next.records[winnerId];
  next.records[winnerId] = { wins: wRec.wins + 1, losses: wRec.losses, streak: wRec.streak + 1 };
  const lRec = next.records[loserId];
  next.records[loserId] = { wins: lRec.wins, losses: lRec.losses + 1, streak: 0 };

  const winnerRatingAfter = next.ratings[winnerId];
  const loserRatingAfter = next.ratings[loserId];
  const streakAfter = next.records[winnerId].streak;

  const seasonBefore = next.season ?? 1;
  let remaining = next.remaining.filter((id) => id !== winnerId && id !== loserId);
  let seasonReset = false;
  let seasonAfter = seasonBefore;
  if (remaining.length < 2) {
    seasonReset = true;
    seasonAfter = seasonBefore + 1;
    const roster = listAllFighters()
      .map((d: FighterDef) => d.id)
      .filter((id) => next.ratings[id] !== undefined);
    remaining = roster.length >= 2 ? roster : starterIds();
  }
  next.remaining = remaining;
  next.season = seasonAfter;
  next.updatedAt = nowIso;

  const after = rankedEntries(next);
  const afterRank = new Map(after.map((e) => [e.id, e.rank]));
  const wRankBefore = beforeRank.get(winnerId) ?? before.length + 1;
  const wRankAfter = afterRank.get(winnerId) ?? after.length;
  const lRankBefore = beforeRank.get(loserId) ?? before.length + 1;
  const lRankAfter = afterRank.get(loserId) ?? after.length;

  const summary: MatchResultSummary = {
    winnerId,
    loserId,
    winnerName: getFighter(winnerId)?.name ?? winnerId.toUpperCase(),
    loserName: getFighter(loserId)?.name ?? loserId.toUpperCase(),
    winnerRatingBefore,
    winnerRatingAfter,
    loserRatingBefore,
    loserRatingAfter,
    winnerDelta: winnerRatingAfter - winnerRatingBefore,
    loserDelta: loserRatingAfter - loserRatingBefore,
    winnerRankBefore: wRankBefore,
    winnerRankAfter: wRankAfter,
    loserRankBefore: lRankBefore,
    loserRankAfter: lRankAfter,
    rankUp: wRankAfter < wRankBefore,
    streakBefore,
    streakAfter,
    seasonBefore,
    seasonAfter,
    seasonReset,
    nextMatchup: nextFromRemaining(remaining),
    remaining: [...remaining],
  };

  return { data: next, summary };
}

/** "SWORD (1545)" style helper used in the sandbox picker. */
export function describeFighterRating(data: LeaderboardData, id: string): string {
  const r = data.ratings[id];
  return r === undefined ? 'UNRANKED' : String(r);
}
