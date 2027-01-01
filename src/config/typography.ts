import { P } from '../theme/palette';
/**
 * Font pairings and kinetic text styles.
 * Fonts are bundled with the APK and work offline.
 */
export const FONT = {
  display: "'Anton', Impact, system-ui, sans-serif",
  ui: "'Space Grotesk', 'Trebuchet MS', system-ui, sans-serif",
  mono: "'JetBrains Mono', ui-monospace, 'Courier New', monospace",
} as const;

export type FontRole = keyof typeof FONT;

/** Kinetic headline defaults: thick ink stroke + hard drop shadow. */
export const KINETIC = {
  stroke: P.DEEP_INK,
  shadow: P.DEEP_INK,
  strokeWidth: 8,
  shadowOffset: 5,
} as const;

export const FONT_LOAD_SPECS = [
  '400 96px "Anton"',
  '700 48px "Space Grotesk"',
  '600 32px "Space Grotesk"',
  '700 32px "JetBrains Mono"',
  '800 32px "JetBrains Mono"',
] as const;

/**
 * Wait for the three local font families to be ready for canvas drawing.
 * Resolves after a short timeout even on a slow device so the app never hangs.
 */
export async function ensureFontsLoaded(timeoutMs = 6000): Promise<boolean> {
  if (typeof document === 'undefined' || !('fonts' in document)) return false;
  const loads = FONT_LOAD_SPECS.map((spec) => document.fonts.load(spec).catch(() => []));
  const timeout = new Promise<'timeout'>((resolve) => setTimeout(() => resolve('timeout'), timeoutMs));
  const result = await Promise.race([Promise.all(loads), timeout]);
  if (result === 'timeout') return false;
  try {
    await Promise.race([document.fonts.ready, timeout]);
  } catch {
    // ignore
  }
  return document.fonts.check('400 96px "Anton"');
}
