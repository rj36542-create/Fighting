import { DT } from '../config/layout';
import type { DirectorPhase } from '../director/hudOverlays';
import { Director, type DirectorResult } from '../director/timeline';
import { isArenaTheme, isChaosRuleId } from '../fighters/chaosRules';
import { getFighter, getStarterFallback, loadCustomFightersFromData } from '../fighters/registry';
import type { ArenaTheme, ChaosRuleId } from '../fighters/types';
import { fetchLeaderboardData, normalizeLeaderboard, type LeaderboardData, type MatchResultSummary } from '../state/leaderboard';

/**
 * Deterministic frame-stepping export API (File 04).
 * The page is opened at 1080×1920 with ?mode=director&export=1&a=…&b=…&chaos=…&seed=…
 * and `window.__arenaExport.stepAndCapture()` is called once per 1/60s frame.
 * Frames are raw canvas PNGs (base64), audio is the offline-rendered WAV, and
 * the Node exporter pipes both into FFmpeg at exactly 60 fps.
 */

export interface ExportMeta {
  matchId: string;
  title: string;
  fighterA: string;
  fighterB: string;
  chaos: ChaosRuleId;
  seed: number;
  arenaTheme: ArenaTheme;
  winnerId: string;
  loserId: string;
  totalDuration: number;
  frames: number;
  koAt: number;
  facts: DirectorResult['facts'];
  result: MatchResultSummary;
  leaderboardAfter: LeaderboardData;
  /** Ready-to-write contents for exports/<match_id>_script.txt */
  scriptPlain: string;
  /** Ready-to-write JSON for exports/<match_id>_script.json */
  scriptJsonText: string;
  ttsText: string;
  sections: DirectorResult['script']['sections'];
  summary: {
    duration: number;
    hits: [number, number];
    overtimeTriggered: boolean;
    overtimeTime: number | null;
    crateWinnerSide: number | null;
    crateWinAuto: boolean;
    crateWinBoth: boolean;
    crateBuff: string | null;
    suddenDeath: boolean;
    damageScale: number;
    wallSlams: [number, number];
    parries: number;
    lowestHp: [number, number];
    clutchSide: number | null;
    clutchHp: number | null;
    finished: boolean;
    timedOut: boolean;
    koTime: number | null;
  };
}

export type ExportStepResult =
  | {
      done: false;
      frame: number;
      phase: DirectorPhase;
      timelineT: number;
      png: string;
      bannerKind: string | null;
      bannerAge: number | null;
      koAt: number | null;
    }
  | { done: true; meta: ExportMeta };

export interface ArenaExportApi {
  readonly ready: true;
  readonly matchId: string;
  boot(): { a: string; b: string; chaos: ChaosRuleId; seed: number; arena: ArenaTheme };
  /** Advance exactly 1/60s, render, and return the frame as base64 PNG (or JPEG at q=0.95 for fast batch runs). */
  stepAndCapture(format?: 'png' | 'jpeg'): ExportStepResult;
  /** Offline-rendered 48 kHz stereo WAV of every logged SFX cue (base64). */
  audioWavBase64(): string;
  /** QA helper: fast-forward to a timeline second without PNG capture, then render. */
  skipTo(timelineT: number): {
    phase: DirectorPhase;
    timelineT: number;
    frame: number;
    koAt: number | null;
    bannerKind: string | null;
    bannerAge: number | null;
  };
  /** QA helper: PNG of the current canvas (base64, no data: prefix). */
  capturePng(): string;
  /** Present once the outro finished. */
  meta(): ExportMeta | null;
}

declare global {
  interface Window {
    __arenaExport?: ArenaExportApi;
  }
}

const PNG_PREFIX = 'data:image/png;base64,';

export async function startExportSession(canvas: HTMLCanvasElement, params: URLSearchParams): Promise<ArenaExportApi> {
  // Fonts must be ready before frame 1 so every glyph is shaped with Lilita One / Space Grotesk / JetBrains Mono.
  await loadCustomFightersFromData();
  const leaderboard = normalizeLeaderboard(await fetchLeaderboardData());

  const aId = params.get('a') ?? 'sword';
  const bId = params.get('b') ?? 'clone';
  const defA = getFighter(aId) ?? getFighter('sword') ?? getStarterFallback();
  const defB = getFighter(bId) ?? getFighter('clone') ?? getStarterFallback();
  const chaosRaw = params.get('chaos') ?? 'standard';
  const chaos: ChaosRuleId = isChaosRuleId(chaosRaw) ? chaosRaw : 'standard';
  const seedParsed = Number.parseInt(params.get('seed') ?? '42', 10);
  const seed = Number.isFinite(seedParsed) && seedParsed > 0 ? seedParsed : 42;
  const arenaRaw = params.get('arena') ?? '';
  const arena: ArenaTheme | undefined = isArenaTheme(arenaRaw) ? arenaRaw : undefined;

  const director = new Director({ defA, defB,defC:getFighter(params.get('c')??''),defD:getFighter(params.get('d')??''), chaos, arena, seed, leaderboard });
  if (params.get('safe') === '1') director.debugShowSafe = true;

  canvas.width = 1080;
  canvas.height = 1920;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  const buildMeta = (): ExportMeta => {
    const res = director.result;
    if (!res) throw new Error('Export meta requested before the match finished');
    const script = res.script;
    const s = res.summary;
    const scriptJson = {
      matchId: script.matchId,
      title: script.title,
      header: script.header,
      totalDuration: script.totalDuration,
      sections: script.sections,
      ttsText: script.ttsText,
      plain: script.plain,
      meta: script.meta,
    };
    return {
      matchId: res.matchId,
      title: script.title,
      fighterA: defA.id,
      fighterB: defB.id,
      chaos: res.chaos,
      seed: res.seed,
      arenaTheme: res.arenaTheme,
      winnerId: res.winnerId,
      loserId: res.loserId,
      totalDuration: res.totalDuration,
      frames: director.frame,
      koAt: res.facts.koT,
      facts: res.facts,
      result: res.result,
      leaderboardAfter: res.leaderboardAfter,
      scriptPlain: script.plain,
      scriptJsonText: JSON.stringify(scriptJson, null, 2),
      ttsText: script.ttsText,
      sections: script.sections,
      summary: {
        duration: s.duration,
        hits: s.hits,
        overtimeTriggered: s.overtimeTriggered,
        overtimeTime: s.overtimeTime,
        crateWinnerSide: s.crateWinnerSide,
        crateWinAuto: s.crateWinAuto,
        crateWinBoth: s.crateWinBoth,
        crateBuff: s.crateBuff,
        suddenDeath: s.suddenDeath,
        damageScale: s.damageScale,
        wallSlams: s.wallSlams,
        parries: s.parries,
        lowestHp: s.lowestHp,
        clutchSide: s.clutchSide,
        clutchHp: s.clutchHp,
        finished: s.finished,
        timedOut: s.timedOut,
        koTime: s.koTime,
      },
    };
  };

  const api: ArenaExportApi = {
    ready: true,
    matchId: `${defA.id}_vs_${defB.id}`,
    boot() {
      return { a: defA.id, b: defB.id, chaos, seed, arena: director.arenaTheme };
    },
    stepAndCapture(format: 'png' | 'jpeg' = 'png'): ExportStepResult {
      if (director.phase === 'finished') {
        return { done: true, meta: buildMeta() };
      }
      director.stepFrame(DT);
      director.render(ctx);
      const mime = format === 'jpeg' ? 'image/jpeg' : 'image/png';
      const url = format === 'jpeg' ? canvas.toDataURL(mime, 0.95) : canvas.toDataURL(mime);
      const prefix = `data:${mime};base64,`;
      const png = url.startsWith(prefix) ? url.slice(prefix.length) : url;
      const active = director.banners.filter((b) => director.timelineT >= b.startT && director.timelineT - b.startT < b.duration);
      const last = active[active.length - 1];
      return {
        done: false,
        frame: director.frame,
        phase: director.phase,
        timelineT: director.timelineT,
        png,
        bannerKind: last?.kind ?? null,
        bannerAge: last ? director.timelineT - last.startT : null,
        koAt: director.koAt > 0 ? director.koAt : null,
      };
    },
    audioWavBase64(): string {
      return director.renderAudioWavBase64();
    },
    skipTo(target: number): {
      phase: DirectorPhase;
      timelineT: number;
      frame: number;
      koAt: number | null;
      bannerKind: string | null;
      bannerAge: number | null;
    } {
      while (director.phase !== 'finished' && director.timelineT + 1e-9 < target) {
        director.stepFrame(DT);
      }
      director.render(ctx);
      const active = director.banners.filter((b) => director.timelineT >= b.startT && director.timelineT - b.startT < b.duration);
      const last = active[active.length - 1];
      return {
        phase: director.phase,
        timelineT: director.timelineT,
        frame: director.frame,
        koAt: director.koAt > 0 ? director.koAt : null,
        bannerKind: last?.kind ?? null,
        bannerAge: last ? director.timelineT - last.startT : null,
      };
    },
    capturePng(): string {
      const url = canvas.toDataURL('image/png');
      return url.startsWith(PNG_PREFIX) ? url.slice(PNG_PREFIX.length) : url;
    },
    meta(): ExportMeta | null {
      return director.result ? buildMeta() : null;
    },
  };

  window.__arenaExport = api;
  return api;
}
