import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';

export const VIDEO_TYPES = new Set(['.mp4', '.webm', '.m4v', '.mov', '.ogv']);
const IMAGE_TYPES = ['.jpg', '.jpeg', '.png', '.webp', '.avif', '.svg', '.gif'];
export const OPEN_MODES = ['auto', 'embed', 'window'];

const idFor = (value) => crypto.createHash('sha1').update(value).digest('hex').slice(0, 12);
const slug = (value) => value.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
const text = (value) => (typeof value === 'string' ? value.trim() : '');
const natural = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

export const nameFromFile = (file) => path.parse(file).name.replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim();

async function list(directory) {
  try {
    return (await fsp.readdir(directory, { withFileTypes: true })).filter((entry) => entry.isFile() && !entry.name.startsWith('.')).map((entry) => entry.name);
  } catch {
    return [];
  }
}

export async function readJson(file) {
  return JSON.parse((await fsp.readFile(file, 'utf8')).replace(/^\uFEFF/, ''));
}

/** Watches the content folders and keeps the list of videos and applications up to date. */
export class Catalog extends EventEmitter {
  constructor({ publicDir, dataDir }) {
    super();
    this.dirs = {
      videos: path.join(publicDir, 'videos'),
      links: path.join(publicDir, 'links'),
      thumbnails: path.join(publicDir, 'thumbnails'),
      captured: path.join(dataDir, 'captured'),
    };
    this.data = { videos: [], apps: [], issues: [] };
    this.signature = '';
  }

  async start() {
    for (const directory of Object.values(this.dirs)) await fsp.mkdir(directory, { recursive: true });
    await this.scan();
    this.watchers = Object.values(this.dirs).map((directory) => {
      const watcher = fs.watch(directory, () => {
        clearTimeout(this.pending);
        this.pending = setTimeout(() => this.scan(), 400);
      });
      watcher.on('error', () => {});
      return watcher;
    });
    // Folder watching misses changes on network drives, so also look every few seconds.
    this.timer = setInterval(() => this.scan(), 10_000);
    this.timer.unref();
  }

  stop() {
    clearInterval(this.timer);
    clearTimeout(this.pending);
    this.watchers?.forEach((watcher) => watcher.close());
  }

  video(id) {
    return this.data.videos.find((item) => item.id === id);
  }

  app(id) {
    return this.data.apps.find((item) => item.id === id);
  }

  async scan() {
    const issues = [];
    const images = new Map();
    for (const name of await list(this.dirs.thumbnails)) {
      const { name: base, ext } = path.parse(name);
      if (IMAGE_TYPES.includes(ext.toLowerCase())) images.set(slug(base), `/thumbnails/${encodeURIComponent(name)}`);
    }
    const captured = new Set(await list(this.dirs.captured));

    const data = { videos: await this.#videos(images, captured, issues), apps: await this.#apps(images, issues), issues };
    const signature = JSON.stringify(data);
    if (signature === this.signature) return;
    this.signature = signature;
    this.data = data;
    this.emit('change', data);
  }

  async #videos(images, captured, issues) {
    const files = await list(this.dirs.videos);
    let details = {};
    if (files.includes('videos.json')) {
      try {
        details = await readJson(path.join(this.dirs.videos, 'videos.json'));
      } catch (error) {
        issues.push(`videos.json is not valid JSON: ${error.message}`);
      }
    }
    const videos = [];
    for (const file of files) {
      if (!VIDEO_TYPES.has(path.extname(file).toLowerCase())) continue;
      const stat = await fsp.stat(path.join(this.dirs.videos, file)).catch(() => null);
      if (!stat || !stat.size) continue;
      const extra = details?.[file] || {};
      const version = Math.round(stat.mtimeMs).toString(36) + stat.size.toString(36);
      const id = idFor(`video:${file}`);
      const key = `${id}-${version}`;
      videos.push({
        id,
        file,
        size: stat.size,
        name: text(extra.name) || nameFromFile(file),
        description: text(extra.description),
        category: text(extra.category),
        src: `/videos/${encodeURIComponent(file)}?v=${version}`,
        thumbnail: (text(extra.thumbnail) && this.#existing(text(extra.thumbnail), images)) || images.get(slug(path.parse(file).name)) || (captured.has(`${key}.jpg`) ? `/captured/${key}.jpg` : ''),
        captureKey: key,
      });
    }
    return videos.sort((a, b) => natural.compare(a.name, b.name));
  }

  async #apps(images, issues) {
    const apps = [];
    const files = (await list(this.dirs.links)).filter((file) => file.toLowerCase().endsWith('.json')).sort(natural.compare);
    for (const file of files) {
      let entries;
      try {
        const json = await readJson(path.join(this.dirs.links, file));
        entries = Array.isArray(json) ? json : json?.projects;
        if (!Array.isArray(entries)) throw new Error('expected a list of projects');
      } catch (error) {
        issues.push(`${file} could not be read: ${error.message}`);
        // Half-saved edits are common. Keep showing the last good list from this file.
        apps.push(...this.data.apps.filter((app) => app.source === file));
        continue;
      }
      entries.forEach((entry, index) => {
        const name = text(entry?.name);
        const url = text(entry?.url);
        const local = url.startsWith('/') && !url.startsWith('//');
        if (!name || !(local || (/^https?:\/\//i.test(url) && URL.canParse(url)))) {
          issues.push(`${file}, item ${index + 1}${name ? ` (${name})` : ''}: needs a name and an address starting with http:// or https://`);
          return;
        }
        apps.push({
          id: idFor(`app:${name}:${url}`),
          name,
          url,
          description: text(entry.description),
          category: text(entry.category),
          thumbnail: text(entry.thumbnail) ? this.#existing(text(entry.thumbnail), images) : images.get(slug(name)) || '',
          openMode: OPEN_MODES.includes(entry.openMode) ? entry.openMode : 'auto',
          ...(text(entry.micTopic) ? { micTopic: text(entry.micTopic) } : {}),
          source: file,
        });
      });
    }
    return apps.filter((app, index) => apps.findIndex((other) => other.id === app.id) === index);
  }

  /** Ignores a thumbnail path whose file is not there yet, so the card shows its artwork instead. */
  #existing(thumbnail, images) {
    if (!thumbnail.startsWith('/thumbnails/')) return thumbnail;
    return images.get(slug(path.parse(decodeURIComponent(thumbnail)).name)) || '';
  }
}
