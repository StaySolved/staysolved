// services/fieldService.js
// Questions the plant writes: one definition of a field and one shape of an
// answer, for every place a plant asks its own questions (its own fields on a record, a
// checklist's steps, a check's questions, a setup sheet's settings, a quiz).
//
// A field:   { key, name, names, type, required, order, help, retired, group } and, by its type,
//            unit (number, reading), options (choice), list (one of the plant's lists),
//            min and max (reading; max for a score)
// An answer: { field, name, type, value, says, unit, min, max, ok, source, by, at }
//            It keeps the field's name, unit and limits as they read that day, so a record
//            still says what was asked after the plant changes the question. `says` is the
//            answer in words where the value is a key or an id (a choice's option, a person,
//            a thing), also as it read that day. `source` marks
//            a value a person typed apart from one a device sent. `ok` is the answer's own
//            verdict where the type has one (a reading inside its limits, a pass), else null.
//
// Four limits keep this from becoming a form builder: a form keeps
// its layout; an answer has this one shape on any record; the types are the list below;
// who sees a field is a permission, nothing finer.
//
// The schemas for a model are in models/schemas/field.js. Everything that checks what a
// request says about a field or an answer does it here.

const mongoose = require('mongoose');
const { APIError } = require('../utils/APIError');
const { isValidLanguage } = require('../constants/languages');

const TYPES = ['text', 'number', 'choice', 'list', 'yes_no', 'pass_fail', 'score', 'reading', 'date', 'person', 'thing', 'photo'];
// What a record's own fields may ask (a thing in the tree, a product, a person): facts
// about it. A verdict, a score, a reading and a photo belong to a check, not to a record.
const RECORD_TYPES = ['text', 'number', 'choice', 'list', 'yes_no', 'date', 'person', 'thing'];
const SOURCES = ['person', 'device'];

const MAX_FIELDS = 60;
const MAX_OPTIONS = 40;
const MAX_NAME = 80;
// (a PM task's instructions are a question's help text)
const MAX_HELP = 1000;
const MAX_TEXT = 2000;
const MAX_UNIT = 20;
const MAX_GROUP = 40;
const MAX_SCORE = 10;
const MAX_NOTE = 500;
const MAX_MINUTES = 1440;
const MAX_PIECES = 32;
const MAX_TRIES = 20;
// What a reading can watch: a limit of the product that is running, by its key
const WATCH = /^product:[a-z0-9_]{1,60}$/;
const KEY = /^[a-z0-9_]{1,40}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const isId = id => /^[a-f0-9]{24}$/i.test(String(id));

const refuse = message => { throw APIError.validation(message); };
const text = value => (typeof value === 'string' ? value.trim() : '');
const isNumber = value => typeof value === 'number' && Number.isFinite(value);
/** A number from a request: 4, "4", "4.5"; undefined when nothing was sent; NaN when it is not one */
const numberFrom = (value) => {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value === 'number') return value;
  return typeof value === 'string' && /^-?\d+(\.\d+)?$/.test(value.trim()) ? Number(value) : NaN;
};

/** A key made from a name, not one of `taken`: "Oven zone 2" -> oven_zone_2 */
function keyFrom(name, taken) {
  const base = text(name).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 34) || 'field';
  let key = base;
  for (let n = 2; taken.has(key); n++) key = `${base}_${n}`;
  return key;
}

/** Names in other languages from a request: { es: "..." }, empty ones left out */
function namesFrom(sent, what) {
  if (sent === undefined || sent === null) return {};
  if (typeof sent !== 'object' || Array.isArray(sent)) refuse(`${what}: the names in other languages are not a list by language`);
  const names = {};
  for (const [language, value] of Object.entries(sent)) {
    if (!isValidLanguage(language)) refuse(`${what}: "${language}" is not a language`);
    if (typeof value !== 'string' || value.trim().length > MAX_NAME) refuse(`${what}: a name is text of up to ${MAX_NAME} characters`);
    if (value.trim()) names[language] = value.trim();
  }
  return names;
}

/** A choice's options: [{ key, name, names }], keys kept from what was there */
function optionsFrom(sent, was, what) {
  if (!Array.isArray(sent) || !sent.length) refuse(`${what}: a choice needs at least one option`);
  if (sent.length > MAX_OPTIONS) refuse(`${what}: a choice has up to ${MAX_OPTIONS} options`);
  const taken = new Set(sent.map(option => option && option.key).filter(Boolean));
  if (taken.size !== sent.filter(option => option && option.key).length) refuse(`${what}: two options share a key`);
  const before = new Set((was || []).map(option => option.key));
  return sent.map((option) => {
    // (an option may be sent as its name alone)
    const one = typeof option === 'string' ? { name: option } : option || {};
    const name = text(one.name);
    if (!name || name.length > MAX_NAME) refuse(`${what}: each option has a name of up to ${MAX_NAME} characters`);
    if (one.key && !KEY.test(one.key)) refuse(`${what}: an option's key holds small letters, numbers and _`);
    const key = one.key || keyFrom(name, taken);
    taken.add(key);
    return { key, name, names: namesFrom(one.names, what), ...(one.retired && before.has(key) ? { retired: true } : {}) };
  });
}

/**
 * A list of fields from a request, checked. A field keeps its key for good, and its type
 * once it exists: answers already given were given to that question.
 * @param {object[]} sent - the fields as a form sends them, in order
 * @param {object[]} [was] - the fields as they are saved now
 * @param {object} [options]
 * @param {string[]} [options.types] - the types this place allows (all, by default)
 * @returns {object[]} the fields to save
 */
function fieldsFrom(sent, was = [], { types = TYPES } = {}) {
  if (!Array.isArray(sent)) refuse('The fields must be a list');
  if (sent.length > MAX_FIELDS) refuse(`A form holds up to ${MAX_FIELDS} fields of the plant's own`);
  const before = new Map(was.map(field => [field.key, field]));
  const taken = new Set([...before.keys(), ...sent.map(field => field && field.key).filter(Boolean)]);
  const seen = new Set();
  const fields = sent.map((one, index) => {
    if (!one || typeof one !== 'object' || Array.isArray(one)) refuse('Each field is a set of its own values');
    const name = text(one.name);
    if (!name) refuse(`Field ${index + 1} has no name`);
    if (name.length > MAX_NAME) refuse(`${name.slice(0, 30)}: a field's name has up to ${MAX_NAME} characters`);
    if (one.key && !KEY.test(one.key)) refuse(`${name}: a key holds small letters, numbers and _`);
    const key = one.key || keyFrom(name, taken);
    if (seen.has(key)) refuse(`${name}: two fields share the key ${key}`);
    seen.add(key); taken.add(key);
    const old = before.get(key);
    const type = one.type || (old && old.type);
    if (!TYPES.includes(type)) refuse(`${name}: pick what kind of answer it takes`);
    if (!types.includes(type)) refuse(`${name}: that kind of answer is not asked for here`);
    if (old && old.type !== type) refuse(`${name}: the kind of answer cannot change once the field exists. Retire it and add a new one.`);
    const help = text(one.help);
    if (help.length > MAX_HELP) refuse(`${name}: the help text has up to ${MAX_HELP} characters`);
    const field = { key, name, names: namesFrom(one.names, name), type, required: one.required === true, order: index, help, retired: one.retired === true };
    // A heading the field sits under, where the form groups its fields (a setup sheet does)
    const group = text(one.group);
    if (group.length > MAX_GROUP) refuse(`${name}: a heading has up to ${MAX_GROUP} characters`);
    if (group) field.group = group;

    if (type === 'number' || type === 'reading') {
      const unit = text(one.unit);
      if (unit.length > MAX_UNIT) refuse(`${name}: a unit has up to ${MAX_UNIT} characters`);
      field.unit = unit;
    }
    if (type === 'reading') {
      const [min, max] = [numberFrom(one.min), numberFrom(one.max)];
      if (Number.isNaN(min) || Number.isNaN(max)) refuse(`${name}: a limit is a number`);
      if (min !== undefined && max !== undefined && min > max) refuse(`${name}: the lowest allowed is above the highest`);
      if (min !== undefined) field.min = min;
      if (max !== undefined) field.max = max;
    }
    if (type === 'reading') {
      // A warning limit sits inside the limit
      const [warnMin, warnMax] = [numberFrom(one.warnMin), numberFrom(one.warnMax)];
      if (Number.isNaN(warnMin) || Number.isNaN(warnMax)) refuse(`${name}: a warning limit is a number`);
      if (warnMin !== undefined && warnMax !== undefined && warnMin > warnMax) refuse(`${name}: the lower warning limit is above the upper one`);
      if ((warnMin !== undefined && field.min !== undefined && warnMin < field.min) || (warnMax !== undefined && field.max !== undefined && warnMax > field.max)) refuse(`${name}: a warning limit sits inside the limit`);
      if (warnMin !== undefined) field.warnMin = warnMin;
      if (warnMax !== undefined) field.warnMax = warnMax;
      // A sample: so many pieces measured each time
      const pieces = numberFrom(one.pieces);
      if (pieces !== undefined && pieces !== 1) {
        if (!Number.isInteger(pieces) || pieces < 2 || pieces > MAX_PIECES) refuse(`${name}: a sample is from 2 to ${MAX_PIECES} pieces`);
        if (old && (old.pieces || 1) !== pieces && old.pieces) refuse(`${name}: the size of the sample cannot change once the field exists. Retire it and add a new one.`);
        field.pieces = pieces;
      }
      // The limit it watches in place of its own
      const watch = text(one.watch);
      if (watch) {
        if (!WATCH.test(watch)) refuse(`${name}: pick the limit it follows`);
        field.watch = watch;
      }
    }
    if (type === 'score') {
      const max = numberFrom(one.max) === undefined ? 5 : numberFrom(one.max);
      if (!Number.isInteger(max) || max < 2 || max > MAX_SCORE) refuse(`${name}: a score goes up to a whole number from 2 to ${MAX_SCORE}`);
      field.max = max;
    }
    if (type === 'choice') field.options = optionsFrom(one.options, old && old.options, name);
    // One of the plant's lists (Plant Settings > Lists): the field names the list by its key
    if (type === 'list') {
      const list = text(one.list) || (old && old.list) || '';
      if (!/^[a-z0-9_]{1,60}$/.test(list)) refuse(`${name}: pick the list it chooses from`);
      if (old && old.list && old.list !== list) refuse(`${name}: the list cannot change once the field exists. Retire it and add a new one.`);
      field.list = list;
    }
    // A step of a checklist: the minutes it is expected to take
    const minutes = numberFrom(one.minutes);
    if (minutes !== undefined) {
      if (Number.isNaN(minutes) || minutes < 0 || minutes > MAX_MINUTES) refuse(`${name}: the minutes a step is expected to take are from 0 to ${MAX_MINUTES}`);
      if (minutes > 0) field.minutes = minutes;
    }
    return field;
  });
  // ...and the steps that come first, named by their key, or by the name the screen gave a
  // step that has no key yet (`uid`)
  const keyOf = new Map(sent.flatMap((one, index) => [[fields[index].key, fields[index].key], ...(one.uid ? [[String(one.uid), fields[index].key]] : [])]));
  sent.forEach((one, index) => {
    if (one.after === undefined || one.after === null) return;
    const field = fields[index];
    if (!Array.isArray(one.after)) refuse(`${field.name}: the steps that come first are a list`);
    // (a step it waited for that has been taken out of the list no longer holds it)
    const after = [...new Set(one.after.map(String).filter(named => keyOf.has(named) || !before.has(named)).map(named => keyOf.get(named)))];
    if (after.includes(undefined)) refuse(`${field.name}: it comes after a step that is not in the list`);
    if (after.includes(field.key)) refuse(`${field.name}: a step cannot come after itself`);
    if (after.length) field.after = after;
  });
  // (no circle: following "comes after" from a step never leads back to it)
  const firstOf = new Map(fields.map(field => [field.key, field.after || []]));
  const leadsBack = (key, from, seen = new Set()) => (firstOf.get(key) || []).some(one => one === from || (!seen.has(one) && (seen.add(one), leadsBack(one, from, seen))));
  fields.forEach((field) => { if (leadsBack(field.key, field.key)) refuse(`${field.name}: its steps come after each other in a circle`); });
  // A field that has gone from the list is retired, not lost: its answers still name it
  const gone = was.filter(field => !seen.has(field.key)).map(field => ({ ...field, retired: true, order: fields.length + (field.order || 0) }));
  // (a step that came after one now retired no longer waits for it)
  fields.forEach((field) => { if (field.after) { field.after = field.after.filter(key => seen.has(key) && !fields.find(one => one.key === key).retired); if (!field.after.length) delete field.after; } });
  return [...fields, ...gone];
}

/** The fields a person is asked today: not retired, in order */
const asked = fields => (fields || []).filter(field => !field.retired).sort((a, b) => (a.order || 0) - (b.order || 0));

/** One value checked against its field: the value to keep, or a refusal in words */
function valueFor(field, raw) {
  const name = field.name;
  switch (field.type) {
    case 'text': {
      if (typeof raw !== 'string') refuse(`${name}: write the answer as text`);
      if (raw.trim().length > MAX_TEXT) refuse(`${name}: up to ${MAX_TEXT} characters`);
      return raw.trim();
    }
    case 'number':
    case 'reading': {
      // A sample: one number for each piece
      if (field.type === 'reading' && field.pieces > 1) {
        if (!Array.isArray(raw) || raw.length !== field.pieces) refuse(`${name}: measure ${field.pieces} pieces`);
        const each = raw.map(numberFrom);
        if (!each.every(isNumber)) refuse(`${name}: each piece is a number`);
        return each;
      }
      const value = numberFrom(raw);
      if (!isNumber(value)) refuse(`${name}: the answer is a number`);
      return value;
    }
    case 'score': {
      const value = numberFrom(raw);
      if (!Number.isInteger(value) || value < 0 || value > field.max) refuse(`${name}: a whole number from 0 to ${field.max}`);
      return value;
    }
    case 'choice': {
      const option = (field.options || []).find(one => one.key === raw && !one.retired);
      if (!option) refuse(`${name}: pick one of its options`);
      return option.key;
    }
    case 'yes_no': {
      if (raw === true || raw === 'yes' || raw === 'true') return true;
      if (raw === false || raw === 'no' || raw === 'false') return false;
      return refuse(`${name}: yes or no`);
    }
    case 'pass_fail': {
      if (raw === 'pass' || raw === 'fail') return raw;
      return refuse(`${name}: pass or fail`);
    }
    case 'date': {
      const day = new Date(`${raw}T00:00:00Z`);
      if (typeof raw !== 'string' || !DAY.test(raw) || Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== raw) refuse(`${name}: a day written as YYYY-MM-DD`);
      return raw;
    }
    case 'list': {
      // (the key of an entry; that the list offers it is checked where the answer gets its words)
      if (typeof raw !== 'string' || !/^[a-z0-9_]{1,80}$/.test(raw)) refuse(`${name}: pick one from the list`);
      return raw;
    }
    case 'person':
    case 'thing': {
      if (!isId(raw)) refuse(`${name}: pick ${field.type === 'person' ? 'a person' : 'something from the plant\'s tree'}`);
      return String(raw);
    }
    case 'photo': {
      // The address the shared file storage gave the photo (utils/fileStorage.js)
      // (and only one: an answer is shown as a link and a picture, so any other address
      // could lead someone to another site or load a picture from one)
      if (typeof raw !== 'string' || !raw.trim() || raw.length > 500) refuse(`${name}: add a photo`);
      if (!require('../utils/fileStorage').isStoredAddress(raw.trim())) refuse(`${name}: add a photo`);
      return raw.trim();
    }
    default:
      return refuse(`${name}: that kind of answer is not known`);
  }
}

/** An answer's own verdict where its type has one: true, false, or null */
function verdict(field, value) {
  if (field.type === 'pass_fail') return value === 'pass';
  if (field.type === 'reading' && (isNumber(field.min) || isNumber(field.max))) {
    // (a sample passes when every piece does)
    return [].concat(value).every(one => (!isNumber(field.min) || one >= field.min) && (!isNumber(field.max) || one <= field.max));
  }
  return null;
}

/** A reading that passes and is outside its warning limit: it asks for an adjustment */
function warned(field, value) {
  if (field.type !== 'reading' || verdict(field, value) === false) return false;
  return [].concat(value).some(one => (isNumber(field.warnMin) && one < field.warnMin) || (isNumber(field.warnMax) && one > field.warnMax));
}

const sameValue = (a, b) => (Array.isArray(a) || Array.isArray(b) ? JSON.stringify(a) === JSON.stringify(b) : a === b);

/**
 * The people and things some answers point at must exist (a retired thing is not offered).
 * @returns {Promise<Map<string, string>>} each one's name, by id
 */
async function namesOfPicked(fields, values) {
  const ids = type => fields.filter(field => field.type === type && values[field.key] !== undefined).map(field => values[field.key]);
  const [people, things] = [ids('person'), ids('thing')];
  const names = new Map();
  if (people.length) {
    const found = await mongoose.model('User').find({ _id: { $in: people } }).select('name').lean();
    if (found.length !== new Set(people).size) refuse('One of the people picked is not on record');
    found.forEach(person => names.set(String(person._id), person.name));
  }
  if (things.length) {
    const found = await mongoose.model('Asset').find({ _id: { $in: things } }).inUse().select('name').lean();
    if (found.length !== new Set(things).size) refuse('One of the things picked is not in the plant\'s tree');
    found.forEach(thing => names.set(String(thing._id), thing.name));
  }
  return names;
}

const isEmpty = value => value === undefined || value === null || value === '';

/**
 * The answers to a list of fields, from a request. Only what the form asks today is taken;
 * an answer already given to a field since retired is kept as it was.
 * @param {object[]} fields - the definitions
 * @param {object} sent - { [key]: value }
 * @param {object} [options]
 * @param {object[]} [options.was] - the answers saved now
 * @param {string} [options.by] - who answers (a user id)
 * @param {'person'|'device'} [options.source]
 * @param {boolean} [options.partial] - a form saved before it is finished: a required field may still be empty
 * @param {object} [options.notes] - { [field key]: what the person adds to that answer }
 * @param {boolean} [options.tries] - an answer given again keeps the one before it under `tries`
 * @returns {Promise<object[]>} the answers to save
 */
async function answersFrom(fields, sent, { was = [], by = null, source = 'person', partial = false, notes = null, tries = false } = {}) {
  if (sent === undefined || sent === null) sent = {};
  if (typeof sent !== 'object' || Array.isArray(sent)) refuse('The answers must be given by field');
  if (!SOURCES.includes(source)) refuse('An answer comes from a person or from a device');
  const today = asked(fields);
  const known = new Set(today.map(field => field.key));
  const stray = Object.keys(sent).filter(key => !known.has(key));
  if (stray.length) refuse(`${stray[0]} is not one of this form's fields`);
  const before = new Map(was.map(answer => [answer.field, answer]));
  const values = {};
  const now = new Date();
  const answers = [];
  for (const field of today) {
    const old = before.get(field.key);
    // Not sent: what was answered before stands. Sent empty: the answer is taken away.
    if (!(field.key in sent)) {
      if (old) answers.push(old);
      else if (field.required && !partial) refuse(`${field.name} is needed`);
      continue;
    }
    if (isEmpty(sent[field.key])) {
      if (field.required && !partial) refuse(`${field.name} is needed`);
      continue;
    }
    // An option since retired stays where it was already the answer, and is not picked anew
    if ((field.type === 'choice' || field.type === 'list') && old && old.value === sent[field.key]) { answers.push(old); continue; }
    const value = valueFor(field, sent[field.key]);
    values[field.key] = value;
    // The same answer again keeps who gave it and when
    if (old && sameValue(old.value, value) && old.source === source) { answers.push(old); continue; }
    answers.push({
      field: field.key,
      name: field.name,
      type: field.type,
      value,
      ...(field.unit ? { unit: field.unit } : {}),
      ...(isNumber(field.min) && field.type === 'reading' ? { min: field.min } : {}),
      ...(isNumber(field.max) && field.type === 'reading' ? { max: field.max } : {}),
      ok: verdict(field, value),
      ...(warned(field, value) ? { warn: true } : {}),
      // Answered before: that answer is kept under this one (a form that keeps each try)
      ...(tries && old ? { tries: [...(old.tries || []), { value: old.value, ok: old.ok, by: old.by, at: old.at }].slice(-MAX_TRIES) } : {}),
      source,
      by,
      at: now
    });
  }
  // The answer in words, where its value is a key or an id
  const picked = await namesOfPicked(today, values);
  for (const answer of answers) {
    if (answer.at !== now) continue;
    const field = today.find(one => one.key === answer.field);
    if (field.type === 'choice') answer.says = field.options.find(option => option.key === answer.value).name;
    if (field.type === 'person' || field.type === 'thing') answer.says = picked.get(answer.value);
    if (field.type === 'list') {
      // An entry the plant's list offers today; the answer keeps its name as it read
      const entry = (await require('./listService').byKey(field.list)).get(answer.value);
      if (!entry || entry.switchedOffAt) refuse(`${field.name}: pick one from the list`);
      answer.says = entry.name;
    }
  }
  // A note beside an answer (an audit's comment on a score): kept with the answer, changed
  // without changing who answered or when; an empty note takes it away
  const noted = answers.map((answer) => {
    if (!notes || !(answer.field in notes)) return answer;
    const note = text(notes[answer.field]);
    if (note.length > MAX_NOTE) refuse(`${answer.name}: a note has up to ${MAX_NOTE} characters`);
    const { note: unused, ...rest } = answer;
    return note ? { ...rest, note } : rest;
  });
  // Answers to fields the plant has since retired stay on the record
  const retired = was.filter(answer => !known.has(answer.field));
  return [...noted, ...retired];
}

/** Answers as a form takes them back: { [key]: value } */
const valuesOf = answers => Object.fromEntries((answers || []).map(answer => [answer.field, answer.value]));

/** Answers as a rule compares them: a choice by its words, the rest by value */
const factsOf = answers => Object.fromEntries((answers || []).map(answer => [answer.field, answer.type === 'choice' || answer.type === 'list' ? answer.says : answer.value]));

/** One answer in plain words, for anything that reads a record aloud (Merlin, an export) */
function inWords(answer) {
  if (answer.says) return answer.says;
  if (answer.type === 'yes_no') return answer.value ? 'yes' : 'no';
  if (Array.isArray(answer.value)) return `${answer.value.join(', ')}${answer.unit ? ` ${answer.unit}` : ''}`;
  return answer.unit ? `${answer.value} ${answer.unit}` : String(answer.value);
}

/** Answers by their question, in words: { "Manufacturer": "Siemens", "Tonnage": "250 t" } */
const saidBy = answers => Object.fromEntries((answers || []).map(answer => [answer.name, inWords(answer)]));

module.exports = { TYPES, RECORD_TYPES, SOURCES, MAX_FIELDS, fieldsFrom, answersFrom, asked, valuesOf, factsOf, saidBy, inWords, verdict, warned, keyFrom };
