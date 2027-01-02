// client/src/prerender.js
// Draws the demo site's public pages to HTML while the client is built
// (scripts/prerender.mjs), and the server puts it into the page it sends
// (server/middleware/serveClient.js). So the words are there before the app's code has
// loaded: a visitor sees them sooner, and a search engine or an AI assistant that runs no
// JavaScript can read them. React draws the same components over them as it starts.
//
// What it draws is what React draws first: in English, before /api/demo has said which
// plant this is (so without the pictures, which are the plant's own).

// 1. React and React hooks
import React from 'react';

// 3. Third-party libraries
import { renderToString } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom';
import { ServerStyleSheet, ThemeProvider } from 'styled-components';

// 5. API and utilities
import './i18n';
import { PUBLIC_PATHS } from './utils/site';

// 9. Local/child components
import InstallPage from './components/landing/InstallPage';
import LandingPage from './components/landing/LandingPage';

// 10. Local constants/config
import { theme } from './styles/app/theme';

const PAGES = { '/': LandingPage, '/install': InstallPage };

// styled-components marks its rules so that the browser's copy can take them over. These
// are only for the moment before React draws, so the marks go: taken over, they would mix
// with the app's own rules in another order.
const plainCss = tags => tags
  .replace(/<\/?style[^>]*>/g, '')
  .replace(/data-styled\.g\d+\[id="[^"]*"\]\{content:"[^"]*"\}/g, '')
  .replace(/\/\*!sc\*\//g, '')
  .replace(/\n+/g, '\n')
  .trim();

/** One public page as HTML with its own styles, to stand inside <div id="root"> */
export function renderPage(path) {
  const Page = PAGES[path];
  const sheet = new ServerStyleSheet();
  try {
    const html = renderToString(sheet.collectStyles(
      <ThemeProvider theme={theme}>
        <StaticRouter location={path}>
          <div className="App"><Page /></div>
        </StaticRouter>
      </ThemeProvider>
    ));
    return `<style>${plainCss(sheet.getStyleTags())}</style>${html}`;
  } finally {
    sheet.seal();
  }
}

/** Every public page: { '/': html, '/install': html } */
export const renderPublicPages = () => Object.fromEntries(PUBLIC_PATHS.map(path => [path, renderPage(path)]));
