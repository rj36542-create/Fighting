/** Gate 3: render combat strips at t=2s, 26s, 30.5s, 58s and knockout for
 * Sword vs Dagger and Laser vs Boomerang, then report frame checks. */
import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

const dir = process.env.QA_DIR || 'exports/gate3';
await mkdir(dir, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu', '--single-process', '--no-zygote']
});
try {
  const page = await browser.newPage({ viewport: { width: 432, height: 768 } });
  page.setDefaultTimeout(180000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(process.env.QA_URL || 'http://127.0.0.1:3000/');
  await page.waitForSelector('.fb-name');
  await page.evaluate(() => document.fonts.ready);
  await page.exposeFunction('writeGate3Frame', async (name, b64) =>
    writeFile(`${dir}/${name}.jpg`, Buffer.from(b64, 'base64'))
  );
  for (const [a, b] of [['sword', 'dagger'], ['laser', 'boomerang']]) {
    const report = await page.evaluate(async ([a, b]) => {
      const { Director } = await import('/src/director/timeline.ts');
      const { getFighter } = await import('/src/fighters/registry.ts');
      const lb = await import('/src/state/leaderboard.ts');
      const { cellAt } = await import('/src/physics/boardGeometry.ts');
      const { precacheArtSprites } = await import('/src/render25d/spriteCache.ts');
      const { precacheWeaponCutouts } = await import('/src/render25d/weaponCutoutCache.ts');
      await precacheArtSprites();
      await precacheWeaponCutouts();
      const d = new Director({
        defA: getFighter(a), defB: getFighter(b), seed: 123,
        chaos: 'standard', leaderboard: lb.defaultLeaderboard()
      });
      const e = d.engine;
      const canvas = document.createElement('canvas');
      canvas.width = 1080; canvas.height = 1920;
      const ctx = canvas.getContext('2d', { alpha: false });
      const grid = d.renderer.grid;
      let blits = 0, leaks = 0, maxFx = 0;
      const orig = ctx.drawImage;
      ctx.drawImage = function (source, ...rest) {
        if (source === grid.boardCache) blits++;
        return orig.call(this, source, ...rest);
      };
      const step = () => {
        d.stepFrame();
        for (const body of e.bodies)
          if (body.alive && (!Number.isFinite(body.x + body.y) || !e.territory.passable(cellAt(body.x, body.y), body.side))) leaks++;
        maxFx = Math.max(maxFx, d.renderer.particleCount || 0);
      };
      const shot = async (name) => {
        blits = 0;
        d.render(ctx);
        if (blits !== 1) throw Error(`${name}: board blits ${blits}`);
        await window.writeGate3Frame(`${a}-vs-${b}_${name}`, canvas.toDataURL('image/jpeg', 0.9).split(',')[1]);
      };
      while (d.phase === 'intro') step();
      for (const [name, t] of [['t02', 2], ['t26', 26], ['t305', 30.5], ['t58', 58]]) {
        while (e.time < t && d.phase === 'fight') step();
        await shot(name);
      }
      while (d.phase === 'fight') step();
      while (d.phase === 'ko' && d.koT < 0.32) step();
      await shot('knockout');
      ctx.drawImage = orig;
      return { leaks, maxFx, time: +e.time.toFixed(2), phase: d.phase, alphaOpaque: !ctx.getContextAttributes().alpha };
    }, [a, b]);
    console.log(`${a}-vs-${b}`, JSON.stringify(report));
    assert.equal(report.leaks, 0);
    assert.equal(report.alphaOpaque, true);
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
