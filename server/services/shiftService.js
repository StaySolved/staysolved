// services/shiftService.js
// The plant's shifts as an administrator saves them (Plant Settings). A shift keeps the key
// it was given when it was added: issues, handover notes and people point at that key, so
// moving, renaming or re-timing a shift changes nothing in the plant's history, and adding
// one before it re-labels nothing. This is the one place a key is given or let go: a shift
// that people are on, or that a crew works, is not let go.

const User = require('../models/User');
const { APIError } = require('../utils/APIError');
const { SHIFTS, SHIFT_KEYS, newShiftKey } = require('../config/timezone.config');

const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];

/**
 * The list to save, from the list an administrator sent: a shift the plant has keeps its
 * key, a new one is given a key, and one that people are on cannot be left out.
 * @param {Array<{ key?: string, name?: string, start: string, end: string, days?: number[], paidMinutes?: number }>} sent
 *   already checked by isValidShifts(sent, { keyed: false })
 * @returns {Promise<object[]>} the shifts, each with its key
 */
async function toSave(sent) {
  const have = [...SHIFT_KEYS];
  const unknown = sent.find(shift => shift.key !== undefined && !have.includes(shift.key));
  if (unknown) throw APIError.validation('That shift is not one of the plant\'s shifts. Add it as a new shift.');

  const kept = sent.map(shift => shift.key).filter(Boolean);
  for (const key of have.filter(one => !kept.includes(one))) {
    const people = await User.countDocuments({ shift: key, deletedAt: null });
    if (people) {
      throw APIError.validation(`${people === 1 ? '1 person is' : `${people} people are`} on ${SHIFTS[key].name}. Move them to another shift before removing it.`);
    }
    // (asked for here: the crew service reads this one's shifts)
    const crews = await require('./crewService').namingShift(key);
    if (crews.length) {
      throw APIError.validation(`${crews.map(crew => crew.name).join(', ')} ${crews.length === 1 ? 'works' : 'work'} ${SHIFTS[key].name}. Change what ${crews.length === 1 ? 'that crew works' : 'those crews work'} before removing the shift.`);
    }
  }

  const taken = [...have];
  return sent.map(({ key, name, start, end, days, paidMinutes }) => {
    const own = key || newShiftKey(taken);
    taken.push(own);
    return {
      key: own,
      ...(name?.trim() && { name: name.trim() }),
      start,
      end,
      days: days?.length ? days : ALL_DAYS,
      ...(paidMinutes != null && { paidMinutes })
    };
  });
}

module.exports = { toSave };
