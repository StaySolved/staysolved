// services/handoverService.js
// The handover notes of a shift (models/ShiftHandover.js): one for the whole plant, and one
// for each area, line or trade someone wrote for. A save keeps the version it replaces; a
// reader says "Got it" and the note shows who has. The notes of a person's own areas, lines
// and trades come first.

const ShiftHandover = require('../models/ShiftHandover');
const { APIError } = require('../utils/APIError');

const KINDS = ['plant', 'area', 'line', 'trade'];
const isId = value => /^[a-f0-9]{24}$/i.test(String(value || ''));

/** What a note is for, checked: { kind, item, name } */
async function aboutFrom(sent) {
  const kind = sent?.kind || 'plant';
  if (!KINDS.includes(kind)) throw APIError.validation('A handover note is for the plant, an area, a line or a trade');
  if (kind === 'plant') return { kind, item: null, name: '' };
  if (!isId(sent.item)) throw APIError.validation('Say which one the note is for');
  const found = kind === 'trade'
    ? await require('../models/Trade').findById(sent.item).select('name').lean()
    : await require('../models/Asset').findOne({ _id: sent.item, role: kind }).inUse().select('name').lean();
  if (!found) throw APIError.validation(`That is not one of the plant's ${kind}s`);
  return { kind, item: found._id, name: found.name };
}

const shape = (note, me) => ({
  _id: note._id,
  about: note.about?.kind ? note.about : { kind: 'plant', item: null, name: '' },
  note: note.note,
  writtenBy: note.writtenBy?.name || null,
  updatedAt: note.updatedAt,
  history: (note.history || []).map(one => ({ note: one.note, by: one.by?.name || null, at: one.at })),
  readBy: (note.readBy || []).map(one => ({ name: one.name, at: one.at })),
  readByMe: Boolean(me && (note.readBy || []).some(one => String(one.person) === String(me)))
});

const populated = query => query.populate('writtenBy', 'name').populate('history.by', 'name');

/**
 * Every note of a shift, the whole plant's first, then the person's own areas, lines and
 * trades, then the rest by name.
 */
async function forShift(date, shift, user) {
  const notes = await populated(ShiftHandover.find({ shiftDate: date, shiftKey: shift })).lean();
  const me = user ? await require('../models/User').findById(user.id).select('areas lines trades').lean() : null;
  const mine = new Set([...(me?.areas || []), ...(me?.lines || []), ...(me?.trades || [])].map(String));
  const rank = note => (!note.about?.kind || note.about.kind === 'plant' ? 0 : mine.has(String(note.about.item)) ? 1 : 2);
  return notes
    .map(note => ({ ...shape(note, user?.id), mine: mine.has(String(note.about?.item)) }))
    .sort((a, b) => rank(a) - rank(b) || (a.about.name || '').localeCompare(b.about.name || ''));
}

/** Write or replace a note; the version it replaces is kept */
async function write({ date, shift, shiftName, about, note }, user) {
  const what = await aboutFrom(about);
  const words = String(note || '').trim();
  const where = { shiftDate: date, shiftKey: shift, 'about.kind': what.kind, 'about.item': what.item };
  const was = await ShiftHandover.findOne(where);
  // The whole plant's note from before notes had an "about" is the same note
  const old = !was && what.kind === 'plant' ? await ShiftHandover.findOne({ shiftDate: date, shiftKey: shift, 'about.kind': { $exists: false } }) : null;
  const record = was || old || new ShiftHandover({ shiftDate: date, shiftKey: shift });
  if (record.note && record.note !== words) record.history.push({ note: record.note, by: record.writtenBy, at: record.updatedAt || new Date() });
  Object.assign(record, { about: what, note: words, writtenBy: user.id, shiftName });
  // A changed note is new to everyone who had read it
  if (record.isModified('note')) record.readBy = [];
  await record.save();
  return shape(await populated(ShiftHandover.findById(record._id)).lean(), user.id);
}

/** The person has read the note */
async function read(id, user) {
  if (!isId(id)) throw APIError.notFound('Note not found');
  const record = await ShiftHandover.findById(id);
  if (!record) throw APIError.notFound('Note not found');
  if (!record.readBy.some(one => String(one.person) === String(user.id))) {
    record.readBy.push({ person: user.id, name: user.name, at: new Date() });
    await record.save();
  }
  return shape(await populated(ShiftHandover.findById(record._id)).lean(), user.id);
}

/** What a note can be for: the plant's areas, lines and trades */
async function choices() {
  const Asset = require('../models/Asset');
  const [areas, lines, trades] = await Promise.all([
    Asset.find({ role: 'area' }).inUse().select('name names').sort({ name: 1 }).lean(),
    Asset.find({ role: 'line' }).inUse().select('name names').sort({ name: 1 }).lean(),
    require('../models/Trade').find({}).select('name names').sort({ name: 1 }).lean()
  ]);
  return { areas, lines, trades };
}

module.exports = { forShift, write, read, choices };
