import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const DEFAULTS = {
  companyName: 'Your Company',
  welcomeTitle: 'Welcome to our showcase',
  welcomeMessage: 'Enter the access password to begin the demonstration.',
  logo: '/brand/logo.svg',
  port: 4100,
  publicUrl: '',
  trustProxy: false,
  sessionDays: 7,
  browserControlPort: 9333,
  orientation: 'auto',
  driveFolderId: '',
};

/** Reads holobox.config.json. Environment variables win, so deployments need no file edits. */
export function loadConfig(env = process.env) {
  let file = {};
  try {
    file = JSON.parse(fs.readFileSync(path.join(ROOT, 'holobox.config.json'), 'utf8').replace(/^\uFEFF/, ''));
  } catch (error) {
    if (error.code !== 'ENOENT') console.warn(`holobox.config.json could not be read (${error.message}). Using defaults.`);
  }
  const config = { ...DEFAULTS, ...file };
  if (env.PORT) config.port = Number(env.PORT);
  if (env.PUBLIC_URL) config.publicUrl = env.PUBLIC_URL;
  if (env.BROWSER_CONTROL_PORT) config.browserControlPort = Number(env.BROWSER_CONTROL_PORT);
  config.publicDir = path.resolve(env.HOLOBOX_PUBLIC_DIR || path.join(ROOT, 'public'));
  config.dataDir = path.resolve(env.HOLOBOX_DATA_DIR || path.join(ROOT, 'data'));
  config.distDir = path.join(ROOT, 'dist');
  config.password = env.HOLOBOX_PASSWORD || '';
  return config;
}
