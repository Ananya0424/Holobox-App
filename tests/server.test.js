import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import test from 'node:test';
import { io } from 'socket.io-client';
import { Limiter } from '../server/auth.js';
import { Catalog, nameFromFile } from '../server/catalog.js';
import { ContentEditor } from '../server/content.js';
import { framingAllowed } from '../server/embed-check.js';
import { createServer } from '../server/index.js';
import { lanAddress, phoneOrigin } from '../server/network.js';
import { Pairing } from '../server/pairing.js';
import { Stage } from '../server/stage.js';

function workspace() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'holobox-'));
  const publicDir = path.join(root, 'public');
  for (const name of ['videos', 'links', 'thumbnails']) fs.mkdirSync(path.join(publicDir, name), { recursive: true });
  return { root, publicDir, dataDir: path.join(root, 'data') };
}
const once = (emitter, name, matches = () => true) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`No "${name}" arrived`)), 4000);
    emitter.on(name, function listen(value) {
      if (!matches(value)) return;
      clearTimeout(timer);
      emitter.off(name, listen);
      resolve(value);
    });
  });

test('framing rules match what browsers do', () => {
  const allowed = (headers, target = 'https://app.example.com/', display = 'http://localhost:4100') => framingAllowed(new Headers(headers), target, display);
  assert.equal(allowed({}), true);
  assert.equal(allowed({ 'x-frame-options': 'DENY' }), false);
  assert.equal(allowed({ 'x-frame-options': 'SAMEORIGIN' }), false);
  assert.equal(allowed({ 'x-frame-options': 'SAMEORIGIN' }, 'http://localhost:4100/apps/a/'), true);
  assert.equal(allowed({ 'x-frame-options': 'ALLOW-FROM https://a.com' }), true);
  assert.equal(allowed({ 'content-security-policy': "default-src 'self'" }), true);
  assert.equal(allowed({ 'content-security-policy': "default-src 'self'; frame-ancestors 'self'" }), false);
  assert.equal(allowed({ 'content-security-policy': "frame-ancestors 'none'" }), false);
  assert.equal(allowed({ 'content-security-policy': 'frame-ancestors *', 'x-frame-options': 'DENY' }), true);
  assert.equal(allowed({ 'content-security-policy': 'frame-ancestors http://localhost:4100' }), true);
  assert.equal(allowed({ 'content-security-policy': 'frame-ancestors http://localhost:*' }), true);
  assert.equal(allowed({ 'content-security-policy': 'frame-ancestors https://*.example.com' }, undefined, 'https://stage.example.com'), true);
  assert.equal(allowed({ 'content-security-policy': "frame-ancestors *, frame-ancestors 'none'" }), false);
  assert.equal(allowed({}, 'http://app.example.com/', 'https://stage.example.com'), false);
});

test('content folders are discovered, updated and checked', async (t) => {
  const { publicDir, dataDir } = workspace();
  const videos = path.join(publicDir, 'videos');
  const links = path.join(publicDir, 'links');
  fs.writeFileSync(path.join(videos, 'Project_10.mp4'), 'x');
  fs.writeFileSync(path.join(videos, 'Project_2.mp4'), 'x');
  fs.writeFileSync(path.join(videos, 'notes.txt'), 'x');
  fs.writeFileSync(path.join(publicDir, 'thumbnails', 'project-2.png'), 'x');
  fs.writeFileSync(
    path.join(links, 'projects.json'),
    JSON.stringify([
      { name: 'Good', url: 'https://good.example.com', thumbnail: '/thumbnails/missing.png' },
      { name: 'Bad', url: 'javascript:alert(1)' },
      { url: 'https://nameless.example.com' },
    ]),
  );
  const catalog = new Catalog({ publicDir, dataDir });
  t.after(() => catalog.stop());
  await catalog.start();
  assert.deepEqual(catalog.data.videos.map((video) => video.name), ['Project 2', 'Project 10']);
  assert.equal(catalog.data.videos[0].thumbnail, '/thumbnails/project-2.png');
  assert.deepEqual(catalog.data.apps.map((app) => [app.name, app.thumbnail]), [['Good', '']]);
  assert.equal(catalog.data.issues.length, 2);

  const changed = once(catalog, 'change', (data) => data.videos.length === 3);
  fs.writeFileSync(path.join(videos, 'New_Project.mp4'), 'x');
  await changed;

  fs.writeFileSync(path.join(links, 'projects.json'), '[{ "name": ');
  await catalog.scan();
  assert.deepEqual(catalog.data.apps.map((app) => app.name), ['Good'], 'a half-saved file keeps the last good list');
  assert.match(catalog.data.issues[0], /projects\.json could not be read/);
  assert.equal(nameFromFile('Welding_Training  v2.mp4'), 'Welding Training v2');
});

test('pairing secrets work once and wrong codes run out', () => {
  const pairing = new Pairing();
  const { token, code } = pairing.current;
  assert.equal(pairing.redeem({ token: 'nope' }), false);
  assert.equal(pairing.redeem({}), false);
  assert.equal(pairing.redeem({ token }), true);
  assert.equal(pairing.redeem({ token }), false);
  assert.equal(pairing.redeem({ code }), false);
  const target = pairing.current.code;
  const wrong = target === '000000' ? '111111' : '000000';
  for (let attempt = 0; attempt < 10; attempt += 1) pairing.redeem({ code: wrong });
  assert.equal(pairing.redeem({ token: pairing.active[0].token === pairing.current.token ? 'old' : pairing.active[0].token }), false);
  assert.equal(pairing.active.length, 1, 'guessing replaces every open secret');
});

test('too many failures lock a caller for a while', () => {
  const limiter = new Limiter({ max: 3, lockMs: 1000 });
  for (let attempt = 0; attempt < 3; attempt += 1) limiter.fail('a', 0);
  assert.equal(limiter.retryAfter('a', 500), 1);
  assert.equal(limiter.retryAfter('b', 500), 0);
  assert.equal(limiter.retryAfter('a', 1500), 0);
});

test('phones get an address they can reach', () => {
  const v4 = (address) => [{ address, family: 'IPv4', internal: false }];
  assert.equal(lanAddress({ 'vEthernet (WSL)': v4('192.168.50.1'), 'Wi-Fi': v4('10.0.0.7'), lo: [{ address: '127.0.0.1', family: 'IPv4', internal: true }] }), '10.0.0.7');
  assert.equal(phoneOrigin('http://localhost:4100', { publicUrl: 'https://demo.example.com/' }), 'https://demo.example.com');
  assert.equal(phoneOrigin('http://192.168.1.4:4100', {}), 'http://192.168.1.4:4100');
});

function makeStage(check = async () => ({ reachable: true, embeddable: true }), bridge = {}) {
  const catalog = Object.assign(new EventEmitter(), {
    data: { videos: [{ id: 'v1' }, { id: 'v2' }], apps: [{ id: 'a1', url: 'https://a.example.com', openMode: 'auto' }] },
    video: (id) => catalog.data.videos.find((item) => item.id === id),
    app: (id) => catalog.data.apps.find((item) => item.id === id),
  });
  const calls = [];
  const stage = new Stage({
    catalog,
    check,
    displayOrigin: () => 'http://localhost:4100',
    resolveUrl: (url) => url,
    bridge: { refresh: async () => false, open: async (url) => calls.push(`open ${url}`), closeProjects: async () => calls.push('close'), ...bridge },
  });
  return { stage, catalog, calls };
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

test('the player follows commands and ignores late reports', () => {
  const { stage } = makeStage();
  assert.equal(stage.command({ type: 'video.pause' }), 'No video is playing');
  stage.command({ type: 'video.open', id: 'v1' });
  const { playback } = stage.state;
  const report = (extra) => stage.reportPlayback({ playId: playback.playId, seekId: playback.seekId, position: 5, duration: 60, ...extra });
  report();
  stage.command({ type: 'video.skip', value: 10 });
  assert.equal(playback.position, 15);
  report({ seekId: 0, position: 5.5 });
  assert.equal(playback.position, 15, 'a report from before the jump is ignored');
  stage.command({ type: 'video.seek', value: 999 });
  assert.equal(playback.seekTo, 59.9);
  report({ ended: true });
  stage.command({ type: 'video.resume' });
  assert.deepEqual([playback.seekTo, playback.ended, playback.paused], [0, false, false]);
  stage.command({ type: 'video.volume', value: 0.4 });
  stage.command({ type: 'video.previous' });
  assert.equal(stage.state.videoId, 'v2');
  assert.equal(stage.state.playback.volume, 0.4);
  assert.equal(stage.command({ type: 'video.seek', value: 'x' }), 'Invalid position');
  stage.command({ type: 'video.stop' });
  assert.equal(stage.state.view, 'videos');
});

test('projects open embedded, in a tab, or explain why they cannot', async () => {
  const embedded = makeStage();
  embedded.stage.command({ type: 'app.open', id: 'a1' });
  await settle();
  assert.deepEqual([embedded.stage.state.app.mode, embedded.stage.state.app.status], ['embed', 'loading']);

  const refused = async () => ({ reachable: true, embeddable: false });
  const popup = makeStage(refused);
  popup.stage.command({ type: 'app.open', id: 'a1' });
  await settle();
  assert.deepEqual([popup.stage.state.app.mode, popup.stage.state.app.viaBridge], ['window', false]);

  const tab = makeStage(refused, { refresh: async () => true });
  tab.stage.command({ type: 'app.open', id: 'a1' });
  await settle();
  assert.deepEqual([tab.stage.state.app.status, tab.stage.state.app.viaBridge], ['ready', true]);
  tab.stage.command({ type: 'view', view: 'home' });
  assert.deepEqual(tab.calls, ['open https://a.example.com', 'close']);

  const offline = makeStage(async () => ({ reachable: false, reason: 'timeout' }));
  offline.stage.command({ type: 'app.open', id: 'a1' });
  await settle();
  assert.equal(offline.stage.state.app.status, 'unreachable');
});

test('going back while a project is still being checked stays back', async () => {
  let finish;
  const { stage } = makeStage(() => new Promise((resolve) => (finish = resolve)));
  stage.command({ type: 'app.open', id: 'a1' });
  stage.command({ type: 'view', view: 'home' });
  finish({ reachable: true, embeddable: true });
  await settle();
  assert.deepEqual([stage.state.view, stage.state.app.mode], ['home', null]);
});

test('sign-in, pairing, media access and live control work over the network', async (t) => {
  const { publicDir, dataDir } = workspace();
  fs.writeFileSync(path.join(publicDir, 'videos', 'Demo.mp4'), 'video-bytes');
  const port = 20_000 + Math.floor(Math.random() * 20_000);
  const holobox = await createServer({ publicDir, dataDir, distDir: publicDir, port, password: 'secret-1', sessionDays: 1, browserControlPort: 1, publicUrl: '', companyName: 'Test' });
  await holobox.listen();
  const sockets = [];
  t.after(async () => {
    sockets.forEach((socket) => socket.disconnect());
    await holobox.close();
  });
  const base = `http://localhost:${port}`;
  const post = (url, body, headers = {}) => fetch(base + url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
  const cookie = (response) => response.headers.get('set-cookie').split(';')[0];
  const connect = (role, header) => {
    const socket = io(base, { auth: { role }, extraHeaders: { cookie: header, origin: base }, transports: ['websocket'], forceNew: true, reconnection: false });
    sockets.push(socket);
    return socket;
  };

  assert.equal((await fetch(`${base}/videos/Demo.mp4`)).status, 401);
  assert.equal((await fetch(`${base}/links/projects.json`)).status, 404);
  assert.equal((await post('/api/login', { password: 'secret-1' }, { origin: 'http://evil.example' })).status, 403);
  assert.equal((await post('/api/login', { password: 'wrong' })).status, 401);
  const stranger = connect('remote', 'holobox_session=made-up');
  assert.equal((await once(stranger, 'connect_error')).message, 'unauthorized');

  const signedIn = await post('/api/login', { password: 'secret-1', role: 'display' });
  assert.match(signedIn.headers.get('set-cookie'), /HttpOnly; SameSite=Lax/);
  const displayCookie = cookie(signedIn);
  const partial = await fetch(`${base}/videos/Demo.mp4`, { headers: { cookie: displayCookie, range: 'bytes=0-4' } });
  assert.deepEqual([partial.status, await partial.text()], [206, 'video']);
  assert.equal((await fetch(`${base}/videos/..%2f..%2fdata%2fsessions.json`, { headers: { cookie: displayCookie } })).ok, false);

  const display = connect('display', displayCookie);
  const [hello, pairing] = await Promise.all([once(display, 'hello'), once(display, 'pairing')]);
  const paired = await post('/api/pair', { token: pairing.url.split('#pair=')[1] });
  assert.equal(paired.status, 200);
  const phoneCookie = cookie(paired);
  assert.equal((await once(connect('display', phoneCookie), 'connect_error')).message, 'unauthorized', 'a paired phone cannot pose as the Holobox');

  assert.equal((await fetch(`${base}/api/admin/content`, { headers: { cookie: phoneCookie } })).status, 401, 'a phone paired by code cannot change content');
  assert.equal((await fetch(`${base}/api/admin/content`)).status, 401);
  assert.equal((await fetch(`${base}/api/admin/content`, { headers: { cookie: displayCookie } })).status, 200);

  const phone = connect('remote', phoneCookie);
  await once(phone, 'hello');
  const shown = once(display, 'stage', (stage) => stage.view === 'player');
  assert.deepEqual(await phone.emitWithAck('command', { type: 'video.open', id: hello.catalog.videos[0].id }), { ok: true });
  const { playback } = await shown;
  const heard = once(phone, 'progress', (progress) => progress.position === 3);
  display.emit('playback', { playId: playback.playId, seekId: 0, position: 2, duration: 9 });
  // Progress may be dropped while the line is busy, so let the first update go through.
  await new Promise((resolve) => setTimeout(resolve, 100));
  display.emit('playback', { playId: playback.playId, seekId: 0, position: 3, duration: 9 });
  await heard;
  assert.equal((await phone.emitWithAck('command', { type: 'nonsense' })).ok, false);
  assert.equal((await phone.emitWithAck('command', null)).ok, false);

  const out = once(display, 'signed-out');
  await phone.emitWithAck('command', { type: 'lock' });
  await out;
  assert.equal((await fetch(`${base}/videos/Demo.mp4`, { headers: { cookie: displayCookie } })).status, 401);
  assert.equal((await phone.emitWithAck('command', { type: 'video.open', id: hello.catalog.videos[0].id })).error, 'The Holobox is not connected');

  for (let attempt = 0; attempt < 5; attempt += 1) await post('/api/login', { password: 'wrong' });
  assert.equal((await post('/api/login', { password: 'secret-1' })).status, 429);
});

test('the admin page can add, edit and delete content', async (t) => {
  const { publicDir, dataDir } = workspace();
  const links = path.join(publicDir, 'links', 'projects.json');
  const videos = path.join(publicDir, 'videos');
  const thumbnails = path.join(publicDir, 'thumbnails');
  fs.writeFileSync(links, JSON.stringify([{ name: 'Old', url: 'https://old.example.com', note: 'mine' }]));
  const catalog = new Catalog({ publicDir, dataDir });
  t.after(() => catalog.stop());
  await catalog.start();
  const editor = new ContentEditor(catalog);
  const saved = () => JSON.parse(fs.readFileSync(links, 'utf8'));

  await Promise.all([editor.addProject({ name: 'One', url: 'https://one.example.com', category: 'AI' }), editor.addProject({ name: 'Two', url: 'https://two.example.com' })]);
  assert.deepEqual(saved().map((entry) => entry.name), ['Old', 'One', 'Two'], 'saving at the same time loses nothing');
  await assert.rejects(editor.addProject({ name: 'One', url: 'https://one.example.com' }), /already/);
  await assert.rejects(editor.addProject({ name: 'Bad', url: 'javascript:alert(1)' }), /http/);
  await assert.rejects(editor.addProject({ name: 'Bad', url: 'https://a.example.com', thumbnail: '/thumbnails/../../secret' }), /picture/);

  const thumbnail = await editor.addPicture(Buffer.from([0xff, 0xd8, 0xff]));
  await editor.updateProject(catalog.data.apps[0].id, { name: 'New', url: 'https://new.example.com', thumbnail });
  assert.deepEqual(saved()[0], { name: 'New', url: 'https://new.example.com', note: 'mine', thumbnail }, 'fields added by hand stay');
  await editor.updateProject(catalog.data.apps[0].id, { name: 'New', url: 'https://new.example.com', description: 'Text' });
  assert.equal(catalog.data.apps[0].thumbnail, thumbnail, 'the picture stays when it is not mentioned');
  const picture = path.join(publicDir, thumbnail);
  fs.utimesSync(picture, 0, 0);
  await editor.deleteProject(catalog.data.apps[0].id);
  assert.deepEqual(saved().map((entry) => entry.name), ['One', 'Two']);
  assert.equal(fs.existsSync(picture), false, 'its picture is cleaned up');

  assert.equal(await editor.addVideo('../../My: Demo.MP4', Readable.from(['abc'])), 'My Demo.mp4');
  assert.equal(await editor.addVideo('My Demo.mp4', Readable.from(['abc'])), 'My Demo (2).mp4');
  await assert.rejects(editor.addVideo('page.html', Readable.from(['abc'])), /video file/);
  await assert.rejects(editor.addVideo('empty.mp4', Readable.from([])), /empty/);
  const broken = new Readable({ read() { this.destroy(new Error('connection lost')); } });
  await assert.rejects(editor.addVideo('cut.mp4', broken), /connection lost/);
  assert.deepEqual(fs.readdirSync(videos).sort(), ['My Demo (2).mp4', 'My Demo.mp4'], 'failed uploads leave nothing behind');

  const first = catalog.data.videos.find((video) => video.file === 'My Demo.mp4');
  await editor.updateVideo(first.id, { name: 'Renamed', category: 'VR' });
  assert.deepEqual([catalog.video(first.id).name, catalog.video(first.id).category], ['Renamed', 'VR']);
  await editor.deleteVideo(first.id);
  assert.equal(fs.existsSync(path.join(videos, 'My Demo.mp4')), false);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(videos, 'videos.json'), 'utf8')), {});
  await assert.rejects(editor.deleteVideo(first.id), /no longer exists/);

  fs.writeFileSync(links, '[{');
  await catalog.scan();
  await assert.rejects(editor.addProject({ name: 'Three', url: 'https://three.example.com' }), /typing mistake/);
  assert.equal(fs.readFileSync(links, 'utf8'), '[{', 'a broken file is never overwritten');
  assert.ok(fs.readdirSync(thumbnails).length === 0);
});
