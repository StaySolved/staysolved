// services/ruleService.js
// The plant's rules: the numbers and yes-or-no choices the app follows,
// declared in config/rules.js and kept with the plant's settings (PlantSettings.rules).
// Code asks `await ruleService.get('cameBackDays')` and never holds the number itself.

const declared = require('../config/rules');
const PlantSettings = require('../models/PlantSettings');
const plantSettingsService = require('./plantSettingsService');
const { APIError } = require('../utils/APIError');

const valid = (rule, value) => (rule.type === 'yes_no'
  ? typeof value === 'boolean'
  : Number.isInteger(value) && value >= rule.min && value <= rule.max);

/** The rules' values from settings in hand: what the plant set, or each rule's default */
const valuesFrom = settings => Object.fromEntries(Object.entries(declared).map(([key, rule]) => [key, valid(rule, settings?.rules?.[key]) ? settings.rules[key] : rule.default]));

/** What the plant set for each rule, or its default: { [key]: value } */
async function values() {
  return valuesFrom(await plantSettingsService.getSettings());
}

/** One rule's value */
async function get(key) {
  if (!declared[key]) throw new Error(`No such rule: ${key}`);
  return (await values())[key];
}

/** The rules for the set-up page: those of modules that are on, each with its value and limits */
async function all() {
  const now = await values();
  const shown = [];
  for (const [key, rule] of Object.entries(declared)) {
    if (rule.module && !(await plantSettingsService.isModuleOn(rule.module))) continue;
    shown.push({ key, group: rule.group, type: rule.type, value: now[key], default: rule.default, ...(rule.type === 'number' && { min: rule.min, max: rule.max }), says: rule.says });
  }
  return shown;
}

/** Save the rules given: { [key]: value }. Each is checked against its limits. */
async function save(sent, userId) {
  const $set = { lastModifiedBy: userId };
  for (const [key, value] of Object.entries(sent || {})) {
    const rule = declared[key];
    if (!rule) throw APIError.validation(`There is no rule "${key}"`);
    if (!valid(rule, value)) {
      throw APIError.validation(rule.type === 'yes_no' ? `${rule.says}: yes or no` : `${rule.says}: a whole number from ${rule.min} to ${rule.max}`);
    }
    $set[`rules.${key}`] = value;
  }
  const before = await values();
  await PlantSettings.findOneAndUpdate({ _singleton: true }, { $set }, { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true });
  plantSettingsService.clearCache();
  return { before, after: await values() };
}

module.exports = { get, values, valuesFrom, all, save };
