// server/seeds/helpTranslations/index.js
// The built-in Help articles (seeds/help) in other languages. Each language is a folder
// whose index.js gives { terms, articles }: the language's own words for line, tooling,
// product and setup sheet (the same as client/src/locales/<language>/common.json "terms"),
// and the articles by slug. Adding a language: copy es/, translate it and add it here.

module.exports = {
  es: require('./es')
};
