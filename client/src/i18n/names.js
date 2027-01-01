// client/src/i18n/names.js
// Names of the plant's own things in the person's language. Problems, root
// causes, actions, stations, lines, tooling, products and deferral reasons can carry
// `names` per language, entered by an admin; without one, the plant's own name shows.
// The plant's name stays what is stored, matched and grouped by: use these for display only.

/**
 * @param {Object} item - e.g. a problem { problemName, names: { es: '...' } }
 * @param {string} field - the item's own name field, e.g. 'problemName' or 'label'
 * @param {string} language
 */
export const localName = (item, field, language) => item?.names?.[language] || item?.[field] || '';

/** A names object's entry for the language, else the given name (labels the server sends) */
export const localLabel = (label, names, language) => names?.[language] || label;

/** A fix the server describes by name (rootCause, actions) with its names per language, in the language */
export const fixInLanguage = (fix, language) => (fix ? {
  ...fix,
  rootCause: localLabel(fix.rootCause, fix.rootCauseNames, language),
  actions: (fix.actions || []).map((a, i) => localLabel(a, fix.actionNames?.[i], language))
} : fix);

/**
 * A Help article in the language when it has a version in it (article.translations),
 * else as written. Steps keep their screenshots; a missing part shows the original.
 */
export const articleIn = (article, language) => {
  const tr = article?.translations?.[language];
  if (!tr) return article;
  return {
    ...article,
    title: tr.title || article.title,
    overview: tr.overview || article.overview,
    additionalContent: tr.additionalContent || article.additionalContent,
    steps: (article.steps || []).map((step, i) => ({ ...step, ...(tr.steps?.[i] || {}) }))
  };
};
