import { chromium } from 'playwright';
const browser = await chromium.launch({ args: ['--no-sandbox','--disable-frame-rate-limit'] });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 });
for (const [a,b] of [['sword','dagger'],['hammer','bow'],['vampire','hammer'],['laser','boomerang']]) {
  await page.goto(`http://127.0.0.1:3022/?mode=director&a=${a}&b=${b}&chaos=standard&seed=25&ff=12&qa=1`);
  await page.waitForFunction(() => !!window.__QA_DIRECTOR__, null, { timeout: 30000 });
  await page.waitForTimeout(1000);
  const r = await page.evaluate(async () => {
    const d = window.__QA_DIRECTOR__; let frames = 0; const t0 = performance.now(), g0 = d.timelineT, e0 = d.engine.time;
    await new Promise(res => { const f = () => { frames++; if (performance.now() - t0 < 5000) requestAnimationFrame(f); else res(); }; requestAnimationFrame(f); });
    const wall = (performance.now() - t0) / 1000;
    return { wall:+wall.toFixed(2), frames, fps:+(frames/wall).toFixed(1), clockRatio:+((d.timelineT-g0)/wall).toFixed(3), engineRatio:+((d.engine.time-e0)/wall).toFixed(3), canvas:d.renderer.canvas ? [d.renderer.canvas.width, d.renderer.canvas.height] : null, dpr:window.devicePixelRatio };
  });
  console.log(a+'_vs_'+b, JSON.stringify(r));
}
await browser.close();
