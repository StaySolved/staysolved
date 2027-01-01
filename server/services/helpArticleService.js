// services/helpArticleService.js
// The Help Center's articles: the ones that come with the app, and the plant's own.
//
// - The app's articles are written in seeds/help (English) and seeds/helpTranslations.
//   syncBuiltInArticles() keeps each database's copies in step with the version running:
//   at every start, when the first administrator is made, when a demo plant is built, and
//   when the plant changes its words (a built-in article says "line" where the plant does).
// - A plant may change or hide one. A changed article is the plant's: the app leaves it
//   alone until an admin asks for the app's version again (resetToBuiltIn). It can't be
//   deleted, because the next start would bring it back; hiding it is "unpublish".
// - A person sees the published articles for what they can use: the module is on and
//   they hold one of the article's permissions (readable).

const crypto = require('crypto');
const HelpArticle = require('../models/HelpArticle');
const { HELP_ARTICLES, HELP_LANGUAGES } = require('../seeds/help');
const { HELP_CATEGORIES } = require('../constants/help');
const { TERM_KEYS, DEFAULT_TERMINOLOGY, DEFAULT_AI_NAME, METHOD_NAMES } = require('../constants/terminology');
const { getSettings } = require('./plantSettingsService');
const { APIError } = require('../utils/APIError');
const { logger } = require('../utils/errorHandler');

// What the app owns in a built-in article. Whether it is published, and which roles may
// read it, stay the plant's choice.
const APP_FIELDS = ['title', 'category', 'pageRoute', 'order', 'tags', 'overview', 'steps', 'additionalContent', 'translations', 'module', 'permissions', 'tour'];
// What a person reads: a change to any of these makes a built-in article the plant's
const CONTENT_FIELDS = ['title', 'category', 'pageRoute', 'tags', 'overview', 'additionalContent'];

// ==================== THE PLANT'S WORDS ====================

// "{{line}}" and "{{lines}}" in an article are the plant's word in a sentence;
// "{{Line}}" is the word as the screens show it
const TOKENS = TERM_KEYS.reduce((acc, key) => {
  acc[key] = [key, 'singular'];
  acc[`${key}s`] = [key, 'plural'];
  return acc;
}, {});

const sameWords = (a, b) => a?.singular === b?.singular && a?.plural === b?.plural;
// "Setup Sheet" -> "setup sheet"; a word with capitals inside ("CNC") is kept
const inSentence = text => text.split(' ').map(word => (/[A-Z].*[A-Z]/.test(word) ? word : word.toLowerCase())).join(' ');

/**
 * The plant's four words in a language, worked out as the screens do
 * (client PlantSettingsContext): the word given for that language, else the plant's own
 * word in its default language, else the language's own default.
 */
function wordsIn(settings, language) {
  return TERM_KEYS.reduce((acc, key) => {
    const own = settings.terminology?.[key] || DEFAULT_TERMINOLOGY[key];
    const given = settings.terminologyNames?.[language]?.[key];
    const languageDefault = language === 'en' ? DEFAULT_TERMINOLOGY[key] : HELP_LANGUAGES[language]?.terms?.[key];
    if (given?.singular && given?.plural) acc[key] = given;
    else if (language === (settings.defaultLanguage || 'en')) acc[key] = own;
    else if (sameWords(own, DEFAULT_TERMINOLOGY[key]) && languageDefault) acc[key] = languageDefault;
    else acc[key] = own;
    return acc;
  }, { ai: settings.aiName || DEFAULT_AI_NAME, names: settings.names || {} });
}

/** A text with its "{{line}}" places filled in */
function inPlantWords(text, words) {
  if (typeof text !== 'string') return text;
  return text.replace(/\{\{(\w+)\}\}/g, (whole, name) => {
    // "{{ai}}": what the plant calls the AI assistant
    if (name === 'ai') return words.ai || DEFAULT_AI_NAME;
    // "{{sixs}}", "{{kaizen}}": the plant's own name for the method
    if (METHOD_NAMES[name]) return words.names?.[name] || METHOD_NAMES[name];
    const token = TOKENS[name[0].toLowerCase() + name.slice(1)];
    if (!token) return whole;
    const word = words[token[0]][token[1]];
    return name[0] === name[0].toLowerCase() ? inSentence(word) : word;
  });
}

const partsInWords = (part, words) => ({
  title: inPlantWords(part.title, words),
  overview: inPlantWords(part.overview, words),
  additionalContent: inPlantWords(part.additionalContent, words),
  steps: (part.steps || []).map(step => ({ title: inPlantWords(step.title, words), description: inPlantWords(step.description, words) }))
});

// ==================== KEEPING THEM IN STEP ====================

/** A built-in article as this plant's database holds it, in the plant's words */
function asStored(article, settings) {
  const english = partsInWords(article, wordsIn(settings, 'en'));
  const translations = Object.fromEntries(Object.entries(article.translations || {})
    .map(([language, part]) => [language, partsInWords(part, wordsIn(settings, language))]));
  return {
    title: english.title,
    category: article.category,
    pageRoute: article.pageRoute,
    order: article.order || 0,
    tags: article.tags || [],
    overview: english.overview,
    steps: english.steps.map((step, order) => ({ ...step, order })),
    additionalContent: english.additionalContent,
    translations: Object.keys(translations).length ? translations : undefined,
    module: article.module,
    permissions: article.permissions || [],
    tour: article.tour ? { order: article.tour, ...(article.tourTarget && { target: article.tourTarget }), ...(article.tourFor && { for: article.tourFor }) } : undefined
  };
}

const hashOf = stored => crypto.createHash('sha256').update(JSON.stringify(stored)).digest('hex');

/** $set for what the stored article has, $unset for what it no longer has */
function appFieldsUpdate(stored, extra = {}) {
  const set = { ...extra };
  const unset = {};
  APP_FIELDS.forEach((field) => {
    if (stored[field] === undefined) unset[field] = '';
    else set[field] = stored[field];
  });
  return { $set: set, ...(Object.keys(unset).length && { $unset: unset }) };
}

/**
 * Adds the built-in articles this database doesn't have, and brings the ones the plant
 * hasn't changed up to the version running. A plant's own article at the same address is
 * left alone. Safe to run at any time.
 * @param {{ session?: ClientSession }} [options]
 * @returns {Promise<{ added: number, updated: number }>}
 */
async function syncBuiltInArticles({ session } = {}) {
  const settings = await getSettings();
  const existing = await HelpArticle.find({ slug: { $in: HELP_ARTICLES.map(a => a.slug) } })
    .select('slug builtIn builtInHash changedByPlant').session(session || null).lean();
  const bySlug = new Map(existing.map(article => [article.slug, article]));
  const added = [];
  const updates = [];
  for (const article of HELP_ARTICLES) {
    const stored = asStored(article, settings);
    const builtInHash = hashOf(stored);
    const have = bySlug.get(article.slug);
    if (!have) {
      added.push({ ...stored, slug: article.slug, context: 'app_help', isPublished: true, builtIn: true, builtInHash });
    } else if (have.builtIn && !have.changedByPlant && have.builtInHash !== builtInHash) {
      updates.push({ updateOne: { filter: { _id: have._id }, update: appFieldsUpdate(stored, { builtInHash }) } });
    }
  }
  if (added.length) await HelpArticle.insertMany(added, { session });
  if (updates.length) await HelpArticle.bulkWrite(updates, { session });
  if (added.length || updates.length) logger.info('Built-in help articles in step', { added: added.length, updated: updates.length });
  return { added: added.length, updated: updates.length };
}

/** What a person reads in an article, to tell a real change from a save that changed nothing */
const contentOf = article => JSON.stringify([
  ...CONTENT_FIELDS.map(field => article[field] ?? null),
  (article.steps || []).map(step => [step.title, step.description, step.screenshot?.url || null])
]);

/** The app's own version of a built-in article again, in place of the plant's changes */
async function resetToBuiltIn(article) {
  const source = HELP_ARTICLES.find(a => a.slug === article.slug);
  if (!article.builtIn || !source) throw APIError.validation('This article did not come with the app');
  const stored = asStored(source, await getSettings());
  await HelpArticle.updateOne({ _id: article._id }, appFieldsUpdate(stored, { builtInHash: hashOf(stored), changedByPlant: false }));
  return HelpArticle.findById(article._id);
}

// ==================== WHO READS WHAT ====================

/** A filter for the articles of the modules that are on, whoever asks (Merlin's look-ups) */
async function whileModuleOn() {
  const { modules } = await getSettings();
  return { module: { $in: [null, ...Object.keys(modules).filter(key => modules[key])] } };
}

/**
 * A filter for the published articles a person may read: the article's module is on and
 * the person holds one of its permissions. With roleIds, also the roles a plant limited
 * one of its own articles to.
 * @param {{ permissions?: string[], roleIds?: ObjectId[] }} person
 */
async function readable({ permissions = [], roleIds } = {}) {
  const all = [await whileModuleOn()];
  if (!permissions.includes('SUPER_ADMIN')) {
    all.push({ $or: [{ permissions: { $exists: false } }, { permissions: { $size: 0 } }, { permissions: { $in: permissions } }] });
  }
  if (roleIds) {
    all.push({ $or: [{ allowedRoles: { $exists: false } }, { allowedRoles: { $size: 0 } }, { allowedRoles: { $in: roleIds } }] });
  }
  return { isPublished: true, $and: all };
}

/** readable() for the person making a request */
const readableBy = user => readable({
  permissions: user?.permissions || [],
  roleIds: [user?.dynamicRole?._id, ...(user?.additionalRoles || []).map(role => role?._id)].filter(Boolean)
});

// ==================== LISTS AND SEARCH ====================

// A list shows titles and the first lines only, in every language the article has
const forList = article => ({
  slug: article.slug,
  title: article.title,
  category: article.category,
  overview: article.overview,
  tags: article.tags,
  pageRoute: article.pageRoute,
  order: article.order,
  ...(article.translations && {
    translations: Object.fromEntries(Object.entries(article.translations)
      .map(([language, part]) => [language, { title: part.title, overview: part.overview }]))
  })
});

const byCategoryThenOrder = (a, b) => (HELP_CATEGORIES.indexOf(a.category) - HELP_CATEGORIES.indexOf(b.category))
  || ((a.order || 0) - (b.order || 0)) || a.title.localeCompare(b.title);

/** The Help Center's front page: each category with its articles, in the Help Center's order */
async function categoriesFor(filter) {
  const articles = (await HelpArticle.find({ ...filter, context: 'app_help' })
    .select('slug title order category translations').lean()).sort(byCategoryThenOrder);
  const categories = new Map();
  articles.forEach((article) => {
    if (!categories.has(article.category)) categories.set(article.category, []);
    categories.get(article.category).push(forList(article));
  });
  return [...categories].map(([category, list]) => ({ _id: category, count: list.length, articles: list }));
}

/**
 * The first-use tour for a person: the articles marked as stops among the ones they may
 * read, in the tour's order. Each stop is a page they can open, with the article's title
 * and overview to say what it is for. A plant that hides an article takes its stop out.
 * A stop that is a daily page for some only (tour.for) is for whoever holds one of those.
 */
async function tourFor(filter, user) {
  const articles = await HelpArticle.find({ ...filter, context: 'app_help', 'tour.order': { $exists: true }, pageRoute: { $exists: true, $ne: '' } })
    .select('slug title category overview pageRoute tour translations').sort({ 'tour.order': 1 }).lean();
  return articles
    .filter(article => !article.tour.for?.length || article.tour.for.some(key => user?.hasPermission?.(key)))
    .map(article => ({ ...forList(article), target: article.tour.target || null }));
}

// Lower case, no accents, no HTML: "Contraseña" is found by "contrasena"
const plain = text => String(text || '').replace(/<[^>]+>/g, ' ').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/**
 * Search as the person types: every word (or start of a word) must be somewhere in the
 * article, in any language it has. A match in the title counts most.
 */
async function search(filter, text, limit) {
  const words = plain(text).split(/\s+/).filter(Boolean);
  const articles = await HelpArticle.find(filter)
    .select('slug title category overview tags pageRoute order steps.title steps.description additionalContent translations').lean();
  if (!words.length) return articles.sort(byCategoryThenOrder).slice(0, limit).map(forList);
  const scored = [];
  articles.forEach((article) => {
    const versions = [article, ...Object.values(article.translations || {})];
    const steps = versions.flatMap(version => version.steps || []);
    const places = [
      [10, versions.map(version => version.title)],
      [8, article.tags || []],
      [5, versions.map(version => version.overview)],
      [2, steps.map(step => step.title)],
      [1, [...steps.map(step => step.description), ...versions.map(version => version.additionalContent)]]
    ].map(([weight, texts]) => [weight, plain(texts.filter(Boolean).join(' '))]);
    let score = 0;
    for (const word of words) {
      const found = places.find(([, place]) => place.includes(word));
      if (!found) return;
      score += found[0];
    }
    scored.push({ article, score });
  });
  return scored
    .sort((a, b) => (b.score - a.score) || byCategoryThenOrder(a.article, b.article))
    .slice(0, limit)
    .map(({ article }) => forList(article));
}

module.exports = {
  syncBuiltInArticles, resetToBuiltIn, contentOf, readable, readableBy, whileModuleOn, categoriesFor, tourFor, search, forList,
  wordsIn, inPlantWords, asStored
};
