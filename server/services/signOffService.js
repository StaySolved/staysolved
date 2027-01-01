// services/signOffService.js
// Who is signed off on what: a person on a line or on one of
// the plant's skills, given and taken back by whoever may sign people off, with a last day
// where it lapses. "Who can run what" lists each line and skill with the people signed off on
// it, says who of them is on shift now, and where nobody on shift is.

const SignOff = require('../models/SignOff');
const { APIError } = require('../utils/APIError');
const { plantToday } = require('../config/timezone.config');

const isId = value => /^[a-f0-9]{24}$/i.test(String(value || ''));
const me = user => ({ person: user.id, name: user.name });
// Holding today: not taken back, and its last day not passed
const holding = (today = plantToday()) => ({ 'takenBack.at': null, $or: [{ until: null }, { until: { $gte: today } }] });

/** What a sign-off is on, checked: { kind, item, key, name } */
async function onFrom(sent) {
  if (sent?.kind === 'line') {
    const line = isId(sent.item) && await require('../models/Asset').findOne({ _id: sent.item, role: 'line' }).inUse().select('name').lean();
    if (!line) throw APIError.validation('That is not one of the plant\'s lines');
    return { kind: 'line', item: line._id, key: null, name: line.name };
  }
  if (sent?.kind === 'skill') {
    const skill = (await require('./listService').entries('skills')).find(entry => entry.key === sent.key);
    if (!skill) throw APIError.validation('That is not one of the plant\'s skills');
    return { kind: 'skill', item: null, key: skill.key, name: skill.name };
  }
  throw APIError.validation('A sign-off is on a line or a skill');
}

/** Sign a person off: { person, kind, item | key, until? } */
async function give(sent, user) {
  const person = isId(sent?.person) && await require('../models/User').findOne({ _id: sent.person, deletedAt: null }).select('name').lean();
  if (!person) throw APIError.validation('Pick the person');
  const on = await onFrom(sent);
  const until = sent.until ? String(sent.until) : null;
  if (until && (!/^\d{4}-\d{2}-\d{2}$/.test(until) || until < plantToday())) throw APIError.validation('The last day it holds is a day from today on');
  const already = await SignOff.findOne({ person: person._id, 'on.kind': on.kind, 'on.item': on.item, 'on.key': on.key, ...holding() }).lean();
  if (already) throw APIError.conflict(`${person.name} is signed off on ${on.name} already`, { reason: 'ALREADY_SIGNED_OFF' });
  return SignOff.create({ person: person._id, on, by: me(user), until });
}

/** Take a sign-off back, with why: it stays on record */
async function takeBack(id, why, user) {
  const record = isId(id) && await SignOff.findById(id);
  if (!record) throw APIError.notFound('That sign-off was not found');
  if (record.takenBack?.at) throw APIError.conflict('It was taken back already', { reason: 'TAKEN_BACK' });
  const words = typeof why === 'string' ? why.trim().slice(0, 300) : '';
  if (!words) throw APIError.validation('Say why it is taken back');
  record.takenBack = { at: new Date(), by: me(user), why: words };
  return record.save();
}

/**
 * Who can run what: each line and each skill with the people signed off on it today, each
 * marked when they are on shift now (their crew is on, or with no crew their shift is), and
 * whether anyone on shift now is.
 * @returns {Promise<{ shift: object|null, rows: [{ kind, item?, key?, name, people: [{ _id, signOff, name, until, onNow }], coveredNow }] }>}
 */
async function cover() {
  const today = plantToday();
  const [lines, skills, held, now] = await Promise.all([
    require('../models/Asset').find({ role: 'line' }).inUse().select('name names').sort({ name: 1 }).lean(),
    require('./listService').entries('skills'),
    SignOff.find(holding(today)).populate('person', 'name crew shift deletedAt').lean(),
    require('./crewService').on()
  ]);
  const crewsOn = new Set((now.crews || []).map(crew => String(crew._id)));
  const onNow = person => Boolean(now.shift) && (person.crew ? crewsOn.has(String(person.crew)) : person.shift === now.shift.key);
  const peopleOn = match => held
    .filter(one => one.person && !one.person.deletedAt && match(one.on))
    .map(one => ({ _id: one.person._id, signOff: one._id, name: one.person.name, until: one.until, onNow: onNow(one.person) }))
    .sort((a, b) => Number(b.onNow) - Number(a.onNow) || a.name.localeCompare(b.name));
  const row = (base, people) => ({ ...base, people, coveredNow: people.some(person => person.onNow) });
  return {
    shift: now.shift,
    rows: [
      ...lines.map(line => row({ kind: 'line', item: line._id, name: line.name, names: line.names }, peopleOn(on => on.kind === 'line' && String(on.item) === String(line._id)))),
      ...skills.map(skill => row({ kind: 'skill', key: skill.key, name: skill.name, names: skill.names }, peopleOn(on => on.kind === 'skill' && on.key === skill.key)))
    ]
  };
}

/** A person's sign-offs, holding or not, newest first */
const ofPerson = personId => SignOff.find({ person: personId }).sort({ at: -1 }).lean();

module.exports = { give, takeBack, cover, ofPerson };
