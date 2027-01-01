// utils/totp.js
// Two-factor codes (TOTP, RFC 6238: 6 digits, 30 seconds, HMAC-SHA1), what authenticator
// apps use, on Node's own crypto. It replaces speakeasy, which has had no release since
// 2.0.0. Secrets are base32, as before, so existing setups keep working.

const crypto = require('crypto');

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const STEP_SECONDS = 30;
const DIGITS = 6;

function base32Encode(buffer) {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

function base32Decode(text) {
  const clean = String(text).toUpperCase().replace(/=+$/, '').replace(/\s+/g, '');
  let bits = 0;
  let value = 0;
  const bytes = [];
  for (const char of clean) {
    const index = ALPHABET.indexOf(char);
    if (index === -1) throw new Error('Invalid base32 secret');
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

/** The code for one time step */
function codeAt(secretBuffer, counter, digits = DIGITS) {
  const message = Buffer.alloc(8);
  message.writeBigUInt64BE(BigInt(counter));
  const hmac = crypto.createHmac('sha1', secretBuffer).update(message).digest();
  const offset = hmac[hmac.length - 1] & 15;
  const binary = hmac.readUInt32BE(offset) & 0x7fffffff;
  return String(binary % 10 ** digits).padStart(digits, '0');
}

/**
 * A new secret for an authenticator app.
 * @returns {{ base32: string, otpauthUrl: string }}
 */
function generateSecret({ label, issuer, bytes = 20 }) {
  const base32 = base32Encode(crypto.randomBytes(bytes));
  const params = new URLSearchParams({ secret: base32, issuer, algorithm: 'SHA1', digits: String(DIGITS), period: String(STEP_SECONDS) });
  return { base32, otpauthUrl: `otpauth://totp/${encodeURIComponent(label)}?${params.toString()}` };
}

/**
 * Whether a code is right now, allowing `window` steps either side for clock drift.
 * Compared in constant time.
 */
function verify({ secret, token, window = 1, time = Date.now() }) {
  if (!secret || !/^\d{6}$/.test(String(token || '').trim())) return false;
  let key;
  try { key = base32Decode(secret); } catch { return false; }
  const counter = Math.floor(time / 1000 / STEP_SECONDS);
  const given = Buffer.from(String(token).trim());
  for (let step = -window; step <= window; step += 1) {
    if (crypto.timingSafeEqual(Buffer.from(codeAt(key, counter + step)), given)) return true;
  }
  return false;
}

module.exports = { generateSecret, verify, codeAt, base32Encode, base32Decode };
