// utils/secretBox.js
// What the app keeps in its database that must not be read from a copy of it (an AI key, a
// chat channel's address, a bot's token): encrypted with AES-256-CBC under a key made from
// LLM_CONFIG_SECRET, or JWT_SECRET where that is not set. One place, so every stored
// secret is kept the same way.

const crypto = require('crypto');

const ALGORITHM = 'aes-256-cbc';
const IV_LENGTH = 16;

function getEncryptionKey() {
  const secret = process.env.LLM_CONFIG_SECRET || process.env.JWT_SECRET;
  // Derive a 32-byte key from the secret
  return crypto.createHash('sha256').update(secret).digest();
}

function encrypt(text) {
  if (!text) return null;
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  let encrypted = cipher.update(text, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  return iv.toString('hex') + ':' + encrypted;
}

function decrypt(text) {
  if (!text) return null;
  try {
    const key = getEncryptionKey();
    const parts = text.split(':');
    const iv = Buffer.from(parts.shift(), 'hex');
    const encrypted = parts.join(':');
    const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
    let decrypted = decipher.update(encrypted, 'hex', 'utf8');
    decrypted += decipher.final('utf8');
    return decrypted;
  } catch {
    return null;
  }
}

/** A secret as it may be shown: its two ends, or *** where it is short */
function mask(value) {
  if (!value) return null;
  if (value.length <= 8) return '***';
  return value.substring(0, 7) + '...' + value.substring(value.length - 4);
}

module.exports = { encrypt, decrypt, mask };
