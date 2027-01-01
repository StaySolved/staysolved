// services/formService.js
// The plant's set-up of the app's forms: which of a form's own fields it
// hides or makes needed, and the fields it added. The forms and what can be changed on
// each are declared in config/forms.js; what a plant chose is in models/FormSetup.js.
// A form's route asks one thing of this service when the record is saved:
//   product.answers = await formService.onSave('product', req.body, { was: product.answers, by: req.user.id, values })
// The form's own save carries `answers` (an empty set too). It is then asked for the fields
// the plant made needed. Anything else that changes the record (an import, a quick add,
// another screen's tick) carries none and is not asked.
// A form keeps its layout: nothing here moves one of the form's own fields.

const FormSetup = require('../models/FormSetup');
const FormFill = require('../models/FormFill');
const { FORMS } = require('../config/forms');
const { APIError } = require('../utils/APIError');
const { fieldsFrom, answersFrom, RECORD_TYPES } = require('./fieldService');
const { isModuleOn } = require('./plantSettingsService');

const declared = (key) => {
  const form = FORMS.find(one => one.key === key);
  if (!form) throw APIError.notFound('There is no such form');
  return form;
};

/** One form as the plant has it: its own fields with what the plant chose, and the plant's fields */
function shaped(form, setup) {
  const chosen = new Map((setup?.builtIn || []).map(one => [one.key, one]));
  return {
    key: form.key,
    builtIn: form.builtIn.map(field => ({
      key: field.key,
      name: field.name,
      canHide: field.canHide === true,
      canRequire: field.canRequire === true,
      hidden: field.canHide === true && chosen.get(field.key)?.hidden === true,
      // (a field the form asked for before it could be set up stays needed until the plant chooses)
      required: field.canRequire === true && (chosen.has(field.key) ? chosen.get(field.key).required === true : field.neededAtFirst === true)
    })),
    fields: setup?.fields || []
  };
}

/** Every form, as the plant has it */
async function all() {
  const setups = new Map((await FormSetup.find({}).lean()).map(setup => [setup.form, setup]));
  const offered = [];
  // A form of a module that is switched off is not offered (what was chosen for it is kept)
  for (const form of FORMS) {
    if (!form.module || await isModuleOn(form.module)) offered.push(shaped(form, setups.get(form.key)));
  }
  return offered;
}

/** One form, as the plant has it */
async function get(key) {
  const form = declared(key);
  return shaped(form, await FormSetup.findOne({ form: key }).lean());
}

/**
 * Save what the plant chose for a form.
 * @param {string} key
 * @param {object} sent - { builtIn: [{ key, hidden, required }], fields: [...] }; a part left out stays
 * @param {string} userId
 */
async function save(key, sent, userId) {
  const form = declared(key);
  const setup = await FormSetup.findOne({ form: key }) || new FormSetup({ form: key });
  if (sent.builtIn !== undefined) {
    if (!Array.isArray(sent.builtIn)) throw APIError.validation('The form\'s own fields must be a list');
    setup.builtIn = sent.builtIn.map((one) => {
      const field = form.builtIn.find(own => own.key === (one && one.key));
      if (!field) throw APIError.validation(`${one && one.key} is not a field of this form that can be changed`);
      const [hidden, required] = [one.hidden === true, one.required === true];
      if (hidden && !field.canHide) throw APIError.validation(`${field.name} cannot be hidden`);
      if (required && !field.canRequire) throw APIError.validation(`${field.name} cannot be made needed`);
      if (hidden && required) throw APIError.validation(`${field.name} cannot be hidden and needed at once`);
      return { key: field.key, hidden, required };
    });
  }
  if (sent.fields !== undefined) {
    setup.fields = fieldsFrom(sent.fields, setup.toObject().fields || [], { types: RECORD_TYPES });
  }
  setup.lastModifiedBy = userId;
  await setup.save();
  return shaped(form, setup.toObject());
}

const isEmpty = value => value === undefined || value === null || value === '' || (Array.isArray(value) && !value.length);

/**
 * Refuse a form that leaves empty one of its own fields the plant made needed.
 * @param {string} key - the form
 * @param {object} body - the request's body
 */
async function refuseMissing(key, body) {
  const form = declared(key);
  const setup = await get(key);
  for (const field of setup.builtIn) {
    if (field.required && isEmpty(body[form.builtIn.find(own => own.key === field.key).in])) {
      throw APIError.validation(`${field.name} is needed`);
    }
  }
}

/**
 * What a record keeps of the plant's own fields when it is saved. With `answers` in the
 * request it is the form's save: its needed fields are asked for and each answer is checked
 * (fieldService.answersFrom). With none, what the record holds stays.
 * @param {string} key - the form
 * @param {object} body - the request's body
 * @param {object} [options]
 * @param {object[]} [options.was] - the record's answers now
 * @param {string} [options.by] - who answers
 * @param {object} [options.values] - the form's own fields as they will be saved, where the
 *   route keeps what the request leaves out (default: the body)
 * @returns {Promise<object[]>} the answers to save
 */
async function onSave(key, body, { was = [], by = null, values = body } = {}) {
  if (body.answers === undefined) return was;
  await refuseMissing(key, values);
  const answers = await answersFrom((await get(key)).fields, sentAnswers(body.answers), { was, by });
  noteFill(key, body.fillSeconds);
  return answers;
}

/** Keep how long the form took to fill, where the screen said (never a reason to refuse a save) */
function noteFill(key, sent) {
  const seconds = Math.round(Number(sent));
  if (!Number.isFinite(seconds) || seconds < 1 || seconds > 3600) return;
  FormFill.create({ form: key, seconds }).catch(() => {});
}

const USAGE_DAYS = 30;

/**
 * For each form the plant is offered: how many fields it asks, and how long people took to
 * fill it in the last 30 days (the middle one of the times kept; null where nobody did).
 */
async function usage() {
  const since = new Date(Date.now() - USAGE_DAYS * 24 * 60 * 60 * 1000);
  const fills = await FormFill.find({ at: { $gte: since } }).select('form seconds').sort({ at: -1 }).limit(5000).lean();
  const times = new Map();
  for (const fill of fills) times.set(fill.form, [...(times.get(fill.form) || []), fill.seconds]);
  const middle = (list) => {
    const sorted = [...list].sort((a, b) => a - b);
    return sorted.length % 2 ? sorted[(sorted.length - 1) / 2] : Math.round((sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2);
  };
  return (await all()).map((form) => {
    const yours = form.fields.filter(field => !field.retired);
    const taken = times.get(form.key) || [];
    return {
      key: form.key,
      asks: {
        always: FORMS.find(one => one.key === form.key).always || 0,
        own: form.builtIn.filter(field => !field.hidden).length,
        yours: yours.length,
        needed: form.builtIn.filter(field => field.required).length + yours.filter(field => field.required).length
      },
      fills: { days: USAGE_DAYS, count: taken.length, seconds: taken.length ? middle(taken) : null }
    };
  });
}

/** A form sent with files carries its answers as text (JSON) */
function sentAnswers(sent) {
  if (typeof sent !== 'string') return sent;
  try {
    return sent.trim() ? JSON.parse(sent) : {};
  } catch {
    throw APIError.validation('The answers must be given by field');
  }
}

/** The people a "person" field offers: everyone on record who has not left, by name */
async function people() {
  const User = require('../models/User');
  const found = await User.find({ deletedAt: null, isDisplayAccount: { $ne: true } }).select('name endsOn').sort({ name: 1 });
  return found.filter(person => !person.hasEnded()).map(person => ({ _id: person._id, name: person.name }));
}

/** What a "thing" field offers: everything in the plant's tree that is in use */
async function things() {
  const Asset = require('../models/Asset');
  return Asset.find({ deletedAt: null }).inUse().select('name names path role').sort({ path: 1 }).lean();
}

module.exports = { all, get, save, refuseMissing, onSave, usage, people, things };
