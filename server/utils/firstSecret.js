// server/utils/firstSecret.js
// A first password or PIN made for somebody, shown once to be handed on: for people brought in
// from a spreadsheet (services/peopleImport.js) and for the way back in
// (services/installService.js).

const crypto = require('crypto');

/** A first PIN: six digits */
const firstPin = () => String(crypto.randomInt(0, 1000000)).padStart(6, '0');

/**
 * A first password that meets the app's own rule for one (a lower-case and an upper-case
 * letter, a number, a mark), with no letter or digit that looks like another
 */
function firstPassword() {
  const pick = chars => chars[crypto.randomInt(0, chars.length)];
  const lower = 'abcdefghijkmnpqrstuvwxyz';
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const digits = '23456789';
  const body = Array.from({ length: 10 }, () => pick(lower + upper + digits)).join('');
  return `${pick(upper)}${pick(lower)}${body}${pick(digits)}!`;
}

module.exports = { firstPin, firstPassword };
