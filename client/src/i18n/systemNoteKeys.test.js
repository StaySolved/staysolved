// client/src/i18n/systemNoteKeys.test.js
// Every note the server writes by itself names a message (messageKey); each one has its words
// in every language, or a reader sees the stored English instead.

import fs from 'node:fs';
import path from 'node:path';

const SERVER = path.resolve(__dirname, '../../../server');
const LOCALES = path.resolve(__dirname, '../locales');

const sources = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const full = path.join(dir, entry.name);
  if (entry.isDirectory()) return sources(full);
  return entry.name.endsWith('.js') ? [full] : [];
});

describe('the notes the app writes', () => {
  it('each have their words in every language', () => {
    const keys = new Set(['models', 'routes', 'services', 'simulator'].flatMap(dir => sources(path.join(SERVER, dir)))
      .flatMap(file => [...fs.readFileSync(file, 'utf8').matchAll(/messageKey: *(?:[a-zA-Z.]+ \? )?'([a-zA-Z]+)'(?: : '([a-zA-Z]+)')?/g)].flatMap(m => [m[1], m[2]].filter(Boolean))));
    expect(keys.size).toBeGreaterThan(15);
    const languages = fs.readdirSync(LOCALES).filter(name => fs.existsSync(path.join(LOCALES, name, 'issues.json')));
    const missing = languages.flatMap((language) => {
      const words = JSON.parse(fs.readFileSync(path.join(LOCALES, language, 'issues.json'), 'utf8')).notes.auto;
      return [...keys].filter(key => !words[key]).map(key => `${language}: ${key}`);
    });
    expect(missing).toEqual([]);
  });
});
