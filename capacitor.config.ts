import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Capacitor shell for ARENA CHAOS (Android-ready).
 * Portrait orientation lock is set in android/app/src/main/AndroidManifest.xml
 * (`android:screenOrientation="portrait"`); immersive status bar + hardware
 * back button are wired in src/main.ts via @capacitor/status-bar and
 * @capacitor/app. Run `npm run cap:sync` after `npx cap add android`.
 */
const config: CapacitorConfig = {
  appId: 'com.arenachaos.app',
  appName: 'Arena Chaos',
  webDir: 'dist',
  backgroundColor: '#140d0a',
  server: {
    androidScheme: 'https',
  },
  plugins: {
    StatusBar: {
      overlaysWebView: true,
      style: 'DARK',
    },
  },
};

export default config;
