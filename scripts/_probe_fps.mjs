/** Temp root-cause probe: per-subsystem render costs + real-time clock ratio (QA only). */
import { chromium } from 'playwright';
const base = process.env.QA_URL || 'http://127.0.0.1:3022/';
const throttle = Number(process.env.THROTTLE || '1');
const query = process.env.QA_Q || 'mode=director&a=sword&b=dagger&chaos=standard&seed=25&ff=10&qa=1';
const browser = await chromium.launch({ args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true });
const cdp = await page.context().newCDPSession(page);
if (throttle > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
await page.goto(base + '?' + query);
await page.waitForFunction(() => !!window.__QA_DIRECTOR__, null, { timeout: 30000 });
await page.waitForTimeout(500);
const res = await page.evaluate(async () => {
  const now = () => performance.now();
  const d = window.__QA_DIRECTOR__;
  const S = { step: 0, render: 0, bg: 0, board: 0, hud: 0 };
  const wrap = (obj, name, key) => {
    const orig = obj[name].bind(obj);
    obj[name] = function (...a) { const t = now(); const r = orig(...a); S[key] += now() - t; return r; };
  };
  wrap(d, 'stepFrame', 'step');
  wrap(d, 'render', 'render');
  wrap(d.renderer.arenaArt, 'drawBackground', 'bg');
  wrap(d.renderer.grid, 'drawScene', 'board');
  wrap(d.hud, 'draw', 'hud');
  const canvas = document.querySelector('#stage');
  const firstWall = now(); const t0 = d.timelineT; const frames0 = S.frames || 0;
  let frames = 0; const _r = d.render;
  d.render = function (ctx) { frames++; _r(ctx); };
  const first = now();
  await new Promise((r) => setTimeout(r, 6000));
  const wall = (now() - first) / 1000;
  const gameSec = d.timelineT - t0;
  const g = d.renderer.grid;
  return {
    canvas: [canvas.width, canvas.height], dpr: devicePixelRatio, phase: d.phase, t: d.timelineT,
    frames, wallSec: +wall.toFixed(2),
    fps: +(frames / wall).toFixed(1), gameSec: +gameSec.toFixed(2), clockRatio: +(gameSec / wall).toFixed(3),
    msPerFrame: {
      step: +(S.step / frames).toFixed(3), render: +(S.render / frames).toFixed(3),
      bgInCache: +(S.bg / frames).toFixed(3), sceneCache: +(S.board / frames).toFixed(3),
      hud: +(S.hud / frames).toFixed(3), other: +((S.render - S.bg - S.board - S.hud) / frames).toFixed(3),
      total: +((S.step + S.render) / frames).toFixed(3),
    },
    calls: { sceneBlits: g?.sceneBlits, sceneRebuilds: g?.sceneRebuilds },
  };
});
console.log(JSON.stringify(res, null, 1));
await browser.close();
