import WebSocket from 'ws';

const CURSOR = `(() => {
  let c = document.getElementById('__holobox_cursor');
  if (!c) {
    c = document.createElement('div');
    c.id = '__holobox_cursor';
    Object.assign(c.style, { position: 'fixed', left: '0', top: '0', width: '28px', height: '28px', margin: '-14px 0 0 -14px',
      borderRadius: '50%', border: '3px solid #fff', background: 'rgba(34,115,216,.45)', boxShadow: '0 2px 14px rgba(18,26,48,.55)',
      pointerEvents: 'none', zIndex: '2147483647', transition: 'opacity .3s, scale .15s' });
    document.documentElement.appendChild(c);
  }
  c.style.translate = 'Xpx Ypx'; c.style.opacity = '1'; c.style.scale = 'S';
  clearTimeout(window.__holoboxCursorTimer);
  window.__holoboxCursorTimer = setTimeout(() => { c.style.opacity = '0'; }, 2500);
})()`;

/**
 * Talks to the Holobox browser through its local control port (Chrome DevTools Protocol).
 * It exists only when the browser was started by `npm run kiosk` on this machine. It lets the
 * phone open projects that refuse embedding, close them again, and use a touchpad inside them.
 */
export class BrowserBridge {
  constructor({ port, appPort }) {
    this.base = `http://127.0.0.1:${port}`;
    this.appPort = String(appPort);
    this.available = false;
    this.projectTabs = new Set();
    this.position = null;
    this.nextId = 1;
    this.waiting = new Map();
  }

  async #request(path, method = 'GET') {
    const response = await fetch(this.base + path, { method, signal: AbortSignal.timeout(2000) });
    if (!response.ok) throw new Error(`Browser control returned ${response.status}`);
    const body = await response.text();
    try {
      return JSON.parse(body);
    } catch {
      return body;
    }
  }

  #isStage(target) {
    try {
      const url = new URL(target.url);
      return url.port === this.appPort && url.pathname === '/';
    } catch {
      return false;
    }
  }

  async #pages() {
    return (await this.#request('/json/list')).filter((target) => target.type === 'page');
  }

  async refresh() {
    try {
      this.available = (await this.#pages()).some((target) => this.#isStage(target));
    } catch {
      this.available = false;
    }
    return this.available;
  }

  /** Opening and closing tabs must never overlap, or a late close could take the new tab with it. */
  #inTurn(task) {
    const result = (this.lastTask || Promise.resolve()).then(task);
    this.lastTask = result.catch(() => {});
    return result;
  }

  open(url) {
    return this.#inTurn(() => this.#open(url));
  }

  closeProjects() {
    return this.#inTurn(() => this.#closeProjects());
  }

  async #open(url) {
    await this.#closeProjects();
    const target = await this.#request(`/json/new?${encodeURIComponent(url)}`, 'PUT');
    this.projectTabs.add(target.id);
    await this.#request(`/json/activate/${target.id}`);
  }

  /** Closes everything opened during the project, including pop-ups it opened itself. */
  async #closeProjects() {
    this.#disconnect();
    this.position = null;
    const pages = await this.#pages();
    const stage = pages.find((target) => this.#isStage(target));
    if (!stage) return;
    for (const target of pages) {
      if (target !== stage && !this.#isStage(target)) await this.#request(`/json/close/${target.id}`).catch(() => {});
    }
    this.projectTabs.clear();
    await this.#request(`/json/activate/${stage.id}`);
  }

  /** True while the tab opened by `open` still exists. */
  async projectOpen() {
    return (await this.#pages()).some((target) => this.projectTabs.has(target.id));
  }

  #disconnect() {
    this.socket?.close();
    this.socket = null;
    this.targetId = null;
    this.waiting.forEach(({ reject }) => reject(new Error('Disconnected')));
    this.waiting.clear();
  }

  /** Connects to whatever is in front: a pop-up, the project tab, or the stage itself. */
  async #connect() {
    if (this.socket?.readyState === WebSocket.OPEN && Date.now() - this.checkedAt < 1500) return;
    const pages = await this.#pages();
    // Chrome lists the most recently used page first.
    const target = pages.find((page) => !this.#isStage(page)) || pages.find((page) => this.#isStage(page));
    if (!target) throw new Error('No Holobox page found');
    this.checkedAt = Date.now();
    if (this.targetId === target.id && this.socket?.readyState === WebSocket.OPEN) return;
    this.#disconnect();
    const socket = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      socket.once('open', resolve);
      socket.once('error', reject);
    });
    socket.on('error', () => {});
    socket.on('message', (raw) => {
      const message = JSON.parse(raw);
      const pending = this.waiting.get(message.id);
      if (!pending) return;
      this.waiting.delete(message.id);
      message.error ? pending.reject(new Error(message.error.message)) : pending.resolve(message.result);
    });
    this.socket = socket;
    this.targetId = target.id;
    const { result } = await this.#send('Runtime.evaluate', { expression: '[innerWidth, innerHeight]', returnByValue: true });
    this.size = { width: result.value[0], height: result.value[1] };
    this.position ||= { x: this.size.width / 2, y: this.size.height / 2 };
  }

  #send(method, params = {}) {
    return new Promise((resolve, reject) => {
      if (this.socket?.readyState !== WebSocket.OPEN) return reject(new Error('Disconnected'));
      const id = this.nextId++;
      this.waiting.set(id, { resolve, reject });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }

  #mouse(type, extra = {}) {
    return this.#send('Input.dispatchMouseEvent', { type, ...this.position, ...extra });
  }

  #cursor(scale = 1) {
    const { x, y } = this.position;
    return this.#send('Runtime.evaluate', { expression: CURSOR.replace('Xpx Ypx', `${x}px ${y}px`).replace("'S'", `'${scale}'`) });
  }

  /** Runs inputs one at a time; movement that arrives while busy is added together. */
  input(event) {
    const last = this.queue?.at(-1);
    if (last && last.kind === event.kind && (event.kind === 'move' || event.kind === 'scroll')) {
      last.dx += event.dx;
      last.dy += event.dy;
      return this.running;
    }
    (this.queue ||= []).push({ ...event });
    this.running ||= this.#drain().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  async #drain() {
    while (this.queue.length) {
      const event = this.queue.shift();
      try {
        await this.#perform(event);
      } catch (error) {
        this.queue.length = 0;
        this.#disconnect();
        throw error;
      }
    }
  }

  async #perform(event) {
    await this.#connect();
    if (event.kind === 'move') {
      // One swipe across the phone crosses the screen, whatever its resolution.
      const scale = Math.max(this.size.width, this.size.height) / 520;
      this.position.x = Math.min(this.size.width - 1, Math.max(0, this.position.x + event.dx * scale));
      this.position.y = Math.min(this.size.height - 1, Math.max(0, this.position.y + event.dy * scale));
      await Promise.all([this.#mouse('mouseMoved'), this.#cursor()]);
    } else if (event.kind === 'tap') {
      await this.#cursor(0.7);
      await this.#mouse('mousePressed', { button: 'left', buttons: 1, clickCount: 1 });
      await this.#mouse('mouseReleased', { button: 'left', clickCount: 1 });
      await this.#cursor();
    } else if (event.kind === 'scroll') {
      await this.#mouse('mouseWheel', { deltaX: event.dx * -4, deltaY: event.dy * -4 });
    } else if (event.kind === 'text') {
      await this.#send('Input.insertText', { text: event.text });
    } else if (event.kind === 'key') {
      const code = { Enter: 13, Backspace: 8, Tab: 9, Escape: 27 }[event.key];
      if (!code) return;
      const key = { key: event.key, code: event.key, windowsVirtualKeyCode: code };
      await this.#send('Input.dispatchKeyEvent', { type: 'keyDown', ...key, ...(event.key === 'Enter' ? { text: '\r' } : {}) });
      await this.#send('Input.dispatchKeyEvent', { type: 'keyUp', ...key });
    }
  }
}
