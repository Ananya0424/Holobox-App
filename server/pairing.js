import crypto from 'node:crypto';

const ROTATE_MS = 120_000;
const LIFE_MS = 150_000; // A little longer than the rotation, so a scan at the last second still works.
const MAX_BAD_CODES = 10;

/** Short-lived, single-use pairing secrets: a long token for the QR code and six digits for typing. */
export class Pairing {
  constructor(onChange = () => {}) {
    this.onChange = onChange;
    this.active = [];
    this.badCodes = 0;
    this.rotate();
  }

  rotate() {
    const now = Date.now();
    this.active = this.active.filter((entry) => entry.expiresAt > now);
    this.current = {
      token: crypto.randomBytes(24).toString('base64url'),
      code: String(crypto.randomInt(0, 1_000_000)).padStart(6, '0'),
      expiresAt: now + LIFE_MS,
    };
    this.active.push(this.current);
    this.badCodes = 0;
    this.onChange(this.current);
  }

  start() {
    this.timer = setInterval(() => this.rotate(), ROTATE_MS);
    this.timer.unref();
  }

  stop() {
    clearInterval(this.timer);
  }

  redeem({ token, code }) {
    const now = Date.now();
    const digits = typeof code === 'string' ? code.replace(/\D/g, '') : '';
    const match = this.active.find(
      (entry) => entry.expiresAt > now && ((typeof token === 'string' && token && entry.token === token) || (digits.length === 6 && entry.code === digits)),
    );
    if (match) {
      this.active = this.active.filter((entry) => entry !== match);
      this.rotate();
      return true;
    }
    this.badCodes += 1;
    if (this.badCodes >= MAX_BAD_CODES) {
      this.active = [];
      this.rotate();
    }
    return false;
  }
}
