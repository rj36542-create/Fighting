import './style.css';
import { App } from './app/App';
import { startExportSession } from './app/exportSession';
import { ensureFontsLoaded } from './config/typography';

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

  const app = new App(root);
  await app.init(params);
  await initNativeShell(app);
}

void main();
