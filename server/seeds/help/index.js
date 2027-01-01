// server/seeds/help/index.js
// The Help Center articles that come with the app: how to use each part of it, written for
// the people who use that part. English is here, one file per area; the same articles in
// other languages are in seeds/helpTranslations/<language>/, by slug.
// services/helpArticleService.js copies them into each plant's database and keeps the
// copies in step with the version running.
//
// An article:
//   slug         its address (/help/<slug>). Never change one: a plant's links point at it.
//   title, overview, steps: [{ title, description }], additionalContent
//                description and additionalContent are HTML (shown through DOMPurify).
//   category     one of constants/help.js; order is its place within the category.
//   module       shown only while this module is on (a key from modules/).
//   permissions  shown to people who hold at least one of these. None: everyone.
//   pageRoute    the page it is about, for "Go to this page".
//   tags         extra words people may search for.
//   tour         its place in the first-use tour (client components/app/Tour/AppTour.js),
//                which walks a person through the pages they can use: the stop shows the
//                article's title and overview on its pageRoute. tourTarget names what the
//                stop rings on that page (the element marked data-tour="...").
//                The tour holds each role's daily pages; the set-up
//                pages are left to "Set up your plant", its one stop for them.
//   tourFor      a stop only for people who hold at least one of these (beside the
//                article's own permissions): a page everyone may read that is daily
//                for some only.
//
// Rules (tests/helpArticles.test.js checks the ones a test can):
// - Say only what the app does. A button or menu in <strong> is written exactly as the
//   screen shows it; a menu path is "<strong>Setup &gt; Plant Settings</strong>".
// - Write {{line}}, {{lines}}, {{tooling}}, {{product}}, {{products}}, {{setupSheet}}
//   where the plant's own word belongs ({{Line}} for the word as a screen shows it).
// - Issue times are entered by people: say "time to fix", never "downtime".
// - A screen that changes takes its article with it, in every language, in the same commit.

const HELP_LANGUAGES = require('../helpTranslations');

const GROUPS = [
  require('./gettingStarted'),
  require('./operations'),
  require('./qualityMaintenance'),
  require('./improvement'),
  require('./learning'),
  require('./admin')
];

/** The article in each language that has it, or undefined */
function translationsFor(slug) {
  const found = Object.entries(HELP_LANGUAGES).filter(([, language]) => language.articles[slug]);
  return found.length ? Object.fromEntries(found.map(([code, language]) => [code, language.articles[slug]])) : undefined;
}

const HELP_ARTICLES = GROUPS.flat().map(article => ({ ...article, translations: translationsFor(article.slug) }));

module.exports = { HELP_ARTICLES, HELP_LANGUAGES };
