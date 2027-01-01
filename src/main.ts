import {preloadVfx} from './render25d/vfxSpritePlayer';
import { P } from './theme/palette';
import { installPaperPalette } from './theme/palette';
import {bakeTiles} from "./render25d/tileAtlas";
import '@fontsource/anton/latin-400.css';
import '@fontsource/space-grotesk/latin-500.css';
import '@fontsource/space-grotesk/latin-600.css';
import '@fontsource/space-grotesk/latin-700.css';
import '@fontsource/jetbrains-mono/latin-700.css';
import '@fontsource/jetbrains-mono/latin-800.css';
import './style.css';
import { App } from './app/App';
import { startExportSession } from './app/exportSession';
import { renderAssetSheet } from './app/assetSheet';
import { ensureFontsLoaded } from './config/typography';
import { precacheArtSprites } from './render25d/spriteCache';
import { precacheWeaponCutouts } from './render25d/weaponCutoutCache';

async function initNativeShell(app: App): Promise<void> {
  try {
    const { Capacitor } = await import('@capacitor/core');
    if (!Capacitor.isNativePlatform()) return;
    try {
      const { StatusBar, Style } = await import('@capacitor/status-bar');
      await StatusBar.setOverlaysWebView({ overlay: true });
      await StatusBar.setStyle({ style: Style.Dark });
    } catch {
      // Status bar plugin is optional on web builds.
    }
    try {
      const { App: CapApp } = await import('@capacitor/app');
      await CapApp.addListener('appStateChange',({isActive})=>app.background(!isActive||document.hidden));
      await CapApp.addListener('backButton', () => {
        const handled = app.onNativeBack();
        if (!handled) void CapApp.exitApp();
      });
    } catch {
      // Hardware back button only exists on Android.
    }
  } catch {
    // Not running inside Capacitor: nothing to wire.
  }
}

async function main(): Promise<void> {
  installPaperPalette();
  // Decode every 2.5D token / weapon / projectile sprite into offscreen canvases before first paint.
  await precacheArtSprites();
  // Upgrade A: restyle all 14 weapon PNGs into matte papercraft cutouts (ink outline + cream border).
  await precacheWeaponCutouts();
  await Promise.all([bakeTiles(),preloadVfx()]);
  const root = document.getElementById('app');
  if (!root) throw new Error('#app container is missing');
  const params = new URLSearchParams(window.location.search);

  // Headless deterministic export: ?mode=director&export=1&a=…&b=…&chaos=…&seed=…
  if (params.get('mode') === 'director' && params.get('export') === '1') {
    document.documentElement.classList.add('export-mode');
    const canvas = document.createElement('canvas');
    canvas.id = 'stage';
    canvas.width = 1080;
    canvas.height = 1920;
    root.append(canvas);
    await ensureFontsLoaded(12000);
    await startExportSession(canvas, params);
    return;
  }

  // V2 asset quality-gate sheet: ?mode=assetsheet -> exports/asset_sheet_preview.png
  if (params.get('mode') === 'assetsheet') {
    const canvas = document.createElement('canvas');
    canvas.id = 'stage';
    canvas.style.width = '1920px';
    canvas.style.height = '1080px';
    canvas.style.boxShadow = 'none';
    root.append(canvas);
    document.body.style.overflow = 'hidden';
    document.body.style.background = P.DEEP_INK;
    await ensureFontsLoaded(12000);
    const tParam = Number.parseFloat(params.get('t') ?? '2.4');
    renderAssetSheet(canvas, (Number.isFinite(tParam) ? tParam : 2.4) * 1000);
    (window as unknown as { __ASSET_SHEET_READY__?: boolean }).__ASSET_SHEET_READY__ = true;
    return;
  }

  const app = new App(root);
  await app.init(params);
  await initNativeShell(app);
}

void main();
