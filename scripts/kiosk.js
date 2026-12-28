// Starts the server if needed, then opens the Holobox screen full-screen in Chrome or Edge.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { loadConfig, ROOT } from '../server/config.js';

const config = loadConfig();
const url = `http://localhost:${config.port}/`;
const { env, platform } = process;

const candidates = {
  win32: [env.PROGRAMFILES, env['PROGRAMFILES(X86)'], env.LOCALAPPDATA]
    .filter(Boolean)
    .flatMap((base) => [path.join(base, 'Google/Chrome/Application/chrome.exe'), path.join(base, 'Microsoft/Edge/Application/msedge.exe')]),
  darwin: ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge'],
  linux: ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge'],
}[platform] || [];
const browser = env.HOLOBOX_BROWSER || candidates.find((file) => fs.existsSync(file));

const running = () => fetch(`${url}api/session`, { signal: AbortSignal.timeout(1000) }).then((response) => response.ok, () => false);

if (!(await running())) {
  const server = spawn(process.execPath, [path.join(ROOT, 'server/index.js')], { stdio: 'inherit' });
  server.on('exit', (code) => process.exit(code ?? 0));
  process.on('SIGTERM', () => server.kill());
  for (let attempt = 0; attempt < 60 && !(await running()); attempt += 1) await new Promise((resolve) => setTimeout(resolve, 250));
}

if (!browser) {
  console.error(`Chrome or Edge was not found. Open ${url} yourself and press F11, or set HOLOBOX_BROWSER to the browser's path.`);
} else {
  const child = spawn(
    browser,
    [
      '--kiosk',
      // A profile of its own keeps the control port away from anybody's personal browser.
      `--user-data-dir=${path.join(config.dataDir, 'browser')}`,
      `--remote-debugging-port=${config.browserControlPort}`,
      '--remote-debugging-address=127.0.0.1',
      '--autoplay-policy=no-user-gesture-required',
      '--disable-popup-blocking',
      '--disable-background-timer-throttling',
      '--disable-backgrounding-occluded-windows',
      '--disable-renderer-backgrounding',
      '--disable-pinch',
      '--overscroll-history-navigation=0',
      '--hide-crash-restore-bubble',
      '--noerrdialogs',
      '--no-first-run',
      '--no-default-browser-check',
      url,
    ],
    { stdio: 'ignore' },
  );
  child.on('error', (error) => console.error(`The browser could not start: ${error.message}`));
}
