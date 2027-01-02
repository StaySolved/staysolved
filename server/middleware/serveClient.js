// server/middleware/serveClient.js
// Serves the built React app (client/build) from this server, so one process (and one
// Docker container) runs the whole app. In development the React dev server
// on port 3000 serves the client instead, and this does nothing.
//
// - /static/*: the hashed scripts and styles, cached for a year
// - other files in the build (icons, demo screenshots): cached for an hour
// - robots.txt and sitemap.xml: written by services/siteService.js
// - every other page: index.html with that page's head tags (title, description, link
//   previews, noindex), never cached, so a new version shows at once. The demo site's public
//   pages go out with their words in them, drawn when the client was built
//   (client/scripts/prerender.mjs), for whoever reads a page without running its code

const fs = require('fs');
const path = require('path');
const express = require('express');
const { headTags, isPublicPage, robotsTxt, sitemapXml } = require('../services/siteService');
const config = require('../config');

// Paths that belong to the server, not to the app's pages
const SERVER_PATHS = /^\/(api|socket\.io|uploads)(\/|$)/;

const EMPTY_ROOT = '<div id="root"></div>';

/** The public pages as the build drew them: { '/': html, ... }, or {} for a build without them */
function drawnPages(buildDir) {
  const file = path.join(buildDir, '.public-pages.json');
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
}

const escapeTitle = text => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;');

function serveClient(buildDir) {
  const router = express.Router();
  const indexFile = path.join(buildDir, 'index.html');
  const template = fs.readFileSync(indexFile, 'utf8');
  const builtAt = fs.statSync(indexFile).mtime;
  const drawn = drawnPages(buildDir);

  const page = (req) => {
    const { title, tags } = headTags(req.path, req);
    const words = (isPublicPage(req.path) && drawn[req.path]) || '';
    // (functions, so that a "$" in the text stays a "$")
    return template
      .replace(/<title>[^<]*<\/title>/, () => `<title>${escapeTitle(title)}</title>`)
      .replace(/<meta name="?staysolved-seo"?[^>]*>/, () => tags)
      .replace(EMPTY_ROOT, () => `<div id="root">${words}</div>`);
  };

  router.get('/robots.txt', (req, res) => {
    res.type('text/plain').set('Cache-Control', 'public, max-age=3600').send(robotsTxt(req));
  });

  router.get('/sitemap.xml', (req, res, next) => {
    const xml = sitemapXml(req, builtAt);
    if (!xml) return next();
    return res.type('application/xml').set('Cache-Control', 'public, max-age=3600').send(xml);
  });

  router.use('/static', express.static(path.join(buildDir, 'static'), {
    index: false, immutable: true, maxAge: '1y'
  }));
  router.use(express.static(buildDir, { index: false, maxAge: '1h' }));

  router.get('*', (req, res, next) => {
    // Not a page: server routes, and missing files (anything with an extension)
    if (SERVER_PATHS.test(req.path) || path.extname(req.path) || !req.accepts('html')) return next();
    // /install/ is /install: one address for each public page
    const bare = req.path.replace(/\/+$/, '');
    if (bare && bare !== req.path && isPublicPage(bare)) {
      return res.redirect(301, `${bare}${req.originalUrl.slice(req.path.length)}`);
    }
    res.set('Cache-Control', 'no-cache');
    return res.type('html').send(page(req));
  });

  return router;
}

/**
 * The serving middleware in production (or with CLIENT_BUILD_DIR set) when a client
 * build exists, otherwise null. In development an old build is never served by mistake.
 */
function clientBuildMiddleware() {
  if (config.NODE_ENV !== 'production' && !process.env.CLIENT_BUILD_DIR) return null;
  const buildDir = path.resolve(process.env.CLIENT_BUILD_DIR || path.join(__dirname, '..', '..', 'client', 'build'));
  return fs.existsSync(path.join(buildDir, 'index.html')) ? serveClient(buildDir) : null;
}

module.exports = { serveClient, clientBuildMiddleware };
