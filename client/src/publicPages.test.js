// client/src/publicPages.test.js
// The demo site's front page and install guide are for anyone, a search engine included.
// They used to wait for the sign-in check, which the site's own robots.txt told crawlers not
// to ask: a crawler saw "Initializing application..." and nothing else.

/* eslint-disable testing-library/no-unnecessary-act, testing-library/render-result-naming-convention */

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';

import App from './App';
import { clearDemoInfo } from './hooks/useDemoInfo';
import { renderPublicPages } from './prerender';
import apiClient from './utils/apiClient';
import { clearApiCache } from './utils/apiUtils';
import { keepPlace } from './utils/keepPlace';

// The requests a public page makes as it opens. The server's robots.txt allows these and no
// other part of the API (PUBLIC_API in server/services/siteService.js): add one there too.
const PUBLIC_API = ['/auth/me', '/demo'];

let root;
let container;
let asked;

/** Opens the app at an address of a site of this kind, where the server answers like this */
async function open(path, { site = 'demo', answer }) {
  asked = [];
  apiClient.defaults.adapter = (config) => {
    asked.push(config.url);
    return answer(config);
  };
  window.history.replaceState(null, '', path);
  document.head.innerHTML = `<meta name="staysolved-site" content="${site}">`;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => { root.render(<App />); });
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)); });
  return container.textContent;
}

const never = () => new Promise(() => {});
const answers = data => config => Promise.resolve({ status: 200, statusText: 'OK', headers: {}, config, data: { status: 'success', message: 'OK', data } });
// (an answer that says no: with no answer at all the API client would try again for seconds)
const broken = async (config) => {
  throw Object.assign(new Error('500'), { isAxiosError: true, config, response: { status: 500, config, headers: {}, data: {} } });
};

beforeEach(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  // As a page just opened: nothing kept from the one before
  clearDemoInfo();
  clearApiCache();
});
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = null;
  document.head.innerHTML = '';
});

describe('the demo site', () => {
  test.each([['/', 'Same jam. Same line.'], ['/install', 'Run StaySolved on your own server'], ['/install/', 'Run StaySolved on your own server']])(
    '%s shows before any answer has come', async (path, headline) => {
      const text = await open(path, { answer: never });
      expect(container.querySelector('h1').textContent).toContain(headline);
      expect(text).not.toContain('Initializing');
      expect([...new Set(asked)].filter(url => !PUBLIC_API.includes(url))).toEqual([]);
    }
  );

  test('and stays when both answers are errors', async () => {
    await open('/', { answer: broken });
    expect(asked).toEqual(expect.arrayContaining(PUBLIC_API));
    expect(window.location.pathname).toBe('/');
    expect(container.querySelector('h1').textContent).toContain('Same jam.');
  });

  test('and is the same page all along for a visitor who is still signed in', async () => {
    const shown = [];
    await open('/', {
      answer: (config) => {
        shown.push(container.querySelector('h1'));
        if (config.url === '/auth/me') return answers({ user: { id: 'u1', name: 'Jo', permissions: ['VIEW_LINES'], passwordChangedAt: new Date().toISOString() } })(config);
        return never();
      }
    });
    expect(asked).toContain('/plant-settings');
    expect(shown[shown.length - 1].textContent).toContain('Same jam.');
    expect(container.querySelector('h1')).toBe(shown[shown.length - 1]);
  });

  test('the app\'s own pages still wait for the sign-in check', async () => {
    expect(await open('/dashboard', { answer: never })).toContain('Initializing');
  });
});

test('a plant\'s own install waits for the sign-in check on its front page too', async () => {
  expect(await open('/', { site: 'install', answer: never })).toContain('Initializing');
});

test('a visitor who scrolled the drawn page keeps the place when React takes over', async () => {
  const page = document.createElement('div');
  page.innerHTML = '<style></style><div class="App">drawn</div>';
  keepPlace(page);
  const drawn = page.querySelector('.App');
  drawn.scrollTop = 900;
  drawn.dispatchEvent(new Event('scroll'));
  page.innerHTML = '<div class="App">React\'s</div>';
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(page.querySelector('.App').scrollTop).toBe(900);
});

test('the build draws both pages with all their words, and nothing half-filled', () => {
  document.head.innerHTML = '<meta name="staysolved-site" content="demo">';
  const drawn = renderPublicPages();
  expect(Object.keys(drawn)).toEqual(['/', '/install']);
  const words = html => html.replace(/<style>.*?<\/style>/s, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  expect(words(drawn['/'])).toContain('Same jam. Same line.');
  expect(words(drawn['/'])).toContain('Where does my data go?');
  expect(words(drawn['/install'])).toContain('docker compose up -d');
  for (const html of Object.values(drawn)) {
    expect(html).not.toMatch(/\{\{|undefined|\[object|data-styled/);
    expect(html).toMatch(/^<style>/);
  }
});
