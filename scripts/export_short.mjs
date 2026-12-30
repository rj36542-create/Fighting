#!/usr/bin/env node
/**
 * ARENA CHAOS — deterministic 1080×1920 @ 60 fps Shorts exporter (File 04).
 *
 * How it works:
 *  1. Serves the production build in dist/ from 127.0.0.1.
 *  2. Opens headless Chromium at 1080×1920 (deviceScaleFactor 1) on
 *     `?mode=director&export=1&a=…&b=…&chaos=…&seed=…`.
 *  3. Calls `window.__arenaExport.stepAndCapture()` once per exact 1/60 s frame
 *     and pipes the PNG frames into FFmpeg (libx264, yuv420p, CRF 18).
 *  4. Muxes the offline-rendered 48 kHz stereo SFX WAV (AAC 192k) and writes
 *     exports/<name>.mp4 plus exports/<name>_script.txt and _script.json.
 *
 * Usage:
 *   node scripts/export_short.mjs --fighterA=sword --fighterB=clone --chaos=shrinking_lava --seed=1234
 *   node scripts/export_short.mjs --batch --count=10 [--save-leaderboard] [--start-seed=2000]
 *
 * Options:
 *   --a / --fighterA, --b / --fighterB, --chaos, --seed, --arena, --name
 *   --keyframes           save exports/keyframes/{intro_card,fight_30s_drop,outro_leaderboard}.png
 *   --batch --count=N     ranked queue batch; every 3rd/4th slot prefers a Fan Fighter
 *   --save-leaderboard    write the evolved ladder back to data/leaderboard.json after a batch
 *   --start-index=K       offset into the batch matchup rotation
 *   --crf=18 --preset=veryfast
 */

import { createServer } from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { once } from 'node:events';
import { chromium } from 'playwright';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const DIST = join(ROOT, 'dist');
const EXPORTS = join(ROOT, 'exports');
const DATA_DIR = join(ROOT, 'data');
const STARTER_IDS = ['sword', 'dagger', 'hammer', 'bow', 'clone', 'shield', 'boomerang', 'laser', 'magnet', 'poison', 'vampire', 'wildcard'];
const CHAOS_ORDER = ['standard', 'speed_doubles', 'shrinking_lava', 'boss_vs_minis', 'weapon_swap', 'ricochet_madness'];

/* ----------------------------- arguments ----------------------------- */

function parseArgs(argv) {
  const out = { _: [] };
  for (const arg of argv) {
    if (!arg.startsWith('--')) {
      out._.push(arg);
      continue;
    }
    const eq = arg.indexOf('=');
    if (eq === -1) out[arg.slice(2)] = true;
    else out[arg.slice(2, eq)] = arg.slice(eq + 1);
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));
const batch = !!args.batch;
const count = Math.max(1, Number.parseInt(args.count ?? '10', 10) || 10);
const crf = String(args.crf ?? '18');
const preset = String(args.preset ?? 'veryfast');
const saveLeaderboard = !!args['save-leaderboard'];
const startIndex = Math.max(0, Number.parseInt(args['start-index'] ?? '0', 10) || 0);
const wantKeyframes = !!args.keyframes || !batch;
// Batch runs default to JPEG frames (q=0.95) — visually transparent after H.264 and ~3x faster
// than PNG encoding. Single runs stay lossless PNG; `--frames=png|jpeg` overrides either.
const useJpeg = String(args.frames ?? (batch ? 'jpeg' : 'png')) === 'jpeg';

/* ------------------------------ ffmpeg ------------------------------- */

function findFfmpeg() {
  const candidates = [process.env.FFMPEG_PATH, '/opt/freebuff/ffmpeg/bin/ffmpeg', '/usr/local/bin/ffmpeg', '/usr/bin/ffmpeg', 'ffmpeg'].filter(Boolean);
  for (const cand of candidates) {
    if (cand.includes('/') && !existsSync(cand)) continue;
    const probe = spawnSync(cand, ['-version'], { stdio: 'ignore' });
    if (probe.status === 0) return cand;
  }
  throw new Error('FFmpeg not found. Install ffmpeg or set FFMPEG_PATH.');
}

/* --------------------------- static server --------------------------- */

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
};

function startStaticServer(rootDir) {
  return new Promise((resolvePromise, reject) => {
    const server = createServer(async (req, res) => {
      try {
        const url = new URL(req.url, 'http://127.0.0.1');
        let pathname = decodeURIComponent(url.pathname);
        if (pathname === '/') pathname = '/index.html';
        const file = normalize(join(rootDir, pathname));
        if (!file.startsWith(rootDir) || !existsSync(file)) {
          res.statusCode = 404;
          res.end('not found');
          return;
        }
        const body = await readFile(file);
        res.statusCode = 200;
        res.setHeader('Content-Type', MIME[extname(file)] ?? 'application/octet-stream');
        res.setHeader('Cache-Control', 'no-store');
        res.end(body);
      } catch (err) {
        res.statusCode = 500;
        res.end(String(err));
      }
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      resolvePromise({ server, port: server.address().port });
    });
  });
}

/* --------------------- leaderboard helpers (batch) ------------------- */

function sortRatings(lb) {
  const ids = new Set([...Object.keys(lb.ratings ?? {}), ...Object.keys(lb.records ?? {})]);
  return [...ids]
    .map((id) => ({
      id,
      rating: lb.ratings?.[id] ?? 1300,
      wins: lb.records?.[id]?.wins ?? 0,
    }))
    .sort((a, b) => b.rating - a.rating || b.wins - a.wins || a.id.localeCompare(b.id));
}

function nextPair(lb, validIds) {
  const ready = (lb.remaining ?? []).filter((id) => validIds.has(id));
  if (ready.length >= 2) return [ready[0], ready[1]];
  for (const a of STARTER_IDS) {
    for (const b of STARTER_IDS) {
      if (a !== b) return [a, b];
    }
  }
  return ['sword', 'hammer'];
}

/* ------------------------------ exporter ----------------------------- */

async function exportJob(browser, baseUrl, ffmpegPath, job) {
  const t0 = Date.now();
  const context = await browser.newContext({
    viewport: { width: 1080, height: 1920 },
    deviceScaleFactor: 1,
    reducedMotion: 'no-preference',
  });
  const page = await context.newPage();
  page.on('pageerror', (err) => console.error(`[pageerror ${job.label}]`, err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') console.error(`[console ${job.label}]`, msg.text());
  });

  // Serve this job's exact ladder snapshot to the page (no extra files written).
  await page.route('**/data/leaderboard.json', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json; charset=utf-8', body: JSON.stringify(job.leaderboard) }),
  );

  const qs = new URLSearchParams({
    mode: 'director',
    export: '1',
    a: job.a,
    b: job.b,
    chaos: job.chaos,
    seed: String(job.seed),
  });
  if (job.arena) qs.set('arena', job.arena);
  await page.goto(`${baseUrl}/?${qs.toString()}`, { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => !!window.__arenaExport && window.__arenaExport.ready === true, null, { timeout: 60000 });

  const boot = await page.evaluate(() => window.__arenaExport.boot());
  const mp4Path = job.outPath;
  const wavPath = join(tmpdir(), `arena_chaos_${job.label}_${Date.now()}.wav`);
  await mkdir(dirname(mp4Path), { recursive: true });

  // Two-step mux keeps the image2pipe stream at full speed:
  //   pass 1: stream frames (PNG or JPEG) → silent H.264 file
  //   pass 2: remux video + WAV (copy video, encode AAC) → final MP4
  const tempVideo = join(tmpdir(), `arena_chaos_${job.label}_${Date.now()}_v.mp4`);
  const ffVideoArgs = [
    '-y',
    '-hide_banner',
    '-loglevel',
    'error',
    '-f',
    'image2pipe',
    '-vcodec',
    useJpeg ? 'mjpeg' : 'png',
    '-framerate',
    '60',
    '-i',
    '-',
    '-c:v',
    'libx264',
    '-preset',
    preset,
    '-crf',
    crf,
    '-pix_fmt',
    'yuv420p',
    '-r',
    '60',
    '-movflags',
    '+faststart',
    tempVideo,
  ];
  const ff = spawn(ffmpegPath, ffVideoArgs, { stdio: ['pipe', 'inherit', 'inherit'] });
  let ffError = null;
  ff.on('error', (err) => {
    ffError = err;
  });
  ff.stdin.on('error', (err) => {
    ffError = err;
  });
  const ffClose = new Promise((resolveClose) => {
    ff.on('close', (code) => resolveClose(code));
  });

  // Keyframe targets (single / --keyframes runs).
  const keyDir = join(EXPORTS, 'keyframes');
  if (wantKeyframes) await mkdir(keyDir, { recursive: true });
  const keyframes = { intro: false, drop: false, outro: false };
  let koAt = null;
  let step = null;
  let frames = 0;
  let bytes = 0;
  let lastLog = Date.now();

  for (;;) {
    if (ffError) throw ffError;
    step = await page.evaluate((fmt) => window.__arenaExport.stepAndCapture(fmt), useJpeg ? 'jpeg' : 'png');
    if (step.done) break;
    frames = step.frame;
    if (step.koAt !== null && step.koAt !== undefined) koAt = step.koAt;
    const buf = Buffer.from(step.png, 'base64');
    bytes += buf.length;

    if (wantKeyframes) {
      if (!keyframes.intro && step.timelineT >= 3.12) {
        keyframes.intro = true;
        await writeFile(join(keyDir, useJpeg ? 'intro_card.jpg' : 'intro_card.png'), buf);
      }
      if (!keyframes.drop && step.bannerKind === 'overtime' && (step.bannerAge ?? 0) >= 0.2) {
        keyframes.drop = true;
        await writeFile(join(keyDir, useJpeg ? 'fight_30s_drop.jpg' : 'fight_30s_drop.png'), buf);
      }
      if (!keyframes.outro && step.phase === 'outro' && koAt !== null && step.timelineT >= koAt + 1.2 + 3.2) {
        keyframes.outro = true;
        await writeFile(join(keyDir, useJpeg ? 'outro_leaderboard.jpg' : 'outro_leaderboard.png'), buf);
      }
    }

    if (!ff.stdin.write(buf)) await once(ff.stdin, 'drain');

    if (Date.now() - lastLog > 5000) {
      lastLog = Date.now();
      console.log(`[${job.label}] ${frames} frames · t=${step.timelineT.toFixed(1)}s · ${step.phase} · ${(bytes / 1e6).toFixed(0)} MB ${useJpeg ? 'jpg' : 'png'}`);
    }
  }
  if (ffError) throw ffError;
  ff.stdin.end();
  const videoCode = await ffClose;
  if (videoCode !== 0) throw new Error(`FFmpeg video pass exited with code ${videoCode}`);

  // Offline-rendered SFX soundtrack + metadata.
  const meta = step.meta;
  const wavB64 = await page.evaluate(() => window.__arenaExport.audioWavBase64());
  await writeFile(wavPath, Buffer.from(wavB64, 'base64'));

  const muxArgs = [
    '-y',
    '-hide_banner',
    '-loglevel',
    'error',
    '-i',
    tempVideo,
    '-i',
    wavPath,
    '-map',
    '0:v:0',
    '-map',
    '1:a:0',
    '-c:v',
    'copy',
    '-c:a',
    'aac',
    '-b:a',
    '192k',
    '-ar',
    '48000',
    '-ac',
    '2',
    // V2: normalise the offline SFX soundtrack to the Shorts target of about -16 LUFS.
    '-af',
    'loudnorm=I=-16:TP=-1.5:LRA=11',
    '-movflags',
    '+faststart',
    '-shortest',
    mp4Path,
  ];
  const mux = spawnSync(ffmpegPath, muxArgs, { encoding: 'utf8' });
  if (mux.status !== 0) throw new Error(`FFmpeg mux failed (${mux.status}): ${mux.stderr}`);

  // Scripts + metadata files.
  const scriptTxt = job.scriptBase ? `${job.scriptBase}_script.txt` : null;
  const scriptJson = job.scriptBase ? `${job.scriptBase}_script.json` : null;
  if (scriptTxt) await writeFile(scriptTxt, meta.scriptPlain, 'utf8');
  if (scriptJson) await writeFile(scriptJson, meta.scriptJsonText, 'utf8');

  await page.close();
  await context.close();
  await unlink(wavPath).catch(() => {});
  await unlink(tempVideo).catch(() => {});

  const expectedFrames = meta.frames;
  if (frames !== expectedFrames) throw new Error(`Frame mismatch: streamed ${frames}, meta says ${expectedFrames}`);
  const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
  console.log(
    `[export] ${job.label}: ${meta.winnerId.toUpperCase()} wins · fight ${meta.summary.duration.toFixed(1)}s · video ${meta.totalDuration.toFixed(2)}s (${frames} frames) · seed ${boot.seed} · ${meta.chaos} · ${elapsed}s`,
  );

  return {
    label: job.label,
    mp4: mp4Path,
    scriptTxt,
    scriptJson,
    keyframes: wantKeyframes ? Object.entries(keyframes).filter(([, ok]) => ok).map(([k]) => k) : [],
    meta,
    frames,
    koAt,
    pngBytes: bytes,
  };
}

/* -------------------------------- main ------------------------------- */

async function main() {
  if (!existsSync(join(DIST, 'index.html'))) {
    throw new Error('dist/index.html missing — run `npm run build` first');
  }
  const ffmpegPath = findFfmpeg();
  await mkdir(EXPORTS, { recursive: true });

  const customFile = JSON.parse(await readFile(join(DATA_DIR, 'custom_fighters.json'), 'utf8'));
  const customEntries = Array.isArray(customFile.fighters) ? customFile.fighters : [];
  const fanFighterIds = customEntries.map((f) => String(f.id || '').toLowerCase().replace(/[^a-z0-9_]/g, '_')).filter((id) => id && id !== 'wildcard');
  const validIds = new Set([...STARTER_IDS, ...customEntries.map((f) => String(f.id || '')), ...fanFighterIds]);
  const leaderboard0 = JSON.parse(await readFile(join(DATA_DIR, 'leaderboard.json'), 'utf8'));

  // On bare Linux containers (no /etc/fonts), Chromium's Skia needs a fontconfig
  // file so glyph fallback never aborts:  FONTCONFIG_FILE=/path/to/fonts.conf
  if (!process.env.FONTCONFIG_FILE && !existsSync('/etc/fonts/fonts.conf')) {
    console.warn('[export:short] /etc/fonts/fonts.conf is missing — if Chromium aborts with a SkFontMgr_FontConfigInterface error, set FONTCONFIG_FILE to a fonts.conf that points at fonts-dejavu-core.');
  }

  const { server, port } = await startStaticServer(DIST);
  const baseUrl = `http://127.0.0.1:${port}`;
  const browser = await chromium.launch({
    headless: true,
    args: ['--disable-dev-shm-usage', '--force-color-profile=srgb', '--hide-scrollbars'],
  });

  const results = [];
  let lb = leaderboard0;
  try {
    if (!batch) {
      const a = String(args.a ?? args.fighterA ?? 'sword');
      const b = String(args.b ?? args.fighterB ?? 'clone');
      const chaos = String(args.chaos ?? 'standard');
      const seed = Number.parseInt(args.seed ?? '42', 10) || 42;
      const arena = args.arena ? String(args.arena) : undefined;
      const name = String(args.name ?? `sample_${a}_vs_${b}`);
      const res = await exportJob(browser, baseUrl, ffmpegPath, {
        label: name,
        a,
        b,
        chaos,
        seed,
        arena,
        leaderboard: lb,
        outPath: join(EXPORTS, `${name}.mp4`),
        scriptBase: join(EXPORTS, name),
      });
      results.push(res);
    } else {
      const usedPairs = new Set();
      const startSeed = Number.parseInt(args['start-seed'] ?? '7000', 10) || 7000;
      for (let i = 0; i < count; i++) {
        const slot = startIndex + i;
        let [a, b] = nextPair(lb, validIds);
        const fanSlot = slot % 3 === 2 || slot % 4 === 3;
        if (fanSlot) {
          // Viewer-requested Fan Fighter slot: prefer real fan entries, else the WILDCARD slot.
          const fanId = fanFighterIds.length > 0 ? fanFighterIds[slot % fanFighterIds.length] : 'wildcard';
          if (slot % 4 === 3) {
            if (fanId !== a) b = fanId;
          } else if (fanId !== b) {
            a = fanId;
          }
          const key = [a, b].sort().join('|');
          if (a === b || usedPairs.has(key)) {
            // Avoid a repeat: fall back to the ladder queue pair for this slot.
            [a, b] = nextPair(lb, validIds);
          }
        }
        const chaos = CHAOS_ORDER[slot % CHAOS_ORDER.length];
        const seed = startSeed + slot * 7919;
        const jobLabel = `${a}_vs_${b}_${chaos}_s${seed}`;
        console.log(`[batch ${i + 1}/${count}] queued ${jobLabel}`);
        const res = await exportJob(browser, baseUrl, ffmpegPath, {
          label: jobLabel,
          a,
          b,
          chaos,
          seed,
          leaderboard: lb,
          outPath: join(EXPORTS, `${jobLabel}.mp4`),
          scriptBase: join(EXPORTS, jobLabel),
        });
        usedPairs.add([a, b].sort().join('|'));
        lb = res.meta.leaderboardAfter;
        results.push(res);
      }
      if (saveLeaderboard) {
        await writeFile(join(DATA_DIR, 'leaderboard.json'), JSON.stringify(lb, null, 2) + '\n', 'utf8');
        console.log(`[batch] saved evolved leaderboard → data/leaderboard.json (updatedAt ${lb.updatedAt})`);
      }
    }
  } finally {
    await browser.close();
    server.close();
  }

  const summary = results.map((r) => ({
    label: r.label,
    video: r.mp4.replace(`${ROOT}/`, ''),
    script: r.scriptTxt ? r.scriptTxt.replace(`${ROOT}/`, '') : null,
    scriptJson: r.scriptJson ? r.scriptJson.replace(`${ROOT}/`, '') : null,
    frames: r.frames,
    duration: r.meta.totalDuration,
    fightDuration: r.meta.summary.duration,
    winner: r.meta.winnerId,
    loser: r.meta.loserId,
    chaos: r.meta.chaos,
    seed: r.meta.seed,
    keyframes: r.keyframes,
    scriptHeader: r.meta.scriptPlain.split('\n').slice(0, 4).join(' | '),
  }));
  const summaryPath = join(EXPORTS, String(args.summary ?? (batch ? 'batch_summary.json' : `${results[0].label}_export_meta.json`)));
  await writeFile(summaryPath, JSON.stringify({ generatedAt: new Date().toISOString(), results: summary }, null, 2) + '\n', 'utf8');
  console.log(`[done] ${results.length} video(s) exported → ${summaryPath.replace(`${ROOT}/`, '')}`);
}

main().catch((err) => {
  console.error('[export:short] FAILED:', err && err.stack ? err.stack : err);
  process.exitCode = 1;
});
