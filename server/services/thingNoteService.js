// services/thingNoteService.js
// A note on a line, or anything in the plant's tree, with no call: a contractor's visit, a setting changed by hand. Anyone who sees the lines writes
// one; it is kept with who and when, and shows on the line's timeline. It is not edited:
// a note that was wrong is followed by another.

const ThingNote = require('../models/ThingNote');
const Asset = require('../models/Asset');
const { APIError } = require('../utils/APIError');

const isId = value => /^[a-f0-9]{24}$/i.test(String(value || ''));

/**
 * @param {{ thing: string, words: string }} sent
 * @returns {Promise<object>} the note, with who wrote it and what it is on
 */
async function add(sent, user) {
  const words = typeof sent?.words === 'string' ? sent.words.trim() : '';
  if (!words) throw APIError.validation('Say what the note is');
  if (words.length > 1000) throw APIError.validation('A note cannot exceed 1000 characters');
  const thing = isId(sent.thing) && await Asset.findById(sent.thing).inUse().select('name names role ancestors').lean();
  if (!thing) throw APIError.validation('A note is on a line or something in the plant');
  // The line it is on: itself, or the nearest line above it
  let line = thing.role === 'line' ? thing._id : null;
  if (!line && thing.ancestors?.length) {
    const lines = await Asset.find({ _id: { $in: thing.ancestors }, role: 'line' }).select('_id').lean();
    line = lines.length ? lines[lines.length - 1]._id : null;
  }
  const note = await ThingNote.create({ thing: thing._id, line, words, by: user.id });
  return found(note._id);
}

const found = id => ThingNote.findById(id).populate('by', 'name').populate('thing', 'name names role').lean();

/**
 * Notes on a thing, or on a line and everything under it, newest first.
 * @param {{ thing?: string, line?: string, from?: Date, to?: Date, limit?: number }} where
 */
async function list({ thing, line, from, to, limit = 100 } = {}) {
  if (!isId(thing) && !isId(line)) throw APIError.validation('Say which line or thing');
  const at = { ...(from && { $gte: from }), ...(to && { $lte: to }) };
  return ThingNote.find({ ...(isId(thing) ? { thing } : { line }), ...(Object.keys(at).length && { at }) })
    .populate('by', 'name').populate('thing', 'name names role')
    .sort({ at: -1 }).limit(Math.min(500, Number(limit) || 100)).lean();
}

module.exports = { add, list };
