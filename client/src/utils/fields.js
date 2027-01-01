// client/src/utils/fields.js
// Questions the plant writes (the server's services/fieldService.js holds the rules): what
// the screens need to know about a field and an answer. A field is { key, name, names,
// type, required, order, help, retired, unit?, options? }; an answer keeps the question
// as it read when it was answered, and `says` where its value is a key or an id.

import { formatDay } from '../i18n/format';

/** What a record's own fields may ask (a thing in the tree, a product, a person) */
export const RECORD_FIELD_TYPES = ['text', 'number', 'choice', 'list', 'yes_no', 'date', 'person', 'thing'];

/** The fields a person is asked today: not retired, in order */
export const askedFields = fields => (fields || []).filter(field => !field.retired).sort((a, b) => (a.order || 0) - (b.order || 0));

/** Answers as a form takes them: { [field key]: value } */
export const valuesOf = answers => Object.fromEntries((answers || []).map(answer => [answer.field, answer.value]));

/** An option that can be picked today, plus the one already picked (it may be retired since) */
export const optionsOffered = (field, value) => (field.options || []).filter(option => !option.retired || option.key === value);

/**
 * One answer in words.
 * @param {object} answer
 * @param {object} with
 * @param {Function} with.t - the common namespace's t
 * @param {Function} with.localName - useLocalName()
 * @param {object} [with.field] - the field as it is today (a choice's names in other languages)
 */
export function answerSays(answer, { t, localName, field }) {
  if (answer.type === 'yes_no') return answer.value ? t('fields.yes') : t('fields.no');
  if (answer.type === 'choice') {
    const option = field?.options?.find(one => one.key === answer.value);
    return option ? localName(option, 'name') : answer.says || String(answer.value);
  }
  if (answer.says) return answer.says;
  if (answer.type === 'date') return formatDay(answer.value);
  // A sample: each piece
  if (Array.isArray(answer.value)) return `${answer.value.join(', ')}${answer.unit ? ` ${answer.unit}` : ''}`;
  return answer.unit ? `${answer.value} ${answer.unit}` : String(answer.value);
}

/** A reading's limits in words ("300 to 450", "at least 300"), or '' where it has none */
export function limitsSay(field, t) {
  const has = value => typeof value === 'number';
  if (has(field.min) && has(field.max)) return t('fields.between', { min: field.min, max: field.max });
  if (has(field.min)) return t('fields.atLeast', { min: field.min });
  if (has(field.max)) return t('fields.atMost', { max: field.max });
  return '';
}

/** A reading as it stands against its limits on the screen: 'fail', 'warn' or '' (a sample by its worst piece) */
export function readingStands(field, value) {
  if (field.type !== 'reading') return '';
  const numbers = [].concat(value).filter(one => one !== '' && one !== null && one !== undefined).map(Number).filter(Number.isFinite);
  if (!numbers.length) return '';
  const has = limit => typeof limit === 'number';
  if (numbers.some(one => (has(field.min) && one < field.min) || (has(field.max) && one > field.max))) return 'fail';
  if (numbers.some(one => (has(field.warnMin) && one < field.warnMin) || (has(field.warnMax) && one > field.warnMax))) return 'warn';
  return '';
}

