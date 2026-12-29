import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import express from 'express';
import { Server } from 'socket.io';
import { Auth, COOKIE, Limiter, readCookie } from './auth.js';
import { BrowserBridge } from './browser-bridge.js';
import { Catalog } from './catalog.js';
import { ContentEditor, ContentError } from './content.js';
import { checkEmbedding } from './embed-check.js';
import { loadConfig } from './config.js';
import { handleAppProxy } from './app-proxy.js';
import { syncDriveVideos } from './drive-sync.js';
import { lanAddress, phoneOrigin } from './network.js';
import { Pairing } from './pairing.js';
import { Stage } from './stage.js';

const POINTER_KINDS = ['move', 'tap', 'scroll', 'text', 'key'];

function sameOrigin(request) {
  const { origin } = request.headers;
  if (!origin) return true;
  try {
    const host = String(request.headers['x-forwarded-host'] || request.headers.host).split(',')[0].trim();
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export async function createServer(config = loadConfig()) {
  const app = express();
  const server = http.createServer(app);
  // Large videos over Wi-Fi can take longer than the five minutes Node allows by default.
  server.requestTimeout = 0;
  const io = new Server(server, {
    serveClient: false,
    pingInterval: 5000,
    pingTimeout: 6000,
    maxHttpBufferSize: 100_000,
    allowRequest: (request, callback) => callback(null, sameOrigin(request)),
  });

  const auth = new Auth(config);
  const limiter = new Limiter();
  const catalog = new Catalog(config);
  const editor = new ContentEditor(catalog);
  const bridge = new BrowserBridge({ port: config.browserControlPort, appPort: config.port });
  const localOrigin = `http://localhost:${config.port}`;
  let displayOrigin = localOrigin;
  let displayUnlockUntil = 0;
  const stage = new Stage({
    catalog,
    bridge,
    displayOrigin: () => displayOrigin,
    resolveUrl: (url) => new URL(url, displayOrigin).href,
  });

  const socketsOf = (role) => [...io.sockets.sockets.values()].filter((socket) => socket.data.role === role);
  const presence = () => ({
    display: socketsOf('display').length > 0,
    remotes: new Set(socketsOf('remote').map((socket) => socket.data.sessionId)).size,
    touchpad: bridge.available,
  });
  const sendPresence = () => io.emit('presence', presence());
  const pairingFor = (socket) => ({
    url: `${phoneOrigin(socket.data.origin, config)}/remote#pair=${pairing.current.token}`,
    address: `${phoneOrigin(socket.data.origin, config)}/remote`,
    code: pairing.current.code,
  });
  const pairing = new Pairing(() => socketsOf('display').forEach((socket) => socket.emit('pairing', pairingFor(socket))));

  stage.on('change', (state) => io.emit('stage', state));
  stage.on('progress', (progress) => io.volatile.emit('progress', progress));
  catalog.on('change', (data) => {
    io.emit('catalog', data);
    data.issues.forEach((issue) => console.warn(`Content: ${issue}`));
  });

  const endSessions = (ids) => {
    for (const socket of io.sockets.sockets.values()) {
      if (ids.includes(socket.data.sessionId)) {
        socket.emit('signed-out');
        socket.disconnect(true);
      }
    }
  };

  // ---- HTTP ----
  app.disable('x-powered-by');
  if (config.trustProxy) app.set('trust proxy', config.trustProxy);
  app.use((request, response, next) => {
    response.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'X-Frame-Options': 'SAMEORIGIN' });
    if (request.method !== 'GET' && request.method !== 'HEAD' && !sameOrigin(request)) return response.status(403).json({ error: 'Request refused' });
    next();
  });

  const session = (request) => auth.find(readCookie(request.headers.cookie));
  const signedIn = (request, response, next) => {
    request.session = session(request);
    if (!request.session) return response.status(401).json({ error: 'Please sign in' });
    next();
  };
  const startSession = (request, response, role, full) => {
    const previous = session(request);
    if (previous) auth.revoke(previous.id);
    const { token } = auth.create(role, full);
    response.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: request.secure, maxAge: auth.maxAge, path: '/' });
    response.json({ role, full: Boolean(full) });
  };
  const limited = (request, response, key) => {
    const wait = limiter.retryAfter(key);
    if (wait) response.set('Retry-After', String(wait)).status(429).json({ error: `Too many attempts. Try again in ${wait} seconds.`, retryAfter: wait });
    return wait > 0;
  };

  const json = express.json({ limit: '10kb' });
  app.get('/api/session', (request, response) => {
    const current = session(request);
    response.set('Cache-Control', 'no-store').json({
      role: current?.role || null,
      full: Boolean(current?.full),
      brand: { companyName: config.companyName, welcomeTitle: config.welcomeTitle, welcomeMessage: config.welcomeMessage, logo: config.logo, orientation: config.orientation },
    });
  });
  app.post('/api/login', json, (request, response) => {
    const key = `login:${request.ip}`;
    if (limited(request, response, key)) return;
    if (!auth.checkPassword(request.body?.password)) {
      limiter.fail(key);
      return response.status(401).json({ error: 'That password is not correct.' });
    }
    limiter.clear(key);
    const role = ['remote', 'admin'].includes(request.body.role) ? request.body.role : 'display';
    if (role === 'display' && !presence().display) stage.command({ type: 'view', view: 'home' });
    if (role === 'remote') displayUnlockUntil = Date.now() + 2 * 60_000;
    startSession(request, response, role, true);
  });
  app.post('/api/display-unlock', (request, response) => {
    if (Date.now() >= displayUnlockUntil) return response.json({ unlocked: false });
    displayUnlockUntil = 0;
    if (!presence().display) stage.command({ type: 'view', view: 'home' });
    const previous = session(request);
    if (previous) auth.revoke(previous.id);
    const { token } = auth.create('display', true);
    response.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: request.secure, maxAge: auth.maxAge, path: '/' });
    response.json({ unlocked: true });
  });
  app.post('/api/app-mic', signedIn, json, async (request, response) => {
    const topic = String(request.body?.topic || '').trim();
    const message = String(request.body?.text || 'mic-toggle').trim() || 'mic-toggle';
    if (!topic || !catalog.data.apps.some((app) => app.micTopic === topic)) return response.status(400).json({ error: 'Unknown mic topic' });
    try {
      const upstream = await fetch(`https://ntfy.sh/${encodeURIComponent(topic)}`, {
        method: 'POST',
        body: message,
        signal: AbortSignal.timeout(8000),
      });
      if (!upstream.ok) return response.status(502).json({ error: 'Could not reach avatar trigger' });
      response.json({ ok: true });
    } catch {
      response.status(502).json({ error: 'Could not reach avatar trigger' });
    }
  });
  app.post('/api/pair', json, (request, response) => {
    const key = `pair:${request.ip}`;
    if (limited(request, response, key)) return;
    if (!pairing.redeem(request.body || {})) {
      limiter.fail(key);
      return response.status(401).json({ error: 'That code has expired or was already used. Use the one on the Holobox now.' });
    }
    limiter.clear(key);
    startSession(request, response, 'remote', false);
    stage.command({ type: 'pairing', visible: false });
  });
  app.post('/api/logout', (request, response) => {
    const current = session(request);
    if (current) {
      auth.revoke(current.id);
      endSessions([current.id]);
    }
    response.clearCookie(COOKIE, { path: '/' }).json({ ok: true });
  });

  // The Holobox takes a still from each video that has no thumbnail and stores it here.
  app.post('/api/captures/:key', signedIn, express.raw({ type: 'image/jpeg', limit: '3mb' }), async (request, response) => {
    const known = catalog.data.videos.some((video) => video.captureKey === request.params.key);
    const isJpeg = Buffer.isBuffer(request.body) && request.body[0] === 0xff && request.body[1] === 0xd8;
    if (request.session.role !== 'display' || !known || !isJpeg) return response.status(400).json({ error: 'Not accepted' });
    await fs.promises.writeFile(path.join(catalog.dirs.captured, `${request.params.key}.jpg`), request.body);
    await catalog.scan();
    response.json({ ok: true });
  });

  // ---- Admin page ----
  const admin = express.Router();
  admin.use((request, response, next) => {
    if (!session(request)?.full) return response.status(401).json({ error: 'Please sign in with the password' });
    next();
  });
  const content = () => ({ videos: catalog.data.videos, apps: catalog.data.apps, issues: catalog.data.issues });
  const change = (action) => async (request, response) => {
    await action(request);
    response.json(content());
  };
  admin.get('/content', (request, response) => response.set('Cache-Control', 'no-store').json(content()));
  admin.post('/apps', json, change((request) => editor.addProject(request.body)));
  admin.put('/apps/:id', json, change((request) => editor.updateProject(request.params.id, request.body)));
  admin.delete('/apps/:id', change((request) => editor.deleteProject(request.params.id)));
  admin.post('/videos', change((request) => editor.addVideo(request.query.name, request)));
  admin.put('/videos/:id', json, change((request) => editor.updateVideo(request.params.id, request.body)));
  admin.delete('/videos/:id', change((request) => {
    // Let go of the file first if it is on the Holobox right now.
    if (stage.state.videoId === request.params.id) stage.command({ type: 'view', view: 'videos' });
    return editor.deleteVideo(request.params.id);
  }));
  admin.post('/pictures', express.raw({ type: 'image/jpeg', limit: '5mb' }), async (request, response) => response.json({ thumbnail: await editor.addPicture(request.body) }));
  admin.post('/check-link', json, async (request, response) => {
    const url = String(request.body?.url || '').trim();
    if (!/^https?:\/\//i.test(url) || !URL.canParse(url)) return response.status(400).json({ error: 'The link must start with http:// or https://' });
    response.json(await checkEmbedding(url, displayOrigin));
  });
  app.use('/api/admin', admin);

  const media = { index: false, dotfiles: 'ignore', fallthrough: false };
  app.use('/app-proxy/:id', signedIn, (request, response, next) => handleAppProxy(request, response, catalog).catch(next));
  app.use('/videos', signedIn, express.static(catalog.dirs.videos, media));
  app.use('/thumbnails', signedIn, express.static(catalog.dirs.thumbnails, media));
  app.use('/captured', signedIn, express.static(catalog.dirs.captured, { ...media, immutable: true, maxAge: '30d' }));
  app.use('/apps', signedIn, express.static(path.join(config.publicDir, 'apps'), { ...media, index: 'index.html' }));
  app.use('/links', (request, response) => response.status(404).end());
  app.use('/brand', express.static(path.join(config.publicDir, 'brand'), media));
  app.use('/assets', express.static(path.join(config.distDir, 'assets'), { ...media, immutable: true, maxAge: '1y' }));
  app.get(['/', '/remote', '/admin'], (request, response) => {
    const page = path.join(config.distDir, 'index.html');
    if (!fs.existsSync(page)) return response.status(503).type('text').send('The app has not been built yet. Run: npm run build');
    response.set('Cache-Control', 'no-cache').sendFile(page);
  });
  app.use((request, response) => response.status(404).type('text').send('Not found'));
  app.use((error, request, response, next) => {
    if (response.headersSent) return next(error);
    if (error instanceof ContentError) return response.status(error.status).json({ error: error.message });
    const status = error.status || error.statusCode || 500;
    if (status >= 500) console.error(error);
    response.status(status).json({ error: status === 404 ? 'Not found' : 'Something went wrong' });
  });

  // ---- Real time ----
  io.use((socket, next) => {
    const current = auth.find(readCookie(socket.handshake.headers.cookie));
    const role = socket.handshake.auth?.role;
    // A phone that paired by QR can only ever be a remote.
    if (!current || !['display', 'remote'].includes(role) || (role === 'display' && current.role !== 'display')) return next(new Error('unauthorized'));
    socket.data = { sessionId: current.id, role, origin: socket.handshake.headers.origin || localOrigin };
    next();
  });

  io.on('connection', (socket) => {
    const { role } = socket.data;
    const isDisplay = role === 'display';
    if (isDisplay) {
      displayOrigin = socket.data.origin;
      socket.emit('pairing', pairingFor(socket));
      bridge.refresh().then(sendPresence);
    }
    socket.emit('hello', { stage: stage.state, catalog: catalog.data, presence: presence() });
    sendPresence();

    const guard = (handler) => (payload, reply) => {
      const answer = typeof reply === 'function' ? reply : () => {};
      try {
        const error = handler(payload);
        answer(error ? { ok: false, error } : { ok: true });
      } catch (error) {
        console.error(error);
        answer({ ok: false, error: 'Something went wrong' });
      }
    };

    socket.on('command', guard((input) => {
      if (input?.type === 'lock') {
        displayUnlockUntil = 0;
        stage.command({ type: 'view', view: 'home' });
        // Let this reply leave first, in case it came from the Holobox itself.
        setTimeout(() => endSessions(auth.revokeRole('display')), 50);
        return undefined;
      }
      if (input?.type !== 'view' && !isDisplay && !presence().display) return 'The Holobox is not connected';
      return stage.command(input);
    }));
    socket.on('scroll', guard((input) => {
      if (stage.setScroll(input?.section, input?.ratio)) socket.broadcast.volatile.emit('scroll', { section: input.section, ratio: stage.state.scroll[input.section] });
    }));
    socket.on('pointer', (input) => {
      if (!bridge.available || stage.state.view !== 'app' || !POINTER_KINDS.includes(input?.kind)) return;
      const limit = (value) => Math.max(-400, Math.min(400, Number(value) || 0));
      bridge
        .input({ kind: input.kind, dx: limit(input.dx), dy: limit(input.dy), text: String(input.text ?? '').slice(0, 500), key: String(input.key ?? '') })
        .catch(() => bridge.refresh().then(sendPresence));
    });
    if (isDisplay) {
      socket.on('playback', guard((report) => stage.reportPlayback(report)));
      socket.on('app-status', guard((report) => stage.reportApp(report)));
    }
    socket.on('disconnect', sendPresence);
  });

  const upkeep = setInterval(async () => {
    const before = bridge.available;
    if (presence().display && (await bridge.refresh()) !== before) sendPresence();
    await stage.checkWindow();
  }, 3000);
  upkeep.unref();

  return {
    config, app, server, io, auth, catalog, stage, pairing, bridge,
    async listen() {
      await catalog.start();
      await editor.cleanUp();
      pairing.start();
      await new Promise((resolve, reject) => server.once('error', reject).listen(config.port, resolve));
    },
    async close() {
      clearInterval(upkeep);
      catalog.stop();
      pairing.stop();
      await io.close();
    },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const holobox = await createServer();
  try {
    await holobox.listen();
  } catch (error) {
    console.error(error.code === 'EADDRINUSE' ? `Port ${holobox.config.port} is already in use. The app may already be running.` : error);
    process.exit(1);
  }
  const { config, auth, catalog } = holobox;
  console.log(`\n  ${config.companyName} demo stage is running\n`);
  console.log(`  Holobox   http://localhost:${config.port}`);
  console.log(`  Phone     ${config.publicUrl || `http://${lanAddress() || 'this-computer'}:${config.port}`}/remote`);
  console.log(`  Admin     http://localhost:${config.port}/admin`);
  console.log(`  Content   ${catalog.data.videos.length} videos, ${catalog.data.apps.length} applications`);
  if (auth.generatedPassword) console.log(`\n  Your first password is: ${auth.generatedPassword}\n  Choose your own with: npm run set-password`);
  console.log('');
  void syncDriveVideos(config);
  const quit = () => holobox.close().finally(() => process.exit(0));
  process.on('SIGINT', quit);
  process.on('SIGTERM', quit);
}
