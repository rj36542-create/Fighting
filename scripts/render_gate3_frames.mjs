/**
 * Gate 3 visual evidence renderer.
 *
 * Command (dev server already running at http://127.0.0.1:3000/):
 *   LD_LIBRARY_PATH=/tmp/pwlibs/usr/lib/x86_64-linux-gnu:/tmp/pwlibs/lib/x86_64-linux-gnu \
 *   FONTCONFIG_FILE=/tmp/pwlibs/fonts.conf \
 *   CHROMIUM_PATH="$HOME/.cache/ms-playwright/chromium-1260/chrome-linux64/chrome" \
 *   node scripts/render_gate3_frames.mjs
 *
 * Every file is a 1280x720 PNG. Battle frames are real headless-browser
 * screenshots of the running app (director QA hook, deterministic timeline,
 * seed 25, sword vs dagger, standard chaos, paused on the requested frame).
 * Seed 25 is used because this match lasts past the 60s lock-in frame.
 * The t=2 tile close-up renders the same deterministic match at the virtual
 * 1080x1920 resolution and crops the middle 1080x607.5 band to 1280x720.
 */
import { mkdir, readdir, unlink, stat } from 'node:fs/promises';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const URL = process.env.QA_URL || 'http://127.0.0.1:3000/';
const DIR = 'exports/gate3';
const VIEW = { width: 1280, height: 720 };
const SEED = 25;
const MATCH = `mode=director&a=sword&b=dagger&chaos=standard&seed=${SEED}`;

await mkdir(DIR, { recursive: true });
for (const name of await readdir(DIR)) {
  if (name.endsWith('.png')) await unlink(`${DIR}/${name}`);
}

const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});
const context = await browser.newContext({ viewport: VIEW, deviceScaleFactor: 1 });
const errors = [];

async function openMatch(params, label) {
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(`${label}: ${e.message}`));
  await page.goto(`${URL}?${MATCH}&${params}`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__QA__, null, { timeout: 30000 });
  await page.waitForTimeout(350);
  return page;
}

async function shotMatch(ff, name, label, extra = {}) {
  const page = await openMatch(`ff=${ff}&pause=1&qa=1`, label);
  const qa = await page.evaluate(() => window.__QA__);
  await page.screenshot({ path: `${DIR}/${name}`, type: 'png' });
  await page.close();
  console.log(`${name} ff=${ff} ${JSON.stringify({ ...qa, ...extra })}`);
  return qa;
}

/** Find the deterministic timeline time where the engine fight clock first
 * reaches each requested target (engine time excludes intro and hitstop). */
async function timelineForTimes(times) {
  const page = await context.newPage();
  await page.goto(URL, { waitUntil: 'load' });
  const res = await page.evaluate(async (targets) => {
    const { Director } = await import('/src/director/timeline.ts');
    const { getFighter } = await import('/src/fighters/registry.ts');
    const lb = await import('/src/state/leaderboard.ts');
    const d = new Director({
      defA: getFighter('sword'), defB: getFighter('dagger'),
      seed: 25, chaos: 'standard', leaderboard: lb.defaultLeaderboard(),
    });
    const out = {};
    const DT = 1 / 60;
    for (let i = 0; i < 6000 && d.phase !== 'finished'; i++) {
      d.stepFrame(DT);
      if (d.phase !== 'fight') continue;
      for (const t of targets) {
        if (out[t] == null && d.engine.time >= t) {
          out[t] = { timelineT: d.timelineT, engineTime: d.engine.time };
        }
      }
      if (targets.every((t) => out[t] != null)) break;
    }
    return out;
  }, times);
  await page.close();
  return res;
}

try {
  const targets = [10, 28, 30.5, 60];
  const hits = await timelineForTimes(targets);
  for (const t of targets) {
    if (!hits[t]) throw new Error(`no fight frame for t=${t}`);
  }
  console.log(`timeline targets ${JSON.stringify(hits)}`);
  // Locate the scheduled KO and complete one real match so the Leaderboard
  // screen has a genuine saved result (no hand-written records).
  const probe = await openMatch('ff=200&pause=1&qa=1', 'probe');
  const probeQa = await pageQa(probe);
  await probe.close();
  if (probeQa.koAt == null) throw new Error('KO time was not found');
  console.log(`probe ${JSON.stringify(probeQa)}`);

  await shotMatch(1.6, 'intro.png', 'intro');
  for (const [t, name] of [[10, 't10.png'], [28, 't28.png'], [30.5, 't30.5.png'], [60, 't60.png']]) {
    const h = hits[t];
    await shotMatch(h.timelineT + 0.001, name, `t${t}`, { engineTime: h.engineTime });
  }
  // Probe koAt is the start of outro; KO slow-mo lasts 2.2s. Capture +0.34s
  // into the KO shatter so the knockout beat is unambiguous.
  await shotMatch(probeQa.koAt - 2.2 + 0.34, 'knockout.png', 'knockout');

  // Leaderboard: the completed probe match saved a real sword-vs-dagger result.
  const lb = await context.newPage();
  lb.on('pageerror', (e) => errors.push(`leaderboard: ${e.message}`));
  await lb.goto(URL, { waitUntil: 'load' });
  await lb.locator('.fb-name').first().waitFor({ timeout: 30000 });
  await lb.locator('button', { hasText: 'LEADERBOARD' }).first().click();
  await lb.locator('.lb-row').first().waitFor({ timeout: 10000 });
  await lb.waitForTimeout(900);
  await lb.screenshot({ path: `${DIR}/leaderboard.png`, type: 'png' });
  console.log(`leaderboard rows=${await lb.locator('.lb-row').count()}`);
  await lb.close();

  // t=2 full-res tile close-up: deterministic match rendered at 1080x1920,
  // then the middle 1080x607.5 band is scaled to 1280x720 with no smoothing.
  const close = await context.newPage();
  close.on('pageerror', (e) => errors.push(`closeup: ${e.message}`));
  await close.goto(URL, { waitUntil: 'load' });
  const closeData = await close.evaluate(async () => {
    const { Director } = await import('/src/director/timeline.ts');
    const { getFighter } = await import('/src/fighters/registry.ts');
    const lb = await import('/src/state/leaderboard.ts');
    const d = new Director({
      defA: getFighter('sword'), defB: getFighter('dagger'),
      seed: 25, chaos: 'standard', leaderboard: lb.defaultLeaderboard(),
    });
    while (d.phase !== 'fight') d.stepFrame(1 / 60);
    let guard = 0;
    while (d.engine.time < 2 - 1e-9 && d.phase === 'fight' && guard++ < 1000) d.stepFrame(1 / 60);
    const src = document.createElement('canvas');
    src.width = 1080; src.height = 1920;
    d.render(src.getContext('2d'));
    const out = document.createElement('canvas');
    out.width = 1280; out.height = 720;
    const o = out.getContext('2d', { alpha: false });
    o.imageSmoothingEnabled = false;
    const sh = 1080 * 720 / 1280, sy = (1920 - sh) / 2;
    o.drawImage(src, 0, sy, 1080, sh, 0, 0, 1280, 720);
    return { t: d.engine.time, url: out.toDataURL('image/png') };
  });
  const { writeFile } = await import('node:fs/promises');
  await writeFile(`${DIR}/t2-tile-closeup.png`, Buffer.from(closeData.url.split(',')[1], 'base64'));
  console.log(`t2-tile-closeup engineTime=${closeData.t.toFixed(4)}`);
  await close.close();

  if (errors.length) throw new Error(`page errors: ${errors.join(' | ')}`);
} finally {
  await browser.close();
}

for (const name of (await readdir(DIR)).filter((n) => n.endsWith('.png')).sort()) {
  const { size } = await stat(`${DIR}/${name}`);
  console.log(`${DIR}/${name} ${size} bytes`);
}

async function pageQa(page) {
  return page.evaluate(() => window.__QA__);
}
