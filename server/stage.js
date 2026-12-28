import { EventEmitter } from 'node:events';
import { checkEmbedding } from './embed-check.js';

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const number = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : null);
const VIEWS = ['home', 'videos', 'apps'];
const EMBED_CACHE_MS = 10 * 60_000;

const freshPlayback = (previous = {}) => ({
  playId: (previous.playId || 0) + 1,
  seekId: 0,
  seekTo: 0,
  paused: false,
  ended: false,
  buffering: true,
  error: '',
  soundBlocked: false,
  position: 0,
  duration: 0,
  volume: previous.volume ?? 1,
  muted: previous.muted ?? false,
  loop: previous.loop ?? false,
});

/**
 * The single source of truth for what the Holobox shows. Phones and the Holobox both send
 * commands here, and every connected screen renders the state that comes back.
 */
export class Stage extends EventEmitter {
  constructor({ catalog, bridge, resolveUrl, displayOrigin, check = checkEmbedding }) {
    super();
    Object.assign(this, { catalog, bridge, resolveUrl, displayOrigin, check });
    this.embedCache = new Map();
    this.state = {
      view: 'home',
      videoId: null,
      appId: null,
      playback: freshPlayback(),
      app: { openId: 0, mode: null, status: 'idle', message: '' },
      filters: { videos: { category: '', query: '' }, apps: { category: '', query: '' } },
      scroll: { videos: 0, apps: 0 },
      pairingVisible: false,
    };
    catalog.on('change', () => this.#dropMissing());
  }

  #changed() {
    this.emit('change', this.state);
  }

  #dropMissing() {
    const { state } = this;
    if (state.view === 'player' && !this.catalog.video(state.videoId)) this.#show('videos');
    if (state.view === 'app' && !this.catalog.app(state.appId)) this.#show('apps');
    this.#changed();
  }

  /** Leaves whatever is running and shows one of the three browsing screens. */
  #show(view) {
    const { state } = this;
    if (state.view === 'app') this.#closeApp();
    state.view = view;
    state.videoId = null;
    state.appId = null;
    state.playback = freshPlayback(state.playback);
  }

  #closeApp() {
    const { app } = this.state;
    if (app.mode === 'window' && app.viaBridge) {
      this.bridge.closeProjects().catch((error) => console.warn(`Could not close the project tab: ${error.message}`));
    }
    this.state.app = { openId: app.openId + 1, mode: null, status: 'idle', message: '' };
  }

  /** Runs a command. Returns an error message, or nothing when it worked. */
  command(input) {
    const { state } = this;
    const { playback } = state;
    const type = input?.type;
    const playing = state.view === 'player';

    if (type === 'view') {
      if (!VIEWS.includes(input.view)) return 'Unknown screen';
      this.#show(input.view);
    } else if (type === 'video.open') {
      if (!this.catalog.video(input.id)) return 'That video is no longer available';
      this.#show('videos');
      state.view = 'player';
      state.videoId = input.id;
      state.pairingVisible = false;
    } else if (type === 'app.open' || type === 'app.reload') {
      const id = type === 'app.reload' ? state.appId : input.id;
      if (!this.catalog.app(id)) return 'That project is no longer available';
      this.#show('apps');
      state.view = 'app';
      state.appId = id;
      state.pairingVisible = false;
      this.#launch(this.catalog.app(id), { force: input.force === true, refresh: type === 'app.reload' });
    } else if (type === 'filter') {
      const filter = state.filters[input.section];
      if (!filter) return 'Unknown section';
      if (typeof input.category === 'string') filter.category = input.category.slice(0, 80);
      if (typeof input.query === 'string') filter.query = input.query.slice(0, 80);
      state.scroll[input.section] = 0;
    } else if (type === 'pairing') {
      state.pairingVisible = Boolean(input.visible);
    } else if (type?.startsWith('video.')) {
      if (!playing) return 'No video is playing';
      const error = this.#playback(type.slice(6), input, playback);
      if (error) return error;
    } else {
      return 'Unknown command';
    }
    this.#changed();
    return undefined;
  }

  #seek(position) {
    const { playback } = this.state;
    const limit = playback.duration ? Math.max(0, playback.duration - 0.1) : Infinity;
    playback.seekTo = clamp(position, 0, limit);
    playback.position = playback.seekTo;
    playback.seekId += 1;
    playback.ended = false;
  }

  #playback(action, input, playback) {
    if (action === 'pause') {
      playback.paused = true;
    } else if (action === 'resume') {
      if (playback.ended) this.#seek(0);
      playback.paused = false;
    } else if (action === 'stop') {
      this.#show('videos');
    } else if (action === 'seek' || action === 'skip') {
      const value = number(input.value);
      if (value === null) return 'Invalid position';
      this.#seek(action === 'seek' ? value : playback.position + value);
    } else if (action === 'volume') {
      const value = number(input.value);
      if (value === null) return 'Invalid volume';
      playback.volume = clamp(value, 0, 1);
      playback.muted = playback.volume === 0;
      playback.soundBlocked = false;
    } else if (action === 'mute') {
      playback.muted = Boolean(input.value);
      if (!playback.muted && playback.volume === 0) playback.volume = 0.5;
      playback.soundBlocked = false;
    } else if (action === 'loop') {
      playback.loop = Boolean(input.value);
    } else if (action === 'next' || action === 'previous') {
      const { videos } = this.catalog.data;
      const index = videos.findIndex((video) => video.id === this.state.videoId);
      const next = videos[(index + (action === 'next' ? 1 : -1) + videos.length) % videos.length];
      this.state.videoId = next.id;
      this.state.playback = freshPlayback(playback);
    } else {
      return 'Unknown command';
    }
    return undefined;
  }

  setScroll(section, ratio) {
    const value = number(ratio);
    if (!(section in this.state.scroll) || value === null) return false;
    this.state.scroll[section] = clamp(value, 0, 1);
    return true;
  }

  /**
   * What the Holobox player says is happening. The ids let us ignore a report that was already
   * on its way when somebody chose another video or another position.
   */
  reportPlayback(report) {
    const { playback, view } = this.state;
    if (view !== 'player' || report?.playId !== playback.playId || report.seekId !== playback.seekId) return;
    const before = JSON.stringify([playback.ended, playback.buffering, playback.error, playback.soundBlocked, playback.duration]);
    playback.position = Math.max(0, number(report.position) ?? playback.position);
    playback.duration = Math.max(0, number(report.duration) ?? playback.duration);
    playback.ended = Boolean(report.ended);
    playback.buffering = Boolean(report.buffering);
    playback.error = typeof report.error === 'string' ? report.error.slice(0, 200) : '';
    playback.soundBlocked = Boolean(report.soundBlocked);
    const after = JSON.stringify([playback.ended, playback.buffering, playback.error, playback.soundBlocked, playback.duration]);
    if (before !== after) this.#changed();
    else this.emit('progress', { playId: playback.playId, seekId: playback.seekId, position: playback.position, duration: playback.duration });
  }

  /** What the Holobox says about the project it is opening. */
  reportApp(report) {
    const { app, view } = this.state;
    if (view !== 'app' || report?.openId !== app.openId) return;
    if (report.status === 'closed') this.#show('apps');
    else if (['ready', 'slow', 'blocked', 'detached'].includes(report.status)) app.status = report.status;
    else return;
    this.#changed();
  }

  async #launch(app, { force, refresh }) {
    const openId = this.state.app.openId + 1;
    const current = (this.state.app = { openId, mode: null, status: 'checking', message: '', viaBridge: false });
    const stillOpen = () => this.state.app === current && this.state.view === 'app';
    const url = this.resolveUrl(app.url);

    let mode = app.openMode;
    if (mode === 'auto') {
      const cached = this.embedCache.get(url);
      let result = !refresh && cached && Date.now() - cached.at < EMBED_CACHE_MS ? cached.result : null;
      if (app.url.startsWith('/')) result = { reachable: true, embeddable: true };
      if (!result) {
        result = await this.check(url, this.displayOrigin());
        if (result.reachable) this.embedCache.set(url, { at: Date.now(), result });
      }
      if (!stillOpen()) return;
      if (!result.reachable && !force) {
        current.status = 'unreachable';
        current.message = result.reason === 'timeout' ? 'The project took too long to answer.' : 'The project address did not answer.';
        this.#changed();
        return;
      }
      mode = result.embeddable ? 'embed' : 'window';
    }

    // The state stays "checking" until we know who opens the project, so the Holobox page
    // never opens a second window while the browser control is still working on it.
    let viaBridge = false;
    if (mode === 'window' && (await this.bridge.refresh())) {
      if (!stillOpen()) return;
      try {
        await this.bridge.open(url);
        viaBridge = true;
      } catch (error) {
        console.warn(`Could not open the project through the browser: ${error.message}`);
      }
      if (!stillOpen()) {
        // Somebody went back while the tab was opening.
        if (this.state.view !== 'app') await this.bridge.closeProjects().catch(() => {});
        return;
      }
    }
    if (!stillOpen()) return;
    Object.assign(current, { mode, viaBridge, status: viaBridge ? 'ready' : 'loading' });
    this.#changed();
  }

  /** Notices when somebody closes the project tab on the Holobox itself. */
  async checkWindow() {
    const { app, view } = this.state;
    if (view !== 'app' || !app.viaBridge || app.status !== 'ready') return;
    const open = await this.bridge.projectOpen().catch(() => true);
    if (!open && this.state.app === app) {
      this.#show('apps');
      this.#changed();
    }
  }
}
