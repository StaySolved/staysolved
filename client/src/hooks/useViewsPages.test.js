// client/src/hooks/useViewsPages.test.js
// Every page that keeps views names itself as its module declares it: the server keeps
// views of a declared page only, and refuses any other without the page saying so.

import fs from 'node:fs';
import path from 'node:path';

import { declaredPages } from '../testUtils/declared';

const sources = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const full = path.join(dir, entry.name);
  if (entry.isDirectory()) return sources(full);
  return /\.js$/.test(entry.name) && !/\.test\.js$/.test(entry.name) ? [full] : [];
});

describe('the pages that keep views', () => {
  it('each name a page the modules declare, in useViews and on its ViewBar', () => {
    const declared = new Set(declaredPages().map(page => page.path));
    const named = sources(path.resolve(__dirname, '../components')).flatMap((file) => {
      const text = fs.readFileSync(file, 'utf8');
      return [...text.matchAll(/useViews\('([^']+)'\)|<ViewBar page="([^"]+)"/g)].map(match => ({ file: path.basename(file), page: match[1] || match[2] }));
    });
    expect(named.length).toBeGreaterThanOrEqual(10);
    expect(named.filter(one => !declared.has(one.page))).toEqual([]);
  });
});
