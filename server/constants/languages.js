/**
 * Languages: each person can use the app in their own language, with the
 * plant's default behind it.
 *
 * The languages offered are the folders in client/src/locales (adding one needs no
 * server change), so the server only checks that a code looks like one: "en", "es",
 * "pt-BR". An empty language on a person means "the plant's default".
 */

const DEFAULT_LANGUAGE = 'en';

const LANGUAGE_PATTERN = /^[a-z]{2,3}(-[A-Z]{2})?$/;

/** A language code the app could offer, e.g. "es" or "pt-BR" */
const isValidLanguage = code => typeof code === 'string' && LANGUAGE_PATTERN.test(code);

module.exports = { DEFAULT_LANGUAGE, LANGUAGE_PATTERN, isValidLanguage };
