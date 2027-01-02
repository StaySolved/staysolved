// client/src/testUtils/screen.js
// Shows a screen (or a part of one) in a test, inside what every screen of the app
// stands in: the theme, a router, the app's notices, its confirm and signature windows, and its own words
// in English. It uses react-dom's own root and act(), like the other client tests; this
// project doesn't use Testing Library.
//
//   const screen = createScreen();          in beforeEach
//   screen.show(<LineCard ... />);
//   screen.click(screen.button('Report a problem'));
//   screen.close();                         in afterEach
//
// The screen stands in a plant: by default one with a new install's modules on and no pages
// declared. A test that needs another gives it: screen.show(ui, { plant: { modules, registry } }).
//
// A screen that talks to the server gets a stand-in for it: the screen's own hooks and
// the API client run as they are, and only the network is replaced.
//
//   const server = fakeServer({ 'GET /lines/:id/issues': { issues: [] } });
//   ...
//   expect(server.sent('POST', '/lines/m1/issues')[0].body.description).toBe('Product jam');

/* eslint-disable testing-library/no-unnecessary-act, testing-library/no-node-access */

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { ThemeProvider } from 'styled-components';

import { ConfirmProvider } from '../components/app/common/Modal/ConfirmProvider';
import { SignatureProvider } from '../components/app/common/Modal/SignatureProvider';
import PlantSettingsContext, { UNLOADED_SETTINGS, plantSettingsValue } from '../components/app/context/PlantSettingsContext';
import { NoticeProvider } from '../components/app/common/Notices/NoticeProvider';
import '../i18n';
import { theme } from '../styles/app/theme';
import apiClient from '../utils/apiClient';
import { clearApiCache } from '../utils/apiUtils';
import { clearProblemsCache } from '../hooks/useProblemsCache';
import { clearFormsCache } from '../hooks/useFormSetup';
import { clearCallKindsCache } from '../hooks/useCallKinds';
import { clearListsCache } from '../hooks/useList';
import { clearDemoInfo } from '../hooks/useDemoInfo';

const clean = text => (text || '').replace(/\s+/g, ' ').trim();

// The plant a screen is shown in unless the test says otherwise: settings that have arrived,
// with the modules a new install has on
const TEST_PLANT = {
  ...UNLOADED_SETTINGS,
  loaded: true,
  modules: { changeovers: true, quality: true, pm: true, parameters: true, merlin: true }
};

export function createScreen() {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  // The lists the app keeps between screens (the problems, the lines) start empty, so a
  // test reads what its own fake server answers and not what the test before it loaded
  clearApiCache();
  clearProblemsCache();
  clearFormsCache();
  clearCallKindsCache();
  clearListsCache();
  clearDemoInfo();
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  let location = null;

  function Location() {
    location = useLocation();
    return null;
  }

  /** Every element in the page (windows open outside the container), innermost last */
  const all = selector => [...document.body.querySelectorAll(selector)];

  return {
    container,
    /** Show it at an address of the app */
    show(ui, { route = '/', plant = {} } = {}) {
      act(() => root.render(
        <ThemeProvider theme={theme}>
          <MemoryRouter initialEntries={[route]}>
            <PlantSettingsContext.Provider value={plantSettingsValue({ ...TEST_PLANT, ...plant })}>
                <NoticeProvider>
                  <ConfirmProvider>
                    <SignatureProvider>
                      <Location />
                      {ui}
                    </SignatureProvider>
                  </ConfirmProvider>
                </NoticeProvider>
            </PlantSettingsContext.Provider>
          </MemoryRouter>
        </ThemeProvider>
      ));
    },
    /** Let promises settle (a save, a list that loads) and show what follows */
    async settle() {
      // A few turns: an answer from the server often starts a second request
      for (let turn = 0; turn < 3; turn++) {
        await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
      }
    },
    /** Where the app is now: { pathname, search } */
    location: () => location,
    /** Everything the page says, as one line */
    text: () => clean(document.body.textContent),
    /** The button with these words or this name (aria-label), or undefined */
    button: name => all('button').find(b => clean(b.textContent) === name || b.getAttribute('aria-label') === name),
    /** The innermost element that says exactly this */
    byText: words => all('*').reverse().find(el => clean(el.textContent) === words),
    /** The field with this label */
    field(label) {
      const named = all('label').find(l => clean(l.textContent).replace(/\s*\*$/, '') === label);
      return named?.htmlFor ? document.getElementById(named.htmlFor) : named?.querySelector('input, textarea, select')
        || all(`[aria-label="${label}"]`)[0];
    },
    click(element) {
      act(() => element.click());
    },
    /** Type into a field, or pick a value in a list or a tick box */
    type(element, value) {
      const property = element.type === 'checkbox' ? 'checked' : 'value';
      const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), property).set;
      act(() => {
        setter.call(element, value);
        element.dispatchEvent(new Event(element.tagName === 'SELECT' || property === 'checked' ? 'change' : 'input', { bubbles: true }));
        if (property === 'checked') element.dispatchEvent(new Event('click', { bubbles: true }));
      });
    },
    close() {
      act(() => root.unmount());
      container.remove();
    }
  };
}

/** An answer the server refuses with: fakeServer({ 'PUT /x': refuse(409, 'CONFLICT', { reason: 'ALREADY_RESOLVED' }) }) */
export const refuse = (status, code, details = {}, message = 'Refused') => ({ refused: { status, code, details, message } });

/**
 * Stands in for the server. routes: { 'GET /lines/:id/issues': answer }, where the
 * answer is the `data` of the server's reply, a function of the request that returns it,
 * or refuse(...). A request with no route gets an empty success, so the look-ups a screen
 * makes in passing don't fail a test. Returns what was asked: calls, and sent(method, path).
 */
export function fakeServer(routes = {}) {
  const calls = [];
  const patterns = Object.entries(routes).map(([key, answer]) => {
    const [method, path] = key.split(' ');
    return { method, path: new RegExp(`^${path.replace(/:[A-Za-z]+/g, '[^/]+')}$`), answer };
  });
  apiClient.defaults.adapter = async (config) => {
    const method = config.method.toUpperCase();
    const url = config.url.replace(/\?.*$/, '');
    let body = config.data;
    if (body instanceof FormData) body = Object.fromEntries(body.entries());
    else if (typeof body === 'string') body = JSON.parse(body);
    // (the headers the screen set itself, such as a shared tablet's token)
    const headers = config.headers?.toJSON ? config.headers.toJSON() : { ...(config.headers || {}) };
    const request = { method, url, params: config.params, body, headers };
    calls.push(request);
    const route = patterns.find(r => r.method === method && r.path.test(url));
    const answer = typeof route?.answer === 'function' ? route.answer(request) : route?.answer || {};
    // refuse(...) makes an object; an answer of the server's own can count its "refused" rows
    if (answer.refused && typeof answer.refused === 'object') {
      const { status, code, details, message } = answer.refused;
      const error = Object.assign(new Error(message), { isAxiosError: true, config });
      error.response = { status, config, headers: {}, data: { status: 'error', message, code, details } };
      throw error;
    }
    return { status: 200, statusText: 'OK', headers: {}, config, data: { status: 'success', message: 'OK', data: answer } };
  };
  return { calls, sent: (method, path) => calls.filter(c => c.method === method && c.url === path) };
}
