import { getFighter } from '../fighters/registry';
import { type ChaosRuleId, type FighterDef } from '../fighters/types';
import type { MatchSummary } from '../physics/engine';
import type { LeaderboardData, MatchResultSummary, RankedEntry } from '../state/leaderboard';
import { rankedEntries } from '../state/leaderboard';

/**
 * Per-match Shorts voiceover script generator.
 * Every line is built from what actually happened in the seeded physics
 * match: territory conquest flips, 5-second power doubling, and leaderboard movement.
 */

export interface ScriptFacts {
  /** Video timeline second when live physics starts (4.0). */
  fightStart: number;
  /** Video timeline second of the first counted hit. */
  firstHitT: number | null;
  /** Video timeline second when the Mystery Power Crate appeared. */
  crateT: number | null;
  /** Video timeline second of the 1 HP clutch callout. */
  clutchT: number | null;
  /** Video timeline second of Sudden Death. */
  suddenT: number | null;
  /** Video timeline second of the knockout / 100% conquest. */
  koT: number;
  /** Engine fight clock at the conquest. */
  koEngineTime: number;
  /** Video time when the leaderboard overlay slides in (ko + 2.2s). */
  outroStart: number;
  /** Full video length (intro + fight + victory slow-mo + outro). */
  totalDuration: number;
}

export type ScriptSectionKey = 'intro' | 'early' | 'overtime' | 'climax' | 'outro';

export interface ScriptSection {
  key: ScriptSectionKey;
  /** Template tag, e.g. "INTRO HOOK". */
  tag: string;
  start: number;
  end: number;
  text: string;
}

export interface MatchScript {
  matchId: string;
  title: string;
  header: string;
  totalDuration: number;
  sections: ScriptSection[];
  /** Clean spoken text (all sections, no timestamps) for Chatterbox TTS. */
  ttsText: string;
  /** Formatted .txt file contents with [m:ss–m:ss | TAG] headers. */
  plain: string;
  meta: Record<string, unknown>;
}

export function formatScriptClock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

export function makeMatchId(defA: FighterDef, defB: FighterDef, seed: number, suffix = ''): string {
  const base = `${defA.id}_vs_${defB.id}_s${seed}`;
  return suffix ? `${base}_${suffix}` : base;
}

export interface BuildScriptArgs {
  defA: FighterDef;
  defB: FighterDef;
  chaos: ChaosRuleId;
  seed: number;
  summary: MatchSummary;
  facts: ScriptFacts;
  leaderboardBefore: LeaderboardData;
  leaderboardAfter: LeaderboardData;
  result: MatchResultSummary;
  matchId?: string;
  extraLabel?: string;
}

export function buildMatchScript(args: BuildScriptArgs): MatchScript {
  const { defA, defB, chaos, seed, summary, facts, leaderboardBefore, leaderboardAfter, result } = args;
  const matchId = args.matchId ?? makeMatchId(defA, defB, seed, args.extraLabel);

  // --- INTRO HOOK -----------------------------------------------------
  const recA = leaderboardBefore.records[defA.id];
  const streak = recA?.streak ?? 0;
  const streakLine = streak > 0 ? `${defA.name} is riding a ${streak}-win streak` : `${defA.name} wants a statement win`;
  const introText = `${streakLine}—facing ${defB.name} in a 50-50 Territory War where every fighter's power doubles every five seconds! Pick your side before the bell!`;
  const intro: ScriptSection = {
    key: 'intro',
    tag: 'INTRO HOOK',
    start: 0,
    end: facts.fightStart,
    text: introText,
  };

  // --- EARLY CLASH ----------------------------------------------------
  const firstHitName = summary.firstHitName || defA.name;
  const statLabel = summary.firstHitScaleLabel || defA.scaling.label;
  let otherName = defB.name;
  if (summary.firstHitSide === 0) otherName = defB.name;
  else if (summary.firstHitSide === 1) otherName = defA.name;
  else otherName = summary.loserName || defB.name;
  const earlyEnd = summary.maxMultiplier >= 4
    ? Math.min(facts.koT - 1, facts.fightStart + Math.max(5, Math.min(10, (facts.koT - facts.fightStart) * 0.45)))
    : Math.min(facts.koT - 0.8, Math.max(facts.fightStart + 1, facts.koT - 3));
  const earlyText = `Right off the bell, ${firstHitName} carves out early tiles and scales ${statLabel}, while ${otherName} runs their signature path across the border!`;
  const early: ScriptSection = {
    key: 'early',
    tag: 'EARLY CONQUEST',
    start: facts.fightStart,
    end: Math.max(facts.fightStart + 1, earlyEnd),
    text: earlyText,
  };

  const sections: ScriptSection[] = [intro, early];
  const nextAfterEarly = early.end;
  let doubleEnd: number | null = null;

  // --- 5-SECOND DOUBLING SURGE ----------------------------------------
  if (summary.maxMultiplier >= 2 && facts.koT - nextAfterEarly > 2) {
    const start = nextAfterEarly;
    const span = Math.max(1, facts.koT - start);
    const end = Math.min(facts.koT - 0.8, start + span * 0.55);
    doubleEnd = end;
    const surgeText = `Five-second doubling kicks in—every fighter's real weapons and projectiles double, all the way to ${summary.maxMultiplier}x! More blades, more hammers, more shots cut across the arena!`;
    sections.push({ key: 'overtime', tag: `${summary.maxMultiplier}X POWER SURGE`, start, end, text: surgeText });
  }

  // --- CLIMAX / 100% TAKEOVER -----------------------------------------
  const winnerSide: 0 | 1 = summary.winnerSide ?? (result.winnerId === defA.id ? 0 : 1);
  const lowPct = Math.round(summary.lowestTerritoryPct[winnerSide]);
  const comebackLead = summary.comebackWinner ? `Wait—${summary.winnerName} dipped down to ${lowPct}% territory, NO WAY—` : '';
  const suddenLead = summary.suddenDeath ? 'Sudden Death walls squeeze the board—' : '';
  const climaxText = `${suddenLead}${comebackLead}${summary.winnerName} explodes across the board at ${summary.maxMultiplier}x power and sweeps to ONE HUNDRED PERCENT territory conquest!`;
  const climaxStart = Math.max(facts.fightStart, doubleEnd ?? nextAfterEarly);
  sections.push({
    key: 'climax',
    tag: '100% CONQUEST',
    start: Math.min(climaxStart, facts.koT),
    end: facts.koT,
    text: climaxText,
  });

  // --- OUTRO / LEADERBOARD + COMMENT HOOK -----------------------------
  const ranksAfter = new Map(rankedEntries(leaderboardAfter).map((r: RankedEntry) => [r.id, r]));
  let nextLabel = 'a brand-new season opener';
  if (result.nextMatchup) {
    const [aId, bId] = result.nextMatchup;
    const a = getFighter(aId);
    const b = getFighter(bId);
    if (a && b) {
      const ra = ranksAfter.get(aId)?.rank;
      const rb = ranksAfter.get(bId)?.rank;
      nextLabel = `${ra ? `#${ra} ` : ''}${a.name} vs ${rb ? `#${rb} ` : ''}${b.name}`;
    }
  }
  const remainingCount = result.remaining.length;
  const seasonLead = result.seasonReset ? `That wraps Season ${result.seasonBefore} — ` : '';
  const outroText = `${seasonLead}${summary.winnerName} climbs to rank #${result.winnerRankAfter} on the leaderboard, with ${remainingCount} fighters still standing—and ${nextLabel} is up next. Drop a fighter name and power in the comments—top comment fights next!`;
  sections.push({
    key: 'outro',
    tag: 'OUTRO / LEADERBOARD + COMMENT HOOK',
    start: Math.max(facts.outroStart, facts.koT + 2.2),
    end: Math.max(facts.totalDuration, facts.outroStart + 2.2),
    text: outroText,
  });

  // --- Formatting -------------------------------------------------------
  const totalDuration = facts.totalDuration;
  const title = `${defA.name} vs ${defB.name}`;
  const header = [
    'ARENA CHAOS — SHORTS VOICEOVER SCRIPT',
    `Match: ${title} · Chaos: ${chaos} · Seed ${seed}`,
    `Video: ${formatScriptClock(totalDuration)} (${totalDuration.toFixed(1)}s = intro ${facts.fightStart.toFixed(1)}s + fight ${Math.max(0, facts.koT - facts.fightStart).toFixed(1)}s + victory 2.2s + outro 7.3s)`,
    `Result: ${summary.winnerName} 100% Territory Conquest in ${facts.koEngineTime.toFixed(1)}s · max ${summary.maxMultiplier}x · hits ${summary.hits[0]}–${summary.hits[1]} · rank #${result.winnerRankBefore} → #${result.winnerRankAfter} (${result.rankUp ? 'RANK UP' : `+${result.winnerDelta} RP`})`,
  ].join('\n');

  const body = sections
    .map((s) => `[${formatScriptClock(s.start)}–${formatScriptClock(s.end)} | ${s.tag}]\n"${s.text}"`)
    .join('\n\n');
  const plain = `${header}\n\n${body}\n`;
  const ttsText = sections.map((s) => s.text).join('\n\n');

  return {
    matchId,
    title,
    header,
    totalDuration,
    sections,
    ttsText,
    plain,
    meta: {
      matchId,
      fighterA: defA.id,
      fighterB: defB.id,
      fighterAName: defA.name,
      fighterBName: defB.name,
      chaos,
      seed,
      winnerId: result.winnerId,
      loserId: result.loserId,
      winnerName: summary.winnerName,
      durationEngine: summary.duration,
      totalDuration,
      maxMultiplier: summary.maxMultiplier,
      powerTilesClaimed: summary.powerTilesClaimed,
      lowestTerritoryPct: summary.lowestTerritoryPct,
      finalTerritoryPct: summary.finalTerritoryPct,
      suddenDeath: summary.suddenDeath,
      hits: summary.hits,
      wallSlams: summary.wallSlams,
      parries: summary.parries,
      winnerRankBefore: result.winnerRankBefore,
      winnerRankAfter: result.winnerRankAfter,
      winnerDelta: result.winnerDelta,
      loserDelta: result.loserDelta,
      rankUp: result.rankUp,
      streakAfter: result.streakAfter,
      seasonReset: result.seasonReset,
      nextMatchup: result.nextMatchup,
      remaining: result.remaining,
      facts,
      sections,
    },
  };
}
