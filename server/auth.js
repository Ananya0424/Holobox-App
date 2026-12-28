import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const COOKIE = 'holobox_session';
const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');

function hashPassword(password, salt = crypto.randomBytes(16)) {
  return { salt: salt.toString('hex'), hash: crypto.scryptSync(password, salt, 64).toString('hex') };
}

export function savePassword(dataDir, password) {
  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(path.join(dataDir, 'password.json'), JSON.stringify(hashPassword(password), null, 2), { mode: 0o600 });
}

/** Counts failures per key and locks the key for a while once there are too many. */
export class Limiter {
  constructor({ max = 5, lockMs = 60_000 } = {}) {
    this.max = max;
    this.lockMs = lockMs;
    this.entries = new Map();
  }
  retryAfter(key, now = Date.now()) {
    const entry = this.entries.get(key);
    if (!entry) return 0;
    if (now - entry.last > this.lockMs) {
      this.entries.delete(key);
      return 0;
    }
    return entry.count >= this.max ? Math.ceil((entry.last + this.lockMs - now) / 1000) : 0;
  }
  fail(key, now = Date.now()) {
    const entry = this.entries.get(key) || { count: 0, last: now };
    entry.count += 1;
    entry.last = now;
    this.entries.set(key, entry);
    if (this.entries.size > 5000) this.entries.delete(this.entries.keys().next().value);
  }
  clear(key) {
    this.entries.delete(key);
  }
}

export class Auth {
  constructor({ dataDir, password, sessionDays }) {
    this.dataDir = dataDir;
    this.maxAge = Math.max(1, Number(sessionDays) || 7) * 86_400_000;
    this.sessionFile = path.join(dataDir, 'sessions.json');
    fs.mkdirSync(dataDir, { recursive: true });

    if (password) {
      this.credential = hashPassword(password);
    } else {
      const file = path.join(dataDir, 'password.json');
      if (!fs.existsSync(file)) {
        this.generatedPassword = crypto.randomBytes(6).toString('base64url');
        savePassword(dataDir, this.generatedPassword);
      }
      this.credential = JSON.parse(fs.readFileSync(file, 'utf8'));
    }

    // Only token hashes are kept, so the file alone cannot be used to sign in.
    // The fingerprint ends every session when the password changes.
    this.fingerprint = password ? sha256(`env:${password}`) : sha256(this.credential.hash);
    this.sessions = new Map();
    try {
      const saved = JSON.parse(fs.readFileSync(this.sessionFile, 'utf8'));
      if (saved.fingerprint === this.fingerprint) this.sessions = new Map(saved.sessions);
    } catch {
      /* first run */
    }
  }

  checkPassword(password) {
    if (typeof password !== 'string' || !password || password.length > 256) return false;
    const actual = crypto.scryptSync(password, Buffer.from(this.credential.salt, 'hex'), 64);
    return crypto.timingSafeEqual(actual, Buffer.from(this.credential.hash, 'hex'));
  }

  /** `full` marks a sign-in with the password. Phones that paired by code never get it. */
  create(role, full = false) {
    const token = crypto.randomBytes(32).toString('base64url');
    const id = sha256(token);
    this.sessions.set(id, { role, full, createdAt: Date.now() });
    this.#persist();
    return { token, id };
  }

  find(token) {
    if (!token) return null;
    const id = sha256(token);
    const session = this.sessions.get(id);
    if (!session) return null;
    if (Date.now() - session.createdAt > this.maxAge) {
      this.revoke(id);
      return null;
    }
    return { id, ...session };
  }

  revoke(id) {
    if (this.sessions.delete(id)) this.#persist();
  }

  revokeRole(role) {
    const ids = [...this.sessions].filter(([, session]) => session.role === role).map(([id]) => id);
    ids.forEach((id) => this.sessions.delete(id));
    if (ids.length) this.#persist();
    return ids;
  }

  #persist() {
    const live = [...this.sessions].filter(([, session]) => Date.now() - session.createdAt <= this.maxAge);
    this.sessions = new Map(live);
    fs.writeFileSync(this.sessionFile, JSON.stringify({ fingerprint: this.fingerprint, sessions: live }), { mode: 0o600 });
  }
}

export function readCookie(header, name = COOKIE) {
  for (const part of (header || '').split(';')) {
    const index = part.indexOf('=');
    if (index > 0 && part.slice(0, index).trim() === name) return part.slice(index + 1).trim();
  }
  return '';
}
