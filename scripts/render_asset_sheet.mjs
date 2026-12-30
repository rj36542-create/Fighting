#!/usr/bin/env node
import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { copyFile, mkdir, readFile } from 'node:fs/promises';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const DIST = join(ROOT, 'dist');
const EXPORTS = join(ROOT, 'exports');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

function startServer(rootDir) {
  return new Promise((resPromise, rejPromise) => {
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
        res.end(body);
      } catch (err) {
        res.statusCode = 500;
        res.end(String(err));
      }
    });
    server.on('error', rejPromise);
    server.listen(0, '127.0.0.1', () => resPromise({ server, port: server.address().port }));
  });
}

async function main() {
  await mkdir(EXPORTS, { recursive: true });
  const { server, port } = await startServer(DIST);
  const browser = await chromium.launch({
    headless: true,
    args: ['--disable-dev-shm-usage', '--force-color-profile=srgb', '--hide-scrollbars'],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
    await page.goto(`http://127.0.0.1:${port}/?mode=assetsheet&t=2.4`, { waitUntil: 'load', timeout: 60000 });
    await page.waitForFunction(() => window.__ASSET_SHEET_READY__ === true, null, { timeout: 30000 });
    const v3Path = join(EXPORTS, 'v3_asset_sheet.png');
    const previewPath = join(EXPORTS, 'asset_sheet_preview.png');
    await page.screenshot({ path: v3Path });
    await copyFile(v3Path, previewPath);
    console.log(`Rendered ${v3Path} and ${previewPath}`);
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
