import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { OPEN_MODES, readJson, VIDEO_TYPES } from './catalog.js';

const PICTURE = /^\/thumbnails\/(upload-[a-f0-9]{16}\.jpg)$/;
const HOUR = 3_600_000;

/** An error whose message is meant for the person using the admin page. */
export class ContentError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

function details(input) {
  const result = { description: text(input.description, 300), category: text(input.category, 60) };
  // Leaving the picture out keeps the current one, and an empty value removes it.
  if (typeof input.thumbnail === 'string') {
    if (input.thumbnail && !PICTURE.test(input.thumbnail)) throw new ContentError('That picture cannot be used.');
    result.thumbnail = input.thumbnail;
  }
  return result;
}

function projectFrom(input) {
  const name = text(input?.name, 100);
  const url = text(input?.url, 2000);
  if (!name) throw new ContentError('Give the project a name.');
  const local = url.startsWith('/') && !url.startsWith('//');
  if (!local && !(/^https?:\/\//i.test(url) && URL.canParse(url))) throw new ContentError('The link must start with http:// or https://');
  return { name, url, ...details(input), openMode: OPEN_MODES.includes(input.openMode) ? input.openMode : 'auto' };
}

/** Copies the edited fields over an entry and leaves out empty ones, so the files stay easy to read by hand. */
function merge(entry, changes) {
  const merged = { ...entry, ...changes };
  for (const key of ['description', 'category', 'thumbnail']) if (!merged[key]) delete merged[key];
  if (merged.openMode === 'auto') delete merged.openMode;
  return merged;
}

function safeFileName(name) {
  const { name: base, ext } = path.parse(path.basename(String(name || '').replaceAll('\\', '/')));
  if (!VIDEO_TYPES.has(ext.toLowerCase())) throw new ContentError('Use a video file: MP4, WebM, M4V, MOV or OGV.');
  // Characters and names that Windows does not accept in a file name.
  const clean = base.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '').replace(/^[.\s]+|[.\s]+$/g, '').slice(0, 120);
  const reserved = /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(clean);
  return { base: !clean || reserved ? `Video ${clean}`.trim() : clean, ext: ext.toLowerCase() };
}

/** Changes the content folders for the admin page. The files stay the only place where content lives. */
export class ContentEditor {
  constructor(catalog) {
    this.catalog = catalog;
    this.dirs = catalog.dirs;
    this.last = Promise.resolve();
  }

  /** One change at a time, so two people saving at once cannot overwrite each other. */
  #inTurn(task) {
    const result = this.last.then(async () => {
      const value = await task();
      await this.catalog.scan();
      await this.#removeUnusedPictures().catch((error) => console.warn(`Old pictures were kept: ${error.message}`));
      return value;
    });
    this.last = result.catch(() => {});
    return result;
  }

  async #write(file, data) {
    const temporary = path.join(path.dirname(file), `.${path.basename(file)}.${crypto.randomBytes(4).toString('hex')}`);
    await fsp.writeFile(temporary, `${JSON.stringify(data, null, 2)}\n`);
    await fsp.rename(temporary, file);
  }

  async #readProjects(source) {
    const file = path.join(this.dirs.links, source);
    let json;
    try {
      json = await readJson(file);
    } catch (error) {
      if (error.code === 'ENOENT') return { file, json: [], entries: [] };
      throw new ContentError(`${source} has a typing mistake and cannot be changed here. Fix or delete that file first.`, 409);
    }
    const entries = Array.isArray(json) ? json : json?.projects;
    if (!Array.isArray(entries)) throw new ContentError(`${source} does not contain a list of projects.`, 409);
    return { file, json, entries };
  }

  async #changeProject(id, change) {
    const app = this.catalog.app(id);
    if (!app) throw new ContentError('That project no longer exists.', 404);
    const { file, json, entries } = await this.#readProjects(app.source);
    const index = entries.findIndex((entry) => text(entry?.name, 1000) === app.name && text(entry?.url, 5000) === app.url);
    if (index < 0) throw new ContentError('That project was changed in the meantime. Try again.', 409);
    change(entries, index);
    await this.#write(file, json);
  }

  #refuseDuplicate(project, exceptId) {
    const twin = this.catalog.data.apps.find((app) => app.name === project.name && app.url === project.url);
    if (twin && twin.id !== exceptId) throw new ContentError('This project is already in the list.', 409);
  }

  addProject(input) {
    return this.#inTurn(async () => {
      const project = projectFrom(input);
      this.#refuseDuplicate(project);
      const { file, json, entries } = await this.#readProjects('projects.json');
      entries.push(merge({}, project));
      await this.#write(file, json);
    });
  }

  updateProject(id, input) {
    return this.#inTurn(async () => {
      const project = projectFrom(input);
      this.#refuseDuplicate(project, id);
      await this.#changeProject(id, (entries, index) => {
        entries[index] = merge(entries[index], project);
      });
    });
  }

  deleteProject(id) {
    return this.#inTurn(() => this.#changeProject(id, (entries, index) => entries.splice(index, 1)));
  }

  async #changeVideoDetails(change) {
    const file = path.join(this.dirs.videos, 'videos.json');
    let all = {};
    try {
      all = await readJson(file);
    } catch (error) {
      if (error.code !== 'ENOENT') throw new ContentError('videos.json has a typing mistake and cannot be changed here. Fix or delete that file first.', 409);
    }
    change(all);
    await this.#write(file, all);
  }

  #video(id) {
    const video = this.catalog.video(id);
    if (!video) throw new ContentError('That video no longer exists.', 404);
    return video;
  }

  updateVideo(id, input) {
    return this.#inTurn(async () => {
      const { file } = this.#video(id);
      const name = text(input?.name, 100);
      if (!name) throw new ContentError('Give the video a name.');
      const changes = details(input);
      await this.#changeVideoDetails((all) => {
        all[file] = merge(all[file] || {}, { name, ...changes });
      });
    });
  }

  /** Writes to a hidden file first, so a half-finished upload never shows up on the Holobox. */
  async addVideo(name, stream) {
    const { base, ext } = safeFileName(name);
    const temporary = path.join(this.dirs.videos, `.upload-${crypto.randomBytes(8).toString('hex')}`);
    try {
      await pipeline(stream, fs.createWriteStream(temporary));
      if (!(await fsp.stat(temporary)).size) throw new ContentError('That file is empty.');
      return await this.#inTurn(async () => {
        let file = base + ext;
        for (let copy = 2; fs.existsSync(path.join(this.dirs.videos, file)); copy += 1) file = `${base} (${copy})${ext}`;
        await fsp.rename(temporary, path.join(this.dirs.videos, file));
        return file;
      });
    } catch (error) {
      await fsp.rm(temporary, { force: true });
      if (error.code === 'ENOSPC') throw new ContentError('The disk of the Holobox computer is full.', 507);
      throw error;
    }
  }

  deleteVideo(id) {
    return this.#inTurn(async () => {
      const { file } = this.#video(id);
      try {
        // Windows keeps a playing file locked for a moment after the player lets go of it.
        await fsp.rm(path.join(this.dirs.videos, file), { maxRetries: 8, retryDelay: 150 });
      } catch (error) {
        if (error.code === 'ENOENT') return;
        throw new ContentError('The file is in use. Stop the video and try again.', 409);
      }
      if (fs.existsSync(path.join(this.dirs.videos, 'videos.json'))) await this.#changeVideoDetails((all) => delete all[file]);
    });
  }

  async addPicture(data) {
    if (!Buffer.isBuffer(data) || data[0] !== 0xff || data[1] !== 0xd8) throw new ContentError('That picture cannot be used.');
    const name = `upload-${crypto.randomBytes(8).toString('hex')}.jpg`;
    await fsp.writeFile(path.join(this.dirs.thumbnails, name), data);
    return `/thumbnails/${name}`;
  }

  /** Only touches pictures made by this page, and only after any open form has had time to save. */
  async #removeUnusedPictures() {
    if (this.catalog.data.issues.length) return;
    const used = new Set([...this.catalog.data.videos, ...this.catalog.data.apps].map((item) => item.thumbnail));
    for (const name of await fsp.readdir(this.dirs.thumbnails)) {
      if (!PICTURE.test(`/thumbnails/${name}`) || used.has(`/thumbnails/${name}`)) continue;
      const file = path.join(this.dirs.thumbnails, name);
      if (Date.now() - (await fsp.stat(file)).mtimeMs > HOUR) await fsp.rm(file, { force: true });
    }
  }

  /** Removes uploads that were cut off when the app was closed. */
  async cleanUp() {
    for (const name of await fsp.readdir(this.dirs.videos)) {
      if (/^\.upload-[a-f0-9]{16}$/.test(name)) await fsp.rm(path.join(this.dirs.videos, name), { force: true });
    }
  }
}
