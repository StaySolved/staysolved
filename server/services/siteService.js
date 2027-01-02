// server/services/siteService.js
// What search engines and link previews see.
//
// The app is a single-page React app, so the server writes each page's title,
// description, canonical address, link preview (Open Graph, Twitter) and structured data
// (JSON-LD) into index.html before sending it (middleware/serveClient.js). Social sites
// don't run JavaScript, so this is the only way their previews show the right text.
//
// Only the public pages of the demo site (DEMO_MODE, a simulator database) can be
// indexed: the landing page and the install guide. Every other page says noindex, which a
// crawler can only read on a page it may open, so the demo site's robots.txt lets it in.
// A plant's own install keeps crawlers out altogether.

const { APP_NAME } = require('../constants/app');
const { isDemoMode } = require('../config/demoMode');

/** The public site's address without a trailing slash, from SITE_URL or the request */
function siteUrl(req) {
  const configured = (process.env.SITE_URL || '').replace(/\/+$/, '');
  if (configured) return configured;
  return req ? `${req.protocol}://${req.get('host')}` : '';
}

/** Where the source code lives (the GitHub repository), or '' until it's public */
const githubUrl = () => process.env.GITHUB_URL || '';

const OG_IMAGE = '/og-image.png';

// The pages the demo site lets search engines index. Titles stay under 60 characters
// and descriptions under 160, so search results show them whole.
const PUBLIC_PAGES = {
  '/': {
    title: `${APP_NAME}: open-source issue tracking for manufacturing`,
    description: 'Free, open-source app for the plant floor: log machine problems, track repairs, preventive maintenance, changeovers and quality holds. Try the live demo.'
  },
  '/install': {
    title: `Install ${APP_NAME} on your own server with Docker`,
    description: `Run ${APP_NAME} on a laptop, a plant server or a cloud VM with one Docker command. MongoDB is the only requirement. Free and open source (AGPL-3.0).`
  }
};

const escapeHtml = value => String(value)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** True when this page may be indexed: a public page on the demo site */
const isPublicPage = pagePath => isDemoMode() && Object.prototype.hasOwnProperty.call(PUBLIC_PAGES, pagePath);

/** Structured data for search engines: the product as free software */
function structuredData(base) {
  const code = githubUrl();
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'SoftwareApplication',
        name: APP_NAME,
        description: PUBLIC_PAGES['/'].description,
        url: `${base}/`,
        applicationCategory: 'BusinessApplication',
        applicationSubCategory: 'Manufacturing maintenance and issue tracking',
        operatingSystem: 'Linux, Windows, macOS (Docker)',
        image: `${base}${OG_IMAGE}`,
        license: 'https://www.gnu.org/licenses/agpl-3.0.html',
        isAccessibleForFree: true,
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
        ...(code && { sameAs: [code] })
      },
      ...(code ? [{
        '@type': 'SoftwareSourceCode',
        name: APP_NAME,
        codeRepository: code,
        programmingLanguage: ['JavaScript', 'Node.js', 'React'],
        license: 'https://www.gnu.org/licenses/agpl-3.0.html'
      }] : []),
      { '@type': 'WebSite', name: APP_NAME, url: `${base}/` }
    ]
  };
}

/**
 * The tags for one page's <head>: the indexable ones for public pages, noindex for the rest.
 * @returns {{ title: string, tags: string }}
 */
function headTags(pagePath, req) {
  // Tells the app at once that this is the demo site, so the landing page shows without
  // waiting for /api/demo (client/src/utils/site.js)
  const siteFlag = isDemoMode() ? '<meta name="staysolved-site" content="demo" />' : '<meta name="staysolved-site" content="install" />';
  if (!isPublicPage(pagePath)) {
    return { title: APP_NAME, tags: `${siteFlag}\n    <meta name="robots" content="noindex, nofollow" />` };
  }
  const base = siteUrl(req);
  const page = PUBLIC_PAGES[pagePath];
  const url = `${base}${pagePath}`;
  const title = escapeHtml(page.title);
  const description = escapeHtml(page.description);
  const image = escapeHtml(`${base}${OG_IMAGE}`);
  const json = JSON.stringify(structuredData(base)).replace(/</g, '\\u003c');
  return {
    title: page.title,
    tags: [
      siteFlag,
      `<meta name="description" content="${description}" />`,
      '<meta name="robots" content="index, follow, max-image-preview:large" />',
      `<link rel="canonical" href="${escapeHtml(url)}" />`,
      '<meta property="og:type" content="website" />',
      `<meta property="og:site_name" content="${escapeHtml(APP_NAME)}" />`,
      `<meta property="og:title" content="${title}" />`,
      `<meta property="og:description" content="${description}" />`,
      `<meta property="og:url" content="${escapeHtml(url)}" />`,
      `<meta property="og:image" content="${image}" />`,
      '<meta property="og:image:width" content="1200" />',
      '<meta property="og:image:height" content="630" />',
      `<meta property="og:image:alt" content="${escapeHtml(`${APP_NAME} machine board with open issues on three lines`)}" />`,
      '<meta name="twitter:card" content="summary_large_image" />',
      `<meta name="twitter:title" content="${title}" />`,
      `<meta name="twitter:description" content="${description}" />`,
      `<meta name="twitter:image" content="${image}" />`,
      `<script type="application/ld+json">${json}</script>`
    ].join('\n    ')
  };
}

// What the public pages ask the server for as they open (App.js, useDemoInfo.js). A crawler
// that may not ask draws the page without the answer; a test holds the two together
// (client/src/publicPages.test.js, tests/site.test.js)
const PUBLIC_API = ['/api/demo', '/api/auth/me'];

/**
 * robots.txt: nothing on a plant's own install. On the demo site everything but the API,
 * so the sitemap, the icons and a shared link with ?utm_source=... on its end are open too,
 * and the app's other pages say noindex themselves.
 */
function robotsTxt(req) {
  if (!isDemoMode()) return 'User-agent: *\nDisallow: /\n';
  return [
    'User-agent: *',
    ...PUBLIC_API.map(p => `Allow: ${p}$`),
    'Disallow: /api/',
    'Disallow: /uploads/',
    'Disallow: /socket.io/',
    '',
    `Sitemap: ${siteUrl(req)}/sitemap.xml`,
    ''
  ].join('\n');
}

/** sitemap.xml: the demo site's public pages, or null on a plant's own install */
function sitemapXml(req, lastModified) {
  if (!isDemoMode()) return null;
  const base = siteUrl(req);
  const urls = Object.keys(PUBLIC_PAGES).map(p => [
    '  <url>',
    `    <loc>${escapeHtml(`${base}${p}`)}</loc>`,
    ...(lastModified ? [`    <lastmod>${lastModified.toISOString().slice(0, 10)}</lastmod>`] : []),
    '  </url>'
  ].join('\n'));
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
}

module.exports = { siteUrl, githubUrl, headTags, robotsTxt, sitemapXml, isPublicPage, PUBLIC_PAGES };
