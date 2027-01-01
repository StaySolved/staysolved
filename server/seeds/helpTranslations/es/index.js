// server/seeds/helpTranslations/es/index.js
// The built-in Help articles in Spanish, by slug, in the same files as the English
// (seeds/help). Steps are in the same order as the English ones; HTML as there.
// Draft (beta) like the rest of the Spanish.

module.exports = {
  // The same words as client/src/locales/es/common.json "terms"
  terms: {
    line: { singular: 'Línea', plural: 'Líneas' },
    tooling: { singular: 'Herramental', plural: 'Herramentales' },
    product: { singular: 'Producto', plural: 'Productos' },
    setupSheet: { singular: 'Hoja de ajuste', plural: 'Hojas de ajuste' },
    station: { singular: 'Estación', plural: 'Estaciones' }
  },
  articles: {
    ...require('./gettingStarted'),
    ...require('./operations'),
    ...require('./qualityMaintenance'),
    ...require('./improvement'),
    ...require('./learning'),
    ...require('./admin')
  }
};
