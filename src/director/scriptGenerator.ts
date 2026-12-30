import { getFighter } from '../fighters/registry';
import { getPowerBuff, type ChaosRuleId, type FighterDef } from '../fighters/types';
import type { MatchSummary } from '../physics/engine';
import type { LeaderboardData, MatchResultSummary, RankedEntry } from '../state/leaderboard';
import { rankedEntries } from '../state/leaderboard';

/**
 * Per-match Shorts voiceover script generator (File 03).
 * Every line is built from what actually happened in the seeded physics
 * match: real hit counts, real overtime / crate events, real lowest HP and
 * the real leaderboard movement. The output is ready to paste into Chatterbox.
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
  /** Video timeline second of the knockout. */
  koT: number;
  /** Engine fight clock at the knockout. */
  koEngineTime: number;
  /** Video time when the leaderboard overlay slides in (ko + 1.2s). */
  outroStart: number;
  /** Full video length (intro + fight + KO slow-mo + outro). */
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

function titleCase(text: string): string {
  return text
    .toLowerCase()
    .split(/\s+/)
    .map((w) => (w ? w.charAt(0).toUpperCase() + w.slice(1) : w))
    .join(' ');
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
  const streakLine = streak > 0 ? `${defA.name} is on a ${streak}-fight win streak` : `${defA.name} is chasing a win streak`;
  const introText = `${streakLine}—so today I threw him against ${defB.name}, who ${defB.powerLine}. Choose who wins before the bell!`;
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
  const earlyEnd = summary.overtimeTriggered
    ? facts.crateT ?? facts.fightStart + 30
    : Math.min(facts.koT - 1, Math.max(facts.fightStart + 1, facts.koT - 5));
  const earlyText = `Right off the bell, ${firstHitName} lands first blood and starts scaling ${statLabel}. ${otherName} is bouncing fast off the walls trying to find an angle...`;
  const early: ScriptSection = {
    key: 'early',
    tag: 'EARLY CLASH',
    start: facts.fightStart,
    end: Math.max(facts.fightStart + 1, earlyEnd),
    text: earlyText,
  };

  const sections: ScriptSection[] = [intro, early];
  const nextAfterEarly = early.end;
  /** End of the overtime section (start of the climax section when present). */
  let overtimeEnd: number | null = null;

  // --- OVERTIME / MYSTERY POWER DROP (only if it actually triggered) --
  if (summary.overtimeTriggered && summary.crateBuff) {
    const buffDef = getPowerBuff(summary.crateBuff);
    const powerName = titleCase(buffDef.name);
    let who: string;
    let verb: string;
    if (summary.crateWinnerSide === null) {
      who = 'Both fighters';
      verb = 'grab';
    } else {
      who = summary.crateWinnerSide === 0 ? defA.name : defB.name;
      verb = summary.crateWinAuto ? 'gets' : 'grabs';
    }
    const autoLine = summary.crateWinAuto && summary.crateWinnerSide !== null ? ' on the auto-grant' : '';
    const overtimeText = `Thirty seconds in and nobody's dropping—so the arena just dropped a Mystery Power Crate! ${who} ${verb} ${powerName}${autoLine} and the damage goes insane!`;
    const start = Math.min(facts.crateT ?? facts.fightStart + 30, Math.max(facts.fightStart, facts.koT - 0.5));
    // Leave at least a one-second climax beat at the end of the fight.
    const span = Math.max(0, facts.koT - start);
    const otSpan = span < 2 ? span * 0.6 : Math.max(1, Math.min(span - 1, 3));
    const rawEnd = facts.suddenT && facts.suddenT > start && facts.suddenT < start + otSpan ? facts.suddenT : start + otSpan;
    const end = Math.max(start, Math.min(rawEnd, facts.koT));
    overtimeEnd = end;
    sections.push({ key: 'overtime', tag: 'OVERTIME POWER DROP', start, end, text: overtimeText });
  }

  // --- CLIMAX / COMEBACK ----------------------------------------------
  const winnerSide: 0 | 1 = summary.winnerSide ?? (result.winnerId === defA.id ? 0 : 1);
  const winnerLow = Math.max(1, Math.round(summary.lowestHp[winnerSide]));
  const loserLow = Math.max(1, Math.round(summary.lowestHp[1 - winnerSide]));
  const useWinnerLow = winnerLow <= 20 || winnerLow <= loserLow;
  const lowWho = useWinnerLow ? summary.winnerName : summary.loserName;
  const lowHp = useWinnerLow ? winnerLow : loserLow;
  const suddenLead = summary.suddenDeath ? 'Sudden Death hits—the walls close in and damage goes through the roof! ' : '';
  const clutchLead = summary.clutchSide !== null ? 'ONE HP CLUTCH! ' : '';
  const climaxText = `${suddenLead}${clutchLead}Wait—${lowWho} is down to ${lowHp} HP! One more tap and it's over—NO WAY, ${summary.winnerName} lands a massive combo and shatters ${summary.loserName}!`;
  const climaxStart = Math.max(facts.fightStart, overtimeEnd ?? nextAfterEarly);
  sections.push({
    key: 'climax',
    tag: 'CLIMAX / COMEBACK',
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
  const seasonLead = result.seasonReset ? `That's the last fight of Season ${result.seasonBefore} — ` : '';
  const outroText = `${seasonLead}${summary.winnerName} climbs to rank #${result.winnerRankAfter} on the leaderboard, with ${remainingCount} fighters still standing—and ${nextLabel} is up next. Want YOUR fighter in the arena? Drop a name and one power in the comments—top comment fights next!`;
  sections.push({
    key: 'outro',
    tag: 'OUTRO / LEADERBOARD + COMMENT HOOK',
    start: Math.max(facts.outroStart, facts.koT + 1.2),
    end: Math.max(facts.totalDuration, facts.outroStart + 1.2),
    text: outroText,
  });

  // --- Formatting -------------------------------------------------------
  const totalDuration = facts.totalDuration;
  const title = `${defA.name} vs ${defB.name}`;
  const header = [
    'ARENA CHAOS — SHORTS VOICEOVER SCRIPT',
    `Match: ${title} · Chaos: ${chaos} · Seed ${seed}`,
    `Video: ${formatScriptClock(totalDuration)} (${totalDuration.toFixed(1)}s = intro ${facts.fightStart.toFixed(1)}s + fight ${Math.max(0, facts.koT - facts.fightStart).toFixed(1)}s + KO slow-mo 1.2s + outro 6.5s)`,
    `Result: ${summary.winnerName} wins in ${facts.koEngineTime.toFixed(1)}s · hits ${summary.hits[0]}–${summary.hits[1]} · rank #${result.winnerRankBefore} → #${result.winnerRankAfter} (${result.rankUp ? 'RANK UP' : `+${result.winnerDelta} RP`})`,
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
      overtimeTriggered: summary.overtimeTriggered,
      crateBuff: summary.crateBuff,
      crateWinnerSide: summary.crateWinnerSide,
      crateWinAuto: summary.crateWinAuto,
      crateWinBoth: summary.crateWinBoth,
      suddenDeath: summary.suddenDeath,
      clutchSide: summary.clutchSide,
      clutchHp: summary.clutchHp,
      hits: summary.hits,
      wallSlams: summary.wallSlams,
      parries: summary.parries,
      lowestHp: summary.lowestHp,
      finalHp: summary.finalHp,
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
