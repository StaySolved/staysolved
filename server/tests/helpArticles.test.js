// tests/helpArticles.test.js
// The Help articles that come with the app (seeds/help, services/helpArticleService.js):
// each is whole and in every language, names only what a screen shows, reaches a new
// install and an older one, speaks the plant's words, shows to the people who can use what
// it is about, and stays the plant's once the plant changes it.

const fs = require('fs');
const path = require('path');
const { startTestApp, stopTestApp, createAdminAgent, createAgentWithPermissions } = require('./helpers/testApp');
const { expectStatus } = require('./helpers/fixtures');
const { HELP_ARTICLES, HELP_LANGUAGES } = require('../seeds/help');
const { HELP_CATEGORIES } = require('../constants/help');
const { SWITCH_KEYS: MODULE_KEYS } = require('../modules');
const { SYSTEM_PERMISSIONS } = require('../config/permissions');
const { clearCache } = require('../services/plantSettingsService');
const HelpArticle = require('../models/HelpArticle');
const helpArticles = require('../services/helpArticleService');

const CLIENT = path.join(__dirname, '..', '..', 'client', 'src');
const SLUGS = HELP_ARTICLES.map(article => article.slug);

/** Every line of a language's screens, by namespace file */
// The plant's word as {{line}}, whether a sentence starts with it ({{Line}}) or not
const plainWords = text => text.replace(/\{\{(\w)(\w*)\}\}/g, (whole, first, rest) => `{{${first.toLowerCase()}${rest}}}`);
const screenWords = (language) => {
  const dir = path.join(CLIENT, 'locales', language);
  const words = new Set();
  const collect = (node) => {
    if (typeof node === 'string') words.add(plainWords(node.trim()));
    else Object.values(node).forEach(collect);
  };
  fs.readdirSync(dir).filter(file => file.endsWith('.json')).forEach(file => collect(JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'))));
  return words;
};
const textsOf = part => [part.title, part.overview, part.additionalContent, ...(part.steps || []).flatMap(step => [step.title, step.description])].filter(Boolean);
/** What an article puts in bold: the buttons, menus and headings it names */
const namedOnScreen = part => textsOf(part).flatMap(text => [...text.matchAll(/<strong>(.*?)<\/strong>/g)].map(match => match[1]))
  .flatMap(name => name.replace(/&gt;/g, '>').replace(/&amp;/g, '&').split(' > '))
  // The screens' own lines write the plant's word as {{line}}
  .map(name => plainWords(name).trim());

describe('the articles as written', () => {
  test('each has an address of its own, a place in the Help Center and someone to read it', () => {
    expect(new Set(SLUGS).size).toBe(SLUGS.length);
    HELP_ARTICLES.forEach((article) => {
      expect([article.slug, article.slug]).toEqual([article.slug, expect.stringMatching(/^[a-z0-9-]+$/)]);
      expect([article.slug, HELP_CATEGORIES]).toEqual([article.slug, expect.arrayContaining([article.category])]);
      if (article.module) expect([article.slug, MODULE_KEYS]).toEqual([article.slug, expect.arrayContaining([article.module])]);
      (article.permissions || []).forEach(key => expect([article.slug, key, Boolean(SYSTEM_PERMISSIONS[key])]).toEqual([article.slug, key, true]));
      expect([article.slug, article.overview.length > 40, article.steps.length >= 2]).toEqual([article.slug, true, true]);
    });
  });

  test('the client lists the same categories, and names each in every language', () => {
    const client = fs.readFileSync(path.join(CLIENT, 'constants', 'help.js'), 'utf8');
    expect([...client.matchAll(/^ {2}'(.+)',?$/gm)].map(match => match[1])).toEqual(HELP_CATEGORIES);
    ['en', ...Object.keys(HELP_LANGUAGES)].forEach((language) => {
      const named = JSON.parse(fs.readFileSync(path.join(CLIENT, 'locales', language, 'help.json'), 'utf8')).categories;
      expect([language, Object.keys(named)]).toEqual([language, expect.arrayContaining(HELP_CATEGORIES)]);
    });
  });

  test('each is in every language, step for step, with that language\'s words for the plant', () => {
    Object.entries(HELP_LANGUAGES).forEach(([language, { terms, articles }]) => {
      const screens = JSON.parse(fs.readFileSync(path.join(CLIENT, 'locales', language, 'common.json'), 'utf8')).terms;
      expect(terms).toEqual(screens);
      expect(Object.keys(articles).sort()).toEqual([...SLUGS].sort());
      HELP_ARTICLES.forEach((article) => {
        const other = articles[article.slug];
        expect([article.slug, other.steps.length, Boolean(other.title && other.overview), Boolean(other.additionalContent)])
          .toEqual([article.slug, article.steps.length, true, Boolean(article.additionalContent)]);
      });
    });
  });

  test('what an article names in bold is on a screen, in each language', () => {
    const missing = [];
    const check = (language, slug, part) => {
      const words = screenWords(language);
      namedOnScreen(part).filter(name => !words.has(name)).forEach(name => missing.push(`${language} ${slug}: ${name}`));
    };
    HELP_ARTICLES.forEach((article) => {
      check('en', article.slug, article);
      Object.entries(article.translations || {}).forEach(([language, part]) => check(language, article.slug, part));
    });
    expect(missing).toEqual([]);
  });

  test('"Go to this page" leads to a page of the app', () => {
    // The app's pages are the ones its modules declare (modules/index.js);
    // "/users/*" and "/training/manage/:tab" as the patterns they are
    const pages = require('../modules').PAGES.map(page => new RegExp(`^${page.path.replace(/\/\*$/, '(/.*)?').replace(/:\w+/g, '[^/]+')}$`));
    HELP_ARTICLES.filter(article => article.pageRoute).forEach((article) => {
      const page = article.pageRoute.split('?')[0];
      expect([article.slug, pages.some(pattern => pattern.test(page))]).toEqual([article.slug, true]);
    });
  });

  test('the first-use tour stops at pages of the app, in one order, and rings what a page has', () => {
    const stops = HELP_ARTICLES.filter(article => article.tour);
    expect(new Set(stops.map(article => article.tour)).size).toBe(stops.length);
    const marked = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => (entry.isDirectory()
      ? marked(path.join(dir, entry.name))
      : entry.name.endsWith('.js') ? [...fs.readFileSync(path.join(dir, entry.name), 'utf8').matchAll(/data-tour="([^"]+)"/g)].map(match => match[1]) : []));
    const marks = new Set(marked(path.join(CLIENT, 'components')));
    stops.forEach((article) => {
      expect([article.slug, Boolean(article.pageRoute)]).toEqual([article.slug, true]);
      if (article.tourTarget) expect([article.slug, marks.has(article.tourTarget)]).toEqual([article.slug, true]);
    });
  });

  test('no article calls the times people enter "downtime"', () => {
    HELP_ARTICLES.forEach((article) => {
      [article, ...Object.values(article.translations || {})].forEach((part) => {
        expect([article.slug, /downtime|tiempo (de )?(paro|inactividad)/i.test(textsOf(part).join(' '))]).toEqual([article.slug, false]);
      });
    });
  });
});

describe('in a plant', () => {
  let app;
  let admin;
  let operator;
  const setModules = modules => admin.put('/api/plant-settings/modules').send({ modules });
  const setWords = (line, inSpanish) => admin.put('/api/plant-settings/terminology').send({
    terminology: {
      line,
      tooling: { singular: 'Tooling', plural: 'Tooling' },
      product: { singular: 'Product', plural: 'Products' },
      setupSheet: { singular: 'Setup Sheet', plural: 'Setup Sheets' }
    },
    terminologyNames: inSpanish ? { es: { line: inSpanish } } : {}
  });
  const slugsSeenBy = async agent => (await agent.get('/api/help/categories')).body.data.categories
    .flatMap(category => category.articles.map(article => article.slug));
  const find = async (agent, q) => (await agent.get('/api/help/search').query({ q })).body.data.articles.map(article => article.slug);
  const stored = slug => HelpArticle.findOne({ slug });

  beforeAll(async () => {
    app = await startTestApp();
    admin = await createAdminAgent(app);
    operator = await createAgentWithPermissions(app, ['VIEW_DASHBOARD', 'VIEW_LINES'], { email: 'operator@test.local', roleKey: 'help_operator' });
    await helpArticles.syncBuiltInArticles();
  });
  afterAll(async () => {
    clearCache();
    await stopTestApp();
  });

  test('they are all there, once, however often the server starts', async () => {
    expect(await helpArticles.syncBuiltInArticles()).toEqual({ added: 0, updated: 0 });
    const kept = await HelpArticle.find({ builtIn: true }).lean();
    expect(kept.map(article => article.slug).sort()).toEqual([...SLUGS].sort());
    kept.forEach(article => expect([article.slug, article.isPublished, article.createdBy]).toEqual([article.slug, true, undefined]));
  });

  test('a person sees the articles for what they can use; a module that is off hides its own', async () => {
    const forOperator = await slugsSeenBy(operator);
    expect(forOperator).toEqual(expect.arrayContaining(['sign-in', 'report-a-problem', 'fix-a-problem', 'something-is-missing']));
    ['set-up-your-plant', 'people-and-sign-in', 'pm-areas', 'find-where-problems-come-from'].forEach(slug => expect(forOperator).not.toContain(slug));
    expect((await operator.get('/api/help/articles/set-up-your-plant')).status).toBe(404);
    expect((await operator.get('/api/help/articles/report-a-problem')).status).toBe(200);

    // An administrator sees every article of the modules that are on
    const forAdmin = await slugsSeenBy(admin);
    expect(forAdmin).toEqual(expect.arrayContaining(['set-up-your-plant', 'pm-areas', 'quality-disposition']));
    expect(forAdmin).not.toContain('kaizen-review');
    await expectStatus(await setModules({ kaizen: true, quality: false }), 200);
    const afterwards = await slugsSeenBy(admin);
    expect(afterwards).toContain('kaizen-review');
    expect(afterwards).not.toContain('quality-disposition');
    expect(await find(admin, 'disposition')).not.toContain('quality-disposition');
    await expectStatus(await setModules({ kaizen: false, quality: true }), 200);
  });

  test('the Help Center lists its categories in its own order, first day first', async () => {
    const categories = (await admin.get('/api/help/categories')).body.data.categories.map(category => category._id);
    expect(categories[0]).toBe('Getting Started');
    expect(categories).toEqual(HELP_CATEGORIES.filter(category => categories.includes(category)));
  });

  test('they say "line" where the plant does, in each language', async () => {
    // "Line" until the plant picks its own word
    expect((await stored('report-a-problem')).title).toBe('Report a problem on a line');
    expect((await stored('machines-tooling-products')).steps[0].description).toContain('Add New Line');
    // The plant's word in each language, as on the screens: its own where it gave one
    await expectStatus(await setWords({ singular: 'Machine', plural: 'Machines' }, { singular: 'Máquina', plural: 'Máquinas' }), 200);
    const article = await stored('report-a-problem');
    expect(article.title).toBe('Report a problem on a machine');
    expect(JSON.stringify(article.toObject())).not.toMatch(/\{\{/);
    expect(article.translations.get('es').title).toMatch(/máquina/);
    // ...and the language's own word where the plant kept the default
    await expectStatus(await setWords({ singular: 'Line', plural: 'Lines' }), 200);
    expect((await stored('report-a-problem')).translations.get('es').title).toMatch(/línea/);
  });

  test('search finds an article as the person types, in their language too', async () => {
    expect(await find(operator, 'passw')).toEqual(expect.arrayContaining(['sign-in', 'your-profile']));
    expect((await find(operator, 'report prob'))[0]).toBe('report-a-problem');
    expect(await find(operator, 'contrasena')).toContain('sign-in');
    expect(await find(operator, 'xyzzy')).toEqual([]);
    // Nothing a person may not read
    expect(await find(operator, 'roles')).not.toContain('roles-and-permissions');
  });

  test('a plant may change one or hide one, and take its change back; it can\'t delete one', async () => {
    const original = await stored('shift-report');
    const id = String(original._id);
    const body = { title: original.title, category: original.category, overview: original.overview };

    // Hiding it is not a change of its words
    await expectStatus(await admin.put(`/api/help/admin/articles/${id}`).send({ ...body, isPublished: false }), 200);
    expect((await stored('shift-report')).changedByPlant).toBe(false);
    expect(await slugsSeenBy(admin)).not.toContain('shift-report');
    await helpArticles.syncBuiltInArticles();
    expect((await stored('shift-report')).isPublished).toBe(false);
    await expectStatus(await admin.put(`/api/help/admin/articles/${id}`).send({ ...body, isPublished: true }), 200);

    // Changing its words makes it the plant's: the app leaves it alone
    await expectStatus(await admin.put(`/api/help/admin/articles/${id}`).send({ ...body, overview: 'Our supervisors fill this in at 5:45.', builtIn: false, module: 'kaizen' }), 200);
    const changed = await stored('shift-report');
    expect([changed.changedByPlant, changed.builtIn, changed.module]).toEqual([true, true, undefined]);
    await HelpArticle.updateOne({ _id: id }, { $set: { builtInHash: 'an older version' } });
    await helpArticles.syncBuiltInArticles();
    expect((await stored('shift-report')).overview).toBe('Our supervisors fill this in at 5:45.');

    const refused = await admin.delete(`/api/help/admin/articles/${id}`);
    expect([refused.status, refused.body.code]).toEqual([409, 'BUILT_IN_ARTICLE']);

    await expectStatus(await admin.post(`/api/help/admin/articles/${id}/reset`), 200);
    const restored = await stored('shift-report');
    expect([restored.overview, restored.changedByPlant]).toEqual([original.overview, false]);
    // Only for an article that came with the app
    const own = await expectStatus(await admin.post('/api/help/admin/articles').send({ title: 'Changing the film roll', category: 'Operations', overview: 'Stop the wrapper first.', isPublished: true, builtIn: true }), 200);
    expect(own.body.data.article.builtIn).toBe(false);
    expect((await admin.post(`/api/help/admin/articles/${own.body.data.article._id}/reset`)).status).toBe(400);
    expect((await admin.delete(`/api/help/admin/articles/${own.body.data.article._id}`)).status).toBe(200);
  });

  test('the first-use tour walks a person through the pages they can use, and is offered once', async () => {
    const tourOf = async agent => (await agent.get('/api/help/tour')).body.data.stops;
    const forOperator = await tourOf(operator);
    expect(forOperator.map(stop => stop.slug)).toEqual(['find-your-way', 'report-a-problem', 'fix-a-problem', 'waiting-for-me', 'timeline', 'your-profile']);
    expect(forOperator[0]).toMatchObject({ pageRoute: '/dashboard', target: 'board-legend', title: 'Find your way around' });
    expect(forOperator[0].translations.es.title).toBeTruthy();
    expect(forOperator[0].steps).toBeUndefined();

    // An administrator's tour covers each role's daily pages, and a module's page while it is
    // on; the set-up pages are left to "Set up your plant", its one stop for them
    const forAdmin = (await tourOf(admin)).map(stop => stop.slug);
    expect(forAdmin).toEqual(expect.arrayContaining(['shift-report', 'preventive-maintenance', 'plant-numbers', 'checks', 'actions', 'set-up-your-plant']));
    for (const setUp of ['plant-settings', 'people-and-sign-in', 'roles-and-permissions', 'machines-tooling-products', 'problem-lists']) expect(forAdmin).not.toContain(setUp);
    expect(forAdmin).not.toContain('kaizen-ideas');
    await expectStatus(await setModules({ kaizen: true, hr: true }), 200);
    expect((await tourOf(admin)).map(stop => stop.slug)).toContain('kaizen-ideas');
    // My leave is everyone's while HR is on
    expect((await tourOf(operator)).map(stop => stop.slug)).toContain('my-leave');
    await expectStatus(await setModules({ kaizen: false, hr: false }), 200);
    // A page everyone may read is a stop only for those it is a daily page for: the plant's
    // actions for whoever follows them, the checks for whoever plans them
    const follows = await createAgentWithPermissions(app, ['VIEW_DASHBOARD', 'VIEW_LINES', 'VIEW_CHECKS', 'VIEW_ACTIONS'], { email: 'follows@test.local', roleKey: 'help_follows' });
    const forFollower = (await tourOf(follows)).map(stop => stop.slug);
    expect(forFollower).toContain('actions');
    expect(forFollower).not.toContain('checks');
    expect((await tourOf(operator)).map(stop => stop.slug)).not.toContain('actions');
    // A stop the plant hid is left out
    const profile = await stored('your-profile');
    await expectStatus(await admin.put(`/api/help/admin/articles/${profile._id}`).send({ title: profile.title, category: profile.category, overview: profile.overview, isPublished: false }), 200);
    expect((await tourOf(operator)).map(stop => stop.slug)).not.toContain('your-profile');
    await expectStatus(await admin.put(`/api/help/admin/articles/${profile._id}`).send({ title: profile.title, category: profile.category, overview: profile.overview, isPublished: true }), 200);

    // Offered once: the person's record keeps the answer
    const User = require('../models/User');
    const before = await User.findOne({ email: 'operator@test.local' }).lean();
    expect(before.tourSeenAt).toBeUndefined();
    await expectStatus(await operator.put('/api/users/me/tour'), 200);
    const first = (await User.findOne({ email: 'operator@test.local' }).lean()).tourSeenAt;
    expect(first).toBeInstanceOf(Date);
    await expectStatus(await operator.put('/api/users/me/tour'), 200);
    expect((await User.findOne({ email: 'operator@test.local' }).lean()).tourSeenAt).toEqual(first);
  });

  test('a new version of the app brings its articles up to date', async () => {
    await HelpArticle.updateOne({ slug: 'timeline' }, { $set: { overview: 'What an older version said.', builtInHash: 'an older version' } });
    await HelpArticle.deleteOne({ slug: 'wall-display' });
    expect(await helpArticles.syncBuiltInArticles()).toEqual({ added: 1, updated: 1 });
    expect((await stored('timeline')).overview).not.toBe('What an older version said.');
    expect(await stored('wall-display')).toBeTruthy();
  });
});
